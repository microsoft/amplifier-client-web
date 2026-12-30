// Normal client entry controls over a synthetic HTTP/SSE peer.
// Complements work-ux-browser component states; never calls a real host.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
const out=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/work-entry';
await mkdir(out,{recursive:true});
const session={id:'work-entry-owner',title:'Own synthetic work',status:'idle',workspace:'/synthetic/work',workspaceId:'workspace',
 sessionKind:'root',historyLoaded:true,historyManaged:true,messages:[],workers:[],schedules:[],task:null};
let state={revision:1,settings:{workspace:session.workspace},runtime:{available:true},
 view:{navPinned:false,navExpanded:false,workSurface:'chat'},sessions:[session],selectedSessionId:session.id,
 selectedWorkspaceId:'workspace',workspaces:[{id:'workspace',name:'Work fixture',path:session.workspace,available:true}],canvas:{open:false}};
const shell=createShellHttpFixture(()=>state),calls=[],errors=[],checkpoints=[];
let vite,browser;
try{
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),resolve:{preserveSymlinks:true},
  server:{host:'127.0.0.1',port:0,hmr:false}});
 await vite.listen();
 browser=await chromium.launch({headless:true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),
  args:process.env.CHROMIUM_SINGLE_PROCESS==='1'?['--single-process','--no-zygote','--no-sandbox','--disable-dev-shm-usage']:['--disable-dev-shm-usage']});
 const page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
 page.setDefaultTimeout(10000);page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(installFixtureEvents);
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  const adapted=shell.response(request);if(adapted!==undefined)return route.fulfill({json:adapted});
  if(path==='/api/state')return route.fulfill({json:shell.state()});
  if(path==='/api/actions'&&request.method()==='GET')return route.fulfill({json:[]});
  if(path==='/api/actions'){
   const body=request.postDataJSON();calls.push(body.action);
   if(body.action==='view.update'){state={...state,revision:state.revision+1,view:{...state.view,...body.args.patch}};return route.fulfill({json:{accepted:true,state:shell.state()}})}
   if(body.action==='canvas.visibility'){state={...state,revision:state.revision+1,canvas:{...state.canvas,open:body.args.open}};return route.fulfill({json:{accepted:true,state:shell.state()}})}
   const result=body.action==='task.get'?{status:'available',task:null}:
    body.action==='assignment.read'?{assignment:null}:
    body.action==='assignment.tasks.list'?{assignmentId:null,tasks:[],members:[],version:'none'}:
    body.action==='coordination.context'?{workspace:session.workspace,requests:[]}:
    body.action==='coordination.list'?{items:[],nextOffset:null}:
    body.action==='schedule.list'?{items:[]}:
    body.action==='theme.list'?{items:[],errors:[]}:body.action==='modules.diagnostics'?{items:[]}:{};
   return route.fulfill({json:{accepted:true,result,state:shell.state()}});
  }
  return route.fulfill({json:{items:[]}});
 });
 await page.goto(vite.resolvedUrls.local[0]);
 await expect(page.locator('#amp-one')).toBeVisible({timeout:30000});
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:1000});
  if(!state.canvas.open){
   const openCanvas=page.getByRole('button',{name:'Open canvas',exact:true});
   await openCanvas.focus();await expect(openCanvas).toBeFocused();await page.keyboard.press('Enter');
  }
  const chatActions=page.locator('#workspace-canvas').getByRole('button',{name:'Chat actions',exact:true});
  await chatActions.focus();await expect(chatActions).toBeFocused();await page.keyboard.press('Enter');
  const advanced=page.getByRole('menuitem',{name:'Advanced',exact:true});
  await advanced.focus();await page.keyboard.press('Enter');
  const work=page.getByRole('button',{name:'Work & automation',exact:false});
  await work.focus();await page.keyboard.press('Enter');
  await expect(page.getByRole('heading',{name:'Saved task',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Load saved task',exact:true}).click();
  await expect(page.getByText('No saved task is recorded.',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Create schedule',exact:true}).click();
  await expect(page.getByLabel('Saved instructions',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  checkpoints.push({id:'work.visible-entry::'+width,kind:'full-client-synthetic-peer',width,
   steps:['Open canvas','Chat actions','Advanced','Work & automation','Load saved task','Create schedule','Cancel'],
   result:'PASS',taskMutation:false,scheduleActivation:false,screenshot:`work-entry-${width}.png`});
  await page.screenshot({path:`${out}/work-entry-${width}.png`,mask:[page.locator('input,textarea,[data-private]')],animations:'disabled'});
  await page.getByRole('button',{name:'Close panel',exact:true}).click();
  // The client removes the panel some tens of milliseconds after the click, and
  // the header is inert until then. Wait for the dialog to unmount before proceeding.
  await expect(page.getByRole('dialog',{name:'Work & automation',exact:true})).toHaveCount(0);
 }
 assert.deepEqual(errors,[]);
 assert.ok(calls.every(action=>!['conversation.send','worker.spawn','schedule.create','schedule.update','approval.respond','task.create'].includes(action)));
 await writeFile(out+'/report.json',JSON.stringify({kind:'NORMAL VISIBLE ENTRY / SYNTHETIC HTTP SSE',
  checkpoints,calls,errors,scope:'No actual server/runtime/provider/work execution acceptance'},null,2)+'\n');
 console.log(JSON.stringify({checkpoints:checkpoints.length,errors:errors.length}));
}finally{await browser?.close();await vite?.close()}