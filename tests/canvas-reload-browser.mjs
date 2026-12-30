// Headless Chromium browser check for Canvas toolbar Reload button, focused
// Cmd+R/Ctrl+R shortcut scoping, Cmd+Shift+R pass-through, dirty-edit guard
// preservation, and light/dark mode accessibility.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createServer} from 'vite';
import {chromium} from 'playwright';

const root=process.cwd();
const outDir=process.env.AMPLIFIER_TEST_ARTIFACTS||'';
const resolveChromiumExecutable=async()=>{
 for(const candidate of [process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,process.env.CHROMIUM_EXECUTABLE_PATH,'/usr/local/bin/chromium','/usr/bin/chromium']){
  if(!candidate)continue;
  try{await fs.access(candidate);return candidate}catch{}
 }
 return undefined;
};
const executablePath=await resolveChromiumExecutable();

let htmlServeCount=0;

function parseRgb(str,backdrop=null){
 const m=String(str||'').match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
 if(m){
  const alpha=m[4]===undefined?1:Number(m[4]);
  const rgb=[Number(m[1]),Number(m[2]),Number(m[3])];
  if(alpha<1&&backdrop)return rgb.map((c,i)=>Math.round(c*alpha+backdrop[i]*(1-alpha)));
  return rgb;
 }
 const srgb=String(str||'').match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)/);
 if(srgb){
  const alpha=srgb[4]===undefined?1:Number(srgb[4]);
  const rgb=[Math.round(Number(srgb[1])*255),Math.round(Number(srgb[2])*255),Math.round(Number(srgb[3])*255)];
  if(alpha<1&&backdrop)return rgb.map((c,i)=>Math.round(c*alpha+backdrop[i]*(1-alpha)));
  return rgb;
 }
 return null;
}

function relLuminance([r,g,b]){
 const lin=[r,g,b].map(v=>{
  const s=v/255;
  return s<=0.03928?s/12.92:((s+0.055)/1.055)**2.4;
 });
 return 0.2126*lin[0]+0.7152*lin[1]+0.0722*lin[2];
}

function contrastRatio(fg,bg){
 const l1=relLuminance(fg),l2=relLuminance(bg);
 return (Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05);
}

const server=await createServer({
 root,
 configFile:path.join(root,'vite.config.js'),
 server:{host:'127.0.0.1',port:0,strictPort:false},
 logLevel:'error',
 plugins:[{
  name:'canvas-reload-fixture-api',
  configureServer(devServer){
   devServer.middlewares.use((req,res,next)=>{
    const url=new URL(req.url,'http://127.0.0.1');
    if(url.pathname==='/favicon.ico'){
     res.writeHead(204);
     res.end();
     return;
    }
    if(url.pathname.startsWith('/api/canvas/')&&url.pathname.endsWith('/document')){
     htmlServeCount+=1;
     const reload=url.searchParams.get('reload')||'0';
     res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
     res.end(`<!doctype html><html><body style="font-family:sans-serif;padding:16px"><h1 id="doc-title">Rendered HTML #${htmlServeCount}</h1><p id="doc-reload">reload=${reload}</p></body></html>`);
     return;
    }
    next();
   });
  },
 }],
});
await server.listen();
const {port}=server.httpServer.address();
const baseUrl=`http://127.0.0.1:${port}`;

const launchOptions={headless:true,...(executablePath?{executablePath}:{})};
const browser=await chromium.launch(launchOptions);
const results={
 browserVersion:browser.version(),
 launchOptions:{headless:true,executablePath:executablePath||'playwright-bundled'},
 cases:[],
 consoleErrors:[],
 pageErrors:[],
};

try{
 const context=await browser.newContext({viewport:{width:1280,height:800}});
 const page=await context.newPage();
 page.on('console',msg=>{if(msg.type()==='error')results.consoleErrors.push(msg.text())});
 page.on('pageerror',err=>results.pageErrors.push(String(err)));

 await page.goto(`${baseUrl}/tests/canvas-reload-fixture.html`,{waitUntil:'networkidle'});
 await page.waitForSelector('.a-canvas-head button.a-canvas-reload[data-canvas-reload="true"]');
 await page.waitForSelector('iframe.a-canvas-html');

 // Sentinel on the top-level window proves the parent Amplifier window NEVER reloaded.
 await page.evaluate(()=>{window.__parentSentinel='alive-1'});

 // Case 1: Explicit Reload button in unified Canvas header re-renders HTML preview via canvas.view reload
 const reloadBtn=page.locator('.a-canvas-head button.a-canvas-reload[data-canvas-reload="true"]');
 assert.equal(await reloadBtn.count(),1,'Expected exactly one Reload button in unified Canvas header');
 const btnMeta=await reloadBtn.evaluate(el=>({
  ariaLabel:el.getAttribute('aria-label'),
  ariaKeyshortcuts:el.getAttribute('aria-keyshortcuts'),
  title:el.getAttribute('title'),
  tooltip:el.getAttribute('data-tooltip'),
  action:el.getAttribute('data-action'),
  rect:el.getBoundingClientRect().toJSON(),
 }));
 assert.equal(btnMeta.ariaLabel,'Reload canvas preview');
 assert.match(btnMeta.ariaKeyshortcuts,/^(Meta|Control)\+R$/);
 assert.match(btnMeta.title,/Reload canvas preview \((Cmd|Ctrl)\+R\)/);
 assert.equal(btnMeta.tooltip,btnMeta.title);
 assert.equal(btnMeta.action,'canvas.view');
 assert.ok(btnMeta.rect.width>=24&&btnMeta.rect.height>=24,'Reload button must have accessible hit area');

 const countBeforeClick=htmlServeCount;
 const srcBeforeClick=await page.locator('iframe.a-canvas-html').getAttribute('src');
 const nextDocResponse=page.waitForResponse(res=>res.url().includes('/api/canvas/')&&res.url().includes('/document')&&res.status()===200);
 await reloadBtn.click();
 await nextDocResponse;
 await page.waitForFunction(prev=>document.querySelector('iframe.a-canvas-html')?.getAttribute('src')!==prev,srcBeforeClick);
 const srcAfterClick=await page.locator('iframe.a-canvas-html').getAttribute('src');
 assert.match(srcAfterClick,/reload=\d+/);
 assert.ok(htmlServeCount>countBeforeClick,`Expected HTML preview server reload (${htmlServeCount} > ${countBeforeClick})`);
 assert.equal(await page.evaluate(()=>window.__parentSentinel),'alive-1','Parent window must NOT reload');
 const clickCalls=await page.evaluate(()=>window.canvasReloadFixture.calls.filter(c=>c.action==='canvas.views.command'&&c.args?.action==='canvas.view'&&c.args?.args?.patch?.reload));
 assert.equal(clickCalls.length,1,'Expected 1 canvas.view reload dispatch after button click');
 results.cases.push({name:'toolbar_reload_button_click',pass:true,htmlServeCount,srcAfterClick,btnMeta});

 // Case 2: Platform-strict focused-Canvas Cmd/Ctrl+R intercepts default reload; combined Meta+Ctrl+R passes through
 const primaryMod=btnMeta.ariaKeyshortcuts==='Meta+R'?'Meta':'Control';
 const otherMod=primaryMod==='Meta'?'Control':'Meta';
 await page.evaluate(()=>window.canvasReloadFixture.clearCalls());
 await reloadBtn.focus();
 const prevSrc=await page.locator('iframe.a-canvas-html').getAttribute('src');
 const prevServe=htmlServeCount;
 const modDocResponse=page.waitForResponse(res=>res.url().includes('/api/canvas/')&&res.url().includes('/document')&&res.status()===200);
 const outcome=await page.evaluate(mod=>{
  const target=document.activeElement;
  const ev=new KeyboardEvent('keydown',{
   key:'r',
   code:'KeyR',
   metaKey:mod==='Meta',
   ctrlKey:mod==='Control',
   shiftKey:false,
   altKey:false,
   bubbles:true,
   cancelable:true,
  });
  target.dispatchEvent(ev);
  return {defaultPrevented:ev.defaultPrevented,activeTag:target?.tagName,inHeader:!!target?.closest('.a-canvas-head')};
 },primaryMod);
 assert.equal(outcome.inHeader,true);
 assert.equal(outcome.defaultPrevented,true,`Focused Canvas ${primaryMod}+r must call preventDefault`);
 await modDocResponse;
 await page.waitForFunction(prev=>document.querySelector('iframe.a-canvas-html')?.getAttribute('src')!==prev,prevSrc);
 assert.ok(htmlServeCount>prevServe,`Focused ${primaryMod}+r must reload HTML preview`);
 assert.equal(await page.evaluate(()=>window.__parentSentinel),'alive-1','Parent window must NOT reload');
 const modCalls=await page.evaluate(()=>window.canvasReloadFixture.calls.filter(c=>c.action==='canvas.views.command'&&c.args?.action==='canvas.view'&&c.args?.args?.patch?.reload));
 assert.equal(modCalls.length,1,`Expected 1 canvas.view reload dispatch for focused ${primaryMod}+r`);
 results.cases.push({name:`focused_canvas_${primaryMod.toLowerCase()}_r`,pass:true,defaultPrevented:outcome.defaultPrevented,htmlServeCount});

 // Case 2b: Combined Meta+Ctrl+R, non-platform modifier, and concealed preview pass through untouched
 await page.evaluate(()=>window.canvasReloadFixture.clearCalls());
 await reloadBtn.focus();
 const extraModifierChecks=await page.evaluate(other=>{
  const target=document.activeElement;
  const bothEv=new KeyboardEvent('keydown',{key:'r',code:'KeyR',metaKey:true,ctrlKey:true,bubbles:true,cancelable:true});
  target.dispatchEvent(bothEv);
  const wrongEv=new KeyboardEvent('keydown',{key:'r',code:'KeyR',metaKey:other==='Meta',ctrlKey:other==='Control',bubbles:true,cancelable:true});
  target.dispatchEvent(wrongEv);
  return {bothPrevented:bothEv.defaultPrevented,wrongPrevented:wrongEv.defaultPrevented};
 },otherMod);
 assert.equal(extraModifierChecks.bothPrevented,false,'Meta+Ctrl+R must pass through');
 assert.equal(extraModifierChecks.wrongPrevented,false,'Non-platform modifier must pass through');
 assert.equal(await page.evaluate(()=>window.canvasReloadFixture.calls.length),0);

 // Concealed Canvas slot (Overview covering artifact) must NOT intercept shortcut
 await page.evaluate(()=>window.canvasReloadFixture.setConcealed(true));
 await page.waitForSelector('.a-canvas-overview-page:not([hidden])');
 await page.locator('.a-canvas-overview-page').focus();
 const concealedPrevented=await page.evaluate(mod=>{
  const target=document.activeElement;
  const ev=new KeyboardEvent('keydown',{key:'r',code:'KeyR',metaKey:mod==='Meta',ctrlKey:mod==='Control',bubbles:true,cancelable:true});
  target.dispatchEvent(ev);
  return ev.defaultPrevented;
 },primaryMod);
 assert.equal(concealedPrevented,false,'Concealed artifact slot must NOT intercept Cmd/Ctrl+R');
 assert.equal(await page.evaluate(()=>window.canvasReloadFixture.calls.length),0);
 await page.evaluate(()=>window.canvasReloadFixture.setConcealed(false));
 await page.waitForSelector('button[data-canvas-reload="true"]');
 results.cases.push({name:'concealed_and_combined_modifier_passthrough',pass:true,...extraModifierChecks,concealedPrevented});

 // Case 3: Unfocused Cmd+R / Ctrl+R (focus in chat composer outside Canvas) is NOT intercepted
 await page.evaluate(()=>window.canvasReloadFixture.clearCalls());
 await page.locator('#chat-composer').focus();
 const unfocusedOutcome=await page.evaluate(()=>{
  const composer=document.getElementById('chat-composer');
  const metaEv=new KeyboardEvent('keydown',{key:'r',code:'KeyR',metaKey:true,bubbles:true,cancelable:true});
  composer.dispatchEvent(metaEv);
  const ctrlEv=new KeyboardEvent('keydown',{key:'r',code:'KeyR',ctrlKey:true,bubbles:true,cancelable:true});
  composer.dispatchEvent(ctrlEv);
  return {metaPrevented:metaEv.defaultPrevented,ctrlPrevented:ctrlEv.defaultPrevented,activeId:document.activeElement?.id};
 });
 assert.equal(unfocusedOutcome.activeId,'chat-composer');
 assert.equal(unfocusedOutcome.metaPrevented,false,'Unfocused Meta+r must NOT be intercepted');
 assert.equal(unfocusedOutcome.ctrlPrevented,false,'Unfocused Control+r must NOT be intercepted');
 const unfocusedCalls=await page.evaluate(()=>window.canvasReloadFixture.calls.length);
 assert.equal(unfocusedCalls,0,'Unfocused Cmd/Ctrl+R must not dispatch Canvas reload');
 results.cases.push({name:'unfocused_cmd_ctrl_r_passthrough',pass:true,...unfocusedOutcome});

 // Case 4: Cmd+Shift+R, Ctrl+Shift+R, and Alt+Meta+R pass through even when focus is inside Canvas
 await page.evaluate(()=>window.canvasReloadFixture.clearCalls());
 await reloadBtn.focus();
 const modifierPassthrough=await page.evaluate(()=>{
  const target=document.activeElement;
  const shiftEv=new KeyboardEvent('keydown',{key:'R',code:'KeyR',metaKey:true,shiftKey:true,bubbles:true,cancelable:true});
  target.dispatchEvent(shiftEv);
  const ctrlShiftEv=new KeyboardEvent('keydown',{key:'R',code:'KeyR',ctrlKey:true,shiftKey:true,bubbles:true,cancelable:true});
  target.dispatchEvent(ctrlShiftEv);
  const altEv=new KeyboardEvent('keydown',{key:'r',code:'KeyR',metaKey:true,altKey:true,bubbles:true,cancelable:true});
  target.dispatchEvent(altEv);
  return {
   metaShiftPrevented:shiftEv.defaultPrevented,
   ctrlShiftPrevented:ctrlShiftEv.defaultPrevented,
   altPrevented:altEv.defaultPrevented,
  };
 });
 assert.equal(modifierPassthrough.metaShiftPrevented,false,'Cmd+Shift+R must pass through');
 assert.equal(modifierPassthrough.ctrlShiftPrevented,false,'Ctrl+Shift+R must pass through');
 assert.equal(modifierPassthrough.altPrevented,false,'Alt+Meta+R must pass through');
 assert.equal(await page.evaluate(()=>window.canvasReloadFixture.calls.length),0,'Hard reload modifiers must not dispatch Canvas reload');
 results.cases.push({name:'hard_reload_modifier_passthrough',pass:true,...modifierPassthrough});

 // Case 5: Dirty-edit guard preserves unsaved edits on both button click and Cmd+R
 await page.evaluate(()=>{
  window.canvasReloadFixture.clearCalls();
  window.canvasReloadFixture.setDirty(true);
 });
 await page.waitForFunction(()=>window.canvasReloadFixture.getState().canvasWorkspace.views.some(v=>v.dirty));
 const dirtyServeBefore=htmlServeCount;
 await reloadBtn.click();
 await page.waitForSelector('.a-canvas-panel [role="alert"]');
 const alertText=await page.locator('.a-canvas-panel [role="alert"]').first().textContent();
 assert.match(alertText,/unfinished Canvas edits/i);
 assert.equal(await page.evaluate(()=>window.canvasReloadFixture.calls.length),0,'Dirty view must block Reload button dispatch');
 assert.equal(htmlServeCount,dirtyServeBefore,'Dirty view must not reload iframe');

 await reloadBtn.focus();
 const dirtyKeyPrevented=await page.evaluate(mod=>{
  const ev=new KeyboardEvent('keydown',{key:'r',code:'KeyR',metaKey:mod==='Meta',ctrlKey:mod==='Control',bubbles:true,cancelable:true});
  document.activeElement.dispatchEvent(ev);
  return ev.defaultPrevented;
 },primaryMod);
 assert.equal(dirtyKeyPrevented,true,'Focused platform Cmd/Ctrl+R still prevents full-page reload when dirty');
 assert.equal(await page.evaluate(()=>window.canvasReloadFixture.calls.length),0,'Dirty view must block Cmd+R Canvas reload dispatch');
 assert.equal(htmlServeCount,dirtyServeBefore);
 results.cases.push({name:'dirty_edit_guard_preserved',pass:true,alertText});

 // Case 6: Markdown/file preview reload via Reload button updates reload epoch
 await page.evaluate(()=>{
  window.canvasReloadFixture.clearCalls();
  window.canvasReloadFixture.setKind('markdown');
 });
 await page.waitForSelector('.a-canvas-preview');
 await reloadBtn.click();
 await page.waitForFunction(()=>!!document.querySelector('.a-canvas-preview')?.getAttribute('data-reload-epoch'));
 const mdEpoch=await page.locator('.a-canvas-preview').getAttribute('data-reload-epoch');
 assert.match(mdEpoch,/^\d+$/);
 results.cases.push({name:'markdown_file_preview_reload',pass:true,reloadEpoch:mdEpoch});

 // Case 7: Light and dark mode accessibility (visible focus outline, contrast, hit area, screenshots)
 for(const scheme of ['light','dark']){
  await page.evaluate(next=>{
   window.canvasReloadFixture.setKind('html');
   window.canvasReloadFixture.setScheme(next);
  },scheme);
  await page.waitForSelector(`#amp-one[data-theme-scheme="${scheme}"]`);
  await reloadBtn.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  const a11y=await reloadBtn.evaluate(el=>{
   const style=getComputedStyle(el);
   const panel=el.closest('.a-canvas-panel');
   const panelStyle=getComputedStyle(panel);
   const rect=el.getBoundingClientRect();
   const panelRect=panel.getBoundingClientRect();
   return {
    color:style.color,
    backgroundColor:style.backgroundColor,
    panelBg:panelStyle.backgroundColor,
    outlineStyle:style.outlineStyle,
    outlineWidth:style.outlineWidth,
    boxShadow:style.boxShadow,
    withinPanel:rect.left>=panelRect.left&&rect.right<=panelRect.right&&rect.top>=panelRect.top&&rect.bottom<=panelRect.bottom,
    rect:rect.toJSON(),
    panelRect:panelRect.toJSON(),
   };
  });
  assert.equal(a11y.withinPanel,true,`Reload button must not be clipped in ${scheme} mode: btn=${JSON.stringify(a11y.rect)} panel=${JSON.stringify(a11y.panelRect)}`);
  const fg=parseRgb(a11y.color);
  const panelRgb=parseRgb(a11y.panelBg);
  const bg=parseRgb(a11y.backgroundColor&&a11y.backgroundColor!=='rgba(0, 0, 0, 0)'?a11y.backgroundColor:a11y.panelBg,panelRgb)||panelRgb;
  assert.ok(fg&&bg,`Expected parseable rgb colors in ${scheme} mode, got fg=${a11y.color} bg=${a11y.backgroundColor}/${a11y.panelBg}`);
  const ratio=contrastRatio(fg,bg);
  assert.ok(ratio>=3,`Expected accessible icon contrast >= 3:1 in ${scheme} mode, got ${ratio}`);
  if(outDir){
   await fs.mkdir(outDir,{recursive:true});
   await page.screenshot({path:path.join(outDir,`canvas-reload-${scheme}.png`)});
  }
  results.cases.push({name:`a11y_${scheme}_mode`,pass:true,contrastRatio:ratio?Number(ratio.toFixed(2)):null,withinPanel:a11y.withinPanel,rect:a11y.rect});
 }

 // Case 8: Coarse-pointer / narrow compact Canvas header at 340px and 390px
 // Secondary actions fold into More (...) leaving 5 crisp non-overlapping >=44px touch buttons
 for(const width of [340,390]){
  const touchContext=await browser.newContext({viewport:{width,height:800},hasTouch:true,isMobile:true});
  try{
   const touchPage=await touchContext.newPage();
   touchPage.on('console',msg=>{if(msg.type()==='error')results.consoleErrors.push(msg.text())});
   touchPage.on('pageerror',err=>results.pageErrors.push(String(err)));
   await touchPage.goto(`${baseUrl}/tests/canvas-reload-fixture.html?canvasWidth=${width}`,{waitUntil:'networkidle'});
   await touchPage.waitForSelector('#workspace-canvas[data-compact-actions="true"]');
   const headerReport=await touchPage.evaluate(()=>{
    const coarse=window.matchMedia('(pointer: coarse)').matches;
    const panel=document.querySelector('#workspace-canvas');
    const head=panel.querySelector('.a-canvas-head');
    const headRect=head.getBoundingClientRect();
    const visibleButtons=[...head.querySelectorAll('button')].filter(btn=>{
     const r=btn.getBoundingClientRect();
     return r.width>0&&r.height>0&&!btn.closest('[hidden]');
    }).map(btn=>{
     const r=btn.getBoundingClientRect();
     const cx=r.left+r.width/2,cy=r.top+r.height/2;
     const hit=document.elementFromPoint(cx,cy);
     return {
      label:btn.getAttribute('aria-label')||btn.textContent.trim(),
      left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height,
      cx,cy,
      hitSelf:!!hit&&btn.contains(hit),
      hitDesc:hit?`${hit.tagName}.${hit.className}`:null,
     };
    });
    return {
     coarse,
     navigation:panel.getAttribute('data-navigation'),
     compactActions:panel.getAttribute('data-compact-actions'),
     headRect:{left:headRect.left,right:headRect.right,width:headRect.width,height:headRect.height},
     overflowX:head.scrollWidth>head.clientWidth+1,
     visibleButtons,
    };
   });
   assert.equal(headerReport.coarse,true,`Expected (pointer: coarse) match at ${width}px`);
   assert.equal(headerReport.navigation,'compact',`Expected compact navigation at ${width}px`);
   assert.equal(headerReport.compactActions,'true',`Expected compact actions folded at ${width}px`);
   assert.equal(headerReport.overflowX,false,`Canvas header must not overflow horizontally at ${width}px`);
   assert.deepEqual(
    headerReport.visibleButtons.map(b=>b.label),
    ['Chat overview','Open documents, 1 open, HTML Preview','Open file or website in Canvas','More canvas options','Focus canvas'],
    `Expected exactly 5 touch controls at ${width}px, got ${JSON.stringify(headerReport.visibleButtons)}`,
   );
   for(let i=0;i<headerReport.visibleButtons.length;i++){
    const b=headerReport.visibleButtons[i];
    assert.ok(b.width>=43.5&&b.height>=43.5,`Control "${b.label}" must be >=44px touch target at ${width}px: ${JSON.stringify(b)}`);
    assert.ok(b.left>=headerReport.headRect.left-0.5&&b.right<=headerReport.headRect.right+0.5,`Control "${b.label}" must stay inside header at ${width}px: ${JSON.stringify(b)} vs ${JSON.stringify(headerReport.headRect)}`);
    assert.equal(b.hitSelf,true,`Center hit test for "${b.label}" must hit itself at ${width}px (got ${b.hitDesc})`);
    if(i>0){
     const prev=headerReport.visibleButtons[i-1];
     assert.ok(prev.right<=b.left+0.5,`Zero overlap between "${prev.label}" (right=${prev.right}) and "${b.label}" (left=${b.left}) at ${width}px`);
    }
   }
   // Tap center of More (...) button and confirm folded secondary actions appear with >=44px touch rows
   const moreBtnInfo=headerReport.visibleButtons.find(b=>b.label==='More canvas options');
   await touchPage.touchscreen.tap(moreBtnInfo.cx,moreBtnInfo.cy);
   await touchPage.waitForSelector('[role="menu"][aria-label="More canvas options"]');
   const menuRows=await touchPage.locator('[role="menu"][aria-label="More canvas options"] [role="menuitem"]').evaluateAll(els=>els.map(el=>({
    text:el.textContent.trim(),
    height:el.getBoundingClientRect().height,
   })));
   const menuItems=menuRows.map(r=>r.text);
   assert.ok(menuItems.some(t=>t.includes('Reload')),`Folded Reload must appear in More menu at ${width}px: ${JSON.stringify(menuItems)}`);
   assert.ok(menuItems.some(t=>t.includes('View source')),`Folded View source must appear in More menu at ${width}px: ${JSON.stringify(menuItems)}`);
   assert.ok(menuItems.some(t=>t.includes('Copy content')),`Folded Copy content must appear in More menu at ${width}px: ${JSON.stringify(menuItems)}`);
   assert.ok(menuItems.some(t=>t.includes('Download')),`Folded Download must appear in More menu at ${width}px: ${JSON.stringify(menuItems)}`);
   for(const row of menuRows){
    assert.ok(row.height>=43.5,`Folded More menu item "${row.text}" must be >=44px tall on coarse pointer at ${width}px, got ${row.height}`);
   }
   await touchPage.keyboard.press('Escape');
   // Open Documents popover and confirm its document option rows are also >=44px tall
   const docsBtnInfo=headerReport.visibleButtons.find(b=>b.label.startsWith('Open documents'));
   await touchPage.touchscreen.tap(docsBtnInfo.cx,docsBtnInfo.cy);
   await touchPage.waitForSelector('[role="dialog"][aria-label="Documents in this chat"] .a-canvas-popover-row');
   const docRows=await touchPage.locator('[role="dialog"][aria-label="Documents in this chat"] .a-canvas-popover-row').evaluateAll(els=>els.map(el=>({
    text:el.textContent.trim(),
    height:el.getBoundingClientRect().height,
   })));
   assert.ok(docRows.length>=1,`Expected at least 1 document row in popover at ${width}px`);
   for(const row of docRows){
    assert.ok(row.height>=43.5,`Documents popover row "${row.text}" must be >=44px tall on coarse pointer at ${width}px, got ${row.height}`);
   }
   results.cases.push({name:`coarse_pointer_compact_header_${width}px`,pass:true,buttonCount:headerReport.visibleButtons.length,minMenuRowHeight:Math.min(...menuRows.map(r=>r.height)),minDocRowHeight:Math.min(...docRows.map(r=>r.height)),buttons:headerReport.visibleButtons.map(b=>({label:b.label,width:Math.round(b.width),height:Math.round(b.height)}))});
  }finally{
   await touchContext.close();
  }
 }

 // Case 9: Coarse-pointer tabs-mode touch geometry at 620px, 700px, 768px, and 900px (with overflowing tabs)
 // Open documents button must stay inside .a-canvas-head-left and NEVER overlap + or other controls
 for(const {width,extraTabs} of [{width:620,extraTabs:0},{width:620,extraTabs:4},{width:700,extraTabs:4},{width:768,extraTabs:4},{width:900,extraTabs:4}]){
  const touchContext=await browser.newContext({viewport:{width,height:900},hasTouch:true,isMobile:true});
  try{
   const touchPage=await touchContext.newPage();
   touchPage.on('console',msg=>{if(msg.type()==='error')results.consoleErrors.push(msg.text())});
   touchPage.on('pageerror',err=>results.pageErrors.push(String(err)));
   await touchPage.goto(`${baseUrl}/tests/canvas-reload-fixture.html?canvasWidth=${width}&extraTabs=${extraTabs}`,{waitUntil:'networkidle'});
   await touchPage.waitForSelector('#workspace-canvas[data-navigation="tabs"]');
   const tabsReport=await touchPage.evaluate(()=>{
    const coarse=window.matchMedia('(pointer: coarse)').matches;
    const panel=document.querySelector('#workspace-canvas');
    const head=panel.querySelector('.a-canvas-head');
    const left=head.querySelector('.a-canvas-head-left');
    const right=head.querySelector('.a-canvas-head-right');
    const nav=head.querySelector('.a-canvas-navigation');
    const docs=head.querySelector('.a-open-documents');
    const plus=head.querySelector('button[aria-label="Open file or website in Canvas"]');
    const headRect=head.getBoundingClientRect();
    const leftRect=left.getBoundingClientRect();
    const rightRect=right.getBoundingClientRect();
    const navRect=nav.getBoundingClientRect();
    const docsRect=docs.getBoundingClientRect();
    const plusRect=plus.getBoundingClientRect();
    const visibleButtons=[...head.querySelectorAll('button')].filter(btn=>{
     const r=btn.getBoundingClientRect();
     if(r.width<=0||r.height<=0||btn.closest('[hidden]'))return false;
     // Exclude tabs scrolled outside the horizontally clipped .a-canvas-document-tabs viewport
     if(btn.closest('.a-canvas-document-tabs')){
      const stripRect=btn.closest('.a-canvas-document-tabs').getBoundingClientRect();
      return r.left>=stripRect.left-0.5&&r.right<=stripRect.right+0.5;
     }
     return true;
    }).map(btn=>{
     const r=btn.getBoundingClientRect();
     const cx=r.left+r.width/2,cy=r.top+r.height/2;
     const hit=document.elementFromPoint(cx,cy);
     return {
      label:btn.getAttribute('aria-label')||btn.textContent.trim(),
      left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height,
      hitSelf:!!hit&&btn.contains(hit),
      hitDesc:hit?`${hit.tagName}.${hit.className}`:null,
     };
    });
    return {
     coarse,
     navigation:panel.getAttribute('data-navigation'),
     overflowX:head.scrollWidth>head.clientWidth+1,
     headRect:{left:headRect.left,right:headRect.right,width:headRect.width,height:headRect.height},
     leftRect:{left:leftRect.left,right:leftRect.right,width:leftRect.width},
     rightRect:{left:rightRect.left,right:rightRect.right,width:rightRect.width},
     navRect:{left:navRect.left,right:navRect.right,width:navRect.width},
     docsRect:{left:docsRect.left,right:docsRect.right,width:docsRect.width,height:docsRect.height},
     plusRect:{left:plusRect.left,right:plusRect.right,width:plusRect.width,height:plusRect.height},
     visibleButtons,
    };
   });
   const tag=`${width}px(${extraTabs+1}tabs)`;
   assert.equal(tabsReport.coarse,true,`Expected (pointer: coarse) match at ${tag}`);
   assert.equal(tabsReport.navigation,'tabs',`Expected tabs navigation at ${tag}`);
   assert.equal(tabsReport.overflowX,false,`Canvas tabs header must not overflow horizontally at ${tag}`);
   assert.ok(tabsReport.leftRect.right<=tabsReport.rightRect.left+0.5,`Left nav (right=${tabsReport.leftRect.right}) must not overlap right actions (left=${tabsReport.rightRect.left}) at ${tag}`);
   assert.ok(tabsReport.docsRect.right<=tabsReport.leftRect.right+0.5,`Open documents (right=${tabsReport.docsRect.right}) must stay inside left nav (right=${tabsReport.leftRect.right}) at ${tag}`);
   assert.ok(tabsReport.docsRect.right<=tabsReport.plusRect.left+0.5,`Open documents (right=${tabsReport.docsRect.right}) must NEVER overlap + button (left=${tabsReport.plusRect.left}) at ${tag}`);
   for(let i=0;i<tabsReport.visibleButtons.length;i++){
    const b=tabsReport.visibleButtons[i];
    assert.ok(b.width>=43.5&&b.height>=43.5,`Tabs control "${b.label}" must be >=44px touch target at ${tag}: ${JSON.stringify(b)}`);
    assert.ok(b.left>=tabsReport.headRect.left-0.5&&b.right<=tabsReport.headRect.right+0.5,`Tabs control "${b.label}" must stay inside header at ${tag}: ${JSON.stringify(b)} vs ${JSON.stringify(tabsReport.headRect)}`);
    assert.equal(b.hitSelf,true,`Center hit test for "${b.label}" must hit itself at ${tag} (got ${b.hitDesc})`);
    if(i>0){
     const prev=tabsReport.visibleButtons[i-1];
     assert.ok(prev.right<=b.left+0.5,`Zero overlap between "${prev.label}" (right=${prev.right}) and "${b.label}" (left=${b.left}) at ${tag}`);
    }
   }
   results.cases.push({name:`coarse_pointer_tabs_header_${tag}`,pass:true,docsRight:Math.round(tabsReport.docsRect.right),plusLeft:Math.round(tabsReport.plusRect.left),buttonCount:tabsReport.visibleButtons.length});
  }finally{
   await touchContext.close();
  }
 }

 assert.deepEqual(results.pageErrors,[],'Unexpected page errors during Canvas reload browser check');
 assert.deepEqual(results.consoleErrors,[],'Unexpected console errors during Canvas reload browser check');
 if(outDir){
  await fs.mkdir(outDir,{recursive:true});
  await fs.writeFile(path.join(outDir,'canvas-reload-report.json'),JSON.stringify(results,null,2));
 }
 console.log(JSON.stringify({ok:true,cases:results.cases.length,browserVersion:results.browserVersion,htmlServeCount},null,2));
}finally{
 await browser.close();
 await server.close();
}
