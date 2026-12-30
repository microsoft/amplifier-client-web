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

  // Suggestion renders inline as the placeholder with Tab capsule and compact dismiss ×, no banner label.
  const dismissBtn=page.getByRole('button',{name:'Dismiss suggested message'});
  const bulbBtn=page.locator('[data-part="suggestion-trigger"]');
  await expect(page.locator('.a-composer-suggestion-text')).toHaveText('**literal** follow-up');
  await expect(page.locator('.a-composer-suggestion-label')).toHaveCount(0);
  await expect(page.locator('.a-composer-suggestion-accept kbd')).toBeVisible();
  await expect(page.locator('.a-composer-suggestion-accept kbd')).toHaveText('Tab');
  await expect(acceptBtn).toHaveAttribute('aria-keyshortcuts','Tab');
  await expect(page.locator('.a-composer-suggestion-touch-label')).toHaveCount(0);
  await expect(dismissBtn).toBeVisible();
  await expect(bulbBtn).toBeVisible();
  await expect(bulbBtn).toHaveAttribute('data-pending','false');
  await expect(bulbBtn).toHaveAttribute('data-private','true');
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

  // Persistent lightbulb: solid when idle (data-pending="false"), pulsing when generating (data-pending="true"),
  // restores dismissed suggestions without a new request, cycles with declined context, and assists drafts in a preview bar.
  await expect(bulbBtn).toHaveAttribute('data-pending','false');
  await page.evaluate(()=>{window.suggestionFixture.resolveSlow(null);window.suggestionFixture.select('slow');});
  await expect(bulbBtn).toHaveAttribute('data-pending','true');
  await expect(bulbBtn).toHaveAttribute('aria-busy','true');
  await expect(bulbBtn).toHaveAttribute('data-private','true');
  await expect(acceptBtn).toHaveCount(0);

  // Verify action-feedback.css does NOT turn the pending lightbulb into a circular spinner, while an ordinary busy button still spins.
  const pendingStyles=await page.evaluate(()=>{
   const bulb=document.querySelector('[data-part="suggestion-trigger"]');
   const bulbSvg=bulb.querySelector('svg');
   const bulbPath=bulbSvg.querySelector('path');
   const ordinary=document.querySelector('[data-part="ordinary-busy-button"]');
   const ordinarySvg=ordinary.querySelector('svg');
   const ordinaryPath=ordinarySvg.querySelector('path');
   return {
    bulbCursor:getComputedStyle(bulb).cursor,
    bulbOpacity:getComputedStyle(bulb).opacity,
    bulbAnim:getComputedStyle(bulbSvg).animationName,
    bulbBorder:getComputedStyle(bulbSvg).borderTopWidth,
    bulbPathVis:getComputedStyle(bulbPath).visibility,
    ordinaryAnim:getComputedStyle(ordinarySvg).animationName,
    ordinaryBorder:getComputedStyle(ordinarySvg).borderTopWidth,
    ordinaryPathVis:getComputedStyle(ordinaryPath).visibility,
   };
  });
  assert.equal(pendingStyles.bulbCursor,'pointer');
  assert.equal(pendingStyles.bulbOpacity,'1');
  assert.equal(pendingStyles.bulbAnim,'ampSuggestionPulse');
  assert.equal(pendingStyles.bulbBorder,'0px');
  assert.equal(pendingStyles.bulbPathVis,'visible');
  assert.equal(pendingStyles.ordinaryAnim,'a-action-working');
  assert.equal(pendingStyles.ordinaryBorder,'2px');
  assert.equal(pendingStyles.ordinaryPathVis,'hidden');

  // Reduced motion and forced colors keep a static, visible bulb (no spinner) and forced colors adds a distinct pending outline.
  await page.emulateMedia({reducedMotion:'reduce'});
  const reducedStyles=await page.evaluate(()=>{
   const svg=document.querySelector('[data-part="suggestion-trigger"] svg');
   return {anim:getComputedStyle(svg).animationName,border:getComputedStyle(svg).borderTopWidth,pathVis:getComputedStyle(svg.querySelector('path')).visibility};
  });
  assert.equal(reducedStyles.anim,'none');
  assert.equal(reducedStyles.border,'0px');
  assert.equal(reducedStyles.pathVis,'visible');

  await page.emulateMedia({reducedMotion:'no-preference',forcedColors:'active'});
  const forcedStyles=await page.evaluate(()=>{
   const bulb=document.querySelector('[data-part="suggestion-trigger"]');
   const svg=bulb.querySelector('svg');
   return {outlineStyle:getComputedStyle(bulb).outlineStyle,anim:getComputedStyle(svg).animationName,border:getComputedStyle(svg).borderTopWidth,pathVis:getComputedStyle(svg.querySelector('path')).visibility};
  });
  assert.equal(forcedStyles.outlineStyle,'dashed');
  assert.equal(forcedStyles.anim,'none');
  assert.equal(forcedStyles.border,'0px');
  assert.equal(forcedStyles.pathVis,'visible');
  await page.emulateMedia({forcedColors:'none'});

  // Clicking the pulsing lightbulb cancels the in-flight request; clicking again restarts and resolves cleanly.
  await bulbBtn.click();
  await expect(bulbBtn).toHaveAttribute('data-pending','false');
  assert.ok((await page.evaluate(()=>window.suggestionFixture.snapshot().calls.some(c=>c.action==='session.suggestion.cancel'&&c.args.sessionId==='slow'))),'clicking pending bulb cancels in-flight request');
  await bulbBtn.click();
  await expect(bulbBtn).toHaveAttribute('data-pending','true');
  await page.evaluate(()=>window.suggestionFixture.resolveSlow('ready','Slow suggestion landed'));
  await expect(page.locator('.a-composer-suggestion-text')).toHaveText('Slow suggestion landed');
  await expect(bulbBtn).toHaveAttribute('data-pending','false');

  // Repeated Escape does NOT dismiss; fresh Escape DOES dismiss; clicking lightbulb restores it instantly.
  await editor.click();
  await editor.evaluate(node=>{
   node.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',repeat:true,bubbles:true,cancelable:true}));
  });
  await expect(page.locator('.a-composer-suggestion-text')).toHaveText('Slow suggestion landed');
  await editor.press('Escape');
  await expect(acceptBtn).toHaveCount(0);
  await expect(bulbBtn).toHaveAttribute('aria-label','Restore suggested message');
  const slowCallsBeforeRestore=await page.evaluate(()=>window.suggestionFixture.snapshot().calls.filter(c=>c.action==='session.suggestion.request'&&c.args.sessionId==='slow').length);
  await bulbBtn.click();
  await expect(page.locator('.a-composer-suggestion-text')).toHaveText('Slow suggestion landed');
  assert.equal(await page.evaluate(()=>window.suggestionFixture.snapshot().calls.filter(c=>c.action==='session.suggestion.request'&&c.args.sessionId==='slow').length),slowCallsBeforeRestore);

  // Clicking dismiss × hides ghost; clicking lightbulb restores; clicking lightbulb while ghost visible asks for a different suggestion.
  await page.evaluate(()=>window.suggestionFixture.select('one'));
  await expect(page.locator('.a-composer-suggestion-text')).toHaveText('**literal** follow-up');
  await dismissBtn.click();
  await expect(acceptBtn).toHaveCount(0);
  await bulbBtn.click();
  await expect(page.locator('.a-composer-suggestion-text')).toHaveText('**literal** follow-up');
  await bulbBtn.click();
  await expect(page.locator('.a-composer-suggestion-text')).toHaveText('Alternative for one (#2)');

  // State 3: typing a draft -> click lightbulb -> non-destructive preview bar -> retry from unchanged draft -> Tab applies -> Undo reverts.
  await editor.click();
  await editor.pressSequentially('polish my note');
  await expect(bulbBtn).toHaveAttribute('aria-label','Improve or draft from your message');
  await bulbBtn.click();
  const preview=page.locator('[data-part="draft-suggestion-preview"]');
  await expect(preview).toBeVisible();
  await expect(preview).toHaveAttribute('data-private','true');
  await expect(preview.locator('.a-draft-suggestion-body')).toContainText('Refined draft:');
  assert.equal((await page.evaluate(()=>window.suggestionFixture.snapshot())).draft,'polish my note','draft stays untouched while previewing');
  // Clicking bulb again retries from original draft with declined list; a third click repeating the prior result keeps the preview AND surfaces a visible notice in the DOM.
  await bulbBtn.click();
  await expect(preview.locator('.a-draft-suggestion-body')).toContainText('Alternative draft:');
  await bulbBtn.click();
  await expect(preview.locator('.a-draft-suggestion-body')).toContainText('Alternative draft:');
  await expect(page.locator('[data-part="suggestion-notice"]')).toContainText(/No different suggestion/i);
  // Backspace edits the draft normally and hides the preview instead of swallowing the key.
  await editor.focus();
  await editor.press('Backspace');
  await expect(preview).toHaveCount(0);
  assert.equal((await page.evaluate(()=>window.suggestionFixture.snapshot())).draft,'polish my not');
  // Generate preview again, accept with Tab, then revert with the one-tap Undo bar.
  await bulbBtn.click();
  await expect(preview).toBeVisible();
  await editor.focus();
  await editor.press('Tab');
  await expect(preview).toHaveCount(0);
  await expect(page.locator('[data-part="draft-suggestion-undo"]')).toBeVisible();
  assert.match((await page.evaluate(()=>window.suggestionFixture.snapshot())).draft,/Refined draft:/);
  await page.locator('[data-part="draft-suggestion-undo"] button').click();
  await expect(page.locator('[data-part="draft-suggestion-undo"]')).toHaveCount(0);
  assert.equal((await page.evaluate(()=>window.suggestionFixture.snapshot())).draft,'polish my not');

  // Normalized Markdown draft loaded on remount (- foo) must still show and accept the preview,
  // and while caret is inside a desktop list item, Tab badge is hidden so Tab indents the list.
  await page.evaluate(()=>window.suggestionFixture.select('two','- foo'));
  await bulbBtn.click();
  await expect(preview).toBeVisible();
  await editor.focus();
  await expect(preview.locator('.a-draft-suggestion-accept kbd')).toHaveCount(0);
  await preview.locator('.a-draft-suggestion-accept').click();
  await expect(preview).toHaveCount(0);
  assert.match((await page.evaluate(()=>window.suggestionFixture.snapshot())).draft,/Refined draft:/);

  // Clear draft and return to slow chat to verify helper settings change invalidation.
  await editor.press('ControlOrMeta+a');
  await editor.press('Backspace');
  await page.evaluate(()=>{window.suggestionFixture.resolveSlow(null);window.suggestionFixture.select('slow');});
  await expect(page.locator('.a-composer-suggestion-text')).toHaveText('Slow suggestion landed');

  // Changing helper settings invalidates and allows re-verifying pending -> empty cleanly clears the pulsing state.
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
  await expect(bulbBtn).toHaveAttribute('data-pending','true');
  await page.evaluate(()=>window.suggestionFixture.resolveSlow('empty',null));
  await expect(bulbBtn).toHaveAttribute('data-pending','false');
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
   await expect(touchPage.locator('.a-composer-suggestion-dismiss')).toBeVisible();
   // Verify expanded touch hit targets for Space capsule and dismiss × do not overlap.
   const hitSeparation=await touchPage.evaluate(()=>{
    const accept=document.querySelector('.a-composer-suggestion-accept'),dismiss=document.querySelector('.a-composer-suggestion-dismiss');
    const ar=accept.getBoundingClientRect(),dr=dismiss.getBoundingClientRect();
    const ac=getComputedStyle(accept,'::after'),dc=getComputedStyle(dismiss,'::after');
    const acceptRight=ar.right-(parseFloat(ac.right)||0),dismissLeft=dr.left+(parseFloat(dc.left)||0);
    return {acceptRight,dismissLeft,gap:dismissLeft-acceptRight};
   });
   assert.ok(hitSeparation.gap>=0,`Ghost accept and dismiss touch targets must not overlap: ${JSON.stringify(hitSeparation)}`);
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

   // Mobile State 3: tap lightbulb -> preview bar with Space badge & × -> dismiss × keeps draft -> tap lightbulb again -> Space accepts -> one-tap Undo restores!
   const touchBulb=touchPage.locator('[data-part="suggestion-trigger"]');
   await expect(touchBulb).toBeVisible();
   await touchBulb.click();
   const touchPreview=touchPage.locator('[data-part="draft-suggestion-preview"]');
   await expect(touchPreview).toBeVisible();
   await expect(touchPreview.locator('.a-draft-suggestion-accept kbd')).toHaveText('Space');
   await touchPreview.locator('.a-draft-suggestion-dismiss').click();
   await expect(touchPreview).toHaveCount(0);
   assert.equal((await touchPage.evaluate(()=>window.suggestionFixture.snapshot())).draft,'hello ');

   await touchBulb.click();
   await expect(touchPreview).toBeVisible();
   await touchEditor.focus();
   await touchEditor.press('Space');
   await expect(touchPreview).toHaveCount(0);
   const touchUndo=touchPage.locator('[data-part="draft-suggestion-undo"] button');
   await expect(touchUndo).toHaveText('Undo');
   assert.match((await touchPage.evaluate(()=>window.suggestionFixture.snapshot())).draft,/Alternative draft:/,'dismissing with × recorded the first rewrite as declined');
   // Even if the user types after Space accidentally accepts on mobile, "Restore my draft" stays available and restores the original draft!
   await touchPage.keyboard.insertText(' extra');
   await expect(touchUndo).toHaveText('Restore my draft');
   await touchUndo.click();
   await expect(touchPage.locator('[data-part="draft-suggestion-undo"]')).toHaveCount(0);
   assert.equal((await touchPage.evaluate(()=>window.suggestionFixture.snapshot())).draft,'hello');

   // Type a character then delete it after accepting: button stays "Restore my draft" and restores original (never undoes just the backspace).
   await touchPage.evaluate(()=>window.suggestionFixture.select('two','keep my original'));
   await touchBulb.click();
   await expect(touchPreview).toBeVisible();
   await touchEditor.focus();
   await touchEditor.press('Space');
   await expect(touchUndo).toHaveText('Undo');
   await touchEditor.press('w');
   await touchEditor.press('Backspace');
   await expect(touchUndo).toHaveText('Restore my draft');
   await touchUndo.click();
   await expect(touchPage.locator('[data-part="draft-suggestion-undo"]')).toHaveCount(0);
   assert.equal((await touchPage.evaluate(()=>window.suggestionFixture.snapshot())).draft,'keep my original');

   // Android IME: compositionstart -> tap bulb -> preview renders immediately even during composition -> compositionend without changing draft keeps preview visible!
   await touchPage.evaluate(()=>window.suggestionFixture.select('one','tighten this up '));
   await touchEditor.focus();
   await touchEditor.evaluate(node=>{node.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));});
   await touchBulb.click();
   await expect(touchPreview).toBeVisible();
   await touchEditor.evaluate(node=>{node.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}));});
   await expect(touchPreview).toBeVisible();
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
