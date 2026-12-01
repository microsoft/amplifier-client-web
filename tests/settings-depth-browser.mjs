// Render production Settings components with synthetic, effect-refusing peers.
// This checks DOM/keyboard/error recovery, not a real host, hardware or provider.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {chromium,expect} from '@playwright/test';

const output=resolve(process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/settings-depth-browser');
const voiceReadOnly=process.argv.includes('--voice-read-only');
await mkdir(output,{recursive:true});
const result=await build({
 stdin:{resolveDir:process.cwd(),loader:'jsx',contents:`
 import React from 'react';import {createRoot} from 'react-dom/client';
 import {NotificationSettings} from './src/notification-settings';
 import {ConfigurationDiagnostics} from './src/registry';
 import {VoiceSettings} from './src/settings-personal';
 import {ExecutionLimits} from './src/testing-execution-settings';
 import {StorageCleanupSettings} from './src/storage-cleanup-settings';
 import {HistoryCleanup} from './src/history-cleanup';
 import {SettingsExperience} from './src/settings-experience';
 ${voiceReadOnly?`
 import './src/settings-everyday.css';
 import './src/base.css';
 import './src/reference.css';
 import './src/settings-experience.css';
 import './src/settings-mobile.css';
 `:''}
 const root=createRoot(document.getElementById('amp-one'));
 let historyState={client:{historyScope:'fixture-account',hostInstanceId:'fixture-host'},selectedSessionId:'kept',view:{maintenanceDraft:{}}},historyCommand=null;
 window.calls=[];window.voiceAccepted=false;
 const concurrency={maxTaskChatsPerSource:3,maxEnvironmentsPerChat:2,maxOwnedResources:20,maxOwnedResourcesPerChat:5,maxPendingPeerInputs:0,maxPendingPeerInputsPerSender:0,maxPendingPeerInputsPerAssignment:0,maxPeerMessagesPerMinute:60,maxPendingWatchesPerTarget:4};
 const queue={maxPending:10,maxPendingPerChat:0,defaultWaitSeconds:0};
 const execution={revision:1,concurrency,effectiveConcurrency:concurrency,queue,effectiveQueue:queue,profiles:{python:{cpus:2}},effectiveProfiles:[{id:'python',label:'Python',cpus:2,memoryMiB:2048,pids:256,tmpMiB:128,shmMiB:64,defaultTimeoutSeconds:60,maxTimeoutSeconds:300,preparationTimeoutSeconds:120}]};
 const policy={revision:1,enabled:false,keepDays:14,maxUnusedBytes:0,workspaceArchiveKeepDays:null,operationOutputKeepDays:null};
 const dispatch=async(name,args,meta)=>{
  window.calls.push({name,args});
  if(name==='voice.configuration')return {accepted:true};
  if(${voiceReadOnly})throw Error('Read-only voice fixture refuses action: '+name);
  if(name==='settings.update'){
   if(window.deferVoice)await new Promise(resolve=>window.settleVoice=resolve);
   return window.voiceAccepted?{accepted:true}:{accepted:false,error:'Fixture voice save failed. Your choice is kept.'};
  }
  if(name==='testing.execution.read')return {accepted:true,result:execution};
  if(name==='storage.cleanup.read')return {accepted:true,result:{policy}};
  if(name==='modules.diagnostics')return {accepted:true};
  if(name==='maintenance.installationRepairStatus')return {accepted:true,result:{operation:null}};
  if(name==='storage.inspect')return {accepted:true,result:{bytes:0,rows:[],description:'Fixture measured storage'}};
  if(name==='view.update')return {accepted:true};
  if(name==='history.cleanup'){historyCommand=meta.id;return {accepted:true,operationId:meta.id}}
  throw Error('Fixture refuses effect: '+name);
 };
 function SupportedSettings(){
  const [state,setState]=React.useState({client:{historyScope:'fixture-account',hostInstanceId:'fixture-host'},view:{panel:'settings',settingsExpanded:['repair']},setup:{providers:[]},maintenance:{installationRepair:{operation:null}}});
  const send=async(name,args,meta)=>{
   if(name==='view.update'){setState(old=>({...old,view:{...old.view,...args.patch}}));return {accepted:true}}
   return dispatch(name,args,meta);
  };
  return <SettingsExperience state={state} act={send} dispatch={send} open/>;
 }
 window.show=(kind,options={})=>{
  window.calls=[];
  const state=kind==='notification'?{notificationSettings:{desktop:true,needsInput:false,preview:false},view:{}}:
    {registry:{diagnostics:{scope:'global',items:options.rows||[]}},actionStatus:options.error?{'modules.diagnostics':{phase:'error',error:'Fixture diagnostic read failed'}}:{}};
  root.render(kind==='notification'?<NotificationSettings key={kind+JSON.stringify(options)} state={state} act={dispatch}/>:
   kind==='diagnostic'?<ConfigurationDiagnostics key={JSON.stringify(options)} state={state} scope="global" act={dispatch} disclosure/>:
   kind==='voice'?<VoiceSettings key={kind} state={{settings:{preferredVoice:'fixture',voiceName:'marin'},voiceConfiguration:{available:true,environmentAvailable:true,source:'environment'}}} act={dispatch}/>:
   kind==='execution'?<ExecutionLimits key={kind} act={dispatch}/>:
   kind==='supported-settings'?<SupportedSettings key={kind}/>:
   kind==='history'?<HistoryCleanup key={kind} state={historyState} act={async(name,args,meta)=>{
    if(name==='view.update'){historyState={...historyState,view:{...historyState.view,...args.patch}};window.show('history');return {accepted:true}}
    return dispatch(name,args,meta);
   }}/>:<StorageCleanupSettings key={kind} act={dispatch}/>);
 };
 window.completeHistory=()=>{
  historyState={...historyState,cleanupPreview:{days:30,purge:false,confirmationToken:'fixture-review',sessions:[{id:'old',title:'Reviewed fixture chat'}],applied:false},actionStatus:{'history.cleanup':{commandId:historyCommand,phase:'ready'}}};
  window.show('history');
 };
 window.fixtureReady=true;
 `},
 bundle:true,write:false,format:'iife',platform:'browser',outfile:'fixture.js',
 resolveExtensions:['.js','.jsx','.json'],
 loader:{'.css':voiceReadOnly?'css':'empty'},
 plugins:[{name:'synthetic-voice-catalog',setup(bundler){
  bundler.onResolve({filter:/voice_options\.json$/},()=>({path:'voice',namespace:'fixture'}));
  bundler.onResolve({filter:/^\.\/dictation-controls$/},()=>({path:'dictation',namespace:'fixture'}));
  bundler.onLoad({filter:/.*/,namespace:'fixture'},args=>({loader:'js',contents:args.path==='dictation'?'export const DictationSettings=()=>null;':`export default {models:[{id:'fixture',name:'Fixture voice model',source:'https://example.invalid',description:'Fixture help',voices:[{id:'marin',name:'Marin',description:'First fixture voice'},{id:'cedar',name:'Cedar',description:'Second fixture voice'}]}]};`}));
 }}],
});
const script=result.outputFiles.find(file=>file.path.endsWith('/fixture.js')).text;
const style=result.outputFiles.find(file=>file.path.endsWith('/fixture.css'))?.text;
const server=createServer((req,res)=>{
 if(req.url==='/fixture.js'){res.setHeader('Content-Type','application/javascript');res.end(script);return}
 if(style&&req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(style);return}
 if(req.url!=='/'){res.writeHead(404).end();return}
 res.setHeader('Content-Type','text/html');res.end(`<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Synthetic Settings recovery</title>${style?'<link rel="stylesheet" href="/fixture.css">':''}<main id="amp-one"></main><script src="/fixture.js"></script></html>`);
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const url=`http://127.0.0.1:${server.address().port}`;
const report={kind:voiceReadOnly?'styled-voice-read-only':'synthetic-production-component-browser',limits:['No real host/API/provider/notification/deletion/hardware effects.',voiceReadOnly?'No voice activation, visual acceptance, installed app or manual assistive technology test.':'No visual/palette/reflow acceptance: fixture deliberately uses native browser styling.','Paired integrated DTU and human trial remain separate.'],cases:[],pageErrors:[],port:server.address().port};
let browser,context;
try{
 browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),args:['--disable-dev-shm-usage']});
 report.chromium=browser.version();
 context=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block'});
 const deniedRequests=[];
 if(voiceReadOnly)await context.route('**/*',route=>{
  const request=route.request();
  if(request.method()==='GET'&&['/','/fixture.js','/fixture.css'].some(path=>request.url()===url+path))return route.continue();
  deniedRequests.push({method:request.method(),url:request.url()});
  return route.abort();
 });
 const page=await context.newPage();page.on('pageerror',e=>report.pageErrors.push(e.message));
 await page.addInitScript(()=>{
  window.fixturePermission='denied';
  Object.defineProperty(window,'Notification',{value:{get permission(){return window.fixturePermission}}});
 });
 await page.goto(url);await page.waitForFunction(()=>window.fixtureReady);
 async function check(id,run){
  const row={id,status:'running'};report.cases.push(row);
  try{await run();row.status='passed'}catch(error){row.status='failed';row.error=error.message;throw error}
 }
 if(voiceReadOnly){
  const cdp=await context.newCDPSession(page);
  for(const [width,height] of [[1440,900],[390,844]]){
   await check(`styled-voice-read-only-${width}x${height}`,async()=>{
    const evidence=report.cases.at(-1);
    await page.setViewportSize({width,height});
    if(width===1440)await page.evaluate(()=>window.show('voice'));
    const trigger=page.locator('button[aria-expanded]').and(page.getByRole('button',{name:'Choose a voice',exact:true}));
    await trigger.focus();
    await page.keyboard.press('Enter');
    const heading=page.getByRole('heading',{name:'Voices for Fixture voice model'});
    await expect(heading).toBeFocused();
    const group=page.getByRole('radiogroup',{name:'Speaking voice'});
    const radios=group.getByRole('radio');
    evidence.layout=await group.evaluate(node=>({
     display:getComputedStyle(node).display,
     columns:getComputedStyle(node).gridTemplateColumns.split(' ').length,
     labels:[...node.querySelectorAll('label')].map(label=>({
      display:getComputedStyle(label).display,
      wrapsRadio:label.control===label.querySelector('input[type=radio]')&&!!label.control,
      wrapsName:!!label.querySelector('strong'),
      wrapsDescription:!!label.querySelector('small'),
      wrapsPreview:!!label.querySelector('button'),
     })),
    }));
    assert.equal(evidence.layout.display,'grid');
    assert.equal(evidence.layout.columns,width===1440?2:1);
    assert.deepEqual(evidence.layout.labels,Array.from({length:2},()=>({
     display:'flex',wrapsRadio:true,wrapsName:true,wrapsDescription:true,wrapsPreview:false,
    })));
    const {root}=await cdp.send('DOM.getDocument');
    const {nodeIds}=await cdp.send('DOM.querySelectorAll',{nodeId:root.nodeId,selector:'.a-voice-picker input[type=radio]'});
    evidence.radios=[];
    for(const nodeId of nodeIds){
     const {nodes:[radio]}=await cdp.send('Accessibility.getPartialAXTree',{nodeId,fetchRelatives:false});
     evidence.radios.push({role:radio.role.value,name:radio.name?.value,description:radio.description?.value??null,checked:radio.properties.find(property=>property.name==='checked')?.value.value});
    }
    const search=page.getByRole('searchbox',{name:'Find a voice'});
    await page.keyboard.press('Tab');await expect(search).toBeFocused();
    await page.keyboard.press('Tab');await expect(radios.first()).toBeFocused();
    await expect(radios.first()).toBeChecked();
    await search.fill('Second fixture voice');
    await expect(radios).toHaveCount(1);
    await expect(group.getByRole('button',{name:'Preview Cedar'})).toBeVisible();
    await expect(radios.first()).not.toBeChecked();
    await search.fill('');
    const close=page.getByRole('button',{name:'Close voice list',exact:true});
    const originalTrigger=await close.elementHandle();
    await close.focus();
    await page.keyboard.press('Enter');
    await expect(group).toHaveCount(0);
    await expect(trigger).toBeFocused();
    assert.equal(await originalTrigger.evaluate(node=>node===document.activeElement),true);
    evidence.calls=await page.evaluate(()=>window.calls);
    assert.deepEqual(evidence.calls,[{name:'voice.configuration',args:undefined}]);
   });
  }
  assert.deepEqual(deniedRequests,[]);
  const expected=[
   {role:'radio',name:'Marin',description:'First fixture voice',checked:'true'},
   {role:'radio',name:'Cedar',description:'Second fixture voice',checked:'false'},
  ];
  for(const row of report.cases){
   row.accessibility=JSON.stringify(row.radios)===JSON.stringify(expected)?'passed':'failed';
   if(row.accessibility==='failed')row.status='failed';
  }
  assert.deepEqual(report.cases.filter(row=>row.accessibility==='failed').map(({id,radios})=>({id,radios})),[],'Each styled radio has its visible name and a separate description');
 }else for(const width of [1440,390]){
  await page.setViewportSize({width,height:1000});
  await check(`notification-order-privacy-keyboard-${width}`,async()=>{
   await page.evaluate(()=>window.show('notification'));
   const device=page.getByRole('checkbox',{name:'On this device',exact:true});
   await expect(device).toBeVisible();await expect(device).toHaveAccessibleDescription(/Browser notifications are blocked/);
   await expect(page.getByRole('checkbox',{name:'Questions & approvals',exact:true})).toHaveAccessibleDescription(/never answers or approves/);
   await expect(page.getByRole('checkbox',{name:'Response badge',exact:true})).toBeVisible();
   await expect(page.getByRole('checkbox',{name:'Include a response preview',exact:true})).toBeVisible();
   await expect(page.getByLabel('Topic name',{exact:true})).toBeHidden();
   const setup=page.getByText('Set up phone notifications',{exact:true});
   await setup.focus();await page.keyboard.press('Enter');
   await expect(page.getByLabel('Topic name',{exact:true})).toBeVisible();
   assert.deepEqual(await page.locator('.a-notification-steps h4').allTextContents(),['1. Choose a topic','2. Subscribe on your phone']);
   await setup.focus();await page.keyboard.press('Space');
   await expect(page.getByLabel('Topic name',{exact:true})).toBeHidden();await expect(setup).toBeFocused();
   await page.keyboard.press('Tab');
   assert.equal(await page.locator('#notify-topic').evaluate(n=>n===document.activeElement),false,'closed content is not a keyboard target');
   assert.deepEqual(await page.evaluate(()=>window.calls),[]);
  });
  await check(`diagnostic-review-error-keyboard-${width}`,async()=>{
   const row={id:'retained',module:'tool-example',sourceScope:'global',sourceKey:'example',revision:'v1',state:'disabled',canReconcile:true,message:'Fixture retained preference'};
   await page.evaluate(row=>window.show('diagnostic',{rows:[row],error:true}),row);
   await expect(page.getByRole('alert')).toBeVisible();
   await expect(page.getByRole('button',{name:'Refresh capability diagnostics',exact:true})).toBeHidden();
   const trigger=page.getByText('Connection troubleshooting',{exact:true});
   await trigger.focus();await page.keyboard.press('Enter');
   await expect(page.getByRole('button',{name:'Refresh capability diagnostics',exact:true})).toBeVisible();
   await trigger.focus();await page.keyboard.press('Space');await expect(trigger).toBeFocused();
   await page.evaluate(row=>window.show('diagnostic',{rows:[row]}),row);
   await expect(page.getByRole('status')).toContainText('1 retained capability preference');
   await expect(page.getByRole('button',{name:'Use composed policy for new chats',exact:true})).toBeHidden();
   assert.deepEqual(await page.evaluate(()=>window.calls.map(c=>c.name)),['modules.diagnostics']);
  });
  await check(`voice-failed-save-retains-picker-focus-return-${width}`,async()=>{
   await page.evaluate(()=>{window.voiceAccepted=false;window.deferVoice=true;window.show('voice')});
   const trigger=page.getByRole('button',{name:'Choose a voice',exact:true});
   await trigger.click();
   await expect(page.getByRole('heading',{name:'Voices for Fixture voice model'})).toBeFocused();
   const cedar=page.getByRole('radio',{name:/^Cedar/});
   await cedar.click();
   await expect(page.getByRole('radiogroup')).toHaveAttribute('aria-busy','true');
   await expect(page.getByRole('button',{name:'Preview Cedar',exact:true})).toBeDisabled();
   await expect(cedar).toBeFocused();
   await page.evaluate(()=>window.settleVoice());
   await expect(page.getByRole('alert')).toContainText('Fixture voice save failed');
   await expect(cedar).toBeFocused();
   await page.evaluate(()=>{window.voiceAccepted=true;window.deferVoice=false});await cedar.click();
   await expect(page.getByRole('button',{name:'Choose a voice',exact:true})).toBeFocused();
   await expect(cedar).toHaveCount(0);
   await page.keyboard.press('Tab');await expect(page.getByRole('button',{name:'Preview voice',exact:true})).toBeFocused();
   assert.equal(await page.evaluate(()=>window.calls.some(c=>c.name==='voice.preview')),false);
  });
  await check(`execution-invalid-preserved-no-submit-${width}`,async()=>{
   await page.evaluate(()=>window.show('execution'));
   await page.getByText('Advanced execution limits',{exact:true}).click();
   const value=page.getByRole('spinbutton',{name:'Python: CPU cores',exact:true});
   await value.fill('0');await expect(value).toHaveAttribute('aria-invalid','true');
   await expect(value).toHaveAccessibleDescription(/Enter a whole number from 1/);
   await expect(page.getByRole('button',{name:'Save execution limits',exact:true})).toBeDisabled();
   await page.getByText('Advanced execution limits',{exact:true}).click();
   await expect(page.getByRole('alert')).toBeVisible();
   await page.getByText('Advanced execution limits',{exact:true}).click();
   await expect(value).toHaveValue('0');await value.fill('4');
   await expect(page.getByRole('button',{name:'Save execution limits',exact:true})).toBeEnabled();
   const queue=page.getByRole('spinbutton',{name:'Maximum pending checks',exact:true});
   await queue.fill('');await queue.pressSequentially('1e');
   assert.equal(await queue.evaluate(n=>n.validity.badInput),true);
   await expect(queue).toHaveAttribute('aria-invalid','true');
   await expect(page.getByRole('button',{name:'Save execution limits',exact:true})).toBeDisabled();
   await queue.fill('');await expect(queue).not.toHaveAttribute('aria-invalid','true');
   await expect(page.getByRole('button',{name:'Save execution limits',exact:true})).toBeEnabled();
   assert.deepEqual(await page.evaluate(()=>window.calls.map(c=>c.name)),['testing.execution.read']);
  });
  await check(`cleanup-invalid-size-keeps-blank-${width}`,async()=>{
   await page.evaluate(()=>window.show('cleanup'));
   await page.getByText('Retention and size',{exact:true}).click();
   const value=page.getByRole('spinbutton',{name:'Size target for unused copies (GiB)',exact:false});
   await value.fill('');await expect(value).toHaveValue('');
   await expect(value).toHaveAttribute('aria-invalid','true');
   await expect(value).toHaveAccessibleDescription(/Enter zero or a positive size/);
   await expect(page.getByRole('button',{name:'Save cleanup settings',exact:true})).toBeDisabled();
   await value.fill('1.5');await expect(value).not.toHaveAttribute('aria-invalid','true');
   assert.deepEqual(await page.evaluate(()=>window.calls.map(c=>c.name)),['storage.cleanup.read']);
  });
  await check(`history-preview-invalidates-without-effect-${width}`,async()=>{
   await page.evaluate(()=>window.show('history'));
   await page.getByRole('button',{name:'Preview cleanup',exact:true}).click();
   await page.evaluate(()=>window.completeHistory());
   await expect(page.getByText('Reviewed fixture chat',{exact:true})).toBeVisible();
   await expect(page.getByRole('button',{name:'Clean up these conversations',exact:true})).toBeVisible();
   await page.getByRole('spinbutton',{name:'Older than (days)',exact:true}).fill('90');
   await expect(page.getByRole('button',{name:'Clean up these conversations',exact:true})).toHaveCount(0);
   await page.getByRole('spinbutton',{name:'Older than (days)',exact:true}).fill('30');
   await expect(page.getByRole('button',{name:'Clean up these conversations',exact:true})).toHaveCount(0);
   // This fixture never clicks the apply control or performs any deletion.
  });
  await check(`supported-settings-router-no-optimizer-${width}`,async()=>{
   await page.evaluate(()=>{
    sessionStorage.setItem('amplifier-optimize-storage-v1:fixture-host','retained-inert-receipt');
    window.show('supported-settings');
   });
   await expect(page.getByRole('button',{name:'Create full backup',exact:true})).toBeVisible();
   await expect(page.getByRole('button',{name:'Repair runtime',exact:true})).toBeVisible();
   await expect(page.getByRole('button',{name:'Preview installation repair',exact:true})).toBeVisible();
   await page.locator('[data-settings-section=privacy]').click();
   await page.locator('[data-settings-destination=storage]').click();
   await expect(page.getByRole('button',{name:'Save cleanup settings',exact:true})).toBeVisible();
   await expect(page.getByRole('button',{name:'Refresh storage',exact:true})).toBeVisible();
   await page.locator('[data-settings-section=privacy]').click();
   await page.locator('[data-settings-section=advanced]').click();
   await page.getByText('Troubleshooting & recovery',{exact:true}).click();
   await page.locator('.a-settings-page-content:not([hidden]) [data-settings-destination=repair]').click();
   await expect(page.getByRole('button',{name:'Create full backup',exact:true})).toBeVisible();
   assert.equal(await page.evaluate(()=>window.calls.some(call=>call.name.startsWith('maintenance.optimize.'))),false);
   await expect(page.getByText(/Unknown action:/)).toHaveCount(0);
   assert.equal(await page.evaluate(()=>sessionStorage.getItem('amplifier-optimize-storage-v1:fixture-host')),'retained-inert-receipt');
  });
 }
 assert.deepEqual(report.pageErrors,[]);
}finally{
 if(context){await context.close();report.contextClosed=!browser.contexts().includes(context)}
 if(browser){await browser.close();report.browserClosed=!browser.isConnected()}
 await new Promise((done,reject)=>server.close(error=>error?reject(error):done()));
 report.listenerClosed=!server.listening;
 report.finishedAt=new Date().toISOString();
 await writeFile(output+'/result.json',JSON.stringify(report,null,2)+'\n');
}
console.log(JSON.stringify({output:output+'/result.json',passed:report.cases.filter(c=>c.status==='passed').length,failed:report.cases.filter(c=>c.status==='failed').length,pageErrors:report.pageErrors.length,contextClosed:report.contextClosed,browserClosed:report.browserClosed,serverClosed:report.listenerClosed}));