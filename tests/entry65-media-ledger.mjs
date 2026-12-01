// Exact frozen client-media join. Reports are observations, not new authority.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
const [frozenPath,componentPath,appPath,outputPath,sourceCommit,decisionPath,reusedPath]=process.argv.slice(2);
assert.ok(outputPath&&sourceCommit&&decisionPath&&reusedPath,'frozen focused-screen-report reused-app-report output sourceCommit v46-decision reused-component-report');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const frozenBytes=await readFile(frozenPath);assert.equal(sha(frozenBytes),'2f0ad80ff7e04b739d9449469a3b0994148cb67636dd34220a6b036c121f67f8');
const frozen=JSON.parse(frozenBytes),componentBytes=await readFile(componentPath),appBytes=await readFile(appPath),reusedBytes=await readFile(reusedPath),component=JSON.parse(componentBytes),app=JSON.parse(appBytes),reused=JSON.parse(reusedBytes);
const selected=frozen.leaves.filter(leaf=>leaf.group==='client-media');assert.equal(selected.length,16);
const decisionBytes=await readFile(decisionPath),decision=JSON.parse(decisionBytes);
assert.equal(decision.requestId,'entry65-media-v46-stop-first-correction');
assert.equal(decision.supersededLeafId,'ED22.device.screen-sharing.choose-source-cancel-deny');
assert.equal(decision.replacementSemantics,'STOP_FIRST_CANCEL_LEAVES_NO_SHARING');
assert.equal(sha(await readFile(decision.document.path)),decision.document.sha256);
assert.equal(decision.originalOracle,selected.find(leaf=>leaf.id===decision.supersededLeafId).frozenOracle);
assert.ok(decision.correctedOracle&&decision.historicalEvidence?.length);
for(const proof of decision.historicalEvidence)assert.equal(sha(await readFile(proof.path)),proof.sha256);
assert.equal(component.source,sourceCommit);assert.equal(app.source,'c62783f66e6ea215466496f16e578c395aeaed49');assert.equal(reused.source,app.source);
for(const [path,hash] of Object.entries(component.hashes))if(app.hashes[path])assert.equal(hash,app.hashes[path],'Shared report input '+path);
for(const report of [component,app])for(const [path,hash] of Object.entries(report.hashes))assert.equal(sha(await readFile(path)),hash,'Current checkout joins recorded input '+path);
// Only screen-related leaves are rerun after the visual-controller-only repair.
// Old voice/dictation assertions remain at their actual source revision and join
// the unchanged production consumers below, never relabelled a fresh App run.
const unchanged=['src/voice.js','src/work-shell.jsx','src/dictation.js','src/dictation-controls.jsx','src/call-audio-session.js','src/call-wake-lock.js','src/voice-work-message.jsx','src/voice-work-message.js','tests/entry65-media-guards.mjs','package-lock.json','build-inputs.lock.json'];
for(const path of unchanged)assert.equal(sha(await readFile(path)),reused.hashes[path],'Reused consumer input '+path);
assert.equal(component.summary.fail,0);assert.equal(component.summary.errors,0);assert.equal(component.summary.forbidden,0);assert.ok(component.summary.cases>0);
assert.equal(app.summary.pass,4);assert.equal(app.summary.fail,0);assert.equal(app.summary.pageErrors,0);assert.equal(app.summary.forbidden,0);
assert.equal(reused.summary.fail,0);assert.equal(reused.summary.errors,0);assert.equal(reused.summary.forbidden,0);
for(const report of [component,app,reused]){assert.equal(report.closure.browserDisconnected,true);assert.equal(report.closure.viteListenerClosed,true)}
assert.equal(app.closure.streamsOpen,0);
assert.deepEqual(new Set(component.cases.map(row=>row.id)),new Set(selected.filter(leaf=>leaf.surfaceId==='device.screen-sharing').map(leaf=>leaf.id)));
assert.deepEqual(new Set(reused.cases.map(row=>row.id)),new Set(selected.filter(leaf=>leaf.id!==app.id).map(leaf=>leaf.id)));
assert.deepEqual(app.cases.map(row=>row.reason).sort(),['active-voice-caller','owner-blocked','sending-held-inert-refused','session-switch-keyed-owner']);
const expected={
 'screen-sharing.choose-source-cancel-deny':['cancel','deny','error','literal-browser','literal-window','literal-monitor','replacement-stop-first-cancel','replacement-stop-first-deny','replacement-stop-first-error'],
 'screen-sharing.capture-stop-indicator':['explicit-capture-close-keyboard-stop'],
 'screen-sharing.native-host-check':['none','unsupported','backend_not_installed','available'],
 'screen-sharing.snapshot-grant-expiry':['expiry','session','disconnect','ended','latepicker','native-permission','native-cancel','native-allow','pending-picker-disconnect','pending-picker-A-B-A','pending-grant-disconnect','pending-grant-A-B-A','pending-native-grant-disconnect','pending-native-grant-A-B-A','old-track-ended-fenced'],
 'voice-call.fake-lifecycle':['mic-denied','connect-refused','connect-resolve'],
 'voice-call.mute-and-stopwork':['separate-mute-stop-end','literal-stop-refusal'],
 'voice-call.control-media-reconnect':['control','media'],
 'voice-call.audio-resume':['interrupted-ended-playback-blocked'],
 'voice-call.wake-lock':['resolve','reject','unsupported'],
 'voice-call.voice-work-transcript':['keyboard-disclosure'],
 'dictation.append-and-stop-positive':['latest-draft-final-interim-dedup-stop'],
 'dictation.visibility-choices':['desktop','ios','android','no-api','ipad-touch','hide-while-listening-late-result'],
};
for(const [suffix,variants] of Object.entries(expected)){const report=suffix.startsWith('screen-sharing')?component:reused;assert.deepEqual(report.cases.filter(row=>row.id==='ED22.device.'+suffix).map(row=>row.variant).sort(),[...variants].sort(),'Finite variants '+suffix)}
const leaves=selected.map(leaf=>{
 const isApp=leaf.id===app.id,isScreen=leaf.surfaceId==='device.screen-sharing',report=isApp?app:isScreen?component:reused,path=isApp?appPath:isScreen?componentPath:reusedPath,hash=isApp?sha(appBytes):isScreen?sha(componentBytes):sha(reusedBytes);
 const cases=report.cases.map((row,index)=>({row,index})).filter(({row})=>isApp||row.id===leaf.id);
 assert.ok(cases.length>0);assert.ok(cases.every(({row})=>row.status==='PASS'));
 if(leaf.id.includes('sensory-reflow'))for(const width of [320,1440])for(const state of ['active','pending','error'])assert.ok(cases.some(({row})=>row.variant===`DOM-AX-${width}-${state}`),'Missing sensory class '+leaf.id+' '+width+' '+state);
 const sourceHashes=Object.fromEntries(Object.entries(report.hashes).filter(([path])=>path.startsWith('src/')&&(isApp||isScreen||unchanged.includes(path))));
 return {...leaf,executionStatus:'PASS_SYNTHETIC_CLIENT',...(leaf.id===decision.supersededLeafId?{oracleSupersession:{requestId:decision.requestId,originalOracle:leaf.frozenOracle,effectiveOracle:decision.correctedOracle,decisionPath,decisionSha256:sha(decisionBytes)}}:{}),proof:cases.map(({row,index})=>({path,sha256:hash,pointer:'/cases/'+index,variant:row.variant||row.reason,status:row.status})),evidenceSource:report.source,reused:!isScreen,candidateSource:sourceCommit,sourceHashes,limits:report.limits};
});
const ledger={schema:2,request:'entry65-media-v46-stop-first-correction',frozen:{path:frozenPath,sha256:sha(frozenBytes)},selectedCount:16,sourceCommit,decision:{path:decisionPath,sha256:sha(decisionBytes)},execution:'Executed real client components/controllers and four unchanged fullApp caller boundaries with inert producers. Original selection IDs and historical failures retained. One invalid frozen preservation oracle explicitly superseded by v46 stop-first contract; original evidence is not retroactively green. Not real hardware/provider/installed-host acceptance.',leaves,resources:{retainedActive:['/workspace/entry65media-v33source','/workspace/entry65media-v33artifacts','/workspace/entry65media-v46artifacts'],custody:'Parent cleanup; no deletion authorized. Process closure is distinct from retained files.'}};
assert.equal(leaves.filter(leaf=>leaf.executionStatus==='PASS_SYNTHETIC_CLIENT').length,16);
assert.equal(component.cases.length,35);
await writeFile(outputPath,JSON.stringify(ledger,null,2)+'\n');console.log(JSON.stringify({leaves:leaves.length,pass:leaves.filter(l=>l.executionStatus==='PASS_SYNTHETIC_CLIENT').length,sha256:sha(await readFile(outputPath))}));
