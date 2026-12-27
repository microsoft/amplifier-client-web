// Actual Settings router/editor in Chromium; controlled read-only host responses.
// This qualifies navigation, focus, reflow and draft preservation, not a live host.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createServer,transformWithEsbuild} from 'vite';
import {chromium,expect} from '@playwright/test';
const evidence=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/settings-search';
const fixture=`
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {SettingsExperience} from '/src/settings-experience.jsx';
import {settingsBaseNavigation} from '/src/settings-mobile.js';
import {settingsOpenPatch,settingsPatch} from '/src/settings-navigation.js';
import {createWorkspaceLinkReceiver} from '/src/chat-deep-link.js';
import {bindNativeWindowLayout} from '/src/native-window.js';
import {accepted,capacity,execution,runners} from '/tests/u06-capacity-fixtures.mjs';
import '/src/base.css';
import '/src/reference.css';
import '/src/settings-experience.css';
import '/src/settings-mobile.css';
window.calls=[];
const launchQueue={setConsumer(callback){window.deliverWorkspaceLink=targetURL=>callback({targetURL})}};
function Fixture(){
 const presentation=useRef(null),navigation=useRef(null),[visible,setVisible]=useState(true);
 useLayoutEffect(()=>bindNativeWindowLayout(presentation.current),[]);
 const initial=new URLSearchParams(location.search).get('page')||'privacy';
 const [state,setState]=useState({client:{hostInstanceId:'settings-search-fixture'},setup:{providers:[]},
  view:settingsBaseNavigation(initial),settings:{},sessions:[],workspaces:[],attention:{items:[]}});
 window.fixtureState=state;
 const act=async(name,args={})=>{
  window.calls.push({name,args});
  if(name==='view.update'){setState(value=>({...value,view:{...value.view,...args.patch}}));if(Object.hasOwn(args.patch,'panel'))setVisible(args.patch.panel==='settings');return {accepted:true}};
  if(name==='modelCapacity.read')return {accepted:true,result:{revision:3,maxWaitingCalls:256,waitTimeoutSeconds:60}};
  if(['providers.list','providers.decisionModels','routing.list','modules.diagnostics'].includes(name))return {accepted:true};
  if(name==='testing.capacity.read')return accepted({...capacity(null),runner:{backend:null,description:'No test runner selected.'}});
  if(name==='testing.machine.read')return accepted({supported:false,reason:'Machine resource observation is unavailable in this fixture.'});
  if(name==='testing.runners.read')return accepted(runners());
  if(name==='testing.execution.read')return accepted(execution());
  if(name==='testing.sandbox.read')return accepted({supported:true,package:{compatible:true,version:'0.21.0'},revision:'fixture-config',selected:null,
   operation:{id:'fixture-inspection',state:'completed'},inspection:{stateRoot:'/fixture/sandbox',guestReady:false,engines:[],choices:[
    {id:'fixture-base',baselineId:'prepared-linux-workspace',baselineRevision:1,label:'linux 24.04 arm64',available:true,reasons:[]},
    {id:'fixture-complete',baselineId:'integrated-complete-48d-20261210',baselineRevision:2,label:'linux 24.04 arm64',available:true,reasons:[]},
    {id:'fixture-unavailable',baselineId:'prepared-without-engine',baselineRevision:1,label:'linux 24.04 arm64',available:false,reasons:['A compatible engine is missing.']}
   ]}});
  throw Error('Navigation fixture refuses effects: '+name);
 };
 useEffect(()=>{
  const receiver=createWorkspaceLinkReceiver({location,history,launchQueue});
  return receiver.bind((target,isCurrent)=>{
   if(target.kind!=='settings'||!isCurrent())throw Error('This fixture only opens current Settings links.');
   const patch=target.page==='settings'?settingsOpenPatch(matchMedia('(max-width:959px)').matches):settingsPatch(target.page);
   return act('view.update',{patch});
  });
 },[]);
 return <div ref={presentation}><header className="a-work-header" hidden/>{visible&&<div className="a-overlay a-settings-overlay a-settings-redesign-overlay"><section className="a-dialog wide">
   <button type="button" onClick={()=>navigation.current.close()}>Close Settings fixture</button>
   <SettingsExperience state={state} act={act} dispatch={act} navigationRef={navigation}/>
  </section></div>}</div>;
}
createRoot(document.getElementById('fixture')).render(<Fixture/>);
`;
let vite,browser,page,phase='start',failure=null,passed=false;
const cases=[],errors=[],blocked=[],calls=[];
const readOnlyActions=['view.update','modelCapacity.read','providers.list','providers.decisionModels','routing.list','modules.diagnostics','testing.capacity.read','testing.machine.read','testing.runners.read','testing.execution.read','testing.sandbox.read'];
const root=()=>page.locator('.a-settings-experience');
async function index(){
 if(await root().getAttribute('data-compact')!=='true')return;
 for(let count=0;await root().getAttribute('data-settings-index')!=='true';count++){
  assert.ok(count<5,'bounded ordinary Back to Settings');
  const route=await root().getAttribute('data-settings-route');
  await page.locator('.a-settings-mobile-head>button').click();
  await page.waitForFunction(previous=>document.querySelector('.a-settings-experience').dataset.settingsRoute!==previous,route);
 }
}
async function search(query,title){
 await index();
 await page.getByRole('searchbox',{name:'Find a setting',exact:true}).fill(query);
 await page.locator('.a-settings-search-result').filter({has:page.locator('span', {hasText:title})}).filter({hasText:title}).first().click();
}
async function capture(name){await page.screenshot({path:evidence+'/'+name+'.png',animations:'disabled'})}
try{
 await mkdir(evidence,{recursive:true});
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),
  cacheDir:fileURLToPath(new URL('../output/vite-settings-search',import.meta.url)),
  server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{include:['react','react-dom/client','react/jsx-runtime']},
  plugins:[{name:'settings-search-fixture',resolveId(id){if(id==='/settings-search.jsx')return id},
   async load(id){if(id==='/settings-search.jsx')return (await transformWithEsbuild(fixture,'settings-search.jsx',{loader:'jsx',jsx:'automatic'})).code},
   configureServer(server){server.middlewares.use((req,res,next)=>{
    if(req.url.split('?')[0]!=='/settings-search')return next();
    res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><main id="amp-one"><div id="fixture"></div></main><script type="module" src="/settings-search.jsx"></script>');
   })}
  }]});
 await vite.listen();browser=await chromium.launch({headless:true,args:process.env.CHROMIUM_SINGLE_PROCESS==='1'?['--single-process','--no-zygote']:[]});
 for(const width of [1280,390]){
  page=await browser.newPage({viewport:{width,height:900},hasTouch:width===390,isMobile:width===390});
  page.on('pageerror',error=>errors.push(error.message));
  const base=vite.resolvedUrls.local[0];
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin===new URL(base).origin&&!url.pathname.startsWith('/api/'))return route.continue();
   blocked.push(url.pathname);return route.abort();
  });
  phase=width+' deep-link';await page.goto(base+'settings-search?page=model-capacity');
  const field=page.locator('#model-capacity-max-waiting');
  await expect(field).toHaveValue('256');await field.fill('17');
  const documentIdentity=await page.evaluate(()=>window.settingsDocumentIdentity=crypto.randomUUID());
  await page.evaluate(()=>window.deliverWorkspaceLink(new URL('?settings=privacy',location.href).href));
  await expect(root()).toHaveAttribute('data-settings-page','privacy');
  await page.evaluate(()=>window.deliverWorkspaceLink(new URL('?settings=model-capacity',location.href).href));
  await expect(field).toHaveValue('17');
  assert.equal(await page.evaluate(()=>window.settingsDocumentIdentity),documentIdentity,'warm Settings entry keeps the same mounted document');
  assert.equal(await page.evaluate(()=>new URL(location.href).searchParams.has('settings')),false);
  cases.push(width+': warm native Settings links keep the document and unfinished private editor');
  await search('privacy','Privacy & files');
  await expect(root()).toHaveAttribute('data-settings-page','privacy');
  await expect(field).toBeHidden();
  await expect(page.locator('.a-settings-page-content:not([hidden]) [data-settings-destination="reset"]')).toBeVisible();
  await search('capacity','Model capacity');await expect(field).toHaveValue('17');
  assert.equal(await page.evaluate(()=>JSON.stringify(window.fixtureState).includes('maxWaitingCalls')),false,'unfinished editor value stays out of shared navigation');
  assert.ok((await page.evaluate(()=>window.calls)).every(row=>['view.update','modelCapacity.read'].includes(row.name)),'navigation never saves settings');
  cases.push(width+': nested deep-link, search-away/back and private draft preserved');
  phase=width+' groups/search';await index();
  const input=page.getByRole('searchbox',{name:'Find a setting',exact:true});
  await expect(page.locator('[data-settings-section]')).toHaveCount(7);
  await input.fill('doesnotexist');await expect(page.getByRole('status').filter({hasText:'No matching settings'})).toBeVisible();
  await input.press('Escape');await expect(input).toHaveValue('');await expect(input).toBeFocused();
  await expect(root()).toBeVisible();await expect(page.locator('[data-settings-section]')).toHaveCount(7);
  await input.fill('reset preferences');await expect(page.locator('.a-settings-search-result')).toHaveCount(1);
  await expect(page.locator('.a-settings-search-result')).toContainText('Reset');
  await page.getByRole('button',{name:'Clear search',exact:true}).click();await expect(input).toBeFocused();
  await capture('settings-'+width);
  phase=width+' nested keyboard';
  await search('capacity','Model capacity');await expect(field).toHaveValue('17');
  const heading=width===390?page.locator('.a-settings-mobile-head h3'):page.locator('.a-settings-page-heading h3');
  await expect(heading).toBeFocused();await page.keyboard.press('Tab');
  assert.ok(await root().evaluate(node=>node.contains(document.activeElement)),'next Tab stays in Settings');
  if(width===390){
   await expect(page.getByRole('combobox',{name:'Settings page',exact:true})).toHaveValue('advanced');
   await page.getByRole('combobox',{name:'Settings page',exact:true}).selectOption('advanced');
   await expect(root()).toHaveAttribute('data-settings-page','advanced');
   const dev=page.locator('.a-advanced-group').filter({hasText:'Development & agents'});
   if(!await dev.evaluate(node=>node.open))await dev.locator('summary').click();
   await expect(dev.locator('[data-settings-destination="testing"]')).toHaveCount(1);
  }
  const box=await root().evaluate(node=>({width:innerWidth,left:node.getBoundingClientRect().left,right:node.getBoundingClientRect().right,overflow:node.scrollWidth>node.clientWidth+1}));
  assert.ok(box.left>=-1&&box.right<=box.width+1&&!box.overflow,JSON.stringify(box));
  cases.push(width+': seven groups, empty search, Escape/clear focus, heading/Tab and narrow page selection');
  phase=width+' Environments via Advanced';await index();
  await page.locator('[data-settings-section="connected-apps"]').click();
  if(width===390){
   await page.getByRole('combobox',{name:'Settings page',exact:true}).selectOption('advanced');
  }else{
   const nav=page.getByRole('navigation',{name:'Connected apps pages',exact:true});
   await expect(nav.getByRole('button',{name:'Environments',exact:true})).toHaveCount(0);
   await nav.getByRole('button',{name:'Advanced',exact:true}).click();
  }
  const devGroup=page.locator('.a-advanced-group').filter({hasText:'Development & agents'});
  if(!await devGroup.evaluate(node=>node.open))await devGroup.locator('summary').click();
  await devGroup.locator('[data-settings-destination="testing"]').click();
  await expect(root()).toHaveAttribute('data-settings-page','testing');
  if(width===390)await expect(page.getByRole('combobox',{name:'Settings page',exact:true})).toHaveValue('advanced');
  await expect(heading).toBeFocused();await page.keyboard.press('Tab');
  assert.ok(await root().evaluate(node=>node.contains(document.activeElement)),'next Tab from Environments stays in Settings');
  await expect(page.locator('.a-settings-scope-note')).toContainText('Across workspaces on this Amplifier installation');
  const sandbox=page.getByRole('region',{name:'Sandbox setup',exact:true});
  for(const label of ['Use prepared-linux-workspace · revision 1','Use integrated-complete-48d-20261210 · revision 2'])await expect(sandbox.getByRole('button',{name:label,exact:true})).toBeEnabled();
  await expect(sandbox.getByRole('button',{name:'Use prepared-without-engine · revision 1',exact:true})).toBeDisabled();
  await expect(sandbox).toContainText('A compatible engine is missing.');
  await expect(sandbox).toContainText('Applies to new environments.');
  const imageLayout=await sandbox.evaluate(node=>({width:innerWidth,left:node.getBoundingClientRect().left,right:node.getBoundingClientRect().right,overflow:node.scrollWidth>node.clientWidth+1,
   controls:[...node.querySelectorAll('button')].filter(button=>button.textContent.startsWith('Use ')).map(button=>({left:button.getBoundingClientRect().left,right:button.getBoundingClientRect().right,overflow:button.scrollWidth>button.clientWidth+1}))}));
  assert.ok(imageLayout.left>=-1&&imageLayout.right<=imageLayout.width+1&&!imageLayout.overflow&&imageLayout.controls.every(button=>button.left>=-1&&button.right<=imageLayout.width+1&&!button.overflow),JSON.stringify(imageLayout));
  await capture('environments-'+width);
  await search('privacy','Privacy & files');await search('Sandbox','Environments');
  await expect(root()).toHaveAttribute('data-settings-page','testing');
  assert.equal((await page.evaluate(()=>window.calls)).filter(row=>row.name==='testing.sandbox.read').length,1,'the retained page needs no repeated availability check');
  assert.deepEqual((await page.evaluate(()=>window.calls)).filter(row=>!readOnlyActions.includes(row.name)),[],'opening and searching Environments cannot select an image or start work');
  cases.push(width+': direct Environments, existing scope, Sandbox search, distinct same-OS images, unavailable choice, focus and contained image labels; read-only navigation');
  phase=width+' native install guidance';
  await search('install app','Install app');
  await expect(root()).toHaveAttribute('data-settings-page','install-app');
  await expect(root()).toContainText('connect to Amplifier');
  await search('capacity','Model capacity');await expect(field).toHaveValue('17');
  await page.evaluate(()=>{
   window.nativeSettingsState={version:1,revision:1,origin:location.origin,visible:false,rect:null,scale:1,computerName:'This computer'};
   window.amplifierWindow={version:1,getState:()=>window.nativeSettingsState,postMessage:()=>{throw Error('Navigation must not send a native command')}};
   window.dispatchEvent(new Event('amplifier-window-changed'));
  });
  await index();await input.fill('install app');await expect(page.locator('.a-settings-search-result').filter({hasText:'Install app'})).toHaveCount(0);
  await expect(root()).not.toContainText('connect to Amplifier');
  await search('Advanced','Advanced');
  const devAgents=page.locator('.a-advanced-group').filter({hasText:'Development & agents'});
  if(!await devAgents.evaluate(node=>node.open))await devAgents.locator('summary').click();
  await expect(page.locator('[data-settings-destination="install-app"]')).toHaveCount(0);
  await search('capacity','Model capacity');await expect(field).toHaveValue('17');
  await page.evaluate(()=>{
   window.nativeSettingsState={...window.nativeSettingsState,revision:2,origin:'https://another.invalid'};
   window.dispatchEvent(new Event('amplifier-window-changed'));
  });
  await search('install app','Install app');await expect(root()).toContainText('connect to Amplifier');
  assert.ok((await page.evaluate(()=>window.calls)).every(row=>readOnlyActions.includes(row.name)));
  cases.push(width+': valid native embedding hides browser installation in search, Advanced and retained content; wrong-origin presentation does not hide it; editor draft survives');
  phase=width+' native Settings presentation';
  await page.evaluate(()=>window.deliverWorkspaceLink(new URL('?settings=model-capacity',location.href).href));
  await expect(field).toHaveValue('17');
  await page.evaluate(()=>window.deliverWorkspaceLink(new URL('?settings=ai-connections',location.href).href));
  await expect(root()).toHaveAttribute('data-settings-page','ai-connections');
  await page.evaluate(()=>{
   window.settingsLayouts=[];
   window.nativeSettingsState={version:2,revision:3,origin:location.origin,visible:false,rect:null,scale:1,computerName:'This computer'};
   window.amplifierWindow={version:2,getState:()=>window.nativeSettingsState,postMessage:message=>window.settingsLayouts.push(message)};
   window.dispatchEvent(new Event('amplifier-window-changed'));
  });
  const shownSettings=()=>page.evaluate(()=>window.settingsLayouts.at(-1)?.settings);
  await expect.poll(shownSettings).toEqual({group:'ai'});
  await page.evaluate(()=>window.deliverWorkspaceLink(new URL('?settings=privacy',location.href).href));
  await expect.poll(shownSettings).toEqual({group:'privacy'});
  await page.evaluate(()=>window.deliverWorkspaceLink(new URL('?settings=ai-connections',location.href).href));
  await expect.poll(shownSettings).toEqual({group:'ai'});
  if(width===390){await index();await expect.poll(shownSettings).toEqual({group:null});await page.evaluate(()=>window.deliverWorkspaceLink(new URL('?settings=ai-connections',location.href).href));await expect.poll(shownSettings).toEqual({group:'ai'})}
  await page.getByRole('button',{name:'Close Settings fixture',exact:true}).click();
  await expect(page.getByRole('alertdialog',{name:'Unsaved settings changes'})).toBeVisible();
  await page.getByRole('button',{name:'Keep settings open',exact:true}).click();
  await expect.poll(shownSettings).toEqual({group:'ai'});
  await page.evaluate(()=>window.deliverWorkspaceLink(new URL('?settings=model-capacity',location.href).href));
  await expect(field).toHaveValue('17');
  await field.fill('256');
  await page.getByRole('button',{name:'Close Settings fixture',exact:true}).click();
  await expect(root()).toHaveCount(0);await expect.poll(shownSettings).toBe(null);
  await page.evaluate(()=>window.deliverWorkspaceLink(new URL('?settings=privacy',location.href).href));
  await expect.poll(shownSettings).toEqual({group:'privacy'});
  const layouts=await page.evaluate(()=>window.settingsLayouts);
  assert.ok(layouts.length>=4);
  for(const layout of layouts){
   assert.deepEqual(Object.keys(layout).sort(),['background','dragRegions','revision','settings','type','version','viewport']);
   assert.equal(layout.version,2);assert.equal(layout.type,'layout');
   if(layout.settings!==null)assert.deepEqual(Object.keys(layout.settings),['group']);
  }
  assert.ok((await page.evaluate(()=>window.calls)).every(row=>readOnlyActions.includes(row.name)));
  cases.push(width+': v2 presentation follows actual mounted group/index/guarded close/reopen; unfinished editor retained across groups and declined close; exact presentation-only keys');
  calls.push({width,actions:await page.evaluate(()=>window.calls)});
  await page.close();page=null;
 }
 assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);passed=true;
}catch(error){failure=String(error.stack||error);process.exitCode=1;console.error(failure);await capture('failure').catch(()=>{});if(page)calls.push({phase,actions:await page.evaluate(()=>window.calls).catch(()=>null)})}
finally{
 await browser?.close();await vite?.close();
 await writeFile(evidence+'/receipt.json',JSON.stringify({passed,phase,failure,cases,errors,blocked,calls,scope:'Mounted production Settings/editor with synthetic read-only host; no live settings changes, provider calls or installed pairing.',cleanup:{browserClosed:true,fixtureServerClosed:true}},null,2)+'\n');
}
