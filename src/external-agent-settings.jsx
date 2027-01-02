import React,{useEffect,useRef,useState} from 'react';
import {useSettingsDraft} from './settings-drafts';
import {SettingsActions} from './settings-layout';

const blank=()=>({label:'',command:'',arguments:'',cwd:'',sessionCwd:'',externalCanvas:true,externalOutputs:false,externalQuestions:false,externalReturns:false});
const blankDiscovery=()=>({url:'',tokenFile:'',caFile:''});
const editor=agent=>{
 const {externalOutbox:_externalOutbox,outbox:_outbox,...rest}=agent;
 const externalCanvas=rest.externalCanvas!==false;
 return {...blank(),...rest,externalCanvas,externalOutputs:externalCanvas&&rest.externalOutputs===true,externalQuestions:externalCanvas&&rest.externalQuestions===true,externalReturns:externalCanvas&&rest.externalReturns===true,arguments:(rest.args||[]).join('\n')};
};
function capabilityChange(current,key,value){
 if(current?.externalCanvas===false&&['externalOutputs','externalQuestions','externalReturns'].includes(key))return current;
 const next={...current,[key]:value};
 if(key==='externalCanvas'&&!value){
  next.externalOutputs=false;
  next.externalQuestions=false;
  next.externalReturns=false;
 }
 return next;
}
function configuration(draft,saved){
 const {id,label,command,cwd,sessionCwd,instanceId}=draft,canvas=draft.externalCanvas!==false;
 // Preserve exact launch arguments when editing only the name or directories.
 // A valid saved argument can itself contain a newline or be an empty string.
 const args=draft.arguments===saved?.arguments&&saved.args?saved.args:draft.arguments===''?[]:draft.arguments.split('\n').map(value=>value.replace(/\r$/,''));
 return {...(id?{id}:{}),label:label.trim(),command,args,...(cwd?{cwd}:{}),...(sessionCwd?{sessionCwd}:{}),...(sessionCwd&&draft.includeChatWorkspace?{includeChatWorkspace:true}:{}),...(instanceId?{instanceId}:{}),...(!canvas?{externalCanvas:false}:saved?.externalCanvas===false?{externalCanvas:true}:{}),...(canvas&&draft.externalOutputs?{externalOutputs:true}:{}),...(canvas&&draft.externalQuestions?{externalQuestions:true}:{}),...(canvas&&draft.externalReturns?{externalReturns:true}:{})};
}

function ScopedCapabilities({value,onChange,disabled=false,prefix}){
 const canvas=value.externalCanvas!==false;
 const set=(key,checked)=>onChange(key,checked);
 return <fieldset className="a-external-agent-capabilities" data-private="true" disabled={disabled}>
  <legend>Scoped MCP capabilities</legend>
  <p className="a-caption">Canvas is enabled by default for ACP agents that support HTTP MCP. Turn it off for remote or SSH agents that cannot reach this host. Outputs, Decision Cards / Questions, and Requested Returns are opt-in, require Canvas, and are scoped to chats with this external agent.</p>
  <label htmlFor={`${prefix}-canvas`}><input id={`${prefix}-canvas`} type="checkbox" checked={canvas} onChange={e=>set('externalCanvas',e.target.checked)}/>Canvas</label>
  <div className="a-external-agent-capability-dependents">
   <label htmlFor={`${prefix}-outputs`}><input id={`${prefix}-outputs`} type="checkbox" checked={canvas&&!!value.externalOutputs} disabled={disabled||!canvas} onChange={e=>set('externalOutputs',e.target.checked)}/>Outputs</label>
   <label htmlFor={`${prefix}-questions`}><input id={`${prefix}-questions`} type="checkbox" checked={canvas&&!!value.externalQuestions} disabled={disabled||!canvas} onChange={e=>set('externalQuestions',e.target.checked)}/>Decision Cards / Questions</label>
   <label htmlFor={`${prefix}-returns`}><input id={`${prefix}-returns`} type="checkbox" checked={canvas&&!!value.externalReturns} disabled={disabled||!canvas} onChange={e=>set('externalReturns',e.target.checked)}/>Requested Returns</label>
  </div>
 </fieldset>;
}

function InstanceDiscoverySection({busy,form,result,capabilities,pending,blockers,existing,valid,urlInputRef,saveButtonRef,onChange,onDiscover,onClear,onCapabilityChange,onSave}){
 return <section className="a-instance-discovery" aria-label="Connect Constellation Instance">
  <h4>Connect Constellation Instance (URL)</h4>
  <p>Verify an Instance descriptor before saving its local ACP bridge settings.</p>
  <fieldset className="a-external-agent-fields" data-private="true" disabled={busy||!!pending}>
   <label htmlFor="external-agent-discovery-url">Instance URL</label><input ref={urlInputRef} id="external-agent-discovery-url" value={form.url} onChange={e=>onChange('url',e.target.value)} placeholder="https://127.0.0.1:58454" autoComplete="url" spellCheck={false}/>
   <label htmlFor="external-agent-discovery-token-file">ACP token file path (optional)</label><input id="external-agent-discovery-token-file" value={form.tokenFile} onChange={e=>onChange('tokenFile',e.target.value)} placeholder="/path/to/private/instance-token" autoComplete="off" spellCheck={false}/>
   <details><summary>Advanced discovery</summary>
    <label htmlFor="external-agent-discovery-ca-file">Discovery CA file (optional)</label><input id="external-agent-discovery-ca-file" value={form.caFile} onChange={e=>onChange('caFile',e.target.value)} placeholder="/path/to/instance-ca.pem" autoComplete="off" spellCheck={false}/>
    <p className="a-caption">The ACP bridge must also trust a custom CA. Any missing bridge prerequisite is shown before saving.</p>
   </details>
  </fieldset>
  <SettingsActions>
   <button type="button" className="a-soft" disabled={busy||!!pending||!form.url.trim()} onClick={onDiscover}>Discover instance</button>
   {(form.url||result)&&<button type="button" className="a-link" disabled={busy||!!pending} onClick={onClear}>Clear discovery</button>}
  </SettingsActions>
  {result&&<>
   <div className="a-instance-discovery-result" data-private="true">
    <h5>Verified Instance</h5>
    <dl className="a-instance-identity">
     <dt>Name</dt><dd>{result.result.instance.name||'Unnamed instance'}</dd>
     <dt>Instance ID</dt><dd><code>{result.result.instance.instanceId||result.result.entry.instanceId||'Not reported'}</code></dd>
     <dt>URL</dt><dd><code>{result.result.instance.url||result.args.url}</code></dd>
    </dl>
    <p className="a-caption">{result.result.attachmentVerified===true?'ACP attachment is verified.':'Instance identity is verified; ACP attachment has not been verified yet.'}</p>
    {!!blockers.length&&<div className="a-instance-blockers" role="status"><p>Resolve these prerequisites before saving:</p><ul>{blockers.map((item,index)=><li key={index}>{typeof item==='string'?item:item?.message||JSON.stringify(item)}</li>)}</ul></div>}
    {existing&&<p className="a-instance-existing" role="status">This Instance is already configured as <strong>{existing.label}</strong>. Edit that connection below instead of saving a duplicate.</p>}
   </div>
   <ScopedCapabilities value={capabilities} onChange={onCapabilityChange} disabled={busy||!!pending} prefix="instance-discovery"/>
   <SettingsActions><button ref={saveButtonRef} type="button" className="a-primary" disabled={busy||(!pending&&!valid)} onClick={onSave}>{pending?'Check the same change':'Save verified connection'}</button></SettingsActions>
  </>}
  {pending&&<p role="status">The save is not confirmed. Check the same change to learn its outcome; the exact request will be reused.</p>}
 </section>;
}

function ExternalAgentListSection({agents,busy,pending,onEdit,onAdd,onRefresh}){
 return <>
  {agents===null?<p role="status">{busy?'Loading connections…':'Connections could not be loaded.'}</p>:agents.length?<ul className="a-external-agent-list">{agents.map(agent=><li key={agent.id}><span>{agent.label}</span><button type="button" className="a-soft" disabled={busy||!!pending} onClick={()=>onEdit(agent.id)} aria-label={'Edit '+agent.label}>Edit</button></li>)}</ul>:<p>No external agents configured yet.</p>}
  <SettingsActions><button type="button" className="a-primary" disabled={busy||agents===null||!!pending} onClick={onAdd}>Add external agent</button><button type="button" className="a-soft" disabled={busy||!!pending} onClick={onRefresh}>Refresh connections</button></SettingsActions>
 </>;
}

function ExternalAgentEditorSection({draft,busy,pending,valid,dirty,nameInput,saveButton,editorHeading,onChange,onSave,onCancel,onRemove,onReload}){
 return <>
  <h4 ref={editorHeading} tabIndex={-1}>{draft.id?'Edit connection':'Add external agent'}</h4>
  <fieldset className="a-external-agent-fields" data-private="true" disabled={busy||!!pending}>
   <label htmlFor="external-agent-name">Name</label><input ref={nameInput} id="external-agent-name" value={draft.label} onChange={e=>onChange('label',e.target.value)} placeholder="My Constellation agent" autoComplete="off"/>
   <label htmlFor="external-agent-command">Command</label><input id="external-agent-command" value={draft.command} onChange={e=>onChange('command',e.target.value)} placeholder="/path/to/agent-instance" autoComplete="off" spellCheck={false}/>
   <p className="a-caption">The executable on this Amplifier host that starts the agent’s ACP connection. Saving does not install or start it.</p>
   <label htmlFor="external-agent-arguments">Arguments — one per line</label><textarea id="external-agent-arguments" rows={5} value={draft.arguments} onChange={e=>onChange('arguments',e.target.value)} placeholder={'acp\n--home\n/path/to/instance\n--token-file\n/path/to/token'} autoComplete="off" spellCheck={false}/>
   <p className="a-caption">Use individual arguments without shell quotes. For credentials, use the agent’s token-file option or existing configuration.</p>
   <details><summary>Working directories</summary>
    <label htmlFor="external-agent-cwd">Launch directory (optional)</label><input id="external-agent-cwd" value={draft.cwd} onChange={e=>onChange('cwd',e.target.value)} autoComplete="off" spellCheck={false}/>
    <p className="a-caption">Leave blank to inherit the app’s launch directory.</p>
    <label htmlFor="external-agent-session-cwd">Agent workspace (optional)</label><input id="external-agent-session-cwd" value={draft.sessionCwd} onChange={e=>onChange('sessionCwd',e.target.value)} autoComplete="off" spellCheck={false}/>
    <p className="a-caption">Leave the agent workspace blank to use this chat’s workspace. For a remote instance, it must exist on that instance.</p>
    {draft.sessionCwd&&<>
     <label htmlFor="external-agent-include-chat-workspace"><input id="external-agent-include-chat-workspace" type="checkbox" checked={!!draft.includeChatWorkspace} onChange={e=>onChange('includeChatWorkspace',e.target.checked)}/> Also use the selected project in new chats</label>
     {draft.includeChatWorkspace&&<p className="a-caption">The project must be accessible at the same path on the agent.</p>}
    </>}
   </details>
   <ScopedCapabilities value={draft} onChange={onChange} disabled={busy||!!pending} prefix="external-agent"/>
  </fieldset>
  {draft.id&&<p className="a-caption">Changing the command, arguments, or directories requires a new chat. Existing chats keep their original connection binding. Removing this connection keeps saved history.</p>}
  <SettingsActions>
   <button ref={saveButton} type="button" className="a-primary" disabled={busy||(!pending&&(!valid||!dirty))} onClick={onSave}>{pending?'Check the same change':'Save connection'}</button>
   <button type="button" className="a-soft" disabled={busy||!!pending} onClick={onCancel}>Cancel</button>
   {draft.id&&<button type="button" className="a-soft a-danger" disabled={busy||!!pending||dirty} onClick={onRemove}>Remove connection</button>}
   {draft.id&&!pending&&<button type="button" className="a-link" disabled={busy} onClick={onReload}>Discard edits and reload</button>}
  </SettingsActions>
  {pending&&<p role="status">The change is not confirmed. Check the same change to learn its outcome. Keep Settings open until it is confirmed.</p>}
 </>;
}

export function ExternalAgentSettings({act,navigate=()=>{}}){
 const [agents,setAgents]=useState(null),[draft,setDraft]=useState(null),[saved,setSaved]=useState(null),[revision,setRevision]=useState(null);
 const [busy,setBusy]=useState(false),[pending,setPending]=useState(null),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [discoveryForm,setDiscoveryForm]=useState(blankDiscovery),[discoveryResult,setDiscoveryResult]=useState(null),[discoveryCapabilities,setDiscoveryCapabilities]=useState(blank),[discoveryPending,setDiscoveryPending]=useState(null);
 const alive=useRef(true),operation=useRef(false);
 const nameInput=useRef(null),saveButton=useRef(null),editorHeading=useRef(null),discoveryUrlInput=useRef(null),discoverySaveButton=useRef(null);
 const request=async(name,args={},meta={})=>{
  const response=await act(name,args,{feedback:false,...meta});
  if(!response?.accepted)throw Object.assign(Error(response?.error||'The request was not confirmed.'),{status:response?.status,unconfirmed:response?.unconfirmed});
  return response.result;
 };
 const run=async(work)=>{
  if(operation.current)return;operation.current=true;setBusy(true);setError('');setNotice('');
  try{await work()}catch(e){if(alive.current)setError(e.message)}finally{operation.current=false;if(alive.current)setBusy(false)}
 };
 const load=()=>run(async()=>{const result=await request('externalAgents.list');if(alive.current)setAgents(result.agents)});
 useEffect(()=>{alive.current=true;load();return()=>{alive.current=false}},[]);
 const clearEditor=()=>{setDraft(null);setSaved(null);setRevision(null);setPending(null);setError('')};
 const clearDiscovery=()=>{setDiscoveryForm(blankDiscovery());setDiscoveryResult(null);setDiscoveryCapabilities(blank());setDiscoveryPending(null);setError('')};
 const discoveryDirty=!!discoveryResult||!!discoveryForm.url.trim()||!!discoveryForm.tokenFile.trim()||!!discoveryForm.caFile.trim();
 const discard=()=>{if(operation.current||pending||discoveryPending)return false;clearEditor();clearDiscovery()};
 const cancelEditor=()=>{if(operation.current||pending)return false;clearEditor()};
 const cancelDiscovery=()=>{if(operation.current||discoveryPending)return false;clearDiscovery()};
 const dirty=!!draft&&JSON.stringify(draft)!==JSON.stringify(saved);
 useSettingsDraft('external-agents',{label:'External agent connection',dirty:dirty||!!pending||discoveryDirty||!!discoveryPending,review:()=>navigate('external-agents'),
  reviewTarget:()=>[draft?nameInput.current:discoveryUrlInput.current,draft?saveButton.current:discoverySaveButton.current,editorHeading.current],discard});
 const open=id=>run(async()=>{
  const result=await request('externalAgents.get',{id});
  if(alive.current){const value=editor(result.agent);setDraft(value);setSaved(value);setRevision(result.revision)}
 });
 const change=(key,value)=>{setDraft(current=>capabilityChange(current,key,value));setNotice('')};
 const changeDiscovery=(key,value)=>{setDiscoveryForm(current=>({...current,[key]:value}));setDiscoveryResult(null);setDiscoveryCapabilities(blank());setError('')};
 const changeDiscoveryCapability=(key,value)=>setDiscoveryCapabilities(current=>capabilityChange(current,key,value));
 const discover=()=>run(async()=>{
  const args={url:discoveryForm.url.trim(),...(discoveryForm.tokenFile.trim()?{tokenFile:discoveryForm.tokenFile.trim()}:{}),...(discoveryForm.caFile.trim()?{caFile:discoveryForm.caFile.trim()}:{})};
  const result=await request('externalAgents.discoverInstance',args);
  if(!result?.instance||!result?.entry)throw Error('The Instance descriptor could not be verified. Check the URL and connection details.');
  if(alive.current){setDiscoveryResult({args,result});setDiscoveryCapabilities(editor(result.entry))}
 });
 const saveDiscovered=()=>run(async()=>{
  const base=discoveryResult?.result?.entry;
  if(!base)throw Error('Discover and verify an Instance before saving.');
  const agent=configuration(discoveryCapabilities,editor(base));
  const command=discoveryPending||{id:crypto.randomUUID(),name:'externalAgents.save',args:{agent}};
  setDiscoveryPending(command);
  try{
   const result=await request(command.name,command.args,{id:command.id});
   if(alive.current){setAgents(result.agents||agents);clearDiscovery();setNotice('Connection saved. Choose it when starting a new chat.')}
  }catch(e){if(alive.current&&!e.unconfirmed&&e.status>=400&&e.status<500&&e.status!==408)setDiscoveryPending(null);throw e}
 });
 const mutate=kind=>run(async()=>{
  const command=pending||{id:crypto.randomUUID(),name:'externalAgents.'+kind,args:kind==='remove'?{id:draft.id,expectedRevision:revision}:{agent:configuration(draft,saved),...(draft.id?{expectedRevision:revision}:{})}};
  setPending(command);
  try{
   const result=await request(command.name,command.args,{id:command.id});
   if(alive.current){setAgents(result.agents);clearEditor();setNotice(command.name.endsWith('remove')?'Connection removed. Saved chats are kept.':'Connection saved. Choose it when starting a new chat.')}
  }catch(e){if(alive.current&&!e.unconfirmed&&e.status>=400&&e.status<500&&e.status!==408)setPending(null);throw e}
 });
 const valid=!!draft?.label.trim()&&!!draft?.command.trim();
 const blockers=discoveryResult?.result?.blockers||[];
 const existingDiscovery=discoveryResult&&agents?.find(agent=>agent.id===discoveryResult.result.entry.id);
 const discoveryValid=!!discoveryResult&&Array.isArray(blockers)&&blockers.length===0&&!existingDiscovery&&!!discoveryCapabilities.label?.trim()&&!!discoveryCapabilities.command?.trim();
 return <section className="a-settings-section" aria-label="External agents">
  <p>Connect agents that speak ACP, including Constellation instances. Choose an agent when you start a chat; its model and tools are configured in that agent.</p>
  {!draft?<><InstanceDiscoverySection busy={busy} form={discoveryForm} result={discoveryResult} capabilities={discoveryCapabilities} pending={discoveryPending} blockers={blockers} existing={existingDiscovery} valid={discoveryValid} urlInputRef={discoveryUrlInput} saveButtonRef={discoverySaveButton} onChange={changeDiscovery} onDiscover={discover} onClear={cancelDiscovery} onCapabilityChange={changeDiscoveryCapability} onSave={saveDiscovered}/>
   <ExternalAgentListSection agents={agents} busy={busy} pending={discoveryPending} onEdit={open} onAdd={()=>{const value=blank();setDraft(value);setSaved(value);setRevision(null);setError('');setNotice('')}} onRefresh={load}/>
  </>:<ExternalAgentEditorSection draft={draft} busy={busy} pending={pending} valid={valid} dirty={dirty} nameInput={nameInput} saveButton={saveButton} editorHeading={editorHeading} onChange={change} onSave={()=>mutate('save')} onCancel={cancelEditor} onRemove={()=>mutate('remove')} onReload={()=>open(draft.id)}/>}
  {notice&&<p role="status">{notice}</p>}{error&&<p role="alert" data-private="true">{error}</p>}
 </section>;
}
