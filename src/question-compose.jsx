import React,{useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react';
import {Plus,ArrowUp} from 'lucide-react';
import {MarkdownComposer} from './markdown-composer.jsx';
import {DictationButton} from './dictation-controls.jsx';
import {AttachmentStrip,readAttachment} from './chat-controls';
import {dropFiles,isFileDrag} from './chat-file-drop.js';
import {authenticationBoundary,onAuthenticationChange,onAuthenticationBaseline,assertReviewMutationCurrent,captureReviewMutation} from './api.js';
import {createQuestionMedia,questionDraftStorage,questionPreviewItems,questionTextLength,QUESTION_TEXT_LIMIT} from './question-compose.js';
import {createTouchSubmitController} from './mobile-viewport.js';

export function useQuestionMedia({scope,dispatch,enabled,canMutate}){
 const latest=useRef({scope,enabled,canMutate});latest.current={scope,enabled,canMutate};
 const identity=JSON.stringify(scope);
 const [media]=useState(()=>{
  const authentication=captureReviewMutation('question.attachment.add',{hostInstanceId:scope.host,historyScope:scope.historyScope});
  return createQuestionMedia({scope,dispatch,readFile:readAttachment,
  isCurrent:()=>{
   if(!latest.current.enabled||JSON.stringify(latest.current.scope)!==identity)return false;
   try{assertReviewMutationCurrent(authentication,{hostInstanceId:scope.host,historyScope:scope.historyScope});return true}catch{return false}
  },
  canMutate:()=>latest.current.canMutate?.()!==false,
  storage:questionDraftStorage()});});
 const snapshot=useSyncExternalStore(media.subscribe,media.getSnapshot,media.getSnapshot);
 useLayoutEffect(()=>{media.activate();if(enabled)media.load();return()=>media.dispose();},[media]);
 return {...snapshot,previewItems:questionPreviewItems(snapshot.items,scope.client),controller:media};
}
const authSnapshot=()=>{const a=authenticationBoundary();return JSON.stringify([a.generation,a.baseline?.host,a.baseline?.scope])};
const subscribeAuth=fn=>{const off=onAuthenticationChange(fn),baseline=onAuthenticationBaseline(fn);return()=>{off();baseline()}};
export function useQuestionAuthentication(){
 useSyncExternalStore(subscribeAuth,authSnapshot,authSnapshot);
 return authenticationBoundary();
}

export function QuestionCompose({label,text,document,onChange,onSend,busy,locked,unavailable=false,media,flushRef}){
 const editorRef=useRef(null),composerControl=useRef(null),inputRef=useRef(null),dictationControl=useRef(null),submitButton=useRef(null);
 const [fileNotice,setFileNotice]=useState('');
 // A null media binding is the explicit external-agent text-only path, not a
 // successful native file read. Native readiness and recovery remain unchanged.
 const pending=!!media&&(media.corrupt||media.rows.length>0||!media.ready||media.loading);
 const length=questionTextLength(text);
 const canSubmit=!unavailable&&!busy&&(locked||!pending&&(!!text.trim()||media?.items.length>0)&&length<=QUESTION_TEXT_LIMIT);
 const disabled=busy||locked||unavailable;
 const flushAnswer=()=>composerControl.current?.flush?.({commitComposition:true})??null;
 if(flushRef)flushRef.current=flushAnswer;
 useEffect(()=>()=>{if(flushRef)flushRef.current=null;},[flushRef]);
 const touchState=useRef({canSubmit:false,submit:()=>{}});
 touchState.current={canSubmit,submit:()=>{
  const flushed=flushAnswer();
  const flushedText=flushed&&typeof flushed.text==='string'?flushed.text:undefined;
  if(onSend)onSend(flushedText);
  else submitButton.current?.form?.requestSubmit?.();
 }};
 const touchSubmit=useRef(null);
 if(!touchSubmit.current)touchSubmit.current=createTouchSubmitController({canSubmit:()=>touchState.current.canSubmit,onSubmit:()=>touchState.current.submit()});
 useEffect(()=>()=>touchSubmit.current?.dispose(),[]);
 const refuseFiles=()=>setFileNotice('This agent accepts text-only answers. Files were not attached.');
 const drag=event=>{if(isFileDrag(event.dataTransfer)){event.preventDefault();event.stopPropagation();event.dataTransfer.dropEffect=disabled||pending||!media?'none':'copy';}};
 return <div className="a-question-compose a-compact-composer" data-private="true" data-question-compose=""
  onDragEnterCapture={drag} onDragOverCapture={drag} onDropCapture={event=>{
   if(!isFileDrag(event.dataTransfer))return;
   event.preventDefault();event.stopPropagation();
   if(disabled||pending)return;
   if(!media){refuseFiles();return}
   try{media.controller.add(dropFiles(event.dataTransfer))}catch{media.controller.reportError('Choose readable files, not folders. Nothing was attached.')}
  }}>
  <div className="a-compose-surface" data-part="question-composer-surface">
   <div className="a-compose-writing">
    {media&&<AttachmentStrip privateDraft items={media.previewItems} remove={disabled||pending?undefined:media.controller.remove}/>}
    <MarkdownComposer value={text} document={document} onChange={onChange} onSend={()=>{if(canSubmit&&!locked){const flushed=flushAnswer();onSend(flushed&&typeof flushed.text==='string'?flushed.text:undefined);}}} onFiles={files=>{if(!disabled){if(media)media.controller.add(files);else refuseFiles()}}}
     editorRef={editorRef} controlRef={composerControl} ariaLabel={label} readOnly={disabled} pasteDisabled={!!media&&(!media.ready||media.loading)}/>
   </div>
   {media&&<div className="a-compose-add">
    <input ref={inputRef} type="file" multiple hidden onChange={event=>{const files=Array.from(event.currentTarget.files||[]);event.currentTarget.value='';if(!disabled)media.controller.add(files)}}/>
    <button type="button" className="a-icon" aria-label="Attach files" title="Attach files" disabled={disabled||!media.ready||pending} onClick={()=>inputRef.current?.click()}><Plus aria-hidden="true"/><span className="a-sr-only">Attach files</span></button>
   </div>}
   <div className="a-compose-configuration">
    {length>6000&&<small className="a-caption" role={length>QUESTION_TEXT_LIMIT?'alert':undefined}>{length} / {QUESTION_TEXT_LIMIT}</small>}
   </div>
   <div className="a-compose-end">
    <DictationButton draft={text} onChange={value=>onChange(value,null)} controlRef={dictationControl} disabled={disabled}/>
    <button ref={submitButton} type="submit" className={locked?"a-primary":"a-send"} data-action="question.answer" aria-label={busy?'Saving answer…':locked?'Confirm saved answer':'Submit answer'} title={busy?'Saving answer…':locked?'Confirm saved answer':'Submit answer'} disabled={!canSubmit} onPointerDown={touchSubmit.current.onPointerDown} onMouseDown={touchSubmit.current.onMouseDown} onClick={event=>{touchSubmit.current.onClick(event);}}>
     {locked?'Confirm saved answer':<><ArrowUp aria-hidden="true"/><span className="a-sr-only">{busy?'Saving answer…':'Submit answer'}</span></>}
    </button>
   </div>
  </div>
  {media&&<>{media.rows.map(row=><div className="a-question-upload" key={row.uploadId}>
   <span>{row.name}: {row.status==='failed'?'Not attached':row.status==='unknown'?'Upload unconfirmed':row.status==='checking'?'Checking upload…':row.status==='remove-unknown'?'Removal unconfirmed':row.status==='removing'?'Removing…':'Attaching…'}</span>
   {!disabled&&row.status==='unknown'&&<button type="button" className="a-link" onClick={()=>media.controller.check(row.uploadId)}>Check upload</button>}
   {!disabled&&row.status==='remove-unknown'&&<button type="button" className="a-link" onClick={()=>media.controller.remove(row.removeId)}>Confirm removal</button>}
   {!disabled&&row.status==='failed'&&<>{row.file&&<button type="button" className="a-link" onClick={()=>media.controller.retry(row.uploadId)}>Retry attachment</button>}<button type="button" className="a-link" onClick={()=>media.controller.discard(row.uploadId)}>Discard attachment</button></>}
  </div>)}
  {media.error&&<p role="alert">{media.error}</p>}
  {media.corrupt&&<p role="alert">Saved file recovery needs review in the original account. Nothing was discarded or sent again.</p>}
  {!media.ready&&!media.loading&&<button type="button" className="a-link" disabled={disabled} onClick={media.controller.load}>Check files</button>}</>}
  {fileNotice&&<p role="status">{fileNotice}</p>}
  {length>QUESTION_TEXT_LIMIT&&<p role="alert">Shorten this answer to 8,000 Markdown characters. Your full draft is kept.</p>}
  {locked&&<p role="status">This exact answer is awaiting confirmation. Confirming it uses the same request; nothing different will be sent.</p>}
 </div>;
}