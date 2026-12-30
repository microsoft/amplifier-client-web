import {useContext,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {CanvasModalAllowedContext} from './canvas-popover-focus.js';
// Container queries make the conversation a containing block for fixed children.
// Mount menus at the shell root so viewport coordinates remain viewport-relative.
export function useComposerPopover(open,ref,{preferBelow=false}={}){
 const panelRef=useRef(null),[style,setStyle]=useState({visibility:'hidden'}),[host,setHost]=useState(null);
 const registerAllowed=useContext(CanvasModalAllowedContext);
 // On a restored open menu, the shell root may not exist during render yet.
 // Never fall back to an inline fixed child of the conversation container:
 // those viewport coordinates would be interpreted relative to that container.
 useLayoutEffect(()=>{
  if(!open){setStyle({visibility:'hidden'});return}
  if(typeof document==='undefined')return;
  const modal=ref.current?.closest('.a-overlay > [role="dialog"]');
  setHost(modal||document.getElementById('amp-one')||document.body);
 },[open,ref]);
 useLayoutEffect(()=>{
  if(!open||!registerAllowed||!panelRef.current)return;
  return registerAllowed(panelRef.current);
 },[open,host,registerAllowed]);
 useLayoutEffect(()=>{
  if(!open||!host)return;
  const panel=panelRef.current,anchor=ref.current?.querySelector('button'),header=host.querySelector('.a-work-header');
  if(!panel||!anchor)return;
  const place=()=>{
   const viewport=window.visualViewport,left=viewport?.offsetLeft||0,top=viewport?.offsetTop||0;
   const viewportWidth=viewport?.width||window.innerWidth,viewportHeight=viewport?.height||window.innerHeight;
   // Keep persistent navigation reachable when a long phone menu must scroll.
   const safeTop=Math.max(top+12,header?.getBoundingClientRect().bottom||0);
   const a=anchor.getBoundingClientRect(),actions=anchor.closest('.a-composer')?.querySelector('.a-compose-add');
   const width=Math.min(340,viewportWidth-24);
   const leftPos=Math.max(left+12,Math.min(a.left,left+viewportWidth-width-12));
   if(preferBelow&&!actions){
    const spaceBelow=Math.max(0,top+viewportHeight-12-(a.bottom+8));
    const spaceAbove=Math.max(0,a.top-10-safeTop);
    if(spaceBelow>=spaceAbove||spaceBelow>=240){
     setStyle({width,maxHeight:spaceBelow,left:leftPos,top:a.bottom+8,visibility:'visible'});
     return;
    }
   }
   // A menu above the external model trigger must not cover Add/Send/Stop.
   // Rich drafts can still scroll behind it; their action row stays reachable.
   const bottom=Math.min(top+viewportHeight-12,actions?actions.getBoundingClientRect().top-10:a.top-10);
   const maxHeight=Math.max(0,bottom-safeTop);
   const height=Math.min(panel.getBoundingClientRect().height,maxHeight);
   setStyle({width,maxHeight,left:leftPos,top:Math.max(safeTop,bottom-height),visibility:'visible'});
  };
  place();const observer=new ResizeObserver(place);observer.observe(panel);if(header)observer.observe(header);
  window.addEventListener('resize',place);window.addEventListener('scroll',place,true);
  window.visualViewport?.addEventListener('resize',place);window.visualViewport?.addEventListener('scroll',place);
  return()=>{observer.disconnect();window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true);window.visualViewport?.removeEventListener('resize',place);window.visualViewport?.removeEventListener('scroll',place)};
 },[open,ref,host]);
 // Non-DOM renderers retain the component tree; browsers still wait for the
 // shell host and must never render a fixed menu inline in the conversation.
 const isDom=typeof document!=='undefined'&&typeof document.createElement==='function';
 const ready=!!open&&(!isDom||style.visibility==='visible');
 const renderPopover=content=>!isDom?content:host?createPortal(content,host):null;
 return {style,panelRef,renderPopover,ready};
}
