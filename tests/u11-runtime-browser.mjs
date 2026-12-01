// Finite U11 DOM/control assertions against real components and inert producers.
import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/u11-runtime';
await mkdir(output,{recursive:true});
const report={schemaVersion:1,kind:'U11 real components / inert controlled producers',
 source:process.env.AMPLIFIER_TEST_SOURCE||null,pairedServer:null,
 limits:{actualHost:'BLOCKED by scope',hardware:'BLOCKED: not provisioned',accounts:'BLOCKED by scope',
  assistiveTechnology:'BLOCKED: no native AT target',pixels:'UNVERIFIED: capture bytes only',
  provider:'NOT RUN; no provider exists',allAppearances:'NOT RUN; Reference fixture only'},
 cases:[],pageErrors:[],forbiddenRequests:[],inputs:{},startedAt:new Date().toISOString()};
for(const path of ['src/runtime-settings.jsx','src/capacity.jsx','src/native-provider-settings.jsx','src/worktrees.jsx',
 'src/portability.jsx','src/worker-retention.jsx','src/automation-hub.jsx','src/bundles.jsx',
 'tests/fixtures/u11-runtime.jsx','tests/fixtures/u11-runtime.html','tests/u11-runtime-browser.mjs','tests/u11-runtime.test.mjs']){
 report.inputs[path]=createHash('sha256').update(await readFile(root+path)).digest('hex');
}
let vite,browser,page;
const main=()=>page.getByRole('main',{name:'Audited U11 component'});
const button=name=>main().getByRole('button',{name,exact:true});
const field=name=>main().getByLabel(name,{exact:true});
const click=name=>button(name).click();
const keyboardClick=async name=>{await button(name).focus();await expect(button(name)).toBeFocused();await page.keyboard.press('Enter')};
const calls=()=>page.evaluate(()=>window.u11Calls);
const sent=async name=>(await calls()).filter(row=>row.action===name);
const operation=async name=>(await sent('runtime.control')).filter(row=>row.args.operation===name);
const summary=async name=>main().locator('summary').filter({hasText:name}).first().click();
const disabled=async(name,values,control)=>{
 for(const value of values){await field(name).fill(value);await expect(button(control),name+'='+value).toBeDisabled()}
};
const cases=[
 ['U11.G01','goal','runtime.goal-mode',['goal.condition','goal.maxTurns.blank','goal.maxTurns.min1','goal.maxTurns.fraction','goal.clear'],async()=>{
  await expect(main()).toContainText('Existing inert goal');await field('Goal condition').fill('   ');
  await expect(button('Set goal')).toBeDisabled();await field('Goal condition').fill('  Inert target  ');
  await disabled('Maximum continuation turns (optional)',['0','-1','1.5'],'Set goal');
  await field('Maximum continuation turns (optional)').fill('');await click('Set goal');
  assert.deepEqual((await operation('goals.set'))[0].args.args,{condition:'Inert target',maxTurns:null});
  await field('Maximum continuation turns (optional)').fill('1');await click('Set goal');
  await expect(main()).toContainText('0 turns used of 1');await click('Clear goal');
  await expect(main().locator('small').filter({hasText:'turns used'})).toHaveCount(0);
 }],
 ['U11.G02','goal','runtime.goal-mode',['mode.safe','mode.plan','mode.clear','goal.read','mode.keyboard'],async()=>{
  await click('Load current goal');await keyboardClick('Load modes');
  for(const value of ['plan','safe']){await field('Mode').selectOption(value);await expect(main()).toContainText('Active: '+value)}
  await click('Clear mode');await expect(main()).not.toContainText('Active:');
  assert.equal((await operation('mode.set')).length,2);
 }],
 ['U11.G03','unsupported','runtime.goal-mode',['capability.goals.unsupported','capability.modes.unsupported'],async()=>{
  await expect(button('Load current goal')).toBeDisabled();await expect(button('Set goal')).toBeDisabled();
  await expect(button('Load modes')).toBeDisabled();await expect(field('Mode')).toBeDisabled();
  await expect(main()).toContainText('does not expose a goal controller');await expect(main()).toContainText('does not expose modes');
 }],
 ['U11.G04','goal-active','runtime.goal-mode',['active.goal.guard','active.mode.guard'],async()=>{
  await field('Goal condition').fill('Must stay inert');await expect(button('Set goal')).toBeDisabled();
  await expect(button('Clear goal')).toBeDisabled();await expect(field('Mode')).toBeDisabled();
  assert.equal((await operation('goals.set')).length,0);
 }],
 ['U11.L01','limits','runtime.budget',['modelTurns.blank','modelTurns.-1','modelTurns.min1','modelTurns.invalid','context.min1','context.invalid','budget.readback'],async()=>{
  await expect(button('Update limits')).toBeDisabled();
  await disabled('Maximum model turns (−1 for unlimited)',['-2','0','1.5'],'Update limits');
  await field('Maximum model turns (−1 for unlimited)').fill('-1');await click('Update limits');
  await expect(main()).toContainText('Current: unlimited model turns');
  await field('Maximum model turns (−1 for unlimited)').fill('');
  await disabled('Context token budget',['0','-1','1.5'],'Update limits');
  await field('Context token budget').fill('1');await click('Update limits');await expect(main()).toContainText('1 context tokens');
  assert.deepEqual((await operation('budget.set')).at(-1).args.args,{contextTokens:1});
  await field('Maximum model turns (−1 for unlimited)').fill('1');await click('Update limits');
  await click('Load limits');await click('Refresh usage');await expect(main()).toContainText('Unknown context characters');
 }],
 ['U11.L02','limits','runtime.context',['native.unsupported','native.unknown','native.checkpoint','context.confirm','context.keyboard'],async()=>{
  await click('Check provider support');await expect(button('Compact provider context')).toBeDisabled();
  await expect(main()).toContainText('outcome is unknown');await expect(main()).toContainText('Saved provider context: retained-inert');
  await expect(button('Clear context')).toBeDisabled();await field('I want to clear the active model context.').focus();
  await page.keyboard.press('Space');await expect(button('Clear context')).toBeEnabled();
  await page.keyboard.press('Space');await expect(button('Clear context')).toBeDisabled();
  assert.equal((await operation('native.compact')).length,0);assert.equal((await operation('context.clear')).length,0);
 }],
 ['U11.L03','native-supported','runtime.context',['native.eligible-not-verified','native.queued-not-applied'],async()=>{
  await expect(main()).toContainText('Live account access and request compatibility are not verified');
  await expect(main()).toContainText('Accepted direction is queued, not applied');
  await expect(button('Compact provider context')).toBeDisabled();assert.equal((await operation('native.compact')).length,0);
 }],
 ['U11.L04','limits-active','runtime.budget',['active.budget.guard','active.context.guard'],async()=>{
  await field('Context token budget').fill('1');await expect(button('Update limits')).toBeDisabled();
  await field('I want to clear the active model context.').check();await expect(button('Clear context')).toBeDisabled();
 }],
 ['U11.C01','capacity','runtime.budget',['capacity.unknown','capacity.enabled-empty','capacity.tokens.min1','capacity.tokens.fraction','capacity.cost.min','capacity.warning.minmax'],async()=>{
  await click('Inspect task usage');await expect(main()).toContainText('Settled usage is unknown');
  await expect(main()).toContainText('Unknown');await field('Enable cumulative task budget').check();await expect(button('Save budget')).toBeDisabled();
  await disabled('Total token limit',['0','-1','1.5'],'Save budget');await field('Total token limit').fill('1');
  await expect(button('Save budget')).toBeEnabled();
  await field('Total token limit').fill('');await disabled('Cost limit (USD)',['0','-1','0.0000001'],'Save budget');
  await field('Cost limit (USD)').fill('0.000001');await expect(button('Save budget')).toBeEnabled();
  await disabled('Warn at percentage',['0','-1','0.5','101'],'Save budget');
  for(const value of ['1','100']){await field('Warn at percentage').fill(value);await expect(button('Save budget')).toBeEnabled()}
 }],
 ['U11.C02','capacity','runtime.budget',['capacity.unknown.pause','capacity.unknown.allow','capacity.estimates','capacity.readback','quota.unsupported','quota.windows','capacity.receipt-page','quota.keyboard'],async()=>{
  await click('Inspect task usage');await field('Total token limit').fill('5');await field('Enable cumulative task budget').check();
  for(const value of ['allow','pause']){
   await field('When settled usage is unknown').selectOption(value);await field('Include attributed estimates in the cost limit').setChecked(value==='allow');
   await click('Save budget');await expect(field('When settled usage is unknown')).toHaveValue(value);
  }
  const writes=await sent('capacity.set');assert.equal(writes.length,2);assert.equal(writes[0].args.includeEstimatedCost,true);
  await keyboardClick('Inspect provider quota');await expect(main()).toContainText('remaining capacity and reset time unknown');
  await summary('Model breakdown and receipts');await click('Next receipts');await expect(main()).toContainText('receipt-2');
 }],
 ['U11.C03','capacity','runtime.budget',['capacity.stale-revision','capacity.preserve-draft'],async()=>{
  await click('Inspect task usage');await field('Total token limit').fill('19');
  await page.getByRole('button',{name:'Fixture: newer usage revision'}).click();
  await expect(main().getByRole('alert')).toContainText('This budget changed');await expect(button('Save budget')).toBeDisabled();
  await expect(field('Total token limit')).toHaveValue('19');await click('Inspect task usage');
  await expect(main().getByRole('alert')).toHaveCount(0);
 }],
 ['U11.C04','capacity-readonly','runtime.budget',['capacity.readonly'],async()=>{
  await click('Inspect task usage');await expect(field('Enable cumulative task budget')).toHaveCount(0);
  await expect(button('Save budget')).toHaveCount(0);await expect(button('Inspect provider quota')).toBeVisible();
 }],
 ['U11.T01','tools','runtime.direct-tool',['catalog.tools','catalog.skills','catalog.agents','arguments.syntax','arguments.object'],async()=>{
  await click('Inspect capabilities');await expect(main()).toContainText('inert-skill');await expect(main()).toContainText('inert-agent');
  await field('Tool').selectOption('inert.echo');await expect(main()).toContainText('"required"');
  for(const value of ['{','null','[]','1','"text"']){
   await field('Arguments (JSON)').fill(value);await expect(button('Run tool')).toBeDisabled();
  }
  assert.equal((await operation('tool.invoke')).length,0);
 }],
 ['U11.T02','tools','runtime.direct-tool',['tool.schema-refusal','tool.permission-refusal','tool.no-code','tool.keyboard-tab-order'],async()=>{
  await field('Tool').selectOption('inert.echo');await click('Run tool');
  await expect(main().getByRole('alert')).toContainText('schema refused');
  await field('Tool').focus();await page.keyboard.press('Tab');await expect(field('Arguments (JSON)')).toBeFocused();
  await field('Arguments (JSON)').fill('{"text":"inert only"}');await page.keyboard.press('Tab');
  await expect(button('Run tool')).toBeFocused();await page.keyboard.press('Enter');
  await expect(main().getByRole('alert')).toContainText('permission refused. No tool executed');
  assert.equal((await operation('tool.invoke')).length,2);
 }],
 ['U11.T03','tools-active','runtime.direct-tool',['active.tool.guard'],async()=>{
  await field('Tool').selectOption('inert.echo');await field('Arguments (JSON)').fill('{"text":"inert"}');
  await expect(button('Run tool')).toBeDisabled();assert.equal((await operation('tool.invoke')).length,0);
 }],
 ['U11.M01','module','runtime.module-config',['module.full-json.invalid','module.revert','module.required','module.config-json.invalid'],async()=>{
  await click('Edit full configuration JSON');await field('Full composed plan').fill('[]');
  await expect(main().getByRole('alert')).toContainText('JSON object');await expect(button('Apply to loaded session')).toBeDisabled();
  await click('Revert draft');await expect(main().getByRole('alert')).toHaveCount(0);
  await expect(field('Enable loop-inert')).toBeDisabled();
  await main().locator('[data-collection-id="tools:0"]').getByRole('button').click();
  await click('Edit advanced configuration');await field('Module configuration (JSON)').fill('[]');await click('Update draft');
  await expect(main().getByRole('alert')).toBeVisible();assert.equal((await sent('configuration.apply')).length,0);
 }],
 ['U11.M02','module-active','runtime.module-config',['module.boolean','module.number','module.secret-preserved','module.queue','module.cancel'],async()=>{
  await main().locator('[data-collection-id="tools:0"]').getByRole('button').click();
  await expect(main()).toContainText('Credential preserved');await field('enabled').selectOption('false');
  await field('limit').fill('3');
  await click('Edit full configuration JSON');
  const parsed=JSON.parse(await field('Full composed plan').inputValue());
  assert.equal(parsed.tools[0].config.limit,3);assert.equal(parsed.tools[0].config.enabled,false);
  assert.equal(parsed.tools[0].config.api_key,'${ENV_ONLY}');await click('Apply when idle');
  await expect(main()).toContainText('queued and is not mounted yet');await click('Cancel queued changes');
  await expect(main()).toContainText('No settings write occurred for this operation');
  await expect(button('Cancel queued changes')).toHaveCount(0);
  assert.equal((await sent('configuration.apply'))[0].args.whenIdle,true);assert.equal((await sent('configuration.cancel')).length,1);
 }],
 ['U11.M03','module-refusal','runtime.module-config',['module.schema-refusal','module.original-plan-retained','module.keyboard'],async()=>{
  await click('Edit full configuration JSON');const parsed=JSON.parse(await field('Full composed plan').inputValue());
  parsed.tools[0].config.limit=3;await field('Full composed plan').fill(JSON.stringify(parsed));await keyboardClick('Apply to loaded session');
  await expect(main().getByRole('alert')).toContainText('Fixture schema refused');await expect(main()).toContainText('Unapplied changes');
 }],
 ['U11.W01','worktree','runtime.worktrees',['worktree.clean','worktree.carry','worktree.ref','worktree.branch','worktree.stale-manifest'],async()=>{
  await expect(main()).toContainText('Uncommitted changes present');
  await field('Starting Git ref or commit').fill(' ');await expect(button('Create managed checkout')).toBeDisabled();
  await field('Starting Git ref or commit').fill(' exact-ref ');await field('New branch (optional)').fill(' fixture-branch ');
  await click('Create managed checkout');await expect(main().getByRole('alert')).toContainText('manifest is stale');
  await field('Include my uncommitted changes').check();await expect(main()).toContainText('Ignored files are excluded');
  await click('Create managed checkout');const writes=await sent('worktree.create');
  assert.deepEqual(writes.map(x=>x.args.mode),['clean','carry_dirty']);
  assert.equal(writes[1].args.ref,'exact-ref');assert.equal(writes[1].args.sourceRevision,'manifest-inert');
 }],
 ['U11.W02','worktree-unknown','runtime.worktrees',['worktree.unknown','worktree.check-readonly','worktree.manifest-readback','worktree.keyboard'],async()=>{
  await expect(main()).toContainText('Needs recovery');await keyboardClick('Check move');
  await expect(main()).toContainText('Move check: Needs recovery');await click('Inspect checkout and manifest');
  await expect(main()).toContainText('"filesPreserved": true');
  assert.equal((await sent('worktree.handoff')).length,0);
 }],
 ['U11.W03','worktree','runtime.worktrees',['worktree.repository','worktree.attach.refusal'],async()=>{
  await summary('Select a repository');await field('Repository folder').fill('/synthetic/other');
  await expect(button('Create managed checkout')).toHaveCount(0);await field('Repository folder').fill('');
  await summary('Attach an existing checkout');await expect(button('Attach checkout')).toBeDisabled();
  await field('Existing worktree path').fill('/synthetic/not-a-member');await click('Attach checkout');
  await expect(main().getByRole('alert')).toContainText('not a member');
 }],
 ['U11.P01','portability-unavailable','runtime.portability',['portability.unavailable','portability.retained-evidence'],async()=>{
  await expect(main()).toContainText('Transfer unavailable');await expect(button('Stage export and stop execution here')).toHaveCount(0);
  await click('Read retained transfers');await summary('Retained transfer evidence');await expect(main()).toContainText('"previousPhase": "releasing"');
 }],
 ['U11.P02','portability','runtime.portability',['portability.inspect','portability.export.clean','portability.export.carry','portability.review','portability.export.refusal'],async()=>{
  await click('Inspect hosts and transfers');await summary('Export this task');
  await expect(button('Stage export and stop execution here')).toBeDisabled();
  await field('Destination').selectOption('peer');await field('I reviewed this task’s transfer contents').check();
  await click('Stage export and stop execution here');await expect(main().getByRole('alert')).toContainText('Export refused');
  await field('Include staged, unstaged and untracked work').check();await click('Stage export and stop execution here');
  assert.deepEqual((await sent('portability.export')).map(x=>x.args.mode),['clean','carry_dirty']);
 }],
 ['U11.P03','portability','runtime.portability',['portability.signature-refusal','portability.import.required','portability.keyboard'],async()=>{
  await summary('Import a staged task');await expect(button('Verify and stage import')).toBeDisabled();
  await field('Package path on this host').fill('/synthetic/signed-package');await field('Destination repository').fill(home());
  await keyboardClick('Verify and stage import');await expect(main().getByRole('alert')).toContainText('signature verification failed');
  assert.equal((await sent('portability.stage')).length,1);
 }],
 ['U11.P04','portability','runtime.portability',['portability.prepared','portability.releasing-unknown','portability.ready','portability.active','portability.released','portability.cancel','portability.release','portability.activate','portability.discard'],async()=>{
  const row=name=>main().locator('[data-transfer-id="'+name+'"]');
  await expect(row('prepared').getByRole('button',{name:'Release source ownership'})).toBeDisabled();
  await expect(row('ready').getByRole('button',{name:'Activate on this host'})).toBeDisabled();
  await field('Signed receipt path copied from the other host').fill('/synthetic/receipt');
  await row('prepared').getByRole('button',{name:'Release source ownership'}).click();
  await expect(main().getByRole('alert')).toContainText('Ownership unchanged');
  await row('ready').getByRole('button',{name:'Activate on this host'}).click();
  await row('active').getByRole('button',{name:'Verify activation receipt'}).click();
  await expect(row('releasing')).toContainText('Inspect both hosts');await expect(row('released').getByRole('button')).toHaveCount(0);
  await expect(button('Cancel unreleased export')).toBeDisabled();await field('What did you verify?').fill('Inert cancellation evidence');
  await click('Cancel unreleased export');await button('Retain source cancellation').first().click();
  assert.equal((await sent('portability.release')).length,1);assert.equal((await sent('portability.activate')).length,2);
 }],
 ['U11.R01','retention','runtime.readiness',['retention.count.min0','retention.count.fraction','retention.hours.min0','retention.hours.fraction','retention.readback','retention.enter'],async()=>{
  const count=field('Conversations to keep ready'),hours=field('Hours to keep an idle conversation ready');
  for(const value of ['','-1','1.5']){await count.fill(value);await count.blur()}
  await hours.fill('-1');await hours.blur();assert.equal((await sent('runtime.retention.update')).length,0);
  await count.fill('0');await count.press('Enter');await expect(count).toHaveValue('0');
  await hours.fill('0');await hours.press('Enter');await expect(hours).toHaveValue('0');
  await hours.fill('0.5');await hours.press('Enter');await expect(hours).toHaveValue('0.5');
  assert.deepEqual((await sent('runtime.retention.update')).map(x=>x.args.patch),[{max_warm_workers:0},{idle_timeout_hours:0},{idle_timeout_hours:.5}]);
  await expect(main()).toContainText('Saved history remains available');
 }],
 ['U11.R02','retention-refusal','runtime.readiness',['retention.refusal','retention.private-draft'],async()=>{
  await field('Conversations to keep ready').fill('4');await field('Conversations to keep ready').press('Enter');
  await expect(main().getByRole('alert')).toContainText('Saved limits unchanged');
  await expect(field('Conversations to keep ready')).toHaveValue('4');
 }],
 ['U11.H01','hub','runtime.automation-hub',['hub.current','hub.all','hub.page.next','hub.page.previous','hub.unknown-no-replay','hub.attention'],async()=>{
  await expect(main()).toContainText('31 schedules');await expect(main()).toContainText('Its input will not be replayed');
  await expect(main().locator('[data-automation-id="inert-unknown"]').getByRole('button',{name:'Review future runs'})).toHaveCount(0);
  await field('Show automations').selectOption('all');await click('More schedules');await expect(main()).toContainText('31–31 of 31');
  await expect(button('More schedules')).toBeDisabled();await click('Previous schedules');
  await expect(main()).toContainText('Inert blocked');const reads=await sent('schedule.overview');
  assert.deepEqual(reads.map(x=>[x.args.status,x.args.offset]),[['current',0],['all',0],['all',30],['all',0]]);
 }],
 ['U11.H02','hub','runtime.automation-hub',['hub.review.keyboard','hub.review.focus','hub.review.cancel','hub.stop-ack-guard'],async()=>{
  const opener=main().locator('[data-automation-id="inert-blocked"]').getByRole('button',{name:'Review future runs'});
  await opener.focus();await page.keyboard.press('Enter');await expect(main().getByRole('heading',{name:'Review future scheduled work'})).toBeFocused();
  await expect(button('Resume future runs')).toBeDisabled();await click('Not now');await expect(opener).toBeFocused();
  assert.equal((await sent('schedule.repairResume')).length,0);assert.equal((await sent('schedule.repairPreview')).length,1);
 }],
 ['U11.H03','hub-error','runtime.automation-hub',['hub.read-error','hub.refresh-no-mutation'],async()=>{
  await expect(main().getByRole('alert')).toContainText('snapshot unavailable');await click('Refresh automations');
  await expect(main().getByRole('alert')).toContainText('snapshot unavailable');assert.equal((await sent('schedule.overview')).length,2);
 }],
 ['U11.H04','hub-empty','runtime.automation-hub',['hub.empty'],async()=>{
  await expect(main()).toContainText('No saved schedules in this view');await expect(button('More schedules')).toHaveCount(0);
 }]
];
const home=()=>'/synthetic/u11';
try{
 vite=await createServer({configFile:false,root,resolve:{preserveSymlinks:true},
  server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{entries:['tests/fixtures/u11-runtime.html'],
   include:['react','react-dom','react-dom/client','lucide-react']}});
 await vite.listen();
 const origin='http://127.0.0.1:'+vite.httpServer.address().port;
 browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',
  args:['--single-process','--no-zygote','--no-sandbox','--disable-dev-shm-usage']});
 page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
 page.setDefaultTimeout(5000);
 page.on('pageerror',error=>report.pageErrors.push(error.message));
 await page.route('**/*',route=>{
  if(new URL(route.request().url()).origin===origin)return route.continue();
  report.forbiddenRequests.push(route.request().url());return route.abort();
 });
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:1000});
  for(const [id,scenario,surfaceId,options,run] of cases){
   if(process.env.U11_CASE_FILTER&&!id.match(process.env.U11_CASE_FILTER))continue;
   const row={id:id+'@'+width,caseId:id,scenario,surfaceId,options,width,status:'RUNNING'};
   report.cases.push(row);
   try{
    await page.goto(origin+'/tests/fixtures/u11-runtime.html?case='+scenario);
    await expect(main()).toBeVisible();await run();
    row.horizontalOverflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
    assert.equal(row.horizontalOverflow,false,'No horizontal document overflow');
    row.calls=await calls();row.status='PASS';
    row.capture=id+'-'+width+'.png';await page.screenshot({path:output+'/'+row.capture,fullPage:true});
   }catch(error){row.status='FAIL';row.error=error.message;row.calls=await calls().catch(()=>[])}
   console.log(row.status,row.id,row.error?.split('\n')[0]||'');
  }
 }
}finally{
 if(browser)await browser.close();if(vite)await vite.close();
 report.finishedAt=new Date().toISOString();report.counts={pass:report.cases.filter(x=>x.status==='PASS').length,fail:report.cases.filter(x=>x.status==='FAIL').length};
 await writeFile(output+'/browser-report.json',JSON.stringify(report,null,2)+'\n');
}
assert.equal(report.pageErrors.length,0,JSON.stringify(report.pageErrors));
assert.equal(report.forbiddenRequests.length,0,'No external traffic');
assert.equal(report.counts.fail,0,'Every named finite case must pass; inspect immutable report');