// Real UIUsePanel/UIUseSetup; literal inert HTTP peer matching Unified ui_use.py.
// No browser executor, screen capture, provider, install, device or public network.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {build,stop} from 'esbuild';
import {chromium,expect} from '@playwright/test';
const output=resolve(process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/ui-use-controls-browser');
await mkdir(output,{recursive:true});
const compilation=await build({
 stdin:{resolveDir:process.cwd(),loader:'jsx',contents:`
 import React from 'react';import {createRoot} from 'react-dom/client';
 import {UIUsePanel} from './src/ui-use';import {UIUseSetup} from './src/ui-use-setup';
 import './src/base.css';import './src/reference.css';import './src/settings-everyday.css';
 const root=createRoot(document.getElementById('amp-one'));
 let generation=0,config={};window.actionCalls=[];
 const act=async(name,args,meta={})=>{
  window.actionCalls.push({name,args,meta});
  if(name==='view.update')return {accepted:true};
  if(name!=='updates.featureInstall')throw Error('Fixture refuses '+name);
  const response=await fetch('/api/actions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:name,args,id:meta.id})});
  const value=await response.json();
  if(!response.ok||!value.accepted)throw Object.assign(Error(value.error||'Unconfirmed installation request'),{requestPath:'/api/actions',status:response.status,unconfirmed:response.status>=500});
  return value;
 };
 function render(){root.render(<div data-scene={generation}>
  {config.setup?<UIUseSetup key={generation} kind="browser" state={{updates:config.updates||{}}} act={act} report={config.report}/>:
   <UIUsePanel key={generation} state={{selectedSessionId:'fixture-chat',updates:config.updates||{}}} session={{id:config.sid||'fixture-chat'}} act={act}/>}
 </div>)}
 window.scene=value=>{config=value||{};generation++;render();return generation};
 window.switchSession=id=>{config={...config,sid:id};render()};
 window.receipts=updates=>{config={...config,updates};render()};
 window.fixtureReady=true;
 `},
 bundle:true,write:false,outdir:'memory',format:'iife',platform:'browser',
 resolveExtensions:['.js','.jsx','.json'],
});
// Compilation is complete before Chromium starts; do not retain its service
// alongside the browser in the shared, bounded fixture environment.
await stop();
const js=compilation.outputFiles.find(f=>f.path.endsWith('.js')).text;
const css=compilation.outputFiles.find(f=>f.path.endsWith('.css')).text;
// Fixed 1x1 benign transparent PNG. These are not captured screen/browser pixels.
const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j9ZkAAAAASUVORK5CYII=','base64');
const browserImage=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD3+iiigD//2Q==','base64');
const csrf='0'.repeat(64),sid='fixture-chat',host='inert-host-v33';
const managed={id:'managed',label:'Amplifier browser',kind:'browser',location:'server',ready:true,detail:'Private browser for this chat. Sign in using its live view.'};
const connected={id:'fixture-device:tab-one',label:'Public synthetic device · Selected tab',kind:'browser',location:'connected-device',ready:true,fullTab:true,detail:'One selected tab across pages until Stop.'};
function status(patch={}){
 return {sessionId:sid,csrf,hostInstanceId:host,preferences:{target:'managed',selection:'configured'},target:'managed',targets:[managed,connected],
  featureSetup:{supported:true,appRevision:'0'.repeat(40),appVersion:'0.0.0',installedExtras:[],pending:false,action:'updates.featureInstall',feature:'native-desktop',
   features:[{id:'native-desktop',label:'Native screen observation',installed:false,requiresConversationUpdate:false},{id:'managed-browser',label:'Amplifier browser',installed:false,requiresConversationUpdate:false},
    ...[['openai','OpenAI decisions','provider-openai'],['azure','Microsoft Decision-1','provider-azure-openai'],['jev','Jev decisions','provider-jev'],['local','Local decision service connection','provider-local-decisions']].map(([id,label,providerModule])=>({id:'decisions-'+id,label,installed:false,providerModule,requiresConversationUpdate:true}))],
   detail:'Add native observation to this same app revision, preserving installed components and optional features. The app restarts when all work is idle. This installs no desktop-control grant and requests no OS permission.'},
  stopped:false,opened:false,url:null,progress:null,connectUrl:'/connect',
  computer:{owner:'amplifier-bundle-computer-use',detail:'Computer tasks use the desktop configured for the chat runtime, which may be on the server. The extension controls web pages only.'},...patch};
}
let current=status(),getMode='ok',postMode='ok',actionMode='ok',frameMode='ok',desktopMode='ok';
const requests=[],forbidden=[],held=new Set(),slowTimers=new Set();
function hold(req,res,finish){held.add(finish);res.on('close',()=>held.delete(finish))}
function release(){for(const finish of [...held]){held.delete(finish);finish()}}
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://inert.invalid'),path=url.pathname;
 const json=(code,value)=>{if(!res.destroyed){res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value))}};
 const text=(code,value)=>{res.writeHead(code,{'Content-Type':'text/plain'});res.end(value)};
 if(path==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"></head><body><main id="amp-one"></main><script src="/fixture.js"></script></body></html>');return}
 if(path==='/fixture.js'){res.setHeader('Content-Type','application/javascript');res.end(js);return}
 if(path==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css);return}
 if(path==='/favicon.ico'){res.writeHead(204);res.end();return}
 let body;try{let raw='';for await(const chunk of req)raw+=chunk;if(raw)body=JSON.parse(raw)}catch{json(400,{error:'Invalid JSON'});return}
 const row={method:req.method,path,sid:url.searchParams.get('sessionId'),query:Object.fromEntries(url.searchParams),body,csrf:req.headers['x-connection-csrf']};
 requests.push(row);
 if(path==='/api/actions'&&req.method==='POST'){
  if(body?.action!=='updates.featureInstall'||body.args?.feature!=='managed-browser'||body.args?.hostInstanceId!==host||typeof body.id!=='string'){forbidden.push(row);json(400,{error:'Invalid inert feature request'});return}
  const accepted=()=>json(200,{accepted:true,revision:101,effects:[],requestId:body.id,stateRevision:101,hostInstanceId:host});
  const done=()=>actionMode==='unknown'?json(503,{error:'Synthetic lost ACK'}):actionMode==='refused'?json(409,{error:'Synthetic host changed'}):accepted();
  if(actionMode==='hold')hold(req,res,accepted);else done();return;
 }
 if(path==='/api/ui-use/v1/state'&&req.method==='GET'){
  const snapshot=structuredClone({...current,sessionId:row.sid});
  if(getMode==='slow'){
   row.startedAt=Date.now();
   const timer=setTimeout(()=>{slowTimers.delete(timer);row.settledAt=Date.now();json(200,snapshot)},5000);slowTimers.add(timer);
   res.on('close',()=>{clearTimeout(timer);slowTimers.delete(timer)});
   return;
  }
  if(getMode==='hold')hold(req,res,()=>json(200,snapshot));else if(getMode==='error')text(503,'Synthetic browser connection unavailable');else json(200,snapshot);return;
 }
 if(['/api/ui-use/v1/frame','/api/ui-use/v1/desktop-frame'].includes(path)&&req.method==='GET'){
  if(row.sid!==sid){forbidden.push(row);text(400,'Wrong synthetic chat');return}
  if((path.endsWith('/frame')?frameMode:desktopMode)==='error'){text(409,'Synthetic frame unavailable');return}
  const browserFrame=path.endsWith('/frame');
  res.writeHead(200,{'Content-Type':browserFrame?'image/jpeg':'image/png','Cache-Control':'no-store'});res.end(browserFrame?browserImage:image);return;
 }
 const operation=path.replace('/api/ui-use/v1/','');
 if(req.method==='POST'&&['browser','close','stop','resume','interact'].includes(operation)){
  try{
   assert.equal(row.sid,sid);assert.equal(row.csrf,csrf);assert.equal(req.headers['content-type'],'application/json');
   if(operation==='browser')assert.deepEqual(body,{action:'open',url:body.url,target:'managed'});
   else if(operation==='interact'){
    if(body.action==='click'){assert.deepEqual(Object.keys(body).sort(),['action','x','y']);assert.ok(body.x>=0&&body.x<1280&&body.y>=0&&body.y<900)}
    else if(body.action==='type'){assert.deepEqual(Object.keys(body).sort(),['action','text']);assert.equal(typeof body.text,'string');assert.ok(body.text.length<=4000)}
    else if(body.action==='key'){assert.deepEqual(Object.keys(body).sort(),['action','key']);assert.ok(['Tab','Enter','Escape','Backspace'].includes(body.key))}
    else {assert.deepEqual(Object.keys(body).sort(),['action','direction']);assert.equal(body.action,'scroll');assert.ok(['up','down'].includes(body.direction))}
   }else assert.deepEqual(body,{});
  }catch(error){forbidden.push({...row,error:error.message});text(400,error.message);return}
  const done=()=>{
   if(['blocked','denied','unknown'].includes(postMode)){json(200,{status:postMode,reason:'synthetic_'+postMode,recovery:'Synthetic '+postMode+'; keep the selected target and draft.',target:'managed'});return}
   if(postMode==='selector'){json(200,{status:'blocked',reason:'decision_selector_unavailable',recovery:'Synthetic selector unavailable; choose a configured decision model explicitly.',target:'managed'});return}
   if(postMode==='error'){text(503,'Synthetic action connection failed');return}
   if(operation==='browser')current={...current,opened:true,url:body.url};
   if(operation==='close')current={...current,opened:false,stopped:true,url:null};
   if(operation==='stop')current={...current,stopped:true};
   if(operation==='resume')current={...current,stopped:false};
   if(operation==='interact')current={...current,stopped:true};
   const {csrf:unused,...snapshot}=current;
   // browser.open returns an observation, not an action-acceptance wrapper.
   const observation={revision:'0'.repeat(64),state:{document:'inert-document',url:body?.url,title:'Synthetic static page',text:'Benign public test document',scroll:[0,0],viewport:[1280,900],elements:[],truncated:false},
    candidates:['SCROLL_DOWN','SCROLL_UP','WAIT','DONE','BLOCKED'].map(operation=>({id:operation.toLowerCase(),operation})),truncated:false,created_at:1,target:'managed'};
   json(200,operation==='browser'?observation:snapshot);
  };
  if(postMode==='hold'&&(operation!=='stop'||held.size===0))hold(req,res,done);else done();return;
 }
 forbidden.push(row);text(403,'Inert peer refuses all unselected endpoints');
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const origin=`http://127.0.0.1:${server.address().port}`;
const report={kind:'ED22.production-ui-use.inert-http',serverRevision:'f5c2290141da6fc5716f11355e31cc83b58a6bfb',cases:[],pageErrors:[],limits:[
 'Production UIUsePanel/UIUseSetup and CSS in isolated Chromium. Schema-shaped inert producer, not actual UI-use executor, app host, device or installation.',
 'Only fixed benign 1x1 JPEG/PNG served. No screenshot/pixel capture, public network, native grants, provider/model, real Stop/resume or settings persistence.',
 'DOM geometry, keyboard focus, accessibility tree and emulated media only; no physical zoom, pixels, assistive technology or conformance claim.',
 'Prior ten scope preference cases are reused separately, not counted as seven new leaves.',
]};
let browser,context,page;
const leaf=name=>'ED22.device.browser-computer.'+name;
const btn=name=>page.getByRole('button',{name,exact:true});
const address=()=>page.getByRole('textbox',{name:'Website address',exact:true});
const typing=()=>page.getByLabel('Type in browser',{exact:true});
const posts=()=>requests.filter(r=>r.method==='POST');
async function scene(patch={},config={}){
 release();current=status(patch);getMode='ok';postMode='ok';actionMode='ok';frameMode='ok';desktopMode='ok';
 await page.evaluate(()=>sessionStorage.clear());
 const generation=await page.evaluate(value=>window.scene(value),config);
 await expect(page.locator('[data-scene]')).toHaveAttribute('data-scene',String(generation));
 if(!config.setup)await expect(page.getByRole('combobox',{name:'Browser target',exact:true})).toBeVisible();
}
async function check(name,classes,run){
 if(process.env.UI_USE_CASES&&!process.env.UI_USE_CASES.split(',').includes(name))return;
 const row={leaf:leaf(name),classes,status:'running',requestStart:requests.length};report.cases.push(row);
 try{row.observed=await run();row.status='passed'}catch(error){row.status='failed';row.error=error.stack}
 finally{
  release();row.requests=requests.slice(row.requestStart);delete row.requestStart;
  // Private text is synthetic, nevertheless avoid retaining it in raw recorder output.
  for(const request of row.requests)if(request.body?.action==='type')request.body={action:'type',textSha256:createHash('sha256').update(request.body.text).digest('hex'),length:request.body.text.length};
 }
}
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:['--disable-dev-shm-usage','--no-sandbox'],});
 context=await browser.newContext({viewport:{width:1440,height:1100}});
 await context.route('**/*',route=>{
  if(new URL(route.request().url()).origin!==origin){forbidden.push({path:'external-origin',method:route.request().method()});return route.abort()}
  return route.continue();
 });
 page=await context.newPage();page.on('pageerror',error=>report.pageErrors.push(error.message));
 page.setDefaultTimeout(8000);
 await page.goto(origin);await page.waitForFunction(()=>window.fixtureReady);
 await check('slow-status',['initial GET takes 5000ms','success crosses 4000ms interval','successive refresh eventually visible','one periodic GET in flight'],async()=>{
  current=status({url:'https://public.invalid/slow-initial'});getMode='slow';const start=requests.length;
  const generation=await page.evaluate(()=>window.scene({}));
  await expect(page.locator('[data-scene]')).toHaveAttribute('data-scene',String(generation));
  await expect(page.getByRole('status')).toHaveText('Checking available browsers…');
  await expect(page.getByRole('combobox',{name:'Browser target'})).toBeVisible({timeout:7500});
  await expect(page.getByText('https://public.invalid/slow-initial',{exact:true})).toBeVisible();
  const first=requests.slice(start).filter(r=>r.path==='/api/ui-use/v1/state');assert.equal(first.length,1);assert.ok(first[0].settledAt-first[0].startedAt>=4900);
  current=status({url:'https://public.invalid/slow-refreshed'});
  await expect(page.getByText('https://public.invalid/slow-refreshed',{exact:true})).toBeVisible({timeout:11000});
  const reads=requests.slice(start).filter(r=>r.path==='/api/ui-use/v1/state');
  assert.equal(reads.length,2);assert.ok(reads[1].settledAt-reads[1].startedAt>=4900);assert.ok(reads[1].startedAt>=reads[0].settledAt);
  assert.equal(posts().length,0);getMode='ok';
  return {slowMilliseconds:5000,pollIntervalMilliseconds:4000,initialControlsVisible:true,secondSuccessVisible:true,noOverlappingReads:true,posts:0};
 });
 await check('slow-status',['already populated status','two successive slow GET successes','local URL draft retained','no mutations'],async()=>{
  await scene();await address().fill('https://public.invalid/retained-slow');
  getMode='slow';current=status({url:'https://public.invalid/populated-1'});const start=requests.length;
  await expect(page.getByText('https://public.invalid/populated-1',{exact:true})).toBeVisible({timeout:11000});
  current=status({url:'https://public.invalid/populated-2'});
  await expect(page.getByText('https://public.invalid/populated-2',{exact:true})).toBeVisible({timeout:11000});
  await expect(address()).toHaveValue('https://public.invalid/retained-slow');
  const rows=requests.slice(start);assert.equal(rows.filter(r=>r.method==='POST').length,0);
  const reads=rows.filter(r=>r.path==='/api/ui-use/v1/state');assert.equal(reads.length,2);
  assert.ok(reads.every(r=>r.settledAt-r.startedAt>=4900));assert.ok(reads[1].startedAt>=reads[0].settledAt);
  getMode='ok';return {slowMilliseconds:5000,pollIntervalMilliseconds:4000,successes:2,draftRetained:true,noOverlappingReads:true,posts:0};
 });
 await check('target-unavailable-errors',['empty targets','previous missing','read-only/disabled option','no fallback'],async()=>{
  for(const patch of [
   {targets:[],target:'gone',preferences:{target:'gone',selection:'configured'}},
   {targets:[managed],target:'gone',preferences:{target:'gone',selection:'configured'}},
   {targets:[{...managed,ready:false}, {...connected,fullTab:false}]},
   {target:connected.id,preferences:{target:connected.id,selection:'configured'},targets:[managed,{...connected,ready:false,fullTab:false}]},
  ]){
   await scene(patch);await expect(page.getByText('Browser unavailable',{exact:true})).toBeVisible();
   if(patch.target==='gone'){await expect(page.getByRole('combobox',{name:'Browser target'})).toHaveValue('gone');await expect(page.getByRole('option',{name:'Previously selected browser · unavailable'})).toHaveCount(1)}
   else {assert.equal(await page.locator('option[value="'+(patch.target||'managed')+'"]').evaluate(n=>n.disabled),true);assert.equal(await page.locator('option').filter({hasText:'Public synthetic device'}).count(),1)}
   await expect(btn('Watch connected browser')).toHaveCount(0);
   const target=page.getByRole('combobox',{name:'Browser target'});await target.focus();await page.keyboard.press('Tab');await page.keyboard.press('Shift+Tab');await expect(target).toBeFocused();
   if(!patch.target){await address().fill('https://public.invalid/retained');await expect(address()).toHaveValue('https://public.invalid/retained')}
   else await expect(address()).toHaveCount(0);
  }
  assert.equal(posts().length,0);return {explicitUnavailableTarget:true,disabledOption:true,readOnlyHasNoLiveView:true,keyboardDraftRetained:true,noPosts:true};
 });
 await check('target-unavailable-errors',['GET loading','GET 503','cancel scope on unmount','fresh retry'],async()=>{
  await scene();getMode='hold';await page.evaluate(()=>window.scene({sid:'old-chat'}));await expect(page.getByRole('status')).toContainText('Checking available browsers');
  await page.evaluate(()=>window.scene({sid:'new-chat'}));release();getMode='error';
  await page.evaluate(()=>window.scene({sid:'error-chat'}));await expect(page.getByRole('status')).toContainText('Synthetic browser connection unavailable');
  getMode='ok';await page.evaluate(()=>window.scene({sid:'fixture-chat'}));await expect(page.getByRole('combobox',{name:'Browser target'})).toBeVisible();
  return {loading:true,error503:true,oldScopeUnmounted:true,freshReadRecovered:true};
 });
 await check('target-unavailable-errors',['same outer component session switch','late old GET','late old POST','new draft and target retained'],async()=>{
  await scene({opened:true});await address().fill('https://public.invalid/old');postMode='hold';await address().press('Enter');await expect(btn('Open')).toBeDisabled();
  current=status({target:connected.id,preferences:{target:connected.id,selection:'standard'}});postMode='ok';
  await page.evaluate(()=>window.switchSession('new-chat'));await expect(page.getByRole('combobox',{name:'Browser target'})).toHaveValue(connected.id);
  release();await expect(page.getByRole('combobox',{name:'Browser target'})).toHaveValue(connected.id);await expect(address()).toHaveCount(0);
  getMode='hold';current=status({target:'gone',preferences:{target:'gone',selection:'configured'}});
  await page.evaluate(()=>window.switchSession('old-loading-chat'));await expect(page.getByRole('status')).toContainText('Checking available browsers');
  current=status();getMode='ok';await page.evaluate(()=>window.switchSession('fixture-chat'));
  await expect(address()).toBeVisible();await address().fill('https://public.invalid/new-draft');release();
  await expect(address()).toHaveValue('https://public.invalid/new-draft');await expect(page.getByRole('combobox',{name:'Browser target'})).toHaveValue('managed');
  return {outerComponentNotRemounted:true,oldPOSTAndGETFenced:true,newDraftRetained:true,noFallback:true};
 });
 await check('target-unavailable-errors',['POST blocked','POST denied','POST unknown','selector unavailable','text/selection/draft/focus'],async()=>{
  for(const mode of ['blocked','denied','unknown','selector']){
   await scene();postMode=mode;await address().fill('https://public.invalid/draft');await address().press('Enter');
   await expect(page.getByRole('alert')).toContainText(mode==='selector'?'selector unavailable':mode);
   await expect(address()).toHaveValue('https://public.invalid/draft');await expect(address()).toBeFocused();
   await expect(page.getByRole('combobox',{name:'Browser target'})).toHaveValue('managed');await expect(btn('Open')).toBeEnabled();
   await expect(btn('Close this browser')).toHaveCount(0);
  }
  return {allFourResponsesVisible:true,focusRetained:true,noAlternateTarget:true};
 });
 await check('open-url',['required','invalid URL','keyboard valid','pending duplicate','accepted','close duplicate'],async()=>{
  await scene();const before=posts().length;await btn('Open').click();assert.equal(posts().length,before);assert.equal(await address().evaluate(n=>n.validity.valueMissing),true);
  await address().fill('not a website');await address().press('Enter');assert.equal(posts().length,before);assert.equal(await address().evaluate(n=>n.validity.typeMismatch),true);
  await address().fill('https://public.invalid/known');postMode='hold';await address().press('Enter');await expect(btn('Open')).toBeDisabled();
  await address().press('Enter');assert.equal(posts().length,before+1);
  postMode='ok';release();await expect(btn('Close this browser')).toBeVisible();await expect(address()).toHaveValue('https://public.invalid/known');
  postMode='hold';await btn('Close this browser').click();await expect(btn('Close this browser')).toBeDisabled();assert.equal(posts().length,before+2);
  postMode='ok';release();await expect(btn('Close this browser')).toHaveCount(0);await expect(btn('Resume agent access')).toBeVisible();
  return {nativeValidationNoPost:true,exactOpenAndCloseCount:2,typedURLRetained:true};
 });
 await check('open-url',['refused','unknown','HTTP error','typed URL retained'],async()=>{
  for(const mode of ['denied','unknown','error']){
   await scene();postMode=mode;await address().fill('https://public.invalid/preserve');await address().press('Enter');
   await expect(page.getByRole('alert')).toBeVisible();await expect(address()).toHaveValue('https://public.invalid/preserve');await expect(btn('Open')).toBeEnabled();
  }
  return {refusalUnknownAnd503RetainURL:true};
 });
 await check('stop-resume',['ready','stop','resume','pending','delayed failure'],async()=>{
  await scene();postMode='hold';await btn('Stop agent access').click();await expect(btn('Open')).toBeDisabled();
  // Stop intentionally remains available during pending work; it is not Resume.
  await expect(btn('Stop agent access')).toBeEnabled();postMode='ok';release();await expect(btn('Resume agent access')).toBeVisible();
  postMode='hold';await btn('Resume agent access').click();await expect(btn('Resume agent access')).toBeDisabled();
  postMode='error';release();await expect(page.getByRole('alert')).toHaveText('Synthetic action connection failed');await expect(btn('Resume agent access')).toBeEnabled();
  postMode='ok';await btn('Resume agent access').click();await expect(btn('Stop agent access')).toBeVisible();await expect(btn('Open')).toBeEnabled();
  return {stopAndResumeDistinct:true,pendingResumeDisabled:true,failedResumeRemainsPaused:true};
 });
 await check('stop-resume',['Stop during pending browser action','late completion fenced'],async()=>{
  await scene();postMode='hold';await address().fill('https://public.invalid/held');await address().press('Enter');await expect(btn('Open')).toBeDisabled();
  await btn('Stop agent access').click();await expect(btn('Resume agent access')).toBeVisible();
  postMode='error';release();await expect(btn('Resume agent access')).toBeVisible();await expect(page.getByRole('alert')).toHaveCount(0);
  return {stopAdmittedWhileBusy:true,lateActionFailureIgnored:true};
 });
 await check('watch-interact',['watch/hide managed','fixed benign frame','click coordinates','private input','all keys','scroll both'],async()=>{
  await scene({opened:true,url:'https://public.invalid/static'});
  await btn('Watch & interact').click();const img=page.getByRole('img',{name:'Live Amplifier browser. Click to interact.'});
  await expect(img).toBeVisible();await expect.poll(()=>img.evaluate(n=>n.naturalWidth)).toBe(1);
  const box=await img.boundingBox(),before=posts().length;
  await img.click({position:{x:box.width/2,y:box.height/2}});await expect(btn('Resume agent access')).toBeVisible();
  assert.deepEqual(posts()[before].body,{action:'click',x:640,y:450});
  await expect(typing()).toHaveAttribute('type','password');await expect(typing()).toHaveAttribute('data-private','true');await expect(typing()).toHaveAttribute('autocomplete','off');
  await typing().fill('synthetic-private-value');await btn('Type').click();await expect(typing()).toHaveValue('');
  for(const key of ['Tab','Enter','Escape','Backspace']){
   const count=posts().length;await btn(key).focus();await page.keyboard.press('Enter');await expect.poll(()=>posts().length).toBe(count+1);await expect(page.getByRole('combobox',{name:'Browser target'})).toBeEnabled();
  }
  for(const direction of ['up','down']){
   const count=posts().length;await btn('Scroll '+direction).focus();await page.keyboard.press('Enter');await expect.poll(()=>posts().length).toBe(count+1);await expect(page.getByRole('combobox',{name:'Browser target'})).toBeEnabled();
  }
  await expect.poll(()=>posts().length).toBe(before+8);
  assert.deepEqual(posts().slice(before+2).map(r=>r.body),[
   ...['Tab','Enter','Escape','Backspace'].map(key=>({action:'key',key})),...['up','down'].map(direction=>({action:'scroll',direction})),
  ]);
  await btn('Hide live browser').click();await expect(img).toHaveCount(0);
  return {syntheticImageOnly:true,coordinates:[640,450],privatePasswordInput:true,typingClearedOnSuccess:true,keys:4,scrollDirections:2};
 });
 await check('watch-interact',['typing blocked','typing denied','typing unknown','typing failure','preservation then success clear'],async()=>{
  for(const mode of ['blocked','denied','unknown','error']){
   await scene({opened:true});await btn('Watch & interact').click();await typing().fill('synthetic-preserved-draft');postMode=mode;await btn('Type').click();
   await expect(page.getByRole('alert')).toBeVisible();await expect(typing()).toHaveValue('synthetic-preserved-draft');
   // An unknown insertion may already have happened: preserve without replay.
   const count=posts().length;await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));assert.equal(posts().length,count);
   if(!['unknown','error'].includes(mode)){postMode='ok';await btn('Type').click();await expect(typing()).toHaveValue('')}
  }
  return {allFourRefusalsPreserveDraft:true,unknownAndHTTPFailureNotReplayed:true,explicitSuccessAfterConfirmedRefusalClears:true};
 });
 await check('watch-interact',['pending typing','new draft survives older success'],async()=>{
  await scene({opened:true});await btn('Watch & interact').click();await typing().fill('synthetic-first');postMode='hold';await btn('Type').click();
  await expect(btn('Type')).toBeDisabled();await typing().fill('synthetic-next');postMode='ok';release();await expect(btn('Type')).toBeEnabled();await expect(typing()).toHaveValue('synthetic-next');
  return {newerDraftNotClearedByOldACK:true};
 });
 await check('watch-interact',['connected watch/hide','connected frame error','no target fallback'],async()=>{
  await scene({target:connected.id,preferences:{target:connected.id,selection:'configured'}});
  await btn('Watch connected browser').click();await expect.poll(()=>page.getByRole('img',{name:'Live connected browser',exact:true}).evaluate(n=>n.naturalWidth)).toBe(1);
  await btn('Hide live browser').click();await expect(page.getByRole('img')).toHaveCount(0);
  frameMode='error';await btn('Watch connected browser').click();await expect(page.getByRole('alert')).toContainText('Agent access has not moved to another browser');
  await expect(page.getByRole('combobox',{name:'Browser target'})).toHaveValue(connected.id);await expect(page.getByRole('img')).toHaveCount(0);
  frameMode='ok';await btn('Watch connected browser').click();await expect(page.getByRole('img')).toBeVisible();
  return {connectedFrameLoaded:true,errorHidesLiveView:true,explicitRetryOnly:true,targetUnchanged:true};
 });
 await check('capture-desktop',['keyboard disclosure','synthetic snapshot','capture failure','explicit recovery'],async()=>{
  await scene();const summary=page.getByText('Computer desktop',{exact:true});await summary.focus();await page.keyboard.press('Enter');await expect(btn('Capture desktop')).toBeVisible();
  await page.keyboard.press('Tab');await expect(btn('Capture desktop')).toBeFocused();await page.keyboard.press('Enter');
  const img=page.getByRole('img',{name:'Configured computer desktop snapshot'});await expect.poll(()=>img.evaluate(n=>n.naturalWidth)).toBe(1);
  desktopMode='error';await btn('Capture desktop').click();await expect(page.getByRole('alert')).toContainText('Desktop capture is unavailable');
  desktopMode='ok';await btn('Capture desktop').click();await expect.poll(()=>img.evaluate(n=>n.naturalWidth)).toBe(1);
  return {keyboardDisclosureAndCapture:true,syntheticPNGOnly:true,errorExplained:true,explicitRetryRecovers:true};
 });
 await check('support-setup',['checking','unsupported','GET error','recheck','Open Updates'],async()=>{
  await scene({}, {setup:true});await page.getByText('Add browser support',{exact:true}).click();await expect(btn('Install Amplifier browser')).toBeVisible();
  current=status({featureSetup:{supported:false,reason:'Synthetic unsupported host'}});getMode='hold';await page.evaluate(()=>window.scene({setup:true}));await page.getByText('Add browser support',{exact:true}).click();await expect(page.getByRole('status')).toHaveText('Checking installed support…');
  await expect.poll(()=>held.size).toBe(1);getMode='ok';release();await expect(page.getByText('Synthetic unsupported host')).toBeVisible();
  getMode='error';await page.evaluate(()=>window.scene({setup:true}));await page.getByText('Add browser support',{exact:true}).click();await expect(page.getByRole('status')).toHaveText('Could not check optional support.');
  current=status();getMode='ok';await btn('Check support again').click();await expect(btn('Install Amplifier browser')).toBeEnabled();
  await btn('Open Updates').click();const calls=await page.evaluate(()=>window.actionCalls);assert.ok(calls.some(c=>c.name==='view.update'&&c.args.patch.panel==='settings'&&c.args.patch.settingsExpanded?.[0]==='updates'));
  return {checkingUnsupported503Recheck:true,updatesNavigationOnly:true};
 });
 await check('support-setup',['absent','fake ACK pending','staging','restart pending','installed','failed'],async()=>{
  await scene({}, {setup:true,report:status()});await page.getByText('Add browser support',{exact:true}).click();actionMode='hold';await btn('Install Amplifier browser').click();
  await expect(btn('Preparing support…')).toBeDisabled();await expect(btn('Check installation request')).toBeDisabled();
  const request=posts().at(-1).body;actionMode='ok';release();await expect(btn('Check installation request')).toBeEnabled();await expect(btn('Install Amplifier browser')).toBeDisabled();
  for(const phase of ['queued','staging','qualified','activating','restart_pending','installed','error','interrupted']){
   await page.evaluate(({id,phase})=>window.receipts({featureResults:{[id]:{requestId:id,feature:'managed-browser',phase,updatedAt:1,detail:'Synthetic '+phase}}}),{id:request.id,phase});
   await expect(page.getByRole('status')).toContainText('Synthetic '+phase);
   if(['queued','staging','qualified','activating','restart_pending'].includes(phase))await expect(btn('Preparing support…')).toBeDisabled();
  }
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('amplifier.uiUseSetup.request.browser')),null);
  await scene({}, {setup:true,report:status({featureSetup:{...status().featureSetup,features:[{id:'managed-browser',label:'Amplifier browser',installed:true}]}})});
  await page.getByText('Add browser support',{exact:true}).click();await expect(page.getByText('Support is installed.',{exact:false})).toBeVisible();await expect(btn('Check browser installation')).toBeEnabled();
  return {acceptedFakeOnly:true,phases:['queued','staging','qualified','activating','restart_pending','installed','error','interrupted'],terminalClearsOwnedStorage:true,installedRepairOffered:true};
 });
 await check('support-setup',['unknown admission','same ID reconcile','remount','refused admission'],async()=>{
  await scene({}, {setup:true,report:status()});await page.getByText('Add browser support',{exact:true}).click();actionMode='unknown';await btn('Install Amplifier browser').click();
  await expect(page.getByRole('alert')).toHaveText('Synthetic lost ACK');const saved=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('amplifier.uiUseSetup.request.browser')));
  await page.evaluate(report=>window.scene({setup:true,report}),status());await page.getByText('Add browser support',{exact:true}).click();await expect(btn('Install Amplifier browser')).toBeDisabled();
  actionMode='ok';await btn('Check installation request').click();await expect(btn('Check installation request')).toBeEnabled();
  const repeated=posts().at(-1).body;assert.equal(repeated.id,saved.id);assert.deepEqual(repeated.args,saved.args);
  await scene({}, {setup:true,report:status()});await page.getByText('Add browser support',{exact:true}).click();actionMode='refused';await btn('Install Amplifier browser').click();
  await expect(page.getByRole('alert')).toHaveText('Synthetic host changed');await expect(btn('Install Amplifier browser')).toBeEnabled();assert.equal(await page.evaluate(()=>sessionStorage.getItem('amplifier.uiUseSetup.request.browser')),null);
  return {unknownLocksNewRequest:true,sameIdAndArgsAfterRemount:true,confirmed409ClearsPending:true};
 });
 for(const width of [320,1440])await check('sensory-reflow-remainder',[String(width),'root font 2x','text spacing','forced colors','reduced motion','Tab/ShiftTab','AX','clipping','long labels/error/pending'],async()=>{
  await page.setViewportSize({width,height:1100});await page.emulateMedia({forcedColors:'active',reducedMotion:'reduce'});
  await scene({opened:true,targets:[{...managed,label:'Amplifier browser with a deliberately long public label for task selection'},connected]});
  await page.addStyleTag({content:'html{font-size:200% !important}#amp-one{--a-text-base:28px !important;--a-text-sm:24px !important;--a-text-xs:22px !important}#amp-one *{line-height:1.5 !important;letter-spacing:.12em !important;word-spacing:.16em !important}#amp-one p{margin-bottom:2em !important}'});
  await btn('Watch & interact').click();await page.getByText('Add browser support',{exact:true}).click();await page.getByText('Computer desktop',{exact:true}).click();
  await typing().fill('synthetic-public-draft');postMode='error';await btn('Type').click();await expect(page.getByRole('alert')).toBeVisible();
  const geometry=await page.locator('.a-ui-use').evaluate(root=>{
   const viewport=document.documentElement.clientWidth;
   return {viewport,scroll:document.documentElement.scrollWidth,fontSize:getComputedStyle(document.documentElement).fontSize,controlFont:getComputedStyle(root.querySelector('select')).fontSize,
    media:{forced:matchMedia('(forced-colors:active)').matches,reduced:matchMedia('(prefers-reduced-motion:reduce)').matches},
    clipped:[...root.querySelectorAll('button,input,select,summary,p,h3,a')].filter(n=>n.getClientRects().length).map(n=>({tag:n.tagName,name:n.getAttribute('aria-label')||n.textContent.slice(0,60),left:n.getBoundingClientRect().left,right:n.getBoundingClientRect().right,scroll:n.scrollWidth,client:n.clientWidth})).filter(n=>n.left<-.5||n.right>viewport+.5||(!['INPUT','SELECT'].includes(n.tag)&&n.scroll>n.client+2))};
  });
  assert.equal(geometry.fontSize,'32px');assert.equal(geometry.controlFont,'28px');assert.deepEqual(geometry.media,{forced:true,reduced:true});assert.deepEqual(geometry.clipped,[]);assert.ok(geometry.scroll<=width+1);
  const target=page.getByRole('combobox',{name:'Browser target'});await target.focus();await page.keyboard.press('Tab');await expect(page.getByRole('combobox',{name:'UI model selection'})).toBeFocused();await page.keyboard.press('Shift+Tab');await expect(target).toBeFocused();
  const focus=await target.evaluate(n=>{const s=getComputedStyle(n);return {visible:n.matches(':focus-visible'),outline:s.outlineStyle,width:s.outlineWidth}});
  assert.ok(focus.visible);assert.notEqual(focus.outline,'none');assert.notEqual(focus.width,'0px');
  const controls=page.locator('.a-ui-use :is(a[href],button:enabled,input:enabled,select:enabled,summary):visible');
  const controlCount=await controls.count(),keyboard=[];
  await controls.first().focus();
  for(let index=0;index<controlCount;index++){
   const observed=await page.evaluate(()=>{const n=document.activeElement,s=getComputedStyle(n),r=n.getBoundingClientRect();return {tag:n.tagName,name:n.getAttribute('aria-label')||n.textContent.trim(),visible:n.matches(':focus-visible'),outline:s.outlineStyle,width:s.outlineWidth,left:r.left,right:r.right,top:r.top,bottom:r.bottom}});
   assert.ok(observed.visible);assert.notEqual(observed.outline,'none');assert.notEqual(observed.width,'0px');assert.ok(observed.left>=-.5&&observed.right<=width+.5);assert.ok(observed.bottom>0&&observed.top<1100);
   keyboard.push(observed);await page.keyboard.press('Tab');
  }
  assert.equal(new Set(keyboard.map(k=>k.tag+':'+k.name)).size,controlCount);
  await page.keyboard.press('Shift+Tab');await expect(controls.last()).toBeFocused();
  const ax=await page.locator('.a-ui-use').ariaSnapshot();assert.match(ax,/region "Browser and computer tasks"/);assert.match(ax,/combobox "Browser target"/);assert.match(ax,/alert/);
  postMode='hold';await typing().fill('synthetic-pending');await btn('Type').click();await expect(btn('Type')).toBeDisabled();postMode='error';release();await expect(btn('Type')).toBeEnabled();
  return {geometry,focus,keyboard,ax,spacing:{line:1.5,paragraph:2,letter:.12,word:.16},pendingAndError:true,nativeSingleLineFields:'Native input/select contents are value-asserted and exposed in AX; internal horizontal text is not a wrapping promise.'};
 });
 assert.deepEqual(forbidden,[]);assert.deepEqual(report.pageErrors,[]);
 await context.close();context=null;report.contextClosed=true;
}finally{
 for(const timer of slowTimers)clearTimeout(timer);slowTimers.clear();
 release();if(context)await context.close();if(browser)await browser.close();report.browserClosed=!!browser;
 await new Promise(done=>server.close(done));report.serverClosed=true;
 report.forbidden=forbidden;report.finishedAt=new Date().toISOString();
 report.sourceHashes={};for(const path of ['src/ui-use.jsx','src/ui-use-setup.jsx','src/ui-use.css','tests/ui-use-controls-browser.mjs','package-lock.json','build-inputs.lock.json'])report.sourceHashes[path]=createHash('sha256').update(await readFile(path)).digest('hex');
 await writeFile(output+'/result.json',JSON.stringify(report,null,2)+'\n');
}
console.log(JSON.stringify({output:output+'/result.json',passed:report.cases.filter(c=>c.status==='passed').length,failed:report.cases.filter(c=>c.status==='failed').length,forbidden:forbidden.length,browserClosed:report.browserClosed,serverClosed:report.serverClosed}));
if(report.cases.some(c=>c.status==='failed'))process.exitCode=1;