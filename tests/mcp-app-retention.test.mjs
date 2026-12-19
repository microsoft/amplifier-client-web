import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect,useState} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
globalThis.document={visibilityState:'visible',addEventListener(){},removeEventListener(){}};
globalThis.location={origin:'http://127.0.0.1',search:''};
globalThis.window={addEventListener(){},removeEventListener(){}};
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {RetainedCanvasResource,canvasResourceIdentity,isPoolableCanvas,DEFAULT_CANVAS_POOL_SIZE}=await vite.ssrLoadModule('/src/canvas-workspace.jsx');
const {McpAppVisibilityProvider,useMcpAppVisibility}=await vite.ssrLoadModule('/src/mcp-app-lifecycle.jsx');
const {CanvasViewControls,CanvasControl,CanvasPrimaryAction,CanvasControlsHost,CanvasPrimaryActionsHost,usePrimaryCanvas}=await vite.ssrLoadModule('/src/canvas-controls.jsx');
test.after(()=>vite.close());
const snapshot=id=>({identity:id,state:{canvas:{kind:'mcp-app',open:true}},mcp:true});
test('native Canvas App revision updates keep its existing dirty-state owner; selected version and actual MCP document replacement do not',()=>{
 const state={selectedSessionId:'chat',canvas:{kind:'html',app:{id:'native'}}};
 const view={viewId:'primary',resourceId:'app',resourceRevision:'one',generation:1,renderer:'builtin.canvas.html',choices:[]};
 assert.equal(canvasResourceIdentity(state,view),canvasResourceIdentity(state,{...view,resourceRevision:'two',generation:2}));
 assert.notEqual(canvasResourceIdentity(state,view),canvasResourceIdentity(state,{...view,selectedVersion:2}));
 const mcp={...state,canvas:{kind:'mcp-app'}};
 assert.notEqual(canvasResourceIdentity(mcp,view),canvasResourceIdentity(mcp,{...view,resourceRevision:'two'}));
 assert.equal(canvasResourceIdentity(mcp,{...view,renderIdentity:'stable'}),canvasResourceIdentity(mcp,{...view,renderIdentity:'stable',resourceRevision:'two'}));
});

test('actual retained React slot defers removal; latest committed target wins without remounting an intermediate App',async()=>{
 const events=[],pending=new Map();
 function View({identity,lifecycleRef}){
  useLayoutEffect(()=>{events.push('mount:'+identity);lifecycleRef.current={retire:()=>{events.push('retire:'+identity);return new Promise(resolve=>pending.set(identity,resolve));}};return()=>events.push('remove:'+identity)},[]);
  return React.createElement('iframe',{'data-id':identity});
 }
 let component;const render=(id,extra={})=>React.createElement(RetainedCanvasResource,{desired:id?snapshot(id):null,open:true,View,...extra});
 await act(async()=>{component=create(render('a'))});
 try{
  await act(async()=>component.update(render('b')));
  assert.equal(component.root.findByType('iframe').props['data-id'],'a');
  assert.deepEqual(events,['mount:a','retire:a']);
  await act(async()=>component.update(render('c')));
  assert.deepEqual(events,['mount:a','retire:a']);
  await act(async()=>pending.get('a')('acknowledged'));
  assert.deepEqual(events,['mount:a','retire:a','remove:a','mount:c']);
  await act(async()=>component.update(render(null)));
  assert.equal(component.root.findByType('iframe').props['data-id'],'c');
  await act(async()=>pending.get('c')('timeout'));
  assert.equal(component.root.findAllByType('iframe').length,0);
 }finally{await act(async()=>component.unmount())}
});
test('hide and optimistic failed navigation retain the exact component and draft; confirmed A-B-A retirement never revives the closed instance',async()=>{
 let mounts=0,removes=0,retireCount=0,settle;const draft={value:'kept'};
 function View({lifecycleRef}){
  useLayoutEffect(()=>{mounts++;lifecycleRef.current={retire:()=>{retireCount++;return new Promise(resolve=>settle=resolve)}};return()=>{removes++}},[]);
  return React.createElement('input',{defaultValue:draft.value});
 }
 let component;const render=(id,extra={})=>React.createElement(RetainedCanvasResource,{desired:id?snapshot(id):null,open:true,View,...extra});
 await act(async()=>{component=create(render('a'))});
 try{
  const original=component.root.findByType('input');
  await act(async()=>component.update(render('a',{open:false,hidden:true})));
  await act(async()=>component.update(render(null,{pending:true})));
  await act(async()=>component.update(render('a')));
  assert.equal(component.root.findByType('input'),original);assert.equal(retireCount,0);
  await act(async()=>component.update(render('b')));
  await act(async()=>component.update(render('a')));
  await act(async()=>settle('acknowledged'));
  assert.equal(mounts,2);assert.equal(removes,1);assert.equal(retireCount,1);
 }finally{await act(async()=>component.unmount())}
});
test('new hidden resource is not initialized and pending navigation after retirement cannot mount a stale destination',async()=>{
 const mounts=[];let settle;
 function View({identity,lifecycleRef}){
  useLayoutEffect(()=>{mounts.push(identity);lifecycleRef.current={retire:()=>new Promise(resolve=>settle=resolve)}},[]);
  return React.createElement('iframe');
 }
 let component;const render=(id,open=true,pending=false)=>React.createElement(RetainedCanvasResource,{desired:id?snapshot(id):null,open,pending,View});
 await act(async()=>{component=create(render('a',false))});
 try{
  assert.deepEqual(mounts,[]);
  await act(async()=>component.update(render('a')));
  await act(async()=>component.update(render('b')));
  await act(async()=>component.update(render(null,false,true)));
  await act(async()=>settle('failed'));
  assert.equal(component.root.findAllByType('iframe').length,0);
  await act(async()=>component.update(render('c')));
  assert.deepEqual(mounts,['a','c']);
 }finally{await act(async()=>component.unmount())}
});
for(const hidden of ['library','suppressed','pending'])test(`new resource admission waits for actual visibility (${hidden})`,async()=>{
 let mounts=0,component;
 function View(){useLayoutEffect(()=>{mounts++},[]);return React.createElement('iframe');}
 const render=active=>React.createElement(McpAppVisibilityProvider,{visible:active||hidden!=='suppressed'},React.createElement(RetainedCanvasResource,{desired:snapshot('new'),open:true,hidden:!active&&hidden==='library',pending:!active&&hidden==='pending',View}));
 await act(async()=>{component=create(render(false))});
 try{
  assert.equal(mounts,0);assert.equal(component.root.findAllByType('iframe').length,0);
  await act(async()=>component.update(render(true)));assert.equal(mounts,1);
 }finally{await act(async()=>component.unmount())}
});

test('retained inline control composition keeps the same draft subtree through hide, suppression and optimistic navigation',async()=>{
 let mounts=0,unmounts=0,retirements=0;
 function Draft({lifecycleRef}){
  const [text,setText]=useState(''),primary=usePrimaryCanvas();
  useLayoutEffect(()=>{mounts++;lifecycleRef.current={retire:async()=>{retirements++}};return()=>{unmounts++}},[]);
  return React.createElement('section',{'data-primary':primary},
   React.createElement(CanvasControl,null,React.createElement('button',null,'Inline details')),
   React.createElement(CanvasPrimaryAction,null,React.createElement('button',null,'Inline action')),
   React.createElement('input',{value:text,onChange:event=>setText(event.target.value)}));
 }
 function View({lifecycleRef}){return React.createElement(CanvasViewControls,{label:'Artifact controls'},React.createElement(Draft,{lifecycleRef}));}
 let component;
 const render=({hidden=false,pending=false,visible=true,desired=snapshot('inline')}={})=>React.createElement(McpAppVisibilityProvider,{visible},
  React.createElement(RetainedCanvasResource,{desired,open:true,hidden,pending,View}));
 await act(async()=>{component=create(render())});
 try{
  const original=component.root.findByType('input');
  await act(async()=>original.props.onChange({target:{value:'Keep this input'}}));
  for(const change of [{hidden:true},{visible:false},{desired:null,pending:true},{}]){
   await act(async()=>component.update(render(change)));
   assert.equal(component.root.findByType('input'),original);
   assert.equal(original.props.value,'Keep this input');
   assert.equal(component.root.findByType('section').props['data-primary'],false);
   assert.equal(component.root.findAllByType('button').length,2,'inline controls stay in the retained hidden resource, never a portal');
   assert.equal(mounts,1);assert.equal(unmounts,0);assert.equal(retirements,0);
  }
 }finally{await act(async()=>component.unmount());}
});

test('external control hosts still become null when the retained resource is concealed',async()=>{
 const hosts=[],actions=[];
 function View(){
  hosts.push(React.useContext(CanvasControlsHost));actions.push(React.useContext(CanvasPrimaryActionsHost));
  return React.createElement('input',{defaultValue:'retained'});
 }
 const host={},actionHost={};let component;
 const render=hidden=>React.createElement(CanvasControlsHost.Provider,{value:host},
  React.createElement(CanvasPrimaryActionsHost.Provider,{value:actionHost},
   React.createElement(RetainedCanvasResource,{desired:snapshot('hosted'),open:true,hidden,View})));
 await act(async()=>{component=create(render(false))});
 try{
  const original=component.root.findByType('input');
  assert.equal(hosts.at(-1),host);assert.equal(actions.at(-1),actionHost);
  await act(async()=>component.update(render(true)));
  assert.equal(hosts.at(-1),null);assert.equal(actions.at(-1),null);
  assert.equal(component.root.findByType('input'),original);
  await act(async()=>component.update(render(false)));
  assert.equal(hosts.at(-1),host);assert.equal(actions.at(-1),actionHost);
  assert.equal(component.root.findByType('input'),original);
 }finally{await act(async()=>component.unmount());}
});

test('isPoolableCanvas selects only live builtin interactive kinds and excludes browser, read-only, native apps, GIF, static, and external renderers',()=>{
 const baseView={viewId:'primary',resourceId:'doc',resourceRevision:'1',generation:1,renderer:'builtin.canvas.mcp-app',choices:[]};
 for(const kind of ['mcp-app','html','babylon']){
  assert.equal(isPoolableCanvas({canvas:{kind}},{...baseView,renderer:'builtin.canvas.'+kind}),true,kind+' should be poolable');
 }
 assert.equal(isPoolableCanvas({canvas:{kind:'browser'}},{...baseView,renderer:'builtin.canvas.browser'}),false,'browser previews must not keep third-party pages running invisibly');
 assert.equal(isPoolableCanvas({canvas:{kind:'mcp-app',readOnlyVersion:true}},baseView),false);
 assert.equal(isPoolableCanvas({canvas:{kind:'mcp-app',selectedVersion:1}},baseView),false);
 assert.equal(isPoolableCanvas({canvas:{kind:'mcp-app'}},{...baseView,selectedVersion:1}),false);
 assert.equal(isPoolableCanvas({canvas:{kind:'html',app:{id:'native'}}},{...baseView,renderer:'builtin.canvas.html'}),false);
 for(const kind of ['gif','markdown','text','code','json','image','pdf','mermaid','dot','a2ui','context-inspector']){
  assert.equal(isPoolableCanvas({canvas:{kind}},{...baseView,renderer:'builtin.canvas.'+kind}),false,kind+' should not be poolable');
 }
 assert.equal(isPoolableCanvas({canvas:{kind:'html'}},{...baseView,renderer:'ext.custom',choices:[{id:'ext.custom'}]}),false);
 assert.equal(isPoolableCanvas({canvas:{kind:'html'}},{...baseView,renderer:'ext.custom',choices:[{id:'ext.custom'}]},true),true,'recovery mode falls back to builtin');
 assert.equal(DEFAULT_CANVAS_POOL_SIZE,4);
});

const poolSnapshot=(id,{sessionId='chat-a',resourceId=id,kind='mcp-app',mcp=kind==='mcp-app',poolable=true,scopeKey='host-1',dirty=false,revision=1}={})=>({
 identity:`${scopeKey}:${sessionId}:${resourceId}:r${revision}`,
 resourceKey:JSON.stringify([sessionId,resourceId]),
 sessionId,
 scopeKey,
 poolable,
 mcp,
 view:{viewId:'primary',resourceId,resourceRevision:String(revision),generation:1,dirty},
 state:{canvas:{id:resourceId,kind,open:true,sessionId}},
});

test('LRU pool keeps interactive views mounted across chat and tab switches with visibility gating, portal isolation, and append-only DOM order',async()=>{
 const events=[],visibilityLog=new Map(),portalLog=new Map(),activeLog=new Map();
 function View({identity,active,lifecycleRef}){
  const vis=useMcpAppVisibility(true);
  const host=React.useContext(CanvasControlsHost),actionHost=React.useContext(CanvasPrimaryActionsHost);
  visibilityLog.set(identity,vis);portalLog.set(identity,[host,actionHost]);activeLog.set(identity,active);
  useLayoutEffect(()=>{
   events.push('mount:'+identity);
   lifecycleRef.current={retire:async()=>{events.push('retire:'+identity)}};
   return()=>events.push('remove:'+identity);
  },[]);
  return React.createElement('iframe',{'data-id':identity});
 }
 const host={},actionHost={};
 const snapA=poolSnapshot('a',{sessionId:'chat-a',resourceId:'doc-a'});
 const snapB=poolSnapshot('b',{sessionId:'chat-b',resourceId:'doc-b'});
 const snapMd=poolSnapshot('md',{sessionId:'chat-b',resourceId:'doc-md',kind:'markdown',mcp:false,poolable:false});
 let component;
 const render=(desired,extra={})=>React.createElement(CanvasControlsHost.Provider,{value:host},
  React.createElement(CanvasPrimaryActionsHost.Provider,{value:actionHost},
   React.createElement(RetainedCanvasResource,{desired,open:true,View,maxEntries:4,scopeKey:'host-1',...extra})));
 await act(async()=>{component=create(render(snapA,{sessionId:'chat-a',artifacts:[{id:'doc-a',tabOpen:true}]}))});
 try{
  const frameA=component.root.findByType('iframe');
  assert.equal(visibilityLog.get(snapA.identity),true);
  assert.deepEqual(portalLog.get(snapA.identity),[host,actionHost]);
  assert.equal(activeLog.get(snapA.identity),true);

  // Switch to Chat B with interactive App B -> A stays mounted, concealed, invisible, detached from portals.
  await act(async()=>component.update(render(snapB,{sessionId:'chat-b',artifacts:[{id:'doc-b',tabOpen:true}]})));
  const framesAfterB=component.root.findAllByType('iframe');
  assert.equal(framesAfterB.length,2);
  assert.equal(framesAfterB[0],frameA,'Existing iframe stays at index 0 with zero DOM reordering');
  assert.equal(framesAfterB[1].props['data-id'],snapB.identity);
  assert.equal(visibilityLog.get(snapA.identity),false);
  assert.deepEqual(portalLog.get(snapA.identity),[null,null]);
  assert.equal(activeLog.get(snapA.identity),false);
  assert.equal(visibilityLog.get(snapB.identity),true);
  assert.deepEqual(portalLog.get(snapB.identity),[host,actionHost]);
  assert.equal(activeLog.get(snapB.identity),true);

  // Switch to a non-poolable Markdown tab in Chat B -> neither A nor B is evicted, and Markdown unmounts on leave.
  await act(async()=>component.update(render(snapMd,{sessionId:'chat-b',artifacts:[{id:'doc-b',tabOpen:true},{id:'doc-md',tabOpen:true}]})));
  assert.equal(component.root.findAllByType('iframe').length,3);
  assert.equal(visibilityLog.get(snapB.identity),false);

  // Switch back to Chat A -> A resumes at index 0 with zero remount and zero retirements; Markdown removed.
  await act(async()=>component.update(render(snapA,{sessionId:'chat-a',artifacts:[{id:'doc-a',tabOpen:true}]})));
  const framesBackA=component.root.findAllByType('iframe');
  assert.equal(framesBackA.length,2);
  assert.equal(framesBackA[0],frameA);
  assert.equal(visibilityLog.get(snapA.identity),true);
  assert.deepEqual(portalLog.get(snapA.identity),[host,actionHost]);
  assert.equal(activeLog.get(snapA.identity),true);
  assert.equal(visibilityLog.get(snapB.identity),false);
  assert.equal(activeLog.get(snapB.identity),false);
  assert.deepEqual(events,['mount:'+snapA.identity,'mount:'+snapB.identity,'mount:'+snapMd.identity,'remove:'+snapMd.identity]);
 }finally{await act(async()=>component.unmount());}
});

test('LRU eviction respects recency, dirty preference, bounded capacity, and latest-target-wins during async MCP teardown',async()=>{
 const events=[],pending=new Map();
 function View({identity,lifecycleRef}){
  useLayoutEffect(()=>{
   events.push('mount:'+identity);
   lifecycleRef.current={retire:()=>{events.push('retire:'+identity);return new Promise(resolve=>pending.set(identity,resolve));}};
   return()=>events.push('remove:'+identity);
  },[]);
  return React.createElement('iframe',{'data-id':identity});
 }
 const a=poolSnapshot('a',{sessionId:'s1',resourceId:'a'});
 const b=poolSnapshot('b',{sessionId:'s2',resourceId:'b'});
 const c=poolSnapshot('c',{sessionId:'s3',resourceId:'c'});
 const d=poolSnapshot('d',{sessionId:'s4',resourceId:'d'});
 let component;
 const render=(snap)=>React.createElement(RetainedCanvasResource,{desired:snap,open:true,View,maxEntries:2,sessionId:snap?.sessionId??null,artifacts:snap?[{id:snap.view.resourceId,tabOpen:true}]:[],scopeKey:'host-1'});
 await act(async()=>{component=create(render(a))});
 try{
  await act(async()=>component.update(render(b)));
  // Touch A so A becomes MRU and B becomes LRU.
  await act(async()=>component.update(render(a)));
  assert.equal(component.root.findAllByType('iframe').length,2);
  // Open C while capacity=2 -> LRU B starts retiring; C waits.
  await act(async()=>component.update(render(c)));
  assert.deepEqual(events,['mount:'+a.identity,'mount:'+b.identity,'retire:'+b.identity]);
  assert.equal(component.root.findAllByType('iframe').length,2,'Never exceeds maxEntries while retiring');
  // Switch to D while B is still retiring -> D wins without ever mounting C!
  await act(async()=>component.update(render(d)));
  await act(async()=>pending.get(b.identity)('acknowledged'));
  assert.deepEqual(events,['mount:'+a.identity,'mount:'+b.identity,'retire:'+b.identity,'remove:'+b.identity,'mount:'+d.identity]);
  assert.equal(component.root.findAllByType('iframe').length,2);
 }finally{await act(async()=>component.unmount());}

 // Dirty-aware eviction: clean entry is evicted before an older dirty entry.
 const dirtyEvents=[];
 function CleanView({identity,lifecycleRef}){
  useLayoutEffect(()=>{
   dirtyEvents.push('mount:'+identity);
   lifecycleRef.current={retire:async()=>{dirtyEvents.push('retire:'+identity)}};
   return()=>dirtyEvents.push('remove:'+identity);
  },[]);
  return React.createElement('iframe',{'data-id':identity});
 }
 const oldDirty=poolSnapshot('old-dirty',{sessionId:'s1',resourceId:'old-dirty',kind:'html',mcp:false,dirty:true});
 const newerClean=poolSnapshot('newer-clean',{sessionId:'s2',resourceId:'newer-clean',kind:'html',mcp:false,dirty:false});
 const third=poolSnapshot('third',{sessionId:'s3',resourceId:'third',kind:'html',mcp:false,dirty:false});
 let c2;
 const render2=snap=>React.createElement(RetainedCanvasResource,{desired:snap,open:true,View:CleanView,maxEntries:2,sessionId:snap.sessionId,artifacts:[{id:snap.view.resourceId,tabOpen:true}],scopeKey:'host-1'});
 await act(async()=>{c2=create(render2(oldDirty))});
 try{
  await act(async()=>c2.update(render2(newerClean)));
  await act(async()=>c2.update(render2(third)));
  assert.deepEqual(dirtyEvents,['mount:'+oldDirty.identity,'mount:'+newerClean.identity,'remove:'+newerClean.identity,'mount:'+third.identity]);
 }finally{await act(async()=>c2.unmount());}
});

test('explicit tab close, inline move, same-resource upgrade, and host scope change retire entries without reviving retiring instances',async()=>{
 const events=[],pending=new Map();
 function View({identity,lifecycleRef}){
  useLayoutEffect(()=>{
   events.push('mount:'+identity);
   lifecycleRef.current={retire:()=>{events.push('retire:'+identity);return new Promise(resolve=>pending.set(identity,resolve));}};
   return()=>events.push('remove:'+identity);
  },[]);
  return React.createElement('iframe',{'data-id':identity});
 }
 const aV1=poolSnapshot('a',{sessionId:'chat-a',resourceId:'doc-a',revision:1});
 const aV2=poolSnapshot('a',{sessionId:'chat-a',resourceId:'doc-a',revision:2});
 const b=poolSnapshot('b',{sessionId:'chat-b',resourceId:'doc-b',revision:1});
 let component;
 const render=(desired,extra={})=>React.createElement(RetainedCanvasResource,{desired,open:true,View,maxEntries:4,scopeKey:'host-1',...extra});
 await act(async()=>{component=create(render(aV1,{sessionId:'chat-a',artifacts:[{id:'doc-a',tabOpen:true}]}))});
 try{
  // 1. Same-resource version upgrade (v1 -> v2) retires v1 before mounting v2.
  await act(async()=>component.update(render(aV2,{sessionId:'chat-a',artifacts:[{id:'doc-a',tabOpen:true}]})));
  assert.deepEqual(events,['mount:'+aV1.identity,'retire:'+aV1.identity]);
  await act(async()=>pending.get(aV1.identity)('acknowledged'));
  assert.deepEqual(events,['mount:'+aV1.identity,'retire:'+aV1.identity,'remove:'+aV1.identity,'mount:'+aV2.identity]);

  // 2. Closing tab A (tabOpen: false) retires A; reopening A while still retiring never revives it!
  await act(async()=>component.update(render(null,{open:false,sessionId:'chat-a',artifacts:[{id:'doc-a',tabOpen:false}]})));
  assert.equal(events.at(-1),'retire:'+aV2.identity);
  await act(async()=>component.update(render(aV2,{open:true,sessionId:'chat-a',artifacts:[{id:'doc-a',tabOpen:true}]})));
  assert.equal(component.root.findAllByType('iframe').length,1,'Still waiting on retiring instance');
  await act(async()=>pending.get(aV2.identity)('acknowledged'));
  assert.deepEqual(events.slice(-2),['remove:'+aV2.identity,'mount:'+aV2.identity]);

  // 3. Moving A inline (disposedResourceId) immediately retires A so only one surface exists.
  await act(async()=>component.update(render(null,{sessionId:'chat-a',artifacts:[{id:'doc-a',tabOpen:true}],disposedResourceId:'doc-a'})));
  assert.equal(events.at(-1),'retire:'+aV2.identity);
  await act(async()=>pending.get(aV2.identity)('acknowledged'));
  assert.equal(component.root.findAllByType('iframe').length,0);

  // 4. Host scope change retires parked entries from the old host.
  await act(async()=>component.update(render(b,{sessionId:'chat-b',artifacts:[{id:'doc-b',tabOpen:true}],scopeKey:'host-1'})));
  await act(async()=>component.update(render(null,{sessionId:'chat-c',artifacts:[],scopeKey:'host-2'})));
  assert.equal(events.at(-1),'retire:'+b.identity);
  await act(async()=>pending.get(b.identity)('acknowledged'));
  assert.equal(component.root.findAllByType('iframe').length,0);
 }finally{await act(async()=>component.unmount());}
});

test('inline preview of another version coexists without an eviction loop; same-version inline move evicts parked entry',async()=>{
 const {CanvasWorkspace}=await vite.ssrLoadModule('/src/canvas-workspace.jsx');
 const events=[];
 function Probe({identity,lifecycleRef}){
  useLayoutEffect(()=>{events.push('mount:'+identity);lifecycleRef.current={retire:async()=>events.push('retire:'+identity)};return()=>events.push('remove:'+identity)},[]);
  return React.createElement('iframe',{'data-id':identity});
 }
 const primaryV2=poolSnapshot('doc-a',{sessionId:'chat-a',resourceId:'doc-a',kind:'html',mcp:false,revision:2});
 primaryV2.view.runningVersion=2;primaryV2.view.latestVersion=2;primaryV2.presentationKey='doc-a:2';
 let component;
 // Primary is v2 while an inline preview holds v1 of the SAME resourceId -> zero eviction loop!
 const render=(desired,extra={})=>React.createElement(RetainedCanvasResource,{desired,open:true,View:Probe,maxEntries:4,sessionId:'chat-a',artifacts:[{id:'doc-a',tabOpen:true}],scopeKey:'host-1',...extra});
 await act(async()=>{component=create(render(primaryV2,{inlinePresentationKeys:new Set(['doc-a:1'])}))});
 try{
  assert.equal(component.root.findAllByType('iframe').length,1);
  assert.deepEqual(events,['mount:'+primaryV2.identity]);
  // Even if CanvasWorkspace computes inlinePresentationKeys with v1 inline + v2 primary, no throw!
  const wsState={
   client:{hostInstanceId:'h1',historyScope:'s1'},selectedSessionId:'chat-a',
   canvas:{id:'doc-a',kind:'html',open:true,revision:2,runningVersion:2,sessionId:'chat-a'},
   canvasArtifacts:[{id:'doc-a',tabOpen:true,sessionId:'chat-a'}],
   canvasWorkspace:{views:[
    {viewId:'primary',resourceId:'doc-a',resourceRevision:'r2',generation:1,renderIdentity:'r2:1',runningVersion:2,latestVersion:2,renderer:'builtin.canvas.html',choices:[]},
    {viewId:'inline-1',resourceId:'doc-a',resourceRevision:'r1',generation:1,selectedVersion:1,runningVersion:1,latestVersion:2,renderer:'builtin.canvas.html',choices:[]},
   ]},
  };
  let wsComp;
  await act(async()=>{wsComp=create(React.createElement(CanvasWorkspace,{state:wsState,dispatch:async()=>({accepted:true})}))});
  await act(async()=>wsComp.unmount());
  // Moving the SAME version (v2) inline while parked evicts the parked v2 entry cleanly.
  await act(async()=>component.update(render(null,{open:false,inlinePresentationKeys:new Set(['doc-a:2'])})));
  assert.equal(component.root.findAllByType('iframe').length,0);
 }finally{await act(async()=>component.unmount());}
});

test('auto-pinned MCP App refreshes poolable=false without remounting and retires on leave; concealed matched view gets fresh props; parked slots skip streaming re-renders',async()=>{
 const events=[],seenOpen=[],renderCounts=new Map();
 function Probe({identity,state,lifecycleRef}){
  renderCounts.set(identity,(renderCounts.get(identity)||0)+1);
  seenOpen.push([identity,state.canvas.open,state.canvas.mcp?.context?.v??null]);
  useLayoutEffect(()=>{events.push('mount:'+identity);lifecycleRef.current={retire:async()=>events.push('retire:'+identity)};return()=>events.push('remove:'+identity)},[]);
  return React.createElement('iframe',{'data-id':identity});
 }
 const liveA=poolSnapshot('a',{sessionId:'chat-a',resourceId:'doc-a',revision:1});
 liveA.state.canvas.mcp={context:{v:1}};
 const pinnedA={...liveA,poolable:false,state:{canvas:{...liveA.state.canvas,readOnlyVersion:true,selectedVersion:1}}};
 const otherB=poolSnapshot('b',{sessionId:'chat-b',resourceId:'doc-b',revision:1});
 let component;
 const render=(desired,extra={})=>React.createElement(RetainedCanvasResource,{desired,open:true,View:Probe,maxEntries:4,scopeKey:'host-1',...extra});
 await act(async()=>{component=create(render(liveA,{sessionId:'chat-a',artifacts:[{id:'doc-a',tabOpen:true}]}))});
 try{
  // Concealing matched view delivers fresh open=false and peer context immediately without 1-render lag.
  const concealedA={...liveA,state:{canvas:{...liveA.state.canvas,open:false,mcp:{context:{v:2}}}}};
  await act(async()=>component.update(render(concealedA,{open:false,sessionId:'chat-a',artifacts:[{id:'doc-a',tabOpen:true}]})));
  assert.deepEqual(seenOpen.at(-1),[liveA.identity,false,2],'Concealed matched entry receives fresh open and peer context immediately');

  // Reopen A, switch to B, stream 5 updates to B -> parked A must NOT re-render during B's streaming!
  await act(async()=>component.update(render(liveA,{open:true,sessionId:'chat-a',artifacts:[{id:'doc-a',tabOpen:true}]})));
  await act(async()=>component.update(render(otherB,{open:true,sessionId:'chat-b',artifacts:[{id:'doc-b',tabOpen:true}]})));
  const aRendersWhileParked=renderCounts.get(liveA.identity);
  for(let i=0;i<5;i++){
   const streamedB={...otherB,state:{canvas:{...otherB.state.canvas,mcp:{context:{v:i}}}}};
   await act(async()=>component.update(render(streamedB,{open:true,sessionId:'chat-b',artifacts:[{id:'doc-b',tabOpen:true}]})));
  }
  assert.equal(renderCounts.get(liveA.identity),aRendersWhileParked,'Parked slot skips re-renders while another slot streams');

  // Switch back to A, then automatically pin A to read-only (same renderIdentity!) -> stays mounted while active, retires on leave!
  await act(async()=>component.update(render(liveA,{open:true,sessionId:'chat-a',artifacts:[{id:'doc-a',tabOpen:true}]})));
  const frameBeforePin=component.root.findAllByType('iframe')[0];
  await act(async()=>component.update(render(pinnedA,{open:true,sessionId:'chat-a',artifacts:[{id:'doc-a',tabOpen:true}]})));
  assert.equal(component.root.findAllByType('iframe')[0],frameBeforePin,'Auto-pin preserves mounted DOM while still active');
  await act(async()=>component.update(render(otherB,{open:true,sessionId:'chat-b',artifacts:[{id:'doc-b',tabOpen:true}]})));
  assert.ok(events.includes('retire:'+liveA.identity),'Newly read-only auto-pinned MCP App retires immediately on leave');
 }finally{await act(async()=>component.unmount());}
});

test('HtmlPreview keeps iframe src stable, holds snapshots while parked, and re-confirms live status and snapshot on generation-only resume',async()=>{
 const {CanvasViewer}=await vite.ssrLoadModule('/src/canvas-viewer.jsx');
 const calls=[],listeners=[];
 const origAdd=globalThis.window.addEventListener,origRem=globalThis.window.removeEventListener;
 globalThis.window.addEventListener=(type,fn)=>{if(type==='message')listeners.push(fn)};
 globalThis.window.removeEventListener=(type,fn)=>{const i=listeners.indexOf(fn);if(i!==-1)listeners.splice(i,1)};
 const makeAct=gen=>async(action,args)=>{calls.push({gen,action,status:args?.status,text:args?.document?.text});return {accepted:true}};
 const posted=[];
 const mockWindow={postMessage:msg=>posted.push(msg)};
 let component;
 const makeCanvas=generation=>({id:'doc-h',kind:'html',title:'Triage',content:'<h1>v1</h1>',viewId:'primary',resourceRevision:'rev1',generation,renderIdentity:'rev1:1'});
 await act(async()=>{component=create(React.createElement(CanvasViewer,{canvas:makeCanvas(1),act:makeAct(1),dispatch:makeAct(1),active:true}),{createNodeMock:node=>node.type==='iframe'?{contentWindow:mockWindow}:null})});
 try{
  const firstSrc=component.root.findByType('iframe').props.src;
  assert.match(firstSrc,/generation=1/);
  assert.equal(calls.filter(r=>r.action==='canvas.report'&&r.status==='pending').length,1);
  // Iframe reports ready + initial snapshot while active (gen 1).
  await act(async()=>{for(const fn of [...listeners])fn({source:mockWindow,data:{id:'doc-h',type:'canvas-render',status:'ready',message:'Ready'}});});
  await act(async()=>{for(const fn of [...listeners])fn({source:mockWindow,data:{id:'doc-h',type:'canvas-snapshot',document:{text:'v1',controls:[]}}});});
  assert.equal(calls.filter(r=>r.gen===1&&r.status==='ready').length,1);
  // Park (active=false): incoming snapshot is held locally with ZERO server POSTs while parked!
  await act(async()=>component.update(React.createElement(CanvasViewer,{canvas:makeCanvas(1),act:makeAct(1),dispatch:makeAct(1),active:false})));
  const countBeforeParkedMsg=calls.length;
  await act(async()=>{for(const fn of [...listeners])fn({source:mockWindow,data:{id:'doc-h',type:'canvas-snapshot',document:{text:'updated-while-parked',controls:[]}}});});
  assert.equal(calls.length,countBeforeParkedMsg,'Parked HtmlPreview must not post snapshots to server while inactive');
  // Resume on generation=2 with unchanged renderIdentity -> src stays identical, no pending report, AND both ready status + held snapshot flush to gen 2!
  await act(async()=>component.update(React.createElement(CanvasViewer,{canvas:makeCanvas(2),act:makeAct(2),dispatch:makeAct(2),active:true})));
  assert.equal(component.root.findByType('iframe').props.src,firstSrc,'Generation bump with unchanged renderIdentity must not change iframe src');
  assert.equal(calls.filter(r=>r.action==='canvas.report'&&r.status==='pending').length,1,'Generation bump without reload must not resend pending loading report');
  assert.equal(calls.filter(r=>r.gen===2&&r.action==='canvas.report'&&r.status==='ready').length,1,'Resume confirms live ready status to new generation');
  assert.equal(calls.filter(r=>r.gen===2&&r.action==='canvas.snapshot'&&r.text==='updated-while-parked').length,1,'Resume flushes latest held snapshot to new generation');
  // New renderIdentity -> updates src and sends fresh pending report.
  await act(async()=>component.update(React.createElement(CanvasViewer,{canvas:{...makeCanvas(3),renderIdentity:'rev1:2'},act:makeAct(3),dispatch:makeAct(3),active:true})));
  assert.match(component.root.findByType('iframe').props.src,/generation=3/,'New renderIdentity updates iframe src');
  assert.equal(calls.filter(r=>r.action==='canvas.report'&&r.status==='pending').length,2,'New renderIdentity reports pending on actual reload');

  // Astra P1: iframe finishes loading while parked (ready reported with NO snapshot because display:none)
  // -> on resume, HtmlPreview MUST still request canvas-refresh-snapshot even when lastSnapshotRef is null!
  await act(async()=>component.update(React.createElement(CanvasViewer,{canvas:{...makeCanvas(3),renderIdentity:'rev1:2'},act:makeAct(3),dispatch:makeAct(3),active:false})));
  await act(async()=>{for(const fn of [...listeners])fn({source:mockWindow,data:{id:'doc-h',type:'canvas-render',status:'ready',message:'Loaded while parked'}});});
  const postedBeforeResume=posted.length;
  await act(async()=>component.update(React.createElement(CanvasViewer,{canvas:{...makeCanvas(4),renderIdentity:'rev1:2'},act:makeAct(4),dispatch:makeAct(4),active:true})));
  assert.ok(posted.slice(postedBeforeResume).some(msg=>msg.type==='canvas-refresh-snapshot'&&msg.id==='doc-h'),'Resuming a parked preview that finished loading without a snapshot must request canvas-refresh-snapshot');

  // Fable B5: iframe never reported render before switching away (e.g. 409 from quick switch)
  // -> on resume with new generation, HtmlPreview self-heals by reloading src with the new generation!
  await act(async()=>component.update(React.createElement(CanvasViewer,{canvas:{...makeCanvas(5),renderIdentity:'rev1:3'},act:makeAct(5),dispatch:makeAct(5),active:true})));
  assert.match(component.root.findByType('iframe').props.src,/generation=5/);
  await act(async()=>component.update(React.createElement(CanvasViewer,{canvas:{...makeCanvas(5),renderIdentity:'rev1:3'},act:makeAct(5),dispatch:makeAct(5),active:false})));
  await act(async()=>component.update(React.createElement(CanvasViewer,{canvas:{...makeCanvas(6),renderIdentity:'rev1:3'},act:makeAct(6),dispatch:makeAct(6),active:true})));
  assert.match(component.root.findByType('iframe').props.src,/generation=6/,'Resuming an unrendered preview self-heals by reloading with the current generation');
 }finally{
  globalThis.window.addEventListener=origAdd;globalThis.window.removeEventListener=origRem;
  await act(async()=>component.unmount());
 }
});