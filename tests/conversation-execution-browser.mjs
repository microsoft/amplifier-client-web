// Actual client controls with a synthetic HTTP/SSE peer. No model or kept host.
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
import './composer-test-helpers.mjs';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const artifact=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/conversation-execution-browser';
await mkdir(artifact,{recursive:true});
const session={id:'chat',title:'Cancel retained work',sessionKind:'root',workspace:'/fixture',workspaceId:'project',
 status:'working',interruptionRevision:0,executionSuspensionSupported:true,historyManaged:true,historyLoaded:true,
 messages:[{id:'input',inputId:'input',role:'user',via:'text',text:'Continue this exact request.',delivery:{status:'accepted'},createdAt:1}],workers:[],
 execution:{currentTurnId:'input',turns:[{id:'input',inputId:'input',phase:'running',generationId:'generation',runtimeOwnerId:'original-owner'}],nodes:[]}};
const state={revision:1,settings:{workspace:'/fixture'},runtime:{available:true},view:{navPinned:true},sessions:[session],
 workspaces:[{id:'project',name:'Fixture',path:'/fixture',available:true}],selectedSessionId:'chat',selectedWorkspaceId:'project',
 setup:{providers:[{id:'fixture',module:'provider-fixture',config:{default_model:'fixture-model'}}],providersLoadedAt:1,providersWorkspace:'/fixture'},canvas:{open:false},notificationMessages:[]};
const shell=createShellHttpFixture(()=>state),calls=[],errors=[],checks=[];
let vite,browser,page;
const emit=async()=>{state.revision++;await page.evaluate(value=>window.emitState(value),shell.state());await expect.poll(()=>page.evaluate(()=>window.amplifier.getState().revision)).toBeGreaterThanOrEqual(state.revision)};
function suspension(status){session.status=status;session.execution.turns[0].phase='paused';session.executionSuspension={state:status,epoch:'epoch',generationId:'generation',interruptionRevision:session.interruptionRevision}}
const lifecycleCalls=()=>calls.filter(row=>['conversation.pause','conversation.resume'].includes(row.action));
try{
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),cacheDir:artifact+'/vite-cache',server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime']}});await vite.listen();
 browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})});
 page=await browser.newPage({viewport:{width:1280,height:900}});page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(installFixtureEvents);
 await page.route('**/api/**',async route=>{
  const path=new URL(route.request().url()).pathname,fixture=shell.response(route.request());
  if(fixture!==undefined)return route.fulfill({json:fixture});
  if(path==='/api/state')return route.fulfill({json:shell.state()});
  if(path==='/api/actions'&&route.request().method()==='GET')return route.fulfill({json:[]});
  if(path!=='/api/actions')return route.fulfill({json:{ok:true}});
  const body=route.request().postDataJSON();calls.push(body);
  if(body.action==='conversation.stop'){
   session.status='stopped';session.interruptionRevision++;delete session.executionSuspension;
   session.execution.turns[0].phase='cancelled';session.execution.turns[0].endedAt=2;
  }
  if(body.action==='view.update')state.view={...state.view,...body.args.patch};
  state.revision++;return route.fulfill({json:{accepted:true,state:shell.state()}});
 });
 await page.goto(vite.resolvedUrls.local[0]);
 const composer=page.getByRole('textbox',{name:'Message Amplifier'}),cancel=page.getByRole('button',{name:'Cancel response',exact:true});
 const noLifecycleControls=async()=>{
  await expect(page.locator('[data-action="conversation.pause"],[data-action="conversation.resume"],[data-part="execution-control"]')).toHaveCount(0);
  await expect(page.getByRole('button',{name:/^(Pause|Resume|Check pause status|Check resume status)$/})).toHaveCount(0);
  assert.deepEqual(lifecycleCalls(),[]);
 };
 await expect(composer).toBeVisible();await expect(cancel).toHaveCount(1);await expect(cancel).toBeEnabled();await noLifecycleControls();
 await composer.fill('A draft stays here.');await expect(cancel).toHaveCount(1);await expect(cancel).toBeEnabled();
 checks.push('Active work exposes one ordinary Cancel with or without a draft, even when the host supports suspension.');
 for(const status of ['pausing','paused','resuming']){
  suspension(status);session.executionSuspensionSupported=false;await emit();
  await noLifecycleControls();await expect(cancel).toBeEnabled();await expect(composer).toHaveDraft('A draft stays here.');
 }
 suspension('paused');await emit();await page.reload();await expect(cancel).toBeEnabled();await noLifecycleControls();
 await expect(composer).toHaveDraft('A draft stays here.');assert.equal(session.status,'paused');
 checks.push('Retained native work remains cancellable through lifecycle transitions and cold reload without a resume request or draft loss.');
 for(const width of [1280,390,320]){
  await page.setViewportSize({width,height:900});await expect(cancel).toHaveCount(1);await expect(cancel).toBeEnabled();
  const target=await cancel.evaluate(element=>{
   const box=element.getBoundingClientRect(),hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
   return {reachable:element===hit||element.contains(hit),box:{x:box.x,y:box.y,width:box.width,height:box.height},hit:hit?.outerHTML.slice(0,400)};
  });
  assert.equal(target.reachable,true,JSON.stringify({width,...target}));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await cancel.focus();await expect(cancel).toBeFocused();
  await page.screenshot({path:artifact+`/retained-${width}.png`});
  await cancel.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement===document.body),false);
 }
 await cancel.focus();await cancel.press('Enter');
 await expect.poll(()=>calls.filter(row=>row.action==='conversation.stop').length).toBe(1);
 await expect(cancel).toHaveCount(0);await noLifecycleControls();await expect(composer).toHaveDraft('A draft stays here.');
 assert.equal(session.status,'stopped');assert.equal(session.interruptionRevision,1);
 checks.push('Keyboard Cancel ends the exact retained response once and leaves the draft unchanged.');
 // A system-owned continuation arrives only as a host publication.
 session.execution.turns[0]={id:'input',inputId:'input',phase:'running',generationId:'generation'};
 suspension('resuming');await emit();await expect(cancel).toBeEnabled();
 session.status='working';session.execution.turns[0].phase='running';delete session.executionSuspension;await emit();
 await expect(cancel).toBeEnabled();await noLifecycleControls();
 session.status='idle';session.execution.turns[0].phase='completed';session.execution.turns[0].endedAt=3;await emit();
 await expect(cancel).toHaveCount(0);await noLifecycleControls();await expect(composer).toHaveDraft('A draft stays here.');
 checks.push('System continuation and completion follow host state; the client sends no pause, resume, new message or replay.');
 assert.deepEqual(errors,[]);assert.equal(calls.some(row=>['conversation.send','message.edit','task.resume','task.pause'].includes(row.action)),false);
 console.log(JSON.stringify({passed:true,checks,artifact}));
}finally{
 await browser?.close();await vite?.close();
 await writeFile(artifact+'/result.json',JSON.stringify({checks,errors,controls:lifecycleCalls(),scope:'Synthetic HTTP/SSE, actual client DOM/browser; no model, live host, or release acceptance.',closed:true},null,2)+'\n');
}
