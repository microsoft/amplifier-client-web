// Production DesktopReadiness/UIUsePanel against one synthetic loopback peer.
// Preference posts change only in-memory fixture objects. All actual executor,
// device, installation, grant and external requests are refused.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {chromium,expect} from '@playwright/test';
const output=resolve(process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/ui-use-scope-browser');
await mkdir(output,{recursive:true});
const compiled=await build({
 stdin:{resolveDir:process.cwd(),loader:'jsx',contents:`
  import React from 'react';import {createRoot} from 'react-dom/client';
  import {DesktopReadiness} from './src/desktop-readiness';
  const root=createRoot(document.getElementById('amp-one'));
  window.fixtureActCalls=[];
  window.scene=(globalOnly,selected='selected-chat',explicit='explicit-chat')=>{
   root.render(<div data-fixture-scene={JSON.stringify([globalOnly,selected,explicit])}><DesktopReadiness state={{selectedSessionId:selected,view:{}}}
    session={explicit?{id:explicit}:undefined} globalOnly={globalOnly}
    act={async(name,args)=>{window.fixtureActCalls.push({name,args});throw Error('Fixture refuses app action: '+name)}}/></div>);
  };
  window.fixtureReady=true;
 `},
 bundle:true,write:false,format:'iife',platform:'browser',
 resolveExtensions:['.js','.jsx','.json'],loader:{'.css':'empty'},
});
const script=compiled.outputFiles[0].text;
const requests=[],forbidden=[];
const defaults={target:'managed',selection:'standard'};
let globalPreferences={...defaults},chatPreferences={target:'connected',selection:'configured'};
function state(sid){
 return {
  csrf:'synthetic-csrf',hostInstanceId:'fixture-host',
  featureSetup:{supported:false,reason:'No installation or executor in this fixture'},
  preferences:sid?chatPreferences:globalPreferences,target:sid?chatPreferences.target:globalPreferences.target,
  targets:[{id:'managed',label:'Amplifier browser',ready:true},{id:'connected',label:'Fixture connected browser',ready:true}],
  computer:{detail:'No actual computer/device access is available in this fixture.'},
 };
}
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://fixture.invalid');
 const json=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value))};
 if(url.pathname==='/fixture.js'){res.setHeader('Content-Type','application/javascript');res.end(script);return}
 if(url.pathname==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><main id="amp-one"></main><script src="/fixture.js"></script>');return}
 if(url.pathname==='/favicon.ico'){res.writeHead(204);res.end();return}
 const sid=url.searchParams.get('sessionId');
 if(url.pathname==='/api/ui-use/v1/state'&&req.method==='GET'){
  requests.push({method:'GET',sid,path:url.pathname});
  json(200,state(sid));return;
 }
 if(url.pathname==='/api/ui-use/v1/preferences'&&req.method==='POST'){
  let body='';for await(const chunk of req){body+=chunk;if(body.length>4096){json(400,{error:'Fixture request too large'});return}}
  const value=JSON.parse(body);
  requests.push({method:'POST',sid,path:url.pathname,body:value});
  if(!['global','workspace','chat'].includes(value.scope)||value.scope!=='global'&&!sid){json(400,{error:'Fixture scope mismatch'});return}
  if(value.scope==='global'){
   if(value.reset)globalPreferences={...defaults};else globalPreferences={...globalPreferences,...(value.target?{target:value.target}:{}),...(value.selection?{selection:value.selection}:{})};
  }else if(value.reset)chatPreferences={...defaults};
  else chatPreferences={...chatPreferences,...(value.target?{target:value.target}:{}),...(value.selection?{selection:value.selection}:{})};
  json(200,{status:'ready'});return;
 }
 forbidden.push({method:req.method,path:url.pathname});
 json(403,{error:'Fixture refuses executor/device/grant/install or external effects'});
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const url=`http://127.0.0.1:${server.address().port}`;
const report={kind:'synthetic-production-desktop-config-scope-browser',cases:[],pageErrors:[],limits:['Loopback fixture only; no actual host/device/computer/browser/grant/installation/global-preference effect.','Actual DOM/native controls at1440/390, unstyled: not a styled-host, screen-reader, visual/WCAG or device qualification.','Synthetic read/write peer semantics verify client request scope, not server enforcement or persisted preferences.']};
let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:['--disable-dev-shm-usage']});
 const context=await browser.newContext({viewport:{width:1440,height:1000}});
 await context.route('**/*',async route=>{
  if(new URL(route.request().url()).origin!==url){forbidden.push({method:route.request().method(),path:'external-origin'});await route.abort();return}
  await route.continue();
 });
 const page=await context.newPage();page.on('pageerror',e=>report.pageErrors.push(e.message));
 await page.goto(url);await page.waitForFunction(()=>window.fixtureReady);
 async function check(id,run){
  const row={id,status:'running',requestsStart:requests.length};report.cases.push(row);
  try{row.observed=await run();row.status='passed'}catch(error){row.status='failed';row.error=error.message;throw error}
  finally{row.requests=requests.slice(row.requestsStart);delete row.requestsStart}
 }
 const scope=()=>page.getByRole('combobox',{name:'UI preference scope',exact:true});
 async function scene(globalOnly,selected,explicit){
  await page.evaluate(args=>window.scene(...args),[globalOnly,selected,explicit]);
  await expect(page.locator('[data-fixture-scene]')).toHaveAttribute('data-fixture-scene',JSON.stringify([globalOnly,selected,explicit]));
  await expect(scope()).toBeVisible();
 }
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:1000});
  for(const selected of [null,'selected-chat']){
   await check(`desktop.global.${selected?'selected-chat':'none'}.${width}`,async()=>{
    globalPreferences={...defaults};
    await scene(true,selected,'explicit-chat');
    assert.deepEqual(await scope().locator('option').evaluateAll(nodes=>nodes.map(n=>n.value)),['global']);
    await expect(scope()).toHaveValue('global');
    await expect(page.getByRole('combobox',{name:'Browser target',exact:true})).toHaveValue('managed');
    for(const label of ['Capture desktop','Stop agent access','Resume agent access','Open controls in canvas'])await expect(page.getByRole('button',{name:label,exact:true})).toHaveCount(0);
    await expect(page.getByRole('textbox',{name:'Website address',exact:true})).toHaveCount(0);
    const before=requests.length;
    await page.getByRole('combobox',{name:'UI model selection',exact:true}).selectOption('configured');
    await expect(page.getByRole('combobox',{name:'UI model selection',exact:true})).toBeEnabled();
    await page.getByRole('combobox',{name:'Browser target',exact:true}).selectOption('connected');
    await expect(page.getByRole('combobox',{name:'Browser target',exact:true})).toBeEnabled();
    await page.getByRole('button',{name:'Restore defaults',exact:true}).click();
    await expect(page.getByRole('combobox',{name:'UI model selection',exact:true})).toHaveValue('standard');
    const posts=requests.slice(before).filter(row=>row.method==='POST');
    assert.deepEqual(posts.map(({sid,body})=>({sid,body})),[
     {sid:null,body:{scope:'global',selection:'configured'}},
     {sid:null,body:{scope:'global',target:'connected'}},
     {sid:null,body:{scope:'global',reset:true}},
    ]);
    return {scopeOptions:['global'],chatOnlyControls:0,syntheticPosts:posts.length,allPostsGlobalNoSession:true};
   });
  }
  for(const explicit of ['explicit-chat',null]){
   await check(`desktop.chat.${explicit?'explicit':'selected-fallback'}.${width}`,async()=>{
    chatPreferences={target:'connected',selection:'configured'};
    const sid=explicit||'selected-chat';
    await scene(false,'selected-chat',explicit);
    assert.deepEqual(await scope().locator('option').evaluateAll(nodes=>nodes.map(n=>n.value)),['global','workspace','chat']);
    await expect(scope()).toHaveValue('chat');
    await expect(page.getByRole('combobox',{name:'Browser target',exact:true})).toHaveValue('connected');
    await page.getByText('Computer desktop',{exact:true}).click();
    await expect(page.getByRole('button',{name:'Capture desktop',exact:true})).toBeVisible();
    // Configuration-scope exercise only: the device button is never activated.
    const before=requests.length;
    for(const value of ['chat','workspace','global']){
     await scope().selectOption(value);
     await page.getByRole('combobox',{name:'UI model selection',exact:true}).selectOption('standard');
     await expect(scope()).toBeEnabled();
    }
    assert.deepEqual(requests.slice(before).filter(row=>row.method==='POST').map(({sid,body})=>({sid,body})),[
     ...['chat','workspace','global'].map(value=>({sid,body:{scope:value,selection:'standard'}})),
    ]);
    return {scopeOptions:['global','workspace','chat'],sourceSession:sid,syntheticPreferencePosts:3,deviceButtonsActivated:0};
   });
  }
  await check(`desktop.transition.chat-workspace-to-global.${width}`,async()=>{
   await scene(false,'transition-chat',null);
   await scope().selectOption('workspace');
   await scene(true,'transition-chat',null);
   await expect(scope()).toHaveValue('global');
   assert.deepEqual(await scope().locator('option').evaluateAll(nodes=>nodes.map(n=>n.value)),['global']);
   await expect(page.getByRole('button',{name:'Capture desktop',exact:true})).toHaveCount(0);
   return {oldWorkspaceChoiceNotCarried:true,globalProjection:true,chatControlsRemoved:true};
  });
 }
 assert.deepEqual(forbidden,[]);assert.deepEqual(report.pageErrors,[]);
 assert.deepEqual(await page.evaluate(()=>window.fixtureActCalls),[]);
 await context.close();report.contextClosed=true;
}finally{
 if(browser)await browser.close();report.browserClosed=!!browser;
 await new Promise(done=>server.close(done));report.serverClosed=true;
 report.forbiddenRequests=forbidden;report.finishedAt=new Date().toISOString();
 await writeFile(output+'/result.json',JSON.stringify(report,null,2)+'\n');
}
console.log(JSON.stringify({output:output+'/result.json',passed:report.cases.filter(c=>c.status==='passed').length,failed:report.cases.filter(c=>c.status==='failed').length,pageErrors:report.pageErrors.length,forbidden:forbidden.length,browserClosed:report.browserClosed,serverClosed:report.serverClosed}));