import React,{useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ArrowDown,ArrowUpToLine,Ellipsis} from 'lucide-react';
import {observeTranscriptOverflow} from './transcript-overflow.js';
import {applyResponseTopLayout,observeResponseTopTarget,responseTopScrollPosition} from './response-top-rail.js';
import {hasBlockingOverlay,isTextInputTarget} from './composer-focus.js';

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

// The scroll owner stays native .a-messages. Floating controls anchor to the
// transcript viewport so they never steal height, shift layout, or get clipped
// by transcript edge masks or theme card overflow rules.
// Passive overflow affordances (edge fades, jump-to-bottom, and response-top
// rail) bind directly to the mounted .a-messages node, independent of
// chat-scroll readiness.
export function TranscriptViewport({children,navigation,pane,away:awayProp=false,focused,active,pendingQuestions=0,onEnd,onJumpTop}){
 const [measuredAway,setMeasuredAway]=useState(false);
 const [responseTop,setResponseTop]=useState(null);
 const responseControlRef=useRef(null);
 const latestLayoutRef=useRef(null);
 const responseTopRef=useRef(null);
 responseTopRef.current=responseTop;

 useLayoutEffect(()=>{
  if(!pane){setMeasuredAway(false);return}
  return observeTranscriptOverflow(pane,setMeasuredAway);
 },[pane]);

 useLayoutEffect(()=>{
  if(!pane){latestLayoutRef.current=null;setResponseTop(null);return}
  return observeResponseTopTarget(pane,{
   onTarget:setResponseTop,
   onLayout:layout=>{
    latestLayoutRef.current=layout;
    if(layout&&responseControlRef.current)applyResponseTopLayout(responseControlRef.current,layout);
   },
  });
 },[pane]);

 useLayoutEffect(()=>{
  if(responseTop&&latestLayoutRef.current&&responseControlRef.current){
   applyResponseTopLayout(responseControlRef.current,latestLayoutRef.current);
  }
 },[responseTop]);

 const jumpToResponseTop=useCallback((keyboard=false)=>{
  const element=responseTopRef.current?.element;
  if(!pane||!element?.isConnected)return;
  const top=responseTopScrollPosition(pane,element);
  if(onJumpTop)onJumpTop(top);
  else{pane.scrollTop=top;pane.dispatchEvent(new Event('scroll'))}
  if(keyboard)focusResponseTop(element);
 },[pane,onJumpTop]);

 const hasResponseTop=!!responseTop;
 useEffect(()=>{
  if(!pane||!hasResponseTop)return;
  const doc=pane.ownerDocument,view=doc?.defaultView;
  if(!doc||!view)return;
  const onKeyDown=event=>{
   if(!isKeyboardJumpKey(event)||!responseTopRef.current)return;
   if(!pane.isConnected||pane.clientHeight<=0||pane.closest?.('[hidden],[inert]'))return;
   if(view.getComputedStyle?.(pane)?.visibility==='hidden')return;
   if(isTextInputTarget(doc.activeElement)||hasBlockingOverlay(doc))return;
   event.preventDefault();
   jumpToResponseTop(true);
  };
  doc.addEventListener('keydown',onKeyDown);
  return()=>doc.removeEventListener('keydown',onKeyDown);
 },[pane,hasResponseTop,jumpToResponseTop]);

 const handleResponseTopClick=event=>{
  const keyboard=event.detail===0||!!event.currentTarget?.matches?.(':focus-visible');
  jumpToResponseTop(keyboard);
 };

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
  {responseTop&&(responseTop.mode==='spine'
   ?<div ref={responseControlRef} className="a-response-spine" data-part="response-top-rail" data-mode="spine" data-rtl={responseTop.rtl||undefined}>
    <div className="a-response-spine-track" aria-hidden="true" onClick={()=>jumpToResponseTop(false)}>
     <span className="a-response-spine-fill"/>
    </div>
    <button type="button" className="a-response-spine-cap" data-part="response-top-button" aria-label="Scroll to top of response" aria-description="Jump to the start of the current assistant response (Alt+Up)." data-tooltip="Top of response (Alt+↑)" onClick={handleResponseTopClick}>
     <ArrowUpToLine aria-hidden="true"/>
    </button>
   </div>
   :<div ref={responseControlRef} className="a-response-top-pill" data-part="response-top-rail" data-mode="pill">
    <button type="button" className="a-soft" data-part="response-top-button" aria-label="Scroll to top of response" aria-description="Jump to the start of the current assistant response (Alt+Up)." data-tooltip="Top of response (Alt+↑)" onClick={handleResponseTopClick}>
     <ArrowUpToLine aria-hidden="true"/>
     <span>Top of response</span>
     <span className="a-response-pill-progress" aria-hidden="true"/>
    </button>
   </div>)}
  {navigation}
  {(pendingQuestions>0||away||focused)&&<div className="a-chat-jump" data-question={pendingQuestions>0||undefined}>
   <button type="button" className="a-soft" aria-label={label} aria-description={description} data-tooltip={`${label}. ${description}`} onClick={reveal}>
    {pendingQuestions?<><ArrowDown aria-hidden="true"/><span>{questionLabel}</span></>:active?<Ellipsis aria-hidden="true"/>:<ArrowDown aria-hidden="true"/>}
   </button>
  </div>}
 </div>;
}
