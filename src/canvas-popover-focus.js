import {createContext} from 'react';

// Lets Canvas Focus mode's modal focus trap include portalled Canvas popovers
// (Documents dropdown, + menu, ... More menu, Overview Chat actions menu)
// while keeping their fixed coordinates viewport-relative at #amp-one.
export const CanvasModalAllowedContext=createContext(null);

const MENU_FOCUS_SELECTOR='button:not(:disabled),a[href],[role="menuitem"]:not([aria-disabled="true"]),[role="menuitemradio"]:not([aria-disabled="true"]),[role="radio"]:not([aria-disabled="true"])';
const POPOVER_FOCUS_SELECTOR='input:not(:disabled),textarea:not(:disabled),select:not(:disabled),button:not(:disabled),a[href],[tabindex="0"]';
const DOC_ROW_SELECTOR='.a-canvas-popover-row:not(:disabled)';

function visibleElements(root,selector){
 if(!root||typeof root.querySelectorAll!=='function')return [];
 return [...root.querySelectorAll(selector)].filter(el=>{
  if(!el||el.tabIndex===-1||el.disabled)return false;
  if(el.closest?.('[hidden],[inert]'))return false;
  if(typeof el.getClientRects==='function'&&!el.getClientRects().length)return false;
  return true;
 });
}

function focusItem(target){
 if(!target)return false;
 target.focus?.({preventScroll:true});
 target.scrollIntoView?.({block:'nearest',inline:'nearest'});
 return true;
}

export function focusFirstCanvasPopoverItem(panel){
 const items=visibleElements(panel,MENU_FOCUS_SELECTOR);
 const first=items[0]||panel?.querySelector?.(MENU_FOCUS_SELECTOR);
 return focusItem(first);
}

export function handleCanvasMenuKeyDown(event,panel,onClose){
 if(event.key==='Escape'){
  event.preventDefault();
  event.stopPropagation();
  onClose?.(true);
  return;
 }
 const items=visibleElements(panel,MENU_FOCUS_SELECTOR);
 if(!items.length)return;
 const doc=panel?.ownerDocument||(typeof document!=='undefined'?document:null);
 const active=doc?.activeElement||event.target;
 const currentIndex=items.indexOf(active);

 if(event.key==='Tab'){
  event.preventDefault();
  const nextIndex=event.shiftKey
   ?(currentIndex<=0?items.length-1:currentIndex-1)
   :(currentIndex<0||currentIndex>=items.length-1?0:currentIndex+1);
  focusItem(items[nextIndex]);
  return;
 }
 if(event.key==='ArrowDown'){
  event.preventDefault();
  const nextIndex=currentIndex<0?0:(currentIndex+1)%items.length;
  focusItem(items[nextIndex]);
  return;
 }
 if(event.key==='ArrowUp'){
  event.preventDefault();
  const nextIndex=currentIndex<=0?items.length-1:currentIndex-1;
  focusItem(items[nextIndex]);
  return;
 }
 if(event.key==='Home'){
  event.preventDefault();
  focusItem(items[0]);
  return;
 }
 if(event.key==='End'){
  event.preventDefault();
  focusItem(items.at(-1));
  return;
 }
 if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
  const group=active?.closest?.('[role="radiogroup"]');
  if(!group)return;
  const radios=visibleElements(group,'[role="radio"]:not(:disabled),button:not(:disabled)');
  const radioIndex=radios.indexOf(active);
  if(radioIndex<0||radios.length<2)return;
  event.preventDefault();
  const nextRadio=event.key==='ArrowRight'
   ?(radioIndex+1)%radios.length
   :(radioIndex+radios.length-1)%radios.length;
  focusItem(radios[nextRadio]);
 }
}

export function handleCanvasDocsKeyDown(event,panel,{searchInput,onClose,onSelectFirst}={}){
 if(event.key==='Escape'){
  event.preventDefault();
  event.stopPropagation();
  onClose?.(true);
  return;
 }
 const doc=panel?.ownerDocument||(typeof document!=='undefined'?document:null);
 const active=doc?.activeElement||event.target;
 const inSearch=!!(searchInput&&(active===searchInput||event.target===searchInput));

 if(event.key==='Tab'){
  const focusables=visibleElements(panel,POPOVER_FOCUS_SELECTOR);
  if(!focusables.length)return;
  const idx=focusables.indexOf(active);
  event.preventDefault();
  const next=event.shiftKey
   ?(idx<=0?focusables.length-1:idx-1)
   :(idx<0||idx>=focusables.length-1?0:idx+1);
  focusItem(focusables[next]);
  return;
 }

 const rows=visibleElements(panel,DOC_ROW_SELECTOR);
 if(inSearch){
  if(event.key==='ArrowDown'){
   if(!rows.length)return;
   event.preventDefault();
   focusItem(rows[0]);
   return;
  }
  if(event.key==='ArrowUp'){
   if(!rows.length)return;
   event.preventDefault();
   focusItem(rows.at(-1));
   return;
  }
  if(event.key==='Enter'){
   if(typeof onSelectFirst==='function'&&onSelectFirst()){
    event.preventDefault();
   }
   return;
  }
  return;
 }

 const rowIndex=rows.indexOf(active);
 if(rowIndex<0)return;
 if(event.key==='ArrowDown'){
  event.preventDefault();
  focusItem(rows[(rowIndex+1)%rows.length]);
 }else if(event.key==='ArrowUp'){
  event.preventDefault();
  if(rowIndex===0&&searchInput)focusItem(searchInput);
  else focusItem(rows[(rowIndex+rows.length-1)%rows.length]);
 }else if(event.key==='Home'){
  event.preventDefault();
  focusItem(rows[0]);
 }else if(event.key==='End'){
  event.preventDefault();
  focusItem(rows.at(-1));
 }
}
