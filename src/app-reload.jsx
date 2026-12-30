import React,{createContext,useContext,useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react';
import {RefreshCw} from 'lucide-react';
import {frontendBuild} from './feedback-diagnostics';
import {createAutoReload,createBuildDiscovery,isEditableElement,reloadWhenSaved} from './app-reload.js';
import './app-reload.css';
import {subscribeCanvasReload,hasLocalCanvasEdits,canvasReloadBlocked,canvasReloadMessage} from './canvas-reload-guard.js';
import {viewStorageOwner,flushViewStorage} from './view-storage.js';
import {NativeViewRestartContext} from './native-view-entry.jsx';
import {hasUnsavedSettings} from './settings-drafts.jsx';
import {retireMcpAppsForReload} from './mcp-app-teardown.js';

export const AppReloadContext=createContext(null);
export function useAppReload({client,blocked,prepare,prepareRestart,canvasWorkspace,restartBlocked=()=>null}){
 const [installed,setInstalled]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const localDirty=useSyncExternalStore(subscribeCanvasReload,hasLocalCanvasEdits,()=>false);
 const workspace=useRef(canvasWorkspace);workspace.current=canvasWorkspace;
 const currentBlocked=useRef(blocked);currentBlocked.current=blocked;
 const reloadBlocked=blocked||(localDirty||canvasWorkspace?.views?.some(view=>view.dirty)?canvasReloadMessage:'');
 const currentReloadBlocked=useRef(reloadBlocked);currentReloadBlocked.current=reloadBlocked;
 const pending=useRef(false),preparation=useRef(prepare);preparation.current=prepare;
 const restartOwner=useContext(NativeViewRestartContext);
 const restart=useRef({restartBlocked,prepareRestart});restart.current={restartBlocked,prepareRestart};
 useLayoutEffect(()=>{
  if(!restartOwner||!viewStorageOwner.identity())return;
  const owner={
   blocked:()=>!viewStorageOwner.attached()?'not-ready':
    hasUnsavedSettings()||canvasReloadBlocked(workspace.current)?'unsaved-editor':
    currentBlocked.current?'local-effect':restart.current.restartBlocked()||(!viewStorageOwner.ready()?'storage-unavailable':null),
   prepare:async()=>{await restart.current.prepareRestart();await flushViewStorage()},
  };
  restartOwner.current=owner;
  return()=>{if(restartOwner.current===owner)restartOwner.current=null};
 },[restartOwner]);
 const discovery=useRef(null);
 useEffect(()=>{
  const owner=createBuildDiscovery({loaded:frontendBuild,onInstalled:setInstalled});discovery.current=owner;
  window.addEventListener('focus',owner.wake);window.addEventListener('online',owner.wake);document.addEventListener('visibilitychange',owner.wake);
  return()=>{owner.dispose();discovery.current=null;window.removeEventListener('focus',owner.wake);window.removeEventListener('online',owner.wake);document.removeEventListener('visibilitychange',owner.wake)};
 },[]);
 useEffect(()=>discovery.current?.observe(client),[client]);
 const isAutoBlocked=()=>Boolean(
  pending.current
  ||currentReloadBlocked.current
  ||canvasReloadBlocked(workspace.current)
  ||hasUnsavedSettings()
  ||restart.current.restartBlocked()
  ||(viewStorageOwner.identity()&&(!viewStorageOwner.attached()||!viewStorageOwner.ready()))
 );
 const runReload=async({automatic=false}={})=>{
  if(!installed||currentReloadBlocked.current||pending.current)return;
  pending.current=true;setBusy(true);setError('');
  const assertReady=()=>{
   if(currentBlocked.current)throw Error(currentBlocked.current);
   if(canvasReloadBlocked(workspace.current))throw Error(canvasReloadMessage);
   if(automatic){
    const away=document.hidden||!document.hasFocus();
    if(hasUnsavedSettings()||restart.current.restartBlocked()||Boolean(document.querySelector('dialog[open]'))||Boolean(window.getSelection()?.toString())||(!away&&isEditableElement(document.activeElement))){
     throw Object.assign(Error('Deferred automatic reload while active.'),{autoReloadDeferred:true});
    }
    if(viewStorageOwner.identity()&&(!viewStorageOwner.attached()||!viewStorageOwner.ready())){
     throw Object.assign(Error('Deferred automatic reload while view storage settles.'),{autoReloadDeferred:true});
    }
   }
  };
  try{
   await reloadWhenSaved({
    prepare:async()=>{
     await preparation.current();
     if(viewStorageOwner.identity())await flushViewStorage();
    },
    assertReady,
    retire:retireMcpAppsForReload,
    reload:()=>window.location.reload(),
   });
  }catch(e){
   if(!automatic||!e?.autoReloadDeferred)setError(e.message||'Your changes could not be saved. Try again when connected.');
   pending.current=false;setBusy(false);
   if(automatic)throw e;
  }
 };
 const reload=()=>runReload({automatic:false});
 const autoReloadRef=useRef(null);
 useEffect(()=>{
  if(!installed)return;
  const controller=createAutoReload({
   onReload:()=>runReload({automatic:true}),
   isBlocked:isAutoBlocked,
  });
  autoReloadRef.current=controller;
  controller.setTarget(installed);
  const onActivity=()=>controller.activity();
  const onRefresh=()=>controller.refresh();
  const activityEvents=['pointerdown','keydown','wheel','touchstart','input'];
  for(const name of activityEvents)window.addEventListener(name,onActivity,{passive:true,capture:true});
  window.addEventListener('focus',onRefresh);
  window.addEventListener('blur',onRefresh);
  document.addEventListener('visibilitychange',onRefresh);
  document.addEventListener('selectionchange',onRefresh);
  document.addEventListener('focusin',onRefresh);
  document.addEventListener('focusout',onRefresh);
  return()=>{
   controller.dispose();
   autoReloadRef.current=null;
   for(const name of activityEvents)window.removeEventListener(name,onActivity,{capture:true});
   window.removeEventListener('focus',onRefresh);
   window.removeEventListener('blur',onRefresh);
   document.removeEventListener('visibilitychange',onRefresh);
   document.removeEventListener('selectionchange',onRefresh);
   document.removeEventListener('focusin',onRefresh);
   document.removeEventListener('focusout',onRefresh);
  };
 },[installed?.id,installed?.version]);
 useEffect(()=>{autoReloadRef.current?.refresh()},[reloadBlocked,busy]);
 return {available:!!installed,version:installed?.version,busy,blocked:reloadBlocked,error,reload};
}
export function AppReloadNotice(){
 const update=useContext(AppReloadContext);if(!update?.available)return null;
 return <aside className="a-reload-notice" data-part="app-reload" aria-label="App update ready">
  <RefreshCw aria-hidden="true"/><div role="status"><strong>Update ready—reload to finish</strong><p>{update.blocked||'Amplifier will reload automatically when idle, or reload now. Your chats and saved settings stay in place.'}</p>{update.error&&<p role="alert">{update.error}</p>}</div>
  <button type="button" className="a-primary" disabled={update.busy||!!update.blocked} onClick={update.reload}>{update.busy?'Saving before reload…':'Reload now'}</button>
 </aside>;
}
