import React,{useEffect,useRef,useState} from 'react';
import {Check} from 'lucide-react';
import {InteractionCard} from './interaction-card.jsx';

const nonEmpty=value=>typeof value==='string'&&!!value.trim();
const KNOWN_TERMINAL=new Set(['completed','cancelled','expired','unavailable','unknown']);
const KNOWN_STATES=new Set(['pending','active',...KNOWN_TERMINAL]);

export function isTerminalBrowserHandoffState(state){
 return KNOWN_TERMINAL.has(state);
}

/**
 * Resolve canonical state for a browser-handoff row, prioritizing explicit terminal
 * outcomes over stale pending/active statuses and mapping unrecognized values to 'unknown'.
 */
export function resolveBrowserHandoffState(row){
 if(!row||typeof row!=='object')return 'unknown';
 const hasOutcome=row.browserHandoffOutcome!==undefined&&row.browserHandoffOutcome!==null;
 const hasNested=row.browserHandoff&&typeof row.browserHandoff==='object'&&row.browserHandoff.state!==undefined&&row.browserHandoff.state!==null;
 const hasOuter=row.status!==undefined&&row.status!==null;
 const outcome=typeof row.browserHandoffOutcome==='string'?row.browserHandoffOutcome.trim():'';
 const nested=hasNested&&typeof row.browserHandoff.state==='string'?row.browserHandoff.state.trim():'';
 const outer=typeof row.status==='string'?row.status.trim():'';
 const normOuter=outer==='deny'||outer==='denied'?'cancelled':outer;

 // 1. Explicit recognized terminal state anywhere takes precedence.
 if(hasOutcome&&KNOWN_TERMINAL.has(outcome))return outcome;
 if(hasNested&&KNOWN_TERMINAL.has(nested))return nested;
 if(hasOuter&&KNOWN_TERMINAL.has(normOuter))return normOuter;

 // 2. Any supplied state field that is empty or unrecognized fails closed to 'unknown'.
 if(hasOutcome&&!KNOWN_STATES.has(outcome))return 'unknown';
 if(hasNested&&!KNOWN_STATES.has(nested))return 'unknown';
 if(hasOuter&&!KNOWN_STATES.has(normOuter))return 'unknown';

 // 3. Active beats pending; absent status/nested defaults to pending.
 if(nested==='active'||normOuter==='active')return 'active';
 if(nested==='pending'||normOuter==='pending'||(!hasNested&&!hasOuter))return 'pending';
 return 'unknown';
}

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
 const idMatches=Boolean(requestId&&approval.id===`browser-handoff:${requestId}`);
 const origin=safeHandoffOrigin(handoff?.origin);
 const returnOrigin=safeHandoffOrigin(handoff?.expectedReturnOrigin);
 const deviceLabel=nonEmpty(handoff?.deviceLabel)?handoff.deviceLabel.trim():'';
 const purpose=nonEmpty(handoff?.purpose)?handoff.purpose.trim():'';
 const mode=handoff?.mode==='component'?'component':handoff?.mode==='link'?'link':'';
 const hasHash=nonEmpty(approval.requestHash);
 const valid=Boolean(handoff&&requestId&&idMatches&&origin&&deviceLabel&&purpose&&mode&&hasHash&&handoff.providedByAssistant===true);

 const hostState=resolveBrowserHandoffState(approval);

 const [localState,setLocalState]=useState(null);
 const [busyAction,setBusyAction]=useState('');
 const [uncertainAction,setUncertainAction]=useState('');
 const [error,setError]=useState('');
 const [linkUrl,setLinkUrl]=useState('');
 const mounted=useRef(true);
 const inFlightRef=useRef(false);
 const requestGen=useRef(0);
 const latestHostState=useRef(hostState);
 const lastKey=useRef(`${sessionId}:${requestId}:${approval.requestHash||''}`);

 latestHostState.current=hostState;

 useEffect(()=>{
  mounted.current=true;
  return()=>{mounted.current=false;requestGen.current++;inFlightRef.current=false};
 },[]);

 useEffect(()=>{
  const key=`${sessionId}:${requestId}:${approval.requestHash||''}`;
  if(lastKey.current!==key){
   lastKey.current=key;
   requestGen.current++;
   inFlightRef.current=false;
   setLocalState(null);setBusyAction('');setUncertainAction('');setError('');setLinkUrl('');
  }
 },[sessionId,requestId,approval.requestHash]);

 // Clear stale localState whenever hostState advances; invalidate in-flight actions on terminal host state.
 const prevHostState=useRef(hostState);
 useEffect(()=>{
  if(prevHostState.current!==hostState){
   prevHostState.current=hostState;
   setLocalState(null);
  }
  if(isTerminalBrowserHandoffState(hostState)){
   requestGen.current++;
   inFlightRef.current=false;
   setBusyAction('');
   setUncertainAction('');
   setError('');
   setLinkUrl('');
  }
 },[hostState]);

 const effectiveState=isTerminalBrowserHandoffState(hostState)?hostState:(localState||hostState);
 const isPending=effectiveState==='pending';
 const isActive=effectiveState==='active';
 const isTerminal=isTerminalBrowserHandoffState(effectiveState);
 const busy=!!busyAction;

 useEffect(()=>{
  if(isTerminal&&linkUrl)setLinkUrl('');
 },[isTerminal,linkUrl]);

 const invoke=async(actionName)=>{
  if(!mounted.current||inFlightRef.current||!valid)return;
  if(uncertainAction&&actionName!=='status'&&actionName!=='cancel')return;
  if(actionName==='continue'&&!isPending)return;
  if(actionName==='complete'&&!isActive)return;
  if(actionName==='cancel'&&isTerminal)return;
  inFlightRef.current=true;
  const gen=++requestGen.current;
  setBusyAction(actionName);setError('');
  try{
   const args=actionName==='status'
    ?{sessionId,requestId}
    :{sessionId,requestId,expectedRequestHash:approval.requestHash};
   const result=await act(`computers.handoff.${actionName}`,args);
   if(!mounted.current||requestGen.current!==gen||isTerminalBrowserHandoffState(latestHostState.current))return;
   if(result?.accepted!==true){
    if(actionName!=='status')setUncertainAction(actionName);
    throw Error(result?.error||'The browser handoff action was not confirmed. Check status before retrying.');
   }
   const payload=result?.result&&typeof result.result==='object'?result.result:null;
   const respRid=nonEmpty(payload?.requestId)?payload.requestId.trim():'';
   if(respRid!==requestId){
    setUncertainAction(prev=>prev||actionName);
    throw Error('Received an unidentified or mismatched browser handoff response. Check status before retrying.');
   }
   const rawNext=typeof payload?.state==='string'?payload.state.trim():'';
   if(!KNOWN_STATES.has(rawNext)){
    setUncertainAction(prev=>prev||actionName);
    throw Error('Received an unrecognized browser handoff state. Check status before retrying.');
   }
   const nextState=rawNext;
   setUncertainAction('');
   setLocalState(nextState);
   // Single execution owner: only link mode opens a top-level tab in this browser, and only for the exact request.
   if(actionName==='continue'&&nextState==='active'&&mode==='link'){
    const openUrl=safeHandoffOpenUrl(payload?.openUrl,origin);
    if(!openUrl){
     setError('The browser handoff destination could not be verified. No tab was opened.');
     return;
    }
    setLinkUrl(openUrl);
    if(typeof window!=='undefined'&&typeof window.open==='function'){
     window.open(openUrl,'_blank','noopener,noreferrer');
    }
   }
  }catch(e){
   if(mounted.current&&requestGen.current===gen&&!isTerminalBrowserHandoffState(latestHostState.current)){
    setUncertainAction(prev=>prev||actionName);
    setError(e.message||'Browser handoff action could not be confirmed. Check status before retrying.');
   }
  }finally{
   if(mounted.current&&requestGen.current===gen){
    inFlightRef.current=false;
    setBusyAction('');
   }
  }
 };

 const expiresAt=typeof handoff?.expiresAt==='number'&&Number.isFinite(handoff.expiresAt)?handoff.expiresAt:null;
 const expiresLabel=expiresAt!==null?new Date(expiresAt*1000).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):'';
 const outcomeText=effectiveState==='completed'?'Browser handoff finished. Amplifier will verify the application result separately.'
  :effectiveState==='cancelled'?'Browser handoff cancelled.'
  :effectiveState==='expired'?'Browser handoff expired. Request a new handoff if still needed.'
  :effectiveState==='unavailable'?'Interactive browser handoff is unavailable for this target.'
  :effectiveState==='active'?(mode==='component'
   ?(returnOrigin
    ?`Browser handoff active on ${deviceLabel}. Finish there \u2014 returns automatically when complete, or click Done.`
    :`Browser handoff active on ${deviceLabel}. Finish in that browser, then click Done.`)
   :(linkUrl
    ?'Browser handoff is active. Finish in your browser, then click Done.'
    :'Browser handoff is active. Finish in your browser and click Done, or Cancel to start a new handoff.'))
  :effectiveState==='unknown'?'Browser handoff outcome is unknown. Check state before starting a new attempt.'
  :'';

 const privacyNote=mode==='component'
  ?'Opens in a top-level browser tab on the target computer only when you click Continue in browser. Amplifier blocks screenshots and page reads of the handoff tab until you finish or cancel.'
  :'Opens in a top-level tab in your own browser only when you click Continue in browser, without computer control. Click Done when you finish.';

 const primaryActions=<>
  {uncertainAction&&!isTerminal&&<button type="button" className="a-primary" data-action="computers.handoff.status"
   disabled={!valid||busy} onClick={()=>invoke('status')}>Check status</button>}
  {isPending&&!uncertainAction&&<button type="button" className="a-primary" data-action="computers.handoff.continue"
   disabled={!valid||busy} onClick={()=>invoke('continue')}>Continue in browser</button>}
  {isActive&&!uncertainAction&&<button type="button" className="a-primary" data-action="computers.handoff.complete"
   disabled={!valid||busy} onClick={()=>invoke('complete')}><Check/>Done</button>}
  {(isPending||isActive)&&<button type="button" className="a-soft" data-action="computers.handoff.cancel"
   disabled={!valid||busy} onClick={()=>invoke('cancel')}>Cancel</button>}
 </>;
 const secondaryActions=onOpenAccess&&<button type="button" className="a-link" disabled={busy} onClick={onOpenAccess}>Access settings</button>;

 return <InteractionCard as="div" data-approval-id={approval.id} data-approval-kind="browser-handoff"
  data-browser-handoff-state={effectiveState} aria-busy={busy||undefined}
  attention={(isPending||isActive)?'pending':undefined} kind={eyebrow} kindHeading={!!eyebrow}
  badge={isActive?'Browser handoff active':'Browser handoff'}
  title="Continue in browser"
  actions={primaryActions} secondaryActions={secondaryActions}>
  <p className="a-interaction-body">Sign in or confirm directly in a top-level browser tab.</p>
  {valid&&<dl className="a-interaction-meta" data-part="browser-handoff-summary">
   <dt>Destination origin</dt><dd><code data-part="browser-handoff-origin">{origin}</code></dd>
   <dt>Target computer</dt><dd data-part="browser-handoff-device">{deviceLabel}</dd>
   <dt>Purpose (provided by the assistant)</dt><dd data-part="browser-handoff-purpose">{purpose}</dd>
   {returnOrigin&&<><dt>Expected return origin</dt><dd><code>{returnOrigin}</code></dd></>}
   {expiresLabel&&!isTerminal&&<><dt>Expires</dt><dd>{expiresLabel}</dd></>}
  </dl>}
  {valid&&<p className="a-interaction-meta" data-part="browser-handoff-privacy-note">{privacyNote}</p>}
  {isActive&&mode==='link'&&linkUrl&&<p className="a-interaction-status" role="status" data-part="browser-handoff-open-link-wrap">
   If no tab opened, <a className="a-link" href={linkUrl} target="_blank" rel="noopener noreferrer" data-part="browser-handoff-open-link">open {origin} in a new tab</a>.
  </p>}
  {error&&<p className="a-interaction-error" role="alert">{error}</p>}
  {!valid&&<p className="a-interaction-status" role="status">Browser handoff disclosures are incomplete. No action can be taken.</p>}
  {outcomeText&&(!error||isTerminal)&&<p className="a-interaction-status" role="status" data-part="browser-handoff-status">{outcomeText}</p>}
 </InteractionCard>;
}
