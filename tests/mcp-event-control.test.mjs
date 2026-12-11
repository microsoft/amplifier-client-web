import test from 'node:test';
import assert from 'node:assert/strict';
import {eventControlOperation,eventControlRejected} from '../src/mcp-event-control.js';
const row={id:'stream',serverId:'server',sessionId:'chat',revision:4};
const pending={operationId:'operation',action:'smartTools.eventsCancel',subscriptionId:row.id,serverId:row.serverId,sessionId:row.sessionId,expectedRevision:4};
const rejected={id:pending.operationId,action:pending.action,target:{subscriptionId:row.id,expectedRevision:4},status:'failed',requestState:'not_sent',failureReason:'observation_changed'};

test('exact event control operation joins independently of observation progress',()=>{
 for(const operations of [[rejected],{operation:rejected}]){
  assert.equal(eventControlOperation(pending,{...row,heartbeatAt:999,events:[{eventId:'new'}]},operations),rejected);
  assert.equal(eventControlRejected(eventControlOperation(pending,row,operations)),true);
 }
});
test('other operation, action, stream, control revision or caller cannot settle this receipt',()=>{
 for(const changed of [
  {...rejected,id:'other'}, {...rejected,action:'smartTools.eventsReconnect'},
  {...rejected,target:{subscriptionId:'other',expectedRevision:4}},
  {...rejected,target:{subscriptionId:row.id,expectedRevision:5}},
  {...rejected,target:{subscriptionId:row.id,expectedRevision:'4'}},
  {...rejected,target:undefined},
 ])assert.equal(eventControlOperation(pending,row,[changed]),null);
 for(const changed of [{...row,id:'other'},{...row,serverId:'other'},{...row,sessionId:'other'}]){
  assert.equal(eventControlOperation(pending,changed,[rejected]),null);
 }
 assert.equal(eventControlOperation({...pending,operationId:undefined},row,[rejected]),null);
 assert.equal(eventControlOperation({...pending,expectedRevision:undefined},row,[rejected]),null);
});
test('only typed failed not-sent observation rejection proves no effect',()=>{
 for(const changed of [
  undefined, {...rejected,status:'running'}, {...rejected,status:'interrupted'},
  {...rejected,status:'completed'}, {...rejected,requestState:undefined},
  {...rejected,requestState:'unknown'}, {...rejected,failureReason:undefined},
  {...rejected,failureReason:'connection_unavailable'}, {...rejected,status:'failed',requestState:undefined,error:'This observation changed. Read its current revision.'},
 ])assert.equal(!!eventControlRejected(changed),false);
 assert.equal(eventControlRejected(rejected),true);
});