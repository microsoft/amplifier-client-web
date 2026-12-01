// A bounded per-client display cache. Server state and execution stay authoritative.
export function isNavigationAction(action,args={}){
 if(action==='shell.command')return isNavigationAction(args.action,args.args);
 return ['session.select','session.draft','workspace.select'].includes(action)
  ||action==='view.update'&&['workSurface','workWorkspaceId'].some(key=>Object.hasOwn(args.patch||{},key));
}

// Drawer display changes share navigation ordering without becoming a new
// destination or invalidating a pending archive/reference navigation intent.
export function usesNavigationQueue(action,args={}){
 if(action==='shell.command')return usesNavigationQueue(args.action,args.args);
 return isNavigationAction(action,args)
  ||action==='view.update'&&['navExpanded','navPinned'].some(key=>Object.hasOwn(args.patch||{},key));
}

export function createConversationNavigation(limit=32){
 const cache=new Map(),pending=new Map();let epoch,focusIntent=null;
 const focusScope=state=>JSON.stringify([state?.client?.hostInstanceId,state?.client?.historyScope]);
 function beginFocus(state,id,{interaction,desktop=false,draftTarget,authentication}={}){
  const target=id&&desktop?'editor':id===null?draftTarget:null;
  focusIntent=target?{id,target,scope:focusScope(state),interaction,authentication,committed:false}:null;
  return focusIntent;
 }
 function settleFocus(token,accepted,frame){
  if(!token||focusIntent!==token)return;
  if(token.id===null){
   if(frame?.selectedSessionId!==null||!frame.attachmentDraftId||token.scope!==focusScope(frame))accepted=false;
   else token.draftId=frame.attachmentDraftId;
  }
  if(accepted)token.committed=true;else focusIntent=null;
 }
 function claimFocus(state,{interaction,editable=false,heading=false,authentication}={}){
  const intent=focusIntent;if(!intent?.committed)return false;
  focusIntent=null; // Commit consumes the intent even when the surface is unsafe.
  const view=state?.view||{};
  const targetReady=intent.target==='heading'?heading:editable;
  const exactDraft=intent.id!==null||intent.draftId===state?.attachmentDraftId&&intent.authentication===authentication&&!view.canvasFocused;
  return targetReady&&exactDraft&&intent.interaction===interaction&&intent.scope===focusScope(state)&&intent.id===state?.selectedSessionId&&
   !state.navigationPending&&!state.draftNavigationPending&&(!view.workSurface||view.workSurface==='chat')&&!view.panel&&!view.settingsCanvas&&!view.messageEdit
   ?intent.target:false;
 }
 const selected=state=>state?.sessions?.find(row=>row.id===state.selectedSessionId);
 function remember(state){
  const nextEpoch=state?.client?.hostInstanceId;
  if(epoch!==undefined&&nextEpoch!==epoch){cache.clear();pending.clear();focusIntent=null}
  epoch=nextEpoch;
  const row=selected(state);if(!row)return;
  cache.delete(row.id);cache.set(row.id,{session:{id:row.id,workspaceId:row.workspaceId,title:row.title,draft:row.draft}});
  while(cache.size>limit)cache.delete(cache.keys().next().value);
 }
 function begin(state,id,hint){
  // A dirty renderer must remain mounted until the server accepts navigation.
  if(state?.canvasWorkspace?.views?.some(row=>row.dirty))return null;
  const row=state?.sessions?.find(row=>row.id===id)||cache.get(id)?.session||(hint?.id===id?hint:null);
  if(!row)return null;
  const current=selected(state);
  if(current)remember({...state,sessions:state.sessions.map(row=>row.id===current.id?{...row,draft:state.view?.draft||''}:row)});
  const token=Symbol();pending.set(token,{id,row});return token;
 }
 function beginDraft(){
  // Keep the current destination mounted until the host confirms the draft,
  // but do not let its composer accept work for the destination being left.
  const token=Symbol();pending.set(token,{draft:true});return token;
 }
 function apply(state){
  if(!state||!pending.size)return state;
  const {id,row,draft}=Array.from(pending.values()).at(-1);
  if(draft)return {...state,navigationPending:true,draftNavigationPending:true};
  if(state.selectedSessionId===id)return {...state,navigationPending:true,view:{...state.view,workSurface:'chat'}};
  const saved=cache.get(id),summary=state.sessions?.find(row=>row.id===id)||row;
  const {messages,workers,workerSummary,approvals,execution,streaming,historyActivity,messageWindow,executionWindow,runtimeEvents,generations,messageAnnotations,messageQuotes,...metadata}=summary;
  const session={...metadata,draft:saved?.session.draft??summary.draft,historyLoading:true,messages:[],workers:[],approvals:[]};
  return {...state,selectedSessionId:id,selectedWorkspaceId:session.workspaceId??state.selectedWorkspaceId,navigationPending:true,
   sessions:[...(state.sessions||[]).filter(row=>row.id!==id),session],
   view:{...state.view,workSurface:'chat',draft:session.draft||'',draftDocument:null},
   canvas:{open:false},canvasWorkspace:{views:[]},canvasArtifacts:[]};
 }
 return {remember,begin,beginDraft,apply,settle:token=>pending.delete(token),
  beginFocus,settleFocus,claimFocus,cancelFocus:()=>{focusIntent=null}};
}
