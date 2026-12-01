// Production standalone consumers; deterministic in-memory peers, never host APIs.
// "Accepted" below records literal fixture state only: no runtime, worker, tool,
// scheduler, checkout, machine, allocation or teardown is created.
import React,{useState,useRef,useCallback} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {TaskContinuity} from '../../src/task-continuity.jsx';
import {RuntimeSettings} from '../../src/runtime-settings.jsx';
import {CapacityControls} from '../../src/capacity.jsx';
import {ArtifactRuntime} from '../../src/artifact-runtime.jsx';
import {ModuleSettings} from '../../src/bundles.jsx';
import {WorktreeControls} from '../../src/worktrees.jsx';
import {PortabilityControls} from '../../src/portability.jsx';
import {ScheduleControls} from '../../src/schedules.jsx';
import {AutomationHub} from '../../src/automation-hub.jsx';
import {WorkerRetentionSettings} from '../../src/worker-retention.jsx';
import {TaskStorage} from '../../src/workspace-task-storage.jsx';
import {TaskEnvironments} from '../../src/workspace-test-environments.jsx';
import {TestRunnerSettings} from '../../src/test-runner-settings.jsx';
import {TestRunnerBackendLimits} from '../../src/test-runner-backend-limits.jsx';
import {CoordinationPanel} from '../../src/coordination.jsx';
import {AssignmentControls} from '../../src/assignment-controls.jsx';
import {AssignmentTaskList} from '../../src/assignment-task-list.jsx';
import {IntegrationValidation} from '../../src/integration-validation.jsx';
import {WorkspaceReview} from '../../src/workspace-review.jsx';
import {backend,environments,runner} from '../u06-capacity-fixtures.mjs';
import {sharedTask,limits,schedule} from './u13-data.mjs';

const query=new URLSearchParams(location.search),scene=query.get('scene')||'task';
const calls=[],forbidden=[],pending=[];
const ok=result=>({accepted:true,result});
const plan={session:{orchestrator:{module:'loop-inert'},context:{module:'context-inert'}},
 tools:[{module:'tool-inert',config:{label:'literal',enabled:true,limit:2}}]};
const task=()=>({id:'literal-task',revision:1,appliedRevision:1,status:'active',objective:'Literal objective',
 constraints:['Keep original evidence'],corrections:[],questionIds:[],operationIds:[],artifactRefs:[],completionEvidence:[]});
const allocation=(patch={})=>({id:'allocation',kind:'scratch-directory',label:'Literal allocation',
 path:'/literal/allocation',status:'active',revision:3,access:{status:'allowed'},...patch});
function App(){
 const [owner,setOwner]=useState('owner'),[host,setHost]=useState('literal-host'),[mounted,setMounted]=useState(true),[visit,setVisit]=useState(0),[runnerId,setRunnerId]=useState('a');
 const [runtime,setRuntime]=useState({'budget.get':{maxIterations:5,contextTokens:8192},
  'catalog.inspect':{capabilities:{goals:true,modes:true},tools:[],skills:[],agents:{}},
  'tool.invoke':{result:{output:'Literal returned output'}}});
 const [view,setView]=useState({}),[taskValue,setTask]=useState(query.get('empty')?'empty':task());
 const [management,setManagement]=useState({}),[sessionPatch,setSession]=useState({});
 const [storage,setStorage]=useState({items:query.has('populated')?[allocation()]:[],nextOffset:25});
 const [budget,setBudget]=useState({revision:1,enabled:false,maxTotalTokens:null,maxCostUsd:null,warningFraction:.8,unknownPolicy:'pause',includeEstimatedCost:false});
 const [capacityTick,setTick]=useState(0),[policy,setPolicy]=useState({max_warm_workers:32,idle_timeout_hours:12});
 const [assignment,setAssignment]=useState({revision:1,status:'active',members:{owner:{status:'bound'},helper:{status:'bound'}},limits:{...limits}});
 const [tasks,setTasks]=useState([sharedTask('first')]);
 const [schedules,setSchedules]=useState([schedule('owner','saved')]);
 const [env,setEnv]=useState(environments()),[runners,setRunners]=useState({revision:1,runners:[runner()],enrollments:[]});
 const requests=useRef([
  {requestId:'queued',senderSessionId:'owner',target:{sessionId:'peer-0'},messageId:'submitted',delivery:'queued'},
  {requestId:'admitted',senderSessionId:'owner',target:{sessionId:'peer-1'},messageId:'submitted',delivery:'accepted',
   response:{status:'sealed',kind:'defer',outcome:'deferred',responseRevision:2,text:'Literal report',terminalMessageId:'terminal',
    references:['literal.txt@sha256:'+'a'.repeat(64)],artifacts:[{reference:'literal.txt@sha256:'+'a'.repeat(64),status:'retained',outputId:'literal-output'}],artifactVerification:'verified'}}
 ]);
 const options=React.useRef({fail:null,defer:null,result:null,absent:false,readOnly:false,suppressTask:false});
 const session={id:owner,title:'Literal owner',status:'idle',workspace:'/literal',workingDirectory:'/literal',
  executionRevision:1,interruptionRevision:0,bundle:'literal',task:taskValue==='empty'?null:taskValue,
  configuration:{plan},schedules,nextMessageImpact:{inputTokens:4096},
  execution:{detailsDeferred:true,segments:[{id:'literal',detailRevision:capacityTick}],aggregateUsage:{calls:capacityTick}},
  worktrees:[{id:'copy',revision:3,path:'/literal/copy',status:'ready',owned:true}],
  worktreeInspection:{repository:{root:'/literal',sourceRevision:'literal-source',dirty:false}},
  ...sessionPatch};
 const state={client:{id:'literal-client',hostInstanceId:host},sessions:[session],selectedSessionId:owner,
  view,management,runtime:{retention:options.current.absent?null:policy},runtimeControl:{[owner]:runtime},
  portability:{receipts:[]}};
 const capacity=args=>({budget,observedAt:1900000000,admission:{state:'allowed',reasons:[],warnings:[]},
  usage:{calls:2,metrics:{},providers:[],offset:args.offset||0,receiptCount:26,
   receipts:[{id:args.offset?'receipt-page-two':'receipt-page-one'}],nextOffset:args.offset?null:25}});
 const snapshot=()=>({status:options.current.absent?'unavailable':'available',task:taskValue==='empty'?null:taskValue,
  historyRef:{action:'task.history',args:{sessionId:owner}},continuity:{supported:false,status:'not_observed_cold'}});
 async function execute(action,args,meta){
  if(options.current.result&&(!options.current.resultAction||options.current.resultAction===action))return options.current.result;
  if(action==='view.update'){setView(v=>({...v,...args.patch}));return {accepted:true}}
  if(action==='task.get')return ok(snapshot());
  if(['task.create','task.update','task.pause','task.resume','task.block','task.complete'].includes(action)){
   const current=taskValue==='empty'?null:taskValue;
   if(args.expectedRevision!==(current?.revision||0))return {accepted:false,error:'Literal task revision conflict'};
   const next={...(current||task()),revision:(current?.revision||0)+1,appliedRevision:(current?.revision||0)+1,
    ...(action==='task.create'?{objective:args.objective,constraints:args.constraints}:{}),
    ...(action==='task.update'?{corrections:[...(current?.corrections||[]),{text:args.correction}]}:{}),
    ...(action==='task.pause'?{status:'paused'}:{}),...(action==='task.resume'?{status:'active'}:{}),
    ...(action==='task.block'?{status:'blocked',blockedReason:args.reason}:{}),
    ...(action==='task.complete'?{status:'completed',completionEvidence:args.evidence}:{})};
   setTask(next);return ok({...snapshot(),task:next,snapshotIsCurrent:true});
  }
  if(action==='runtime.control'){
   if(args.operation==='context.clear'){setRuntime(v=>({...v,'usage.inspect':{calls:0,messages:0,contextCharacters:0}}));return ok({cleared:true})}
   if(args.operation==='tool.invoke')return ok({output:'Inert tool result'});
   if(['catalog.inspect','budget.get','usage.inspect','native.status','goals.get','mode.list'].includes(args.operation))return ok(runtime[args.operation]||{});
   throw Error('Unexpected literal runtime operation '+args.operation);
  }
  if(action==='runtime.dependencies')return ok({host:{status:'available',python:{version:'literal 3.13',path:'/literal/python',packages:[{name:'literal-package',version:'1',importStatus:args.verifyImports?'failed':undefined}]},executables:{node:{status:'missing',reason:'Not installed in literal environment'}}},session:{status:'unavailable',reason:'No literal worker'}});
  if(action==='capacity.read')return ok(capacity(args));
  if(action==='capacity.set'){setBudget(b=>({...b,...args,revision:b.revision+1}));return ok({...capacity(args),budget:{...budget,...args,revision:budget.revision+1}})}
  if(action==='capacity.quota')return ok({providers:[{provider:'literal',status:'unsupported'}]});
  if(action==='configuration.inspect'){setSession(v=>({...v,configuration:{plan}}));return ok({plan})}
  if(action==='configuration.apply'){setSession(v=>({...v,configurationBusy:true,pendingConfiguration:{operationId:meta.id||'literal-config',revision:1,phase:'unknown'}}));return {accepted:false,error:'Literal apply response unreadable',unconfirmed:true}}
  if(action==='configuration.operation.read')return ok({sessionId:owner,operationId:args.operationId||'literal-config',
   revision:session.pendingConfiguration?.revision||1,state:{phase:'unknown'},recovery:{canResume:false,canReconcile:false}});
  if(action==='bundle.save')return ok({name:args.name,description:args.description});
  if(action==='worktree.check')return ok({displayState:'needs_recovery',phase:'needs_recovery',detail:'Original literal move remains unknown'});
  if(['worktree.handoff','worktree.archive','worktree.restore','worktree.remove'].includes(action))return {accepted:false,error:'Literal checkout change refused; nothing moved'};
  if(action==='portability.inspect')return ok({host:{label:'Literal source'},peers:{peer:{label:'Literal peer'}},receipts:[]});
  if(action==='portability.export')return {accepted:false,error:'Literal source changed; export refused'};
  if(action==='runtime.retention.update'){setPolicy(p=>({...p,...args.patch}));return {accepted:true}}
  if(action==='workspace.resources.read')return ok(args.offset?{items:[allocation({id:'page-two',label:'Page two',status:'retired'})],nextOffset:null}:storage);
  if(action==='workspace.resources.provision'){
   const item=allocation({id:meta.id,kind:args.kind,label:args.label||args.kind});
   setStorage(v=>({items:[...v.items,item],nextOffset:null}));return ok(item);
  }
  if(action==='workspace.resources.retire'){setStorage(v=>({...v,items:v.items.map(i=>i.id===args.id?{...i,status:'retired',revision:i.revision+1}:i)}));return ok({status:'retired'})}
  if(action==='schedule.list')return ok({items:schedules});
  if(action==='schedule.preview')return ok({binding:{...args,newTaskConfiguration:args.destination==='new_task'?{workspace:session.workspace,bundle:session.bundle,selection:{model:'literal'}}:undefined},previewHash:'literal-preview',occurrences:[{utc:'2030-01-01T09:00:00Z',dueAt:1893488400}],daylightSaving:'Supplied literal occurrence, not a timing engine.'});
  if(action==='schedule.create')return {accepted:false,error:'Literal create ACK lost',unconfirmed:true};
  if(['schedule.pause','schedule.cancel','schedule.reconcile'].includes(action)){
   setSchedules(rows=>rows.map(r=>r.id===args.id?{...r,status:action==='schedule.pause'?'paused':action==='schedule.cancel'?'cancelled':r.status,revision:r.revision+1}:r));return ok({});
  }
  if(action==='schedule.update')throw Error('Literal update response unreadable; future runs unconfirmed');
  if(action==='schedule.overview')return ok({items:[{...schedule(options.current.foreign?'foreign':owner,'hub'),destination:'new_task',owner:{title:options.current.foreign?'Foreign literal owner':'Literal owner'},nextDue:1900000000,displayState:'owner_stopped',status:'needs_review'}],total:1,offset:0,hasMore:false});
  if(action==='schedule.repairPreview')return ok({scheduleRevision:1,previewHash:'literal-repair',requiresStopAcknowledgement:true,binding:{prompt:'Literal',destination:'new_task',newTaskConfiguration:{workspace:'/literal'},newTaskTitle:'Literal result',newTaskMaxTurns:2,spec:{kind:'daily',timezone:'UTC',localTime:'09:00'}},occurrences:[{utc:'2030-01-01T09:00:00Z',dueAt:1893488400}]});
  if(action==='schedule.repairResume')return {accepted:false,error:'Literal preview is stale'};
  if(action==='session.select')return {accepted:false,error:'Literal navigation refused'};
  if(action==='workspace.environments.read')return ok(env);
  if(['workspace.environments.setup','workspace.environments.setup.reconcile','workspace.environments.setup.cleanup',
   'workspace.environments.exportArtifacts','workspace.environments.finishCleanup','workspace.environments.remove'].includes(action))return ok({request:{state:'completed'}});
  if(action==='workspace.tests.submit'){setEnv(v=>({...v,checks:[{id:'check-literal',status:'queued',check:{state:'accepted'}}]}));return ok({request:{state:'accepted'}})}
  if(action==='workspace.tests.cancel'){setEnv(v=>({...v,checks:v.checks.map(c=>({...c,status:'cancelled'}))}));return ok({})}
  if(action==='workspace.environments.removal.list')return ok({version:1,sessionId:owner,id:args.id,revision:args.expectedRevision,
   items:Array.from({length:args.offset?1:20},(_,i)=>({originalRequestId:'removal-'+((args.offset||0)+i),binding:'resource',state:'outcome_unknown'})),nextOffset:args.offset?null:20});
  if(action==='workspace.environments.removal.read')return ok({version:1,sessionId:owner,id:args.id,revision:args.expectedRevision,
   original:{requestId:args.originalRequestId,state:'outcome_unknown'},status:'held',code:'original_binding_unverified',
   executor:'unobserved',physical:'not_observed',continuationAvailable:false,riskDecisionAvailable:false,verification:{status:'unverified'}});
  if(action==='workspace.tests.result')return ok({operation:{state:'outcome_unknown'},text:'Literal output',nextOffset:null});
  if(action==='testing.runners.read')return ok(runners);
  if(action==='testing.runners.capacity.read')return ok(backend(args.id));
  if(action==='testing.runners.machine.read')return ok({supported:false,reason:'No literal machine observation'});
  if(action==='testing.runners.capacity.save')return ok({...backend(args.id),limits:args.limits});
  if(action==='testing.runners.enable'){setRunners(v=>({...v,revision:v.revision+1,runners:v.runners.map(r=>({...r,enabled:args.enabled}))}));return ok({...runners,revision:runners.revision+1,runners:runners.runners.map(r=>({...r,enabled:args.enabled}))})}
  if(action==='testing.runners.enrollment.cancel'){setRunners(v=>({...v,enrollments:[]}));return ok({...runners,enrollments:[]})}
  if(action==='testing.runners.register')return {accepted:false,error:'Literal saved SSH connection unavailable'};
  if(action==='coordination.context')return ok({workspace:options.current.absent?'/wrong':'/literal',requests:requests.current,awareness:{own:{sessionId:owner,executionRevision:1,executionDirectory:'/literal',intent:{revision:1,paths:[],pathCount:0}},peers:[]},writeIntent:{sessionId:owner,revision:1,paths:[],pathCount:0}});
  if(action==='coordination.list')return ok({items:Array.from({length:10},(_,i)=>({target:{sessionId:'peer-'+i},title:'Literal peer '+i,kind:'root',status:'idle',canFollowup:true,canInterrupt:true})),truncated:true,nextOffset:null});
  if(action==='coordination.wait')return ok({targets:[],errors:[{error:'Literal watch target unavailable'}]});
  if(action==='coordination.recap')return ok({changes:[{id:'literal-change',label:'Literal recap',status:'active'}],nextCursor:args.cursor?'cursor-two':'cursor-one',cursorStatus:args.cursor?'continued':'reset',remainingChanges:args.cursor?0:1});
  if(action==='coordination.diagnostics')return ok({phases:[{name:'literal',duration:1}]});
  if(action==='coordination.cancel'){requests.current=requests.current.map(r=>r.requestId===args.requestId?{...r,cancellation:{detail:'Literal cancellation requested'}}:r);return {accepted:true}}
  if(action==='coordination.followup')return {accepted:true,delivery:'unknown'};
  if(action==='coordination.interrupt')return {accepted:true,delivery:'accepted'};
  if(action==='coordination.result')return ok({receipt:requests.current.find(r=>r.requestId===args.requestId),revisions:[{responseRevision:1,outcome:'deferred',text:'Earlier literal reply',artifacts:[{reference:'earlier.txt@sha256:'+'b'.repeat(64),status:'retained',outputId:'earlier-output'}]}]});
  if(action==='coordination.read')return ok({message:{role:'assistant',sessionId:args.sessionId,text:'Literal exact message '+args.messageId,truncated:true}});
  if(action==='canvas.openFile')return {accepted:true,result:{status:'unavailable',message:'Literal file unavailable'}};
  if(action==='coordination.review')return ok({sessionId:owner,workspace:options.current.absent?'/wrong':'/literal',
   items:[{sessionId:owner,title:'Literal owner',status:'idle'}],nextAfter:null,capturedAt:1900000000,
   claims:{status:'unassigned',items:[],total:0},sourceObservations:[],installedApp:{serverVersion:'literal',frontend:{id:'literal-client',version:'literal'}}});
  if(action==='runtime.provenance')return ok({status:'unavailable',reason:'No literal worker observation'});
  if(action==='assignment.read')return ok({assignment:assignment.absent?null:{id:'literal-assignment',ownerSessionId:owner,...assignment},usage:{calls:0,metrics:{}},inFlightCalls:0});
  if(['assignment.start','assignment.stop','assignment.resume'].includes(action)){
   setAssignment(v=>({...v,revision:v.revision+1,status:action==='assignment.stop'?'stopped':'active',absent:false}));return ok({});
  }
  if(action==='assignment.tasks.list')return ok({assignmentId:'literal-assignment',assignmentRevision:assignment.revision,assignmentStatus:'active',version:'v'+assignment.revision,canManage:true,members:[{sessionId:owner,label:'This chat'},{sessionId:'helper',label:'Helper'}],tasks,nextAfter:null});
  if(action==='assignment.tasks.wait')return new Promise((resolve,reject)=>meta.signal?.addEventListener('abort',()=>reject(Error('Literal observation ended')),{once:true}));
  if(action==='assignment.tasks.read')return ok({assignmentId:'literal-assignment',assignmentRevision:assignment.revision,
   task:tasks.find(t=>t.id===args.taskId),dependencies:[]});
  if(action.startsWith('assignment.tasks.')){
   const verb=action.split('.').at(-1);
   if(['create','update'].includes(verb)){
    if((args.dependsOn||[]).includes('cycle'))throw Object.assign(Error('Literal prerequisite cycle'),{status:409});
    const prior=verb==='create'?sharedTask('new'):tasks.find(t=>t.id===args.taskId);
    const next={...prior,...args,id:prior.id,revision:prior.revision+1};
    setTasks(v=>verb==='create'?[...v,next]:v.map(t=>t.id===next.id?next:t));return ok({task:next});
   }
   if(['claim','release','reassign','cancel','complete'].includes(verb)){
    const prior=tasks.find(t=>t.id===args.taskId),next={...prior,revision:prior.revision+1,
     claim:verb==='release'?null:verb==='claim'||verb==='reassign'?{id:'claim-literal',sessionId:args.holderSessionId||owner,status:'current'}:prior.claim,
     status:verb==='cancel'?'cancelled':verb==='complete'?'completed':prior.status};
    setTasks(v=>v.map(t=>t.id===next.id?next:t));return ok({task:next});
   }
  }
  if(action==='integration.list')return ok({items:[],nextBefore:null});
  if(action==='integration.validate'){
   if(args.timeout<1||args.timeout>3600)throw Error('Literal timeout outside advertised1..3600');
   return ok({id:meta.id,captureId:args.captureId,kind:'validation',repositoryPath:args.repositoryPath,command:args.command,phase:'failed',operation:{returncode:1}});
  }
  if(action==='integration.collect')throw Error('Literal collection response lost; no command executed');
  forbidden.push(action);throw Error('Runtime55 forbids unexpected '+action);
 }
 const executeRef=useRef(execute);executeRef.current=execute;
 const dispatch=useCallback(async(action,args={},meta={})=>{
  // Selected strict request boundaries copied from the pinned producer's
  // task_continuity.definitions / task_resources.definitions, never fetched.
  const taskKeys={
   'task.get':['sessionId','sourceInputId'],
   'task.create':['sessionId','expectedRevision','expectedTaskId','objective','constraints','correction','questionIds','operationIds','artifactRefs','maxTurns'],
   'task.update':['sessionId','expectedRevision','expectedTaskId','objective','constraints','correction','questionIds','operationIds','artifactRefs','maxTurns'],
   'task.pause':['sessionId','expectedRevision','expectedTaskId'],
   'task.resume':['sessionId','expectedRevision','expectedTaskId'],
   'task.block':['sessionId','expectedRevision','expectedTaskId','reason'],
   'task.complete':['sessionId','expectedRevision','expectedTaskId','condition','evidence']
  };
  const storageKeys={
   'workspace.resources.provision':['workspaceId','sessionId','kind','label'],
   'workspace.resources.read':['workspaceId','sessionId','id','offset','limit'],
   'workspace.resources.retire':['workspaceId','sessionId','id','expectedRevision']
  };
  const keys=taskKeys[action]||storageKeys[action];
  if(keys){
   if(typeof args.sessionId!=='string'||!args.sessionId||Object.keys(args).some(k=>!keys.includes(k)))throw Error('Literal strict SDK scope/unknown field: '+action);
   if(action.startsWith('workspace.resources.')&&typeof args.workspaceId!=='string')throw Error('Literal strict SDK workspace missing');
   if(action.startsWith('task.')&&action!=='task.get'&&(!Number.isInteger(args.expectedRevision)||args.expectedRevision<0))throw Error('Literal strict SDK task revision');
   if(action==='workspace.resources.read'&&args.limit!=null&&(!Number.isInteger(args.limit)||args.limit<1||args.limit>32))throw Error('Literal strict SDK read limit');
   if(action==='workspace.resources.provision'&&(!['scratch-directory','browser-profile','sqlite-database'].includes(args.kind)||typeof args.label!=='string'||args.label.length>120))throw Error('Literal strict SDK allocation input');
  }
  const call={action,args:structuredClone(args),id:meta.id||null};calls.push(call);
  if(options.current.defer===action)return new Promise((resolve,reject)=>pending.push({resolve,reject,action,args,meta}));
  if(options.current.fail===action){
   const error='Literal response lost for '+action;
   // RuntimeSettings deliberately delegates ordinary management errors to App.
   // Model that caller contract, not an unhandled-rejection pseudo failure.
   if(action==='runtime.control'){setManagement({error});return {accepted:false,error}}
   throw Error(error);
  }
  return executeRef.current(action,args,meta);
 },[]);
 window.runtime55={calls,forbidden,pending,options:options.current,remount:()=>{
   // Commit the empty subtree before constructing its replacement. A timer
   // alone can batch both transitions and never exercise unmount cleanup.
   flushSync(()=>setMounted(false));
   if(document.querySelector('main[aria-label="Runtime55 consumer"]')?.childElementCount)throw Error('Fixture unmount did not commit');
   flushSync(()=>{setVisit(n=>n+1);setMounted(true)});
  },
  owner:()=>setOwner(v=>v==='owner'?'other':'owner'),host:()=>setHost(v=>v+'-new'),
  task:setTask,session:setSession,budget:setBudget,tick:()=>setTick(n=>n+1),runner:setRunnerId,
  runtime:patch=>setRuntime(v=>({...v,...patch})),management:setManagement,storage:setStorage,
  assignment:patch=>setAssignment(v=>({...v,...patch})),tasks:setTasks,schedules:setSchedules,env:setEnv,runners:setRunners,
  render:()=>setVisit(n=>n+1),settle:async(result)=>{const p=pending.shift();if(result?.throw)p.reject(Error(result.throw));else p.resolve(result||await executeRef.current(p.action,p.args,p.meta))}};
 let body;
 if(scene==='task')body=<TaskContinuity state={state} session={{id:owner}} act={dispatch}/>;
 if(scene==='capacity')body=<CapacityControls key={owner} session={session} act={dispatch} readOnly={options.current.readOnly}/>;
 if(scene==='runtime')body=<RuntimeSettings state={state} session={session} act={dispatch} group={query.get('group')||'tools'}/>;
 if(scene==='dependencies')body=<ArtifactRuntime sessionId={owner} act={dispatch}/>;
 if(scene==='module')body=<ModuleSettings state={state} session={session} act={dispatch}/>;
 if(scene==='worktree')body=<WorktreeControls session={session} act={dispatch}/>;
 if(scene==='portability')body=<PortabilityControls state={state} session={session} act={dispatch}/>;
 if(scene==='schedules')body=<ScheduleControls session={session} act={dispatch}/>;
 if(scene==='hub')body=<AutomationHub state={state} dispatch={dispatch} isCurrent={id=>id===owner}/>;
 if(scene==='retention')body=<WorkerRetentionSettings state={state} act={dispatch}/>;
 if(scene==='storage')body=<TaskStorage key={owner+visit} workspaceId="workspace" sessionId={owner} initial={storage} act={dispatch} active readOnly={options.current.readOnly}/>;
 if(scene==='environments')body=<TaskEnvironments workspaceId="workspace" sessionId={owner} act={dispatch} active/>;
 if(scene==='runners')body=<TestRunnerSettings act={dispatch}/>;
 if(scene==='runner-limits')body=<TestRunnerBackendLimits id={runnerId} name={'Literal '+runnerId} act={dispatch}/>;
 if(scene==='coordination')body=<CoordinationPanel sessionId={owner} dispatch={dispatch} expectedWorkspace="/literal"/>;
 if(scene==='assignment')body=<AssignmentControls sessionId={owner} dispatch={dispatch}/>;
 if(scene==='tasks')body=<AssignmentTaskList sessionId={owner} dispatch={dispatch}/>;
 if(scene==='integration')body=<IntegrationValidation candidate={{id:'literal-candidate',kind:'capture',repositories:[{repositoryPath:'/literal',sourceRevision:'literal'}]}} session={session} act={dispatch}/>;
 if(scene==='review')body=<WorkspaceReview sessionId={owner} dispatch={dispatch} workspace="/literal" onOpenChat={async()=>({accepted:false,error:'Literal navigation refused'})}/>;
 return <div id="amp-one" data-theme-scheme="light" data-interface-detail="standard"><h1>Inert Runtime55 standalone consumers</h1><main aria-label="Runtime55 consumer" data-fixture-owner={owner} data-fixture-host={host} data-fixture-visit={visit} data-fixture-mounted={mounted}>{mounted&&body}</main></div>;
}
createRoot(document.getElementById('fixture')).render(<App/>);