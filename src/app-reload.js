export function changedFrontend(loaded,installed){
 return validFrontend(loaded)&&validFrontend(installed)&&(loaded.id!==installed.id||loaded.version!==installed.version);
}

function validFrontend(value){
 return typeof value?.id==='string'&&/^[a-f0-9]{12,64}$/.test(value.id)
  &&typeof value.version==='string'&&value.version.length>0&&value.version.length<=60;
}

async function readInstalledFrontend(signal){
 const response=await fetch('/build.json',{cache:'no-store',credentials:'same-origin',signal});
 if(!response.ok)return null;
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{
  while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>1024)throw Error('Build identity exceeds its limit.');chunks.push(value)}
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
 return JSON.parse(new TextDecoder().decode(bytes));
}

// Installed interface discovery, not the server's scheduled published-release
// check. A current stream baseline owns identity; HTTP is failure recovery only.
export function createBuildDiscovery({loaded,onInstalled,read=readInstalledFrontend,
 now=Date.now,setTimer=setTimeout,clearTimer=clearTimeout,visible=()=>!document.hidden}){
 let stopped=false,healthy=false,hadBaseline=false,timer,request,generation=0,attempt=0;
 let due=now()+10000,installed=null;
 const enabled=validFrontend(loaded);
 const publish=value=>{
  const next=changedFrontend(loaded,value)?value:null;
  if(installed?.id!==next?.id||installed?.version!==next?.version){installed=next;onInstalled(next)}
 };
 const cancel=()=>{generation++;request?.controller.abort();if(request)clearTimer(request.timeout);request=null};
 const schedule=()=>{
  clearTimer(timer);timer=undefined;
  if(enabled&&!stopped&&!healthy&&!installed&&!request&&visible())timer=setTimer(check,Math.max(0,due-now()));
 };
 async function check(){
  timer=undefined;
  if(stopped||healthy||installed||request||!visible())return;
  const job={generation:++generation,controller:new AbortController()};request=job;
  due=now()+[60000,120000,300000][Math.min(attempt++,2)];
  job.timeout=setTimer(()=>job.controller.abort(),5000);
  try{
   const value=await read(job.controller.signal);
   if(!stopped&&!healthy&&job.generation===generation&&!job.controller.signal.aborted)publish(value);
  }catch{}finally{
   clearTimer(job.timeout);
   if(request===job){request=null;schedule()}
  }
 }
 schedule();
 return {
  observe(client){
   const frontend=client?.build?.frontend;
   const valid=client?.kind==='web'&&typeof client.hostInstanceId==='string'&&client.hostInstanceId.length>0&&validFrontend(frontend);
   if(valid){healthy=true;hadBaseline=true;attempt=0;cancel();publish(frontend);schedule()}
   else if(healthy){healthy=false;due=now()+(hadBaseline?60000:10000);schedule()}
  },
  wake(){if(!visible())cancel();schedule()},
  dispose(){stopped=true;clearTimer(timer);cancel()},
 };
}

export async function reloadWhenSaved({
 prepare,
 reload,
 assertReady=()=>{},
 assertBeforeRetire=assertReady,
 assertBeforeReload=assertReady,
 retire=async()=>{},
}){
 assertReady();
 await prepare();
 // Preparation may yield while a surface receives another local edit.
 assertBeforeRetire();
 await retire();
 assertBeforeReload();
 reload();
}

export const AUTO_RELOAD_UNFOCUSED_MS=20_000;
export const AUTO_RELOAD_IDLE_MS=120_000;
export const AUTO_RELOAD_BLOCKED_RECHECK_MS=30_000;
export const AUTO_RELOAD_STORAGE_KEY='amplifier.autoReloadAttemptedBuild';

export function isEditableElement(node,{allowComposer=false}={}){
 if(!node||typeof node!=='object')return false;
 const tag=String(node.tagName||'').toUpperCase();
 if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT'||tag==='IFRAME')return true;
 if(node.isContentEditable===true){
  if(allowComposer&&(node.matches?.('.a-markdown-composer')||node.closest?.('.a-markdown-composer')))return false;
  return true;
 }
 return false;
}

export function hasBlockingModal(doc=typeof document!=='undefined'?document:null){
 if(!doc||typeof doc.querySelectorAll!=='function')return false;
 const nodes=doc.querySelectorAll('dialog[open],[role="dialog"],[role="alertdialog"],[aria-modal="true"]');
 for(const node of nodes){
  if(node.hidden||node.closest?.('[hidden],[inert]'))continue;
  if(typeof getComputedStyle==='function'){
   const style=getComputedStyle(node);
   if(style.display==='none'||style.visibility==='hidden')continue;
  }
  // Settings hosts the Updates page itself and tracks its own unsaved forms via hasUnsavedSettings().
  if(node.getAttribute?.('data-part')==='dialog'&&node.closest?.('.a-settings-overlay'))continue;
  return true;
 }
 return false;
}

export function hasActiveSelection(win=typeof window!=='undefined'?window:null){
 if(!win||typeof win.getSelection!=='function')return false;
 const selection=win.getSelection();
 return Boolean(selection&&selection.isCollapsed===false);
}

function defaultSessionStorage(){
 try{return typeof sessionStorage!=='undefined'?sessionStorage:null}catch{return null}
}

export function readAttemptedAutoReload(storage){
 try{
  const store=storage===undefined?defaultSessionStorage():storage;
  if(!store||typeof store.getItem!=='function'||typeof store.setItem!=='function')return {available:false,id:null};
  return {available:true,id:store.getItem(AUTO_RELOAD_STORAGE_KEY)||null};
 }catch{
  return {available:false,id:null};
 }
}

export function writeAttemptedAutoReload(id,storage){
 try{
  const store=storage===undefined?defaultSessionStorage():storage;
  if(!id||!store||typeof store.setItem!=='function')return false;
  store.setItem(AUTO_RELOAD_STORAGE_KEY,id);
  return true;
 }catch{
  return false;
 }
}

export function createAutoReload({
 onReload,
 isBlocked=()=>false,
 isEditing=({away}={})=>isEditableElement(typeof document!=='undefined'?document.activeElement:null,{allowComposer:!!away}),
 isFocused=()=>typeof document!=='undefined'&&typeof document.hasFocus==='function'?document.hasFocus():true,
 isVisible=()=>typeof document!=='undefined'?!document.hidden:true,
 hasSelection=()=>hasActiveSelection(),
 hasOpenDialog=()=>hasBlockingModal(),
 readAttempted=()=>readAttemptedAutoReload(),
 writeAttempted=id=>writeAttemptedAutoReload(id),
 now=Date.now,
 setTimer=setTimeout,
 clearTimer=clearTimeout,
 unfocusedDelayMs=AUTO_RELOAD_UNFOCUSED_MS,
 idleDelayMs=AUTO_RELOAD_IDLE_MS,
 blockedRecheckMs=AUTO_RELOAD_BLOCKED_RECHECK_MS,
}){
 let stopped=false,running=false,timer,target=null,failedId=null,generation=0;
 let lastActivityAt=now(),awaySince=null,targetAt=0;

 const isAway=()=>!isVisible()||!isFocused();
 const isGuardBlocked=away=>Boolean(isBlocked()||hasOpenDialog()||hasSelection()||isEditing({away}));
 const clear=()=>{clearTimer(timer);timer=undefined};
 const schedule=()=>{
  clear();
  if(stopped||running||!target||target.id===failedId)return;
  const current=now();
  const away=isAway();
  if(away){
   if(awaySince===null)awaySince=current;
   const readyAt=Math.max(awaySince,targetAt,lastActivityAt)+unfocusedDelayMs;
   timer=setTimer(attempt,Math.max(0,readyAt-current));
   return;
  }
  awaySince=null;
  const readyAt=Math.max(lastActivityAt,targetAt)+idleDelayMs;
  timer=setTimer(attempt,Math.max(0,readyAt-current));
 };
 async function attempt(){
  timer=undefined;
  if(stopped||running||!target||target.id===failedId)return;
  const away=isAway();
  if(isGuardBlocked(away)){
   timer=setTimer(attempt,blockedRecheckMs);
   return;
  }
  const currentTarget=target;
  const runGen=++generation;
  const isCancelled=()=>stopped||generation!==runGen||target?.id!==currentTarget.id;
  running=true;
  let succeeded=false;
  try{
   await onReload(currentTarget,{
    isCancelled,
    markAttempted:()=>{
     if(!writeAttempted(currentTarget.id))throw Error('Automatic reload marker could not be saved.');
    },
   });
   succeeded=true;
  }catch(error){
   if(error?.autoReloadDeferred){
    const current=now();
    if(isAway())awaySince=current;
    else lastActivityAt=current;
   }else{
    failedId=currentTarget.id;
   }
  }finally{
   running=false;
   if(succeeded)stopped=true;
   else if(!stopped)schedule();
  }
 }
 return {
  setTarget(next){
   const nextId=next?.id||null;
   if(target?.id===nextId)return;
   generation++;
   target=nextId?next:null;
   if(nextId){
    targetAt=now();
    const marker=readAttempted();
    if(!marker?.available||marker.id===nextId){
     failedId=nextId;
    }else if(failedId&&failedId!==nextId){
     failedId=null;
    }
    awaySince=isAway()?targetAt:null;
   }else{
    awaySince=null;
    failedId=null;
   }
   schedule();
  },
  activity(){
   generation++;
   lastActivityAt=now();
   if(!isAway())awaySince=null;
   schedule();
  },
  refresh(){
   const current=now();
   if(isAway()){
    if(awaySince===null)awaySince=current;
   }else{
    if(awaySince!==null){
     generation++;
     lastActivityAt=current;
    }
    awaySince=null;
   }
   schedule();
  },
  dispose(){stopped=true;generation++;clear()},
 };
}
