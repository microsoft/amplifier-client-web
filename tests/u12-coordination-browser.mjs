// Finite visible-control assertions. Production components, inert producers only.
import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
const out=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/u12';
await mkdir(out,{recursive:true});
const report={kind:'REAL COMPONENT / INERT PRODUCERS',source:process.env.AMPLIFIER_TEST_SOURCE,pairedServer:'NONE (synthetic contracts only)',
 cases:[],pageErrors:[],externalRequests:[],startedAt:new Date().toISOString(),pixels:'NOT CAPTURED OR INSPECTED'};
report.sourceHashes={};
for(const path of ['src/coordination.jsx','src/coordination-observations.jsx','src/workspace-review.jsx','src/integration-evidence.jsx','src/integration-validation.jsx','tests/fixtures/u12-coordination.jsx','tests/fixtures/u12-coordination.html','tests/u12-coordination-browser.mjs'])report.sourceHashes[path]=createHash('sha256').update(await readFile(path)).digest('hex');
let vite,browser,page;
const main=()=>page.getByRole('main',{name:'Audited U12 component'});
const button=label=>main().getByRole('button',{name:label,exact:true});
const expand=async label=>{const summary=main().locator('summary').filter({hasText:new RegExp('^'+label.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$')}).first();await summary.focus();await summary.press('Enter')};
const click=async label=>button(label).click();
const calls=()=>page.evaluate(()=>window.u12Calls);
const option=async value=>page.evaluate(value=>Object.assign(window.u12Options,value),value);
const open=async(mode='panel',variant='normal')=>{await page.goto(vite.resolvedUrls.local[0]+`tests/fixtures/u12-coordination.html?mode=${mode}&variant=${variant}`);await expect(main()).toBeVisible()};
async function check(id,surface,options,run){try{await run();await expect(page.getByLabel('Private unaffected draft')).toHaveValue('KEEP PRIVATE');report.cases.push({id,surface,options,status:'PASS'})}catch(e){report.cases.push({id,surface,options,status:'FAIL',error:e.message});throw e}}
async function integration(){await open('integration');await expand('Combine and check work')}
async function selectCandidate(){await click('Load saved observations');await click('Select candidate');await expect(main().getByRole('region',{name:'Selected candidate'})).toBeVisible()}
try{
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),resolve:{preserveSymlinks:true},
  cacheDir:'node_modules/.vite-u12',server:{host:'127.0.0.1',port:0,hmr:false},
  optimizeDeps:{entries:['tests/fixtures/u12-coordination.html'],include:['react','react-dom','react-dom/client','lucide-react']}});
 await vite.listen();
 browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--single-process','--no-zygote','--no-sandbox','--disable-dev-shm-usage']});
 page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
 page.setDefaultTimeout(6000);page.on('pageerror',e=>report.pageErrors.push(e.message));
 await page.route('**/*',route=>{const url=new URL(route.request().url());if(url.hostname!=='127.0.0.1'){report.externalRequests.push(url.origin);return route.abort()}if(url.pathname.startsWith('/api/')){report.externalRequests.push(url.pathname);return route.abort()}return route.continue()});
 await check('U12-P01','coordination.panel',['scope','empty-boundary','keyboard'],async()=>{
  await open('panel','scope-error');await expect(main().getByRole('alert')).toContainText('no longer belongs');
  await expect(main().locator('summary').filter({hasText:'Follow up or watch work'})).toHaveCount(0);
 });
 await check('U12-P02','coordination.panel',['workspace-target-page','dedup','navigation-refusal'],async()=>{
  await open();await expand('Workspace chat list');await click('Load more workspace chats');
  await expect(main().locator('[data-workspace-chat-id]')).toHaveCount(2);
  assert.equal((await calls()).filter(c=>c.action==='coordination.list').at(-1).args.offset,20);
  await main().getByRole('button',{name:'Open chat: Target 0',exact:true}).click();
  await expect(main().getByRole('alert')).toContainText('Synthetic navigation refused');
 });
 await check('U12-P03','coordination.requests',['recent-eight-bound','qualified-v-staged','10-exact-requests'],async()=>{
  await open();await expect(main()).toContainText('10 recent requests retained; showing the latest eight');
  await expect(main()).toContainText('Success reported; not qualified');
  await expand('Exact requests, messages and saved results');
  await expect(main().locator('[data-request-id]')).toHaveCount(10);
  await expect(main().locator('[data-request-id="request-0"]')).toContainText('Qualified terminal evidence');
 });
 await check('U12-P04','coordination.requests',['exact-result','return-state','earlier-reply','artifact-unavailable'],async()=>{
  const row=main().locator('[data-request-id="request-0"]');await row.getByRole('button',{name:'Inspect exact result',exact:true}).click();
  await expect(row).toContainText('Automatic return: Registered');await expect(row).toContainText('Terminal qualification');
  await expect(row).toContainText('not independent artifact verification');
  await row.locator('summary').filter({hasText:'Earlier replies'}).click();
  await expect(row.locator('[data-response-revision="1"]')).toContainText('Not qualified');
  await expect(row).toContainText('Original not retained');await expect(row).toContainText('Some file versions were not saved');
  await row.getByRole('button',{name:'Open saved reply 1',exact:true}).click();
  await expect(main().getByRole('alert')).toContainText('Exact artifact version unavailable');
  const file=(await calls()).filter(c=>c.action==='canvas.openFile').at(-1);assert.equal(file.args.referenceResponseRevision,1);assert.equal(file.args.expectedSha256,'a'.repeat(64));
 });
 await check('U12-P05','coordination.requests',['exact-terminal','bounded-message','close'],async()=>{
  await main().locator('[data-request-id="request-0"]').getByRole('button',{name:'Open exact terminal message',exact:true}).click();
  await expect(main().getByRole('article',{name:'Original message'})).toContainText('Exact message terminal');
  await expect(main()).toContainText('Bounded excerpt; original retained');
  await click('Close original message');await expect(main().getByRole('article',{name:'Original message'})).toHaveCount(0);
 });
 await check('U12-P06','coordination.requests',['qualification-producer-error'],async()=>{
  await option({fail:'coordination.result'});await main().locator('[data-request-id="request-1"]').getByRole('button',{name:'Inspect exact result'}).click();
  await expect(main().getByRole('alert')).toContainText('Synthetic producer refused coordination.result');
 });
 await check('U12-P07','coordination.requests',['cancel-unknown','same-operation','no-original-replay'],async()=>{
  await open();await expand('Exact requests, messages and saved results');const row=main().locator('[data-request-id="request-2"]');
  await row.locator('summary').filter({hasText:'Ask to stop this request'}).click();await row.getByLabel('Optional guidance').fill('Only this request');
  await option({fail:'coordination.cancel'});await row.getByRole('button',{name:'Request cancellation',exact:true}).click();
  await expect(row.getByRole('alert')).toContainText('original work was not resent');
  await expect(row.getByLabel('Optional guidance')).toBeDisabled();
  await option({fail:null});await row.getByRole('button',{name:'Check cancellation again',exact:true}).click();
  const sent=(await calls()).filter(c=>c.action==='coordination.cancel');assert.equal(sent.length,2);assert.deepEqual(sent[0],sent[1]);
 });
 await check('U12-P08','coordination.panel',['watch-max8','report-excerpt','cursor-gap','stop'],async()=>{
  await open();await expand('Follow up or watch work');
  for(let i=0;i<8;i++)await main().getByRole('checkbox',{name:'Target '+i+' · '+(i===0?'Worker':'Conversation'),exact:true}).check();
  await expect(main().getByRole('checkbox',{name:'Target 8 · Conversation',exact:true})).toBeDisabled();
  await expect(main()).toContainText('Report excerpt. Open the saved conversation for more');
  await expect(main()).toContainText('Some older reports are no longer retained');
  await click('Stop watching');await expect(main()).toContainText('Choose targets to watch');
  await expect(main().getByRole('checkbox',{name:'Target 8 · Conversation',exact:true})).toBeEnabled();
 });
 await check('U12-P09','coordination.panel',['wait-error','watch-cancel'],async()=>{
  await open('panel','wait-error');await expand('Follow up or watch work');
  await main().getByRole('checkbox').first().check();await expect(main().getByRole('alert')).toContainText('Synthetic target is unavailable');await click('Stop watching');
 });
 await check('U12-P10','coordination.panel',['followup-unknown','private-draft','no-replay'],async()=>{
  await open('panel','unknown');await expand('Follow up or watch work');
  const target=main().getByRole('region',{name:'Worker: Target 0'});await target.locator('summary').click();
  await target.getByLabel('Follow-up for Target 0').fill('PRIVATE FOLLOWUP');await target.getByRole('button',{name:'Send follow-up'}).click();
  await expect(main().getByRole('alert')).toContainText('Delivery is unknown');await expect(target.getByLabel('Follow-up for Target 0')).toHaveValue('PRIVATE FOLLOWUP');
  assert.equal((await calls()).filter(c=>c.action==='coordination.followup').length,1);
 });
 await check('U12-P11','coordination.requests',['qualification-denial','retained-result-not-replaced'],async()=>{
  await open();await expand('Exact requests, messages and saved results');await option({deny:'coordination.result'});
  await main().locator('[data-request-id="request-0"]').getByRole('button',{name:'Inspect exact result',exact:true}).click();
  await expect(main().getByRole('alert')).toContainText('Synthetic qualification denied');
  await expect(main().locator('[data-request-id="request-0"]')).toContainText('Current exact report');
 });
 await check('U12-I01','coordination.integration',['repository-choices','duplicate-basenames','inspect-fixed-ref'],async()=>{
  await integration();const select=main().getByLabel('Repository or working copy');
  await expect(select.locator('option')).toHaveCount(5);await expect(select).not.toContainText('not-ready');
  await select.selectOption('/synthetic/copy/app');await click('Inspect and add repository');
  await expect(main().locator('.a-integration-repository')).toContainText('Includes uncommitted changes');
  await main().locator('.a-integration-repository summary').click();await expect(main()).toContainText('source-/synthetic/copy/app');
  assert.equal((await calls()).filter(c=>c.action==='worktree.inspect').at(-1).args.repositoryPath,'/synthetic/copy/app');
 });
 await check('U12-I02','coordination.integration',['manual-malformed','not-array','duplicate','max8','remove'],async()=>{
  await integration();await expand('Advanced source and import expectations');const field=main().getByLabel('Repository expectations (JSON array)');
  for(const value of ['{','{}',JSON.stringify([{repositoryPath:'x',sourceRevision:'a'},{repositoryPath:'x',sourceRevision:'b'}]),JSON.stringify(Array.from({length:9},(_,i)=>({repositoryPath:'/r'+i,sourceRevision:'ref'+i})))]){
   await field.fill(value);await click('Apply manual repository expectations');await expect(main().getByRole('alert')).toBeVisible();await expect(main().locator('.a-integration-repository')).toHaveCount(0);
  }
  await field.fill(JSON.stringify(Array.from({length:8},(_,i)=>({repositoryPath:'/r'+i,sourceRevision:'ref'+i}))));
  await click('Apply manual repository expectations');await expect(main().locator('.a-integration-repository')).toHaveCount(8);
  await main().getByLabel('Repository or working copy').selectOption('custom');await main().getByLabel('Repository folder',{exact:true}).fill('/ninth');await click('Inspect and add repository');
  await expect(main().getByRole('alert')).toContainText('at most eight');await click('Remove r0');await expect(main().locator('.a-integration-repository')).toHaveCount(7);
 });
 await check('U12-I03','coordination.integration',['dependency-json','not-array','loaded-modules'],async()=>{
  await integration();await expand('Advanced source and import expectations');const field=main().getByLabel('Dependency expectations (JSON array)');
  await field.fill('{}');await click('Inspect loaded sources');await expect(main().getByRole('alert')).toContainText('must be a JSON array');
  await field.fill('[{"module":"fixture.module"}]');await click('Inspect loaded sources');
  assert.deepEqual((await calls()).filter(c=>c.action==='runtime.provenance').at(-1).args.modules,['fixture.module']);
  await expect(main().locator('[data-part="integration-result"]')).toContainText('unavailable');
 });
 await check('U12-I04','coordination.integration',['capture-exact-ref','stale','conflicts','readback'],async()=>{
  await integration();await click('Add inspected repository');await main().getByLabel('What are you checking?').fill('Source exactness');
  await click('Save candidate observation');await click('Recheck this candidate');
  await expect(main().locator('[data-part="integration-result"]')).toContainText('Recheck: mismatch');
  await main().locator('[data-part="integration-result"] summary').click();await expect(main()).toContainText('Source changed after capture');
  assert.deepEqual((await calls()).find(c=>c.action==='integration.capture').args.repositories,[{repositoryPath:'/synthetic/inspected',sourceRevision:'source-1'}]);
 });
 await check('U12-I05','coordination.integration',['saved-observation-paging','candidate-selection','identity'],async()=>{
  await integration();await selectCandidate();await click('Load older observations');
  await expect(main().locator('[data-observation-id]')).toHaveCount(3);
  assert.equal((await calls()).filter(c=>c.action==='integration.list').at(-1).args.before,'older-cursor');
  await expand('Candidate identity and exact versions');await expect(main()).toContainText('exact-1');
 });
 await check('U12-I06','coordination.integration',['unknown-validation','pending-disabled','same-id','no-command'],async()=>{
  await open('integration','unknown-validation');await expand('Combine and check work');await selectCandidate();await expand('Run checks and collect results');
  await main().getByLabel('Validation command',{exact:true}).fill('INERT fixture check');await click('Run validation command');
  await expect(main().getByRole('alert')).toContainText('Synthetic lost response');
  await expect(main().getByLabel('Validation command',{exact:true})).toBeDisabled();await expect(button('Run validation command')).toBeDisabled();
  await click('Check the same integration request');
  const sent=(await calls()).filter(c=>c.action==='integration.validate');assert.equal(sent.length,2);assert.deepEqual(sent[0],sent[1]);
  await expect(main()).toContainText('Validation request: completed');await expect(main()).toContainText('do not certify test quality');
 });
 await check('U12-I07','coordination.integration',['saved-runs','older-runs','unvalidated','collection-malformed','partial'],async()=>{
  await integration();await selectCandidate();await expand('Run checks and collect results');await click('Load saved runs for this candidate');
  await expect(main().getByRole('radio')).toHaveCount(1);await click('Load older saved runs');await expect(main().getByRole('radio')).toHaveCount(2);
  await main().getByRole('radio').last().check();await click('Leave this repository unvalidated');await expect(button('Collect validation results')).toBeDisabled();
  await main().getByRole('radio').first().check();await expand('Advanced collection inputs');await expand('Result files and publication reports');
  await main().getByLabel('Integration result declarations').fill('{}');await click('Collect validation results');await expect(main().getByRole('alert')).toContainText('must be an array');
  await main().getByLabel('Integration result declarations').fill('[]');await main().getByLabel('Validation receipt IDs (overrides the selected runs)').fill('run-2');
  await click('Collect validation results');await expect(main().locator('[data-part="validation-result"]')).toContainText('Combined result: partial');
  await expect(main()).toContainText('No native completion witness');assert.deepEqual((await calls()).filter(c=>c.action==='integration.collect').at(-1).args.validationIds,['run-2']);
 });
 await check('U12-R01','coordination.review',['source-mismatch','runtime-unverified','missing-observations','navigation-refusal'],async()=>{
  await open('review');await expect(main()).toContainText('Previously active; current execution unverified');
  await expect(main()).toContainText('Saved source check: mismatch');await expect(main()).toContainText('Assignment responsibility is unavailable');
  await expand('Saved location and decisions');await expect(main()).toContainText('Older move details are not available');await expect(main()).toContainText('Move outcome unknown');
  await main().getByRole('button',{name:'Open chat to review: Review first page'}).click();await expect(main().getByRole('alert')).toContainText('Synthetic navigation refused');
 });
 await check('U12-R02','coordination.review',['next','previous','refresh','source-links'],async()=>{
  await click('Next review page');await expect(main()).toContainText('Review second page');await click('Previous review page');await expect(main()).toContainText('Review first page');
  await click('Review source checks');assert.equal((await calls()).at(-1).args.section,'integration');
  await click('Refresh review');await expect(button('Previous review page')).toHaveCount(0);
 });
 await check('U12-R03','coordination.review',['serving-identity','runtime-unavailable','probe-error'],async()=>{
  await expand('App update and worker details');await expect(main()).toContainText('synthetic-server-1');
  await expand('Serving frontend identity');await expect(main()).toContainText('synthetic-build-1');
  await click('Inspect this chat’s loaded sources');await expect(main()).toContainText('No existing worker observation');await expect(main()).toContainText('not an automatic release-adoption check');
  await option({fail:'runtime.provenance'});await click('Inspect this chat’s loaded sources');await expect(main().getByRole('alert')).toContainText('Synthetic producer refused');
 });
 await check('U12-R04','coordination.review',['wrong-scope','missing-source'],async()=>{
  await open('review','wrong-review');await expect(main().getByRole('alert')).toContainText('scope changed');await expect(main().locator('[data-review-chat]')).toHaveCount(0);
  await open('review','missing');await expect(main()).toContainText('No retained source-check observations');
 });
 await check('U12-O01','coordination.panel',['recap-reset','paging','cursor-readback','diagnostics'],async()=>{
  await open('observations');await expect(main()).toContainText('Synthetic change 1');await expect(main()).toContainText('comparison is no longer available');
  await click('Show 8 more changes');await expect(main()).toContainText('Synthetic change 2');
  assert.equal((await calls()).filter(c=>c.action==='coordination.recap').at(-1).args.cursor,'recap-1');
  await expand('Work phase diagnostics');await expect(main().getByLabel('Portable work phase report')).toContainText('"client"');
  const download=page.waitForEvent('download');await click('Save phase report');assert.equal((await download).suggestedFilename(),'amplifier-work-phases.json');
 });
 await check('U12-N01','coordination.integration',['narrow390','keyboard','disclosure','controls-in-viewport'],async()=>{
  await page.setViewportSize({width:390,height:1000});await integration();await expand('Advanced source and import expectations');
  const field=main().getByLabel('Repository expectations (JSON array)');await field.fill('[{"repositoryPath":"/synthetic/app","sourceRevision":"exact-narrow"}]');
  await button('Apply manual repository expectations').focus();await page.keyboard.press('Enter');await expect(main().locator('.a-integration-repository')).toHaveCount(1);
  for(const label of ['Save candidate observation','Inspect and add repository']){const box=await button(label).boundingBox();assert.ok(box.x>=0&&box.x+box.width<=391,label)}
 });
 await check('U12-N02','coordination.panel',['narrow390','keyboard-watch','stop','target-bound-notice'],async()=>{
  await open();await expand('Follow up or watch work');await expect(main()).toContainText('Showing the first 100 targets');
  const watch=main().getByRole('checkbox').first();await watch.focus();await page.keyboard.press('Space');await expect(watch).toBeChecked();
  await button('Stop watching').focus();await page.keyboard.press('Enter');await expect(watch).not.toBeChecked();
  await expect(main()).toContainText('Choose targets to watch');const box=await button('Refresh targets').boundingBox();assert.ok(box.x>=0&&box.x+box.width<=391);
 });
 await check('U12-N03','coordination.review',['narrow390','keyboard-page','identity-readback'],async()=>{
  await open('review');await button('Next review page').focus();await page.keyboard.press('Enter');await expect(main()).toContainText('Review second page');
  await expand('App update and worker details');await expand('Serving frontend identity');await expect(main()).toContainText('synthetic-build-1');
  const box=await button('Refresh review').boundingBox();assert.ok(box.x>=0&&box.x+box.width<=391);
 });
 await check('U12-N04','coordination.panel',['narrow390','recap-error','diagnostics-readonly'],async()=>{
  await open('observations');await expect(main()).toContainText('Synthetic change 1');
  await option({fail:'coordination.recap'});await click('Show 8 more changes');await expect(main().getByRole('alert')).toContainText('Synthetic producer refused');
  await expand('Work phase diagnostics');await expect(main().getByLabel('Portable work phase report')).toHaveAttribute('readonly','');
 });
 assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.externalRequests,[]);
 report.status='PASS';
}catch(error){report.status='FAIL';report.error=error.stack;process.exitCode=1}
finally{report.finishedAt=new Date().toISOString();await writeFile(out+'/browser-report.json',JSON.stringify(report,null,2)+'\n');await browser?.close();await vite?.close();console.log(JSON.stringify({status:report.status,cases:report.cases.length,failed:report.cases.filter(c=>c.status==='FAIL').map(c=>({id:c.id,error:c.error})),pageErrors:report.pageErrors}))}