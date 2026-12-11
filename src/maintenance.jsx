import {viewStorage} from './view-storage.js';
import {NotificationSettings} from './notification-settings';
import {HistoryCleanup} from './history-cleanup';
import {authenticationBoundary,request} from './api';
import {InstallationRepair} from './installation-repair.jsx';
import {WorkingLabel} from './working-label';
import {SettingsActions} from './settings-layout';
import {ActivityRegion} from './activity-region';
import {DiagnosticsSettings} from './diagnostics';
import {SettingsGroup,SettingsPageContext,FileDrop,PathField,ResultNotice} from './settings-ui';
import React,{useRef,useState,useContext,useEffect} from 'react';
import {transcriptFileArgs} from './history-import';
import {cleanStartKey,cleanStartReference,saveCleanStartReference,clearCleanStartReference,readCleanStartCompletion} from '../public/reset-status.js';
export function MaintenanceSettings({state,act,projectOnly=false}){
 const page=useContext(SettingsPageContext);
 useEffect(()=>{if(page==='notifications')act('notifications.get');},[page]);
 const session=state.sessions?.find(s=>s.id===state.selectedSessionId),draft=(projectOnly?state.view?.projectPermissionsDraft:state.view?.maintenanceDraft)||{},prefs=((!projectOnly||state.permissions?.workspace===session?.workspace)&&state.permissions?.scope===(projectOnly?(state.view?.projectPermissionsDraft?.scope==='local'?'local':'project'):'global')?state.permissions:{})||{},notify=state.notificationSettings||{},busy=state.management?.phase==='working';
 const permissionsLoaded=state.permissions?.scope===(projectOnly?(draft.scope==='local'?'local':'project'):'global')&&(!projectOnly||state.permissions?.workspace===session?.workspace);
 const permissionReadError=state.actionStatus?.['permissions.get']?.phase==='error'?state.actionStatus['permissions.get'].error:'';
 const pending=action=>{const operation=state.actionStatus?.[action];return ['queued','working'].includes(operation?.phase)&&(!operation.target?.sessionId||operation.target.sessionId===session?.id)};
 // The import trigger and the backup button each follow their own action. The
 // page-wide phase also turns to working for reads, among them the repair read
 // that Backup and repair sends by itself when it opens, and the host serializes
 // mutations itself, so that phase is not an admission fence for either.
 const importing=pending('history.importFile'),backingUp=pending('maintenance.backup');
 const set=patch=>act('view.update',{patch:{[projectOnly?'projectPermissionsDraft':'maintenanceDraft']:{...draft,...patch}}});
 const scope=projectOnly?(draft.scope==='local'?'local':'project'):'global';
 useEffect(()=>{if(page==='permissions')act('permissions.get',{...(session?{sessionId:session.id}:{}),scope})},[page,scope,session?.workspace]);
 const call=(name,args={})=>act(name,{...(session?{sessionId:session.id}:{}),...args});
 const [savingPermissions,setSavingPermissions]=useState(false),[permissionsError,setPermissionsError]=useState(''),permissionSave=useRef(false);
 const permissionsBusy=savingPermissions||pending('permissions.save');
 const savePermissions=async()=>{
  if(permissionSave.current||permissionsBusy||!permissionsLoaded||projectOnly&&!session)return;
  permissionSave.current=true;setSavingPermissions(true);setPermissionsError('');
  try{
   const receipt=await call('permissions.save',{scope,allowed:(draft.allowed??(prefs.allowed||[]).join('\n')).split('\n').filter(Boolean),denied:(draft.denied??(prefs.denied||[]).join('\n')).split('\n').filter(Boolean)});
   if(receipt?.accepted!==true)setPermissionsError('Could not save file access settings. Your entries are kept. Try again.');
  }catch{setPermissionsError('Could not save file access settings. Your entries are kept. Try again.');}
  finally{permissionSave.current=false;setSavingPermissions(false);}
 };
 return <div data-part="maintenance">
 <DiagnosticsSettings state={state} act={act}/>
 <SettingsGroup id="history" title="Conversation history" state={state} act={act}><p>Your CLI projects and conversations appear automatically in the workspace sidebar. Open a chat there to continue the same conversation, or export its transcript from Chat → Share or save.</p><div className="a-selection-card"><h4>Import a conversation file</h4><p>Load a Unified JSON export or CLI JSONL transcript as a new conversation.</p><div className="a-form-grid"><div><label htmlFor="history-import-title">Conversation title (optional)</label><input id="history-import-title" value={draft.importTitle||''} data-action="view.update" onChange={e=>set({importTitle:e.target.value})}/></div><details><summary>Advanced import options</summary><label htmlFor="history-import-bundle">Bundle override (optional)</label><input id="history-import-bundle" value={draft.importBundle||''} data-action="view.update" onChange={e=>set({importBundle:e.target.value})} placeholder="Use the export’s bundle"/></details></div><label htmlFor="history-import-file">Choose JSON or JSONL (up to 1 MB)</label><FileDrop id="history-import-file" accept=".json,.jsonl,application/json,application/x-ndjson" disabled={importing} action="history.importFile" label="Choose a conversation" workingLabel="Importing conversation…" hint="Drop JSON or JSONL here · up to 1 MB" onFile={async file=>{const args=await transcriptFileArgs(file,{title:draft.importTitle,bundle:draft.importBundle});set({importError:''});await act('history.importFile',args)}}/>{draft.importError&&<p className="a-danger" role="alert">{draft.importError}</p>}<p className="a-caption">Original transcript entries are preserved. Imported jobs do not restart automatically.</p></div><HistoryCleanup state={state} act={act}/></SettingsGroup>
 <SettingsGroup id="permissions" title="File access" state={state} act={act}>
  <ActivityRegion className="a-settings-page-body" name="permissions-preferences" busy={pending('permissions.get')}>
   <p>File tools can write within your project by default. Add other allowed locations below. Denied locations take precedence, and individual tools may apply stricter limits. Shell commands and other tools can have separate policies.</p>
   <p className="a-caption">These fields edit write overrides at the selected scope. Empty fields do not show all effective access: inherited settings and bundle restrictions can still apply.</p>
   {permissionReadError&&<ResultNotice phase="error" message={permissionReadError}/>}
   <fieldset className="a-permissions-fields" disabled={permissionsBusy}>
    {projectOnly?<label>Edit overrides for<select value={scope} data-action="view.update" onChange={e=>set({scope:e.target.value,allowed:null,denied:null})}><option value="project">This project</option><option value="local">This computer’s project settings</option></select></label>:<p>Applies to all projects. Project-specific overrides are in Chat → Advanced → Project file access.</p>}
    <button className="a-soft" aria-busy={pending('permissions.get')||undefined} data-action="permissions.get" disabled={projectOnly&&!session} onClick={()=>call('permissions.get',{scope})}>Load permissions</button>
    <label htmlFor="allowed-folders">Allowed folders (one per line)</label><PathField id="allowed-folders" multiline directory state={state} act={act} value={draft.allowed??(prefs.allowed||[]).join('\n')} onChange={allowed=>set({allowed})}/>
    <label htmlFor="denied-folders">Denied folders (one per line)</label><PathField id="denied-folders" multiline directory state={state} act={act} value={draft.denied??(prefs.denied||[]).join('\n')} onChange={denied=>set({denied})}/>
   </fieldset>
   <SettingsActions><button className="a-primary" disabled={!permissionsLoaded||projectOnly&&!session||busy||permissionsBusy} aria-busy={permissionsBusy||undefined} data-operation-pending={permissionsBusy||undefined} data-action="permissions.save" onClick={savePermissions}><WorkingLabel active={permissionsBusy} working="Saving…">Save permissions</WorkingLabel></button></SettingsActions>
   {permissionsBusy&&<ResultNotice phase="working" message="Saving file access settings…"/>}{permissionsError&&<ResultNotice phase="error" message={permissionsError}/>}
   {!permissionsBusy&&!permissionsError&&prefs.detail&&<p>{prefs.detail}</p>}
  </ActivityRegion>
 </SettingsGroup>
 <SettingsGroup id="notifications" title="Notifications" state={state} act={act}><NotificationSettings state={state} act={act}/></SettingsGroup>
 <SettingsGroup id="automation" title="Terminal and automation" state={state} act={act}><p>Run a task without opening the web app. It uses the same Amplifier host, saved configuration, and tool permissions.</p><pre className="a-state-view">{'amplifier-unified run "Summarize the changes in this workspace"\namplifier-unified run "Review this project" --output-format json\namplifier-unified continue --resume SESSION_ID "Continue the work"'}</pre><p className="a-caption">Use --bundle to choose a bundle and --provider / --model to select a model. JSON output is suitable for scripts; json-trace also includes execution events. Headless runs cannot answer an interactive approval prompt.</p></SettingsGroup>
 {/* The backup comes before the repair section. That section changes height
     when the read it sends by itself ends, and a control below it would move
     away from a press that is already on its way. */}
 <SettingsGroup id="repair" title="Backup and repair" state={state} act={act}><h4>Private backup</h4><p>Save a copy of your configuration, saved AI accounts, and conversations before making other changes.</p><button className="a-soft" aria-busy={backingUp||undefined} data-action="maintenance.backup" disabled={backingUp} onClick={()=>act('maintenance.backup')}>Create full backup</button><p className="a-caption">Backups contain credentials and are not encrypted. Keep them private.</p>{state.maintenance?.backup&&<p className="a-caption a-wrap">Saved backup: {state.maintenance.backup}</p>}{state.actionStatus?.['maintenance.backup']?.phase==='error'&&<p role="alert">The backup did not finish. Your existing data was kept.</p>}<InstallationRepair state={state} act={act}/><p className="a-caption">Reset is separate under Privacy and data. Use Repair to fix the app without clearing its settings or conversations.</p></SettingsGroup>
 <SettingsGroup id="reset" title="Reset" state={state} act={act}><ResetSettings state={state} act={act}/></SettingsGroup>
 </div>;
}

const resetReferencePrefix='amplifier.preference-reset.pending.v1:';
const resetReferenceChanges=new EventTarget();
export async function readResetCompletion(id){
 const path='/managementResults/'+id.replaceAll('~','~0').replaceAll('/','~1');
 const result=await request('/api/state/detail?'+new URLSearchParams({path,limit:'3'}));
 if(result.path!==path||result.type!=='object'||result.nextOffset!==null||!Array.isArray(result.items))return null;
 const items=result.items,keys=items.map(item=>item.key);
 if(![2,3].includes(keys.length)||new Set(keys).size!==keys.length||!keys.includes('phase')||!keys.includes('error')||
   keys.some(key=>!['phase','error','preferenceEffect'].includes(key)))return null;
 const value=Object.fromEntries(items.map(item=>[item.key,item.value]));
 if(!['ready','error'].includes(value.phase)||value.error!==null&&typeof value.error!=='string'||
   keys.includes('preferenceEffect')&&(value.phase!=='error'||value.preferenceEffect!=='none'))return null;
 return value;
}
function resetReference(key){
 try{
  const text=viewStorage.getItem(key);if(!text)return null;
  const value=JSON.parse(text);
  return value?.apply===true&&typeof value.commandId==='string'&&value.commandId&&
   typeof value.host==='string'&&typeof value.account==='string'&&typeof value.client==='string'?{...value,restored:true}:{unreadable:true,apply:true};
 }catch{return {unreadable:true,apply:true}}
}
function clearResetReference(key,id,notify=false){
 const saved=resetReference(key);
 if(saved&&saved.commandId!==id)throw Error('Another Reset request needs its own result check.');
 viewStorage.removeItem(key);
 if(viewStorage.getItem(key))throw Error('Could not clear the saved Reset request. Check its result again before another reset.');
 if(notify)resetReferenceChanges.dispatchEvent(new Event('change'));
}
export function PreferenceReset(props){
 const {client={}}=props.state;
 return <PreferenceResetReview key={JSON.stringify([client.historyScope,client.hostInstanceId,client.id])}
  {...props} account={client.historyScope||''} host={client.hostInstanceId||''} client={client.id||''}/>;
}
export function CleanStartReset(props){
 const {client={}}=props.state;
 return <PreferenceResetReview key={JSON.stringify([client.historyScope,client.hostInstanceId,client.id])}
  {...props} scope="cleanStart" account={client.historyScope||''} host={client.hostInstanceId||''} client={client.id||''}/>;
}
export function ResetSettings(props){
 const [scope,setScope]=useState(()=>cleanStartReference()?'cleanStart':'preferences'),[busy,setBusy]=useState(false);
 return <><fieldset disabled={busy}><legend>What would you like to reset?</legend>
  <label><input type="radio" name="reset-scope" checked={scope==='preferences'} onChange={()=>setScope('preferences')}/> Preferences only</label>
  <label><input type="radio" name="reset-scope" checked={scope==='cleanStart'} onChange={()=>setScope('cleanStart')}/> Start fresh</label>
 </fieldset>{scope==='cleanStart'?<CleanStartReset {...props} onBusyChange={setBusy}/>:<PreferenceReset {...props} onBusyChange={setBusy}/>}</>;
}
function validCleanPreview(value){
 const shared=value.sharedScope,validShared=shared&&typeof shared.path==='string'&&shared.path.length<=4096&&
  typeof shared.detail==='string'&&shared.detail.length<=4096&&typeof shared.affectsOtherApps==='boolean';
 return typeof value.allowed==='boolean'&&typeof value.sharedHome==='boolean'&&typeof value.requiresSharedHomeConsent==='boolean'&&
  typeof value.message==='string'&&value.message.length<=4096&&
  ['changes','retained','externalCredentialsRetained'].every(key=>Array.isArray(value[key])&&value[key].length<=40&&value[key].every(row=>typeof row==='string'&&row.length<=4096))&&
  (value.allowed?validShared&&!value.requiresSharedHomeConsent&&(!shared.affectsOtherApps||value.sharedHome)&&
    ['confirmationToken','operationId'].every(key=>typeof value[key]==='string'&&/^[a-f0-9]{32}$/.test(value[key])):
    !value.confirmationToken&&!value.operationId&&(!value.requiresSharedHomeConsent||validShared));
}
function PreferenceResetReview({state,act,readCompletion=readResetCompletion,readCleanCompletion=readCleanStartCompletion,scope='preferences',account,host,client,onBusyChange}){
 const full=scope==='cleanStart',key=full?cleanStartKey:resetReferencePrefix+account,sourceReady=!!account&&!!host&&!!client;
 const readReference=()=>full?cleanStartReference():resetReference(key);
 const clearReference=id=>full?clearCleanStartReference(id):clearResetReference(key,id);
 const [pending,setPending]=useState(()=>full?readReference():sourceReady?readReference():null),[review,setReview]=useState(null);
 const [sharedConsent,setSharedConsent]=useState(false);
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[checking,setChecking]=useState(false),[finished,setFinished]=useState(false);
 const owner=useRef(pending),alive=useRef(true),trigger=useRef(null),heading=useRef(null),focusOwner=useRef(null);
 const operation=state.actionStatus?.['maintenance.reset'],preview=state.maintenance?.resetPreview;
 const pendingScope=pending&&!pending.unreadable&&(full||sourceReady&&pending.account===account);
 const pendingSource=pendingScope&&pending.host===host&&pending.client===client;
 // The authenticated scope includes sign-in, owner and data-root identity. It
 // survives a host restart; only the saved command's result may follow it.
 const canReadPending=pendingScope&&pending.apply;
 const currentReview=review&&review.host===host&&review.client===client&&review.account===account&&
  operation?.commandId===review.commandId&&operation.phase==='ready'&&
  Array.isArray(preview?.parts)&&preview.parts.length===1&&preview.parts[0]===scope&&(!full||validCleanPreview(preview));
 const matching=currentReview&&preview?.confirmationToken===review.token&&(!full||preview.allowed===true&&preview.operationId===review.operationId&&preview.sharedHome===review.sharedHome);
 const consentRequired=full&&currentReview&&preview.allowed===false&&preview.requiresSharedHomeConsent===true;
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
 useEffect(()=>{onBusyChange?.(!!pending?.apply);return()=>onBusyChange?.(false)},[!!pending?.apply,onBusyChange]);
 const clearPending=()=>{owner.current=null;setPending(null);setChecking(false)};
 function complete(current,result){
  if(!alive.current||owner.current!==current)return;
  if(full&&current.apply&&result.phase==='unchanged'){
   if(result.operationId!==current.operationId||result.scope!=='cleanStart')return;
   try{clearReference(current.commandId)}catch(error){setError(error.message);return}
   clearPending();setReview(null);setError('');setNotice('Start fresh did not change settings or access. Review it again after current work finishes.');return;
  }
  if(result.phase!=='ready'){
   if(!full&&current.apply&&result.phase==='error'&&result.preferenceEffect==='none'){
    try{clearReference(current.commandId)}catch(error){setError(error.message);return}
    clearPending();setReview(null);setError((result.error||'Reset could not use that preview.')+' Nothing was reset. Review Reset again to continue.');
   }
   else if(current.apply)setError('Reset could not confirm all its changes. '+(full?'Some settings or access may have changed.':'Some preferences may have changed.')+' Check the result; Reset will not be repeated.');
   else{clearPending();setError((result.error||'Could not prepare Reset.')+' Nothing was changed.');}
   return;
  }
  if(current.apply){
   if(full&&(result.operationId!==current.operationId||result.scope!=='cleanStart'))return;
   try{clearReference(current.commandId)}catch(error){setError('Reset completed. '+error.message);return}
   clearPending();setError('');setFinished(full);setNotice(full?'Start fresh finished. Your chats and files were kept. Sign in to set up your connections again.':'Preferences reset. Your chats, drafts, queued messages, connections, and browser appearance were kept.');return;
  }
  // Only the current command's terminal state may lend its preview token.
  if(operation?.commandId!==current.commandId||operation.phase!=='ready'||
    !Array.isArray(preview?.parts)||preview.parts.length!==1||preview.parts[0]!==scope||
    (full?!validCleanPreview(preview):typeof preview.confirmationToken!=='string'||!/^[a-f0-9]{32}$/.test(preview.confirmationToken))){
   clearPending();setError('This Reset preview could not be confirmed. Review it again; nothing was changed.');return;
  }
  clearPending();setError('');setSharedConsent(false);setReview({...current,token:preview.confirmationToken,...(full?{operationId:preview.operationId,sharedHome:preview.sharedHome}:{})});
 }
 useEffect(()=>{
  if(!pendingSource||operation?.commandId!==pending.commandId||!['ready','error'].includes(operation.phase))return;
  // Clean-start sign-out and its private journal have a separate commit. A
  // live state update is a cue to read that outcome, not completion authority.
  if(full&&pending.apply){void checkResult()}
  else complete(pending,operation);
 },[pending,operation?.commandId,operation?.phase,operation?.preferenceEffect,pendingSource,preview,state.maintenance?.operationId,state.maintenance?.phase]);
 useEffect(()=>{
  const reconcile=()=>{
   const current=owner.current;
   if(current?.apply&&!readReference()){
    clearPending();setError('The earlier Reset request was refused before it started. Review Reset again to continue.');
   }
  };
  resetReferenceChanges.addEventListener('change',reconcile);reconcile();
  return()=>resetReferenceChanges.removeEventListener('change',reconcile);
 },[key]);
 useEffect(()=>{
  const focused=globalThis.document?.activeElement;
  if(review&&(matching||consentRequired)&&(focusOwner.current===focused||focused===globalThis.document?.body&&focusOwner.current&&!focusOwner.current.isConnected))heading.current?.focus({preventScroll:true});
 },[review,matching,consentRequired]);
 async function run(apply=false,sharedHome=false){
  if(owner.current||!sourceReady||apply&&!matching)return;
  if(!full&&cleanStartReference()||full&&resetReference(resetReferencePrefix+account)){
   setError('Check the earlier Reset result before starting another reset.');return;
  }
  const retained=readReference();
  if(retained){owner.current=retained;setPending(retained);setReview(null);return;}
  const current={apply,commandId:crypto.randomUUID(),account,host,client,...(full&&apply?{token:review.token,operationId:review.operationId}:{})};
  const token=apply?review.token:null;
  if(full&&apply)sharedHome=review.sharedHome;
  if(apply){
   try{
    if(full)saveCleanStartReference(current);
    else{const encoded=JSON.stringify(current);viewStorage.setItem(key,encoded);
    if(viewStorage.getItem(key)!==encoded)throw Error('Reference not saved.');}
   }catch{setError('This browser could not keep track of the Reset request. Nothing was submitted. Allow session storage before trying again.');return;}
  }
  focusOwner.current=globalThis.document?.activeElement;owner.current=current;setPending(current);setReview(null);setError('');setNotice('');setFinished(false);
  try{
   const result=await act('maintenance.reset',{parts:[scope],...(full?{sharedHome}:{}),...(apply?{apply:true,confirmation:'RESET',confirmationToken:token,...(full?{operationId:current.operationId}:{})}:{})},
    {id:current.commandId,propagateError:true});
   if(result?.accepted===false)throw Object.assign(Error(result.error||'Reset was not accepted.'),{accepted:false});
   if(!alive.current||owner.current!==current)return;
   if(result?.accepted!==true||result.operationId!==current.commandId)throw Error('Unconfirmed Reset acknowledgement.');
  }catch(error){
   if(error.accepted===false&&apply&&!alive.current){try{if(full)clearReference(current.commandId);else clearResetReference(key,current.commandId,true)}catch{}}
   if(!alive.current||owner.current!==current)return;
   if(error.accepted===false){
    try{if(apply)clearReference(current.commandId);clearPending();setError(error.message+' Nothing was reset.');}
    catch(error){setError(error.message)}
   }else if(apply)setError('The Reset result is unknown. Check its result; Reset will not be sent again.');
   else{clearPending();setError('Could not load a Reset preview. Nothing was changed. You can review it again.');}
  }
 }
 async function checkResult(){
  const current=owner.current;
  if(!current?.apply||!canReadPending||checking)return;
  if(full){
   setChecking(true);setError('');
   try{
    const result=await readCleanCompletion(current);
    if(!alive.current||owner.current!==current)return;
    const saved=readReference();
    if(!saved||saved.commandId!==current.commandId||saved.token!==current.token){setError('The saved request changed. Reload this page to check it.');return}
    if(['ready','unchanged'].includes(result?.phase))complete(current,result);
    else setError(result?.phase==='accepted'?'Start fresh is still being checked. It will not be repeated.':'The Start fresh result is still unknown. It will not be repeated.');
   }catch{if(alive.current&&owner.current===current)setError('Could not check the Start fresh result. It will not be repeated.');}
   finally{if(alive.current&&owner.current===current)setChecking(false)}
   return;
  }
  const authentication=authenticationBoundary();
  if(authentication.baseline?.scope&&authentication.baseline.scope!==account||authentication.generation>0&&!authentication.baseline){
   setError('Wait for the connected app to confirm this account before checking Reset. Its result is still unknown.');return;
  }
  setChecking(true);setError('');
  try{
   const result=await readCompletion(current.commandId);
   if(!alive.current||owner.current!==current)return;
   const latestAuthentication=authenticationBoundary();
   if(latestAuthentication.generation!==authentication.generation||latestAuthentication.baseline?.scope&&latestAuthentication.baseline.scope!==account){
    setError('The app connection changed while checking Reset. Its result is still unknown; Reset will not be sent again.');return;
   }
   if(result&&['ready','error'].includes(result.phase))complete(current,result);
   else setError('The Reset result is still unknown. Reset will not be sent again.');
  }catch{if(alive.current&&owner.current===current)setError('Could not check the Reset result. Reset will not be sent again.');}
  finally{if(alive.current&&owner.current===current)setChecking(false)}
 }
 function cancel(){
  if(owner.current?.apply)return;
  const focused=globalThis.document?.activeElement;clearPending();setReview(null);setError('');setFinished(false);setNotice('Reset cancelled. Nothing was changed.');
  queueMicrotask(()=>{if(alive.current&&(!focused?.isConnected||globalThis.document?.activeElement===focused))trigger.current?.focus({preventScroll:true});});
 }
 const cleanup=state.maintenance?.resetRetention;
 const label=full?'clean-start':'preference-reset';
 return <section data-part={label} aria-labelledby={matching||consentRequired?label+'-confirmation':label+'-heading'}>
  {full&&!matching&&!consentRequired&&<><h4 id="clean-start-heading">Start fresh</h4>
   <p>Clear saved setup and local access on this Amplifier. You will be signed out and can set up your connections again.</p>
   <p>Your chats, drafts, queued messages, files, and installed software stay. Review exactly what will change before continuing.</p></>}
  {!full&&!matching&&<><h4 id="preference-reset-heading">Reset preferences</h4>
  <p>Restore Global appearance, suggested messages, and notification presentation to their defaults.</p>
  <p>Your chats, drafts, queued messages, saved connections, and This browser appearance are kept. The app stays running.</p></>}
  {!sourceReady&&<p role="status">Waiting for the connected app before Reset is available.</p>}
  {pending&&!pendingScope&&<p role="alert">An earlier Reset belongs to another app connection or its request could not be read. Its result is unknown. No new Reset will be sent.</p>}
  {!matching&&!consentRequired&&<SettingsActions><button ref={trigger} type="button" className="a-soft" data-action="maintenance.reset"
   disabled={!sourceReady||!!pending} aria-busy={pending&&!pending.apply||undefined} onClick={()=>run()}>{full?'Review Start fresh':'Review reset'}</button></SettingsActions>}
  {full&&currentReview&&<div className="a-selection-card" aria-labelledby={matching||consentRequired?'clean-start-confirmation':undefined}>
   {(matching||consentRequired)&&<h4 ref={heading} tabIndex={-1} id="clean-start-confirmation">{matching?'Start fresh on this Amplifier?':'Review shared settings'}</h4>}
   <p>{preview.message}</p>
   {!!preview.changes.length&&<><h5>Will be cleared</h5><ul>{preview.changes.map((item,index)=><li key={index}>{item}</li>)}</ul></>}
   {!!preview.retained.length&&<><h5>Will be kept</h5><ul>{preview.retained.map((item,index)=><li key={index}>{item}</li>)}</ul></>}
   {!!preview.externalCredentialsRetained.length&&<><h5>Managed separately</h5><ul>{preview.externalCredentialsRetained.map((item,index)=><li key={index}>{item}</li>)}</ul></>}
   {consentRequired&&<><p>{preview.sharedScope.detail}</p><p className="a-caption a-wrap">{preview.sharedScope.path}</p>
    <label><input type="checkbox" checked={sharedConsent} onChange={event=>setSharedConsent(event.target.checked)}/> Also clear the listed shared settings and saved connections used by other Amplifier apps.</label></>}
   {matching&&preview.sharedHome&&<p>The listed shared settings and connections are included, as you chose.</p>}
   <SettingsActions>{matching&&<button type="button" className="a-primary" data-action="maintenance.reset" onClick={()=>run(true)}>Start fresh</button>}
    {consentRequired&&<button type="button" className="a-primary" data-action="maintenance.reset" disabled={!sharedConsent} onClick={()=>{if(sharedConsent)void run(false,true)}}>Review shared settings</button>}
    <button type="button" className="a-soft" onClick={cancel}>Cancel</button></SettingsActions>
  </div>}
  {!full&&matching&&<div className="a-selection-card" aria-labelledby="preference-reset-confirmation">
   <h4 ref={heading} tabIndex={-1} id="preference-reset-confirmation">Reset these preferences?</h4>
   <ul><li>Global appearance returns to its defaults.</li><li>Suggested messages are turned off.</li><li>How alerts, previews, and badges appear returns to the defaults. Where notifications are sent stays the same.</li></ul>
   <p>Saved looks, browser appearance, chats, drafts, queued messages, and connections stay as they are.</p>
   <SettingsActions><button type="button" className="a-primary" data-action="maintenance.reset" onClick={()=>run(true)}>Reset preferences</button>
    <button type="button" className="a-soft" onClick={cancel}>Cancel</button></SettingsActions>
  </div>}
  {review&&!currentReview&&<p role="status">The preview changed. Review Reset again before confirming.</p>}
  {pending&&!pending.apply&&<><p role="status">{full?'Reviewing this Amplifier’s settings and access…':'Reviewing the connected app’s preferences…'}</p><button type="button" className="a-soft" onClick={cancel}>Cancel</button></>}
  {pending?.apply&&canReadPending&&<><p role="status">{pending.restored?'An earlier Reset result is still unknown. Check its result; it will not be sent again.':'Reset was requested. Waiting for a confirmed result…'}</p><button type="button" className="a-soft" disabled={checking} onClick={checkResult}>{checking?'Checking result…':'Check result'}</button></>}
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {finished&&<p><a href="/">Sign in to Amplifier</a></p>}
  {!full&&cleanup?.cleanupComplete===false&&<details><summary>Recovery copies</summary><p>The earlier recovery copies were kept because cleanup did not finish. Cleaning them up does not repeat Reset.</p>
   <button type="button" className="a-soft" data-action="maintenance.resetCleanup" disabled={['queued','working'].includes(state.actionStatus?.['maintenance.resetCleanup']?.phase)} onClick={()=>act('maintenance.resetCleanup')}>Clean up older recovery copies</button></details>}
 </section>;
}
