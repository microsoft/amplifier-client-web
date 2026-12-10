import React,{createContext,useCallback,useContext,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {GitBranch,ChevronRight,X,ArrowUpRight,RefreshCw} from 'lucide-react';
import {request,onAuthenticationChange} from './api';
import {Markdown} from './markdown';
import {usePanelLayout,PaneResizer} from './panel-layout';
import {useModalFocus} from './responsive-navigation';
import {deferPeerFocus} from './peer-preview-focus.js';
import {validateThreadPage,threadSnapshot} from './thread-preview.js';
import {useWorkspaceChats} from './workspace-chat-choices';
import './peer-preview.css';
import './thread-hierarchy.css';

// No deferred media/file/body action can escape the hierarchy's relationship
// check. Links remain visible as text; explicit Open chat owns further browsing.
const passiveMarkdown={a:({children})=><span>{children}</span>,img:({alt})=><span>{alt?`Image: ${alt}`:'Image omitted in preview'}</span>};
export const ThreadHierarchyContext=createContext(null);
export function ThreadLineage({chat}){
 const thread=chat?.thread;
 if(!thread||!thread.parentId&&(!thread.rootId||thread.rootId===chat.id))return null;
 return <small className="a-thread-lineage">Under {thread.parentTitle||thread.parentId||thread.rootTitle||thread.rootId}{thread.rootId&&thread.rootId!==thread.parentId?` · Root: ${thread.rootTitle||thread.rootId}`:''}{thread.override==='primary'?' · Shown as primary':''}</small>;
}
export function ThreadSummary({chat}){
 const context=useContext(ThreadHierarchyContext),counts=chat?.thread?.counts;
 if(!context||!counts?.total)return null;
 return <span className="a-thread-summary-group"><button type="button" className="a-link a-thread-summary" aria-label={`Sub-threads of ${chat.title||'chat'} (${counts.total})`} aria-haspopup="dialog" onClick={event=>context.open(chat,event.currentTarget)}><GitBranch aria-hidden="true"/>Sub-threads ({counts.total}){counts.working>0&&<span> · {counts.working} working</span>}</button>{counts.attention>0&&<button type="button" className="a-link a-thread-attention" aria-label={`${counts.attention} sub-threads need you in ${chat.title||'chat'}`} onClick={event=>context.open(chat,event.currentTarget,'attention')}>{counts.attention} need you</button>}</span>;
}
const previewScope=state=>JSON.stringify([state?.client?.hostInstanceId,state?.client?.historyScope,state?.selectedSessionId,state?.selectedWorkspaceId,state?.view?.workSurface,state?.view?.workWorkspaceId,state?.view?.panel,state?.canvas?.id,state?.canvas?.selectedVersion,state?.canvas?.open,state?.settings?.focusOnMyChats]);
export function useThreadHierarchy(state){
 const [saved,setSaved]=useState(null),latest=useRef(state),dismissal=useRef(null),intent=useRef(0),scope=previewScope(state);
 latest.current=state;
 const active=state?.settings?.focusOnMyChats===true&&saved?.scope===scope?saved:null;
 const clear=useCallback(()=>{dismissal.current=null;setSaved(null)},[]);
 useEffect(()=>{clear();return onAuthenticationChange(clear)},[scope,clear]);
 const open=useCallback((parent,trigger,status='all')=>{
  if(latest.current?.settings?.focusOnMyChats!==true||!parent?.thread||!trigger)return;
  // The existing focus-return helper also works for navigation/header owners.
  // Verify their scope instead of selecting the parent to manufacture a log.
  const thread=trigger.closest('[data-session-id]')||trigger.closest('header');
  dismissal.current=null;setSaved({parent,scope,status,intent:++intent.current,origin:thread?{thread,trigger,sessionId:thread.dataset.sessionId}:null});
 },[scope]);
 const close=useCallback((restore=true)=>{
  if(restore&&saved)dismissal.current={origin:saved.origin,scope:saved.scope};
  else dismissal.current=null;
  setSaved(null);
 },[saved]);
 useLayoutEffect(()=>{
  if(active||!dismissal.current)return;
  const pending=dismissal.current;dismissal.current=null;
  return deferPeerFocus(pending.origin,()=>!latest.current?.navigationPending&&previewScope(latest.current)===pending.scope);
 },[active]);
 return {active,open,close,clear};
}

// Presentation overrides never modify root/worker kind, pins, or execution ancestry.
// The host validates an explicitly chosen parent, including cycle/revision checks.
function ThreadParentPicker({chat,state,candidates,value,onChange,disabled}){
 const workspaces=(state.workspaces||[]).filter(row=>row.available!==false&&row.path);
 const [workspaceId,setWorkspaceId]=useState(chat.workspaceId||workspaces[0]?.id||'');
 const workspace=workspaces.find(row=>row.id===workspaceId)||{id:chat.workspaceId||chat.workspace||'',path:chat.workspace||''};
 const choices=useWorkspaceChats(workspace,!!workspace.path);
 const options=[...new Map([...candidates,...choices.options].filter(row=>row.id!==chat.id&&row.sessionKind!=='internal').map(row=>[row.id,row])).values()];
 return <div>
  {workspaces.length>1&&<label>Parent workspace<select value={workspaceId} disabled={disabled} onChange={event=>{setWorkspaceId(event.target.value);onChange('')}}>{workspaces.map(row=><option value={row.id} key={row.id}>{row.name||row.path}</option>)}</select></label>}
  <label>Parent chat<select value={value} onChange={event=>onChange(event.target.value)} required disabled={disabled||choices.loading}><option value="">Choose a displayed parent chat</option>{options.map(row=><option key={row.id} value={row.id}>{row.title||row.id} · {row.workspaceName||row.workspace||'No workspace'}</option>)}</select></label>
  {choices.loading&&<p role="status">Loading parent chats…</p>}
  {choices.error&&<p role="alert">{choices.error}</p>}
  {!options.length&&!choices.loading&&<p>No parent chats on this page.</p>}
  {!!workspace.path&&<div className="a-thread-pages"><button type="button" className="a-link" disabled={disabled||choices.loading} onClick={()=>{onChange('');choices.first()}}>{choices.offset?'First parent chats':'Refresh parent chats'}</button>{choices.nextOffset!=null&&<button type="button" className="a-link" disabled={disabled||choices.loading} onClick={()=>{onChange('');choices.more()}}>More parent chats</button>}</div>}
 </div>;
}
export function ThreadDisplayControls({chat,state,dispatch,onChanged}){
 const thread=chat?.thread,[busy,setBusy]=useState(false),[error,setError]=useState(''),[manual,setManual]=useState(false),[parent,setParent]=useState('');
 const flight=useRef(null),owner=useRef(null),key=JSON.stringify([chat?.id,thread?.revision,state?.client?.hostInstanceId,state?.client?.historyScope]);
 if(owner.current?.key!==key)owner.current={key};
 const visit=owner.current;
 useEffect(()=>{setError('');setManual(false);setParent('')},[key]);
 useEffect(()=>()=>{owner.current=null},[]);
 if(state?.settings?.focusOnMyChats!==true||!thread)return null;
 const candidates=(state.sessions||[]).filter(row=>row.id!==chat.id&&row.sessionKind!=='internal'&&row.thread?.role==='primary');
 async function change(mode,parentId){
  if(flight.current)return;
  flight.current=visit;setBusy(true);setError('');
  try{
   const receipt=await dispatch('session.threadDisplay',{id:chat.id,mode,expectedRevision:thread.revision,...(parentId?{parentId}:{})});
   if(owner.current!==visit)return;
   if(receipt?.accepted!==true)throw Error(receipt?.error||'Display change was not confirmed. Review the current display before trying again.');
   onChanged?.(receipt.result?.thread);setManual(false);
  }catch(error){if(owner.current===visit)setError(error.message||'Could not change chat display.')}
  finally{flight.current=null;if(owner.current)setBusy(false)}
 }
 return <div className="a-thread-display" aria-label="Chat display">
  {thread.role==='subordinate'?<button type="button" className="a-soft" disabled={busy} onClick={()=>change('primary')}>Show as primary</button>
   :thread.override==='primary'&&thread.parentId?<button type="button" className="a-soft" disabled={busy} onClick={()=>change('subordinate',thread.parentId)}>Return to subordinate</button>
   :thread.origin==='unknown'&&<button type="button" className="a-link" disabled={busy} aria-expanded={manual} onClick={()=>setManual(!manual)}>Place under a chat…</button>}
  {thread.override&&<button type="button" className="a-link" disabled={busy} onClick={()=>change('auto')}>Use original display</button>}
  {manual&&<form onSubmit={event=>{event.preventDefault();if(parent)change('subordinate',parent)}}>
   <ThreadParentPicker chat={chat} state={state} candidates={candidates} value={parent} onChange={setParent} disabled={busy}/>
   <button type="submit" className="a-soft" disabled={busy||!parent}>Place under this chat</button>
   <p className="a-caption">Changes display only, not execution ancestry or access.</p>
  </form>}
  {busy&&<span role="status">Saving display…</span>}{error&&<p role="alert">{error}</p>}
 </div>;
}

function ThreadBranch({rootId,parent,query,status,path,selected,onSelect,depth=0}){
 const [page,setPage]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[expanded,setExpanded]=useState(new Set());
 const requestRef=useRef(null),version=useRef(0),branch=useRef(null),returnFocus=useRef(null);
 useEffect(()=>{
  const doc=branch.current?.ownerDocument;
  if(!doc)return;
  const moved=event=>{const pending=returnFocus.current;if(pending&&event.target!==pending.opener&&event.target!==doc.body)pending.eligible=false};
  const interacted=()=>{if(returnFocus.current)returnFocus.current.eligible=false};
  doc.addEventListener('focusin',moved,true);doc.addEventListener('pointerdown',interacted,true);doc.addEventListener('keydown',interacted,true);
  return()=>{doc.removeEventListener('focusin',moved,true);doc.removeEventListener('pointerdown',interacted,true);doc.removeEventListener('keydown',interacted,true)};
 },[]);
 async function load(offset=0){
  const opener=branch.current?.ownerDocument.activeElement;
  returnFocus.current=opener?.closest('.a-thread-pages')?.parentElement===branch.current?{opener,eligible:true}:null;
  requestRef.current?.abort();const controller=new AbortController(),token=++version.current;requestRef.current=controller;setBusy(true);setError('');
  try{
   const directoryRevision=offset>0?page?.directoryRevision:null;
   if(offset>0&&!directoryRevision)throw Error('Refresh the first page before paging.');
   const result=await request('/api/threads?'+new URLSearchParams({sessionId:rootId,parentId:parent.id,query,status,offset:String(offset),limit:'50',...(directoryRevision?{directoryRevision}:{})}),{signal:controller.signal});
   if(controller.signal.aborted||version.current!==token)return;
   setPage(validateThreadPage(result,{sessionId:rootId,parentId:parent.id,query,status,offset,directoryRevision}));
  }catch(error){if(!controller.signal.aborted&&version.current===token){setPage(null);setExpanded(new Set());setError(error.status===409?'The hierarchy changed. Refresh from the first page.':error.message)}}
  finally{if(version.current===token)setBusy(false)}
 }
 useEffect(()=>{setPage(null);setExpanded(new Set());load();return()=>{version.current++;requestRef.current?.abort()}},[rootId,parent.id,query,status]);
 useLayoutEffect(()=>{
  const pending=returnFocus.current,node=branch.current,doc=node?.ownerDocument;
  if(busy||!pending||!node)return;
  const {opener,eligible}=pending;
  returnFocus.current=null;
  // Only a disappearing page control needs a destination. A newer focus choice
  // (including the filter or main composer) always wins over delayed pages.
  if(eligible&&!opener.isConnected&&doc.activeElement===doc.body&&!doc.hidden){
   const target=node.querySelector('button')||node;
   target.focus({preventScroll:true});target.scrollIntoView({block:'nearest'});
  }
 },[busy,page,error]);
 return <div className="a-thread-branch" ref={branch} tabIndex={-1}>
  {busy&&<p role="status">Loading sub-threads…</p>}
  {error&&<p role="alert">{error} <button type="button" className="a-link" onClick={()=>load()}>Retry list</button></p>}
  {page&&!busy&&!page.total&&<p>{query?'No matching threads in this branch.':'No sub-threads.'}</p>}
  <ul aria-label={`Threads under ${parent.title||parent.id}`}>
   {page?.items.map(row=>{
    const ancestors=[...path,row],cyclic=path.some(item=>item.id===row.id),canExpand=!cyclic&&depth<32&&row.thread?.counts?.total>0,open=expanded.has(row.id);
    return <li key={row.id}><div className="a-thread-row">
     {canExpand?<button type="button" className="a-icon" aria-label={`${open?'Collapse':'Expand'} ${row.title||row.id}`} aria-expanded={open} onClick={()=>setExpanded(old=>{const next=new Set(old);if(open)next.delete(row.id);else next.add(row.id);return next})}><ChevronRight style={{transform:open?'rotate(90deg)':undefined}}/></button>:<GitBranch aria-hidden="true"/>}
     <button type="button" className="a-thread-select" aria-pressed={selected?.id===row.id} onClick={()=>onSelect(row,ancestors)}><strong>{row.title||row.id}</strong><small>{row.workspaceName||row.workspaceLabel||row.workspace||'No workspace'} · {row.activity?.label||row.status||'Saved'}{row.archived?' · Archived':''}{row.thread?.override==='primary'?' · Shown as primary':''}</small>{row.thread?.counts?.attention>0&&<small>{row.thread.counts.attention} sub-threads need you</small>}</button>
    </div>{open&&canExpand&&<ThreadBranch rootId={rootId} parent={row} query={query} status={status} path={ancestors} selected={selected} onSelect={onSelect} depth={depth+1}/>}</li>;
   })}
  </ul>
  {page&&(page.offset>0||page.nextOffset!=null)&&<div className="a-thread-pages"><button type="button" className="a-link" aria-disabled={busy||!page.offset||undefined} onClick={()=>{if(!busy&&page.offset)load(Math.max(0,page.offset-50))}}>Previous threads</button><span>{page.offset+1}–{page.offset+page.items.length} of {page.total}</span><button type="button" className="a-link" aria-disabled={busy||page.nextOffset==null||undefined} onClick={()=>{if(!busy&&page.nextOffset!=null)load(page.nextOffset)}}>More threads</button></div>}
 </div>;
}

function ThreadTranscript({child,rootId,path,state,dispatch,onOpen,onChanged}){
 const [snapshot,setSnapshot]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[opening,setOpening]=useState(false),[unknown,setUnknown]=useState(false);
 const controller=useRef(null),version=useRef(0),alive=useRef(true),scroll=useRef(null),anchor=useRef(null);
 useEffect(()=>()=>{alive.current=false;version.current++;controller.current?.abort()},[]);
 async function load(before){
  controller.current?.abort();const read=new AbortController(),token=++version.current;controller.current=read;setBusy(true);setError('');
  try{
   const result=await request('/api/thread-preview?'+new URLSearchParams({sessionId:child.id,parentId:rootId,...(before?{before}:{})}),{signal:read.signal});
   if(read.signal.aborted||version.current!==token)return;
   if(result.source?.id!==child.id){setSnapshot(null);throw Error('The preview no longer belongs to this child. Refresh to check its relationship.')}
   const next=threadSnapshot(result,child.id,before?snapshot:null);
   const pane=scroll.current;
   if(before&&pane)anchor.current={height:pane.scrollHeight,top:pane.scrollTop};
   setSnapshot(next);
  }catch(error){if(!read.signal.aborted&&version.current===token){setError(error.message);if([403,404].includes(error.status))setSnapshot(null)}}
  finally{if(version.current===token)setBusy(false)}
 }
 useEffect(()=>{load()},[]);
 useLayoutEffect(()=>{const saved=anchor.current,pane=scroll.current;if(saved&&pane){pane.scrollTop=saved.top+pane.scrollHeight-saved.height;anchor.current=null}},[snapshot]);
 async function engage(){
  if(opening||unknown)return;setOpening(true);setError('');
  try{const result=await dispatch('session.select',{id:child.id},{handoffIsCurrent:()=>alive.current});if(!alive.current)return;if(result?.accepted===true)onOpen();else if(!result?.superseded)setError(result?.error||'The chat was not opened.')}
  catch(error){if(alive.current){const uncertain=error.unconfirmed||!Number.isInteger(error.status)&&error.accepted!==false;setUnknown(uncertain);setError(uncertain?'Opening was not confirmed. Check the selected chat; no automatic retry will run.':error.message||'The chat was not opened.')}}finally{if(alive.current)setOpening(false)}
 }
 const source=snapshot?.source||child,cursor=snapshot?.page?.before;
 return <section className="a-thread-transcript" aria-label={`Preview ${child.title||child.id}`}>
  <div className="a-thread-preview-head"><p className="a-thread-breadcrumb" aria-label="Thread ancestry">{path.map(row=>row.title||row.id).join(' › ')}</p><h3>{source.title||child.id}</h3><p className="a-caption">Read-only saved messages · {source.workspaceName||source.workspaceLabel||child.workspaceName||child.workspaceLabel||source.workspace||child.workspace||'No workspace'}{source.status?` · ${source.status}`:''}</p>{source.thread?.readOnlyReason&&<p>{source.thread.readOnlyReason}</p>}
   <div className="a-thread-pages"><button className="a-soft" type="button" disabled={busy} onClick={()=>load()}><RefreshCw/>Refresh preview</button><button className="a-soft" type="button" disabled={!snapshot||opening||unknown} onClick={engage}><ArrowUpRight/>{opening?'Opening…':'Open chat'}</button></div>
   {snapshot&&<ThreadDisplayControls chat={source} state={state} dispatch={dispatch} onChanged={onChanged}/>}
   {snapshot&&<details className="a-thread-snapshot-details"><summary>Snapshot details</summary><p>Revision <code>{snapshot.page.revision}</code></p></details>}
  </div>
  <p className="a-caption a-peer-snapshot-status" role="status">{snapshot?`Saved snapshot${Number.isFinite(snapshot.capturedAt)?' · '+new Date(snapshot.capturedAt*1000).toLocaleString():''} · not following live work`:busy?'Reading saved snapshot…':'No saved snapshot available.'}</p>
  {unknown&&<p role="status">Opening was not confirmed. Check the selected chat before another navigation; refreshing this preview does not retry that request.</p>}
  {error&&<p role="alert">{error}{snapshot?' Previous snapshot retained; currentness unknown.':<button className="a-link" type="button" disabled={busy} onClick={()=>load()}>Retry preview</button>}</p>}
  <div className="a-peer-preview-scroll" ref={scroll} aria-busy={busy}>
   {busy&&!snapshot&&<p role="status">Loading saved messages…</p>}
   {snapshot?.page.hasEarlier&&cursor&&<button type="button" className="a-link" disabled={busy} onClick={()=>load(cursor)}>Load earlier messages</button>}
   {snapshot&&!snapshot.messages.length&&<p>No saved public messages.</p>}
   {!!snapshot?.page.unavailableRanges?.length&&<p>Some saved history is unavailable.</p>}
   {snapshot?.messages.map(message=><article className="a-peer-preview-message" data-preview-message-id={message.id} key={message.id}><header>{message.role==='assistant'?'Amplifier':'User'}</header><Markdown text={message.text} userContent overrides={passiveMarkdown}/>{message.textTruncated&&<p className="a-caption">Message shortened for this preview. Open chat to read more.</p>}</article>)}
  </div>
 </section>;
}

export function ThreadHierarchyPanel({active,onClose,state,dispatch}){
 const panel=useRef(null),layout=usePanelLayout(state,dispatch),[query,setQuery]=useState(''),[status,setStatus]=useState(active.status||'all'),[selection,setSelection]=useState(null),[revision,setRevision]=useState(0);
 const close=useCallback(()=>onClose(true),[onClose]);
 // The hierarchy owner restores only an explicit dismissal in the same visit.
 // Generic modal cleanup must not steal focus after navigation or a newer click.
 useModalFocus(panel,layout.overlay,close,null,false);
 useEffect(()=>{panel.current?.querySelector('[aria-label="Close sub-threads"]')?.focus({preventScroll:true})},[]);
 const root=active.parent;
 return <aside ref={panel} className="a-canvas-panel a-readonly-panel a-thread-panel" data-part="thread-hierarchy" data-mode="artifact" data-focused="false" role={layout.overlay?'dialog':'region'} aria-modal={layout.overlay||undefined} aria-label="Sub-threads" onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close()}}}>
  {!layout.overlay&&<PaneResizer layout={{...layout,canvasOnLeft:false}} pane="canvas"/>}
  <header className="a-canvas-head"><div><strong>Sub-threads</strong><small>{root.title||root.id} · Read only</small></div><button type="button" className="a-soft a-readonly-close" aria-label="Close sub-threads" onClick={close}><X/>Close</button></header>
  <div className="a-thread-filter"><label>Find sub-threads<input type="search" value={query} maxLength={500} onChange={event=>setQuery(event.target.value)} placeholder="Filter this hierarchy"/></label><div className="a-thread-pages" role="group" aria-label="Sub-thread status"><button type="button" className="a-soft" aria-pressed={status==='all'} onClick={()=>setStatus('all')}>All threads</button><button type="button" className="a-soft" aria-pressed={status==='attention'} onClick={()=>setStatus('attention')}>Needs you</button></div>{status==='attention'&&<small>Only actionable threads and their ancestor branches. Expand a branch to find the thread that needs you.</small>}</div>
  <div className="a-thread-tree"><ThreadBranch key={JSON.stringify([revision,query,status])} rootId={root.id} parent={root} path={[root]} query={query} status={status} selected={selection?.child} onSelect={(child,path)=>setSelection({child,path})}/></div>
  {selection?<ThreadTranscript key={selection.child.id+':'+revision} child={selection.child} rootId={root.id} path={selection.path} state={state} dispatch={dispatch} onOpen={()=>onClose(false)} onChanged={()=>{
   // A confirmed display write refreshes this metadata, never selection or the
   // main composer. Move only the focus that this disappearing control owns.
   if(panel.current?.querySelector('.a-thread-transcript')?.contains(document.activeElement))panel.current.querySelector('input[type="search"]')?.focus({preventScroll:true});
   setSelection(null);setRevision(value=>value+1);
  }}/>:<p className="a-thread-empty">Choose a thread to preview its saved messages. Your current chat and draft stay in place.</p>}
 </aside>;
}