import React from 'react';
import {ArrowDown,Ellipsis} from 'lucide-react';

// The scroll owner stays native .a-messages. Its mask cannot fade or intercept
// this sibling overlay, and the overlay consumes no conversation layout row.
export function TranscriptViewport({children,navigation,away,focused,active,onEnd}){
 const label='End & follow';
 const guidance='Pending cards may appear below the latest message.';
 const description=`${active?'Agent activity or attention. ':''}Jump to the end and keep following new messages. ${guidance}`;
 return <div className="a-transcript-viewport" data-part="transcript-viewport">
  {children}
  {navigation}
  {(away||focused)&&<div className="a-chat-jump">
   <button type="button" className="a-soft" aria-label={label} aria-description={description} data-tooltip={`${label}. ${description}`} onClick={onEnd}>
    {active?<Ellipsis aria-hidden="true"/>:<ArrowDown aria-hidden="true"/>}
   </button>
  </div>}
 </div>;
}