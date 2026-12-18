// Synthetic production-component/action-adapter checks for Chat helpers & inline suggestions.
import {createServer,transformWithEsbuild} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('../',import.meta.url)),fixture='tests/fixtures/transcript-suggestion-mounted.jsx';
const output=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/transcript-suggestion-mounted';

if(process.argv.includes('--preflight')){
 await transformWithEsbuild(await readFile(root+fixture,'utf8'),fixture,{loader:'jsx',jsx:'automatic'});
 console.log('Suggestion fixture JSX preflight passed; browser not run.');
}else{
 let vite,browser,page;
 const errors=[];
 await mkdir(output,{recursive:true});
 try{
  vite=await createServer({
   configFile:false,
   root,
   server:{host:'127.0.0.1',port:0,hmr:false},
   optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime']},
   plugins:[{
    name:'suggestion-fixture',
    configureServer(server){
     server.middlewares.use((req,res,next)=>{
      if(req.url!=='/suggestion-mounted')return next();
      res.setHeader('Content-Type','text/html');
      res.end('<!doctype html><main id="amp-one"><div id="fixture"></div></main><script type="module" src="/'+fixture+'"></script>');
     });
    },
   }],
  });
  await vite.listen();
  browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})});
  page=await browser.newPage({viewport:{width:1100,height:900}});
  page.on('pageerror',error=>errors.push(error.message));

  await page.goto(vite.resolvedUrls.local[0]+'suggestion-mounted');
  const editor=page.getByRole('textbox',{name:'Message Amplifier',exact:true});
  const acceptBtn=page.getByRole('button',{name:'Use suggested message'});
  await expect(editor).toBeVisible();
  await expect(acceptBtn).toBeVisible();

  // Suggestion renders inline as the placeholder with no banner label.
  await expect(page.locator('.a-composer-suggestion-text')).toHaveText('**literal** follow-up');
  await expect(page.locator('.a-composer-suggestion-label')).toHaveCount(0);
  await expect(page.locator('.a-composer-suggestion-accept kbd')).toBeVisible();
  await expect(page.locator('.a-composer-suggestion-accept kbd')).toHaveText('Tab');
  await expect(acceptBtn).toHaveAttribute('aria-keyshortcuts','Tab');
  await expect(page.locator('.a-composer-suggestion-touch-label')).toHaveCount(0);
  await expect(page.locator('.a-composer-suggestion-dismiss')).toHaveCount(0);
  await expect(editor).toHaveAccessibleDescription(/Enter to send.*Suggested message: \*\*literal\*\* follow-up\. Press Tab to use\.|Return adds a new line.*Suggested message: \*\*literal\*\* follow-up\. Press Tab to use\./);
  // Private suggestion text (including its screen-reader description) must stay out of visibleView().
  const desktopViews=await page.evaluate(()=>({
   ordinary:window.suggestionFixture.visibleView().visibleText,
   interfaceOnly:window.suggestionFixture.visibleView({interfaceOnly:true}).visibleText,
  }));
  assert.doesNotMatch(desktopViews.ordinary,/literal/);
  assert.doesNotMatch(desktopViews.interfaceOnly,/literal/);

  // Clicking empty space inside the composer surface borders focuses the editor.
  await page.evaluate(()=>document.activeElement?.blur?.());
  const surface=page.locator('.a-compose-surface');
  const box=await surface.boundingBox();
  await page.mouse.click(box.x+6,box.y+6);
  await expect(editor).toBeFocused();

  // Pressing Tab accepts the suggestion literally into the editor; Undo restores the suggestion immediately.
  await editor.press('Tab');
  await expect(acceptBtn).toHaveCount(0);
  const snapAfterTab=await page.evaluate(()=>window.suggestionFixture.snapshot());
  assert.equal(snapAfterTab.draft,'\\*\\*literal\\*\\* follow-up');
  await editor.press('ControlOrMeta+z');
  assert.equal((await page.evaluate(()=>window.suggestionFixture.snapshot())).draft,'');
  await expect(page.locator('.a-composer-suggestion-text')).toHaveText('**literal** follow-up');

  // Switching to chat two loads its suggestion cleanly.
  await page.evaluate(()=>window.suggestionFixture.select('two'));
  await expect(page.locator('.a-composer-suggestion-text')).toHaveText('Second chat follow-up');

  // On desktop (fine pointer), bumping Space or ` hides the suggestion temporarily; Backspace clearing it brings the suggestion right back.
  await editor.click();
  await editor.press('Space');
  await expect(acceptBtn).toHaveCount(0);
  assert.equal((await page.evaluate(()=>window.suggestionFixture.snapshot())).draft,' ');
  await editor.press('Backspace');
  assert.equal((await page.evaluate(()=>window.suggestionFixture.snapshot())).draft,'');
  await expect(page.locator('.a-composer-suggestion-text')).toHaveText('Second chat follow-up');

  await editor.press('`');
  await expect(acceptBtn).toHaveCount(0);
  await editor.press('Backspace');
  await expect(page.locator('.a-composer-suggestion-text')).toHaveText('Second chat follow-up');

  // Repeated held Backspace on an empty composer does NOT dismiss the restored suggestion.
  await editor.evaluate(node=>{
   node.dispatchEvent(new KeyboardEvent('keydown',{key:'Backspace',repeat:true,bubbles:true,cancelable:true}));
  });
  await expect(page.locator('.a-composer-suggestion-text')).toHaveText('Second chat follow-up');

  // A deliberate fresh Backspace on an already-empty composer dismisses the suggestion, and it stays dismissed across chat switches.
  await editor.press('Backspace');
  await expect(acceptBtn).toHaveCount(0);
  await page.evaluate(()=>window.suggestionFixture.select('one'));
  await expect(page.locator('.a-composer-suggestion-text')).toHaveText('**literal** follow-up');
  await page.evaluate(()=>window.suggestionFixture.select('two'));
  await expect(acceptBtn).toHaveCount(0);

  // Switching back to chat one restores its cached suggestion without issuing a second request.
  await page.evaluate(()=>window.suggestionFixture.select('one'));
  await expect(page.locator('.a-composer-suggestion-text')).toHaveText('**literal** follow-up');
  const oneRequests=await page.evaluate(()=>window.suggestionFixture.snapshot().calls.filter(c=>c.action==='session.suggestion.request'&&c.args.sessionId==='one').length);
  assert.equal(oneRequests,1);

  // Switching to chat three: typing hides the suggestion, clearing brings it right back, and fresh Delete dismisses it.
  await page.evaluate(()=>window.suggestionFixture.select('three'));
  await expect(acceptBtn).toBeVisible();
  await editor.click();
  await editor.pressSequentially('My own message');
  await expect(acceptBtn).toHaveCount(0);
  await editor.press('ControlOrMeta+a');
  await editor.press('Backspace');
  await expect(acceptBtn).toBeVisible();
  await editor.press('Delete');
  await expect(acceptBtn).toHaveCount(0);

  // Pending indicator: lightbulb appears only while generating, carries data-private="true", and disappears when ready or empty.
  const pendingIndicator=page.locator('[data-part="suggestion-pending"]');
  await expect(pendingIndicator).toHaveCount(0);
  await page.evaluate(()=>{window.suggestionFixture.resolveSlow(null);window.suggestionFixture.select('slow');});
  await expect(pendingIndicator).toBeVisible();
  await expect(pendingIndicator).toHaveAttribute('data-private','true');
  await expect(acceptBtn).toHaveCount(0);
  await page.evaluate(()=>window.suggestionFixture.resolveSlow('ready','Slow suggestion landed'));
  await expect(page.locator('.a-composer-suggestion-text')).toHaveText('Slow suggestion landed');
  await expect(pendingIndicator).toHaveCount(0);

  // Repeated Escape does NOT dismiss; fresh Escape DOES dismiss.
  await editor.click();
  await editor.evaluate(node=>{
   node.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',repeat:true,bubbles:true,cancelable:true}));
  });
  await expect(page.locator('.a-composer-suggestion-text')).toHaveText('Slow suggestion landed');
  await editor.press('Escape');
  await expect(acceptBtn).toHaveCount(0);

  // Changing helper settings invalidates and allows re-verifying pending -> empty cleanly clears the indicator.
  const trigger=page.locator('.a-helper-model-trigger');
  await expect(trigger).toContainText('Auto');
  await trigger.click();
  const dialog=page.getByRole('dialog',{name:'Helper model'});
  await expect(dialog).toBeVisible();
  await page.evaluate(()=>window.suggestionFixture.resolveSlow(null));
  await dialog.getByLabel('Connection',{exact:true}).selectOption('chatgpt');
  await dialog.getByLabel('Helper model',{exact:true}).selectOption('gpt-5.4-mini');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toContainText('ChatGPT Plan');
  await expect(trigger).toContainText('gpt-5.4-mini');
  await expect(pendingIndicator).toBeVisible();
  await page.evaluate(()=>window.suggestionFixture.resolveSlow('empty',null));
  await expect(pendingIndicator).toHaveCount(0);
  await expect(acceptBtn).toHaveCount(0);

  // Coarse pointer (mobile/touch): same inline capsule UI as desktop, with Space instead of Tab.
  const touchContext=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
  const touchPage=await touchContext.newPage();
  touchPage.on('pageerror',error=>errors.push(error.message));
  try{
   await touchPage.goto(vite.resolvedUrls.local[0]+'suggestion-mounted');
   // Inject the global unified.css coarse-pointer button rule to prove min-height:0 overrides it.
   await touchPage.addStyleTag({content:'@media(pointer:coarse){#amp-one button{min-height:44px}}'});
   assert.equal(await touchPage.evaluate(()=>matchMedia('(pointer: coarse)').matches),true);
   const touchEditor=touchPage.getByRole('textbox',{name:'Message Amplifier',exact:true});
   const touchAccept=touchPage.getByRole('button',{name:'Use suggested message'});
   const touchKbd=touchPage.locator('.a-composer-suggestion-accept kbd');
   await expect(touchAccept).toBeVisible();
   await expect(touchKbd).toBeVisible();
   await expect(touchKbd).toHaveText('Space');
   await expect(touchAccept).toHaveAttribute('aria-keyshortcuts','Space');
   await expect(touchPage.locator('.a-composer-suggestion-touch-label')).toHaveCount(0);
   await expect(touchPage.locator('.a-composer-suggestion-dismiss')).toHaveCount(0);
   await expect(touchEditor).toHaveAccessibleDescription(/Return adds a new line\. Use Send to send\. Suggested message: \*\*literal\*\* follow-up\. Press Space to use\./);
   const touchViews=await touchPage.evaluate(()=>({
    ordinary:window.suggestionFixture.visibleView().visibleText,
    interfaceOnly:window.suggestionFixture.visibleView({interfaceOnly:true}).visibleText,
   }));
   assert.doesNotMatch(touchViews.ordinary,/literal/);
   assert.doesNotMatch(touchViews.interfaceOnly,/literal/);
   const acceptMetrics=await touchAccept.evaluate(node=>{
    const cs=getComputedStyle(node),after=getComputedStyle(node,'::after'),rect=node.getBoundingClientRect();
    const suggestionBox=node.closest('.a-composer-suggestion').getBoundingClientRect();
    const afterWidth=parseFloat(after.width)||0,afterHeight=parseFloat(after.height)||0;
    const afterBottom=rect.bottom-(parseFloat(after.bottom)||0);
    return {display:cs.display,minHeight:cs.minHeight,rectHeight:rect.height,afterWidth,afterHeight,afterBottom,suggestionBottom:suggestionBox.bottom};
   });
   assert.equal(acceptMetrics.display,'inline-flex');
   assert.equal(acceptMetrics.minHeight,'0px');
   assert.ok(acceptMetrics.rectHeight<30,`Expected compact inline capsule height, got ${acceptMetrics.rectHeight}`);
   assert.ok(acceptMetrics.afterWidth>=44&&acceptMetrics.afterHeight>=30,`Expected expanded touch hit area via ::after, got ${JSON.stringify(acceptMetrics)}`);
   assert.ok(acceptMetrics.afterBottom<=acceptMetrics.suggestionBottom+0.5,`Expanded touch hit area must not extend below the writing row into controls beneath: ${JSON.stringify(acceptMetrics)}`);

   // Tapping the ghost text focuses the empty editor without accepting the suggestion.
   const ghostTextBox=await touchPage.locator('.a-composer-suggestion-text').boundingBox();
   await touchPage.touchscreen.tap(ghostTextBox.x+8,ghostTextBox.y+8);
   await expect(touchEditor).toBeFocused();
   assert.equal((await touchPage.evaluate(()=>window.suggestionFixture.snapshot())).draft,'');

   // Pressing Space on mobile accepts the suggestion literally; typing Space afterwards types a space; Undo reverses each step separately.
   await touchEditor.press('Space');
   await expect(touchAccept).toHaveCount(0);
   assert.equal((await touchPage.evaluate(()=>window.suggestionFixture.snapshot())).draft,'\\*\\*literal\\*\\* follow-up');
   await touchEditor.press('Space');
   assert.equal((await touchPage.evaluate(()=>window.suggestionFixture.snapshot())).draft,'\\*\\*literal\\*\\* follow-up ');
   await touchEditor.press('ControlOrMeta+z');
   assert.equal((await touchPage.evaluate(()=>window.suggestionFixture.snapshot())).draft,'\\*\\*literal\\*\\* follow-up');
   await touchEditor.press('ControlOrMeta+z');
   assert.equal((await touchPage.evaluate(()=>window.suggestionFixture.snapshot())).draft,'');
   await expect(touchAccept).toBeVisible();

   // Android soft keyboard Space (keydown 229 + cancelable beforeinput insertText ' ') accepts.
   await touchPage.evaluate(()=>window.suggestionFixture.select('two'));
   await expect(touchPage.locator('.a-composer-suggestion-text')).toHaveText('Second chat follow-up');
   await touchEditor.focus();
   const androidPrevented=await touchEditor.evaluate(node=>{
    const down=new KeyboardEvent('keydown',{key:'Unidentified',keyCode:229,bubbles:true,cancelable:true});
    node.dispatchEvent(down);
    const before=new InputEvent('beforeinput',{inputType:'insertText',data:' ',bubbles:true,cancelable:true});
    node.dispatchEvent(before);
    return before.defaultPrevented;
   });
   assert.equal(androidPrevented,true);
   await expect(touchAccept).toHaveCount(0);
   assert.equal((await touchPage.evaluate(()=>window.suggestionFixture.snapshot())).draft,'Second chat follow-up');

   // Switch to a >240-char suggestion on touch, capture visual check, then tap inside the expanded ::after hit area below the visual capsule.
   await touchPage.evaluate(()=>window.suggestionFixture.select('three'));
   await expect(touchAccept).toBeVisible();
   await expect(touchKbd).toHaveText('Space');
   await touchPage.screenshot({path:output+'/touch-suggestion-390.png'});
   const capsuleBox=await touchAccept.boundingBox();
   await touchPage.touchscreen.tap(capsuleBox.x+capsuleBox.width/2,capsuleBox.y+capsuleBox.height+3);
   await expect(touchAccept).toHaveCount(0);
   await expect(touchEditor).toBeFocused();
   const snapAfterTouch=await touchPage.evaluate(()=>window.suggestionFixture.snapshot());
   assert.ok(snapAfterTouch.draft.length>240,`Expected >240 char draft, got ${snapAfterTouch.draft.length}`);
   assert.match(snapAfterTouch.draft,/every automated test suite passes cleanly\.$/);

   // Reload touch page: iOS auto-capitalization (Shift+Space) still accepts the suggestion.
   await touchPage.reload();
   await expect(touchAccept).toBeVisible();
   await touchEditor.focus();
   await touchEditor.press('Shift+Space');
   await expect(touchAccept).toHaveCount(0);
   assert.equal((await touchPage.evaluate(()=>window.suggestionFixture.snapshot())).draft,'\\*\\*literal\\*\\* follow-up');

   // Hardware keyboard Tab on coarse pointer still accepts.
   await touchPage.evaluate(()=>window.suggestionFixture.select('two'));
   await expect(touchAccept).toBeVisible();
   await touchEditor.focus();
   await touchEditor.press('Tab');
   await expect(touchAccept).toHaveCount(0);
   assert.equal((await touchPage.evaluate(()=>window.suggestionFixture.snapshot())).draft,'Second chat follow-up');

   // Trusted IME-style bare insertText(' ') without keydown accepts on coarse pointer.
   await touchPage.evaluate(()=>window.suggestionFixture.select('three'));
   await expect(touchAccept).toBeVisible();
   await touchEditor.focus();
   await touchPage.keyboard.insertText(' ');
   await expect(touchAccept).toHaveCount(0);
   assert.match((await touchPage.evaluate(()=>window.suggestionFixture.snapshot())).draft,/every automated test suite passes cleanly\.$/);

   // Reload touch page: Ctrl+Space, non-cancelable beforeinput, and multi-character dictation do NOT accept.
   await touchPage.reload();
   await expect(touchAccept).toBeVisible();
   await touchEditor.focus();
   const ctrlPrevented=await touchEditor.evaluate(node=>{
    const down=new KeyboardEvent('keydown',{key:' ',ctrlKey:true,bubbles:true,cancelable:true});
    node.dispatchEvent(down);
    const before=new InputEvent('beforeinput',{inputType:'insertText',data:' ',bubbles:true,cancelable:true});
    node.dispatchEvent(before);
    return down.defaultPrevented||before.defaultPrevented;
   });
   assert.equal(ctrlPrevented,false);
   await expect(touchAccept).toHaveCount(0);
   assert.equal((await touchPage.evaluate(()=>window.suggestionFixture.snapshot())).draft,'');

   await touchPage.evaluate(()=>window.suggestionFixture.select('two'));
   await expect(touchAccept).toBeVisible();
   await touchEditor.focus();
   const nonCancelable=await touchEditor.evaluate(node=>{
    node.dispatchEvent(new KeyboardEvent('keydown',{key:'Unidentified',keyCode:229,bubbles:true,cancelable:true}));
    const before=new InputEvent('beforeinput',{inputType:'insertText',data:' ',bubbles:true,cancelable:false});
    node.dispatchEvent(before);
    return before.defaultPrevented;
   });
   assert.equal(nonCancelable,false);
   await expect(touchAccept).toHaveCount(0);
   assert.equal((await touchPage.evaluate(()=>window.suggestionFixture.snapshot())).draft,'');

   await touchPage.evaluate(()=>window.suggestionFixture.select('three'));
   await expect(touchAccept).toBeVisible();
   await touchEditor.focus();
   await touchPage.keyboard.insertText('hello ');
   await expect(touchAccept).toHaveCount(0);
   assert.equal((await touchPage.evaluate(()=>window.suggestionFixture.snapshot())).draft,'hello ');
  }finally{
   await touchContext.close();
  }

  assert.deepEqual(errors,[]);
  await writeFile(output+'/report.json',JSON.stringify({ok:true,errors},null,2));
 }finally{
  await page?.close();
  await browser?.close();
  await vite?.close();
 }
}
