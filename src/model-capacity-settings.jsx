import {viewStorage} from './view-storage.js';
import React,{useEffect,useRef,useState} from 'react';
import {useSettingsDraft} from './settings-drafts';

const storageKey='amplifier-model-capacity-pending';
const storageMessage='Browser storage is unavailable. No new save was sent. Restore storage access and reopen these settings before saving.';
const hasEdits=(draft,report)=>!!draft&&!!report&&(draft.maxWaitingCalls!==report.maxWaitingCalls||draft.waitTimeoutSeconds!==report.waitTimeoutSeconds);
const isCapacitySnapshot=snapshot=>['revision','maxWaitingCalls','waitTimeoutSeconds'].every(key=>
 Number.isSafeInteger(snapshot?.[key])&&snapshot[key]>=0);
const saved=()=>{try{
 const request=JSON.parse(viewStorage.getItem(storageKey)||'null');
 if(request&&(typeof request.id!=='string'||!request.id||!request.args||!['expectedRevision','maxWaitingCalls','waitTimeoutSeconds'].every(key=>Number.isSafeInteger(request.args[key])&&request.args[key]>=0)))throw Error('Invalid retained save');
 return {request,error:''};
}catch{return {request:null,error:storageMessage}}};
export function ModelCapacitySettings({act,navigate=()=>{}}){
 const [retained]=useState(saved),[storageError,setStorageError]=useState(retained.error);
 const [report,setReport]=useState(null),[draft,setDraft]=useState(null),[pending,setPending]=useState(retained.request);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[outcome,setOutcome]=useState('');
 const editor=useRef(null),waitingInput=useRef(null),saveButton=useRef(null);
 const epoch=useRef(0),mounted=useRef(true),reading=useRef(false),sending=useRef(false),pendingRef=useRef(pending);
 const retain=value=>{try{value?viewStorage.setItem(storageKey,JSON.stringify(value)):viewStorage.removeItem(storageKey);pendingRef.current=value;setPending(value);return true}catch{setStorageError(value?storageMessage:'Browser storage could not clear the completed save record. Reopen these settings after restoring storage access; do not start another save.');return false}};
 const load=async()=>{
  if(reading.current||sending.current)return;
  reading.current=true;const current=++epoch.current;setBusy(true);setError('');
  try{const result=await act('modelCapacity.read',{}, {feedback:false});if(result?.accepted!==true)throw Error(result?.error||'Could not read model-capacity settings.');
   if(!isCapacitySnapshot(result.result))throw Error('Could not confirm the saved model-capacity settings.');
   if(mounted.current&&epoch.current===current){
    // Compare with the saved values from before Reload, not with the incoming values.
    setDraft(previous=>hasEdits(previous,report)?previous:{...result.result});
    setReport(result.result);
   }
  }catch(e){if(mounted.current&&epoch.current===current)setError(e.message)}finally{if(mounted.current&&epoch.current===current){reading.current=false;setBusy(false)}}
 };
 useEffect(()=>{mounted.current=true;load();return()=>{mounted.current=false;epoch.current++;reading.current=false}},[]);
 const dirty=hasEdits(draft,report);
 useSettingsDraft('model-capacity',{label:'Model capacity',dirty:dirty||!!pending,
  restartSafe:!sending.current&&(!dirty||!!pending&&['maxWaitingCalls','waitTimeoutSeconds'].every(key=>draft[key]===pending.args[key])),
  review:()=>navigate('model-capacity'),reviewTarget:()=>[waitingInput.current,saveButton.current,editor.current],
  discard:()=>{if(sending.current||pendingRef.current)return false;setDraft(report?{...report}:null);setError('')}});
 const change=(key,value)=>{setDraft({...draft,[key]:value===''?'':Number(value)});setNotice('')};
 const valid=draft&&Number.isSafeInteger(draft.maxWaitingCalls)&&draft.maxWaitingCalls>=0&&Number.isSafeInteger(draft.waitTimeoutSeconds)&&draft.waitTimeoutSeconds>=0;
 const save=async()=>{
  if(busy||storageError||reading.current||sending.current)return;const request=pendingRef.current||{id:crypto.randomUUID(),args:{expectedRevision:draft.revision,maxWaitingCalls:draft.maxWaitingCalls,waitTimeoutSeconds:draft.waitTimeoutSeconds}};
  if(!retain(request))return;sending.current=true;const current=++epoch.current;setBusy(true);setError('');setNotice('');setOutcome('');
  try{const response=await act('modelCapacity.set',request.args,{id:request.id,feedback:false});if(!response?.accepted)throw Error(response?.error||'The save was not confirmed.');
   if(!Number.isSafeInteger(response.result?.revision)||response.result.revision<request.args.expectedRevision||response.result.maxWaitingCalls!==request.args.maxWaitingCalls||response.result.waitTimeoutSeconds!==request.args.waitTimeoutSeconds)throw Error('The save could not be confirmed. Check the same save to learn its outcome.');
   if(mounted.current&&epoch.current===current){setOutcome('saved');retain(null);setReport(response.result);setDraft({...response.result});setNotice('Saved for all chats on this host. Waiting work uses these settings automatically.')}
  }catch(e){if(mounted.current&&epoch.current===current){setError(e.message);if([400,403,409].includes(e.status)&&!e.unconfirmed&&!e.receipt&&(e.requestPath==='/api/actions'||e.requestPath===undefined&&e.accepted===false)){setOutcome('refused');retain(null)}}}finally{sending.current=false;if(mounted.current&&epoch.current===current)setBusy(false)}
 };
 return <section ref={editor} className="a-settings-section" aria-label="Model capacity" tabIndex={-1}>
  <p>Applies to all current and new workspaces on this Amplifier host. Busy chats wait for their assignment’s next available model slot and continue automatically.</p>
  {report&&<p role="status">Saved: {report.maxWaitingCalls===0?'no waiting-call count limit':`up to ${report.maxWaitingCalls} waiting calls`} · {report.waitTimeoutSeconds===0?'wait until capacity is available or you stop work':`${report.waitTimeoutSeconds} seconds maximum wait`}.</p>}
  <fieldset disabled={busy||!report||!!pending}>
   <label htmlFor="model-capacity-max-waiting">Maximum waiting model calls (0 means no count limit)</label><input ref={waitingInput} id="model-capacity-max-waiting" type="number" min="0" step="1" value={draft?.maxWaitingCalls??''} onChange={e=>change('maxWaitingCalls',e.target.value)}/>
   <label htmlFor="model-capacity-timeout">Maximum wait in seconds (0 means no time limit)</label><input id="model-capacity-timeout" type="number" min="0" step="1" value={draft?.waitTimeoutSeconds??''} onChange={e=>change('waitTimeoutSeconds',e.target.value)}/>
   <button type="button" className="a-soft" onClick={()=>{setDraft({...draft,maxWaitingCalls:0,waitTimeoutSeconds:0});setNotice('Unlimited waiting selected. Save to apply to all workspaces.')}}>Use unlimited waiting</button>
  </fieldset>
  <p>Spending limits and Stop still apply. These settings do not raise an assignment’s concurrent-call limit or repeat completed work. A timed-out wait has not sent a model request.</p>
  <div className="a-dialog-actions a-control-actions">
   <button ref={saveButton} type="button" className="a-primary" disabled={busy||!!storageError||!report||(!pending&&(!dirty||!valid||draft.revision!==report.revision))} onClick={save}>{pending?'Check the same save':'Save model-capacity settings'}</button>
   <button type="button" className="a-soft" disabled={!!pending} aria-disabled={busy&&!pending||undefined} aria-busy={busy&&!pending||undefined} onClick={()=>{if(!busy&&!pendingRef.current)void load()}}>Reload saved settings</button>
   {dirty&&!pending&&<button type="button" className="a-link" disabled={busy} onClick={()=>setDraft({...report})}>Discard edits and use saved settings</button>}
  </div>
  {draft&&report&&draft.revision!==report.revision&&<p role="alert">Settings changed elsewhere. Your edits are kept. Use the saved settings before editing again.</p>}
  {pending&&<p role="status">{outcome==='saved'?'The save is confirmed, but its browser recovery record could not be cleared.':outcome==='refused'?'The save was refused, but its browser recovery record could not be cleared.':'The save is not confirmed. Check the same save to learn its outcome.'}</p>}
  {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}{storageError&&<p role="alert">{storageError}</p>}
 </section>;
}
