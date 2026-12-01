import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {usePendingMessageEdit,observePendingMessageEdits} from '../src/pending-message-edits.js';
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
async function fixture(){
 const key=crypto.randomUUID(),errors=[],appErrors=[];let value,root,revision=1;
 const source={host:'host',client:'client',historyScope:'history',sessionId:'session-'+key,messageId:'message-'+key,workspace:'/synthetic',locationKind:'workspace',nativeIdentity:'native-'+key,mode:'current',revision};
 const frame=receipt=>({revision:++revision,client:{hostInstanceId:source.host,id:source.client,historyScope:source.historyScope},sessions:[{id:source.sessionId,title:'Original synthetic chat',workspace:source.workspace,location:{kind:source.locationKind},nativeIdentity:source.nativeIdentity,historyEdit:receipt?{messageId:source.messageId,...receipt}:undefined,messages:[]}]});
 const onError=message=>errors.push(message);
 const reportError=error=>appErrors.push(error);
 function Harness(){const pending=usePendingMessageEdit(key,onError);value={...pending,run:(operation,binding=source)=>pending.run(operation,binding)};return null}
 const mount=async()=>act(async()=>{root=create(React.createElement(Harness))});
 await mount();
 return {value:()=>value,source,frame,errors,appErrors,observe:state=>act(async()=>observePendingMessageEdits(state,reportError)),update:receipt=>act(async()=>observePendingMessageEdits(frame(receipt),reportError)),unmount:()=>act(async()=>root.unmount()),remount:mount};
}
test('pending input admits once across remount and a confirmed refusal releases it',async()=>{
 const f=await fixture();let finish,first,count=0,id;
 try{
  await act(async()=>{first=f.value().run(commandId=>{count++;id=commandId;return new Promise(resolve=>finish=resolve)});assert.equal(f.value().run(()=>count++),null)});
  assert.equal(f.value().pending,true);assert.match(id,/^[a-f0-9-]{36}$/);
  await f.unmount();await f.remount();assert.equal(f.value().pending,true);
  await act(async()=>{finish({accepted:true});await first});assert.equal(f.value().pending,false);assert.equal(count,1);
  await act(async()=>{await assert.rejects(f.value().run(()=>Promise.reject(Error('Explicit refusal'))),/Explicit refusal/)});
  assert.equal(f.value().pending,false);
 }finally{await f.unmount()}
});
test('unconfirmed result retains a fence across remount until the exact terminal operation',async()=>{
 const f=await fixture();let id,count=0;
 try{
  await act(async()=>{await assert.rejects(f.value().run(commandId=>{id=commandId;count++;throw Object.assign(Error('Lost ACK'),{unconfirmed:true})}),/Lost ACK/)});
  assert.equal(f.value().pending,true);assert.equal(f.value().unconfirmed,true);
  await f.unmount();await f.remount();assert.equal(f.value().pending,true);assert.ok(f.errors.some(message=>message.includes('Nothing was sent again')));
  await act(async()=>{assert.equal(f.value().run(()=>count++),null)});
  for(const receipt of [null,{operationId:'other',phase:'error'},{operationId:id,phase:'working'}]){await f.update(receipt);assert.equal(f.value().pending,true)}
  await f.update({operationId:id,phase:'error',error:'Original refused'});
  assert.equal(f.value().pending,false);assert.equal(f.errors.at(-1),'Original refused');assert.equal(count,1);
  assert.deepEqual(f.appErrors,[],'Mounted original keeps its own error without an additional app alert');
 }finally{await f.unmount()}
});
for(const phase of ['ready','interrupted'])test(`an exact ${phase} terminal edit receipt releases uncertainty without replay`,async()=>{
 const f=await fixture();let id;
 try{
  await act(async()=>{await assert.rejects(f.value().run(commandId=>{id=commandId;return Promise.reject(Object.assign(Error('Unreadable ACK'),{unconfirmed:true}))}))});
  await f.update({operationId:id,phase});assert.equal(f.value().pending,false);assert.equal(f.errors.at(-1),'');
  assert.deepEqual(f.appErrors,[]);
 }finally{await f.unmount()}
});
test('an unrelated input remains independent of an unconfirmed original',async()=>{
 const original=await fixture(),other=await fixture();let id,calls=0;
 try{
  await act(async()=>{await assert.rejects(original.value().run(commandId=>{id=commandId;throw Object.assign(Error('Lost original ACK'),{unconfirmed:true})}))});
  assert.equal(original.value().pending,true);assert.equal(other.value().pending,false);
  await act(async()=>other.value().run(()=>{calls++;return {accepted:true}}));
  assert.equal(calls,1);assert.equal(other.value().pending,false);assert.equal(original.value().pending,true);
  await original.update({operationId:id,phase:'error'});assert.equal(original.value().pending,false);
 }finally{await original.unmount();await other.unmount()}
});
test('fork settlement requires exact lineage, command input and original source identity',async()=>{
 const f=await fixture();let id;
 const forkFrame=()=>{
  const state=f.frame(null);
  state.sessions.push({id:'fork-'+id,workspace:f.source.workspace,
   editOrigin:{sessionId:f.source.sessionId,messageId:f.source.messageId},
   messages:[{id:'fork-input',role:'user',inputId:id,delivery:{status:'sending'}}]});
  return state;
 };
 try{
  await act(async()=>{await assert.rejects(f.value().run(commandId=>{id=commandId;throw Object.assign(Error('Lost fork ACK'),{unconfirmed:true})},{...f.source,mode:'fork'}))});
  for(const change of [
   state=>{state.sessions[1].editOrigin.messageId='other-message'},
   state=>{state.sessions[1].editOrigin.sessionId='other-session'},
   state=>{state.sessions[1].messages[0].inputId='other-command'},
   state=>{state.sessions[1].messages[0].role='assistant'},
   state=>{state.sessions[1].messages[0].displayOnly=true},
   state=>{state.sessions[1].workspace='/other-target'},
   state=>{state.sessions[1].location={kind:'managed'}},
   state=>{state.sessions[0].workspace='/other'},
   state=>{state.sessions[0].location={kind:'managed'}},
   state=>{state.client.historyScope='other-history'},
   state=>{state.client.hostInstanceId='other-host'},
   state=>{state.client.id='other-client'},
   state=>{state.sessions[0].nativeIdentity='other-native'},
   state=>{state.revision=0},
  ]){
   const state=forkFrame();change(state);await f.observe(state);assert.equal(f.value().pending,true);
  }
  await f.update({operationId:id,phase:'ready'});assert.equal(f.value().pending,true,'Fork cannot borrow source current-mode receipt');
  await f.observe(forkFrame());assert.equal(f.value().pending,false);assert.deepEqual(f.appErrors,[]);
 }finally{await f.unmount()}
});
test('managed fork reconciles a distinct allocated workspace only with exact producer bindings',async()=>{
 const f=await fixture();let id;
 const sourceId='11111111-1111-4111-8111-111111111111',forkId='22222222-2222-4222-8222-222222222222';
 Object.assign(f.source,{locationKind:'managed',sessionId:sourceId,nativeIdentity:sourceId,workspace:`/synthetic-managed/chats/${sourceId}/files`});
 const forkFrame=()=>{
  const state=f.frame(null);
  state.sessions[0].runtimeSessionId=sourceId;
  state.sessions.push({id:forkId,workspace:`/synthetic-managed/chats/${forkId}/files`,workspaceId:null,
   location:{kind:'managed'},runtimeSessionId:forkId,nativeIdentity:forkId,
   editOrigin:{sessionId:sourceId,messageId:f.source.messageId},
   messages:[{id:'managed-input',role:'user',inputId:id,delivery:{status:'sending'}}]});
  return state;
 };
 try{
  await act(async()=>{await assert.rejects(f.value().run(commandId=>{id=commandId;throw Object.assign(Error('Lost managed fork ACK'),{unconfirmed:true})},{...f.source,mode:'fork'}))});
  for(const change of [
   state=>{state.sessions[1].editOrigin.messageId='other-message'},
   state=>{state.sessions[1].editOrigin.sessionId='other-source'},
   state=>{state.sessions[1].messages[0].inputId='other-command'},
   state=>{state.sessions[1].messages[0].displayOnly=true},
   state=>{state.sessions[1].workspace=''},
   state=>{state.sessions[1].workspace=f.source.workspace},
   state=>{state.sessions[1].location={kind:'workspace'}},
   state=>{state.sessions[1].workspaceId='project'},
   state=>{state.sessions[1].runtimeSessionId='other-native'},
   state=>{delete state.sessions[1].runtimeSessionId},
   state=>{state.sessions[1].nativeIdentity='other-native'},
   state=>{delete state.sessions[1].nativeIdentity},
   state=>{state.sessions[1].id='';state.sessions[1].runtimeSessionId='';state.sessions[1].nativeIdentity=''},
   state=>{delete state.sessions[1].id;delete state.sessions[1].runtimeSessionId;delete state.sessions[1].nativeIdentity},
   state=>{state.sessions[0].location={kind:'workspace'}},
   state=>{state.sessions[0].workspace='/different-source'},
   state=>{state.client.historyScope='different-history'},
  ]){
   const state=forkFrame();change(state);await f.observe(state);assert.equal(f.value().pending,true);
  }
  const valid=forkFrame();assert.notEqual(valid.sessions[0].workspace,valid.sessions[1].workspace);
  await f.observe(valid);assert.equal(f.value().pending,false);assert.deepEqual(f.appErrors,[]);
 }finally{await f.unmount()}
});
test('canonical terminal while row absent remains settled after another edit replaces the slot',async()=>{
 const f=await fixture();let id;
 try{
  await act(async()=>{await assert.rejects(f.value().run(commandId=>{id=commandId;throw Object.assign(Error('Lost A ACK'),{unconfirmed:true})}))});
  await f.unmount();await f.update({operationId:id,phase:'error',error:'Exact A refused'});
  assert.equal(f.appErrors.length,1);
  assert.match(f.appErrors[0].message,/Original synthetic chat/);assert.ok(f.appErrors[0].message.includes('Exact A refused'));
  assert.equal(f.appErrors[0].sessionId,f.source.sessionId);assert.equal(f.appErrors[0].messageId,f.source.messageId);assert.equal(f.appErrors[0].commandId,id);
  await f.update({operationId:'B-command',messageId:'B-message',phase:'working'});
  await f.remount();assert.equal(f.value().pending,false);
  await f.update({operationId:id,phase:'error',error:'Exact A refused'});
  assert.equal(f.appErrors.length,1,'Observed failure is delivered once, not replayed on remount or repeated projection');
 }finally{await f.unmount()}
});
for(const mode of ['current','fork'])test(`canonical ${mode} settlement before ACK catch cannot resurrect uncertainty`,async()=>{
 const f=await fixture();let first,reject,id;
 try{
  await act(async()=>{first=f.value().run(commandId=>{id=commandId;return new Promise((_,fail)=>reject=fail)},{...f.source,mode})});
  const state=f.frame({operationId:id,phase:'ready'});
  if(mode==='fork'){
   delete state.sessions[0].historyEdit;
   state.sessions.push({id:'new-fork',workspace:f.source.workspace,editOrigin:{sessionId:f.source.sessionId,messageId:f.source.messageId},messages:[{id:'new-input',role:'user',inputId:id}]});
  }
  await f.unmount();await f.observe(state);
  await act(async()=>{reject(Object.assign(Error('Late body loss'),{unconfirmed:true}));await first});
  await f.remount();assert.equal(f.value().pending,false);assert.deepEqual(f.appErrors,[],'Ready/fork settlement plus redundant transport loss stays silent');
 }finally{await f.unmount()}
});
test('off-window canonical error is delivered once and a late structured rejection remains a rejection',async()=>{
 const f=await fixture(),other=await fixture();let first,reject,id;
 const rejection=Object.assign(Error('Exact structured A failure'),{accepted:false,status:409,code:'edit_failed'});
 try{
  await act(async()=>{first=f.value().run(commandId=>{id=commandId;return new Promise((_,fail)=>reject=fail)})});
  await f.unmount();
  const terminal=f.frame({operationId:id,phase:'error',error:rejection.message});
  await f.observe(terminal);await f.observe(terminal);
  assert.equal(f.appErrors.length,1);assert.equal(f.appErrors[0].commandId,id);
  assert.equal(f.appErrors[0].messageId,f.source.messageId);assert.ok(f.appErrors[0].message.includes(f.source.sessionId));
  await f.update({operationId:'B-command',messageId:'B-message',phase:'error',error:'B owns a different result'});
  await act(async()=>{reject(rejection);await assert.rejects(first,error=>error===rejection)});
  await f.remount();
  assert.equal(f.value().pending,false);assert.equal(f.appErrors.length,1);
  assert.equal(other.value().pending,false);assert.deepEqual(other.errors,[]);assert.deepEqual(other.appErrors,[]);
  assert.equal(f.errors.includes(rejection.message),false,'A late callback does not attach a detached A failure to a new row');
 }finally{await f.unmount();await other.unmount()}
});
test('an exact ready settlement never converts a later known structured rejection into success',async()=>{
 const f=await fixture();let first,reject,id;
 const rejection=Object.assign(Error('Known structured rejection'),{accepted:false,status:409,code:'edit_failed'});
 try{
  await act(async()=>{first=f.value().run(commandId=>{id=commandId;return new Promise((_,fail)=>reject=fail)})});
  await f.update({operationId:id,phase:'ready'});
  await act(async()=>{reject(rejection);await assert.rejects(first,error=>error===rejection)});
  assert.equal(f.value().pending,false);assert.deepEqual(f.appErrors,[]);
 }finally{await f.unmount()}
});
