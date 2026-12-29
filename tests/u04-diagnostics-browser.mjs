// Actual DOM/Chromium with production DiagnosticsSettings and an inert,
// effect-refusing peer. No real forwarding, configuration, accounts or provider.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {chromium,expect} from '@playwright/test';
const output=resolve(process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/u04-diagnostics-browser');await mkdir(output,{recursive:true});
const compiled=await build({stdin:{resolveDir:process.cwd(),loader:'jsx',contents:`
 import React from 'react';import {createRoot} from 'react-dom/client';
 import {DiagnosticsSettings} from './src/diagnostics';
 import {stateFor,createInertPeer} from './tests/u04-diagnostics-fixture.mjs';
 const root=createRoot(document.getElementById('amp-one'));let generation=0;
 window.scene=options=>{const peer=createInertPeer(stateFor(options));window.peer=peer;const gen=++generation;
  const render=()=>root.render(<div data-scene-generation={String(gen)}><DiagnosticsSettings key={gen} state={peer.state} act={peer.dispatch}/></div>);
  peer.notify=render;render();return gen;
 };
 window.holdReplacementPage=()=>{
  const peer=window.peer,dispatch=peer.dispatch;
  peer.dispatch=async(name,args)=>{
   if(name!=='diagnostics.records')return dispatch(name,args);
   peer.calls.push({name,args});
   const page={action:name,items:[{id:'replacement-B'}],nextBefore:null};
   window.publishReplacement=()=>{peer.state={...peer.state,diagnostics:{...peer.state.diagnostics,lastResult:structuredClone(page)}};peer.notify()};
   return {accepted:true,result:page};
  };
  peer.notify();
 };
 window.configureMode=mode=>{window.peer.configureResult=mode==='hold'?()=>new Promise(done=>window.releaseConfigure=done):{accepted:mode!=='refuse'}};
 window.project=()=>({state:window.peer.state,calls:window.peer.calls,inbox:window.peer.inbox,exports:window.peer.exports,refused:window.peer.refused});
 window.patchScene=patch=>{Object.assign(window.peer.state.diagnostics,patch);window.peer.notify()};
 window.actionError=error=>{window.peer.state.actionStatus={'diagnostics.records':{phase:'error',error}};window.peer.notify()};
 window.scene();window.fixtureReady=true;
 `},bundle:true,write:false,format:'iife',platform:'browser',resolveExtensions:['.js','.jsx','.json'],loader:{'.css':'empty'}});
const forbidden=[];const server=createServer((req,res)=>{
 if(req.method==='GET'&&req.url==='/fixture.js'){res.setHeader('Content-Type','application/javascript');res.end(compiled.outputFiles[0].text)}
 else if(req.method==='GET'&&req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><main id="amp-one"></main><script src="/fixture.js"></script>')}
 else if(req.url==='/favicon.ico'){res.writeHead(204);res.end()}
 else{forbidden.push({method:req.method,path:req.url});res.writeHead(403);res.end('U04 refuses all HTTP actions')}
});await new Promise(done=>server.listen(0,'127.0.0.1',done));const origin=`http://127.0.0.1:${server.address().port}`;
const report={kind:'U04-inert-production-component-DOM',sourceCommit:process.env.U04_SOURCE_COMMIT||'unprovided',cases:[],pageErrors:[],limits:[
 'Synthetic in-memory peer only: action names and exact args, not actual server enforcement/persistence/forwarding.',
 'Actual Chromium DOM and native inputs at 1440/390; unstyled, no pixel/AT/WCAG/appearance/human acceptance.',
 'Real receiver delivery, Microsoft Entra account, environment secrets and provider capture/new runtime are BLOCKED, not N/A.',
]};let browser,context;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:['--disable-dev-shm-usage']});
 context=await browser.newContext({viewport:{width:1440,height:1000}});await context.route('**/*',async route=>{
  if(new URL(route.request().url()).origin!==origin){forbidden.push({method:route.request().method(),path:'external-origin'});await route.abort()}else await route.continue();
 });const page=await context.newPage();page.on('pageerror',e=>report.pageErrors.push(e.message));await page.goto(origin);await page.waitForFunction(()=>window.fixtureReady);
 const b=name=>page.getByRole('button',{name,exact:true}),field=name=>name==='Authentication'?page.getByRole('combobox',{name:/^Authentication/}):page.getByLabel(name,{exact:true});
 async function scene(options={}){const gen=await page.evaluate(options=>window.scene(options),options);await page.locator(`[data-scene-generation="${gen}"]`).waitFor();await expect(field(options.draft?.destinationId?'Name':'Index days')).toBeVisible()}
 const project=()=>page.evaluate(()=>window.project());
 async function check(id,options,expected,run){const row={id,options,expected,status:'running'};report.cases.push(row);try{row.observed=await run();row.status='passed'}catch(error){row.status='failed';row.error=error.message;throw error}finally{row.producer=await project()}}
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:1000});
  await check(`U04.DOM.numeric.${width}`,{width,values:['0','366','1.5','','1','365','99','100001','100','100000']},'Native invalid values remain private; valid boundaries send numeric patches only',async()=>{
   await scene();
   for(const value of ['0','366','1.5','']){await field('Index days').fill(value);await field('Stream filter').focus();assert.equal((await project()).calls.filter(c=>c.name==='diagnostics.configure').length,0)}
   for(const value of ['1','365']){await field('Index days').fill(value);await field('Index days').press('Enter');await expect.poll(async()=>(await project()).state.diagnostics.config.retentionDays).toBe(Number(value))}
   const before=(await project()).calls.filter(c=>c.name==='diagnostics.configure').length;
   for(const value of ['99','100001']){await field('Maximum indexed records').fill(value);await field('Stream filter').focus();assert.equal((await project()).calls.filter(c=>c.name==='diagnostics.configure').length,before)}
   for(const value of ['100','100000']){await field('Maximum indexed records').fill(value);await field('Index days').focus();await expect.poll(async()=>(await project()).state.diagnostics.config.maxRecords).toBe(Number(value))}
   const calls=(await project()).calls.filter(c=>c.name==='diagnostics.configure');assert.deepEqual(calls.map(c=>c.args),[{patch:{retentionDays:1}},{patch:{retentionDays:365}},{patch:{maxRecords:100}},{patch:{maxRecords:100000}}]);return {patches:calls.map(c=>c.args),invalidNoSaves:true};
  });
  await check(`U04.DOM.capture-source.${width}`,{width},'Capture toggles send isolated patches; source errors remain visible',async()=>{
   await scene({info:{local:{records:null,configurationError:true,storageError:true}}});
   await expect(page.getByText('Local diagnostic storage needs attention. Conversations can continue.',{exact:true})).toBeVisible();
   await expect(page.getByText('The saved diagnostics configuration could not be read. Capture and forwarding are disabled; save reviewed settings to restore them.',{exact:true})).toBeVisible();
   await field('Collect app diagnostics and enable selected forwarding').uncheck();
   await field('Record provider requests and responses for troubleshooting').check();await field('Conversation text (content)').check();
   await expect.poll(async()=>(await project()).calls.filter(c=>c.name==='diagnostics.configure').length).toBe(3);
   const args=(await project()).calls.filter(c=>c.name==='diagnostics.configure').map(c=>c.args);assert.deepEqual(args,[{patch:{enabled:false}},{patch:{providerRequests:true}},{patch:{streams:['updates','tools','conversation']}}]);return {args,actualCapture:false};
  });
  await check(`U04.DOM.destination.${width}`,{width,authModes:['static','entra'],wildcard:'/work/project-?'},'Exact reviewed destination, disabled streams, save-before-test and inert receipt',async()=>{
   await scene({draft:{destinationId:'inert'}});await b('Check variable').click();await expect(page.getByText('Environment variable is not set in this inert fixture.',{exact:true})).toBeVisible();
   await expect(field('Session lifecycle')).toBeDisabled();await expect(field('Tool activity')).toBeEnabled();
   await field('Server URL').fill('https://new.invalid');await expect(b('Test connection')).toBeDisabled();
   await field('Authentication').selectOption('entra');await field('Entra resource URI').fill('api://inert');
   await field('Capture from workspace paths').fill('/work/project-?');await field('Include workspace folder paths in remote records').check();await field('Send new selected records to this server').check();
   await b('Save destination').click();await expect(b('Test connection')).toBeEnabled();
   const before=await project();assert.equal(before.inbox.length,0);const saved=before.state.diagnostics.config.destinations[0];assert.equal(saved.authMode,'entra');assert.equal(saved.authResource,'api://inert');assert.equal(saved.workspacePattern,'/work/project-?');assert.equal(saved.enabled,true);assert.equal(saved.includePaths,true);
   await b('Test connection').click();await expect(page.getByText('Inert receiver accepted the synthetic test.',{exact:true})).toBeVisible();assert.deepEqual((await project()).inbox,[{destinationId:'inert',synthetic:true}]);return {saved,inertInbox:1,actualDelivery:false};
  });
  await check(`U04.DOM.refused-preservation.${width}`,{width,retentionDays:21},'Refused numeric draft and explicit retry survive independent destination save',async()=>{
   await scene();await page.evaluate(()=>window.configureMode('refuse'));await field('Index days').fill('21');await field('Stream filter').focus();await expect(b('Retry saving preference')).toBeVisible();
   await page.getByRole('button',{name:/Inert receiverDisabled/}).click();await page.evaluate(()=>window.configureMode('accept'));await b('Save destination').click();await expect(b('Retry saving preference')).toBeVisible();
   assert.equal((await project()).state.view.diagnosticsDraft.config.retentionDays,'21');await b('Retry saving preference').click();
   await expect.poll(async()=>(await project()).state.diagnostics.config.retentionDays).toBe(21);await expect(b('Test connection')).toBeEnabled();return {failedDraftPreserved:true,explicitRetry:true,cleanDraftReconciled:true};
  });
  await check(`U04.DOM.pending-revert.${width}`,{width,from:30,submitted:21,newest:30},'Both intended numeric changes settle in order',async()=>{
   await scene();await page.evaluate(()=>window.configureMode('hold'));await field('Index days').fill('21');await field('Stream filter').focus();await page.waitForFunction(()=>!!window.releaseConfigure);
   await field('Index days').fill('30');await field('Stream filter').focus();await page.evaluate(()=>{window.configureMode('accept');window.releaseConfigure({accepted:true})});
   await expect.poll(async()=>(await project()).calls.filter(c=>c.name==='diagnostics.configure').length).toBe(2);
   await expect.poll(async()=>(await project()).state.diagnostics.config.retentionDays).toBe(30);
   assert.deepEqual((await project()).calls.filter(c=>c.name==='diagnostics.configure').map(c=>c.args),[{patch:{retentionDays:21}},{patch:{retentionDays:30}}]);return {saved:30,queuedExactPatches:2};
  });
  await check(`U04.DOM.records.${width}`,{width,stream:'updat?s',changedStream:'tools',session:'session-b'},'Exact filter/page/export and no mixed old cursor/new filter',async()=>{
   await scene();await field('Stream filter').fill('updat?s');await b('Read records').click();await expect(b('Older records')).toBeEnabled();await b('Export this page').click();assert.deepEqual((await project()).exports[0].map(r=>r.id),[5,3]);
   await field('Stream filter').fill('tools');await field('Session ID (optional)').fill('session-b');await expect(b('Older records')).toBeDisabled();
   await b('Read records').click();await expect(b('Older records')).toHaveCount(0);assert.deepEqual((await project()).state.diagnostics.lastResult.items.map(r=>r.id),[4]);
   await field('Stream filter').fill('updates');await field('Session ID (optional)').fill('');await b('Read records').click();await b('Older records').click();
   await expect(b('Older records')).toHaveCount(0);assert.deepEqual((await project()).state.diagnostics.lastResult.items.map(r=>r.id),[2]);
   await page.evaluate(()=>window.patchScene({lastResult:{action:'diagnostics.records',phase:'error',message:'Read refused in inert fixture'}}));
   await expect(page.getByRole('alert')).toHaveText('Read refused in inert fixture');await expect(b('Export this page')).toHaveCount(0);
   await page.evaluate(()=>{window.patchScene({lastResult:{action:'diagnostics.records',items:[{id:'retained'}],nextBefore:3}});window.actionError('Storage unavailable')});
   await expect(page.getByRole('alert')).toHaveText('Storage unavailable');await expect(page.locator('pre')).toContainText('retained');await expect(b('Export this page')).toHaveCount(0);
   return {exportedIds:[5,3],finalPage:[2],resultAndActionErrorsAnnounced:true};
  });
  await check(`U04.DOM.retry-eligibility.${width}`,{width,failed:2},'Retry exact saved id only, disabled for unsaved destination',async()=>{
   await scene({draft:{destinationId:'inert'},info:{destinations:[{id:'inert',counts:{failed:2}}]}});await expect(b('Retry failed deliveries')).toBeEnabled();await b('Retry failed deliveries').click();
   assert.deepEqual((await project()).calls.at(-1),{name:'diagnostics.retry',args:{id:'inert'}});await field('Server URL').fill('https://edited.invalid');await expect(b('Retry failed deliveries')).toBeDisabled();return {retryExactId:'inert',unsavedRetryDisabled:true,forwarded:0};
  });
  await check(`U04.DOM.export-visible-replacement.${width}`,{width,visible:'page-A',replacement:'replacement-B'},'Export stays unavailable until accepted replacement is rendered',async()=>{
   await scene({info:{lastResult:{action:'diagnostics.records',items:[{id:'visible-A'}],nextBefore:null}}});
   await expect(b('Export this page')).toBeVisible();
   await page.evaluate(()=>window.holdReplacementPage());await b('Read records').click();
   await expect(page.locator('pre')).toContainText('visible-A');
   await expect(b('Export this page')).toHaveCount(0);assert.deepEqual((await project()).exports,[]);
   await page.evaluate(()=>window.publishReplacement());
   await expect(page.locator('pre')).toContainText('replacement-B');await b('Export this page').click();
   assert.deepEqual((await project()).exports,[[{id:'replacement-B'}]]);
   return {oldPageNotExportable:true,replacementRenderedBeforeExport:true,exportedIds:['replacement-B']};
  });
 }
 assert.deepEqual(report.pageErrors,[]);assert.deepEqual(forbidden,[]);await context.close();report.contextClosed=true;
}finally{
 if(browser)await browser.close();report.browserClosed=!!browser;await new Promise(done=>server.close(done));report.serverClosed=true;report.forbidden=forbidden;
 report.finishedAt=new Date().toISOString();await writeFile(output+'/result.json',JSON.stringify(report,null,2)+'\n');
}
console.log(JSON.stringify({output:output+'/result.json',passed:report.cases.filter(c=>c.status==='passed').length,failed:report.cases.filter(c=>c.status==='failed').length,pageErrors:report.pageErrors,forbidden,browserClosed:report.browserClosed,serverClosed:report.serverClosed}));
