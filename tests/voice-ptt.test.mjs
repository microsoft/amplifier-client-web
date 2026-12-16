import test from 'node:test';
import assert from 'node:assert/strict';
import {VoiceClient} from '../src/voice.js';

const flush=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done});return {promise,resolve}};

// Synthetic browser media: exercise VoiceClient's real setup, readiness and teardown.
function fixture(t,{config={},answer={},request,timeouts={}}={}){
 const names=['window','document','navigator','RTCPeerConnection','Audio'];
 const previous=Object.fromEntries(names.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
 const requests=[],tracks=[],errors=[];
 const window=new EventTarget(),document=new EventTarget();document.visibilityState='visible';
 class Track extends EventTarget {
  enabled=true;readyState='live';muted=false;
  stop(){this.readyState='ended'}
 }
 class Peer extends EventTarget {
  connectionState='new';iceGatheringState='complete';
  createDataChannel(){const channel=this.channel=new EventTarget();channel.readyState='open';channel.close=()=>{channel.readyState='closed'};return channel}
  addTrack(){}
  async createOffer(){return {type:'offer',sdp:'offer'}}
  async setLocalDescription(description){this.localDescription=description}
  async setRemoteDescription(){
   this.connectionState='connected';this.dispatchEvent(new Event('connectionstatechange'));
  }
  close(){this.connectionState='closed'}
 }
 const navigator={mediaDevices:{getUserMedia:async()=>{
  const track=new Track();tracks.push(track);
  return {getTracks:()=>[track],getAudioTracks:()=>[track]};
 }}};
 class Audio {setAttribute(){}pause(){}play(){return Promise.resolve()}}
 window.RTCPeerConnection=Peer;
 for(const [name,value] of Object.entries({window,document,navigator,RTCPeerConnection:Peer,Audio}))Object.defineProperty(globalThis,name,{value,configurable:true});
 t.mock.timers.enable({apis:['setTimeout','Date'],now:1000});
 const client=new VoiceClient({timeouts:{pttTail:10,pttMinHold:20,pttMaxHold:80,...timeouts},onError:error=>errors.push(error),request:async(path,options)=>{
  requests.push([path,options]);
  const override=request?.(path,options);if(override!==undefined)return override;
  if(path.endsWith('/config'))return {available:true,...config};
  if(path.endsWith('/connect'))return {id:'ptt-call',provider:'realtime',sdp:'answer',...answer};
  if(path.endsWith('/ready'))return {ready:true};
  if(path.endsWith('/end'))return {closed:true,finalized:true};
  return {accepted:true};
 }});
 t.after(()=>{
  client.dispose();
  for(const [name,value] of Object.entries(previous)){if(value)Object.defineProperty(globalThis,name,value);else delete globalThis[name]}
 });
 const actions=()=>requests.filter(([path])=>path==='/api/voice/ptt').map(([,options])=>options.body);
 const start=async(options={micMode:'push_to_talk'})=>{await client.start(options);await flush();assert.equal(client.state.status,'connected')};
 const tick=async ms=>{t.mock.timers.tick(ms);await flush()};
 return {client,tracks,requests,actions,start,tick,errors,window};
}

test('default open mic stays unmuted and preserves the legacy connect body',async t=>{
 const f=fixture(t);await f.start({});
 assert.equal(f.client.state.micMode,'open_mic');assert.equal(f.client.state.muted,false);
 assert.equal(f.tracks[0].enabled,true);
 const body=f.requests.find(([path])=>path.endsWith('/connect'))[1].body;
 assert.deepEqual(body,{sdp:'offer',provider:'auto',sessionId:null,attemptId:f.client.call.attemptId});
 await f.client.beginPushToTalk();await f.client.commitPushToTalk();await f.client.cancelPushToTalk();
 assert.deepEqual(f.actions(),[]);assert.equal(f.tracks[0].enabled,true);
});

test('PTT preference starts muted with an explicit PTT connect request',async t=>{
 const f=fixture(t,{config:{micMode:'push_to_talk'}});await f.start({});
 assert.equal(f.tracks[0].enabled,false);assert.equal(f.client.callAudio.muted,true);
 assert.equal(f.client.state.muted,true);assert.equal(f.client.state.pttTalking,false);
 assert.equal(f.client.state.micMode,'push_to_talk');
 assert.equal(f.requests.find(([path])=>path.endsWith('/connect'))[1].body.micMode,'push_to_talk');
});

test('explicit microphone mode overrides the saved preference',async t=>{
 const f=fixture(t,{config:{micMode:'push_to_talk'}});await f.start({micMode:'open_mic'});
 assert.equal(f.tracks[0].enabled,true);assert.equal(f.client.state.micMode,'open_mic');
 assert.equal(Object.hasOwn(f.requests.find(([path])=>path.endsWith('/connect'))[1].body,'micMode'),false);
});

test('an open-mic mute during configuration lookup survives setup',async t=>{
 const config=deferred(),f=fixture(t,{request:path=>path.endsWith('/config')?config.promise:undefined});
 const starting=f.client.start();f.client.setMuted(true);
 config.resolve({available:true});await starting;await flush();
 assert.equal(f.client.state.micMode,'open_mic');
 assert.equal(f.client.state.muted,true);assert.equal(f.tracks[0].enabled,false);
});

test('host-negotiated PTT is reflected and cannot leave a live track',async t=>{
 const f=fixture(t,{answer:{micMode:'push_to_talk'}});await f.start({});
 assert.equal(f.client.state.micMode,'push_to_talk');assert.equal(f.tracks[0].enabled,false);
 assert.equal(f.client.state.muted,true);
});

test('begin opens media immediately; tail closes it before FIFO commit dispatch',async t=>{
 const begin=deferred();
 const f=fixture(t,{request:(path,options)=>path.endsWith('/ptt')&&options.body.action==='begin'?begin.promise:undefined});
 await f.start();const beginning=f.client.beginPushToTalk();
 assert.equal(f.tracks[0].enabled,true);assert.equal(f.client.state.pttTalking,true);
 assert.equal(f.client.callAudio.muted,false);
 await flush();await f.tick(20);
 const committed=f.client.commitPushToTalk();
 await f.tick(9);assert.equal(f.tracks[0].enabled,true);assert.deepEqual(f.actions(),[{id:'ptt-call',action:'begin'}]);
 await f.tick(1);assert.equal(f.tracks[0].enabled,false);assert.equal(f.client.state.pttTalking,false);
 assert.equal(f.client.callAudio.muted,true);assert.deepEqual(f.actions(),[{id:'ptt-call',action:'begin'}]);
 begin.resolve({accepted:true});await beginning;await committed;
 assert.deepEqual(f.actions(),[{id:'ptt-call',action:'begin'},{id:'ptt-call',action:'commit'}]);
});

test('short taps cancel without an empty-buffer commit',async t=>{
 const f=fixture(t);await f.start();await f.client.beginPushToTalk();await f.tick(19);
 await f.client.commitPushToTalk();
 assert.equal(f.tracks[0].enabled,false);assert.equal(f.client.state.muted,true);
 assert.deepEqual(f.actions().map(row=>row.action),['begin','cancel']);
 await f.tick(100);assert.equal(f.actions().length,2);
});

test('cancel aborts a pending tail, resolves its waiter and silences immediately',async t=>{
 const f=fixture(t);await f.start();await f.client.beginPushToTalk();await f.tick(20);
 const committing=f.client.commitPushToTalk();const canceled=f.client.cancelPushToTalk();
 assert.equal(f.tracks[0].enabled,false);assert.equal(f.client.state.pttTalking,false);
 await canceled;await committing;await f.tick(100);
 assert.deepEqual(f.actions().map(row=>row.action),['begin','cancel']);
});

test('re-press during the tail continues speech without a stale commit',async t=>{
 const f=fixture(t);await f.start();await f.client.beginPushToTalk();await f.tick(20);
 const prior=f.client.commitPushToTalk();await f.tick(5);
 await f.client.beginPushToTalk();await prior;await f.tick(15);
 assert.equal(f.tracks[0].enabled,true);assert.deepEqual(f.actions().map(row=>row.action),['begin']);
 await f.tick(5);const committing=f.client.commitPushToTalk();await f.tick(10);await committing;
 assert.deepEqual(f.actions().map(row=>row.action),['begin','commit']);
});

test('max-hold watchdog cancels if release never arrives',async t=>{
 const f=fixture(t);await f.start();await f.client.beginPushToTalk();
 await f.tick(79);assert.equal(f.tracks[0].enabled,true);
 await f.tick(1);assert.equal(f.tracks[0].enabled,false);assert.equal(f.client.state.pttTalking,false);
 assert.deepEqual(f.actions().map(row=>row.action),['begin','cancel']);
});

test('mute controls cannot open an idle PTT mic, and muting during speech cancels',async t=>{
 const f=fixture(t);await f.start();
 f.client.setMuted(false);f.client.setMuted(true);f.client.setMuted(false);
 assert.equal(f.tracks[0].enabled,false);assert.equal(f.client.state.muted,true);assert.deepEqual(f.actions(),[]);
 await f.client.beginPushToTalk();await f.client.setMuted(true);
 assert.equal(f.tracks[0].enabled,false);assert.deepEqual(f.actions().map(row=>row.action),['begin','cancel']);
});

for(const status of [404,409,'network'])test(`PTT ${status} errors are quiet and do not poison the FIFO`,async t=>{
 const f=fixture(t,{request:path=>path.endsWith('/ptt')?Promise.reject(Object.assign(Error(String(status)),{status})):undefined});
 await f.start();await f.client.beginPushToTalk();await f.tick(20);
 const committing=f.client.commitPushToTalk();await f.tick(10);await committing;
 await f.client.cancelPushToTalk();
 assert.equal(f.tracks[0].enabled,false);assert.deepEqual(f.actions().map(row=>row.action),['begin','commit','cancel']);
 assert.deepEqual(f.errors,[]);
});

test('a stalled begin times out quietly and releases the FIFO after watchdog mute',async t=>{
 const f=fixture(t,{timeouts:{request:100},request:(path,options)=>path.endsWith('/ptt')&&options.body.action==='begin'?new Promise(()=>{}):undefined});
 await f.start();const beginning=f.client.beginPushToTalk();await flush();
 await f.tick(80);assert.equal(f.tracks[0].enabled,false);
 assert.deepEqual(f.actions().map(row=>row.action),['begin']);
 await f.tick(20);await beginning;await flush();
 assert.deepEqual(f.actions().map(row=>row.action),['begin','cancel']);assert.deepEqual(f.errors,[]);
});

for(const method of ['end','finish','pagehide'])for(const phase of ['held','tail'])test(`${method} clears ${phase} PTT timers without later requests`,async t=>{
 const f=fixture(t);await f.start();const call=f.client.call;
 await f.client.beginPushToTalk();let committing=Promise.resolve();
 if(phase==='tail'){await f.tick(20);committing=f.client.commitPushToTalk()}
 if(method==='end')await f.client.end();
 else if(method==='finish')f.client.finish(call,{closed:true,finalized:true});
 else f.window.dispatchEvent(new Event('pagehide'));
 await committing;const count=f.requests.length;await f.tick(100);
 assert.equal(f.tracks[0].enabled,false);assert.equal(f.tracks[0].readyState,'ended');
 assert.equal(call.pttWatchdog,null);assert.equal(call.pttTailTimer,null);
 assert.equal(f.client.state.pttTalking,false);assert.equal(f.requests.length,count);
 assert.deepEqual(f.actions().map(row=>row.action),['begin']);
});

test('closing skips queued PTT commands and cannot touch a replacement call',async t=>{
 const pending=deferred();let first=true;
 const f=fixture(t,{request:path=>path.endsWith('/ptt')&&first?(first=false,pending.promise):undefined});
 await f.start();const begin=f.client.beginPushToTalk();await flush();
 const cancel=f.client.cancelPushToTalk();await f.client.end();
 await f.start({micMode:'open_mic'});pending.resolve({accepted:true});await begin;await cancel;
 assert.equal(f.tracks[1].enabled,true);assert.equal(f.client.state.muted,false);
 assert.deepEqual(f.actions().map(row=>row.action),['begin']);
});

test('PTT ignores duplicate holds/releases and calls before readiness or after teardown',async t=>{
 const ready=deferred();const f=fixture(t,{request:path=>path.endsWith('/ready')?ready.promise:undefined});
 await f.client.beginPushToTalk();await f.client.commitPushToTalk();await f.client.cancelPushToTalk();
 await f.client.start({micMode:'push_to_talk'});await f.client.beginPushToTalk();
 assert.equal(f.tracks[0].enabled,false);assert.deepEqual(f.actions(),[]);
 ready.resolve({ready:true});await flush();
 await f.client.beginPushToTalk();await f.client.beginPushToTalk();await f.tick(20);
 const a=f.client.commitPushToTalk(),b=f.client.commitPushToTalk();assert.equal(a,b);
 await f.tick(10);await a;await b;await f.client.commitPushToTalk();
 assert.deepEqual(f.actions().map(row=>row.action),['begin','commit']);
 await f.client.end();await f.client.beginPushToTalk();assert.equal(f.client.state.status,'ended');
});