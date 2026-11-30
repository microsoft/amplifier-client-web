import React,{createContext,useCallback,useContext,useEffect,useRef,useState} from 'react';
import {Monitor,ChevronDown,ExternalLink,X,Square,Eye} from 'lucide-react';
import {settingsPatch} from './settings-navigation';
import './computers.css';

const Computers=createContext(null);
const empty={devices:[],selected:null,activity:{state:'idle'}};
const accessLabel=mode=>mode==='browser-only'?'Browser only':mode==='full-computer'?'Full computer use':'Access not confirmed';
const stateLabel=state=>state==='ready'?'Ready':state==='offline'?'Disconnected':'Some access needs setup';
const resultOf=receipt=>{
 if(!receipt||receipt.accepted===false)throw Error(receipt?.error?.message||receipt?.error||'The computer request could not be confirmed.');
 return receipt.result;
};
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
export function ComputersProvider({state,session,act,onShare,children}){
 const sid=session?.id||state.selectedSessionId||null;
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
 useEffect(()=>{generation.current++;setLoaded(null);setError('');setPending('');setDialog(null);setHandoff(null);refresh()},[sid]);
 useEffect(()=>{if(projection){generation.current++;setLoaded({sid,value:projection})}},[projection,sid]);
 useEffect(()=>{
  if(!dialog&&!['working','waiting','cancelling'].includes(report.activity?.state))return;
  const timer=setInterval(()=>{if(globalThis.document?.visibilityState!=='hidden')refresh()},3000);
  return()=>clearInterval(timer);
 },[dialog,report.activity?.state,refresh]);
 async function run(name,args={}){
  const current=binding.current,key=JSON.stringify([sid,name]);if(operations.current.get(key)?.binding===current)return null;
  const operation={binding:current};operations.current.set(key,operation);setPending(name);setError('');
  try{
   const value=await call(name,args);
   if(!mounted.current||binding.current!==current)return null;
   if(name==='connect'||name==='manage')setHandoff(value);
   await refresh();return value;
  }catch(e){if(mounted.current&&binding.current===current)setError(e.message);return null}
  finally{if(operations.current.get(key)===operation)operations.current.delete(key);if(mounted.current&&binding.current===current)setPending(value=>value===name?'':value)}
 }
 function show(kind){setError('');setHandoff(null);setDialog(kind)}
 return <Computers.Provider value={{report,error,pending,dialog,handoff,sid,call,run,refresh,show,close:()=>setDialog(null),setError,act,onShare,isPending:name=>operations.current.get(JSON.stringify([sid,name]))?.binding===binding.current}}>{children}</Computers.Provider>;
}

function Handoff({value}){
 const url=handoffURL(value?.url);
 if(!value||value.ready===true)return null;
 return <div className="a-computer-handoff" role="status">
  <p>{value.reason||value.error?.message||value.issues?.[0]?.message||(value.opened?'Amplifier Reach is open. This chat will update when it’s ready.':'Finish connecting in Amplifier Reach. This chat will update when it’s ready.')}</p>
  {url&&<a className="a-soft" href={url} target="_blank" rel="noopener noreferrer">Open Amplifier Reach <ExternalLink aria-hidden="true"/></a>}
 </div>;
}
function Feedback(){const c=useContext(Computers);return c.error?<div className="a-computer-error"><p role="alert">{c.error}</p><button type="button" className="a-link" onClick={c.refresh}>Refresh computer status</button></div>:null}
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
export function ComputerPicker(){
 const c=useContext(Computers);if(!c?.sid)return null;
 const selected=c.report.selected,device=c.report.devices?.find(row=>row.id===selected?.deviceId);
 return <button type="button" className="a-computer-picker" aria-haspopup="dialog" onClick={()=>c.show('pick')}><Monitor aria-hidden="true"/><span>{device?.name||'Computer'}{selected?.target?.title?' · '+selected.target.title:''}</span><ChevronDown aria-hidden="true"/></button>;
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
   <p>Use your signed-in browser or apps with Amplifier Reach.</p>
   <button type="button" className="a-primary" disabled={!!c.pending} onClick={async()=>{const value=await c.run('connect');if(value?.ready===true)c.close()}}>{c.pending==='connect'?'Checking Amplifier Reach…':'Connect with Amplifier Reach'}</button>
   <p className="a-caption">Existing access is reused. Amplifier Reach handles computer access, browser profiles and any remaining setup.</p>
   <Handoff value={c.handoff}/>
  </>:<>
   {(c.report.devices||[]).length===0&&<p>Connect a computer to use its browser or apps.</p>}
   {(c.report.devices||[]).map(device=><div key={device.id} className="a-computer-choice">
    <button type="button" className="a-computer-row" disabled={!!c.pending||device.state==='offline'} onClick={()=>select(device.id)}><Monitor aria-hidden="true"/><span><strong>{device.name}</strong><small>{stateLabel(device.state)} · {accessLabel(device.accessMode)}</small></span>{c.report.selected?.deviceId===device.id&&<span className="a-caption">Selected</span>}</button>
    {device.state!=='offline'&&<button type="button" className="a-link" aria-expanded={expanded===device.id} onClick={()=>setExpanded(expanded===device.id?null:device.id)}>Choose a window or tab</button>}
    {device.state!=='ready'&&<button type="button" className="a-link" disabled={!!c.pending} onClick={async()=>{c.show('connect');await c.run('connect',{deviceId:device.id})}}>{device.state==='offline'?'Connect':'Finish setup'}</button>}
    {expanded===device.id&&<Targets deviceId={device.id} onSelect={target=>select(device.id,target)}/>}
   </div>)}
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
export function ComputersSettings({state,session,act}){
 const c=useContext(Computers);
 if(!c)return <ComputersProvider state={state} session={session} act={act}><ComputersSettings/><ComputerDialogs/></ComputersProvider>;
 return <section className="a-computers-settings" aria-label="Computers">
  <p>Choose the computers Amplifier can use.</p>
  <button type="button" className="a-primary" onClick={()=>c.show('connect')}>Connect a computer</button>
  {!(c.report.devices||[]).length&&<p>No computers are connected yet.</p>}
  {(c.report.devices||[]).map(device=><div className="a-computer-setting" key={device.id}><div><h3>{device.name}</h3><p>{stateLabel(device.state)} · {accessLabel(device.accessMode)}</p>{device.state==='offline'&&<p className="a-caption">Reconnect when this computer is available.</p>}</div>
   {device.state!=='ready'&&<button type="button" className="a-soft" disabled={!!c.pending} onClick={async()=>{c.show('connect');await c.run('connect',{deviceId:device.id})}}>{device.state==='offline'?'Connect':'Finish setup'}</button>}
   <button type="button" className="a-soft" disabled={!!c.pending||!device.canManage} onClick={()=>c.run('manage',{deviceId:device.id,section:'settings'})}>Manage in Amplifier Reach <ExternalLink aria-hidden="true"/></button>
  </div>)}
  {!c.dialog&&<Handoff value={c.handoff}/>}<Feedback/>
 </section>;
}
