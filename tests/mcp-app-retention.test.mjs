import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect,useState} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
globalThis.document={visibilityState:'visible',addEventListener(){},removeEventListener(){}};
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {RetainedCanvasResource,canvasResourceIdentity}=await vite.ssrLoadModule('/src/canvas-workspace.jsx');
const {McpAppVisibilityProvider}=await vite.ssrLoadModule('/src/mcp-app-lifecycle.jsx');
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