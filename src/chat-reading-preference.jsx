import React,{useId,useSyncExternalStore} from 'react';
import {createReadingPreference} from './chat-reading.js';

const preference=createReadingPreference();
export const useReadingPreference=()=>useSyncExternalStore(preference.subscribe,preference.getSnapshot,preference.getSnapshot);
export function ReadingSettings(){
 const {value,error}=useReadingPreference(),id=useId();
 return <section className="a-appearance-settings a-appearance-preference-group" aria-labelledby={id}>
  <h2 id={id}>Reading</h2>
  <div className="a-appearance-option" data-reading-preference>
   <div className="a-appearance-option-description">
    <h3><label htmlFor={id+'-return'}>When returning to a chat</label></h3>
    <p id={id+'-help'}>This browser only, separate from appearance profiles. Manual scrollback is always restored. End &amp; follow is also available in the chat.</p>
    {error&&<p role="alert">{error}</p>}
   </div>
   <div className="a-appearance-control">
    <select id={id+'-return'} value={value} aria-describedby={id+'-help'} onChange={event=>preference.set(event.target.value)}>
     <option value="unseen">First unseen response</option>
     <option value="latest">Latest response</option>
     <option value="follow">End &amp; follow</option>
    </select>
   </div>
  </div>
 </section>;
}