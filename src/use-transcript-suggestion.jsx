import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {lastAssistantMessageId,suggestionEligible,suggestionScope,suggestionsEnabled,suggestionText} from './transcript-suggestion.js';

const POLL_MS=400,TIMEOUT_MS=30000,MAX_REMEMBERED=128;

export function useTranscriptSuggestion({state,supported=true,act,blocked=false,connected=true,composing=false,pollMs=POLL_MS,timeoutMs=TIMEOUT_MS}){
 const scope=suggestionScope(state);
 const sessionId=state?.selectedSessionId||null;
 const lastMessageId=lastAssistantMessageId(state);
 const helpersRevision=state?.settings?.chatHelpers?.revision??state?.configurationRevision??0;
 const [ghost,setGhost]=useState(null);
 const [editing,setEditing]=useState(false);
 const requested=useRef(new Set());
 const inFlight=useRef(null);
 const prevScope=useRef(scope);
 const prevSession=useRef(sessionId);
 const actRef=useRef(act);
 actRef.current=act;

 if(prevScope.current!==scope){
  prevScope.current=scope;
  requested.current.clear();
 }
 useEffect(()=>{
  if(prevSession.current!==sessionId){
   prevSession.current=sessionId;
   setEditing(false);
   setGhost(null);
  }
 },[sessionId]);

 const cancelInFlight=useCallback(()=>{
  const current=inFlight.current;
  if(!current)return;
  inFlight.current=null;
  current.cancel();
 },[]);

 const enabled=supported!==false&&suggestionsEnabled(state);
 const eligible=enabled&&connected&&!blocked&&!composing&&!editing&&!!sessionId&&!!lastMessageId&&suggestionEligible(state);
 const requestKey=eligible?JSON.stringify([scope,sessionId,lastMessageId,helpersRevision]):null;

 useEffect(()=>{
  if(!eligible||!requestKey){
   setGhost(null);
   return;
  }
  if(ghost?.key===requestKey||requested.current.has(requestKey))return;
  requested.current.add(requestKey);
  while(requested.current.size>MAX_REMEMBERED)requested.current.delete(requested.current.values().next().value);

  let active=true,timer=null,settled=false,activeRequestId=crypto.randomUUID();
  const deadline=Date.now()+timeoutMs;
  const entry={
   sessionId,
   get requestId(){return activeRequestId;},
   key:requestKey,
   cancel(){
    if(settled)return;
    settled=true;
    if(timer)clearTimeout(timer);
    if(inFlight.current===entry)inFlight.current=null;
    void Promise.resolve().then(()=>actRef.current?.('session.suggestion.cancel',{sessionId,requestId:activeRequestId},{feedback:false})).catch(()=>{});
   },
  };
  inFlight.current=entry;

  const finish=()=>{
   settled=true;
   if(inFlight.current===entry)inFlight.current=null;
  };

  const handleResult=(result,id)=>{
   if(!active||!result)return finish();
   if(result.status==='ready'){
    finish();
    const text=suggestionText(result.suggestion);
    if(text)setGhost({text,requestId:result.requestId||id,sourceKey:result.sourceKey??null,key:requestKey,sessionId});
    return;
   }
   if(result.status==='pending'){
    activeRequestId=result.requestId||id;
    if(Date.now()>=deadline){
     entry.cancel();
     return;
    }
    timer=setTimeout(()=>void poll(activeRequestId),pollMs);
    return;
   }
   finish();
  };

  const poll=async id=>{
   if(!active)return;
   try{
    const receipt=await actRef.current?.('session.suggestion.status',{sessionId,requestId:id},{feedback:false});
    if(!active)return;
    if(receipt?.accepted!==true){finish();return;}
    handleResult(receipt.result,id);
   }catch{finish();}
  };

  void (async()=>{
   try{
    const receipt=await actRef.current?.('session.suggestion.request',{sessionId,requestId:activeRequestId,expectedLastMessageId:lastMessageId},{feedback:false});
    if(!active)return;
    if(receipt?.accepted!==true){finish();return;}
    handleResult(receipt.result,activeRequestId);
   }catch{finish();}
  })();

  return()=>{
   active=false;
   if(timer)clearTimeout(timer);
   entry.cancel();
  };
 },[eligible,requestKey,sessionId,lastMessageId,pollMs,timeoutMs]);

 const owner=useMemo(()=>({
  suspend(){
   cancelInFlight();
   setGhost(null);
  },
  invalidate(){
   cancelInFlight();
   setGhost(null);
   const sid=prevSession.current;
   if(sid){
    for(const key of [...requested.current]){
     if(key.includes(JSON.stringify(sid)))requested.current.delete(key);
    }
   }else requested.current.clear();
  },
  forgetSession(sid){
   if(!sid)return;
   if(inFlight.current?.sessionId===sid)cancelInFlight();
   setGhost(current=>current?.sessionId===sid?null:current);
   const needle=JSON.stringify(sid);
   for(const key of [...requested.current])if(key.includes(needle))requested.current.delete(key);
  },
  reset(){
   cancelInFlight();
   setGhost(null);
   setEditing(false);
   requested.current.clear();
  },
 }),[cancelInFlight]);

 const supersede=useCallback(reason=>{
  if(reason==='editor-input'){
   cancelInFlight();
   setEditing(true);
   setGhost(null);
  }else if(reason==='editor-input-end'){
   setEditing(false);
  }else{
   cancelInFlight();
   setEditing(false);
   setGhost(null);
  }
 },[cancelInFlight]);

 const visibleGhost=useMemo(()=>{
  if(!eligible||!ghost||ghost.key!==requestKey||ghost.sessionId!==sessionId)return null;
  return {
   text:ghost.text,
   requestId:ghost.requestId,
   sourceKey:ghost.sourceKey,
   accept(){setGhost(null);},
   dismiss(){setGhost(null);},
  };
 },[eligible,ghost,requestKey,sessionId]);

 return {ghost:visibleGhost,owner,supersede};
}
