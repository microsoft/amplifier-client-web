import React,{createContext,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {attachClient,onAuthenticationChange} from './api.js';
import {viewStorageOwner} from './view-storage.js';
import {installNativeViewLifecycle} from '../public/native-view-lifecycle.js';

export const NativeViewRestartContext=createContext(null);

// Native recovery readers mount only after the ordinary authenticated attach.
// That same attach promise is reused by App's existing stream/connection owner.
export function NativeViewEntry({children,fallback}){
 const [native]=useState(()=>{try{return !!viewStorageOwner.identity()}catch{return true}});
 const [ready,setReady]=useState(false),[error,setError]=useState(''),[signIn,setSignIn]=useState(false),[attempt,setAttempt]=useState(0);
 const restart=useRef(null);
 useLayoutEffect(()=>{
  if(!native)return;
  // Before attach, or after sign-out, no private editor is mounted. Network
  // availability is not a dependency of closing that idle entry page.
  return installNativeViewLifecycle(window,{identity:viewStorageOwner.identity,
   blocked:()=>restart.current?.blocked()||(viewStorageOwner.unsaved()?'storage-unavailable':null),prepare:()=>restart.current?.prepare()});
 },[native]);
 useEffect(()=>{
  if(!native)return;
  return onAuthenticationChange(()=>{
   // A new document gets a fresh client ID. Never attach another sign-in to the
   // writable client that this document used before its authentication changed.
   setReady(false);setSignIn(true);setError('Sign in to reconnect to Amplifier.');
  });
 },[native]);
 useEffect(()=>{
  if(!native)return;
  let active=true;const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),10000);
  setError('');
  Promise.resolve().then(()=>attachClient(controller.signal)).then(()=>{
   if(active&&viewStorageOwner.attached())setReady(true);
  }).catch(cause=>{
   if(!active)return;
   setSignIn(cause.status===401||cause.authenticationChanged===true);
   setError(cause.status===401||cause.authenticationChanged?'Sign in to reconnect to Amplifier.':'This window could not reconnect. Your saved work was kept.');
  }).finally(()=>clearTimeout(timer));
  return()=>{active=false;clearTimeout(timer);controller.abort()};
 },[native,attempt]);
 return <NativeViewRestartContext.Provider value={restart}>{!native||ready?children:fallback({authenticationRequired:signIn,error,retry:()=>signIn?window.location.reload():setAttempt(value=>value+1)})}</NativeViewRestartContext.Provider>;
}
