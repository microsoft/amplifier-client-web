// Deliberately inert production-component peer; NOT a Unified host or full App.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {shellFor} from './shell-host.mjs';
import {WorkSurface} from '../src/work-shell.jsx';
import {WorkNavigationContext} from '../src/work-navigation.js';
import {ShellContext} from '../src/shell/runtime.jsx';
import {ChatDetails,ChatRename} from '../src/shell/navigation-components.jsx';
import {NavigationRow,WorkspaceDetails} from '../src/navigation-details.jsx';
import {WorkspaceExplorer,WorkspaceRow} from '../src/workspace-explorer.jsx';
import {ArchiveContext,ArchiveNotice} from '../src/archive-feedback.jsx';
import {createArchiveAction} from '../src/archive-action.js';
import {NavigationResourceStatus} from '../src/shell/navigation-resource-status.jsx';
import {chatPage} from '../src/chat-navigation.js';
import '../src/reference.css';
import '../src/work-shell.css';
import '../src/responsive-navigation.css';
import '../src/settings-everyday.css';
const listeners=new Set(),hosts=new Map();let state,config={},scene='chats',paint=()=>{},calls=[],holds=new Map(),slots={},slotsState=null,archiveValue,deferredRenameClear=null;
const now=Math.floor(Date.now()/1000),w={id:'w',name:'Project',path:'/literal/project',available:true};
const literalChat=(id,i)=>({id,title:i===0?'Same name':'Report '+String(i).padStart(3,'0'),description:'Quarter '+i,workspaceId:'w',workspace:'/literal/project',workspaceName:'Project',sessionKind:'root',location:{kind:'workspace'},recentActivityAt:now-i*100,createdAt:now-i*100});
function base(){return {revision:1,generation:1,client:{id:'fixture-client',hostInstanceId:'fixture-host'},navigationResourceScope:['fixture-host','fixture-bootstrap',1,1,'c0','w','chats',null,null],selectedSessionId:'c0',selectedWorkspaceId:'w',settings:{workspaces:{showPaths:false}},view:{workSurface:'chats',navAge:'all',navRecentView:{navShowAgentCreated:true},draft:'PRIVATE_LOCAL_SENTINEL'},workspaces:[w,{...w,id:'other',name:'Other',path:'/literal/other'}],library:{bounded:true,workspaceCount:2},sessions:Array.from({length:65},(_,i)=>literalChat('c'+i,i)),attention:{sessions:{},items:[]},conversationOrganization:{archived:{},archivedCount:0},sharedHistory:{},workspaceExplorer:{mode:'recent',archive:'active',filter:'',path:'',page:1,pages:2,start:0,end:2,totalRows:3,totalWorkspaces:2,breadcrumbs:[],parentPath:null,rows:[{workspaceId:'w',name:'Project',path:w.path,chatCount:1,available:true,canBrowse:true,pinned:false},{workspaceId:'other',name:'Project',path:'/literal/other',chatCount:0,available:true}]}};}
function snapshot(){const b=shellFor(state,dispatch).data.snapshots;return b;}
function notify(){state={...state,revision:state.revision+1};listeners.forEach(f=>f());paint(x=>x+1);}
function project(){
 const view={...state.view,...state.view.navRecentView,navAge:state.view.navAge||'all',navChatScope:'all'};
 const page=chatPage({...state,library:{},sidebarNavigation:undefined,view},w,{section:'search'});
 state={...state,sidebarNavigation:{...(state.sidebarNavigation||{}),search:page,recentView:{}}};
}
function apply(action,args){
 if(action==='view.update'){
  const patch=args.patch||{};state={...state,view:{...state.view,...patch}};
  const ex={...state.workspaceExplorer};let changed=false;
  for(const [k,p] of Object.entries({navWorkspaceMode:'mode',navWorkspaceFilter:'filter',navWorkspaceArchive:'archive',navWorkspacePage:'page',navWorkspacePath:'path'}))if(k in patch){ex[p]=patch[k];changed=true;}
  if(changed)state={...state,workspaceExplorer:ex};
  if(config.matchWorkspaceQuery&&changed){state.workspaceExplorer={...ex,rows:ex.filter.includes('none')?[]:base().workspaceExplorer.rows};}
  project();notify();
 }
 if(action==='workspace.rename'){state={...state,workspaces:state.workspaces.map(x=>x.id===args.id?{...x,name:args.name}:x)};notify();}
 if(action==='fixture.presentation'){config={...config,presentation:{...config.presentation,...args}};notify();}
}
async function dispatch(action,args={},meta){
 calls.push({action,args:structuredClone(args),meta:meta?JSON.parse(JSON.stringify(meta,(k,v)=>k==='signal'?undefined:v)):undefined});
 if(config.renameClearReceiptFirst&&action==='view.update'&&args.patch?.workspaceDraft&&Object.keys(args.patch.workspaceDraft).length===0){
  if(deferredRenameClear)throw Error('A literal clear projection is already pending');
  deferredRenameClear=()=>apply(action,args);return {accepted:true};
 }
 if(holds.has(action))return new Promise((resolve,reject)=>{
  const optimisticClear=config.optimisticRenameClear&&action==='view.update'
   &&args.patch?.workspaceDraft&&Object.keys(args.patch.workspaceDraft).length===0;
  holds.get(action).push({args,resolve,reject,apply:()=>{if(!optimisticClear)apply(action,args)}});
  if(optimisticClear)apply(action,args);
 });
 if(config.rejectAction===action){if(config.throwAction)throw Error('Literal refused '+action);return {accepted:false,error:'Literal refused '+action};}
 if(action==='view.update'||action==='workspace.rename')apply(action,args);
 if(action==='fixture.presentation')apply(action,args);
 if(action==='session.deletePreview')return {accepted:true,result:{confirmationToken:'literal-review-only',id:args.id,title:'Literal review'}};
 if(['session.delete','conversation.send','call.start','computer.capture'].includes(action))throw Error('FORBIDDEN effect '+action);
 return {accepted:true,result:{id:args.id}};
}
function shell(){const s=shellFor(state,dispatch);s.composition.presentation={interfaceDetail:'standard',workStartView:config.layout||'brief',...config.presentation};s.data.effectiveComposition=s.composition;
 s.hostFor=instance=>{if(!hosts.has(instance.id))hosts.set(instance.id,{apiVersion:'1.0',clientId:'fixture-client',instanceId:instance.id,subscribe:f=>{listeners.add(f);return()=>listeners.delete(f)},getSnapshot:()=>slots[instance.id],dispatch,setDirty:async()=>{},refreshResources:()=>dispatch('fixture.refresh',{})});return hosts.get(instance.id)};
 if(slotsState!==state){slotsState=state;slots=snapshot()}return s;}
function Harness(){const [,setVersion]=useState(0);paint=setVersion;const s=shell();const nav={browse:(surface,id)=>dispatch('view.update',{patch:{workSurface:surface,workWorkspaceId:id,workWorkspaceTab:'chats',navExpanded:false}}),create:()=>dispatch('fixture.create',{}),newChat:()=>dispatch('fixture.newChat',{}),setPresentation:patch=>dispatch('fixture.presentation',patch)};
 const model={host:s.hostFor({id:'chats'}),state,act:dispatch,choose:id=>dispatch('session.select',{id}),draft:state.view.workspaceDraft||{},setDraft:value=>dispatch('view.update',{patch:{workspaceDraft:value}}),prefix:'fixture-chat'};
 archiveValue={pending:config.archivePending||[],run:(chat,archived)=>dispatch(archived?'session.archive':'session.restore',{id:chat.id}),notice:null};
 let content;
 if(scene==='details')content=<ChatDetails chat={state.sessions.find(x=>x.id===(config.detailId||'c0'))||state.sessions[0]} model={model} now={now} close={value=>dispatch('fixture.close',{returnFocus:!!value})}/>;
 else if(scene==='workspace-row')content=<WorkspaceRow row={config.row||state.workspaceExplorer.rows[0]} state={state} act={dispatch} now={now} open={row=>nav.browse('workspace',row.workspaceId)} browse={path=>dispatch('fixture.browse',{path})} onEdit={config.noEdit?undefined:value=>dispatch('view.update',{patch:{workspaceDraft:value}})} landing/>;
 else if(scene==='workspace-details')content=<WorkspaceDetails row={config.row||state.workspaceExplorer.rows[0]} now={now}/>;
 else if(scene==='retry')content=<NavigationResourceStatus state={state} resource={config.resource||'sidebarSearch'} label={config.resource==='workspaceExplorer'?'workspaces':'chat search'} refresh={()=>dispatch('fixture.refresh',{})}/>;
 else content=<WorkSurface shell={s} state={state} act={dispatch} dispatch={dispatch}/>;
 return <ShellContext.Provider value={s}><WorkNavigationContext.Provider value={nav}><ArchiveContext.Provider value={archiveValue}><button id="outside-before">Outside before</button>{content}<button id="outside-after">Outside after</button><textarea aria-label="Unrelated private draft" value={state.view.draft} onChange={e=>{state={...state,view:{...state.view,draft:e.target.value}};notify()}}/></ArchiveContext.Provider></WorkNavigationContext.Provider></ShellContext.Provider>;
}
window.fixture={
 reset(value={}){config=value;scene=value.scene||'chats';holds=new Map();calls=[];deferredRenameClear=null;state=base();if(scene==='workspaces')state.view.workSurface='workspaces';if(value.state)state={...state,...value.state,view:{...state.view,...value.state.view}};project();if(value.page)state.sidebarNavigation.search=value.page;if(value.pending)state.navigationResourcePending=value.pending;if(value.archive)state.conversationOrganization=value.archive;notify();},
 read:()=>({state:structuredClone(state),calls:structuredClone(calls),pending:Object.fromEntries([...holds].map(([k,v])=>[k,v.length]))}),
 patch(value){state={...state,...value,view:{...state.view,...value.view}};project();notify();},
 setPage(p){state={...state,sidebarNavigation:{...state.sidebarNavigation,search:p}};notify();},
 config(value){config={...config,...value};notify();},
 scene(value){scene=value;notify();},
 replacePinIdentity(kind){
  if(kind==='host-object')hosts.delete('chats');
  else if(kind==='generation')state={...state,generation:state.generation+1,
   navigationResourceScope:[...state.navigationResourceScope.slice(0,3),state.generation+1,...state.navigationResourceScope.slice(4)]};
  else if(kind==='source-host')state={...state,navigationResourceScope:['replacement-host',...state.navigationResourceScope.slice(1)]};
  else if(kind==='source-bootstrap')state={...state,navigationResourceScope:[state.navigationResourceScope[0],'replacement-bootstrap',...state.navigationResourceScope.slice(2)]};
  else throw Error('Unknown explicit pin identity boundary');
  notify();
 },
 pinHostObject:()=>hosts.get('chats'),
 renameClearProjectionPending:()=>!!deferredRenameClear,
 commitRenameClearProjection(){const commit=deferredRenameClear;if(!commit)throw Error('No accepted clear projection is pending');deferredRenameClear=null;commit()},
 hold(action){holds.set(action,[])},
 release(action,result={accepted:true},index=0){const q=holds.get(action),p=q?.splice(index,1)[0];if(!p)throw Error('No pending '+action);if(result?.accepted)p.apply();p.resolve(result);},
 reject(action,index=0){const p=holds.get(action)?.splice(index,1)[0];if(!p)throw Error('No pending '+action);p.reject(Error('Literal failed '+action));},
 clearCalls(){calls=[]},
};
state=base();project();createRoot(document.getElementById('fixture-root')).render(<Harness/>);
