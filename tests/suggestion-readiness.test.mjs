import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSuggestionController,suggestionEligible,suggestionDispositionText} from '../src/transcript-suggestion.js';

function fixture(){
 const state={client:{hostInstanceId:'host',historyScope:'principal'},selectedSessionId:'s',view:{},
  sessions:[{id:'s',status:'idle',historyLoaded:false,messages:[{id:'a',role:'assistant',text:'Done.'}]}]};
 let sequence=0,clock=100;
 const controller=createSuggestionController({readState:()=>state,requestId:()=>String(++sequence),now:()=>clock});
 const observe=()=>controller.observe(state,'unchanged-explicit-model',suggestionEligible(state));
 const reply=(args,patch={})=>controller.receive(args,{...args,configRevision:'unchanged-explicit-model',
  status:'deferred',reason:'transcript_unavailable',dispatchState:'not_started',...patch});
 observe();return {state,controller,observe,reply,advance:ms=>{clock+=ms}};
}

test('successive positive holds recover on distinct relevant events without polling or changing choice',()=>{
 const {state,controller,observe,reply}=fixture(),args=controller.nextRequest();
 assert.equal(reply(args),true);
 for(let i=0;i<10;i++){observe();assert.equal(controller.nextRequest(),null);assert.equal(controller.resumeRequest(),null)}
 state.revision=900;state.sessions[0].recentActivityAt=999;observe();
 assert.equal(controller.nextRequest(),null,'Unrelated state cannot authorize a retry');
 state.sessions[0].historyLoaded=true;observe();
 const retry=controller.nextRequest();assert.ok(retry);assert.notEqual(retry.requestId,args.requestId);
 assert.equal(reply(retry,{reason:'conversation_busy'}),true);
 state.updates={phase:'checking'};observe();state.updates.phase='installed';observe();
 assert.equal(controller.nextRequest(),null,'Unrelated update checks do not clear a conversation hold');
 state.sessions[0].status='working';observe();state.sessions[0].status='idle';observe();
 const final=controller.nextRequest();assert.ok(final);assert.equal(reply(final,{status:'empty',reason:null,dispatchState:'claimed'}),true);
 assert.equal(controller.nextRequest(),null);
});

test('each fresh deferral can recover from another genuine busy/idle cycle without a lifetime barrier',()=>{
 const {state,controller,observe,reply}=fixture();reply(controller.nextRequest(),{reason:'conversation_busy'});
 for(let i=0;i<3;i++){
  observe();assert.equal(controller.nextRequest(),null,'No state change since this receipt');
  state.sessions[0].status='working';observe();state.sessions[0].status='idle';observe();
  const retry=controller.nextRequest();assert.ok(retry);
  if(i<2)reply(retry,{reason:'conversation_busy'});
  else reply(retry,{status:'empty',reason:null,dispatchState:'claimed'});
 }
 observe();assert.equal(controller.nextRequest(),null);
 assert.equal(suggestionDispositionText({status:'deferred',reason:'conversation_busy'}),'Suggestions are waiting for this conversation to finish.');
});

test('positive no-dispatch proof survives a long wait, while status expiry grants nothing',()=>{
 const {state,controller,observe,reply,advance}=fixture();reply(controller.nextRequest());advance(180000);
 state.sessions[0].historyLoaded=true;observe();assert.ok(controller.nextRequest());
 const unknown=fixture();unknown.reply(unknown.controller.nextRequest(),{status:'expired',dispatchState:null,reason:null});
 unknown.advance(180000);unknown.state.sessions[0].historyLoaded=true;unknown.observe();assert.equal(unknown.controller.nextRequest(),null);
});

test('update deferral waits for the real admission hold to clear, not ordinary update check progress',()=>{
 const {state,controller,observe,reply}=fixture();reply(controller.nextRequest(),{reason:'conversation_unavailable'});
 state.updates={phase:'checking'};observe();state.updates.phase='installed';observe();assert.equal(controller.nextRequest(),null);
 state.updates.drain={phase:'draining'};observe();assert.equal(controller.nextRequest(),null);
 state.updates.drain.phase='releasing';observe();assert.equal(controller.nextRequest(),null);
 state.updates.drain.phase='released';observe();assert.ok(controller.nextRequest());
});

test('busy then idle is an actual readiness transition; a draft or focus change is not',()=>{
 const {state,controller,observe,reply}=fixture();reply(controller.nextRequest(),{reason:'conversation_busy'});
 state.view.draft='typing';observe();state.view.draft='';observe();assert.equal(controller.nextRequest(),null);
 state.sessions[0].status='working';observe();assert.equal(controller.nextRequest(),null);
 state.sessions[0].status='idle';observe();assert.ok(controller.nextRequest());
});

test('late or unproven deferral cannot clear a spent attempt',()=>{
 for(const patch of [{dispatchState:undefined},{dispatchState:'claimed'},{configRevision:'different'},{reason:'arbitrary private error'}]){
  const {state,controller,observe,reply}=fixture(),args=controller.nextRequest();
  assert.equal(reply(args,patch),false);controller.unavailable(args);
  state.sessions[0].historyLoaded=true;observe();assert.equal(controller.nextRequest(),null);
 }
 const {state,controller,observe,reply}=fixture(),old=controller.nextRequest();
 state.sessions[0].messages[0].text='Changed visible source';observe();
 assert.equal(reply(old),false);state.sessions[0].historyLoaded=true;observe();assert.equal(controller.nextRequest(),null);
});

test('provider failures, legacy unsupported, timeouts and unknown outcomes never gain readiness retries',()=>{
 for(const status of ['failed','unsupported','timeout','cancelled','duplicate_source']){
  const {state,controller,observe,reply}=fixture();
  assert.equal(reply(controller.nextRequest(),{status,reason:null,dispatchState:'claimed'}),true);
  state.sessions[0].historyLoaded=true;observe();assert.equal(controller.nextRequest(),null,status);
 }
 const {state,controller,observe}=fixture();controller.unavailable(controller.nextRequest());
 state.sessions[0].historyLoaded=true;observe();assert.equal(controller.nextRequest(),null);
});

test('explicit Stop destroys deferred retry authority',()=>{
 const {state,controller,observe,reply}=fixture();reply(controller.nextRequest());
 state.sessions[0].status='stopped';observe();state.sessions[0].historyLoaded=true;observe();
 state.sessions[0].status='idle';observe();assert.equal(controller.nextRequest(),null);
 assert.equal(controller.resumeRequest(),null);
});

// What the hook does with an answer: the current request accepts it, or the
// same request id is reconciled by a status read once the composer is eligible.
function settle(f,args,patch){
 if(f.reply(args,patch))return true;
 f.controller.unavailable(args);
 const resumed=f.controller.resumeRequest();
 if(!resumed)return false;
 assert.deepEqual(resumed,{sessionId:args.sessionId,requestId:args.requestId},'Reconciliation reads the original request');
 return f.reply(resumed,patch);
}
const busy={reason:'conversation_busy'};
function cycle(f){f.state.sessions[0].status='working';f.observe();f.state.sessions[0].status='idle';f.observe()}

test('a busy/idle cycle seen before the deferred receipt is accepted recovers once, in either answer order',()=>{
 for(const order of ['answer during working','answer after idle','late first answer after reconciliation']){
  const f=fixture(),{state,controller,observe,reply}=f,args=controller.nextRequest();
  state.sessions[0].status='working';observe();
  if(order==='answer during working'){assert.equal(reply(args,busy),false,'A busy conversation accepts no receipt');controller.unavailable(args)}
  state.sessions[0].status='idle';observe();
  assert.equal(controller.nextRequest(),null,order+': the unanswered request is not replaced');
  const resumed=controller.resumeRequest();
  assert.deepEqual(resumed,{sessionId:args.sessionId,requestId:args.requestId},order);
  if(order==='late first answer after reconciliation')assert.equal(reply(args,busy),false,'The first answer no longer belongs to a current request');
  assert.equal(reply(resumed,busy),true,order);
  observe();
  const retry=controller.nextRequest();assert.ok(retry,order+': the cycle already seen releases this receipt');
  assert.notEqual(retry.requestId,args.requestId);
  // One receipt, one new request: the next fresh receipt waits for its own cycle.
  assert.equal(reply(retry,busy),true);
  for(let i=0;i<5;i++){observe();assert.equal(controller.nextRequest(),null,order);assert.equal(controller.resumeRequest(),null,order)}
  cycle(f);
  const third=controller.nextRequest();assert.ok(third,order);
  assert.equal(reply(third,{status:'empty',reason:null,dispatchState:'claimed'}),true);
  cycle(f);assert.equal(controller.nextRequest(),null,order+': an answered attempt stays spent');
 }
});

test('the retry after an earlier cycle still waits until the conversation is eligible',()=>{
 const f=fixture(),{state,controller,observe,reply}=f,args=controller.nextRequest();
 cycle(f);
 assert.equal(settle(f,args,busy),true);
 state.sessions[0].status='working';observe();
 assert.equal(controller.nextRequest(),null,'Busy again: nothing is requested');
 state.sessions[0].status='idle';observe();
 assert.ok(controller.nextRequest());
});

test('without a transition of its own reason a reconciled deferral keeps waiting',()=>{
 // Suspended by something that is not readiness, then ordinary renders and unrelated state.
 {const f=fixture(),{state,controller,observe}=f,args=controller.nextRequest();
  controller.suspend();observe();
  state.revision=900;state.sessions[0].recentActivityAt=999;observe();
  state.view.draft='typing';observe();state.view.draft='';observe();
  assert.equal(settle(f,args,busy),true);
  for(let i=0;i<5;i++){observe();assert.equal(controller.nextRequest(),null,'No transition, no request')}
  cycle(f);assert.ok(controller.nextRequest(),'A real cycle after the receipt still recovers');}
 // A transition of another reason does not release this one.
 {const f=fixture(),{state,controller,observe}=f,args=controller.nextRequest();
  state.sessions[0].historyLoaded=true;observe();
  assert.equal(settle(f,args,busy),true);
  observe();assert.equal(controller.nextRequest(),null,'History readiness does not release a busy hold');}
 {const f=fixture(),{controller,observe}=f,args=controller.nextRequest();
  cycle(f);
  assert.equal(settle(f,args,{reason:'conversation_unavailable'}),true);
  observe();assert.equal(controller.nextRequest(),null,'A busy cycle does not release an update hold');}
 {const f=fixture(),{controller,observe}=f,args=controller.nextRequest();
  cycle(f);
  assert.equal(settle(f,args,{reason:'transcript_unavailable'}),true);
  observe();assert.equal(controller.nextRequest(),null,'A busy cycle does not release a transcript hold');}
});

test('a cycle in another conversation does not release this conversation\'s deferral',()=>{
 const f=fixture(),{state,controller,observe}=f;
 state.sessions.push({id:'t',status:'idle',historyLoaded:false,messages:[{id:'b',role:'assistant',text:'Other.'}]});
 observe();const args=controller.nextRequest();assert.equal(args.sessionId,'s');
 state.selectedSessionId='t';observe();
 state.sessions[1].status='working';observe();state.sessions[1].status='idle';observe();
 state.selectedSessionId='s';observe();
 assert.equal(settle(f,args,busy),true);
 observe();assert.equal(controller.nextRequest(),null);
 cycle(f);assert.ok(controller.nextRequest(),'Its own cycle does');
});

test('a cycle seen for one request never passes to another attempt',()=>{
 const f=fixture(),{state,controller,reply}=f,args=controller.nextRequest();
 cycle(f);
 // Another explicit configuration is another attempt; the earlier one is not reconciled under it.
 const reconfigure=()=>controller.observe(state,'another-explicit-model',suggestionEligible(state));
 reconfigure();
 assert.equal(reply(args,busy),false);assert.equal(controller.resumeRequest(),null);
 const next=controller.nextRequest();assert.ok(next);assert.notEqual(next.requestId,args.requestId);
 assert.equal(controller.receive(next,{...next,configRevision:'another-explicit-model',status:'deferred',reason:'conversation_busy',dispatchState:'not_started'}),true);
 for(let i=0;i<3;i++){reconfigure();assert.equal(controller.nextRequest(),null,'The new attempt waits for its own cycle')}
});

test('Stop and unproven or terminal outcomes stay final after a cycle was seen',()=>{
 {const f=fixture(),{state,controller,observe}=f;controller.nextRequest();
  state.sessions[0].status='working';observe();state.sessions[0].status='stopped';observe();state.sessions[0].status='idle';observe();
  assert.equal(controller.resumeRequest(),null);assert.equal(controller.nextRequest(),null,'Stop');}
 for(const patch of [{dispatchState:undefined},{dispatchState:'claimed'},{configRevision:'different'},{reason:'arbitrary private error'}]){
  const f=fixture(),{controller,observe}=f,args=controller.nextRequest();
  cycle(f);
  assert.equal(settle(f,args,{...busy,...patch}),false,JSON.stringify(patch));
  observe();cycle(f);assert.equal(controller.nextRequest(),null,JSON.stringify(patch));
 }
 for(const status of ['failed','unsupported','timeout','cancelled','duplicate_source','empty']){
  const f=fixture(),{controller,observe}=f,args=controller.nextRequest();
  cycle(f);
  assert.equal(settle(f,args,{status,reason:null,dispatchState:'claimed'}),true,status);
  observe();cycle(f);assert.equal(controller.nextRequest(),null,status);
 }
 // An uncertain attempt that is never answered gains nothing from a cycle.
 {const f=fixture(),{controller,observe}=f,args=controller.nextRequest();
  controller.unavailable(args);cycle(f);observe();assert.equal(controller.nextRequest(),null,'uncertain');}
});
