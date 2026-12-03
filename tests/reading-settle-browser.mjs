// A reader's move made just before a work-status commit, in a real browser.
// Real React commit, pane geometry and scroll owner; synthetic rows. Not the
// application shell, a host state stream or an installed client.
import {createServer} from 'vite';
import {chromium} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/reading-settle';
const report={scope:'real React commit, chat-scroll owner and ReadingSettleBoundary; synthetic rows',cases:[],errors:[]};
const html='<!doctype html><html><head><title>Reading settle fixture</title><style>html,body{margin:0}#pane{height:500px;overflow:auto;overflow-anchor:none}#pane>*{margin:0;box-sizing:border-box}#notice{height:40px}#source{height:300px}#old{height:3000px}#request{height:80px}#reply{height:2000px}</style></head><body><div id="root"></div><script type="module" src="/tests/reading-settle-fixture.jsx"></script></body></html>';
const frames=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
const read=page=>page.evaluate(()=>{const {pane,following}=window.readingSettle,box=id=>document.getElementById(id).getBoundingClientRect(),top=pane.getBoundingClientRect().top;
 return {top:pane.scrollTop,limit:pane.scrollHeight-pane.clientHeight,source:box('source').top-top,requestBottom:box('request').bottom-top,following:following.current}});
const states={
 'reply anchor':async page=>{await page.evaluate(()=>window.readingSettle.controller.submitted('input-1'));await frames(page);const now=await read(page);assert.equal(now.requestBottom,16);assert.equal(now.following,true)},
 'end and follow':async page=>{await page.evaluate(()=>window.readingSettle.controller.reveal());await frames(page);const now=await read(page);assert.equal(now.top,now.limit);assert.equal(now.following,true)},
 // A scrollbar move and its native event: deliberate reading.
 'reading':async page=>{await page.evaluate(()=>{window.readingSettle.pane.scrollTop=1500});await frames(page);const now=await read(page);assert.equal(now.top,1500);assert.equal(now.following,false)},
};
let vite,browser;
try{
 await mkdir(output,{recursive:true});
 vite=await createServer({root,configFile:false,appType:'custom',logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false}});
 vite.middlewares.use((request,response,next)=>{if(request.url?.split('?')[0]!=='/reading-settle')return next();response.setHeader('Content-Type','text/html');response.end(html)});
 await vite.listen();
 browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),args:['--disable-dev-shm-usage']});
 const open=async boundary=>{
  const page=await browser.newPage({viewport:{width:900,height:700}});
  page.on('pageerror',error=>report.errors.push(error.message));
  await page.goto(vite.resolvedUrls.local[0]+'reading-settle?boundary='+(boundary?1:0));
  await page.waitForFunction(()=>!!window.readingSettle);await frames(page);
  return page;
 };
 for(const state of Object.keys(states)){
  for(const boundary of [true,false]){
   const page=await open(boundary);await states[state](page);
   const before=await read(page);
   // One task: the reader's move, then the commit that shows the 40px notice.
   // The move's native scroll event cannot arrive before the next frame.
   const forced=await page.evaluate(()=>{
    const {pane,commit}=window.readingSettle,events=[];pane.addEventListener('scroll',()=>events.push(pane.scrollTop),{once:true});
    document.getElementById('source').scrollIntoView({block:'start'});const moved=pane.scrollTop;
    commit('loading');
    return {moved,committed:pane.scrollTop,eventsBeforeCommitEnd:events.length,notice:document.getElementById('notice').getBoundingClientRect().height};
   });
   assert.equal(forced.moved,0,state);assert.equal(forced.notice,40,state);
   assert.equal(forced.eventsBeforeCommitEnd,0,`${state}: the native event is still pending when the commit ends`);
   await frames(page);
   const after=await read(page),row={state,boundary,before:before.top,moved:forced.moved,committed:forced.committed,after:after.top,source:after.source,following:after.following};
   report.cases.push(row);
   if(boundary){
    assert.equal(forced.committed,40,`${state}: the notice is compensated from where the reader went`);
    assert.equal(after.top,40,`${state}: the late native event changes nothing`);
    assert.equal(after.source,0,`${state}: the text the reader chose is where they put it`);
    assert.equal(after.following,false,`${state}: the move ended following`);
   }else{
    // The same order without the boundary: the settle takes the move for layout.
    const anchored=state==='reading'?before.top+40:Math.min(before.top+40,after.limit);
    assert.equal(forced.committed,anchored,`${state}: without the boundary the reader is put back`);
    assert.equal(after.top,anchored,`${state}: and stays there`);
    assert.equal(after.following,before.following,state);
   }
   await page.close();
  }
 }
 // With the boundary and no move, a commit's own clamp is not a reading choice.
 for(const state of ['reply anchor','end and follow']){
  const page=await open(true);await states[state](page);
  await page.evaluate(()=>window.readingSettle.commit('loading'));await frames(page);
  const shown=await read(page);
  await page.evaluate(()=>window.readingSettle.commit('ready'));await frames(page);
  const removed=await read(page);
  report.cases.push({state,boundary:true,noMove:true,shown:shown.top,removed:removed.top,following:removed.following});
  assert.equal(removed.following,true,`${state}: still following after the notice came and went`);
  if(state==='end and follow'){assert.equal(shown.top,shown.limit);assert.equal(removed.top,removed.limit)}
  else{assert.equal(shown.requestBottom,16);assert.equal(removed.requestBottom,16)}
  await page.close();
 }
 assert.deepEqual(report.errors,[]);
 report.status='passed';console.log(JSON.stringify({status:report.status,cases:report.cases}));
}catch(error){report.status='failed';report.failure=error.message;throw error}
finally{
 await writeFile(`${output}/result.json`,JSON.stringify(report,null,2));
 await browser?.close();await vite?.close();
}
