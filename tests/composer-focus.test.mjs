import test from 'node:test';
import assert from 'node:assert/strict';
import {focusComposerFromSurface} from '../src/composer.js';
import {
 composerFocusAction,
 createComposerPositionStore,
 hasBlockingOverlay,
 hasCollapsedSelection,
 hasNoFocusTarget,
 isComposerEligible,
 isDesktopFocusPointer,
 isTextInputTarget,
 shouldDefaultFocusComposer,
} from '../src/composer-focus.js';

function makeElement({
 tag='div',
 type=null,
 role=null,
 contentEditable=false,
 ariaDisabled=null,
 ariaReadOnly=null,
 connected=true,
 visible=true,
 hidden=false,
 inert=false,
 ancestors=[],
 doc=null,
}={}){
 const matchesSet=new Set([tag.toLowerCase()]);
 if(role)matchesSet.add(`[role="${role}"]`);
 if(contentEditable)matchesSet.add('[contenteditable]:not([contenteditable="false"])');
 const node={
  nodeType:1,
  tagName:tag.toUpperCase(),
  type,
  isConnected:connected,
  isContentEditable:contentEditable,
  ownerDocument:doc,
  getAttribute(name){
   if(name==='type')return type;
   if(name==='role')return role;
   if(name==='aria-disabled')return ariaDisabled;
   if(name==='aria-readonly')return ariaReadOnly;
   return null;
  },
  getClientRects(){return visible?[{}]:[];},
  contains(other){return other===node;},
  closest(selector){
   const parts=selector.split(',').map(s=>s.trim());
   const check=el=>{
    for(const part of parts){
     if(part==='[hidden]'&&el._hidden)return el;
     if(part==='[inert]'&&el._inert)return el;
     if(part==='[aria-hidden="true"]'&&el._ariaHidden)return el;
     if(part==='.a-composer-format'&&el._formatToolbar)return el;
     if(el._matches?.has(part))return el;
    }
    return null;
   };
   const self=check(node);
   if(self)return self;
   for(const anc of ancestors){
    const hit=check(anc);
    if(hit)return hit;
   }
   return null;
  },
  _hidden:hidden,
  _inert:inert,
  _matches:matchesSet,
 };
 return node;
}

function makeDoc({overlays=[]}={}){
 const body={nodeType:1,tagName:'BODY',isConnected:true,closest:()=>null};
 const doc={
  body,
  documentElement:{nodeType:1,tagName:'HTML',isConnected:true,closest:()=>null},
  activeElement:body,
  defaultView:{getComputedStyle:()=>({visibility:'visible',display:'block'})},
  querySelectorAll(){return overlays;},
 };
 return doc;
}

test('isTextInputTarget distinguishes text inputs from non-text controls',()=>{
 const doc=makeDoc();
 assert.equal(isTextInputTarget(makeElement({tag:'input',type:'text',doc})),true);
 assert.equal(isTextInputTarget(makeElement({tag:'input',type:'search',doc})),true);
 assert.equal(isTextInputTarget(makeElement({tag:'textarea',doc})),true);
 assert.equal(isTextInputTarget(makeElement({tag:'select',doc})),true);
 assert.equal(isTextInputTarget(makeElement({tag:'div',contentEditable:true,doc})),true);
 assert.equal(isTextInputTarget(makeElement({tag:'iframe',doc})),true);
 assert.equal(isTextInputTarget(makeElement({tag:'div',role:'combobox',doc})),true);

 assert.equal(isTextInputTarget(makeElement({tag:'button',doc})),false);
 assert.equal(isTextInputTarget(makeElement({tag:'input',type:'checkbox',doc})),false);
 assert.equal(isTextInputTarget(makeElement({tag:'input',type:'radio',doc})),false);
 assert.equal(isTextInputTarget(makeElement({tag:'input',type:'button',doc})),false);
 assert.equal(isTextInputTarget(makeElement({tag:'div',doc})),false);
});

test('composerFocusAction routes printable typing, keyboard paste, and unfocused Tab to eligible composer',()=>{
 const doc=makeDoc();
 const editor=makeElement({tag:'div',role:'textbox',contentEditable:true,doc});
 const button=makeElement({tag:'button',doc});

 // No focus target (body): Tab, typing, Mod+V, Shift+Insert, and document paste all route.
 assert.equal(composerFocusAction({type:'keydown',key:'Tab'},{editor,active:doc.body}),'tab');
 assert.equal(composerFocusAction({type:'keydown',key:'Tab',shiftKey:true},{editor,active:doc.body}),'tab');
 assert.equal(composerFocusAction({type:'keydown',key:'Tab'},{editor,active:doc.body,allowTabStart:false}),null);
 assert.equal(composerFocusAction({type:'keydown',key:'a'},{editor,active:doc.body}),'type');
 assert.equal(composerFocusAction({type:'keydown',key:'Dead'},{editor,active:doc.body}),'type');
 assert.equal(composerFocusAction({type:'keydown',key:'v',metaKey:true},{editor,active:doc.body}),'paste');
 assert.equal(composerFocusAction({type:'keydown',key:'V',ctrlKey:true,shiftKey:true},{editor,active:doc.body}),'paste');
 assert.equal(composerFocusAction({type:'keydown',key:'м',code:'KeyV',ctrlKey:true},{editor,active:doc.body}),'paste');
 assert.equal(composerFocusAction({type:'keydown',key:'М',code:'KeyV',ctrlKey:true,shiftKey:true},{editor,active:doc.body}),'paste');
 assert.equal(composerFocusAction({type:'keydown',key:'c',code:'KeyV',ctrlKey:true},{editor,active:doc.body}),null);
 assert.equal(composerFocusAction({type:'keydown',key:'k',code:'KeyV',ctrlKey:true},{editor,active:doc.body}),null);
 assert.equal(composerFocusAction({type:'keydown',key:'Insert',shiftKey:true},{editor,active:doc.body}),'paste');
 assert.equal(composerFocusAction({type:'paste',target:doc.body},{editor,active:doc.body}),'paste');

 // Focused button: Tab stays native; Space/Enter stay native; typing and paste route to composer.
 assert.equal(composerFocusAction({type:'keydown',key:'Tab'},{editor,active:button}),null);
 assert.equal(composerFocusAction({type:'keydown',key:' '},{editor,active:button}),null);
 assert.equal(composerFocusAction({type:'keydown',key:'Enter'},{editor,active:button}),null);
 assert.equal(composerFocusAction({type:'keydown',key:'h'},{editor,active:button}),'type');
 assert.equal(composerFocusAction({type:'keydown',key:'v',metaKey:true},{editor,active:button}),'paste');
 assert.equal(composerFocusAction({type:'paste',target:button},{editor,active:button}),'paste');

 // Non-paste shortcuts, navigation keys, composition, and defaultPrevented are never hijacked.
 assert.equal(composerFocusAction({type:'keydown',key:'c',metaKey:true},{editor,active:doc.body}),null);
 assert.equal(composerFocusAction({type:'keydown',key:'a',ctrlKey:true},{editor,active:doc.body}),null);
 assert.equal(composerFocusAction({type:'keydown',key:'1',altKey:true,shiftKey:true},{editor,active:doc.body}),null);
 assert.equal(composerFocusAction({type:'keydown',key:'Escape'},{editor,active:doc.body}),null);
 assert.equal(composerFocusAction({type:'keydown',key:'Backspace'},{editor,active:doc.body}),null);
 assert.equal(composerFocusAction({type:'keydown',key:' '},{editor,active:doc.body}),null);
 assert.equal(composerFocusAction({type:'keydown',key:'a',isComposing:true},{editor,active:doc.body}),null);
 assert.equal(composerFocusAction({type:'keydown',key:'a',defaultPrevented:true},{editor,active:doc.body}),null);
});

test('composerFocusAction never steals from other editable targets, formatting toolbar, overlays, or ineligible composer',()=>{
 const doc=makeDoc();
 const editor=makeElement({tag:'div',role:'textbox',contentEditable:true,doc});
 const searchInput=makeElement({tag:'input',type:'search',doc});
 const otherEditor=makeElement({tag:'div',contentEditable:true,doc});
 const formatButton=makeElement({tag:'button',ancestors:[{_formatToolbar:true}],doc});

 // Other text input or already inside editor/toolbar: never hijack.
 for(const active of [searchInput,otherEditor,editor,formatButton]){
  assert.equal(composerFocusAction({type:'keydown',key:'a'},{editor,active}),null);
  assert.equal(composerFocusAction({type:'keydown',key:'v',metaKey:true},{editor,active}),null);
  assert.equal(composerFocusAction({type:'paste',target:active},{editor,active}),null);
 }

 // pasteDisabled blocks paste while still allowing typing/Tab.
 assert.equal(composerFocusAction({type:'keydown',key:'v',metaKey:true},{editor,active:doc.body,pasteDisabled:true}),null);
 assert.equal(composerFocusAction({type:'paste',target:doc.body},{editor,active:doc.body,pasteDisabled:true}),null);
 assert.equal(composerFocusAction({type:'keydown',key:'a'},{editor,active:doc.body,pasteDisabled:true}),'type');
 assert.equal(composerFocusAction({type:'keydown',key:'Tab'},{editor,active:doc.body,pasteDisabled:true}),'tab');

 // Hidden / disabled / readOnly / invisible surface blocks everything.
 assert.equal(composerFocusAction({type:'keydown',key:'a'},{editor,active:doc.body,visible:false}),null);
 const disabledEditor=makeElement({tag:'div',contentEditable:true,ariaDisabled:'true',doc});
 assert.equal(isComposerEligible(disabledEditor),false);
 const readOnlyEditor=makeElement({tag:'div',contentEditable:true,ariaReadOnly:'true',doc});
 assert.equal(isComposerEligible(readOnlyEditor),false);

 // Visible dialog/menu overlay blocks everything.
 const dialog=makeElement({tag:'section',role:'dialog',visible:true,doc});
 const modalDoc=makeDoc({overlays:[dialog]});
 const modalEditor=makeElement({tag:'div',contentEditable:true,doc:modalDoc});
 assert.equal(hasBlockingOverlay(modalDoc),true);
 assert.equal(composerFocusAction({type:'keydown',key:'a'},{editor:modalEditor,active:modalDoc.body}),null);
 assert.equal(composerFocusAction({type:'keydown',key:'Tab'},{editor:modalEditor,active:modalDoc.body}),null);
});

test('createComposerPositionStore persists bounded per-chat scroll and selection geometry without text',()=>{
 const backing=new Map();
 const storage={
  getItem:k=>backing.has(k)?backing.get(k):null,
  setItem:(k,v)=>backing.set(k,v),
  removeItem:k=>backing.delete(k),
 };
 const store=createComposerPositionStore({storage:()=>storage,limit:2});
 assert.equal(store.read('chat-a'),null);

 assert.equal(store.write('chat-a',{scrollTop:120,anchor:45,head:45,docSize:50}),true);
 assert.equal(store.write('chat-b',{scrollTop:30,anchor:12,head:18,docSize:40}),true);
 assert.deepEqual(store.read('chat-a'),{scrollTop:120,anchor:45,head:45,docSize:50});
 assert.deepEqual(store.read('chat-b'),{scrollTop:30,anchor:12,head:18,docSize:40});

 // LRU limit evicts oldest entry.
 assert.equal(store.write('chat-c',{scrollTop:5,anchor:2,head:2,docSize:10}),true);
 assert.equal(store.read('chat-a'),null);
 assert.deepEqual(store.read('chat-b'),{scrollTop:30,anchor:12,head:18,docSize:40});
 assert.deepEqual(store.read('chat-c'),{scrollTop:5,anchor:2,head:2,docSize:10});

 // Fresh instance reloads persisted entries.
 const reloaded=createComposerPositionStore({storage:()=>storage,limit:2});
 assert.deepEqual(reloaded.read('chat-b'),{scrollTop:30,anchor:12,head:18,docSize:40});
 assert.equal(reloaded.clear('chat-b'),true);
 assert.equal(reloaded.read('chat-b'),null);
});

test('focusComposerFromSurface invokes custom focus callback to preserve ProseMirror selection',()=>{
 let domFocused=0,viewFocused=0,prevented=0;
 const editor={focus(){domFocused++;},getAttribute:()=>'false'};
 const target={nodeType:1,closest:()=>null};
 const event={button:0,target,preventDefault(){prevented++;}};
 assert.equal(focusComposerFromSurface(event,editor,()=>{viewFocused++;}),true);
 assert.equal(viewFocused,1);
 assert.equal(domFocused,0);
 assert.equal(prevented,1);
});

test('shouldDefaultFocusComposer focuses only on desktop with collapsed selection, no focus target, and eligible composer',()=>{
 const doc=makeDoc();
 doc.hidden=false;
 doc.hasFocus=()=>true;
 let collapsed=true,coarse=false;
 doc.defaultView={
  getComputedStyle:()=>({visibility:'visible',display:'block'}),
  getSelection:()=>({isCollapsed:collapsed}),
  matchMedia:()=>({matches:coarse}),
 };
 const editor=makeElement({tag:'div',role:'textbox',contentEditable:true,doc});
 const button=makeElement({tag:'button',doc});

 assert.equal(hasNoFocusTarget(doc.body,doc),true);
 assert.equal(hasNoFocusTarget(doc.documentElement,doc),true);
 assert.equal(hasNoFocusTarget(button,doc),false);
 assert.equal(hasCollapsedSelection(doc),true);
 assert.equal(isDesktopFocusPointer(doc.defaultView),true);
 assert.equal(shouldDefaultFocusComposer({editor,active:doc.body}),true);

 // Preserves focus on real controls, non-collapsed text selections, touch devices, tab wrapping, hidden/unfocused windows, and blocking overlays.
 assert.equal(shouldDefaultFocusComposer({editor,active:button}),false);
 assert.equal(shouldDefaultFocusComposer({editor,active:doc.body,tabWrapping:true}),false);
 assert.equal(shouldDefaultFocusComposer({editor,active:doc.body,visible:false}),false);
 collapsed=false;
 assert.equal(shouldDefaultFocusComposer({editor,active:doc.body}),false);
 collapsed=true;
 coarse=true;
 assert.equal(shouldDefaultFocusComposer({editor,active:doc.body}),false);
 coarse=false;
 doc.hidden=true;
 assert.equal(shouldDefaultFocusComposer({editor,active:doc.body}),false);
 doc.hidden=false;
 doc.hasFocus=()=>false;
 assert.equal(shouldDefaultFocusComposer({editor,active:doc.body}),false);
 doc.hasFocus=()=>true;
 const dialog=makeElement({tag:'section',role:'dialog',visible:true,doc});
 const modalDoc=makeDoc({overlays:[dialog]});
 modalDoc.defaultView=doc.defaultView;
 modalDoc.hasFocus=()=>true;
 const modalEditor=makeElement({tag:'div',contentEditable:true,doc:modalDoc});
 assert.equal(shouldDefaultFocusComposer({editor:modalEditor,active:modalDoc.body}),false);
});
