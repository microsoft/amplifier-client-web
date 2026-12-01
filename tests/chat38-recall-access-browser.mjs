// Frozen package B: production consumers with inert receipts. No actual host effects.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
const out=resolve(process.env.AMPLIFIER_TEST_ARTIFACTS||'output/chat38-recall-access');await mkdir(out,{recursive:true});
const report={tier:'production ChatPages/consumer Chromium DOM with inert recorder; not actual backend/persistence/native/AT',cases:[],pageErrors:[],forbidden:[],closure:{},sourceHashes:{}};
for(const file of ['src/chat-pages.jsx','src/recall.jsx','src/access-mode.jsx','src/chat-file-access.jsx','src/maintenance.jsx','src/recovery-allowance.jsx','src/native-provider-settings.jsx','src/runtime-settings.jsx','src/configuration-recovery.jsx','src/conversation-controls.jsx','src/app-reload.jsx','src/connection-notice.jsx','tests/fixtures/chat38-recall-access.jsx','tests/chat38-recall-access-browser.mjs','package-lock.json','build-inputs.lock.json'])report.sourceHashes[file]=createHash('sha256').update(await readFile(file)).digest('hex');
let script;
if(process.env.CHAT38_PRECOMPILED){
 const file=resolve(process.env.CHAT38_PRECOMPILED),receipt=JSON.parse(await readFile(file+'.json','utf8'));
 assert.deepEqual(receipt.sourceHashes,report.sourceHashes,'precompiled fixture must match every current input');
 script=await readFile(file,'utf8');
 assert.equal(createHash('sha256').update(script).digest('hex'),receipt.bundleSha256);
 report.compilation={kind:'verified-private-precompiled',bundleSha256:receipt.bundleSha256};
}else{
 const {build,stop}=await import('esbuild');
 try{
  const compiled=await build({entryPoints:['tests/fixtures/chat38-recall-access.jsx'],bundle:true,write:false,platform:'browser',format:'iife',resolveExtensions:['.js','.jsx','.json'],loader:{'.css':'empty'},plugins:[{name:'inert-unused-url-assets',setup(build){build.onResolve({filter:/\?url$/},args=>({path:args.path,namespace:'inert-url'}));build.onLoad({filter:/.*/,namespace:'inert-url'},()=>({contents:'export default "data:application/javascript,/* unused package B asset */"',loader:'js'}))}}],logLevel:'silent'});
  script=compiled.outputFiles[0].text;
 }finally{stop();report.closure.compiler=true}
 if(process.env.CHAT38_COMPILE_ONLY){
  const file=resolve(process.env.CHAT38_COMPILE_ONLY),receipt={sourceHashes:report.sourceHashes,bundleSha256:createHash('sha256').update(script).digest('hex'),compilerStopped:true};
  await writeFile(file,script);await writeFile(file+'.json',JSON.stringify(receipt,null,2)+'\n');
  console.log(JSON.stringify({compiled:file,...receipt}));
  process.exit(0);
 }
}
const {chromium,expect}=await import('@playwright/test');
const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/fixture.js'?'application/javascript':'text/html');res.end(req.url==='/fixture.js'?script:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script src="/fixture.js"></script>')});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
let browser,context,page;
const surface={M:'chat.panel.chat-memory',P:'chat.panel.chat-files',A:'chat.panel.chat-write-files',C:'chat.panel.chat-context',D:'chat.panel.chat-computer',E:'chat.error-recovery'};
const crosswalk={M:75,P:76,A:77,C:78,D:79,E:93};
try{
 if(process.env.CHAT38_ADMISSION_V80){
  const {execFileSync}=await import('node:child_process');
  const output=execFileSync('/workspace/.venv/bin/python',[process.env.CHAT38_ADMISSION_V80,resolve(out,'before-chromium.json'),'before-chromium',process.env.CHAT38_ADMISSION_BASELINE],{encoding:'utf8'});
  report.admission=JSON.parse(output);
  assert.equal(report.admission.decision.admitted,true,'RESOURCE_BLOCKED_BEFORE_BROWSER');
 }
 if(process.env.CHAT38_REQUIRE_RAW_HEADROOM==='1'){
  const [maximum,current,pids]=await Promise.all(['/sys/fs/cgroup/memory.max','/sys/fs/cgroup/memory.current','/sys/fs/cgroup/pids.current'].map(file=>readFile(file,'utf8')));
  report.postCompileResources={memoryMax:Number(maximum),memoryCurrent:Number(current),pidsCurrent:Number(pids)};
  assert.ok(Number(maximum)-Number(current)>=805306368&&Number(pids)<=350,'RESOURCE_BLOCKED_BEFORE_BROWSER');
 }
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:['--disable-dev-shm-usage','--no-sandbox','--renderer-process-limit=1','--disable-gpu']});
 context=await browser.newContext({viewport:{width:390,height:1000}});
 const origin='http://127.0.0.1:'+server.address().port;
 await context.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin===origin&&req.method()==='GET'&&['/','/fixture.js'].includes(url.pathname))return route.continue();
  if(url.origin!==origin){report.forbidden.push({method:req.method(),origin:url.origin,path:url.pathname});return route.abort()}
  report.forbidden.push({method:req.method(),path:url.pathname});await route.abort();
 });
 page=await context.newPage();page.setDefaultTimeout(3500);page.on('pageerror',e=>report.pageErrors.push(e.message));
 await page.goto(origin);await page.waitForFunction(()=>window.fixtureReady);
 const button=name=>page.getByRole('button',{name,exact:true});
 const label=name=>page.getByLabel(name,{exact:true});
 const calls=()=>page.evaluate(()=>window.calls);
 const last=async name=>(await calls()).filter(c=>c.name===name).at(-1);
 const mount=async(options={},kind='pages')=>{const token=await page.evaluate(({kind,options})=>window.mount(kind,options),{kind,options});await expect(page.locator('[data-scene]')).toHaveAttribute('data-generation',String(token));await expect(label('Unsent local text')).toHaveValue('Private synthetic draft')};
 const open=async text=>{const target=page.getByText(text,{exact:true});await target.focus();await page.keyboard.press('Enter')};
 async function check(id,expected,run){
  if(process.env.CHAT38_CASE_FILTER&&!new RegExp(process.env.CHAT38_CASE_FILTER).test(id))return;
  const group=id[0],row={id,surfaceId:surface[group],crosswalkIndex:crosswalk[group],originalPointers:['/surfaceCrosswalk/'+crosswalk[group]+'/discoveredControlIds','/surfaceCrosswalk/'+crosswalk[group]+'/discoveredOptionCandidateIds','/surfaceCrosswalk/'+crosswalk[group]+'/discoveredDisclosureCandidateIds'],scenarioAliases:[surface[group]+'::happy',surface[group]+'::empty-loading-negative',surface[group]+'::cancel-recovery',surface[group]+'::keyboard-accessibility',surface[group]+'::concurrency-persistence'],viewport:page.viewportSize(),expected,status:'running',assertionFile:'tests/chat38-recall-access-browser.mjs'};
  report.cases.push(row);const errorStart=report.pageErrors.length;
  try{await run();assert.deepEqual(report.pageErrors.slice(errorStart),[]);row.status='passed';row.observed='Every named assertion completed; exact inert intents below.'}
  catch(e){row.status='failed';row.error=e.message;process.exitCode=1}
  finally{row.actions=await calls();await page.evaluate(()=>window.unmount());}
 }
 await check('M-policy','Opt-in/use/exclusion are separate explicit current-revision changes with known cost before effect.',async()=>{
  await mount();for(const name of ['Save useful details from this workspace','Use saved memory in this workspace','Exclude this conversation from contribution and automatic use']){
   await expect(page.getByText(/may incur provider charges/)).toBeVisible();
   for(const checked of [true,false]){await label(name).setChecked(checked);await expect(label(name)).toBeChecked({checked});const c=await last('memory.configure');assert.equal(c.args.sessionId,'inert-chat38-b');assert.equal(typeof c.args.expectedRevision,'number');}
  }
  assert.equal((await calls()).filter(c=>c.name==='memory.configure').length,6);
 });
 await check('M-limits','Only 1..10 day limits emit configure; opted-out/running consolidation disabled; one eligible intent.',async()=>{
  await mount();await open('Memory activity & limits');await expect(button('Consolidate eligible past conversations')).toBeDisabled();
  await label('Save useful details from this workspace').check();
  for(const n of [0,11]){const before=(await calls()).length;await label('Maximum model attempts per day').fill(String(n));assert.equal((await calls()).length,before)}
  for(const n of [10,1]){await label('Maximum model attempts per day').fill(String(n));assert.equal((await last('memory.configure')).args.maxCallsPerDay,n)}
  await button('Consolidate eligible past conversations').click();await expect(page.getByText('Synthetic recorder only')).toBeVisible();assert.equal((await calls()).filter(c=>c.name==='memory.consolidate').length,1);
  await mount({memory:{running:true,settings:{revision:1,contribute:true,use:false,excludedSessions:[],maxCallsPerDay:1}}});await open('Memory activity & limits');await expect(button('Consolidate eligible past conversations')).toBeDisabled();
 });
 for(const outcome of ['refuse','unknown'])await check('M-limits-'+outcome,'Refused/unconfirmed consolidation has no success or automatic retry.',async()=>{
  await mount({[outcome]:'memory.consolidate',memory:{settings:{revision:1,contribute:true,use:false,excludedSessions:[],maxCallsPerDay:1}}});await open('Memory activity & limits');await button('Consolidate eligible past conversations').click();await expect(page.getByRole('alert')).toContainText(outcome==='refuse'?'not accepted':'not confirmed');assert.equal((await calls()).filter(c=>c.name==='memory.consolidate').length,1);
 });
 for(const scope of ['task','workspace','all'])await check('M-search-'+scope,'Exact Unicode query/scope/offset, partial warning and two-page append; local note remains.',async()=>{
  await mount();await label('Memory note').fill('Unfinished note');await open('Find past work');await expect(button('Search past work')).toBeDisabled();await label('Search conversations, tasks and outputs').fill('   ');await expect(button('Search past work')).toBeDisabled();
  await label('Search scope').selectOption(scope);await label('Search conversations, tasks and outputs').fill('café 決定 😀');await button('Search past work').click();assert.deepEqual((await last('recall.search')).args,{sessionId:'inert-chat38-b',query:'café 決定 😀',scope,offset:0});await expect(page.getByText(/empty partial search does not prove/)).toBeVisible();await button('More matches').click();await expect(page.getByText('Second synthetic source',{exact:true})).toBeVisible();assert.equal((await last('recall.search')).args.offset,1);await expect(label('Memory note')).toHaveValue('Unfinished note');
 });
 await check('M-search-boundary-empty','500-character field boundary and empty partial results do not claim full absence.',async()=>{
  await mount({empty:true});await open('Find past work');await label('Search conversations, tasks and outputs').fill('é'.repeat(500));await page.keyboard.type('z');await expect(label('Search conversations, tasks and outputs')).toHaveValue('é'.repeat(500));await button('Search past work').click();assert.equal((await last('recall.search')).args.query.length,500);await expect(page.getByText(/empty partial search does not prove/)).toBeVisible();await expect(button('Read source')).toHaveCount(0);
 });
 for(const refused of [false,true])await check('M-source-'+(refused?'revision-refused':'ready'),'Read uses exact saved source revision; source paging appends, refusal stays visible.',async()=>{
  await mount(refused?{refuse:'recall.read'}:{});await open('Find past work');await label('Search conversations, tasks and outputs').fill('café 決定 😀');await button('Search past work').click();await button('Read source').click();assert.deepEqual((await last('recall.read')).args,{sessionId:'inert-chat38-b',sourceSessionId:'source-b',messageId:'message-1',sourceRevision:'source-r1',scope:'workspace'});
  if(refused){await expect(page.getByRole('alert')).toContainText('not accepted');await expect(page.getByRole('heading',{name:'Source verified for this read'})).toHaveCount(0)}else{await button('Read more').click();await expect(page.locator('pre')).toHaveText('Verified café source continued source');assert.equal((await last('recall.read')).args.offset,1)}
 });
 for(const status of ['not_checked','indexing','ready','partial','failed'])await check('M-index-'+status,'Synthetic index state and actual finite total classes are truthful; indexing disables refresh.',async()=>{
  await mount({coverage:{status,indexed:0,total:status==='not_checked'?null:2,errorCount:status==='partial'?1:0}});await open('Find past work');await button('Update search index').click();await expect(page.getByText(status==='not_checked'?/0 of unknown conversations indexed/:/0 of 2 conversations indexed/)).toBeVisible();if(status==='indexing')await expect(button('Update search index')).toBeDisabled();
 });
 for(const scope of ['task','workspace','global'])await check('M-notes-create-'+scope,'Blank note disabled, finite scope and Unicode text sent exactly once, synthetic only.',async()=>{
  await mount();await expect(button('Save memory')).toBeDisabled();await label('Memory note').fill('   ');await expect(button('Save memory')).toBeDisabled();await label('Remember for').selectOption(scope);await label('Memory note').fill('Note café 😀');await button('Save memory').click();assert.deepEqual((await last('memory.create')).args,{sessionId:'inert-chat38-b',scope,text:'Note café 😀'});await expect(label('Memory note')).toHaveValue('');
 });
 await check('M-notes-boundary','8000-character native note field boundary; no arbitrary text guarantee.',async()=>{await mount();await label('Memory note').fill('x'.repeat(8000));await page.keyboard.type('z');await expect(label('Memory note')).toHaveValue('x'.repeat(8000));await button('Save memory').click();assert.equal((await last('memory.create')).args.text.length,8000)});
 for(const view of ['available','all'])await check('M-history-CAS-'+view,'Finite note listing/more/revisions and stale correction refusal preserve local edit; Cancel does not mutate.',async()=>{
  await mount({refuse:'memory.update'});await label('Inspect scope').selectOption(view);await button('Inspect saved memory').click();await button('More saved notes').click();assert.equal((await last('memory.list')).args.offset,1);await button('Inspect or correct').first().click();await expect(label('Memory note')).toHaveValue('Note café 😀');await open('Retained revisions (2, up to 50)');await expect(page.getByText('Revision 1: Earlier note',{exact:true})).toBeVisible();await label('Memory note').fill('Correction retained');await button('Save correction').click();assert.deepEqual((await last('memory.update')).args,{sessionId:'inert-chat38-b',id:'note-b',expectedRevision:2,allScopes:view==='all',text:'Correction retained'});await expect(page.getByRole('alert')).toContainText('not accepted');await expect(label('Memory note')).toHaveValue('Correction retained');await button('Cancel edit').click();await expect(label('Memory note')).toHaveValue('');assert.equal((await calls()).some(c=>c.name==='memory.delete'),false);
 });
 await check('M-hidden-owner','Visited hidden form retains draft; late departed-chat read cannot populate new owner or steal focus.',async()=>{
  await mount({hold:'memory.read'});await button('Inspect saved memory').click();await label('Memory note').fill('Unfinished local note');await button('Fixture return').click();await button('Memory & past work').click();await expect(label('Memory note')).toHaveValue('Unfinished local note');await button('Inspect or correct').click();await page.evaluate(()=>window.patchSession({id:'different-chat'}));await expect(label('Memory note')).toHaveValue('');await label('Unsent local text').focus();await page.evaluate(()=>window.release());await expect(label('Memory note')).toHaveValue('');await expect(label('Unsent local text')).toBeFocused();
 });
 await check('P-wrapper','Project/local empty and overlap are explicit; chat-only Access link and return keep project draft.',async()=>{
  await mount({page:'chat-files'});await expect(page.getByText(/Shared by chats in this workspace/)).toBeVisible();await label('Allowed folders (one per line)').fill('/fixture/allowed\n/fixture/overlap');await label('Denied folders (one per line)').fill('/fixture/overlap');await button('Access & approvals').click();await expect(page.locator('[data-scene]')).toHaveAttribute('data-page','chat-write-files');await button('Fixture return').click();await button('Project file access').click();await expect(page.locator('#allowed-folders')).toBeVisible();await expect(page.locator('#allowed-folders')).toHaveValue('/fixture/allowed\n/fixture/overlap');await page.getByRole('combobox',{name:'Edit overrides for'}).selectOption('local');await expect(page.locator('#allowed-folders')).toHaveValue('');assert.equal((await last('permissions.get')).args.scope,'local');
 });
 for(const initial of ['unloaded','failed','late','wrong-workspace'])await check('P-read-'+initial,'Unloaded/failed/wrong-workspace cannot save empty override; late read preserves typed draft.',async()=>{
  const options={page:'chat-files',...(initial==='failed'?{refuse:'permissions.get'}:initial==='wrong-workspace'?{wrongWorkspace:true}:{hold:'permissions.get'})};await mount(options);await expect(button('Save permissions')).toBeDisabled();await label('Allowed folders (one per line)').fill('/fixture/typed-before-read');if(initial==='late'){await page.evaluate(()=>window.release());await expect(button('Save permissions')).toBeEnabled();await expect(label('Allowed folders (one per line)')).toHaveValue('/fixture/typed-before-read')}assert.equal((await calls()).some(c=>c.name==='permissions.save'),false);
 });
 for(const result of ['ready','refuse','unknown'])await check('P-save-'+result,'Save exact project lists once; refused/unconfirmed stays recoverable without replay.',async()=>{
  await mount({page:'chat-files',...(result==='ready'?{}:{[result]:'permissions.save'})});await expect(button('Save permissions')).toBeEnabled();await label('Allowed folders (one per line)').fill(result==='refuse'?'relative-invalid':'/fixture/allowed');await label('Denied folders (one per line)').fill('/fixture/denied');await button('Save permissions').click();assert.deepEqual((await last('permissions.save')).args,{sessionId:'inert-chat38-b',scope:'project',allowed:[result==='refuse'?'relative-invalid':'/fixture/allowed'],denied:['/fixture/denied']});if(result!=='ready')await expect(page.getByRole('alert')).toContainText('Your entries are kept');await expect(label('Denied folders (one per line)')).toHaveValue('/fixture/denied');assert.equal((await calls()).filter(c=>c.name==='permissions.save').length,1);
 });
 for(const result of ['refuse','unknown'])await check('A-wrapper-'+result,'Mounted Access mode save uses current revision and fences failure until explicit read.',async()=>{
  await mount({page:'chat-write-files',[result]:'access.set'});await page.getByRole('combobox',{name:'Access mode',exact:true}).selectOption('full');await button('Save access preference').click();assert.deepEqual((await last('access.set')).args,{sessionId:'inert-chat38-b',scope:'session',mode:'full',expectedRevision:'r1'});await expect(page.getByRole('alert')).toContainText(result==='refuse'?'refused':'not confirmed');await expect(button('Save access preference')).toBeDisabled();await button('Reload access settings').click();assert.equal((await calls()).filter(c=>c.name==='access.set').length,1);
 });
 for(const external of [false,true])await check('A-external-'+external,'Native/external Access scope is explicit; external offered approvals not remembered Always.',async()=>{
  await mount({page:'chat-write-files',session:external?{externalAgent:{id:'synthetic-agent',label:'Synthetic agent'}}:{}});await expect(button('Save access preference')).toBeEnabled();if(external){await expect(page.getByText(/does not save Always choices/)).toBeVisible();await expect(page.getByText('File restrictions when asking for permission',{exact:true})).toHaveCount(0)}else{await expect(page.getByText('File restrictions when asking for permission',{exact:true})).toBeVisible()}
 });
 for(const initial of ['failed','empty','override','foreign'])await check('A-files-'+initial,'Correlated session file preview differs empty/failed/foreign and reset uses exact reviewed revision.',async()=>{
  await mount({page:'chat-write-files',...(initial==='failed'?{refuse:'permissions.get'}:initial==='empty'?{empty:true}:initial==='foreign'?{foreign:true}:{})});await open('File restrictions when asking for permission');if(['failed','foreign'].includes(initial)){await expect(button('Save for this chat')).toHaveCount(0);await expect(page.getByRole('alert')).toBeVisible();return}
  await expect(button('Save for this chat')).toBeEnabled();if(initial==='empty'){await expect(page.getByText('This chat inherits workspace write defaults.',{exact:true})).toBeVisible();await expect(button('Return to workspace defaults')).toBeDisabled()}else{await expect(page.getByRole('region',{name:'Workspace defaults preview'})).toContainText('/fixture/wider');await button('Return to workspace defaults').click();assert.deepEqual((await last('permissions.reset')).args,{sessionId:'inert-chat38-b',scope:'session',expectedRevision:'r1'});await expect(button('Return to workspace defaults')).toBeDisabled()}
 });
 for(const result of ['ready','refuse','unknown'])await check('A-files-save-'+result,'Chat file save exact CAS; failure retains draft, no replay; success requires coherent completion.',async()=>{
  await mount({page:'chat-write-files',...(result==='ready'?{}:{[result]:'permissions.save'})});await open('File restrictions when asking for permission');await label('Allowed folders (one per line)').fill('/fixture/changed');await button('Save for this chat').click();assert.deepEqual((await last('permissions.save')).args,{sessionId:'inert-chat38-b',scope:'session',expectedRevision:'r1',allowed:['/fixture/changed'],denied:[]});if(result==='ready')await expect(page.getByText('Chat write overrides saved.',{exact:true})).toBeVisible();else{await expect(page.getByRole('alert')).toContainText(result==='refuse'?'refused':'not confirmed');await expect(button('Save for this chat')).toBeDisabled()}await expect(label('Allowed folders (one per line)')).toHaveValue('/fixture/changed');
 });
 await check('C-usage-limits','Mounted Context usage/read/update, unknown measurement and below-previous-input warning without standalone runtime claim.',async()=>{
  await mount({page:'chat-context',session:{nextMessageImpact:{inputTokens:5000}}});await button('Refresh usage').click();await expect(page.getByText(/Unknown context characters/)).toBeVisible();await button('Load limits').click();for(const n of [-1,1]){await label('Maximum model turns (−1 for unlimited)').fill(String(n));await button('Update limits').click();assert.equal((await last('runtime.control')).args.args.maxIterations,n)}for(const n of [4096,1]){await label('Context token budget').fill(String(n));await expect(page.locator('[data-next-message-impact="budget"]')).toContainText('This limit is smaller than the last request');await button('Update limits').click();assert.equal((await last('runtime.control')).args.args.contextTokens,n)}
 });
 for(const native of ['supported','unsupported','incomplete-count'])await check('C-native-'+native,'Provider support and unknown previous outcome have truthful mounted labels; no model request.',async()=>{
  await mount({page:'chat-context',native});await button('Check provider support').click();if(native==='supported'){await expect(page.getByText(/Live account access and request compatibility are not verified/)).toBeVisible();await expect(button('Compact provider context')).toBeEnabled()}else{await expect(button('Compact provider context')).toBeDisabled();if(native==='incomplete-count')await expect(page.getByRole('alert')).toContainText('unknown')}
 });
 await check('C-compact-clear','Compact/clear only inert intent; clear requires local checkbox, active work blocks both.',async()=>{
  await mount({page:'chat-context',native:'supported',refuse:'runtime.control'});await expect(button('Clear context')).toBeDisabled();await label('I want to clear the active model context.').check();await button('Clear context').click();assert.equal((await last('runtime.control')).args.operation,'context.clear');await page.evaluate(()=>window.patchSession({status:'working'}));await expect(button('Clear context')).toBeDisabled();
 });
 for(const status of ['offered','unsupported','unknown','unconfirmed-calls','already-allowed','stale-offer','displaced-command'])await check('C-allowance-'+status,'Only exact correlated offer/revision permits integer 1..2 local choice; no actual Send/grant.',async()=>{
  await mount({page:'chat-context',allowance:true,allowanceStatus:status,staleOffer:status==='stale-offer',displaced:status==='displaced-command'});const choose=button('Use allowance on next Send');if(status!=='offered'){const messages={unsupported:'does not support recovery',unknown:'unknown outcome','unconfirmed-calls':'unconfirmed result','already-allowed':'already has a one-time allowance','stale-offer':'changed since the allowance was offered','displaced-command':'not confirmed'};await expect(page.getByRole('region',{name:'Preparation allowance'})).toContainText(messages[status]);await expect(choose).toHaveCount(0);return}const input=page.getByRole('spinbutton',{name:'Maximum additional calls (1–2)'});for(const n of [0,3,1.5]){await input.fill(String(n));await expect(choose).toBeDisabled()}for(const n of [1,2]){await input.fill(String(n));await choose.click();assert.deepEqual((await last('allowance-local-choice')).args,{offerId:'offer-b',expectedInterruptionRevision:4,additionalCalls:n})}assert.equal((await calls()).filter(c=>c.name==='runtime.control'&&c.args.operation==='context.recovery.status').length,1);await page.evaluate(()=>window.patchSession({pendingModelSelection:{model:'changed'}}));await expect(choose).toHaveCount(0);
 });
 await check('D-screen-sharing-route','Current Advanced destination is Screen sharing, not a retired native controller or Computers chooser.',async()=>{
  await mount({page:'chat-advanced'});
  await page.getByRole('button',{name:/^Screen sharing\s*Share a window for guidance without computer control$/}).press('Enter');
  assert.equal((await last('route')).args.page,'chat-computer');
  await expect(button('Check desktop and browser setup')).toHaveCount(0);
  await expect(page.getByRole('textbox',{name:'Website address'})).toHaveCount(0);
  await expect(label('Unsent local text')).toHaveValue('Private synthetic draft');
  assert.ok((await calls()).every(c=>c.name==='route'));
 });
 for(const category of ['context_measurement','authentication','provider_selection','context_compaction'])await check('E-routes-'+category,'Failure offers exact per-chat next route/callback, technical disclosure and private draft retained.',async()=>{
  await mount({session:{status:'error',failure:{category,retryable:true,summary:'Synthetic problem',guidance:'Synthetic next step',code:category==='provider_selection'?'transition_intent_required':'synthetic'}}},'error');if(category==='context_measurement'){await button('Write a new message').click();assert.equal((await last('write-new-message')).args.sessionId,'inert-chat38-b')}else if(category==='authentication'){await button('AI connections').click();assert.ok((await last('view.update')).args.patch.settingsExpanded.includes('ai-connections'))}else if(category==='provider_selection'){await button('Choose connection and model').click();assert.equal((await last('view.update')).args.patch.panel,'chat-models')}await open('Details & reporting');await button('Technical details').click();assert.equal((await last('view.update')).args.patch.panel,'chat-error');await expect(label('Unsent local text')).toHaveValue('Private synthetic draft');
 });
 for(const effect of ['unknown','saved_not_mounted','none'])await check('E-config-'+effect,'Exact original configuration status and passive check remain held; acceptance never mounted completion.',async()=>{
  await mount({effect,session:{pendingConfiguration:{operationId:'op-b',revision:3,phase:'error'}}},'config');await expect(button('Check saved outcome')).toBeEnabled();await expect(button('Resume original change')).toBeDisabled();await button('Check saved outcome').click();assert.deepEqual((await last('configuration.operation.reconcile')).args,{sessionId:'inert-chat38-b',operationId:'op-b',expectedRevision:3});await expect(page.getByText('Changes are applied to the loaded session.',{exact:true})).toHaveCount(0);assert.equal((await calls()).some(c=>c.name==='configuration.operation.resume'),false);
 });
 for(const result of ['refuse','unknown','foreign'])await check('E-config-'+result,'Unconfirmed/refused/foreign read cannot enable original effect controls.',async()=>{
  await mount({...(result==='foreign'?{foreign:true}:{[result]:'configuration.operation.read'}),session:{pendingConfiguration:{operationId:'op-b',revision:3,phase:'error'}}},'config');await expect(page.getByText(/Status could not be confirmed/)).toBeVisible();await expect(button('Check saved outcome')).toBeDisabled();await expect(button('Resume original change')).toBeDisabled();
 });
 for(const result of ['refuse','unknown'])await check('E-copy-'+result,'Only synthetic recoverable original; refused/unconfirmed copy retains original failure and draft, no success.',async()=>{
  await mount({[result]:'session.recover',session:{status:'error',failure:{category:'context_limit',summary:'Synthetic context limit'}}},'error');await button('Create recovery copy').click();await expect(page.getByText('Synthetic context limit',{exact:false}).first()).toBeVisible();await expect(page.getByRole('alert').last()).toContainText(result==='refuse'?'Could not create':'not confirmed');assert.equal((await calls()).filter(c=>c.name==='session.recover').length,1);await expect(label('Unsent local text')).toHaveValue('Private synthetic draft');await page.evaluate(()=>window.patchSession({status:'working'}));await expect(button('Create recovery copy')).toBeDisabled();
 });
 for(const blocked of ['upload','active-call','private-draft'])await check('E-reload-'+blocked,'Injected owned reload boundary reason disables reload; no full-App reason derivation claim.',async()=>{
  await mount({blocked},'reload');await expect(button('Reload now')).toBeDisabled();await expect(page.getByText(blocked,{exact:true})).toBeVisible();await expect(page.getByText('Reconnecting to Amplifier…',{exact:true})).toBeVisible();assert.equal((await calls()).some(c=>c.name==='reload-forbidden'),false);
 });
 await check('M-history-ready','Successful synthetic correction uses exact revision, clears editor and re-lists current view.',async()=>{
  await mount();await button('Inspect saved memory').click();await button('Inspect or correct').click();await label('Memory note').fill('Corrected café');await button('Save correction').click();assert.deepEqual((await last('memory.update')).args,{sessionId:'inert-chat38-b',id:'note-b',expectedRevision:2,allScopes:false,text:'Corrected café'});await expect(label('Memory note')).toHaveValue('');assert.equal((await last('memory.list')).args.scope,'available');
 });
 await check('M-hidden-search','Late departed-chat search cannot replace current owner results or private input.',async()=>{
  await mount({hold:'recall.search'});await open('Find past work');await label('Search conversations, tasks and outputs').fill('café 決定 😀');await button('Search past work').click();await page.evaluate(()=>window.patchSession({id:'new-search-owner'}));await page.evaluate(()=>window.release());await expect(button('Read source')).toHaveCount(0);await expect(label('Unsent local text')).toHaveValue('Private synthetic draft');
 });
 await check('P-no-selection','No selected chat cannot expose project writes or invent a workspace.',async()=>{
  await mount({page:'chat-files'});await page.evaluate(()=>window.selectNone());await expect(page.getByText('Select a chat to see its information and options.',{exact:true})).toBeVisible();await expect(button('Save permissions')).toHaveCount(0);assert.equal((await calls()).some(c=>c.name==='permissions.save'),false);
 });
 for(const stage of ['get','set'])await check('A-external-refused-'+stage,'External Access supports its explicit page but refused scope request does not save/grant or show success.',async()=>{
  await mount({page:'chat-write-files',session:{externalAgent:{id:'synthetic-agent',label:'Synthetic agent'}},refuse:'access.'+stage});if(stage==='set'){await page.getByRole('combobox',{name:'Access mode',exact:true}).selectOption('full');await button('Save access preference').click()}await expect(page.getByRole('alert')).toContainText('refused access.'+stage);await expect(button('Save access preference')).toBeDisabled();assert.equal((await calls()).filter(c=>c.name==='access.set').length,stage==='set'?1:0);await expect(page.getByText(/Access preference saved/)).toHaveCount(0);
 });
 await check('C-usage-partial','Partial telemetry is distinct from a complete count; context measurement unavailable, not zero.',async()=>{
  await mount({page:'chat-context',usage:'partial'});await button('Refresh usage').click();await expect(page.getByText('3 tokens',{exact:true})).toBeVisible();await expect(page.getByText(/Unknown context characters/)).toBeVisible();await expect(page.getByText('0 context characters.',{exact:true})).toHaveCount(0);
 });
 for(const operation of ['budget.get','budget.set','native.status','native.compact','context.clear'])await check('C-refused-'+operation,'Mounted operation refusal is visible and preserves local fields; only exact inert operation is recorded.',async()=>{
  await mount({page:'chat-context',native:'supported'});if(operation==='native.compact'){await button('Check provider support').click();await expect(button('Compact provider context')).toBeEnabled();await expect(page.getByText(/Compaction makes a model request/)).toBeVisible()}if(operation==='budget.set')await label('Maximum model turns (−1 for unlimited)').fill('1');if(operation==='context.clear')await label('I want to clear the active model context.').check();await page.evaluate(()=>window.setOption('refuse','runtime.control'));const names={'budget.get':'Load limits','budget.set':'Update limits','native.status':'Check provider support','native.compact':'Compact provider context','context.clear':'Clear context'};await button(names[operation]).click();assert.equal((await last('runtime.control')).args.operation,operation);await expect(page.getByRole('alert')).toContainText('Synthetic refused runtime.control');if(operation==='budget.set')await expect(label('Maximum model turns (−1 for unlimited)')).toHaveValue('1');
 });
 await check('E-config-source-change','Departed original operation read cannot enable new chat or show old operation.',async()=>{
  await mount({hold:'configuration.operation.read',session:{pendingConfiguration:{operationId:'old-operation',revision:3,phase:'error'}}},'config');await expect(page.getByText('Reading retained status…',{exact:true})).toBeVisible();await page.evaluate(()=>window.setOption('hold',null));await page.evaluate(()=>window.patchSession({id:'new-config-owner',pendingConfiguration:{operationId:'new-operation',revision:3,phase:'error'}}));await expect(button('Check saved outcome')).toBeEnabled();await page.evaluate(()=>window.release());await open('Operation details');await expect(page.getByText('new-operation',{exact:true})).toBeVisible();await expect(page.getByText('old-operation',{exact:true})).toHaveCount(0);assert.equal((await calls()).some(c=>c.name==='configuration.operation.resume'),false);
 });
 await check('E-routes-report-preparation','Summary-paused entry routes preparation; report routes local editor without delivery, unsupported copy hidden.',async()=>{
  await mount({session:{status:'error',failure:{category:'context_measurement',code:'summary_work_paused',inputId:'input-b',generationId:'generation-b',summary:'Synthetic preparation paused'}}},'error');await button('Review preparation').click();assert.equal((await last('view.update')).args.patch.panel,'chat-context');await open('Details & reporting');await button('Report a problem').click();const patch=(await last('view.update')).args.patch;assert.equal(patch.panel,'feedback');assert.deepEqual(patch.feedbackDraft.failureContext,{sessionId:'inert-chat38-b',inputId:'input-b',generationId:'generation-b'});await expect(button('Create recovery copy')).toHaveCount(0);assert.equal((await calls()).some(c=>c.name==='feedback.submit'),false);
 });
 for(const refused of [false,true])await check('M-attributed-source-'+(refused?'refused':'ready'),'Attributed note provenance uses memory.source branch, exact note ID and verified source or visible refusal.',async()=>{
  await mount({attributed:true,...(refused?{refuse:'memory.source'}:{})});await label('Memory note').fill('Unfinished attributed review');await button('Inspect saved memory').click();await expect(page.getByText('Synthetic attributed decision',{exact:true})).toBeVisible();await button('Read original source').click();assert.deepEqual((await last('memory.source')).args,{sessionId:'inert-chat38-b',id:'note-b'});assert.equal((await calls()).some(c=>c.name==='recall.read'),false);if(refused){await expect(page.getByRole('alert')).toContainText('not accepted');await expect(page.getByRole('heading',{name:'Source verified for this read'})).toHaveCount(0)}else{await expect(page.getByText('Attributed human decision café',{exact:true})).toBeVisible();await expect(page.getByText(/record evidence-b/)).toBeVisible()}await expect(label('Memory note')).toHaveValue('Unfinished attributed review');
 });
 for(const phase of ['queued','applying'])await check('E-config-phase-'+phase,'Original queued/applying status is not mounted completion; only passive original read.',async()=>{
  await mount({phase,effect:phase==='queued'?'none':'saved_not_mounted',session:{pendingConfiguration:{operationId:'op-b',revision:3,phase}}},'config');await expect(page.getByText(phase==='queued'?'The settings change is queued and is not mounted yet.':'Confirming the saved change in the loaded session. No settings write is repeated.',{exact:true})).toBeVisible();await expect(page.getByText('Changes are applied to the loaded session.',{exact:true})).toHaveCount(0);assert.deepEqual((await calls()).map(c=>c.name),['configuration.operation.read']);
 });
 for(const scope of ['task','workspace','all'])await check('M-source-search-scope-'+scope,'Search result/reference and Read more retain exact source scope even after the picker changes.',async()=>{
  const sourceSessionId=scope==='task'?'inert-chat38-b':scope==='all'?'source-cross-b':'source-b';
  await mount();await open('Find past work');await label('Search scope').selectOption(scope);await label('Search conversations, tasks and outputs').fill('café 決定 😀');await button('Search past work').click();await expect(button('Read source')).toBeVisible();await label('Search scope').selectOption(scope==='all'?'task':'all');await button('Read source').click();await expect(page.getByRole('heading',{name:'Source verified for this read'})).toBeVisible();assert.deepEqual((await last('recall.read')).args,{sessionId:'inert-chat38-b',sourceSessionId,messageId:'message-1',sourceRevision:'source-r1',scope});await label('Search scope').selectOption(scope==='workspace'?'task':'workspace');await button('Read more').click();assert.deepEqual((await last('recall.read')).args,{sessionId:'inert-chat38-b',sourceSessionId,messageId:'message-1',sourceRevision:'source-r1',scope,offset:1});await expect(page.locator('pre')).toHaveText('Verified café source continued source');
 });
 assert.deepEqual(report.forbidden,[]);
}finally{
 if(page){await page.evaluate(()=>window.unmount()).catch(()=>{});await page.close();report.closure.page=true}
 if(context){await context.close();report.closure.context=true}
 if(browser){await browser.close();report.closure.browser=true}
 await new Promise(done=>server.close(done));report.closure.httpServer=true;
 await writeFile(out+'/result.json',JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({report:out+'/result.json',passed:report.cases.filter(c=>c.status==='passed').length,failed:report.cases.filter(c=>c.status==='failed').length,pageErrors:report.pageErrors.length,forbidden:report.forbidden.length,closure:report.closure}));
}
