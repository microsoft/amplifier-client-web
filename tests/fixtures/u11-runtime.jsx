// Actual production components; every producer below is inert and fail-closed.
// No host API, provider, worktree, transfer, retention service or scheduler exists.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {RuntimeSettings} from '../../src/runtime-settings.jsx';
import {CapacityControls} from '../../src/capacity.jsx';
import {ModuleSettings} from '../../src/bundles.jsx';
import {WorktreeControls} from '../../src/worktrees.jsx';
import {PortabilityControls} from '../../src/portability.jsx';
import {WorkerRetentionSettings} from '../../src/worker-retention.jsx';
import {AutomationHub} from '../../src/automation-hub.jsx';
import '../../src/base.css';
import '../../src/reference.css';

const scenario=new URLSearchParams(location.search).get('case')||'goal';
const id='u11-inert',home='/synthetic/u11';
const plan={session:{orchestrator:{module:'loop-inert'},context:{module:'context-inert'}},
 tools:[{module:'tool-inert',config:{label:'inert',enabled:true,limit:2,options:['read'],api_key:'${ENV_ONLY}'}}]};
const tool={name:'inert.echo',description:'Inert schema producer; never runs tool code.',
 inputSchema:{type:'object',properties:{text:{type:'string'}},required:['text'],additionalProperties:false}};
const move={id:'move-inert',revision:2,source:home,target:home+'/copy',displayState:'needs_recovery',
 waitingFor:[],detail:'Synthetic unknown move. No folder moved.',continuation:{status:'suppressed',detail:'No input sent.'}};
const schedule=(suffix,patch={})=>({id:'inert-'+suffix,sessionId:id,revision:2,status:'active',displayState:'active',
 prompt:'Inert '+suffix,owner:{title:'Fixture owner',workspace:home},destination:'new_task',
 spec:{kind:'daily',timezone:'UTC',localTime:'09:00'},nextDue:1900000000,...patch});
const transfers=[
 {id:'prepared',sessionId:id,direction:'outgoing',phase:'prepared',revision:2},
 {id:'releasing',sessionId:id,direction:'outgoing',phase:'unknown',previousPhase:'releasing',revision:3},
 {id:'ready',sessionId:id,direction:'incoming',phase:'ready',revision:4},
 {id:'active',sessionId:id,direction:'incoming',phase:'active',revision:5,releaseCertificate:'synthetic'},
 {id:'unknown',sessionId:id,direction:'incoming',phase:'unknown',previousPhase:'staging',revision:6},
 {id:'released',sessionId:id,direction:'outgoing',phase:'released',revision:7}
];
window.u11Calls=[];
function App(){
 const [view,setView]=useState({}),[runtime,setRuntime]=useState({
  'catalog.inspect':{capabilities:{goals:scenario!=='unsupported',modes:scenario!=='unsupported'},tools:[tool],
   agents:{'inert-agent':{description:'Catalog only'}},skills:[{name:'inert-skill',description:'Catalog only'}]},
  'mode.list':{active:'safe',modes:[{name:'safe',description:'Read only'},{name:'plan',description:'Planning'}]},
  'goals.get':{goal:{condition:'Existing inert goal',turns_used:2,cap:5}},
  'budget.get':{maxIterations:5,contextTokens:8192,contextNote:'Synthetic readback.'},
  'native.status':{supported:scenario==='native-supported',model:'inert',compactAvailable:false,
   reason:'This model does not expose native compaction.',checkpoint:'retained-inert',
   receipt:{outcome:'unknown'}},
  'usage.inspect':{calls:2,messages:4,userTurns:1,contextCharacters:null}
 }),[management,setManagement]=useState({}),[sessionPatch,setSession]=useState({}),
 [actionStatus,setActionStatus]=useState({}),[policy,setPolicy]=useState({max_warm_workers:32,idle_timeout_hours:12}),
 [capacityRevision,setCapacityRevision]=useState(1),[retentionNotice,setRetentionNotice]=useState('');
 const session={id,title:'U11 fixture',workspace:home,workingDirectory:home,executionRevision:2,bundle:'inert',
  status:scenario.includes('active')?'working':'idle',
  execution:{detailsDeferred:true,segments:[{id:'a',detailRevision:capacityRevision}],aggregateUsage:{calls:capacityRevision}},
  configuration:{plan},worktreeInspection:{repositorySelection:'',repository:{root:home,branch:'fixture',dirty:true,sourceRevision:'manifest-inert',status:' M report.txt'},executionHost:{label:'Inert host'}},
  worktrees:[{id:'copy',revision:2,path:home+'/copy',source:home,status:'ready',owned:true,mode:'carry_dirty'}],
  worktreeHandoffs:scenario==='worktree-unknown'?[move]:[],
  nextMessageImpact:{inputTokens:4096,toolChangesInvalidatePrefix:true},
  ...sessionPatch};
 const state={view,management,actionStatus,runtimeControl:{[id]:runtime},selectedSessionId:id,sessions:[session],
  runtime:{retention:policy},portability:{receipts:transfers,...(scenario==='portability-unavailable'?{availability:{available:false,reason:'Transfer unavailable on this host.'}}:{})}};
 const capacity=args=>({budget:{revision:capacityRevision,enabled:false,maxTotalTokens:null,maxCostUsd:null,warningFraction:.8,unknownPolicy:'pause',includeEstimatedCost:false,...args},
  admission:{state:'paused',reasons:['Settled usage is unknown.'],warnings:['Synthetic estimate only.']},
  usage:{calls:2,metrics:{grossTotalTokens:{value:null},costUsd:{value:null}},providers:[{provider:'inert',model:'catalog-only',calls:2,metrics:{}}],
   offset:args?.offset||0,receiptCount:2,receipts:[{id:args?.offset?'receipt-2':'receipt-1',outcome:'unknown'}],nextOffset:args?.offset?null:1},observedAt:1900000000});
 async function dispatch(action,args={},meta={}){
  window.u11Calls.push({action,args,meta:{id:meta.id||null}});
  if(action==='view.update'){
   setView(old=>({...old,...args.patch,
    ...(args.patch.runtimeDraft?{runtimeDraft:{...old.runtimeDraft,...args.patch.runtimeDraft}}:{})}));
   return {accepted:true};
  }
  if(action==='runtime.control'){
   if(args.operation==='tool.invoke'){
    const error=typeof args.args.arguments.text==='string'?'Fixture permission refused. No tool executed.':'Fixture schema refused: text is required.';
    setManagement({error});return {accepted:false,error};
   }
   if(args.operation==='goals.set')setRuntime(old=>({...old,'goals.get':{goal:{condition:args.args.condition,cap:args.args.maxTurns,turns_used:0}}}));
   if(args.operation==='goals.clear')setRuntime(old=>({...old,'goals.get':{}}));
   if(args.operation==='budget.set')setRuntime(old=>({...old,'budget.get':{...old['budget.get'],...args.args}}));
   if(args.operation==='mode.set')setRuntime(old=>({...old,'mode.list':{...old['mode.list'],active:args.args.name}}));
   if(args.operation==='mode.clear')setRuntime(old=>({...old,'mode.list':{...old['mode.list'],active:null}}));
   return {accepted:true,result:runtime[args.operation]||{}};
  }
  if(action==='capacity.read')return {accepted:true,result:capacity(args)};
  if(action==='capacity.set')return {accepted:true,result:capacity({...args,revision:capacityRevision})};
  if(action==='capacity.quota')return {accepted:true,result:{providers:[{provider:'inert',status:'unsupported'},{provider:'catalog',status:'available',windows:[{remaining:null,resetAt:null}]}]}};
  if(action==='configuration.apply'){
   if(scenario==='module-refusal'){
    setActionStatus({'configuration.inspect':{phase:'error',error:'Fixture schema refused. Original plan retained.'}});
    return {accepted:false,error:'Fixture schema refused.'};
   }
   setSession(old=>({...old,configurationBusy:true,pendingConfiguration:{operationId:'inert-op',revision:1,phase:'queued'}}));
   return {accepted:true};
  }
  if(action==='configuration.cancel'){
   setSession(old=>({...old,configurationBusy:false,pendingConfiguration:{operationId:'inert-op',revision:2,phase:'cancelled'}}));
   return {accepted:true};
  }
  if(action==='configuration.operation.read')return {accepted:true,result:{sessionId:id,operationId:'inert-op',revision:session.pendingConfiguration?.revision||1,
   state:{phase:session.pendingConfiguration?.phase||'queued',effect:'none'},recovery:{canResume:false,canReconcile:false}}};
  if(action==='configuration.inspect')return {accepted:true,result:{plan}};
  if(action==='worktree.check')return {accepted:true,result:move};
  if(action==='worktree.inspect')return {accepted:true,result:session.worktreeInspection};
  if(action==='worktree.status'){
   setSession(old=>({...old,worktreeStatus:{manifest:'retained-inert',phase:'unknown',filesPreserved:true}}));return {accepted:true};
  }
  if(action==='worktree.create')return {accepted:false,error:'Fixture manifest is stale. Inspect again; no checkout created.'};
  if(action==='worktree.attach')return {accepted:false,error:'Fixture path is not a member of this repository.'};
  if(action==='portability.inspect')return {accepted:true,result:{host:{label:'Inert source'},peers:{peer:{label:'Inert destination'}},receipts:transfers}};
  if(action==='portability.stage')return {accepted:false,error:'Fixture signature verification failed. No import staged.'};
  if(action==='portability.export')return {accepted:false,error:'Fixture source revision changed. Export refused.'};
  if(action.startsWith('portability.'))return {accepted:false,error:'Fixture signed receipt refused. Ownership unchanged.'};
  if(action==='runtime.retention.update'){
   if(scenario==='retention-refusal')return {accepted:false,error:'Fixture readiness write refused. Saved limits unchanged.'};
   setPolicy(old=>({...old,...args.patch}));setRetentionNotice('Synthetic policy readback updated. No worker touched.');return {accepted:true};
  }
  if(action==='schedule.list')return {accepted:true,result:{items:[]}};
  if(action==='schedule.overview'){
   if(scenario==='hub-error')return {accepted:false,error:'Fixture schedule snapshot unavailable.'};
   if(scenario==='hub-empty')return {accepted:true,result:{items:[],total:0,offset:0,hasMore:false,readAt:1900000000}};
   const items=args.offset?[schedule('last',{status:'cancelled',displayState:'cancelled',nextDue:null})]:[
    schedule('future'),schedule('blocked',{displayState:'owner_stopped',status:'needs_review',reason:'Owner stopped; review future work.'}),
    schedule('unknown',{lastRun:{phase:'unknown',dueAt:1899999900,detail:'No replay.'}})];
   return {accepted:true,result:{items,total:31,offset:args.offset,hasMore:!args.offset,readAt:1900000000}};
  }
  if(action==='schedule.repairPreview')return {accepted:true,result:{scheduleRevision:2,previewHash:'inert-preview',requiresStopAcknowledgement:true,
   binding:{prompt:'Review inert future runs',newTaskConfiguration:{workspace:home,bundle:'inert',selection:{model:'catalog-only'}},
    newTaskTitle:'Inert result',newTaskMaxTurns:2,spec:{kind:'daily',timezone:'UTC',localTime:'09:00'},missedRunPolicy:'skip',notificationPolicy:'changes'},
   occurrences:[{utc:'2030-03-17T17:46:40Z',dueAt:1900000000}]}};
  // These components may expose other actions, but this packet cannot execute them.
  throw Error('U11 fixture forbids unexpected action: '+action);
 }
 const group=['goal','unsupported','goal-active'].includes(scenario)?'direction':scenario.startsWith('tools')?'tools':'limits';
 let component;
 if(scenario.startsWith('capacity'))component=<CapacityControls session={session} act={dispatch} readOnly={scenario==='capacity-readonly'}/>;
 else if(scenario.startsWith('module'))component=<ModuleSettings state={state} session={session} act={dispatch}/>;
 else if(scenario.startsWith('worktree'))component=<WorktreeControls session={session} act={dispatch}/>;
 else if(scenario.startsWith('portability'))component=<PortabilityControls state={state} session={session} act={dispatch}/>;
 else if(scenario.startsWith('retention'))component=<WorkerRetentionSettings state={state} act={dispatch}/>;
 else if(scenario.startsWith('hub'))component=<AutomationHub state={state} dispatch={dispatch} isCurrent={sid=>sid===id}/>;
 else component=<RuntimeSettings state={state} session={session} act={dispatch} group={group}/>;
 return <div className="a-app"><header><h1>U11 inert runtime fixture</h1><p>No actual host connected.</p>
  <button onClick={()=>setCapacityRevision(n=>n+1)}>Fixture: newer usage revision</button>
  {retentionNotice&&<p role="status">{retentionNotice}</p>}</header><main aria-label="Audited U11 component">{component}</main></div>;
}
createRoot(document.getElementById('root')).render(<App/>);