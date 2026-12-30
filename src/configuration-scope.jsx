import React,{createContext,useContext,useRef} from 'react';

const ConfigurationContext=createContext({kind:'global'});
const editorKeys=['aiConnectionEditor','providerEditor','routingEditor','registryDraft','settingsFilters'];
export const providerDraftNavigation=new Set(['detailOpen','orderOpen','advanced','accessOpen','welcomedLoginId']);
const providerBranch=Symbol('provider editor branch');
// Caller-local change interval for each current provider-editor branch.
// Observe raw accepted states, before React can collapse their renders; never
// observe an optimistic projection. A full baseline with new branch identities
// is a new observation, not proof of an explicit equal-content editor intent.
export function createProviderEditorRevisions(){
 let host,revision=-1,branches=new Map();
 const editors=state=>[['global',state.view?.providerEditor],...Object.entries(state.view?.configurationDrafts||{}).filter(([key])=>key.startsWith('workspace:')).map(([key,value])=>[key,value?.providerEditor])];
 const equal=(a,b)=>a===b||!!a&&!!b&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(key=>Object.hasOwn(b,key)&&equal(a[key],b[key]));
 const touches=(delta,key)=>{
  const branch=key==='global'?['view','providerEditor']:['view','configurationDrafts',key,'providerEditor'];
  return delta?.changes?.some(({path})=>Array.isArray(path)&&path.slice(0,Math.min(path.length,branch.length)).every((part,index)=>part===branch[index])&&(path.length<=branch.length||!providerDraftNavigation.has(path[branch.length])));
 };
 return {
  observe(state,{delta}={}){
   if(!state||!Number.isSafeInteger(state.revision))return;
   const nextHost=state.client?.hostInstanceId;
   const initial=revision<0||nextHost!==host;
   if(nextHost!==host){host=nextHost;revision=-1;branches=new Map()}
   if(state.revision<revision)return;
   const current=new Map();
   for(const [key,editor] of editors(state)){
    if(!editor||typeof editor!=='object'||Array.isArray(editor))continue;
    const previous=branches.get(key);
    // Compare only this target's CURRENT branch, never historical values.
    // Full reads and an independent stream chain can reconstruct equal JSON;
    // that is resynchronization, not a new editor intent. A changed full read
    // lacks an editor-write boundary and remains explicitly unattributed.
    const content=value=>Object.fromEntries(Object.entries(value).filter(([field])=>!providerDraftNavigation.has(field)));
    const same=previous&&equal(content(previous.editor),content(editor));
    // A coalesced delta proves a change in (baseRevision, revision], not its
    // exact write revision. Never turn that interval into invented provenance.
    const from=Math.max((delta?.baseRevision??-1)+1,revision+1);
    const introduced=initial?{from:state.revision,to:state.revision}:touches(delta,key)&&Number.isSafeInteger(delta.baseRevision)&&from<=state.revision?{from,to:state.revision}:undefined;
    current.set(key,{editor,revision:same?previous.revision:introduced});
   }
   branches=current;revision=state.revision;
  },
  project(state){
   if(!state)return state;
   const revisions=Object.fromEntries(editors(state).flatMap(([key,editor])=>{
    const entry=branches.get(key);
    if(state.client?.hostInstanceId!==host||!entry||entry.editor!==editor)return [];
    const interval=entry.revision?{...entry.revision}:undefined;
    if(interval)Object.defineProperty(interval,providerBranch,{value:editor});
    return [[key,interval]];
   }));
   // Wire fields cannot supply caller-local attribution, even with no editors.
   const supplied=Object.hasOwn(state,'providerEditorRevisions')||Object.hasOwn(state,'providerEditorRevision');
   if(!supplied&&!Object.keys(revisions).length)return state;
   const {providerEditorRevisions,providerEditorRevision,...raw}=state;
   return Object.keys(revisions).length?{...raw,providerEditorRevisions:revisions}:raw;
  }
 };
}
export function useConfigurationTarget(){
 return useContext(ConfigurationContext);
}
export function useConfigurationId(){
 const target=useContext(ConfigurationContext);
 return id=>target.kind==='workspace'?'workspace-'+target.workspaceId+'-'+id:id;
}
export function useConfigurationScope(value){
 const target=useContext(ConfigurationContext);
 return target.kind==='global'?'global':value==='project'?'project':'local';
}
export function ConfigurationScopeSelect({id,value,onChange,disabled}){
 const scope=useConfigurationScope(value);
 if(scope==='global')return <p className="a-caption">Applies to all workspaces. Workspace overrides are in each workspace’s Details tab.</p>;
 return <><label htmlFor={id}>Save in</label><select id={id} value={scope} disabled={disabled} data-action="view.update" onChange={event=>onChange(event.target.value)}><option value="local">This workspace on this host</option><option value="project">This project (shareable configuration)</option></select></>;
}

// Each surface has separate drafts and only displays configuration read for its
// explicit owner. Changing the selected chat never changes that owner.
export function ConfigurationBoundary({state,act,target={kind:'global'},children}){
 const identity=JSON.stringify(target),key=target.kind==='global'?'global':'workspace:'+target.workspaceId;
 const cache=useRef({});
 for(const field of ['setup','registry'])if(JSON.stringify(state[field]?.configurationTarget)===identity)cache.current[field]={...cache.current[field],...state[field]};
 const saved=state.view?.configurationDrafts||{},drafts=saved[key]||{};
 const view={...state.view};if(target.kind==='workspace')for(const name of editorKeys)view[name]=drafts[name];
 const revision=state.providerEditorRevisions?.[key];
 const providerEditorRevision=revision?.[providerBranch]===view.providerEditor?revision:undefined;
 const dispatch=(action,args={},meta={})=>{
  if(/^(providers|routing|modules|sources)\./.test(action)||['settings.connection.start','settings.connection.select'].includes(action)){
   const {sessionId,workspace,location,nativeProject,...values}=args;
   return act(action,{...values,scope:target.kind==='global'?'global':values.scope==='project'?'project':'local',configurationTarget:target},meta);
  }
  if(action==='view.update'&&target.kind==='workspace'){
   const patch={...args.patch},next={...drafts};let changed=false;
   for(const name of editorKeys)if(Object.hasOwn(patch,name)){next[name]=patch[name];delete patch[name];changed=true;}
   if(changed)patch.configurationDrafts={...saved,[key]:next};
   return act(action,{...args,patch},meta);
  }
  return act(action,args,meta);
 };
 return <ConfigurationContext.Provider value={target}>{children({state:{...state,view,providerEditorRevision,actionStatus:Object.fromEntries(Object.entries(state.actionStatus||{}).filter(([action,op])=>!(/^(providers|routing|modules|sources)\./.test(action)||['settings.connection.start','settings.connection.select'].includes(action))||JSON.stringify(op.configurationTarget)===identity)),setup:{...cache.current.setup,operations:Object.fromEntries(Object.entries(state.setup?.operations||{}).filter(([,op])=>JSON.stringify(op.configurationTarget)===identity).map(([name,op])=>[name.split('\n').at(-1),op]))},registry:cache.current.registry||{}},session:null,act:dispatch})}</ConfigurationContext.Provider>;
}
