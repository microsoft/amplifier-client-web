import React,{useEffect,useRef,useState} from 'react';
import {clientUrl} from './api';

const nonEmpty=value=>typeof value==='string'&&!!value.trim();

function safeHttpsRedirect(rawUrl){
 if(!nonEmpty(rawUrl))return null;
 try{
  const parsed=new URL(rawUrl);
  if(parsed.protocol!=='https:')return null;
  if(parsed.username||parsed.password)return null;
  return {origin:parsed.origin,href:parsed.href};
 }catch{return null}
}

function formatAuthority(host,port,scheme='http'){
 if(!nonEmpty(host)||!Number.isInteger(port))return '';
 const authority=host==='::1'?`[::1]:${port}`:`${host}:${port}`;
 return `${scheme==='https'?'https':'http'}://${authority}`;
}

export function SetupProxyViewer({canvas,act,dispatch}){
 const proxy=canvas?.setupProxy&&typeof canvas.setupProxy==='object'?canvas.setupProxy:null;
 const requestId=nonEmpty(proxy?.requestId)?proxy.requestId.trim():'';
 const sessionId=nonEmpty(canvas?.sessionId)?canvas.sessionId.trim():'';
 const state=nonEmpty(proxy?.state)?proxy.state:'unavailable';
 const active=state==='active'&&!!requestId;
 const frameRef=useRef(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [redirect,setRedirect]=useState(null);
 const invoke=dispatch||act;

 useEffect(()=>{
  setRedirect(null);setError('');setNotice('');
 },[requestId]);

 useEffect(()=>{
  if(!active||typeof window==='undefined')return undefined;
  const onMessage=event=>{
   if(!frameRef.current||event.source!==frameRef.current.contentWindow)return;
   const data=event.data;
   if(!data||data.type!=='setup-proxy-redirect'||data.requestId!==requestId)return;
   const safe=safeHttpsRedirect(data.url);
   if(safe)setRedirect(safe);
   else setRedirect({origin:nonEmpty(data.origin)?data.origin:'external destination',href:null});
  };
  window.addEventListener('message',onMessage);
  return()=>window.removeEventListener('message',onMessage);
 },[active,requestId]);

 const keepOpen=async()=>{
  if(!active||busy||!invoke)return;
  setBusy(true);setError('');setNotice('');
  try{
   const res=await invoke('setupProxy.keepOpen',{...(sessionId?{sessionId}:{}),requestId});
   if(res?.accepted!==true)throw Error(res?.error||'Could not extend setup session.');
   setNotice('Session extended by 15 minutes.');
  }catch(e){setError(e.message)}
  finally{setBusy(false)}
 };

 const endSetup=async()=>{
  if(!requestId||busy||!invoke)return;
  setBusy(true);setError('');setNotice('');
  try{
   const res=await invoke('setupProxy.end',{...(sessionId?{sessionId}:{}),requestId});
   if(res?.accepted!==true)throw Error(res?.error||'Could not end setup session.');
   setNotice('Setup session ended.');
  }catch(e){setError(e.message)}
  finally{setBusy(false)}
 };

 const authority=formatAuthority(proxy?.targetHost,proxy?.targetPort,proxy?.scheme);
 const expiresLabel=typeof proxy?.expiresAt==='number'&&Number.isFinite(proxy.expiresAt)
  ?new Date(proxy.expiresAt*1000).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):'';
 const rawFramePath=active?`/api/setup-proxy/${encodeURIComponent(requestId)}/frame`:'';
 const frameUrl=rawFramePath?(typeof location==='undefined'?rawFramePath:clientUrl(rawFramePath)):'';

 return <section className="a-setup-proxy-viewer" data-part="setup-proxy-viewer" data-setup-proxy-state={state}
  style={{display:'flex',flexDirection:'column',flex:1,minHeight:0,width:'100%',height:'100%'}}>
  <header className="a-setup-proxy-banner" data-part="setup-proxy-banner" role="region" aria-label="Local setup page banner"
   style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:'8px',padding:'10px 14px',borderBottom:'1px solid var(--a-line, #d0d7de)',background:'var(--a-surface-subtle, #f6f8fa)'}}>
   <strong data-part="setup-proxy-trust-badge">Local setup page — not Amplifier</strong>
   {authority&&<span className="a-caption">{authority}{nonEmpty(proxy?.initialPath)?proxy.initialPath:''}</span>}
   {nonEmpty(proxy?.listenerProcess)&&<span className="a-caption">Process: {proxy.listenerProcess}</span>}
   {active&&expiresLabel&&<span className="a-caption">Expires {expiresLabel}</span>}
   <div style={{marginLeft:'auto',display:'flex',gap:'8px',alignItems:'center'}}>
    {active&&<button type="button" className="a-soft" data-action="setupProxy.keepOpen" disabled={busy} onClick={keepOpen}>Keep open</button>}
    {active&&<button type="button" className="a-primary" data-action="setupProxy.end" disabled={busy} onClick={endSetup}>End setup</button>}
   </div>
  </header>
  {redirect&&<div className="a-setup-proxy-redirect" data-part="setup-proxy-redirect" role="status"
   style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:'10px',padding:'10px 14px',borderBottom:'1px solid var(--a-line, #d0d7de)'}}>
   <span>This local setup page wants to continue at <strong>{redirect.origin}</strong>.</span>
   {redirect.href
    ?<a className="a-primary" href={redirect.href} target="_blank" rel="noopener noreferrer" data-part="setup-proxy-continue-link">Continue at {redirect.origin}</a>
    :<span className="a-caption">Blocked non-HTTPS destination.</span>}
   <button type="button" className="a-link" onClick={()=>setRedirect(null)}>Dismiss</button>
  </div>}
  {notice&&<p role="status" style={{margin:0,padding:'8px 14px'}}>{notice}</p>}
  {error&&<p role="alert" style={{margin:0,padding:'8px 14px'}}>{error}</p>}
  {active
   ?<iframe ref={frameRef} className="a-setup-proxy-frame" data-part="setup-proxy-frame"
     title="Local setup page — not Amplifier" src={frameUrl}
     style={{flex:1,width:'100%',minHeight:'420px',border:0,background:'#fff'}}/>
   :<div className="a-setup-proxy-ended" data-part="setup-proxy-ended" role="status" style={{padding:'20px 16px'}}>
     <p><strong>{state==='ended'?'Setup session ended.':state==='expired'?'Setup session expired.':state==='declined'?'Setup session was declined.':'Local setup page is unavailable.'}</strong></p>
     <p className="a-caption">The temporary proxy session and its private cookie jar have been destroyed. Request a new setup preview if you need to open this page again.</p>
    </div>}
 </section>;
}
