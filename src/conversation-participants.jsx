import React,{useEffect,useRef,useState} from 'react';
import {conversationParticipants,hasNativeParticipant,nativeParticipantStatus} from './external-participants';
import {ownershipState} from './ownership';

const BUSY_STATUSES=new Set(['working','starting','stopping','pausing','resuming','paused']);

function currentRoster(session){
 const explicit=conversationParticipants(session);
 if(explicit.length)return explicit;
 if(hasNativeParticipant(session)){
  return [{id:'local',kind:'native-amplifier',label:'Amplifier',status:nativeParticipantStatus(session)}];
 }
 return [];
}

function isEditableRoot(session,state){
 if(!session?.id)return false;
 if(session.sessionKind&&session.sessionKind!=='root')return false;
 const archived=Boolean(session.archived||state?.conversationOrganization?.archived?.[session.id]);
 if(archived||session.historyReadOnlyReason)return false;
 if(ownershipState(session).blocked)return false;
 return true;
}

function ParticipantRow({row,canRemove,disabled,onRemove}){
 const label=row.label||row.id;
 const isNative=row.kind==='native-amplifier';
 return <li data-participant-id={row.id}>
  <span className="a-chat-participant-name">
   <strong>{label}</strong>
   <small>{isNative?'Amplifier':'External agent'}</small>
  </span>
  {canRemove&&<button
   type="button"
   className="a-soft"
   data-action="conversation.participants.remove"
   aria-label={`Remove ${label}`}
   disabled={disabled}
   onClick={()=>onRemove(row.id,label)}
  >Remove</button>}
 </li>;
}

function AddExternalControls({catalog,catalogReady,availableExternal,selectedId,disabled,mutating,hasNative,onSelect,onAdd,onRetry}){
 if(!catalogReady||catalog.loading)return <div className="a-chat-participants-add"><p className="a-caption" role="status">Loading external agents…</p></div>;
 if(catalog.error){
  return <div className="a-chat-participants-add">
   <p role="alert">{catalog.error} <button type="button" className="a-link" disabled={mutating} onClick={onRetry}>Retry</button></p>
  </div>;
 }
 if(!availableExternal.length){
  if(hasNative&&!(catalog.agents||[]).length){
   return <div className="a-chat-participants-add"><p className="a-caption">No external agents configured yet.</p></div>;
  }
  return null;
 }
 const chosen=availableExternal.find(agent=>agent.id===selectedId);
 return <div className="a-chat-participants-add">
  <label>
   Add external agent
   <select
    value={selectedId}
    disabled={disabled}
    onChange={event=>onSelect(event.target.value)}
   >
    {availableExternal.map(agent=><option key={agent.id} value={agent.id}>{agent.label||agent.id}</option>)}
   </select>
  </label>
  <button
   type="button"
   className="a-soft"
   data-action="conversation.participants.add"
   disabled={disabled||!selectedId}
   onClick={()=>onAdd(selectedId,chosen?.label||selectedId)}
  >Add agent</button>
  <p className="a-caption">New agents only see messages sent after they join.</p>
 </div>;
}

export function ConversationParticipants({session,state,act}){
 const roster=currentRoster(session);
 const hasNative=hasNativeParticipant(session);
 const hasReservedLocalExternal=roster.some(row=>row.kind!=='native-amplifier'&&row.id==='local');
 const editable=isEditableRoot(session,state);
 const isManaged=session?.location?.kind==='managed';
 const hasWorkspace=typeof session?.workspace==='string'&&session.workspace.trim().length>0;
 const canAddExternal=editable&&!isManaged&&hasWorkspace;
 const busySession=BUSY_STATUSES.has(session?.status)||Boolean(session?.configurationBusy)||Boolean(session?.pendingConfiguration);
 const hostKey=state?.client?.hostInstanceId||'';

 const [open,setOpen]=useState(false);
 const [catalog,setCatalog]=useState({key:'',loading:false,agents:[],error:''});
 const [retry,setRetry]=useState(0);
 const [selectedId,setSelectedId]=useState('');
 const [mutating,setMutating]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const alive=useRef(true);
 const inFlight=useRef(false);
 const generation=useRef(0);
 const actRef=useRef(act);
 actRef.current=act;

 useEffect(()=>{
  alive.current=true;
  inFlight.current=false;
  setMutating(false);
  setError('');
  setNotice('');
  setSelectedId('');
  return()=>{alive.current=false;inFlight.current=false;generation.current++};
 },[session?.id]);

 const catalogKey=JSON.stringify([hostKey,retry]);
 useEffect(()=>{
  if(!open||!canAddExternal)return;
  if(catalog.key===catalogKey&&!catalog.loading&&!catalog.error)return;
  let active=true;
  setCatalog({key:catalogKey,loading:true,agents:[],error:''});
  Promise.resolve().then(()=>actRef.current('externalAgents.list',{})).then(response=>{
   if(!active||!alive.current)return;
   if(response?.accepted!==true||!Array.isArray(response.result?.agents)){
    throw Error(response?.error||'Could not load external agents.');
   }
   setCatalog({key:catalogKey,loading:false,agents:response.result.agents,error:''});
  }).catch(err=>{
   if(active&&alive.current){
    setCatalog({key:catalogKey,loading:false,agents:[],error:err?.message||'Could not load external agents.'});
   }
  });
  return()=>{active=false};
 },[open,canAddExternal,catalogKey]);

 if(!session?.id||!roster.length)return null;

 const memberIds=new Set(roster.map(row=>row.id));
 const availableExternal=(catalog.agents||[]).filter(agent=>agent?.id&&agent.id!=='local'&&!memberIds.has(agent.id));
 const effectiveSelected=availableExternal.some(agent=>agent.id===selectedId)?selectedId:(availableExternal[0]?.id||'');
 const controlsDisabled=!editable||busySession||mutating;

 async function runMutation(action,args,successText){
  if(controlsDisabled||inFlight.current)return;
  const current=++generation.current;
  inFlight.current=true;
  setMutating(true);
  setError('');
  setNotice('');
  try{
   const response=await actRef.current(action,args);
   if(!alive.current||current!==generation.current)return;
   if(response?.accepted!==true)throw Error(response?.error||'Could not update conversation participants.');
   setNotice(successText);
  }catch(err){
   if(alive.current&&current===generation.current)setError(err?.message||'Could not update conversation participants.');
  }finally{
   if(current===generation.current){
    inFlight.current=false;
    if(alive.current)setMutating(false);
   }
  }
 }

 return <details className="a-chat-participants" open={open} onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary>Participants ({roster.length})</summary>
  <ul className="a-chat-participants-list">
   {roster.map(row=><ParticipantRow
    key={row.id}
    row={row}
    canRemove={roster.length>1&&editable}
    disabled={controlsDisabled}
    onRemove={(participantId,label)=>runMutation('conversation.participants.remove',{sessionId:session.id,participantId},`Removed ${label}.`)}
   />)}
  </ul>
  {editable&&busySession&&<p className="a-caption" role="status">Wait for active work to finish before changing participants.</p>}
  {editable&&!hasNative&&!hasReservedLocalExternal&&<div className="a-chat-participants-add">
   <button
    type="button"
    className="a-soft"
    data-action="conversation.participants.add"
    disabled={controlsDisabled}
    onClick={()=>runMutation('conversation.participants.add',{sessionId:session.id,includeLocalAgent:true},'Added Amplifier.')}
   >Add Amplifier</button>
  </div>}
  {editable&&isManaged&&<p className="a-caption">Promote this chat to a workspace to add external agents.</p>}
  {editable&&!isManaged&&!hasWorkspace&&<p className="a-caption">Choose a workspace to add external agents.</p>}
  {canAddExternal&&<AddExternalControls
   catalog={catalog}
   catalogReady={catalog.key===catalogKey}
   availableExternal={availableExternal}
   selectedId={effectiveSelected}
   disabled={controlsDisabled}
   mutating={mutating}
   hasNative={hasNative}
   onSelect={setSelectedId}
   onAdd={(externalAgentId,label)=>runMutation('conversation.participants.add',{sessionId:session.id,externalAgentId},`Added ${label}.`)}
   onRetry={()=>setRetry(v=>v+1)}
  />}
  {notice&&<p className="a-caption" role="status">{notice}</p>}
  {error&&<p role="alert">{error}</p>}
 </details>;
}
