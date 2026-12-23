// "Create full backup" while the read that Backup and repair sends by itself
// is still in flight. The host's page-wide phase is working for that read, and
// a press on the button must still start the backup. The button also stays
// where it is when the read ends: the repair section, which changes height
// then, is below it.
// The real Settings shell and page in Chromium over an in-memory view
// producer. No host, no file, no saved effect.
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
 let scenes=0,revision=1;window.calls=[];
 function Scene({page}){
  const [state,setState]=React.useState(()=>({revision,client:{hostInstanceId:'fixture-host'},settings:{},attention:{items:[]},sessions:[],workspaces:[],
   setup:{configurationTarget:{kind:'global'},providers:[],matrices:[]},maintenance:{},actionStatus:{},
   view:{...settingsBaseNavigation(page),settingsCanvas:false}}));
  // As the host does: a management action turns the page-wide phase to working
  // and records its own status, and both stay until the action ends.
  const transition=(name,phase,extra=()=>({}))=>setState(current=>({...current,revision:++revision,...extra(current),
   management:{phase,operation:name,error:null},actionStatus:{...current.actionStatus,[name]:{...current.actionStatus[name],phase,error:null}}}));
  const dispatch=async(name,args={},meta={})=>{
   window.calls.push(name);
   if(name==='view.update'){
    const at=++revision;
    setState(current=>({...current,revision:at,view:{...current.view,...args.patch}}));
    return {accepted:true,stateRevision:at,hostInstanceId:'fixture-host'};
   }
   if(name==='maintenance.repairInfo'){
    setState(current=>({...current,actionStatus:{...current.actionStatus,[name]:{commandId:meta.id}}}));
    transition(name,'working');
    window.endRead=()=>transition(name,'ready',current=>({maintenance:{...current.maintenance,repairInfo:{schemaVersion:1,hostInstanceId:'fixture-host',commandId:meta.id,
     hostLabel:'Fixture computer',status:'available',platform:'linux',message:'Run the installer on this computer.'}}}));
   }
   if(name==='maintenance.backup'){
    transition(name,'working');
    window.endBackup=()=>transition(name,'ready',current=>({maintenance:{...current.maintenance,backup:'/fixture/backups/private-state.tar.gz'}}));
   }
   return {accepted:true};
  };
  window.phase=()=>state.management?.phase+':'+state.management?.operation;
  return <div id="amp-one" data-theme-scheme="light" data-appearance-composition="reference" data-interface-detail="standard" data-execution-detail="standard" data-density="comfortable">
   <div className="a-overlay a-settings-overlay a-settings-redesign-overlay"><section className="a-dialog wide"><header className="a-dialog-head"><h2>Settings</h2></header><SettingsExperience state={state} act={dispatch} dispatch={dispatch} open/></section></div>
  </div>;
 }
 window.scene=page=>{window.calls=[];root.render(<Scene key={++scenes} page={page}/>)};
 window.fixtureReady=true;
 `},bundle:true,write:false,format:'iife',platform:'browser',outfile:'fixture.js',resolveExtensions:['.js','.jsx','.json'],loader:{'.css':'css'}});
const js=compiled.outputFiles.find(file=>file.path.endsWith('.js')).text;
const css=(compiled.outputFiles.find(file=>file.path.endsWith('.css'))?.text||'')+'\n'+(await Promise.all(cssPaths.map(path=>readFile(path,'utf8')))).join('\n');
const refused=[];
const server=createServer((req,res)=>{
 if(req.method==='GET'&&req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}
 else if(req.method==='GET'&&req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}
 else if(req.method==='GET'&&req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Backup during repair read fixture</title><link rel="stylesheet" href="/fixture.css"></head><body><div id="fixture"></div><script src="/fixture.js"></script></body></html>')}
 else if(req.url==='/favicon.ico'){res.writeHead(204);res.end()}
 else{refused.push(req.method+' '+req.url);res.writeHead(403);res.end('Fixture refuses route')}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const origin=`http://127.0.0.1:${server.address().port}`;
let browser,failure;
const passed=[],failed=[];
try{
 browser=await chromium.launch({headless:true});
 const count=(tab,name)=>tab.evaluate(action=>window.calls.filter(call=>call===action).length,name);
 // Each case gets its own page and is reported on its own, so one failure
 // does not hide the others.
 const check=async(name,width,mode)=>{
  const context=await browser.newContext({viewport:{width,height:900},hasTouch:mode==='touch',isMobile:mode==='touch'}),tab=await context.newPage(),errors=[];
  tab.on('pageerror',error=>errors.push(error.message));
  try{
   await tab.goto(origin+'/');await tab.waitForFunction(()=>window.fixtureReady);
   await tab.evaluate(()=>window.scene('repair'));
   const panel=tab.locator('.a-settings-experience'),surface=tab.locator('.a-settings-page-content:not([hidden])');
   await expect(panel).toHaveAttribute('data-settings-page','repair');
   if(width<700)await expect(panel).toHaveAttribute('data-compact','true');
   const button=surface.getByRole('button',{name:'Create full backup',exact:true}),checking=surface.getByRole('status').filter({hasText:'Checking the connected computer'});
   // The page's own read is in flight, and the page-wide phase says so.
   await expect(checking).toBeVisible();
   await expect.poll(()=>tab.evaluate(()=>window.phase())).toBe('working:maintenance.repairInfo');
   assert.equal(await count(tab,'maintenance.repairInfo'),1,'the page reads once');
   await expect(button).toBeEnabled();await expect(button).not.toHaveAttribute('aria-busy','true');
   // The page slides in. Read the button's place once that has ended.
   await tab.evaluate(()=>Promise.all(document.getAnimations().filter(animation=>animation.effect?.getComputedTiming().iterations!==Infinity).map(animation=>animation.finished)));
   const place=await button.boundingBox();
   if(mode==='keyboard'){await button.focus();await expect(button).toBeFocused();await button.press('Enter')}
   else if(mode==='touch')await button.tap();
   else await button.click();
   await expect.poll(()=>count(tab,'maintenance.backup')).toBe(1);
   // Its own action holds the button, and nothing else does.
   await expect(button).toBeDisabled();await expect(button).toHaveAttribute('aria-busy','true');
   await tab.evaluate(()=>window.endBackup());
   await expect(surface).toContainText('Saved backup: /fixture/backups/private-state.tar.gz');
   await expect(button).toBeEnabled();await expect(button).not.toHaveAttribute('aria-busy','true');
   await tab.evaluate(()=>window.endRead());
   await expect(checking).toHaveCount(0);await expect(surface).toContainText('Fixture computer');
   // The repair section is taller now. A press that was on its way to the
   // button's earlier place must still find the button there.
   const now=await button.boundingBox();
   assert.deepEqual(now,place,'the button stays in place when the repair information arrives: it moved '+(now.y-place.y)+' px down');
   await expect(button).toBeEnabled();
   assert.equal(await count(tab,'maintenance.backup'),1,'one press, one backup');
   assert.equal(await count(tab,'maintenance.repairInfo'),1,'the page read once');
   assert.deepEqual(errors,[],'page errors');passed.push(name);console.log('PASS: '+name);
  }catch(error){failed.push(name);const at=/backup-during-repair-read-browser\.mjs:(\d+)/.exec(error.stack||'')?.[1];
   console.log('FAIL: '+name+' (line '+at+')\n      '+String(error.message||error).split('\n').filter(line=>line.trim()).slice(0,6).join('\n      '))}
  finally{await context.close()}
 };
 await check('a click starts the backup on a wide panel while the page reads',1100,'pointer');
 await check('Enter starts the backup on a wide panel while the page reads',1100,'keyboard');
 await check('a tap starts the backup on a compact panel while the page reads',390,'touch');
 await check('Enter starts the backup on a compact panel while the page reads',390,'keyboard');
 assert.deepEqual(refused,[],'the fixture served only its own files');
 console.log(JSON.stringify({passed:passed.length,failed:failed.length}));
 if(failed.length)throw new Error(failed.length+' of '+(passed.length+failed.length)+' cases failed');
}catch(error){failure=error}
finally{await browser?.close();await new Promise(done=>server.close(done))}
if(failure){console.error(failure.message);process.exit(1)}
