import test from 'node:test';
import assert from 'node:assert/strict';
import {retainedExecution} from '../src/conversation-execution.js';
import {composerPrimaryAction} from '../src/composer.js';
const retained=(status='paused')=>({id:'chat',status,interruptionRevision:3,
 executionSuspension:{state:status,epoch:'original-epoch',generationId:'generation',interruptionRevision:3},
 execution:{currentTurnId:'input',turns:[{id:'input',phase:'paused',generationId:'generation',runtimeOwnerId:'owner'}]}});

test('Cancel remains available for exact retained work without requiring live pause capability',()=>{
 for(const state of ['pausing','paused','resuming']){
  const session=retained(state),before=structuredClone(session);
  assert.equal(retainedExecution(session),true);
  assert.equal(retainedExecution({...session,executionSuspensionSupported:false}),true);
  const primary=composerPrimaryAction({responseActive:retainedExecution(session)});
  assert.equal(primary.action,'conversation.stop');assert.equal(primary.label,'Cancel response');assert.equal(primary.disabled,false);
  assert.deepEqual(session,before);
 }
});

test('old, completed or mismatched suspension records do not keep a response active',()=>{
 for(const patch of [{id:''},{externalAgent:{id:'external'}},{status:'idle'},{status:'working'},
  {status:'stopped'},{interruptionRevision:4},{interruptionRevision:-1},{executionSuspension:null},
  {execution:{currentTurnId:'other',turns:retained().execution.turns}}])
  assert.equal(retainedExecution({...retained(),...patch}),false,JSON.stringify(patch));
 for(const patch of [{epoch:''},{generationId:'other'},{interruptionRevision:4},{state:'working'}])
  assert.equal(retainedExecution({...retained(),executionSuspension:{...retained().executionSuspension,...patch}}),false,JSON.stringify(patch));
 for(const patch of [{endedAt:1},{generationId:''},{phase:'completed'}]){
  const session=retained();Object.assign(session.execution.turns[0],patch);
  assert.equal(retainedExecution(session),false,JSON.stringify(patch));
 }
});

test('Cancel remains available for paused native execution inside a mixed room even while an external peer is working',()=>{
 const mixed={
  ...retained('paused'),
  status:'working',
  participants:[
   {id:'local',kind:'native-amplifier',label:'Amplifier',executionSessionId:'exec-1',status:'paused'},
   {id:'soren',kind:'external-acp',label:'Soren',status:'working'},
  ],
  externalAgent:{
   label:'Amplifier, Soren',
   participation:'shared',
   capabilities:{text:true,stop:true,nativeControls:true},
   participants:[{id:'soren',label:'Soren',status:'working'}],
  },
 };
 assert.equal(retainedExecution(mixed),true);
 // Pure external shared rooms still return false.
 const pureExternal={
  ...retained('paused'),
  participants:[{id:'soren',kind:'external-acp',label:'Soren',status:'paused'}],
  externalAgent:{label:'Soren',participation:'shared',participants:[{id:'soren',label:'Soren',status:'paused'}]},
 };
 assert.equal(retainedExecution(pureExternal),false);
});
