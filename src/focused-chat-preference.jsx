import React,{useEffect,useId,useRef,useState} from 'react';
import {suggestionScope} from './transcript-suggestion.js';

// Published installation-owner settings are authoritative; no browser preference
// or delayed mutation receipt may replace a newer published choice.
export const focusedChatPreference=state=>state?.settings?.focusOnMyChats===true;
export const supportsFocusedChatPreference=state=>typeof state?.settings?.focusOnMyChats==='boolean'&&Number.isInteger(state.settings.focusOnMyChatsRevision)&&state.settings.focusOnMyChatsRevision>=0;
export function useFocusedChatPreference(state,act){
 const scope=suggestionScope(state),supported=supportsFocusedChatPreference(state),revision=state?.settings?.focusOnMyChatsRevision;
 const current=useRef({scope,supported,epoch:0}),pending=useRef(false),alive=useRef(true);
 const epoch=current.current.epoch+(current.current.scope!==scope||current.current.supported!==supported?1:0);
 current.current={scope,supported,revision,epoch};
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
 useEffect(()=>setError(''),[scope,supported,revision]);
 return [focusedChatPreference(state),async next=>{
  const isCurrent=()=>alive.current&&current.current.scope===scope&&current.current.epoch===epoch&&current.current.supported;
  if(!scope||!supported||!isCurrent()||current.current.revision!==revision||pending.current||typeof next!=='boolean')return false;
  pending.current=true;setBusy(true);setError('');
  try{
   // Reuse the dispatcher's existing queued-settings owner fence. This preference
   // is independent of suggestion capability, setup and browser-local options.
   const receipt=await act('settings.update',{patch:{focusOnMyChats:next},expectedFocusOnMyChatsRevision:revision},{suggestionIsCurrent:isCurrent});
   if(!isCurrent())return false;
   const saved=receipt?.result?.settings;
   if(receipt?.accepted!==true||receipt.result?.scope!=='installation-owner'||saved?.focusOnMyChats!==next||!Number.isInteger(saved?.focusOnMyChatsRevision)||saved.focusOnMyChatsRevision<=revision)throw Error('The change could not be confirmed. Review the saved setting before trying again.');
   return saved.focusOnMyChatsRevision>=current.current.revision;
  }catch(error){
   if(isCurrent()&&current.current.revision===revision)setError(error?.message||'Could not save. Review the saved setting before trying again.');
   return false;
  }finally{pending.current=false;if(alive.current)setBusy(false)}
 },error,busy];
}

export function FocusedChatSettings({state,act}){
 const [enabled,setEnabled,error,busy]=useFocusedChatPreference(state,act),id=useId();
 const available=!!suggestionScope(state)&&supportsFocusedChatPreference(state);
 return <section data-part="focused-chat-settings" aria-labelledby={id+'-label'}>
  <div className="a-settings-row">
   <div>
    <h4><label id={id+'-label'} htmlFor={id}>Focus on my chats</label></h4>
    <p id={id+'-help'}>Keep delegated threads under their originating conversation. Search and All still find them.</p>
   </div>
   <input id={id} type="checkbox" checked={enabled} disabled={!available||busy} aria-describedby={id+'-help '+id+'-scope'} onChange={event=>setEnabled(event.target.checked)}/>
  </div>
  <p id={id+'-scope'} className="a-caption">This choice syncs across this installation owner’s clients, not other hosts. Off by default.</p>
  {!available&&<p role="status">This setting is unavailable on this connection. Reconnect or update this Amplifier to use it.</p>}
  {busy&&<p role="status">Saving…</p>}
  {error&&<p role="alert">{error}</p>}
 </section>;
}