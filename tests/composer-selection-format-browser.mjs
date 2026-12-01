import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const dir=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/composer-selection-browser';
await mkdir(dir,{recursive:true});
let vite,browser,page;const errors=[],cases=[];
try{
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),server:{host:'127.0.0.1',port:0,hmr:false}});await vite.listen();
 browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),args:['--disable-dev-shm-usage',...(process.env.UNIFIED_BROWSER_SINGLE_PROCESS?['--no-zygote','--single-process','--disable-gpu']:[])]});
 page=await browser.newPage({viewport:{width:1000,height:800}});page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/selection-fixture',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><title>Selection fixture</title></head><body><div id="root"></div><script type="module" src="/tests/composer-selection-format-fixture.jsx"></script></body></html>'}));
 await page.goto(vite.resolvedUrls.local[0]+'selection-fixture');
 const editor=page.getByRole('textbox',{name:'Message Amplifier',exact:true});
 async function selectAll(){await editor.focus();await editor.press('Control+a');await editor.press('Alt+F10');await expect(page.getByRole('toolbar',{name:'Format selected text',exact:true})).toBeVisible();}
 for(const [name,source,style] of [['code','```text\nliteral words\n```','code_block'],['source','<details>Literal **source**</details>','markdown_source']]){
  await page.evaluate(source=>window.composerProbe.set(source),source);await expect(editor).toContainText(name==='code'?'literal words':'Literal **source**');
  await selectAll();
  for(const label of ['Link','Bold','Italic','Inline code','Strikethrough'])await expect(page.getByRole('button',{name:label,exact:true})).toBeDisabled();
  await expect(page.getByRole('combobox',{name:'Text style',exact:true})).toHaveValue(style);
  await expect(page.getByRole('combobox',{name:'Text style',exact:true})).toBeFocused();
  cases.push(`AllSelection ${name}: five inapplicable actions disabled, exact block style, Alt+F10 focuses usable style control.`);
 }
 for(const order of ['code-first','prose-first']){
  const source=order==='code-first'?'```text\nliteral words\n```\n\nordinary words':'ordinary words\n\n```text\nliteral words\n```';
  await page.evaluate(source=>window.composerProbe.set(source),source);await expect(editor).toContainText('ordinary words');await selectAll();
  await expect(page.getByRole('button',{name:'Bold',exact:true})).toBeEnabled();
  await page.getByRole('button',{name:'Bold',exact:true}).click();
  await expect(editor.locator('p strong')).toHaveText('ordinary words');await expect(editor.locator('pre code')).toHaveText('literal words');await expect(editor.locator('pre strong')).toHaveCount(0);
  await selectAll();await page.getByRole('button',{name:'Link',exact:true}).click();
  await expect(page.getByRole('textbox',{name:'Link address',exact:true})).toBeVisible();
  await page.getByRole('textbox',{name:'Link address',exact:true}).fill('https://example.test/selection');
  await page.getByRole('button',{name:'Apply',exact:true}).click();
  await expect(editor.locator('p a')).toHaveAttribute('href','https://example.test/selection');await expect(editor.locator('pre a')).toHaveCount(0);
  cases.push(`Mixed ${order}: Bold and Link operate on eligible prose only, literal code unchanged.`);
 }
 await page.evaluate(()=>window.composerProbe.set('ordinary selected words'));await expect(editor).toHaveText('ordinary selected words');await selectAll();
 await expect(page.getByRole('button',{name:'Bold',exact:true})).toBeEnabled();
 await page.getByRole('button',{name:'Bold',exact:true}).click();await expect(editor.locator('strong')).toHaveText('ordinary selected words');
 cases.push('Ordinary prose still supports Bold.');
 await page.setViewportSize({width:390,height:800});await selectAll();await page.keyboard.press('Escape');await expect(editor).toBeFocused();
 cases.push('Narrow keyboard toolbar Escape returns focus to editor.');
 await page.setViewportSize({width:1000,height:800});
 await page.evaluate(()=>window.composerProbe.set('ordinary before quote'));
 await expect(editor).toHaveText('ordinary before quote');
 await page.evaluate(()=>window.composerProbe.quote());await expect(editor.locator('[data-quote-instance]')).toHaveCount(1);
 await editor.focus();await editor.press('Control+a');await editor.press('Alt+F10');await page.keyboard.press('Escape');
 await page.evaluate(()=>window.composerProbe.set('new ordinary selection'));
 await expect(editor).toHaveText('new ordinary selection');
 await editor.click();await editor.press('Control+a');
 await expect(page.getByRole('toolbar',{name:'Format selected text',exact:true})).toBeVisible();
 await expect(editor).toBeFocused();
 cases.push('Protected selection Alt+F10 then Escape cannot move a newer ordinary selection into the toolbar.');
 // Hold layout frames so Escape lands before the Alt+F10 toolbar commit.
 await page.evaluate(()=>{window.pendingFrames=[];window.realFrame=requestAnimationFrame;window.realCancel=cancelAnimationFrame;window.requestAnimationFrame=callback=>(window.pendingFrames.push(callback),window.pendingFrames.length);window.cancelAnimationFrame=()=>{};});
 await editor.press('Alt+F10');await page.keyboard.press('Escape');
 await page.evaluate(()=>{const frames=window.pendingFrames;window.requestAnimationFrame=window.realFrame;window.cancelAnimationFrame=window.realCancel;frames.forEach(callback=>callback(performance.now()));});
 await expect(editor).toBeFocused();
 await expect(page.getByRole('toolbar',{name:'Format selected text',exact:true})).toHaveCount(0);
 cases.push('Escape before the delayed toolbar commit cancels its pending focus request.');
 // The selection popup belongs to the shared composer, not an appearance. Keep
 // its anchor near the viewport bottom and opt synthetic private fields into
 // the same 2x type/spacing stress that exposed the actual-App failure.
 await page.addStyleTag({content:'#amp-one{padding:16px;box-sizing:border-box;height:100dvh;min-height:0;display:flex;flex-direction:column} #amp-one .a-markdown-composer-host{margin-top:auto}'});
 const stress=await page.addStyleTag({content:''});
 const address=page.getByRole('textbox',{name:'Link address',exact:true}),apply=page.getByRole('button',{name:'Apply',exact:true});
 async function popupFits(){
  await expect.poll(()=>page.locator('.a-composer-format').evaluate(element=>{
   const box=element.getBoundingClientRect();
   return box.left>=7.5&&box.top>=7.5&&box.right<=innerWidth-7.5&&box.bottom<=innerHeight-7.5;
  })).toBe(true);
 }
 async function applyTarget(){
  await expect(apply).toBeFocused();await popupFits();
  const target=await apply.evaluate(element=>{
   const box=element.getBoundingClientRect(),x=box.left+box.width/2,y=box.top+box.height/2;
   return {x,y,inViewport:box.left>=0&&box.top>=0&&box.right<=innerWidth&&box.bottom<=innerHeight,hit:element.contains(document.elementFromPoint(x,y)),focusVisible:element.matches(':focus-visible')};
  });
  assert.equal(target.inViewport,true);assert.equal(target.hit,true);assert.equal(target.focusVisible,true);
  return target;
 }
 for(const width of [1000,320])for(const enlarged of [false,true]){
  await page.setViewportSize({width,height:844});
  await stress.evaluate((element,enlarged)=>{element.textContent=enlarged?'#amp-one [data-private="true"]{font-size:32px!important;line-height:48px!important;letter-spacing:3.84px!important;word-spacing:5.12px!important}':''},enlarged);
  await page.evaluate(()=>window.composerProbe.set('viewport words'));await expect(editor).toHaveText('viewport words');
  await selectAll();await expect(page.getByRole('button',{name:'Link',exact:true})).toBeFocused();await page.keyboard.press('Enter');await expect(address).toBeFocused();await popupFits();
  if(enlarged){
   assert.equal(await address.evaluate(element=>getComputedStyle(element).fontSize),'32px','Private address field must actually receive the synthetic stress');
   assert.equal(await editor.evaluate(element=>getComputedStyle(element).fontSize),'32px');
  }
  await address.fill('javascript:alert(1)');await page.keyboard.press('Tab');const unsafeTarget=await applyTarget();
  // Raw coordinates: Playwright must not scroll an offscreen Apply into view.
  await page.mouse.click(unsafeTarget.x,unsafeTarget.y);
  await expect(page.getByRole('alert')).toHaveText('Use an http, https, mailto, or relative link.');
  await expect(editor.locator('a')).toHaveCount(0);assert.equal(await page.evaluate(()=>window.composerProbe.markdown()),'viewport words');
  await popupFits(); // Validation growth must also remeasure the popup.
  await address.fill('../guide?from=composer#part');await expect(address).toBeFocused();
  await page.setViewportSize({width:width===320?390:900,height:700});await popupFits();await expect(address).toBeFocused();
  await page.setViewportSize({width,height:844});await popupFits();await expect(address).toBeFocused();
  await page.keyboard.press('Tab');const safeTarget=await applyTarget();await page.mouse.click(safeTarget.x,safeTarget.y);
  await expect(editor.locator('a')).toHaveAttribute('href','../guide?from=composer#part');
  assert.equal(await page.evaluate(()=>window.composerProbe.markdown()),'[viewport words](../guide?from=composer#part)');
  await expect(editor).toBeFocused();await editor.press('Control+z');await expect(editor.locator('a')).toHaveCount(0);
  assert.equal(await page.evaluate(()=>window.composerProbe.markdown()),'viewport words');
  await selectAll();await expect(page.getByRole('button',{name:'Link',exact:true})).toBeFocused();await page.keyboard.press('Enter');await expect(address).toBeFocused();await page.keyboard.press('Escape');
  await expect(editor).toBeFocused();await expect(address).toHaveCount(0);
  cases.push(`${width}×844 ${enlarged?'2x private type/spacing':'ordinary type'}: popup and native-Tab Apply viewport/hit/focus, unsafe rejection, safe relative exact Markdown, resize retains focus, undo and Escape.`);
 }
 assert.deepEqual(errors,[]);
 await page.screenshot({path:`${dir}/selection.png`,mask:[page.locator('input,textarea,[contenteditable],[data-private]')]});
 await writeFile(`${dir}/result.json`,JSON.stringify({synthetic:true,cases,passed:cases.length,pageErrors:errors},null,2));console.log(JSON.stringify({synthetic:true,cases,passed:cases.length,pageErrors:errors}));
}catch(error){console.error(JSON.stringify({failure:error.message,cases,pageErrors:errors,editor:page?await page.locator('.a-markdown-composer').innerHTML().catch(()=>'unavailable'):null,selection:page?await page.evaluate(()=>({text:window.getSelection()?.toString(),focus:document.activeElement?.outerHTML?.slice(0,700)})).catch(()=>null):null}));throw error}
finally{await browser?.close();await vite?.close()}
