import {AppReloadNotice} from './app-reload.jsx';
import {AttentionReview,ReadWhenVisible,useReadVisible} from './attention';
import {updateOverview,updateBatchLabel} from './update-overview';
import {ActivityRegion} from './activity-region';
import {useListFilter} from './list-filter.jsx';
import {ResultNotice} from './settings-ui';
import React from 'react';
import {RefreshCw,Download,Check,ArrowUpCircle,AlertCircle,Pin,Clock3,LoaderCircle,Wrench,Copy} from 'lucide-react';
import './updates.css';
import {UpdateDiagnostics} from './update-diagnostics.jsx';
import {UpdateSupport} from './update-support.jsx';
import {updateClientDiagnostics} from './update-diagnostics.js';
import {UpdateBlockers,UpdateRestart,SafeUpdate,UpdateAction} from './update-restart.jsx';
import {SmartToolUpdateResults} from './smart-tool-update-results.jsx';
import {ReleaseHistory,ReleaseNotices,UpdateReleaseSummary} from './release-notes.jsx';
import {useNativeWindowState} from './native-window.jsx';
const INTEGRITY_REASONS=new Set(['bundle-unlisted-file','bundle-missing-file','bundle-file-modified','bundle-manifest-mismatch','launcher-mismatch']);
const UPDATE_STEPS=[['check','Check'],['download','Download'],['verify','Verify'],['restart','Restart']];
export function desktopUpdateNotice(nativeUpdates,nativeLocal,deviceName){
 if(!nativeUpdates)return null;
 const summary=String(nativeUpdates.summary||'');
 if(nativeUpdates.canFinish||/continue update|reopen.*finish/i.test(summary)){
  return {
   ready:true,
   message:'Desktop app update is ready. Reopen Amplifier to finish.',
   button:'Reopen to finish',
   action:nativeUpdates.canFinish||nativeUpdates.canUpdate?'update-install':'update-check',
  };
 }
 // macOS sets `canUpdate: true` whenever idle (capability flag, not update availability).
 // Only show a desktop-update callout when the native shell reports an actual update.
 const lines=summary.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
 const explicitlyAvailable=lines.some(line=>/\b(?:app|desktop)\s+update\s+(?:is\s+)?available\b/i.test(line)&&!/\b(?:no|not|un)\w*\b/i.test(line));
 if(nativeUpdates.canUpdate&&explicitlyAvailable){
  return {
   ready:false,
   message:nativeLocal?'A desktop app update is also available for this computer.':`Desktop app update available on ${deviceName||'this computer'}.`,
   button:'Update desktop app',
   action:'update-install',
  };
 }
 return null;
}
function activeStepIndex({localAction,updates,overview}){
 if(updates.pendingRestart||updates.activation==='installing'||updates.activation==='starting'||updates.phase==='activating'||updates.phase==='app-staged'||updates.phase==='staged'||overview.waiting)return 3;
 if(updates.phase==='validating')return 2;
 if(updates.phase==='staging'||localAction==='install')return 1;
 if(updates.phase==='checking'||updates.applicationCheckPending||localAction==='check')return 0;
 return -1;
}
const sourceName=row=>row.label.split('/').pop().replace(/^amplifier-(bundle-|module-)/,'');
const alphabetical=(a,b)=>sourceName(a).localeCompare(sourceName(b),undefined,{sensitivity:'base',numeric:true})||a.label.localeCompare(b.label)||String(a.ref||'').localeCompare(String(b.ref||''))||String(a.current||'').localeCompare(String(b.current||''));
const labels={skipped:'This version was skipped',update:'Update available',unavailable:'Component update unavailable',current:'Current',pinned:'Fixed version (kept as configured)',check_failed:'Check failed',local_changes:'Local changes',not_checked:'Not checked',release_channel_needed:'Release channel not configured',historical:'Older saved configuration'};
const componentUnavailable=row=>row.prebuiltUnavailable||row.status==='unavailable';
const componentResultLabels={failed:'Failed — working version retained','dependency-held':'Dependency-held — working version retained','awaiting-adoption':'Awaiting adoption',updated:'Updated'};
function componentResults(updates){
 const sources=new Map();
 for(const row of updates.items||[]){
  sources.set(row.id,row);
  for(const member of row.members||[])sources.set(member.id,{...member,label:member.package||member.label||row.label,updateTier:row.updateTier});
 }
 // Names come only from the public source inventory, never private receipt fields.
 return (updates.componentResults||[]).filter(row=>Object.hasOwn(componentResultLabels,row.status)).map(row=>({
  id:row.id,status:row.status,revision:/^[a-f0-9]{40}$/.test(row.revision||'')?row.revision:null,
  label:sources.get(row.id)?.label||'Component no longer listed',updateTier:sources.get(row.id)?.updateTier,
 }));
}
function ComponentResults({results}){
 if(!results.length)return null;
 return <div aria-label="Component update results" data-part="component-update-results">
  <h4>Component update results</h4>
  <ul>{results.map(row=><li key={row.id}><strong>{row.label}</strong>{' · '}{componentResultLabels[row.status]}{row.revision&&<> · <code title={row.revision}>{row.revision.slice(0,7)}</code></>}</li>)}</ul>
  <p className="a-caption">Updated means the component generation was promoted for new work, not that every running conversation has switched. Awaiting adoption is not a completed update.</p>
 </div>;
}
function SourceList({items,state,act,id}){
 const [shown,filter,query]=useListFilter(state,act,id,[...items].sort(alphabetical),row=>[row.label,row.id,row.kind,row.status,row.ref,row.detail,row.prebuiltDetail,row.usage,...(row.usageEvidence||[]),...(row.members||[]).flatMap(member=>[member.package,member.subdirectory,member.kind])],'Filter update sources');
 return <>{(items.length>6||query)&&filter}<ul id={id+'-list'} className="a-update-list a-source-list">{shown.map(item=>{
 const issue=['check_failed','local_changes'].includes(item.status),held=componentUnavailable(item),Icon=issue?AlertCircle:item.status==='pinned'?Pin:held||item.status==='historical'?Clock3:item.status==='update'?ArrowUpCircle:Check;
 const unread=state.attention?.items?.some(i=>i.id==='source:'+item.id&&!i.read),outcome=componentResultLabels[item.sourceUpdate];
 return <li key={item.id}><div className="a-source-line"><Icon className={issue?'a-source-warning':'a-source-status'} aria-label={item.status==='unavailable'?labels.unavailable:outcome||labels[item.status]||item.status}><title>{item.detail||item.prebuiltDetail||outcome||labels[item.status]||item.status}</title></Icon>{unread&&<span className="a-unread-dot" aria-label="Unread"/>}<ReadWhenVisible item={state.attention?.items?.find(i=>i.id==='source:'+item.id)} act={act}><strong title={item.label}>{sourceName(item)}</strong></ReadWhenVisible>{item.cacheCopies>1&&<span title="Source cache copies">×{item.cacheCopies}</span>}<span className="a-source-ref">{item.ref||item.kind}</span><code title={item.current&&item.latest?item.current+' → '+item.latest:undefined}>{item.current?.slice(0,7)}{item.latest&&item.latest!==item.current?' → '+item.latest.slice(0,7):''}</code></div>
 {outcome&&<p className="a-caption">{outcome}</p>}
 {held&&<ResultNotice phase="neutral" message={labels.unavailable} detail={item.prebuiltDetail||item.detail}/>}
 {(item.members?.length>1||item.package)&&<details className="a-source-roles"><summary>{item.packageCount?`${item.packageCount} package${item.packageCount===1?'':'s'} · `:''}Source details</summary><p className="a-caption">{item.label}</p><ul>{(item.members||[item]).map(member=><li key={member.id}><strong>{member.package||'Source cache'}</strong>{member.subdirectory&&<code>{member.subdirectory}</code>}<span>{member.kind}{member.usage==='unknown'?' · Usage unknown':''}{componentResultLabels[member.sourceUpdate]?' · '+componentResultLabels[member.sourceUpdate]:''}</span></li>)}</ul></details>}{item.usage&&<p className="a-caption">{item.usage==='configured'?'Configured: '+(item.usageEvidence||[]).join(', '):item.usage==='installed'?'Installed Smart Tool.':'Usage unknown; it may still be needed.'}</p>}{(issue||item.kind==='history'||item.runnerKind)&&<ResultNotice phase={item.status==='check_failed'?'error':'neutral'} message={item.detail||labels[item.status]}/>}{item.sourceIssues?.length>0&&<ul>{item.sourceIssues.map((entry,index)=><li key={index} style={{overflowWrap:'anywhere'}}><strong>{entry.reference||'Settings'}</strong><p>{entry.reason}</p>{entry.workspace&&<p>{entry.workspace}</p>}{entry.sessionId&&<p>Session ID: <code>{entry.sessionId}</code></p>}{entry.appSessionId&&<button type="button" className="a-soft" data-action="session.select" onClick={async()=>{const result=await act('session.select',{id:entry.appSessionId});if(result&&result.accepted!==false)await act('view.update',{patch:{panel:null}})}}>Open conversation</button>}</li>)}</ul>}</li>;
 })}</ul></>;
}
function ComponentSummary({updates,items,busy,results}){
 const sequence=updates.sequence||{};
 return <div className="a-update-summary" aria-label="Component update summary">{[['included','Included components'],['other','Other components']].map(([tier,label])=>{
  const rows=items.filter(row=>(row.updateTier||'other')===tier);
  const summary=sequence[tier]||{status:updates.lastCheck?'current':'waiting',available:rows.filter(row=>row.status==='update').length,issues:rows.filter(row=>['check_failed','local_changes'].includes(row.status)).length};
  const outcomes=results.filter(row=>(row.updateTier||'other')===tier);
  const issues=Math.max(summary.issues||0,rows.filter(row=>['check_failed','local_changes'].includes(row.status)).length,outcomes.filter(row=>['failed','dependency-held'].includes(row.status)).length);
  const awaiting=outcomes.filter(row=>row.status==='awaiting-adoption').length;
  const unavailable=rows.some(componentUnavailable);
  const checking=busy&&updates.phase==='checking'&&sequence.stage===tier;
  const text=checking?'Checking…':awaiting?`${awaiting} awaiting adoption${issues?` · ${issues} need attention`:''}`:summary.available?`${summary.available} available${summary.missing?` · ${summary.missing} to install`:''}${issues?` · ${issues} need attention`:''}`:issues?`${issues} need attention`:['failed','check_failed','interrupted'].includes(summary.status)?'Needs attention':unavailable?labels.unavailable:summary.status==='attention'?'Needs attention':summary.status==='waiting'?(sequence.stage==='application'?'After app update':tier==='other'?'After included components':'Not checked'):summary.protected?`${summary.protected} kept as configured`:'Up to date';
  return <div key={tier}><span>{label}</span><strong>{text}</strong></div>;
 })}</div>;
}
export function UpdateSettings({state,act,native=null,nativeSettings=false}){
 const nativeWindow=useNativeWindowState();
 const nativeState=native?.state||null;
 const nativeUpdates=nativeState?.updates||null;
 const nativeLocal=!!(nativeState&&nativeState.connectedHost?.isLocal===true);
 const unread=(state.attention?.items||[]).filter(item=>item.page==='updates'&&!item.read),releaseUnread=unread.filter(item=>item.id.startsWith('release-notice:')),componentUnread=unread.filter(item=>!item.id.startsWith('release-notice:'));
 const updates=state.updates||{},options=state.settings?.updates||{},replacement=updates.pendingReplacement!=null;
 const overview=updateOverview(updates,options,state.attention?.items),busy=replacement||overview.active,pending=overview.pending;
 const retryInstallation=overview.current?.status==='action-required'&&overview.current.action==='install';
 const intervalHours=options.intervalHours??4,legacyInterval=![1,4,8,24].includes(intervalHours);
 const application=updates.application||(updates.items||[]).find(item=>item.kind==='app')||{};
 const channel=options.channel||'recommended';
 const channelDetail=application.channel===channel&&(application.releaseBehind)?application.detail:null;
 const items=(updates.items||[]).filter(item=>item.kind!=='app'&&item.id!=='application');
 const results=componentResults(updates);
 const available=items.filter(item=>item.status==='update').sort(alphabetical),issues=items.filter(item=>componentUnavailable(item)||['check_failed','local_changes'].includes(item.status));
 const unknown=items.filter(item=>item.usage==='unknown'),configuredIssues=issues.filter(item=>item.usage!=='unknown');
 const unknownIssues=issues.filter(item=>item.usage==='unknown');
 const unknownSummary=[['check_failed','check failed'],['local_changes','with local changes'],['update','with updates'],['unavailable','with component updates unavailable'],['pinned','pinned'],['current','current'],['not_checked','not checked']].map(([status,label])=>[unknown.filter(item=>item.status===status).length,label]).filter(([count])=>count).map(([count,label])=>`${count} ${label}`).join(', ');
 const {application:appStatus}=overview;
 const AppIcon=appStatus.state==='current'?Check:appStatus.state==='update'?ArrowUpCircle:appStatus.state==='failed'?AlertCircle:Clock3;
 const statusRef=React.useRef(null);useReadVisible(unread.filter(item=>item.id==='updates:pending'||item.id==='source:application'),act,statusRef);
 const expanded=!!state.view?.maintenanceDraft?.updatesExpanded;
 const advancedRef=React.useRef(null),advancedId=React.useId();
 const diagnosticsExpanded=!!state.view?.maintenanceDraft?.updateDiagnosticsExpanded;
 const currentIssue=!!overview.current?.actionRequired||appStatus.state==='failed';
 const autoOpenAdvanced=overview.current?.action==='sources'||(appStatus.state==='failed'&&overview.tone!=='error');
 const [detailsOpen,setDetailsOpen]=React.useState(()=>autoOpenAdvanced||expanded||diagnosticsExpanded);
 const [detailsNotice,setDetailsNotice]=React.useState('');
 const [localAction,setLocalAction]=React.useState('');
 const [quickDiagNotice,setQuickDiagNotice]=React.useState('');
 React.useEffect(()=>{if(autoOpenAdvanced)setDetailsOpen(true)},[autoOpenAdvanced]);
 React.useEffect(()=>{if(expanded||diagnosticsExpanded)setDetailsOpen(true)},[expanded,diagnosticsExpanded]);
 React.useEffect(()=>{if(localAction&&(overview.processing||overview.tone==='error'||updates.lastCheck||updates.lastAttempt))setLocalAction('')},[updates.phase,updates.lastCheck,updates.lastAttempt,overview.processing,overview.tone]);
 function revealDetails(action){
  const sources=action==='sources';
  setDetailsOpen(true);
  setDetailsNotice(sources?'Source details opened below.':'Update log opened below.');
  const heading=advancedRef.current?.querySelector?.('summary');
  heading?.focus?.({preventScroll:true});
  heading?.scrollIntoView?.({block:'center'});
  try{
   Promise.resolve(act('view.update',{patch:{maintenanceDraft:{...state.view?.maintenanceDraft,updatesExpanded:sources,updateDiagnosticsExpanded:!sources}}}))
    .then(receipt=>{if(receipt?.accepted===false)setDetailsNotice('Details are open, but the view preference could not be saved.')})
    .catch(()=>setDetailsNotice('Details are open, but the view preference could not be saved.'));
  }catch{setDetailsNotice('Details are open, but the view preference could not be saved.')}
 }
 async function triggerCheck(){
  setLocalAction('check');
  try{await Promise.resolve(act('updates.check'))}
  finally{setLocalAction('')}
 }
 async function triggerInstall(){
  setLocalAction('install');
  try{await Promise.resolve(act('updates.install'))}
  finally{setLocalAction('')}
 }
 async function copyQuickDiagnostics(){
  setQuickDiagNotice('Collecting diagnostics\u2026');
  try{
   const client=updateClientDiagnostics(state);
   const reply=await act('updates.diagnostics');
   if(!reply?.accepted||!reply.result)throw Error('Diagnostics could not be collected.');
   await navigator.clipboard.writeText(JSON.stringify({...reply.result,client},null,2));
   setQuickDiagNotice('Diagnostics copied.');
  }catch{
   setQuickDiagNotice('Open Advanced details below to copy or save diagnostics.');
   setDetailsOpen(true);
  }
 }
 const controlsBusy=busy||overview.busy||localAction!=='',disabledReason=controlsBusy?overview.detail:pending?overview.detail:overview.blocked?(application.detail||'App updates are unavailable for this installation.'):'';
 const canRefreshQueued=!!updates.pendingApp&&!updates.pendingApp.featureSelection&&!updates.pendingRelease&&overview.toolResultsIndependent&&!updates.pendingRestart&&!replacement&&!busy;
 const canRefreshRunner=overview.runnerOnlyPending&&!replacement&&!busy;
 const checkDisabled=!!updates.applicationCheckPending||localAction!==''||(!canRefreshQueued&&!canRefreshRunner&&(controlsBusy||!!pending));
 const change=patch=>act('settings.update',{patch:{updates:patch}});
 const keepUpToDate=options.autoCheck!==false&&options.autoInstall!==false;
 function toggleKeepUpToDate(enabled){
  void change(enabled?{autoCheck:true,autoInstall:true}:{autoInstall:false});
  if(native&&typeof nativeUpdates?.automatic==='boolean'&&nativeUpdates.automatic!==enabled&&!native.pending){
   void native.perform('update-automatic',{value:enabled});
  }
 }
 const failureReason=updates.diagnostics?.lastFailure?.reason||updates.diagnostics?.lastFailure?.probe?.reason||null;
 const needsNativeRepair=overview.tone==='error'&&INTEGRITY_REASONS.has(failureReason)&&nativeState?.localService?.canRepair===true;
 const stepIndex=activeStepIndex({localAction,updates,overview});
 const isProcessing=overview.processing||!!updates.applicationCheckPending||localAction!=='';
 const heroTone=isProcessing?'working':overview.tone;
 const heroTitle=localAction==='check'?'Checking for updates':localAction==='install'?'Starting update':overview.title;
 const heroDetail=localAction==='check'?'Checking for the latest Amplifier release\u2026':localAction==='install'?'Preparing the update in the background\u2026':overview.detail;
 const deviceHeading=nativeState?(nativeLocal?`Amplifier on ${nativeState.deviceName}`:nativeState.connectedHost?.name?`Amplifier on ${nativeState.connectedHost.name}`:null):null;
 const malformedNotes=application.releaseNotes!==undefined&&(!Array.isArray(application.releaseNotes)||application.releaseNotes.some(entry=>!entry||typeof entry!=='object'||!Array.isArray(entry.changes)));
 const hasImportantNotices=releaseUnread.length>0||!!application.releaseNotesWarning||malformedNotes||!!state.attention?.items?.some(item=>item.id.startsWith('release-notice:'))||(Array.isArray(application.releaseNotes)&&application.releaseNotes.some(entry=>Array.isArray(entry?.notices)&&entry.notices.length>0));
 const checkLabel=updates.applicationCheckPending||localAction==='check'?'Checking\u2026':canRefreshQueued?'Check for newer release':canRefreshRunner?'Check for updates':controlsBusy?(overview.waiting?'Update queued':updates.phase==='checking'?'Checking\u2026':updates.phase==='staging'||localAction==='install'?'Downloading\u2026':updates.phase==='validating'?'Verifying\u2026':'Finishing update\u2026'):pending?'Waiting for update\u2026':overview.current?.action==='check'&&overview.current.component!==(application.label||'Amplifier Unified')?'Check current components':'Check for updates';
 const desktopNotice=desktopUpdateNotice(nativeUpdates,nativeLocal,nativeState?.deviceName);
 const currentSummary=<div ref={statusRef} className="a-app-update a-update-hero" data-tone={heroTone} data-part="application-update" aria-label="Overall update status" role="status" aria-live="polite">
   {deviceHeading&&<p className="a-update-hero-device">{deviceHeading}</p>}
   <div className="a-update-overall">{heroTone==='error'?<AlertCircle/>:heroTone==='ready'?<Check/>:heroTone==='available'?<ArrowUpCircle/>:isProcessing?<LoaderCircle className="a-progress-spinner" aria-hidden="true"/>:<Clock3/>}<div><h4>{heroTitle}</h4><p id="update-action-status">{heroDetail}</p></div></div>
   <p className="a-update-version-line">Amplifier {application.current||'version not reported'}{application.latest&&application.latest.replace(/^v/,'')!==application.current?.replace(/^v/,'')?' \u00b7 Latest '+application.latest:''}{nativeLocal&&nativeState?.appVersion?' \u00b7 Desktop app '+nativeState.appVersion:''}{updates.lastCheck?' \u00b7 Checked '+new Date(updates.lastCheck*1000).toLocaleString():''}</p>
   {stepIndex>=0&&heroTone!=='error'&&<ol className="a-update-steps" aria-label="Update progress">{UPDATE_STEPS.map(([key,label],idx)=><li key={key} data-step={idx<stepIndex?'done':idx===stepIndex?'active':'upcoming'}><span className="a-update-step-dot" aria-hidden="true"/><span>{label}</span></li>)}</ol>}
   {application.status==='check_failed'&&['working','available'].includes(overview.tone)&&<p className="a-caption a-wrap" data-part="application-check-attention">Application check needs attention. {application.detail||'The published application release could not be checked.'} Component results are separate.</p>}
   {desktopNotice&&native&&<div className="a-update-desktop-callout"><span>{desktopNotice.message}</span><button type="button" className={desktopNotice.ready?'a-primary':'a-soft'} disabled={!!native.pending} onClick={()=>native.perform(desktopNotice.action)}>{native.pending===desktopNotice.action?'Working\u2026':desktopNotice.button}</button></div>}
   {overview.waiting&&!overview.runnerOnlyPending&&<UpdateBlockers updates={updates} act={act}/>}
   <UpdateAction continuation={false}/>
   <div className="a-dialog-actions a-update-hero-actions">
    {needsNativeRepair&&<button type="button" className="a-primary" disabled={!!native.pending} onClick={()=>native.perform('repair')}><Wrench aria-hidden="true"/><span>{native.pending==='repair'?'Opening repair\u2026':'Repair installation\u2026'}</span></button>}
    {!updates.updateAction?.target&&overview.installable&&!controlsBusy&&<button className={needsNativeRepair?'a-soft':'a-primary'} disabled={overview.blocked} aria-describedby={disabledReason?"update-action-status":undefined} data-action="updates.install" onClick={triggerInstall}><Download/><span>{retryInstallation?'Retry installation':overview.tone==='error'?'Try update again':'Update Amplifier'}</span></button>}
    <button className={overview.installable||needsNativeRepair?'a-soft':'a-primary'} disabled={checkDisabled} aria-describedby={checkDisabled&&disabledReason?"update-action-status":undefined} data-action="updates.check" onClick={triggerCheck}><RefreshCw className={isProcessing?"a-progress-spinner":undefined}/><span>{checkLabel}</span></button>
    {['sources','diagnostics'].includes(overview.current?.action)&&<button type="button" className="a-soft" data-action="view.update" data-recovery-action={overview.current.action} aria-controls={advancedId} aria-expanded={detailsOpen} onClick={()=>revealDetails(overview.current.action)}>{overview.current.action==='sources'?'Review source details':'View details'}</button>}
    {overview.tone==='error'&&<button type="button" className="a-soft" onClick={copyQuickDiagnostics}><Copy aria-hidden="true"/><span>Copy diagnostics</span></button>}
    {controlsBusy&&<button className="a-link" data-action="view.update" onClick={()=>act('view.update',{patch:{panel:null}})}>Return to chat</button>}
   </div>
   {retryInstallation&&<p className="a-caption">The current installation is kept. Choose Retry installation to retry the retained components. Checking for updates does not install them.</p>}
   {quickDiagNotice&&<p className="a-caption" role="status">{quickDiagNotice}</p>}
   {detailsNotice&&<p className="a-caption" role="status">{detailsNotice}</p>}
   {updates.applicationCheckWarning&&<p className="a-caption" role="status">{updates.applicationCheckWarning}</p>}
   {controlsBusy&&<p className="a-caption">{overview.waiting?'You can close Settings. The update stays queued.':updates.pendingRestart?'This page updates automatically as the restart completes.':'You can keep working; this page will update automatically.'}</p>}
  </div>;
 return <ActivityRegion as="section" name="updates" busy={isProcessing} className="a-updates" data-part="updates">
  {currentSummary}
  <UpdateReleaseSummary updates={updates} application={application} overview={overview}/>
  <AppReloadNotice/>
  <SmartToolUpdateResults updates={updates} act={act} busy={busy||!!updates.pendingRestart||!!updates.pendingReplacement}/>
  <ComponentResults results={results}/>
  {application.canInstall===false&&<p className="a-ai-hint" role="status">{application.detail||'App updates are unavailable for this installation.'}</p>}
  <div className="a-update-controls" data-part="update-controls">
  <div className="a-update-simple-options">
   <label htmlFor="update-channel">Update channel</label>
   <select id="update-channel" data-action="settings.update" value={channel} disabled={controlsBusy||!!pending||!!updates.pendingReplacement||!!updates.pendingRestart} aria-describedby="update-channel-description" onChange={e=>change({channel:e.target.value})}>
    <option value="recommended">Recommended</option><option value="preview">Preview</option><option value="experimental">Experimental</option>
   </select>
   <p id="update-channel-description" className="a-caption">{{recommended:'Our choice for everyday use.',preview:'New releases after validation.',experimental:'Newest changes. More likely to have issues.'}[channel]}</p>
   {channelDetail&&<p className="a-caption" data-part="update-channel-status">{channelDetail}</p>}
  </div>
  <div className="a-update-simple-options"><label><input type="checkbox" data-action="settings.update" checked={keepUpToDate} onChange={e=>toggleKeepUpToDate(e.target.checked)}/>Keep Amplifier up to date</label><p className="a-caption">Checks automatically. Restarts wait until your work is finished.</p></div>
  {!nativeState?.localService?.canRepair&&<p className="a-caption"><a href="https://github.com/microsoft/amplifier-unified/blob/main/docs/RESET.md" target="_blank" rel="noopener noreferrer">Repair Amplifier</a> with the installer if updates aren’t working.</p>}
  </div>
  {hasImportantNotices&&<details className="a-update-disclosure" data-part="important-release-changes"><summary>Important changes</summary><div className="a-update-disclosure-body"><AttentionReview state={state} act={act} page="updates" items={releaseUnread}/><ReleaseNotices application={application} state={state} act={act}/></div></details>}
  <ReleaseHistory application={application} state={state} act={act}/>
  <details ref={advancedRef} className="a-update-disclosure" data-part="ecosystem-update-details" open={detailsOpen} id={advancedId} onToggle={event=>setDetailsOpen(event.currentTarget.open)}><summary>{currentIssue?'Advanced details \u00b7 update issue':'Advanced details'}</summary><div className="a-update-disclosure-body">
   {overview.applicationResult&&<p className="a-caption" data-part="confirmed-application-result">{overview.applicationResult.phase==='restart-ack'?'Application updated successfully':'Current application verified'} \u00b7 {overview.applicationResult.version} \u00b7 Confirmed {new Date(overview.applicationResult.verifiedAt*1000).toLocaleString()}</p>}
   {updates.safeUpdateStatus&&<SafeUpdate updates={updates} act={act}/>}
   {!updates.safeUpdateStatus&&!updates.updateAction?.requestId&&<UpdateRestart updates={updates} act={act}/>}
   <AttentionReview state={state} act={act} page="updates" items={componentUnread} showItems/>
   {(overview.tone==='working'||overview.tone==='available')&&<div className="a-update-progress" aria-label="Update order">{[['application','App'],['included','Included components'],['other','Other components']].map(([id,label],i)=><span key={id} data-active={overview.stage===id}>{i>0&&'\u2192 '}{label}</span>)}</div>}
   {overview.currentProgress&&<p className="a-caption">{overview.currentProgress.phase==='prepare'?'Preparing':'Checking'} configurations: {overview.currentProgress.completed} of {overview.currentProgress.total} completed.</p>}
   {overview.currentBatch&&overview.tone==='working'&&<p className="a-caption" data-part="update-batch">Current batch: {updateBatchLabel(overview.currentBatch)}. Started {new Date(overview.currentBatch.startedAt*1000).toLocaleTimeString()}.</p>}
   {!!overview.completedBatches.length&&<details data-part="update-completed-batches"><summary>Installation history</summary><ul>{overview.completedBatches.map(batch=><li key={batch.attemptId}>{batch.tier==='included'?'Included components':batch.kind==='smart-tools'?'Smart Tools':batch.kind==='application'?'App':'Other components'} installed at {new Date(batch.completedAt*1000).toLocaleTimeString()}{batch.components?.length?`: ${updateBatchLabel(batch)}`:''}.</li>)}</ul><p className="a-caption">Completed batches stay listed while any newly detected updates are prepared.</p></details>}
   {updates.adoption?.pendingWorkers>0&&<p className="a-caption">{updates.adoption.pendingWorkers} conversation workers are finishing on earlier components.</p>}
   <p className="a-caption">Fixed versions and local overrides are kept as configured.</p>
  <details className="a-everyday-disclosure"><summary>Update preferences</summary><div className="a-update-options">
   <label><input type="checkbox" data-action="settings.update" checked={options.autoCheck!==false} onChange={e=>change({autoCheck:e.target.checked,...(!e.target.checked?{autoInstall:false}:{})})}/>Automatically check for updates</label>
   <label htmlFor="update-frequency">Check for updates</label><select id="update-frequency" data-action="settings.update" value={legacyInterval?'':intervalHours} aria-describedby={legacyInterval?'update-frequency-saved':undefined} onChange={e=>change({intervalHours:Number(e.target.value)})}>{legacyInterval&&<option value="" disabled>Choose a new interval</option>}<option value="1">Every 1 hour</option><option value="4">Every 4 hours</option><option value="8">Every 8 hours</option><option value="24">Daily</option></select>
   {legacyInterval&&<p id="update-frequency-saved" className="a-caption">Your saved schedule checks every {intervalHours} hours. It stays in effect until you choose a new interval.</p>}
  </div></details>
   <ComponentSummary updates={updates} items={items} busy={busy} results={results}/>
   <div className="a-app-update-heading"><h4>App release</h4><span className={'a-app-update-status '+appStatus.state}><AppIcon aria-hidden="true"/>{appStatus.label}</span></div>
   {appStatus.detail&&(appStatus.state==='failed'?<ResultNotice phase="error" message={appStatus.detail}/>:<p className="a-caption a-wrap">{appStatus.detail}</p>)}
   {native&&nativeState&&(nativeUpdates?.canCheck||nativeUpdates?.canRefresh)&&<div className="a-update-desktop-callout" data-part="desktop-app-update"><span>Desktop app{nativeState.appVersion?` ${nativeState.appVersion}`:''}</span><button type="button" className="a-soft" disabled={!!native.pending} onClick={()=>native.perform('update-check')}>{native.pending==='update-check'?'Checking\u2026':nativeUpdates.canRefresh?'Refresh desktop status':'Check desktop app'}</button></div>}
   <UpdateDiagnostics state={state} act={act}/>
  {updates.checkTiming&&<p className="a-caption">Last check: {(updates.checkTiming.elapsedMs/1000).toFixed(1)}s \u00b7 {updates.checkTiming.requests||0} lookups \u00b7 {updates.checkTiming.cached||0} cached results</p>}
  <UpdateSupport state={state} act={act}/>
   <div data-part="available-updates"><h4>Ecosystem updates {available.length>0&&<span className="a-update-count">{available.length} available</span>}</h4>{available.length?<SourceList items={available} state={state} act={act} id="available-updates"/>:<p className="a-caption">{overview.stage!=='complete'?'Remaining components are checked after the preceding update stage.':'No eligible component updates remain.'}</p>}</div>
   {!!configuredIssues.length&&<div><h4>Needs attention</h4><SourceList items={configuredIssues} state={state} act={act} id="update-issues"/></div>}
   {!!unknown.length&&<div><h4>Other cached sources</h4><p className="a-caption">Pinned sources use a fixed revision specified by a bundle, component, or your configuration. Automatic updates keep those versions.</p><p className="a-caption">{unknown.length} sources: {unknownSummary}. Usage is unknown; these files may still be needed and are kept.</p>{!!unknownIssues.length&&<SourceList items={unknownIssues} state={state} act={act} id="unknown-source-issues"/>}</div>}
   {!!items.length&&<div><button className="a-link" aria-expanded={expanded} data-action="view.update" onClick={()=>act('view.update',{patch:{maintenanceDraft:{...state.view?.maintenanceDraft,updatesExpanded:!expanded}}})}>{expanded?'Hide all sources':'Show all '+items.length+' '+(items.length===1?'source':'sources')}</button>{expanded&&<SourceList items={items} state={state} act={act} id="update-sources"/>}</div>}
  </div></details>

  {items.some(item=>item.kind==='history')&&<details className="a-update-disclosure" data-part="historical-source-settings"><summary>Older conversation settings</summary><div className="a-update-disclosure-body"><SourceList items={items.filter(item=>item.kind==='history')} state={state} act={act} id="historical-source-settings"/></div></details>}
 </ActivityRegion>;
}
