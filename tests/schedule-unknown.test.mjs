// Benign record producer: schedules are inert map entries; no timer or task runs.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,cacheDir:'node_modules/.vite-schedule-unknown',
 server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ScheduleControls,hasUnsavedScheduleDrafts}=await vite.ssrLoadModule('/src/schedules.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>vite.close());
const storage=()=>{const map=new Map();return {map,getItem:key=>map.get(key)||null,setItem:(key,value)=>map.set(key,value),removeItem:key=>map.delete(key)}};
test.beforeEach(()=>{globalThis.sessionStorage=storage()});
const text=node=>typeof node==='string'?node:(node?.children||[]).map(text).join('');
const button=(root,name)=>root.root.findAllByType('button').find(node=>text(node)===name);
const content=root=>text(root.toJSON());
const session=id=>({id,title:'Synthetic schedule owner',workspace:'/synthetic/schedule',schedules:[],executionRevision:1,interruptionRevision:0});
async function mount(owner,dispatch){let root;await act(async()=>{root=create(React.createElement(ScheduleControls,{session:owner,act:dispatch,focused:true}))});return root}
async function click(root,name){await act(async()=>button(root,name).props.onClick())}
async function write(root,value){await act(async()=>root.root.findByProps({id:'schedule-prompt'}).props.onChange({target:{value}}))}
async function close(root){await act(async()=>root?.unmount())}
function producer(){
 const records=new Map(),receipts=new Map(),calls=[];
 const dispatch=async(action,args,meta={})=>{
  calls.push({action,args,meta});
  if(action==='schedule.list')return {accepted:true,result:{items:[...records.values()]}};
  if(action==='schedule.preview')return {accepted:true,result:{previewHash:'deterministic-binding-hash',binding:args,
   occurrences:[{utc:'2030-01-01T09:00:00Z',dueAt:1893488400}]}};
  if(action==='schedule.create'){
   if(meta.id&&receipts.has(meta.id))return receipts.get(meta.id);
   const record={...args,id:'record-'+(records.size+1),revision:1,status:'active',sessionId:args.sessionId,
    authorization:{commandId:meta.id||'unretained-create-'+records.size}};
   records.set(record.id,record);
   const receipt={accepted:true,result:{schedule:record}};
   if(meta.id)receipts.set(meta.id,receipt);
   if(records.size===1)throw Object.assign(Error('Committed; acknowledgement lost'),{unconfirmed:true});
   return receipt;
  }
  throw Error('Unexpected action '+action);
 };
 return {dispatch,records,calls};
}

// This passing witness intentionally records the old defect before repair. It
// is not a regression expectation for the fixed implementation.
if(process.env.SCHEDULE_OLD_WITNESS==='1')test('source witness: a fresh preview/remount after lost create can submit two inert records',async()=>{
 const p=producer(),owner=session('witness-duplicate');let root;
 try{
  root=await mount(owner,p.dispatch);await write(root,'Never execute this synthetic record');await click(root,'Preview schedule');
  await click(root,'Save and activate schedule');assert.equal(p.records.size,1);
  await close(root);root=await mount(owner,p.dispatch);
  await click(root,'Preview schedule');await click(root,'Save and activate schedule');
  assert.equal(p.records.size,2,'Fresh deterministic preview hash is not a backend one-use token');
  assert.equal(p.calls.filter(c=>c.action==='schedule.create').length,2);
 }finally{await close(root)}
});

test('restart protects current schedule edits and clears exact reverted or confirmed drafts',async()=>{
 const owner=session('restart-draft'),p=producer();let root,finish,submitted;
 const dispatch=(action,args,meta)=>{
  if(action==='schedule.create'){submitted={args,meta};return new Promise(resolve=>finish=resolve)}
  return p.dispatch(action,args,meta);
 };
 try{
  root=await mount(owner,dispatch);assert.equal(hasUnsavedScheduleDrafts(),false);
  await write(root,'A current edit');assert.equal(hasUnsavedScheduleDrafts(),true);
  await write(root,'');assert.equal(hasUnsavedScheduleDrafts(),false);
  await write(root,'Confirmed instructions');await click(root,'Preview schedule');
  await act(async()=>{button(root,'Save and activate schedule').props.onClick()});
  await click(root,'Cancel');
  await act(async()=>finish({accepted:true,result:{schedule:{...submitted.args,id:'confirmed',revision:1,status:'active',authorization:{commandId:submitted.meta.id}}}}));
  assert.equal(hasUnsavedScheduleDrafts(),false,'Confirmed work is not a stale restart blocker after Cancel');
  await click(root,'Create schedule');await write(root,'Newer unsaved instructions');assert.equal(hasUnsavedScheduleDrafts(),true);
  await write(root,'Confirmed instructions');assert.equal(hasUnsavedScheduleDrafts(),false,'Reverting to the actual saved version is clean');
 }finally{await close(root)}
});

test('lost create blocks fresh preview/remount and checks original saved command without resending',async()=>{
 const p=producer(),owner=session('recover-duplicate');let root;
 try{
  root=await mount(owner,p.dispatch);await write(root,'Never execute this synthetic record');await click(root,'Preview schedule');
  assert.equal(hasUnsavedScheduleDrafts(),true);
  await click(root,'Save and activate schedule');assert.equal(p.records.size,1);
  const first=p.calls.find(c=>c.action==='schedule.create');
  assert.match(first.meta.id,/./,'The exact command identity exists before submission');
  assert.equal(button(root,'Preview schedule').props.disabled,true);
  await click(root,'Preview schedule');assert.equal(p.calls.filter(c=>c.action==='schedule.preview').length,1);
  await close(root);root=await mount(owner,p.dispatch);
  assert.equal(button(root,'Preview schedule').props.disabled,true);
  assert.match(content(root),/not confirmed/);
  await click(root,'Check saved schedule');
  assert.equal(hasUnsavedScheduleDrafts(),false,'Passive confirmation clears this exact saved draft without replay');
  assert.match(content(root),/Schedule save confirmed/);
  assert.equal(p.records.size,1);
  assert.equal(p.calls.filter(c=>c.action==='schedule.create').length,1,'Status check is a read, never a replay');
 }finally{await close(root)}
});

for(const mode of ['empty','wrong-owner','wrong-command','multiple','malformed','throw'])test(`passive ${mode} observation cannot settle an uncertain create or permit a replacement`,async()=>{
 const p=producer(),owner=session('unknown-'+mode);let root;
 const dispatch=async(action,args,meta)=>{
  if(action==='schedule.list'&&p.records.size){
   const row=[...p.records.values()][0];
   if(mode==='throw')throw Error('Read unavailable');
   const items=mode==='empty'?[]:mode==='wrong-owner'?[{...row,sessionId:'other'}]:
    mode==='wrong-command'?[{...row,authorization:{commandId:'other'}}]:mode==='multiple'?[row,{...row,id:'another'}]:null;
   return {accepted:true,result:items?{items}:{}};
  }
  return p.dispatch(action,args,meta);
 };
 try{
  root=await mount(owner,dispatch);await write(root,'Private exact draft');await click(root,'Preview schedule');await click(root,'Save and activate schedule');
  await click(root,'Cancel');await click(root,'Create schedule');await write(root,'Changed draft cannot erase original request');
  await click(root,'Check saved schedule');
  assert.equal(button(root,'Preview schedule').props.disabled,true);
  assert.ok(button(root,'Check saved schedule'));
  assert.equal(p.calls.filter(c=>c.action==='schedule.create').length,1);
  assert.equal(p.records.size,1);
  await close(root);root=await mount(owner,dispatch);
  assert.equal(button(root,'Preview schedule').props.disabled,true);
 }finally{await close(root)}
});

test('tab reload-style stored marker blocks creation until exact owner/command match is read',async()=>{
 const owner=session('stored-marker'),scope=JSON.stringify([owner.id]);
 const operation={scope,id:'original-command',args:{sessionId:owner.id,prompt:'Original private request',previewHash:'old'}};
 sessionStorage.setItem('amplifier.schedule-create.v1:'+scope,JSON.stringify(operation));
 const calls=[];let root;
 try{
  root=await mount(owner,async(action,args)=>{
   calls.push(action);return {accepted:true,result:{items:[{id:'original-saved',sessionId:owner.id,revision:1,status:'paused',prompt:'Original request',spec:{kind:'daily'},authorization:{commandId:operation.id}}]}};
  });
  assert.equal(button(root,'Preview schedule').props.disabled,true);
  assert.equal(calls.filter(x=>x==='schedule.create').length,0);
  await click(root,'Check saved schedule');
  assert.equal(sessionStorage.getItem('amplifier.schedule-create.v1:'+scope),null);
  assert.match(content(root),/Schedule save confirmed/);
  assert.match(content(root),/Schedule paused/);
  assert.ok(calls.every(x=>x==='schedule.list'));
 }finally{await close(root)}
});

for(const kind of ['write-failure','unreadable-marker'])test(`${kind} never submits a schedule without recoverable identity`,async()=>{
 const owner=session('storage-'+kind),scope=JSON.stringify([owner.id]),p=producer();let root;
 if(kind==='write-failure')sessionStorage.setItem=()=>{throw Error('Quota exceeded')};
 else sessionStorage.setItem('amplifier.schedule-create.v1:'+scope,'{broken');
 try{
  root=await mount(owner,p.dispatch);await write(root,'Do not submit');
  await click(root,'Preview schedule');
  if(kind==='write-failure')await click(root,'Save and activate schedule');
  assert.equal(p.calls.filter(x=>x.action==='schedule.create').length,0);
  assert.equal(p.records.size,0);
  assert.match(content(root),kind==='write-failure'?/Nothing was submitted/:/could not be read/);
 }finally{await close(root)}
});

for(const mode of ['refused','state-read-refused','unknown-receipt'])test(`original ${mode} response ${mode==='refused'?'releases':'retains'} the save marker without resending`,async()=>{
 const owner=session('refusal-'+mode),p=producer();let root;
 const dispatch=(action,args,meta)=>{
  if(action==='schedule.create')throw Object.assign(Error('Original save response'),{accepted:false,status:409,
   requestPath:mode==='state-read-refused'?'/api/state':'/api/actions',
   ...(mode==='unknown-receipt'?{receipt:{status:'unknown'}}:{})});
  return p.dispatch(action,args,meta);
 };
 try{
  root=await mount(owner,dispatch);await write(root,'Reviewed once');await click(root,'Preview schedule');await click(root,'Save and activate schedule');
  assert.equal(button(root,'Preview schedule').props.disabled,mode!=='refused');
  assert.equal(Boolean(button(root,'Check saved schedule')),mode!=='refused');
 }finally{await close(root)}
});

test('late successful save settles its marker without overwriting a newer private draft',async()=>{
 const owner=session('late-confirmed'),p=producer();let root,finish,submitted;
 const dispatch=(action,args,meta)=>{
  if(action==='schedule.create'){submitted={args,meta};return new Promise(resolve=>finish=resolve)}
  return p.dispatch(action,args,meta);
 };
 try{
  root=await mount(owner,dispatch);await write(root,'Original reviewed');await click(root,'Preview schedule');
  await act(async()=>{button(root,'Save and activate schedule').props.onClick()});
  await write(root,'Keep newer private draft');
  await act(async()=>finish({accepted:true,result:{schedule:{id:'late-record',sessionId:owner.id,revision:1,status:'active',
   prompt:submitted.args.prompt,spec:submitted.args.spec,authorization:{commandId:submitted.meta.id}}}}));
  assert.equal(root.root.findByProps({id:'schedule-prompt'}).props.value,'Keep newer private draft');
  assert.equal(button(root,'Preview schedule').props.disabled,false);
  assert.ok(!button(root,'Check saved schedule'));
 }finally{await close(root)}
});

test('late old acknowledgement cannot erase a newer unresolved create after exact passive recovery',async()=>{
 const owner=session('late-ack-cas'),records=[],pending=[],calls=[];let root;
 const dispatch=(action,args,meta={})=>{
  calls.push(action);
  if(action==='schedule.list')return Promise.resolve({accepted:true,result:{items:records}});
  if(action==='schedule.preview')return Promise.resolve({accepted:true,result:{binding:args,previewHash:'same-binding',occurrences:[{utc:'future',dueAt:1893488400}]}});
  if(action==='schedule.create'){
   const schedule={...args,id:'saved-'+records.length,revision:1,status:'active',authorization:{commandId:meta.id}};
   records.push(schedule);return new Promise(resolve=>pending.push(()=>resolve({accepted:true,result:{schedule}})));
  }
  throw Error(action);
 };
 const key='amplifier.schedule-create.v1:'+JSON.stringify([owner.id]);
 try{
  root=await mount(owner,dispatch);await write(root,'One reviewed request');await click(root,'Preview schedule');
  await act(async()=>{button(root,'Save and activate schedule').props.onClick()});
  await close(root);root=await mount(owner,dispatch);
  await click(root,'Check saved schedule');assert.equal(sessionStorage.getItem(key),null);
  await write(root,'Explicit second reviewed request');await click(root,'Preview schedule');
  await act(async()=>{button(root,'Save and activate schedule').props.onClick()});
  const second=JSON.parse(sessionStorage.getItem(key));
  await act(async()=>pending[0]());
  assert.equal(JSON.parse(sessionStorage.getItem(key)).id,second.id,'Old completion is not authority over the new request');
  assert.equal(button(root,'Preview schedule').props.disabled,true);
  await act(async()=>pending[1]());
  assert.equal(sessionStorage.getItem(key),null);
 }finally{for(const done of pending)done();await close(root)}
});

test('failed recovery-marker removal keeps creation blocked even after a positive saved match',async()=>{
 const p=producer(),owner=session('remove-fails');let root;
 try{
  root=await mount(owner,p.dispatch);await write(root,'Private request');await click(root,'Preview schedule');await click(root,'Save and activate schedule');
  sessionStorage.removeItem=()=>{throw Error('Storage is blocked')};
  await click(root,'Check saved schedule');
  assert.ok(button(root,'Check saved schedule'));
  assert.equal(button(root,'Preview schedule').props.disabled,true);
  assert.equal(p.calls.filter(c=>c.action==='schedule.create').length,1);
 }finally{await close(root)}
});

for(const patch of [{workspace:'/another-workspace'},{runtimeSessionId:'new-native-id'},{nativeIdentity:'new-native-identity'}])test(`same-chat source update ${JSON.stringify(patch)} cannot bypass unresolved creation`,async()=>{
 const p=producer(),owner=session('source-update-'+Object.keys(patch)[0]);let root;
 try{
  root=await mount(owner,p.dispatch);await write(root,'Original source request');await click(root,'Preview schedule');await click(root,'Save and activate schedule');
  const key='amplifier.schedule-create.v1:'+JSON.stringify([owner.id]),original=sessionStorage.getItem(key);
  await act(async()=>root.update(React.createElement(ScheduleControls,{session:{...owner,...patch},act:p.dispatch,focused:true})));
  assert.equal(button(root,'Preview schedule').props.disabled,true);
  assert.equal(sessionStorage.getItem(key),original);
  await click(root,'Preview schedule');
  assert.equal(p.calls.filter(c=>c.action==='schedule.create').length,1);
  assert.equal(p.calls.filter(c=>c.action==='schedule.preview').length,1);
 }finally{await close(root)}
});
