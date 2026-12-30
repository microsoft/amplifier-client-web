import React,{useId,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react';
import {chatColumnWidth,createLayoutPreference,validLayoutNumber} from './chat-layout.js';

export const layoutPreferenceStore=createLayoutPreference();
const preference=layoutPreferenceStore;
export const useLayoutPreference=()=>useSyncExternalStore(preference.subscribe,preference.getSnapshot,preference.getSnapshot);
function WidthNumber({id,label,value,min,max,onChange}){
 const [draft,setDraft]=useState(String(value)),invalid=!draft.trim()||!validLayoutNumber(Number(draft),min,max);
 useLayoutEffect(()=>setDraft(String(value)),[value]);
 return <label htmlFor={id}>{label}
  <input id={id} type="number" min={min} max={max} step="1" value={draft} aria-invalid={invalid||undefined} aria-describedby={invalid?id+'-invalid':undefined} onChange={event=>{
   const text=event.target.value;setDraft(text);
   if(text.trim()&&validLayoutNumber(Number(text),min,max))onChange(Number(text));
  }}/>
  {invalid&&<small id={id+'-invalid'} role="status">Enter a whole number from {min} to {max}. Your last valid choice is kept.</small>}
 </label>;
}
export function LayoutSettings(){
 const {value,error}=useLayoutPreference(),id=useId();
 const row=(label,control,help)=><div className="a-appearance-option">
  <div className="a-appearance-option-description"><h3>{label}</h3>{help&&<p>{help}</p>}</div>
  <div className="a-appearance-control">{control}</div>
 </div>;
 const starting=(key,label)=><select aria-label={label} value={value[key]} onChange={event=>preference.set({[key]:event.target.value})}>
  <option value="layout">Follow layout (recommended)</option><option value="open">Open</option><option value="closed">Closed</option>
 </select>;
 return <section className="a-appearance-settings a-appearance-preference-group a-chat-layout-settings" aria-labelledby={id} data-chat-layout-settings>
  <h2 id={id}>Chat layout</h2>
  <p>This browser only, separate from appearance profiles.</p>
  {error&&<p role="alert">{error}</p>}
  {row('Chat width',<>
   <select aria-label="Chat width" value={value.widthMode} onChange={event=>preference.set({widthMode:event.target.value})}>
    <option value="fixed">Maximum width</option><option value="percentage">Percentage of chat panel</option><option value="full">Full width</option>
   </select>
   {value.widthMode==='fixed'&&<WidthNumber id={id+'-width'} label="Maximum width (pixels)" value={value.width} min={480} max={2400} onChange={width=>preference.set({width})}/>}
   {value.widthMode==='percentage'&&<>
    <label htmlFor={id+'-slider'}>Chat panel width: {value.percentage}%</label>
    <input id={id+'-slider'} type="range" min="50" max="100" step="1" value={value.percentage} aria-label="Chat panel width" aria-valuetext={value.percentage+'%'} onChange={event=>preference.set({percentage:Number(event.target.value)})}/>
    <WidthNumber id={id+'-percent'} label="Percentage" value={value.percentage} min={50} max={100} onChange={percentage=>preference.set({percentage})}/>
   </>}
   {value.widthMode==='full'&&<span>100% of the available chat column</span>}
  </>,'Messages and the composer share this column. Narrow panels use the available width; your choice is kept.')}
  {row('Navigation starts',starting('navigation','Navigation starts'),'Starting choices apply to new chats, not the chat you are viewing. Manual choices are kept.')}
  {row('Canvas starts',starting('canvas','Canvas starts'),'Opens the chat overview when there is room, never an overlay over a narrow chat. Existing documents and manual visibility take priority.')}
 </section>;
}
export function useChatColumn(rootRef,preferenceValue,ready){
 const latest=useRef(preferenceValue);latest.current=preferenceValue;
 useLayoutEffect(()=>{
  const root=rootRef.current;if(!root||!ready)return;
  const messages=root.querySelector('.a-messages');
  const measure=()=>{
   const available=Math.min(root.clientWidth,messages?.clientWidth||root.clientWidth);
   const edge=root.clientWidth<=520?14:24;
   root.style.setProperty('--a-chat-column-width',chatColumnWidth(latest.current,available)+'px');
   root.style.setProperty('--a-chat-column-edge',edge+'px');
   root.style.setProperty('--a-chat-available-width',Math.max(0,available-edge*2)+'px');
  };
  measure();const resize=new ResizeObserver(measure);resize.observe(root);if(messages)resize.observe(messages);
  return()=>{resize.disconnect();root.style.removeProperty('--a-chat-column-width');root.style.removeProperty('--a-chat-column-edge');root.style.removeProperty('--a-chat-available-width')};
 },[ready,rootRef,preferenceValue.widthMode,preferenceValue.width,preferenceValue.percentage]);
}