import React from 'react';
import {ArrowUpCircle} from 'lucide-react';
import './updates.css';

// The host owns admission and replacement. This control retains the rendered
// target, and never turns a missing reply into permission to submit it again.
export const UpdateActionContext=React.createContext(null);
export function useUpdateAction({updates,act}){
 const action=updates.updateAction, target=action?.target;
 const key=JSON.stringify(target||null);
 const observation=JSON.stringify([key,action?.phase,action?.requestId]);
 const gesture=JSON.stringify([observation,action?.canApply,action?.canWait,action?.canSuspend,action?.canCancelWait,action?.cancelTarget]);
 const [request,setRequest]=React.useState(null),[error,setError]=React.useState('');
 const current=React.useRef(null),pending=React.useRef(null);
 React.useLayoutEffect(()=>{
  pending.current=null;setRequest(null);setError('');
  return()=>{current.current=null;pending.current=null};
 },[observation]);
 React.useLayoutEffect(()=>{current.current={observation,gesture}});
 const exact=()=>current.current?.gesture===gesture;
 async function submit(kind){
  if(!target||!exact()||pending.current)return;
  if(kind==='cancel'?!action.canCancelWait:kind==='suspend'?!action.canSuspend:!(action.canApply||action.canWait))return;
  const owned={key:observation,kind,status:'pending'};pending.current=owned;setRequest(owned);setError('');
  const stillCurrent=()=>current.current?.observation===observation&&pending.current===owned;
  const unknown=()=>{setRequest({...owned,status:'unknown'});setError('The update request outcome is unknown. Its current status must be confirmed before another request.');};
  try{
   const method=kind==='cancel'?'updates.cancelWait':kind==='suspend'?'updates.safeResume':'updates.waitForIdle';
   const args=kind==='cancel'?{...action.cancelTarget}:{...target};
   const result=await act(method,args,{propagateError:true});
   if(!stillCurrent())return;
   if(result?.accepted===false){pending.current=null;setRequest(null);setError(result.error||'The update changed. Review its current status.');return}
   if(result?.accepted===true&&typeof result.requestId==='string'&&result.requestId){setRequest({...owned,status:'accepted'})}else unknown();
  }catch(failure){
   if(!stillCurrent())return;
   if(failure?.accepted===false){pending.current=null;setRequest(null);setError(failure.message||'The update was not accepted.');return}
   unknown();
  }
 }
 return {action,target,observation,request,error,exact,submit};
}

// App keeps the current request while this Settings control is closed. A
// reopened view observes it; closing a page is never permission to replay.
export function UpdateAction({continuation=false,embedded=false}){
 const operation=React.useContext(UpdateActionContext);
 const [open,setOpen]=React.useState(false),dialog=React.useRef(null);
 const title=React.useId(),description=React.useId();
 React.useLayoutEffect(()=>{setOpen(false)},[operation?.observation]);
 React.useEffect(()=>{if(operation?.request?.status==='accepted')setOpen(false)},[operation?.request]);
 React.useEffect(()=>{
  const node=dialog.current;
  if(open)node?.showModal?.();
  return()=>{if(node?.open)node.close()};
 },[open]);
 if(!operation?.target||operation.action.phase==='unavailable')return null;
 const {action,request,error,exact,submit}=operation;
 const close=()=>{dialog.current?.close?.();setOpen(false)}; // Closing never cancels accepted work.
 const waiting=action.phase==='waiting',applying=action.phase==='applying';
 // The native control owns the idle Update gesture. Keep the existing choices
 // when current work needs a decision, and keep every accepted/unknown result.
 if(continuation&&action.canApply&&!waiting&&!applying&&!request&&!error)return null;
 const status=request?.status==='unknown'?'Update status needs checking':applying?'Finishing update…':waiting?'Waiting for current work':request?'Update requested…':'Update ready';
 const activate=()=>{if(!exact())return;if(action.canApply&&!request)void submit('wait');else setOpen(true)};
 const quietStatus=embedded&&!request&&!error&&(waiting||applying);
 const visuallyEmpty=quietStatus&&!action.canCancelWait;
 return <div className={visuallyEmpty?'a-update-action a-update-action-sr-only':embedded?'a-update-action a-update-action-inline':'a-update-action'} data-part="update-action">
   {waiting||applying||request?<p role="status" className={quietStatus?'a-sr-only':undefined}>{status}</p>:<button type="button" className={continuation?'a-soft':'a-primary'} onClick={activate}><ArrowUpCircle aria-hidden="true"/>{continuation?'Choose when to restart…':'Update Amplifier'}</button>}
   {waiting&&!embedded&&<p className="a-caption">Current work can finish. New work can start after the update. You can close this view.</p>}
   {action.canCancelWait&&<button type="button" className="a-soft" disabled={!!request} data-action="updates.cancelWait" onClick={()=>submit('cancel')}>Cancel update</button>}
   {error&&<p role="alert">{error}</p>}
  {open&&<dialog ref={dialog} className="a-update-choice" aria-labelledby={title} aria-describedby={description}
   onCancel={event=>{event.preventDefault();close()}} onClose={()=>setOpen(false)}
   onKeyDown={event=>{event.stopPropagation();if(event.repeat&&(event.key==='Enter'||event.key===' '))event.preventDefault()}}>
   <h2 id={title}>{waiting?'Update when idle':request?.status==='unknown'?'Check update status':'Finish updating Amplifier'}</h2>
   <p id={description}>{waiting?'Current work can finish. New work can start after the update.':applying?'The update is finishing. This view can be closed.':'Amplifier needs to restart to finish this update. Your chats and settings stay.'}</p>
   {!waiting&&!applying&&!request&&<p>Choose when to continue. Waiting lets current work finish and prevents new work from starting.</p>}
   <div className="a-dialog-actions">
    {!waiting&&!applying&&action.canWait&&<button type="button" className="a-primary" autoFocus disabled={!!request} data-action="updates.waitForIdle" onClick={()=>submit('wait')}>Update when idle</button>}
    {!waiting&&!applying&&action.canSuspend&&<button type="button" className="a-soft" disabled={!!request} data-action="updates.safeResume" onClick={()=>submit('suspend')}>Suspend and update</button>}
    {action.canCancelWait&&<button type="button" className="a-soft" disabled={!!request} data-action="updates.cancelWait" onClick={()=>submit('cancel')}>Cancel update</button>}
    <button type="button" className="a-soft" onClick={close}>{waiting||applying||request?'Close':'Cancel'}</button>
   </div>
   {action.canSuspend&&!waiting&&!applying&&<p className="a-caption">Suspend saves progress between steps and resumes that work after the update.</p>}
   {error&&<p role="alert">{error}</p>}
  </dialog>}
 </div>;
}

export function UpdateBlockers({updates,act}){
 const blockers=updates.blockers||[];
 if(!blockers.length)return null;
 return <details className="a-update-work" data-part="update-blockers">
  <summary>View work delaying the update</summary>
  <ul>{blockers.map((item,index)=><li key={index}>{item.label}{item.sessionId&&<> — <button type="button" className="a-link" data-action="session.select" onClick={async()=>{const result=await act('session.select',{id:item.sessionId});if(result&&result.accepted!==false)await act('view.update',{patch:{panel:null,workSurface:'chat'}})}}>{item.title||'Open conversation'}</button></>}</li>)}</ul>
 </details>;
}

export function SafeUpdate({updates}){
 const state=updates.safeUpdateStatus;
 if(state){
  const label=state.phase==='releasing'?'Resuming work':state.appReady?'Waiting for required components':state.phase==='waiting'?
   (state.waiting?`Waiting for ${state.waiting} ${state.waiting===1?'chat':'chats'} to finish`:'Preparing to restart'):
   'Restarting Amplifier';
  return <p role="status">{label}{state.queued>0&&` · ${state.queued} ${state.queued===1?'message':'messages'} queued`}</p>;
 }
 return null;
}

export function UpdateRestart({updates,act}){
 const target=updates.forceRestartTarget?{...updates.forceRestartTarget}:null;
 const key=JSON.stringify(target||null);
 const [request,setRequest]=React.useState(null),[error,setError]=React.useState('');
 const currentKey=React.useRef(null),pending=React.useRef(null);
 const description=React.useId();
 const version=updates.pendingApp?.latest?.replace(/^v/,'');
 const latest=updates.application?.latest?.replace(/^v/,'');
 React.useLayoutEffect(()=>{
  currentKey.current=key;pending.current=null;setRequest(null);setError('');
  return ()=>{currentKey.current=null;pending.current=null};
 },[key]);
 React.useEffect(()=>{
  const result=updates.forceRestartResult;
  if(request?.key===key&&currentKey.current===key&&request?.id&&result?.requestId===request.id&&result.status==='rejected'){
   pending.current=null;setError(result.detail||'The restart was not accepted. Review the current update.');setRequest(null);
  }
 },[request,key,updates.forceRestartResult]);
 const restart=async()=>{
  // Bind the gesture to the rendered target, not a target reread after a click.
  // The ref also fences repeated events before React commits the busy state.
  if(!target||currentKey.current!==key||pending.current)return;
  const attempt={key,status:'pending'};
  pending.current=attempt;setRequest(attempt);setError('');
  const current=()=>currentKey.current===key&&pending.current===attempt;
  const refused=detail=>{pending.current=null;setRequest(null);setError(detail||'The restart was not accepted. Review the current update.')};
  const unknown=()=>{setRequest({...attempt,status:'unknown'});setError('Restart outcome is unknown. Check update status before taking another action.')};
  try{
   const result=await act('updates.forceRestart',{...target,confirm:true},{propagateError:true});
   if(!current())return;
   if(result?.accepted===false){refused(result.error);return}
   if(result?.accepted===true&&typeof result.requestId==='string'&&result.requestId){
    setRequest({...attempt,id:result.requestId,status:'accepted'});
   }else unknown();
  }catch(error){
   if(!current())return;
   if(error?.accepted===false){refused(error.message);return}
   // A lost response is not a refusal. Do not unlock the same target for replay.
   unknown();
  }
 };
 if(!target)return null;
 return <div className="a-update-force-restart">
  <div id={description}>
   <p>{version?`Restart into prepared Amplifier ${version}.`:'Restart into the prepared update.'}</p>
   {latest&&version&&latest!==version&&<p className="a-caption">Amplifier {latest} is available, but this action uses the prepared version above. Wait for the newer release to finish preparing to use it instead.</p>}
   <p>Running chats, workers, tools, and calls will be interrupted. Saved history and drafts will be kept; interrupted work will not be replayed automatically.</p>
   <p className="a-caption">You can wait for work to finish instead.</p>
  </div>
  <button type="button" className="a-soft" data-action="updates.forceRestart" aria-describedby={description} disabled={!!request} onClick={restart}>{request?.status==='unknown'?'Restart outcome unknown':request?'Restart requested…':'Interrupt work and restart'}</button>
  {error&&<p role="alert">{error}</p>}
 </div>;
}
