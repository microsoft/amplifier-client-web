import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {HistoryCleanup:ProductionHistoryCleanup}=await vite.ssrLoadModule('/src/history-cleanup.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;test.after(()=>vite.close());
const client={historyScope:'account-a',hostInstanceId:'host-a'};
const HistoryCleanup=props=>React.createElement(ProductionHistoryCleanup,{...props,state:{client,...props.state}});
let storage;
test.beforeEach(t=>{
 let sequence=0;t.mock.method(globalThis.crypto,'randomUUID',()=>`request-${++sequence}`);
 storage=new Map();
 const previous=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
 Object.defineProperty(globalThis,'sessionStorage',{value:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},configurable:true});
 t.after(()=>{if(previous)Object.defineProperty(globalThis,'sessionStorage',previous);else delete globalThis.sessionStorage});
});
const text=node=>node.children.filter(child=>typeof child==='string').join('');
const button=(root,label)=>root.root.findAllByType('button').find(node=>text(node)===label);
const preview=(patch={})=>({days:30,purge:false,confirmationToken:'review-token',sessions:[{id:'old',title:'Reviewed old chat'}],applied:false,...patch});

test('history cleanup accepts only its exact completed preview and consumes review before one apply',async()=>{
 let root,state={selectedSessionId:'kept',view:{maintenanceDraft:{}}};const calls=[];
 const dispatch=async(name,args,meta)=>{calls.push([name,args]);assert.equal(meta.id,`request-${calls.length}`);assert.equal(meta.propagateError,true);return {accepted:true,operationId:meta.id}};
 const render=()=>React.createElement(HistoryCleanup,{state,act:dispatch});
 try{
  await act(async()=>root=create(render()));
  assert.equal(button(root,'Clean up these conversations'),undefined);
  await act(async()=>button(root,'Preview cleanup').props.onClick());
  assert.deepEqual(calls,[['history.cleanup',{days:30,purge:false}]]);
  state={...state,cleanupPreview:preview(),actionStatus:{'history.cleanup':{commandId:'other-request',phase:'ready'}}};
  await act(async()=>root.update(render()));
  assert.equal(button(root,'Clean up these conversations'),undefined,'foreign completion cannot qualify the read');
  state={...state,actionStatus:{'history.cleanup':{commandId:'request-1',phase:'ready'}}};
  await act(async()=>root.update(render()));
  assert.match(JSON.stringify(root.toJSON()),/Reviewed old chat/);
  const apply=button(root,'Clean up these conversations').props.onClick;
  await act(async()=>{await apply();await apply()});
  assert.deepEqual(calls.at(-1),['history.cleanup',{days:30,purge:false,apply:true,confirmationToken:'review-token'}]);
  assert.equal(calls.length,2);
  assert.equal(button(root,'Clean up these conversations'),undefined);
  state={...state,actionStatus:{'history.cleanup':{commandId:'request-2',phase:'error',error:'Selection changed. Preview again.'}}};
  await act(async()=>root.update(render()));
  assert.match(JSON.stringify(root.toJSON()),/Selection changed/);
  assert.match(JSON.stringify(root.toJSON()),/Cleanup may be partial/);
  assert.equal(button(root,'Clean up these conversations'),undefined,'failed apply cannot reuse consumed token');
 }finally{await act(async()=>root?.unmount())}
});

for(const kind of ['days','purge','selected'])test(`history review invalidates on ${kind} changes, including late preview and returning criteria`,async()=>{
 let root,state={selectedSessionId:'kept',view:{maintenanceDraft:{}}};let sequence=0;
 const dispatch=async(name,args)=>{
  if(name==='view.update'){state={...state,view:{...state.view,...args.patch}};return {accepted:true}}
  return {accepted:true,operationId:`request-${++sequence}`};
 };
 const render=()=>React.createElement(HistoryCleanup,{state,act:dispatch});
 const edit=async changed=>{
  if(kind==='days')await act(async()=>root.root.findByProps({id:'history-cleanup-days'}).props.onChange({target:{value:changed?'90':'30'}}));
  if(kind==='purge')await act(async()=>root.root.findByProps({type:'checkbox'}).props.onChange({target:{checked:changed}}));
  if(kind==='selected')state={...state,selectedSessionId:changed?'different':'kept'};
  await act(async()=>root.update(render()));
 };
 try{
  await act(async()=>root=create(render()));
  await act(async()=>button(root,'Preview cleanup').props.onClick());
  await edit(true);await edit(false);
  state={...state,cleanupPreview:preview(),actionStatus:{'history.cleanup':{commandId:'request-1',phase:'ready'}}};
  await act(async()=>root.update(render()));
  assert.equal(button(root,'Clean up these conversations'),undefined,'late response cannot revive review even after criteria return');
  await act(async()=>button(root,'Preview cleanup').props.onClick());
  state={...state,cleanupPreview:preview(),actionStatus:{'history.cleanup':{commandId:'request-2',phase:'ready'}}};
  await act(async()=>root.update(render()));
  assert.ok(button(root,'Clean up these conversations'));
  await edit(true);
  assert.equal(button(root,'Clean up these conversations'),undefined);
 }finally{await act(async()=>root?.unmount())}
});

for(const patch of [{confirmationToken:undefined},{applied:true},{days:90},{purge:true},{sessions:null}])test('unbound or mismatched history snapshot is never an apply target: '+JSON.stringify(patch),async()=>{
 let root,state={view:{maintenanceDraft:{}}};
 const render=()=>React.createElement(HistoryCleanup,{state,act:async(_name,_args,meta)=>({accepted:true,operationId:meta.id})});
 try{
  await act(async()=>root=create(render()));
  await act(async()=>button(root,'Preview cleanup').props.onClick());
  state={...state,cleanupPreview:preview(patch),actionStatus:{'history.cleanup':{commandId:'request-1',phase:'ready'}}};
  await act(async()=>root.update(render()));
  assert.equal(button(root,'Clean up these conversations'),undefined);
  assert.match(JSON.stringify(root.toJSON()),/nothing was cleaned up/);
 }finally{await act(async()=>root?.unmount())}
});

test('history cleanup validates days without silently changing empty, zero or incomplete input to 30',async()=>{
 let root,state={view:{maintenanceDraft:{}}};const calls=[];
 const render=()=>React.createElement(HistoryCleanup,{state,act:async(name,args)=>{calls.push(name);if(name==='view.update')state={...state,view:{...state.view,...args.patch}};return {accepted:true}}});
 try{
  await act(async()=>root=create(render()));
  for(const value of ['','0','-1','1.5']){
   await act(async()=>root.root.findByProps({id:'history-cleanup-days'}).props.onChange({target:{value}}));
   await act(async()=>root.update(render()));
   assert.equal(button(root,'Preview cleanup').props.disabled,true);
   await act(async()=>button(root,'Preview cleanup').props.onClick());
  }
  assert.ok(calls.every(name=>name==='view.update'));
 }finally{await act(async()=>root?.unmount())}
});

test('superseded preview can be dismissed before its receipt without reviving a late review',async()=>{
 let root,resolve;const state={view:{maintenanceDraft:{}}};
 try{
  await act(async()=>root=create(React.createElement(HistoryCleanup,{state,act:()=>new Promise(done=>resolve=done)})));
  let sent;await act(async()=>{sent=button(root,'Preview cleanup').props.onClick()});
  await act(async()=>button(root,'Dismiss preview').props.onClick());
  assert.equal(button(root,'Preview cleanup').props.disabled,false);
  await act(async()=>{resolve({accepted:true,operationId:'late'});await sent});
  assert.equal(button(root,'Preview cleanup').props.disabled,false);
  assert.equal(button(root,'Clean up these conversations'),undefined);
 }finally{await act(async()=>root?.unmount())}
});

test('superseded apply reads its exact status without repeating cleanup or adopting a foreign result',async()=>{
 let root,state={view:{maintenanceDraft:{}}},sequence=0;const calls=[],reads=[];
 let completion=null;
 const render=()=>React.createElement(HistoryCleanup,{state,act:async(name,args)=>{calls.push([name,args]);return {accepted:true,operationId:'request-'+(++sequence)}},readCompletion:async id=>{reads.push(id);return completion}});
 try{
  await act(async()=>root=create(render()));
  await act(async()=>button(root,'Preview cleanup').props.onClick());
  state={...state,cleanupPreview:preview(),actionStatus:{'history.cleanup':{commandId:'request-1',phase:'ready'}}};await act(async()=>root.update(render()));
  await act(async()=>button(root,'Clean up these conversations').props.onClick());
  state={...state,actionStatus:{'history.cleanup':{commandId:'foreign',phase:'ready'}}};await act(async()=>root.update(render()));
  assert.equal(button(root,'Dismiss preview'),undefined,'uncertain apply is not a dismissible read');
  await act(async()=>button(root,'Check cleanup status').props.onClick());
  assert.equal(button(root,'Preview cleanup').props.disabled,true);
  assert.match(JSON.stringify(root.toJSON()),/not yet confirmed/);
  completion={phase:'ready'};
  await act(async()=>button(root,'Check cleanup status').props.onClick());
  assert.equal(button(root,'Preview cleanup').props.disabled,false);
  assert.deepEqual(reads,['request-2','request-2']);
  assert.equal(calls.length,2,'status reads cannot issue another cleanup mutation');
 }finally{await act(async()=>root?.unmount())}
});

for(const sessions of [[],[{id:'one',title:'Reviewed chat'}]])test(`preview announces completed count without moving focus: ${sessions.length}`,async()=>{
 let root,state={view:{maintenanceDraft:{}}};
 const render=()=>React.createElement(HistoryCleanup,{state,act:async(_name,_args,meta)=>({accepted:true,operationId:meta.id})});
 try{
  await act(async()=>root=create(render()));
  await act(async()=>button(root,'Preview cleanup').props.onClick());
  state={...state,cleanupPreview:preview({sessions}),actionStatus:{'history.cleanup':{commandId:'request-1',phase:'ready'}}};
  await act(async()=>root.update(render()));
  assert.match(root.root.findByProps({role:'status'}).children.join(''),new RegExp(`${sessions.length} inactive conversations eligible`));
 }finally{await act(async()=>root?.unmount())}
});

for(const mode of ['missing','transport','unreadable','accepted'])test(`apply identity survives ${mode} acknowledgement and page unmount until exact settlement`,async()=>{
 let root,state={client,selectedSessionId:'kept',view:{maintenanceDraft:{}}};const calls=[],reads=[];
 let completion=null;
 const dispatch=async(name,args,meta)=>{
  calls.push({name,args,meta});
  if(!args.apply)return {accepted:true,operationId:meta.id};
  const retained=JSON.parse([...storage.values()][0]);
  assert.equal(retained.commandId,meta.id,'identity is retained before dispatch');
  assert.equal(retained.apply,true);
  assert.ok(!JSON.stringify(retained).includes('review-token'),'no mutation payload or token retained');
  if(mode==='missing')return undefined;
  if(mode==='transport')throw Object.assign(Error('Lost acknowledgement'),{unconfirmed:true,code:'transport_unavailable'});
  if(mode==='unreadable')throw Object.assign(Error('Unreadable response'),{unconfirmed:true,code:'invalid_response'});
  return {accepted:true,operationId:meta.id};
 };
 const render=()=>React.createElement(HistoryCleanup,{state,act:dispatch,readCompletion:async id=>{reads.push(id);return completion}});
 try{
  await act(async()=>root=create(render()));
  await act(async()=>button(root,'Preview cleanup').props.onClick());
  state={...state,cleanupPreview:preview(),actionStatus:{'history.cleanup':{commandId:'request-1',phase:'ready'}}};await act(async()=>root.update(render()));
  await act(async()=>button(root,'Clean up these conversations').props.onClick());
  assert.equal(button(root,'Preview cleanup').props.disabled,true);
  assert.equal(button(root,'Dismiss preview'),undefined);
  await act(async()=>root.unmount());
  state={...state,actionStatus:{'history.cleanup':{commandId:'foreign',phase:'ready'}}};
  await act(async()=>root=create(render()));
  assert.equal(button(root,'Preview cleanup').props.disabled,true);
  await act(async()=>button(root,'Preview cleanup').props.onClick());
  assert.equal(calls.length,2,'unresolved apply blocks a second mutation even after remount');
  await act(async()=>button(root,'Check cleanup status').props.onClick());
  assert.deepEqual(reads,['request-2']);
  assert.equal(storage.size,1);
  completion={phase:'ready'};
  await act(async()=>button(root,'Check cleanup status').props.onClick());
  assert.equal(storage.size,0);
  assert.equal(button(root,'Preview cleanup').props.disabled,false);
  assert.equal(calls.length,2);
 }finally{await act(async()=>root?.unmount())}
});

test('confirmed refusal clears recovery, while unavailable storage prevents apply before dispatch',async()=>{
 let root,state={client,view:{maintenanceDraft:{}}};const calls=[];
 const render=()=>React.createElement(HistoryCleanup,{state,act:async(name,args,meta)=>{
  calls.push({name,args,meta});
  if(args.apply)throw Object.assign(Error('Definitely refused'),{accepted:false,status:409});
  return {accepted:true,operationId:meta.id};
 }});
 const review=async id=>{
  await act(async()=>button(root,'Preview cleanup').props.onClick());
  state={...state,cleanupPreview:preview(),actionStatus:{'history.cleanup':{commandId:id,phase:'ready'}}};await act(async()=>root.update(render()));
 };
 try{
  await act(async()=>root=create(render()));
  await review('request-1');
  await act(async()=>button(root,'Clean up these conversations').props.onClick());
  assert.equal(storage.size,0);assert.equal(button(root,'Preview cleanup').props.disabled,false);
  assert.match(JSON.stringify(root.toJSON()),/Definitely refused/);
  await review('request-3');
  sessionStorage.setItem=()=>{throw Error('Storage denied')};
  await act(async()=>button(root,'Clean up these conversations').props.onClick());
  assert.equal(calls.length,3,'storage failure prevents effectful dispatch');
  assert.match(JSON.stringify(root.toJSON()),/Nothing was submitted/);
 }finally{await act(async()=>root?.unmount())}
});

test('different host cannot adopt an unfinished apply; account changes isolate recovery and late receipts',async()=>{
 let root,state={client,view:{maintenanceDraft:{}}};const calls=[],reads=[];let resolveApply;
 const render=()=>React.createElement(HistoryCleanup,{state,act:async(name,args,meta)=>{
  calls.push({name,args,meta});
  if(args.apply)return new Promise(resolve=>resolveApply=resolve);
  return {accepted:true,operationId:meta.id};
 },readCompletion:async id=>{reads.push(id);return {phase:'ready'}}});
 try{
  await act(async()=>root=create(render()));
  await act(async()=>button(root,'Preview cleanup').props.onClick());
  state={...state,cleanupPreview:preview(),actionStatus:{'history.cleanup':{commandId:'request-1',phase:'ready'}}};await act(async()=>root.update(render()));
  let submitted;await act(async()=>{submitted=button(root,'Clean up these conversations').props.onClick()});
  state={...state,client:{...client,hostInstanceId:'host-b'}};await act(async()=>root.update(render()));
  assert.equal(button(root,'Preview cleanup').props.disabled,true);
  assert.equal(button(root,'Check cleanup status').props.disabled,true);
  await act(async()=>button(root,'Check cleanup status').props.onClick());assert.deepEqual(reads,[]);
  state={...state,client:{historyScope:'account-b',hostInstanceId:'host-b'}};await act(async()=>root.update(render()));
  assert.equal(button(root,'Preview cleanup').props.disabled,false,'new login cannot adopt another account reference');
  await act(async()=>{resolveApply({accepted:true,operationId:'request-2'});await submitted});
  assert.equal(button(root,'Check cleanup status'),undefined,'old account receipt cannot write into new account view');
  state={...state,client};await act(async()=>root.update(render()));
  assert.equal(button(root,'Preview cleanup').props.disabled,true,'original account/host still retains unresolved identity');
 }finally{await act(async()=>root?.unmount())}
});

for(const outcome of ['null','error','ready'])test(`late status ${outcome} cannot overwrite streamed exact completion`,async()=>{
 let root,state={client,view:{maintenanceDraft:{}}},settle;
 const render=()=>React.createElement(HistoryCleanup,{state,act:async(_name,_args,meta)=>({accepted:true,operationId:meta.id}),readCompletion:()=>new Promise((resolve,reject)=>settle=()=>outcome==='error'?reject(Error('Delayed read failed')):resolve(outcome==='null'?null:{phase:'ready'}))});
 try{
  await act(async()=>root=create(render()));
  await act(async()=>button(root,'Preview cleanup').props.onClick());
  let read;await act(async()=>{read=button(root,'Check cleanup status').props.onClick()});
  state={...state,cleanupPreview:preview(),actionStatus:{'history.cleanup':{commandId:'request-1',phase:'ready'}}};await act(async()=>root.update(render()));
  await act(async()=>{settle();await read});
  assert.equal(root.root.findAllByProps({role:'alert'}).length,0);
  assert.match(root.root.findByProps({role:'status'}).children.join(''),/1 inactive conversations eligible/);
  assert.ok(button(root,'Clean up these conversations'));
 }finally{await act(async()=>root?.unmount())}
});

test('cleanup status adapter reads only its exact bounded completion, never a mutation',async t=>{
 const {readCleanupCompletion}=await vite.ssrLoadModule('/src/history-cleanup.jsx');
 const reads=[];let content;
 t.mock.method(globalThis,'fetch',async(path,options)=>{
  reads.push({path,options});
  return {ok:true,status:200,headers:{get:()=>null},text:async()=>JSON.stringify(content)};
 });
 const path='/managementResults/exact~1request~0id';
 content={path,type:'object',nextOffset:null,items:[{key:'phase',value:'ready'},{key:'error',value:null}]};
 assert.deepEqual(await readCleanupCompletion('exact/request~id'),{phase:'ready',error:null});
 assert.equal(new URL(reads[0].path,'https://fixture.invalid').searchParams.get('path'),path);
 assert.equal(new URL(reads[0].path,'https://fixture.invalid').searchParams.get('limit'),'2');
 assert.equal(reads[0].options.method,undefined);
 for(const patch of [{path:'/managementResults/foreign'},{nextOffset:2},{items:[{key:'phase',value:'working'}]}]){
  content={path,type:'object',nextOffset:null,items:[{key:'phase',value:'ready'}],...patch};
  assert.equal(await readCleanupCompletion('exact/request~id'),null);
 }
});

test('definite apply refusal after unmount settles the same retained identity in the remounted page',async()=>{
 let root,state={client,view:{maintenanceDraft:{}}},rejectApply;const calls=[];
 const render=()=>React.createElement(HistoryCleanup,{state,act:async(name,args,meta)=>{
  calls.push({name,args,meta});
  if(args.apply)return new Promise((_resolve,reject)=>rejectApply=reject);
  return {accepted:true,operationId:meta.id};
 }});
 try{
  await act(async()=>root=create(render()));
  await act(async()=>button(root,'Preview cleanup').props.onClick());
  state={...state,cleanupPreview:preview(),actionStatus:{'history.cleanup':{commandId:'request-1',phase:'ready'}}};await act(async()=>root.update(render()));
  let sent;await act(async()=>{sent=button(root,'Clean up these conversations').props.onClick()});
  await act(async()=>root.unmount());await act(async()=>root=create(render()));
  assert.equal(button(root,'Preview cleanup').props.disabled,true);
  await act(async()=>{rejectApply(Object.assign(Error('Refused before admission'),{accepted:false}));await sent});
  assert.equal(storage.size,0);
  assert.equal(button(root,'Preview cleanup').props.disabled,false);
  assert.match(JSON.stringify(root.toJSON()),/refused before admission/);
  assert.equal(calls.length,2);
 }finally{await act(async()=>root?.unmount())}
});

test('an old preview status read cannot disable status recovery for a newer unknown apply',async()=>{
 let root,state={client,view:{maintenanceDraft:{}}};const settles=[],reads=[];
 const render=()=>React.createElement(HistoryCleanup,{state,act:async(_name,args,meta)=>args.apply?undefined:{accepted:true,operationId:meta.id},readCompletion:id=>{
  reads.push(id);return new Promise(resolve=>settles.push(resolve));
 }});
 try{
  await act(async()=>root=create(render()));
  await act(async()=>button(root,'Preview cleanup').props.onClick());
  let oldRead;await act(async()=>{oldRead=button(root,'Check cleanup status').props.onClick()});
  state={...state,cleanupPreview:preview(),actionStatus:{'history.cleanup':{commandId:'request-1',phase:'ready'}}};await act(async()=>root.update(render()));
  await act(async()=>button(root,'Clean up these conversations').props.onClick());
  assert.equal(button(root,'Check cleanup status').props.disabled,false);
  let newRead;await act(async()=>{newRead=button(root,'Check cleanup status').props.onClick()});
  assert.equal(button(root,'Check cleanup status').props.disabled,true);
  await act(async()=>{settles[0](null);await oldRead});
  assert.equal(button(root,'Check cleanup status').props.disabled,true,'old finally cannot release a newer read');
  await act(async()=>{settles[1]({phase:'ready'});await newRead});
  assert.deepEqual(reads,['request-1','request-2']);
  assert.equal(button(root,'Preview cleanup').props.disabled,false);
 }finally{await act(async()=>root?.unmount())}
});

test('recovery subscription reconciles a reference cleared between initial read and effect subscription',async t=>{
 const key='amplifier.history-cleanup.pending.v1:'+client.historyScope;
 storage.set(key,JSON.stringify({apply:true,commandId:'refused',account:client.historyScope,host:client.hostInstanceId}));
 const get=sessionStorage.getItem;let reads=0,root;
 t.mock.method(sessionStorage,'getItem',name=>{
  const found=get(name);
  if(name===key&&++reads===1)storage.delete(key);
  return found;
 });
 try{
  await act(async()=>root=create(React.createElement(HistoryCleanup,{state:{client,view:{}},act:()=>assert.fail('No action required to recover a missed notification')})));
  assert.equal(button(root,'Preview cleanup').props.disabled,false);
  assert.match(JSON.stringify(root.toJSON()),/refused before admission/);
 }finally{await act(async()=>root?.unmount())}
});