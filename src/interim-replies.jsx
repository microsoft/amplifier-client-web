import React,{useCallback,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {foldInterimRows,groupForMessage,interimCandidateGroups,interimOpen,retainInterimIds,unfoldedInFlightAssistantIds} from './interim-replies.js';
import {WorkTimeline} from './timeline';
import {MessageEntry,StreamingMessage} from './message-actions';
import {retainVoiceWorkIds} from './voice-work-rows.js';
import {detailOpen} from './interface-detail';
import {useShellContext} from './shell/runtime';
import {InlineMedia} from './inline-media';
import {ArtifactLinks} from './inline-artifacts';
import {isNearBottom,SCROLL_APPLIED_EVENT} from './chat-scroll.js';

function interimGroupNodes(pane,group){
 if(!pane||!group)return [];
 const nodes=[];
 if(group.messageIds?.size){
  for(const node of pane.querySelectorAll?.('[data-message-id]')||[]){
   if(group.messageIds.has(node.dataset?.messageId)&&!node.closest?.('[hidden]'))nodes.push(node);
  }
 }
 if(group.turnIds?.size){
  for(const node of pane.querySelectorAll?.('[data-group-id]')||[]){
   if(group.turnIds.has(node.dataset?.groupId)&&!node.closest?.('[hidden]'))nodes.push(node);
  }
 }
 return nodes;
}

function nodeVisibleInPane(pane,node){
 if(typeof pane.getBoundingClientRect!=='function'||typeof node.getBoundingClientRect!=='function')return true;
 const paneRect=pane.getBoundingClientRect(),nodeRect=node.getBoundingClientRect();
 if(!paneRect||!nodeRect||paneRect.height<=0||nodeRect.height<=0)return false;
 return nodeRect.bottom>paneRect.top&&nodeRect.top<paneRect.bottom;
}

function selectionTouchesNodes(selection,nodes){
 if(!selection||selection.isCollapsed)return false;
 return nodes.some(node=>
  (selection.anchorNode&&node.contains?.(selection.anchorNode))||
  (selection.focusNode&&node.contains?.(selection.focusNode))||
  (typeof selection.containsNode==='function'&&selection.containsNode(node,true))
 );
}

function scrollMode(scroll){
 const controller=typeof scroll==='function'?{getState:scroll}:scroll?.current??scroll;
 const current=controller?.getState?.();
 return typeof current?.kind==='string'?current.kind:null;
}

export function readingInterimGroup(pane,group,scroll){
 if(!pane||!group)return false;
 const nodes=interimGroupNodes(pane,group);
 if(!nodes.length)return false;
 const doc=pane.ownerDocument;
 const active=doc?.activeElement;
 if(active&&nodes.some(node=>node.contains?.(active)))return true;
 if(selectionTouchesNodes(doc?.getSelection?.(),nodes))return true;
 const mode=scrollMode(scroll);
 const scrollable=!(pane.clientHeight>0&&pane.scrollHeight<=pane.clientHeight);
 const manual=mode?mode==='manual-reading'&&scrollable:!isNearBottom(pane);
 return manual&&nodes.some(node=>nodeVisibleInPane(pane,node));
}

function isLiveCandidate(state,group){
 for(const id of group.messageIds)if(state.liveMessages.has(id))return true;
 return false;
}

// Only live in-flight -> completed transitions can be deferred, and only while
// the reader has focus/selection inside or is manually reading that specific
// interim group. Already-completed historical turns (initial open, saved
// mid-chat scroll position, earlier/around paging) fold immediately without
// entering deferred state. No reading state is sent to the runtime.
export function useInterimReplies(rows,data,enabled,sessionId,pane,expanded,act,paneKey,scroll){
 const saved=useRef(null),[revision,refresh]=useState(0);
 const scrollRef=useRef(scroll);
 scrollRef.current=scroll;
 if(!saved.current||saved.current.sessionId!==sessionId)
  saved.current={sessionId,seen:new Set(),deferred:new Set(),liveMessages:new Set(),candidates:new Map(),rows:[]};
 const state=saved.current;
 const candidates=useMemo(()=>enabled===true?interimCandidateGroups(rows,data):new Map(),[rows,data,enabled]);
 state.candidates=candidates;
 const livePending=new Set();
 if(enabled===true){
  for(const [id,group] of candidates)if(!state.seen.has(id)&&isLiveCandidate(state,group))livePending.add(id);
 }
 useLayoutEffect(()=>{
  let changed=false;
  if(enabled!==true){
   if(state.seen.size||state.deferred.size||state.liveMessages.size){
    state.seen.clear();state.deferred.clear();state.liveMessages.clear();
   }
   return;
  }
  for(const id of [...state.deferred])if(!candidates.has(id)){state.deferred.delete(id);changed=true}
  for(const [id,group] of candidates)if(!state.seen.has(id)){
   state.seen.add(id);
   if(isLiveCandidate(state,group)){
    if(readingInterimGroup(pane.current,group,scrollRef.current))state.deferred.add(id);
    else changed=true;
   }
  }
  state.liveMessages=unfoldedInFlightAssistantIds(rows);
  if(changed)refresh(value=>value+1);
 },[rows,candidates,enabled,state,pane]);
 useLayoutEffect(()=>{
  const element=pane.current;if(!element||enabled!==true)return;
  const view=element.ownerDocument?.defaultView||globalThis;
  const raf=fn=>view.requestAnimationFrame?view.requestAnimationFrame(fn):setTimeout(fn,0);
  const caf=id=>view.cancelAnimationFrame?view.cancelAnimationFrame(id):clearTimeout(id);
  const release=()=>{
   if(!state.deferred.size)return;
   let changed=false;
   for(const id of [...state.deferred]){
    const group=state.candidates.get(id);
    if(!group||!readingInterimGroup(element,group,scrollRef.current)){state.deferred.delete(id);changed=true}
   }
   if(changed)refresh(value=>value+1);
  };
  element.addEventListener('scroll',release);
  element.addEventListener(SCROLL_APPLIED_EVENT,release);
  element.ownerDocument?.addEventListener('selectionchange',release);
  let frame;
  const focusout=()=>{
   if(!state.deferred.size)return;
   if(frame!==undefined)caf(frame);
   frame=raf(()=>{frame=undefined;release()});
  };
  element.addEventListener('focusout',focusout);
  return()=>{
   if(frame!==undefined)caf(frame);
   element.removeEventListener('scroll',release);
   element.removeEventListener(SCROLL_APPLIED_EVENT,release);
   element.ownerDocument?.removeEventListener('selectionchange',release);
   element.removeEventListener('focusout',focusout);
  };
 },[state,pane,enabled,paneKey]);
 // Retain live-transitioning rows only until the layout effect checks scoped reading intent.
 const deferred=new Set([...state.deferred,...livePending]);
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
 const outputs=message=><div data-interim-output={message.id}>
  <InlineMedia sessionId={session.id} messageId={message.id} mediaRevision={session.mediaRevision||0} linkedMediaAvailable={session.linkedMediaAvailable} configurationBusy={!!session.configurationBusy} dispatch={dispatch}/>
  <ArtifactLinks state={state} message={message} act={act} dispatch={dispatch}/>
 </div>;
 return <>
  <WorkTimeline row={row} items={row.items} data={data} state={state} act={act}
   renderMessage={message=>message.streaming?<StreamingMessage session={session} state={state} embedded/>:<>{renderMessage?renderMessage({id:message.id,message},{workEmbedded:!!row.voiceWork,omitMedia:true}):<MessageEntry message={message} session={session} state={state} act={act} dispatch={dispatch} working={working} workEmbedded={!!row.voiceWork} omitMedia/>}{outputs(message)}</>}/>
  {(row.interim||row.voiceWork)&&!open&&row.items.filter(item=>item.message&&!item.message.streaming).map(({message})=>
   <React.Fragment key={message.id}>{outputs(message)}</React.Fragment>)}
 </>;
}
