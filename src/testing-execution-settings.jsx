import React,{useEffect,useRef,useState,useId} from 'react';
import {useSettingsDraft} from './settings-drafts';

const fields=[['cpus','CPU cores'],['memoryMiB','Memory (MiB)'],['pids','Process limit'],['tmpMiB','Temporary space (MiB, Docker only)'],['shmMiB','Shared memory (MiB, Docker only)'],['defaultTimeoutSeconds','Default check time (seconds)'],['maxTimeoutSeconds','Maximum check time (seconds)'],['preparationTimeoutSeconds','Dependency preparation time (seconds)']];
const concurrencyFields=[['maxTaskChatsPerSource','Outstanding task chats per manager'],['maxEnvironmentsPerChat','Owned test environments per chat'],['maxOwnedResources','Owned resources across this installation'],['maxOwnedResourcesPerChat','Owned resources per chat'],['maxPendingPeerInputs','Pending messages and reserved replies per chat'],['maxPendingPeerInputsPerSender','Pending messages from one sender per chat'],['maxPendingPeerInputsPerAssignment','Pending messages from one assignment per chat'],['maxPeerMessagesPerMinute','Messages per minute between two chats'],['maxPendingWatchesPerTarget','Pending status watches per chat']];
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const form=data=>({concurrency:Object.fromEntries(concurrencyFields.map(([k])=>[k,String(data.concurrency?.[k]??'')])),queue:Object.fromEntries(Object.keys(data.effectiveQueue).map(k=>[k,String(data.queue[k]??'')])),profiles:Object.fromEntries(data.effectiveProfiles.map(p=>[p.id,Object.fromEntries(fields.map(([k])=>[k,String(data.profiles[p.id]?.[k]??'')]))]))});
function numbers(values){return Object.fromEntries(Object.entries(values).filter(([,v])=>v!=='').map(([k,v])=>[k,Number(v)]))}

export function ExecutionLimits({act,navigate}){
 const [data,setData]=useState(null),[draft,setDraft]=useState(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [badInput,setBadInput]=useState({});
 const pending=useRef(false),action=useRef(act);action.current=act;
 const fieldPrefix=useId();
 const invalidNumber=(value,min,max)=>value!==''&&(!Number.isSafeInteger(Number(value))||Number(value)<min||Number(value)>max);
 const invalid=Object.values(badInput).some(Boolean)||!!draft&&(
  Object.values(draft.concurrency).some(value=>invalidNumber(value,0,2147483647))||
  Object.values(draft.queue).some(value=>invalidNumber(value,0,2147483647))||
  Object.values(draft.profiles).some(profile=>fields.some(([key])=>invalidNumber(profile[key],1,key.endsWith('Seconds')?2147483647:1048576)))
 );
 const dirty=!!data&&!same(draft,form(data));
 const accept=value=>{setBadInput({});setData(value);setDraft(form(value))};
 useSettingsDraft('testing-execution',{dirty:dirty||Object.values(badInput).some(Boolean),label:'Test execution limits',review:()=>navigate?.('testing'),discard:()=>{setBadInput({});if(data)setDraft(form(data))}});
 useEffect(()=>{let live=true;action.current('testing.execution.read',{}).then(r=>{if(live){if(r?.accepted===false||!r?.result)setError(r?.error||'Could not read execution limits.');else accept(r.result)}}).catch(e=>live&&setError(String(e)));return()=>{live=false}},[]);
 async function refresh(){if(pending.current)return;pending.current=true;setBusy(true);setError('');setNotice('');try{const r=await action.current('testing.execution.read',{});if(r?.accepted===false||!r?.result)throw Error(r?.error||'Could not read execution limits.');accept(r.result)}catch(e){setError(String(e))}finally{pending.current=false;setBusy(false)}}
 async function save(){if(pending.current||!data||invalid)return;pending.current=true;setBusy(true);setError('');setNotice('');
  const intended={concurrency:numbers(draft.concurrency),queue:numbers(draft.queue),profiles:Object.fromEntries(Object.entries(draft.profiles).map(([k,v])=>[k,numbers(v)]).filter(([,v])=>Object.keys(v).length))};
  try{const r=await action.current('testing.execution.save',{expectedRevision:data.revision,...intended});if(r?.accepted===false||!r?.result)throw Error(r?.error||'Save acknowledgement unavailable.');accept(r.result);setNotice('Execution limits saved. New admissions will use these limits. Existing work continues.');}
  catch(e){try{const r=await action.current('testing.execution.read',{});if(r?.accepted!==false&&r?.result&&same(form({...r.result,...intended}),form(r.result))){accept(r.result);setNotice('Current execution limits match your changes. The save was not repeated.')}else setError(String(e))}catch{setError(String(e))}}
  finally{pending.current=false;setBusy(false)}
 }
 const change=(group,key,value)=>setDraft(d=>['queue','concurrency'].includes(group)?{...d,[group]:{...d[group],[key]:value}}:{...d,profiles:{...d.profiles,[group]:{...d.profiles[group],[key]:value}}});
 const numberField=(group,key,label,value,effective,min,max,accessibleLabel=label)=>{
  const fieldKey=group+':'+key,invalid=badInput[fieldKey]||invalidNumber(value,min,max),id=`${fieldPrefix}-${group}-${key}`,help=id+'-help';
  return <label className="a-field" key={key}>{label}<input aria-label={accessibleLabel} aria-invalid={invalid||undefined} aria-describedby={help} type="number" step="1" min={min} max={max} value={value} placeholder={String(effective)} onInput={e=>setBadInput(old=>({...old,[fieldKey]:!!e.target.validity?.badInput}))} onChange={e=>{setBadInput(old=>({...old,[fieldKey]:!!e.target.validity?.badInput}));change(group,key,e.target.value)}}/><small id={help}>{invalid?`Enter a whole number from ${min} to ${max}, or leave empty for the default.`:`Effective: ${effective===0&&min===0?(key==='defaultWaitSeconds'?'Until stopped or cancelled':'No count limit'):effective}`}</small></label>;
 };
 return <section aria-label="Test execution limits" className="a-settings-section a-testing-section">
  <h3>Test execution limits</h3><p>Choose how long checks may wait and how much each test can use. Changes apply across all workspaces on this installation. Accepted checks keep their saved resource and time budgets. Lowering concurrency limits never stops active work.</p>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {!data?<button className="a-soft" type="button" disabled={busy} onClick={refresh}>Reload execution limits</button>:<>
   <p>{data.effectiveQueue.maxPending===0?'No count limit on pending checks':`Up to ${data.effectiveQueue.maxPending} pending checks`} across this installation{data.effectiveQueue.maxPendingPerChat===0?', with no per-chat count limit':`, up to ${data.effectiveQueue.maxPendingPerChat} per chat`}. Independent checks can overlap in separate environments{data.effectiveConcurrency.maxEnvironmentsPerChat===0?', with no per-chat environment count limit':`, up to ${data.effectiveConcurrency.maxEnvironmentsPerChat} per chat`}. Other checks wait for earlier work and cleanup. {data.effectiveQueue.defaultWaitSeconds===0?'Waiting checks stay queued until stopped or cancelled.':`Checks wait up to ${data.effectiveQueue.defaultWaitSeconds} seconds by default.`}</p>
   <details><summary>Advanced execution limits</summary><p>Leave a field empty to use its built-in default. For all work and queue count limits, 0 means no count limit. Queue waiting time of 0 means until Stop or cancellation. Profile limits must be positive whole numbers. Temporary and shared-memory limits apply to Docker; Incus uses its operating system mounts within the total memory limit.</p>
    <fieldset disabled={busy}><legend>Work concurrency</legend><p>Task chats count while they have outstanding work. Environments and other owned resources count until cleanup is confirmed; uncertain outcomes keep their place. Pending chat messages wait for their recipient to be ready; reserved replies keep room for results that are still coming. Pending-message limits apply separately to each receiving chat across this installation. Raising them lets saved waiting replies continue. Message-rate and watch limits apply only to new requests. Machine CPU, memory and storage budgets still apply to test environments. Configured count limits and ordered cleanup still apply. To queue several independent checks, leave the per-chat pending limit at 0 or set it high enough below.</p>{concurrencyFields.map(([key,label])=>numberField('concurrency',key,label,draft.concurrency[key],data.effectiveConcurrency[key],0,2147483647))}</fieldset>
    <fieldset disabled={busy}><legend>Queue</legend>{[['maxPending','Maximum pending checks'],['maxPendingPerChat','Maximum pending checks per chat'],['defaultWaitSeconds','Default queue wait (seconds)']].map(([key,label])=>numberField('queue',key,label,draft.queue[key],data.effectiveQueue[key],0,2147483647))}</fieldset>
    {data.effectiveProfiles.map(profile=><fieldset key={profile.id} disabled={busy}><legend>{profile.label}</legend>{fields.map(([key,label])=>numberField(profile.id,key,label,draft.profiles[profile.id][key],profile[key],1,key.endsWith('Seconds')?2147483647:1048576,`${profile.label}: ${label}`))}</fieldset>)}
   </details>
   {invalid&&<p role="alert">Some execution limits are invalid. Open Advanced execution limits and correct the marked fields. Your edits are kept.</p>}
   <div className="a-dialog-actions"><button className="a-primary" type="button" disabled={busy||!dirty||invalid} onClick={save}>Save execution limits</button><button className="a-soft" type="button" disabled={busy} onClick={refresh}>Discard execution edits and refresh</button></div>
  </>}
 </section>
}
