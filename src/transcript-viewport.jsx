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
export function TranscriptViewport({children,navigation,away,focused,active,onEnd}){
 const label='End & follow';
 const guidance='Pending cards may appear below the latest message.';
 const description=`${active?'Agent activity or attention. ':''}Jump to the end and keep following new messages. ${guidance}`;
 return <><div className="a-transcript-viewport" data-part="transcript-viewport">
  {children}
  {navigation}
 </div>
  {(away||focused)&&<div className="a-chat-jump">
   <button type="button" className="a-soft" aria-label={label} aria-description={description} data-tooltip={`${label}. ${description}`} onClick={onEnd}>
    {active?<Ellipsis aria-hidden="true"/>:<ArrowDown aria-hidden="true"/>}
   </button>
  </div>}
 </>;
}
