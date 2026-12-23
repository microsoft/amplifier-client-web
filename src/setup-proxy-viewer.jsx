import React,{useEffect,useRef,useState} from 'react';
import {clientUrl} from './api';

const nonEmpty=value=>typeof value==='string'&&!!value.trim();
const VALID_REDACTED_PATH=/^\/[A-Za-z0-9._~/%:+=-]*$/;

export function isValidRedactedPath(value){
 return typeof value==='string'&&value.startsWith('/')&&!value.startsWith('//')
  &&!value.includes('..')&&!/%2e/i.test(value)&&VALID_REDACTED_PATH.test(value);
}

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
 if((host!=='127.0.0.1'&&host!=='::1')||!Number.isInteger(port)||port<1||port>65535)return '';
 const authority=host==='::1'?`[::1]:${port}`:`${host}:${port}`;
 return `${scheme==='https'?'https':'http'}://${authority}`;
}

export function SetupProxyViewer({canvas,act,dispatch}){
 const proxy=canvas?.setupProxy&&typeof canvas.setupProxy==='object'?canvas.setupProxy:null;
 const requestId=nonEmpty(proxy?.requestId)?proxy.requestId.trim():'';
 const sessionId=nonEmpty(canvas?.sessionId)?canvas.sessionId.trim():'';
 const hostState=nonEmpty(proxy?.state)?proxy.state:'unknown';
 const frameRef=useRef(null);
 const [latchedState,setLatchedState]=useState(null);
 const [confirmedExpiresAt,setConfirmedExpiresAt]=useState(null);
 const [keepingOpen,setKeepingOpen]=useState(false);
 const [ending,setEnding]=useState(false);
 const [error,setError]=useState('');
 const [extensionNotice,setExtensionNotice]=useState('');
 const [endNotice,setEndNotice]=useState('');
 const [redirect,setRedirect]=useState(null);
 const mounted=useRef(true);
 const requestGen=useRef(0);
 const keepOpenGen=useRef(0);
 const activeRef=useRef(false);
 const invoke=dispatch||act;

 const effectiveState=latchedState||hostState;
 const active=effectiveState==='active'&&!!requestId;
 activeRef.current=active;

 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);

 useEffect(()=>{
  requestGen.current+=1;
  keepOpenGen.current+=1;
  setLatchedState(null);setConfirmedExpiresAt(null);setRedirect(null);
  setError('');setExtensionNotice('');setEndNotice('');
  setKeepingOpen(false);setEnding(false);
 },[requestId]);

 useEffect(()=>{
  if(!active){
   keepOpenGen.current+=1;
   setRedirect(null);
   setExtensionNotice('');
  }
 },[active]);

 useEffect(()=>{
  if(!active||typeof window==='undefined')return undefined;
  const onMessage=event=>{
   if(!frameRef.current||event.source!==frameRef.current.contentWindow)return;
   const expectedOrigin=window.location?.origin;
   if(!expectedOrigin||event.origin!==expectedOrigin)return;
   const data=event.data;
   if(!data||data.type!=='setup-proxy-redirect'||data.requestId!==requestId)return;
   const safe=safeHttpsRedirect(data.url);
   if(safe)setRedirect(safe);
   else setRedirect({origin:null,href:null});
  };
  window.addEventListener('message',onMessage);
  return()=>window.removeEventListener('message',onMessage);
 },[active,requestId]);

 const keepOpen=async()=>{
  if(!active||keepingOpen||ending||!invoke)return;
  const rGen=requestGen.current,kGen=keepOpenGen.current;
  setKeepingOpen(true);setError('');setExtensionNotice('');
  try{
   const res=await invoke('setupProxy.keepOpen',{...(sessionId?{sessionId}:{}),requestId});
   if(!mounted.current||requestGen.current!==rGen||keepOpenGen.current!==kGen||!activeRef.current)return;
   if(res?.accepted!==true||res?.result?.state!=='active'){
    throw Error(res?.error||'Could not confirm session extension.');
   }
   const nextExp=typeof res.expiresAt==='number'&&Number.isFinite(res.expiresAt)?res.expiresAt:null;
   if(nextExp!==null)setConfirmedExpiresAt(nextExp);
   const expText=nextExp!==null?` until ${new Date(nextExp*1000).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}`:'';
   setExtensionNotice(`Session extended${expText}.`);
  }catch(e){
   if(mounted.current&&requestGen.current===rGen&&keepOpenGen.current===kGen&&activeRef.current)setError(e.message);
  }finally{
   if(mounted.current&&requestGen.current===rGen)setKeepingOpen(false);
  }
 };

 const endSetup=async()=>{
  if(!requestId||ending||!invoke)return;
  const rGen=requestGen.current;
  keepOpenGen.current+=1;
  setEnding(true);setError('');setExtensionNotice('');setEndNotice('');
  try{
   const res=await invoke('setupProxy.end',{...(sessionId?{sessionId}:{}),requestId});
   if(!mounted.current||requestGen.current!==rGen)return;
   const returnedState=typeof res?.result?.state==='string'?res.result.state:'';
   if(res?.accepted!==true||!['ended','expired','unavailable','declined'].includes(returnedState)){
    throw Error(res?.error||'Could not confirm that the setup session ended.');
   }
   keepOpenGen.current+=1;
   setLatchedState(returnedState);
   setRedirect(null);
   setExtensionNotice('');
   setEndNotice(returnedState==='ended'?'Setup session ended.'
    :returnedState==='expired'?'Setup session had already expired.'
    :returnedState==='declined'?'Setup session was declined.'
    :'Local setup session is unavailable.');
  }catch(e){
   if(mounted.current&&requestGen.current===rGen)setError(e.message);
  }finally{
   if(mounted.current&&requestGen.current===rGen)setEnding(false);
  }
 };

 const authority=formatAuthority(proxy?.targetHost,proxy?.targetPort,proxy?.scheme);
 const safePath=isValidRedactedPath(proxy?.initialPath)?proxy.initialPath:'';
 const shownExpiresAt=confirmedExpiresAt??(typeof proxy?.expiresAt==='number'&&Number.isFinite(proxy.expiresAt)?proxy.expiresAt:null);
 const expiresLabel=shownExpiresAt!==null?new Date(shownExpiresAt*1000).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):'';
 const rawFramePath=active?`/api/setup-proxy/${encodeURIComponent(requestId)}/frame`:'';
 const frameUrl=rawFramePath?(typeof location==='undefined'?rawFramePath:clientUrl(rawFramePath)):'';

 const statusHeading=effectiveState==='ended'?'Setup session ended.'
  :effectiveState==='expired'?'Setup session expired.'
  :effectiveState==='declined'?'Setup session was declined.'
  :effectiveState==='pending_approval'?'Waiting for your approval to open local setup.'
  :effectiveState==='unavailable'?'Local setup page is unavailable.'
  :'Local setup session status is unknown.';
 const statusDetail=(effectiveState==='ended'||effectiveState==='expired')
  ?'The temporary proxy session and its private cookie jar have been destroyed. Request a new setup preview if you need to open this page again.'
  :effectiveState==='declined'
  ?'No proxy connection was opened.'
  :effectiveState==='pending_approval'
  ?'Review and approve the consent card in chat before any local connection is opened.'
  :effectiveState==='unavailable'
  ?'The local setup service could not be reached or Canvas setup preview is unavailable.'
  :'The session outcome could not be confirmed. Check the conversation status before requesting a new setup preview.';

 return <section className="a-setup-proxy-viewer" data-part="setup-proxy-viewer" data-setup-proxy-state={effectiveState}
  style={{display:'flex',flexDirection:'column',flex:1,minHeight:0,width:'100%',height:'100%'}}>
  <header className="a-setup-proxy-banner" data-part="setup-proxy-banner" role="region" aria-label="Local setup page banner"
   style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:'8px',padding:'10px 14px',borderBottom:'1px solid var(--a-line, #d0d7de)',background:'var(--a-surface-subtle, #f6f8fa)'}}>
   <strong data-part="setup-proxy-trust-badge">Local setup page — not Amplifier</strong>
   {authority&&<span className="a-caption">{authority}{safePath}</span>}
   {nonEmpty(proxy?.listenerProcess)&&<span className="a-caption">Process: {proxy.listenerProcess}</span>}
   {active&&expiresLabel&&<span className="a-caption">Expires {expiresLabel}</span>}
   <div style={{marginLeft:'auto',display:'flex',gap:'8px',alignItems:'center'}}>
    {active&&<button type="button" className="a-soft" data-action="setupProxy.keepOpen" disabled={keepingOpen||ending} onClick={keepOpen}>Keep open</button>}
    {active&&<button type="button" className="a-primary" data-action="setupProxy.end" disabled={ending} onClick={endSetup}>End setup</button>}
   </div>
  </header>
  {active&&redirect&&<div className="a-setup-proxy-redirect" data-part="setup-proxy-redirect" role="status"
   style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:'10px',padding:'10px 14px',borderBottom:'1px solid var(--a-line, #d0d7de)'}}>
   {redirect.href
    ?<><span>This local setup page wants to continue at <strong>{redirect.origin}</strong>.</span>
      <a className="a-primary" href={redirect.href} target="_blank" rel="noopener noreferrer" data-part="setup-proxy-continue-link">Continue at {redirect.origin}</a></>
    :<span>A redirect to a disallowed or non-HTTPS destination was blocked.</span>}
   <button type="button" className="a-link" onClick={()=>setRedirect(null)}>Dismiss</button>
  </div>}
  {active&&extensionNotice&&<p role="status" style={{margin:0,padding:'8px 14px'}}>{extensionNotice}</p>}
  {endNotice&&<p role="status" style={{margin:0,padding:'8px 14px'}}>{endNotice}</p>}
  {error&&<p role="alert" style={{margin:0,padding:'8px 14px'}}>{error}</p>}
  {active
   ?<iframe ref={frameRef} className="a-setup-proxy-frame" data-part="setup-proxy-frame"
     title="Local setup page — not Amplifier" src={frameUrl}
     sandbox="allow-scripts allow-forms allow-same-origin" referrerPolicy="no-referrer"
     style={{flex:1,width:'100%',minHeight:'420px',border:0,background:'#fff'}}/>
   :<div className="a-setup-proxy-ended" data-part="setup-proxy-ended" role="status" style={{padding:'20px 16px'}}>
     <p><strong>{statusHeading}</strong></p>
     <p className="a-caption">{statusDetail}</p>
    </div>}
 </section>;
}
