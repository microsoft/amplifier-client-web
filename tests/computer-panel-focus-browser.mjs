// Full production App, current Computers picker and inert current action peer.
// Retired header shortcut/desktop controller journeys are not reused as passes.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
import {readComposerDraft} from './composer-test-helpers.mjs';
const out=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/computer-panel-focus';
await mkdir(out,{recursive:true});
const report={cases:[],errors:[],unexpected:[],sourceHashes:{},scope:'Full App synthetic peer, keyboard DOM/geometry; no physical AT, host/device/provider or visual inspection'};
for(const name of ['src/main.jsx','src/computers.jsx','src/computers.css','src/work-shell.jsx','tests/computer-panel-focus-browser.mjs','package-lock.json','build-inputs.lock.json'])report.sourceHashes[name]=createHash('sha256').update(await readFile(name)).digest('hex');
const chat=id=>({id,title:'Fixture '+id,sessionKind:'root',workspace:'/fixture',workspaceId:'fixture',status:'idle',historyLoaded:true,messages:[]});
let vite,browser;
try{
 vite=await createServer({configFile:false,root:process.cwd(),server:{host:'127.0.0.1',port:0,hmr:false}});await vite.listen();
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
 for(const width of [1440,390]){
  const draft='Synthetic preserved draft '+width;
  let state={revision:1,settings:{workspace:'/fixture'},runtime:{available:true},view:{workSurface:'chat',setupJourney:'done',navPinned:false,panel:null,draft},sessions:[chat('a'),chat('b')],selectedSessionId:'a',selectedWorkspaceId:'fixture',workspaces:[{id:'fixture',name:'Fixture',path:'/fixture',available:true}],setup:{providers:[],providersLoadedAt:1},canvas:{open:false}};
  const calls=[],shell=createShellHttpFixture(()=>state);let targetsRelease;
  const page=await browser.newPage({viewport:{width,height:900}});page.on('pageerror',e=>report.errors.push(e.message));
  await page.addInitScript(installFixtureEvents);
  const origin=new URL(vite.resolvedUrls.local[0]).origin;
  const computerReport=sid=>({sessionId:sid,devices:[{id:'device',name:'Office computer',state:'ready',accessMode:'browser-only',canManage:true}],selected:null,activity:{state:'idle'}});
  await page.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin!==origin){report.unexpected.push('External request');return route.abort()}
   if(!url.pathname.startsWith('/api/'))return route.continue();
   const response=shell.response(req);if(response!==undefined)return route.fulfill({json:response});
   if(url.pathname==='/api/state')return route.fulfill({json:shell.state()});
   if(url.pathname==='/api/actions'&&req.method()==='GET')return route.fulfill({json:[]});
   if(url.pathname==='/api/view')return route.fulfill({json:{accepted:true}});
   if(url.pathname==='/api/actions'){
    const body=req.postDataJSON(),c=body.action==='shell.command'?body.args:body;calls.push(c);
    if(c.action==='computers.list')return route.fulfill({json:{accepted:true,result:computerReport(c.args.sessionId||null)}});
    if(c.action==='computers.targets'){
     await new Promise(resolve=>targetsRelease=resolve);
     return route.fulfill({json:{accepted:true,result:{deviceId:'device',targets:[{target:{id:'tab',kind:'browser'},label:'Late tab'}]}}});
    }
    if(['appearance.client.report','theme.list','shell.report','attention.read','providers.list','configuration.defaults','routing.list','modules.diagnostics'].includes(c.action))return route.fulfill({json:{accepted:true,result:{items:[]}}});
    report.unexpected.push(c.action);return route.fulfill({status:403,json:{accepted:false}});
   }
   report.unexpected.push(url.pathname);return route.fulfill({status:403,json:{error:'Unexpected fixture read'}});
  });
  try{
   await page.goto(origin);
   const picker=page.locator('.a-computer-picker'),composer=page.getByRole('textbox',{name:'Message Amplifier'}),dialog=page.getByRole('dialog',{name:'Where should I work?'});
   await expect(picker).toBeVisible();await expect(page.getByRole('button',{name:'Browser & computer',exact:true})).toHaveCount(0);
   const tabTo=async target=>{for(let i=0;i<80;i++){if(await target.evaluate(n=>n===document.activeElement))return;await page.keyboard.press('Tab')}assert.fail('Tab did not reach target')};
   // Determine the real composer's next tab target before the dialog exists.
   await picker.focus();await page.keyboard.press('Tab');const next=await page.evaluateHandle(()=>document.activeElement);assert.ok(await next.evaluate(n=>n.tagName!=='BODY'));
   for(const closeKey of ['Enter','Escape']){
    await picker.focus();await page.keyboard.press('Enter');await expect(dialog).toBeVisible();await expect(dialog.getByRole('button',{name:'Close computer chooser'})).toBeFocused();
    await page.keyboard.press(closeKey);await expect(dialog).toHaveCount(0);await expect(picker).toBeFocused();
    const outline=await picker.evaluate(n=>{const s=getComputedStyle(n),r=n.getBoundingClientRect();return {visible:n.matches(':focus-visible'),style:s.outlineStyle,width:parseFloat(s.outlineWidth),hit:n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}});
    assert.ok(outline.visible&&outline.style!=='none'&&outline.width>0&&outline.hit);
    await page.keyboard.press('Tab');assert.ok(await next.evaluate(n=>n===document.activeElement),'Next Tab stays in the actual composer order');
    assert.equal(await readComposerDraft(composer),draft);report.cases.push({width,name:'picker-close-'+closeKey,outline});
   }
   await picker.focus();await page.keyboard.press('Enter');await expect(dialog).toBeVisible();
   const windows=dialog.getByRole('button',{name:'Choose a window or tab'});await tabTo(windows);await page.keyboard.press('Enter');await expect.poll(()=>!!targetsRelease).toBe(true);
   await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await composer.focus();targetsRelease();targetsRelease=null;
   await expect(composer).toBeFocused();await expect(page.getByRole('button',{name:'Late tab'})).toHaveCount(0);assert.equal(await readComposerDraft(composer),draft);report.cases.push({width,name:'late-target-read-does-not-steal-newer-focus'});
   // A second conversation starts with no old chooser/target, without selecting anything.
   state={...state,revision:state.revision+1,selectedSessionId:'b',view:{...state.view,draft:'Other draft'}};
   await page.evaluate(value=>window.emitFixtureState(value),shell.state());
   await expect(page.getByRole('heading',{name:'Fixture b',exact:true})).toBeVisible();await expect(dialog).toHaveCount(0);
   assert.ok(calls.every(c=>!['computers.select','computers.preview','computers.connect','computers.manage','conversation.send'].includes(c.action)));report.cases.push({width,name:'navigation-is-not-device-selection'});
  }finally{targetsRelease?.();await page.close()}
 }
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.unexpected,[]);
}finally{await browser?.close();await vite?.close();await writeFile(out+'/report.json',JSON.stringify(report,null,2))}
console.log(JSON.stringify({passed:report.cases.length,errors:report.errors,unexpected:report.unexpected}));
