import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useState} from 'react';
import {create} from 'react-test-renderer';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
const vite=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {AdaptiveWorkChats}=await vite.ssrLoadModule('/src/adaptive-work.jsx');
const {ChatRow,useRecentShortcuts}=await vite.ssrLoadModule('/src/shell/navigation-components.jsx');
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
  current={...current,recentNavigation:{...page([{id:'focused'}]),scope:{...scope,focusOnMyChats:true},limit:20,remaining:0},navigationResourcePending:{}};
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
 const focused={...legacy,items:[{id:'focused'}],scope:{...base,focusOnMyChats:true}};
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