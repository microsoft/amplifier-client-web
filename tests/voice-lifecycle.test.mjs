import test from 'node:test';
import assert from 'node:assert/strict';
import {VoiceClient} from '../src/voice.js';

for(const boundary of ['configuration','microphone'])test(`navigation cancels setup awaiting ${boundary} without restarting audio`,async t=>{
  const previous=Object.fromEntries(['window','document','navigator'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  const window=new EventTarget(),document=new EventTarget();document.visibilityState='visible';window.RTCPeerConnection=class {};
  let ready,resolve;const pending=new Promise(r=>resolve=r),started=new Promise(r=>ready=r);
  const track={stopped:false,stop(){this.stopped=true;}},requests=[];
  const audioSession=new EventTarget();audioSession.type='auto';audioSession.state='active';
  const navigator={audioSession,mediaDevices:{getUserMedia:async()=>{ready();return pending;}}};
  for(const [key,value] of Object.entries({window,document,navigator}))Object.defineProperty(globalThis,key,{value,configurable:true});
  t.after(()=>{for(const [key,value] of Object.entries(previous)){if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];}});
  const client=new VoiceClient({request:async path=>{requests.push(path);if(boundary==='configuration'){ready();return pending;}return {available:true};}});
  const call=client.start();await started;window.dispatchEvent(new Event('pagehide'));
  resolve(boundary==='configuration'?{available:true}:{getTracks:()=>[track]});await call;
  assert.equal(client.state.status,'ended');assert.equal(client.state.id,null);assert.equal(audioSession.type,'auto');
  assert.deepEqual(requests,['/api/voice/config']);assert.equal(track.stopped,boundary==='microphone');client.dispose();
});

const deferred=()=>{let resolve,reject;const promise=new Promise((done,fail)=>{resolve=done;reject=fail});return {promise,resolve,reject}};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function fixture(t,{request,ice='complete',autoStart=true,timeouts={},rejectPlay=false,audioSession=undefined}={}){
 const keys=['window','document','navigator','RTCPeerConnection','Audio','MediaStream'];
 const previous=Object.fromEntries(keys.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 const window=new EventTarget(),document=new EventTarget();document.visibilityState='visible';
 const requests=[],peers=[],tracks=[],errors=[],audios=[];let sequence=0;
 class Track extends EventTarget {constructor(){super();this.enabled=true;this.muted=false;this.readyState='live'}stop(){this.readyState='ended'}}
 class Peer extends EventTarget {
  constructor(){super();this.connectionState='new';this.iceGatheringState=ice;peers.push(this)}
  createDataChannel(){const channel=this.channel=new EventTarget();channel.readyState='open';channel.sent=[];channel.send=text=>channel.sent.push(JSON.parse(text));channel.close=()=>{channel.readyState='closed';channel.dispatchEvent(new Event('close'))};return channel}
  addTrack(){}async createOffer(){return {type:'offer',sdp:'v=0\n'}}async setLocalDescription(value){this.localDescription=value}
  async setRemoteDescription(){this.connectionState='connected';this.dispatchEvent(new Event('connectionstatechange'));const event=new Event('track');event.streams=[{id:'remote-stream'}];this.dispatchEvent(event);if(autoStart)this.message({type:'session.started'})}
  message(data){this.channel.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(data)}))}
  completeIce(){this.iceGatheringState='complete';this.localDescription.sdp+='a=candidate:fixture\n';this.dispatchEvent(new Event('icegatheringstatechange'))}
  close(){this.connectionState='closed';this.dispatchEvent(new Event('connectionstatechange'))}
 }
 class Audio {
  constructor(){this._srcObject=null;this.srcObjectChanges=[];this.plays=0;this.muted=false;this.paused=true;audios.push(this)}
  get srcObject(){return this._srcObject}
  set srcObject(value){this._srcObject=value;this.srcObjectChanges.push(value)}
  setAttribute(){}
  pause(){this.paused=true}
  play(){this.plays++;this.paused=false;return rejectPlay?Promise.reject(Error('Blocked')):Promise.resolve()}
 }
 const navigator={...(audioSession?{audioSession}:{}),mediaDevices:{getUserMedia:async()=>{const track=new Track();tracks.push(track);return {getTracks:()=>[track],getAudioTracks:()=>[track]}}}};
 window.RTCPeerConnection=Peer;
 for(const [key,value] of Object.entries({window,document,navigator,RTCPeerConnection:Peer,Audio,MediaStream:class {}}))Object.defineProperty(globalThis,key,{value,configurable:true});
 const client=new VoiceClient({timeouts:{ice:1000,connect:2000,request:1000,health:20,close:30,closeFallback:5,...timeouts},onError:error=>errors.push(error.message),request:async(path,options)=>{
  requests.push([path,options]);const override=request?.(path,options);if(override!==undefined)return override;
  if(path.endsWith('/config'))return {available:true};
  if(path.endsWith('/connect'))return {id:'call-'+(++sequence),provider:'live',sdp:'answer'};
  if(path.endsWith('/ready'))return {ready:true};
  if(path.endsWith('/reply-mode'))return {accepted:true,id:options.body.id,replyMode:options.body.replyMode};
  if(path.endsWith('/end'))return {closed:true,finalized:true,workContinues:true};
 }});
 t.after(()=>{client.dispose();for(const [key,value] of Object.entries(previous)){if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key]}});
 return {client,requests,peers,tracks,errors,window,document,audios};
}

test('Live waits for gathered ICE and session.started before reporting ready',async t=>{
 const f=fixture(t,{ice:'gathering',autoStart:false});const starting=f.client.start();await flush();
 assert.equal(f.requests.some(([path])=>path.endsWith('/connect')),false);
 f.peers[0].completeIce();await starting;await flush();
 assert.match(f.requests.find(([path])=>path.endsWith('/connect'))[1].body.sdp,/a=candidate/);
 assert.equal(f.requests.some(([path])=>path.endsWith('/ready')),false);assert.equal(f.client.state.status,'connecting');
 f.peers[0].message({type:'session.started',session:{id:'call-1'}});await flush();
 assert.equal(f.client.state.status,'connected');assert.equal(f.requests.filter(([path])=>path.endsWith('/ready')).length,1);
});

test('ICE timeout releases microphone without creating a provider session',async t=>{
 const f=fixture(t,{ice:'gathering',timeouts:{ice:5}});
 await assert.rejects(f.client.start(),/network connection details/);
 assert.equal(f.tracks[0].readyState,'ended');assert.equal(f.requests.some(([path])=>path.endsWith('/connect')||path.endsWith('/end')),false);
});

test('ending while gathering ICE cancels setup without creating a call',async t=>{
 const f=fixture(t,{ice:'gathering'});const starting=f.client.start();await flush();await f.client.end();await starting;
 assert.equal(f.client.state.status,'ended');assert.equal(f.requests.some(([path])=>path.endsWith('/connect')),false);
});

test('a competing call rejection never sends unscoped or other-call cleanup',async t=>{
 const f=fixture(t,{request:path=>path.endsWith('/connect')?Promise.reject(Error('A call is already active.')):undefined});
 await assert.rejects(f.client.start(),/already active/);
 assert.equal(f.requests.some(([path])=>path.endsWith('/end')),false);assert.equal(f.tracks[0].readyState,'ended');
});

test('late ready failure cannot end a replacement call',async t=>{
 const first=deferred();let readyCount=0;
 const f=fixture(t,{request:path=>path.endsWith('/ready')&&++readyCount===1?first.promise:undefined});
 await f.client.start();await f.client.end();await f.client.start();await flush();
 const current=f.client.state.id;first.reject(Error('Old ready failed'));await flush();
 assert.equal(f.client.state.id,current);assert.equal(f.client.state.status,'connected');assert.deepEqual(f.errors,[]);
 assert.equal(f.requests.filter(([path])=>path.endsWith('/end')).length,1);
});

test('a terminal event cannot be undone by a pending ready success',async t=>{
 const pending=deferred();const f=fixture(t,{request:path=>path.endsWith('/ready')?pending.promise:undefined});
 await f.client.start();f.peers[0].message({type:'session.closed',usage:{seconds:2}});pending.resolve({ready:true});await flush();
 assert.equal(f.client.state.status,'ended');assert.equal(f.client.state.id,null);assert.equal(f.client.state.finalized,true);
});

test('hangup silences immediately while the final event drains despite stalled HTTP',async t=>{
 const pending=deferred();const f=fixture(t,{request:path=>path.endsWith('/end')?pending.promise:undefined});
 await f.client.start();await flush();const call=f.client.call;const ending=f.client.end();
 assert.equal(f.tracks[0].enabled,false);assert.equal(call.audio.muted,true);assert.equal(call.audio.paused,true);
 assert.equal(call.events.readyState,'open');assert.equal(call.peer.connectionState,'connected');
 await sleep(8);assert.equal(call.events.sent[0].type,'session.close');
 call.peer.message({type:'session.closed',usage:{seconds:4}});const result=await ending;
 assert.equal(result.finalized,true);assert.deepEqual(result.usage,{seconds:4});assert.equal(call.peer.connectionState,'closed');assert.deepEqual(f.errors,[]);
 pending.resolve({finalized:false});await flush();assert.equal(f.client.state.finalized,true);
});

test('stalled finalization has a bounded local cleanup and honest accounting',async t=>{
 const f=fixture(t,{request:path=>path.endsWith('/end')?new Promise(()=>{}):undefined,timeouts:{close:10}});
 await f.client.start();await flush();const result=await f.client.end();
 assert.equal(result.finalized,false);assert.equal(result.workContinues,true);assert.equal(f.tracks[0].readyState,'ended');
 assert.equal(f.client.state.status,'ended');assert.match(f.errors[0],/could not be confirmed/);
});

test('old mute echoes and scoped controls cannot override newer local intent',async t=>{
 const f=fixture(t);await f.client.start();await flush();const scope=f.client.scope();
 const mute={...scope,controlId:'mute',muted:true};f.client.control('call.mute',mute);
 f.client.control('call.mute',{...scope,controlId:'unmute',muted:false});f.client.control('call.mute',mute);
 assert.equal(f.tracks[0].enabled,true);
 await f.client.end();await f.client.start();await flush();f.client.control('call.mute',mute);await f.client.control('call.end',scope);
 assert.equal(f.client.state.status,'connected');assert.equal(f.tracks[1].enabled,true);
});

test('late connect after cancellation closes only its own provider identity',async t=>{
 const pending=deferred();let count=0;
 const f=fixture(t,{request:path=>path.endsWith('/connect')&&++count===1?pending.promise:undefined});
 const starting=f.client.start({attemptId:'first'});await flush();await f.client.end();await f.client.start({attemptId:'second'});await flush();
 const replacement=f.client.state.id;pending.resolve({id:'late-call',provider:'live',sdp:'late'});await starting;await flush();
 assert.equal(f.client.state.id,replacement);assert.equal(f.client.state.status,'connected');
 assert.deepEqual(f.requests.filter(([path])=>path.endsWith('/end')).map(([,options])=>options.body),[{attemptId:'first'},{attemptId:'first',id:'late-call'}]);
});

for(const failure of ['channel','sideband'])test(`${failure} loss closes owned media and preserves work`,async t=>{
 const f=fixture(t);await f.client.start();await flush();const id=f.client.state.id;
 f.client.sync({id:'other-call',status:'error'},true);assert.equal(f.client.state.status,'connected');
 if(failure==='channel')f.peers[0].channel.dispatchEvent(new Event('close'));else f.client.sync({id,status:'error',error:'Sideband disconnected'},true);
 await flush();assert.equal(f.client.state.status,'ended');assert.equal(f.tracks[0].enabled,false);
 assert.equal(f.requests.at(-1)[1].body.id,id);assert.ok(f.errors.length);
});

test('transient media interruption recovers but persistent disconnection closes',async t=>{
 const f=fixture(t);await f.client.start();await flush();const peer=f.peers[0];
 peer.connectionState='disconnected';peer.dispatchEvent(new Event('connectionstatechange'));assert.equal(f.client.state.mediaStatus,'reconnecting');
 peer.connectionState='connected';peer.dispatchEvent(new Event('connectionstatechange'));await sleep(25);assert.equal(f.client.state.status,'connected');
 peer.connectionState='disconnected';peer.dispatchEvent(new Event('connectionstatechange'));await sleep(25);assert.equal(f.client.state.status,'ended');
});

test('provider command errors surface once without treating rejected speech as hangup',async t=>{
 const f=fixture(t);await f.client.start();await flush();
 f.peers[0].message({type:'error',error:{code:'content_filter'}});
 f.client.sync({id:f.client.state.id,status:'connected',error:'Voice provider reported an error: content_filter'},true);
 assert.equal(f.client.state.status,'connected');assert.deepEqual(f.errors,['Voice provider reported an error: content_filter']);
});

test('silent start never attaches srcObject or calls audio.play(), even when track arrives and resumePlayback fires',async t=>{
 const f=fixture(t,{rejectPlay:true,request:path=>path.endsWith('/config')?{available:true,replyMode:'silent'}:undefined});
 await f.client.start();await flush();
 const audio=f.audios[0];
 assert.equal(f.client.state.status,'connected');
 assert.equal(f.client.state.replyMode,'silent');
 assert.equal(f.client.state.muted,false);
 assert.equal(f.tracks[0].enabled,true);
 assert.equal(f.requests.find(([path])=>path.endsWith('/connect'))[1].body.replyMode,'silent');
 assert.ok(f.client.call.remoteStream,'remote stream is retained for a later spoken toggle');
 assert.equal(audio.srcObject,null);
 assert.equal(audio.srcObjectChanges.some(value=>value!==null),false,'srcObject must never be attached in silent mode');
 assert.equal(audio.plays,0);
 assert.equal(audio.muted,true);
 assert.equal(audio.paused,true);
 await f.client.callAudio.resumePlayback();await flush();
 assert.equal(audio.plays,0);
 assert.equal(f.client.state.playbackBlocked,false);
});

test('explicit replyMode overrides saved silent config on connect',async t=>{
 const f=fixture(t,{request:path=>path.endsWith('/config')?{available:true,replyMode:'silent'}:undefined});
 await f.client.start({replyMode:'spoken'});await flush();
 assert.equal(f.requests.find(([path])=>path.endsWith('/connect'))[1].body.replyMode,'spoken');
 assert.equal(f.client.state.replyMode,'spoken');
 assert.equal(f.audios[0].plays,1);
 assert.ok(f.audios[0].srcObject);
});

test('host-negotiated silent replyMode guards the audio sink before the first track',async t=>{
 const f=fixture(t,{request:path=>path.endsWith('/connect')?{id:'call-silent-host',provider:'live',sdp:'answer',replyMode:'silent'}:undefined});
 await f.client.start();await flush();
 assert.equal(f.client.state.replyMode,'silent');
 assert.equal(f.audios[0].srcObject,null);
 assert.equal(f.audios[0].srcObjectChanges.some(value=>value!==null),false);
 assert.equal(f.audios[0].plays,0);
 assert.equal(f.audios[0].muted,true);
});

test('live toggle silent -> spoken -> silent gates attachment on confirmation, detaches immediately on silent, and fences stale responses',async t=>{
 const pending=[];
 const f=fixture(t,{request:(path,options)=>{
  if(path.endsWith('/reply-mode')){const d=deferred();pending.push({body:options.body,d});return d.promise}
  return undefined;
 }});
 await f.client.start({replyMode:'silent'});await flush();
 const audio=f.audios[0],callId=f.client.state.id;
 assert.equal(audio.srcObject,null);assert.equal(audio.plays,0);assert.equal(audio.muted,true);

 // Switch silent -> spoken: must NOT attach or play before server confirms.
 const toSpoken=f.client.setReplyMode('spoken');
 assert.equal(pending.length,1);
 assert.deepEqual(pending[0].body,{id:callId,replyMode:'spoken'});
 assert.equal(audio.srcObject,null);assert.equal(audio.plays,0);assert.equal(audio.muted,true);
 assert.equal(f.client.state.replyMode,'silent');
 // Host sync must not clobber while toggle is in flight.
 f.client.sync({id:callId,status:'connected',replyMode:'silent'},true);
 assert.equal(audio.srcObject,null);
 pending[0].d.resolve({accepted:true,id:callId,replyMode:'spoken'});
 await toSpoken;await flush();
 assert.equal(f.client.state.replyMode,'spoken');
 assert.equal(audio.srcObject,f.client.call.remoteStream);
 assert.equal(audio.muted,false);assert.equal(audio.plays,1);

 // Switch spoken -> silent: must IMMEDIATELY mute, pause, and detach before HTTP returns.
 const toSilent=f.client.setReplyMode('silent');
 assert.equal(f.client.state.replyMode,'silent');
 assert.equal(audio.muted,true);assert.equal(audio.paused,true);assert.equal(audio.srcObject,null);
 assert.equal(f.client.callAudio.outputSilent,true);
 assert.equal(pending.length,2);
 assert.deepEqual(pending[1].body,{id:callId,replyMode:'silent'});
 pending[1].d.resolve({accepted:true,id:callId,replyMode:'silent'});
 await toSilent;await flush();
 assert.equal(audio.srcObject,null);assert.equal(audio.plays,1);

 // Rapid silent -> spoken -> silent serializes FIFO and fences the superseded spoken response.
 const staleSpoken=f.client.setReplyMode('spoken');
 const newerSilent=f.client.setReplyMode('silent');
 assert.equal(pending.length,3,'second toggle must wait in FIFO queue until first settles');
 assert.deepEqual(pending[2].body,{id:callId,replyMode:'spoken'});
 assert.equal(audio.srcObject,null);assert.equal(audio.muted,true);
 pending[2].d.resolve({accepted:true,id:callId,replyMode:'spoken'});
 await staleSpoken;await flush();
 assert.equal(f.client.state.replyMode,'silent');
 assert.equal(audio.srcObject,null);assert.equal(audio.muted,true);assert.equal(audio.plays,1);
 assert.equal(pending.length,4,'queued silent request dispatches only after spoken settles');
 assert.deepEqual(pending[3].body,{id:callId,replyMode:'silent'});
 pending[3].d.resolve({accepted:true,id:callId,replyMode:'silent'});
 await newerSilent;await flush();
 assert.equal(f.client.state.replyMode,'silent');
 assert.equal(audio.srcObject,null);assert.equal(audio.muted,true);assert.equal(audio.plays,1);

 // Rejected spoken toggle never attaches buffered audio.
 const rejectedSpoken=f.client.setReplyMode('spoken');
 pending[4].d.resolve({accepted:false,error:'Reply mode unavailable'});
 await rejectedSpoken;await flush();
 assert.equal(f.client.state.replyMode,'silent');
 assert.equal(audio.srcObject,null);assert.equal(audio.muted,true);assert.equal(audio.plays,1);
 assert.match(f.errors.at(-1),/Reply mode unavailable/);

 // Unversioned sync('spoken') never re-enables audio from silent; explicit control('call.replyMode') still works.
 f.client.sync({id:callId,status:'connected',replyMode:'spoken'},true);await flush();
 assert.equal(f.client.state.replyMode,'silent');
 assert.equal(audio.srcObject,null);assert.equal(audio.plays,1);
 const viaControlSpoken=f.client.control('call.replyMode',{...f.client.scope(),controlId:'rm-spoken',replyMode:'spoken'});
 pending[5].d.resolve({accepted:true,id:callId,replyMode:'spoken'});
 await viaControlSpoken;await flush();
 assert.equal(f.client.state.replyMode,'spoken');
 assert.equal(audio.srcObject,f.client.call.remoteStream);assert.equal(audio.plays,2);
 // Sync('silent') when spoken and idle safely mutes/detaches output.
 f.client.sync({id:callId,status:'connected',replyMode:'silent'},true);await flush();
 assert.equal(f.client.state.replyMode,'silent');
 assert.equal(audio.srcObject,null);assert.equal(audio.muted,true);assert.equal(audio.plays,2);
 const viaControl=f.client.control('call.replyMode',{...f.client.scope(),controlId:'rm-1',replyMode:'silent'});
 assert.equal(audio.srcObject,null);assert.equal(audio.muted,true);
 pending[6].d.resolve({accepted:true,id:callId,replyMode:'silent'});
 await viaControl;await flush();
 assert.equal(f.client.state.replyMode,'silent');
});

test('stale host sync(spoken) never restores srcObject or calls audio.play() after user selected silent, including after rejected silent POST',async t=>{
 const pending=[];
 const f=fixture(t,{request:(path,options)=>{
  if(path.endsWith('/reply-mode')){const d=deferred();pending.push({body:options.body,d});return d.promise}
  return undefined;
 }});
 await f.client.start({replyMode:'spoken'});await flush();
 const audio=f.audios[0],callId=f.client.state.id;
 assert.equal(f.client.state.replyMode,'spoken');
 assert.equal(audio.srcObject,f.client.call.remoteStream);
 assert.equal(audio.plays,1);

 // User selects silent; POST is rejected by host, yet silent sink guard remains authoritative.
 const failedSilent=f.client.setReplyMode('silent');
 assert.equal(f.client.state.replyMode,'silent');
 assert.equal(audio.srcObject,null);assert.equal(audio.muted,true);assert.equal(audio.paused,true);
 pending[0].d.resolve({accepted:false,error:'Temporary server error'});
 await failedSilent;await flush();
 assert.equal(f.client.state.replyMode,'silent');
 assert.equal(audio.srcObject,null);assert.equal(audio.muted,true);assert.equal(audio.plays,1);
 assert.match(f.errors.at(-1),/Temporary server error/);

 // Stale host sync snapshot reporting replyMode:'spoken' must NEVER re-enable audio.
 f.client.sync({id:callId,status:'connected',replyMode:'spoken'},true);await flush();
 assert.equal(f.client.state.replyMode,'silent');
 assert.equal(audio.srcObject,null);assert.equal(audio.muted,true);assert.equal(audio.paused,true);
 assert.equal(audio.plays,1);
 await f.client.callAudio.resumePlayback();await flush();
 assert.equal(audio.plays,1);
});

test('rapid spoken -> silent toggles serialize FIFO on the wire and continue after rejection',async t=>{
 const pending=[];
 const f=fixture(t,{request:(path,options)=>{
  if(path.endsWith('/reply-mode')){const d=deferred();pending.push({body:options.body,d});return d.promise}
  return undefined;
 }});
 await f.client.start({replyMode:'silent'});await flush();
 const audio=f.audios[0],callId=f.client.state.id;
 assert.equal(audio.plays,0);assert.equal(audio.srcObject,null);

 // Fire spoken then immediately silent: only spoken hits the wire first.
 const p1=f.client.setReplyMode('spoken');
 const p2=f.client.setReplyMode('silent');
 assert.equal(pending.length,1);
 assert.deepEqual(pending[0].body,{id:callId,replyMode:'spoken'});
 assert.equal(f.client.state.replyMode,'silent');
 assert.equal(audio.srcObject,null);assert.equal(audio.muted,true);

 // First request fails -> queued silent still dispatches in FIFO order, stale error suppressed.
 pending[0].d.reject(Error('Transient spoken failure'));
 await p1;await flush();
 assert.deepEqual(f.errors,[]);
 assert.equal(pending.length,2);
 assert.deepEqual(pending[1].body,{id:callId,replyMode:'silent'});
 pending[1].d.resolve({accepted:true,id:callId,replyMode:'silent'});
 await p2;await flush();
 assert.equal(f.client.state.replyMode,'silent');
 assert.equal(audio.srcObject,null);assert.equal(audio.plays,0);
});

test('setReplyMode while connecting guards silent immediately and reconciles once connect returns call.id',async t=>{
 const connectDeferred=deferred(),replyModePosts=[];
 const f=fixture(t,{request:(path,options)=>{
  if(path.endsWith('/connect'))return connectDeferred.promise;
  if(path.endsWith('/reply-mode')){const d=deferred();replyModePosts.push({body:options.body,d});return d.promise}
  return undefined;
 }});
 const starting=f.client.start({replyMode:'spoken'});
 await flush();
 assert.equal(f.client.state.status,'connecting');
 assert.equal(f.client.call.id,undefined);

 // Toggle silent while /api/voice/connect is already in flight with spoken.
 await f.client.setReplyMode('silent');
 assert.equal(f.client.state.replyMode,'silent');
 assert.equal(f.audios[0].muted,true);assert.equal(f.audios[0].srcObject,null);
 assert.equal(replyModePosts.length,0,'cannot POST /reply-mode before call.id exists');

 // Connect resolves reporting spoken; silent sink guard must hold and reconcile via POST /reply-mode.
 connectDeferred.resolve({id:'call-connecting-1',provider:'live',sdp:'answer',replyMode:'spoken'});
 await starting;await flush();
 assert.equal(f.client.state.replyMode,'silent');
 assert.equal(f.audios[0].srcObject,null);
 assert.equal(f.audios[0].srcObjectChanges.some(value=>value!==null),false);
 assert.equal(f.audios[0].plays,0);assert.equal(f.audios[0].muted,true);
 assert.equal(replyModePosts.length,1);
 assert.deepEqual(replyModePosts[0].body,{id:'call-connecting-1',replyMode:'silent'});
 replyModePosts[0].d.resolve({accepted:true,id:'call-connecting-1',replyMode:'silent'});
 await flush();
 assert.equal(f.client.state.replyMode,'silent');
 assert.equal(f.audios[0].plays,0);
});

test('reconnect, visibility, audioSession, and duplicate track events in silent mode never leak audio',async t=>{
 const audioSession=new EventTarget();audioSession.type='auto';audioSession.state='active';
 const f=fixture(t,{rejectPlay:true,audioSession});
 await f.client.start({replyMode:'silent'});await flush();
 const audio=f.audios[0],peer=f.peers[0],track=f.tracks[0],id=f.client.state.id;
 assert.equal(audio.plays,0);assert.equal(audio.srcObject,null);

 // Visibility cycle
 f.document.visibilityState='hidden';f.document.dispatchEvent(new Event('visibilitychange'));
 f.document.visibilityState='visible';f.document.dispatchEvent(new Event('visibilitychange'));
 // OS audioSession interruption/recovery
 audioSession.state='interrupted';audioSession.dispatchEvent(new Event('statechange'));
 audioSession.state='active';audioSession.dispatchEvent(new Event('statechange'));
 // Microphone track mute/unmute
 track.muted=true;track.dispatchEvent(new Event('mute'));
 track.muted=false;track.dispatchEvent(new Event('unmute'));
 // Peer media reconnect + second incoming track
 peer.connectionState='disconnected';peer.dispatchEvent(new Event('connectionstatechange'));
 peer.connectionState='connected';peer.dispatchEvent(new Event('connectionstatechange'));
 const trackEvent=new Event('track');trackEvent.streams=[{id:'remote-stream-2'}];peer.dispatchEvent(trackEvent);
 // Host control reconnect
 f.client.sync({id,status:'connected'},false);
 f.client.sync({id,status:'connected'},true);
 // Direct resumePlayback call
 await f.client.callAudio.resumePlayback();
 await flush();

 assert.equal(audio.plays,0);
 assert.equal(audio.srcObject,null);
 assert.equal(audio.srcObjectChanges.some(value=>value!==null),false);
 assert.equal(audio.muted,true);
 assert.equal(audio.paused,true);
 assert.equal(f.client.state.playbackBlocked,false);
 assert.equal(f.client.state.replyMode,'silent');
 assert.equal(f.client.state.muted,false);
 assert.equal(track.enabled,true);
});
