import React,{useEffect,useMemo,useRef,useState} from 'react';
import {request} from './api';
import {useVisibleMessageAnnotations} from './message-annotations';
import {Markdown} from './markdown';
import {readDetail} from './detail-read';
import {hasEarlierWindow,returnedWindow,validateHistoryPage} from './history-window';
export {readDetail} from './detail-read';
export function DetailText({text,reference,markdown=false,automatic=false,writingContext,fileContext,userContent=false}){
 const [loaded,setLoaded]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[visible,setVisible]=useState(false);
 const element=useRef(null),abort=useRef(null),key=reference?JSON.stringify(reference):null,current=useRef(key);current.current=key;
 const value=loaded?.key===key?loaded.value:null;
 useEffect(()=>{setLoaded(null);setError('');setBusy(false);return()=>abort.current?.abort()},[key]);
 useEffect(()=>{
  if(!automatic||!reference)return;
  if(!globalThis.IntersectionObserver){setVisible(true);return}
  const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){setVisible(true);observer.disconnect()}},{rootMargin:'400px'});
  if(element.current)observer.observe(element.current);return()=>observer.disconnect();
 },[automatic,key]);
 async function load(){
  const captured=key,controller=new AbortController();abort.current?.abort();abort.current=controller;setBusy(true);setError('');
  try{const full=await readDetail(reference,request,controller.signal);if(!controller.signal.aborted&&current.current===captured)setLoaded({key:captured,value:full})}
  catch(e){if(!controller.signal.aborted&&current.current===captured)setError(e.message)}
  finally{if(!controller.signal.aborted&&current.current===captured)setBusy(false)}
 }
 useEffect(()=>{if(automatic&&visible&&reference)load()},[automatic,visible,key]);
 return <div className="a-detail-text" ref={element}>{markdown?<Markdown text={value??text} mapSource userContent={userContent} writingContext={writingContext} fileContext={fileContext}/>:<p>{value??text}</p>}{reference&&value===null&&(automatic&&!error?<span className="a-caption" role="status">{busy?'Loading complete response…':'Complete response loads when visible.'}</span>:<button type="button" className="a-link" disabled={busy} onClick={load}>{busy?'Loading full text…':error?'Retry loading full text':'Show full text'}</button>)}{error&&<p role="alert">{error}</p>}</div>;
}
const unique=rows=>[...new Map(rows.map(row=>[row.id,row])).values()];
const isUserInputMessage=row=>row?.role==='user'&&(!row.observation||Boolean(row.inputId||row.nativeInputId)||'delivery' in row||!(typeof row.observation==='object'&&row.observation.source&&row.observation.id));
function hasLaterLiveUser(liveMessages,sliceMessages){
 if(!Array.isArray(liveMessages)||!liveMessages.length||!Array.isArray(sliceMessages)||!sliceMessages.length)return false;
 const sliceIds=new Set(sliceMessages.map(row=>row.id));
 // Locate the latest overlapping message in the live tail to preserve chronological order
 // (preventing older hydrated messages from falsely appearing newer than the slice).
 for(let i=liveMessages.length-1;i>=0;i--){
  if(sliceIds.has(liveMessages[i].id)){
   return liveMessages.slice(i+1).some(isUserInputMessage);
  }
 }
 // No overlap: live tail moved completely past the slice (or slice is an earlier window).
 const sliceTail=sliceMessages.at(-1);
 if(typeof sliceTail?.createdAt==='number'){
  return liveMessages.some(row=>isUserInputMessage(row)&&typeof row.createdAt==='number'&&row.createdAt>sliceTail.createdAt);
 }
 return liveMessages.some(isUserInputMessage);
}
export function useConversationDetail(source,beforeApply){
 const [saved,setSaved]=useState(null),[busy,setBusy]=useState(''),[error,setError]=useState(''),[focused,setFocused]=useState(null),[jumpTarget,setJumpTarget]=useState(null),[nativeView,setNativeView]=useState(null),[recordingPages,setRecordingPages]=useState(null);
 const current=useRef(null);
 const sourceKey=source?.id;
 if(current.current?.key!==sourceKey)current.current={key:sourceKey};
 const paging=useRef(null),[frozen,setFrozen]=useState(null);
 const reads=useRef(new Set()),retryRecording=useRef(null);
 // A read belongs to the visible chat. Releasing it never cancels an accepted
 // command. Saved-history paging is a disposable read only.
 useEffect(()=>()=>{for(const token of reads.current)if(token.id===sourceKey)token.abort.abort()},[sourceKey]);
 const beginRead=id=>{const token={id,abort:new AbortController()};reads.current.add(token);paging.current=token;return token};
 const finishRead=token=>{reads.current.delete(token);token.abort.abort()};
 const originalSource=source;
 useEffect(()=>()=>{paging.current=null},[]);
 if(frozen&&source&&frozen.id===source.id)source={...source,messages:frozen.messages,
  messageWindow:frozen.messageWindow,execution:frozen.execution,executionWindow:frozen.executionWindow,
  workProjection:frozen.workProjection?{...frozen.workProjection,current:false}:undefined};
 const previous=useRef(source?.messageWindow?.total);
 useEffect(()=>{if(paging.current?.id===originalSource?.id)return;setSaved(null);setError('');setBusy('');setFrozen(null);setNativeView(null)},[originalSource?.id]);
 useEffect(()=>{setFocused(null);setJumpTarget(null);setRecordingPages(null);retryRecording.current=null},[originalSource?.id]);
 useEffect(()=>{if(source?.messageWindow?.total<previous.current)setSaved(null);previous.current=source?.messageWindow?.total},[source?.messageWindow?.total]);
 const extra=saved?.id===source?.id?saved:null;
 // Browser deltas preserve unchanged branches. Keep that identity through the
 // annotation/page overlay rather than rebuilding the transcript on draft ticks.
 const currentAnnotations=useMemo(()=>new Map((originalSource?.messages||[]).map(row=>[row.id,{...originalSource.messageAnnotations?.[row.id],inputStatus:row.inputStatus,reactions:originalSource.messageAnnotations?.[row.id]?.reactions||[],assistantReactions:originalSource.messageAnnotations?.[row.id]?.assistantReactions||[],annotationRevision:originalSource.messageAnnotationRevision||0}])),[originalSource?.messages,originalSource?.messageAnnotations,originalSource?.messageAnnotationRevision]);
 const messages=useMemo(()=>source?.messages.map(row=>currentAnnotations.has(row.id)?{...row,...currentAnnotations.get(row.id)}:row),[source?.messages,currentAnnotations]);
 const projected=useMemo(()=>source?{...source,messages}:source,[source,messages]);
 const expandedMessages=useMemo(()=>extra?unique([...extra.messages,...(messages||[])]).map(row=>currentAnnotations.has(row.id)?{...row,...currentAnnotations.get(row.id)}:row):messages,[extra?.messages,currentAnnotations,messages]);
 // The frozen source wrapper may change for live status or annotations while
 // its reading window does not. Keep that window's identity across those renders
 // so the mounted history follower is not disposed during an accepted gesture.
 const legacyOffset=extra&&!extra.messageWindow&&extra.messages.length
  ?extra.sourceOffset!=null?Math.max(0,extra.sourceOffset-(source?.historyManaged?source.sharedHistoryOffset||0:0)):extra.messageOffset:undefined;
 const messageWindow=useMemo(()=>extra?{...source?.messageWindow,
  ...(extra.messageWindow||(extra.messages.length?{offset:legacyOffset,sourceOffset:extra.sourceOffset,before:extra.messages[0].id}:{}))}
  :source?.messageWindow,[source?.messageWindow,extra,legacyOffset]);
 const regular=useMemo(()=>source&&extra?{...source,messages:expandedMessages,sharedHistoryUserTurnOffset:extra.userOffset??source.sharedHistoryUserTurnOffset,
  messageWindow,
  execution:{...source.execution,nodes:unique([...extra.nodes,...(source.execution?.nodes||[])]),turns:unique([...extra.turns,...(source.execution?.turns||[])]),segments:unique([...(extra.segments||[]),...(source.execution?.segments||[])])},
  executionWindow:{...source.executionWindow,...extra.groupWindow,...(extra.nodes.length?{offset:extra.nodeOffset,before:extra.nodes[0].id}:{})}}:projected,[source,extra,projected,expandedMessages,messageWindow]);
 const focusedHere=focused?.sessionId===source?.id?focused:null;
 const nativeHere=nativeView?.id===source?.id?nativeView:null;
 const frozenHasLater=useMemo(()=>!!frozen&&!!originalSource&&frozen.id===originalSource.id&&hasLaterLiveUser(originalSource.messages,frozen.messages),[frozen,originalSource?.id,originalSource?.messages]);
 const focusedHasLater=useMemo(()=>!!focusedHere&&(!!focusedHere.after||hasLaterLiveUser(originalSource?.messages,focusedHere.messages)),[focusedHere,originalSource?.messages]);
 const focusedWindow=useMemo(()=>focusedHere?{mode:'focus',status:'ready',before:focusedHere.before??null,after:focusedHere.after??null}:null,[focusedHere?.before,focusedHere?.after,!!focusedHere]);
 const readingSession=useMemo(()=>nativeHere?{...projected,messages:nativeHere.messages,historyLoading:false,historyError:null,messageWindow:nativeHere.window,hasLaterHistory:true,workProjection:undefined,streaming:'',execution:{nodes:[],turns:[],segments:[]},executionWindow:null}:focusedHere?{...projected,messages:focusedHere.messages,historyLoading:false,historyError:null,workProjection:undefined,streaming:'',execution:focusedHere.execution,
  sharedHistoryOffset:0,navigationOffset:focusedHere.sourceOffset??focusedHere.offset,sharedHistoryUserTurnOffset:focusedHere.userOffset,messageWindow:focusedWindow,hasLaterHistory:focusedHasLater,executionWindow:undefined}:frozenHasLater?{...regular,hasLaterHistory:true}:regular,[nativeHere,focusedHere,focusedWindow,focusedHasLater,frozenHasLater,projected,regular]);
 // An explicitly addressed recording adds only its bounded work page. It does
 // not replace the person's message window or search earlier event pages.
 const recordingsHere=recordingPages&&recordingPages.id===source?.id?recordingPages.pages:null;
 const windowSession=useMemo(()=>{
  if(!readingSession||!recordingsHere?.length)return readingSession;
  const groups=recordingsHere.map(page=>({id:page.group,turnId:page.group,anchorMessageId:null,
   observationWindow:true,phase:'recorded',detailRevision:page.revision,coverage:page.coverage,detailPage:page}));
  return {...readingSession,execution:{...readingSession.execution,
   turns:unique([...groups,...(readingSession.execution?.turns||[])]),
   segments:unique([...groups,...(readingSession.execution?.segments||[])])}};
 },[readingSession,recordingsHere]);
 const annotations=useVisibleMessageAnnotations(windowSession,!nativeHere&&!!(focusedHere||frozen||extra));
 const session=useMemo(()=>windowSession?{...windowSession,messages:annotations.messages}:windowSession,[windowSession,annotations.messages]);
 async function around(messageId,{jump=true,isCurrent=()=>true,reference,extend}={}){
  if(paging.current||!originalSource)return false;
  const id=originalSource.id,token=beginRead(id);retryRecording.current=null;setBusy('conversation');setError('');
  try{
   // Native display IDs belong to a bounded page, not the canonical navigation
   // index. Reopen the signed page directly, even after its cache was evicted.
   if(messageId.startsWith('native-window:')){
    if(reference?.kind!=='transcript-window'||typeof reference.restoreCursor!=='string'||!reference.restoreCursor)throw Error('This saved reading position is no longer available. Scroll to the end, then load this message again.');
    const result=validateHistoryPage(await request('/api/conversation/detail?'+new URLSearchParams({sessionId:id,part:'messages',native:'true',before:reference.restoreCursor}),{signal:token.abort.signal}),{mode:'cursor'});
    if(!result.items.some(row=>row.id===messageId))throw Error('This saved reading position is no longer available. Scroll to the end, then load this message again.');
    if(originalId.current===id&&paging.current===token&&isCurrent()){setFocused(null);setNativeView({id,messages:result.items,window:returnedWindow(result)});if(jump)setJumpTarget({id:messageId});return true}
    return false;
   }
   const result=await request('/api/conversation/navigation?'+new URLSearchParams({sessionId:id,messageId,window:'true'}),{signal:token.abort.signal});
   if(!Array.isArray(result?.messages)||!result.messages.some(row=>row.id===messageId))throw Error('This message could not be loaded. Try again.');
   if(originalId.current===id&&paging.current===token&&isCurrent()){
    if(extend)beforeApply?.();
    setFocused(previous=>{
     if(!extend||previous?.sessionId!==id)return {...result,sessionId:id};
     const early=extend==='earlier',left=early?result:previous,right=early?previous:result;
     return {...previous,messages:unique([...left.messages,...right.messages]),
      before:left.before,after:right.after,offset:left.offset,sourceOffset:left.sourceOffset,userOffset:left.userOffset,
      execution:{nodes:unique([...(left.execution?.nodes||[]),...(right.execution?.nodes||[])]),
       turns:unique([...(left.execution?.turns||[]),...(right.execution?.turns||[])]),
       segments:unique([...(left.execution?.segments||[]),...(right.execution?.segments||[])])}};
    });
    if(jump)setJumpTarget({id:messageId});return true;
   }
   return false;
  }catch(error){if(!token.abort.signal.aborted&&originalId.current===id&&paging.current===token&&isCurrent())setError(error.message);return false}
  finally{finishRead(token);if(paging.current===token){paging.current=null;setBusy('')}}
 }
 function latest(jump=true){paging.current?.abort.abort();paging.current=null;retryRecording.current=null;setNativeView(null);setFrozen(null);setFocused(null);setSaved(null);setRecordingPages(null);setError('');setBusy('');setJumpTarget(jump?{id:'latest'}:null)}
 async function recordings(group){
  if(paging.current||!session)return false;
  const id=session.id;
  retryRecording.current=group;setError('');
  if(session.execution?.segments?.some(row=>row.id===group&&row.observationWindow)){
   setJumpTarget({sessionId:id,group});return true;
  }
  const token=beginRead(id);setBusy('recordings');setJumpTarget(null);
  try{
   if(typeof group!=='string'||!group.startsWith('event-window:'))throw Error('This saved recording is no longer available. Open the call again.');
   const page=await request('/api/conversation/detail?'+new URLSearchParams({sessionId:id,part:'nodes',group}),{signal:token.abort.signal});
   if(page?.group!==group||page.revision==null||!Array.isArray(page.items))
    throw Error('This saved recording could not be read. Try again.');
   if(token.abort.signal.aborted||paging.current!==token||originalId.current!==id)return false;
   setRecordingPages(old=>({id,pages:[...(old?.id===id?old.pages:[]).filter(row=>row.group!==group),page]}));
   setJumpTarget({sessionId:id,group});return true;
  }catch(e){if(!token.abort.signal.aborted&&paging.current===token&&originalId.current===id)setError(e.message);return false}
  finally{finishRead(token);if(paging.current===token){paging.current=null;setBusy('')}}
 }
 async function earlier(part){
  if(paging.current||!session)return;
  if(focusedHere)return focusedHere.before?around(focusedHere.before,{jump:false,extend:'earlier'}):undefined;
  const id=session.id,token=beginRead(id);
  const key=current.current;
  retryRecording.current=null;setBusy('conversation');setError('');setFrozen(session);
  const parts=nativeHere?['messages']:part==='all'?['messages','nodes']:[part||'messages'];
  const windows=parts.map(part=>({part,window:part==='messages'?session.messageWindow:session.executionWindow})).filter(({window})=>hasEarlierWindow(window));
  try{
   // Commit the paired pages once, after both requests succeed. Current text
   // stays mounted while loading so activity cannot precede its messages.
   const results=await Promise.all(windows.map(async ({part,window})=>({part,window,result:await request('/api/conversation/detail?'+new URLSearchParams({sessionId:id,part:window.part||part,before:window.before,...(nativeHere?{native:'true'}:{})}),{signal:token.abort.signal})})));
   for(const {window,result} of results)validateHistoryPage(result,window);
   if(current.current!==key)return;
   if(paging.current!==token||originalId.current!==id)return;
   beforeApply?.();
   if(nativeHere){
    const result=results[0]?.result;
    if(result)setNativeView(old=>old?.id===id?{...old,messages:unique([...result.items,...old.messages]),window:returnedWindow(result)}:old);
    return;
   }
   setSaved(old=>{
    let previous=old?.id===id?old:{id,messages:[],nodes:[],turns:[]};
    for(const {part,window,result} of results)previous={...previous,[part]:unique([...(window.part==='groups'?[]:result.items),...previous[part],...(part==='messages'?session.messages:[])]),
     ...(part==='messages'?{messageOffset:result.offset,sourceOffset:result.sourceOffset,userOffset:result.userOffset,
      ...(window.mode==='cursor'?{messageWindow:returnedWindow(result)}:{})}:{nodeOffset:result.offset,turns:unique([...(result.turns||[]),...previous.turns]),segments:unique([...(window.part==='groups'?result.items:result.segments||[]),...(previous.segments||[])]),groupWindow:window.part==='groups'?returnedWindow(result):previous.groupWindow})};
    return previous;
   });
  }catch(e){if(!token.abort.signal.aborted&&originalId.current===id)setError(e.message)}finally{finishRead(token);if(paging.current===token){paging.current=null;setBusy('')}}
 }
 async function later(){if(focusedHere?.after)return around(focusedHere.after,{jump:false,extend:'later'})}
 const originalId=useRef(originalSource?.id);
 if(originalId.current!==originalSource?.id){originalId.current=originalSource?.id;paging.current=null}
 const hasEarlier=focusedHere?!!focusedHere.before:hasEarlierWindow(session?.messageWindow);
 const hasLater=!!focusedHere?.after;
 const gaps=session?.messageWindow?.unavailableRanges?.length;
 // Conversation history has one scrolling surface. Alternate runtime snapshots
 // and page-navigation modes are diagnostics, not another consumer workflow.
 const controls=<>
  {busy&&<p className="a-caption" role="status">{busy==='recordings'?'Loading saved recording…':'Loading messages…'}</p>}
  {!!gaps&&<p role="status">Some saved messages could not be shown. You can keep scrolling to earlier messages.</p>}
  {error&&<p role="alert">{error} <button className="a-link" type="button" disabled={!!busy} onClick={()=>retryRecording.current?recordings(retryRecording.current):earlier()}>Try again</button></p>}
 </>;

 const readControls=<>{controls}{annotations.error&&<p role="status">Could not refresh message reactions. <button type="button" className="a-link" onClick={annotations.retry}>Retry reactions</button></p>}</>;
 return {session,controls:readControls,earlier,later,hasEarlier,hasLater,busy,around,latest,recordings,focused:!!focusedHere||!!nativeHere||!!frozen,jumpRequest:jumpTarget};
}
