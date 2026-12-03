const suggestionActions = [
 'providers.suggestionModels', 'providers.configureSuggestions', 'settings.update',
 'session.suggestion.request', 'session.suggestion.status', 'session.suggestion.cancel', 'session.suggestion.restore',
];
export function supportsTranscriptSuggestions(catalog){
 const names=new Set(catalog.map(row=>row.name));
 return suggestionActions.every(name=>names.has(name));
}

import {ownershipState} from './ownership.js';
import {deliveryScope} from './pending-delivery-checks.js';
// Suggestions are private assistance, not draft content or execution commands.
export function suggestionText(value){
 if(typeof value!=='string'||Array.from(value).length>240||/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(value))return null;
 return value.trim()||null;
}
export const suggestionEditorEmpty=doc=>doc?.childCount===1&&doc.firstChild.type.name==='paragraph'&&doc.firstChild.content.size===0;
export function suggestionDraftEmpty(view={}){
 if(view.draft)return false;
 const document=view.draftDocument;
 if(document==null)return true;
 if(document.version!==1||!Array.isArray(document.segments))return false;
 const part=document.segments[0],content=part?.content;
 return document.segments.length===0||document.segments.length===1&&part?.type==='text'&&part.text===''&&content?.type==='paragraph'&&(content.content==null||Array.isArray(content.content)&&content.content.length===0);
}
export function suggestionScope(state){
 const {hostInstanceId,historyScope}=state?.client||{};
 return typeof hostInstanceId==='string'&&hostInstanceId&&typeof historyScope==='string'&&historyScope?JSON.stringify([hostInstanceId,historyScope]):null;
}
export const plainSuggestionTab=event=>event.key==='Tab'&&!event.shiftKey&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!event.isComposing&&event.keyCode!==229;
export const suggestionOutboxPending=(entries,scope,sessionId)=>entries.some(row=>!row.closed&&row.scope===scope&&row.sessionId===(sessionId??null));

// Shared state can clear a modal before the private dirty-settings guard moves
// to Canvas (or approves closing). Neither surface relinquishes suggestion
// eligibility until both the requested state and the guarded route have left.
// Use the same projection for render and latest-state transport checks.
export function suggestionSettingsState(state,guardedRoute){
 const view=state?.view||{},canvas=state?.canvas;
 return {...state,view:{...view,panel:view.panel||(guardedRoute==='settings-canvas'?null:guardedRoute),
  // The raw intent flag can outlive tabClose; only current Canvas identity or
  // the private guarded route proves that the Settings surface still owns UI.
  settingsCanvas:!!(guardedRoute==='settings-canvas'||canvas?.kind==='settings'&&canvas.open&&!view.canvasDraft?.library)}};
}

export function suggestionEligible(state,{ignoreDeparture=false,ignoreDraft=false}={}){
 const session=state?.sessions?.find(row=>row.id===state.selectedSessionId),view=state?.view||{};
 const document=view.draftDocument,draftSafe=document==null||suggestionDraftEmpty({...view,draft:''});
 return !!session&&!session.archived&&!Object.hasOwn(state.conversationOrganization?.archived||{},session.id)&&(ignoreDeparture||(!view.workSurface||view.workSurface==='chat')&&!state.navigationPending&&!state.draftNavigationPending)&&!view.panel&&!view.settingsCanvas&&!view.messageEdit&&!view.messageReply&&(ignoreDraft?draftSafe:suggestionDraftEmpty(view))&&
  !(session.draftAttachments||state.draftAttachments)?.length&&!session.historyLoading&&!session.historyReadOnlyReason&&session.workspaceAvailable!==false&&!ownershipState(session).blocked&&
  !['starting','working','running','busy','stopping','stopped','error','failed'].includes(session.status)&&!(session.workers||[]).some(row=>['queued','starting','working','running','stopping'].includes(row.status));
}
// Only a committed, visible assistant tail can witness a request. Do not use
// streaming text, local outbox rows, native context, or agent/runtime snapshots.
function messageDetailIdentity(session,row){
 const detail=row?.textDetail;
 return typeof row?.id==='string'&&!!row.id&&detail?.sessionId===session.id&&detail.part==='messages'&&detail.id===row.id&&detail.field==='text'&&
  typeof detail.digest==='string'&&/^[a-f0-9]{64}$/.test(detail.digest)&&Number.isSafeInteger(detail.length)&&detail.length>0?[detail.digest,detail.length]:null;
}
function visibleTranscriptWitness(session){
 const messages=session.messages||[],rows=[];
 const encoder=new TextEncoder(),decoder=new TextDecoder();
 let remaining=24*1024;
 for(let index=messages.length-1;index>=Math.max(0,messages.length-100)&&remaining>0;index--){
  const row=messages[index],text=typeof row.text==='string'?row.text:'',bytes=encoder.encode(text.slice(0,remaining)).subarray(0,remaining),prefix=decoder.decode(bytes);
  rows.push([row.id,row.role,row.agentId,row.participantId,row.recipientAgentId,messageDetailIdentity(session,row)||!!row.textDetail,text.length,prefix]);
  remaining-=bytes.length;
 }
 // Only known-visible content and identity belong here. Window cursors, generic
 // revision counters and row timestamps can change on request acknowledgement
 // without any transcript edit; making them attempt identity cancels live work.
 // Server status still revalidates the actual source, including omitted edits.
 return [messages.length,rows];
}
export function suggestionWitness(state){
 const session=state?.sessions?.find(row=>row.id===state.selectedSessionId),tail=session?.messages?.at(-1);
 // A compact public row is still the committed reply, not missing history.
 // Bind its existing content digest locally; the host reads and validates the
 // whole authoritative text by message ID. Never fetch/submit the detail body.
 const hasText=tail?.textDetail?messageDetailIdentity(session,tail):tail?.text?.trim();
 if(!suggestionScope(state)||!session||tail?.role!=='assistant'||!tail.id||!hasText||tail.streaming||tail.localDelivery||tail.response?.phase==='interim'||['running','working'].includes(tail.response?.status)||session.streaming)return null;
 return {sessionId:session.id,lastMessageId:tail.id,key:JSON.stringify([suggestionScope(state),deliveryScope(state,session),session.id,state.configurationRevision??0,session.nextMessageRevision??0,session.interruptionRevision??0,visibleTranscriptWitness(session)])};
}

const terminalStatuses=new Set(['empty','disabled','missing_selection','unsupported','stale','failed','timeout','cancelled','expired','duplicate_source','busy','deferred']);
const deferredReasons=new Set(['conversation_unavailable','conversation_busy','transcript_unavailable','input_not_settled','capture_source_changed']);
function readinessWitness(state){
 const session=state?.sessions?.find(row=>row.id===state.selectedSessionId);
 const updates=state?.updates||{},drain=updates.drain||{};
 const history=JSON.stringify([session?.historyLoading,session?.historyLoaded,!!session?.historyError,
  session?.nativeRevision,session?.messages?.length,(session?.messages||[]).slice(-8).map(row=>row.id)]);
 return {
  conversation_busy:JSON.stringify([session?.status,(session?.workers||[]).slice(-8).map(row=>[row.id,row.status])]),
  conversation_unavailable:JSON.stringify([updates.phase==='activating',!!updates.pendingRestart,
   updates.pendingReplacement!=null,['draining','replacing','releasing'].includes(drain.phase),!!drain.safeUpdate&&drain.phase==='waiting']),
  transcript_unavailable:history,capture_source_changed:history,
  input_not_settled:JSON.stringify([session?.status,(session?.messages||[]).slice(-8).map(row=>[row.id,row.delivery?.status,row.inputStatus?.phase])]),
 };
}
const reasonCopies={
 conversation_ineligible:'Suggestions are unavailable for this kind of conversation.',
 conversation_unavailable:'Suggestions are waiting for this conversation to be ready.',
 conversation_busy:'Suggestions are waiting for this conversation to finish.',
 transcript_unavailable:'Suggestions are waiting for conversation history to be ready.',
 input_not_settled:'Suggestions are waiting for the latest message to finish.',
 capture_source_changed:'The conversation changed before a suggestion could start.',
 runtime_not_prepared:'This connection is not prepared for suggestions. Review setup; no other connection was used.',
 qualified_source_mismatch:'This connection’s installed source is not qualified for suggestions.',
 prior_attempt_unavailable:'A previous attempt exists, but its result is unavailable. It will not retry automatically.',
 migration_prior_attempt_unavailable:'The previous attempt’s outcome is unknown. It will not retry automatically.',
 prior_attempt_empty:'The previous attempt returned no suggestion.',
 prior_attempt_failed:'The previous suggestion attempt failed. It will not retry automatically.',
 prior_attempt_timeout:'The previous suggestion attempt timed out. It will not retry automatically.',
 prior_attempt_cancelled:'The previous suggestion attempt was cancelled. It will not retry automatically.',
 prior_attempt_stale:'The previous suggestion source changed. It will not retry automatically.',
 prior_attempt_unsupported:'The previous attempt used an unsupported connection or model.',
};
const publicSuggestionReason=reason=>Object.hasOwn(reasonCopies,reason)||['restore_no_match','transcript_unavailable','input_not_settled','no_usable_exchange'].includes(reason)?reason:null;
// Never project provider prose, endpoint values or arbitrary diagnostic strings.
export function suggestionDispositionText(disposition){
 const status=disposition?.status;
 if(status==='deferred'&&deferredReasons.has(disposition?.reason))return reasonCopies[disposition.reason];
 if(disposition?.reason==='no_usable_exchange')return 'No suggestion for this conversation yet.';
 if(['expired','stale','history_unavailable','awaiting_response'].includes(status)||['restore_no_match','transcript_unavailable','input_not_settled'].includes(disposition?.reason))return null;
 if(status==='empty'||status==='history_unavailable'||status==='awaiting_response')return null;
 return Object.hasOwn(reasonCopies,disposition?.reason)?reasonCopies[disposition.reason]:({pending:'Loading a suggested message…',disabled:'Suggestions are unavailable on this installation.',setup_loading:'Loading suggestion setup…',setup_unavailable:'Suggestion setup could not be loaded.',missing_selection:'Choose an available AI connection and model in suggestion setup.',unsupported:'This connection or model is not available for suggestions.',failed:'The selected connection could not load a suggestion.',timeout:'The suggestion request timed out. It will not retry automatically.',cancelled:'The suggestion request was cancelled. It will not retry automatically.',expired:'The previous suggestion is no longer available.',stale:'The conversation changed. The previous suggestion is no longer available.',duplicate_source:'A previous attempt exists for this conversation. It will not retry automatically.',busy:'The suggestion service was busy. No automatic retry.',uncertain:'The previous suggestion result could not be confirmed. It will not retry automatically.'})[status]||null;
}
// One inference per response source/configuration. Keep bounded private receipts
// for non-ready attempts too; revisiting reads the original ID, never a new call.
// Transport is deliberately injected: this controller never sends a draft.
export function createSuggestionController({readState,canUse=()=>true,readStatus,readRestore,now=Date.now,requestId=()=>crypto.randomUUID()}){
 let scope=null,current=null,epoch=0,incarnation=0,candidate=null,request=null,restoring=null;
 const spent=new Set(),ready=new Map(),attempts=new Map(),withdrawals=new Map(),deferred=new Map();
 const alive=saved=>saved.expiresAt===null||saved.expiresAt>now();
 const retentionMatches=(saved,result)=>saved.retention===(result.retention??null)&&(saved.expiresAt===null?result.expiresAt===null:result.expiresAt!==null);
 const remember=key=>{spent.add(key);while(spent.size>128)spent.delete(spent.values().next().value)};
 function retain(value){
  // A readiness transition seen for this exact request stays with it across
  // suspend and status reconciliation. It never passes to another request.
  const prior=attempts.get(current.key);
  if(prior?.moved&&!value.moved&&prior.key===value.key&&prior.args?.requestId===value.args?.requestId)value={...value,moved:prior.moved};
  attempts.delete(current.key);attempts.set(current.key,value);while(attempts.size>32)attempts.delete(attempts.keys().next().value)}
 function retainDisposition(saved,status,reason=null){retain({...attempts.get(current.key),key:current.attemptKey,epoch,expiresAt:saved.expiresAt,args:saved.args,sourceKey:saved.sourceKey,configRevision:saved.configRevision,
  ...(saved.text?{text:saved.text,retention:saved.retention,finiteReady:saved.retention!=='source',generationId:saved.generationId}:{}),status,reason:publicSuggestionReason(reason)})}
 function suspend(){epoch++;candidate=null;restoring=null;if(request){remember(request.key);request=null}}
 function dismissSession(sessionId){
  if(!sessionId)return;
  for(const [key,saved]of ready)if(saved.args.sessionId===sessionId)ready.delete(key);
  for(const [key,saved]of attempts)if(saved.args.sessionId===sessionId)attempts.set(key,{...saved,status:'dismissed'});
  for(const [key,saved]of deferred)if(saved.args.sessionId===sessionId)deferred.delete(key);
 }
 function invalidate(){dismissSession(current?.sessionId);suspend()}
 function observe(state,configRevision,eligible,{retainReady=false,invalidateAttempt=false,recipient}={}){
  const nextScope=suggestionScope(state),witness=suggestionWitness(state),key=witness&&JSON.stringify([witness.key,configRevision,recipient]);
  const session=state?.sessions?.find(row=>row.id===state.selectedSessionId);
  const view=state?.view||{},document=view.draftDocument;
  const structuralEdit=document!=null&&(document.version!==1||!Array.isArray(document.segments)||document.segments.some(part=>part?.type!=='text'||part.content?.type!=='paragraph'));
  const hardInvalidation=invalidateAttempt||view.messageEdit||view.messageReply||structuralEdit||(session?.draftAttachments||state?.draftAttachments)?.length||['stopping','stopped','error','failed'].includes(session?.status)||session&&ownershipState(session).blocked;
  // A display prefix/page arriving must not buy another paid attempt. The
  // semantic witness still invalidates visible stale text; only a new response
  // or explicit configuration/source selection can allocate inference again.
  const attemptKey=witness&&JSON.stringify([nextScope,deliveryScope(state,session),session.id,witness.lastMessageId,configRevision,recipient,session.nextMessageRevision??0,session.interruptionRevision??0]);
  if(nextScope!==scope){incarnation++;scope=nextScope;spent.clear();ready.clear();attempts.clear();withdrawals.clear();deferred.clear();suspend()}
  for(const map of [ready,attempts,deferred])for(const [savedKey,saved]of map)if(Object.hasOwn(state?.conversationOrganization?.archived||{},saved.args.sessionId)||state?.sessions?.some(row=>row.id===saved.args.sessionId&&row.archived))map.delete(savedKey);
  if(current&&current.sessionId===state?.selectedSessionId&&(current.key!==key||!eligible&&!retainReady)){
   ready.delete(current.key);
  }
  // Busy navigation, history hydration, transport verification and temporary
  // draft text can suspend assistance without deleting its exact receipt.
  // Concrete Stop/ownership/structured-editor boundaries still invalidate it.
  if(hardInvalidation)dismissSession(state?.selectedSessionId);
  // Only an exact fresh host receipt proves that no inference started. A new
  // reason-specific readiness transition may retry it; renders/focus/timers cannot.
  // Terminal provider outcomes and historical hash-only receipts never enter here.
  const readiness=readinessWitness(state),waiting=deferred.get(attemptKey);
  // The readiness can change and be back at its earlier value before the
  // receipt of this exact request is accepted, for example when "working"
  // arrives first and the receipt is then reconciled by a status read. Keep
  // that transition with the unanswered request, per reason. Another
  // conversation, attempt or reason never marks it.
  const unanswered=key?attempts.get(key):null;
  if(unanswered?.key===attemptKey&&unanswered.readiness&&(unanswered.status==='pending'||unanswered.status==='uncertain'))
   for(const reason of deferredReasons)if(readiness[reason]!==unanswered.readiness[reason])(unanswered.moved??={})[reason]=readiness[reason];
  const readyNow=waiting&&readiness[waiting.reason];
  if(waiting&&readyNow!==waiting.readiness)waiting.changed=readyNow;
  const readyForReason=waiting?.reason!=='conversation_unavailable'||JSON.parse(readyNow).every(value=>!value);
  if(waiting?.changed&&eligible&&readyForReason&&!hardInvalidation){
   // Consume this receipt once. A later fresh no-dispatch receipt can wait
   // again; identical status values in a later real activity cycle are valid.
   deferred.delete(attemptKey);
   spent.delete(attemptKey);
   for(const [savedKey,saved]of attempts)if(saved.key===attemptKey&&saved.status==='deferred')attempts.delete(savedKey);
   suspend();
  }
  if(current?.key!==key||current?.eligible!==eligible)suspend();
  current={key,attemptKey,witness,eligible,configRevision,readiness,sessionId:state?.selectedSessionId};
 }
 function available(){
  return !!candidate&&current?.eligible&&canUse()&&suggestionEligible(readState())&&suggestionWitness(readState())?.key===current.witness?.key&&candidate.epoch===epoch&&alive(candidate);
 }
 function exactResult(saved,result){
  return result?.requestId===saved.args.requestId&&result.sessionId===saved.args.sessionId;
 }
 function expiredReceipt(saved,result){
  return result?.status==='expired'&&exactResult(saved,result)&&(result.sourceKey==null||result.sourceKey===saved.sourceKey)&&
   (result.configRevision==null||result.configRevision===saved.configRevision);
 }
 async function durable(saved,fresh){
  if(!readRestore||!fresh()||saved.finiteReady||saved.text&&saved.retention!=='source')return null;
  const args={sessionId:current.witness.sessionId,requestId:requestId(),expectedLastMessageId:current.witness.lastMessageId};
  const result=await readRestore(args,fresh);
  if(!fresh()||result?.requestId!==args.requestId||result.sessionId!==args.sessionId||result.reused!==true||typeof result.generationId!=='string'||!result.generationId||
   result.configRevision!==current.configRevision||typeof result.sourceKey!=='string'||!result.sourceKey||saved.sourceKey&&saved.sourceKey!==result.sourceKey||
   saved.generationId&&saved.generationId!==result.generationId)return null;
  if(result.status==='empty')return {empty:true};
  if(result.status!=='ready'||result.retention!=='source'||result.expiresAt!==null||!suggestionText(result.suggestion)||saved.text&&result.suggestion!==saved.text)return null;
  return {text:suggestionText(result.suggestion),epoch,retention:'source',expiresAt:null,args:{sessionId:args.sessionId,requestId:args.requestId},restoreArgs:args,
   sourceKey:result.sourceKey,configRevision:result.configRevision,generationId:result.generationId,validating:false,api:null};
 }
 function publishReady(key,value){
  // Keep immutable completion identity even if its transient binding later
  // disappears. A miss must not weaken validation on a subsequent visit.
  retain({...attempts.get(key),key:current.attemptKey,epoch,args:value.args,sourceKey:value.sourceKey,configRevision:value.configRevision,text:value.text,
   generationId:value.generationId,retention:value.retention,expiresAt:value.expiresAt,finiteReady:value.retention!=='source',status:'ready'});
  candidate=value;ready.delete(key);ready.set(key,value);while(ready.size>32)ready.delete(ready.keys().next().value);
 }
 return {
  observe,
  generation:()=>epoch,
  forgetSession(sessionId){for(const map of [ready,attempts,deferred])for(const [key,saved]of map)if(saved.args.sessionId===sessionId)map.delete(key);if(current?.sessionId===sessionId)suspend()},
  attempted:()=>!current?.key||spent.has(current.attemptKey),
  nextRequest(){
   if(!current?.eligible||!current.witness||!canUse()||request||spent.has(current.attemptKey)||candidate)return null;
   remember(current.attemptKey);request={key:current.attemptKey,epoch,readiness:current.readiness,expiresAt:now()+60000,args:{sessionId:current.witness.sessionId,requestId:requestId(),expectedLastMessageId:current.witness.lastMessageId}};
   const captured=incarnation,capturedScope=scope;let claimed=false;
   const currentOwner=()=>incarnation===captured&&suggestionScope(readState())===capturedScope;
   withdrawals.set(request.args.requestId,{current:currentOwner,claim:()=>{if(claimed||!currentOwner())return false;claimed=true;return true}});
   while(withdrawals.size>128)withdrawals.delete(withdrawals.keys().next().value);
   retain({...request,status:'pending'});
   return request.args;
  },
  resumeRequest(){
   const saved=attempts.get(current?.key);
   if(!current?.eligible||!canUse()||!saved||ready.has(current.key)||['dismissed','deferred'].includes(saved.status))return null;
   request={...saved,epoch,args:{sessionId:saved.args.sessionId,requestId:saved.args.requestId}};
   return request.args;
  },
  disposition(){
   if(!current?.eligible||!canUse()||!suggestionEligible(readState())||suggestionWitness(readState())?.key!==current.witness?.key)return null;
   const saved=attempts.get(current.key);
   return saved?{status:saved.status==='ready'&&!available()?(ready.has(current.key)&&restoring?'pending':'uncertain'):saved.status,reason:saved.reason}:spent.has(current.attemptKey)?{status:'uncertain'}:null;
  },
  requestCurrent(args){return !!request&&request.args===args&&request.epoch===epoch&&current.eligible&&canUse()&&suggestionEligible(readState())&&suggestionWitness(readState())?.key===current.witness.key},
  withdrawal(args){return withdrawals.get(args?.requestId)||null},
  unavailable(args){if(request?.args===args){retain({...request,status:'uncertain'});request=null}},
  receive(args,result){
   if(!this.requestCurrent(args)||result?.requestId!==args.requestId||result?.sessionId!==args.sessionId)return false;
   if(terminalStatuses.has(result.status)){
    if(result.configRevision!=null&&result.configRevision!==current.configRevision||request.sourceKey&&result.sourceKey!=null&&request.sourceKey!==result.sourceKey)return false;
    if(result.status==='deferred'){
     if(result.dispatchState!=='not_started'||result.configRevision!==current.configRevision||!deferredReasons.has(result.reason))return false;
     const saved=attempts.get(current.key),own=saved?.key===request.key&&saved.args?.requestId===request.args.requestId;
     deferred.set(request.key,{...request,reason:result.reason,readiness:request.readiness[result.reason],changed:own&&saved.moved?.[result.reason]||null});
     while(deferred.size>32)deferred.delete(deferred.keys().next().value);
    }
    retain({...request,status:result.status,reason:publicSuggestionReason(result.reason)});ready.delete(current.key);request=null;return true;
   }
   if(result.status!=='pending'&&result.status!=='ready')return false;
   if(result.retention!=null&&result.retention!=='source')return false;
   if(result.configRevision!==current.configRevision||typeof result.sourceKey!=='string'||!result.sourceKey||request.sourceKey&&request.sourceKey!==result.sourceKey)return false;
   request.sourceKey=result.sourceKey;
   const sourceBound=result.status==='ready'&&result.retention==='source'&&result.expiresAt===null;
   if(result.status==='ready'&&request.text&&(result.suggestion!==request.text||!retentionMatches(request,result)||
    request.generationId&&result.generationId!==request.generationId))return false;
   if(result.retention==='source'&&!sourceBound||result.status==='ready'&&result.expiresAt===null&&!sourceBound)return false;
   if(result.status==='pending'&&result.expiresAt===null)return false;
   if(result.expiresAt!=null){
    if(!Number.isFinite(result.expiresAt))return false;
    request.expiresAt=Math.min(request.expiresAt,result.expiresAt);
   }
   if(!sourceBound&&request.expiresAt<=now())return false;
   if(result.status==='pending'){retain({...request,status:'pending'});return true}
   if(!suggestionText(result.suggestion))return false;
   retain({...request,status:'ready',text:suggestionText(result.suggestion),retention:result.retention??null,expiresAt:sourceBound?null:request.expiresAt,finiteReady:!sourceBound,configRevision:result.configRevision,generationId:result.generationId});
   candidate={text:suggestionText(result.suggestion),epoch,retention:result.retention??null,expiresAt:sourceBound?null:request.expiresAt,args:{sessionId:args.sessionId,requestId:args.requestId},sourceKey:result.sourceKey,configRevision:result.configRevision,generationId:result.generationId,validating:false,api:null};request=null;
   ready.delete(current.key);ready.set(current.key,candidate);while(ready.size>32)ready.delete(ready.keys().next().value);return true;
  },
  async restoreExpired(){
   const key=current?.key,saved=attempts.get(key),captured=epoch;
   const fresh=()=>attempts.get(key)===saved&&current?.key===key&&epoch===captured&&current.eligible&&canUse()&&suggestionEligible(readState())&&suggestionWitness(readState())?.key===current.witness?.key;
   // An expired ambiguous/pending/withdrawn attempt is not a known unused
   // completion. Keep its original reconciliation semantics, never revive it.
   if(saved?.status!=='expired'||!saved.text||saved.retention!=='source'||saved.finiteReady||!fresh()||!readRestore||restoring)return false;
   const operation={saved,epoch:captured};restoring=operation;
   try{
    const result=await durable(saved,fresh);
    if(!result||!fresh()||result.empty)return false;
    publishReady(key,result);return true;
   }catch{return false}finally{if(restoring===operation)restoring=null}
  },
  async restore(){
   const key=current?.key,saved=ready.get(key),captured=epoch;
   const fresh=()=>ready.get(key)===saved&&current?.key===key&&epoch===captured&&current.eligible&&canUse()&&suggestionEligible(readState())&&suggestionWitness(readState())?.key===current.witness.key;
   if(!saved||!fresh()||!readStatus)return false;
   if(restoring?.saved===saved&&restoring.epoch===captured)return false;
   const operation={saved,epoch:captured};restoring=operation;
   // An explicit visit may inspect a prior ready attempt, never infer again.
   try{
    // Local expiry never fabricates a server receipt or promotes a finite
    // lease into durable source retention.
    if(!alive(saved)){ready.delete(key);retainDisposition(saved,'expired');return false}
    const result=await readStatus(saved.args,fresh);
    if(!fresh())return false;
    if(expiredReceipt(saved,result)&&saved.retention==='source'&&readRestore){
     const recovered=await durable(saved,fresh);
     if(!fresh())return false;
     if(recovered&&!recovered.empty){publishReady(key,recovered);return true}
     ready.delete(key);retainDisposition(saved,'expired');return false;
    }
    if(terminalStatuses.has(result?.status)&&result.requestId===saved.args.requestId&&result.sessionId===saved.args.sessionId&&(result.sourceKey==null||result.sourceKey===saved.sourceKey)&&(result.configRevision==null||result.configRevision===saved.configRevision)){
     retainDisposition(saved,result.status,result.reason);ready.delete(key);return false;
    }
    if(result?.status!=='ready'||!retentionMatches(saved,result)||result.requestId!==saved.args.requestId||result.sessionId!==saved.args.sessionId||result.sourceKey!==saved.sourceKey||result.configRevision!==saved.configRevision||saved.generationId&&result.generationId!==saved.generationId||result.suggestion!==saved.text||result.expiresAt!=null&&!Number.isFinite(result.expiresAt)){retainDisposition(saved,'uncertain');ready.delete(key);return false}
    const expiresAt=saved.expiresAt===null?null:Math.min(saved.expiresAt,result.expiresAt??saved.expiresAt);
    if(expiresAt!==null&&expiresAt<=now()){ready.delete(key);return false}
    publishReady(key,{...saved,epoch,expiresAt,api:null,validating:false});return true;
   }catch{return false}finally{if(restoring===operation)restoring=null}
  },
  candidate(){
   if(!available())return null;
   const saved=candidate,key=current.key;
   if(!saved.api)saved.api={text:saved.text,expiresAt:saved.expiresAt,available:()=>candidate===saved&&available(),
    async validate(){
     if(candidate!==saved||!available()||saved.validating||!readStatus)return null;
     saved.validating=true;
     const current=()=>candidate===saved&&available();
     try{
      // An explicit acceptance gesture buys one read of this exact attempt,
      // never inference, retries, source repair or a replacement candidate.
      let result=await readStatus(saved.args,current);
      if(!current())return null;
      if(expiredReceipt(saved,result)&&readRestore){
       const recovered=await durable(saved,current);
       if(!current())return null;
       if(!recovered||recovered.empty){invalidate();return null}
       // Explicit acceptance may revalidate the same durable completion, never
       // substitute different text/generation or issue an inference request.
       Object.assign(saved,{args:recovered.args,restoreArgs:recovered.restoreArgs,generationId:recovered.generationId});publishReady(key,saved);
       result={...result,...recovered.args,status:'ready',retention:'source',expiresAt:null,suggestion:recovered.text,sourceKey:recovered.sourceKey,configRevision:recovered.configRevision,generationId:recovered.generationId};
      }
      if(result?.status!=='ready'||!retentionMatches(saved,result)||result.requestId!==saved.args.requestId||result.sessionId!==saved.args.sessionId||result.sourceKey!==saved.sourceKey||result.configRevision!==saved.configRevision||saved.generationId&&result.generationId!==saved.generationId||result.suggestion!==saved.text){invalidate();return null}
      if(result.expiresAt!=null){
       if(!Number.isFinite(result.expiresAt)){invalidate();return null}
       saved.expiresAt=Math.min(saved.expiresAt,result.expiresAt);
      }
      if(!current())return null;
      let used=false;
      // Keep the final local checks and editor insertion in one synchronous
      // continuation after the host read; this permit cannot be replayed.
      return ()=>{if(used||!current())return false;used=true;suspend();return true};
     }catch{return null}
     finally{saved.validating=false}
    },
    dismiss:()=>{if(candidate===saved)invalidate()},
    suspend:()=>{if(candidate===saved)suspend()}};
   return saved.api;
  },
  invalidate,
  suspend,
  reset({preserveWithdrawal=false}={}){invalidate();if(!preserveWithdrawal)incarnation++;scope=null;current=null;spent.clear();ready.clear();attempts.clear();withdrawals.clear();deferred.clear()},
 };
}
