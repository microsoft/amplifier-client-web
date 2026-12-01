import React,{useState,useSyncExternalStore} from 'react';
import {createRoot} from 'react-dom/client';
import {WorkSurface} from '../../src/work-shell.jsx';
import {WorkNavigationContext} from '../../src/work-navigation.js';
import {ArchiveContext,ArchiveButton,ArchiveNotice} from '../../src/archive-feedback.jsx';
import {createArchiveAction} from '../../src/archive-action.js';
import {WorkProjectionStatus} from '../../src/work-projection-status.jsx';
import {ShellModules} from '../../src/shell/runtime.jsx';
import {NavigationResourceStatus} from '../../src/shell/navigation-resource-status.jsx';
import '../../src/base.css';
import '../../src/reference.css';
import '../../src/work-shell.css';
import '../../src/adaptive-work.css';
const params=new URLSearchParams(location.search),scene=params.get('scene')||'workspace';
const ws={id:'literal-w1',name:'Literal workspace',path:'/literal/workspace/A',available:true};
const groups=['attention','unread','working','waiting','paused','idle'];
let state,revision=0,calls=[],options={},navSnapshot,listeners=new Set(),appListeners=new Set(),held={},clipboardMode='success';
const record=(action,args)=>{calls.push({action,args:structuredClone(args)});return calls.length};
function refresh(){
 const v=state.view,query=v.workWorkspaceChats||{},scope=query.workspaceId||ws.id;
 const workHome={scope,requestedScope:scope,query:query.query||'',age:query.age||'all',requestedPages:query.pages||{},
  groups:Object.fromEntries(groups.map(kind=>{
   const all=kind==='idle'&&options.empty!==true?Array.from({length:12},(_,i)=>({id:'literal-'+i,title:'Literal '+i,
    workspaceId:ws.id,workspace:ws.path,workspaceName:ws.name,activity:{kind:'idle',label:'Idle'},location:{kind:'workspace'}}))
    .filter(r=>!query.query||r.title.toLowerCase().includes(query.query.toLowerCase())):[];
   const index=query.pages?.[kind]||0,start=index*8;
   return [kind,{items:all.slice(start,start+8),total:all.length,index,pages:Math.max(1,Math.ceil(all.length/8)),start,end:Math.min(start+8,all.length)}];
  }))};
 navSnapshot={...state,generation:1,view:{...v},workspaceExplorer:{rows:[]},workHome,
  workHomeContext:{scope,requestedScope:scope,workspace:ws,unavailable:false},
  workHomePinnedScope:ws.id,navigationWorkspacePending:!!options.pending,
  navigationResources:['workHome','workspaceExplorer'],navigationResourceAges:{workspaceExplorer:'all'},
  library:{bounded:true},sidebarNavigation:{recentView:{}}};
 revision++;listeners.forEach(fn=>fn());appListeners.forEach(fn=>fn());
}
async function act(action,args={}){
 record(action,args);
 if(action==='view.update'){state={...state,view:{...state.view,...args.patch}};refresh();return {accepted:true}}
 if(action==='workspace.bundleDefault.inspect')return options.bundleUnavailable?{accepted:false,error:'Literal default unavailable'}:
  {accepted:true,result:{workspace:options.bundleOverride||null,effective:options.bundleOverride||'literal-global'}};
 if(action==='bundle.default'){
  if(args.scope!=='workspace'||args.workspace!==ws.path)throw Error('Wrong literal workspace');
  options.bundleOverride=args.bundle;return {accepted:true};
 }
 if(action==='workspace.resources.list')return {accepted:true,result:{resources:[]}};
 if(action==='bundles.list')return {accepted:true,result:{items:state.registeredBundles}};
 if(action==='workspace.deleteFilesPreview'){
  if(options.protected)return {accepted:false,error:'Literal protected/nonowned/unavailable folder'};
  return {accepted:true,result:{path:ws.path,token:'literal-review-token',managed:false,
   description:'Read-only literal review. Never executed.',inventory:{fileBytes:64,fileCount:2},chatCount:2}};
 }
 if(action==='coordination.list')return {accepted:true,result:{items:[],nextOffset:null}};
 if(action==='workspace.rename'||action==='workspace.remove')throw Error('Fixture permits editor entry/Cancel only');
 throw Error('Forbidden workspace consumer action '+action);
}
const host={apiVersion:'1.0',instanceId:'chats',clientId:'literal-workspace-client',
 getSnapshot:()=>navSnapshot,subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn)},dispatch:act,setDirty:async()=>({accepted:true}),
 refreshResources:async()=>{record('READ_REFRESH',{});refresh();return navSnapshot}};
const workspaceHost={...host,instanceId:'workspaces'};
const instances=[{id:'chats',package:'builtin.chats',slot:'navigation'},{id:'workspaces',package:'builtin.workspaces',slot:'navigation'}];
const shell={composition:{instances,presentation:{interfaceDetail:'standard'}},hostFor:instance=>instance.id==='workspaces'?workspaceHost:host};
const nav={browse:(...args)=>record('INERT_BROWSE',args),newChat:args=>record('INERT_NEW_CHAT',args),create:()=>record('INERT_CREATE',{}),setPresentation:args=>record('INERT_PRESENTATION',args)};
let archive,archiveValue={notice:null,pending:[]};
const moduleHost={...host,getSnapshot:()=>({...navSnapshot,generation:options.moduleGeneration||1})};
const moduleReport=(status,message)=>{record('MODULE_STATUS',{status,message})};
const moduleShell=()=>({ready:true,error:options.shellError||'',recovery:!!options.recovery,
 composition:{instances:options.noBuiltin?[]:[{id:'literal-optional',package:options.modulePackage||'literal.optional',slot:'navigation'}]},
 data:{packages:{[options.modulePackage||'literal.optional']:{url:options.moduleUrl||'/literal-module-a.mjs',error:options.moduleError}}},
 hostFor:()=>moduleHost,statusFor:()=>moduleReport,recover:async target=>{
  record('INERT_RECOVER',{target});
  if(options.recoverMode==='held')return new Promise((resolve,reject)=>held.recover={resolve,reject});
  if(options.recoverMode==='refused')throw Error('Literal recovery refused');
 }});
function setup(config={}){
 options={...config};calls=[];state={client:{id:'literal-workspace-client',hostInstanceId:'literal-host'},settings:{workspace:ws.path},
  view:{workSurface:'workspace',workWorkspaceId:ws.id,workWorkspaceTab:'chats',navAge:'all',draft:'PRIVATE UNSENT LITERAL'},
  workspaces:config.missing?[]:[ws],sessions:[{id:'chat-current',title:'Current literal',workspace:ws.path,status:'idle'}],
  selectedSessionId:'chat-current',selectedWorkspaceId:ws.id,setup:{bundles:[]},
  registeredBundles:[{value:'literal-global',label:'Global literal'},{value:'literal-custom',label:'Custom literal'}]};
 refresh();
 archive=createArchiveAction({getState:()=>state,getRevision:()=>0,
  dispatch:async(action,args)=>{record(action,args);if(options.archiveMode==='held')return new Promise((resolve,reject)=>held.archive={resolve,reject,action,args});
   if(options.archiveMode==='refused')return {accepted:false,error:'Literal archive refused'};
   if(options.archiveMode==='unknown')return undefined;
   return {accepted:true,result:{id:args.id,archived:action==='session.archive'}}},
  navigate:async(destination)=>{record('INERT_ARCHIVE_NAV',destination);return options.navigateRefused?{accepted:false}:{accepted:true}},
  onChange:value=>{archiveValue=value;revision++;appListeners.forEach(fn=>fn())}});
}
window.workspace62={setup,state:()=>structuredClone({state,snapshot:navSnapshot,calls,options,archiveValue}),
 change:patch=>{options={...options,...patch};refresh()},view:patch=>act('view.update',{patch}),
 archive:({id='chat-current',title='Duplicate literal',value=true}={})=>archive.run({id,title,location:{kind:'managed'}},value),
 expire:()=>archive.expire(archiveValue.notice?.operation),
 releaseRecover:mode=>{const p=held.recover;delete held.recover;if(mode==='refused')p.reject(Error('Literal deferred recovery refused'));else p.resolve()},
 releaseArchive:(mode='accepted')=>{const pending=held.archive;delete held.archive;pending.resolve(mode==='accepted'?{accepted:true,result:{id:pending.args.id,archived:pending.action==='session.archive'}}:{accepted:false,error:'Literal deferred refusal'})},
 clip:mode=>{clipboardMode=mode},calls:()=>structuredClone(calls)};
window.workspace62.releaseResource=(index,mode='refused')=>{
 const pending=held.resources[index];if(mode==='refused')pending.reject(Error('Literal old workspace query error'));else pending.resolve();
};
Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{record('INERT_CLIPBOARD',{text});if(clipboardMode!=='success')throw Error('Literal clipboard denied')}}});
setup();
function App(){
 useSyncExternalStore(fn=>{appListeners.add(fn);return()=>appListeners.delete(fn)},()=>revision);
 const resourceState={navigationResourceScope:['literal','unchanged-demand'],selectedWorkspaceId:ws.id,
  view:{workWorkspaceChats:{workspaceId:ws.id,query:options.resourceQuery||'A',pages:{}}},navigationResources:options.cold?[]:['workHome'],
  navigationResourcePending:{workHome:{status:options.resourceStatus||'retry'}}};
 const readResource=()=>{record('INERT_RESOURCE_READ',{query:options.resourceQuery||'A'});return new Promise((resolve,reject)=>{held.resources??=[];held.resources.push({resolve,reject})})};
 return <div id="amp-one" className="a-chat-shell a-approachable-shell" data-theme-scheme="light" data-interface-detail={scene==='modules'?'detailed':'standard'} style={{height:'100vh',display:'flex',flexDirection:'column'}}>
 <WorkNavigationContext.Provider value={nav}><ArchiveContext.Provider value={{...archiveValue,...archive}}>
  {scene==='workspace'?<WorkSurface shell={shell} state={state} act={act} dispatch={act}/>:
   scene==='archive'?<main><button id="outside">Literal outside focus</button><ArchiveButton chat={{id:'chat-current',title:'Current literal',location:{kind:'managed'}}}/><ArchiveNotice value={{...archiveValue,...archive}}/></main>:
   scene==='modules'?<main><h1>Literal navigation composition</h1><ShellModules shell={moduleShell()}/>
    <WorkSurface shell={{...shell,composition:{...shell.composition,instances:options.noBuiltin?[]:instances}}} state={state} act={act} dispatch={act}/></main>:
   scene==='resource'?<main><h1>Workspace resource read</h1><NavigationResourceStatus state={resourceState} resource="workHome" label="workspace chats" refresh={readResource}/></main>:
   <main><h1>Projection scope</h1><WorkProjectionStatus session={{id:'literal',messages:[{text:'Saved literal'}],workProjection:{status:options.status||'unavailable'}}}/><p>Saved conversation still here</p></main>}
 </ArchiveContext.Provider></WorkNavigationContext.Provider></div>;
}
createRoot(document.getElementById('fixture')).render(<App/>);