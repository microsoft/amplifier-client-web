import {AppReloadNotice} from './app-reload.jsx';
import {AttentionReview,ReadWhenVisible,useReadVisible} from './attention';
import {updateOverview} from './update-overview';
import {settingsPatch} from './settings-navigation';
import {ActivityRegion} from './activity-region';
import {useListFilter} from './list-filter.jsx';
import {ResultNotice} from './settings-ui';
import React from 'react';
import {RefreshCw,Download,Check,ArrowUpCircle,AlertCircle,Pin,Clock3,LoaderCircle,Wrench,Copy} from 'lucide-react';
import './updates.css';
import {UpdateDiagnostics} from './update-diagnostics.jsx';
import {UpdateSupport} from './update-support.jsx';
import {updateClientDiagnostics} from './update-diagnostics.js';
import {UpdateBlockers,UpdateRestart,SafeUpdate,UpdateAction,UpdateActionContext} from './update-restart.jsx';
import {SmartToolUpdateResults} from './smart-tool-update-results.jsx';
import {ReleaseHistory,ReleaseNotices,UpdateReleaseSummary} from './release-notes.jsx';
import {useNativeWindowState} from './native-window.jsx';
import {SessionLink} from './session-link.jsx';
const INTEGRITY_REASONS=new Set(['bundle-unlisted-file','bundle-missing-file','bundle-file-modified','bundle-manifest-mismatch','launcher-mismatch']);
const UPDATE_STEPS=[['check','Check'],['download','Download'],['verify','Verify'],['restart','Restart']];
const CHECK_INTERVAL_OPTIONS=[[1,'Every hour'],[4,'Every 4 hours'],[8,'Every 8 hours'],[24,'Every 24 hours']];
const DEFAULT_CHECK_INTERVAL_HOURS=4;
const NATIVE_CHECKING_RE=/\b(?:checking\s+(?:app|amplifier|desktop(?:\s+app)?|the\s+service['\u2019]s\s+current)\s+updates?|reading\s+this\s+installation['\u2019]s\s+update\s+channel)\b/i;
function isNativeCheckingSummary(summary){
 return String(summary||'').split(/\r?\n/).some(line=>NATIVE_CHECKING_RE.test(line.trim()));
}
export function desktopUpdateNotice(nativeUpdates,nativeLocal,deviceName,pendingAction='',{showChecking=false}={}){
 if(!nativeUpdates)return null;
 const summary=String(nativeUpdates.summary||'');
 const lines=summary.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
 const target=nativeLocal?'':` on ${deviceName||'this computer'}`;
 if(lines.some(line=>/\breopening\s+amplifier\s+to\s+finish\b/i.test(line))){
  return {
   ready:true,
   working:true,
   message:`Reopening Amplifier to finish the desktop app update${target}\u2026`,
  };
 }
 if(pendingAction==='update-install'||lines.some(line=>/\b(?:starting\s+(?:amplifier|desktop(?:\s+app)?)\s+update|preparing\s+(?:the\s+)?desktop(?:\s+app)?\s+update)\b/i.test(line))){
  return {
   ready:false,
   working:true,
   message:`Starting desktop app update${target}\u2026`,
  };
 }
 if(pendingAction==='update-check'||(showChecking&&isNativeCheckingSummary(summary))){
  return {
   ready:false,
   working:true,
   message:`Checking desktop app update${target}\u2026`,
  };
 }
 if(nativeUpdates.canFinish||/continue update|reopen.*finish/i.test(summary)){
  return {
   ready:true,
   working:false,
   message:'Desktop app update is ready. Reopen Amplifier to finish.',
   button:'Reopen to finish',
   action:nativeUpdates.canFinish||nativeUpdates.canUpdate?'update-install':'update-check',
  };
 }
 // macOS sets `canUpdate: true` whenever idle (capability flag, not update availability).
 // Only show a desktop-update callout when the native shell reports an actual update.
 const explicitlyAvailable=lines.some(line=>/\b(?:app|desktop)\s+update\s+(?:is\s+)?available\b/i.test(line)&&!/\b(?:no|not|un)\w*\b/i.test(line));
 if(nativeUpdates.canUpdate&&explicitlyAvailable){
  return {
   ready:false,
   working:false,
   message:nativeLocal?'A desktop app update is also available for this computer.':`Desktop app update available on ${deviceName||'this computer'}.`,
   button:'Update desktop app',
   action:'update-install',
  };
 }
 return null;
}
function formatBytes(bytes){
 if(!Number.isFinite(bytes)||bytes<0)return '';
 if(bytes>=1024**3)return `${(bytes/1024**3).toFixed(1)} GB`;
 if(bytes>=1024**2)return `${Math.round(bytes/1024**2)} MB`;
 if(bytes>=1024)return `${Math.round(bytes/1024)} KB`;
 return `${Math.round(bytes)} B`;
}
function downloadProgressView(updates){
 if(updates.phase!=='staging')return null;
 const progress=updates.downloadProgress;
 if(!progress||typeof progress!=='object')return null;
 const downloaded=progress.bytesDownloaded;
 if(!Number.isFinite(downloaded)||downloaded<0)return null;
 const total=Number.isFinite(progress.totalBytes)&&progress.totalBytes>0?progress.totalBytes:null;
 const rawPercent=Number.isFinite(progress.percent)?progress.percent:total?Math.round((downloaded/total)*100):null;
 const percent=total&&rawPercent!==null?Math.max(0,Math.min(100,Math.round(rawPercent))):null;
 const label=percent!==null?`${percent}% \u00b7 ${formatBytes(downloaded)} of ${formatBytes(total)}`:`${formatBytes(downloaded)} prepared`;
 return {downloaded,total,percent,label};
}
function isNewerVersion(candidate,baseline){
 const parse=value=>{const match=/^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(value||''));return match?match.slice(1).map(Number):null};
 const a=parse(candidate),b=parse(baseline);
 if(!a||!b)return false;
 for(let i=0;i<3;i++){if(a[i]!==b[i])return a[i]>b[i]}
 return false;
}
function checkButtonLabel({updates,application,overview,localAction,nativeChecking,canRefreshQueued,canRefreshRunner,controlsBusy,pending}){
 if(updates.applicationCheckPending||localAction==='check'||nativeChecking)return 'Checking\u2026';
 if(canRefreshQueued)return 'Check for newer release';
 if(canRefreshRunner)return 'Check for updates';
 if(controlsBusy){
  if(updates.phase==='checking')return 'Checking\u2026';
  if(updates.phase==='staging'||localAction==='install')return 'Downloading\u2026';
  if(updates.phase==='validating')return 'Verifying\u2026';
  return overview.waiting?'Check for updates':'Finishing update\u2026';
 }
 if(pending)return 'Check for updates';
 if(overview.current?.action==='check'&&overview.current.component!==(application.label||'Amplifier Unified'))return 'Check current components';
 return 'Check for updates';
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
 {(item.members?.length>1||item.package)&&<details className="a-source-roles"><summary>{item.packageCount?`${item.packageCount} package${item.packageCount===1?'':'s'} · `:''}Source details</summary><p className="a-caption">{item.label}</p><ul>{(item.members||[item]).map(member=><li key={member.id}><strong>{member.package||'Source cache'}</strong>{member.subdirectory&&<code>{member.subdirectory}</code>}<span>{member.kind}{member.usage==='unknown'?' · Usage unknown':''}{componentResultLabels[member.sourceUpdate]?' · '+componentResultLabels[member.sourceUpdate]:''}</span></li>)}</ul></details>}{item.usage&&<p className="a-caption">{item.usage==='configured'?'Configured: '+(item.usageEvidence||[]).join(', '):item.usage==='installed'?'Installed Smart Tool.':'Usage unknown; it may still be needed.'}</p>}{(issue||item.kind==='history'||item.runnerKind)&&<ResultNotice phase={item.status==='check_failed'?'error':'neutral'} message={item.detail||labels[item.status]}/>}{item.sourceIssues?.length>0&&<ul>{item.sourceIssues.map((entry,index)=><li key={index} style={{overflowWrap:'anywhere'}}><strong>{entry.reference||'Settings'}</strong><p>{entry.reason}</p>{entry.workspace&&<p>{entry.workspace}</p>}{entry.sessionId&&<SessionLink sessionId={entry.sessionId} state={state} label="Session link" compact/>}{entry.appSessionId&&<button type="button" className="a-soft" data-action="session.select" onClick={async()=>{const result=await act('session.select',{id:entry.appSessionId});if(result&&result.accepted!==false)await act('view.update',{patch:{panel:null}})}}>Open conversation</button>}</li>)}</ul>}</li>;
 })}</ul></>;
}
export function UpdateSettings({state,act,native=null,nativeSettings=false,navigate}){
 const nativeWindow=useNativeWindowState();
 const nativeState=native?.state||null;
 const nativeUpdates=nativeState?.updates||null;
 const nativeLocal=!!(nativeState&&nativeState.connectedHost?.isLocal===true);
 const unread=(state.attention?.items||[]).filter(item=>item.page==='updates'&&!item.read),releaseUnread=unread.filter(item=>item.id.startsWith('release-notice:'));
 const updates=state.updates||{},options=state.settings?.updates||{},replacement=updates.pendingReplacement!=null;
 const overview=updateOverview(updates,options,state.attention?.items),busy=replacement||overview.active,pending=overview.pending;
 const retryInstallation=overview.current?.status==='action-required'&&overview.current.action==='install';
 const application=updates.application||(updates.items||[]).find(item=>item.kind==='app')||{};
 const channel=options.channel||'recommended';
 const channelDetail=application.channel===channel&&(application.releaseBehind)?application.detail:null;
 const items=(updates.items||[]).filter(item=>item.kind!=='app'&&item.id!=='application');
 const results=componentResults(updates);
 const {application:appStatus}=overview;
 const statusRef=React.useRef(null);useReadVisible(unread.filter(item=>item.id==='updates:pending'||item.id==='source:application'),act,statusRef);
 const advancedRef=React.useRef(null),advancedId=React.useId();
 const currentIssue=!!overview.current?.actionRequired||appStatus.state==='failed';
 const [detailsOpen,setDetailsOpen]=React.useState(false);
 const [detailsNotice,setDetailsNotice]=React.useState('');
 const [localAction,setLocalAction]=React.useState('');
 const actionStart=React.useRef(null);
 const manualCheckRef=React.useRef(null);
 const serverCheckingRef=React.useRef(false);
 serverCheckingRef.current=updates.phase==='checking'||!!updates.applicationCheckPending;
 const localActionRef=React.useRef('');
 localActionRef.current=localAction;
 const [confirmedCheckAt,setConfirmedCheckAt]=React.useState(null);
 const [quickDiagNotice,setQuickDiagNotice]=React.useState('');
 React.useEffect(()=>{
  if(!localAction)return;
  const start=actionStart.current;
  if(localAction==='install'){
   if(overview.active||overview.pending||updates.phase!==start.phase||updates.lastAttempt!==start.lastAttempt&&overview.tone==='error')setLocalAction('');
   return;
  }
  if(updates.phase==='checking'||updates.applicationCheckPending){start.observed=true;return}
  if(start.observed||updates.phase!==start.phase||updates.lastCheck!==start.lastCheck||updates.lastAttempt!==start.lastAttempt)setLocalAction('');
 },[localAction,updates.phase,updates.applicationCheckPending,updates.lastCheck,updates.lastAttempt,overview.active,overview.pending,overview.tone]);
 React.useEffect(()=>{
  if(!localAction)return;
  // Older hosts may acknowledge without publishing fresh activity.
  // Release only local feedback; live server activity still keeps controls busy.
  const timer=setTimeout(()=>{
   setLocalAction('');
   if(!serverCheckingRef.current)manualCheckRef.current=null;
  },15000);
  return()=>clearTimeout(timer);
 },[localAction]);
 React.useEffect(()=>{
  const confirmable=overview.tone==='ready'||overview.tone==='neutral';
  if(confirmedCheckAt!==null&&(updates.lastCheck!==confirmedCheckAt||!confirmable)){
   setConfirmedCheckAt(null);
  }
  const armed=manualCheckRef.current;
  if(!armed)return;
  if(Number.isFinite(updates.lastCheck)&&updates.lastCheck>armed.lastCheck){
   if(armed.accepted){
    manualCheckRef.current=null;
    if(confirmable)setConfirmedCheckAt(updates.lastCheck);
   }else if(armed.candidateCheckAt===null){
    armed.candidateCheckAt=updates.lastCheck;
    armed.candidateTone=overview.tone;
   }
   return;
  }
  if(localAction!=='check'&&!serverCheckingRef.current&&armed.accepted){
   manualCheckRef.current=null;
  }
 },[updates.lastCheck,updates.phase,updates.applicationCheckPending,localAction,overview.tone,confirmedCheckAt]);
 React.useEffect(()=>{
  if(confirmedCheckAt===null)return;
  const timer=setTimeout(()=>setConfirmedCheckAt(null),60000);
  return()=>clearTimeout(timer);
 },[confirmedCheckAt]);
 function revealDetails(){
  setDetailsOpen(true);
  setDetailsNotice('Advanced details opened below. Copy diagnostics or view the update log.');
  const heading=advancedRef.current?.querySelector?.('summary');
  heading?.focus?.({preventScroll:true});
  heading?.scrollIntoView?.({block:'center'});
 }
 async function triggerCheck(){
  const start=actionStart.current={phase:updates.phase,lastCheck:updates.lastCheck,lastAttempt:updates.lastAttempt,observed:false};
  const armed=manualCheckRef.current={lastCheck:Number.isFinite(updates.lastCheck)?updates.lastCheck:0,accepted:false,candidateCheckAt:null,candidateTone:null};
  setConfirmedCheckAt(null);
  localActionRef.current='check';
  setLocalAction('check');
  if(native&&nativeUpdates?.canCheckSilently===true&&!native.pending)void native.perform('update-check-silent');
  try{
   const receipt=await act('updates.check');
   if(actionStart.current===start){
    if(!receipt?.accepted){
     if(manualCheckRef.current===armed)manualCheckRef.current=null;
     setConfirmedCheckAt(null);
     setLocalAction('');
    }else if(manualCheckRef.current===armed){
     if(armed.candidateCheckAt!==null){
      const {candidateCheckAt,candidateTone}=armed;
      manualCheckRef.current=null;
      if(candidateTone==='ready'||candidateTone==='neutral')setConfirmedCheckAt(candidateCheckAt);
     }else if(localActionRef.current!=='check'&&!serverCheckingRef.current){
      manualCheckRef.current=null;
     }else{
      armed.accepted=true;
     }
    }
   }
  }catch(error){
   if(actionStart.current===start){
    if(manualCheckRef.current===armed)manualCheckRef.current=null;
    setConfirmedCheckAt(null);
    setLocalAction('');
   }
   throw error;
  }
 }
 async function triggerInstall(){
  const start=actionStart.current={phase:updates.phase,lastAttempt:updates.lastAttempt};
  manualCheckRef.current=null;
  setConfirmedCheckAt(null);
  setLocalAction('install');
  try{
   const receipt=await act('updates.install');
   if(actionStart.current===start&&!receipt?.accepted)setLocalAction('');
  }catch(error){if(actionStart.current===start)setLocalAction('');throw error}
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
  }
 }
 const [nativeCheckActive,setNativeCheckActive]=React.useState(false);
 const nativeCheckObserved=React.useRef(false),nativeCheckTimer=React.useRef(null);
 const nativeSummaryChecking=isNativeCheckingSummary(nativeUpdates?.summary);
 React.useEffect(()=>{
  if(!nativeCheckActive)return;
  if(nativeSummaryChecking||native?.pending==='update-check'||nativeUpdates?.canCheck===false){
   nativeCheckObserved.current=true;
   return;
  }
  if(nativeCheckObserved.current){
   clearTimeout(nativeCheckTimer.current);
   nativeCheckObserved.current=false;
   setNativeCheckActive(false);
  }
 },[nativeCheckActive,native?.pending,nativeSummaryChecking,nativeUpdates?.canCheck,nativeUpdates?.summary]);
 React.useEffect(()=>()=>clearTimeout(nativeCheckTimer.current),[]);
 function triggerDesktopAction(action){
  if(!native||native.pending)return;
  nativeCheckObserved.current=false;
  setNativeCheckActive(true);
  clearTimeout(nativeCheckTimer.current);
  nativeCheckTimer.current=setTimeout(()=>{nativeCheckObserved.current=false;setNativeCheckActive(false)},30000);
  void Promise.resolve(native.perform(action)).catch(()=>{
   clearTimeout(nativeCheckTimer.current);
   nativeCheckObserved.current=false;
   setNativeCheckActive(false);
  });
 }
 const localDesktopCheck=!!(native&&(native.pending==='update-check'||native.pending==='update-install'||nativeCheckActive));
 const nativeChecking=!!(native&&(native.pending==='update-check'||(nativeCheckActive&&nativeSummaryChecking)));
 const controlsBusy=busy||overview.busy||localAction!==''||nativeChecking,disabledReason=controlsBusy?overview.detail:pending?overview.detail:overview.blocked?(application.detail||'App updates are unavailable for this installation.'):'';
 const canRefreshQueued=!!updates.pendingApp&&!updates.pendingApp.featureSelection&&!updates.pendingRestart&&!replacement&&!busy;
 const canRefreshRunner=overview.runnerOnlyPending&&!replacement&&!busy;
 const checkDisabled=!!updates.applicationCheckPending||localAction!==''||nativeChecking||(!canRefreshQueued&&!canRefreshRunner&&(controlsBusy||!!pending));
 const change=patch=>act('settings.update',{patch:{updates:patch}});
 const keepUpToDate=options.autoCheck!==false&&options.autoInstall!==false;
 const autoCheckEnabled=options.autoCheck!==false;
 const rawInterval=options.intervalHours;
 const intervalHours=Number.isInteger(rawInterval)&&rawInterval>0?rawInterval:DEFAULT_CHECK_INTERVAL_HOURS;
 const hasCustomInterval=!CHECK_INTERVAL_OPTIONS.some(([hours])=>hours===intervalHours);
 function changeFrequency(rawValue){
  const next=Number(rawValue);
  if(CHECK_INTERVAL_OPTIONS.some(([hours])=>hours===next)){
   void change({intervalHours:next});
  }
 }
 function toggleKeepUpToDate(enabled){
  void change(enabled?{autoCheck:true,autoInstall:true}:{autoInstall:false});
  if(native&&typeof nativeUpdates?.automatic==='boolean'&&nativeUpdates.automatic!==enabled&&!native.pending){
   void native.perform('update-automatic',{value:enabled});
  }
 }
 const failureReason=updates.diagnostics?.lastFailure?.reason||updates.diagnostics?.lastFailure?.probe?.reason||null;
 const needsNativeRepair=overview.tone==='error'&&INTEGRITY_REASONS.has(failureReason)&&nativeState?.localService?.canRepair===true;
 const stepIndex=activeStepIndex({localAction,updates,overview});
 const activelyUpdating=stepIndex>=1&&!overview.waiting;
 const installing=stepIndex>=1||overview.waiting;
 const isProcessing=overview.processing||!!updates.applicationCheckPending||localAction!==''||nativeChecking;
 const heroTone=isProcessing?'working':overview.tone;
 const heroTitle=localAction==='check'||nativeChecking?'Checking for updates':localAction==='install'?'Starting update':overview.title;
 const heroDetail=localAction==='check'||nativeChecking?'Checking for the latest Amplifier release\u2026':localAction==='install'?'Preparing the update in the background\u2026':overview.detail;
 const deviceHeading=nativeState?(nativeLocal?`Amplifier on ${nativeState.deviceName}`:nativeState.connectedHost?.name?`Amplifier on ${nativeState.connectedHost.name}`:null):null;
 const malformedNotes=application.releaseNotes!==undefined&&(!Array.isArray(application.releaseNotes)||application.releaseNotes.some(entry=>!entry||typeof entry!=='object'||!Array.isArray(entry.changes)));
 const hasImportantNotices=releaseUnread.length>0||!!application.releaseNotesWarning||malformedNotes||!!state.attention?.items?.some(item=>item.id.startsWith('release-notice:'))||(Array.isArray(application.releaseNotes)&&application.releaseNotes.some(entry=>Array.isArray(entry?.notices)&&entry.notices.length>0));
 const updateOperation=React.useContext(UpdateActionContext);
 const checkLabel=checkButtonLabel({updates,application,overview,localAction,nativeChecking,canRefreshQueued,canRefreshRunner,controlsBusy,pending});
 const channelDisabled=busy||!!updates.pendingRestart||!!updates.safeUpdateStatus||!!updateOperation?.request||localAction!==''||nativeChecking||!!updates.applicationCheckPending||!!updates.pendingApp?.featureSelection;
 const desktopNotice=desktopUpdateNotice(nativeUpdates,nativeLocal,nativeState?.deviceName,native?.pending||'',{showChecking:localDesktopCheck});
 const downloadProgress=downloadProgressView(updates);
 const checkConfirmed=confirmedCheckAt!==null&&updates.lastCheck===confirmedCheckAt&&(overview.tone==='ready'||overview.tone==='neutral')&&!isProcessing;
 const currentVersion=application.current?.replace(/^v/,'')||'';
 const stagedVersion=(updates.pendingApp?.latest||updates.pendingApp?.version)?.replace(/^v/,'')||'';
 const latestVersion=application.latest?.replace(/^v/,'')||'';
 const versionSummary=stagedVersion
  ?` \u00b7 Ready v${stagedVersion}${latestVersion&&latestVersion!==stagedVersion?(isNewerVersion(latestVersion,stagedVersion)?` \u00b7 Newer v${latestVersion} available`:` \u00b7 Published v${latestVersion}`):''}`
  :latestVersion&&latestVersion!==currentVersion?` \u00b7 Latest ${application.latest}`:'';
 const hasHeroPrimary=(!!updates.updateAction?.target&&updates.updateAction.phase==='ready')||overview.installable||needsNativeRepair||overview.connect;
 const currentSummary=<div ref={statusRef} className="a-app-update a-update-hero" data-tone={heroTone} data-part="application-update" aria-label="Overall update status" role="status" aria-live="polite">
   {deviceHeading&&<p className="a-update-hero-device">{deviceHeading}</p>}
   <div className="a-update-overall">{heroTone==='error'?<AlertCircle/>:heroTone==='ready'?<Check/>:heroTone==='available'?<ArrowUpCircle/>:isProcessing?<LoaderCircle className="a-progress-spinner" aria-hidden="true"/>:<Clock3/>}<div><h4>{heroTitle}</h4><p id="update-action-status">{heroDetail}</p></div></div>
   <p className="a-update-version-line" data-check-confirmed={checkConfirmed?'true':undefined}>Amplifier {application.current||'version not reported'}{versionSummary}{nativeLocal&&nativeState?.appVersion?' \u00b7 Desktop app '+nativeState.appVersion:''}{updates.lastCheck?(checkConfirmed?' \u00b7 Checked just now':' \u00b7 Checked '+new Date(updates.lastCheck*1000).toLocaleString()):''}</p>
   {activelyUpdating&&heroTone!=='error'&&<ol className="a-update-steps" aria-label="Update progress">{UPDATE_STEPS.map(([key,label],idx)=><li key={key} data-step={idx<stepIndex?'done':idx===stepIndex?'active':'upcoming'}><span className="a-update-step-dot" aria-hidden="true"/><span>{label}</span></li>)}</ol>}
   {downloadProgress&&heroTone!=='error'&&<div className="a-update-download-progress" data-part="update-download-progress" aria-live="off"><div className="a-update-progress-track" role="progressbar" aria-label="Download progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={downloadProgress.percent??undefined} aria-valuetext={downloadProgress.label}><div className="a-update-progress-fill" style={downloadProgress.percent!==null?{width:`${downloadProgress.percent}%`}:undefined} data-indeterminate={downloadProgress.percent===null?'true':undefined}/></div><p className="a-caption a-update-progress-meta">{downloadProgress.label}</p></div>}
   {application.status==='check_failed'&&['working','available'].includes(overview.tone)&&<p className="a-caption a-wrap" data-part="application-check-attention">Application check needs attention. {application.detail||'The published application release could not be checked.'} Component results are separate.</p>}
   {desktopNotice&&native&&<div className="a-update-desktop-callout" data-part="desktop-update-callout" data-state={desktopNotice.working?'working':desktopNotice.ready?'ready':'available'}><span className="a-update-desktop-callout-text">{desktopNotice.working&&<LoaderCircle className="a-progress-spinner" aria-hidden="true"/>}<span>{desktopNotice.message}</span></span>{!desktopNotice.working&&<button type="button" className={desktopNotice.ready?'a-primary':'a-soft'} disabled={!!native.pending} onClick={()=>triggerDesktopAction(desktopNotice.action)}>{native.pending===desktopNotice.action?'Working\u2026':desktopNotice.button}</button>}</div>}
   {overview.waiting&&!overview.runnerOnlyPending&&<UpdateBlockers updates={updates} act={act}/>}
   <div className="a-dialog-actions a-update-hero-actions">
    <UpdateAction continuation={false} embedded/>
    {needsNativeRepair&&<button type="button" className="a-primary" disabled={!!native.pending} onClick={()=>native.perform('repair')}><Wrench aria-hidden="true"/><span>{native.pending==='repair'?'Opening repair\u2026':'Repair installation\u2026'}</span></button>}
    {overview.connect&&<button type="button" className="a-primary" data-settings-destination="ai-connections" onClick={()=>navigate?navigate('ai-connections'):act('view.update',{patch:settingsPatch('ai-connections')})}><span>Set up an AI connection</span></button>}
    {!updates.updateAction?.target&&overview.installable&&!controlsBusy&&<button className={needsNativeRepair?'a-soft':'a-primary'} disabled={overview.blocked} aria-describedby={disabledReason?"update-action-status":undefined} data-action="updates.install" onClick={triggerInstall}><Download/><span>{retryInstallation?'Retry installation':overview.tone==='error'?'Try update again':'Update Amplifier'}</span></button>}
    <button className={hasHeroPrimary?'a-soft':'a-primary'} disabled={checkDisabled} aria-describedby={checkDisabled&&disabledReason?"update-action-status":undefined} data-action="updates.check" onClick={triggerCheck}><RefreshCw className={isProcessing?"a-progress-spinner":undefined}/><span>{checkLabel}</span></button>
    {['sources','diagnostics'].includes(overview.current?.action)&&<button type="button" className="a-soft" data-recovery-action={overview.current.action} aria-controls={advancedId} aria-expanded={detailsOpen} onClick={revealDetails}>View details</button>}
    {overview.tone==='error'&&<button type="button" className="a-soft" onClick={copyQuickDiagnostics}><Copy aria-hidden="true"/><span>Copy diagnostics</span></button>}
    {activelyUpdating&&<button className="a-link" data-action="view.update" onClick={()=>act('view.update',{patch:{panel:null}})}>Return to chat</button>}
   </div>
   {retryInstallation&&<p className="a-caption">The current installation is kept. Choose Retry installation to retry the retained components. Checking for updates does not install them.</p>}
   {quickDiagNotice&&<p className="a-caption" role="status">{quickDiagNotice}</p>}
   {detailsNotice&&<p className="a-caption" role="status">{detailsNotice}</p>}
   {updates.applicationCheckWarning&&<p className="a-caption" role="status">{updates.applicationCheckWarning}</p>}
   {installing&&<p className="a-caption">{overview.waiting?'You can close Settings. The update stays queued.':updates.pendingRestart?'This page updates automatically as the restart completes.':'You can keep working; this page will update automatically.'}</p>}
  </div>;
 return <ActivityRegion as="section" name="updates" busy={isProcessing} className="a-updates" data-part="updates">
  <AppReloadNotice/>
  {currentSummary}
  <UpdateReleaseSummary updates={updates} application={application} overview={overview}/>
  <SmartToolUpdateResults updates={updates} act={act} busy={busy||!!updates.pendingRestart||!!updates.pendingReplacement}/>
  <ComponentResults results={results}/>
  {application.canInstall===false&&<p className="a-ai-hint" role="status">{application.detail||'App updates are unavailable for this installation.'}</p>}
  <div className="a-update-controls" data-part="update-controls">
  <div className="a-update-simple-options">
   <label htmlFor="update-channel">Update channel</label>
   <select id="update-channel" data-action="settings.update" value={channel} disabled={channelDisabled} aria-describedby="update-channel-description" onChange={e=>change({channel:e.target.value})}>
    <option value="recommended">Recommended</option><option value="preview">Preview</option><option value="experimental">Experimental</option>
   </select>
   <p id="update-channel-description" className="a-caption">{{recommended:'Our choice for everyday use.',preview:'New releases after validation.',experimental:'Newest changes. More likely to have issues.'}[channel]}</p>
   {channelDetail&&<p className="a-caption" data-part="update-channel-status">{channelDetail}</p>}
  </div>
  <div className="a-update-simple-options"><label><input type="checkbox" data-action="settings.update" checked={keepUpToDate} onChange={e=>toggleKeepUpToDate(e.target.checked)}/>Keep Amplifier up to date</label><p className="a-caption">Checks automatically. Restarts wait until your work is finished.</p></div>
  <div className="a-update-simple-options">
   <label htmlFor="update-frequency">Check frequency</label>
   <select id="update-frequency" data-action="settings.update" value={String(intervalHours)} disabled={!autoCheckEnabled} aria-describedby="update-frequency-description" onChange={e=>changeFrequency(e.target.value)}>
    {hasCustomInterval&&<option value={String(intervalHours)} disabled>Every {intervalHours} hours (saved)</option>}
    {CHECK_INTERVAL_OPTIONS.map(([hours,label])=><option key={hours} value={String(hours)}>{label}</option>)}
   </select>
   <p id="update-frequency-description" className="a-caption">{autoCheckEnabled?'How often Amplifier checks for new releases in the background.':'Automatic checks are off. Turn on Keep Amplifier up to date to resume.'}</p>
  </div>
  {!nativeState?.localService?.canRepair&&<p className="a-caption"><a href="https://github.com/microsoft/amplifier-unified/blob/main/docs/RESET.md" target="_blank" rel="noopener noreferrer">Repair Amplifier</a> with the installer if updates aren’t working.</p>}
  </div>
  {hasImportantNotices&&<details className="a-update-disclosure" data-part="important-release-changes"><summary>Important changes</summary><div className="a-update-disclosure-body"><AttentionReview state={state} act={act} page="updates" items={releaseUnread}/><ReleaseNotices application={application} state={state} act={act}/></div></details>}
  <ReleaseHistory application={application} state={state} act={act}/>
  <details ref={advancedRef} className="a-update-disclosure" data-part="ecosystem-update-details" open={detailsOpen} id={advancedId} onToggle={event=>setDetailsOpen(event.currentTarget.open)}><summary>{currentIssue?'Advanced details \u00b7 update issue':'Advanced details'}</summary><div className="a-update-disclosure-body">
   {updates.safeUpdateStatus&&<SafeUpdate updates={updates} act={act}/>}
   {!updates.safeUpdateStatus&&<UpdateRestart updates={updates} act={act}/>}
   {native&&nativeState&&(nativeUpdates?.canCheck||nativeUpdates?.canRefresh||nativeCheckActive)&&<div className="a-update-desktop-callout" data-part="desktop-app-update"><span>Desktop app{nativeState.appVersion?` ${nativeState.appVersion}`:''}</span><button type="button" className="a-soft" disabled={!!native.pending||!!desktopNotice?.working||nativeCheckActive} onClick={()=>triggerDesktopAction('update-check')}>{native.pending==='update-check'||nativeCheckActive||desktopNotice?.working?'Checking\u2026':nativeUpdates.canRefresh?'Refresh desktop status':'Check desktop app'}</button></div>}
  <UpdateSupport state={state} act={act}/>
   <UpdateDiagnostics state={state} act={act}/>
  </div></details>

  {items.some(item=>item.kind==='history')&&<details className="a-update-disclosure" data-part="historical-source-settings"><summary>Older conversation settings</summary><div className="a-update-disclosure-body"><SourceList items={items.filter(item=>item.kind==='history')} state={state} act={act} id="historical-source-settings"/></div></details>}
 </ActivityRegion>;
}
