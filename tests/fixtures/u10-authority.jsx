// Real components and inert producers only. Never attaches a host client.
import React,{useCallback,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ComposerOwnership} from '../../src/composer-ownership.jsx';
import {Questions} from '../../src/questions.jsx';
import {ApprovalPanel,createCapabilityStopFence,PermissionHistory} from '../../src/approval-card.jsx';
import {DependencyWaiting} from '../../src/dependency-waiting.jsx';
import {DelegateStreamMessage,DelegateStreamStatus} from '../../src/delegate-stream.jsx';
import {DelegateMessage} from '../../src/delegate-exchange.jsx';
import {ExecutionBlock,ModelContent,useExecutionField,FieldStatus} from '../../src/execution-content.jsx';
import {ToolDetailStatus,useToolDetail} from '../../src/tool-detail.jsx';
import {ChatPlan} from '../../src/chat-plan.jsx';
import {MessageDelivery} from '../../src/message-delivery.jsx';
import {ExternalAgentPicker} from '../../src/external-agent-picker.jsx';
import {ComposerOptions} from '../../src/composer-options.jsx';
import {PeerPreviewCanvas} from '../../src/peer-preview.jsx';
import '../../src/base.css';
import '../../src/reference.css';

const params=new URLSearchParams(location.search),kind=params.get('case')||'ownership-blocked';
const owner='u10-'+kind,reads=[],effects=[];
window.u10Evidence={reads,effects};
const question={id:'fixture-question',revision:2,contentRevision:1,status:'pending',prompt:'Choose the fixture plan',dependency:'Original instructions remain unchanged.',
 required:!kind.includes('optional'),allowFreeText:true,options:kind.includes('free-only')?[]:
 [{id:'keep',label:'Keep the plan',description:'Use the exact fixture.'},{id:'change',label:'Change the plan',description:'Revise it first.'}]};
const choices=[['once','Allow this time','allow_once'],['always','Always allow matching requests','allow_always'],
 ['deny','Deny this time','reject_once'],['never','Always deny matching requests','reject_always']].map(([optionId,name,kind])=>({optionId,name,kind}));
const partial='Recorded preview '.repeat(110);
const completeRequest=JSON.stringify({messages:Array.from({length:32},(_,i)=>({role:'user',content:'synthetic entry '+i}))});
const completeText=Array.from({length:28},(_,i)=>`Saved line ${i+1}`).join('\n');
// These exact API paths are handled by inert fixture data, never forwarded.
const network=globalThis.fetch;
globalThis.fetch=async(input,options={})=>{
 const url=new URL(typeof input==='string'?input:input.url,location.origin);
 if(!url.pathname.startsWith('/api/'))return network(input,options);
 reads.push({path:url.pathname,field:url.searchParams.get('field'),offset:url.searchParams.get('offset'),before:url.searchParams.get('before')});
 if(url.pathname==='/api/peer/preview'){
  const source={sourceId:'peer-source',title:'Recorded helper',workspaceLabel:'Synthetic workspace',status:'idle',available:true};
  if(url.searchParams.get('metadata'))return Response.json({source});
  const earlier=Boolean(url.searchParams.get('before'));
  return Response.json({source,capturedAt:1,
   page:{revision:'fixture-revision',items:[{id:earlier?'earlier':'latest',role:'assistant',text:earlier?'Earlier saved reply':'Latest saved reply',createdAt:1,timestampKnown:true}],
    before:earlier?null:10,hasEarlier:!earlier,hasMore:false,offset:earlier?0:10,total:11,unavailableRanges:[]}});
 }
 if(url.pathname!=='/api/conversation/detail')return Response.json({error:'Fixture refuses API '+url.pathname,accepted:false},{status:403});
 const field=url.searchParams.get('field');
 if(kind==='model-read-error'&&reads.filter(r=>r.field==='request').length===1)return Response.json({error:'Fixture recording read failed'},{status:503});
 if(!field){
  const older=Boolean(url.searchParams.get('before'));
  return Response.json({item:{id:'tool',input:'{"action":"inspect"}',output:older?'Earlier retained result':'Latest retained result',
   contentAvailability:{status:'available'}},before:older?null:'cursor-one',lookupKey:'fixture-saved-tool'});
 }
 const body=field==='request'?completeRequest:completeText;
 const offset=Number(url.searchParams.get('offset')||0),chunk=body.slice(offset,offset+100);
 return Response.json({value:chunk,total:body.length,nextOffset:offset+chunk.length<body.length?offset+chunk.length:null});
};

function LazyTool(){
 const source={id:'tool',phase:'completed',toolDetail:{sessionId:owner,id:'tool'},
  contentAvailability:{status:'not-loaded'}};
 const [open,setOpen]=useState(false),loaded=useToolDetail(source,open);
 return <><button onClick={()=>setOpen(!open)} aria-expanded={open}>Inspect retained tool</button>
  {open&&<><ToolDetailStatus detail={loaded}/><ExecutionBlock label="Retained result" text={loaded.node.output}/></>}</>;
}
function LazyField(){
 const node={id:'lazy-field',output:partial,outputDetail:{sessionId:owner,id:'field',field:'output'}};
 const [open,setOpen]=useState(false),field=useExecutionField(node,'output',open);
 return <><button onClick={()=>setOpen(!open)} aria-expanded={open}>Expand saved output</button>
  {open&&<><ExecutionBlock label="Saved output" text={field.value} loading={field.incomplete}/><FieldStatus label="Output" field={field}/></>}</>;
}
function App(){
 const [stage,setStage]=useState(0),[q,setQ]=useState(question),[ownership,setOwnership]=useState(kind.replace('ownership-',''));
 const [approvalState,setApprovalState]=useState('pending'),[expanded,setExpanded]=useState(new Set()),[planOpen,setPlanOpen]=useState(undefined);
 const [history,setHistory]=useState(false),[removed,setRemoved]=useState(false),[pickerDraft,setPickerDraft]=useState(kind==='external-unavailable'?{externalAgentId:'missing'}:{});
 const [receipt,setReceipt]=useState(null),[preview,setPreview]=useState(true);
 const fence=useRef(createCapabilityStopFence()),capReads=useRef(0),stopNext=useRef(false),expires=useRef(Date.now()/1000+.35);
 const [capRevision,setCapRevision]=useState(0);
 const toggle=key=>setExpanded(current=>{const next=new Set(current);next.has(key)?next.delete(key):next.add(key);return next});
 const capsExpired=kind==='capability-expiry'&&Date.now()/1000>=expires.current;
 const session={id:owner,title:'Own inert conversation',status:'idle',messages:[],workers:[],workspace:'/synthetic/u10',
  ...(kind==='ownership-readonly'?{historyReadOnlyReason:'Worker history cannot continue as a root',sessionKind:'worker'}:{}),
  ...(kind==='ownership-unavailable'?{workspaceAvailable:false}:{}),
  ownership:ownership==='owned'?{status:'owned'}:{status:['unavailable','readonly','failed','pending','refused','unknown'].includes(ownership)?'blocked':ownership,
   source:'another fixture checkout',reason:ownership==='failed'?'takeover-failed':'',detail:'Owner fixture keeps its draft.'}};
 const state={client:{hostInstanceId:'u10-inert-host'},settings:{},view:{newSessionDraft:pickerDraft},sessions:[session],workspaces:[],canvas:{open:true},canvasWorkspace:{views:[]}};
 const dispatch=useCallback(async(action,args={},meta={})=>{
  effects.push({action,args,id:meta.id||null});
  if(action==='session.takeover'){
   if(kind==='ownership-refused')throw Object.assign(Error('Fixture owner refused takeover'),{accepted:false,status:409});
   if(kind==='ownership-unknown')throw Object.assign(Error('Ownership outcome unconfirmed'),{unconfirmed:true});
   if(kind==='ownership-pending')return new Promise(()=>{});
   setOwnership('owned');return {accepted:true};
  }
  if(action==='question.answer'){
   if(kind==='question-uncertain')throw Object.assign(Error('Fixture answer acknowledgement lost'),{unconfirmed:true});
   const answer={text:args.text||question.options.find(r=>r.id===args.optionId)?.label||'',questionRevision:2};
   setQ({...q,status:'answered',revision:3,answer,delivery:{status:'accepted',inputId:'fixture-answer'}});setHistory(true);
   return {accepted:true};
  }
  if(action==='question.cancel'){setQ({...q,status:'cancelled'});setHistory(true);return {accepted:true}}
  if(action==='question.dismiss'){setQ({...q,reminderDismissal:{inputId:args.inputId}});setHistory(true);return {accepted:true}}
  if(action==='conversation.delivery')return {accepted:true,result:{sessionId:owner,inputId:args.inputId,delivery:kind==='delivery-accepted'?'accepted':'unknown',message:'Fixture checked exact input; nothing sent again.'}};
  if(action==='capability.read'){
   capReads.current++;
   const token=fence.current.beginRead({sessionId:owner,id:args.id});
   if(stopNext.current){fence.current.beginStop(owner,'fixture-stop');stopNext.current=false}
   const changed=kind==='capability-changed'&&capReads.current>1;
   const status=kind==='capability-expiry'&&Date.now()/1000>=expires.current?'expired':approvalState;
   const requestHash=changed?'changed-hash':'original-hash';
   return {accepted:true,result:{capabilityRead:fence.current.finishRead(token,requestHash),
    request:{id:args.id,status,canDecide:status==='pending',canDismiss:status==='expired',requestHash,revision:1,
     expiresAt:kind==='capability-expiry'?expires.current:undefined,reason:'Fixture requests app-setting changes',
     detail:status==='pending'?'Review the exact fixture scope':'This request is '+status,effects:['config'],scopes:['this chat'],scopeCovered:false},
    effects:{config:'Change inert fixture configuration'},accessMode:'ask',grants:[]}};
  }
  if(action==='approval.respond'||action==='capability.revoke'){
   if(meta.capabilityCard)fence.current.assertMutation(args,meta.capabilityRead);
   if(kind.includes('unknown'))throw Object.assign(Error('Fixture decision receipt lost'),{unconfirmed:true});
   setReceipt({decision:args.decision||'dismiss'});setApprovalState(args.decision==='deny'?'denied':'allowed');
   return {accepted:true,decisionApplied:true};
  }
  if(action==='externalAgents.list')return {accepted:true,result:{agents:[{id:'agent-one',label:'Fixture One'},{id:'agent-two',label:'Fixture Two'}]}};
  if(action==='view.update'){if(args.patch?.newSessionDraft)setPickerDraft(args.patch.newSessionDraft);if(args.patch?.planExpanded)setPlanOpen(args.patch.planExpanded[owner]);return {accepted:true}}
  if(action==='session.select')return {accepted:true};
  if(action==='worker.stop'){setStage(1);return {accepted:true}}
  return {accepted:true,result:{}};
 },[q,approvalState,kind,stage,capRevision]);
 let body;
 if(kind.startsWith('ownership-'))body=<ComposerOwnership session={session} dispatch={dispatch}><label>Private fixture draft<textarea aria-label="Message Amplifier" defaultValue="UNSENT INERT DRAFT"/></label></ComposerOwnership>;
 else if(kind.startsWith('question-')){
  let active=q;
  if(kind==='question-delivery')active={...question,reminderDismissal:q.reminderDismissal,status:'answered',revision:3,answer:{text:'Saved fixture answer',questionRevision:2},delivery:{status:'unknown',inputId:'original-answer'}};
  body=<Questions session={{...session,questions:[active]}} state={state} dispatch={dispatch} history={history}/>;
 }else if(kind.startsWith('native-')||kind.startsWith('external-approval-')||kind.startsWith('capability-')){
  const approval=kind.startsWith('native-')?{id:'native-request',prompt:'Allow only inert fixture access?',status:'pending'}:
   kind.startsWith('external-approval-')?{id:'external-request',source:'external',agentLabel:'Fixture agent',prompt:'Choose an inert approval',status:'pending',requestHash:'external-hash',
    policyDescription:'Only synthetic fixture settings',authorityLifetime:'conversation',options:kind.endsWith('invalid')?[{optionId:'duplicate',name:'Invalid',kind:'invalid'}]:choices}:
   {id:'capability:request',prompt:'Inert configuration request',status:approvalState};
  body=removed?<p>Host fixture removed the resolved card.</p>:<ApprovalPanel session={{...session,approvals:[approval]}} act={dispatch} dispatch={dispatch} freshnessKey={'revision-'+capRevision}/>;
 }else if(kind==='permission-history')body=<PermissionHistory session={{approvals:[
  {id:'capability:one',status:'allow',prompt:'Prior fixture allow',comment:'Saved exact note'},
  {id:'capability:two',status:'denied',prompt:'Prior fixture denial'},
  {id:'capability:three',status:'expired',dismissedAt:1,prompt:'Old expired request',dismissalComment:'History only'}]}}/>;
 else if(kind==='waiting-multiple')body=<DependencyWaiting sessionId={owner} act={dispatch} activity={{sessionId:owner,kind:'waiting',label:'Waiting for fixture',
  waiting:{phase:'pending',hasMore:true,targets:[{sessionId:'peer-one',title:'Available helper',phase:'waiting',status:'working'},
   {sessionId:'peer-two',title:'Unavailable helper',phase:'unknown',status:'interrupted',available:false}]}}}/>;
 else if(kind.startsWith('delegate-')){
  const node={id:'delegate',phase:kind==='delegate-failed'?'failed':'working',workerPhase:kind==='delegate-failed'?'failed':'working',
   workerId:'inert-helper',label:'Delegate · Fixture helper',delegateRequest:partial,delegateResponse:kind==='delegate-waiting'?undefined:'Recorded fixture reply',
   contentAvailability:{status:'not-loaded'},toolDetail:kind==='delegate-lazy'?{sessionId:owner,id:'delegate'}:undefined};
  body=<><DelegateMessage node={node} field="delegateRequest" label="Original request" direction="Recorded exchange" expanded={expanded} toggle={toggle} partial={kind==='delegate-partial'}/>
   <DelegateStreamMessage entry={{id:'reply',node,field:'delegateResponse',label:'Recorded reply',direction:'Helper to main'}} expanded={expanded} toggle={toggle}/>
   <DelegateStreamStatus entry={{node,context:true}} expanded={expanded} toggle={toggle} act={dispatch}/></>;
 }else if(kind==='tool-lazy')body=<LazyTool/>;
 else if(kind==='tool-field-paged')body=<LazyField/>;
 else if(kind.startsWith('model-')){
  const node={id:'model-one',provider:'fixture-provider',model:'fixture-model',phase:'completed',status:'completed',usage:{input_tokens:10,output_tokens:2},
   requestInfo:{stream:true,model_count:1},requestDetail:kind==='model-expired'?undefined:{sessionId:owner,id:'model-one',field:'request',length:completeRequest.length},
   requestCapture:{redacted:true,truncated:true},
   ...(kind==='model-expired'?{requestRecordingExpired:{v:1,sha256:'a'.repeat(64),bytes:123,expired_at:'2030-01-01T00:00:00Z',reason:'retention'}}:{})};
  body=<ModelContent node={node} error={{value:null}} now={10} act={dispatch}/>;
 }else if(kind.startsWith('plan-')){
  const placement=kind.slice(5),s={...session,status:'working',execution:{currentTurnId:'turn',plan:{turnId:'turn',items:[{content:'Read fixture',status:'completed'},{content:'Review fixture',activeForm:'Reviewing fixture',status:'in_progress'},{content:'Finish fixture',status:'pending'}]}}};
  body=<ChatPlan session={s} state={{view:{planExpanded:planOpen===undefined?{}:{[owner]:planOpen}}}} placement={placement==='failed'?'composer':placement} act={dispatch}/>;
 }else if(kind.startsWith('delivery-')){
  const status=kind.slice(9),message={id:'saved',inputId:'original-input',role:'user',text:'Synthetic original input'};
  body=<MessageDelivery session={{...session,messages:[message],status:'stopped'}} message={message}
   delivery={{status:status==='accepted'?'unknown':status==='confirm'?'unknown':status}} dispatch={dispatch}
   retry={()=>{effects.push({action:'fixture.retry-blocked'})}}/>;
 }else if(kind==='external-picker'||kind==='external-unavailable')body=<ExternalAgentPicker state={state} act={dispatch}/>;
 else if(kind==='external-recipient')body=<ComposerOptions state={{view:{},settings:{},setup:{},runtimeControl:{}}} session={{...session,externalAgents:[{id:'one',label:'One'},{id:'two',label:'Two'}],externalAgent:{id:'one'}}} act={dispatch} recipientAgentId="one" onRecipientChange={id=>setReceipt({recipient:id})}/>;
 else if(kind==='peer-preview'){
  body=preview?<PeerPreviewCanvas active={{source:{sourceId:'peer-source',title:'Recorded helper',workspaceLabel:'Synthetic workspace',status:'idle'},proof:'fixture-proof',sourceSessionId:owner,messageId:'peer-message'}}
   state={{...state,selectedSessionId:owner,view:{layout:'conversation'},sessions:[session]}} dispatch={dispatch} onClose={()=>setPreview(false)}/>:<p>Preview closed; source history untouched.</p>;
 }
 return <div id="amp-one" data-interface-detail={params.get('detail')||'minimal'} data-execution-detail={params.get('detail')||'minimal'} data-density="comfortable"
  style={{display:'block',padding:16,boxSizing:'border-box',minHeight:'100vh'}}>
  <p>U10 inert authority producer · {kind} · no host grants or work</p>
  <main aria-label="U10 component" style={{maxWidth:880,margin:'auto'}}>{body}</main>
  {kind==='capability-stop'&&<button onClick={()=>{stopNext.current=true;setStage(value=>value+1)}}>Fixture: Stop during next permission review</button>}
  {kind==='capability-other-client'&&<button onClick={()=>{setApprovalState('denied');setCapRevision(value=>value+1)}}>Fixture: another client revokes permission</button>}
  {kind==='native-accepted'&&receipt&&<button onClick={()=>setRemoved(true)}>Fixture: host publishes resolved card</button>}
  {receipt&&<p role="status" aria-label="Inert producer readback">{JSON.stringify(receipt)}</p>}
 </div>;
}
createRoot(document.getElementById('fixture')).render(<App/>);