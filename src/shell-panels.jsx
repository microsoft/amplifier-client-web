import {conversationHistoryPending} from './history-window.js';
import {ChatOverview} from './work-overview';
import {NavigationOpen,NavigationSelection,useModalFocus,navigationExpanded} from './responsive-navigation';
import {navigationDetailsContext} from './navigation-details';
import {CanvasControlsHost,CanvasPrimaryActionsHost,CanvasDocumentRefresh,CanvasVersionLoadProvider,CanvasDetailsAction,canvasVersionLabel} from './canvas-controls';
import {useCanvasReading,useCanvasOverviewState} from './canvas-overview-state';
import {CanvasWorkspace} from './canvas-workspace';
import {McpAppVisibilityProvider} from './mcp-app-lifecycle';
import {ShellModules,ShellSlot} from './shell/runtime';
export {ChatRename} from './shell/navigation-components';
import {CanvasTabs,BrowserAddress,chatArtifacts} from './canvas-library';
import {activeCanvasFilePath,canvasDocumentIdentities,canvasFileIdentity} from './canvas-navigation.js';
import {useCanvasNavigation} from './canvas-navigation.jsx';
import {SavedFileDownload,downloadSavedArtifact} from './artifact-file-details';
import {ConversationUsage} from './conversation-usage.jsx';
import {CapacityControls} from './capacity';
import {useComposerPopover} from './composer-popover';
import {useOutsideDismiss} from './use-outside-dismiss';
import {CanvasModalAllowedContext,focusFirstCanvasPopoverItem,handleCanvasMenuKeyDown} from './canvas-popover-focus.js';
import {clipboardNotice,writeClipboardText} from './clipboard-copy';
import {clientUrl} from './api';
import {canvasReloadAriaKeyShortcut,canvasReloadTooltip,dispatchCanvasReload,isCanvasReloadBlocked} from './canvas-reload.js';
import React,{useCallback,useContext,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {WorkNavigationContext} from './work-navigation';
import {Info,MoreHorizontal,FolderOpen,MessageSquarePlus,Plus,PanelLeft,PanelRight,Search,Activity,X,Check,FileText,ChevronRight,Globe,Maximize2,Minimize2,ArrowLeft,LoaderCircle,AlertCircle,RotateCw,Eye,Code,Copy,Download,ExternalLink,History,MessagesSquare} from 'lucide-react';
import {PaneResizer,usePanelLayout,showingOverview} from './panel-layout';
import {visibleWorkspaces} from './chat-navigation';
import {AttentionBadge} from './attention';
import {PathField} from './settings-ui';
import {ChatShortcutScope} from './chat-shortcuts';

const patch=(act,value)=>act('view.update',{patch:value});
export function hasDisposedPrimaryInline(state){
 const canvas=state?.canvas;
 if(!canvas?._presentationDisposed||!canvas.id)return false;
 const presentations=state?.canvasWorkspace?.presentations||[];
 if(presentations.some(row=>row.id===canvas.id&&row.presentation==='inline'))return true;
 const views=state?.canvasWorkspace?.views||[];
 return views.some(row=>row.resourceId===canvas.id&&typeof row.viewId==='string'&&row.viewId.startsWith('inline-'));
}
export function retainDisposedOverview(state,localOverview,{browsing=false}={}){
 if(!localOverview||browsing||!state?.selectedSessionId||state.canvas?.open||!hasDisposedPrimaryInline(state))return null;
 if(state.selectedSessionId!==localOverview.sessionId||(state.canvas?.id??null)!==localOverview.canvasId)return null;
 return localOverview;
}
export function projectDisposedOverview(state,localOverview,options){
 if(!retainDisposedOverview(state,localOverview,options))return state;
 return {...state,canvas:{...state.canvas,open:true}};
}
export function useDisposedOverview(state,{browsing=false}={}){
 const [scope,setScope]=useState(null);
 const scopeRef=useRef(null);
 const retained=retainDisposedOverview(state,scope,{browsing});
 scopeRef.current=retained;
 useEffect(()=>{
  if(scope&&!retained){
   scopeRef.current=null;
   setScope(null);
  }
 },[scope,retained]);
 const open=useCallback(target=>{
  scopeRef.current=target;
  setScope(target);
 },[]);
 const clear=useCallback(()=>{
  scopeRef.current=null;
  setScope(null);
 },[]);
 return {scope:retained,active:!!retained,ref:scopeRef,open,clear};
}
export function reopenCanvas(state,act){
 return act('canvas.visibility',{open:true});
}
export function CanvasToggle({state,act,layout,onToggle}){
 const Icon=(layout||state.view?.layout)==='work'?PanelLeft:PanelRight,canvasOpen=!!state.selectedSessionId&&!!state.canvas?.open;
 return <button id="canvas-toggle" type="button" className="a-icon a-canvas-toggle" disabled={!state.selectedSessionId} title={!state.selectedSessionId?'Send a message to start a chat before opening Canvas':undefined} aria-label={canvasOpen?'Hide canvas':'Open canvas'} aria-expanded={canvasOpen} aria-pressed={canvasOpen} aria-controls="workspace-canvas" data-action="canvas.visibility" onClick={()=>onToggle?onToggle():act('canvas.visibility',{open:!state.canvas?.open})}><Icon/></button>;
}
export function WorkspaceRail({state,session,act,selectSession,newSession,shell,footer}){
 const layout=usePanelLayout(state,act);
 const navigation=useContext(WorkNavigationContext),supportsStatus=shell.composition.instances.some(row=>row.package==='builtin.chats');
 const view=state.view||{},narrow=!!layout.navigationNarrow,pinned=!narrow&&!!view.navPinned,peek=navigation?.peek,expanded=navigationExpanded(view,narrow)||!!peek?.active,draft=view.workspaceDraft||{};
 const nav=useRef(null),wasNarrow=useRef(narrow),close=()=>patch(act,{navExpanded:false});
 useEffect(()=>{if(narrow&&!wasNarrow.current&&view.navExpanded)close();wasNarrow.current=narrow},[narrow]);
 useModalFocus(nav,narrow&&expanded,close,'#navigation-toggle');
 const workspaces=visibleWorkspaces(state),workspace=workspaces.find(w=>w.id===state.selectedWorkspaceId);
 const add=event=>{(newSession?newSession(undefined,event):act('session.draft',{}));if(!pinned)patch(act,{navExpanded:false})};
 return <NavigationOpen.Provider value={expanded}><NavigationSelection.Provider value={navigationDetailsContext(state)}><ChatShortcutScope navigation={nav} enabled={expanded&&!view.panel&&!view.toolbarMenuOpen&&!draft.mode&&!view.canvasFocused} scope={[state.client?.hostInstanceId,view.navMode].join(':')}>{narrow&&expanded&&<div className="a-navigation-scrim" onClick={close}/>}
 <aside ref={nav} id="workspace-navigation" role={narrow?'dialog':undefined} aria-modal={narrow&&expanded||undefined} aria-owns={narrow&&expanded?'navigation-toggle':undefined} hidden={!expanded} inert={!expanded} className={`a-nav-slot ${pinned?'is-pinned':''} ${expanded?'is-expanded':''}`} data-peeking={peek?.active||undefined} data-docked={layout.docked} data-part="navigation" aria-label="Workspaces and chats" {...peek?.panel} onClick={e=>{if(narrow&&e.target.closest('[data-navigation-select],[data-action="session.select"]'))close()}}>
  <div className="a-nav-rail">
   <div className="a-nav-head a-sidebar-modes">
    {navigation&&<button type="button" className="a-nav-search-launch" data-action="view.update" aria-label="Search chats" title="Search chats" onClick={()=>navigation.browse('chats')}><Search/><span>Search chats</span></button>}
    {supportsStatus&&<button type="button" className="a-sidebar-activity a-icon" aria-label={view.navMode==='status'?'Back to Browse':'Activity view'} title={view.navMode==='status'?'Back to Browse':'Activity view'} aria-pressed={view.navMode==='status'} onClick={()=>patch(act,{navMode:view.navMode==='status'?'browse':'status'})}><Activity aria-hidden="true"/></button>}
    <button className="a-sidebar-new a-icon" type="button" onClick={add} data-action="session.draft" aria-label="New chat" title="New chat"><MessageSquarePlus/></button>
   </div>
   <div className="a-nav-content a-nav-reveal">
    <ShellModules shell={shell}/>
   </div>{footer}
  </div>
  {layout.docked&&<PaneResizer layout={layout} pane="nav"/>}
 </aside></ChatShortcutScope></NavigationSelection.Provider></NavigationOpen.Provider>;
}

export function SessionHistoryControls({session,messages=session?.messages,act,onLoadEarlier,hideEarlier=false}){
 if(!session)return null;
 const unavailable=session.workspaceAvailable===false,readOnly=session.historyReadOnlyReason;
 const pending=conversationHistoryPending(session,false,messages),earlier=!hideEarlier&&Number(session.sharedHistoryOffset)>0;
 const notices=session.historyActivity?.diagnostics||[],partial=notices.some(item=>['activity_scan_limit','scan_limit','invalid_event','incomplete_event','unreadable_file'].includes(item.code)),recovered=notices.some(item=>item.code==='recovered_backup');
 const retry=()=>act('session.select',{id:session.id});
 const loadEarlier=()=>{onLoadEarlier?.();return act('session.history',{id:session.id,before:session.sharedHistoryOffset,limit:100})};
 if(!(pending&&!messages?.length)&&!session.historyError&&!earlier&&!unavailable&&!readOnly&&!partial&&!recovered)return null;
 return <div className="a-session-history" data-part="session-history">
  {(unavailable||readOnly)&&<p role="status" className="a-history-status"><FolderOpen aria-hidden="true"/><span>{readOnly||'This workspace folder is unavailable. You can read its saved chats here.'}</span></p>}
  {recovered&&<p role="status" className="a-history-status"><AlertCircle aria-hidden="true"/><span>Showing a recovered history backup. Original files are unchanged.</span></p>}
  {partial&&<p role="status" className="a-history-status"><AlertCircle aria-hidden="true"/><span>Some saved activity is unavailable or outside the loaded window. Conversation text comes from the saved transcript.</span></p>}
  {pending&&!messages?.length&&<p role="status" className="a-history-status"><LoaderCircle className="a-progress-spinner" aria-hidden="true"/><span>Loading conversation…</span></p>}
  {session.historyError&&<div className="a-session-history-error" role="alert"><span className="a-history-status"><AlertCircle aria-hidden="true"/><span>{session.historyError}</span></span><button type="button" className="a-link" data-action="session.select" disabled={pending} onClick={retry}>Try again</button></div>}
  {earlier&&<button type="button" className="a-soft" data-action="session.history" disabled={pending} onClick={loadEarlier}>{pending?'Loading earlier messages…':'Load earlier messages'}</button>}
 </div>;
}

const RICH_SOURCE_KINDS=new Set(['markdown','code','html','babylon','mermaid','dot','json','jsonl']);
const COPYABLE_KINDS=new Set(['markdown','text','code','html','babylon','mermaid','dot','json','jsonl','browser','mcp-app']);
const DOWNLOADABLE_KINDS=new Set(['markdown','code','text','html','mermaid','dot','json','jsonl','image','pdf','gif','babylon','mcp-app']);
const RELOADABLE_KINDS=new Set(['markdown','code','text','html','mermaid','dot','json','jsonl','image','pdf','babylon','mcp-app','browser','gif','a2ui','setup-proxy','context-inspector']);

function CanvasUsageView({session,act,reloadKey,onBack}){
 if(!session)return null;
 return <div className="a-canvas-usage-view" data-part="canvas-usage-view" role="region" aria-label="Usage and budget">
  <div className="a-canvas-usage-head">
   <button type="button" className="a-link" onClick={onBack}><ArrowLeft aria-hidden="true"/>Back to Chat overview</button>
  </div>
  <ConversationUsage key={`usage:${session.id}:${reloadKey}`} sessionId={session.id} act={act}/>
  <CapacityControls key={`capacity:${session.id}:${reloadKey}`} session={session} act={act}/>
 </div>;
}

export {A2UISurface} from './a2ui';
export function AgentCanvas({state,act,dispatch=act,suppressed=false,settingsSurface,sideChat=null,captureFileFocus,permissionHistoryCurrent=()=>false}){
 const settings=!!state.view?.settingsCanvas;
 const canvas=state.canvas||{},view=state.view||{},draft=view.canvasDraft||{},layout=usePanelLayout(state,act),panel=useRef(null),actRef=useRef(act);
 actRef.current=act;
 const [controlsHost,setControlsHost]=useState(null),[actionsHost,setActionsHost]=useState(null),overviewRef=useRef(null);
 const contentRef=useRef(null),readerRef=useRef(null),inspectorRef=useRef(null),controlsInvoker=useRef(null),controlsFocus=useRef(null),controlsRestore=useRef(null);
 const submitClick=useRef(null),fileOpenIntent=useRef(null),documentFocus=useRef(null),[,commitFileFocus]=useState(0);
 const [detailsOverlay,setDetailsOverlay]=useState(true);
 const [compactActions,setCompactActions]=useState(false);
 const [overviewDraft,setOverviewDraft]=useCanvasOverviewState(state),overviewState={...state,view:{...view,canvasDraft:overviewDraft}};
 const sectionChange=next=>setOverviewDraft({sections:next.sections});
 const artifacts=chatArtifacts(state),hasContent=!!state.canvasWorkspace?.views?.length&&!canvas.placeholder&&!canvas._presentationDisposed;
 const usageView=!settings&&!!draft.usageView&&!draft.library;
 const [usageReloadKey,setUsageReloadKey]=useState(0);
 const [addMenuOpen,setAddMenuOpen]=useState(false),[moreMenuOpen,setMoreMenuOpen]=useState(false);
 const [headerCopied,setHeaderCopied]=useState(false),[pathCopied,setPathCopied]=useState(false),[reloading,setReloading]=useState(false),[headerNotice,setHeaderNotice]=useState(''),[headerStatus,setHeaderStatus]=useState('');
 const addWrap=useRef(null),moreWrap=useRef(null),copyTimer=useRef(null),pathTimer=useRef(null),reloadPending=useRef(false),downloadAbort=useRef(null),popoverNodes=useRef(new Set());
 const registerPopover=useCallback(node=>{
  if(!node)return;
  popoverNodes.current.add(node);
  return ()=>popoverNodes.current.delete(node);
 },[]);
 const {style:addStyle,panelRef:addPanelRef,renderPopover:renderAddPopover,ready:addPopoverReady}=useComposerPopover(addMenuOpen,addWrap,{preferBelow:true});
 const {style:moreStyle,panelRef:morePanelRef,renderPopover:renderMorePopover,ready:morePopoverReady}=useComposerPopover(moreMenuOpen,moreWrap,{preferBelow:true});
 const closeAddMenu=useCallback((restore=false)=>{
  if(restore)addWrap.current?.querySelector('button')?.focus({preventScroll:true});
  setAddMenuOpen(false);
 },[]);
 const closeMoreMenu=useCallback((restore=false)=>{
  if(restore)moreWrap.current?.querySelector('button')?.focus({preventScroll:true});
  setMoreMenuOpen(false);
 },[]);
 useOutsideDismiss(addMenuOpen,addWrap,reason=>closeAddMenu(reason!=='outside'),addPanelRef);
 useOutsideDismiss(moreMenuOpen,moreWrap,reason=>closeMoreMenu(reason!=='outside'),morePanelRef);
 useEffect(()=>{if(addPopoverReady)focusFirstCanvasPopoverItem(addPanelRef.current)},[addPopoverReady]);
 useEffect(()=>{if(morePopoverReady)focusFirstCanvasPopoverItem(morePanelRef.current)},[morePopoverReady]);
 useEffect(()=>()=>{clearTimeout(copyTimer.current);clearTimeout(pathTimer.current);downloadAbort.current?.abort()},[]);
 useEffect(()=>{setAddMenuOpen(false);setMoreMenuOpen(false);setHeaderCopied(false);setPathCopied(false);setHeaderNotice('');setHeaderStatus('')},[state.selectedSessionId,canvas.id,usageView]);
 useEffect(()=>{
  if(!canvas.open&&panel.current?.contains(document.activeElement))document.querySelector('.a-canvas-toggle')?.focus({preventScroll:true});
 },[canvas.open]);
 const mounted=useRef(false);
 if(canvas.open)mounted.current=true;
 const focused=!suppressed&&!!state.selectedSessionId&&!!canvas.open&&!!view.canvasFocused,controls=!!view.canvasControlsExpanded;
 const resourceView=state.canvasWorkspace?.views?.find(item=>item.viewId==='primary');
 const activeCanvasId=hasContent&&canvas.id?canvas.id:null;
 const prevUsageDoc=useRef({sessionId:state.selectedSessionId,id:activeCanvasId});
 const lastUsageClear=useRef(null);
 useEffect(()=>{
  if(!usageView)lastUsageClear.current=null;
  const prev=prevUsageDoc.current;
  prevUsageDoc.current={sessionId:state.selectedSessionId,id:activeCanvasId};
  if(usageView&&activeCanvasId&&prev.sessionId===state.selectedSessionId&&activeCanvasId!==prev.id){
   const alreadyCleared=lastUsageClear.current?.sessionId===state.selectedSessionId&&lastUsageClear.current?.id===activeCanvasId;
   if(!alreadyCleared){
    lastUsageClear.current={sessionId:state.selectedSessionId,id:activeCanvasId};
    patch(actRef.current,{canvasDraft:{...draft,usageView:false,library:false}});
   }
  }
 },[state.selectedSessionId,activeCanvasId,usageView]);
 const changeDraft=value=>patch(act,{canvasDraft:{...draft,...value},...((value.open||value.browser)?{canvasControlsExpanded:true}:{})});
 const overview=showingOverview(state);
 // Side Chat is an injected live view; document and file controls do not apply.
 const sideChatView=canvas.kind==='side-chat'&&!!sideChat&&!overview&&!settings&&!usageView;
 const workspacePath=(state.workspaces||[]).find(row=>row.id===state.selectedWorkspaceId)?.path||'';
 const activeFilePath=activeCanvasFilePath(state);
 const openTabs=artifacts.filter(row=>row.tabOpen);
 const activeTabIndex=openTabs.findIndex(row=>row.id===canvas.id);
 const activeTabIdentity=activeTabIndex>=0?canvasDocumentIdentities(openTabs,{workspacePath,activeId:canvas.id,activePath:activeFilePath})[activeTabIndex]:null;
 const activeFile=hasContent&&!overview&&!settings&&!usageView&&!['context-inspector','side-chat'].includes(canvas.kind)?canvasFileIdentity(activeFilePath,workspacePath,activeTabIdentity?.qualifier||''):null;
 const visible=!suppressed&&!!state.selectedSessionId&&!!canvas.open,covered=visible&&controls&&detailsOverlay;
 const navigation=useCanvasNavigation(panel,visible);
 const {selectedSessionId,selectedWorkspaceId}=state;
 const session=state.sessions?.find(row=>row.id===selectedSessionId);
 useLayoutEffect(()=>{if(!visible||settings||state.navigationPending||view.panel)fileOpenIntent.current=null},[visible,settings,state.navigationPending,view.panel,selectedSessionId,selectedWorkspaceId]);
 useLayoutEffect(()=>{
  const intent=fileOpenIntent.current;
  if(!intent)return;
  if(!intent.isCurrent()||intent.sessionId!==selectedSessionId||intent.workspaceId!==selectedWorkspaceId){fileOpenIntent.current=null;return}
  if(!intent.result||intent.form.isConnected||state.revision<intent.stateRevision)return;
  const {id,revision}=intent.result;
  const ready=visible&&!overview&&!settings&&document.activeElement===document.body&&
     canvas.id===id&&canvas.sessionId===selectedSessionId&&canvas.workspaceId===selectedWorkspaceId&&
     resourceView?.resourceId===id&&resourceView.latestVersion===revision;
  if(ready&&navigation.measure())return;
  fileOpenIntent.current=null;
  if(ready)documentFocus.current?.(id);
 });
 const noteFileSubmitClick=event=>{
  if(!event.nativeEvent.isTrusted||event.detail!==0||event.nativeEvent.pointerType)return;
  const click={button:event.currentTarget};submitClick.current=click;
  setTimeout(()=>{if(submitClick.current===click)submitClick.current=null},0);
 };
 const openWorkspaceFile=async event=>{
  event.preventDefault();
  const form=event.currentTarget,click=submitClick.current;
  submitClick.current=null;fileOpenIntent.current=null;
  const keyboard=click&&event.nativeEvent.submitter===click.button&&form.contains(document.activeElement);
  const request=act('canvas.show',{kind:draft.kind||'auto',path:draft.path||'',sessionId:selectedSessionId});
  if(draft.usageView){
   Promise.resolve(request).then(receipt=>{
    if(receipt?.accepted!==false){
     const targetId=receipt?.result?.id??null;
     if(!targetId||lastUsageClear.current?.sessionId!==selectedSessionId||lastUsageClear.current?.id!==targetId){
      lastUsageClear.current={sessionId:selectedSessionId,id:targetId};
      patch(actRef.current,{canvasDraft:{...draft,usageView:false,library:false,open:false}});
     }
    }
   }).catch(()=>{});
  }
  const isCurrent=keyboard&&captureFileFocus?.();
  if(!isCurrent)return;
  const intent={form,sessionId:selectedSessionId,workspaceId:selectedWorkspaceId,isCurrent};fileOpenIntent.current=intent;
  const receipt=await request.catch(()=>null);
  if(fileOpenIntent.current!==intent)return;
  const result=receipt?.result;
  if(!isCurrent()||receipt?.accepted!==true||result?.presentation!=='canvas'||!result.id||!Number.isInteger(result.revision)){
   fileOpenIntent.current=null;return;
  }
  intent.result=result;intent.stateRevision=receipt.stateRevision??receipt.state?.revision??0;
  commitFileFocus(value=>value+1);
 };
 useLayoutEffect(()=>{
  const node=contentRef.current;if(!node||!visible)return;
  const mql=typeof window!=='undefined'&&typeof window.matchMedia==='function'?window.matchMedia('(pointer: coarse)'):null;
  const measure=()=>{
   const width=(panel.current||node).getBoundingClientRect().width;
   const narrow=width<720;
   if(narrow&&readerRef.current?.contains(document.activeElement)){controlsInvoker.current=document.activeElement;controlsFocus.current='close'}
   setDetailsOverlay(narrow);
   setCompactActions(width>0&&(width<=400||(!!mql?.matches&&navigation.mode==='compact')));
  };
  measure();
  const observer=new ResizeObserver(measure);observer.observe(panel.current||node);
  mql?.addEventListener?.('change',measure);
  return()=>{observer.disconnect();mql?.removeEventListener?.('change',measure)};
 },[visible,navigation.mode]);
 useEffect(()=>{
  const supersede=()=>{controlsFocus.current=null;controlsRestore.current=null};
  document.addEventListener('keydown',supersede,true);document.addEventListener('pointerdown',supersede,true);
  return()=>{document.removeEventListener('keydown',supersede,true);document.removeEventListener('pointerdown',supersede,true)};
 },[]);
 const inspectorSelector=target=>target==='file'?'#canvas-file-path':target==='browser'?'#canvas-browser-url':target==='version'?'[aria-label="Artifact version"]':'[aria-label="Close canvas details"]';
 const focusInspector=target=>{
  const el=inspectorRef.current?.querySelector(inspectorSelector(target))||inspectorRef.current?.querySelector('[aria-label="Close canvas details"]');
  el?.focus?.({preventScroll:true});
  return !!el;
 };
 const restoreControlsFocus=()=>{
  const target=controlsInvoker.current;
  if(target?.isConnected&&target.getClientRects().length&&!target.closest('[inert],[hidden]'))target.focus({preventScroll:true});
  else panel.current?.querySelector(overview?'[aria-label="Chat overview"]':'[aria-label="More canvas options"]')?.focus({preventScroll:true});
 };
 const closeControls=()=>{
  controlsFocus.current=null;
  controlsRestore.current=inspectorRef.current?.contains(document.activeElement)?state.selectedSessionId:null;
  return patch(act,{canvasControlsExpanded:false});
 };
 const openControls=(target='close',invoker=null)=>{
  controlsInvoker.current=invoker||document.activeElement;
  if(controls){focusInspector(target);return}
  controlsFocus.current=target;return patch(act,{canvasControlsExpanded:true});
 };
 const openInspectorForm=(target,draftPatch,invoker=null)=>{
  controlsInvoker.current=invoker||document.activeElement;
  controlsFocus.current=target;
  const alreadyVisible=controls&&(target==='file'?!!draft.open:target==='browser'?!!draft.browser:true);
  const req=changeDraft(draftPatch);
  if(alreadyVisible)focusInspector(target);
  return req;
 };
 useLayoutEffect(()=>{
  if(!visible||!controls){
   controlsFocus.current=null;
   if(visible&&controlsRestore.current===state.selectedSessionId)restoreControlsFocus();
   controlsRestore.current=null;return;
  }
  const target=controlsFocus.current;
  if(target==='file'&&!draft.open)return;
  if(target==='browser'&&!draft.browser)return;
  controlsFocus.current=null;
  if(target||covered&&readerRef.current?.contains(document.activeElement)){
   if(!target)controlsInvoker.current=document.activeElement;
   focusInspector(target||'close');
  }
 },[controls,covered,visible,state.selectedSessionId,draft.open,draft.browser]);
 useEffect(()=>{controlsInvoker.current=null;controlsFocus.current=null;controlsRestore.current=null},[state.selectedSessionId]);
 useCanvasReading(overviewRef,state.selectedSessionId,'overview',!!canvas.open&&overview&&!suppressed);
 useModalFocus(panel,focused,()=>controls?closeControls():patch(actRef.current,{canvasFocused:false}),'#canvas-toggle',()=>[addPanelRef.current,morePanelRef.current,...popoverNodes.current]);
 useEffect(()=>{if(focused)panel.current?.querySelector('[aria-label="Exit canvas focus"]')?.focus({preventScroll:true})},[focused]);
 useEffect(()=>{
  if(!visible||!overview||!draft.library||!['outputs','publishing'].includes(draft.delivery))return;
  const id=draft.delivery==='outputs'?'review':draft.delivery;
  setOverviewDraft({sections:{...overviewDraft.sections,[id]:true}});
  const timer=requestAnimationFrame(()=>{const section=panel.current?.querySelector(`[data-overview-section="${id}"]`);section?.scrollIntoView({block:'nearest',behavior:'instant'});section?.querySelector('summary')?.focus({preventScroll:true});patch(actRef.current,{canvasDraft:{...draft,delivery:null}})});
  return()=>cancelAnimationFrame(timer);
 },[visible,overview,state.selectedSessionId,draft.library,draft.delivery]);
 useEffect(()=>{
  if(!visible||!overview||draft.delivery!=='permissions')return;
  const key=draft.permissionHistoryKey;
  setOverviewDraft({sections:{...overviewDraft.sections,permissions:true}});
  dispatch('view.update',{sessionId:state.selectedSessionId,patch:{}},{consumePermissionHistory:key}).then(receipt=>{
   if(!receipt.accepted)return;
   requestAnimationFrame(()=>{
    if(!permissionHistoryCurrent(key))return;
    const section=panel.current?.querySelector('[data-overview-section="permissions"]');
    if(!section||section.closest('[hidden],[inert]'))return;
    section.scrollIntoView({block:'nearest',behavior:'instant'});
    section.querySelector('summary')?.focus({preventScroll:true});
   });
  }).catch(()=>{});
 },[visible,overview,state.selectedSessionId,draft.delivery,draft.permissionHistoryKey]);
 if(!mounted.current)return null;

 const activeDocument=!overview&&!settings&&!usageView&&hasContent&&canvas.kind!=='side-chat';
 const canReload=usageView||(activeDocument&&RELOADABLE_KINDS.has(canvas.kind));
 const canToggleSource=activeDocument&&!canvas.app&&RICH_SOURCE_KINDS.has(canvas.kind);
 const sourceMode=!!(resourceView?.view?.source??canvas.view?.source);
 const canCopy=activeDocument&&!canvas.app&&COPYABLE_KINDS.has(canvas.kind);
 const gifRef=canvas.kind==='gif'&&canvas.mediaReference?.item?.id&&canvas.mediaReference?.messageId?canvas.mediaReference:null;
 const gifDownloadPath=gifRef?`/api/outputs/${encodeURIComponent(gifRef.item.id)}/media?${new URLSearchParams({sessionId:gifRef.item.sessionId||canvas.sessionId||'',messageId:gifRef.messageId,version:String(gifRef.item.version??''),sha256:gifRef.item.sha256||'',download:'1'})}`:'';
 const gifDownloadUrl=gifDownloadPath?(typeof location!=='undefined'?clientUrl(gifDownloadPath):gifDownloadPath):'';
 const canDownload=activeDocument&&DOWNLOADABLE_KINDS.has(canvas.kind)&&(canvas.kind!=='gif'||!!gifDownloadUrl);
 const usesDirectDownload=canvas.kind==='image'||canvas.kind==='pdf'||canvas.kind==='gif';
 const reloadLabel=canvasReloadTooltip(),reloadKeyShortcut=canvasReloadAriaKeyShortcut();

 const openOverview=()=>patch(act,{settingsCanvas:false,canvasControlsExpanded:false,canvasDraft:{...draft,library:true,usageView:false,open:false,browser:false}});
 const openUsage=()=>{lastUsageClear.current=null;return patch(act,{settingsCanvas:false,canvasControlsExpanded:false,canvasDraft:{...draft,library:false,usageView:true,open:false,browser:false}})};

 const handleReload=async()=>{
  if(usageView){setUsageReloadKey(k=>k+1);return}
  if(!activeDocument||reloadPending.current)return;
  if(isCanvasReloadBlocked({view:resourceView,workspace:state.canvasWorkspace})){
   setHeaderNotice('Save or discard your unfinished Canvas edits before reloading.');return;
  }
  if(canvas.kind==='mcp-app'&&!canvas.app&&typeof window!=='undefined'&&typeof window.confirm==='function'){
   if(!window.confirm('Reload this saved tool view? Unfinished input inside it will be reset. Previous tool calls will not be replayed.'))return;
  }
  reloadPending.current=true;setReloading(true);setHeaderNotice('');
  try{
   const result=await dispatchCanvasReload({view:resourceView,canvas,workspace:state.canvasWorkspace,dispatch});
   if(result?.blocked)setHeaderNotice(result.reason||'Save or discard your unfinished Canvas edits before reloading.');
   else if(result?.result?.status==='deferred')setHeaderNotice(result.result.reason||'');
  }catch(err){setHeaderNotice(err?.message||'Could not reload the canvas preview.')}
  finally{reloadPending.current=false;setReloading(false)}
 };

 const handleToggleSource=()=>{
  if(!canToggleSource||!canvas.id)return;
  const nextSource=!sourceMode;
  if(resourceView){
   const target=Object.fromEntries(['viewId','resourceId','resourceRevision','generation'].map(k=>[k,resourceView[k]]));
   dispatch('canvas.views.command',{...target,action:'canvas.view',args:{id:canvas.id,patch:{source:nextSource}}}).catch(()=>{});
  }else{
   act('canvas.view',{id:canvas.id,patch:{source:nextSource}});
  }
 };

 const handleCopy=async({announce=false}={})=>{
  if(!canCopy)return;
  clearTimeout(copyTimer.current);setHeaderNotice('');setHeaderStatus('');setHeaderCopied(false);
  try{
   let copied=false;
   if(canvas.kind==='browser'&&canvas.url){
    const written=await writeClipboardText(canvas.url);
    copied=written!==false;
   }else if(resourceView){
    const target=Object.fromEntries(['viewId','resourceId','resourceRevision','generation'].map(k=>[k,resourceView[k]]));
    const res=await dispatch('canvas.views.command',{...target,action:'canvas.copy',args:{id:canvas.id}});
    if(res?.accepted===true){
     copied=true;
    }else{
     throw Error(res?.error?.message||res?.error||'Could not copy Canvas content.');
    }
   }else if(typeof canvas.content==='string'){
    const written=await writeClipboardText(canvas.content);
    copied=written!==false;
   }else{
    const res=await act('canvas.copy',{id:canvas.id});
    if(res?.accepted===true)copied=true;
    else throw Error(res?.error?.message||res?.error||'Could not copy Canvas content.');
   }
   if(!copied)throw Error('Could not copy Canvas content.');
   setHeaderCopied(true);
   if(announce||compactActions)setHeaderStatus('Copied to clipboard.');
   copyTimer.current=setTimeout(()=>{setHeaderCopied(false);setHeaderStatus('')},1600);
  }catch(err){
   setHeaderCopied(false);
   setHeaderStatus('');
   setHeaderNotice(err?.name==='ClipboardUnavailable'||err?.name==='NotAllowedError'||err?.name==='SecurityError'?clipboardNotice(err,'canvas content'):(err?.message||'Could not copy Canvas content.'));
  }
 };

 const handleDirectDownload=async()=>{
  if(!canvas.id)return;
  setHeaderNotice('');
  try{
   if(canvas.kind==='gif'&&gifDownloadUrl){
    if(typeof document==='undefined'||typeof document.createElement!=='function')throw Error('Download is unavailable in this environment.');
    const link=document.createElement('a');
    link.href=gifDownloadUrl;
    link.download=gifRef?.item?.filename||'animation.gif';
    link.click();
    return;
   }
   let res;
   if(resourceView){
    const target=Object.fromEntries(['viewId','resourceId','resourceRevision','generation'].map(k=>[k,resourceView[k]]));
    res=await dispatch('canvas.views.command',{...target,action:'canvas.download',args:{id:canvas.id}});
   }else{
    res=await act('canvas.download',{id:canvas.id});
   }
   if(res?.accepted===false)throw Error(res?.error?.message||res?.error||'Could not download this artifact.');
  }catch(err){setHeaderNotice(err?.message||'Could not download this artifact.')}
 };

 const handleSavedDownload=async()=>{
  if(!canvas.id)return;
  downloadAbort.current?.abort();
  const controller=new AbortController();downloadAbort.current=controller;
  setHeaderNotice('');
  try{
   await downloadSavedArtifact({id:canvas.id,version:canvas.selectedVersion??canvas.revision??canvas.latestVersion,sessionId:canvas.sessionId},dispatch,{signal:controller.signal});
  }catch(err){if(err?.name!=='AbortError')setHeaderNotice(err?.message||'The saved file could not be downloaded.')}
  finally{if(downloadAbort.current===controller)downloadAbort.current=null}
 };

 const handleCopyPath=async()=>{
  if(!activeFile?.fullPath)return;
  clearTimeout(pathTimer.current);setHeaderNotice('');
  try{
   const written=await writeClipboardText(activeFile.fullPath);
   if(written===false)throw Error('Could not copy the file path.');
   setPathCopied(true);
   pathTimer.current=setTimeout(()=>setPathCopied(false),1600);
  }catch(err){
   setPathCopied(false);
   setHeaderNotice(err?.name==='ClipboardUnavailable'||err?.name==='NotAllowedError'||err?.name==='SecurityError'?clipboardNotice(err,'file path'):(err?.message||'Could not copy the file path.'));
  }
 };

 const selectVersion=version=>{
  setMoreMenuOpen(false);
  if(!resourceView)return;
  const executable=['html','babylon'].includes(canvas.kind)&&!canvas.app;
  if(executable&&(version??resourceView.latestVersion)!==resourceView.runningVersion){
   openControls('version',moreWrap.current?.querySelector('button'));
   return;
  }
  dispatch('canvas.select',{id:resourceView.resourceId,...(version!=null?{version}:{})}).catch(()=>{});
 };

 const latestEvent=canvas.events?.at(-1);
 const activeViewTitle=usageView?'Usage & budget':settings&&canvas.kind!=='settings'?'Settings':'';
 return <CanvasModalAllowedContext.Provider value={registerPopover}><CanvasVersionLoadProvider view={resourceView}><CanvasPrimaryActionsHost.Provider value={actionsHost}><CanvasControlsHost.Provider value={controlsHost}><aside ref={panel} id="workspace-canvas" className="a-canvas-panel" hidden={suppressed||!canvas.open||!state.selectedSessionId} inert={suppressed||!canvas.open||!state.selectedSessionId} aria-hidden={suppressed||!canvas.open||!state.selectedSessionId||undefined} data-part="canvas" data-navigation={navigation.mode} data-navigation-preference={navigation.preference} data-compact-actions={compactActions?'true':'false'} data-mode={overview?'overview':usageView?'usage':'artifact'} data-focused={focused} data-controls={controls} data-pinned={!!view.canvasControlsPinned} aria-label="Canvas" role={focused?'dialog':undefined} aria-modal={focused||undefined} aria-owns={focused?'canvas-toggle':undefined} onKeyDown={event=>{
  if(event.key==='Escape'&&(addMenuOpen||moreMenuOpen)){event.preventDefault();if(addMenuOpen)closeAddMenu(true);if(moreMenuOpen)closeMoreMenu(true);return}
  if(controls&&event.key==='Escape'&&!event.defaultPrevented&&!event.target.closest('dialog[open]')){event.preventDefault();closeControls()}
 }}>

  {!focused&&!layout.overlay&&<PaneResizer layout={layout} pane="canvas"/>}
  <div className="a-canvas-chrome">
   {/* Single unified 42px flat header row — identical icon-only order in BOTH Sidebar and Focus */}
   <header className="a-canvas-head" data-part="canvas-header">
    <CanvasTabs state={state} act={act} dispatch={dispatch} overview={overview} activeViewTitle={activeViewTitle} compact={navigation.mode==='compact'} hideCloseCurrent={compactActions} documentFocusRef={documentFocus} onInteraction={navigation.interaction} onOverview={openOverview} onDocumentSelected={row=>{if(draft.usageView){lastUsageClear.current={sessionId:state.selectedSessionId,id:row?.id||activeCanvasId};changeDraft({usageView:false})}}}/>
    <div className="a-canvas-head-right" data-canvas-popover-open={(addMenuOpen||moreMenuOpen)?'true':undefined}>
     <div ref={setActionsHost} className="a-canvas-primary-actions"/>
     {/* 3. Plus (+) dropdown: Open workspace file / Open website URL */}
     <div className="a-canvas-popover-anchor" ref={addWrap}>
      <button type="button" className="a-icon" aria-label="Add to Canvas" title="Add to Canvas" aria-haspopup="menu" aria-expanded={addMenuOpen} onClick={()=>{setMoreMenuOpen(false);setAddMenuOpen(v=>!v)}}><Plus aria-hidden="true"/></button>
      {addMenuOpen&&renderAddPopover(<div ref={addPanelRef} className="a-canvas-popover a-canvas-menu-popover" style={addStyle} role="menu" aria-label="Add to Canvas" onKeyDown={event=>handleCanvasMenuKeyDown(event,addPanelRef.current,closeAddMenu)}>
       <div className="a-canvas-popover-group">Add to Canvas</div>
       <button type="button" className="a-canvas-popover-row" role="menuitem" onClick={()=>{setAddMenuOpen(false);openInspectorForm('file',{open:true,browser:false},addWrap.current?.querySelector('button'))}}>
        <FolderOpen aria-hidden="true"/>
        <span className="a-canvas-popover-row-main"><strong>Open workspace file…</strong><small>Preview any file from this workspace</small></span>
       </button>
       <button type="button" className="a-canvas-popover-row" role="menuitem" onClick={()=>{setAddMenuOpen(false);openInspectorForm('browser',{browser:true,open:false},addWrap.current?.querySelector('button'))}}>
        <Globe aria-hidden="true"/>
        <span className="a-canvas-popover-row-main"><strong>Open website URL…</strong><small>Load a local dev preview or web page</small></span>
       </button>
       {sideChat?.open&&<button type="button" className="a-canvas-popover-row" role="menuitem" aria-label="Ask on the side" onClick={()=>{setAddMenuOpen(false);sideChat.open(addWrap.current?.querySelector('button'))}}>
        <MessagesSquare aria-hidden="true"/>
        <span className="a-canvas-popover-row-main"><strong>Ask on the side</strong><small>Ask about this chat without interrupting it</small></span>
       </button>}
      </div>)}
     </div>
     {/* 4. Reload */}
     {!compactActions&&canReload&&<button type="button" className="a-icon a-canvas-reload" aria-label="Reload canvas preview" aria-keyshortcuts={reloadKeyShortcut} title={reloadLabel} data-tooltip={reloadLabel} data-action="canvas.view" data-canvas-reload="true" aria-disabled={reloading||undefined} onClick={handleReload}><RotateCw aria-hidden="true"/></button>}
     {/* 5. Single flat Preview / Source toggle */}
     {!compactActions&&canToggleSource&&<button type="button" className="a-icon a-canvas-source-toggle" aria-label={sourceMode?'Show preview':'View source'} aria-pressed={sourceMode} title={sourceMode?'Show preview':'View source'} data-action="canvas.view" onClick={handleToggleSource}>{sourceMode?<Eye aria-hidden="true"/>:<Code aria-hidden="true"/>}</button>}
     {/* 6. Copy active Canvas content/source */}
     {!compactActions&&canCopy&&<button type="button" className="a-icon a-canvas-copy" aria-label={headerCopied?'Copied':'Copy canvas content'} title={headerCopied?'Copied':'Copy content'} data-action="canvas.copy" onClick={()=>handleCopy()}>{headerCopied?<Check aria-hidden="true"/>:<Copy aria-hidden="true"/>}</button>}
     {/* 7. Download active Canvas artifact */}
     {!compactActions&&canDownload&&(usesDirectDownload
      ?<button type="button" className="a-icon a-canvas-download" aria-label="Download canvas artifact" title="Download" data-action="canvas.download" onClick={handleDirectDownload}><Download aria-hidden="true"/></button>
      :<SavedFileDownload target={{id:canvas.id,version:canvas.selectedVersion??canvas.revision??canvas.latestVersion,sessionId:canvas.sessionId}} dispatch={dispatch} label="Download canvas source" compact detailsFeedback/>)}
     {/* 8. More (...) dropdown */}
     <div className="a-canvas-popover-anchor" ref={moreWrap}>
      <button type="button" className="a-icon" aria-label="More canvas options" title="More canvas options" aria-haspopup="menu" aria-expanded={moreMenuOpen} onClick={()=>{setAddMenuOpen(false);setMoreMenuOpen(v=>!v)}}><MoreHorizontal aria-hidden="true"/></button>
      {moreMenuOpen&&renderMorePopover(<div ref={morePanelRef} className="a-canvas-popover a-canvas-menu-popover" style={moreStyle} role="menu" aria-label="More canvas options" onKeyDown={event=>handleCanvasMenuKeyDown(event,morePanelRef.current,closeMoreMenu)}>
       {compactActions&&(canReload||canToggleSource||canCopy||canDownload)&&<>
        <div className="a-canvas-popover-group">Document actions</div>
        {canReload&&<button type="button" className="a-canvas-popover-row" role="menuitem" data-action="canvas.view" data-canvas-reload="true" aria-disabled={reloading||undefined} onClick={()=>{closeMoreMenu(true);handleReload()}}>
         <RotateCw aria-hidden="true"/>
         <span className="a-canvas-popover-row-main"><strong>Reload</strong></span>
        </button>}
        {canToggleSource&&<button type="button" className="a-canvas-popover-row" role="menuitem" data-action="canvas.view" onClick={()=>{closeMoreMenu(true);handleToggleSource()}}>
         {sourceMode?<Eye aria-hidden="true"/>:<Code aria-hidden="true"/>}
         <span className="a-canvas-popover-row-main"><strong>{sourceMode?'Show preview':'View source'}</strong></span>
        </button>}
        {canCopy&&<button type="button" className="a-canvas-popover-row" role="menuitem" data-action="canvas.copy" onClick={()=>{closeMoreMenu(true);handleCopy({announce:true})}}>
         {headerCopied?<Check aria-hidden="true"/>:<Copy aria-hidden="true"/>}
         <span className="a-canvas-popover-row-main"><strong>{headerCopied?'Copied':'Copy content'}</strong></span>
        </button>}
        {canDownload&&<button type="button" className="a-canvas-popover-row" role="menuitem" data-action="canvas.download" onClick={()=>{closeMoreMenu(true);usesDirectDownload?handleDirectDownload():handleSavedDownload()}}>
         <Download aria-hidden="true"/>
         <span className="a-canvas-popover-row-main"><strong>Download</strong></span>
        </button>}
        <div className="a-canvas-popover-hr"/>
       </>}
       {activeDocument&&resourceView?.versions?.length>0&&<>
        <div className="a-canvas-popover-group">Version · {canvasVersionLabel(resourceView,canvas.kind)}</div>
        <button type="button" className={`a-canvas-popover-row ${resourceView.selectedVersion==null?'is-selected':''}`} role="menuitemradio" aria-checked={resourceView.selectedVersion==null} onClick={()=>selectVersion(null)}>
         <History aria-hidden="true"/>
         <span className="a-canvas-popover-row-main"><strong>v{resourceView.latestVersion} · Latest</strong></span>
         {resourceView.selectedVersion==null&&<Check className="a-canvas-popover-check" aria-hidden="true"/>}
        </button>
        {resourceView.versions.slice().reverse().filter(v=>v.version!==resourceView.latestVersion).slice(0,6).map(v=>(
         <button key={v.version} type="button" className={`a-canvas-popover-row ${resourceView.selectedVersion===v.version?'is-selected':''}`} role="menuitemradio" aria-checked={resourceView.selectedVersion===v.version} onClick={()=>selectVersion(v.version)}>
          <History aria-hidden="true"/>
          <span className="a-canvas-popover-row-main"><strong>v{v.version}</strong>{v.createdAt&&<small>{new Date(v.createdAt*1000).toLocaleString()}</small>}</span>
          {resourceView.selectedVersion===v.version&&<Check className="a-canvas-popover-check" aria-hidden="true"/>}
         </button>
        ))}
        <div className="a-canvas-popover-hr"/>
       </>}
       {activeFile?.fullPath&&<button type="button" className="a-canvas-popover-row" role="menuitem" onClick={handleCopyPath}>
        {pathCopied?<Check aria-hidden="true"/>:<Copy aria-hidden="true"/>}
        <span className="a-canvas-popover-row-main"><strong>{pathCopied?'Path copied':'Copy path'}</strong><small>{activeFile.displayPath}</small></span>
       </button>}
       {activeDocument&&canvas.kind==='browser'&&canvas.url&&<a className="a-canvas-popover-row" role="menuitem" href={canvas.url} target="_blank" rel="noopener noreferrer" data-action="canvas.openExternal" onClick={()=>setMoreMenuOpen(false)}>
        <ExternalLink aria-hidden="true"/>
        <span className="a-canvas-popover-row-main"><strong>Open external</strong><small>{canvas.url}</small></span>
       </a>}
       {sideChatView&&sideChat.menu?.(closeMoreMenu)}
       {!sideChatView&&<><button type="button" className="a-canvas-popover-row" role="menuitem" onClick={()=>{setMoreMenuOpen(false);controls?closeControls():openControls('close',moreWrap.current?.querySelector('button'))}}>
        <Info aria-hidden="true"/>
        <span className="a-canvas-popover-row-main"><strong>Document details &amp; metadata</strong></span>
       </button>
       <div className="a-canvas-popover-hr"/></>}
       <div className="a-canvas-popover-group">Header tab mode</div>
       <div className="a-canvas-popover-seg" role="radiogroup" aria-label="Canvas navigation">
        {[['auto','Auto'],['tabs','Tabs'],['compact','Compact']].map(([val,lbl])=>(
         <button key={val} type="button" role="radio" aria-checked={navigation.preference===val} className={navigation.preference===val?'is-active':''} onClick={()=>navigation.choose(val)}>{lbl}</button>
        ))}
       </div>
       <p className="a-canvas-popover-foot">Auto uses tabs when Canvas is wide enough. Your choice stays on this browser.</p>
      </div>)}
     </div>
     <span className="a-canvas-head-sep" aria-hidden="true"/>
     {/* 9. Focus / Exit Focus — ALWAYS anchored far-right */}
     <button type="button" className="a-icon a-canvas-focus-toggle" aria-label={focused?'Exit canvas focus':'Focus canvas'} title={focused?'Exit canvas focus':'Focus canvas'} aria-pressed={focused} data-action="view.update" onClick={()=>patch(act,{canvasFocused:!focused})}>{focused?<Minimize2 aria-hidden="true"/>:<Maximize2 aria-hidden="true"/>}</button>
    </div>
   </header>
   {headerNotice&&<p role="alert" className="a-canvas-navigation-error">{headerNotice}</p>}
   {headerStatus&&!headerNotice&&<p role="status" aria-live="polite" className="a-canvas-navigation-error a-canvas-navigation-status">{headerStatus}</p>}
  </div>
  <CanvasDetailsAction.Provider value={{expanded:controls,toggle:()=>controls?closeControls():openControls()}}><div ref={contentRef} className="a-canvas-content" data-details-overlay={detailsOverlay}>
   <div ref={readerRef} className="a-canvas-reader" inert={covered} aria-hidden={covered||undefined}>
   {activeDocument&&resourceView?.versions?.length>0&&!canvas.app&&!['settings','context-inspector','browser','mcp-app'].includes(canvas.kind)&&<CanvasDocumentRefresh key={state.selectedSessionId+':'+resourceView.resourceId+':'+(resourceView.selectedVersion??'latest')} view={resourceView} dispatch={dispatch}/>}
  <div className="a-canvas-body">
   {settings&&<div className="a-settings-canvas">{settingsSurface}</div>}
   {sideChatView&&visible&&<div className="a-side-chat-canvas">{sideChat.surface}</div>}
   <div hidden={settings||sideChatView} className="a-canvas-session-body">
   <McpAppVisibilityProvider visible={!suppressed&&!!canvas.open&&!overview&&!settings&&!usageView}><CanvasWorkspace state={state} dispatch={dispatch} hidden={overview||usageView}/></McpAppVisibilityProvider>
   {usageView&&<CanvasUsageView session={session} act={act} reloadKey={usageReloadKey} onBack={openOverview}/>}
   <div key={state.selectedSessionId??'draft'} ref={overviewRef} className="a-canvas-overview-page" role="region" aria-label="Chat overview" tabIndex={0} hidden={!overview} inert={!overview}>
    <ChatOverview state={overviewState} act={act} dispatch={dispatch} changeDraft={changeDraft} onSectionChange={sectionChange} onFilter={filter=>setOverviewDraft({filter})} onOpenUsage={openUsage} visible={visible&&overview}/>
   </div>
  </div>
  </div>
   </div>
   <div className="a-canvas-inspector-backdrop" hidden={!covered} aria-hidden="true" onClick={closeControls}/>
   <aside ref={inspectorRef} id="canvas-options" className="a-canvas-controls a-canvas-inspector" role="region" aria-labelledby="canvas-details-title" hidden={!controls} inert={!controls}>
    <header className="a-canvas-inspector-head"><h2 id="canvas-details-title">Canvas details</h2><button type="button" className="a-icon" aria-label="Close canvas details" onClick={closeControls}><X/></button></header>
    <div className="a-canvas-location"><ShellSlot name="canvas.toolbar"><button type="button" className="a-soft" aria-label="Open a website in canvas" aria-expanded={!!draft.browser} onClick={()=>changeDraft({browser:!draft.browser,open:false})}><Globe/>Website</button><button type="button" className="a-soft" aria-label="Open a file in canvas" aria-expanded={!!draft.open} onClick={()=>changeDraft({open:!draft.open,browser:false})}><FolderOpen/>File</button></ShellSlot></div>
    {draft.browser&&<BrowserAddress state={state} act={act}/>}
    {draft.open&&<form className="a-canvas-file-form" onSubmit={openWorkspaceFile}><label htmlFor="canvas-file-path">File in this workspace</label><PathField id="canvas-file-path" value={draft.path||''} onChange={path=>changeDraft({path})} state={state} act={act} placeholder="README.md or a full path"/><div className="a-canvas-file-actions"><select aria-label="Canvas file format" value={draft.kind||'auto'} data-action="view.update" onChange={e=>changeDraft({kind:e.target.value})}><option value="auto">Detect automatically</option><option value="html">HTML</option><option value="babylon">3D · Babylon.js</option><option value="mermaid">Mermaid</option><option value="dot">Graphviz DOT</option><option value="json">JSON</option><option value="jsonl">JSONL</option><option value="text">Text</option><option value="markdown">Markdown</option><option value="code">Code</option><option value="image">Image</option></select><button type="submit" className="a-primary" data-action="canvas.show" disabled={!draft.path?.trim()} onClick={noteFileSubmitClick}>Open file<ChevronRight/></button></div></form>}
    <div ref={setControlsHost} data-part="canvas-view-controls" hidden={!!draft.library||!hasContent}/>
   </aside>
  </div>
  {latestEvent&&<div className="a-canvas-event" role="status"><Check/><span>Response recorded · {latestEvent.name}</span><small>The agent can see this response in app state.</small></div>}
 </CanvasDetailsAction.Provider></aside></CanvasControlsHost.Provider></CanvasPrimaryActionsHost.Provider></CanvasVersionLoadProvider></CanvasModalAllowedContext.Provider>;
}
