// Real DOM / production components, inert effect-refusing peers. This is not
// paired host/runtime, native pixels, physical infrastructure or AT acceptance.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {chromium,expect} from '@playwright/test';

const output=resolve(process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/u06-capacity-browser');
const selectedCase=process.env.U06_BROWSER_CASE;
if(selectedCase)assert.equal(selectedCase,'U06.DOM.execution-crossfield','Only the named I07 crossfield selection is supported; misspelled selection must fail');
await mkdir(output,{recursive:true});
const bundle=await build({
 stdin:{resolveDir:process.cwd(),loader:'jsx',contents:`
 import React from 'react';import {createRoot} from 'react-dom/client';
 import {TestingSettings,MachineResources} from './src/testing-settings';
 import {TestRunnerBackendLimits} from './src/test-runner-backend-limits';
 import {ExecutionLimits} from './src/testing-execution-settings';
 import {TestRunnerSettings} from './src/test-runner-settings';
 import {TaskEnvironments} from './src/workspace-test-environments';
 import {SavedTestStorage} from './src/saved-test-storage';
 import {accepted,capacity,machine,backend,execution,runner,runners,environments,evidence,inertPeer} from './tests/u06-capacity-fixtures.mjs';
 const root=createRoot(document.getElementById('root'));let sequence=0,env=environments(),connections=runners(),pending=[];
 window.peer=inertPeer({
  'testing.sandbox.read':()=>accepted({supported:false,package:{compatible:true},reason:'Inert Sandbox integration unavailable'}),
  'testing.capacity.read':()=>accepted(capacity()),
  'testing.capacity.save':args=>accepted({...capacity(),...args,revision:8}),
  'testing.machine.read':()=>accepted(machine()),
  'testing.machine.save':args=>accepted({...machine(),...args,revision:5}),
  'testing.execution.read':()=>accepted(execution()),
  'testing.execution.save':args=>args.profiles.python?.defaultTimeoutSeconds>300?{accepted:false,error:'Default check time must not exceed maximum check time.'}:accepted({...execution(),...args,revision:6}),
  'testing.runners.read':()=>accepted(connections),
  'testing.runners.register':args=>{connections={...runners(),enrollments:[{id:'original-enrollment',name:args.name,requestId:args.requestId,status:'unknown',detail:'Partial controller setup; original cleanup unknown',canReconcile:true}]};throw Error('Lost connection ACK')},
  'testing.runners.enrollment.reconcile':()=>accepted(connections={...runners(),runners:[runner()]}),
  'testing.runners.enable':args=>accepted(connections={...connections,revision:11,runners:[{...runner(),enabled:args.enabled}]}),
  'testing.runners.machine.read':()=>accepted({supported:false,reason:'No physical observation'}),
  'testing.runners.capacity.read':args=>accepted(backend(args.id)),
  'testing.runners.capacity.save':args=>new Promise((resolve,reject)=>pending.push({args,resolve,reject})),
  'workspace.environments.read':()=>accepted(env),
  'workspace.environments.start':()=>{env={...environments(),items:[{id:'env-u06',status:'running',revision:1,recovery:{available:true}}]};return accepted({request:{state:'completed'}})},
  'workspace.environments.stop':()=>{env={...env,items:[{id:'env-u06',status:'stopped',revision:2,recovery:{available:true},retention:{mode:'files',fullAvailable:true}}]};return accepted({request:{state:'completed'}})},
  'workspace.environments.remove':()=>{env={...env,items:[{id:'env-u06',status:'removed',revision:3,retention:{accounting:{verified:true,totalBytes:1024,policy:'files'}}}]};return accepted({request:{state:'completed'}})},
  'workspace.tests.result':args=>accepted({operation:{state:'outcome_unknown'},text:args.offset?'SECOND PAGE':'FIRST PAGE',nextOffset:args.offset?null:40,truncatedAtSource:true}),
  'storage.cleanup.evidence':args=>accepted(evidence(!!args.before))
 });
 window.show=(kind,id='a')=>{
  const key=++sequence;window.peer.calls.length=0;window.peer.refused.length=0;
  root.render(kind==='capacity'?<TestingSettings key={key} act={window.peer.act}/>:
   kind==='machine'?<MachineResources key={key} act={window.peer.act}/>:
   kind==='execution'?<ExecutionLimits key={key} act={window.peer.act}/>:
   kind==='runners'?<TestRunnerSettings key={key} act={window.peer.act}/>:
   kind==='backend'?<BackendHost key={key} initial={id}/>:
   kind==='storage'?<SavedTestStorage key={key} act={window.peer.act}/>:
   <TaskEnvironments key={key} workspaceId="w" sessionId="s" active act={window.peer.act}/>);
 };
 function BackendHost({initial}){const [id,setId]=React.useState(initial);window.switchRunner=setId;return <TestRunnerBackendLimits id={id} name={id.toUpperCase()} act={window.peer.act}/>}
 window.settleBackend=()=>{const saved=pending.shift();saved.resolve(accepted({...backend(saved.args.id),limits:saved.args.limits}))};
 window.unknownOutput=()=>{env={...environments(),checks:[{id:'q',status:'unknown',check:{state:'outcome_unknown'}}]};window.show('environment')};
 window.ready=true;
 `},
 bundle:true,write:false,format:'iife',platform:'browser',resolveExtensions:['.js','.jsx','.json'],loader:{'.css':'empty'}
});
const server=createServer((req,res)=>{
 if(req.url==='/fixture.js'){res.setHeader('Content-Type','application/javascript');res.end(bundle.outputFiles[0].text)}
 else if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Inert U06 fixture</title><main id="root"></main><script src="/fixture.js"></script>')}
 else{res.statusCode=404;res.end()}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const origin=`http://127.0.0.1:${server.address().port}`;
const report={tier:'actual-DOM/production-components/inert-producer',cases:[],pageErrors:[],blockedRequests:[],limits:['Native browser styling only; no pixel, appearance or layout-compliance verdict.','No actual API, SSH, Docker, Incus, enrollment, install, admission, execution, cleanup, provider or device effects.','No paired accepted/served client-server claim.']};
let browser;
async function finite(id,options,expected,run){
 const row={id,options,expected,status:'RUNNING'};report.cases.push(row);
 try{await run();row.status='PASS'}catch(e){row.status='FAIL';row.observed=e.message;throw e}
}
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||'/usr/bin/chromium',args:['--disable-dev-shm-usage']});
 for(const width of [1440,390]){
  const context=await browser.newContext({viewport:{width,height:1000}});
  try{
   await context.route('**/*',route=>{
    if(new URL(route.request().url()).origin===origin)return route.continue();
    report.blockedRequests.push(route.request().url());return route.abort();
   });
   const page=await context.newPage();page.on('pageerror',e=>report.pageErrors.push(e.message));
   await page.goto(origin);await page.waitForFunction(()=>window.ready);
   const calls=()=>page.evaluate(()=>window.peer.calls);
   const show=async kind=>{await page.evaluate(kind=>window.show(kind),kind);await expect(page.locator('section').first()).toBeVisible()};
   const open=async label=>{const summary=page.locator('summary').filter({hasText:new RegExp('^'+label+'$')});await summary.focus();await page.keyboard.press('Enter')};
   async function check(id,options,expected,run){
    if(selectedCase&&id!==selectedCase)return;
    await finite(id+'@'+width,options,expected,async()=>{
     await run();assert.deepEqual(await page.evaluate(()=>window.peer.refused),[]);
     const observed=report.cases.at(-1).observed;
     report.cases.at(-1).observed=observed?{...observed,calls:await calls()}:await calls();
    })
   }
   await check('U06.DOM.capacity',['keyboard advanced','zero','inherit','fractional GiB','runner override'],'Exact global/runner payload and no edit-time save',async()=>{
    await show('capacity');await open('Advanced limits');await open('Overrides for this runner connection');
    const global=page.getByRole('group',{name:'Global defaults',exact:true});
    await global.getByLabel('Running test environments',{exact:true}).fill('0');
    await global.getByLabel('Running and retained environments',{exact:true}).fill('');
    await global.getByLabel('Minimum free disk space (GiB)',{exact:true}).fill('1.5');
    await page.getByRole('group',{name:'Runner overrides',exact:true}).getByLabel('Running test environments',{exact:true}).fill('3');
    assert.equal((await calls()).filter(c=>c.name.endsWith('.save')).length,0);
    await page.getByRole('button',{name:'Save testing limits',exact:true}).click();
    await expect(page.getByRole('status').filter({hasText:'Testing limits saved'})).toBeVisible();
    assert.deepEqual((await calls()).find(c=>c.name==='testing.capacity.save').args,{expectedRevision:7,defaults:{maxRunning:0,minFreeBytes:1610612736},runnerId:'runner-a',runnerOverrides:{maxRunning:3}});
   });
   await check('U06.DOM.machine',['keyboard advanced','GiB/MiB','zero'],'Machine amounts stay distinct from environment limits',async()=>{
    await show('machine');await open('Advanced machine budgets');
    await page.getByLabel(/^Reserved CPU cores/).fill('0');
    await page.getByLabel(/^Reserved memory \(GiB\)/).fill('1.5');
    await page.getByLabel(/^Keep home disk space free \(GiB\)/).fill('2');
    await page.getByRole('button',{name:'Save machine budgets',exact:true}).click();
    await expect(page.getByRole('status')).toContainText('Machine limits saved');
    assert.deepEqual((await calls())[1].args,{expectedRevision:4,limits:{maxReservedCpu:0,maxReservedMemoryMiB:1536,minFreeBytes:2147483648}});
   });
   await check('U06.DOM.backend-ABA',['pending save','a→b→a','fresh draft','late ACK'],'Old result cannot replace new draft; old completion cannot resubmit',async()=>{
    await show('backend');await open('Advanced environment limits');
    await page.getByLabel('A: Maximum active test environments',{exact:true}).fill('19');
    await page.getByRole('button',{name:'Save environment limits',exact:true}).click();
    await page.evaluate(()=>window.switchRunner('b'));
    await expect(page.getByText('Synthetic runner b',{exact:true})).toBeVisible();
    await page.evaluate(()=>window.switchRunner('a'));await expect(page.getByText('Synthetic runner a',{exact:true})).toBeVisible();
    await open('Advanced environment limits');
    await page.getByLabel('A: Maximum active test environments',{exact:true}).fill('8');
    await page.evaluate(()=>window.settleBackend());
    await expect(page.getByLabel('A: Maximum active test environments',{exact:true})).toHaveValue('8');
    await expect(page.getByRole('button',{name:'Save environment limits',exact:true})).toBeEnabled();
    assert.equal((await calls()).filter(c=>c.name.endsWith('.save')).length,1);
    await expect(page.getByText('Environment limits saved.',{exact:false})).toHaveCount(0);
   });
   await check('U06.DOM.execution-crossfield',['301 default','300 maximum','inert refusal'],'Server-shaped refusal keeps edits, no replay',async()=>{
    await show('execution');await open('Advanced execution limits');
    await page.getByLabel('Python: Default check time (seconds)',{exact:true}).fill('301');
    await page.getByLabel('Python: Maximum check time (seconds)',{exact:true}).fill('300');
    await page.getByRole('button',{name:'Save execution limits',exact:true}).click();
    await expect(page.getByRole('alert')).toContainText('must not exceed');
    await expect(page.getByLabel('Python: Default check time (seconds)',{exact:true})).toBeVisible();
    await expect(page.getByLabel('Python: Maximum check time (seconds)',{exact:true})).toBeVisible();
    await expect(page.getByLabel('Python: Default check time (seconds)',{exact:true})).toHaveValue('301');
    await expect(page.getByLabel('Python: Maximum check time (seconds)',{exact:true})).toHaveValue('300');
    assert.deepEqual((await calls()).map(c=>c.name),['testing.execution.read','testing.execution.save','testing.execution.read']);
    report.cases.at(-1).observed={postRefusalReadback:{
     defaultTimeoutSeconds:await page.getByLabel('Python: Default check time (seconds)',{exact:true}).inputValue(),
     maxTimeoutSeconds:await page.getByLabel('Python: Maximum check time (seconds)',{exact:true}).inputValue(),
    }};
   });
   await check('U06.DOM.enrollment',['lost ACK','partial unknown','explicit reconcile','pause'],'One inert register; exact original reconcile and runner pause only',async()=>{
    await show('runners');await open('Connect a test machine');
    await page.getByLabel('Name to show',{exact:true}).fill('Inert machine');
    await page.getByLabel('Saved SSH connection',{exact:true}).fill('inert-alias');
    await page.getByRole('button',{name:'Connect and check',exact:true}).click();
    await expect(page.getByText('Partial controller setup; original cleanup unknown',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Check saved result',exact:true}).click();
    await page.locator('summary').filter({hasText:/Inert machine · Allowed/}).click();
    await page.getByRole('button',{name:'Pause new checks',exact:true}).click();
    await expect(page.locator('summary').filter({hasText:/Paused for new checks/})).toBeVisible();
    const recorded=await calls();assert.equal(recorded.filter(c=>c.name==='testing.runners.register').length,1);
    assert.deepEqual(recorded.find(c=>c.name.endsWith('.reconcile')).args,{id:'original-enrollment'});
    assert.deepEqual(recorded.find(c=>c.name==='testing.runners.enable').args,{id:'a',enabled:false,expectedRevision:10});
   });
   await check('U06.DOM.environment',['create','stop','cancel removal','files retention'],'Only inert mutations; opening/cancelling removal sends nothing',async()=>{
    await show('environment');
    await page.getByRole('button',{name:'Start test environment',exact:true}).click();
    await page.getByRole('button',{name:'Stop and keep data',exact:true}).click();
    const before=(await calls()).length;
    await page.getByRole('button',{name:'Remove environment…',exact:true}).click();
    await expect(page.getByRole('group',{name:'Confirm environment removal',exact:true})).toContainText('working folder, artifacts and saved check results will be retained');
    await page.getByRole('button',{name:'Keep environment',exact:true}).click();
    assert.equal((await calls()).length,before);
    await page.getByRole('button',{name:'Remove environment…',exact:true}).click();
    await page.getByRole('button',{name:'Save files and remove environment',exact:true}).click();
    await expect(page.getByRole('status').filter({hasText:'Environment: removed'})).toBeVisible();
    const remove=(await calls()).find(c=>c.name==='workspace.environments.remove');
    assert.equal(remove.args.retentionMode,'files');assert.equal(remove.args.id,'env-u06');assert.equal(remove.args.expectedRevision,2);
   });
   await check('U06.DOM.output-pages',['unknown result','two pages','capture cap'],'Exact passive q/offset; output replaces not combines pages',async()=>{
    await page.evaluate(()=>window.unknownOutput());
    await page.getByRole('button',{name:'Read check result',exact:true}).click();
    await expect(page.getByText('FIRST PAGE',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Next output page',exact:true}).click();
    await expect(page.getByText('SECOND PAGE',{exact:true})).toBeVisible();
    await expect(page.getByText('FIRST PAGE',{exact:true})).toHaveCount(0);
    assert.deepEqual((await calls()).filter(c=>c.name==='workspace.tests.result').map(c=>c.args),[0,40].map(offset=>({workspaceId:'w',sessionId:'s',requestId:'q',offset})));
   });
   await check('U06.DOM.storage-pages',['expired workspace','unavailable size','exact before cursor'],'Source/results retained; page bounds not all-workspace count',async()=>{
    await show('storage');await page.getByRole('button',{name:'Review saved test sizes',exact:true}).click();
    await page.locator('summary').filter({hasText:'Inert test'}).click();
    await expect(page.getByText(/Final workspace: Unavailable/)).toBeVisible();
    await expect(page.getByText(/source and test results remain retained/)).toBeVisible();
    await page.getByRole('button',{name:'Show earlier tests',exact:true}).click();
    assert.deepEqual((await calls()).map(c=>c.args),[{}, {before:'cursor-exact-20'}]);
    await page.locator('summary').filter({hasText:'Inert test'}).click();
    await expect(page.getByText('Test reference: older-test',{exact:true})).toBeVisible();
   });
  }finally{await context.close()}
 }
 if(selectedCase)assert.deepEqual(report.cases.map(c=>c.id),[1440,390].map(width=>selectedCase+'@'+width),'selected case must execute at both widths');
 assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.blockedRequests,[]);
}finally{
 await browser?.close();await new Promise(done=>server.close(done));
 await writeFile(resolve(output,'result.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify({output,cases:report.cases.map(({id,status})=>({id,status})),pageErrors:report.pageErrors,blockedRequests:report.blockedRequests}));
}
