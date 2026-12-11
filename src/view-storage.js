// Private view recovery stays in the browser. Native code supplies only an
// opaque retained-view identity; it never receives these values or credentials.
import {nativeViewIdentity} from '../public/native-view-lifecycle.js';
export {nativeViewIdentity} from '../public/native-view-lifecycle.js';
const scopePattern=/^[a-f0-9]{64}$/;
const clientPattern=/^[A-Za-z0-9_-]{1,100}$/;

export function createViewStorage({browser=()=>globalThis.window,
 session=()=>globalThis.sessionStorage,persistent=()=>globalThis.localStorage}={}){
 let identity,scope=null,suspended=false;
 const failures=new Set();
 const native=()=>{
  const current=nativeViewIdentity(browser());
  if(identity===undefined)identity=current;
  if(identity?.id!==current?.id||identity?.origin!==current?.origin)throw Error('Native view changed.');
  return identity;
 };
 const bindingKey=()=>JSON.stringify(['amplifier.view.v1',native().id,'binding']);
 const checked=(kind,key,operation)=>{
  try{const result=operation();failures.delete(kind+key);if(kind==='write:')failures.delete('read:'+key);return result}
  catch(error){failures.add(kind+key);throw error}
 };
 const access=(kind,key,operation)=>{
  const current=native();
  // Retirement refuses later cleanup callbacks; it does not turn an expired
  // connection into a new failed save. Earlier genuine write failures stay kept.
  if(current&&(suspended||!scope))throw Error('Private view is not attached.');
  return checked(kind,key,()=>operation(current?persistent():session(),current?JSON.stringify(['amplifier.view.v1',identity.id,scope,key]):key));
 };
 const storage={
  getItem(key){return access('read:',key,(store,name)=>store.getItem(name))},
  setItem(key,value){return access('write:',key,(store,name)=>store.setItem(name,value))},
  removeItem(key){return access('write:',key,(store,name)=>store.removeItem(name))},
 };
 return {
  storage,
  identity:native,
  resume(){
   if(!native())return {resumeClientId:session().getItem('amplifier.clientId')||undefined};
   return checked('read:','binding',()=>{
    const saved=JSON.parse(persistent().getItem(bindingKey())||'null');
    return saved&&clientPattern.test(saved.clientId)&&scopePattern.test(saved.historyScope)
     ?{resumeClientId:saved.clientId,resumeHistoryScope:saved.historyScope}:{};
   });
  },
  bind(result){
   if(!native())return;
   if(!scopePattern.test(result?.historyScope)||!clientPattern.test(result?.clientId))throw Error('Private view attachment was not confirmed.');
   if(scope&&scope!==result.historyScope)throw Error('Private view sign-in changed.');
   scope=result.historyScope;suspended=false;
  },
  remember(clientId){
   if(!native()){storage.setItem('amplifier.clientId',clientId);return}
   if(suspended||!scope||!clientPattern.test(clientId))throw Error('Private view is not attached.');
   checked('write:','binding',()=>{
    persistent().setItem(bindingKey(),JSON.stringify({clientId,historyScope:scope}));
   });
  },
  suspend(){if(native())suspended=true},
  unsaved(){return [...failures].some(key=>key.startsWith('write:'))},
  attached(){try{return !!native()&&!!scope&&!suspended}catch{return false}},
  ready(){try{return !!native()&&!!scope&&!suspended&&!failures.size}catch{return false}},
 };
}

export const viewStorageOwner=createViewStorage();
export const viewStorage=viewStorageOwner.storage;
const flushers=new Set();
export function registerViewStorageFlush(flush){flushers.add(flush);return()=>flushers.delete(flush)}
export async function flushViewStorage(){await Promise.all([...flushers].map(flush=>Promise.resolve().then(flush)))}
// Helpers with an injected browser retain their ordinary test/browser boundary.
export function viewStorageFor(browser){
 return browser===globalThis?viewStorage:browser?.sessionStorage;
}
