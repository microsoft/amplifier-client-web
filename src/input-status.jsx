import React,{useEffect,useRef,useState} from 'react';
import {Check,CircleDashed,CircleHelp,CircleStop,Eye,TriangleAlert} from 'lucide-react';
import {observeReceipts,receiptLabel,receiptStatus} from './input-status.js';
import {revealDecision} from './decision-reveal.js';
import {messageTime} from './message-time';
import {ConversationFailure} from './conversation-controls';
import {openProblemReport} from './feedback';

const icons={working:CircleDashed,background:Eye,done:Check,needs_input:CircleHelp,problem:TriangleAlert,interrupted:CircleStop};

// The one polite live region of an open chat. Receipt rows stay silent, so
// routine progress and loaded history are never read out.
export function ReceiptAnnouncer({messages,ready=true}){
 const seen=useRef(null),[notice,setNotice]=useState({sequence:0,text:''});
 useEffect(()=>{
  if(!seen.current&&!ready)return;
  const next=observeReceipts(seen.current,messages||[]);seen.current=next.seen;
  if(next.announcements.length)setNotice(old=>({sequence:old.sequence+1,text:next.announcements.join(' ')}));
 },[messages,ready]);
 // A replaced child lets the same words be spoken for a later turn.
 return <div className="a-sr-only" data-receipt-announcer="true" aria-live="polite" aria-atomic="true"><span key={notice.sequence}>{notice.text}</span></div>;
}

export function InputStatus({message,latest=false,connected=true,current=true,onShowDecision,act,sessionId,state,onRetry,retryDisabled=false,retrying=false,retryConfirmation=false,onConfirmRetry,onCancelRetry}){
 const status=receiptStatus(message,{latest});
 const [missing,setMissing]=useState(null);
 const [reporting,setReporting]=useState(false),[reportError,setReportError]=useState(''),reportFlight=useRef(false);
 const retryButton=useRef(null);
 // Delivery owns its single pending indicator and recovery controls. Execution
 // observations without a host receipt stay in host evidence, except a failed
 // turn. An execution unknown is not a delivery failure.
 if(!status)return null;
 const generationId=status.generationId||status.failure?.generationId;
 const canReport=!!(sessionId&&status.inputId&&generationId&&!state?.view?.feedbackDraft?.pending);
 async function report(){
  if(!canReport||reportFlight.current)return;
  reportFlight.current=true;setReporting(true);setReportError('');
  try{
   await openProblemReport(state,act,{sessionId,inputId:status.inputId,generationId});
  }catch{setReportError('Could not open the report. Nothing was submitted.')}
  finally{reportFlight.current=false;setReporting(false)}
 }
 const label=receiptLabel(status,connected,current);
 const Icon=icons[status.kind],icon=Icon&&<Icon aria-hidden="true" focusable="false"/>;
 // aria-live="off" keeps the surrounding message log from reading receipts.
 if(status.kind!=='problem'){
  const target=status.kind==='needs_input'&&status.needsInput?.id?status.needsInput:null;
  return <div className="a-input-status-row" aria-live="off">
   {target?<button type="button" className="a-receipt a-receipt-action" data-receipt={status.kind} onClick={async event=>{
     setMissing(null);
     if(await revealDecision(event.currentTarget,target,{reveal:onShowDecision})==='missing')setMissing(target.id);
    }}>{icon}<span>{label}</span></button>
    :<p className="a-receipt" data-receipt={status.kind}>{icon}<span>{label}</span></p>}
   {target&&missing===target.id&&<span className="a-receipt-note" role="status">That request isn’t on screen. It is still waiting for you.</span>}
  </div>;
 }
 const observed=messageTime(status.startedAt||status.updatedAt);
 return <div className="a-input-status-row" aria-live="off"><details className="a-input-status" data-input-phase={status.phase} data-receipt="problem">
  <summary>
  {/* The icon stays inside the label so the text keeps the row's baseline. */}
  <span className="a-receipt-label">{icon}{label}</span>
  {observed&&<time dateTime={observed.iso} aria-label={`Status observed ${observed.full}`}> · {observed.text}</time>}
  </summary>
  <span className="a-input-status-detail">{status.reason&&<>{status.reason} </>}Status is based on observed events for this exact input.</span>
  {status.failure&&<ConversationFailure session={{}} failure={status.failure}/>}
  {act&&<><button type="button" className="a-link" data-action="view.update" disabled={reporting||!canReport} onClick={report}>{reporting?'Opening report…':'Report this problem'}</button>{!canReport&&<p className="a-caption">{state?.view?.feedbackDraft?.pending?'Finish checking the existing report before starting another.':'This saved request has no exact report reference. Its recorded details remain available above.'}</p>}{reportError&&<p role="alert">{reportError}</p>}</>}
 </details>{onRetry&&<button ref={retryButton} type="button" className="a-link a-input-retry" data-action="message.edit" aria-description="Run this message again" aria-expanded={retryConfirmation} aria-busy={retrying||undefined} disabled={retryDisabled} onClick={onRetry}>{retrying?'Retrying…':'Retry'}</button>}
 {retryConfirmation&&<div className="a-input-retry-confirm" role="alert" onKeyDown={event=>{if(event.key==='Escape'&&!retryDisabled){event.preventDefault();event.stopPropagation();retryButton.current?.focus();onCancelRetry()}}}>
  <p>Start a new response to this message with the current settings. Completed actions are not undone and may be repeated.</p>
  <div className="a-dialog-actions"><button type="button" className="a-soft" disabled={retryDisabled} onClick={event=>{if(event.detail===0)retryButton.current?.focus();onCancelRetry()}}>Cancel</button>
   <button type="button" className="a-primary" data-action="message.edit" disabled={retryDisabled} onClick={onConfirmRetry}>{retrying?'Retrying…':'Retry message'}</button></div>
 </div>}</div>;
}
