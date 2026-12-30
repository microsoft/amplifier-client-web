import React,{useEffect,useId,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {ChevronDown,X} from 'lucide-react';
import {suggestionScope} from './transcript-suggestion.js';
import {ProviderSelect} from './model-selection-fields.jsx';
import {ModelSelect} from './model-select';
import {useComposerPopover} from './composer-popover';
import {useOutsideDismiss} from './use-outside-dismiss';
import {providerOptions} from './provider-options';
import {modelCatalogFor,requestEfforts,formatModelChoice} from './model-catalog.js';
import {providerFields} from './setup-data.js';

const MAX_PROMPT_BYTES=4000;
const DEFAULTS={
 autoName:true,
 continuousRenaming:false,
 suggestedMessages:true,
 mode:'auto',
 provider:null,
 model:null,
 effort:null,
 suggestionPrompt:null,
 defaultSuggestionPrompt:'',
 resolved:null,
 revision:null,
};

const stores=new Map(),empty={},loading={loadState:'loading'};
function store(scope){
 const key=scope||'__default__';
 if(!stores.has(key))stores.set(key,{snapshot:empty,listeners:new Set(),pending:null,generation:0,configurationRevision:null});
 return stores.get(key);
}
export function publishChatHelpers(scope,result,configurationRevision=0){
 if(!result?.chatHelpers&&!result?.providers)return;
 const saved=store(scope);
 saved.configurationRevision=configurationRevision;
 saved.snapshot={...saved.snapshot,...result,loadState:'ready'};
 saved.listeners.forEach(fn=>fn());
}
export function clearChatHelpers(){
 for(const saved of stores.values()){
  saved.generation++;
  saved.snapshot=empty;
  saved.pending=null;
  saved.configurationRevision=null;
  saved.listeners.forEach(fn=>fn());
 }
}
function readChatHelpers(scope,act,revision,force=false){
 if(!act)return Promise.resolve();
 const saved=store(scope);
 if(!force&&saved.pending&&saved.pendingRevision===revision)return saved.pending;
 if(!force&&saved.snapshot!==empty&&saved.configurationRevision===revision&&saved.snapshot.loadState==='ready')return Promise.resolve();
 if(saved.pending)saved.generation++;
 const generation=saved.generation;
 saved.pendingRevision=revision;
 saved.configurationRevision=revision;
 if(saved.snapshot===empty)saved.snapshot=loading;
 const unavailable=()=>{
  if(generation!==saved.generation)return;
  saved.snapshot={...saved.snapshot,loadState:'unavailable'};
  saved.listeners.forEach(fn=>fn());
 };
 saved.pending=Promise.resolve().then(()=>act('providers.chatHelpers',{},{feedback:false})).then(receipt=>{
  if(generation!==saved.generation)return;
  if(receipt?.accepted===true&&receipt.result)publishChatHelpers(scope,receipt.result,revision);
  else unavailable();
 }).catch(unavailable).finally(()=>{if(generation===saved.generation)saved.pending=null;});
 saved.listeners.forEach(fn=>fn());
 return saved.pending;
}

function effortChoicesFor(entry,provider,model){
 if(!model)return [];
 const exact=requestEfforts(entry?.metadata,provider,model,entry?.models);
 if(Array.isArray(exact))return exact;
 return (providerFields(entry?.metadata||provider,{model,default_model:model}).find(field=>field.id==='reasoning_effort')?.choices||[])
  .map(row=>typeof row==='object'?row.value:row);
}

export function ChatHelpersSettings({state,act}){
 const scope=suggestionScope(state),revision=state?.configurationRevision??0;
 const saved=store(scope);
 const fetched=useSyncExternalStore(fn=>{saved.listeners.add(fn);return()=>saved.listeners.delete(fn);},()=>saved.snapshot);
 useEffect(()=>{void readChatHelpers(scope,act,revision);},[scope,act,revision]);

 const config={...DEFAULTS,...(fetched.chatHelpers||{}),...(state?.settings?.chatHelpers||{})};
 const providers=useMemo(()=>(fetched.providers||state?.setup?.providers||[]).filter(row=>row.enabled!==false),[fetched.providers,state?.setup?.providers]);
 const options=useMemo(()=>providerOptions(providers),[providers]);

 const [open,setOpen]=useState(false);
 const [draftProvider,setDraftProvider]=useState('');
 const [draftModel,setDraftModel]=useState('');
 const [promptDraft,setPromptDraft]=useState(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');

 const alive=useRef(true);
 const popoverRef=useRef(null);
 const requestedCatalogs=useRef(new Set());
 const id=useId();
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{setError('');setNotice('');setPromptDraft(null);setOpen(false);requestedCatalogs.current.clear();},[scope]);

 const {style:popoverStyle,panelRef,renderPopover}=useComposerPopover(open,popoverRef,{preferBelow:true});
 const closePopover=reason=>{
  setOpen(false);
  if(reason!=='outside')popoverRef.current?.querySelector('button')?.focus();
 };
 useOutsideDismiss(open,popoverRef,closePopover,panelRef);

 const selectedProvider=providers.find(row=>row.id===draftProvider)||null;
 const selectedEntry=modelCatalogFor(state||{},selectedProvider);
 const selectedCatalogKey=selectedProvider?.sharedCatalogKey||'';

 useEffect(()=>{
  if(!open||!selectedProvider||!act)return;
  if(selectedEntry&&(selectedEntry.models?.length||selectedEntry.phase==='ready'||selectedEntry.phase==='working'||selectedEntry.phase==='queued'))return;
  const key=JSON.stringify([scope,selectedProvider.id,selectedCatalogKey]);
  if(requestedCatalogs.current.has(key))return;
  requestedCatalogs.current.add(key);
  void Promise.resolve().then(()=>act('providers.models',{id:selectedProvider.id,scope:'global',configurationTarget:{kind:'global'}},{feedback:false})).catch(()=>{});
 },[open,scope,selectedProvider,selectedCatalogKey,selectedEntry,act]);

 async function save(patch,{closeOnSuccess=false,successNotice=''}={}){
  if(!act||busy)return false;
  setBusy(true);setError('');setNotice('');
  try{
   const args={
    ...patch,
    ...(config.revision?{expectedRevision:config.revision}:{}),
    scope:'global',
    configurationTarget:{kind:'global'},
   };
   const receipt=await act('providers.configureChatHelpers',args);
   if(!alive.current)return false;
   if(receipt?.accepted!==true||!receipt.result?.chatHelpers){
    throw Object.assign(Error(receipt?.error||'Could not save Chat helpers settings.'),{code:receipt?.code});
   }
   publishChatHelpers(scope,receipt.result,receipt.result.configurationRevision??revision);
   if(closeOnSuccess)setOpen(false);
   if(successNotice)setNotice(successNotice);
   return true;
  }catch(err){
   if(alive.current){
    setError(err.code==='chat_helpers_changed'?'Chat helper settings changed elsewhere. Review the current settings before saving again.':err.message||'Could not save Chat helpers settings.');
    if(err.code==='chat_helpers_changed')void readChatHelpers(scope,act,revision,true);
   }
   return false;
  }finally{
   if(alive.current)setBusy(false);
  }
 }

 function togglePopover(){
  if(open){setOpen(false);return;}
  const initialProvider=config.mode==='custom'?(config.provider||''):(config.resolved?.provider||providers[0]?.id||'');
  const initialModel=config.mode==='custom'?(config.model||''):'';
  setDraftProvider(initialProvider);
  setDraftModel(initialModel);
  setOpen(true);
 }

 const resolved=config.resolved;
 const resolvedProviderLabel=resolved?.providerDisplayName||options.find(row=>row.id===resolved?.provider)?.label||resolved?.provider||'';
 const resolvedSummary=resolved?.provider&&resolved?.model?`${resolvedProviderLabel} \u00b7 ${resolved.model}`:'';
 const customProvider=providers.find(row=>row.id===config.provider)||null;
 const customEntry=modelCatalogFor(state||{},customProvider);
 const customProviderLabel=options.find(row=>row.id===config.provider)?.label||config.provider||'';
 const triggerLabel=config.mode==='custom'&&config.provider&&config.model
  ?`${customProviderLabel} \u00b7 ${formatModelChoice(config.model,customEntry,customProvider)}`
  :resolvedSummary?`Auto \u00b7 ${resolvedSummary}`:'Auto';

 const activeProviderId=config.mode==='custom'?config.provider:resolved?.provider;
 const activeModel=config.mode==='custom'?config.model:resolved?.model;
 const activeProvider=providers.find(row=>row.id===activeProviderId)||null;
 const activeEntry=modelCatalogFor(state||{},activeProvider);
 const effortChoices=effortChoicesFor(activeEntry,activeProvider,activeModel);

 const promptValue=promptDraft!==null?promptDraft:(config.suggestionPrompt??'');
 const promptBytes=new TextEncoder().encode(promptValue).length;
 const promptDirty=promptDraft!==null&&promptDraft!==(config.suggestionPrompt??'');
 const hasCustomPrompt=typeof config.suggestionPrompt==='string'&&config.suggestionPrompt.trim().length>0;

 const autoName=config.autoName!==false;
 const continuousRenaming=config.continuousRenaming===true;
 const suggestedMessages=config.suggestedMessages!==false;

 return <section className="a-chat-helpers" data-part="chat-helpers-settings" aria-labelledby={id+'-heading'}>
  <h4 id={id+'-heading'}>Chat helpers</h4>

  <div className="a-settings-row">
   <div>
    <label htmlFor={id+'-auto-name'}>Automatic chat names</label>
   </div>
   <label className="a-suggestion-switch">
    <span className="a-sr-only">Automatic chat names</span>
    <input id={id+'-auto-name'} type="checkbox" checked={autoName} disabled={busy} onChange={event=>void save({autoName:event.target.checked})}/>
   </label>
  </div>

  {autoName&&<div className="a-settings-row a-chat-helpers-subrow">
   <div>
    <label htmlFor={id+'-continuous'}>Allow continuous renaming</label>
    <p className="a-caption">Keep checking for major topic shifts after a chat&rsquo;s title settles.</p>
   </div>
   <label className="a-suggestion-switch">
    <span className="a-sr-only">Allow continuous renaming</span>
    <input id={id+'-continuous'} type="checkbox" checked={continuousRenaming} disabled={busy} onChange={event=>void save({continuousRenaming:event.target.checked})}/>
   </label>
  </div>}

  <div className="a-settings-row">
   <div>
    <label htmlFor={id+'-suggestions'}>Suggested next messages</label>
    <p className="a-caption">Suggest follow-ups automatically after replies. You can still click the lightbulb anytime for suggestions or draft help; clicking it with text sends your draft to the helper model.</p>
   </div>
   <label className="a-suggestion-switch">
    <span className="a-sr-only">Suggested next messages</span>
    <input id={id+'-suggestions'} type="checkbox" checked={suggestedMessages} disabled={busy} onChange={event=>void save({suggestedMessages:event.target.checked})}/>
   </label>
  </div>

  <div className="a-settings-row a-chat-helpers-model-row">
   <div>
    <strong id={id+'-model-label'}>Helper model</strong>
   </div>
   <div className="a-model-control" ref={popoverRef}>
    <button
     type="button"
     className="a-helper-model-trigger"
     aria-label={`Helper model: ${triggerLabel}`}
     aria-haspopup="dialog"
     aria-expanded={open}
     disabled={busy}
     onClick={togglePopover}
    >
     <span>{triggerLabel}</span>
     <ChevronDown size={16} aria-hidden="true"/>
    </button>
    {open&&renderPopover(<section
     ref={panelRef}
     className="a-model-popover a-compact-popover a-helper-model-popover"
     style={popoverStyle}
     role="dialog"
     aria-label="Helper model"
    >
     <div className="a-settings-row a-composer-options-heading">
      <strong>Helper model</strong>
      <button type="button" className="a-icon" aria-label="Close helper model selector" onClick={()=>closePopover('button')}><X/></button>
     </div>

     <button
      type="button"
      className="a-helper-auto-option"
      data-selected={config.mode==='auto'}
      aria-pressed={config.mode==='auto'}
      disabled={busy}
      onClick={()=>void save({mode:'auto',effort:null},{closeOnSuccess:true})}
     >
      <span>
       <strong>Auto</strong>
       {config.mode==='auto'&&resolvedSummary&&<small>{resolvedSummary}</small>}
      </span>
     </button>

     <hr className="a-helper-divider"/>

     <div>
      <label htmlFor={id+'-provider'}>Connection</label>
      <ProviderSelect
       controlId={id+'-provider'}
       aria-label="Connection"
       providers={providers}
       options={options}
       value={draftProvider}
       disabled={busy||!providers.length}
       placeholder={providers.length?'Choose a connection':'No connections configured'}
       onChange={provider=>{setDraftProvider(provider);setDraftModel('');}}
      />
     </div>

     <div>
      <label htmlFor={id+'-model'}>Model</label>
      <ModelSelect
       key={draftProvider}
       id={id+'-model'}
       label="Helper model"
       presentation="compact"
       includeFamilyTracks
       provider={selectedProvider}
       value={draftModel}
       entry={selectedEntry}
       catalogKey={selectedProvider?.sharedCatalogKey}
       pending={!!selectedProvider&&(!selectedEntry||selectedEntry.phase==='working'||selectedEntry.phase==='queued')}
       state={state||{view:{}}}
       act={act}
       disabled={busy||!selectedProvider}
       onChange={model=>setDraftModel(model)}
       onCommit={model=>{
        setDraftModel(model);
        if(draftProvider&&model)void save({mode:'custom',provider:draftProvider,model,effort:null},{closeOnSuccess:true});
       }}
      />
     </div>
    </section>)}
   </div>
  </div>

  <details className="a-suggestion-disclosure a-chat-helpers-advanced">
   <summary>Advanced</summary>

   {(effortChoices.length>0||config.effort)&&<div className="a-suggestion-field">
    <label htmlFor={id+'-effort'}>Reasoning effort</label>
    <select
     id={id+'-effort'}
     aria-label="Helper reasoning effort"
     value={config.effort||''}
     disabled={busy}
     onChange={event=>void save({effort:event.target.value||null})}
    >
     <option value="">Automatic (lowest effort)</option>
     {config.effort&&!effortChoices.includes(config.effort)&&<option value={config.effort}>Saved: {config.effort}</option>}
     {effortChoices.map(choice=><option key={choice} value={choice}>{choice}</option>)}
    </select>
   </div>}

   <div className="a-chat-helpers-prompt">
    <label htmlFor={id+'-prompt'}>Custom suggestion instruction</label>
    <textarea
     id={id+'-prompt'}
     aria-label="Custom suggestion instruction"
     data-private="true"
     rows="5"
     placeholder={config.defaultSuggestionPrompt||''}
     value={promptValue}
     disabled={busy}
     onChange={event=>{setPromptDraft(event.target.value);setNotice('');}}
    />
    <div className="a-control-actions">
     <button
      type="button"
      className="a-primary"
      disabled={busy||!promptDirty||promptBytes>MAX_PROMPT_BYTES}
      onClick={async()=>{
       const trimmed=promptValue.trim();
       const ok=await save({suggestionPrompt:trimmed||null},{successNotice:'Instruction saved.'});
       if(ok)setPromptDraft(null);
      }}
     >Save instruction</button>
     <button
      type="button"
      className="a-link"
      disabled={busy||(!hasCustomPrompt&&!promptDirty)}
      onClick={async()=>{
       if(hasCustomPrompt){
        const ok=await save({suggestionPrompt:null},{successNotice:'Reset to default instruction.'});
        if(ok)setPromptDraft(null);
       }else{
        setPromptDraft(null);
       }
      }}
     >Reset to default</button>
    </div>
    {promptBytes>MAX_PROMPT_BYTES&&<p role="alert">Instruction must be at most {MAX_PROMPT_BYTES} bytes.</p>}
   </div>
  </details>

  {error&&<p role="alert">{error}</p>}
  {notice&&<p role="status">{notice}</p>}
 </section>;
}
