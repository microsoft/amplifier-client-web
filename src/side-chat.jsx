// Side Chat: a live Canvas view over one hidden, tool-free chat. The host owns
// it; this view reads state frames and sideChat.read, and never sends to main.
import React,{useEffect,useId,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react';
import {ArrowLeft,ArrowUp,Copy,Check,FilePlus2,Square,Trash2,RotateCcw,X} from 'lucide-react';
import {Markdown} from './markdown';
import {selectedQuote} from './message-quote-selection.js';
import {usePanelLayout} from './panel-layout';
import {useInertWhile} from './responsive-navigation';
import {sessionStatus} from './session-status.js';
import {useComposerReturn} from './composer-return-preference.jsx';
import {writeClipboardText,clipboardNotice} from './clipboard-copy.js';
import {DELIVERY_LABELS,TEXT_LIMIT,TOOL_LIMIT,capturedInProgress,copyTime,deliveryStatus,estimateCopy,findSideSession,mainMovedOn,
 messageAddable,messageInterrupted,modelText,omissionNotice,sideBusy,sideMessages,sourceDigest,usageText} from './side-chat-model.js';
import './side-chat.css';

export function useSideChatRecord(controller,sessionId){
 const snapshot=()=>controller.get(sessionId);
 return useSyncExternalStore(controller.subscribe,snapshot,snapshot);
}

// What the host currently says about this chat's one side chat. The live state
// row is newer than the last sideChat.read; read alone serves when no row is sent.
function sideView(record,state,sessionId,controller){
 const row=findSideSession(state?.sessions,sessionId,controller.discarded),read=record.read;
 const saved=read&&!read.missing?read:null,exists=!!row||!!saved;
 const messages=sideMessages(saved,row);
 const answering=exists&&(row?sideBusy(row):saved.answering);
 const status=row?.status??saved?.status??'idle';
 return {row,read,exists,status,answering,messages,
  preparing:answering&&(row?row.preparation?.status==='preparing':saved.preparing),
  streaming:(row?row.streaming:saved?.streaming)||'',
  streamingId:row?.streamingId??null,
  interrupted:!answering&&saved?.status==='interrupted'&&!['error','stopped'].includes(status)&&messages.at(-1)?.role==='user',
  capture:saved?.capture||row?.sideChat?.capture||null,
  model:saved?.model||row?.selection||null,
  mainEdited:saved?.mainEdited===true,
  error:(row?row.error:saved?.error)||'',
  usage:usageText(saved?.usage)};
}

// Breakpoints do not say whether Canvas covers the chat; its presentation does.
export function chatCovered(node){
 const layout=node?.closest?.('.a-layout'),chat=layout?.querySelector?.(':scope>.a-conversation'),canvas=node?.closest?.('.a-canvas-panel');
 if(!chat||!canvas||typeof getComputedStyle!=='function')return false;
 if(getComputedStyle(chat).visibility==='hidden')return true;
 const a=canvas.getBoundingClientRect(),b=chat.getBoundingClientRect();
 return a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1;
}

function useCoveredChat(root,...changes){
 const [covered,setCovered]=useState(false),chat=useRef(null);
 useLayoutEffect(()=>{
  const node=root.current,conversation=node?.closest?.('.a-layout')?.querySelector?.(':scope>.a-conversation')??null;
  chat.current=conversation;
  if(!conversation||typeof ResizeObserver!=='function')return;
  const measure=()=>setCovered(chatCovered(node));
  measure();
  const observer=new ResizeObserver(measure);
  observer.observe(node);observer.observe(conversation);
  window.addEventListener('resize',measure);
  return()=>{observer.disconnect();window.removeEventListener('resize',measure)};
 },changes);
 // Keep keyboard and screen reader focus out of a chat the person cannot see.
 useInertWhile(chat,covered);
 return covered;
}

// One polite announcer. Streaming text is never announced.
export function SideChatAnnouncer({controller,active=true}){
 const announcement=useSyncExternalStore(controller.subscribe,controller.announcement,controller.announcement);
 const before=useRef(announcement.id);
 if(!active)before.current=announcement.id;
 return <div role="status" aria-live="polite" aria-atomic="true" className="a-sr-only" data-private="true" data-part="side-chat-status">{active&&announcement.id>before.current?<span key={announcement.id}>{announcement.text}</span>:null}</div>;
}

// Delivery and refusal results stay beside whichever composer the person can see.
export function SideChatNotice({controller,sessionId}){
 const record=useSideChatRecord(controller,sessionId),{transfer,notice}=record;
 if(transfer?.status==='unknown')return <div className="a-side-chat-notice" data-private="true">
  <span>Your side question could not be confirmed. Your text was kept.</span>
  <button type="button" className="a-link" data-action="sideChat.ask" onClick={()=>controller.check(sessionId)}>Check delivery</button>
 </div>;
 if(!notice||!['refused','kept','error'].includes(notice.kind))return null;
 return <div className="a-side-chat-notice" data-private="true">
  <span>{notice.text}</span>
  <button type="button" className="a-icon" aria-label="Dismiss side chat notice" onClick={()=>controller.clearNotice(sessionId)}><X aria-hidden="true"/></button>
 </div>;
}

// The Send menu row. Only plain text moves; the caller decides what blocks it.
export function SideAskRow({controller,state,sessionId,blocked='',onAsk}){
 const record=useSideChatRecord(controller,sessionId),side=sideView(record,state,sessionId,controller),id=useId();
 const reason=blocked
  ||(record.transfer?'Check delivery for your earlier side question first.':'')
  // Only a live row may block: the host refuses with its own reason otherwise.
  ||(side.row&&side.answering?'The side chat is still answering. One question at a time.':'');
 const time=copyTime(side.capture?.capturedAt);
 return <button type="button" className="a-side-ask-row" aria-label="Ask on the side" aria-describedby={id} data-action="sideChat.ask" disabled={!!reason} onClick={onAsk}>
  <span>Ask on the side</span>
  <small id={id}>{reason||(side.exists?`Continues side chat${time?` \u00b7 copied ${time}`:''}`:'Opens Side chat. The main chat keeps going.')}</small>
 </button>;
}

// Canvas More: permanent deletion choices and usage kept apart from the main chat.
export function SideChatMenu({controller,state,sessionId,close}){
 const record=useSideChatRecord(controller,sessionId),side=sideView(record,state,sessionId,controller);
 const remove=mode=>{close?.(true);controller.requestDelete(sessionId,mode)};
 return <>
  <div className="a-canvas-popover-group">Side chat</div>
  {side.usage&&<p className="a-canvas-popover-foot" data-private="true" data-part="side-chat-usage">Side usage: {side.usage}. Not part of main chat usage.</p>}
  <button type="button" className="a-canvas-popover-row" role="menuitem" data-action="sideChat.discard" disabled={!side.exists} onClick={()=>remove('new')}>
   <RotateCcw aria-hidden="true"/><span className="a-canvas-popover-row-main"><strong>New side chat</strong><small>Replace this one with a fresh copy</small></span>
  </button>
  <button type="button" className="a-canvas-popover-row" role="menuitem" data-action="sideChat.discard" disabled={!side.exists} onClick={()=>remove('discard')}>
   <Trash2 aria-hidden="true"/><span className="a-canvas-popover-row-main"><strong>Discard side chat</strong></span>
  </button>
  <div className="a-canvas-popover-hr"/>
 </>;
}

function ConfirmDelete({controller,sessionId,confirm,side,onDone}){
 const cancel=useRef(null),title=useId(),detail=useId(),replacing=confirm.mode==='new';
 const preview=confirm.preview;
 useLayoutEffect(()=>{cancel.current?.focus?.({preventScroll:true})},[]);
 const dismiss=()=>{controller.cancelDelete(sessionId);onDone()};
 return <div className="a-side-chat-confirm" role="alertdialog" aria-labelledby={title} aria-describedby={detail}>
  <h3 id={title}>{replacing?'Start a new side chat?':'Discard this side chat?'}</h3>
  {preview?.answering&&<p className="a-side-chat-warning"><strong>The side chat is still answering.</strong></p>}
  <p id={detail}>{preview?.description||'Checking what will be deleted\u2026'}</p>
  {confirm.status==='error'&&<p role="alert">{confirm.error}</p>}
  <div className="a-side-chat-confirm-actions">
   <button type="button" ref={cancel} className="a-soft" disabled={confirm.status==='deleting'} onClick={dismiss}>Cancel</button>
   {confirm.status==='error'
    ?<button type="button" className="a-soft" onClick={()=>controller.requestDelete(sessionId,confirm.mode)}>Try again</button>
    :<button type="button" className="a-soft a-danger" data-action="sideChat.discard" disabled={confirm.status!=='ready'} onClick={async()=>{if(await controller.confirmDelete(sessionId,side.row?.id))onDone()}}>
     {confirm.status==='deleting'?'Deleting\u2026':replacing?'Delete and start new':'Discard'}
    </button>}
  </div>
 </div>;
}

// A selection inside an answer adds only that text.
function selectionIn(node){
 const selection=globalThis.window?.getSelection?.();
 if(!node?.contains||!selection||selection.isCollapsed||selection.rangeCount!==1)return null;
 const range=selection.getRangeAt(0);
 if(!node.contains(range.startContainer)&&!node.contains(range.endContainer))return null;
 return selectedQuote(node,selection)||{error:'This selection cannot be added exactly.'};
}

function Answer({message,completed,adding,failure,onAdd}){
 const delivery=message.role==='user'?DELIVERY_LABELS[deliveryStatus(message)]:undefined;
 const article=useRef(null),[copied,setCopied]=useState(false),[copyError,setCopyError]=useState('');
 const user=message.role==='user',author=user?'You':'Amplifier';
 async function add(){
  if(adding)return;
  const quoted=selectionIn(article.current);
  // A selection that cannot be mapped never becomes the whole answer.
  if(quoted?.error){onAdd({messageId:message.id},quoted.error+' Select the passage again, or clear the selection and choose Add to main draft for the whole answer. Nothing was added.');return}
  const selection=quoted?{spans:quoted.spans,sourceDigest:await sourceDigest(quoted.source)}:undefined;
  const tooLong=!selection&&[...String(message.text||'')].length>TEXT_LIMIT;
  onAdd({messageId:message.id,selection},tooLong?'This answer is longer than 12,000 characters. Select a shorter passage first. Nothing was added.':'');
 }
 async function copy(){
  setCopyError('');
  try{await writeClipboardText(String(message.text||''));setCopied(true);setTimeout(()=>setCopied(false),1600)}
  catch(error){setCopyError(clipboardNotice(error,'answer'))}
 }
 return <article ref={article} className="a-side-chat-message" data-role={message.role} data-side-message-id={message.id} aria-label={author}>
  <p className="a-side-chat-author">{author}{delivery&&<> <span>{delivery}</span></>}</p>
  <div className="a-detail-text"><Markdown text={message.text||''} mapSource userContent={user}/></div>
  {messageInterrupted(message)&&<p className="a-caption">Interrupted. Nothing was sent again.</p>}
  {!user&&completed&&<div className="a-side-chat-actions">
   <button type="button" className="a-soft" data-action="sideChat.addToDraft" aria-disabled={adding||undefined} onMouseDown={event=>event.preventDefault()} onClick={()=>add()}><FilePlus2 aria-hidden="true"/>Add to main draft</button>
   <button type="button" className="a-link" onClick={copy}>{copied?<Check aria-hidden="true"/>:<Copy aria-hidden="true"/>}{copied?'Copied':'Copy'}</button>
  </div>}
  {failure&&<div className="a-side-chat-notice"><span>{failure.text}</span>{failure.retry&&<button type="button" className="a-link" onClick={()=>{if(!adding)onAdd(failure.retry,'')}}>Try again</button>}</div>}
  {copyError&&<p className="a-caption" role="status">{copyError}</p>}
 </article>;
}

function mainStatus(session){
 const pending=list=>list?.some(row=>!row.status||row.status==='pending');
 if(pending(session?.approvals)||pending(session?.questions)||pending(session?.secretRequests))return 'Needs you';
 return sessionStatus(session).busy?'Working':'Done';
}

export function SideChatPanel({controller,state,act,session,available=true,onAddToDraft,onBackToMain,onEscape}){
 const sessionId=session.id,record=useSideChatRecord(controller,sessionId),side=sideView(record,state,sessionId,controller);
 const {row,read,capture,messages,streaming,answering}=side,{draft,transfer,sent,confirm,notice}=record;
 const focusSequence=useSyncExternalStore(controller.subscribe,controller.focusSequence,controller.focusSequence);
 const layout=usePanelLayout(state,act),focused=!!state.view?.canvasFocused;
 const root=useRef(null),list=useRef(null),input=useRef(null),follow=useRef(true),heard=useRef(null);
 const {mode:returnMode}=useComposerReturn(),hint=useId();

 const covered=useCoveredChat(root,layout.overlay,layout.narrow,focused),covering=covered||focused;

 const signature=row?[row.id,row.status,row.messages?.length,row.messages?.at(-1)?.id].join('|'):'';
 useEffect(()=>{if(available===true)void controller.read(sessionId)},[sessionId,signature,available]);
 // State frames normally carry the answer. Read only while they do not.
 const unstreamed=answering&&!row?.messages?.length&&!row?.streaming;
 useEffect(()=>{
  if(!unstreamed||available!==true)return;
  const timer=setInterval(()=>void controller.read(sessionId),1500);
  return()=>clearInterval(timer);
 },[sessionId,unstreamed,available]);

 const lastAnswer=messages.findLast(message=>message.role==='assistant');
 useEffect(()=>{
  if(!read)return;
  const before=heard.current;heard.current={sessionId,answering,answer:lastAnswer?.id};
  if(!before||before.sessionId!==sessionId)return;
  if(!before.answering&&answering){
   if(!transfer&&!record.asked)controller.announce('Answering on the side.');
   return;
  }
  const finished=before.answering&&!answering;
  if(!finished&&(answering||!lastAnswer||before.answer===lastAnswer.id))return;
  controller.answered(sessionId);
  controller.announce(side.status==='error'?'The side answer failed.'
   :['stopped','interrupted'].includes(side.status)||messageInterrupted(lastAnswer)?'The side answer stopped.':'The side answer finished.');
 },[sessionId,!!read,answering,lastAnswer?.id]);

 useLayoutEffect(()=>{const node=list.current;if(node&&follow.current)node.scrollTop=node.scrollHeight},[messages.length,streaming,transfer?.commandId,sent?.inputId]);
 useLayoutEffect(()=>{
  const node=input.current;if(!node?.style)return;
  node.style.height='auto';node.style.height=Math.min(node.scrollHeight+2,200)+'px';
 },[draft.text]);
 // Only an explicit open asks for focus; streaming and restored tabs never do.
 useLayoutEffect(()=>{
  const node=input.current;
  if(node&&controller.focusRequested(sessionId)&&node.getClientRects?.().length&&controller.consumeFocus(sessionId))node.focus({preventScroll:true});
 },[sessionId,focusSequence,!!confirm]);

 const focusInput=()=>requestAnimationFrame(()=>input.current?.focus?.({preventScroll:true}));
 const sending=!!transfer,canAsk=available===true&&!answering&&!sending&&!!draft.text.trim();
 const submit=event=>{
  event?.preventDefault();
  if(answering){controller.announce('Wait for this answer to finish. One question at a time.');return}
  if(available!==true)return;
  follow.current=true;
  void controller.ask({sessionId,text:draft.text,quote:draft.quote,source:'composer'});
 };
 const add=(args,problem)=>{
  if(problem){controller.fail(sessionId,args.messageId,problem);return}
  void onAddToDraft({sessionId,...args});
 };
 const lastQuestion=messages.findLastIndex(message=>message.role==='user');
 const time=copyTime(capture?.capturedAt),omitted=omissionNotice(capture),estimate=side.exists?null:estimateCopy(session);
 // The pending question yields to the host's copy, matched by its inputId.
 const question=transfer||sent,showPending=!!question&&!messages.some(message=>message.inputId===question.inputId);

 return <section ref={root} className="a-side-chat" data-part="side-chat" data-private="true" data-covering={covering||undefined} aria-label={`Side chat for ${session.title||'this chat'}`} onKeyDown={event=>{
  if(event.key!=='Escape'||event.defaultPrevented||event.nativeEvent?.isComposing)return;
  if(confirm){event.preventDefault();event.stopPropagation();controller.cancelDelete(sessionId);focusInput();return}
  // Escape closes a covering panel and never discards the side chat.
  if(covered&&!focused){event.preventDefault();onEscape?.()}
 }}>
  <header className="a-side-chat-head">
   {covering&&<button type="button" className="a-soft a-side-chat-back" onClick={()=>onBackToMain?.()}><ArrowLeft aria-hidden="true"/>Back to main chat <span className="a-side-chat-main-status">{mainStatus(session)}</span></button>}
   <ul className="a-side-chat-chips" aria-label="About this copy">
    {time&&<li>Copied from main chat at {time}</li>}
    {capturedInProgress(capture)&&<li>Work was in progress</li>}
    {side.exists&&modelText(side.model)&&<li>{modelText(side.model)}</li>}
    <li title={TOOL_LIMIT}>No tools</li>
   </ul>
   {omitted&&<p>{omitted}</p>}
   {side.mainEdited&&<p data-part="side-chat-edited">The main chat was edited after this copy.</p>}
   {side.exists&&mainMovedOn(session,capture)&&<p data-part="side-chat-moved">Main chat moved on. <button type="button" className="a-link" data-action="sideChat.discard" onClick={()=>controller.requestDelete(sessionId,'new')}>New side chat</button></p>}
  </header>
  {confirm&&<ConfirmDelete key={confirm.mode} controller={controller} sessionId={sessionId} confirm={confirm} side={side} onDone={focusInput}/>}
  <div ref={list} className="a-side-chat-messages" role="region" aria-label="Side chat messages" aria-live="off" tabIndex={0} onScroll={event=>{const node=event.currentTarget;follow.current=node.scrollHeight-node.scrollTop-node.clientHeight<40}}>
   {available===false&&<p>Side Chat is not available on this host.</p>}
   {!side.exists&&!question&&available!==false&&<div className="a-side-chat-empty">
    <p><strong>Answers stay here. The main chat keeps going.</strong></p>
    {estimate.tokens>0&&<p>{estimate.partial?'More than':'About'} {estimate.tokens.toLocaleString()} tokens of this chat will be copied with your first question.</p>}
    <p className="a-caption">{TOOL_LIMIT}</p>
   </div>}
   <ol>
    {messages.map((message,index)=><li key={message.id}><Answer message={message}
     completed={messageAddable(message)&&message.id!==side.streamingId&&!(answering&&index>lastQuestion)}
     adding={record.adding===message.id}
     failure={notice?.kind==='add-failed'&&notice.messageId===message.id?notice:null} onAdd={add}/></li>)}
    {showPending&&<li key="pending"><article className="a-side-chat-message" data-role="user" data-pending="true" aria-label="You">
     <p className="a-side-chat-author">You {transfer&&<span>{transfer.status==='sending'?'Sending\u2026':'Not confirmed'}</span>}</p>
     <div className="a-detail-text"><Markdown text={question.text} userContent/></div>
    </article></li>}
    {streaming&&<li key="streaming"><article className="a-side-chat-message" data-role="assistant" data-streaming="true" aria-label="Amplifier">
     <p className="a-side-chat-author">Amplifier</p>
     <div className="a-detail-text"><Markdown text={streaming}/></div>
    </article></li>}
   </ol>
   {answering&&!streaming&&<p className="a-caption">{side.preparing?'Preparing\u2026':'Answering\u2026'}</p>}
   {side.interrupted&&<p className="a-caption">The answer was interrupted. Nothing was sent again.</p>}
   {side.error&&!answering&&<p className="a-caption">{side.error}</p>}
   {record.readError&&<p className="a-caption">{record.readError} <button type="button" className="a-link" onClick={()=>controller.read(sessionId)}>Try again</button></p>}
  </div>
  <SideChatNotice controller={controller} sessionId={sessionId}/>
  <form className="a-side-chat-composer" onSubmit={submit}>
   {draft.quote&&<div className="a-side-chat-quote">
    <blockquote><strong>{draft.quote.speaker||'Selected passage'}</strong> {draft.quote.text}</blockquote>
    <button type="button" className="a-icon" aria-label="Remove selected passage" onClick={()=>{controller.setDraft(sessionId,{text:draft.text,quote:null});focusInput()}}><X aria-hidden="true"/></button>
   </div>}
   <textarea ref={input} rows={2} aria-label="Ask about this chat" aria-describedby={hint} placeholder="Ask about this chat" value={draft.text}
    onChange={event=>{controller.clearNotice(sessionId);controller.setDraft(sessionId,{text:event.target.value,quote:draft.quote})}}
    onKeyDown={event=>{
     if(event.key!=='Enter'||returnMode!=='desktop-send'||event.shiftKey||event.ctrlKey||event.altKey||event.metaKey||event.nativeEvent?.isComposing||event.keyCode===229)return;
     submit(event);
    }}/>
   <div className="a-side-chat-composer-actions">
    <small id={hint}>{answering?'One question at a time':draft.quote&&!draft.text.trim()?'Type a question about this passage':'Not sent to the main chat'}</small>
    {answering&&<button type="button" className="a-soft" aria-label="Stop side answer" data-action="sideChat.stop" disabled={record.stopping} onClick={()=>controller.stop(sessionId)}><Square aria-hidden="true"/>Stop</button>}
    <button type="submit" className="a-send" aria-label="Send to side chat" title="Send to side chat" data-action="sideChat.ask" disabled={!canAsk}><ArrowUp aria-hidden="true"/></button>
   </div>
  </form>
 </section>;
}
