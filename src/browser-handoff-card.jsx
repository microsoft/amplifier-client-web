import React,{useEffect,useRef,useState} from 'react';
import {Check} from 'lucide-react';
import {InteractionCard} from './interaction-card.jsx';

const nonEmpty=value=>typeof value==='string'&&!!value.trim();
const isTerminalState=state=>Boolean(state&&state!=='pending'&&state!=='active');

export function safeHandoffOrigin(raw){
 if(!nonEmpty(raw))return null;
 const trimmed=raw.trim();
 try{
  const parsed=new URL(trimmed);
  if(parsed.protocol!=='https:'&&parsed.protocol!=='http:')return null;
  if(parsed.username||parsed.password)return null;
  if(parsed.pathname!=='/'||parsed.search||parsed.hash)return null;
  if(parsed.origin!==trimmed)return null;
  return parsed.origin;
 }catch{return null}
}

export function safeHandoffOpenUrl(raw,expectedOrigin){
 if(!nonEmpty(raw)||!expectedOrigin)return null;
 try{
  const parsed=new URL(raw.trim());
  if(parsed.protocol!=='https:'&&parsed.protocol!=='http:')return null;
  if(parsed.username||parsed.password)return null;
  if(parsed.origin!==expectedOrigin)return null;
  return parsed.href;
 }catch{return null}
}

export function BrowserHandoffCard({approval,sessionId,act,eyebrow,onOpenAccess}){
 const handoff=approval.browserHandoff&&typeof approval.browserHandoff==='object'?approval.browserHandoff:null;
 const requestId=nonEmpty(handoff?.requestId)?handoff.requestId.trim():'';
 const origin=safeHandoffOrigin(handoff?.origin);
 const returnOrigin=safeHandoffOrigin(handoff?.expectedReturnOrigin);
 const deviceLabel=nonEmpty(handoff?.deviceLabel)?handoff.deviceLabel.trim():'';
 const purpose=nonEmpty(handoff?.purpose)?handoff.purpose.trim():'';
 const mode=handoff?.mode==='component'?'component':handoff?.mode==='link'?'link':'';
 const hasHash=nonEmpty(approval.requestHash);
 const valid=Boolean(handoff&&requestId&&origin&&deviceLabel&&purpose&&mode&&hasHash&&handoff.providedByAssistant===true);

 const hostState=approval.status==='active'||handoff?.state==='active'?'active'
  :approval.status==='pending'||!approval.status?'pending'
  :typeof approval.browserHandoffOutcome==='string'?approval.browserHandoffOutcome
  :typeof handoff?.state==='string'?handoff.state:'unknown';

 const [localState,setLocalState]=useState(null);
 const [busyAction,setBusyAction]=useState('');
 const [error,setError]=useState('');
 const [fallbackUrl,setFallbackUrl]=useState('');
 const mounted=useRef(true);
 const requestGen=useRef(0);
 const lastKey=useRef(`${sessionId}:${requestId}`);

 useEffect(()=>{
  mounted.current=true;
  return()=>{mounted.current=false;requestGen.current++};
 },[]);

 useEffect(()=>{
  const key=`${sessionId}:${requestId}`;
  if(lastKey.current!==key){
   lastKey.current=key;
   requestGen.current++;
   setLocalState(null);setBusyAction('');setError('');setFallbackUrl('');
  }
 },[sessionId,requestId]);

 // Host terminal transitions (auto-return completion, Interrupt, TTL expiry) always take precedence.
 const effectiveState=isTerminalState(hostState)?hostState:(localState||hostState);
 const isPending=effectiveState==='pending';
 const isActive=effectiveState==='active';
 const isTerminal=isTerminalState(effectiveState);
 const busy=!!busyAction;

 useEffect(()=>{
  if(isTerminal&&fallbackUrl)setFallbackUrl('');
 },[isTerminal,fallbackUrl]);

 const invoke=async(actionName)=>{
  if(!mounted.current||busy||!valid)return;
  if(actionName==='continue'&&!isPending)return;
  if(actionName==='complete'&&!isActive)return;
  if(actionName==='cancel'&&isTerminal)return;
  const gen=++requestGen.current;
  setBusyAction(actionName);setError('');
  try{
   const result=await act(`computers.handoff.${actionName}`,{
    sessionId,
    requestId,
    expectedRequestHash:approval.requestHash,
   });
   if(!mounted.current||requestGen.current!==gen)return;
   if(result?.accepted!==true)throw Error(result?.error||'The browser handoff action was not confirmed.');
   const nextState=typeof result?.result?.state==='string'?result.result.state:'';
   if(nextState)setLocalState(nextState);
   if(actionName==='continue'&&nextState==='active'){
    const openUrl=safeHandoffOpenUrl(result?.result?.openUrl,origin);
    if(openUrl&&typeof window!=='undefined'&&typeof window.open==='function'){
     const opened=window.open(openUrl,'_blank','noopener,noreferrer');
     if(!opened)setFallbackUrl(openUrl);
    }else if(openUrl){
     setFallbackUrl(openUrl);
    }
   }
  }catch(e){
   if(mounted.current&&requestGen.current===gen)setError(e.message||'Browser handoff action failed.');
  }finally{
   if(mounted.current&&requestGen.current===gen)setBusyAction('');
  }
 };

 const expiresAt=typeof handoff?.expiresAt==='number'&&Number.isFinite(handoff.expiresAt)?handoff.expiresAt:null;
 const expiresLabel=expiresAt!==null?new Date(expiresAt*1000).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):'';
 const outcomeText=effectiveState==='completed'?'Browser handoff finished. Amplifier will verify the application result separately.'
  :effectiveState==='cancelled'?'Browser handoff cancelled.'
  :effectiveState==='expired'?'Browser handoff expired. Request a new handoff if still needed.'
  :effectiveState==='unavailable'?'Interactive browser handoff is unavailable for this target.'
  :effectiveState==='active'?(mode==='component'&&returnOrigin
   ?`Browser tab opened on ${deviceLabel}. Finish there — returns automatically when complete, or click Done.`
   :'Browser tab opened. Finish in your browser, then click Done.')
  :effectiveState==='unknown'?'Browser handoff outcome is unknown. Check state before starting a new attempt.'
  :'';

 const primaryActions=<>
  {isPending&&<button type="button" className="a-primary" data-action="computers.handoff.continue"
   disabled={!valid||busy} onClick={()=>invoke('continue')}>Continue in browser</button>}
  {isActive&&<button type="button" className="a-primary" data-action="computers.handoff.complete"
   disabled={!valid||busy} onClick={()=>invoke('complete')}><Check/>Done</button>}
  {(isPending||isActive)&&<button type="button" className="a-soft" data-action="computers.handoff.cancel"
   disabled={!valid||busy} onClick={()=>invoke('cancel')}>Cancel</button>}
 </>;
 const secondaryActions=onOpenAccess&&<button type="button" className="a-link" disabled={busy} onClick={onOpenAccess}>Access settings</button>;

 return <InteractionCard as="div" data-approval-id={approval.id} data-approval-kind="browser-handoff"
  data-browser-handoff-state={effectiveState} aria-busy={busy||undefined}
  attention={(isPending||isActive)?'pending':undefined} kind={eyebrow} kindHeading={!!eyebrow}
  badge={isActive?'Browser handoff active':'Browser handoff'}
  title={approval.title||'Continue in browser'}
  actions={primaryActions} secondaryActions={secondaryActions}>
  <p className="a-interaction-body">{approval.prompt||'Sign in or confirm directly in a top-level browser tab.'}</p>
  {valid&&<dl className="a-interaction-meta" data-part="browser-handoff-summary">
   <dt>Destination origin</dt><dd><code data-part="browser-handoff-origin">{origin}</code></dd>
   <dt>Target computer</dt><dd data-part="browser-handoff-device">{deviceLabel}</dd>
   <dt>Purpose (provided by the assistant)</dt><dd data-part="browser-handoff-purpose">{purpose}</dd>
   {returnOrigin&&<><dt>Expected return origin</dt><dd><code>{returnOrigin}</code></dd></>}
   {expiresLabel&&!isTerminal&&<><dt>Expires</dt><dd>{expiresLabel}</dd></>}
  </dl>}
  {valid&&<p className="a-interaction-meta" data-part="browser-handoff-privacy-note">Opens in a top-level browser tab only when you click Continue in browser. Amplifier blocks screenshots and page reads of the handoff tab until you finish or cancel.</p>}
  {isActive&&fallbackUrl&&<p className="a-interaction-status" role="status" data-part="browser-handoff-popup-fallback">
   Browser blocked opening a new tab. <a className="a-link" href={fallbackUrl} target="_blank" rel="noopener noreferrer" data-part="browser-handoff-fallback-link">Open {origin} in new tab</a>
  </p>}
  {error&&<p className="a-interaction-error" role="alert">{error}</p>}
  {!valid&&<p className="a-interaction-status" role="status">Browser handoff disclosures are incomplete. No action can be taken.</p>}
  {outcomeText&&!error&&<p className="a-interaction-status" role="status" data-part="browser-handoff-status">{outcomeText}</p>}
 </InteractionCard>;
}
