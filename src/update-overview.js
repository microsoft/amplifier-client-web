// The host owns the current outcome. This module presents controls and details;
// it never reconstructs update health from earlier receipts or intermediate phases.
function verifiedApplicationResult(updates,app){
 const result=updates.applicationResult;
 if(!result||!['restart-ack','restart-reconcile','restart-superseded'].includes(result.phase)||
  !Number.isFinite(result.verifiedAt)||result.verifiedAt<=0||
  !/^[a-f0-9]{32}$/.test(result.attemptId||'')||!/^[a-f0-9]{40}$/.test(result.revision||'')||
  !result.version||result.version!==app.current||result.revision!==app.runningRevision||
  updates.pendingApp||updates.pendingRestart||updates.pendingReplacement!=null)return null;
 return result;
}

function sequenceOverview(updates={},options={}){
 const app=updates.application||(updates.items||[]).find(i=>i.kind==='app')||{},seq=updates.sequence||{};
 const rows=(updates.items||[]).filter(i=>i.kind!=='app'&&i.id!=='application');
 const components=Math.max(rows.filter(i=>i.status==='update').length,(seq.included?.available||0)+(seq.other?.available||0));
 // The host alone qualifies retained-source retries. They are not newly
 // available updates, and failed rows or historical receipts cannot qualify them.
 const connect=updates.currentStatus?.action==='connect';
 const appAvailable=app.status==='update',installable=!connect&&(appAvailable||components>0||!!updates.pendingApp||!!updates.pendingRelease||updates.currentStatus?.action==='install');
 const blocked=appAvailable&&app.canInstall===false||updates.pendingReplacement!=null||!!updates.pendingRestart||!!(seq.stage==='included'&&seq.included?.issues&&!updates.includedCanProceed);
 // An unavailable app check is not a failed component operation. Its row stays
 // explicit while preparation, pending adoption and their controls keep running.
 const failed=(updates.pendingReplacement!=null&&updates.activation!=='installing')||!!updates.error||['error','interrupted'].includes(updates.phase)||updates.pendingRestart?.requestStatus==='rejected'||!!(seq.stage==='included'&&seq.included?.issues&&!updates.includedCanProceed);
 const active=['starting','installing'].includes(updates.activation)||['checking','staging','validating','activating'].includes(updates.phase);
 // Failed optional attempts retain their recovery controls, not an activation wait.
 const toolRows=updates.pendingSmartTools||[],unfinishedTools=toolRows.filter(row=>!row.failure);
 const toolResultsIndependent=toolRows.every(row=>row.runnerSource||row.failure);
 const pending=!!(updates.pendingApp||updates.pendingRelease||updates.pendingRestart||unfinishedTools.length);
 const runnerPending=!!unfinishedTools.length&&unfinishedTools.every(row=>row.runnerSource);
 const runnerOnlyPending=runnerPending&&!updates.pendingApp&&!updates.pendingRelease&&!updates.pendingRestart;
 const independentUpdate=runnerOnlyPending&&(appAvailable||rows.some(row=>row.status==='update'));
 const blockingPending=pending&&!independentUpdate;
 const waiting=!failed&&!active&&!updates.pendingRestart&&blockingPending&&!(runnerOnlyPending&&seq.nextStage)&&!(updates.pendingRelease&&updates.plan?.activation==='per-worker'&&!updates.pendingApp&&toolResultsIndependent);
 // A queued stage is intent, not proof of live work. The host can retain it
 // after interrupted preparation while explicitly asking for recovery.
 // Keep actual work, pending effects and replacement guards independent.
 const scheduledContinuation=!!seq.nextStage&&!updates.currentStatus?.actionRequired;
 const stage=seq.nextStage||seq.stage||'application';
 const batch=updates.diagnostics?.batch;
 const currentBatch=batch?.attemptId===updates.diagnostics?.attemptId?batch:null;
 const applicationResult=verifiedApplicationResult(updates,app);
 const progress=updates.probeProgress;
 const currentProgress=currentBatch&&progress?.attemptId===currentBatch.attemptId&&updates.phase==='validating'&&
  Number.isInteger(progress.total)&&Number.isInteger(progress.completed)&&progress.total>=0&&progress.completed>=0&&progress.completed<=progress.total?progress:null;
 const result={stage,installable,blocked,runnerOnlyPending,toolResultsIndependent,active,pending,failed,busy:active||(!failed&&(blockingPending||scheduledContinuation))||updates.pendingReplacement!=null,waiting,processing:!failed&&!waiting&&(active||blockingPending||scheduledContinuation),continuing:!!seq.install,currentBatch,currentProgress,applicationResult,completedBatches:(updates.diagnostics?.completedBatches||[]).slice(-5),title:'Check for updates',detail:'We’ll check Amplifier and the components it uses.',tone:'neutral'};

 return result;
}

// Both the overview and its controls consume the same current host outcome.
// Attempt receipts are details, never a competing success or failure headline.
export function updateOverview(updates={},options={},attentionItems=[]){
 const overview=sequenceOverview(updates,options);
 const app=updates.application||(updates.items||[]).find(item=>item.kind==='app')||{};
 const connect=updates.currentStatus?.action==='connect';
 const replacement=updates.pendingReplacement!=null&&updates.activation!=='installing';
 const restartFailed=!!updates.pendingRestart&&(!!updates.error||['error','interrupted'].includes(updates.phase)||updates.pendingRestart.requestStatus==='rejected');
 const appState=updates.activation==='installing'?'installing':updates.activation==='starting'?'starting':replacement?'failed':updates.pendingRestart?(restartFailed?'failed':updates.pendingRestart.requestStatus==='uncertain'?'restart_pending':'restarting'):updates.pendingApp?(updates.error?'failed':'staged'):app.status==='check_failed'?'failed':app.releaseBehind?'ahead':app.status||'not_checked';
 const appLabels={starting:'Preparing to restart',installing:'Installing',restarting:'Restarting',restart_pending:'Awaiting restarted host',staged:'Ready to restart',update:'Update available',current:'Latest release installed',failed:'Needs attention',ahead:'Ahead of published release',not_checked:'Not checked',release_channel_needed:'Release channel not configured',historical:'Older saved configuration'};
 const appDetail=['starting','installing'].includes(updates.activation)?updates.currentStatus?.detail:replacement?(updates.error||updates.detail||'The installation outcome is unknown. Work remains paused until the qualified app and dependencies are verified on a new host.'):updates.pendingRestart?(updates.error||updates.detail||(restartFailed?'The app installed, but its restart did not complete. Restart Amplifier manually to continue.':'The app is installed. Waiting for a healthy restarted host before resuming work.')):updates.pendingApp?updates.error||'The app passed validation and will restart when conversations, worker lanes, smart tools, and calls are idle.':app.detail;
 const attention=attentionItems.filter(item=>item.id==='updates:current'&&item.actionRequired);
 const result={...overview,connect,attention,application:{state:appState,label:appLabels[appState]||appState,detail:appDetail}};
 // The bundled host owns current health. Historical receipts and read badges
 // cannot override it or independently classify the installation.
 const current=updates.currentStatus;
 if(current){
  const tone={current:'ready',working:'working',waiting:'working',retrying:'working',
   available:'available',protected:'error','action-required':'error',unverified:'error',unchecked:'neutral'}[current.status]||'neutral';
  const failed=!!current.actionRequired;
  const waiting=overview.waiting;
  return {...result,title:current.title,detail:current.detail,tone,current,failed,waiting,
   busy:overview.busy,processing:!failed&&!waiting&&!connect&&['working','waiting','retrying'].includes(current.status)};
 }
 return result;
}

export function updateBatchLabel(batch){
 const names=(batch.components||[]).slice(0,5),count=batch.componentCount||names.length;
 return (names.join(', ')||batch.kind)+(count>names.length?` and ${count-names.length} more`:'');
}
