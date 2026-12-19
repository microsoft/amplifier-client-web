import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const dir=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/composer-list-controls-browser';
await mkdir(dir,{recursive:true});

const fixtureHtml=`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>List controls fixture</title></head><body><div id="root"></div><script type="module" src="/tests/composer-list-controls-fixture.jsx"></script></body></html>`;

let vite,browser,page;
const errors=[],cases=[];

try{
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),server:{host:'127.0.0.1',port:0,hmr:false}});
 await vite.listen();
 browser=await chromium.launch({
  headless:true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),
  args:['--disable-dev-shm-usage',...(process.env.UNIFIED_BROWSER_SINGLE_PROCESS?['--no-zygote','--single-process','--disable-gpu']:[])],
 });

 // 1. Desktop checks: nested CSS cascade (composer + rendered Markdown), 1) input rule,
 //    Mod-]/Mod-[ shortcuts on MacIntel & Win32, contextual selection toolbar Indent/Outdent,
 //    native contextmenu preserved, and no coarse-pointer caret bar on desktop.
 page=await browser.newPage({viewport:{width:1000,height:800}});
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/list-fixture',route=>route.fulfill({contentType:'text/html',body:fixtureHtml}));
 await page.goto(vite.resolvedUrls.local[0]+'list-fixture');
 const editor=page.getByRole('textbox',{name:'Message Amplifier',exact:true});
 await expect(editor).toBeVisible();

 // 1a. Nested list CSS cascade in composer (.a-markdown-composer)
 const nestedOrdered='1. Level 1\n   1. Level 2\n      1. Level 3\n         1. Level 4';
 await page.evaluate(src=>window.composerProbe.set(src),nestedOrdered);
 await expect(editor.locator('ol ol ol ol')).toHaveCount(1);
 const composerOlStyles=await editor.evaluate(el=>[
  getComputedStyle(el.querySelector('ol')).listStyleType,
  getComputedStyle(el.querySelector('ol ol')).listStyleType,
  getComputedStyle(el.querySelector('ol ol ol')).listStyleType,
  getComputedStyle(el.querySelector('ol ol ol ol')).listStyleType,
 ]);
 assert.deepEqual(composerOlStyles,['decimal','lower-alpha','lower-roman','decimal']);

 const nestedBullets='- Level 1\n  - Level 2\n    - Level 3\n      - Level 4';
 await page.evaluate(src=>window.composerProbe.set(src),nestedBullets);
 await expect(editor.locator('ul ul ul ul')).toHaveCount(1);
 const composerUlStyles=await editor.evaluate(el=>[
  getComputedStyle(el.querySelector('ul')).listStyleType,
  getComputedStyle(el.querySelector('ul ul')).listStyleType,
  getComputedStyle(el.querySelector('ul ul ul')).listStyleType,
  getComputedStyle(el.querySelector('ul ul ul ul')).listStyleType,
 ]);
 assert.deepEqual(composerUlStyles,['disc','circle','square','disc']);

 await page.evaluate(()=>window.composerProbe.set('- [ ] Top task\n  - [x] Nested task'));
 await expect(editor.locator('li[data-task]')).toHaveCount(2);
 const composerTaskStyles=await editor.locator('li[data-task]').evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).listStyleType));
 assert.deepEqual(composerTaskStyles,['none','none']);

 // 1b. Nested list CSS cascade in rendered Markdown (.a-markdown via production Markdown component)
 await page.evaluate(({ol,ul})=>window.composerProbe.render(ol+'\n\n'+ul+'\n\nTasks:\n\n- [ ] Task A\n  - [x] Task B'),{ol:nestedOrdered,ul:nestedBullets});
 await expect(page.locator('#markdown-probe-host .a-markdown ol ol ol ol')).toHaveCount(1);
 const mdStyles=await page.locator('#markdown-probe-host .a-markdown').evaluate(el=>({
  ol:[
   getComputedStyle(el.querySelector('ol')).listStyleType,
   getComputedStyle(el.querySelector('ol ol')).listStyleType,
   getComputedStyle(el.querySelector('ol ol ol')).listStyleType,
   getComputedStyle(el.querySelector('ol ol ol ol')).listStyleType,
  ],
  ul:[
   getComputedStyle(el.querySelector('ul:not(.contains-task-list)')).listStyleType,
   getComputedStyle(el.querySelector('ul:not(.contains-task-list) ul')).listStyleType,
   getComputedStyle(el.querySelector('ul:not(.contains-task-list) ul ul')).listStyleType,
   getComputedStyle(el.querySelector('ul:not(.contains-task-list) ul ul ul')).listStyleType,
  ],
  tasks:[...el.querySelectorAll('.task-list-item')].map(n=>getComputedStyle(n).listStyleType),
 }));
 assert.deepEqual(mdStyles.ol,['decimal','lower-alpha','lower-roman','decimal']);
 assert.deepEqual(mdStyles.ul,['disc','circle','square','disc']);
 assert.deepEqual(mdStyles.tasks,['none','none']);
 cases.push('Nested list CSS cascade verified in both .a-markdown-composer and .a-markdown (decimal/lower-alpha/lower-roman, disc/circle/square, task items stay none).');

 // 1c. Live 1) ordered-list typing stays flat across Shift+Enter
 await page.evaluate(()=>window.composerProbe.set(''));
 await editor.click();
 await page.keyboard.type('1) First');
 await page.keyboard.press('Shift+Enter');
 await page.keyboard.type('2) Second');
 await expect(editor.locator('> ol > li')).toHaveCount(2);
 await expect(editor.locator('ol ol')).toHaveCount(0);
 assert.equal(await page.evaluate(()=>window.composerProbe.markdown()),'1. First\n2. Second');
 cases.push('Live 1) and 2) input rule creates flat ordered list without doubling or nesting.');

 // 1d. Desktop: caret-in-list mobile strip does NOT appear on fine pointer; native contextmenu is preserved.
 await expect(page.getByRole('toolbar',{name:'List controls',exact:true})).toHaveCount(0);
 const contextPrevented=await editor.evaluate(el=>{
  const ev=new MouseEvent('contextmenu',{bubbles:true,cancelable:true});
  el.dispatchEvent(ev);
  return ev.defaultPrevented;
 });
 assert.equal(contextPrevented,false,'Native right-click contextmenu must remain unprevented on web');
 cases.push('Desktop fine-pointer omits mobile list strip and preserves native contextmenu.');

 // 1e. Contextual Indent / Outdent buttons in the floating selection toolbar
 // Ordinary prose has NO list buttons.
 await page.evaluate(()=>window.composerProbe.set('ordinary words'));
 await expect(editor).toHaveText('ordinary words');
 await editor.focus();
 await editor.press('Control+a');
 await expect(page.getByRole('toolbar',{name:'Format selected text',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Outdent list item',exact:true})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Indent list item',exact:true})).toHaveCount(0);

 // Inside a 2-item ordered list: select item 2 text -> both Outdent and Indent are enabled.
 await page.evaluate(()=>window.composerProbe.set('1. Alpha\n2. Beta'));
 await expect(editor.locator('> ol > li')).toHaveCount(2);
 await editor.locator('> ol > li').nth(1).click();
 await page.keyboard.press('End');
 await page.keyboard.press('Shift+Home');
 const formatToolbar=page.getByRole('toolbar',{name:'Format selected text',exact:true});
 await expect(formatToolbar).toBeVisible();
 const indentBtn=formatToolbar.getByRole('button',{name:'Indent list item',exact:true});
 const outdentBtn=formatToolbar.getByRole('button',{name:'Outdent list item',exact:true});
 await expect(indentBtn).toBeEnabled();
 await expect(outdentBtn).toBeEnabled();
 await indentBtn.click();
 await expect(editor.locator('ol ol')).toHaveCount(1);
 assert.equal(await editor.locator('ol ol').evaluate(el=>getComputedStyle(el).listStyleType),'lower-alpha');
 await expect(outdentBtn).toBeEnabled();
 await outdentBtn.click();
 await expect(editor.locator('ol ol')).toHaveCount(0);
 await expect(editor.locator('> ol > li')).toHaveCount(2);

 // Narrow 320px viewport fit check with contextual list buttons visible in selection toolbar.
 await page.setViewportSize({width:320,height:844});
 await editor.locator('> ol > li').nth(1).click();
 await page.keyboard.press('End');
 await page.keyboard.press('Shift+Home');
 await expect(formatToolbar).toBeVisible();
 await expect(indentBtn).toBeVisible();
 const fit320=await page.locator('.a-composer-format').evaluate(el=>{
  const b=el.getBoundingClientRect();
  return {left:b.left,right:b.right,overflow:el.scrollWidth>el.clientWidth,viewport:innerWidth};
 });
 assert.ok(fit320.left>=7.5&&fit320.right<=fit320.viewport-7.5,'320px list toolbar fits in viewport');
 assert.equal(fit320.overflow,false,'320px list toolbar has no horizontal overflow');
 cases.push('Contextual Indent/Outdent in selection toolbar appear only in lists, indent/outdent cleanly, and fit at 320px.');

 // 2. Mod-] / Mod-[ keyboard shortcuts on both MacIntel (Meta) and Win32 (Control)
 for(const platform of ['MacIntel','Win32']){
  const ctx=await browser.newContext({viewport:{width:1000,height:800}});
  try{
   await ctx.addInitScript(p=>Object.defineProperty(navigator,'platform',{get:()=>p}),platform);
   const p=await ctx.newPage();
   p.on('pageerror',error=>errors.push(error.message));
   await p.route('**/list-fixture',route=>route.fulfill({contentType:'text/html',body:fixtureHtml}));
   await p.goto(vite.resolvedUrls.local[0]+'list-fixture');
   const field=p.getByRole('textbox',{name:'Message Amplifier',exact:true});
   const mod=platform==='MacIntel'?'Meta':'Control';
   await p.evaluate(()=>{
    window.bracketKeys=[];
    document.addEventListener('keydown',ev=>{if(ev.key==='['||ev.key===']')window.bracketKeys.push({key:ev.key,prevented:ev.defaultPrevented});});
   });

   // Outside a list: Mod-[ and Mod-] must stay unconsumed (browser Back/Forward).
   await p.evaluate(()=>window.composerProbe.set('plain text'));
   await field.click();
   await field.press(mod+'+BracketRight');
   assert.equal(await p.evaluate(()=>window.bracketKeys.at(-1).prevented),false,`${platform}: Mod+] outside list stays native`);
   await field.press(mod+'+BracketLeft');
   assert.equal(await p.evaluate(()=>window.bracketKeys.at(-1).prevented),false,`${platform}: Mod+[ outside list stays native`);

   // Inside a list: Mod+] on item 2 indents; Mod+[ outdents; Mod+] on item 1 is consumed without changing doc.
   await p.evaluate(()=>window.composerProbe.set('1. One\n2. Two'));
   await expect(field.locator('> ol > li')).toHaveCount(2);
   await field.locator('> ol > li p').nth(1).click();
   await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   await p.keyboard.press(mod+'+BracketRight');
   await expect(field.locator('ol ol')).toHaveCount(1);
   assert.equal(await p.evaluate(()=>window.bracketKeys.at(-1).prevented),true,`${platform}: Mod+] in list is consumed`);
   await p.keyboard.press(mod+'+BracketLeft');
   await expect(field.locator('ol ol')).toHaveCount(0);
   await expect(field.locator('> ol > li')).toHaveCount(2);

   await field.locator('> ol > li p').nth(0).click();
   await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   await p.keyboard.press(mod+'+BracketRight');
   assert.equal(await p.evaluate(()=>window.bracketKeys.at(-1).prevented),true,`${platform}: Mod+] on item 1 stays consumed`);
   await expect(field.locator('> ol > li')).toHaveCount(2);
   cases.push(`${platform}: ${mod}+] and ${mod}+[ indent/outdent in lists, consume on item 1, and stay native outside lists.`);
  }finally{await ctx.close();}
 }

 // 3. Mobile / coarse-pointer caret-in-list controls
 {
  const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  try{
   const mobile=await ctx.newPage();
   mobile.on('pageerror',error=>errors.push(error.message));
   await mobile.route('**/list-fixture',route=>route.fulfill({contentType:'text/html',body:fixtureHtml}));
   await mobile.goto(vite.resolvedUrls.local[0]+'list-fixture');
   const mEditor=mobile.getByRole('textbox',{name:'Message Amplifier',exact:true});
   assert.equal(await mobile.evaluate(()=>matchMedia('(pointer: coarse)').matches),true);

   // Plain prose -> no list bar.
   await mobile.evaluate(()=>window.composerProbe.set('plain note'));
   await mEditor.click();
   const listBar=mobile.getByRole('toolbar',{name:'List controls',exact:true});
   await expect(listBar).toHaveCount(0);

   // Ordered list item 1 -> list bar visible, Outdent enabled, Indent disabled, 44px touch targets.
   await mobile.evaluate(()=>window.composerProbe.set('1. First\n2. Second'));
   await mEditor.locator('> ol > li').nth(0).click();
   await expect(listBar).toBeVisible();
   const mOutdent=listBar.getByRole('button',{name:'Outdent list item',exact:true});
   const mIndent=listBar.getByRole('button',{name:'Indent list item',exact:true});
   await expect(mOutdent).toBeEnabled();
   await expect(mIndent).toBeDisabled();
   const touchHeights=await listBar.locator('button').evaluateAll(btns=>btns.map(b=>b.getBoundingClientRect().height));
   for(const h of touchHeights)assert.ok(h>=44,`Mobile list button target must be >=44px, got ${h}`);

   // Item 2 -> Indent enabled; tap indents and keeps focus; Outdent brings back.
   await mEditor.locator('> ol > li').nth(1).click();
   await expect(mIndent).toBeEnabled();
   await mIndent.click();
   await expect(mEditor.locator('ol ol')).toHaveCount(1);
   await expect(mEditor).toBeFocused();
   await mOutdent.click();
   await expect(mEditor.locator('ol ol')).toHaveCount(0);
   await expect(mEditor).toBeFocused();

   // Selecting text in list hides caret list bar so only the floating selection toolbar appears.
   await mEditor.locator('> ol > li').nth(1).click();
   await mobile.keyboard.press('End');
   await mobile.keyboard.press('Shift+Home');
   await expect(mobile.getByRole('toolbar',{name:'Format selected text',exact:true})).toBeVisible();
   await expect(listBar).toHaveCount(0);

   // Task list item shows To do / Done toggle button and toggles checked state.
   await mobile.evaluate(()=>window.composerProbe.set('- [ ] Ship update'));
   await mEditor.locator('li[data-task]').click();
   await expect(listBar).toBeVisible();
   const toggleBtn=listBar.getByRole('button',{name:'Mark task complete',exact:true});
   await expect(toggleBtn).toBeVisible();
   await expect(toggleBtn).toHaveAttribute('aria-pressed','false');
   await toggleBtn.click();
   await expect(listBar.getByRole('button',{name:'Mark task incomplete',exact:true})).toHaveAttribute('aria-pressed','true');
   assert.equal(await mobile.evaluate(()=>window.composerProbe.markdown()),'* [x] Ship update');
   cases.push('Mobile coarse-pointer 390×844: caret-in-list controls appear only for collapsed caret in lists with >=44px targets, indent/outdent/task-toggle keep focus, and hide when range selection toolbar is open.');
  }finally{await ctx.close();}
 }

 assert.deepEqual(errors,[]);
 await writeFile(`${dir}/result.json`,JSON.stringify({synthetic:true,cases,passed:cases.length,pageErrors:errors},null,2));
 console.log(JSON.stringify({synthetic:true,cases,passed:cases.length,pageErrors:errors}));
}finally{
 await browser?.close();
 await vite?.close();
}
