import test from 'node:test';
import assert from 'node:assert/strict';
import {taskInputState} from '../src/mcp-task-input.js';
const input=(id,status,revision=1,mode='form')=>({id,status,revision,mode});
const op=(inputs,revision=10,extra={})=>({id:'operation',revision,task:{taskId:'task',updateRequested:true,outcomeUnknown:false},pendingInputs:inputs,continuation:{status:'ready'},...extra});
const attempt={action:'smartTools.taskUpdate',operationId:'operation',taskId:'task',revision:10,batch:[{id:'a',revision:2,mode:'form'}]};
test('partial task readiness uses only unsent answered controls, not updateRequested or all outstanding IDs',()=>{
 assert.deepEqual(taskInputState(op([input('a','accepted',2),input('b','pending')])).batch,[{id:'a',revision:2,mode:'form'}]);
 const state=taskInputState(op([input('a','submitted',3),input('b','accepted',2)],12),attempt);
 assert.equal(state.ready,true);assert.equal(state.overlapping,false);assert.equal(state.submitted,true);
});
test('an ACK or changed operation revision cannot replay A, including a superset A+B',()=>{
 for(const inputs of [[input('a','accepted',2)],[input('a','accepted',2),input('b','accepted',2)],[input('a','accepted',4)]]){
  assert.equal(taskInputState(op(inputs,50),attempt).overlapping,true);
 }
});
test('submitted-only and empty batches cannot continue even if an old ready flag remains',()=>{
 for(const inputs of [[],[input('a','submitted',3)],[input('b','pending')],[input('a','expired')]]){
  assert.equal(taskInputState(op(inputs,12),attempt).ready,false);
 }
});
test('unknown A needs retained exact successful-ACK evidence, not submission fence or later GET alone',()=>{
 const unknown={...attempt,unknown:true};
 for(const value of [
  op([input('b','accepted',2)],15),
  op([input('a','submitted',2),input('b','accepted',2)],15),
  op([input('a','submitted',3),input('b','accepted',2)],10),
  op([input('a','submitted',3),input('b','accepted',2)],15,{task:{taskId:'task',outcomeUnknown:true}}),
  op([input('a','submitted',3),input('b','accepted',2)],15),
 ])assert.equal(taskInputState(value,unknown).unresolved,true);
 assert.equal(taskInputState(op([input('b','accepted',2)],15,{task:{taskId:'task',outcomeUnknown:false,submittedInputIds:['a']}}),unknown).unresolved,false);
});
test('successful ACK witness survives removal of A and excludes replay even if an older A control remains',()=>{
 const task={taskId:'task',outcomeUnknown:false,submittedInputIds:['a']};
 for(const inputs of [[input('b','accepted',2)],[input('a','accepted',2),input('b','accepted',2)]]){
  const value=taskInputState(op(inputs,15,{task}),attempt);
  assert.equal(value.acknowledged,true);assert.equal(value.waiting,false);
  assert.deepEqual(value.batch,[{id:'b',revision:2,mode:'form'}]);
 }
});
test('URL and negative decisions are sendable once; submitted and expired controls never re-enter',()=>{
 const value=op([input('a','declined'),input('b','cancelled'),input('c','opened',2,'url'),input('d','completed',3,'url'),input('e','submitted'),input('f','completed')]);
 assert.deepEqual(taskInputState(value).batch.map(item=>item.id),['a','b','c','d']);
});
test('foreign task/server/session or regressed operation metadata cannot settle a captured batch',()=>{
 const pending={...attempt,serverId:'server',sessionId:'chat',unknown:true};
 const current=op([input('b','accepted',2)],11,{serverId:'server',sessionId:'chat',task:{taskId:'task',outcomeUnknown:false,submittedInputIds:['a']}});
 assert.equal(taskInputState(current,pending).unresolved,false);
 for(const change of [{id:'foreign'},{revision:9},{serverId:'other'},{sessionId:'other'},{task:{...current.task,taskId:'other'}}]){
  assert.equal(taskInputState({...current,...change},pending).unresolved,true);
 }
});