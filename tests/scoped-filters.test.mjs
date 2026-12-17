import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const vite=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {WorkspaceExplorer,WorkspaceRow}=await vite.ssrLoadModule('/src/workspace-explorer.jsx');
const {AdaptiveWorkChats}=await vite.ssrLoadModule('/src/adaptive-work.jsx');
const {WorkNavigationContext}=await vite.ssrLoadModule('/src/work-navigation.js');
const {workspaceChatQuery,currentWorkspaceChatQuery,currentWorkPage,saveWorkspaceChatChoices,readWorkspaceChatChoices}=await vite.ssrLoadModule('/src/adaptive-work.js');
const {resourceSnapshots,sidebarReadingSnapshot}=await vite.ssrLoadModule('/src/shell/resources.js');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>vite.close());

function textOf(node){
 if(node==null||typeof node==='boolean')return '';
 if(typeof node==='string'||typeof node==='number')return String(node);
 if(Array.isArray(node))return node.map(textOf).join('');
 return (node.children||[]).map(textOf).join('');
}

const nav={browse(){},create(){},newChat(){},sidebarView:{},updateSidebar(){}};

test('All workspaces filters default to global settings, stay mounted while pending, and support local-only overrides without Hide pinned',async()=>{
 const workspaceCalls=[],filterCalls=[];
 const baseState={
  view:{navAge:'7d',navShowAgentCreated:false},
  selectedWorkspaceId:'ws-1',
  workspaces:[{id:'ws-1',path:'/work/amp',name:'Amplifier',available:true}],
  workspaceExplorer:{
   mode:'recent',archive:'active',filter:'',page:1,pages:1,totalRows:1,totalWorkspaces:1,
   filters:{age:'7d',showAgentCreated:false,local:false},
   rows:[{workspaceId:'ws-1',path:'/work/amp',name:'Amplifier',chatCount:2,activityCounts:{attention:0,working:0,unread:1,idle:1}}],
  },
  sharedHistory:{},
 };
 const element=(state,ready=true)=>React.createElement(WorkNavigationContext.Provider,{value:nav},
  React.createElement(WorkspaceExplorer,{
   state,
   act:async(a,args)=>{workspaceCalls.push([a,args]);return {accepted:true}},
   filterAct:async(a,args)=>{filterCalls.push([a,args]);return {accepted:true}},
   globalView:state.view,
   ready,
   heading:false,
   layout:'brief',
  }));
 let root;
 await act(async()=>{root=create(element(baseState,true))});
 const toggle=root.root.find(n=>n.type==='button'&&n.props['aria-label']==='Workspace filters (active)');
 assert.equal(toggle.props['data-active'],'true');
 assert.equal(toggle.props['data-local'],'false');
 await act(async()=>{toggle.props.onClick()});
 const labels=root.root.findAllByType('label').map(textOf);
 assert.ok(labels.some(t=>t.includes('Hide agent-created chats')));
 assert.ok(!labels.some(t=>t.includes('Hide pinned chats')),'Workspace filters never hide pinned chats');
 assert.ok(labels.some(t=>t.includes('Only this view')));

 // Default (global mode): changing Hide agent-created updates global view via filterAct, not workspaceAct.
 const agentBox=root.root.findAllByType('label').find(l=>textOf(l).includes('Hide agent-created chats')).findByType('input');
 await act(async()=>{agentBox.props.onChange({target:{checked:false}})});
 assert.deepEqual(filterCalls,[['view.update',{patch:{navShowAgentCreated:true}}]]);
 assert.deepEqual(workspaceCalls,[]);

 // Transitioning to pending (!ready) keeps mode, archive, search text, and open filter tray intact,
 // hides stale rows, and keeps status below the filter tray.
 const pendingState={
  ...baseState,
  view:{...baseState.view,navWorkspaceMode:'recent',navWorkspaceArchive:'archived',navWorkspaceFilter:'amp'},
  workspaceExplorer:undefined,
  navigationResourcePending:{workspaceExplorer:{status:'pending'}},
 };
 const readyWithArchive={
  ...baseState,
  view:{...baseState.view,navWorkspaceMode:'recent',navWorkspaceArchive:'archived',navWorkspaceFilter:'amp'},
  workspaceExplorer:{...baseState.workspaceExplorer,mode:'recent',archive:'archived',filter:'amp'},
 };
 await act(async()=>{root.update(element(readyWithArchive,true))});
 const statusNode=React.createElement('p',{role:'status','data-part':'ws-status'},'Loading workspaces…');
 await act(async()=>{
  root.update(React.createElement(WorkNavigationContext.Provider,{value:nav},
   React.createElement(WorkspaceExplorer,{
    state:pendingState,
    act:async(a,args)=>{workspaceCalls.push([a,args]);return {accepted:true}},
    filterAct:async(a,args)=>{filterCalls.push([a,args]);return {accepted:true}},
    globalView:pendingState.view,
    ready:false,
    status:statusNode,
    heading:false,
    layout:'brief',
   })));
 });
 const trayDuringPending=root.root.find(n=>n.type==='div'&&typeof n.props.className==='string'&&n.props.className.includes('a-home-filter-tray'));
 assert.equal(trayDuringPending.props.hidden,false,'Filter tray must stay open while workspaceExplorer is pending');
 assert.equal(root.root.findAllByProps({'data-workspace-id':'ws-1'}).length,0,'Stale workspace rows are hidden while pending');
 const recentBtn=root.root.findAllByType('button').find(b=>textOf(b)==='Recent');
 assert.equal(recentBtn.props['aria-pressed'],true,'Recent mode stays pressed while pending');
 const archiveSel=root.root.findByProps({'aria-label':'Workspace archive filter'});
 assert.equal(archiveSel.props.value,'archived','Archive filter stays preserved while pending');
 const searchInput=root.root.findByProps({'aria-label':'Filter workspaces'});
 assert.equal(searchInput.props.value,'amp','Search text stays preserved while pending');
 const sectionChildren=root.root.findByType('section').children;
 const trayIdx=sectionChildren.findIndex(c=>c?.props?.className?.includes('a-home-filter-tray'));
 const statusIdx=sectionChildren.findIndex(c=>c?.props?.['data-part']==='ws-status');
 assert.ok(trayIdx>=0&&statusIdx>trayIdx,'Status indicator must render below the filter tray');

 // Opt into local override: seeds navWorkspaceFilters from current effective values.
 filterCalls.length=0;
 await act(async()=>{root.update(element(baseState,true))});
 const scopeBox=root.root.findAllByType('label').find(l=>textOf(l).includes('Only this view')).findByType('input');
 await act(async()=>{scopeBox.props.onChange({target:{checked:true}})});
 assert.deepEqual(filterCalls,[['view.update',{patch:{navWorkspaceFilters:{navAge:'7d',navShowAgentCreated:false}}}]]);

 // Re-render with local override active: aria-label composes both local & active, edits write only to navWorkspaceFilters.
 filterCalls.length=0;
 const localState={...baseState,view:{...baseState.view,navWorkspaceFilters:{navAge:'7d',navShowAgentCreated:false}}};
 await act(async()=>{root.update(element(localState,true))});
 const localToggle=root.root.find(n=>n.type==='button'&&n.props['aria-label']==='Workspace filters (this view only, active)');
 assert.equal(localToggle.props['data-local'],'true');
 assert.equal(localToggle.props['data-active'],'true');
 assert.ok(textOf(localToggle).includes('Local'));
 const localAgentBox=root.root.findAllByType('label').find(l=>textOf(l).includes('Hide agent-created chats')).findByType('input');
 await act(async()=>{localAgentBox.props.onChange({target:{checked:false}})});
 assert.deepEqual(filterCalls,[['view.update',{patch:{navWorkspaceFilters:{navAge:'7d',navShowAgentCreated:true}}}]]);

 // Local Show all clears active while keeping local indicator in aria-label.
 const localClearState={...baseState,view:{...baseState.view,navWorkspaceFilters:{navAge:'all',navShowAgentCreated:true}}};
 await act(async()=>{root.update(element(localClearState,true))});
 const localClearToggle=root.root.find(n=>n.type==='button'&&n.props['aria-label']==='Workspace filters (this view only)');
 assert.equal(localClearToggle.props['data-local'],'true');
 assert.equal(localClearToggle.props['data-active'],'false');

 filterCalls.length=0;
 const useGlobal=root.root.findAllByType('button').find(b=>textOf(b)==='Use global');
 await act(async()=>{useGlobal.props.onClick()});
 assert.deepEqual(filterCalls,[['view.update',{patch:{navWorkspaceFilters:null}}]]);
 await act(async()=>root.unmount());

 // Non-compact sidebar explorer without root filterAct/globalView does NOT render filter controls.
 await act(async()=>{
  root=create(React.createElement(WorkNavigationContext.Provider,{value:nav},
   React.createElement(WorkspaceExplorer,{state:baseState,act:async()=>({accepted:true}),heading:false})));
 });
 assert.equal(root.root.findAll(n=>n.type==='button'&&String(n.props['aria-label']||'').startsWith('Workspace filters')).length,0);
 await act(async()=>root.unmount());
});

test('Home and individual Workspace views default to global filters and support independent local overrides',async()=>{
 const emptyGroups=Object.fromEntries(['attention','unread','working','waiting','paused','idle'].map(k=>[k,{items:[],total:0,pages:1,index:0,start:0,end:0}]));
 const makeModel=(workHome,view)=>({
  state:{
   navigationResources:['workHome'],
   view,
   workHomeContext:{scope:workHome.scope,requestedScope:workHome.requestedScope,workspace:{id:'ws-1',name:'Amplifier',path:'/work/amp'},unavailable:false},
   workHome,
   workspaceShortcuts:[],
  },
  refreshResources(){},
 });

 // 1. Home view: defaults global, supports Only this view local override.
 const homeCalls=[];
 const homeView={navAge:'7d',navShowAgentCreated:false,navHidePinned:false,workHomeScope:'all',workHomeQuery:'',workHomePages:{}};
 const homePage={scope:'all',requestedScope:'all',query:'',age:'7d',showAgentCreated:false,hidePinned:false,localFilters:false,unfilteredTotal:5,requestedPages:{},groups:emptyGroups,items:[]};
 let root;
 await act(async()=>{
  root=create(React.createElement(WorkNavigationContext.Provider,{value:nav},
   React.createElement(AdaptiveWorkChats,{
    model:makeModel(homePage,homeView),
    state:{view:homeView},
    act:async(a,args)=>{homeCalls.push([a,args]);return {accepted:true}},
    presentation:{},
   })));
 });
 const homeScopeBox=root.root.findAllByType('label').find(l=>textOf(l).includes('Only this view')).findByType('input');
 await act(async()=>{homeScopeBox.props.onChange({target:{checked:true}})});
 assert.deepEqual(homeCalls,[['view.update',{patch:{workHomeFilters:{navAge:'7d',navShowAgentCreated:false,navHidePinned:false},workHomePages:{}}}]]);
 await act(async()=>root.unmount());

 // 2. Individual workspace view: stores per-workspace filters locally via onWorkspaceView without touching global.
 const wsRootCalls=[],wsLocalUpdates=[];
 const globalView={navAge:'7d',navShowAgentCreated:false,navHidePinned:false,workWorkspaceChats:{workspaceId:'ws-1',query:'',pages:{}}};
 const wsView={workHomeScope:'ws-1',workHomeQuery:'',workHomeFilter:'all',workHomePages:{}};
 const wsPage={scope:'ws-1',requestedScope:'ws-1',query:'',age:'7d',showAgentCreated:false,hidePinned:false,localFilters:false,unfilteredTotal:5,requestedPages:{},groups:emptyGroups,items:[]};
 await act(async()=>{
  root=create(React.createElement(WorkNavigationContext.Provider,{value:nav},
   React.createElement(AdaptiveWorkChats,{
    model:makeModel(wsPage,globalView),
    state:{view:globalView},
    act:async(a,args)=>{wsRootCalls.push([a,args]);return {accepted:true}},
    presentation:{},
    workspaceId:'ws-1',
    workspaceView:wsView,
    onWorkspaceView:values=>wsLocalUpdates.push(values),
   })));
 });
 const wsAgentBox=root.root.findAllByType('label').find(l=>textOf(l).includes('Hide agent-created chats')).findByType('input');
 await act(async()=>{wsAgentBox.props.onChange({target:{checked:false}})});
 assert.deepEqual(wsRootCalls,[['view.update',{patch:{navShowAgentCreated:true}}]]);

 wsRootCalls.length=0;wsLocalUpdates.length=0;
 const wsScopeBox=root.root.findAllByType('label').find(l=>textOf(l).includes('Only this view')).findByType('input');
 await act(async()=>{wsScopeBox.props.onChange({target:{checked:true}})});
 assert.deepEqual(wsRootCalls,[]);
 assert.deepEqual(wsLocalUpdates,[{workHomeFilters:{navAge:'7d',navShowAgentCreated:false,navHidePinned:false},workHomePages:{}}]);
 await act(async()=>root.unmount());

 // 3. Per-workspace persistence & order-independent query fencing in adaptive-work.js.
 const store=new Map(),browser={sessionStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}};
 const saved=saveWorkspaceChatChoices(browser,'ws-1',{workHomeFilter:'all',workHomeQuery:'',workHomePages:{},workHomeFilters:{navAge:'all',navShowAgentCreated:true,navHidePinned:false}});
 assert.deepEqual(readWorkspaceChatChoices(browser,'ws-1'),saved);
 const q=workspaceChatQuery(saved,'ws-1');
 assert.deepEqual(q,{workspaceId:'ws-1',query:'',pages:{},filters:{navAge:'all',navShowAgentCreated:true,navHidePinned:false}});
 assert.equal(currentWorkspaceChatQuery(q,saved,'ws-1'),true);
 assert.equal(currentWorkspaceChatQuery({workspaceId:'ws-1',query:'',pages:{},filters:{navHidePinned:false,navShowAgentCreated:true,navAge:'all'}},saved,'ws-1'),true,'Property order must not reject an equivalent filter override');
 assert.equal(currentWorkspaceChatQuery({workspaceId:'ws-1',query:'',pages:{}},saved,'ws-1'),false);
 assert.equal(currentWorkPage({...wsPage,age:'all',showAgentCreated:true,localFilters:true},{...wsView,...saved,navAge:'7d',navShowAgentCreated:false},'ws-1'),true);
 assert.equal(currentWorkPage({...wsPage,age:'7d',showAgentCreated:false,localFilters:false},{...wsView,...saved,navAge:'7d',navShowAgentCreated:false},'ws-1'),false);
});

test('retained sidebar workspace rows suppress stale attention badges and counts across global filter changes',async()=>{
 const bootstrap={
  hostInstanceId:'host-1',
  shellBootstrapKey:'boot-1',
  clientId:'client-1',
  resolvedInstances:[{id:'nav-1',package:'builtin.chats'}],
  instanceGenerations:{'nav-1':1},
 };
 const demand={id:1,scope:['chat','workspace','chat',null,null],resources:['workspaceShortcuts','pinnedNavigation']};
 const wsRow={
  workspaceId:'ws-1',name:'Amplifier',path:'/work/amp',chatCount:42,unread:true,
  activityCounts:{attention:3,error:3,working:1},
 };
 const recentScope={mode:'all',workspaceId:null,filter:'',clientId:'client-1',instanceId:'nav-1',generation:1};
 const makeEnvelope=(view,resources,pending={})=>({
  clientId:'client-1',hostInstanceId:'host-1',bootstrapKey:'boot-1',demandId:1,scope:demand.scope,
  instances:{'nav-1':{generation:1,stateRevision:1,resources:{context:{revision:1,value:{view,recentScope}},...resources},pending}},
 });
 const initial=resourceSnapshots(bootstrap,makeEnvelope(
  {navAge:'all',navShowAgentCreated:true,navHidePinned:false},
  {
   workspaceShortcuts:{value:{workspaceShortcuts:[wsRow]}},
   pinnedNavigation:{value:{pinnedNavigation:{items:[{kind:'workspace',row:wsRow}],hasMore:false,total:1}}},
  }),demand,{});

 // Narrowing global navAge while shortcuts & pinned are pending/retry retains workspace identity
 // but suppresses stale attention badges and numeric counts.
 const pendingNarrow=resourceSnapshots(bootstrap,makeEnvelope(
  {navAge:'7d',navShowAgentCreated:true,navHidePinned:false},
  {},
  {workspaceShortcuts:{status:'pending'},pinnedNavigation:{status:'retry',retryAfterMs:250}}),demand,initial);
 const retained=sidebarReadingSnapshot(pendingNarrow['nav-1']);
 assert.equal(retained.workspaceShortcuts[0].workspaceId,'ws-1','Workspace identity stays navigable while pending');
 assert.equal(retained.workspaceShortcuts[0].navigationCountsRetained,true);
 assert.equal(retained.pinnedNavigation.items[0].row.navigationCountsRetained,true);

 // Render WorkspaceRow before filter change (attention badge + count visible), then during pending (suppressed).
 const nav={browse:()=>{},current:null};
 let opened=null;
 let root;
 await act(async()=>{
  root=create(React.createElement(WorkNavigationContext.Provider,{value:nav},
   React.createElement(WorkspaceRow,{
    row:initial['nav-1'].workspaceShortcuts[0],
    state:{view:{navAge:'all'},settings:{workspaces:{showPaths:false}}},
    act:async()=>({accepted:true}),
    now:Date.now(),
    open:r=>{opened=r.workspaceId},
    compact:true,
   })));
 });
 assert.ok(root.root.findAllByProps({'data-kind':'attention'}).length>0,'Attention badge renders before filter change');
 await act(async()=>{
  root.update(React.createElement(WorkNavigationContext.Provider,{value:nav},
   React.createElement(WorkspaceRow,{
    row:retained.workspaceShortcuts[0],
    state:{view:{navAge:'7d'},settings:{workspaces:{showPaths:false}}},
    act:async()=>({accepted:true}),
    now:Date.now(),
    open:r=>{opened=r.workspaceId},
    compact:true,
   })));
 });
 assert.equal(root.root.findAllByProps({'data-kind':'attention'}).length,0,'Stale attention badge must be suppressed while counts are pending');
 assert.equal(root.root.findAllByProps({'aria-label':'42 chats'}).length,0,'Stale chat count must not be presented as current');
 const openBtn=root.root.findAllByType('button').find(b=>textOf(b).includes('Amplifier'));
 await act(async()=>{openBtn.props.onClick()});
 assert.equal(opened,'ws-1','Retained workspace link must remain usable');
 await act(async()=>root.unmount());

 // Changing navHidePinned does NOT affect workspace counts, so counts remain current.
 const hidePinnedPending=resourceSnapshots(bootstrap,makeEnvelope(
  {navAge:'all',navShowAgentCreated:true,navHidePinned:true},
  {},
  {workspaceShortcuts:{status:'pending'},pinnedNavigation:{status:'pending'}}),demand,initial);
 const hidePinnedRetained=sidebarReadingSnapshot(hidePinnedPending['nav-1']);
 assert.equal(hidePinnedRetained.workspaceShortcuts[0].navigationCountsRetained,undefined,'navHidePinned must not mark workspace counts pending');
 assert.equal(hidePinnedRetained.pinnedNavigation.items[0].row.navigationCountsRetained,undefined);

 // Once fresh counts arrive, badges and counts display cleanly again.
 const freshRow={...wsRow,chatCount:2,unread:false,activityCounts:{}};
 const readyAfter=resourceSnapshots(bootstrap,makeEnvelope(
  {navAge:'7d',navShowAgentCreated:true,navHidePinned:false},
  {
   workspaceShortcuts:{value:{workspaceShortcuts:[freshRow]}},
   pinnedNavigation:{value:{pinnedNavigation:{items:[{kind:'workspace',row:freshRow}],hasMore:false,total:1}}},
  }),demand,pendingNarrow);
 assert.equal(readyAfter['nav-1'].workspaceShortcuts[0].navigationCountsRetained,undefined);
 assert.equal(readyAfter['nav-1'].workspaceShortcuts[0].chatCount,2);
});
