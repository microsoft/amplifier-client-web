// Run ONLY in the manager's owned paired Node22/browser environment.
// AMPLIFIER_TEST_ARTIFACTS is mandatory. Optional AMPLIFIER_TEST_APPEARANCE_CSS
// points to the exact selected exported appearance delta (recorded by hash).
// Optional MARKDOWN_READABILITY_SOURCE_REF=<40hex> runs identical assertions
// against committed production baseline bytes, without altering this checkout.
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import {tableSources} from './markdown-readability-fixtures.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),out=process.env.AMPLIFIER_TEST_ARTIFACTS;
if(!out)throw Error('Explicit AMPLIFIER_TEST_ARTIFACTS required');
const ref=process.env.MARKDOWN_READABILITY_SOURCE_REF;
if(ref&&!/^[a-f0-9]{40}$/.test(ref))throw Error('Use an exact committed source revision');
await mkdir(out,{recursive:true});
const hash=value=>createHash('sha256').update(value).digest('hex');
const files=['src/markdown.js','src/markdown-plugins.js','src/transcript-overflow.js','src/reference.css','src/markdown-content.css','src/conversation-rail.css','src/chat-presentation.css'];
const sources=Object.fromEntries(await Promise.all(files.map(async name=>[name,ref?execFileSync('git',['show',`${ref}:${name}`],{cwd:root,encoding:'utf8'}):await readFile(path.join(root,name),'utf8')])));
const delta=process.env.AMPLIFIER_TEST_APPEARANCE_CSS?await readFile(process.env.AMPLIFIER_TEST_APPEARANCE_CSS,'utf8'):'';
const report={tier:'SYNTHETIC_PRODUCTION_MARKDOWN_COMPONENT_NOT_HOST_OR_RELEASE_ACCEPTANCE',node:process.version,sourceRef:ref||null,sourceHashes:Object.fromEntries(Object.entries(sources).map(([name,text])=>[name,hash(text)])),fixtureHash:hash(await readFile(new URL('./markdown-readability-fixtures.mjs',import.meta.url))),deltaHash:delta?hash(delta):null,deltaStatus:delta?'SUPPLIED_NOT_VISUALLY_ACCEPTED':'UNRUN_NOT_SUPPLIED',cases:[],pageErrors:[],externalRequests:[]};
let vite,browser,context,page,origin;
const metrics=()=>page.locator('.a-table-scroll').evaluate(node=>{
 const table=node.querySelector('table'),frame=node.closest('.a-table-frame')||node.parentElement,button=frame.querySelector('button[aria-label="Copy Markdown source"]')||frame.querySelector('button');
 const rect=n=>{const r=n.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom}};
 const cell=table.querySelector('tbody td'),prose=cell?.nextElementSibling;
 const words={};
 if(cell)for(const word of ['instance','proof','Uninterrupted']){
  const target=word==='Uninterrupted'?prose:cell;
  if(!target)continue;
  const walker=document.createTreeWalker(target,NodeFilter.SHOW_TEXT);
  for(let text;text=walker.nextNode();){
   const start=text.textContent.indexOf(word);if(start<0)continue;
   const range=document.createRange();range.setStart(text,start);range.setEnd(text,start+word.length);
   words[word]=new Set([...range.getClientRects()].map(r=>Math.round(r.y))).size;
  }
 }
 const style=getComputedStyle(node),b=rect(button),v=rect(node);
 return{viewport:v,table:rect(table),frame:rect(frame),button:b,words,overflow:node.scrollWidth>node.clientWidth+1,tabIndex:node.tabIndex,label:node.getAttribute('aria-label'),role:node.getAttribute('role'),pageOverflow:document.documentElement.scrollWidth>innerWidth+1,proseHeight:prose?.getBoundingClientRect().height,proseLineHeight:prose?parseFloat(getComputedStyle(prose).lineHeight):null,buttonOverlap:b.x<v.right&&b.right>v.x&&b.y<v.bottom&&b.bottom>v.y,outlineStyle:style.outlineStyle,outlineWidth:parseFloat(style.outlineWidth),direction:style.direction,stickyFirst:frame.getAttribute('data-sticky-first'),scrollStart:frame.getAttribute('data-scroll-start'),scrollEnd:frame.getAttribute('data-scroll-end')};
});
async function show(name,config={}){
 await page.evaluate(({name,config,delta})=>window.markdownFixture.show({name,delta,...config}),{name,config,delta:config.appearance==='delta'?delta:''});
 await expect(page.locator('table')).toHaveCount(name==='reading'?0:1);
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
}
async function check(id,fn){
 const result={id};try{result.observed=await fn();result.status='PASS'}catch(error){result.status='FAIL';result.error=error.message}
 report.cases.push(result);console.log(JSON.stringify({id,status:result.status,error:result.error}));
}
function bounded(m){
 assert.equal(m.pageOverflow,false,'document must not horizontally overflow');
 assert.equal(m.buttonOverlap,false,'Copy must not cover the viewport');
 assert.equal(m.tabIndex,m.overflow?0:-1,'one overflow-only native scroll stop');
 assert.equal(m.label,m.overflow?'Scrollable table':null);
}
try{
 vite=await createServer({root,configFile:false,cacheDir:path.join(out,'vite-cache'),server:{host:'127.0.0.1',port:0,hmr:false},plugins:[{
  name:'fixed-markdown-readability',enforce:'pre',
  load(id){
   const name=path.relative(root,id.split('?')[0]);
   if(Object.hasOwn(sources,name))return id.includes('?raw')?`export default ${JSON.stringify(sources[name])}`:sources[name];
  },
  configureServer(server){server.middlewares.use((req,res,next)=>{
   if(req.url?.split('?')[0]!=='/markdown-readability')return next();
   res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Benign Markdown readability fixture</title></head><body><div id="root"></div><script type="module" src="/tests/markdown-readability-fixture.jsx"></script></body></html>');
  })},
 }]});
 await vite.listen();origin=new URL(vite.resolvedUrls.local[0]).origin;
 browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})});
 context=await browser.newContext({viewport:{width:820,height:1000}});
 await context.route('**/*',route=>{const url=new URL(route.request().url());if(url.origin===origin&&!url.pathname.startsWith('/api/'))return route.continue();report.externalRequests.push(url.origin+url.pathname);return route.abort()});
 page=await context.newPage();page.setDefaultTimeout(3000);page.on('pageerror',error=>report.pageErrors.push(error.message));
 await page.goto(origin+'/markdown-readability');await page.waitForFunction(()=>window.markdownFixture?.show);
 // All tests receive fixed, benign source only. Clipboard is instrumented at
 // the platform boundary, not by changing the production Copy implementation.
 await page.evaluate(()=>{window.copyWrites=[];window.copyDenied=false;Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{if(window.copyDenied)throw new DOMException('Synthetic refusal','NotAllowedError');window.copyWrites.push(text)}}})});
 await check('appearance-follows-module-content-cascade',async()=>{
  await show('reading',{scale:1,delta:'#amp-one .a-markdown h6{font-size:1.125em}'});
  await expect(page.locator('h6')).toHaveCSS('font-size','18px');
  return{equalSpecificityAppearanceAfterContent:true};
 });
 for(const appearance of ['reference',...(delta?['delta']:[])])for(const scheme of ['light','dark'])for(const width of [1440,820,500,390,320])for(const scale of [1,2]){
  await check(`${appearance}-${scheme}-${width}-${scale}x-words-and-prose`,async()=>{
   await page.setViewportSize({width,height:1000});await show('prose',{appearance,scheme,direction:'ltr',scale,scope:'chat'});
   const m=await metrics();bounded(m);assert.equal(m.words.instance,1);assert.equal(m.words.proof,1);
   assert.ok(m.proseHeight>m.proseLineHeight*2,'prose wraps rather than forcing max-content width');
   assert.equal(await page.locator('th').count(),2);assert.equal(await page.locator('thead th[scope=col]').count(),2);
   if(width===390&&scale===1)await page.screenshot({path:path.join(out,`${appearance}-${scheme}-390.png`),fullPage:true});
   return m;
  });
 }
 for(const width of [820,390,320])for(const scale of [1,2])for(const name of ['short','word','token','code','url','ten','twenty','cjk','rtl','empty']){
  await check(`${name}-${width}-${scale}x`,async()=>{
   await page.setViewportSize({width,height:1000});await show(name,{direction:name==='rtl'?'rtl':'ltr',scale,scheme:'light',appearance:'reference'});
   const m=await metrics();bounded(m);
   if(name==='short'&&width===820&&scale===1)assert.ok(m.table.width<m.viewport.width+1&&m.frame.width<width*.75,'short table is naturally sized');
   if(name==='word')assert.equal(m.words.Uninterrupted,1,'one ordinary word is never fragmented');
   if(['token','code','url','ten','twenty'].includes(name))assert.equal(m.overflow,true,'wide content scrolls locally');
   assert.ok(m.button.width>=36&&m.button.height>=36);return m;
  });
 }
 await check('overflow-native-keyboard-and-fit-replacement',async()=>{
  await page.setViewportSize({width:390,height:1000});await show('twenty',{direction:'ltr',scale:1});
  const scroll=page.locator('.a-table-scroll');await expect(scroll).toHaveAttribute('tabindex','0');
  await page.locator('#before').focus();await page.keyboard.press('Tab');await expect(page.getByRole('button',{name:'Expand table',exact:true})).toBeFocused();
  await page.keyboard.press('Tab');await expect(page.getByRole('button',{name:'Copy Markdown source',exact:true})).toBeFocused();
  await page.keyboard.press('Tab');await expect(scroll).toBeFocused();
  assert.ok((await metrics()).outlineWidth>0,'visible keyboard focus');
  const before=await scroll.evaluate(n=>n.scrollLeft);await page.keyboard.press('ArrowRight');
  await expect.poll(()=>scroll.evaluate(n=>n.scrollLeft)).toBeGreaterThan(before);
  await page.keyboard.press('Tab');await expect(page.locator('#after')).toBeFocused();
  await show('short');await expect(scroll).toHaveAttribute('tabindex','-1');
  return await metrics();
 });
 await check('overflow-resize-fit-and-back',async()=>{
  await page.setViewportSize({width:320,height:1000});await show('ten',{direction:'ltr'});
  await expect(page.locator('.a-table-scroll')).toHaveAttribute('tabindex','0');
  await page.setViewportSize({width:2000,height:1000});await expect(page.locator('.a-table-scroll')).toHaveAttribute('tabindex','-1');
  await page.setViewportSize({width:320,height:1000});await expect(page.locator('.a-table-scroll')).toHaveAttribute('tabindex','0');return await metrics();
 });
 await check('gfm-alignment-source-copy-denial-and-recovery',async()=>{
  await show('aligned',{direction:'ltr'});const button=page.getByRole('button',{name:'Copy Markdown source',exact:true});
  for(const [i,align] of ['left','center','right'].entries())await expect(page.locator('th').nth(i)).toHaveCSS('text-align',align);
  await button.focus();await page.keyboard.press('Enter');await expect(page.getByRole('status')).toHaveText('Copied.');
  assert.equal(await page.evaluate(()=>window.copyWrites.at(-1)),tableSources.aligned);
  await page.evaluate(()=>window.copyDenied=true);await button.click();await expect(page.getByRole('status')).toContainText('denied');
  assert.equal(await page.getByRole('status').evaluate(n=>getComputedStyle(n).opacity),'1');
  await page.evaluate(()=>window.copyDenied=false);await button.click();await expect(page.getByRole('status')).toHaveText('Copied.');
  return{exactCRLFSource:true,denialVisible:true,recovered:true};
 });
 for(const direction of ['ltr','rtl'])await check(`short-table-denial-bounds-${direction}`,async()=>{
  await show('short',{direction});await page.evaluate(()=>window.copyDenied=true);
  const button=page.getByRole('button',{name:'Copy Markdown source',exact:true});await button.focus();await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toContainText('denied');
  const bounds=await page.getByRole('status').evaluate(n=>{const r=n.getBoundingClientRect();return{left:r.left,right:r.right,width:r.width,viewport:innerWidth,opacity:getComputedStyle(n).opacity}});
  assert.ok(bounds.left>=0&&bounds.right<=bounds.viewport);assert.equal(bounds.opacity,'1');
  await page.evaluate(()=>window.copyDenied=false);return bounds;
 });
 await check('shared-chat-canvas-question-renderer',async()=>{
  for(const scope of ['chat','canvas','question']){await show('prose',{scope,direction:'ltr'});const m=await metrics();bounded(m);assert.equal(m.words.instance,1)}
  return{scopes:['chat','canvas','question'],hostWrappersNotQualified:true};
 });
 await check('reading-headings-lists-task-state-code-and-safe-link',async()=>{
  await show('reading',{scale:2});const body=await page.locator('.a-markdown').evaluate(n=>parseFloat(getComputedStyle(n).fontSize));
  for(const level of [5,6])assert.ok(await page.locator('h'+level).evaluate(n=>parseFloat(getComputedStyle(n).fontSize))>=body);
  for(const input of await page.locator('input[type=checkbox]').all())await expect(input).toBeDisabled();
  await expect(page.locator('input[type=checkbox]').first()).toBeChecked();
  await expect(page.locator('input[type=checkbox]').last()).not.toBeChecked();
  await expect(page.locator('ul ul')).toHaveCount(1);
  await expect(page.getByRole('link',{name:'safe link'})).toHaveAttribute('rel','noopener noreferrer');
  await expect(page.locator('pre code')).toHaveCSS('white-space','pre');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  return{semanticLevels:6,taskBoxesDisabled:true,codeLocalScroll:true};
 });
 await check('touch-copy-rtl-forced-colors-reduced-motion',async()=>{
  const touch=await browser.newContext({viewport:{width:390,height:900},hasTouch:true,isMobile:true,forcedColors:'active',reducedMotion:'reduce'});
  try{
   await touch.route('**/*',route=>{const url=new URL(route.request().url());if(url.origin===origin&&!url.pathname.startsWith('/api/'))return route.continue();report.externalRequests.push(url.origin+url.pathname);return route.abort()});
   const p=await touch.newPage();await p.goto(origin+'/markdown-readability');await p.waitForFunction(()=>window.markdownFixture?.show);
   await p.evaluate(()=>window.markdownFixture.show({name:'twenty',direction:'rtl',scale:2}));
   const button=p.getByRole('button',{name:'Copy Markdown source',exact:true});await expect(button).toHaveCSS('width','44px');await expect(button).toHaveCSS('height','44px');
   const overlap=await p.locator('.a-table-scroll').evaluate(n=>{const a=n.getBoundingClientRect(),b=n.closest('.a-table-frame').querySelector('button[aria-label="Copy Markdown source"]').getBoundingClientRect();return a.x<b.right&&a.right>b.x&&a.y<b.bottom&&a.bottom>b.y});
   assert.equal(overlap,false);await p.locator('.a-table-scroll').focus();
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   return{touch44:true,rtlNoOverlap:true,forcedColors:true,reducedMotion:true};
  }finally{await touch.close()}
 });
 await check('table-cell-bullets-sticky-first-col-and-expand-modal',async()=>{
  await page.setViewportSize({width:820,height:1000});await show('bullets',{direction:'ltr',scale:1,scheme:'dark'});
  assert.equal(await page.locator('.a-table-scroll td br').count(),2,'<br> bullets preserved inside cells');
  assert.equal(await page.locator('.a-table-scroll td ul li').count(),2,'<ul><li> bullets preserved inside cells');
  assert.equal(await page.locator('.a-table-scroll del').count(),0,'single tildes do not create strikethrough');
  // Open expanded table modal, switch Table <-> Cards, copy, and close via Escape restoring focus.
  const expandBtn=page.getByRole('button',{name:'Expand table',exact:true});
  await expandBtn.click();
  const dialog=page.getByRole('dialog');await expect(dialog).toBeVisible();
  await expect(dialog.locator('.a-table-dialog-meta')).toHaveText('3 columns · 2 rows');
  await dialog.getByRole('button',{name:'Cards',exact:true}).click();
  await expect(dialog.locator('.a-table-card')).toHaveCount(2);
  await dialog.getByRole('button',{name:'Table',exact:true}).click();
  await expect(dialog.locator('.a-table-dialog-scroll table')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(expandBtn).toBeFocused();
  // Verify sticky first column + scroll-edge cues on overflowing 20-column table.
  await show('twenty',{direction:'ltr',scale:1,scheme:'dark'});
  const mBefore=await metrics();
  assert.equal(mBefore.stickyFirst,'true','sticky first column activates when col 1 fits comfortably');
  assert.equal(mBefore.scrollEnd,'true','right scroll cue activates when columns overflow');
  await page.locator('.a-table-scroll').evaluate(n=>{n.scrollLeft=200});
  await expect.poll(async()=>(await metrics()).scrollStart).toBe('true');
  const firstColPos=await page.locator('.a-table-scroll tbody td:first-child').evaluate(n=>getComputedStyle(n).position);
  assert.equal(firstColPos,'sticky');
  return{cellBr:2,cellUlLi:2,modalTableAndCards:true,escapeRestoresFocus:true,stickyFirst:true};
 });
 await check('expanded-modal-2d-sticky-and-shared-first-col-guards',async()=>{
  // Tall & wide table inside Expand modal: .a-table-dialog-scroll owns BOTH axes so
  // thead th sticks flush at the top while scrolling down AND col 1 sticks while scrolling right.
  await page.setViewportSize({width:900,height:640});await show('tallWide',{direction:'ltr',scale:1,scheme:'dark'});
  await page.getByRole('button',{name:'Expand table',exact:true}).click();
  const dialog=page.getByRole('dialog');await expect(dialog).toBeVisible();
  const modalScroll=dialog.locator('.a-table-dialog-scroll');
  await expect(modalScroll).toHaveAttribute('data-sticky-header','true');
  await expect(modalScroll).toHaveAttribute('data-sticky-first','true');
  await expect(modalScroll).toHaveAttribute('tabindex','0');
  const beforeScroll=await modalScroll.evaluate(el=>{
   const sr=el.getBoundingClientRect(),th=el.querySelector('thead th').getBoundingClientRect();
   return{scrollHeight:el.scrollHeight,clientHeight:el.clientHeight,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,headerTopDelta:Math.round(th.top-sr.top)};
  });
  assert.ok(beforeScroll.scrollHeight>beforeScroll.clientHeight+100,'modal scroll container vertically overflows');
  assert.ok(beforeScroll.scrollWidth>beforeScroll.clientWidth+50,'modal scroll container horizontally overflows');
  await modalScroll.evaluate(el=>{el.scrollTop=320;el.scrollLeft=220});
  await expect(modalScroll).toHaveAttribute('data-scroll-top','true');
  await expect(modalScroll).toHaveAttribute('data-scroll-start','true');
  const afterScroll=await modalScroll.evaluate(el=>{
   const sr=el.getBoundingClientRect();
   const corner=el.querySelector('thead th:first-child').getBoundingClientRect();
   const col2=el.querySelector('thead th:nth-child(2)').getBoundingClientRect();
   const rowFirst=el.querySelector('tbody tr:nth-child(10) td:first-child').getBoundingClientRect();
   return{
    headerTopDelta:Math.round(corner.top-sr.top),
    col2TopDelta:Math.round(col2.top-sr.top),
    cornerLeftDelta:Math.round(corner.left-sr.left),
    rowFirstLeftDelta:Math.round(rowFirst.left-sr.left),
    scrollPaddingTop:parseFloat(getComputedStyle(el).scrollPaddingTop),
   };
  });
  assert.ok(Math.abs(afterScroll.headerTopDelta)<=2,`modal header stays pinned flush at top (got delta ${afterScroll.headerTopDelta})`);
  assert.ok(Math.abs(afterScroll.col2TopDelta)<=2,`modal col2 header stays pinned at top (got delta ${afterScroll.col2TopDelta})`);
  assert.ok(Math.abs(afterScroll.cornerLeftDelta)<=2,`modal corner stays pinned at left (got delta ${afterScroll.cornerLeftDelta})`);
  assert.ok(Math.abs(afterScroll.rowFirstLeftDelta)<=2,`modal col1 cell stays pinned at left (got delta ${afterScroll.rowFirstLeftDelta})`);
  assert.ok(afterScroll.scrollPaddingTop>=24,'scroll-padding-top protects focused elements from sticky header');
  // Short viewport (< 360px scrollport) disables vertical sticky header in the modal.
  await page.setViewportSize({width:900,height:320});
  await expect(modalScroll).not.toHaveAttribute('data-sticky-header','true');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  // Over-wide first column (> 240px) disables stickyFirst BOTH inline and in the Expand modal.
  await page.setViewportSize({width:760,height:700});await show('wideFirstCol',{direction:'ltr',scale:1,scheme:'dark'});
  const inlineWideFirst=await metrics();
  assert.equal(inlineWideFirst.overflow,true,'wideFirstCol overflows horizontally');
  assert.equal(inlineWideFirst.stickyFirst,null,'inline disables stickyFirst when col 1 exceeds 240px / 30%');
  await page.getByRole('button',{name:'Expand table',exact:true}).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.a-table-dialog-scroll')).not.toHaveAttribute('data-sticky-first','true');
  await page.keyboard.press('Escape');
  return{beforeScroll,afterScroll,shortModalDisabledStickyHeader:true,wideFirstColGuarded:true};
 });
 await check('inline-sticky-header-fade-mask-canvas-padding-and-focus-guard',async()=>{
  // 1) Chat .a-messages pane: non-overflowing tall table gets sticky header + overflow-x: clip,
  //    pins flush at top, suppresses top fade mask while pinned, restores fade after leaving.
  await page.setViewportSize({width:960,height:760});
  await show('tallFit',{direction:'ltr',scale:1,scheme:'dark',scope:'messages-pane'});
  const frame=page.locator('.a-table-frame');
  const pane=page.locator('.a-messages');
  await expect(frame).toHaveAttribute('data-sticky-header','true');
  const clipCheck=await page.locator('.a-table-scroll').evaluate(n=>({ox:getComputedStyle(n).overflowX,oy:getComputedStyle(n).overflowY}));
  assert.equal(clipCheck.ox,'clip','inline sticky header uses overflow-x: clip');
  assert.equal(clipCheck.oy,'visible','inline sticky header leaves overflow-y: visible');
  await pane.evaluate(el=>{el.scrollTop=420});
  await expect(pane).toHaveAttribute('data-sticky-header-pinned','true');
  await expect(frame).toHaveAttribute('data-sticky-pinned','true');
  const chatMid=await pane.evaluate(el=>{
   const pr=el.getBoundingClientRect(),th=el.querySelector('thead th').getBoundingClientRect();
   return{thDelta:Math.round(th.top-pr.top),fadeTop:getComputedStyle(el).getPropertyValue('--_a-transcript-fade-top').trim()};
  });
  assert.ok(Math.abs(chatMid.thDelta)<=2,`chat sticky header pins flush at pane top (delta ${chatMid.thDelta})`);
  assert.equal(chatMid.fadeTop,'0px','top fade mask suppresses while table header is pinned');
  // Focus on an earlier-row link stays unobstructed below the sticky header.
  const focusGuard=await pane.evaluate(el=>{
   const link=el.querySelector('tbody a');
   link.focus();
   const lr=link.getBoundingClientRect(),hr=el.querySelector('thead th').getBoundingClientRect();
   return{linkTop:Math.round(lr.top),headerBottom:Math.round(hr.bottom)};
  });
  assert.ok(focusGuard.linkTop>=focusGuard.headerBottom-1,`focused link stays clear of sticky header (${focusGuard.linkTop} >= ${focusGuard.headerBottom})`);
  // Clicking a body cell while pinned must NOT yank scrollTop back to the table top.
  await pane.evaluate(el=>{el.scrollTop=440});
  await expect(pane).toHaveAttribute('data-sticky-header-pinned','true');
  const scrollBeforeClick=await pane.evaluate(el=>Math.round(el.scrollTop));
  await page.locator('.a-table-scroll tbody tr:nth-child(8) td:nth-child(2)').click();
  const scrollAfterClick=await pane.evaluate(el=>Math.round(el.scrollTop));
  assert.equal(scrollAfterClick,scrollBeforeClick,'clicking a body cell while pinned must not jump scrollTop');
  // Scrolling completely past the table restores the top fade mask.
  await pane.evaluate(el=>{el.scrollTop=el.scrollHeight});
  await expect(pane).not.toHaveAttribute('data-sticky-header-pinned','true');
  await expect(frame).not.toHaveAttribute('data-sticky-pinned','true');

  // 2) Canvas padded pane (.a-canvas-preview { padding: 16px }): top: -16px pins header flush at top.
  await show('tallFit',{direction:'ltr',scale:1,scheme:'dark',scope:'canvas-pane'});
  await expect(frame).toHaveAttribute('data-sticky-header','true');
  const canvasPane=page.locator('.a-canvas-preview');
  await canvasPane.evaluate(el=>{el.scrollTop=320});
  const canvasMid=await canvasPane.evaluate(el=>{
   const pr=el.getBoundingClientRect(),th=el.querySelector('thead th').getBoundingClientRect();
   return{thDelta:Math.round(th.top-pr.top)};
  });
  assert.ok(Math.abs(canvasMid.thDelta)<=2,`canvas sticky header pins flush despite 16px pane padding (delta ${canvasMid.thDelta})`);

  // 3) Execution payload inside .a-messages opts OUT of sticky vertical headers.
  await show('tallFit',{direction:'ltr',scale:1,scheme:'dark',scope:'execution-pane'});
  await expect(frame).not.toHaveAttribute('data-sticky-header','true');

  // 4) Single-column table never qualifies for sticky header (colCount must not double-count header + body).
  await show('singleCol',{direction:'ltr',scale:1,scheme:'dark',scope:'messages-pane'});
  await expect(frame).not.toHaveAttribute('data-sticky-header','true');

  // 5) Horizontal sticky-first: scrollWidth is invariant before/after scrollStart (inset box-shadow, no border shift),
  //    header + body col-2 links clear pinned col 1 in LTR, RTL, and Expand modal, AND sweeping viewport width
  //    across the 30% sticky-first eligibility boundary settles without oscillation.
  await page.setViewportSize({width:700,height:640});
  await show('wideWithLinks',{direction:'ltr',scale:1,scheme:'dark',scope:'chat'});
  await expect(frame).toHaveAttribute('data-sticky-first','true');
  const widthBeforeScroll=await page.locator('.a-table-scroll').evaluate(el=>el.scrollWidth);
  await page.locator('.a-table-scroll').evaluate(el=>{el.scrollLeft=120});
  await expect(frame).toHaveAttribute('data-scroll-start','true');
  const widthAfterScroll=await page.locator('.a-table-scroll').evaluate(el=>el.scrollWidth);
  assert.equal(widthAfterScroll,widthBeforeScroll,'scrollStart must not alter table scrollWidth');
  const horizFocus=await page.locator('.a-table-scroll').evaluate(el=>{
   const bodyLink=el.querySelector('tbody tr:first-child td:nth-child(2) a');
   bodyLink.focus();
   const blr=bodyLink.getBoundingClientRect(),bFirst=el.querySelector('tbody tr:first-child td:first-child').getBoundingClientRect();
   el.scrollLeft=140;
   const headLink=el.querySelector('thead th:nth-child(2) a');
   headLink.focus();
   const hlr=headLink.getBoundingClientRect(),hFirst=el.querySelector('thead th:first-child').getBoundingClientRect();
   return{
    bodyLeft:Math.round(blr.left),bodyFirstRight:Math.round(bFirst.right),
    headLeft:Math.round(hlr.left),headFirstRight:Math.round(hFirst.right),
   };
  });
  assert.ok(horizFocus.bodyLeft>=horizFocus.bodyFirstRight-1,`col-2 body link clears pinned col 1 (${horizFocus.bodyLeft} >= ${horizFocus.bodyFirstRight})`);
  assert.ok(horizFocus.headLeft>=horizFocus.headFirstRight-1,`col-2 header link clears pinned col 1 (${horizFocus.headLeft} >= ${horizFocus.headFirstRight})`);

  // RTL horizontal focus clearance in browser.
  await show('wideWithLinks',{direction:'rtl',scale:1,scheme:'dark',scope:'chat'});
  await expect(frame).toHaveAttribute('data-sticky-first','true');
  const rtlFocus=await page.locator('.a-table-scroll').evaluate(el=>{
   el.scrollLeft=-140;
   const bodyLink=el.querySelector('tbody tr:first-child td:nth-child(2) a');
   bodyLink.focus();
   const blr=bodyLink.getBoundingClientRect(),bFirst=el.querySelector('tbody tr:first-child td:first-child').getBoundingClientRect();
   return{bodyRight:Math.round(blr.right),bodyFirstLeft:Math.round(bFirst.left)};
  });
  assert.ok(rtlFocus.bodyRight<=rtlFocus.bodyFirstLeft+1,`RTL col-2 link clears pinned right col 1 (${rtlFocus.bodyRight} <= ${rtlFocus.bodyFirstLeft})`);

  // Expand modal horizontal focus clearance + scrolled container focus (no jump).
  await show('wideWithLinks',{direction:'ltr',scale:1,scheme:'dark',scope:'chat'});
  await page.getByRole('button',{name:'Expand table',exact:true}).click();
  const modalScrollWide=page.getByRole('dialog').locator('.a-table-dialog-scroll');
  await expect(modalScrollWide).toHaveAttribute('data-sticky-first','true');
  const modalHorizFocus=await modalScrollWide.evaluate(el=>{
   el.scrollLeft=140;
   const headLink=el.querySelector('thead th:nth-child(2) a');
   headLink.focus();
   const hlr=headLink.getBoundingClientRect(),hFirst=el.querySelector('thead th:first-child').getBoundingClientRect();
   return{headLeft:Math.round(hlr.left),headFirstRight:Math.round(hFirst.right)};
  });
  assert.ok(modalHorizFocus.headLeft>=modalHorizFocus.headFirstRight-1,`modal col-2 header link clears pinned col 1 (${modalHorizFocus.headLeft} >= ${modalHorizFocus.headFirstRight})`);
  await page.keyboard.press('Escape');

  // Width-boundary sweep across sticky-first eligibility threshold settles cleanly with zero oscillation.
  await show('wideWithLinks',{direction:'ltr',scale:1,scheme:'dark',scope:'chat'});
  const col1W=await page.locator('.a-table-scroll tbody tr:first-child td:first-child').evaluate(el=>Math.round(el.getBoundingClientRect().width));
  const boundaryWidth=Math.max(320,Math.round(col1W/0.30)+48);
  const boundaryTrace=[];
  for(let w=boundaryWidth-4;w<=boundaryWidth+4;w++){
   await page.setViewportSize({width:w,height:640});
   const samples=await page.locator('.a-table-frame').evaluate(async el=>{
    const seen=[];
    for(let i=0;i<3;i++){
     await new Promise(r=>requestAnimationFrame(()=>r()));
     seen.push(el.getAttribute('data-sticky-first')||'false');
    }
    return seen;
   });
   assert.equal(new Set(samples.slice(-2)).size,1,`sticky-first settled without oscillation at viewport width ${w}: ${samples.join(',')}`);
   boundaryTrace.push({w,state:samples.at(-1)});
  }

  // Focusing the scrolled Expand modal scroll container itself must not jump scrollTop.
  await page.setViewportSize({width:700,height:640});
  await show('tallWide',{direction:'ltr',scale:1,scheme:'dark',scope:'chat'});
  await page.getByRole('button',{name:'Expand table',exact:true}).click();
  const modalScroll=page.getByRole('dialog').locator('.a-table-dialog-scroll');
  await expect(modalScroll).toHaveAttribute('data-sticky-header','true');
  await modalScroll.evaluate(el=>{el.scrollTop=300});
  await modalScroll.focus();
  const modalScrollAfterFocus=await modalScroll.evaluate(el=>Math.round(el.scrollTop));
  assert.equal(modalScrollAfterFocus,300,'focusing scrolled modal region must not jump scrollTop');
  await page.keyboard.press('Escape');
  return{clipCheck,chatMid,focusGuard,scrollAfterClick,canvasMid,executionOptedOut:true,singleColExcluded:true,widthAfterScroll,horizFocus,rtlFocus,modalHorizFocus,boundaryTrace,modalScrollAfterFocus};
 });
 assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.externalRequests,[]);
}catch(error){report.setupOrFatalFailure=error.stack;process.exitCode=1}
finally{
 report.pass=report.cases.filter(row=>row.status==='PASS').length;report.fail=report.cases.filter(row=>row.status==='FAIL').length;
 if(report.fail)process.exitCode=1;
 await context?.close();await browser?.close();await vite?.close();
 report.resourcesClosed=true;report.finishedAt=new Date().toISOString();
 await writeFile(path.join(out,'result.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({pass:report.pass,fail:report.fail,fatal:report.setupOrFatalFailure,deltaStatus:report.deltaStatus}));
}