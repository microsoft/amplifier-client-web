import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

// Actual Chromium DOM on a private ephemeral loopback, synthetic producer.
// There is no Unified API, installer, provider, real-data cleanup or backup.
test('U05-DOM finite storage/history inert loopback packet',async()=>{
 const root=fileURLToPath(new URL('../',import.meta.url)),checkpoints=[],calls=[],errors=[];
 const evidence=process.env.AMPLIFIER_TEST_ARTIFACTS;
 let vite,browser,page,failure=null;
 const policy={revision:4,enabled:false,keepDays:14,maxUnusedBytes:0,workspaceArchiveKeepDays:null,operationOutputKeepDays:null};
 const node=(label,rows,extra={})=>({label,rows,bytes:16384,scanId:'u05-scan',scanning:false,measuredAt:100,...extra});
 const tree={
  overview:node('Storage',[{id:'workspaces',label:'Workspace folders',bytes:8192},{id:'backups',label:'Private backups',bytes:4096},{id:'runtime',label:'Runtime',bytes:4096}]),
  workspaces:node('Workspaces',Array.from({length:17},(_,index)=>({id:`w${index}`,label:`Project ${String(index).padStart(2,'0')}`,bytes:(17-index)*100,directory:true,workspaceId:`workspace-${index}`}))),
  'workspaces:w0':node('Project 00',[{id:'nested',label:'Nested folder',path:'nested',bytes:500,directory:true}],{workspaceId:'workspace-0',path:'/fixture/project-00'}),
  'workspaces:w0:nested':node('Nested folder',[{id:'file',label:'Retained file',bytes:500}],{path:'/fixture/project-00/nested'}),
  backups:node('Backups',[{id:'newest',label:'Newest private backup',backupId:'newest',protected:true,bytes:4096},{id:'old',label:'Older private backup',backupId:'older',bytes:2048}]),
  runtime:node('Runtime',[{id:'live',label:'Current runtime',protected:true,bytes:4096,measurementNote:'Active runtime retained'}],{incomplete:true}),
 };
 const workspaceReview={token:'workspace-token',path:'/fixture/project-00',managed:true,description:'Synthetic workspace review',inventory:{fileBytes:8192,fileCount:9},chatCount:3};
 const backupReview={token:'older-token',path:'/fixture/older-private-backup',description:'Synthetic older backup review',inventory:{fileBytes:2048,fileCount:2}};
 const preview={policy,unusedFileBytes:4096,selectedFileBytes:2048,protectedFileBytes:1024,protectedMeasurementComplete:false,complete:false,measurementNote:'Finite synthetic batch',rows:[{kind:'component',id:'old',label:'Eligible unused component',fileBytes:2048,reason:'not in use'}],protectedCount:1,protected:[{kind:'runtime',id:'live',label:'Active runtime',reason:'worker still uses it'}]};
 async function mount(mode,config={}){
  if(page)calls.push(...await page.evaluate(()=>window.u05Calls));
  const serial=await page.evaluate(({mode,config})=>window.u05Mount(mode,config),{mode,config});
  await page.waitForFunction(serial=>window.u05Mounted===serial,serial);
 }
 async function mark(id,expected){
  checkpoints.push({id,expected,observed:'PASS',tier:'actual Chromium DOM / synthetic action producer'});
 }
 try{
  vite=await createServer({configFile:false,root,cacheDir:root+'output/.vite-u05',server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{include:['react','react-dom','react-dom/client','react/jsx-dev-runtime']},plugins:[{name:'u05-finite-entry',configureServer(server){
   server.middlewares.use('/u05-fixture',(_req,res)=>{res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width"></head><body><main id="root"></main><script type="module" src="/@vite/client"></script><script type="module" src="/tests/u05-storage-fixture.jsx"></script></body></html>')});
  }}]});
  await vite.listen();
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,headless:true,args:['--disable-dev-shm-usage']});
  page=await browser.newPage({viewport:{width:1100,height:900}});
  page.on('pageerror',error=>errors.push(error.message));
  // Subscribed before the page loads. Playwright switches chooser interception on when the first
  // listener is added and does not wait for that; a key press sent right after the first
  // subscription can reach the page first, and the chooser then opens unseen.
  page.on('filechooser',()=>{});
  await page.route('**/api/**',route=>route.abort('blockedbyclient'));
  await page.goto(vite.resolvedUrls.local[0]+'u05-fixture');await page.waitForFunction(()=>!!window.u05Mount);

  await mount('storage',{tree,workspaceReview,backupReview});
  await page.getByRole('button',{name:'Workspace folders'}).click();
  await expect(page.locator('.a-storage-items > li')).toHaveCount(5);
  await page.getByRole('button',{name:'Show more (12 remaining)'}).click();
  await expect(page.locator('.a-storage-items > li')).toHaveCount(15);
  await page.getByRole('button',{name:'Show more (2 remaining)'}).click();
  await expect(page.locator('.a-storage-items > li')).toHaveCount(17);
  await mark('U05-B01','category + bounded 5/15/17 item disclosure');
  await page.getByRole('searchbox',{name:'Filter storage'}).fill('Project 16');
  await expect(page.locator('.a-storage-items > li')).toHaveCount(1);
  await page.getByRole('searchbox',{name:'Filter storage'}).fill('');
  await page.getByRole('combobox',{name:'Sort storage'}).selectOption('name');
  await expect(page.locator('.a-storage-items > li').first()).toContainText('Project 00');
  await page.getByRole('button',{name:'Show items I can review for cleanup'}).click();
  await expect(page.getByRole('button',{name:'Show all items'})).toHaveAttribute('aria-pressed','true');
  await mark('U05-B02','filter/name sort/cleanup toggle preserve navigation');
  await page.getByRole('button',{name:'Project 00',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Project 00'})).toBeVisible();
  await expect(page.getByRole('navigation',{name:'Storage navigation'})).toContainText('StorageWorkspacesProject 00');
  await page.getByRole('button',{name:'Nested folder',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Nested folder'})).toBeVisible();
  await expect(page.getByText('Retained file',{exact:true})).toBeVisible();
  assert.deepEqual(await page.evaluate(()=>window.u05Calls.filter(c=>c.action==='storage.inspect').at(-1).args),{category:'workspaces',rootId:'w0',path:'nested',progressive:true,fromScanId:'u05-scan'});
  const readsBeforeReturn=await page.evaluate(()=>window.u05Calls.filter(c=>c.action==='storage.inspect').length);
  await page.getByRole('navigation',{name:'Storage navigation'}).getByRole('button',{name:'Storage',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Storage on this computer'})).toBeVisible();
  assert.equal(await page.evaluate(()=>window.u05Calls.filter(c=>c.action==='storage.inspect').length),readsBeforeReturn);
  await mark('U05-B03','root breadcrumb returns cached overview');

  await page.getByRole('button',{name:'Private backups'}).click();
  await expect(page.locator('.a-storage-items > li').first()).toContainText('Newest backup · kept');
  await expect(page.locator('.a-storage-items > li').first().getByRole('button',{name:/Review cleanup/})).toHaveCount(0);
  await page.getByRole('button',{name:'Review cleanup for Older private backup'}).click();
  await page.getByRole('button',{name:'Review backup contents'}).click();
  await expect(page.getByRole('region',{name:'Backup cleanup'})).toContainText('/fixture/older-private-backup');
  await page.getByRole('button',{name:'Permanently delete backup'}).click();
  await expect(page.getByRole('alert')).toContainText('fixture refuses effects');
  assert.deepEqual(await page.evaluate(()=>window.u05Calls.find(c=>c.action==='storage.backupDelete').args),{id:'older',confirmationToken:'older-token'});
  await mark('U05-B04','newest backup protected; older preview exact token explicit refusal');

  for(const [kind,review] of [
   ['managed',{...workspaceReview,path:'/fixture/managed-project',managed:true}],
   ['external',{...workspaceReview,path:'/fixture/external-project',managed:false}],
  ]){
   assert.equal(review.managed,kind==='managed');
   const folderName=review.path.split(/[\\/]+/).filter(Boolean).at(-1);
   for(const confirmation of [folderName,review.path]){
    await mount('workspace',{workspaceReview:review});
    await page.getByRole('button',{name:'Review workspace file cleanup'}).click();
    const input=page.getByRole('textbox',{name:`Type ${folderName} to confirm, or paste the full folder path`,exact:true});
    const remove=page.getByRole('button',{name:'Permanently delete workspace files'});
    for(const wrong of [`${folderName}-wrong`,`${folderName}/extra`,` ${folderName}`,`${review.path}/`]){
     await input.fill(wrong);
     await expect(remove).toBeDisabled();
    }
    await input.fill(confirmation);
    await expect(remove).toBeEnabled();
    await remove.click();
    await expect(page.getByRole('alert')).toContainText('fixture refuses effects');
    await expect(page.getByRole('button',{name:'Permanently delete workspace files'})).toHaveCount(0);
    assert.deepEqual(await page.evaluate(()=>window.u05Calls.find(c=>c.action==='workspace.deleteFiles').args),{id:'workspace-A',confirmationToken:review.token,confirmationPath:review.path});
   }
  }
  await mark('U05-B05','managed and external workspaces require the exact folder name or full path; mismatches are rejected and the exact reviewed token/path is submitted');

  await mount('storage',{tree:{...tree,overview:{...tree.overview,scanning:true,incomplete:true}}});
  await expect(page.getByRole('status').filter({hasText:'Checking file sizes'})).toBeVisible();
  await page.getByRole('button',{name:'Runtime',exact:false}).click();
  await expect(page.getByText('Some files could not be checked',{exact:false})).toBeVisible();
  await mark('U05-B06','progressive category navigation and incomplete measurement caution');
  await mount('storage',{measurementError:true});
  await expect(page.getByRole('alert').filter({hasText:'measurement error'})).toBeVisible();
  await page.getByRole('button',{name:'Refresh storage'}).click();
  await expect.poll(()=>page.evaluate(()=>window.u05Calls.filter(c=>c.action==='storage.inspect').length)).toBe(2);
  await mark('U05-B07','measurement error permits read-only refresh');

  const evidencePage={recordedBytes:4096,accountedCount:1,unaccountedCount:1,pageSize:2,note:'Synthetic page',items:[{position:1,id:'test-A',label:'Retained test A',totalBytes:4096,sourceBytes:1024,workspaceBytes:2048,resultBytes:1024,workspaceAvailability:'expired'}],nextBefore:'before-test-A'};
  await mount('storage',{tree,evidence:evidencePage,earlierEvidence:{...evidencePage,items:[],nextBefore:null}});
  await page.getByText('Saved test & tool storage',{exact:true}).click();
  await page.getByRole('button',{name:'Review saved test sizes'}).click();
  await expect(page.getByText('incomplete size records.',{exact:false})).toBeVisible();
  await page.getByText('Retained test A',{exact:false}).click();
  await expect(page.getByText('Temporary workspace copy expired',{exact:false})).toBeVisible();
  await page.getByRole('button',{name:'Show earlier tests'}).click();
  await expect(page.getByText('No saved test size records in this page.')).toBeVisible();
  assert.deepEqual(await page.evaluate(()=>window.u05Calls.filter(c=>c.action==='storage.cleanup.evidence').map(c=>c.args)),[{}, {before:'before-test-A'}]);
  await mark('U05-B08','saved evidence incomplete/expired/earlier-page exact cursor');

  // Each cleanup field keeps one accessible name while its value is valid,
  // invalid and corrected. Its message is its description, outside the label.
  await mount('cleanup',{preview});
  {
   const section=page.getByRole('region',{name:'Automatic storage cleanup',exact:true});
   await section.getByText('Advanced retention',{exact:true}).click();
   for(const [name,invalid,valid,switchOn] of [
    ['Keep unused files for days','-1','21',null],
    ['Size limit for unused files (GB)','-1','2',null],
    ['Keep temporary test workspaces for days','0','45','Remove temporary test workspaces'],
    ['Keep saved operation output for days','0','45','Remove saved operation output'],
   ]){
    if(switchOn)await section.getByLabel(switchOn,{exact:true}).check();
    const field=section.getByLabel(name,{exact:true});
    await expect(field).toHaveCount(1);await expect(field).toHaveAccessibleName(name);await expect(field).toHaveAccessibleDescription('');
    await field.fill(invalid);
    await expect(field).toHaveCount(1);await expect(field).toHaveAccessibleName(name);
    await expect(field).toHaveAttribute('aria-invalid','true');await expect(field).toHaveAccessibleDescription(/^Enter /);
    const layout=await field.evaluate(input=>{
     const message=document.getElementById(input.getAttribute('aria-describedby')),box=node=>{const {left,top,right,bottom}=node.getBoundingClientRect();return {left,top,right,bottom}};
     const label=input.closest('label'),region=input.closest('section'),after=message.nextElementSibling;
     return {insideLabel:label.contains(message),visible:message.getClientRects().length>0,message:box(message),input:box(input),region:box(region),after:after?box(after):null};
    });
    assert.equal(layout.insideLabel,false,name+': the message is outside the label');
    assert.equal(layout.visible,true,name+': the message is shown');
    // This loopback has no settings styles, so only what holds without them is checked here.
    assert.ok(layout.message.left>=layout.region.left-1&&layout.message.right<=layout.region.right+1,name+': the message is inside the section');
    // The same exact-name lookup still finds the field to correct it.
    await section.getByLabel(name,{exact:true}).fill(valid);
    await expect(field).toHaveAccessibleName(name);await expect(field).toHaveAccessibleDescription('');
    await expect(field).not.toHaveAttribute('aria-invalid','true');
   }
   await mark('U05-B08a','each cleanup field keeps one accessible name valid, invalid and corrected; its message is its description, shown outside the label');
  }
  await mount('cleanup',{preview});
  {
   const section=page.getByRole('region',{name:'Automatic storage cleanup',exact:true});
   const advanced=section.locator('details.a-storage-advanced');
   await advanced.locator('summary').click();
   await section.getByLabel('Keep unused files for days',{exact:true}).fill('28');
   await expect(section.getByRole('button',{name:'Save',exact:true})).toBeVisible();
   await expect(section.getByRole('button',{name:'Discard',exact:true})).toBeVisible();
   await advanced.locator('summary').click();
   await expect.poll(()=>advanced.evaluate(node=>node.open)).toBe(false);
   await expect(section.getByRole('button',{name:'Save',exact:true})).toBeVisible();
   await expect(section.getByRole('button',{name:'Discard',exact:true})).toBeVisible();
   await section.getByRole('button',{name:'Discard',exact:true}).click();
   await expect(section.getByRole('button',{name:'Save',exact:true})).toHaveCount(0);
   await expect(section.getByRole('button',{name:'Discard',exact:true})).toHaveCount(0);
   await mark('U05-B08b','dirty retention Save and Discard remain visible outside Advanced retention after its native details disclosure closes');
  }
  await mount('cleanup',{preview});
  await page.getByRole('button',{name:'Review unused copies'}).click();
  await expect(page.getByText('This check was limited.',{exact:false})).toBeVisible();
  await page.getByText('What stays protected (1)').click();
  await expect(page.getByText('Active runtime: worker still uses it')).toBeVisible();
  await page.getByRole('button',{name:'Clean up now'}).click();
  await expect(page.getByRole('alert')).toContainText('fixture refuses effects');
  assert.deepEqual(await page.evaluate(()=>window.u05Calls.find(c=>c.action==='storage.cleanup.run').args),{expectedRevision:4});
  await mark('U05-B09','optional limited/protected inspection and direct cleanup with exact saved revision');
  await mount('cleanup',{preview:{...preview,policy:{...policy,revision:3}}});
  await page.getByRole('button',{name:'Review unused copies'}).click();
  await expect(page.getByRole('button',{name:'Clean up now'})).toBeEnabled();
  await page.getByRole('button',{name:'Clean up now'}).click();
  assert.deepEqual(await page.evaluate(()=>window.u05Calls.find(c=>c.action==='storage.cleanup.run').args),{expectedRevision:4});
  await mark('U05-B10','stale inspection does not gate direct run against saved revision');
  await mount('cleanup',{unknownAction:'storage.cleanup.run'});
  await page.getByRole('button',{name:'Clean up now'}).click();
  await expect(page.getByRole('button',{name:'Check the same request'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Review unused copies'})).toBeDisabled();
  const original=await page.evaluate(()=>window.u05Calls.find(c=>c.action==='storage.cleanup.run'));
  assert.equal(await page.evaluate(()=>window.u05Calls.filter(c=>c.action==='storage.cleanup.run').length),1);
  await page.getByRole('button',{name:'Check the same request'}).click();
  await expect.poll(()=>page.evaluate(()=>window.u05Calls.filter(c=>c.action==='storage.cleanup.run').length)).toBe(2);
  const checked=await page.evaluate(()=>window.u05Calls.filter(c=>c.action==='storage.cleanup.run').at(-1));
  assert.deepEqual(checked,original);
  await mark('U05-B11','unknown direct cleanup freezes new requests and explicit check preserves request ID and args');

  for(const [status,result,message] of [
   ['deferred',{status:'deferred',detail:'Cleanup was deferred while a host update is in progress.'},'Cleanup was deferred while a host update is in progress.'],
   ['interrupted',{status:'interrupted'},'Cleanup stopped early. Its receipt was saved; do not replay this request.'],
   ['needs-inspection',{status:'needs-inspection'},'Cleanup needs inspection. Its receipt was saved; do not replay this request.'],
  ]){
   await mount('cleanup',{cleanupResult:result});
   await page.getByRole('button',{name:'Clean up now'}).click();
   await expect(page.getByRole('status').filter({hasText:message})).toBeVisible();
   await expect(page.getByRole('button',{name:'Clean up now'})).toBeEnabled();
   await expect(page.getByRole('button',{name:'Check the same request'})).toHaveCount(0);
   assert.equal(await page.evaluate(()=>sessionStorage.getItem('amplifier-storage-cleanup-pending')),null,status);
   assert.equal(await page.evaluate(()=>window.u05Calls.filter(c=>c.action==='storage.cleanup.run').length),1,status+' does not replay');
  }
  await mark('U05-B11a','deferred, interrupted and needs-inspection receipts clear pending and show non-replay recovery notices');

  await mount('history');
  for(const [name,content,expected] of [['empty.jsonl',' ',/empty/],['wrong.txt','x',/JSON or JSONL/]]){
   await page.locator('input[type=file]').setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(content)});
   await expect(page.getByRole('alert')).toContainText(expected);
  }
  assert.equal(await page.evaluate(()=>window.u05Calls.filter(c=>c.action==='history.importFile').length),0);
  await mark('U05-B12','empty and wrong-extension imports stop before producer');
  await page.getByRole('textbox',{name:'Conversation title (optional)'}).fill(' Trial ');
  await page.getByText('Advanced import options',{exact:true}).click();
  await page.getByRole('textbox',{name:'Bundle override (optional)'}).fill(' inert ');
  for(const [name,content,format] of [['broken.json','{"messages":[','json'],['partial.jsonl','{"role":"user"}\n{"role":','jsonl']]){
   await page.locator('input[type=file]').setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(content)});
   await expect.poll(()=>page.evaluate(()=>window.u05Calls.filter(c=>c.action==='history.importFile').at(-1)?.args.format)).toBe(format);
   assert.deepEqual(await page.evaluate(()=>window.u05Calls.filter(c=>c.action==='history.importFile').at(-1).args),{content,format,title:'Trial',bundle:'inert'});
   await expect(page.getByRole('alert')).toContainText('parser refused malformed transcript');
  }
  await mark('U05-B13','malformed JSON and partial JSONL exact bytes forwarded; authoritative refusal shown');

  // The import trigger follows its own import. A read of another settings page
  // turns the page-wide management phase to working for a moment; a disabled
  // button takes no focus and drops the focus it has.
  const choose=page.locator('.a-file-drop button[data-action="history.importFile"]');
  const publish=patch=>page.evaluate(patch=>window.u05SetState(patch),patch);
  const operation=(action,phase)=>({management:{phase,operation:action,error:null},actionStatus:{[action]:{phase,error:null,commandId:'u05-'+action}}});
  const imports=()=>page.evaluate(()=>window.u05Calls.filter(c=>c.action==='history.importFile').length);
  const dropSecond=()=>page.evaluate(()=>{const data=new DataTransfer();data.items.add(new File(['{"messages":[]}'],'second.json',{type:'application/json'}));document.querySelector('.a-file-drop').dispatchEvent(new DragEvent('drop',{dataTransfer:data,bubbles:true,cancelable:true}))});
  const file={name:'held.json',mimeType:'application/json',buffer:Buffer.from('{"messages":[]}')};
  await mount('history',{importHold:true});
  await publish(operation('routing.list','working'));
  await expect(choose).toBeEnabled();
  await choose.focus();await expect(choose).toBeFocused();
  await publish(operation('routing.list','ready'));await expect(choose).toBeFocused();
  await mark('U05-B13a','a background read before focus leaves the import trigger enabled and focusable');
  await publish(operation('providers.decisionModels','working'));
  await expect(choose).toBeEnabled();await expect(choose).toBeFocused();
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.keyboard.press('Enter')]);
  await publish(operation('providers.decisionModels','ready'));
  await mark('U05-B13b','a background read while the trigger holds focus keeps focus; Enter opens the chooser');
  await chooser.setFiles(file);
  await expect(choose).toBeDisabled();await expect(choose).toHaveAttribute('aria-busy','true');await expect(choose).toContainText('Importing conversation…');
  // The trigger is busy from the moment the file arrives; the request follows once the file is read.
  await expect.poll(imports).toBe(1);
  await dropSecond();assert.equal(await imports(),1,'A second file is refused while the first is being received');
  // The producer admits the request and reports its own action as working, then queued behind another mutation.
  await publish(operation('history.importFile','working'));
  await page.evaluate(()=>window.u05ReleaseImport('accepted'));
  await expect(choose).not.toHaveAttribute('aria-busy','true');await expect(choose).toBeDisabled();
  await dropSecond();assert.equal(await imports(),1,'A second file is refused while the import action is working');
  await publish({actionStatus:{'history.importFile':{phase:'queued',error:null,commandId:'u05-history.importFile'}},management:{phase:'working',operation:'maintenance.backup',error:null}});
  await expect(choose).toBeDisabled();
  await publish(operation('history.importFile','ready'));
  await expect(choose).toBeEnabled();assert.equal(await imports(),1);
  await mark('U05-B13c','one import: the trigger is held while receiving and while its own action is queued or working');
  for(const [outcome,alert] of [['refused','parser refused malformed transcript'],['unknown',null]]){
   await mount('history',{importHold:true});
   await page.locator('input[type=file]').setInputFiles(file);
   await expect(choose).toBeDisabled();
   await page.evaluate(outcome=>window.u05ReleaseImport(outcome),outcome);
   await expect(choose).toBeEnabled();
   if(alert)await expect(page.getByRole('alert')).toContainText(alert);else await expect(page.getByRole('alert')).toHaveCount(0);
   assert.equal(await imports(),1,`${outcome}: the request is not sent again`);
  }
  await mark('U05-B13d','a refused import shows the producer error as before; an unconfirmed one is not replayed');
  await mount('repair');
  const backup=page.getByRole('button',{name:'Create full backup',exact:true});
  // Backup and repair sends the repair read by itself when it opens.
  for(const read of ['routing.list','maintenance.repairInfo']){
   await publish(operation(read,'working'));
   await expect(backup).toBeEnabled();await expect(backup).not.toHaveAttribute('aria-busy','true');
  }
  for(const phase of ['queued','working']){
   await publish(operation('maintenance.backup',phase));
   await expect(backup).toBeDisabled();await expect(backup).toHaveAttribute('aria-busy','true');
  }
  await publish(operation('maintenance.backup','ready'));
  await expect(backup).toBeEnabled();await expect(backup).not.toHaveAttribute('aria-busy','true');
  await mark('U05-B13e','the backup button follows its own action as well; a read on the page does not hold it');

  await mount('reset');
  await expect(page.getByRole('button',{name:'Review reset',exact:true})).toBeEnabled();
  await expect(page.getByRole('checkbox')).toHaveCount(0);await expect(page.getByRole('textbox')).toHaveCount(0);
  await page.getByRole('button',{name:'Review reset',exact:true}).click();
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  assert.equal(await page.evaluate(()=>window.u05Calls.filter(c=>c.action==='maintenance.reset'&&c.args.apply).length),0);
  await page.getByRole('button',{name:'Review reset',exact:true}).click();
  await page.getByRole('button',{name:'Reset preferences',exact:true}).click();
  assert.deepEqual(await page.evaluate(()=>window.u05Calls.filter(c=>c.action==='maintenance.reset').map(c=>c.args)),[
   {parts:['preferences']},{parts:['preferences']},{parts:['preferences'],apply:true,confirmation:'RESET',confirmationToken:'a'.repeat(32)}]);
  await expect(page.getByRole('alert')).toContainText('Nothing was reset');
  await expect(page.getByRole('button',{name:'Reset preferences',exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Review reset',exact:true})).toBeEnabled();
  await mark('U05-B14','fixed preference-only review/Cancel/new review/exact-token confirmation; synthetic pre-admission refusal permits new review, no host effect');

  await mount('repair',{state:{maintenance:{backup:'/fixture/never-created-private-backup'},actionStatus:{'maintenance.backup':{phase:'error'}}}});
  await expect(page.getByText('Backups contain credentials and are not encrypted.',{exact:false})).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('backup did not finish');
  await page.getByRole('button',{name:'Create full backup',exact:true}).click();
  assert.deepEqual(await page.evaluate(()=>window.u05Calls.filter(c=>c.action==='maintenance.backup').map(c=>({action:c.action,args:c.args}))),[{action:'maintenance.backup',args:{}}]);
  await expect(page.getByRole('button',{name:'Repair runtime',exact:true})).toHaveCount(0);
  await mark('U05-B15','private backup warning and failed result remain separate from external Repair');
  await mount('repair');
  await expect(page.getByText('U05 installation could not be verified.',{exact:false})).toBeVisible();
  await page.getByRole('button',{name:'Check again',exact:true}).click();
  await expect(page.getByRole('link',{name:'Open repair guide',exact:true})).toBeVisible();
  assert.ok(await page.evaluate(()=>window.u05Calls.every(c=>c.action==='maintenance.repairInfo')));
  await mark('U05-B16','unverified installation offers guide and read-only refresh, never an effect action');
  assert.deepEqual(errors,[]);
 }catch(error){failure=String(error.stack||error);throw error}
 finally{
  if(page)try{calls.push(...await page.evaluate(()=>window.u05Calls))}catch{}
  try{
   if(evidence){
    await mkdir(evidence,{recursive:true});
    await writeFile(evidence+'/browser-receipt.json',JSON.stringify({scope:'finite inert client DOM, not actual server/runtime qualification',passed:!failure,failure,checkpoints,calls,errors,blocked:['actual destructive deletion/reset/backup/retention','actual installation/runtime repair','hardware/accounts/assistive technology']},null,2)+'\n');
   }
  }finally{try{await browser?.close()}finally{await vite?.close()}}
 }
});
