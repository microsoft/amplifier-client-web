import {messageTime} from './message-time';
import {MessageInteractions,QuoteCard,QuotedDocument,AssistantReactions} from './message-interactions';
import {MessageDelivery} from './message-delivery';
import {InputStatus} from './input-status.jsx';
import {inputStatus,quietReplyIds} from './input-status.js';
import {deliveryRecovery} from './pending-delivery-checks';
import React,{useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {MessageText} from './message-text';
import {Copy,Check,Pencil,GitBranch,ArrowUp,AlertCircle,RotateCcw,LoaderCircle} from 'lucide-react';
import {AttachmentStrip} from './chat-controls';
import {usePendingMessageEdit} from './pending-message-edits';
import {InlineMedia} from './inline-media';
import {ChatReferences} from './chat-reference';
import {PeerMessage,isPeerMessage} from './peer-message';
import {VoiceWorkMessage} from './voice-work-message.jsx';
import {isVoiceWorkMessage} from './voice-work-message.js';
import {Markdown} from './markdown';
import {externalAgentLabel,externalMessageAttribution,externalParticipants,hasNativeParticipant,isMixedConversation,isSharedExternalConversation,nativeParticipant,nativeParticipantStatus} from './external-participants';
import {createTouchSubmitController} from './mobile-viewport.js';

export function newestMessageIds(messages){
 const latest=new Map();
 for(const message of messages)if(!message.observation&&['user','assistant'].includes(message.role))latest.set(isVoiceWorkMessage(message)?'work':message.role,message.id);
 return new Set(latest.values());
}

export function messageChannelLabel(message,{voiceWork=false,outbox=false,attribution=null}={}){
 const via=typeof message?.via==='string'?message.via.trim():'';
 if(!via||voiceWork||outbox)return null;
 if(via.toLowerCase()==='chat')return null;
 if(via==='peer'&&attribution)return null;
 return via==='observation'?'Background follow-up':`via ${via}`;
}

export function outboxMessagePresentation(message){
 if(message?.role!=='assistant'||message.via!=='owner_outbox')return null;
 const labels={briefing:'Briefing',decision:'Decision',interrupt:'Notice',fyi:'Notice'};
 return {label:labels[message.outboxKind]||'Notice',title:typeof message.title==='string'?message.title.trim():'',untrusted:message.untrusted===true};
}

export function completedTurnEnds(session){
 const messages=session?.messages||[],ends=new Map();
 const numbered=session?.messageWindow?.mode!=='cursor'||Number.isInteger(session?.sharedHistoryUserTurnOffset);
 let turn=Number(session?.sharedHistoryUserTurnOffset)||0;
 const quiet=quietReplyIds(messages);
 for(let i=0;i<messages.length;i++){
  if(messages[i].role!=='user')continue;
  turn++;
  let end=i+1;while(end<messages.length&&messages[end].role!=='user')end++;
  // A quiet acknowledgment has no reply to hold Fork, so the message does.
  const reply=messages.slice(i+1,end).findLast(m=>m.role==='assistant'),status=inputStatus(messages[i]);
  const silent=reply?quiet.has(reply.id):status?.receipt==='quiet';
  // One acknowledgment can cover earlier steering inputs; only its target forks.
  const target=silent&&(status?.quietAck?.messageId||reply?.quietAck?.targetMessageId);
  if(target&&target!==messages[i].id)continue;
  const last=silent?messages[i]:reply;if(!last)continue;
  const record=session.execution?.turns?.find(t=>t.inputId===messages[i].inputId&&messages[i].inputId);
  const finished=record?['completed','complete','done'].includes(record.phase||record.status):end<messages.length||!['working','running','starting','stopping','error'].includes(session.status);
  if(finished&&messages[i].id&&!messages[i].displayOnly&&!last.displayOnly)ends.set(last.id,{messageId:messages[i].id,turn:numbered?turn:null});
 }
 return ends;
}

export function StreamingMessage({session,state,embedded=false}){
 if(isSharedExternalConversation(session)){
  const nativeCard=(()=>{
   if(!isMixedConversation(session))return null;
   const status=nativeParticipantStatus(session);
   const label=nativeParticipant(session)?.label||'Amplifier';
   const activity={connecting:'Connecting…',starting:'Starting…',working:'Working…',running:'Working…',stopping:'Stopping…',pausing:'Pausing…',resuming:'Resuming…'}[status];
   const problem=status==='error'?(session.error||'Needs attention.'):null;
   if(!session?.streaming&&!activity&&!problem)return null;
   return <article key="local" className="a-message a-assistant" data-agent-id="local" aria-label={`${label} activity`}>
    <p className="a-message-attribution">{label}</p>
    {session?.streaming&&<div className="a-message-body"><Markdown text={session.streaming} inlineMermaid/></div>}
    {activity&&<p className="a-caption" role="status">{activity}</p>}
    {problem&&<p className="a-caption" role="alert">{problem}</p>}
   </article>;
  })();
  return <>{nativeCard}{externalParticipants(session).map(agent=>{
   const stream=session.externalStreams?.[agent.id];
   const activity={connecting:'Connecting…',listening:'Considering…',starting:'Starting…',working:'Working…',running:'Working…',stopping:'Stopping…'}[agent.status];
   const problem=agent.status==='unknown'?(agent.error||'Delivery could not be confirmed. Nothing was resent.'):agent.status==='error'?(agent.error||'Needs attention.'):null;
   if(!stream?.text&&!activity&&!problem)return null;
   return <article key={agent.id} className="a-message a-assistant" data-agent-id={agent.id} aria-label={`${externalAgentLabel(session,agent.id)} activity`}>
    <p className="a-message-attribution">{externalAgentLabel(session,agent.id)}</p>
    {stream?.text&&<div className="a-message-body"><Markdown text={stream.text} inlineMermaid/></div>}
    {activity&&<p className="a-caption" role="status">{activity}</p>}
    {problem&&<p className="a-caption" role="alert">{problem}</p>}
   </article>;
  })}</>;
 }
 if(!session?.streaming)return null;
 const message={id:session.streamingId||'streaming',role:'assistant',source:session.externalAgent?'external':'amplifier',inputId:session.streamingInputId,streaming:true};
 const body=<div className="a-message-body"><Markdown text={session.streaming} inlineMermaid/></div>;
 return isVoiceWorkMessage(message)?<VoiceWorkMessage key={session.id+':'+message.id} message={message} session={session} state={state} embedded={embedded}>{body}</VoiceWorkMessage>:
  <article className="a-message a-assistant" data-stream-id={message.id}>{session.externalAgent&&<p className="a-message-attribution">{externalAgentLabel(session,session.externalAgent.activeAgentId||session.externalAgent.id)}</p>}{body}</article>;
}

export function MessageEntry({message:m,session,state,connected=true,statusCurrent=true,act,stamp,working,forkTurn,pausedChat,retry,discard,dispatch=act,captureRetryFocus,expandedObservation=false,newest=false,omitMedia=false,workEmbedded=false,latestHuman=false,onShowDecision,quietReply=false}){
 const [loadingEdit,setSaving]=useState(false),[localCopied,setLocalCopied]=useState(false),[copying,setCopying]=useState(false),[detailError,setDetailError]=useState(''),edit=state.view?.messageEdit,editing=edit?.sessionId===session.id&&edit?.messageId===m.id;
 const pendingEdit=usePendingMessageEdit(JSON.stringify([state.client?.hostInstanceId,state.client?.id,session.id,m.inputId||m.commandId||m.id]),setDetailError),saving=loadingEdit||pendingEdit.pending&&!pendingEdit.unconfirmed;
 const [text,setText]=useState(editing?edit.text:''),pendingText=useRef(null),submitting=useRef(false),copyGeneration=useRef(0);
 const [retryConfirmation,setRetryConfirmation]=useState(null);
 useEffect(()=>{setLocalCopied(false);setCopying(false);return()=>{copyGeneration.current++}},[session.id,m.id]);
 useEffect(()=>{if(!editing){pendingText.current=null;return}if(pendingText.current===null||edit.text===pendingText.current){setText(edit.text||'');pendingText.current=null}},[editing,edit?.text]);
 const date=m.timestampKnown!==false&&Number.isFinite(m.createdAt)?messageTime(m.createdAt):null;
 const outbox=outboxMessagePresentation(m);
 const copy=state.view?.messageCopy,copied=copy?.sessionId===session.id&&copy?.messageId===m.id?copy:null;
 const blocked=working||session.configurationBusy||session.workspaceAvailable===false||!!session.historyReadOnlyReason;
 const patch=value=>act('view.update',{patch:{messageEdit:value}});
 const localDelivery=m.localDelivery,delivery=localDelivery||(m.delivery?.status&&m.delivery.status!=='accepted'?m.delivery:null);
 const quoted=m.replyTo?.version===2;
 const editLocked=saving||pendingEdit.pending||blocked||quoted||!!delivery&&delivery.status!=='failed';
 const external=m.role==='user'&&!!(m.attribution?.caption||['agent','peer','scheduler'].includes(m.inputOrigin)||m.via==='peer'||m.via==='schedule'||isPeerMessage(m));
 const editIdentity=m.role==='user'?JSON.stringify([state.client?.hostInstanceId,state.client?.id,state.client?.historyScope,state.selectedSessionId,session.id,m.id,m.inputId||m.commandId,m.text]):null;
 const failed=inputStatus(m);
 // This is an explicitly confirmed restart through the existing edit owner,
 // not continuation of the failed attempt. Keep the shortcut on the latest
 // failed input and bind confirmation to its content, not unrelated updates.
 const retryable=statusCurrent&&connected&&state.selectedSessionId===session.id&&
  !!m.id&&!!m.inputId&&failed?.phase==='failed'&&(!failed.receipt||failed.receipt==='problem')&&!m.displayOnly&&!external&&!session.externalAgent&&!quoted&&!delivery&&
  session.messages?.at(-1)?.id===m.id;
 const retrySource=retryable?JSON.stringify([editIdentity,blocked,quoted,delivery?.status,external,session.externalAgent,m.displayOnly,m.role,edit,statusCurrent,connected,failed?.generationId,failed?.phase,session.messages?.at(-1)?.id,
  m.attachments,m.replyTo,session.workspace,session.location?.kind,session.runtimeSessionId||session.nativeIdentity||session.id]):null;
 const retryWitness=useRef(null);retryWitness.current=retrySource;
 const mounted=useRef(true),messageBody=useRef(null);
 const editButton=useRef(null),cancelFocus=useRef(null);
 const editorRef=useCallback(node=>{
  const request=cancelFocus.current;
  if(!node&&request){
   // The form ref detaches before React removes the focused control.
   if(request.trigger.ownerDocument.activeElement===request.trigger)request.detached=true;
   else cancelFocus.current=null;
  }
 },[]);
 useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 useLayoutEffect(()=>{
  const request=cancelFocus.current;
  if(!request)return;
  if(request.identity!==editIdentity){cancelFocus.current=null;return}
  if(editing)return;
  cancelFocus.current=null;
  const doc=request.trigger.ownerDocument;
  if(edit||!request.detached||!doc.hasFocus()||doc.activeElement!==doc.body)return;
  const visible=node=>node?.isConnected&&node.checkVisibility({visibilityProperty:true})&&!node.closest('[inert],[hidden]');
  const button=editButton.current;
  if(visible(button)&&!button.disabled){button.focus();return}
  // The message may have become non-editable while the close was committing.
  // Keep focus in this row without adding a permanent tab stop.
  const body=messageBody.current;
  if(!visible(body))return;
  body.tabIndex=-1;
  body.focus();
  if(doc.activeElement===body)body.addEventListener('blur',()=>body.removeAttribute('tabindex'),{once:true});
  else body.removeAttribute('tabindex');
 },[editIdentity,edit,editing]);
 useEffect(()=>{
  if(typeof document==='undefined')return;
  const cancel=event=>{
   if(cancelFocus.current&&(event.type==='pointerdown'||event.target!==cancelFocus.current.trigger))cancelFocus.current=null;
  };
  document.addEventListener('focusin',cancel,true);document.addEventListener('pointerdown',cancel,true);
  return()=>{document.removeEventListener('focusin',cancel,true);document.removeEventListener('pointerdown',cancel,true)};
 },[]);
 const beginEdit=()=>{
  if(editLocked||submitting.current||pendingEdit.isPending())return;
  const original=m.text;
  setText(original||'');patch({sessionId:session.id,messageId:m.id,text:original,fork:false});
 };
 const cancelEdit=(trigger,keyboard)=>{
  if(editLocked||submitting.current||pendingEdit.isPending())return;
  cancelFocus.current=keyboard&&trigger.ownerDocument.activeElement===trigger?{identity:editIdentity,trigger}:null;
  patch(null);
 };
 const attribution=m.attribution?.caption||(m.inputOrigin==='agent'?'Sent by Amplifier':m.inputOrigin==='scheduler'?'Scheduled message':null);
 const participantAttribution=externalMessageAttribution(m,session);
 const label=m.role==='user'?(attribution||(external||m.nativeInputId?'Message':'Your message')):session.externalAgent?`${participantAttribution} message`:'Amplifier message';
 const submit=async e=>{
  e?.preventDefault();if(submitting.current||pendingEdit.isPending()||editLocked||!text.trim())return;
  submitting.current=true;setSaving(true);
  try{setDetailError('');await pendingEdit.run(id=>localDelivery?retry(m,text):dispatch('message.edit',{sessionId:session.id,messageId:m.id,text,mode:edit?.fork?'fork':'current'},{id}),localDelivery?null:{host:state.client?.hostInstanceId,client:state.client?.id,historyScope:state.client?.historyScope||state.client?.hostInstanceId,sessionId:session.id,workspace:session.workspace||null,locationKind:session.location?.kind||'workspace',nativeIdentity:session.runtimeSessionId||session.nativeIdentity||session.id,messageId:m.id,mode:edit?.fork?'fork':'current',revision:state.revision})}
  catch(error){setDetailError(error.message)}
  finally{submitting.current=false;setSaving(false)}
 };
 const editTouchState=useRef({canSubmit:false,submit:()=>{}});
 editTouchState.current={canSubmit:!editLocked&&!submitting.current&&!pendingEdit.isPending()&&!!text.trim(),submit:()=>submit()};
 const editTouchSubmit=useRef(null);
 if(!editTouchSubmit.current)editTouchSubmit.current=createTouchSubmitController({canSubmit:()=>editTouchState.current.canSubmit,onSubmit:()=>editTouchState.current.submit()});
 useEffect(()=>()=>editTouchSubmit.current?.dispose(),[]);
 const retryFailed=async event=>{
  if(!retryable||retryConfirmation!==retrySource||retryWitness.current!==retrySource||editLocked||submitting.current||pendingEdit.isPending())return;
  const revision=state.revision,restoreFocus=captureRetryFocus?.(event.currentTarget);
  submitting.current=true;setSaving(true);setDetailError('');
  try{
   const result=await pendingEdit.run(id=>dispatch('message.edit',{sessionId:session.id,messageId:m.id,text:m.text,mode:'current'},
    {id}),{host:state.client?.hostInstanceId,client:state.client?.id,
    historyScope:state.client?.historyScope||state.client?.hostInstanceId,sessionId:session.id,workspace:session.workspace||null,
    locationKind:session.location?.kind||'workspace',nativeIdentity:session.runtimeSessionId||session.nativeIdentity||session.id,
    messageId:m.id,mode:'current',revision});
   if(result?.accepted!==true)throw Error(result?.error||'The retry could not be started. Your message is kept.');
   restoreFocus?.();
  }catch(error){if(mounted.current)setDetailError(error.message)}
  finally{submitting.current=false;if(mounted.current)setSaving(false)}
 };
 if(m.observation)return null;
 if(isPeerMessage(m))return <PeerMessage message={m} session={session} state={state} act={act} dispatch={dispatch} date={date} label={label} attribution={attribution} newest={newest}/>;
 // Cards and media bound to this exact message ID.
 const linked=<>
  {m.role==='assistant'&&hasNativeParticipant(session)&&m.source!=='external'&&!m.displayOnly&&!m.ephemeral&&!localDelivery&&!editing&&!!m.id&&<ChatReferences key={`${session.id}:${m.id}`} sessionId={session.id} messageId={m.id} revision={session.chatReferenceRevision||''} available={session.linkedChatReferencesAvailable} configurationBusy={!!session.configurationBusy} dispatch={dispatch}/>}
  {m.role==='assistant'&&hasNativeParticipant(session)&&m.source!=='external'&&!m.displayOnly&&!editing&&!omitMedia&&<InlineMedia sessionId={session.id} messageId={m.id} mediaRevision={session.mediaRevision||0} linkedMediaAvailable={session.linkedMediaAvailable} configurationBusy={!!session.configurationBusy} dispatch={dispatch}/>}
 </>;
 // A quiet acknowledgment is its reaction, so only the text bubble goes.
 if(quietReply)return <div className="a-message a-assistant a-quiet-reply" data-message-id={m.id} data-input-id={m.inputId||m.commandId}>{linked}</div>;
 const voiceWork=isVoiceWorkMessage(m);
 const channel=messageChannelLabel(m,{voiceWork,outbox,attribution});
 const content=<>
  <div className="a-message-body" ref={messageBody}>
  {outbox&&<div className="a-outbox-message-header"><span className="a-outbox-kind" data-outbox-kind={m.outboxKind||'notice'}>{outbox.label}</span>{outbox.title&&<strong className="a-outbox-title">{outbox.title}</strong>}{outbox.untrusted&&<span className="a-outbox-untrusted">Untrusted external content</span>}</div>}
  {m.replyTo?.version!==2&&<QuoteCard quote={m.replyTo} sessionId={session.id} dispatch={dispatch}/>}<AttachmentStrip transcript items={m.attachments} act={act} sessionId={session.id}/>{detailError&&<p role="alert">{detailError}</p>}
  {editing?<form ref={editorRef} className="a-message-editor" aria-busy={saving||undefined} onSubmit={submit}>
   <textarea data-private="true" data-view-label="Edit message" autoFocus aria-label="Edit your message" value={text} readOnly={editLocked} aria-busy={saving||undefined} data-action="view.update" onChange={e=>{if(editLocked||submitting.current||pendingEdit.isPending())return;setText(e.target.value);pendingText.current=e.target.value;patch({...edit,text:e.target.value})}} onKeyDown={e=>{if(e.key==='Escape'||e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();if(e.key==='Escape')cancelEdit(e.currentTarget,true);else if(!editLocked&&!submitting.current&&!pendingEdit.isPending())e.currentTarget.form.requestSubmit()}}}/>
   <p className="a-caption">{localDelivery?'Update this unsent message and try again.':edit?.fork?'Create and open a separate edited chat. This original chat and its pin stay unchanged.':'Continue in this chat, keeping its name, workspace and pin. Later messages leave the active conversation; saved event history and earlier tool effects remain.'}</p>
   {!localDelivery&&<label className="a-inline-checkbox"><input type="checkbox" checked={!!edit?.fork} disabled={editLocked} aria-busy={saving||undefined} data-action="view.update" onChange={e=>{if(editLocked||submitting.current||pendingEdit.isPending())return;patch({...edit,text,fork:e.target.checked})}}/>Create a separate chat (fork)</label>}
   <div className="a-message-edit-actions"><button className="a-soft" type="button" disabled={editLocked} data-action="view.update" onClick={e=>cancelEdit(e.currentTarget,e.detail===0)}>Cancel</button><button className="a-primary" type="submit" disabled={editLocked||!text.trim()} data-action="message.edit" data-operation-pending={saving||undefined} aria-busy={saving||undefined} onPointerDown={editTouchSubmit.current.onPointerDown} onMouseDown={editTouchSubmit.current.onMouseDown} onClick={event=>{editTouchSubmit.current.onClick(event);}}><ArrowUp/>{pendingEdit.unconfirmed?'Delivery unconfirmed':saving?'Starting…':!localDelivery&&edit?.fork?'Create edited chat':'Save & regenerate'}</button></div>
  </form>:m.replyTo?.version===2?<QuotedDocument document={m.replyTo} sessionId={session.id} dispatch={dispatch}/>:<MessageText text={m.text|| (working?'…':'')} role={m.role} sessionId={session.id} messageId={m.id} workspace={session.workspace} act={act} displayOnly={m.displayOnly}/>}
  {linked}
  </div>
  <AssistantReactions message={m}/>
  {participantAttribution&&<p className="a-message-attribution">{participantAttribution}</p>}
  {attribution&&<p className="a-message-attribution">{attribution}</p>}
  {/* Execution failures stay actionable; MessageDelivery alone owns pending delivery. */}
  {!editing&&<InputStatus message={m} latest={latestHuman} connected={connected} current={statusCurrent} onShowDecision={onShowDecision} act={act} sessionId={session.id} state={state}
   onRetry={retryable?()=>{if(!editLocked&&!submitting.current&&!pendingEdit.isPending())setRetryConfirmation(retrySource)}:undefined}
   retryDisabled={editLocked} retrying={saving} retryConfirmation={retryable&&retryConfirmation===retrySource}
   onConfirmRetry={retryFailed} onCancelRetry={()=>setRetryConfirmation(null)}/>}
  {!editing&&<div className="a-message-actions" data-delivery-problem={!!delivery||undefined}>
   <button type="button" className="a-icon" title="Copy as Markdown" aria-label="Copy message as Markdown" data-action="message.copy" disabled={copying} data-operation-pending={copying||undefined} aria-busy={copying||undefined} onClick={async()=>{if(!session.externalAgent&&!localDelivery&&!m.displayOnly){await act('message.copy',{sessionId:session.id,messageId:m.id});return}const ticket=++copyGeneration.current;setCopying(true);setLocalCopied(false);setDetailError('');try{await navigator.clipboard.writeText(m.text||'');if(ticket===copyGeneration.current)setLocalCopied(true)}catch(error){if(ticket===copyGeneration.current)setDetailError(error.message)}finally{if(ticket===copyGeneration.current)setCopying(false)}}}>{copied?.status==='ready'||localCopied?<Check/>:<Copy/>}</button>
   {!session.externalAgent&&!localDelivery&&!m.displayOnly&&['user','assistant'].includes(m.role)&&<MessageInteractions message={m} sessionId={session.id} dispatch={dispatch}/>}
   {m.role==='user'&&!external&&!session.externalAgent&&!m.displayOnly&&<button ref={editButton} type="button" className="a-icon" title={quoted?'Quoted messages retain exact references. Send a correction instead.':session.historyReadOnlyReason|| (session.workspaceAvailable===false?'Workspace folder unavailable':blocked?'Wait for the current work to finish':'Edit message')} aria-label="Edit message" disabled={editLocked} data-operation-pending={saving||undefined} aria-busy={saving||undefined} data-action="view.update" onClick={beginEdit}><Pencil/></button>}
   {forkTurn&&!session.externalAgent&&!m.displayOnly&&<ForkTurn session={session} turn={forkTurn} act={act} working={working}/>}
   <MessageDelivery message={m} session={session} delivery={delivery} localDelivery={localDelivery} pausedChat={pausedChat} dispatch={dispatch} retry={retry} discard={discard} recovery={deliveryRecovery(state,session)} focusFallback={m.role==='user'&&state.selectedSessionId===session.id?messageBody:undefined}/>

   {(copied?.status==='ready'||localCopied)&&<span role="status" className="a-copy-result success">Copied Markdown</span>}
   {copied?.status==='error'&&<span role="alert" className="a-copy-result error"><AlertCircle/>{copied.message||'Could not copy'}</span>}
   {channel&&<span className="a-message-channel">{channel}</span>}
   {!voiceWork&&date&&<time className="a-message-date" aria-label={date.full} dateTime={date.iso}>{date.text}</time>}
  </div>}
 </>;
 return voiceWork?<VoiceWorkMessage key={session.id+':'+m.id} message={m} session={session} state={state} date={date} newest={newest} embedded={workEmbedded}>{content}</VoiceWorkMessage>:
  <article className={`a-message a-${external?'external-message':m.role==='user'?'user':'assistant'}`} data-message-id={m.id} data-input-id={m.inputId||m.commandId} data-newest={newest||undefined} aria-label={label}>{content}</article>;
}
export function ForkTurn({session,turn,act,working}){
 return <button type="button" className="a-icon" title={session.historyReadOnlyReason|| (session.workspaceAvailable===false?'Workspace folder unavailable':working?'Wait for the current work to finish':'Fork a new chat from here')} aria-label={turn.turn===null?'Fork conversation after this turn':`Fork conversation after turn ${turn.turn}`} disabled={working||session.configurationBusy||session.workspaceAvailable===false||!!session.historyReadOnlyReason} data-action="session.fork" onClick={()=>act('session.fork',{id:session.id,afterMessageId:turn.messageId})}><GitBranch/></button>;
}
