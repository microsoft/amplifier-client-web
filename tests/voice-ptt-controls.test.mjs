import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {readFileSync} from 'node:fs';

const vite=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {LiveChatActivity}=await vite.ssrLoadModule('/src/work-shell.jsx');
const {VoiceSettings}=await vite.ssrLoadModule('/src/settings-personal.jsx');
test.after(()=>vite.close());
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const text=node=>typeof node==='string'?node:(node.children||[]).map(text).join('');
const voice={status:'connected',controlStatus:'ready',micMode:'push_to_talk',pttTalking:false,muted:true};

async function controls(t,value=voice){
 const calls=[];let root;
 await act(async()=>{root=create(React.createElement(LiveChatActivity,{voice:value,callActive:true,act:async(...args)=>calls.push(args)}))});
 t.after(async()=>{await act(async()=>root.unmount())});
 return {root,calls,button:()=>root.root.findByProps({'data-action':'call.ptt'})};
}

test('PTT pointer capture commits on release, without canceling on normal lost capture',async t=>{
 const f=await controls(t);let captured,focused=false,prevented=false;
 const event={button:0,pointerId:7,preventDefault:()=>{prevented=true},currentTarget:{focus:()=>{focused=true},setPointerCapture:id=>{captured=id}}};
 assert.equal(text(f.button()),'Hold to talk');assert.equal(f.button().props['aria-pressed'],false);
 await act(async()=>f.button().props.onPointerDown(event));
 assert.equal(captured,7);assert.equal(focused,true);assert.equal(prevented,true);
 await act(async()=>f.button().props.onPointerUp({pointerId:99})); // A second touch cannot release this hold.
 await act(async()=>f.button().props.onPointerUp({pointerId:7}));
 await act(async()=>f.button().props.onLostPointerCapture({pointerId:7}));
 assert.deepEqual(f.calls,[['call.ptt',{action:'begin'}],['call.ptt',{action:'commit'}]]);
});

for(const eventName of ['onPointerCancel','onLostPointerCapture','onBlur'])test(`${eventName} cancels an unfinished PTT hold`,async t=>{
 const f=await controls(t);
 await act(async()=>f.button().props.onPointerDown({button:0,pointerId:1,preventDefault(){},currentTarget:{focus(){},setPointerCapture(){}}}));
 await act(async()=>f.button().props[eventName]({pointerId:1}));
 assert.deepEqual(f.calls,[['call.ptt',{action:'begin'}],['call.ptt',{action:'cancel'}]]);
});

test('idle Escape is not swallowed and sends no cancel request',async t=>{
 const f=await controls(t);let prevented=false,stopped=false;
 await act(async()=>f.button().props.onKeyDown({key:'Escape',preventDefault(){prevented=true},stopPropagation(){stopped=true}}));
 assert.equal(prevented,false);assert.equal(stopped,false);assert.deepEqual(f.calls,[]);
});

for(const eventName of ['onPointerCancel','onLostPointerCapture'])test(`unrelated ${eventName} pointer cannot cancel the active hold`,async t=>{
 const f=await controls(t);
 await act(async()=>f.button().props.onPointerDown({button:0,pointerId:7,preventDefault(){},currentTarget:{focus(){},setPointerCapture(){}}}));
 await act(async()=>f.button().props[eventName]({pointerId:99}));
 assert.deepEqual(f.calls,[['call.ptt',{action:'begin'}]]);
 await act(async()=>f.button().props.onPointerUp({pointerId:7}));
 assert.deepEqual(f.calls,[['call.ptt',{action:'begin'}],['call.ptt',{action:'commit'}]]);
});

test('failed pointer capture leaves no stuck hold and the next pointer can talk',async t=>{
 const f=await controls(t);
 await act(async()=>f.button().props.onPointerDown({button:0,pointerId:7,preventDefault(){},currentTarget:{focus(){},setPointerCapture(){throw Error('No active pointer')}}}));
 assert.deepEqual(f.calls,[]);
 await act(async()=>f.button().props.onPointerDown({button:0,pointerId:8,preventDefault(){},currentTarget:{focus(){},setPointerCapture(){}}}));
 await act(async()=>f.button().props.onPointerUp({pointerId:8}));
 assert.deepEqual(f.calls,[['call.ptt',{action:'begin'}],['call.ptt',{action:'commit'}]]);
});

for(const value of [{status:'connecting'}, {status:'ending'}, {controlStatus:'reconnecting'}, {controlStatus:'error'}])test(`PTT is disabled without connected and ready control (${JSON.stringify(value)})`,async t=>{
 const f=await controls(t,{...voice,...value});assert.equal(f.button().props.disabled,true);
});

test('PTT is enabled only when connected and ready',async t=>{
 const f=await controls(t);assert.equal(f.button().props.disabled,false);
});

test('focused Space holds once; key-up commits; Escape and unmount cancel',async t=>{
 const f=await controls(t);let stopped=false;
 const key=(value,repeat=false)=>({key:value,repeat,preventDefault(){},stopPropagation(){stopped=true}});
 await act(async()=>f.button().props.onKeyDown(key(' ')));
 await act(async()=>f.button().props.onKeyDown(key(' ',true)));
 await act(async()=>f.button().props.onKeyUp(key(' ')));
 assert.deepEqual(f.calls.map(([,args])=>args.action),['begin','commit']);
 await act(async()=>f.button().props.onKeyDown(key(' ')));
 await act(async()=>f.button().props.onKeyDown(key('Escape')));
 await act(async()=>f.button().props.onKeyUp(key(' ')));
 assert.equal(stopped,true);assert.deepEqual(f.calls.map(([,args])=>args.action),['begin','commit','begin','cancel']);
 await act(async()=>f.button().props.onKeyDown(key(' ')));
 await act(async()=>f.root.update(React.createElement(LiveChatActivity,{callActive:false})));
 assert.equal(f.calls.at(-1)[1].action,'cancel');
});

test('PTT announces listening while open-mic retains its existing mute control',async t=>{
 const f=await controls(t,{...voice,pttTalking:true,muted:false});
 assert.equal(text(f.button()),'Listening…');assert.equal(f.button().props['aria-pressed'],true);
 await act(async()=>f.root.update(React.createElement(LiveChatActivity,{voice:{status:'connected',micMode:'open_mic',muted:false},callActive:true,act:async(...args)=>f.calls.push(args)})));
 assert.equal(f.root.root.findAllByProps({'data-action':'call.ptt'}).length,0);
 const mute=f.root.root.findByProps({'data-action':'call.mute'});
 assert.equal(mute.props['aria-label'],'Mute microphone');
 await act(async()=>mute.props.onClick());
 assert.deepEqual(f.calls,[['call.mute',{muted:true}]]);
});

test('PTT hides the open-mic muted row and announces nonfatal delivery notices',async t=>{
 const notice='Push-to-talk could not send that turn.',f=await controls(t,{...voice,pttNotice:notice});
 assert.ok(!text(f.root.toJSON()).includes('Microphone muted. Replies and work continue.'));
 assert.ok(f.root.root.findAllByProps({role:'status'}).some(node=>text(node)===notice));
 await act(async()=>f.root.update(React.createElement(LiveChatActivity,{voice:{...voice,micMode:'open_mic'},callActive:true,act:async()=>{}})));
 assert.ok(text(f.root.toJSON()).includes('Microphone muted. Replies and work continue.'));
});

function loadVoiceBridge({voiceClient,pttStartRef,startingCall={current:false},startGenRef={current:0},setVoiceStarting=()=>{}}){
 const source=readFileSync(new URL('../src/main.jsx',import.meta.url),'utf8');
 const start=source.indexOf('const ptt=window.__amplifierVoicePTT={');
 assert.notEqual(start,-1);
 const end=source.indexOf('\n  };',start);
 assert.notEqual(end,-1);
 const window={};
 const ptt=Function('window','voiceClient','pttStartRef','startingCall','startGenRef','setVoiceStarting',`${source.slice(start,end+5)};return ptt;`)(window,voiceClient,pttStartRef,startingCall,startGenRef,setVoiceStarting);
 return {window,ptt,source};
}

test('native PTT begin/commit/cancel wrappers return undefined rather than WebKit-unsupported Promises',()=>{
 const calls=[],replyModes=[],starts=[],mutedCalls=[],ends=[];
 const voiceClient={current:{
  call:{micMode:'push_to_talk',closing:false,closed:false},
  ...Object.fromEntries(['begin','commit','cancel'].map(action=>[`${action}PushToTalk`,()=>{calls.push(action);return Promise.resolve()}])),
  setReplyMode:mode=>{replyModes.push(mode);return Promise.resolve()},
  setMuted:value=>{mutedCalls.push(value);voiceClient.current.state.muted=value},
  end:()=>{ends.push('end');return Promise.resolve()},
  state:{status:'connected',micMode:'push_to_talk',replyMode:'silent',muted:true,pttTalking:false},
 }};
 const pttStartRef={current:opts=>{starts.push(opts);return 'started'}};
 const startingCall={current:false},startGenRef={current:0};
 const {window,ptt}=loadVoiceBridge({voiceClient,pttStartRef,startingCall,startGenRef});
 for(const action of ['begin','commit','cancel'])assert.equal(ptt[action](),undefined);
 assert.equal(ptt.setReplyMode('spoken'),true);
 assert.equal(ptt.setReplyMode('bogus'),false);
 assert.equal(ptt.toggleMute(),false,'push-to-talk call rejects open-mic toggleMute');
 assert.equal(ptt.start({replyMode:'silent'}),'started');
 assert.deepEqual(ptt.state(),{status:'connected',starting:false,micMode:'push_to_talk',replyMode:'silent',muted:true,pttTalking:false});
 assert.equal(ptt.end(),true);
 assert.equal(startGenRef.current,1);
 assert.deepEqual(ends,['end']);
 assert.deepEqual(calls,['begin','commit','cancel']);assert.deepEqual(replyModes,['spoken']);assert.deepEqual(mutedCalls,[]);assert.deepEqual(starts,[{replyMode:'silent'}]);assert.equal(window.__amplifierVoicePTT,ptt);
 voiceClient.current=null;
 for(const action of ['begin','commit','cancel'])assert.equal(ptt[action](),undefined);
 assert.equal(ptt.setReplyMode('silent'),false);
 assert.equal(ptt.toggleMute(),false);
 assert.equal(ptt.end(),true);
 assert.deepEqual(ptt.state(),{status:'idle',starting:false,micMode:'open_mic',replyMode:'spoken',muted:false,pttTalking:false});
});

test('window.__amplifierVoicePTT.end() during pre-connect start() aborts startup before call.start is dispatched',async()=>{
 for(const cancelStage of ['ensureSession','view.update']){
  let resolveEnsure,resolveView;
  const ensurePending=new Promise(r=>{resolveEnsure=r});
  const viewPending=new Promise(r=>{resolveView=r});
  const dispatched=[],errors=[],voiceStartingUpdates=[];
  const startingCall={current:false},startGenRef={current:0},voiceClient={current:null};
  const dictationControl={current:{cancel(){}}},latest={current:{voiceConfiguration:{available:true}}},state=latest.current;
  const setVoiceStarting=value=>voiceStartingUpdates.push(value);
  const setError=()=>{};
  const reportError=error=>errors.push(error);
  const ensureSession=()=>ensurePending;
  const dispatch=(action,args)=>{
   dispatched.push([action,args]);
   if(action==='view.update')return viewPending;
   return Promise.resolve({accepted:true});
  };
  let startCallFn;
  const pttStartRef={current:opts=>{void startCallFn(opts);return 'started'}};
  const {ptt,source}=loadVoiceBridge({voiceClient,pttStartRef,startingCall,startGenRef,setVoiceStarting});
  const fnStart=source.indexOf('async function startCall(options={}){');
  assert.notEqual(fnStart,-1);
  const fnEnd=source.indexOf('\n',fnStart);
  startCallFn=Function('dictationControl','latest','state','dispatch','startingCall','startGenRef','setVoiceStarting','setError','ensureSession','voiceClient','reportError',`${source.slice(fnStart,fnEnd)};return startCall;`)(dictationControl,latest,state,dispatch,startingCall,startGenRef,setVoiceStarting,setError,ensureSession,voiceClient,reportError);

  assert.equal(ptt.state().starting,false);
  const startPromise=startCallFn({replyMode:'silent'});
  assert.equal(ptt.state().starting,true);
  if(cancelStage==='ensureSession'){
   assert.equal(ptt.end(),true);
   assert.equal(ptt.state().starting,false);
   resolveEnsure();
   await startPromise;
   assert.deepEqual(dispatched,[],'cancelling during ensureSession must skip both view.update and call.start');
  }else{
   resolveEnsure();
   await new Promise(r=>setImmediate(r));
   assert.equal(dispatched.length,1);
   assert.equal(dispatched[0][0],'view.update');
   assert.equal(ptt.state().starting,true);
   assert.equal(ptt.end(),true);
   assert.equal(ptt.state().starting,false);
   resolveView({accepted:true});
   await startPromise;
   assert.equal(dispatched.some(([action])=>action==='call.start'),false,'cancelling during view.update must abort before call.start');
  }
  assert.deepEqual(errors,[]);
  assert.equal(voiceStartingUpdates.at(-1),false);
 }
});

test('window.__amplifierVoicePTT.toggleMute() and state().starting behave cleanly',()=>{
 const mutedCalls=[],replyModes=[];
 const startingCall={current:false},startGenRef={current:0};
 const voiceClient={current:{
  call:{micMode:'open_mic',closing:false,closed:false},
  state:{status:'connecting',micMode:'open_mic',replyMode:'spoken',muted:false,pttTalking:false},
  setMuted:value=>{mutedCalls.push(value);voiceClient.current.state.muted=value},
  setReplyMode:mode=>{replyModes.push(mode);return Promise.resolve()},
  end:()=>Promise.resolve(),
 }};
 const {ptt}=loadVoiceBridge({voiceClient,pttStartRef:{current:()=>'started'},startingCall,startGenRef});
 // Active open-mic call (connecting or connected) supports toggleMute and setReplyMode.
 assert.equal(ptt.state().starting,false);
 startingCall.current=true;
 assert.equal(ptt.state().starting,true);
 assert.equal(ptt.setReplyMode('silent'),true);
 assert.deepEqual(replyModes,['silent']);
 assert.equal(ptt.toggleMute(),true);
 assert.equal(ptt.state().muted,true);
 assert.equal(ptt.toggleMute(),true);
 assert.equal(ptt.state().muted,false);
 assert.deepEqual(mutedCalls,[true,false]);
 // Closing or absent call rejects toggleMute and setReplyMode.
 voiceClient.current.call.closing=true;
 assert.equal(ptt.toggleMute(),false);
 assert.equal(ptt.setReplyMode('spoken'),false);
 voiceClient.current.call=null;
 assert.equal(ptt.toggleMute(),false);
 assert.equal(ptt.setReplyMode('spoken'),false);
 // end() clears starting even when no call exists yet.
 assert.equal(ptt.end(),true);
 assert.equal(ptt.state().starting,false);
});

test('live call speaker toggle switches silent and spoken replies independently of microphone mute',async t=>{
 const f=await controls(t,{status:'connected',controlStatus:'ready',micMode:'open_mic',replyMode:'spoken',muted:false});
 const speaker=()=>f.root.root.findByProps({'data-action':'call.replyMode'});
 assert.equal(speaker().props['aria-pressed'],false);
 assert.equal(speaker().props['aria-label'],'Switch to silent replies');
 await act(async()=>speaker().props.onClick());
 assert.deepEqual(f.calls,[['call.replyMode',{replyMode:'silent'}]]);
 await act(async()=>f.root.update(React.createElement(LiveChatActivity,{voice:{status:'connected',controlStatus:'ready',micMode:'open_mic',replyMode:'silent',muted:false},callActive:true,act:async(...args)=>f.calls.push(args)})));
 assert.equal(speaker().props['aria-pressed'],true);
 assert.equal(speaker().props['aria-label'],'Turn on spoken replies');
 assert.ok(text(f.root.toJSON()).includes('Silent replies.'));
 await act(async()=>speaker().props.onClick());
 assert.deepEqual(f.calls,[['call.replyMode',{replyMode:'silent'}],['call.replyMode',{replyMode:'spoken'}]]);
 await act(async()=>f.root.update(React.createElement(LiveChatActivity,{voice:{status:'ending',replyMode:'silent'},callActive:true,act:async()=>{}})));
 assert.equal(speaker().props.disabled,true);
});

for(const accepted of [true,false])test(`voice replies saves only its own setting and reports ${accepted?'success':'rejection'}`,async t=>{
 const calls=[],config={available:true,source:'environment'},state={settings:{},voiceConfiguration:config};let root;
 let resolve;const pending=new Promise(done=>{resolve=done});
 const dispatch=async(name,args)=>{calls.push([name,args]);return name==='voice.configure'?pending:{accepted:true}};
 await act(async()=>{root=create(React.createElement(VoiceSettings,{state,act:dispatch}))});
 t.after(async()=>{await act(async()=>root.unmount())});
 const select=()=>root.root.findByProps({id:'voice-reply-mode'});
 assert.equal(select().props.value,'spoken');
 assert.equal(root.root.findByProps({htmlFor:'voice-reply-mode'}).children[0],'Voice replies');
 assert.deepEqual(select().findAllByType('option').map(text),['Spoken (talk back)','Silent (actions & on-screen text)']);
 let saving;
 await act(async()=>{saving=select().props.onChange({target:{value:'silent'}})});
 assert.equal(select().props.disabled,true);
 assert.ok(root.root.findAllByProps({role:'status'}).some(node=>text(node).includes('Saving voice replies')));
 await act(async()=>{resolve({accepted,error:accepted?undefined:'Reply mode rejected'});await saving});
 assert.equal(select().props.disabled,false);
 assert.deepEqual(calls,[['voice.configuration',undefined],['voice.configure',{replyMode:'silent'}]]);
 if(accepted){
  assert.ok(root.root.findAllByProps({role:'status'}).some(node=>text(node).includes('Voice replies saved')));
  await act(async()=>root.update(React.createElement(VoiceSettings,{state:{...state,voiceConfiguration:{...config,replyMode:'silent'}},act:dispatch})));
  assert.equal(select().props.value,'silent');
 }else{
  assert.equal(select().props.value,'spoken');
  assert.equal(text(root.root.findByProps({role:'alert'})),'Reply mode rejected');
 }
 assert.equal(root.root.findByProps({id:'voice-api-key'}).props.value,'','reply-mode writes never alter the existing key draft');
});

for(const accepted of [true,false])test(`microphone mode saves only its own setting and reports ${accepted?'success':'rejection'}`,async t=>{
 const calls=[],config={available:true,source:'environment'},state={settings:{},voiceConfiguration:config};let root;
 let resolve;const pending=new Promise(done=>{resolve=done});
 const dispatch=async(name,args)=>{calls.push([name,args]);return name==='voice.configure'?pending:{accepted:true}};
 await act(async()=>{root=create(React.createElement(VoiceSettings,{state,act:dispatch}))});
 t.after(async()=>{await act(async()=>root.unmount())});
 const select=()=>root.root.findByProps({id:'voice-microphone-mode'});
 assert.equal(select().props.value,'open_mic');
 assert.equal(root.root.findByProps({htmlFor:'voice-microphone-mode'}).children[0],'Microphone mode');
 assert.deepEqual(select().findAllByType('option').map(text),['Open mic','Push-to-talk']);
 assert.match(text(root.root.findByProps({id:'voice-microphone-mode-help'})),/Push-to-talk uses Realtime/);
 assert.match(text(root.root.findByProps({id:'voice-microphone-mode-help'})),/click-only assistive technology/);
 let saving;
 await act(async()=>{saving=select().props.onChange({target:{value:'push_to_talk'}})});
 assert.equal(select().props.disabled,true);
 assert.ok(root.root.findAllByProps({role:'status'}).some(node=>text(node).includes('Saving microphone mode')));
 await act(async()=>{resolve({accepted,error:accepted?undefined:'Mode rejected'});await saving});
 assert.equal(select().props.disabled,false);
 assert.deepEqual(calls,[['voice.configuration',undefined],['voice.configure',{micMode:'push_to_talk'}]]);
 if(accepted){
  assert.ok(root.root.findAllByProps({role:'status'}).some(node=>text(node).includes('Microphone mode saved')));
  await act(async()=>root.update(React.createElement(VoiceSettings,{state:{...state,voiceConfiguration:{...config,micMode:'push_to_talk'}},act:dispatch})));
  assert.equal(select().props.value,'push_to_talk');
 }else{
  assert.equal(select().props.value,'open_mic');
  assert.equal(text(root.root.findByProps({role:'alert'})),'Mode rejected');
 }
 assert.equal(root.root.findByProps({id:'voice-api-key'}).props.value,'','microphone-mode writes never alter the existing key draft');
});