// Real component surface, inert deterministic producer. Never forwards dispatch.
import React from 'react';
import {createRoot} from 'react-dom/client';
import {CoordinationPanel} from '../../src/coordination.jsx';
import {WorkspaceReview} from '../../src/workspace-review.jsx';
import {IntegrationEvidence} from '../../src/integration-evidence.jsx';
import {CoordinationObservations} from '../../src/coordination-observations.jsx';

const query=new URLSearchParams(location.search),mode=query.get('mode')||'panel',variant=query.get('variant')||'normal';
sessionStorage.clear();
window.u12Calls=[];window.u12Options={};window.u12Release=()=>{};
const ok=result=>({accepted:true,result});
const session={id:'own',title:'Own synthetic chat',workspace:'/synthetic',workingDirectory:'/synthetic/app',
 worktrees:[{status:'ready',path:'/synthetic/copy/app'},{status:'error',path:'/synthetic/not-ready'}],
 worktreeInspection:{repository:{root:'/synthetic/inspected',sourceRevision:'source-1',branch:'topic',dirty:true}}};
const reference='evidence/report.json@sha256:'+'a'.repeat(64);
const result={status:'sealed',kind:'result',outcome:'success',qualified:true,text:'Current exact report',responseRevision:2,
 outcomeRevision:2,terminalMessageId:'terminal',messageIds:['support'],references:[reference],artifactVerification:'verified',
 artifacts:[{reference,status:'retained',outputId:'synthetic-output'}]};
const requests=Array.from({length:10},(_,i)=>({requestId:'request-'+i,senderSessionId:'own',
 target:{sessionId:'peer',title:'Recorded peer',workspaceLabel:'Synthetic'},messageId:'submitted',delivery:'accepted',
 response:i===0?result:i===1?{...result,status:'staged',qualified:false,text:'Unqualified report',references:[],artifacts:[]}:null}));
const reading=['reading-empty','reading-populated'].includes(variant);
const populated=variant==='reading-populated';
const assignment={id:'synthetic-assignment',revision:3,status:'active',ownerSessionId:'peer',
 members:{own:{status:'bound'},peer:{status:'bound'}},integration:null};
const completed={id:'synthetic-task',title:'Read the synthetic report',description:'Synthetic task detail: verify the draft stayed local.',
 status:'completed',revision:2,completion:{report:'Synthetic completion report',reportedBy:'own',references:['synthetic-reference']}};
const excerptPrefix='Synthetic terminal excerpt\n';
const excerpt=excerptPrefix+'Readable synthetic text. '.repeat(200).slice(0,4000-excerptPrefix.length);
const taskPage=view=>({assignmentId:assignment.id,assignmentRevision:3,assignmentStatus:'active',assignmentControl:assignment,
 canManage:false,members:[],tasks:view==='history'?[completed]:[],version:'synthetic-'+view,nextAfter:null});
const draftKey='amplifier-assignment-tasks:own';
if(reading){
 sessionStorage.setItem(draftKey,'{"draft":{"title":"  Synthetic unsaved title  ","description":"first line\\nsecond line","blockedReason":"","dependsOn":[]}}');
 window.u12ReadBoundary={denials:[],waits:[]};
}
const exact=(actual,expected)=>Object.keys(actual).length===Object.keys(expected).length&&
 Object.entries(expected).every(([key,value])=>actual[key]===value);
function dispatchReading(action,args,meta){
 const own={sessionId:'own'},page={...own,view:args.view,limit:8};
 const boundedPage=populated&&['active','history'].includes(args.view)&&meta.presentation===true&&meta.signal instanceof AbortSignal;
 if(meta.feedback===false&&meta.id===undefined){
  if(action==='coordination.context'&&exact(args,own))return ok({workspace:'/synthetic',requests:populated?requests:[]});
  if(action==='coordination.list'&&exact(args,{workspace:'/synthetic',limit:20,includeWorkers:false}))return ok({items:[],nextOffset:null});
  if(action==='assignment.read'&&exact(args,own))return ok({assignment:populated?assignment:null});
  if(action==='assignment.tasks.list'&&boundedPage&&exact(args,page))return ok(taskPage(args.view));
  if(action==='assignment.tasks.wait'&&boundedPage&&exact(args,{...page,afterVersion:'synthetic-'+args.view,waitMs:30000})){
   const wait={view:args.view,aborted:meta.signal.aborted};window.u12ReadBoundary.waits.push(wait);
   return new Promise((_,reject)=>{
    const abort=()=>{wait.aborted=true;reject(new DOMException('Fixture observation closed','AbortError'))};
    if(meta.signal.aborted)abort();else meta.signal.addEventListener('abort',abort,{once:true});
   });
  }
  if(action==='assignment.tasks.read'&&populated&&meta.presentation===true&&meta.signal instanceof AbortSignal&&exact(args,{...own,taskId:completed.id}))
   return ok({...taskPage('history'),task:completed,dependencies:[]});
  if(action==='coordination.result'&&populated&&exact(args,{requestId:'request-0'}))return ok({receipt:requests[0]});
  if(action==='coordination.read'&&populated&&exact(args,{sessionId:'peer',messageId:'terminal',scope:'all',textLimit:4000}))
   return ok({message:{sessionId:'peer',role:'assistant',text:excerpt,truncated:true}});
 }
 window.u12ReadBoundary.denials.push({action,args});throw Error('FORBIDDEN reading fixture invocation: '+action);
}
const target=i=>({target:{sessionId:'peer-'+i},title:'Target '+i,kind:i===0?'worker':'root',status:'idle',canFollowup:true,canInterrupt:true});
const candidate=(id='candidate-1')=>({id,kind:'capture',status:'match',purpose:'Synthetic combined work',
 repositories:[{repositoryPath:'/synthetic/app',sourceRevision:'exact-1'},{repositoryPath:'/synthetic/copy/app',sourceRevision:'exact-2'}]});
const validation=(id='run-1')=>({id,kind:'validation',captureId:'candidate-1',repositoryPath:'/synthetic/app',
 command:'INERT fixture check',phase:id==='run-1'?'completed':'unknown',status:'unknown'});
const review=args=>({sessionId:args.sessionId,workspace:'/synthetic',capturedAt:1,
 items:[{sessionId:args.after?'second':'own',title:args.after?'Review second page':'Review first page',status:'interrupted',activityObserved:false,
 executionUnverified:true,executionDirectory:'/synthetic/app',executionRevision:3,unverifiedApprovals:1,expiredApprovals:1,
 workspaceAvailable:false,configurationPending:true,historyReadOnlyReason:'Continuation observation unavailable',
 handoffs:{available:false,historyLimited:true,truncated:true,items:[{id:'move',phase:'unknown',updatedAt:1}]}}],
 claims:{status:'unavailable',items:[],total:0},sourceObservations:variant==='missing'?[]:[{id:'old-check',kind:'check',status:'mismatch',capturedAt:1}],
 installedApp:{serverVersion:'synthetic-server-1',frontend:{id:'synthetic-build-1',version:'synthetic-client-1'}},nextAfter:args.after?null:'review-cursor'});
let waits=0,recaps=0,validates=0;
async function dispatch(action,args={},meta={}){
 window.u12Calls.push({action,args,meta:{id:meta.id}});
 if(reading)return dispatchReading(action,args,meta);
 if(window.u12Options.hold===action)return new Promise((resolve,reject)=>{window.u12Release=(value,fail=false)=>fail?reject(Error(value)):resolve(value)});
 if(window.u12Options.fail===action)throw Error('Synthetic producer refused '+action);
 if(window.u12Options.deny===action)return {accepted:false,error:'Synthetic qualification denied'};
 switch(action){
 case 'coordination.context':return ok({workspace:variant==='scope-error'?'/foreign':'/synthetic',requests});
 case 'coordination.list':return ok({items:Array.from({length:args.includeWorkers===false?1:10},(_,i)=>target(i+(args.offset?20:0))),nextOffset:args.offset?null:20,truncated:true});
 case 'assignment.read':return ok({assignment:null});
 case 'coordination.wait':
  if(waits++)return new Promise((resolve,reject)=>{meta.signal?.addEventListener('abort',()=>reject(Object.assign(Error('Aborted'),{name:'AbortError'})),{once:true})});
  return ok({errors:variant==='wait-error'?[{error:'Synthetic target is unavailable'}]:[],
   targets:args.targets.map(t=>({target:t,title:'Target '+t.sessionId.split('-').at(-1),kind:'root',status:'idle',canFollowup:true,canInterrupt:true,nextCursor:'next-watch',cursorGap:true,
    results:[{id:'report',text:'Inert watched report '+'.'.repeat(4200)}]}))});
 case 'coordination.followup':return variant==='unknown'?{accepted:true,delivery:'unknown'}:ok({});
 case 'coordination.interrupt':return ok({});
 case 'coordination.cancel':return ok({});
 case 'coordination.result':return ok({receipt:{...requests[0],response:result},returnState:{
  subscription:{registered:true,status:'waiting'},response:{status:'sealed',outcome:'success'},
  qualification:{status:'qualified'},notification:{status:'suppressed',reason:'No consumption attestation'},
  acknowledgement:{status:'unacknowledged'},artifacts:{status:'retained'},observation:{coverage:'bounded'}},
  revisions:[{...result,responseRevision:1,outcomeRevision:1,text:'Earlier unqualified reply',qualified:false,artifactVerification:'incomplete',
   artifacts:[{reference:'missing.txt',status:'unavailable',detail:'Original not retained'},
    {reference,status:'retained',outputId:'earlier-output'}]},result],detail:'Bounded retained result; no older-page control'});
 case 'coordination.read':return ok({message:{sessionId:args.sessionId,role:'assistant',text:'Exact message '+args.messageId,truncated:true}});
 case 'canvas.openFile':return ok({status:'unavailable',message:'Exact artifact version unavailable (synthetic)'});
 case 'coordination.review':return ok({...review(args),...(variant==='wrong-review'?{workspace:'/foreign'}:{})});
 case 'runtime.provenance':return ok({status:'unavailable',reason:'No existing worker observation',modules:[]});
 case 'worktree.inspect':return ok({repository:{root:args.repositoryPath,sourceRevision:'source-'+args.repositoryPath,branch:'topic',dirty:true}});
 case 'integration.capture':return ok({...candidate(),repositories:args.repositories});
 case 'integration.check':return ok({id:'check-1',kind:'check',captureId:args.id,status:'mismatch',conflicts:['Source changed after capture']});
 case 'integration.read':return ok(args.id.startsWith('run-')?validation(args.id):candidate(args.id));
 case 'integration.list':return ok({items:args.before?[{id:'run-2',kind:'validation',captureId:'candidate-1',status:'unknown'}]:
  [{id:'candidate-1',kind:'capture',status:'match'},{id:'run-1',kind:'validation',captureId:'candidate-1',status:'unknown'}],nextBefore:args.before?null:'older-cursor'});
 case 'integration.validate':
  if(variant==='unknown-validation'&&validates++===0)throw Error('Synthetic lost response; no command executed');
  return ok(validation());
 case 'integration.collect':return ok({id:'collection-1',captureId:args.captureId,kind:'collection',status:'partial',
  repositories:[{repositoryPath:'/synthetic/app',status:'unknown',publication:{status:'not_reported',evidence:'unverified'},
   operation:{detail:'No native completion witness',returncode:null},invocation:{command:'INERT fixture check'},
   artifacts:[{status:'unavailable',reference:'not-saved.txt'}]}]});
 case 'coordination.recap':return ok({changes:[{id:'change-'+recaps,label:'Synthetic change '+(++recaps),status:'Saved, not accepted'}],
  nextCursor:'recap-'+recaps,cursorStatus:recaps===1?'reset':'continued',remainingChanges:recaps===1?10:0,pageGap:true,truncated:true,detail:'Finite synthetic recap'});
 case 'coordination.diagnostics':return ok({status:'available',phases:[],coverage:'bounded'});
 default:throw Error('FORBIDDEN unhandled inert action: '+action);
 }
}
window.u12Dispatch=dispatch;
const props={dispatch,sessionId:'own',workspace:'/synthetic',requests,onOpenChat:async id=>{window.u12Calls.push({action:'synthetic.open',args:{id}});return {accepted:false,error:'Synthetic navigation refused'}},onShowSection:section=>window.u12Calls.push({action:'synthetic.section',args:{section}})};
createRoot(document.getElementById('fixture')).render(<>
 <label>Private unaffected draft{reading?<textarea/>:<input defaultValue="KEEP PRIVATE"/>}</label>
 <main aria-label="Audited U12 component">
 {mode==='panel'?<CoordinationPanel {...props} session={session} expectedWorkspace="/synthetic"/>:
 mode==='integration'?<IntegrationEvidence session={session} act={dispatch}/>:
 mode==='review'?<WorkspaceReview {...props}/>:
 <CoordinationObservations {...props}/>}
 </main>
</>);