import {ownershipState} from './ownership.js';

export function chatHelpersSupported(state,catalog){
 if(state?.settings?.chatHelpers&&typeof state.settings.chatHelpers==='object')return true;
 const rows=Array.isArray(catalog)?catalog:Array.isArray(state?.actions)?state.actions:null;
 if(!rows)return false;
 const names=new Set(rows.map(row=>typeof row==='string'?row:row?.name).filter(Boolean));
 return names.has('providers.chatHelpers')&&names.has('session.suggestion.request');
}

export const suggestionsEnabled=state=>state?.settings?.chatHelpers?.suggestedMessages!==false;

export const MAX_DRAFT_SUGGESTION_CHARS=6000;
export const MAX_DECLINED_ITEMS=5;
export const MAX_DECLINED_ITEM_CHARS=1000;

// Suggestions are private assistance, not draft content or execution commands.
export function suggestionText(value){
 if(typeof value!=='string'||/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(value))return null;
 return value.trim()||null;
}

// Multi-line validator for explicit draft assistance: preserves paragraphs, Markdown indentation,
// and emoji joiners while rejecting C0/C1 controls (other than \n/\t) and bidi overrides/isolates.
export function draftSuggestionText(value){
 if(typeof value!=='string')return null;
 const normalized=value.replace(/\r\n?/g,'\n');
 if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069\u200e\u200f]/u.test(normalized))return null;
 return normalized.trim()||null;
}

export function hasInlineQuotes(document){
 return Boolean(document?.segments?.some(part=>part?.type==='quote'));
}

export const suggestionEditorEmpty=doc=>doc?.childCount===1&&doc.firstChild.type.name==='paragraph'&&doc.firstChild.content.size===0;

export function suggestionDraftEmpty(view={}){
 if(view.draft)return false;
 const document=view.draftDocument;
 if(document==null)return true;
 if(document.version!==1||!Array.isArray(document.segments))return false;
 const part=document.segments[0],content=part?.content;
 return document.segments.length===0||document.segments.length===1&&part?.type==='text'&&part.text===''&&content?.type==='paragraph'&&(content.content==null||Array.isArray(content.content)&&content.content.length===0);
}

export function suggestionScope(state){
 const {hostInstanceId,historyScope}=state?.client||{};
 return typeof hostInstanceId==='string'&&hostInstanceId&&typeof historyScope==='string'&&historyScope?JSON.stringify([hostInstanceId,historyScope]):null;
}

const plainSuggestionKey=(event,key,allowShift=false)=>event.key===key&&(allowShift||!event.shiftKey)&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!event.isComposing&&event.keyCode!==229&&event.cancelable!==false;
export const plainSuggestionTab=event=>plainSuggestionKey(event,'Tab');
export const plainSuggestionSpace=event=>plainSuggestionKey(event,' ',true);
export const plainSuggestionDismiss=event=>!event.repeat&&(plainSuggestionKey(event,'Backspace')||plainSuggestionKey(event,'Delete')||plainSuggestionKey(event,'Escape'));
export const plainSuggestionSpaceInput=event=>event.inputType==='insertText'&&event.data===' '&&!!event.cancelable&&!event.isComposing;

export const suggestionOutboxPending=(entries,scope,sessionId)=>entries.some(row=>!row.closed&&row.scope===scope&&row.sessionId===(sessionId??null));

export function suggestionSettingsState(state,guardedRoute){
 const view=state?.view||{},canvas=state?.canvas;
 return {...state,view:{...view,panel:view.panel||(guardedRoute==='settings-canvas'?null:guardedRoute),
  settingsCanvas:!!(guardedRoute==='settings-canvas'||canvas?.kind==='settings'&&canvas.open&&!view.canvasDraft?.library)}};
}

export function suggestionEligible(state){
 const session=state?.sessions?.find(row=>row.id===state.selectedSessionId),view=state?.view||{};
 return !!session&&!session.parentSessionId&&!session.archived&&!Object.hasOwn(state.conversationOrganization?.archived||{},session.id)&&
  (!view.workSurface||view.workSurface==='chat')&&!state.navigationPending&&!state.draftNavigationPending&&
  !view.panel&&!view.settingsCanvas&&!view.messageEdit&&!view.messageReply&&suggestionDraftEmpty(view)&&
  !(session.draftAttachments||state.draftAttachments)?.length&&!session.historyLoading&&!session.historyReadOnlyReason&&
  session.workspaceAvailable!==false&&!ownershipState(session).blocked&&
  !['starting','working','running','busy','stopping','stopped','error','failed'].includes(session.status)&&
  !(session.workers||[]).some(row=>['queued','starting','working','running','stopping'].includes(row.status));
}

export function draftAssistEligible(state){
 const view=state?.view||{};
 if((view.workSurface&&view.workSurface!=='chat')||state?.navigationPending||state?.draftNavigationPending||
  view.panel||view.settingsCanvas||view.messageEdit)return false;
 const sid=state?.selectedSessionId??null;
 if(!sid)return true;
 const session=state?.sessions?.find(row=>row.id===sid);
 return !!session&&!session.parentSessionId&&!session.archived&&!Object.hasOwn(state.conversationOrganization?.archived||{},session.id)&&
  !session.historyLoading&&!session.historyReadOnlyReason&&session.workspaceAvailable!==false&&!ownershipState(session).blocked;
}

export function lastAssistantMessageId(state){
 const session=state?.sessions?.find(row=>row.id===state.selectedSessionId);
 if(!session||session.streaming)return null;
 const messages=session.messages||[];
 let tail=null;
 for(let i=messages.length-1;i>=0;i--){
  const row=messages[i];
  if(!row||(row.role!=='user'&&row.role!=='assistant'))continue;
  if(row.partial||row.ephemeral||row.private||row.observation)continue;
  tail=row;
  break;
 }
 if(!tail||tail.role!=='assistant'||typeof tail.id!=='string'||!tail.id)return null;
 if(tail.streaming||tail.localDelivery||tail.response?.phase==='interim'||['running','working'].includes(tail.response?.status))return null;
 const hasText=Boolean(typeof tail.text==='string'&&tail.text.trim());
 return hasText?tail.id:null;
}
