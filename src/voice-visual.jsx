import React from 'react';
import './voice-visual.css';

/** Browser sharing is view-only and separate from a Reach control connection. */
export function VoiceVisualControls({sessionId,visual,client,dispatch,onError}){
 if(!sessionId)return null;
 return <section className="a-card" aria-label="Screen sharing">
  <h3>Share screen — view only</h3>
  <p>Choose a window, tab or screen. Amplifier can request pictures while you share and guide you through a task. Sharing does not grant computer control.</p>
  <div data-runtime-section="screen-source" tabIndex={-1}>
   {visual.source&&<p>Sharing {visual.source.label||visual.source.kind}</p>}
   <button type="button" className="a-soft" disabled={visual.status==='choosing'} onClick={()=>client.current.choose().catch(onError)}>{visual.status==='choosing'?'Choosing a screen…':visual.status==='ready'?'Change shared screen':'Share screen'}</button>
  </div>
  {visual.status==='ready'&&<SharingIndicator {...{sessionId,visual,client,dispatch,onError}}/>}
  <p className="a-caption">Sharing ends when you stop, switch chats or disconnect. It continues across text and voice. Saved snapshots stay in the conversation.</p>
  {visual.error&&<p role="status">{visual.error}</p>}
 </section>;
}

/** Visible even when the picker or settings are closed. */
export function SharingIndicator({sessionId,visual,client,dispatch,onError}){
 if(visual.status!=='ready'||!visual.source)return null;
 return <div className="a-sharing-strip" role="status" aria-label="Screen sharing active" data-part="screen-sharing">
  <span><strong>{visual.source.label||'Sharing screen'} · View only</strong><small>{visual.capturedAt?'Snapshot: '+new Date(visual.capturedAt*1000).toLocaleTimeString():'No snapshot sent yet'}</small></span>
  <button type="button" className="a-soft" onClick={()=>dispatch('computer.visual.capture',{sessionId}).catch(onError)}>Capture</button>
  <button type="button" className="a-soft" onClick={()=>{client.current.stop();dispatch('computer.visual.revoke',{sessionId}).catch(onError)}}>Stop sharing</button>
 </div>;
}
