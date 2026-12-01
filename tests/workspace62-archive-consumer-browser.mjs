// Four frozen workspace62 classes, not an archive feature/root completion test.
// Unchanged App + public controls -> real loopback HTTP + native EventSource.
// First run workspace62-archive-build.mjs, let that process exit, then run this
// under the parent's NONBLOCKING browser lock, capacity guard and subreaper.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,isAbsolute,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setImmediate as nextTurn} from 'node:timers/promises';
import {chromium,expect} from '@playwright/test';
import {createShellHttpFixture} from './shell-http-fixture.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=process.env.WORKSPACE62_ARCHIVE_OUTPUT;
assert.equal(process.getuid(),65534);assert.ok(output&&isAbsolute(output)&&!output.startsWith(root));
await mkdir(output,{recursive:true});
const base='adb88f38975321c05fba4e5733c46e541d6a0f80';
const frozen={sha256:'cecc706b33b828fd16695f1aeb30c2646632506d483c45f74e5889548e955c65',
 filename:'frozen62-v45.json',classes:[3,4,5,6].map(n=>({
 id:'navigation.archive::DERIVED::current-visible-control::'+n,pointer:'/surfaces/1/classes/'+(n-1)}))};
const current='archive62-current',other='archive62-other',workspace='archive62-workspace';
const privateDraft='ARCHIVE62_PRIVATE_UNSENT_\u03a9',privateSetting='ARCHIVE62_PRIVATE_SETTINGS_\u03a9';
const titles={[current]:'Literal current archive chat',[other]:'Literal other archive chat'};
const report={kind:'WORKSPACE62_FOUR_ARCHIVE_APP_CONSUMER_CLASSES',sourceBase:base,frozen,
 status:'running',cases:[],commands:[],requests:[],attachments:[],listeners:[],frames:[],
 forbidden:[],pageErrors:[],cleanup:[],runtime:{node:process.version,uid:process.getuid()},
 limits:[
  'Literal fixture only: no actual Unified server/session/archive, provider/model, OS, filesystem or I01 acceptance.',
  'ESBuild consumer-only bundle, not a production Vite/release artifact. Compiler exited before Chromium.',
  'Installed Node runtime recorded explicitly; no runtime or package installation.',
  'Clock is Playwright controlled; hidden-state case supplies a controlled document.hidden getter and visibilitychange, not native tab-background acceptance.',
  'Only four named frozen classes and their finite conjunctions; no all-archive/all-workspace62 or appearance matrix claim.',
  'External shared-lock/cgroup/reaper evidence is in the parent-owned execution log, not inferred from this report.',
 ]};
let revision=1,scenario,server,browser,origin;
const clients=new Map(),streams=new Map(),contexts=[],held=[];
const clone=x=>structuredClone(x);
const leak=x=>[privateDraft,privateSetting].some(value=>JSON.stringify(x).includes(value));
function initial(settings=false){return {mode:'chat',workSurface:'chat',setupJourney:'done',
 navPinned:true,navExpanded:true,navMode:'browse',navAge:'all',navChatScope:'all',panel:null,
 draft:privateDraft,settingsSection:'ai',settingsExpanded:['external-agents'],
 canvasFocused:false,canvasControlsExpanded:false,canvasDraft:{},fixtureSettings:settings};}
function input(record){return {revision,settings:{workspace:'/literal-archive62',bundle:'literal-inert'},runtime:{available:true},
 view:clone(record.view),selectedSessionId:current,selectedWorkspaceId:workspace,
 workspaces:[{id:workspace,name:'Literal archive workspace',path:'/literal-archive62',available:true}],
 sessions:[current,other].map(id=>({id,title:titles[id],sessionKind:'root',location:{kind:'managed'},
  workspace:'/literal-archive62/'+id,status:'idle',historyManaged:true,historyLoaded:true,
  recentActivityAt:1700000000,messages:[{id:id+'-answer',role:'assistant',text:'Literal retained answer; no execution.'}],workers:[]})),
 setup:{providers:[{id:'literal-inert',module:'provider-literal-inert',config:{default_model:'literal-no-execution'}}],
  providersLoadedAt:1,providersWorkspace:'/literal-archive62'},
 conversationOrganization:{archived:clone(record.archived)},
 canvas:record.settings?{id:'archive62-settings',kind:'settings',title:'Settings',open:true}:{open:false}};}
function decorate(value,record){
 const result=clone(value),envelope=result.shellResources||(result.instances&&result.bootstrapKey?result:null);
 if(envelope)for(const entry of Object.values(envelope.instances)){
  const resources=entry.resources;
  // Keep the shell resource context joined to this client and organization.
  if(resources.context)Object.assign(resources.context.value,{conversationOrganization:{archived:clone(record.archived)}});
  if(resources.workspaceShortcuts)resources.workspaceShortcuts.value={
   navigationAge:record.view.navAge,workspaceShortcuts:input(record).workspaces.map(row=>({...row,workspaceId:row.id}))};
  // The common adapter already supplies exact recent query/client/limit scope.
  for(const name of ['recentNavigation','sidebarRecent','sidebarSearch']){
   const value=resources[name]?.value;
   const page=name==='recentNavigation'?value?.recentNavigation:value?.sidebarNavigation?.[name.slice(7).toLowerCase()];
   if(page){page.items=page.items.filter(row=>!record.archived[row.id]);page.total=page.items.length;
    if(name==='recentNavigation')value.recentShortcuts=page.items;}
  }
 }
 return result;
}
const snapshot=record=>decorate(record.shell.state(),record);
const json=(res,value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
function publish(record,reason){
 const value=snapshot(record);
 for(const [res,row] of streams)if(row.clientId===record.id&&!res.destroyed){
  res.write('event: state\ndata: '+JSON.stringify(value)+'\n\n');row.frames++;
  report.frames.push({listenerId:row.id,clientId:record.id,revision,reason});
 }
}
function settle(item){
 assert.equal(item.done,false);item.done=true;
 const {record,body,res}=item,archive=body.action==='session.archive';
 if(scenario.outcome==='refused')return json(res,{accepted:false,error:'ARCHIVE62 literal refusal'},409);
 if(scenario.outcome==='unknown'){res.writeHead(200,{'Content-Type':'application/json'});res.end('{literal-unreadable-ack');return;}
 if(archive)record.archived[body.args.id]=true;else delete record.archived[body.args.id];
 revision++;publish(record,body.action);
 json(res,{accepted:true,result:{id:body.args.id,archived:archive},state:snapshot(record)});
}
async function handler(req,res){
 const url=new URL(req.url,'http://literal-archive62');
 try{
  if(!url.pathname.startsWith('/api/')){
   const path=url.pathname==='/'?resolve(output,'bundle/index.html'):
    url.pathname.startsWith('/bundle/')?resolve(output,'.'+url.pathname):resolve(root,'public','.'+url.pathname);
   assert.ok(path.startsWith(resolve(output,'bundle')+'/')||path.startsWith(resolve(root,'public')+'/'));
   const bytes=await readFile(path).catch(()=>null);if(!bytes){res.writeHead(404);res.end();return;}
   const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
   res.writeHead(200,{'Content-Type':mime[extname(path)]||'application/octet-stream'});res.end(bytes);return;
  }
  let text='';for await(const part of req){text+=part;assert.ok(text.length<1_000_000);}
  const body=text?JSON.parse(text):{};assert.equal(leak(body),false,'Private input leaked outbound');
  const clientId=url.searchParams.get('clientId')||req.headers['x-amplifier-client'];
  report.requests.push({method:req.method,path:url.pathname,clientId,action:body.action||null});
  const request={url:()=>url.href,postDataJSON:()=>body};
  if(url.pathname==='/api/clients/attach'&&req.method==='POST'){
   assert.equal(body.kind,'web');assert.equal(body.protocolVersion,1);assert.equal(body.clientId,clientId);
   assert.match(clientId,/^[0-9a-f-]{36}$/);assert.equal(clients.has(clientId),false);
   const record={id:clientId,view:initial(scenario.settings),settings:scenario.settings,archived:{},scenario:scenario.id};
   record.shell=createShellHttpFixture(()=>input(record));clients.set(clientId,record);
   report.attachments.push({clientId,scenario:scenario.id});return json(res,record.shell.response(request));
  }
  const record=clients.get(clientId);assert.ok(record,'Exact attached client identity required');
  if(url.pathname==='/api/events'&&req.method==='GET'){
   assert.equal(url.searchParams.get('transport'),'delta-v1');assert.match(req.headers.accept||'',/text\/event-stream/);
   res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});res.flushHeaders();
   const row={id:'archive62-stream-'+(report.listeners.length+1),clientId,frames:0,closed:false};
   streams.set(res,row);report.listeners.push(row);res.once('close',()=>{row.closed=true;streams.delete(res);});
   publish(record,'stream-baseline');return;
  }
  if(url.pathname==='/api/state'&&req.method==='GET')return json(res,snapshot(record));
  if(url.pathname==='/api/shell'||url.pathname==='/api/shell/resources')return json(res,decorate(record.shell.response(request),record));
  if(url.pathname==='/api/actions'&&req.method==='GET')return json(res,[]);
  if(url.pathname==='/api/view'&&req.method==='POST'){assert.equal(body.clientId,clientId);return json(res,{accepted:true});}
  if(url.pathname==='/api/actions'&&req.method==='POST'){
   report.commands.push({clientId,scenario:record.scenario,...clone(body)});
   if(body.action==='appearance.preferences.read')return json(res,record.shell.response(request));
   if(body.action==='theme.list')return json(res,{accepted:true,result:{items:[],errors:[]}});
   if(body.action==='externalAgents.list')return json(res,{accepted:true,result:{agents:[]}});
   if(body.action==='shell.report'){assert.equal(body.args.clientId,clientId);return json(res,{accepted:true,result:{recorded:true}});}
   assert.ok(typeof body.id==='string'&&body.id.length>0);
   if(body.action==='view.update'){
    const patch=body.args.patch;assert.ok(patch&&typeof patch==='object');
    const allowed=['workSurface','workWorkspaceId','workWorkspaceTab','panel','navExpanded','toolbarMenuOpen','canvasTab','notice'];
    assert.ok(Object.keys(patch).every(key=>allowed.includes(key)),'Unexpected view patch: '+Object.keys(patch));
    record.view={...record.view,...clone(patch)};revision++;publish(record,'view.update');
    return json(res,{accepted:true,state:snapshot(record)});
   }
   if(['session.archive','session.restore'].includes(body.action)){
    assert.deepEqual(Object.keys(body.args),['id']);assert.ok([current,other].includes(body.args.id));
    const item={record,body,res,done:false};held.push(item);
    if(!scenario.hold)settle(item);return;
   }
   report.forbidden.push({action:body.action});return json(res,{accepted:false,error:'Forbidden literal fixture action'},403);
  }
  report.forbidden.push({path:url.pathname});return json(res,{accepted:false,error:'Forbidden literal route'},403);
 }catch(error){report.forbidden.push({path:url.pathname,error:error.message});if(!res.headersSent)json(res,{accepted:false,error:error.message},500);else res.end();}
}
const notice=page=>page.locator('[data-archive-notice]');
const calls=(id,action)=>report.commands.filter(row=>row.scenario===id&&row.action===action);
async function inspect(page){return page.evaluate(({privateDraft})=>{
 const s=window.amplifier.getState(),a=document.activeElement;
 return {clientId:s.client.id,selectedSessionId:s.selectedSessionId,surface:s.view.workSurface||'chat',
  privateDraftKept:s.view.draft===privateDraft,archived:Object.keys(s.conversationOrganization?.archived||{}),
  active:{tag:a?.tagName,text:a?.textContent?.trim().slice(0,100),label:a?.getAttribute('aria-label')},
  nativeEventSource:/\[native code\]/.test(Function.prototype.toString.call(window.EventSource)),
  eventShim:typeof window.fixtureEventState!=='undefined'};
 },{privateDraft});}
async function archive(page,id=current){
 if(id===current){
  await page.getByRole('button',{name:'Chat',exact:true}).focus();await page.keyboard.press('Enter');
  const button=page.getByRole('group',{name:'Chat',exact:true}).getByRole('button',{name:'Archive',exact:true});
  await button.focus();await page.keyboard.press('Enter');
 }else{
  const details=page.getByRole('button',{name:'Details and actions for '+titles[id],exact:true});
  // Quiet-sidebar affordances are revealed by ordinary row hover, not force.
  await details.locator('..').hover();await page.clock.runFor(64);await details.click();
  const button=page.getByRole('dialog',{name:'Details for '+titles[id],exact:true}).getByRole('button',{name:'Archive '+titles[id],exact:true});
  await button.focus();await page.keyboard.press('Enter');
 }
 await expect(notice(page)).toBeVisible();
 await expect.poll(()=>calls(scenario.id,'session.archive').length).toBe(1);
 assert.deepEqual(calls(scenario.id,'session.archive')[0].args,{id});
}
async function blurNotice(page){
 await page.mouse.move(1,1);await page.getByRole('button',{name:/^(Open|Close) navigation$/}).focus();
 await page.clock.runFor(32);
}
async function success(page){await expect(notice(page)).toContainText('Chat archived');}
async function noReplay(id,archives=1,restores=0){
 assert.equal(calls(id,'session.archive').length,archives);assert.equal(calls(id,'session.restore').length,restores);
 for(const action of ['session.archive','session.restore'])for(const row of calls(id,action))assert.ok(row.id);
 const ids=report.commands.filter(row=>row.scenario===id&&['session.archive','session.restore'].includes(row.action)).map(row=>row.id);
 assert.equal(new Set(ids).size,ids.length);assert.equal(leak(report.commands),false);
}
async function runCase(id,classes,options,fn){
 scenario={id,hold:false,settings:false,outcome:'success',...options};
 const row={id,classes:classes.map(n=>frozen.classes.find(c=>c.id.endsWith('::'+n))),status:'running'};report.cases.push(row);
 let context,page;
 try{
  context=await browser.newContext({viewport:{width:1440,height:1000}});contexts.push({context,closed:false});
  context.on('close',()=>{contexts.find(x=>x.context===context).closed=true;});
  await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():(report.forbidden.push({offOrigin:true}),route.abort()));
  page=await context.newPage();page.setDefaultTimeout(7000);
  page.on('pageerror',error=>report.pageErrors.push({id,message:error.message}));
  await page.goto(origin);await expect(page.locator('#amp-one[data-app-connection="connected"]')).toBeVisible();
  await expect(page.getByRole('button',{name:'Chat',exact:true})).toBeVisible();
  await page.clock.install({time:new Date('2026-01-01T00:00:00Z')});await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
  row.observed=await fn(page);await noReplay(id,1,row.observed?.restores||0);
  const saved=await inspect(page);assert.equal(saved.privateDraftKept,true);assert.equal(saved.selectedSessionId,current);
  assert.equal(saved.nativeEventSource,true);assert.equal(saved.eventShim,false);
  assert.ok(report.listeners.some(x=>x.clientId===saved.clientId&&x.frames>0));
  row.final=saved;row.status='passed';
 }catch(error){
  row.status='failed';row.error=error.stack;
  if(page)try{row.failure={state:await inspect(page),text:(await page.locator('body').innerText()).slice(0,15000)};}catch{}
 }finally{
  // Settle only the explicitly held literal responses; never replay a command.
  for(const item of held.filter(x=>!x.done&&x.record.scenario===id)){item.done=true;json(item.res,{accepted:false,error:'Fixture ending'},409);}
  if(context)await context.close();
  row.commands=report.commands.filter(x=>x.scenario===id);
 }
}
try{
 const files=['src/main.jsx','src/archive-action.js','src/archive-feedback.jsx','src/notice-expiry.js','src/work-shell.jsx',
  'src/shell/navigation-components.jsx','src/settings-drafts.jsx','src/external-agent-settings.jsx','src/api.js','src/state-stream.js',
  'tests/shell-http-fixture.mjs','tests/workspace62-archive-build.mjs','tests/workspace62-archive-consumer-browser.mjs','package-lock.json','build-inputs.lock.json'];
 report.hashes=Object.fromEntries(await Promise.all(files.map(async path=>[path,createHash('sha256').update(await readFile(resolve(root,path))).digest('hex')])));
 assert.equal(report.hashes['src/archive-feedback.jsx'],'8640908e6ac47ff3d1cd68abfdb3e4d6dedc0def1a0b062104389f64be55fd2f');
 assert.equal(report.hashes['src/archive-action.js'],'bba513309f7939dbbe12dc4e9b887189c5a32c3e11b34d615d49b41c2d94fc7e');
 const bundle=JSON.parse(await readFile(resolve(output,'bundle-meta.json'),'utf8'));
 for(const [path,hash] of Object.entries(bundle.sourceHashes))assert.equal(createHash('sha256').update(await readFile(resolve(root,path))).digest('hex'),hash,'Build source changed: '+path);
 for(const [path,hash] of Object.entries(bundle.outputHashes))assert.equal(createHash('sha256').update(await readFile(resolve(output,path))).digest('hex'),hash,'Compiled fixture changed: '+path);
 report.bundle={kind:bundle.kind,node:bundle.node,sourceHashes:bundle.sourceHashes,outputHashes:bundle.outputHashes,joinsVerifiedBeforeBrowser:true};
 server=createServer(handler);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 origin='http://127.0.0.1:'+server.address().port;report.origin=origin;
 browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',
  args:['--renderer-process-limit=2','--no-zygote','--no-sandbox','--disable-dev-shm-usage']});
 await runCase('keep-open-toggle-real-expiry',[3,6],{},async page=>{
  await archive(page,other);await success(page);
  const keep=notice(page).getByRole('button',{name:'Keep open',exact:true});await keep.focus();await page.keyboard.press('Enter');
  await expect(notice(page).getByRole('button',{name:'Keeping open',exact:true})).toHaveAttribute('aria-pressed','true');
  await blurNotice(page);await page.clock.runFor(30_000);await success(page);
  const kept=notice(page).getByRole('button',{name:'Keeping open',exact:true});await kept.focus();await page.keyboard.press('Enter');
  await blurNotice(page);await page.clock.runFor(14_000);await success(page);
  await page.clock.runFor(1_100);await expect(notice(page)).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Undo',exact:true})).toHaveCount(0);
  assert.equal(calls(scenario.id,'view.update').length,0);
  return {keptBeyond15s:true,unkeepResumedProductionTimer:true,expiredUndoAbsent:true,localKeepActionsOnly:true};
 });
 for(const pause of ['hover','focus','hidden']){
  await runCase('expiry-pauses-'+pause,[3,6],{},async page=>{
   await archive(page,other);await success(page);await blurNotice(page);await page.clock.runFor(5_000);
   if(pause==='hover')await notice(page).hover();
   if(pause==='focus')await notice(page).getByRole('button',{name:'Undo',exact:true}).focus();
   if(pause==='hidden')await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'));});
   await page.clock.runFor(30_000);await success(page);
   if(pause==='hidden')await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});
   await blurNotice(page);await page.clock.runFor(9_000);await success(page);
   await page.clock.runFor(1_100);await expect(notice(page)).toHaveCount(0);await expect(page.getByRole('button',{name:'Undo',exact:true})).toHaveCount(0);
   assert.equal(calls(scenario.id,'view.update').length,0);
   return {pause,heldBeyond15s:true,resumedRemainingNotRestarted:true,noUndoAfterExpiry:true,hiddenInputControlled:pause==='hidden'};
  });
 }
 await runCase('pending-hides-dismiss-success-dismiss-local',[4],{hold:true},async page=>{
  await archive(page);await expect(notice(page)).toContainText('Archiving');
  await expect(notice(page).getByRole('button',{name:'Dismiss archive notification',exact:true})).toHaveCount(0);
  await expect(notice(page).getByRole('button',{name:'Undo',exact:true})).toHaveCount(0);
  await page.clock.runFor(30_000);await expect(notice(page)).toContainText('Archiving');
  await expect(notice(page).getByRole('button',{name:'Dismiss archive notification',exact:true})).toHaveCount(0);
  settle(held.find(x=>!x.done));await success(page);await page.clock.runFor(64);
  const before=report.commands.length;await notice(page).getByRole('button',{name:'Dismiss archive notification',exact:true}).click();
  await expect(notice(page)).toHaveCount(0);await page.clock.runFor(30_000);
  assert.equal(report.commands.length,before,'Dismiss must not dispatch any action');
  return {pendingDismissAbsent:true,dismissLocalOnly:true};
 });
 await runCase('current-navigation-heading-and-restore-focus',[5,6],{},async page=>{
  await archive(page);await success(page);await page.clock.runFor(64);
  await expect(page.locator('#amp-one')).toHaveAttribute('data-work-surface','chats');
  const heading=page.locator('[data-part="work-browser"] h1');await expect(heading).toBeFocused();
  const archiveFocus=await inspect(page);
  assert.equal(calls(scenario.id,'view.update').filter(x=>x.args.patch.workSurface==='chats').length,1);
  scenario.hold=true;await notice(page).getByRole('button',{name:'Undo',exact:true}).focus();await page.keyboard.press('Enter');
  await expect(notice(page)).toContainText('Restoring');await expect(notice(page).getByRole('button',{name:'Dismiss archive notification',exact:true})).toHaveCount(0);
  const target=page.getByRole('button',{name:/^(Open|Close) navigation$/});await target.focus();
  settle(held.find(x=>!x.done));await expect(notice(page)).toContainText('Chat restored');await page.clock.runFor(64);
  await expect(target).toBeFocused();await expect(notice(page).getByRole('button',{name:'Undo',exact:true})).toHaveCount(0);
  assert.deepEqual(calls(scenario.id,'session.restore')[0].args,{id:current});
  return {archiveHeadingFocused:true,archiveFocus,restores:1,restoreRetainsExistingFocus:true,restoreDoesNotNavigate:true};
 });
 await runCase('noncurrent-archive-no-navigation-or-focus-theft',[5,6],{hold:true},async page=>{
  await archive(page,other);const target=page.getByRole('button',{name:'Home',exact:true});await target.focus();
  settle(held.find(x=>!x.done));await success(page);await page.clock.runFor(64);
  await expect(target).toBeFocused();assert.equal((await inspect(page)).surface,'chat');
  assert.equal(calls(scenario.id,'view.update').length,0);assert.deepEqual(calls(scenario.id,'session.archive')[0].args,{id:other});
  return {noncurrentExactId:true,noNavigation:true,noFocusTheft:true};
 });
 await runCase('settings-private-draft-before-archive-ack',[5,6],{hold:true,settings:true},async page=>{
  const settings=page.locator('.a-settings-canvas');await expect(settings).toBeVisible();
  await archive(page);await expect(notice(page)).toContainText('Archiving');
  await settings.getByRole('button',{name:'Add external agent',exact:true}).click();
  const name=settings.getByLabel('Name',{exact:true});await name.fill(privateSetting);
  await expect(settings.getByText('You have unsaved settings changes. They are kept while Settings stays open.',{exact:true})).toBeVisible();
  settle(held.find(x=>!x.done));await expect(notice(page)).toContainText('Chat archived. Your current view was kept.');
  await page.clock.runFor(64);await expect(name).toHaveValue(privateSetting);await expect(name).toBeFocused();
  assert.equal((await inspect(page)).surface,'chat');assert.equal(calls(scenario.id,'view.update').length,0);
  await blurNotice(page);await page.clock.runFor(30_000);await expect(notice(page)).toContainText('Your current view was kept.');
  await page.getByRole('button',{name:'Close canvas panel',exact:true}).click();
  const guard=page.getByRole('alertdialog',{name:'Unsaved settings changes',exact:true});await expect(guard).toBeVisible();
  await guard.getByRole('button',{name:'Keep settings open',exact:true}).click();await expect(guard).toHaveCount(0);
  await expect(name).toHaveValue(privateSetting);await expect(settings).toBeVisible();
  assert.equal(leak(report.commands),false);
  assert.equal(report.commands.some(x=>x.scenario===scenario.id&&/^(externalAgents\.(save|remove)|canvas\.)/.test(x.action)),false);
  return {editedAfterDispatchBeforeAck:true,guardActuallyDirty:true,privateSettingKept:true,persistentNotice:true,realGuardKeep:true,noForcedInertControl:true};
 });
 for(const outcome of ['refused','unknown']){
  await runCase('original-'+outcome+'-no-undo-no-navigation',[4,6],{outcome},async page=>{
   await archive(page);await expect(notice(page)).toContainText(outcome==='refused'?'ARCHIVE62 literal refusal':'Could not confirm the change');
   await expect(notice(page).getByRole('button',{name:'Undo',exact:true})).toHaveCount(0);
   await page.clock.runFor(30_000);await expect(notice(page)).toBeVisible();
   assert.equal((await inspect(page)).surface,'chat');assert.equal(calls(scenario.id,'view.update').length,0);
   const before=report.commands.length;await notice(page).getByRole('button',{name:'Dismiss archive notification',exact:true}).click();
   await expect(notice(page)).toHaveCount(0);assert.equal(report.commands.length,before);
   return {outcome,exactOriginalRequest:calls(scenario.id,'session.archive')[0].id,notReplayed:true,noUndo:true};
  });
 }
 assert.deepEqual(report.forbidden,[]);assert.deepEqual(report.pageErrors,[]);
 assert.equal(report.cases.every(x=>x.status==='passed'),true,'One or more finite consumer scenarios failed');
 report.privateOutboundLeaks=0;report.status='passed';
}catch(error){report.status='failed';report.error=error.stack;}
finally{
 for(const item of contexts)if(!item.closed)try{await item.context.close();}catch(error){report.cleanup.push({resource:'context',closed:false,error:error.message});}
 report.cleanup.push({resource:'all sequential contexts',closed:contexts.every(x=>x.closed),count:contexts.length});
 if(browser)try{await browser.close();report.cleanup.push({resource:'browser',closed:!browser.isConnected()});}catch(error){report.cleanup.push({resource:'browser',closed:false,error:error.message});}
 for(const res of streams.keys())res.end();
 for(let i=0;i<100&&streams.size;i++)await nextTurn();
 report.cleanup.push({resource:'native SSE listeners',closed:streams.size===0&&report.listeners.every(x=>x.closed),remaining:streams.size});
 if(server){await new Promise(resolve=>server.close(resolve));report.cleanup.push({resource:'HTTP listener',closed:!server.listening});}
 if(report.cleanup.some(x=>!x.closed))report.status='failed';
 await writeFile(resolve(output,'result.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({status:report.status,cases:report.cases.map(x=>({id:x.id,status:x.status,error:x.error})),forbidden:report.forbidden,pageErrors:report.pageErrors,cleanup:report.cleanup}));
}
if(report.status!=='passed')process.exitCode=1;