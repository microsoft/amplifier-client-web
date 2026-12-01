import React from 'react';
import './disclosure-rail.css';

// The existing summary stays the single keyboard stop and state owner. The
// rail provides a pointer target beside the body, not on top of its content.
export function DisclosureRail({triggerId}){
 return <button type="button" className="a-disclosure-rail" tabIndex={-1} title="Collapse this section" aria-label="Collapse this section" onClick={event=>{
  const rail=event.currentTarget;
  const summary=triggerId?rail.ownerDocument.getElementById(triggerId):rail.parentElement.parentElement.querySelector(':scope > summary');
  if(!summary)return;
  summary.focus();
  summary.click();
 }}/>;
}