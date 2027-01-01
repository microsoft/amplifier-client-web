import {CanvasControl} from './canvas-controls';
import React,{useEffect,useImperativeHandle,useLayoutEffect,useRef,useState} from 'react';
import {FileText,Globe,Settings,X,ExternalLink,RotateCw,ArrowRight,Library,ChevronLeft,ChevronRight,ChevronDown,Check,Layers,MessagesSquare} from 'lucide-react';
import {activeCanvasFilePath,canvasDocumentIdentities} from './canvas-navigation.js';
import {filterList} from './list-filter';
import {useCanvasReading} from './canvas-overview-state';
import {useComposerPopover} from './composer-popover';
import {useOutsideDismiss} from './use-outside-dismiss';
import {handleCanvasDocsKeyDown} from './canvas-popover-focus.js';
const inChat=(state,row)=>row.sessionId===state.selectedSessionId&&row.workspaceId===state.selectedWorkspaceId;
const workspacePathFor=state=>(state.workspaces||[]).find(row=>row.id===state.selectedWorkspaceId)?.path||'';
export function chatArtifacts(state){return (state.canvasArtifacts||[]).filter(r=>inChat(state,r))}
const kindLabel=kind=>kind==='mcp-app'?'MCP App':kind==='side-chat'?'Side chat':kind;
const artifactDescription=row=>row.kind==='browser'?'Saved address':row.kind==='settings'?'Live settings':row.kind==='side-chat'?'Live side chat':row.kind==='context-inspector'?'Live request inspector':row.app?'Interactive surface':'Saved snapshot';
export function prefersCanvasReducedMotion(node){
 if(typeof window!=='undefined'&&window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)return true;
 const app=node?.closest?.('#amp-one')||(typeof document!=='undefined'?document.getElementById('amp-one'):null);
 return app?.dataset?.motion==='reduced'||app?.dataset?.reducedMotion==='true';
}
// Retained helper for native dialog close ordering compatibility.
export function closeCanvasDialog(dialog,focus){
 if(dialog?.open)dialog.close();
 requestAnimationFrame(focus);
}
export function CanvasTabs({state,act,dispatch=act,overview=false,activeViewTitle='',onOverview,onDocumentSelected,compact=false,hideCloseCurrent=false,onInteraction,documentFocusRef}){
 const allRows=chatArtifacts(state),rows=allRows.filter(r=>r.tabOpen),closedRows=allRows.filter(r=>!r.tabOpen).slice().reverse(),strip=useRef(null),tabs=useRef(null),pickerWrap=useRef(null),trigger=useRef(null),searchInput=useRef(null);
 const [scrolled,setScrolled]=useState(false),[open,setOpen]=useState(false),[query,setQuery]=useState(''),[error,setError]=useState(''),[pending,setPending]=useState(false);
 const openRef=useRef(open);openRef.current=open;
 const [focusId,setFocusId]=useState(null),selectedId=overview?'overview':state.canvas?.id;
 const compactRef=useRef(compact);compactRef.current=compact;
 const identityOptions={workspacePath:workspacePathFor(state),activeId:state.canvas?.id,activePath:activeCanvasFilePath(state)};
 const identities=canvasDocumentIdentities(rows,identityOptions);
 const identityById=new Map(rows.map((row,index)=>[row.id,identities[index]]));
 const allIdentities=canvasDocumentIdentities(allRows,identityOptions);
 const dialogIdentityById=new Map(allRows.map((row,index)=>[row.id,allIdentities[index]]));
 const active=rows.find(row=>row.id===selectedId),activeIdentity=active?identityById.get(active.id):null;
 const identitySignature=identities.map(item=>item.label+'\u0000'+item.qualifier).join('\u0001');
 const [edges,setEdges]=useState({left:false,right:false});
 const showScrollArrows=!compact&&(edges.left||edges.right);
 const updateEdges=()=>{const node=strip.current;if(!node||node.clientWidth===0||(typeof node.getClientRects==='function'&&!node.getClientRects().length))return;const left=node.scrollLeft>1,right=node.scrollLeft<node.scrollWidth-node.clientWidth-1;setEdges(prev=>prev.left===left&&prev.right===right?prev:{left,right})};
 const {style:popoverStyle,panelRef,renderPopover,ready:popoverReady}=useComposerPopover(open,pickerWrap,{preferBelow:true});
 useEffect(()=>{onInteraction?.(open||pending);return()=>onInteraction?.(false)},[open,pending]);
 useLayoutEffect(()=>{
  const node=strip.current;if(!node)return;
  updateEdges();const observer=new ResizeObserver(updateEdges);observer.observe(node);return()=>observer.disconnect();
 },[rows.length,compact,identitySignature,state.canvas?.open]);
 const scroll=direction=>{
  const node=strip.current;if(!node)return;
  const delta=direction*220;
  if(typeof node.scrollBy==='function')node.scrollBy({left:delta,behavior:prefersCanvasReducedMotion(node)?'auto':'smooth'});
  else node.scrollLeft+=delta;
  updateEdges();
 };
 useEffect(()=>{
  const node=strip.current;if(!node)return;
  const wheel=event=>{
   if(event.ctrlKey||event.metaKey||Math.abs(event.deltaX)>Math.abs(event.deltaY))return;
   const delta=event.deltaY*(event.deltaMode===1?24:event.deltaMode===2?node.clientWidth:1);
   if(delta<0?node.scrollLeft<=0:node.scrollLeft>=node.scrollWidth-node.clientWidth-1)return;
   event.preventDefault();node.scrollLeft+=delta;updateEdges();
  };
  node.addEventListener('wheel',wheel,{passive:false});return()=>node.removeEventListener('wheel',wheel);
 },[]);
 const tabFocus=focusId==='overview'||rows.some(row=>row.id===focusId)?focusId:selectedId;
 useEffect(()=>{const focused=tabs.current?.querySelector('[role=tab]:focus');setFocusId(focused?focused.dataset.artifactId||'overview':selectedId)},[selectedId,state.selectedSessionId]);
 const focusIntent=useRef(0),dialogGeneration=useRef(0),pendingClose=useRef(null),pendingCollapseFocus=useRef(null),pendingTabFocus=useRef(null);
 useEffect(()=>{
  if(typeof document==='undefined')return;
  const advance=event=>{
   if(event?.key==='Delete'&&pendingClose.current&&(event.target?.closest?.('[role=tab]')?.dataset.artifactId===pendingClose.current||event.target===trigger.current&&current.current.canvas?.id===pendingClose.current))return;
   focusIntent.current++;
  };
  document.addEventListener('keydown',advance,true);document.addEventListener('pointerdown',advance,true);
  return()=>{advance();document.removeEventListener('keydown',advance,true);document.removeEventListener('pointerdown',advance,true)};
 },[]);
 const current=useRef(state);current.current=state;
 useCanvasReading(strip,state.selectedSessionId,'tabs',!!state.canvas?.open,showScrollArrows);
 const tabFor=id=>[...(strip.current?.querySelectorAll('[role=tab]')||[])].find(el=>el.dataset.artifactId===id);
 const reveal=id=>{const node=strip.current,tab=tabFor(id);if(!tab)return;const outer=node.getBoundingClientRect(),inner=(tab.closest?.('.a-canvas-document-entry')||tab).getBoundingClientRect();if(inner.left<outer.left)node.scrollLeft+=inner.left-outer.left;else if(inner.right>outer.right)node.scrollLeft+=Math.min(inner.left-outer.left,inner.right-outer.right)};
 const focusDocument=id=>{
  const target=compactRef.current?trigger.current:tabFor(id);
  if(!target?.getClientRects().length||target.closest('[inert],[hidden]'))return false;
  if(!compactRef.current){reveal(id);setFocusId(id)}
  target.focus({preventScroll:true});
  return true;
 };
 // Programmatic moves carry no input. Closing the picker leaves focus in it, on its trigger or on
 // nothing; the chosen tab may already hold it. Anywhere else, something newer moved it.
 const focusMovedElsewhere=id=>{
  const focused=globalThis.document?.activeElement;
  return !!focused&&focused!==document.body&&focused!==document.documentElement&&focused!==trigger.current&&!panelRef.current?.contains(focused)&&focused!==tabFor(id);
 };
 useImperativeHandle(documentFocusRef,()=>id=>{
  if(active?.id===id&&!openRef.current)focusDocument(id);
 });
 useLayoutEffect(()=>{if(state.canvas?.open&&!overview){reveal(state.canvas?.id);updateEdges()}},[state.canvas?.id,compact]);
 useLayoutEffect(()=>{
  const pendingFocus=pendingTabFocus.current;
  if(!pendingFocus)return;
  if(focusIntent.current!==pendingFocus.intent||state.selectedSessionId!==pendingFocus.sessionId||openRef.current||!state.canvas?.open){pendingTabFocus.current=null;return}
  // A newer document, or focus moved anywhere but the picker that stood in for the tab, wins.
  if(state.canvas.id===pendingFocus.id)pendingFocus.shown=true;
  else if(pendingFocus.shown||state.canvas.id!==pendingFocus.previousActiveId){pendingTabFocus.current=null;return}
  if(focusMovedElsewhere(pendingFocus.id)){pendingTabFocus.current=null;return}
  // A narrow header can still widen into tabs, so only reaching the tab itself settles this.
  if(focusDocument(pendingFocus.id)&&!compact)pendingTabFocus.current=null;
 },[rows.length,state.canvas?.id,state.canvas?.open,overview,state.selectedSessionId,compact]);
 useLayoutEffect(()=>{
  const node=strip.current;if(!node||!state.canvas?.open||overview)return;
  const observer=new ResizeObserver(()=>reveal(state.canvas?.id));observer.observe(node);
  return()=>observer.disconnect();
 },[state.canvas?.id,state.canvas?.open,overview]);
 useLayoutEffect(()=>{if(strip.current)setScrolled(strip.current.scrollLeft>4)},[state.selectedSessionId,state.canvas?.open]);
 useEffect(()=>{if(popoverReady){if(typeof requestAnimationFrame==='function')requestAnimationFrame(()=>searchInput.current?.focus({preventScroll:true}));else searchInput.current?.focus({preventScroll:true})}},[popoverReady]);
 useEffect(()=>{
  if(!state.canvas?.open){
   if(open)setOpen(false);
   const pendingCollapse=pendingCollapseFocus.current;
   if(pendingCollapse){
    pendingCollapseFocus.current=null;
    if(focusIntent.current===pendingCollapse.intent&&state.selectedSessionId===pendingCollapse.sessionId&&state.selectedWorkspaceId===pendingCollapse.workspaceId&&!chatArtifacts(state).some(item=>item.tabOpen))
     document.querySelector('#canvas-toggle')?.focus({preventScroll:true});
   }
  }
 },[state.canvas?.open,open,state.selectedSessionId,state.selectedWorkspaceId,rows.length]);
 useEffect(()=>{focusIntent.current++;dialogGeneration.current++;pendingCollapseFocus.current=null;pendingTabFocus.current=null;setOpen(false);setQuery('');setError('')},[state.selectedSessionId,state.selectedWorkspaceId]);
 const close=(restoreFocus=true)=>{
  const intent=++focusIntent.current;dialogGeneration.current++;
  if(restoreFocus)trigger.current?.focus({preventScroll:true});
  setOpen(false);
  if(restoreFocus&&typeof requestAnimationFrame==='function')requestAnimationFrame(()=>{if(focusIntent.current===intent&&typeof document!=='undefined'&&document.activeElement===document.body)trigger.current?.focus({preventScroll:true})});
 };
 useOutsideDismiss(open,pickerWrap,reason=>close(reason!=='outside'),panelRef);
 async function choose(row){
  if(pending)return;setPending(true);setError('');const sessionId=state.selectedSessionId,fromDialog=openRef.current,intent=focusIntent.current,generation=dialogGeneration.current,previousActiveId=state.canvas?.id;
  try{
   const result=await dispatch('canvas.select',{id:row.id,...(row.id===state.canvas?.id&&state.canvas.selectedVersion!=null?{version:state.canvas.selectedVersion}:{})});
   if(current.current.selectedSessionId!==sessionId)return;
   if(!result?.accepted){setError(String(result?.error?.message||result?.error||'The document was not changed. Your current view was kept.'));return}
   onDocumentSelected?.(row);
   if(!fromDialog||dialogGeneration.current!==generation||!openRef.current)return;
   setOpen(false);
   requestAnimationFrame(()=>{
    const latest=current.current;
    // This frame can run before the picker's close has rendered; newer input is what `intent` detects.
    if(focusIntent.current!==intent||latest.selectedSessionId!==sessionId||!latest.canvas?.open)return;
    // The previous document only means the choice has not rendered yet; any other one replaced it.
    if(latest.canvas.id!==row.id&&latest.canvas.id!==previousActiveId)return;
    if(focusMovedElsewhere(row.id))return;
    if(!focusDocument(row.id)||compactRef.current)pendingTabFocus.current={id:row.id,previousActiveId,intent,sessionId,shown:latest.canvas.id===row.id};
   });
  }catch(err){setError(err.message)}finally{setPending(false)}
 }
 async function remove(row){
  if(pending)return;setPending(true);setError('');
  pendingClose.current=row.id;
  const sessionId=state.selectedSessionId,workspaceId=state.selectedWorkspaceId,intent=focusIntent.current,generation=dialogGeneration.current,fromDialog=openRef.current,wasLastOpen=rows.length===1&&rows[0].id===row.id;
  const closedPanel=()=>wasLastOpen&&!current.current.canvas?.open&&!chatArtifacts(current.current).some(item=>item.tabOpen);
  const ownsInteraction=()=>focusIntent.current===intent&&dialogGeneration.current===generation&&
   current.current.selectedSessionId===sessionId&&current.current.selectedWorkspaceId===workspaceId&&
   (closedPanel()||(!!current.current.canvas?.open&&openRef.current===fromDialog));
  try{
   const result=await dispatch('canvas.tabClose',{id:row.id});
   if(!ownsInteraction())return;
   if(result?.accepted){
    if(wasLastOpen)pendingCollapseFocus.current={intent,sessionId,workspaceId};
    if(closedPanel()&&fromDialog)setOpen(false);
    requestAnimationFrame(()=>{
     if(!ownsInteraction())return;
     if(closedPanel()){
      pendingCollapseFocus.current=null;
      if(openRef.current)setOpen(false);
      document.querySelector('#canvas-toggle')?.focus({preventScroll:true});
     }
     else if(fromDialog)panelRef.current?.querySelector('input,button')?.focus({preventScroll:true});
     else if(compactRef.current)trigger.current?.focus({preventScroll:true});
     else tabs.current?.querySelector('[aria-selected=true]')?.focus({preventScroll:true});
    });
   }
   else setError(String(result?.error?.message||result?.error||'The tab was not closed. Your current view was kept.'));
  }catch(err){if(ownsInteraction())setError(err.message)}finally{pendingClose.current=null;setPending(false)}
 }
 const matchTerms=row=>{
  const item=dialogIdentityById.get(row.id);
  return [row.title,row.kind,item?.dialogPath||'',item?.displayPath||'',item?.fullPath||''];
 };
 const filtered=filterList(rows,query,matchTerms);
 const filteredClosed=filterList(closedRows,query,matchTerms);
 const keyboard=event=>{
  if(compact)return;
  const target=event.target.closest('[role=tab]');if(!target)return;
  const list=[...tabs.current.querySelectorAll('[role=tab]')],index=list.indexOf(target);
  if(event.key==='Delete'&&target.dataset.artifactId){event.preventDefault();const row=rows.find(row=>row.id===target.dataset.artifactId);if(row)remove(row);return}
  const next=event.key==='ArrowRight'?(index+1)%list.length:event.key==='ArrowLeft'?(index+list.length-1)%list.length:event.key==='Home'?0:event.key==='End'?list.length-1:null;
  if(next===null)return;event.preventDefault();setFocusId(list[next].dataset.artifactId||'overview');list[next].focus({preventScroll:true});if(list[next].dataset.artifactId)reveal(list[next].dataset.artifactId);
 };
 const rowIcon=row=>row.kind==='side-chat'?<MessagesSquare aria-hidden="true"/>:row.kind==='browser'?<Globe aria-hidden="true"/>:row.kind==='settings'?<Settings aria-hidden="true"/>:row.kind==='context-inspector'?<Layers aria-hidden="true"/>:<FileText aria-hidden="true"/>;
 return <div className="a-canvas-head-left" data-canvas-popover-open={open?'true':undefined}><div ref={tabs} className="a-canvas-navigation" role={compact?'group':'tablist'} aria-label="Canvas views" data-scrolled={scrolled} onKeyDown={keyboard}>
  <div className="a-canvas-overview-slot"><button type="button" className="a-chat-overview-trigger" role={compact?undefined:'tab'} aria-label="Chat overview" title="Chat overview" aria-selected={compact?undefined:overview} aria-pressed={compact?overview:undefined} tabIndex={compact||tabFocus==='overview'?0:-1} onClick={()=>{setError('');setOpen(false);onOverview?.()}}><Library aria-hidden="true"/><span>Overview</span></button></div>
  <div ref={strip} className="a-canvas-document-tabs" hidden={compact} onScroll={event=>{setScrolled(event.currentTarget.scrollLeft>4);updateEdges()}}>{rows.map((row,index)=>{const item=identities[index];return <div key={row.id} className="a-canvas-document-entry" role="presentation" data-selected={!overview&&!activeViewTitle&&row.id===state.canvas?.id}>
   <button type="button" role="tab" className="a-canvas-document-tab" aria-label={item.accessibleTitle} aria-selected={!overview&&!activeViewTitle&&row.id===state.canvas?.id} tabIndex={tabFocus===row.id?0:-1} data-artifact-id={row.id} data-tooltip={item.tooltip} data-action="canvas.select" onClick={()=>choose(row)} onMouseDown={event=>{if(event.button===1)event.preventDefault()}} onAuxClick={event=>{if(event.button===1){event.preventDefault();remove(row)}}}>{rowIcon(row)}<span className="a-canvas-tab-label"><span className="a-canvas-tab-title">{item.label}</span>{item.qualifier&&<span className="a-canvas-tab-qualifier">{item.qualifier}</span>}</span></button>
   <button type="button" className="a-icon a-canvas-tab-close" aria-label={`Close tab ${item.accessibleTitle}`} data-tooltip={`Close tab ${item.accessibleTitle} — keeps saved output`} data-action="canvas.tabClose" aria-disabled={pending} onClick={()=>remove(row)}><X aria-hidden="true"/></button>
  </div>})}</div>
 </div>
 <div className="a-canvas-tab-scroll" hidden={compact} data-overflow={showScrollArrows?'true':'false'}><button type="button" className="a-icon" aria-label="Scroll document tabs left" disabled={!edges.left} onClick={()=>scroll(-1)}><ChevronLeft aria-hidden="true"/></button><button type="button" className="a-icon" aria-label="Scroll document tabs right" disabled={!edges.right} onClick={()=>scroll(1)}><ChevronRight aria-hidden="true"/></button></div>
 <div className="a-canvas-docs-anchor" ref={pickerWrap}>
  <button ref={trigger} type="button" className="a-open-documents" aria-label={`Open documents, ${rows.length} open${compact&&activeViewTitle?`, ${activeViewTitle}`:compact&&activeIdentity?`, ${activeIdentity.accessibleTitle}`:''}`} data-tooltip={compact&&!overview&&!activeViewTitle?activeIdentity?.tooltip:undefined} aria-haspopup="dialog" aria-expanded={open} onKeyDown={event=>{if(compact&&event.key==='Delete'&&active){event.preventDefault();remove(active)}}} onClick={()=>{dialogGeneration.current++;setOpen(v=>!v)}}><span className="a-open-documents-label">{compact?(activeViewTitle?<span className="a-canvas-tab-title">{activeViewTitle}</span>:overview?<span className="a-canvas-tab-title">Chat overview</span>:activeIdentity?<><span className="a-canvas-tab-title">{activeIdentity.title}</span>{activeIdentity.qualifier&&<span className="a-canvas-tab-qualifier">{activeIdentity.qualifier}</span>}</>:<span className="a-canvas-tab-title">Open documents</span>):<span className="a-sr-only">All documents</span>}</span><small className="a-open-documents-count">{rows.length}</small><ChevronDown aria-hidden="true"/></button>
  {open&&renderPopover(<div ref={panelRef} className="a-canvas-popover a-canvas-docs-popover" style={popoverStyle} role="dialog" aria-label="Documents in this chat" onKeyDown={event=>handleCanvasDocsKeyDown(event,panelRef.current,{searchInput:searchInput.current,onClose:close,onSelectFirst:()=>{const first=filtered[0]||filteredClosed[0];if(!first||pending)return false;choose(first);return true}})}>
   <div className="a-canvas-popover-search"><input ref={searchInput} type="search" aria-label="Find an open document" placeholder="Find an open or saved document…" value={query} onChange={event=>setQuery(event.target.value)}/></div>
   {error&&<p className="a-canvas-popover-error" role="alert">{error}</p>}
   <div className="a-canvas-dialog-lists">
    {!!filtered.length&&<>
     <div className="a-canvas-popover-group">Open tabs <small>{filtered.length}</small></div>
     <ul className="a-canvas-open-list" data-section="open">{filtered.map(row=>{const item=dialogIdentityById.get(row.id);const selected=!overview&&!activeViewTitle&&row.id===state.canvas?.id;return <li key={row.id} aria-current={selected?'true':undefined}><button type="button" className={`a-canvas-popover-row ${selected?'is-selected':''}`} data-tooltip={item?.fullPath?item.tooltip:undefined} onClick={()=>choose(row)} disabled={pending}>{rowIcon(row)}<span className="a-canvas-popover-row-main"><strong>{row.title}</strong>{item?.dialogPath&&<small className="a-canvas-document-path">{item.dialogPath}</small>}<small>{kindLabel(row.kind)}{selected?' · Selected':''}</small></span>{selected&&<Check className="a-canvas-popover-check" aria-hidden="true"/>}</button><button type="button" className="a-icon a-canvas-popover-close" disabled={pending} aria-label={`Close tab ${item?.accessibleTitle||row.title}`} onClick={()=>remove(row)}><X aria-hidden="true"/></button></li>})}</ul>
    </>}
    {!!filteredClosed.length&&<>
     <div className="a-canvas-popover-group">Saved outputs <small>{filteredClosed.length}</small></div>
     <ul className="a-canvas-saved-list" data-section="saved">{filteredClosed.map(row=>{const item=dialogIdentityById.get(row.id);return <li key={row.id}><button type="button" className="a-canvas-popover-row" data-tooltip={item?.fullPath?item.tooltip:undefined} onClick={()=>choose(row)} disabled={pending}>{rowIcon(row)}<span className="a-canvas-popover-row-main"><strong>{row.title}</strong>{item?.dialogPath&&<small className="a-canvas-document-path">{item.dialogPath}</small>}<small>{kindLabel(row.kind)} · Closed · Reopen</small></span><ArrowRight aria-hidden="true"/></button></li>})}</ul>
    </>}
   </div>
   {!filtered.length&&!filteredClosed.length&&<p className="a-canvas-popover-empty">{allRows.length?'No matching documents.':'No documents are open. Saved outputs remain in Overview.'}</p>}
   <p className="a-canvas-popover-foot" role="status">{query?`${filtered.length+filteredClosed.length} matching · `:''}{rows.length} open · {allRows.length} saved outputs</p>
  </div>)}
 </div>
 {compact&&!hideCloseCurrent&&active&&!overview&&!activeViewTitle&&<button type="button" className="a-icon a-canvas-close-current" aria-label={`Close tab ${activeIdentity.accessibleTitle}`} data-tooltip="Close current document — keeps saved output" aria-disabled={pending} onClick={()=>remove(active)}><X aria-hidden="true"/></button>}
 {error&&!open&&<p role="alert" className="a-canvas-navigation-error">{error}</p>}</div>;
}
export function SavedArtifacts({state,act,compact=false,onFilter}){
 const draft=state.view?.canvasDraft||{},rows=chatArtifacts(state);
 const identities=canvasDocumentIdentities(rows,{workspacePath:workspacePathFor(state),activeId:state.canvas?.id,activePath:activeCanvasFilePath(state)});
 const identityById=new Map(rows.map((row,index)=>[row.id,identities[index]]));
 const filtered=filterList(rows,draft.filter||'',r=>{const item=identityById.get(r.id);return [r.title,r.kind,item?.dialogPath||'',item?.displayPath||'',r.path||'',r.url||'']});
 return <section className="a-canvas-library" aria-label="Saved canvas artifacts">{!compact&&<h3>Saved in this chat <small>{rows.length}</small></h3>}{(!compact||rows.length>5||draft.filter)&&<input type="search" aria-label="Filter saved artifacts" placeholder="Find artifacts · * ? patterns" value={draft.filter||''} onChange={e=>onFilter?onFilter(e.target.value):act('view.update',{patch:{canvasDraft:{...draft,filter:e.target.value}}})}/>} {filtered.slice().reverse().map(r=>{const item=identityById.get(r.id);return <button key={r.id} type="button" className="a-saved-artifact" data-action="canvas.select" data-tooltip={item?.fullPath?item.tooltip:undefined} onClick={()=>{if(draft.usageView)act('view.update',{patch:{canvasDraft:{...draft,usageView:false}}});act('canvas.select',{id:r.id})}}>{r.kind==='browser'?<Globe/>:r.kind==='settings'?<Settings/>:r.kind==='side-chat'?<MessagesSquare/>:<FileText/>}<span><strong>{r.title}</strong>{item?.dialogPath&&<small className="a-canvas-document-path">{item.dialogPath}</small>}<small>{kindLabel(r.kind)} · {artifactDescription(r)}{r.tabOpen?' · Open tab':''}</small></span><ArrowRight/></button>})}{!filtered.length&&<p>{rows.length?'No matching artifacts.':'Files and visuals you open will stay here, even after closing their tabs.'}</p>}</section>;
}
export function BrowserAddress({state,act}){
 const draft=state.view?.canvasDraft||{},[url,setUrl]=useState(draft.url||''),pending=useRef(null);
 useEffect(()=>{if(pending.current===null||draft.url===pending.current){setUrl(draft.url||'');pending.current=null}},[draft.url]);
 return <form className="a-canvas-address" onSubmit={e=>{e.preventDefault();const req=act('canvas.show',{kind:'browser',url});if(draft.usageView)Promise.resolve(req).then(res=>{if(res?.accepted!==false)act('view.update',{patch:{canvasDraft:{...draft,usageView:false,library:false,browser:false}}})}).catch(()=>{})}}><label htmlFor="canvas-browser-url">App or website address</label><div><input id="canvas-browser-url" type="url" required placeholder="http://localhost:3000" value={url} data-action="view.update" onChange={e=>{setUrl(e.target.value);pending.current=e.target.value;act('view.update',{patch:{canvasDraft:{...draft,url:e.target.value}}})}}/><button className="a-primary" type="submit" data-action="canvas.show" disabled={!url.trim()}><ArrowRight/>Open</button></div></form>;
}
export function browserPreviewPolicy(url,hostUrl){
 const target=new URL(url),host=new URL(hostUrl);
 const loopback=name=>name==='localhost'||name.endsWith('.localhost')||name==='[::1]'||/^127\.\d+\.\d+\.\d+$/.test(name);
 const blocked=host.protocol==='https:'&&target.protocol==='http:'&&!loopback(target.hostname);
 const localWarning=loopback(target.hostname)&&!loopback(host.hostname);
 return {blocked,localWarning,message:blocked?'This HTTP page cannot be embedded inside the HTTPS app. Open it in your browser, or serve the page over HTTPS.':localWarning?'This address points to the device viewing the app. For a service running on the Amplifier host, use that host’s LAN or Tailnet address.':'Some sites block embedding or require a separate browser tab. The app cannot verify the contents of this external frame.'};
}
export function BrowserPreview({canvas,act}){
 const policy=browserPreviewPolicy(canvas.url,typeof location==='undefined'?'http://localhost':location.href),action=useRef(act);action.current=act;
 useEffect(()=>{
  const report=(status,message)=>action.current('canvas.report',{id:canvas.id,part:'preview',status,message});
  if(policy.blocked){report('error',policy.message);return}
  report('pending','Opening external preview; page contents cannot be verified.');
  const timer=setTimeout(()=>report('unverified','Preview could not be verified. If it is blank, open it in your browser or check the address and site embedding policy.'),12000);
  return()=>clearTimeout(timer);
 },[canvas.id,canvas.view?.reload,policy.blocked,policy.message]);
 return <div className="a-browser-preview"><CanvasControl><div className="a-canvas-toolbar"><Globe/><span className="a-browser-url" title={canvas.url}>{canvas.url}</span><button type="button" className="a-icon" aria-label="Reload browser preview" data-action="canvas.view" onClick={()=>act('canvas.view',{id:canvas.id,patch:{reload:Date.now()}})}><RotateCw/></button></div></CanvasControl>
 {policy.blocked?<div className="a-browser-blocked" role="alert"><Globe/><h3>Open this page in your browser</h3><p>{policy.message}</p><a className="a-soft" data-action="canvas.openExternal" href={canvas.url} target="_blank" rel="noopener noreferrer">Open in browser <ExternalLink size={16}/></a></div>:<iframe key={`${canvas.id}-${canvas.view?.reload||0}`} title={canvas.title||'App preview'} className="a-canvas-html" sandbox="allow-scripts allow-forms" referrerPolicy="no-referrer" src={canvas.url} onLoad={()=>act('canvas.report',{id:canvas.id,part:'preview',status:'unverified',message:'Frame navigation finished. Browser security prevents confirming whether this external page loaded or permits embedding.'})}/>}
 <div className="a-browser-help"><a data-action="canvas.openExternal" href={canvas.url} target="_blank" rel="noopener noreferrer">Open in browser <ExternalLink size={13}/></a><button className="a-link" type="button" data-action="canvas.view" aria-expanded={!!canvas.view?.help} onClick={()=>act('canvas.view',{id:canvas.id,patch:{help:!canvas.view?.help}})}>Preview help</button>{(canvas.view?.help||policy.localWarning)&&<p>{policy.message} The service must stay running and be reachable from this device. Authentication, frame policies, redirects, and sandbox restrictions can require opening it separately.</p>}</div></div>;
}
