// Real App mobile virtual-keyboard viewport sync and blur-safe touch submit checks.
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function settle(page){
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
}

function makeState(){
 const messages=Array.from({length:12},(_,i)=>({
  id:`m-${i+1}`,
  role:i%2===0?'user':'assistant',
  text:`Conversation turn ${i+1}: testing mobile viewport and keyboard behavior.`,
  createdAt:1700000000+i*10,
 }));
 return {
  revision:1,
  settings:{workspace:'/fixture'},
  runtime:{available:true},
  view:{navPinned:false,navExpanded:false},
  sessions:[{
   id:'mobile-chat',
   title:'Mobile keyboard check',
   sessionKind:'root',
   workspace:'/fixture',
   workspaceId:'project',
   status:'idle',
   historyManaged:true,
   historyLoaded:true,
   messages,
   workers:[],
  }],
  workspaces:[{id:'project',name:'Fixture',path:'/fixture',available:true}],
  selectedSessionId:'mobile-chat',
  selectedWorkspaceId:'project',
  setup:{providers:[{id:'fixture',module:'provider-fixture',config:{default_model:'fixture-model'}}],providersLoadedAt:1,providersWorkspace:'/fixture'},
  canvas:{open:false},
  voiceConfiguration:{available:true},
 };
}

async function mountApp(browser,vite,{viewport,hasTouch=false,isMobile=false,syntheticVisualViewport=false}){
 const state=makeState();
 const shell=createShellHttpFixture(()=>state);
 const sent=[],calls=[],errors=[];
 const context=await browser.newContext({viewport,hasTouch,isMobile});
 const page=await context.newPage();
 page.on('pageerror',err=>errors.push(err.message));
 await page.addInitScript(installFixtureEvents);
 if(syntheticVisualViewport){
  await page.addInitScript(()=>{
   const vv=new EventTarget();
   Object.assign(vv,{
    width:window.innerWidth,
    height:window.innerHeight,
    offsetTop:0,
    offsetLeft:0,
    pageTop:0,
    pageLeft:0,
    scale:1,
   });
   window.__setVisualViewport=({height,offsetTop=0,scale=1,width=window.innerWidth})=>{
    vv.width=width;
    vv.height=height;
    vv.offsetTop=offsetTop;
    vv.pageTop=offsetTop;
    vv.scale=scale;
    vv.dispatchEvent(new Event('resize'));
    vv.dispatchEvent(new Event('scroll'));
   };
   Object.defineProperty(window,'visualViewport',{configurable:true,get:()=>vv});
  });
 }
 await page.route('**/api/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  const shellResponse=shell.response(route.request());
  if(shellResponse!==undefined)return route.fulfill({json:shellResponse});
  if(path==='/api/state')return route.fulfill({json:shell.state()});
  if(path==='/api/actions'&&route.request().method()==='GET')return route.fulfill({json:[]});
  if(path!=='/api/actions')return route.fulfill({json:{ok:true}});
  const body=route.request().postDataJSON();
  calls.push(body);
  if(body.action==='view.update'){
   state.view={...state.view,...body.args.patch};
   state.revision++;
   return route.fulfill({json:{accepted:true,state:shell.state()}});
  }
  if(body.action==='conversation.send'){
   sent.push(body.args.text);
   const chat=state.sessions.find(s=>s.id===state.selectedSessionId);
   chat.messages.push({id:'sent-'+sent.length,inputId:body.id,role:'user',text:body.args.text,createdAt:Date.now()/1000,delivery:{status:'accepted'}});
   state.view={...state.view,draft:''};
   state.revision++;
   return route.fulfill({json:{accepted:true,delivery:'accepted',state:shell.state()}});
  }
  state.revision++;
  return route.fulfill({json:{accepted:true,state:shell.state()}});
 });
 await page.goto(vite.resolvedUrls.local[0]);
 await page.locator('#amp-one').waitFor();
 await page.locator('.a-markdown-composer').waitFor();
 await settle(page);
 return {context,page,state,sent,calls,errors};
}

let vite,browser;
try{
 vite=await createServer({
  configFile:false,
  root:fileURLToPath(new URL('../',import.meta.url)),
  cacheDir:fileURLToPath(new URL('../output/vite-mobile-keyboard-fixture',import.meta.url)),
  server:{host:'127.0.0.1',port:0,hmr:false},
  optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime']},
 });
 await vite.listen();
 browser=await chromium.launch({
  headless:true,
  args:process.env.CHROMIUM_SINGLE_PROCESS==='1'?['--single-process','--no-zygote']:[],
 });

 // --- Mobile scenarios (390x844, touch enabled, synthetic visualViewport) ---
 const mobile=await mountApp(browser,vite,{
  viewport:{width:390,height:844},
  hasTouch:true,
  isMobile:true,
  syntheticVisualViewport:true,
 });
 const {page,sent,calls,errors}=mobile;
 const editor=page.locator('.a-markdown-composer');
 const submit=page.locator('[data-part="composer-primary-action"]');

 // 1. Virtual keyboard opens (visualViewport shrinks from 844 -> 440, offsetTop = 0).
 await editor.click();
 await page.evaluate(()=>window.__setVisualViewport({height:440,offsetTop:0}));
 await settle(page);
 const shrunk=await page.evaluate(()=>{
  const app=document.getElementById('amp-one');
  const form=document.querySelector('.a-composer');
  const box=document.querySelector('.a-markdown-composer');
  const btn=document.querySelector('[data-part="composer-primary-action"]');
  return {
   viewportActive:app.dataset.viewportActive,
   keyboardOpen:app.dataset.keyboardOpen,
   appRect:app.getBoundingClientRect().toJSON(),
   formRect:form.getBoundingClientRect().toJSON(),
   editorRect:box.getBoundingClientRect().toJSON(),
   btnRect:btn.getBoundingClientRect().toJSON(),
  };
 });
 assert.equal(shrunk.viewportActive,'true','Mobile keyboard shrink activates viewport tracking');
 assert.equal(shrunk.keyboardOpen,'true','Mobile keyboard shrink sets keyboard-open state');
 assert.ok(shrunk.appRect.bottom<=440.5,`App bottom (${shrunk.appRect.bottom}) fits inside visualViewport height 440`);
 assert.ok(shrunk.formRect.top>=0&&shrunk.formRect.bottom<=440.5,`Composer (${shrunk.formRect.top}..${shrunk.formRect.bottom}) stays visible above keyboard`);
 assert.ok(shrunk.editorRect.top>=0&&shrunk.editorRect.bottom<=440.5,`Editor (${shrunk.editorRect.top}..${shrunk.editorRect.bottom}) stays visible above keyboard`);
 assert.ok(shrunk.btnRect.top>=0&&shrunk.btnRect.bottom<=440.5,`Submit button (${shrunk.btnRect.top}..${shrunk.btnRect.bottom}) stays visible above keyboard`);

 // 2. iOS Safari panned visual viewport (height = 504, offsetTop = 340 -> visible [340..844]).
 await page.evaluate(()=>window.__setVisualViewport({height:504,offsetTop:340}));
 await settle(page);
 const panned=await page.evaluate(()=>{
  const app=document.getElementById('amp-one');
  const header=document.querySelector('.a-work-header');
  const form=document.querySelector('.a-composer');
  const box=document.querySelector('.a-markdown-composer');
  const btn=document.querySelector('[data-part="composer-primary-action"]');
  return {
   appRect:app.getBoundingClientRect().toJSON(),
   headerRect:header.getBoundingClientRect().toJSON(),
   formRect:form.getBoundingClientRect().toJSON(),
   editorRect:box.getBoundingClientRect().toJSON(),
   btnRect:btn.getBoundingClientRect().toJSON(),
  };
 });
 assert.ok(panned.appRect.top>=339.5&&panned.appRect.bottom<=844.5,`Panned shell (${panned.appRect.top}..${panned.appRect.bottom}) aligns to [340..844]`);
 assert.ok(panned.headerRect.top>=339.5,`Header (${panned.headerRect.top}) stays visible in panned viewport`);
 assert.ok(panned.formRect.top>=339.5&&panned.formRect.bottom<=844.5,`Composer (${panned.formRect.top}..${panned.formRect.bottom}) stays visible in panned viewport`);
 assert.ok(panned.editorRect.top>=339.5&&panned.editorRect.bottom<=844.5,`Editor stays visible in panned viewport`);
 assert.ok(panned.btnRect.top>=339.5&&panned.btnRect.bottom<=844.5,`Submit button stays visible in panned viewport`);

 // 3. Keyboard closes -> restores full 844px layout without sticky inline caps.
 await page.evaluate(()=>window.__setVisualViewport({height:844,offsetTop:0}));
 await settle(page);
 const restored=await page.evaluate(()=>{
  const app=document.getElementById('amp-one');
  return {
   viewportActive:app.dataset.viewportActive||null,
   keyboardOpen:app.dataset.keyboardOpen||null,
   appHeight:app.getBoundingClientRect().height,
  };
 });
 assert.equal(restored.viewportActive,null);
 assert.equal(restored.keyboardOpen,null);
 assert.ok(restored.appHeight>=843,`Shell restores full height (${restored.appHeight})`);

 // 4. Blur-induced keyboard collapse between pointerdown and pointerup still submits on FIRST tap!
 await editor.click();
 await page.evaluate(()=>window.__setVisualViewport({height:440,offsetTop:0}));
 await settle(page);
 await page.keyboard.insertText('Mobile first tap survives blur resize');
 await expect(submit).toHaveAttribute('data-action','conversation.send');
 await expect(submit).toBeEnabled();
 const tapResult=await page.evaluate(async()=>{
  const box=document.querySelector('.a-markdown-composer');
  const btn=document.querySelector('[data-part="composer-primary-action"]');
  const beforeRect=btn.getBoundingClientRect();
  const x=beforeRect.left+beforeRect.width/2;
  const y=beforeRect.top+beforeRect.height/2;
  // Touch pointerdown on the visible Send button above the keyboard.
  btn.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerType:'touch',isPrimary:true,pointerId:11,clientX:x,clientY:y}));
  // Simulate iOS/Android blur collapsing the virtual keyboard before pointerup!
  box.blur();
  window.__setVisualViewport({height:844,offsetTop:0});
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const afterRect=btn.getBoundingClientRect();
  // Finger lifts at the ORIGINAL (x, y) — button has shifted ~400px down so no click fires on it!
  window.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,pointerType:'touch',isPrimary:true,pointerId:11,clientX:x,clientY:y}));
  return {beforeTop:beforeRect.top,afterTop:afterRect.top,shift:afterRect.top-beforeRect.top};
 });
 assert.ok(tapResult.shift>300,`Expected simulated blur layout shift > 300px, got ${tapResult.shift}`);
 await expect.poll(()=>sent.length).toBe(1);
 assert.equal(sent[0],'Mobile first tap survives blur resize');
 await expect.poll(async()=>await editor.textContent()).toBe('');

 // 5. Delayed compat click (>500ms later!) after Send flips to Voice/Stop is STILL suppressed
 //    and NEVER invokes call.start, while an immediate keyboard activation (Enter/Space) is NOT swallowed!
 await editor.click();
 await page.evaluate(()=>window.__setVisualViewport({height:440,offsetTop:0}));
 await settle(page);
 await page.keyboard.insertText('Single send no voice leak');
 await expect(submit).toHaveAttribute('data-action','conversation.send');
 await expect(submit).toBeEnabled();
 const tap5Coords=await page.evaluate(()=>{
  const btn=document.querySelector('[data-part="composer-primary-action"]');
  const rect=btn.getBoundingClientRect();
  const x=rect.left+rect.width/2,y=rect.top+rect.height/2;
  btn.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerType:'touch',isPrimary:true,pointerId:12,clientX:x,clientY:y}));
  window.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,pointerType:'touch',isPrimary:true,pointerId:12,clientX:x,clientY:y}));
  return {x,y};
 });
 // Wait > 500ms (past the old 400ms timer window!) and confirm button flipped to Voice (call.start).
 await expect.poll(()=>sent.length).toBe(2);
 await expect(submit).toHaveAttribute('data-action','call.start');
 await sleep(550);
 // Now deliver the delayed compatibility click (detail: 1) — must STILL be suppressed!
 await page.evaluate(({x,y})=>{
  const btn=document.querySelector('[data-part="composer-primary-action"]');
  btn.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,detail:1,clientX:x,clientY:y}));
 },tap5Coords);
 await sleep(100);
 assert.equal(sent.length,2,'Must send exactly once on touch tap + delayed compat click');
 assert.equal(sent[1],'Single send no voice leak');
 assert.equal(calls.filter(c=>c.action==='call.start').length,0,'Delayed (>500ms) compatibility click must never accidentally start a voice call');

 // 5b. Immediate keyboard activation (Enter/Space) right after touch submit (when NO compat click arrived) is NOT swallowed!
 await editor.click();
 await page.keyboard.insertText('Keyboard activation after touch submit');
 await expect(submit).toHaveAttribute('data-action','conversation.send');
 await page.evaluate(()=>{
  const btn=document.querySelector('[data-part="composer-primary-action"]');
  const rect=btn.getBoundingClientRect();
  const x=rect.left+rect.width/2,y=rect.top+rect.height/2;
  btn.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerType:'touch',isPrimary:true,pointerId:14,clientX:x,clientY:y}));
  window.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,pointerType:'touch',isPrimary:true,pointerId:14,clientX:x,clientY:y}));
 });
 await expect.poll(()=>sent.length).toBe(3);
 await expect(submit).toHaveAttribute('data-action','call.start');
 // Immediately focus and activate via keyboard Space — must NOT be swallowed by stale touch suppression!
 await submit.focus();
 await page.keyboard.press('Space');
 await expect.poll(()=>calls.filter(c=>c.action==='call.start').length).toBe(1);

 // 6. Touch drag > 16px off Submit cancels tap cleanly.
 await editor.click();
 await page.keyboard.insertText('Draft kept on drag');
 await expect(submit).toHaveAttribute('data-action','conversation.send');
 await page.evaluate(()=>{
  const btn=document.querySelector('[data-part="composer-primary-action"]');
  const rect=btn.getBoundingClientRect();
  const x=rect.left+rect.width/2,y=rect.top+rect.height/2;
  btn.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerType:'touch',isPrimary:true,pointerId:13,clientX:x,clientY:y}));
  window.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,pointerType:'touch',isPrimary:true,pointerId:13,clientX:x,clientY:y-35}));
 });
 await sleep(100);
 assert.equal(sent.length,3,'Dragging away from Send must not submit');
 assert.equal(await editor.textContent(),'Draft kept on drag');

 // 6b. Normal IME compositionend without pending external sync preserves ProseMirror undo history.
 await page.evaluate(()=>{
  const box=document.querySelector('.a-markdown-composer');
  box.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true,data:''}));
  box.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:''}));
 });
 await sleep(50);
 await page.keyboard.press(process.platform==='darwin'?'Meta+z':'Control+z');
 await expect.poll(async()=>await editor.textContent()).toBe('');

 // 7. Modal dialog (Worker) fits inside shrunk visualViewport above keyboard,
 //    and pinch-zoom (scale = 2) suppresses auto-reveal scrolling.
 await page.evaluate(()=>window.amplifier.dispatch('view.update',{patch:{panel:'worker'}}));
 await page.locator('#worker-instruction').waitFor();
 await page.locator('#worker-instruction').focus();
 await page.evaluate(()=>window.__setVisualViewport({height:420,offsetTop:0,scale:1}));
 await settle(page);
 const modalGeom=await page.evaluate(()=>{
  const overlay=document.querySelector('.a-overlay');
  const dialog=document.querySelector('.a-overlay .a-dialog');
  const input=document.getElementById('worker-instruction');
  return {
   overlayRect:overlay.getBoundingClientRect().toJSON(),
   dialogRect:dialog.getBoundingClientRect().toJSON(),
   inputRect:input.getBoundingClientRect().toJSON(),
  };
 });
 assert.ok(modalGeom.overlayRect.bottom<=420.5,`Modal overlay (${modalGeom.overlayRect.bottom}) fits above keyboard`);
 assert.ok(modalGeom.dialogRect.bottom<=420.5,`Modal dialog (${modalGeom.dialogRect.bottom}) fits above keyboard`);
 assert.ok(modalGeom.inputRect.top>=0&&modalGeom.inputRect.bottom<=420.5,`Modal textarea (${modalGeom.inputRect.top}..${modalGeom.inputRect.bottom}) stays visible above keyboard`);
 // Pinch-zoom disables viewportActive override and does not auto-scroll.
 await page.evaluate(()=>window.__setVisualViewport({height:420,offsetTop:80,scale:2}));
 await settle(page);
 assert.equal(await page.evaluate(()=>document.getElementById('amp-one').dataset.viewportActive||null),null,'Pinch-zoom disables viewport override');
 assert.deepEqual(errors,[],'No page errors during mobile scenarios');
 await mobile.context.close();

 // --- Desktop regression check (1280x900, fine pointer) ---
 const desktop=await mountApp(browser,vite,{
  viewport:{width:1280,height:900},
  hasTouch:false,
  isMobile:false,
  syntheticVisualViewport:false,
 });
 const dEditor=desktop.page.locator('.a-markdown-composer');
 await dEditor.click();
 assert.equal(await desktop.page.evaluate(()=>document.getElementById('amp-one').dataset.viewportActive||null),null,'Desktop does not activate mobile viewport override');
 await desktop.page.keyboard.type('Line one');
 await desktop.page.keyboard.press('Shift+Enter');
 await desktop.page.keyboard.type('Line two');
 await desktop.page.keyboard.press('Enter');
 await expect.poll(()=>desktop.sent.length).toBe(1);
 assert.equal(desktop.sent[0],'Line one\n\nLine two','Desktop Shift+Enter newline and Enter send remain intact');
 assert.deepEqual(desktop.errors,[],'No page errors during desktop regression check');
 await desktop.context.close();

 console.log(JSON.stringify({
  ok:true,
  scenarios:10,
  mobileSent:sent.length,
  desktopSent:desktop.sent.length,
  blurShiftPx:Math.round(tapResult.shift),
 },null,2));
}finally{
 await browser?.close();
 await vite?.close();
}
