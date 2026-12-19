import {workGroups} from '../work-status.js';
// Only the visible organization requests rows. Home and Status share the
// catalog's query cache, while keeping independent filters and page cursors.
export function navigationResources(state,sidebarVisible=true,supportsStatus=true){
 const view=state?.view||{},surface=view.workSurface||'chat';
 const resources=!sidebarVisible?[]:supportsStatus&&view.navMode==='status'
  ?Object.entries(workGroups).filter(([kind])=>kind==='unread'||!(view.navStatusCollapsed||[]).includes(kind)).map(([,group])=>group.resource)
  :['pinnedNavigation','recentNavigation','workspaceShortcuts'];
 if(surface==='home')resources.push('workHome','workspaceShortcuts');
 if(surface==='chats')resources.push('sidebarSearch');
 if(surface==='workspace'&&(view.workWorkspaceTab||'chats')==='chats')resources.push('workHome');
 if(surface==='workspaces')resources.push('workspaceExplorer');
 // The visible overview reuses these bounded rows; a closed Canvas asks for none.
 if(surface==='chat'&&state?.canvas?.open&&(view.canvasDraft?.library||state.canvas.placeholder||!state.canvasWorkspace?.views?.length)&&!view.settingsCanvas)
  resources.push('recentNavigation','workspaceShortcuts');
 return [...new Set(resources)].sort();
}

export function hasNavigationResource(snapshot,resource){
 return Array.isArray(snapshot?.navigationResources)&&snapshot.navigationResources.includes(resource);
}

export function statusGroupBadgeCount(state,kind,closed,requested=0){
 const group=workGroups[kind];
 if(!group||kind==='idle')return null;
 const scope=state?.workHomePinnedScope||'all';
 const isCovered=resource=>hasNavigationResource(state,resource)&&!state?.navigationResourcePending?.[resource];
 const page=state?.[group.resource];
 if(!closed){
  return isCovered(group.resource)&&page&&!page.unavailable&&page.requestedIndex===requested&&page.workScope===scope
   &&Number.isSafeInteger(page.total)&&page.total>=0?page.total:null;
 }
 if(isCovered(group.resource)&&page&&!page.unavailable&&page.workScope===scope){
  return Number.isSafeInteger(page.total)&&page.total>0?page.total:null;
 }
 for(const peerGroup of Object.values(workGroups)){
  if(!isCovered(peerGroup.resource))continue;
  const peer=state?.[peerGroup.resource];
  if(!peer||peer.unavailable||peer.workScope!==scope||!peer.activityCounts||typeof peer.activityCounts!=='object')continue;
  const count=peer.activityCounts[kind];
  return Number.isSafeInteger(count)&&count>0?count:null;
 }
 return null;
}
