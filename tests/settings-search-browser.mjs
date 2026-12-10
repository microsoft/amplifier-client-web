// Actual Settings router/editor in Chromium; controlled read-only host responses.
// This qualifies navigation, focus, reflow and draft preservation, not a live host.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createServer,transformWithEsbuild} from 'vite';
import {chromium,expect} from '@playwright/test';
const evidence=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/settings-search';
const fixture=`
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {SettingsExperience} from '/src/settings-experience.jsx';
import {settingsBaseNavigation} from '/src/settings-mobile.js';
import '/src/reference.css';
import '/src/settings-experience.css';
import '/src/settings-mobile.css';
window.calls=[];
function Fixture(){
 const initial=new URLSearchParams(location.search).get('page')||'privacy';
 const [state,setState]=useState({client:{hostInstanceId:'settings-search-fixture'},setup:{providers:[]},
  view:settingsBaseNavigation(initial),settings:{},sessions:[],workspaces:[],attention:{items:[]}});
 window.fixtureState=state;
 const act=async(name,args={})=>{
  window.calls.push({name,args});
  if(name==='view.update'){setState(value=>({...value,view:{...value.view,...args.patch}}));return {accepted:true}};
  if(name==='modelCapacity.read')return {accepted:true,result:{revision:3,maxWaitingCalls:256,waitTimeoutSeconds:60}};
  throw Error('Navigation fixture refuses effects: '+name);
 };
 return <div className="a-overlay a-settings-overlay a-settings-redesign-overlay"><section className="a-dialog wide">
  <SettingsExperience state={state} act={act} dispatch={act}/>
 </section></div>;
}
createRoot(document.getElementById('fixture')).render(<Fixture/>);
`;
let vite,browser,page,phase='start',failure=null,passed=false;
const cases=[],errors=[],blocked=[];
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
  await expect(page.locator('[data-settings-section]')).toHaveCount(6);
  await input.fill('doesnotexist');await expect(page.getByRole('status').filter({hasText:'No matching settings'})).toBeVisible();
  await input.press('Escape');await expect(input).toHaveValue('');await expect(input).toBeFocused();
  await expect(root()).toBeVisible();await expect(page.locator('[data-settings-section]')).toHaveCount(6);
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
   await page.locator('summary').filter({hasText:'Performance & runtime'}).click();
   await expect(page.locator('[data-settings-destination="testing"]')).toBeVisible();
  }
  const box=await root().evaluate(node=>({width:innerWidth,left:node.getBoundingClientRect().left,right:node.getBoundingClientRect().right,overflow:node.scrollWidth>node.clientWidth+1}));
  assert.ok(box.left>=-1&&box.right<=box.width+1&&!box.overflow,JSON.stringify(box));
  cases.push(width+': six groups, empty search, Escape/clear focus, heading/Tab and narrow page selection');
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
  await index();await input.fill('install app');await expect(page.locator('.a-settings-search-result')).toHaveCount(0);
  await expect(root()).not.toContainText('connect to Amplifier');
  await search('Advanced','Advanced');
  const runtime=page.locator('.a-advanced-group').filter({hasText:'Performance & runtime'});
  if(!await runtime.evaluate(node=>node.open))await runtime.locator('summary').click();
  await expect(page.locator('[data-settings-destination="install-app"]')).toHaveCount(0);
  await search('capacity','Model capacity');await expect(field).toHaveValue('17');
  await page.evaluate(()=>{
   window.nativeSettingsState={...window.nativeSettingsState,revision:2,origin:'https://another.invalid'};
   window.dispatchEvent(new Event('amplifier-window-changed'));
  });
  await search('install app','Install app');await expect(root()).toContainText('connect to Amplifier');
  assert.ok((await page.evaluate(()=>window.calls)).every(row=>['view.update','modelCapacity.read'].includes(row.name)));
  cases.push(width+': valid native embedding hides browser installation in search, Advanced and retained content; wrong-origin presentation does not hide it; editor draft survives');
  await page.close();page=null;
 }
 assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);passed=true;
}catch(error){failure=String(error.stack||error);process.exitCode=1;console.error(failure);await capture('failure').catch(()=>{})}
finally{
 await browser?.close();await vite?.close();
 await writeFile(evidence+'/receipt.json',JSON.stringify({passed,phase,failure,cases,errors,blocked,scope:'Mounted production Settings/editor with synthetic read-only host; no live settings changes, provider calls or installed pairing.',cleanup:{browserClosed:true,fixtureServerClosed:true}},null,2)+'\n');
}
