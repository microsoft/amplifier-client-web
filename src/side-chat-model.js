// Pure Side Chat rules. The host owns capture, policy and storage; this module
// only reads what the host publishes and decides what this browser shows.
import {isTopLevelChat} from './chat-navigation.js';

export const SIDE_CHAT_KIND='side-chat';
export const TEXT_LIMIT=12000;
export const TOOL_LIMIT='Side Chat knows only the copied conversation. It cannot open files, run commands or see tool output that never appeared in a message.';
export const TEXT_ONLY='Side chat supports text only. Your quotes and attachments stay here.';

// The action catalog is the only feature signal. Older hosts omit the action.
export const sideChatSupported=rows=>!!rows?.some(row=>(row?.name??row?.action)==='sideChat.ask');

// External-agent, worker, internal and side sessions have no side chat.
export const sideChatEligible=session=>!!session?.id&&!session.externalAgent&&!session.sideChat
 &&session.sessionPurpose!=='side-chat'&&isTopLevelChat(session);

export const findSideSession=(sessions,mainId,discarded)=>mainId
 ?(sessions||[]).find(row=>row?.sideChat?.sourceSessionId===mainId&&!discarded?.has(row.id))||null
 :null;

export const deliveryStatus=message=>typeof message?.delivery==='string'?message.delivery:message?.delivery?.status||'';
export const DELIVERY_LABELS={sending:'Sending\u2026',failed:'Not delivered',unknown:'Delivery not confirmed'};

// The host's own rule for a side answer in progress, applied to its live row.
const BUSY=new Set(['starting','working','running','stopping']);
export function sideBusy(row){
 const last=row?.messages?.at(-1);
 return BUSY.has(row?.status)||last?.role==='user'&&deliveryStatus(last)==='sending';
}

// The sideChat.read result. `missing` is this client's record of side_chat_missing.
export function normalizeRead(result){
 const value=result||{};
 return {
  missing:value.missing===true,
  status:typeof value.status==='string'?value.status:'idle',
  answering:value.answering===true,
  preparing:value.preparing===true,
  capture:value.capture||null,
  mainEdited:value.mainEdited===true,
  model:value.model||null,
  usage:value.usage||null,
  messages:Array.isArray(value.messages)?value.messages:[],
  total:Number.isInteger(value.total)?value.total:null,
  streaming:typeof value.streaming==='string'?value.streaming:'',
  error:typeof value.error==='string'?value.error:'',
 };
}

const visibleMessage=message=>!!message?.id&&['user','assistant'].includes(message.role)
 &&!message.hidden&&!message.observation&&!message.ephemeral&&!message.thinking;

// The read page supplies saved messages; live state frames replace or extend it.
export function sideMessages(read,row){
 const rows=new Map();
 for(const message of read?.messages||[])if(message?.id)rows.set(message.id,message);
 for(const message of row?.messages||[])if(message?.id){
  // A live message's completion follows the live row, not a read taken while
  // answering. A partial answer stays partial.
  const {complete,...saved}=rows.get(message.id)||{};
  rows.set(message.id,{...saved,...(complete===false&&!read?.answering?{complete}:{}),...message,
   ...(saved.partial===true?{partial:true}:{})});
 }
 return [...rows.values()].filter(visibleMessage);
}

// The host saves a stopped partial answer with these facts.
export const messageInterrupted=message=>message?.partial===true||message?.source==='interrupted-stream';

// The host refuses to add an interrupted or unfinished answer.
export const messageAddable=message=>message?.complete!==false&&!messageInterrupted(message);

export const capturedInProgress=capture=>!!capture?.inProgressMessageIds?.length;

export function omissionNotice(capture){
 const {included,total}=capture||{};
 if(!Number.isInteger(included)||!Number.isInteger(total)||included>=total)return '';
 return included>1
  ?`Includes the first message and the latest ${included-1} of ${total}.`
  :`Includes only ${included} of ${total} messages.`;
}

// Compare with the live tail of the main chat. An unknown boundary is not a claim.
export function mainMovedOn(session,capture){
 if(!capture)return false;
 const messages=(session?.messages||[]).filter(message=>visibleMessage(message)&&!message.displayOnly);
 if(!messages.length)return false;
 const boundary=new Set([capture.throughMessageId,...(capture.inProgressMessageIds||[])].filter(Boolean));
 let last=-1;
 messages.forEach((message,index)=>{if(boundary.has(message.id))last=index});
 if(last>=0)return last<messages.length-1;
 return Number.isFinite(capture.capturedAt)&&messages.some(message=>message.createdAt>capture.capturedAt);
}

// Same generic estimate as the host: three characters per token.
export function estimateCopy(session){
 let characters=0;
 for(const message of session?.messages||[])if(visibleMessage(message))characters+=String(message.text||'').length;
 return {tokens:Math.ceil(characters/3),
  partial:Number(session?.sharedHistoryOffset)>0||Number(session?.messageWindow?.offset)>0};
}

// Host usage is {calls, metrics}; each metric value is null until observed.
export function usageText(usage){
 const metrics=usage?.metrics||{},parts=[];
 const total=metrics.grossTotalTokens?.value??metrics.totalTokens?.value;
 const cost=metrics.costUsd?.value;
 if(Number.isFinite(total))parts.push(`${total.toLocaleString()} tokens`);
 if(Number.isFinite(cost))parts.push(`$${cost.toLocaleString(undefined,{maximumFractionDigits:4})}`);
 return parts.join(' \u00b7 ');
}

export const copyTime=capturedAt=>Number.isFinite(capturedAt)
 ?new Date(capturedAt*1000).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}):'';

export const modelText=model=>model?.model?model.model+(model.effort?` \u00b7 ${model.effort} effort`:''):'';

// Host refusals already say what happened and what to do next.
export const errorText=error=>error?.message||'Side Chat could not complete that request.';

// Only a positive refusal proves that nothing was accepted. Everything else is unknown.
export const definiteRefusal=error=>error?.beforePost===true||error?.accepted===false
 ||error?.status>=400&&error.status<500&&error.status!==408&&!error.unconfirmed;

export const passageText=(source,spans)=>{
 const characters=[...String(source||'')];
 return spans.map(span=>characters.slice(span.start,span.end).join('')).join('');
};

const quoteMarkdown=text=>String(text).split('\n').map(line=>'> '+line).join('\n');

// A second passage never replaces the first: same-message spans merge into the
// one host-validated quote, anything else is appended to the question as text.
export function addPassage(draft,passage){
 const current=draft?.quote,text=draft?.text||'';
 if(!current)return {text,quote:passage};
 if(current.messageId===passage.messageId&&current.sourceDigest===passage.sourceDigest&&passage.source){
  const spans=[];
  for(const span of [...current.spans,...passage.spans].sort((a,b)=>a.start-b.start||a.end-b.end)){
   const prior=spans.at(-1);
   if(prior&&span.start<=prior.end)prior.end=Math.max(prior.end,span.end);else spans.push({...span});
  }
  const merged=passageText(passage.source,spans);
  if([...merged].length<=TEXT_LIMIT)return {text,quote:{...current,spans,text:merged,source:passage.source}};
 }
 return {text:(text?text.replace(/\n*$/,'')+'\n\n':'')+quoteMarkdown(passage.text)+'\n\n',quote:current};
}

// The wire shape of a quote: the host validates spans against the exact source.
export const wireQuote=quote=>quote?{messageId:quote.messageId,sourceDigest:quote.sourceDigest,spans:quote.spans}:undefined;

const hex=bytes=>[...bytes].map(value=>value.toString(16).padStart(2,'0')).join('');
export async function sourceDigest(source){
 return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(source))));
}

// The host names a question's message uuid5(URL namespace, 'side-chat:'+commandId).
// Knowing it before the reply keeps the pending question from showing twice.
const URL_NAMESPACE=[0x6b,0xa7,0xb8,0x11,0x9d,0xad,0x11,0xd1,0x80,0xb4,0x00,0xc0,0x4f,0xd4,0x30,0xc8];
export async function sideInputId(commandId){
 const name=new Uint8Array([...URL_NAMESPACE,...new TextEncoder().encode('side-chat:'+commandId)]);
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-1',name)).slice(0,16);
 bytes[6]=bytes[6]&0x0f|0x50;bytes[8]=bytes[8]&0x3f|0x80;
 const id=hex(bytes);
 return [id.slice(0,8),id.slice(8,12),id.slice(12,16),id.slice(16,20),id.slice(20)].join('-');
}
