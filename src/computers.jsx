import {viewStorage} from './view-storage.js';
import React,{createContext,useCallback,useContext,useEffect,useRef,useState} from 'react';
import {Monitor,ChevronDown,ExternalLink,X,Square,Eye} from 'lucide-react';
import {settingsPatch} from './settings-navigation';
import {authenticationBoundary} from './api';
import './computers.css';

const Computers=createContext(null);
const empty={devices:[],selected:null,activity:{state:'idle'}};
const accessLabel=mode=>mode==='browser-only'?'Browser only':mode==='full-computer'?'Full computer use':'Access not confirmed';
const stateLabel=state=>state==='ready'?'Ready':state==='offline'?'Disconnected':'Some access needs setup';
const resultOf=receipt=>{
 if(!receipt||receipt.accepted===false)throw Error(receipt?.error?.message||receipt?.error||'The computer request could not be confirmed.');
 return receipt.result;
};
const connectionPrefix='amplifier.computers.pending.v1:';
const connectionChanges=new EventTarget();
const identity=value=>typeof value==='string'&&value.length>0&&value.length<=512;
function connectionReference(key,account){
 try{
  const text=viewStorage.getItem(key);if(text===null)return null;
  if(text.length>4096)throw Error();
  const value=JSON.parse(text);
  if(!value||Object.keys(value).sort().join(',')!=='account,client,deviceId,host,id,sessionId,version'||value.version!==1||
    value.account!==account||!identity(value.account)||!identity(value.host)||!identity(value.client)||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value.id)||
    value.sessionId!==null&&!identity(value.sessionId)||value.deviceId!==null&&!identity(value.deviceId))throw Error();
  return value;
 }catch{return {unreadable:true}}
}
function clearConnection(key,account,reference){
 const saved=connectionReference(key,account);
 if(saved&&Object.keys(reference).some(field=>saved[field]!==reference[field]))throw Error('Another connection request needs its own result check.');
 viewStorage.removeItem(key);
 if(viewStorage.getItem(key)!==null)throw Error('Could not clear the saved connection request. Check its result again.');
 connectionChanges.dispatchEvent(new Event('change'));
}
function connectionResult(value,id){
 if(value?.request?.id!==id||!['running','completed','unknown'].includes(value.request.state))throw Error('The connection result could not be confirmed.');
 return value;
}
function connectionReceipt(receipt){
 if(receipt?.accepted!==true)throw Error('The connection receipt could not be confirmed.');
 return receipt.result;
}
function connectionAuthentication(account,host){
 const auth=authenticationBoundary();
 if(auth.baseline&&(auth.baseline.scope!==account||auth.baseline.host!==host)||auth.generation>0&&!auth.baseline)
  throw Error('Wait for Amplifier to confirm this signed-in connection before continuing.');
 return auth.generation;
}
export function handoffURL(value){
 if(typeof value!=='string')return null;
 try{const url=new URL(value);return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password?url.href:null}catch{return null}
}
export function previewImage(image){
 if(!image||!['image/png','image/jpeg','image/webp'].includes(image.mimeType)||typeof image.data!=='string'||image.data.length>16000000||!/^[A-Za-z0-9+/=\r\n]+$/.test(image.data))return null;
 return `data:${image.mimeType};base64,${image.data}`;
}
export function computerActivity(report){
 const device=report.devices?.find(row=>row.id===report.selected?.deviceId),activity=report.activity||{};
 if(device&&device.state==='offline')return `${device.name} is disconnected`;
 return activity.summary||({working:'Working on this computer',waiting:'Waiting while you use this computer',cancelling:'Interrupting…',interrupted:'Interrupted',completed:'Finished'}[activity.state])||'';
}

/** One conversation binding, not another device/controller implementation. */
export function ComputersProvider({state,session,act,onShare,integrated=false,children}){
 const client=state.client||{};
 return <BoundComputersProvider key={JSON.stringify([client.historyScope,client.hostInstanceId,client.id])}
  {...{state,session,act,onShare,integrated,children}} account={client.historyScope||''} host={client.hostInstanceId||''} client={client.id||''}/>;
}
function BoundComputersProvider({state,session,act,onShare,integrated,children,account,host,client}){
 const sid=session?.id||state.selectedSessionId||null;
 const sourceReady=identity(account)&&identity(host)&&identity(client),key=connectionPrefix+account;
 const [connection,setConnection]=useState(()=>sourceReady?connectionReference(key,account):null);
 const connectionOwner=useRef(connection),connecting=useRef(false);
 const binding=useRef({sid});if(binding.current.sid!==sid)binding.current={sid};
 const scope=useRef(sid);scope.current=sid;
 const generation=useRef(0),mounted=useRef(true),reading=useRef(null),operations=useRef(new Map());
 const [loaded,setLoaded]=useState(null),[error,setError]=useState(''),[pending,setPending]=useState('');
 const [dialog,setDialog]=useState(null),[handoff,setHandoff]=useState(null);
 const projection=state.computers?.sessionId===sid?state.computers:null;
 const report=loaded?.sid===sid?loaded.value:projection||empty;
 const call=useCallback(async(name,args={})=>resultOf(await act('computers.'+name,{...(sid?{sessionId:sid}:{}),...args},{propagateError:true})),[act,sid]);
 const refresh=useCallback(async()=>{
  if(reading.current?.binding===binding.current)return reading.current.promise;
  const epoch=generation.current;
  const promise=call('list').then(value=>{
   if(value?.sessionId!==sid)throw Error('The conversation changed. Refresh the computer list.');
   if(mounted.current&&scope.current===sid&&generation.current===epoch){setLoaded({sid,value:value||empty});setError('')}
   return value;
  }).catch(e=>{if(mounted.current&&scope.current===sid&&generation.current===epoch)setError(e.message);return null}).finally(()=>{if(reading.current?.promise===promise)reading.current=null});
  reading.current={sid,binding:binding.current,promise};return promise;
 },[call,sid]);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;generation.current++}},[]);
 useEffect(()=>{
  const sync=()=>{
   const value=sourceReady?connectionReference(key,account):null;
   if(connectionOwner.current&&!value){setError(error=>error?.connection?'':error);setHandoff(null)}
   connectionOwner.current=value;setConnection(value);
  };
  connectionChanges.addEventListener('change',sync);
  return()=>connectionChanges.removeEventListener('change',sync);
 },[key,account,sourceReady]);
 useEffect(()=>{generation.current++;setLoaded(null);setError('');setPending('');setDialog(null);setHandoff(null);refresh()},[sid]);
 useEffect(()=>{if(projection){generation.current++;setLoaded({sid,value:projection})}},[projection,sid]);
 useEffect(()=>{
  if(!dialog&&!['working','waiting','cancelling'].includes(report.activity?.state))return;
  const timer=setInterval(()=>{if(globalThis.document?.visibilityState!=='hidden')refresh()},3000);
  return()=>clearInterval(timer);
 },[dialog,report.activity?.state,refresh]);
 async function connect(args={}){
  if(connecting.current||!sourceReady)return null;
  const saved=connectionReference(key,account);
  if(saved){connectionOwner.current=saved;setConnection(saved);setDialog('connect');return null}
  const current=binding.current;
  let reference,auth;
  try{
   auth=connectionAuthentication(account,host);
   reference={version:1,id:crypto.randomUUID(),account,host,client,sessionId:sid,deviceId:args.deviceId||null};
   const text=JSON.stringify(reference);viewStorage.setItem(key,text);
   if(viewStorage.getItem(key)!==text)throw Error();
  }catch{setError('This browser could not safely keep track of the connection request. Nothing was submitted. Check that you are signed in and session storage is available.');return null}
  connecting.current=true;connectionOwner.current=reference;setConnection(reference);
  connectionChanges.dispatchEvent(new Event('change'));setPending('connect');setError('');setHandoff(null);
  try{
   const value=connectionResult(connectionReceipt(await act('computers.connect',{
    ...(reference.sessionId?{sessionId:reference.sessionId}:{}),...(reference.deviceId?{deviceId:reference.deviceId}:{})
   },{id:reference.id,propagateError:true})),reference.id);
   if(connectionAuthentication(account,host)!==auth)throw Error('The signed-in connection changed.');
   if(value.request.state==='completed')clearConnection(key,account,reference);
   if(!mounted.current||binding.current!==current)return null;
   setHandoff(value);await refresh();return value;
  }catch{if(mounted.current&&binding.current===current)setError({connection:true,message:'The connection result is unknown. Check the connection; setup will not be sent again.'});return null}
  finally{connecting.current=false;if(mounted.current&&binding.current===current)setPending('')}
 }
 async function checkConnection(){
  const reference=connectionOwner.current;
  if(connecting.current||!sourceReady||!reference||reference.unreadable)return null;
  const current=binding.current;let auth;
  try{auth=connectionAuthentication(account,host)}catch(e){setError(e.message);return null}
  connecting.current=true;setPending('connectionStatus');setError('');
  try{
   // The saved session, not the newly selected chat, owns the original request.
   const result=connectionReceipt(await act('computers.status',{requestId:reference.id,...(reference.sessionId?{sessionId:reference.sessionId}:{})},{propagateError:true}));
   const value=connectionResult(result?.connectionRequest,reference.id);
   if(connectionAuthentication(account,host)!==auth)throw Error('The signed-in connection changed.');
   if(value.request.state==='completed')clearConnection(key,account,reference);
   if(!mounted.current||binding.current!==current)return null;
   // Current readiness can recover without claiming an unknown attempt ended.
   const observation=result.connectionObservation;
   setHandoff(observation?.ready===true?observation:value);
   await refresh();return observation?.ready===true?observation:value;
  }catch{if(mounted.current&&binding.current===current)setError({connection:true,message:'Could not confirm the earlier connection request. Setup will not be sent again.'});return null}
  finally{connecting.current=false;if(mounted.current&&binding.current===current)setPending('')}
 }
 async function run(name,args={}){
  if(name==='connect')return connect(args);
  const current=binding.current,key=JSON.stringify([sid,name]);if(operations.current.get(key)?.binding===current)return null;
  const operation={binding:current};operations.current.set(key,operation);setPending(name);setError('');
  try{
   const value=await call(name,args);
   if(!mounted.current||binding.current!==current)return null;
   if(name==='manage')setHandoff(value);
   await refresh();return value;
  }catch(e){if(mounted.current&&binding.current===current)setError(e.message);return null}
  finally{if(operations.current.get(key)===operation)operations.current.delete(key);if(mounted.current&&binding.current===current)setPending(value=>value===name?'':value)}
 }
 function show(kind){setError('');setHandoff(null);setDialog(kind)}
 return <Computers.Provider value={{report,error,pending,dialog,handoff,sid,call,run,refresh,show,connection,sourceReady,checkConnection,close:()=>setDialog(null),setError,act,onShare,integrated:!!integrated,isPending:name=>operations.current.get(JSON.stringify([sid,name]))?.binding===binding.current}}>{children}</Computers.Provider>;
}

function Handoff({value,integrated=false}){
 const url=handoffURL(value?.url);
 if(!value||value.ready===true)return null;
 return <div className="a-computer-handoff" role="status">
  <p>{value.reason||value.error?.message||value.issues?.[0]?.message||(value.opened?(integrated?'Browser and computer setup is open. This chat will update when it’s ready.':'Amplifier Reach is open. This chat will update when it’s ready.'):(integrated?'Finish computer setup. This chat will update when it’s ready.':'Finish connecting in Amplifier Reach. This chat will update when it’s ready.'))}</p>
  {url&&<a className="a-soft" href={url} target="_blank" rel="noopener noreferrer">{integrated?'Open computer setup':'Open Amplifier Reach'} <ExternalLink aria-hidden="true"/></a>}
 </div>;
}
function Feedback(){const c=useContext(Computers);return c.error?<div className="a-computer-error"><p role="alert">{c.error.message||c.error}</p>{c.error.connection&&c.connection?!c.dialog&&!c.connection.unreadable&&<button type="button" className="a-link" disabled={!!c.pending} onClick={c.checkConnection}>Check connection</button>:<button type="button" className="a-link" onClick={c.refresh}>Refresh computer status</button>}</div>:null}
function Targets({deviceId,onSelect}){
 const c=useContext(Computers),[result,setResult]=useState(null),[error,setError]=useState('');
 useEffect(()=>{let active=true;setResult(null);setError('');c.call('targets',{deviceId}).then(value=>{if(active)setResult(value)}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[deviceId,c.call]);
 return <div className="a-computer-targets">
  {!result&&!error&&<p role="status">Finding windows and browsers…</p>}
  {error&&<p role="alert">{error}</p>}
  {result?.targets?.length===0&&<p>No windows or browsers are available yet. You can ask for a separate browser in chat.</p>}
  {result?.targets?.map((row,index)=><button type="button" className="a-computer-row" key={index} disabled={!!c.pending} onClick={()=>onSelect(row.target)}><span><strong>{row.label||row.target?.title||'Window'}</strong><small>{row.profile||row.kind}</small></span></button>)}
 </div>;
}
export function ComputerPicker({menu=false,onChoose}={}){
 const c=useContext(Computers);if(!c)return null;
 const devices=c.report.devices||[];
 if(menu){
  if(!devices.length)return <button type="button" className="a-composer-option" data-tooltip="off" aria-haspopup="dialog" onClick={()=>{onChoose?.();c.show('connect')}}><Monitor aria-hidden="true"/><span>Connect a computer…</span></button>;
  if(!c.sid)return <button type="button" className="a-composer-option" data-tooltip="off" disabled title="Available after this chat starts"><Monitor aria-hidden="true"/><span>Choose computer…</span></button>;
  return <button type="button" className="a-composer-option" data-tooltip="off" aria-haspopup="dialog" onClick={()=>{onChoose?.();c.show('pick')}}><Monitor aria-hidden="true"/><span>Choose computer…</span></button>;
 }
 if(!c.sid)return null;
 const selected=c.report.selected,device=devices.find(row=>row.id===selected?.deviceId);
 return <button type="button" className="a-computer-picker" aria-haspopup="dialog" onClick={()=>{onChoose?.();c.show('pick')}}><Monitor aria-hidden="true"/><span>{device?.name||'Computer'}{selected?.target?.title?' · '+selected.target.title:''}</span><ChevronDown aria-hidden="true"/></button>;
}
export function ComputerDialogs(){
 const c=useContext(Computers),node=useRef(null),origin=useRef(null),[expanded,setExpanded]=useState(null);
 useEffect(()=>{
  if(c?.dialog){if(!origin.current)origin.current=globalThis.document?.activeElement;node.current?.showModal?.()}
  else{node.current?.close?.();if(origin.current?.isConnected)origin.current.focus?.({preventScroll:true});origin.current=null;setExpanded(null)}
 },[c?.dialog]);
 if(!c?.dialog)return null;
 const connect=c.dialog==='connect';
 async function select(deviceId,target){if(await c.run('select',{deviceId,...(target?{target}:{})}))c.close()}
 return <dialog className="a-computer-dialog" ref={node} aria-labelledby="computer-dialog-title" onCancel={c.close} onClose={()=>{if(c.dialog)c.close()}}>
  <div className="a-computer-heading"><h2 id="computer-dialog-title">{connect?'Connect a computer':'Where should I work?'}</h2><button type="button" className="a-icon" aria-label="Close computer chooser" onClick={c.close}><X/></button></div>
  {connect?<>
   <p>{c.integrated?'Use your signed-in browser or apps on this computer.':'Use your signed-in browser or apps with Amplifier Reach.'}</p>
   <button type="button" className="a-primary" disabled={!!c.pending||!c.sourceReady||c.connection?.unreadable===true} onClick={async()=>{const value=c.connection?await c.checkConnection():await c.run('connect');if(value?.ready===true)c.close()}}>{c.pending==='connect'||c.pending==='connectionStatus'?(c.integrated?'Checking computer access…':'Checking Amplifier Reach…'):c.connection?'Check connection':(c.integrated?'Connect this computer':'Connect with Amplifier Reach')}</button>
   {c.connection?.unreadable?<p role="status">This browser cannot read its earlier connection request. Setup will not be repeated. You can still use a connected computer.</p>:c.connection&&!c.handoff?.ready?<p role="status">An earlier connection request needs its result checked before starting another. You can close this window and keep working.</p>:!c.sourceReady?<p role="status">Waiting for the signed-in app connection.</p>:null}
   <p className="a-caption">{c.integrated?'Amplifier reuses existing permissions and handles browser profiles and computer access setup.':'Existing access is reused. Amplifier Reach handles computer access, browser profiles and any remaining setup.'}</p>
   <Handoff value={c.handoff} integrated={c.integrated}/>
  </>:<>
   {(c.report.devices||[]).length===0&&<p>Connect a computer to use its browser or apps.</p>}
   {(c.report.devices||[]).map(device=>{const isSelected=c.report.selected?.deviceId===device.id&&!c.report.selected?.defaultResolved,isDefault=c.report.clientDefaultDeviceId===device.id;return <div key={device.id} className="a-computer-choice">
    <button type="button" className="a-computer-row" disabled={!!c.pending||device.state==='offline'} onClick={()=>select(device.id)}><Monitor aria-hidden="true"/><span><strong>{device.name}</strong><small>{stateLabel(device.state)} · {accessLabel(device.accessMode)}</small></span>{(isSelected||isDefault)&&<span className="a-caption">{isSelected&&isDefault?'Selected · Default for this browser':isSelected?'Selected':'Default for this browser'}</span>}</button>
    {device.state!=='offline'&&<button type="button" className="a-link" aria-expanded={expanded===device.id} onClick={()=>setExpanded(expanded===device.id?null:device.id)}>Choose a window or tab</button>}
    {device.state!=='ready'&&<button type="button" className="a-link" disabled={!!c.pending} onClick={async()=>{c.show('connect');await c.run('connect',{deviceId:device.id})}}>{device.state==='offline'?'Connect':'Finish setup'}</button>}
    {expanded===device.id&&<Targets deviceId={device.id} onSelect={target=>select(device.id,target)}/>}
   </div>})}
   <button type="button" className="a-soft" onClick={()=>c.show('connect')}>Connect a computer…</button>
  </>}
  {c.onShare&&c.sid&&<button type="button" className="a-link a-computer-share" onClick={()=>{c.onShare();c.close()}}>Share screen — view only</button>}
  <Feedback/>
  {!connect&&<button type="button" className="a-link" onClick={()=>{c.close();c.act('view.update',{patch:settingsPatch('computers')})}}>Manage computers</button>}
 </dialog>;
}
export function ComputerActivity(){
 const c=useContext(Computers),[preview,setPreview]=useState(null),[viewing,setViewing]=useState(false),version=useRef(0);
 const selected=c?.report.selected,identity=JSON.stringify([c?.sid,selected]);
 useEffect(()=>{version.current++;setPreview(null);setViewing(false);return()=>{version.current++}},[identity]);
 if(!c?.sid||!selected)return null;
 const text=computerActivity(c.report),activity=c.report.activity||{};
 async function capture(){const epoch=++version.current;setViewing(true);const result=await c.run('preview',{deviceId:selected.deviceId,...(selected.target?{target:selected.target}:{})});if(epoch===version.current)setPreview(result)}
 return <section className="a-computer-activity" aria-label="Computer activity">
  <div className="a-computer-heading"><p role="status">{text||'Computer ready'}</p><div>
   {selected.target&&<button type="button" className="a-link" disabled={!viewing&&c.isPending('preview')} onClick={()=>{if(viewing){version.current++;setViewing(false);setPreview(null)}else capture()}}><Eye aria-hidden="true"/>{viewing?'Close view':'View'}</button>}
   {activity.canInterrupt&&<button type="button" className="a-soft" disabled={c.isPending('interrupt')} onClick={()=>c.run('interrupt',{deviceId:selected.deviceId})}><Square aria-hidden="true"/>Interrupt</button>}
  </div></div>
  {viewing&&<div className="a-computer-preview">{previewImage(preview?.image)?<><img src={previewImage(preview.image)} alt="Snapshot of the selected window or browser"/><p className="a-caption">Snapshot{preview.capturedAt?' · '+new Date(preview.capturedAt*1000).toLocaleTimeString():''}. Closing this view leaves work running.</p></>:<p role="status">{c.isPending('preview')?'Capturing the selected window…':'No picture is available.'}</p>}<button type="button" className="a-link" disabled={c.isPending('preview')} onClick={capture}>Refresh picture</button></div>}
  <Feedback/>
 </section>;
}
export function ComputersSettings({state,session,act,integrated=false}){
 const c=useContext(Computers);
 if(!c)return <ComputersProvider state={state} session={session} act={act} integrated={integrated}><ComputersSettings integrated={integrated}/><ComputerDialogs/></ComputersProvider>;
 return <section className="a-computers-settings" aria-label="Computers">
  {integrated&&<h4>Screen & apps</h4>}
  <p>{integrated?"Let Amplifier use a computer’s browser or desktop. This does not change where your chats live.":"Choose the computers Amplifier can use."}</p>
  <button type="button" className="a-primary" onClick={()=>c.show('connect')}>{integrated?'Set up computer access…':'Connect a computer'}</button>
  {!(c.report.devices||[]).length&&<p>No computers are connected yet.</p>}
  {(c.report.devices||[]).map(device=>{const isDefault=c.report.clientDefaultDeviceId===device.id;return <div className="a-computer-setting" key={device.id}><div><h3>{device.name}</h3><p>{integrated?(device.state==='ready'?'Computer access ready':device.state==='offline'?'Computer access unavailable':'Computer access needs setup'):stateLabel(device.state)} · {accessLabel(device.accessMode)}</p>{isDefault&&<p className="a-caption">Default for this browser</p>}{device.state==='offline'&&<p className="a-caption">Reconnect when this computer is available.</p>}</div>
   <div className="a-computer-setting-actions">
    <button type="button" className="a-soft" aria-pressed={isDefault} disabled={!!c.pending||(!isDefault&&device.state==='offline')} onClick={()=>c.run('setClientDefault',{deviceId:isDefault?null:device.id})}>{isDefault?'Clear browser default':'Use as default for this browser'}</button>
    {device.state!=='ready'&&<button type="button" className="a-soft" disabled={!!c.pending} onClick={async()=>{c.show('connect');await c.run('connect',{deviceId:device.id})}}>{device.state==='offline'?'Connect':'Finish setup'}</button>}
    {(!integrated||device.canManage)&&<button type="button" className="a-soft" disabled={!!c.pending||!device.canManage} onClick={()=>c.run('manage',{deviceId:device.id,section:'settings'})}>{integrated?'Manage access':'Manage in Amplifier Reach'} <ExternalLink aria-hidden="true"/></button>}
   </div>
  </div>})}
  {!c.dialog&&<Handoff value={c.handoff} integrated={integrated||c.integrated}/>}<Feedback/>
 </section>;
}
