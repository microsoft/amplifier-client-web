// Explicit diagnostic regression runner, intentionally red on c62783f.
// node --test tests/entry65-media-replacement-red.mjs
// Not part of npm test until the owning contract and production repair are accepted.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ComputerVisualClient} from '../src/voice-visual.js';
for(const name of ['AbortError','NotAllowedError','Error'])test(`a ${name} replacement picker preserves the current selected source`,async t=>{
 const requests=[],oldTrack={readyState:'live',stop(){this.readyState='ended'}};
 const stream={getTracks:()=>[oldTrack]},source={kind:'window',label:'Current literal window'};
 const grant={id:'old-grant',sessionId:'chat-one',callId:null,expiresAt:Date.now()/1000+900,source};
 const value=new ComputerVisualClient({getSession:()=> 'chat-one',media:{getDisplayMedia:()=>Promise.reject(Object.assign(Error('Literal picker refusal'),{name}))},
  request:async(path,options)=>{requests.push([path,options]);return {}}});
 t.after(()=>value.dispose());
 value.stream=stream;value.grant=grant;value.video={pause(){},srcObject:stream};
 value.state({status:'ready',source,grantId:grant.id});
 await assert.rejects(value.choose(),/Literal picker refusal/);
 assert.equal(value.stream,stream);assert.equal(value.grant,grant);assert.equal(oldTrack.readyState,'live');
 assert.equal(value.value.status,'ready');assert.deepEqual(value.value.source,source);
 assert.equal(requests.length,0,'Cancel must not revoke the previous selection or create a grant');
});
function replacementFixture(t){
 const previous=Object.getOwnPropertyDescriptor(globalThis,'document'),requests=[],tracks=[];
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement(){return {play:async()=>{},pause(){},srcObject:null}}}});
 let session='chat-one',picker='resolve',grantMode='resolve',finishPicker,finishGrant,sequence=0;
 const makeStream=()=>{const track=new EventTarget();Object.assign(track,{readyState:'live',label:'Literal window',stops:0,
  stop(){this.stops++;this.readyState='ended'},getSettings:()=>({displaySurface:'window'})});tracks.push(track);return {getTracks:()=>[track],getVideoTracks:()=>[track]}};
 const client=new ComputerVisualClient({getSession:()=>session,media:{getDisplayMedia:()=>{
  if(picker==='hold')return new Promise(resolve=>{finishPicker=()=>resolve(makeStream())});
  if(picker==='cancel')return Promise.reject(Object.assign(Error('Canceled'),{name:'AbortError'}));
  return Promise.resolve(makeStream());
 }},request:async(path,{body})=>{
  requests.push([path,body]);if(!path.endsWith('/grant'))return {};
  if(grantMode==='reject')throw Error('Literal grant refusal');
  const grant={id:'grant-'+(++sequence),callId:null,sessionId:body.sessionId,expiresAt:Date.now()/1000+900,source:body.source};
  if(grantMode==='hold')return new Promise(resolve=>{finishGrant=()=>resolve(grant)});
  return grant;
 }});
 client.sync(null,true,{});
 t.after(()=>{client.dispose();if(previous)Object.defineProperty(globalThis,'document',previous);else delete globalThis.document});
 return {client,requests,tracks,set picker(value){picker=value},set grantMode(value){grantMode=value},
  finishPicker:()=>finishPicker(),finishGrant:()=>finishGrant(),switch(){session='chat-two';client.sync(null,true,{})}};
}
test('a rejected candidate grant releases only its candidate and keeps the original expiry',async t=>{
 const f=replacementFixture(t);await f.client.choose();const original=f.client.grant,expiry=f.client.expiry;
 f.grantMode='reject';await assert.rejects(f.client.choose(),/Literal grant refusal/);
 assert.equal(f.client.grant,original);assert.equal(f.client.expiry,expiry);assert.equal(f.tracks[0].stops,0);assert.equal(f.tracks[1].stops,1);
 assert.equal(f.client.value.status,'ready');assert.deepEqual(f.client.value.source,original.source);
 assert.equal(f.requests.filter(([path])=>path.endsWith('/revoke')).length,0);
});
test('an old track ended event cannot stop the accepted replacement',async t=>{
 const f=replacementFixture(t);await f.client.choose();const original=f.client.grant;await f.client.choose();
 assert.notEqual(f.client.grant.id,original.id);assert.equal(f.tracks[0].stops,1);assert.equal(f.tracks[1].stops,0);
 f.tracks[0].dispatchEvent(new Event('ended'));
 assert.equal(f.client.value.status,'ready');assert.equal(f.tracks[1].stops,0);
 assert.deepEqual(f.requests.filter(([path])=>path.endsWith('/revoke')).map(([,body])=>body.grantId),[original.id]);
});
for(const boundary of ['switch','disconnect','stop'])test(`${boundary} while a replacement grant is pending releases old and candidate without restoring access`,async t=>{
 const f=replacementFixture(t);await f.client.choose();f.grantMode='hold';const choosing=f.client.choose();
 await new Promise(resolve=>setImmediate(resolve));
 if(boundary==='switch')f.switch();else if(boundary==='disconnect')f.client.sync(null,false,{});else f.client.stop();
 f.finishGrant();await assert.rejects(choosing,/changed/);
 assert.equal(f.client.grant,null);assert.equal(f.client.stream,null);assert.equal(f.client.value.status,'idle');
 assert.deepEqual(f.tracks.map(track=>track.stops),[1,1]);
 assert.deepEqual(f.requests.filter(([path])=>path.endsWith('/revoke')).map(([,body])=>body.grantId).sort(),['grant-1','grant-2']);
});
test('canceling a replacement does not extend the original absolute expiry',async t=>{
 t.mock.timers.enable({apis:['Date','setTimeout'],now:2000000000000});const f=replacementFixture(t);
 await f.client.choose();const expiresAt=f.client.grant.expiresAt;
 t.mock.timers.tick(899000);f.picker='cancel';await assert.rejects(f.client.choose(),/Canceled/);
 assert.equal(f.client.grant.expiresAt,expiresAt);t.mock.timers.tick(1001);
 assert.equal(f.client.grant,null);assert.equal(f.tracks[0].stops,1);assert.equal(f.client.value.status,'idle');
});
