import React,{useLayoutEffect,useState} from 'react';
import {ArrowDown,Ellipsis} from 'lucide-react';
import {observeTranscriptOverflow} from './transcript-overflow.js';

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

// The scroll owner stays native .a-messages. The follow control floats over
// the bottom edge of the transcript viewport so it never steals height or shifts layout.
// Passive overflow affordances (edge fades + jump-to-bottom) bind directly to
// the mounted .a-messages node here, independent of chat-scroll readiness.
export function TranscriptViewport({children,navigation,pane,away:awayProp=false,focused,active,pendingQuestions=0,onEnd}){
 const [measuredAway,setMeasuredAway]=useState(false);
 useLayoutEffect(()=>{
  if(!pane){setMeasuredAway(false);return}
  return observeTranscriptOverflow(pane,setMeasuredAway);
 },[pane]);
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
  {navigation}
  {(pendingQuestions>0||away||focused)&&<div className="a-chat-jump" data-question={pendingQuestions>0||undefined}>
   <button type="button" className="a-soft" aria-label={label} aria-description={description} data-tooltip={`${label}. ${description}`} onClick={reveal}>
    {pendingQuestions?<><ArrowDown aria-hidden="true"/><span>{questionLabel}</span></>:active?<Ellipsis aria-hidden="true"/>:<ArrowDown aria-hidden="true"/>}
   </button>
  </div>}
 </div>;
}
