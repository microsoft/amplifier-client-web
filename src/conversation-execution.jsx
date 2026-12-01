import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {executionControl,matchesExecutionAttempt} from './conversation-execution.js';
import './conversation-execution.css';

export function ConversationExecution({session,act,disabled=false,showCancel=false,cancelDisabled=false,captureReturnFocus}){
 const control=executionControl(session),current=useRef(control),attempt=useRef(null),mounted=useRef(true),focusReturn=useRef(null);
 current.current=control;
 const [transport,setTransport]=useState(null);
 const visible=attempt.current===transport&&matchesExecutionAttempt(control,transport)?transport:null;
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 useLayoutEffect(()=>{
  const saved=attempt.current;
  if(!matchesExecutionAttempt(control,saved)){attempt.current=null;return}
  // Pause's epoch is minted by the host. Pin the first matching public
  // transition so a later epoch cannot inherit this command's status control.
  if(saved.action==='conversation.pause'&&control.state==='pausing'){
   saved.epoch=control.epoch;saved.projected=true;
  }
 },[control?.key]);
 useLayoutEffect(()=>{if(!control&&focusReturn.current){const restore=focusReturn.current;focusReturn.current=null;restore()}},[control?.key]);
 if(!control)return null;
 const pending=visible?.phase==='pending';
 const unknown=visible?.phase==='unknown';
 const observing=visible&&!pending;
 const unavailable=disabled||pending||control.disabled&&!observing;
 const verb=(visible?.action||control.action)==='conversation.pause'?'pause':'resume';
 async function run(event){
  if(unavailable||matchesExecutionAttempt(control,attempt.current)&&attempt.current.phase==='pending')return;
  focusReturn.current=captureReturnFocus?.(event.currentTarget);
  // A deliberate status check repeats the same durable command. The host only
  // observes an admitted/unknown command; it never resends native control.
  const saved=observing?attempt.current:{sourceKey:control.sourceKey,initialEpoch:control.epoch,
   id:crypto.randomUUID(),action:control.action,args:control.args};
  if(!matchesExecutionAttempt(current.current,saved))return;
  const request={...saved,phase:'pending'};attempt.current=request;setTransport(request);
  try{
   const reply=await act(request.action,request.args,{id:request.id,feedback:false,propagateError:true});
   if(!mounted.current||!matchesExecutionAttempt(current.current,request)||attempt.current!==request)return;
   if(reply?.accepted!==true||reply.commandId!==request.id||reply.commandAction!==request.action
    ||reply.result?.sessionId!==session.id||reply.result?.generationId!==control.generationId
    ||reply.result?.interruptionRevision!==(session.interruptionRevision??0)
    ||request.epoch&&reply.result.epoch!==request.epoch
    ||request.action==='conversation.resume'&&reply.result.epoch!==request.args.epoch)throw Error('The original request could not be confirmed.');
   const phase=reply.result.state==='unknown'?'unknown':reply.result.state==='superseded'?'superseded':reply.result.completed===true?'completed':'waiting';
   attempt.current={...request,epoch:reply.result.epoch||request.epoch,phase};setTransport(attempt.current);
  }catch{
   if(!mounted.current||!matchesExecutionAttempt(current.current,request)||attempt.current!==request)return;
   attempt.current={...request,phase:'unknown'};setTransport(attempt.current);
  }
 }
 const label=observing?'Check status':pending&&!control.disabled?`Requesting ${verb}…`:control.label;
 return <div className="a-execution-control" data-part="execution-control">
  <button type="button" className="a-soft" data-action={control.action} aria-disabled={unavailable}
   aria-label={observing?`Check ${verb} status`:label} title={observing?'Inspect the original request without repeating it':control.state==='paused'?'Continue the same response':'Pause this response without cancelling it'}
   onFocus={event=>{focusReturn.current=captureReturnFocus?.(event.currentTarget)}} onClick={run}>{label}</button>
  {showCancel&&<button type="button" className="a-soft" data-action="conversation.stop" aria-label="Cancel response"
   disabled={cancelDisabled} onClick={()=>act('conversation.stop',{sessionId:session.id})}>Cancel</button>}
  <span role={unknown?'alert':'status'} aria-live="polite">{unknown?`Could not confirm ${verb}. Check its status or cancel the response.`:
   visible?.phase==='superseded'?'This request is no longer current.':visible?.phase==='completed'?'Waiting for response status.':
   control.state==='pausing'?'Finishing the current step before pausing.':control.state==='resuming'?'Continuing the same response.':
   visible?`Waiting for ${verb} confirmation.`:control.state==='paused'?'Paused. Resume to continue.':''}</span>
 </div>;
}
