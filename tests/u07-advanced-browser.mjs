// Actual DOM production components, inert script-only dispatcher, loopback only.
// This is not an actual Unified server, styled-pair, runtime or visual trial.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {chromium,expect} from '@playwright/test';

const output=resolve(process.env.U07_BROWSER_OUTPUT||'/tmp/ux-U07-b18/browser');
await mkdir(output,{recursive:true});
const matrix={name:'finite',roles:{general:{candidates:[{provider:'finite',model:'one'},{provider:'finite',model:'two'}]},fast:{candidates:[{provider:'finite',model:'fast'}]}}};
const uri='git+https://example.invalid/finite@exact#subdirectory=bundle.md';
const fixture=`
import React,{useState,useRef} from 'react';import {createRoot} from 'react-dom/client';
import {RoutingSettings} from './src/routing-settings';
import {BundleSettings,ModuleSettings} from './src/bundles';
import {BundleDefaults} from './src/bundle-controls';
import {RegistrySettings} from './src/registry';
import {ModelCapacitySettings} from './src/model-capacity-settings';
import {WorkerRetentionSettings} from './src/worker-retention';
import {SettingsLayoutContext} from './src/settings-layout';
const root=createRoot(document.getElementById('fixture'));
window.calls=[];window.refused=[];
const matrix=${JSON.stringify(matrix)},uri=${JSON.stringify(uri)};
const ok={accepted:true};
const scripts={
 routing:{'providers.list':ok,'routing.list':ok,'routing.save':ok},
 bundles:{'bundles.list':ok,'bundles.add':ok,'bundle.discover':ok,'bundles.reorder':ok},
 defaults:{'bundles.list':ok,'bundle.default':{accepted:false,error:'Synthetic default refusal'}},
 registry:{'modules.list':ok,'modules.diagnostics':ok,'modules.save':ok,'modules.validate':ok},
 sources:{'sources.list':ok,'modules.diagnostics':ok,'sources.validate':ok,'sources.save':ok},
 modules:{'configuration.apply':ok},
 capacity:{'modelCapacity.read':{accepted:true,result:{revision:1,maxWaitingCalls:10,waitTimeoutSeconds:30}},'modelCapacity.set':{accepted:true,result:{revision:2,maxWaitingCalls:0,waitTimeoutSeconds:0}}},
 retention:{'runtime.retention.update':ok}
};
const plan={providers:[{module:'provider-finite',config:{api_key:'\${ENV_ONLY}'}}],tools:[{module:'tool-finite',source:uri,config:{flag:true,count:3,label:'old',nested:{keep:1}}}],hooks:[{module:'hook-finite'}],session:{orchestrator:'loop-finite',context:'context-finite'}};
const session={id:'finite-chat',title:'Finite',status:'working',configuration:{plan}};
function Harness({scene}){
 const initial={
 routing:{view:{routingEditor:{name:'finite',profileKey:'finite',role:'general',matrix,detailOpen:true,candidateOpen:true}},setup:{providers:[],matrices:[]}},
 bundles:{view:{settingsExpanded:['add-bundles','app-bundles'],bundleManager:{selectedUri:uri,alias:'finite',role:'behavior'}},bundleDiscovery:{candidates:[{uri,name:'finite',reviewId:'review-finite'}]},bundles:[{id:'a',name:'First',role:'behavior'},{id:'b',name:'Second',role:'behavior'},{id:'alias',name:'Alias',role:'standalone'}]},
 defaults:{view:{bundleDefaultsDraft:{scope:'shared',bundle:uri},bundleSources:['default-bundle']},registeredBundles:[]},
 registry:{view:{settingsExpanded:['registries'],registryDraft:{module:'tool-finite',id:'finite-id'}},registry:{diagnostics:{scope:'global',items:[]}}},
 sources:{view:{settingsExpanded:['registries'],registryDraft:{tab:'sources',sourceKind:'module',sourceName:'finite',sourceUri:uri,sourceSection:'hooks'}},registry:{diagnostics:{scope:'global',items:[]}}},
 modules:{view:{}},capacity:{},retention:{runtime:{retention:{max_warm_workers:32,idle_timeout_hours:12}}}
 }[scene];
 const [state,setState]=useState(initial),latest=useRef(state);latest.current=state;
 const dispatch=async(name,args={},meta={})=>{
  window.calls.push({scene,name,args,meta});
  if(name==='view.update'){setState(current=>({...current,view:{...current.view,...args.patch}}));return ok}
  const script=scripts[scene];
  if(!Object.hasOwn(script,name)){window.refused.push({scene,name,args});throw Error('U07 refuses unlisted effect: '+name)}
  return script[name];
 };
 let body;
 if(scene==='routing')body=<RoutingSettings state={state} act={dispatch}/>;
 if(scene==='bundles')body=<BundleSettings state={state} act={dispatch}/>;
 if(scene==='defaults')body=<BundleDefaults state={state} act={dispatch}/>;
 if(scene==='registry'||scene==='sources')body=<RegistrySettings state={state} act={dispatch}/>;
 if(scene==='modules')body=<ModuleSettings state={state} session={session} act={dispatch}/>;
 if(scene==='capacity')body=<ModelCapacitySettings act={dispatch}/>;
 if(scene==='retention')body=<WorkerRetentionSettings state={state} act={dispatch}/>;
 return <SettingsLayoutContext.Provider value={{compact:false,active:true,footer:null}}><article data-scene={scene}>{body}</article></SettingsLayoutContext.Provider>;
}
window.scene=name=>{window.calls=[];window.refused=[];root.render(<Harness key={name+':'+Date.now()} scene={name}/>)};window.ready=true;
`;
const compiled=await build({stdin:{resolveDir:process.cwd(),loader:'jsx',contents:fixture},bundle:true,write:false,format:'iife',platform:'browser',resolveExtensions:['.js','.jsx','.json'],loader:{'.css':'empty'}});
const script=compiled.outputFiles[0].text,forbidden=[];
const server=createServer((req,res)=>{
 const path=new URL(req.url,'http://fixture.invalid').pathname;
 if(req.method==='GET'&&path==='/fixture.js'){res.setHeader('Content-Type','application/javascript');res.end(script);return}
 if(req.method==='GET'&&path==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><main id="fixture"></main><script src="/fixture.js"></script>');return}
 if(path==='/favicon.ico'){res.writeHead(204);res.end();return}
 forbidden.push({method:req.method,path});res.writeHead(403);res.end('Fixture refuses all API and external effects');
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const url=`http://127.0.0.1:${server.address().port}`;
const report={kind:'U07_PRODUCTION_DOM_SCRIPTED_INERT_NOT_ACTUAL_HOST',cases:[],pageErrors:[],limits:[
 'No actual configuration, code validation, candidate import, runtime apply/release, CLI, provider, paid or device effects.',
 'Unstyled native DOM checks at 1440/390; not styled-pair, screenshot/pixel, AT, compliance or human acceptance.',
 'Only finite fixtures and client argument construction; producer policy/enforcement and cross-version behavior are BLOCKED.'
]};
let browser,failure;
try{
 browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--disable-dev-shm-usage']});
 const context=await browser.newContext({viewport:{width:1440,height:1000}});
 await context.route('**/*',async route=>{if(new URL(route.request().url()).origin!==url){forbidden.push({external:route.request().url()});await route.abort()}else await route.continue()});
 const page=await context.newPage();page.on('pageerror',e=>report.pageErrors.push(e.message));
 await page.goto(url);await page.waitForFunction(()=>window.ready);
 const calls=()=>page.evaluate(()=>window.calls.filter(c=>c.name!=='view.update'));
 async function scene(name){await page.evaluate(name=>window.scene(name),name);await expect(page.locator('article')).toHaveAttribute('data-scene',name)}
 async function check(id,options,expected,run){
  const row={id,options,expected,tier:'actual DOM / inert scripted action producer'};report.cases.push(row);
  try{row.observed=await run();assert.deepEqual(await page.evaluate(()=>window.refused),[]);row.result='PASS'}catch(error){row.result='FAIL';row.observed=error.message;throw error}
  finally{row.calls=await calls();row.draftCalls=await page.evaluate(()=>window.calls.filter(c=>c.name==='view.update'))}
 }
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:1000});
  await check('U07.DOM.routing.'+width,['JSON keyboard','invalid/valid','order','exact save'],'invalid remains editable; order is local until explicit exact global save',async()=>{
   await scene('routing');
   await page.getByRole('button',{name:'Edit choice configuration',exact:true}).click();
   const json=page.getByRole('textbox',{name:'Choice configuration JSON',exact:true});
   await json.focus();await page.keyboard.press('ControlOrMeta+A');await page.keyboard.type('{broken');
   await page.getByRole('button',{name:'Apply choice configuration',exact:true}).click();await expect(page.getByRole('alert')).toBeVisible();await expect(json).toHaveValue('{broken');
   await json.fill('{"provider":"finite","model":"new-*","config":{"flag":false}}');
   await page.getByRole('button',{name:'Apply choice configuration',exact:true}).click();await expect(page.getByRole('alert')).toHaveCount(0);
   await page.getByRole('button',{name:'Preference order',exact:true}).click();
   await page.getByRole('combobox',{name:'Position of new-*',exact:true}).selectOption({value:'1'});
   await expect(page.getByRole('combobox',{name:'Position of new-*',exact:true})).toHaveValue('1');
   await page.getByRole('button',{name:'Save order',exact:true}).click();
   assert.equal((await calls()).some(c=>c.name==='routing.save'),false);
   await page.getByRole('button',{name:'Save and use profile',exact:true}).click();
   const save=(await calls()).find(c=>c.name==='routing.save');
   assert.deepEqual(save.args,{name:'finite',scope:'global',activate:true,matrix:{...matrix,roles:{...matrix.roles,general:{candidates:[matrix.roles.general.candidates[1],{provider:'finite',model:'new-*',config:{flag:false}}]}}}});
   return {nativeKeyboardJSON:true,localOrder:true,save:save.args};
  });
  await check('U07.DOM.bundles.'+width,['review','standalone alias','composition order'],'review id forwarded; only enabled capabilities ordered',async()=>{
   await scene('bundles');
   await page.getByLabel('Use this bundle as',{exact:true}).selectOption('standalone');
   await page.getByLabel('Bundle alias',{exact:true}).fill('');await expect(page.getByRole('button',{name:'Register bundle',exact:true})).toBeDisabled();
   await page.getByLabel('Bundle alias',{exact:true}).fill('finite-alias');await page.getByRole('button',{name:'Register bundle',exact:true}).click();
   assert.deepEqual((await calls()).find(c=>c.name==='bundles.add').args,{uri,reviewId:'review-finite',name:'finite-alias',role:'standalone'});
   await page.getByRole('button',{name:'Back to Setup',exact:true}).click();
   await page.getByRole('button',{name:/^App bundles /}).click();
   await page.getByRole('button',{name:'Composition order',exact:true}).click();
   await expect(page.getByRole('combobox',{name:'Position of Alias',exact:true})).toHaveCount(0);
   await page.getByRole('combobox',{name:'Position of First',exact:true}).selectOption({value:'1'});await page.getByRole('button',{name:'Save order',exact:true}).click();
   assert.deepEqual((await calls()).find(c=>c.name==='bundles.reorder').args,{ids:['b','a'],expectedIds:['a','b']});
   return 'review exact; alias required; standalone excluded from order';
  });
  await check('U07.DOM.defaults.'+width,['shared','custom','inherit refusal'],'shared scope exact; refusal preserves custom source',async()=>{
   await scene('defaults');await page.getByRole('button',{name:'Save custom source',exact:true}).click();
   await page.getByRole('button',{name:'Use inherited default',exact:true}).click();
   assert.deepEqual((await calls()).filter(c=>c.name==='bundle.default').map(c=>c.args),[{scope:'shared',bundle:uri},{scope:'shared',bundle:null}]);
   await expect(page.getByRole('alert')).toHaveText('Synthetic default refusal');
   await expect(page.locator('#default-bundle-source')).toHaveValue(uri);return 'shared custom/inherit inert args; refusal retained custom';
  });
  await check('U07.DOM.registry.'+width,['five families','JSON invalid/valid','behavior opt-in'],'invalid JSON blocks save; exact disabled configuration and explicit behavioral flag',async()=>{
   await scene('registry');await expect(page.getByLabel('Module type',{exact:true}).locator('option')).toHaveCount(5);
   const json=page.getByLabel('Module configuration (JSON)',{exact:true});await json.fill('[]');
   await expect(page.getByRole('button',{name:'Save module',exact:true})).toBeDisabled();await json.fill('{"flag":false,"nested":[1,2]}');
   await page.getByLabel('Module type',{exact:true}).selectOption('hooks');await page.getByLabel('Enabled',{exact:true}).uncheck();
   await page.getByRole('button',{name:'Save module',exact:true}).click();
   assert.deepEqual((await calls()).find(c=>c.name==='modules.save').args,{section:'hooks',module:'tool-finite',id:'finite-id',config:{flag:false,nested:[1,2]},enabled:false,scope:'global'});
   await page.getByLabel('Also run module behavior tests',{exact:true}).check();await page.getByRole('button',{name:'Validate core contract',exact:true}).click();
   assert.deepEqual((await calls()).find(c=>c.name==='modules.validate').args,{section:'hooks',id:'finite-id',scope:'global',behavioral:true});
   return 'five types; invalid blocked; exact inert hooks save + opt-in validation';
  });
  await check('U07.DOM.source.'+width,['module','bundle','source family'],'module validate includes family, bundle save does not validate module code',async()=>{
   await scene('sources');await page.getByRole('button',{name:'Validate without saving',exact:true}).click();
   assert.deepEqual((await calls()).find(c=>c.name==='sources.validate').args,{kind:'module',name:'finite',source:uri,scope:'global',section:'hooks'});
   await page.getByLabel('Source type',{exact:true}).selectOption('bundle');
   await expect(page.getByRole('button',{name:'Validate without saving',exact:true})).toHaveCount(0);
   await page.getByRole('button',{name:'Save source override',exact:true}).click();
   assert.deepEqual((await calls()).find(c=>c.name==='sources.save').args,{kind:'bundle',name:'finite',source:uri,scope:'global'});
   return 'exact scripted source module and bundle contracts; candidate code never runs';
  });
  await check('U07.DOM.modules.'+width,['typed boolean/number/text','required modules','whenIdle'],'typed draft preserves nested values; no automatic inspect or runtime apply',async()=>{
   await scene('modules');await page.locator('[data-collection-id="tools:0"] button').click();
   await page.getByLabel('flag',{exact:true}).selectOption('false');await page.getByLabel('count',{exact:true}).fill('0');await page.getByLabel('label',{exact:true}).fill('new');
   await expect(page.getByLabel('Enable loop-finite',{exact:true})).toBeDisabled();await expect(page.getByLabel('Enable context-finite',{exact:true})).toBeDisabled();
   await page.getByRole('button',{name:'Apply when idle',exact:true}).click();
   const rows=await calls();assert.equal(rows.length,1);assert.equal(rows[0].name,'configuration.apply');
   assert.deepEqual(rows[0].args,{id:'finite-chat',whenIdle:true,config:{providers:[{module:'provider-finite',config:{api_key:'${ENV_ONLY}'}}],tools:[{module:'tool-finite',source:uri,config:{flag:false,count:0,label:'new',nested:{keep:1}}}],hooks:[{module:'hook-finite'}],session:{orchestrator:'loop-finite',context:'context-finite'}}});
   return 'typed config retained; required families protected; one exact inert whenIdle apply';
  });
  await check('U07.DOM.capacity.'+width,['empty','negative','fraction','zero'],'native invalid drafts cannot save; zero saved only explicitly',async()=>{
   await scene('capacity');const count=page.getByLabel('Maximum waiting model calls (0 means no count limit)',{exact:true});
   for(const value of ['','-1','1.5']){await count.fill(value);await expect(page.getByRole('button',{name:'Save model-capacity settings',exact:true})).toBeDisabled()}
   await page.getByRole('button',{name:'Use unlimited waiting',exact:true}).click();assert.equal((await calls()).length,1);
   await page.getByRole('button',{name:'Save model-capacity settings',exact:true}).click();
   const save=(await calls()).find(c=>c.name==='modelCapacity.set');assert.deepEqual(save.args,{expectedRevision:1,maxWaitingCalls:0,waitTimeoutSeconds:0});assert.ok(save.meta.id);
   await expect(page.getByText('Saved for all chats on this host.',{exact:false})).toBeVisible();return {zeroExplicitOnly:true,exactArgs:save.args};
  });
  await check('U07.DOM.retention.'+width,['native invalid','zero Enter','fractional blur','help'],'native validity suppresses bad count; Enter/blur emit exact inert patches',async()=>{
   await scene('retention');const count=page.getByLabel('Conversations to keep ready',{exact:true});
   await count.fill('1.5');await count.press('Tab');assert.deepEqual(await calls(),[]);
   await count.fill('0');await count.press('Enter');
   await expect.poll(async()=>(await calls()).length).toBe(1);
   const hours=page.getByLabel('Hours to keep an idle conversation ready',{exact:true});await hours.fill('0.5');await hours.press('Tab');
   await expect.poll(async()=>(await calls()).length).toBe(2);
   assert.deepEqual((await calls()).map(c=>c.args),[{patch:{max_warm_workers:0}},{patch:{idle_timeout_hours:0.5}}]);
   await expect(page.getByText('work in progress and pending interactions stay protected.',{exact:false})).toBeVisible();
   return 'native count invalid no write; zero Enter and hours blur exact; protection help visible';
  });
 }
 assert.deepEqual(forbidden,[]);assert.deepEqual(report.pageErrors,[]);
 await context.close();
}catch(error){failure=error;report.failure=error.stack}
finally{
 if(browser)await browser.close();await new Promise(done=>server.close(done));
 report.forbiddenRequests=forbidden;report.processes='browser and loopback server closed';
 await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2));
}
if(failure)throw failure;
console.log(JSON.stringify({cases:report.cases.length,passed:report.cases.filter(c=>c.result==='PASS').length,pageErrors:report.pageErrors.length,forbidden:forbidden.length,output}));