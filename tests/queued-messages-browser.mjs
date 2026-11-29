import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../',import.meta.url)),output=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/queued-messages-browser';
const report={scope:'mounted production queue, Markdown composer, picker and reorder control; synthetic service; no installed-host or provider acceptance',checks:[],errors:[],blockedRequests:[]};
let vite,browser,page;
const snapshot=()=>page.evaluate(()=>window.queueFixture.snapshot());
const queue=()=>page.getByRole('region',{name:'Queued messages'});
try{
 await mkdir(output,{recursive:true});
 vite=await createServer({configFile:false,root,server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime']},plugins:[{name:'queued-messages-mounted',configureServer(server){server.middlewares.use((req,res,next)=>{if(req.url!=='/queued-messages-mounted')return next();res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><main id="amp-one" class="a-chat-shell"><div id="fixture"></div></main><script type="module" src="/tests/fixtures/queued-messages-mounted.jsx"></script>')})}}]});
 await vite.listen();browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})});
 page=await browser.newPage({viewport:{width:900,height:750}});page.on('pageerror',error=>report.errors.push(error.message));
 await page.route('**/api/**',route=>{report.blockedRequests.push(new URL(route.request().url()).pathname);return route.abort('blockedbyclient')});
 await page.goto('http://127.0.0.1:'+vite.httpServer.address().port+'/queued-messages-mounted');
 await expect(queue()).toBeAttached();
 assert.equal(await queue().evaluate(node=>!!node.closest('[data-part="messages"]')),true);
 assert.equal(await queue().evaluate(node=>!!node.closest('[data-part="composer"]')),false);
 const history=page.locator('[data-part="messages"]');await history.evaluate(node=>node.scrollTop=node.scrollHeight);
 await expect(queue().getByRole('button',{name:'Cancel queued message'})).toBeVisible();
 await expect(queue().locator('.a-queued-body')).toHaveCount(0);
 await queue().getByRole('button',{name:'**First** queued message'}).click();await expect(queue().locator('strong')).toHaveText('First');
 await queue().getByRole('button',{name:'**First** queued message'}).click();
 const before=await queue().boundingBox();await history.evaluate(node=>node.scrollTop-=150);const after=await queue().boundingBox();assert.ok(after.y>before.y+100,'Queue scrolls with history, not composer');
 report.checks.push('scrolling collapsed queue with inline actions and rendered expansion');
 const editor=page.getByRole('textbox',{name:'Message Amplifier',exact:true});
 async function writeDraft(text){
  await editor.focus();await editor.press('ControlOrMeta+A');await editor.press('Backspace');
  if(text)await page.keyboard.insertText(text);
  await expect.poll(async()=>(await snapshot()).draft).toBe(text);
 }
 await writeDraft('Keep my current draft');await history.evaluate(node=>node.scrollTop=node.scrollHeight);
 await queue().getByRole('button',{name:'Edit queued message'}).click();await expect(queue()).toContainText('Your current draft is kept');
 assert.equal((await snapshot()).queue.items.length,1);await expect(editor).toHaveText('Keep my current draft');
 await writeDraft('');await queue().getByRole('button',{name:'Edit queued message'}).click();await expect(queue()).toHaveCount(0);await expect(editor).toContainText('First');
 report.checks.push('edit preserves a nonempty draft and transfers only after it is clear');
 await page.getByLabel('Choose when to send').click();await page.getByRole('button',{name:'Send after this turn',exact:true}).click();await expect(queue()).toBeVisible();
 assert.equal((await snapshot()).calls.filter(row=>row.action==='conversation.send').at(-1).args.deliveryMode,'after_turn');await expect(editor).toBeEmpty();
 await writeDraft('Second message');await page.getByLabel('Choose when to send').click();await page.getByRole('button',{name:'Send after this turn',exact:true}).click();
 await queue().getByRole('button',{name:'2 queued messages',exact:true}).click();
 const second=queue().getByRole('button',{name:'Reorder Second message'});await second.focus();await second.press('ArrowUp');
 await expect.poll(async()=>(await snapshot()).queue.items[0].text).toBe('Second message');
 await expect(second).toBeFocused();
 // Exercise the same production pointer controller as keyboard reordering.
 const firstGrip=queue().getByRole('button',{name:'Reorder Second message'}),otherGrip=queue().getByRole('button',{name:'Reorder **First** queued message'});
 // State publication precedes save settlement; measure only an admitted, settled gesture.
 await expect(firstGrip).not.toHaveAttribute('aria-disabled','true');
 await queue().evaluate(async node=>{await Promise.all(node.getAnimations({subtree:true}).filter(animation=>animation.effect?.getComputedTiming().iterations!==Infinity).map(animation=>animation.finished.catch(()=>{})))});
 const a=await firstGrip.boundingBox(),b=await otherGrip.boundingBox();report.pointerStart={a,b,disabled:await firstGrip.getAttribute('aria-disabled')};await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();await page.mouse.move(b.x+b.width/2,b.y+b.height-2,{steps:8});await page.mouse.up();
 await expect.poll(async()=>(await snapshot()).queue.items[1].text).toBe('Second message');
 report.checks.push('explicit after-turn submission, keyboard and drag reorder');
 await page.evaluate(()=>window.queueFixture.hold());await expect(queue()).toContainText('paused');
 await queue().getByRole('button',{name:'Send queued message now'}).first().click();await expect(queue()).toContainText('Paused');assert.equal((await snapshot()).queue.status,'held');
 await queue().getByRole('button',{name:'Resume queued messages'}).click();assert.equal((await snapshot()).queue.status,'ready');
 report.checks.push('sending one held item does not resume the rest');
 await page.getByLabel('Model and reasoning settings').click();
 assert.equal(await page.getByRole('button',{name:'Refresh this connection'}).count(),0);
 await page.evaluate(()=>window.queueFixture.publishCatalog({phase:'ready',refreshing:true,models:['service-published-model']}));
 await expect(page.locator('#chat-model option')).toContainText(['Choose a discovered model','service-published-model']);
 assert.equal((await snapshot()).calls.some(row=>row.action==='providers.models'||row.args?.args?.refresh),false);
 report.checks.push('chat picker observes service publication without a refresh action or probe');
 await page.screenshot({path:output+'/queue.png',fullPage:true});
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.blockedRequests,[]);report.status='PASS';
}catch(error){report.status='FAIL';report.failure=error.stack||String(error);if(page)report.snapshot=await snapshot().catch(()=>null);if(page)await page.screenshot({path:output+'/failure.png',fullPage:true}).catch(()=>{});throw error}
finally{await writeFile(output+'/result.json',JSON.stringify(report,null,2)+'\n');await browser?.close();await vite?.close()}
console.log(JSON.stringify(report));
