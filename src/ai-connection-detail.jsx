import React,{useEffect,useRef,useState} from 'react';
import {RefreshCw,Trash2} from 'lucide-react';
import {ChatGPTAccount} from './chatgpt-sign-in';
import {ProviderKeyPreview} from './provider-key-preview';
import {ProviderMessageTest} from './provider-message-test';
import {ModelSelect} from './model-select';
import {modelCatalogFor,formatModelChoice} from './model-catalog';
import {connectionTestability} from './setup-data';
import {
 buildNewChatDefaultClearPayload,
 buildNewChatDefaultSetPayload,
 chatEligibleProviders,
 providerDefaultModel,
 resolveNewChatDefaultView,
} from './ai-connections-data';

export function ConnectionPreference({id,providers,labels,busy,onChange}){
 const flight=useRef(false),[saving,setSaving]=useState(false),[error,setError]=useState('');
 const enabled=providers.filter(row=>row.enabled!==false),chat=enabled.filter(row=>row.config?.chat_enabled!==false);
 if(chat.length<2)return null;
 return <div className="a-connection-capability a-connection-preference"><div><label htmlFor={id}>Preferred chat connection</label><p className="a-caption">Used when model rules do not choose another connection. Existing chats keep their choices.</p>{error&&<p role="alert">{error}</p>}</div><select id={id} disabled={busy||saving} data-action="providers.reorder" value={chat[0].id} onChange={async event=>{
  const chosen=event.target.value;
  if(busy||flight.current||!chat.some(row=>row.id===chosen)||chosen===chat[0].id)return;
  flight.current=true;setSaving(true);setError('');
  try{await onChange({ids:[chosen,...enabled.filter(row=>row.id!==chosen).map(row=>row.id)],expectedIds:enabled.map(row=>row.id)})}
  catch(error){setError(error.message||'The preference was not confirmed. Review the saved order before trying again.')}
  finally{flight.current=false;setSaving(false)}
 }}>{chat.map(row=><option key={row.id} value={row.id}>{labels?.get(row.id)||row.displayName||row.id}</option>)}</select></div>;
}

function describeModelLabel(state,modelId,provider){
 if(!modelId)return '';
 const entry=provider?modelCatalogFor(state,provider):null;
 const formatted=formatModelChoice(modelId,entry,provider);
 if(formatted&&formatted!==modelId)return formatted;
 const item=(Array.isArray(entry?.models)?entry.models:[]).find(m=>m&&typeof m==='object'&&(m.id||m.value||m.model)===modelId);
 const friendly=item&&(item.display_name||item.displayName||item.name);
 return typeof friendly==='string'&&friendly.trim()?friendly.trim():modelId;
}

function sourceBadgeLabel(source){
 if(source==='workspace')return 'Workspace default';
 if(source==='app')return 'App-wide default';
 return 'Fallback to connection priority';
}

export function NewChatDefaultCard({idPrefix='new-chat-default',state,session=null,providers,labels,busy,act,onSetDefault,onClearDefault,onRefreshDefaults}){
 const flight=useRef(false);
 const [editing,setEditing]=useState(false);
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');

 const view=resolveNewChatDefaultView({
  state,
  providers,
  labels,
  session,
  formatModel:(modelId,provider)=>describeModelLabel(state,modelId,provider),
 });
 const chat=view.chatProviders;
 const defaultScope=view.hasWorkspaceContext&&(view.source==='workspace'||state?.setup?.configurationTarget?.kind==='workspace')?'workspace':'app';
 const [editScope,setEditScope]=useState(defaultScope);
 const scopedSaved=editScope==='workspace'?view.workspace:view.app;
 const initialProviderId=scopedSaved?.available?scopedSaved.instance:(chat[0]?.id||'');
 const initialModelId=scopedSaved?.model||(scopedSaved?.available?providerDefaultModel(scopedSaved.provider):providerDefaultModel(chat[0]))||'';
 const [selectedInstance,setSelectedInstance]=useState(initialProviderId);
 const [selectedModel,setSelectedModel]=useState(initialModelId);

 useEffect(()=>{
  if(!view.hasWorkspaceContext&&editScope==='workspace')setEditScope('app');
 },[view.hasWorkspaceContext,editScope]);

 useEffect(()=>{
  if(!editing){
   setEditScope(defaultScope);
  }
 },[defaultScope,editing]);

 useEffect(()=>{
  const saved=editScope==='workspace'?view.workspace:view.app;
  const nextInstance=saved?.available?saved.instance:(chat[0]?.id||'');
  const nextProvider=chat.find(row=>row.id===nextInstance)||chat[0]||null;
  const nextModel=saved?.model||providerDefaultModel(nextProvider)||'';
  setSelectedInstance(nextInstance);
  setSelectedModel(nextModel);
 },[editScope,editing,view.app?.instance,view.app?.model,view.workspace?.instance,view.workspace?.model,chat.map(row=>row.id).join(',')]);

 if(!chat.length&&!view.error&&!view.hasSavedDefault)return null;

 const activeProvider=chat.find(row=>row.id===selectedInstance)||null;
 const catalog=activeProvider?modelCatalogFor(state,activeProvider):null;
 const modelChoices=Array.isArray(catalog?.models)?catalog.models:[];
 const disabled=busy||saving;

 const activeSetPayload=buildNewChatDefaultSetPayload({
  scope:editScope,
  instance:selectedInstance,
  model:selectedModel,
  workspacePath:view.workspacePath,
  providers,
 });
 const canSave=activeSetPayload.ok&&!disabled;
 const scopeHasSaved=editScope==='workspace'?Boolean(view.workspace):Boolean(view.app);

 async function dispatchSet(payload){
  if(disabled||flight.current)return false;
  if(!payload.ok){
   setError(payload.error);
   return false;
  }
  flight.current=true;setSaving(true);setError('');setNotice('');
  try{
   const result=await (typeof onSetDefault==='function'?onSetDefault(payload.args):act('newChat.default.set',payload.args));
   if(result&&result.accepted===false){
    throw new Error(result.error||'The new-chat default was not confirmed.');
   }
   setNotice(payload.args.scope==='workspace'
    ?'Workspace default for new chats saved. Existing chats keep their choices.'
    :'App-wide default for new chats saved. Existing chats keep their choices.');
   setEditing(false);
   return true;
  }catch(err){
   setError(err?.message||'The new-chat default was not confirmed. Review the saved default before trying again.');
   return false;
  }finally{
   flight.current=false;setSaving(false);
  }
 }

 async function dispatchClear(scopeToClear,isRepair=false){
  if(disabled||flight.current)return false;
  const payload=buildNewChatDefaultClearPayload({scope:scopeToClear,workspacePath:view.workspacePath});
  if(!payload.ok){
   setError(payload.error);
   return false;
  }
  flight.current=true;setSaving(true);setError('');setNotice('');
  try{
   const result=await (typeof onClearDefault==='function'?onClearDefault(payload.args):act('newChat.default.set',payload.args));
   if(result&&result.accepted===false){
    throw new Error(result.error||'The new-chat default could not be cleared.');
   }
   setNotice(isRepair
    ?'Saved new-chat default cleared and repaired. Existing chats keep their choices.'
    :scopeToClear==='workspace'
     ?'Workspace default for new chats cleared. Existing chats keep their choices.'
     :'App-wide default for new chats cleared. Existing chats keep their choices.');
   if(!isRepair)setEditing(false);
   return true;
  }catch(err){
   setError(err?.message||'The new-chat default could not be cleared. Review the saved default before trying again.');
   return false;
  }finally{
   flight.current=false;setSaving(false);
  }
 }

 const repairScope=view.source==='workspace'||(view.hasWorkspaceContext&&!view.app&&view.workspace)?'workspace':(view.hasWorkspaceContext&&state?.setup?.configurationTarget?.kind==='workspace'?'workspace':'app');
 const effectiveModelText=view.effective?.modelLabel||(view.effective?.model)||'No default model chosen yet';
 const effectiveProviderText=view.effective?.providerLabel||'No chat connection available';
 const badge=sourceBadgeLabel(view.source);

 return <section className="a-new-chat-default" data-part="new-chat-default" data-source={view.source} aria-label="Default for new chats">
  <div className="a-new-chat-default-head">
   <div className="a-new-chat-default-copy">
    <div className="a-new-chat-default-title-row">
     <h4 className="a-new-chat-default-title">Default for new chats</h4>
     <span className="a-new-chat-default-badge" data-part="new-chat-default-source">{badge}</span>
    </div>
    <p className="a-new-chat-default-summary">
     <strong data-part="new-chat-default-model">{effectiveModelText}</strong>
     <span className="a-new-chat-default-sep" aria-hidden="true"> · </span>
     <span data-part="new-chat-default-connection">{effectiveProviderText}</span>
    </p>
    <p className="a-caption a-new-chat-default-caption">Applies only when starting a new chat. Existing chats keep their choices.</p>
    <div className="a-new-chat-default-scopes" data-part="new-chat-default-scopes">
     <span data-part="new-chat-default-app-summary">App-wide: {view.app?`${view.app.modelLabel} · ${view.app.providerLabel}`:'None (connection priority)'}</span>
     {view.hasWorkspaceContext&&<span data-part="new-chat-default-workspace-summary">Current workspace: {view.workspace?`${view.workspace.modelLabel} · ${view.workspace.providerLabel}`:'Inherits app-wide'}</span>}
    </div>
   </div>
   <div className="a-new-chat-default-actions">
    {chat.length>0&&<button
     type="button"
     className="a-soft"
     disabled={disabled}
     aria-expanded={editing}
     aria-controls={editing?`${idPrefix}-editor`:undefined}
     onClick={()=>{
      setError('');
      setNotice('');
      const next=!editing;
      setEditing(next);
      if(next&&typeof onRefreshDefaults==='function'){
       Promise.resolve(onRefreshDefaults(view.workspacePath)).catch(()=>{});
      }
     }}
    >{editing?'Close':'Change'}</button>}
   </div>
  </div>

  {view.error&&<div role="alert" className="a-new-chat-default-diagnostic" data-part="new-chat-default-error">
   <div className="a-new-chat-default-diagnostic-copy">
    <strong>Saved new-chat default needs repair</strong>
    <p>{view.error}</p>
   </div>
   <div className="a-new-chat-default-diagnostic-actions">
    <button
     type="button"
     className="a-primary"
     data-action="newChat.default.set"
     data-repair="true"
     disabled={disabled}
     onClick={()=>dispatchClear(repairScope,true)}
    >{saving?'Repairing…':'Clear / Reset default'}</button>
   </div>
  </div>}

  {error&&<p role="alert" className="a-new-chat-default-error" data-part="new-chat-default-action-error">{error}</p>}
  {notice&&<p role="status" className="a-new-chat-default-notice" data-part="new-chat-default-notice">{notice}</p>}

  {editing&&chat.length>0&&<div id={`${idPrefix}-editor`} className="a-new-chat-default-editor" data-part="new-chat-default-editor">
   <div className="a-new-chat-default-field">
    <label htmlFor={`${idPrefix}-scope`}>Scope</label>
    {view.hasWorkspaceContext?<select
     id={`${idPrefix}-scope`}
     disabled={disabled}
     value={editScope}
     onChange={event=>{setError('');setEditScope(event.target.value==='workspace'?'workspace':'app');}}
    >
     <option value="app">App-wide (all workspaces without a workspace default)</option>
     <option value="workspace">Current workspace ({view.workspacePath})</option>
    </select>:<p className="a-caption" id={`${idPrefix}-scope`} data-part="new-chat-default-scope-note">App-wide (open a workspace to set a workspace-specific new-chat default)</p>}
   </div>

   <div className="a-new-chat-default-field">
    <label htmlFor={`${idPrefix}-provider`}>New-chat connection</label>
    <select
     id={`${idPrefix}-provider`}
     disabled={disabled}
     value={selectedInstance}
     onChange={event=>{
      const nextId=event.target.value;
      setError('');
      setSelectedInstance(nextId);
      const nextRow=chat.find(row=>row.id===nextId)||null;
      const nextCatalog=nextRow?modelCatalogFor(state,nextRow):null;
      const nextCatalogIds=(Array.isArray(nextCatalog?.models)?nextCatalog.models:[]).map(m=>typeof m==='string'?m:(m?.id||m?.value||m?.model||'')).filter(Boolean);
      const fallbackModel=providerDefaultModel(nextRow)||nextCatalogIds[0]||'';
      setSelectedModel(fallbackModel);
     }}
    >{chat.map(row=><option key={row.id} value={row.id}>{labels?.get(row.id)||row.displayName||row.id}</option>)}</select>
   </div>

   <div className="a-new-chat-default-field">
    <label htmlFor={`${idPrefix}-model`}>New-chat model</label>
    {modelChoices.length>0?<ModelSelect
     id={`${idPrefix}-model`}
     label="New-chat model"
     value={selectedModel}
     catalogKey={activeProvider?.sharedCatalogKey||activeProvider?.id}
     entry={catalog}
     provider={activeProvider}
     includeFamilyTracks
     presentation="compact"
     state={state}
     act={act}
     disabled={disabled}
     onChange={value=>{setError('');setSelectedModel(typeof value==='string'?value.trim():'');}}
    />:<input
     id={`${idPrefix}-model`}
     type="text"
     value={selectedModel}
     placeholder={providerDefaultModel(activeProvider)||'Enter a model ID'}
     disabled={disabled}
     onChange={event=>{setError('');setSelectedModel(event.target.value);}}
    />}
   </div>

   <div className="a-new-chat-default-editor-actions">
    <button
     type="button"
     className="a-primary"
     data-action="newChat.default.set"
     disabled={!canSave}
     onClick={()=>dispatchSet(activeSetPayload)}
    >{saving?'Saving…':editScope==='workspace'?'Save workspace default':'Save app default'}</button>
    {scopeHasSaved&&<button
     type="button"
     className="a-soft"
     data-action="newChat.default.set"
     data-clear="true"
     disabled={disabled}
     onClick={()=>dispatchClear(editScope,false)}
    >{editScope==='workspace'?'Clear workspace default':'Clear app default'}</button>}
    <button
     type="button"
     className="a-link"
     disabled={disabled}
     onClick={()=>{setError('');setEditing(false);}}
    >Cancel</button>
   </div>
  </div>}
 </section>;
}

export function AIConnectionDetail({selected,service,state,session,act,busy,onModel,onDecisions,onCredentials,onRefresh,onCheck,onRemove,onAdvanced}){
 const catalog=modelCatalogFor(state,selected),check=connectionTestability(catalog);
 return <>
  {service.auth==='signin'&&<ChatGPTAccount account={selected?.account}/>}
  <p role={selected?.authenticationRequired?'alert':undefined}>{selected?.authenticationRequired?'Reconnect this account to continue.':selected?.accountConnected||selected?.credentialsConfigured?'Connected. Choose how Amplifier uses this account.':'Add credentials to use this connection.'}</p>
  <div className="a-connection-capabilities">
   {service.decisionOnly?<div className="a-connection-capability"><div><strong>Decision models</strong><p>Choose actions for browser and computer tasks.</p><small>Enable this connection separately for each surface. Your ordinary chat model still plans the work.</small></div><button type="button" className="a-soft" disabled={busy} onClick={onDecisions}>Choose decision preferences</button></div>:<>
   <div className="a-connection-capability"><div><strong>Chat</strong><p>{formatModelChoice(selected?.config?.default_model||selected?.config?.model,catalog,selected)||'Choose a model'}</p></div><button type="button" className="a-soft" disabled={busy} onClick={onModel}>Choose model</button></div>
   </>}
  </div>
  <details className="a-everyday-disclosure"><summary>Account and connection checks</summary><div>
   <ProviderKeyPreview credential={selected?.credential}/>
   <div className="a-dialog-actions">
    <button type="button" className="a-soft" disabled={busy} onClick={onCredentials}>{service.auth==='signin'?(selected?.accountConnected?'Reconnect account':'Sign in'):'Change credentials'}</button>
    {!service.decisionOnly&&<button type="button" className="a-soft" disabled={busy||selected?.enabled===false||!check.supported} onClick={onCheck}>Check connection</button>}
    <button type="button" className="a-link" disabled={busy} onClick={onRefresh}><RefreshCw/>Refresh credentials</button>
   </div>
   {service.decisionOnly?<p className="a-caption">Saving credentials does not test this service. Tools using this connection report their results separately.</p>:<><p className="a-caption">{check.reason}</p>
   <ProviderMessageTest key={selected?.id} state={state} id={selected?.id} sessionId={session?.id} act={act} disabled={busy||selected?.enabled===false}/></>}
  </div></details>
  <div className="a-dialog-actions a-connection-secondary-actions"><button type="button" className="a-link" onClick={onAdvanced}>Full connection settings</button><button type="button" className="a-link a-danger" disabled={busy} onClick={onRemove}><Trash2/>Remove connection</button></div>
 </>;
}
