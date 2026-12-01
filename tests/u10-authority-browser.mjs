// Finite U10 pack. Production components, inert dispatch/HTTP producers only.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
const out=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/u10-authority';
await mkdir(out,{recursive:true});
const report={schemaVersion:1,packet:'U10-authority-and-live-state-producers',
 tier:'REAL COMPONENTS / INERT CONTROLLED PRODUCERS',source:process.env.AMPLIFIER_TEST_SOURCE||null,
 limits:['No host attachment or real permission/waiter/worker/model operation','No actual8467 integration or native/AT/visual quality acceptance'],
 cases:[],pageErrors:[],consoleErrors:[],startedAt:new Date().toISOString()};
let vite,browser;
try{
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),
  resolve:{preserveSymlinks:true},server:{host:'127.0.0.1',port:0,hmr:false},
  optimizeDeps:{entries:['tests/fixtures/u10-authority.jsx']}});
 await vite.listen();
 browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',
  args:['--single-process','--no-zygote','--no-sandbox','--disable-dev-shm-usage']});
 const page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce',colorScheme:'light'});
 page.setDefaultTimeout(6500);
 page.on('pageerror',e=>report.pageErrors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')report.consoleErrors.push(m.text().slice(0,400))});
 const root=()=>page.getByRole('main',{name:'U10 component'}),click=name=>root().getByRole('button',{name,exact:true}).click();
 const summary=name=>root().locator('summary').filter({hasText:name}).first();
 const evidence=()=>page.evaluate(()=>window.u10Evidence);
 const effects=async action=>(await evidence()).effects.filter(e=>!action||e.action===action);
 const cases=[];
 const add=(fixture,id,features,run)=>cases.push({fixture,id,features,run});
 for(const variant of ['blocked','yielded','yielding','taking-over','yield-failed','readonly','unavailable','failed']){
  add('ownership-'+variant,'U10.ownership.'+variant,['Owner state','Message field inertness','Supported takeover availability'],async()=>{
   await expect(root().locator('fieldset')).toHaveAttribute('disabled','');
   await expect(root().locator('fieldset')).toHaveAttribute('inert','');
   if(['yielding','taking-over','yield-failed','readonly'].includes(variant))await expect(root().getByRole('button',{name:'Continue here',exact:true})).toHaveCount(0);
   if(variant==='unavailable')await expect(root().getByRole('button',{name:'Continue here'})).toBeDisabled();
   assert.equal((await effects('session.takeover')).length,0);
  });
 }
 add('ownership-pending','U10.ownership.pending',['Continue here','Taking over status','No double submit'],async()=>{
  await click('Continue here');await expect(root()).toContainText('Waiting for ownership');
  await expect(root().getByRole('button',{name:'Taking over…'})).toBeDisabled();
  assert.equal((await effects('session.takeover')).length,1);
 });
 for(const state of ['refused','unknown'])add('ownership-'+state,'U10.ownership.'+state,['Failure notice','Draft retention','No automatic action'],async()=>{
  await click('Continue here');await expect(root().getByRole('alert')).toContainText(state==='refused'?'refused':'unconfirmed');
  assert.equal((await effects('session.takeover')).length,1);
 });
 add('question-required','U10.questions.required-choice',['Two choices','Required context','No optional Skip','Answer history'],async()=>{
  await expect(root()).toContainText('Your answer is needed');
  await expect(root().getByRole('button',{name:'Skip question'})).toHaveCount(0);
  await summary('Question context').click();await expect(root()).toContainText('Other work can continue');
  await root().getByRole('button',{name:'Keep the plan',exact:true}).click();
  await summary('Answers and closed questions').click();await root().locator('summary[aria-label^="Answered question:"]').click();
  await expect(root()).toContainText('Answer saved and delivered');
  assert.equal((await effects('question.answer'))[0].args.optionId,'keep');
 });
 add('question-optional','U10.questions.optional-skip',['Skip question','Closed history','No answer delivery'],async()=>{
  await expect(root()).toContainText('Optional question');await click('Skip question');
  await summary('Answers and closed questions').click();await summary('Closed question').click();
  await expect(root()).toContainText('cancelled without an answer');
  assert.equal((await effects('question.answer')).length,0);assert.equal((await effects('question.cancel')).length,1);
 });
 for(const fixture of ['question-free-only','question-required']){
  add(fixture,'U10.questions.free-text.'+fixture,['Blank disabled','Alternative disclosure','Private answer','Readback'],async()=>{
   if(fixture!=='question-free-only')await summary('Write a different answer').click();
   await expect(root().getByRole('button',{name:'Submit answer'})).toBeDisabled();
   await root().getByRole('textbox',{name:/Your answer:/}).fill('Synthetic answer only');
   await click('Submit answer');assert.equal((await effects('question.answer'))[0].args.text,'Synthetic answer only');
   await summary('Answers and closed questions').click();await expect(root()).toContainText('Synthetic answer only');
  });
 }
 add('question-uncertain','U10.questions.uncertain-answer',['Exact original input identity','Draft preserved','No automatic answer replay'],async()=>{
  await summary('Write a different answer').click();
  await root().getByRole('textbox',{name:/Your answer:/}).fill('Retain this private answer');
  await click('Submit answer');await expect(root().getByRole('alert')).toContainText('lost');
  await expect(root().getByRole('textbox',{name:/Your answer:/})).toHaveValue('Retain this private answer');
  assert.equal((await effects('question.answer')).length,1);
 });
 add('question-delivery','U10.questions.saved-unknown-delivery',['Passive Check delivery','Clear reminder','History keeps unknown'],async()=>{
  await click('Check delivery');await expect(root()).toContainText('Delivery is still unconfirmed');
  assert.equal((await effects('question.answer')).length,0);
  await click('Clear reminder');await summary('Answers and closed questions').click();await root().locator('summary[aria-label^="Answered question:"]').click();
  await expect(root()).toContainText('Reminder cleared');await expect(root()).toContainText('Delivery is unconfirmed');
  assert.equal((await effects('question.dismiss')).length,1);
 });
 for(const decision of ['Allow','Deny'])add('native-accepted','U10.approval.native.'+decision,['Native note',decision,'Accepted≠work complete','Host removes resolved card'],async()=>{
  await root().getByRole('textbox',{name:'Note to Amplifier (optional)'}).fill('Only the inert fixture');
  await click(decision);await expect(root()).toContainText('Decision sent');
  await expect(root().getByRole('button',{name:decision,exact:true})).toBeDisabled();
  assert.equal((await effects('approval.respond')).length,1);
  await page.getByRole('button',{name:'Fixture: host publishes resolved card'}).click();
  await expect(root()).toContainText('Host fixture removed');assert.equal((await effects('approval.respond')).length,1);
 });
 add('native-unknown','U10.approval.native-unknown',['Missing receipt feedback','Decision remains fenced','Exact note retained'],async()=>{
  await root().getByRole('textbox',{name:'Note to Amplifier (optional)'}).fill('Uncertain fixture note');
  await click('Deny');await expect(root().getByRole('alert')).toContainText('Decision not confirmed');
  await expect(root().getByRole('button',{name:'Allow',exact:true})).toBeDisabled();
  await expect(root().getByRole('textbox',{name:'Note to Amplifier (optional)'})).toHaveValue('Uncertain fixture note');
  assert.equal((await effects('approval.respond')).length,1);
 });
 for(const [label,optionId] of [['Always allow matching requests','always'],['Always deny matching requests','never']]){
  add('external-approval-current','U10.approval.external.'+optionId,['Offered Always choice','Remembered scope','Exact option ID'],async()=>{
   await expect(root()).toContainText('across chats');await click(label);
   assert.equal((await effects('approval.respond'))[0].args.optionId,optionId);
   await expect(root().getByRole('button',{name:label,exact:true})).toBeDisabled();
  });
 }
 add('external-approval-invalid','U10.approval.external-invalid',['Invalid option schema','No offered authority'],async()=>{
  await expect(root()).toContainText('approval choices are unavailable');
  assert.equal((await effects('approval.respond')).length,0);
 });
 for(const decision of ['Allow','Deny'])add('capability-current','U10.approval.capability.'+decision,['Current scope','Exact preflight hash',decision],async()=>{
  await expect(root().getByRole('button',{name:decision,exact:true})).toBeVisible();
  await click(decision);assert.equal((await effects('approval.respond')).length,1);
  assert.equal((await effects('approval.respond'))[0].args.expectedRequestHash,'original-hash');
  await expect(root()).toContainText('Permissions history (1)');
  await expect(page.getByRole('status',{name:'Inert producer readback'})).toContainText(decision==='Deny'?'deny':'approve');
 });
 add('capability-changed','U10.approval.changed-preflight',['Changed request hash','Note kept','No mutation'],async()=>{
  await root().getByRole('textbox',{name:'Note to Amplifier (optional)'}).fill('Review original scope only');
  await click('Allow');await expect(root().getByRole('alert')).toContainText('request changed');
  assert.equal((await effects('approval.respond')).length,0);
 });
 add('capability-stop','U10.approval.stop-race',['Stop during preflight','Read token fenced','No decision'],async()=>{
  await expect(root().getByRole('button',{name:'Allow',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Fixture: Stop during next permission review'}).click();
  await click('Allow');await expect(root().getByRole('alert')).toContainText('Stop was requested');
  const attempted=await effects('approval.respond');assert.equal(attempted.length,1);
  await expect(page.getByRole('status',{name:'Inert producer readback'})).toHaveCount(0);
 });
 add('capability-other-client','U10.approval.other-client-revoke',['Other producer publishes revoked state','No stale Allow'],async()=>{
  await expect(root().getByRole('button',{name:'Allow',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Fixture: another client revokes permission'}).click();
  await expect(root().getByRole('button',{name:'Allow',exact:true})).toHaveCount(0);
  assert.equal((await effects('approval.respond')).length,0);
 });
 add('capability-expiry','U10.approval.expiry',['Expiry timer read','No stale Allow','Old request remains reviewable'],async()=>{
  await expect(root()).toContainText('This request is expired',{timeout:5000});
  await expect(root().getByRole('button',{name:'Allow',exact:true})).toHaveCount(0);
  await click('Review current scope');await expect(root()).toContainText('Current configuration scope');
  assert.equal((await effects('approval.respond')).length,0);
 });
 add('permission-history','U10.approval.history',['Allowed/denied/dismissed','History-only note','No mutations'],async()=>{
  await expect(root()).toContainText('Permission allowed');await expect(root()).toContainText('Permission denied');
  await expect(root()).toContainText('History-only note');assert.equal((await effects()).length,0);
 });
 add('waiting-multiple','U10.dependencies.multiple-unavailable',['Bounded references','Unavailable target','One explicit navigation'],async()=>{
  await root().locator('.a-dependency-content summary').click();await expect(root()).toContainText('More references are not shown');
  await expect(root().getByRole('button',{name:'Unavailable helper'})).toHaveCount(0);
  await click('Available helper');assert.equal((await effects('session.select')).length,1);
 });
 for(const kind of ['delegate-waiting','delegate-failed','delegate-partial']){
  add(kind,'U10.delegate.'+kind,['Request preview','Expand/collapse full request','Reply unavailable/failure distinct','Delegation context'],async()=>{
   await click('Show full request');await expect(root()).toContainText('Recorded preview');await click('Show less');
   await root().getByRole('button',{name:'Fixture helper delegation details'}).click();
   if(kind==='delegate-failed')await expect(root()).toContainText('Worker failed');
   if(kind==='delegate-waiting')await expect(root()).toContainText('Waiting for reply');
   if(kind==='delegate-partial')await expect(root()).toContainText('Partial recording');
   assert.equal((await effects('worker.stop')).length,0);
  });
 }
 add('tool-lazy','U10.tool.lazy-older',['Lazy read','Search older saved details','Readback'],async()=>{
  assert.equal((await evidence()).reads.length,0);await click('Inspect retained tool');
  await expect(root()).toContainText('Latest retained result');await click('Search older saved details');
  await expect(root()).toContainText('Earlier retained result');assert.equal((await evidence()).reads.length,2);
 });
 add('tool-field-paged','U10.tool.paged-output',['Explicit full field','Unicode-safe page cursors','No runtime action'],async()=>{
  assert.equal((await evidence()).reads.length,0);await click('Expand saved output');
  await click('Show all 28 lines');await expect(root()).toContainText('Saved line 28');
  assert.ok((await evidence()).reads.length>1);assert.equal((await effects()).length,0);
 });
 for(const variant of ['model-expired','model-current','model-read-error'])add(variant,'U10.model.'+variant,['Intentional expiry vs lazy payload','Truncation label','Retry/read only'],async()=>{
  if(variant==='model-expired'){await expect(root()).toContainText('intentionally expired');await expect(root().getByRole('button',{name:/View request/})).toHaveCount(0)}
  else{
   await root().getByRole('button',{name:/View request/}).click();
   if(variant==='model-read-error'){await expect(root().getByRole('alert')).toContainText('read failed');await click('Retry request')}
   await expect(root()).toContainText('Recognizable credentials redacted');
   await expect(root().getByRole('button',{name:'Download recorded request (JSON)',exact:true})).toBeVisible();
   assert.ok((await evidence()).reads.length>1);
  }
 });
 for(const placement of ['composer','inline','overview'])add('plan-'+placement,'U10.plan.'+placement,['Placement','Reported progress','Explicit fold'],async()=>{
  await expect(root()).toContainText('1 of 3 done');const node=summary('Plan');
  await node.click();await node.click();
  await expect(root()).toContainText('Reviewing fixture');assert.equal((await effects()).filter(e=>e.action!=='view.update').length,0);
 });
 for(const status of ['held','queued_for_update','sending'])add('delivery-'+status,'U10.delivery.'+status,['Distinct retained/queued/sending state','No retry by render'],async()=>{
  await expect(root()).toContainText(status==='held'?'retained without sending':status==='queued_for_update'?'waiting for the app update':'Sending');
  assert.equal((await effects()).length,0);
 });
 add('delivery-confirm','U10.delivery.unknown-confirm-cancel',['Exact passive receipt','Explicit resend consequence','Cancel no resend'],async()=>{
  await click('Check delivery');await click('Send again');await expect(root()).toContainText('could repeat that work');
  await click('Cancel');assert.equal((await effects('conversation.retry')).length,0);
  assert.equal((await effects('conversation.delivery')).length,1);
 });
 add('delivery-accepted','U10.delivery.positive-check',['Positive exact input check','Warning resolved without resend'],async()=>{
  await click('Check delivery');await expect(root()).not.toContainText('Delivery not confirmed');
  assert.equal((await effects('conversation.retry')).length,0);
 });
 add('external-picker','U10.external.multi-recipient',['Amplifier/agents','No duplicates','Additional/remove agent'],async()=>{
  await root().getByLabel('Agent for new chat').selectOption('agent-one');await click('Add agent');
  await root().getByLabel('Additional agent 1').selectOption('agent-two');await expect(root()).toContainText('Everyone can reply');
  await expect(root().getByLabel('Additional agent 1').locator('option[value="agent-one"]')).toHaveAttribute('disabled','');
  await root().getByLabel('Additional agent 1').selectOption('');assert.equal((await effects('conversation.send')).length,0);
 });
 add('external-unavailable','U10.external.unavailable-agent',['Unavailable saved choice','Recover by native choice'],async()=>{
  await expect(root().getByLabel('Agent for new chat')).toContainText('unavailable');
  await root().getByLabel('Agent for new chat').selectOption('');assert.equal((await effects('conversation.send')).length,0);
 });
 add('peer-preview','U10.peer-preview.pages-close',['Read-only saved page','Load earlier','Unavailable range/readback','Close no engage'],async()=>{
  await expect(root()).toContainText('Latest saved reply');await click('Load earlier messages');
  await expect(root()).toContainText('Earlier saved reply');await expect(root()).toContainText('Latest saved reply');
  await root().getByRole('button',{name:'Close source preview'}).click();await expect(root()).toContainText('Preview closed');
  assert.equal((await effects('session.select')).length,0);
 });
 for(const detail of (process.env.U10_DETAILS||'minimal,standard,detailed').split(',')){
  for(const width of (process.env.U10_WIDTHS||'1440,390').split(',').map(Number)){
   await page.setViewportSize({width,height:1000});
   for(const spec of cases.filter(c=>!process.env.U10_CASE||c.fixture===process.env.U10_CASE)){
    const entry={id:spec.id+'::'+width+'::'+detail,fixture:spec.fixture,width,detail,features:spec.features,status:'RUNNING'};
    report.cases.push(entry);
    try{
     if(page.url()!=='about:blank')await page.evaluate(()=>sessionStorage.clear());
     await page.goto(vite.resolvedUrls.local[0]+'tests/fixtures/u10-authority.html?case='+spec.fixture+'&detail='+detail);
     await expect(root()).toBeVisible({timeout:20000});await spec.run();
     entry.readback=await evidence();
     entry.overflow=await root().evaluate(node=>node.scrollWidth>node.clientWidth+1);
     const control=root().locator('button:visible:not(:disabled),summary:visible,input:visible:not(:disabled),textarea:visible:not(:disabled),select:visible:not(:disabled)').first();
     if(await control.count()){await control.focus();await expect(control).toBeFocused();await page.keyboard.press('Tab');entry.keyboardFocus=await page.evaluate(()=>document.activeElement!==document.body);}
     entry.status='PASS';
    }catch(error){entry.status='FAIL';entry.error=error.message;entry.failureText=(await page.locator('body').innerText()).slice(0,6000)}
    entry.screenshot=spec.id.replace(/[^a-z0-9.-]/gi,'-')+'-'+width+'-'+detail+'.png';
    await page.screenshot({path:out+'/'+entry.screenshot,mask:[page.locator('input,textarea,[data-private]')],animations:'disabled'});
    await writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n');
   }
  }
 }
 report.summary={cases:report.cases.length,pass:report.cases.filter(c=>c.status==='PASS').length,fail:report.cases.filter(c=>c.status==='FAIL').length,
  pageErrors:report.pageErrors.length,overflow:report.cases.filter(c=>c.overflow).length};
 report.finishedAt=new Date().toISOString();await writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({...report.summary,firstFailure:report.cases.find(c=>c.status==='FAIL')?.error,firstPageError:report.pageErrors[0]}));
 assert.equal(report.summary.fail,0);assert.equal(report.summary.pageErrors,0);
}finally{await browser?.close();await vite?.close()}