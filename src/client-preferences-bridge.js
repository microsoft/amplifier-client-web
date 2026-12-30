import {RETURN_KEY_STORAGE} from './composer-return.js';
import {READING_RETURN_STORAGE,SEND_SCROLL_STORAGE} from './chat-reading.js';
import {CHAT_LAYOUT_STORAGE,DEFAULT_CHAT_LAYOUT,layoutPreferences} from './chat-layout.js';
import {DICTATION_KEY} from './dictation.js';

export const DICTATION_PREFERENCE_EVENT='dictation-preference';
const LAYOUT_FIELDS=Object.freeze({
 chatWidth:'widthMode',
 chatWidthPercent:'percentage',
 chatWidthPixels:'width',
 navigationStarts:'navigation',
 canvasStarts:'canvas',
});

// Exact mirror of amplifier_web/client_preferences.py PREFERENCE_SPECS.
export const CLIENT_PREFERENCE_SPECS=Object.freeze({
 enterReturnKey:Object.freeze({
  storageKey:RETURN_KEY_STORAGE,
  type:'enum',
  values:Object.freeze(['automatic','newline','send']),
  default:'automatic',
 }),
 sendScrollBehavior:Object.freeze({
  storageKey:SEND_SCROLL_STORAGE,
  type:'enum',
  values:Object.freeze(['pin','follow']),
  default:'pin',
 }),
 chatWidth:Object.freeze({
  storageKey:CHAT_LAYOUT_STORAGE,
  storageField:'widthMode',
  type:'enum',
  values:Object.freeze(['fixed','percentage','full']),
  default:'fixed',
 }),
 chatWidthPercent:Object.freeze({
  storageKey:CHAT_LAYOUT_STORAGE,
  storageField:'percentage',
  type:'integer',
  minimum:50,
  maximum:100,
  default:100,
 }),
 chatWidthPixels:Object.freeze({
  storageKey:CHAT_LAYOUT_STORAGE,
  storageField:'width',
  type:'integer',
  minimum:480,
  maximum:2400,
  default:960,
 }),
 navigationStarts:Object.freeze({
  storageKey:CHAT_LAYOUT_STORAGE,
  storageField:'navigation',
  type:'enum',
  values:Object.freeze(['layout','open','closed']),
  default:'layout',
 }),
 canvasStarts:Object.freeze({
  storageKey:CHAT_LAYOUT_STORAGE,
  storageField:'canvas',
  type:'enum',
  values:Object.freeze(['layout','open','closed']),
  default:'layout',
 }),
 dictationVisibility:Object.freeze({
  storageKey:DICTATION_KEY,
  type:'enum',
  values:Object.freeze(['auto','show','hide']),
  default:'auto',
 }),
});

export const CLIENT_PREFERENCE_KEYS=Object.freeze(Object.keys(CLIENT_PREFERENCE_SPECS));
export const CLIENT_PREFERENCE_STORAGE_KEYS=Object.freeze([
 RETURN_KEY_STORAGE,
 SEND_SCROLL_STORAGE,
 CHAT_LAYOUT_STORAGE,
 DICTATION_KEY,
]);
const WATCHED_STORAGE_KEYS=new Set([...CLIENT_PREFERENCE_STORAGE_KEYS,READING_RETURN_STORAGE]);

function plainObject(value){
 return value!==null&&typeof value==='object'&&!Array.isArray(value)&&
  (Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);
}

function errorText(error,fallback){
 const text=typeof error?.message==='string'&&error.message.trim()?error.message.trim():fallback;
 return text.slice(0,400);
}

function fingerprint(text){
 let h1=0x811c9dc5,h2=0x9e3779b9;
 for(let i=0;i<text.length;i++){
  const code=text.charCodeAt(i);
  h1=Math.imul(h1^code,0x01000193)>>>0;
  h2=Math.imul(h2^(code+i),0x85ebca6b)>>>0;
 }
 return 'v1:'+h1.toString(16).padStart(8,'0')+h2.toString(16).padStart(8,'0');
}

function valuesEqual(left,right){
 if(!plainObject(left)||!plainObject(right))return false;
 return CLIENT_PREFERENCE_KEYS.every(key=>Object.is(left[key],right[key]));
}

export function validateClientPreferencePatch(patch,{requireNonempty=true}={}){
 if(!plainObject(patch))throw Error('Browser preference patch must be an object.');
 const keys=Object.keys(patch);
 if(requireNonempty&&!keys.length)throw Error('Choose at least one browser preference to update.');
 const unknown=keys.filter(key=>!Object.hasOwn(CLIENT_PREFERENCE_SPECS,key)).sort();
 if(unknown.length)throw Error(`Unknown browser preference key(s): ${unknown.join(', ')}.`);
 const validated={};
 for(const key of keys){
  const spec=CLIENT_PREFERENCE_SPECS[key],value=patch[key];
  if(spec.type==='enum'){
   if(typeof value!=='string'||!spec.values.includes(value))
    throw Error(`Preference "${key}" must be one of: ${spec.values.join(', ')}.`);
  }else if(spec.type==='integer'){
   if(typeof value!=='number'||!Number.isInteger(value)||value<spec.minimum||value>spec.maximum)
    throw Error(`Preference "${key}" must be an integer between ${spec.minimum} and ${spec.maximum}.`);
  }
  validated[key]=value;
 }
 return validated;
}

function requireReadableStorage(storage){
 if(!storage||typeof storage.getItem!=='function')throw Error('Browser local storage is unavailable.');
 return storage;
}

function requireWritableStorage(storage){
 requireReadableStorage(storage);
 if(typeof storage.setItem!=='function')throw Error('Browser local storage is unavailable.');
 return storage;
}

function parseLayout(raw){
 if(raw===null)return {...DEFAULT_CHAT_LAYOUT};
 try{return layoutPreferences(JSON.parse(raw))}catch{return {...DEFAULT_CHAT_LAYOUT}}
}

export function readClientPreferences(storage){
 const target=requireReadableStorage(storage);
 let rawReturn,rawSendScroll,rawLegacyReturn=null,rawLayout,rawDictation;
 try{
  rawReturn=target.getItem(RETURN_KEY_STORAGE);
  rawSendScroll=target.getItem(SEND_SCROLL_STORAGE);
  if(rawSendScroll===null)rawLegacyReturn=target.getItem(READING_RETURN_STORAGE);
  rawLayout=target.getItem(CHAT_LAYOUT_STORAGE);
  rawDictation=target.getItem(DICTATION_KEY);
 }catch(error){
  throw Error(errorText(error,'Browser local storage is unavailable.'));
 }
 const enterReturnKey=CLIENT_PREFERENCE_SPECS.enterReturnKey.values.includes(rawReturn)?rawReturn:'automatic';
 const sendScrollBehavior=rawSendScroll!==null
  ?(rawSendScroll==='follow'?'follow':'pin')
  :(rawLegacyReturn==='follow'?'follow':'pin');
 const layout=parseLayout(rawLayout);
 const dictationVisibility=rawDictation==='show'||rawDictation==='hide'?rawDictation:'auto';
 const values={
  enterReturnKey,
  sendScrollBehavior,
  chatWidth:layout.widthMode,
  chatWidthPercent:layout.percentage,
  chatWidthPixels:layout.width,
  navigationStarts:layout.navigation,
  canvasStarts:layout.canvas,
  dictationVisibility,
 };
 const storageVersion=fingerprint(JSON.stringify([
  rawReturn,
  rawSendScroll,
  rawSendScroll===null?rawLegacyReturn:null,
  rawLayout,
  rawDictation,
 ]));
 return {values,storageVersion};
}

export function applyClientPreferencePatch(storage,patch){
 const validated=validateClientPreferencePatch(patch,{requireNonempty:true});
 const target=requireWritableStorage(storage);
 const writes=[];
 const touchedKeys=[];
 if(Object.hasOwn(validated,'enterReturnKey')){
  writes.push([RETURN_KEY_STORAGE,validated.enterReturnKey]);
  touchedKeys.push(RETURN_KEY_STORAGE);
 }
 if(Object.hasOwn(validated,'sendScrollBehavior')){
  writes.push([SEND_SCROLL_STORAGE,validated.sendScrollBehavior]);
  touchedKeys.push(SEND_SCROLL_STORAGE);
 }
 const layoutPatch={};
 for(const [prefKey,layoutField] of Object.entries(LAYOUT_FIELDS)){
  if(Object.hasOwn(validated,prefKey))layoutPatch[layoutField]=validated[prefKey];
 }
 if(Object.keys(layoutPatch).length){
  let rawLayout;
  try{rawLayout=target.getItem(CHAT_LAYOUT_STORAGE)}catch(error){
   throw Error(errorText(error,'Browser local storage is unavailable.'));
  }
  const nextLayout={...parseLayout(rawLayout),...layoutPatch};
  const encoded=JSON.stringify(layoutPreferences(nextLayout));
  writes.push([CHAT_LAYOUT_STORAGE,encoded]);
  touchedKeys.push(CHAT_LAYOUT_STORAGE);
 }
 if(Object.hasOwn(validated,'dictationVisibility')){
  writes.push([DICTATION_KEY,validated.dictationVisibility]);
  touchedKeys.push(DICTATION_KEY);
 }

 const applied=[];
 try{
  for(const [key,encoded] of writes){
   const previous=target.getItem(key);
   applied.push([key,previous]);
   target.setItem(key,encoded);
   if(target.getItem(key)!==encoded)throw Error('Browser local storage did not confirm saving the preference.');
  }
  const after=readClientPreferences(target);
  for(const [key,expected] of Object.entries(validated)){
   if(!Object.is(after.values[key],expected))
    throw Error(`Browser local storage did not confirm "${key}".`);
  }
  return {values:after.values,storageVersion:after.storageVersion,touchedKeys};
 }catch(error){
  for(let i=applied.length-1;i>=0;i--){
   const [key,previous]=applied[i];
   try{
    if(previous===null)target.removeItem?.(key);
    else target.setItem(key,previous);
   }catch{}
  }
  throw Error(errorText(error,'Browser local storage could not save the preference update.'));
 }
}

export function createClientPreferencesBridge({
 clientId,
 dispatch,
 storage=()=>globalThis.localStorage,
 eventTarget=()=>globalThis.window,
 stores=[],
 onStatus=()=>{},
}={}){
 let invoke=dispatch;
 let connected=false;
 let documentGeneration=null;
 let localRevision=0;
 let latestSnapshot=null;
 let lastReported=null;
 let observeSeq=0;
 let syncingFromBridge=false;
 let tail=Promise.resolve();
 let detachListeners=null;
 const handledCommands=new Set();
 let currentStatus={status:'idle'};

 const setStatus=value=>{
  currentStatus=value;
  try{onStatus(value)}catch{}
 };
 const storageValue=()=>typeof storage==='function'?storage():storage;
 const targetValue=()=>typeof eventTarget==='function'?eventTarget():eventTarget;
 const enqueue=operation=>{
  const task=tail.catch(()=>{}).then(operation);
  tail=task.catch(()=>{});
  return task;
 };
 const nextRevision=()=>{
  const serverRev=latestSnapshot?.generation===documentGeneration&&Number.isSafeInteger(latestSnapshot?.revision)
   ?latestSnapshot.revision:0;
  localRevision=Math.max(localRevision,serverRev)+1;
  return localRevision;
 };
 const rememberHandled=id=>{
  handledCommands.add(id);
  while(handledCommands.size>200)handledCommands.delete(handledCommands.values().next().value);
 };

 async function sendReport(args){
  if(typeof invoke!=='function')throw Error('Browser preference reporting is unavailable.');
  const receipt=await invoke('client.preferences.report',args);
  if(receipt?.accepted!==true)throw Error(receipt?.error||'Browser preference report was not accepted.');
  return receipt.result||{};
 }

 function notifyLiveStores(touchedKeys){
  syncingFromBridge=true;
  try{
   for(const store of stores){
    try{store?.refresh?.()}catch{}
   }
   if(!touchedKeys||touchedKeys.includes(DICTATION_KEY)){
    const target=targetValue();
    if(typeof target?.dispatchEvent==='function'){
     try{target.dispatchEvent(new Event(DICTATION_PREFERENCE_EVENT))}catch{}
    }
   }
  }finally{
   syncingFromBridge=false;
  }
 }

 async function reportCurrent({force=false,forSeq=null}={}){
  if(!connected||documentGeneration===null)return;
  if(forSeq!==null&&lastReported&&forSeq<=lastReported.atSeq)return;
  const generation=documentGeneration;
  let actual;
  try{
   actual=readClientPreferences(storageValue());
  }catch(error){
   const message=errorText(error,'Browser local storage is unavailable.');
   if(!force&&lastReported?.status==='failed'&&lastReported.generation===generation&&lastReported.error===message)
    return;
   const revision=nextRevision();
   const atSeq=observeSeq;
   try{
    await sendReport({
     clientId,
     generation,
     revision,
     storageVersion:null,
     values:{},
     status:'failed',
     error:message,
    });
    lastReported={status:'failed',generation,revision,storageVersion:null,values:null,error:message,atSeq};
    setStatus({status:'failed',generation,revision,error:message});
   }catch(reportError){
    setStatus({status:'failed',generation,revision,error:errorText(reportError,message)});
   }
   return;
  }

  const hostSynced=latestSnapshot?.reported===true&&
   latestSnapshot.generation===generation&&
   latestSnapshot.storageVersion===actual.storageVersion&&
   valuesEqual(latestSnapshot.values,actual.values);
  const alreadyReported=lastReported?.status==='ready'&&
   lastReported.generation===generation&&
   lastReported.storageVersion===actual.storageVersion&&
   valuesEqual(lastReported.values,actual.values);
  if(!force&&(alreadyReported||hostSynced)){
   if(hostSynced&&!alreadyReported){
    lastReported={status:'ready',generation,revision:latestSnapshot.revision,storageVersion:actual.storageVersion,values:{...actual.values},error:null,atSeq:observeSeq};
   }
   return;
  }

  const revision=nextRevision();
  const atSeq=observeSeq;
  try{
   await sendReport({
    clientId,
    generation,
    revision,
    storageVersion:actual.storageVersion,
    values:{...actual.values},
    status:'ready',
   });
   lastReported={status:'ready',generation,revision,storageVersion:actual.storageVersion,values:{...actual.values},error:null,atSeq};
   setStatus({status:'ready',generation,revision,storageVersion:actual.storageVersion,values:{...actual.values}});
  }catch(reportError){
   setStatus({status:'failed',generation,revision,error:errorText(reportError,'Could not report browser preferences.')});
  }
 }

 async function failCommand(command,error,observed=null){
  const generation=documentGeneration;
  const message=errorText(error,'The browser refused to store the preference update.');
  let current=observed;
  if(!current){
   try{current=readClientPreferences(storageValue())}catch{current={values:{},storageVersion:null}}
  }
  const revision=nextRevision();
  try{
   await sendReport({
    clientId,
    generation,
    revision,
    storageVersion:current.storageVersion,
    values:current.values?{...current.values}:{},
    commandId:command.id,
    status:'failed',
    error:message,
   });
   setStatus({status:'failed',commandId:command.id,generation,revision,error:message});
  }catch(reportError){
   setStatus({status:'failed',commandId:command.id,generation,revision,error:errorText(reportError,message)});
  }
 }

 async function processCommand(command){
  if(!connected||documentGeneration===null)return;
  if(!plainObject(command)||typeof command.id!=='string'||!command.id)return;
  if(command.clientId!==clientId)return;
  if(command.generation!==documentGeneration)return;
  if(handledCommands.has(command.id))return;
  rememberHandled(command.id);

  let validated;
  try{
   validated=validateClientPreferencePatch(command.patch,{requireNonempty:true});
  }catch(error){
   await failCommand(command,error);
   return;
  }

  let current;
  try{
   current=readClientPreferences(storageValue());
  }catch(error){
   await failCommand(command,error,{values:{},storageVersion:null});
   return;
  }

  if(typeof command.expectedStorageVersion==='string'&&current.storageVersion!==command.expectedStorageVersion){
   await failCommand(command,Error('Browser local storage changed before this update could be applied.'),current);
   return;
  }

  let applied;
  try{
   applied=applyClientPreferencePatch(storageValue(),validated);
  }catch(error){
   await failCommand(command,error);
   return;
  }

  notifyLiveStores(applied.touchedKeys);

  const generation=documentGeneration;
  const revision=nextRevision();
  const atSeq=observeSeq;
  try{
   await sendReport({
    clientId,
    generation,
    revision,
    storageVersion:applied.storageVersion,
    values:{...applied.values},
    commandId:command.id,
    status:'stored',
   });
   lastReported={status:'ready',generation,revision,storageVersion:applied.storageVersion,values:{...applied.values},error:null,atSeq};
   setStatus({status:'stored',commandId:command.id,generation,revision,storageVersion:applied.storageVersion,values:{...applied.values}});
  }catch(reportError){
   setStatus({status:'failed',commandId:command.id,generation,revision,error:errorText(reportError,'Could not acknowledge browser preference update.')});
  }
 }

 function scheduleLocalSync(){
  if(!connected||syncingFromBridge)return;
  void enqueue(()=>reportCurrent({force:false}));
 }

 function attachListeners(){
  if(detachListeners)return;
  const cleanups=[];
  const target=targetValue();
  if(target?.addEventListener){
   const onStorage=event=>{
    if(event?.key===null||event?.key===undefined||WATCHED_STORAGE_KEYS.has(event.key))scheduleLocalSync();
   };
   const onDictation=()=>scheduleLocalSync();
   target.addEventListener('storage',onStorage);
   target.addEventListener(DICTATION_PREFERENCE_EVENT,onDictation);
   cleanups.push(()=>{
    target.removeEventListener('storage',onStorage);
    target.removeEventListener(DICTATION_PREFERENCE_EVENT,onDictation);
   });
  }
  for(const store of stores){
   if(typeof store?.subscribe==='function'){
    const unsub=store.subscribe(()=>scheduleLocalSync());
    if(typeof unsub==='function')cleanups.push(unsub);
   }
  }
  detachListeners=()=>{
   for(const cleanup of cleanups){try{cleanup()}catch{}}
   detachListeners=null;
  };
 }

 function disconnect(){
  if(!connected&&!detachListeners)return;
  connected=false;
  detachListeners?.();
  setStatus({status:'disconnected'});
 }

 function observe(snapshot,{connected:available=true}={}){
  if(!available||!plainObject(snapshot)||snapshot.clientId!==clientId){
   disconnect();
   return Promise.resolve();
  }
  const seq=++observeSeq;
  const reconnected=!connected;
  const serverGen=Number.isSafeInteger(snapshot.generation)&&snapshot.generation>=0?snapshot.generation:0;
  if(documentGeneration===null||serverGen>documentGeneration){
   documentGeneration=Math.max(1,serverGen+1);
   localRevision=0;
   lastReported=null;
  }
  connected=true;
  latestSnapshot=snapshot;
  attachListeners();

  const command=snapshot.command;
  const hasActionableCommand=plainObject(command)&&
   typeof command.id==='string'&&!!command.id&&
   command.clientId===clientId&&
   command.generation===documentGeneration&&
   !handledCommands.has(command.id);

  const serverAheadOrEqual=!Number.isSafeInteger(snapshot.revision)||snapshot.revision>=localRevision;
  const hostReset=serverGen!==documentGeneration;
  const hostUnreported=!snapshot.reported&&(hostReset||!lastReported||(lastReported.status==='ready'&&serverAheadOrEqual));
  const hostDrifted=snapshot.reported===true&&!hostReset&&serverAheadOrEqual&&(
   !lastReported||
   lastReported.status!=='ready'||
   snapshot.storageVersion!==lastReported.storageVersion||
   !valuesEqual(snapshot.values,lastReported.values)
  );
  const needsSync=reconnected||hostReset||hostUnreported||hostDrifted;

  return enqueue(async()=>{
   if(!connected)return;
   if(hasActionableCommand){
    await processCommand(command);
    return;
   }
   if(needsSync)await reportCurrent({force:hostReset||hostUnreported,forSeq:seq});
  });
 }

 function reconcile(){
  return enqueue(()=>reportCurrent({force:true}));
 }

 return {
  setDispatch(value){invoke=value},
  observe,
  disconnect,
  reconcile,
  getStatus:()=>currentStatus,
  getSnapshot:()=>({
   clientId,
   connected,
   generation:documentGeneration,
   revision:localRevision,
   lastReported:lastReported?{...lastReported,values:lastReported.values?{...lastReported.values}:null}:null,
  }),
 };
}
