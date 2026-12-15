import {viewStorage} from './view-storage.js';
import React,{useEffect,useRef,useState,useId} from 'react';
import {useSettingsDraft} from './settings-drafts';

const key='amplifier-storage-cleanup-pending';
const pendingSave=()=>{try{return JSON.parse(viewStorage.getItem(key)||'null')}catch{return null}};
const gib=1024**3;
import {formatStorageBytes as bytes} from './storage-bytes';
const policyFields=['enabled','keepDays','maxUnusedBytes','workspaceArchiveKeepDays','operationOutputKeepDays'];
const cleanupStatuses=new Set(['completed','partial','failed','deferred','interrupted','needs-inspection','disabled']);
function cleanupSummary(result){
 const removed=bytes(result?.removedFileBytes||0);
 switch(result?.status){
  case 'completed':return `Cleanup finished. Removed ${removed} of unused file content.`;
  case 'deferred':return result?.detail||'Cleanup was deferred while an update or settings change is in progress. Existing files were kept.';
  case 'interrupted':return 'Cleanup stopped early. Its receipt was saved; do not replay this request. Inspect the recorded result before deciding what to do next.';
  case 'needs-inspection':return 'Cleanup needs inspection. Its receipt was saved; do not replay this request. Review the recorded result before deciding what to do next.';
  case 'partial':return `Cleanup was partial. The receipt reports ${removed} removed from unused file content. Review the receipt before deciding what to do next.`;
  case 'failed':return `Cleanup failed. The receipt reports ${removed} removed from unused file content. Review the receipt before deciding what to do next.`;
  case 'disabled':return 'Cleanup did not run because it is disabled.';
  default:return `Cleanup status: ${result?.status||'unknown'}.`;
 }
}
function AdvancedRetention({advancedOpen,setAdvancedOpen,dirty,outdated,valid,draft,report,busy,pending,validation,fieldError,edit,discard,save}){
 return <>
  <details className="a-storage-advanced" open={advancedOpen||dirty} onToggle={event=>setAdvancedOpen(event.currentTarget.open)}>
  <summary>Advanced retention</summary>
  <p className="a-caption">Choose how long unused copies are kept.</p>
  <fieldset disabled={busy||!report||!!pending}>
   <label className="a-field">Keep unused files for days<input type="number" min="0" max="3650" step="1" {...validation('keepDays')} value={draft?.keepDays??''} onChange={e=>edit({keepDays:e.target.value===''?'':Number(e.target.value)})}/></label>{fieldError('keepDays')}
   <label className="a-field">Size limit for unused files (GB)<input type="number" min="0" step="any" {...validation('maxUnusedBytes')} value={draft?.maxUnusedBytes===undefined||draft.maxUnusedBytes===''?'':draft.maxUnusedBytes/gib} onChange={e=>edit({maxUnusedBytes:e.target.value===''?'':Math.round(Number(e.target.value)*gib)})}/></label>{fieldError('maxUnusedBytes')}
   <p className="a-caption">Old unused files are removed after this many days, or sooner to stay under the size limit. A zero size limit turns off the size limit.</p>
   <label className="a-storage-retention-toggle"><input type="checkbox" checked={draft?.workspaceArchiveKeepDays!=null} onChange={e=>edit({workspaceArchiveKeepDays:e.target.checked?7:null})}/>Remove temporary test workspaces</label>
   {draft?.workspaceArchiveKeepDays!=null&&<label className="a-field">Keep temporary test workspaces for days<input type="number" min="1" max="3650" step="1" {...validation('workspaceArchiveKeepDays')} value={draft.workspaceArchiveKeepDays} onChange={e=>edit({workspaceArchiveKeepDays:e.target.value===''?'':Number(e.target.value)})}/></label>}{fieldError('workspaceArchiveKeepDays')}
   <p className="a-caption">Applies to new queued tests. Original files and saved results stay safe.</p>
   <label className="a-storage-retention-toggle"><input type="checkbox" checked={draft?.operationOutputKeepDays!=null} onChange={e=>edit({operationOutputKeepDays:e.target.checked?30:null})}/>Remove saved operation output</label>
   {draft?.operationOutputKeepDays!=null&&<label className="a-field">Keep saved operation output for days<input type="number" min="1" max="3650" step="1" {...validation('operationOutputKeepDays')} value={draft.operationOutputKeepDays} onChange={e=>edit({operationOutputKeepDays:e.target.value===''?'':Number(e.target.value)})}/></label>}{fieldError('operationOutputKeepDays')}
   <p className="a-caption">Only output from completed operations can expire. Active work and saved outcomes stay safe.</p>
  </fieldset>
  {!valid&&draft&&dirty&&<p role="alert">Correct the marked cleanup fields before saving. Your edits are kept.</p>}
  {outdated&&<p role="alert">Settings changed elsewhere. Your edits are kept. Discard them to use the latest saved settings.</p>}
  {dirty&&<p className="a-caption">Clean up now uses your saved settings, not these unsaved changes.</p>}
  </details>
  {dirty&&<div className="a-dialog-actions a-control-actions">
   <button type="button" className="a-primary" disabled={busy||!!pending||!valid||outdated} onClick={save}>Save</button>
   <button type="button" className="a-link" disabled={busy||!!pending||!report} onClick={discard}>Discard</button>
  </div>}
 </>;
}
function CleanupInspection({preview}){
 if(!preview)return null;
 return <details className="a-storage-cleanup-preview" aria-label="Cleanup details" open>
  <summary>Inspection results</summary>
  <p>Unused files found: {bytes(preview.unusedFileBytes)}. Your saved settings would remove {bytes(preview.selectedFileBytes)}.</p>
  {preview.observedUnusedFileBytes!==undefined&&<p>Last measured unused files: {bytes(preview.observedUnusedFileBytes)}. {preview.observationNote}</p>}
  <p>Files kept for safety: {preview.protectedMeasurementComplete?'':'at least '}{bytes(preview.protectedFileBytes||0)}.</p><p>{preview.measurementNote}</p>{!preview.complete&&<p>This check was limited. Anything not checked is kept.</p>}
  <ul>{preview.rows.map(row=><li key={`${row.kind}:${row.id}`}>{row.label}: {bytes(row.fileBytes)} · {row.reason}</li>)}</ul>
  <details><summary>What stays protected ({preview.protectedCount})</summary><ul>{preview.protected.map((row,index)=><li key={`${row.kind}:${row.id||index}`}>{row.label}: {row.reason}</li>)}</ul></details>
 </details>;
}
export function StorageCleanupSettings({act,navigate=()=>{}}){
 const fieldPrefix=useId();
 const [report,setReport]=useState(null),[draft,setDraft]=useState(null),[pending,setPending]=useState(pendingSave),[preview,setPreview]=useState(null);
 const [busy,setBusy]=useState(false),[activity,setActivity]=useState(''),[error,setError]=useState(''),[readFailed,setReadFailed]=useState(false),[notice,setNotice]=useState('');
 const [advancedOpen,setAdvancedOpen]=useState(false);
 const mounted=useRef(true),epoch=useRef(0),flight=useRef(false),draftRef=useRef(draft);draftRef.current=draft;
 const contentDirty=!!draft&&!!report&&policyFields.some(name=>draft[name]!==report.policy[name]);
 const outdated=!!draft&&!!report&&draft.revision!==report.policy.revision;
 const dirty=contentDirty||outdated;
 const retain=value=>{try{value?viewStorage.setItem(key,JSON.stringify(value)):viewStorage.removeItem(key)}catch{if(value){setError('This browser could not save a recovery receipt. Nothing was submitted. Enable session storage and try again.');return false}}setPending(value);return true};
 async function load(){const version=++epoch.current;setBusy(true);setActivity('read');setError('');setReadFailed(false);let loaded=false;try{
  const response=await act('storage.cleanup.read',{}, {feedback:false});if(!response?.accepted)throw Error(response?.error||'Cleanup settings could not be read.');
  if(mounted.current&&version===epoch.current){setReport(response.result);if(!draftRef.current||!contentDirty)setDraft(response.result.policy);loaded=true}
 }catch(e){if(mounted.current&&version===epoch.current){setError(e.message);setReadFailed(true)}}finally{if(mounted.current&&version===epoch.current){setBusy(false);setActivity('')}}return loaded}
 useEffect(()=>{mounted.current=true;load();return()=>{mounted.current=false;epoch.current++}},[]);
 const discard=()=>{setDraft(report?.policy||null);setPreview(null);setAdvancedOpen(false)};
 useSettingsDraft('storage-cleanup',{label:'Automatic storage cleanup',dirty:dirty||!!pending,
  restartSafe:!flight.current&&(!dirty||pending?.action==='storage.cleanup.save'&&policyFields.every(key=>(draft[key]??null)===(pending.args[key]??null))),
  review:()=>{setAdvancedOpen(true);return navigate('storage')},discard});
 const errors={};
 if(draft){
  if(!Number.isSafeInteger(draft.keepDays)||draft.keepDays<0||draft.keepDays>3650)errors.keepDays='Enter a whole number from 0 to 3650 days.';
  if(!Number.isSafeInteger(draft.maxUnusedBytes)||draft.maxUnusedBytes<0)errors.maxUnusedBytes='Enter zero or a positive size within the supported range.';
  for(const name of ['workspaceArchiveKeepDays','operationOutputKeepDays'])if(draft[name]!=null&&(!Number.isSafeInteger(draft[name])||draft[name]<1||draft[name]>3650))errors[name]='Enter a whole number from 1 to 3650 days, or turn expiry off.';
 }
 const valid=!!draft&&!Object.keys(errors).length;
 const validation=name=>({'aria-invalid':!!errors[name]||undefined,'aria-describedby':errors[name]?`${fieldPrefix}-${name}-error`:undefined});
 // The message stands beside its field's label, not inside it: inside, it
 // would become part of the field's name. The field points at it instead.
 const fieldError=name=>errors[name]&&<small className="a-storage-field-message" id={`${fieldPrefix}-${name}-error`}>{errors[name]}</small>;
 const edit=patch=>{setAdvancedOpen(true);setDraft(old=>({...old,...patch}))};
 const save=()=>send('storage.cleanup.save',{expectedRevision:draft.revision,enabled:draft.enabled,keepDays:draft.keepDays,maxUnusedBytes:draft.maxUnusedBytes,workspaceArchiveKeepDays:draft.workspaceArchiveKeepDays??null,operationOutputKeepDays:draft.operationOutputKeepDays??null});
 async function send(action,args){
  if(flight.current||busy||!pending&&action==='storage.cleanup.save'&&(!valid||!dirty||outdated))return;
  flight.current=true;const resuming=!!pending,request=pending||{id:crypto.randomUUID(),action,args};
  if(!retain(request)){flight.current=false;return}
  setBusy(true);setActivity(resuming?'check':request.action==='storage.cleanup.run'?'run':'save');setError('');setReadFailed(false);setNotice('');
  if(request.action==='storage.cleanup.run')setPreview(null);
  const version=++epoch.current;
  try{const response=await act(request.action,request.args,{id:request.id,feedback:false,propagateError:true});if(!response?.accepted){const failure=Error(response?.error||'The request was not confirmed.');failure.status=response?.status;failure.accepted=response?.accepted;failure.unconfirmed=response?.unconfirmed;throw failure}
   if(!mounted.current||version!==epoch.current)return;
   const policyRequest=['storage.cleanup.save','storage.cleanup.applyPreset'].includes(request.action);
   if(policyRequest?!response.result?.policy:!cleanupStatuses.has(response.result?.status)){setNotice('The outcome is not confirmed. Your original request is saved; check the same request before doing anything else.');return}
   retain(null);
   if(policyRequest){setReport(response.result);setDraft(response.result.policy);setPreview(null);setNotice('Cleanup settings saved.');setAdvancedOpen(false)}
   else{setReport(old=>({...old,lastCleanup:response.result}));setNotice(cleanupSummary(response.result))}
  }catch(e){if(mounted.current&&version===epoch.current){
   setError(e.message);const refused=!e.unconfirmed&&e.accepted===false&&(!e.requestPath||e.requestPath==='/api/actions');
   if(refused)retain(null);
   if(refused&&e.status===409){const loaded=await load();if(loaded)setNotice('Settings changed elsewhere. The latest saved settings are shown; your edits are kept.')}
  }}finally{flight.current=false;if(mounted.current&&version===epoch.current){setBusy(false);setActivity('')}}
 }
 async function inspect(){if(busy)return;setBusy(true);setError('');const version=++epoch.current;try{
  setActivity('inspect');setReadFailed(false);setNotice('');
  const response=await act('storage.cleanup.preview',{}, {feedback:false});if(!response?.accepted)throw Error(response?.error||'Unused copies could not be inspected.');
  if(mounted.current&&version===epoch.current)setPreview(response.result);
 }catch(e){if(mounted.current&&version===epoch.current)setError(e.message)}finally{if(mounted.current&&version===epoch.current){setBusy(false);setActivity('')}}}
 return <section className="a-settings-section a-storage-cleanup-settings" aria-label="Automatic storage cleanup">
  <fieldset className="a-storage-cleanup-toggle-group" disabled={busy||!report||!!pending}>
   <legend className="a-sr-only">Automatic storage cleanup</legend>
   <label className="a-storage-cleanup-toggle">
    <input type="checkbox" checked={!!draft?.enabled} aria-labelledby={`${fieldPrefix}-title`} aria-describedby={`${fieldPrefix}-description`} onChange={e=>edit({enabled:e.target.checked})}/>
    <span><strong id={`${fieldPrefix}-title`}>Automatic storage cleanup</strong><span className="a-caption" id={`${fieldPrefix}-description`}>Automatically removes old app versions, temporary caches, and unused files. Your chats and saved work stay safe.</span></span>
   </label>
  </fieldset>
  <div className="a-storage-cleanup-main-actions">
   <button type="button" className="a-primary" disabled={busy||(!pending&&!report)} aria-busy={activity==='run'||activity==='check'} onClick={()=>send('storage.cleanup.run',report?{expectedRevision:report.policy.revision}:{})}>{pending?'Check the same request':activity==='run'?'Cleaning up…':'Clean up now'}</button>
   <button type="button" className="a-link" disabled={busy||!report||!!pending} onClick={inspect}>Review unused copies</button>
  </div>
  {busy&&activity==='read'&&<p role="status">Loading cleanup settings…</p>}
  {busy&&activity==='run'&&<p role="status">Cleaning up unused files…</p>}
  {busy&&activity==='check'&&<p role="status">Checking the same request…</p>}
  {busy&&activity==='save'&&<p role="status">Saving retention settings…</p>}
  {busy&&activity==='inspect'&&<p role="status">Checking unused files…</p>}
  {contentDirty&&<p className="a-caption">Unsaved retention changes won’t affect cleanup until you save them.</p>}
  {pending&&<p role="status">The last request is not confirmed. Check the same request to learn its outcome.</p>}
  {notice&&<p role="status">{notice}</p>}
  {report?.lastCleanup&&!notice&&!pending&&<p className="a-caption" role="status">{cleanupSummary(report.lastCleanup)}</p>}
  <AdvancedRetention advancedOpen={advancedOpen} setAdvancedOpen={setAdvancedOpen} dirty={dirty} outdated={outdated} valid={valid} draft={draft} report={report} busy={busy} pending={pending} validation={validation} fieldError={fieldError} edit={edit} discard={discard} save={save}/>
  <CleanupInspection preview={preview}/>
  {error&&<div role="alert" className="a-storage-cleanup-error"><span>{error}</span>{readFailed&&<button type="button" className="a-link" disabled={busy} onClick={load}>Try again</button>}</div>}
 </section>;
}
