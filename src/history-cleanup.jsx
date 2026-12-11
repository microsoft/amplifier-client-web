import {viewStorage} from './view-storage.js';
import React,{useEffect,useRef,useState} from 'react';
import {request} from './api';

export async function readCleanupCompletion(id){
 const path='/managementResults/'+id.replaceAll('~','~0').replaceAll('/','~1');
 const result=await request('/api/state/detail?'+new URLSearchParams({path,limit:'2'}));
 if(result.path!==path||result.type!=='object'||result.nextOffset!==null)return null;
 const value=Object.fromEntries((result.items||[]).map(item=>[item.key,item.value]));
 return ['ready','error'].includes(value.phase)?value:null;
}

// A review belongs to the exact completed preview requested by this component.
// Shared/late snapshots and matching old criteria are not a fresh review.
const journalPrefix='amplifier.history-cleanup.pending.v1:';
const recoveryChanges=new EventTarget();
function readPending(key){
 try{
  const text=viewStorage.getItem(key);
  if(!text)return null;
  const value=JSON.parse(text);
  return value?.apply===true&&typeof value.commandId==='string'&&value.commandId&&typeof value.host==='string'&&typeof value.account==='string'?value:{unreadable:true,apply:true};
 }catch{return {unreadable:true,apply:true}}
}
function clearReference(key,commandId,notify=false){
 const retained=readPending(key);
 if(retained&&retained.commandId!==commandId)return;
 viewStorage.removeItem(key);
 if(viewStorage.getItem(key))throw Error('Could not clear the cleanup recovery reference. Check status again; cleanup will not be repeated.');
 if(notify)recoveryChanges.dispatchEvent(new Event('change'));
}
export function HistoryCleanup(props){
 const {state}=props,account=state.client?.historyScope||'',host=state.client?.hostInstanceId||'';
 return <CleanupReview key={JSON.stringify([account,host])} {...props} account={account} host={host}/>;
}
function CleanupReview({state,act,readCompletion=readCleanupCompletion,account,host}){
 const journalKey=journalPrefix+account;
 const draft=state.view?.maintenanceDraft||{},days=draft.cleanupDays??30,purge=!!draft.purge;
 const [review,setReview]=useState(null),[pending,setPending]=useState(()=>readPending(journalKey)),[error,setError]=useState(''),[notice,setNotice]=useState(''),[badInput,setBadInput]=useState(false);
 const flight=useRef(false),version=useRef(0),requestKey=useRef(0),alive=useRef(true),selected=state.selectedSessionId||null;
 const currentPending=useRef(pending);currentPending.current=pending;
 const [checking,setChecking]=useState(null),checkingOwner=useRef(null);
 const operation=state.actionStatus?.['history.cleanup'];
 const valid=!badInput&&Number.isSafeInteger(days)&&days>=1;
 const sourceReady=!!account&&!!host;
 const pendingSource=!!pending&&!pending.unreadable&&pending.account===account&&pending.host===host;
 const matching=review&&review.days===days&&review.purge===purge&&review.selected===selected;
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;version.current++}},[]);
 useEffect(()=>{
  const refresh=()=>{
   const current=currentPending.current;
   if(current?.apply&&!readPending(journalKey)){
    currentPending.current=null;flight.current=false;setPending(null);
    setError('The earlier cleanup request was refused before admission. Request a new preview before another cleanup.');
   }
  };
  recoveryChanges.addEventListener('change',refresh);
  refresh(); // Reconcile a refusal received between the initial read and subscription.
  return()=>recoveryChanges.removeEventListener('change',refresh);
 },[journalKey]);
 useEffect(()=>{version.current++;setReview(null)},[days,purge,selected]);
 const edit=patch=>{
  version.current++;setReview(null);setNotice('');setError('');
  act('view.update',{patch:{maintenanceDraft:{...draft,...patch}}});
 };
 const clearPending=(commandId=pending?.commandId)=>{
  // Retention failure stays fenced; a settled read can be checked again without
  // repeating cleanup if browser storage cannot yet remove its reference.
  clearReference(journalKey,commandId);
  currentPending.current=null;flight.current=false;setPending(null);
 };
 useEffect(()=>{
  if(!pending?.commandId||!pendingSource||operation?.commandId!==pending.commandId||!['ready','error'].includes(operation.phase))return;
  if(pending.apply){try{clearPending()}catch(error){setError(error.message);return}}
  else{currentPending.current=null;flight.current=false;setPending(null)}
  setChecking(current=>current===pending.commandId?null:current);
  setError('');
  if(operation.phase==='error'){setError((operation.error||'Cleanup did not finish.')+(pending.apply?' Cleanup may be partial. Review the current conversation list before requesting a new preview.':''));return}
  if(operation.phase!=='ready')return;
  if(pending.apply){setNotice('Conversation cleanup finished. Shared CLI history and workspace files were kept.');return}
  if(pending.version!==version.current)return;
  const preview=state.cleanupPreview;
  if(!preview||preview.applied||preview.days!==pending.days||preview.purge!==pending.purge||typeof preview.confirmationToken!=='string'||!preview.confirmationToken||!Array.isArray(preview.sessions)){
   setError('The cleanup preview could not be confirmed. Request a new preview; nothing was cleaned up.');return;
  }
  setReview({...preview,selected:pending.selected});
  setNotice(`${preview.sessions.length} inactive conversations eligible. Your selected conversation is kept.`);
 },[operation?.commandId,operation?.phase,pending,state.cleanupPreview,pendingSource]);
 async function run(apply=false){
  if(flight.current||pending||!sourceReady||!valid||apply&&!matching)return;
  // Another mounted Settings surface may already have submitted an apply.
  const retained=readPending(journalKey);
  if(retained){setPending(retained);setReview(null);return}
  flight.current=true;setError('');setNotice('');
  const request={days,purge,selected,version:version.current,key:++requestKey.current,apply,commandId:crypto.randomUUID(),account,host};
  const token=apply?review.confirmationToken:null;
  if(apply){
   // Save identity only, before dispatch. No token, title, payload or queued
   // command is persisted, and no mutation is replayed from this reference.
   try{
    const encoded=JSON.stringify({commandId:request.commandId,apply:true,account,host});
    viewStorage.setItem(journalKey,encoded);
    if(viewStorage.getItem(journalKey)!==encoded)throw Error('Recovery reference was not saved.');
   }catch{flight.current=false;setError('This browser could not save a cleanup recovery reference. Nothing was submitted. Enable session storage and try again.');return}
  }
  currentPending.current=request;setReview(null);setPending(request);
  try{
   const receipt=await act('history.cleanup',{days,purge,...(apply?{apply:true,confirmationToken:token}:{})},{id:request.commandId,propagateError:true});
   if(receipt?.accepted===false)throw Object.assign(Error(receipt.error||'Cleanup was not accepted.'),{accepted:false});
   if(!alive.current||currentPending.current!==request)return;
   if(receipt?.accepted!==true||receipt.operationId!==request.commandId)throw Error('The cleanup acknowledgement could not be confirmed.');
  }catch(error){
   if(error.accepted===false&&apply&&!alive.current){try{clearReference(journalKey,request.commandId,true)}catch{}}
   if(alive.current&&currentPending.current===request){
   if(error.accepted===false){try{if(apply)clearPending(request.commandId);else{currentPending.current=null;flight.current=false;setPending(null)}setError(error.message)}catch(error){setError(error.message)}}
   else setError('The cleanup outcome is not confirmed. Check cleanup status; cleanup will not be repeated.');
  }}
 }
 async function checkStatus(){
  if(!pending?.commandId||!pendingSource||checking===pending.commandId)return;
  const current=pending,attempt={commandId:pending.commandId};checkingOwner.current=attempt;setChecking(current.commandId);setError('');
  try{
   const completion=await readCompletion(current.commandId);
   if(!alive.current||currentPending.current!==current)return;
   if(!completion||!['ready','error'].includes(completion.phase)){setError('The cleanup request is not yet confirmed. Check status again; do not repeat cleanup.');return}
   if(current.apply)clearPending();else{currentPending.current=null;flight.current=false;setPending(null)}
   if(completion.phase==='error')setError((completion.error||'Cleanup did not finish.')+(current.apply?' Cleanup may be partial. Review the current conversation list before requesting a new preview.':''));
   else if(current.apply)setNotice('Conversation cleanup finished. Shared CLI history and workspace files were kept.');
   else setNotice('The earlier preview finished. Request a new preview to review the current selection.');
  }catch{if(alive.current&&currentPending.current===current)setError('Could not check this cleanup request. Check status again; cleanup was not repeated.')}
  finally{if(alive.current&&checkingOwner.current===attempt){checkingOwner.current=null;setChecking(null)}}
 }
 function dismissPreview(){
  if(pending?.apply)return;
  version.current++;requestKey.current++;currentPending.current=null;flight.current=false;setPending(null);setReview(null);setNotice('Preview dismissed. Nothing was cleaned up.');
 }
 return <section aria-label="Conversation cleanup">
  <h4>Clean up old conversations</h4>
  {!sourceReady&&<p role="status">Waiting for this host and account before cleanup is available.</p>}
  {pending&&(!pendingSource||pending.unreadable)&&<p role="alert">An unfinished cleanup reference belongs to another host or could not be read. No new cleanup will be submitted. Return to its original host and account to check the outcome.</p>}
  <label htmlFor="history-cleanup-days">Older than (days)</label>
  <input id="history-cleanup-days" type="number" min="1" step="1" value={days} aria-invalid={!valid||undefined} aria-describedby={!valid?'history-cleanup-days-error':undefined} data-action="view.update" onInput={event=>setBadInput(!!event.target.validity?.badInput)} onChange={event=>{setBadInput(!!event.target.validity?.badInput);edit({cleanupDays:event.target.value===''?'':Number(event.target.value)})}}/>
  {!valid&&<p id="history-cleanup-days-error" role="alert">Enter a whole number of days, at least 1. Your entry is kept.</p>}
  <label><input type="checkbox" data-action="view.update" checked={purge} onChange={event=>edit({purge:event.target.checked})}/>Also remove retained legacy app files (shared CLI history is kept)</label>
  <button type="button" className="a-soft" disabled={!!pending||!sourceReady||!valid} aria-busy={!!pending||undefined} data-action="history.cleanup" onClick={()=>run()}>Preview cleanup</button>
  {matching&&<div className="a-selection-card"><ul>{review.sessions.map(row=><li key={row.id}>{row.title||'Untitled conversation'}</li>)}</ul><p className="a-caption">Only this reviewed selection can be cleaned up. Changed conversations require a new preview. Workspace files and shared CLI history are kept.</p><button type="button" className="a-soft a-danger" disabled={!!pending||!review.sessions.length} data-action="history.cleanup" onClick={()=>run(true)}>Clean up these conversations</button></div>}
  {pending&&<p role="status">{pending.apply?'Cleaning up the reviewed conversations…':'Checking eligible conversations…'}</p>}
  {pending?.commandId&&<button type="button" className="a-soft" disabled={checking===pending.commandId||!pendingSource} onClick={checkStatus}>Check cleanup status</button>}
  {pending&&!pending.apply&&<button type="button" className="a-link" onClick={dismissPreview}>Dismiss preview</button>}
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 </section>;
}