import React,{useLayoutEffect,useState} from 'react';
import {ChevronDown,Monitor} from 'lucide-react';
import {nativeWindowEvent,nativeWindowState,openNativeComputers} from './native-window.js';

export function useNativeWindowState(){
  const [state,setState]=useState(()=>typeof window==='undefined'?null:nativeWindowState(window));
  useLayoutEffect(()=>{
    if(typeof window==='undefined'||!window?.addEventListener)return;
    const changed=()=>setState(nativeWindowState(window));
    // Native publishes the next measured geometry after resize/zoom. Keep this
    // focused control mounted while the prior rectangle is briefly out of date.
    window.addEventListener(nativeWindowEvent,changed);changed();
    return()=>window.removeEventListener(nativeWindowEvent,changed);
  },[]);
  return state;
}

export function NativeComputerButton(){
  const state=useNativeWindowState();
  if(!state)return null;
  return <button type="button" className="a-native-computer" aria-haspopup="menu"
    aria-label={`Computer: ${state.computerName}`} title={`Switch computer — ${state.computerName}`}
    onClick={event=>openNativeComputers(window,event.currentTarget,event.nativeEvent)}>
    <Monitor aria-hidden="true"/><span>{state.computerName}</span><ChevronDown aria-hidden="true"/>
  </button>;
}
