// Source-level Storage audit; no App shell, installed service, or effectful peer.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,expect} from '@playwright/test';
import {createServer} from 'vite';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=resolve(process.env.AMPLIFIER_TEST_ARTIFACTS||'output/u05-styled');
const settingsShell=process.env.U05_SETTINGS_SCROLL_SHELL==='1';
const linkedStyles=['base','reference',...(settingsShell?['settings','mobile']:[]),'default'];
const styles={base:'src/base.css',reference:'src/reference.css',default:'tests/fixtures/storage-audit-default.css',storage:'src/storage-settings.css',workingLabel:'src/working-label.css',
 ...(settingsShell?{settings:'src/settings-experience.css',mobile:'src/settings-mobile.css'}:{})};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const css=Object.fromEntries(await Promise.all(Object.entries(styles).map(async ([key,path])=>[key,await readFile(resolve(root,path))])));
const defaultSource={commit:'b0539e0c7ec078dcbbd6f4ab8b3baf4089d892e5',path:'amplifier_web/appearances/default.amplifier.css',sha256:'ca9f63e68e01a13dde8688a3dc39007bf6c171f7b7505e5af509325d2204addf'};
assert.equal(sha(css.default),defaultSource.sha256);
const report={kind:'U05 source-component styled audit',defaultSource,settingsShell,
 styles:Object.fromEntries(Object.entries(styles).map(([key,path])=>[key,{path,sha256:sha(css[key])}])),
 limits:[settingsShell?'Settings scrollport markup and production CSS; not the real dialog controller, full sidebar or installed shell.':'Base + Reference + exact Default delta + Storage and WorkingLabel component CSS, with a 12px fixture-only gutter. Not the Settings shell or installed appearance selection.','No bundled Inter files or @font-face rules supplied; CDP records the actual platform font(s).','Computed styles, native keyboard focus, DOM geometry and hit tests only; no pixel, contrast, touch, physical zoom, assistive technology or installed acceptance.','Only synthetic Storage reads; no cleanup preview or activation, no real state, accounts or records.'],
 cells:[],unexpectedRequests:[],cleanup:{contexts:[],browser:false,server:false}};
const tree={overview:{label:'Storage',rows:[{id:'workspaces',label:'Workspace folders',bytes:16384}],bytes:16384,scanId:'audit-scan'},
 workspaces:{label:'Workspaces',rows:[{id:'north',label:'North planning notes for the next monthly review',bytes:12000},{id:'south',label:'South planning notes',bytes:4384}],bytes:16384,scanId:'audit-scan'}};
const palette={light:{bg:'rgb(238, 241, 255)',ink:'rgb(27, 32, 64)',accent:'rgb(81, 64, 239)',soft:'rgb(245, 247, 255)'},
 dark:{bg:'rgb(21, 26, 45)',ink:'rgb(238, 242, 255)',accent:'rgb(177, 164, 255)',soft:'rgb(32, 39, 62)'}};

async function mount(page,config){
 const serial=await page.evaluate(config=>window.u05Mount('storage',config),config);
 await page.waitForFunction(serial=>window.u05Mounted===serial,serial,{timeout:5000});
}
const calls=page=>page.evaluate(()=>window.u05Calls);
const active=page=>page.evaluate(()=>({tag:document.activeElement.tagName,text:document.activeElement.textContent.trim().slice(0,80),label:document.activeElement.getAttribute('aria-label')}));
async function observeHeading(page,cell,step,name){
 const row=await geometry(page.getByRole('heading',{name,exact:true}));
 cell[step]={...row,active:await active(page)};
 if(!row.focused)cell.measuredFailures.push(`${step}: heading focus`);
 else if(!row.outlineFitsViewport||row.clip.length||!row.centerHits)cell.measuredFailures.push(`${step}: heading visibility`);
}
async function tabTo(page,target,key='Tab'){
 const seen=[];
 for(let i=0;i<30;i++){
  await page.keyboard.press(key);
  if(await target.evaluate(el=>document.activeElement===el))return {key,steps:i+1,seen};
  seen.push(await page.evaluate(()=>({tag:document.activeElement?.tagName,
   name:document.activeElement?.getAttribute('aria-label')||document.activeElement?.textContent?.trim().slice(0,70)})));
 }
 throw new Error(`Native ${key} did not reach target: ${JSON.stringify(seen)}`);
}
function geometry(locator){
 return locator.evaluate(el=>{
  const rect=el.getBoundingClientRect(), cs=getComputedStyle(el), documentWidth=document.documentElement.clientWidth;
  const outline=Number.parseFloat(cs.outlineWidth)+Number.parseFloat(cs.outlineOffset);
  const x=rect.left+rect.width/2,y=rect.top+rect.height/2;
  const hit=document.elementFromPoint(x,y);
  const clip=[];
  for(let parent=el.parentElement;parent;parent=parent.parentElement){
   const style=getComputedStyle(parent), r=parent.getBoundingClientRect();
   const left=r.left+parent.clientLeft,top=r.top+parent.clientTop;
   const clipsX=style.overflowX!=='visible'&&(rect.left-outline<left-1||rect.right+outline>left+parent.clientWidth+1);
   const clipsY=style.overflowY!=='visible'&&(rect.top-outline<top-1||rect.bottom+outline>top+parent.clientHeight+1);
   if(clipsX||clipsY)clip.push({tag:parent.tagName,id:parent.id,clipsX,clipsY});
  }
  const storage=el.closest('.a-storage');
  return {focused:document.activeElement===el,focusVisible:el.matches(':focus-visible'),outline:[cs.outlineStyle,cs.outlineWidth,cs.outlineOffset,cs.outlineColor],
   box:rect.toJSON(),viewport:{width:documentWidth,height:innerHeight},outlineFitsViewport:rect.left-outline>=-1&&rect.right+outline<=documentWidth+1&&rect.top-outline>=-1&&rect.bottom+outline<=innerHeight+1,
   centerHits:hit===el||el.contains(hit),clip,documentOverflow:document.documentElement.scrollWidth-documentWidth,
   storageOverflow:storage.scrollWidth-storage.clientWidth};
 });
}
async function measure(cell,label,target){
 const row=await geometry(target);
 cell.controls[label]=row;
 const expected=['solid','2px','2px',palette[cell.scheme].accent];
 for(const [assertion,pass] of Object.entries({
  focus:row.focused,focusVisible:row.focusVisible,outline:expected.every((v,i)=>v===row.outline[i]),
  centerHit:row.centerHits,viewportFit:row.outlineFitsViewport,ancestorClip:row.clip.length===0,
  horizontalFit:row.documentOverflow<=1&&row.storageOverflow<=1
 }))if(!pass)cell.measuredFailures.push(`${label}: ${assertion}`);
}

let vite,browser;
await mkdir(output,{recursive:true});
try{
 vite=await createServer({configFile:false,root,cacheDir:resolve(root,'output/.vite-u05-styled'),
  server:{host:'127.0.0.1',port:0,hmr:false},
  optimizeDeps:{entries:['tests/u05-storage-fixture.jsx'],include:['react','react-dom','react-dom/client','react/jsx-dev-runtime']},
  plugins:[{name:'u05-styled-entry',configureServer(server){server.middlewares.use((req,res,next)=>{
   const url=new URL(req.url,'http://127.0.0.1');
   if(url.pathname.startsWith('/audit-css/')){
    const key=url.pathname.slice('/audit-css/'.length);
    if(!linkedStyles.includes(key)){res.writeHead(404);res.end();return;}
    res.setHeader('Content-Type','text/css; charset=utf-8');res.end(css[key]);return;
   }
   if(url.pathname!=='/storage-audit'){next();return;}
   const scheme=url.searchParams.get('scheme')==='dark'?'dark':'light';
   const compact=url.searchParams.get('compact')==='true';
   const content=settingsShell?`<div id="root"><div id="amp-one" class="a-chat-shell a-approachable-shell" data-theme-scheme="${scheme}"><div class="a-overlay a-settings-overlay a-settings-redesign-overlay"><section class="a-dialog wide" role="dialog" aria-modal="true" aria-labelledby="settings-title"><div class="a-dialog-head"><h2 id="settings-title">Settings</h2></div><div class="a-settings-experience a-settings-everyday" data-settings-page="storage" data-compact="${compact}" data-settings-index="false"><header class="a-settings-mobile-head"><span></span><h3>Settings</h3></header><nav class="a-settings-sidebar" aria-label="Settings sections"><button aria-current="page">Privacy</button></nav><div class="a-settings-content" role="region" aria-label="Settings content"><header class="a-settings-page-heading"><div><h3>Storage</h3></div></header><div class="a-settings-page-content" id="storage-fixture-mount"></div></div></div></section></div></div></div>`:`<main id="amp-one" data-theme-scheme="${scheme}"><div style="padding:12px"><div id="root"></div></div></main>`;
   res.setHeader('Content-Type','text/html; charset=utf-8');
   res.end(`<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Storage fixture audit</title>${linkedStyles.map(key=>`<link rel="stylesheet" href="/audit-css/${key}">`).join('')}</head><body>${content}<script type="module" src="/tests/u05-storage-fixture.jsx"></script></body></html>`);
  });}}]});
 await vite.listen();
 const origin=new URL(vite.resolvedUrls.local[0]).origin;
 assert.equal(new URL(origin).hostname,'127.0.0.1');
 browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage']});
 report.browserVersion=browser.version();
 for(const width of [1440,390])for(const scheme of ['light','dark']){
  const cell={width,height:900,scheme,controls:{},tabPaths:{},pageErrors:[],measuredFailures:[],status:'failed'};
  report.cells.push(cell);
  const context=await browser.newContext({viewport:{width,height:900},colorScheme:scheme});
  context.setDefaultTimeout(5000);
  try{
   await context.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin===origin&&req.method()==='GET'&&!url.pathname.startsWith('/api/'))return route.continue();
    report.unexpectedRequests.push({method:req.method(),path:url.origin===origin?url.pathname:'external origin'});
    return route.abort();
   });
   const page=await context.newPage();page.on('pageerror',e=>cell.pageErrors.push(e.message));
   const cssBodies={};
   for(const key of linkedStyles)cssBodies[key]=page.waitForResponse(r=>r.url()===`${origin}/audit-css/${key}`).then(async r=>sha(await r.body()));
   await page.goto(`${origin}/storage-audit?scheme=${scheme}&compact=${width===390}`);
   await page.waitForFunction(()=>!!window.u05Mount,null,{timeout:5000});
   await mount(page,{tree});
   const category=page.getByRole('button',{name:/^Workspace folders/});
   await expect(category).toBeVisible();
   cell.servedSha256=Object.fromEntries(await Promise.all(Object.entries(cssBodies).map(async ([key,value])=>[key,await value])));
   for(const [key,digest] of Object.entries(cell.servedSha256))assert.equal(digest,report.styles[key].sha256);
   cell.computed=await category.evaluate(button=>{
    const root=getComputedStyle(document.querySelector('#amp-one')),storage=getComputedStyle(button.closest('.a-storage'));
    const summary=getComputedStyle(document.querySelector('.a-storage-summary'));
    const refresh=getComputedStyle(document.querySelector('.a-storage-heading button'));
    return {scheme:root.colorScheme,bg:root.backgroundColor,ink:root.color,gradient:root.backgroundImage,
     fontStack:root.fontFamily,fontFaces:[...document.fonts].map(f=>f.family),display:getComputedStyle(button).display,
     container:storage.containerType,maxWidth:storage.maxWidth,storageWidth:button.closest('.a-storage').clientWidth,
     categoryGridTracks:getComputedStyle(button).gridTemplateColumns,summaryDirection:summary.flexDirection,
     refreshRadius:refresh.borderRadius,refreshBackground:refresh.backgroundColor};
   });
   const cdp=await context.newCDPSession(page);
   await cdp.send('DOM.enable');await cdp.send('CSS.enable');
   const doc=await cdp.send('DOM.getDocument');
   const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'.a-storage-name strong'});
   cell.platformFonts=(await cdp.send('CSS.getPlatformFontsForNode',{nodeId})).fonts;
   await cdp.detach();
   assert.deepEqual([cell.computed.scheme,cell.computed.bg,cell.computed.ink],[scheme,palette[scheme].bg,palette[scheme].ink]);
   assert.match(cell.computed.gradient,/radial-gradient/);
   assert.equal(cell.computed.refreshRadius,'11px');assert.equal(cell.computed.refreshBackground,palette[scheme].soft);
   assert.deepEqual([cell.computed.display,cell.computed.container,cell.computed.maxWidth],['grid','inline-size','980px']);
   assert.equal(cell.computed.summaryDirection,width===390?'column':'row');
   assert.ok(cell.platformFonts.some(font=>font.glyphCount>0));
   cell.styleApplied=true;
   if(settingsShell){
    cell.scrollShell=await category.evaluate(el=>{
     const p=el.closest('.a-settings-content'), root=document.querySelector('#root');
     return {outerRoot:root.firstElementChild.id==='amp-one',rootOverflow:getComputedStyle(root).overflowY,
      overflow:getComputedStyle(p).overflowY,height:p.clientHeight,contentHeight:p.scrollHeight,
      compact:p.parentElement.dataset.compact};
    });
    assert.equal(cell.scrollShell.outerRoot,true);
    assert.equal(cell.scrollShell.rootOverflow,'hidden');
    assert.equal(cell.scrollShell.overflow,'auto');
    assert.equal(cell.scrollShell.compact,String(width===390));
    assert.ok(cell.scrollShell.contentHeight>cell.scrollShell.height,'Settings content must own scrolling');
   }
   cell.tabPaths.category=await tabTo(page,category);await measure(cell,'category',category);
   await page.keyboard.press('Enter');
   await expect(page.getByRole('heading',{name:'Workspaces',exact:true})).toBeVisible();
   await expect(page.locator('.a-storage-items > li')).toHaveCount(2);
   cell.activeAfterCategory=await page.evaluate(()=>({tag:document.activeElement.tagName,label:document.activeElement.getAttribute('aria-label')}));
   if(settingsShell)await observeHeading(page,cell,'categoryHandoff','Workspaces');
   const filter=page.getByRole('searchbox',{name:'Filter storage'});
   cell.tabPaths.filter=await tabTo(page,filter);await measure(cell,'filter',filter);
   await page.keyboard.type('North');
   await expect(filter).toHaveValue('North');await expect(page.locator('.a-storage-items > li')).toHaveCount(1);
   await expect(page.locator('.a-storage-items > li').first()).toContainText(tree.workspaces.rows[0].label);
   await page.keyboard.press('Control+a');await page.keyboard.press('Backspace');
   await expect(filter).toHaveValue('');await expect(page.locator('.a-storage-items > li')).toHaveCount(2);
   cell.browseCalls=await calls(page);
   assert.deepEqual(cell.browseCalls.filter(c=>c.action==='storage.inspect').map(c=>c.args),[
    {progressive:true},{category:'workspaces',progressive:true,fromScanId:'audit-scan'}]);
   cell.browseStateIntact=true;
   if(settingsShell){
    const breadcrumb=page.getByRole('navigation',{name:'Storage navigation'}).getByRole('button',{name:'Storage',exact:true});
    cell.tabPaths.breadcrumb=await tabTo(page,breadcrumb,'Shift+Tab');
    await measure(cell,'breadcrumb',breadcrumb);
    await page.keyboard.press('Space');
    await expect(category).toBeVisible();
    await observeHeading(page,cell,'breadcrumbHandoff','Storage on this computer');
    cell.cachedReturnCalls=await calls(page);
    assert.equal(cell.cachedReturnCalls.filter(c=>c.action==='storage.inspect').length,2);
    await category.click();
    await expect(filter).toBeVisible();
    cell.pointerFocus=await active(page);
    assert.notEqual(cell.pointerFocus.tag,'H3','pointer activation must not move focus to heading');
    const {workspaces,...overviewOnly}=tree;
    await mount(page,{tree:overviewOnly,holdWorkspaceRead:true});
    await expect(category).toBeVisible();
    await tabTo(page,category);await page.keyboard.press('Enter');
    await page.waitForFunction(()=>!!window.u05ReleaseWorkspaceRead,null,{timeout:5000});
    await observeHeading(page,cell,'pendingHandoff','Review workspace folders');
    await tabTo(page,breadcrumb,'Shift+Tab');
    await page.evaluate(()=>window.u05ReleaseWorkspaceRead());
    await expect(page.getByRole('alert')).toContainText('U05 missing tree node');
    await expect(breadcrumb).toBeFocused();
    cell.newerFocusAfterError=await active(page);
    cell.delayedCalls=await calls(page);
   }
   await mount(page,{measurementError:true});
   const alert=page.getByRole('alert').filter({hasText:'U05 measurement error'});
   await expect(alert).toBeVisible();
   const refresh=page.getByRole('button',{name:'Refresh storage'});
   cell.tabPaths.refresh=await tabTo(page,refresh);await measure(cell,'refresh',refresh);
   await page.keyboard.press('Enter');
   await expect.poll(async()=>(await calls(page)).filter(c=>c.action==='storage.inspect').length).toBe(2);
   await expect(alert).toBeVisible();await measure(cell,'afterRefresh',refresh);
   cell.errorCalls=await calls(page);
   assert.deepEqual(cell.errorCalls.filter(c=>c.action==='storage.inspect').map(c=>c.args),[{progressive:true},{progressive:true}]);
   for(const call of [...cell.browseCalls,...cell.errorCalls,...(cell.delayedCalls||[]),...(cell.cachedReturnCalls||[])])assert.ok(['storage.inspect','storage.cleanup.read'].includes(call.action),`unexpected callback: ${call.action}`);
   assert.deepEqual(cell.pageErrors,[]);
   cell.errorStateIntact=true;
   cell.status=cell.measuredFailures.length?'measured-failure':'passed';
  }catch(error){cell.failure=String(error.stack||error);}
  finally{await context.close();report.cleanup.contexts.push(`${width}-${scheme}`);}
 }
}catch(error){report.failure=String(error.stack||error);}
finally{
 try{if(browser){await browser.close();report.cleanup.browser=true;}}
 catch(error){report.browserCloseError=String(error);}
 try{if(vite){await vite.close();report.cleanup.server=true;}}
 catch(error){report.serverCloseError=String(error);}
 await writeFile(resolve(output,'result.json'),JSON.stringify(report,null,2)+'\n');
}
console.log(JSON.stringify({cells:report.cells.map(({width,scheme,status,styleApplied,measuredFailures,failure})=>({width,scheme,status,styleApplied,measuredFailures,failure})),failure:report.failure,unexpectedRequests:report.unexpectedRequests,cleanup:report.cleanup}));
if(report.failure||report.cells.length!==4||report.cells.some(cell=>cell.status!=='passed')||report.unexpectedRequests.length||!report.cleanup.browser||!report.cleanup.server)process.exitCode=1;
