import {WorkspaceWork,SharedWorkBrowser} from './workspace-work';
import {NativeComputerButton} from './native-window.jsx';
import {nativeWindowEvent} from './native-window.js';
import {ArchiveButton} from './archive-feedback.jsx';
import {WorkspaceConfiguration,WorkspaceSettingsBoundary} from './workspace-configuration';
import {useChatTitle} from './use-chat-title';
import React,{useContext,useEffect,useLayoutEffect,useRef,useState,useId} from 'react';
import {createPortal} from 'react-dom';
import {Home as HomeIcon,Folder,Plus,Search,ChevronRight,ArrowLeft,Settings,Info,MoreHorizontal,MessageCircle,Pin,Archive,Bug,Pencil,Share2,ChevronDown,Trash2,ScanEye,PanelLeft,FileText,Copy,X,AudioLines,Mic,MicOff,Volume2,VolumeX,Bell,SlidersHorizontal,CalendarClock} from 'lucide-react';
import {WorkNavigationContext,workSurface} from './work-navigation';
import {AdaptiveWorkHome,AdaptiveWorkChats} from './adaptive-work.jsx';
import {WorkLandingFrame,LandingToolbar,useLandingLayout,useWorkspaceChatView} from './work-landing';
import {useNavigationController,NavigationEditor,ChatSearch} from './shell/navigation-components';
import {WorkspaceCleanup} from './storage-settings';
import {WorkspaceExplorer} from './workspace-explorer';
import {WorkspaceForm,WorkspacePicker} from './workspace-setup';
import {WorkspaceReadiness} from './workspace-starters';
import {WorkspaceResourcesOwner,WorkspaceResourcesSlot} from './workspace-resource-inventory';
import {WorkspaceBundleDefault} from './bundle-controls';
import {newChatSetup} from './new-chat';
import {useActivityClock,CopyDetail} from './navigation-details';
import {useInertWhile,useModalFocus,useNarrowScreen,navigationExpanded,NAVIGATION_NARROW_QUERY} from './responsive-navigation';
import {ShellSlot} from './shell/runtime';
import {CanvasToggle} from './shell-panels';
import {AttentionBadge} from './attention';
import {chatPage,isTopLevelChat} from './chat-navigation';
import {sessionStatus} from './session-status';
import {ownershipState} from './ownership';
import {hasNavigationResource} from './shell/navigation-demand';
import {NavigationResourceStatus} from './shell/navigation-resource-status';
import {DestinationHistory} from './destination-history.jsx';
import {sessionIdentity} from './navigation-presentation';
import {writeClipboardText} from './clipboard-copy';
import {instanceIcon,instanceLabel} from './instance-branding.js';

export function WorkDialog({label,onClose,children,initialFocus}){
 const ref=useRef(null);useModalFocus(ref,true,onClose);
 useEffect(()=>{if(initialFocus)ref.current?.querySelector(initialFocus)?.focus()},[initialFocus]);
 return createPortal(<div className="a-work-dialog-backdrop" onSubmit={e=>e.stopPropagation()} onPaste={e=>e.stopPropagation()} onDrop={e=>e.stopPropagation()} onClick={e=>{if(e.target===e.currentTarget)onClose()}}><section ref={ref} role="dialog" aria-modal="true" aria-label={label} className="a-work-dialog"><div className="a-work-dialog-head"><strong>{label}</strong><button type="button" className="a-icon" aria-label={'Close '+label} onClick={onClose}><X/></button></div>{children}</section></div>,document.getElementById('amp-one'));
}
export function ComposerWorkspace({state,act}){
 const [open,setOpen]=useState(false),trigger=useRef(null),setup=newChatSetup(state),workspace=state.workspaces?.find(row=>row.path===setup.workspace);
 const close=()=>{setOpen(false);requestAnimationFrame(()=>trigger.current?.focus())};
 return <><button type="button" ref={trigger} className="a-composer-workspace" aria-label="Choose workspace" aria-expanded={open} onClick={event=>{event.currentTarget.focus();setOpen(true)}}><Folder/><span>{setup.location?.kind==='managed'||!setup.workspace?'No workspace':workspace?.name||setup.workspace.split('/').at(-1)}</span><ChevronRight/></button>{open&&<WorkDialog initialFocus='input[type="search"]' label="Choose a workspace" onClose={close}><WorkspacePicker state={state} act={act} setup={setup} onChange={async value=>{const result=await act('view.update',{patch:{newSessionDraft:{...setup,...value}}});if(!result?.accepted)throw Error(result?.error||'Could not select this workspace.');close()}}/></WorkDialog>}</>;
}
export function WorkspaceCreation({state,act,onClose}){
 const nav=useContext(WorkNavigationContext);
 return <WorkDialog label="Workspace" onClose={onClose}><WorkspaceForm state={state} act={act} fromDraft={!state.selectedSessionId} onCancel={onClose} onDone={result=>{onClose();if(result?.workspaceId)nav.browse('workspace',result.workspaceId);else nav.browse('workspaces')}}/></WorkDialog>;
}
function ActionMenu({label,children,icon=<MoreHorizontal/>,badge,caption}){
 const ref=useRef(null),[open,setOpen]=useState(false);
 useEffect(()=>{if(!open)return;ref.current?.querySelector('.a-work-menu-items button')?.focus();const dismiss=e=>{if(!ref.current?.contains(e.target))setOpen(false)};const escape=e=>{if(e.key==='Escape'){setOpen(false);ref.current?.querySelector('button')?.focus()}};document.addEventListener('pointerdown',dismiss);document.addEventListener('keydown',escape);return()=>{document.removeEventListener('pointerdown',dismiss);document.removeEventListener('keydown',escape)}},[open]);
 return <div className="a-work-menu" ref={ref} onKeyDown={event=>{if(open&&event.key==='Escape'){event.preventDefault();event.stopPropagation();setOpen(false);ref.current?.querySelector('button')?.focus()}}} onBlur={event=>{if(event.relatedTarget&&!event.currentTarget.contains(event.relatedTarget))setOpen(false)}}><button type="button" className={caption?'a-soft a-chat-menu-trigger':'a-icon'} aria-label={label} aria-expanded={open} onClick={()=>setOpen(!open)}>{icon}{caption&&<><span>{caption}</span><ChevronDown/></>}{badge}</button>{open&&<div className="a-work-menu-items" role="group" aria-label={label} onClickCapture={()=>ref.current?.querySelector('button')?.focus()} onClick={e=>{if(e.target.closest('button'))setOpen(false)}}>{children}</div>}</div>;
}
export function AppFooter({state,connected,open,act}){
 return <div className="a-work-footer">
  <div className="a-footer-status"><ShellSlot name="app.status"><span className={`a-dot ${connected?'':'pending'}`} title={connected?'Connected':'Reconnecting'}/></ShellSlot><span>{connected?'Connected':'Reconnecting…'}</span><ShellSlot name="app.actions"><ActionMenu label="App options" badge={<AttentionBadge state={state} count={Math.max(state.attention?.badgeUnread??state.attention?.unread??0,state.attention?.settingsUnread??0)}/>}>
   <button title="Activity and unread notifications" onClick={()=>open('activity')}><Bell/><span>Activity</span><AttentionBadge state={state}/></button>
   <button onClick={()=>open('feedback')}><Bug/>Send feedback</button>
   <button onClick={()=>open('automation')}><CalendarClock/><span>Automations</span></button>
   <button onClick={()=>open('agent')}><ScanEye/>What agents see</button>
   <button onClick={()=>open('settings')}><Settings/><span>Settings</span><AttentionBadge state={state} settings/></button>
  </ActionMenu></ShellSlot></div>
 </div>;
}
function SessionActionMenu({session,children}){
 const operation=useRef(null),[pending,setPending]=useState(false),[notice,setNotice]=useState('');
 // The keyed owner is replaced on session/underlying-ID changes. An old write
 // may still settle, but must not announce success or failure in a newer visit.
 useLayoutEffect(()=>()=>{operation.current=null},[]);
 async function copy(){
  if(operation.current)return;
  const current={};operation.current=current;setPending(true);setNotice('Copying session ID…');
  try{
   await writeClipboardText(sessionIdentity(session));
   if(operation.current===current)setNotice('Session ID copied.');
  }catch(error){
   if(operation.current===current)setNotice(error?.name==='ClipboardUnavailable'
    ?'Clipboard is unavailable in this browser. Session ID was not copied.'
    :error?.name==='NotAllowedError'||error?.name==='SecurityError'
     ?'Clipboard access was denied. Session ID was not copied.'
     :'Session ID could not be copied.');
  }finally{if(operation.current===current){operation.current=null;setPending(false)}}
 }
 return <div className="a-session-action-menu">
  <ActionMenu label="Chat" icon={<Info/>}>
   <button type="button" onClick={copy} disabled={pending} aria-busy={pending}><Copy/>Copy session ID</button>
   {children}
  </ActionMenu>
  <span className="a-session-copy-notice" role="status" aria-live="polite" aria-atomic="true">{notice}</span>
 </div>;
}
export function WorkHeader({state,session,act,open,narrow,presentation,fileDropHandlers,instanceAccent,panelOpen=!!state.view?.panel}){
 const nav=useContext(WorkNavigationContext),surface=workSurface(state),browsing=surface!=='chat';
 const displayTitle=useChatTitle(session,{eager:!browsing}).title;
 const workspace=surface==='workspace'?state.workspaces?.find(row=>row.id===state.view.workWorkspaceId):null;
 const navigationNarrow=useNarrowScreen(NAVIGATION_NARROW_QUERY);
 const peek=nav?.peek,navOpen=navigationExpanded(state.view,navigationNarrow)||!!peek?.active,header=useRef(null),heading=useRef(null);
 const [headingOverflow,setHeadingOverflow]=useState(false);
 // Share inert ownership with the modal helpers; restoring a captured JSX
 // inert attribute after a panel closes would otherwise block the header.
 useInertWhile(header,panelOpen);
 useLayoutEffect(()=>{
  const node=header.current;if(!node)return;
  const overlay=window.navigator?.windowControlsOverlay;let frame=null;
  const measure=()=>node.closest('#amp-one')?.style.setProperty('--a-navigation-top',`${node.getBoundingClientRect().bottom}px`);
  const schedule=()=>{
   if(frame!==null)window.cancelAnimationFrame(frame);
   frame=window.requestAnimationFrame(()=>{frame=window.requestAnimationFrame(()=>{frame=null;measure()})});
  };
  // Overlay clearance changes before the next layout measurement.
  measure();const observer=new ResizeObserver(measure);observer.observe(node);window.addEventListener('resize',schedule);overlay?.addEventListener?.('geometrychange',schedule);window.addEventListener(nativeWindowEvent,schedule);
  return()=>{observer.disconnect();window.removeEventListener('resize',schedule);overlay?.removeEventListener?.('geometrychange',schedule);window.removeEventListener(nativeWindowEvent,schedule);if(frame!==null)window.cancelAnimationFrame(frame)};
 },[]);
 const title=surface==='home'?'Home':surface==='workspaces'?'All workspaces':surface==='chats'?'All chats':surface==='workspace'?workspace?.name||'Workspace':displayTitle;
 useLayoutEffect(()=>{
  const node=heading.current;
  if(!node||surface!=='chat'||!session){setHeadingOverflow(false);return;}
  const measure=()=>setHeadingOverflow(node.scrollHeight>node.clientHeight+1||node.scrollWidth>node.clientWidth+1);
  measure();
  if(typeof ResizeObserver==='undefined')return;
  const observer=new ResizeObserver(measure);observer.observe(node);
  return()=>observer.disconnect();
 },[title,surface,session?.id]);
 return <header ref={header} className="a-work-header" data-part="header" {...fileDropHandlers}>
  <button type="button" className="a-brand a-work-brand" data-instance-brand aria-label="Amplifier Home" title={state.instanceBranding?.name||'Amplifier Home'} onClick={()=>nav.home({navExpanded:false})}><img src={state.instanceBranding?instanceIcon(state.instanceBranding,192,instanceAccent):'/branding/icons/amplifier-icon-128.png'} alt=""/><span>{instanceLabel(state.instanceBranding)}</span></button>
  <NativeComputerButton/>
  <button id="navigation-toggle" type="button" className="a-icon a-work-nav-toggle" aria-label={peek?.active?'Pin navigation open':navOpen?'Close navigation':'Open navigation'} aria-expanded={navOpen} aria-controls="workspace-navigation" data-action="view.update" {...peek?.trigger} onClick={()=>{const next=!!peek?.active||!navOpen;act('view.update',{patch:{navExpanded:next,...(!navigationNarrow?{navPinned:next}:{}),toolbarMenuOpen:false}});peek?.dismiss()}}><PanelLeft/>{!navOpen&&<AttentionBadge state={state}/>}</button>
  <nav className="a-site-navigation" aria-label="Site navigation">
   <button type="button" className="a-icon a-work-home-nav" aria-label="Home" title="Home" aria-current={surface==='home'?'page':undefined} onClick={()=>nav.home({navExpanded:false})}><HomeIcon/></button>
   <DestinationHistory history={nav.history} onVisit={nav.visitHistory} onRecent={nav.visitRecent} disabled={!!state.navigationPending}/>
  </nav>
  <ShellSlot name="conversation.header">{surface!=='home'&&<div className="a-work-heading"><strong ref={heading} title={title} aria-current="page" {...(surface==='chat'&&session?{role:'heading','aria-level':1,'data-part':'session-heading','data-session-id':session.id,tabIndex:headingOverflow?0:-1}:surface==='chat'?{role:'heading','aria-level':1,'data-part':'new-draft-heading',tabIndex:-1}:{})}>{title}</strong></div>}</ShellSlot>
  <div className="a-work-header-actions">
   <button type="button" className="a-icon" aria-label="Settings" title="Settings" onClick={()=>open('settings')}><Settings aria-hidden="true"/><AttentionBadge state={state} settings/></button>
   {!browsing&&session&&<><SessionActionMenu key={JSON.stringify([session.id,sessionIdentity(session)])} session={session}>
    <button onClick={()=>open('chat-rename')}><Pencil/>Rename</button>
    <button data-action="session.pin" onClick={()=>act('session.pin',{id:session.id,pinned:!(state.pinnedSessionIds||[]).includes(session.id)})}><Pin/>{(state.pinnedSessionIds||[]).includes(session.id)?'Unpin':'Pin'}</button>
    {!session.externalAgent&&<button onClick={()=>open('chat-share')}><Share2/>Share or save</button>}
    <button onClick={()=>open('session-details')}><Info/>Chat info</button>
    {session.externalAgent&&<button onClick={()=>open('chat-write-files')}><Settings/>Access &amp; approvals</button>}
    <button onClick={()=>open('chat-help')}><Bug/>Help &amp; diagnostics</button>
    {!session.externalAgent&&<button onClick={()=>open('chat-advanced')}><Settings/>Advanced<ChevronRight/></button>}
    <hr/>
    <ArchiveButton chat={session} archived={Object.hasOwn(state.conversationOrganization?.archived||{},session.id)}/>
    {isTopLevelChat(session)&&<button className="a-danger" onClick={()=>{if(nav?.deleteChat)nav.deleteChat({id:session.id,title:displayTitle||session.title,managed:session.location?.kind==='managed'});else open('delete-session')}}><Trash2/>Delete</button>}
   </SessionActionMenu><CanvasToggle state={state} act={act} layout={presentation.layout}/></>}
  </div>
 </header>;
}
export function WorkspaceFiles({workspace,state,act}){
 const [path,setPath]=useState(workspace.path),[error,setError]=useState(''),[loading,setLoading]=useState(false),[copied,setCopied]=useState(''),[preview,setPreview]=useState(null);
 const [opening,setOpening]=useState(null),pending=useRef(false),navigation=useRef(null);
 const folderFocus=useRef(null),pathLabel=useRef(null);
 // Ignore notices from an obsolete visit. File opening and destination
 // presentation are one host action, never a navigation after its receipt.
 useLayoutEffect(()=>{const visit={};navigation.current=visit;setError('');return()=>{navigation.current=null}},[state.selectedSessionId,state.selectedWorkspaceId,state.navigationPending,state.view?.workSurface,state.view?.workWorkspaceId,state.view?.workWorkspaceTab,state.view?.panel,workspace.id,path]);
 const controlId='workspace-files-'+workspace.id,listing=state.locationListing?.controlId===controlId&&state.locationListing.path===path?state.locationListing:null;
 const status=state.actionStatus?.['locations.list'],operation=status?.target?.controlId===controlId?status:null;
 const busy=loading||['queued','working'].includes(operation?.phase),failure=error||(operation?.phase==='error'?operation.error:'');
 useEffect(()=>{let live=true;setLoading(true);setError('');Promise.resolve(act('locations.list',{controlId,path,directoriesOnly:false})).then(result=>{if(result?.accepted===false&&live)setError(result.error||'Could not list files.')}).catch(e=>{if(live)setError(e.message)}).finally(()=>{if(live)setLoading(false)});return()=>{live=false}},[path,workspace.id]);
 const selected=state.sessions?.find(row=>row.id===state.selectedSessionId),canOpen=selected?.workspace===workspace.path;
 const title=selected?.title||'Untitled chat',duplicate=canOpen&&state.sessions.some(row=>row.id!==selected.id&&row.workspace===workspace.path&&(row.title||'Untitled chat')===title);
 const destination=`Open in “${title}”${duplicate?' · '+selected.id:''}`;
 const browseFolder=(next,opener)=>{
  if(pending.current||next===path)return;
  folderFocus.current=opener?{next,opener}:null;setPreview(null);
  setPath(next);
 };
 useLayoutEffect(()=>{
  const intent=folderFocus.current;
  folderFocus.current=null;
  if(intent?.next!==path||state.view?.panel)return;
  const {opener}=intent,active=document.activeElement;
  // Leave the Parent button alone when it is still usable. Otherwise orient
  // to the path as soon as it changes, independently of listing completion.
  if((!opener.isConnected||opener.disabled)&&(active===opener||active===document.body)&&document.hasFocus()&&!pathLabel.current?.closest('[hidden],[inert]'))pathLabel.current?.focus();
 },[path]);
 async function openFile(file){
  if(pending.current||canOpen&&state.navigationPending)return;
  const visit=navigation.current;
  pending.current=true;setOpening(file.path);setError('');
  try{
   if(canOpen){
    const result=await act('canvas.openFile',{sessionId:selected.id,workspace:workspace.path,path:file.path,showConversation:true});
    if(navigation.current!==visit)return;
    if(result?.accepted!==true||result.result?.status!=='opened')setError(result?.result?.message||result?.error||'This file could not be opened.');
   }else{
    const response=await act('workspace.previewFile',{workspace:workspace.path,path:file.path});
    if(navigation.current!==visit)return;
    const receipt=response?.result?.accepted!==undefined?response.result:response;
    if(receipt?.accepted!==true||typeof receipt.result?.content!=='string')setError(receipt?.error||response?.error||'This file could not be previewed.');
    else setPreview(receipt.result);
   }
  }catch(error){if(navigation.current===visit)setError(error.message||'This file could not be opened.')}
  finally{pending.current=false;if(navigation.current)setOpening(null)}
 }
 return <section className="a-work-files" aria-label="Workspace files">
  <p className="a-caption">Files on {state.workspaceDefaults?.hostLabel||'this host'}. Viewing this list does not add files to a message.</p>
  <div className="a-work-file-path"><button className="a-icon" type="button" disabled={path===workspace.path||!!opening} aria-label="Parent folder" onClick={e=>browseFolder(listing?.parent||workspace.path,e?.currentTarget)}><ArrowLeft/></button><code ref={pathLabel} tabIndex={-1}>{path}</code></div>
  {busy&&<p role="status">Loading files…</p>}{failure&&<p role="alert">{failure}</p>}
  {listing?.path===path&&listing.entries.map(row=><div className="a-work-file-row" key={row.path}>
   {row.directory?<Folder/>:<FileText/>}
   <button type="button" disabled={!!opening||!row.directory&&canOpen&&state.navigationPending}
    data-action={row.directory?undefined:canOpen?'canvas.openFile':'workspace.previewFile'}
    aria-busy={opening===row.path||undefined} onClick={event=>row.directory?browseFolder(row.path,event?.currentTarget):openFile(row)}>
    <span>{row.name}</span>{!row.directory&&<small>{opening===row.path?'Opening…':canOpen?destination:'Read-only preview'}</small>}
   </button>
   <button type="button" className="a-icon" aria-label={'Copy path for '+row.name} onClick={()=>navigator.clipboard.writeText(row.path).then(()=>setCopied(row.name),()=>setError('Clipboard unavailable.'))}><Copy/></button>
  </div>)}
  {listing?.truncated&&<p>Showing the first 300 entries. Browse a subfolder to see more.</p>}
  {preview&&<section className="a-workspace-file-preview" aria-label={'Read-only preview: '+preview.name}>
   <header><div><strong>{preview.name}</strong><code>{preview.path}</code></div><span>Read-only</span><button type="button" className="a-icon" aria-label="Close file preview" onClick={()=>setPreview(null)}><X/></button></header>
   {preview.binary?<p role="status">This file cannot be previewed as text.</p>:<pre aria-label="File contents">{preview.content||'This file is empty.'}</pre>}
   {preview.truncated&&<p className="a-caption">Showing the first 512 KiB.</p>}
  </section>}
  {copied&&<p role="status">Path copied: {copied}</p>}
 </section>;
}
function WorkBrowser({host,workspaceHost,state,act,dispatch,presentation,resourceSlot,onError}){
 const model=useNavigationController(host,'chats'),workspaceModel=useNavigationController(workspaceHost||host,'workspaces'),now=useActivityClock(),nav=useContext(WorkNavigationContext);
 const surface=workSurface(state),workspace=state.workspaces?.find(row=>row.id===state.view.workWorkspaceId)||workspaceModel.workspace,tab=state.view.workWorkspaceTab||'chats',active=!['chat','home'].includes(surface);
 const tabPrefix=useId().replaceAll(':',''),workspaceTabs=['chats','files','details',...(tab==='work'?['work']:[])];
 const identity=surface+(surface==='workspace'?':'+state.view.workWorkspaceId:'');
 const [mode,setMode]=useLandingLayout(identity,presentation);
 const [workspaceView,setWorkspaceView]=useWorkspaceChatView(surface==='workspace'?state.view.workWorkspaceId:null,mode,setMode);
 const workspacePending=surface==='workspace'&&(workspaceModel.state.navigationWorkspacePending||model.state.navigationWorkspacePending);
 const [searchUpdate,setSearchUpdate]=useState(null),searchUpdateSequence=useRef(0);
 const pane=useRef(null),detailsReveal=useRef(null);
 useLayoutEffect(()=>{
  if(surface==='workspace'&&!workspacePending)
   nav?.focusWorkspaceHeading?.(state.view.workWorkspaceId,pane.current?.querySelector('[data-workspace-editor-fallback]'));
 },[identity,workspacePending]);
 useLayoutEffect(()=>{
  const intent=detailsReveal.current;
  if(!intent)return;
  if(state.view.panel||workspace?.id!==state.view.workWorkspaceId||workspace?.path!==intent.path||
     (intent.entered&&tab!=='details')){detailsReveal.current=null;return}
  if(tab!=='details')return;
  intent.entered=true;
  if(workspacePending)return;
  detailsReveal.current=null;
  // Preserve the focused tab if it is clipped after the landing frame restores
  // its reading position.
  const {button,isCurrent}=intent;
  const cancel=()=>cancelAnimationFrame(frame);
  const frame=requestAnimationFrame(()=>{
   pane.current?.removeEventListener('wheel',cancel);
   if(!isCurrent()||!document.hasFocus()||document.activeElement!==button||!button.isConnected||
     button.closest('[hidden],[inert]')||!pane.current)return;
   const target=button.getBoundingClientRect(),bounds=pane.current.getBoundingClientRect();
   if(target.top<Math.max(0,bounds.top)||target.bottom>Math.min(window.innerHeight,bounds.bottom))
    button.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
  });
  const scroller=pane.current;
  scroller?.addEventListener('wheel',cancel,{passive:true,once:true});
  return ()=>{cancel();scroller?.removeEventListener('wheel',cancel)};
 },[tab,workspacePending,workspace?.id,workspace?.path,state.view.workWorkspaceId,state.view.panel]);
 const setTab=(next,event)=>{
  const button=event.currentTarget;
  const isCurrent=next==='details'&&tab!=='details'&&event.nativeEvent.isTrusted&&event.detail===0&&
   document.activeElement===button&&button.matches(':focus-visible')&&nav?.captureFocusInteraction?.();
  const intent=isCurrent?{button,isCurrent,path:workspace.path}:null;
  detailsReveal.current=intent;
  const result=act('view.update',{patch:{workWorkspaceTab:next}});
  if(intent)result.then(receipt=>{if(!receipt?.accepted&&detailsReveal.current===intent)detailsReveal.current=null});
  return result;
 };
 const moveWorkspaceTab=event=>{
  const keys=['ArrowLeft','ArrowRight','Home','End'];
  if(!keys.includes(event.key))return;
  const button=event.target.closest?.('[role="tab"]'),index=workspaceTabs.indexOf(button?.dataset.workspaceTab);
  if(index<0)return;
  const next=event.key==='Home'?0:event.key==='End'?workspaceTabs.length-1:(index+(event.key==='ArrowRight'?1:-1)+workspaceTabs.length)%workspaceTabs.length;
  event.preventDefault();
  const target=event.currentTarget.querySelector(`[data-workspace-tab="${workspaceTabs[next]}"]`);
  target?.focus();
  if(target)setTab(workspaceTabs[next],{currentTarget:target,nativeEvent:{isTrusted:false,detail:1}});
 };
 const view=surface==='chats'?{...model.view,...model.state.sidebarNavigation?.recentView,...model.view.navRecentView,navChatScope:'all'}:{...model.view,navChatScope:'workspace'};
 const page=surface==='chats'?chatPage({...model.state,view},model.workspace,{section:'search'}):null;
 const viewAct=(name,args)=>{
  if(name!=='view.update'||surface!=='chats')return model.act(name,args);
  const patch=args?.patch||{},snapshot=host.getSnapshot(),next={...snapshot.sidebarNavigation?.recentView,...snapshot.view?.navRecentView,...patch};
  delete next.navAge;delete next.navShowAgentCreated;delete next.navHidePinned;
  if(!Object.hasOwn(patch,'navChatPage'))delete next.navChatPage;
  const owner=host,token=++searchUpdateSequence.current,clearing=['navArchive','navStatusFilter','navLocationFilter','navAgentFilter'].some(key=>Object.hasOwn(patch,key));
  setSearchUpdate(clearing?{owner,pending:true}:null);
  const outerPatch=Object.hasOwn(patch,'navAgentFilter')&&snapshot.view?.navAgentFilter!==undefined?{navAgentFilter:patch.navAgentFilter,navRecentView:next}:{navRecentView:next};
  return Promise.resolve(model.act(name,{patch:outerPatch})).then(receipt=>{
   if(searchUpdateSequence.current===token)setSearchUpdate(receipt?.accepted===false?{owner,error:receipt.error||'Search filters were not saved.'}:null);
   return receipt;
  },error=>{
   if(searchUpdateSequence.current===token)setSearchUpdate({owner,error:error.message||'Search filters were not saved.'});
   return {accepted:false,error:error.message||'Search filters were not saved.'};
  });
 };
 const activeSearchWorkspace=state.workspaces?.find(row=>row.id===(state.selectedWorkspaceId||state.view.workWorkspaceId))||workspace||model.workspace||null;
 const title=surface==='workspace'?workspacePending?'Loading workspace…':workspace?.name||'Workspace unavailable':surface==='workspaces'?'All workspaces':'All chats';
 const description=surface==='workspace'?null:surface==='workspaces'?'Find a workspace, browse its folders, or start something new.':'Find a conversation or see what needs your attention.';
 const readingKey=JSON.stringify([mode,tab,view.navFilter,view.navStatusFilter,view.navArchive,view.navSort,view.navGroup,view.navLocationFilter,view.navAgentFilter,page?.index,workspaceModel.state.workspaceExplorer?.page,workspaceModel.state.workspaceExplorer?.filter,workspaceModel.state.workspaceExplorer?.mode,workspaceModel.state.workspaceExplorer?.archive,workspaceModel.state.workspaceExplorer?.path]);
 return <WorkLandingFrame paneRef={pane} mode={mode} presentation={presentation} identity={identity} contentKind={surface==='workspace'&&tab!=='chats'?'material':'landing'} readingKey={readingKey} ready={!(surface==='workspace'&&tab==='chats')&&!page?.pending&&!workspacePending&&(surface!=='workspaces'||hasNavigationResource(workspaceModel.state,'workspaceExplorer'))} title={title} description={description}
  toolbar={surface!=='workspace'&&<LandingToolbar mode={mode} onMode={setMode} presentation={presentation} actions={<button type="button" className="a-home-create a-soft" aria-label={surface==='workspaces'?'New workspace':'New chat'} onClick={event=>surface==='workspaces'?nav.create():nav.newChat(undefined,event)}><Plus/><span>{surface==='workspaces'?'New workspace':'New chat'}</span></button>}/>}
 ><NavigationEditor model={model} active={active}/><NavigationEditor model={workspaceModel} active={active}/>
 {active&&<>
  {surface==='workspaces'?<WorkspaceExplorer state={workspaceModel.state} act={workspaceModel.act} filterAct={act} globalView={state.view} ready={hasNavigationResource(workspaceModel.state,'workspaceExplorer')} status={<NavigationResourceStatus state={workspaceModel.state} resource="workspaceExplorer" label="workspaces" refresh={workspaceModel.refreshResources}/>} onEdit={workspaceModel.setDraft} heading={false} layout={mode} identity={identity} onSelect={row=>nav.browse('workspace',row.workspaceId,{orient:true})}/>:<>
   {surface==='workspace'&&<>
    {workspace&&<div className="a-work-tabs" role="tablist" aria-label="Workspace sections" onKeyDown={moveWorkspaceTab}>{workspaceTabs.map(key=><button key={key} id={`${tabPrefix}-tab-${key}`} type="button" role="tab" data-workspace-tab={key} aria-selected={tab===key} aria-controls={`${tabPrefix}-panel`} tabIndex={tab===key?0:-1} data-action="view.update" onClick={event=>setTab(key,event)}>{key==='details'?'Settings':key[0].toUpperCase()+key.slice(1)}</button>)}</div>}
    {tab==='details'&&<section id={`${tabPrefix}-panel`} role="tabpanel" aria-labelledby={`${tabPrefix}-tab-details`} tabIndex={0} aria-label={workspace?'Workspace settings':undefined}>
     {workspace&&<div className="a-work-details">
      <CopyDetail label="Folder" value={workspace.path}/>
      <p>Chats are discovered from native Amplifier history for this folder. Files stay in place and are visible from your terminal.</p>
      <button className="a-soft" onClick={()=>workspaceModel.setDraft({mode:'rename',id:workspace.id,name:workspace.name})}>Rename workspace</button>
      <WorkspaceCleanup key={'cleanup:'+workspace.id} id={workspace.id} act={act}/>
      <WorkspaceConfiguration key={'configuration:'+workspace.id} workspace={workspace} state={state} act={act}/>
     </div>}
     <WorkspaceResourcesSlot connect={resourceSlot} workspace={!workspacePending&&workspace?.available!==false?workspace:undefined} unavailableId={!workspacePending&&(!workspace||workspace.available===false)?state.view.workWorkspaceId:undefined}/>
     {workspace&&<WorkspaceBundleDefault key={'bundle:'+workspace.id} workspace={workspace} state={state} act={act}/>}
     {workspace&&!workspacePending&&<WorkspaceWork key={'work:'+workspace.id} workspace={workspace} session={state.sessions?.find(row=>row.id===state.selectedSessionId)} dispatch={dispatch} onOpenChat={id=>dispatch('session.select',{id})}/>}
     {workspace&&<WorkspaceReadiness state={state} act={act} workspaceId={workspace.id}/>}
    </section>}
    {workspace&&tab==='files'&&<div id={`${tabPrefix}-panel`} role="tabpanel" aria-labelledby={`${tabPrefix}-tab-files`} tabIndex={0}><WorkspaceFiles key={workspace.id} workspace={workspace} state={state} act={act}/></div>}
    {workspace&&tab==='work'&&!workspacePending&&<div id={`${tabPrefix}-panel`} role="tabpanel" aria-labelledby={`${tabPrefix}-tab-work`} tabIndex={0}><SharedWorkBrowser workspace={workspace} clientId={state.client?.id} hostInstanceId={state.client?.hostInstanceId} dispatch={dispatch} onOpenChat={id=>dispatch('session.select',{id})}/></div>}
   </>}

   {page&&<NavigationResourceStatus state={model.state} resource="sidebarSearch" label="chat search" refresh={model.refreshResources}/>}
   {surface==='workspace'&&workspacePending?<p role="status">Loading workspace…</p>:surface==='workspace'&&!workspace?<p>This workspace is no longer available. Choose another workspace from the sidebar.</p>:surface==='chats'?<div aria-busy={searchUpdate?.owner===host&&searchUpdate.pending||undefined}>
    {searchUpdate?.owner===host&&searchUpdate.pending&&<p role="status">Clearing search filters…</p>}
    {searchUpdate?.owner===host&&searchUpdate.error&&<p role="alert">{searchUpdate.error}</p>}
    <ChatSearch page={page} model={model} view={view} viewAct={viewAct} now={now} layout={mode} identity={identity} dispatch={dispatch} activeWorkspace={activeSearchWorkspace} onRevealError={onError}/>
   </div>:tab==='chats'&&<div id={`${tabPrefix}-panel`} role="tabpanel" aria-labelledby={`${tabPrefix}-tab-chats`} tabIndex={0}><AdaptiveWorkChats model={model} state={state} act={act} presentation={presentation} workspaceId={state.view.workWorkspaceId} workspaceView={workspaceView} onWorkspaceView={setWorkspaceView}/></div>}
  </>}
 </>}</WorkLandingFrame>;
}
export function WorkSurface({shell,state,act,dispatch,navigationRef,onError}){
 const chats=shell.composition.instances.find(row=>row.package==='builtin.chats'),workspaces=shell.composition.instances.find(row=>row.package==='builtin.workspaces');
 if(!chats)return <div className="a-work-browser"><p>Your custom navigation is available in the sidebar. This browser uses the standard Chats component.</p><a href="?shell=recovery">Open with standard navigation</a></div>;
 return <WorkspaceSettingsBoundary state={state} act={act} dispatch={dispatch} navigationRef={navigationRef}>{visible=><WorkspaceResourcesOwner key={visible.client?.id||'local'} state={visible} act={act}>{resourceSlot=><div className="a-work-browser-host" hidden={workSurface(visible)==='chat'}>{workSurface(visible)==='home'?<AdaptiveWorkHome host={shell.hostFor(chats)} state={visible} act={act} presentation={shell.composition.presentation}/>:<WorkBrowser key={workSurface(visible)+':'+(visible.view.workWorkspaceId||'')} presentation={shell.composition.presentation} host={shell.hostFor(chats)} workspaceHost={workspaces?shell.hostFor(workspaces):undefined} state={visible} act={act} dispatch={dispatch} resourceSlot={resourceSlot} onError={onError}/>}</div>}</WorkspaceResourcesOwner>}</WorkspaceSettingsBoundary>;
}

function PushToTalkButton({voice,act}){
 const held=useRef(null);
 const send=action=>act('call.ptt',{action});
 const cancel=()=>{held.current=null;send('cancel')};
 useEffect(()=>()=>{if(held.current!==null)send('cancel')},[]);
 return <button type="button" className="a-soft" data-action="call.ptt"
  aria-pressed={Boolean(voice.pttTalking)} title="Hold to talk, or hold Space while focused. Escape cancels."
  disabled={voice.status!=='connected'||voice.controlStatus!=='ready'} style={{touchAction:'none',userSelect:'none'}}
  onPointerDown={event=>{
   if(event.button!==0||held.current!==null)return;
   event.preventDefault();event.currentTarget.focus();
   try{event.currentTarget.setPointerCapture(event.pointerId)}catch{return}
   held.current=event.pointerId;send('begin');
  }}
  onPointerUp={event=>{if(held.current!==event.pointerId)return;held.current=null;send('commit')}}
  onPointerCancel={event=>{if(held.current===event.pointerId)cancel()}}
  onLostPointerCapture={event=>{if(held.current===event.pointerId)cancel()}}
  onKeyDown={event=>{
   if(event.key==='Escape'){if(held.current===null)return;event.preventDefault();event.stopPropagation();cancel()}
   else if(event.key===' '){event.preventDefault();if(!event.repeat&&held.current===null){held.current='keyboard';send('begin')}}
  }}
  onKeyUp={event=>{if(event.key===' '){event.preventDefault();if(held.current==='keyboard'){held.current=null;send('commit')}}}}
  onBlur={()=>{if(held.current!==null)cancel()}}
 ><Mic/>{voice.pttTalking?'Listening…':'Hold to talk'}</button>;
}

// Live controls stay outside the conversation, which is hidden during browsing.
export function LiveChatActivity({voice={},callSession,callActive,act,children}){
 const callWorking=sessionStatus(callSession).busy||(callSession?.workers||[]).some(worker=>['queued','starting','working','running','stopping'].includes(worker.status));
 const callUnavailable=callSession?.workspaceAvailable===false||!!callSession?.historyReadOnlyReason||ownershipState(callSession).blocked;
 const silentReplies=voice.replyMode==='silent';
 return <div className="a-work-live-controls">
  {callActive&&<div className="a-call-strip" data-part="voice"><AudioLines/><span>{voice.model||'Voice'}{voice.voice?' · '+voice.voice:''} · {voice.status}</span>
   {voice.micMode==='push_to_talk'?<PushToTalkButton voice={voice} act={act}/>:<button className="a-icon" aria-label={voice.muted?'Unmute microphone':'Mute microphone'} title={voice.muted?'Unmute microphone':'Mute microphone; replies and work continue'} data-action="call.mute" disabled={voice.status==='ending'} onClick={()=>act('call.mute',{muted:!voice.muted})}>{voice.muted?<MicOff/>:<Mic/>}</button>}
   <button type="button" className="a-icon" aria-label={silentReplies?'Turn on spoken replies':'Switch to silent replies'} title={silentReplies?'Silent replies on · click to hear spoken replies':'Spoken replies on · click to silence audio replies'} aria-pressed={silentReplies} data-action="call.replyMode" disabled={voice.status==='ending'} onClick={()=>act('call.replyMode',{replyMode:silentReplies?'spoken':'silent'})}>{silentReplies?<VolumeX/>:<Volume2/>}</button>
   <button className="a-soft" title="End audio; work continues" data-action="call.end" disabled={voice.status==='ending'} onClick={()=>act('call.end')}>End call</button>
   {callWorking&&callSession&&<button type="button" className="a-soft" data-action="conversation.stop" title={'Stop work in '+(callSession.title||'this call’s conversation')+'; keep the call connected'} disabled={callSession.status==='stopping'||callUnavailable} onClick={()=>act('conversation.stop',{sessionId:callSession.id})}>{callSession.status==='stopping'?'Stopping work…':'Stop work'}</button>}
   {voice.controlStatus==='reconnecting'&&<small role="status">Reconnecting to Amplifier. {voice.micMode==='push_to_talk'?'End call remains available.':'Mute and End call remain available.'}</small>}
   {voice.mediaStatus==='reconnecting'&&<small role="status">Voice audio is reconnecting.</small>}
   {voice.muted&&voice.micMode!=='push_to_talk'&&<small role="status">Microphone muted. Replies and work continue.</small>}
   {silentReplies&&<small role="status">Silent replies. Audio is muted; replies appear on screen.</small>}
   {voice.pttNotice&&<small role="status">{voice.pttNotice}</small>}
   <button className="a-link" data-action="call.keepAwake" aria-pressed={voice.keepAwake!==false} onClick={()=>act('call.keepAwake',{enabled:voice.keepAwake===false})}>{voice.wakeLock==='active'?'Screen staying awake':'Keep screen awake'}</button>
   {voice.keepAwake!==false&&['unsupported','unavailable','released'].includes(voice.wakeLock)&&<small role="status">Screen may lock. Keep this page visible; battery-saving settings can prevent staying awake.</small>}
   {voice.audioSessionState==='interrupted'&&<small role="status">Call audio interrupted by your device. Waiting for audio to become available.</small>}
   {voice.microphoneEnded?<small role="status">Microphone stopped. End this call and start again.</small>:voice.microphoneInterrupted&&<small role="status">Microphone temporarily unavailable.</small>}
   {voice.playbackBlocked&&<small role="status">Voice playback paused. <button type="button" className="a-link" data-action="call.resumeAudio" onClick={()=>act('call.resumeAudio')}>Resume audio</button></small>}
   {voice.fallbackReason&&<small>{voice.fallbackReason}</small>}
  </div>}
  {children}
 </div>;
}
