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
