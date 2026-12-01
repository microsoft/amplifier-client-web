// Inert native-approval producer only; no host waiter or permission is changed.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,cacheDir:'node_modules/.vite-u10-native',
 server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ApprovalCard}=await vite.ssrLoadModule('/src/approval-card.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>vite.close());
const text=node=>typeof node==='string'?node:(node?.children||[]).map(text).join('');
const button=(root,label)=>root.root.findAllByType('button').find(node=>text(node)===label);
const props=act=>({sessionId:'synthetic-owner',approval:{id:'native-one',status:'pending',prompt:'Read only the synthetic fixture'},act});

for(const outcome of ['unknown','missing','accepted','refused','not-applied'])test(`native ${outcome} decision cannot be resubmitted from the same card`,async()=>{
 const calls=[];let root;
 const dispatch=async(...args)=>{
  calls.push(args);
  if(outcome==='unknown')throw Object.assign(Error('Fixture response lost'),{unconfirmed:true});
  return outcome==='missing'?undefined:outcome==='refused'?{accepted:false,error:'Fixture refused'}:
   {accepted:true,decisionApplied:outcome!=='not-applied'};
 };
 try{
  await act(async()=>{root=create(React.createElement(ApprovalCard,props(dispatch)))});
  const click=button(root,'Deny').props.onClick;
  await act(async()=>click());
  assert.equal(button(root,'Deny').props.disabled,true);
  await act(async()=>click());
  assert.equal(calls.length,1,'An unconfirmed decision is not permission to repeat it');
  const body=text(root.toJSON());
  assert.match(body,outcome==='accepted'?/Decision sent/:/not confirmed/);
 }finally{await act(async()=>root?.unmount())}
});

test('same-key request withdrawal and old-note handlers cannot submit stale native decisions',async()=>{
 let root;const calls=[],dispatch=async(...args)=>{calls.push(args);return {accepted:true}};
 try{
  await act(async()=>{root=create(React.createElement(ApprovalCard,props(dispatch)))});
  const old=button(root,'Deny').props.onClick;
  await act(async()=>root.root.findByType('textarea').props.onChange({target:{value:'Newer private note'}}));
  await act(async()=>old());assert.deepEqual(calls,[],'Captured old note handler no longer represents the current render');
  const current=button(root,'Deny').props.onClick;
  await act(async()=>root.update(React.createElement(ApprovalCard,{...props(dispatch),approval:{...props(dispatch).approval,status:'denied'}})));
  assert.equal(button(root,'Deny').props.disabled,true);
  await act(async()=>current());assert.deepEqual(calls,[]);
 }finally{await act(async()=>root?.unmount())}
});

test('unrelated native metadata revision does not reset an already submitted decision',async()=>{
 let root;const calls=[],dispatch=async(...args)=>{calls.push(args);return {accepted:true}};
 try{
  await act(async()=>{root=create(React.createElement(ApprovalCard,props(dispatch)))});
  await act(async()=>button(root,'Deny').props.onClick());
  await act(async()=>root.update(React.createElement(ApprovalCard,{...props(dispatch),approval:{...props(dispatch).approval,revision:999,detail:'Metadata refreshed'}})));
  assert.equal(button(root,'Deny').props.disabled,true);assert.equal(calls.length,1);
 }finally{await act(async()=>root?.unmount())}
});

test('native rapid same-frame clicks submit once and preserve the note',async()=>{
 let finish,root;const calls=[];
 try{
  await act(async()=>{root=create(React.createElement(ApprovalCard,props((...args)=>{calls.push(args);return new Promise(resolve=>finish=resolve)})))});
  await act(async()=>root.root.findByType('textarea').props.onChange({target:{value:'Keep this exact fixture note'}}));
  const click=button(root,'Deny').props.onClick;
  await act(async()=>{click();click()});
  assert.equal(calls.length,1);
  assert.equal(calls[0][1].comment,'Keep this exact fixture note');
  await act(async()=>finish({accepted:true}));
 }finally{finish?.({accepted:true});await act(async()=>root?.unmount())}
});