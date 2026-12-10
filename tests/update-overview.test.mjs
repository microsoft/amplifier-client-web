import test from 'node:test';
import assert from 'node:assert/strict';
import {updateOverview} from '../src/update-overview.js';

const status=(kind,title,action=null)=>({status:kind,title,detail:`${title} details`,actionRequired:['protected','action-required','unverified'].includes(kind),action});
const confirmed={attemptId:'a'.repeat(32),phase:'restart-ack',version:'0.142.16',revision:'b'.repeat(40),verifiedAt:10};
const app={id:'application',kind:'app',status:'current',current:confirmed.version,runningRevision:confirmed.revision};

test('one host outcome owns the headline during every update phase and retained history',()=>{
 for(const [kind,tone] of [['current','ready'],['working','working'],['waiting','working'],['retrying','working'],['available','available'],['protected','error'],['action-required','error'],['unverified','error'],['unchecked','neutral']]){
  for(const patch of [{},{phase:'staging'},{pendingApp:{}},{pendingReplacement:{}},{pendingRestart:{requestStatus:'uncertain'}},{sequence:{stage:'complete'}},{applicationResult:confirmed}]){
   const currentStatus=status(kind,'The current host outcome'),updates={application:app,...patch,currentStatus,
    diagnostics:{lastFailure:{attemptId:'old',status:'failed'}}};
   const before=structuredClone(updates),result=updateOverview(updates,{},[{id:'updates:failure:old',actionRequired:true}]);
   assert.equal(result.title,currentStatus.title);assert.equal(result.detail,currentStatus.detail);
   assert.equal(result.tone,tone);assert.equal(result.failed,currentStatus.actionRequired);
   assert.equal(result.attention.length,0);assert.deepEqual(updates,before);
  }
 }
});

test('absence of current health never invents completion or resurrects an old failure',()=>{
 for(const patch of [{application:app,sequence:{stage:'complete'}},{applicationResult:confirmed},{diagnostics:{lastFailure:{status:'failed'}}}]){
  const result=updateOverview(patch);
  assert.equal(result.tone,'neutral');assert.equal(result.title,'Check for updates');
 }
});

test('the accepted journey remains busy through installation and restart and settles once',()=>{
 const frames=[
  [{phase:'staging'},status('working','Preparing update'),true],
  [{phase:'app-staged',pendingApp:{},activation:'starting'},status('working','Preparing to restart'),true],
  [{phase:'activating',pendingApp:{},pendingReplacement:{attemptId:'new'},activation:'installing'},status('working','Installing update'),true],
  [{phase:'installed',pendingRestart:{requestStatus:'uncertain'}},status('waiting','Restarting Amplifier'),true],
  [{phase:'installed',applicationResult:confirmed,sequence:{nextStage:'included'}},status('working','Finishing your update'),true],
  [{phase:'installed',applicationResult:confirmed,sequence:{stage:'complete'}},status('current','You’re up to date'),false],
 ];
 for(const [patch,currentStatus,busy] of frames){
  const result=updateOverview({application:app,...patch,currentStatus});
  assert.equal(result.title,currentStatus.title);assert.equal(result.busy,busy);
  assert.equal(result.failed,false);assert.equal(result.processing,busy);
  if(patch.activation)assert.notEqual(result.application.state,'failed');
 }
});

test('a current refusal stays actionable while its installation boundary remains held',()=>{
 const currentStatus=status('unverified','Installation needs verification','diagnostics');
 const result=updateOverview({pendingReplacement:{attemptId:'lost'},phase:'interrupted',currentStatus});
 assert.equal(result.failed,true);assert.equal(result.blocked,true);assert.equal(result.busy,true);
 assert.equal(result.processing,false);assert.equal(result.waiting,false);
 assert.equal(result.current.action,'diagnostics');assert.equal(result.application.state,'failed');
});

test('verified application receipts remain details and never select the current outcome',()=>{
 const currentStatus=status('action-required','Components need attention','sources');
 const baseline={application:app,applicationResult:confirmed,currentStatus};
 assert.equal(updateOverview(baseline).applicationResult,confirmed);
 for(const patch of [
  {applicationResult:null},{applicationResult:{...confirmed,revision:'c'.repeat(40)}},
  {applicationResult:{...confirmed,version:'old'}},{applicationResult:{...confirmed,verifiedAt:0}},
  {applicationResult:{...confirmed,phase:'replacement-probe'}},
  {application:{...app,runningRevision:null}},{pendingApp:{}},{pendingRestart:{}},{pendingReplacement:{}},
 ]){
  const result=updateOverview({...baseline,...patch});
  assert.equal(result.applicationResult,null);assert.equal(result.title,currentStatus.title);
 }
});

test('only current offers and the host retry action make an installation available',()=>{
 const retained={phase:'checked',available:0,items:[{id:'retained',status:'check_failed',sourceUpdate:'failed'}]};
 for(const action of [null,undefined,'diagnostics','sources','check','retry']){
  const result=updateOverview({...retained,currentStatus:{...status('action-required','Retry needs checking'),action}});
  assert.equal(result.installable,false);
 }
 const result=updateOverview({...retained,currentStatus:status('action-required','Retry installation','install')});
 assert.equal(result.installable,true);assert.equal(result.blocked,false);assert.equal(result.busy,false);
 assert.equal(result.current.action,'install');assert.equal(retained.available,0);
 for(const offer of [{application:{status:'update'}},{items:[{id:'source',status:'update'}]}])
  assert.equal(updateOverview(offer).installable,true);
});

test('a retry offer cannot bypass an existing preparation, pending effect or required source guard',()=>{
 const base={currentStatus:status('action-required','Retry installation','install')};
 for(const patch of [{phase:'checking'},{phase:'staging'},{phase:'validating'},{phase:'activating'},
  {pendingApp:{}},{pendingRelease:'candidate'},{pendingSmartTools:[{previous:'tool'}]},
  {pendingReplacement:{}},{pendingRestart:{requestStatus:'uncertain'}}]){
  const result=updateOverview({...base,...patch});
  assert.equal(result.installable,true);assert.equal(result.busy,true);
 }
 const source={sequence:{stage:'included',included:{issues:1,available:1}},items:[{id:'source',status:'update'}]};
 assert.equal(updateOverview(source).blocked,true);
 assert.equal(updateOverview({...source,includedCanProceed:true}).blocked,false);
 assert.equal(updateOverview({application:{status:'update',canInstall:false}}).blocked,true);
});

test('an ended failed preparation can be retried without replaying pending replacement',()=>{
 for(const pending of [{pendingApp:{}},{pendingRelease:'candidate',plan:{activation:'per-worker'}},{pendingSmartTools:[{id:'tool'}]}]){
  assert.equal(updateOverview({...pending,phase:'staged'}).busy,true);
  assert.equal(updateOverview({...pending,phase:'error',error:'Failed',currentStatus:status('action-required','Update could not finish','install')}).busy,false);
 }
 assert.equal(updateOverview({phase:'error',error:'Failed',pendingReplacement:{}}).busy,true);
});

test('independent component work remains available during an application check refusal',()=>{
 const application={...app,status:'check_failed',detail:'Application check unavailable.'};
 const result=updateOverview({application,items:[{id:'component',status:'update'}],currentStatus:status('available','Updates available','install')});
 assert.equal(result.installable,true);assert.equal(result.blocked,false);assert.equal(result.busy,false);
 assert.equal(result.failed,false);assert.equal(result.application.state,'failed');
 assert.equal(result.application.detail,application.detail);
});

test('runner-only and failed optional tools do not block independent work',()=>{
 const runner={runnerSource:{runnerKind:'managed-dtu-core'},runnerWaiting:'unknown'};
 const failed={previous:'old-tool',failure:{reason:'failed'}};
 for(const pendingSmartTools of [[runner],[failed]]){
  for(const offer of [{application:{status:'update'}},{items:[{id:'source',status:'update'}]}]){
   const result=updateOverview({phase:'available',pendingSmartTools,...offer,currentStatus:status('available','Updates available','install')});
   assert.equal(result.busy,false);assert.equal(result.waiting,false);assert.equal(result.installable,true);
  }
  const hot=updateOverview({phase:'staged',pendingSmartTools,pendingRelease:'candidate',plan:{activation:'per-worker'},currentStatus:status('working','Finishing your update')});
  assert.equal(hot.waiting,false);assert.equal(hot.processing,true);
 }
 const mixed=updateOverview({phase:'staged',pendingSmartTools:[failed,{previous:'active-tool'}]});
 assert.equal(mixed.toolResultsIndependent,false);assert.equal(mixed.waiting,true);
});

test('new preparation progress is tied to its exact batch and keeps completed history separate',()=>{
 const diagnostics={attemptId:'new',batch:{attemptId:'new',kind:'ecosystem',components:['approval']},completedBatches:[{attemptId:'old'}]};
 const currentStatus=status('working','Preparing components');
 const result=updateOverview({phase:'validating',diagnostics,currentStatus,probeProgress:{attemptId:'new',completed:24,total:37}});
 assert.equal(result.title,currentStatus.title);assert.equal(result.currentProgress.completed,24);
 assert.equal(result.currentBatch.components[0],'approval');assert.equal(result.completedBatches[0].attemptId,'old');
 for(const probeProgress of [{attemptId:'old',completed:37,total:37},{attemptId:'new',completed:38,total:37},{attemptId:'new',completed:-1,total:37}])
  assert.equal(updateOverview({phase:'validating',diagnostics,probeProgress}).currentProgress,null);
 assert.equal(updateOverview({phase:'staged',diagnostics,probeProgress:{attemptId:'new',completed:37,total:37}}).currentProgress,null);
});

test('interrupted preparation ignores stale continuation intent',()=>{
 for(const phase of ['checked','interrupted'])for(const action of ['check','install','diagnostics']){
  const currentStatus=status('action-required','Preparation needs attention',action);
  const result=updateOverview({phase,initialPreparation:true,sequence:{stage:'included',nextStage:'other',install:true},currentStatus});
  assert.equal(result.busy,false);assert.equal(result.processing,false);assert.equal(result.failed,true);
  assert.equal(result.installable,action==='install');
 }
});

test('current ownership attention keeps the queued work disclosure available',()=>{
 const currentStatus={status:'action-required',title:'Update needs attention',detail:'Current runtime ownership cannot be checked.',actionRequired:true,action:'diagnostics'};
 const result=updateOverview({phase:'app-staged',pendingApp:{revision:'candidate'},currentStatus});
 assert.equal(result.title,currentStatus.title);
 assert.equal(result.failed,true);
 assert.equal(result.waiting,true);
 assert.equal(result.processing,false);
 assert.equal(result.busy,true);
});
