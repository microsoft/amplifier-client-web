// Synthetic sideChat.* payloads in the exact shapes of amplifier-unified
// 783b038b7 (amplifier_web/side_chat.py and side_chat_capture.py); most shapes
// were also observed from 483c28ed9 with a scripted runtime. Values are made up;
// keys are not.
import {createHash} from 'node:crypto';

export const HOST_ERRORS={
 missing:{status:404,code:'side_chat_missing',error:'This chat has no side chat.'},
 busy:{status:409,code:'side_chat_busy',error:'The side chat is still answering. Wait or stop it, then ask again.'},
 readOnly:{status:409,code:'read_only_unavailable',error:'This runtime cannot enforce a tool-free side chat. Nothing was sent. Your question was kept.'},
 draft:{status:409,code:'draft_changed',error:'The draft changed. Nothing was added; try again.'},
 incomplete:{status:409,code:'side_chat_incomplete',error:'This answer is incomplete. Choose a completed side chat answer.'},
};

// input_id = str(uuid.uuid5(uuid.NAMESPACE_URL, 'side-chat:' + command_id))
export function inputId(commandId){
 const namespace=Buffer.from('6ba7b8119dad11d180b400c04fd430c8','hex');
 const bytes=createHash('sha1').update(namespace).update('side-chat:'+commandId).digest().subarray(0,16);
 bytes[6]=bytes[6]&0x0f|0x50;bytes[8]=bytes[8]&0x3f|0x80;
 return bytes.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})/,'$1-$2-$3-$4-');
}

export const MODEL={instance:'fixture',model:'model-a',effort:'low'};

export const capture=(patch={})=>({capturedAt:1798778754.585,throughMessageId:'m2',inProgressMessageIds:[],
 included:2,total:2,characters:206,sha256:'8'.repeat(64),...patch});

const metric=(value,unit='tokens')=>({value,unit,knownCalls:value===null?0:1,pendingCalls:0,unknownCalls:0,status:value===null?'empty':'known'});
export const usage=(total=null,cost=null)=>({calls:total===null?0:1,metrics:{inputTokens:metric(total),outputTokens:metric(total===null?null:0),
 totalTokens:metric(total),grossInputTokens:metric(total),grossTotalTokens:metric(total),reasoningTokens:metric(null),
 cacheReadTokens:metric(null),cacheWriteTokens:metric(null),costUsd:{...metric(cost,'USD'),estimatedValue:0,estimatedCalls:0}}});

// One read row: delivery is a bare string here and {status} on state rows.
const isPartial=message=>!!(message.partial||message.source==='interrupted-stream');
const readMessage=(message,index,turn,answering)=>({id:message.id,role:message.role,text:message.text,createdAt:message.createdAt??null,
 complete:message.role!=='assistant'||!(isPartial(message)||answering&&index>turn),
 partial:message.role==='assistant'&&isPartial(message),
 ...(message.inputId?{inputId:message.inputId}:{}),...(message.delivery?{delivery:message.delivery.status}:{})});

export function readResult({sessionId='main',status='idle',answering=false,preparing=false,copy=capture(),mainEdited=false,
 model=MODEL,used=usage(),messages=[],offset=0,limit=50,streaming=null,error=null}={}){
 const turn=Math.max(0,messages.findLastIndex(message=>message.role==='user'));
 const page=messages.map((message,index)=>readMessage(message,index,turn,answering)).slice(offset,offset+limit);
 if(!answering&&!['error','stopped'].includes(status)&&messages.at(-1)?.role==='user')status='interrupted';
 return {sessionId,status,answering,preparing,capture:copy,mainEdited,model,usage:used,messages:page,offset,total:messages.length,
  nextOffset:offset+page.length<messages.length?offset+page.length:null,streaming,error};
}

export const askResult=(commandId,{sessionId='main',created=true,delivery='accepted',copy=capture()}={})=>
 ({sessionId,created,inputId:inputId(commandId),delivery,capture:copy});

export const receipt=(result,revision=1)=>({accepted:true,revision,effects:[],result});

// The live state row of a side chat while its Canvas tab is open.
export const sideRow=({id='side-1',sourceSessionId='main',workspaceId='ws',workspace='/w',status='idle',messages=[],copy=capture(),...patch}={})=>({
 id,title:'Side chat',titleSource:'manual',autoName:false,bundle:'work',workspace,workspaceId,status,createdAt:1798778754.586,
 messages,workers:[],approvals:[],historyManaged:false,sessionKind:'internal',sessionPurpose:'side-chat',parentId:null,
 selection:MODEL,interruptionRevision:0,sideChat:{version:1,sourceSessionId,capture:copy},...patch});

export const question=(id,commandId,text,status='accepted')=>({id,role:'user',text,via:'chat',createdAt:1798778754.6,
 inputId:inputId(commandId),inputOrigin:'user',attachments:[],delivery:{status}});
export const answer=(id,text,patch={})=>({id,role:'assistant',text,via:'chat',createdAt:1798778757.9,source:'amplifier',...patch});
// What the host keeps when a side answer is stopped.
export const interrupted=(id,text)=>({id,role:'assistant',text:'[Interrupted response]\n\n'+text,via:'chat',createdAt:1798778758,
 source:'interrupted-stream',partial:true});

export const discardPreview=({sessionId='main',answering=false,messages=2,token='token-1'}={})=>({sessionId,preview:true,answering,
 messages,confirmationToken:token,expiresAt:1798779359.2,
 description:'Permanently delete this side chat and its history. The main chat and all files remain.'+(answering?' Its answer will stop.':'')});

export function draftWith(draft,text){
 const separator=!draft||draft.endsWith('\n\n')?'':draft.endsWith('\n')?'\n':'\n\n';
 return draft+separator+'From a side chat:\n\n'+text.split('\n').map(line=>'> '+line).join('\n')+'\n\n';
}

// canvas.show {kind:'side-chat'}: the chat's saved tab and its primary view.
export function canvasTab({id='side-tab',sessionId='main',workspaceId='ws'}={}){
 const title='Side chat',kind='side-chat',revision='1'.repeat(64);
 return {
  result:{id,revision:1,reference:`amplifier-canvas://artifact/${id}?session=${sessionId}&version=1`,presentation:'canvas',saved:true,
   quality:{status:'not_checked',message:'Saved; rendering has not been checked.',version:1}},
  canvas:{id,view:{},renderReports:{},open:true,kind,title,events:[],workspaceId,sessionId,revision:1},
  artifact:{id,title,kind,sessionId,workspaceId,createdAt:1798778753.3,view:{},events:[],revision:1,tabOpen:true,
   versions:[{version:1,title,kind,createdAt:1798778753.3}]},
  view:{viewId:'primary',resourceId:id,resourceRevision:revision,renderIdentity:revision+':1',generation:1,renderer:'builtin.canvas.side-chat',
   dirty:false,resource:{id,title,kind,sessionId,workspaceId},choices:[{id:'builtin.canvas.side-chat',label:title,url:null}],available:true,
   filePaths:{},fileReveal:null,selectedVersion:null,runningVersion:null,previewRetained:false,latestStateRevision:null,latestVersion:1,
   versions:[{version:1,title,createdAt:1798778753.3}],activation:null,view:{},renderReports:{}},
 };
}
