// Only explicit sidebar preferences, never a view cache. Origin-local storage
// supplies the host-address boundary; authenticated historyScope partitions the
// persisted owner/data-root/sign-in credential. Runtime host/page IDs are
// ephemeral; a fresh sign-in has a separate historyScope.
const PREFIX='amplifier.sidebar.v1:';
const sections=['pinned','workspaces','recent'];
const groups=['attention','unread','working','waiting','paused','idle'];
const key=client=>typeof client?.historyScope==='string'&&!!client.historyScope
 ?PREFIX+client.historyScope:null;
export function sidebarPreferencePatch(value){
 if(!value||typeof value!=='object'||Array.isArray(value))return {};
 const patch={};
 if(typeof value.navPinned==='boolean')patch.navPinned=value.navPinned;
 if(['browse','status'].includes(value.navMode))patch.navMode=value.navMode;
 if(['24h','7d','14d','30d','90d','1y','all'].includes(value.navAge))patch.navAge=value.navAge;
 if(typeof value.navShowAgentCreated==='boolean')patch.navShowAgentCreated=value.navShowAgentCreated;
 if(typeof value.navHidePinned==='boolean')patch.navHidePinned=value.navHidePinned;
 if(['pinned','workspaces'].includes(value.navPinnedWorkspaceLocation))patch.navPinnedWorkspaceLocation=value.navPinnedWorkspaceLocation;
 for(const [name,allowed] of [['navSectionsCollapsed',sections],['navStatusCollapsed',groups],['navStatusExpanded',groups]]){
  if(Array.isArray(value[name])&&value[name].every(item=>allowed.includes(item))){
   const items=[...new Set(value[name])];
   // Never persist or restore 'unread' collapsed across launches so chats with
   // unread responses are always visible on startup; in-session collapse still works.
   patch[name]=name==='navStatusCollapsed'?items.filter(item=>item!=='unread'):items;
  }
 }
 return patch;
}
export function createSidebarPreferences({storage=()=>globalThis.localStorage}={}){
 const memory=new Map(),unsaved=new Map(),acceptedOrder=new Map();let sequence=0;
 const read=client=>{
  const scope=key(client);if(!scope)return {};
  if(memory.has(scope))return structuredClone(memory.get(scope));
  let value={};try{value=sidebarPreferencePatch(JSON.parse(storage()?.getItem(scope)||'null'))}catch{}
  memory.set(scope,value);return structuredClone(value);
 };
 return {
  read,
  begin(client,patch,authentication){
   const scope=key(client),value=sidebarPreferencePatch(patch),baseline=authentication?.baseline;
   if(!scope||!Object.keys(value).length||!client.hostInstanceId||!Number.isSafeInteger(authentication?.generation)||baseline?.generation!==authentication?.generation||
    baseline?.scope!==client.historyScope||baseline?.host!==client.hostInstanceId)return null;
   return {scope,host:client.hostInstanceId,patch:value,sequence:++sequence,generation:authentication.generation};
  },
  settle(token,client,authentication,accepted){
   if(!accepted||!token||token.scope!==key(client)||token.host!==client?.hostInstanceId||token.generation!==authentication?.generation||
    authentication.baseline?.generation!==token.generation||
    authentication.baseline?.scope!==client.historyScope||authentication.baseline?.host!==client.hostInstanceId)return;
   const patch={};
   for(const [name,choice] of Object.entries(token.patch)){
    const id=token.scope+':'+name;
    if(token.sequence<=(acceptedOrder.get(id)||0))continue;
    acceptedOrder.set(id,token.sequence);patch[name]=choice;
   }
   if(!Object.keys(patch).length)return;
   // Another tab may have saved unrelated fields since this page's first read.
   // Read/merge/write synchronously; do not republish the cached whole view.
   // Unpersisted page choices remain a fallback if storage is blocked/full.
   let value=read(client),target;
   try{
    target=storage();
    if(target){
     const latest=JSON.parse(target.getItem(token.scope)||'null');
     if(latest===null||latest&&typeof latest==='object'&&!Array.isArray(latest))
      value={...sidebarPreferencePatch(latest),...unsaved.get(token.scope)};
    }
   }catch{}
   value={...value,...patch};
   memory.set(token.scope,value);
   // A blocked/full store must not break navigation. Retain this page's choice;
   // it does not claim durable persistence or fall back to server/account sync.
   unsaved.set(token.scope,{...unsaved.get(token.scope),...patch});
   try{if(target){target.setItem(token.scope,JSON.stringify(value));unsaved.delete(token.scope)}}catch{}
  },
 };
}
export const sidebarPreferences=createSidebarPreferences();