// Pure Side Chat rules. The host owns capture, policy and storage; this module
// only reads what the host publishes and decides what this browser shows.
import {isTopLevelChat} from './chat-navigation.js';
import {usageMetrics} from './usage-details.js';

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

const ANSWERING=new Set(['queued','waiting','starting','working','running','busy','answering','stopping']);
export const sideAnswering=status=>ANSWERING.has(status);

export function normalizeRead(result){
 const value=result||{};
 return {
  missing:value.missing===true,
  id:value.sideChatId??value.id??null,
  status:typeof value.status==='string'?value.status:'idle',
  capture:value.capture||null,
  usage:value.usage||null,
  messages:Array.isArray(value.messages)?value.messages:[],
  total:Number.isInteger(value.total)?value.total:null,
  streaming:typeof value.streaming==='string'?value.streaming:'',
  streamingId:value.streamingId??null,
  error:typeof value.error==='string'?value.error:'',
 };
}

const visibleMessage=message=>!!message?.id&&['user','assistant'].includes(message.role)
 &&!message.hidden&&!message.observation;

// The read page supplies saved messages; live state frames replace or extend it.
export function sideMessages(read,row){
 const rows=new Map();
 for(const message of read?.messages||[])if(message?.id)rows.set(message.id,message);
 for(const message of row?.messages||[])if(message?.id)rows.set(message.id,{...rows.get(message.id),...message});
 return [...rows.values()].filter(visibleMessage);
}

export const messageInterrupted=message=>message?.interrupted===true
 ||['interrupted','cancelled','failed'].includes(message?.status);

export const capturedInProgress=capture=>capture?.inProgress===true||!!capture?.inProgressMessageIds?.length;
export const captureEdited=capture=>capture?.edited===true||capture?.sourceEdited===true;

export function omissionNotice(capture){
 const {included,total}=capture||{};
 if(!Number.isInteger(included)||!Number.isInteger(total)||included>=total){
  return capture?.truncated?'Some of the main chat was left out of this copy.':'';
 }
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

export function usageText(usage){
 if(!usage)return '';
 const record=usage.totals||usage,metrics=record.metrics||usageMetrics(record),parts=[];
 const total=metrics.grossTotalTokens?.value??metrics.totalTokens?.value;
 const cost=metrics.costUsd?.value;
 if(Number.isFinite(total))parts.push(`${total.toLocaleString()} tokens`);
 if(Number.isFinite(cost))parts.push(`$${cost.toLocaleString(undefined,{maximumFractionDigits:4})}`);
 return parts.join(' \u00b7 ');
}

export const copyTime=capturedAt=>Number.isFinite(capturedAt)
 ?new Date(capturedAt*1000).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}):'';

const ERRORS={
 side_chat_busy:'Wait for this answer to finish. One question at a time.',
 source_changing:'The main chat kept changing while it was copied. Your question was kept.',
 read_only_unavailable:'This host could not keep Side Chat tool-free, so it did not start. Your question was kept.',
 side_chat_scope:'Side Chat is not available for this chat.',
 side_chat_missing:'This side chat no longer exists.',
 draft_changed:'Your main draft changed. Nothing was added.',
};
export const errorText=error=>ERRORS[error?.code]||error?.message||'Side Chat could not complete that request.';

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

export async function sourceDigest(source){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(source));
 return [...new Uint8Array(bytes)].map(value=>value.toString(16).padStart(2,'0')).join('');
}
