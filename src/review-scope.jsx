import {useEffect,useReducer,useRef} from 'react';
import {authenticationBoundary,onAuthenticationChange,onAuthenticationBaseline} from './api';

// Review drafts and delayed results belong to one host/account/chat. Retain no
// action payload here; current transport authentication owns readiness.
export function useReviewScope(state,sessionId){
 const [,refresh]=useReducer(value=>value+1,0),owner=useRef(null),client=state?.client;
 const boundary=authenticationBoundary(),generation=boundary.generation;
 const scope=JSON.stringify([client?.historyScope??null,client?.hostInstanceId??null,sessionId??null]);
 const waiting=!!state&&(!client?.historyScope||!client.hostInstanceId||generation>0&&(
  boundary.baseline?.generation!==generation||boundary.baseline.scope!==client.historyScope||boundary.baseline.host!==client.hostInstanceId));
 const key=JSON.stringify([scope,generation]);
 owner.current=waiting?null:key;
 useEffect(()=>{
  owner.current=waiting?null:key;
  const stop=onAuthenticationChange(()=>{owner.current=null;refresh()});
  const ready=onAuthenticationBaseline(refresh);
  return()=>{owner.current=null;stop();ready()};
 },[]);
 return {scope,key,waiting,isCurrent:()=>owner.current===key&&authenticationBoundary().generation===generation};
}