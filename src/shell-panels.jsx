import {conversationHistoryPending} from './history-window.js';
import {OutputSettings} from './outputs';
import {PublishingSettings} from './publishing';
import {ChatOverview} from './work-overview';
import {PermissionHistory,approvalGroups} from './approval-card';
import {NavigationOpen,NavigationSelection,useModalFocus,navigationExpanded} from './responsive-navigation';
import {navigationDetailsContext} from './navigation-details';
import {CanvasControlsHost,CanvasPrimaryActionsHost,CanvasDocumentRefresh,CanvasVersionLoadProvider,CanvasDetailsAction,canvasVersionLabel} from './canvas-controls';
import {CanvasOverviewSection,useCanvasReading,useCanvasOverviewState} from './canvas-overview-state';
import {CanvasWorkspace} from './canvas-workspace';
import {McpAppVisibilityProvider} from './mcp-app-lifecycle';
import {ShellModules,ShellSlot} from './shell/runtime';
export {ChatRename} from './shell/navigation-components';
import {CanvasTabs,SavedArtifacts,BrowserAddress,chatArtifacts} from './canvas-library';
import {activeCanvasFilePath,canvasDocumentIdentities,canvasFileIdentity} from './canvas-navigation.js';
import {useCanvasNavigation} from './canvas-navigation.jsx';
import React,{useContext,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {WorkNavigationContext} from './work-navigation';
import {Info,SlidersHorizontal,MoreHorizontal,FolderOpen,FolderPlus,MessageCircle,MessageSquarePlus,Plus,PanelLeft,PanelRight,Search,Activity,Pencil,Trash2,X,Check,FileText,ChevronRight,Library,Globe,Maximize2,Minimize2,ArrowLeft,Pin,RefreshCw,LoaderCircle,AlertCircle} from 'lucide-react';
import {PaneResizer,usePanelLayout,showingOverview} from './panel-layout';
import {chatPage,visibleWorkspaces} from './chat-navigation';
import {WorkspaceExplorer} from './workspace-explorer';
import {AttentionBadge} from './attention';
import {PathField} from './settings-ui';
import {ChatShortcutScope} from './chat-shortcuts';

const patch=(act,value)=>act('view.update',{patch:value});
export function reopenCanvas(state,act){
 return act('canvas.visibility',{open:true});
}
export function CanvasToggle({state,act,layout}){
 const Icon=(layout||state.view?.layout)==='work'?PanelLeft:PanelRight,canvasOpen=!!state.selectedSessionId&&!!state.canvas?.open;
 return <button id="canvas-toggle" type="button" className="a-icon a-canvas-toggle" disabled={!state.selectedSessionId} title={!state.selectedSessionId?'Send a message to start a chat before opening Canvas':undefined} aria-label={canvasOpen?'Hide canvas':'Open canvas'} aria-expanded={canvasOpen} aria-pressed={canvasOpen} aria-controls="workspace-canvas" data-action="canvas.visibility" onClick={()=>act('canvas.visibility',{open:!state.canvas?.open})}><Icon/></button>;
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
 return <NavigationOpen.Provider value={expanded}><NavigationSelection.Provider value={navigationDetailsContext(state)}><ChatShortcutScope navigation={nav} enabled={expanded&&!view.panel&&!view.toolbarMenuOpen&&!draft.mode&&!view.canvasFocused} scope={[state.selectedSessionId,view.workSurface,view.workWorkspaceId,view.navChatScope].join(':')}>{narrow&&expanded&&<div className="a-navigation-scrim" onClick={close}/>}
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
 // A refresh with retained messages has no loading notice. Even an empty flex
 // child adds a gap and can disturb the independent reading-position owner.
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

export {A2UISurface} from './a2ui';
export function AgentCanvas({state,act,dispatch=act,suppressed=false,settingsSurface,captureFileFocus,permissionHistoryCurrent=()=>false}){
 const settings=!!state.view?.settingsCanvas;
 const canvas=state.canvas||{},view=state.view||{},draft=view.canvasDraft||{},layout=usePanelLayout(state,act),panel=useRef(null),actRef=useRef(act);
 actRef.current=act;
 const [controlsHost,setControlsHost]=useState(null),[actionsHost,setActionsHost]=useState(null),overviewRef=useRef(null);
 const contentRef=useRef(null),readerRef=useRef(null),inspectorRef=useRef(null),controlsInvoker=useRef(null),controlsFocus=useRef(null),controlsRestore=useRef(null);
 const submitClick=useRef(null),fileOpenIntent=useRef(null),documentFocus=useRef(null),[,commitFileFocus]=useState(0);
 const [detailsOverlay,setDetailsOverlay]=useState(true);
 const [overviewDraft,setOverviewDraft]=useCanvasOverviewState(state),overviewState={...state,view:{...view,canvasDraft:overviewDraft}};
 const sectionChange=next=>setOverviewDraft({sections:next.sections});
 const artifacts=chatArtifacts(state),hasContent=!!state.canvasWorkspace?.views?.length&&!canvas.placeholder,hasArtifacts=artifacts.length>0;
 useEffect(()=>{
  if(!canvas.open&&panel.current?.contains(document.activeElement))document.querySelector('.a-canvas-toggle')?.focus({preventScroll:true});
 },[canvas.open]);
 const mounted=useRef(false);
 if(canvas.open)mounted.current=true;
 const focused=!suppressed&&!!state.selectedSessionId&&!!canvas.open&&!!view.canvasFocused,controls=!!view.canvasControlsExpanded;
 const resourceView=state.canvasWorkspace?.views?.find(item=>item.viewId==='primary');
 const changeDraft=value=>patch(act,{canvasDraft:{...draft,...value},...((value.open||value.browser)?{canvasControlsExpanded:true}:{})});
 const overview=showingOverview(state);
 const workspacePath=(state.workspaces||[]).find(row=>row.id===state.selectedWorkspaceId)?.path||'';
 const activeFilePath=activeCanvasFilePath(state);
 const openTabs=artifacts.filter(row=>row.tabOpen);
 const activeTabIndex=openTabs.findIndex(row=>row.id===canvas.id);
 const activeTabIdentity=activeTabIndex>=0?canvasDocumentIdentities(openTabs,{workspacePath,activeId:canvas.id,activePath:activeFilePath})[activeTabIndex]:null;
 const activeFile=hasContent&&!overview&&!settings&&canvas.kind!=='context-inspector'?canvasFileIdentity(activeFilePath,workspacePath,activeTabIdentity?.qualifier||''):null;
 const visible=!suppressed&&!!state.selectedSessionId&&!!canvas.open,covered=visible&&controls&&detailsOverlay;
 const navigation=useCanvasNavigation(panel,visible),navigationMenu=useRef(null);
 const {selectedSessionId,selectedWorkspaceId}=state;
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
  // Opening the file can widen Canvas. Let Auto choose its committed mode
  // before focusing a control that the resize might immediately replace.
  if(ready&&navigation.measure())return;
  fileOpenIntent.current=null;
  if(ready)documentFocus.current?.(id);
 });
 const noteFileSubmitClick=event=>{
  // Implicit Enter in the path field and native submit-button activation both
  // click the submit button. Preserve the browser's submit and validation.
  if(!event.nativeEvent.isTrusted||event.detail!==0||event.nativeEvent.pointerType)return;
  const click={button:event.currentTarget};submitClick.current=click;
  // A native event can drain microtasks before running its submit default.
  setTimeout(()=>{if(submitClick.current===click)submitClick.current=null},0);
 };
 const openWorkspaceFile=async event=>{
  event.preventDefault();
  const form=event.currentTarget,click=submitClick.current;
  submitClick.current=null;fileOpenIntent.current=null;
  const keyboard=click&&event.nativeEvent.submitter===click.button&&form.contains(document.activeElement);
  const request=act('canvas.show',{kind:draft.kind||'auto',path:draft.path||'',sessionId:selectedSessionId});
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
 useEffect(()=>{
  const dismiss=event=>{const menu=navigationMenu.current;if(menu?.open&&!menu.contains(event.target))menu.open=false};
  document.addEventListener('pointerdown',dismiss);return()=>document.removeEventListener('pointerdown',dismiss);
 },[]);
 // Measure the Canvas, not the window: a narrow split pane also needs the sheet.
 // The observed content box is independent of the inspector's own width.
 useLayoutEffect(()=>{
  const node=contentRef.current;if(!node||!visible)return;
  const measure=()=>{
   const narrow=(panel.current||node).getBoundingClientRect().width<720;
   if(narrow&&readerRef.current?.contains(document.activeElement)){controlsInvoker.current=document.activeElement;controlsFocus.current='close'}
   setDetailsOverlay(narrow);
  };
  measure();const observer=new ResizeObserver(measure);observer.observe(node);return()=>observer.disconnect();
 },[visible]);
 useEffect(()=>{
  const supersede=()=>{controlsFocus.current=null;controlsRestore.current=null};
  document.addEventListener('keydown',supersede,true);document.addEventListener('pointerdown',supersede,true);
  return()=>{document.removeEventListener('keydown',supersede,true);document.removeEventListener('pointerdown',supersede,true)};
 },[]);
 const restoreControlsFocus=()=>{
  const target=controlsInvoker.current;
  if(target?.isConnected&&target.getClientRects().length&&!target.closest('[inert],[hidden]'))target.focus({preventScroll:true});
  else panel.current?.querySelector(overview?'[aria-label="Chat overview"]':'[aria-label="Canvas details"]')?.focus({preventScroll:true});
 };
 const closeControls=()=>{
  controlsFocus.current=null;
  // Restore only after the reader is no longer inert. New input clears this
  // intent; a late receipt must not steal navigation or header-toggle focus.
  controlsRestore.current=inspectorRef.current?.contains(document.activeElement)?state.selectedSessionId:null;
  return patch(act,{canvasControlsExpanded:false});
 };
 const openControls=(target='close')=>{
  controlsInvoker.current=document.activeElement;
  if(controls){inspectorRef.current?.querySelector(target==='version'?'[aria-label="Artifact version"]':'[aria-label="Close canvas details"]')?.focus({preventScroll:true});return}
  controlsFocus.current=target;return patch(act,{canvasControlsExpanded:true});
 };
 useLayoutEffect(()=>{
  if(!visible||!controls){
   controlsFocus.current=null;
   if(visible&&controlsRestore.current===state.selectedSessionId)restoreControlsFocus();
   controlsRestore.current=null;return;
  }
  const target=controlsFocus.current;controlsFocus.current=null;
  // A resize can cover a previously focused reader. Move to the same stable
  // inspector, leaving the header toggle and document navigation available.
  if(target||covered&&readerRef.current?.contains(document.activeElement)){
   if(!target)controlsInvoker.current=document.activeElement;
   inspectorRef.current?.querySelector(target==='version'?'[aria-label="Artifact version"]':'[aria-label="Close canvas details"]')?.focus({preventScroll:true});
  }
 },[controls,covered,visible,state.selectedSessionId]);
 useEffect(()=>{controlsInvoker.current=null;controlsFocus.current=null;controlsRestore.current=null},[state.selectedSessionId]);
 useCanvasReading(overviewRef,state.selectedSessionId,'overview',!!canvas.open&&overview&&!suppressed);
 // The focused scope includes the external header toggle. Reuse its existing
 // Escape owner so Details closes first there too, without a global listener.
 useModalFocus(panel,focused,()=>controls?closeControls():patch(actRef.current,{canvasFocused:false}),'#canvas-toggle');
 useEffect(()=>{if(focused)panel.current?.querySelector('[aria-label="Exit canvas focus"]')?.focus({preventScroll:true})},[focused]);
 useEffect(()=>{
  if(!visible||!overview||!draft.library||!['outputs','publishing'].includes(draft.delivery))return;
  const id=draft.delivery==='outputs'?'review':draft.delivery;
  setOverviewDraft({sections:{...overviewDraft.sections,[id]:true}});
  // Consume the existing navigation target only after its visible destination
  // has been reached. Clearing it earlier cancels this frame via optimistic state.
  const timer=requestAnimationFrame(()=>{const section=panel.current?.querySelector(`[data-overview-section="${id}"]`);section?.scrollIntoView({block:'nearest',behavior:'instant'});section?.querySelector('summary')?.focus({preventScroll:true});patch(actRef.current,{canvasDraft:{...draft,delivery:null}})});
  return()=>cancelAnimationFrame(timer);
 },[visible,overview,state.selectedSessionId,draft.library,draft.delivery]);
 useEffect(()=>{
  if(!visible||!overview||draft.delivery!=='permissions')return;
  const key=draft.permissionHistoryKey;
  setOverviewDraft({sections:{...overviewDraft.sections,permissions:true}});
  // Clear only the still-current target after document commands settle. The
  // dispatch owner derives its draft then; never send this render's stale copy.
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
 const latestEvent=canvas.events?.at(-1);
 return <CanvasVersionLoadProvider view={resourceView}><CanvasPrimaryActionsHost.Provider value={actionsHost}><CanvasControlsHost.Provider value={controlsHost}><aside ref={panel} id="workspace-canvas" className="a-canvas-panel" hidden={suppressed||!canvas.open||!state.selectedSessionId} inert={suppressed||!canvas.open||!state.selectedSessionId} aria-hidden={suppressed||!canvas.open||!state.selectedSessionId||undefined} data-part="canvas" data-navigation={navigation.mode} data-navigation-preference={navigation.preference} data-mode={overview?'overview':'artifact'} data-focused={focused} data-controls={controls} data-pinned={!!view.canvasControlsPinned} aria-label="Canvas" role={focused?'dialog':undefined} aria-modal={focused||undefined} aria-owns={focused?'canvas-toggle':undefined} onKeyDown={event=>{
  if(event.key==='Escape'&&navigationMenu.current?.open){event.preventDefault();navigationMenu.current.open=false;navigationMenu.current.querySelector('summary')?.focus();return}
  if(controls&&event.key==='Escape'&&!event.defaultPrevented&&!event.target.closest('dialog[open]')){event.preventDefault();closeControls()}
 }}>

  {!focused&&!layout.overlay&&<PaneResizer layout={layout} pane="canvas"/>}
  <div className="a-canvas-chrome">
   <header className="a-canvas-head"><CanvasTabs state={state} act={act} dispatch={dispatch} overview={overview} compact={navigation.mode==='compact'} documentFocusRef={documentFocus} onInteraction={navigation.interaction} onOverview={()=>patch(act,{settingsCanvas:false,canvasControlsExpanded:false,canvasDraft:{...draft,library:true,open:false,browser:false}})}/>
    <details ref={navigationMenu} className="a-canvas-more" onBlur={event=>{if(event.relatedTarget&&!event.currentTarget.contains(event.relatedTarget))event.currentTarget.open=false}}><summary aria-label="More canvas options" title="More canvas options"><MoreHorizontal/></summary><div className="a-canvas-more-menu"><label>Navigation<select aria-label="Canvas navigation" value={navigation.preference} onChange={event=>navigation.choose(event.target.value)}><option value="auto">Auto</option><option value="tabs">Tabs</option><option value="compact">Compact</option></select></label><p className="a-caption">Auto uses tabs when this pane is wide and tall. Your choice stays on this browser.</p><button type="button" className="a-soft" onClick={()=>{navigationMenu.current.open=false;openControls()}}>Canvas details</button></div></details>
    <button type="button" className="a-icon" aria-label={focused?'Exit canvas focus':'Focus canvas'} aria-pressed={focused} data-action="view.update" onClick={()=>patch(act,{canvasFocused:!focused})}>{focused?<Minimize2/>:<Maximize2/>}</button>
   </header>
   <div className="a-canvas-artifact-toolbar" hidden={overview||!hasContent||canvas.kind==='context-inspector'}>
    {activeFile&&<button type="button" className="a-canvas-active-file" data-part="canvas-active-file" aria-label={`File details: ${activeFile.displayPath}`} aria-expanded={controls} aria-controls="canvas-options" data-tooltip={activeFile.fullPath} onClick={()=>controls?closeControls():openControls()}><FileText aria-hidden="true"/><span className="a-canvas-active-file-path">{activeFile.dirPath&&<span className="a-canvas-active-file-dir">{activeFile.dirPath}</span>}<span className="a-canvas-active-file-name">{activeFile.leaf}</span></span></button>}
    {resourceView?.versions?.length>0&&canvas.kind!=='context-inspector'&&<button type="button" className="a-canvas-version-shortcut a-soft" aria-label="Choose artifact version" aria-expanded={controls} aria-controls="canvas-options" onClick={()=>openControls('version')}>{canvasVersionLabel(resourceView,canvas.kind)}</button>}
    <div ref={setActionsHost} className="a-canvas-primary-actions"/>
    <button type="button" className="a-soft a-canvas-details" aria-label="Canvas details" aria-expanded={controls} aria-controls="canvas-options" onClick={()=>controls?closeControls():openControls()}><Info/><span>Details</span></button>
   </div>
  </div>
  <CanvasDetailsAction.Provider value={{expanded:controls,toggle:()=>controls?closeControls():openControls()}}><div ref={contentRef} className="a-canvas-content" data-details-overlay={detailsOverlay}>
   <div ref={readerRef} className="a-canvas-reader" inert={covered} aria-hidden={covered||undefined}>
   {resourceView?.versions?.length>0&&!canvas.app&&!['settings','context-inspector','browser','mcp-app'].includes(canvas.kind)&&<CanvasDocumentRefresh key={state.selectedSessionId+':'+resourceView.resourceId+':'+(resourceView.selectedVersion??'latest')} view={resourceView} dispatch={dispatch}/>}
  <div className="a-canvas-body">
   {settings&&<div className="a-settings-canvas">{settingsSurface}</div>}
   <div hidden={settings} className="a-canvas-session-body">
   <McpAppVisibilityProvider visible={!suppressed&&!!canvas.open&&!draft.library&&!settings}><CanvasWorkspace state={state} dispatch={dispatch} hidden={!!draft.library}/></McpAppVisibilityProvider>
   <div key={state.selectedSessionId??'draft'} ref={overviewRef} className="a-canvas-overview-page" role="region" aria-label="Chat overview" tabIndex={0} hidden={!overview} inert={!overview}>
    <ChatOverview state={overviewState} act={act} changeDraft={changeDraft} onSectionChange={sectionChange} onFilter={filter=>setOverviewDraft({filter})}/>
    <div className="a-chat-overview"><CanvasOverviewSection id="permissions" title="Permissions history" summary={approvalGroups(state.sessions?.find(row=>row.id===state.selectedSessionId)).history.length} draft={overviewDraft} onChange={sectionChange} defaultOpen={false} lazy><PermissionHistory session={state.sessions?.find(row=>row.id===state.selectedSessionId)}/></CanvasOverviewSection></div>
    <section className="a-canvas-delivery" aria-label="Output actions">
     <CanvasOverviewSection id="review" title="Outputs & review" draft={overviewDraft} onChange={sectionChange} defaultOpen={draft.delivery==='outputs'} lazy><OutputSettings session={state.sessions?.find(row=>row.id===state.selectedSessionId)} state={state} act={act}/></CanvasOverviewSection>
     <CanvasOverviewSection id="publishing" title="Publishing" draft={overviewDraft} onChange={sectionChange} defaultOpen={draft.delivery==='publishing'} lazy><PublishingSettings session={state.sessions?.find(row=>row.id===state.selectedSessionId)} state={state} act={dispatch}/></CanvasOverviewSection>
    </section>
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
 </CanvasDetailsAction.Provider></aside></CanvasControlsHost.Provider></CanvasPrimaryActionsHost.Provider></CanvasVersionLoadProvider>;
}
