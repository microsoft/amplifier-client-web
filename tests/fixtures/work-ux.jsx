// Real owned components, synthetic receipts. Never connects to a Unified host.
import React,{useCallback,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {TaskContinuity} from '../../src/task-continuity.jsx';
import {AssignmentControls} from '../../src/assignment-controls.jsx';
import {AssignmentTaskList} from '../../src/assignment-task-list.jsx';
import {ScheduleControls} from '../../src/schedules.jsx';
import {ActivityPanel} from '../../src/attention.jsx';
import {ApprovalPanel} from '../../src/approval-card.jsx';
import {ChatPlan} from '../../src/chat-plan.jsx';
import {SharedWorkBrowser} from '../../src/shared-work-browser.jsx';
import '../../src/base.css';
import '../../src/reference.css';

const caseId=new URLSearchParams(location.search).get('case')||'task-empty';
const owner='fixture-'+caseId,workspace={id:'work-fixture',path:'/synthetic/work',name:'Work fixture'};
const task={id:'saved-task',revision:2,appliedRevision:2,status:caseId.includes('blocked')?'blocked':caseId.includes('complete')?'completed':'active',
 objective:'Review the project report',constraints:['Keep original files'],completionEvidence:[],corrections:[],
 questionIds:[],operationIds:[],artifactRefs:[],blockedReason:'Waiting for the reviewed source'};
const sharedTask={id:'shared-task',title:'Review report',description:'Keep the exact evidence.',revision:2,status:caseId.includes('claimed')?'claimed':'open',
 readiness:caseId.includes('blocked')?'blocked':'ready',blockedCount:caseId.includes('blocked')?1:0,
 blockedReason:caseId.includes('blocked')?'Waiting for source':'',dependsOn:[],blockedBy:[],
 claim:caseId.includes('claimed')?{id:'claim',sessionId:owner,status:'current'}:null};
const limits={maxOpenTasks:null,maxConcurrentCalls:null,maxMembers:null,maxTotalTokens:null,reserveTokens:0,maxCostUsd:null,reserveCostUsd:0,unknownPolicy:'pause',includeEstimatedCost:false};
const failure={id:'updates:failure',title:'An update needs review',detail:'The previous result is uncertain.',
 actionRequired:true,reviewable:true,occurrences:1,dispositionOccurrence:'one',fingerprint:'one',read:false};
const nativeApproval={id:'native-request',title:'Read a fixture report',prompt:'Allow access to the synthetic report?',status:'pending'};
const externalApproval={...nativeApproval,id:'external-request',source:'external',agentLabel:'Fixture external agent',requestHash:'exact-request',
 options:[{optionId:'one',name:'Allow once',kind:'allow_once'},{optionId:'always',name:'Allow matching',kind:'allow_always'},
 {optionId:'deny',name:'Deny once',kind:'reject_once'}]};
const capability={...nativeApproval,id:'capability:request',source:'native',status:caseId.includes('expired')?'expired':'pending'};
window.workFixtureCalls=[];
function App(){
 const [revision,setRevision]=useState(2),[savedTask,setSavedTask]=useState(caseId==='task-empty'?null:task);
 const [notice,setNotice]=useState(failure),[planOpen,setPlanOpen]=useState(false);
 const [assignmentStatus,setAssignmentStatus]=useState(caseId.includes('stopped')?'stopped':'active');
 const [readFinished,setReadFinished]=useState(false);
 const scheduleReads=useRef(0);
 const createdSchedules=useRef([]);
 const [scheduleMount,setScheduleMount]=useState(0);
 const state={client:{hostInstanceId:'work-fixture-host'},runtimeControl:{},
  notificationSettings:{completionBadge:false},view:{planExpanded:{[owner]:planOpen}},
  attention:{items:caseId==='activity-empty'?[]:[notice,{id:'completion:done',title:'Response ready',label:'Draft finished',read:false,fingerprint:'done',sessionId:owner},
   {id:'news:one',title:'Saved receipt',detail:'For reference',informational:true,read:false}]}};
 const session={id:owner,title:'Work fixture chat',workspace:workspace.path,bundle:'fixture',selection:{model:'fixture-only'},
  executionRevision:1,interruptionRevision:0,status:caseId.includes('plan-failed')?'error':'idle',task:savedTask,
  schedules:caseId.includes('schedule-unknown')?[{id:'schedule',sessionId:owner,revision:1,status:'needs_review',prompt:'Review the fixture',
   destination:'same_task',spec:{kind:'daily',timezone:'UTC',startDate:'2030-01-15',localTime:'09:00'},
   notificationPolicy:'failures_only',missedRunPolicy:'skip',
   runs:[{id:'run',revision:1,phase:'unknown',dueAt:1800000000,detail:'Outcome not confirmed.'}]}]:[],
  execution:{plan:{turnId:'t',items:[{content:'Read the report',status:'completed'},{content:'Check evidence',activeForm:'Checking evidence',status:'in_progress'}]},currentTurnId:'t'}};
 const assignment={id:'assignment',revision,status:assignmentStatus,ownerSessionId:owner,limits,
  members:{[owner]:{status:'bound'},helper:{status:'bound'}},integration:null};
 const dispatch=useCallback(async(action,args={},meta={})=>{
  window.workFixtureCalls.push({action,args,id:meta.id||null});
  if(action.endsWith('.wait'))return new Promise((resolve,reject)=>meta.signal?.addEventListener('abort',()=>reject(Error('fixture observation aborted')),{once:true}));
  const readAction=['task.get','assignment.read','assignment.tasks.list','workspace.work.list','capability.read'].includes(action);
  if(caseId.includes('loading')&&readAction&&!readFinished)return new Promise(()=>{});
  if(caseId.includes('read-error')&&readAction)throw Error('Fixture read failed. Try again.');
  if(action==='task.get')return {accepted:true,result:{status:'available',task:savedTask,continuationSupported:true}};
  if(action==='task.detail')throw Error('Fixture details unavailable');
  if(action.startsWith('task.')){
   if(caseId==='task-save-error')throw Error('Fixture save not confirmed. Load the saved task before changing it.');
   const next=action==='task.create'?{...task,objective:args.objective,constraints:args.constraints}:{
    ...savedTask,status:action==='task.pause'?'paused':action==='task.resume'?'active':action==='task.block'?'blocked':action==='task.complete'?'completed':savedTask.status,
    ...(args.reason?{blockedReason:args.reason}:{}),...(args.evidence?{completionEvidence:args.evidence}:{})};
   next.revision=revision+1;next.appliedRevision=next.revision;setRevision(next.revision);setSavedTask(next);
   return {accepted:true,result:{status:'available',task:next,continuationSupported:true}};
  }
  if(action==='assignment.read')return {accepted:true,result:{assignment:caseId==='assignment-empty'?null:assignment}};
  if(action==='assignment.tasks.list')return {accepted:true,result:{assignmentId:caseId==='tasks-independent'?null:'assignment',
   assignmentRevision:revision,assignmentStatus,canManage:true,version:'fixture-v'+revision,members:[{sessionId:owner,label:'This chat'},{sessionId:'helper',label:'Helper'}],
   tasks:caseId==='tasks-empty'?[]:[sharedTask],nextAfter:null}};
  if(action==='assignment.tasks.read')return {accepted:true,result:{assignmentId:'assignment',assignmentRevision:['tasks-stale-detail','tasks-stale-edit'].includes(caseId)?revision-1:revision,task:sharedTask,dependencies:[]}};
  if(action.startsWith('assignment.tasks.'))return {accepted:true,result:{task:sharedTask}};
  if(action==='assignment.set'&&caseId==='assignment-refusal'){
   setRevision(3);throw Object.assign(Error('Assignment changed; review latest limits.'),{accepted:false,status:409,requestPath:'/api/actions'});
  }
  if(action==='assignment.resume'||action==='assignment.stop'||action==='assignment.start'){
   if(caseId==='assignment-unknown')throw Error('Receipt lost; inspect the same change.');
   setAssignmentStatus(action==='assignment.stop'?'stopped':'active');setRevision(n=>n+1);return {accepted:true};
  }
  if(action==='coordination.context')return {result:{workspace:workspace.path}};
  if(action==='coordination.list')return {result:{items:[],nextOffset:null}};
  if(action==='schedule.list'){
   if(caseId==='schedule-list-failed'&&++scheduleReads.current===1)throw Error('Fixture schedule read failed.');
   return {accepted:true,result:{items:[...session.schedules,...createdSchedules.current]}};
  }
  if(action==='schedule.preview')return {accepted:true,result:{binding:{...args,newTaskConfiguration:{workspace:workspace.path,bundle:'fixture',selection:{model:'fixture-only'}}},
   previewHash:'synthetic-review',occurrences:[{utc:'2030-01-15T09:00:00Z',dueAt:1894698000}],daylightSaving:'Repeated local times run once.'}};
  if(action==='schedule.create'&&caseId==='schedule-create-unknown'){
   createdSchedules.current.push({...args,id:'inert-created-'+createdSchedules.current.length,revision:1,status:'active',authorization:{commandId:meta.id}});
   throw Object.assign(Error('Synthetic record saved; acknowledgement lost. No task will run.'),{unconfirmed:true});
  }
  if(action==='schedule.create'||action==='schedule.update')throw Error('Fixture refuses activation; no schedule was created.');
  if(action==='capability.read')return {accepted:true,result:{request:{...capability,status:caseId.includes('expired')?'expired':'pending',
   reason:capability.prompt,detail:caseId.includes('expired')?'This request expired; no decision can be sent.':'Awaiting your decision.',
   canDecide:!caseId.includes('expired'),canDismiss:caseId.includes('expired'),requestHash:'exact-capability',revision:1,
   effects:['settings'],scopes:['this chat'],scopeCovered:false},effects:{settings:'Change fixture settings'},grants:[],accessMode:'ask'}};
  if(action==='approval.respond'){
   if(caseId.startsWith('approval-')&&caseId.endsWith('-unknown'))throw Error('Decision could not be confirmed. Nothing was resent.');
   return {accepted:true,decisionApplied:true};
  }
  if(action==='updates.failureDisposition')return {accepted:true,result:{status:'acknowledged-uncertainty',recoveryVerified:false}};
  if(action==='attention.read')return {accepted:true};
  if(action==='view.update'){if(args.patch?.planExpanded)setPlanOpen(args.patch.planExpanded[owner]);return {accepted:true}}
  if(action==='workspace.work.list')return {accepted:true,result:{workspaceId:workspace.id,version:1,snapshotVersion:'b'.repeat(64),observationVersion:'c'.repeat(64),
   items:[],total:0,truncated:false,nextAfter:null,observedAt:1,coverage:'Synthetic recorded Work only'}};
  throw Error('Fixture does not implement '+action);
 },[revision,savedTask,assignmentStatus,readFinished]);
 let body;
 if(caseId.startsWith('task-'))body=<TaskContinuity state={state} session={session} act={dispatch}/>;
 else if(caseId.startsWith('assignment-'))body=<AssignmentControls dispatch={dispatch} sessionId={owner}/>;
 else if(caseId.startsWith('tasks-'))body=<AssignmentTaskList dispatch={dispatch} sessionId={owner}/>;
 else if(caseId.startsWith('schedule-'))body=<ScheduleControls key={scheduleMount} session={session} act={dispatch}/>;
 else if(caseId.startsWith('activity-'))body=<ActivityPanel state={state} act={dispatch}/>;
 else if(caseId.startsWith('approval-')){
  const approval=caseId.includes('external')?externalApproval:caseId.includes('capability')?capability:nativeApproval;
  body=<ApprovalPanel session={{...session,approvals:[approval]}} act={dispatch} dispatch={dispatch} freshnessKey="fixture"/>;
 }else if(caseId.startsWith('plan-'))body=<ChatPlan session={session} state={state} act={dispatch}/>;
 else body=<SharedWorkBrowser workspace={workspace} dispatch={dispatch} clientId="fixture" hostInstanceId="fixture" onOpenChat={()=>{}}/>;
 return <div id="amp-one" data-interface-detail={new URLSearchParams(location.search).get('detail')||'minimal'} data-density="comfortable" style={{display:'block',minHeight:'100vh',padding:'16px',boxSizing:'border-box'}}>
  <p>Isolated component fixture · {caseId} · no real work or schedule activation</p>
  <main aria-label="Audited component" style={{maxWidth:'850px',margin:'auto'}}>{body}</main>
  {caseId==='activity-stale'&&<button type="button" onClick={()=>setNotice({...notice,dispositionOccurrence:'two',occurrences:2})}>Fixture: newer failure arrives</button>}
  {caseId==='schedule-create-unknown'&&<button type="button" onClick={()=>setScheduleMount(value=>value+1)}>Fixture: reopen schedule panel</button>}
 </div>;
}
createRoot(document.getElementById('fixture')).render(<App/>);