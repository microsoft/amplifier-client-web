// The private worker form lives in excluded main.jsx. Exercise unchanged full
// client with a controlled HTTP/SSE peer; worker.spawn is an INERT receipt only.
import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
const out=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/u12-worker';await mkdir(out,{recursive:true});
const report={kind:'UNCHANGED FULL CLIENT / INERT HTTP SSE PEER',cases:[],pageErrors:[],forbidden:[],sourceHashes:{},
 pairedServer:'NONE (controlled peer only)',native:'BLOCKED: no device/account/AT authority',pixels:'NOT CAPTURED OR INSPECTED'};
for(const path of ['src/main.jsx','tests/u12-worker-browser.mjs','tests/shell-http-fixture.mjs'])report.sourceHashes[path]=createHash('sha256').update(await readFile(path)).digest('hex');
let vite,browser,page,held,state,spawnCount=0;const calls=[];
const initial=()=>({revision:1,settings:{workspace:'/synthetic'},runtime:{available:true},
 view:{panel:'worker',workerDraft:'',setupJourney:'done',navPinned:false,workSurface:'chat'},
 sessions:['a','b'].map(id=>({id,title:'Synthetic '+id,status:'idle',sessionKind:'root',workspace:'/synthetic',workspaceId:'project',historyManaged:true,historyLoaded:true,messages:[],workers:[],draft:''})),
 selectedSessionId:'a',selectedWorkspaceId:'project',workspaces:[{id:'project',name:'Synthetic',path:'/synthetic',available:true}],
 setup:{providers:[{id:'fixture',module:'provider-fixture',enabled:true,config:{default_model:'fixture'}}],providersLoadedAt:1,providersWorkspace:'/synthetic'},canvas:{open:false}});
const emit=async patch=>{state={...state,...patch,revision:state.revision+1};await page.evaluate(s=>window.emitState(s),shell.state())};
const shell=createShellHttpFixture(()=>state);
async function fresh(width=1440){state=initial();held=null;await page.setViewportSize({width,height:1000});await page.goto(vite.resolvedUrls.local[0]);await expect(page.getByLabel('Work to delegate')).toBeVisible({timeout:30000})}
const count=()=>calls.filter(c=>c.action==='worker.spawn').length;
const start=async text=>{await page.getByLabel('Work to delegate').fill(text);await expect.poll(()=>state.view.workerDraft).toBe(text);await page.getByRole('button',{name:'Start worker',exact:true}).click();await expect.poll(()=>!!held).toBe(true)};
async function settle(failed=false){const saved=held;held=null;state.revision++;await saved.route.fulfill(failed?{status:403,json:{accepted:false,error:'Synthetic worker admission refused'}}:{json:{accepted:true,state:shell.state()}})}
async function check(id,options,run){try{await run();report.cases.push({id,surface:'coordination.worker',options,status:'PASS'})}catch(e){report.cases.push({id,surface:'coordination.worker',options,status:'FAIL',error:e.message});throw e}}
try{
 state=initial();
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),resolve:{preserveSymlinks:true},
 cacheDir:'node_modules/.vite-u12-worker',server:{host:'127.0.0.1',port:0,hmr:false},
 optimizeDeps:{entries:['index.html'],include:['react','react-dom','react-dom/client','lucide-react']}});
 await vite.listen();browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--single-process','--no-zygote','--no-sandbox','--disable-dev-shm-usage']});
 page=await browser.newPage({viewport:{width:1440,height:1000}});page.setDefaultTimeout(8000);page.on('pageerror',e=>report.pageErrors.push(e.message));
 await page.addInitScript(installFixtureEvents);
 await page.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url()),path=url.pathname;
  if(url.hostname!=='127.0.0.1'){report.forbidden.push(url.origin);return route.abort()}
  if(!path.startsWith('/api/'))return route.continue();
  const adapted=shell.response(request);if(adapted!==undefined)return route.fulfill({json:adapted});
  if(path==='/api/state')return route.fulfill({json:shell.state()});
  if(path==='/api/actions'&&request.method()==='GET')return route.fulfill({json:[]});
  if(path==='/api/actions'){
   const body=request.postDataJSON();calls.push(body);
   if(body.action==='worker.spawn'){spawnCount++;held={route,body};return}
   if(body.action==='view.update')state.view={...state.view,...body.args.patch};
   else if(!['theme.list','modules.diagnostics','shell.report','attention.read'].includes(body.action)){report.forbidden.push(body.action);return route.fulfill({status:403,json:{accepted:false,error:'FORBIDDEN synthetic action'}})}
   state.revision++;return route.fulfill({json:{accepted:true,result:body.action==='theme.list'?{items:[],errors:[]}:body.action==='modules.diagnostics'?{items:[]}: {},state:shell.state()}});
  }
  return route.fulfill({json:{items:[]}});
 });
 await check('U12-W01',['blank-disabled','keyboard','cancel-private-retention','narrow390'],async()=>{
  await fresh(390);await expect(page.getByRole('button',{name:'Start worker',exact:true})).toBeDisabled();
  await page.getByLabel('Work to delegate').fill('PRIVATE unsent instruction');
  await expect.poll(()=>state.view.workerDraft).toBe('PRIVATE unsent instruction');
  await page.getByRole('button',{name:'Close panel',exact:true}).focus();await page.keyboard.press('Enter');
  await expect(page.getByLabel('Work to delegate')).toHaveCount(0);assert.equal(count(),0);
  await emit({view:{...state.view,panel:'worker'}});await expect(page.getByLabel('Work to delegate')).toHaveValue('PRIVATE unsent instruction');
  const box=await page.getByLabel('Work to delegate').boundingBox();assert.ok(box.x>=0&&box.x+box.width<=391);
 });
 await check('U12-W02',['inert-admission-error','private-draft-preserved','no-replay'],async()=>{
  await fresh();const before=count();await start('PRIVATE refused instruction');await settle(true);
  await expect(page.getByText('Synthetic worker admission refused',{exact:false}).first()).toBeVisible();
  await expect(page.getByLabel('Work to delegate')).toHaveValue('PRIVATE refused instruction');
  await expect(page.getByRole('button',{name:'Start worker',exact:true})).toBeEnabled();assert.equal(count(),before+1);
 });
 await check('U12-W03',['late-success','newer-private-instruction','same-chat','one-inert-dispatch'],async()=>{
  await fresh();const before=count();await start('PRIVATE original instruction');
  await expect(page.getByRole('button',{name:'Starting…',exact:true})).toBeDisabled();
  // Ordered view persistence may wait behind admission; assert the editable
  // local pending draft, not an impossible server acknowledgement before settle.
  await page.getByLabel('Work to delegate').fill('PRIVATE newer instruction');await expect(page.getByLabel('Work to delegate')).toHaveValue('PRIVATE newer instruction');
  await settle();await expect(page.getByRole('button',{name:'Start worker',exact:true})).toBeEnabled();
  await expect(page.getByLabel('Work to delegate')).toHaveValue('PRIVATE newer instruction');assert.equal(count(),before+1);
 });
 await check('U12-W04',['late-success','different-chat','new-visit-private-retained'],async()=>{
  await fresh();const before=count();await start('PRIVATE chat A');
  await emit({selectedSessionId:'b',view:{...state.view,workerDraft:'PRIVATE chat B'}});
  await expect(page.getByLabel('Work to delegate')).toHaveValue('PRIVATE chat B');assert.equal(held.body.args.sessionId,'a');
  await settle();await expect(page.getByRole('button',{name:'Start worker',exact:true})).toBeEnabled();
  await expect(page.getByLabel('Work to delegate')).toHaveValue('PRIVATE chat B');assert.equal(count(),before+1);
 });
 assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.forbidden,[]);report.status='PASS';
}catch(e){report.status='FAIL';report.error=e.stack;process.exitCode=1}
finally{
 if(held)await held.route.fulfill({status:403,json:{accepted:false,error:'Synthetic fixture closing'}});
 report.inertSpawnCount=spawnCount;report.calls=calls.map(c=>({action:c.action,id:c.id,args:c.action==='worker.spawn'?{sessionId:c.args.sessionId,instruction:'REDACTED PRIVATE SYNTHETIC TEXT'}:c.args}));
 await writeFile(out+'/worker-report.json',JSON.stringify(report,null,2)+'\n');await browser?.close();await vite?.close();
 console.log(JSON.stringify({status:report.status,cases:report.cases.length,failed:report.cases.filter(c=>c.status==='FAIL'),pageErrors:report.pageErrors,forbidden:report.forbidden}));
}