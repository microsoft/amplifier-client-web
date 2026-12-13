// Mounted production Settings, native metadata/actions simulated. No service,
// accounts, credentials, devices or installers are changed by this fixture.
import assert from 'node:assert/strict';
import {createServer,transformWithEsbuild} from 'vite';
import {chromium,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),out=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/native-settings';
const fixture=`import React,{useState,useRef,useLayoutEffect} from 'react';import{createRoot}from'react-dom/client';import{SettingsExperience}from'/src/settings-experience.jsx';import{settingsPatch}from'/src/settings-navigation.js';import{bindWindowControlsOverlay}from'/src/window-controls-overlay.js';import'/src/window-controls-overlay.css';import'/src/base.css';import'/src/reference.css';import'/src/settings-experience.css';import'/src/settings-mobile.css';
function Fixture(){const root=useRef();useLayoutEffect(()=>bindWindowControlsOverlay(root.current),[]);const[view,setView]=useState(settingsPatch('computers'));const act=async(name,args={})=>{if(name==='view.update'){setView(v=>({...v,...args.patch}));return{accepted:true}};if(name==='computers.list')return{accepted:true,result:{sessionId:null,devices:[{id:'reach-other',name:'Build PC',state:'offline',accessMode:'none',canManage:false}]}};return{accepted:true,result:{}}};return <main ref={root} id="amp-one" style={{'--a-accent':'#7040aa'}}><div className="a-overlay a-settings-overlay a-settings-redesign-overlay"><section className="a-dialog wide"><div className="a-dialog-head"><h2>Settings</h2></div><SettingsExperience state={{view,client:{hostInstanceId:'host',historyScope:'account',id:'view'},settings:{},setup:{providers:[]},attention:{items:[]}}} act={act} suggestionsSupported={false}/></section></div></main>};createRoot(document.getElementById('root')).render(<Fixture/>);`;
const initial={version:1,revision:3,platform:'macos',deviceName:'This Mac',appVersion:'0.1.25',preferences:{openAtLogin:false,tempoEnabled:true,notificationsEnabled:true,includeAllChats:false,tempoOngoingWork:true,tempoGroupByComputer:true,tempoComputerHeadings:true,tempoNoticeVisibility:'visible',tempoShape:'relay',tempoPalette:'blue',tempoFinish:'clear'},connections:[{id:'local',name:'This Mac',status:'ready',isDefault:true}],currentConnectionId:'local',connectedHost:{id:'host',name:'This Mac',isLocal:true,available:false},localService:{state:'stopped',summary:'Stopped',canStart:true,canStop:false,canRestart:false,canRepair:true,canReset:true,canRemoveHost:true},updates:{summary:'Desktop app is up to date',canCheck:true,canUpdate:false,automatic:true},canRemoveApp:true};
let vite,browser,page;const errors=[],requests=[],cases=[];let failure;
try{
 await mkdir(out,{recursive:true});
 vite=await createServer({configFile:false,root,server:{host:'127.0.0.1',port:0,hmr:false},plugins:[{name:'settings-fixture',resolveId:id=>id==='/settings-fixture.jsx'?id:null,async load(id){if(id==='/settings-fixture.jsx')return(await transformWithEsbuild(fixture,'settings-fixture.jsx',{loader:'jsx',jsx:'automatic'})).code},configureServer(server){server.middlewares.use((req,res,next)=>{if(req.url!=='/settings-fixture')return next();res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div><script type="module" src="/settings-fixture.jsx"></script>')})}}]});await vite.listen();
 browser=await chromium.launch({headless:true});page=await browser.newPage({viewport:{width:1120,height:800}});page.on('pageerror',e=>errors.push(e.message));page.on('request',request=>{if(new URL(request.url()).pathname.startsWith('/api'))requests.push(request.url())});
 await page.addInitScript(initial=>{
  window.nativeState=structuredClone(initial);window.nativeCalls=[];
  window.amplifierSettings={version:1,read:async()=>structuredClone(window.nativeState),perform:async(action,args)=>{if(args.revision!==window.nativeState.revision)throw Error('stale');window.nativeCalls.push({action,args});if(action==='preference')window.nativeState.preferences[args.key]=args.value;else if(action==='service-start')window.nativeState.localService={...window.nativeState.localService,state:'running',summary:'Running',canStart:false,canStop:true,canRestart:true};window.nativeState.revision++;return structuredClone(window.nativeState)}};
 },initial);
 const base=vite.resolvedUrls.local[0];await page.goto(base+'native-settings.html?settings=general');
 const nav=page.getByRole('navigation',{name:'Settings sections'});
 await expect(nav.getByRole('button')).toHaveCount(6);await expect(page.getByRole('checkbox',{name:'Open Amplifier at sign-in'})).toBeVisible();
 assert.equal(await page.evaluate(()=>window.nativeCalls.length),0,'Opening Settings performs no operation');
 await page.getByRole('checkbox',{name:'Open Amplifier at sign-in'}).check();await expect.poll(()=>page.evaluate(()=>window.nativeState.preferences.openAtLogin)).toBe(true);
 await nav.getByRole('button',{name:'Appearance & notifications',exact:true}).click();
 await expect(page.getByRole('button',{name:'Companion',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Companion',exact:true}).click();
 await expect(page.getByRole('checkbox',{name:'Show Desktop Companion',exact:true})).toBeVisible();
 await page.getByRole('radio',{name:'D20',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>window.nativeState.preferences.tempoShape)).toBe('d20');cases.push('Offline shared renderer edits exact native preferences in the dedicated Companion studio tab');
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('amplifier-settings-navigate',{detail:{group:'computers'}})));
 await expect(page.getByRole('heading',{name:'Chats & work',exact:true})).toBeVisible();await expect(page.getByText('Current workspace · Opens by default')).toBeVisible();
 await page.getByText('Connection options',{exact:true}).click();await page.getByRole('button',{name:'Edit connection…'}).click();
 assert.deepEqual(await page.evaluate(()=>Object.keys(window.nativeCalls.at(-1).args).sort()),['id','revision']);cases.push('Native connection edit carries identity only; no address, token or second form');
 await nav.getByRole('button',{name:'Updates & repair',exact:true}).click();await expect(page.getByRole('button',{name:'Check for updates',exact:true})).toHaveCount(1);
 await expect(page.getByRole('checkbox',{name:'Check for desktop app updates automatically'})).toBeHidden();cases.push('Offline update status keeps actual desktop check policy in Details');
 await page.evaluate(()=>{window.nativeState.updates.automatic=null;window.nativeState.currentConnectionId=null;window.dispatchEvent(new Event('amplifier-settings-changed'))});await expect(page.getByText('Desktop update details',{exact:true})).toHaveCount(0);await nav.getByRole('button',{name:'Privacy & data',exact:true}).click();await expect(page.getByRole('button',{name:'Manage connected apps…'})).toHaveCount(0);cases.push('Unavailable updater and absent workspace expose no unusable local control');
 const navigate=group=>page.evaluate(group=>window.dispatchEvent(new CustomEvent('amplifier-settings-navigate',{detail:{group}})),group);
 const button=name=>page.getByRole('button',{name,exact:true});
 await page.evaluate(()=>{
  const s=window.nativeState;s.platform='linux';s.deviceName='This computer';s.currentConnectionId='local';
  s.preferences={openAtLogin:true};s.canRemoveApp=false;s.localService.canReset=false;s.localService.canRemoveHost=false;s.localService.setupLabel='Check setup';s.localService.canSetupCertificate=true;
  s.updates={summary:'Reopen Amplifier to finish',canFinish:true,canRefresh:true};
  window.dispatchEvent(new Event('amplifier-settings-changed'));
 });
 await navigate('computers');await expect(button('Check setup')).toBeVisible();
 await page.getByText('Connection options',{exact:true}).click();
 for(const label of ['Connect Desktop Companion…','Disconnect','Manage connected apps…'])await expect(button(label)).toHaveCount(0);
 await button('Set up secure connection…').click();
 await expect.poll(()=>page.evaluate(()=>window.nativeCalls.at(-1).action)).toBe('certificate-setup');
 await navigate('updates');await button('Refresh status').click();await button('Reopen to finish').click();
 assert.deepEqual(await page.evaluate(()=>window.nativeCalls.slice(-2).map(c=>c.action)),['update-check','update-install']);
 await navigate('privacy');await expect(page.getByText('Reset or remove',{exact:true})).toHaveCount(0);
 cases.push('Linux exposes available setup and update actions without unused Mac controls');
 await page.evaluate(()=>{
  const s=window.nativeState;s.platform='windows';s.preferences.tempoNoticeSize='compact';
  Object.assign(s.connections[0],{tempoPaired:true,tempoPaused:true,canDisconnect:true,canTempo:false});
  window.dispatchEvent(new Event('amplifier-settings-changed'));
 });
 await navigate('computers');await page.getByText('Connection options',{exact:true}).click();
 await button('Resume Desktop Companion').click();await expect(button('Disconnect')).toHaveCount(0);
 assert.equal(await page.evaluate(()=>window.nativeCalls.at(-1).action),'connection-disconnect');
 await navigate('companion');
 await page.getByRole('radiogroup',{name:'Notice size'}).getByRole('radio',{name:'Large',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>window.nativeState.preferences.tempoNoticeSize)).toBe('large');
 cases.push('Windows separates Desktop Companion pause from opening a workspace and offers notification sizing');
 assert.deepEqual(requests,[],'Offline Settings performs no host/API reads');await page.screenshot({path:out+'/offline-updates.png'});
 await page.goto(new URL('../dist/native-settings.html?settings=general',import.meta.url).href);await expect(page.getByRole('checkbox',{name:'Open Amplifier at sign-in'})).toBeVisible();
 await page.getByRole('checkbox',{name:'Open Amplifier at sign-in'}).check();await expect.poll(()=>page.evaluate(()=>window.nativeState.preferences.openAtLogin)).toBe(true);
 await expect(nav.getByRole('button')).toHaveCount(6);assert.deepEqual(requests,[]);cases.push('Built file entry renders the shared Settings and dispatches its native action without a web server');await page.screenshot({path:out+'/offline-file-settings.png'});
 await page.goto(base+'settings-fixture');await expect(page.locator('.a-settings-overlay')).toBeVisible();await expect(page.getByRole('heading',{name:'Chats & work',exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Build PC',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Linked instances',exact:true})).toHaveCount(0);
 const geometry=await page.locator('.a-dialog').boundingBox();assert.equal(geometry.x,16);assert.equal(geometry.y,16);assert.equal(geometry.width,1088);assert.equal(geometry.height,768);
 assert.equal(await page.locator('#amp-one').evaluate(node=>getComputedStyle(node).getPropertyValue('--a-accent').trim()),'#7040aa');
 cases.push('Online native settings share the wide browser modal, inherit the selected theme and keep unrelated computer identities separate');await page.screenshot({path:out+'/online-computers.png'});
 await page.getByRole('button',{name:'Appearance & notifications',exact:true}).click();
 await expect(page.getByRole('button',{name:'Notifications',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Companion',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Companion',exact:true}).click();
 await expect(page.getByRole('checkbox',{name:'Show Desktop Companion',exact:true})).toBeVisible();
 await page.getByRole('radio',{name:'Smoked Dark',exact:true}).click();
 await page.getByRole('radio',{name:'Purple & blue color',exact:true}).click();
 await page.getByRole('radio',{name:'Clippy',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>({finish:window.nativeState.preferences.tempoFinish,palette:window.nativeState.preferences.tempoPalette,shape:window.nativeState.preferences.tempoShape}))).toEqual({finish:'dark',palette:'purple-blue',shape:'clippy'});
 await page.locator('.a-settings-content').evaluate(el=>{el.scrollTop=0});
 await page.screenshot({path:out+'/online-companion-studio.png'});
 cases.push('Online Desktop Companion tab exposes live visual studio for finish, palette and crystal sculptures');
 await page.getByRole('button',{name:'Computers & connections',exact:true}).click();
 // Native controls do not choose a different Settings layout. The ordinary
 // breakpoint owns a wide modal or a compact full-height page in both clients.
 await page.evaluate(()=>{
  window.amplifierWindow={version:1,getState:()=>({version:1,revision:1,origin:location.origin,visible:true,
   rect:{x:80,y:0,width:innerWidth-180,height:32},scale:1,computerName:'This Mac'}),postMessage:()=>{}};
  window.dispatchEvent(new Event('amplifier-window-changed'));
 });
 await expect(page.locator('#amp-one')).toHaveAttribute('data-window-controls-overlay','true');
 for(const viewport of [{width:1728,height:1052},{width:1120,height:800},{width:960,height:800},{width:959,height:800},{width:940,height:520},{width:430,height:850}]){
  await page.setViewportSize(viewport);
  await expect(page.locator('.a-settings-experience')).toHaveAttribute('data-compact',String(viewport.width<960));
  if(viewport.width<960)await expect.poll(()=>page.locator('.a-settings-overlay').evaluate(node=>node.style.getPropertyValue('--a-settings-viewport-height'))).toBe(viewport.height+'px');
  const layout=await page.evaluate(()=>{
   const box=selector=>{const {x,y,width,height,bottom}=document.querySelector(selector).getBoundingClientRect();return{x,y,width,height,bottom}};
   return {viewport:{width:innerWidth,height:innerHeight},dialog:box('.a-dialog'),content:box('.a-settings-content'),sidebar:box('.a-settings-sidebar')};
  });
  await writeFile(out+'/native-geometry-'+viewport.width+'.json',JSON.stringify(layout,null,2)+'\n');
  await page.screenshot({path:out+'/native-settings-'+viewport.width+'.png'});
  if(viewport.width>=960){
   assert.ok(layout.dialog.y>=48,'Wide Settings retains a margin below the native titlebar');
   assert.ok(layout.dialog.x>=16&&layout.dialog.width<=1120,'Wide Settings remains a centered modal');
   assert.ok(layout.dialog.bottom<=viewport.height-16,'Wide Settings retains its lower modal margin');
   assert.ok(Math.abs(layout.content.bottom-layout.dialog.bottom)<=1,'The content scrollport reaches the modal border');
   assert.ok(Math.abs(layout.sidebar.bottom-layout.dialog.bottom)<=1,'The sidebar reaches the modal border');
  }else{
   assert.equal(layout.dialog.y,32,'Compact Settings stays below the native titlebar');
   assert.equal(layout.dialog.bottom,viewport.height,'Compact Settings reaches the bottom without a modal margin');
   assert.equal(layout.content.bottom,viewport.height,'The compact content scrollport fills the available height');
  }
 }
 cases.push('Native Settings uses the existing modal at 960px and above, and fills the available height below it');
 await page.setViewportSize({width:1120,height:800});
 const floating=await page.evaluate(()=>{
  const overlay=document.createElement('div');overlay.className='a-overlay';
  const dialog=document.createElement('section');dialog.className='a-dialog wide';overlay.append(dialog);
  document.getElementById('amp-one').append(overlay);
  const maxHeight=getComputedStyle(dialog).maxHeight;overlay.remove();return maxHeight;
 });
 assert.equal(floating,'728px','Unrelated floating dialogs retain their titlebar clearance and 40px margin');

 await page.setViewportSize({width:430,height:850});await expect(page.locator('.a-settings-experience')).toHaveAttribute('data-compact','true');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Compact Settings stays inside the viewport');cases.push('Compact shared layout has no horizontal overflow');
 const plain=await browser.newPage({viewport:{width:1120,height:800}});await plain.goto(base+'settings-fixture');await expect(plain.getByRole('heading',{name:'Chats & work'})).toHaveCount(0);
 await plain.getByRole('button',{name:'Appearance & notifications',exact:true}).click();
 await expect(plain.getByRole('button',{name:'Notifications',exact:true})).toBeVisible();
 await expect(plain.getByRole('button',{name:'Companion',exact:true})).toHaveCount(0);
 const modal=await plain.locator('.a-dialog').boundingBox();assert.equal(modal.y,16);assert.equal(modal.height,768);
 await plain.close();cases.push('Ordinary browser has no native controls, Companion tab or full-window override');
 assert.deepEqual(errors,[]);
}catch(error){failure=error.stack;throw error}finally{await browser?.close();await vite?.close();await writeFile(out+'/result.json',JSON.stringify({passed:!failure,cases,errors,requests,failure,scope:'Synthetic native adapter and host; no installed app/service/device effects',cleanup:{browserClosed:true,serverClosed:true}},null,2)+'\n')}
