import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const dir=process.env.AMPLIFIER_TEST_ARTIFACTS||await mkdtemp(join(tmpdir(),'composer-list-controls-'));
await mkdir(dir,{recursive:true});

const fixtureHtml=`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>List controls fixture</title></head><body><div id="root"></div><script type="module" src="/tests/composer-list-controls-fixture.jsx"></script></body></html>`;

let vite,browser,page;
const errors=[],cases=[];

async function waitSelectionText(targetPage,expected){
 await expect.poll(()=>targetPage.evaluate(()=>getSelection()?.anchorNode?.textContent||'')).toBe(expected);
}

try{
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),server:{host:'127.0.0.1',port:0,hmr:false}});
 await vite.listen();
 browser=await chromium.launch({
  headless:true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),
  args:['--disable-dev-shm-usage',...(process.env.UNIFIED_BROWSER_SINGLE_PROCESS?['--no-zygote','--single-process','--disable-gpu']:[])],
 });

 // 1. Desktop checks inside real bottom-anchored composer shell
 page=await browser.newPage({viewport:{width:1000,height:800}});
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/list-fixture',route=>route.fulfill({contentType:'text/html',body:fixtureHtml}));
 await page.goto(vite.resolvedUrls.local[0]+'list-fixture');
 const editor=page.getByRole('textbox',{name:'Message Amplifier',exact:true});
 await expect(editor).toBeVisible();

 // 1a. 6-level nested list CSS cascade in composer (.a-markdown-composer)
 const nestedOrdered='1. L1\n   1. L2\n      1. L3\n         1. L4\n            1. L5\n               1. L6';
 await page.evaluate(src=>window.composerProbe.set(src),nestedOrdered);
 await expect(editor.locator('ol ol ol ol ol ol')).toHaveCount(1);
 const composerOlStyles=await editor.evaluate(el=>[
  getComputedStyle(el.querySelector('ol')).listStyleType,
  getComputedStyle(el.querySelector('ol ol')).listStyleType,
  getComputedStyle(el.querySelector('ol ol ol')).listStyleType,
  getComputedStyle(el.querySelector('ol ol ol ol')).listStyleType,
  getComputedStyle(el.querySelector('ol ol ol ol ol')).listStyleType,
  getComputedStyle(el.querySelector('ol ol ol ol ol ol')).listStyleType,
 ]);
 assert.deepEqual(composerOlStyles,['decimal','lower-alpha','lower-roman','decimal','lower-alpha','lower-roman']);

 const nestedBullets='- L1\n  - L2\n    - L3\n      - L4\n        - L5\n          - L6';
 await page.evaluate(src=>window.composerProbe.set(src),nestedBullets);
 await expect(editor.locator('ul ul ul ul ul ul')).toHaveCount(1);
 const composerUlStyles=await editor.evaluate(el=>[
  getComputedStyle(el.querySelector('ul')).listStyleType,
  getComputedStyle(el.querySelector('ul ul')).listStyleType,
  getComputedStyle(el.querySelector('ul ul ul')).listStyleType,
  getComputedStyle(el.querySelector('ul ul ul ul')).listStyleType,
  getComputedStyle(el.querySelector('ul ul ul ul ul')).listStyleType,
  getComputedStyle(el.querySelector('ul ul ul ul ul ul')).listStyleType,
 ]);
 assert.deepEqual(composerUlStyles,['disc','circle','square','disc','circle','square']);

 // Mixed task + ordinary sibling list consistency in composer
 await page.evaluate(()=>window.composerProbe.set('- [ ] Top task\n  - [x] Nested task\n- Ordinary sibling'));
 await expect(editor.locator('li[data-task]')).toHaveCount(2);
 const composerMixed=await editor.evaluate(el=>({
  tasks:[...el.querySelectorAll('li[data-task]')].map(n=>getComputedStyle(n).listStyleType),
  sibling:getComputedStyle(el.querySelector('li:not([data-task])')).listStyleType,
 }));
 assert.deepEqual(composerMixed.tasks,['none','none']);
 assert.equal(composerMixed.sibling,'disc');

 // 1b. Nested list CSS cascade in rendered Markdown (.a-markdown) + mixed task list + appearance override (:where())
 await page.evaluate(({ol,ul})=>window.composerProbe.render(ol+'\n\n'+ul+'\n\nMixed:\n\n- [ ] Task A\n  - [x] Task B\n- Ordinary item'),{ol:nestedOrdered,ul:nestedBullets});
 await expect(page.locator('#markdown-probe-host .a-markdown ol ol ol ol ol ol')).toHaveCount(1);
 const mdStyles=await page.locator('#markdown-probe-host .a-markdown').evaluate(el=>({
  ol:[
   getComputedStyle(el.querySelector('ol')).listStyleType,
   getComputedStyle(el.querySelector('ol ol')).listStyleType,
   getComputedStyle(el.querySelector('ol ol ol')).listStyleType,
   getComputedStyle(el.querySelector('ol ol ol ol')).listStyleType,
   getComputedStyle(el.querySelector('ol ol ol ol ol')).listStyleType,
   getComputedStyle(el.querySelector('ol ol ol ol ol ol')).listStyleType,
  ],
  ul:[
   getComputedStyle(el.querySelector('ul:not(.contains-task-list)')).listStyleType,
   getComputedStyle(el.querySelector('ul:not(.contains-task-list) ul')).listStyleType,
   getComputedStyle(el.querySelector('ul:not(.contains-task-list) ul ul')).listStyleType,
   getComputedStyle(el.querySelector('ul:not(.contains-task-list) ul ul ul')).listStyleType,
   getComputedStyle(el.querySelector('ul:not(.contains-task-list) ul ul ul ul')).listStyleType,
   getComputedStyle(el.querySelector('ul:not(.contains-task-list) ul ul ul ul ul')).listStyleType,
  ],
  tasks:[...el.querySelectorAll('.task-list-item')].map(n=>getComputedStyle(n).listStyleType),
  mixedSibling:getComputedStyle(el.querySelector('.contains-task-list > li:not(.task-list-item)')).listStyleType,
 }));
 assert.deepEqual(mdStyles.ol,['decimal','lower-alpha','lower-roman','decimal','lower-alpha','lower-roman']);
 assert.deepEqual(mdStyles.ul,['disc','circle','square','disc','circle','square']);
 assert.deepEqual(mdStyles.tasks,['none','none']);
 assert.equal(mdStyles.mixedSibling,'disc');

 // Verify low specificity (:where()) allows an appearance rule to override nested list markers.
 const themeOverride=await page.addStyleTag({content:'#amp-one .a-markdown ol{list-style-type:upper-roman}'});
 const overridden=await page.locator('#markdown-probe-host .a-markdown ol ol').first().evaluate(el=>getComputedStyle(el).listStyleType);
 assert.equal(overridden,'upper-roman','Appearance rule must override :where() nested list defaults');
 await themeOverride.evaluate(node=>node.remove());
 cases.push('6-level nested list CSS cascade, mixed task/ordinary lists, and :where() appearance overridability verified in composer and rendered Markdown.');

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

 // 1d. Desktop fine-pointer omits mobile list strip and preserves native contextmenu.
 await expect(page.getByRole('toolbar',{name:'List controls',exact:true})).toHaveCount(0);
 const contextPrevented=await editor.evaluate(el=>{
  const ev=new MouseEvent('contextmenu',{bubbles:true,cancelable:true});
  el.dispatchEvent(ev);
  return ev.defaultPrevented;
 });
 assert.equal(contextPrevented,false,'Native right-click contextmenu must remain unprevented on web');
 cases.push('Desktop fine-pointer omits mobile list strip and preserves native contextmenu.');

 // 1e. Contextual Indent / Outdent in selection toolbar, non-overlap at 390px, 320px, and 2x text, and disabled-button focus retention.
 await page.evaluate(()=>window.composerProbe.set('ordinary words'));
 await expect(editor).toHaveText('ordinary words');
 await editor.focus();
 await editor.press('Control+a');
 await expect(page.getByRole('toolbar',{name:'Format selected text',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Outdent list item',exact:true})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Indent list item',exact:true})).toHaveCount(0);

 await page.evaluate(()=>window.composerProbe.set('1. Alpha\n2. Beta'));
 await expect(editor.locator('> ol > li')).toHaveCount(2);
 const formatToolbar=page.getByRole('toolbar',{name:'Format selected text',exact:true});
 const indentBtn=formatToolbar.getByRole('button',{name:'Indent list item',exact:true});
 const outdentBtn=formatToolbar.getByRole('button',{name:'Outdent list item',exact:true});

 // Select item 1 -> Indent is disabled; clicking it must NOT blur the editor or close the toolbar.
 await editor.locator('> ol > li p').nth(0).click();
 await waitSelectionText(page,'Alpha');
 await page.keyboard.press('End');
 await page.keyboard.press('Shift+Home');
 await expect(formatToolbar).toBeVisible();
 await expect(indentBtn).toBeDisabled();
 const disabledBox=await indentBtn.boundingBox();
 await page.mouse.click(disabledBox.x+disabledBox.width/2,disabledBox.y+disabledBox.height/2);
 await expect(editor).toBeFocused();
 await expect(formatToolbar).toBeVisible();

 // Select item 2 -> both Outdent and Indent enabled; click Indent, verify lower-alpha, click Outdent.
 await editor.locator('> ol > li p').nth(1).click();
 await waitSelectionText(page,'Beta');
 await page.keyboard.press('End');
 await page.keyboard.press('Shift+Home');
 await expect(indentBtn).toBeEnabled();
 await indentBtn.click();
 await expect(editor.locator('ol ol')).toHaveCount(1);
 assert.equal(await editor.locator('ol ol').evaluate(el=>getComputedStyle(el).listStyleType),'lower-alpha');
 await outdentBtn.click();
 await expect(editor.locator('ol ol')).toHaveCount(0);

 // Non-overlap geometry check at 390px, 320px, and 390px with 2x text (both editor and toolbar).
 const stressStyle=await page.addStyleTag({content:'/* stress */'});
 for(const [width,enlarged] of [[390,false],[320,false],[390,true]]){
  await page.setViewportSize({width,height:844});
  await stressStyle.evaluate((el,on)=>{el.textContent=on?'#amp-one,#amp-one [data-private="true"]{font-size:28px!important;line-height:42px!important}':''},enlarged);
  await editor.locator('> ol > li p').nth(1).click();
  await waitSelectionText(page,'Beta');
  await page.keyboard.press('End');
  await page.keyboard.press('Shift+Home');
  await expect(formatToolbar).toBeVisible();
  await expect(indentBtn).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>{
   const popup=document.querySelector('.a-composer-format');
   const sel=getSelection();
   if(!popup||!sel||!sel.rangeCount)return null;
   const p=popup.getBoundingClientRect(),s=sel.getRangeAt(0).getBoundingClientRect();
   const inViewport=p.left>=7.5&&p.right<=innerWidth-7.5&&p.top>=7.5&&p.bottom<=innerHeight-7.5;
   const noOverflow=popup.scrollWidth<=popup.clientWidth;
   const disjoint=p.bottom<=s.top+1||p.top>=s.bottom-1;
   return {inViewport,noOverflow,disjoint};
  })).toEqual({inViewport:true,noOverflow:true,disjoint:true});
 }
 await stressStyle.evaluate(el=>{el.textContent=''});
 cases.push('Contextual Indent/Outdent in selection toolbar keep focus on disabled clicks and never overlap selected text at 390px, 320px, or 2x text.');

 // 2. Mod-] / Mod-[ keyboard shortcuts on MacIntel & Win32 with event-count checks and independent 2-step Undo.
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

   await p.evaluate(()=>window.composerProbe.set('plain text'));
   await field.click();
   await waitSelectionText(p,'plain text');
   await p.keyboard.press(mod+'+BracketRight');
   assert.deepEqual(await p.evaluate(()=>({len:window.bracketKeys.length,last:window.bracketKeys.at(-1)})),{len:1,last:{key:']',prevented:false}});
   await p.keyboard.press(mod+'+BracketLeft');
   assert.deepEqual(await p.evaluate(()=>({len:window.bracketKeys.length,last:window.bracketKeys.at(-1)})),{len:2,last:{key:'[',prevented:false}});

   await p.evaluate(()=>window.composerProbe.set('1. One\n2. Two'));
   await expect(field.locator('> ol > li')).toHaveCount(2);
   await field.locator('> ol > li p').nth(1).click();
   await waitSelectionText(p,'Two');
   await p.keyboard.press('End');
   await p.keyboard.press(mod+'+BracketRight');
   await expect(field.locator('ol ol')).toHaveCount(1);
   assert.deepEqual(await p.evaluate(()=>({len:window.bracketKeys.length,last:window.bracketKeys.at(-1)})),{len:3,last:{key:']',prevented:true}});
   await p.keyboard.press(mod+'+BracketLeft');
   await expect(field.locator('ol ol')).toHaveCount(0);
   assert.deepEqual(await p.evaluate(()=>({len:window.bracketKeys.length,last:window.bracketKeys.at(-1)})),{len:4,last:{key:'[',prevented:true}});

   // Rapid Mod-] then Mod-[ must undo independently in two steps.
   await p.keyboard.press(mod+'+z');
   await expect(field.locator('ol ol')).toHaveCount(1);
   await p.keyboard.press(mod+'+z');
   await expect(field.locator('ol ol')).toHaveCount(0);

   // Item 1: Mod-] is consumed without altering the list.
   await field.locator('> ol > li p').nth(0).click();
   await waitSelectionText(p,'One');
   await p.keyboard.press('End');
   await p.keyboard.press(mod+'+BracketRight');
   assert.deepEqual(await p.evaluate(()=>({len:window.bracketKeys.length,last:window.bracketKeys.at(-1)})),{len:5,last:{key:']',prevented:true}});
   await expect(field.locator('> ol > li')).toHaveCount(2);
   cases.push(`${platform}: ${mod}+] and ${mod}+[ indent/outdent with independent Undo, consume on item 1, and stay native outside lists.`);
  }finally{await ctx.close();}
 }

 // 3. Mobile coarse-pointer controls with REAL .tap(), zero double-tap shift, 390x420 keyboard Send visibility,
 //    disabled-button tap focus retention, task toggle, Alt+F10/Escape, and external blur.
 {
  const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  try{
   const mobile=await ctx.newPage();
   mobile.on('pageerror',error=>errors.push(error.message));
   await mobile.route('**/list-fixture',route=>route.fulfill({contentType:'text/html',body:fixtureHtml}));
   await mobile.goto(vite.resolvedUrls.local[0]+'list-fixture');
   const mEditor=mobile.getByRole('textbox',{name:'Message Amplifier',exact:true});
   const listBar=mobile.getByRole('toolbar',{name:'List controls',exact:true});
   assert.equal(await mobile.evaluate(()=>matchMedia('(pointer: coarse)').matches),true);

   // Plain prose -> no list bar.
   await mobile.evaluate(()=>window.composerProbe.set('plain note'));
   await mEditor.tap();
   await expect(listBar).toHaveCount(0);

   // 3-bullet list: tapping item 3 mounts floating list bar with ZERO shift of bullet text (double-tap safe!).
   await mobile.evaluate(()=>window.composerProbe.set('- First\n- Second\n- Third'));
   await expect(mEditor.locator('> ul > li')).toHaveCount(3);
   await mobile.locator('#outside-target').tap();
   await expect(listBar).toHaveCount(0);
   const thirdBefore=await mEditor.locator('> ul > li p').nth(2).boundingBox();
   const tapX=thirdBefore.x+10,tapY=thirdBefore.y+thirdBefore.height/2;
   await mobile.touchscreen.tap(tapX,tapY);
   await expect(listBar).toBeVisible();
   const thirdAfter=await mEditor.locator('> ul > li p').nth(2).boundingBox();
   assert.ok(Math.abs(thirdAfter.y-thirdBefore.y)<1,`Floating list bar must not shift text under the finger (before=${thirdBefore.y}, after=${thirdAfter.y})`);
   // Second tap at the exact same coordinates must stay in item 3 and NOT hit Outdent.
   await mobile.touchscreen.tap(tapX,tapY);
   await expect(mEditor.locator('> ul > li')).toHaveCount(3);

   // Floating list bar must stay clear of the transcript's "End & follow" (.a-chat-jump) button at 390px and 320px.
   await mobile.evaluate(()=>window.composerProbe.setJump(true));
   const jumpBtn=mobile.getByRole('button',{name:'End & follow',exact:true});
   await expect(jumpBtn).toBeVisible();
   for(const [width,draft] of [[390,'- First\n- Second'],[320,'- [ ] First\n- [ ] Second']]){
    await mobile.setViewportSize({width,height:844});
    await mobile.evaluate(src=>window.composerProbe.set(src),draft);
    await mEditor.locator('li p').nth(1).tap();
    await expect(listBar).toBeVisible();
    await expect.poll(()=>mobile.evaluate(()=>{
     const bar=document.querySelector('.a-composer-list-bar')?.getBoundingClientRect();
     const jump=document.querySelector('.a-chat-jump button')?.getBoundingClientRect();
     if(!bar||!jump)return null;
     const hit=document.elementFromPoint(jump.left+jump.width/2,jump.top+jump.height/2);
     return {disjoint:bar.bottom<=jump.top+1||bar.top>=jump.bottom-1,jumpHittable:!!hit&&!!hit.closest('.a-chat-jump')};
    })).toEqual({disjoint:true,jumpHittable:true});
   }
   const clicksBefore=await mobile.evaluate(()=>window.composerProbe.jumpClicks());
   const jumpBox=await jumpBtn.boundingBox();
   await mobile.touchscreen.tap(jumpBox.x+jumpBox.width/2,jumpBox.y+jumpBox.height/2);
   assert.equal(await mobile.evaluate(()=>window.composerProbe.jumpClicks()),clicksBefore+1,'Tapping End & follow must activate jump button, not indent');
   assert.equal(await mEditor.locator('ul ul').count(),0,'Tapping End & follow must not indent the list');
   await mobile.evaluate(()=>window.composerProbe.setJump(false));
   await mobile.setViewportSize({width:390,height:844});
   await mobile.evaluate(()=>window.composerProbe.set('- First\n- Second\n- Third'));
   await expect(mEditor.locator('> ul > li')).toHaveCount(3);

   // Item 1: tapping disabled Indent must keep focus in editor and keep list bar visible!
   await mEditor.locator('> ul > li p').nth(0).tap();
   await waitSelectionText(mobile,'First');
   const mOutdent=listBar.getByRole('button',{name:'Outdent list item',exact:true});
   const mIndent=listBar.getByRole('button',{name:'Indent list item',exact:true});
   await expect(mOutdent).toBeEnabled();
   await expect(mIndent).toBeDisabled();
   const touchHeights=await listBar.locator('button').evaluateAll(btns=>btns.map(b=>b.getBoundingClientRect().height));
   for(const h of touchHeights)assert.ok(h>=44,`Mobile list button target must be >=44px, got ${h}`);
   const disabledIndentBox=await mIndent.boundingBox();
   await mobile.touchscreen.tap(disabledIndentBox.x+disabledIndentBox.width/2,disabledIndentBox.y+disabledIndentBox.height/2);
   await expect(mEditor).toBeFocused();
   await expect(listBar).toBeVisible();

   // Item 2: real .tap() on Indent and Outdent keeps editor focused.
   await mEditor.locator('> ul > li p').nth(1).tap();
   await waitSelectionText(mobile,'Second');
   await expect(mIndent).toBeEnabled();
   await mIndent.tap();
   await expect(mEditor.locator('ul ul')).toHaveCount(1);
   await expect(mEditor).toBeFocused();
   await mOutdent.tap();
   await expect(mEditor.locator('ul ul')).toHaveCount(0);
   await expect(mEditor).toBeFocused();

   // Keyboard Alt+F10 focuses the caret list bar; Escape stops propagation and returns focus to editor.
   await mobile.evaluate(()=>{window.escEscaped=0;window.addEventListener('keydown',e=>{if(e.key==='Escape')window.escEscaped++;});});
   await mobile.keyboard.press('Alt+F10');
   await expect(mOutdent).toBeFocused();
   await mobile.keyboard.press('Escape');
   await expect(mEditor).toBeFocused();
   assert.equal(await mobile.evaluate(()=>window.escEscaped),0,'Escape in list bar must stop propagation');

   // Selecting text hides caret list bar so only the selection toolbar is visible.
   await mobile.keyboard.press('End');
   await mobile.keyboard.press('Shift+Home');
   await expect(mobile.getByRole('toolbar',{name:'Format selected text',exact:true})).toBeVisible();
   await expect(listBar).toHaveCount(0);

   // 390x420 keyboard-sized panel: Send stays fully visible inside the form when caret is in a list!
   await mobile.setViewportSize({width:390,height:420});
   await mobile.evaluate(()=>window.composerProbe.set('- Single item'));
   await mEditor.locator('> ul > li p').nth(0).tap();
   await expect(listBar).toBeVisible();
   const sendVis=await mobile.evaluate(()=>{
    const form=document.querySelector('.a-composer').getBoundingClientRect();
    const send=document.querySelector('.a-send').getBoundingClientRect();
    const bar=document.querySelector('.a-composer-list-bar').getBoundingClientRect();
    return {
     sendInForm:send.top>=form.top-1&&send.bottom<=form.bottom+1&&send.bottom<=innerHeight,
     barDisjoint:bar.bottom<=form.top+1||bar.top>=form.bottom-1,
     singleRow:bar.height<=64,
    };
   });
   assert.deepEqual(sendVis,{sendInForm:true,barDisjoint:true,singleRow:true});

   // 320px width with task list item: single row, >=44px targets, real .tap() toggles Done button.
   await mobile.setViewportSize({width:320,height:844});
   await mobile.evaluate(()=>window.composerProbe.set('- [ ] Ship update'));
   await mEditor.locator('li[data-task] p').tap();
   await expect(listBar).toBeVisible();
   const doneBtn=listBar.getByRole('button',{name:'Done',exact:true});
   await expect(doneBtn).toBeVisible();
   await expect(doneBtn).toHaveAttribute('aria-pressed','false');
   const bar320=await listBar.evaluate(el=>({height:el.getBoundingClientRect().height,left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right,viewport:innerWidth}));
   assert.ok(bar320.height<=64&&bar320.left>=7.5&&bar320.right<=bar320.viewport-7.5,'320px task list bar stays single row inside viewport');
   await doneBtn.tap();
   await expect(doneBtn).toHaveAttribute('aria-pressed','true');
   assert.equal(await mobile.evaluate(()=>window.composerProbe.markdown()),'* [x] Ship update');

   // External tap blurs editor and dismisses list bar.
   await mobile.locator('#outside-target').tap();
   await expect(listBar).toHaveCount(0);
   cases.push('Mobile coarse-pointer: real .tap() verified with zero text shift, Send visible at 390x420, disabled Indent retains focus, 320px single-row task toggle, Alt+F10/Escape, and external blur.');
  }finally{await ctx.close();}
 }

 assert.deepEqual(errors,[]);
 await writeFile(`${dir}/result.json`,JSON.stringify({synthetic:true,cases,passed:cases.length,pageErrors:errors},null,2));
 console.log(JSON.stringify({synthetic:true,cases,passed:cases.length,pageErrors:errors}));
}finally{
 await browser?.close();
 await vite?.close();
}
