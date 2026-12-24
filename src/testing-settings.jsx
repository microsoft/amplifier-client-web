import React,{useEffect,useRef,useState} from 'react';
import {useSettingsDraft} from './settings-drafts';
import {SettingsActions} from './settings-layout';
import {TestRunnerSettings} from './test-runner-settings';
import {ExecutionLimits} from './testing-execution-settings';

const gib=1024**3;
const fields=[['maxRunning','Running test environments',1],['maxInstances','Running and retained environments',1],['minFreeBytes','Minimum free disk space (GiB)',gib]];
const sourceNames={global:'Global setting',runner:'Runner override',configured:'Runner configuration','backend-default':'Backend default'};
const same=(a,b)=>JSON.stringify(Object.entries(a).sort())===JSON.stringify(Object.entries(b).sort());
const inputs=values=>Object.fromEntries(fields.map(([key,,unit])=>[key,values[key]===undefined?'':String(values[key]/unit)]));
function values(draft){
 const result={};
 for(const [key,,unit] of fields){
  if(draft[key]==='')continue;
  const value=Number(draft[key])*unit;
  if(!Number.isFinite(value)||value<0||!Number.isSafeInteger(value))throw Error('Enter whole environment counts and a nonnegative disk size.');
  result[key]=value;
 }
 return result;
}
function Limits({label,draft,setDraft,disabled}){
 return <fieldset disabled={disabled}><legend>{label}</legend>{fields.map(([key,title,unit])=><label className="a-field" key={key}>{title}
  <input type="number" min="0" step={unit===1?'1':'any'} inputMode={unit===1?'numeric':'decimal'} value={draft[key]} placeholder="Inherit" onChange={event=>setDraft(old=>({...old,[key]:event.target.value}))}/>
 </label>)}</fieldset>;
}
export function TestingSettings({act,navigate}){
 const [data,setData]=useState(null),[defaults,setDefaults]=useState(inputs({})),[overrides,setOverrides]=useState(inputs({})),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const pending=useRef(false),action=useRef(act);action.current=act;
 const dirty=!!data&&(JSON.stringify(defaults)!==JSON.stringify(inputs(data.defaults))||JSON.stringify(overrides)!==JSON.stringify(inputs(data.runnerOverrides)));
 function accept(result){setData(result);setDefaults(inputs(result.defaults));setOverrides(inputs(result.runnerOverrides))}
 useSettingsDraft('testing-capacity',{label:'Environments',dirty,review:()=>navigate('testing'),discard:()=>{if(data)accept(data)}});
 useEffect(()=>{let live=true;action.current('testing.capacity.read',{}).then(response=>{
  if(!response?.accepted||!response.result)throw Error(response?.error||'Testing settings could not be read.');
  if(live)accept(response.result);
 }).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[]);
 async function save(){
  if(pending.current)return;
  pending.current=true;setBusy(true);setError('');setNotice('');
  let intended;
  try{
   intended={expectedRevision:data.revision,defaults:values(defaults),...(data.runnerId?{runnerId:data.runnerId,runnerOverrides:values(overrides)}:{})};
   const response=await action.current('testing.capacity.save',intended);
   if(!response?.accepted||!response.result)throw Error(response?.error||'Testing settings could not be saved.');
   accept(response.result);setNotice('Testing limits saved. Waiting checks will reconsider capacity. Work already admitted keeps running.');
  }catch(e){
   // A lost acknowledgement is not evidence of failure. Read the saved
   // values once; never replay the mutation to discover its outcome.
   let confirmed=false;
   if(intended)try{
    const response=await action.current('testing.capacity.read',{}),current=response?.result;
    if(response?.accepted&&current&&same(current.defaults,intended.defaults)&&(!intended.runnerId||(current.runnerId===intended.runnerId&&same(current.runnerOverrides,intended.runnerOverrides)))){
     accept(current);setNotice('Current testing settings match your changes. No settings were replayed.');confirmed=true;
    }
   }catch{}
   if(!confirmed)setError(e.message+' Your edits are kept. Refresh to review the current saved values.');
  }finally{pending.current=false;setBusy(false)}
 }
 async function refresh(){
  if(pending.current)return;
  pending.current=true;setBusy(true);setError('');
  try{
   const response=await action.current('testing.capacity.read',{});
   if(!response?.accepted||!response.result)throw Error(response?.error||'Testing settings could not be refreshed.');
   // Refresh updates the comparison token but never silently rebases an edited
   // runner form onto a different connection.
   accept(response.result);setNotice('Current settings loaded.');
  }catch(e){setError(e.message)}finally{pending.current=false;setBusy(false)}
 }
 return <section className="a-testing-settings" aria-label="Environments">
  <SandboxSetup act={act}/>
  <p>Choose how much isolated testing Amplifier can run across your workspaces. Higher limits allow more work at once when the machine has enough resources.</p>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {!data?<button className="a-soft" disabled={busy} onClick={refresh}>Reload testing settings</button>:<>
   <p>{data.scope}</p>
   <h4>{data.runner.backend?`${{incus:'Incus',sandbox:'Sandbox',docker:'Docker'}[data.runner.backend]||data.runner.backend} test runner`:'Test runner not ready'}</h4>
   <p>{data.runner.description}</p>
   <dl>{fields.map(([key,title,unit])=><React.Fragment key={key}><dt>{title}</dt><dd>{data.effective[key]===0?'No limit':data.effective[key]/unit} <small>· {sourceNames[data.sources[key]]||'Global default'}</small></dd></React.Fragment>)}</dl>
   <details><summary>Advanced limits</summary>
    <p>Zero disables a limit. Leave a field empty to inherit the runner configuration or backend default. Lowering a limit prevents new admissions until there is room; it does not stop active work.</p>
    <Limits label="Global defaults" draft={defaults} setDraft={setDefaults} disabled={busy}/>
    {data.runnerId&&<details><summary>Overrides for this runner connection</summary>
     <p>Optional values for this configured connection only. Empty fields use the global defaults. A different connection, including an alias, has its own override; these are not machine-wide settings.</p>
     <Limits label="Runner overrides" draft={overrides} setDraft={setOverrides} disabled={busy}/>
    </details>}
    <p className="a-caption">{data.limitsScope} Machine resource budgets are shown below. Queue and profile limits are available in Test execution limits.</p>
   </details>
   <SettingsActions><button className="a-primary" disabled={busy||!dirty} onClick={save}>Save testing limits</button><button className="a-soft" disabled={busy} onClick={refresh}>{dirty?'Discard changes and reload':'Refresh settings'}</button></SettingsActions>
  </>}
  <MachineResources act={act} navigate={navigate}/>
  <TestRunnerSettings act={act} navigate={navigate}/>
  <ExecutionLimits act={act} navigate={navigate}/>
 </section>;
}

export function SandboxSetup({act}){
 const [data,setData]=useState(null),[folder,setFolder]=useState(''),[preset,setPreset]=useState('ubuntu-command'),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const live=useRef(false),pending=useRef(false),epoch=useRef(0),action=useRef(act);action.current=act;
 async function load(){const response=await action.current('testing.sandbox.read',{});if(!response?.accepted||!response.result)throw Error(response?.error||'Sandbox settings could not be read.');return response.result}
 useEffect(()=>{live.current=true;refresh();return()=>{live.current=false;epoch.current++}},[]);
 const working=['accepted','running'].includes(data?.operation?.state),blocked=busy||working;
 async function refresh(){if(pending.current)return;const current=++epoch.current;try{const value=await load();if(live.current&&current===epoch.current){setData(value);setError('')}}catch(e){if(live.current&&current===epoch.current)setError(e.message)}}
 useEffect(()=>{if(!working)return;const timer=setInterval(refresh,1500);return()=>clearInterval(timer)},[working]);
 async function run(name,extra={},retained=null){
  if(pending.current||working||!data)return;
  pending.current=true;const current=++epoch.current;setBusy(true);setError('');
  try{
   const response=await action.current('testing.sandbox.'+name,retained||{requestId:crypto.randomUUID(),expectedRevision:data.revision,...extra});
   if(!response?.accepted||!response.result)throw Error(response?.error||'The setup request was not confirmed.');
   if(live.current&&current===epoch.current)setData(response.result);
  }catch(e){
   // A lost reply is observed through the existing setup receipt, never replayed.
   try{const value=await load();if(live.current&&current===epoch.current)setData(value)}catch{}
   if(live.current&&current===epoch.current)setError('Couldn’t confirm setup. Refresh status to check its result.');
  }finally{pending.current=false;if(live.current&&current===epoch.current)setBusy(false)}
 }
 const inspection=data?.inspection,unavailable=data&&(!data.supported||!data.package?.compatible);
 const desktop=data?.selected?.kind==='windows-desktop'||inspection?.choices.some(choice=>choice.settings?.kind==='windows-desktop');
 const supportsReachDtuPreset=!desktop&&Array.isArray(data?.presets)&&data.presets.includes('ubuntu-reach-dtu');
 const isProvisionedReachDtu=item=>Boolean(item&&item.reachChannel===true&&item.previewChannel===true&&item.networkProxy===true&&item.provisioned===true);
 const continuing=!!data?.operation?.canContinue,available=inspection?.choices.some(choice=>choice.available);
 const hasReachDtu=!!inspection?.choices.some(choice=>choice.available&&isProvisionedReachDtu(choice));
 const selectedPreset=continuing?(data?.operation?.request?.preset||preset):preset;
 const reachPreset=supportsReachDtuPreset&&selectedPreset==='ubuntu-reach-dtu',prepare=!desktop&&(reachPreset?!hasReachDtu:!available);
 const setupArgs={...(prepare&&reachPreset?{preset:selectedPreset}:{}),...(folder?{stateRoot:folder}:{})};
 const continueGuidance='Continue setup to check or finish the original preparation.';
 const continueDetail=continuing&&typeof data?.operation?.detail==='string'?data.operation.detail.trim():'';
 const continueOutcome=continueDetail&&continueDetail!==continueGuidance?`${continueDetail}${/[.!?]$/.test(continueDetail)?'':'.'} ${continueGuidance}`:continueGuidance;
 const outcome=error||(!data?'Loading Sandbox settings…':unavailable?data.reason:working?data.operation.detail:continuing?continueOutcome:data.operation?.state==='outcome_unknown'?'Couldn’t confirm the check. Refresh status.':data.operation?.state==='failed'?data.operation.detail:inspection?.prepared?'Ubuntu is prepared. Choose it for future work.':inspection&&!inspection.choices.length?'Set up Sandbox to prepare Ubuntu for this computer.':data.operation?.state==='completed'?'Availability checked.':'');
 return <section className="a-testing-section" aria-label="Sandbox setup"><h4>Sandbox</h4>
  <p>Run work in an isolated computer.</p>
  {data?.selected&&<p>Selected: {data.selected.kind==='windows-desktop'?`${data.selected.name} · ${data.selected.location}`:`${data.selected.baselineId} · revision ${data.selected.baselineRevision} · ${data.selected.name} · ${data.selected.location}`}</p>}
  {desktop&&<p>Windows desktops are disposable. Network access is off. Closing a desktop discards its contents; it cannot be stopped and kept for later.</p>}
  {!desktop&&!available&&<p>On Mac and Linux, setup may download Ubuntu. Your current environment stays selected until you choose another.</p>}
  {outcome&&<p role={error||unavailable||['failed','outcome_unknown'].includes(data?.operation?.state)?'alert':'status'}>{outcome}</p>}
  {data?.supported&&data.package?.compatible&&supportsReachDtuPreset&&<>
   <label className="a-field">Sandbox preset<select aria-label="Sandbox preset" value={selectedPreset} disabled={blocked||continuing} onChange={event=>setPreset(event.target.value)}><option value="ubuntu-command">Ubuntu command</option><option value="ubuntu-reach-dtu">Ubuntu + browser &amp; DTU</option></select></label>
   {prepare&&reachPreset&&<p>Downloads Ubuntu and runs a one-time setup VM to install browser automation and container tools.</p>}
  </>}
  {data?.supported&&data.package?.compatible&&<button type="button" className="a-soft" disabled={blocked||(continuing&&!data.operation.request)} onClick={()=>continuing?run('setup',{},data.operation.request):run(prepare?'setup':'check',setupArgs)}>{continuing?'Continue setup':prepare?(reachPreset?'Prepare Ubuntu + browser & DTU':'Set up Sandbox'):'Check availability'}</button>}
  {inspection&&<ul>{inspection.choices.map(choice=>{const native=choice.settings?.kind==='windows-desktop';return <li key={choice.id}><strong>{native?choice.label:choice.baselineId}</strong><p>{native?`${choice.settings.memoryMb/1024} GiB memory · No network access`:`${choice.label} · revision ${choice.baselineRevision}`}</p>
    {choice.reasons.map((reason,index)=><p key={index}>{reason}</p>)}
    <button type="button" className="a-soft" disabled={blocked||!choice.available} onClick={()=>run('select',{inspectionId:data.operation.id,candidateId:choice.id})}>{native?`Use ${choice.label}`:`Use ${choice.baselineId} · revision ${choice.baselineRevision}${isProvisionedReachDtu(choice)?' · Browser & DTU':''}`}</button>
   </li>})}</ul>}
  {(data?.selected||!!inspection?.choices.length)&&<p>Applies to new environments.</p>}
  {data&&<details><summary>Advanced</summary>
   <p>{data.package?.compatible?'Sandbox software is included':'The included Sandbox software needs repair'}{data.package?.version?' · '+data.package.version:''}.</p>
   <p>Folder: {inspection?.stateRoot||data.selected?.stateRoot||'Sandbox’s normal location'}</p>
   {data.selected&&<p>{data.selected.network==='none'?'Network access is off.':'Internet-only networking is selected.'}</p>}
   {inspection&&<><ul>{inspection.engines.map(engine=><li key={engine.name}>{engine.name}: {engine.installed&&engine.host_compatible?'Installed for this computer':'Not available on this computer'}</li>)}</ul><ul>{inspection.choices.map(choice=><li key={choice.id}>{choice.label}{choice.settings?.kind==='windows-desktop'?'':` · revision ${choice.baselineRevision}`}</li>)}</ul><p>Guest, desktop and application readiness have not been tested.</p></>}
   <p>Availability checks may update Sandbox’s local records but never download images. {prepare&&reachPreset?'Setup uses the fixed Ubuntu image and runs a one-time setup VM to install browser automation and container tools; it does not install engines or change system permissions.':'Setup uses the fixed Ubuntu image and verified preparation files; it does not install engines, change system permissions or start a guest.'}</p>
   {data.supported&&data.package?.compatible&&<><p>Use an existing private folder, or leave this empty for the selected folder or normal location. No files are moved.</p>
    <label className="a-field">Existing Sandbox folder<input value={folder} disabled={blocked} onChange={event=>setFolder(event.target.value)} placeholder="Use the normal Sandbox location"/></label>
    <button type="button" className="a-soft" disabled={blocked||continuing} onClick={()=>run('check',folder?{stateRoot:folder}:{})}>Check availability only</button>
   </>}
  </details>}
  <button type="button" className="a-soft" disabled={busy} onClick={refresh}>Refresh Sandbox status</button>
 </section>;
}

const machineFields=[['maxReservedCpu','Reserved CPU cores',1],['maxReservedMemoryMiB','Reserved memory (GiB)',1024],['minAvailableMemoryMiB','Keep memory available (GiB)',1024],['minFreeBytes','Keep home disk space free (GiB)',gib],['maxLoadPercent','Maximum CPU load (%)',1],['maxPreparing','Concurrent dependency builds',1]];
const machineInputs=value=>Object.fromEntries(machineFields.map(([key,,unit])=>[key,value[key]===undefined?'':String(value[key]/unit)]));
export function MachineResources({act,navigate,draftId='testing-machine',title='This machine’s test resources'}){
 const [data,setData]=useState(null),[draft,setDraft]=useState(machineInputs({})),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const pending=useRef(false),action=useRef(act);action.current=act;
 const dirty=!!data?.supported&&JSON.stringify(draft)!==JSON.stringify(machineInputs(data.limits));
 function accept(current){setData(current);if(current.supported)setDraft(machineInputs(current.limits))}
 useSettingsDraft(draftId,{label:'Machine test resources',dirty,review:()=>navigate('testing'),discard:()=>{if(data)accept(data)}});
 async function load(){const response=await action.current('testing.machine.read',{});if(!response?.accepted||!response.result)throw Error(response?.error||'Machine resources could not be read.');return response.result}
 useEffect(()=>{let live=true;load().then(current=>{if(live)accept(current)}).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[]);
 async function refresh(){if(pending.current)return;pending.current=true;setBusy(true);setError('');try{accept(await load())}catch(e){setError(e.message)}finally{pending.current=false;setBusy(false)}}
 async function save(){
  if(pending.current)return;pending.current=true;setBusy(true);setError('');setMessage('');let intended;
  try{
   const limits={};for(const [key,,unit] of machineFields){if(draft[key]==='')continue;const value=Number(draft[key])*unit;if(!Number.isSafeInteger(value)||value<0)throw Error('Enter nonnegative resource amounts.');limits[key]=value}
   intended={expectedRevision:data.revision,limits};
   const response=await action.current('testing.machine.save',intended);if(!response?.accepted||!response.result)throw Error(response?.error||'Machine limits could not be saved.');
   accept(response.result);setMessage('Machine limits saved. Active work keeps running. Waiting checks will reconsider capacity.');
  }catch(e){let confirmed=false;if(intended)try{const current=await load();if(current.supported&&same(current.limits,intended.limits)){accept(current);setMessage('Current machine limits match your changes. No settings were replayed.');confirmed=true}}catch{}if(!confirmed)setError(e.message+' Your edits are kept.');}
  finally{pending.current=false;setBusy(false)}
 }
 return <section className="a-testing-section" aria-label="Shared machine resources"><h4>{title}</h4>
  {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
  {data?.supported?<><p>{data.scope}</p><p>Reserved: {data.reserved.cpus} CPU cores and {(data.reserved.memoryMiB/1024).toFixed(1)} GiB memory across {data.reserved.count} checks. {data.reserved.preparing} dependency builds are admitted.</p>
   <p>Currently available: {(data.observed.availableMemoryMiB/1024).toFixed(1)} GiB memory and {(data.observed.freeBytes/gib).toFixed(1)} GiB disk space. These observations can change as other apps work.</p>
   <details><summary>Advanced machine budgets</summary><p>These settings are shared by cooperating local installations using this account. Empty uses the automatic value; zero disables that limit. CPU reservations allow oversubscription, so a core limit is not a measurement of current CPU use. Home disk space protects this account’s local storage; the runner’s disk limit separately protects container storage. Lowering a budget never stops admitted work.</p>
    <fieldset disabled={busy}><legend>Machine-wide limits for this account</legend>{machineFields.map(([key,label,unit])=><label className="a-field" key={key}>{label}<input type="number" min="0" step={unit===1?'1':'any'} value={draft[key]} placeholder={String(data.effective[key]/unit)} onChange={event=>setDraft(old=>({...old,[key]:event.target.value}))}/><small>Effective: {data.effective[key]===0?'No limit':data.effective[key]/unit} · {data.limits[key]===undefined?'Automatic':'Saved setting'}</small></label>)}</fieldset>
   </details></>:<p>{data?.reason||'Loading machine resource information…'}</p>}
  <div className="a-dialog-actions">
  {data?.supported&&<button className="a-primary" disabled={busy||!dirty} onClick={save}>Save machine budgets</button>}
  <button className="a-soft" disabled={busy} onClick={refresh}>{dirty?'Discard machine edits and refresh':'Refresh machine resources'}</button>
  </div>
 </section>;
}
