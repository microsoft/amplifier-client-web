import React,{createContext,useEffect,useLayoutEffect,useRef,useState} from 'react';

export const NavigationOpen=createContext(true);
// Navigation can sit beside a 360px chat and a 216–240px sidebar above this
// width. Keep separate from compact header/Canvas rules at 760/900px.
export const NAVIGATION_NARROW_QUERY='(max-width: 640px)';
const inertOwners=new WeakMap();
function holdInert(node){
 const held=inertOwners.get(node)||{count:0,original:node.inert};
 held.count++;inertOwners.set(node,held);node.inert=true;
 return ()=>{if(!--held.count){node.inert=held.original;inertOwners.delete(node)}};
}

export function useInertWhile(ref,enabled){
 useLayoutEffect(()=>{
  const node=ref.current;
  if(enabled&&node)return holdInert(node);
 },[enabled,ref]);
}

// A top-level Settings overlay covers the app without unmounting the draft
// or the navigation that opened it. Keep peer modal ownership independent.
export function inertModalSiblings(overlay,except){
 const parent=overlay.parentElement,releases=new Map();
 const sync=()=>{
  for(const [node,release] of releases)if(node.parentElement!==parent){release();releases.delete(node)}
  for(const sibling of parent.children){
   if(sibling===overlay||sibling.tagName==='STYLE'||sibling.matches(except)||releases.has(sibling))continue;
   releases.set(sibling,holdInert(sibling));
  }
 };
 sync();
 const observer=new MutationObserver(sync);
 observer.observe(parent,{childList:true});
 return ()=>{observer.disconnect();for(const release of releases.values())release()};
}
export const navigationExpanded=(view={},narrow=false)=>(!narrow&&!!view.navPinned||!!view.navExpanded)
 &&(!narrow||!view.canvasFocused&&!view.panel&&!view.toolbarMenuOpen);

export function useNarrowScreen(query='(max-width: 760px)'){
 const [matches,setMatches]=useState(()=>typeof matchMedia==='function'&&matchMedia(query).matches);
 useEffect(()=>{if(typeof matchMedia!=='function')return;const media=matchMedia(query),change=()=>setMatches(media.matches);change();media.addEventListener('change',change);return()=>media.removeEventListener('change',change)},[query]);
 return matches;
}
// Modal sheets and drawers retain their place in the app's DOM. Inert siblings
// prevent both keyboard and assistive-technology navigation into the background.
export function useModalFocus(ref,enabled,onClose,includeSelector=null){
 const close=useRef(onClose),returnFocus=useRef(null);close.current=onClose;
 // Release the old modal during the commit, before newly revealed siblings get
 // their declarative inert state. A passive cleanup can re-inert an open Canvas.
 useLayoutEffect(()=>{
  returnFocus.current=null;
  const panel=ref.current;if(!enabled||!panel)return;
  const previous=document.activeElement,hidden=[];
  returnFocus.current=previous;
  const included=includeSelector?[...document.querySelectorAll(includeSelector)]:[];
  const hide=sibling=>{
   if(included.includes(sibling))return;
   if(included.some(node=>sibling.contains(node))){for(const child of sibling.children)hide(child);return}
   hidden.push(holdInert(sibling));
  };
  let branch=panel;
  while(branch?.parentElement&&branch.id!=='amp-one'){
   for(const sibling of branch.parentElement.children){if(sibling===branch||sibling.tagName==='STYLE'||sibling.matches('.a-navigation-scrim,.a-details-scrim,.a-toolbar-scrim'))continue;hide(sibling)}
   branch=branch.parentElement;
  }
  const candidates=()=>[...included,...panel.querySelectorAll('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),summary,a[href],[tabindex="0"]')].filter(el=>el.tabIndex!==-1&&el.getClientRects().length&&!el.closest('[inert]'));
  candidates().find(node=>panel.contains(node))?.focus({preventScroll:true});
  const key=event=>{
   if(event.defaultPrevented||panel.closest('[inert]'))return;
   // A native top-layer dialog (open documents or a guard) owns its Escape/Tab.
   if(document.activeElement?.closest('dialog[open]'))return;
   const nested=document.activeElement?.closest('.a-navigation-flyout');
   if(nested&&nested!==panel)return;
   if(event.key==='Escape'){event.preventDefault();close.current();return}
   if(event.key!=='Tab')return;
   const list=candidates(),first=list[0],last=list.at(-1);
   if(!first){event.preventDefault();return}
   if(event.shiftKey&&(document.activeElement===first||!list.includes(document.activeElement))){event.preventDefault();last.focus()}
   else if(!event.shiftKey&&(document.activeElement===last||!list.includes(document.activeElement))){event.preventDefault();first.focus()}
  };
  document.addEventListener('keydown',key);
  return()=>{document.removeEventListener('keydown',key);for(const release of hidden)release()};
 },[enabled,ref,includeSelector]);
 // React restores the pre-commit active element after layout cleanups. Return
 // focus in passive cleanup instead, without delaying the inert-state release.
 // Capture this modal's opener, not a subsequent render's returnFocus value.
 useEffect(()=>{
  if(!enabled)return;
  const previous=returnFocus.current;
  return()=>{if(previous?.isConnected&&!previous.closest('[inert]'))previous.focus?.({preventScroll:true})};
 },[enabled,ref,includeSelector]);
}
export function MobileChatTitle({state,session}){
 const workspace=state.workspaces?.find(row=>row.id===state.selectedWorkspaceId);
 const path=session?.workspace||workspace?.path||'',parts=path.split(/[\\/]/).filter(Boolean);
 const label=workspace?.customName||workspace?.name||parts.at(-1);
 return <div className="a-mobile-chat-title"><strong title={session?.title||'New chat'}>{session?.title||'New chat'}</strong>{label&&<small title={path}>{label}{parts.length>1&&` · ${parts.at(-2)}`}</small>}</div>;
}
