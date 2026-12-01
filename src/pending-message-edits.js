import {useEffect,useSyncExternalStore} from 'react';

// Admission belongs to the saved input, not to a mounted transcript row.
// Keep only unsettled requests; scrolling/navigation must not unlock a retry.
const requests=new Map(),listeners=new Set();
const publish=()=>listeners.forEach(listener=>listener());
const subscribe=listener=>{listeners.add(listener);return()=>listeners.delete(listener)};

function settle(key,request,error='',onUnobservedError,session){
 request.settled=true;requests.delete(key);
 if(error&&!request.observers.size&&onUnobservedError){
  const source=request.source;
  onUnobservedError(Object.assign(Error(`Edit to message ${source.messageId} in chat “${session.title||source.sessionId}” (${source.sessionId}) failed: ${error}`),
   {sessionId:source.sessionId,messageId:source.messageId,commandId:request.commandId}));
 }
 request.observers.forEach(observer=>observer(error));publish();
}

// Observe accepted canonical projections even when the original row is outside
// its reading window. Only existing requests retain their own exact settlement.
export function observePendingMessageEdits(state,onUnobservedError){
 if(!Number.isSafeInteger(state?.revision)||!Array.isArray(state?.sessions))return;
 for(const [key,request] of requests){
  const source=request.source,client=state.client;
  if(!source||client?.hostInstanceId!==source.host||client?.id!==source.client||
    (client?.historyScope||client?.hostInstanceId)!==source.historyScope||
    state.revision<request.observedRevision)continue;
  request.observedRevision=state.revision;
  const session=state.sessions.find(row=>row.id===source.sessionId);
  if(!session||(session.workspace||null)!==source.workspace||
    (session.runtimeSessionId||session.nativeIdentity||session.id)!==source.nativeIdentity||
    (session.location?.kind||'workspace')!==source.locationKind)continue;
  if(source.mode==='fork'){
   // Managed forks receive a new allocated folder; workspace forks do not.
   const fork=state.sessions.find(row=>typeof row.id==='string'&&!!row.id&&row.id!==source.sessionId&&
    row.editOrigin?.sessionId===source.sessionId&&row.editOrigin?.messageId===source.messageId&&
    (source.locationKind==='managed'
     ?typeof source.workspace==='string'&&!!source.workspace&&row.location?.kind==='managed'&&
       row.workspaceId===null&&typeof row.workspace==='string'&&!!row.workspace&&
       row.workspace!==source.workspace&&row.runtimeSessionId===row.id&&row.nativeIdentity===row.id
     :source.locationKind==='workspace'&&(row.location?.kind||'workspace')==='workspace'&&
       (row.workspace||null)===source.workspace)&&row.messages?.some(message=>
     message.role==='user'&&!message.displayOnly&&message.inputId===request.commandId));
   if(fork)settle(key,request);
  }else{
   const receipt=session.historyEdit;
   if(receipt?.messageId===source.messageId&&receipt.operationId===request.commandId&&
     ['error','ready','interrupted'].includes(receipt.phase))settle(key,request,receipt.error||'',onUnobservedError,session);
  }
 }
}

export function usePendingMessageEdit(key,onError){
 const request=useSyncExternalStore(subscribe,()=>requests.get(key)||null,()=>null);
 useEffect(()=>{
  if(!request)return;
  if(request.unconfirmed)onError(request.message);
  request.observers.add(onError);
  return()=>request.observers.delete(onError);
 },[request,onError]);
 return {
  pending:!!request,
  unconfirmed:!!request?.unconfirmed,
  isPending:()=>requests.has(key),
  run(operation,source=null){
   if(requests.has(key))return null;
   const next={observers:new Set(),commandId:crypto.randomUUID(),source:source?{...source}:null,observedRevision:source?.revision??-1};
   requests.set(key,next);publish();
   return Promise.resolve().then(()=>operation(next.commandId)).catch(error=>{
    if(next.settled){if(error.unconfirmed)return;throw error;}
    if(error.unconfirmed&&requests.get(key)===next){
     const retained={...next,unconfirmed:true,message:'Edit delivery could not be confirmed. Nothing was sent again. Wait for the original edit result before editing this message.'};
     requests.set(key,retained);publish();
    }
    next.observers.forEach(observer=>observer(error.message));throw error;
   }).finally(()=>{
    if(requests.get(key)===next){requests.delete(key);publish()}
   });
  },
 };
}
