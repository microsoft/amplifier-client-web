import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {lastAssistantMessageId,suggestionEligible,suggestionScope,suggestionsEnabled,suggestionText} from './transcript-suggestion.js';

const POLL_MS=400,TIMEOUT_MS=30000,MAX_REMEMBERED=128,MAX_FAILURES=3,FAILURE_COOLDOWN_MS=60000;

function rememberEntry(map,key,value){
 map.delete(key);
 map.set(key,value);
 while(map.size>MAX_REMEMBERED)map.delete(map.keys().next().value);
}

function rememberKey(set,key){
 set.delete(key);
 set.add(key);
 while(set.size>MAX_REMEMBERED)set.delete(set.values().next().value);
}

function keySessionId(key){
 try{const parsed=JSON.parse(key);return Array.isArray(parsed)?parsed[1]:null;}catch{return null;}
}

function deleteSessionKeys(collection,sid){
 for(const key of [...collection.keys()]){
  if(keySessionId(key)===sid)collection.delete(key);
 }
}

export function useTranscriptSuggestion({state,supported=true,act,blocked=false,connected=true,composing=false,pollMs=POLL_MS,timeoutMs=TIMEOUT_MS,failureCooldownMs=FAILURE_COOLDOWN_MS}){
 const scope=suggestionScope(state);
 const sessionId=state?.selectedSessionId||null;
 const lastMessageId=lastAssistantMessageId(state);
 const helpersRevision=state?.settings?.chatHelpers?.revision??state?.configurationRevision??0;
 const configured=state?.settings?.chatHelpers?.resolved?.configured!==false;
 const [version,setVersion]=useState(0);
 const [retryNonce,setRetryNonce]=useState(0);
 const [pendingKey,setPendingKey]=useState(null);
 const [acceptedKey,setAcceptedKey]=useState(null);
 const [editing,setEditing]=useState(false);
 const cache=useRef(new Map());
 const dismissed=useRef(new Set());
 const failures=useRef(new Map());
 const inFlight=useRef(null);
 const prevScope=useRef(scope);
 const prevSession=useRef(sessionId);
 const actRef=useRef(act);
 actRef.current=act;
 const bump=useCallback(()=>setVersion(n=>n+1),[]);
 const rearm=useCallback(()=>setRetryNonce(n=>n+1),[]);

 if(prevScope.current!==scope){
  prevScope.current=scope;
  cache.current.clear();
  dismissed.current.clear();
  failures.current.clear();
 }
 useEffect(()=>{
  if(prevSession.current!==sessionId){
   prevSession.current=sessionId;
   setEditing(false);
   setAcceptedKey(null);
   setPendingKey(null);
  }
 },[sessionId]);

 const cancelInFlight=useCallback(()=>{
  const current=inFlight.current;
  if(!current)return;
  inFlight.current=null;
  current.cancel();
 },[]);

 const enabled=supported!==false&&suggestionsEnabled(state)&&configured;
 const eligible=enabled&&connected&&!blocked&&!composing&&!editing&&!!sessionId&&!!lastMessageId&&suggestionEligible(state);
 const requestKey=eligible?JSON.stringify([scope,sessionId,lastMessageId,helpersRevision]):null;

 useEffect(()=>{
  if(!eligible||!requestKey){
   setPendingKey(null);
   setAcceptedKey(null);
   return;
  }
  if(dismissed.current.has(requestKey)||cache.current.has(requestKey)){
   setPendingKey(null);
   return;
  }
  const failureState=failures.current.get(requestKey);
  if(failureState){
   if(failureState.until>Date.now()){
    setPendingKey(null);
    return;
   }
   if(failureState.until>0)failures.current.delete(requestKey);
  }

  let active=true,timer=null,settled=false,activeRequestId=crypto.randomUUID();
  const deadline=Date.now()+timeoutMs;
  const clearPending=()=>setPendingKey(current=>current===requestKey?null:current);
  const recordFailure=()=>{
   const prev=failures.current.get(requestKey);
   const count=(prev&&prev.until===0?prev.count:0)+1;
   rememberEntry(failures.current,requestKey,{count,until:count>=MAX_FAILURES?Date.now()+failureCooldownMs:0});
  };
  const entry={
   sessionId,
   get requestId(){return activeRequestId;},
   key:requestKey,
   cancel(){
    if(settled)return;
    settled=true;
    if(timer)clearTimeout(timer);
    if(inFlight.current===entry)inFlight.current=null;
    clearPending();
    void Promise.resolve().then(()=>actRef.current?.('session.suggestion.cancel',{sessionId,requestId:activeRequestId},{feedback:false})).catch(()=>{});
   },
  };
  inFlight.current=entry;
  const isCurrent=()=>active&&!settled&&inFlight.current===entry;

  const finish=()=>{
   settled=true;
   if(inFlight.current===entry)inFlight.current=null;
   clearPending();
  };

  const handleResult=(result,id)=>{
   if(!isCurrent())return;
   if(!result)return finish();
   if(result.status==='ready'){
    finish();
    failures.current.delete(requestKey);
    const text=suggestionText(result.suggestion);
    rememberEntry(cache.current,requestKey,text
     ?{status:'ready',text,requestId:result.requestId||id,sourceKey:result.sourceKey??null,key:requestKey,sessionId}
     :{status:'empty',key:requestKey,sessionId});
    bump();
    return;
   }
   if(result.status==='empty'){
    finish();
    failures.current.delete(requestKey);
    rememberEntry(cache.current,requestKey,{status:'empty',key:requestKey,sessionId});
    bump();
    return;
   }
   if(result.status==='pending'){
    activeRequestId=result.requestId||id;
    if(Date.now()>=deadline){
     recordFailure();
     entry.cancel();
     return;
    }
    setPendingKey(requestKey);
    timer=setTimeout(()=>void poll(activeRequestId),pollMs);
    return;
   }
   if(result.status==='failed'||result.status==='disabled'){
    recordFailure();
   }
   finish();
  };

  const poll=async id=>{
   if(!isCurrent())return;
   try{
    const receipt=await actRef.current?.('session.suggestion.status',{sessionId,requestId:id},{feedback:false});
    if(!isCurrent())return;
    if(receipt?.accepted!==true){recordFailure();finish();return;}
    handleResult(receipt.result,id);
   }catch{if(isCurrent()){recordFailure();finish();}}
  };

  void (async()=>{
   try{
    const receipt=await actRef.current?.('session.suggestion.request',{sessionId,requestId:activeRequestId,expectedLastMessageId:lastMessageId},{feedback:false});
    if(!isCurrent())return;
    if(receipt?.accepted!==true){recordFailure();finish();return;}
    handleResult(receipt.result,activeRequestId);
   }catch{if(isCurrent()){recordFailure();finish();}}
  })();

  return()=>{
   active=false;
   if(timer)clearTimeout(timer);
   entry.cancel();
  };
 },[eligible,requestKey,sessionId,lastMessageId,pollMs,timeoutMs,failureCooldownMs,retryNonce,bump]);

 const owner=useMemo(()=>{
  const clearAll=()=>{
   cancelInFlight();
   setPendingKey(null);
   setAcceptedKey(null);
   cache.current.clear();
   dismissed.current.clear();
   failures.current.clear();
   bump();
   rearm();
  };
  const clearSession=(sid,shouldRearm)=>{
   if(!sid)return;
   if(inFlight.current?.sessionId===sid)cancelInFlight();
   setPendingKey(current=>current&&keySessionId(current)===sid?null:current);
   setAcceptedKey(current=>current&&keySessionId(current)===sid?null:current);
   deleteSessionKeys(cache.current,sid);
   deleteSessionKeys(dismissed.current,sid);
   deleteSessionKeys(failures.current,sid);
   bump();
   if(shouldRearm&&sid===prevSession.current)rearm();
  };
  return {
   suspend(){
    cancelInFlight();
    setPendingKey(null);
   },
   invalidate(targetSessionId){
    if(targetSessionId==='*')return clearAll();
    clearSession(targetSessionId??prevSession.current,true);
   },
   forgetSession(sid){
    clearSession(sid,false);
   },
   reset(){
    setEditing(false);
    clearAll();
   },
  };
 },[cancelInFlight,bump,rearm]);

 const supersede=useCallback(reason=>{
  if(reason==='editor-input'){
   cancelInFlight();
   setEditing(true);
  }else if(reason==='editor-input-end'){
   setEditing(false);
  }else{
   cancelInFlight();
   setEditing(false);
  }
 },[cancelInFlight]);

 const visibleGhost=useMemo(()=>{
  if(!eligible||!requestKey||acceptedKey===requestKey||dismissed.current.has(requestKey))return null;
  const cached=cache.current.get(requestKey);
  if(!cached||cached.status!=='ready'||cached.sessionId!==sessionId)return null;
  return {
   text:cached.text,
   requestId:cached.requestId,
   sourceKey:cached.sourceKey,
   accept(){setAcceptedKey(requestKey);},
   dismiss(){
    rememberKey(dismissed.current,requestKey);
    bump();
   },
  };
 },[eligible,requestKey,sessionId,acceptedKey,version,bump]);

 const pending=!!(eligible&&requestKey&&pendingKey===requestKey&&!visibleGhost&&!dismissed.current.has(requestKey));

 return {ghost:visibleGhost,pending,owner,supersede};
}
