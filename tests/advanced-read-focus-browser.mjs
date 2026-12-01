// Production ChatPages, native Chromium keyboard input, and synthetic action
// receipts. No backend, provider, or installed app is started or contacted.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build,stop} from 'esbuild';
import {chromium,expect} from '@playwright/test';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/advanced-read-focus';
const draft='  Exact synthetic draft — café\nSecond line.  ';
const specs=[
 {action:'memory.list',entry:'Memory & past work',name:'Inspect saved memory',args:{scope:'available',offset:0},result:{items:[{id:'note',scope:'task',revision:1,text:'Synthetic saved memory',provenance:{origin:'manual'}}],nextOffset:null},ready:'Synthetic saved memory'},
 {action:'task.get',entry:/Work & automation/,name:'Load saved task',args:{},result:{status:'available',task:null},ready:'No saved task is recorded.'},
 {action:'schedule.list',entry:/Work & automation/,name:'Refresh schedules',args:{},result:{items:[]},ready:'No saved schedules in this chat.'},
];
const baseOnly=process.argv.includes('--baseline-only');
const sourceFiles=['src/recall.jsx','src/task-continuity.jsx','src/schedules.jsx','src/chat-pages.jsx','tests/fixtures/advanced-read-focus.jsx','tests/advanced-read-focus-browser.mjs','package-lock.json'];
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const report={head:git('rev-parse','HEAD'),sourceStatus:git('status','--short','--','src'),baselineOnly:baseOnly,
 scope:'Native Chromium; production ChatPages and CSS in a synthetic dialog shell; synthetic receipts only.',
 cases:[],pageErrors:[],unexpectedNetwork:[],unexpectedActions:[],cleanup:{},
 unrun:['Installed, LAN, guest, backend, assistive technology, and physical-device checks','No writes, submissions, runtime starts or other user actions with backend effects',...(baseOnly?['Only initial successful reads reproduced on parent; failure and concurrency cases run on candidate']:[])]};
if(baseOnly)assert.equal(report.sourceStatus,'','Baseline requires unmodified production source');
report.sources=Object.fromEntries(await Promise.all(sourceFiles.map(async file=>[file,sha(await readFile(root+file))])));
await mkdir(output,{recursive:true});

let server,browser,page,origin;
const button=name=>page.getByRole('button',{name,exact:typeof name==='string'});
const target=spec=>page.locator(`button[data-action="${spec.action}"]`);
const keyboard=async(locator,key='Enter')=>{await locator.focus();await page.keyboard.press(key)};
const draftField=()=>page.getByRole('textbox',{name:'Unsent chat draft'});
const fixture=()=>page.evaluate(()=>({calls:window.readFixture.calls,held:window.readFixture.held(),settled:window.readFixture.settled}));
const observe=()=>page.evaluate(()=>{
 const node=document.activeElement,rect=node.getBoundingClientRect(),style=getComputedStyle(node);
 const hit=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);
 return {tag:node.tagName,action:node.dataset.action??null,name:node.tagName==='BODY'?'BODY':node.textContent.trim(),focusVisible:node.matches(':focus-visible'),
  outline:style.outlineStyle,outlineWidth:style.outlineWidth,hit:node.contains(hit),viewport:[innerWidth,innerHeight],rect:[rect.x,rect.y,rect.width,rect.height]};
});
function assertVisibleTrigger(observation,action){
 assert.equal(observation.action,action,JSON.stringify(observation));
 assert.ok(observation.focusVisible&&observation.outline!=='none'&&parseFloat(observation.outlineWidth)>0&&observation.hit,JSON.stringify(observation));
}
async function startRead(spec,key){
 await page.goto(origin);
 await draftField().fill(draft);
 await keyboard(button('Open Advanced'));
 await keyboard(button(spec.entry));
 // memory.status is an existing passive mount read; let it settle before
 // measuring the requested action.
 await expect(target(spec)).toBeEnabled();
 await target(spec).focus();
 const before=await observe();
 assertVisibleTrigger(before,spec.action);
 await page.keyboard.press(key);
 await expect.poll(async()=>(await fixture()).held.length).toBe(1);
 const {calls,held:[id]}=await fixture();
 assert.deepEqual(calls.filter(call=>call.action!=='memory.status'),[{action:spec.action,args:{sessionId:'synthetic-a',...spec.args}}]);
 return {id,before};
}
async function finish(spec,id,failure){
 const result=failure?{accepted:false,error:'Synthetic read refused'}:{accepted:true,result:spec.result};
 await page.evaluate(([id,result])=>window.readFixture.release(id,result),[id,result]);
 await expect.poll(async()=>(await fixture()).settled).toEqual([spec.action]);
}
async function check(id,fn){
 const row={id};report.cases.push(row);
 try{await fn(row);row.pass=true}catch(error){row.pass=false;row.failure=error.message}
 finally{
  report.unexpectedActions.push(...await page.evaluate(()=>window.readFixture?.unexpected||[]));
  console.log(`${row.pass?'PASS':'FAIL'} ${id}${row.failure?' '+row.failure.split('\n')[0]:''}`);
 }
}

try{
 const compiled=await build({absWorkingDir:root,entryPoints:['tests/fixtures/advanced-read-focus.jsx'],bundle:true,write:false,format:'esm',outfile:'fixture.js',
  resolveExtensions:['.mjs','.js','.jsx','.json'],
  loader:{'.woff':'dataurl','.woff2':'dataurl','.ttf':'dataurl','.png':'dataurl','.svg':'dataurl'},
  plugins:[{name:'inert-unused-worker-urls',setup(bundler){
   bundler.onResolve({filter:/\?url$/},args=>({path:args.path,namespace:'inert-worker'}));
   bundler.onLoad({filter:/.*/,namespace:'inert-worker'},()=>({contents:'export default "/unused-worker"'}));
  }}]});
 stop();
 const files=new Map(compiled.outputFiles.map(file=>[file.path.slice(file.path.lastIndexOf('/')),file.contents]));
 report.compiled=Object.fromEntries([...files].map(([file,bytes])=>[file,sha(bytes)]));
 server=createServer((req,res)=>{
  if(req.method==='GET'&&req.url==='/'){
   res.setHeader('Content-Type','text/html');
   return res.end('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Synthetic Advanced reads</title><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script type="module" src="/fixture.js"></script></html>');
  }
  if(req.method==='GET'&&files.has(req.url)){
   res.setHeader('Content-Type',req.url.endsWith('.css')?'text/css':'text/javascript');
   return res.end(files.get(req.url));
  }
  if(req.method==='GET'&&req.url==='/favicon.ico'){res.writeHead(204);return res.end()}
  report.unexpectedNetwork.push(`${req.method} ${req.url}`);
  res.writeHead(403);res.end('Fixture has no backend');
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 origin=`http://127.0.0.1:${server.address().port}`;
 report.origin=origin;
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  args:['--disable-dev-shm-usage']});
 report.browser=browser.version();
 const context=await browser.newContext({colorScheme:'light',reducedMotion:'reduce',serviceWorkers:'block'});
 await context.route('**/*',route=>{
  if(new URL(route.request().url()).origin===origin)return route.continue();
  report.unexpectedNetwork.push('Off-origin request blocked');
  return route.abort();
 });
 page=await context.newPage();
 page.setDefaultTimeout(2500);
 page.on('pageerror',error=>report.pageErrors.push(error.message));
 for(const [width,height] of [[1440,900],[390,844]]){
  await page.setViewportSize({width,height});
  for(const spec of specs){
   for(const failure of baseOnly?[false]:[false,true])await check(`${width}/${spec.action}/${failure?'refused':'success'}`,async row=>{
    const {id,before}=await startRead(spec,failure?'Space':'Enter');
    row.before=before;row.pending=await observe();
    row.pendingDisabled=await target(spec).evaluate(node=>({native:node.disabled,aria:node.getAttribute('aria-disabled')}));
    await page.keyboard.press('Enter');
    await target(spec).evaluate(node=>node.click());
    row.calls=(await fixture()).calls;
    await finish(spec,id,failure);
    await expect(target(spec)).toBeEnabled();
    if(failure)await expect(page.getByRole('alert')).toHaveText(spec.action==='memory.list'?'The request was not accepted.':'Synthetic read refused');
    else await expect(page.getByText(spec.ready,{exact:true})).toBeVisible();
    row.after=await observe();
    await expect(draftField()).toHaveValue(draft);
    assert.equal(row.calls.filter(call=>call.action!=='memory.status').length,1);
    assertVisibleTrigger(row.pending,spec.action);
    assertVisibleTrigger(row.after,spec.action);
    assert.deepEqual(row.pendingDisabled,{native:false,aria:'true'});
   });
   if(baseOnly)continue;
   for(const intent of ['newer-keyboard','newer-pointer','newer-chat','newer-dialog'])await check(`${width}/${spec.action}/${intent}`,async row=>{
    const {id}=await startRead(spec,'Enter');
    let next;
    if(intent==='newer-keyboard'){
     await page.keyboard.press('Tab');
     next=await page.evaluateHandle(()=>document.activeElement);
     assert.notEqual(await next.evaluate(node=>node.dataset.action),spec.action);
     assert.notEqual(await next.evaluate(node=>node.tagName),'BODY');
    }else if(intent==='newer-pointer'){
     // A pointer click on a non-focusable heading must not be followed by
     // delayed restoration, even when focus returns to BODY.
     await page.getByRole('heading',{level:2}).click();
     next=await page.evaluateHandle(()=>document.activeElement);
     assert.notEqual(await next.evaluate(node=>node.dataset.action),spec.action);
    }else if(intent==='newer-chat'){
     await page.evaluate(()=>window.readFixture.switchChat());
     await expect(button('Close panel')).toBeFocused();
     next=await button('Close panel').elementHandle();
    }else{
     await keyboard(button('Close panel'));
     await keyboard(button('Open other dialog'));
     await page.getByRole('textbox',{name:'Other dialog field'}).click();
     next=await page.getByRole('textbox',{name:'Other dialog field'}).elementHandle();
    }
    row.newer=await observe();
    await finish(spec,id,intent==='newer-chat'||intent==='newer-dialog');
    if(intent==='newer-keyboard'||intent==='newer-pointer')await expect(target(spec)).toBeEnabled();
    else await expect(page.getByRole('alert')).toHaveCount(0);
    row.after=await observe();
    assert.ok(await next.evaluate(node=>node===document.activeElement),JSON.stringify(row.after));
    await next.dispose();
    await expect(draftField()).toHaveValue(draft);
   });
  }
 }
}catch(error){
 report.infrastructureFailure=error.stack;
}finally{
 stop();
 if(browser){await browser.close();report.cleanup.browserDisconnected=!browser.isConnected()}
 if(server?.listening)await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
 if(origin){
  try{await fetch(origin,{signal:AbortSignal.timeout(1000)});report.cleanup.listener='still reachable'}
  catch(error){report.cleanup.listener=error.cause?.code||error.name}
 }
 await writeFile(`${output}/result.json`,JSON.stringify(report,null,2)+'\n');
}
const failed=report.cases.filter(row=>!row.pass).length;
console.log(JSON.stringify({passed:report.cases.length-failed,failed,browser:report.browser,cleanup:report.cleanup,infrastructureFailure:report.infrastructureFailure}));
if(report.infrastructureFailure||failed||report.pageErrors.length||report.unexpectedActions.length||report.unexpectedNetwork.length||
 !report.cleanup.browserDisconnected||report.cleanup.listener!=='ECONNREFUSED')process.exitCode=1;