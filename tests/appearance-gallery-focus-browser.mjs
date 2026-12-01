// Real Settings and Appearance components, inert preference receipts, loopback only.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';

const fixture=`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="fixture"></div><script type="module" src="/appearance-focus-fixture.jsx"></script></body></html>`;
const scene=`
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {SettingsExperience} from '/src/settings-experience.jsx';
import {AppearanceSettings} from '/src/appearance-settings.jsx';
import {settingsIndexPatch} from '/src/settings-mobile.js';
import '/src/base.css';
import '/src/reference.css';
import '/src/settings-experience.css';
import '/src/settings-mobile.css';
import '/src/setup-journey.css';
const scheme=new URL(location.href).searchParams.get('scheme');
const namespace='amplifier.appearance.v2:'+'a'.repeat(32),generation='fixture';
const items=['Amplifier','Atelier','Graphite'].map((name,index)=>({
 id:'builtin:'+['default','atelier','graphite'][index],source:'builtin',name,css:'',fingerprint:String(index+1).repeat(64),available:true,
}));
const values={scheme,appearanceId:items[0].id};
window.fixtureActions=[];
function Scene(){
 const [view,setView]=useState(settingsIndexPatch),[open,setOpen]=useState(false),[profile,setProfile]=useState({scope:'shared',revision:1});
 const act=async(action,args={})=>{
  window.fixtureActions.push({action,args});
  if(action==='view.update'){setView(v=>({...v,...args.patch}));return {accepted:true};}
  if(action==='theme.list')return {accepted:true,result:{items,errors:[]}};
  if(action==='theme.read')return {accepted:true,result:items.find(item=>item.id===args.id)};
  if(['modules.diagnostics','providers.list','providers.decisionModels','routing.list'].includes(action))return {accepted:true,result:{}};
  throw Error('Unexpected fixture action: '+action);
 };
 const appearance={namespace,generation,activeScope:profile.scope,effective:values,renderedPreferences:values,theme:items[0],
  shared:{revision:1,values},local:{revision:profile.revision,storageVersion:'fixture-'+profile.revision,values}};
 const select=async(scope,args)=>{
  window.fixtureActions.push({action:'fixture.profile',args:{scope,...args}});
  const revision=profile.revision+1;setProfile({scope,revision});
  return {accepted:true,result:{namespace,generation,revision,storageVersion:'fixture-'+revision}};
 };
 const state={view,appearance,client:{id:'fixture',hostInstanceId:'appearance-focus-'+scheme},setup:{providers:[]}};
 return <div id="amp-one" className="a-chat-shell a-approachable-shell" data-theme-scheme={scheme}>
  <button type="button" onClick={()=>setOpen(true)}>Settings</button>
  {open&&<div className="a-overlay a-settings-overlay a-settings-redesign-overlay"><section className="a-dialog wide" role="dialog" aria-label="Settings"><header className="a-dialog-head"><h2>Settings</h2></header>
   <SettingsExperience state={state} act={act} dispatch={act} open close={()=>setOpen(false)} appearance={<AppearanceSettings state={state} act={act} onPreferenceSelect={select}/>}/>
  </section></div>}
 </div>;
}
createRoot(document.getElementById('fixture')).render(<Scene/>);
`;

const out=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/appearance-gallery-focus';
const cells=[],errors=[];
async function scrollPosition(settings){
 return settings.evaluate(root=>{
  const content=root.querySelector('.a-settings-content'),outer=getComputedStyle(content).overflowY==='visible';
  const owner=outer?root:content;
  return {owner:outer?'outer':'inner',top:owner.scrollTop,otherTop:(outer?content:root).scrollTop};
 });
}
async function visibleHeaderButton(button){
 await expect(button).toBeVisible();
 await expect.poll(()=>button.evaluate(node=>{
  const r=node.getBoundingClientRect();
  return r.top>=0&&r.bottom<=innerHeight&&node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
 })).toBe(true);
}
let vite,browser;
try{
 await mkdir(out,{recursive:true});
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),server:{host:'127.0.0.1',port:0,hmr:false},
  optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime']},plugins:[{name:'appearance-focus-fixture',
   resolveId(id){if(id==='/appearance-focus-fixture.jsx')return id},
   load(id){if(id==='/appearance-focus-fixture.jsx')return scene},
   configureServer(server){server.middlewares.use('/appearance-focus',async(_req,res)=>{
    res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml('/appearance-focus',fixture));
   });},
  }]});
 await vite.listen();
 browser=await chromium.launch({headless:true});
 for(const [width,height,scheme,enlarged] of [
  ...[600,755,844].flatMap(height=>['light','dark'].map(scheme=>[320,height,scheme,true])),
  [320,360,'light',true],[320,420,'light',true],[320,421,'light',true],
  [320,600,'light',false],[390,844,'dark',false],[1440,900,'light',false],
 ]){
  const page=await browser.newPage({viewport:{width,height}});
  page.setDefaultTimeout(4000);
  page.on('pageerror',error=>errors.push(error.message));
  const origin=vite.resolvedUrls.local[0];
  await page.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
  const row={width,height,scheme,enlarged};cells.push(row);
  try{
   await page.goto(`${origin}appearance-focus?scheme=${scheme}`);
   await page.getByRole('button',{name:'Settings',exact:true}).click();
   const settings=page.locator('.a-settings-experience');
   await settings.locator('[data-settings-section="appearance"]').click();
   await expect(settings).toHaveAttribute('data-settings-page','appearance');
   const profile=page.getByRole('button',{name:'This browser',exact:true});
   await profile.click();await expect(profile).toHaveAttribute('aria-pressed','true');
   const radio=page.getByRole('radiogroup',{name:'Available appearances',exact:true}).getByRole('radio',{name:'Amplifier',exact:true});
   await expect(radio).toBeChecked();
   if(enlarged)row.treatment=await settings.evaluate(settings=>{
    const entries=[...settings.querySelectorAll('*')].filter(e=>
     e instanceof HTMLElement&&e.getClientRects().length&&!e.closest('[hidden],[contenteditable],input,textarea,.a-appearance-thumbnail,option')&&
     (e.matches('p,select')||[...e.childNodes].some(n=>n.nodeType===Node.TEXT_NODE&&n.nodeValue.trim())));
    const values=entries.map(e=>[e,parseFloat(getComputedStyle(e).fontSize)]);
    for(const [e,size] of values){
     e.style.setProperty('font-size',`${2*size}px`,'important');e.style.setProperty('line-height','1.5','important');
     e.style.setProperty('letter-spacing','.12em','important');e.style.setProperty('word-spacing','.16em','important');
     if(e.matches('p'))e.style.setProperty('margin-block-end','2em','important');
    }
    const name=settings.querySelector('[data-appearance-card="builtin:default"] strong');
    return {original:values.find(([e])=>e===name)[1],applied:parseFloat(getComputedStyle(name).fontSize)};
   });
   if(enlarged)assert.equal(row.treatment.applied,2*row.treatment.original);
   // Start on the visible profile button; only actual Tab reaches the radio.
   await profile.click();
   row.tabs=[];
   for(let i=0;i<10;i++){
    await page.keyboard.press('Tab');
    const step=await page.evaluate(()=>({label:document.activeElement.getAttribute('aria-label'),value:document.activeElement.value}));
    row.tabs.push(step);
    if(step.value==='builtin:default')break;
   }
   await expect(radio).toBeFocused();
   row.geometry=await radio.evaluate(async input=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const card=input.closest('label'),r=card.getBoundingClientRect(),style=getComputedStyle(card);
    const clip={left:0,top:0,right:innerWidth,bottom:innerHeight};
    for(let node=card.parentElement;node;node=node.parentElement){
     const s=getComputedStyle(node),b=node.getBoundingClientRect();
     const left=b.left+node.clientLeft,top=b.top+node.clientTop;
     if(s.overflowX!=='visible'){clip.left=Math.max(clip.left,left);clip.right=Math.min(clip.right,left+node.clientWidth);}
     if(s.overflowY!=='visible'){clip.top=Math.max(clip.top,top);clip.bottom=Math.min(clip.bottom,top+node.clientHeight);}
    }
    const ring=Math.max(0,parseFloat(style.outlineWidth)+parseFloat(style.outlineOffset));
    const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
    const header=card.closest('.a-settings-experience').querySelector('.a-settings-mobile-head');
    return {card:r.toJSON(),clip,ring,outline:style.outlineStyle,focus:input.matches(':focus-visible'),hit:card.contains(hit),
     header:header.clientHeight,title:header.querySelector('h3').getBoundingClientRect().toJSON(),
     full:r.left-ring>=clip.left-1&&r.right+ring<=clip.right+1&&r.top-ring>=clip.top-1&&r.bottom+ring<=clip.bottom+1,
     documentWidth:document.documentElement.scrollWidth};
   });
   assert.ok(row.geometry.focus&&row.geometry.outline!=='none'&&row.geometry.hit&&row.geometry.full,JSON.stringify(row.geometry));
   assert.ok(row.geometry.documentWidth<=width);
   await page.keyboard.press('Tab');
   await expect(page.getByRole('button',{name:'Restore neutral appearance',exact:true})).toBeFocused();
   await page.keyboard.press('Shift+Tab');await expect(radio).toBeFocused();await expect(radio).toBeChecked();
   if(height===420||height===421){
    const back=settings.getByRole('button',{name:'Back to Settings',exact:true});
    const close=settings.getByRole('button',{name:'Close settings',exact:true});
    await page.mouse.move(width/2,height-50);
    const from=await scrollPosition(settings);
    await page.mouse.wheel(0,237);
    await expect.poll(async()=>(await scrollPosition(settings)).top).toBeGreaterThan(from.top+100);
    const before=await scrollPosition(settings);
    row.history={before};
    assert.equal(before.owner,height===420?'outer':'inner');
    assert.equal(before.otherTop,0);
    await page.goBack();
    await expect(settings).toHaveAttribute('data-settings-route','index');
    await visibleHeaderButton(close);
    await page.goForward();
    await expect(settings).toHaveAttribute('data-settings-route','appearance');
    await expect.poll(async()=>{
     row.history.forward=await scrollPosition(settings);
     return row.history.forward;
    },{message:'Forward must restore the visible scroll owner'}).toEqual(before);
    await page.mouse.wheel(0,-3000);
    await expect.poll(async()=>(await scrollPosition(settings)).top).toBe(0);
    await visibleHeaderButton(back);await visibleHeaderButton(close);
    await back.click();await expect(settings).toHaveAttribute('data-settings-route','index');
    await visibleHeaderButton(close);await close.click();await expect(settings).toHaveCount(0);
   }
   const actions=await page.evaluate(()=>window.fixtureActions);
   assert.equal(actions.filter(x=>x.action==='fixture.profile').length,1,'Only the explicit profile selection writes');
   assert.ok(actions.every(x=>['view.update','theme.list','theme.read','fixture.profile','modules.diagnostics','providers.list','providers.decisionModels','routing.list'].includes(x.action)));
   row.passed=true;
  }catch(error){row.error=error.message;console.error(width,height,scheme,enlarged,error.message);await page.screenshot({path:`${out}/${width}-${height}-${scheme}-${enlarged?'large':'ordinary'}-failure.png`});}
  finally{await page.close();}
 }
}finally{
 await browser?.close();await vite?.close();
 await writeFile(`${out}/report.json`,JSON.stringify({scope:'isolated mounted client components; synthetic preference receipts',cells,errors},null,2)+'\n');
}
assert.deepEqual(errors,[]);
assert.equal(cells.filter(row=>row.passed).length,cells.length,JSON.stringify(cells.filter(row=>!row.passed)));
console.log(`PASS: ${cells.length} native Appearance focus cases`);