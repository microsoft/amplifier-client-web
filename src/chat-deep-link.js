// Opening a native notification is an explicit navigation in this browser only.
// Never accept commands, credentials, or an external redirect from the link.
import {settingsEntry} from './settings-navigation.js';

export function chatDeepLink(search) {
 const id=new URLSearchParams(search).get('chat');
 return id&&id.length<=200&&!/[\x00-\x1f\x7f]/.test(id)?id:null;
}

export function workspaceLinkTarget(search) {
 const query=new URLSearchParams(search);
 if(query.has('settings')){
  if(query.has('chat'))return null;
  const page=settingsEntry(search);
  return page?{kind:'settings',page}:null;
 }
 const id=chatDeepLink(search);
 return id?{kind:'chat',id}:null;
}

// The URL is the durable, client-local intent. Only the newest navigation matters;
// failures wait for an explicit retry, never a reconnect-driven execution replay.
// Chat and Settings share the one LaunchQueue consumer and pending intent.
export function createWorkspaceLinkReceiver({location,history,launchQueue,onChange=()=>{}}) {
 let select=null,intent=null,running=false,firstLaunch=true;
 const initialURL=location.href;
 function publish(){onChange(intent?{...intent.target,status:intent.status,error:intent.error}:null)}
 function writeTarget(target){
  const url=new URL(location.href);
  url.searchParams.delete('chat');url.searchParams.delete('settings');
  if(target?.kind==='chat')url.searchParams.set('chat',target.id);
  else if(target?.kind==='settings')url.searchParams.set('settings',target.page==='settings'?'':target.page);
  if(url.href!==location.href)history.replaceState(history.state,'',url);
 }
 function dismiss(){intent=null;writeTarget(null);publish()}
 async function drain(){
  if(running||!select)return;
  running=true;
  try{while(select&&intent?.status==='pending'){
   const current=intent;current.status='opening';publish();
   try{
    const result=await select(current.target,()=>intent===current);
    if(intent!==current)continue; // A newer link or user navigation superseded it.
    if(!result?.accepted)throw Error(result?.error||(current.target.kind==='settings'?'Settings could not be opened.':'The chat could not be opened.'));
    dismiss();
   }catch(error){
    if(intent!==current)continue;
    current.status='failed';current.error=error;publish();
   }
  }}finally{running=false}
 }
 function receive(targetURL){
  let url;try{url=new URL(targetURL,location.href)}catch{return}
  const target=workspaceLinkTarget(url.search);
  if(url.origin!==location.origin||url.pathname!==location.pathname||url.username||url.password||!target)return;
  if(intent?.target.kind===target.kind&&intent.target.id===target.id&&intent.target.page===target.page&&intent.status!=='failed')return;
  writeTarget(target);intent={target,status:'pending',error:null};publish();void drain();
 }
 receive(initialURL);
 launchQueue?.setConsumer?.(params=>{
  const duplicate=firstLaunch&&params.targetURL===initialURL;firstLaunch=false;
  if(params.targetURL&&!duplicate)receive(params.targetURL);
 });
 return {
  bind(callback){select=callback;void drain();return()=>{if(select===callback)select=null}},
  receive,dismiss,
  retry(){if(intent?.status==='failed'){intent.status='pending';intent.error=null;publish();void drain()}}
 };
}
