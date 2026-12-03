import './composer-test-helpers.mjs';
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
import {openSettingsPage} from './browser-settings.mjs';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';

// Real browser over a synthetic authenticated peer. No installed reset/model.
const state={revision:1,settings:{workspace:'/fixture'},runtime:{available:true},view:{navPinned:true,draft:'KEEP THIS DRAFT'},
 sessions:[{id:'chat',title:'Reset fixture',sessionKind:'root',workspace:'/fixture',workspaceId:'project',status:'idle',historyManaged:true,historyLoaded:true,messages:[],workers:[],inputQueue:[{text:'KEEP HELD INPUT'}],stopRequested:true}],
 workspaces:[{id:'project',name:'Fixture',path:'/fixture',available:true}],selectedSessionId:'chat',selectedWorkspaceId:'project',
 setup:{providers:[{id:'fixture',module:'provider-fixture',config:{default_model:'fixture-model'}}],providersLoadedAt:1,providersWorkspace:'/fixture'},
 canvas:{open:false},maintenance:{},actionStatus:{}};
const original=structuredClone({sessions:state.sessions,providers:state.setup.providers});
const shell=createShellHttpFixture(()=>state),calls=[],errors=[],checks=[],reads=[];
const snapshot=()=>{const value=shell.state();return {...value,client:{...value.client,historyScope:'fixture-reset-account'}}};
const evidence=process.env.AMPLIFIER_TEST_ARTIFACTS,cache=fileURLToPath(new URL('../output/.vite-preference-reset-fixture',import.meta.url)),confirmationOnly=process.argv.includes('--confirmation-only');
let vite,browser,page,mode='success',passed=false,failure=null,heldPreview,resolveHeld,completion;
async function capture(name){if(evidence){await mkdir(evidence,{recursive:true});await page.screenshot({path:evidence+'/'+name+'.png',animations:'disabled'})}}
try{
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),cacheDir:cache,server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime']}});
 await vite.listen();browser=await chromium.launch({headless:true,args:process.env.CHROMIUM_SINGLE_PROCESS==='1'?['--single-process','--no-zygote']:[]});
 page=await browser.newPage({viewport:{width:1280,height:1000}});page.on('pageerror',error=>errors.push(error.message));await page.addInitScript(installFixtureEvents);
 await page.route('**/api/**',async route=>{
  try{
   const request=route.request(),url=new URL(request.url()),path=url.pathname,response=shell.response(request);
   if(response!==undefined)return await route.fulfill({json:path==='/api/clients/attach'?{...response,historyScope:'fixture-reset-account'}:response});
   if(path==='/api/state')return await route.fulfill({json:snapshot()});
   if(path==='/api/state/detail'){
    assert.equal(url.searchParams.get('limit'),'3');
    reads.push(url.searchParams.get('path'));
    return await route.fulfill({json:{path:url.searchParams.get('path'),type:'object',nextOffset:null,items:completion?Object.entries(completion).map(([key,value])=>({key,value})):[]}});
   }
   if(path==='/api/actions'&&request.method()==='GET')return await route.fulfill({json:[]});
   if(path!=='/api/actions')return await route.fulfill({json:{ok:true}});
   const body=request.postDataJSON();calls.push(body);
   assert.ok(['view.update','maintenance.reset','theme.list','computers.list','shell.report','modules.diagnostics','providers.decisionModels','providers.list','routing.list'].includes(body.action),'No unrelated mutation');
   if(body.action==='view.update')state.view={...state.view,...body.args.patch};
   if(body.action==='maintenance.reset'){
    assert.deepEqual(body.args.parts,['preferences']);
    if(body.args.apply){
     assert.equal(body.args.confirmation,'RESET');assert.equal(body.args.confirmationToken,'a'.repeat(32));
     assert.deepEqual(Object.keys(body.args).sort(),['apply','confirmation','confirmationToken','parts']);
     state.actionStatus['maintenance.reset']={commandId:body.id,phase:'working'};
     if(mode==='lost-apply')return await route.abort('failed');
     if(mode==='stale-apply'){
      state.actionStatus['maintenance.reset']={commandId:body.id,phase:'error',preferenceEffect:'none',error:'Preferences changed. Preview Reset again.'};
      state.revision++;return await route.fulfill({json:{accepted:true,operationId:body.id,state:snapshot()}});
     }
     state.maintenance={scope:'preferences',phase:'ready',operationId:'synthetic-reset'};
    }else{
     if(mode==='late-preview'){heldPreview=body.id;await new Promise(resolve=>{resolveHeld=resolve})}
     state.maintenance={resetPreview:{parts:mode==='wrong-scope'?['settings']:['preferences'],confirmationToken:'a'.repeat(32)}};
    }
    state.actionStatus['maintenance.reset']={commandId:body.id,phase:mode==='unsupported'?'error':'ready',...(mode==='unsupported'?{error:'Preference Reset is not available on Windows yet.'}:{})};
   }
   state.revision++;await route.fulfill({json:{accepted:true,operationId:body.id,state:snapshot()}});
  }catch(error){errors.push(String(error.stack||error));await route.abort('failed')}
 });
 await page.goto(vite.resolvedUrls.local[0]);await page.getByRole('textbox',{name:'Message Amplifier'}).waitFor();await openSettingsPage(page,'reset');
 // Compact Settings moves its actions to the existing dialog footer portal.
 const dialog=page.getByRole('dialog',{name:'Settings',exact:true}),reset=dialog.locator('[data-part="preference-reset"]'),review=()=>dialog.getByRole('button',{name:'Review reset',exact:true}),apply=()=>dialog.getByRole('button',{name:'Reset preferences',exact:true});
 await expect(review()).toBeEnabled();assert.equal(calls.filter(row=>row.action==='maintenance.reset').length,0);
 await expect(reset).toContainText('Your chats, drafts, queued messages, saved connections');await expect(reset.getByRole('checkbox')).toHaveCount(0);await expect(reset.getByRole('textbox')).toHaveCount(0);
 await review().click();await expect(apply()).toBeVisible();await expect(reset.locator('#preference-reset-confirmation')).toBeFocused();
 await expect(reset).toHaveAttribute('aria-labelledby','preference-reset-confirmation');await expect(reset.locator('#preference-reset-heading')).toHaveCount(0);
 await expect(reset).not.toContainText('Restore Global appearance, suggested messages');await expect(reset).not.toContainText('The app stays running');
 await page.keyboard.press('Tab');await expect(apply()).toBeFocused();
 const focus=await apply().evaluate(node=>({outline:getComputedStyle(node).outlineStyle,width:getComputedStyle(node).outlineWidth}));assert.notEqual(focus.outline,'none');assert.notEqual(focus.width,'0px');
 await capture('reset-review-desktop');await dialog.getByRole('button',{name:'Cancel',exact:true}).click();await expect(review()).toBeFocused();
 assert.equal(calls.filter(row=>row.action==='maintenance.reset'&&row.args.apply).length,0);checks.push('Desktop review focus/next Tab/outline and Cancel without applying');
 await page.setViewportSize({width:390,height:844});await reset.scrollIntoViewIfNeeded();await review().click();await expect(apply()).toBeVisible();
 await expect(review()).toHaveCount(0);await expect(reset.locator('#preference-reset-confirmation')).toBeFocused();await page.keyboard.press('Tab');await expect(apply()).toBeFocused();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await capture('reset-review-mobile');
 if(confirmationOnly){
  assert.equal(calls.filter(row=>row.action==='maintenance.reset'&&row.args.apply).length,0);assert.deepEqual(errors,[]);passed=true;
  checks.push('Simplified desktop/mobile confirmation, valid ARIA label, preserved focus/next Tab and no Apply');
  console.log('PASS simplified preference Reset confirmation; no Apply.');
 }else{
 mode='lost-apply';await apply().click();await expect(reset.getByRole('alert')).toContainText('result is unknown');await expect(review()).toBeDisabled();
 const submitted=calls.findLast(row=>row.action==='maintenance.reset'&&row.args.apply),count=calls.filter(row=>row.action==='maintenance.reset').length;
 const pending=await page.evaluate(()=>Object.keys(sessionStorage).filter(key=>key.startsWith('amplifier.preference-reset.pending.v1:')).map(key=>sessionStorage[key]));
 assert.equal(pending.length,1);assert.equal(JSON.parse(pending[0]).commandId,submitted.id);assert.doesNotMatch(pending[0],/confirmationToken|RESET|KEEP THIS DRAFT/);await capture('reset-unknown-mobile');
 await page.reload();await expect(reset.getByRole('button',{name:'Check result',exact:true})).toBeVisible();await expect(reset).toContainText('earlier Reset result is still unknown');
 assert.equal(calls.filter(row=>row.action==='maintenance.reset').length,count);
 await reset.getByRole('button',{name:'Check result',exact:true}).click();await expect(reset.getByRole('alert')).toContainText('still unknown');
 completion={phase:'ready',error:null};await reset.getByRole('button',{name:'Check result',exact:true}).click();await expect(reset).toContainText('Preferences reset.');await expect(review()).toBeEnabled();
 assert.deepEqual(reads,['/managementResults/'+submitted.id,'/managementResults/'+submitted.id]);assert.equal(calls.filter(row=>row.action==='maintenance.reset').length,count);
 checks.push('Narrow layout; unknown apply survives reload; read-only result checks never resend');
 mode='stale-apply';await review().click();await apply().click();await expect(reset.getByRole('alert')).toContainText('Nothing was reset');
 await expect(review()).toBeEnabled();await expect(apply()).toHaveCount(0);
 const stale=calls.findLast(row=>row.action==='maintenance.reset'&&row.args.apply),afterStale=calls.filter(row=>row.action==='maintenance.reset').length;
 assert.equal(await page.evaluate(()=>Object.keys(sessionStorage).filter(key=>key.startsWith('amplifier.preference-reset.pending.v1:')).length),0);
 await review().click();await expect(apply()).toBeVisible();assert.notEqual(calls.at(-1).id,stale.id);
 await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
 assert.equal(calls.filter(row=>row.action==='maintenance.reset').length,afterStale+1);
 checks.push('Async exact no-effect refusal releases the request and a fresh Review never replays Apply');
 mode='unsupported';await review().click();await expect(reset.getByRole('alert')).toContainText('not available on Windows yet');await expect(apply()).toHaveCount(0);
 mode='wrong-scope';await review().click();await expect(reset.getByRole('alert')).toContainText('could not be confirmed');await expect(apply()).toHaveCount(0);
 mode='late-preview';await review().click();await expect(dialog.getByRole('button',{name:'Cancel',exact:true})).toBeVisible();await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
 assert.ok(heldPreview&&resolveHeld);resolveHeld();await page.waitForFunction(id=>window.amplifier.getState().actionStatus?.['maintenance.reset']?.commandId===id,heldPreview);await expect(apply()).toHaveCount(0);
 checks.push('Actual host refusal, wrong-scope token and cancelled late preview never expose Apply');
 await page.setViewportSize({width:1280,height:1000});mode='success';await review().click();await apply().click();await expect(reset).toContainText('Preferences reset.');await capture('reset-success-desktop');
 assert.deepEqual(state.sessions,original.sessions);assert.deepEqual(state.setup.providers,original.providers);assert.equal(state.view.draft,'KEEP THIS DRAFT');assert.deepEqual(errors,[]);passed=true;
 console.log('PASS preference Reset rendered desktop/mobile authority/cancel/unknown/reload/focus; synthetic host only.');
 }
}catch(error){failure=String(error.stack||error);console.error(failure);process.exitCode=1;try{await capture('reset-browser-failure')}catch{}}
finally{
 if(evidence){await mkdir(evidence,{recursive:true});await writeFile(evidence+'/receipt.json',JSON.stringify({passed,failure,scope:'Real browser with synthetic authenticated peer; no installed reset/model/device effect',checks,calls,reads,errors},null,2)+'\n')}
 await browser?.close();await vite?.close();await rm(cache,{recursive:true,force:true});
}
