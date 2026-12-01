// H27/H20 and --settings-header consumer journeys: full App, localhost HTTP + native SSE.
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {createShellHttpFixture} from './shell-http-fixture.mjs';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const output=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/header20-consumer';await mkdir(output,{recursive:true});
const root=fileURLToPath(new URL('../',import.meta.url));
const settingsHeaderOnly=process.argv.includes('--settings-header');
const initial=()=>({revision:1,settings:{workspace:'/literal-header',bundle:'literal'},runtime:{available:true},
 view:{mode:'chat',workSurface:'chat',setupJourney:'done',navPinned:true,draft:'',panel:null,settingsSection:'ai',settingsExpanded:['external-agents'],canvasFocused:false,canvasControlsExpanded:false,canvasDraft:{}},
 sessions:[{id:'header-consumer-chat',title:'Literal consumer chat',sessionKind:'root',workspace:'/literal-header',workspaceId:'literal-workspace',status:'idle',historyManaged:true,historyLoaded:true,messages:[{id:'literal-answer',role:'assistant',text:'Literal retained answer'}],workers:[]}],
 workspaces:[{id:'literal-workspace',name:'Literal workspace',path:'/literal-header',available:true}],selectedSessionId:'header-consumer-chat',selectedWorkspaceId:'literal-workspace',
 setup:{providers:[{id:'literal',module:'provider-literal',config:{default_model:'literal-model'}}],providersLoadedAt:1,providersWorkspace:'/literal-header'},canvas:{id:'header-settings',kind:'settings',title:'Settings',open:true}});
let state=initial(),shell=createShellHttpFixture(()=>state),mode='refuse-home',streams=new Set(),sseOpened=0;
const report={kind:settingsHeaderOnly?'SETTINGS_HEADER_INERT_RECOVERY':'HEADER20_FULL_APP_HTTP_NATIVE_SSE_INERT',cases:[],commands:[],forbidden:[],pageErrors:[],sseFrames:0,cleanup:[],limits:['Literal controlled HTTP+nativeEventSource peer only; no actual host/provider/model/private capture or effectful operation.',settingsHeaderOnly?'DOM hit testing and pointer activation in Chromium; no native WCO or Edge on macOS.':'Home uses actual optimistic pending view; no false final route after refusal. The Settings draft guard is demonstrated on reachable Canvas Settings.']};
const files=['src/main.jsx','src/api.js','src/state-stream.js','src/work-shell.jsx','src/responsive-navigation.jsx','src/settings-drafts.jsx','src/external-agent-settings.jsx','src/pending-view.js','src/conversation-navigation.js','tests/header20-consumer-browser.mjs','tests/shell-http-fixture.mjs','package-lock.json','build-inputs.lock.json'];report.hashes=Object.fromEntries(await Promise.all(files.map(async f=>[f,createHash('sha256').update(await readFile(root+f)).digest('hex')])));
const snapshot=()=>shell.state();
const json=(res,value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value))};
const emit=()=>{state={...state,revision:state.revision+1};for(const res of streams){res.write('event: state\ndata: '+JSON.stringify(snapshot())+'\n\n');report.sseFrames++}};
let vite,browser,context,page;
async function settingsHeaderRecovery(){
 state={...initial(),canvas:{open:false}};
 shell=createShellHttpFixture(()=>state);
 page=await context.newPage();
 page.on('pageerror',error=>report.pageErrors.push(error.message));
 for(const width of [828,1440]){
  await page.setViewportSize({width,height:900});
  const row={id:`settings-header-${width}`,status:'running',checkpoints:[]};report.cases.push(row);
  const app=page.locator('#amp-one[data-app-connection="connected"]');
  const header=page.locator('[data-part="header"]');
  const chat=header.getByRole('button',{name:'Chat',exact:true});
  const menu=header.getByRole('group',{name:'Chat',exact:true});
  const dialog=page.getByRole('dialog',{name:'Settings',exact:true});
  const hit=()=>header.locator('button[aria-label="Home"]').evaluate(button=>{
   const rect=button.getBoundingClientRect();
   const node=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);
   return {inert:button.closest('header').inert,control:button.contains(node),hit:node?.id||node?.tagName};
  });
  try{
   if(width===828)await page.goto(vite.resolvedUrls.local[0]);
   await expect(app).toBeVisible();
   await expect(app).toHaveAttribute('data-theme-scheme','dark');await expect(app).toHaveAttribute('data-decorations','on');
   row.checkpoints.push({stage:'initial',...await hit()});
   assert.equal(row.checkpoints.at(-1).control,true,'Home receives pointer hit before Settings');
   for(const closeWith of ['button','escape']){
    await page.keyboard.press('Control+,');
    await expect(dialog).toBeVisible();
    row.checkpoints.push({stage:`open-before-${closeWith}`,...await hit()});
    assert.equal(row.checkpoints.at(-1).control,false,'Modal blocks background header hits');
    assert.equal(row.checkpoints.at(-1).inert,true,'Modal keeps header inert');
    if(closeWith==='escape')await page.keyboard.press('Escape');
    else await dialog.getByRole('button',{name:/^Close (panel|settings)$/}).filter({visible:true}).click();
    await expect(dialog).toHaveCount(0);
    row.checkpoints.push({stage:`closed-via-${closeWith}`,...await hit()});
    assert.equal(row.checkpoints.at(-1).inert,false,JSON.stringify(row.checkpoints.at(-1)));
    assert.equal(row.checkpoints.at(-1).control,true,'Closing Settings restores the Home hit target');
    await chat.click();await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');await expect(menu).toHaveCount(0);
   }
   row.status='passed';
  }catch(error){row.status='failed';row.error=error.message;throw error}
 }
}
try{
 vite=await createServer({configFile:false,root,cacheDir:output+'/vite-cache',server:{host:'127.0.0.1',port:0,hmr:{port:0}},optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime']},plugins:[{name:'literal-header-api',configureServer(server){server.middlewares.use(async(req,res,next)=>{
  const url=new URL(req.url,'http://fixture');if(!url.pathname.startsWith('/api/'))return next();
  const requestShell=shell;
  try{
   if(url.pathname==='/api/events'){sseOpened++;res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});streams.add(res);req.on('close',()=>streams.delete(res));res.write('event: state\ndata: '+JSON.stringify(snapshot())+'\n\n');report.sseFrames++;return}
   let text='';for await(const chunk of req)text+=chunk;const body=text?JSON.parse(text):{};
   const basic=requestShell.response({url:()=>url.href,postDataJSON:()=>body});if(basic!==undefined)return json(res,basic);
   if(url.pathname==='/api/state')return json(res,snapshot());if(url.pathname==='/api/actions'&&req.method==='GET')return json(res,[]);
   if(url.pathname==='/api/actions'){
    report.commands.push(body);
    if(body.action==='externalAgents.list')return json(res,{accepted:true,result:{agents:[]}});
    if(body.action==='theme.list')return json(res,{accepted:true,result:{items:[],errors:[]}});
    if(['shell.report','shell.view.update','client.viewReport','client.update','appearance.preferences.read','attention.read','configuration.defaults','providers.list','providers.decisionModels','providers.suggestionModels','routing.list','modules.diagnostics','bundles.list'].includes(body.action))return json(res,{accepted:true,result:{}});
    if(body.action==='view.update'){
     if(body.args?.patch?.workSurface==='home'){
      // A malformed acknowledgement makes the real API throw unconfirmed,
      // without Chromium's own retry of an empty socket response.
      if(mode==='throw-home'){res.writeHead(200,{'Content-Type':'application/json'});res.end('{unreadable fixture acknowledgement');return}
      return json(res,{accepted:false,error:'H27 fixture refused Home'},409);
     }
     state={...state,view:{...state.view,...body.args.patch}};emit();return json(res,{accepted:true,state:snapshot()});
    }
    if(body.action==='session.pin')return json(res,{accepted:false,error:'H20 fixture refused Pin'},409);
    report.forbidden.push(body.action);return json(res,{accepted:false,error:'Forbidden fixture action: '+body.action},403);
   }
   if(req.method==='POST'&&url.pathname==='/api/view')return json(res,{accepted:true});
   report.forbidden.push(req.method+' '+url.pathname);return json(res,{accepted:false,error:'Fixture route unavailable'},403);
  }catch(error){report.forbidden.push('middleware:'+error.message);if(!res.headersSent)json(res,{accepted:false,error:'Fixture error'},500);else res.end()}
 })}}]});await vite.listen();
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||'/usr/bin/chromium',args:['--disable-dev-shm-usage']});context=await browser.newContext({viewport:{width:1440,height:1000},colorScheme:settingsHeaderOnly?'dark':'light',serviceWorkers:'block'});
 const origin=vite.resolvedUrls.local[0];await context.route('**/*',route=>new URL(route.request().url()).origin===new URL(origin).origin?route.continue():(report.forbidden.push('off-origin'),route.abort()));
 if(settingsHeaderOnly)await settingsHeaderRecovery();
 for(const nextMode of settingsHeaderOnly?[]:['refuse-home','throw-home','refuse-pin']){
  state=initial();shell=createShellHttpFixture(()=>state);mode=nextMode;await page?.close();page=await context.newPage();page.setDefaultTimeout(10000);page.on('pageerror',e=>report.pageErrors.push(e.message));
  const row={leaf:nextMode==='refuse-pin'?'DERIVED-v14-H20':'DERIVED-v14-H27',id:nextMode,expected:'Real public dispatch refusal/throw keeps selected route/private Settings draft; real guard Keep works, no replay',status:'running',commandStart:report.commands.length};report.cases.push(row);
  try{
   await page.goto(origin);await expect(page.locator('#amp-one[data-app-connection="connected"]')).toBeVisible();
   const settings=page.locator('.a-settings-canvas');await expect(settings).toBeVisible();await settings.getByRole('button',{name:'Add external agent',exact:true}).click();const name=settings.getByLabel('Name',{exact:true});await name.fill('Synthetic private header draft Ω');
   await expect(settings.getByText('You have unsaved settings changes. They are kept while Settings stays open.',{exact:true})).toBeVisible();
   const keep=async()=>{
    const close=page.getByRole('button',{name:'Hide canvas',exact:true});await close.click();const guard=page.getByRole('alertdialog',{name:'Unsaved settings changes',exact:true});await expect(guard).toBeVisible();await guard.getByRole('button',{name:'Keep settings open',exact:true}).click();await expect(guard).toHaveCount(0);await expect(name).toHaveValue('Synthetic private header draft Ω');
   };
   await keep();
   const before=report.commands.length;
   if(nextMode==='refuse-pin'){const trigger=page.getByRole('button',{name:'Chat',exact:true});await trigger.focus();await page.keyboard.press('Enter');const pin=page.getByRole('group',{name:'Chat',exact:true}).getByRole('button',{name:'Pin',exact:true});await pin.focus();await page.keyboard.press('Enter');await expect(page.getByRole('alert').filter({hasText:'H20 fixture refused Pin'})).toBeVisible()}
   else{const home=page.getByRole('button',{name:'Home',exact:true});await home.focus();await page.keyboard.press('Enter');if(nextMode==='refuse-home')await expect(page.getByRole('alert').filter({hasText:'H27 fixture refused Home'})).toBeVisible();else await expect(page.getByRole('alert').filter({hasText:'The server returned an unexpected response (200).'})).toBeVisible()}
   await expect(page.locator('#amp-one')).toHaveAttribute('data-work-surface','chat');await expect(page.getByRole('button',{name:'Home',exact:true})).not.toHaveAttribute('aria-current','page');await expect(name).toHaveValue('Synthetic private header draft Ω');
   const saved=await page.evaluate(()=>{const s=window.amplifier.getState();return {surface:s.view.workSurface||'chat',session:s.selectedSessionId,workspace:s.selectedWorkspaceId,pins:s.pinnedSessionIds||[]}});assert.deepEqual(saved,{surface:'chat',session:'header-consumer-chat',workspace:'literal-workspace',pins:[]});
   await keep();await page.waitForTimeout(100);
   const requests=report.commands.slice(before).filter(c=>nextMode==='refuse-pin'?c.action==='session.pin':c.action==='view.update'&&c.args.patch?.workSurface==='home');assert.equal(requests.length,1);assert.ok(requests[0].id);if(nextMode==='refuse-pin')assert.deepEqual(requests[0].args,{id:'header-consumer-chat',pinned:true});
   const sceneCommands=report.commands.slice(row.commandStart);assert.equal(sceneCommands.some(c=>['externalAgents.save','externalAgents.remove','canvas.visibility','canvas.tabClose','session.delete','session.archive','conversation.send','session.create'].includes(c.action)),false);assert.doesNotMatch(JSON.stringify(sceneCommands),/Synthetic private header draft/);
   row.observed={saved,requests,sseOpened,realGuardKeepBeforeAndAfter:true,privateDraftKept:true,unexpectedCommitActions:0};row.status='passed';
  }catch(error){row.status='failed';row.error=error.message;row.text=(await page.locator('body').innerText()).slice(0,16000);throw error}finally{row.commands=report.commands.slice(row.commandStart)}
 }
 assert.ok(sseOpened>=(settingsHeaderOnly?1:3));assert.deepEqual(report.forbidden,[]);assert.deepEqual(report.pageErrors,[]);report.status='passed';
}catch(error){report.status='failed';report.error=error.message;throw error}
finally{
 for(const [resource,close,present] of [['context',()=>context.close(),!!context],['browser',()=>browser.close(),!!browser],['streams',async()=>{for(const res of streams)res.end();streams.clear()},true],['vite',()=>vite.close(),!!vite]]){const item={resource,attempted:present,closed:false};report.cleanup.push(item);if(present)try{await close();item.closed=true}catch(error){item.error=error.message}}
 if(report.cleanup.some(x=>x.attempted&&!x.closed))report.status='failed';await writeFile(output+'/result.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({output,status:report.status,cases:report.cases.map(c=>[c.id,c.status]),forbidden:report.forbidden,pageErrors:report.pageErrors,cleanup:report.cleanup}));if(report.cleanup.some(x=>x.attempted&&!x.closed))throw Error('Consumer cleanup failed');
}
