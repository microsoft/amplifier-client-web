// Chat selection and workspace browsing are independent. Keep the response's
// scope so a late shell fetch cannot masquerade as the newly requested page.
import {focusPreference,sameFocusPreference,focusValueMatches} from '../chat-navigation.js';
import {navigationResourceFocusMatches} from './resources.js';
const focusResources={
 chatNavigation:['chatNavigation'],homeNavigation:['homeNavigation'],pinnedNavigation:['pinnedNavigation'],
 recentNavigation:['recentNavigation','recentShortcuts'],workspaceShortcuts:['workspaceShortcuts'],
 workspaceExplorer:['workspaceExplorer'],workspaceOverview:['workspaceOverview'],workHome:['workHome'],
 workStatusAttention:['workStatusAttention'],workStatusUnread:['workStatusUnread'],workStatusWorking:['workStatusWorking'],
 workStatusWaiting:['workStatusWaiting'],workStatusPaused:['workStatusPaused'],workStatusIdle:['workStatusIdle'],
 sidebarSearch:[],sidebarWorkspace:[],sidebarRecent:[],sidebarPinned:[],
};
export function navigationSnapshot(snapshot,state,scope,sharedAge=true){
 if(!state)return snapshot;
 // The app preference is current independently of a module's resource read.
 // Never relabel old membership or retain it as sidebar reading geometry.
 const preferenceChanged=!sameFocusPreference(snapshot.settings,state.settings);
 const hasResource=name=>snapshot.navigationResources?.includes(name)||focusResources[name].some(field=>snapshot[field]!==undefined)
  ||name.startsWith('sidebar')&&snapshot.sidebarNavigation?.[name.slice(7).toLowerCase()]!==undefined;
 const stale=new Set(sharedAge?Object.keys(focusResources).filter(name=>preferenceChanged
  ||hasResource(name)&&!focusValueMatches(snapshot.navigationResourceFocus?.[name],state.settings)
  ||snapshot.navigationResourceRetained?.[name]&&!focusValueMatches(snapshot.navigationResourceRetained[name].focusOnMyChats,state.settings)
  ||!navigationResourceFocusMatches(name,snapshot,state.settings)
  ||!navigationResourceFocusMatches(name,snapshot.navigationResourceRetained?.[name],state.settings)):[]);
 if(stale.size){
  const covered=snapshot.navigationResources||[];
  snapshot={...snapshot,settings:{...snapshot.settings,...focusPreference(state.settings)},
   navigationResources:covered.filter(name=>!stale.has(name)),
   navigationResourceFocus:{...snapshot.navigationResourceFocus},
   navigationResourcePending:{...snapshot.navigationResourcePending},
   navigationResourceRetained:{...snapshot.navigationResourceRetained}};
  for(const [name,fields] of Object.entries(focusResources)){
   if(!stale.has(name))continue;
   if(covered.includes(name)||snapshot.navigationResourceRetained[name]||snapshot.navigationResourcePending[name]
    ||fields.some(field=>snapshot[field]!==undefined)||name.startsWith('sidebar')&&snapshot.sidebarNavigation?.[name.slice(7).toLowerCase()])
    snapshot.navigationResourcePending[name]={status:'pending'};
   for(const field of fields)delete snapshot[field];
   delete snapshot.navigationResourceFocus[name];
   delete snapshot.navigationResourceRetained[name];
  }
  if(snapshot.sidebarNavigation){
   snapshot.sidebarNavigation={...snapshot.sidebarNavigation};
   for(const [name,section] of Object.entries({sidebarSearch:'search',sidebarWorkspace:'workspace',sidebarRecent:'recent',sidebarPinned:'pinned'}))
    if(stale.has(name))delete snapshot.sidebarNavigation[section];
  }
 }
 const resolvedWorkspaceId=Object.hasOwn(snapshot,'resolvedWorkspaceId')?snapshot.resolvedWorkspaceId:snapshot.selectedWorkspaceId;
 const pinned=scope?.mode==='pinned';
 const surface=state.view?.workSurface||'chat';
 const workspaceId=pinned?scope.workspaceId:surface==='workspace'?state.view.workWorkspaceId:state.selectedWorkspaceId;
 const browseId=pinned?null:state.view?.workWorkspaceId??null;
 const pending=!!state.navigationPending,workspacePending=workspaceId!==resolvedWorkspaceId;
 const navAge=sharedAge?(state.view?.navAge||'all'):snapshot.view?.navAge;
 // Aggregates have no chat-page scope. Preserve their response witness rather
 // than relabeling old counts when the shared slider changes ahead of a read.
 if(sharedAge){
  const stale=['workspaceExplorer','workspaceShortcuts'].filter(name=>
   snapshot[name]!==undefined&&snapshot.navigationResourceAges?.[name]!==navAge);
  if(stale.length){
   snapshot={...snapshot,navigationResources:(snapshot.navigationResources||[]).filter(name=>!stale.includes(name)),
    navigationResourcePending:{...snapshot.navigationResourcePending},navigationResourceRetained:{...snapshot.navigationResourceRetained}};
   for(const name of stale){
    delete snapshot[name];delete snapshot.navigationResourceRetained[name];
    snapshot.navigationResourcePending[name]={status:'pending'};
   }
  }
 }
 if(snapshot.selectedSessionId===state.selectedSessionId&&snapshot.selectedWorkspaceId===workspaceId&&!!snapshot.navigationPending===pending&&snapshot.navigationWorkspacePending===workspacePending&&snapshot.view?.workSurface===surface&&snapshot.view?.workWorkspaceId===browseId&&(snapshot.view?.navAge||'all')===navAge)return snapshot;
 return {...snapshot,resolvedWorkspaceId,selectedSessionId:state.selectedSessionId,selectedWorkspaceId:workspaceId,navigationPending:pending,navigationWorkspacePending:workspacePending,view:{...snapshot.view,workSurface:surface,workWorkspaceId:browseId,navAge}};
}
