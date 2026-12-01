import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {executionControl,retainedExecution} from '../src/conversation-execution.js';
const vite=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ConversationExecution}=await vite.ssrLoadModule('/src/conversation-execution.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>vite.close());
const working=()=>({id:'chat',workspace:'/original',workingDirectory:'/original',executionRevision:2,
 status:'working',executionSuspensionSupported:true,interruptionRevision:3,
 execution:{currentTurnId:'input',turns:[{id:'input',phase:'running',generationId:'generation',runtimeOwnerId:'owner'}]}});
const paused=(state='paused')=>{const session=working();session.status=state;session.execution.turns[0].phase='paused';session.executionSuspension={state,epoch:'original-epoch',generationId:'generation',interruptionRevision:3};return session};
const button=root=>root.root.findByType('button');
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return{promise,resolve,reject}};
const receipt=(action,args,meta,state='requested')=>({accepted:true,commandId:meta.id,commandAction:action,result:{sessionId:args.sessionId,generationId:'generation',interruptionRevision:args.interruptionRevision,epoch:args.epoch||'pause-epoch',state,completed:false}});
async function mount(session,dispatch,extra={}){let root;await act(async()=>{root=create(React.createElement(ConversationExecution,{session,act:dispatch,...extra}))});return root}
async function update(root,session,dispatch,extra={}){await act(async()=>root.update(React.createElement(ConversationExecution,{session,act:dispatch,...extra})))}
async function close(root){await act(async()=>root?.unmount())}
const event={currentTarget:{}};

test('Pause requires live support and exact unfinished turn; Resume requires matching saved epoch and Stop',()=>{
 assert.deepEqual(executionControl(working()).args,{sessionId:'chat',generationId:'generation',interruptionRevision:3});
 for(const patch of [{executionSuspensionSupported:false},{externalAgent:{id:'external'}},{status:'idle'},{interruptionRevision:-1}])assert.equal(executionControl({...working(),...patch}),null);
 const wrong=working();wrong.execution.turns[0].endedAt=1;assert.equal(executionControl(wrong),null);
 const cold={...paused(),executionSuspensionSupported:false};assert.deepEqual(executionControl(cold).args,{sessionId:'chat',epoch:'original-epoch',interruptionRevision:3});
 for(const changed of [{epoch:''},{generationId:'other'},{interruptionRevision:4},{state:'working'}])assert.equal(executionControl({...cold,executionSuspension:{...cold.executionSuspension,...changed}}),null);
 assert.equal(retainedExecution(cold),true);assert.equal(retainedExecution(working()),false);
 for(const state of ['pausing','resuming'])assert.equal(executionControl(paused(state)).disabled,true);
});

test('an accepted request cannot invent pause; repeated clicks stay on one command',async()=>{
 const gate=deferred(),calls=[],dispatch=(...args)=>{calls.push(args);return gate.promise};let root;
 try{
  root=await mount(working(),dispatch);let pending;
  await act(async()=>{pending=button(root).props.onClick(event)});
  await act(async()=>button(root).props.onClick(event));assert.equal(calls.length,1);
  assert.equal(button(root).props['aria-disabled'],true);assert.equal(button(root).props.children,'Requesting pause…');
  gate.resolve(receipt(...calls[0],'paused'));await act(async()=>pending);
  assert.equal(button(root).props['data-action'],'conversation.pause');assert.equal(button(root).props['aria-label'],'Check pause status');
  assert.equal(button(root).props['aria-disabled'],false);
  await update(root,paused(),dispatch);assert.equal(button(root).props.children,'Resume');assert.equal(button(root).props['aria-disabled'],false);
  assert.match(calls[0][2].id,/^[a-f0-9-]+$/);
 }finally{await close(root)}
});

test('uncertain response offers only deliberate observation with the same command and args',async()=>{
 const calls=[],dispatch=async(...args)=>{calls.push(args);if(calls.length===1)throw Error('Connection lost');return receipt(...args,'unknown')};let root;
 try{
  root=await mount(working(),dispatch);await act(async()=>button(root).props.onClick(event));
  assert.equal(button(root).props['aria-label'],'Check pause status');
  await update(root,{...working(),title:'Unrelated update'},dispatch);assert.equal(calls.length,1);
  await act(async()=>button(root).props.onClick(event));assert.equal(calls.length,2);
  assert.deepEqual(calls[1],calls[0]);assert.equal(button(root).props.children,'Check status');
 }finally{await close(root)}
});

for(const kind of ['pause','resume'])test(`lost ${kind} reply remains observable after its public transition`,async()=>{
 const gate=deferred(),calls=[],dispatch=(...args)=>{
  calls.push(args);return calls.length===1?gate.promise:Promise.resolve({...receipt(...args,'unknown'),result:{...receipt(...args,'unknown').result,epoch:'original-epoch'}});
 };let root;
 try{
  root=await mount(kind==='pause'?working():paused(),dispatch);let pending;
  await act(async()=>{pending=button(root).props.onClick(event)});
  await update(root,paused(kind==='pause'?'pausing':'resuming'),dispatch);
  assert.equal(button(root).props['aria-disabled'],true);
  gate.reject(Error('Reply lost after admission'));await act(async()=>pending);
  assert.equal(button(root).props['aria-label'],`Check ${kind} status`);assert.equal(button(root).props['aria-disabled'],false);
  await update(root,{...paused(kind==='pause'?'pausing':'resuming'),title:'Another publication'},dispatch);
  assert.equal(calls.length,1);
  await act(async()=>button(root).props.onClick(event));assert.equal(calls.length,2);assert.deepEqual(calls[1],calls[0]);
  const replacement=paused(kind==='pause'?'pausing':'resuming');replacement.executionSuspension.epoch='new-epoch';
  await update(root,replacement,dispatch);assert.equal(button(root).props['aria-disabled'],true);
  await act(async()=>button(root).props.onClick(event));assert.equal(calls.length,2);
 }finally{await close(root)}
});

test('a completed or superseded reply leaves a passive status check until the projection settles',async()=>{
 for(const state of ['paused','superseded']){
  const calls=[],dispatch=async(...args)=>{calls.push(args);return {...receipt(...args,state),result:{...receipt(...args,state).result,completed:true}}};let root;
  try{
   root=await mount(working(),dispatch);await act(async()=>button(root).props.onClick(event));
   assert.equal(button(root).props['aria-label'],'Check pause status');assert.equal(button(root).props['aria-disabled'],false);
   assert.equal(button(root).props['data-action'],'conversation.pause');
   assert.equal(root.root.findByType('span').props.children,state==='paused'?'Waiting for response status.':'This request is no longer current.');
   await act(async()=>button(root).props.onClick(event));assert.deepEqual(calls[1],calls[0]);
   await update(root,paused(),dispatch);assert.equal(button(root).props.children,'Resume');
  }finally{await close(root)}
 }
});

test('a source or generation change cannot inherit an uncertain command',async()=>{
 for(const field of ['workspace','workingDirectory','nativeIdentity','runtimeSessionId','executionRevision','interruptionRevision','generationId','runtimeOwnerId']){
  const calls=[],dispatch=async(...args)=>{calls.push(args);throw Error('Unknown')};let root;
  try{
   root=await mount(working(),dispatch);await act(async()=>button(root).props.onClick(event));
   const next=paused('pausing');
   if(['generationId','runtimeOwnerId'].includes(field)){next.execution.turns[0][field]='next';if(field==='generationId')next.executionSuspension.generationId='next'}
   else{next[field]=['executionRevision','interruptionRevision'].includes(field)?4:'changed';if(field==='interruptionRevision')next.executionSuspension.interruptionRevision=4}
   await update(root,next,dispatch);assert.equal(button(root).props['aria-disabled'],true);
   await act(async()=>button(root).props.onClick(event));assert.equal(calls.length,1);
  }finally{await close(root)}
 }
});

test('Resume remains a request; a changed generation or Stop discards late outcome',async()=>{
 const gate=deferred(),calls=[],dispatch=(...args)=>{calls.push(args);return gate.promise};let root;
 try{
  root=await mount(paused(),dispatch);let pending;
  await act(async()=>{pending=button(root).props.onClick(event)});
  assert.deepEqual(calls[0][1],{sessionId:'chat',epoch:'original-epoch',interruptionRevision:3});
  assert.equal(button(root).props.children,'Requesting resume…');
  await update(root,{...working(),status:'stopped',interruptionRevision:4},dispatch);assert.equal(root.toJSON(),null);
  gate.resolve(receipt(...calls[0],'working'));await act(async()=>pending);assert.equal(root.toJSON(),null);
  const next=working();next.execution.turns[0].generationId='next';await update(root,next,dispatch);assert.equal(button(root).props.children,'Pause');
 }finally{await close(root)}
});

test('unavailable or settling controls remain keyboard reachable but cannot submit',async()=>{
 const calls=[],dispatch=async(...args)=>calls.push(args);let root;
 try{
  for(const session of [working(),paused(),paused('pausing'),paused('resuming')]){
   if(!root)root=await mount(session,dispatch,{disabled:true});else await update(root,session,dispatch,{disabled:true});
   assert.equal(button(root).props['aria-disabled'],true);await act(async()=>button(root).props.onClick(event));
  }
  assert.deepEqual(calls,[]);
 }finally{await close(root)}
});
