import React from 'react';
import {ArrowDown,Ellipsis} from 'lucide-react';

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

// The scroll owner stays native .a-messages. The follow control gets its own
// layout row, outside the transcript, so it cannot cover text or its controls.
export function TranscriptViewport({children,navigation,away,focused,active,pendingQuestions=0,pendingApprovals=0,onEnd}){
 const waitingCount=pendingQuestions+pendingApprovals;
 const waitingLabel=pendingQuestions&&pendingApprovals
  ?`${waitingCount} items waiting`
  :pendingQuestions
   ?(pendingQuestions===1?'1 question waiting':`${pendingQuestions} questions waiting`)
   :(pendingApprovals===1?'1 approval waiting':`${pendingApprovals} approvals waiting`);
 const label=waitingCount?waitingLabel:'End & follow';
 const description=waitingCount
  ?(pendingQuestions&&!pendingApprovals?'Go to the first question waiting for your answer.':'Go to the first item waiting for your response.')
  :`${active?'Agent activity. ':''}Jump to the end and keep following new messages.`;
 const reveal=event=>{
  const selector=pendingApprovals&&pendingQuestions
   ?'[data-part="approvals"][data-pending],[data-part="questions"][data-pending]'
   :pendingApprovals
    ?'[data-part="approvals"][data-pending]'
    :'[data-part="questions"][data-pending]';
  const target=waitingCount&&event.currentTarget.closest('.a-conversation')?.querySelector(selector);
  if(target){target.scrollIntoView({block:'start'});target.focus({preventScroll:true});}
  else onEnd();
 };
 return <><div className="a-transcript-viewport" data-part="transcript-viewport">
  {children}
  {navigation}
 </div>
  {(waitingCount>0||away||focused)&&<div className="a-chat-jump" data-question={waitingCount>0||undefined}>
   <button type="button" className="a-soft" aria-label={label} aria-description={description} data-tooltip={`${label}. ${description}`} onClick={reveal}>
    {waitingCount?<><ArrowDown aria-hidden="true"/><span>{waitingLabel}</span></>:active?<Ellipsis aria-hidden="true"/>:<ArrowDown aria-hidden="true"/>}
   </button>
  </div>}
 </>;
}
