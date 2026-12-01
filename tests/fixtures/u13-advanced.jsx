// Actual production components with an in-memory peer. No host connection.
import React,{useCallback,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {SharedWorkBrowser} from '../../src/shared-work-browser.jsx';
import {TaskContinuity} from '../../src/task-continuity.jsx';
import {AssignmentControls} from '../../src/assignment-controls.jsx';
import {AssignmentTaskList} from '../../src/assignment-task-list.jsx';
import {ScheduleControls} from '../../src/schedules.jsx';
import {limits,objective,source,work,event,sharedTask,schedule} from './u13-data.mjs';
import '../../src/base.css';
import '../../src/reference.css';
const caseId=new URLSearchParams(location.search).get('case')||'work-populated';
window.u13Calls=[];window.u13Writes=[];
const ok=result=>({accepted:true,result});
function App(){
 const [owner,setOwner]=useState('owner'),[,render]=useState(0);
 const data=useRef({revision:3,status:caseId==='assignment-detach'?'stopped':'active',detached:false,limits:{...limits},members:{owner:{status:'bound'},helper:{status:'bound'}},integration:null,readCount:0,claimed:false,history:[{id:'original-membership',kind:'created'}],usage:{calls:7,tokens:234,costUsd:.12}});
 window.u13RetainedLedger=data.current;
 const dispatch=useCallback(async(action,args={},meta={})=>{
  window.u13Calls.push({action,args,id:meta.id||null});
  const d=data.current;
  if(action.endsWith('.wait'))return new Promise((resolve,reject)=>meta.signal?.addEventListener('abort',()=>reject(Error('Observation ended')),{once:true}));
  if(action==='workspace.work.list')return ok({workspaceId:'workspace',version:4,observationVersion:'b'.repeat(64),total:2,items:[{...work,...(args.after?{id:'work-2',title:'Second page promise'}:{})}],nextAfter:args.after?null:'work-page-2',truncated:!args.after,observedAt:1});
  if(action==='workspace.work.read'){
   if(caseId==='work-stale'&&++d.readCount>1)return ok({item:{...work,revision:2},originalSource:source});
   return ok({item:work,originalSource:args.sourceOffset?{...source,offset:25,text:' End of original source.',truncated:false,nextOffset:null}:source});
  }
  if(action==='workspace.work.history')return ok({items:[caseId==='work-hostile'?{...event(),sourceRef:{action:'schedule.create',args:{workspaceId:'workspace',id:'work-1',sourceId:'bad'}}}:event(args.after?'event-2':'event-1')],snapshotEventCount:caseId==='work-history-stale'&&args.after?3:2,currentEventCount:3,snapshotIsCurrent:false,nextAfter:args.after?null:'history-2'});
  if(action==='workspace.work.event')return ok({event:event(args.eventId)});
  if(action==='workspace.work.source')return ok({source:{...source,offset:args.offset||0,text:args.offset?' End of correction.':'Correction source part one.',truncated:!args.offset,nextOffset:args.offset?null:25}});
  if(action==='workspace.work.coverage')return ok({observedInputs:3,unreviewedInputs:1,historicalCoverage:'incomplete',detail:'Not a missing task count.',items:[],nextAfter:null});
  if(action==='task.get')return ok({status:'available',task:{id:'cold-task',revision:3,appliedRevision:2,status:'paused',objective:null,constraints:null,corrections:[],completionEvidence:[],questionIds:[],operationIds:[],artifactRefs:[]},detailRequired:true,detailRefs:['objective','constraints'].map(field=>({action:'task.detail',args:{sessionId:owner,taskId:'cold-task',expectedRevision:3,field}})),continuity:{status:'not_observed_cold',supported:false}});
  if(action==='task.detail'){
   const text=args.field==='objective'?objective:JSON.stringify(['Keep retained evidence 🧭','Never run a producer']);
   const chars=Array.from(text),end=Math.min(args.offset+args.limit,chars.length);
   return ok({taskId:args.taskId,revision:3,field:args.field,historyRevision:null,offset:args.offset,total:chars.length+(caseId==='task-bad-page'&&args.offset?1:0),sha256:'c'.repeat(64),text:chars.slice(args.offset,end).join(''),truncated:end<chars.length,nextOffset:end<chars.length?end:null});
  }
  if(action==='assignment.read')return ok({assignment:d.detached?null:{id:'assignment-'+args.sessionId,ownerSessionId:args.sessionId,revision:d.revision,status:d.status,limits:d.limits,members:d.members,integration:d.integration},usage:{calls:d.usage.calls,metrics:{grossTotalTokens:{value:d.usage.tokens,status:'known'},costUsd:{value:d.usage.costUsd,status:'estimated'}},coverage:'Finite totals, not full pricing.'},inFlightCalls:0,enforcement:'Supported calls only.'});
  if(action==='coordination.context')return ok({workspace:'/inert'});
  if(action==='coordination.list')return ok({items:[{title:args.offset?'Page two peer':'Eligible peer',target:{sessionId:'peer'}},{title:'Ineligible peer',target:{sessionId:'busy-peer'}}],nextOffset:args.offset?null:20});
  if(action==='assignment.adoption')return ok({sessionId:caseId==='adoption-mismatch'?'wrong-peer':args.targetSessionId,eligible:args.targetSessionId!=='busy-peer',revision:'peer-revision',assignmentRevision:d.revision,effect:'Adds responsibility only.',reason:args.targetSessionId==='busy-peer'?'Current work has not settled.':''});
  if(action==='assignment.tasks.list'){
   const all=Array.from({length:10},(_,i)=>sharedTask('task-'+(i+1))),offset=args.after?8:0;
   const tasks=args.view==='history'?[{...sharedTask(),status:'completed',completion:{report:'Owner report only',reportedBy:'helper',references:['inert:result']}}]:all.slice(offset,offset+8).map(t=>d.claimed&&t.id==='task-1'?{...t,claim:{id:'peer-claim',sessionId:'helper',status:'current'}}:t);
   return ok({assignmentId:'assignment-'+owner,assignmentRevision:d.revision,assignmentStatus:'active',version:'v'+d.revision,canManage:true,members:[{sessionId:owner,label:'This chat'},{sessionId:'helper',label:'Helper'}],tasks,nextAfter:args.view!=='history'&&!offset?'tasks-8':null});
  }
  if(action==='assignment.tasks.read')return ok({assignmentId:'assignment-'+owner,assignmentRevision:d.revision,task:{...sharedTask(args.taskId),...(caseId==='tasks-history'?{status:'completed',completion:{report:'Owner report only',reportedBy:'helper',references:['inert:result']}}:{})},dependencies:[{id:'absent',available:false}]});
  if(action==='assignment.tasks.claim'){d.claimed=true;d.revision++;throw Object.assign(Error('Claim conflict; another member now holds responsibility.'),{status:409,accepted:false,requestPath:'/api/actions'})}
  if(action==='schedule.list')return ok({items:[]});
  if(action==='schedule.preview'){
   if(args.spec.timezone==='Invalid/Zone')throw Error('Timezone is unavailable. Use an IANA timezone.');
   if(args.spec.intervalSeconds<=0)throw Error('Interval must be at least 60 seconds.');
   return ok({binding:args,previewHash:'inert-dst-review',daylightSaving:'Repeated local times run once; nonexistent local times are skipped.',occurrences:[{utc:'2030-11-03T05:30:00Z',dueAt:Date.parse('2030-11-03T05:30:00Z')/1000}]});
  }
  const allowed=['assignment.set','assignment.integration','assignment.retire','assignment.detach','assignment.adopt'];
  if(!allowed.includes(action))throw Error('Fixture refuses effect '+action);
  if(args.sessionId!==owner||args.expectedRevision!==d.revision||d.detached)throw Object.assign(Error('Fixture assignment binding or revision conflict.'),{accepted:false,status:409,requestPath:'/api/actions'});
  // Mirrors immutable 0f6 assignments.py: owner detach requires stopped state;
  // detach removes the current relationship, not history/accounting records.
  if(action==='assignment.detach'&&d.status!=='stopped')throw Object.assign(Error('Stop the assignment before its owner detaches.'),{accepted:false,status:409,requestPath:'/api/actions'});
  window.u13Writes.push({action,args,id:meta.id});d.revision++;
  if(action==='assignment.set')d.limits={...args};
  if(action==='assignment.integration')d.integration={responsibleSessionId:args.responsibleSessionId};
  if(action==='assignment.retire')d.members={...d.members,helper:{status:'retired'}};
  if(action==='assignment.adopt')d.members={...d.members,[args.targetSessionId]:{status:'bound'}};
  if(action==='assignment.detach'){d.members={...d.members,[owner]:{status:'detached'}};d.detached=true;d.history.push({id:meta.id,kind:'detached',sessionId:owner,revision:d.revision})}
  return ok({});
 },[owner]);
 const stateSchedules=['active','paused','needs_review','cancelled'].map((status,i)=>({...schedule(i===1?'other-owner':owner,'s'+i,status),runs:['completed','failed','unknown','abandoned'].map((phase,j)=>({id:'r'+i+j,revision:1,phase,dueAt:1,detail:'Inert occurrence '+phase,report:{source:'agent_report',detail:'Not independent proof'}}))}));
 const readySchedules=[schedule(owner,'own-ready'),schedule('other-owner','foreign-ready')];
 const session={id:owner,title:'Owner '+owner,workspace:'/inert/'+owner,task:{id:'task',revision:1},schedules:caseId==='schedule-states'?[...stateSchedules,...readySchedules]:[]};
 let body;
 if(caseId.startsWith('work-'))body=<SharedWorkBrowser workspace={{id:'workspace',path:'/inert'}} clientId="u13" hostInstanceId="u13" dispatch={dispatch} onOpenChat={async()=>({accepted:false,error:'Navigation cancelled; current view kept.'})}/>;
 else if(caseId.startsWith('task-'))body=<TaskContinuity state={{client:{hostInstanceId:'u13'}}} session={{id:owner}} act={dispatch}/>;
 else if(caseId.startsWith('tasks-'))body=<AssignmentTaskList sessionId={owner} dispatch={dispatch}/>;
 else if(caseId.startsWith('schedule-'))body=<ScheduleControls session={session} act={dispatch}/>;
 else body=<AssignmentControls sessionId={owner} dispatch={dispatch} memberLabels={{helper:'Helper'}}/>;
 return <div id="amp-one" data-interface-detail={new URLSearchParams(location.search).get('detail')||'standard'} data-density="comfortable" style={{display:'block',minHeight:'100vh',padding:16,boxSizing:'border-box'}}>
  <p>U13 isolated real components; inert receipts only.</p><button onClick={()=>{setOwner(owner==='owner'?'other-owner':'owner');render(n=>n+1)}}>Fixture: switch owner</button>
  <main aria-label="U13 component" style={{maxWidth:900,margin:'auto'}}>{body}</main>
 </div>;
}
createRoot(document.getElementById('fixture')).render(<App/>);