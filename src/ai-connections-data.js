import providerSources from '../.build-inputs/amplifier_web/provider_sources.json' with {type:'json'};
import services from '../.build-inputs/amplifier_web/ai_services.json' with {type:'json'};
// Shared with the semantic Settings actions on the host.
export const aiServices=services;
export const keyFieldAutoComplete='one-time-code';
// Canonical known modules in microsoft/amplifier-app-cli/provider_sources.py.
const providerLabels=[...aiServices,
 {module:'provider-azure-openai',name:'Azure OpenAI'},
 {module:'provider-ollama',name:'Ollama'},
 {module:'provider-vllm',name:'vLLM'},
];
export const knownProviders=Object.keys(providerSources).map(module=>({name:module,...providerLabels.find(row=>row.module===module),module,source:providerSources[module]}));
export function aiService(module){return aiServices.find(s=>s.module===module)||{module,name:module?.replace(/^provider-/,'')||'AI service',auth:'key'};}
export function setupOperation(state,action,id){return state.setup?.operations?.[action+':'+id];}
export function setupPending(operation){return ['working','pending','queued'].includes(operation?.phase);}
export function matchingSetupOperation(state,pending){if(!pending)return null;const op=setupOperation(state,pending.action,pending.id);return op?.commandId===pending.commandId?op:null;}

const nonEmpty=value=>typeof value==='string'?value.trim():'';

export function chatEligibleProviders(providers=[]){
 return (providers||[]).filter(row=>row&&row.enabled!==false&&row.config?.chat_enabled!==false);
}

export function providerDefaultModel(provider){
 return nonEmpty(provider?.config?.default_model)||nonEmpty(provider?.config?.model)||'';
}

export function normalizeNewChatSelection(selection){
 if(!selection||typeof selection!=='object'||Array.isArray(selection))return null;
 const instance=nonEmpty(selection.instance);
 const model=nonEmpty(selection.model);
 if(!instance||!model)return null;
 const effort=nonEmpty(selection.effort);
 return effort?{instance,model,effort}:{instance,model};
}

export function resolveNewChatWorkspacePath(state,session=null){
 const fromDefaults=nonEmpty(state?.newChatDefaults?.workspacePath);
 if(fromDefaults)return fromDefaults;
 const target=state?.setup?.configurationTarget;
 if(target?.kind==='workspace'){
  const explicit=nonEmpty(target.workspacePath)||nonEmpty(target.path);
  if(explicit)return explicit;
  const targetId=nonEmpty(target.workspaceId);
  if(targetId&&Array.isArray(state?.workspaces)){
   const matched=state.workspaces.find(row=>row&&row.id===targetId);
   const matchedPath=nonEmpty(matched?.path);
   if(matchedPath)return matchedPath;
  }
 }
 const sessionWs=nonEmpty(session?.workspace);
 if(sessionWs)return sessionWs;
 return '';
}

export function resolveNewChatDefaultView({state,providers=[],labels=null,formatModel=null,session=null}){
 const chat=chatEligibleProviders(providers);
 const byId=new Map(chat.map(row=>[row.id,row]));
 const raw=state?.newChatDefaults&&typeof state.newChatDefaults==='object'?state.newChatDefaults:null;
 const app=normalizeNewChatSelection(raw?.app);
 const workspace=normalizeNewChatSelection(raw?.workspace);
 const rawSource=raw?.source==='workspace'||raw?.source==='app'?raw.source:null;
 const effectiveSelection=normalizeNewChatSelection(raw?.effective)||(rawSource==='workspace'?workspace:rawSource==='app'?app:workspace||app);
 const source=effectiveSelection?(rawSource||(workspace?'workspace':'app')):'priority';
 const error=nonEmpty(raw?.error);
 const workspacePath=resolveNewChatWorkspacePath(state,session);

 const fallbackProvider=chat[0]||null;
 const fallbackModel=providerDefaultModel(fallbackProvider);

 const describe=(sel,fallback=false)=>{
  if(sel){
   const provider=byId.get(sel.instance)||null;
   const providerLabel=provider?(labels?.get(provider.id)||provider.displayName||provider.id):sel.instance;
   const modelLabel=typeof formatModel==='function'?formatModel(sel.model,provider):sel.model;
   return {
    instance:sel.instance,
    model:sel.model,
    effort:sel.effort||'',
    provider,
    providerLabel,
    modelLabel:modelLabel||sel.model,
    available:Boolean(provider),
   };
  }
  if(fallback&&fallbackProvider){
   const providerLabel=labels?.get(fallbackProvider.id)||fallbackProvider.displayName||fallbackProvider.id;
   const modelLabel=fallbackModel?(typeof formatModel==='function'?formatModel(fallbackModel,fallbackProvider):fallbackModel):'';
   return {
    instance:fallbackProvider.id,
    model:fallbackModel,
    effort:'',
    provider:fallbackProvider,
    providerLabel,
    modelLabel,
    available:true,
   };
  }
  return null;
 };

 return {
  chatProviders:chat,
  app:describe(app),
  workspace:describe(workspace),
  effective:describe(effectiveSelection,true),
  source,
  workspacePath,
  hasWorkspaceContext:Boolean(workspacePath),
  error,
  hasSavedDefault:Boolean(effectiveSelection),
 };
}

export function buildNewChatDefaultSetPayload({scope='app',instance='',model='',effort='',workspacePath='',providers=[]}){
 const targetScope=scope==='workspace'?'workspace':'app';
 const ws=nonEmpty(workspacePath);
 if(targetScope==='workspace'&&!ws){
  return {ok:false,error:'Open a workspace to set a workspace new-chat default.'};
 }
 const chat=chatEligibleProviders(providers);
 const instanceId=nonEmpty(instance);
 const modelId=nonEmpty(model);
 if(!instanceId){
  return {ok:false,error:'Choose an ordinary chat-capable connection.'};
 }
 const provider=chat.find(row=>row.id===instanceId);
 if(!provider){
  return {ok:false,error:'Choose an enabled ordinary chat-capable connection (decision-only accounts cannot be used for new chats).'};
 }
 if(!modelId){
  return {ok:false,error:'Choose a model for new chats.'};
 }
 const selection={instance:instanceId,model:modelId};
 const cleanEffort=nonEmpty(effort);
 if(cleanEffort)selection.effort=cleanEffort;
 return {
  ok:true,
  args:{
   scope:targetScope,
   selection,
   ...(targetScope==='workspace'?{workspace:ws}:{}),
  },
 };
}

export function buildNewChatDefaultClearPayload({scope='app',workspacePath=''}){
 const targetScope=scope==='workspace'?'workspace':'app';
 const ws=nonEmpty(workspacePath);
 if(targetScope==='workspace'&&!ws){
  return {ok:false,error:'Open a workspace to clear its workspace new-chat default.'};
 }
 return {
  ok:true,
  args:{
   scope:targetScope,
   selection:null,
   ...(targetScope==='workspace'?{workspace:ws}:{}),
  },
 };
}
