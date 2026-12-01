// Native Chromium keyboard input against production controls and an inert host.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {chromium,expect} from '@playwright/test';
import {build,stop} from 'esbuild';

const root=fileURLToPath(new URL('../',import.meta.url));
const dir=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/output-read-focus';
const baseline=process.argv.includes('--baseline-only');
const sessionId='synthetic-a',draft='  Keep this unrelated draft — café\nLine two.  ';
const items=[1,2].map(version=>({id:`saved-${version}`,title:'Synthetic report',version,kind:'file',linked:true,versionEvidence:'snapshot',origin:{source:'synthetic'},text:`Exact content of version ${version}`}));
const specs=[
 {action:'outputs.list',name:'Inspect outputs',args:{includeUnlinked:false,offset:0},result:{items,nextOffset:null}},
 {action:'outputs.read',name:'Read saved output: Synthetic report, version 2',args:{id:'saved-2'},result:items[1]},
];
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
const report={head:git('rev-parse','HEAD'),sourceStatus:git('status','--short','--','src'),baseline,cases:[],pageErrors:[],unexpectedNetwork:[],cleanup:{}};
if(baseline){
 assert.equal(report.head,'84093c00a06bd853bd677ac9d40b94c24d19f2d6');
 assert.equal(report.sourceStatus,'','Baseline must use unmodified production source');
}
report.sourceHashes=Object.fromEntries(await Promise.all(['src/outputs.jsx','src/review-scope.jsx','src/canvas-overview-state.jsx','tests/fixtures/output-read-focus.jsx','tests/output-read-focus-browser.mjs','package-lock.json'].map(async file=>[file,createHash('sha256').update(await readFile(root+file)).digest('hex')])));
await mkdir(dir,{recursive:true});

let server,browser,page,origin;
const button=name=>page.getByRole('button',{name,exact:true});
const outside=()=>page.getByRole('textbox',{name:'Outside draft',exact:true});
const note=()=>page.getByRole('textbox',{name:'Review note',exact:true});
const detail=()=>page.getByLabel('Saved output detail',{exact:true});
const state=()=>page.evaluate(()=>({calls:window.outputFixture.calls,pending:window.outputFixture.pending(),unexpected:window.outputFixture.unexpected}));
const rendered=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
const focus=()=>page.evaluate(()=>{
 const node=document.activeElement,r=node.getBoundingClientRect(),s=getComputedStyle(node);
 return {tag:node.tagName,name:node.getAttribute('aria-label')||(node.tagName==='BUTTON'?node.textContent:null),visible:node.matches(':focus-visible'),outline:s.outlineStyle,outlineWidth:parseFloat(s.outlineWidth),hit:node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
});
const settle=async(number,result,options={})=>{
 await page.evaluate(({number,result,options})=>window.outputFixture.finish(number,{accepted:!options.refused,result},options.failure),{number,result,options});
 await rendered();
};
async function tabTo(name){
 const target=button(name);
 for(let i=0;i<20;i++){
  await page.keyboard.press('Tab');
  if(await target.evaluate(node=>node===document.activeElement))return;
 }
 assert.fail(`Native Tab did not reach ${name}`);
}
async function activate(name,key='Enter'){
 await tabTo(name);
 await page.keyboard.press(key);
 await expect.poll(async()=>(await state()).pending.length).toBe(1);
 return (await state()).pending[0];
}
function assertVisible(observed,name){
 assert.equal(observed.name,name,JSON.stringify(observed));
 assert.ok(observed.visible&&observed.hit&&observed.outline!=='none'&&observed.outlineWidth>=2,JSON.stringify(observed));
}
async function check(width,spec,scenario){
 const row={width,action:spec.action,scenario};report.cases.push(row);
 try{
  await page.goto(origin);
  await outside().fill(draft);
  const expected=[];
  const list=specs[0];
  const record=(action,args)=>expected.push({action,args:{sessionId,...args}});
  if(spec.action==='outputs.read'){
   await settle(await activate(list.name),list.result);
   record(list.action,list.args);
  }
  if(!baseline){
   // Seed version 1 and its private note. A list must leave them selected;
   // a successful version 2 read must not inherit the version 1 note.
   if(spec.action==='outputs.list'){
    await settle(await activate(list.name),list.result);
    record(list.action,list.args);
   }
   await outside().focus();
   await settle(await activate('Read saved output: Synthetic report, version 1'),items[0]);
   record('outputs.read',{id:'saved-1'});
   await note().fill('Unsaved note on version 1');
  }
  await outside().focus();
  await tabTo(spec.name);
  row.before=await focus();assertVisible(row.before,spec.name);
  const trigger=button(spec.name);
  await page.keyboard.press(scenario==='error'?'Space':'Enter');
  await expect.poll(async()=>(await state()).pending.length).toBe(1);
  await rendered();
  const {pending:[number]}=await state();
  row.pending=await focus();
  row.disabled=await trigger.evaluate(n=>({native:n.disabled,aria:n.getAttribute('aria-disabled')}));
  record(spec.action,spec.args);
  if(!baseline){
   await page.keyboard.press('Enter');
   // Dispatch a second click even though Playwright respects aria-disabled.
   await trigger.evaluate(node=>node.click());
   await button(specs.find(x=>x!==spec).name).evaluate(node=>node.click());
  }
  row.calls=(await state()).calls;
  assert.deepEqual(row.calls,expected);
  let later;
  if(scenario==='keyboard'){
   // The final row has no enabled controls after it in this fixture while
   // busy. Reverse Tab reaches the preceding row without leaving the page.
   const fromList=spec===list;
   await page.keyboard.press(fromList?'Tab':'Shift+Tab');
   await expect(button('Read saved output: Synthetic report, version 1')).toBeFocused();
  }
  if(scenario==='pointer')await outside().click();
  if(scenario==='new-chat')await button('Switch fixture chat').click();
  if(['keyboard','pointer','new-chat'].includes(scenario)){
   later=await page.evaluateHandle(()=>document.activeElement);
   row.later=await focus();assert.notEqual(row.later.tag,'BODY');assert.notEqual(row.later.name,spec.name);
  }
  const refused=scenario==='refused',failure=scenario==='error'?'Synthetic expired output read.':undefined;
  await settle(number,spec.result,{refused,failure});
  row.after=await focus();
  await expect(outside()).toHaveValue(draft);
  if(scenario==='new-chat'){
   await expect(detail()).toHaveCount(0);
   await expect(button(specs[1].name)).toHaveCount(0);
  }else if(refused||failure){
   await expect(page.getByRole('alert')).toHaveText(failure||'The request was not accepted.');
   await expect(detail()).toContainText(items[0].text);
   await expect(note()).toHaveValue('Unsaved note on version 1');
  }else if(spec.action==='outputs.read'){
   await expect(detail()).toContainText(items[1].text);
   await expect(detail()).not.toContainText(items[0].text);
   await expect(note()).toHaveValue('');
  }else{
   await expect(button(specs[1].name)).toBeVisible();
   if(!baseline){await expect(detail()).toContainText(items[0].text);await expect(note()).toHaveValue('Unsaved note on version 1')}
  }
  if(scenario!=='new-chat')await expect(trigger).toBeEnabled();
  assert.deepEqual(await state(),{calls:expected,pending:[],unexpected:[]});
  if(!later)assertVisible(row.after,spec.name);
  assertVisible(row.pending,spec.name);
  assert.deepEqual(row.disabled,{native:false,aria:'true'});
  if(later){assert.ok(await later.evaluate(node=>node===document.activeElement),JSON.stringify(row.after));await later.dispose()}
  row.pass=true;
 }catch(error){row.pass=false;row.failure=error.message}
 console.log(`${row.pass?'PASS':'FAIL'} ${width}/${spec.action}/${scenario}${row.failure?' '+row.failure.split('\n')[0]:''}`);
}

try{
 const compiled=await build({absWorkingDir:root,entryPoints:['tests/fixtures/output-read-focus.jsx'],bundle:true,write:false,format:'esm',outfile:'fixture.js'});
 stop();
 const files=new Map(compiled.outputFiles.map(file=>['/'+file.path.split('/').at(-1),file.contents]));
 report.compiledHashes=Object.fromEntries([...files].map(([file,content])=>[file,createHash('sha256').update(content).digest('hex')]));
 server=createServer((req,res)=>{
  if(req.method==='GET'&&req.url==='/'){
   res.setHeader('Content-Type','text/html');
   return res.end('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Synthetic Canvas output reads</title><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script type="module" src="/fixture.js"></script></html>');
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
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,args:['--disable-dev-shm-usage']});
 report.browser=browser.version();
 const context=await browser.newContext({colorScheme:'light',reducedMotion:'reduce',serviceWorkers:'block'});
 await context.route('**/*',route=>{
  if(new URL(route.request().url()).origin===origin)return route.continue();
  report.unexpectedNetwork.push('Off-origin request blocked');return route.abort();
 });
 page=await context.newPage();
 page.setDefaultTimeout(3000);
 page.on('pageerror',error=>report.pageErrors.push(error.message));
 for(const [width,height] of [[1440,900],[390,844]]){
  await page.setViewportSize({width,height});
  for(const spec of specs)for(const scenario of baseline?['success']:['success','refused','error','keyboard','pointer','new-chat'])await check(width,spec,scenario);
 }
}catch(error){report.setupFailure=error.message;console.error(error.message)}
finally{
 stop();
 if(browser){await browser.close();report.cleanup.browserClosed=!browser.isConnected()}
 if(server){await new Promise(resolve=>server.close(resolve));report.cleanup.serverClosed=!server.listening}
 await writeFile(`${dir}/report.json`,JSON.stringify(report,null,2)+'\n');
}
if(report.setupFailure||report.cases.some(row=>!row.pass)||report.pageErrors.length||report.unexpectedNetwork.length)process.exitCode=1;
