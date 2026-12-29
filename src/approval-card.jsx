import React,{useEffect,useId,useRef,useState} from 'react';
import {isValidRedactedPath} from './setup-proxy-viewer';
import {BrowserHandoffCard,isTerminalBrowserHandoffState,resolveBrowserHandoffState,safeHandoffOrigin} from './browser-handoff-card.jsx';
import {Check,Copy} from 'lucide-react';
import {InteractionCard,InteractionNote} from './interaction-card.jsx';

const SCOPE_LABELS={global:'Global settings',project:'Project settings',local:'Workspace settings',session:'This chat'};
const formatScopes=scopes=>(scopes||[]).map(scope=>SCOPE_LABELS[scope]||scope).join(', ');

export const APPROVAL_PREVIEW_MAX_LINES=6;
export const APPROVAL_PREVIEW_MAX_CHARS=320;
export const APPROVAL_PREVIEW_MAX_LOCATIONS=4;

function codePointLength(text){
 return Array.from(text).length;
}

function sliceCodePoints(text,maxChars){
 const chars=Array.from(text);
 if(chars.length<=maxChars)return text;
 return chars.slice(0,maxChars).join('');
}

export function isApprovalTitleTruncated(value){
 if(typeof value!=='string'||!value.trim())return false;
 const trimmed=value.trim();
 if(trimmed.includes('\n'))return true;
 return codePointLength(trimmed)>160;
}

export function compactApprovalTitle(value,fallback='Approval requested'){
 if(typeof value!=='string'||!value.trim())return fallback;
 const trimmed=value.trim();
 const firstLine=trimmed.split('\n')[0].trim();
 if(!firstLine)return fallback;
 const multiline=trimmed.includes('\n');
 if(!multiline&&codePointLength(firstLine)<=160)return firstLine;
 return (codePointLength(firstLine)>120?sliceCodePoints(firstLine,119).trimEnd():firstLine)+'\u2026';
}

export function buildApprovalPreview(value,maxLines=APPROVAL_PREVIEW_MAX_LINES,maxChars=APPROVAL_PREVIEW_MAX_CHARS){
 const text=typeof value==='string'?value:'';
 if(!text)return {text:'',preview:'',truncated:false,lineCount:0,charCount:0};
 const lines=text.split('\n');
 const charCount=codePointLength(text);
 if(lines.length<=maxLines&&charCount<=maxChars){
  return {text,preview:text,truncated:false,lineCount:lines.length,charCount};
 }
 let clipped=lines.slice(0,maxLines).join('\n');
 if(codePointLength(clipped)>maxChars)clipped=sliceCodePoints(clipped,maxChars).trimEnd();
 return {text,preview:clipped,truncated:true,lineCount:lines.length,charCount};
}

export function formatApprovalLocations(approval){
 const raw=Array.isArray(approval?.locations)?approval.locations
  :(Array.isArray(approval?.toolCall?.locations)?approval.toolCall.locations:[]);
 const seen=new Set(),result=[];
 for(const item of raw){
  let entry='';
  if(typeof item==='string')entry=item.trim();
  else if(item&&typeof item==='object'&&typeof item.path==='string'&&item.path.trim()){
   const path=item.path.trim();
   entry=Number.isInteger(item.line)&&item.line>=0?`${path}:${item.line}`:path;
  }
  if(entry&&!seen.has(entry)){seen.add(entry);result.push(entry)}
 }
 return result;
}

export function readApprovalTruncation(approval){
 if(!approval||typeof approval!=='object')return null;
 const info=approval.truncation&&typeof approval.truncation==='object'?approval.truncation:null;
 const upstream=approval.upstreamTruncated===true||info?.source==='upstream';
 const host=info?.source==='host'||(!upstream&&approval.truncated===true);
 if(!upstream&&!host&&info?.originalUnavailable!==true)return null;
 const source=upstream?'upstream':(info?.source||'host');
 const originalUnavailable=info?.originalUnavailable!==false;
 const reason=typeof info?.reason==='string'&&info.reason.trim()?info.reason.trim()
  :(source==='upstream'
   ?(originalUnavailable
    ?'This approval prompt was already truncated before it reached Amplifier. The full original text is unavailable.'
    :'This approval prompt was truncated before it reached Amplifier.')
   :(originalUnavailable
    ?'This approval request exceeded the host display limit and was truncated. The full original text is unavailable.'
    :'This approval request exceeded the host display limit and was truncated.'));
 const originalChars=Number.isInteger(info?.originalChars)&&info.originalChars>0?info.originalChars:null;
 const shownChars=Number.isInteger(info?.shownChars)&&info.shownChars>0?info.shownChars:null;
 return {source,originalUnavailable,reason,originalChars,shownChars};
}

export function formatApprovalDetails(details){
 if(details==null)return '';
 if(typeof details==='string')return details;
 try{return JSON.stringify(details,null,2)}catch{return String(details)}
}

export function buildApprovalCopyText({title='',prompt='',details='',effects=[],locations=[],scopeText=''}){
 const parts=[];
 const cleanTitle=typeof title==='string'?title.trim():'';
 const cleanPrompt=typeof prompt==='string'?prompt:'';
 if(cleanTitle&&cleanTitle!==cleanPrompt.trim())parts.push(cleanTitle);
 if(cleanPrompt)parts.push(cleanPrompt);
 if(details)parts.push(details);
 const cleanEffects=Array.isArray(effects)?effects.map(item=>typeof item==='string'?item.trim():'').filter(Boolean):[];
 if(cleanEffects.length)parts.push('Requested effects:\n'+cleanEffects.map(effect=>`- ${effect}`).join('\n'));
 if(Array.isArray(locations)&&locations.length)parts.push('Locations:\n'+locations.join('\n'));
 if(typeof scopeText==='string'&&scopeText.trim())parts.push('Permission scope: '+scopeText.trim());
 return parts.join('\n\n');
}

function ApprovalRequestBody({approval,title,prompt,details,effects=[],locations=[],scopeText=''}){
 const [expanded,setExpanded]=useState(false),[copyStatus,setCopyStatus]=useState('');
 const regionId=useId();
 const fullTitle=typeof title==='string'?title.trim():'';
 const promptText=typeof prompt==='string'?prompt:'';
 const detailsText=formatApprovalDetails(details);
 const titleTruncated=isApprovalTitleTruncated(fullTitle);
 const titleDistinct=titleTruncated&&fullTitle!==promptText.trim();
 const titleInfo=buildApprovalPreview(fullTitle);
 const promptInfo=buildApprovalPreview(promptText);
 const detailsInfo=buildApprovalPreview(detailsText);
 const locationsTruncated=locations.length>APPROVAL_PREVIEW_MAX_LOCATIONS;
 const hasPreviewTruncation=titleDistinct||promptInfo.truncated||detailsInfo.truncated||locationsTruncated;
 const truncation=readApprovalTruncation(approval);
 const originalUnavailable=truncation?.originalUnavailable===true;
 const totalLines=(titleDistinct?titleInfo.lineCount:0)+promptInfo.lineCount+detailsInfo.lineCount;
 const totalChars=(titleDistinct?titleInfo.charCount:0)+promptInfo.charCount+detailsInfo.charCount;
 const visiblePrompt=expanded||!promptInfo.truncated?promptText:`${promptInfo.preview}\u2026`;
 const visibleDetails=expanded||!detailsInfo.truncated?detailsText:`${detailsInfo.preview}\n\u2026`;
 const visibleLocations=expanded||!locationsTruncated?locations:locations.slice(0,APPROVAL_PREVIEW_MAX_LOCATIONS);
 const fullCopyText=buildApprovalCopyText({title,prompt:promptText,details:detailsText,effects,locations,scopeText});
 const effectsKey=Array.isArray(effects)?effects.join('\n'):'';

 useEffect(()=>{setExpanded(false);setCopyStatus('')},[approval?.id,approval?.requestHash,fullTitle,promptText,detailsText,effectsKey]);

 const copyRequest=async()=>{
  try{
   if(!navigator?.clipboard?.writeText)throw Error('Clipboard unavailable');
   await navigator.clipboard.writeText(fullCopyText);
   setCopyStatus('copied');
  }catch{
   if(hasPreviewTruncation)setExpanded(true);
   setCopyStatus('manual');
  }
 };

 const showExpandBar=hasPreviewTruncation;
 const showStandaloneCopy=!hasPreviewTruncation&&!!truncation&&!!fullCopyText;
 const statsParts=[];
 if(totalLines>1)statsParts.push(`${totalLines} lines`);
 if(totalChars>0)statsParts.push(`${totalChars.toLocaleString()} characters`);
 const expandedMetaPrefix=originalUnavailable?'Available request text':'Full request';
 const expandButtonLabel=expanded?'Show less':(originalUnavailable?'Show available text':'Show full request');
 const copyAriaLabel=originalUnavailable?'Copy available request text':'Copy full request';
 const copyButtonLabel=copyStatus==='copied'?'Copied':(originalUnavailable?'Copy available text':'Copy');
 const copiedAnnouncement=originalUnavailable?'Available request copied.':'Full request copied.';
 const noticeBadgeText=truncation?(truncation.source==='upstream'
  ?(truncation.originalUnavailable?'Truncated upstream \u00b7 Original text unavailable':'Truncated upstream')
  :(truncation.originalUnavailable?'Truncated by host \u00b7 Original text unavailable':'Truncated by host')):'';

 return <div className="a-approval-request-content" id={regionId} data-part="approval-request-content"
  data-truncated={hasPreviewTruncation||truncation?'true':undefined}
  data-expanded={expanded?'true':undefined}>
  {expanded&&titleDistinct&&<p className="a-approval-full-title" data-part="approval-full-title">{fullTitle}</p>}
  {promptText&&<p className="a-interaction-body a-approval-prompt" data-part="approval-prompt">{visiblePrompt}</p>}
  {detailsText&&<pre className="a-approval-details" data-part="approval-details"
   data-expanded={expanded||!detailsInfo.truncated?'true':undefined}>{visibleDetails}</pre>}
  {visibleLocations.length>0&&<div className="a-approval-locations" data-part="approval-locations">
   <span className="a-approval-locations-label">Locations</span>
   <ul>
    {visibleLocations.map(loc=><li key={loc}><code>{loc}</code></li>)}
    {!expanded&&locationsTruncated&&<li className="a-approval-locations-more">\u2026and {locations.length-APPROVAL_PREVIEW_MAX_LOCATIONS} more</li>}
   </ul>
  </div>}
  {showExpandBar&&<div className="a-approval-truncation-bar" data-part="approval-truncation-bar">
   {!expanded&&<span className="a-approval-truncation-badge" data-part="approval-truncation-badge">Preview truncated</span>}
   {statsParts.length>0&&<span className="a-approval-truncation-meta">{expanded?`${expandedMetaPrefix} (${statsParts.join(' \u00b7 ')})`:statsParts.join(' \u00b7 ')}</span>}
   <div className="a-approval-truncation-controls">
    <button type="button" className="a-link a-approval-expand" data-part="approval-expand-toggle"
     aria-expanded={expanded} aria-controls={regionId} onClick={()=>setExpanded(value=>!value)}>
     {expandButtonLabel}
    </button>
    {fullCopyText&&<button type="button" className="a-link a-approval-copy" data-part="approval-copy"
     aria-label={copyAriaLabel} onClick={copyRequest}>
     <Copy aria-hidden="true"/>{copyButtonLabel}
    </button>}
   </div>
   {copyStatus==='manual'&&<span className="a-approval-copy-status" role="status">Clipboard unavailable. Select the text above to copy it.</span>}
   {copyStatus==='copied'&&<span className="a-approval-copy-status a-sr-only" role="status">{copiedAnnouncement}</span>}
  </div>}
  {truncation&&<div className="a-approval-truncation-notice" data-part="approval-upstream-truncation"
   data-truncation-source={truncation.source} role="note">
   <span className="a-approval-truncation-badge" data-part="approval-unavailable-badge">
    {noticeBadgeText}
   </span>
   <p className="a-approval-truncation-reason">
    {truncation.reason}
    {truncation.originalChars&&truncation.shownChars?` Showing ${truncation.shownChars.toLocaleString()} of ${truncation.originalChars.toLocaleString()} characters.`:''}
   </p>
   {showStandaloneCopy&&<div className="a-approval-truncation-controls">
    <button type="button" className="a-link a-approval-copy" data-part="approval-copy"
     aria-label={copyAriaLabel} onClick={copyRequest}>
     <Copy aria-hidden="true"/>{copyStatus==='copied'?'Copied':(originalUnavailable?'Copy available text':'Copy')}
    </button>
    {copyStatus==='manual'&&<span className="a-approval-copy-status" role="status">Clipboard unavailable. Select the text above to copy it.</span>}
    {copyStatus==='copied'&&<span className="a-approval-copy-status a-sr-only" role="status">{copiedAnnouncement}</span>}
   </div>}
  </div>}
 </div>;
}

// Private bundled scheduling hint, not permission. Only this exact card path
// leaves the document queue; grant administration keeps its existing ordering.
export function isCapabilityCardAction(action,args,meta){
 return meta?.capabilityCard===true&&typeof args?.sessionId==='string'&&!!args.sessionId
  &&typeof args.id==='string'&&args.id.startsWith('capability:')
  &&(action==='capability.read'||action==='approval.respond'||action==='capability.revoke'&&args.dismissRequest===true);
}

// Client-local ordering only. The host still owns interruption, request hashes
// and permission decisions. A Stop invalidates reads even if its POST is queued.
export function createCapabilityStopFence({request,clientId,timeoutMs=5000}={}){
 const sessions=new Map(),reads=new WeakSet();
 const state=sessionId=>{
  if(!sessions.has(sessionId))sessions.set(sessionId,{epoch:0,stops:new Set()});
  return sessions.get(sessionId);
 };
 // One passive, bounded lookup per retained command at a time. A missing,
 // malformed or failed lookup is still unknown, never evidence of non-acceptance.
 const recover=stop=>{
  if(stop.recovery)return stop.recovery;
  const identity={sessionId:stop.sessionId,commandId:stop.commandId,clientId:stop.clientId};
  const controller=new AbortController();let timer;
  stop.recovery=(async()=>{
   try{
    const receipt=await Promise.race([
     Promise.resolve().then(()=>request('/api/conversation/stop-status',{method:'POST',body:identity,signal:controller.signal})),
     new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(null)},timeoutMs)}),
    ]);
    if(receipt?.status!=='accepted'||!Object.keys(identity).every(key=>receipt[key]===identity[key]))return;
    if(stop.outcome==='unknown'&&stop.current.stops.has(stop)){
     stop.outcome='accepted';stop.current.stops.delete(stop);
    }
    // Do not reset epochs or upgrade a read that began while this Stop was held.
   }catch{}finally{clearTimeout(timer);stop.recovery=null}
  })();
  return stop.recovery;
 };
 return {
  beginStop(sessionId,commandId){
   const current=state(sessionId),stop={sessionId,commandId,clientId,current,outcome:'pending',recovery:null};
   current.epoch++;current.stops.add(stop);return stop;
  },
  settleStop(stop,outcome){
   if(!stop?.current.stops.has(stop))return; // A late failure cannot undo acceptance.
   stop.outcome=outcome;
   if(outcome==='accepted'||outcome==='not-applied')stop.current.stops.delete(stop);
   // Unknown stays fenced. A newer Stop cannot erase this unresolved command.
  },
  reconcile(sessionId){
   if(!request||!clientId)return Promise.resolve();
   const current=sessionId===undefined?[...sessions.values()]:[sessions.get(sessionId)];
   return Promise.all(current.flatMap(row=>[...(row?.stops||[])])
    .filter(stop=>stop.outcome==='unknown').map(recover));
  },
  beginRead({sessionId,id}){
   const current=state(sessionId);
   return {sessionId,id,current,epoch:current.epoch,eligible:current.stops.size===0};
  },
  finishRead(start,requestHash){
   const token=Object.freeze({...start,requestHash});reads.add(token);return token;
  },
  assertMutation(args,token){
   const current=state(args.sessionId);
   if(!token||!reads.has(token)||token.sessionId!==args.sessionId||token.id!==args.id||
      !token.eligible||token.current!==current||token.epoch!==current.epoch||
      current.stops.size||!token.requestHash||token.requestHash!==args.expectedRequestHash)
    throw Object.assign(Error('Stop was requested or this permission review is no longer current. No decision was sent. Review again after the Stop outcome is confirmed; your note is kept.'),{code:'capability_stop_fenced'});
  },
 };
}

// Classify only the Stop action POST, never a subsequent state/recovery error.
// session_busy is checked before the Stop branch (service.py ownership guard).
// Generic accepted:false/4xx/5xx and transport/parse/abort errors prove no such thing.
export const stopFailureOutcome=(error,postStarted)=>!postStarted||
 (error?.code==='session_busy'&&error.status===409)?'not-applied':'unknown';

function CapabilityApprovalCard({approval,sessionId,dispatch,freshnessKey,eyebrow,onOpenAccess}){
 const [snapshot,setSnapshot]=useState(null),[comment,setComment]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[review,setReview]=useState(false);
 const sequence=useRef(0),locked=useRef(false),mounted=useRef(true);
 const cardDispatch=(action,args,readToken)=>dispatch(action,args,{capabilityCard:true,...(readToken?{capabilityRead:readToken}:{})});
 const read=async()=>{
  const ticket=++sequence.current;
  const receipt=await cardDispatch('capability.read',{sessionId,id:approval.id});
  if(!receipt?.accepted||!receipt.result?.request)throw Error('Current permission could not be checked. No decision was sent.');
  if(mounted.current&&ticket===sequence.current)setSnapshot(receipt.result);
  return receipt.result;
 };
 useEffect(()=>{
  mounted.current=true;
  const refresh=()=>read().catch(e=>mounted.current&&setError(e.message));
  refresh();if(typeof window!=='undefined')window.addEventListener('focus',refresh);
  return()=>{mounted.current=false;sequence.current++;if(typeof window!=='undefined')window.removeEventListener('focus',refresh)};
 },[sessionId,approval.id,approval.status,approval.dismissedAt,freshnessKey]);
 const request=snapshot?.request;
 useEffect(()=>{
  if(!request?.canDecide||!request.expiresAt)return;
  const timer=setTimeout(()=>read().catch(e=>setError(e.message)),Math.min(2147483647,Math.max(0,request.expiresAt*1000-Date.now()+20)));
  return()=>clearTimeout(timer);
 },[request?.requestHash,request?.expiresAt]);
 const perform=async decision=>{
  if(locked.current||!request)return;
  locked.current=true;setBusy(true);setError('');
  try{
   // A passive preflight never turns a click on old text into approval of new text.
   const preflight=await read(),current=preflight.request;
   if(!mounted.current)return;
   if(current.requestHash!==request.requestHash)throw Error('This request changed. Review its current state before deciding. Your note is kept.');
   if(decision==='dismiss'){
    if(!current.canDismiss)throw Error('This request cannot be dismissed as an old request.');
    const receipt=await cardDispatch('capability.revoke',{sessionId,id:approval.id,dismissRequest:true,expectedRevision:current.revision,expectedRequestHash:current.requestHash,...(comment.trim()?{comment:comment.trim()}:{})},preflight.capabilityRead);
    if(!receipt?.accepted)throw Error('Dismissal was not confirmed. Nothing was retried.');
   }else{
    if(!current.canDecide)throw Error('This request is no longer awaiting a decision. Your note is kept.');
    const receipt=await cardDispatch('approval.respond',{sessionId,id:approval.id,decision,expectedRequestHash:current.requestHash,...(comment.trim()?{comment:comment.trim()}:{})},preflight.capabilityRead);
    if(!receipt?.accepted)throw Error('The decision was not confirmed. Your note is kept; nothing was retried.');
    if(receipt.decisionApplied===false)setError('No decision was applied. The current request state is shown below; your note is kept.');
   }
   await read();
  }catch(e){
   if(mounted.current)setError(e.message);
   // Reconcile display only. Never repeat an uncertain decision.
   try{await read()}catch{}
  }finally{locked.current=false;if(mounted.current)setBusy(false)}
 };
 const statusMessage=!request?(approval.detail||'Checking permission…'):(!request.canDecide?(request.detail||approval.detail):'');
 const badge=request?.scopes?.length?formatScopes(request.scopes):undefined;
 const primaryActions=<>
  {request?.canDecide&&<><button type="button" className="a-primary" data-action="approval.respond" disabled={busy} onClick={()=>perform('approve')}><Check/>Allow</button><button type="button" className="a-soft" data-action="approval.respond" disabled={busy} onClick={()=>perform('deny')}>Deny</button></>}
  {request?.canDismiss&&<button type="button" className="a-soft" data-action="capability.revoke" disabled={busy} onClick={()=>perform('dismiss')}>Dismiss old request</button>}
 </>;
 const secondaryActions=<>
  <button type="button" className="a-link" data-action="capability.read" disabled={busy} onClick={async()=>{setReview(true);try{await read();setError('')}catch(e){setError(e.message)}}}>Review current scope</button>
  {onOpenAccess&&<button type="button" className="a-link" disabled={busy} onClick={onOpenAccess}>Access settings</button>}
 </>;
 const scopeReview=review&&snapshot&&<section className="a-interaction-details" aria-label="Current configuration scope">
  <h3>Current configuration scope</h3>
  <p>{snapshot.accessMode==='full'?'Full access is selected for this chat. An expired request does not turn it off.':snapshot.request.scopeCovered==null?'Coverage cannot be confirmed from the available scope and permission records.':snapshot.request.scopeCovered?'Existing permission covers the changes listed in this request. No new permission is needed for that scope.':'No current permission covers all changes listed in this request.'}</p>
  {request?.scopes?.length>0&&<p>Scopes: {request.scopes.join(', ')}. Applies to this conversation until stopped, revoked, or expired.</p>}
  <p>This review does not request permission, start work, or repeat an earlier operation. Dismissal does not undo any earlier effects.</p>
  {snapshot.grants.filter(grant=>grant.usable).length>0&&<ul>{snapshot.grants.filter(grant=>grant.usable).map(grant=><li key={grant.id}>{grant.effects.map(effect=>snapshot.effects[effect]||effect).join('; ')} — {grant.scopes.join(', ')}</li>)}</ul>}
  {snapshot.truncated&&<p>Showing the newest {snapshot.limit} saved grants. Coverage checks current applicable grants separately; an incomplete check stays unconfirmed.</p>}
  <button type="button" className="a-link" onClick={()=>setReview(false)}>Close scope review</button>
 </section>;
 const displayedEffects=request?.effects?.length>0?request.effects.map(effect=>snapshot?.effects?.[effect]||effect):[];
 return <InteractionCard as="div" data-approval-id={approval.id} attention={request?.canDecide?'pending':undefined}
  kind={eyebrow} kindHeading={!!eyebrow} badge={badge}
  title={request?.canDecide?'Allow configuration changes?':'Configuration request'}
  actions={primaryActions} secondaryActions={secondaryActions} extra={scopeReview}>
  <ApprovalRequestBody approval={approval}
   title={request?.canDecide?'Allow configuration changes?':'Configuration request'}
   prompt={request?.reason||approval.prompt||approval.description}
   details={request?.effects?.length>0?undefined:approval.details}
   effects={displayedEffects}
   scopeText={badge}/>
  {request?.effects?.length>0&&<ul className="a-interaction-effects">{request.effects.map(effect=><li key={effect}>{snapshot.effects[effect]||effect}</li>)}</ul>}
  {request?.expiresAt&&<p className="a-interaction-meta">Expires {new Date(request.expiresAt*1000).toLocaleString()}</p>}
  {statusMessage&&<p className="a-interaction-status" role="status">{statusMessage}</p>}
  {approval.deliveryError&&<p className="a-interaction-status" role="status">{approval.deliveryError}</p>}
  {(request?.canDecide||comment)&&<InteractionNote value={comment} onChange={setComment} disabled={busy}/>}
  {!request?.canDecide&&comment&&<p className="a-interaction-meta">Dismissal keeps this note in permission history only. It is not sent to Amplifier.</p>}
  {error&&<p className="a-interaction-error" role="alert">{error}</p>}
 </InteractionCard>;
}

const isProviderHandoff=row=>row?.kind==='provider-handoff'||row?.id?.startsWith('provider-handoff:');
const isSetupProxy=row=>row?.kind==='setup-proxy'||row?.id?.startsWith('setup-proxy:');
const isBrowserHandoff=row=>row?.kind==='browser-handoff'||row?.id?.startsWith('browser-handoff:');

export function approvalGroups(session){
 const approvals=session?.approvals||[];
 const pending=approvals.filter(row=>isBrowserHandoff(row)?!isTerminalBrowserHandoffState(resolveBrowserHandoffState(row)):(row.status==='pending'||!row.status));
 const retired=approvals.filter(row=>row.id?.startsWith('capability:')&&row.status==='expired'&&!row.dismissedAt);
 const history=approvals.filter(row=>(row.id?.startsWith('capability:')||isProviderHandoff(row)||isSetupProxy(row)||isBrowserHandoff(row))&&!pending.includes(row)&&!retired.includes(row));
 return {pending,retired,history};
}

// Read the same retained rows as chat, in their saved order. No grant lookup,
// runtime hydration or decision controls belong in this presentation.
export function PermissionHistory({session}){
 const {history}=approvalGroups(session);
 const labelFor=row=>{
  if(isProviderHandoff(row)){
   const outcome=typeof row.handoffOutcome==='string'?row.handoffOutcome:'';
   if(outcome==='granted')return 'Key shared once';
   if(outcome==='declined')return 'Key handoff declined';
   if(outcome==='failed')return 'Key handoff failed';
   if(outcome==='unavailable')return 'Key handoff unavailable';
   if(outcome==='unknown')return 'Key handoff outcome unknown';
   if(row.status==='deny'||row.status==='denied')return 'Key handoff declined';
   if(row.status==='expired')return 'Key handoff expired';
   if(row.status==='allow')return 'Key handoff approved (outcome unconfirmed)';
   return 'Key handoff outcome unknown';
  }
  if(isSetupProxy(row)){
   const outcome=typeof row.setupProxyOutcome==='string'?row.setupProxyOutcome:'';
   if(outcome==='active')return 'Local setup opened';
   if(outcome==='ended')return 'Local setup ended';
   if(outcome==='declined')return 'Local setup declined';
   if(outcome==='expired')return 'Local setup expired';
   if(outcome==='unavailable')return 'Local setup unavailable';
   if(outcome==='unknown')return 'Local setup outcome unknown';
   if(row.status==='deny'||row.status==='denied')return 'Local setup declined';
   if(row.status==='expired')return 'Local setup expired';
   if(row.status==='allow')return 'Local setup approved (outcome unconfirmed)';
   return 'Local setup outcome unknown';
  }
  if(isBrowserHandoff(row)){
   const state=resolveBrowserHandoffState(row);
   if(state==='completed')return 'Browser handoff completed';
   if(state==='cancelled')return 'Browser handoff cancelled';
   if(state==='expired')return 'Browser handoff expired';
   if(state==='unavailable')return 'Browser handoff unavailable';
   return 'Browser handoff outcome unknown';
  }
  return row.dismissedAt?'Dismissed old request':row.status==='allow'?'Permission allowed':row.status==='deny'||row.status==='denied'?'Permission denied':row.status;
 };
 return <div className="a-permission-history">
  <p className="a-caption">Saved permission decisions for this chat. Reading history does not request permission or restart work.</p>
  {!history.length&&<p>No permission history yet.</p>}
  {history.map(row=>{
   if(isBrowserHandoff(row)){
    const origin=safeHandoffOrigin(row.browserHandoff?.origin);
    const device=typeof row.browserHandoff?.deviceLabel==='string'&&row.browserHandoff.deviceLabel.trim()?row.browserHandoff.deviceLabel.trim():'';
    return <article key={row.id} data-permission-history-id={row.id}><strong>{labelFor(row)}</strong>{origin&&<p><code>{origin}</code>{device?` \u00b7 ${device}`:''}</p>}</article>;
   }
   return <article key={row.id} data-permission-history-id={row.id}><strong>{labelFor(row)}</strong><p>{row.prompt}</p>{row.detail&&<p>{row.detail}</p>}{row.comment&&<p>Note: {row.comment}</p>}{row.dismissalComment&&<p>History-only note: {row.dismissalComment}</p>}</article>;
  })}
 </div>;
}

export function ApprovalPanel({session,act,dispatch,freshnessKey,canvasDraft,onOpenAccess}){
 const {pending,retired,history}=approvalGroups(session);
 const [error,setError]=useState(''),[opening,setOpening]=useState(false);
 const openHistory=async()=>{
  setOpening(true);setError('');
  try{
   const receipt=await dispatch('view.update',{sessionId:session.id,patch:{settingsCanvas:false,canvasControlsExpanded:false,canvasDraft:{...canvasDraft,library:true,open:false,browser:false,delivery:'permissions'}}});
   if(!receipt?.accepted)throw Error(receipt?.error||'Permission history could not be opened. Nothing was retried.');
  }catch(e){setError(e.message)}finally{setOpening(false)}
 };
 if(!pending.length&&!retired.length&&!history.length)return null;
 const items=[...pending,...retired];
 const heading=pending.length?'Needs your attention':'Previous permission requests';
 return <>
 {(pending.length>0||retired.length>0)&&<section className="a-approvals" data-part="approvals" aria-label={heading} data-pending={pending.length>0||undefined} tabIndex={pending.length>0?-1:undefined}>
  {items.map((approval,index)=><ApprovalCard key={`${session.id}:${approval.id}`} approval={approval} sessionId={session.id} act={act} dispatch={dispatch} freshnessKey={freshnessKey} eyebrow={index===0?heading:undefined} onOpenAccess={onOpenAccess}/>)}
 </section>}
 {history.length>0&&<div className="a-permission-history-entry"><button type="button" className="a-link" aria-controls="workspace-canvas" disabled={opening} onClick={openHistory}>Permissions history ({history.length})</button>{error&&<p role="alert">{error}</p>}</div>}
 </>;
}

export function ApprovalCard({approval,sessionId,act,dispatch,freshnessKey,eyebrow,onOpenAccess}){
 if(approval.source==='external')return <ExternalApprovalCard key={JSON.stringify([sessionId,approval.id,approval.requestHash])} {...{approval,sessionId,act,eyebrow,onOpenAccess}}/>;
 if(approval.id?.startsWith('capability:'))return <CapabilityApprovalCard {...{approval,sessionId,dispatch,freshnessKey,eyebrow,onOpenAccess}}/>;
 if(isProviderHandoff(approval))return <ProviderHandoffApprovalCard key={JSON.stringify([sessionId,approval.id,approval.requestHash??null])} {...{approval,sessionId,act,eyebrow,onOpenAccess}}/>;
 if(isSetupProxy(approval))return <SetupProxyApprovalCard key={JSON.stringify([sessionId,approval.id,approval.requestHash??null])} {...{approval,sessionId,act,eyebrow,onOpenAccess}}/>;
 if(isBrowserHandoff(approval))return <BrowserHandoffCard key={JSON.stringify([sessionId,approval.id,approval.requestHash??null])} {...{approval,sessionId,act,eyebrow,onOpenAccess}}/>;
 return <NativeApprovalCard key={JSON.stringify([sessionId,approval.id,approval.requestHash??null])} {...{approval,sessionId,act,eyebrow,onOpenAccess}}/>;
}

function safeLoopbackDirectUrl(rawUrl,expectedHost,expectedPort,expectedScheme){
 if(typeof rawUrl!=='string'||!rawUrl.trim())return null;
 try{
  const parsed=new URL(rawUrl);
  if(parsed.protocol!==`${expectedScheme}:`)return null;
  if(parsed.username||parsed.password)return null;
  const host=parsed.hostname==='[::1]'?'::1':parsed.hostname;
  if(host!==expectedHost)return null;
  const port=parsed.port?Number(parsed.port):(parsed.protocol==='https:'?443:80);
  if(port!==expectedPort)return null;
  return parsed.href;
 }catch{return null}
}

function formatTtl(seconds){
 const whole=Math.max(1,Math.floor(seconds));
 if(whole<60)return `${whole} ${whole===1?'second':'seconds'}`;
 const mins=Math.floor(whole/60),rem=whole%60;
 const minPart=`${mins} ${mins===1?'minute':'minutes'}`;
 return rem?`${minPart} ${rem} ${rem===1?'second':'seconds'}`:minPart;
}

function SetupProxyApprovalCard({approval,sessionId,act,eyebrow,onOpenAccess}){
 const nonEmpty=value=>typeof value==='string'&&!!value.trim();
 const proxy=approval.setupProxy&&typeof approval.setupProxy==='object'?approval.setupProxy:null;
 const hasHash=nonEmpty(approval.requestHash);
 const validHost=proxy?.targetHost==='127.0.0.1'||proxy?.targetHost==='::1';
 const validPort=Number.isInteger(proxy?.targetPort)&&proxy.targetPort>=1&&proxy.targetPort<=65535;
 const validScheme=proxy?.scheme==='http'||proxy?.scheme==='https';
 const validTtl=typeof proxy?.ttlSeconds==='number'&&Number.isFinite(proxy.ttlSeconds)&&proxy.ttlSeconds>=1&&proxy.ttlSeconds<=7200;
 const validPath=isValidRedactedPath(proxy?.initialPath);
 const valid=hasHash&&!!proxy&&validHost&&validPort&&validScheme&&validTtl&&validPath
  &&nonEmpty(proxy.label)&&nonEmpty(proxy.purpose)&&proxy.providedByAssistant===true;
 const [busy,setBusy]=useState(false),[pendingDecision,setPendingDecision]=useState(''),[submitted,setSubmitted]=useState(false),[outcome,setOutcome]=useState(''),[error,setError]=useState('');
 const mounted=useRef(true),locked=useRef(false),current=useRef(null);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 const pending=approval.status==null||approval.status==='pending';
 const rendered={approval,sessionId};current.current=rendered;

 const respond=async decision=>{
  if(!mounted.current||current.current!==rendered||locked.current||!pending||!valid)return;
  locked.current=true;setBusy(true);setPendingDecision(decision);setSubmitted(true);setError('');
  try{
   const result=await act('approval.respond',{sessionId,id:approval.id,decision,expectedRequestHash:approval.requestHash});
   if(result?.accepted!==true||result.decisionApplied===false)throw Error(result?.error||'The setup decision was not confirmed. Check the conversation status; nothing was resent.');
   const state=typeof result?.result?.state==='string'?result.result.state:'';
   if(mounted.current&&state)setOutcome(state);
  }catch(e){if(mounted.current)setError(e.message)}
  finally{if(mounted.current)setBusy(false)}
 };

 const authority=valid?(proxy.targetHost==='::1'?`[::1]:${proxy.targetPort}`:`${proxy.targetHost}:${proxy.targetPort}`):'';
 const ttlLabel=valid?formatTtl(proxy.ttlSeconds):'';
 const directHref=valid?safeLoopbackDirectUrl(proxy.localDirectUrl,proxy.targetHost,proxy.targetPort,proxy.scheme):null;
 const outcomeText=outcome==='active'?'Local setup opened in Canvas.':outcome==='declined'?'Local setup declined. No connection was opened.':outcome==='unavailable'?'Local setup page is unavailable.':outcome==='expired'?'Setup request expired.':outcome==='ended'?'Setup session ended.':'Decision sent. Waiting for confirmation…';

 const primaryActions=<>
  <button type="button" className="a-primary" data-action="approval.respond" data-decision="allow"
   disabled={!pending||!valid||busy||submitted} onClick={()=>respond('allow')}><Check/>Open setup</button>
  <button type="button" className="a-soft" data-action="approval.respond" data-decision="deny"
   disabled={!pending||!valid||busy||submitted} onClick={()=>respond('deny')}>Decline</button>
  {directHref&&<a className="a-link" href={directHref} target="_blank" rel="noopener noreferrer" data-part="setup-proxy-local-link">Open directly on this computer</a>}
 </>;
 const secondaryActions=onOpenAccess&&<button type="button" className="a-link" disabled={busy} onClick={onOpenAccess}>Access settings</button>;

 return <InteractionCard as="div" data-approval-id={approval.id} data-approval-kind="setup-proxy" aria-busy={busy||undefined}
  attention={pending?'pending':undefined} kind={eyebrow} kindHeading={!!eyebrow} badge="Once-only local setup preview"
  title={approval.title||(valid?`Open local setup: ${proxy.label}`:'Open local setup page')}
  actions={primaryActions} secondaryActions={secondaryActions}>
  <p className="a-interaction-body">{approval.prompt}</p>
  {valid&&<dl className="a-interaction-meta" data-part="setup-proxy-summary">
   <dt>Service (provided by the assistant)</dt><dd>{proxy.label}</dd>
   <dt>Purpose (provided by the assistant)</dt><dd>{proxy.purpose}</dd>
   <dt>Host loopback address</dt><dd><code>{proxy.scheme}://{authority}{proxy.initialPath}</code>{proxy.queryRedacted?' (query parameters redacted)':''}</dd>
   <dt>Listening process</dt><dd>{nonEmpty(proxy.listenerProcess)?proxy.listenerProcess:'Not exposed on this host'}</dd>
   <dt>Session lifetime</dt><dd>{ttlLabel} (ends when closed or host restarts)</dd>
  </dl>}
  {valid&&<p className="a-interaction-meta" data-part="setup-proxy-isolation-note">Opens inside an isolated sandbox frame with no Amplifier cookies or account access. Never auto-approved by Full access.</p>}
  {error&&<p className="a-interaction-error" role="alert">{error}</p>}
  {!valid&&<p className="a-interaction-status" role="status">Local setup disclosures are incomplete. No decision can be sent.</p>}
  {!pending&&<p className="a-interaction-status" role="status">This setup request is no longer awaiting a decision.</p>}
  {submitted&&!error&&<p className="a-interaction-status" role="status">{busy?(pendingDecision==='deny'?'Declining local setup…':'Opening local setup…'):outcomeText}</p>}
 </InteractionCard>;
}

function ProviderHandoffApprovalCard({approval,sessionId,act,eyebrow,onOpenAccess}){
 const nonEmpty=value=>typeof value==='string'&&!!value.trim();
 const handoff=approval.handoff&&typeof approval.handoff==='object'?approval.handoff:null;
 const options=Array.isArray(handoff?.options)?handoff.options:[];
 const ineligible=(Array.isArray(handoff?.ineligible)?handoff.ineligible:[]).filter(item=>item&&typeof item==='object');
 const hasHash=nonEmpty(approval.requestHash);
 const validOptions=options.length>0
  &&options.every(option=>nonEmpty(option?.optionId)&&nonEmpty(option?.providerLabel)
   &&nonEmpty(option?.preview)&&nonEmpty(option?.provenance))
  &&new Set(options.map(option=>option.optionId)).size===options.length;
 const validDisclosures=!!handoff&&nonEmpty(handoff.target)&&nonEmpty(handoff.secretName)
  &&nonEmpty(handoff.deliveryMode)&&typeof handoff.replacesExisting==='boolean'
  &&nonEmpty(handoff.trustBoundaryDisclosure)&&nonEmpty(handoff.revocationDisclosure);
 const valid=hasHash&&validOptions&&validDisclosures;
 const [selected,setSelected]=useState(()=>validOptions&&options.length===1?options[0].optionId:'');
 const [busy,setBusy]=useState(false),[submitted,setSubmitted]=useState(false),[outcome,setOutcome]=useState(''),[error,setError]=useState('');
 const mounted=useRef(true),locked=useRef(false),current=useRef(null);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 const pending=approval.status==null||approval.status==='pending';
 const activeSelection=valid&&options.some(option=>option.optionId===selected)?selected:'';
 const rendered={approval,sessionId,activeSelection};current.current=rendered;

 const respond=async decision=>{
  if(!mounted.current||current.current!==rendered||locked.current||!pending||!valid)return;
  if(decision==='allow'&&!activeSelection)return;
  locked.current=true;setBusy(true);setSubmitted(true);setError('');
  try{
   const payload={sessionId,id:approval.id,decision,expectedRequestHash:approval.requestHash,
    ...(decision==='allow'?{optionId:activeSelection}:{})};
   const result=await act('approval.respond',payload);
   if(result?.accepted!==true||result.decisionApplied===false)throw Error(result?.error||'The handoff decision was not confirmed. Check the conversation status; nothing was resent.');
   const state=typeof result?.result?.state==='string'?result.result.state:'';
   if(mounted.current&&state)setOutcome(state);
  }catch(e){if(mounted.current)setError(e.message)}
  finally{if(mounted.current)setBusy(false)}
 };

 const outcomeText=outcome==='granted'?'Key copied once to target.':outcome==='declined'?'Key handoff declined. Nothing was copied.':outcome==='failed'?'Key handoff failed. Nothing was copied.':outcome==='unavailable'?'Key handoff is unavailable on this host.':outcome==='unknown'?'Key handoff outcome is unknown. Verify the target before requesting a new handoff.':'Decision sent. Waiting for confirmation…';
 const primaryActions=<>
  <button type="button" className="a-primary" data-action="approval.respond" data-decision="allow"
   disabled={!pending||!valid||!activeSelection||busy||submitted} onClick={()=>respond('allow')}><Check/>Share key once</button>
  <button type="button" className="a-soft" data-action="approval.respond" data-decision="deny"
   disabled={!pending||!valid||busy||submitted} onClick={()=>respond('deny')}>Decline</button>
 </>;
 const secondaryActions=onOpenAccess&&<button type="button" className="a-link" disabled={busy} onClick={onOpenAccess}>Access settings</button>;
 const badge=handoff?.replacesExisting===true?'Once-only key handoff — replaces existing key':'Once-only key handoff';
 const targetLabel=nonEmpty(handoff?.targetDisplayName)?handoff.targetDisplayName:(nonEmpty(handoff?.target)?handoff.target:'local app');

 return <InteractionCard as="div" data-approval-id={approval.id} data-approval-kind="provider-handoff" aria-busy={busy||undefined}
  attention={pending?'pending':undefined} kind={eyebrow} kindHeading={!!eyebrow} badge={badge}
  title={approval.title||`Share an AI API key with ${targetLabel}`}
  actions={primaryActions} secondaryActions={secondaryActions}>
  <p className="a-interaction-body">{approval.prompt}</p>
  {valid&&<dl className="a-interaction-meta" data-part="handoff-summary">
   <dt>Target</dt><dd>{targetLabel} ({handoff.target})</dd>
   <dt>Target secret slot</dt><dd>{handoff.secretName}</dd>
   <dt>Delivery method</dt><dd>{handoff.deliveryMode}</dd>
   <dt>Existing credential</dt><dd>{handoff.replacesExisting?'Replaces existing credential':'Creates new credential (nothing overwritten)'}</dd>
  </dl>}
  {valid&&<fieldset className="a-interaction-options" disabled={!pending||busy||submitted}>
   <legend>Choose one static API key to copy once</legend>
   {options.map(option=><label key={option.optionId} className="a-interaction-option">
    <input type="radio" name={`provider-handoff-${approval.id}`} value={option.optionId}
     checked={activeSelection===option.optionId} onChange={()=>setSelected(option.optionId)}/>
    <span><strong>{option.providerLabel}</strong> ({option.preview}) — {option.provenance}</span>
   </label>)}
  </fieldset>}
  {ineligible.length>0&&<div className="a-interaction-meta" data-part="handoff-ineligible">
   <strong>Not eligible for one-time key handoff</strong>
   <ul>{ineligible.map((item,idx)=><li key={nonEmpty(item.optionId)?item.optionId:nonEmpty(item.module)?item.module:`ineligible-${idx}`}><strong>{nonEmpty(item.providerLabel)?item.providerLabel:nonEmpty(item.optionId)?item.optionId:'Provider'}:</strong> {nonEmpty(item.reason)?item.reason:'Not eligible.'}</li>)}</ul>
  </div>}
  {validDisclosures&&<p className="a-interaction-meta" data-part="handoff-trust-disclosure">{handoff.trustBoundaryDisclosure}</p>}
  {validDisclosures&&<p className="a-interaction-meta" data-part="handoff-revocation-disclosure">{handoff.revocationDisclosure}</p>}
  {approval.expiresAt&&<p className="a-interaction-meta">Expires {new Date(approval.expiresAt*1000).toLocaleString()}</p>}
  {error&&<p className="a-interaction-error" role="alert">{error}</p>}
  {!valid&&<p className="a-interaction-status" role="status">Provider handoff disclosures or choices are incomplete. No decision can be sent.</p>}
  {!pending&&<p className="a-interaction-status" role="status">This handoff request is no longer awaiting a decision.</p>}
  {submitted&&!error&&<p className="a-interaction-status" role="status">{busy?'Sending your decision…':outcomeText}</p>}
 </InteractionCard>;
}

function ExternalApprovalCard({approval,sessionId,act,eyebrow,onOpenAccess}){
 const [busy,setBusy]=useState(false),[submitted,setSubmitted]=useState(false),[error,setError]=useState('');
 const mounted=useRef(true),locked=useRef(false),current=useRef(null);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 const kinds=['allow_once','allow_always','reject_once','reject_always'],options=approval.options;
 const valid=typeof approval.requestHash==='string'&&!!approval.requestHash&&Array.isArray(options)&&options.length>0
  &&options.every(option=>typeof option?.optionId==='string'&&!!option.optionId&&typeof option.name==='string'&&!!option.name.trim()&&kinds.includes(option.kind))
  &&new Set(options.map(option=>option.optionId)).size===options.length;
 const pending=approval.status==='pending';
 const rendered={approval,sessionId};current.current=rendered;
 const respond=async option=>{
  if(!mounted.current||current.current!==rendered||locked.current||!pending||!valid)return;
  locked.current=true;setBusy(true);setSubmitted(true);setError('');
  try{
   const result=await act('approval.respond',{sessionId,id:approval.id,
    decision:option.kind.startsWith('allow_')?'allow':'deny',optionId:option.optionId,expectedRequestHash:approval.requestHash});
   if(!result?.accepted||result.decisionApplied===false)throw Error(result?.error||'The decision was not confirmed. Check the conversation before trying again; nothing was resent.');
  }catch(e){if(mounted.current)setError(e.message)}
  finally{if(mounted.current)setBusy(false)}
 };
 const remembered=valid&&options.some(option=>option.kind.endsWith('_always'));
 const primaryActions=valid&&options.map(option=><button key={option.optionId} type="button"
  className={option.kind==='allow_once'?'a-primary':'a-soft'} data-action="approval.respond"
  disabled={!pending||busy||submitted} onClick={()=>respond(option)}>{option.name}</button>);
 const secondaryActions=onOpenAccess&&<button type="button" className="a-link" disabled={busy} onClick={onOpenAccess}>Access settings</button>;
 const locations=formatApprovalLocations(approval);
 const cardTitle=compactApprovalTitle(approval.title,'Approval requested');
 return <InteractionCard as="div" data-approval-id={approval.id} aria-busy={busy||undefined}
  attention={pending?'pending':undefined} kind={eyebrow} kindHeading={!!eyebrow}
  badge={`Requested by ${approval.agentLabel||'the external agent'}`}
  title={cardTitle}
  actions={primaryActions} secondaryActions={secondaryActions}>
  <ApprovalRequestBody approval={approval} title={approval.title||'Approval requested'}
   prompt={approval.prompt||approval.message||approval.description}
   details={approval.details} locations={locations} scopeText={approval.policyDescription}/>
  {approval.policyDescription&&<p className="a-interaction-meta">{approval.policyDescription}</p>}
  {remembered&&<p className="a-interaction-meta">{approval.policyDescription
   ?'Always choices apply to matching requests for this agent across chats. Review or revoke them in the agent’s approval settings.'
   :'The agent controls how an Always choice is remembered.'}</p>}
  {approval.authorityLifetime==='conversation'&&<p className="a-interaction-meta">An allowed operation remains subject to this conversation’s Stop, revocation and expiry.</p>}
  {approval.deliveryError&&<p className="a-interaction-status" role="status">{approval.deliveryError}</p>}
  {error&&<p className="a-interaction-error" role="alert">{error}</p>}
  {!valid&&<p className="a-interaction-status" role="status">The agent’s approval choices are unavailable. No decision was sent.</p>}
  {!pending&&<p className="a-interaction-status" role="status">This request is no longer awaiting a decision.</p>}
  {submitted&&!error&&<p className="a-interaction-status" role="status">{busy?'Sending your decision…':'Decision sent. Waiting for the agent to continue…'}</p>}
 </InteractionCard>;
}

function NativeApprovalCard({approval,sessionId,act,eyebrow,onOpenAccess}){
 const [comment,setComment]=useState(''),[busy,setBusy]=useState(false),[submitted,setSubmitted]=useState(false),[error,setError]=useState('');
 const locked=useRef(false),mounted=useRef(true),current=useRef(null);
 const rendered={approval,sessionId,comment};current.current=rendered;
 const awaiting=approval.status==null||approval.status==='pending';
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 const respond=async decision=>{
  if(!mounted.current||current.current!==rendered||locked.current||!awaiting)return;
  locked.current=true;setBusy(true);setSubmitted(true);setError('');
  try{
   const result=await act('approval.respond',{sessionId,id:approval.id,decision,...(comment.trim()?{comment:comment.trim()}:{})});
   if(result?.accepted!==true||result.decisionApplied===false)throw Error(result?.error||'No confirmed decision receipt was returned.');
  }catch(e){if(mounted.current)setError('Decision not confirmed. Check the chat’s current request before deciding again. Your note is kept; nothing was resent. '+e.message)}finally{if(mounted.current)setBusy(false)}
 };
 const primaryActions=<><button type="button" className="a-primary" data-action="approval.respond" disabled={!awaiting||busy||submitted} onClick={()=>respond('approve')}><Check/>Allow</button><button type="button" className="a-soft" data-action="approval.respond" disabled={!awaiting||busy||submitted} onClick={()=>respond('deny')}>Deny</button></>;
 const secondaryActions=onOpenAccess&&<button type="button" className="a-link" disabled={busy} onClick={onOpenAccess}>Access settings</button>;
 const locations=formatApprovalLocations(approval);
 const cardTitle=compactApprovalTitle(approval.title||approval.tool,'Approval requested');
 return <InteractionCard as="div" data-approval-id={approval.id} attention={awaiting?'pending':undefined}
  kind={eyebrow} kindHeading={!!eyebrow}
  title={cardTitle}
  actions={primaryActions} secondaryActions={secondaryActions}>
  <ApprovalRequestBody approval={approval} title={approval.title||approval.tool||'Approval requested'}
   prompt={approval.prompt||approval.message||approval.description}
   details={approval.details} locations={locations}/>
  {approval.deliveryError&&<p className="a-interaction-status" role="status">{approval.deliveryError}</p>}
  <InteractionNote value={comment} onChange={setComment} disabled={busy||submitted} placeholder="Add a note or suggest a different approach (optional)…"/>
  {error&&<p className="a-interaction-error" role="alert">{error}</p>}
  {!awaiting&&<p className="a-interaction-status" role="status">This request is no longer awaiting a decision.</p>}
  {submitted&&!error&&<p className="a-interaction-status" role="status">{busy?'Sending your decision…':'Decision sent. Waiting for the chat to update…'}</p>}
 </InteractionCard>;
}
