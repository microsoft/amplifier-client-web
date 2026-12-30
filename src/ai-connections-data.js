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

export function resolveNewChatWorkspacePath(state,session=null,configurationTarget=state?.setup?.configurationTarget){
 // An explicit workspace settings target is authoritative. Never substitute
 // another workspace's path, even while the target's own path is unknown.
 if(configurationTarget?.kind==='workspace'){
  const explicit=nonEmpty(configurationTarget.workspacePath)||nonEmpty(configurationTarget.path);
  if(explicit)return explicit;
  const targetId=nonEmpty(configurationTarget.workspaceId);
  const matched=targetId&&Array.isArray(state?.workspaces)?state.workspaces.find(row=>row&&row.id===targetId):null;
  return nonEmpty(matched?.path);
 }
 return nonEmpty(state?.newChatDefaults?.workspacePath)||nonEmpty(session?.workspace);
}

// `defaults` overrides state.newChatDefaults with the snapshot read for another
// workspace; null means that snapshot is not known yet.
export function resolveNewChatDefaultView({state,providers=[],labels=null,formatModel=null,session=null,configurationTarget=state?.setup?.configurationTarget,defaults=state?.newChatDefaults}){
 const chat=chatEligibleProviders(providers);
 const byId=new Map(chat.map(row=>[row.id,row]));
 const raw=defaults&&typeof defaults==='object'?defaults:null;
 const app=normalizeNewChatSelection(raw?.app);
 const workspace=normalizeNewChatSelection(raw?.workspace);
 const rawSource=raw?.source==='workspace'||raw?.source==='app'?raw.source:null;
 const error=nonEmpty(raw?.error);
 // The host refuses new chats while saved defaults are corrupt, so an errored
 // snapshot has no effective model and no priority fallback.
 const effectiveSelection=error?null:normalizeNewChatSelection(raw?.effective)||(rawSource==='workspace'?workspace:rawSource==='app'?app:workspace||app);
 const source=error?'error':effectiveSelection?(rawSource||(workspace?'workspace':'app')):'priority';
 const workspacePath=resolveNewChatWorkspacePath(state,session,configurationTarget);
 // Before the provider list arrives, availability is unknown rather than lost.
 const providersKnown=Boolean(providers?.length||state?.setup?.providersLoadedAt);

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
    unavailable:providersKnown&&!provider,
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
    unavailable:false,
   };
  }
  return null;
 };

 return {
  chatProviders:chat,
  app:describe(app),
  workspace:describe(workspace),
  effective:error?null:describe(effectiveSelection,true),
  source,
  workspacePath,
  hasWorkspaceContext:Boolean(workspacePath),
  error,
  hasSavedDefault:Boolean(app||workspace||effectiveSelection),
 };
}

// Mirrors the host action schema so an oversized value is refused, not sent.
const newChatLimits={instance:200,model:500,effort:100,workspace:4000};

function newChatTarget(scope,workspacePath,missingWorkspace){
 if(scope!=='app'&&scope!=='workspace')return {error:'Choose the app-wide or workspace new-chat default.'};
 if(scope==='app')return {args:{scope}};
 const workspace=nonEmpty(workspacePath);
 if(!workspace)return {error:missingWorkspace};
 if([...workspace].length>newChatLimits.workspace)return {error:`The workspace path is longer than ${newChatLimits.workspace} characters.`};
 return {args:{scope,workspace}};
}

// Without a folder the host reads its own current workspace.
export function buildNewChatDefaultGetPayload({workspacePath=''}={}){
 if(!nonEmpty(workspacePath))return {ok:true,args:{}};
 const target=newChatTarget('workspace',workspacePath,'');
 return target.error?{ok:false,error:target.error}:{ok:true,args:{workspace:target.args.workspace}};
}

export function buildNewChatDefaultSetPayload({scope,instance='',model='',effort='',workspacePath='',providers=[]}){
 const target=newChatTarget(scope,workspacePath,'Open a workspace to set a workspace new-chat default.');
 if(target.error)return {ok:false,error:target.error};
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
 for(const [field,value] of Object.entries(selection)){
  if([...value].length>newChatLimits[field])return {ok:false,error:`The ${field==='instance'?'connection ID':field} is longer than ${newChatLimits[field]} characters.`};
 }
 return {ok:true,args:{...target.args,selection}};
}

export function buildNewChatDefaultClearPayload({scope,workspacePath=''}){
 const target=newChatTarget(scope,workspacePath,'Open a workspace to clear its workspace new-chat default.');
 if(target.error)return {ok:false,error:target.error};
 return {ok:true,args:{...target.args,selection:null}};
}
