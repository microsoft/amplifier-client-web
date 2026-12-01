// Production desktop/UI-use components with a synthetic effect-refusing peer.
// Preference posts below are recorded in memory, never sent to an app/device.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {DesktopReadiness}=await vite.ssrLoadModule('/src/desktop-readiness.jsx');
const {UIUsePanel}=await vite.ssrLoadModule('/src/ui-use.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;test.after(()=>vite.close());
const text=node=>typeof node==='string'?node:(node.children||[]).map(text).join('');
const control=(root,name)=>root.root.findByProps({'aria-label':name});
const button=(root,label)=>root.root.findAllByType('button').find(node=>text(node)===label);
const report=scope=>({
 csrf:'synthetic-csrf',
 hostInstanceId:'fixture-host',featureSetup:{supported:false,reason:'Fixture does not install support'},
 preferences:{target:scope==='global'?'managed':'connected',selection:scope==='global'?'standard':'configured'},
 target:scope==='global'?'managed':'connected',
 targets:[{id:'managed',label:'Amplifier browser',ready:true},{id:'connected',label:'Fixture connected browser',ready:true}],
 computer:{detail:'No actual executor or device in this fixture.'},
});
function peer(t,{stateRead}={}){
 const calls=[];
 t.mock.method(globalThis,'fetch',async(path,options={})=>{
  const url=new URL(path,'https://fixture.invalid'),sid=url.searchParams.get('sessionId');
  const name=url.pathname.split('/').at(-1),body=options.body?JSON.parse(options.body):null;
  calls.push({path,method:options.method||'GET',sid,name,body});
  if(name==='state')return new Response(JSON.stringify(stateRead?await stateRead(sid):report(sid?'chat':'global')));
  assert.equal(name,'preferences','fixture refuses computer/browser/grant/install operations');
  return new Response(JSON.stringify({status:'ready'}));
 });
 return calls;
}
const selectionOptions=root=>control(root,'UI preference scope').findAllByType('option').map(node=>node.props.value);

for(const selectedSessionId of [undefined,'selected-chat'])test(`global desktop Settings never borrows selected chat: ${selectedSessionId||'none'}`,async t=>{
 const calls=peer(t),actions=[];let root;
 try{
  await act(async()=>root=create(React.createElement(DesktopReadiness,{
   state:{selectedSessionId,view:{}},session:{id:'explicit-chat'},globalOnly:true,
   act:async(...args)=>{actions.push(args);return {accepted:true}},
  })));
  assert.equal(calls[0].path,'/api/ui-use/v1/state');
  assert.deepEqual(selectionOptions(root),['global']);
  assert.equal(control(root,'UI preference scope').props.value,'global');
  assert.equal(control(root,'Browser target').props.value,'managed','global projection, not selected-chat preference');
  for(const label of ['Stop agent access','Resume agent access','Capture desktop','Open controls in canvas'])assert.equal(button(root,label),undefined,label+' stays chat-only');
  assert.equal(root.root.findAllByProps({'aria-label':'Website address'}).length,0);
  await act(async()=>control(root,'UI model selection').props.onChange({target:{value:'configured'}}));
  await act(async()=>control(root,'Browser target').props.onChange({target:{value:'connected'}}));
  await act(async()=>button(root,'Restore defaults').props.onClick());
  assert.deepEqual(calls.filter(row=>row.method==='POST').map(row=>({sid:row.sid,body:row.body})),[
   {sid:null,body:{scope:'global',selection:'configured'}},
   {sid:null,body:{scope:'global',target:'connected'}},
   {sid:null,body:{scope:'global',reset:true}},
  ]);
  assert.deepEqual(actions,[]);
 }finally{await act(async()=>root?.unmount())}
});

for(const target of ['explicit','selected'])test(`legitimate ${target} chat entry preserves chat/workspace/all-chat preference choices`,async t=>{
 const calls=peer(t);let root;
 const sid=target==='explicit'?'explicit-chat':'selected-chat';
 try{
  await act(async()=>root=create(React.createElement(UIUsePanel,{
   state:{selectedSessionId:'selected-chat'},session:target==='explicit'?{id:sid}:undefined,act:()=>assert.fail('No app action expected'),
  })));
  assert.equal(calls[0].sid,sid);
  assert.deepEqual(selectionOptions(root),['global','workspace','chat']);
  assert.equal(control(root,'UI preference scope').props.value,'chat');
  assert.equal(control(root,'Browser target').props.value,'connected');
  assert.ok(button(root,'Capture desktop'),'legitimate chat retains existing desktop controls without activating them');
  assert.ok(button(root,'Stop agent access'));
  for(const scope of ['chat','workspace','global']){
   await act(async()=>control(root,'UI preference scope').props.onChange({target:{value:scope}}));
   await act(async()=>control(root,'UI model selection').props.onChange({target:{value:'standard'}}));
   await act(async()=>button(root,scope==='global'?'Restore defaults':'Use inherited preferences').props.onClick());
  }
  assert.deepEqual(calls.filter(row=>row.method==='POST').map(row=>({sid:row.sid,body:row.body})),[
   ...['chat','workspace','global'].flatMap(scope=>[
    {sid,body:{scope,selection:'standard'}},{sid,body:{scope,reset:true}},
   ]),
  ]);
 }finally{await act(async()=>root?.unmount())}
});

test('late chat projection and retained chat callback cannot cross into Global Settings',async t=>{
 let release,delayed=false;const calls=peer(t,{stateRead:async sid=>{
  if(sid&&delayed)return new Promise(resolve=>release=resolve);
  return report(sid?'chat':'global');
 }});let root;
 let globalOnly=false;
 const render=()=>React.createElement(UIUsePanel,{state:{selectedSessionId:'selected-chat'},globalOnly,act:()=>assert.fail('No app action expected')});
 try{
  await act(async()=>root=create(render()));
  await act(async()=>control(root,'UI preference scope').props.onChange({target:{value:'workspace'}}));
  const stale=control(root,'Browser target').props.onChange;
  globalOnly=true;await act(async()=>root.update(render()));
  assert.deepEqual(selectionOptions(root),['global']);
  assert.equal(control(root,'UI preference scope').props.value,'global');
  const before=calls.length;
  await act(async()=>stale({target:{value:'managed'}}));
  assert.equal(calls.length,before,'unmounted source callbacks cannot issue preferences for a departed chat');
  globalOnly=false;delayed=true;await act(async()=>root.update(render()));
  globalOnly=true;await act(async()=>root.update(render()));
  await act(async()=>release(report('chat')));
  assert.deepEqual(selectionOptions(root),['global']);
  assert.equal(control(root,'Browser target').props.value,'managed');
 }finally{await act(async()=>root?.unmount())}
});

test('switching selected chats resets scope and rejects a late result from the previous identity',async t=>{
 let resolveOld;const calls=peer(t,{stateRead:async sid=>sid==='chat-old'?new Promise(resolve=>resolveOld=resolve):report(sid?'chat':'global')});let root;
 let selectedSessionId='chat-old';
 const render=()=>React.createElement(UIUsePanel,{state:{selectedSessionId},act:()=>assert.fail('No app action expected')});
 try{
  await act(async()=>root=create(render()));
  selectedSessionId='chat-new';await act(async()=>root.update(render()));
  await act(async()=>resolveOld({...report('chat'),preferences:{target:'stale-old',selection:'standard'}}));
  assert.equal(control(root,'Browser target').props.value,'connected');
  assert.equal(control(root,'UI preference scope').props.value,'chat');
  await act(async()=>control(root,'UI model selection').props.onChange({target:{value:'standard'}}));
  assert.equal(calls.find(row=>row.method==='POST').sid,'chat-new');
 }finally{await act(async()=>root?.unmount())}
});

for(const pendingAt of ['post','refresh'])test(`a pending preference ${pendingAt} cannot refresh or overwrite a later Global Settings panel`,async t=>{
 const calls=[];let releasePost,releaseRefresh,refreshStarted=false,root;
 t.mock.method(globalThis,'fetch',async(path,options={})=>{
  const url=new URL(path,'https://fixture.invalid'),sid=url.searchParams.get('sessionId');
  calls.push({sid,method:options.method||'GET',path:url.pathname});
  if(options.method==='POST'){
   assert.equal(url.pathname,'/api/ui-use/v1/preferences');
   if(pendingAt==='post')await new Promise(resolve=>releasePost=resolve);
   refreshStarted=true;
   return new Response(JSON.stringify({status:'ready'}));
  }
  if(sid&&refreshStarted&&pendingAt==='refresh')return new Promise(resolve=>releaseRefresh=()=>resolve(new Response(JSON.stringify({...report('chat'),preferences:{target:'late-chat',selection:'configured'}}))));
  return new Response(JSON.stringify(report(sid?'chat':'global')));
 });
 let globalOnly=false;
 const render=()=>React.createElement(UIUsePanel,{state:{selectedSessionId:'old-chat'},globalOnly,act:()=>assert.fail('No app action expected')});
 try{
  await act(async()=>root=create(render()));
  let sent;await act(async()=>{sent=control(root,'UI model selection').props.onChange({target:{value:'standard'}})});
  assert.equal(calls.filter(row=>row.method==='POST').length,1);
  globalOnly=true;await act(async()=>root.update(render()));
  assert.deepEqual(selectionOptions(root),['global']);
  const before=calls.length;
  await act(async()=>{if(pendingAt==='post')releasePost();else releaseRefresh();await sent});
  assert.equal(calls.length,before,'departed chat completion issues no extra state read');
  assert.deepEqual(selectionOptions(root),['global']);
  assert.equal(control(root,'Browser target').props.value,'managed');
  assert.equal(root.root.findAllByProps({role:'alert'}).length,0);
 }finally{await act(async()=>root?.unmount())}
});