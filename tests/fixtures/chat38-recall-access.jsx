// Package B production consumers; every action terminates here before any host wire.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ChatPages} from '../../src/chat-pages';
import {ConversationError} from '../../src/conversation-controls';
import {ConfigurationRecovery} from '../../src/configuration-recovery';
import {AppReloadContext,AppReloadNotice} from '../../src/app-reload.jsx';
import {ConnectionNotice} from '../../src/connection-notice.jsx';
const root=createRoot(document.getElementById('root'));
const sid='inert-chat38-b',workspace='/fixture/chat38-b';
export const baseSession={id:sid,title:'Synthetic package B',workspace,status:'idle',interruptionRevision:4,nextMessageRevision:2};
const settings={revision:1,contribute:false,use:false,excludedSessions:[],maxCallsPerDay:1};
const memory=()=>({settings:{...settings},running:false,attempts:[],activity:null});
const coverage={status:'ready',indexed:0,total:0,errorCount:0};
const note={id:'note-b',scope:'task',revision:2,text:'Note café 😀',provenance:{origin:'explicit'},versions:[{revision:1,text:'Earlier note'},{revision:2,text:'Note café 😀'}]};
const access={revision:'r1',mode:'ask',source:'app',overrides:{app:{mode:'inherit'},workspace:{mode:'ask'},session:{mode:'inherit'}}};
function environment(){return {host:{label:'Synthetic serving host'},instanceId:'inert-host-b',platform:'fixture',python:{version:'fixture',path:'/fixture/python'},computerUsePackage:{status:'missing'}}}
function ready(session,variant){
 const native=variant==='native',shared=variant==='shared';
 const code=native?'available':variant==='missing-permission'?'permission_required':variant==='unknown'?'native_status_failed':'unsupported';
 return {schemaVersion:1,sessionId:session.id,observedAt:1,host:environment(),nativeObservation:{available:native,status:native?'available':variant==='unknown'?'error':'unavailable',code,reason:'Synthetic '+variant,nextStep:'Review the named device; this check grants nothing.'},voiceObservation:{status:shared?'source_selected':'not_shared',source:shared?{kind:'window',label:'Synthetic shared source'}:null,expiresAt:shared?100:null,browserContext:'This browser only',nextStep:'Use explicit sharing controls.'},worker:{...environment(),status:'available',mountedTools:[],modules:[],browserContext:{reason:'Browser-only fixture; no executor'},computerControl:{status:variant==='mounted'?'mounted':variant==='not_mounted'?'not_mounted':'unavailable',doctorSupported:variant==='doctor',detail:'Synthetic control state'}},nextActions:[],featureSetup:{supported:false,reason:'Fixture installs nothing'}};
}
let generation=0;
function Frame({kind,options,token}){
 const [page,setPage]=useState(options.page||'chat-memory');
 const [session,setSession]=useState({...baseSession,...options.session,...(options.allowance?{status:'error',failure:{code:'summary_work_paused',recordedAt:1,inputId:'input-b',generationId:'generation-b'}}:{})});
 const [state,setState]=useState({selectedSessionId:sid,sessions:[{...baseSession,...options.session}],view:{projectPermissionsDraft:{scope:'project'},runtimeDraft:{}},runtimeControl:{},management:{},actionStatus:{}});
 const [draft,setDraft]=useState('Private synthetic draft');
 window.current=()=>({page,session,state,draft});
 window.patchSession=patch=>setSession(old=>({...old,...patch}));
 window.patchState=patch=>setState(old=>({...old,...patch}));
 window.navigate=setPage;
 window.selectNone=()=>setSession(null);
 window.setOption=(key,value)=>{options[key]=value};
 const fail=(name)=>{if(options.refuse===name)return {accepted:false,error:'Synthetic refused '+name};if(options.unknown===name)throw Error('Synthetic result not confirmed: '+name);return null};
 async function act(name,args={},meta={}){
  const call={name,args,meta};window.calls.push(call);
  if(options.hold===name)await new Promise(done=>window.release=done);
  const failure=fail(name);if(failure){if(name==='permissions.get')setState(old=>({...old,actionStatus:{...old.actionStatus,[name]:{phase:'error',error:failure.error}}}));if(name==='runtime.control')setState(old=>({...old,management:{phase:'error',error:failure.error}}));return failure;}
  if(name==='view.update'){setState(old=>({...old,view:{...old.view,...args.patch}}));return {accepted:true,result:{updated:true}}}
  if(name==='memory.status')return {accepted:true,result:window.memoryReport};
  if(name==='memory.configure'){window.memoryReport={...window.memoryReport,settings:{...window.memoryReport.settings,...args,revision:window.memoryReport.settings.revision+1}};return {accepted:true,result:window.memoryReport}}
  if(name==='memory.consolidate')return {accepted:true,result:{...window.memoryReport,activity:{status:'not_started',reason:'Synthetic recorder only'}}};
  if(name==='recall.refresh'||name==='recall.status')return {accepted:true,result:options.coverage||coverage};
  if(name==='recall.search'){
   const scope=args.scope??'workspace',sourceSession=scope==='task'?session:scope==='all'?{id:'source-cross-b',workspace:'/fixture/other-chat38-b'}:{id:'source-b',workspace:session.workspace};
   const messageId=args.offset?'message-2':'message-1',sourceRevision='source-r1';
   return {accepted:true,result:{scope,coverage:options.coverage||{...coverage,status:'partial',indexed:1,total:2,errorCount:1},items:options.empty?[]:[{sessionId:sourceSession.id,messageId,sourceRevision,reference:{scope,sessionId:sourceSession.id,messageId,sourceRevision},session:{...sourceSession,title:args.offset?'Second synthetic source':'Synthetic source café'},snippet:'決定 😀',role:'user'}],nextOffset:args.offset?null:1}};
  }
  if(name==='recall.read'){
   const scope=args.scope??'workspace';
   const sourceSession=[session,{id:'source-b',workspace:session.workspace},{id:'source-cross-b',workspace:'/fixture/other-chat38-b'}].find(row=>row.id===args.sourceSessionId);
   if(!sourceSession)return {accepted:false,status:404,error:'Synthetic registered source not found'};
   // Finite f5c owned_history default/membership semantics, not exact-scope enforcement.
   if(!(scope==='all'||scope==='task'&&sourceSession.id===session.id||scope==='workspace'&&sourceSession.workspace===session.workspace))return {accepted:false,status:403,error:'Synthetic conversation is outside the requested history scope'};
   return {accepted:true,result:{sessionId:sourceSession.id,messageId:args.messageId,sourceRevision:args.sourceRevision,scope,text:args.offset?'continued source':'Verified café source ',nextOffset:args.offset?null:1}};
  }
  if(name==='memory.list')return {accepted:true,result:{items:options.empty?[]:[{...note,id:args.offset?'note-2':'note-b',...(args.scope==='all'?{target:'removed-synthetic-chat'}:{}),...(options.attributed?{provenance:{origin:'consolidation'},source:{kind:'attributed-user',quote:'Synthetic attributed decision'}}:{})}],nextOffset:args.offset?null:1}};
  if(name==='memory.source')return {accepted:true,result:{sessionId:'synthetic-memory-source',sourceKind:'attributed-user',recordId:'evidence-b',text:'Attributed human decision café'}};
  if(name==='memory.read')return {accepted:true,result:note};
  if(name==='memory.create'||name==='memory.update')return {accepted:true,result:{...note,text:args.text,revision:3}};
  if(name==='access.get')return {accepted:true,result:{...access,sessionId:session.id}};
  if(name==='access.set')return {accepted:true,result:{...access,revision:'r2',mode:args.mode==='full'?'full':'ask',source:args.scope,overrides:{...access.overrides,[args.scope]:{mode:args.mode}}}};
  if(name.startsWith('permissions.')){
   const id='permission-b-'+window.calls.length;
   if(args.scope!=='session'){
    if(name==='permissions.get')setState(old=>({...old,permissions:{scope:args.scope,workspace:options.wrongWorkspace?'/fixture/other':session.workspace,allowed:[],denied:[]},actionStatus:{...old.actionStatus,[name]:{commandId:id,phase:'ready'}}}));
    return {accepted:true,operationId:id,result:{recorded:true}};
   }
   const value={sessionId:session.id,commandId:id,scope:'session',revision:name==='permissions.get'?'r1':'r2',allowed:options.empty?[]:args.allowed||['/fixture/allowed'],denied:args.denied||[],overridden:name==='permissions.reset'?[]:options.empty?[]:['allowed_write_paths'],inherited:{allowed:['/fixture/wider'],denied:[]},detail:name==='permissions.get'?'Preview loaded.':name==='permissions.reset'?'Workspace defaults restored for this chat.':'Chat write overrides saved.'};
   if(!options.noCompletion)setState(old=>({...old,permissions:options.foreign?{...value,sessionId:'other-chat'}:value,actionStatus:{...old.actionStatus,[name]:{commandId:id,phase:'ready'}}}));
   return {accepted:true,operationId:id,result:{recorded:true}};
  }
  if(name==='runtime.control'){
   let value={};const op=args.operation;
   if(op==='context.recovery.status'){
    const offer={offerId:'offer-b',maxAdditionalCalls:2,expectedInterruptionRevision:options.staleOffer?3:4};
    value=options.allowanceStatus==='unsupported'?{supported:false}:options.allowanceStatus==='unknown'?{state:'unknown'}:options.allowanceStatus==='unconfirmed-calls'?{unconfirmedCalls:1}:options.allowanceStatus==='already-allowed'?{additionalAllowance:1}:{allowanceOffer:offer};
    value.readCommandId=options.displaced?'displaced-read':meta.id;
   }else if(op==='usage.inspect')value={calls:1,messages:2,userTurns:1,usage:options.usage==='partial'?{calls:1,inputTokens:3,outputTokens:null,costUsd:null,tokenUnknownCalls:0}:null,contextCharacters:null};
   else if(op==='budget.get'||op==='budget.set')value={maxIterations:args.args.maxIterations??3,contextTokens:args.args.contextTokens??8192};
   else if(op==='native.status'||op==='native.compact')value={supported:options.native==='supported',reason:'Synthetic '+(options.native||'unsupported'),compactAvailable:options.native==='supported',receipt:options.native==='incomplete-count'?{outcome:'unknown'}:undefined};
   else if(op==='context.clear')value={cleared:false,reason:'Synthetic context clear refused'};
   else throw Error('Forbidden operation: '+op);
   setState(old=>({...old,runtimeControl:{...old.runtimeControl,[session.id]:{...old.runtimeControl[session.id],[op]:value}},actionStatus:{...old.actionStatus,'runtime.control':{commandId:meta.id||'runtime-b-'+window.calls.length,phase:'ready',target:{sessionId:session.id,operation:op}}}}));
   return {accepted:true,operationId:meta.id||'runtime-b-'+window.calls.length,result:value};
  }
  if(name==='session.inspect')return {accepted:true,result:{sessionId:session.id,status:session.status,failure:session.failure,moduleFailures:[]}};
  if(name==='capacity.read')return {accepted:true,result:{observedAt:1,usage:{sessionId:session.id,calls:0,metrics:{},providers:[],coverage:{},excludedUnboundCalls:0}}};
  if(name==='desktop.readiness')return {accepted:true,result:ready(session,options.readiness||'browser-only')};
  if(name==='configuration.operation.read')return {accepted:true,result:{sessionId:options.foreign?'foreign':session.id,operationId:session.pendingConfiguration.operationId,revision:3,attempts:1,state:{phase:options.phase||'error',effect:options.effect||'unknown'},recovery:{canReconcile:true,canResume:false},history:[]}};
  if(name==='configuration.operation.reconcile')return {accepted:true,operationId:session.pendingConfiguration.operationId,result:{recorded:true}};
  if(name==='session.recover')return {accepted:false,error:'Synthetic recovery copy refused'};
  if(name==='feedback.issue.prepare')return {accepted:true,result:{}};
  throw Error('Fixture forbids unplanned action: '+name);
 }
 const open=next=>{window.calls.push({name:'route',args:{page:next}});setPage(next)};
 return <main data-scene={kind} data-page={page} data-generation={token}>
  <label>Unsent local text<textarea aria-label="Unsent local text" value={draft} onChange={e=>setDraft(e.target.value)}/></label>
  <button onClick={()=>setPage('chat-advanced')}>Fixture return</button>
  {kind==='error'?<ConversationError state={state} session={session} act={act} onWriteMessage={()=>window.calls.push({name:'write-new-message',args:{sessionId:session.id}})}/>:
   kind==='config'?<ConfigurationRecovery key={session.id} session={session} act={act}/>:
   kind==='reload'?<><AppReloadContext.Provider value={{available:true,blocked:options.blocked,reload:()=>window.calls.push({name:'reload-forbidden',args:{}})}}><AppReloadNotice/></AppReloadContext.Provider><ConnectionNotice connected={false} failure={{error:'Synthetic disconnected',unconfirmed:false}} onRetry={()=>window.calls.push({name:'connection-retry',args:{}})}/></>:
   <ChatPages page={page} state={state} session={session} act={act} dispatch={act} open={open} onRecoveryAllowance={choice=>window.calls.push({name:'allowance-local-choice',args:choice})}/>}
 </main>;
}
window.mount=(kind='pages',options={})=>{window.calls=[];window.memoryReport=memory();if(options.memory)window.memoryReport={...window.memoryReport,...options.memory};const token=++generation;root.render(<Frame key={token} token={token} kind={kind} options={options}/>);return token};
window.unmount=()=>root.render(null);
window.fixtureReady=true;
