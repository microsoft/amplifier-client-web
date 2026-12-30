import React,{useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ArrowDown,ArrowUpToLine,Ellipsis} from 'lucide-react';
import {observeTranscriptOverflow} from './transcript-overflow.js';
import {
 animateResponseTopScroll,
 applyResponseTopLayout,
 measureClippedAssistantResponse,
 observeResponseTopTarget,
} from './response-top-rail.js';
import {hasBlockingOverlay,isTextInputTarget} from './composer-focus.js';
import {handleTranscriptTab} from './transcript-tab.js';

// A work-status change is committed and the reading position settled in one
// synchronous step. getSnapshotBeforeUpdate is the point before that commit
// changes the DOM and nothing can run between it and the layout effects, so a
// move the reader made just before is classified here and the settle that
// follows compensates layout only. A change of chat is not a settle of the
// same reading position and stays with select().
export class ReadingSettleBoundary extends React.Component{
 getSnapshotBeforeUpdate(previous){
  if(previous.sessionId===this.props.sessionId&&previous.status!==this.props.status)this.props.scroll.current?.classifyExternalMove();
  return null;
 }
 componentDidUpdate(){}
 render(){return null}
}

function focusResponseTop(element){
 if(!element?.isConnected||element.closest?.('[hidden],[inert]'))return;
 const doc=element.ownerDocument;
 const hadTabIndex=element.hasAttribute('tabindex');
 if(!hadTabIndex)element.tabIndex=-1;
 element.focus({preventScroll:true});
 if(hadTabIndex)return;
 if(doc?.activeElement===element)element.addEventListener('blur',()=>element.removeAttribute('tabindex'),{once:true});
 else element.removeAttribute('tabindex');
}

function isKeyboardJumpKey(event){
 return !event.defaultPrevented&&!event.isComposing&&event.keyCode!==229&&
  event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&event.key==='ArrowUp';
}

function isApplePlatform(){
 return typeof navigator!=='undefined'&&/Mac|iPhone|iPad/.test(navigator.platform||'');
}

function watchReplacementFocus(doc,initialElement){
 focusResponseTop(initialElement);
 let owned=doc?.activeElement===initialElement,focused=initialElement;
 const onFocusIn=event=>{if(event.target!==focused)owned=false};
 if(owned)doc?.addEventListener?.('focusin',onFocusIn,true);
 return {
  transfer(previousEl,nextEl){
   if(!owned)return;
   const activeEl=doc?.activeElement;
   if(activeEl===previousEl||!activeEl||activeEl===doc?.body||activeEl===doc?.documentElement){
    focused=nextEl;
    focusResponseTop(nextEl);
    owned=doc?.activeElement===nextEl;
   }else{
    owned=false;
   }
  },
  dispose(){doc?.removeEventListener?.('focusin',onFocusIn,true)},
 };
}

function useResponseTopRail(pane,onJumpTop){
 const [responseTop,setResponseTop]=useState(null);
 const controlRef=useRef(null);
 const latestLayoutRef=useRef(null);
 const responseTopRef=useRef(null);
 const onJumpTopRef=useRef(onJumpTop);
 const cancelScrollRef=useRef(null);
 responseTopRef.current=responseTop;
 onJumpTopRef.current=onJumpTop;

 useLayoutEffect(()=>{
  if(!pane){latestLayoutRef.current=null;setResponseTop(null);return}
  return observeResponseTopTarget(pane,{
   onTarget:setResponseTop,
   onLayout:layout=>{
    latestLayoutRef.current=layout;
    if(layout&&controlRef.current)applyResponseTopLayout(controlRef.current,layout);
   },
  });
 },[pane]);

 useEffect(()=>()=>{cancelScrollRef.current?.();cancelScrollRef.current=null},[pane]);

 useEffect(()=>{
  if(!pane||typeof document==='undefined')return;
  const onTab=event=>{handleTranscriptTab(event,pane,document)};
  document.addEventListener('keydown',onTab);
  return()=>document.removeEventListener('keydown',onTab);
 },[pane]);

 useLayoutEffect(()=>{
  if(responseTop&&latestLayoutRef.current&&controlRef.current){
   applyResponseTopLayout(controlRef.current,latestLayoutRef.current);
  }
 },[responseTop]);

 const jump=useCallback((keyboard=false)=>{
  if(!pane)return;
  const cached=latestLayoutRef.current?.element;
  const element=cached?.isConnected?cached:measureClippedAssistantResponse(pane)?.element;
  if(!element?.isConnected)return;
  cancelScrollRef.current?.();
  const focusWatch=keyboard?watchReplacementFocus(pane.ownerDocument,element):null;

  let finished=false,cancel=null;
  cancel=animateResponseTopScroll(pane,element,{
   onStep:onJumpTopRef.current?top=>onJumpTopRef.current?.(top):undefined,
   onTargetReplaced:focusWatch?.transfer,
   onDone:()=>{
    finished=true;
    focusWatch?.dispose();
    if(cancelScrollRef.current===cancel)cancelScrollRef.current=null;
   },
  });
  cancelScrollRef.current=finished?null:cancel;
 },[pane]);

 const active=!!responseTop;
 useEffect(()=>{
  if(!pane||!active)return;
  const doc=pane.ownerDocument,view=doc?.defaultView;
  if(!doc||!view)return;
  const onKeyDown=event=>{
   if(!isKeyboardJumpKey(event)||!responseTopRef.current)return;
   if(!pane.isConnected||pane.clientHeight<=0||pane.closest?.('[hidden],[inert]'))return;
   if(view.getComputedStyle?.(pane)?.visibility==='hidden')return;
   if(isTextInputTarget(doc.activeElement)||hasBlockingOverlay(doc))return;
   event.preventDefault();
   jump(true);
  };
  doc.addEventListener('keydown',onKeyDown);
  return()=>doc.removeEventListener('keydown',onKeyDown);
 },[pane,active,jump]);

 useEffect(()=>{
  const node=controlRef.current;
  if(!pane||!active||!node)return;
  const onWheel=event=>{
   if(event.ctrlKey)return;
   const unit=event.deltaMode===1?16:event.deltaMode===2?pane.clientHeight:1;
   const dx=(event.deltaX||0)*unit,dy=(event.deltaY||0)*unit;
   if(!dx&&!dy)return;
   event.preventDefault();
   if(typeof pane.scrollBy==='function')pane.scrollBy({top:dy,left:dx});
   else{pane.scrollTop+=dy;pane.scrollLeft+=dx}
  };
  node.addEventListener('wheel',onWheel,{passive:false});
  return()=>node.removeEventListener('wheel',onWheel);
 },[pane,active]);

 return {responseTop,controlRef,jump};
}

// The scroll owner stays native .a-messages. Floating controls anchor to the
// transcript viewport so they never steal height, shift layout, or get clipped
// by transcript edge masks or theme card overflow rules.
// Passive overflow affordances (edge fades, jump-to-bottom, and response-top
// rail) bind directly to the mounted .a-messages node, independent of
// chat-scroll readiness.
export function TranscriptViewport({children,navigation,pane,away:awayProp=false,focused,active,pendingQuestions=0,onEnd,onJumpTop}){
 const [measuredAway,setMeasuredAway]=useState(false);
 const {responseTop,controlRef,jump}=useResponseTopRail(pane,onJumpTop);

 useLayoutEffect(()=>{
  if(!pane){setMeasuredAway(false);return}
  return observeTranscriptOverflow(pane,setMeasuredAway);
 },[pane]);

 const handleResponseTopClick=event=>{
  const keyboard=event.detail===0||!!event.currentTarget?.matches?.(':focus-visible');
  jump(keyboard);
 };

 const apple=isApplePlatform();
 const responseTopTooltip=apple?'Top of response (\u2325\u2191)':'Top of response (Alt+\u2191)';
 const responseTopDesc=apple?'Jump to the start of the current assistant response (Option+Up).':'Jump to the start of the current assistant response (Alt+Up).';
 const isSpine=responseTop?.mode==='spine';

 const away=pane?measuredAway:awayProp;
 const questionLabel=pendingQuestions===1?'1 question waiting':`${pendingQuestions} questions waiting`;
 const label=pendingQuestions?questionLabel:'End & follow';
 const description=pendingQuestions?'Go to the first question waiting for your answer.':`${active?'Agent activity. ':''}Jump to the end and keep following new messages.`;
 const reveal=event=>{
  const question=pendingQuestions&&event.currentTarget.closest('.a-conversation')?.querySelector('[data-part="questions"][data-pending]');
  if(question){question.scrollIntoView({block:'start'});question.focus({preventScroll:true});}
  else onEnd();
 };
 return <div className="a-transcript-viewport" data-part="transcript-viewport">
  {children}
  {responseTop&&<div ref={controlRef} className={isSpine?'a-response-spine':'a-response-top-pill'} data-part="response-top-rail" data-mode={responseTop.mode} data-rtl={responseTop.rtl||undefined}>
   {isSpine&&<div className="a-response-spine-track" aria-hidden="true" onClick={()=>jump(false)}>
    <span className="a-response-spine-fill"/>
   </div>}
   <button type="button" className={isSpine?'a-response-spine-cap':'a-soft'} data-part="response-top-button" aria-label="Scroll to top of response" aria-description={responseTopDesc} data-tooltip={responseTopTooltip} onClick={handleResponseTopClick}>
    <ArrowUpToLine aria-hidden="true"/>
    {!isSpine&&<><span>Top of response</span><span className="a-response-pill-progress" aria-hidden="true"/></>}
   </button>
  </div>}
  {navigation}
  {(pendingQuestions>0||away||focused)&&<div className="a-chat-jump" data-question={pendingQuestions>0||undefined}>
   <button type="button" className="a-soft" aria-label={label} aria-description={description} data-tooltip={`${label}. ${description}`} onClick={reveal}>
    {pendingQuestions?<><ArrowDown aria-hidden="true"/><span>{questionLabel}</span></>:active?<Ellipsis aria-hidden="true"/>:<ArrowDown aria-hidden="true"/>}
   </button>
  </div>}
 </div>;
}
