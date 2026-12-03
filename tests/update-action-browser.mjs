import './composer-test-helpers.mjs';
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

// Real mounted browser controls with controlled host projections. Admission,
// execution continuation and installation are qualified by their backend owners.
const target={hostInstanceId:'fixture-shell-host',revision:'a'.repeat(40),generation:'b'.repeat(32),attemptId:'fixture-update'};
const ready={target,phase:'ready',impact:'host-restart',canApply:true,canWait:false,canSuspend:false,canCancelWait:false,blockingWorkCount:0,cancelTarget:null};
const busy={...ready,canApply:false,canWait:true,blockingWorkCount:1};
const state={revision:1,settings:{workspace:'/fixture'},runtime:{available:true},view:{navPinned:true},
 sessions:[{id:'chat',title:'Preserved work',sessionKind:'root',workspace:'/fixture',workspaceId:'project',status:'idle',historyManaged:true,historyLoaded:true,messages:[],workers:[]}],
 workspaces:[{id:'project',name:'Fixture',path:'/fixture',available:true}],selectedSessionId:'chat',selectedWorkspaceId:'project',
 setup:{providers:[{id:'fixture',module:'provider-fixture',config:{default_model:'fixture-model'}}],providersLoadedAt:1,providersWorkspace:'/fixture'},canvas:{open:false},
 updates:{phase:'checked',updateAction:busy}};
const shell=createShellHttpFixture(()=>state),calls=[],cases=[],errors=[];
const evidence=process.env.AMPLIFIER_TEST_ARTIFACTS;
let browser,vite,page,passed=false,failure=null,phase='initial';
const updateCalls=()=>calls.filter(row=>row.action.startsWith('updates.'));
const composer=()=>page.getByRole('textbox',{name:'Message Amplifier'});
const entry=()=>page.locator('[data-part="update-entry"] button').first();
async function project(action){
 state.updates.updateAction=structuredClone(action);state.revision++;
 await page.evaluate(value=>window.emitState(value),shell.state());
 await page.waitForFunction(revision=>window.amplifier.getState().revision>=revision,state.revision);
}
async function capture(name){if(evidence){await mkdir(evidence,{recursive:true});await page.screenshot({path:evidence+'/'+name+'.png',animations:'disabled'})}}
async function draftKept(){await expect(composer()).toHaveText('Keep this unfinished draft.');assert.ok(!calls.some(row=>row.action==='conversation.send'))}
try{
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),
  cacheDir:fileURLToPath(new URL('../output/vite-update-action-fixture',import.meta.url)),
  server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime']}});
 await vite.listen();browser=await chromium.launch({headless:true,args:process.env.CHROMIUM_SINGLE_PROCESS==='1'?['--single-process','--no-zygote']:[]});
 page=await browser.newPage({viewport:{width:1280,height:900}});page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(installFixtureEvents);
 await page.route('**/api/**',async route=>{
  const request=route.request();
  try{
   const path=new URL(request.url()).pathname,response=shell.response(request);
   if(response!==undefined)return await route.fulfill({json:response});
   if(path==='/api/state')return await route.fulfill({json:shell.state()});
   if(path==='/api/actions'&&request.method()==='GET')return await route.fulfill({json:[]});
   if(path!=='/api/actions')return await route.fulfill({json:{ok:true}});
   const body=request.postDataJSON();calls.push(body);
   assert.notEqual(body.action,'conversation.send','Update controls must preserve the draft');
   if(body.action==='view.update')state.view={...state.view,...body.args.patch};
   if(body.action.startsWith('updates.')){
    assert.ok(['updates.waitForIdle','updates.cancelWait','updates.safeResume'].includes(body.action));
    if(body.action==='updates.cancelWait'){
     assert.deepEqual(body.args,state.updates.updateAction.cancelTarget);state.updates.updateAction={...busy};
    }else{
     assert.deepEqual(body.args,target);
     state.updates.updateAction=state.updates.updateAction.canApply||body.action==='updates.safeResume'
      ?{...ready,phase:'applying',canApply:false}
      :{...busy,phase:'waiting',canWait:false,canCancelWait:true,requestId:body.id,cancelTarget:{...target,requestId:body.id}};
    }
   }
   state.revision++;await route.fulfill({json:{accepted:true,requestId:body.id,state:shell.state()}});
  }catch(error){errors.push(String(error.stack||error));await route.abort('failed')}
 });
 await page.goto(vite.resolvedUrls.local[0]);await composer().fill('Keep this unfinished draft.');
 await expect(entry()).toHaveAccessibleName('Update ready');assert.equal(updateCalls().length,0);
 phase='busy chooser and focus';
 await entry().click();const dialog=page.getByRole('dialog');await expect(dialog).toBeVisible();
 await expect(dialog.getByRole('button',{name:'Update when idle',exact:true})).toBeFocused();
 await expect(dialog.getByRole('button',{name:'Suspend and update',exact:true})).toHaveCount(0);
 await capture('busy-update-desktop');await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);
 await expect(entry()).toBeFocused();await draftKept();assert.equal(updateCalls().length,0);
 await entry().click();await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
 await expect(dialog).toHaveCount(0);assert.equal(updateCalls().length,0);cases.push('Cancel and Escape dismiss only the chooser and restore focus');

 phase='responsive choice';
 for(const [name,width,scale] of [['narrow',320,1],['text-200',1280,2]]){
  await page.setViewportSize({width,height:900});
  await page.evaluate(scale=>{document.documentElement.style.fontSize=(scale*100)+'%'},scale);
  await entry().click();await expect(dialog).toBeVisible();
  for(const label of ['Update when idle','Cancel'])await expect(dialog.getByRole('button',{name:label,exact:true})).toBeInViewport();
  const bounds=await dialog.evaluate(node=>({left:node.getBoundingClientRect().left,right:node.getBoundingClientRect().right,width:innerWidth,overflow:node.scrollWidth>node.clientWidth+1}));
  assert.ok(bounds.left>=0&&bounds.right<=bounds.width&&!bounds.overflow,JSON.stringify(bounds));
  await capture('busy-update-'+name);await page.keyboard.press('Escape');cases.push(name+' dialog fits with visible actions');
 }
 await page.evaluate(()=>{document.documentElement.style.fontSize=''});await page.setViewportSize({width:1280,height:900});

 phase='wait and exact cancel';
 await entry().click();await page.keyboard.down('Enter');await page.keyboard.down('Enter');await page.keyboard.up('Enter');
 await expect.poll(()=>updateCalls().length).toBe(1);await expect(dialog).toHaveCount(0);
 assert.equal(updateCalls()[0].action,'updates.waitForIdle');await expect(entry()).toHaveAccessibleName('Waiting for current work');
 await entry().click();await expect(dialog.getByRole('button',{name:'Cancel update',exact:true})).toBeVisible();
 await capture('waiting-update');await dialog.getByRole('button',{name:'Cancel update',exact:true}).click();
 await expect.poll(()=>updateCalls().length).toBe(2);await expect(dialog).toHaveCount(0);
 assert.deepEqual(updateCalls()[1].args,{...target,requestId:updateCalls()[0].id});await draftKept();
 cases.push('Repeated Return requests one wait; exact cancellation preserves draft');

 phase='idle one-click';await project(ready);await entry().click();
 await expect.poll(()=>updateCalls().length).toBe(3);await expect(dialog).toHaveCount(0);
 await expect(entry()).toHaveAccessibleName('Finishing update…');await draftKept();cases.push('Idle update is one click without a confirmation');

 phase='qualified suspend choice';await project({...busy,canSuspend:true});await entry().click();
 await dialog.getByRole('button',{name:'Suspend and update',exact:true}).click();
 await expect.poll(()=>updateCalls().length).toBe(4);assert.equal(updateCalls()[3].action,'updates.safeResume');
 await expect(dialog).toHaveCount(0);await draftKept();cases.push('Only the qualified suspension projection offers Suspend and update');
 phase='settled';await project({...ready,target:null,phase:'unavailable',canApply:false});await expect(entry()).toHaveCount(0);
 await draftKept();assert.deepEqual(errors,[]);passed=true;
}catch(error){failure=String(error.stack||error);process.exitCode=1;console.error(failure);await capture('failure').catch(()=>{})}
finally{
 await browser?.close();await vite?.close();
 if(evidence){await mkdir(evidence,{recursive:true});await writeFile(evidence+'/receipt.json',JSON.stringify({passed,phase,failure,cases,errors,actions:updateCalls(),
  scope:'Real Chromium mounted controls with synthetic HTTP state; no installation, model or host continuation. Text200 uses root font scaling, not operating-system/browser zoom.',
  cleanup:{browserClosed:true,fixtureServerClosed:true}},null,2)+'\n')}
}
