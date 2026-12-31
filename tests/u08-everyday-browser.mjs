// U08: actual DOM on a private loopback fixture, production components, inert peers.
// No real host/service, account, notification permission or updater is contacted.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {chromium,expect} from '@playwright/test';
const output=resolve(process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/u08-everyday-evidence');
await mkdir(output,{recursive:true});
const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'jsx',contents:`
 import React from 'react';import {createRoot} from 'react-dom/client';
 import {ExternalAgentSettings} from './src/external-agent-settings.jsx';
 import {InstanceBrandingSettings} from './src/instance-branding.jsx';
 import {NotificationSettings} from './src/notification-settings.jsx';
 import {UpdateSettings} from './src/updates.jsx';
 const root=createRoot(document.getElementById('fixture'));
 const branding={name:'Fixture',defaultName:'Fixture',color:'#4f46e5',colorMode:'custom',revision:'r1'};
 const agent={id:'inert',label:'Fixture agent',command:'/inert/not-a-binary',args:['','two\\nlines','--token-file','/inert token'],cwd:'/inert launch ',sessionCwd:'/inert remote '};
 const application={id:'application',kind:'app',label:'Amplifier Unified',current:'1.0.0',latest:'v1.0.0',status:'current',releaseNotes:[]};
 let kind,state,key=0;window.calls=[];window.mode='refuse';window.readFailure=false;
 window.fixtureAgent=agent;window.fixtureBranding=branding;window.fixtureApplication=application;
 function paint(){root.render(kind==='external'?<ExternalAgentSettings key={key} act={send}/>:
  kind==='branding'?<InstanceBrandingSettings key={key} state={state} act={send} navigate={page=>send('fixture.navigate',{page})}/>:
  kind==='notifications'?<NotificationSettings key={key} state={state} act={send} readResult={async id=>{window.resultReads.push(id);return window.testResult}}/>:
  <UpdateSettings key={key} state={state} act={send}/>)}
 window.show=(next,patch={})=>{kind=next;key++;window.calls=[];window.resultReads=[];window.testResult=null;window.mode='refuse';window.readFailure=false;
  state=next==='branding'?{instanceBranding:branding}:next==='notifications'?{view:{maintenanceDraft:{}},notificationSettings:{desktop:true,needsInput:false,completionBadge:false,preview:false,enabled:false,server:'https://ntfy.sh'}}:
  {view:{},settings:{updates:{}},attention:{items:[]},updates:{application,items:[]}};
  state={...state,...patch};paint();};
 window.snapshot=patch=>{state={...state,...patch};paint()};
 window.settleTest=(result)=>{window.testResult=result;state={...state,actionStatus:{'notifications.test':{commandId:window.testId,phase:'ready'}}};paint()};
 window.settleNotification=(phase,patch={})=>{state={...state,...patch,actionStatus:{'notifications.save':{commandId:window.notificationId,phase,error:phase==='error'?'Fixture save failed. Your entries are kept.':undefined}}};paint()};
 async function send(name,args={},meta={}){
  const row={name,args,meta,disposition:'refused-default'};window.calls.push(row);
  if(name==='view.update'){row.disposition='fixture-view-only';state={...state,view:{...state.view,...args.patch}};paint();return {accepted:true}}
  if(name==='externalAgents.list'||name==='externalAgents.get'){
   row.disposition=window.readFailure?'refused-read':'fixture-read';
   return window.readFailure?{accepted:false,status:503,error:'Fixture source unavailable'}:{accepted:true,result:name.endsWith('list')?{agents:[{id:agent.id,label:agent.label}]}:{agent,revision:'source-r1'}};
  }
  if(name.startsWith('externalAgents.')){
   if(window.mode==='unknown'){row.disposition='unknown-fixture-only';return {accepted:false,status:403,unconfirmed:true,error:'Fixture proxy outcome unknown'}}
   if(window.mode==='readback'){row.disposition='fixture-readback-only';return {accepted:true,result:{agents:[{id:'inert',label:args.agent?.label||'Fixture agent'}]}}}
   return {accepted:false,status:window.mode==='binary'?422:409,error:window.mode==='binary'?'Fixture executable unavailable':'Fixture duplicate connection'};
  }
  if(name.startsWith('instanceBranding.')){
   if(window.mode==='late'){row.disposition='deferred-fixture-only';return new Promise(done=>window.finishBranding=done)}
   if(window.mode==='readback'){row.disposition='fixture-readback-only';state={...state,instanceBranding:{...state.instanceBranding,...args.patch,revision:'r2'}};paint();return {accepted:true,result:state.instanceBranding}}
   return {accepted:false,error:'Fixture branding save refused'};
  }
  if(name==='notifications.save'){
   if(window.mode==='pending'){row.disposition='pending-fixture-only';window.notificationId='u08-notification-'+window.calls.length;return {accepted:true,operationId:window.notificationId}}
   return {accepted:false,error:'Fixture save refused. Your entries are kept.'};
  }
  if(name==='notifications.test'){row.disposition='pending-fixture-only';window.testId='u08-test-'+window.calls.length;return {accepted:true,operationId:window.testId}}
  return {accepted:false,status:403,error:'Fixture refuses effect: '+name};
 }
 window.fixtureReady=true;
 `},bundle:true,write:false,format:'iife',platform:'browser',outfile:'u08-fixture.js',resolveExtensions:['.js','.jsx','.json'],loader:{'.css':'empty'}});
const script=bundle.outputFiles[0].text;
const server=createServer((req,res)=>{
 if(req.url==='/u08-fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(script);return}
 if(req.url!=='/'){res.writeHead(404);res.end('Fixture refuses route');return}
 res.setHeader('Content-Type','text/html');res.end('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>U08 inert everyday Settings</title><main id="fixture"></main><script src="/u08-fixture.js"></script></html>');
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const url=`http://127.0.0.1:${server.address().port}`;
const report={packet:'U08-everyday-settings-remainder',tier:'ACTUAL_DOM_LOOPBACK_FIXTURE_NOT_ACTUAL_HOST',cases:[],pageErrors:[],networkRefusals:[],blocked:[
 'Real ACP executable, binary installation and external agent/account connection: BLOCKED_SCOPE.',
 'Native notification permission, OS delivery, push/phone and ntfy account/token validation: BLOCKED_SCOPE.',
 'Actual updater checks, install, Skip persistence, restart/adoption and real release pairing: BLOCKED_SCOPE.',
 'Installed PWA branding adoption, physical devices, assistive technology and human visual acceptance: BLOCKED_RESOURCE.'
],limits:['Synthetic private values only. Fixture records/refuses effects by default; explicit readback modifies fixture memory only.','No CSS/pixels/reflow/AT claim. Keyboard and accessible names tested on production DOM with native styling.']};
let browser,context,page;
const callNames=()=>page.evaluate(()=>window.calls.map(c=>c.name));
async function show(kind,patch={}){await page.evaluate(({kind,patch})=>window.show(kind,patch),{kind,patch});await page.waitForTimeout(30)}
async function check(id,expected,run){
 const row={id,expected,status:'running'};report.cases.push(row);
 try{await run();row.status='passed';row.observed={text:(await page.locator('main').innerText()).slice(0,14000),calls:await page.evaluate(()=>window.calls)}}
 catch(e){row.status='failed';row.error=e.message;throw e}
}
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:['--disable-dev-shm-usage']});
 context=await browser.newContext({viewport:{width:1280,height:1000}});page=await context.newPage();page.setDefaultTimeout(7000);
 page.on('pageerror',e=>report.pageErrors.push(e.message));
 await page.route('**/*',route=>route.request().url().startsWith(url+'/')?route.continue():(report.networkRefusals.push(route.request().url()),route.abort()));
 await page.addInitScript(()=>{
  window.fixturePermission='default';Object.defineProperty(window,'Notification',{configurable:true,value:{get permission(){return window.fixturePermission}}});
  Object.defineProperty(navigator,'permissions',{configurable:true,value:{query:async()=>new EventTarget()}});
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.copyValue=value;if(window.copyFails)throw Error('Fixture clipboard denied')}}});
  window.fixtureReaders=[];window.FileReader=class{readAsDataURL(){window.fixtureReaders.push(this)}};
 });
 await page.goto(url);await page.waitForFunction(()=>window.fixtureReady);
 await check('U08-E-source','Private exact launch fields, source revision, no launch or provider action',async()=>{
  await show('external');await page.getByRole('button',{name:'Edit Fixture agent'}).click();
  await expect(page.getByLabel('Command',{exact:true})).toHaveValue('/inert/not-a-binary');
  await expect(page.getByLabel('Arguments — one per line')).toHaveValue('\ntwo\nlines\n--token-file\n/inert token');
  await page.getByText('Working directories',{exact:true}).click();await expect(page.getByLabel('Launch directory (optional)')).toHaveValue('/inert launch ');
  await page.getByLabel('Name',{exact:true}).fill('Renamed');await page.getByRole('button',{name:'Save connection',exact:true}).click();
  const calls=await page.evaluate(()=>window.calls);assert.deepEqual(calls.map(c=>c.name),['externalAgents.list','externalAgents.get','externalAgents.save']);
  assert.deepEqual(calls.at(-1).args,{agent:{...await page.evaluate(()=>window.fixtureAgent),label:'Renamed'},expectedRevision:'source-r1'});
  await expect(page.getByRole('alert')).toContainText('duplicate');await expect(page.getByLabel('Name',{exact:true})).toHaveValue('Renamed');
 });
 await check('U08-E-binary','Executable refusal preserves edit; Cancel makes no mutation',async()=>{
  await page.evaluate(()=>window.mode='binary');await page.getByRole('button',{name:'Save connection',exact:true}).click();await expect(page.getByRole('alert')).toContainText('executable unavailable');
  await page.getByRole('button',{name:'Cancel',exact:true}).click();await expect(page.getByRole('button',{name:'Add external agent',exact:true})).toBeVisible();
 });
 await check('U08-E-load-error','Failed source refresh reports unavailable, explicit refresh recovers',async()=>{
  await page.evaluate(()=>window.readFailure=true);await page.getByRole('button',{name:'Refresh connections'}).click();await expect(page.getByRole('alert')).toContainText('source unavailable');
  await page.evaluate(()=>window.readFailure=false);await page.getByRole('button',{name:'Refresh connections'}).click();await expect(page.getByRole('alert')).toHaveCount(0);
 });
 await check('U08-E-unknown','Unknown structured receipt fences edits and reuses same command identity/arguments',async()=>{
  await page.getByRole('button',{name:'Add external agent',exact:true}).click();await page.getByLabel('Name',{exact:true}).fill('Unknown');await page.getByLabel('Command',{exact:true}).fill('/inert/unknown');
  await page.evaluate(()=>window.mode='unknown');await page.getByRole('button',{name:'Save connection',exact:true}).click();
  await expect(page.getByLabel('Name',{exact:true})).toBeDisabled();await expect(page.getByRole('button',{name:'Cancel',exact:true})).toBeDisabled();
  await page.getByRole('button',{name:'Check the same change',exact:true}).click();const saves=await page.evaluate(()=>window.calls.filter(c=>c.name==='externalAgents.save').slice(-2));assert.deepEqual(saves[0],saves[1]);
  await page.evaluate(()=>window.mode='readback');await page.getByRole('button',{name:'Check the same change',exact:true}).click();await expect(page.getByRole('status')).toContainText('Connection saved');
 });
 await check('U08-B-name-image-gesture','Clicking Use this image after editing name submits both intentions exactly once',async()=>{
  await show('branding');await page.getByLabel('Or upload an icon').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:Buffer.from('inert')});
  await page.evaluate(()=>{const r=window.fixtureReaders.at(-1);r.result='data:image/png;base64,TkVX';r.onload()});
  await expect(page.getByRole('button',{name:'Use this image'})).toBeVisible();
  await page.getByLabel('App name',{exact:true}).fill('Together');await page.evaluate(()=>window.mode='late');await page.getByRole('button',{name:'Use this image'}).click();
  const calls=await page.evaluate(()=>window.calls);assert.deepEqual(calls.map(c=>[c.name,c.args]),[['instanceBranding.update',{patch:{name:'Together',image:'TkVX'}}]]);
  await page.evaluate(()=>window.finishBranding({accepted:true,result:{...window.fixtureBranding,name:'Together',customIcon:true,revision:'r2'}}));
  await expect(page.getByRole('button',{name:'Use this image'})).toHaveCount(0);
  await expect(page.getByLabel('App name',{exact:true})).toHaveValue('Together');await expect(page.locator('.a-instance-preview img')).toHaveAttribute('src','/instance-icon/192.png?v=r2');
 });
 for(const [id,mime,bytes,error] of [['invalid','image/svg+xml',10,'PNG, JPEG, or WebP'],['large','image/png',2*1024*1024+1,'smaller than 2 MB']])await check(`U08-B-${id}`,'Invalid upload rejected before producer call',async()=>{
  await show('branding');await page.getByLabel('Or upload an icon').setInputFiles({name:'fixture',mimeType:mime,buffer:Buffer.alloc(bytes)});await expect(page.getByRole('alert')).toContainText(error);assert.deepEqual(await callNames(),[]);
 });
 await check('U08-B-late-selection','New file wins over late older read; cancel and reset fence reads',async()=>{
  await show('branding');const upload=page.getByLabel('Or upload an icon');
  await upload.setInputFiles({name:'one.png',mimeType:'image/png',buffer:Buffer.from('inert')});await upload.setInputFiles({name:'two.png',mimeType:'image/png',buffer:Buffer.from('inert')});
  await page.evaluate(()=>{const [old,next]=window.fixtureReaders.slice(-2);next.result='data:image/png;base64,TkVX';next.onload();old.result='data:image/png;base64,T0xE';old.onload()});
  await expect(page.locator('.a-instance-preview img')).toHaveAttribute('src','data:image/png;base64,TkVX');await page.getByRole('button',{name:'Cancel image'}).click();await expect(page.getByRole('button',{name:'Use this image'})).toHaveCount(0);
  await upload.setInputFiles({name:'three.png',mimeType:'image/png',buffer:Buffer.from('inert')});await page.getByRole('button',{name:'Reset name & icon'}).click();
  await page.evaluate(()=>{const r=window.fixtureReaders.at(-1);r.result='data:image/png;base64,T0xE';r.onload()});await expect(page.getByRole('button',{name:'Use this image'})).toHaveCount(0);
  assert.deepEqual(await callNames(),['instanceBranding.reset']);
 });
 await check('U08-B-read-error','FileReader error is local and leaves no preview',async()=>{
  await show('branding');await page.getByLabel('Or upload an icon').setInputFiles({name:'bad.png',mimeType:'image/png',buffer:Buffer.from('inert')});await page.evaluate(()=>window.fixtureReaders.at(-1).onerror());await expect(page.getByRole('alert')).toContainText('Could not read');assert.deepEqual(await callNames(),[]);
 });
 await check('U08-B-late-receipt','Newer server snapshot wins over old action receipt; failed name stays editable',async()=>{
  await show('branding');await page.getByLabel('App name',{exact:true}).fill('Keep me');await page.getByLabel('App name',{exact:true}).press('Enter');await expect(page.getByRole('alert')).toContainText('refused');await expect(page.getByLabel('App name',{exact:true})).toHaveValue('Keep me');
  await page.getByLabel('App name',{exact:true}).press('Escape');await page.evaluate(()=>window.mode='late');await page.getByRole('button',{name:'Teal icon',exact:true}).click();
  await page.evaluate(()=>window.snapshot({instanceBranding:{...window.fixtureBranding,name:'Newer',revision:'r3',color:'#2563eb'}}));
  await page.evaluate(()=>window.finishBranding({accepted:true,result:{...window.fixtureBranding,revision:'r2',color:'#0f766e'}}));await expect(page.getByLabel('App name',{exact:true})).toHaveValue('Newer');await expect(page.getByRole('button',{name:'Blue icon',exact:true})).toHaveAttribute('aria-pressed','true');
 });
 await check('U08-B-color-options','Eight fixed colors plus appearance use exact inert patches; no implicit upload',async()=>{
  await show('branding');
  for(const [name,color] of [['Indigo','#4f46e5'],['Blue','#2563eb'],['Teal','#0f766e'],['Green','#15803d'],['Orange','#c2410c'],['Rose','#be123c'],['Purple','#7e22ce'],['Slate','#475569']]){
   await page.getByRole('button',{name:name+' icon',exact:true}).click();assert.deepEqual(await page.evaluate(()=>window.calls.at(-1).args),{patch:{color,image:''}});
  }
  await page.getByRole('button',{name:'Use appearance accent'}).click();assert.deepEqual(await page.evaluate(()=>window.calls.at(-1).args),{patch:{color:'',image:''}});
 });
 for(const [permission,message] of [['default','also needs permission'],['denied','are blocked'],['granted','has permission'],['unsupported','does not support']])await check(`U08-N-permission-${permission}`,'Permission help reflects synthetic browser state without native request',async()=>{
  await page.evaluate(p=>{if(p==='unsupported')delete window.Notification;else Object.defineProperty(window,'Notification',{configurable:true,value:{get permission(){return window.fixturePermission}}});window.fixturePermission=p},permission);
  await show('notifications');await expect(page.locator('#notify-permission')).toContainText(message);assert.deepEqual(await callNames(),[]);
  if(permission==='default'){await page.getByRole('button',{name:'Allow browser notifications'}).click();assert.deepEqual(await callNames(),['notification.request'])}
 });
 await check('U08-N-live-permission','Focus refresh updates permission explanation without native delivery',async()=>{
  await page.evaluate(()=>{Object.defineProperty(window,'Notification',{configurable:true,value:{get permission(){return window.fixturePermission}}});window.fixturePermission='denied';window.dispatchEvent(new Event('focus'))});await expect(page.locator('#notify-permission')).toContainText('are blocked');
  await page.evaluate(()=>{window.fixturePermission='granted';window.dispatchEvent(new Event('amplifier:notification-permission'))});await expect(page.locator('#notify-permission')).toContainText('has permission');
 });
 await check('U08-N-topic-copy-token-failure','Private topic/token, clipboard success/fallback, exact save args and refused-save retention',async()=>{
  await show('notifications');await page.getByText('Set up phone notifications',{exact:true}).focus();await page.keyboard.press('Enter');await page.getByRole('button',{name:'Create a name'}).click();
  const topic=page.locator('#notify-topic');assert.match(await topic.inputValue(),/^amplifier-[a-f0-9]{20}$/);await expect(topic).toHaveAttribute('type','password');await expect(topic).toHaveAttribute('data-private','true');
  await page.getByRole('button',{name:'Copy topic name'}).click();assert.equal(await page.evaluate(()=>window.copyValue),await topic.inputValue());
  await page.evaluate(()=>window.copyFails=true);await page.getByRole('button',{name:'Copy topic name'}).click();await expect(page.locator('.a-check-result[role="status"]')).toContainText('Select and copy');
  assert.equal(await topic.evaluate(n=>n.selectionEnd-n.selectionStart), (await topic.inputValue()).length);
  await topic.fill('u08-synthetic-private-topic');await page.getByText('Server & account',{exact:true}).click();await page.getByLabel('Access token (optional)',{exact:true}).fill('u08-synthetic-private-token');
  await page.getByLabel('Notification server',{exact:true}).fill('https://ntfy.invalid');await page.getByRole('button',{name:'Save phone connection'}).click();
  const save=await page.evaluate(()=>window.calls.filter(c=>c.name==='notifications.save').at(-1));assert.deepEqual(save.args,{patch:{server:'https://ntfy.invalid',enabled:false,topic:'u08-synthetic-private-topic',token:'u08-synthetic-private-token'}});
  await expect(page.getByRole('alert')).toContainText('entries are kept');await expect(topic).toHaveValue('u08-synthetic-private-topic');await expect(page.locator('#notify-token')).toHaveValue('u08-synthetic-private-token');
 });
 await check('U08-N-async-readback','Mismatched status cannot settle save; failure retains secrets; newer edits survive success',async()=>{
  await page.evaluate(()=>window.mode='pending');await page.getByRole('button',{name:'Save phone connection'}).click();await expect(page.getByRole('button',{name:'Saving…'})).toBeDisabled();
  await page.evaluate(()=>window.snapshot({actionStatus:{'notifications.save':{commandId:'other',phase:'ready'}}}));await expect(page.getByRole('button',{name:'Saving…'})).toBeDisabled();
  await page.evaluate(()=>window.settleNotification('error'));await expect(page.getByRole('alert')).toContainText('Fixture save failed');await expect(page.locator('#notify-token')).toHaveValue('u08-synthetic-private-token');
  await page.getByRole('button',{name:'Save phone connection'}).click();await page.locator('#notify-topic').fill('u08-newer-topic');await page.locator('#notify-token').fill('u08-newer-token');
  await page.evaluate(()=>window.settleNotification('ready'));await expect(page.locator('#notify-topic')).toHaveValue('u08-newer-topic');await expect(page.locator('#notify-token')).toHaveValue('u08-newer-token');
  await page.getByRole('button',{name:'Save phone connection'}).click();await page.evaluate(()=>window.settleNotification('ready'));await expect(page.locator('#notify-topic')).toHaveValue('');await expect(page.locator('#notify-token')).toHaveValue('');
 });
 for(const [id,field] of [['notify-desktop','desktop'],['notify-needs-input','needsInput'],['notify-completion-badge','completionBadge'],['notify-preview','preview']])await check(`U08-N-toggle-${field}`,'Toggle sends only its own preference and stays pending until matching status',async()=>{
  await show('notifications');await page.evaluate(()=>window.mode='pending');await page.locator('#'+id).click();const calls=await page.evaluate(()=>window.calls);assert.deepEqual(calls[0].args,{patch:{[field]:field!=='desktop'}});await expect(page.locator('#'+id)).toBeDisabled();await page.evaluate(()=>window.settleNotification('error'));await expect(page.locator('#'+id)).toBeEnabled();
 });
 await check('U08-N-phone-requires-topic','Enabling an unconfigured phone is draft-only; missing topic cannot save',async()=>{
  await show('notifications');await page.getByRole('checkbox',{name:/On another device/}).check();
  await expect(page.locator('#notify-topic')).toBeVisible();await expect(page.getByRole('button',{name:'Save phone connection'})).toBeDisabled();assert.deepEqual(await callNames(),['view.update']);
  await page.locator('#notify-topic').fill('u08-enabled-topic');await page.getByRole('button',{name:'Save phone connection'}).click();assert.deepEqual(await page.evaluate(()=>window.calls.at(-1).args),{patch:{server:'https://ntfy.sh',enabled:true,topic:'u08-enabled-topic'}});
 });
 await check('U08-N-saved-secrets','Saved topic/token remain undisclosed; blank keeps both, configured toggle sends enabled only',async()=>{
  await show('notifications',{notificationSettings:{enabled:true,topicConfigured:true,tokenConfigured:true,server:'https://ntfy.sh'}});
  await expect(page.locator('#notify-topic')).toHaveValue('');await expect(page.locator('#notify-topic')).toHaveAttribute('placeholder','Leave blank to keep your saved topic');
  await page.getByText('Server & account',{exact:true}).click();await expect(page.locator('#notify-token')).toHaveValue('');await expect(page.locator('#notify-token')).toHaveAttribute('placeholder','Leave blank to keep saved token');
  await page.locator('#notify-server').fill('https://alternate.invalid');await page.getByRole('button',{name:'Save phone connection'}).click();assert.deepEqual(await page.evaluate(()=>window.calls.at(-1).args),{patch:{server:'https://alternate.invalid',enabled:true}});
  await page.getByRole('checkbox',{name:/On another device/}).click();assert.deepEqual(await page.evaluate(()=>window.calls.filter(c=>c.name==='notifications.save').at(-1).args),{patch:{enabled:false}});
 });
 await check('U08-N-telegram-private-outbound','Masked Telegram entries, outbound-only note, exact save patch, cleared after matching completion',async()=>{
  await show('notifications');await page.evaluate(()=>window.mode='pending');await page.getByRole('checkbox',{name:'Telegram',exact:true}).check();
  await expect(page.getByText('Telegram is outbound only.',{exact:false})).toBeVisible();
  const bot=page.locator('#notify-telegram-token'),chat=page.locator('#notify-telegram-chat');
  for(const input of [bot,chat]){await expect(input).toHaveAttribute('type','password');await expect(input).toHaveAttribute('autocomplete','off');await expect(input).toHaveAttribute('data-private','true')}
  await expect(page.getByRole('button',{name:'Save Telegram connection'})).toBeDisabled();
  await bot.fill('123:u08-synthetic-bot-token');await chat.fill('-100200300');await page.getByRole('button',{name:'Save Telegram connection'}).click();
  assert.deepEqual(await page.evaluate(()=>window.calls.filter(c=>c.name==='notifications.save').map(c=>c.args)),[{patch:{telegramEnabled:true,telegramBotToken:'123:u08-synthetic-bot-token',telegramChatId:'-100200300'}}]);
  await page.evaluate(()=>window.settleNotification('ready',{notificationSettings:{telegramEnabled:true,telegramBotTokenConfigured:true,telegramChatIdConfigured:true,server:'https://ntfy.sh'}}));
  await expect(bot).toHaveValue('');await expect(chat).toHaveValue('');await expect(page.locator('main')).not.toContainText('u08-synthetic-bot-token');await expect(page.locator('main')).not.toContainText('-100200300');
 });
 await check('U08-N-quiet-hours','Quiet-hours switch and schedule send exact patches',async()=>{
  await show('notifications');await page.evaluate(()=>window.mode='pending');await page.getByRole('checkbox',{name:'Quiet hours',exact:true}).check();
  assert.deepEqual(await page.evaluate(()=>window.calls.at(-1).args),{patch:{quietHoursEnabled:true}});
  await page.evaluate(()=>window.settleNotification('ready',{notificationSettings:{quietHoursEnabled:true,quietHoursStart:'22:00',quietHoursEnd:'07:00',quietHoursTimezone:''}}));
  await page.getByLabel('Start',{exact:true}).fill('23:15');await page.getByLabel('Time zone (optional)',{exact:true}).fill('Europe/London');await page.getByRole('button',{name:'Save quiet hours'}).click();
  assert.deepEqual(await page.evaluate(()=>window.calls.at(-1).args),{patch:{quietHoursStart:'23:15',quietHoursEnd:'07:00',quietHoursTimezone:'Europe/London'}});
 });
 await check('U08-N-test-delivery','One explicit test per click; only the matching command result is read and shown per channel',async()=>{
  await show('notifications');await page.getByLabel('Send to',{exact:true}).selectOption('ntfy');await page.getByRole('button',{name:'Send test notification'}).click();
  await expect(page.getByRole('button',{name:'Sending\u2026'})).toBeDisabled();assert.deepEqual(await page.evaluate(()=>window.calls.map(c=>[c.name,c.args])),[['notifications.test',{channel:'ntfy'}]]);
  await page.evaluate(()=>window.settleTest({phase:'ready',error:null,result:{testedAt:1,quietHoursActive:true,channels:{ntfy:{status:'sent',detail:'Test notification accepted for delivery.'},telegram:{status:'skipped',detail:'Not requested.'}}}}));
  const outcome=page.locator('[data-part="notification-test-result"]');for(const text of ['ntfy: Sent','Telegram: Not sent','Not requested.','Quiet hours are active'])await expect(outcome).toContainText(text);
  assert.equal((await page.evaluate(()=>window.resultReads)).length,1);
 });
 // Every finite application state and source status is enumerated below, not a visit count.
 const appStates=['not_checked','update','current','check_failed','release_channel_needed','historical'];
 for(const status of appStates)await check(`U08-U-app-${status}`,'Application status '+status+'; unified hero omits legacy app-status row and sends no updater action',async()=>{
  await show('updates',{updates:{application:{...await page.evaluate(()=>window.fixtureApplication),status,latest:status==='update'?'v1.0.1':'v1.0.0'},items:[]}});
  await expect(page.locator('.a-app-update-status')).toHaveCount(0);
  await expect(page.locator('.a-update-version-line')).toContainText(status==='update'?'Amplifier 1.0.0 · Latest v1.0.1':'Amplifier 1.0.0');
  if(status==='update')await expect(page.locator('[data-action="updates.install"]')).toHaveText('Update Amplifier');
  else await expect(page.locator('[data-action="updates.install"]')).toHaveCount(0);
  await expect(page.locator('[data-part="ecosystem-update-details"] > summary')).toHaveText(status==='check_failed'?'Advanced details · update issue':'Advanced details');
  assert.equal((await callNames()).some(n=>n.startsWith('updates.')),false);
 });
 const phases=[['checking','Checking for updates'],['staging','Updating Amplifier'],['validating','Updating Amplifier'],['activating','Updating Amplifier'],['error','Updates need attention'],['interrupted','Updates need attention']];
 for(const [phase,title] of phases)await check(`U08-U-phase-${phase}`,'Overall status '+title+' and no inferred completion',async()=>{
  await show('updates',{updates:{application:await page.evaluate(()=>window.fixtureApplication),items:[],phase,currentStatus:{status:['error','interrupted'].includes(phase)?'action-required':'working',title,detail:'Current host update phase',actionRequired:['error','interrupted'].includes(phase)}}});await expect(page.locator('.a-update-overall h4')).toHaveText(title);assert.equal((await callNames()).some(n=>n.startsWith('updates.')),false);
 });
 const pendingCases=[['queued',{pendingApp:{latest:'v1.0.1'}},'Waiting for work to finish'],['restarting',{pendingRestart:{requestStatus:'accepted'}},'Restarting Amplifier'],['restart-unknown',{pendingRestart:{requestStatus:'uncertain'}},'Waiting for restart confirmation'],['restart-rejected',{pendingRestart:{requestStatus:'rejected'}},'Updates need attention'],['replacement-unknown',{pendingReplacement:{attemptId:'unknown'}},'Updates need attention'],['adoption',{pendingRelease:'fixture',plan:{activation:'per-worker'}},'Finishing your update'],['complete',{sequence:{stage:'complete'}},'You’re up to date']];
 for(const [id,patch,title] of pendingCases)await check(`U08-U-${id}`,'Pending and unknown status remains distinct from completed update',async()=>{
  await show('updates',{updates:{application:await page.evaluate(()=>window.fixtureApplication),items:[],...patch,currentStatus:{status:id==='complete'?'current':id==='restart-rejected'||id.includes('unknown')?'action-required':'working',title,detail:'Current host update outcome',actionRequired:id==='restart-rejected'||id.includes('unknown')}}});await expect(page.locator('.a-update-overall h4')).toHaveText(title);if(id.includes('unknown'))await expect(page.locator('[data-action="updates.install"]')).toHaveCount(0);
 });
 for(const status of ['current','working','waiting','retrying','available','protected','action-required','unverified','unchecked','future-status'])await check(`U08-U-host-status-${status}`,'Host-owned current title/detail is preserved without inferring recovery',async()=>{
  await show('updates',{updates:{application:await page.evaluate(()=>window.fixtureApplication),items:[],currentStatus:{status,title:'Fixture '+status,detail:'Authoritative inert status',actionRequired:status==='action-required',action:'sources'}}});
  await expect(page.locator('.a-update-overall h4')).toHaveText('Fixture '+status);await expect(page.locator('#update-action-status')).toHaveText('Authoritative inert status');
 });
 await check('U08-U-intervals','Legacy interval retained without schedule UI; channel and Keep Amplifier up to date send exact patches',async()=>{
  await show('updates',{settings:{updates:{intervalHours:6}},view:{maintenanceDraft:{updatesExpanded:true}}});
  await expect(page.locator('#update-frequency')).toHaveCount(0);
  await expect(page.locator('#update-frequency-saved')).toHaveCount(0);
  await expect(page.getByRole('checkbox')).toHaveCount(1);
  assert.equal((await callNames()).includes('settings.update'),false);
  assert.deepEqual(await page.locator('#update-channel option').evaluateAll(ns=>ns.map(n=>n.value)),['recommended','preview','experimental']);
  for(const value of ['preview','experimental','recommended'])await page.locator('#update-channel').selectOption(value);
  await page.getByRole('checkbox',{name:'Keep Amplifier up to date',exact:true}).click();
  await page.evaluate(()=>window.snapshot({settings:{updates:{intervalHours:6,autoInstall:false}}}));
  await page.getByRole('checkbox',{name:'Keep Amplifier up to date',exact:true}).click();
  assert.deepEqual(await page.evaluate(()=>window.calls.filter(c=>c.name==='settings.update').map(c=>c.args)),[
   {patch:{updates:{channel:'preview'}}},
   {patch:{updates:{channel:'experimental'}}},
   {patch:{updates:{channel:'recommended'}}},
   {patch:{updates:{autoInstall:false}}},
   {patch:{updates:{autoCheck:true,autoInstall:true}}},
  ]);
 });
 await check('U08-U-sources-components','All 11 historical source statuses; 4 result statuses; private/unsupported result fields absent',async()=>{
  const statuses=['skipped','update','current','pinned','check_failed','local_changes','not_checked','release_channel_needed','historical','unexpected','check_failed'];
  const items=statuses.map((status,i)=>({id:'source-'+i,label:'amplifier-bundle-fixture-'+i,status,kind:'history',ref:'main',usage:i===10?'unknown':'configured',updateTier:i%2?'other':'included',packageCount:2,members:[{id:'member-'+i,package:'Fixture package '+i,kind:'bundle'},{id:'companion-'+i,package:'Fixture companion '+i,kind:'module'}]}));
  await show('updates',{view:{maintenanceDraft:{updatesExpanded:true}},updates:{application:await page.evaluate(()=>window.fixtureApplication),items,componentResults:['failed','dependency-held','awaiting-adoption','updated','unsupported'].map((status,i)=>({id:'source-'+i,status,revision:'a'.repeat(40),detail:'PRIVATE-IGNORED',url:'https://private.invalid'}))}});
  await page.locator('[data-part="historical-source-settings"] > summary').click();
  await expect(page.locator('#historical-source-settings-list > li')).toHaveCount(11);await expect(page.locator('[aria-label="Component update results"] li')).toHaveCount(4);await expect(page.locator('main')).not.toContainText('PRIVATE-IGNORED');
  const labels=['This version was skipped','Update available','Current','Fixed version (kept as configured)','Check failed','Local changes','Not checked','Release channel not configured','Older saved configuration','unexpected','Check failed'];
  for(let i=0;i<labels.length;i++){
   const row=page.locator(`#historical-source-settings-list strong[title="amplifier-bundle-fixture-${i}"]`).locator('xpath=ancestor::li[1]');
   await expect(row.locator('svg').first()).toHaveAttribute('aria-label',labels[i]);
  }
  for(const [i,label] of ['Failed — working version retained','Dependency-held — working version retained','Awaiting adoption','Updated'].entries()){
   const row=page.locator('[aria-label="Component update results"] li').nth(i);await expect(row).toContainText('amplifier-bundle-fixture-'+i);await expect(row).toContainText(label);
  }
  await expect(page.locator('main')).toContainText('Awaiting adoption is not a completed update');await expect(page.locator('main')).toContainText('Usage unknown; it may still be needed.');
  await page.locator('#filter-historical-source-settings').fill('no-fixture-match');
  await expect(page.locator('#historical-source-settings-list > li')).toHaveCount(0);await expect(page.locator('#filter-historical-source-settings').locator('xpath=../..')).toContainText('No matches');
  await page.getByRole('button',{name:'Clear filter update sources',exact:true}).click();await expect(page.locator('#historical-source-settings-list > li')).toHaveCount(11);
  for(const summary of await page.locator('#historical-source-settings-list summary').all())await summary.click();await expect(page.locator('#historical-source-settings-list')).toContainText('Fixture package 0');
 });
 await check('U08-U-notice-missing-late','Missing notice details explain waiting; late content becomes reviewable without invented updater work',async()=>{
  const application=await page.evaluate(()=>window.fixtureApplication),item={id:'release-notice:v1.0.0:fixture',page:'updates',fingerprint:'fp1',read:false};
  await show('updates',{updates:{application:{...application,releaseNotes:undefined},items:[]},attention:{items:[item]}});
  await page.getByText('Important changes',{exact:true}).click();await expect(page.getByRole('region',{name:'High-impact changes'})).toContainText('Loading release notes');
  assert.equal((await callNames()).includes('attention.read'),false);
  await page.evaluate(({application})=>window.snapshot({updates:{application:{...application,releaseNotes:[{version:'v1.0.0',title:'Installed alias',changes:['Fixture'],notices:[{id:'fixture',title:'Late impact',detail:'Inert detail',action:'Inspect fixture'}]}]},items:[]}}),{application});
  await expect(page.getByRole('region',{name:'High-impact changes'})).toContainText('Late impact');await expect(page.getByRole('region',{name:'High-impact changes'})).toContainText('Installed');
  await page.getByText('Changelog',{exact:true}).click();await expect(page.locator('.a-release-entry')).toHaveAttribute('open','');await expect(page.locator('.a-release-entry')).not.toContainText('Earlier release');
 });
 await check('U08-U-history-notices','Installed/upcoming/earlier history and high-impact notice visible, authored text escaped',async()=>{
  const note={version:'1.0.1',title:'<script>not executable</script>',date:'2026-11-21',changes:['Fixture change'],notices:[{id:'fixture',title:'Fixture impact',detail:'Review synthetic scope',action:'Inspect fixture only'}]};
  await show('updates',{updates:{application:{...await page.evaluate(()=>window.fixtureApplication),releaseNotes:[note,{...note,version:'1.0.0',notices:[]},{...note,version:'0.9.0',date:'invalid',notices:[]}]},items:[]},attention:{items:[{id:'release-notice:1.0.1:fixture',page:'updates',fingerprint:'fp1',read:false}]}});
  await page.getByText('Changelog',{exact:true}).click();await expect(page.getByRole('region',{name:'Changelog'})).toContainText('Installed');await expect(page.getByRole('region',{name:'Changelog'})).toContainText('Upcoming');await expect(page.getByRole('region',{name:'Changelog'})).toContainText('Earlier release');
  await expect(page.getByRole('region',{name:'Changelog'})).toContainText('<script>not executable</script>');await expect(page.locator('main script')).toHaveCount(0);
  await page.getByText('Important changes',{exact:true}).click();await expect(page.getByRole('region',{name:'High-impact changes'})).toContainText('Fixture impact');
  assert.equal((await callNames()).some(n=>n.startsWith('updates.')),false);
 });
 for(const [id,notes,expected] of [['missing',undefined,'Loading release notes'],['empty',[],'No release notes are included'],['malformed',{},'could not be read']])await check(`U08-U-notes-${id}`,'Missing/empty/malformed release data has a distinct explanation',async()=>{
  await show('updates',{updates:{application:{...await page.evaluate(()=>window.fixtureApplication),releaseNotes:notes},items:[]}});await page.getByText('Changelog',{exact:true}).click();await expect(page.getByRole('region',{name:'Changelog'})).toContainText(expected);
 });
 await check('U08-U-actions-refused','Check/install/Retry/Skip exact target args, default refusal, no actual effects',async()=>{
  await show('updates',{view:{maintenanceDraft:{updatesExpanded:true}},updates:{application:{...await page.evaluate(()=>window.fixtureApplication),status:'update',latest:'v1.0.1'},items:[],pendingSmartTools:[{previous:'old',resultId:'fixture-tool-result',component:'Inert tool',failure:{reason:'smart-tool-startup-failed'}}]}});
  await page.locator('[data-action="updates.check"]').last().click();await page.locator('[data-action="updates.install"]').click();await page.getByRole('button',{name:'Retry this tool'}).click();await page.getByRole('button',{name:'Skip this version'}).click();
  const calls=await page.evaluate(()=>window.calls.filter(c=>c.name.startsWith('updates.')));assert.deepEqual(calls.map(c=>[c.name,c.args]),[['updates.check',{}],['updates.install',{}],['updates.smartToolRetry',{id:'fixture-tool-result'}],['updates.smartToolSkip',{id:'fixture-tool-result'}]]);assert.ok(calls.every(c=>c.disposition==='refused-default'));
 });
 await check('U08-U-busy-blocks','Active work disables Check/Retry/Skip and removes install; return only updates fixture view',async()=>{
  await show('updates',{view:{maintenanceDraft:{updatesExpanded:true}},updates:{application:await page.evaluate(()=>window.fixtureApplication),items:[],phase:'validating',pendingSmartTools:[{previous:'old',resultId:'fixture-tool-result',failure:{reason:'smart-tool-startup-failed'}}]}});
  for(const action of ['updates.check','updates.smartToolRetry','updates.smartToolSkip'])await expect(page.locator('[data-action="'+action+'"]')).toBeDisabled();await expect(page.locator('[data-action="updates.install"]')).toHaveCount(0);
  await page.getByRole('button',{name:'Return to chat'}).click();assert.deepEqual(await page.evaluate(()=>window.calls.at(-1).args),{patch:{panel:null}});
 });
 assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.networkRefusals,[]);
 report.status='passed';
}finally{
 await writeFile(resolve(output,'u08-browser-report.json'),JSON.stringify(report,null,2)+'\n');
 await context?.close();await browser?.close();await new Promise(done=>server.close(done));
}
console.log(JSON.stringify({packet:report.packet,status:report.status,cases:report.cases.length,pageErrors:report.pageErrors,output}));
