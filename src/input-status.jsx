import React,{useRef,useState} from 'react';
import {inputStatus,statusLabel} from './input-status.js';
import {messageTime} from './message-time';
import {ConversationFailure} from './conversation-controls';
import {openProblemReport} from './feedback';

export function InputStatus({message,act,sessionId,state}){
 const status=inputStatus(message);
 const [reporting,setReporting]=useState(false),[reportError,setReportError]=useState(''),reportFlight=useRef(false);
 // Delivery owns its single pending indicator and recovery controls. Successful
 // or non-actionable execution observations stay in host evidence, not each
 // message's ordinary UI. An execution unknown is not a delivery failure.
 if(!status||status.phase!=='failed')return null;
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
 const label=statusLabel(status);
 const observed=messageTime(status.startedAt||status.updatedAt);
 return <details className="a-input-status" data-input-phase={status.phase}>
  <summary>
  {/* A nested status role excludes its text from Chromium's summary name. */}
  <span aria-live="polite" aria-atomic="true">{label}</span>
  {observed&&<time dateTime={observed.iso} aria-label={`Status observed ${observed.full}`}> · {observed.text}</time>}
  </summary>
  <span className="a-input-status-detail">{status.reason&&<>{status.reason} </>}Status is based on observed events for this exact input.</span>
  {status.phase==='failed'&&status.failure&&<ConversationFailure session={{}} failure={status.failure}/>}
  {status.phase==='failed'&&act&&<><button type="button" className="a-link" data-action="view.update" disabled={reporting||!canReport} onClick={report}>{reporting?'Opening report…':'Report this problem'}</button>{!canReport&&<p className="a-caption">{state?.view?.feedbackDraft?.pending?'Finish checking the existing report before starting another.':'This saved request has no exact report reference. Its recorded details remain available above.'}</p>}{reportError&&<p role="alert">{reportError}</p>}</>}
 </details>;
}