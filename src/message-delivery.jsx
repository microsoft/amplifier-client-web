import React,{useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {stoppedDelivery} from './paused-chat';
import {AlertCircle,RotateCcw,LoaderCircle} from 'lucide-react';
import {checkedDelivery,usePendingDeliveryCheck} from './pending-delivery-checks';
import {isMixedConversation,isSharedExternalConversation} from './external-participants';

export function MessageDelivery(props){
 const inputId=props.message.inputId||props.localDelivery?.commandId;
 return <DeliveryWarning key={JSON.stringify([props.recovery?.scope,props.recovery?.connection,props.session.id,inputId])} {...props}/>;
}

function DeliveryWarning({message,session,delivery,localDelivery,pausedChat,dispatch,retry,discard,recovery,focusFallback}){
 const [submitting,setPending]=useState(false),[localReport,setReport]=useState(null),[confirm,setConfirm]=useState(null),[localError,setError]=useState('');
 const inputId=message.inputId||localDelivery?.commandId;
 const checkOwner=usePendingDeliveryCheck(JSON.stringify([recovery?.scope,recovery?.connection,session.id,inputId]));
 const pending=submitting||checkOwner.pending;
 const control=useRef(null),manualFocus=useRef(null),handoff=useRef(null);
 const setControl=useCallback(node=>{
  const previous=control.current;
  // React detaches the ref before removing the node. Only hand off focus
  // actually held at removal, not focus that was held when the request began.
  if(!node&&previous&&manualFocus.current===previous){
   const doc=previous.ownerDocument;
   if(doc.activeElement===previous&&previous.matches(':focus-visible'))handoff.current=doc;
   manualFocus.current=null;
  }
  control.current=node;
 },[]);
 useLayoutEffect(()=>{
  const doc=handoff.current;
  handoff.current=null;
  if(!pending||!focusFallback)manualFocus.current=null;
  const target=focusFallback?.current;
  if(!doc?.hasFocus()||doc.activeElement!==doc.body||!target?.isConnected||
   !target.checkVisibility()||target.closest('[inert],[hidden]'))return;
  // The saved message survives status changes. Keep it out of ordinary
  // keyboard and pointer focus until it is needed for this handoff.
  target.tabIndex=-1;
  target.focus();
  if(doc.activeElement===target)target.addEventListener('blur',()=>target.removeAttribute('tabindex'),{once:true});
  else target.removeAttribute('tabindex');
 });
 const sourceSteering=JSON.stringify(message.steering||null);
 const sourceHostDelivery=JSON.stringify(message.delivery||null);
 const sourceDelivery=JSON.stringify([delivery?.status,delivery?.error,delivery?.reason,message.delivery||null]);
 const working=['working','starting','running','stopping'].includes(session.status);
 const authoritativeActive=working&&session.execution?.currentTurnId===inputId||
  [delivery,localDelivery,message.delivery].some(row=>['sending','queued','queued_for_update'].includes(row?.status));
 const superseded=useRef(new WeakSet()),observedWorking=useRef(new WeakSet());
 const sourceEpoch=useRef(0),lastSource=useRef(null),live=useRef(null);
 useLayoutEffect(()=>{
  const next=JSON.stringify([sourceSteering,sourceDelivery]);
  if(lastSource.current!==null&&lastSource.current!==next)sourceEpoch.current++;
  lastSource.current=next;
 },[sourceSteering,sourceDelivery]);
 live.current={session,working,authoritativeActive,deliveryStatus:delivery?.status};
 const checked=localReport||checkOwner.settled?.result;
 // A passive read describes the evidence it checked, not a later SSE projection.
 // Bind ordinary delivery too, so an old queued check cannot hide a new failure.
 // Keep that binding with the existing in-flight result on remount.
 // Retiring a local overlay after an acknowledgement is not newer host
 // evidence. Do not revive its stale warning when the saved host row is unchanged.
 const retiredOverlay=checked?.sourceLocalDelivery&&!localDelivery&&checked?.sourceHostDelivery===sourceHostDelivery&&
  (!delivery||JSON.stringify(delivery)===sourceHostDelivery);
 const sourceMatches=checked?.sourceSteering===sourceSteering&&(checked?.sourceDelivery===sourceDelivery||retiredOverlay);
 const pendingReport=['sending','queued'].includes(checked?.result?.delivery);
 const settledStatus=['error','idle','stopped','ready'].includes(session.status);
 const settledSending=pendingReport&&!working&&!authoritativeActive&&['unknown','failed'].includes(delivery?.status)&&(
  observedWorking.current.has(checked)||
  !!checked?.fromRetry&&session!==checked.sourceSession&&settledStatus
 );
 const report=checked&&!superseded.current.has(checked)&&sourceMatches&&!settledSending?checked.result:null,error=localError||checkOwner.settled?.error;
 useEffect(()=>{
  if(!checked)return;
  if(pendingReport&&working)observedWorking.current.add(checked);
  if(!sourceMatches||settledSending){
   superseded.current.add(checked);
   if(localReport===checked)setReport(null);
   if(checkOwner.settled?.result===checked)checkOwner.clear();
  }
 },[checked,localReport,checkOwner.settled,pendingReport,working,sourceMatches,settledSending]);
 const storageKey=session.id&&inputId?'amplifier.deliveryWarning.v1:'+JSON.stringify([session.id,inputId]):null;
 const [dismissed,setDismissed]=useState(()=>{try{return !!storageKey&&sessionStorage.getItem(storageKey)==='dismissed'}catch{return false}});
 const [expanded,setExpanded]=useState(false),summary=useRef(null),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 useEffect(()=>{
  if(report?.delivery==='accepted'||delivery?.status==='accepted'){
   try{if(storageKey)sessionStorage.removeItem(storageKey)}catch{}
  }
 },[storageKey,report?.delivery,delivery?.status]);
 const setWarningDismissed=value=>{
  setDismissed(value);setExpanded(false);setConfirm(null);
  try{if(storageKey){if(value)sessionStorage.setItem(storageKey,'dismissed');else sessionStorage.removeItem(storageKey)}}
  catch{setError('Warning preference could not be saved in this browser. It may return after reload.')}
  if(value)globalThis.requestAnimationFrame?.(()=>summary.current?.focus({preventScroll:true}));
 };
const isUserInputMessage=m=>m?.role==='user'&&(!m.observation||Boolean(m.inputId||m.nativeInputId)||'delivery' in m||!(typeof m.observation==='object'&&m.observation.source&&m.observation.id));

const blocked=session.configurationBusy||session.ownership?.status==='blocked'||session.workspaceAvailable===false||!!session.historyReadOnlyReason;
 const savedIndex=inputId&&Array.isArray(session.messages)?session.messages.findIndex(m=>isUserInputMessage(m)&&m.inputId===inputId):-1;
 const saved=savedIndex>=0;
 // Match server latest_user_input(session) at service.py:4412-4416:
 // Positively failed messages can still be deliberately retried without rewriting
 // later history, while uncertain delivery ("Send again") is strictly latest-only.
 const hasLaterSavedUser=saved&&session.messages.slice(savedIndex+1).some(isUserInputMessage);
 const hasLaterWindow=!!(session.messageWindow?.after||session.hasLaterHistory);
 const supersededByLaterSaved=saved&&(hasLaterSavedUser||hasLaterWindow);
 const oneTimeAllowance=!!(message.recoveryAllowance||localDelivery?.recoveryAllowance);
 const originalSubmission=!!localDelivery&&!saved;
 const steering=report?.steering||message.steering;
 const steeringWarning=!!steering&&!['applied','next_turn','sending','queued'].includes(steering.disposition);
 const active=authoritativeActive||['sending','queued','queued_for_update'].includes(report?.delivery)||
  [message.steering,report?.steering].some(row=>['sending','queued'].includes(row?.disposition));
 const unresolved=steering?steeringWarning:['failed','unknown','held'].includes(report?.delivery||delivery?.status);
 // not_saved preserves only the eligible non-resending escape, not a saved
 // payload, delivery claim or new retry eligibility.
 const warningEscape=unresolved||!steering&&report?.delivery==='not_saved';
 const closeable=!!localDelivery&&!active&&warningEscape;
 const dismissible=!localDelivery&&!!storageKey&&!active&&warningEscape;
 const heldSource=[delivery,localDelivery,message.delivery].some(row=>row?.status==='held');
 const sharedNoSavedRetry=saved&&isSharedExternalConversation(session);
 const retryAvailable=!pending&&!blocked&&!oneTimeAllowance&&!active&&!steering&&!heldSource&&!localDelivery?.closed&&!sharedNoSavedRetry;
 const canConfirm=retryAvailable&&!working&&report&&['unknown','failed','not_saved'].includes(report.delivery)&&
  (originalSubmission||saved&&report.delivery!=='not_saved')&&(report.delivery==='failed'||!supersededByLaterSaved);
 const knownFailure=retryAvailable&&delivery?.status==='failed'&&(!report||report.delivery==='failed');
 const resume=originalSubmission&&delivery?.status==='failed'&&!oneTimeAllowance&&!steering&&(stoppedDelivery(localDelivery)||localDelivery.errorCode==='resume_failed')&&pausedChat;
 // Consent names the exact evidence and source being reviewed. New host state,
 // a check, allowance, ownership/working change or scope invalidates it.
 const retrySource=JSON.stringify([recovery?.scope,recovery?.connection,session.id,inputId,sourceDelivery,sourceSteering,report||null,
  !!localDelivery,!!localDelivery?.closed,originalSubmission,saved,supersededByLaterSaved,blocked,working,oneTimeAllowance,active,pending,resume||null]);
 const confirmationOpen=canConfirm&&confirm===retrySource;
 const retryGuard=useRef(null),retryFlight=useRef(false);
 retryGuard.current={source:retrySource,canConfirm,knownFailure,confirmationOpen};
 useEffect(()=>{setConfirm(null)},[retrySource]);
 const openConfirmation=()=>{
  const guard=retryGuard.current;
  if(mounted.current&&guard.source===retrySource&&guard.canConfirm)setConfirm(retrySource);
 };
 const check=async event=>{
  if(pending)return;
  const trigger=event?.currentTarget;
  if(focusFallback&&event?.detail===0&&trigger?.ownerDocument.activeElement===trigger&&trigger.matches(':focus-visible'))manualFocus.current=trigger;
  setReport(null);setError('');setConfirm(null);
  try{
   if(!session.id){setReport({sourceSteering,sourceDelivery,sourceHostDelivery,sourceLocalDelivery:!!localDelivery,result:{delivery:'not_saved',message:'This message has no confirmed conversation yet. Nothing was sent again.'}});return;}
   const result=await checkOwner.run(async()=>{
    const response=await dispatch('conversation.delivery',{sessionId:session.id,inputId},{feedback:false,...(recovery?{deliveryRecovery:recovery}:{})});
    checkedDelivery(response,session.id,inputId);
    return {...response,sourceSteering,sourceDelivery,sourceHostDelivery,sourceLocalDelivery:!!localDelivery};
   });
   if(mounted.current)setReport(result);
  }catch(e){if(mounted.current)setError(e.message)}
 };
 // Native disabled drops focus. Keep a focused manual check reachable while
 // pending; the same pending guard still blocks keyboard and pointer activation.
 const checkButton={ref:setControl,disabled:!inputId||pending&&!manualFocus.current,
  'aria-disabled':pending&&!!manualFocus.current||undefined,onClick:check};
 // One passive read when this exact unresolved row becomes visible, and one
 // after a genuine reconnect. No timer, resend, worker start or activity-based
 // inference. The existing in-flight owner spans row remounts and manual checks.
 const automatic=useRef(null),attempted=useRef(false);
 automatic.current=()=>{if(recovery?.scope&&inputId&&session.id&&delivery?.status==='unknown'&&
  !localDelivery?.closed&&!authoritativeActive&&!message.steering&&report?.delivery!=='accepted'&&globalThis.navigator?.onLine!==false)void check()};
 useEffect(()=>{
  if(localDelivery?.closed||!recovery?.scope||!inputId||!session.id||delivery?.status!=='unknown'||authoritativeActive||message.steering)return;
  if(!attempted.current){attempted.current=true;automatic.current()}
  const reconnect=()=>automatic.current();
  globalThis.window?.addEventListener('amplifier-reconnected',reconnect);
  return()=>globalThis.window?.removeEventListener('amplifier-reconnected',reconnect);
 },[recovery?.scope,recovery?.connection,inputId,session.id,delivery?.status,authoritativeActive,!!message.steering,localDelivery?.closed]);
 const resend=async(confirmed=false)=>{
  const guard=retryGuard.current;
  // A retained event handler is not renewed consent after a newer projection.
  if(!mounted.current||retryFlight.current||guard.source!==retrySource||
   (confirmed?!guard.confirmationOpen:!guard.knownFailure))return;
  retryFlight.current=true;setPending(true);setError('');
  try{
   const saved=session.messages?.some(m=>isUserInputMessage(m)&&m.inputId===inputId);
   if(saved){
    if(isSharedExternalConversation(session))return;
    const startEpoch=sourceEpoch.current,startSession=session;
    const result=await dispatch('conversation.retry',{sessionId:session.id,inputId,confirmUncertain:true},{feedback:false});
    if(mounted.current){
     checkOwner.clear();
     const optimistic=['sending','queued'].includes(result?.result?.delivery);
     const current=live.current;
     const alreadyMoved=optimistic&&(sourceEpoch.current!==startEpoch||
      current.session!==startSession&&!current.working&&!current.authoritativeActive&&
       ['error','idle','stopped','ready'].includes(current.session?.status)&&['unknown','failed'].includes(current.deliveryStatus));
     setReport(alreadyMoved?null:{...result,sourceSteering,sourceDelivery,sourceHostDelivery,sourceLocalDelivery:!!localDelivery,sourceSession:session,fromRetry:true});
    }
   }
   else if(resume)await retry(message,undefined,resume);
   else await retry(message); // The original outbox identity deduplicates a late first receipt.
   setConfirm(null);
  }catch(e){setError(e.message)}finally{retryFlight.current=false;setPending(false)}
 };
 // Closing hides only inactive unresolved presentation. Confirmed success is
 // quiet too; it never erases the underlying evidence or changes recovery.
 if(localDelivery?.closed&&!active&&(!steering||steeringWarning))return null;
 if(steering&&['applied','next_turn'].includes(steering.disposition))return null;
 if(!steering&&(!delivery||delivery.status==='accepted'||report?.delivery==='accepted'))return null;
 // A generic receipt can settle the exact checked unknown, not contradict an
 // explicit held/error steering outcome with no application evidence.
 if(steering?.disposition==='unknown'&&!active&&report?.delivery==='accepted'&&!report.steering)return null;
 if(!steering&&(report?.delivery||delivery?.status)==='queued_for_update')return <span className="a-message-delivery" role="status">Saved · waiting for the app update. You do not need to send it again.</span>;
 // A manual recovery in another client has its own input ID. Keep the
 // original receipt intact and describe only what the saved history proves.
 if(originalSubmission&&delivery?.status==='failed'&&stoppedDelivery(localDelivery)&&!oneTimeAllowance&&!steering&&
    typeof localDelivery.text==='string'&&localDelivery.text.trim()&&!localDelivery.replyTo&&!localDelivery.document&&
    !localDelivery.recipientAgentId&&!localDelivery.attachmentIds?.length&&!localDelivery.attachments?.length&&
    session.messages?.some(row=>row.role==='user'&&row.inputOrigin==='ui'&&row.inputId&&row.inputId!==inputId&&
      row.createdAt>localDelivery.createdAt&&row.text===localDelivery.text&&row.via===localDelivery.via&&
      !row.replyTo&&!row.recipientAgentId&&!row.attachments?.length&&!row.handoffOrigin&&!row.steering&&
      row.delivery?.status==='accepted')){
  return <span className="a-message-delivery" role="status">You sent the same message later.</span>;
 }
 const sending=!steering&&['sending','queued'].includes(report?.delivery||delivery?.status);
 if(sending||steering&&['sending','queued'].includes(steering.disposition))return <span className="a-message-delivery" role="status"><LoaderCircle className="a-progress-spinner"/>Sending…</span>;
 const held=!steering&&(report?.delivery||delivery.status)==='held';
 const steeringContent=steering&&<span className="a-message-delivery" role="status"><span>{steering.disposition==='held'?'Not sent. The run ended or could not accept the message.':'Steering delivery could not be confirmed. Nothing was resent.'}</span>
  {steering.reason&&<span className="a-delivery-detail"> {steering.reason}</span>}
  {steering.disposition==='unknown'&&<button type="button" className="a-link" {...checkButton}>{pending?'Checking…':'Check delivery'}</button>}
 </span>;
 const content=<div className="a-dialog-actions a-delivery-content">
  {steeringContent||<span className="a-message-delivery" role="status"><AlertCircle/>{resume?'Work is paused':held?'Not sent.':(report?.delivery||delivery.status)==='failed'?(message.questionId?'Answer saved · delivery failed':sharedNoSavedRetry?(isMixedConversation(session)?'Local Amplifier delivery failed':'Delivery failed'):'Not sent'):'Delivery not confirmed'}
   {held?<span className="a-delivery-detail"> {delivery.reason||'Message retained without sending.'}</span>:delivery.status==='failed'&&!oneTimeAllowance&&!sharedNoSavedRetry?<button type="button" className="a-link" data-action="conversation.send" disabled={!knownFailure} onClick={()=>resend()}><RotateCcw/>{resume?'Resume and send':'Retry'}</button>:<button key="check-delivery" type="button" className="a-link" data-action="conversation.delivery" {...checkButton}><RotateCcw/>{pending?'Checking…':'Check delivery'}</button>}
  </span>}
  {supersededByLaterSaved&&report?.delivery==='unknown'&&!active&&!steering&&<p role="status" className="a-delivery-detail">Only the latest unconfirmed message can be sent again. Review later messages first.</p>}
  {!stoppedDelivery(localDelivery)&&(!steering||steeringWarning)&&delivery?.error&&<p role="alert" className="a-delivery-detail">{delivery.error}</p>}
  {oneTimeAllowance&&unresolved&&<p className="a-delivery-detail">To try again, review preparation and send a fresh message.</p>}
  {closeable&&<button type="button" className="a-link" disabled={submitting} title="Keep the original submission in Chat info without resending or confirming delivery." onClick={()=>{if(!submitting)discard?.(message)}}>Close delivery item</button>}
  {report?.message&&<p role="status" className="a-delivery-detail">{report.message}</p>}
  {error&&<p role="alert" className="a-delivery-detail">{error}</p>}
  {canConfirm&&!confirmationOpen&&<button type="button" className="a-link" data-action="conversation.retry" onClick={openConfirmation}>{originalSubmission?'Retry original submission':'Send again'}</button>}
  {confirmationOpen&&<div className="a-delivery-confirm" role="alert"><p>The earlier attempt may have run even though delivery was not confirmed. Sending again could repeat that work. Your saved message and history will be kept.</p><div className="a-dialog-actions"><button type="button" className="a-soft" disabled={pending} onClick={()=>setConfirm(null)}>Cancel</button><button type="button" className="a-primary" data-action="conversation.retry" onClick={()=>resend(true)}>Send this message again</button></div></div>}
  {dismissible&&<button type="button" className="a-link" disabled={pending} onClick={()=>{if(!pending)setWarningDismissed(!dismissed)}}>{dismissed?'Show warning':'Dismiss warning'}</button>}
 </div>;
 return dismissible?<details className="a-delivery-warning" open={pending||!dismissed||expanded} onToggle={event=>{if(dismissed&&!pending)setExpanded(event.currentTarget.open)}}>
  <summary ref={summary} hidden={!dismissed} aria-disabled={pending||undefined} onClick={event=>{if(pending)event.preventDefault()}}>Delivery details</summary>
  {content}
 </details>:content;
}
