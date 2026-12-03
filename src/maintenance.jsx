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
export function MaintenanceSettings({state,act,projectOnly=false}){
 const page=useContext(SettingsPageContext);
 useEffect(()=>{if(page==='notifications')act('notifications.get');},[page]);
 const session=state.sessions?.find(s=>s.id===state.selectedSessionId),draft=(projectOnly?state.view?.projectPermissionsDraft:state.view?.maintenanceDraft)||{},prefs=((!projectOnly||state.permissions?.workspace===session?.workspace)&&state.permissions?.scope===(projectOnly?(state.view?.projectPermissionsDraft?.scope==='local'?'local':'project'):'global')?state.permissions:{})||{},notify=state.notificationSettings||{},busy=state.management?.phase==='working';
 const permissionsLoaded=state.permissions?.scope===(projectOnly?(draft.scope==='local'?'local':'project'):'global')&&(!projectOnly||state.permissions?.workspace===session?.workspace);
 const permissionReadError=state.actionStatus?.['permissions.get']?.phase==='error'?state.actionStatus['permissions.get'].error:'';
 const pending=action=>{const operation=state.actionStatus?.[action];return ['queued','working'].includes(operation?.phase)&&(!operation.target?.sessionId||operation.target.sessionId===session?.id)};
 // The import trigger follows its own action. The page-wide phase also turns to
 // working for reads of other pages, and the host serializes mutations itself,
 // so that phase is not an admission fence for an import.
 const importing=pending('history.importFile');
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
 <SettingsGroup id="repair" title="Backup and repair" state={state} act={act}><InstallationRepair state={state} act={act}/><h4>Private backup</h4><p>Save a copy of your configuration, saved AI accounts, and conversations before making other changes.</p><button className="a-soft" aria-busy={pending('maintenance.backup')||undefined} data-action="maintenance.backup" disabled={busy} onClick={()=>act('maintenance.backup')}>Create full backup</button><p className="a-caption">Backups contain credentials and are not encrypted. Keep them private.</p>{state.maintenance?.backup&&<p className="a-caption a-wrap">Saved backup: {state.maintenance.backup}</p>}{state.actionStatus?.['maintenance.backup']?.phase==='error'&&<p role="alert">The backup did not finish. Your existing data was kept.</p>}<p className="a-caption">Reset is separate under Privacy and data. Use Repair to fix the app without clearing its settings or conversations.</p></SettingsGroup>
 <SettingsGroup id="reset" title="Reset preferences" state={state} act={act}><PreferenceReset state={state} act={act}/></SettingsGroup>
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
  const text=sessionStorage.getItem(key);if(!text)return null;
  const value=JSON.parse(text);
  return value?.apply===true&&typeof value.commandId==='string'&&value.commandId&&
   typeof value.host==='string'&&typeof value.account==='string'&&typeof value.client==='string'?{...value,restored:true}:{unreadable:true,apply:true};
 }catch{return {unreadable:true,apply:true}}
}
function clearResetReference(key,id,notify=false){
 const saved=resetReference(key);
 if(saved&&saved.commandId!==id)throw Error('Another Reset request needs its own result check.');
 sessionStorage.removeItem(key);
 if(sessionStorage.getItem(key))throw Error('Could not clear the saved Reset request. Check its result again before another reset.');
 if(notify)resetReferenceChanges.dispatchEvent(new Event('change'));
}
export function PreferenceReset(props){
 const {client={}}=props.state;
 return <PreferenceResetReview key={JSON.stringify([client.historyScope,client.hostInstanceId,client.id])}
  {...props} account={client.historyScope||''} host={client.hostInstanceId||''} client={client.id||''}/>;
}
function PreferenceResetReview({state,act,readCompletion=readResetCompletion,account,host,client}){
 const key=resetReferencePrefix+account,sourceReady=!!account&&!!host&&!!client;
 const [pending,setPending]=useState(()=>sourceReady?resetReference(key):null),[review,setReview]=useState(null);
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[checking,setChecking]=useState(false);
 const owner=useRef(pending),alive=useRef(true),trigger=useRef(null),heading=useRef(null),focusOwner=useRef(null);
 const operation=state.actionStatus?.['maintenance.reset'],preview=state.maintenance?.resetPreview;
 const pendingScope=sourceReady&&pending&&!pending.unreadable&&pending.account===account;
 const pendingSource=pendingScope&&pending.host===host&&pending.client===client;
 // The authenticated scope includes sign-in, owner and data-root identity. It
 // survives a host restart; only the saved command's result may follow it.
 const canReadPending=pendingScope&&pending.apply;
 const matching=review&&review.host===host&&review.client===client&&review.account===account&&
  operation?.commandId===review.commandId&&operation.phase==='ready'&&preview?.confirmationToken===review.token&&
  Array.isArray(preview.parts)&&preview.parts.length===1&&preview.parts[0]==='preferences';
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
 const clearPending=()=>{owner.current=null;setPending(null);setChecking(false)};
 function complete(current,result){
  if(!alive.current||owner.current!==current)return;
  if(result.phase!=='ready'){
   if(current.apply&&result.phase==='error'&&result.preferenceEffect==='none'){
    try{clearResetReference(key,current.commandId)}catch(error){setError(error.message);return}
    clearPending();setReview(null);setError((result.error||'Reset could not use that preview.')+' Nothing was reset. Review Reset again to continue.');
   }
   else if(current.apply)setError('Reset could not confirm all its changes. Some preferences may have changed. Check the result; Reset will not be repeated.');
   else{clearPending();setError((result.error||'Could not prepare Reset.')+' Nothing was changed.');}
   return;
  }
  if(current.apply){
   try{clearResetReference(key,current.commandId)}catch(error){setError('Reset completed. '+error.message);return}
   clearPending();setError('');setNotice('Preferences reset. Your chats, drafts, queued messages, connections, and browser appearance were kept.');return;
  }
  // Only the current command's terminal state may lend its preview token.
  if(operation?.commandId!==current.commandId||operation.phase!=='ready'||
    !Array.isArray(preview?.parts)||preview.parts.length!==1||preview.parts[0]!=='preferences'||
    typeof preview.confirmationToken!=='string'||!/^[a-f0-9]{32}$/.test(preview.confirmationToken)){
   clearPending();setError('This Reset preview could not be confirmed. Review it again; nothing was changed.');return;
  }
  clearPending();setError('');setReview({...current,token:preview.confirmationToken});
 }
 useEffect(()=>{
  if(!pendingSource||operation?.commandId!==pending.commandId||!['ready','error'].includes(operation.phase))return;
  complete(pending,operation);
 },[pending,operation?.commandId,operation?.phase,operation?.preferenceEffect,pendingSource,preview]);
 useEffect(()=>{
  const reconcile=()=>{
   const current=owner.current;
   if(current?.apply&&!resetReference(key)){
    clearPending();setError('The earlier Reset request was refused before it started. Review Reset again to continue.');
   }
  };
  resetReferenceChanges.addEventListener('change',reconcile);reconcile();
  return()=>resetReferenceChanges.removeEventListener('change',reconcile);
 },[key]);
 useEffect(()=>{
  const focused=globalThis.document?.activeElement;
  if(review&&matching&&(focusOwner.current===focused||focused===globalThis.document?.body&&focusOwner.current&&!focusOwner.current.isConnected))heading.current?.focus({preventScroll:true});
 },[review,matching]);
 async function run(apply=false){
  if(owner.current||!sourceReady||apply&&!matching)return;
  const retained=resetReference(key);
  if(retained){owner.current=retained;setPending(retained);setReview(null);return;}
  const current={apply,commandId:crypto.randomUUID(),account,host,client};
  const token=apply?review.token:null;
  if(apply){
   try{
    const encoded=JSON.stringify(current);sessionStorage.setItem(key,encoded);
    if(sessionStorage.getItem(key)!==encoded)throw Error('Reference not saved.');
   }catch{setError('This browser could not keep track of the Reset request. Nothing was submitted. Allow session storage before trying again.');return;}
  }
  focusOwner.current=globalThis.document?.activeElement;owner.current=current;setPending(current);setReview(null);setError('');setNotice('');
  try{
   const result=await act('maintenance.reset',{parts:['preferences'],...(apply?{apply:true,confirmation:'RESET',confirmationToken:token}:{})},
    {id:current.commandId,propagateError:true});
   if(result?.accepted===false)throw Object.assign(Error(result.error||'Reset was not accepted.'),{accepted:false});
   if(!alive.current||owner.current!==current)return;
   if(result?.accepted!==true||result.operationId!==current.commandId)throw Error('Unconfirmed Reset acknowledgement.');
  }catch(error){
   if(error.accepted===false&&apply&&!alive.current){try{clearResetReference(key,current.commandId,true)}catch{}}
   if(!alive.current||owner.current!==current)return;
   if(error.accepted===false){
    try{if(apply)clearResetReference(key,current.commandId);clearPending();setError(error.message+' Nothing was reset.');}
    catch(error){setError(error.message)}
   }else if(apply)setError('The Reset result is unknown. Check its result; Reset will not be sent again.');
   else{clearPending();setError('Could not load a Reset preview. Nothing was changed. You can review it again.');}
  }
 }
 async function checkResult(){
  const current=owner.current;
  if(!current?.apply||!canReadPending||checking)return;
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
  const focused=globalThis.document?.activeElement;clearPending();setReview(null);setError('');setNotice('Reset cancelled. Nothing was changed.');
  queueMicrotask(()=>{if(alive.current&&(!focused?.isConnected||globalThis.document?.activeElement===focused))trigger.current?.focus({preventScroll:true});});
 }
 const cleanup=state.maintenance?.resetRetention;
 return <section data-part="preference-reset" aria-labelledby={matching?'preference-reset-confirmation':'preference-reset-heading'}>
  {!matching&&<><h4 id="preference-reset-heading">Reset preferences</h4>
  <p>Restore Global appearance, suggested messages, and notification presentation to their defaults.</p>
  <p>Your chats, drafts, queued messages, saved connections, and This browser appearance are kept. The app stays running.</p></>}
  {!sourceReady&&<p role="status">Waiting for the connected app before Reset is available.</p>}
  {pending&&!pendingScope&&<p role="alert">An earlier Reset belongs to another app connection or its request could not be read. Its result is unknown. No new Reset will be sent.</p>}
  {!matching&&<SettingsActions><button ref={trigger} type="button" className="a-soft" data-action="maintenance.reset"
   disabled={!sourceReady||!!pending} aria-busy={pending&&!pending.apply||undefined} onClick={()=>run()}>Review reset</button></SettingsActions>}
  {matching&&<div className="a-selection-card" aria-labelledby="preference-reset-confirmation">
   <h4 ref={heading} tabIndex={-1} id="preference-reset-confirmation">Reset these preferences?</h4>
   <ul><li>Global appearance returns to its defaults.</li><li>Suggested messages are turned off.</li><li>How alerts, previews, and badges appear returns to the defaults. Where notifications are sent stays the same.</li></ul>
   <p>Saved looks, browser appearance, chats, drafts, queued messages, and connections stay as they are.</p>
   <SettingsActions><button type="button" className="a-primary" data-action="maintenance.reset" onClick={()=>run(true)}>Reset preferences</button>
    <button type="button" className="a-soft" onClick={cancel}>Cancel</button></SettingsActions>
  </div>}
  {review&&!matching&&<p role="status">The preview changed. Review Reset again before confirming.</p>}
  {pending&&!pending.apply&&<><p role="status">Reviewing the connected app’s preferences…</p><button type="button" className="a-soft" onClick={cancel}>Cancel</button></>}
  {pending?.apply&&canReadPending&&<><p role="status">{pending.restored?'An earlier Reset result is still unknown. Check its result; it will not be sent again.':'Reset was requested. Waiting for a confirmed result…'}</p><button type="button" className="a-soft" disabled={checking} onClick={checkResult}>{checking?'Checking result…':'Check result'}</button></>}
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {cleanup?.cleanupComplete===false&&<details><summary>Recovery copies</summary><p>The earlier recovery copies were kept because cleanup did not finish. Cleaning them up does not repeat Reset.</p>
   <button type="button" className="a-soft" data-action="maintenance.resetCleanup" disabled={['queued','working'].includes(state.actionStatus?.['maintenance.resetCleanup']?.phase)} onClick={()=>act('maintenance.resetCleanup')}>Clean up older recovery copies</button></details>}
 </section>;
}
