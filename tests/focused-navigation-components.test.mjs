import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useState} from 'react';
import {create} from 'react-test-renderer';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
const vite=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {AdaptiveWorkChats}=await vite.ssrLoadModule('/src/adaptive-work.jsx');
const {ChatRow,ChatSearch,ConversationList,useRecentShortcuts}=await vite.ssrLoadModule('/src/shell/navigation-components.jsx');
const {chatPage}=await vite.ssrLoadModule('/src/chat-navigation.js');
const {resourceSnapshots}=await vite.ssrLoadModule('/src/shell/resources.js');
const {navigationSnapshot}=await vite.ssrLoadModule('/src/shell/navigation-snapshot.js');
const {ThreadHierarchyContext}=await vite.ssrLoadModule('/src/thread-hierarchy.jsx');
const {WorkNavigationContext}=await vite.ssrLoadModule('/src/work-navigation.js');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>vite.close());

const workspace={id:'exact-workspace',name:'Workspace',path:'/exact/workspace'};
const settings={focusOnMyChats:true,focusOnMyChatsRevision:1};
const localView={workHomeView:'brief',workHomeScope:workspace.id,workHomeFilter:'all',workHomeQuery:'',workHomePages:{}};
const page=items=>({items,total:items.length,index:0,pages:1,start:0,end:items.length});
const snapshot=(mode='primary',items=[],focusOnMyChats=true)=>({
 settings,navigationResources:['workHome'],view:{},
 workHomeContext:{scope:workspace.id,requestedScope:workspace.id,workspace},
 workHome:{scope:workspace.id,requestedScope:workspace.id,query:'',requestedPages:{},mode,focusOnMyChats,
  groups:Object.fromEntries(['attention','unread','working','waiting','paused','idle'].map(kind=>[kind,{...page(kind==='idle'?items:[]),scope:focusOnMyChats?{focusOnMyChats:true}:{}}]))},
});
const rootState={settings,selectedSessionId:'selected-elsewhere',selectedWorkspaceId:'other',
 view:{workSurface:'workspace',workWorkspaceId:workspace.id,workWorkspaceChats:{workspaceId:workspace.id,query:'',pages:{}}}};
const wrap=(children,open=()=>{})=>React.createElement(WorkNavigationContext.Provider,{value:{newChat(){}}},
 React.createElement(ThreadHierarchyContext.Provider,{value:{open}},children));

test('workspace My chats / All stays local to Chats, keeps the exact workspace and rejects delayed primary pages',async()=>{
 let root,currentSnapshot=snapshot('primary',[{id:'primary',title:'Primary chat'}]);
 const writes=[],choices=[];
 function Fixture(){
  const [state,setState]=useState(rootState),[view,setView]=useState(localView);
  const dispatch=async(name,args)=>{
   writes.push([name,args]);assert.equal(name,'view.update');
   setState(value=>({...value,view:{...value.view,...args.patch}}));return {accepted:true};
  };
  return wrap(React.createElement(AdaptiveWorkChats,{model:{state:currentSnapshot},state,act:dispatch,
   workspaceId:workspace.id,workspaceView:view,onWorkspaceView:patch=>{
    choices.push(patch);setView(value=>({...value,...patch}));
   }}));
 }
 try{
  await act(async()=>{root=create(React.createElement(Fixture))});
  assert.equal(writes.length,0);
  const toggle=()=>root.root.findByProps({'aria-label':'Workspace chats to show'});
  assert.equal(toggle().findAllByType('button')[0].props['aria-pressed'],true);
  await act(async()=>toggle().findAllByType('button')[1].props.onClick());
  assert.deepEqual(choices,[{workHomeChatMode:'all',workHomeQuery:'',workHomePages:{}}]);
  assert.deepEqual(writes,[['view.update',{patch:{workWorkspaceChats:{workspaceId:workspace.id,query:'',pages:{},mode:'all'}}}]]);
  assert.equal(toggle().findAllByType('button')[1].props['aria-pressed'],true);
  assert.equal(root.root.findAllByProps({'data-session-id':'primary'}).length,0,'Old primary page is not relabeled All');
  assert.match(JSON.stringify(root.toJSON()),/Loading your work/);
  currentSnapshot=snapshot('all',[{id:'worker',title:'Worker chat',thread:{role:'subordinate',parentId:'parent-id',rootId:'parent-id',counts:{total:0}}}]);
  await act(async()=>root.update(React.createElement(Fixture)));
  assert.equal(root.root.findAllByProps({'data-session-id':'worker'}).length,1);
  assert.match(JSON.stringify(root.toJSON()),/Under .*parent-id/);
  assert.equal(writes.length,1,'Page arrival does not issue another request');
  await act(async()=>toggle().findAllByType('button')[0].props.onClick());
  assert.deepEqual(writes.at(-1),['view.update',{patch:{workWorkspaceChats:{workspaceId:workspace.id,query:'',pages:{}}}}]);
  assert.equal(root.root.findAllByProps({'data-session-id':'worker'}).length,0,'Old All page cannot answer My chats');
  assert.ok(writes.every(([,args])=>Object.keys(args.patch).length===1&&!Object.hasOwn(args.patch,'selectedSessionId')));
 }finally{await act(async()=>root?.unmount())}
});

test('workspace toggle preserves pending search text and resets only its page cursor',async()=>{
 let root,view={...localView,workHomePages:{idle:3}},state={...rootState,view:{...rootState.view,
  workWorkspaceChats:{workspaceId:workspace.id,query:'',pages:{idle:3}}}};
 const changes=[];
 const element=()=>wrap(React.createElement(AdaptiveWorkChats,{model:{state:snapshot()},state,act:async()=>({accepted:true}),
  workspaceId:workspace.id,workspaceView:view,onWorkspaceView:patch=>{changes.push(patch);view={...view,...patch}}}));
 try{
  await act(async()=>{root=create(element())});
  await act(async()=>root.root.findByProps({'aria-label':'Search your work'}).props.onChange({target:{value:'typed before toggle'}}));
  await act(async()=>root.root.findByProps({'aria-label':'Workspace chats to show'}).findAllByType('button')[1].props.onClick());
  assert.deepEqual(changes,[{workHomeChatMode:'all',workHomeQuery:'typed before toggle',workHomePages:{}}]);
 }finally{await act(async()=>root?.unmount())}
});

test('workspace toggle and lineage stay absent when focus is Off or on the global Home surface',()=>{
 const row={id:'worker',title:'Worker chat',thread:{role:'subordinate',parentId:'parent-id',counts:{total:2,working:1,attention:0}}};
 const off={focusOnMyChats:false,focusOnMyChatsRevision:2};
 const render=(state,model,workspaceId,workspaceView)=>renderToStaticMarkup(wrap(React.createElement(AdaptiveWorkChats,{
  state,model:{state:model},act(){},workspaceId,workspaceView,onWorkspaceView(){},
 })));
 const offHtml=render({...rootState,settings:off},{...snapshot('primary',[row],false),settings:off},workspace.id,{...localView,workHomeChatMode:'all'});
 assert.match(offHtml,/Worker chat/);
 assert.doesNotMatch(offHtml,/Workspace chats to show|a-thread-summary|Under parent-id/);
 const homeView={...localView,workHomeScope:workspace.id};
 const homeHtml=render({...rootState,view:homeView},snapshot('primary',[row]),null);
 assert.doesNotMatch(homeHtml,/Workspace chats to show|Under parent-id/);
 assert.match(homeHtml,/Sub-threads \(2\)/,'Home retains the rollup without widening its membership');
 const lateHtml=render(rootState,{...snapshot('primary',[row]),settings:off},workspace.id,localView);
 assert.doesNotMatch(lateHtml,/Worker chat/);
 assert.match(lateHtml,/Loading your work/,'A fresh global preference fences a delayed module snapshot immediately');
});

test('workHome data with stale focus witnesses stays hidden under a fresh settings context',()=>{
 const row={id:'old',title:'Stale membership'};
 const render=(model,state)=>renderToStaticMarkup(wrap(React.createElement(AdaptiveWorkChats,{
  state,model:{state:model},act(){},workspaceId:workspace.id,workspaceView:localView,onWorkspaceView(){},
 })));
 for(const focused of [false,true]){
  const currentSettings={focusOnMyChats:focused,focusOnMyChatsRevision:4},state={...rootState,settings:currentSettings};
  const stale={...snapshot('primary',[row],!focused),settings:currentSettings};
  assert.doesNotMatch(render(stale,state),/Stale membership/);
  const current={...snapshot('primary',[row],focused),settings:currentSettings};
  assert.match(render(current,state),/Stale membership/);
  current.workHome.groups.attention.scope=focused?{}:{focusOnMyChats:true};
  assert.doesNotMatch(render(current,state),/Stale membership/,'Even an empty mismatched group invalidates the whole result');
 }
});

test('row and work-card hierarchy openers do not select chats or nest interactive buttons',async()=>{
 let root;const opens=[],selects=[];
 const row={id:'parent',title:'Parent chat',thread:{role:'primary',counts:{total:3,working:1,attention:2}}};
 const opener=(chat,trigger)=>opens.push([chat.id,trigger]);
 try{
  await act(async()=>{root=create(wrap(React.createElement(React.Fragment,null,
   React.createElement(ChatRow,{chat:row,model:{state:{settings},choose:id=>selects.push(id)},now:1}),
   React.createElement(AdaptiveWorkChats,{model:{state:snapshot('primary',[row])},state:rootState,act:(...args)=>selects.push(args),
    workspaceId:workspace.id,workspaceView:localView,onWorkspaceView(){}}),
  ),opener))});
  const buttons=root.root.findAll(node=>node.type==='button'&&node.props.className?.includes('a-thread-summary'));
  assert.equal(buttons.length,2);
  const trigger={};
  for(const button of buttons){
   let parent=button.parent;while(parent){assert.notEqual(parent.type,'button');parent=parent.parent}
   await act(async()=>button.props.onClick({currentTarget:trigger}));
  }
  assert.deepEqual(opens,[['parent',trigger],['parent',trigger]]);
  assert.deepEqual(selects,[]);
 }finally{await act(async()=>root?.unmount())}
});

test('Recent clears its locally accepted reading page when the focus preference or revision changes',async()=>{
 let root,api;
 const scope={mode:'all',workspaceId:null,filter:'',age:'all',section:'shortcuts',selectedSessionId:null,limit:20,showAgentCreated:false};
 let current={settings:{focusOnMyChats:false},view:{},recentNavigation:{...page([{id:'old'}]),scope,limit:20,remaining:0}};
 const host={subscribe:()=>()=>{},getSnapshot:()=>current};
 function Probe(){api=useRecentShortcuts(host,current,async()=>({accepted:true}));return null}
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  assert.equal(api.page.items[0].id,'old');
  current={...current,settings,recentNavigation:undefined,navigationResourcePending:{recentNavigation:{status:'pending'}}};
  await act(async()=>root.update(React.createElement(Probe)));
  assert.deepEqual(api.page.items,[]);
  current={...current,recentNavigation:{...page([{id:'focused'}]),scope:{...scope,focusOnMyChats:true,threadMode:'primary'},limit:20,remaining:0},navigationResourcePending:{}};
  await act(async()=>root.update(React.createElement(Probe)));
  assert.equal(api.page.items[0].id,'focused');
  current={...current,settings:{...settings,focusOnMyChatsRevision:3},recentNavigation:undefined};
  await act(async()=>root.update(React.createElement(Probe)));
  assert.deepEqual(api.page.items,[]);
 }finally{await act(async()=>root?.unmount())}
});

test('Recent cannot initially or later accept an old page under newer focus settings',async()=>{
 let root,api;
 const base={mode:'all',workspaceId:null,filter:'',age:'all',section:'shortcuts',selectedSessionId:null,limit:20,showAgentCreated:false};
 const legacy={...page([{id:'legacy'}]),scope:base,limit:20,remaining:0};
 const focused={...legacy,items:[{id:'focused'}],scope:{...base,focusOnMyChats:true,threadMode:'primary'}};
 let current={settings,view:{},recentNavigation:legacy,recentScope:{...base}};
 const host={subscribe:()=>()=>{},getSnapshot:()=>current};
 function Probe(){api=useRecentShortcuts(host,current,async()=>({accepted:true}));return null}
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  assert.deepEqual(api.page.items,[]);assert.equal(api.busy,true);
  current={...current,recentNavigation:focused};
  await act(async()=>root.update(React.createElement(Probe)));
  assert.equal(api.page.items[0].id,'focused','Old Recent context cannot override current focus preference');
  current={...current,settings:{focusOnMyChats:false,focusOnMyChatsRevision:2},recentScope:{...base,focusOnMyChats:true}};
  await act(async()=>root.update(React.createElement(Probe)));
  assert.deepEqual(api.page.items,[]);
  current={...current,recentNavigation:legacy};
  await act(async()=>root.update(React.createElement(Probe)));
  assert.equal(api.page.items[0].id,'legacy');
 }finally{await act(async()=>root?.unmount())}
});

// Shape transcribed from production pairing thread-pairing-ON9UB1/result.json,
// failureState.shell.shellResources. IDs and paths are fixture-local; fields
// deliberately absent in that capture must stay absent here.
function productionNavigation(){
 const parent={id:'parent',title:'Parent',workspaceId:'w',workspace:'/fixture',workspaceName:'Workspace',pinned:true,
  thread:{role:'primary',origin:'unknown',parentId:null,rootId:'parent',counts:{total:54,working:0,attention:1}}};
 const worker={id:'worker',title:'Worker child',workspaceId:'w',workspace:'/fixture',workspaceName:'Workspace',
  thread:{role:'subordinate',origin:'worker',parentId:'parent',rootId:'parent',counts:{total:0,working:0,attention:0}}};
 const recentScope={mode:'all',workspaceId:null,filter:'',age:'all',clientId:'client',instanceId:'chats',generation:0};
 const context={focusOnMyChats:true,settings,view:{navAge:'all',navChatScope:'all',navRecentLimit:20,navThreadMode:null,
  workSurface:'chats',navRecentView:{navArchive:'active',navCollection:null,navFilter:'Worker child',navStatusFilter:'all',navLocationFilter:'all',navSort:'activity'}},
  selectedSessionId:'parent',selectedWorkspaceId:'w',workspaces:[{id:'w',path:'/fixture',available:true}],
  library:{bounded:true,workspaceCount:1},recentScope,sharedHistory:{},pinnedItemIds:['session:parent']};
 const recentNavigation={total:1,remaining:0,limit:20,start:0,end:1,dataRevision:25,items:[parent],
  scope:{mode:'all',workspaceId:null,filter:'',selectedSessionId:'parent',focusOnMyChats:true,threadMode:'primary',
   age:'all',section:'shortcuts',limit:20,viewRevision:0,clientId:'client',instanceId:'chats',generation:0}};
 const search={...page([worker]),scope:{mode:'all',workspaceId:null,filter:'Worker child',selectedSessionId:'parent',
  focusOnMyChats:true,threadMode:'all',age:'all',group:'recent',section:'search'}};
 const pinnedNavigation={items:[{id:'session:parent',kind:'session',row:parent}],total:1,index:0,pages:1,start:0,end:1};
 const bootstrap={clientId:'client',hostInstanceId:'host',shellBootstrapKey:'key',resolvedInstances:[{id:'chats',package:'builtin.chats'}],instanceGenerations:{chats:0}};
 const demand={id:4,scope:['parent','w','chats',null,null],resources:['pinnedNavigation','recentNavigation','sidebarSearch']};
 const envelope={clientId:'client',hostInstanceId:'host',bootstrapKey:'key',demandId:4,scope:demand.scope,
  instances:{chats:{generation:0,stateRevision:10,pending:{},resources:{
   context:{revision:10,value:context},
   pinnedNavigation:{revision:3,value:{focusOnMyChats:true,pinnedNavigation}},
   recentNavigation:{revision:3,value:{focusOnMyChats:true,recentNavigation}},
   sidebarSearch:{revision:3,value:{focusOnMyChats:true,sidebarNavigation:{search,recentView:context.view.navRecentView}}},
  }}}};
 const state=navigationSnapshot(resourceSnapshots(bootstrap,envelope,demand).chats,context);
 return {state,search,parent,worker};
}

test('production focused Search, Recent and scope-less mixed pins render from the same current shell resource response',()=>{
 const {state,search}=productionNavigation();
 assert.equal(Object.hasOwn(state.recentScope,'focusOnMyChats'),false);
 assert.equal(Object.hasOwn(state.recentNavigation.scope,'showAgentCreated'),false);
 assert.equal(Object.hasOwn(state.pinnedNavigation,'scope'),false);
 const host={clientId:'client',instanceId:'chats',getSnapshot:()=>state,subscribe:()=>()=>{},dispatch(){throw Error('Passive render cannot dispatch')}};
 const view={...state.view,...state.sidebarNavigation.recentView,...state.view.navRecentView,navChatScope:'all'};
 const result=chatPage({...state,view},undefined,{section:'search'});
 assert.equal(result,search);
 const html=renderToStaticMarkup(React.createElement(WorkNavigationContext.Provider,{value:{sidebarView:{}}},
  React.createElement(React.Fragment,null,React.createElement(ConversationList,{host}),
   React.createElement(ChatSearch,{page:result,model:{state,host,choose(){}},view,viewAct:host.dispatch,now:1}))));
 assert.match(html,/aria-label="Worker child"/);
 assert.match(html,/aria-label="Pinned items"/);
 assert.equal((html.match(/data-session-id="parent"/g)||[]).length,2,'Parent renders once in Pins and once in Recent');
 assert.doesNotMatch(html,/Searching|Loading recent chats|Loading pinned chats/);
});

test('focused Recent paging and reconciliation omit legacy writes while preserving its saved Off preference',async()=>{
 const f=productionNavigation(),calls=[];
 let current={...f.state,view:{...f.state.view,navShowAgentCreated:true}},api,root;
 const listeners=new Set();
 const host={clientId:'client',instanceId:'chats',getSnapshot:()=>current,subscribe:listener=>{listeners.add(listener);return()=>listeners.delete(listener)},
  refreshResources:async()=>current};
 const dispatch=async(name,args)=>{
  calls.push([name,args]);
  current={...current,view:{...current.view,...args.patch},recentNavigation:{...current.recentNavigation,limit:args.patch.navRecentLimit,
   scope:{...current.recentNavigation.scope,limit:args.patch.navRecentLimit,viewRevision:1}}};
  listeners.forEach(listener=>listener());return {accepted:true};
 };
 function Probe(){api=useRecentShortcuts(host,current,dispatch);return null}
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  assert.equal(api.busy,false);assert.equal(api.page.items[0].id,'parent');
  await act(async()=>api.change({limit:40}));
  assert.deepEqual(calls,[['view.update',{patch:{navRecentLimit:40}}]]);
  assert.equal(current.view.navShowAgentCreated,true,'Focused paging cannot clobber the saved legacy preference');
  assert.equal(api.page.limit,40);assert.equal(api.busy,false);assert.equal(api.error,'');
  await act(async()=>api.retry());
  assert.equal(calls.length,1,'Read reconciliation is not a write replay');
  assert.equal(api.error,'');assert.equal(api.settings.showAgentCreated,true);
 }finally{await act(async()=>root?.unmount())}
});