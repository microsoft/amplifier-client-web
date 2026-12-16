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
  _enabled=true;enabledChanges=[];readyState='live';muted=false;
  get enabled(){return this._enabled}
  set enabled(value){this.enabledChanges.push(value);this._enabled=value}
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

test('delayed begin opens media only after ACK while held; tail mutes before FIFO commit',async t=>{
 const begin=deferred();
 const f=fixture(t,{request:(path,options)=>path.endsWith('/ptt')&&options.body.action==='begin'?begin.promise:undefined});
 await f.start();const beginning=f.client.beginPushToTalk();
 assert.equal(f.tracks[0].enabled,false);assert.equal(f.client.call.pttPending,true);
 assert.equal(f.client.state.pttTalking,false);assert.equal(f.client.callAudio.muted,true);
 await flush();await f.tick(50);
 assert.equal(f.tracks[0].enabledChanges.includes(true),false);
 begin.resolve({accepted:true});await beginning;
 assert.equal(f.tracks[0].enabled,true);assert.equal(f.client.call.pttPending,false);
 assert.equal(f.client.state.pttTalking,true);assert.equal(f.client.call.pttStartedAt,Date.now());
 assert.equal(f.client.callAudio.muted,false);
 await f.tick(20);
 const committed=f.client.commitPushToTalk();
 await f.tick(9);assert.equal(f.tracks[0].enabled,true);assert.deepEqual(f.actions(),[{id:'ptt-call',action:'begin'}]);
 await f.tick(1);assert.equal(f.tracks[0].enabled,false);assert.equal(f.client.state.pttTalking,false);
 assert.equal(f.client.callAudio.muted,true);assert.equal(f.client.call.pttStartedAt,null);
 await committed;
 assert.deepEqual(f.actions(),[{id:'ptt-call',action:'begin'},{id:'ptt-call',action:'commit'}]);
});

for(const action of ['commitPushToTalk','cancelPushToTalk'])test(`release via ${action} before delayed begin ACK never opens the mic and clears host speech`,async t=>{
 const begin=deferred();let speaking=false;
 const f=fixture(t,{request:(path,options)=>{
  if(!path.endsWith('/ptt'))return;
  if(options.body.action==='begin')return begin.promise.then(()=>{speaking=true;return {accepted:true}});
  if(options.body.action==='cancel'){speaking=false;return {accepted:true}}
 }});
 await f.start();const beginning=f.client.beginPushToTalk();await flush();
 const seq=f.client.call.pttHoldSeq;
 await f.tick(20);const released=f.client[action]();
 assert.equal(f.client.call.pttPending,false);assert.equal(f.client.call.pttHoldSeq,seq+1);
 assert.equal(f.tracks[0].enabled,false);
 await f.tick(30);begin.resolve({accepted:true});await beginning;await released;
 assert.equal(f.tracks[0].enabledChanges.includes(true),false);
 assert.equal(speaking,false);assert.equal(f.client.state.pttTalking,false);
 assert.deepEqual(f.actions().map(row=>row.action),['begin','cancel']);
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

test('tail re-press preserves the original 5s utterance start and does not trip the short-tap guard',async t=>{
 const f=fixture(t,{timeouts:{pttTail:220,pttMinHold:250,pttMaxHold:60000}});
 await f.start();await f.client.beginPushToTalk();const started=f.client.call.pttStartedAt;
 await f.tick(5000);const prior=f.client.commitPushToTalk();await f.tick(100);
 await f.client.beginPushToTalk();await prior;
 assert.equal(f.client.call.pttStartedAt,started);
 assert.equal(f.tracks[0].enabled,true);assert.deepEqual(f.actions().map(row=>row.action),['begin']);
 const committing=f.client.commitPushToTalk();await f.tick(220);await committing;
 assert.deepEqual(f.actions().map(row=>row.action),['begin','commit']);
});

test('tail re-press keeps the original absolute max-hold deadline',async t=>{
 const f=fixture(t,{timeouts:{pttTail:220,pttMinHold:250,pttMaxHold:60000}});
 await f.start();await f.client.beginPushToTalk();const watchdog=f.client.call.pttWatchdogTimer;
 await f.tick(59900);const prior=f.client.commitPushToTalk();await f.tick(50);
 await f.client.beginPushToTalk();await prior;
 assert.equal(f.client.call.pttWatchdogTimer,watchdog);
 await f.tick(49);assert.equal(f.tracks[0].enabled,true);
 await f.tick(1);assert.equal(f.tracks[0].enabled,false);
 assert.deepEqual(f.actions().map(row=>row.action),['begin','cancel']);
 assert.match(f.client.state.pttNotice,/60 seconds.*canceled/);
});

test('max-hold watchdog remains active during the release tail',async t=>{
 const f=fixture(t);await f.start();await f.client.beginPushToTalk();await f.tick(75);
 const committing=f.client.commitPushToTalk();await f.tick(5);await committing;await f.tick(10);
 assert.equal(f.tracks[0].enabled,false);
 assert.deepEqual(f.actions().map(row=>row.action),['begin','cancel']);
});

test('max-hold watchdog cancels if release never arrives',async t=>{
 const f=fixture(t);await f.start();await f.client.beginPushToTalk();
 await f.tick(79);assert.equal(f.tracks[0].enabled,true);
 await f.tick(1);assert.equal(f.tracks[0].enabled,false);assert.equal(f.client.state.pttTalking,false);
 assert.deepEqual(f.actions().map(row=>row.action),['begin','cancel']);
 assert.match(f.client.state.pttNotice,/60 seconds.*canceled/);
});

test('mute controls cannot open an idle PTT mic, and muting during speech cancels',async t=>{
 const f=fixture(t);await f.start();
 f.client.setMuted(false);f.client.setMuted(true);f.client.setMuted(false);
 assert.equal(f.tracks[0].enabled,false);assert.equal(f.client.state.muted,true);assert.deepEqual(f.actions(),[]);
 await f.client.beginPushToTalk();await f.client.setMuted(true);
 assert.equal(f.tracks[0].enabled,false);assert.deepEqual(f.actions().map(row=>row.action),['begin','cancel']);
});

for(const status of [404,409,'network'])test(`failed begin (${status}) stays muted, reports a notice and leaves the FIFO usable`,async t=>{
 let fail=true;
 const f=fixture(t,{request:(path,options)=>{
  if(path.endsWith('/ptt')&&options.body.action==='begin'&&fail){fail=false;return Promise.reject(Object.assign(Error(String(status)),{status}))}
 }});
 await f.start();await f.client.beginPushToTalk();
 assert.equal(f.tracks[0].enabledChanges.includes(true),false);assert.equal(f.client.call.pttPending,false);
 assert.match(f.client.state.pttNotice,/Could not start/);
 await f.client.commitPushToTalk();await f.client.cancelPushToTalk();
 assert.deepEqual(f.actions().map(row=>row.action),['begin']);
 await f.client.beginPushToTalk();assert.equal(f.tracks[0].enabled,true);assert.equal(f.client.state.pttNotice,null);
 await f.tick(20);const committing=f.client.commitPushToTalk();await f.tick(10);await committing;
 assert.deepEqual(f.actions().map(row=>row.action),['begin','begin','commit']);
 assert.deepEqual(f.errors,[]);
});

for(const status of [404,409,'network'])test(`failed commit (${status}) reports lost speech without replay and leaves FIFO usable`,async t=>{
 let fail=true;
 const f=fixture(t,{request:(path,options)=>{
  if(path.endsWith('/ptt')&&options.body.action==='commit'&&fail){fail=false;return Promise.reject(Object.assign(Error(String(status)),{status}))}
 }});
 await f.start();await f.client.beginPushToTalk();await f.tick(20);
 const first=f.client.commitPushToTalk();await f.tick(10);await first;
 assert.equal(f.tracks[0].enabled,false);assert.match(f.client.state.pttNotice,/could not send/);
 await f.client.beginPushToTalk();assert.equal(f.client.state.pttNotice,null);await f.tick(20);
 const second=f.client.commitPushToTalk();await f.tick(10);await second;
 assert.deepEqual(f.actions().map(row=>row.action),['begin','commit','begin','commit']);
 assert.deepEqual(f.errors,[]);
});

test('a stalled begin times out with notice and never opens the microphone',async t=>{
 const f=fixture(t,{timeouts:{request:100},request:(path,options)=>path.endsWith('/ptt')&&options.body.action==='begin'?new Promise(()=>{}):undefined});
 await f.start();const beginning=f.client.beginPushToTalk();await flush();
 await f.tick(80);assert.equal(f.tracks[0].enabled,false);
 assert.deepEqual(f.actions().map(row=>row.action),['begin']);
 await f.tick(20);await beginning;await flush();
 assert.equal(f.client.call.pttPending,false);assert.equal(f.tracks[0].enabledChanges.includes(true),false);
 assert.match(f.client.state.pttNotice,/Could not start/);assert.deepEqual(f.errors,[]);
});

test('release while begin is stalled keeps the mic closed and dispatches cancel once FIFO times out',async t=>{
 const f=fixture(t,{timeouts:{request:100},request:(path,options)=>path.endsWith('/ptt')&&options.body.action==='begin'?new Promise(()=>{}):undefined});
 await f.start();const beginning=f.client.beginPushToTalk();await flush();
 const releasing=f.client.commitPushToTalk();await f.tick(100);await beginning;await releasing;
 assert.equal(f.tracks[0].enabledChanges.includes(true),false);
 assert.deepEqual(f.actions().map(row=>row.action),['begin','cancel']);assert.deepEqual(f.errors,[]);
});

test('idle cancel sends no control request and leaves the assistant reply alone',async t=>{
 const f=fixture(t);await f.start();await f.client.cancelPushToTalk();await f.client.cancelPushToTalk();
 assert.deepEqual(f.actions(),[]);assert.equal(f.tracks[0].enabled,false);
});

for(const phase of ['pending','held','tail'])test(`transport readiness loss cancels ${phase} PTT without a hot mic`,async t=>{
 const ack=deferred();
 const f=fixture(t,{request:(path,options)=>phase==='pending'&&path.endsWith('/ptt')&&options.body.action==='begin'?ack.promise:undefined});
 await f.start();const beginning=f.client.beginPushToTalk();await flush();
 if(phase!=='pending')await beginning;
 let committing=Promise.resolve();
 if(phase==='tail'){await f.tick(20);committing=f.client.commitPushToTalk()}
 f.client.sync({id:'ptt-call',status:'connected',controlStatus:'connected'},false);
 assert.equal(f.tracks[0].enabled,false);assert.equal(f.client.call.pttPending,false);
 assert.equal(f.client.state.controlStatus,'reconnecting');assert.equal(f.client.state.pttTalking,false);
 ack.resolve({accepted:true});await beginning;await committing;await flush();
 assert.deepEqual(f.actions().map(row=>row.action),['begin','cancel']);
 if(phase==='pending')assert.equal(f.tracks[0].enabledChanges.includes(true),false);
 await f.client.beginPushToTalk();assert.equal(f.actions().length,2);
});

for(const micMode of ['open_mic','push_to_talk'])test(`host connected control status keeps ${micMode} ready past the health timeout`,async t=>{
 const f=fixture(t);await f.start({micMode});const call=f.client.call;
 f.client.sync({id:call.id,status:'connected',controlStatus:'connected'},true);
 assert.equal(f.client.state.controlStatus,'ready');
 await f.tick(f.client.timeouts.health+1);
 assert.equal(f.client.call,call);assert.equal(f.client.state.status,'connected');
 assert.equal(f.client.state.controlStatus,'ready');assert.deepEqual(f.errors,[]);
 assert.equal(f.requests.some(([path])=>path==='/api/voice/end'),false);
 assert.equal(f.tracks[0].readyState,'live');
 assert.equal(f.tracks[0].enabled,micMode==='open_mic');
 if(micMode==='push_to_talk'){
  await f.client.beginPushToTalk();
  assert.equal(f.client.state.pttTalking,true);assert.equal(f.tracks[0].enabled,true);
  assert.deepEqual(f.actions(),[{id:call.id,action:'begin'}]);
  await f.client.cancelPushToTalk();
 }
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
 assert.equal(call.pttWatchdogTimer,null);assert.equal(call.pttTailTimer,null);
 assert.equal(f.client.state.pttTalking,false);assert.equal(f.requests.length,count);
 assert.deepEqual(f.actions().map(row=>row.action),['begin']);
});

for(const method of ['end','finish','pagehide'])test(`${method} before begin ACK invalidates the pending hold and never enables media`,async t=>{
 const ack=deferred(),f=fixture(t,{request:(path,options)=>path.endsWith('/ptt')&&options.body.action==='begin'?ack.promise:undefined});
 await f.start();const call=f.client.call,beginning=f.client.beginPushToTalk();await flush();
 if(method==='end')await f.client.end();
 else if(method==='finish')f.client.finish(call,{closed:true,finalized:true});
 else f.window.dispatchEvent(new Event('pagehide'));
 ack.resolve({accepted:true});await beginning;
 assert.equal(call.pttPending,false);assert.equal(call.pttStartedAt,null);
 assert.equal(f.tracks[0].enabledChanges.includes(true),false);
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
 const a=f.client.commitPushToTalk(),b=f.client.commitPushToTalk();await b;
 await f.tick(10);await a;await b;await f.client.commitPushToTalk();
 assert.deepEqual(f.actions().map(row=>row.action),['begin','commit']);
 await f.client.end();await f.client.beginPushToTalk();assert.equal(f.client.state.status,'ended');
});