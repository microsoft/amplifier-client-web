import {WorkspacePlans,WorkspacePlan} from '../workspace-plans';
import {revealNavigationTitles} from '../navigation-title';
import {useChatTitle} from '../use-chat-title';
import {WorkNavigationContext,workSurface} from '../work-navigation';
import {ArchiveButton,ArchiveContext,ArchiveRowFocus} from '../archive-feedback.jsx';
import React,{useEffect,useLayoutEffect,useRef,useState,useContext,useId,useSyncExternalStore} from 'react';
import {ShellContext} from './runtime';
import {MessageCircle,Search,Pencil,Trash2,X,Check,ChevronRight,Pin,RefreshCw,LoaderCircle,AlertCircle,ArrowLeft,ArrowUpRight,Folder,MoreHorizontal,Plus,Share2,Copy,Link2} from 'lucide-react';
import {chatPage,chatAgentOptions,visibleWorkspaces,movePin,recentLimit,recentPageMatches,DEFAULT_CHAT_AGE,chatAge,chatFiltersActive} from '../chat-navigation';
import {ChatAgeFilter,ChatFilterToggle,ChatFilterTray} from '../chat-filters';
export {ChatAgeFilter};
import {followLaterHistory} from '../history-scroll';
import {request} from '../api';
import {NavigationRow,NavigationStatus,ActivityTime,CopyDetail,WorkspaceDetails,useActivityClock,navigationDetailsContext} from '../navigation-details';
import {activityFor,relativeActivity,compactParent,sessionIdentity} from '../navigation-presentation';
import {DependencyWaitingContent} from '../dependency-waiting';
import {ReorderList} from '../reorder-list';
import '../sidebar-navigation.css';
import {WorkspaceForm} from '../workspace-setup';
import {WorkspaceExplorer,WorkspaceRow} from '../workspace-explorer';
import {LibraryFilters} from '../conversation-library';
import {ChatDelete} from '../chat-delete';
import {readItems,unreadChatItems} from '../attention';
import {useNavigation} from '../../.build-inputs/packages/shell-sdk/index.js';
import {waitForSnapshot} from './wait-for-snapshot';
import {isExternalOnlyConversation} from '../external-participants';
import {hasNavigationResource,statusGroupBadgeCount} from './navigation-demand';
import {NavigationResourceStatus} from './navigation-resource-status';
import {usePinOrderSettlement,pinOrderPending,pinOrderScope} from './pin-order-settlement';
import {sidebarReadingSnapshot} from './resources';
import {ChatShortcutBadge} from '../chat-shortcuts';
import {workGroups} from '../work-status';
import {LandingCollection,WorkStatusFilters} from '../work-landing';
import {workspaceEditorFocus} from '../navigation-editor-focus';
import {
 CHAT_SEARCH_DEBOUNCE_MS,
 CHAT_SEARCH_INDEX_MAX_POLLS,
 CHAT_SEARCH_INDEX_POLL_MS,
 buildChatSearchRequest,
 chatSearchAgentCoverageNotice,
 chatSearchCoverageNotice,
 chatSearchDateTimeIso,
 chatSearchMatchLabel,
 chatSearchResultAction,
 chatSearchTimestamp,
 chatSearchWorkspaceLabel,
 collectAvailableAgents,
 highlightQueryParts,
 mergeChatSearchItems,
 normalizeChatSearchScope,
 recallStatusProblem,
 sessionAgentSummaryLine,
 sessionMatchesAgent,
 shouldUseSavedChatSearch,
 unwrapChatSearchReceipt,
 unwrapRecallReceipt,
} from '../chat-search';
import {SessionLink} from '../session-link.jsx';
import {buildSessionUri} from '../session-link.js';
import {writeClipboardText} from '../clipboard-copy';
const patch=(act,value)=>act('view.update',{patch:value});
// Sidebar and main browsing are two presentations of the same host draft.
// Keep its in-flight save and edit revision with that host, not with either view.
const editorOperations=new WeakMap();
function editorOperation(host){
 if(!editorOperations.has(host))editorOperations.set(host,{version:0,revision:0,saving:false,error:'',listeners:new Set()});
 return editorOperations.get(host);
}
function publishEditor(operation){operation.revision++;operation.listeners.forEach(listener=>listener())}
function useSidebarEditor(model,kind){
 const shell=useContext(ShellContext),navigation=useContext(WorkNavigationContext);
 if(!navigation||['chat','home'].includes(workSurface(model.state)))return true;
 if(!shell)return false;
 const chats=shell.composition.instances.find(row=>row.package==='builtin.chats');
 if(!chats)return true;
 const owner=kind==='chats'?chats:shell.composition.instances.find(row=>row.package==='builtin.workspaces')||chats;
 return owner.id!==model.host.instanceId;
}
export function ChatRename({chat,act,cancel,inputId="nav-workspace-name",ownerToken}){
 const [name,setName]=useState(chat.title||''),[saving,setSaving]=useState(false),[error,setError]=useState('');
 const submitting=useRef(false),dirty=useRef(false),form=useRef(null),alive=useRef(true),editOwner=useRef({id:chat.id,act,ownerToken}),retryFocus=useRef(null),focusWatch=useRef(null);
 if(editOwner.current.id!==chat.id||editOwner.current.act!==act||editOwner.current.ownerToken!==ownerToken)editOwner.current={id:chat.id,act,ownerToken};
 const owner=editOwner.current,renderedOwner=useRef(owner);
 useLayoutEffect(()=>{
  const previous=renderedOwner.current;if(previous===owner)return;
  renderedOwner.current=owner;submitting.current=false;setSaving(false);setError('');retryFocus.current=null;focusWatch.current?.dispose();
  if(previous.id!==owner.id){dirty.current=false;setName(chat.title||'')}
 },[owner]);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;focusWatch.current?.dispose();retryFocus.current=null}},[]);
 useLayoutEffect(()=>{
  if(saving||!retryFocus.current)return;
  const attempt=retryFocus.current;retryFocus.current=null;
  const document=form.current?.ownerDocument,focused=document?.activeElement;
  if(alive.current&&editOwner.current===attempt.owner&&attempt.eligible&&document?.visibilityState!=='hidden'
   &&(focused===document.body||form.current.contains(focused)))form.current.querySelector('input:not(:disabled)')?.focus({preventScroll:true});
 },[saving]);
 const watchSaveFocus=owner=>{
  const node=form.current,document=node?.ownerDocument,attempt={owner,eligible:!!node?.contains(document?.activeElement)};
  const focus=event=>{if(event.target!==document.body&&!node.contains(event.target))attempt.eligible=false};
  const pointer=event=>{if(!node.contains(event.target))attempt.eligible=false};
  const hidden=()=>{if(document.visibilityState==='hidden')attempt.eligible=false};
  attempt.dispose=()=>{document?.removeEventListener('focusin',focus,true);document?.removeEventListener('pointerdown',pointer,true);document?.removeEventListener('visibilitychange',hidden)};
  document?.addEventListener('focusin',focus,true);document?.addEventListener('pointerdown',pointer,true);document?.addEventListener('visibilitychange',hidden);
  focusWatch.current?.dispose();focusWatch.current=attempt;return attempt;
 };
 const naming=chat.naming?.status==='working';
 const busy=chat.configurationBusy;
 const automatic=chat.autoName??(chat.titleSource!=='manual'&&chat.nativeNameSource!=='manual');
 useEffect(()=>{if(!dirty.current)setName(chat.title||'')},[chat.title]);
 const submit=async e=>{
  e.preventDefault();
  const title=name.trim();
  if(!title||submitting.current)return;
  submitting.current=true;setSaving(true);setError('');
  const owner=editOwner.current,focus=watchSaveFocus(owner),current=()=>alive.current&&editOwner.current===owner;
  try{
   const result=await act('session.rename',{id:chat.id,title});
   if(!current())return;
   if(result&&result.accepted!==false)await cancel({returnFocus:()=>focus.eligible,focusForm:form.current});
   else{setError(result?.error||'Could not rename. Your text is kept; try again.');retryFocus.current=focus}
  }catch(error){if(current()){setError(error.message||'Could not rename. Please try again.');retryFocus.current=focus}}
  finally{focus.dispose();if(current()){submitting.current=false;setSaving(false)}}
 };
 async function generate(){
  if(submitting.current||naming||busy||name!==(chat.title||''))return;
  submitting.current=true;setSaving(true);setError('');
  const owner=editOwner.current,current=()=>alive.current&&editOwner.current===owner;
  try{
   const result=await act('session.naming',{id:chat.id,regenerate:true});
   if(!result||result.accepted===false)throw Error(result?.error||'Could not generate a name. Your current name is kept.');
  }catch(error){if(current())setError(error.message)}finally{if(current()){submitting.current=false;setSaving(false)}}
 }
 return <form ref={form} aria-busy={saving||naming} className="a-nav-chat a-nav-chat-rename" data-session-id={chat.id} onSubmit={submit}>
  <input id={inputId} maxLength={200} aria-label={`New name for ${chat.title||'conversation'}`} value={name} disabled={saving} required autoFocus onChange={e=>{dirty.current=e.target.value!==(chat.title||'');setName(e.target.value);setError('')}}/>
  <button type="submit" className="a-icon a-nav-chat-edit" aria-label="Save conversation name" disabled={saving||!name.trim()} data-action="session.rename"><Check/></button>
  <button type="button" className="a-icon a-nav-chat-edit" aria-label="Cancel conversation rename" disabled={saving} data-action="view.update" onClick={()=>cancel()}><X/></button>
  <button type="button" className="a-link" data-action="session.naming" disabled={saving||naming||busy||name!==(chat.title||'')} onClick={generate}><RefreshCw/>{naming?'Naming…':'Auto name now'}</button>
  <small className="a-nav-name-help">Generate one name. Future automatic naming stays {automatic?'on':'off'}.{busy?' Finish changing the conversation configuration first.':name!==(chat.title||'')?' Save or cancel your edit first.':''}</small>
  {naming&&<small role="status">Generating chat name…</small>}
  {(error||chat.naming?.error)&&<small role="alert" className="a-danger">{error||chat.naming.error}</small>}
 </form>;
}
export function useNavigationController(host,kind){
 const state=useNavigation(React,host),act=host.dispatch,prefix=host.instanceId==='workspaces'?'nav-workspace':'nav-'+host.instanceId;
 const workNav=useContext(WorkNavigationContext);
 const view=state.view||{},savedDraft=view.workspaceDraft||{},draft=(kind==='chats'?savedDraft.mode?.startsWith('chat-'):!savedDraft.mode?.startsWith('chat-'))?savedDraft:{};
 const form=useRef(null),operation=editorOperation(host);
 useSyncExternalStore(listener=>{operation.listeners.add(listener);return()=>operation.listeners.delete(listener)},()=>operation.revision,()=>operation.revision);
 const {saving,error:formError}=operation;
 const history=state.sharedHistory||{},refreshing=!!(history.loading||history.refreshing);
 const workspaces=visibleWorkspaces(state),workspace=workspaces.find(w=>w.id===state.selectedWorkspaceId);
 const workspaceCount=state.library?.bounded?state.library.workspaceCount:workspaces.length;
 const allChats=view.navChatScope==='all';
 const setDraft=value=>{operation.version++;operation.error='';publishEditor(operation);return patch(act,{workspaceDraft:value})};
 const finishDraft=async confirmed=>{
  const version=operation.version+1,result=await setDraft({});
  if(result?.accepted!==true)throw Error(result?.error||'Could not close the editor. Your text is kept.');
  if(operation.version===version&&!host.getSnapshot().view?.workspaceDraft?.mode)confirmed?.();
 };
 const updateDraft=value=>setDraft({...draft,...value});
 const choose=id=>act('session.select',{id});

 const submit=async(e,close)=>{
  e.preventDefault();if(operation.saving)return;
  const version=operation.version,basis=JSON.stringify(draft);
  const current=()=>operation.version===version&&JSON.stringify(host.getSnapshot().view?.workspaceDraft||{})===basis;
  operation.saving=true;operation.error='';publishEditor(operation);
  try{
   let result;
   if(draft.mode==='add')result=await act('workspace.create',{path:draft.path||'',...(draft.name?.trim()?{name:draft.name.trim()}:{})});
   else if(draft.mode==='rename')result=await act('workspace.rename',{id:draft.id,name:draft.name||''});
   else if(draft.mode==='chat-rename')result=await act('session.rename',{id:draft.id,title:draft.name||''});
   else if(draft.mode==='remove')result=await act('workspace.remove',{id:draft.id});
   if(result&&result.accepted!==false){if(current())await(close?close():finishDraft());}
   else if(current())operation.error=result?.error||'Could not save. Check the folder or name and try again.';
  }catch(error){if(current())operation.error=error.message||'Could not save. Please try again.'}
  finally{operation.saving=false;publishEditor(operation)}
 };
 return {host,state,act,refreshResources:host.refreshResources,prefix,view,draft,form,saving,formError,history,refreshing,workspace,workspaceCount,allChats,setDraft,finishDraft,updateDraft,choose,submit,deleteChat:workNav?.deleteChat};
}
function lookupManagedChat(state,id){
 if(!id||!state)return false;
 const pools=[state.sessions,state.recentNavigation?.items,state.pinnedNavigation?.items,state.sidebarNavigation?.recent?.items,state.sidebarNavigation?.pinned?.items,state.sidebarNavigation?.search?.items,state.recentShortcuts];
 for(const list of pools){
  const found=Array.isArray(list)&&list.find(row=>row?.id===id);
  if(found)return found.location?.kind==='managed';
 }
 return false;
}
function FallbackDeleteModal({draft,state,act,onClose}){
 const [busy,setBusy]=useState(false),busyRef=useRef(false),outsidePointer=useRef(false),dialogRef=useRef(null);
 busyRef.current=busy;
 useEffect(()=>{
  dialogRef.current?.querySelector('button:not(:disabled)')?.focus();
  if(typeof window==='undefined')return;
  const onKey=e=>{if(e.key==='Escape'&&!busyRef.current){e.preventDefault();onClose()}};
  window.addEventListener('keydown',onKey);
  return()=>window.removeEventListener('keydown',onKey);
 },[onClose]);
 const managed=lookupManagedChat(state,draft.id);
 return <div className="a-overlay" data-part="overlay" onPointerDown={e=>{outsidePointer.current=e.target===e.currentTarget}} onClick={e=>{if(!busy&&outsidePointer.current&&e.target===e.currentTarget)onClose()}}><section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="nav-delete-chat-title" className="a-dialog" data-part="dialog"><div className="a-dialog-head"><h2 id="nav-delete-chat-title">Delete chat?</h2><button className="a-icon" type="button" data-action="view.update" aria-label="Close panel" disabled={busy} onClick={()=>{if(!busy)onClose()}}><X/></button></div><ChatDelete key={draft.id} id={draft.id} title={draft.name} managed={managed} act={act} cancel={onClose} onBusyChange={setBusy}/></section></div>;
}
export function NavigationEditor({model,deleteOwner=true,active=true}){
 const editorId=useId(),focusReturn=useRef(null),closingRef=useRef(null);
 const [closing,setClosing]=useState(null);
 const {state,act,form,saving,formError,setDraft,finishDraft,updateDraft,submit}=model;
 const focusContext=navigationDetailsContext(state);
 const holdsClose=active&&closing&&!closing.stale&&closing.host===model.host&&closing.context===focusContext
  &&(!model.draft.mode||JSON.stringify(model.draft)===closing.basis);
 const draft=holdsClose?closing.draft:model.draft,busy=saving||!!(holdsClose&&closing.pending);
 useLayoutEffect(()=>{
  if(closingRef.current&&!holdsClose){
   closingRef.current.stale=true;closingRef.current=null;setClosing(null);
  }
  const previous=focusReturn.current;
  if(!active||!['rename','remove'].includes(draft.mode)){
   focusReturn.current=null;
   if(active&&!draft.mode&&previous&&previous.host===model.host&&previous.context===focusContext)previous.intent?.restore();
   previous?.intent?.dispose();return;
  }
  if(previous&&previous.host===model.host&&previous.mode===draft.mode&&previous.id===draft.id&&previous.context===focusContext)return;
  const followsPending=!!previous?.pendingFocus;
  const inheritsFocus=followsPending?!!previous.intent?.eligible():!saving;
  previous?.intent?.dispose();
  const intent=workspaceEditorFocus(form.current,draft.id);
  focusReturn.current={host:model.host,mode:draft.mode,id:draft.id,context:focusContext,pendingFocus:followsPending||saving,needsFocus:inheritsFocus&&(!previous||previous.id!==draft.id||previous.mode!==draft.mode||previous.host!==model.host),intent};
  if(followsPending||saving)intent?.watch(inheritsFocus);
 },[active,draft.mode,draft.id,model.host,focusContext,holdsClose]);
 useEffect(()=>{
  const visit=focusReturn.current;
  if(!active||!visit?.needsFocus)return;
  if(busy){
   const node=form.current,document=node?.ownerDocument;
   if(!document)return;
   const withdraw=event=>{if(!node.contains(event.target))visit.needsFocus=false};
   const hidden=()=>{if(document.visibilityState==='hidden')visit.needsFocus=false};
   document.addEventListener('focusin',withdraw,true);document.addEventListener('pointerdown',withdraw,true);document.addEventListener('visibilitychange',hidden);
   return()=>{document.removeEventListener('focusin',withdraw,true);document.removeEventListener('pointerdown',withdraw,true);document.removeEventListener('visibilitychange',hidden)};
  }
  visit.pendingFocus=false;
  if(!visit.intent?.eligible()&&visit.intent){visit.needsFocus=false;return}
  visit.needsFocus=false;
  form.current?.scrollIntoView?.({block:'nearest'});
  (form.current?.querySelector?.('input:not(:disabled)')||form.current?.querySelector?.('button[aria-label="Cancel navigation edit"]'))?.focus();
 },[active,draft.mode,draft.id,model.host,busy]);
 useLayoutEffect(()=>()=>{focusReturn.current?.intent?.dispose();focusReturn.current=null},[]);
 const close=async()=>{
  if(closingRef.current?.pending)return;
  const visit=focusReturn.current,attempt={host:model.host,context:focusContext,draft,basis:JSON.stringify(draft),pending:true,stale:false};
  closingRef.current=attempt;setClosing(attempt);
  try{
   await finishDraft(()=>{
    if(!attempt.stale&&closingRef.current===attempt&&focusReturn.current===visit)visit?.intent?.arm();
   });
   if(closingRef.current===attempt){closingRef.current=null;setClosing(null)}
  }catch(error){
   if(!attempt.stale&&closingRef.current===attempt){
    const failed={...attempt,pending:false,error:error.message};
    if(visit)visit.needsFocus=!!visit.intent?.eligible();
    closingRef.current=failed;setClosing(failed);
   }else if(closingRef.current===attempt){closingRef.current=null;setClosing(null)}
  }
 };
 const cancel=()=>{if(busy)return;const visit=focusReturn.current;if(visit)visit.pendingFocus=true;visit?.intent?.watch();return close()};
 const save=event=>{
  if(busy){event.preventDefault();return}
  const visit=focusReturn.current;if(visit)visit.pendingFocus=true;visit?.intent?.watch();
  return submit(event,close);
 };
 if(!active)return null;
 if(draft.mode==='chat-delete'&&!deleteOwner)return null;
 if(draft.mode==='add')return <WorkspaceForm state={state} act={act} onDone={()=>setDraft({})} onCancel={()=>setDraft({})}/>;
 return <>{draft.mode==='chat-delete'&&<FallbackDeleteModal draft={draft} state={state} act={act} onClose={()=>setDraft({})}/>}    {draft.mode&&draft.mode!=='chat-rename'&&draft.mode!=='chat-delete'&&<form ref={form} className="a-nav-form" aria-busy={busy} onSubmit={save}>
     <div className="a-nav-form-title"><strong>{draft.mode==='rename'?'Rename workspace':'Remove workspace?'}</strong><button className="a-icon" type="button" aria-label="Cancel navigation edit" disabled={busy} data-action="view.update" onClick={cancel}><X/></button></div>
     {draft.mode==='rename'?<><label htmlFor={editorId+'-name'}>Name</label><input id={editorId+'-name'} maxLength={200} value={draft.name||''} disabled={busy||!!holdsClose} required data-action="view.update" onChange={e=>updateDraft({name:e.target.value})}/></>:<p>Remove {draft.name} from this list? Its files and chats will stay on disk.</p>}
     <button type="submit" disabled={busy||!!holdsClose} className={draft.mode==='remove'?'a-soft a-danger':'a-primary'} data-action={draft.mode==='rename'?'workspace.rename':draft.mode==='remove'?'workspace.remove':'session.rename'}>{busy?'Saving…':draft.mode==='remove'?'Remove workspace':'Save name'}</button>
     {holdsClose&&closing.error&&<p role="alert">The editor could not close: {closing.error} No workspace action was repeated. Cancel to try closing it again.</p>}
     {formError&&<p role="alert" className="a-danger">{formError}</p>}
    </form>}
</>;
}
export function WorkspaceManager({host,paired=false}){
 const model=useNavigationController(host,'workspaces');
 const {state,act,allChats,workspace,workspaceCount,setDraft}=model;
 const editorActive=useSidebarEditor(model,'workspaces');
 if(paired)return <NavigationEditor model={model} active={editorActive}/>;
 return <><NavigationEditor model={model} active={editorActive}/>    {!allChats&&<WorkspaceExplorer state={state} act={act}/>}
    {!allChats&&workspace&&<div className="a-nav-workspace-path"><span className="a-workspace-full-path" title={workspace.path||'Workspace folder unavailable'}>{workspace.path||'Workspace folder unavailable'}</span><button type="button" className="a-icon" aria-label="Rename workspace" data-action="view.update" onClick={()=>setDraft({mode:'rename',id:workspace.id,name:workspace.name})}><Pencil/></button><button type="button" className="a-icon" aria-label="Remove workspace" disabled={workspaceCount<2} data-action="view.update" onClick={()=>setDraft({mode:'remove',id:workspace.id,name:workspace.name})}><Trash2/></button></div>}
</>;
}
function PairedWorkspaceBrowser({host,onOpen}){
 const model=useNavigationController(host,'workspaces');
 return <WorkspaceExplorer state={model.state} act={model.act} onOpen={onOpen} onEdit={model.setDraft} heading={false} previewLimit={8}/>;
}
export function ChatDetails({chat,model,now,close}){
 const {state,act,draft,setDraft,choose,prefix,deleteChat}=model,activity=activityFor(chat,state);
 const renameInvoker=useRef(null),renameCloseFocus=useRef(null),[renameReturn,setRenameReturn]=useState(null),[renameCloseError,setRenameCloseError]=useState('');
 const renameDraft=useRef(draft);renameDraft.current=draft;
 const renameVisit=useRef({draft,version:0});
 if(renameVisit.current.draft!==draft){if(draft.mode)renameVisit.current.version++;renameVisit.current.draft=draft}
 const renameVersion=renameVisit.current.version;
 useLayoutEffect(()=>{
  if(!renameReturn)return;
  if(renameReturn.context!==pinContext||renameReturn.owner!==pinVisit.current
   ||renameReturn.version!==renameVisit.current.version||!pinAlive.current){
   renameReturn.eligible=false;renameReturn.dispose();if(renameCloseFocus.current===renameReturn)renameCloseFocus.current=null;
   setRenameReturn(null);return;
  }
  // An accepted clear receipt can precede React committing its empty draft.
  // Retain the one-shot intent and watcher until that matching render arrives.
  if(draft.mode)return;
  renameReturn.dispose();if(renameCloseFocus.current===renameReturn)renameCloseFocus.current=null;
  setRenameReturn(null);
  const document=renameInvoker.current?.ownerDocument||globalThis.document;if(!document)return;
  if(renameReturn.eligible&&document.visibilityState!=='hidden'
   &&(document.activeElement===document.body||document.activeElement===renameReturn.focus))renameInvoker.current?.focus({preventScroll:true});
 },[draft.mode,renameReturn]);
 const cancelRename=async intent=>{
  const context=pinContext,focus=globalThis.document?.activeElement,version=renameVersion,owner=renameOwner,
   focusForm=intent?.focusForm||focus?.closest?.('.a-nav-chat-rename');
  if(!pinAlive.current||pinVisit.current!==owner||pinOwner.current!==context||renameVisit.current.version!==version
   ||renameDraft.current.mode!=='chat-rename'||renameDraft.current.id!==chat.id||renameCloseFocus.current)return;
  const document=focusForm?.ownerDocument||renameInvoker.current?.ownerDocument||globalThis.document;
  const attempt={context,focus,version,owner,eligible:document?.visibilityState!=='hidden'
   &&(typeof intent?.returnFocus==='function'?intent.returnFocus():!!focusForm?.contains(focus))};
  // This parent survives optimistic setDraft({}) unmounting ChatRename.
  // A one-shot close intent must keep watching until its own receipt settles.
  const focused=event=>{if(event.target!==document?.body&&!focusForm?.contains(event.target))attempt.eligible=false};
  const pointed=event=>{if(!focusForm?.contains(event.target))attempt.eligible=false};
  const hidden=()=>{if(document?.visibilityState==='hidden')attempt.eligible=false};
  attempt.dispose=()=>{
   document?.removeEventListener?.('focusin',focused,true);document?.removeEventListener?.('pointerdown',pointed,true);document?.removeEventListener?.('visibilitychange',hidden);
  };
  document?.addEventListener?.('focusin',focused,true);document?.addEventListener?.('pointerdown',pointed,true);document?.addEventListener?.('visibilitychange',hidden);
  renameCloseFocus.current=attempt;
  setRenameCloseError('');
  try{
   const result=await setDraft({});
   const receipt=result?.result?.accepted!==undefined?result.result:result;
   if(receipt?.accepted!==true)throw Error(receipt?.error||'Could not close the rename editor. Check the current edit before trying again.');
   if(pinAlive.current&&pinVisit.current===owner&&renameVisit.current.version===version
    &&renameCloseFocus.current===attempt){attempt.accepted=true;setRenameReturn(attempt)}
  }catch(error){if(pinAlive.current&&pinVisit.current===owner&&renameVisit.current.version===version)setRenameCloseError(error.message||'Could not close the rename editor.')}
  finally{if(!attempt.accepted){attempt.dispose();if(renameCloseFocus.current===attempt)renameCloseFocus.current=null}}
 };
 const title=chat.title||'Untitled conversation',managed=chat.location?.kind==='managed';
 const [pinError,setPinError]=useState(''),[reviewError,setReviewError]=useState(''),[reviewing,setReviewing]=useState(false);
 const [pinning,setPinning]=useState(false),pinFlight=useRef(false),pinOwner=useRef(null),pinAlive=useRef(true);
 const pinContext=chat.id+'|'+navigationDetailsContext(state);pinOwner.current=pinContext;
 const pinHost=model.host,pinGeneration=state.generation,
  pinSourceHost=state.navigationResourceScope?.[0],pinSourceBootstrap=state.navigationResourceScope?.[1];
 const pinVisit=useRef({context:pinContext,host:pinHost,generation:pinGeneration,sourceHost:pinSourceHost,sourceBootstrap:pinSourceBootstrap});
 const previousPinVisit=pinVisit.current;
 if(previousPinVisit.context!==pinContext||previousPinVisit.host!==pinHost||previousPinVisit.generation!==pinGeneration
  ||previousPinVisit.sourceHost!==pinSourceHost||previousPinVisit.sourceBootstrap!==pinSourceBootstrap)
  pinVisit.current={context:pinContext,host:pinHost,generation:pinGeneration,sourceHost:pinSourceHost,sourceBootstrap:pinSourceBootstrap};
 const renameOwner=pinVisit.current;
 useLayoutEffect(()=>{
  const attempt=renameCloseFocus.current;
  if(attempt&&(attempt.owner!==renameOwner||attempt.version!==renameVersion)){
   attempt.eligible=false;attempt.dispose();renameCloseFocus.current=null;
  }
 },[renameOwner,renameVersion]);
 useLayoutEffect(()=>()=>{const attempt=renameCloseFocus.current;if(attempt){attempt.eligible=false;attempt.dispose();renameCloseFocus.current=null}},[]);
 useEffect(()=>{pinAlive.current=true;return()=>{pinAlive.current=false}},[]);
 useEffect(()=>setPinError(''),[pinContext]);
 const togglePin=async()=>{
  if(pinFlight.current)return;pinFlight.current=true;setPinning(true);setPinError('');
  const owner=pinVisit.current,target={id:chat.id,pinned:!chat.pinned};
  try{
   const response=await act('session.pin',target);
   const receipt=response?.result?.accepted!==undefined?response.result:response;
   if(receipt?.accepted!==true)throw Error(receipt?.error||'The pin change could not be confirmed. Review this chat’s current pin state.');
   if(pinAlive.current&&pinVisit.current===owner)close(true);
  }catch(error){if(pinAlive.current&&pinVisit.current===owner)setPinError(error.message||'The pin change could not be confirmed.')}
  finally{pinFlight.current=false;if(pinAlive.current)setPinning(false)}
 };
 const [readError,setReadError]=useState(''),[reading,setReading]=useState(false),readFlight=useRef(false);
 const unread=unreadChatItems(state,chat.id);
 const markedUnread=unread.length>0||activity.kind==='unread';
 const readKnown=!state.library?.bounded||Object.hasOwn(state.attention?.sessions||{},chat.id);
 const readUnavailable=!readKnown||(markedUnread&&!unread.length);
 const changeRead=async()=>{
  if(readFlight.current||readUnavailable)return;readFlight.current=true;setReading(true);setReadError('');
  const owner=pinVisit.current;
  try{
   const response=unread.length?await readItems(act,unread):await act('session.markUnread',{id:chat.id});
   const receipt=response?.result?.accepted!==undefined?response.result:response;
   if(receipt?.accepted!==true)throw Error(receipt?.error||'Could not confirm the read state change. Check the current state before trying again.');
   if(pinAlive.current&&pinVisit.current===owner)close();
  }
  catch(error){if(pinAlive.current&&pinVisit.current===owner)setReadError(error.message||'Could not change read state. Please try again.')}
  finally{readFlight.current=false;if(pinAlive.current)setReading(false)}
 };
 const errorItem=state.attention?.items?.find(item=>item.id==='session:'+chat.id&&item.sessionId===chat.id&&!item.read);
 const reviewKey=JSON.stringify([pinContext,errorItem?.id,errorItem?.fingerprint]),reviewOwner=useRef({key:reviewKey}),reviewFlight=useRef(null);
 if(reviewOwner.current.key!==reviewKey)reviewOwner.current={key:reviewKey};
 useEffect(()=>{setReviewError('');setReviewing(false)},[reviewKey]);
 const review=async()=>{
  if(reviewFlight.current?.owner===reviewOwner.current||!errorItem)return;
  const requested={owner:reviewOwner.current};reviewFlight.current=requested;setReviewing(true);setReviewError('');
  try{
   const response=await readItems(act,[errorItem]),receipt=response?.result?.accepted!==undefined?response.result:response;
   if(receipt?.accepted!==true)throw Error(receipt?.error||'Could not confirm the error review. Check the current error before trying again.');
  }catch(error){if(pinAlive.current&&reviewOwner.current===requested.owner)setReviewError(error.message||'Could not mark this error reviewed.')}
  finally{if(reviewFlight.current===requested)reviewFlight.current=null;if(pinAlive.current&&reviewOwner.current===requested.owner)setReviewing(false)}
 };
 const [copyNotice,setCopyNotice]=useState('');
 const copyAction=async(text,label)=>{
  setCopyNotice('');
  try{await writeClipboardText(text);setCopyNotice(`${label} copied.`)}
  catch{setCopyNotice(`Could not copy ${label.toLowerCase()}.`)}
 };
 const agentLine=sessionAgentSummaryLine(chat);
 const sessionUri=buildSessionUri(chat,state);
 const rawSessionId=sessionIdentity(chat);
 const workingDir=chat.workingDirectory||'';
 const copyDirPath=workingDir||chat.workspace||'';
 const copyDirLabel=workingDir?'Working directory':'Workspace path';
 const copyDirButtonLabel=workingDir?'Copy working directory':'Copy workspace path';
 const shareOrSave=async()=>{
  close();
  if(state.selectedSessionId!==chat.id){
   const res=await choose(chat.id);
   if(res?.accepted===false)return;
  }
  await act('view.update',{patch:{panel:'chat-share'}});
 };
 return <><div className="a-navigation-detail-heading"><MessageCircle/>Chat details</div><h3>{title}</h3>
  {chat.titlePreviewSource==='first-message'&&<p className="a-caption">Preview from the first message. Rename this chat to give it a permanent name.</p>}
  <div className="a-navigation-detail-status">{activity.waiting?.targets?.length?<DependencyWaitingContent activity={activity} act={act}/>:<><NavigationStatus activity={activity}/><strong>{activity.label}</strong></>}</div>
  <dl><dt>{activity.step?.label||(activity.kind==='working'?'Last conversation update':'Last activity')}</dt><dd>{relativeActivity(activity.step?.at??chat.recentActivityAt,now).long}</dd>{agentLine&&<><dt>Agent</dt><dd>{agentLine}</dd></>}</dl>
  <SessionLink session={chat} state={state} label="Session link"/>
  <dl><dt>Workspace</dt><dd>{managed?'No workspace':chat.workspaceName||chat.workspace?.split(/[\\/]/).filter(Boolean).at(-1)}</dd></dl>
  <CopyDetail label={managed?"Chat files":"Full workspace path"} value={chat.workspace||'Unavailable'}/>
  {managed&&<p className="a-caption">Files stored in this chat’s managed folder.</p>}
  {draft.mode==='chat-rename'&&draft.id===chat.id?<ChatRename inputId={prefix+'-name'} chat={chat} act={act} ownerToken={renameOwner} cancel={cancelRename}/>:<div className="a-navigation-actions">
   <button type="button" className="a-link" data-action="session.select" onClick={()=>{close();choose(chat.id)}}><ArrowUpRight/>Open chat</button>
   {errorItem&&<button type="button" className="a-link" data-action="attention.read" disabled={reviewing} onClick={review}>{reviewing?'Marking reviewed…':'Mark error reviewed'}</button>}
   {reviewError&&<span role="alert">{reviewError}</span>}
   {!isExternalOnlyConversation(chat)&&<button type="button" onClick={shareOrSave}><Share2/>Share or save</button>}
   <details className="a-chat-copy-group">
    <summary><Copy aria-hidden="true"/>Copy</summary>
    <div className="a-chat-copy-items">
     <button type="button" onClick={()=>copyAction(sessionUri,'Session link')}><Link2 aria-hidden="true"/>Copy link</button>
     <button type="button" onClick={()=>copyAction(rawSessionId,'Session ID')}><Copy aria-hidden="true"/>Copy session ID</button>
     {copyDirPath&&<button type="button" onClick={()=>copyAction(copyDirPath,copyDirLabel)}><Folder aria-hidden="true"/>{copyDirButtonLabel}</button>}
    </div>
   </details>
   {copyNotice&&<span role="status" className="a-caption">{copyNotice}</span>}
   <button type="button" aria-label={`${chat.pinned?'Unpin':'Pin'} ${title}`} aria-pressed={!!chat.pinned} aria-busy={pinning||undefined} disabled={pinning} data-action="session.pin" onClick={togglePin}><Pin/>{chat.pinned?'Unpin':'Pin'}</button>
   {pinError&&<span role="alert">{pinError}</span>}
   <button ref={renameInvoker} type="button" aria-label={'Rename '+title} data-action="view.update" onClick={()=>setDraft({mode:'chat-rename',id:chat.id,name:title})}><Pencil/>Rename</button>
   <button type="button" disabled={reading||readUnavailable} data-action={markedUnread?'attention.read':'session.markUnread'} onClick={changeRead}>{reading?'Saving…':markedUnread?'Mark read':'Mark unread'}</button>
   {readError&&<span role="alert">{readError}</span>}
   <ArchiveButton aria-label={(chat.archived?'Restore ':'Archive ')+title} chat={chat} archived={chat.archived}/>
   {!chat.parentId&&<button type="button" className="a-danger" aria-label={'Delete '+title} data-action="view.update" onClick={()=>{close();if(deleteChat)deleteChat({id:chat.id,title,managed});else setDraft({mode:'chat-delete',id:chat.id,name:title})}}><Trash2/>Delete</button>}
  </div>}
  {renameCloseError&&<span role="alert">{renameCloseError}</span>}
 </>;
}
function SidebarHistoryError({error,act}){
 const [retrying,setRetrying]=useState(false),pending=useRef(false),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
 const retry=async()=>{
  if(pending.current)return;
  pending.current=true;setRetrying(true);
  try{await act('history.refresh')}catch{}
  finally{pending.current=false;if(alive.current)setRetrying(false)}
 };
 if(!error)return null;
 return <div className="a-sidebar-history-error" role="alert"><span>{error}</span><button type="button" className="a-link" data-action="history.refresh" disabled={retrying} aria-busy={retrying||undefined} onClick={retry}>{retrying?'Retrying\u2026':'Retry'}</button></div>;
}
function SidebarSection({id,title,count,model,actions,banner,children}){
 const contentId=React.useId(),collapsed=model.view.navSectionsCollapsed||[],closed=collapsed.includes(id);
 return <section className="a-sidebar-section" aria-label={title==='Pinned'?'Pinned items':title==='Recent'?'Recent chats':title} data-sidebar-section={id}>
  <div className="a-sidebar-section-heading"><button type="button" aria-expanded={!closed} aria-controls={contentId} data-action="view.update" onClick={()=>patch(model.act,{navSectionsCollapsed:closed?collapsed.filter(key=>key!==id):[...collapsed,id]})}><span>{title}</span><ChevronRight className={closed?'':'is-open'}/>{count!=null&&<small>{count}</small>}</button>{actions}</div>
  {banner}
  <div id={contentId} hidden={closed}>{children}</div>
 </section>;
}
export function ChatRow({chat,model,now,showLocation=true,handle,floating=false,landing=false,overview=false}){
 const rowRef=useRef(null);
 const preview=useChatTitle(chat);
 chat={...chat,title:preview.title,titlePreviewSource:preview.source};
 const {state,choose}=model,title=chat.title,activity=activityFor(chat,state);
 const selected=workSurface(state)==='chat'&&chat.id===state.selectedSessionId;
 const paths=!!state.settings?.workspaces?.showPaths&&showLocation;
 const hasWorkspace=showLocation&&!!chat.workspaceId&&chat.location?.kind!=='managed';
 const location=chat.location?.kind==='managed'?'No workspace':paths?chat.workspace:chat.workspaceName||chat.workspaceLabel||chat.workspace;
 const content=<>{handle}<button className="a-nav-chat-select" type="button" data-tooltip="off" onPointerEnter={revealNavigationTitles} onFocus={revealNavigationTitles} data-navigation-select data-action="session.select" aria-current={selected?'page':undefined} aria-label={title} onClick={()=>choose(chat.id)}><NavigationStatus activity={activity}/><span className="a-nav-chat-label"><span ref={preview.ref} data-scroll-title className="a-nav-chat-title"><span>{title}</span></span>{(!landing||showLocation)&&<small className="a-nav-chat-workspace" title={showLocation?chat.workspace:undefined}>{showLocation?location:activity.label}</small>}{landing&&chat.description&&<span className="a-landing-description">{chat.description}</span>}{landing&&<small className="a-landing-status">{activity.kind==='idle'?'Saved conversation':activity.label}</small>}</span><ActivityTime at={chat.recentActivityAt} now={now}/></button></>;
 const className='a-nav-chat '+(selected?'is-selected':'')+(landing?' a-landing-chat':'')+(overview?' a-overview-chat':'');
 // The drag preview uses the exact same contents without interactive flyouts.
 if(floating)return <div className={className} data-show-paths={paths} data-has-workspace={hasWorkspace}>{content}<MoreHorizontal className="a-navigation-more"/></div>;
 return <NavigationRow rowRef={rowRef} contextKey={navigationDetailsContext(state)} className={className} data-show-paths={paths} data-has-workspace={hasWorkspace} data-session-id={chat.id} label={title} details={({close})=><ChatDetails chat={chat} model={model} now={now} close={close}/>}>{content}<ChatShortcutBadge rowRef={rowRef}/></NavigationRow>;
}
function ChatPagination({page,onChange,label='conversations'}){
 if(page.pages<2)return null;
 return <div className="a-nav-pagination"><span>{page.start+1}–{page.end} of {page.total}</span><div><button type="button" className="a-link" data-action="view.update" aria-label={'Show previous '+label} disabled={page.index===0} onClick={()=>onChange(page.index-1)}>Previous</button><button type="button" className="a-link" data-action="view.update" aria-label={'Show more '+label} disabled={page.index===page.pages-1} onClick={()=>onChange(page.index+1)}>More<ChevronRight/></button></div></div>;
}

export function useRecentShortcuts(host,state,act){
 const initial={limit:recentLimit(state.recentNavigation?.scope?.limit??state.view?.navRecentLimit),showAgentCreated:state.view?.navShowAgentCreated===true,hidePinned:state.view?.navHidePinned===true};
 const [settings,setSettings]=useState(initial),[page,setPage]=useState(state.recentNavigation||{items:[],total:0,remaining:0,limit:initial.limit});
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const ownerFor=current=>JSON.stringify([current?.navigationResourceScope?.[0],current?.navigationResourceScope?.[1],current?.generation,current?.navigationReadingOwner]);
 const owner=ownerFor(state);
 const acceptedOwner=useRef(owner),observedOwner=useRef(owner);
 const accepted=useRef(page),acceptedSource=useRef(state.recentNavigation),intent=useRef(null),sequence=useRef(0),mounted=useRef(true),waiting=useRef(false),uncertain=useRef(false),readWait=useRef(null);
 const latest=useRef(null);latest.current={host,state,act};
 const scopeFor=current=>{
  const mode=current.sidebarNavigation?.pinned?.scope?.mode||'all';
  return {...(current.recentScope||{mode,workspaceId:mode==='all'?null:current.selectedWorkspaceId??null,filter:''}),
   ...(current.recentScope?{
    clientId:latest.current.host.clientId??current.recentScope.clientId,
    instanceId:latest.current.host.instanceId??current.recentScope.instanceId,
    generation:current.generation??current.recentScope.generation
   }:{}),
   age:current.view?.navAge||DEFAULT_CHAT_AGE,selectedSessionId:current.selectedSessionId??null};
 };
 const desired=(value,current=latest.current.state)=>({...scopeFor(current),...value});
 const sameQuery=(scope,current)=>Object.entries(scope).every(([key,value])=>key==='selectedSessionId'||scopeFor(current)[key]===value);
 const queryKey=value=>JSON.stringify(['mode','workspaceId','filter','age','showAgentCreated','hidePinned','section','clientId','instanceId','generation']
  .map(key=>value?.scope?.[key]??(key==='age'?DEFAULT_CHAT_AGE:key==='showAgentCreated'||key==='hidePinned'?false:null)));
 // Catalog revisions are monotonic only within one query. Returning to a
 // cached range may legitimately have an older revision than the range left.
 const newer=candidate=>acceptedOwner.current!==owner||queryKey(candidate)!==queryKey(accepted.current)
  ||(candidate?.scope?.viewRevision??0)>=(accepted.current?.scope?.viewRevision??0)
  &&((candidate?.scope?.viewRevision??0)>(accepted.current?.scope?.viewRevision??0)
   ||(candidate?.dataRevision??0)>=(accepted.current?.dataRevision??0));
 const accept=candidate=>{
  acceptedSource.current=candidate;
  candidate={...candidate,items:[...new Map(candidate.items.map(row=>[row.id,row])).values()]};
  acceptedOwner.current=owner;accepted.current=candidate;uncertain.current=false;setPage(candidate);
  setSettings({limit:candidate.scope.limit,showAgentCreated:candidate.scope.showAgentCreated,hidePinned:candidate.scope.hidePinned===true});
 };
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;sequence.current++;readWait.current?.abort()}},[]);
 useLayoutEffect(()=>{
  if(observedOwner.current===owner)return;
  observedOwner.current=owner;sequence.current++;readWait.current?.abort();waiting.current=false;
  intent.current=null;uncertain.current=false;setBusy(false);setError('');
 },[owner]);
 useLayoutEffect(()=>{
  const candidate=state.recentNavigation;
  if(waiting.current||!candidate||state.navigationResourceRetained?.recentNavigation||!newer(candidate))return;
  const pending=intent.current,wanted=pending?.wanted||{
   limit:recentLimit(state.view?.navRecentLimit??candidate.scope.limit),
   showAgentCreated:state.view?.navShowAgentCreated===true,
   hidePinned:state.view?.navHidePinned===true
  };
  if(recentPageMatches(candidate,desired(wanted))
   &&(!pending||sameQuery(pending.scope,state)
    &&candidate.scope.viewRevision>=pending.minRevision)){
   accept(candidate);
   if(intent.current){intent.current=null;setError('')}
  }
 },[state.recentNavigation,state.recentScope,state.selectedSessionId,state.view?.navAge,state.view?.navShowAgentCreated,state.view?.navHidePinned,state.navigationResourceRetained,owner,busy]);
 const change=async value=>{
  // This ref is set synchronously, before React renders or dispatch can await.
  // Scroll, fallback, toggle and Retry must all share the same flight.
  if(waiting.current||uncertain.current)return;
  const wanted={limit:accepted.current.limit,showAgentCreated:accepted.current.scope?.showAgentCreated,hidePinned:accepted.current.scope?.hidePinned===true,...value},ticket=++sequence.current;
  const requestOwner=ownerFor(latest.current.state);
 const scope=scopeFor(latest.current.state),minRevision=(accepted.current.scope?.viewRevision??0)+1;
  intent.current={wanted,scope,minRevision};waiting.current=true;setSettings(wanted);setBusy(true);setError('');
  try{
   const receipt=await patch(act,{navRecentLimit:wanted.limit,navShowAgentCreated:wanted.showAgentCreated});
   if(receipt?.accepted===false)throw Error(receipt.error||'Recent settings were not saved.');
   if(!mounted.current||ticket!==sequence.current)return;
   const controller=new AbortController();readWait.current=controller;
   const candidate=await waitForSnapshot(latest.current.host,current=>{
    if(ownerFor(current)!==requestOwner||!sameQuery(scope,current))
     throw Error('Recent changed during the read. The previous chats are kept.');
    const page=current.recentNavigation;
    return recentPageMatches(page,desired(wanted,current))
     &&!current.navigationResourceRetained?.recentNavigation
     &&page.scope.viewRevision>=minRevision&&newer(page)?page:null;
   },{signal:controller.signal});
   if(!mounted.current||ticket!==sequence.current)return;
   accept(candidate);intent.current=null;
  }catch(error){if(mounted.current&&ticket===sequence.current){uncertain.current=true;setError(error.message||'Recent could not be refreshed. The previous chats are kept.')}}
  finally{if(mounted.current&&ticket===sequence.current){waiting.current=false;setBusy(false)}}
 };
 const retry=async()=>{
  // Reconcile only. Never replay an uncertain view write (or task/input work).
  if(waiting.current)return;
  const ticket=++sequence.current;waiting.current=true;setBusy(true);
  const scope=scopeFor(latest.current.state),requestOwner=ownerFor(latest.current.state);
  try{
   let snapshot=await host.refreshResources();
   if(!mounted.current||ticket!==sequence.current)return;
   if(!snapshot?.recentNavigation||snapshot.navigationResourcePending?.recentNavigation){
    const controller=new AbortController();readWait.current=controller;
    snapshot=await waitForSnapshot(latest.current.host,current=>{
     if(ownerFor(current)!==requestOwner||!sameQuery(scope,current))throw Error('Recent changed during the read. The previous chats are kept.');
     if(current.navigationResourcePending?.recentNavigation?.status==='retry')throw Error('Recent could not be refreshed. The previous chats are kept.');
     const candidate=current.recentNavigation;
     return !current.navigationResourceRetained?.recentNavigation&&!current.navigationResourcePending?.recentNavigation
      &&recentPageMatches(candidate,desired({limit:recentLimit(current.view?.navRecentLimit??candidate?.scope?.limit),
       showAgentCreated:current.view?.navShowAgentCreated===true,
       hidePinned:current.view?.navHidePinned===true},current))&&newer(candidate)?current:null;
    },{signal:controller.signal});
   }
   if(!mounted.current||ticket!==sequence.current)return;
   const current=latest.current.host.getSnapshot(),read=snapshot?.recentNavigation,live=current.recentNavigation;
   // A shell snapshot received during this read may already be newer. Prefer
   // that evidence, never restore the delayed response over it.
   const after=(a,b)=>(a?.scope?.viewRevision??0)>(b?.scope?.viewRevision??0)
    ||(a?.scope?.viewRevision??0)===(b?.scope?.viewRevision??0)&&(a?.dataRevision??0)>(b?.dataRevision??0);
   const savedSettings=(value,snapshot)=>({
    limit:snapshot?.view?.navRecentLimit??value?.scope?.limit,
    showAgentCreated:snapshot?.view&&Object.hasOwn(snapshot.view,'navShowAgentCreated')
     ?snapshot.view.navShowAgentCreated===true:value?.scope?.showAgentCreated,
    hidePinned:snapshot?.view&&Object.hasOwn(snapshot.view,'navHidePinned')
     ?snapshot.view.navHidePinned===true:value?.scope?.hidePinned===true
   });
   const matching=(value,snapshot)=>recentPageMatches(value,desired(savedSettings(value,snapshot),current));
   const useLive=matching(live,current)&&(!matching(read,snapshot)||after(live,read));
   const candidate=useLive?live:read,saved=savedSettings(candidate,useLive?current:snapshot);
   if(ownerFor(current)!==requestOwner||ownerFor(useLive?current:snapshot)!==requestOwner
    ||!recentPageMatches(candidate,desired(saved,current))
    ||!sameQuery(scope,current)||current.navigationResourceRetained?.recentNavigation||!newer(candidate))
    throw Error('Recent changed during the read. Retry to read the current list.');
   const unsaved=intent.current&&!recentPageMatches(candidate,desired(intent.current.wanted,current));
   accept(candidate);intent.current=null;
   setError(unsaved?'The setting was not saved. Choose it again; no request was replayed.':'');
  }catch(error){if(mounted.current&&ticket===sequence.current)setError(error.message||'Recent is unavailable. The previous chats are kept.')}
  finally{if(mounted.current&&ticket===sequence.current){waiting.current=false;setBusy(false)}}
 };
 const queryPending=state.navigationResourcePending?.recentNavigation;
 const matching=acceptedOwner.current===owner&&page.scope?.showAgentCreated===(state.view?.navShowAgentCreated===true)
  &&(typeof page.scope?.hidePinned==='boolean'?page.scope.hidePinned===(state.view?.navHidePinned===true):state.view?.navHidePinned!==true)
  &&Object.entries(scopeFor(state)).every(([key,value])=>key==='selectedSessionId'||page.scope?.[key]===value);
 // The accepted page can outlive shell reading retention (e.g. interest release
 // or an expansion wait). Only its exact current source grants row fallback;
 // otherwise carry reading provenance into both badges and open details.
 const currentPage=state.recentNavigation===acceptedSource.current&&!state.navigationResourceRetained?.recentNavigation;
 const visiblePage=matching?(currentPage?page:{...page,items:page.items.map(chat=>({...chat,navigationActivityRetained:true}))})
  :{items:[],total:0,remaining:0,limit:settings.limit};
 return {page:visiblePage,settings,busy:busy||!error&&(queryPending?.status==='pending'||!matching&&!queryPending),
  error,blocked:uncertain.current||!!queryPending,change,retry};
}

function RecentShortcuts({host,model,now}){
 const {page,busy,error,blocked,change,retry}=useRecentShortcuts(host,model.state,model.act);
 const root=useRef(null),more=useRef(null),anchor=useRef(null),focused=useRef(null),follower=useRef(null),latest=useRef(null);
 const capture=()=>{
  const scroll=root.current?.closest('.a-nav-content');
  if(!scroll)return;
  const top=scroll.getBoundingClientRect().top;
  const row=[...root.current.querySelectorAll('[data-session-id]')].find(row=>row.getBoundingClientRect().bottom>top);
  anchor.current={scroll,scrollTop:scroll.scrollTop,rowId:row?.dataset.sessionId,offset:row?.getBoundingClientRect().top,focus:document.activeElement};
 };
 useLayoutEffect(()=>{
  const saved=anchor.current;
  if(busy||!root.current)return;
  const displaced=!document.activeElement?.isConnected||document.activeElement===document.body;
  const restore=move=>follower.current?follower.current.suppress(move):move();
  if(!saved){
   restore(()=>{});
   if(displaced&&focused.current&&!focused.current.isConnected)(more.current||root.current)?.focus({preventScroll:true});
   return;
  }
  const row=[...root.current.querySelectorAll('[data-session-id]')].find(row=>row.dataset.sessionId===saved.rowId);
  restore(()=>{saved.scroll.scrollTop=row&&saved.offset!=null?saved.scroll.scrollTop+row.getBoundingClientRect().top-saved.offset:saved.scrollTop});
  if(displaced&&saved.focus&&!saved.focus.isConnected)(more.current||root.current)?.focus({preventScroll:true});
  anchor.current=null;
 },[page,busy]);
 const update=value=>{capture();return change(value)};
 const load=()=>{if(!busy&&!blocked&&page.remaining>0)return update({limit:page.limit+20})};
 latest.current={load,canLoad:()=>!busy&&!blocked&&!error&&page.remaining>0
  &&document.visibilityState!=='hidden'&&!!root.current?.getClientRects().length
  &&!root.current.closest('[hidden],[inert],[aria-hidden="true"]')};
 useEffect(()=>{
  const scroll=root.current?.closest('.a-nav-content');if(!scroll)return;
  const following=followLaterHistory(scroll,()=>latest.current.canLoad(),()=>latest.current.load());
  follower.current=following;
  return()=>{following.dispose();follower.current=null};
 },[host]);
 const agentFilter=model.state.view?.navAgentFilter||'';
 const visibleItems=agentFilter?page.items.filter(chat=>sessionMatchesAgent(chat,agentFilter)):page.items;
 return <div ref={root} tabIndex={-1} className="a-recent-shortcuts" aria-busy={busy} onFocusCapture={e=>{focused.current=e.target}} onBlurCapture={e=>{if(e.relatedTarget&&!root.current?.contains(e.relatedTarget))focused.current=null}}>
  {!error&&<NavigationResourceStatus state={model.state} resource="recentNavigation" label="recent chats" refresh={model.refreshResources}/>}
  {visibleItems.map(chat=><ChatRow key={chat.id} chat={chat} model={model} now={now}/>)}
  {!visibleItems.length&&!busy&&!error&&!model.state.navigationResourcePending?.recentNavigation&&<p className="a-nav-empty">{agentFilter?'No recently loaded chats match this agent \u2014 use Search chats for older history.':chatFiltersActive(model.state.view||{})&&Number(page.unfilteredTotal)>0?'No chats match your filters. Open Recent chat filters and choose Show all to see older or hidden chats.':'Your recent chats appear here.'}</p>}
  {(page.remaining>0||busy||error)&&<div className="a-recent-controls">
   {busy&&!model.state.navigationResourcePending?.recentNavigation&&<small role="status">Loading recent chats…</small>}
   {page.remaining>0&&<button ref={more} type="button" className="a-sidebar-all a-link a-recent-control" style={{minHeight:44}} aria-disabled={busy||blocked} data-action="view.update" onClick={load}>Load older chats</button>}
   {error&&<p role="alert">{error} <button type="button" className="a-link a-recent-control" aria-disabled={busy} onClick={()=>{if(busy)return;capture();return retry()}}>Retry</button></p>}
  </div>}
 </div>;
}
export function PinnedChats({page,model,now}){
 const [error,setError]=useState('');
 const items=page.items.map(chat=>({...chat,label:chat.title||'Untitled conversation'})),visible=items.map(chat=>chat.id);
 const reorder=async(next,{id,to})=>{
  setError('');
  try{
   const response=await model.act('session.pinOrder',{ids:movePin(model.state.pinnedSessionIds||[],id,visible[to])});
   const receipt=response?.result?.accepted!==undefined?response.result:response;
   if(receipt?.accepted===false)throw Error(receipt.error||'Could not reorder pins.');
  }catch(err){setError(err.message||'Could not reorder pins. Please try again.');throw err}
 };
 return <><ReorderList items={items} ids={visible} onChange={reorder} className="a-pinned-chats" floatingClassName="a-pinned-drag" action="session.pinOrder" renderItem={(chat,{handle,floating})=><ChatRow chat={chat} model={model} now={now} handle={handle} floating={floating}/>}/>
  {error&&<p role="alert" className="a-danger">{error}</p>}
  {!page.total&&<p className="a-nav-empty">Pin a chat from its actions menu to keep it here.</p>}
  <ChatPagination page={page} label="pinned chats" onChange={index=>patch(model.act,{navPinnedPage:index})}/>
 </>;
}
export function PinnedItems({page,model,workspaceModel=model,now,navigation,canEdit=true}){
 const [error,setError]=useState(null),[reading,setReading]=useState(false);
 const owner=useRef({alive:true,version:0,read:null});
 useEffect(()=>{const current=owner.current;current.alive=true;return()=>{current.alive=false;current.version++;current.read?.controller.abort()}},[model.host]);
 const settle=usePinOrderSettlement(model.host);
 const items=page.items.map(item=>({...item,
  label:item.kind==='workspace'?(item.row.customName||item.row.name):(item.row.title||'Untitled conversation')})),visible=items.map(item=>item.id);
 const reorder=async(next,{id,basis,target,contextKey})=>{
  const version=++owner.current.version;owner.current.read?.controller.abort();setError(null);setReading(false);
  try{
   // A host publication may precede React's next render. Never combine its new
   // total vector with this render's old page/drag target.
   const current=model.host?.getSnapshot()||model.state;
   if(pinOrderPending(current)||pinOrderScope(current)!==contextKey
    ||current.pinnedNavigation?.items?.map(item=>item.id).join('\0')!==basis.join('\0'))
    throw Error('The pinned list is updating. Move the item again when it is ready.');
   const previous=[...(current.pinnedItemIds||[])],expected=movePin(previous,id,target);
   await settle(()=>model.act('navigation.pinOrder',{ids:expected}),previous,expected,next);
   return {orderKey:expected.join('\0')};
  }catch(err){if(err.name!=='AbortError'&&owner.current.alive&&owner.current.version===version)setError({message:err.message||'Could not reorder pins. Please try again.',read:err.pinOrderDisplay===true,previous:err.pinOrderPrevious,expected:err.pinOrderExpected,visible:err.pinOrderVisible});throw err}
 };
 const refresh=async()=>{
  if(owner.current.read)return;
  const token={version:owner.current.version,scope:pinOrderScope(model.host.getSnapshot()),controller:new AbortController(),error};owner.current.read=token;setReading(true);
  const current=()=>owner.current.alive&&owner.current.version===token.version&&pinOrderScope(model.host.getSnapshot())===token.scope;
  try{
   // One read, one observer/deadline. HTTP can return while the cold page is
   // pending; only the saved order's completed projection settles this error.
   // In particular, joining a pre-save read cannot confirm the old coherent page.
   const select=snapshot=>{
    if(!current())throw new DOMException('Pinned read superseded','AbortError');
    if(!pinOrderPending(snapshot)&&snapshot.pinnedItemIds?.join('\0')!==token.error.previous?.join('\0')
     &&snapshot.pinnedItemIds?.join('\0')!==token.error.expected?.join('\0'))
     throw Object.assign(Error('Pins changed elsewhere. The current order is shown.'),{superseded:true});
    return !pinOrderPending(snapshot)&&snapshot.pinnedItemIds?.join('\0')===token.error.expected?.join('\0')
     &&snapshot.pinnedNavigation?.items?.map(item=>item.id).join('\0')===token.error.visible?.join('\0')?snapshot:null;
   };
   if(!select(model.host.getSnapshot())){
    const waiting=waitForSnapshot(model.host,select,{signal:token.controller.signal,
     timeoutMessage:'Could not confirm the saved pin order. No pin command was repeated. Refresh the pinned list again.'});
    await Promise.race([waiting,Promise.resolve().then(()=>model.host.refreshResources()).then(()=>waiting)]);
   }
   if(current())setError(null);
  }catch(err){if(err.name!=='AbortError'&&current())setError({...token.error,message:err.message||'Could not refresh the pinned list.',read:!err.superseded})}
  finally{token.controller.abort();if(owner.current.read===token)owner.current.read=null;if(owner.current.alive&&owner.current.version===token.version){setReading(false);if(!current())setError(null)}}
 };
 const browse=async path=>{
  navigation?.browse('workspaces');
  await patch(workspaceModel.act,{navWorkspacePath:path,navWorkspaceMode:'folders',navWorkspaceFilter:'',navWorkspacePage:1});
  if(!navigation)return patch(model.act,{navWorkspaceList:true});
 };
 const open=row=>navigation?navigation.browse('workspace',row.workspaceId):workspaceModel.act('workspace.select',{id:row.workspaceId});
 const newChat=row=>workspaceModel.act('session.draft',{workspace:row.path,workspaceId:row.workspaceId,location:{kind:'workspace'}});
 return <><ReorderList items={items} ids={visible} busy={pinOrderPending(model.state)} queueChanges contextKey={pinOrderScope(model.state)} onQueueDiscard={()=>setError(value=>value?{...value,message:value.message+' Later queued moves were not sent.'}:value)} onQueueFull={()=>setError({message:'Move queue is full. Wait for the saved order before moving another item.',read:false})} orderKey={(model.state.pinnedItemIds||[]).join('\0')} onChange={reorder} className="a-pinned-chats" floatingClassName="a-pinned-drag" action="navigation.pinOrder" renderItem={(item,{handle,floating})=>item.kind==='workspace'?<WorkspaceRow row={item.row} state={workspaceModel.state} act={workspaceModel.act} now={now} {...{handle,floating,browse,open,newChat}} compact pinnedShortcut onEdit={canEdit?workspaceModel.setDraft:undefined}/>:<ChatRow chat={item.row} model={model} now={now} handle={handle} floating={floating}/>}/>
  {error&&<p role="alert" className="a-danger">{error.message}{error.read&&model.host?.refreshResources&&<> <button type="button" className="a-link" disabled={reading} onClick={refresh}>{reading?'Reading pins…':'Refresh pinned list'}</button></>}</p>}
  <ChatPagination page={page} label="pinned items" onChange={index=>patch(model.act,{navPinnedPage:index})}/>
 </>;
}
function LandingChats({page,model,now,showLocation,planAct,layout,identity,onPage}){
 const {selectedSessionId,clientId,instanceId,generation,...query}=page.scope;
 return <LandingCollection page={page} layout={layout} identity={identity} queryKey={query} onPage={onPage} className="a-nav-chats" groupHeading={chat=>chat.group&&<h2 className="a-chat-group-heading">{chat.group.title}</h2>} wrap={planAct?(nodes,rows)=><WorkspacePlans ids={rows.map(chat=>chat.id).slice(0,50)} act={planAct}>{nodes}</WorkspacePlans>:undefined}>{chat=><div className="a-landing-chat-item"><ChatRow chat={chat} model={model} now={now} showLocation={showLocation} landing/>{planAct&&<WorkspacePlan id={chat.id}/>}</div>}</LandingCollection>;
}
export function ChatListViews({page,view,act,agents=null,onAgentChange=null}){
 const change=value=>patch(act,{...value,navChatPage:{...page.scope,
  group:value.navGroup??view.navGroup??'recent',index:0}});
 const rawSelectedAgent=(view.navAgentFilter||'').trim();
 const matchedViewAgent=Array.isArray(agents)&&rawSelectedAgent
  ?agents.find(item=>item.id.toLowerCase()===rawSelectedAgent.toLowerCase()||item.label.toLowerCase()===rawSelectedAgent.toLowerCase())
  :null;
 const selectedAgent=matchedViewAgent?matchedViewAgent.id:rawSelectedAgent;
 const agentOptions=Array.isArray(agents)
  ?(selectedAgent&&!matchedViewAgent?[{id:selectedAgent,label:selectedAgent},...agents]:agents)
  :null;
 return <div className="a-chat-list-views" role="group" aria-label="Conversation grouping">
  <label>Group by<select aria-label="Group conversations" value={view.navGroup||'recent'} data-action="view.update" onChange={e=>change({navGroup:e.target.value})}><option value="recent">Recent / date</option><option value="workspace">Workspace</option><option value="status">Status</option></select></label>
  {agentOptions!==null&&<label>Agent<select aria-label="Filter conversations by agent" value={selectedAgent} data-action="view.update" onChange={e=>onAgentChange?onAgentChange(e.target.value):change({navAgentFilter:e.target.value})}><option value="">All agents</option>{agentOptions.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}</select></label>}
 </div>;
}
function SearchHighlightedText({text,query}){
 const parts=highlightQueryParts(text,query);
 return <>{parts.map((part,index)=>part.match?<mark key={index} className="a-search-mark">{part.text}</mark>:<React.Fragment key={index}>{part.text}</React.Fragment>)}</>;
}
const IDLE_SAVED_SEARCH={status:'idle',items:[],total:0,nextOffset:null,coverage:null,agentCoverage:null,error:'',loadingMore:false};
const IDLE_INDEX_REFRESH={busy:false,error:''};
export function ChatSearch({page,model,view,viewAct,now,layout,identity='chats',dispatch,activeWorkspace,onRevealError}){
 const root=useRef(null),input=useRef(null),results=useRef(null),archiveFocus=useRef(null);
 const archive=useContext(ArchiveContext),nav=useContext(WorkNavigationContext),notice=archive?.notice;
 const workspaceContext=activeWorkspace||model.workspace||null;
 const workspaceId=workspaceContext?.id||null;
 const workspacePath=workspaceContext?workspaceContext.path||null:model.state?.settings?.workspace||null;
 const hasWorkspace=Boolean(workspaceId||workspacePath);
 const searchDispatch=dispatch||model.act;
 // Until the reader picks a scope, follow the view's scope (All chats is 'all').
 const [scopeChoice,setSearchScope]=useState(null);
 const searchScope=scopeChoice??(view.navChatScope==='workspace'?'workspace':'all');
 // The archive view sets the default; a new view value replaces the earlier choice
 // during render, so rows from the old choice are never shown.
 const navArchive=view.navArchive||'active',archiveDefault=navArchive==='archived'||navArchive==='all';
 const [archiveChoice,setArchiveChoice]=useState(()=>({navArchive,include:archiveDefault}));
 if(archiveChoice.navArchive!==navArchive)setArchiveChoice({navArchive,include:archiveDefault});
 const includeArchived=archiveChoice.include;
 const setIncludeArchived=include=>setArchiveChoice({navArchive,include});
 const [storedSearch,setSavedSearch]=useState(IDLE_SAVED_SEARCH);
 const [refreshState,setRefreshState]=useState(IDLE_INDEX_REFRESH);
 const [revealError,setRevealError]=useState('');
 const searchSeq=useRef(0),refreshRun=useRef(null),debounce=useRef(null),openSeq=useRef(0),latestSearch=useRef(null);
 const queryText=view.navFilter||'';
 const activeAgent=(view.navAgentFilter||'').trim();
 const availableAgents=React.useMemo(()=>collectAvailableAgents(model.state),[model.state]);
 const activeAgentLabel=availableAgents.find(item=>item.id.toLowerCase()===activeAgent.toLowerCase()||item.label.toLowerCase()===activeAgent.toLowerCase())?.label||activeAgent;
 const usingSavedSearch=shouldUseSavedChatSearch(queryText,activeAgent);
 const effectiveScope=normalizeChatSearchScope(searchScope,hasWorkspace);
 const requestParams=buildChatSearchRequest({query:queryText,agent:activeAgent,scope:effectiveScope,workspaceId,workspace:workspacePath,includeArchived});
 // One token per exact request. Rows and offsets belong to their token, so a
 // changed input hides them in the same render, before any debounce expires.
 const searchToken=React.useMemo(()=>({params:requestParams}),[JSON.stringify(requestParams),model.host]);
 const savedSearch=storedSearch.owner===searchToken?storedSearch:IDLE_SAVED_SEARCH;
 latestSearch.current={token:searchToken,using:usingSavedSearch};
 const runSavedSearch=async(token,{offset=0,append=false}={})=>{
  const seq=++searchSeq.current;
  const requestArgs={...token.params,offset};
  setSavedSearch(prev=>{
   const owned=prev.owner===token?prev:{...IDLE_SAVED_SEARCH,owner:token};
   return append?{...owned,loadingMore:true,error:''}:{...owned,status:'loading',error:'',loadingMore:false};
  });
  const fail=error=>setSavedSearch(prev=>append
   ?{...prev,loadingMore:false,error}
   :{...IDLE_SAVED_SEARCH,owner:token,status:'error',error});
  try{
   const response=await searchDispatch('chats.search',requestArgs,{propagateError:true});
   if(searchSeq.current!==seq)return;
   const parsed=unwrapChatSearchReceipt(response);
   if(!parsed.ok)return fail(parsed.error);
   const payload=parsed.payload;
   setSavedSearch(prev=>({
    owner:token,
    status:'ready',
    items:append?mergeChatSearchItems(prev.items,payload.items):payload.items,
    total:payload.total,
    nextOffset:payload.nextOffset,
    coverage:payload.coverage,
    agentCoverage:payload.agentCoverage||null,
    error:'',
    loadingMore:false,
   }));
  }catch(error){
   if(searchSeq.current===seq)fail(error?.message||'Could not search saved chats. Try again.');
  }
 };
 const cancelIndexRefresh=()=>{
  const run=refreshRun.current;
  if(!run)return;
  refreshRun.current=null;clearTimeout(run.timer);run.wake?.();
 };
 useLayoutEffect(()=>{
  searchSeq.current++;
  setRevealError('');
  if(!usingSavedSearch){
   cancelIndexRefresh();
   setSavedSearch(IDLE_SAVED_SEARCH);
   setRefreshState(IDLE_INDEX_REFRESH);
   return;
  }
  setRefreshState(prev=>prev.busy?prev:IDLE_INDEX_REFRESH);
  debounce.current=setTimeout(()=>runSavedSearch(searchToken),CHAT_SEARCH_DEBOUNCE_MS);
  return()=>{clearTimeout(debounce.current);searchSeq.current++};
 },[searchToken,usingSavedSearch]);
 useEffect(()=>()=>{openSeq.current++;cancelIndexRefresh()},[]);
 const focusScope=JSON.stringify([identity,layout,model.state.navigationResourceScope,
  navigationDetailsContext(model.state),view.panel,view.navChatPage?.index,Object.entries(page.scope||{}).sort()]);
 const rows=()=>[...results.current.querySelectorAll('.a-nav-chat[data-session-id]')];
 const captureArchiveFocus=(id,archived)=>{
  if((view.navArchive||'active')!==(archived?'active':'archived'))return;
  const isCurrent=nav?.captureFocusInteraction?.(),visible=rows(),index=visible.findIndex(row=>row.dataset.sessionId===id);
  if(!isCurrent||index<0)return;
  archiveFocus.current={id,archived,isCurrent,scope:focusScope,host:model.host,row:visible[index],previous:notice?.operation,
   neighbors:[...visible.slice(index+1),...visible.slice(0,index).reverse()].map(row=>row.dataset.sessionId)};
 };
 useEffect(()=>{
  const intent=archiveFocus.current;
  if(!intent)return;
  const doc=results.current?.ownerDocument;
  if(intent.scope!==focusScope||intent.host!==model.host||!intent.isCurrent()||!doc?.hasFocus()||doc.hidden){
   archiveFocus.current=null;return;
  }
  if(!notice||notice.operation===intent.previous||notice.phase==='pending')return;
  if(notice.id!==intent.id||notice.phase!=='success'||notice.archive!==intent.archived){
   archiveFocus.current=null;return;
  }
  // A receipt and its result list can arrive in either order. Wait for both,
  // and run after the removed flyout's modal cleanup has released inert.
  if(page.pending||page.unavailable||intent.row.isConnected||page.items.some(row=>row.id===intent.id))return;
  archiveFocus.current=null;
  if(doc.activeElement!==doc.body||results.current.closest('[hidden],[inert],[aria-hidden="true"]'))return;
  const buttons=new Map(rows().map(row=>[row.dataset.sessionId,row.querySelector('[data-navigation-select]')]));
  const usable=node=>node?.isConnected&&!node.disabled&&!node.closest('[hidden],[inert],[aria-hidden="true"]')&&node.checkVisibility({visibilityProperty:true});
  const target=[...intent.neighbors.map(id=>buttons.get(id)),input.current].find(usable);
  target?.focus();
 },[focusScope,model.host,notice,page]);
 const counts=page.activityCounts||{};
 const agentFilter=activeAgent;
 const knownAgents=chatAgentOptions(model.state,page);
 const matchedAgent=agentFilter?knownAgents.find(item=>item.value.toLowerCase()===agentFilter.toLowerCase()||item.id.toLowerCase()===agentFilter.toLowerCase()):null;
 const selectedAgentValue=matchedAgent?matchedAgent.value:agentFilter;
 const agentOptions=selectedAgentValue&&!matchedAgent?[{value:selectedAgentValue,id:selectedAgentValue,label:selectedAgentValue},...knownAgents]:knownAgents;
 const active=(view.navArchive||'active')!=='active'||(view.navStatusFilter||'all')!=='all'||view.navLocationFilter==='managed'||Boolean(agentFilter);
 useEffect(()=>{input.current?.focus({preventScroll:true})},[]);
 const update=value=>patch(viewAct,value);
 // Reset the local archive choice too: the view may already be 'active', or not updated yet.
 const clearFilters=extra=>{
  setIncludeArchived(false);
  // Hosts reject unknown filter keys, so reset the agent only when one is set.
  update({...extra,navArchive:'active',navStatusFilter:'all',navLocationFilter:'all',...(agentFilter?{navAgentFilter:''}:{})});
 };
 const clear=()=>{
  clearFilters({navFilter:''});
  input.current?.focus();
 };
 const openSearchResult=async item=>{
  const target=chatSearchResultAction(item);
  if(!target)return;
  const attempt=++openSeq.current;
  setRevealError('');
  if(target.action==='session.select'){
   model.act(target.action,target.args);
   return;
  }
  const token=searchToken,current=()=>openSeq.current===attempt&&latestSearch.current.token===token;
  let failure;
  try{
   const receipt=await searchDispatch(target.action,target.args,{propagateError:true});
   if(receipt?.accepted===true)return;
   failure=receipt?.error||'The request was not confirmed.';
  }catch(error){failure=error?.message||'The request failed.'}
  // A newer click or a changed search owns navigation now.
  if(!current())return;
  setRevealError(`Could not jump to that message. Opening the chat instead. ${failure}`);
  try{
   const selected=await model.act('session.select',{id:target.args.sessionId});
   if(selected?.accepted===false)throw Error(selected.error||'The chat was not opened.');
   // Opening the chat leaves this view, so the app keeps the explanation visible.
   onRevealError?.(Error(`Could not jump to that message, so the chat was opened instead. ${failure}`));
  }catch(error){
   if(current())setRevealError(`Could not jump to that message or open the chat. ${error?.message||failure}`);
  }
 };
 const retrySavedSearch=()=>{
  if(!usingSavedSearch)return;
  // Only a failed "Load more" keeps earlier rows.
  if(savedSearch.items.length&&savedSearch.nextOffset!==null)loadMoreSavedSearch();
  else runSavedSearch(searchToken);
 };
 const loadMoreSavedSearch=()=>{
  if(savedSearch.status!=='ready'||savedSearch.nextOffset===null||savedSearch.loadingMore)return;
  runSavedSearch(searchToken,{offset:savedSearch.nextOffset,append:true});
 };
 const refreshSearchIndex=async()=>{
  if(refreshRun.current)return;
  const run=refreshRun.current={};
  const current=()=>refreshRun.current===run;
  const read=async(action,meta)=>{
   const parsed=unwrapRecallReceipt(await searchDispatch(action,{},meta));
   if(!parsed.ok)throw Error(parsed.error);
   return parsed.payload;
  };
  setRefreshState({busy:true,error:''});
  let problem='';
  try{
   let index=await read('recall.refresh',{propagateError:true});
   for(let polls=0;current()&&index.status==='indexing'&&polls<CHAT_SEARCH_INDEX_MAX_POLLS;polls++){
    await new Promise(resolve=>{run.wake=resolve;run.timer=setTimeout(resolve,CHAT_SEARCH_INDEX_POLL_MS)});
    if(current())index=await read('recall.status',{propagateError:true,feedback:false});
   }
   problem=index.status==='indexing'
    ?'The search index is still updating. Results may be incomplete; try again in a moment.'
    :recallStatusProblem(index);
  }catch(error){problem=error?.message||'Could not refresh search index. Try again.'}
  if(!current())return;
  refreshRun.current=null;
  setRefreshState({busy:false,error:problem});
  const latest=latestSearch.current;
  if(!latest.using)return;
  clearTimeout(debounce.current);
  await runSavedSearch(latest.token);
 };
 const searchReady=savedSearch.status==='ready';
 const searchPending=savedSearch.status==='idle'||savedSearch.status==='loading';
 const coverageNotice=usingSavedSearch&&savedSearch.coverage?chatSearchCoverageNotice(savedSearch.coverage):null;
 const agentCoverageNotice=usingSavedSearch&&activeAgent&&savedSearch.agentCoverage?chatSearchAgentCoverageNotice(savedSearch.agentCoverage):null;
 const incompleteCoverage=Boolean(coverageNotice?.incomplete);
 const resultCount=savedSearch.total||savedSearch.items.length;
 const resultCountLabel=!resultCount&&incompleteCoverage?'No indexed matches yet'
  :resultCount>savedSearch.items.length
   ?`${savedSearch.items.length} of ${resultCount} matches shown`
   :`${resultCount} ${resultCount===1?'match':'matches'} found`;
 const searchQuery=searchToken.params.query;
 const keyboard=event=>{
  if(event.key==='Escape'&&event.target===input.current){event.preventDefault();if(view.navFilter)update({navFilter:''});return}
  if(!['ArrowDown','ArrowUp'].includes(event.key)||!(event.target===input.current||event.target.matches('.a-nav-chat-select,.a-chat-search-hit')))return;
  const rows=[...root.current.querySelectorAll('.a-nav-chat-select,.a-chat-search-hit')],index=rows.indexOf(event.target);
  event.preventDefault();
  const next=event.key==='ArrowDown'?index+1:index-1;
  (next<0?input.current:rows[Math.min(next,rows.length-1)])?.focus();
 };
 return <section className="a-chat-search-page" aria-label="Chat search" ref={root} onKeyDown={keyboard}>
  <div className="a-nav-search"><Search/><input ref={input} type="search" aria-label="Search chats" placeholder="Search saved chats and messages" maxLength={500} value={queryText} data-action="view.update" onChange={e=>update({navFilter:e.target.value})}/>{queryText&&<button className="a-icon" type="button" aria-label="Clear search" onClick={()=>{update({navFilter:''});input.current?.focus()}}><X/></button>}</div>
  <ChatListViews page={page} view={view} act={viewAct} agents={availableAgents} onAgentChange={navAgentFilter=>update({navAgentFilter})}/>
  {activeAgent&&<div className="a-agent-filter-bar"><button type="button" className="a-agent-filter-pill" aria-label={`Remove agent filter ${activeAgentLabel}`} onClick={()=>update({navAgentFilter:''})}><span>Agent: {activeAgentLabel}</span><X aria-hidden="true"/></button></div>}
  <div className="a-search-tools">
   <details className="a-search-filters"><summary>Filters{active?' · active':''}</summary><div className="a-search-filter-fields">
    <LibraryFilters state={{...model.state,view}} act={viewAct}/>
    <label>Location<select aria-label="Filter chats by location" value={view.navLocationFilter||'all'} onChange={e=>update({navLocationFilter:e.target.value})}><option value="all">All locations</option><option value="managed">No workspace</option></select></label>
    {agentOptions.length>0&&<label>Agent<select aria-label="Filter chats by agent" value={selectedAgentValue} data-action="view.update" onChange={e=>update({navAgentFilter:e.target.value})}><option value="">Any agent</option>{agentOptions.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select></label>}
    {!layout&&<label>Status<select aria-label="Filter chats by status" value={view.navStatusFilter||'all'} onChange={e=>update({navStatusFilter:e.target.value})}><option value="all">Any status</option><option value="attention">Needs attention{counts.attention?` (${counts.attention})`:''}</option><option value="working">Working{counts.working?` (${counts.working})`:''}</option><option value="unread">Ready for you</option><option value="idle">Pick up again</option></select></label>}
    <small>Use * and ? for patterns in names and paths.</small>
   </div></details>
   <label className="a-search-sort">Sort<select aria-label="Sort conversations" value={view.navSort||'activity'} onChange={e=>update({navSort:e.target.value})}><option value="activity">Recent activity</option><option value="created">Newest created</option><option value="name">Name</option></select></label>
  </div>
  <div className="a-search-result-summary"><span role="status">{page.unavailable?'Search unavailable':page.pending?'Searching…':`${page.total} ${page.total===1?'chat':'chats'}${view.navFilter?' found':''}`}</span>{active&&<button className="a-link" type="button" onClick={()=>clearFilters()}>Clear filters</button>}</div>
  {layout&&<WorkStatusFilters value={view.navStatusFilter||'all'} counts={counts} onChange={navStatusFilter=>update({navStatusFilter})}/>}
  <div ref={results} aria-label="Search results"><ArchiveRowFocus.Provider value={captureArchiveFocus}>{layout?<LandingChats page={page} model={model} now={now} showLocation layout={layout} identity={identity} onPage={index=>update({navChatPage:{...page.scope,index}})}/>:<div className="a-nav-chats" aria-busy={!!page.pending}>{page.items.map((chat,index)=><React.Fragment key={chat.id}>{chat.group&&(index===0||chat.group.id!==page.items[index-1].group?.id)&&<h2 className="a-chat-group-heading">{chat.group.title}</h2>}<ChatRow chat={chat} model={model} now={now} showLocation/></React.Fragment>)}</div>}</ArchiveRowFocus.Provider></div>
  {!page.total&&!page.pending&&!page.unavailable&&<div className="a-search-empty"><h2>No chats found</h2><p>Try another name or workspace, or clear your filters.</p><button type="button" className="a-soft" onClick={clear}>Clear search and filters</button></div>}
  {layout!=='focus'&&<ChatPagination page={page} onChange={index=>update({navChatPage:{...page.scope,index}})}/>}
  {usingSavedSearch&&<section className="a-chat-search-section" aria-label="Saved message matches">
   <h2 className="a-chat-search-heading">Saved message matches</h2>
   <div className="a-chat-search-bar">
    <div className="a-chat-search-scope" role="group" aria-label="Search scope">
     {hasWorkspace&&<button type="button" className="a-chip" aria-pressed={effectiveScope==='workspace'} onClick={()=>setSearchScope('workspace')}>This workspace</button>}
     <button type="button" className="a-chip" aria-pressed={effectiveScope==='all'} onClick={()=>setSearchScope('all')}>All workspaces</button>
    </div>
    <label className="a-chat-search-archived"><input type="checkbox" checked={includeArchived} onChange={e=>setIncludeArchived(e.target.checked)}/>Include archived</label>
   </div>
   <p className="a-chat-search-count" aria-live="polite">{searchPending?'Searching saved chats\u2026':savedSearch.status==='error'?'Search failed':resultCountLabel}{effectiveScope==='workspace'&&workspaceContext?.name?` in ${workspaceContext.name}`:''}</p>
   {coverageNotice&&<div className="a-chat-search-coverage" role="note">
    <p>{coverageNotice.text}</p>
    {coverageNotice.incomplete&&<button type="button" className="a-soft" data-action="recall.refresh" disabled={refreshState.busy} onClick={refreshSearchIndex}><RefreshCw/>{refreshState.busy?'Refreshing index\u2026':'Refresh index'}</button>}
   </div>}
   {agentCoverageNotice&&<div className="a-chat-search-coverage a-chat-search-agent-coverage" role="note">
    <p>{agentCoverageNotice.text}</p>
   </div>}
   {refreshState.error&&<div className="a-chat-search-error" role="alert"><span>{refreshState.error}</span><button type="button" className="a-link" onClick={refreshSearchIndex}>Try again</button></div>}
   {savedSearch.error&&<div className="a-chat-search-error" role="alert"><span>{savedSearch.error}</span><button type="button" className="a-link" onClick={retrySavedSearch}>Try again</button></div>}
   {revealError&&<div className="a-chat-search-error" role="alert"><span>{revealError}</span></div>}
   <div className="a-chat-search-results" aria-busy={savedSearch.status==='loading'||savedSearch.loadingMore||undefined}>
    {savedSearch.items.map((item,index)=>{
     const title=item.title||'Untitled conversation';
     const matchLabel=chatSearchMatchLabel(item);
     const workspaceLabel=chatSearchWorkspaceLabel(item);
     const epochSeconds=chatSearchTimestamp(item);
     const nowSeconds=typeof now==='number'&&now>1e11?now/1000:now;
     const timeInfo=epochSeconds!==null?relativeActivity(epochSeconds,nowSeconds):null;
     const timeText=timeInfo&&timeInfo.short!=='\u2014'?timeInfo.short:'';
     const timeIso=chatSearchDateTimeIso(epochSeconds);
     const snippet=typeof item.snippet==='string'?item.snippet:'';
     return <button
      key={`${item.sessionId}:${item.messageId||item.matchKind||'hit'}:${index}`}
      type="button"
      className="a-chat-search-hit"
      data-session-id={item.sessionId}
      data-hit-message-id={item.messageId||undefined}
      data-match-kind={item.matchKind||(item.messageId?'content':'title')}
      onClick={()=>openSearchResult(item)}>
      <span className="a-chat-search-hit-head">
       <strong className="a-chat-search-hit-title"><SearchHighlightedText text={title} query={searchQuery}/></strong>
       <span className="a-chat-search-hit-meta">
        {item.archived&&<span className="a-chat-search-badge">Archived</span>}
        <span className="a-chat-search-badge">{matchLabel}</span>
        {timeText&&<time dateTime={timeIso} title={timeInfo?.long}>{timeText}</time>}
       </span>
      </span>
      {workspaceLabel&&<span className="a-chat-search-hit-workspace">{workspaceLabel}</span>}
      {snippet&&<span className="a-chat-search-hit-snippet"><SearchHighlightedText text={snippet} query={searchQuery}/></span>}
     </button>;
    })}
   </div>
   {searchReady&&!savedSearch.items.length&&<div className="a-chat-search-none">
    <h3>{searchQuery?(incompleteCoverage?`No indexed matches yet for \u201c${searchQuery}\u201d`:`No saved message matches for \u201c${searchQuery}\u201d`):`No saved chats found for agent \u201c${activeAgentLabel}\u201d`}</h3>
    <p>{incompleteCoverage?'Content indexing is incomplete, so a matching conversation may still exist. Refresh the index to search all saved message content.':effectiveScope==='workspace'?'Try searching across all workspaces, including archived chats, or using different words.':'Try different words or include archived chats.'}</p>
    <div className="a-chat-search-empty-actions">
     {incompleteCoverage&&<button type="button" className="a-soft" data-action="recall.refresh" disabled={refreshState.busy} onClick={refreshSearchIndex}><RefreshCw/>{refreshState.busy?'Refreshing index\u2026':'Refresh index'}</button>}
     {effectiveScope==='workspace'&&<button type="button" className="a-soft" onClick={()=>setSearchScope('all')}>Search all workspaces</button>}
     {!includeArchived&&<button type="button" className="a-soft" onClick={()=>setIncludeArchived(true)}>Include archived</button>}
    </div>
   </div>}
   {searchReady&&savedSearch.nextOffset!==null&&<div className="a-chat-search-more"><button type="button" className="a-soft" disabled={savedSearch.loadingMore} onClick={loadMoreSavedSearch}>{savedSearch.loadingMore?'Loading more\u2026':'Load more results'}</button></div>}
  </section>}
 </section>;
}
export function ChatList({page,model,view,viewAct,now,showLocation,planAct,layout,identity}){
 const counts=page.activityCounts||{};
 const agentFilter=typeof view.navAgentFilter==='string'?view.navAgentFilter.trim():'';
 const knownAgents=chatAgentOptions(model.state,page);
 const matchedAgent=agentFilter?knownAgents.find(item=>item.value.toLowerCase()===agentFilter.toLowerCase()||item.id.toLowerCase()===agentFilter.toLowerCase()):null;
 const selectedAgentValue=matchedAgent?matchedAgent.value:agentFilter;
 const agentOptions=selectedAgentValue&&!matchedAgent?[{value:selectedAgentValue,id:selectedAgentValue,label:selectedAgentValue},...knownAgents]:knownAgents;
 const filtersActive=Boolean(view.navFilter||view.navArchive&&view.navArchive!=='active'||view.navStatusFilter&&view.navStatusFilter!=='all'||view.navLocationFilter==='managed'||agentFilter);
 return <>
  <div className="a-nav-search"><Search/><input aria-label="Filter conversations" maxLength={500} type="search" value={view.navFilter||''} placeholder={showLocation?'Find chats or paths · * ?':'Find chats · * ? patterns'} data-action="view.update" onChange={e=>patch(viewAct,{navFilter:e.target.value})}/></div>
  {page.scope?.section==='workspace'&&<ChatListViews page={page} view={view} act={viewAct}/>}
  <details className="a-sidebar-filters"><summary>Filters{filtersActive?' · active':''}</summary>
   <LibraryFilters state={{...model.state,view}} act={viewAct}/>
   <label className="a-managed-chat-filter">Sort<select aria-label="Sort conversations" value={view.navSort||'activity'} data-action="view.update" onChange={e=>patch(viewAct,{navSort:e.target.value})}><option value="activity">Recent activity</option><option value="created">Newest created</option><option value="name">Name</option></select></label>
   {showLocation&&<label className="a-managed-chat-filter">Location<select aria-label="Filter chats by location" value={view.navLocationFilter||'all'} data-action="view.update" onChange={e=>patch(viewAct,{navLocationFilter:e.target.value})}><option value="all">All locations</option><option value="managed">No workspace</option></select></label>}
   {agentOptions.length>0&&<label className="a-managed-chat-filter">Agent<select aria-label="Filter chats by agent" value={selectedAgentValue} data-action="view.update" onChange={e=>patch(viewAct,{navAgentFilter:e.target.value})}><option value="">Any agent</option>{agentOptions.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select></label>}
   {!layout&&<div className="a-navigation-filters" role="group" aria-label="Conversation activity filters">
    <button type="button" aria-pressed={view.navStatusFilter==='attention'} data-action="view.update" onClick={()=>patch(viewAct,{navStatusFilter:view.navStatusFilter==='attention'?'all':'attention'})}><AlertCircle/>{counts.attention??0} need attention</button>
    <button type="button" aria-pressed={view.navStatusFilter==='working'} data-action="view.update" onClick={()=>patch(viewAct,{navStatusFilter:view.navStatusFilter==='working'?'all':'working'})}><LoaderCircle/>{counts.working??0} working</button>
    {view.navStatusFilter&&view.navStatusFilter!=='all'&&<button type="button" className="a-link" data-action="view.update" onClick={()=>patch(viewAct,{navStatusFilter:'all'})}>Clear</button>}
   </div>}
  </details>
  {page.pending&&<p role="status">Loading conversations…</p>}
  {layout&&<WorkStatusFilters value={view.navStatusFilter||'all'} counts={counts} onChange={navStatusFilter=>patch(viewAct,{navStatusFilter})}/>}
  {layout?<LandingChats {...{page,model,now,showLocation,planAct,layout,identity}} onPage={index=>patch(viewAct,{navChatPage:{...page.scope,index}})}/>:<WorkspacePlans ids={page.items.map(chat=>chat.id).slice(0,50)} act={planAct}><div className="a-nav-chats">{page.items.map((chat,index)=><React.Fragment key={chat.id}>{chat.group&&(index===0||chat.group.id!==page.items[index-1].group?.id)&&<h2 className="a-chat-group-heading">{chat.group.title}</h2>}<div><ChatRow chat={chat} model={model} now={now} showLocation={showLocation}/>{planAct&&<WorkspacePlan id={chat.id}/>}</div></React.Fragment>)}</div></WorkspacePlans>}
  {!page.total&&!page.pending&&!page.unavailable&&<p className="a-nav-empty">{page.scope?.section==='recent'&&agentFilter?'No recently loaded chats match this agent \u2014 use Search chats for older history.':page.scope?.section==='recent'&&chatFiltersActive(view)&&Number(page.unfilteredTotal)>0?'No chats match your filters. Open Recent chat filters and choose Show all to see older or hidden chats.':view.navFilter||view.navStatusFilter&&view.navStatusFilter!=='all'||agentFilter?'No matching chats.':'Your conversations will appear here.'}</p>}
  {layout!=='focus'&&<ChatPagination page={page} onChange={index=>patch(viewAct,{navChatPage:{...page.scope,index}})}/>}
 </>;
}
const HOME_FILTERS={navArchive:'active',navCollection:null,navFilter:'',navStatusFilter:'all',navLocationFilter:'all',navSort:'activity'};
function LegacyConversationList({host,workspaceHost}){
 const model=useNavigationController(host,'chats'),{state,act,view,workspace,history}=model;
 const workspaceModel=useNavigationController(workspaceHost||host,'workspaces'),workspaceState=workspaceModel.state,now=useActivityClock(),workspaceAct=workspaceHost?.dispatch||act;
 const [creating,setCreating]=useState(false),createButton=useRef(null),[recentFiltersOpen,setRecentFiltersOpen]=useState(false),recentFilterId=useId();
 const closeCreate=()=>{setCreating(false);requestAnimationFrame(()=>createButton.current?.focus())};
 const sidebar=state.sidebarNavigation;
 const homeView={...HOME_FILTERS,navChatScope:sidebar?.pinned?.scope.mode||'all',navPinnedPage:view.navPinnedPage};
 const recentView={...HOME_FILTERS,...sidebar?.recentView,...view.navRecentView,navAge:view.navAge||DEFAULT_CHAT_AGE,navShowAgentCreated:view.navShowAgentCreated===true,navHidePinned:view.navHidePinned===true};
 const pins=state.pinnedNavigation||chatPage({...state,view:homeView},workspace,{section:'pinned'});
 const recent=chatPage({...state,view:{...recentView,navChatScope:homeView.navChatScope}},workspace,{section:'recent'});
 const workspaceChats=chatPage({...state,view:{...view,navChatScope:'workspace'}},workspace,{section:'workspace'});
 const recentAct=(name,args)=>{
  if(name!=='view.update')return act(name,args);
  const next={...recentView,...args.patch};
  if(!Object.hasOwn(args.patch,'navChatPage'))delete next.navChatPage;
  if(!Object.hasOwn(args.patch,'navAgentFilter')&&!next.navAgentFilter&&!sidebar?.recentView?.navAgentFilter)delete next.navAgentFilter;
  return patch(act,{navRecentView:next});
 };
 const browsing=view.navWorkspaceList!==false||!workspace;
 const browseWorkspaces=()=>patch(act,{navWorkspaceList:true});
 const openWorkspace=()=>patch(act,{navWorkspaceList:false,navChatScope:'workspace',navFilter:'',navStatusFilter:'all',navArchive:'active',navLocationFilter:'all'});
 const selectedWorkspace=workspaceState.workspaceExplorer?.selected;
 const editorActive=useSidebarEditor(model,'chats'),workspaceEditorActive=useSidebarEditor(workspaceModel,'workspaces');
 return <div className="a-sidebar-navigation">
  <NavigationEditor model={model} active={editorActive}/>
  {!workspaceHost&&<NavigationEditor model={workspaceModel} active={workspaceEditorActive}/>}
  {!!pins.total&&<SidebarSection id="pinned" title="Pinned" count={pins.total} model={model}>{state.pinnedNavigation?<PinnedItems page={pins} model={model} workspaceModel={workspaceModel} canEdit={!!workspaceHost||!model.draft.mode} now={now}/>:<PinnedChats page={pins} model={model} now={now}/>}</SidebarSection>}
  <SidebarSection id="workspaces" title="Workspaces" count={workspaceState.workspaceExplorer?.totalWorkspaces} model={model} actions={<button ref={createButton} type="button" className="a-icon" aria-label="New workspace" data-action="view.update" onClick={()=>{setCreating(true);patch(act,{navSectionsCollapsed:(view.navSectionsCollapsed||[]).filter(key=>key!=='workspaces')})}}><Plus/></button>}>
   {creating&&<WorkspaceForm state={workspaceState} act={workspaceAct} onDone={closeCreate} onCancel={closeCreate}/>}
   {browsing?(workspaceHost?<PairedWorkspaceBrowser host={workspaceHost} onOpen={openWorkspace}/>:<WorkspaceExplorer state={state} act={act} onOpen={openWorkspace} onEdit={model.setDraft} heading={false} previewLimit={8}/>):<div className="a-workspace-chat-view" aria-label={'Chats in '+workspace.name}>
    <button type="button" className="a-navigation-back" data-action="view.update" onClick={browseWorkspaces}><ArrowLeft/>All workspaces</button>
    <NavigationRow contextKey={navigationDetailsContext(state)} className="a-navigation-workspace" label={workspace.name} details={({close})=><WorkspaceDetails row={selectedWorkspace||{...workspace,chatCount:workspaceChats.total}} now={now} actions={<><button type="button" data-action="view.update" onClick={()=>{close();workspaceAct('view.update',{patch:{workspaceDraft:{mode:'rename',id:workspace.id,name:workspace.name}}})}}><Pencil/>Rename</button><button type="button" className="a-danger" disabled={workspaceState.library?.workspaceCount<2} data-action="view.update" onClick={()=>{close();workspaceAct('view.update',{patch:{workspaceDraft:{mode:'remove',id:workspace.id,name:workspace.name}}})}}><Trash2/>Remove workspace</button></>}/>}><Folder/><div><strong>{workspace.name}</strong><small title={workspace.path}>{compactParent(workspace.path)}</small></div></NavigationRow>
    <div className="a-sidebar-workspace-actions"><span>{workspaceChats.total} chats</span><button type="button" className="a-link" aria-label={'New chat in '+workspace.name} data-action="session.draft" onClick={()=>act('session.draft',{workspace:workspace.path})}><Plus/>New chat</button></div>
    <ChatList page={workspaceChats} model={model} view={view} viewAct={act} now={now} showLocation={false}/>
   </div>}
  </SidebarSection>
  <SidebarSection id="recent" title="Recent chats" count={recent.total} model={model} actions={<ChatFilterToggle open={recentFiltersOpen} controlsId={recentFilterId} view={recentView} onToggle={()=>setRecentFiltersOpen(value=>!value)}/>}>
   <ChatFilterTray id={recentFilterId} open={recentFiltersOpen} view={recentView} act={act} agents={collectAvailableAgents(state)}/>
   <ChatList page={recent} model={model} view={recentView} viewAct={recentAct} now={now} showLocation/>
  </SidebarSection>
  {history.loading&&!recent.items.length&&!workspaceChats.items.length&&<p role="status">Finding existing chats…</p>}{history.error&&<p role="alert" className="a-danger">{history.error}</p>}
 </div>;
}

function StatusGroup({kind,model,navigation,now}){
 const group=workGroups[kind],view=navigation.sidebarView,id=useId(),root=useRef(null),restore=useRef(null);
 const collapsed=view.navStatusCollapsed||[],expanded=view.navStatusExpanded||[],closed=collapsed.includes(kind),all=expanded.includes(kind);
 const page=model.state[group.resource],requested=view.navStatusPages?.[kind]||0;
 const covered=hasNavigationResource(model.state,group.resource)&&!model.state.navigationResourcePending?.[group.resource];
 const ready=(hasNavigationResource(model.state,group.resource)||!!model.state.navigationResourceRetained?.[group.resource])&&page?.requestedIndex===requested
  &&page.workScope===(model.state.workHomePinnedScope||'all');
 const badgeCount=statusGroupBadgeCount(model.state,kind,closed,requested);
 const update=navigation.updateSidebar;
 const focusScope=JSON.stringify([model.state.navigationResourceScope?.slice(0,2),model.state.generation,model.state.selectedSessionId,model.state.selectedWorkspaceId,model.state.workHomePinnedScope||'all']);
 useLayoutEffect(()=>{
  if(restore.current&&(restore.current.scope!==focusScope||restore.current.index!==requested)){restore.current=null;return}
  if(!ready||!restore.current||page.index!==restore.current.index)return;
  const pending=restore.current;restore.current=null;
  if(document.activeElement!==document.body&&document.activeElement!==pending.owner)return;
  const direction=root.current?.querySelector(`[data-status-page="${pending.direction}"]:not(:disabled)`);
  (direction||root.current?.querySelector('[data-status-page]:not(:disabled)')||root.current?.querySelector('.a-sidebar-section-heading button'))?.focus({preventScroll:true});
 },[ready,page?.index,focusScope,requested]);
 const turn=(index,direction)=>{
  const pending={direction,index,scope:focusScope,owner:document.activeElement};restore.current=pending;
  Promise.resolve(update({navStatusPages:{...view.navStatusPages,[kind]:index}}))
   .then(result=>{if(result?.accepted===false&&restore.current===pending)restore.current=null})
   .catch(()=>{if(restore.current===pending)restore.current=null});
 };
 return <section ref={root} className="a-sidebar-section a-status-group" aria-label={group.title} data-status-group={kind}>
  <div className="a-sidebar-section-heading"><button type="button" aria-expanded={!closed} aria-controls={id} onClick={()=>update({navStatusCollapsed:closed?collapsed.filter(key=>key!==kind):[...collapsed,kind]})}><span>{group.title}</span><ChevronRight className={closed?'':'is-open'}/>{badgeCount!==null&&<small>{badgeCount}</small>}</button></div>
  <div id={id} hidden={closed}>
   {!closed&&<><NavigationResourceStatus state={model.state} resource={group.resource} label={group.title.toLowerCase()} refresh={model.refreshResources}/>
    {!ready&&!model.state.navigationResourcePending?.[group.resource]&&<p role="status" className="a-nav-empty">Loading chats…</p>}
    {ready&&(page.unavailable?<p className="a-nav-empty" role="alert">This workspace is unavailable.</p>:<>
     {(all?page.items:page.items.slice(0,2)).map(chat=><ChatRow key={chat.id} chat={chat} model={model} now={now}/>)}
     {!page.total&&(covered?<p className="a-nav-empty">{group.empty}</p>:<p className="a-nav-empty" style={{position:'relative'}}><span aria-hidden="true" style={{visibility:'hidden'}}>{group.empty}</span><span role="status" style={{position:'absolute',inset:0}}>Updating…</span></p>)}
     {page.total>2&&<button className="a-sidebar-all a-link" type="button" aria-label={(all?'Show fewer ':'Show more ')+group.title.toLowerCase()+' chats'} onClick={()=>update({navStatusExpanded:all?expanded.filter(key=>key!==kind):[...expanded,kind]})}>{all?'Show fewer':'Show more'}<ChevronRight/></button>}
     {all&&page.pages>1&&<div className="a-nav-pagination" aria-label={group.title+' pages'}><span>{covered?`${page.start+1}–${page.end} of ${page.total}`:'Updating…'}</span><div><button type="button" className="a-link" data-status-page="previous" disabled={!covered||!page.index} aria-label={'Previous '+group.title.toLowerCase()+' page'} onClick={()=>turn(page.index-1,'previous')}>Previous</button><button type="button" className="a-link" data-status-page="next" disabled={!covered||page.index+1>=page.pages} aria-label={'Next '+group.title.toLowerCase()+' page'} onClick={()=>turn(page.index+1,'next')}>Next<ChevronRight/></button></div></div>}
    </>)}
   </>}
  </div>
 </section>;
}

function QuietSidebar({host,workspaceHost,navigation}){
 const controller=useNavigationController(host,'chats'),now=useActivityClock();
 const workspaceController=useNavigationController(workspaceHost||host,'workspaces');
 const model={...controller,deleteChat:navigation?.deleteChat,state:sidebarReadingSnapshot(controller.state)};
 const workspaceModel={...workspaceController,state:sidebarReadingSnapshot(workspaceController.state)},workspaceState=workspaceModel.state;
 const pins=model.state.pinnedNavigation||model.state.sidebarNavigation?.pinned||{items:[],total:0,pages:1};
 const view=navigation.sidebarView||{},status=view.navMode==='status',workspaceLocation=view.navPinnedWorkspaceLocation==='workspaces'?'workspaces':'pinned';
 const [recentFiltersOpen,setRecentFiltersOpen]=useState(false),recentFilterId=useId();
 // These disclosures belong to the shared sidebar, not a module instance's
 // search/editor view. Use the same browser-local root view as Browse/Status.
 const filterView={...view,navAge:view.navAge??model.state.view?.navAge,navShowAgentCreated:view.navShowAgentCreated??model.state.view?.navShowAgentCreated,navHidePinned:view.navHidePinned??model.state.view?.navHidePinned,navAgentFilter:view.navAgentFilter??model.state.view?.navAgentFilter};
 const sectionModel={view,act:(name,args)=>name==='view.update'?navigation.updateSidebar(args.patch):model.act(name,args)};
 const shortcutSource=workspaceState.workspaceShortcuts||[];
 const promotedWorkspaceIds=workspaceLocation==='workspaces'
  ?shortcutSource.filter(row=>row?.pinned===true).map(row=>row.workspaceId).filter(Boolean):[];
 const editorActive=useSidebarEditor(model,'chats'),workspaceEditorActive=useSidebarEditor(workspaceModel,'workspaces');
 return <div className={'a-sidebar-navigation a-quiet-sidebar'+(status?' a-status-sidebar':'')}>
  <NavigationEditor model={model} active={editorActive}/>
  {!workspaceHost&&<NavigationEditor model={workspaceModel} active={workspaceEditorActive}/>}
  {status?<><div className="a-sidebar-section-heading a-sidebar-activity-heading">Activity</div>{Object.keys(workGroups).map(kind=><StatusGroup key={kind} kind={kind} model={model} navigation={navigation} now={now}/>)}</>:<>
  {(!!pins.total||model.state.navigationResourcePending?.pinnedNavigation&&!model.state.navigationResourceRetained?.pinnedNavigation)&&<SidebarSection id="pinned" title="Pinned" model={sectionModel}><NavigationResourceStatus state={model.state} resource="pinnedNavigation" label="pinned chats and workspaces" refresh={model.refreshResources}/>{model.state.pinnedNavigation?<PinnedItems page={pins} model={model} workspaceModel={workspaceModel} canEdit={!!workspaceHost||!model.draft.mode} now={now} navigation={navigation}/>:<PinnedChats page={pins} model={model} now={now}/>}</SidebarSection>}
  <SidebarSection id="workspaces" title="Workspaces" model={sectionModel} actions={<button type="button" className="a-icon" aria-label="New workspace" onClick={()=>navigation.create()}><Plus/></button>}>
   <NavigationResourceStatus state={workspaceState} resource="workspaceShortcuts" label="workspaces" refresh={workspaceModel.refreshResources}/>
   {(hasNavigationResource(workspaceState,'workspaceShortcuts')||workspaceState.navigationResourceRetained?.workspaceShortcuts)?<WorkspaceExplorer state={workspaceState} act={workspaceHost?.dispatch||model.act} compact heading={false} promotedWorkspaceIds={promotedWorkspaceIds} onSelect={row=>navigation.browse('workspace',row.workspaceId)}/>:!workspaceState.navigationResourcePending?.workspaceShortcuts&&<p role="status">Loading workspaces…</p>}
   <button type="button" className="a-sidebar-all a-link" data-action="view.update" onClick={()=>navigation.browse('workspaces')}>All workspaces<ChevronRight/></button>
  </SidebarSection>
  <SidebarSection id="recent" title="Recent chats" model={sectionModel} actions={
   <ChatFilterToggle open={recentFiltersOpen} controlsId={recentFilterId} view={filterView} onToggle={()=>setRecentFiltersOpen(value=>!value)}/>
  } banner={<SidebarHistoryError error={model.history.error} act={model.act}/>}>
   <ChatFilterTray id={recentFilterId} open={recentFiltersOpen} view={filterView} act={sectionModel.act} agents={collectAvailableAgents(model.state)}/>
   <RecentShortcuts host={host} model={model} now={now}/>
  </SidebarSection>
  </>}
 </div>;
}
export function ConversationList(props){
 const navigation=useContext(WorkNavigationContext);
 return navigation?<QuietSidebar {...props} navigation={navigation}/>:<LegacyConversationList {...props}/>;
}
