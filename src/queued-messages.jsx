import React,{useRef,useState} from 'react';
import {ArrowUp,ChevronDown,Pencil,Play,X} from 'lucide-react';
import {Markdown} from './markdown';
import {AttachmentStrip} from './chat-controls';
import {QuoteCard,QuotedDocument} from './message-interactions';
import {ReorderList} from './reorder-list';
import {usePendingMessageEdit} from './pending-message-edits';
import {afterTurnMessageError} from './queued-messages-policy.js';
import './queued-messages.css';

export function queuedPreview(item){
 return item.text?.replace(/\s+/g,' ').trim()||item.attachments?.map(file=>file.name).join(', ')||'Message';
}

export function QueuedMessages({session,state,dispatch,onEdit,onDraftFocus,disabled=false}){
 const queue=session?.queuedMessages,items=queue?.items||[];
 const [open,setOpen]=useState(false),[expanded,setExpanded]=useState(new Set()),[error,setError]=useState(''),[draftConflict,setDraftConflict]=useState(false);
 const current=useRef(null);current.current={sessionId:session?.id,queue};
 const pending=usePendingMessageEdit(JSON.stringify(['message-queue',state?.client?.hostInstanceId,session?.id]),message=>setError(message));
 const busy=pending.pending||disabled;
 if(!items.length)return null;
 async function perform(operation,item){
  if(disabled||pending.isPending())return;
  const sessionId=session.id,expectedQueueRevision=queue.revision;
  setError('');setDraftConflict(false);
  try{
   const receipt=await pending.run(()=>operation==='edit'?onEdit(item,expectedQueueRevision):dispatch('conversation.queue.'+operation,{sessionId,expectedQueueRevision,...(item?{itemId:item.id}:{})},{feedback:false}));
   if(receipt?.accepted!==true)throw Object.assign(Error(receipt?.error||'The queue change was not confirmed. Your saved messages were kept.'),{code:receipt?.code});
  }catch(error){
   if(current.current.sessionId===sessionId){setError(error.message);setDraftConflict(['queue_draft_present','draft_not_empty'].includes(error.code))}
  }
 }
 const toggle=id=>setExpanded(previous=>{const next=new Set(previous);next.has(id)?next.delete(id):next.add(id);return next});
 const controls=item=><span className="a-queued-actions">
  <button type="button" className="a-icon" aria-label="Cancel queued message" title="Cancel queued message" disabled={busy} onClick={()=>perform('cancel',item)}><X size={16}/></button>
  <button type="button" className="a-icon" aria-label="Edit queued message" title="Edit queued message" disabled={busy} onClick={()=>perform('edit',item)}><Pencil size={16}/></button>
  {item.canSendNow&&!session?.externalAgent&&<button type="button" className="a-icon" aria-label="Send queued message now" title="Send now" disabled={busy} onClick={()=>perform('sendNow',item)}><ArrowUp size={16}/></button>}
 </span>;
 const body=item=><div className="a-queued-body">
  <AttachmentStrip items={item.attachments} sessionId={session.id}/>
  {item.replyTo?.version!==2&&<QuoteCard quote={item.replyTo} sessionId={session.id} dispatch={dispatch}/>}
  {item.document||item.replyTo?.version===2?<QuotedDocument document={item.document||item.replyTo} sessionId={session.id} dispatch={dispatch}/>:<Markdown text={item.text||''} userContent/>}
 </div>;
 const row=(item,{handle}={})=><>
  <div className="a-queued-line">
   {handle}<button type="button" className="a-queued-preview" aria-expanded={expanded.has(item.id)} onClick={()=>toggle(item.id)}><ChevronDown size={14} aria-hidden="true"/><span>{queuedPreview(item)}</span></button>
   {controls(item)}
  </div>
  {expanded.has(item.id)&&body(item)}
 </>;
 return <section className="a-queued-messages" aria-label="Queued messages" data-part="queued-messages" aria-busy={pending.pending||undefined}>
  {items.length===1?<div className="a-queued-single"><span className="a-queued-label">{queue.status==='held'?'Paused':'Queued'}</span><div>{row(items[0])}</div></div>:<>
   <button type="button" className="a-queued-preview a-queued-count" aria-expanded={open} onClick={()=>setOpen(!open)}><ChevronDown size={14} aria-hidden="true"/>{items.length} queued messages{queue.status==='held'?' · paused':''}</button>
   {open&&<ReorderList items={items.map(item=>({...item,label:queuedPreview(item)}))} ids={items.map(item=>item.id)} contextKey={session.id} orderKey={queue.revision} busy={busy} renderItem={row} action="conversation.queue.reorder" onChange={async ids=>{
    const result=await pending.run(()=>dispatch('conversation.queue.reorder',{sessionId:session.id,expectedQueueRevision:queue.revision,ids},{feedback:false}));
    if(result?.accepted!==true)throw Error(result?.error||'The new message order was not confirmed.');
    return {orderKey:result.result?.revision};
   }}/>}
  </>}
  {queue.status==='held'&&<button type="button" className="a-icon a-queued-resume" aria-label="Resume queued messages" title="Resume queued messages" disabled={busy} onClick={()=>perform('resume')}><Play size={16}/></button>}
  {queue.status==='held'&&typeof queue.reason==='string'&&queue.reason.trim()&&<p role="status" className="a-caption">{queue.reason}</p>}
  {error&&<p role="status" className="a-caption">{error}{draftConflict&&<button type="button" className="a-link" onClick={onDraftFocus}>Go to draft</button>}</p>}
 </section>;
}

export function SendTiming({disabled,onSend,external=false,queueDisabled=disabled,sideAsk=null}){
 const details=useRef(null);
 const menuDisabled=disabled&&queueDisabled&&!sideAsk;
 // With Side Chat the menu chooses where as well as when.
 const label=sideAsk?'Send options':'Choose when to send';
 const close=()=>{if(details.current)details.current.open=false};
 return <details className="a-send-timing" ref={details} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();details.current.open=false;details.current.querySelector('summary')?.focus()}}}>
  <summary aria-label={label} title={label} aria-disabled={menuDisabled||undefined} onClick={event=>{if(menuDisabled)event.preventDefault()}}><ChevronDown size={16}/></summary>
  <div className="a-send-timing-menu">
   <button type="button" disabled={disabled} onClick={event=>{details.current.open=false;onSend(event,'now')}}>Send now</button>
   <button type="button" disabled={queueDisabled} onClick={event=>{details.current.open=false;onSend(event,'after_turn')}}>{external?'Queue after this turn':'Send after this turn'}</button>
   {sideAsk?.({close})}
  </div>
 </details>;
}
