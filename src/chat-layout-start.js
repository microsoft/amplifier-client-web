import {viewStorage} from './view-storage.js';
import {layoutPreferences} from './chat-layout.js';

const KEY='amplifier.chat.layout-start.v1';
const scope=state=>JSON.stringify([state?.client?.historyScope,state?.client?.hostInstanceId,state?.client?.id]);
const destination=state=>state?.selectedSessionId||('draft:'+state?.attachmentDraftId);
const touchesNavigation=(action,args)=>action==='view.update'&&Object.hasOwn(args.patch||{},'navPinned');
const touchesCanvas=action=>action.startsWith('canvas.')||action==='peer.preview';
export function layoutCommand(action,args,state){
 if(action!=='shell.command')return {action,args};
 // Only the ordinary bundled envelope; no aliases, recursion or rewritten
 // dispatch. The host still validates instance/generation/capability normally.
 if(args?.clientId!==state?.client?.id||typeof args.instanceId!=='string'||!args.instanceId||typeof args.action!=='string'||
  !args.args||typeof args.args!=='object'||Array.isArray(args.args)||args.action==='shell.command')return null;
 return {action:args.action,args:args.args};
}
export function startingLayoutActions(state,preference,{available=0,manualNavigation=false,manualCanvas=false,dirty=false}={}){
 if(!state||state.navigationPending||state.canvas?.visibilityPending||dirty||state.view?.panel||state.view?.settingsCanvas||
  state.view?.canvasFocused||state.view?.canvasDraft?.open||state.view?.canvasDraft?.library||
  state.view?.workSurface&&state.view.workSurface!=='chat')return [];
 const value=layoutPreferences(preference),actions=[];
 const nav=manualNavigation||value.navigation==='layout'?state.view?.navPinned:value.navigation==='open';
 // Small screens consume the starting choice without opening an overlay.
 if(!manualNavigation&&value.navigation!=='layout'&&available>640&&state.view?.navPinned!==nav)
  actions.push({action:'view.update',args:{patch:{navPinned:nav,navExpanded:false}}});
 const navSpace=nav?Math.max(216,state.view?.navWidth||240):0;
 const room=available>900&&available>=360+300+navSpace+32;
 const canvas=state.canvas;
 if(!manualCanvas&&value.canvas==='open'&&room&&state.selectedSessionId&&canvas?.placeholder===true&&canvas.open!==true&&
  canvas.sessionId===state.selectedSessionId&&canvas.workspaceId===state.selectedWorkspaceId&&
  Array.isArray(state.canvasWorkspace?.views)&&state.canvasWorkspace.views.length===0&&
  Array.isArray(state.canvasArtifacts)&&!state.canvasArtifacts.some(row=>row.sessionId===state.selectedSessionId&&row.workspaceId===state.selectedWorkspaceId))
  actions.push({action:'canvas.visibility',args:{sessionId:state.selectedSessionId,canvasId:canvas.id,open:true}});
 // Closed is a starting default, never permission to close agent output or a
 // restored/dirty document. Fresh placeholders already start closed.
 return actions;
}
// Initialization records contain destination identifiers and booleans only.
// This is not another host state cache; saved Canvas restoration stays host-owned.
export function createLayoutStarts({storage=()=>viewStorage,authentication=()=>null,navigationPreference=()=>null}={}){
 let rows={},epoch=0,navSequence=0,canvasSequence=0;
 const acceptedOrder=new Map();
 const migrated=new Set();
 try{const value=JSON.parse(storage()?.getItem(KEY)||'{}');if(value&&typeof value==='object'&&!Array.isArray(value))rows=value}catch{}
 const key=state=>JSON.stringify([scope(state),destination(state)]);
 const get=state=>Object.hasOwn(rows,key(state))?rows[key(state)]:null;
 const generation=state=>{
  const boundary=authentication(),client=state?.client,baseline=boundary?.baseline;
  return client?.historyScope&&client.hostInstanceId&&client.id&&Number.isSafeInteger(boundary?.generation)&&
   baseline?.generation===boundary.generation&&baseline.scope===client.historyScope&&baseline.host===client.hostInstanceId?boundary.generation:null;
 };
 const safeRecord=row=>{
  if(!row||typeof row!=='object'||Array.isArray(row))return null;
  return {...(row.initialized===true?{initialized:true}:{}),
   ...(row.manualNavigation===true&&typeof row.navigation==='boolean'?{manualNavigation:true,navigation:row.navigation}:{}),
   ...(row.manualCanvas===true?{manualCanvas:true}:{})};
 };
 const save=(state,patch)=>{
  rows[key(state)]={...get(state),...patch};
  rows=Object.fromEntries(Object.entries(rows).slice(-300));
  try{storage()?.setItem(KEY,JSON.stringify(rows))}catch{}
 };
 return {
  resume(state,lineage){
   const authenticatedGeneration=generation(state);
   if(authenticatedGeneration===null||lineage?.clientId!==state.client.id||
    lineage.generation!==authenticatedGeneration||lineage.historyScope!==state.client.historyScope||
    lineage.hostInstanceId!==state.client.hostInstanceId||
    typeof lineage.resumeClientId!=='string'||!lineage.resumeClientId||
    lineage.resumedClientId!==lineage.resumeClientId||lineage.resumeClientId===state.client.id)return false;
   const oldScope=JSON.stringify([state.client.historyScope,state.client.hostInstanceId,lineage.resumeClientId]);
   const migration=JSON.stringify([oldScope,scope(state)]);
   if(migrated.has(migration))return true;
   let copied=false;
   for(const [entry,value] of Object.entries(rows).slice(-300)){
    let parts;try{parts=JSON.parse(entry)}catch{continue}
    const record=safeRecord(value);
    // Legacy [host,id] rows have no account provenance: retain but never copy.
    if(!Array.isArray(parts)||parts.length!==2||parts[0]!==oldScope||typeof parts[1]!=='string'||!record)continue;
    const target=JSON.stringify([scope(state),parts[1]]);
    if(!Object.hasOwn(rows,target)){rows[target]=record;copied=true}
   }
   migrated.add(migration);
   rows=Object.fromEntries(Object.entries(rows).slice(-300));
   if(copied)try{storage()?.setItem(KEY,JSON.stringify(rows))}catch{}
   return copied;
  },
  invalidate(){epoch++},
  begin(action,args,state,preference,{automatic=false}={}){
   if(automatic)return null;
   const command=layoutCommand(action,args,state);if(!command)return null;
   ({action,args}=command);
   const lifecycle=['session.draft','session.create','session.select'].includes(action);
   const nav=touchesNavigation(action,args),canvas=touchesCanvas(action);
   if(lifecycle||nav||canvas||action==='view.update'&&Object.hasOwn(args.patch||{},'workSurface'))epoch++;
   if(nav)navSequence++;if(action==='canvas.visibility')canvasSequence++;
   if(!lifecycle&&!nav&&action!=='canvas.visibility')return null;
   const authenticatedGeneration=generation(state);if(authenticatedGeneration===null)return null;
   const knownIds=new Set((state?.sessions||[]).map(row=>row.id));
   return {action,args,epoch,navSequence,canvasSequence,scope:scope(state),authenticatedGeneration,from:state,preference:{...preference},knownIds,nav,canvas};
  },
  manual(token,state,accepted){
   if(!accepted||!token||scope(state)!==token.scope||generation(state)!==token.authenticatedGeneration)return;
   const record=(control,sequence,patch)=>{
    const id=key(token.from)+':'+control;
    if(sequence<=(acceptedOrder.get(id)||0))return;
    acceptedOrder.set(id,sequence);save(token.from,patch);
   };
   // The receipt belongs to its captured chat, even if optimistic navigation
   // has moved. A rejected newer attempt cannot erase an accepted older choice.
   if(token.nav)record('navigation',token.navSequence,{navigation:token.args.patch.navPinned,manualNavigation:true});
   if(token.action==='canvas.visibility')record('canvas',token.canvasSequence,{manualCanvas:true});
  },
  initialize(token,state,environment={},receipt){
   if(!token||token.epoch!==epoch||scope(state)!==token.scope||generation(state)!==token.authenticatedGeneration)return null;
   const fresh=token.action==='session.draft'&&!state.selectedSessionId&&!!state.attachmentDraftId||
    token.action==='session.create'&&token.args.fromDraft===true&&receipt?.accepted===true&&
     typeof receipt.sessionId==='string'&&receipt.sessionId===state.selectedSessionId&&!token.knownIds.has(receipt.sessionId);
   const saved=get(state);
   if(!fresh||saved?.initialized)return null;
   // Consume before any asynchronous dispatch: no reconnect/retry/resize replay.
   const inherited=token.from?.selectedSessionId===null?get(token.from):null;
   save(state,{initialized:true,
    ...(!saved?.manualNavigation&&inherited?.manualNavigation?{manualNavigation:true,navigation:inherited.navigation}:{}),
    ...(!saved?.manualCanvas&&inherited?.manualCanvas?{manualCanvas:true}:{}),
   });
   const options={...environment,manualNavigation:typeof navigationPreference(state)==='boolean'||!!saved?.manualNavigation||!!inherited?.manualNavigation,
    manualCanvas:!!saved?.manualCanvas||!!inherited?.manualCanvas};
   return {epoch,scope:scope(state),authenticatedGeneration:token.authenticatedGeneration,sessionId:state.selectedSessionId??null,
    preference:token.preference,options,actions:startingLayoutActions(state,token.preference,options)};
  },
  current(plan,state){return !!plan&&plan.epoch===epoch&&plan.scope===scope(state)&&generation(state)===plan.authenticatedGeneration&&(state.selectedSessionId??null)===plan.sessionId},
  restoredNavigation(token,state){
   // Browser-wide explicit sidebar choices supersede old per-chat layout
   // records. Keep the separate Canvas starting/restoration behavior intact.
   if(typeof navigationPreference(state)==='boolean')return null;
   if(!token||token.action!=='session.select'||token.epoch!==epoch||scope(state)!==token.scope||generation(state)!==token.authenticatedGeneration)return null;
   const saved=get(state);
   return state?.selectedSessionId===token.args.id&&saved?.manualNavigation&&typeof saved.navigation==='boolean'?saved.navigation:null;
  },
 };
}
export async function applyStartingLayout(owner,token,{getState,dispatch,environment,receipt}){
 const state=getState();
 const restored=owner.restoredNavigation(token,state);
 const plan=owner.initialize(token,state,environment(),receipt);
 const restorePlan=restored!==null&&state?.view?.navPinned!==restored
  ?{epoch:token.epoch,scope:token.scope,authenticatedGeneration:token.authenticatedGeneration,sessionId:state.selectedSessionId,actions:[{action:'view.update',args:{patch:{navPinned:restored,navExpanded:false}}}]}:null;
 const selected=plan||restorePlan;if(!selected)return;
 for(const step of selected.actions){
  const current=getState();
  if(!owner.current(selected,current))return;
  const safe=environment();
  if(safe.dirty||current.navigationPending||current.view?.panel||current.view?.settingsCanvas)return;
  // Bind to exactly this accepted frame. A simultaneous artifact publication,
  // manual close, selection or changed host cancels rather than retries.
  const expectedRevision=current.revision;
  if(!Number.isInteger(expectedRevision))return;
  const eligible=()=>{
   const latest=getState(),env=environment();
   if(!owner.current(selected,latest)||env.dirty)return false;
   if(!plan)return !latest.view?.panel&&!latest.view?.settingsCanvas&&!latest.navigationPending;
   return startingLayoutActions(latest,plan.preference,{...plan.options,...env}).some(row=>row.action===step.action&&JSON.stringify(row.args)===JSON.stringify(step.args));
  };
  if(!eligible())return;
  const receipt=await dispatch(step.action,step.args,{layoutAutomatic:true,presentation:true,expectedRevision,
   layoutIsCurrent:eligible});
  if(receipt?.accepted!==true)return;
 }
}