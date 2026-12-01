// Review-edge regressions. Synthetic dispatches; never start real work.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const vite=await createServer({configFile:false,cacheDir:'node_modules/.vite-work-review',
 server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {AssignmentControls}=await vite.ssrLoadModule('/src/assignment-controls.jsx');
const {AssignmentTaskList}=await vite.ssrLoadModule('/src/assignment-task-list.jsx');
const {ScheduleControls}=await vite.ssrLoadModule('/src/schedules.jsx');
const {request}=await vite.ssrLoadModule('/src/api.js');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>vite.close());
const text=node=>typeof node==='string'?node:(node?.children||[]).map(text).join('');
const content=root=>text(root.toJSON());
const button=(root,label)=>root.root.findAllByType('button').find(node=>text(node)===label);
const editTask=node=>act(async()=>node.props.onClick({currentTarget:node}));
const storage=()=>{const map=new Map();return {map,getItem:key=>map.get(key)||null,setItem:(key,value)=>map.set(key,value),removeItem:key=>map.delete(key)}};
const assignment=(revision=2)=>({id:'a',revision,status:'active',ownerSessionId:'review-owner',
 members:{'review-owner':{status:'bound'}},limits:{maxOpenTasks:8,unknownPolicy:'pause'}});
const defer=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve}};
async function mount(Component,props){let root;await act(async()=>{root=create(React.createElement(Component,props))});return root}
async function close(root){await act(async()=>root?.unmount())}
async function expand(root){const target={open:true};await act(async()=>root.root.findAllByType('details')[0].props.onToggle({target,currentTarget:target}))}
const limit=root=>root.root.findAllByType('input').find(node=>node.props.type==='number');

for(const returned of [false,true])test(`definite assignment.set409 ${returned?'returned receipt':'thrown refusal'} releases only pending identity and preserves edits across remount`,async()=>{
 globalThis.sessionStorage=storage();const calls=[];let revision=2,root;
 const dispatch=async(action,args,meta)=>{
  calls.push({action,args,meta});
  if(action==='assignment.read')return {accepted:true,result:{assignment:assignment(revision)}};
  if(action==='assignment.set'){
   revision=3;
   if(returned)return {accepted:false,status:409,error:'Assignment changed; review latest limits.'};
   throw Object.assign(Error('Assignment changed; review latest limits.'),{status:409,accepted:false,requestPath:'/api/actions'});
  }
  throw Error('Unexpected '+action);
 };
 try{
  root=await mount(AssignmentControls,{sessionId:'review-owner',dispatch});await expand(root);
  await act(async()=>limit(root).props.onChange({target:{value:'4'}}));
  await act(async()=>button(root,'Save assignment limits').props.onClick());
  const key='amplifier-assignment-draft:review-owner',saved=JSON.parse(sessionStorage.getItem(key));
  assert.equal(saved.pending,null,'A definite refusal is not an unresolved command');
  assert.equal(saved.limits.maxOpenTasks,4,'Private edits remain available');
  assert.equal(saved.revision,2,'An old draft is not silently rebound');
  assert.match(content(root),/Assignment changed/);
  assert.ok(!button(root,'Check the same change'));
  assert.equal(button(root,'Save assignment limits').props.disabled,true);
  await close(root);root=await mount(AssignmentControls,{sessionId:'review-owner',dispatch});await expand(root);
  assert.ok(!button(root,'Check the same change'),'Refusal must not become an uncertain command on reload');
  assert.equal(limit(root).props.value,4);
  await act(async()=>button(root,'Discard draft and use latest').props.onClick());
  assert.equal(limit(root).props.value,8);
  assert.equal(calls.filter(row=>row.action==='assignment.set').length,1,'Fresh review never repeats the refused write');
 }finally{await close(root)}
});

for(const failure of [
 {name:'unreadable409',error:{status:409,unconfirmed:true,code:'invalid_response',requestPath:'/api/actions'}},
 {name:'409withoutrefusal',error:{status:409,requestPath:'/api/actions'}},
 {name:'timeout408',error:{status:408,accepted:false,requestPath:'/api/actions'}},
 {name:'server503',error:{status:503,accepted:false,requestPath:'/api/actions'}},
 {name:'transport',error:{unconfirmed:true,code:'transport_unavailable',requestPath:'/api/actions'}},
 {name:'unconfirmed explicit false',error:{status:409,accepted:false,unconfirmed:true,requestPath:'/api/actions'}},
 {name:'unknown receipt',error:{status:409,accepted:false,receipt:{status:'unknown'},requestPath:'/api/actions'}},
 {name:'accepted receipt',error:{status:409,accepted:false,receipt:{accepted:true},requestPath:'/api/actions'}},
 {name:'accepted mutation followed by state-read refusal',error:{status:409,accepted:false,requestPath:'/api/state'}},
 {name:'missing request binding',error:{status:409,accepted:false}},
])test(`${failure.name} retains exact assignment request across refresh and remount`,async()=>{
 globalThis.sessionStorage=storage();const calls=[];let root;
 const dispatch=async(action,args,meta)=>{
  calls.push({action,args,meta});
  if(action==='assignment.read')return {accepted:true,result:{assignment:assignment()}};
  throw Object.assign(Error('No confirmed nonapplication'),failure.error);
 };
 try{
  root=await mount(AssignmentControls,{sessionId:'review-owner',dispatch});await expand(root);
  await act(async()=>limit(root).props.onChange({target:{value:'4'}}));
  await act(async()=>button(root,'Save assignment limits').props.onClick());
  const original=calls.find(row=>row.action==='assignment.set');
  const pending=()=>JSON.parse(sessionStorage.getItem('amplifier-assignment-draft:review-owner')).pending;
  assert.equal(pending().id,original.meta.id);
  await act(async()=>button(root,'Refresh assignment').props.onClick());
  assert.equal(pending().id,original.meta.id);
  await close(root);root=await mount(AssignmentControls,{sessionId:'review-owner',dispatch});await expand(root);
  assert.equal(pending().id,original.meta.id);
  assert.ok(button(root,'Check the same change'));
  assert.ok(!button(root,'Discard draft and use latest'));
  assert.equal(calls.filter(row=>row.action==='assignment.set').length,1,'No automatic mutation replay');
 }finally{await close(root)}
});

test('stale edit detail releases its matching intent, retains private draft, and supports a new explicit edit review',async()=>{
 globalThis.sessionStorage=storage();let detailRevision=3,root;
 const task={id:'one',title:'Saved title',description:'Saved details',revision:2,status:'open',readiness:'ready',claim:null,
  dependsOn:[],blockedBy:[],blockedReason:''};
 const board={assignmentId:'a',assignmentRevision:4,assignmentStatus:'active',canManage:true,version:'v4',
  members:[{sessionId:'review-owner',label:'This chat'}],tasks:[task]};
 const dispatch=async(action,args,meta)=>{
  if(action==='assignment.tasks.list')return {result:board};
  if(action==='assignment.tasks.read')return {result:{assignmentId:'a',assignmentRevision:detailRevision,task,dependencies:[]}};
  if(action==='assignment.tasks.wait')return new Promise((_,reject)=>meta.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}));
  throw Error('Unexpected mutation '+action);
 };
 try{
  root=await mount(AssignmentTaskList,{sessionId:'review-owner',dispatch});await expand(root);
  const title=()=>root.root.findAllByType('input').find(node=>node.props.maxLength===200);
  await act(async()=>title().props.onChange({target:{value:'PRIVATE UNSAVED TITLE'}}));
  await editTask(button(root,'Edit task'));
  assert.match(content(root),/changed while loading/);
  assert.equal(title().props.disabled,false,'A finished stale read must not leave the private draft locked');
  assert.equal(title().props.value,'PRIVATE UNSAVED TITLE');
  assert.equal(JSON.parse(sessionStorage.getItem('amplifier-assignment-tasks:review-owner')).draft.title,'PRIVATE UNSAVED TITLE');
  detailRevision=4;await editTask(button(root,'Edit task'));
  assert.equal(title().props.value,'Saved title');
  assert.equal(title().props.disabled,false);
  assert.doesNotMatch(content(root),/changed while loading/);
 }finally{await close(root)}
});

test('late stale edit response cannot release a newer pending edit intent',async()=>{
 globalThis.sessionStorage=storage();const first=defer(),second=defer();let reads=0,root;
 const task=id=>({id,title:'Task '+id,description:'',revision:1,status:'open',readiness:'ready',claim:null,dependsOn:[],blockedBy:[]});
 const board={assignmentId:'a',assignmentRevision:4,assignmentStatus:'active',canManage:true,version:'v4',members:[],tasks:[task('one'),task('two')]};
 const dispatch=async(action,args,meta)=>{
  if(action==='assignment.tasks.list')return {result:board};
  if(action==='assignment.tasks.read')return ++reads===1?first.promise:second.promise;
  return new Promise((_,reject)=>meta.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}));
 };
 try{
  root=await mount(AssignmentTaskList,{sessionId:'review-owner',dispatch});await expand(root);
  const edits=()=>root.root.findAllByType('button').filter(node=>text(node)==='Edit task');
  const title=()=>root.root.findAllByType('input').find(node=>node.props.maxLength===200);
  await act(async()=>title().props.onChange({target:{value:'PRIVATE DRAFT'}}));
  await editTask(edits()[0]);await editTask(edits()[1]);
  await act(async()=>first.resolve({result:{assignmentId:'a',assignmentRevision:3,task:task('one'),dependencies:[]}}));
  assert.equal(title().props.disabled,true,'Only the matching intent may be released');
  assert.equal(title().props.value,'PRIVATE DRAFT');
  await act(async()=>second.resolve({result:{assignmentId:'a',assignmentRevision:4,task:task('two'),dependencies:[]}}));
  assert.equal(title().props.disabled,false);assert.equal(title().props.value,'Task two');
 }finally{first.resolve({});second.resolve({});await close(root)}
});

for(const refusal of [false,true])test(`initial schedule read ${refusal?'refusal':'throw'} stays unavailable until explicit retry confirms empty`,async()=>{
 let attempt=0,root;const calls=[],session={id:'schedule-review-'+refusal,title:'Fixture',workspace:'/fixture',schedules:[]};
 const dispatch=async(action,args)=>{
  calls.push({action,args});
  if(++attempt===1){if(refusal)return {accepted:false,error:'Schedule read refused'};throw Error('Schedule read failed')}
  return {accepted:true,result:{items:[]}};
 };
 try{
  root=await mount(ScheduleControls,{session,act:dispatch,focused:true});
  assert.doesNotMatch(content(root),/No saved schedules/);
  assert.match(content(root),/schedules.*unavailable/i);
  assert.ok(button(root,'Retry loading schedules'));
  await act(async()=>button(root,'Retry loading schedules').props.onClick());
  assert.match(content(root),/No saved schedules in this chat/);
  assert.doesNotMatch(content(root),/schedules.*unavailable/i);
  assert.deepEqual(calls.map(row=>row.action),['schedule.list','schedule.list']);
 }finally{await close(root)}
});

test('failed schedule refresh preserves recorded rows and never claims a confirmed empty list',async()=>{
 let root;const record={id:'s',sessionId:'schedule-retained',revision:2,status:'paused',prompt:'Retained schedule',
  spec:{kind:'daily',timezone:'UTC',localTime:'09:00'},runs:[]};
 try{
  root=await mount(ScheduleControls,{session:{id:'schedule-retained',title:'Fixture',schedules:[record]},act:async()=>{throw Error('Read failed')},focused:true});
  assert.match(content(root),/Retained schedule/);
  assert.doesNotMatch(content(root),/No saved schedules/);
  assert.ok(button(root,'Retry loading schedules'));
 }finally{await close(root)}
});

for(const action of ['start','set','stop','resume','integration','detach','adopt','retire'])test(`explicit assignment.${action} refusal settles its stored command without replay`,async()=>{
 const key='amplifier-assignment-draft:review-owner',pending={id:'exact-'+action,action:'assignment.'+action,args:{sessionId:'review-owner',expectedRevision:2}};
 globalThis.sessionStorage=storage();sessionStorage.setItem(key,JSON.stringify({pending}));
 const calls=[];let root;
 try{
  root=await mount(AssignmentControls,{sessionId:'review-owner',dispatch:async(name,args,meta)=>{
   calls.push({name,args,meta});
   if(name==='assignment.read')return {accepted:true,result:{assignment:assignment(3)}};
   throw Object.assign(Error('Assignment change refused'),{accepted:false,status:409,requestPath:'/api/actions'});
  }});
  await expand(root);
  await act(async()=>button(root,'Check the same change').props.onClick());
  assert.equal(JSON.parse(sessionStorage.getItem(key)).pending,null);
  assert.ok(!button(root,'Check the same change'));
  assert.deepEqual(calls.map(row=>row.name),['assignment.read','assignment.'+action,'assignment.read']);
  assert.equal(calls[1].meta.id,pending.id);
 }finally{await close(root)}
});

test('HTTP200 retained negative command receipt is a definite action refusal through the normal API reader',async()=>{
 const original=globalThis.fetch;globalThis.sessionStorage=storage();let root,calls=0;
 try{
  globalThis.fetch=async()=>new Response(JSON.stringify({accepted:false,status:409,error:'Retained assignment refusal'}),{status:200,headers:{'Content-Type':'application/json'}});
  root=await mount(AssignmentControls,{sessionId:'review-owner',dispatch:async(action,args)=>{
   if(action==='assignment.read')return {accepted:true,result:{assignment:assignment()}};
   calls++;return request('/api/actions',{method:'POST',body:{action,args}});
  }});
  await expand(root);await act(async()=>limit(root).props.onChange({target:{value:'4'}}));
  await act(async()=>button(root,'Save assignment limits').props.onClick());
  assert.ok(!button(root,'Check the same change'));
  assert.equal(JSON.parse(sessionStorage.getItem('amplifier-assignment-draft:review-owner')).pending,null);
  assert.match(content(root),/Retained assignment refusal/);assert.equal(calls,1);
 }finally{globalThis.fetch=original;await close(root)}
});

test('accepted stop with unknown interruption outcomes is not refused or automatically repeated',async()=>{
 globalThis.sessionStorage=storage();const calls=[];let root;
 try{
  root=await mount(AssignmentControls,{sessionId:'review-owner',dispatch:async(action,args)=>{
   calls.push(action);
   if(action==='assignment.read')return {accepted:true,result:{assignment:assignment()}};
   return {accepted:true,result:{interruptions:[{status:'unknown'}]}};
  }});
  await expand(root);await act(async()=>button(root,'Stop assignment').props.onClick());
  assert.ok(!button(root,'Check the same change'));
  assert.equal(calls.filter(action=>action==='assignment.stop').length,1);
 }finally{await close(root)}
});

for(const response of [
 {accepted:false,status:409,unconfirmed:true},
 {accepted:false,status:409,receipt:{status:'unknown'}},
 {accepted:false,status:409,receipt:{accepted:true}},
 {accepted:false,status:503},
 {},
])test(`returned uncertain assignment response ${JSON.stringify(response)} preserves pending command`,async()=>{
 globalThis.sessionStorage=storage();let root;
 try{
  root=await mount(AssignmentControls,{sessionId:'review-owner',dispatch:async action=>
   action==='assignment.read'?{accepted:true,result:{assignment:assignment()}}:response});
  await expand(root);await act(async()=>limit(root).props.onChange({target:{value:'4'}}));
  await act(async()=>button(root,'Save assignment limits').props.onClick());
  assert.ok(button(root,'Check the same change'));
  assert.ok(JSON.parse(sessionStorage.getItem('amplifier-assignment-draft:review-owner')).pending.id);
  assert.ok(!button(root,'Discard draft and use latest'));
 }finally{await close(root)}
});