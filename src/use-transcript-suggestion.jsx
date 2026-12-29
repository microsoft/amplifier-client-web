import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {
 draftAssistEligible,
 draftSuggestionText,
 hasInlineQuotes as docHasInlineQuotes,
 lastAssistantMessageId,
 MAX_DECLINED_ITEM_CHARS,
 MAX_DECLINED_ITEMS,
 MAX_DRAFT_SUGGESTION_CHARS,
 suggestionEligible,
 suggestionScope,
 suggestionsEnabled,
 suggestionText,
} from './transcript-suggestion.js';

const POLL_MS=400,TIMEOUT_MS=30000,DRAFT_TIMEOUT_MS=65000,MAX_REMEMBERED=128,MAX_FAILURES=3,FAILURE_COOLDOWN_MS=60000;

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

function normalizedKey(text){
 return typeof text==='string'?text.trim().replace(/\s+/g,' ').toLowerCase():'';
}

function appendUnique(items,text){
 const norm=normalizedKey(text);
 if(!norm)return items.slice(-MAX_DECLINED_ITEMS);
 const next=items.filter(entry=>normalizedKey(entry)!==norm);
 next.push(text);
 return next.slice(-MAX_DECLINED_ITEMS);
}

function wireDeclined(items){
 return items
  .map(entry=>typeof entry==='string'?entry.trim().slice(0,MAX_DECLINED_ITEM_CHARS):'')
  .filter(Boolean)
  .slice(-MAX_DECLINED_ITEMS);
}

export function useTranscriptSuggestion({
 state,
 supported=true,
 act,
 blocked=false,
 draftBlocked=false,
 draft,
 hasInlineQuotes,
 connected=true,
 composing=false,
 pollMs=POLL_MS,
 timeoutMs=TIMEOUT_MS,
 draftTimeoutMs=DRAFT_TIMEOUT_MS,
 failureCooldownMs=FAILURE_COOLDOWN_MS,
}){
 const scope=suggestionScope(state);
 const sessionId=state?.selectedSessionId||null;
 const lastMessageId=lastAssistantMessageId(state);
 const helpersRevision=state?.settings?.chatHelpers?.revision??state?.configurationRevision??0;
 const configured=state?.settings?.chatHelpers?.resolved?.configured!==false;
 const currentDraft=draft!==undefined?(typeof draft==='string'?draft:''):(typeof state?.view?.draft==='string'?state.view.draft:'');
 const inlineQuotes=hasInlineQuotes!==undefined?!!hasInlineQuotes:docHasInlineQuotes(state?.view?.draftDocument);
 const hasDraft=currentDraft.trim().length>0;

 const [version,setVersion]=useState(0);
 const [retryNonce,setRetryNonce]=useState(0);
 const [pendingState,setPendingState]=useState(null);
 const [acceptedKey,setAcceptedKey]=useState(null);
 const [editing,setEditing]=useState(false);
 const [draftPreview,setDraftPreview]=useState(null);
 const [noticeState,setNoticeState]=useState(null);

 const cache=useRef(new Map());
 const dismissed=useRef(new Set());
 const failures=useRef(new Map());
 const draftHistory=useRef({key:null,sessionId:null,items:[]});
 const inFlight=useRef(null);
 const prevScope=useRef(scope);
 const prevSession=useRef(sessionId);
 const actRef=useRef(act);
 const liveRef=useRef({});
 actRef.current=act;

 const bump=useCallback(()=>setVersion(n=>n+1),[]);
 const rearm=useCallback(()=>setRetryNonce(n=>n+1),[]);

 const canUseHelper=supported!==false&&configured;
 const canShowGhost=canUseHelper&&connected&&!blocked&&!composing&&!editing&&!!sessionId&&!!lastMessageId&&suggestionEligible(state);
 const autoEligible=canShowGhost&&suggestionsEnabled(state);
 const turnKey=canShowGhost?JSON.stringify([scope,sessionId,lastMessageId,helpersRevision]):null;
 // Do not block draft-assist requests on IME composition: Android keyboards keep the last
 // word in composition when tapping footer controls. Acceptance remains composition-guarded.
 const canAssistDraft=canUseHelper&&connected&&!draftBlocked&&hasDraft&&!inlineQuotes&&draftAssistEligible(state);
 const draftKey=canAssistDraft?`${scope??''}\0${sessionId??''}\0${helpersRevision}\0${currentDraft}`:null;

 liveRef.current={scope,sessionId,lastMessageId,helpersRevision,currentDraft,turnKey,draftKey,canShowGhost,canAssistDraft,pollMs,timeoutMs,draftTimeoutMs,failureCooldownMs};

 if(prevScope.current!==scope){
  prevScope.current=scope;
  cache.current.clear();
  dismissed.current.clear();
  failures.current.clear();
  draftHistory.current={key:null,sessionId:null,items:[]};
 }

 const cancelInFlight=useCallback(()=>{
  const current=inFlight.current;
  if(!current)return;
  inFlight.current=null;
  current.cancel();
 },[]);

 useEffect(()=>{
  if(prevSession.current!==sessionId){
   prevSession.current=sessionId;
   cancelInFlight();
   setEditing(false);
   setAcceptedKey(null);
   setPendingState(null);
   setDraftPreview(null);
   setNoticeState(null);
   draftHistory.current={key:null,sessionId:null,items:[]};
  }
 },[sessionId,cancelInFlight]);

 // Cancel any active request on unmount.
 useEffect(()=>()=>cancelInFlight(),[cancelInFlight]);

 // Guard in-flight ghost requests when ghost eligibility or turn changes.
 useEffect(()=>{
  if(!canShowGhost||!turnKey){
   setAcceptedKey(null);
   if(inFlight.current?.mode==='ghost')cancelInFlight();
   return;
  }
  if(inFlight.current?.mode==='ghost'&&inFlight.current.key!==turnKey)cancelInFlight();
 },[canShowGhost,turnKey,cancelInFlight]);

 // Guard in-flight draft requests when draft eligibility or draft text changes.
 useEffect(()=>{
  if(!canAssistDraft||!draftKey){
   if(inFlight.current?.mode==='draft')cancelInFlight();
   return;
  }
  if(inFlight.current?.mode==='draft'&&inFlight.current.key!==draftKey)cancelInFlight();
 },[canAssistDraft,draftKey,cancelInFlight]);

 const startRequest=useCallback(({mode,key,reqSessionId,expectedLastMessageId=null,manual=false,baseDraft='',declined=[]})=>{
  cancelInFlight();
  let timer=null,settled=false,activeRequestId=crypto.randomUUID();
  const limitMs=mode==='draft'?liveRef.current.draftTimeoutMs:liveRef.current.timeoutMs;
  const deadline=Date.now()+limitMs;
  const isManual=!!manual;
  const declinedNorms=new Set(declined.map(normalizedKey).filter(Boolean));
  const cancelArgs=()=>({...(reqSessionId?{sessionId:reqSessionId}:{}),requestId:activeRequestId});
  const clearPending=()=>setPendingState(current=>current&&current.requestId===activeRequestId?null:current);
  const recordFailure=()=>{
   if(mode!=='ghost'||isManual)return;
   const prev=failures.current.get(key);
   const count=(prev&&prev.until===0?prev.count:0)+1;
   rememberEntry(failures.current,key,{count,until:count>=MAX_FAILURES?Date.now()+liveRef.current.failureCooldownMs:0});
  };
  const showNotice=text=>{
   if(!isManual||!text)return;
   setNoticeState({scope:liveRef.current.scope,sessionId:reqSessionId??null,baseDraft:mode==='draft'?baseDraft:'',text});
  };

  const entry={
   mode,
   key,
   sessionId:reqSessionId??null,
   manual:isManual,
   get requestId(){return activeRequestId;},
   cancel(){
    if(settled)return;
    settled=true;
    if(timer)clearTimeout(timer);
    if(inFlight.current===entry)inFlight.current=null;
    clearPending();
    void Promise.resolve().then(()=>actRef.current?.('session.suggestion.cancel',cancelArgs(),{feedback:false})).catch(()=>{});
   },
  };
  inFlight.current=entry;
  // Mark pending immediately so lightbulb label/state always matches click-to-cancel behavior.
  setPendingState({mode,key,sessionId:reqSessionId??null,requestId:activeRequestId,manual:isManual});

  const isCurrent=()=>!settled&&inFlight.current===entry;
  const finish=()=>{
   settled=true;
   if(timer)clearTimeout(timer);
   if(inFlight.current===entry)inFlight.current=null;
   clearPending();
  };

  const handleResult=(result,id)=>{
   if(!isCurrent())return;
   if(!result){
    if(isManual)showNotice('Could not get a suggestion right now.');
    return finish();
   }
   if(result.status==='ready'){
    finish();
    if(mode==='draft'){
     const text=draftSuggestionText(result.suggestion);
     if(!text){
      showNotice('No suggestion available for this draft.');
      return;
     }
     if(declinedNorms.has(normalizedKey(text))){
      showNotice('No different suggestion available right now.');
      return;
     }
     if(liveRef.current.draftKey!==key||liveRef.current.currentDraft!==baseDraft)return;
     setNoticeState(null);
     setDraftPreview({
      scope:liveRef.current.scope,
      sessionId:reqSessionId??null,
      helpersRevision:liveRef.current.helpersRevision,
      baseDraft,
      text,
      requestId:result.requestId||id,
     });
     return;
    }
    failures.current.delete(key);
    const text=suggestionText(result.suggestion);
    const existing=cache.current.get(key);
    const prevItems=existing?.status==='ready'?(existing.items||[existing.text]):[];
    if(!text){
     if(isManual&&prevItems.length){
      showNotice('No different suggestion available right now.');
     }else{
      rememberEntry(cache.current,key,{status:'empty',items:[],key,sessionId:reqSessionId});
      if(isManual)showNotice('No suggestion available right now.');
     }
     bump();
     return;
    }
    if(isManual&&declinedNorms.has(normalizedKey(text))){
     showNotice('No different suggestion available right now.');
     bump();
     return;
    }
    const items=appendUnique(prevItems,text);
    dismissed.current.delete(key);
    setAcceptedKey(current=>current===key?null:current);
    setNoticeState(null);
    rememberEntry(cache.current,key,{
     status:'ready',
     text,
     items,
     requestId:result.requestId||id,
     sourceKey:result.sourceKey??null,
     key,
     sessionId:reqSessionId,
    });
    bump();
    return;
   }
   if(result.status==='empty'){
    finish();
    if(mode==='draft'){
     showNotice('No suggestion available for this draft.');
     return;
    }
    failures.current.delete(key);
    const existing=cache.current.get(key);
    if(isManual&&existing?.status==='ready'){
     showNotice('No different suggestion available right now.');
    }else{
     rememberEntry(cache.current,key,{status:'empty',items:[],key,sessionId:reqSessionId});
     if(isManual)showNotice('No suggestion available right now.');
    }
    bump();
    return;
   }
   if(result.status==='pending'){
    activeRequestId=result.requestId||id;
    if(Date.now()>=deadline){
     recordFailure();
     if(isManual)showNotice('Suggestion timed out. Try again.');
     entry.cancel();
     return;
    }
    setPendingState({mode,key,sessionId:reqSessionId??null,requestId:activeRequestId,manual:isManual});
    timer=setTimeout(()=>void poll(activeRequestId),liveRef.current.pollMs);
    return;
   }
   if(result.status==='failed'||result.status==='disabled'){
    recordFailure();
    if(isManual)showNotice(result.error||'Could not get a suggestion right now.');
   }
   finish();
  };

  const poll=async id=>{
   if(!isCurrent())return;
   try{
    const args={...(reqSessionId?{sessionId:reqSessionId}:{}),requestId:id};
    const receipt=await actRef.current?.('session.suggestion.status',args,{feedback:false,suggestionIsCurrent:isCurrent});
    if(!isCurrent())return;
    if(receipt?.accepted!==true){recordFailure();if(isManual)showNotice('Could not get a suggestion right now.');finish();return;}
    handleResult(receipt.result,id);
   }catch{if(isCurrent()){recordFailure();if(isManual)showNotice('Could not get a suggestion right now.');finish();}}
  };

  const requestArgs={
   ...(reqSessionId?{sessionId:reqSessionId}:{}),
   requestId:activeRequestId,
   ...(expectedLastMessageId?{expectedLastMessageId}:{}),
   ...(isManual?{manual:true}:{}),
   ...(mode==='draft'?{draft:baseDraft}:{}),
   ...(declined.length?{declined:wireDeclined(declined)}:{}),
  };

  void (async()=>{
   try{
    const receipt=await actRef.current?.('session.suggestion.request',requestArgs,{feedback:false,suggestionIsCurrent:isCurrent});
    if(!isCurrent())return;
    if(receipt?.accepted!==true){
     recordFailure();
     if(isManual)showNotice(receipt?.error||'Could not get a suggestion right now.');
     finish();
     return;
    }
    handleResult(receipt.result,activeRequestId);
   }catch{
    if(isCurrent()){
     recordFailure();
     if(isManual)showNotice('Could not get a suggestion right now.');
     finish();
    }
   }
  })();

  return entry;
 },[cancelInFlight,bump]);

 // Automatic background ghost suggestion trigger (gated on autoEligible).
 useEffect(()=>{
  if(!autoEligible||!turnKey)return;
  if(dismissed.current.has(turnKey)||cache.current.has(turnKey))return;
  if(inFlight.current?.mode==='ghost'&&inFlight.current.key===turnKey)return;
  const failureState=failures.current.get(turnKey);
  if(failureState){
   if(failureState.until>Date.now())return;
   if(failureState.until>0)failures.current.delete(turnKey);
  }
  const entry=startRequest({
   mode:'ghost',
   key:turnKey,
   reqSessionId:sessionId,
   expectedLastMessageId:lastMessageId,
   manual:false,
   declined:[],
  });
  return()=>{
   if(inFlight.current===entry&&!entry.manual)entry.cancel();
  };
 },[autoEligible,turnKey,sessionId,lastMessageId,retryNonce,startRequest]);

 const owner=useMemo(()=>{
  const clearAll=()=>{
   cancelInFlight();
   setPendingState(null);
   setAcceptedKey(null);
   setDraftPreview(null);
   setNoticeState(null);
   cache.current.clear();
   dismissed.current.clear();
   failures.current.clear();
   draftHistory.current={key:null,sessionId:null,items:[]};
   bump();
   rearm();
  };
  const clearSession=(sid,shouldRearm)=>{
   if(!sid)return;
   if(inFlight.current?.sessionId===sid)cancelInFlight();
   setPendingState(current=>current&&current.sessionId===sid?null:current);
   setAcceptedKey(current=>current&&keySessionId(current)===sid?null:current);
   setDraftPreview(current=>current&&current.sessionId===sid?null:current);
   setNoticeState(current=>current&&current.sessionId===sid?null:current);
   deleteSessionKeys(cache.current,sid);
   deleteSessionKeys(dismissed.current,sid);
   deleteSessionKeys(failures.current,sid);
   if(draftHistory.current.sessionId===sid)draftHistory.current={key:null,sessionId:null,items:[]};
   bump();
   if(shouldRearm&&sid===prevSession.current)rearm();
  };
  return {
   suspend(){
    cancelInFlight();
    setPendingState(null);
    setDraftPreview(null);
    setNoticeState(null);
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
  setNoticeState(null);
  if(reason==='editor-input'){
   cancelInFlight();
   setEditing(true);
  }else if(reason==='editor-input-end'){
   setEditing(false);
  }else if(reason==='composition-start'){
   if(inFlight.current?.mode==='ghost')cancelInFlight();
  }else{
   cancelInFlight();
   setEditing(false);
  }
 },[cancelInFlight]);

 const pendingGhost=!!(canShowGhost&&turnKey&&pendingState?.mode==='ghost'&&pendingState.key===turnKey);
 const pendingDraft=!!(canAssistDraft&&draftKey&&pendingState?.mode==='draft'&&pendingState.key===draftKey);
 const pending=pendingGhost||pendingDraft;

 const cachedGhost=turnKey?cache.current.get(turnKey):null;
 const hasReadyCache=!!(cachedGhost&&cachedGhost.status==='ready'&&cachedGhost.sessionId===sessionId&&suggestionText(cachedGhost.text));

 const visibleGhost=useMemo(()=>{
  if(!canShowGhost||!turnKey||pendingGhost||acceptedKey===turnKey||dismissed.current.has(turnKey))return null;
  if(!hasReadyCache)return null;
  return {
   text:cachedGhost.text,
   requestId:cachedGhost.requestId,
   sourceKey:cachedGhost.sourceKey,
   accept(){setAcceptedKey(turnKey);setNoticeState(null);},
   dismiss(){
    rememberKey(dismissed.current,turnKey);
    setNoticeState(null);
    bump();
   },
  };
 },[canShowGhost,turnKey,pendingGhost,acceptedKey,hasReadyCache,cachedGhost,version,bump]);

 const visibleDraftSuggestion=useMemo(()=>{
  if(!draftPreview||pendingDraft||!canAssistDraft||!draftKey)return null;
  if(draftPreview.scope!==scope||draftPreview.sessionId!==(sessionId??null)||
   draftPreview.helpersRevision!==helpersRevision||draftPreview.baseDraft!==currentDraft)return null;
  return {
   text:draftPreview.text,
   baseDraft:draftPreview.baseDraft,
   requestId:draftPreview.requestId,
   accept(){
    setDraftPreview(null);
    setNoticeState(null);
    draftHistory.current={key:null,sessionId:null,items:[]};
   },
   dismiss(){
    if(draftHistory.current.key!==draftKey)draftHistory.current={key:draftKey,sessionId:sessionId??null,items:[]};
    draftHistory.current.items=appendUnique(draftHistory.current.items,draftPreview.text);
    setDraftPreview(null);
    setNoticeState(null);
   },
  };
 },[draftPreview,pendingDraft,canAssistDraft,draftKey,scope,sessionId,helpersRevision,currentDraft]);

 const visibleNotice=useMemo(()=>{
  if(!noticeState)return null;
  if(noticeState.scope!==scope||noticeState.sessionId!==(sessionId??null))return null;
  if((noticeState.baseDraft||'')!==(hasDraft?currentDraft:''))return null;
  return noticeState.text;
 },[noticeState,scope,sessionId,hasDraft,currentDraft]);

 const trigger=useCallback(()=>{
  setNoticeState(null);
  if(inFlight.current){
   const active=inFlight.current;
   const wasAutoGhost=active.mode==='ghost'&&!active.manual?active.key:null;
   cancelInFlight();
   if(wasAutoGhost)rememberKey(dismissed.current,wasAutoGhost);
   bump();
   return;
  }
  if(hasDraft){
   if(!canAssistDraft||!draftKey)return;
   if(currentDraft.length>MAX_DRAFT_SUGGESTION_CHARS){
    setNoticeState({
     scope,
     sessionId:sessionId??null,
     baseDraft:currentDraft,
     text:`Draft is too long for suggestion help (${MAX_DRAFT_SUGGESTION_CHARS.toLocaleString()}-character limit).`,
    });
    return;
   }
   if(draftHistory.current.key!==draftKey)draftHistory.current={key:draftKey,sessionId:sessionId??null,items:[]};
   if(visibleDraftSuggestion){
    draftHistory.current.items=appendUnique(draftHistory.current.items,visibleDraftSuggestion.text);
   }
   startRequest({
    mode:'draft',
    key:draftKey,
    reqSessionId:sessionId??null,
    manual:true,
    baseDraft:currentDraft,
    declined:draftHistory.current.items,
   });
   return;
  }
  if(!canShowGhost||!turnKey)return;
  if(visibleGhost){
   const existing=cache.current.get(turnKey);
   const items=appendUnique(existing?.items||[],visibleGhost.text);
   if(existing)existing.items=items;
   startRequest({
    mode:'ghost',
    key:turnKey,
    reqSessionId:sessionId,
    expectedLastMessageId:lastMessageId,
    manual:true,
    declined:items,
   });
   return;
  }
  if(hasReadyCache){
   dismissed.current.delete(turnKey);
   setAcceptedKey(current=>current===turnKey?null:current);
   bump();
   return;
  }
  dismissed.current.delete(turnKey);
  failures.current.delete(turnKey);
  if(cache.current.get(turnKey)?.status==='empty')cache.current.delete(turnKey);
  startRequest({
   mode:'ghost',
   key:turnKey,
   reqSessionId:sessionId,
   expectedLastMessageId:lastMessageId,
   manual:true,
   declined:[],
  });
 },[
  cancelInFlight,bump,hasDraft,canAssistDraft,draftKey,currentDraft,scope,sessionId,
  visibleDraftSuggestion,startRequest,canShowGhost,turnKey,visibleGhost,lastMessageId,hasReadyCache,
 ]);

 const button=useMemo(()=>{
  if(!canUseHelper)return {visible:false,pending:false,disabled:true,mode:'suggest',label:'Suggest a message',title:'Suggest a message'};
  if(pending){
   return {visible:true,pending:true,disabled:false,mode:'cancel',label:'Cancel suggestion',title:'Thinking of a suggestion… Click to cancel'};
  }
  if(hasDraft){
   if(inlineQuotes){
    return {visible:true,pending:false,disabled:true,mode:'assist-draft',label:'Draft suggestions unavailable with inline quotes',title:'Draft suggestions are unavailable while your draft includes inline quotes'};
   }
   if(!canAssistDraft){
    return {visible:true,pending:false,disabled:true,mode:'assist-draft',label:'Improve or draft from your message',title:'Improve or draft from your message'};
   }
   if(visibleDraftSuggestion){
    return {visible:true,pending:false,disabled:false,mode:'retry-draft',label:'Try a different suggestion',title:'Try a different suggestion for your draft'};
   }
   return {visible:true,pending:false,disabled:false,mode:'assist-draft',label:'Improve or draft from your message',title:'Improve or draft from your message'};
  }
  if(visibleGhost){
   return {visible:true,pending:false,disabled:false,mode:'retry-ghost',label:'Try a different suggestion',title:'Try a different suggested message'};
  }
  if(canShowGhost&&hasReadyCache){
   return {visible:true,pending:false,disabled:false,mode:'restore',label:'Restore suggested message',title:'Restore suggested message'};
  }
  if(canShowGhost){
   return {visible:true,pending:false,disabled:false,mode:'suggest',label:'Suggest a message',title:'Suggest a next message'};
  }
  return {visible:true,pending:false,disabled:true,mode:'suggest',label:'Suggest a message',title:'Type a draft or finish a reply to get suggestions'};
 },[canUseHelper,pending,hasDraft,inlineQuotes,canAssistDraft,visibleDraftSuggestion,visibleGhost,canShowGhost,hasReadyCache]);

 return {
  ghost:visibleGhost,
  draftSuggestion:visibleDraftSuggestion,
  pending,
  notice:visibleNotice,
  button,
  trigger,
  owner,
  supersede,
 };
}
