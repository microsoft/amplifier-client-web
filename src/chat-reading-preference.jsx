import React,{useId,useSyncExternalStore} from 'react';
import {createReadingPreference,createSendScrollPreference} from './chat-reading.js';

export const sendScrollPreference=createSendScrollPreference();
const sendPreference=sendScrollPreference;
const legacyPreference=createReadingPreference();
export const useSendScrollPreference=()=>useSyncExternalStore(sendPreference.subscribe,sendPreference.getSnapshot,sendPreference.getSnapshot);
export const useReadingPreference=()=>useSyncExternalStore(legacyPreference.subscribe,legacyPreference.getSnapshot,legacyPreference.getSnapshot);
export function ReadingSettings(){
 const {value,error}=useSendScrollPreference(),id=useId();
 return <section className="a-writing-settings" aria-labelledby={id}>
  <h4 id={id}>Reading &amp; scrolling</h4>
  <div className="a-settings-row" data-reading-preference>
   <div>
    <label htmlFor={id+'-send-scroll'}>When sending a message</label>
    <p id={id+'-help'}>This browser only. Manual scrollback is always remembered; returning to a chat you left at the bottom shows the newest message.</p>
    {error&&<p role="alert">{error}</p>}
   </div>
   <div>
    <select id={id+'-send-scroll'} value={value} aria-describedby={id+'-help'} onChange={event=>sendPreference.set(event.target.value)}>
     <option value="pin">Stay at start of reply</option>
     <option value="follow">Follow live output</option>
    </select>
   </div>
  </div>
 </section>;
}