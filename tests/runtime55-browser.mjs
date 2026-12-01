// Exact commissioned standalone G08 classes. Inert producers, no actual host.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {createServer as createHttpServer} from 'node:http';
import {build,stop} from 'esbuild';
import {chromium,expect} from '@playwright/test';

const root=fileURLToPath(new URL('../',import.meta.url));
const artifacts=process.env.AMPLIFIER_TEST_ARTIFACTS;
assert.ok(artifacts,'Use an explicit task-owned output directory.');
await mkdir(artifacts,{recursive:false});
const frozen=JSON.parse(await readFile(new URL('./fixtures/runtime55-selection.json',import.meta.url)));
assert.equal(frozen.selectedClasses.length,55);
assert.equal(frozen.frozenInputSha256,'9591b5d54c16f6ce133fdc5fda13918f2794ab0b7e16e3c89540869015c6e703');
const selected=process.env.RUNTIME55_CASES?.split(',').map(Number);
const result={kind:'PRODUCTION_STANDALONE_COMPONENTS_INERT_PRODUCERS',source:'adb88f38975321c05fba4e5733c46e541d6a0f80',
 cases:[],pageErrors:[],forbidden:[],inputs:{},startedAt:new Date().toISOString(),
 limits:['No actual runtime/worker/provider/tool/scheduler/worktree/environment/SSH/Incus effect.',
  'No screenshots/pixels/AT/compliance or full-app/whole-pair acceptance.',
  'Session-storage/remount tests are not host-process restart or canonical journal durability.']};
for(const path of ['src/task-continuity.jsx','src/capacity.jsx','src/runtime-settings.jsx','src/artifact-runtime.jsx',
 'src/bundles.jsx','src/worktrees.jsx','src/portability.jsx','src/schedules.jsx','src/automation-hub.jsx',
 'src/worker-retention.jsx','src/workspace-task-storage.jsx','src/workspace-test-environments.jsx',
 'src/test-runner-settings.jsx','src/test-runner-backend-limits.jsx','src/coordination.jsx',
 'src/assignment-controls.jsx','src/assignment-task-list.jsx','src/integration-validation.jsx','src/workspace-review.jsx',
 'tests/runtime55-browser.mjs','tests/fixtures/runtime55-scenes.jsx','tests/fixtures/runtime55-selection.json']){
 result.inputs[path]=createHash('sha256').update(await readFile(root+path)).digest('hex');
}
let server,origin,browser,context,page,current;
const main=()=>page.getByRole('main',{name:'Runtime55 consumer'});
const button=name=>main().getByRole('button',{name,exact:true});
const field=name=>main().getByLabel(name,{exact:true});
const click=async name=>button(name).click();
const disclosure=async name=>{const node=main().locator('summary').filter({hasText:name}).first();await node.focus();await node.press('Enter')};
const calls=async action=>page.evaluate(action=>window.runtime55.calls.filter(c=>!action||c.action===action),action);
const option=async patch=>page.evaluate(patch=>Object.assign(window.runtime55.options,patch),patch);
const fixture=async(name,value)=>{
 const before=name==='remount'?Number(await main().getAttribute('data-fixture-visit')):null;
 const result=await page.evaluate(({name,value})=>window.runtime55[name](value),{name,value});
 if(name==='remount'){
  await expect(main()).toHaveAttribute('data-fixture-visit',String(before+1));
  await expect(main()).toHaveAttribute('data-fixture-mounted','true');
  assert.ok(await main().evaluate(node=>node.childElementCount>0),'Replacement consumer committed');
 }
 return result;
};
const settle=async value=>fixture('settle',value);
const last=async action=>(await calls(action)).at(-1);
const sameAgain=async(action,activate)=>{
 const before=await calls(action),original=before.at(-1);assert.ok(original);
 await activate();
 const after=await calls(action);assert.equal(after.length,before.length+1,'Exactly one new original-identity dispatch');
 assert.deepEqual(after.at(-1),original);
};
const keyboard=async name=>{await button(name).focus();await expect(button(name)).toBeFocused();await page.keyboard.press('Enter')};
async function check(number,scene,body,query=''){
 if(selected&&!selected.includes(number))return;
 const frozenClass=frozen.selectedClasses[number-1];assert.ok(frozenClass);
 current={number,...frozenClass,status:'RUNNING',tier:result.kind};
 delete current.consumerOracles;result.cases.push(current);
 context=await browser.newContext({viewport:{width:390,height:1000},serviceWorkers:'block'});
 try{
  await context.routeWebSocket('**/*',socket=>{result.forbidden.push({number,kind:'websocket'});socket.close()});
  await context.route('**/*',route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.origin!==new URL(origin).origin||!['GET','HEAD'].includes(request.method())||url.pathname.startsWith('/api/')){
    result.forbidden.push({number,path:url.pathname,method:request.method()});return route.abort();
   }
   return route.continue();
  });
  page=await context.newPage();page.setDefaultTimeout(5000);
  page.on('pageerror',error=>result.pageErrors.push({number,message:error.message}));
  await page.goto(origin+'__runtime55?scene='+scene+query);
  await expect(main()).toBeVisible();
  await page.waitForFunction(()=>!!window.runtime55);
  await body();
  current.calls=await calls();
  current.forbidden=await page.evaluate(()=>window.runtime55.forbidden);
  assert.deepEqual(current.forbidden,[]);
  assert.deepEqual(result.pageErrors.filter(x=>x.number===number),[]);
  assert.deepEqual(result.forbidden.filter(x=>x.number===number),[]);
  current.behaviorStatus='PASS';
  // A compound frozen label cannot be closed by a passing subset.
  if(current.unqualifiedConstituents?.length){current.status='PARTIAL';process.exitCode=1;return}
  current.status='PASS';
 }catch(error){
  current.status='FAIL';current.error=error.message;process.exitCode=1;
  current.calls=await calls().catch(()=>[]);
  current.visibleFailure=await main().innerText().then(t=>t.slice(0,12000)).catch(()=>null);
 }
 finally{await context.close();context=null;await writeFile(artifacts+'/result.json',JSON.stringify(result,null,2))}
}
try{
 // Compile once BEFORE Chromium exists, then stop the compiler. Keeping a Vite
 // dependency optimizer and renderer alive together needlessly exhausts the
 // shared 4GiB guest. This emits actual imported CSS and never edits product assets.
 const bundled=await build({absWorkingDir:root,entryPoints:['tests/fixtures/runtime55-scenes.jsx'],
  outfile:artifacts+'/runtime55.js',bundle:true,write:false,format:'esm',platform:'browser',
  resolveExtensions:['.js','.jsx','.json'],
  loader:{'.js':'jsx'},define:{'process.env.NODE_ENV':'"production"'},logLevel:'warning',
  plugins:[{name:'raw-style-input',setup(builder){
   builder.onResolve({filter:/\?raw$/},args=>({path:resolve(args.resolveDir,args.path.slice(0,-4)),namespace:'runtime55-raw'}));
   builder.onLoad({filter:/.*/,namespace:'runtime55-raw'},async args=>({contents:await readFile(args.path,'utf8'),loader:'text'}));
  }}]});
 await stop();
 const js=bundled.outputFiles.find(f=>f.path.endsWith('.js'))?.contents;
 const css=bundled.outputFiles.find(f=>f.path.endsWith('.css'))?.contents;
 assert.ok(js,'Compiled fixture entry exists');
 await writeFile(artifacts+'/runtime55.js',js);if(css)await writeFile(artifacts+'/runtime55.css',css);
 result.compilation={kind:'esbuild static production components, compiler stopped before browser',
  jsSha256:createHash('sha256').update(js).digest('hex'),cssSha256:css?createHash('sha256').update(css).digest('hex'):null};
 server=createHttpServer((req,res)=>{
  const path=new URL(req.url,'http://fixture').pathname;
  if(path==='/runtime55.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}
  else if(path==='/runtime55.css'&&css){res.setHeader('Content-Type','text/css');res.end(css)}
  else if(path==='/__runtime55'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/runtime55.css"></head><body><div id="fixture"></div><script type="module" src="/runtime55.js"></script></body></html>')}
  else{res.statusCode=404;res.end()}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin='http://127.0.0.1:'+server.address().port+'/';
 browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',
  args:['--disable-dev-shm-usage','--renderer-process-limit=1','--disable-background-networking']});

 await check(1,'task',async()=>{
  await keyboard('Load saved task');await expect(main()).toContainText('Literal objective');
  assert.deepEqual((await last('task.get')).args,{sessionId:'owner'});
  await option({absent:true});await click('Load saved task');
  await expect(main().getByRole('alert')).toContainText('does not mean there is no task');
 });
 await check(2,'task',async()=>{
  await click('Load saved task');await field('Task objective').fill('  Literal new task  ');
  await field('Constraints (one per line)').fill(' one \n\n two ');await click('Save task');
  assert.deepEqual((await last('task.create')).args,{sessionId:'owner',expectedRevision:0,objective:'Literal new task',constraints:['one','two']});
  await field('Correction to retain').fill('  Keep correction  ');await click('Save correction');
  await expect(main()).toContainText('Saved corrections (1)');
  assert.equal((await last('task.update')).args.expectedRevision,1);
 },'&empty=1');
 await check(3,'task',async()=>{
  await click('Load saved task');
  await option({resultAction:'task.pause',result:{accepted:false,error:'Literal pause refused'}});
  await click('Pause task');await expect(main().getByRole('alert')).toContainText('pause refused');
  await expect(main()).toContainText('Task active');await expect(button('Pause task')).toBeDisabled();
  assert.equal((await calls('task.pause')).length,1);
  await option({result:null,resultAction:null});await click('Load saved task');
  await click('Pause task');await expect(main()).toContainText('Task paused');
  await option({fail:'task.resume'});await click('Resume task');
  await expect(main().getByRole('alert')).toContainText('response lost for task.resume');
  await expect(main()).toContainText('Task paused');await expect(button('Resume task')).toBeDisabled();
  assert.equal((await calls('task.resume')).length,1);
  await option({fail:null});await click('Load saved task');
  assert.equal((await calls('task.resume')).length,1,'Reading current task did not replay uncertain resume');
  await click('Resume task');await expect(main()).toContainText('Task active');
  await disclosure('Record a blocker or completion');await field('What is blocking this task?').fill('Literal blocker');
  await click('Mark blocked');await expect(main()).toContainText('Task blocked');
  await field('Evidence that the objective is complete (one per line)').fill('One\nTwo');
  await click('Complete task with evidence');await expect(main()).toContainText('Task completed');
  const write=await last('task.complete');assert.equal(write.args.condition,'Literal objective');
  assert.deepEqual(write.args.evidence,['One','Two']);assert.equal(write.args.expectedRevision,4);
 });
 await check(4,'task',async()=>{
  await option({defer:'task.get'});await click('Load saved task');await expect(main()).toContainText('Loading saved task');
  await expect(button('Load saved task')).toBeDisabled();await fixture('owner');await settle({accepted:true,result:{status:'available',task:{id:'old',revision:1,objective:'OLD OWNER',status:'active'},historyRef:{args:{sessionId:'owner'}}}});
  await expect(main()).not.toContainText('OLD OWNER');await option({defer:null,result:{accepted:false,error:'Literal task denied'}});
  await click('Load saved task');await expect(main().getByRole('alert')).toContainText('Literal task denied');
  assert.equal((await calls('task.pause')).length,0);
  await option({defer:'task.get',result:null});await fixture('owner');await click('Load saved task');
  await fixture('owner');await expect(main()).toHaveAttribute('data-fixture-owner','other');
  await fixture('owner');await expect(main()).toHaveAttribute('data-fixture-owner','owner');
  await expect(button('Load saved task')).toBeEnabled();
  await settle({accepted:true,result:{status:'available',task:{id:'old-aba',revision:1,objective:'OLD ABA',status:'active'},historyRef:{args:{sessionId:'owner'}}}});
  await expect(main()).not.toContainText('OLD ABA');
  await click('Load saved task');await fixture('host');await expect(main()).toHaveAttribute('data-fixture-host','literal-host-new');
  await expect(button('Load saved task')).toBeEnabled();
  await settle({accepted:true,result:{status:'available',task:{id:'old-host',revision:1,objective:'OLD HOST',status:'active'},historyRef:{args:{sessionId:'owner'}}}});
  await expect(main()).not.toContainText('OLD HOST');
 });
 await check(5,'runtime',async()=>{
  await expect(main().getByRole('heading',{name:'Goal',exact:true})).toHaveCount(0);
  assert.equal((await calls('runtime.control')).filter(c=>c.args.operation.startsWith('goals.')).length,0);
  await fixture('task','empty');await expect(main().getByRole('heading',{name:'Goal',exact:true})).toBeVisible();
 },'&group=direction');
 await check(6,'capacity',async()=>{
  await click('Inspect task usage');await field('Enable cumulative task budget').check();
  for(const value of ['0','-1','1.5']){await field('Total token limit').fill(value);await expect(button('Save budget')).toBeDisabled()}
  await field('Total token limit').fill('1');await expect(button('Save budget')).toBeEnabled();
  await field('Total token limit').fill('');
  for(const value of ['0','-1','0.0000001']){
   await field('Cost limit (USD)').fill(value);await expect(button('Save budget')).toBeDisabled();
  }
  await field('Cost limit (USD)').fill('0.000001');await expect(button('Save budget')).toBeEnabled();
  for(const value of ['0','101']){await field('Warn at percentage').fill(value);await expect(button('Save budget')).toBeDisabled()}
  await field('Warn at percentage').fill('100');await expect(button('Save budget')).toBeEnabled();
  assert.equal((await calls('capacity.set')).length,0);
 });
 await check(7,'capacity',async()=>{
  await click('Inspect task usage');await field('Enable cumulative task budget').check();await field('Total token limit').fill('20');
  await field('When settled usage is unknown').selectOption('allow');await field('Include attributed estimates in the cost limit').check();
  await click('Save budget');const write=await last('capacity.set');
  assert.equal(write.args.unknownPolicy,'allow');assert.equal(write.args.includeEstimatedCost,true);
  assert.equal(write.args.maxTotalTokens,20);assert.equal(write.args.expectedRevision,1);
  await expect(field('Total token limit')).toHaveValue('20');
  await field('When settled usage is unknown').selectOption('pause');await click('Save budget');
  assert.equal((await last('capacity.set')).args.unknownPolicy,'pause');
 });
 await check(8,'capacity',async()=>{
  await click('Inspect task usage');await disclosure('Model breakdown and receipts');await click('Next receipts');
  assert.equal((await last('capacity.read')).args.offset,25);await expect(main()).toContainText('receipt-page-two');
  await click('Inspect provider quota');await expect(main()).toContainText('unsupported');
 });
 await check(9,'capacity',async()=>{
  await click('Inspect task usage');await field('Total token limit').fill('19');
  await fixture('budget',{revision:2,enabled:false,maxTotalTokens:3,maxCostUsd:null,warningFraction:.8,unknownPolicy:'pause'});
  await fixture('tick');await expect(main().getByRole('alert')).toContainText('budget changed');
  await expect(field('Total token limit')).toHaveValue('19');await expect(button('Save budget')).toBeDisabled();
  await option({readOnly:true});await fixture('render');
  await expect(button('Save budget')).toHaveCount(0);await expect(button('Inspect task usage')).toBeVisible();
 });
 await check(10,'capacity',async()=>{
  await option({defer:'capacity.read'});await button('Inspect task usage').focus();await page.keyboard.press('Enter');
  await expect(button('Inspect task usage')).toHaveAttribute('aria-busy','true');await expect(button('Inspect task usage')).toBeFocused();
  await page.keyboard.press('Enter');assert.equal((await calls('capacity.read')).length,1);
  await settle();await expect(button('Inspect task usage')).not.toHaveAttribute('aria-busy','true');
  await expect(button('Inspect task usage')).toBeFocused();
  current.pendingEvidence='Controlled deferred producer window; NOT a naturally observed HTTP-in-flight window.';
  current.unqualifiedConstituents=['Strict natural HTTP-in-flight pending is not observed by a deferred in-memory producer. Needs separately scoped local real HTTP sampling, not relabelling this controlled window.'];
 });
 await check(11,'runtime',async()=>{
  await field('Context token budget').fill('100');await expect(main()).toContainText(/previous|last|4096|4,096/i);
  await expect(main().locator('[data-next-message-impact="budget"]')).toBeVisible();
 },'&group=limits');
 await check(12,'runtime',async()=>{
  await field('I want to clear the active model context.').check();await click('Clear context');
  assert.equal((await calls('runtime.control')).filter(c=>c.args.operation==='context.clear').length,1);
  await option({fail:'runtime.control'});await click('Check provider support');
  await expect(main().getByRole('alert')).toContainText('Literal response lost for runtime.control');
  // The standalone dispatch rejection is caught by the ordinary App caller in
  // production. This fixture records it separately from provider compatibility.
  current.callerBoundary='Standalone RuntimeSettings delegates management errors to its caller; literal receiver refuses operation, no native provider invoked.';
 },'&group=limits');
 await check(13,'runtime',async()=>{
  await expect(main()).toContainText('Literal returned output');
  await expect(main()).toContainText('Inspect capabilities to see skills');
  await fixture('runtime',{'tool.invoke':{result:{error:'Literal structured error',output:'Literal failed output'}}});
  await expect(main()).toContainText('Literal structured error');await expect(main()).toContainText('Literal failed output');
  await expect(field('Tool').locator('option')).toHaveCount(1);
 },'&group=tools');
 await check(14,'dependencies',async()=>{
  await keyboard('Inspect document tools');await expect(main()).toContainText('literal-package');
  assert.deepEqual((await last('runtime.dependencies')).args,{sessionId:'owner'});
  await click('Check library imports');await expect(main()).toContainText('Import failed');
  assert.deepEqual((await last('runtime.dependencies')).args,{sessionId:'owner',verifyImports:true});
  await option({fail:'runtime.dependencies'});await click('Inspect document tools');await expect(main().getByRole('alert')).toContainText('Literal response lost');
 });
 await check(15,'module',async()=>{
  await fixture('session',{configuration:null});await expect(button('Load configuration')).toBeVisible();
  await keyboard('Load configuration');assert.deepEqual((await last('configuration.inspect')).args,{id:'owner'});
  await expect(button('Refresh configuration')).toBeVisible();
  await option({defer:'configuration.inspect'});await click('Refresh configuration');assert.equal((await calls('configuration.inspect')).length,2);
  await settle();
 });
 await check(16,'module',async()=>{
  await click('Edit full configuration JSON');await field('Full composed plan').fill(JSON.stringify({session:{orchestrator:{module:'loop-inert'},context:{module:'context-inert'}},tools:[{module:'tool-inert',config:{limit:3}}]}));
  await click('Apply to loaded session');await expect(main().getByRole('region',{name:'Configuration recovery'})).toBeVisible();
  await expect(button('Resume original change')).toBeDisabled();await fixture('remount');
  await expect(button('Refresh status')).toBeVisible();assert.equal((await calls('configuration.apply')).length,1);
  await fixture('session',{configurationBusy:true,pendingConfiguration:{operationId:'newer-config',revision:2,phase:'unknown'},configuration:{plan:{session:{orchestrator:{module:'newer-loop'},context:{module:'context-inert'}},tools:[]}}});
  await expect(main()).toContainText('newer-config');await expect(button('Resume original change')).toBeDisabled();
  assert.equal((await calls('configuration.apply')).length,1);
 });
 await check(17,'module',async()=>{
  await field('Name').fill(' literal-custom ');await field('Description').fill('Literal description');
  await click('Save custom bundle');assert.deepEqual((await last('bundle.save')).args,{sessionId:'owner',name:'literal-custom',description:'Literal description'});
 });
 await check(18,'worktree',async()=>{
  await click('Move execution here');await expect(main().getByRole('alert')).toContainText('Literal checkout change refused');
  assert.equal((await last('worktree.handoff')).args.id,'copy');
  await click('Archive and preserve files');assert.equal((await last('worktree.archive')).args.expectedRevision,3);
  await click('Dismiss retry');
  await click('Remove clean checkout');assert.equal((await last('worktree.remove')).args.id,'copy');
  await fixture('session',{worktrees:[{id:'copy',revision:4,path:'/literal/copy',status:'archived',owned:true}]});
  await click('Restore preserved checkout');assert.equal((await last('worktree.restore')).args.expectedRevision,4);
  await click('Dismiss retry');await fixture('session',{workingDirectory:'/literal/copy'});
  await click('Return execution to home');assert.equal((await last('worktree.handoff')).args.id,null);
 });
 await check(19,'worktree',async()=>{
  await click('Archive and preserve files');await expect(button('Check the same checkout change')).toBeVisible();
  await sameAgain('worktree.archive',()=>click('Check the same checkout change'));
  await click('Dismiss retry');await expect(button('Check the same checkout change')).toHaveCount(0);
 });
 await check(20,'portability',async()=>{
  await click('Inspect hosts and transfers');await disclosure('Export this task');
  await field('Destination').selectOption('peer');await field('I reviewed this task’s transfer contents').check();
  await option({defer:'portability.export'});await click('Stage export and stop execution here');
  const original=await last('portability.export');assert.equal(original.args.sourceRevision,'literal-source');
  await fixture('session',{worktreeInspection:{repository:{root:'/literal',sourceRevision:'changed-source'}}});
  await settle({accepted:false,error:'Literal source changed; export refused'});
  await expect(main().getByRole('alert')).toContainText('source changed');
  assert.equal((await calls('portability.export')).length,1);
  assert.equal((await calls('portability.release')).length,0);
  // End this owner mount exactly as ChatPages' keyed session visit does. An
  // old read can settle, but cannot publish in a new owner's mounted reader.
  await option({defer:'portability.inspect'});await click('Inspect hosts and transfers');
  await fixture('remount');await fixture('owner');
  await expect(main()).toHaveAttribute('data-fixture-mounted','true');await expect(main()).toHaveAttribute('data-fixture-owner','other');
  await expect(button('Inspect hosts and transfers')).toBeEnabled();
  await settle({accepted:true,result:{host:{label:'ORIGINAL INSPECTOR'},peers:{},receipts:[]}});
  await expect(main()).not.toContainText('ORIGINAL INSPECTOR');
 });
 await check(21,'schedules',async()=>{
  await keyboard('Create schedule');await field('Saved instructions').fill('Literal retained schedule');
  await click('Cancel');await click('Create schedule');await expect(field('Saved instructions')).toHaveValue('Literal retained schedule');
  await click('Cancel');await click('Refresh schedules');assert.equal((await last('schedule.list')).args.sessionId,'owner');
 });
 await check(22,'schedules',async()=>{
  await click('Create schedule');await field('Saved instructions').fill('Literal recurrence');
  for(const kind of ['once','daily','weekly','interval']){
   await field('Repeat').selectOption(kind);
   if(kind==='weekly'){
    const days=main().getByRole('group',{name:'Days of the week'});
    for(const checkbox of await days.getByRole('checkbox').all())await checkbox.check();
    assert.equal(await days.getByRole('checkbox').count(),7);
   }
   if(kind==='interval')await field('Repeat every (minutes)').fill('2');
   await click('Preview schedule');const sent=await last('schedule.preview');assert.equal(sent.args.spec.kind,kind);
   if(kind==='weekly')assert.equal(sent.args.spec.weekdays.length,7);
   if(kind==='interval')assert.equal(sent.args.spec.intervalSeconds,120);
  }
  assert.equal((await calls('schedule.create')).length,0);
 });
 await check(23,'schedules',async()=>{
  await click('Create schedule');await field('Saved instructions').fill('Literal target');
  await field('Where to run').selectOption('new_task');await field('New task title').fill('Literal result');
  await field('Maximum turns in each new task').fill('2');await click('Preview schedule');
  const newer=await last('schedule.preview');assert.equal(newer.args.destination,'new_task');assert.equal(newer.args.newTaskMaxTurns,2);
  await field('Where to run').selectOption('same_task');await click('Preview schedule');
  assert.equal((await last('schedule.preview')).args.destination,'same_task');
 });
 await check(24,'schedules',async()=>{
  await click('Create schedule');await field('Saved instructions').fill('Literal policy');await disclosure('Advanced policies');
  for(const purpose of ['monitor','task'])for(const missed of ['skip','latest'])for(const notify of ['changes','always','failures_only']){
   await field('Purpose').selectOption(purpose);await field('If the app misses a run').selectOption(missed);await field('Notify me').selectOption(notify);
   await click('Preview schedule');const value=(await last('schedule.preview')).args;
   assert.deepEqual([value.kind,value.missedRunPolicy,value.notificationPolicy],[purpose,missed,notify]);
  }
  assert.equal((await calls('schedule.create')).length,0);
 });
 await check(25,'schedules',async()=>{
  await click('Create schedule');await field('Saved instructions').fill('Literal unknown create');
  await click('Preview schedule');await click('Save and activate schedule');
  await expect(main()).toContainText(/unknown|not confirmed/i);const original=await last('schedule.create');
  await fixture('remount');await expect(button('Check saved schedule')).toBeVisible();await click('Check saved schedule');
  assert.equal((await calls('schedule.create')).length,1);assert.equal((await last('schedule.list')).args.sessionId,'owner');
  await expect(main()).toContainText(/unknown|not confirmed/i);
  assert.ok(original.id);current.persistence='Private tab intent survives component remount; no process restart/native journal claim.';
  // A separate existing record update has a different failure meaning and
  // must not be silently described as durable create-intent recovery.
  await fixture('owner');await fixture('schedules',[{id:'other-saved',sessionId:'other',revision:2,status:'active',prompt:'Literal existing',destination:'same_task',kind:'monitor',spec:{kind:'daily',timezone:'UTC',startDate:'2030-01-01',localTime:'09:00'},notificationPolicy:'changes',missedRunPolicy:'latest',runs:[]}]);
  await click('Review schedule');
  await field('Saved instructions').fill('Literal updated instruction');await click('Preview schedule');
  await click('Save and activate schedule');assert.equal((await calls('schedule.update')).length,1);
  await expect(main().getByRole('alert')).toContainText('update response unreadable');
  await fixture('remount');await expect(main()).toHaveAttribute('data-fixture-mounted','true');
  await expect(main().getByRole('heading',{name:'Scheduled work',exact:true})).toBeVisible();
  assert.equal((await calls('schedule.update')).length,1);
  current.updateBoundary='Unknown update is displayed without automatic resend; this consumer does not advertise durable update-status recovery.';
 });
 await check(26,'schedules',async()=>{
  await click('Pause schedule');assert.equal((await last('schedule.pause')).args.id,'saved');
  await click('Cancel schedule');assert.equal((await last('schedule.cancel')).args.expectedRevision,3);
  await fixture('schedules',[{id:'unknown-record',sessionId:'owner',status:'paused',revision:5,prompt:'Literal unknown',spec:{kind:'daily',timezone:'UTC',localTime:'09:00'},runs:[{id:'unknown-run',revision:2,phase:'unknown',dueAt:1,detail:'Literal unknown outcome'}]}]);
  await disclosure('Recent runs');await field('Reconciliation evidence').fill('Literal observed evidence');
  await click('Mark run abandoned');const write=await last('schedule.reconcile');assert.equal(write.args.resolution,'abandoned');
  assert.equal(write.args.runId,'unknown-run');
  await fixture('schedules',[{id:'completed-record',sessionId:'owner',status:'paused',revision:6,prompt:'Literal other unknown',spec:{kind:'daily',timezone:'UTC',localTime:'09:00'},runs:[{id:'completed-run',revision:3,phase:'unknown',dueAt:1,detail:'Literal observed completion'}]}]);
  const replacement=main().locator('[data-schedule-id="completed-record"]');await expect(replacement).toBeVisible();
  const runs=replacement.locator('details').filter({has:page.locator('summary').filter({hasText:'Recent runs'})});
  if(!await runs.evaluate(node=>node.open))await replacement.locator('summary').filter({hasText:'Recent runs'}).click();
  await expect(replacement.getByLabel('Reconciliation evidence')).toBeVisible();
  await replacement.getByLabel('Reconciliation evidence').fill('Literal completed evidence');await click('Mark run completed');
  assert.equal((await last('schedule.reconcile')).args.resolution,'completed');
  assert.equal((await last('schedule.reconcile')).args.expectedRevision,3);
 });
 await check(27,'hub',async()=>{
  await click('Open owning chat');assert.equal((await last('view.update')).args.patch.panel,'chat-work');
  await click('Create schedule');assert.equal((await last('view.update')).args.patch.runtimeDraft.section,'schedules');
  assert.equal((await calls('schedule.create')).length,0);
 });
 await check(28,'hub',async()=>{
  await click('Review future runs');await expect(button('Resume future runs')).toBeDisabled();
  await field('Allow future scheduled tasks after my Stop').check();await click('Resume future runs');
  assert.equal((await last('schedule.repairResume')).args.acknowledgeStop,true);
  await expect(main().getByRole('alert')).toContainText('preview is stale');
  await expect(button('Resume future runs')).toHaveCount(0);assert.equal((await calls('schedule.repairResume')).length,1);
  await click('Review future runs');await fixture('owner');await click('Not now');
  assert.equal((await calls('schedule.repairResume')).length,1,'Changing owning chat did not resume anything');
  await option({foreign:true});await click('Refresh automations');await click('Open owning chat');
  assert.equal((await last('session.select')).args.id,'foreign');
  await expect(main().getByRole('alert')).toContainText('Literal navigation refused');
  assert.equal((await calls('schedule.repairResume')).length,1);
  await click('Review future runs');await field('Allow future scheduled tasks after my Stop').check();
  await click('Resume future runs');assert.equal((await last('schedule.repairResume')).args.sessionId,'foreign');
  await expect(main().getByRole('alert')).toContainText('preview is stale');
  assert.equal((await calls('schedule.repairResume')).length,2);
 });
 await check(29,'retention',async()=>{
  await option({absent:true});await fixture('render');await expect(field('Conversations to keep ready')).toHaveCount(0);
  await option({absent:false,defer:'runtime.retention.update'});await fixture('render');
  await field('Conversations to keep ready').fill('0');await field('Conversations to keep ready').press('Enter');
  await expect(main()).toContainText('Saving readiness settings');await settle();
  assert.deepEqual((await last('runtime.retention.update')).args.patch,{max_warm_workers:0});
  await option({defer:'runtime.retention.update'});await field('Conversations to keep ready').fill('1');await field('Conversations to keep ready').press('Enter');
  await fixture('owner');await settle({accepted:false,error:'Literal original owner refusal'});
  assert.equal((await calls('runtime.retention.update')).length,2);
  await expect(main().getByRole('alert')).toContainText('Literal original owner refusal');
  await expect(main()).not.toContainText('Saving readiness settings');
  await expect(field('Conversations to keep ready')).toHaveValue('1');
  current.retentionScope='Host-wide policy save; changing chat owner is not an ownership fence for host retention.';
 });
 await check(30,'storage',async()=>{
  for(const kind of ['scratch-directory','browser-profile','sqlite-database']){
   await field('Storage type').selectOption(kind);await field('Storage label (optional)').fill('Literal '+kind);await keyboard('Create task storage');
   assert.deepEqual((await last('workspace.resources.provision')).args,{workspaceId:'workspace',sessionId:'owner',kind,label:'Literal '+kind});
   await expect(main()).toContainText('Literal '+kind);
  }
  await expect(field('Storage label (optional)')).toHaveAttribute('maxlength','120');
 });
 await check(31,'storage',async()=>{
  await fixture('storage',{items:[{id:'old',kind:'browser-profile',status:'active',revision:2,path:'/literal/old',placement:'app-storage',access:{status:'denied'}}],nextOffset:null});
  await expect(main()).toContainText('older allocation is outside');
  await disclosure('Ownership and access details');await expect(main()).toContainText('"status": "denied"');
  assert.equal((await calls('workspace.resources.provision')).length,0);
 });
 await check(32,'storage',async()=>{
  await click('Refresh task storage');assert.deepEqual((await last('workspace.resources.read')).args,{workspaceId:'workspace',sessionId:'owner',offset:0,limit:25});
  await click('More task storage');await expect(main()).toContainText('Page two');
  assert.equal((await last('workspace.resources.read')).args.offset,25);
 });
 await check(33,'storage',async()=>{
  await click('Retire and retain files');assert.deepEqual((await last('workspace.resources.retire')).args,{workspaceId:'workspace',sessionId:'owner',id:'allocation',expectedRevision:3});
  await expect(main()).toContainText('retired');assert.equal((await calls('workspace.resources.provision')).length,0);
 },'&populated=1');
 await check(34,'storage',async()=>{
  await option({fail:'workspace.resources.provision'});await click('Create task storage');
  const original=await last('workspace.resources.provision');await expect(button('Create task storage')).toBeDisabled();
  await fixture('remount');await option({fail:null});await click('Check the same storage change');
  assert.equal((await calls('workspace.resources.provision')).length,2);
  assert.deepEqual(await last('workspace.resources.provision'),original);
  await expect(button('Check the same storage change')).toHaveCount(0);
  await option({fail:'workspace.resources.provision'});await click('Create task storage');await click('Dismiss retry');
  await expect(button('Create task storage')).toBeEnabled();
 });
 await check(35,'storage',async()=>{
  await page.evaluate(()=>{Storage.prototype.setItem=function(){throw new DOMException('Literal storage denied','SecurityError')}});
  await click('Create task storage');await expect(main().getByRole('alert')).toContainText('Nothing was sent');
  assert.equal((await calls('workspace.resources.provision')).length,0);
 });
 await check(36,'environments',async()=>{
  await fixture('env',{items:[],checks:[],capability:{status:'unavailable'},setup:{status:'missing',backends:[{id:'docker',label:'Docker',available:true}]}});
  await click('Refresh test environments');await click('Set up with Docker');assert.equal((await last('workspace.environments.setup')).args.backend,'docker');
  await fixture('env',{items:[],checks:[],setup:{status:'partial',requestId:'literal-setup',operation:{state:'failed',sessionId:'owner',workspaceId:'workspace',backend:'docker',canComplete:true}},capability:{status:'unavailable'}});
  await click('Refresh test environments');await click('Check setup result');assert.equal((await last('workspace.environments.setup.reconcile')).args.requestId,'literal-setup');
  await click('Finish verified setup');assert.equal((await last('workspace.environments.setup')).args.requestId,'literal-setup');
  await click('Clean up interrupted setup');assert.equal((await last('workspace.environments.setup.cleanup')).args.requestId,'literal-setup');
 });
 await check(37,'environments',async()=>{
  await field('Check command').fill('LITERAL NO EXECUTION');await field('This check can run independently of other checks').check();
  await click('Queue check');assert.equal((await last('workspace.tests.submit')).args.independent,true);
  await click('Cancel check');assert.equal((await last('workspace.tests.cancel')).args.requestId,'check-literal');
  assert.equal((await calls('workspace.tests.submit')).length,1);
 });
 await check(38,'environments',async()=>{
  await fixture('env',{items:[{id:'env-literal',revision:3,status:'stopped',retention:{mode:'files',fullAvailable:true},recovery:{available:true}}],checks:[],capability:{status:'ready',profiles:[]}});
  await click('Refresh test environments');await click('Remove environment…');await expect(page.getByRole('group',{name:'Confirm environment removal'})).toBeVisible();
  await disclosure('Save more files');await field('Keep a complete copy of the environment').check();await click('Save files and remove environment');
  assert.equal((await last('workspace.environments.remove')).args.retentionMode,'full');
  await click('Remove environment…');await click('Save files and remove environment');
  assert.equal((await last('workspace.environments.remove')).args.retentionMode,'files');
  await click('Save artifact evidence');assert.equal((await last('workspace.environments.exportArtifacts')).args.id,'env-literal');
  const priorRemove=(await calls('workspace.environments.remove')).length;
  await fixture('env',{items:[{id:'protected',revision:4,status:'stopped',reason:'Protected original source',recovery:{available:false,reason:'Source cannot be revalidated'}}],checks:[],capability:{status:'unavailable'}});
  await click('Refresh test environments');await expect(button('Remove environment…')).toBeDisabled();
  assert.equal((await calls('workspace.environments.remove')).length,priorRemove);
  await fixture('env',{items:[{id:'failed-cleanup',revision:5,status:'stopped',recovery:{available:true},lastOperation:{action:'workspace.environments.remove',state:'failed',requestId:'original-failed',result:{effectAdmitted:false,phase:'preserving',code:'preservation_failed'}}}],checks:[],capability:{status:'unavailable'}});
  await click('Refresh test environments');await expect(main()).toContainText('environment was not removed');
  await click('Preserve files and finish cleanup');
  assert.equal((await last('workspace.environments.finishCleanup')).args.previousRequestId,'original-failed');
  assert.equal((await calls('workspace.environments.execute')).length,0);
 });
 await check(39,'environments',async()=>{
  await option({fail:'workspace.environments.setup'});await fixture('env',{items:[],checks:[],capability:{status:'unavailable'},setup:{status:'missing',backends:[{id:'docker',label:'Docker',available:true}]}});
  await click('Refresh test environments');await click('Set up with Docker');const original=await last('workspace.environments.setup');
  await fixture('remount');await option({fail:null});
  await sameAgain('workspace.environments.setup',()=>click('Check the same environment request'));
  await fixture('env',{items:[{id:'env-literal',sessionId:'owner',workspaceId:'workspace',revision:3,status:'stopped'}],checks:[],capability:{status:'unavailable'}});
  await click('Refresh test environments');await click('Inspect original removal');
  await expect(button('More removal requests')).toBeVisible();await click('More removal requests');
  assert.equal((await last('workspace.environments.removal.list')).args.offset,20);
  await click('Read original removal removal-20');
  assert.equal((await last('workspace.environments.removal.read')).args.originalRequestId,'removal-20');
  await expect(main()).toContainText(/not observed|unverified|held/i);
  assert.equal((await calls('workspace.environments.remove')).length,0);
 });
 await check(40,'runners',async()=>{
  await disclosure('Inert machine');await click('Pause new checks');await click('Allow new checks');
  assert.equal((await last('testing.runners.enable')).args.enabled,true);
  await fixture('runners',{revision:3,runners:[],enrollments:[{id:'partial',name:'Literal partial',detail:'Partial enrollment',canCancel:true}]});
  await click('Refresh test machines');await click('Cancel connection check');
  assert.deepEqual((await last('testing.runners.enrollment.cancel')).args,{id:'partial'});
 });
 await check(41,'runners',async()=>{
  await disclosure('Connect a test machine');await expect(button('Connect and check')).toBeDisabled();
  await field('Name to show').fill('Literal missing SSH');await field('Saved SSH connection').fill('missing-alias');await click('Connect and check');
  await expect(main().getByRole('alert')).toContainText('SSH connection unavailable');
  await expect(field('Saved SSH connection')).toHaveValue('missing-alias');
  assert.equal((await calls('testing.runners.register')).length,1);
  await option({resultAction:'testing.runners.register',result:{accepted:false,error:'Literal controller invalid'}});await click('Connect and check');
  await expect(main().getByRole('alert')).toContainText('controller invalid');
 });
 await check(42,'runner-limits',async()=>{
  await disclosure('Advanced environment limits');
  const count=field('Literal a: Maximum active test environments');
  await count.fill('0');await click('Save environment limits');
  assert.equal((await last('testing.runners.capacity.save')).args.limits.maxRunning,0);
  const before=(await calls('testing.runners.capacity.save')).length;
  await count.fill('-1');await click('Save environment limits');
  await expect(main().getByRole('alert')).toContainText(/whole|negative|invalid|zero|count/i);
  await expect(count).toHaveValue('-1');assert.equal((await calls('testing.runners.capacity.save')).length,before);
  await count.fill('');await field('Literal a: Minimum free disk space (GiB)').fill('0.5');
  await click('Save environment limits');const payload=(await last('testing.runners.capacity.save')).args;
  assert.equal(payload.limits.minFreeBytes,536870912);assert.ok(!Object.hasOwn(payload.limits,'maxRunning'));
  await count.fill('19');await option({defer:'testing.runners.capacity.save'});await click('Save environment limits');
  await fixture('runner','b');await expect(main()).toContainText('Synthetic runner b');await fixture('runner','a');
  await expect(main()).toContainText('Synthetic runner a');await disclosure('Advanced environment limits');
  await field('Literal a: Maximum active test environments').fill('8');await settle();
  await expect(field('Literal a: Maximum active test environments')).toHaveValue('8');
  assert.equal((await calls('testing.runners.capacity.save')).length,3);
 });
 await check(43,'coordination',async()=>{
  await disclosure('Follow up or watch work');
  for(let i=0;i<8;i++)await main().getByRole('checkbox',{name:'Literal peer '+i+' · Conversation',exact:true}).check();
  await expect(main().getByRole('checkbox',{name:'Literal peer 8 · Conversation'})).toBeDisabled();
  await expect(main()).toContainText('first 100 targets');await click('Stop watching');
  await expect(main().getByRole('checkbox',{name:'Literal peer 8 · Conversation'})).toBeEnabled();
  await click('Refresh targets');assert.equal((await last('coordination.list')).args.limit,100);
 });
 await check(44,'coordination',async()=>{
  await disclosure('Changes since your last view and diagnostics');
  await expect(main()).toContainText('Literal recap');await keyboard('Show 1 more changes');
  assert.equal((await last('coordination.recap')).args.cursor,'cursor-one');
  await disclosure('Work phase diagnostics');await click('Refresh phase diagnostics');
  assert.equal((await last('coordination.diagnostics')).args.sessionId,'owner');
 });
 await check(45,'coordination',async()=>{
  await disclosure('Shared tasks and assignment');await fixture('assignment',{absent:true});
  await click('Refresh assignment');await expect(main()).toContainText('This chat has no assignment');
  await option({absent:true});await click('Refresh workspace work');
  await expect(main().getByRole('alert')).toContainText('no longer belongs');
  await expect(main().locator('summary').filter({hasText:'Follow up or watch work'})).toHaveCount(0);
  await option({absent:false});await click('Refresh workspace work');
  await expect(main().locator('summary').filter({hasText:'Workspace chat list'})).toBeVisible();
 });
 await check(46,'assignment',async()=>{
  await disclosure('Shared tasks and assignment');await click('Stop assignment');await expect(main()).toContainText('Assignment stopped');
  await click('Resume assignment');assert.equal((await last('assignment.resume')).args.expectedRevision,2);
  await fixture('assignment',{revision:3,status:'active',absent:true});await click('Refresh assignment');
  await click('Start assignment');assert.equal((await last('assignment.start')).args.sessionId,'owner');
  await option({fail:'assignment.stop'});await click('Stop assignment');
  await option({fail:null});await sameAgain('assignment.stop',()=>click('Check the same change'));
  await expect(main()).toContainText('Assignment stopped');
 });
 await check(47,'tasks',async()=>{
  await disclosure('Shared task list');await disclosure('Add shared task');
  await field('Task title').fill('Literal added');await field('Details').fill('Literal details');
  await field('Blocked until').fill('Literal prerequisite');await click('Add task');
  assert.deepEqual((await last('assignment.tasks.create')).args.dependsOn,[]);
  const row=main().locator('[data-task-id="new"]');await row.locator('summary').filter({hasText:'Manage task'}).click();
  await row.getByRole('button',{name:'Edit task',exact:true}).click();
  await field('Task title').fill('Literal edited');await click('Save task');assert.equal((await last('assignment.tasks.update')).args.taskId,'new');
  await fixture('tasks',[
   {id:'new',title:'Literal edited',revision:3,status:'ready',readiness:'ready',description:'Literal details',blockedReason:'',dependsOn:[]},
   {id:'cycle',title:'Cycle prerequisite',revision:1,status:'ready',readiness:'ready',description:'',blockedReason:'',dependsOn:['new']}
  ]);
  await click('Refresh tasks');await row.locator('summary').filter({hasText:'Manage task'}).click();
  await row.getByRole('button',{name:'Edit task',exact:true}).click();
  await main().getByRole('checkbox',{name:'Cycle prerequisite',exact:true}).check();await click('Save task');
  await expect(main().getByRole('alert')).toContainText('prerequisite cycle');
  assert.deepEqual((await last('assignment.tasks.update')).args.dependsOn,['cycle']);
 });
 await check(48,'tasks',async()=>{
  await disclosure('Shared task list');await click('Claim for this chat');const claim=await last('assignment.tasks.claim');assert.equal(claim.args.taskId,'first');
  await click('Release claim');assert.equal((await last('assignment.tasks.release')).args.claimId,'claim-literal');
  await disclosure('Manage task');await main().getByRole('combobox',{name:/^Assign responsibility/}).selectOption('helper');await click('Reassign task');
  assert.equal((await last('assignment.tasks.reassign')).args.holderSessionId,'helper');
  await click('Cancel task');assert.equal((await last('assignment.tasks.cancel')).args.taskId,'first');
 });
 await check(49,'tasks',async()=>{
  await disclosure('Shared task list');await click('Claim for this chat');await disclosure('Report completion');
  await field('Completion report').fill('Literal report '.repeat(100));
  await fixture('tasks',[{id:'first',title:'Shared task-first',revision:9,status:'ready',readiness:'ready',description:'',blockedReason:'',dependsOn:[],claim:{id:'changed-claim',sessionId:'owner',status:'current'}}]);
  await click('Refresh tasks');await disclosure('Report completion');
  await expect(button('Mark reported complete')).toBeDisabled();await click('Use reviewed report for current claim');
  await click('Mark reported complete');const write=await last('assignment.tasks.complete');
  assert.equal(write.args.claimId,'changed-claim');assert.equal(write.args.expectedRevision,9);assert.equal(write.args.taskId,'first');
  assert.ok(write.args.report.length>1000);
 });
 await check(50,'tasks',async()=>{
  await disclosure('Shared task list');await option({fail:'assignment.tasks.claim'});await click('Claim for this chat');
  const original=await last('assignment.tasks.claim');await fixture('remount');await option({fail:null});await disclosure('Shared task list');
  await sameAgain('assignment.tasks.claim',()=>click('Check the same task change'));
  await option({fail:'assignment.tasks.release'});await click('Release claim');
  await click('Discard local request and inspect current tasks');assert.equal((await calls('assignment.tasks.release')).length,1);
 });
 await check(51,'coordination',async()=>{
  await disclosure('Exact requests, messages and saved results');
  const queued=main().locator('[data-request-id="queued"]');await queued.locator('summary').filter({hasText:'Withdraw this request'}).click();
  await queued.getByRole('button',{name:'Withdraw request',exact:true}).click();assert.equal((await last('coordination.cancel')).args.requestId,'queued');
  const admitted=main().locator('[data-request-id="admitted"]');await admitted.locator('summary').filter({hasText:'Ask to stop this request'}).click();
  await option({fail:'coordination.cancel'});await admitted.getByRole('button',{name:'Request cancellation',exact:true}).click();
  await option({fail:null});await sameAgain('coordination.cancel',()=>admitted.getByRole('button',{name:'Check cancellation again',exact:true}).click());
  assert.equal((await calls('coordination.followup')).length,0);
 });
 await check(52,'coordination',async()=>{
  await disclosure('Follow up or watch work');const target=main().getByRole('region',{name:'Conversation: Literal peer 0'});
  await target.locator('summary').click();await target.getByLabel('Follow-up for Literal peer 0').fill('Literal private followup');
  await target.getByRole('button',{name:'Send follow-up'}).click();await expect(main().getByRole('alert')).toContainText('Delivery is unknown');
  await expect(target.getByLabel('Follow-up for Literal peer 0')).toHaveValue('Literal private followup');
  await target.getByRole('button',{name:'Interrupt',exact:true}).click();assert.equal((await calls('coordination.followup')).length,1);
  assert.equal((await last('coordination.interrupt')).args.sessionId,'peer-0');
 });
 await check(53,'coordination',async()=>{
  await disclosure('Exact requests, messages and saved results');const row=main().locator('[data-request-id="admitted"]');
  await row.getByRole('button',{name:'Open submitted message'}).click();await expect(main().getByRole('article',{name:'Original message'})).toContainText('submitted');
  await click('Close original message');await row.getByRole('button',{name:'Inspect exact result'}).click();
  await row.getByRole('button',{name:'Open exact terminal message'}).click();await expect(main()).toContainText('Literal exact message terminal');
  await row.getByRole('button',{name:'Open referenced artifact'}).click();assert.equal((await last('canvas.openFile')).args.referenceResponseRevision,2);
  await row.locator('summary').filter({hasText:'Earlier replies'}).click();await row.getByRole('button',{name:'Open saved reply 1'}).click();
  assert.equal((await last('canvas.openFile')).args.expectedSha256,'b'.repeat(64));
 });
 await check(54,'integration',async()=>{
  await disclosure('Run checks and collect results');await field('Validation command').fill('LITERAL NO COMMAND');
  await disclosure('Command timeout');await field('Command timeout (seconds)').fill('0');
  await click('Run validation command');await expect(main().getByRole('alert')).toContainText('timeout outside');
  await click('Dismiss saved retry');await field('Command timeout (seconds)').fill('10');
  await click('Run validation command');await expect(main()).toContainText('Validation request: failed');
  assert.equal((await last('integration.validate')).args.timeout,10);
  await disclosure('Advanced collection inputs');await field('Validation receipt IDs (overrides the selected runs)').fill('literal-run');
  await click('Collect validation results');assert.equal((await last('integration.collect')).args.captureId,'literal-candidate');
  await sameAgain('integration.collect',()=>click('Check the same integration request'));
  await expect(main().getByRole('alert')).toContainText('collection response lost');
  current.boundary='Literal failed command/refused collection; no command code executed.';
 });
 await check(55,'review',async()=>{
  await expect(main()).toContainText('Literal owner');await button('Refresh review').focus();await page.keyboard.press('Enter');
  assert.equal((await last('coordination.review')).args.sessionId,'owner');
  await option({fail:'coordination.review'});await click('Refresh review');await expect(main().getByRole('alert')).toContainText('Literal response lost');
  await option({fail:null,absent:true});await click('Refresh review');
  await expect(main().getByRole('alert')).toContainText('review scope changed');
  assert.equal((await calls('session.select')).length,0);
 });
}catch(error){result.failure=error.stack;process.exitCode=1}
finally{
 await context?.close();await browser?.close();await stop();
 if(server)await new Promise(resolve=>server.close(resolve));
 result.finishedAt=new Date().toISOString();result.closed=true;
 if(result.pageErrors.length||result.forbidden.length)process.exitCode=1;
 await writeFile(artifacts+'/result.json',JSON.stringify(result,null,2));
 console.log(JSON.stringify({cases:result.cases.map(c=>({number:c.number,label:c.label,status:c.status,error:c.error})),pageErrors:result.pageErrors,forbidden:result.forbidden,failure:result.failure}));
}