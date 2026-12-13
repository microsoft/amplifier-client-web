import React from 'react';
import {AlertCircle,Check,ChevronDown,ChevronRight,Clock3} from 'lucide-react';
const phaseLabels={'candidate-install':'Prepare application','candidate-probe':'Check candidate package','candidate-version':'Check candidate version','candidate-record':'Save candidate validation','target-discovery':'Find active installation','runtime-close':'Stop idle runtimes','recovery-record':'Save recovery reference','replacement-install':'Install application','replacement-probe':'Check installed package','replacement-version':'Check installed version','restart-configuration':'Prepare restart settings','restart-helper-file':'Prepare restart helper','restart-helper':'Start restart helper','service-restart':'Restart system service','service-restart-request':'Request service restart','restart-request':'Request restart','restart-readiness':'Check restarted host readiness','restart-ack':'Confirm restarted version','restart-reconcile':'Verify current installation','activation-validation':'Check staged release','ecosystem-copy':'Prepare ecosystem copy','ecosystem-source-preflight':'Check cached source changes','ecosystem-runtime-preflight':'Check installed worker sources','ecosystem-runtime-lock':'Resolve worker dependencies','ecosystem-runtime-policy':'Prepare worker installer policy','ecosystem-runtime-freeze':'Record qualified worker','ecosystem-runtime-freeze-install':'Verify recorded worker','ecosystem-validation':'Validate ecosystem','ecosystem-fetch':'Fetch source update','ecosystem-checkout':'Switch staged source','ecosystem-probe':'Check bundles and modules','ecosystem-prepare':'Prepare bundle dependencies','ecosystem-compatibility':'Check frozen bundle compatibility','smart-tools-partial':'Healthy Smart Tools updated','smart-tool-stage':'Prepare Smart Tool update','smart-tool-activate':'Verify and activate Smart Tool','ecosystem-activation':'Activate ecosystem','ecosystem-stage':'Prepare ecosystem','stage':'Prepare application update'};
const recoveryGuidance={'runtime-installed-source-mismatch':'A component changed to a different source during update preparation. Amplifier kept the current components active. Check for an app update before retrying; if this happens again, share the update details.','smart-tool-startup-failed':'The updated Smart Tool could not complete its configured connection check. Review its required dependencies and connection settings.','smart-tool-update-failed':'This Smart Tool could not finish updating. Other ready tools can continue.','missing-configured-environment':'A saved configuration refers to an environment value that is missing. Review AI connections and configured environment values before retrying.','incompatible-conversation-loop':'A configured conversation profile uses an unsupported orchestrator. Choose a profile using loop-streaming or loop-live in Bundles & modules.','host-component-conflict':'App behavior module identities conflict. Review duplicate module declarations and instance IDs in Bundles & modules; the current ecosystem is preserved.','module-prepare-failed':'A module could not be prepared in the new worker. The current ecosystem is preserved; review its dependencies before retrying.','bundle-not-found':'A configured bundle could not be found. Review its registration in Bundles & modules.','bundle-load-failed':'A configured bundle could not be loaded. Review its source and dependencies in Bundles & modules.','bundle-validation-failed':'A configured bundle did not pass validation. Review its configuration before retrying.','bundle-dependency-failed':'A bundle dependency could not be prepared. Review its source and dependency configuration.','protected-runtime-source':'Local source changes or an explicit dependency override were preserved. Review this module in Bundles & modules and preserve its source configuration before checking for updates again.','runtime-source-changed':'Worker sources changed while checking. Let source changes finish, then check for updates again.'};
recoveryGuidance['runtime-source-constraint']='A protected package source declaration conflicts with the checked update. Current components remain active. This does not establish local edits. Unchanged automatic attempts are paused. A compatible update to the declaring component or a deliberate source-configuration change is needed; do not remove pins or caches to bypass this check.';
recoveryGuidance['runtime-resolution-mismatch']='The prepared component does not match its checked source revision. Current components remain active and unchanged automatic attempts are paused. Check current sources and share the update diagnostics if the mismatch remains.';
Object.assign(recoveryGuidance,{
 'package-index-auth-failed':'The package source rejected authentication. Ask the host operator to review uv package-index credentials and access, then retry. Do not share credentials in diagnostics.',
 'package-index-unavailable':'The configured package source is unavailable. Ask the host operator to check its availability and uv index configuration before retrying.',
 'package-not-found':'A required package or version is unavailable from the configured package sources. Ask the host operator to check source coverage and the required version. Reinstalling or resetting app data cannot make a missing package available.',
 'dependency-resolution-failed':'The package requirements could not be resolved together. Review the required versions and configured uv package sources before retrying; keep deliberate source selections and pins.',
 'package-tls-failed':'The package source could not pass a secure connection check. Ask the host operator to review the host trust store and uv TLS configuration. Do not disable certificate verification.',
 'package-network-failed':'The package download could not complete. Check the host network, proxy and access to its configured package sources, then retry.',
 'bundle-unlisted-file':'Extra files were found inside the current installation, so Amplifier could not safely replace it. Your chats and settings are safe. Use Repair installation, then try updating again.',
 'bundle-missing-file':'Some files in the current installation are missing, so Amplifier could not safely replace it. Your chats and settings are safe. Use Repair installation, then try updating again.',
 'bundle-file-modified':'Files inside the current installation no longer match their release checksum. Your chats and settings are safe. Use Repair installation, then try updating again.',
 'bundle-manifest-mismatch':'The current installation manifest no longer matches its recorded release. Your chats and settings are safe. Use Repair installation, then try updating again.',
 'launcher-mismatch':'Amplifier is running from a different installation than its active launcher. Quit and reopen Amplifier (or use Repair installation), then try updating again.',
 'native-installer-required':'This update requires a newer Amplifier desktop installer. Re-run the Amplifier installer to update; your chats and settings are kept.',
});
const statuses={started:'Running',accepted:'Accepted',rejected:'Rejected',uncertain:'Unconfirmed',succeeded:'Succeeded',failed:'Failed',interrupted:'Interrupted'};
const failedStatuses=['failed','interrupted','rejected'];
const label=phase=>phaseLabels[phase]||phase?.replaceAll('-',' ')||'Update';
export function diagnosticReceipt(diagnostics,reconciliation){
 const fields=['id','at','attemptId','kind','phase','status','revision','commandId','durationMs','exitCode','stdoutBytes','stderrBytes','errorType','timedOut','expectedVersion','observedVersion','expectedRevision','observedRevision','reason','package','component','installationId','targetInstallationId','osError','failureLocation'];
 const clean=event=>{
  if(!event)return undefined;
  const result=Object.fromEntries(fields.filter(key=>event[key]!==undefined).map(key=>[key,event[key]]));
  if(safeConstraint(event.constraint))result.constraint=event.constraint;
  if(Array.isArray(event.resolutionMismatches))result.resolutionMismatches=[...new Set(event.resolutionMismatches.filter(value=>['source','repository','ref','subdirectory','revision'].includes(value)))].sort();
  if(event.probe)result.probe=Object.fromEntries(['ok','isolated','packageInEnvironment','frontendPresent','loginAvailable','standalone','providersPresent','cliAbsent','dependenciesPrepared','stage','errorType','version','pythonVersion','reason','package','failureLocation','osError','profileIndex'].filter(key=>event.probe[key]!==undefined).map(key=>[key,event.probe[key]]));
  if(safeConstraint(event.probe?.constraint)&&result.probe)result.probe.constraint=event.probe.constraint;
  return result;
 };
 const verified=reconciliation?Object.fromEntries(['attemptId','version','revision','verifiedAt'].filter(key=>reconciliation[key]!==undefined).map(key=>[key,reconciliation[key]])):undefined;
 const failureDispositions=(diagnostics.failureDispositions||[]).slice(-20).map(row=>({id:row.id,at:row.at,target:row.target,occurrence:row.occurrence,occurrences:row.occurrences,status:'acknowledged-uncertainty',recoveryVerified:false,firstFailure:clean(row.firstFailure),latestFailure:clean(row.latestFailure)}));
 const previousAttempts=Object.values(diagnostics.activeFailures||{}).map(group=>({first:clean(group.first),latest:clean(group.latest),occurrences:group.occurrences}));
 return JSON.stringify({attemptId:diagnostics.attemptId,lastFailure:clean(diagnostics.lastFailure),reconciliation:verified,events:(diagnostics.events||[]).slice(-50).map(clean),previousAttempts,failureDispositions},null,2);
}
const safeConstraint=value=>typeof value==='string'&&value.length<=128&&/^(?:===|==|!=|~=|<=|>=|<|>)[0-9][0-9A-Za-z.*+!_-]*(?:,(?:===|==|!=|~=|<=|>=|<|>)[0-9][0-9A-Za-z.*+!_-]*)*$/.test(value);
function facts(event){
 const parts=[];
 if(event.component||event.installationId)parts.push(event.component||event.installationId);
 if(event.package||event.probe?.package)parts.push(event.package||event.probe.package);
 const constraint=event.constraint||event.probe?.constraint;
 if(safeConstraint(constraint))parts.push('Required '+constraint);
 if(event.osError||event.probe?.osError)parts.push(event.osError||event.probe.osError);
 if(recoveryGuidance[event.reason||event.probe?.reason])parts.push(recoveryGuidance[event.reason||event.probe?.reason]);
 if(event.probe?.errorType)parts.push(event.probe.errorType);
 else if(event.errorType)parts.push(event.errorType);
 if(event.probe?.stage&&event.probe.stage!=='complete')parts.push('Probe: '+event.probe.stage);
 if(event.probe?.profileIndex)parts.push('Conversation profile '+event.probe.profileIndex);
 if(event.timedOut)parts.push('Timed out');
 if(event.exitCode!==undefined)parts.push('Exit '+event.exitCode);
 if(event.expectedVersion)parts.push('Expected '+event.expectedVersion);
 if(event.observedVersion)parts.push('Found '+event.observedVersion);
 if(event.expectedRevision)parts.push('Expected revision '+event.expectedRevision.slice(0,12));
 if(event.observedRevision)parts.push('Found revision '+event.observedRevision.slice(0,12));
 if(event.durationMs!==undefined)parts.push(event.durationMs<1000?event.durationMs+' ms':(event.durationMs/1000).toFixed(1)+' s');
 return parts.join(' · ');
}
// This view is a deliberate log. Current health and recovery actions belong to
// the host's currentStatus; historical events never classify the installation.
export function UpdateDiagnostics({state,act}){
 const updates=state.updates||{},diagnostics=updates.diagnostics||{},failure=diagnostics.lastFailure,events=diagnostics.events||[];
 const history=Object.values(diagnostics.activeFailures||{});
 if(!events.length&&!failure&&!history.length)return null;
 const expanded=!!state.view?.maintenanceDraft?.updateDiagnosticsExpanded;
 const selected=events.filter(event=>event.attemptId===diagnostics.attemptId);
 const rows=selected.filter((event,index)=>event.status!=='started'||!selected.slice(index+1).some(later=>later.status!=='started'&&(event.commandId?later.commandId===event.commandId:later.phase===event.phase)));
 return <div className="a-update-diagnostics" data-part="update-diagnostics">
  <button type="button" className="a-link a-update-diagnostics-toggle" data-action="view.update" aria-expanded={expanded} onClick={()=>act('view.update',{patch:{maintenanceDraft:{...state.view?.maintenanceDraft,updateDiagnosticsExpanded:!expanded}}})}>{expanded?<ChevronDown/>:<ChevronRight/>}{expanded?'Hide update log':'View update log'}</button>
  {expanded&&<div className="a-update-diagnostic-details">
   <p className="a-caption">Recorded update attempts. Earlier failures do not describe the current installation.</p>
   {!!history.length&&<details data-part="update-attempt-history"><summary>Previous failed attempts ({history.reduce((sum,row)=>sum+row.occurrences,0)})</summary><ul>{history.map(row=><li key={row.id}><strong>{label(row.latest?.phase)}</strong><p>{facts(row.latest||{})}</p><span className="a-caption">{row.occurrences} occurrence{row.occurrences===1?'':'s'} · {new Date((row.latest?.at||0)*1000).toLocaleString()}</span></li>)}</ul></details>}
   {failure&&<p className="a-caption">Last recorded failure: {label(failure.phase)} · {facts(failure)}{failure.attemptId&&<> · Attempt <code>{failure.attemptId}</code></>}</p>}
   {diagnostics.attemptId&&<p className="a-caption">Latest attempt <code>{diagnostics.attemptId}</code></p>}
   <ol className="a-update-phase-list">{rows.map(event=>{const Icon=event.status==='succeeded'?Check:failedStatuses.includes(event.status)?AlertCircle:Clock3;return <li key={event.id} className={event.status}><div><Icon aria-hidden="true"/><span>{label(event.phase)}</span><span className="a-update-phase-status">{statuses[event.status]||event.status}</span></div>{facts(event)&&<p className="a-caption">{facts(event)}</p>}</li>})}</ol>
   <label className="a-caption" htmlFor="update-diagnostic-receipt">Sanitized receipt — select and copy to share</label><textarea id="update-diagnostic-receipt" className="a-update-receipt" readOnly rows={5} spellCheck={false} value={diagnosticReceipt(diagnostics,updates.reconciliation)}/>
   <p className="a-caption">Includes phase, timing, exit code and probe results. Command output, credentials, environment values and local paths are excluded.</p>
  </div>}
 </div>;
}
