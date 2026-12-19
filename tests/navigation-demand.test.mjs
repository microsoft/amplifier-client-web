import test from 'node:test';
import assert from 'node:assert/strict';
import {navigationResources,hasNavigationResource,statusGroupBadgeCount} from '../src/shell/navigation-demand.js';

import {shellScope} from '../src/shell/resources.js';

const sidebar=['pinnedNavigation','recentNavigation','workspaceShortcuts'];
test('Canvas demand tolerates bootstrap without state and follows only visible overview',()=>{
 for(const state of [null,undefined])assert.deepEqual(navigationResources(state,false),[]);
 const state={canvas:{open:true},view:{canvasDraft:{library:true}}};
 assert.deepEqual(navigationResources(state,false),['recentNavigation','workspaceShortcuts']);
 assert.deepEqual(navigationResources({...state,canvas:{open:false}},false),[]);
 assert.deepEqual(navigationResources({...state,view:{settingsCanvas:true}},false),[]);
});
test('Status requests open groups plus unread even when collapsed, independently of Home filters; hidden navigation requests no rows',()=>{
 const view={navMode:'status',navStatusCollapsed:['idle','working','waiting','paused'],workHomeScope:'project',workHomeQuery:'private search'};
 assert.deepEqual(navigationResources({view}),['workStatusAttention','workStatusUnread']);
 assert.deepEqual(navigationResources({view:{...view,navStatusCollapsed:['attention','unread','working','waiting','paused','idle']}}),['workStatusUnread']);
 assert.deepEqual(navigationResources({view},true,false),sidebar,'Replacing standard Chats restores Browse demand for remaining navigation');
 assert.deepEqual(navigationResources({view},false),[]);
 assert.deepEqual(navigationResources({view:{...view,workSurface:'home'}},false),['workHome','workspaceShortcuts']);
 assert.deepEqual(navigationResources({view:{...view,workSurface:'home'}}),['workHome','workStatusAttention','workStatusUnread','workspaceShortcuts']);
 assert.deepEqual(navigationResources({view:{workSurface:'chats'}},false),['sidebarSearch']);
 assert.deepEqual(navigationResources({view:{...view,navStatusCollapsed:['idle','working']}}),
  ['workStatusAttention','workStatusPaused','workStatusUnread','workStatusWaiting']);
});
test('built-in demand includes only the sidebar and visible browsing page',()=>{
 for(const view of [{},{workSurface:'chat'},{workSurface:'workspace',workWorkspaceTab:'work'},{workSurface:'workspace',workWorkspaceTab:'files'},{workSurface:'workspace',workWorkspaceTab:'details'}])
  assert.deepEqual(navigationResources({view}),sidebar);
 for(const [view,resource] of [[{workSurface:'chats'},'sidebarSearch'],[{workSurface:'workspace'},'workHome'],[{workSurface:'workspaces'},'workspaceExplorer']])
  assert.deepEqual(navigationResources({view}),[...sidebar,resource].sort());
 assert.deepEqual(navigationResources({view:{workSurface:'workspace'}},false),['workHome']);
});
test('demand scope changes for workspace/tab but not unrelated drafts or progress',()=>{
 const state={view:{workSurface:'workspace',workWorkspaceId:'one'}};
 for(const patch of [{workWorkspaceId:'two'},{workWorkspaceTab:'files'},{workWorkspaceTab:'details'}])
  assert.notDeepEqual(shellScope(state),shellScope({...state,view:{...state.view,...patch}}));
 assert.deepEqual(shellScope(state),shellScope({...state,revision:99,view:{...state.view,draft:'private'}}));
 assert.deepEqual(shellScope({view:{}}),shellScope({view:{workWorkspaceTab:'files'}}));
});
test('built-in resources require explicit coverage from the bundled server',()=>{
 assert.equal(hasNavigationResource({navigationResources:sidebar},'sidebarSearch'),false);
 assert.equal(hasNavigationResource({navigationResources:[]},'workspaceExplorer'),false);
 assert.equal(hasNavigationResource({navigationResources:[...sidebar,'workspaceExplorer']},'workspaceExplorer'),true);
 for(const snapshot of [undefined,{}, {navigationResources:null},{navigationResources:'workspaceExplorer'}])
  assert.equal(hasNavigationResource(snapshot,'workspaceExplorer'),false);
});
test('statusGroupBadgeCount surfaces exact unread and peer-derived collapsed counts with scope and freshness guardrails',()=>{
 const unreadPage={total:3,requestedIndex:0,workScope:'all',activityCounts:{attention:2,unread:3,working:1,idle:5}};
 const state={navigationResources:['workStatusUnread'],workStatusUnread:unreadPage};
 // Open unread shows exact total (including 0); idle never shows a badge.
 assert.equal(statusGroupBadgeCount(state,'unread',false,0),3);
 assert.equal(statusGroupBadgeCount({...state,workStatusUnread:{...unreadPage,total:0}},'unread',false,0),0);
 assert.equal(statusGroupBadgeCount({...state,navigationResources:['workStatusIdle'],workStatusIdle:{total:5,requestedIndex:0,workScope:'all'}},'idle',false,0),null);
 // Collapsed unread uses its own covered page when total > 0, and omits 0.
 assert.equal(statusGroupBadgeCount(state,'unread',true,0),3);
 assert.equal(statusGroupBadgeCount({...state,workStatusUnread:{...unreadPage,total:0}},'unread',true,0),null);
 // Collapsed non-idle peers derive positive counts from covered peer activityCounts; absent keys (paused/waiting) return null.
 assert.equal(statusGroupBadgeCount(state,'attention',true,0),2);
 assert.equal(statusGroupBadgeCount(state,'working',true,0),1);
 assert.equal(statusGroupBadgeCount(state,'paused',true,0),null);
 assert.equal(statusGroupBadgeCount(state,'idle',true,0),null);
 // Pending, retained-only, unavailable, mismatched workScope, or uncovered states return null.
 assert.equal(statusGroupBadgeCount({...state,navigationResourcePending:{workStatusUnread:true}},'unread',true,0),null);
 assert.equal(statusGroupBadgeCount({navigationResources:[],navigationResourceRetained:{workStatusUnread:true},workStatusUnread:unreadPage},'unread',true,0),null);
 assert.equal(statusGroupBadgeCount({...state,workStatusUnread:{...unreadPage,unavailable:true}},'unread',true,0),null);
 assert.equal(statusGroupBadgeCount({...state,workHomePinnedScope:'ws-1'},'unread',true,0),null);
 assert.equal(statusGroupBadgeCount({...state,workHomePinnedScope:'ws-1'},'attention',true,0),null);
 assert.equal(statusGroupBadgeCount({navigationResources:[]},'attention',true,0),null);
});
