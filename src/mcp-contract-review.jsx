import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {AlertTriangle,Info} from 'lucide-react';
import './mcp-contract-review.css';

const REVIEW_STATUSES=['ready','reconnect_required','contract_changed','review_required'];
const PROMPT_STATUSES=['contract_changed','review_required'];

export function hasElevatedContractRisk(changes){
 if(!changes||typeof changes!=='object')return false;
 return Boolean(
  changes.requestedCspChanged||
  changes.requestedPermissionsChanged||
  changes.accountChanged||
  changes.connectionChanged||
  changes.hostAccountChanged||
  changes.permissionsWidened
 );
}

function hasAccountChange(changes){
 return Boolean(changes?.accountChanged||changes?.hostAccountChanged||changes?.connectionChanged);
}

function hasPermissionChange(changes){
 return Boolean(changes?.requestedCspChanged||changes?.requestedPermissionsChanged||changes?.permissionsWidened);
}

function formatList(items){
 if(items.length<=1)return items[0]||'';
 if(items.length===2)return `${items[0]} and ${items[1]}`;
 return `${items.slice(0,-1).join(', ')}, and ${items.at(-1)}`;
}

function buildSummary(changes,elevated){
 if(elevated){
  const reasons=[];
  if(hasAccountChange(changes))reasons.push('connection or account access');
  if(changes?.requestedCspChanged)reasons.push('network access');
  if(changes?.requestedPermissionsChanged||changes?.permissionsWidened)reasons.push('device or browser permissions');
  const scope=reasons.length?formatList(reasons):'permissions';
  const reloadNote=changes?.documentChanged?' Updating also reloads this view and resets unsaved edits.':'';
  return `This update changes requested ${scope}. Review Technical details before updating.${reloadNote}`;
 }
 if(!changes)return 'Update to use its new features, or keep your current view open. Reloading this view resets unsaved edits.';
 const base=changes.documentChanged
  ?'Reload to use its new features. Unsaved edits in this view will reset; permissions haven\u2019t changed.'
  :'Update to reconnect live features. Your current view stays open and permissions haven\u2019t changed.';
 return changes.previousDefinitionsAvailable===false
  ?`${base} Earlier tool details aren\u2019t available for comparison.`
  :base;
}

function buildDiffRows(changes){
 const rows=[];
 const push=(label,items)=>{if(items?.length)rows.push({label,value:items.join(', ')})};
 push('Added actions (not granted)',changes.added);
 push('Removed from this view',changes.removed);
 push('Removed from server catalog',changes.removedCatalog);
 push('Changed actions',(changes.changed||[]).map(tool=>`${tool.name} (${(tool.fields||[]).join(', ')})`));
 push('Launching action changes',changes.launcherChanged);
 return rows.length?rows:[{label:'Action changes',value:'None'}];
}

function TechnicalDetails({changes,busy,elevated,confirmed,onApplyAlternative}){
 if(!changes){
  return <p className="a-mcp-review-muted">
   {busy==='reading'||busy==='checking'?'Loading technical details\u2026':'Open to inspect action changes and requested permissions.'}
  </p>;
 }
 const rows=buildDiffRows(changes);
 const disabled=Boolean(busy)||(elevated&&!confirmed);
 const altLabel=changes.documentChanged
  ?'Approve existing actions without reloading'
  :'Reload updated live view (resets unsaved edits)';
 return <div className="a-mcp-review-tech">
  <p className="a-mcp-review-note">
   {hasAccountChange(changes)?'Connection or account changed. ':'Connection and account: unchanged. '}
   {hasPermissionChange(changes)?'Requested permissions changed. ':'Requested permissions unchanged. '}
   Network and device permissions remain denied by this host.
  </p>
  {changes.previousDefinitionsAvailable===false&&(
   <p className="a-mcp-review-note">Previous definitions are unavailable for this older view; a precise old-versus-new comparison cannot be shown.</p>
  )}
  <dl className="a-mcp-review-diff">
   {rows.map(row=><React.Fragment key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></React.Fragment>)}
  </dl>
  <p className="a-mcp-review-muted">Approval applies only to existing action names; new actions stay unavailable. Previous calls will not run again, and the document identity is retained.</p>
  <div className="a-mcp-review-alt">
   <button type="button" className="a-link" disabled={disabled} onClick={()=>onApplyAlternative(!changes.documentChanged)}>
    {altLabel}
   </button>
  </div>
  <pre className="a-mcp-review-json">{JSON.stringify({tools:changes.tools,csp:changes.requestedCsp,permissions:changes.requestedPermissions},null,2)}</pre>
 </div>;
}

function CompactReviewTrigger({needsReview,dismissed,busy,error,triggerRef,onReopen}){
 return <section className="a-mcp-contract-review a-mcp-review-compact" data-tone="neutral" aria-label="Tool updates">
  {needsReview&&dismissed&&<span className="a-mcp-review-compact-note">Tool update available</span>}
  <button ref={triggerRef} type="button" className="a-link" disabled={Boolean(busy)} onClick={onReopen}>
   {busy==='reading'?'Checking tool changes\u2026':'Review tool changes'}
  </button>
  {error&&<p role="alert" className="a-mcp-review-error">{error}</p>}
 </section>;
}

function ReviewBanner({changes,elevated,busy,error,confirmed,detailsOpen,headingRef,onConfirm,onToggleDetails,onUpdate,onKeepCurrent,onApplyAlternative}){
 const isBusy=Boolean(busy);
 const willReset=Boolean(changes?.documentChanged);
 const primaryLabel=busy==='checking'
  ?'Checking update\u2026'
  :busy==='applying'
   ?(willReset?'Reloading view\u2026':'Updating view\u2026')
   :willReset?'Reload and reset edits':'Update view';
 return <section
  className="a-mcp-contract-review a-mcp-review-banner"
  data-tone={elevated?'warning':'info'}
  data-expanded={detailsOpen||elevated?'true':'false'}
  aria-label={elevated?'Permission changes need confirmation':'Tool update available'}
 >
  <div className="a-mcp-review-body">
   <div className="a-mcp-review-head">
    {elevated?<AlertTriangle className="a-mcp-review-icon" aria-hidden="true"/>:<Info className="a-mcp-review-icon" aria-hidden="true"/>}
    <div className="a-mcp-review-copy">
     <h3 ref={headingRef} tabIndex={-1} className="a-mcp-review-title">
      {elevated?'Permission changes need confirmation':'This tool was updated'}
     </h3>
     <p className="a-mcp-review-summary">{buildSummary(changes,elevated)}</p>
    </div>
   </div>
   {elevated&&(
    <label className="a-mcp-review-confirm">
     <input type="checkbox" disabled={isBusy} checked={confirmed} onChange={event=>onConfirm(event.target.checked)}/>
     <span>I have reviewed the permission changes and want to update this view{changes?.documentChanged?' (replaces this view and resets unsaved edits)':''}.</span>
    </label>
   )}
   <details className="a-mcp-review-details" open={detailsOpen} onToggle={onToggleDetails}>
    <summary>Technical details</summary>
    <TechnicalDetails changes={changes} busy={busy} elevated={elevated} confirmed={confirmed} onApplyAlternative={onApplyAlternative}/>
   </details>
   {error&&<p role="alert" className="a-mcp-review-error">{error}</p>}
  </div>
  <div className="a-mcp-review-actions">
   <button type="button" className="a-primary" disabled={isBusy||elevated&&!confirmed} onClick={onUpdate}>
    {primaryLabel}
   </button>
   <button type="button" className="a-soft" disabled={isBusy} onClick={onKeepCurrent}>
    Keep current view
   </button>
  </div>
 </section>;
}

export function McpContractReview({canvas,recovery,command,onApplied}){
 const [review,setReview]=useState(null);
 const [busy,setBusy]=useState('');
 const [error,setError]=useState('');
 const [confirmed,setConfirmed]=useState(false);
 const [detailsOpen,setDetailsOpen]=useState(false);
 const [dismissed,setDismissed]=useState(false);
 const generation=useRef(0),heading=useRef(null),trigger=useRef(null),focusNext=useRef(null);

 useLayoutEffect(()=>{
  if(focusNext.current&&!busy){
   (focusNext.current==='heading'?heading:trigger).current?.focus();
   focusNext.current=null;
  }
 },[review,busy,dismissed]);

 useEffect(()=>{
  generation.current++;focusNext.current=null;
  setReview(null);setBusy('');setError('');setConfirmed(false);setDetailsOpen(false);setDismissed(false);
  return()=>{generation.current++};
 },[canvas.id,canvas.revision,canvas.readOnlyVersion,recovery?.bindingRevision]);

 if(!recovery||!REVIEW_STATUSES.includes(recovery.status)||canvas.readOnlyVersion)return null;

 const needsReview=PROMPT_STATUSES.includes(recovery.status);
 const changes=review?.changes||null;
 const elevated=hasElevatedContractRisk(changes);

 const runScoped=async(mode,work)=>{
  const request=++generation.current;
  setBusy(mode);setError('');
  try{return await work(request)}
  catch(err){if(generation.current===request)setError(err.message);return null}
  finally{if(generation.current===request)setBusy('')}
 };

 const finishApply=async()=>{
  focusNext.current='trigger';
  setReview(null);setConfirmed(false);setDetailsOpen(false);setDismissed(false);
  await onApplied();
 };

 const sendUpdate=(targetReview,replaceDocument)=>command('smartTools.updateView',{
  canvasId:canvas.id,
  expectedBindingRevision:targetReview.bindingRevision,
  reviewedContract:targetReview.fingerprint,
  replaceDocument,
  discardLocalInput:replaceDocument,
 });

 const read=(focusTarget='heading')=>runScoped('reading',async request=>{
  const value=await command('smartTools.reviewView',{canvasId:canvas.id,expectedBindingRevision:recovery.bindingRevision});
  if(generation.current===request){
   setReview(value);setConfirmed(false);
   focusNext.current=hasElevatedContractRisk(value?.changes)?'heading':focusTarget;
  }
  return value;
 });

 const submitUpdate=(targetReview,replaceDocument)=>runScoped('applying',async request=>{
  await sendUpdate(targetReview,replaceDocument);
  if(generation.current===request)await finishApply();
 });

 const updateNow=()=>{
  if(review){
   if(elevated&&!confirmed)return Promise.resolve();
   return submitUpdate(review,Boolean(review.changes?.documentChanged));
  }
  return runScoped('checking',async request=>{
   const value=await command('smartTools.reviewView',{canvasId:canvas.id,expectedBindingRevision:recovery.bindingRevision});
   if(generation.current!==request)return;
   if(hasElevatedContractRisk(value?.changes)||value?.changes?.previousDefinitionsAvailable===false||value?.changes?.documentChanged){
    setReview(value);setConfirmed(false);focusNext.current='heading';
    return;
   }
   setBusy('applying');
   await sendUpdate(value,false);
   if(generation.current===request)await finishApply();
  });
 };

 const keepCurrent=()=>{
  focusNext.current='trigger';
  setReview(null);setConfirmed(false);setDetailsOpen(false);setError('');
  if(needsReview)setDismissed(true);
 };

 const reopen=()=>{
  if(needsReview&&dismissed){setDismissed(false);setError('');focusNext.current='heading';return}
  read('heading');
 };

 const onToggleDetails=event=>{
  const open=Boolean(event.currentTarget.open);
  setDetailsOpen(open);
  if(open&&!review&&!busy)read(null);
 };

 if(!review&&(!needsReview||dismissed)){
  return <CompactReviewTrigger needsReview={needsReview} dismissed={dismissed} busy={busy} error={error} triggerRef={trigger} onReopen={reopen}/>;
 }

 return <ReviewBanner
  changes={changes}
  elevated={elevated}
  busy={busy}
  error={error}
  confirmed={confirmed}
  detailsOpen={detailsOpen}
  headingRef={heading}
  onConfirm={setConfirmed}
  onToggleDetails={onToggleDetails}
  onUpdate={updateNow}
  onKeepCurrent={keepCurrent}
  onApplyAlternative={replaceDocument=>review&&submitUpdate(review,replaceDocument)}
 />;
}
