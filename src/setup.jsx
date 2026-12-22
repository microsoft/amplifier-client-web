import {ConfigurationScopeSelect,useConfigurationScope,useConfigurationId,providerDraftNavigation} from './configuration-scope';
import {ProviderMessageTest} from './provider-message-test';
import {ProviderKeyPreview} from './provider-key-preview';
import {DeviceSignIn} from './device-sign-in';
import {ChatGPTSignInChoice,ChatGPTAccount,chatGPTMode} from './chatgpt-sign-in';
import {knownProviders,keyFieldAutoComplete} from './ai-connections-data';
import {ConnectionPreference} from './ai-connection-detail';
import {nextMessageBlocked,useNextMessageConfiguration} from './chat-controls';
import {conversationHistoryPending} from './history-window.js';
import {providerOptions} from './provider-options';
import {SettingsActions} from './settings-layout';
import {useSettingsDraft} from './settings-drafts';
import {Collection,CollectionRow,OrderEditor} from './settings-collections';
export {RoutingSettings} from './routing-settings';
import {ActivityRegion} from './activity-region';
import {modelCatalogFor,formatModelChoice} from './model-catalog.js';
import {ModelSelect} from './model-select';
import {NextMessageImpact,selectionImpact} from './next-message-impact';
import {useListFilter} from './list-filter.jsx';
import {ResultNotice,PathField} from './settings-ui';
import React,{useState,useEffect,useRef} from 'react';
import {Plus,RefreshCw,Check,Trash2,LogIn} from 'lucide-react';
import {providerConfig,modelOptions,providerFields,safeLoginUrl,connectionTestability} from './setup-data';
const pretty=value=>JSON.stringify(value,null,2);
const draftNavigation=providerDraftNavigation;
function useDraft(state,key,defaults,act){
 const shared=state.view?.[key];const[draft,setDraft]=useState({...defaults,...shared});
 const branchRevision=state.providerEditorRevision;
 const latest=useRef(draft),previous=useRef(shared),pending=useRef(null),sequence=useRef(0);
 const observed=useRef({shared,revision:branchRevision}),ownAckRevision=useRef(-1),localBaseRevision=useRef(-1);
 const [settled,refresh]=useState(0);
 const host=state.client?.hostInstanceId,owner=useRef(host),floor=useRef(-1);
 useEffect(()=>{
  if(!shared)return;
  if(owner.current!==host){owner.current=host;floor.current=-1;ownAckRevision.current=-1;localBaseRevision.current=-1;observed.current={shared,revision:branchRevision};pending.current=null;sequence.current++}
  // The normal action receipt supplies the same host/revision as the state
  // stream. Order echoes by that boundary, never by remembered content values.
  if(Number.isSafeInteger(state.revision)){
   if(state.revision<floor.current)return;
   floor.current=state.revision;
  }
  if(shared!==observed.current.shared)observed.current={shared,revision:branchRevision};
  if(shared===previous.current)return;
  previous.current=shared;
  // An older local publication can reach the stream while a newer edit waits.
  // Its exact ACK identifies that revision, not a new instruction to discard
  // the newer draft if publication is refused (including a delayed own echo).
  const contentFloor=Math.max(ownAckRevision.current,localBaseRevision.current);
  const olderOwn=!pending.current&&Number.isSafeInteger(observed.current.revision?.to)&&observed.current.revision.to<=contentFloor;
  const current=latest.current,selection=shared.selectionKey??shared.id??current.selectionKey;
  const switched=selection!==(current.selectionKey??current.id);
  // Do not mix a different connection's fields with a still-publishing edit.
  // Reconsider that complete selection at settlement; same-selection agent
  // edits to untouched fields are merged now and included in the next publish.
  const preserveUnknown=(current.dirty||current.order)&&(!Number.isSafeInteger(branchRevision?.from)||branchRevision.from<=contentFloor&&branchRevision.to>contentFloor);
  const incoming=switched&&pending.current||preserveUnknown||olderOwn?Object.fromEntries(Object.entries(shared).filter(([field])=>draftNavigation.has(field))):shared;
  const next={...current,...incoming};
  if(incoming.id!==undefined&&incoming.selectionKey===undefined&&incoming.id!==current.id)next.selectionKey=incoming.id;
  // The waiting local patch owns every field it changed, navigation included:
  // the echo of an earlier own write must not move the editor back before the
  // newer value is published. Navigation it did not touch still follows the
  // shared view, and all of it does again once the patch settles.
  for(const [field,value] of Object.entries(pending.current?.patch||{}))next[field]=value;
  latest.current=next;setDraft(next);
 },[shared,state.revision,branchRevision,host,settled]);
 const edit=patch=>{
  const current=latest.current,next={...current,...patch};
  const token=++sequence.current;
  if(Number.isSafeInteger(observed.current.revision?.to))localBaseRevision.current=Math.max(localBaseRevision.current,observed.current.revision.to);
  pending.current={token,patch:{...pending.current?.patch,...patch},baseRevision:pending.current?.baseRevision??observed.current.revision?.to,uncertain:pending.current?.uncertain??false};
  latest.current=next;setDraft(next);
  const settle=result=>{
   if(owner.current!==host)return;
   const revision=result?.stateRevision??result?.state?.revision;
   const confirmed=result?.accepted===true&&Number.isSafeInteger(revision)&&result.hostInstanceId===host;
   const refused=result?.accepted===false&&[result.hostInstanceId,result.state?.client?.hostInstanceId,result.receipt?.hostInstanceId].every(value=>value==null||value===host);
   if(!confirmed&&!refused&&pending.current)pending.current.uncertain=true;
   if(confirmed){floor.current=Math.max(floor.current,revision);ownAckRevision.current=Math.max(ownAckRevision.current,revision)}
   if(pending.current?.token===token&&(confirmed||refused&&!pending.current.uncertain)){
    const reconcile=confirmed||Number.isSafeInteger(observed.current.revision?.from)&&observed.current.revision.from>Math.max(pending.current.baseRevision??-1,ownAckRevision.current);
    pending.current=null;
    // Refusal releases publication ownership, not the user's unsaved input.
    // Reconsider only a newer producer view, not an earlier own publication.
    if(reconcile){previous.current=null;refresh(value=>value+1)}
   }
  };
  // Only one cumulative patch is retained while publication is outstanding.
  // An exact receipt drops it; an unknown outcome retains that single patch
  // until a later edit settles or the owner changes. No edit history or timers.
  // This editor already paints its draft. Reuse the caller's token override to
  // avoid a second optimistic shared-view owner and its refusal rollback.
  try{Promise.resolve(act('view.update',{patch:{[key]:next}},{pendingViewToken:false})).then(settle,error=>settle(error?.accepted===false?error:null))}
  catch(error){settle(error?.accepted===false?error:null)}
 };
 return[draft,edit,latest];
}
export function ProviderSettings({state,session,act,navigate=()=>{}}){
 const[draft,editDraft,latestDraft]=useDraft(state,'providerEditor',{id:'',selectionKey:state.view?.providerEditor?.id||'',module:'',source:'',config:'{}',scope:'global',model:'',effort:'',advanced:false,credentialMode:state.view?.providerEditor?.id?'private':'environment',envVar:''},act);
 const configId=useConfigurationId();
 const nextMessage=useNextMessageConfiguration(session,act);
 const[selectionNotice,setSelectionNotice]=useState(null);
 useEffect(()=>setSelectionNotice(null),[session?.id]);
 const scope=useConfigurationScope(draft.scope);
 const editorEpoch=useRef(0);
 const edit=patch=>{editorEpoch.current++;editDraft({dirty:true,...patch})};
 const privateDrafts=useRef({});
 const[apiKey,storeApiKey]=useState(''),[configText,storeConfigText]=useState(draft.config);
 const configTextRef=useRef(configText),apiKeyRef=useRef(apiKey),activeSelection=useRef(draft.selectionKey);
 const setApiKey=value=>{apiKeyRef.current=value;storeApiKey(value)};
 const setConfigText=text=>{configTextRef.current=text;storeConfigText(text)};
 useEffect(()=>{
  const key=draft.selectionKey,switched=key!==activeSelection.current;
  if(switched){
   let unfinished=false;try{providerConfig(configTextRef.current)}catch{unfinished=true}
   privateDrafts.current[activeSelection.current]={apiKey:apiKeyRef.current,...(unfinished?{configText:configTextRef.current}:{})};
   setApiKey(privateDrafts.current[key]?.apiKey||'');
   const cached=privateDrafts.current[key];
   let cachedUnfinished=false;try{providerConfig(cached?.configText??draft.config)}catch{cachedUnfinished=true}
   setConfigText(cachedUnfinished?cached?.configText??draft.config:draft.config);
  }
  else{
   // Invalid JSON is private, unfinished input, not a shared editor snapshot.
   try{providerConfig(configTextRef.current);setConfigText(draft.config)}catch{}
  }
  activeSelection.current=key;
 },[draft.config,draft.selectionKey]);
 const setup=state.setup||{},providers=(setup.providers||[]).filter(provider=>provider.enabled!==false),savedId=draft.selectionKey||draft.id,selected=providers.find(provider=>provider.id===savedId),activeId=selected?.id||savedId;
 const loadStarted=useRef(Date.now()/1000),initialized=useRef(false),[localOps,setLocalOps]=useState({});
 const pendingSave=useRef(null),pendingRemove=useRef(null);
 const [lastSave,setLastSave]=useState(null);
 const operation=(action,key=activeId)=>{const name=action+':'+key,remote=setup.operations?.[name],local=localOps[name];return local&&(!remote||remote.commandId!==local.commandId)?local:remote};
 const busy=op=>['queued','working','pending'].includes(op?.phase);
 const run=async(action,args={})=>{
  const key=action+':'+(['providers.credentials','providers.schema'].includes(action)?args.module:args.id||'');
  const marker={phase:'pending',commandId:'local-'+Date.now(),envVar:args.envVar||''};
  setLocalOps(current=>({...current,[key]:marker}));
  try{const result=await act(action,{...(session&&!['providers.loginCancel','providers.loginStatus'].includes(action)?{sessionId:session.id}:{}),...args});
   if(result?.accepted===false)throw Error(result.error||'The request was refused. Your entries are kept.');
   setLocalOps(current=>({...current,[key]:result?null:{phase:'error',error:'The request could not be sent. Please retry.'}}));
   return result;
  }catch(error){setLocalOps(current=>({...current,[key]:{phase:'error',error:error.message}}));}
 };
 useEffect(()=>{initialized.current=false;loadStarted.current=setup.providersLoadedAt||Date.now()/1000;run('providers.list')},[session?.workspace]);
 const checked=setup.credentialCheck?.module===draft.module&&(draft.envVar?setup.credentialCheck.envVar===draft.envVar:!setup.credentialCheck.requestedEnvVar)?setup.credentialCheck:null;
 const credential=checked||((selected?.module===draft.module)?selected.credential:null),envVar=draft.envVar||credential?.envVar||'';
 const saveKey=pendingSave.current?pendingSave.current.opKey:(lastSave&&lastSave.ownerKey===(draft.selectionKey||'')?lastSave.opKey:activeId);
 const rawCredentialOp=operation('providers.credentials',draft.module),credentialOp=rawCredentialOp&&rawCredentialOp.envVar===(draft.envVar||'')?rawCredentialOp:null,modelOp=operation('providers.models',activeId),schemaOp=operation('providers.schema',draft.module),testOp=operation('providers.test',activeId),listOp=operation('providers.list','');
 const removeOp=operation('providers.remove',pendingRemove.current?pendingRemove.current.targetId:activeId);
 const saveOp=operation('providers.save',saveKey);
 const keyMode=draft.credentialMode||'environment',usesKey=draft.module!=='provider-openai-chatgpt';
 useEffect(()=>{if(!draft.module||keyMode!=='environment'||!usesKey)return;const timer=setTimeout(()=>run('providers.credentials',{module:draft.module,...(draft.envVar?{envVar:draft.envVar}:{})}),250);return()=>clearTimeout(timer)},[draft.module,draft.envVar,keyMode]);
 const pending=busy(saveOp)||busy(removeOp)||['providers.login','providers.move'].some(action=>busy(operation(action,activeId)))||busy(operation('providers.reorder',''));
 const catalog=state.modelCatalogs?.[selected?.sharedCatalogKey];
 const metadata=catalog?.metadata||setup.metadata?.[draft.module]||(setup.providerMetadata?.module===draft.module?setup.providerMetadata:null);
 useEffect(()=>{if(!/^provider-[A-Za-z0-9_.-]+$/.test(draft.module)||metadata)return;const timer=setTimeout(()=>run('providers.schema',{module:draft.module,...(activeId?{id:activeId}:{})}),250);return()=>clearTimeout(timer)},[draft.module,session?.workspace]);
 const connectionCheck=connectionTestability(catalog);
 const models=modelOptions(catalog?.models||[]);const login=setup.login?.providerId===activeId?setup.login:null,loginPhase=login?.status||login?.phase,loginUrl=safeLoginUrl(login?.url);let config,error='';try{config=providerConfig(configText)}catch(caught){error=caught.message}
 const [shownProviders,providerFilter]=useListFilter(state,act,'providers',providers,row=>[row.id,row.module,row.config?.default_model,row.config?.model],'Filter providers');
 const authMode=chatGPTMode(draft.authMode||selected?.config?.auth_mode);
 const selectionBlocked=nextMessage.pending||nextMessageBlocked(session)||state.navigationPending||session?.workspaceAvailable===false||session?.historyReadOnlyReason||conversationHistoryPending(session);
 const choose=provider=>{
  editorEpoch.current++;
  setLastSave(null);
  const current=latestDraft.current,oldKey=current.selectionKey??current.id??'';
  privateDrafts.current[oldKey]={apiKey:apiKeyRef.current,configText:configTextRef.current};
  const {connections,...snapshot}=current;
  const drafts={...connections,[oldKey]:snapshot};
  const key=provider?.id||'';
  const saved=drafts[key]?.dirty?drafts[key]:null;
  const next=saved|| (provider?{modelEntry:'catalog',dirty:false,authMode:chatGPTMode(provider.config?.auth_mode),credentialMode:provider.credential?.hasStoredKey||(!provider.credential&&provider.credentialsConfigured)?'private':'environment',envVar:provider.credential?.envVar||'',id:provider.id,module:provider.module,source:provider.source||'',config:pretty(provider.config||{}),model:provider.config?.default_model||provider.config?.model||'',effort:provider.config?.reasoning_effort||''}:{modelEntry:'catalog',dirty:false,id:'',module:'',source:'',config:'{}',model:'',effort:'',credentialMode:'environment',envVar:''});
  setApiKey(privateDrafts.current[key]?.apiKey||'');setConfigText(privateDrafts.current[key]?.configText??next.config);
  activeSelection.current=key;
  editDraft({...next,connections:drafts,selectionKey:key,detailOpen:true,order:null});
 };

 const hasPrivateDraft=!!apiKey||configText!==draft.config||Object.values(privateDrafts.current).some(item=>item.apiKey);
 useEffect(()=>{
  if(initialized.current||!providers.length||!setup.providersLoadedAt||setup.providersLoadedAt<loadStarted.current||setup.providersWorkspace!==session?.workspace&&session?.workspace)return;
  initialized.current=true;
  // Hydrate a persisted selection once, while preserving a deliberately unsaved draft.
  const provider=providers.find(row=>row.id===draft.id)||(!draft.id&&!draft.module?providers[0]:null);
  // Invalid JSON and keys exist only in this mounted editor. A delayed list
  // response is not permission to replace them, even when shared dirty is false.
  if(provider&&!draft.dirty&&!hasPrivateDraft){editDraft({id:provider.id,selectionKey:provider.id,module:provider.module,source:provider.source||'',config:pretty(provider.config||{}),model:provider.config?.default_model||provider.config?.model||'',effort:provider.config?.reasoning_effort||'',authMode:chatGPTMode(provider.config?.auth_mode),credentialMode:provider.credential?.hasStoredKey||(!provider.credential&&provider.credentialsConfigured)?'private':'environment',envVar:provider.credential?.envVar||'',dirty:false});}
 },[setup.providersLoadedAt]);
 const adoptedLogin=useRef('');
 useEffect(()=>{
  if(login?.status!=='completed'||login.loginId===adoptedLogin.current||!selected)return;
  adoptedLogin.current=login.loginId;
  try{
   const next={...providerConfig(configText)};
   for(const key of ['auth_mode','token_file_path','host_file_path','login_on_mount'])if(key in (selected.config||{}))next[key]=selected.config[key];
   const text=pretty(next);setConfigText(text);editDraft({config:text,authMode:chatGPTMode(selected.config?.auth_mode)});
  }catch{/* Preserve an unfinished JSON edit; saved credentials remain authoritative. */}
 },[login?.loginId,login?.status,selected?.config?.auth_mode]);
 useEffect(()=>{
  const tracker=pendingRemove.current;
  if(!tracker||!removeOp)return;
  const matches=tracker.commandId?removeOp.commandId===tracker.commandId:removeOp.updatedAt>=tracker.startedAt;
  if(!matches)return;
  if(removeOp.phase==='error'){pendingRemove.current=null;return;}
  if(removeOp.phase!=='ready')return;
  pendingRemove.current=null;
  delete privateDrafts.current[tracker.targetId];
  const current=latestDraft.current;
  const currentKey=current.selectionKey||current.id||'';
  const nextConnections={...current.connections};
  delete nextConnections[tracker.targetId];
  if(tracker.epoch!==editorEpoch.current||currentKey!==tracker.targetId){
   if(tracker.targetId in (current.connections||{}))editDraft({connections:nextConnections});
   return;
  }
  setApiKey('');setConfigText('{}');
  editDraft({id:'',selectionKey:'',module:'',source:'',config:'{}',model:'',effort:'',envVar:'',dirty:false,detailOpen:false,connections:nextConnections});
 },[removeOp?.commandId,removeOp?.phase,removeOp?.updatedAt]);
 useEffect(()=>{
  const tracker=pendingSave.current;
  if(!tracker||!saveOp)return;
  const matches=tracker.commandId?saveOp.commandId===tracker.commandId:saveOp.updatedAt>=tracker.startedAt;
  if(!matches)return;
  if(saveOp.phase==='error'){pendingSave.current=null;return;}
  if(saveOp.phase!=='ready')return;
  pendingSave.current=null;
  const {savedKey,oldKey}=tracker;
  const current=latestDraft.current;
  const currentKey=current.selectionKey||'';
  const nextConnections={...current.connections};
  if(oldKey)delete nextConnections[oldKey];
  delete nextConnections[savedKey];
  if(currentKey!==oldKey){
   if(oldKey&&oldKey!==currentKey)delete privateDrafts.current[oldKey];
   if((oldKey&&oldKey in (current.connections||{}))||(savedKey in (current.connections||{})))editDraft({connections:nextConnections});
   return;
  }
  if(tracker.epoch!==editorEpoch.current){
   // User kept editing the same connection while the rename/save was in flight:
   // advance saved identity to savedKey so follow-up saves send the new previousId,
   // without discarding the user's newer draft edits or private input.
   if(oldKey&&oldKey!==savedKey){
    privateDrafts.current[savedKey]=privateDrafts.current[oldKey]||{apiKey:apiKeyRef.current,configText:configTextRef.current};
    delete privateDrafts.current[oldKey];
   }
   activeSelection.current=savedKey;
   editDraft({selectionKey:savedKey,connections:nextConnections});
   return;
  }
  setApiKey('');
  if(oldKey&&oldKey!==savedKey)delete privateDrafts.current[oldKey];
  privateDrafts.current[savedKey]={apiKey:'',configText:configTextRef.current};
  activeSelection.current=savedKey;
  editDraft({dirty:false,id:savedKey,selectionKey:savedKey,connections:nextConnections});
 },[saveOp?.commandId,saveOp?.phase,saveOp?.updatedAt]);
 useEffect(()=>{if(!draft.selectionKey||draft.dirty||hasPrivateDraft||!setup.providersLoadedAt||setup.providersLoadedAt<loadStarted.current)return;if(!providers.some(provider=>provider.id===draft.selectionKey)){delete privateDrafts.current[draft.selectionKey];setApiKey('');setConfigText('{}');const nextConnections={...draft.connections};delete nextConnections[draft.selectionKey];editDraft({id:'',selectionKey:'',module:'',source:'',config:'{}',model:'',effort:'',envVar:'',dirty:false,detailOpen:false,connections:nextConnections})}},[providers.map(p=>p.id).join('\0'),setup.providersLoadedAt]);
 useEffect(()=>{if(operation('providers.reorder','')?.phase==='ready'&&draft.order)editDraft({order:null})},[operation('providers.reorder','')?.updatedAt]);
 const perform=(action,args={})=>run(action,{id:activeId,...args});
 // ChatGPT mode changes are login intent until the new account is verified.
 const fields=providerFields(metadata,{...config,default_model:draft.model,model:draft.model}).filter(field=>draft.module!=='provider-openai-chatgpt'||field.id!=='auth_mode');
 const updateConfig=(field,value)=>{let next;try{next={...providerConfig(configTextRef.current)}}catch{return}if(value===''&&field==='reasoning_effort')next[field]=null;else if(value==='')delete next[field];else next[field]=value;const text=pretty(next);setConfigText(text);edit({config:text,dirty:true,...(field==='reasoning_effort'?{effort:value}: {})})};
 const save=async()=>{
  const nextId=draft.id.trim();
  if(selected&&!nextId)return;
  const effectiveId=nextId||draft.module.trim().replace(/^provider-/,'');
  const ownerKey=selected?.id||draft.selectionKey||'';
  const tracker={commandId:null,opKey:nextId,savedKey:effectiveId,oldKey:ownerKey,epoch:editorEpoch.current,startedAt:Date.now()/1000};
  pendingSave.current=tracker;
  setLastSave({ownerKey,opKey:nextId});
  const result=await run('providers.save',{...(nextId?{id:nextId}:{}),...(selected&&nextId!==selected.id?{previousId:selected.id}:{}),module:draft.module.trim(),...(draft.source.trim()?{source:draft.source.trim()}:{}),config:{...config,...(draft.model?{default_model:draft.model}:{})},scope,...(usesKey&&keyMode==='environment'&&envVar?{apiKeyEnv:envVar}:apiKey&&keyMode==='private'?{apiKey}:{})});
  if(!result||result.accepted===false){if(pendingSave.current===tracker)pendingSave.current=null;return;}
  if(pendingSave.current===tracker&&result.operationId)tracker.commandId=result.operationId;
 };
 const removeProvider=async()=>{
  if(!selected)return;
  const targetId=selected.id;
  const tracker={commandId:null,targetId,epoch:editorEpoch.current,startedAt:Date.now()/1000};
  pendingRemove.current=tracker;
  const result=await run('providers.remove',{id:targetId,scope});
  if(!result||result.accepted===false){if(pendingRemove.current===tracker)pendingRemove.current=null;return;}
  if(pendingRemove.current===tracker&&result.operationId)tracker.commandId=result.operationId;
 };
 const unsaved=!!draft.dirty||hasPrivateDraft||Object.values(draft.connections||{}).some(item=>item?.dirty);
 useSettingsDraft('providers',{label:'Provider configuration',dirty:unsaved,
  review:()=>{navigate('providers');const other=Object.entries(draft.connections||{}).find(([,item])=>item?.dirty);if(!draft.dirty&&!hasPrivateDraft&&other)choose(providers.find(provider=>provider.id===other[0])||null);else editDraft({detailOpen:true})},
  discard:()=>{privateDrafts.current={};setApiKey('');setConfigText('{}');editDraft({id:'',selectionKey:'',module:'',source:'',config:'{}',model:'',effort:'',dirty:false,connections:{},detailOpen:false})}});
 return <section className="a-settings-section" data-part="provider-settings"><div className="a-settings-row"><div><h3>Model providers</h3><p>Connect a provider and choose models for your conversations.</p></div><button className="a-icon" aria-label="Refresh providers" data-operation-pending={busy(listOp)||undefined} aria-busy={busy(listOp)||undefined} data-action="providers.list" disabled={busy(listOp)} onClick={()=>run('providers.list')}><RefreshCw/></button></div>{busy(listOp)&&<p className="a-caption" role="status">Loading your saved providers…</p>}{listOp?.error&&<p className="a-danger" role="alert">{listOp.error}</p>}{!providers.length&&!busy(listOp)&&<p className="a-caption">No saved providers yet. Add a connection below.</p>}<div className="a-collection-toolbar"><span>{providers.length} saved connections</span><button className="a-soft" data-action="view.update" onClick={()=>choose(null)}><Plus/>Add provider</button><button className="a-soft" disabled={providers.length<2||pending} data-action="view.update" onClick={()=>editDraft({orderOpen:true,order:draft.order||{ids:providers.map(p=>p.id),expectedIds:providers.map(p=>p.id),scope}})}>Preference order</button></div>
 {draft.order&&draft.orderOpen!==false?<OrderEditor title="Provider preference order" description={"Provider priority breaks ties after routing matches a model. Saving for "+({global:"all workspaces",project:"this project",local:"this workspace"}[draft.order.scope]||draft.order.scope)+". Routing profile choices stay separate."} items={providers.map(p=>({id:p.id,label:p.id,description:p.module}))} ids={draft.order.ids} onChange={ids=>editDraft({order:{...draft.order,ids}})} onCancel={()=>editDraft({order:null})} busy={busy(operation('providers.reorder',''))} error={operation('providers.reorder','')?.error} action="providers.reorder" onSave={()=>run('providers.reorder',{...draft.order})}/>:<Collection label="providers" detailOpen={!!draft.detailOpen} onBack={()=>editDraft({detailOpen:false})} list={<>{providerFilter}<ActivityRegion name="provider-list" busy={busy(listOp)}>{shownProviders.map(provider=><CollectionRow key={provider.id} id={provider.id} label={provider.id} description={(formatModelChoice(provider.config?.default_model||provider.config?.model,modelCatalogFor(state,provider),provider)||provider.module)+' · '+(provider.credentialsConfigured?'credentials ready':provider.keySource||'credentials not configured')} selected={provider.id===(draft.selectionKey??draft.id)} onSelect={()=>choose(provider)}/>)}</ActivityRegion></>}>
 <div className="a-settings-provider-detail"><div className="a-form-grid"><div><label htmlFor={configId('provider-id')}>Provider instance name</label><input id={configId('provider-id')} value={draft.id} data-action="view.update" onChange={e=>edit({id:e.target.value})} placeholder="openai"/></div><div><ConfigurationScopeSelect id={configId('provider-scope')} value={scope} disabled={false} onChange={scope=>edit({scope})}/></div></div>
 <ActivityRegion name="provider-models" busy={busy(modelOp)}><label htmlFor={configId('provider-model')}>Default model</label><ModelSelect editable includeFamilyTracks provider={selected} catalogKey={activeId} id={configId('provider-model')} label="Default model" value={draft.model} entry={catalog} state={state} act={act} onChange={model=>edit({model})}/></ActivityRegion>
 <ConnectionPreference id={configId('advanced-preferred-chat-connection')} providers={providers} labels={new Map(providerOptions(providers).map(row=>[row.id,row.label]))} busy={pending||busy(operation('providers.reorder',''))} onChange={order=>run('providers.reorder',{...order,scope})}/>
 <ResultNotice phase={operation('providers.reorder','')?.phase} message={operation('providers.reorder','')?.error||(busy(operation('providers.reorder',''))?'Saving preferred chat connection…':operation('providers.reorder','')?.phase==='ready'?'Preferred chat connection saved. Existing chats and model rules are unchanged.':'')}/>

 <div className="a-dialog-actions"><button className="a-soft" disabled={!selected||busy(modelOp)} data-operation-pending={busy(modelOp)||undefined} aria-busy={busy(modelOp)||undefined} data-action="providers.models" onClick={()=>perform('providers.models',{refresh:true})}><RefreshCw/>{busy(modelOp)?'Discovering models…':'Refresh models'}</button><button className="a-soft" disabled={!selected||selected.enabled===false||busy(testOp)||!connectionCheck.supported} data-operation-pending={busy(testOp)||undefined} aria-busy={busy(testOp)||undefined} data-action="providers.test" onClick={()=>perform('providers.test')}><Check/>{busy(testOp)?'Testing provider…':'Test connection'}</button><button className="a-soft" disabled={!selected||pending} data-action="providers.login" onClick={()=>perform('providers.login',{authMode,scope})}><LogIn/>{selected?.accountConnected?'Reconnect account':'Provider sign-in'}</button></div>
 {!connectionCheck.supported&&<p className="a-caption">{connectionCheck.reason}</p>}
 <ResultNotice phase={modelOp?.phase} message={busy(modelOp)?'Discovering available models…':modelOp?.error|| (modelOp?.phase==='ready'?`${models.length?`Found ${models.length} models. Choose one above.`:'This provider returned no models. Enter a model ID manually.'}`:'')}/><ResultNotice phase={testOp?.error?'error':busy(testOp)?'working':setup.test?.reachable===false?'error':'ready'} message={busy(testOp)?'Testing provider connection…':testOp?.error||(testOp?.phase==='ready'||setup.test?.providerId===activeId?(setup.test?.reachable!==false?'Provider check passed':'Provider check failed'):'')} detail={!busy(testOp)&&!testOp?.error&&setup.test?.providerId===activeId?`${setup.test.modelCount??0} models returned. This checks the provider’s model catalog; no chat request was sent.`:undefined}/><p className="a-caption">Checks use saved provider settings. Save changes before testing.</p><ProviderMessageTest key={activeId} state={state} id={activeId} sessionId={session?.id} act={act} disabled={!selected||pending}/>
 {draft.module==='provider-openai-chatgpt'&&<><ChatGPTAccount account={selected?.account}/><ChatGPTSignInChoice mode={authMode} onChange={authMode=>editDraft({authMode})} disabled={pending||['starting','waiting'].includes(loginPhase)}/></>}
 {login&&(draft.module==='provider-openai-chatgpt'?<DeviceSignIn login={login} busy={pending} onCancel={()=>perform('providers.loginCancel')} onRetry={()=>perform('providers.login',{authMode,scope})} onEnablePlan={()=>perform('providers.login',{authMode:'chatgpt_plan',scope,enablePlan:true})} welcomeDismissed={draft.welcomedLoginId===login.loginId} onWelcomeDismiss={()=>editDraft({welcomedLoginId:login.loginId})}/>:<div className="a-selection-card" role="status"><strong>Provider sign-in · {loginPhase}</strong>{(login.instructions||[]).map((instruction,index)=><p key={index}>{instruction}</p>)}{loginUrl&&<a href={loginUrl} target="_blank" rel="noopener noreferrer" data-action="providers.login" className="a-link">Open secure provider sign-in</a>}{login.error&&<p className="a-danger">{login.error}</p>}<div className="a-dialog-actions"><button className="a-soft" data-action="providers.loginStatus" onClick={()=>act('providers.loginStatus',{id:activeId})}>Check sign-in status</button>{['starting','waiting'].includes(loginPhase)&&<button className="a-soft" data-action="providers.loginCancel" onClick={()=>act('providers.loginCancel',{id:activeId})}>Cancel sign-in</button>}</div></div>)}
 <ActivityRegion name="provider-options" busy={busy(schemaOp)} className="a-provider-options">
  <h4>Provider options</h4>
  {busy(schemaOp)&&<p className="a-caption" role="status">Loading options from this provider…</p>}
  {schemaOp?.error&&<><p className="a-danger" role="alert">{schemaOp.error} You can still edit advanced configuration.</p><button className="a-link" data-action="providers.schema" onClick={()=>run('providers.schema',{module:draft.module,...(activeId?{id:activeId}:{})})}>Retry loading options</button></>}
  {fields.map(field=>{
   const value=config?.[field.id]??'',id=configId('provider-option-'+field.id),help=id+'-help';
   return <div key={field.id}><label htmlFor={id}>{field.display_name||field.id}</label>
    {field.choices?.length?<select id={id} aria-describedby={help} value={String(value)} data-action="view.update" onChange={e=>updateConfig(field.id,e.target.value)}>
     <option value="">Provider default{field.default!=null?` (${field.default})`:''}</option>
     {value!==''&&!field.choices.includes(String(value))&&<option value={String(value)}>{String(value)} (saved)</option>}
     {field.choices.map(choice=><option key={choice} value={choice}>{choice}</option>)}
    </select>:field.field_type==='boolean'?<select id={id} aria-describedby={help} value={String(value)} data-action="view.update" onChange={e=>updateConfig(field.id,e.target.value===''?'':e.target.value==='true')}>
     <option value="">Provider default{field.default!=null?` (${field.default})`:''}</option><option value="true">On</option><option value="false">Off</option>
    </select>:<input id={id} aria-describedby={help} value={value} data-action="view.update" placeholder={field.default??'Provider default'} onChange={e=>updateConfig(field.id,e.target.value)}/>}
    <p id={help} className="a-caption">{field.prompt}</p>
   </div>;
  })}
  {metadata&&!fields.length&&<p className="a-caption">This provider has no additional options for the selected model.</p>}
 </ActivityRegion>
 {selected&&<><ProviderKeyPreview credential={selected.credential}/><button className="a-link" data-action="providers.list" disabled={busy(listOp)} onClick={()=>run('providers.list')}><RefreshCw/>Refresh credentials</button></>}
 {/* A Settings root visit closes open disclosures in the page. The draft owns
     this one, so it takes the page's state; the next click then toggles what
     is shown. The event reads the element and the latest draft, so the toggle
     that follows the editor's own repaint changes nothing. */}
 <details className="a-provider-access" open={draft.accessOpen??!selected?.credentialsConfigured} onToggle={event=>{if(event.target!==event.currentTarget)return;const shown=event.currentTarget.open;if(shown!==(latestDraft.current.accessOpen??!selected?.credentialsConfigured))editDraft({accessOpen:shown})}}><summary data-action="view.update" onClick={event=>{event.preventDefault();editDraft({accessOpen:!(draft.accessOpen??!selected?.credentialsConfigured)})}}>Provider &amp; access · {selected?.accountConnected?'Account connected':selected?.credentialsConfigured?'Credentials configured':'Setup needed'}</summary> <label htmlFor={configId('provider-preset')}>Provider</label><select id={configId('provider-preset')} value={knownProviders.some(provider=>provider.module===draft.module)?draft.module:'custom'} data-action="view.update" onChange={e=>{const module=e.target.value==='custom'?'':e.target.value;setApiKey('');edit({module,envVar:'',credentialMode:['provider-chat-completions','provider-ollama','provider-vllm'].includes(module)?'private':'environment',...(!draft.id&&module?{id:module.replace('provider-','')}:{})})}}><option value="custom">Custom provider module</option>{knownProviders.map(provider=><option key={provider.module} value={provider.module}>{provider.name}</option>)}</select>{!knownProviders.some(provider=>provider.module===draft.module)&&<><label htmlFor={configId('provider-module')}>Provider module</label><input id={configId('provider-module')} value={draft.module} data-action="view.update" onChange={e=>edit({module:e.target.value})} placeholder="provider-custom"/></>}{usesKey?<><label htmlFor={configId('provider-key-source')}>API key source</label><select id={configId('provider-key-source')} value={keyMode} data-action="view.update" onChange={e=>{setApiKey('');edit({credentialMode:e.target.value})}}><option value="environment">Environment variable</option><option value="private">Private saved key</option></select>{keyMode==='environment'?<ActivityRegion name="provider-credentials" busy={busy(credentialOp)}><label htmlFor={configId('provider-key-env')}>Environment variable name</label><input id={configId('provider-key-env')} value={envVar} data-action="view.update" onChange={e=>edit({envVar:e.target.value})} placeholder={credential?.defaultEnvVar||'MY_PROVIDER_API_KEY'} spellCheck={false} autoComplete="off"/>{credential?.defaultEnvVar&&<p className="a-caption">Default: <code>{credential.defaultEnvVar}</code>{!!credential.alternatives?.length&&<> · Also supported: {credential.alternatives.join(', ')}</>}</p>}<ResultNotice phase={busy(credentialOp)?'working':credentialOp?.error||checked&&!credential?.available?'error':'ready'} message={busy(credentialOp)?'Checking environment variable…':credentialOp?.error||((checked||(!draft.envVar&&credential))?(credential?.available?'Found — this variable will supply the key.':'Not found in the app environment. Set it before launching the app, then restart.'):'')} detail={checked?.checkedAt&&!busy(credentialOp)?`Checked ${checked.checkedAt*1000?new Date(checked.checkedAt*1000).toLocaleTimeString():''}`:undefined}/ ><button className="a-link" data-action="providers.credentials" disabled={busy(credentialOp)||!draft.module||!!draft.envVar&&!/^[A-Za-z_][A-Za-z0-9_]*$/.test(draft.envVar)} onClick={()=>run('providers.credentials',{module:draft.module,...(draft.envVar?{envVar:draft.envVar}:{})})}>{busy(credentialOp)?'Checking…':'Check variable'}</button><p className="a-caption">Reads the backend’s launch environment and private key file. Only the variable name is saved. Key previews show only the beginning and end of longer keys.</p></ActivityRegion>:<><label htmlFor={configId('provider-key')}>API key</label><input id={configId('provider-key')} type="password" autoComplete={keyFieldAutoComplete} data-private="true" data-action="providers.save" value={apiKey} onChange={e=>{setApiKey(e.target.value);editDraft({dirty:true})}} placeholder={selected?.credentialsConfigured?'Leave blank to keep current credentials':'Stored privately on this computer'}/><p className="a-caption">The full key stays private on this computer; only a masked preview is shown.</p></>}</>:<p className="a-caption">This provider uses account sign-in rather than an API key.</p>}

 </details>
 <button className="a-link" aria-expanded={draft.advanced} data-action="view.update" onClick={()=>editDraft({advanced:!draft.advanced})}>{draft.advanced?'Hide':'Show'} advanced configuration</button>
 {draft.advanced&&<>
  <label htmlFor={configId('provider-source')}>Module source (optional)</label><PathField id={configId('provider-source')} value={draft.source} onChange={source=>edit({source})} state={state} act={act} placeholder="git+https://… or a local module folder"/>
  <label htmlFor={configId('provider-config')}>Provider configuration (JSON)</label>
  <textarea id={configId('provider-config')} className="a-json-editor" aria-invalid={!!error||undefined} aria-describedby={error?configId('provider-config-error'):undefined} value={configText} spellCheck={false} data-private="true" data-action="providers.save" onChange={e=>{const text=e.target.value;setConfigText(text);try{providerConfig(text);edit({config:text})}catch{}}}/>
 </>}
 {error&&<p id={configId('provider-config-error')} className="a-danger" role="alert">{error}</p>}
 {[['providers.save',saveOp],['providers.remove',removeOp]].map(([action,op])=>op&&<p className={op.error?'a-danger':'a-caption'} role={op.error?'alert':'status'} key={action}>{op.error||(busy(op)?(action==='providers.save'?'Saving provider settings…':'Removing provider…'):action==='providers.save'?'Provider saved. New conversations will use these settings.':'Provider removed.')}</p>)}
 <SettingsActions active={!!draft.detailOpen}>
  <button className="a-primary" disabled={!draft.module.trim()||(selected&&!draft.id.trim())||!!error||pending||(usesKey&&keyMode==='environment'&&!/^[A-Za-z_][A-Za-z0-9_]*$/.test(envVar))} data-operation-pending={busy(saveOp)||undefined} aria-busy={busy(saveOp)||undefined} data-action="providers.save" onClick={save}><Check/>Save provider</button>
  <button className="a-soft a-danger" disabled={!selected||pending} data-operation-pending={busy(removeOp)||undefined} aria-busy={busy(removeOp)||undefined} data-action="providers.remove" onClick={removeProvider}><Trash2/>Remove</button>
 </SettingsActions>
 {session&&selected&&<div className="a-provider-session"><NextMessageImpact impact={session.nextMessageImpact} kind={selectionImpact(session.nextMessageImpact,activeId,draft.model)}/><button className="a-soft" disabled={!draft.model||selectionBlocked||pending} data-action="conversation.configure" onClick={async()=>{
  setSelectionNotice(null);
  try{if(await nextMessage.configure({selection:{instance:activeId,model:draft.model,...(config?.reasoning_effort?{effort:config.reasoning_effort}:{})}}))setSelectionNotice({phase:'ready',message:'Saved for your next message. Work already running keeps its current model.'})}
  catch(error){setSelectionNotice({phase:'error',message:error.message})}
 }}>Use model for Next message</button><p className="a-caption">Uses the same next-message settings as the conversation model picker. Work already running is unchanged.</p><ResultNotice {...selectionNotice}/></div>}
 </div>
 </Collection>}
 </section>;
}
