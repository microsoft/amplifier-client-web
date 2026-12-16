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

test('native PTT begin/commit/cancel wrappers return undefined rather than WebKit-unsupported Promises',()=>{
 // Execute the actual small adapter, without mounting the entire application.
 const source=readFileSync(new URL('../src/main.jsx',import.meta.url),'utf8');
 const start=source.indexOf('const ptt=window.__amplifierVoicePTT={');
 assert.notEqual(start,-1);
 const end=source.indexOf('\n  };',start);
 assert.notEqual(end,-1);
 const calls=[],voiceClient={current:Object.fromEntries(['begin','commit','cancel'].map(action=>[`${action}PushToTalk`,()=>{calls.push(action);return Promise.resolve()}]))};
 const window={};
 const ptt=Function('window','voiceClient',`${source.slice(start,end+5)};return ptt;`)(window,voiceClient);
 for(const action of ['begin','commit','cancel'])assert.equal(ptt[action](),undefined);
 assert.deepEqual(calls,['begin','commit','cancel']);assert.equal(window.__amplifierVoicePTT,ptt);
 voiceClient.current=null;
 for(const action of ['begin','commit','cancel'])assert.equal(ptt[action](),undefined);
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