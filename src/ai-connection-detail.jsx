import React,{useEffect,useRef,useState} from 'react';
import {RefreshCw,Trash2} from 'lucide-react';
import {ChatGPTAccount} from './chatgpt-sign-in';
import {ProviderKeyPreview} from './provider-key-preview';
import {ProviderMessageTest} from './provider-message-test';
import {ModelSelect} from './model-select';
import {modelCatalogFor,formatModelChoice} from './model-catalog';
import {connectionTestability} from './setup-data';
import {useConfigurationTarget} from './configuration-scope';
import {
 buildNewChatDefaultClearPayload,
 buildNewChatDefaultGetPayload,
 buildNewChatDefaultSetPayload,
 providerDefaultModel,
 resolveNewChatDefaultView,
 resolveNewChatWorkspacePath,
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
 if(source==='error')return 'Saved default needs repair';
 if(source==='workspace')return 'Workspace default';
 if(source==='app')return 'App-wide default';
 return 'Fallback to connection priority';
}

const isDefaultsSnapshot=value=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value)&&['app','workspace','effective','error'].some(key=>Object.hasOwn(value,key));

function catalogModelIds(state,provider){
 const models=provider?modelCatalogFor(state,provider)?.models:null;
 return (Array.isArray(models)?models:[]).map(m=>typeof m==='string'?m:(m?.id||m?.value||m?.model||'')).filter(Boolean);
}

export function NewChatDefaultCard(props){
 const context=useConfigurationTarget();
 const target=props.configurationTarget||(context.kind==='workspace'?context:props.state?.setup?.configurationTarget);
 const workspacePath=resolveNewChatWorkspacePath(props.state,props.session,target);
 // Another workspace is another editor: drop its drafts, reads and receipts.
 return <NewChatDefaultPanel key={JSON.stringify([target?.kind||'global',target?.workspaceId||'',workspacePath])} {...props} target={target} workspacePath={workspacePath}/>;
}

function NewChatDefaultPanel({idPrefix='new-chat-default',state,session=null,providers,labels,busy,act,target,workspacePath}){
 const flight=useRef(false),mounted=useRef(true),readVersion=useRef(0),returnFocus=useRef(false);
 const card=useRef(null),trigger=useRef(null);
 const [editing,setEditing]=useState(false);
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [fetched,setFetched]=useState({data:null,error:''});
 const [reads,setReads]=useState(0);
 const [draft,setDraft]=useState(null);

 // state.newChatDefaults describes one workspace. A settings target for any
 // other workspace must read that workspace's own snapshot.
 const workspaceTarget=target?.kind==='workspace';
 const workspaceName=workspaceTarget?'This workspace':'Current workspace';
 const stateDefaults=state?.newChatDefaults;
 const unresolved=workspaceTarget&&!workspacePath;
 const foreign=workspaceTarget&&Boolean(workspacePath)&&workspacePath!==String(stateDefaults?.workspacePath||'').trim();
 const unconfirmed=unresolved||(foreign&&!fetched.data);

 const view=resolveNewChatDefaultView({
  state,
  providers,
  labels,
  session,
  configurationTarget:target,
  defaults:unresolved?null:foreign?fetched.data:fetched.data||stateDefaults,
  formatModel:(modelId,provider)=>describeModelLabel(state,modelId,provider),
 });
 const chat=view.chatProviders;
 const defaultScope=view.hasWorkspaceContext&&(view.source==='workspace'||workspaceTarget)?'workspace':'app';
 const [editScope,setEditScope]=useState(defaultScope);
 const scopedSaved=editScope==='workspace'?view.workspace:view.app;
 const defaultModelFor=provider=>providerDefaultModel(provider)||catalogModelIds(state,provider)[0]||'';
 // A removed connection's model is never carried over to its replacement.
 const initialProvider=(scopedSaved?.available&&scopedSaved.provider)||chat[0]||null;
 const initialModel=scopedSaved?.available?scopedSaved.model:defaultModelFor(initialProvider);
 // Only what the person changed is held; the rest follows the latest saved default.
 const edited=draft&&chat.some(row=>row.id===draft.instance)?draft:null;
 const selectedInstance=edited?edited.instance:initialProvider?.id||'';
 const selectedModel=edited?edited.model:initialModel;

 // Damaged saved defaults are refused with 409. That is this workspace's
 // errored snapshot, so the person is offered the repair.
 async function readDefaults(){
  const payload=buildNewChatDefaultGetPayload({workspacePath});
  if(!payload.ok)throw new Error(payload.error);
  const unreadable='The saved default could not be read.';
  try{
   const receipt=await act('newChat.default.get',payload.args,{propagateError:true});
   if(receipt?.accepted!==true)throw new Error(receipt?.error||unreadable);
   if(!isDefaultsSnapshot(receipt.result))throw new Error(unreadable);
   return receipt.result;
  }catch(err){
   if(err?.status!==409)throw err;
   return {app:null,workspace:null,effective:null,source:null,workspacePath:workspacePath||null,error:err.message||unreadable};
  }
 }

 async function loadDefaults(){
  const version=++readVersion.current;
  setReads(count=>count+1);
  setFetched(previous=>({data:previous.data,error:''}));
  try{
   const data=await readDefaults();
   if(mounted.current&&version===readVersion.current)setFetched({data,error:''});
  }catch(err){
   if(!mounted.current||version!==readVersion.current)return;
   const message=err?.message||'The saved default could not be read.';
   if(foreign)setFetched({data:null,error:message});
   else setError(message);
  }finally{
   if(mounted.current)setReads(count=>count-1);
  }
 }

 useEffect(()=>{
  mounted.current=true;
  return()=>{mounted.current=false;readVersion.current++;};
 },[]);

 // A newer state snapshot replaces what was read for this workspace. For another
 // workspace, only app-wide changes and errors change what it resolves to.
 const stateKey=JSON.stringify(foreign?[stateDefaults?.app??null,stateDefaults?.error??null]:stateDefaults??null);
 useEffect(()=>{
  if(foreign){loadDefaults();return;}
  readVersion.current++;
  setFetched(previous=>previous.data||previous.error?{data:null,error:''}:previous);
 },[foreign,stateKey]);

 useEffect(()=>{
  if(!view.hasWorkspaceContext&&editScope==='workspace')setEditScope('app');
 },[view.hasWorkspaceContext,editScope]);

 useEffect(()=>{
  if(!editing){
   setEditScope(defaultScope);
  }
 },[defaultScope,editing]);

 // Saving disables the focused control, so return focus once it can take it,
 // unless the person has already moved somewhere else.
 useEffect(()=>{
  if(!returnFocus.current||editing||saving||busy)return;
  returnFocus.current=false;
  if(typeof document==='undefined')return;
  const active=document.activeElement;
  if(active&&active!==document.body&&!card.current?.contains?.(active))return;
  (trigger.current||card.current)?.focus?.();
 },[editing,saving,busy]);

 if(!chat.length&&!view.error&&!view.hasSavedDefault&&!unconfirmed&&!notice&&!error)return null;

 const activeProvider=chat.find(row=>row.id===selectedInstance)||null;
 const catalog=activeProvider?modelCatalogFor(state,activeProvider):null;
 const modelChoices=Array.isArray(catalog?.models)?catalog.models:[];
 const disabled=busy||saving||unconfirmed;
 // Nothing is written while a newer read of the saved default is pending.
 const writeBlocked=disabled||reads>0;

 const activeSetPayload=buildNewChatDefaultSetPayload({
  scope:editScope,
  instance:selectedInstance,
  model:selectedModel,
  // Effort belongs to the exact connection and model it was saved with.
  effort:scopedSaved?.available&&scopedSaved.instance===selectedInstance&&scopedSaved.model===selectedModel.trim()?scopedSaved.effort:'',
  workspacePath:view.workspacePath,
  providers,
 });
 const canSave=activeSetPayload.ok&&!writeBlocked;

 async function mutate(payload,{repair=false,message,failure}){
  if(writeBlocked||flight.current)return;
  if(!payload.ok){
   setError(payload.error);
   return;
  }
  flight.current=true;setSaving(true);setError('');setNotice('');
  let accepted=false;
  const submittedVersion=readVersion.current;
  try{
   const receipt=await act('newChat.default.set',payload.args,{propagateError:true});
   if(receipt?.accepted!==true)throw new Error(receipt?.error||failure);
   accepted=true;
   let confirmed=isDefaultsSnapshot(receipt.result)&&(!workspacePath||receipt.result.workspacePath===workspacePath)?receipt.result:null;
   // A repair is only done once a snapshot shows the error is gone.
   if(repair&&!confirmed)confirmed=await readDefaults();
   if(!mounted.current)return;
   if(foreign){
    if(confirmed){readVersion.current++;setFetched({data:confirmed,error:''});}
    else loadDefaults();
   }else if(submittedVersion===readVersion.current){
    // No newer state arrived, so the receipt replaces anything read earlier.
    setFetched({data:confirmed,error:''});
   }
   if(repair&&confirmed.error){
    setError(`The saved default still needs repair: ${confirmed.error}`);
    return;
   }
   returnFocus.current=true;
   setNotice(message);
   setEditing(false);
  }catch(err){
   if(!mounted.current)return;
   setError(accepted?`The repair could not be confirmed. ${err?.message||''}`.trim():err?.message||failure);
  }finally{
   flight.current=false;
   if(mounted.current)setSaving(false);
  }
 }

 const save=()=>mutate(activeSetPayload,{
  message:editScope==='workspace'
   ?'Workspace default for new chats saved. Existing chats keep their choices.'
   :'App-wide default for new chats saved. Existing chats keep their choices.',
  failure:'The new-chat default was not confirmed. Review the saved default before trying again.',
 });

 const clear=(scope,repair=false)=>mutate(buildNewChatDefaultClearPayload({scope,workspacePath:view.workspacePath}),{
  repair,
  message:scope==='workspace'
   ?'Workspace default for new chats cleared. Existing chats keep their choices.'
   :'App-wide default for new chats cleared. Existing chats keep their choices.',
  failure:'The new-chat default could not be cleared. Review the saved default before trying again.',
 });

 const clearButton=scope=><button
  key={scope}
  type="button"
  className="a-soft"
  data-action="newChat.default.set"
  data-clear="true"
  disabled={writeBlocked}
  onClick={()=>clear(scope)}
 >{scope==='workspace'?'Clear workspace default':'Clear app default'}</button>;

 function toggleEditor(){
  setError('');
  setNotice('');
  setDraft(null);
  const next=!editing;
  setEditing(next);
  if(next)loadDefaults();
 }

 const canEdit=chat.length>0||Boolean(view.app||view.workspace);
 const unavailable=Boolean(view.app?.unavailable||view.workspace?.unavailable);
 const describeScope=(saved,empty)=>saved
  ?`${saved.modelLabel} \u00b7 ${saved.providerLabel}${saved.unavailable?' (provider unavailable)':''}`
  :view.error?'Unknown until repaired':empty;

 return <section ref={card} tabIndex={-1} className="a-new-chat-default" data-part="new-chat-default" data-source={unconfirmed?'loading':view.source} aria-label="Default for new chats">
  <div className="a-new-chat-default-head">
   <div className="a-new-chat-default-copy">
    <div className="a-new-chat-default-title-row">
     <h4 className="a-new-chat-default-title">Default for new chats</h4>
     {!unconfirmed&&<span className="a-new-chat-default-badge" data-part="new-chat-default-source">{sourceBadgeLabel(view.source)}</span>}
    </div>
    {unconfirmed?<p className="a-new-chat-default-summary" data-part="new-chat-default-loading" role="status">{unresolved
      ?'This workspace\u2019s folder is unavailable, so its new-chat default cannot be shown or changed.'
      :fetched.error?'This workspace\u2019s saved default is unknown.':'Loading this workspace\u2019s saved default\u2026'}</p>
    :<>
     <p className="a-new-chat-default-summary">{view.error
      ?<span data-part="new-chat-default-blocked">New chats cannot start until the saved default is repaired.</span>
      :<>
       <strong data-part="new-chat-default-model">{view.effective?.modelLabel||view.effective?.model||'No default model chosen yet'}</strong>
       <span className="a-new-chat-default-sep" aria-hidden="true"> &middot; </span>
       <span data-part="new-chat-default-connection">{view.effective?.providerLabel||'No chat connection available'}</span>
      </>}
     </p>
     {unavailable&&<p className="a-new-chat-default-warning" data-part="new-chat-default-unavailable">Provider unavailable &mdash; update or clear</p>}
     <p className="a-caption a-new-chat-default-caption">Applies only when starting a new chat. Existing chats keep their choices.</p>
     <div className="a-new-chat-default-scopes" data-part="new-chat-default-scopes">
      <span data-part="new-chat-default-app-summary">App-wide: {describeScope(view.app,'None (connection priority)')}</span>
      {view.hasWorkspaceContext&&<span data-part="new-chat-default-workspace-summary">{workspaceName}: {describeScope(view.workspace,'Inherits app-wide')}</span>}
     </div>
    </>}
   </div>
   <div className="a-new-chat-default-actions">
    {canEdit&&<button
     ref={trigger}
     type="button"
     className="a-soft"
     disabled={disabled}
     aria-expanded={editing}
     aria-controls={editing?`${idPrefix}-editor`:undefined}
     onClick={toggleEditor}
    >{editing?'Close':'Change'}</button>}
   </div>
  </div>

  {foreign&&fetched.error&&<div role="alert" className="a-new-chat-default-diagnostic" data-part="new-chat-default-load-error">
   <div className="a-new-chat-default-diagnostic-copy">
    <strong>Could not load this workspace&rsquo;s saved default</strong>
    <p>{fetched.error}</p>
   </div>
   <div className="a-new-chat-default-diagnostic-actions">
    <button type="button" className="a-soft" disabled={busy} onClick={loadDefaults}>Retry</button>
   </div>
  </div>}

  {view.error&&<div role="alert" className="a-new-chat-default-diagnostic" data-part="new-chat-default-error">
   <div className="a-new-chat-default-diagnostic-copy">
    <strong>Saved new-chat default needs repair</strong>
    <p>{view.error}</p>
   </div>
   {/* The host does not say which file is damaged, so the person chooses. */}
   <div className="a-new-chat-default-diagnostic-actions">
    {(view.hasWorkspaceContext?['app','workspace']:['app']).map(scope=><button
     key={scope}
     type="button"
     className="a-soft"
     data-action="newChat.default.set"
     data-repair={scope}
     disabled={writeBlocked}
     onClick={()=>clear(scope,true)}
    >{scope==='workspace'?'Clear workspace default':'Clear app-wide default'}</button>)}
   </div>
  </div>}

  {error&&<p role="alert" className="a-new-chat-default-error" data-part="new-chat-default-action-error">{error}</p>}
  {notice&&<p role="status" className="a-new-chat-default-notice" data-part="new-chat-default-notice">{notice}</p>}

  {editing&&canEdit&&<div id={`${idPrefix}-editor`} className="a-new-chat-default-editor" data-part="new-chat-default-editor">
   {chat.length>0?<>
    <div className="a-new-chat-default-field">
     {view.hasWorkspaceContext?<>
      <label htmlFor={`${idPrefix}-scope`}>Scope</label>
      <select
       id={`${idPrefix}-scope`}
       disabled={disabled}
       value={editScope}
       onChange={event=>{setError('');setDraft(null);setEditScope(event.target.value);}}
      >
       <option value="app">App-wide (all workspaces without a workspace default)</option>
       <option value="workspace">{workspaceName} ({view.workspacePath})</option>
      </select>
     </>:<>
      <span className="a-new-chat-default-label">Scope</span>
      <p className="a-caption" data-part="new-chat-default-scope-note">App-wide (open a workspace to set a workspace-specific new-chat default)</p>
     </>}
    </div>

    {scopedSaved?.unavailable&&<p className="a-new-chat-default-warning" data-part="new-chat-default-editor-unavailable">Provider unavailable &mdash; update or clear. The saved connection &ldquo;{scopedSaved.instance}&rdquo; cannot be used.</p>}

    <div className="a-new-chat-default-field">
     <label htmlFor={`${idPrefix}-provider`}>New-chat connection</label>
     <select
      id={`${idPrefix}-provider`}
      disabled={disabled}
      value={selectedInstance}
      onChange={event=>{
       const nextId=event.target.value;
       setError('');
       setDraft({instance:nextId,model:defaultModelFor(chat.find(row=>row.id===nextId)||null)});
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
      onChange={value=>{setError('');setDraft({instance:selectedInstance,model:typeof value==='string'?value.trim():''});}}
     />:<input
      id={`${idPrefix}-model`}
      type="text"
      value={selectedModel}
      placeholder={providerDefaultModel(activeProvider)||'Enter a model ID'}
      disabled={disabled}
      onChange={event=>{setError('');setDraft({instance:selectedInstance,model:event.target.value});}}
     />}
    </div>
   </>:<p className="a-caption" data-part="new-chat-default-no-providers">Add or enable a chat connection to choose a new default.</p>}

   <div className="a-new-chat-default-editor-actions">
    {chat.length>0?<>
     <button
      type="button"
      className="a-primary"
      data-action="newChat.default.set"
      disabled={!canSave}
      onClick={save}
     >{saving?'Saving\u2026':editScope==='workspace'?'Save workspace default':'Save app default'}</button>
     {scopedSaved&&clearButton(editScope)}
    </>:['app','workspace'].filter(scope=>view[scope]).map(clearButton)}
    <button
     type="button"
     className="a-link"
     disabled={saving}
     onClick={()=>{setError('');returnFocus.current=true;setEditing(false);}}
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
