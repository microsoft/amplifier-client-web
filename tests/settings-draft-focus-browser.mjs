// Bounded real React portals/native focus with production hook and editor.
// Synthetic accounts only; no configuration, launch, provider or save effects.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createServer,transformWithEsbuild} from 'vite';
import {chromium,expect} from '@playwright/test';
const artifacts=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/settings-draft-focus';
const fixture=`
import React,{useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {SettingsDraftProvider,useSettingsDrafts,useSettingsDraftOwner} from '/src/settings-drafts.jsx';
import {ExternalAgentSettings} from '/src/external-agent-settings.jsx';
import {SettingsLayoutContext} from '/src/settings-layout.jsx';
import {SettingsExperience} from '/src/settings-experience.jsx';
import {settingsBaseNavigation} from '/src/settings-mobile.js';
import '/src/reference.css';
import '/src/canvas-workspace.css';
import '/src/canvas-experience.css';
import '/src/setup-journey.css';
import '/src/settings-experience.css';
import '/src/settings-mobile.css';
window.calls=[];
const dispatch=async(name,args)=>{
 window.calls.push({name,args});
 if(new URLSearchParams(location.search).has('capacityReload')){
  if(name!=='modelCapacity.read')throw Error('Reload fixture refuses effects: '+name);
  if(window.calls.length===1)return {accepted:true,result:{revision:3,maxWaitingCalls:7,waitTimeoutSeconds:42}};
  return new Promise(resolve=>{window.finishCapacityRead=resolve});
 }
 if(name==='externalAgents.list')return {accepted:true,result:{agents:[]}};
 if(name==='modelCapacity.read')return {accepted:true,result:{revision:3,maxWaitingCalls:256,waitTimeoutSeconds:60}};
 throw Error('Focus fixture refuses effects: '+name);
};
function Owner({mode,root,guard}){
 const workspace=useSettingsDraftOwner(),[footer,setFooter]=useState(null);
 return <section ref={mode==='workspace'?workspace:root} className="a-settings-experience" data-settings-focus-scope={mode} data-compact={innerWidth<960}>
  <h3 tabIndex={-1}>Current settings owner</h3>
  <button type="button" id="close-settings" onClick={()=>guard.confirmClose()}>Close settings</button>
  <SettingsLayoutContext.Provider value={{compact:innerWidth<960,active:true,footer}}>
   <ExternalAgentSettings act={dispatch} navigate={()=>{}}/>
  </SettingsLayoutContext.Provider>
  <div className="a-settings-mobile-actions" ref={setFooter}/>
 </section>;
}
function Fixture(){
 const params=new URLSearchParams(location.search),mode=params.get('mode')||'modal',root=useRef(null);
 document.getElementById('amp-one').className=mode==='canvas'?'a-chat-shell a-approachable-shell':'';
 const guard=useSettingsDrafts(mode==='workspace'?{}:{ownerRef:root,scope:mode});
 window.confirmSettings=guard.confirmClose;
 if(mode!=='workspace')return <ActualSettings mode={mode} page={params.get('page')||'external-agents'}/>;
 return <SettingsDraftProvider value={guard.context}>
  <button id="background">Background action</button>
  <div className={mode==='modal'?'a-dialog':undefined} data-testid="surface">
   <Owner mode={mode} root={root} guard={guard}/>
  </div>
  {guard.dialog&&createPortal(guard.dialog,document.getElementById('amp-one'))}
 </SettingsDraftProvider>;
}
function ActualSettings({mode,page}){
 const navigation=useRef(null),[state,setState]=useState({client:{hostInstanceId:'synthetic'},
  setup:{providers:[]},settings:{},attention:{items:[]},workspaces:[],sessions:[],
  view:{...settingsBaseNavigation(page),settingsCanvas:mode==='canvas'}});
 window.showSettingsPage=page=>setState(current=>({...current,view:{...current.view,...settingsBaseNavigation(page)}}));
 window.confirmActualSettings=()=>navigation.current.confirmClose();
 const act=async(name,args)=>{
  if(name==='view.update'){setState(current=>({...current,view:{...current.view,...args.patch}}));return {accepted:true}};
  return dispatch(name,args);
 };
 const settings=<SettingsExperience state={state} act={act} dispatch={act} navigationRef={navigation}/>;
 const close=<button type="button" id="test-close-settings" onClick={()=>navigation.current.confirmClose()}>Attempt close</button>;
 // Keep Canvas's real bounded scroll chain. A bare .a-canvas-panel plus a
 // document-sized Settings child exercises document scrolling, not this owner.
 if(mode==='canvas')return <><button id="background">Background action</button>
  <div className="a-layout" data-pane-layout="canvas" data-canvas-overlay={innerWidth<960} style={{'--canvas-width':'100%'}} data-testid="surface">
   <aside className="a-canvas-panel" data-part="canvas">
    <div className="a-canvas-chrome"><header className="a-canvas-head">{close}</header></div>
    <div className="a-canvas-content"><div className="a-canvas-reader"><div className="a-canvas-body">
     <div className="a-settings-canvas">{settings}</div>
    </div></div></div>
   </aside>
  </div>
 </>;
 return <><button id="background">Background action</button>
  <div className="a-overlay a-settings-overlay a-settings-redesign-overlay" data-testid="surface">
   <section className="a-dialog wide"><header className="a-dialog-head">{close}</header>{settings}</section>
  </div>
 </>;
}
createRoot(document.getElementById('fixture')).render(<Fixture/>);
`;
const cases=[1280,390].flatMap(width=>['modal','canvas','workspace'].map(mode=>({width,height:width===390?420:900,mode})));
cases.push({width:390,height:420,mode:'modal',page:'model-capacity'});
const reloadCases=[{width:1440,height:900},{width:390,height:844}].map(size=>({...size,mode:'modal',page:'model-capacity',capacityReload:true}));
if(process.argv.includes('--capacity-reload-only'))cases.length=0;
cases.push(...reloadCases);
const metrics=[],errors=[];
const reloadFailures=[];
let vite,browser,page,failure,checkpoint,failureGeometry;
const blockedRequests=[];
async function checkCapacityReload(page,scene){
 const editor=page.getByRole('region',{name:'Model capacity',exact:true});
 const waiting=editor.locator('#model-capacity-max-waiting'),timeout=editor.locator('#model-capacity-timeout');
 const reload=editor.getByRole('button',{name:'Reload saved settings',exact:true});
 const save=editor.getByRole('button',{name:'Save model-capacity settings',exact:true});
 const discard=editor.getByRole('button',{name:'Discard edits and use saved settings',exact:true});
 const saved=editor.getByRole('status').filter({hasText:/^Saved:/});
 const snapshot=(revision,maxWaitingCalls,waitTimeoutSeconds)=>({accepted:true,result:{revision,maxWaitingCalls,waitTimeoutSeconds}});
 let reads=1;
 const focus=()=>reload.evaluate(node=>{
  const r=node.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
  return {active:document.activeElement===node,hit:node.contains(hit),activeElement:document.activeElement.tagName,
   busy:node.getAttribute('aria-busy'),nativeDisabled:node.disabled};
 });
 const record=(phase,observed,expected)=>{
  metrics.push({...scene,phase,observed,expected});
  try{for(const [key,value] of Object.entries(expected))assert.deepEqual(observed[key],value,key)}
  catch(error){reloadFailures.push({width:scene.width,phase,failure:error.message})}
 };
 const start=async()=>{
  await page.evaluate(()=>{window.finishCapacityRead=null});
  await reload.focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>typeof window.finishCapacityRead==='function');
  reads++;
 };
 const finish=async response=>{
  await page.evaluate(value=>window.finishCapacityRead(value),response);
  await expect(reload).toBeEnabled();
 };
 const fields=async()=>({values:[await waiting.inputValue(),await timeout.inputValue()],
  discard:await discard.count(),saveDisabled:await save.isDisabled(),alerts:await editor.getByRole('alert').allTextContents()});

 await expect(waiting).toHaveValue('7');await expect(timeout).toHaveValue('42');
 await start();
 record('untouched-pending-focus',await focus(),{active:true,hit:true,busy:'true',nativeDisabled:false});
 await page.keyboard.press('Enter');await reload.evaluate(node=>node.click());
 record('duplicate-activation',await page.evaluate(()=>({reads:window.calls.length})),{reads});
 await finish(snapshot(4,0,0));
 const unlimited='Saved: no waiting-call count limit · wait until capacity is available or you stop work.';
 await expect(saved).toHaveText(unlimited);
 record('untouched-success',{...await fields(),saved:await saved.textContent()},
  {values:['0','0'],discard:0,saveDisabled:true,alerts:[],saved:unlimited});
 record('untouched-settled-focus',await focus(),{active:true,hit:true,busy:null,nativeDisabled:false});

 await waiting.focus();await page.keyboard.press('Control+a');await page.keyboard.type('1');await expect(waiting).toHaveValue('1');
 await start();
 const back=page.getByRole('button',{name:'Back to Advanced',exact:true});
 for(let n=0;n<12&&!(await back.evaluate(node=>document.activeElement===node));n++)await page.keyboard.press('Shift+Tab');
 await expect(back).toBeFocused();
 await finish(snapshot(5,9,25));
 await expect(saved).toContainText('up to 9 waiting calls');
 record('edited-success',{...await fields(),newerFocus:await back.evaluate(node=>document.activeElement===node)},
  {values:['1','0'],discard:1,saveDisabled:true,alerts:['Settings changed elsewhere. Your edits are kept. Use the saved settings before editing again.'],newerFocus:true});

 const unavailable='Synthetic model-capacity read unavailable.';
 await start();await finish({accepted:false,error:unavailable});
 await expect(editor.getByRole('alert').filter({hasText:unavailable})).toBeVisible();
 record('unavailable-keeps-last-known-and-edit',{...await fields(),saved:await saved.textContent(),focus:await focus()},
  {values:['1','0'],discard:1,saveDisabled:true,saved:'Saved: up to 9 waiting calls · 25 seconds maximum wait.'});
 record('unavailable-settled-focus',await focus(),{active:true,hit:true,busy:null,nativeDisabled:false});
 await discard.press('Enter');
 await expect(waiting).toHaveValue('9');await expect(timeout).toHaveValue('25');
 await expect(discard).toHaveCount(0);

 await start();await finish({accepted:true,result:{revision:6,maxWaitingCalls:0}});
 record('unconfirmed-keeps-last-known',{...await fields(),saved:await saved.textContent()},
  {values:['9','25'],discard:0,saveDisabled:true,saved:'Saved: up to 9 waiting calls · 25 seconds maximum wait.',alerts:['Could not confirm the saved model-capacity settings.']});
 record('only-explicit-reads',{calls:await page.evaluate(()=>window.calls)},
  {calls:Array.from({length:reads},()=>({name:'modelCapacity.read',args:{}}))});
}
await mkdir(artifacts,{recursive:true});
try{
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),
  server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{include:['react','react-dom/client','react/jsx-runtime']},
  plugins:[{name:'settings-draft-focus',
   resolveId(id){if(id==='/settings-draft-focus.jsx')return id},
   async load(id){if(id==='/settings-draft-focus.jsx')return (await transformWithEsbuild(fixture,'settings-draft-focus.jsx',{loader:'jsx',jsx:'automatic'})).code},
   configureServer(server){server.middlewares.use((req,res,next)=>{
    if(req.url.split('?')[0]!=='/settings-draft-focus')return next();
    res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:auto!important;overflow:auto!important}#amp-one:not(.a-chat-shell){padding:12px}#fixture{display:contents}</style><main id="amp-one"><div id="fixture"></div></main><script type="module" src="/settings-draft-focus.jsx"></script>');
   })}
  }]});
 await vite.listen();browser=await chromium.launch({headless:true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),
  args:process.env.CHROMIUM_SINGLE_PROCESS==='1'?['--single-process','--no-zygote']:[]});
 for(const scene of cases){
  page=await browser.newPage({viewport:{width:scene.width,height:scene.height},hasTouch:scene.width===390,isMobile:scene.width===390});
  page.on('pageerror',error=>errors.push(error.message));
  const base=vite.resolvedUrls.local[0];
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin===new URL(base).origin&&!url.pathname.startsWith('/api/'))return route.continue();
   blockedRequests.push({origin:url.origin,path:url.pathname});return route.abort();
  });
  checkpoint={...scene,phase:'entry'};
  await page.goto(base+'settings-draft-focus?'+new URLSearchParams({mode:scene.mode,...(scene.page?{page:scene.page}:{}),...(scene.capacityReload?{capacityReload:'1'}:{})}));
  if(scene.capacityReload){
   checkpoint={...scene,phase:'model-capacity-reload'};
   await checkCapacityReload(page,scene);
   await page.close();page=null;
   continue;
  }
  if(scene.page==='model-capacity'){
   const editor=page.locator('#model-capacity-max-waiting'),nextField=page.locator('#model-capacity-timeout');
   const close=page.getByRole('button',{name:'Close settings',exact:true});
   const prompt=page.getByRole('alertdialog');
   await expect(editor).toHaveValue('256');
   await editor.fill('17');
   for(const from of ['model-capacity','privacy']){
    checkpoint={...scene,phase:'model-capacity-review',from};
    if(from==='privacy'){
     await editor.evaluate(node=>{
      const content=node.closest('.a-settings-content');content.scrollTop=content.scrollHeight;
      content.dispatchEvent(new Event('scroll'));
     });
     await page.evaluate(()=>window.showSettingsPage('privacy'));
     await expect(editor).toBeHidden();
    }
    await close.click();
    await expect(prompt.getByRole('button',{name:'Review and save'})).toBeFocused();
    await prompt.getByRole('button',{name:'Review and save'}).click();
    await expect(prompt).toHaveCount(0);
    await expect(editor).toHaveValue('17');
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await expect(editor).toBeFocused();
    const focus=await editor.evaluate(node=>{
     const r=node.getBoundingClientRect(),area=node.closest('.a-settings-content').getBoundingClientRect();
     return {id:node.id,owner:node.closest('.a-settings-experience')?.dataset.settingsPage,
      visible:r.height>0&&r.top>=Math.max(0,area.top)&&r.bottom<=Math.min(innerHeight,area.bottom)};
    });
    assert.deepEqual(focus,{id:'model-capacity-max-waiting',owner:'model-capacity',visible:true});
    await page.keyboard.press('Tab');
    await expect(nextField).toBeFocused();
    metrics.push({...checkpoint,focus,next:'model-capacity-timeout'});
   }
   assert.deepEqual(await page.evaluate(()=>window.calls),[{name:'modelCapacity.read',args:{}}],'Review never saves or reloads capacity settings');
   checkpoint={...scene,phase:'model-capacity-review-pending'};
   const pending=JSON.stringify({id:'synthetic-capacity-save',args:{expectedRevision:3,maxWaitingCalls:17,waitTimeoutSeconds:60}});
   await page.evaluate(value=>sessionStorage.setItem('amplifier-model-capacity-pending',value),pending);
   await page.reload();
   const recover=page.getByRole('button',{name:'Check the same save',exact:true});
   await expect(recover).toBeEnabled();
   await expect(editor).toBeDisabled();
   await close.click();
   await prompt.getByRole('button',{name:'Review and save'}).press('Enter');
   await expect(prompt).toHaveCount(0);
   await expect(recover).toBeFocused();
   await expect(recover).toBeInViewport({ratio:1});
   assert.equal(await page.evaluate(()=>sessionStorage.getItem('amplifier-model-capacity-pending')),pending);
   assert.deepEqual(await page.evaluate(()=>window.calls),[{name:'modelCapacity.read',args:{}}],'Review does not replay the retained save');
   metrics.push({...checkpoint,focus:'Check the same save'});
   await page.close();page=null;
   continue;
  }
  await page.getByRole('button',{name:'Add external agent',exact:true}).click();
  const editor=page.getByRole('textbox',{name:'Name',exact:true});
  checkpoint={...scene,phase:'owner-precondition'};
  if(scene.mode==='canvas'){
   const owner=await editor.evaluate(node=>{
    const content=node.closest('.a-settings-content'),area=content.getBoundingClientRect();
    return {productionChain:!!content.closest('.a-canvas-panel>.a-canvas-content>.a-canvas-reader>.a-canvas-body>.a-settings-canvas'),
     content:{top:area.top,bottom:area.bottom,height:content.clientHeight,scrollHeight:content.scrollHeight,overflow:getComputedStyle(content).overflowY},
     document:{scrollTop:document.scrollingElement.scrollTop,height:document.scrollingElement.scrollHeight},viewport:innerHeight};
   });
   metrics.push({...checkpoint,owner});
   assert.equal(owner.productionChain,true,'Canvas uses its production Settings scroll ancestry');
   assert.ok(owner.content.height>0&&owner.content.bottom<=owner.viewport,'Actual Canvas Settings content is bounded by its viewport');
   if(scene.width===390)assert.ok(owner.content.scrollHeight>owner.content.height,'Long compact external-agent editor scrolls inside Canvas Settings, not the document');
   assert.equal(owner.content.overflow,'auto');
  }
  // Modal's actual outer header can invoke the guard. Canvas uses the actual
  // Settings mobile Close, or its current editor at desktop, not a foreign pane.
  const trigger=scene.mode==='workspace'?page.locator('#close-settings'):scene.mode==='modal'&&scene.width===1280?page.locator('#test-close-settings'):
   scene.width===390?page.getByRole('button',{name:'Close settings',exact:true}):editor;
  await editor.fill('Synthetic private draft');
  for(const choice of ['Keep settings open','Escape','Review and save']){
   checkpoint={...scene,choice,phase:'prompt'};
   await trigger.focus();
   if(scene.mode==='canvas'&&scene.width===1280)await page.evaluate(()=>{void window.confirmActualSettings()});
   else await trigger.press('Enter');
   const prompt=page.getByRole('alertdialog');
   await expect(prompt).toBeVisible();
   // Real Tab loop remains inside the portaled prompt before settlement.
   await prompt.getByRole('button',{name:'Review and save'}).focus();
   await page.keyboard.press('Shift+Tab');await expect(prompt.getByRole('button',{name:'Keep settings open'})).toBeFocused();
   await page.keyboard.press('Tab');await expect(prompt.getByRole('button',{name:'Review and save'})).toBeFocused();
   if(choice==='Escape')await page.keyboard.press('Escape');
   else await prompt.getByRole('button',{name:choice,exact:true}).press('Enter');
   await expect(prompt).toHaveCount(0);
   const target=choice==='Review and save'?editor:trigger;
   await expect(target).toBeFocused();
   checkpoint={...scene,choice,phase:'focus-return'};
   const focus=await target.evaluate(node=>{
    const r=node.getBoundingClientRect();
    const content=node.closest('.a-settings-content'),area=content?.getBoundingClientRect();
    return {tag:node.tagName,owner:!!node.closest('.a-settings-experience')||(node.id==='test-close-settings'&&!!node.closest('.a-dialog')),hidden:!!node.closest('[hidden],[inert]'),
     box:{top:r.top,bottom:r.bottom,left:r.left,right:r.right},viewport:{width:innerWidth,height:innerHeight},
     content:area?{top:area.top,bottom:area.bottom,scrollTop:content.scrollTop,clientHeight:content.clientHeight,scrollHeight:content.scrollHeight}:null,
     visible:r.width>0&&r.height>0&&r.top>=0&&r.bottom<=innerHeight&&(!area||(r.top>=area.top&&r.bottom<=area.bottom))};
   });
   // Retain failed geometry too, rather than appending only after assertions.
   metrics.push({...scene,choice,focus});
   assert.equal(focus.owner,true);assert.equal(focus.hidden,false);assert.equal(focus.visible,true);
   await expect(editor).toHaveValue('Synthetic private draft');
   await page.keyboard.press('Tab');
   assert.notEqual(await page.evaluate(()=>document.activeElement.tagName),'BODY','Next native Tab starts from the restored meaningful owner');
  }
  if(scene.mode!=='workspace'){
   checkpoint={...scene,choice:'Review from retained hidden page',phase:'retained-page'};
   // Actual SettingsExperience keeps this dirty editor mounted while another
   // page is visible. Review navigation must reveal it and not lose its focus
   // to the production page-heading effect.
   let savedScroll;
   if(scene.mode==='modal'&&scene.width===390){
    // Establish the actual compact scroll-owner/history conflict, not merely
    // a retained editor at scrollTop zero. No synthetic field or scroll fix.
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    savedScroll=await editor.evaluate(node=>{
     const content=node.closest('.a-settings-content');content.scrollTop=content.scrollHeight;
     content.dispatchEvent(new Event('scroll'));
     const field=node.getBoundingClientRect(),area=content.getBoundingClientRect();
     return {top:content.scrollTop,nameAbove:field.bottom<=area.top};
    });
    assert.ok(savedScroll.top>0,'The retained draft must save a genuine nonzero history position');
    assert.equal(savedScroll.nameAbove,true,'Saved scroll must hide Name above the actual content viewport');
   }
   await page.evaluate(()=>window.showSettingsPage('privacy'));
   await expect(editor).toBeHidden();
   await page.evaluate(()=>{void window.confirmActualSettings()});
   const prompt=page.getByRole('alertdialog');
   await expect(prompt).toBeVisible();await prompt.getByRole('button',{name:'Review and save'}).press('Enter');
   await expect(prompt).toHaveCount(0);await expect(editor).toBeVisible();
   await expect(editor).toBeFocused();
   // Observe beyond the existing history rAF, rather than only the earlier
   // layout-effect focus checkpoint that could conceal a subsequent scroll.
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   await expect(editor).toBeFocused();
   const reviewed=await editor.evaluate(node=>{
    const r=node.getBoundingClientRect(),content=node.closest('.a-settings-content'),area=content.getBoundingClientRect();
    return {visible:r.top>=0&&r.bottom<=innerHeight&&r.top>=area.top&&r.bottom<=area.bottom,scrollTop:content.scrollTop};
   });
   assert.equal(reviewed.visible,true,'Review navigation history must not scroll its focused editor out of view');
   if(savedScroll)assert.ok(reviewed.scrollTop<savedScroll.top,'Explicit Review must supersede the saved lower history position');
   await expect(editor).toHaveValue('Synthetic private draft');
   metrics.push({...scene,choice:'Review from retained hidden page',savedScroll,reviewed,focused:await page.evaluate(()=>({tag:document.activeElement.tagName,id:document.activeElement.id}))});
  }
  assert.deepEqual(await page.evaluate(()=>window.calls),[{name:'externalAgents.list',args:{}}],'No save/recover/launch/shared draft action');
  await page.close();page=null;
 }
 assert.deepEqual(errors,[]);
 assert.deepEqual(blockedRequests,[]);
 assert.deepEqual(reloadFailures,[]);
 console.log('PASS: Model capacity Reload at desktop and compact widths'+(cases.length>reloadCases.length?', plus Settings draft review and focus':'')+'.');
}catch(error){
 failure=String(error.stack||error);
 if(page)failureGeometry=await page.evaluate(()=>{
  const rect=node=>{const r=node.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right}};
  const active=document.activeElement,ancestors=[];
  for(let node=active;node;node=node.parentElement){
   const style=getComputedStyle(node);
   ancestors.push({tag:node.tagName,id:node.id,className:node.className,box:rect(node),clientHeight:node.clientHeight,scrollHeight:node.scrollHeight,scrollTop:node.scrollTop,overflow:style.overflowY});
  }
  return {active:{tag:active.tagName,id:active.id},viewport:{width:innerWidth,height:innerHeight},documentScroll:{x:scrollX,y:scrollY},ancestors};
 }).catch(error=>({unavailable:String(error)}));
 throw error;
}
finally{
 const url=vite?.resolvedUrls?.local[0];
 try{if(browser)await browser.close()}finally{if(vite)await vite.close()}
 const listenerClosed=url?await fetch(url,{signal:AbortSignal.timeout(2000)}).then(()=>false,error=>error.cause?.code==='ECONNREFUSED'):null;
 await writeFile(artifacts+'/result.json',JSON.stringify({passed:!failure,scope:'Production hook/editor/owner structure; synthetic receipts, not installed host acceptance',browserVersion:browser?.version(),cases,metrics,errors,blockedRequests,reloadFailures,checkpoint,failureGeometry,failure,cleanup:{url,listenerClosed,browserDisconnected:browser?!browser.isConnected():null}},null,2)+'\n');
 if(url)assert.equal(listenerClosed,true,'Owned loopback listener closed');
}