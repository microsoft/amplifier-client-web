import React,{useEffect,useRef,useState} from 'react';
import {McpInput} from './mcp-input.jsx';
import {taskInputState} from './mcp-task-input.js';
import './mcp-input.css';

const labels={working:'Working',running:'Working',queued:'Queued',pending:'Pending','input_required':'Needs your input','input-required':'Needs your input',completed:'Completed',failed:'Failed',cancelled:'Cancelled',interrupted:'Interrupted'};
const terminal=status=>['completed','failed','cancelled'].includes(status);
export function McpOperation({operation,serverName,act}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[receipt,setReceipt]=useState(null),[uncertain,setUncertain]=useState(false);
 const [errorOwner,setErrorOwner]=useState(null);
 const [watching,setWatching]=useState(false);
 const [cancelRequested,setCancelRequested]=useState(false);
 const flight=useRef(false),live=useRef(operation);live.current=operation;
 const mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 const task=operation.task,status=task?.status||operation.status,progress=operation.progress;
 const inputs=operation.pendingInputs||[operation.pendingInput].filter(Boolean);
 const inputIdentity=JSON.stringify(inputs.map(input=>[input.id,input.revision]));
 const taskInputs=taskInputState(operation,receipt);
 const unknown=uncertain||taskInputs.unresolved;
 const resuming=task?taskInputs.waiting||taskInputs.overlapping:receipt?.action==='smartTools.resume'&&receipt.inputIdentity===inputIdentity;
 const continuationReady=task?taskInputs.ready:operation.continuation?.status==='ready'||operation.continuation?.status==='input_required'&&inputs.length>0&&inputs.every(input=>input.mode==='url'&&['opened','pendingexternal','accepted','completed'].includes(input.status));
 const run=async action=>{
  const mutation=['smartTools.taskCancel','smartTools.taskUpdate','smartTools.taskRecover','smartTools.taskSubscribe','smartTools.resume'].includes(action);
  if(flight.current||mutation&&unknown&&action!=='smartTools.taskRecover')return;
  if(['smartTools.taskUpdate','smartTools.resume'].includes(action)&&
   (!continuationReady||resuming||task?.outcomeUnknown||terminal(status)||live.current.revision!==operation.revision))return;
  flight.current=true;setBusy(true);setError('');setErrorOwner(null);
  const identity=operation.id,revision=operation.revision;
  const attempt=action==='smartTools.taskUpdate'?{action,operationId:identity,taskId:task.taskId,serverId:operation.serverId,sessionId:operation.sessionId,revision,batch:taskInputs.batch}:null;
  if(attempt)setReceipt(attempt);
  try{
   const accepted=await act(action,{operationId:identity,...(mutation?{expectedRevision:revision}:{})},{propagateError:true});
   if(!mounted.current||live.current.id!==identity)return;
   if(accepted?.accepted!==true)throw Object.assign(Error('The request could not be confirmed. Check status; work will not be sent again.'),{unconfirmed:true});
   if(action==='smartTools.taskSubscribe')setWatching(true);
   else if(action==='smartTools.taskCancel')setCancelRequested(true);
   else if(action==='smartTools.taskUpdate')setReceipt(attempt);
   else if(action==='smartTools.resume')setReceipt({action,revision,inputIdentity});
  }catch(caught){if(mounted.current&&live.current.id===identity){
   const unconfirmed=caught.unconfirmed||caught.accepted!==false;
   if(attempt){
    const failed=unconfirmed?{...attempt,unknown:true}:null;
    setReceipt(failed);setErrorOwner(failed);
   }
   else if(mutation&&unconfirmed)setUncertain(true);
   setError(caught.message);
  }}
  finally{flight.current=false;if(mounted.current)setBusy(false);}
 };
 const cancellation=task?.cancelRequested||cancelRequested;
 const total=typeof progress?.total==='number'&&progress.total>0?progress.total:null;
 return <section className="a-mcp-task" aria-label="Tool work" data-operation-id={operation.id}>
  <h4>{operation.title||operation.target?.name||'Tool work'}</h4>
  <p role="status"><strong>{labels[status]||status||'Status unavailable'}</strong>{cancellation&&!terminal(status)&&' · Cancellation requested; work may still be running'}</p>
  {task?.statusMessage&&<p>{task.statusMessage}</p>}
  {task?.taskId&&<details><summary>Task details</summary><dl><dt>Task ID</dt><dd>{task.taskId}</dd>{task.lastUpdatedAt&&<><dt>Last updated</dt><dd>{task.lastUpdatedAt}</dd></>}</dl></details>}
  {progress&&<div aria-label="Tool progress">{total&&Number.isFinite(progress.progress)?<progress max={total} value={Math.min(total,Math.max(0,progress.progress))}/>:<progress/>}{progress.message&&<p>{progress.message}</p>}</div>}
  {inputs.map(input=><McpInput key={input.id} operation={{...operation,pendingInput:input}} serverName={serverName}/>)}
  {resuming&&<p role="status">Continuation requested. Waiting for the tool’s next update.</p>}
  <div className="a-dialog-actions">
   {task&&<button type="button" className="a-link" disabled={busy} onClick={()=>run('smartTools.taskGet')}>Check status</button>}
   {task&&!terminal(status)&&<button type="button" className="a-link" disabled={busy||watching||unknown} onClick={()=>run('smartTools.taskSubscribe')}>{watching?'Watching task updates':'Watch task updates'}</button>}
   {task&&terminal(status)&&<button type="button" className="a-soft" disabled={busy} onClick={()=>run('smartTools.taskResult')}>Get result</button>}
   {task&&!terminal(status)&&<button type="button" className="a-soft" disabled={!!(busy||cancellation||unknown||task.outcomeUnknown)} onClick={()=>run('smartTools.taskCancel')}>Cancel tool work</button>}
   {task&&(unknown||operation.continuation?.status==='interrupted'||task.outcomeUnknown)&&<button type="button" className="a-soft" disabled={busy} onClick={()=>run('smartTools.taskRecover')}>Recover task status</button>}
   {!terminal(status)&&continuationReady&&<button type="button" className="a-primary" disabled={!!(busy||resuming||unknown||task?.outcomeUnknown)} onClick={()=>run(task?'smartTools.taskUpdate':'smartTools.resume')}>Continue tool work</button>}
  </div>
  {!!operation.events?.length&&<details><summary>Tool activity</summary><ol className="a-mcp-task-events">{operation.events.map((event,index)=><li key={event.id||index}>{event.message||labels[event.status]||event.status||event.type}</li>)}</ol></details>}
  {error&&!(errorOwner&&errorOwner===receipt&&taskInputs.acknowledged&&!taskInputs.unresolved)&&<p role="alert">{error}</p>}
  {task?.outcomeUnknown&&<p role="status">The last task update has an unknown outcome. Recover its status before sending more work.</p>}
  {operation.result&&terminal(status)&&<details><summary>Tool result{operation.result.isError?' — tool reported an error':''}</summary><pre className="a-wrap">{JSON.stringify(operation.result,null,2).slice(0,24000)}</pre></details>}
 </section>;
}

export function McpOperations({operations=[],servers=[],sessionId,act}){
 const rows=(Array.isArray(operations)?operations:Object.values(operations||{})).filter(operation=>(operation.pendingInput||operation.pendingInputs?.length||operation.task||operation.continuation)&&(!operation.sessionId||operation.sessionId===sessionId));
 const connections=Array.isArray(servers)?servers:Object.values(servers||{});
 if(!rows.length)return null;
 return <section aria-label="Tool work needing attention">{rows.map(operation=><McpOperation key={operation.id} operation={operation} serverName={connections.find(server=>server.id===operation.serverId)?.name} act={act}/>)}</section>;
}