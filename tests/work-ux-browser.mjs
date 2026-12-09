// Bounded real-component browser journeys with synthetic state/receipts.
// No connection, credential, provider, schedule activation or worker execution.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
const output=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/work-ux';
const root=fileURLToPath(new URL('../',import.meta.url));
await mkdir(output,{recursive:true});
let vite,browser;
const report={schemaVersion:1,kind:'REAL COMPONENTS / SYNTHETIC RECEIPTS',
 source:process.env.AMPLIFIER_TEST_SOURCE||null,pairedServer:'none: component fixture; running inside owned8467 guest',
 scope:'Finite component journeys. Not actual-host or all-feature/appearance acceptance.',
 cases:[],pageErrors:[],consoleErrors:[],requestFailures:[],startedAt:new Date().toISOString()};
try{
 vite=await createServer({configFile:false,root,resolve:{preserveSymlinks:true},
  server:{host:'127.0.0.1',port:0,hmr:false},
  optimizeDeps:{entries:['tests/fixtures/work-ux.jsx'],include:['react','react-dom','react-dom/client','lucide-react']}});
 await vite.listen();
 browser=await chromium.launch({headless:true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),
  args:process.env.CHROMIUM_SINGLE_PROCESS==='1'?['--single-process','--no-zygote','--no-sandbox','--disable-dev-shm-usage']:['--disable-dev-shm-usage']});
 const page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce',colorScheme:'light'});
 page.setDefaultTimeout(6000);
 page.on('pageerror',error=>report.pageErrors.push(error.message));
 page.on('console',message=>{if(message.type()==='error')report.consoleErrors.push(message.text().slice(0,1000))});
 page.on('requestfailed',request=>report.requestFailures.push({path:new URL(request.url()).pathname,error:request.failure()?.errorText}));
 const audited=()=>page.getByRole('main',{name:'Audited component'});
 const summary=label=>audited().locator('summary').filter({hasText:label}).first();
 const click=async label=>audited().getByRole('button',{name:label,exact:true}).click();
 const calls=()=>page.evaluate(()=>window.workFixtureCalls);
 const cases=[
  ['task-empty','runtime.task.empty',['Task objective','Constraints (one per line)'],async()=>{
   await click('Load saved task');await expect(audited()).toContainText('No saved task is recorded');
   await audited().getByLabel('Task objective',{exact:true}).fill('Review fixture');
   await audited().getByLabel('Constraints (one per line)').fill('Keep original');
   await click('Save task');await expect(audited()).toContainText('Task active');
  }],
  ['task-loading','runtime.task.loading',[],async()=>{
   await click('Load saved task');await expect(audited().getByRole('status').filter({hasText:'Loading saved task'})).toBeVisible();
   await expect(audited().getByRole('button',{name:'Load saved task'})).toBeDisabled();
  }],
  ['task-read-error','runtime.task.read-error',[],async()=>{
   await click('Load saved task');await expect(audited().getByRole('alert')).toContainText('Fixture read failed');
  }],
  ['task-active','runtime.task.lifecycle',['Correction to retain','What is blocking this task?'],async()=>{
   await click('Pause task');await expect(audited()).toContainText('Task paused');await click('Resume task');
   await audited().getByLabel('Correction to retain').fill('Use reviewed inputs');await click('Save correction');
   await summary('Record a blocker or completion').click();
   await audited().getByLabel('What is blocking this task?').fill('Missing fixture');await click('Mark blocked');
   await expect(audited()).toContainText('Task blocked');
   await audited().getByLabel('Evidence that the objective is complete').fill('Synthetic evidence');
   await click('Complete task with evidence');await expect(audited()).toContainText('Task completed');
  }],
  ['assignment-loading','coordination.assignment.loading',[],async()=>{
   await summary('Shared tasks and assignment').click();await expect(audited()).toContainText('Loading assignment');
  }],
  ['assignment-empty','coordination.assignment.empty',[],async()=>{
   await summary('Shared tasks and assignment').click();await expect(audited()).toContainText('no assignment');
  }],
  ['assignment-stopped','coordination.assignment.unknown-usage',[],async()=>{
   await summary('Shared tasks and assignment').click();
   await expect(audited()).toContainText('Unknown recorded calls');await expect(audited()).toContainText('Unknown calls in progress');
   await expect(audited()).toContainText('nothing is sent automatically');
  }],
  ['assignment-unknown','coordination.assignment.pending-command',[],async()=>{
   await summary('Shared tasks and assignment').click();await click('Stop assignment');
   await expect(audited()).toContainText('no confirmed response');
   await expect(audited().getByRole('button',{name:'Discard draft and use latest'})).toHaveCount(0);
   const before=(await calls()).filter(c=>c.action==='assignment.stop');
   await click('Refresh assignment');
   assert.equal((await calls()).filter(c=>c.action==='assignment.stop').length,before.length);
  }],
  ['assignment-refusal','coordination.assignment.definite-refusal',['Open helper chats'],async()=>{
   await summary('Shared tasks and assignment').click();await summary('Assignment limits').click();
   await audited().getByLabel('Open helper chats',{exact:true}).fill('4');await click('Save assignment limits');
   await expect(audited()).toContainText('Assignment changed');
   await expect(audited().getByRole('button',{name:'Check the same change',exact:true})).toHaveCount(0);
   await expect(audited().getByLabel('Open helper chats',{exact:true})).toHaveValue('4');
   await click('Discard draft and use latest');await expect(audited().getByLabel('Open helper chats',{exact:true})).toHaveValue('');
   assert.equal((await calls()).filter(c=>c.action==='assignment.set').length,1);
  }],
  ['tasks-loading','coordination.tasks.loading',[],async()=>{
   await summary('Shared task list').click();await expect(audited()).toContainText('Loading tasks');
  }],
  ['tasks-independent','coordination.tasks.independent',[],async()=>{
   await summary('Shared task list').click();await expect(audited()).toContainText('no shared task list');
  }],
  ['tasks-empty','coordination.tasks.empty',[],async()=>{
   await summary('Shared task list').click();await expect(audited()).toContainText('No active tasks');
   await click('Task history');await expect(audited()).toContainText('No completed or cancelled tasks');
  }],
  ['tasks-stale-detail','coordination.tasks.stale-detail',[],async()=>{
   await summary('Shared task list').click();await click('View task details');
   await expect(audited().getByRole('alert')).toContainText('changed while loading');
   await expect(audited()).not.toContainText('Loading task details');
   await click('Close task details');await expect(audited().getByRole('region',{name:'Task details'})).toHaveCount(0);
  }],
  ['tasks-stale-edit','coordination.tasks.stale-edit-retains-draft',['Task title'],async()=>{
   await summary('Shared task list').click();await summary('Add shared task').click();
   const title=audited().getByLabel('Task title',{exact:true});await title.fill('Keep my private task draft');
   await summary('Manage task').click();await click('Edit task');
   await expect(audited().getByRole('alert')).toContainText('changed while loading');
   await expect(title).toBeEnabled();await expect(title).toHaveValue('Keep my private task draft');
   await title.fill('Still editable');
   assert.equal((await calls()).filter(c=>c.action==='assignment.tasks.update'||c.action==='assignment.tasks.create').length,0);
  }],
  ['tasks-blocked','coordination.tasks.blocked',[],async()=>{
   await summary('Shared task list').click();await expect(audited()).toContainText('Waiting for 1 prerequisite');
   await expect(audited().getByRole('button',{name:'Claim for this chat'})).toHaveCount(0);
   await summary('Add shared task').click();await audited().getByLabel('Task title',{exact:true}).fill('New fixture task');
   await audited().getByLabel('Details',{exact:true}).fill('Synthetic only');await click('Discard task draft');
   await expect(audited().getByLabel('Task title',{exact:true})).toHaveValue('');
  }],
  ['schedule-edit','runtime.schedules.option-review-cancel',['Repeat','Where to run','Purpose','If the app misses a run','Notify me'],async()=>{
   await click('Create schedule');await audited().getByLabel('Saved instructions').fill('Review fixture');
   for(const option of ['once','daily','weekly','interval'])await audited().getByLabel('Repeat',{exact:true}).selectOption(option);
   await audited().getByLabel('Repeat every (minutes)').fill('17');
   await audited().getByLabel('Repeat',{exact:true}).selectOption('weekly');
   for(const day of ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'])await audited().getByLabel(day,{exact:true}).check();
   await audited().getByLabel('Where to run',{exact:true}).selectOption('new_task');
   await audited().getByLabel('New task title').fill('Fixture result');
   await audited().getByLabel('Maximum turns in each new task').fill('2');
   await summary('Advanced policies').click();
   for(const option of ['monitor','task'])await audited().getByLabel('Purpose',{exact:true}).selectOption(option);
   for(const option of ['latest','skip'])await audited().getByLabel('If the app misses a run').selectOption(option);
   for(const option of ['changes','always','failures_only'])await audited().getByLabel('Notify me').selectOption(option);
   await click('Preview schedule');await expect(audited()).toContainText('Confirm scheduled work');
   await expect(audited()).toContainText('fixture-only');await click('Cancel');
   await expect(audited()).toContainText('Unsaved details kept');
   assert.equal((await calls()).filter(c=>['schedule.create','schedule.update'].includes(c.action)).length,0);
  }],
  ['schedule-unknown','runtime.schedules.unknown-prior-run',[],async()=>{
   await expect(audited()).toContainText('prior run has an unknown outcome');
   await expect(audited().getByRole('button',{name:'Review schedule',exact:true})).toBeDisabled();
   await summary('Recent runs').click();await expect(audited()).toContainText('Nothing will be replayed');
   await expect(audited().getByRole('button',{name:'Mark run completed',exact:true})).toBeDisabled();
  }],
  ['schedule-list-failed','runtime.schedules.failed-list-retry',[],async()=>{
   await click('Refresh schedules');await expect(audited()).toContainText('Saved schedules are unavailable');
   await expect(audited()).not.toContainText('No saved schedules');
   await click('Retry loading schedules');await expect(audited()).toContainText('No saved schedules in this chat');
   await expect(audited()).not.toContainText('Saved schedules are unavailable');
   assert.deepEqual((await calls()).map(c=>c.action),['schedule.list','schedule.list']);
  }],
  ['schedule-create-unknown','runtime.schedules.unknown-create-no-replay',[],async()=>{
   await click('Create schedule');await audited().getByLabel('Saved instructions').fill('Inert record; no real task runs');
   await click('Preview schedule');await click('Save and activate schedule');
   await expect(audited()).toContainText('schedule save is not confirmed');
   await expect(audited().getByRole('button',{name:'Preview schedule',exact:true})).toBeDisabled();
   await page.getByRole('button',{name:'Fixture: reopen schedule panel',exact:true}).click();
   await expect(audited()).toContainText('schedule save is not confirmed');
   await click('Check saved schedule');await expect(audited()).toContainText('Schedule save confirmed');
   assert.equal((await calls()).filter(c=>c.action==='schedule.create').length,1,'Read recovery never repeats a create');
  }],
  ['activity-empty','feedback.activity.empty',[],async()=>{await expect(audited()).toContainText('All caught up')}],
  ['activity-current','feedback.activity.current-issue',[],async()=>{
   await expect(audited().getByRole('region',{name:'Needs action'})).toContainText('The current update could not finish.');
   await expect(audited().getByRole('button',{name:/Close unresolved notice|Mark as reviewed/})).toHaveCount(0);
   await audited().locator('.a-attention-open').filter({hasText:'An update needs attention'}).click();
   assert.deepEqual((await calls()).map(c=>[c.action,c.args]),[['view.update',{patch:{panel:'settings',settingsSection:'maintenance',settingsExpanded:['updates']}}]]);
  }],
  ['approval-native','chat.approvals.native-note-deny',['Note to Amplifier (optional)'],async()=>{
   await audited().getByLabel('Note to Amplifier (optional)').fill('Use the fixture only');await click('Deny');
   assert.equal((await calls()).filter(c=>c.action==='approval.respond')[0].args.decision,'deny');
  }],
  ['approval-external-unknown','chat.approvals.external-unknown',[],async()=>{
   await click('Allow once');await expect(audited().getByRole('alert')).toContainText('could not be confirmed');
   await expect(audited().getByRole('button',{name:'Allow once'})).toBeDisabled();
   assert.equal((await calls()).filter(c=>c.action==='approval.respond').length,1);
  }],
  ['approval-capability-expired','chat.approvals.expired-scope',[],async()=>{
   await expect(audited()).toContainText('request expired');
   await expect(audited().getByRole('button',{name:'Allow',exact:true})).toHaveCount(0);
   await click('Review current scope');await expect(audited()).toContainText('Current configuration scope');
   await click('Close scope review');
   assert.equal((await calls()).filter(c=>c.action==='approval.respond').length,0);
  }],
  ['plan-failed','chat.plan.failed-disclosure',[],async()=>{
   // The Plan is the agent's last reported checklist: a failed chat does not
   // relabel its items with a runtime status.
   await expect(audited()).toContainText('Reported in progress · Check evidence');
   await expect(audited()).not.toContainText('Failed');
   await summary('Plan').click();await expect(audited()).toContainText('Last checklist reported by the agent');
   await summary('Plan').click();
  }],
  ['work-empty','workspace.work.empty-filters',['Show work','Find work'],async()=>{
   await expect(audited()).toContainText('No matching recorded work');
   for(const option of ['accepted','all','attention','proposed','closed'])await audited().getByLabel('Show work').selectOption(option);
   await audited().getByLabel('Find work').fill('Synthetic');await expect(audited()).toContainText('No matching recorded work');
  }],
  ['work-read-error','workspace.work.read-error',[],async()=>{await expect(audited().getByRole('alert')).toContainText('Fixture read failed')}],
 ];
 for(const detail of (process.env.AMPLIFIER_WORK_DETAILS||'minimal,standard,detailed').split(',')){
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:1000});
  for(const [fixture,id,fields,run] of cases.filter(row=>!process.env.AMPLIFIER_WORK_CASE||row[0]===process.env.AMPLIFIER_WORK_CASE)){
   const entry={id:id+'::'+width+'::'+detail,fixture,width,detail,kind:'synthetic-component-browser',status:'RUNNING',fields};
   report.cases.push(entry);
   try{
    if(page.url()!=='about:blank')await page.evaluate(()=>sessionStorage.clear());
    await page.goto(vite.resolvedUrls.local[0]+'tests/fixtures/work-ux.html?case='+fixture+'&detail='+detail);
    await expect(audited()).toBeVisible({timeout:20000});await run();
    // Keyboard operates one actual visible product control, not a DOM callback.
    const focusable=audited().locator('button:visible:not(:disabled),summary:visible,input:visible:not(:disabled),select:visible:not(:disabled),textarea:visible:not(:disabled)').first();
    if(await focusable.count()){await focusable.focus();await expect(focusable).toBeFocused();await page.keyboard.press('Tab');entry.keyboardFocusLeftBody=await page.evaluate(()=>document.activeElement!==document.body);}
    entry.disclosures=await audited().locator('details').evaluateAll(nodes=>nodes.map(n=>({label:n.querySelector('summary')?.textContent,open:n.open})));
    entry.horizontalOverflow=await audited().evaluate(node=>node.scrollWidth>node.clientWidth+1);
    entry.callNames=(await calls()).map(c=>c.action);
    entry.status='PASS';
   }catch(error){entry.status='FAIL';entry.error=error.message;entry.failureText=await page.locator('body').innerText().catch(()=>'Unavailable')}
   entry.screenshot=`${fixture}-${width}-${detail}.png`;
   await page.screenshot({path:output+'/'+entry.screenshot,mask:[page.locator('input,textarea,[data-private]')],animations:'disabled'});
   await writeFile(output+'/report.json',JSON.stringify(report,null,2)+'\n');
  }
 }
 }
 report.finishedAt=new Date().toISOString();
 report.summary={total:report.cases.length,passed:report.cases.filter(c=>c.status==='PASS').length,failed:report.cases.filter(c=>c.status==='FAIL').length,
  pageErrors:report.pageErrors.length};
 await writeFile(output+'/report.json',JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({...report.summary,firstPageError:report.pageErrors[0]||null,consoleErrors:report.consoleErrors.slice(0,3),requestFailures:report.requestFailures.slice(0,3),firstFailure:report.cases.find(c=>c.status==='FAIL')?.error||null,failureText:report.cases.find(c=>c.status==='FAIL')?.failureText?.slice(0,2000)}));
 assert.equal(report.summary.failed,0);assert.deepEqual(report.pageErrors,[]);
}finally{await browser?.close();await vite?.close()}