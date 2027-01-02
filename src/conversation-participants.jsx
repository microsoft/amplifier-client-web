import React,{useEffect,useRef,useState} from 'react';
import {conversationParticipants,hasNativeParticipant,nativeParticipantStatus} from './external-participants';
import {ownershipState} from './ownership';

const BUSY_STATUSES=new Set(['working','starting','stopping','pausing','resuming','paused']);

export function currentParticipantRoster(session){
 const explicit=conversationParticipants(session);
 if(explicit.length)return explicit;
 if(hasNativeParticipant(session)){
  return [{id:'local',kind:'native-amplifier',label:'Amplifier',status:nativeParticipantStatus(session)}];
 }
 return [];
}

export function isEditableParticipantRoot(session,state){
 if(!session?.id)return false;
 if(session.sessionKind&&session.sessionKind!=='root')return false;
 const archived=Boolean(session.archived||state?.conversationOrganization?.archived?.[session.id]);
 if(archived||session.historyReadOnlyReason)return false;
 if(ownershipState(session).blocked)return false;
 return true;
}

export function useConversationParticipants({session,state,act,active=false}){
 const roster=currentParticipantRoster(session);
 const hasNative=hasNativeParticipant(session);
 const hasReservedLocalExternal=roster.some(row=>row.kind!=='native-amplifier'&&row.id==='local');
 const editable=isEditableParticipantRoot(session,state);
 const isManaged=session?.location?.kind==='managed';
 const hasWorkspace=typeof session?.workspace==='string'&&session.workspace.trim().length>0;
 const canAddExternal=editable&&!isManaged&&hasWorkspace;
 const busySession=BUSY_STATUSES.has(session?.status)||Boolean(session?.configurationBusy)||Boolean(session?.pendingConfiguration);
 const hostKey=state?.client?.hostInstanceId||'';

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
  if(!active||!canAddExternal)return;
  if(catalog.key===catalogKey&&!catalog.loading&&!catalog.error)return;
  let currentFetch=true;
  setCatalog({key:catalogKey,loading:true,agents:[],error:''});
  Promise.resolve().then(()=>actRef.current('externalAgents.list',{})).then(response=>{
   if(!currentFetch||!alive.current)return;
   if(response?.accepted!==true||!Array.isArray(response.result?.agents)){
    throw Error(response?.error||'Could not load external agents.');
   }
   setCatalog({key:catalogKey,loading:false,agents:response.result.agents,error:''});
  }).catch(err=>{
   if(currentFetch&&alive.current){
    setCatalog({key:catalogKey,loading:false,agents:[],error:err?.message||'Could not load external agents.'});
   }
  });
  return()=>{currentFetch=false};
 },[active,canAddExternal,catalogKey]);

 const memberIds=new Set(roster.map(row=>row.id));
 const availableExternal=(catalog.agents||[]).filter(agent=>agent?.id&&agent.id!=='local'&&!memberIds.has(agent.id));
 const effectiveSelected=availableExternal.some(agent=>agent.id===selectedId)?selectedId:(availableExternal[0]?.id||'');
 const controlsDisabled=!editable||busySession||mutating;

 async function runMutation(action,args,successText){
  if(controlsDisabled||inFlight.current||!session?.id)return;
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

 return {
  roster,
  hasNative,
  hasReservedLocalExternal,
  editable,
  isManaged,
  hasWorkspace,
  canAddExternal,
  busySession,
  catalog,
  catalogReady:catalog.key===catalogKey,
  availableExternal,
  selectedId:effectiveSelected,
  setSelectedId,
  mutating,
  controlsDisabled,
  notice,
  error,
  retryCatalog:()=>setRetry(v=>v+1),
  addAmplifier:()=>runMutation('conversation.participants.add',{sessionId:session?.id,includeLocalAgent:true},'Added Amplifier.'),
  addExternal:(externalAgentId,label)=>runMutation('conversation.participants.add',{sessionId:session?.id,externalAgentId},`Added ${label}.`),
  removeParticipant:(participantId,label)=>runMutation('conversation.participants.remove',{sessionId:session?.id,participantId},`Removed ${label}.`),
 };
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

export function ParticipantAddPanel({pm,showFeedback=true}){
 return <>
  {pm.editable&&pm.busySession&&<p className="a-caption" role="status">Wait for active work to finish before changing participants.</p>}
  {pm.editable&&!pm.hasNative&&!pm.hasReservedLocalExternal&&<div className="a-chat-participants-add">
   <button
    type="button"
    className="a-soft"
    data-action="conversation.participants.add"
    disabled={pm.controlsDisabled}
    onClick={pm.addAmplifier}
   >Add Amplifier</button>
  </div>}
  {pm.editable&&pm.isManaged&&<p className="a-caption">Promote this chat to a workspace to add external agents.</p>}
  {pm.editable&&!pm.isManaged&&!pm.hasWorkspace&&<p className="a-caption">Choose a workspace to add external agents.</p>}
  {pm.canAddExternal&&<AddExternalControls
   catalog={pm.catalog}
   catalogReady={pm.catalogReady}
   availableExternal={pm.availableExternal}
   selectedId={pm.selectedId}
   disabled={pm.controlsDisabled}
   mutating={pm.mutating}
   hasNative={pm.hasNative}
   onSelect={pm.setSelectedId}
   onAdd={pm.addExternal}
   onRetry={pm.retryCatalog}
  />}
  {showFeedback&&pm.notice&&<p className="a-caption" role="status">{pm.notice}</p>}
  {showFeedback&&pm.error&&<p role="alert">{pm.error}</p>}
 </>;
}

export function ConversationParticipants({session,state,act}){
 const [open,setOpen]=useState(false);
 const pm=useConversationParticipants({session,state,act,active:open});
 if(!session?.id||!pm.roster.length)return null;

 return <details className="a-chat-participants" open={open} onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary>Participants ({pm.roster.length})</summary>
  <ul className="a-chat-participants-list">
   {pm.roster.map(row=><ParticipantRow
    key={row.id}
    row={row}
    canRemove={pm.roster.length>1&&pm.editable}
    disabled={pm.controlsDisabled}
    onRemove={pm.removeParticipant}
   />)}
  </ul>
  <ParticipantAddPanel pm={pm}/>
 </details>;
}
