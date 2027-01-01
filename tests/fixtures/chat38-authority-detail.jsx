// Package F only: real consumers, synthetic data, no host action transport.
import React,{useCallback,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ShellContext} from '../../src/shell/runtime.jsx';
import {ContextInspector} from '../../src/context-inspector.jsx';
import {ConversationUsage} from '../../src/conversation-usage.jsx';
import {ChatPlan} from '../../src/chat-plan.jsx';
import {ComposerOwnership} from '../../src/composer-ownership.jsx';
import {ApprovalCard} from '../../src/approval-card.jsx';
import {ConfigurationGrants} from '../../src/configuration-grants.jsx';
import {Questions} from '../../src/questions.jsx';
import {DependencyWaiting} from '../../src/dependency-waiting.jsx';
import {TurnTimeline,WorkTimeline} from '../../src/timeline.jsx';
import {ConversationWork} from '../../src/interim-replies.jsx';
import {ExecutionBlock,ModelContent,ToolContent} from '../../src/execution-content.jsx';
import {actionContent} from '../../src/execution-content.js';
import {DelegateStreamMessage,DelegateStreamStatus} from '../../src/delegate-stream.jsx';
import {PeerPreviewCanvas,usePeerPreview} from '../../src/peer-preview.jsx';
import {SubagentHistory} from '../../src/subagent-history.jsx';
import '../../src/base.css';
import '../../src/reference.css';
// The compact interim receipt is styled by chat-presentation.css, which the
// production shell loads via main.jsx. Import it here so the browser harness
// measures the receipt with its real styles, not an unstyled button.
import '../../src/chat-presentation.css';
// Production injects these via <style> tags (main.jsx ~1694). Importing them
// lets the browser harness measure the transcript inside the real flex column
// (reference.css #amp-one.a-chat-shell .a-messages) and the real row gap
// (main-refresh.css #amp-one.a-approachable-shell .a-messages), not a block.
import '../../src/work-shell.css';
import '../../src/main-refresh.css';
// adaptive-work.css is loaded app-wide (work-landing.jsx); it owns the home
// .a-work-group rules. Importing it keeps the harness honest about any leak
// onto transcript work groups.
import '../../src/adaptive-work.css';

const params=new URLSearchParams(location.search),kind=params.get('case'),variant=params.get('variant')||'';
window.addEventListener('error',event=>{(window.fErrors=window.fErrors||[]).push(String(event.message))});
window.addEventListener('unhandledrejection',event=>{(window.fErrors=window.fErrors||[]).push('rejection: '+String(event.reason&&(event.reason.stack||event.reason.message||event.reason)))});
const effects=[],reads=[],clipboard=[],held=[];let releaseRead,failReads=false;
window.fEvidence={effects,reads,clipboard};
window.fControl={release:()=>{for(const resolve of held.splice(0))resolve()},fail:value=>{failReads=value}};
Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{if(window.fDenyClipboard)throw Error('Synthetic clipboard denied');clipboard.push(text)}}});
const ref=(id,field)=>({sessionId:'f-chat',id,field,digest:'affb3dead0127725ab2e47971f68080a2bef0cf6ea24bb194330dbe23e3b3ddd'});
const categories=['instructions','conversation','summary','reminders','tools'].map(id=>({id,label:id[0].toUpperCase()+id.slice(1),tokens:100,items:1,unknownItems:id==='tools'?1:0}));
const bodyText='Captured Ω synthetic page one\n'+'x'.repeat(6100)+'\nCaptured Ω page two';
function inspection(args){
 const callId=args.callId||'foreground-current';
 if(args.itemId!=null){
  if(variant==='read-error-retry'&&reads.filter(r=>r.itemId===args.itemId).length===1)throw Error('Synthetic captured body read failed');
  const offset=args.offset||0;
  return {text:bodyText.slice(offset,offset+6000),offset,endOffset:Math.min(offset+6000,bodyText.length),characters:bodyText.length,nextOffset:offset+6000<bodyText.length?offset+6000:null};
 }
 const selected={callId,phase:'completed',model:'synthetic-model',provider:'synthetic',startedAt:1,bodyRecording:true,
  limits:{modelWindow:12000,reservedOutput:1000,configuredContextBudget:null},usage:{grossInputTokens:2000,cacheReadTokens:500},
  limitEvidence:{configuredContextBudget:{status:'not_captured',reason:'Not captured; current settings are not historical evidence.'}},budgetStatus:'unmatched_preflight'};
 return {selected,latest:{callId:'newer-working',phase:'working'},requests:['foreground-current','foreground-older'].map(callId=>({...selected,callId})),
  manifest:{estimatedTextTokens:500,method:'local heuristic',categories,bounded:true,unscaled:'Unknown content is unscaled, not zero.'},
  items:categories.map((c,id)=>({id,category:c.id,label:c.label+' item',sourceLabel:`@synthetic:context/${c.id}-Ω.txt → /synthetic/${c.id}.txt`,
   sourceKind:'captured source label',sha256:'a9ea31c2a1c50a4615b79b8681a6134c624ebb61db548a328c834c0b06463e4d',bytes:new TextEncoder().encode(bodyText).length,characters:bodyText.length,method:'local_heuristic',tokens:c.id==='tools'?null:100,
   bodyAvailable:!['redacted','expired'].includes(variant),bodyUnavailable:variant==='expired'?'Captured body expired.':'Captured body redacted.'})),
  boundary:'No current files are read.',retention:'Synthetic observation only.'};
}
const metric=(value,extra={})=>({value,knownCalls:value==null?0:2,unknownCalls:value==null?2:0,estimatedCalls:0,pendingCalls:0,status:value==null?'empty':'known',...extra});
const metrics={grossInputTokens:metric(1000),outputTokens:metric(100),grossTotalTokens:metric(1100),cacheReadTokens:metric(300),cacheWriteTokens:metric(100),reasoningTokens:metric(20),costUsd:metric(.03),voiceSeconds:metric(2.5)};
// Synthetic retained media (GIF) and saved artifact rows for the folded
// interim updates. The host /api/outputs/media transport is blocked by the
// harness route, so the fixture serves it in-page for the outputs case.
const mediaSha='a9ea31c2a1c50a4615b79b8681a6134c624ebb61db548a328c834c0b06463e4d';
const mediaItems=messageId=>[{id:'f-media-'+messageId,sessionId:'f-chat',messageId,version:1,sha256:mediaSha,title:'Synthetic retained GIF',filename:'synthetic.gif',media:{mimeType:'image/gif',loopCount:null}}];
const artifactRows=[{id:'f-artifact-doc',sessionId:'f-chat',workspaceId:'f-workspace',messageId:'f-interim-0',kind:'markdown',title:'Synthetic decision document',revision:1}];
const network=globalThis.fetch;
globalThis.fetch=async(input,options={})=>{
 const url=new URL(typeof input==='string'?input:input.url,location.origin);
 if(!url.pathname.startsWith('/api/'))return network(input,options);
 reads.push({path:url.pathname,query:Object.fromEntries(url.searchParams)});
 if(kind==='peer.preview'){
  if(variant==='preview-read-error')return Response.json({error:'Synthetic source read failed'},{status:503});
  if(variant==='missing-historical-child')return Response.json({error:'Source chat unavailable'},{status:404});
  const source={sourceId:'peer-original',title:'Synthetic original Ω',status:'idle',workspaceLabel:'Synthetic workspace',available:true};
  if(url.searchParams.get('metadata'))return Response.json({source});
  return Response.json({source,capturedAt:10,page:{revision:'f-rev',items:[{id:'peer-message',role:'assistant',text:'Original Ω retained reply',createdAt:1}],hasEarlier:false,hasMore:false,before:null,offset:0,total:1,unavailableRanges:[]}});
 }
 if(url.pathname==='/api/conversation/detail'){
  if(url.searchParams.get('part')==='nodes'){
   const earlier=!!url.searchParams.get('before');
   return Response.json({items:[{id:earlier?'f-old-step':'f-current-step',kind:'tool',tool:'synthetic.inspect',label:earlier?'Earlier synthetic saved step':'Current synthetic saved step',phase:'completed',input:'{}',output:'Synthetic retained step'}],before:earlier?null:'f-before-step',revision:1});
  }
  if(variant==='read-error-passive-retry'&&reads.length===1)return Response.json({error:'Synthetic saved recording failed'},{status:503});
  const text=JSON.stringify({synthetic:'Ω',messages:[{role:'user',content:'Synthetic recorded request'}]}),offset=Number(url.searchParams.get('offset')||0);
  return Response.json({value:text.slice(offset,offset+200),total:text.length,nextOffset:null});
 }
 // The harness route blocks /api/ before it reaches the wire, so the outputs
 // case serves its synthetic retained media in-page. The bytes are a PIL
 // -generated solid white 2x2 single-frame GIF (hand-built LZW blocks were
 // rejected by Chromium's decoder); playback status is still the real
 // MediaFigure/GifPlayer path (terminal state asserted by the harness).
 if(kind?.startsWith('outputs')&&url.pathname==='/api/outputs/media'){
  const messageId=url.searchParams.get('messageId');
  const items=variant==='text-only-many-media-enabled'?[]:variant==='mixed-many'?(messageId==='f-interim-5'?mediaItems(messageId):[]):mediaItems(messageId);
  return Response.json({items,overflow:false,mediaRevision:1});
 }
 if(kind?.startsWith('outputs')&&/^\/api\/outputs\/f-media-/.test(url.pathname)){
  const bytes=new Uint8Array([71,73,70,56,55,97,2,0,2,0,129,0,0,255,255,255,0,0,0,0,0,0,0,0,0,44,0,0,0,0,2,0,2,0,0,8,6,0,1,8,4,16,16,0,59]);
  return new Response(bytes,{status:200,headers:{'Content-Type':'image/gif'}});
 }
 return Response.json({error:'Unlisted API refused by F fixture'},{status:403});
};
function Fixture(){
 const [sessionId,setSessionId]=useState('f-chat'),[phase,setPhase]=useState(variant==='Try again'?'failed':'blocked'),[location,setLocation]=useState('checkout A');
 const [view,setView]=useState({}),[revision,setRevision]=useState(0),[mounted,setMounted]=useState(true),[qState,setQ]=useState(null),[grantState,setGrantState]=useState('active'),[preview,setPreview]=useState(true),[expanded,setExpanded]=useState(new Set());
 const producer=useRef({grant:variant==='revoked'?'revoked':'active'});
 const dispatch=useCallback(async(action,args={},meta={})=>{
  effects.push({action,args,id:meta.id||null});
  if(action==='context.inspect'){
   reads.push({...args});
   if(variant==='session-change-during-initial-read'&&args.sessionId==='f-chat'||variant==='item-change-during-held-read'&&args.itemId===0||variant==='unmount-held-read')await new Promise(resolve=>held.push(resolve));
   return {accepted:true,result:inspection(args)};
  }
  if(action==='capacity.read'){
   if(variant==='session-change-held-read'&&args.sessionId==='f-chat'||variant==='unmount-held-read')await new Promise(resolve=>held.push(resolve));
   if(failReads||variant==='read-error')return {accepted:false,error:'Synthetic usage read failed'};
   const selectedMetrics=Object.fromEntries(Object.entries(metrics).map(([key,value])=>[key,variant==='empty'?metric(null):variant==='pending'?metric(value.value,{pendingCalls:1,status:'pending'}):variant==='estimated'?metric(value.value,{estimatedCalls:1}):variant==='partial'?metric(value.value,{unknownCalls:1,knownCalls:1,status:'partial'}):value]));
   return {accepted:true,result:{observedAt:10,usage:{sessionId:variant==='wrong-session'?'wrong-chat':args.sessionId,calls:variant==='empty'?0:2,metrics:selectedMetrics,coverage:'synthetic bounded',providers:variant==='empty'?[]:[{provider:'synthetic',model:'test-model',calls:2,metrics:selectedMetrics}]}}};
  }
  if(action==='view.update'){setView(old=>({...old,...args.patch}));return {accepted:true,result:{saved:true}}}
  if(action==='session.takeover'){
   if(['refused','unknown'].includes(variant))throw Object.assign(Error('Synthetic takeover '+variant),{unconfirmed:variant==='unknown'});
   setPhase('owned');return {accepted:true,result:{sessionId:args.id,ownership:'owned'}};
  }
  if(action==='capability.read'){
   if(kind==='approvals.dismiss')return {accepted:true,result:{request:{id:args.id,status:producer.current.grant==='revoked'?'dismissed':'expired',requestHash:'f-expired-hash',revision:3,canDecide:false,canDismiss:producer.current.grant!=='revoked',scopeCovered:false,scopes:['this chat'],effects:['settings'],reason:'Expired synthetic request',detail:'Synthetic request expired.'},effects:{settings:'Change synthetic settings'},grants:[],accessMode:'ask'}};
   if(variant==='read-error')return {accepted:false,error:'Synthetic permission read failed'};
   return {accepted:true,result:{grants:variant==='empty'?[]:[{id:'capability:f-grant'+(args.offset?'-older':''),revision:3,status:producer.current.grant,usable:variant!=='expired'&&producer.current.grant==='active',reason:args.offset?'Older synthetic grant':'Synthetic configuration grant',effects:['settings'],scopes:['this chat'],expiresAt:variant==='expired'?1:Date.now()/1000+3600}],effects:{settings:'Change synthetic settings'},nextOffset:variant==='older-page'&&!args.offset?16:null}};
  }
  if(action==='capability.revoke'){
   if(variant==='stale-revoke')return {accepted:false,error:'The permission changed; refresh current scope.'};
   producer.current.grant='revoked';setGrantState('revoked');return {accepted:true,result:{id:args.id,revision:4,status:'revoked'}};
  }
  if(action==='approval.respond')return {accepted:false,decisionApplied:false,error:'Synthetic current request refused'};
  if(action==='question.answer')return {accepted:false,error:'Synthetic stale question revision; draft kept'};
  if(action==='canvas.select')return {accepted:false,error:'Synthetic question preview unavailable; answer draft kept'};
  if(action==='session.select'&&variant==='open-unknown')throw Object.assign(Error('Opening original unconfirmed'),{unconfirmed:true});
  if(action==='session.select'&&variant==='missing-child-refusal')return {accepted:false,error:'Synthetic child unavailable'};
  if(action==='worker.stop')return {accepted:true,result:{workerId:args.id,status:'stopped',synthetic:true}};
  if(action==='peer.preview'){
   if(variant==='late-selection')await new Promise(resolve=>held.push(resolve));
   return {accepted:true,result:{sourceId:'peer-original',title:'Synthetic original Ω',status:'idle'}};
  }
  if(action==='session.select')return {accepted:true,result:{id:args.id}};
  // Media playback observations and artifact preview leases are inert here:
  // they only prove the folded-update output wrappers dispatch through the
  // same transport as the rest of the transcript.
  if(action==='outputs.mediaReport'||action==='canvas.views.inline'||action==='canvas.views.release')return {accepted:true,result:{synthetic:true}};
  throw Error('Unlisted inert F action: '+action);
 },[variant,grantState]);
 const toggle=id=>setExpanded(values=>{const next=new Set(values);next.has(id)?next.delete(id):next.add(id);return next});
 const session={id:sessionId,title:'Synthetic F chat',status:'working',messages:[],workers:[],ownership:phase==='owned'?{status:'owned'}:{status:'blocked',reason:phase==='failed'?'takeover-failed':'',source:location,detail:'Owned in '+location}};
 const presentation={interfaceDetail:params.get('detail')||'standard',executionVisibility:{step:true,turn:true,conversation:true},executionMetrics:kind==='usage.metrics'?(variant==='none'?[]:[variant]):Object.keys(metrics).concat(['elapsedSeconds','calls'])};
 const state={client:{hostInstanceId:'f-host'},view,settings:{},sessions:[session],workspaces:[],selectedSessionId:sessionId,selectedWorkspaceId:'f-workspace',canvasArtifacts:artifactRows,canvas:{open:false},canvasWorkspace:{views:[]}};
 const peer=usePeerPreview(state,dispatch);
 let body;
 // Canvas ResourceView keys its live inspector renderer by immutable resourceId.
 // A new chat has a different live resource; it never rewrites that binding.
 if(kind?.startsWith('inspector.'))body=<ContextInspector key={'f-inspector-resource:'+sessionId} session={session} act={dispatch} open={page=>effects.push({action:'fixture.open',page})}/>;
 else if(kind?.startsWith('usage.'))body=<ConversationUsage sessionId={sessionId} act={dispatch}/>;
 else if(kind==='plan.groups'||kind==='plan.fold'){
  const n=variant==='empty'?0:variant==='many-32'?32:3+revision,finished=variant==='finished',placement=kind==='plan.fold'?variant:'composer';
  body=<ChatPlan session={{...session,status:finished?'idle':'working',execution:{currentTurnId:'f-turn',plan:{turnId:'f-turn',unavailable:variant==='unavailable',items:Array.from({length:n},(_,i)=>({content:'Synthetic step '+i,status:finished||i===0?'completed':i===1?'in_progress':'pending',activeForm:'Reviewing synthetic step'}))}}}} state={{view}} placement={placement} act={dispatch}/>;
 }else if(kind==='ownership.current')body=<ComposerOwnership session={session} dispatch={dispatch}><textarea aria-label="Message Amplifier" defaultValue="UNSENT DRAFT Ω"/></ComposerOwnership>;
 else if(kind==='approvals.grants')body=<ConfigurationGrants key={sessionId} sessionId={sessionId} act={dispatch}/>;
 else if(kind==='approvals.dismiss')body=<ApprovalCard sessionId={sessionId} approval={{id:'capability:f-expired',status:'expired',prompt:'Expired synthetic request'}} act={dispatch} dispatch={dispatch}/>;
 else if(kind==='approvals.note')body=<ApprovalCard sessionId={sessionId} approval={{id:'f-native-'+revision,status:'pending',requestHash:'f-hash-'+revision,prompt:'Synthetic request scope '+revision}} act={dispatch} dispatch={dispatch}/>;
 else if(kind==='questions.context'){
  const prompt=variant==='long-Unicode-context'?'Synthetic question Ω '.repeat(80):'Synthetic question Ω';
  const q=qState||{id:'f-question',revision:2+revision,contentRevision:1+revision,prompt,dependency:'Context Ω '.repeat(80),status:variant==='read-only-history'?'answered':'pending',required:true,allowFreeText:true,options:[],answer:{text:'Saved synthetic answer',questionRevision:1},delivery:{inputId:'f-answer',status:'accepted'},...(variant==='artifact-review-error'?{artifacts:[{id:'f-question-doc',version:1,sessionId,kind:'markdown',title:'Synthetic decision document'}]}:{})};
  body=<Questions session={{...session,questions:[q]}} state={state} dispatch={dispatch} history={variant==='read-only-history'}/>;
 }else if(kind==='dependency.wait'){
  const activity={sessionId:variant==='wrong-session'?'wrong-chat':sessionId,kind:'waiting',waiting:{phase:variant==='abandoned'?'abandoned':variant==='completed'?'completed':'waiting',label:variant,hasMore:variant==='partial',targets:variant==='empty'?[]:[{sessionId:'f-dependency',title:'Synthetic helper Ω',phase:variant==='completed'?'completed':'waiting',status:variant==='working'?'working':'idle'}]}};
  body=<DependencyWaiting sessionId={sessionId} activity={activity} act={dispatch}/>;
 }else if(kind==='dependency.interim'){
  const data={sessionId,detailsDeferred:variant==='earlier-updates',turns:[{id:'f-turn',status:variant==='working-update'?'running':'completed',startedAt:1,...(variant==='working-update'?{}:{endedAt:2}),...(variant==='earlier-updates'?{detailRevision:1}:{})}],nodes:[]};
  const row={id:'interim:f-generation',interim:true,items:[{turnId:'f-turn'},{message:{id:'f-interim',text:'Earlier synthetic interim Ω'}}]};
  // The compact one-line receipt owns completed collapsed groups; the expanded
  // work card is the deliberate reader choice and keeps the bordered body. The
  // compact variants render inside the real .a-messages flex column that the
  // #amp-one root now provides (a-chat-shell/a-approachable-shell, as in
  // production main.jsx), with the main-refresh.css row gap applied. A
  // descendant shell wrapper would shadow the #amp-one selector and measure a
  // block instead, so none is used here.
  if(variant==='compact'||variant==='compact-spacing'||variant==='compact-many'||variant.startsWith('folding.')){
   const many=variant==='compact-many',items=many?[{turnId:'f-turn'},...Array.from({length:4},(_,i)=>({message:{id:'f-interim-'+i,text:'Earlier synthetic interim '+(i+1)+' Ω'}}))]:row.items;
   body=<div className="a-messages"><WorkTimeline row={row} items={items} data={data} state={state} act={dispatch} renderMessage={message=><p>{message.text}</p>}/><p className="a-final-answer">Final synthetic answer Ω</p></div>;
  }
  else body=<WorkTimeline row={row} items={[{turnId:'f-turn'},{message:{id:'f-interim',text:'Earlier synthetic interim Ω'}}]} data={data} state={state} act={dispatch} renderMessage={message=><p>{message.text}</p>}/>;
 }else if(kind==='outputs'||kind?.startsWith('outputs.')){
  // Real ConversationWork with the collapsed interim receipt, so the folded
  // updates render exactly as production folds them: empty text-only updates
  // must not create N flex gaps in .a-messages while retained media & artifacts
  // continue to render when present.
  const data={sessionId,detailsDeferred:false,turns:[{id:'f-turn',status:'completed',startedAt:1,endedAt:2}],nodes:[]};
  // Real interim responses: each settled update carries the host-qualified
  // response envelope, so folding, the compact receipt and the retained output
  // wrappers all follow the production path rather than a preset row.
  const interimMessage=id=>({id,role:'assistant',source:'amplifier',generationId:'f-generation',
   text:'Earlier synthetic interim '+id.replace('f-interim-','')+' Ω',
   response:{version:1,status:'completed',phase:'interim',generationId:'f-generation',finalMessageIds:['f-final']}});
  const textOnly=variant==='text-only-many'||variant==='text-only-many-media-enabled';
  const mixed=variant==='mixed-many';
  const ids=textOnly?Array.from({length:30},(_,i)=>'f-interim-'+i):mixed?Array.from({length:12},(_,i)=>'f-interim-'+i):['f-interim-0','f-interim-1'];
  const row={id:'interim:f-generation',interim:true,items:[{turnId:'f-turn'},...ids.map(id=>({message:interimMessage(id)}))]};
  const outputState=textOnly?{...state,canvasArtifacts:[]}:mixed?{...state,canvasArtifacts:[{...artifactRows[0],messageId:'f-interim-9'}]}:state;
  const linkedMediaAvailable=variant!=='text-only-many';
  body=<div className="a-messages">
   {(textOnly||mixed)&&<div className="a-session-history"/>}
   <ConversationWork row={row} data={data} state={outputState} act={dispatch} dispatch={dispatch}
    session={{id:sessionId,mediaRevision:1,linkedMediaAvailable}} working={false}/>
   <p className="a-final-answer">Final synthetic answer Ω</p>
  </div>;
 }else if(kind==='detail.payload'){
  const text=variant==='lines-28'?Array.from({length:28},(_,i)=>'Synthetic line '+(i+1)).join('\n'):variant==='characters-4200'?'Ω'.repeat(4200):JSON.stringify({synthetic:'Ω',nested:{value:23}});
  const node={phase:'completed',tool:'apply_patch',input:{patch:'*** Begin Patch\n*** Update File: /synthetic/f.txt\n@@\n-before Ω\n+after Ω\n*** End Patch'},output:{success:true}};
  body=variant==='patch-diff'?<ToolContent node={node} action={actionContent(node,node.input,node.output)} input={{value:node.input}} output={{value:node.output}} error={{value:null}}/>:<ExecutionBlock label="Synthetic raw payload" text={text}/>;
 }else if(kind==='detail.status'){
  const partial=['partial-window','observation-window'].includes(variant),phase=variant==='many-24-children'||partial?'completed':variant;
  const nodes=Array.from({length:variant==='many-24-children'?24:1},(_,i)=>({id:'f-tool-'+i,turnId:'f-turn',kind:'tool',tool:'synthetic.inspect',label:'Synthetic inspect '+i,phase,input:'{"synthetic":true}',output:phase==='completed'?'Synthetic retained output Ω':null}));
  body=<TurnTimeline data={{sessionId,turns:[{id:'f-turn',status:phase,startedAt:1,...(['queued','running','outcome_unknown'].includes(phase)?{}:{endedAt:2}),...(partial?{partialWindow:true,observationWindow:variant==='observation-window',nodeCounts:{tools:99,models:9}}:{})}],nodes}} turnId="f-turn" state={state} act={dispatch}/>;
 }else if(kind==='detail.recording'){
  const field=variant==='response'?'response':'request';
  const node={id:'f-model',sessionId,provider:'synthetic',model:'test-model',phase:'completed',status:'completed',usage:{inputTokens:100,outputTokens:10},[field+'Detail']:ref('f-model',field),[field+'Capture']:{redacted:true,truncated:variant==='partial-recording'},...(variant==='expired'?{requestDetail:null,requestRecordingExpired:{v:1,sha256:'affb3dead0127725ab2e47971f68080a2bef0cf6ea24bb194330dbe23e3b3ddd',bytes:86,expired_at:'2030-01-01T00:00:00Z',reason:'retention'}}:{})};
  body=<ModelContent node={node} error={{value:null}} now={10} act={dispatch}/>;
 }else if(kind==='peer.exchange'){
  const node={id:'f-exchange',workerId:'f-new-owned-worker',label:'Delegate · Synthetic helper',workerPhase:variant==='stop-inert-new-worker'?'working':variant==='followup-failed'?'failed':'completed',phase:variant==='followup-failed'?'failed':'completed',delegateRequest:'Synthetic full request Ω '.repeat(80),delegateResponse:'Synthetic full response Ω '.repeat(80),input:'{"synthetic":true}',output:'{"accepted":true}',delivery:'returned'};
  body=<><DelegateStreamMessage entry={{id:'f-request',node,field:'delegateRequest',label:'Original request',direction:'Main to helper',receipt:true,followup:variant==='followup-failed'}} expanded={expanded} toggle={toggle}/><DelegateStreamMessage entry={{id:'f-response',node,field:'delegateResponse',label:'Recorded reply',direction:'Helper to main'}} expanded={expanded} toggle={toggle}/><DelegateStreamStatus entry={{node,context:true}} expanded={expanded} toggle={toggle} act={dispatch}/></>;
 }else if(kind==='peer.preview'){
  if(variant==='late-selection')body=<><button onClick={()=>peer.open({peer:{available:true,proof:'f-proof',sourceId:'peer-original'},sourceSessionId:sessionId,messageId:'f-peer-message'})}>Preview synthetic original</button>{peer.active&&<p>Preview incorrectly survived selection</p>}</>;
  else body=preview?<PeerPreviewCanvas state={state} active={{source:{sourceId:'peer-original',title:'Synthetic original Ω'},proof:'f-proof',sourceSessionId:sessionId,messageId:'f-peer-message'}} dispatch={dispatch} onClose={()=>setPreview(false)}/>:<p>Preview closed</p>;
 }else if(kind==='peer.subagents'){
  const index=view.subagentHistory?.index||0,filter=view.subagentHistory?.filter||'',items=variant==='empty'?[]:variant==='filter-Unicode'&&filter?[{id:'f-child-Ω',title:'Research Ω'}]:variant==='51-two-pages'?Array.from({length:index===0?50:1},(_,i)=>({id:'f-child-'+(index*50+i),title:'Research child '+(index*50+i)})):[{id:'f-child-'+index,title:'Research child '+index}];
  body=<SubagentHistory state={{...state,browserResources:['selectedContext','subagentNavigation'],view:{...view,subagentHistory:{sessionId,filter,index}},subagentNavigation:{items,total:variant==='51-two-pages'?51:items.length,unfilteredTotal:51,index:variant==='pending'?index+1:index,pages:variant==='51-two-pages'?2:1,start:index*50,end:index*50+items.length,scope:{sessionId,filter,index:variant==='pending'?index+1:index}}}} session={session} act={dispatch}/>;
 }
 return <ShellContext.Provider value={{composition:{presentation}}}><div id="amp-one" className="a-chat-shell a-approachable-shell" data-work-surface="chat" data-interface-detail={presentation.interfaceDetail} data-density="comfortable" style={{padding:12,maxWidth:900,margin:'auto'}}>
  <p>Synthetic package F · no host execution</p><input aria-label="Outside private draft" defaultValue="UNSENT DRAFT Ω"/>
  <main aria-label="F consumer" style={{minHeight:1}}>{mounted&&<React.Fragment key={'mount-'+view.fixtureMount}>{body}</React.Fragment>}</main>
  <button onClick={()=>setSessionId('f-chat-new')}>Fixture: change session</button><button onClick={()=>setMounted(value=>!value)}>Fixture: mount toggle</button>
  <button onClick={()=>{setRevision(value=>value+1);setView(value=>({...value,fixtureMount:(value.fixtureMount||0)+1}))}}>Fixture: remount/new data</button>
  <button onClick={()=>setLocation('checkout B')}>Fixture: update location</button><button onClick={()=>setQ(null)}>Fixture: current question</button>
 </div></ShellContext.Provider>;
}
createRoot(document.getElementById('fixture')).render(<Fixture/>);
