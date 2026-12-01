// Actual bundled controls with a synthetic HTTP/SSE peer. No model or kept host.
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
import './composer-test-helpers.mjs';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const artifact=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/conversation-execution-browser';
await mkdir(artifact,{recursive:true});
const session={id:'chat',title:'Pause and continue',sessionKind:'root',workspace:'/fixture',workspaceId:'project',
 status:'working',interruptionRevision:0,executionSuspensionSupported:false,historyManaged:true,historyLoaded:true,
 messages:[{id:'input',inputId:'input',role:'user',via:'text',text:'Continue this exact request.',delivery:{status:'accepted'},createdAt:1}],workers:[],
 execution:{currentTurnId:'input',turns:[{id:'input',inputId:'input',phase:'running',generationId:'generation',runtimeOwnerId:'original-owner'}],nodes:[]}};
const state={revision:1,settings:{workspace:'/fixture'},runtime:{available:true},view:{navPinned:true},sessions:[session],
 workspaces:[{id:'project',name:'Fixture',path:'/fixture',available:true}],selectedSessionId:'chat',selectedWorkspaceId:'project',
 setup:{providers:[{id:'fixture',module:'provider-fixture',config:{default_model:'fixture-model'}}],providersLoadedAt:1,providersWorkspace:'/fixture'},canvas:{open:false},notificationMessages:[]};
const shell=createShellHttpFixture(()=>state),calls=[],errors=[],checks=[];
let vite,browser,page,pending,mode='hold';
const emit=async()=>{state.revision++;await page.evaluate(value=>window.emitState(value),shell.state());await expect.poll(()=>page.evaluate(()=>window.amplifier.getState().revision)).toBeGreaterThanOrEqual(state.revision)};
function suspension(status){session.status=status;session.execution.turns[0].phase='paused';session.executionSuspension={state:status,epoch:'epoch',generationId:session.execution.turns[0].generationId,interruptionRevision:session.interruptionRevision}}
function running(){session.status='working';session.executionSuspensionSupported=true;delete session.executionSuspension;session.execution.turns[0]={id:'input',inputId:'input',phase:'running',generationId:'next-generation',runtimeOwnerId:'next-owner'}}
const originalActions=()=>calls.filter(row=>['conversation.pause','conversation.resume'].includes(row.action));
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
  if(['conversation.pause','conversation.resume'].includes(body.action)){
   const result={accepted:true,commandId:body.id,commandAction:body.action,result:{sessionId:'chat',generationId:session.execution.turns[0].generationId,
    interruptionRevision:body.args.interruptionRevision,epoch:body.args.epoch||'epoch',state:'unknown',completed:false}};
   if(mode==='lost')return route.abort('failed');
   if(mode==='hold'||mode==='hold-lost'){
    const lose=mode==='hold-lost';await new Promise(resolve=>pending=()=>{result.result.state='requested';resolve()});
    if(lose)return route.abort('failed');
   }
   return route.fulfill({json:result});
  }
  if(body.action==='conversation.stop'){
   session.status='stopped';session.interruptionRevision++;delete session.executionSuspension;
   session.execution.turns[0].phase='cancelled';session.execution.turns[0].endedAt=2;
  }
  if(body.action==='view.update')state.view={...state.view,...body.args.patch};
  state.revision++;return route.fulfill({json:{accepted:true,state:shell.state()}});
 });
 await page.goto(vite.resolvedUrls.local[0]);
 const controls=page.locator('[data-part="execution-control"]'),composer=page.getByRole('textbox',{name:'Message Amplifier'});
 await expect(composer).toBeVisible();await expect(controls).toHaveCount(0);
 session.executionSuspensionSupported=true;await emit();
 const pause=controls.getByRole('button',{name:'Pause',exact:true});await expect(pause).toBeVisible();
 await composer.fill('A draft stays here.');await pause.focus();await pause.press('Enter');
 await expect.poll(()=>originalActions().length).toBe(1);await expect(controls.locator('button:not([data-action="conversation.stop"])')).toHaveAccessibleName('Requesting pause…');
 assert.deepEqual(originalActions()[0].args,{sessionId:'chat',interruptionRevision:0,generationId:'generation'});
 await expect(composer).toHaveDraft('A draft stays here.');
 suspension('pausing');await emit();await expect(controls.locator('button:not([data-action="conversation.stop"])')).toHaveAccessibleName('Pausing…');
 await expect(controls.locator('button:not([data-action="conversation.stop"])')).toBeDisabled();await expect(composer).toBeEditable();
 await expect(page.getByRole('button',{name:'Send now',exact:true})).toBeEnabled();
 await expect(page.getByRole('button',{name:'Cancel response',exact:true})).toBeEnabled();
 checks.push('Pause uses exact current generation/Stop; pending control leaves steering and Cancel available.');
 suspension('paused');session.executionSuspensionSupported=false;await emit();
 const resume=controls.getByRole('button',{name:'Resume',exact:true});await expect(resume).toBeEnabled();await expect(resume).toBeFocused();
 pending();pending=null;await expect(composer).toHaveDraft('A draft stays here.');
 await resume.press('Enter');await expect.poll(()=>originalActions().length).toBe(2);
 assert.deepEqual(originalActions()[1].args,{sessionId:'chat',interruptionRevision:0,epoch:'epoch'});
 suspension('resuming');await emit();await expect(controls.locator('button:not([data-action="conversation.stop"])')).toHaveAccessibleName('Resuming…');
 await page.getByRole('button',{name:'Cancel response',exact:true}).click();
 await expect.poll(()=>calls.filter(row=>row.action==='conversation.stop').length).toBe(1);
 await expect(controls).toHaveCount(0);pending();pending=null;await emit();
 await expect(controls).toHaveCount(0);await expect(composer).toHaveDraft('A draft stays here.');
 checks.push('Cancel overtakes pending Resume; late reply cannot restore the stopped response or erase the draft.');
 running();await emit();mode='hold-lost';await pause.click();await expect.poll(()=>typeof pending).toBe('function');
 suspension('pausing');await emit();pending();pending=null;
 await expect(controls.locator('button:not([data-action="conversation.stop"])')).toHaveAccessibleName('Check pause status');
 await expect(controls.getByRole('button',{name:'Check pause status'})).toBeEnabled();
 const lost=originalActions().at(-1);await emit();assert.equal(originalActions().length,3);
 mode='observe';await controls.getByRole('button',{name:'Check pause status'}).click();
 await expect.poll(()=>originalActions().length).toBe(4);assert.deepEqual(originalActions().at(-1),lost);
 suspension('paused');session.executionSuspensionSupported=false;await emit();await expect(resume).toBeVisible();
 const beforeReload=originalActions().length;await page.reload();await expect(resume).toBeVisible();assert.equal(originalActions().length,beforeReload);
 checks.push('A lost reply after the pausing projection keeps explicit same-ID status observation; cold paused reload never sends Resume.');
 for(const width of [1280,390,320]){
  await page.setViewportSize({width,height:900});await expect(resume).toBeVisible();
  const bounds=await resume.boundingBox(),cancel=page.getByRole('button',{name:'Cancel response',exact:true}),cancelBounds=await cancel.boundingBox();
  assert.ok(bounds.height>=44&&bounds.width>=44&&cancelBounds.height>=44);
  assert.ok(cancelBounds.x>=bounds.x+bounds.width||cancelBounds.y>=bounds.y+bounds.height);
  for(const target of [resume,cancel])assert.equal(await target.evaluate(element=>{
   const box=element.getBoundingClientRect(),hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
   return element===hit||element.contains(hit);
  }),true);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await resume.focus();await expect(resume).toBeFocused();await resume.press('Tab');
  assert.equal(await page.evaluate(()=>document.activeElement===document.body),false);
  await page.screenshot({path:artifact+`/paused-${width}.png`});
 }
 running();await emit();await pause.focus();session.status='idle';session.execution.turns[0].phase='completed';session.execution.turns[0].endedAt=3;await emit();
 await expect(controls).toHaveCount(0);await expect(composer).toBeFocused();await composer.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement===document.body),false);
 running();await emit();mode='hold';await pause.focus();await pause.press('Enter');await expect.poll(()=>typeof pending).toBe('function');
 await composer.focus();session.status='idle';session.execution.turns[0].phase='completed';session.execution.turns[0].endedAt=4;await emit();pending();pending=null;
 await expect(composer).toBeFocused();await expect(composer).toHaveDraft('A draft stays here.');
 checks.push('Responsive 44px controls and keyboard focus/next Tab pass; newer focus wins over delayed replies.');
 assert.deepEqual(errors,[]);assert.equal(calls.some(row=>['conversation.send','message.edit','task.resume','task.pause'].includes(row.action)),false);
 console.log(JSON.stringify({passed:true,checks,actions:originalActions().length,artifact}));
}finally{
 pending?.();if(browser)await browser.close();if(vite)await vite.close();
 await writeFile(artifact+'/result.json',JSON.stringify({checks,errors,controls:originalActions(),scope:'Synthetic HTTP/SSE, actual client DOM/browser; no model, live host, or release acceptance.',closed:true},null,2)+'\n');
}
