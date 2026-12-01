// Frozen package E finite consumer classes; production components, inert actions.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {build,stop} from 'esbuild';
import {chromium,expect} from '@playwright/test';
const output=resolve(process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/chat38-model-new');
await mkdir(output,{recursive:true});
// The resource-constrained lane may compile in a separate Node process which
// has exited before this browser process starts.
const script=process.env.CHAT38_PRECOMPILED
 ?await readFile(process.env.CHAT38_PRECOMPILED,'utf8')
 :(await build({entryPoints:['tests/fixtures/chat38-model-new.jsx'],bundle:true,write:false,format:'iife',platform:'browser',resolveExtensions:['.js','.jsx','.json'],loader:{'.css':'empty'}})).outputFiles[0].text;
stop();
const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/fixture.js'?'application/javascript':'text/html');res.end(req.url==='/fixture.js'?script:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><main id="amp-one"></main><script src="/fixture.js"></script>')});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const report={kind:'chat38-E-production-components-inert',cases:[],pageErrors:[],requests:[],closure:{},limits:['No actual host/provider/model/external agent; literal synthetic data only.','Unstyled production-component DOM is not whole-screen reflow/appearance/native AT or representative-human acceptance.','No browser persistence/remount integration claim.']};
const selectedCases=process.env.CHAT38_CASES?.split(',');
const selection={instance:'one',model:'Alpha'};
const models=[{id:'Alpha',name:'Alpha',pricing:{currency:'USD',input_per_million:1,output_per_million:2,cache_read_per_million:0.1}},{id:'Beta',name:'Beta'}];
function modelState(){return {configurationRevision:3,view:{composerModel:{open:true,sessionId:'chat',...selection}},modelCatalogs:{'account-one':{sharedCatalogKey:'account-one',phase:'ready',models}},runtimeControl:{chat:{'configuration.catalog':{configurationRevision:3,nextMessageRevision:7,providers:[{id:'one',sharedCatalogKey:'account-one',displayName:'Personal',info:{defaults:{model:'Alpha'}}},{id:'off',displayName:'Disabled connection',config:{chat_enabled:false}}],effective:selection,selection}}}}}
const session={id:'chat',status:'idle',bundle:'work',nextMessageRevision:7,selection};
let browser,page;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage',...(process.env.DTU_CHROMIUM_SINGLE_PROCESS?['--no-zygote','--single-process','--disable-gpu']:[])]});
 page=await browser.newPage({viewport:{width:1440,height:1000}});page.on('pageerror',error=>report.pageErrors.push(error.message));
 await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===`http://127.0.0.1:${server.address().port}`&&!u.pathname.startsWith('/api/'))return route.continue();report.requests.push(u.href);return route.abort('blockedbyclient')});
 await page.goto(`http://127.0.0.1:${server.address().port}`);await page.waitForFunction(()=>window.fixtureReady);
 async function mount(kind,config={}){const generation=await page.evaluate(({kind,config})=>window.mount(kind,config),{kind,config});await page.waitForFunction(generation=>window.mountedGeneration===generation,generation);await expect(page.locator('#outside')).toBeVisible()}
 const calls=()=>page.evaluate(()=>window.calls);
 const commits=async()=> (await calls()).filter(row=>row.name==='model.commit');
 async function check(id,inputs,run){if(selectedCases&&!selectedCases.includes(id))return;const row={id,inputs,status:'running',expected:'See frozen plan.json and literal assertions; inert production consumer only.'};report.cases.push(row);try{await run();row.status='PASS';row.observed={assertionsCompleted:true,intents:await calls()}}catch(error){row.status='FAIL';row.error=error.stack;throw error}}
 await check('N01',['Summarize a file','Draft an email','Organize my notes'],async()=>{
  const prompts=['Summarize the file I attach. Highlight the main points, decisions, and next steps. If I have not attached a file yet, ask me for it.','Help me draft an email. Ask me who it is for, what I want to say, and the tone I would like.','Help me organize my notes into a summary and action list. Ask me to paste or attach my notes, and keep any missing owners or dates marked as unknown.'];
  for(const [i,name] of ['Summarize a file','Draft an email','Organize my notes'].entries()){
   await mount('starter');await page.getByRole('button',{name:new RegExp('^'+name)}).click();await expect(page.getByLabel('Synthetic editable draft')).toHaveValue(prompts[i]);await expect(page.getByRole('button',{name:/^Summarize a file/})).toHaveCount(0);
   await page.getByLabel('Synthetic editable draft').fill('Private edited résumé 模型');assert.equal((await calls()).length,0);
  }
 });
 await check('N05',['workspace loading/empty/refused','managed/existing choice'],async()=>{
  const initial={view:{newSessionDraft:{workspace:'/synthetic/original',location:{kind:'workspace'},title:'Private title',bundle:'work',selection:{instance:'one',model:'Alpha'}}}};
  await mount('workspace',{initial,options:{listMode:'hold'}});await expect(page.getByText('Finding workspaces…',{exact:true})).toBeVisible();await page.waitForFunction(()=>typeof window.resolveList==='function');await page.evaluate(()=>window.resolveList({accepted:true,result:{items:[],nextOffset:null,total:0}}));await expect(page.getByText('No workspaces yet. Create one or use an existing folder below.',{exact:true})).toBeVisible();
  await mount('workspace',{initial,options:{listMode:'refused'}});await expect(page.getByRole('alert')).toContainText('Synthetic workspaces unavailable');await page.evaluate(()=>window.listMode='ready');await page.getByRole('button',{name:'Try again',exact:true}).click();const existing=page.getByRole('button',{name:'Reports · /synthetic/reports',exact:true});await expect(existing).toBeVisible();
  const managed=page.getByRole('button',{name:/^No workspace/});await managed.focus();await page.keyboard.press('Space');await expect(managed).toHaveAttribute('aria-pressed','true');await existing.focus();await page.keyboard.press('Enter');await expect(existing).toHaveAttribute('aria-pressed','true');
  assert.deepEqual((await calls()).filter(x=>x.name==='workspace.choose').map(x=>x.args),[{workspace:'',location:{kind:'managed'}},{workspace:'/synthetic/reports',location:{kind:'workspace'}}]);await page.evaluate(()=>window.viewMode='refused');await managed.click();await expect(page.getByRole('alert')).toContainText('Synthetic choice refused');const draft=(await page.evaluate(()=>window.snapshot())).state.view.newSessionDraft;assert.equal(draft.workspace,'/synthetic/reports');assert.equal(draft.title,'Private title');assert.equal(draft.bundle,'work');assert.deepEqual(draft.selection,selection);
  // This picker deliberately replaces its result list with the local error.
  // The saved draft is the retained authority; explicit Retry restores rows.
  await page.getByRole('button',{name:'Try again',exact:true}).click();await expect(existing).toHaveAttribute('aria-pressed','true');assert.equal((await calls()).some(x=>!['workspace.list','workspace.choose'].includes(x.name)),false);
 });
 await check('M01',['queued','working','ready-empty','error-with-message','error-without-message','unsupported'],async()=>{
  for(const variant of ['queued','working','ready-empty','error-with-message','error-without-message','unsupported']){
   const entry={sharedCatalogKey:'one',phase:variant.startsWith('error')?'error':variant==='ready-empty'||variant==='unsupported'?'ready':variant,models:[],...(variant==='error-with-message'?{error:'Synthetic list failed'}:{}),...(variant==='unsupported'?{supported:false}:{})};
   await mount('select',{initial:{view:{}},entry});
   if(['queued','working'].includes(variant)){await expect(page.getByText('Loading provider models…',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Enter an exact model ID'})).toBeVisible()}
   else {await expect(page.getByRole('textbox',{name:'Conversation model',exact:true})).toBeVisible();if(variant==='ready-empty')await expect(page.getByText('This connection returned no models.',{exact:true})).toBeVisible();if(variant==='unsupported')await expect(page.getByText('This connection does not supply verified model discovery.',{exact:true})).toBeVisible();if(variant==='error-with-message')await expect(page.getByText('Synthetic list failed',{exact:true})).toBeVisible();if(variant==='error-without-message')await expect(page.getByText('Model list unavailable. Enter a model ID or refresh this connection.',{exact:true})).toBeVisible()}
   assert.equal((await commits()).length,0);
  }
 });
 await check('M02',['ready','configured','static','simulated','saved missing'],async()=>{
  for(const provenance of [null,'configured','static','simulated']){
   await mount('select',{initial:{view:{}},entry:{phase:'ready',models,...(provenance?{provenance}:{})},options:{value:'Missing saved'}});
   assert.deepEqual(await page.locator('select option').evaluateAll(nodes=>nodes.map(n=>n.value)),['','Alpha','Beta']);await expect(page.getByText(/^Saved selection: Missing saved/)).toBeVisible();
   if(provenance)await expect(page.locator('[data-model-origin]')).toHaveAttribute('data-model-origin',provenance);
   assert.equal((await commits()).length,0);
  }
 });
 await check('M03',['unlisted/模型-ID','Enter','blur','empty','replacement source'],async()=>{
  await mount('select',{initial:{view:{}},entry:{sharedCatalogKey:'one',phase:'ready',models}});await page.getByRole('button',{name:'Enter an exact model ID'}).click();
  const input=page.getByRole('textbox',{name:'Conversation model',exact:true});await input.fill('  unlisted/模型-ID  ');await input.press('Enter');assert.deepEqual((await commits()).map(x=>x.args.model),['unlisted/模型-ID']);await page.locator('#outside').click();assert.equal((await commits()).length,1);
  await input.fill('blur-ID');await page.locator('#outside').click();assert.deepEqual((await commits()).map(x=>x.args.model),['unlisted/模型-ID','blur-ID']);
  await input.fill('  ');await page.locator('#outside').click();assert.equal((await commits()).length,2);assert.equal((await calls()).some(row=>row.name==='form.submit'),false);
 });
 await check('M04',['stale=true loadedAt=1700000000','refresh','other source'],async()=>{
  await mount('select',{initial:{view:{}},entry:{sharedCatalogKey:'one',phase:'ready',models,stale:true,loadedAt:1700000000},options:{value:'Missing saved'}});
  await expect(page.getByText('Model list is stale. Refresh to check this connection.',{exact:true})).toBeVisible();await expect(page.getByText(/^Last successful refresh:/)).toBeVisible();await page.getByRole('button',{name:'Enter an exact model ID'}).click();
  await page.evaluate(models=>window.entry({sharedCatalogKey:'one',phase:'ready',models}),models);await expect(page.getByRole('textbox',{name:'Conversation model',exact:true})).toHaveValue('Missing saved');
  await page.evaluate(models=>window.entry({sharedCatalogKey:'other',phase:'ready',models}),models);await expect(page.getByRole('textbox',{name:'Conversation model',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'Enter an exact model ID'})).toBeVisible();assert.equal((await commits()).length,0);
 });
 await check('M05',['fixed','tiered 200000','unavailable'],async()=>{
  const tiered={id:'Tiered',pricing_details:{version:1,kind:'tiered',currency:'USD',unit:'per_million_tokens',basis:'standard_global',threshold_tokens:200000,threshold_basis:'input_tokens+cache_read_input_tokens+cache_creation_input_tokens',tiers:[{up_to:200000,rates:{input:'1',output:'2'}},{above:200000,rates:{input:'3',output:'4'}}],modifiers:{batch:'0.5'}}};
  await mount('select',{initial:{view:{}},entry:{phase:'ready',models:[...models,tiered]},options:{value:'Alpha'}});
  const announcement=page.locator('[data-part=model-pricing-announcement]');await expect(announcement).toHaveAttribute('aria-live','polite');await expect(announcement).toContainText('Listed price for Alpha');await expect(announcement).toContainText('$1');await announcement.getByText('Cache rates and modifiers',{exact:true}).click();await expect(announcement).toContainText('$0.1');
  await page.getByRole('combobox',{name:'Conversation model',exact:true}).selectOption('Tiered');await expect(announcement).toContainText('Above 200,000 prompt tokens');await announcement.getByText('Cache rates and modifiers',{exact:true}).click();await expect(announcement).toContainText('×0.5');
  await page.getByRole('combobox',{name:'Conversation model',exact:true}).selectOption('Beta');await expect(announcement).toHaveText('Pricing unavailable for the selected model.');
 });
 await check('M06',['disabled','chat disabled','missing saved connection'],async()=>{
  await mount('select',{initial:{view:{}},entry:{phase:'ready',models},options:{disabled:true}});await expect(page.getByRole('combobox',{name:'Conversation model',exact:true})).toBeDisabled();
  await mount('model',{initial:modelState(),session});await expect(page.locator('#chat-provider option[value=off]')).toBeDisabled();assert.equal((await calls()).some(x=>x.name==='conversation.configure'),false);
  const missing={...session,selection:{instance:'missing',model:'Saved model'}};await mount('model',{initial:modelState(),session:missing});await expect(page.getByText('Saved connection missing is not available in this configuration scope.',{exact:true})).toBeVisible();await expect(page.locator('#chat-provider')).toHaveValue('');
 });
 await check('M07',['stale revision7->8','valid own ACK','unknown'],async()=>{
  await mount('model',{initial:modelState(),session});await page.getByRole('button',{name:'Enter an exact model ID',exact:true}).click();await page.locator('#chat-model').fill('Beta');await page.evaluate(()=>{window.configureMode='refused';window.session({nextMessageRevision:8})});await page.locator('#outside').click();
  await expect(page.getByText('Synthetic stale revision; review current settings',{exact:true})).toBeVisible();await expect(page.locator('#chat-model')).toHaveValue('Beta');assert.equal((await calls()).find(x=>x.name==='conversation.configure').args.expectedRevision,7);
  await mount('model',{initial:modelState(),session});await page.locator('#chat-model').selectOption('Beta');await page.locator('#chat-model').selectOption('Alpha');assert.deepEqual((await calls()).filter(x=>x.name==='conversation.configure').map(x=>x.args.expectedRevision),[7,8]);
  await page.evaluate(()=>window.configureMode='unknown');await page.locator('#chat-model').selectOption('Beta');await expect(page.getByText('Synthetic configuration result unconfirmed',{exact:true})).toBeVisible();await expect(page.locator('#chat-model')).toHaveValue('Beta');assert.equal((await calls()).some(x=>['conversation.send','session.create'].includes(x.name)),false);
 });
 await check('M08',['refresh exact current connection','Manage connections','return'],async()=>{
  await mount('model',{initial:modelState(),session});await page.getByRole('button',{name:'Refresh this connection',exact:true}).click();assert.deepEqual((await calls()).filter(x=>x.name==='runtime.control').at(-1).args,{sessionId:'chat',operation:'configuration.catalog',args:{refresh:true,instance:'one'}});
  await page.getByRole('button',{name:'Manage connections',exact:true}).click();assert.equal((await page.evaluate(()=>window.snapshot())).state.view.panel,'settings');await page.evaluate(()=>window.patch({view:{composerModel:{open:true,sessionId:'chat',instance:'one',model:'Alpha'}}}));await expect(page.locator('#chat-model')).toHaveValue('Alpha');assert.equal((await calls()).some(x=>x.name==='conversation.configure'),false);
 });
 const bundleState=()=>({view:{composerBundle:{open:true,sessionId:'chat',bundle:'research'}},registeredBundles:[{value:'work',label:'Work'},{value:'research',label:'Research'}]});
 const bundleSession=()=>({...session,bundlePreview:{bundle:'research',previewId:'preview-7',baseline:'runtime',modelCompatible:true,changes:{tools:{added:['inspect'],removed:['old']},agents:{added:[],removed:[]},hooks:{added:['events'],removed:[]},providers:{added:['two'],removed:['one']},orchestrator:{before:'loop-old',after:'loop-new'},context:{before:'context-old',after:'context-new'}},appCapabilities:['files.read']},nextMessageImpact:{inputTokens:1000,toolChangesInvalidatePrefix:true}});
 await check('B01',['retained/runtime projection','saved fresh preview changes empty'],async()=>{
  await mount('bundle',{initial:bundleState(),session:bundleSession()});const changes=page.getByLabel('Bundle changes');await expect(changes).toContainText('Add: inspect');await expect(changes).toContainText('loop-old → loop-new');await expect(changes).toContainText('context-old → context-new');await expect(changes).toContainText('Add: events');await expect(changes).toContainText('Add: two');await page.getByText('Added app capabilities (1)',{exact:true}).click();await expect(page.getByText('files.read',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Preview changes',exact:true}).click();assert.deepEqual((await calls()).find(x=>x.name==='bundle.preview').args,{sessionId:'chat',bundle:'research'});await expect(changes).not.toContainText('Add: inspect');await expect(changes).not.toContainText('loop-old');const snapshot=await page.evaluate(()=>window.snapshot());assert.equal(snapshot.session.bundlePreview.baseline,'saved');assert.deepEqual(snapshot.session.bundlePreview.changes,{});assert.equal((await calls()).some(x=>['conversation.configure','bundle.fork'].includes(x.name)),false);
 });
 await check('B02',['working','stale7->8','refused','unknown'],async()=>{
  await mount('bundle',{initial:bundleState(),session:bundleSession(),working:true});await expect(page.getByRole('button',{name:'Fork with this bundle',exact:true})).toBeDisabled();await expect(page.getByRole('button',{name:'Save for Next message',exact:true})).toBeEnabled();await page.evaluate(()=>{window.configureMode='refused';window.session({nextMessageRevision:8})});await page.getByRole('button',{name:'Save for Next message',exact:true}).click();await expect(page.getByRole('alert')).toContainText('Synthetic stale revision');assert.equal((await calls()).find(x=>x.name==='conversation.configure').args.expectedRevision,7);await expect(page.locator('#conversation-bundle')).toHaveValue('research');
  await page.evaluate(()=>window.configureMode='unknown');await page.getByRole('button',{name:'Save for Next message',exact:true}).click();await expect(page.getByRole('alert')).toContainText('unconfirmed');assert.equal((await calls()).filter(x=>x.name==='conversation.configure').length,2);
 });
 await check('B03',['exact fork','close','reopen'],async()=>{
  await mount('bundle',{initial:bundleState(),session:bundleSession()});await page.getByRole('button',{name:'Fork with this bundle',exact:true}).click();assert.deepEqual((await calls()).find(x=>x.name==='bundle.fork').args,{sessionId:'chat',bundle:'research',previewId:'preview-7',resetModel:false});
  await mount('bundle',{initial:bundleState(),session:bundleSession()});await page.getByRole('button',{name:'Close bundle settings',exact:true}).click();await page.getByRole('button',{name:'Conversation bundle',exact:true}).click();await expect(page.locator('#conversation-bundle')).toHaveValue('work');assert.equal((await calls()).some(x=>['bundle.fork','conversation.configure'].includes(x.name)),false);
 });
 // B05 withdrawn: the actual root-bundle producer has no changes.mounts row.
 await check('X01',['loading','empty','refused','retry','draft refused','unknown'],async()=>{
  const initial={client:{hostInstanceId:'host'},view:{newSessionDraft:{workspace:'/synthetic',title:'Private title',selection:{model:'Private model'},externalAgentId:'remote'}}};
  await mount('external',{initial,options:{listMode:'hold'}});await expect(page.getByText('Loading agents…',{exact:true})).toBeVisible();await expect(page.getByRole('combobox',{name:'Agent for new chat',exact:true})).toBeDisabled();await page.evaluate(()=>window.resolveList({accepted:true,result:{agents:[]}}));await expect(page.getByRole('option',{name:'remote — unavailable',exact:true})).toHaveCount(1);await expect(page.getByRole('combobox',{name:'Agent for new chat',exact:true})).toBeEnabled();
  await mount('external',{initial,options:{listMode:'refused',agents:[{id:'remote',label:'Remote assistant'}]}});await expect(page.getByRole('alert')).toContainText('Synthetic agents unavailable');await page.evaluate(()=>window.listMode='ready');await page.getByRole('button',{name:'Retry',exact:true}).click();await expect(page.getByRole('option',{name:'Remote assistant',exact:true})).toHaveCount(1);
  for(const mode of ['refused','unknown']){await page.evaluate(mode=>window.viewMode=mode,mode);await page.getByRole('combobox',{name:'Agent for new chat',exact:true}).selectOption('');await expect(page.getByRole('alert')).toContainText(mode==='refused'?'Synthetic draft change refused':'Synthetic draft change unconfirmed');await expect(page.getByRole('combobox',{name:'Agent for new chat',exact:true})).toHaveValue('remote')}
  const draft=(await page.evaluate(()=>window.snapshot())).state.view.newSessionDraft;assert.equal(draft.title,'Private title');assert.equal(draft.workspace,'/synthetic');assert.equal(draft.selection.model,'Private model');assert.equal((await calls()).some(x=>!['view.update','externalAgents.list'].includes(x.name)),false);
 });
 await check('X02',['remote','second','shared'],async()=>{
  const external={id:'external',externalAgent:{id:'remote',label:'Remote',participants:[{id:'remote',label:'Remote'},{id:'second',label:'Second'}]}};
  await mount('recipients',{initial:{view:{}},session:external,options:{value:'remote'}});const recipient=page.getByRole('combobox',{name:'Message recipient',exact:true});await recipient.selectOption('second');assert.deepEqual((await calls()).at(-1),{name:'recipient.choose',args:{id:'second'}});
  await mount('recipients',{initial:{view:{}},session:external,working:true,options:{value:'remote'}});await expect(recipient).toBeDisabled();
  await mount('recipients',{initial:{view:{}},session:{...external,externalAgent:{...external.externalAgent,participation:'shared'}}});await expect(page.getByText('Everyone in this chat can reply. Address an agent by name when useful.',{exact:true})).toBeVisible();assert.equal((await calls()).length,0);
 });
 const handoff={requestId:'12279488-c236-4ace-a2c2-08c5bb3ed74d',sourceSessionId:'synthetic-source',workspace:'/synthetic/project',title:'Review synthetic findings',text:'Read SYNTHETIC.txt then wait.',bundle:'work',selection,reviewHash:'a'.repeat(64),status:'pending',revision:1,creation:'not_started',delivery:'not_started',targetSessionId:'6c583285-1dd9-4435-a3a8-1770dd6ec24f',message:'Review before creating the chat.'};
 const handoffState=row=>({selectedSessionId:'synthetic-source',handoffs:[row||handoff]});
 const acceptedHandoff={...handoff,status:'accepted',revision:5,creation:'created',delivery:'accepted'};
 await check('H01',['Create and start','creating2','passive Check accepted5'],async()=>{
  await mount('handoff',{initial:handoffState()});const confirm=page.getByRole('button',{name:'Create and start',exact:true});await confirm.focus();await page.keyboard.press('Enter');await expect(confirm).toBeDisabled();assert.deepEqual(await calls(),[{name:'session.handoff.confirm',args:{requestId:handoff.requestId,reviewHash:handoff.reviewHash}}]);await page.evaluate(result=>window.resolveHandoff({accepted:true,result}),{...handoff,status:'creating',revision:2,creation:'pending',message:'Creating the requested chat.'});await expect(page.getByText('Creating the requested chat.',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Open chat',exact:true})).toHaveCount(0);await page.evaluate(result=>{window.handoffMode='ready';window.handoffResponse={accepted:true,result}},acceptedHandoff);await page.getByRole('button',{name:'Check delivery',exact:true}).click();await expect(page.getByRole('region',{name:'New chat requests',exact:true})).toHaveCount(0);assert.deepEqual((await calls()).map(x=>x.name),['session.handoff.confirm','session.handoff.read']);
 });
 await check('H02',['Not now','Space','cancelled revision2'],async()=>{
  await mount('handoff',{initial:handoffState()});await page.getByRole('button',{name:'Not now',exact:true}).focus();await page.keyboard.press('Space');assert.deepEqual(await calls(),[{name:'session.handoff.cancel',args:{requestId:handoff.requestId}}]);await page.evaluate(result=>window.resolveHandoff({accepted:true,result}),{...handoff,status:'cancelled',revision:2,creation:'not_started',delivery:'not_started'});await expect(page.getByRole('region',{name:'New chat requests',exact:true})).toHaveCount(0);
 });
 await check('H03',['unknown confirmation','passive Check','Open exact target'],async()=>{
  await mount('handoff',{initial:handoffState()});await page.evaluate(()=>window.handoffMode='throw');await page.getByRole('button',{name:'Create and start',exact:true}).click();await expect(page.getByRole('alert')).toHaveText('Synthetic handoff connection lost');await expect(page.getByRole('button',{name:'Create and start',exact:true})).toHaveCount(0);
  await page.evaluate(result=>{window.handoffMode='ready';window.handoffResponse={accepted:true,result}},{...acceptedHandoff,status:'unknown',delivery:'unknown',message:'Delivery remains unknown.'});await page.getByRole('button',{name:'Check delivery',exact:true}).click();await expect(page.getByText('Delivery remains unknown.',{exact:true})).toBeVisible();await page.getByRole('button',{name:'Open chat',exact:true}).click();assert.deepEqual((await calls()).map(x=>[x.name,x.args]),[['session.handoff.confirm',{requestId:handoff.requestId,reviewHash:handoff.reviewHash}],['session.handoff.read',{requestId:handoff.requestId}],['session.select',{id:handoff.targetSessionId}]]);
 });
 await check('H04',['read held delivering4','newer failed5','late delivering4'],async()=>{
  const delivering={...handoff,status:'delivering',revision:4,creation:'created',delivery:'pending',message:'Submitting the requested initial brief.'};await mount('handoff',{initial:handoffState(delivering)});await page.getByRole('button',{name:'Check delivery',exact:true}).click();await page.evaluate(row=>window.patch({handoffs:[row]}),{...delivering,revision:5,status:'failed',delivery:'failed',message:'Newer delivery failed.'});await page.evaluate(result=>window.resolveHandoff({accepted:true,result}),delivering);await expect(page.getByText('Newer delivery failed.',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Check delivery',exact:true})).toBeEnabled();assert.equal((await calls()).length,1);
 });
 await check('H05',['wrong request','wrong source','refused read'],async()=>{
  for(const response of [{accepted:false,error:'Synthetic refusal'},{accepted:true,result:{...acceptedHandoff,requestId:'de719b99-9f85-4585-8988-8b5fe2193ed1'}},{accepted:true,result:{...acceptedHandoff,sourceSessionId:'other-source'}}]){
   await mount('handoff',{initial:handoffState()});await page.evaluate(()=>window.handoffMode='throw');await page.getByRole('button',{name:'Create and start',exact:true}).click();await page.evaluate(response=>{window.handoffMode='ready';window.handoffResponse=response},response);await page.getByRole('button',{name:'Check delivery',exact:true}).click();await expect(page.getByRole('alert')).toHaveText('The result could not be confirmed. Check delivery before taking another action.');await expect(page.getByRole('button',{name:'Create and start',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'Open chat',exact:true})).toHaveCount(0);assert.equal((await calls()).length,2);
  }
 });
 assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.requests,[]);
}finally{
 if(page){await page.close();report.closure.page=true}if(browser){await browser.close();report.closure.browser=true}await new Promise(done=>server.close(done));report.closure.server=true;await writeFile(output+'/result.json',JSON.stringify(report,null,2)+'\n');
}
console.log(JSON.stringify({output:output+'/result.json',passed:report.cases.filter(x=>x.status==='PASS').length,failed:report.cases.filter(x=>x.status==='FAIL').length,closure:report.closure}));
