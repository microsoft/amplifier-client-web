import {viewStorage} from './view-storage.js';
import {isPasteKeyV} from './clipboard-paste.js';

const POSITION_STORAGE_KEY='amplifier.composerPosition.v1';
const NON_TEXT_INPUT_TYPES=new Set(['button','submit','reset','checkbox','radio','file','image','color','range']);
const BLOCKING_OVERLAY_SELECTOR='[role="dialog"], dialog[open], [aria-modal="true"], [role="menu"], [role="listbox"], .a-composer-options-panel, .a-model-popover, .a-composer-add-panel';
const TEXT_TARGET_SELECTOR='textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="searchbox"], [role="combobox"], [role="spinbutton"], [role="menu"], [role="listbox"], [role="tree"], iframe';

function asElement(node){
 if(!node)return null;
 return node.nodeType===3?node.parentElement:node;
}

export function isTextInputTarget(node){
 const el=asElement(node);
 if(!el||typeof el.closest!=='function')return false;
 if(el.isContentEditable)return true;
 if(el.closest(TEXT_TARGET_SELECTOR))return true;
 const input=el.closest('input');
 if(input){
  const type=String(input.getAttribute?.('type')??input.type??'text').toLowerCase();
  return !NON_TEXT_INPUT_TYPES.has(type);
 }
 return false;
}

function isNodeVisible(node){
 if(!node||!node.isConnected)return false;
 if(typeof node.closest==='function'&&node.closest('[hidden], [inert], [aria-hidden="true"]'))return false;
 if(typeof node.getClientRects==='function'&&!node.getClientRects().length)return false;
 const view=node.ownerDocument?.defaultView;
 const style=view?.getComputedStyle?.(node);
 if(style&&(style.visibility==='hidden'||style.visibility==='collapse'||style.display==='none'))return false;
 return true;
}

export function hasBlockingOverlay(doc){
 if(!doc?.querySelectorAll)return false;
 for(const node of doc.querySelectorAll(BLOCKING_OVERLAY_SELECTOR)){
  if(isNodeVisible(node))return true;
 }
 return false;
}

export function isComposerEligible(editor,{visible=true,allowPaste=false,pasteDisabled=false}={}){
 if(!visible||!editor||!isNodeVisible(editor))return false;
 if(editor.isContentEditable===false)return false;
 if(editor.getAttribute?.('aria-disabled')==='true'||editor.getAttribute?.('aria-readonly')==='true')return false;
 if(allowPaste&&pasteDisabled)return false;
 if(hasBlockingOverlay(editor.ownerDocument))return false;
 return true;
}

export function hasNoFocusTarget(active,doc){
 return !active||active.isConnected===false||active===doc?.body||active===doc?.documentElement;
}

export function hasCollapsedSelection(doc){
 const selection=doc?.defaultView?.getSelection?.();
 return !selection||selection.isCollapsed!==false;
}

export function isDesktopFocusPointer(win){
 if(!win?.matchMedia)return true;
 return !win.matchMedia('(hover: none), (pointer: coarse)').matches;
}

/** Decide whether an eligible desktop chat view should default focus into the
 * main composer when no meaningful control owns focus.
 */
export function shouldDefaultFocusComposer({editor,active,visible=true,desktop,hasFocus,hidden,tabWrapping=false,selectionCollapsed}={}){
 if(!editor||tabWrapping)return false;
 const doc=editor.ownerDocument;
 const win=doc?.defaultView;
 const isHidden=hidden??Boolean(doc?.hidden);
 const isFocused=hasFocus??(typeof doc?.hasFocus==='function'?doc.hasFocus():true);
 const isDesktop=desktop??isDesktopFocusPointer(win);
 const isCollapsed=selectionCollapsed??hasCollapsedSelection(doc);
 if(isHidden||!isFocused||!isDesktop||!isCollapsed)return false;
 const current=asElement(active??doc?.activeElement);
 if(!hasNoFocusTarget(current,doc))return false;
 return isComposerEligible(editor,{visible});
}

function isPasteKey(event){
 if(isPasteKeyV(event)&&((event.metaKey&&!event.ctrlKey&&(!event.altKey||event.shiftKey))||(event.ctrlKey&&!event.metaKey&&!event.altKey)))return true;
 if(event.key==='Insert'&&event.shiftKey&&!event.ctrlKey&&!event.metaKey&&!event.altKey)return true;
 return false;
}

function isPrintableTypingKey(event){
 if(event.ctrlKey||event.metaKey||event.altKey)return false;
 if(typeof event.key!=='string')return false;
 if(event.key==='Dead')return true;
 return event.key.length===1&&event.key!==' ';
}

/** Decide whether a document-level keydown or paste event should route focus/input
 * to the main composer. Pure helper so every guard is unit-testable.
 */
export function composerFocusAction(event,{editor,active,visible=true,pasteDisabled=false,allowTabStart=true}={}){
 if(!event||event.defaultPrevented||!editor)return null;
 const doc=editor.ownerDocument;
 const current=asElement(active??doc?.activeElement);
 const eventTarget=asElement(event.target);

 if(event.type==='paste'){
  if(editor.contains?.(eventTarget)||editor.contains?.(current))return null;
  if(eventTarget?.closest?.('.a-composer-format')||current?.closest?.('.a-composer-format'))return null;
  if(isTextInputTarget(eventTarget)||isTextInputTarget(current))return null;
  return isComposerEligible(editor,{visible,allowPaste:true,pasteDisabled})?'paste':null;
 }

 if(event.type!=='keydown')return null;
 if(event.isComposing||event.keyCode===229)return null;

 if(event.key==='Tab'&&!event.ctrlKey&&!event.altKey&&!event.metaKey){
  if(!allowTabStart||!hasNoFocusTarget(current,doc))return null;
  return isComposerEligible(editor,{visible})?'tab':null;
 }

 if(editor.contains?.(current)||current?.closest?.('.a-composer-format'))return null;
 if(isTextInputTarget(current))return null;

 if(isPasteKey(event)){
  return isComposerEligible(editor,{visible,allowPaste:true,pasteDisabled})?'paste':null;
 }

 if(isPrintableTypingKey(event)){
  return isComposerEligible(editor,{visible})?'type':null;
 }

 return null;
}

function normalizePosition(entry){
 if(!entry||typeof entry!=='object')return null;
 const scrollTop=Number(entry.scrollTop),anchor=Number(entry.anchor),head=Number(entry.head),docSize=Number(entry.docSize);
 if(!Number.isFinite(scrollTop)||scrollTop<0)return null;
 if(!Number.isInteger(anchor)||anchor<0||!Number.isInteger(head)||head<0)return null;
 if(!Number.isInteger(docSize)||docSize<0)return null;
 return {scrollTop,anchor,head,docSize};
}

/** Bounded per-chat composer scroll & caret position store.
 * Retains numeric geometry only (scrollTop, anchor, head, docSize) — never draft text.
 */
export function createComposerPositionStore({storage=()=>viewStorage,limit=64}={}){
 const rows=new Map();
 let loaded=false;

 const load=()=>{
  if(loaded)return;
  loaded=true;
  try{
   const saved=JSON.parse(storage()?.getItem(POSITION_STORAGE_KEY)||'null');
   if(!Array.isArray(saved))return;
   for(const pair of saved){
    if(!Array.isArray(pair)||typeof pair[0]!=='string')continue;
    const value=normalizePosition(pair[1]);
    if(value)rows.set(pair[0],value);
   }
   while(rows.size>limit)rows.delete(rows.keys().next().value);
  }catch{}
 };

 const persist=()=>{
  try{
   const target=storage();
   if(!target)return false;
   if(rows.size)target.setItem(POSITION_STORAGE_KEY,JSON.stringify([...rows.entries()]));
   else target.removeItem(POSITION_STORAGE_KEY);
   return true;
  }catch{return false;}
 };

 return {
  read(key){
   if(!key)return null;
   load();
   const value=rows.get(key);
   return value?{...value}:null;
  },
  write(key,entry){
   if(!key)return false;
   load();
   const value=normalizePosition(entry);
   if(!value)return false;
   const existing=rows.get(key);
   if(existing&&existing.scrollTop===value.scrollTop&&existing.anchor===value.anchor&&existing.head===value.head&&existing.docSize===value.docSize)return true;
   rows.delete(key);
   rows.set(key,value);
   while(rows.size>limit)rows.delete(rows.keys().next().value);
   return persist();
  },
  clear(key){
   if(!key)return false;
   load();
   if(!rows.delete(key))return false;
   return persist();
  },
 };
}
