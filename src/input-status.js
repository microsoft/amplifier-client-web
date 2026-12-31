// Presentation consumes exact host evidence, never ambient session activity.
const phases=new Set(['working','included','queued','waiting','done','failed','unknown']);
export function inputStatus(message){
 if(message.role!=='user'||message.observation||message.via==='peer'||message.inputOrigin==='peer')return null;
 if(message.nativeInputAmbiguous||message.inputId&&message.nativeInputId&&message.inputId!==message.nativeInputId)return null;
 // Saved transcript rows have no command authority. Only their exact native
 // binding and a matching host observation can supply a status.
 if(message.displayOnly&&(typeof message.nativeInputId!=='string'||!message.nativeInputId.trim()))return null;
 const inputId=message.inputId||message.nativeInputId;
 if(!inputId)return null;
 const status=message.inputStatus;
 // A pending decision bound to this input needs no lifecycle observation.
 const decision=status?.receipt==='needs_input'&&['approval','question'].includes(status.needsInput?.kind)&&
  typeof status.needsInput.id==='string'&&!!status.needsInput.id;
 if(status?.version===1&&status.inputId===inputId&&phases.has(status.phase)&&typeof status.basis==='string'&&status.basis.trim()&&(status.basis!=='no_evidence'||decision)){
  // A held live direction is a delivery outcome: no response ran for it, so
  // there is no failed turn to report or retry. MessageDelivery already says
  // "Not sent" with the host's reason.
  if(status.phase==='failed'&&status.basis==='steering_failed')return null;
  return {...status,inputId};
 }
 if(message.displayOnly)return null;
 // Delivery remains independent of execution. A positive receipt is not "read".
 if(message.delivery?.status==='accepted')return {inputId,phase:'received',basis:'delivery'};
 if(message.localDelivery||message.delivery&&message.delivery.status!=='accepted'||message.steering)return null;
 return {inputId,phase:'unknown',basis:'missing'};
}
export function statusLabel(status,connected=true){
 if(status.phase==='working'&&!connected)return 'Working last observed · connection lost';
 return {received:'Received',queued:'Queued',included:'Added to context',working:'Working',waiting:'Waiting',done:'Turn finished',failed:'Turn failed',unknown:'Status unknown'}[status.phase];
}
export function workingDuration(status,now=Date.now()/1000,connected=true){
 if(!Number.isFinite(status.startedAt)||status.startedAt<=0)return null;
 const end=status.endedAt??(status.phase==='working'&&connected?now:status.updatedAt);
 if(!Number.isFinite(end)||end<status.startedAt)return null;
 const seconds=Math.floor(end-status.startedAt);
 return `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
}

// The host derives one receipt per exact input. Entries saved before receipts
// existed have none, so nothing about their ending is inferred here.
const receipts=new Set(['working','background','done','needs_input','problem','interrupted','quiet','empty']);
const routine=new Set(['working','background','done','quiet']);

export function isHumanMessage(message){
 return message?.role==='user'&&!message.observation&&!message.agentId&&!message.peerEnvelope&&!message.scheduledRunId&&!message.taskInput&&
  !message.attribution?.caption&&!['peer','schedule'].includes(message.via)&&
  !['agent','peer','scheduler','approval','observation','system'].includes(message.inputOrigin)&&
  !['agent','system','unknown'].includes(message.inputActor?.kind);
}
export const latestHumanMessageId=messages=>messages?.findLast(isHumanMessage)?.id??null;

// At most one receipt per message. Routine receipts belong to the latest human
// message; unresolved exceptions stay where they happened until the host
// resolves them.
export function receiptStatus(message,{latest=false}={}){
 const status=inputStatus(message);
 if(!status)return null;
 const kind=receipts.has(status.receipt)?status.receipt:null;
 if(!kind)return status.phase==='failed'?{...status,kind:'problem'}:null;
 if(routine.has(kind)){
  // Delivery owns the slot until the message has reached the host.
  const undelivered=message.localDelivery||message.delivery&&message.delivery.status!=='accepted'||
   message.steering&&!['applied','next_turn'].includes(message.steering.disposition);
  if(!latest||undelivered||!isHumanMessage(message))return null;
 }
 return {...status,kind};
}

export function receiptLabel(status,connected=true,current=true){
 const live=connected&&current,lost=connected?'':' \u00b7 connection lost';
 if(status.kind==='working')return live?'Working':'Working last observed'+lost;
 if(status.kind==='background')return live?'Working in the background':'Background work last observed'+lost;
 if(status.kind==='needs_input')return status.needsInput?.count>1?`Needs you (${status.needsInput.count})`:'Needs you';
 if(status.kind==='problem')return status.phase==='failed'?statusLabel(status):'Hit a problem';
 if(status.kind==='quiet')return status.quietAck?.emoji?`Reacted with ${status.quietAck.emoji}`:'Finished quietly';
 return {done:'Finished',interrupted:'Stopped before finishing',empty:'Finished without a reply'}[status.kind];
}

// Only an empty or single-emoji reply is redundant. A quiet flag never hides
// written words, files, or a partial response.
const emojiOnly=/^(?:\p{Extended_Pictographic}[\p{Emoji_Modifier}\uFE0F\u200D]*)?$/u;
// The host marks each such reply with the human message it acknowledged; an
// input status names that same human message, never the reply. The bubble goes
// only when that message is here to show the reaction in its place.
export function quietReplyIds(messages=[]){
 const reacted=new Map(messages.filter(isHumanMessage).map(message=>[message.id,message.assistantReactions]));
 return new Set(messages.filter(message=>message.role==='assistant'&&message.quietAck&&
  reacted.get(message.quietAck.targetMessageId)?.includes(message.quietAck.emoji)&&
  !message.partial&&!message.streaming&&!message.attachments?.length&&emojiOnly.test((message.text||'').trim())).map(message=>message.id));
}
// Messages that still have their own text. Rendered rows keep every reply, so
// linked media, files and work stay where they were.
export function withoutQuietReplies(messages){
 const hidden=quietReplyIds(messages);
 return hidden.size?messages.filter(message=>!hidden.has(message.id)):messages;
}

function announcementText(status){
 if(status.kind==='needs_input')return 'Needs you';
 if(status.kind==='problem')return status.phase==='failed'?'Turn failed':'Amplifier hit a problem';
 if(status.kind==='quiet')return status.quietAck?.emoji?`Amplifier reacted with ${status.quietAck.emoji}. No written reply.`:'Amplifier finished without a written reply.';
 return null;
}
// Speak changes seen while a chat is open, never what loading it revealed. A
// null `previous` is the silent baseline. Afterwards only a message already seen
// with host evidence, or one appended below the known ones, can be announced.
// One generation covers several inputs, so an event is spoken once per chat.
export function observeReceipts(previous,messages){
 const seen=new Map(previous||[]),spoken=new Set(),fresh=new Map();
 for(const entry of seen.values())for(const key of entry.said)spoken.add(key);
 const identity=message=>message.inputId||message.nativeInputId||message.commandId||message.id;
 const lastKnown=previous?messages.findLastIndex(message=>message.role==='user'&&previous.has(identity(message))):-1;
 messages.forEach((message,index)=>{
  if(message.role!=='user')return;
  const id=identity(message),old=previous?.get(id);
  const appended=old?old.appended:!!previous&&(previous.size===0||lastKnown>=0&&index>lastKnown);
  const status=receiptStatus(message,{latest:true}),said=new Set(old?.said);
  const text=status&&announcementText(status);
  if(text){
   const key=status.kind+':'+(status.kind==='needs_input'?status.needsInput?.id||id:status.quietAck?.messageId||status.generationId||id);
   if(!spoken.has(key)&&(old?.observed||appended))fresh.set(key,text);
   said.add(key);
  }
  seen.set(id,{appended,observed:old?.observed||!!message.inputStatus,said});
 });
 return {seen,announcements:[...fresh.values()]};
}
