// Finite Settings17 controls: private literal HTTP/SSE peer, never a real host.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import {chromium,expect} from '@playwright/test';
import {execution} from './u06-capacity-fixtures.mjs';

const output=resolve(process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/settings17-controls-results');
const selectedCase=process.env.SETTINGS17_CONTROLS_CASE;
const selected=selectedCase?.split(',');
if(selected)for(const id of selected)assert.ok(['C-COMPUTERS-STATES','C-COMPUTERS-HANDOFF','C-CAPACITY-ROOT','C-CAPACITY-STORAGE','C-UPDATES-REPORT'].includes(id),'Unknown focused controls case');
await mkdir(output,{recursive:true});
const compiled=await build({entryPoints:['tests/settings17-controls-fixture.jsx'],bundle:true,write:false,format:'esm',platform:'browser',outfile:'fixture.js',resolveExtensions:['.js','.jsx','.json'],loader:{'.css':'css'}});
const js=compiled.outputFiles.find(f=>f.path.endsWith('.js')).text;
const css=(compiled.outputFiles.find(f=>f.path.endsWith('.css'))?.text||'')+'\n'+(await Promise.all(['src/base.css','src/unified.css','src/reference.css','src/settings-experience.css','src/settings-mobile.css'].map(p=>readFile(p,'utf8')))).join('\n');
const hash=b=>createHash('sha256').update(b).digest('hex');
const paths=['src/computers.jsx','src/computers.css','src/model-capacity-settings.jsx','src/testing-execution-settings.jsx','src/updates.jsx','src/update-restart.jsx','src/update-support.jsx','src/api.js','src/state-stream.js','src/settings-experience.jsx','src/settings-drafts.jsx','package-lock.json','build-inputs.lock.json','tests/settings17-controls-browser.mjs','tests/settings17-controls-fixture.jsx'];
const report={kind:'SETTINGS17_CONTROLS_PRODUCTION_DOM_AX_CONTROLLED_HTTP_NATIVE_SSE',sourceBaseline:'593cc846a031172688b8d3a04b17ee7bf56fdefd',sourceHashes:Object.fromEntries(await Promise.all(paths.map(async p=>[p,hash(await readFile(p))]))),fixtureHash:hash(js),cssHash:hash(css),cases:[],pageErrors:[],forbidden:[],closure:{},limits:['Literal loopback producer; no actual host/device/provider/settings/update effects.','No full-main dispatcher, paired server, physical keyboard, AT, pixels, quota or install qualification.','Actual SettingsExperience capacity/root, ComputersSettings and UpdateSettings consumers; production request and createStateStream native SSE. Retired desktop/decision journeys are accounted in retired-computer-journeys.json.']};
let kind,state,options,calls=[],reads=[],streams=new Set(),held=[],browser,context,page;
const target={hostInstanceId:'controls-host',revision:'a'.repeat(40),generation:'b'.repeat(32),attemptId:'controls-attempt'};
const initialCapacity={revision:3,maxWaitingCalls:256,waitTimeoutSeconds:60};
const baseState=()=>({client:{hostInstanceId:'controls-host'},view:{panel:'settings',settingsExpanded:['model-capacity']},setup:{providers:[],decisionModels:{catalog:[],selection:{},backends:{}}},attention:{items:[]},settings:{},sessions:[],workspaces:[],updates:{phase:'app-staged',application:{current:'98.0.0',latest:'99.0.0',status:'update'},forceRestartTarget:target,pendingApp:{...target,latest:'v99.0.0'},blockers:[{kind:'conversation',label:'Synthetic running chat',sessionId:'controls-chat',title:'Review synthetic chat'}],items:[]}});
function emit(){for(const res of streams)res.write('event: state\ndata: '+JSON.stringify(state)+'\n\n')}
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://fixture.invalid');
 const json=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value))};
 if(url.pathname==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js);return}
 if(url.pathname==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css);return}
 if(url.pathname==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="amp-one" data-theme-scheme="light" data-appearance-composition="reference"></div><script type="module" src="/fixture.js"></script></html>');return}
 if(url.pathname==='/favicon.ico'){res.writeHead(204);res.end();return}
 if(url.pathname==='/fixture/state'){json(200,{kind,state});return}
 if(url.pathname==='/fixture/events'){res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache'});streams.add(res);res.write('event: state\ndata: '+JSON.stringify(state)+'\n\n');req.on('close',()=>streams.delete(res));return}
 if(url.pathname==='/api/actions'&&req.method==='POST'){
  let text='';for await(const chunk of req)text+=chunk;const body=JSON.parse(text);calls.push(body);const {action,args,id}=body;
  if(action==='view.update'){state={...state,view:{...state.view,...args.patch}};json(200,{accepted:true});return}
  if(action==='computers.list'){json(200,{accepted:true,result:{sessionId:'controls-chat',devices:[{id:'device',name:'Fixture computer',state:options.computerState||'ready',accessMode:'browser-only',canManage:true}]}});return}
  if(action==='computers.connect'||action==='computers.manage'){
   if(options.hold){held.push({res,body,json});return}
   if(options.refused){json(409,{accepted:false,error:'Synthetic connection refusal'});return}
   json(200,{accepted:true,result:{ready:false,url:'https://reach.invalid/setup',reason:'Finish setup in Amplifier Reach.'}});return;
  }
  if(action==='modelCapacity.read'){if(options.capacityReadError){json(403,{accepted:false,error:'Synthetic capacity read refused'});return}json(200,{accepted:true,result:initialCapacity});return}
  if(action==='testing.execution.read'){json(200,{accepted:true,result:execution()});return}
  if(action==='testing.execution.save'){json(409,{accepted:false,error:'Synthetic extreme draft refusal'});return}
  if(action==='session.select'){json(403,{accepted:false,error:'Synthetic blocker selection refused'});return}
  if(action==='updates.forceRestart'){if(options.restartRefused){json(409,{accepted:false,error:'Synthetic restart refused'});return}json(200,{accepted:true});return}
  if(action==='updates.check'){json(200,{accepted:true});emit();return}
  if(action==='updates.diagnostics'){if(options.holdDiagnostics){held.push({res,body,json});return}json(200,{accepted:true,result:{schema:'amplifier-update-diagnostics-v1',runtime:{status:'synthetic'},updates:{phase:'app-staged'}}});return}
  if(action==='modelCapacity.set'){
   if(options.hold){held.push({res,body,json});return}
   if(options.refused){json(409,{accepted:false,error:'Synthetic installation refusal'});return}
   if(options.unknown){json(200,{accepted:true});return}
   if(action==='modelCapacity.set'){json(200,{accepted:true,result:{revision:4,maxWaitingCalls:args.maxWaitingCalls,waitTimeoutSeconds:args.waitTimeoutSeconds}});return}
   json(200,{accepted:true,requestId:id});return;
  }
  report.forbidden.push({method:req.method,path:url.pathname,action});json(403,{accepted:false,error:'Unplanned fixture action '+action});return;
 }
 report.forbidden.push({method:req.method,path:url.pathname});json(403,{accepted:false,error:'Fixture route refused'});
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));const origin='http://127.0.0.1:'+server.address().port;
const button=name=>page.getByRole('button',{name,exact:true});
const open=async name=>{const summary=page.locator('summary').filter({hasText:new RegExp('^'+name+'$')});await summary.focus();await page.keyboard.press('Enter')};
const count=action=>calls.filter(c=>c.action===action).length;
async function settle(value={accepted:true}){const pending=held.splice(0);for(const h of pending)h.json(200,value)}
async function scene(sceneKind,opts={}){kind=sceneKind;options={...opts};state=baseState();calls=[];reads=[];await page.goto(origin);await page.waitForFunction(()=>window.fixtureReady);await expect(page.locator('section').first()).toBeVisible()}
async function snapshot(){const cdp=await context.newCDPSession(page);try{const tree=await cdp.send('Accessibility.getFullAXTree');return {focus:await page.evaluate(()=>({tag:document.activeElement.tagName,text:document.activeElement.textContent?.slice(0,120),label:document.activeElement.getAttribute('aria-label')})),ax:tree.nodes.filter(n=>!n.ignored&&['button','alert','status','spinbutton','combobox','DisclosureTriangle'].includes(n.role?.value)).map(n=>({role:n.role.value,name:n.name?.value,value:n.value?.value,properties:n.properties})),calls:structuredClone(calls),reads:[...reads]}}finally{await cdp.detach()}}
async function finite(id,run){if(selected&&!selected.includes(id))return;const row={id,status:'RUNNING'};report.cases.push(row);try{await run();row.status='PASS'}catch(error){row.status='FAIL';row.error=error.stack;console.error('FAIL',id,error.message)}finally{row.observed=await snapshot().catch(error=>({snapshotError:String(error)}));await settle();await page.evaluate(()=>{window.fixtureStream?.close();window.fixtureUnmount?.()}).catch(()=>{});await page.close();page=await context.newPage();page.on('pageerror',e=>report.pageErrors.push(e.message))}}
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:['--disable-dev-shm-usage']});
 context=await browser.newContext({viewport:{width:1440,height:1000}});
 await context.route('**/*',route=>{if(new URL(route.request().url()).origin===origin)return route.continue();report.forbidden.push({external:route.request().url()});return route.abort()});
 page=await context.newPage();page.on('pageerror',e=>report.pageErrors.push(e.message));
 await finite('C-COMPUTERS-STATES',async()=>{
  for(const computerState of ['ready','offline','needs-setup']){
   await scene('computers',{computerState});
   await expect(page.getByRole('heading',{name:'Fixture computer'})).toBeVisible();
   await expect(page.getByText(computerState==='ready'?'Ready · Browser only':computerState==='offline'?'Disconnected · Browser only':'Some access needs setup · Browser only',{exact:true})).toBeVisible();
   assert.equal(count('computers.list'),1);assert.equal(count('computers.preview'),0);
   assert.equal(count('updates.featureInstall'),0);assert.equal(count('runtime.control'),0);
   await expect(page.getByRole('combobox')).toHaveCount(0);
  }
 });
 await finite('C-COMPUTERS-HANDOFF',async()=>{
  for(const mode of ['hold','refused','handoff']){
   await scene('computers',{[mode]:true});
   await button('Connect a computer').press('Enter');
   assert.equal(count('computers.connect'),0);
   await button('Connect with Amplifier Reach').press('Enter');
   await expect.poll(()=>count('computers.connect')).toBe(1);
   assert.deepEqual(calls.find(c=>c.action==='computers.connect').args,{sessionId:'controls-chat'});
   if(mode==='hold'){
    await expect(button('Checking Amplifier Reach…')).toBeDisabled();
    await settle({accepted:true,result:{ready:false,url:'https://reach.invalid/setup'}});
   }
   if(mode==='refused')await expect(page.getByRole('dialog',{name:'Connect a computer'}).getByRole('alert')).toContainText('Synthetic connection refusal');
   else await expect(page.getByRole('link',{name:'Open Amplifier Reach'})).toHaveAttribute('href','https://reach.invalid/setup');
   await page.keyboard.press('Escape');await expect(button('Connect a computer')).toBeFocused();
   assert.equal(count('computers.connect'),1);assert.equal(count('updates.featureInstall'),0);
  }
 });
 await finite('C-CAPACITY-ROOT',async()=>{
  await scene('capacity',{hold:true});await page.getByLabel('Maximum waiting model calls (0 means no count limit)',{exact:true}).fill('777');await button('Save model-capacity settings').click();await expect.poll(()=>count('modelCapacity.set')).toBe(1);const original=calls.find(c=>c.action==='modelCapacity.set');
  await button('Close settings').click();await expect(page.getByRole('alertdialog')).toBeVisible();await button('Discard changes').click();await expect(page.locator('[data-closed]')).toHaveCount(0);
  await settle({accepted:true});await expect(button('Check the same save')).toBeEnabled();await expect(button('Reload saved settings')).toBeDisabled();
  state={...state,view:{...state.view,settingsExpanded:['privacy']}};emit();await expect(page.locator('[data-settings-page]')).toHaveAttribute('data-settings-page','privacy');state={...state,view:{...state.view,settingsExpanded:['model-capacity']}};emit();await expect(button('Check the same save')).toBeEnabled();assert.equal(count('modelCapacity.set'),1);
  await page.reload();await page.waitForFunction(()=>window.fixtureReady);await expect(button('Check the same save')).toBeEnabled();options.hold=false;await button('Check the same save').click();await expect.poll(()=>count('modelCapacity.set')).toBe(2);assert.deepEqual(calls.filter(c=>c.action==='modelCapacity.set'),[original,original]);await expect(page.getByText(/Saved for all chats on this host/)).toBeVisible();
 });
 await finite('C-CAPACITY-STORAGE',async()=>{
  for(const operation of ['getItem','setItem']){
   await scene('capacity');await page.evaluate(()=>sessionStorage.removeItem('amplifier-model-capacity-pending'));
   await page.addInitScript(operation=>{if(location.hash!=='#deny-'+operation)return;const original=Storage.prototype[operation];Storage.prototype[operation]=function(key,...args){if(key==='amplifier-model-capacity-pending')throw Error('Synthetic capacity storage denied');return original.call(this,key,...args)}},operation);
   await page.goto(origin+'/#deny-'+operation);await page.reload();await page.waitForFunction(()=>window.fixtureReady);
   if(operation==='getItem'){await expect(page.getByRole('alert').filter({hasText:/storage|retain/i})).toBeVisible();await expect(button('Save model-capacity settings')).toBeDisabled();assert.equal(count('modelCapacity.set'),0)}
   if(operation==='setItem'){await page.getByLabel('Maximum waiting model calls (0 means no count limit)',{exact:true}).fill('778');await button('Save model-capacity settings').click();await expect(page.getByRole('alert').filter({hasText:/storage|retain/i})).toBeVisible();assert.equal(count('modelCapacity.set'),0);await button('Close settings').click();await button('Discard changes').click();await expect(page.locator('[data-closed]')).toHaveCount(1)}
  }
  // A saved original identity plus refused initial read must remain fenced.
  await scene('capacity');await page.evaluate(()=>sessionStorage.setItem('amplifier-model-capacity-pending',JSON.stringify({id:'capacity-original',args:{expectedRevision:3,maxWaitingCalls:779,waitTimeoutSeconds:60}})));options.capacityReadError=true;await page.reload();await page.waitForFunction(()=>window.fixtureReady);await expect(page.getByRole('alert').filter({hasText:'Synthetic capacity read refused'})).toBeVisible();await expect(button('Reload saved settings')).toBeDisabled();assert.equal(count('modelCapacity.set'),0);
 });
 await finite('C-EXECUTION-COUNTS',async()=>{
  await scene('execution');await open('Advanced execution limits');const save=button('Save execution limits');
  for(const name of ['Outstanding task chats per manager','Maximum pending checks']){const field=page.getByRole('spinbutton',{name,exact:true});await expect(field).toHaveAttribute('min','0');await expect(field).toHaveAttribute('max','2147483647');for(const value of ['0','2147483647']){await field.fill(value);await expect(field).not.toHaveAttribute('aria-invalid','true')}await field.fill('2147483648');await expect(field).toHaveAttribute('aria-invalid','true');await expect(save).toBeDisabled();await field.fill('2147483647')}
  await page.getByRole('spinbutton',{name:'Maximum pending checks',exact:true}).fill('');assert.equal(count('testing.execution.save'),0);await save.click();await expect(page.getByRole('alert')).toContainText('Synthetic extreme draft refusal');assert.deepEqual(calls.find(c=>c.action==='testing.execution.save').args,{expectedRevision:5,concurrency:{maxTaskChatsPerSource:2147483647},queue:{},profiles:{}});
 });
 await finite('C-EXECUTION-PROFILES',async()=>{
  await scene('execution');await open('Advanced execution limits');const save=button('Save execution limits');
  for(const [name,max] of [['Python: Maximum check time (seconds)',2147483647],['Python: Memory (MiB)',1048576]]){const field=page.getByRole('spinbutton',{name,exact:true});await expect(field).toHaveAttribute('min','1');await expect(field).toHaveAttribute('max',String(max));for(const value of ['1',String(max)]){await field.fill(value);await expect(field).not.toHaveAttribute('aria-invalid','true')}await field.fill(String(max+1));await expect(field).toHaveAttribute('aria-invalid','true');await expect(save).toBeDisabled();await field.fill(String(max))}
  const memory=page.getByRole('spinbutton',{name:'Python: Memory (MiB)',exact:true});await memory.fill('');await memory.press('e');assert.equal(await memory.evaluate(e=>e.validity.badInput),true);await expect(save).toBeDisabled();await memory.fill('1048576');await expect(page.getByRole('spinbutton',{name:'Python: Maximum check time (seconds)',exact:true})).toHaveValue('2147483647');await expect(save).toBeEnabled();
 });
 await finite('C-EXECUTION-REFUSAL',async()=>{
  await scene('execution');await open('Advanced execution limits');const time=page.getByRole('spinbutton',{name:'Python: Maximum check time (seconds)',exact:true}),memory=page.getByRole('spinbutton',{name:'Python: Memory (MiB)',exact:true});await time.fill('2147483647');await memory.fill('1048576');await button('Save execution limits').click();await expect(page.getByRole('alert')).toContainText('Synthetic extreme draft refusal');await expect(time).toHaveValue('2147483647');await expect(memory).toHaveValue('1048576');assert.deepEqual(calls.map(c=>c.action),['testing.execution.read','testing.execution.save','testing.execution.read']);await memory.fill('1048575');emit();await expect(memory).toHaveValue('1048575');assert.equal(count('testing.execution.save'),1);await button('Discard execution edits and refresh').click();await expect(memory).toHaveValue('');await expect(time).toHaveValue('');
 });
 await finite('C-UPDATES-RESTART',async()=>{
  await scene('updates');await open('View work delaying the update');await button('Review synthetic chat').focus();await page.keyboard.press('Enter');await expect.poll(()=>count('session.select')).toBe(1);assert.equal(count('view.update'),0);
  const restart=button('Interrupt work and restart');await expect(restart).toHaveAttribute('aria-describedby',/.+/);await restart.focus();await page.keyboard.press('Enter');await expect(button('Restart outcome unknown')).toBeDisabled();assert.deepEqual(calls.find(c=>c.action==='updates.forceRestart').args,{...target,confirm:true});
  await button('Check for newer release').click();await expect.poll(()=>count('updates.check')).toBe(1);await expect(button('Restart outcome unknown')).toBeDisabled();assert.equal(count('updates.forceRestart'),1);
  await scene('updates',{restartRefused:true});await button('Interrupt work and restart').click();await expect(page.getByRole('alert').filter({hasText:'Synthetic restart refused'})).toBeVisible();await expect(button('Interrupt work and restart')).toBeEnabled();assert.equal(count('updates.forceRestart'),1);
 });
 await finite('C-UPDATES-REPORT',async()=>{
  await scene('updates');await open('Advanced details');await page.evaluate(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('Synthetic clipboard denied')}}})});
  await button('Copy diagnostics').focus();await page.keyboard.press('Enter');await expect(page.getByRole('status').filter({hasText:'Clipboard unavailable.'})).toBeVisible();const manual=page.getByRole('textbox',{name:'Update diagnostic report'});await expect(manual).toBeVisible();assert.equal(JSON.parse(await manual.inputValue()).schema,'amplifier-update-diagnostics-v1');await expect(button('Copy diagnostics')).toBeFocused();
  await page.evaluate(()=>{URL.createObjectURL=()=>{throw Error('Synthetic file delivery denied')}});await button('Save diagnostics').focus();await page.keyboard.press('Enter');await expect(page.getByRole('status').filter({hasText:'Synthetic file delivery denied'})).toBeVisible();await expect(page.getByText('Diagnostic report saved.',{exact:true})).toHaveCount(0);assert.equal(count('updates.diagnostics'),2);await expect(button('Save diagnostics')).toBeFocused();
  const reply={accepted:true,result:{schema:'amplifier-update-diagnostics-v1',runtime:{status:'synthetic'}}};
  options.holdDiagnostics=true;await button('Copy diagnostics').focus();await page.keyboard.press('Enter');await expect(button('Copy diagnostics')).toBeDisabled();const outside=page.getByRole('checkbox',{name:'Keep Amplifier up to date',exact:true});await outside.focus();await settle(reply);await expect(button('Copy diagnostics')).toBeEnabled();await expect(outside).toBeFocused();
  await button('Copy diagnostics').focus();await page.keyboard.press('Enter');await expect(button('Copy diagnostics')).toBeDisabled();await outside.focus();await outside.evaluate(el=>el.blur());await settle(reply);await expect(button('Copy diagnostics')).toBeEnabled();await expect(button('Copy diagnostics')).not.toBeFocused();
  await button('Copy diagnostics').focus();await page.keyboard.press('Enter');await expect(button('Copy diagnostics')).toBeDisabled();await page.locator('[data-part="ecosystem-update-details"]').evaluate(el=>el.open=false);await settle(reply);const hiddenCopy=page.getByRole('button',{name:'Copy diagnostics',exact:true,includeHidden:true});await expect(hiddenCopy).toBeEnabled();await expect(hiddenCopy).not.toBeFocused();
 });
}finally{
 await settle();if(page&&!page.isClosed())await page.evaluate(()=>{window.fixtureStream?.close();window.fixtureUnmount?.()}).catch(()=>{});
 if(context){await context.close();report.closure.context='CLOSED'}if(browser){await browser.close();report.closure.browser='CLOSED'}
 for(const res of streams)res.end();await new Promise(done=>server.close(done));report.closure.server='CLOSED';report.closure.sseRemaining=streams.size;
 report.status=report.cases.every(c=>c.status==='PASS')&&!report.pageErrors.length&&!report.forbidden.length?'PASS':'FAIL';
 await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({status:report.status,cases:report.cases.map(({id,status,error})=>({id,status,error:error?.split('\n')[0]})),closure:report.closure,pageErrors:report.pageErrors,forbidden:report.forbidden}));
}
if(report.status!=='PASS')process.exitCode=1;
