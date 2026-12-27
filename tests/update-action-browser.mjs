import './composer-test-helpers.mjs';
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
import {createServer} from 'vite';
import {openSettingsPage} from './browser-settings.mjs';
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
let browser,vite,page,passed=false,failure=null,phase='initial',loseUpdateReply=false;
const updateCalls=()=>calls.filter(row=>row.action.startsWith('updates.'));
const composer=()=>page.getByRole('textbox',{name:'Message Amplifier',includeHidden:true});
const action=()=>page.locator('[data-part="update-action"]');
const entry=()=>action().getByRole('button',{name:'Update Amplifier',exact:true});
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
    if(loseUpdateReply)return await route.abort('failed');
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
 await expect(page.locator('.a-work-header').getByRole('button',{name:'Settings',exact:true})).toBeVisible();
 await expect(page.locator('[data-part="update-entry"]')).toHaveCount(0);assert.equal(updateCalls().length,0);
 await openSettingsPage(page,'updates');await expect(entry()).toBeVisible();assert.equal(updateCalls().length,0);
 phase='busy chooser and focus';
 await entry().click();const dialog=page.locator('dialog.a-update-choice');await expect(dialog).toBeVisible();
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
 assert.equal(updateCalls()[0].action,'updates.waitForIdle');await expect(action().getByRole('status')).toHaveText('Waiting for current work');
 await expect(action().getByRole('button',{name:'Cancel update',exact:true})).toBeVisible();
 await capture('waiting-update');await action().getByRole('button',{name:'Cancel update',exact:true}).click();
 await expect.poll(()=>updateCalls().length).toBe(2);await expect(dialog).toHaveCount(0);
 assert.deepEqual(updateCalls()[1].args,{...target,requestId:updateCalls()[0].id});await draftKept();
 cases.push('Repeated Return requests one wait; exact cancellation preserves draft');

 phase='idle one-click';await project(ready);await entry().click();
 await expect.poll(()=>updateCalls().length).toBe(3);await expect(dialog).toHaveCount(0);
 await expect(action().getByRole('status')).toHaveText('Finishing update…');await draftKept();cases.push('Idle update is one click without a confirmation');

 phase='qualified suspend choice';await project({...busy,canSuspend:true});await entry().click();
 await dialog.getByRole('button',{name:'Suspend and update',exact:true}).click();
 await expect.poll(()=>updateCalls().length).toBe(4);assert.equal(updateCalls()[3].action,'updates.safeResume');
 await expect(dialog).toHaveCount(0);await draftKept();cases.push('Only the qualified suspension projection offers Suspend and update');
 phase='settled';await project({...ready,target:null,phase:'unavailable',canApply:false});await expect(entry()).toHaveCount(0);
 await draftKept();
 await page.getByRole('button',{name:'Close panel',exact:true}).click();
 await expect(page.locator('.a-settings-experience')).toHaveCount(0);await expect(composer()).toBeVisible();await draftKept();
 await expect(page.locator('.a-work-header').getByRole('button',{name:'Settings',exact:true})).toBeFocused();
 phase='current installation with retained update history';
 const historical={id:'a'.repeat(32),attemptId:'b'.repeat(32),kind:'ecosystem',phase:'ecosystem-runtime-lock',status:'failed',at:1};
 state.updates={...state.updates,phase:'checked',sequence:{stage:'complete'},
  application:{current:'0.142.9',latest:'v0.142.9',status:'current',releaseNotes:[]},
  currentStatus:{status:'current',title:'You’re up to date',detail:'Amplifier is ready.',actionRequired:false},
  diagnostics:{attemptId:'c'.repeat(32),lastFailure:historical,events:[historical],
   activeFailures:{old:{id:'old',latest:historical,occurrences:39}},
   failureDispositions:[{id:'old-review',target:'updates:failure:old',at:2,occurrences:1,status:'acknowledged-uncertainty',recoveryVerified:false}]}};
 await project(state.updates.updateAction);await openSettingsPage(page,'updates');
 const updates=page.locator('[data-part="updates"]'),advanced=updates.locator('[data-part="ecosystem-update-details"]');
 await expect(updates.getByRole('heading',{name:'You’re up to date',exact:true})).toBeVisible();
 await expect(advanced).toHaveJSProperty('open',false);
 await expect(updates.getByRole('button',{name:/Mark as reviewed|Close unresolved notice/})).toHaveCount(0);
 await expect(updates.locator('[data-part="update-attempt-history"]')).toHaveCount(0);
 await expect(updates.getByText(historical.attemptId,{exact:true})).toHaveCount(0);
 await advanced.locator(':scope > summary').focus();await page.keyboard.press('Enter');
 await expect(advanced).toHaveJSProperty('open',true);
 await expect(updates.locator('[data-part="update-attempt-history"]')).toHaveCount(0);
 await updates.getByRole('button',{name:'View update log',exact:true}).focus();await page.keyboard.press('Enter');
 const details=updates.locator('.a-update-diagnostic-details');await expect(details).toBeVisible();
 await expect(details.locator('textarea')).toHaveCount(0);
 await expect(details).toContainText('Last recorded failure: Resolve worker dependencies');
 await expect(details.getByText(historical.attemptId,{exact:true})).toBeVisible();
 await expect(updates.locator('[data-part="update-attempt-history"] summary')).toHaveText('Previous failed attempts (39)');
 await updates.getByRole('button',{name:'Hide update log',exact:true}).click();
 await expect(details).toHaveCount(0);await expect(updates.getByText(historical.attemptId,{exact:true})).toHaveCount(0);assert.equal(updateCalls().length,4);
 cases.push('Current installation keeps 39 old failures and reviews only in a deliberately opened log');

 phase='current issue and confirmed recovery';
 state.updates.currentStatus={status:'action-required',title:'Update could not finish',detail:'Check your connection and try again.',actionRequired:true,action:'check',
  failureKind:'ecosystem',failureAttemptId:historical.attemptId,failurePhase:historical.phase};
 await project(state.updates.updateAction);
 await expect(updates.getByRole('heading',{name:'Update could not finish',exact:true})).toBeVisible();
 await expect(advanced).toHaveJSProperty('open',true);
 await expect(updates.locator('[data-part="application-update"] button[data-action="updates.check"]')).toBeEnabled();
 await expect(updates.getByText(historical.attemptId,{exact:true})).toHaveCount(0);
 await expect(updates.locator('[data-part="update-attempt-history"]')).toHaveCount(0);
 state.updates.currentStatus={status:'current',title:'You’re up to date',detail:'Amplifier is ready.',actionRequired:false};
 await project(state.updates.updateAction);
 await expect(updates.getByRole('heading',{name:'You’re up to date',exact:true})).toBeVisible();
 await expect(updates.getByRole('heading',{name:'Update could not finish',exact:true})).toHaveCount(0);
 await expect(updates.getByRole('button',{name:/Mark as reviewed|Close unresolved notice/})).toHaveCount(0);
 assert.equal(updateCalls().length,4);assert.deepEqual(state.updates.diagnostics.lastFailure,historical);
 cases.push('A current issue keeps its action and clears on confirmed current state without review or replay');
 phase='unknown request across Settings closure';await project(ready);loseUpdateReply=true;
 await entry().click();await expect(action().getByRole('alert')).toContainText('outcome is unknown');
 assert.equal(updateCalls().length,5);
 await page.getByRole('button',{name:'Close panel',exact:true}).click();
 await expect(page.locator('.a-settings-experience')).toHaveCount(0);await draftKept();
 await openSettingsPage(page,'updates');await expect(action().getByRole('status')).toHaveText('Update status needs checking');
 await expect(entry()).toHaveCount(0);assert.equal(updateCalls().length,5);await draftKept();
 cases.push('Closing and reopening Settings retains an unknown current request without resubmission');

 phase='native local maintenance presentation';
 const nativePresentation=async(localMaintenance,version=3)=>page.evaluate(({localMaintenance,version})=>{
  const state={version,revision:(window.amplifierWindow?.getState()?.revision||0)+1,
   origin:location.origin,visible:false,rect:null,scale:1,computerName:'This computer',localMaintenance};
  window.amplifierWindow={version,getState:()=>state,postMessage:()=>{}};
  window.dispatchEvent(new Event('amplifier-window-changed'));
 },{localMaintenance,version});
 const check=()=>updates.locator('[data-part="application-update"]').getByRole('button',{name:'Check for updates',exact:true});
 await nativePresentation(true);
 await expect(check()).toBeVisible();await expect(entry()).toHaveCount(0);
 await expect(action().getByRole('alert')).toContainText('outcome is unknown');
 assert.equal(updateCalls().length,5);await draftKept();
 await expect(updates.locator(':scope > [data-part="application-update"]')).toHaveCount(1);
 await expect(advanced.locator('[data-part="application-update"]')).toHaveCount(0);
 await expect(updates.getByLabel('Update channel',{exact:true})).toBeVisible();
 await expect(updates.getByLabel('Keep Amplifier up to date',{exact:true})).toBeVisible();
 cases.push('Native presentation change keeps the original unknown result, unified hero and shared preferences without replaying');

 // A new host observation ends the earlier unknown request. Presentation does
 // not reconcile it, submit an update or change its target by itself.
 loseUpdateReply=false;await project({...busy,canSuspend:true,requestId:'confirmed-service-result'});
 await expect(entry()).toBeVisible();
 await entry().focus();await page.keyboard.press('Enter');
 await expect(dialog.getByRole('button',{name:'Update when idle',exact:true})).toBeVisible();
 await expect(dialog.getByRole('button',{name:'Suspend and update',exact:true})).toBeVisible();
 await dialog.getByRole('button',{name:'Update when idle',exact:true}).click();
 await expect.poll(()=>updateCalls().length).toBe(6);
 await expect(action().getByRole('status')).toHaveText('Waiting for current work');
 await action().getByRole('button',{name:'Cancel update',exact:true}).click();
 await expect.poll(()=>updateCalls().length).toBe(7);
 assert.deepEqual(updateCalls()[6].args,{...target,requestId:updateCalls()[5].id});
 await project(ready);await expect(entry()).toBeVisible();
 await draftKept();assert.equal(updateCalls().length,7);
 cases.push('A new host observation restores exact wait/suspend/cancel choices and unified ready action without implicit replay');

 await nativePresentation(false);await expect(entry()).toBeVisible();await expect(check()).toBeVisible();
 await nativePresentation(true,2);await expect(entry()).toBeVisible();await expect(check()).toBeVisible();
 await nativePresentation(undefined);await expect(entry()).toBeVisible();await expect(check()).toBeVisible();
 await draftKept();assert.equal(updateCalls().length,7);
 cases.push('Remote, earlier and invalid native adapters retain ordinary service controls without a reload or implicit action');
 assert.deepEqual(errors,[]);passed=true;
}catch(error){failure=String(error.stack||error);process.exitCode=1;console.error(failure);await capture('failure').catch(()=>{})}
finally{
 await browser?.close();await vite?.close();
 if(evidence){await mkdir(evidence,{recursive:true});await writeFile(evidence+'/receipt.json',JSON.stringify({passed,phase,failure,cases,errors,actions:updateCalls(),
  scope:'Real Chromium mounted controls with synthetic HTTP state; no installation, model or host continuation. Text200 uses root font scaling, not operating-system/browser zoom.',
  cleanup:{browserClosed:true,fixtureServerClosed:true}},null,2)+'\n')}
}
