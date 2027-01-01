import React,{useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Link,Bold,Italic,Code,Strikethrough,Lightbulb,X,IndentIncrease,IndentDecrease,Square,SquareCheck} from 'lucide-react';
import 'prosemirror-view/style/prosemirror.css';
import {EditorView} from 'prosemirror-view';
import {Selection,TextSelection} from 'prosemirror-state';
import {undo} from 'prosemirror-history';
import {composerState,composerMarkdown,composerDocument,composerSendDocument,insertQuote,pasteMarkdown,pastePlainText,isPlainPasteSelection,composerClipboard,composerFormat,composerListState,composerMarkAvailable,formatComposerBlock,setComposerLink,moveComposerBoundary,composerSelectionEditable,toggleComposerMark,indentComposerList,outdentComposerList,toggleComposerTask} from './markdown-composer.js';
import {composerReturnEvents,composingReturn} from './composer-return.js';
import {ComposerReturnHelp,useComposerReturn} from './composer-return-preference.jsx';
import {quoteNodeView,refreshQuoteControls} from './composer-quote-view.js';
import {clipboardPaste,isPlainPasteShortcut} from './clipboard-paste';
import {htmlToMarkdown} from './html-to-markdown';
import {resizeComposer,observeComposerLayout,observeComposerToolbar,focusComposerFromSurface,updateComposerOverflow} from './composer';
import './composer-formatting.css';
import {insertComposerSuggestion,replaceComposerDraft,restoreComposerDraft,docHasReferenceNodes} from './markdown-composer.js';
import {suggestionText,draftSuggestionText,suggestionEditorEmpty,plainSuggestionTab,plainSuggestionSpace,plainSuggestionDismiss,plainSuggestionSpaceInput} from './transcript-suggestion.js';
import './transcript-suggestion.css';

/** Persistent interactive lightbulb trigger for restoring, cycling, or drafting suggestions. */
export function SuggestionButton({button=null,onTrigger,onFocusEditor}){
 if(!button?.visible)return null;
 return <button
  type="button"
  className="a-suggestion-trigger"
  data-part="suggestion-trigger"
  data-pending={String(!!button.pending)}
  data-mode={button.mode||'suggest'}
  data-private="true"
  aria-label={button.label||'Suggest a message'}
  title={button.title||button.label||'Suggest a message'}
  aria-busy={button.pending||undefined}
  disabled={!!button.disabled}
  onMouseDown={event=>event.preventDefault()}
  onClick={()=>{
   onTrigger?.();
   if(!button.pending&&onFocusEditor&&!window.matchMedia?.('(pointer: coarse)')?.matches)onFocusEditor();
  }}
 ><Lightbulb/></button>;
}

const quoteCount=doc=>{let count=0;doc.forEach(node=>{if(node.type.name==='reference')count++;});return count;};
const hasNonTextAtom=doc=>{let found=false;doc.descendants(node=>{if(node.isAtom&&!node.isText&&node.type.name!=='hard_break'){found=true;return false;}});return found;};
const isEmptyDoc=doc=>doc.childCount===1&&doc.firstChild.type.name==='paragraph'&&doc.firstChild.content.size===0;
const textOffsetAt=(doc,pos)=>doc.textBetween(0,Math.max(0,Math.min(doc.content.size,pos)),'\n','\n').length;
function posFromTextOffset(doc,target){
 if(target<=0)return Selection.atStart(doc).head;
 const total=textOffsetAt(doc,doc.content.size);
 if(target>=total)return Selection.atEnd(doc).head;
 let lo=0,hi=doc.content.size;
 while(lo<hi){
  const mid=(lo+hi)>>1;
  if(textOffsetAt(doc,mid)<target)lo=mid+1;
  else hi=mid;
 }
 return lo;
}
function restoreComposerSelection(doc,saved){
 const anchor=posFromTextOffset(doc,saved.anchor);
 const head=posFromTextOffset(doc,saved.head);
 try{return TextSelection.between(doc.resolve(anchor),doc.resolve(head));}
 catch{return Selection.atEnd(doc);}
}

export function MarkdownComposer({value,document:documentValue,onChange,onSend,onFiles,onReveal,onQuoteRemoved,quoteApi,controlRef,positionStore,positionKey,disabled=false,readOnly=false,pasteDisabled=false,editorRef,returnHelpId:providedReturnHelpId,ariaLabel='Message Amplifier',suggestion=null,draftSuggestion=null,suggestionNotice=null,onSuggestionSupersede,onComposing}){
 const host=useRef(null),editor=useRef(null),latest=useRef(null),published=useRef(value),publishedDocument=useRef(documentValue);
 const toolbar=useRef(null),listBar=useRef(null),refresh=useRef(()=>{}),dismissed=useRef(null),toolbarFocusRequested=useRef(null);
 const pendingRestore=useRef(null),restoreFrame=useRef(null),applyingRestore=useRef(false),applySavedPosition=useRef(()=>{});
 const insertionMode=useRef('caret'),applyingDraftAccept=useRef(false),pendingComposingAction=useRef(null);
 const [draftUndo,setDraftUndo]=useState(null);
 const [inList,setInList]=useState(false);
 const composing=useRef(false),pendingSync=useRef(false),modifiedKeyDown=useRef(false),plainPasteUntil=useRef(0),previewId=useId(),suggestionHelpId=useId(),draftPreviewId=useId(),draftHelpId=useId(),suggestionPreview=useRef(null);
 const invalidateSuggestion=reason=>{latest.current.onSuggestionSupersede?.(reason)};
 const runAfterComposition=(view,action)=>{
  if(composing.current||view.composing){
   pendingComposingAction.current=action;
   view.dom.blur();
   return true;
  }
  return action();
 };
 const acceptSuggestion=candidate=>{
  const view=editor.current;
  if(!view||!candidate||composing.current||view.composing||latest.current.disabled||latest.current.readOnly)return false;
  if(!suggestionEditorEmpty(view.state.doc)||!suggestionText(candidate.text))return false;
  const inserted=insertComposerSuggestion(view,candidate.text);
  if(inserted)candidate.accept?.();
  return inserted;
 };
 const applyDraftSuggestionNow=candidate=>{
  const view=editor.current;
  if(!view||!candidate||composing.current||view.composing||latest.current.disabled||latest.current.readOnly)return false;
  if(!draftSuggestionText(candidate.text)||docHasReferenceNodes(view.state.doc))return false;
  const original=candidate.baseDraft;
  applyingDraftAccept.current=true;
  let replaced=false;
  try{
   replaced=replaceComposerDraft(view,candidate.text,original,published.current);
  }finally{
   applyingDraftAccept.current=false;
  }
  if(replaced){
   const applied=composerMarkdown(view.state.doc);
   candidate.accept?.();
   setDraftUndo({original,applied,edited:false});
  }
  return replaced;
 };
 const acceptDraftSuggestion=(candidate,{allowCommitComposition=false}={})=>{
  const view=editor.current;
  if(!view||!candidate||latest.current.disabled||latest.current.readOnly)return false;
  if(allowCommitComposition&&(composing.current||view.composing))return runAfterComposition(view,()=>applyDraftSuggestionNow(candidate));
  return applyDraftSuggestionNow(candidate);
 };
 const undoDraftSuggestionNow=saved=>{
  const view=editor.current;
  if(!view||!saved||composing.current||view.composing||latest.current.disabled||latest.current.readOnly)return false;
  let ok=false;
  if(!saved.edited&&published.current===saved.applied){
   ok=undo(view.state,view.dispatch);
   if(ok)view.focus();
  }else{
   ok=restoreComposerDraft(view,saved.original);
  }
  if(ok)setDraftUndo(null);
  return ok;
 };
 const undoDraftSuggestion=()=>{
  const view=editor.current,saved=draftUndo;
  if(!view||!saved||latest.current.disabled||latest.current.readOnly)return false;
  return runAfterComposition(view,()=>undoDraftSuggestionNow(saved));
 };
 const {mode:returnMode}=useComposerReturn(),ownReturnHelpId=useId(),returnHelpId=providedReturnHelpId??ownReturnHelpId;
 const [coarsePointer,setCoarsePointer]=useState(()=>{try{return !!window.matchMedia?.('(pointer: coarse)')?.matches;}catch{return false;}});
 useEffect(()=>{
  let media;
  try{media=window.matchMedia?.('(pointer: coarse)');}catch{return;}
  if(!media)return;
  const sync=()=>setCoarsePointer(!!media.matches);
  sync();
  media.addEventListener?.('change',sync);
  return()=>media.removeEventListener?.('change',sync);
 },[]);
 const [selection,setSelection]=useState(null),[caretList,setCaretList]=useState(null),[linkOpen,setLinkOpen]=useState(false),[link,setLink]=useState(''),[linkError,setLinkError]=useState('');
 useLayoutEffect(()=>{
  if(selection&&toolbar.current)return observeComposerToolbar(toolbar.current,selection);
 },[selection,linkOpen,linkError]);
 useLayoutEffect(()=>{
  if(coarsePointer&&caretList&&!selection&&!disabled&&!readOnly&&listBar.current)return observeComposerToolbar(listBar.current,caretList);
 },[coarsePointer,caretList,selection,disabled,readOnly]);
 useLayoutEffect(()=>{
  const request=toolbarFocusRequested.current,view=editor.current;
  if(!selection||!request)return;
  toolbarFocusRequested.current=null;
  if(view?.hasFocus()&&request.doc===view.state.doc&&request.from===view.state.selection.from&&request.to===view.state.selection.to)toolbar.current?.querySelector('button:not(:disabled),select')?.focus();
 },[selection]);
 const openLink=()=>{
  const view=editor.current;if(!view||view.state.selection.empty||!composerMarkAvailable(view.state,'link'))return;
  let href='';view.state.doc.nodesBetween(view.state.selection.from,view.state.selection.to,node=>{const mark=node.marks.find(mark=>mark.type.name==='link');if(mark)href=mark.attrs.href;});
  setLink(href);setLinkError('');setLinkOpen(true);
 };
 latest.current={value,documentValue,onChange,onSend,onFiles,onReveal,onQuoteRemoved,disabled,readOnly,pasteDisabled,returnMode,suggestion,draftSuggestion,onSuggestionSupersede,onComposing,coarsePointer,positionStore,positionKey};
 useLayoutEffect(()=>{
  const editable=()=>!latest.current.disabled&&!latest.current.readOnly;
  const returnEvents=composerReturnEvents({editable,mode:()=>latest.current.returnMode,onSend:()=>latest.current.onSend()});
  const cancelRestoreFrame=()=>{if(restoreFrame.current!==null){cancelAnimationFrame(restoreFrame.current);restoreFrame.current=null;}};
  const savePosition=target=>{
   if(applyingRestore.current||pendingRestore.current||restoreFrame.current!==null)return;
   const store=latest.current.positionStore,key=latest.current.positionKey;
   if(!store||!key)return;
   if(isEmptyDoc(target.state.doc)&&target.dom.scrollTop===0)return;
   store.write(key,{
    scrollTop:target.dom.scrollTop,
    anchor:textOffsetAt(target.state.doc,target.state.selection.anchor),
    head:textOffsetAt(target.state.doc,target.state.selection.head),
    docSize:target.state.doc.content.size,
   });
  };
  const applyPaste=(target,clipboardData,options={})=>{
   if(!editable()||latest.current.pasteDisabled||!clipboardData)return false;
   const armedPlain=Date.now()<=plainPasteUntil.current;
   plainPasteUntil.current=0;
   const requestedPlain=Boolean(options?.plainText||armedPlain);
   const caretPlain=isPlainPasteSelection(target.state);
   const paste=clipboardPaste(clipboardData,{plainText:requestedPlain||caretPlain});
   invalidateSuggestion(paste.files.length?'attachments':'editor-input');
   if(paste.text){
    if(requestedPlain||caretPlain)pastePlainText(target,paste.text);
    else pasteMarkdown(target,paste.text);
   }
   if(paste.files.length)latest.current.onFiles(paste.files);
   latest.current.onSuggestionSupersede?.('editor-input-end');
   return true;
  };
  const view=new EditorView(host.current,{
   state:composerState(latest.current.value,documentValue),editable,clipboardTextSerializer:composerClipboard,
   nodeViews:{reference:(node,view,getPos)=>quoteNodeView(node,view,getPos,()=>latest.current)},
   // Disable OS inline writing suggestions: WebKit mutates contenteditable text
   // nodes with private InlinePrediction markers that ProseMirror's DOMObserver
   // cannot tell apart from real edits, committing predicted suffixes after the caret.
   attributes:{role:'textbox','aria-label':ariaLabel,'aria-multiline':'true','aria-describedby':returnHelpId,enterkeyhint:'enter','data-action':'view.update','data-private':'true','data-view-label':ariaLabel,class:'a-markdown-composer',spellcheck:'true',writingsuggestions:'false'},
   dispatchTransaction(transaction){
    cancelRestoreFrame();
    pendingRestore.current=null;
    const before=view.state.doc;view.updateState(view.state.apply(transaction));
    if(transaction.docChanged){
     if(!applyingDraftAccept.current){
      if(isEmptyDoc(view.state.doc))setDraftUndo(null);
      else setDraftUndo(prev=>prev&&!prev.edited?{...prev,edited:true}:prev);
     }
     invalidateSuggestion('editor-change');published.current=composerMarkdown(view.state.doc);publishedDocument.current=composerDocument(view.state.doc,!!publishedDocument.current);latest.current.onChange(published.current,publishedDocument.current);
     // The Remove quote control, keyboard deletion and undo all land here; report how many remain.
     const left=quoteCount(view.state.doc);if(left<quoteCount(before))latest.current.onQuoteRemoved?.(left);}
    refreshQuoteControls(view);
    const empty=isEmptyDoc(view.state.doc);
    view.dom.dataset.empty=String(empty);
    resizeComposer(view.dom);
    if(transaction.docChanged&&empty)latest.current.positionStore?.clear(latest.current.positionKey);
    else savePosition(view);
    refresh.current();
   },
   handleKeyDown(view,event){
    if(!editable()||composingReturn(view,event))return false;
    if(!(event.altKey&&event.key==='F10'))toolbarFocusRequested.current=null;
    const candidate=latest.current.suggestion;
    if(candidate&&suggestionEditorEmpty(view.state.doc)&&suggestionText(candidate.text)){
     if((plainSuggestionTab(event)||(latest.current.coarsePointer&&plainSuggestionSpace(event)))&&view.hasFocus()&&acceptSuggestion(candidate)){event.preventDefault();return true}
     if(plainSuggestionDismiss(event)){event.preventDefault();candidate.dismiss?.();invalidateSuggestion('dismiss');return true}
     if(event.repeat&&(event.key==='Backspace'||event.key==='Delete'||event.key==='Escape')&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!event.shiftKey&&!event.isComposing){event.preventDefault();return true}
    }
    const draftCandidate=latest.current.draftSuggestion;
    if(draftCandidate&&!suggestionEditorEmpty(view.state.doc)&&!docHasReferenceNodes(view.state.doc)&&draftSuggestionText(draftCandidate.text)&&published.current===draftCandidate.baseDraft){
     if(plainSuggestionTab(event)&&view.hasFocus()&&view.state.selection.empty&&!composerListState(view.state).inList&&acceptDraftSuggestion(draftCandidate)){event.preventDefault();return true}
     if(latest.current.coarsePointer&&plainSuggestionSpace(event)&&view.hasFocus()&&acceptDraftSuggestion(draftCandidate)){event.preventDefault();return true}
     if(!event.repeat&&event.key==='Escape'&&!event.shiftKey&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!event.isComposing&&event.keyCode!==229&&event.cancelable!==false){event.preventDefault();draftCandidate.dismiss?.();return true}
    }
    if(moveComposerBoundary(view,event)){event.preventDefault();return true;}
    if(event.key==='Escape'&&!view.state.selection.empty){dismissed.current=view.state.selection.from+':'+view.state.selection.to;setSelection(null);setLinkOpen(false);return true;}
    if(event.altKey&&event.key==='F10'){
     if(!view.state.selection.empty){
      event.preventDefault();toolbarFocusRequested.current={doc:view.state.doc,from:view.state.selection.from,to:view.state.selection.to};refresh.current();return true;
     }
     if(latest.current.coarsePointer&&listBar.current){
      event.preventDefault();listBar.current.querySelector('button:not(:disabled)')?.focus();return true;
     }
    }
    if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k'&&!view.state.selection.empty){event.preventDefault();openLink();return true;}
    // PM admits exact DOM relays after its composition guard/flush. Other Enter
    // commands synthesized by native reconciliation are always editing-only.
    if(returnEvents.keyDown(view,event))return true;
    return false;
   },
   handleDOMEvents:{
    // Let the browser/IME commit composition, but do not run later editor
    // keymaps (whose Enter binding would otherwise split a paragraph).
    // DOM handlers do not prevent the native default merely by returning true.
    keydown(view,event){
     modifiedKeyDown.current=!!(event.ctrlKey||event.metaKey||event.altKey);
     const key=event.key?.toLowerCase?.()||'';
     if(isPlainPasteShortcut(event))plainPasteUntil.current=Date.now()+1000;
     else if(key&&key!=='shift'&&key!=='control'&&key!=='meta'&&key!=='alt')plainPasteUntil.current=0;
     return returnEvents.observeKeyDown(view,event);
    },
    beforeinput(view,event){
     if(latest.current.coarsePointer&&!modifiedKeyDown.current&&plainSuggestionSpaceInput(event)&&view.hasFocus()){
      if(acceptSuggestion(latest.current.suggestion)){
       event.preventDefault();
       return true;
      }
      if(acceptDraftSuggestion(latest.current.draftSuggestion)){
       event.preventDefault();
       return true;
      }
     }
     invalidateSuggestion('editor-input');
     // Bare editing events are never consent to send, even on desktop.
     return returnEvents.beforeInput(view,event);
    },
    keyup(view,event){modifiedKeyDown.current=false;view.domObserver?.flush?.();savePosition(view);returnEvents.release(view,event);latest.current.onSuggestionSupersede?.('editor-input-end');return false},
    input(view,event){modifiedKeyDown.current=false;returnEvents.release(view,event);latest.current.onSuggestionSupersede?.('editor-input-end');return false},
    blur(view,event){modifiedKeyDown.current=false;plainPasteUntil.current=0;view.domObserver?.flush?.();savePosition(view);if(!toolbar.current?.contains(event.relatedTarget)&&!listBar.current?.contains(event.relatedTarget))setCaretList(null);latest.current.onSuggestionSupersede?.('editor-input-end');return returnEvents.release(view,event);},
    compositionstart(){modifiedKeyDown.current=false;returnEvents.release();composing.current=true;latest.current.onComposing?.(true);invalidateSuggestion('composition-start');return false},
    compositionend(view){
     composing.current=false;
     latest.current.onComposing?.(false);
     const queued=pendingComposingAction.current;
     if(queued){
      pendingComposingAction.current=null;
      setTimeout(()=>queued(),0);
     }else if(pendingSync.current){
      // Only reconcile when the controlled sync effect actually skipped an update
      // while IME was composing (for example, tapping Send on Android Gboard).
      setTimeout(()=>{
       if(!alive||view.composing||!pendingSync.current)return;
       pendingSync.current=false;
       const nextValue=latest.current.value,nextDoc=latest.current.documentValue;
       if(nextValue!==published.current||JSON.stringify(nextDoc??null)!==JSON.stringify(publishedDocument.current??null)){
        setDraftUndo(null);
        published.current=nextValue;publishedDocument.current=nextDoc;
        view.updateState(composerState(nextValue,nextDoc));refreshQuoteControls(view);
        view.dom.dataset.empty=String(!nextValue);
        if(isEmptyDoc(view.state.doc))latest.current.positionStore?.clear(latest.current.positionKey);
        resizeComposer(view.dom);refresh.current();
       }
      },0);
     }
     return false;
    },
    contextmenu(){
     // Keep native copy/paste/spelling. Our same selection toolbar remains
     // available after the native menu closes; Alt+F10 focuses it directly.
     refresh.current();return false;
    },
    paste(view,event){
     if(!editable()||latest.current.pasteDisabled){event.preventDefault();return true;}
     event.preventDefault();
     applyPaste(view,event.clipboardData);
     return true;
    },
    drop(view,event){
     if(!editable()||latest.current.pasteDisabled){event.preventDefault();return true;}
     invalidateSuggestion(event.dataTransfer?.files.length?'attachments':'editor-input');
     if(event.dataTransfer?.files.length){event.preventDefault();event.stopPropagation();latest.current.onFiles([...event.dataTransfer.files]);return true;}
     // External text drops follow the same plain-text/Markdown policy as paste.
     if(!view.dragging&&event.dataTransfer?.getData('text/plain')){
      event.preventDefault();
      const plain=event.dataTransfer.getData('text/plain');
      if(isPlainPasteSelection(view.state))pastePlainText(view,plain);
      else pasteMarkdown(view,plain);
      latest.current.onSuggestionSupersede?.('editor-input-end');
      return true;
     }
     if(!view.dragging&&event.dataTransfer?.getData('text/html')){
      // Always consume HTML-only drops so ProseMirror never falls through to raw HTML parsing.
      event.preventDefault();
      const converted=htmlToMarkdown(event.dataTransfer.getData('text/html'));
      if(converted){
       if(isPlainPasteSelection(view.state))pastePlainText(view,converted);
       else pasteMarkdown(view,converted);
      }
      latest.current.onSuggestionSupersede?.('editor-input-end');
      return true;
     }
     latest.current.onSuggestionSupersede?.('editor-input-end');
     return false;
    },
   },
  });
  editor.current=view;editorRef.current=view.dom;
  let alive=true,usedCaret=false;
  const remember=()=>{usedCaret=true;};
  view.dom.addEventListener('focus',remember);
  const restore=(target,saved)=>{
   cancelRestoreFrame();
   applyingRestore.current=true;
   try{
    const nextSelection=restoreComposerSelection(target.state.doc,saved);
    if(!nextSelection.eq(target.state.selection))target.updateState(target.state.apply(target.state.tr.setSelection(nextSelection)));
    resizeComposer(target.dom,{revealCaret:false});
    target.dom.scrollTop=saved.scrollTop;
    updateComposerOverflow(target.dom);
    restoreFrame.current=requestAnimationFrame(()=>{
     restoreFrame.current=null;
     if(!alive)return;
     applyingRestore.current=true;
     try{
      target.dom.scrollTop=saved.scrollTop;
      updateComposerOverflow(target.dom);
     }finally{applyingRestore.current=false;}
    });
   }finally{applyingRestore.current=false;}
  };
  applySavedPosition.current=restore;
  const userInteract=()=>{cancelRestoreFrame();pendingRestore.current=null;};
  const onScroll=()=>{if(!applyingRestore.current&&restoreFrame.current===null){pendingRestore.current=null;savePosition(view);}};
  view.dom.addEventListener('scroll',onScroll,{passive:true});
  view.dom.addEventListener('wheel',userInteract,{passive:true});
  view.dom.addEventListener('pointerdown',userInteract,{passive:true});
  view.dom.addEventListener('keydown',userInteract);
  if(controlRef)controlRef.current={
   focus:()=>{if(!alive||!editable())return false;view.focus();return true;},
   focusEnd:({newLine=false}={})=>{
    if(!alive||!editable())return false;
    let transaction=view.state.tr;
    // Typing after an added quotation must not continue inside it.
    if(newLine&&transaction.doc.lastChild?.type.name!=='paragraph')transaction=transaction.insert(transaction.doc.content.size,view.state.schema.nodes.paragraph.create());
    view.dispatch(transaction.setSelection(Selection.atEnd(transaction.doc)).scrollIntoView());view.focus();return true;
   },
   armPlainPaste:(active=true)=>{if(!alive)return false;plainPasteUntil.current=active?Date.now()+1000:0;return true;},
   paste:(clipboardData,options)=>{if(!alive)return false;return applyPaste(view,clipboardData,options);},
   flush:({commitComposition=false}={})=>{
    if(!alive)return null;
    const wasComposing=composing.current||view.composing;
    if(commitComposition&&wasComposing)view.dom.blur();
    view.domObserver?.forceFlush?.();
    view.domObserver?.flush?.();
    let text=composerMarkdown(view.state.doc);
    const docSnapshot=composerSendDocument(view.state.doc,!!publishedDocument.current);
    if(commitComposition&&(wasComposing||composing.current||view.composing)&&!hasNonTextAtom(view.state.doc)){
     const domRaw=String(view.dom.textContent??'').replace(/\u200b/g,'');
     const docRaw=view.state.doc.textContent;
     if(domRaw!==docRaw){
      const domText=String(view.dom.innerText??view.dom.textContent??'').replace(/\u200b/g,'').replace(/\r\n?/g,'\n').replace(/\n+$/,'');
      if(docRaw==='')text=domText;
      else if(domRaw.startsWith(docRaw))text=text+domRaw.slice(docRaw.length);
      else if(text===docRaw)text=domText;
     }
    }
    return {text,document:docSnapshot};
   },
  };
  if(quoteApi)quoteApi.current={
   capture:()=>({doc:view.state.doc,mode:insertionMode.current,pos:usedCaret&&insertionMode.current==='caret'?view.state.selection.to:view.state.doc.content.size}),
   insert:(quote,target)=>{if(!alive||!editable())throw Error('The composer changed. Add the quote again.');insertQuote(view,quote,target);usedCaret=true;},
   document:()=>composerSendDocument(view.state.doc,!!publishedDocument.current),
   append:text=>{if(!alive||!editable()||view.composing)throw Error('Finish the current edit before dictating.');if(text)view.dispatch(view.state.tr.insertText(text,view.state.doc.content.size-1));},
  };
  refreshQuoteControls(view);
  let frame;
  const update=()=>{
   const {from,to,empty}=view.state.selection,key=from+':'+to;
   const focused=view.hasFocus()||toolbar.current?.contains(document.activeElement)||listBar.current?.contains(document.activeElement);
   const listState=editable()&&focused&&empty?composerListState(view.state):null;
   setInList(!!listState?.inList);
   const list=latest.current.coarsePointer?listState:null;
   let nextCaret=null;
   if(list?.inList){
    const anchor=(view.dom.closest('.a-composer')||view.dom).getBoundingClientRect();
    let anchorTop=anchor.top;
    // Stay clear of the transcript's floating "End & follow" / "N questions waiting" button.
    const jump=view.dom.closest('.a-conversation')?.querySelector('.a-chat-jump');
    if(jump){
     const j=jump.getBoundingClientRect();
     if(j.width>0&&j.height>0&&j.bottom>=anchor.top-80&&j.top<anchorTop)anchorTop=j.top;
    }
    nextCaret={...list,left:Math.round(Math.max(anchor.left,8)),top:Math.round(anchorTop-52),anchorTop:Math.round(anchorTop),anchorBottom:Math.round(anchor.bottom),gap:6};
   }
   setCaretList(prev=>{
    if(!prev&&!nextCaret)return prev;
    if(prev&&nextCaret&&prev.inList===nextCaret.inList&&prev.canIndent===nextCaret.canIndent&&prev.canOutdent===nextCaret.canOutdent&&prev.isTask===nextCaret.isTask&&prev.checked===nextCaret.checked&&prev.left===nextCaret.left&&prev.anchorTop===nextCaret.anchorTop&&prev.anchorBottom===nextCaret.anchorBottom)return prev;
    return nextCaret;
   });
   if(empty||!editable()||!focused||!composerSelectionEditable(view.state)||dismissed.current===key){toolbarFocusRequested.current=null;setSelection(null);if(empty||!focused)setLinkOpen(false);return;}
   const a=view.coordsAtPos(from),b=view.coordsAtPos(to),bounds=view.dom.getBoundingClientRect();
   if(b.bottom<bounds.top||a.top>bounds.bottom){toolbarFocusRequested.current=null;setSelection(null);return;}
   const anchorTop=Math.max(a.top,bounds.top),anchorBottom=Math.min(b.bottom,bounds.bottom);
   setSelection({...composerFormat(view.state),left:Math.max(a.left,bounds.left),top:anchorTop-52,anchorTop,anchorBottom,gap:8});
  };
  const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(update);};
  const cancelToolbarFocus=event=>{if(event.type==='pointerdown'||!(event.altKey&&event.key==='F10'))toolbarFocusRequested.current=null;};
  refresh.current=()=>{dismissed.current=null;schedule();};
  const resizeObserver=new ResizeObserver(schedule);resizeObserver.observe(view.dom);
  const viewportNode=view.dom.closest('.a-conversation')?.querySelector('.a-transcript-viewport');
  const viewportObserver=viewportNode?new MutationObserver(schedule):null;
  viewportObserver?.observe(viewportNode,{childList:true});
  const onSelectionChange=()=>{if(view.hasFocus()){view.domObserver?.flush?.();savePosition(view);}};
  document.addEventListener('selectionchange',schedule);document.addEventListener('selectionchange',onSelectionChange);document.addEventListener('focusin',schedule);
  document.addEventListener('pointerdown',cancelToolbarFocus,true);document.addEventListener('keydown',cancelToolbarFocus,true);
  window.addEventListener('resize',schedule);window.addEventListener('scroll',schedule,true);
  view.dom.dataset.empty=String(!latest.current.value);
  const initialSaved=latest.current.positionStore?.read(latest.current.positionKey);
  const placeAtEnd=target=>{
   const end=Selection.atEnd(target.state.doc);
   if(!end.eq(target.state.selection))target.updateState(target.state.apply(target.state.tr.setSelection(end)));
  };
  if(initialSaved){
   pendingRestore.current=initialSaved;
   if(!isEmptyDoc(view.state.doc)||initialSaved.docSize<=2)restore(view,initialSaved);
   else resizeComposer(view.dom);
  }else{
   if(latest.current.positionStore&&!isEmptyDoc(view.state.doc))placeAtEnd(view);
   resizeComposer(view.dom);
  }
  const stopLayout=observeComposerLayout(view.dom);
  return()=>{alive=false;pendingComposingAction.current=null;pendingSync.current=false;const settling=restoreFrame.current!==null;cancelRestoreFrame();if(!settling)savePosition(view);pendingRestore.current=null;applySavedPosition.current=()=>{};latest.current.onComposing?.(false);toolbarFocusRequested.current=null;stopLayout();view.dom.removeEventListener('focus',remember);view.dom.removeEventListener('scroll',onScroll);view.dom.removeEventListener('wheel',userInteract);view.dom.removeEventListener('pointerdown',userInteract);view.dom.removeEventListener('keydown',userInteract);if(controlRef)controlRef.current=null;if(quoteApi)quoteApi.current=null;resizeObserver.disconnect();viewportObserver?.disconnect();cancelAnimationFrame(frame);refresh.current=()=>{};document.removeEventListener('selectionchange',schedule);document.removeEventListener('selectionchange',onSelectionChange);document.removeEventListener('focusin',schedule);document.removeEventListener('pointerdown',cancelToolbarFocus,true);document.removeEventListener('keydown',cancelToolbarFocus,true);window.removeEventListener('resize',schedule);window.removeEventListener('scroll',schedule,true);view.destroy();editor.current=null;if(editorRef.current===view.dom)editorRef.current=null;};
 },[]);
 const ghost=suggestion&&!disabled&&!readOnly&&!composing.current&&(editor.current?suggestionEditorEmpty(editor.current.state.doc):!value)&&suggestionText(suggestion.text)?suggestion:null;
 // Do not hide draftPreview during IME composition (Android Gboard keeps the last word composing).
 const draftPreview=draftSuggestion&&!disabled&&!readOnly&&!(editor.current?suggestionEditorEmpty(editor.current.state.doc):!value)&&!(editor.current?docHasReferenceNodes(editor.current.state.doc):documentValue?.segments?.some(part=>part.type==='quote'))&&value===draftSuggestion.baseDraft&&draftSuggestionText(draftSuggestion.text)?draftSuggestion:null;
 const draftShortcut=coarsePointer?'Space':(!inList&&!selection?'Tab':null);
 const draftUndoEdited=!!(draftUndo&&(draftUndo.edited||value!==draftUndo.applied));
 const describedBy=[returnHelpId,ghost?suggestionHelpId:null,draftPreview?draftHelpId:null].filter(Boolean).join(' ');
 useLayoutEffect(()=>{
  const view=editor.current;if(!view)return;
  if(disabled||readOnly)invalidateSuggestion('editor-uneditable');
  view.setProps({editable:()=>!disabled&&!readOnly,attributes:{...view.props.attributes,'aria-describedby':describedBy,'aria-label':ariaLabel,'data-view-label':ariaLabel}});
  view.dom.setAttribute('aria-disabled',String(disabled));view.dom.setAttribute('aria-readonly',String(readOnly));view.dom.setAttribute('aria-busy',String(readOnly));
  refresh.current();
 },[disabled,readOnly,returnHelpId,ariaLabel]);
 useLayoutEffect(()=>{
  const view=editor.current;if(!view)return;
  view.setProps({attributes:{...view.props.attributes,'aria-describedby':describedBy}});
 },[describedBy]);
 useLayoutEffect(()=>{
  const view=editor.current;if(!view)return;
  const changed=value!==published.current||JSON.stringify(documentValue??null)!==JSON.stringify(publishedDocument.current??null);
  if(!changed){pendingSync.current=false;return;}
  if(view.composing||composing.current){pendingSync.current=true;return;}
  pendingSync.current=false;
  // Do not rebuild selection or undo history for our own autosave echoes.
  setDraftUndo(null);
  published.current=value;publishedDocument.current=documentValue;view.updateState(composerState(value,documentValue));refreshQuoteControls(view);
  view.dom.dataset.empty=String(!value);
  if(pendingRestore.current&&(!isEmptyDoc(view.state.doc)||pendingRestore.current.docSize<=2)){
   applySavedPosition.current(view,pendingRestore.current);
  }else{
   if(isEmptyDoc(view.state.doc)&&!pendingRestore.current)latest.current.positionStore?.clear(latest.current.positionKey);
   else if(latest.current.positionStore&&!isEmptyDoc(view.state.doc)){
    const end=Selection.atEnd(view.state.doc);
    if(!end.eq(view.state.selection))view.updateState(view.state.apply(view.state.tr.setSelection(end)));
   }
   resizeComposer(view.dom);
  }
  refresh.current();
 },[value,documentValue]);
 const dismiss=()=>{const view=editor.current;dismissed.current=view.state.selection.from+':'+view.state.selection.to;setSelection(null);setLinkOpen(false);view.focus();};
 const mark=name=>toggleComposerMark(editor.current,name);
 return <>{draftPreview&&<div className="a-draft-suggestion-preview" data-part="draft-suggestion-preview" data-private="true" role="region" aria-label="Suggested message"><div className="a-draft-suggestion-body" id={draftPreviewId}>{draftPreview.text}</div><div className="a-draft-suggestion-actions"><button type="button" className="a-draft-suggestion-accept" aria-label="Use suggested message" aria-describedby={draftPreviewId} aria-keyshortcuts={draftShortcut||undefined} onMouseDown={event=>event.preventDefault()} onClick={()=>acceptDraftSuggestion(draftPreview,{allowCommitComposition:true})}><span>Use</span>{draftShortcut&&<kbd>{draftShortcut}</kbd>}</button><button type="button" className="a-draft-suggestion-dismiss" aria-label="Dismiss suggested message" title="Dismiss (Esc)" onMouseDown={event=>event.preventDefault()} onClick={()=>{draftPreview.dismiss?.();editor.current?.focus();}}><X/></button></div></div>}{draftUndo&&!draftPreview&&!disabled&&!readOnly&&<div className="a-draft-suggestion-undo" data-part="draft-suggestion-undo" data-private="true"><span>{draftUndoEdited?'Draft replaced':'Suggestion applied'}</span><button type="button" onMouseDown={event=>event.preventDefault()} onClick={undoDraftSuggestion}>{draftUndoEdited?'Restore my draft':'Undo'}</button></div>}{suggestionNotice&&<p className="a-suggestion-notice" data-part="suggestion-notice" data-private="true" role="status">{suggestionNotice}</p>}<div className="a-suggestion-editor" data-suggestion-visible={!!ghost} onMouseDown={event=>focusComposerFromSurface(event,editor.current?.dom,()=>editor.current?.focus())}><div className="a-markdown-composer-host" ref={host}/>{ghost&&<div className="a-composer-suggestion" data-private="true" ref={suggestionPreview}><span className="a-composer-suggestion-text" id={previewId}>{ghost.text}</span><span className="a-composer-suggestion-controls"><button type="button" className="a-composer-suggestion-accept" aria-label="Use suggested message" aria-describedby={previewId} aria-keyshortcuts={coarsePointer?'Space':'Tab'} onMouseDown={event=>event.preventDefault()} onClick={()=>acceptSuggestion(ghost)}><kbd>{coarsePointer?'Space':'Tab'}</kbd></button><button type="button" className="a-composer-suggestion-dismiss" aria-label="Dismiss suggested message" title="Dismiss (Esc)" onMouseDown={event=>event.preventDefault()} onClick={()=>{ghost.dismiss?.();invalidateSuggestion('dismiss');editor.current?.focus();}}><X/></button></span></div>}</div>{ghost&&<span className="a-sr-only" id={suggestionHelpId} data-private="true">{`Suggested message: ${ghost.text}. Press ${coarsePointer?'Space':'Tab'} to use.`}</span>}{draftPreview&&<span className="a-sr-only" id={draftHelpId} data-private="true">{draftShortcut?`Suggested message ready. Press ${draftShortcut} to use or Escape to dismiss.`:'Suggested message ready. Activate Use to apply or Escape to dismiss.'}</span>}<span className="a-sr-only" data-private="true" role="status" aria-live="polite" aria-atomic="true">{draftPreview?'Suggested message ready.':''}</span>{providedReturnHelpId==null&&<ComposerReturnHelp id={returnHelpId}/>}{documentValue?.segments?.some(part=>part.type==='quote')&&<label className="a-caption">Add quotes <select aria-label="Quote insertion" defaultValue="caret" onChange={event=>{insertionMode.current=event.target.value;}}><option value="caret">At remembered caret</option><option value="append">At end</option></select></label>}{coarsePointer&&caretList&&!selection&&!disabled&&!readOnly&&host.current&&createPortal(
  <div ref={listBar} role="toolbar" aria-label="List controls" className="a-composer-list-bar" style={{left:caretList.left,top:caretList.top}} onMouseDown={e=>e.preventDefault()} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();editor.current?.focus();}}}>
   <button type="button" aria-label="Outdent list item" disabled={!caretList.canOutdent} onClick={()=>outdentComposerList(editor.current)}><IndentDecrease size={18}/><span>Outdent</span></button>
   <button type="button" aria-label="Indent list item" disabled={!caretList.canIndent} onClick={()=>indentComposerList(editor.current)}><IndentIncrease size={18}/><span>Indent</span></button>
   {caretList.isTask&&<button type="button" aria-pressed={caretList.checked} onClick={()=>toggleComposerTask(editor.current)}>{caretList.checked?<SquareCheck size={18}/>:<Square size={18}/>}<span>Done</span></button>}
  </div>,host.current.closest('#amp-one')||document.body)}{selection&&!disabled&&!readOnly&&host.current&&createPortal(
  <div className="a-composer-format" ref={toolbar} style={{left:selection.left,top:selection.top}} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();dismiss();}}}>
   <div role="toolbar" aria-label="Format selected text" className="a-composer-format-row" onMouseDown={e=>{if(!e.target.closest('select,input'))e.preventDefault();}}>
    <button type="button" aria-label="Link" disabled={!selection.available.link} title="Link (Ctrl/⌘ K)" aria-pressed={selection.link} onClick={openLink}><Link size={18}/></button>
    <button type="button" aria-label="Bold" disabled={!selection.available.strong} title="Bold (Ctrl/⌘ B)" aria-pressed={selection.bold} onClick={()=>mark('strong')}><Bold size={18}/></button>
    <button type="button" aria-label="Italic" disabled={!selection.available.em} title="Italic (Ctrl/⌘ I)" aria-pressed={selection.italic} onClick={()=>mark('em')}><Italic size={18}/></button>
    <button type="button" aria-label="Inline code" disabled={!selection.available.code} title="Inline code" aria-pressed={selection.code} onClick={()=>mark('code')}><Code size={18}/></button>
    <button type="button" aria-label="Strikethrough" disabled={!selection.available.strike} title="Strikethrough (Ctrl/⌘ Shift X)" aria-pressed={selection.strike} onClick={()=>mark('strike')}><Strikethrough size={18}/></button>
    {selection.list?.inList&&<>
     <button type="button" aria-label="Outdent list item" disabled={!selection.list.canOutdent} title="Outdent (Shift+Tab or Ctrl/⌘ [)" onClick={()=>outdentComposerList(editor.current)}><IndentDecrease size={18}/></button>
     <button type="button" aria-label="Indent list item" disabled={!selection.list.canIndent} title="Indent (Tab or Ctrl/⌘ ])" onClick={()=>indentComposerList(editor.current)}><IndentIncrease size={18}/></button>
    </>}
    <select aria-label="Text style" value={selection.block} onChange={e=>formatComposerBlock(editor.current,e.target.value)}>
     {selection.block==='table'?<option value="table" disabled>Table</option>:<>
      <option value="text">Text</option><option value="h1">Heading 1</option><option value="h2">Heading 2</option><option value="h3">Heading 3</option><option value="h4">Heading 4</option><option value="h5">Heading 5</option><option value="h6">Heading 6</option><option value="ordered_list">Numbered list</option><option value="bullet_list">Bulleted list</option><option value="task_list">Task list</option><option value="blockquote">Block quote</option><option value="code_block">Code block</option>
     </>}<option value="markdown_source">Markdown source</option>
    </select>
   </div>
   {linkOpen&&<form className="a-composer-link" onSubmit={e=>{e.preventDefault();e.stopPropagation();if(setComposerLink(editor.current,link)){setLinkOpen(false);setLinkError('');}else setLinkError('Use an http, https, mailto, or relative link.');}}>
    <label>Link address<input data-private="true" autoFocus aria-label="Link address" placeholder="https://example.com" value={link} onChange={e=>setLink(e.target.value)}/></label>
    <div><button type="submit">Apply</button><button type="button" onClick={()=>{setComposerLink(editor.current,'');setLinkOpen(false);}}>Remove link</button></div>
    {linkError&&<p role="alert">{linkError}</p>}
   </form>}
  </div>,host.current.closest('#amp-one')||document.body)}</>;
}
