import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {SetupJourney,AssistedSettingsButton}=await server.ssrLoadModule('/src/setup-journey.jsx');
test.after(()=>server.close());
const state={view:{setupJourney:'connect'},setup:{providers:[{id:'chat',enabled:true,config:{default_model:'fixture'}}]}};
const label=node=>node.children.map(child=>typeof child==='string'?child:'').join('');
test('decision-only connection is not presented as ready for chat',async()=>{
 let root;try{
  await act(async()=>{root=create(React.createElement(SetupJourney,{state:{...state,setup:{providers:[{id:'decisions',enabled:true,config:{default_model:'fixture',chat_enabled:false}}]}},act:async()=>({accepted:true}),dispatch:async()=>({accepted:true})}))});
  assert.equal(root.root.findAllByType('button').length,0);
  assert.equal(root.root.findByType('h3').children.join(''),'Welcome to Amplifier');
 }finally{await act(async()=>root?.unmount())}
});
test('accepted assistant request survives remount and presentation retry without another send',async()=>{
 const request={current:null},calls=[],errors=[];let root,layoutReject=true;
 globalThis.document={querySelector:()=>null};
 const dispatch=async(action,args)=>{
  calls.push({action,args});
  if(action==='session.create')return {accepted:true,sessionId:'known-setup'};
  if(action==='view.update'&&layoutReject)return {accepted:false,error:'Fixture layout refused'};
  return {accepted:true};
 };
 const render=()=>React.createElement(AssistedSettingsButton,{state,dispatch,setupRequest:request,onSetupError:e=>errors.push(e.message)});
 try{
  await act(async()=>{root=create(render())});await act(async()=>root.root.findByType('button').props.onClick());
  assert.equal(calls.filter(c=>c.action==='conversation.send').length,1);
  assert.ok(errors[0].includes('request was accepted'));
  await act(async()=>root.unmount());layoutReject=false;await act(async()=>{root=create(render())});
  assert.equal(label(root.root.findByType('button')),'Open setup chat');
  await act(async()=>root.root.findByType('button').props.onClick());
  assert.equal(calls.filter(c=>c.action==='session.create').length,1);
  assert.equal(calls.filter(c=>c.action==='conversation.send').length,1);
 }finally{await act(async()=>root?.unmount());delete globalThis.document}
});
for(const replacement of ['cleared','replaced'])test('rendered recovery control never creates or sends after delayed completion '+replacement,async()=>{
 const request={current:null},calls=[];let original,reopened,release,pending;
 globalThis.document={querySelector:()=>null};
 const dispatch=async(action,args)=>{
  calls.push({action,args});
  if(action==='canvas.show'&&!release)await new Promise(resolve=>{release=resolve});
  return action==='session.create'?{accepted:true,sessionId:'original-setup'}:{accepted:true};
 };
 const render=()=>React.createElement(AssistedSettingsButton,{state,dispatch,setupRequest:request});
 try{
  await act(async()=>{original=create(render())});
  await act(async()=>{pending=original.root.findByType('button').props.onClick()});
  assert.equal(typeof release,'function');
  await act(async()=>original.unmount());
  await act(async()=>{reopened=create(render())});
  const button=reopened.root.findByType('button');
  assert.equal(label(button),'Open setup chat');
  await act(async()=>{release();await pending});
  assert.equal(request.current,null,'The original completion cleared its intent');
  const newer={id:'newer',sessionId:'another-setup'};
  if(replacement==='replaced')request.current=newer;
  const before=calls.length;
  await act(async()=>button.props.onClick());
  assert.equal(calls.length,before,'A stale recovery control must not dispatch anything');
  assert.equal(calls.filter(c=>c.action==='session.create').length,1);
  assert.equal(calls.filter(c=>c.action==='conversation.send').length,1);
  assert.equal(request.current,replacement==='replaced'?newer:null);
 }finally{await act(async()=>{original?.unmount();reopened?.unmount()});delete globalThis.document}
});
test('uncertain assistant send after remount can open the known chat but never resend',async()=>{
 const request={current:null},calls=[];let root;
 const dispatch=async(action,args)=>{
  calls.push({action,args});
  if(action==='session.create')return {accepted:true,sessionId:'known-setup'};
  if(action==='conversation.send')throw Object.assign(Error('Receipt lost'),{unconfirmed:true,code:'transport_unavailable'});
  return {accepted:true};
 };
 const render=()=>React.createElement(AssistedSettingsButton,{state,dispatch,setupRequest:request});
 try{
  await act(async()=>{root=create(render())});await act(async()=>root.root.findByType('button').props.onClick());
  await act(async()=>root.unmount());await act(async()=>{root=create(render())});await act(async()=>root.root.findByType('button').props.onClick());
  assert.equal(calls.filter(c=>c.action==='conversation.send').length,1);
  assert.deepEqual(calls.slice(-2).map(c=>c.action),['session.select','view.update']);
  assert.deepEqual(calls.at(-1).args.patch,{panel:null,settingsCanvas:false,workSurface:'chat'});
 }finally{await act(async()=>root?.unmount())}
});
for(const held of ['session.create','session.select','view.update','canvas.show'])test('replaced setup owner fences later effects after '+held,async()=>{
 const request={current:null},calls=[],newer={id:'newer'},errors=[];let release,root;
 globalThis.document={querySelector:()=>null};
 const dispatch=async(action,args)=>{
  calls.push({action,args});
  if(action===held)await new Promise(resolve=>{release=resolve});
  return action==='session.create'?{accepted:true,sessionId:'known'}:{accepted:true};
 };
 try{
  await act(async()=>{root=create(React.createElement(AssistedSettingsButton,{state,dispatch,setupRequest:request,onSetupError:error=>errors.push(error)}))});
  let pending;await act(async()=>{pending=root.root.findByType('button').props.onClick()});
  assert.equal(typeof release,'function');request.current=newer;const count=calls.length;
  await act(async()=>{release();await pending});
  assert.equal(calls.length,count);assert.equal(request.current,newer);assert.deepEqual(errors,[]);
 }finally{await act(async()=>root?.unmount());delete globalThis.document}
});
test('Start a chat preserves onboarding on rejected navigation, then completes after confirmed draft',async()=>{
 const calls=[];let reject=true,root;
 const dispatch=async(action,args)=>{calls.push({action,args});return action==='session.draft'&&reject?{accepted:false,error:'Fixture draft unavailable'}:{accepted:true}};
 try{
  await act(async()=>{root=create(React.createElement(SetupJourney,{state,act:dispatch,dispatch}))});
  const start=()=>root.root.findAllByType('button').find(node=>label(node)==='Start a chat');
  await act(async()=>start().props.onClick());
  assert.equal(calls.filter(c=>c.action==='view.update').length,0);
  assert.ok(root.root.findAllByProps({role:'alert'}).some(node=>node.children.join('').includes('Fixture draft unavailable')));
  reject=false;await act(async()=>start().props.onClick());
  assert.deepEqual(calls.slice(-2).map(c=>c.action),['session.draft','view.update']);
 }finally{await act(async()=>root?.unmount())}
});