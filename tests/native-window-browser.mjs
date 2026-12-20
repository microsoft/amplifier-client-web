// Production header/layout. --serve keeps the real native adapter; no host work.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createServer,transformWithEsbuild} from 'vite';
import {chromium,expect} from '@playwright/test';
import {createSourceRecord} from '../scripts/client-source.mjs';

const args=process.argv.slice(2),serve=args.length===1&&args[0]==='--serve';
if(args.length&&!serve)throw Error('Usage: node tests/native-window-browser.mjs [--serve]');
const root=fileURLToPath(new URL('../',import.meta.url));
const fixture=`
import React,{useLayoutEffect,useRef} from 'react';import {createRoot} from 'react-dom/client';
import {WorkHeader} from '/src/work-shell.jsx';import {WorkNavigationContext} from '/src/work-navigation.js';
import {bindWindowControlsOverlay} from '/src/window-controls-overlay.js';
import '/src/reference.css';import '/src/instance-branding.css';import '/src/app-toolbar.css';
import workCSS from '/src/work-shell.css?raw';import refreshCSS from '/src/main-refresh.css?raw';
import windowCSS from '/src/window-controls-overlay.css?raw';
window.actions=[];
${serve?'':`window.messages=[];window.nativeState=null;
window.installNative=(state)=>{
 window.nativeState=state;
 window.amplifierWindow=Object.freeze({version:1,getState:()=>window.nativeState,postMessage:message=>window.messages.push(message)});
 window.dispatchEvent(new Event('amplifier-window-changed'));
};`}
const history={ready:true,entries:[],recent:[],cursor:0};
function Fixture(){
 const root=useRef();useLayoutEffect(()=>bindWindowControlsOverlay(root.current),[]);
 const session={id:'chat',title:'Preserved conversation',sessionKind:'root',workspace:'/fixture',status:'idle'};
 const state={view:{workSurface:'chat',navExpanded:false},sessions:[session],workspaces:[],selectedSessionId:'chat',canvas:{open:false}};
 const nav={history,home:args=>window.actions.push({type:'home',args}),browse:()=>{},visitHistory:()=>{},visitRecent:()=>{}};
 return <div ref={root} id="amp-one" className="a-chat-shell a-approachable-shell">
  <style>{workCSS+refreshCSS+windowCSS}</style>
  <WorkNavigationContext.Provider value={nav}><WorkHeader state={state} session={session} act={()=>{}} open={()=>{}} presentation={{layout:'focus'}}/></WorkNavigationContext.Provider>
  <main><label htmlFor="draft">Message</label><textarea id="draft" defaultValue="Keep this unfinished draft"/></main>
 </div>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);`;
const out=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/native-window-header';
const source=serve?createSourceRecord(root):null;
const binding={source,fixtureSha256:createHash('sha256').update(fixture).digest('hex'),nativeReceiver:serve?'actual':'synthetic'};
async function server(){
 return createServer({configFile:false,root,cacheDir:out+'/vite',server:{host:'127.0.0.1',port:0,hmr:false},plugins:[{
  name:'native-window-fixture',resolveId:id=>id==='/native-window-fixture.jsx'?id:null,
  async load(id){if(id==='/native-window-fixture.jsx')return (await transformWithEsbuild(fixture,'native-window-fixture.jsx',{loader:'jsx',jsx:'automatic'})).code},
  configureServer(server){server.middlewares.use((req,res,next)=>{
   if(req.url==='/native-window-source.json'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify(binding));return}
   if(req.url==='/native-window-legacy'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Older host fixture</title><p>Older host fixture</p>');return}
   if(req.url!=='/native-window')return next();res.setHeader('Content-Type','text/html');
   res.end('<!doctype html><title>Native header fixture</title><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#E8EEFF"><style>body{margin:0}#amp-one{min-height:100vh}main{padding:24px}textarea{display:block;min-width:250px}</style><div id="root"></div><script type="module" src="/native-window-fixture.jsx"></script>')
  })}
 }]});
}
if(serve){
 await mkdir(out,{recursive:true});const vite=await server();
 try{
  await vite.listen();const receipt={url:vite.resolvedUrls.local[0]+'native-window',...binding};
  await writeFile(out+'/serve.json',JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify(receipt));
  await new Promise(resolve=>{process.once('SIGINT',resolve);process.once('SIGTERM',resolve)});
 }finally{await vite.close()}
}else{
const report={scope:'Production WorkHeader, CSS and native adapter with a synthetic presentation receiver',cases:[],errors:[],
 limits:['No actual AppKit/Windows/GTK dragging or window controls','Native zoom geometry simulated; physical zoom and OS controls belong to native acceptance','No service, registry, provider, device or sign-in actions']};
let vite,browser,failure;
try{
 await mkdir(out,{recursive:true});
 vite=await server();await vite.listen();browser=await chromium.launch({headless:true});
 const page=await browser.newPage({viewport:{width:1280,height:800}});page.on('pageerror',e=>report.errors.push(e.message));
 await page.goto(vite.resolvedUrls.local[0]+'native-window');
 const root=page.locator('#amp-one'),header=page.locator('.a-work-header'),computer=page.locator('.a-native-computer');
 await expect(header).toBeVisible();await expect(computer).toHaveCount(0);
 await expect(root).not.toHaveAttribute('data-window-controls-overlay','true');
 report.cases.push('ordinary browser unchanged without native adapter');
 const pwa=await browser.newPage({viewport:{width:1280,height:800}});
 await pwa.addInitScript(()=>Object.defineProperty(navigator,'windowControlsOverlay',{value:{
  visible:true,getTitlebarAreaRect:()=>({x:80,y:0,width:innerWidth-80,height:32}),
  addEventListener(){},removeEventListener(){},
 }}));
 await pwa.goto(vite.resolvedUrls.local[0]+'native-window');
 await expect(pwa.locator('#amp-one')).toHaveAttribute('data-window-controls-overlay','true');
 assert.equal((await pwa.locator('.a-work-header').boundingBox()).height,48);
 await expect(pwa.locator('.a-native-computer')).toHaveCount(0);
 const pwaHome=await pwa.getByRole('button',{name:'Home',exact:true}).boundingBox();
 assert.equal(pwaHome.y+pwaHome.height/2,16);
 await pwa.close();report.cases.push('PWA retains its existing height and measured titlebar alignment');
 await page.evaluate(()=>window.installNative(null));await expect(computer).toHaveCount(0);
 const native=async(patch={})=>page.evaluate(patch=>{
  const previous=window.nativeState;
  window.installNative({version:1,revision:(previous?.revision||0)+1,origin:location.origin,visible:true,
   rect:{x:80,y:0,width:innerWidth-180,height:32},scale:1,computerName:'This Mac',...patch});
 },patch);
 const settled=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const geometry=()=>page.evaluate(()=>{
  const last=window.messages.filter(x=>x.type==='layout').at(-1);
  const controls=[...document.querySelector('.a-work-header').querySelectorAll('button,a,input,[tabindex="0"]')]
   .filter(node=>node.getClientRects().length&&getComputedStyle(node).visibility!=='hidden').map(node=>{
    const {x,y,width,height}=node.getBoundingClientRect();return {x,y,width,height};
   });
  return {last,controls,viewport:innerWidth,pageWidth:document.documentElement.scrollWidth};
 });
 function checkGeometry(g){
  assert.ok(g.last&&g.last.dragRegions.length<=64);
  for(const a of g.last.dragRegions)for(const b of g.controls)assert.ok(
   Math.min(a.x+a.width,b.x+b.width)<=Math.max(a.x,b.x)||Math.min(a.y+a.height,b.y+b.height)<=Math.max(a.y,b.y),
   'Native dragging must exclude every rendered control');
  assert.ok(g.pageWidth<=g.viewport,'No horizontal page overflow');
 }
 await native();await expect(computer).toHaveAccessibleName('Computer: This Mac');
 await expect(root).toHaveAttribute('data-window-controls-overlay','true');await settled();checkGeometry(await geometry());
 await expect(page.getByRole('button',{name:'Amplifier Home',exact:true})).toBeHidden();
 const compactHeader=await header.boundingBox(),compactComputer=await computer.boundingBox();
 assert.equal(compactHeader.y,0);assert.equal(compactHeader.height,32);
 assert.equal(compactComputer.y+compactComputer.height/2,16);
 assert.ok(compactComputer.height>=32);
 assert.equal((await page.locator('main').boundingBox()).y,32,'Content starts after the measured strip without an extra paint band');
 const compactHome=await page.getByRole('button',{name:'Home',exact:true}).boundingBox();
 assert.equal(compactHome.y+compactHome.height/2,16);assert.equal(compactHome.height,32);
 report.measurements={pwa:{headerHeight:48,controlsCenter:16},native:{headerHeight:compactHeader.height,
  controlsCenter:compactComputer.y+compactComputer.height/2,contentTop:(await page.locator('main').boundingBox()).y}};
 report.cases.push('32px native header aligns full-size controls at 16px and reclaims 16px below');
 const before=await page.evaluate(()=>window.messages.length);await computer.focus();await page.keyboard.press('Enter');
 await expect.poll(()=>page.evaluate(()=>window.messages.filter(x=>x.type==='computers').length)).toBe(1);
 const request=await page.evaluate(()=>window.messages.filter(x=>x.type==='computers').at(-1));
 assert.deepEqual(Object.keys(request).sort(),['anchor','revision','type','version']);assert.ok(before>=1);
 assert.deepEqual(request.anchor,compactComputer,'Computer menu uses the aligned button as its anchor');
 await page.evaluate(()=>document.querySelector('.a-native-computer').click());
 assert.equal(await page.evaluate(()=>window.messages.filter(x=>x.type==='computers').length),1);
 report.cases.push('keyboard activation opens only native menu; synthetic click refused');
 const focusable=header.locator('button:not(:disabled),[tabindex="0"]');let focusedControls=0;
 for(let index=0;index<await focusable.count();index++){
  const control=focusable.nth(index);if(!await control.isVisible())continue;
  await control.focus();
  const focus=await control.evaluate(node=>{
   const style=getComputedStyle(node),rect=node.getBoundingClientRect();
   return {visible:node.matches(':focus-visible'),style:style.outlineStyle,width:parseFloat(style.outlineWidth),
    offset:parseFloat(style.outlineOffset),top:rect.y,bottom:rect.bottom};
  });
  assert.equal(focus.visible,true);assert.equal(focus.style,'solid');assert.equal(focus.width,2);
  assert.ok(focus.offset<=-focus.width&&focus.top>=0&&focus.bottom<=32,'Every header control keeps its focus ring inside the compact strip');
  focusedControls++;
 }
 assert.ok(focusedControls>=5);report.measurements.native.focusedControls=focusedControls;
 report.cases.push('every exposed header control retains its complete keyboard focus ring');
 await page.setViewportSize({width:3840,height:1200});
 await native({rect:{x:0,y:0,width:3760,height:48}});await settled();checkGeometry(await geometry());
 const wide=await page.evaluate(()=>{
  const box=selector=>{const rect=document.querySelector(selector).getBoundingClientRect();return {x:rect.x,y:rect.y,right:rect.right,bottom:rect.bottom,width:rect.width,height:rect.height}};
  const root=document.querySelector('#amp-one'),header=document.querySelector('.a-work-header');
  return {header:box('.a-work-header'),navigation:box('.a-site-navigation'),home:box('.a-work-home-nav'),title:box('.a-work-heading'),utilities:box('.a-work-header-actions'),
   rightInset:getComputedStyle(root).getPropertyValue('--wco-right-inset').trim(),paddingRight:parseFloat(getComputedStyle(header).paddingRight)};
 });
 assert.equal(wide.header.height,48);assert.equal(wide.rightInset,'80px');assert.equal(wide.paddingRight,88);
 for(const group of [wide.navigation,wide.home,wide.title,wide.utilities])assert.ok(Math.abs(group.y+group.height/2-24)<1,'Wide titlebar group must remain vertically centered: '+JSON.stringify(group));
 assert.ok(wide.utilities.right<=3752+1,'Utility controls remain left of native caption buttons');
 report.measurements.wideWindow=wide;report.cases.push('3840px header groups stay centered and reserve the exact Windows caption inset');
 await page.setViewportSize({width:1280,height:800});await native();await settled();
 await native({computerName:'Spark — '+ 'a very long saved name '.repeat(5)});await expect(computer).toContainText('Spark');await expect(computer).toBeVisible();
 await expect(page.locator('#draft')).toHaveValue('Keep this unfinished draft');
 await page.evaluate(()=>document.querySelector('.a-work-header').style.backgroundColor='rgb(12, 34, 56)');
 await expect.poll(()=>page.evaluate(()=>window.messages.filter(x=>x.type==='layout').at(-1)?.background)).toBe('#0C2238');
 report.cases.push('native name change and theme follow rendered presentation without remounting draft');
 for(const width of [700,400]){
  await computer.focus();const retained=await computer.elementHandle();
  await page.setViewportSize({width,height:800});await native({rect:{x:0,y:0,width:width-80,height:32}});
  await expect(root).toHaveAttribute('data-window-controls-overlay-stacked','true');await settled();checkGeometry(await geometry());
  assert.equal((await header.boundingBox()).y,32);await expect(computer).toBeVisible();
  assert.ok(await retained.evaluate(node=>node.isConnected&&node===document.activeElement),'Resize preserves the focused computer control');
 }
 report.cases.push('narrow windows keep accessible native controls and computer button');
 await page.setViewportSize({width:640,height:800});await native({scale:2,rect:{x:40,y:0,width:600,height:16}});
 await page.evaluate(()=>document.querySelector('#amp-one').style.fontSize='200%');await settled();checkGeometry(await geometry());
 await expect(root).toHaveAttribute('data-window-controls-overlay-stacked','true');
 assert.equal((await header.boundingBox()).y,16,'Faithful 32-point native bar reserves 16 CSS pixels at 200%');
 assert.ok((await computer.boundingBox()).height>=44,'Enlarged stacked controls retain their larger target');
 report.cases.push('simulated 200% native geometry preserves actual 16px safe inset and accessible stacked controls');
 await native({visible:false,rect:null});await expect(root).not.toHaveAttribute('data-window-controls-overlay','true');
 await expect(computer).toBeVisible();await expect.poll(()=>page.evaluate(()=>window.messages.filter(x=>x.type==='layout').at(-1)?.dragRegions.length)).toBe(0);
 report.cases.push('fullscreen keeps computer switching and clears window drag zones');
 await native({origin:'https://unrelated.example'});await expect(computer).toHaveCount(0);
 await expect(root).not.toHaveAttribute('data-window-controls-overlay','true');report.cases.push('wrong-origin state restores ordinary layout');
 await page.setViewportSize({width:1280,height:800});await native();await settled();
 await page.evaluate(()=>document.querySelector('.a-work-header').setAttribute('inert',''));await settled();
 await expect(computer).toBeVisible();await expect(header.locator('.a-work-heading')).toBeVisible();
 const menusBefore=await page.evaluate(()=>window.messages.filter(x=>x.type==='computers').length);
 await page.locator('#draft').focus();await computer.evaluate(node=>node.focus());await expect(page.locator('#draft')).toBeFocused();
 const inactive=await computer.boundingBox();await page.mouse.click(inactive.x+inactive.width/2,inactive.y+inactive.height/2);
 assert.equal(await page.evaluate(()=>window.messages.filter(x=>x.type==='computers').length),menusBefore);
 assert.deepEqual((await geometry()).last.dragRegions,[]);report.cases.push('modal header retains visible computer identity and title without background focus, actions or drag regions');
 await page.evaluate(()=>document.querySelector('.a-work-header').removeAttribute('inert'));await settled();
 await computer.focus();await page.keyboard.press('Enter');
 await expect.poll(()=>page.evaluate(()=>window.messages.filter(x=>x.type==='computers').length)).toBe(menusBefore+1);
 report.cases.push('computer menu remains usable after the modal closes');
 const stable=await page.evaluate(()=>window.messages.length);await page.waitForTimeout(150);
 assert.equal(await page.evaluate(()=>window.messages.length),stable,'No layout/observer feedback loop');
 await expect(page.locator('#draft')).toHaveValue('Keep this unfinished draft');assert.deepEqual(report.errors,[]);
 await page.evaluate(()=>{document.querySelector('.a-work-header').style.backgroundColor='';document.querySelector('#amp-one').style.fontSize=''});await settled();
 await page.screenshot({path:out+'/integrated-header.png'});report.status='passed';
}catch(error){failure=error;report.status='failed';report.failure=error.stack}
finally{
 await browser?.close();await vite?.close();await writeFile(out+'/result.json',JSON.stringify(report,null,2)+'\n');
}
if(failure)throw failure;
console.log(JSON.stringify({status:report.status,cases:report.cases.length,output:out}));
}
