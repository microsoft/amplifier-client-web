// Real Chromium layout and interaction check for McpContractReview inside a
// Canvas MCP App viewer flex container (synthetic local peer, not installed host).
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('../',import.meta.url));
let vite,browser,page;
const errors=[],checks=[];
const record=label=>checks.push({label,status:'PASS'});

async function assertPrimaryActionUnclipped(page,contextLabel){
 const geometry=await page.evaluate(()=>{
  const banner=document.querySelector('.a-mcp-contract-review');
  const updateBtn=banner.querySelector('.a-mcp-review-actions .a-primary');
  const keepBtn=[...banner.querySelectorAll('button')].find(b=>b.textContent.trim()==='Keep current view');
  const iframe=document.querySelector('iframe.a-canvas-html');
  const pre=banner.querySelector('.a-mcp-review-json');
  const br=banner.getBoundingClientRect();
  const ur=updateBtn.getBoundingClientRect();
  const kr=keepBtn.getBoundingClientRect();
  const ir=iframe.getBoundingClientRect();
  return {
   viewport:{w:window.innerWidth,h:window.innerHeight},
   banner:{top:br.top,bottom:br.bottom,left:br.left,right:br.right,height:br.height},
   updateBtn:{top:ur.top,bottom:ur.bottom,left:ur.left,right:ur.right,height:ur.height,width:ur.width},
   keepBtn:{top:kr.top,bottom:kr.bottom,left:kr.left,right:kr.right,height:kr.height,width:kr.width},
   iframe:{top:ir.top,bottom:ir.bottom,height:ir.height},
   preNestedVerticalScroll:pre?pre.scrollHeight>pre.clientHeight+1:false,
   docHorizontalOverflow:document.documentElement.scrollWidth>window.innerWidth+1,
  };
 });
 assert.equal(geometry.docHorizontalOverflow,false,`${contextLabel}: no horizontal overflow (${JSON.stringify(geometry)})`);
 assert.ok(geometry.updateBtn.height>=30,`${contextLabel}: Update view button has full height (${JSON.stringify(geometry.updateBtn)})`);
 assert.ok(geometry.updateBtn.top>=geometry.banner.top-0.5,`${contextLabel}: Update view top inside banner`);
 assert.ok(geometry.updateBtn.bottom<=geometry.banner.bottom+0.5,`${contextLabel}: Update view bottom not clipped by banner (${JSON.stringify(geometry)})`);
 assert.ok(geometry.updateBtn.bottom<=geometry.iframe.top+0.5,`${contextLabel}: Update view never overlaps iframe (${JSON.stringify(geometry)})`);
 assert.ok(geometry.keepBtn.bottom<=geometry.banner.bottom+0.5,`${contextLabel}: Keep current view bottom not clipped`);
 assert.ok(geometry.keepBtn.bottom<=geometry.iframe.top+0.5,`${contextLabel}: Keep current view never overlaps iframe`);
 assert.ok(geometry.iframe.height>=100,`${contextLabel}: iframe retains usable visible height below banner`);
 assert.equal(geometry.preNestedVerticalScroll,false,`${contextLabel}: raw JSON block avoids competing nested vertical scrollbar`);
}

try{
 vite=await createServer({configFile:false,root,appType:'custom',cacheDir:root+'node_modules/.vite-mcp-review-check',server:{host:'127.0.0.1',port:0,hmr:false}});
 vite.middlewares.use((req,res,next)=>{
  const pathname=new URL(req.url,'http://127.0.0.1').pathname;
  if(pathname!=='/__mcp-review')return next();
  res.setHeader('Content-Type','text/html');
  res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/tests/fixtures/mcp-contract-review-page.jsx"></script>');
 });
 await vite.listen();
 browser=await chromium.launch({
  headless:true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),
  args:['--no-sandbox','--disable-dev-shm-usage',...(process.env.UNIFIED_BROWSER_SINGLE_PROCESS==='1'?['--single-process','--no-zygote']:[])],
 });
 page=await browser.newPage({viewport:{width:460,height:620}});
 page.setDefaultTimeout(15000);
 page.on('pageerror',e=>errors.push(e.message));

 // 1. Benign default banner: calm info tone, plain language, collapsed Technical details, zero checkboxes, unclipped buttons
 await page.goto(vite.resolvedUrls.local[0]+'__mcp-review?mode=benign');
 const banner=page.locator('.a-mcp-contract-review');
 await expect(banner).toHaveAttribute('data-tone','info');
 await expect(page.getByRole('heading',{name:'This tool was updated',exact:true})).toBeVisible();
 await expect(banner).toContainText('Update to use its new features');
 await expect(banner).toContainText('Reloading this view resets unsaved edits');
 await expect(page.getByRole('checkbox')).toHaveCount(0);
 await expect(page.locator('.a-mcp-review-details')).not.toHaveAttribute('open','');
 await assertPrimaryActionUnclipped(page,'benign-collapsed-460x620');
 record('Calm info default banner renders plain-English summary, collapsed Technical details, and zero checkboxes');

 // 2. Expand Technical details with large JSON across tight viewports: action buttons stay pinned & unclipped
 await page.locator('.a-mcp-review-details > summary').click();
 await expect(page.locator('.a-mcp-review-details')).toHaveAttribute('open','');
 await expect(page.locator('.a-mcp-review-json')).toBeVisible();
 await expect(banner).toContainText('export_csv');
 await expect(banner).toContainText('Unsaved edits in this view will reset');
 await expect(page.getByRole('button',{name:'Reload and reset edits',exact:true})).toBeVisible();
 await assertPrimaryActionUnclipped(page,'benign-expanded-460x620');

 await page.setViewportSize({width:360,height:480});
 await assertPrimaryActionUnclipped(page,'benign-expanded-360x480');
 record('Expanded Technical details with large JSON keeps Update view unclipped above iframe without nested vertical scrollbars');

 // 3. Keep current view dismisses cleanly and restores focus; reopening returns focus to heading
 await page.getByRole('button',{name:'Keep current view',exact:true}).click();
 const restoreBtn=page.getByRole('button',{name:'Review tool changes',exact:true});
 await expect(restoreBtn).toBeFocused();
 await page.keyboard.press('Enter');
 await expect(page.getByRole('heading',{name:'This tool was updated',exact:true})).toBeFocused();
 record('Keep current view collapses to compact trigger and restores logical keyboard focus');

 // 4. Benign documentChanged=true Update view stops to show unsaved-edits warning before discarding input
 await page.getByRole('button',{name:'Update view',exact:true}).click();
 await expect(page.getByRole('heading',{name:'This tool was updated',exact:true})).toBeFocused();
 await expect(banner).toContainText('Unsaved edits in this view will reset');
 await expect(page.getByRole('checkbox')).toHaveCount(0);
 const reloadBtn=page.getByRole('button',{name:'Reload and reset edits',exact:true});
 await expect(reloadBtn).toBeEnabled();
 assert.equal(await page.evaluate(()=>window.reviewFixture.getApplied()),0);
 await assertPrimaryActionUnclipped(page,'benign-confirm-reload-360x480');
 await reloadBtn.click();
 await expect.poll(()=>page.evaluate(()=>window.reviewFixture.getApplied())).toBe(1);
 const benignCalls=await page.evaluate(()=>window.reviewFixture.getCalls());
 assert.equal(benignCalls.at(-1).action,'smartTools.updateView');
 assert.equal(benignCalls.at(-1).args.replaceDocument,true);
 assert.equal(benignCalls.at(-1).args.discardLocalInput,true);
 record('Benign documentChanged=true requires explicit Reload and reset edits confirmation after showing unsaved-edits warning');

 // 5. Elevated-permission path: blocks one-click apply, switches to warning tone, requires checkbox, stays unclipped
 await page.setViewportSize({width:420,height:540});
 await page.goto(vite.resolvedUrls.local[0]+'__mcp-review?mode=elevated');
 await expect(banner).toHaveAttribute('data-tone','info');
 await page.getByRole('button',{name:'Update view',exact:true}).click();
 await expect(banner).toHaveAttribute('data-tone','warning');
 await expect(page.getByRole('heading',{name:'Permission changes need confirmation',exact:true})).toBeFocused();
 await expect(banner).toContainText('network access and device or browser permissions');
 const updateBtn=page.getByRole('button',{name:'Reload and reset edits',exact:true});
 await expect(updateBtn).toBeDisabled();
 await assertPrimaryActionUnclipped(page,'elevated-warning-420x540');

 // Expand Technical details during elevated warning too and verify still unclipped
 await page.locator('.a-mcp-review-details > summary').click();
 await expect(page.locator('.a-mcp-review-json')).toBeVisible();
 await assertPrimaryActionUnclipped(page,'elevated-warning-expanded-420x540');

 // Confirm checkbox enables Update view and completes update
 await page.getByRole('checkbox').check();
 await expect(updateBtn).toBeEnabled();
 await updateBtn.click();
 await expect.poll(()=>page.evaluate(()=>window.reviewFixture.getApplied())).toBe(1);
 const elevatedCalls=await page.evaluate(()=>window.reviewFixture.getCalls());
 assert.equal(elevatedCalls.at(-1).action,'smartTools.updateView');
 record('Elevated permission change requires explicit confirmation checkbox while keeping action buttons unclipped');

 assert.deepEqual(errors,[]);
}catch(error){
 if(page)console.error(JSON.stringify({error:error.message,body:(await page.locator('body').innerText()).slice(0,2000),pageErrors:errors}));
 throw error;
}finally{
 await browser?.close();
 await vite?.close();
}

console.log(JSON.stringify({checks,pageErrors:errors}));
