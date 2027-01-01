// Real Chromium browser geometry, focus, selection, and createChatScroll + useInterimReplies
// lifecycle checks for microsoft/amplifier-unified#3433. Synthetic messages only.
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('../',import.meta.url));
const html=`<!doctype html><html><head><title>Interim replies fixture</title><style>
html,body{margin:0;font:14px/20px sans-serif}
#pane{height:500px;overflow:auto;overflow-anchor:none;scroll-padding-top:16px}
.msg{margin:0;padding:16px;box-sizing:border-box;min-height:120px}
.tall{min-height:900px}
.huge{min-height:1600px}
.interim-group{height:36px;display:flex;align-items:center}
</style></head><body><div id="root"></div><script type="module" src="/tests/fixtures/interim-replies-fixture.jsx"></script></body></html>`;

const completed=(g,finals,inputs=['in'])=>({version:1,generationId:g,status:'completed',phase:'interim',finalMessageIds:finals,inputIds:inputs});
const finalMeta=(g,finals,inputs=['in'])=>({version:1,generationId:g,status:'completed',phase:'final',finalMessageIds:finals,inputIds:inputs});
const frames=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));

let vite,browser;
try{
 vite=await createServer({root,configFile:false,appType:'custom',logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false}});
 vite.middlewares.use((request,response,next)=>{
  if(request.url?.split('?')[0]!=='/interim-replies')return next();
  response.setHeader('Content-Type','text/html');
  response.end(html);
 });
 await vite.listen();
 const url=vite.resolvedUrls.local[0]+'interim-replies';
 browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),args:['--disable-dev-shm-usage']});
 const errors=[];

 // 1. Initial open with saved mid-chat scroll position folds already-completed turns immediately.
 {
  const page=await browser.newPage({viewport:{width:900,height:700}});
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(({initial})=>{
   sessionStorage.setItem('amplifier.chat-reading.v1',JSON.stringify({alpha:{mode:'manual-reading',messageId:'h1-final',offset:0,top:150}}));
   window.__initialMessages=initial;
  },{initial:[
   {id:'h1-user',role:'user',text:'Turn 1'},
   {id:'h1-progress',role:'assistant',generationId:'g1',text:'Turn 1 interim',className:'tall',response:completed('g1',['h1-final'])},
   {id:'h1-final',role:'assistant',generationId:'g1',text:'Turn 1 final',className:'tall',response:finalMeta('g1',['h1-final'])},
   {id:'h2-user',role:'user',text:'Turn 2'},
   {id:'h2-progress',role:'assistant',generationId:'g2',text:'Turn 2 interim',className:'tall',response:completed('g2',['h2-final'])},
   {id:'h2-final',role:'assistant',generationId:'g2',text:'Turn 2 final',className:'tall',response:finalMeta('g2',['h2-final'])},
  ]});
  await page.goto(url);
  await page.waitForFunction(()=>!!window.interimTest);
  await frames(page);
  const state=await page.evaluate(()=>({
   rows:window.interimTest.rows(),
   scroll:window.interimTest.scroll.current.getState(),
   remaining:window.interimTest.pane.scrollHeight-window.interimTest.pane.clientHeight-window.interimTest.pane.scrollTop,
  }));
  assert.deepEqual(state.rows,['h1-user','interim:g1','h1-final','h2-user','interim:g2','h2-final']);
  assert.equal(state.scroll.kind,'manual-reading');
  assert.ok(state.remaining>80,'restored mid-chat scroll is above bottom');

  // 2. Prepending paginated earlier history while scrolled up folds immediately without deferring.
  await page.evaluate(({earlier})=>{
   const existing=window.__initialMessages;
   window.interimTest.setMessages([...earlier,...existing]);
  },{earlier:[
   {id:'h0-user',role:'user',text:'Turn 0'},
   {id:'h0-progress',role:'assistant',generationId:'g0',text:'Turn 0 interim',className:'tall',response:completed('g0',['h0-final'])},
   {id:'h0-final',role:'assistant',generationId:'g0',text:'Turn 0 final',className:'tall',response:finalMeta('g0',['h0-final'])},
  ]});
  await frames(page);
  assert.deepEqual(await page.evaluate(()=>window.interimTest.rows()),
   ['h0-user','interim:g0','h0-final','h1-user','interim:g1','h1-final','h2-user','interim:g2','h2-final']);
  await page.close();
 }

 // 3. Default pinned-anchor ("Stay at start of reply") live turn with output > 1 viewport collapses cleanly.
 {
  const page=await browser.newPage({viewport:{width:900,height:700}});
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
   window.__initialMessages=[
    {id:'old',role:'assistant',text:'Older history',className:'huge'},
    {id:'u-live',role:'user',inputId:'in-live',text:'Latest prompt'},
   ];
  });
  await page.goto(url);
  await page.waitForFunction(()=>!!window.interimTest);
  await frames(page);
  await page.evaluate(()=>window.interimTest.scroll.current.submitted('in-live'));
  await frames(page);
  // Emit tall live interim updates while turn is in-flight.
  await page.evaluate(()=>{
   window.interimTest.setMessages([
    {id:'old',role:'assistant',text:'Older history',className:'huge'},
    {id:'u-live',role:'user',inputId:'in-live',text:'Latest prompt'},
    {id:'l-p1',role:'assistant',generationId:'g-live',text:'Working step 1',className:'tall'},
    {id:'l-p2',role:'assistant',generationId:'g-live',text:'Working step 2',className:'tall'},
   ]);
  });
  await frames(page);
  const mid=await page.evaluate(()=>({
   rows:window.interimTest.rows(),
   scroll:window.interimTest.scroll.current.getState(),
   remaining:window.interimTest.pane.scrollHeight-window.interimTest.pane.clientHeight-window.interimTest.pane.scrollTop,
  }));
  assert.deepEqual(mid.rows,['old','u-live','l-p1','l-p2']);
  assert.equal(mid.scroll.kind,'pinned-anchor');
  assert.ok(mid.remaining>80,'pinned-anchor with tall interim output is !isNearBottom');

  // Complete turn with a tall final answer (> 1 viewport).
  await page.evaluate(({c,f})=>{
   window.interimTest.setMessages([
    {id:'old',role:'assistant',text:'Older history',className:'huge'},
    {id:'u-live',role:'user',inputId:'in-live',text:'Latest prompt'},
    {id:'l-p1',role:'assistant',generationId:'g-live',text:'Working step 1',className:'tall',response:c},
    {id:'l-p2',role:'assistant',generationId:'g-live',text:'Working step 2',className:'tall',response:c},
    {id:'l-final',role:'assistant',generationId:'g-live',text:'Long final answer',className:'huge',response:f},
   ]);
  },{c:completed('g-live',['l-final'],['in-live']),f:finalMeta('g-live',['l-final'],['in-live'])});
  await frames(page);
  const after=await page.evaluate(()=>({
   rows:window.interimTest.rows(),
   scroll:window.interimTest.scroll.current.getState(),
   remaining:window.interimTest.pane.scrollHeight-window.interimTest.pane.clientHeight-window.interimTest.pane.scrollTop,
   anchorBottom:document.querySelector('[data-message-id="u-live"]').getBoundingClientRect().bottom-window.interimTest.pane.getBoundingClientRect().top,
  }));
  assert.deepEqual(after.rows,['old','u-live','interim:g-live','l-final']);
  assert.equal(after.scroll.kind,'pinned-anchor');
  assert.ok(after.remaining>80,'tall final answer keeps !isNearBottom true under pinned-anchor');
  assert.ok(Math.abs(after.anchorBottom-16)<2,'pinned-anchor stays aligned to reply start');
  await page.close();
 }

 // 4. Real DOM focus, selection, and manual wheel reading defer that specific live group and release cleanly.
 {
  const page=await browser.newPage({viewport:{width:900,height:700}});
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
   window.__initialMessages=[
    {id:'old',role:'assistant',text:'Older history',className:'huge'},
    {id:'u1',role:'user',inputId:'in-1',text:'Prompt 1'},
    {id:'p1',role:'assistant',generationId:'g-1',text:'Inspecting files...',className:'tall'},
   ];
  });
  await page.goto(url);
  await page.waitForFunction(()=>!!window.interimTest);
  await frames(page);
  await page.evaluate(()=>window.interimTest.scroll.current.submitted('in-1'));
  await frames(page);
  // Real focus inside p1 defers g-1; moving focus to f1 releases g-1.
  await page.evaluate(()=>document.querySelector('[data-message-id="p1"] .msg-btn').focus());
  await page.evaluate(({c,f})=>{
   window.interimTest.setMessages([
    {id:'old',role:'assistant',text:'Older history',className:'huge'},
    {id:'u1',role:'user',inputId:'in-1',text:'Prompt 1'},
    {id:'p1',role:'assistant',generationId:'g-1',text:'Inspecting files...',className:'tall',response:c},
    {id:'f1',role:'assistant',generationId:'g-1',text:'Done 1',className:'huge',response:f},
   ]);
  },{c:completed('g-1',['f1'],['in-1']),f:finalMeta('g-1',['f1'],['in-1'])});
  await frames(page);
  assert.deepEqual(await page.evaluate(()=>window.interimTest.rows()),['old','u1','p1','f1']);
  await page.evaluate(()=>document.querySelector('[data-message-id="f1"] .msg-btn').focus());
  await expect.poll(()=>page.evaluate(()=>window.interimTest.rows())).toEqual(['old','u1','interim:g-1','f1']);

  // Real selection inside p2 defers g-2; collapsing selection releases g-2.
  await page.evaluate(({c1,f1})=>{
   window.interimTest.scroll.current.submitted('in-2');
   window.interimTest.setMessages([
    {id:'old',role:'assistant',text:'Older history',className:'huge'},
    {id:'u1',role:'user',inputId:'in-1',text:'Prompt 1'},
    {id:'p1',role:'assistant',generationId:'g-1',text:'Inspecting files...',className:'tall',response:c1},
    {id:'f1',role:'assistant',generationId:'g-1',text:'Done 1',className:'huge',response:f1},
    {id:'u2',role:'user',inputId:'in-2',text:'Prompt 2'},
    {id:'p2',role:'assistant',generationId:'g-2',text:'Selecting interim prose',className:'tall'},
   ]);
  },{c1:completed('g-1',['f1'],['in-1']),f1:finalMeta('g-1',['f1'],['in-1'])});
  await frames(page);
  await page.evaluate(()=>{
   const text=document.querySelector('[data-message-id="p2"] .msg-text').firstChild;
   const range=document.createRange();range.setStart(text,0);range.setEnd(text,9);
   const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);
  });
  await page.evaluate(({c1,f1,c2,f2})=>{
   window.interimTest.setMessages([
    {id:'old',role:'assistant',text:'Older history',className:'huge'},
    {id:'u1',role:'user',inputId:'in-1',text:'Prompt 1'},
    {id:'p1',role:'assistant',generationId:'g-1',text:'Inspecting files...',className:'tall',response:c1},
    {id:'f1',role:'assistant',generationId:'g-1',text:'Done 1',className:'huge',response:f1},
    {id:'u2',role:'user',inputId:'in-2',text:'Prompt 2'},
    {id:'p2',role:'assistant',generationId:'g-2',text:'Selecting interim prose',className:'tall',response:c2},
    {id:'f2',role:'assistant',generationId:'g-2',text:'Done 2',className:'huge',response:f2},
   ]);
  },{c1:completed('g-1',['f1'],['in-1']),f1:finalMeta('g-1',['f1'],['in-1']),c2:completed('g-2',['f2'],['in-2']),f2:finalMeta('g-2',['f2'],['in-2'])});
  await frames(page);
  assert.deepEqual(await page.evaluate(()=>window.interimTest.rows()),['old','u1','interim:g-1','f1','u2','p2','f2']);
  await page.evaluate(()=>window.getSelection().removeAllRanges());
  await expect.poll(()=>page.evaluate(()=>window.interimTest.rows())).toEqual(['old','u1','interim:g-1','f1','u2','interim:g-2','f2']);

  // Real manual wheel reading over p3 defers g-3; scrolling past p3 releases g-3.
  await page.evaluate(({c1,f1,c2,f2})=>{
   window.interimTest.scroll.current.submitted('in-3');
   window.interimTest.setMessages([
    {id:'old',role:'assistant',text:'Older history',className:'huge'},
    {id:'u1',role:'user',inputId:'in-1',text:'Prompt 1'},
    {id:'p1',role:'assistant',generationId:'g-1',text:'Inspecting files...',className:'tall',response:c1},
    {id:'f1',role:'assistant',generationId:'g-1',text:'Done 1',className:'huge',response:f1},
    {id:'u2',role:'user',inputId:'in-2',text:'Prompt 2'},
    {id:'p2',role:'assistant',generationId:'g-2',text:'Selecting interim prose',className:'tall',response:c2},
    {id:'f2',role:'assistant',generationId:'g-2',text:'Done 2',className:'huge',response:f2},
    {id:'u3',role:'user',inputId:'in-3',text:'Prompt 3'},
    {id:'p3',role:'assistant',generationId:'g-3',text:'Manually read interim',className:'tall'},
   ]);
  },{c1:completed('g-1',['f1'],['in-1']),f1:finalMeta('g-1',['f1'],['in-1']),c2:completed('g-2',['f2'],['in-2']),f2:finalMeta('g-2',['f2'],['in-2'])});
  await frames(page);
  // Deliberate manual wheel while p3 is visible enters manual-reading.
  await page.evaluate(()=>{
   const pane=window.interimTest.pane;
   pane.dispatchEvent(new WheelEvent('wheel',{deltaY:60}));
   pane.scrollTop+=60;
   pane.dispatchEvent(new Event('scroll'));
  });
  await frames(page);
  assert.equal(await page.evaluate(()=>window.interimTest.scroll.current.getState().kind),'manual-reading');
  await page.evaluate(({c1,f1,c2,f2,c3,f3})=>{
   window.interimTest.setMessages([
    {id:'old',role:'assistant',text:'Older history',className:'huge'},
    {id:'u1',role:'user',inputId:'in-1',text:'Prompt 1'},
    {id:'p1',role:'assistant',generationId:'g-1',text:'Inspecting files...',className:'tall',response:c1},
    {id:'f1',role:'assistant',generationId:'g-1',text:'Done 1',className:'huge',response:f1},
    {id:'u2',role:'user',inputId:'in-2',text:'Prompt 2'},
    {id:'p2',role:'assistant',generationId:'g-2',text:'Selecting interim prose',className:'tall',response:c2},
    {id:'f2',role:'assistant',generationId:'g-2',text:'Done 2',className:'huge',response:f2},
    {id:'u3',role:'user',inputId:'in-3',text:'Prompt 3'},
    {id:'p3',role:'assistant',generationId:'g-3',text:'Manually read interim',className:'tall',response:c3},
    {id:'f3',role:'assistant',generationId:'g-3',text:'Done 3',className:'huge',response:f3},
   ]);
  },{c1:completed('g-1',['f1'],['in-1']),f1:finalMeta('g-1',['f1'],['in-1']),c2:completed('g-2',['f2'],['in-2']),f2:finalMeta('g-2',['f2'],['in-2']),c3:completed('g-3',['f3'],['in-3']),f3:finalMeta('g-3',['f3'],['in-3'])});
  await frames(page);
  assert.deepEqual(await page.evaluate(()=>window.interimTest.rows()),['old','u1','interim:g-1','f1','u2','interim:g-2','f2','u3','p3','f3']);
  // Scroll down past p3 into f3 so p3 leaves the viewport -> g-3 collapses cleanly.
  await page.evaluate(()=>{
   const pane=window.interimTest.pane;
   const f3=document.querySelector('[data-message-id="f3"]');
   pane.scrollTop+=f3.getBoundingClientRect().top-pane.getBoundingClientRect().top+50;
   pane.dispatchEvent(new Event('scroll'));
  });
  await expect.poll(()=>page.evaluate(()=>window.interimTest.rows())).toEqual(['old','u1','interim:g-1','f1','u2','interim:g-2','f2','u3','interim:g-3','f3']);
  await page.close();
 }

 assert.deepEqual(errors,[]);
 console.log('PASS: saved mid-chat restore, earlier history prepend, pinned-anchor tall live turn, and scoped focus/selection/manual-reading deferral.');
}finally{
 await browser?.close();
 await vite?.close();
}
