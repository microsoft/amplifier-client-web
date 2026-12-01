import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {limits} from './fixtures/u13-data.mjs';
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {AssignmentControls}=await vite.ssrLoadModule('/src/assignment-controls.jsx');
const {AssignmentAdoption}=await vite.ssrLoadModule('/src/assignment-adoption.jsx');
test.after(()=>vite.close());
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const expand=async root=>{const el={open:true};await act(async()=>root.root.findAllByType('details')[0].props.onToggle({target:el,currentTarget:el}))};
const assignment={id:'assignment',revision:3,ownerSessionId:'owner',status:'active',members:{owner:{status:'bound'}},limits};
const text=root=>JSON.stringify(root.toJSON());
const button=(root,label)=>root.root.findAllByType('button').find(row=>row.children.join('')===label);
test('U13-OWNER-01 switching owner cannot expose the prior assignment or private limits',async()=>{
 globalThis.sessionStorage={getItem:()=>null,setItem:()=>{},removeItem:()=>{}};
 const dispatch=async(action,args)=>({accepted:true,result:{assignment:{...assignment,id:'private-'+args.sessionId}}});
 let root;try{
  await act(async()=>{root=create(React.createElement(AssignmentControls,{sessionId:'owner',dispatch}))});await expand(root);
  assert.match(text(root),/private-owner/);
  await act(async()=>root.update(React.createElement(AssignmentControls,{sessionId:'other',dispatch})));
  assert.doesNotMatch(text(root),/private-owner/);
  await expand(root);assert.match(text(root),/private-other/);
 }finally{await act(async()=>root?.unmount())}
});
for(const refused of [false,true])test(`U13-ADOPT-01 refuses ${refused?'explicit refusal':'mismatched target'} eligible result`,async()=>{
 let writes=0,root;
 const dispatch=async(action)=>action==='coordination.context'?{result:{workspace:'/inert'}}:action==='coordination.list'?{result:{items:[{title:'Peer',target:{sessionId:'peer'}}]}}:{accepted:!refused,error:'Review refused',result:{sessionId:refused?'peer':'other',eligible:true,assignmentRevision:3,revision:'r'}};
 try{
  await act(async()=>{root=create(React.createElement(AssignmentAdoption,{sessionId:'owner',dispatch,assignment,busy:false,onAdopt:()=>writes++}))});await expand(root);
  await act(async()=>root.root.findByType('select').props.onChange({target:{value:'peer'}}));
  const add=button(root,'Add chat');assert.ok(!add||add.props.disabled);
  assert.equal(writes,0);
 }finally{await act(async()=>root?.unmount())}
});
test('U13-OWNER-02 switching owner cannot resend the former owner pending assignment command',async()=>{
 const pending={action:'assignment.stop',args:{sessionId:'owner',expectedRevision:3},id:'original-request'};
 globalThis.sessionStorage={getItem:key=>key.endsWith(':owner')?JSON.stringify({pending}):null,setItem:()=>{},removeItem:()=>{}};
 const calls=[],dispatch=async(action,args)=>{calls.push({action,args});return {accepted:true,result:{assignment}}};
 let root;try{
  await act(async()=>{root=create(React.createElement(AssignmentControls,{sessionId:'owner',dispatch}))});
  assert.ok(button(root,'Check the same change'));
  await act(async()=>root.update(React.createElement(AssignmentControls,{sessionId:'other',dispatch})));
  assert.ok(!button(root,'Check the same change'),'Former owner pending action must not be exposed');
  assert.equal(calls.length,0,'Owner change itself is passive');
 }finally{await act(async()=>root?.unmount())}
});
test('U13-ADOPT-02 owner switch clears prior peer options and ignores old context completion',async()=>{
 let resolveContext,root;const calls=[];
 const dispatch=async(action,args)=>{
  calls.push({action,args});
  if(action==='coordination.context')return args.sessionId==='owner'?new Promise(resolve=>{resolveContext=resolve}):{result:{workspace:'/new'}};
  if(action==='coordination.list')return {result:{items:[{title:'new peer',target:{sessionId:'new-peer'}}]}};
  throw Error('Unexpected effect');
 };
 const props={dispatch,assignment,busy:false,onAdopt:()=>assert.fail('No adoption allowed')};
 try{
  await act(async()=>{root=create(React.createElement(AssignmentAdoption,{...props,sessionId:'owner'}))});await expand(root);
  await act(async()=>root.update(React.createElement(AssignmentAdoption,{...props,sessionId:'other'})));
  await expand(root);
  await act(async()=>resolveContext({result:{workspace:'/old'}}));
  await act(async()=>button(root,'Refresh').props.onClick());
  assert.ok(calls.filter(c=>c.action==='coordination.list').every(c=>c.args.workspace==='/new'));
 }finally{await act(async()=>root?.unmount())}
});
for(const late of ['accepted','refused','unknown'])test(`U13-OWNER-03 departed A ${late} ACK cannot erase a newer A draft after A-B-A`,async()=>{
 const map=new Map(),calls=[];let release,first=true,revision=3,root,oldRequest;
 globalThis.sessionStorage={getItem:key=>map.get(key)||null,setItem:(key,value)=>map.set(key,value),removeItem:key=>map.delete(key)};
 const dispatch=async(action,args,meta)=>{
  calls.push({action,args,meta});
  if(action==='assignment.read')return {accepted:true,result:{assignment:{...assignment,revision}}};
  if(action==='assignment.set'){
   if(first){first=false;oldRequest={args,meta};return new Promise(resolve=>{release=resolve})}
   assert.equal(meta.id,oldRequest.meta.id);assert.deepEqual(args,oldRequest.args);
   revision++;return {accepted:true,result:{}};
  }
  throw Error('Unexpected '+action);
 };
 const props=sessionId=>React.createElement(AssignmentControls,{sessionId,dispatch});
 try{
  await act(async()=>{root=create(props('owner'))});await expand(root);
  await act(async()=>root.root.findAllByType('input')[0].props.onChange({target:{value:'6'}}));
  await act(()=>{void button(root,'Save assignment limits').props.onClick()});
  const pending=JSON.parse(map.get('amplifier-assignment-draft:owner')).pending;
  await act(async()=>root.update(props('other')));await act(async()=>root.update(props('owner')));await expand(root);
  assert.deepEqual(JSON.parse(map.get('amplifier-assignment-draft:owner')).pending,pending,'UNKNOWN command identity retained across visits');
  await act(async()=>button(root,'Check the same change').props.onClick());
  await act(async()=>root.root.findAllByType('input')[0].props.onChange({target:{value:'9'}}));
  const newDraft=map.get('amplifier-assignment-draft:owner'),reads=calls.filter(c=>c.action==='assignment.read').length;
  await act(async()=>release(late==='accepted'?{accepted:true}:late==='refused'?{accepted:false,status:409,error:'Definite refusal'}:{accepted:false,unconfirmed:true,error:'Unknown'}));
  assert.equal(map.get('amplifier-assignment-draft:owner'),newDraft,'Late old visit must preserve newer persisted draft byte-for-byte');
  assert.equal(root.root.findAllByType('input')[0].props.value,9);
  assert.equal(calls.filter(c=>c.action==='assignment.read').length,reads,'Departed callbacks cannot issue fresh reads');
 }finally{await act(async()=>root?.unmount())}
});
test('U13-OWNER-04 exact retained pending entry replacement survives a live older ACK',async()=>{
 const map=new Map();let release,root,reads=0;
 globalThis.sessionStorage={getItem:key=>map.get(key)||null,setItem:(key,value)=>map.set(key,value),removeItem:key=>map.delete(key)};
 const dispatch=async action=>{
  if(action==='assignment.read'){reads++;return {accepted:true,result:{assignment}}}
  if(action==='assignment.set')return new Promise(resolve=>{release=resolve});
  throw Error('Unexpected '+action);
 };
 try{
  await act(async()=>{root=create(React.createElement(AssignmentControls,{sessionId:'owner',dispatch}))});await expand(root);
  await act(async()=>root.root.findAllByType('input')[0].props.onChange({target:{value:'7'}}));
  await act(()=>{void button(root,'Save assignment limits').props.onClick()});
  const key='amplifier-assignment-draft:owner',prior=JSON.parse(map.get(key));
  const replacement=JSON.stringify({...prior,id:'new-private-draft',pending:{...prior.pending,id:'new-request'}});
  map.set(key,replacement);
  await act(async()=>release({accepted:true}));
  assert.equal(map.get(key),replacement);assert.equal(reads,1);
  assert.ok(button(root,'Check the same change'),'Old pending observation remains unconfirmed; replacement is not silently adopted');
 }finally{await act(async()=>root?.unmount())}
});