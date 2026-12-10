import './composer-test-helpers.mjs';
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const initialView={navPinned:true,draft:'KEEP DRAFT',setupJourney:'welcome'};
const state={revision:1,settings:{workspace:'/fixture'},runtime:{available:true},view:{...initialView},
 sessions:[{id:'chat',title:'Kept chat',sessionKind:'root',workspace:'/fixture',workspaceId:'project',status:'idle',historyManaged:true,historyLoaded:true,messages:[],workers:[],inputQueue:[{text:'KEEP HELD INPUT'}],stopRequested:true}],
 workspaces:[{id:'project',name:'Fixture',path:'/fixture',available:true}],selectedSessionId:'chat',selectedWorkspaceId:'project',
 setup:{providers:[],providersLoadedAt:1,providersWorkspace:'/fixture'},canvas:{open:false},maintenance:{},actionStatus:{}};
const token='a'.repeat(32),operationId='b'.repeat(32),shell=createShellHttpFixture(()=>state),calls=[],errors=[],reads=[],checks=[];
const original=structuredClone({sessions:state.sessions,draft:state.view.draft});
const snapshot=()=>{const value=shell.state();return {...value,client:{...value.client,historyScope:'clean-start-account'}}};
const evidence=process.env.AMPLIFIER_TEST_ARTIFACTS,cache=fileURLToPath(new URL('../output/.vite-clean-start-fixture',import.meta.url));
let vite,browser,page,passed=false,failure=null,outcome='unknown',originalClient;
let holdEntry=false,releaseEntry;
const entryReleased=new Promise(resolve=>{releaseEntry=resolve});
async function capture(name){if(evidence){await mkdir(evidence,{recursive:true});await page.screenshot({path:evidence+'/'+name+'.png',animations:'disabled'})}}
try{
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),cacheDir:cache,server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime']}});
 await vite.listen();browser=await chromium.launch({headless:true,args:process.env.CHROMIUM_SINGLE_PROCESS==='1'?['--single-process','--no-zygote']:[]});
 page=await browser.newPage({viewport:{width:1280,height:1000}});page.on('pageerror',error=>errors.push(error.message));await page.addInitScript(installFixtureEvents);
 await page.route('**/api/**',async route=>{
  try{
   const request=route.request(),url=new URL(request.url()),path=url.pathname;
   if(path.startsWith('/api/maintenance/reset-result/')){
    assert.equal(request.method(),'GET');assert.equal(path,'/api/maintenance/reset-result/'+operationId);
    assert.equal(request.headers()['x-amplifier-reset-token'],token);assert.equal(request.headers()['x-amplifier-client'],originalClient);
    assert.equal(request.headers()['cookie'],undefined);reads.push({method:request.method(),path});
    return await route.fulfill({json:{scope:'cleanStart',phase:outcome,operationId}});
   }
   const response=shell.response(request);if(response!==undefined)return await route.fulfill({json:path==='/api/clients/attach'?{...response,historyScope:'clean-start-account'}:response});
   if(path==='/api/state')return await route.fulfill({json:snapshot()});
   if(path==='/api/actions'&&request.method()==='GET')return await route.fulfill({json:[]});
   if(path!=='/api/actions')return await route.fulfill({json:{ok:true}});
   const body=request.postDataJSON();calls.push(body);
   assert.ok(['view.update','maintenance.reset','theme.list','computers.list','shell.report','modules.diagnostics','providers.decisionModels','providers.list','routing.list'].includes(body.action),'No unrelated mutation');
   if(body.action==='view.update'){
    if(holdEntry&&body.args.patch.settingsExpanded?.includes('reset'))await entryReleased;
    state.view={...state.view,...body.args.patch};
   }
   if(body.action==='maintenance.reset'){
    assert.deepEqual(body.args.parts,['cleanStart']);
    if(body.args.apply){
     assert.equal(body.args.sharedHome,true);assert.equal(body.args.confirmation,'RESET');assert.equal(body.args.confirmationToken,token);assert.equal(body.args.operationId,operationId);
     originalClient=request.headers()['x-amplifier-client'];assert.equal(typeof originalClient,'string');state.actionStatus['maintenance.reset']={commandId:body.id,phase:'working'};
     return await route.abort('failed');
    }
    const shared=body.args.sharedHome;
    state.maintenance={resetPreview:{parts:['cleanStart'],allowed:shared,sharedHome:shared,requiresSharedHomeConsent:!shared,
     sharedScope:{path:'/private/fixture/shared',affectsOtherApps:true,detail:'These saved connections are shared with your other Amplifier apps.'},
     changes:['Saved AI connections','Local browser access'],retained:['Chats, drafts, queued messages and files','Installed software'],
     externalCredentialsRetained:['OS permissions and remote provider keys'],message:shared?'You will be signed out.':'Choose whether to clear the listed shared settings.',
     ...(shared?{confirmationToken:token,operationId}:{})}};
    state.actionStatus['maintenance.reset']={commandId:body.id,phase:'ready'};
   }
   state.revision++;await route.fulfill({json:{accepted:true,operationId:body.id,state:snapshot()}});
  }catch(error){errors.push(String(error.stack||error));await route.abort('failed')}
 });
 await page.goto(vite.resolvedUrls.local[0]);
 const dialog=page.getByRole('dialog',{name:'Settings',exact:true});
 await expect(dialog.getByRole('heading',{name:'Welcome to Amplifier',exact:true})).toBeVisible();
 await expect.poll(()=>calls.some(row=>row.action==='view.update'&&row.args.patch.settingsExpanded?.includes('ai-connections'))).toBe(true);
 checks.push('Ordinary no-query entry still opens first-connection setup');
 for(const destination of ['', 'updates']){
  state.view={...initialView};state.revision++;calls.length=0;
  await page.goto(vite.resolvedUrls.local[0]+'?settings='+destination);
  await expect(dialog).toBeVisible();await expect(page).not.toHaveURL(/settings=/);
  const entered=calls.filter(row=>row.action==='view.update'&&row.args.patch.panel==='settings');
  assert.equal(entered.length,1);assert.equal(entered[0].args.patch.settingsExpanded?.includes('updates'),destination==='updates'?true:undefined);
  assert.equal(calls.filter(row=>row.action==='maintenance.reset').length,0);
  assert.equal(calls.filter(row=>row.action==='view.update'&&row.args.patch.settingsExpanded?.includes('ai-connections')).length,0);
  assert.equal(await page.evaluate(()=>window.amplifier.getState().client.hostInstanceId),snapshot().client.hostInstanceId);
  assert.deepEqual({sessions:state.sessions,draft:state.view.draft},original);
 }
 checks.push('Root and Updates links use the current host and only navigate, preserving draft, held input and Stop without starting onboarding or maintenance');
 state.view={...initialView};state.revision++;calls.length=0;holdEntry=true;
 await page.goto(vite.resolvedUrls.local[0]+'?settings=reset');
 await expect.poll(()=>calls.some(row=>row.action==='view.update'&&row.args.patch.settingsExpanded?.includes('reset'))).toBe(true);
 state.setup.providersLoadedAt=2;state.revision++;
 await page.evaluate(value=>{window.emitFixtureState(value);window.dispatchEvent(new Event('focus'))},snapshot());
 const startFresh=dialog.getByRole('radio',{name:'Start fresh',exact:true});await expect(startFresh).toBeVisible();
 await expect(page).toHaveURL(/settings=reset/);
 assert.deepEqual(state.view,initialView,'The explicit entry is still awaiting host acknowledgement');
 releaseEntry();holdEntry=false;
 await expect(page).not.toHaveURL(/settings=reset/);
 await expect.poll(()=>calls.filter(row=>row.action==='providers.list').length).toBeGreaterThan(0);
 state.setup.providersLoadedAt=3;state.revision++;
 await page.evaluate(value=>window.emitFixtureState(value),snapshot());await expect(startFresh).toBeVisible();
 assert.equal(calls.filter(row=>row.action==='view.update'&&row.args.patch.settingsExpanded?.includes('ai-connections')).length,0);
 assert.equal(calls.filter(row=>row.action==='maintenance.reset').length,0);
 assert.deepEqual({sessions:state.sessions,draft:state.view.draft},original);
 assert.equal(await page.evaluate(()=>window.amplifier.getState().view.draft),'KEEP DRAFT');
 checks.push('Explicit Reset wins over empty-provider onboarding before and after delayed acknowledgement without changing drafts, held input or Stop');
 await startFresh.check();
 const reset=dialog.locator('[data-part="clean-start"]');
 await dialog.getByRole('button',{name:'Review Start fresh',exact:true}).click();
 await expect(reset.locator('#clean-start-confirmation')).toBeFocused();
 const consent=reset.getByRole('checkbox');await expect(consent).not.toBeChecked();await expect(dialog.getByRole('button',{name:'Review shared settings',exact:true})).toBeDisabled();
 await expect(reset).toContainText('/private/fixture/shared');await expect(reset).toContainText('OS permissions and remote provider keys');
 await dialog.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(calls.filter(row=>row.action==='maintenance.reset'&&row.args.apply).length,0);
 await page.setViewportSize({width:390,height:844});await dialog.getByRole('button',{name:'Review Start fresh',exact:true}).click();
 await consent.check();await dialog.getByRole('button',{name:'Review shared settings',exact:true}).click();
 const apply=dialog.getByRole('button',{name:'Start fresh',exact:true});await expect(apply).toBeVisible();await expect(reset.locator('#clean-start-confirmation')).toBeFocused();
 await page.keyboard.press('Tab');await expect(apply).toBeFocused();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await capture('clean-start-review-mobile');
 await apply.click();await expect(reset.getByRole('alert')).toContainText('result is unknown');
 const applyCount=calls.filter(row=>row.action==='maintenance.reset'&&row.args.apply).length;assert.equal(applyCount,1);
 checks.push('Named shared impact, unchecked consent, Cancel, focused narrow confirmation and once-only unknown apply');
 await page.goto(vite.resolvedUrls.local[0]+'login.html');
 const result=page.locator('#reset-outcome');await expect(result).toBeVisible();await result.getByRole('button',{name:'Check Start fresh result'}).click();await expect(result).toContainText('still unknown');
 outcome='ready';await result.getByRole('button',{name:'Check Start fresh result'}).click();await expect(result).toContainText('Start fresh finished');
 assert.equal(calls.filter(row=>row.action==='maintenance.reset'&&row.args.apply).length,1);assert.equal(reads.length,2);
 assert.equal(await page.evaluate(()=>sessionStorage.getItem('amplifier.clean-start.pending.v1')),null);
 assert.deepEqual({sessions:state.sessions,draft:state.view.draft},original);assert.deepEqual(errors,[]);
 checks.push('Sign-in page reads only fixed original outcome without cookies, sign-in or Reset replay; chats/drafts/held input unchanged');
 await capture('clean-start-login-result');passed=true;console.log('PASS clean-start rendered shared consent, recovery, native Settings link and sign-in outcome; synthetic peer only.');
}catch(error){failure=String(error.stack||error);console.error(failure);process.exitCode=1;try{await capture('clean-start-failure')}catch{}}
finally{
 releaseEntry();
 if(evidence){await mkdir(evidence,{recursive:true});await writeFile(evidence+'/receipt.json',JSON.stringify({passed,failure,scope:'Real browser with synthetic authenticated peer; no installed Reset, credentials or device effect',checks,commands:calls.map(({action,id})=>({action,id})),reads,errors},null,2)+'\n')}
 await browser?.close();await vite?.close();await rm(cache,{recursive:true,force:true});
}
