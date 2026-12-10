import test from 'node:test';
import assert from 'node:assert/strict';
import {navigationSnapshot} from '../src/shell/navigation-snapshot.js';
import {createConversationNavigation} from '../src/conversation-navigation.js';

test('late sidebar snapshots cannot override pending or confirmed selection',()=>{
 const old={selectedSessionId:'old',selectedWorkspaceId:'work',chatNavigation:{items:[]}};
 const pending={selectedSessionId:'new',selectedWorkspaceId:'other',navigationPending:true};
 const shown=navigationSnapshot(old,pending);
 assert.equal(shown.selectedSessionId,'new');assert.equal(shown.navigationPending,true);
 assert.equal(shown.chatNavigation,old.chatNavigation);
 assert.equal(navigationSnapshot(old,{...pending,navigationPending:false}).selectedSessionId,'new');
 assert.equal(navigationSnapshot(shown,pending),shown);
 const failed=navigationSnapshot(shown,{selectedSessionId:'old',selectedWorkspaceId:'work'});
 assert.equal(failed.selectedSessionId,'old');assert.equal(failed.navigationPending,false);
});

test('a chat visible only in a sidebar page can enter immediate loading',()=>{
 const navigation=createConversationNavigation();
 const state={selectedSessionId:'old',sessions:[{id:'old',messages:[{text:'Old history'}]}],view:{},client:{hostInstanceId:'host'}};
 const token=navigation.begin(state,'new',{id:'new',title:'Another page',workspaceId:'work'});
 assert.ok(token);
 const shown=navigation.apply(state);
 assert.equal(shown.selectedSessionId,'new');
 assert.deepEqual(shown.sessions.find(row=>row.id==='new').messages,[]);
 assert.equal(shown.sessions.find(row=>row.id==='new').historyLoading,true);
});

test('workspace browsing keeps its own scope while the active chat stays selected',()=>{
 const state={selectedSessionId:'chat-a',selectedWorkspaceId:'a',view:{workSurface:'workspace',workWorkspaceId:'b'}};
 const response={selectedSessionId:'chat-a',selectedWorkspaceId:'b',workspaces:[{id:'b'}],view:{}};
 const shown=navigationSnapshot(response,state);
 assert.equal(shown.selectedWorkspaceId,'b');assert.equal(shown.selectedSessionId,'chat-a');
 assert.equal(shown.view.workWorkspaceId,'b');assert.equal(shown.navigationWorkspacePending,false);
 assert.equal(navigationSnapshot(shown,state),shown);
 const stale=navigationSnapshot({...response,selectedWorkspaceId:'a'},state);
 assert.equal(stale.selectedWorkspaceId,'b');assert.equal(stale.navigationWorkspacePending,true);
 assert.equal(navigationSnapshot(stale,state).navigationWorkspacePending,true);
 const returned=navigationSnapshot(shown,{...state,view:{workSurface:'chat'}});
 assert.equal(returned.selectedWorkspaceId,'a');assert.equal(returned.view.workWorkspaceId,null);
 assert.equal(returned.navigationWorkspacePending,true);
});

test('an explicitly pinned navigation component retains its workspace scope',()=>{
 const shown=navigationSnapshot({selectedWorkspaceId:'pinned',view:{}},{selectedWorkspaceId:'a',selectedSessionId:'chat-a',view:{workSurface:'workspace',workWorkspaceId:'b'}},{mode:'pinned',workspaceId:'pinned'});
 assert.equal(shown.selectedWorkspaceId,'pinned');assert.equal(shown.navigationWorkspacePending,false);
 assert.equal(shown.view.workWorkspaceId,null);
});

test('a delayed module view cannot restore a different shared activity range',()=>{
 const old={selectedWorkspaceId:'a',view:{navAge:'all'},sidebarNavigation:{search:{scope:{age:'all'},items:[{id:'old'}]}}};
 const state={selectedWorkspaceId:'a',view:{navAge:'24h',workSurface:'chats'}};
 const next=navigationSnapshot(old,state);
 assert.equal(next.view.navAge,'24h');
 assert.equal(next.sidebarNavigation,old.sidebarNavigation,'Retain scope evidence, never relabel the old page');
 assert.equal(next.sidebarNavigation.search.scope.age,'all');
 assert.equal(navigationSnapshot(next,state),next);
 assert.equal(navigationSnapshot(old,state,undefined,false).view.navAge,'all',
  'Independent custom module view stays under its own contract');
});

test('workspace aggregate witnesses cannot be relabeled by the shared age overlay',()=>{
 const state={selectedWorkspaceId:'a',view:{navAge:'24h'}};
 const old={selectedWorkspaceId:'a',view:{navAge:'all'},
  workspaceExplorer:{rows:[{chatCount:25}]},workspaceShortcuts:[{chatCount:25}],
  navigationResources:['workspaceExplorer','workspaceShortcuts'],
  navigationResourceAges:{workspaceExplorer:'all',workspaceShortcuts:'all'}};
 const waiting=navigationSnapshot(old,state);
 assert.equal(waiting.workspaceExplorer,undefined);assert.equal(waiting.workspaceShortcuts,undefined);
 assert.deepEqual(waiting.navigationResources,[]);
 assert.equal(waiting.navigationResourcePending.workspaceExplorer.status,'pending');
 assert.equal(navigationSnapshot(waiting,state),waiting);
 const current={...old,view:{navAge:'24h'},navigationResourceAges:{workspaceExplorer:'24h',workspaceShortcuts:'24h'}};
 assert.equal(navigationSnapshot(current,state).workspaceShortcuts,current.workspaceShortcuts);
 assert.equal(navigationSnapshot(old,state,undefined,false).workspaceShortcuts,old.workspaceShortcuts);
});

test('focus preference and revision transitions withdraw every old membership and retained sidebar page',()=>{
 for(const [before,after] of [[{},{focusOnMyChats:true,focusOnMyChatsRevision:1}],
  [{focusOnMyChats:true,focusOnMyChatsRevision:1},{focusOnMyChats:false,focusOnMyChatsRevision:2}],
  [{focusOnMyChats:true,focusOnMyChatsRevision:1},{focusOnMyChats:true,focusOnMyChatsRevision:3}]]){
  const page={items:[{id:'old'}],scope:{mode:'all'}};
  const old={selectedWorkspaceId:'a',settings:{...before,workspaces:{showPaths:true}},view:{},
   recentNavigation:page,recentShortcuts:page.items,pinnedNavigation:page,workHome:{groups:{idle:page}},
   workStatusWorking:page,workspaceShortcuts:[{chatCount:40}],workspaceExplorer:{totalChats:40},
   sidebarNavigation:{search:page,workspace:page,recent:page,pinned:page,recentView:{navFilter:'saved'}},
   navigationResources:['recentNavigation','workHome','workStatusWorking','workspaceExplorer','sidebarSearch'],
   navigationResourceRetained:{recentNavigation:{recentNavigation:page},workspaceShortcuts:{workspaceShortcuts:[{chatCount:40}]}}},
   state={selectedWorkspaceId:'a',settings:after,view:{}},baseline=structuredClone(old);
  const next=navigationSnapshot(old,state);
  assert.equal(next.settings.focusOnMyChats,after.focusOnMyChats);
  assert.equal(next.settings.focusOnMyChatsRevision,after.focusOnMyChatsRevision);
  assert.deepEqual(next.settings.workspaces,{showPaths:true});
  for(const field of ['recentNavigation','recentShortcuts','pinnedNavigation','workHome','workStatusWorking','workspaceShortcuts','workspaceExplorer'])
   assert.equal(next[field],undefined,field);
  assert.deepEqual(next.navigationResources,[]);
  assert.deepEqual(next.navigationResourceRetained,{});
  assert.deepEqual(next.sidebarNavigation,{recentView:{navFilter:'saved'}});
  for(const field of ['recentNavigation','pinnedNavigation','workHome','workStatusWorking','workspaceShortcuts','workspaceExplorer','sidebarSearch'])
   assert.equal(next.navigationResourcePending[field].status,'pending');
  assert.equal(navigationSnapshot(next,state),next,'Repeated overlays do not manufacture fresh evidence');
  assert.deepEqual(old,baseline);
  assert.equal(navigationSnapshot(old,state,undefined,false).recentNavigation,page,'Independent custom modules are not rewritten');
 }
});

test('matching preference witnesses and legacy Off snapshots keep authoritative pages unchanged',()=>{
 for(const settings of [undefined,{focusOnMyChats:false},{focusOnMyChats:true,focusOnMyChatsRevision:4}]){
  const page={items:[{id:'current'}],scope:settings?.focusOnMyChats?{focusOnMyChats:true}:{}};
  const shown=navigationSnapshot({settings,recentNavigation:page,view:{},navigationResourceFocus:{recentNavigation:settings?.focusOnMyChats}},{settings,view:{}});
  assert.equal(shown.recentNavigation,page);
 }
});

test('new context cannot cover stale payloads; only the mismatched named pages are withdrawn',()=>{
 for(const focused of [false,true]){
  const settings={focusOnMyChats:focused,focusOnMyChatsRevision:4};
  const current={items:[{id:'current'}],scope:focused?{focusOnMyChats:true}:{}};
  const old={items:[{id:'stale'}],scope:focused?{}:{focusOnMyChats:true}};
  const snapshot={settings,view:{},recentNavigation:old,recentShortcuts:old.items,pinnedNavigation:current,
   sidebarNavigation:{search:old,workspace:current,recentView:{navFilter:'kept'}},
   navigationResources:['recentNavigation','pinnedNavigation','sidebarSearch','sidebarWorkspace'],
   navigationResourceFocus:{recentNavigation:focused,pinnedNavigation:focused,sidebarSearch:focused,sidebarWorkspace:focused},
   navigationResourceRetained:{workStatusIdle:{workStatusIdle:old}}};
  const shown=navigationSnapshot(snapshot,{settings,view:{}});
  assert.equal(shown.recentNavigation,undefined);
  assert.equal(shown.recentShortcuts,undefined);
  assert.equal(shown.sidebarNavigation.search,undefined);
  assert.equal(shown.pinnedNavigation,current);
  assert.equal(shown.sidebarNavigation.workspace,current);
  assert.deepEqual(shown.sidebarNavigation.recentView,{navFilter:'kept'});
  assert.deepEqual(shown.navigationResources,['pinnedNavigation','sidebarWorkspace']);
  assert.deepEqual(shown.navigationResourceRetained,{});
  assert.equal(shown.navigationResourcePending.recentNavigation.status,'pending');
  assert.equal(shown.navigationResourcePending.workStatusIdle.status,'pending');
  assert.equal(navigationSnapshot(shown,{settings,view:{}}),shown);
 }
});

test('snapshot overlays fence wrapper witnesses on arrays and aggregates without relabeling counts',()=>{
 for(const focused of [false,true]){
  const settings={focusOnMyChats:focused,focusOnMyChatsRevision:4};
  const snapshot={settings,view:{navAge:'all'},workspaceShortcuts:[{chatCount:12}],workspaceExplorer:{totalChats:12},workspaceOverview:{totalChats:12},
   navigationResourceAges:{workspaceShortcuts:'all',workspaceExplorer:'all'},
   navigationResources:['workspaceShortcuts','workspaceExplorer','workspaceOverview'],
   navigationResourceFocus:{workspaceShortcuts:!focused,workspaceExplorer:!focused,workspaceOverview:focused}};
  const shown=navigationSnapshot(snapshot,{settings,view:{navAge:'all'}});
  assert.equal(shown.workspaceShortcuts,undefined);assert.equal(shown.workspaceExplorer,undefined);
  assert.equal(shown.workspaceOverview,snapshot.workspaceOverview);
  assert.deepEqual(shown.navigationResources,['workspaceOverview']);
  assert.deepEqual(shown.navigationResourceFocus,{workspaceOverview:focused});
  assert.equal(shown.navigationResourcePending.workspaceShortcuts.status,'pending');
  assert.equal(shown.navigationResourcePending.workspaceExplorer.status,'pending');
  assert.equal(navigationSnapshot(shown,{settings,view:{navAge:'all'}}),shown);
 }
});

test('focused retained aggregate wrappers cannot survive an overlay with newer context',()=>{
 const settings={focusOnMyChats:true,focusOnMyChatsRevision:5};
 const snapshot={settings,view:{},navigationResourceRetained:{workspaceShortcuts:{focusOnMyChats:false,workspaceShortcuts:[{chatCount:12}]}}};
 const shown=navigationSnapshot(snapshot,{settings,view:{}});
 assert.deepEqual(shown.navigationResourceRetained,{});
 assert.equal(shown.navigationResourcePending.workspaceShortcuts.status,'pending');
 assert.equal(navigationSnapshot(shown,{settings,view:{}}),shown);
});
