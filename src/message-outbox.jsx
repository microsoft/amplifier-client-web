import {viewStorage} from './view-storage.js';
import React,{useCallback,useId,useLayoutEffect,useRef,useState} from 'react';
const key='amplifier.messageOutbox.v1';
export function readOutbox(storage){
 try{return JSON.parse(storage?.getItem(key)||'[]').filter(row=>row&&typeof row.id==='string'&&typeof row.commandId==='string'&&(row.sessionId===null||typeof row.sessionId==='string')&&typeof row.text==='string'&&Array.isArray(row.attachmentIds)&&row.attachmentIds.every(id=>typeof id==='string')&&['sending','failed','unknown'].includes(row.status)).map(row=>({...row,status:row.status==='sending'?'unknown':row.status}));}catch{return []}
}
export function outboxMatches(entry,scope){return typeof scope==='string'&&!!scope&&entry.scope===scope}
export function outboxMessages(messages,entries,sessionId,scope,queuedItems=[]){
 const queued=new Set(queuedItems.map(item=>item.id));
 const pending=entries.filter(row=>row.sessionId===(sessionId??null)&&outboxMatches(row,scope)&&!queued.has(row.commandId));
 const confirmed=messages.map(message=>{const entry=pending.find(row=>row.commandId===message.inputId);return entry&&!['accepted','queued_for_update','held'].includes(message.delivery?.status)?{...message,localDelivery:{...entry,...(['failed','sending','queued'].includes(message.delivery?.status)?{status:message.delivery.status}:{})}}:message});
 const unsaved=pending.filter(row=>!row.closed&&!messages.some(message=>message.inputId===row.commandId)).map(row=>({id:row.id,inputId:row.commandId,role:'user',text:row.text,recipientAgentId:row.recipientAgentId,recipientAgentLabel:row.recipientAgentLabel,via:row.via,createdAt:row.createdAt,attachments:row.attachments,replyTo:row.replyTo,localDelivery:row}));
 // Keep an old failed attempt at the time it was written. Server order is
 // authoritative, including imported messages with out-of-order timestamps.
 for(const row of unsaved){
  const next=row.localDelivery.status==='failed'?confirmed.findIndex(message=>message.createdAt>row.createdAt):-1;
  confirmed.splice(next<0?confirmed.length:next,0,row);
 }
 return confirmed;
}
export function ClosedDeliveryItems({entries,sessionId,scope,reopen}){
 const closed=entries.filter(row=>row.closed&&row.sessionId===(sessionId??null)&&outboxMatches(row,scope));
 const buttons=useRef(new Map()),pendingFocus=useRef(null),emptyFocus=useRef(null),descriptionId=useId();
 const [emptyContext,setEmptyContext]=useState(null);
 useLayoutEffect(()=>{
  if(emptyContext&&(emptyContext.scope!==scope||emptyContext.sessionId!==sessionId||
    closed.length>0&&!pendingFocus.current))setEmptyContext(null);
  const pending=pendingFocus.current;if(!pending||closed.some(row=>row.id===pending.id))return;
  pendingFocus.current=null;
  if(pending.scope!==scope||pending.sessionId!==sessionId||document.activeElement!==document.body)return;
  const target=buttons.current.get(pending.next)||buttons.current.get(pending.previous)||emptyFocus.current;
  target?.focus({preventScroll:true});
 });
 if(!closed.length)return emptyContext?.scope===scope&&emptyContext?.sessionId===sessionId?
  <p ref={emptyFocus} tabIndex={-1} role="status">All closed delivery items reopened. Nothing was sent again.</p>:null;
 return <details className="a-delivery-warning"><summary>Closed delivery items ({closed.length})</summary>
  <p>Kept in this browser tab. Closing does not confirm delivery or cancel work. Reopening does not resend.</p>
  {closed.map((row,index)=><div key={row.id}><p id={descriptionId+'-'+index} style={{whiteSpace:'pre-wrap'}}>{row.text}</p>
   {!!row.attachments?.length&&<ul>{row.attachments.map(file=><li key={file.id}>{file.name}</li>)}</ul>}
   <p>{row.status==='failed'?'Not sent':'Delivery unconfirmed'} · Closed by you</p>
   <button type="button" className="a-link" aria-describedby={descriptionId+'-'+index}
    ref={node=>{if(node)buttons.current.set(row.id,node);else buttons.current.delete(row.id)}}
    onClick={()=>{pendingFocus.current={id:row.id,next:closed[index+1]?.id,previous:closed[index-1]?.id,scope,sessionId};if(closed.length===1)setEmptyContext({scope,sessionId});reopen(row.id)}}>Reopen delivery item</button>
  </div>)}
 </details>;
}
export function useMessageOutbox(){
 const [entries,setEntries]=useState(()=>{try{return readOutbox(viewStorage)}catch{return []}}),current=useRef(entries),[storageError,setStorageError]=useState(false);
 const update=useCallback((id,patch)=>{
  const rows=current.current,found=rows.some(row=>row.id===id);
  if(!found&&patch!==null&&!patch.commandId)return; // A late reply cannot recreate an already acknowledged entry.
  const next=patch===null?rows.filter(row=>row.id!==id):found?rows.map(row=>row.id===id?{...row,...patch}:row):[...rows,{id,...patch}];
  current.current=next;setEntries(next);try{viewStorage.setItem(key,JSON.stringify(next));setStorageError(false)}catch{setStorageError(true)}
  return next.find(row=>row.id===id);
 },[]);
 const acknowledge=useCallback((sessionId,inputId,receipt,scope)=>{
  if(!sessionId||!inputId||receipt?.delivery!=='accepted')return;
  for(const entry of current.current)
   if(entry.sessionId===sessionId&&entry.commandId===inputId&&outboxMatches(entry,scope))update(entry.id,null);
 },[update]);
 return {entries,current,update,acknowledge,storageError};
}
