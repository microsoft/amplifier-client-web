// Two disclosures whose open state their editor owns, after a Settings root
// visit: "Provider & access" and the routing editor's "Profile settings".
// And the rule's limit: a mount onto a marker the view already carries is not
// a visit. The real Settings shell and editors in Chromium over an in-memory
// view producer. No host, no provider, no saved effect.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {chromium,expect} from '@playwright/test';
const cssPaths=['src/base.css','src/unified.css','src/reference.css','src/settings-experience.css','src/settings-mobile.css'];
const compiled=await build({stdin:{resolveDir:process.cwd(),loader:'jsx',contents:`
 import React from 'react';import {createRoot} from 'react-dom/client';
 import {SettingsExperience} from './src/settings-experience.jsx';
 import {settingsBaseNavigation} from './src/settings-mobile.js';
 const root=createRoot(document.getElementById('fixture'));
 const matrix={name:'fixture',roles:{general:{candidates:[{provider:'one',model:'saved'}]}}};
 let scenes=0,revision=1;window.calls=[];
 function Scene({page,retained}){
  const [state,setState]=React.useState(()=>({revision,client:{hostInstanceId:'fixture-host'},settings:{},attention:{items:[]},sessions:[],workspaces:[],
   setup:{configurationTarget:{kind:'global'},providers:[{id:'one',module:'provider-fixture',config:{default_model:'saved'},credentialsConfigured:true,credential:{hasStoredKey:true}}],matrices:[{name:'fixture'}],active:'fixture'},
   view:{...settingsBaseNavigation(page),settingsCanvas:false,routingEditor:{name:'fixture',profileKey:'fixture',scope:'global',matrix},...retained}}));
  const dispatch=async(name,args={})=>{
   window.calls.push({name,args:structuredClone(args)});
   if(name!=='view.update')return {accepted:true};
   const at=++revision;
   setState(current=>({...current,revision:at,view:{...current.view,...args.patch}}));
   return {accepted:true,stateRevision:at,hostInstanceId:'fixture-host'};
  };
  window.view=()=>state.view;
  return <div id="amp-one" data-theme-scheme="light" data-appearance-composition="reference" data-interface-detail="standard" data-execution-detail="standard" data-density="comfortable">
   <div className="a-overlay a-settings-overlay a-settings-redesign-overlay"><section className="a-dialog wide"><header className="a-dialog-head"><h2>Settings</h2></header><SettingsExperience state={state} act={dispatch} dispatch={dispatch} open/></section></div>
  </div>;
 }
 // "retained" is what the view already carries when Settings mounts again,
 // as after a reload.
 window.scene=(page,retained)=>{window.calls=[];root.render(<Scene key={++scenes} page={page} retained={retained}/>)};
 window.fixtureReady=true;
 `},bundle:true,write:false,format:'iife',platform:'browser',outfile:'fixture.js',resolveExtensions:['.js','.jsx','.json'],loader:{'.css':'css'}});
const js=compiled.outputFiles.find(file=>file.path.endsWith('.js')).text;
const css=(compiled.outputFiles.find(file=>file.path.endsWith('.css'))?.text||'')+'\n'+(await Promise.all(cssPaths.map(path=>readFile(path,'utf8')))).join('\n');
const refused=[];
const server=createServer((req,res)=>{
 if(req.method==='GET'&&req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}
 else if(req.method==='GET'&&req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}
 else if(req.method==='GET'&&req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Owner disclosures fixture</title><link rel="stylesheet" href="/fixture.css"></head><body><div id="fixture"></div><script src="/fixture.js"></script></body></html>')}
 else if(req.url==='/favicon.ico'){res.writeHead(204);res.end()}
 else{refused.push(req.method+' '+req.url);res.writeHead(403);res.end('Fixture refuses route')}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const origin=`http://127.0.0.1:${server.address().port}`;
let browser,failure;
const passed=[],failed=[];
try{
 browser=await chromium.launch({headless:true});
 const start=async(width,page)=>{
  const context=await browser.newContext({viewport:{width,height:900}}),tab=await context.newPage(),errors=[];
  tab.on('pageerror',error=>errors.push(error.message));
  // Record every direct write of the open property. React sets the attribute,
  // so these are the page's own closes and the editor's corrections.
  await tab.addInitScript(()=>{const own=Object.getOwnPropertyDescriptor(HTMLDetailsElement.prototype,'open');window.openWrites=[];
   Object.defineProperty(HTMLDetailsElement.prototype,'open',{...own,set(value){window.openWrites.push({part:this.className,value});own.set.call(this,value)}})});
  await tab.goto(origin+'/');await tab.waitForFunction(()=>window.fixtureReady);
  await tab.evaluate(name=>window.scene(name),page);
  await expect(tab.locator('.a-settings-experience')).toHaveAttribute('data-settings-page',page);
  return {context,tab,errors};
 };
 // A person's root visit to a page: Settings search, then its result.
 const rootVisit=async(tab,title,page)=>{
  const before=await tab.evaluate(()=>window.view().settingsRootVisit);
  await tab.getByRole('searchbox',{name:'Find a setting',exact:true}).fill(title);
  await tab.locator('.a-settings-search-result').filter({hasText:title}).click();
  await expect(tab.locator('.a-settings-experience')).toHaveAttribute('data-settings-page',page);
  await tab.waitForFunction(old=>window.view().settingsRootVisit&&window.view().settingsRootVisit!==old,before);
 };
 const closes=(tab,part)=>tab.evaluate(name=>window.openWrites.filter(row=>row.part===name&&row.value===false).length,part);
 // Each case gets its own page and is reported on its own, so one failure
 // does not hide the others.
 const check=async(name,width,page,body)=>{
  const run=await start(width,page);
  try{await body(run.tab);assert.deepEqual(run.errors,[],'page errors');passed.push(name);console.log('PASS: '+name)}
  catch(error){failed.push(name);const at=/owner-disclosures-root-visit-browser\.mjs:(\d+)/.exec(error.stack||'')?.[1];
   console.log('FAIL: '+name+' (line '+at+')\n      '+String(error.message||error).split('\n').filter(line=>line.trim()).slice(0,6).join('\n      '))}
  finally{await run.context.close()}
 };

 await check('Provider & access opens with one click after a root visit closed it',1100,'providers',async tab=>{
  const access=tab.locator('details.a-provider-access'),summary=access.locator(':scope > summary'),source=tab.locator('#provider-key-source');
  await tab.locator('[data-part=provider-settings] [data-collection-id=one] button').click();
  await expect(access).toHaveJSProperty('open',false);
  await summary.click();
  await expect(access).toHaveJSProperty('open',true);await expect(source).toBeVisible();
  for(const visit of [1,2]){
   await rootVisit(tab,'Provider configuration','providers');
   // The root visit rule itself is unchanged: the page closes the section.
   await expect(access).toHaveJSProperty('open',false);
   assert.equal(await closes(tab,'a-provider-access'),visit,'one close by the page per root visit');
   await expect(source).toBeHidden();
   await summary.click();
   await expect(access).toHaveJSProperty('open',true);await expect(source).toBeVisible();
  }
  // The same holds for the keyboard, and a second press closes it again.
  await rootVisit(tab,'Provider configuration','providers');
  await expect(access).toHaveJSProperty('open',false);
  await summary.focus();await summary.press('Enter');
  await expect(access).toHaveJSProperty('open',true);
  await summary.press('Enter');
  await expect(access).toHaveJSProperty('open',false);await expect(source).toBeHidden();
 });

 await check('Profile settings stays reachable on a wide panel after a root visit',1100,'routing',async tab=>{
  const profile=tab.locator('details.a-routing-profile-options'),field=tab.locator('#routing-name');
  await expect(tab.locator('.a-settings-experience')).not.toHaveAttribute('data-compact','true');
  await expect(profile).toHaveJSProperty('open',true);await expect(field).toBeVisible();
  // The wide panel hides this summary, so a person cannot reopen the section.
  await expect(profile.locator(':scope > summary')).toBeHidden();
  await rootVisit(tab,'Model rules','routing');
  assert.equal(await closes(tab,'a-routing-profile-options'),1,'the page closed the section once');
  await expect(profile).toHaveJSProperty('open',true);await expect(field).toBeVisible();
  await field.fill('kept reachable');await expect(field).toHaveValue('kept reachable');
 });

 await check('Profile settings opens with one tap on a compact panel after a root visit closed it',390,'routing',async tab=>{
  const profile=tab.locator('details.a-routing-profile-options'),summary=profile.locator(':scope > summary'),field=tab.locator('#routing-name');
  await expect(tab.locator('.a-settings-experience')).toHaveAttribute('data-compact','true');
  await expect(profile).toHaveJSProperty('open',false);
  await summary.click();
  await expect(profile).toHaveJSProperty('open',true);await expect(field).toBeVisible();
  // On a compact panel the search box is on the Settings index.
  const panel=tab.locator('.a-settings-experience');
  for(let depth=0;await panel.getAttribute('data-settings-index')!=='true';depth++){
   assert.ok(depth<4,'Settings Back reaches the index');
   const route=await panel.getAttribute('data-settings-route');
   await panel.locator('.a-settings-mobile-head button').first().click();
   await expect(panel).not.toHaveAttribute('data-settings-route',route);
  }
  await rootVisit(tab,'Model rules','routing');
  await expect(profile).toHaveJSProperty('open',false);
  assert.equal(await closes(tab,'a-routing-profile-options'),1,'the page closed the section once');
  await summary.click();
  await expect(profile).toHaveJSProperty('open',true);await expect(field).toBeVisible();
 });
 await check('A panel mounted onto an earlier root visit closes nothing',1100,'routing',async tab=>{
  const profile=tab.locator('details.a-routing-profile-options'),field=tab.locator('#routing-name');
  await rootVisit(tab,'Model rules','routing');
  assert.equal(await closes(tab,'a-routing-profile-options'),1,'the root visit closed the section once');
  await expect(profile).toHaveJSProperty('open',true);
  // The same view on a new mount, as after a reload or when Settings opens
  // again. The marker is not new, so the page has no visit to act on.
  const marker=await tab.evaluate(()=>window.view().settingsRootVisit);
  await tab.evaluate(visit=>{window.openWrites.length=0;window.scene('routing',{settingsRootVisit:visit})},marker);
  await expect(tab.locator('.a-settings-experience')).toHaveAttribute('data-settings-page','routing');
  await expect(profile).toHaveJSProperty('open',true);await expect(field).toBeVisible();
  assert.equal(await tab.evaluate(()=>window.view().settingsRootVisit),marker,'the mount kept the marker');
  assert.equal(await closes(tab,'a-routing-profile-options'),0,'a mount is not a root visit');
  // A new visit on that mount is still one.
  await rootVisit(tab,'Model rules','routing');
  assert.equal(await closes(tab,'a-routing-profile-options'),1,'the page closed the section once');
  await expect(profile).toHaveJSProperty('open',true);await expect(field).toBeVisible();
 });
 assert.deepEqual(refused,[],'the fixture served only its own files');
 console.log(JSON.stringify({passed:passed.length,failed:failed.length}));
 if(failed.length)throw new Error(failed.length+' of '+(passed.length+failed.length)+' cases failed');
}catch(error){failure=error}
finally{await browser?.close();await new Promise(done=>server.close(done))}
if(failure){console.error(failure.message);process.exit(1)}
