import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {executionControl} from './conversation-execution.js';
import './conversation-execution.css';

export function ConversationExecution({session,act,disabled=false,showCancel=false,cancelDisabled=false,captureReturnFocus}){
 const control=executionControl(session),current=useRef(control),attempt=useRef(null),mounted=useRef(true),focusReturn=useRef(null);
 current.current=control;
 const [transport,setTransport]=useState(null);
 const visible=transport?.key===control?.key?transport:null;
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 useLayoutEffect(()=>{if(!control&&focusReturn.current){const restore=focusReturn.current;focusReturn.current=null;restore()}},[control?.key]);
 if(!control)return null;
 const pending=visible?.phase==='pending'||visible?.phase==='waiting';
 const unknown=visible?.phase==='unknown';
 const unavailable=disabled||control.disabled||pending;
 const verb=control.action==='conversation.pause'?'pause':'resume';
 async function run(event){
  if(unavailable||attempt.current?.key===control.key&&attempt.current.phase==='pending')return;
  focusReturn.current=captureReturnFocus?.(event.currentTarget);
  // A deliberate status check repeats the same durable command. The host only
  // observes an admitted/unknown command; it never resends native control.
  const saved=unknown?attempt.current:{key:control.key,id:crypto.randomUUID(),action:control.action,args:control.args};
  if(!saved||saved.key!==current.current?.key)return;
  const request={...saved,phase:'pending'};attempt.current=request;setTransport(request);
  try{
   const reply=await act(request.action,request.args,{id:request.id,feedback:false,propagateError:true});
   if(!mounted.current||current.current?.key!==request.key||attempt.current!==request)return;
   if(reply?.accepted!==true||reply.commandId!==request.id||reply.commandAction!==request.action
    ||reply.result?.sessionId!==session.id||reply.result?.generationId!==control.generationId
    ||reply.result?.interruptionRevision!==(session.interruptionRevision??0))throw Error('The original request could not be confirmed.');
   const phase=['unknown','superseded'].includes(reply.result.state)?'unknown':'waiting';
   attempt.current={...request,phase};setTransport(attempt.current);
  }catch{
   if(!mounted.current||current.current?.key!==request.key||attempt.current!==request)return;
   attempt.current={...request,phase:'unknown'};setTransport(attempt.current);
  }
 }
 const label=unknown?'Check status':pending?`Requesting ${verb}…`:control.label;
 return <div className="a-execution-control" data-part="execution-control">
  <button type="button" className="a-soft" data-action={control.action} aria-disabled={unavailable}
   aria-label={unknown?`Check ${verb} status`:label} title={unknown?'Inspect the original request without repeating it':control.state==='paused'?'Continue the same response':'Pause this response without cancelling it'}
   onFocus={event=>{focusReturn.current=captureReturnFocus?.(event.currentTarget)}} onClick={run}>{label}</button>
  {showCancel&&<button type="button" className="a-soft" data-action="conversation.stop" aria-label="Cancel response"
   disabled={cancelDisabled} onClick={()=>act('conversation.stop',{sessionId:session.id})}>Cancel</button>}
  <span role={unknown?'alert':'status'} aria-live="polite">{unknown?`Could not confirm ${verb}. Check its status or cancel the response.`:
   control.state==='paused'?'Paused. Resume to continue.':control.state==='pausing'?'Finishing the current step before pausing.':
   control.state==='resuming'?'Continuing the same response.':pending?`Waiting for ${verb} confirmation.`:''}</span>
 </div>;
}
