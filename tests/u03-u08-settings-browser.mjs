// Production forms/router, finite inert in-memory actions. No actual host,
// access enforcement, forwarding, provider/account or device operation.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {chromium,expect} from '@playwright/test';
const out=resolve(process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/u03-u08-settings');
await mkdir(out,{recursive:true});
const compiled=await build({stdin:{resolveDir:process.cwd(),loader:'jsx',contents:`
 import React from 'react';import {createRoot} from 'react-dom/client';
 import {AccessMode} from './src/access-mode';import {MaintenanceSettings} from './src/maintenance';
 import {SettingsPageContext} from './src/settings-ui';import {SettingsExperience} from './src/settings-experience';
 import {ComputersSettings} from './src/computers';
 const root=createRoot(document.getElementById('amp-one'));let generation=0;
 window.calls=[];window.reject=false;window.delay=false;
 const access={revision:4,mode:'ask',source:'app',overrides:{app:{mode:'inherit'},workspace:{mode:'ask'},session:{mode:'full'}}};
 const provider={id:'fixture-ai',module:'provider-openai',credentialsConfigured:true,config:{default_model:'saved-model'}};
 const decisions={catalog:[{id:'fixed',label:'Fixed fixture',default_model:'a',models:['a','b'],fixed_models:true,cost_note:'Fixture cost unknown until actual task.'},{id:'local',label:'Local fixture',default_model:'local-model',endpoint_optional:true}],selection:{browser:{mode:'standard'},computer:{mode:'standard'}},backends:{},services:[]};
 const stateFor=(kind,o)=>({client:{historyScope:'inert-account',hostInstanceId:'inert-host',id:'inert-browser'},
  selectedSessionId:'inert-chat',sessions:[{id:'inert-chat',workspace:'/fixture/work'}],
  view:{panel:'settings',settingsExpanded:[kind==='root'?(o.initialPage||'ai-connections'):'permissions'],
   aiConnectionEditor:o.initialPage?{step:'list'}:{id:provider.id,module:provider.module,step:'model',model:'unfinished-model',settingDefault:true},maintenanceDraft:{},projectPermissionsDraft:{scope:'project'}},
  permissions:{scope:o.projectOnly?'project':'global',workspace:'/fixture/work',allowed:[],denied:[]},
  actionStatus:o.failedRead?{'permissions.get':{phase:'error',error:'Fixture read unavailable'}}:{},
  setup:{configurationTarget:{kind:'global'},providers:[provider],providersLoadedAt:1,
   providerCatalogs:{[provider.id]:{phase:'ready',models:['saved-model'],provenance:'configured',metadata:{configSchema:{fields:[]}}}},decisionModels:decisions}});
 function Frame({kind,options={}}){
  const [state,setState]=React.useState(()=>stateFor(kind,options)),[revision,setRevision]=React.useState(0);
  const closed=React.useRef(0);window.fixtureClosed=()=>closed.current;
  window.publishLateCatalog=()=>setState(old=>({...old,setup:{...old.setup,providerCatalogs:{...old.setup.providerCatalogs,[provider.id]:{...old.setup.providerCatalogs[provider.id],models:['late-catalog-model'],loadedAt:Date.now()/1000}}}}));
  window.inertState=()=>({view:state.view,scope:state.permissions?.scope,revision});
  const send=async(name,args={},meta={})=>{
   window.calls.push({name,args,meta});
   if(name==='view.update'){setState(old=>({...old,view:{...old.view,...args.patch}}));return {accepted:true}};
   if(name==='access.get')return {accepted:true,result:access};
   if(name==='access.set'){if(window.delay)await new Promise(done=>window.finishAccess=done);return window.reject?{accepted:false,error:'Fixture access refused'}:{accepted:true,result:access}};
   if(name==='permissions.get'){if(options.failedRead){setState(old=>({...old,permissions:null}));return {accepted:false,error:'Fixture read unavailable'}}setState(old=>({...old,permissions:{...old.permissions,scope:args.scope,allowed:[],denied:[]}}));return {accepted:true}};
   if(name==='permissions.save')return window.reject?{accepted:false,error:'Fixture permission refusal'}:{accepted:true};
   if(name==='computers.list')return {accepted:true,result:{sessionId:args.sessionId||null,devices:[]}};
   // Connect is sent once under its own request id, and its result counts only
   // when it names that request (client src/computers.jsx, connectionResult).
   if(name==='computers.connect')return {accepted:true,result:{ready:false,url:'https://reach.invalid/setup',reason:'Choose access in Amplifier Reach.',request:{id:meta.id,state:'completed'}}};
   if(name==='notifications.save'){window.notificationRequest=args;return {accepted:true,operationId:'inert-notification-save'}};
   if(name==='externalAgents.list')return {accepted:true,result:{agents:[]}};
   if(name==='externalAgents.save')return {accepted:false,status:403,unconfirmed:true,error:'Fixture external change unconfirmed'};
   if(['providers.list','providers.decisionModels','routing.list','modules.diagnostics','notifications.get'].includes(name))return {accepted:true};
   throw Error('Fixture refuses effect: '+name);
  };
  const navigate=page=>send('view.update',{patch:{settingsExpanded:[page]}});
  return <div data-scene={kind+'-'+options.id}>
   {kind==='access'?<AccessMode session={{id:'inert-chat'}} globalOnly={options.globalOnly} act={send}/>:
   kind==='paths'?<SettingsPageContext.Provider value="permissions"><MaintenanceSettings state={state} act={send} projectOnly={!!options.projectOnly}/></SettingsPageContext.Provider>:
   kind==='computers'?<ComputersSettings state={state} act={send}/>:
   <SettingsExperience state={state} act={send} dispatch={send} open close={()=>{closed.current++}}/>}
  </div>;
 }
 window.mount=(kind,options={})=>{window.calls=[];window.reject=false;window.delay=false;root.render(<Frame key={++generation} {...{kind,options}}/>)};
 window.fixtureReady=true;
`},bundle:true,write:false,platform:'browser',format:'iife',resolveExtensions:['.js','.jsx','.json'],loader:{'.css':'empty','.webp':'dataurl'}});
const script=compiled.outputFiles[0].text,server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/fixture.js'?'application/javascript':'text/html');res.end(req.url==='/fixture.js'?script:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><main id="amp-one"></main><script src="/fixture.js"></script>')});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const report={kind:'U03-U08-inert-production-DOM',cases:[],errors:[],forbidden:[],limits:['No actual authority/filesystem enforcement, Global configuration or provider/receiver/device operation.','Native unstyled production DOM, not styled-host/visual/WCAG/hardware acceptance.']};
let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:['--disable-dev-shm-usage']});
 const context=await browser.newContext();
 await context.route('**/api/**',async route=>{
  report.forbidden.push({method:route.request().method(),path:new URL(route.request().url()).pathname});await route.abort();
 });
 const page=await context.newPage();page.on('pageerror',error=>report.errors.push(error.message));
 const fixtureOrigin=`http://127.0.0.1:${server.address().port}`;
 await page.goto(fixtureOrigin);await page.waitForFunction(()=>window.fixtureReady);
 async function mount(kind,options={}){options={id:Math.random().toString(16).slice(2),...options};await page.evaluate(({kind,options})=>window.mount(kind,options),{kind,options});await expect(page.locator('[data-scene]')).toHaveAttribute('data-scene',kind+'-'+options.id);}
 async function check(id,run){
  // Each root journey owns a browser-history lifetime. Replacing roots in one
  // document lets an older root's asynchronous history.go affect a new fixture.
  if(id.startsWith('U08.root')||id.startsWith('U03.access.global')){
   await page.goto(fixtureOrigin+'?case='+encodeURIComponent(id));await page.waitForFunction(()=>window.fixtureReady);
  }
  const expected=id.startsWith('U03.access')?'Entry copy identifies the app default or explains chat scope. Inherit/ask/full and owner scopes send exact revision/identity; refusal remains recoverable without replay.':
   id.startsWith('U03.paths')?'Reviewed owner-scope paths retain explicit overlap/empty/error state and refuse unsafe saves.':
   id.startsWith('U08.computers')?'No retired local decision editor; setup is an explicit Reach handoff, not an access grant.':
   id.includes('notification')?'Real Settings root protects private notification drafts and pending operation ownership through Keep/Review/Discard.':
   id.includes('external-unknown')?'Real Settings root refuses Discard of unconfirmed external-agent command and retains identical command ID/args for explicit same-change readback.':
   'Real Settings root retains unfinished AI step and model through return/late catalog, Keep/Review/Discard without saving.';
  const row={id,options:{viewport:page.viewportSize(),variant:id.split('.').slice(1,-1)},expected,status:'running'};
  report.cases.push(row);
  try{await run();row.status='passed';row.observed={assertionsComplete:true}}
  catch(error){row.status='failed';row.error=error.message;throw error}
  finally{row.actions=await page.evaluate(()=>window.calls);row.actionNames=row.actions.map(c=>c.name)}
 }
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:1000});
  for(const globalOnly of [false,true]){
   await check('U03.access.'+(globalOnly?'global':'context')+'.'+width,async()=>{
    const scopePicker=page.getByRole('combobox',{name:'Access scope',exact:true});
    if(globalOnly){
     await mount('root',{initialPage:'privacy'});
     const title='App default for access & approvals';
     await page.getByRole('button',{name:new RegExp('^'+title)}).press('Enter');
     await expect(page.getByRole('heading',{name:title,exact:true}).and(page.locator(':focus'))).toBeVisible();
     await expect(page.locator('[data-settings-page="access-approvals"]')).toHaveAttribute('data-compact',String(width===390));
     await expect(page.getByRole('region',{name:title,exact:true})).toContainText('Explicit chat and workspace choices still take precedence.');
     await expect(scopePicker).toHaveCount(0);
    }else{
     await mount('access');
     await expect(scopePicker).toHaveAccessibleDescription('Choose what to change: just this chat, the default for this workspace, or the app default across all workspaces on this Amplifier host.');
     await expect(scopePicker).toHaveValue('session');
    }
    await expect(page.getByText(/overriding configured allowed and blocked folder restrictions/)).toBeVisible();
    const readArgs=globalOnly?{scope:'app'}:{sessionId:'inert-chat'};
    assert.deepEqual(await page.evaluate(()=>window.calls.find(c=>c.name==='access.get')?.args),readArgs);
    const scopes=globalOnly?['app']:['session','workspace','app'];
    for(const scope of scopes){
     if(!globalOnly)await scopePicker.selectOption(scope);
     for(const mode of ['inherit','ask','full']){
      await page.getByRole('combobox',{name:'Access mode',exact:true}).selectOption(mode);
      await page.getByRole('button',{name:'Save access preference',exact:true}).click();
      await expect(page.getByRole('button',{name:'Reload access settings',exact:true})).toBeEnabled();
      const call=await page.evaluate(()=>window.calls.at(-1));assert.equal(call.name,'access.set');assert.deepEqual(call.args,{...readArgs,scope,mode,expectedRevision:4});
     }
    }
    await page.evaluate(()=>window.reject=true);
    await page.getByRole('button',{name:'Save access preference',exact:true}).click();await expect(page.getByRole('alert')).toContainText('Fixture access refused');
    await page.getByRole('button',{name:'Reload access settings',exact:true}).click();await expect(page.getByRole('combobox',{name:'Access mode',exact:true})).toBeEnabled();
   });
  }
  for(const projectOnly of [false,true])await check('U03.paths.'+(projectOnly?'scoped':'global')+'.'+width,async()=>{
   await mount('paths',{projectOnly});
   const allowed=page.getByRole('textbox',{name:'Allowed folders (one per line)',exact:true}),denied=page.getByRole('textbox',{name:'Denied folders (one per line)',exact:true});
   await allowed.fill('/fixture/allowed\n/fixture/overlap');await denied.fill('/fixture/overlap');
   await page.evaluate(()=>window.reject=true);
   await page.getByRole('button',{name:'Save permissions',exact:true}).click();
   await expect(page.getByRole('alert')).toContainText('Your entries are kept');
   await expect(allowed).toHaveValue('/fixture/allowed\n/fixture/overlap');
   const saved=await page.evaluate(()=>window.calls.find(c=>c.name==='permissions.save'));assert.equal(saved.args.scope,projectOnly?'project':'global');
   if(projectOnly){
    await page.getByRole('combobox').selectOption('local');await expect(allowed).toHaveValue('');
    await page.getByRole('button',{name:'Load permissions',exact:true}).click();assert.equal((await page.evaluate(()=>window.calls.at(-1))).args.scope,'local');
   }
  });
  await check('U03.paths.unloaded-read-error.'+width,async()=>{
   await mount('paths',{failedRead:true});
   await expect(page.getByRole('button',{name:'Save permissions',exact:true})).toBeDisabled();
   await expect(page.getByRole('alert')).toContainText('Fixture read unavailable');
   await expect(page.getByRole('button',{name:'Load permissions',exact:true})).toBeEnabled();
   assert.equal(await page.evaluate(()=>window.calls.some(c=>c.name==='permissions.save')),false);
  });
  await check('U08.computers.explicit-handoff.'+width,async()=>{
   await mount('computers');
   await expect(page.getByRole('combobox')).toHaveCount(0);
   await page.getByRole('button',{name:'Connect a computer',exact:true}).press('Enter');
   assert.equal(await page.evaluate(()=>window.calls.some(c=>c.name==='computers.connect')),false);
   await page.getByRole('button',{name:'Connect with Amplifier Reach',exact:true}).press('Enter');
   const link=page.getByRole('link',{name:'Open Amplifier Reach'});
   await expect(link).toHaveAttribute('href','https://reach.invalid/setup');
   await expect(link).toHaveAttribute('rel','noopener noreferrer');
   assert.deepEqual(await page.evaluate(()=>window.calls.filter(c=>c.name!=='computers.list').map(c=>({name:c.name,args:c.args}))),[{name:'computers.connect',args:{sessionId:'inert-chat'}}]);
   const request=await page.evaluate(()=>window.calls.find(c=>c.name==='computers.connect').meta);
   assert.match(request.id,/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);assert.equal(request.propagateError,true);
   assert.equal(await page.evaluate(()=>sessionStorage.getItem('amplifier.computers.pending.v1:inert-account')),null,'the completed result releases the saved request');
   await page.keyboard.press('Escape');
   await expect(page.getByRole('button',{name:'Connect a computer',exact:true})).toBeFocused();
  });
  await check('U08.root.keep-review-discard.return-step.'+width,async()=>{
   await mount('root');await expect(page.locator('#ai-model-manual')).toHaveCount(1);
   // The existing native More options disclosure owns the unfinished model ID.
   await page.getByText('More options',{exact:true}).click();
   const model=page.getByLabel('Model ID',{exact:true});await expect(model).toHaveValue('unfinished-model');
   await page.locator('[data-settings-section=privacy]').click();
   await page.locator('[data-settings-section=ai]').click();
   await expect(page.locator('.a-settings-page-content:not([hidden]) #ai-model-manual')).toHaveValue('unfinished-model');
   if(!await model.isVisible())await page.getByText('More options',{exact:true}).click();
   await expect(model).toBeVisible();await expect(model).toBeEditable();
   await page.evaluate(()=>window.publishLateCatalog());await expect(model).toHaveValue('unfinished-model');
   await page.getByRole('button',{name:'Close settings',exact:true}).click();
   await expect(page.getByRole('alertdialog')).toBeVisible();
   await page.getByRole('button',{name:'Keep settings open',exact:true}).click();assert.equal(await page.evaluate(()=>window.fixtureClosed()),0);
   await page.getByRole('button',{name:'Close settings',exact:true}).click();await page.getByRole('button',{name:'Review and save',exact:true}).click();
   assert.equal(await page.evaluate(()=>window.fixtureClosed()),0);await expect(page.getByLabel('Model ID',{exact:true})).toHaveValue('unfinished-model');
   if(!await model.isVisible())await page.getByText('More options',{exact:true}).click();
   await expect(model).toBeVisible();await expect(model).toBeEditable();
   await page.getByRole('button',{name:'Close settings',exact:true}).click();await page.getByRole('button',{name:'Discard changes',exact:true}).click();
   assert.equal(await page.evaluate(()=>window.fixtureClosed()),1);
   assert.ok((await page.evaluate(()=>window.calls)).every(c=>['view.update','providers.list','providers.decisionModels','routing.list','modules.diagnostics'].includes(c.name)));
  });
  await check('U08.root.notification-private-draft.guard.'+width,async()=>{
   await mount('root',{initialPage:'notifications'});
   await page.getByText('Set up phone notifications',{exact:true}).click();
   const topic=page.getByLabel('Topic name',{exact:true});
   await topic.fill('inert-topic-private');
   await page.getByText('Server & account',{exact:true}).click();
   const token=page.getByLabel('Access token (optional)',{exact:true});await token.fill('inert-token-private');
   await page.locator('[data-settings-section=privacy]').click();
   await page.getByRole('button',{name:'Close settings',exact:true}).click();
   const dialog=page.getByRole('alertdialog');await expect(dialog).toBeVisible();
   await expect(dialog).not.toContainText('inert-topic-private');await expect(dialog).not.toContainText('inert-token-private');
   const before=await page.evaluate(()=>window.fixtureClosed());
   await page.getByRole('button',{name:'Keep settings open',exact:true}).click();
   assert.equal(await page.evaluate(()=>window.fixtureClosed()),before);
   await page.getByRole('button',{name:'Close settings',exact:true}).click();await page.getByRole('button',{name:'Review and save',exact:true}).click();
   await expect(page.locator('.a-settings-page-content:not([hidden]) #notify-topic')).toBeVisible();
   await expect(topic).toBeFocused();
   await expect(topic).toHaveValue('inert-topic-private');await expect(token).toHaveValue('inert-token-private');
   await page.getByRole('button',{name:'Close settings',exact:true}).click();await page.getByRole('button',{name:'Discard changes',exact:true}).click();
   assert.equal(await page.evaluate(()=>window.fixtureClosed()),before+1);
   await expect(topic).toHaveValue('');await expect(token).toHaveValue('');
   assert.equal(await page.evaluate(()=>window.calls.some(c=>c.name==='notifications.save')),false);
  });
  await check('U08.root.notification-pending-refuses-discard.'+width,async()=>{
   await mount('root',{initialPage:'notifications'});
   // The topic goes to the private credential route; hold it so the save stays pending.
   const writes=[];await page.route('**/api/notifications/credentials',route=>{writes.push(route)});
   await page.getByText('Set up phone notifications',{exact:true}).click();
   await page.getByLabel('Topic name',{exact:true}).fill('inert-pending-topic');
   await page.getByRole('button',{name:'Save phone connection',exact:true}).click();
   await expect.poll(()=>writes.length).toBe(1);
   const before=await page.evaluate(()=>window.fixtureClosed());
   await page.getByRole('button',{name:'Close settings',exact:true}).click();await page.getByRole('button',{name:'Discard changes',exact:true}).click();
   assert.equal(await page.evaluate(()=>window.fixtureClosed()),before);
   await expect(page.getByLabel('Topic name',{exact:true})).toHaveValue('inert-pending-topic');
   assert.equal(writes.length,1);
   assert.equal(await page.evaluate(()=>window.calls.some(c=>c.name==='notifications.save')),false);
   await writes[0].abort();await page.unroute('**/api/notifications/credentials');
  });
  await check('U08.root.external-unknown-refuses-discard.'+width,async()=>{
   await mount('root',{initialPage:'external-agents'});
   await page.getByRole('button',{name:'Add external agent',exact:true}).click();
   await page.getByRole('textbox',{name:'Name',exact:true}).fill('Inert agent');
   await page.getByRole('textbox',{name:'Command',exact:true}).fill('/fixture/agent');
   await page.getByRole('button',{name:'Save connection',exact:true}).click();
   await expect(page.getByRole('button',{name:'Check the same change',exact:true})).toBeVisible();
   await page.getByRole('button',{name:'Close settings',exact:true}).click();await page.getByRole('button',{name:'Discard changes',exact:true}).click();
   assert.equal(await page.evaluate(()=>window.fixtureClosed()),0);
   await expect(page.getByRole('button',{name:'Check the same change',exact:true})).toBeVisible();
   await page.getByRole('button',{name:'Check the same change',exact:true}).click();
   const sent=await page.evaluate(()=>window.calls.filter(c=>c.name==='externalAgents.save'));
   assert.equal(sent.length,2);assert.deepEqual(sent[1],sent[0]);
  });
 }
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.forbidden,[]);
 await context.close();
}finally{if(browser)await browser.close();await new Promise(done=>server.close(done));report.closed=true;await writeFile(out+'/result.json',JSON.stringify(report,null,2)+'\n')}
console.log(JSON.stringify({report:out+'/result.json',passed:report.cases.filter(c=>c.status==='passed').length,failed:report.cases.filter(c=>c.status==='failed').length,errors:report.errors.length,closed:true}));