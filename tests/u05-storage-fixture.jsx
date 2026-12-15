import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {StorageSettings,WorkspaceCleanup} from '../src/storage-settings';
import {StorageCleanupSettings} from '../src/storage-cleanup-settings';
import {MaintenanceSettings} from '../src/maintenance';
import {SettingsPageContext} from '../src/settings-ui';

// This module exists only in the test Vite loopback. No real action client is
// imported. Unknown actions and every effect are refused by default.
let root=createRoot(document.getElementById('storage-fixture-mount')||document.getElementById('root')),serial=0;
window.u05Mount=(mode,config={})=>{
 window.u05Calls=[];sessionStorage.clear();
 root.render(<Fixture key={++serial} serial={serial} mode={mode} config={config}/>);
 return serial;
};
function Fixture({mode,config,serial}){
 const [state,setState]=useState({client:{id:'u05-client',hostInstanceId:'u05-host',historyScope:'u05-account'},sessions:[],view:{maintenanceDraft:{}},maintenance:{},...config.state});
 useEffect(()=>{window.u05Mounted=serial},[serial]);
 // Host state the producer publishes on its own: management phase and action status.
 useEffect(()=>{window.u05SetState=patch=>setState(old=>({...old,...patch}));return()=>{delete window.u05SetState}},[]);
 async function act(action,args={},options={}){
  window.u05Calls.push({action,args:structuredClone(args),options:structuredClone(options)});
  const ok=result=>({accepted:true,result});
  const deny={accepted:false,status:403,error:'U05 fixture refuses effects'};
  if(action==='view.update'){setState(old=>({...old,view:{...old.view,...args.patch}}));return ok({})}
  if(action==='storage.inspect'){
   if(config.holdWorkspaceRead&&args.category==='workspaces'){
    await new Promise(resolve=>{window.u05ReleaseWorkspaceRead=()=>{delete window.u05ReleaseWorkspaceRead;resolve();};});
   }
   if(config.measurementError)return {accepted:false,error:'U05 measurement error'};
   const key=args.category?(args.rootId?args.category+':'+args.rootId+(args.path?':'+args.path:''):args.category):'overview';
   return config.tree?.[key]?ok(config.tree[key]):{accepted:false,error:'U05 missing tree node'};
  }
  if(action==='storage.cleanup.read')return ok(config.report||{policy:{revision:4,enabled:false,keepDays:14,maxUnusedBytes:0,workspaceArchiveKeepDays:null,operationOutputKeepDays:null}});
  if(action==='storage.cleanup.run'&&Object.hasOwn(config,'cleanupResult'))return ok(config.cleanupResult);
  if(action==='storage.cleanup.preview')return ok(config.preview);
  if(action==='storage.cleanup.evidence')return ok(args.before?config.earlierEvidence:config.evidence);
  if(action==='workspace.deleteFilesPreview')return ok(config.workspaceReview);
  if(action==='storage.backupDeletePreview')return ok(config.backupReview);
  if(action==='maintenance.reset'&&!args.apply){
   setState(old=>({...old,maintenance:{...old.maintenance,resetPreview:{parts:args.parts,confirmationToken:'a'.repeat(32)}},
    actionStatus:{...old.actionStatus,'maintenance.reset':{commandId:options.id,phase:'ready'}}}));
   return {accepted:true,operationId:options.id};
  }
  if(action==='history.importFile'&&config.importHold){
   // The request is on its way: the test decides how the producer answers.
   const outcome=await new Promise(resolve=>{window.u05ReleaseImport=value=>{delete window.u05ReleaseImport;resolve(value)}});
   if(outcome==='accepted')return ok({});
   if(outcome==='unknown')return {unconfirmed:true,status:503,error:'U05 acknowledgement unknown'};
  }
  if(action==='history.importFile'){
   // Simulates the authoritative parser refusing malformed/partial content.
   const error=config.importError||'U05 parser refused malformed transcript';
   setState(old=>({...old,view:{...old.view,maintenanceDraft:{...old.view.maintenanceDraft,importError:error}}}));
   return {...deny,error};
  }
  if(action==='maintenance.repairInfo'){
   setState(old=>({...old,maintenance:{...old.maintenance,repairInfo:{schemaVersion:1,hostInstanceId:'u05-host',commandId:options.id,hostLabel:'U05 computer',status:'unverified',message:'U05 installation could not be verified.'}}}));return ok({});
  }
  if(config.unknownAction===action)return {unconfirmed:true,status:503,error:'U05 acknowledgement unknown'};
  return deny;
 }
 if(mode==='workspace')return <WorkspaceCleanup id="workspace-A" act={act}/>;
 if(mode==='cleanup')return <StorageCleanupSettings act={act}/>;
 if(['history','repair','reset'].includes(mode))return <SettingsPageContext.Provider value={mode}><MaintenanceSettings state={state} act={act}/></SettingsPageContext.Provider>;
 return <StorageSettings act={act}/>;
}
window.u05Mount('storage',{measurementError:true});
