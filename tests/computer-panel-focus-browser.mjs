// Full production App, current Computers picker and inert current action peer.
// Retired header shortcut/desktop controller journeys are not reused as passes.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
import {readComposerDraft} from './composer-test-helpers.mjs';
import {openSettingsPage} from './browser-settings.mjs';
import {startClientArtifactFixture} from './client-artifact-fixture.mjs';
import {buildIdentity} from '../scripts/build-identity.mjs';
const out=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/computer-panel-focus';
const artifact=process.argv.includes('--artifact')?process.argv[process.argv.indexOf('--artifact')+1]:null;
await mkdir(out,{recursive:true});
const report={cases:[],errors:[],unexpected:[],sourceHashes:{},scope:'Full App synthetic peer, keyboard DOM/geometry; no physical AT, host/device/provider or visual inspection'};
for(const name of ['src/main.jsx','src/responsive-navigation.jsx','src/computers.jsx','src/computers.css','src/work-shell.jsx','tests/computer-panel-focus-browser.mjs','package-lock.json','build-inputs.lock.json'])report.sourceHashes[name]=createHash('sha256').update(await readFile(name)).digest('hex');
const chat=id=>({id,title:'Fixture '+id,sessionKind:'root',workspace:'/fixture',workspaceId:'fixture',status:'idle',historyLoaded:true,messages:[]});
let vite,staticServer,browser;
try{
 let origin;
 if(artifact){
  report.built=JSON.parse(await readFile(artifact+'/build.json'));
  assert.deepEqual(report.built,buildIdentity(process.cwd()),'Artifact must match current production source');
  staticServer=await startClientArtifactFixture({webDirectory:artifact},{errors:report.errors});origin=staticServer.origin;
 }else{
  vite=await createServer({configFile:false,root:process.cwd(),cacheDir:out+'/vite-cache',server:{host:'127.0.0.1',port:0,hmr:false}});await vite.listen();
  origin=new URL(vite.resolvedUrls.local[0]).origin;
 }
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
 for(const width of [1440,390]){
  const draft='Synthetic preserved draft '+width;
  let state={revision:1,settings:{workspace:'/fixture'},runtime:{available:true},view:{workSurface:'chat',setupJourney:'done',navPinned:false,panel:null,draft},sessions:[chat('a'),chat('b')],selectedSessionId:'a',selectedWorkspaceId:'fixture',workspaces:[{id:'fixture',name:'Fixture',path:'/fixture',available:true}],setup:{providers:[],providersLoadedAt:1},canvas:{open:false}};
  const calls=[],shell=createShellHttpFixture(()=>state);let targetsRelease,connectRelease;
  const snapshot=()=>{const value=shell.state();return {...value,client:{...value.client,historyScope:'synthetic-computer-focus-account'}}};
  const page=await browser.newPage({viewport:{width,height:900}});page.on('pageerror',e=>report.errors.push(e.message));
  await page.addInitScript(installFixtureEvents);
  const computerReport=sid=>({sessionId:sid,devices:[{id:'device',name:'Office computer',state:'ready',accessMode:'browser-only',canManage:true}],selected:null,activity:{state:'idle'}});
  await page.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin!==origin){report.unexpected.push('External request');return route.abort()}
   if(!url.pathname.startsWith('/api/'))return route.continue();
   const response=shell.response(req);if(response!==undefined)return route.fulfill({json:response});
   if(url.pathname==='/api/conversation/navigation'&&req.method()==='GET'&&req.postData()===null&&url.searchParams.size===1){
    const session=state.sessions.find(row=>row.id===url.searchParams.get('sessionId'));
    if(Array.isArray(session?.messages)&&session.messages.length===0)
     return route.fulfill({json:{revision:createHash('sha256').update('').digest('hex'),source:'saved',turns:[],totalMessages:0}});
   }
   if(url.pathname==='/api/state')return route.fulfill({json:snapshot()});
   if(url.pathname==='/api/actions'&&req.method()==='GET')return route.fulfill({json:[]});
   if(url.pathname==='/api/view')return route.fulfill({json:{accepted:true}});
   if(url.pathname==='/api/actions'){
    const body=req.postDataJSON(),c=body.action==='shell.command'?body.args:body;calls.push(c);
    if(c.action==='view.update'){
     state={...state,revision:state.revision+1,view:{...state.view,...c.args.patch}};
     await page.evaluate(value=>window.emitFixtureState(value),snapshot());
     return route.fulfill({json:{accepted:true,state:snapshot()}});
    }
    if(c.action==='computers.list')return route.fulfill({json:{accepted:true,result:computerReport(c.args.sessionId||null)}});
    if(c.action==='computers.connect'){
     assert.match(c.id,/^[a-f0-9-]{36}$/);
     await new Promise(resolve=>connectRelease=resolve);
     return route.fulfill({json:{accepted:true,result:{ready:false,request:{id:c.id,state:'completed'},kind:'reach-setup',url:'https://setup.example.test/once'}}});
    }
    if(c.action==='computers.targets'){
     await new Promise(resolve=>targetsRelease=resolve);
     return route.fulfill({json:{accepted:true,result:{deviceId:'device',targets:[{target:{id:'tab',kind:'browser'},label:'Late tab'}]}}});
    }
    if(c.action==='modelCapacity.read')return route.fulfill({json:{accepted:true,result:{revision:1,maxWaitingCalls:256,waitTimeoutSeconds:60}}});
    if(['appearance.client.report','theme.list','shell.report','attention.read','providers.list','providers.decisionModels','configuration.defaults','routing.list','modules.diagnostics'].includes(c.action))return route.fulfill({json:{accepted:true,result:{items:[]}}});
    report.unexpected.push(c.action);return route.fulfill({status:403,json:{accepted:false}});
   }
   report.unexpected.push(url.pathname);return route.fulfill({status:403,json:{error:'Unexpected fixture read'}});
  });
  try{
   await page.goto(origin);
   const picker=page.getByRole('button',{name:'Add attachments',exact:true}),addMenu=page.getByRole('dialog',{name:'Add to your message',exact:true}),chooseComputer=addMenu.getByRole('button',{name:'Choose computer\u2026',exact:true});
   const composer=page.getByRole('textbox',{name:'Message Amplifier'}),dialog=page.getByRole('dialog',{name:'Where should I work?'});
   await expect(picker).toBeVisible();await expect(page.locator('.a-computer-picker')).toHaveCount(0);await expect(page.getByRole('button',{name:'Browser & computer',exact:true})).toHaveCount(0);
   const tabTo=async target=>{for(let i=0;i<80;i++){if(await target.evaluate(n=>n===document.activeElement))return;await page.keyboard.press('Tab')}assert.fail('Tab did not reach target')};
   const openChooser=async()=>{
    await picker.focus();await page.keyboard.press('Enter');await expect(addMenu).toBeVisible();
    await expect(chooseComputer).toBeVisible();await tabTo(chooseComputer);await page.keyboard.press('Enter');
    await expect(addMenu).toHaveCount(0);await expect(dialog).toBeVisible();
   };
   // Determine the real composer's next tab target before the dialog exists.
   await picker.focus();await page.keyboard.press('Tab');const next=await page.evaluateHandle(()=>document.activeElement);assert.ok(await next.evaluate(n=>n.tagName!=='BODY'));
   for(const closeKey of ['Enter','Escape']){
    await openChooser();await expect(dialog.getByRole('button',{name:'Close computer chooser'})).toBeFocused();
    await page.keyboard.press(closeKey);await expect(dialog).toHaveCount(0);await expect(picker).toBeFocused();
    const outline=await picker.evaluate(n=>{const s=getComputedStyle(n),r=n.getBoundingClientRect();return {visible:n.matches(':focus-visible'),style:s.outlineStyle,width:parseFloat(s.outlineWidth),hit:n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}});
    assert.ok(outline.visible&&outline.style!=='none'&&outline.width>0&&outline.hit);
    await page.keyboard.press('Tab');assert.ok(await next.evaluate(n=>n===document.activeElement),'Next Tab stays in the actual composer order');
    assert.equal(await readComposerDraft(composer),draft);report.cases.push({width,name:'picker-close-'+closeKey,outline});
   }
   await openChooser();
   const windows=dialog.getByRole('button',{name:'Choose a window or tab'});await tabTo(windows);await page.keyboard.press('Enter');await expect.poll(()=>!!targetsRelease).toBe(true);
   await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await composer.focus();targetsRelease();targetsRelease=null;
   await expect(composer).toBeFocused();await expect(page.getByRole('button',{name:'Late tab'})).toHaveCount(0);assert.equal(await readComposerDraft(composer),draft);report.cases.push({width,name:'late-target-read-does-not-steal-newer-focus'});
   // A second conversation starts with no old chooser/target, without selecting anything.
   state={...state,revision:state.revision+1,selectedSessionId:'b',view:{...state.view,draft:'Other draft'}};
   await page.evaluate(value=>window.emitFixtureState(value),snapshot());
   await expect(page.getByRole('heading',{name:'Fixture b',exact:true})).toBeVisible();await expect(dialog).toHaveCount(0);
   assert.ok(calls.every(c=>!['computers.select','computers.preview','computers.connect','computers.manage','conversation.send'].includes(c.action)));report.cases.push({width,name:'navigation-is-not-device-selection'});
   // Exercise the actual Settings overlay and its dynamic native-dialog sibling.
   await openSettingsPage(page,'computers');
   const settings=page.locator('.a-settings-overlay'),opener=settings.getByRole('button',{name:'Connect a computer',exact:true});
   assert.equal(await composer.evaluate(n=>!!n.closest('[inert]')),true,'Settings keeps the composer inert');
   await opener.click();
   const connectDialog=page.locator('dialog.a-computer-dialog[open]'),connect=connectDialog.locator('button.a-primary'),close=connectDialog.locator('button[aria-label="Close computer chooser"]');
   await expect(connectDialog).toBeVisible();
   // Raw pointer coordinates establish what a person can click even when an
   // inert dialog disappears from the accessibility tree. Never dispatch DOM events.
   const clickPoint=async control=>{const r=await control.boundingBox();assert.ok(r);await page.mouse.click(r.x+r.width/2,r.y+r.height/2)};
   const observation={width,name:'settings-native-connect',before:await connectDialog.evaluate(n=>({inert:n.inert,modal:n.matches(':modal'),focusedInside:n.contains(document.activeElement)}))};
   report.cases.push(observation);
   await clickPoint(connect);await page.waitForTimeout(100);await clickPoint(close);await page.waitForTimeout(100);
   observation.connectRequests=calls.filter(c=>c.action==='computers.connect').length;
   observation.closed=await connectDialog.count()===0;
   await page.screenshot({path:out+'/settings-connect-'+width+'.png'});
   assert.equal(observation.connectRequests,1,'One ordinary pointer click admits one connection request');
   assert.equal(observation.closed,true,'The close button works while the request is pending');
   await expect(opener).toBeFocused();assert.equal(await composer.evaluate(n=>!!n.closest('[inert]')),true);
   await opener.press('Enter');await expect(connectDialog).toBeVisible();
   await expect(close).toBeFocused();await expect(connect).toBeDisabled();
   assert.equal(await opener.evaluate(n=>{n.focus();return n===document.activeElement}),false,'Native modality also blocks the underlying Settings control');
   const nativeFocus=async()=>{
    const value=await connectDialog.evaluate(n=>({inside:n.contains(document.activeElement),documentFocused:document.hasFocus(),active:document.activeElement.tagName}));
    (observation.keyboard||=[]).push(value);
    // Native Tab may visit browser chrome at either edge; it must never enter
    // the underlying Settings or app, and the next Tab returns to this dialog.
    assert.ok(value.inside||!value.documentFocused&&value.active==='BODY',JSON.stringify(value));
   };
   await page.keyboard.press('Shift+Tab');await nativeFocus();
   await page.keyboard.press('Tab');await expect(close).toBeFocused();
   await page.keyboard.press('Tab');await nativeFocus();
   await page.keyboard.press('Tab');await nativeFocus();
   await page.keyboard.press('Tab');await expect(close).toBeFocused();
   await page.screenshot({path:out+'/settings-native-keyboard-'+width+'.png'});
   await page.keyboard.press('Escape');await expect(connectDialog).toHaveCount(0);await expect(opener).toBeFocused();
   assert.equal(calls.filter(c=>c.action==='computers.connect').length,1,'Pending request is never repeated on reopen or keyboard input');
   connectRelease();connectRelease=null;
   await expect(settings.getByRole('link',{name:'Open Amplifier Reach'})).toBeVisible();
   const beforeTab=await opener.evaluateHandle(n=>n);await opener.press('Tab');assert.equal(await beforeTab.evaluate(n=>n!==document.activeElement),true);
   await page.keyboard.press('Escape');await expect(settings).toHaveCount(0);
   assert.equal(await composer.evaluate(n=>!!n.closest('[inert]')),false,'Closing Settings releases its background');
   assert.equal(await readComposerDraft(composer),'Other draft');
   assert.ok(calls.every(c=>!['computers.select','computers.preview','computers.manage','conversation.send'].includes(c.action)));
   report.cases.push({width,name:'settings-native-keyboard-close-return-and-no-replay'});
  }finally{targetsRelease?.();connectRelease?.();await page.close()}
 }
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.unexpected,[]);
}catch(error){report.failure=String(error);throw error}
finally{await browser?.close();await vite?.close();await staticServer?.close();await writeFile(out+'/report.json',JSON.stringify(report,null,2))}
console.log(JSON.stringify({passed:report.cases.length,errors:report.errors,unexpected:report.unexpected}));
