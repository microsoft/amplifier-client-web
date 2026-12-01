// Four discriminating I06 journeys at two widths; no broader campaign rerun.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
const out=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/i06-coordination';
await mkdir(out,{recursive:true});
const report={schemaVersion:1,packet:'I06-U12-evidence-strength',tier:'REAL COMPONENT / INERT READ EMISSIONS',
 source:process.env.AMPLIFIER_TEST_SOURCE||null,cases:[],pageErrors:[],externalOrApi:[],inputHashes:{},
 limits:['No host/worker/Stop/cancel/schedule/assignment/provider/grant effect','No target/history next-page UI invented',
  'Reference/light/reduced-motion DOM/focus assertions; not pixels, AT, human or actual-host acceptance']};
for(const path of ['src/coordination.jsx','tests/i06-coordination-browser.mjs','tests/fixtures/i06-coordination.jsx','tests/fixtures/i06-coordination.html']){
 report.inputHashes[path]=createHash('sha256').update(await readFile(path)).digest('hex');
}
let browser,vite,page;
try{
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),resolve:{preserveSymlinks:true},
  cacheDir:'node_modules/.vite-i06-browser',server:{host:'127.0.0.1',port:0,hmr:false},
  optimizeDeps:{entries:['tests/fixtures/i06-coordination.html'],include:['react','react-dom','react-dom/client']}});
 await vite.listen();const origin=vite.resolvedUrls.local[0];
 browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--single-process','--no-zygote','--no-sandbox','--disable-dev-shm-usage']});
 page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce',colorScheme:'light'});page.setDefaultTimeout(7000);
 page.on('pageerror',e=>report.pageErrors.push(e.message));
 await page.route('**/*',route=>{const url=new URL(route.request().url());
  if(url.origin!==new URL(origin).origin||url.pathname.startsWith('/api/')){report.externalOrApi.push(url.origin+url.pathname);return route.abort()}
  return route.continue();
 });
 const main=()=>page.getByRole('main',{name:'I06 coordination'}),button=name=>main().getByRole('button',{name,exact:true});
 const calls=()=>page.evaluate(()=>window.i06.calls);
 const open=async mode=>{await page.goto(origin+'tests/fixtures/i06-coordination.html?mode='+mode);await expect(main()).toBeVisible({timeout:20000});await expect(button('Refresh workspace work')).toBeEnabled()};
 const expand=async text=>{await main().locator('summary').filter({hasText:new RegExp('^'+text+'$')}).click()};
 async function tabTo(target,trace){
  for(let i=0;i<24;i++){
   await page.keyboard.press('Tab');
   trace.push(await page.evaluate(()=>({tag:document.activeElement.tagName,label:document.activeElement.getAttribute('aria-label')||document.activeElement.textContent?.trim().slice(0,70)})));
   if(await target.evaluate(node=>node===document.activeElement))return;
  }
  throw Error('Named control not reached by actual Tab sequence');
 }
 const specs=[
  ['I06-PAGE-ID','related',async row=>{
   await expand('Workspace chat list');
   await expect(main().locator('[data-workspace-chat-id]')).toHaveCount(2);
   await expect(main().locator('[data-workspace-chat-id="A"]')).toContainText('Same visible title');
   await button('Load more workspace chats').click();
   await expect(main().locator('[data-workspace-chat-id]')).toHaveCount(3);
   await expect(main().locator('[data-workspace-chat-id="A"]')).toHaveCount(1);
   await expect(main().locator('[data-workspace-chat-id="A"]')).toContainText('Updated stable A');
   await expect(main().locator('[data-workspace-chat-id="B"]')).toContainText('Same visible title');
   await expect(main().locator('[data-workspace-chat-id="C"]')).toContainText('Same visible title');
   assert.deepEqual((await calls()).filter(c=>c.action==='coordination.list').map(c=>c.args.offset??0),[0,20]);
   row.discriminator='Overlap A emitted twice gives one updated A; distinct B/C with identical titles both retained';
  }],
  ['I06-REPORT-ID','watch',async row=>{
   await expand('Follow up or watch work');await main().getByRole('checkbox',{name:'Watch A · Conversation',exact:true}).check();
   await page.getByRole('button',{name:'Emit first report read',exact:true}).click();
   await expect(main().locator('[data-report-id]')).toHaveCount(2);
   await expect(main().locator('[data-report-id="R1"]')).toHaveCount(1);
   await expect(main().locator('[data-report-id="R1"]')).toHaveText('Exact first report');
   await expect(main().locator('[data-report-id="R2"]')).toHaveText('Exact first report');
   await page.getByRole('button',{name:'Emit second report read',exact:true}).click();
   await expect(main().locator('[data-report-id]')).toHaveCount(3);
   await expect(main()).not.toContainText('Duplicate later ID');
   await expect(main()).not.toContainText('Duplicate same-emission ID');
   await expect.poll(async()=>(await calls()).filter(c=>c.action==='coordination.wait').length).toBe(3);
   assert.deepEqual((await calls()).filter(c=>c.action==='coordination.wait').map(c=>c.args.targets[0].afterCursor??null),[null,'cursor-1','cursor-2']);
   row.discriminator='Within- and cross-emission repeated IDs collapse; equal text/distinct IDs stay distinct; cursor advances by exact producer value';
  }],
  ['I06-KEYBOARD','related',async row=>{
   row.focusTrace=[];await page.getByRole('button',{name:'Keyboard start',exact:true}).click();
   await page.keyboard.press('Tab');await expect(button('Refresh workspace work')).toBeFocused();
   row.focusTrace.push('Refresh workspace work');
   const initial=(await calls()).filter(c=>c.action==='coordination.context').length;
   await page.keyboard.press('Enter');
   await expect.poll(async()=>(await calls()).filter(c=>c.action==='coordination.context').length).toBe(initial+1);
   await expect(button('Refresh workspace work')).toBeFocused();
   const summary=main().locator('summary').filter({hasText:/^Workspace chat list$/});
   await tabTo(summary,row.focusTrace);await expect(summary).toBeFocused();await page.keyboard.press('Enter');
   await expect(summary.locator('..')).toHaveAttribute('open','');
   const openA=button('Open chat: Same visible title').first();await page.keyboard.press('Tab');await expect(openA).toBeFocused();
   await page.keyboard.press('Enter');await expect(main().getByRole('alert')).toContainText('Inert navigation refused');
   assert.deepEqual(await page.evaluate(()=>window.i06.navigation),['A']);await expect(openA).toBeFocused();
   row.discriminator='Actual Tab sequence, Enter dispatch and retained focus, not a keyboard label or forced handler call';
  }],
  ['I06-RESULT-PRESERVE','results',async row=>{
   await expand('Exact requests, messages and saved results');
   const a=main().locator('[data-request-id="exact-A"]'),b=main().locator('[data-request-id="exact-B"]');
   await a.getByRole('button',{name:'Inspect exact result',exact:true}).click();
   await expect(a).toContainText('Inspected report A/3');await expect(a).not.toContainText('Context-only exact-A');
   await a.getByRole('button',{name:'Open exact terminal message',exact:true}).click();
   const original=main().getByRole('article',{name:'Original message'});await expect(original).toContainText('Original saved body terminal-A-3');
   await a.locator('summary').filter({hasText:/^Request identity$/}).click();
   await expect(a.locator('code')).toContainText('exact-A');
   row.negativeModes=[];
   for(const mode of ['refused','missing','array','empty','foreign']){
    await page.getByRole('combobox',{name:'Next inert exact response'}).selectOption(mode);
    await a.getByRole('button',{name:'Inspect exact result',exact:true}).click();
    await expect(main().getByRole('alert')).toBeVisible();
    await expect(a).toContainText('Inspected report A/3');await expect(a).toContainText('Exact saved request A / revision 3');
    await expect(a.getByRole('button',{name:'Open exact terminal message'})).toHaveAttribute('data-message-id','terminal-A-3');
    await expect(original).toContainText('Original saved body terminal-A-3');
    await expect(b).toContainText('Context-only exact-B');await expect(b).not.toContainText('Inspected report A');
    await expect(a).not.toContainText('FOREIGN report B/9');
    assert.equal((await calls()).filter(c=>c.action==='coordination.read').length,1);
    row.negativeModes.push(mode);
   }
   await page.getByRole('combobox',{name:'Next inert exact response'}).selectOption('newer');
   await a.getByRole('button',{name:'Inspect exact result',exact:true}).click();
   await expect(a).toContainText('Inspected report A/4');
   await expect(a.getByRole('button',{name:'Open exact terminal message'})).toHaveAttribute('data-message-id','terminal-A-4');
   await expect(original).toContainText('Original saved body terminal-A-3');
   await a.getByRole('button',{name:'Open exact terminal message'}).click();await expect(original).toContainText('Original saved body terminal-A-4');
   const readArgs=(await calls()).filter(c=>c.action==='coordination.read').map(c=>c.args);
   assert.deepEqual(readArgs.map(a=>[a.sessionId,a.messageId]),[['peer-A','terminal-A-3'],['peer-A','terminal-A-4']]);
   await page.getByRole('combobox',{name:'Next inert exact response'}).selectOption('unknown');
   await a.getByRole('button',{name:'Inspect exact result'}).click();
   await expect(a).toContainText('Original request admission remains unknown');
   await expect(a.getByRole('button',{name:'Open exact terminal message'})).toHaveCount(0);
   await expect(original).toContainText('Original saved body terminal-A-4');
   assert.equal((await calls()).filter(c=>c.action==='coordination.read').length,2);
   row.discriminator='Prior inspected report, exact terminal identity, opened original and unrelated request survive failed/malformed/foreign results; fresh valid response recovers without silent original rebinding';
  }],
 ];
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:1000});
  for(const [id,mode,run] of specs){
   const row={id:id+'::'+width,caseId:id,width,status:'RUNNING'};report.cases.push(row);
   try{await open(mode);await run(row);row.producer=await page.evaluate(()=>structuredClone(window.i06));
    row.overflow=await main().evaluate(node=>node.scrollWidth>node.clientWidth+1);row.status='PASS';
   }catch(error){row.status='FAIL';row.error=error.message}
   await writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n');
  }
 }
 report.summary={cases:report.cases.length,pass:report.cases.filter(c=>c.status==='PASS').length,
  fail:report.cases.filter(c=>c.status==='FAIL').length,pageErrors:report.pageErrors.length,
  externalOrApi:report.externalOrApi.length};
 console.log(JSON.stringify({...report.summary,failures:report.cases.filter(c=>c.status==='FAIL').map(c=>({id:c.id,error:c.error}))}));
 assert.equal(report.summary.fail,0);assert.equal(report.summary.pageErrors,0);assert.equal(report.summary.externalOrApi,0);
}finally{await browser?.close();await vite?.close();report.finishedAt=new Date().toISOString();await writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n')}