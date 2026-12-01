// Focused presentation tests: synthetic receipts only, no app/backend effects.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const server=await createServer({configFile:false,cacheDir:'node_modules/.vite-work-ux',
 server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {AssignmentControls}=await server.ssrLoadModule('/src/assignment-controls.jsx');
const {AssignmentTaskList}=await server.ssrLoadModule('/src/assignment-task-list.jsx');
const {TaskContinuity}=await server.ssrLoadModule('/src/task-continuity.jsx');
const {ScheduleControls}=await server.ssrLoadModule('/src/schedules.jsx');
const {FailureDisposition}=await server.ssrLoadModule('/src/attention.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>server.close());
const text=node=>typeof node==='string'?node:(node?.children||[]).map(text).join('');
const content=root=>text(root.toJSON());
const button=(root,label)=>root.root.findAllByType('button').find(node=>text(node)===label);
const viewTaskDetails=root=>{const node=button(root,'View task details');return act(async()=>node.props.onClick({currentTarget:node}))};
const deferred=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve}};
async function mount(Component,props){let root;await act(async()=>{root=create(React.createElement(Component,props))});return root}
async function close(root){await act(async()=>root?.unmount())}
async function expand(root){const node=root.root.findAllByType('details')[0],target={open:true};await act(async()=>node.props.onToggle({target,currentTarget:target}))}
const store=()=>({getItem:()=>null,setItem(){},removeItem(){}});
const owner={id:'work-owner',title:'Work fixture',workspace:'/fixture/work',task:null,schedules:[]};

test('assignment disclosure immediately names its pending read instead of appearing idle',async()=>{
 globalThis.sessionStorage=store();const read=deferred();let root;
 try{
  root=await mount(AssignmentControls,{sessionId:owner.id,dispatch:()=>read.promise});
  await expand(root);
  assert.match(content(root),/Loading assignment/);
  read.resolve({accepted:true,result:{assignment:null}});
  await act(async()=>{await read.promise});
  assert.doesNotMatch(content(root),/Loading assignment/);
  assert.match(content(root),/no assignment/);
 }finally{read.resolve({accepted:true,result:{assignment:null}});await act(async()=>{await read.promise});await close(root)}
});

test('shared tasks announce the first load before any assignment identity is available',async()=>{
 globalThis.sessionStorage=store();const read=deferred();let root;
 const dispatch=(action,args,meta)=>action.endsWith('.list')?read.promise:new Promise((_,reject)=>meta.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}));
 try{
  root=await mount(AssignmentTaskList,{sessionId:owner.id,dispatch});
  await expand(root);assert.match(content(root),/Loading tasks/);
  await act(async()=>read.resolve({result:{assignmentId:null,version:'empty',members:[],tasks:[]}}));
  assert.doesNotMatch(content(root),/Loading tasks/);
  assert.match(content(root),/no shared task list/);
 }finally{read.resolve({result:{assignmentId:null,version:'empty',members:[],tasks:[]}});await act(async()=>{await read.promise});await close(root)}
});

test('missing assignment usage is Unknown, never fabricated zero calls',async()=>{
 globalThis.sessionStorage=store();let root;
 const assignment={id:'a',revision:1,status:'stopped',ownerSessionId:owner.id,members:{[owner.id]:{status:'bound'}}};
 try{
  root=await mount(AssignmentControls,{sessionId:owner.id,dispatch:async()=>({result:{assignment}})});
  await expand(root);
  assert.match(content(root),/Unknown recorded calls/);
  assert.match(content(root),/Unknown calls in progress/);
  assert.doesNotMatch(content(root),/0 recorded calls|0 calls in progress/);
 }finally{await close(root)}
});

test('explicit zero assignment usage stays zero rather than Unknown',async()=>{
 globalThis.sessionStorage=store();let root;
 const assignment={id:'a',revision:1,status:'stopped',ownerSessionId:owner.id,members:{[owner.id]:{status:'bound'}}};
 try{
  root=await mount(AssignmentControls,{sessionId:owner.id,dispatch:async()=>({result:{assignment,usage:{calls:0,metrics:{}},inFlightCalls:0}})});
  await expand(root);assert.match(content(root),/0 recorded calls/);assert.match(content(root),/0 calls in progress/);
 }finally{await close(root)}
});

test('saved task read announces Loading without presenting task creation as the pending result',async()=>{
 const read=deferred();let root;
 try{
  root=await mount(TaskContinuity,{state:{},session:owner,act:()=>read.promise});
  await act(async()=>{root.root.findByProps({'data-action':'task.get'}).props.onClick()});
  assert.match(content(root),/Loading saved task/);
  const status=root.root.findAllByProps({role:'status'}).find(node=>text(node).includes('Loading saved task'));
  for(let node=status;node;node=node.parent)assert.notEqual(node.props?.['aria-busy'],true,'Loading announcement must not be deferred by a busy ancestor');
  await act(async()=>read.resolve({accepted:true,result:{status:'available',task:null}}));
  assert.match(content(root),/No saved task/);
 }finally{read.resolve({accepted:true,result:{status:'available',task:null}});await act(async()=>{await read.promise});await close(root)}
});

test('schedule list read does not claim there are no saved schedules before it finishes',async()=>{
 const read=deferred();let root;
 try{
  root=await mount(ScheduleControls,{session:{...owner,id:'loading-schedules'},act:()=>read.promise,focused:true});
  assert.match(content(root),/Loading schedules/);
  assert.doesNotMatch(content(root),/No saved schedules/);
  await act(async()=>read.resolve({accepted:true,result:{items:[]}}));
  assert.match(content(root),/No saved schedules/);
 }finally{read.resolve({accepted:true,result:{items:[]}});await act(async()=>{await read.promise});await close(root)}
});

test('unconfirmed assignment change keeps exact recovery identity instead of offering to discard it',async()=>{
 const map=new Map();globalThis.sessionStorage={getItem:key=>map.get(key),setItem:(key,value)=>map.set(key,value),removeItem:key=>map.delete(key)};
 const assignment={id:'a',revision:1,status:'stopped',ownerSessionId:owner.id,members:{[owner.id]:{status:'bound'}}},calls=[];let root;
 try{
  root=await mount(AssignmentControls,{sessionId:owner.id,dispatch:async(action,args,meta)=>{
   calls.push({action,args,meta});if(action==='assignment.read')return {result:{assignment}};
   throw Error('Connection lost after submit');
  }});
  await expand(root);await act(async()=>button(root,'Resume assignment').props.onClick());
  const first=calls.find(row=>row.action==='assignment.resume');
  assert.ok(!button(root,'Discard draft and use latest'),'Uncertain command must not offer ordinary draft discard');
  await act(async()=>button(root,'Refresh assignment').props.onClick());
  assert.equal(JSON.parse(map.get('amplifier-assignment-draft:'+owner.id)).pending.id,first.meta.id);
  assert.equal(calls.filter(row=>row.action==='assignment.resume').length,1,'Refresh is passive');
 }finally{await close(root)}
});

test('stale task details settle with a recoverable message, not an endless loading state',async()=>{
 globalThis.sessionStorage=store();const never=new Promise(()=>{});let root,reads=0;
 const board={assignmentId:'a',assignmentRevision:4,assignmentStatus:'active',canManage:false,version:'v4',members:[],
  tasks:[{id:'one',title:'Review report',status:'open',revision:2,readiness:'ready',claim:null}]};
 const dispatch=async action=>action==='assignment.tasks.list'?{result:board}:action==='assignment.tasks.read'?
  {result:{assignmentId:'a',assignmentRevision:++reads===1?3:4,task:{id:'one',title:reads===1?'OLD detail':'Current reviewed detail'},dependencies:[]}}:never;
 try{
  root=await mount(AssignmentTaskList,{sessionId:owner.id,dispatch});await expand(root);
  await viewTaskDetails(root);
  assert.match(content(root),/changed while loading/);
  assert.doesNotMatch(content(root),/Loading task details|OLD detail/);
  await viewTaskDetails(root);
  assert.match(content(root),/Current reviewed detail/);
  assert.doesNotMatch(content(root),/changed while loading|Loading task details|OLD detail/);
 }finally{await close(root)}
});

test('ordinary assignment draft discard passively reads latest limits without dropping an uncertain command',async()=>{
 const draft={revision:1,limits:{maxOpenTasks:4}},map=new Map([['amplifier-assignment-draft:'+owner.id,JSON.stringify(draft)]]);
 globalThis.sessionStorage={getItem:key=>map.get(key),setItem:(key,value)=>map.set(key,value),removeItem:key=>map.delete(key)};
 const assignment={id:'a',revision:2,status:'stopped',ownerSessionId:owner.id,members:{[owner.id]:{status:'bound'}},limits:{maxOpenTasks:8}},calls=[];let root;
 try{
  root=await mount(AssignmentControls,{sessionId:owner.id,dispatch:async action=>{calls.push(action);return {result:{assignment}}}});
  await expand(root);await act(async()=>button(root,'Discard draft and use latest').props.onClick());
  assert.deepEqual(calls,['assignment.read','assignment.read']);
  assert.equal(map.has('amplifier-assignment-draft:'+owner.id),false);
  assert.equal(button(root,'Discard draft and use latest'),undefined);
  assert.doesNotMatch(content(root),/Loading assignment/);
 }finally{await close(root)}
});

test('new failure occurrence disables stale confirmation and callback dispatch without losing Cancel',async()=>{
 const item={id:'updates:failure',title:'Update needs review',detail:'Recovery unverified',occurrences:1,dispositionOccurrence:'one'},calls=[];let root;
 try{
  const dispatch=async(...args)=>calls.push(args);
  root=await mount(FailureDisposition,{item,act:dispatch});
  await act(async()=>button(root,'Close unresolved notice').props.onClick());
  await act(async()=>root.update(React.createElement(FailureDisposition,{item:{...item,dispositionOccurrence:'two'},act:dispatch})));
  const confirm=button(root,'Close with recovery unverified');
  assert.equal(confirm.props.disabled,true);
  await act(async()=>confirm.props.onClick());assert.deepEqual(calls,[]);
  await act(async()=>button(root,'Cancel').props.onClick());
  assert.equal(button(root,'Close with recovery unverified'),undefined);
 }finally{await close(root)}
});