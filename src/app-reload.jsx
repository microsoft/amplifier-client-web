import React,{createContext,useContext,useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react';
import {RefreshCw} from 'lucide-react';
import {frontendBuild} from './feedback-diagnostics';
import {createAutoReload,createBuildDiscovery,hasActiveSelection,hasBlockingModal,isEditableElement,reloadWhenSaved} from './app-reload.js';
import './app-reload.css';
import {subscribeCanvasReload,hasLocalCanvasEdits,canvasReloadBlocked,canvasReloadMessage} from './canvas-reload-guard.js';
import {viewStorageOwner,flushViewStorage} from './view-storage.js';
import {NativeViewRestartContext} from './native-view-entry.jsx';
import {hasUnsavedSettings} from './settings-drafts.jsx';
import {retireMcpAppsForReload} from './mcp-app-teardown.js';

function nativeStorageUnavailable(){
 try{return Boolean(viewStorageOwner.identity()&&(!viewStorageOwner.attached()||!viewStorageOwner.ready()))}
 catch{return true}
}
function hasNativeViewIdentity(){
 try{return Boolean(viewStorageOwner.identity())}
 catch{return false}
}
function deferReload(message){
 return Object.assign(Error(message),{autoReloadDeferred:true});
}

export const AppReloadContext=createContext(null);
export function useAppReload({client,blocked,prepare,prepareRestart,canvasWorkspace,restartBlocked=()=>null}){
 const [installed,setInstalled]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const localDirty=useSyncExternalStore(subscribeCanvasReload,hasLocalCanvasEdits,()=>false);
 const workspace=useRef(canvasWorkspace);workspace.current=canvasWorkspace;
 const currentBlocked=useRef(blocked);currentBlocked.current=blocked;
 const reloadBlocked=blocked||(localDirty||canvasWorkspace?.views?.some(view=>view.dirty)?canvasReloadMessage:'');
 const currentReloadBlocked=useRef(reloadBlocked);currentReloadBlocked.current=reloadBlocked;
 const pending=useRef(false),filePickerOpen=useRef(false),preparation=useRef(prepare);preparation.current=prepare;
 const restartOwner=useContext(NativeViewRestartContext);
 const restart=useRef({restartBlocked,prepareRestart});restart.current={restartBlocked,prepareRestart};
 useLayoutEffect(()=>{
  if(!restartOwner||!hasNativeViewIdentity())return;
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
  ||filePickerOpen.current
  ||currentReloadBlocked.current
  ||canvasReloadBlocked(workspace.current)
  ||hasUnsavedSettings()
  ||restart.current.restartBlocked()
  ||nativeStorageUnavailable()
 );
 const runReload=async({automatic=false,isCancelled=()=>false,markAttempted=()=>{}}={})=>{
  if(!installed||currentReloadBlocked.current||pending.current){
   if(automatic)throw deferReload('Deferred automatic reload while busy.');
   return;
  }
  pending.current=true;setBusy(true);setError('');
  const assertHardReady=()=>{
   if(currentBlocked.current)throw automatic?deferReload(currentBlocked.current):Error(currentBlocked.current);
   if(canvasReloadBlocked(workspace.current))throw automatic?deferReload(canvasReloadMessage):Error(canvasReloadMessage);
  };
  const assertAutoReady=()=>{
   assertHardReady();
   if(!automatic)return;
   if(isCancelled())throw deferReload('Deferred automatic reload after user activity.');
   const away=document.hidden||!document.hasFocus();
   if(filePickerOpen.current||hasUnsavedSettings()||restart.current.restartBlocked()||hasBlockingModal()||hasActiveSelection()||isEditableElement(document.activeElement,{allowComposer:away})||nativeStorageUnavailable()){
    throw deferReload('Deferred automatic reload while active.');
   }
  };
  try{
   await reloadWhenSaved({
    prepare:async()=>{
     try{await preparation.current()}
     catch(e){
      if(automatic&&/draft changed while saving/i.test(String(e?.message||'')))throw deferReload(e.message);
      throw e;
     }
     if(hasNativeViewIdentity())await flushViewStorage();
    },
    assertReady:assertAutoReady,
    assertBeforeRetire:()=>{
     assertAutoReady();
     if(automatic)markAttempted();
    },
    assertBeforeReload:assertHardReady,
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
 // Track file pickers for the mount lifetime so a picker already open when
 // a new build is discovered still blocks automatic reload.
 useEffect(()=>{
  const isFileInput=node=>node?.tagName==='INPUT'&&node?.type==='file';
  const onCaptureClick=event=>{if(isFileInput(event.target)){filePickerOpen.current=true;autoReloadRef.current?.activity()}};
  const onFileDone=event=>{if(isFileInput(event.target)){filePickerOpen.current=false;autoReloadRef.current?.activity()}};
  const onWindowFocus=()=>{filePickerOpen.current=false;autoReloadRef.current?.refresh()};
  document.addEventListener('click',onCaptureClick,true);
  document.addEventListener('change',onFileDone,true);
  document.addEventListener('cancel',onFileDone,true);
  window.addEventListener('focus',onWindowFocus);
  return()=>{
   filePickerOpen.current=false;
   document.removeEventListener('click',onCaptureClick,true);
   document.removeEventListener('change',onFileDone,true);
   document.removeEventListener('cancel',onFileDone,true);
   window.removeEventListener('focus',onWindowFocus);
  };
 },[]);
 useEffect(()=>{
  if(!installed)return;
  const controller=createAutoReload({
   onReload:(_target,controls)=>runReload({automatic:true,...controls}),
   isBlocked:isAutoBlocked,
  });
  autoReloadRef.current=controller;
  controller.setTarget(installed);
  const onActivity=()=>controller.activity();
  const onRefresh=()=>controller.refresh();
  const activityEvents=['pointerdown','keydown','wheel','touchstart','input'];
  for(const name of activityEvents)window.addEventListener(name,onActivity,{passive:true,capture:true});
  window.addEventListener('blur',onRefresh);
  document.addEventListener('visibilitychange',onRefresh);
  return()=>{
   controller.dispose();
   autoReloadRef.current=null;
   for(const name of activityEvents)window.removeEventListener(name,onActivity,{capture:true});
   window.removeEventListener('blur',onRefresh);
   document.removeEventListener('visibilitychange',onRefresh);
  };
 },[installed?.id,installed?.version]);
 useEffect(()=>{autoReloadRef.current?.refresh()},[reloadBlocked,busy]);
 return {available:!!installed,version:installed?.version,busy,blocked:reloadBlocked,error,reload};
}
export function AppReloadNotice(){
 const update=useContext(AppReloadContext);if(!update?.available)return null;
 return <aside className="a-reload-notice" data-part="app-reload" aria-label="App update ready">
  <RefreshCw aria-hidden="true"/><div role="status"><strong>Update ready—reload to finish</strong><p>{update.blocked||(update.error?'Load the updated app in this tab. Your chats and saved settings stay in place.':'Amplifier will reload automatically when idle, or reload now. Your chats and saved settings stay in place.')}</p>{update.error&&<p role="alert">{update.error}</p>}</div>
  <button type="button" className="a-primary" disabled={update.busy||!!update.blocked} onClick={update.reload}>{update.busy?'Saving before reload…':'Reload now'}</button>
 </aside>;
}
