// Assertion-linked finite production-component fixtures. No actual host actions.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
const root=fileURLToPath(new URL('../',import.meta.url));
const output=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/u13';
await mkdir(output,{recursive:true});
const report={schemaVersion:1,kind:'FINITE_REAL_COMPONENTS_INERT_PEER',pairedServer:null,source:process.env.AMPLIFIER_TEST_SOURCE||null,cases:[],pageErrors:[],consoleErrors:[],blockedRequests:[],sourceHashes:{},tiers:{browserDOM:'run below',pixels:'captured, not inspected',actualPairedHost:'BLOCKED: no authorized target',native:'BLOCKED: no target',assistiveTechnology:'BLOCKED: no target',humanAcceptance:'NOT RUN'}};
for(const name of ['src/shared-work-browser.jsx','src/task-continuity.jsx','src/assignment-controls.jsx','src/assignment-task-list.jsx','src/assignment-adoption.jsx','src/schedules.jsx','tests/fixtures/u13-advanced.jsx','tests/fixtures/u13-data.mjs','tests/u13-advanced-browser.mjs']){
 report.sourceHashes[name]=createHash('sha256').update(await readFile(root+name)).digest('hex');
}
let vite,browser,page;
const main=()=>page.getByRole('main',{name:'U13 component'});
const button=label=>['Populated recorded promise','Second page promise'].includes(label)?main().getByRole('button',{name:new RegExp(label)}):main().getByRole('button',{name:label,exact:true});
const click=label=>button(label).click();
const disclosure=label=>main().locator('summary').filter({hasText:label}).first().click();
const calls=()=>page.evaluate(()=>window.u13Calls);
const count=async action=>(await calls()).filter(c=>c.action===action).length;
const keyboard=async label=>{await button(label).focus();await page.keyboard.press('Enter')};
const cases=[
 ['work-populated','U13-WORK-01',['criteria:independent,owner,different,incomplete,unclassified,missing','publication:reported','resources:owner-report','human-decision:superseded'],async()=>{
  await keyboard('Populated recorded promise');
  for(const text of ['Independent check recorded.','Owner check recorded — not independent.','Different candidate — not current.','Incomplete check reference — not verified.','Unclassified evidence — not verified.','No qualified check recorded for this criterion.','no longer current','Publication report','Reported resources','independently verified: false'])await expect(main()).toContainText(text);
  await expect(main().getByRole('heading',{name:'Populated recorded promise'})).toBeFocused();
  await click('Read more source');await expect(main().getByRole('region',{name:'Original source'})).toContainText('Original source part one. End of original source.');
  await click('Read history');await expect(main()).toContainText('Newer history exists');
  await click('Read original source');await click('Read more correction source');
  await expect(main().getByRole('region',{name:'Retained event source'})).toContainText('Correction source part one. End of correction.');
  await click('Read event: event-1');await expect(main().getByRole('region',{name:'Exact event'})).toContainText('event-1');
  await click('Next history');await expect(button('Read correction source')).toBeVisible();
  await click('Open chat: helper');await expect(main()).toContainText('Navigation cancelled; current view kept.');
  await click('Back to Work');await expect(button('Populated recorded promise')).toBeFocused();
  const actions=(await calls()).map(c=>c.action);assert.ok(actions.every(a=>a.startsWith('workspace.work.')),'Inspection only dispatches reads');
 }],
 ['work-pages','U13-WORK-02',['filter:accepted,all,attention,proposed,closed','query','next/previous','capture-coverage'],async()=>{
  for(const filter of ['all','attention','proposed','closed','accepted']){await main().getByLabel('Show work',{exact:true}).selectOption(filter);await expect(main()).toContainText('Populated recorded promise')}
  await main().getByLabel('Find work',{exact:true}).fill('retained');await expect(main()).toContainText('Populated recorded promise');
  await click('Next work');await expect(button('Second page promise')).toBeVisible();await click('Previous work');await expect(button('Populated recorded promise')).toBeVisible();
  await disclosure('Capture coverage');await click('Read capture coverage');await expect(main()).toContainText('3 observed inputs; 1 unresolved');
  const reads=(await calls()).filter(c=>c.action==='workspace.work.list');assert.ok(reads.some(c=>c.args.after==='work-page-2'));assert.ok(reads.some(c=>c.args.query==='retained'));
 }],
 ['work-stale','U13-WORK-03',['stale detail','retained observation','read recovery'],async()=>{
  await click('Populated recorded promise');await click('Refresh detail');
  await expect(main().getByRole('alert')).toContainText('newer Work revision');
  await expect(main()).toContainText('Previous observation retained — stale.');
  await expect(main()).toContainText('record revision 4');
 }],
 ['work-hostile','U13-WORK-04',['foreign action reference disabled','no source dispatch'],async()=>{
  await click('Populated recorded promise');await click('Read history');
  await expect(button('Read original source')).toBeDisabled();await expect(main()).toContainText('Source reference unavailable');
  assert.equal(await count('schedule.create'),0);assert.equal(await count('workspace.work.source'),0);
 }],
 ['work-history-stale','U13-WORK-05',['history snapshot mismatch','retain previous page'],async()=>{
  await click('Populated recorded promise');await click('Read history');await click('Next history');
  await expect(main().getByRole('alert')).toContainText('History snapshot changed');
  await expect(button('Read event: event-1')).toBeVisible();
 }],
 ['task-cold','U13-TASK-01',['cold task','unicode pagination','bounded completion','owner switch'],async()=>{
  await click('Load saved task');await expect(main()).toContainText('Task objective not loaded');
  await disclosure('Record a blocker or completion');
  await main().getByLabel('Evidence that the objective is complete').fill('Inert proof');await expect(button('Complete task with evidence')).toBeDisabled();
  await click('Load missing details');await expect(main()).toContainText('Keep retained evidence 🧭');await expect(button('Complete task with evidence')).toBeEnabled();
  const pages=(await calls()).filter(c=>c.action==='task.detail');assert.deepEqual(pages.filter(c=>c.args.field==='objective').map(c=>c.args.offset),[0,2000]);
  assert.equal(await count('task.complete'),0);
  await page.getByRole('button',{name:'Fixture: switch owner'}).click();await expect(main()).not.toContainText('Keep retained evidence');
  await click('Load saved task');await expect(main()).toContainText('Task objective not loaded');
  assert.equal((await calls()).filter(c=>c.action==='task.get').at(-1).args.sessionId,'other-owner');
 }],
 ['task-bad-page','U13-TASK-02',['changed paged detail rejected','no completion'],async()=>{
  await click('Load saved task');await click('Load missing details');await expect(main().getByRole('alert')).toContainText('task detail page changed');
  await disclosure('Record a blocker or completion');await main().getByLabel('Evidence that the objective is complete').fill('Not enough');
  await expect(button('Complete task with evidence')).toBeDisabled();assert.equal(await count('task.complete'),0);
 }],
 ['tasks-pages','U13-TASKS-01',['8+2 active pages','history','detail','unavailable prerequisite','owner isolation'],async()=>{
  await disclosure('Shared task list');await expect(main()).toContainText('Shared task-8');await expect(main()).not.toContainText('Shared task-9');
  await keyboard('Next tasks');await expect(main()).toContainText('Shared task-9');await expect(main()).toContainText('Page 2');
  await click('Previous tasks');await expect(main()).toContainText('Page 1');await click('Task history');await expect(main()).toContainText('Reported complete');
  await click('View task details');await expect(main()).toContainText('Unavailable prerequisite · absent');
  await click('Close task details');await expect(main().getByRole('region',{name:'Task details'})).toHaveCount(0);
  await page.getByRole('button',{name:'Fixture: switch owner'}).click();await expect(main()).not.toContainText('Shared task-1');
 }],
 ['tasks-conflict','U13-TASKS-02',['claim conflict','passive readback','no automatic retry'],async()=>{
  await disclosure('Shared task list');await button('Claim for this chat').first().click();
  await expect(main().getByRole('alert')).toContainText('Claim conflict');await expect(main()).toContainText('Responsibility: Helper');
  assert.equal(await count('assignment.tasks.claim'),1);
  await click('Refresh tasks');assert.equal(await count('assignment.tasks.claim'),1);
  assert.ok((await calls()).filter(c=>c.action==='assignment.tasks.list').length>=2);
 }],
 ['adoption-options','U13-ASSIGN-01',['ineligible','eligible','paged peer','review revision','inert adoption'],async()=>{
  await disclosure('Shared tasks and assignment');await disclosure('Add an existing chat');
  await main().getByLabel('Chat to add').selectOption('busy-peer');await expect(button('Add chat')).toBeDisabled();await expect(main()).toContainText('Current work has not settled.');
  await click('Next chats');await main().getByLabel('Chat to add').selectOption('peer');await expect(button('Add chat')).toBeEnabled();
  await click('Add chat');await expect(main()).toContainText('3 current members');
  const writes=await page.evaluate(()=>window.u13Writes);assert.equal(writes.length,1);assert.equal(writes[0].args.expectedTargetRevision,'peer-revision');
 }],
 ['adoption-mismatch','U13-ASSIGN-02',['wrong target eligible review rejected'],async()=>{
  await disclosure('Shared tasks and assignment');await disclosure('Add an existing chat');await main().getByLabel('Chat to add').selectOption('peer');
  await expect(main().getByRole('alert')).toContainText('review did not match');assert.equal(await count('assignment.adopt'),0);
 }],
 ['assignment-limits','U13-ASSIGN-03',['seven numeric limits','unknown policy both','estimate checkbox','inert save/readback','cancel draft','pricing'],async()=>{
  await disclosure('Shared tasks and assignment');await expect(main()).toContainText('Total tokens: 234');await expect(main()).toContainText('0.12 (estimated)');
  await disclosure('Assignment limits');
  const values={'Open helper chats':'3','Concurrent model calls':'4','Current assignment members':'5','Total token limit':'12000','Token allowance per call':'200','Cost limit (USD)':'8.5','Cost allowance per call (USD)':'0.02'};
  for(const [label,value] of Object.entries(values))await main().getByLabel(label,{exact:true}).fill(value);
  await main().getByLabel('When settled usage is unknown').selectOption('allow');await main().getByLabel('Include attributed cost estimates').check();
  await click('Save assignment limits');await expect(button('Save assignment limits')).toBeDisabled();
  for(const [label,value] of Object.entries(values))await expect(main().getByLabel(label,{exact:true})).toHaveValue(value);
  const write=(await page.evaluate(()=>window.u13Writes))[0];assert.deepEqual([write.args.maxOpenTasks,write.args.maxConcurrentCalls,write.args.maxMembers,write.args.maxTotalTokens,write.args.reserveTokens,write.args.maxCostUsd,write.args.reserveCostUsd],[3,4,5,12000,200,8.5,.02]);assert.equal(write.args.unknownPolicy,'allow');assert.equal(write.args.includeEstimatedCost,true);
  await main().getByLabel('When settled usage is unknown').selectOption('pause');await click('Discard draft and use latest');await expect(main().getByLabel('When settled usage is unknown')).toHaveValue('allow');
  await main().getByLabel('Open helper chats',{exact:true}).fill('');await click('Save assignment limits');await expect(main().getByLabel('Open helper chats',{exact:true})).toHaveValue('');
 }],
 ['assignment-members','U13-ASSIGN-04',['integration assign/clear','retire','active owner detach refusal','retained records'],async()=>{
  await disclosure('Shared tasks and assignment');await disclosure('Integration responsibility');await main().getByLabel('Responsible conversation').selectOption('helper');await click('Save integration responsibility');await expect(main()).toContainText('Integration responsibility: Helper');
  await main().getByLabel('Responsible conversation').selectOption('');await click('Save integration responsibility');await expect(main()).toContainText('Integration responsibility: Not assigned');
  await disclosure('Finish a member');await main().getByLabel('Finished conversation').selectOption('helper');await click('Retire finished member');await expect(main()).toContainText('1 current members · 2 retained members');
  await disclosure('Membership and accounting details');await click('Detach this settled chat');
  await expect(main().getByRole('alert')).toContainText('Stop the assignment');
  await expect(main()).toContainText('1 current members · 2 retained members');
  const writes=await page.evaluate(()=>window.u13Writes);assert.deepEqual(writes.map(c=>c.action),['assignment.integration','assignment.integration','assignment.retire']);assert.ok(writes.every(c=>c.id));
 }],
 ['assignment-owner','U13-ASSIGN-05',['owner switch','no stale assignment controls'],async()=>{
  await disclosure('Shared tasks and assignment');await disclosure('Membership and accounting details');await expect(main()).toContainText('assignment-owner');
  await page.getByRole('button',{name:'Fixture: switch owner'}).click();await expect(main()).not.toContainText('assignment-owner');
  await disclosure('Shared tasks and assignment');await disclosure('Membership and accounting details');await expect(main()).toContainText('assignment-other-owner');
 }],
 ['assignment-detach','U13-ASSIGN-06',['stopped owner detach','exact binding','passive relationship readback','retained history/accounting'],async()=>{
  await disclosure('Shared tasks and assignment');await expect(main()).toContainText('Assignment stopped');
  const before=await page.evaluate(()=>structuredClone(window.u13RetainedLedger));
  await disclosure('Membership and accounting details');await click('Detach this settled chat');
  await expect(main()).toContainText('This chat has no assignment');await expect(button('Detach this settled chat')).toHaveCount(0);
  await click('Refresh assignment');await expect(main()).toContainText('This chat has no assignment');
  const after=await page.evaluate(()=>window.u13RetainedLedger),writes=await page.evaluate(()=>window.u13Writes);
  assert.equal(writes.length,1);assert.deepEqual(writes[0].args,{sessionId:'owner',expectedRevision:3});assert.ok(writes[0].id);
  assert.equal(after.detached,true);assert.equal(after.members.owner.status,'detached');assert.equal(after.revision,4);
  assert.deepEqual(after.usage,before.usage);assert.deepEqual(after.history.slice(0,before.history.length),before.history);assert.equal(after.history.at(-1).kind,'detached');
  assert.ok((await calls()).filter(c=>c.action==='assignment.read').length>=3);
 }],
 ['schedule-dst','U13-SCHED-01',['inert DST-policy caption and occurrence display','timezone invalid/recovery','invalid interval','cancel no activation'],async()=>{
  await keyboard('Create schedule');await main().getByLabel('Saved instructions').fill('Inert DST review');
  await main().getByLabel('Timezone',{exact:true}).fill('Invalid/Zone');await click('Preview schedule');await expect(main().getByRole('alert')).toContainText('Timezone is unavailable');
  await main().getByLabel('Timezone',{exact:true}).fill('America/New_York');await main().getByLabel('Start date',{exact:true}).fill('2030-11-03');await main().getByLabel('Local time',{exact:true}).fill('01:30');
  await click('Preview schedule');await expect(main()).toContainText('Repeated local times run once');await expect(main().getByRole('heading',{name:'Confirm scheduled work'})).toBeFocused();
  const preview=main().locator('[data-part="schedule-preview"]');
  const expectedOccurrence=new Date('2030-11-03T05:30:00Z').toLocaleString('en-US',{timeZone:'America/New_York'})+' (America/New_York)';
  await expect(preview).toContainText('2030-11-03 (America/New_York)');await expect(preview).toContainText('Daily at 01:30 (America/New_York)');
  await expect(preview.locator('ul li')).toHaveCount(1);await expect(preview.locator('ul li')).toHaveText(expectedOccurrence);
  const normalized=(await calls()).filter(c=>c.action==='schedule.preview').at(-1).args.spec;
  assert.deepEqual(normalized,{kind:'daily',timezone:'America/New_York',startDate:'2030-11-03',localTime:'01:30'});
  await main().getByLabel('Repeat',{exact:true}).selectOption('interval');await main().getByLabel('Repeat every (minutes)').fill('0');await click('Preview schedule');await expect(main().getByRole('alert')).toContainText('Interval must be at least');
  await click('Cancel');await expect(button('Create schedule')).toBeFocused();assert.equal(await count('schedule.create'),0);assert.equal(await count('schedule.update'),0);
  const previews=(await calls()).filter(c=>c.action==='schedule.preview');assert.ok(previews.some(c=>c.args.spec.intervalSeconds===0));assert.ok(previews.some(c=>c.args.spec.timezone==='America/New_York'));
 }],
 ['schedule-states','U13-SCHED-02',['active,paused,needs_review,cancelled','completed,failed,unknown,abandoned','foreign owner disabled','no reconciliation effect'],async()=>{
  for(const text of ['Schedule active','Schedule paused','Schedule needs review','Schedule cancelled'])await expect(main()).toContainText(text);
  for(const item of await main().locator('summary').all())await item.click();
  for(const phase of ['completed','failed','unknown','abandoned'])await expect(main()).toContainText('Inert occurrence '+phase);
  const foreign=main().locator('[data-schedule-id="s1"]');await expect(foreign.getByRole('button',{name:'Review schedule',exact:true})).toBeDisabled();await expect(foreign.getByRole('button',{name:'Cancel schedule',exact:true})).toBeDisabled();
  await expect(main().locator('[data-schedule-id="own-ready"]').getByRole('button',{name:'Review schedule',exact:true})).toBeEnabled();
  await expect(main().locator('[data-schedule-id="foreign-ready"]').getByRole('button',{name:'Review schedule',exact:true})).toBeDisabled();
  const unknown=main().locator('[data-schedule-id="s0"]');await expect(unknown.getByRole('button',{name:'Review schedule',exact:true})).toBeDisabled();
  await expect(unknown.getByRole('button',{name:'Mark run completed',exact:true})).toBeDisabled();
  await unknown.getByLabel('Reconciliation evidence').fill('Equal inert observed evidence');await foreign.getByLabel('Reconciliation evidence').fill('Equal inert observed evidence');
  await expect(unknown.getByRole('button',{name:'Mark run completed',exact:true})).toBeEnabled();await expect(foreign.getByRole('button',{name:'Mark run completed',exact:true})).toBeDisabled();assert.equal((await calls()).length,0);
 }],
];
try{
 vite=await createServer({configFile:false,root,cacheDir:root+'node_modules/.vite-u13',resolve:{preserveSymlinks:true},server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{entries:['tests/fixtures/u13-advanced.jsx'],include:['react','react-dom','react-dom/client']}});
 await vite.listen();
 browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--single-process','--no-zygote','--no-sandbox','--disable-dev-shm-usage']});
 const origin=vite.resolvedUrls.local[0];
 const context=await browser.newContext({reducedMotion:'reduce',colorScheme:'light',locale:'en-US'});
 await context.addInitScript(()=>sessionStorage.clear());
 page=await context.newPage();page.setDefaultTimeout(7000);
 await page.route('**/*',route=>{const url=new URL(route.request().url());if(url.origin!==new URL(origin).origin){report.blockedRequests.push(url.origin+url.pathname);return route.abort()}return route.continue()});
 const selected=process.env.U13_CASES?.split(',').filter(Boolean);
 report.selection={declaredCaseIds:cases.map(row=>row[1]),selectedCaseIds:cases.filter(row=>!selected||selected.includes(row[1])).map(row=>row[1]),widths:[1440,390]};
 for(const width of [1440,390])for(const [caseId,id,options,run] of cases.filter(row=>!selected||selected.includes(row[1]))){
  await page.setViewportSize({width,height:1000});page.removeAllListeners('pageerror');page.removeAllListeners('console');
  page.on('pageerror',e=>report.pageErrors.push({id,width,error:e.message}));
  page.on('console',m=>{if(m.type()==='error')report.consoleErrors.push({id,width,error:m.text().slice(0,1000)})});
  const row={id,caseId,width,detail:'standard',options,status:'RUNNING'};
  try{
   await page.goto(origin+'tests/fixtures/u13-advanced.html?case='+caseId,{waitUntil:'networkidle'});await expect(main()).toBeVisible();await run();
   row.overflow=await page.evaluate(()=>({document:document.documentElement.scrollWidth>innerWidth+1,main:document.querySelector('main').scrollWidth>document.querySelector('main').clientWidth+1}));assert.equal(row.overflow.document,false,'document horizontal overflow');
   row.calls=await calls();row.writes=await page.evaluate(()=>window.u13Writes);
   row.screenshot=`${id}-${width}.png`;await page.screenshot({path:output+'/'+row.screenshot,fullPage:true});row.screenshotSha256=createHash('sha256').update(await readFile(output+'/'+row.screenshot)).digest('hex');row.status='PASS';
  }catch(error){row.status='FAIL';row.error=error.message;row.calls=await calls().catch(()=>[]);await page.screenshot({path:output+`/${id}-${width}-FAIL.png`,fullPage:true}).catch(()=>{});}
  finally{report.cases.push(row);await writeFile(output+'/browser-report.json',JSON.stringify(report,null,2)+'\n')}
 }
 assert.equal(report.cases.filter(c=>c.status==='FAIL').length,0);assert.equal(report.pageErrors.length,0);assert.equal(report.blockedRequests.length,0);
}finally{await browser?.close();await vite?.close();report.completedAt=new Date().toISOString();await writeFile(output+'/browser-report.json',JSON.stringify(report,null,2)+'\n')}
console.log(JSON.stringify({cases:report.cases.length,pass:report.cases.filter(c=>c.status==='PASS').length,pageErrors:report.pageErrors.length,output}));