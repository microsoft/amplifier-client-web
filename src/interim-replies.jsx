import React,{useCallback,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {foldInterimRows,groupForMessage,heldInterim,interimResponse,interimOpen,observeInterim,retainInterimIds} from './interim-replies.js';
import {WorkTimeline} from './timeline';
import {MessageEntry,StreamingMessage} from './message-actions';
import {retainVoiceWorkIds} from './voice-work-rows.js';
import {detailOpen} from './interface-detail';
import {useShellContext} from './shell/runtime';
import {InlineMedia} from './inline-media';
import {ArtifactLinks,hasArtifactLinks} from './inline-artifacts';

// Only a live turn's fold can be deferred; history folds as it arrives. Seen and
// deferred updates are tracked by message, so one group never holds another. No
// reading state is sent to the runtime.
export function useInterimReplies(rows,data,enabled,sessionId,pane,expanded,act,paneKey,scroll){
 const saved=useRef(null),[revision,refresh]=useState(0);
 if(!saved.current||saved.current.sessionId!==sessionId)saved.current={sessionId,seen:new Set(),deferred:new Set(),
  observed:new Set(),rows:[],source:null};
 const state=saved.current;
 const candidates=useMemo(()=>rows.flatMap(row=>{
  const response=row.kind==='message'&&interimResponse(row.message);
  return response?[row.message.id]:[];
 }),[rows]);
 const held=useCallback(ids=>heldInterim(pane.current,state.source.rows,state.source.data,ids,
  scroll?.current?.getState().kind==='manual-reading'),[state,pane,scroll]);
 const live=()=>candidates.filter(id=>!state.seen.has(id)&&state.observed.has(id));
 useLayoutEffect(()=>{
  state.source={rows,data};
  if(!enabled){
   if(state.seen.size||state.deferred.size){state.seen.clear();state.deferred.clear();refresh(value=>value+1)}
   state.observed.clear();
  }else{
   const completed=new Set(live());
   for(const id of candidates)state.seen.add(id);
   if(completed.size){
    // Classify a move made just before this commit, then decide while the
    // completed turn's rows are still rendered.
    scroll?.current?.classifyExternalMove();
    const heldIds=held(completed);
    for(const id of heldIds)state.deferred.add(id);
    if(heldIds.size<completed.size)refresh(value=>value+1);
   }
  }
  observeInterim(rows,state.observed);
 },[rows,data,candidates,enabled,state,held,scroll]);
 useLayoutEffect(()=>{
  const element=pane.current;if(!element)return;
  let frame=0;
  const release=()=>{
   frame=0;if(!state.deferred.size)return;
   const still=held(state.deferred);
   if(still.size<state.deferred.size){state.deferred=still;refresh(value=>value+1)}
  };
  // Next frame: focus has settled and the scroll controller has seen the move.
  const check=()=>{if(state.deferred.size&&!frame)frame=requestAnimationFrame(release)};
  element.addEventListener('scroll',check);element.addEventListener('focusout',check);
  element.ownerDocument.addEventListener('selectionchange',check);
  return()=>{cancelAnimationFrame(frame);element.removeEventListener('scroll',check);element.removeEventListener('focusout',check);element.ownerDocument.removeEventListener('selectionchange',check)};
 },[state,pane,held,enabled,paneKey]);
 // Folding removes rows. Restore the reading position in the same commit, before
 // a clamped scroll offset can be mistaken for a move by the reader.
 useLayoutEffect(()=>{if(revision)scroll?.current?.settleLayout()},[revision,scroll]);
 // Until the layout effect has checked a live completion, retain its rows.
 const deferred=new Set([...state.deferred,...(enabled?live():[])]);
 const folded=useMemo(()=>retainInterimIds(retainVoiceWorkIds(foldInterimRows(rows,data,enabled,{deferred}),state.rows),state.rows),[rows,data,enabled,state,revision]);
 useLayoutEffect(()=>{state.rows=folded},[state,folded]);
 const ensureVisible=useCallback(async id=>{
  const row=groupForMessage(folded,id);if(!row)return false;
  const opened=new Set(expanded||[]),key=row.voiceWork?row.summaryId:row.id;
  if(row.voiceWork?opened.has(key):interimOpen(opened,row))return false;
  opened.delete('closed:'+key);opened.add(key);
  for(const item of row.items)if(item.message)opened.add('interim-message:'+item.message.id);
  await act('view.update',{patch:{executionExpanded:[...opened]}});
  return true;
 },[folded,expanded,act]);
 return {rows:folded,ensureVisible};
}

export function ConversationWork({row,data,state,act,dispatch,session,working,renderMessage}){
 const shell=useShellContext(),detail=shell?.composition?.presentation?.interfaceDetail||shell?.composition?.presentation?.executionDetail||'standard';
 const expanded=new Set(state.view?.executionExpanded||[]),open=row.interim?interimOpen(expanded,row):row.voiceWork&&detailOpen(expanded,row.summaryId,detail);
 // An empty wrapper would still take a transcript gap. The paired Unified host
 // (microsoft/amplifier-unified#3453) projects session.linkedMediaAvailable and
 // per-message hasLinkedMedia: true on /api/state, SSE deltas,
 // /api/conversation/detail?part=messages and /api/conversation/navigation?window=true
 // (omitting it on text-only rows). Only flagged messages or messages with saved
 // artifacts mount a collapsed owner; non-collapsed MessageEntry keeps its
 // chat-level discovery path.
 const outputs=message=>{
  const media=session.linkedMediaAvailable===true&&message.hasLinkedMedia===true;
  if(!media&&!hasArtifactLinks(state,message.id))return null;
  return <div data-interim-output={message.id}>
   {media&&<InlineMedia sessionId={session.id} messageId={message.id} mediaRevision={session.mediaRevision||0} linkedMediaAvailable={session.linkedMediaAvailable} configurationBusy={!!session.configurationBusy} dispatch={dispatch}/>}
   <ArtifactLinks state={state} message={message} act={act} dispatch={dispatch}/>
  </div>;
 };
 return <>
  <WorkTimeline row={row} items={row.items} data={data} state={state} act={act}
   renderMessage={message=>message.streaming?<StreamingMessage session={session} state={state} embedded/>:<>{renderMessage?renderMessage({id:message.id,message},{workEmbedded:!!row.voiceWork,omitMedia:true}):<MessageEntry message={message} session={session} state={state} act={act} dispatch={dispatch} working={working} workEmbedded={!!row.voiceWork} omitMedia/>}{outputs(message)}</>}/>
  {(row.interim||row.voiceWork)&&!open&&row.items.filter(item=>item.message&&!item.message.streaming).map(({message})=>
   <React.Fragment key={message.id}>{outputs(message)}</React.Fragment>)}
 </>;
}
