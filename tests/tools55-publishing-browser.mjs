// Native keyboard on the production component, with a disk-backed finite local producer.
import assert from 'node:assert/strict';
import {build,stop} from 'esbuild';
import {createServer as createHttpServer} from 'node:http';
import {chromium} from 'playwright';
import {mkdir,writeFile,readFile,appendFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const out=process.env.TOOLS55_OUTPUT;await mkdir(out,{recursive:true});
const statePath=out+'/publishing-producer.json',cases=[],calls=[];
const long='界🧪é'.repeat(150);
const base=()=>({registry:{targets:[{id:'loopback',kind:'loopback',label:'Local synthetic',revision:1},{id:'synthetic-second',kind:'ssh',label:'Second synthetic',revision:1,hostname:'synthetic.invalid',expectedBind:'127.0.0.1',inspection:{revision:1,serviceId:'synthetic-service',capabilities:{accessPolicy:'loopback-only',authentication:'fixture-only',bind:'127.0.0.1'}}}],selectedTargetId:'loopback',selectedTargetRevision:1},data:{sites:[{id:'site-one',revision:2,status:'running',releaseId:'r1',accessPolicy:'loopback-only',url:'https://example.invalid/synthetic'},{id:'site-two',revision:1,status:'stopped',accessPolicy:'loopback-only'}],releases:[{id:'r1',siteId:'site-one',createdAt:'literal-date',manifestDigest:'a'.repeat(64),files:[{path:'index.html',size:8,sha256:'b'.repeat(64)}],totalBytes:8,review:{note:'Earlier synthetic review'}},{id:'r2',siteId:'site-one',createdAt:'literal-date-2',files:[],totalBytes:0}],receipts:[{id:'literal-receipt',requestId:'earlier-literal-request',action:'publishing.review',state:'failed',error:'Synthetic historic refusal',siteId:'site-one',createdAt:'literal-date'}],target:{accessPolicy:'loopback-only'}}});
let mode='normal',held=null,review=null;
async function save(value){await writeFile(statePath,JSON.stringify(value,null,2))}
await save(base());
const bundle=await build({entryPoints:['tests/tools55-publishing-page.jsx'],bundle:true,format:'esm',outdir:out+'/bundle',entryNames:'fixture',metafile:true});
await writeFile(out+'/publishing-build-metafile.json',JSON.stringify(bundle.metafile,null,2));
const httpServer=createHttpServer(async(req,res)=>{
 try{
  if(req.url==='/peer/action'){
   let raw='';for await(const chunk of req)raw+=chunk;const call=JSON.parse(raw);calls.push(call);await appendFile(out+'/publishing-wire.jsonl',JSON.stringify(call)+'\n');
   const state=JSON.parse(await readFile(statePath));
   if(mode==='hold-read'&&call.action==='publishing.target.list')await new Promise(resolve=>held=resolve);
   let response;
   if(mode==='refuse')response={accepted:false,status:403,error:'Synthetic read refused'};
   else if(call.action==='publishing.target.list')response={accepted:true,result:state.registry};
   else if(call.action==='publishing.list')response={accepted:true,result:state.data};
   else if(call.action==='publishing.target.select'){
    state.registry.selectedTargetId=call.args.targetId;state.registry.selectedTargetRevision=call.args.expectedRevision;state.registry.selectedServiceId=call.args.serviceId;await save(state);response={accepted:true,result:state.registry};
   }else if(call.action==='publishing.review'){
    await new Promise(resolve=>review=resolve);
    const receipt={id:'review-literal',requestId:call.args.requestId,siteId:'site-one',releaseId:call.args.releaseId,action:call.action,state:'unknown',createdAt:'literal-date',error:'Synthetic receipt outcome unconfirmed'};
    state.data.receipts.push(receipt);await save(state);response={accepted:true,result:receipt};
   }else response={accepted:false,status:403,error:'Fixture refuses other lifecycle effects'};
   res.setHeader('Content-Type','application/json');res.end(JSON.stringify(response));return;
  }
  if(req.url?.startsWith('/?')||req.url==='/'){
   res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/fixture.css"></head><body><main id="amp-one" class="a-reference" style="margin:8px;min-width:0"></main><script type="module" src="/fixture.js"></script></body></html>');return;
  }
  if(req.url==='/fixture.js'||req.url==='/fixture.css'){res.setHeader('Content-Type',req.url.endsWith('.css')?'text/css':'text/javascript');res.end(await readFile(out+'/bundle'+req.url));return}
  res.statusCode=404;res.end('Fixture route unavailable');
 }catch(error){res.statusCode=500;res.end(JSON.stringify({error:error.message}))}
});
await new Promise(resolve=>httpServer.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+httpServer.address().port;
let browser,context,page;const errors=[];
async function start(name,width=390){
 browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--single-process','--no-sandbox','--no-zygote','--disable-dev-shm-usage','--disable-background-networking','--disable-component-update']});
 context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});page=await context.newPage();page.setDefaultTimeout(8000);
 await page.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+'/?case='+name,{waitUntil:'domcontentloaded',timeout:30000});await page.getByRole('heading',{name:'Publishing',exact:true}).waitFor({timeout:20000});
}
async function end(){await context?.close();await browser?.close();context=null;browser=null}
async function tabTo(selector){
 for(let i=0;i<130;i++){if(await page.locator(selector).evaluateAll(nodes=>nodes.includes(document.activeElement)))return;await page.keyboard.press('Tab')}
 throw Error('Native Tab cannot reach '+selector);
}
async function enter(selector,key='Enter'){await tabTo(selector);await page.keyboard.press(key)}
async function type(selector,value){await tabTo(selector);await page.keyboard.press('ControlOrMeta+A');await page.keyboard.insertText(value)}
async function values(){return page.locator('#amp-one').evaluate(el=>({site:el.querySelector('#publishing-site')?.value,release:el.querySelector('#publishing-release')?.value,note:el.querySelector('#publishing-note')?.value,target:el.querySelector('[aria-label="Publishing target"] code')?.textContent}))}
function pass(id,facts={}){cases.push({id,status:'PASS',...facts})}
async function check(id,fn){try{await fn()}catch(e){cases.push({id,status:'FAIL',error:e.message});console.error(id+': '+e.message)}}
try{
 await check('P12.1-three-native-disclosures',async()=>{
  await start('keyboard');await page.waitForFunction(()=>!document.querySelector('[data-action="publishing.list"]').disabled);
  await enter('[aria-label="Managed publishing"] > details > summary','Space');assert.equal(await page.locator('.a-publishing-targets').getAttribute('open'),'');
  await page.keyboard.press('Enter');assert.equal(await page.locator('.a-publishing-targets').getAttribute('open'),null);
  await enter('.a-publishing-sites button:first-child');
  await tabTo('#publishing-release');await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');await page.locator('#publishing-note').waitFor();
  await type('#publishing-note','Unsubmitted note 界🧪');
  for(const selector of ['[aria-label="Selected release"] details > summary','section.a-publishing > details:last-child > summary']){
   const before=calls.length;await enter(selector,'Space');assert.equal(await page.locator(selector).evaluate(e=>e.parentElement.open),true);await page.keyboard.press('Enter');assert.equal(await page.locator(selector).evaluate(e=>e.parentElement.open),false);assert.equal(await page.locator(selector).evaluate(e=>e===document.activeElement),true);assert.equal(calls.length,before);
  }
  const ax=await page.locator('section').ariaSnapshot();assert.match(ax,/Release to preview/);assert.match(ax,/Review note for this exact release/);await writeFile(out+'/publishing-ax.txt',ax);
  pass('P12.1-three-native-disclosures',{nativeKeys:['Tab','Space','Enter'],writes:0});
 });
 await check('P12.2-pending-refusal-escape',async()=>{
  const before=await values(),count=calls.length;mode='hold-read';await enter('[data-action="publishing.list"]');await page.waitForFunction(()=>document.querySelector('[data-action="publishing.list"]').disabled);await page.keyboard.press('Escape');assert.deepEqual(await values(),before);assert.equal(calls.length,count+1);assert.equal(await page.locator('#publishing-release').isDisabled(),true);
  mode='refuse';held();held=null;await page.getByRole('alert').waitFor();mode='normal';assert.deepEqual(await values(),before);assert.match(await page.getByRole('alert').innerText(),/Synthetic read refused/);assert.equal(calls.length,count+1);assert.equal(await page.locator('[data-action="publishing.list"]').evaluate(e=>e===document.activeElement),true);
  await page.keyboard.press('Escape');assert.equal(calls.length,count+1);pass('P12.2-pending-refusal-escape',{preserved:before,implicitRetry:0,escapeCancel:false});mode='normal';
 });
 await check('P12.3-pending-unknown',async()=>{
  const before=await values();await enter('[data-action="publishing.review"]');await page.getByText('Request in progress',{exact:true}).waitFor();await page.keyboard.press('Escape');assert.deepEqual(await values(),before);assert.equal(calls.filter(c=>c.action==='publishing.review').length,1);
  for(let i=0;i<100&&!review;i++)await new Promise(resolve=>setTimeout(resolve,5));assert.ok(review,'review request reached the stored producer');
  review();review=null;await page.getByText('Recorded unknown outcome',{exact:true}).waitFor();assert.deepEqual(await values(),before);await page.keyboard.press('Escape');assert.equal(calls.filter(c=>c.action==='publishing.review').length,1);await enter('[data-action="publishing.list"]');await page.waitForFunction(()=>!document.querySelector('[data-action="publishing.list"]').disabled);assert.deepEqual(await values(),before);assert.equal(calls.filter(c=>c.action==='publishing.review').length,1);assert.equal(await page.locator('[data-action="publishing.list"]').evaluate(e=>e===document.activeElement),true);
  pass('P12.3-pending-unknown',{preserved:before,syntheticReviewSubmissions:1,implicitRetry:0,unknownNotResolved:true});
 });
 await check('P12.2-read-does-not-steal-moved-focus',async()=>{
  const before=await values(),count=calls.length;mode='hold-read';await enter('[data-action="publishing.list"]');await page.waitForFunction(()=>document.querySelector('[data-action="publishing.list"]').disabled);
  await tabTo('.a-publishing-targets > summary');for(let i=0;i<100&&!held;i++)await new Promise(resolve=>setTimeout(resolve,5));assert.ok(held);
  mode='normal';held();held=null;await page.waitForFunction(()=>!document.querySelector('[data-action="publishing.list"]').disabled);
  assert.equal(await page.locator('.a-publishing-targets > summary').evaluate(e=>e===document.activeElement),true);assert.deepEqual(await values(),before);assert.equal(calls.length,count+2);pass('P12.2-read-does-not-steal-moved-focus',{readCalls:2,focusDestination:'native target disclosure',reviewReplay:0});
 });
 await end();
 await check('P12.1-fourth-unavailable-disclosure',async()=>{
  const state=base();state.data.availability={available:false,reason:'Synthetic service unavailable'};await save(state);mode='normal';await start('unavailable');await page.getByRole('status').waitFor();const before=calls.length;await enter('details > summary','Space');assert.equal(await page.locator('details').evaluate(e=>e.open),true);await page.keyboard.press('Enter');assert.equal(await page.locator('details').evaluate(e=>e.open),false);assert.equal(calls.length,before);pass('P12.1-fourth-unavailable-disclosure',{implicitRead:0});
 });
 await end();
 await check('P12.2-target-site-release-selectors',async()=>{
  await save(base());await start('selectors');await page.waitForFunction(()=>!document.querySelector('[data-action="publishing.list"]').disabled);
  await enter('.a-publishing-targets > summary','Space');await enter('[aria-label="Target synthetic-second"] [data-action="publishing.target.select"]');await page.waitForFunction(()=>document.querySelector('[aria-label="Publishing target"] code').textContent==='synthetic-second');
  const selected=calls.findLast(c=>c.action==='publishing.target.select');assert.equal(selected.args.targetId,'synthetic-second');assert.equal(selected.args.serviceId,'synthetic-service');assert.equal(selected.args.expectedRevision,1);
  await enter('.a-publishing-sites button:first-child');await tabTo('#publishing-release');await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');await page.locator('#publishing-note').waitFor();assert.equal((await values()).release,'r1');
  const count=calls.length;await page.keyboard.press('Escape');assert.equal(calls.length,count);pass('P12.2-target-site-release-selectors',{selectedArgs:selected.args,networkTargetConnection:false});
 });
 await check('P11.5-native-target-fields',async()=>{
  const ids=['targetId','label','hostname','username','python','socketPath','expectedBind'];const before=calls.length;
  for(const id of ids){const selector='#publishing-target-'+id,value='literal-'+id+' '+long+' <bad>';await type(selector,'');assert.equal(await page.locator(selector).evaluate(e=>e.checkValidity()),id==='username');await type(selector,value);assert.equal(await page.locator(selector).inputValue(),value)}
  assert.equal(calls.length,before);pass('P11.5-native-target-fields',{fields:ids,requiredSix:true,optionalUsername:true,editEffects:0,serverValidation:'not inferred'});
 });
 await end();
 await check('P11.4-long-unicode-layout',async()=>{
  const state=base();state.registry.targets[0].label=long;state.registry.targets[1].label=long;state.registry.targets[1].id=long;state.data.releases[0].createdAt=long;state.data.releases[0].review.note=long;state.data.releases[0].files[0].path=long;state.data.receipts[0].error=long;await save(state);await start('long',320);await page.waitForFunction(()=>!document.querySelector('[data-action="publishing.list"]').disabled);await enter('.a-publishing-targets > summary','Space');
  await enter('.a-publishing-sites button:first-child');await tabTo('#publishing-release');await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');await page.locator('#publishing-note').waitFor();
  await enter('[aria-label="Selected release"] details > summary','Space');await enter('section.a-publishing > details:last-child > summary','Space');
  assert.equal(await page.locator('[aria-label="Selected release"] li strong').innerText(),long);assert.ok((await page.locator('[aria-label="Publishing receipts"]').innerText()).includes(long));
  const dimensions=[];for(const width of [320,390,1440]){await page.setViewportSize({width,height:900});const d=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));dimensions.push(d);assert.ok(d.scroll<=d.width+1,JSON.stringify(d))}
  await page.setViewportSize({width:320,height:900});await page.addStyleTag({content:'#amp-one {font-size:200%}'});const d=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(d.scroll<=d.width+1,JSON.stringify(d));assert.ok((await page.locator('[aria-label="Publishing target"] strong').innerText()).includes(long));pass('P11.4-long-unicode-layout',{dimensions,textScale:2,reducedMotion:true,pixelInspection:false});
 });
 await end();
}finally{
 if(held)held();if(review)review();await end();await new Promise(resolve=>httpServer.close(resolve));stop();
 const sourceHashes={};for(const path of ['src/publishing.jsx','src/publishing.css','src/base.css','src/unified.css','src/reference.css'])sourceHashes[path]=createHash('sha256').update(await readFile(path)).digest('hex');
 await writeFile(out+'/publishing-browser-result.json',JSON.stringify({cases,sourceHashes,pageErrors:errors,closed:true,tier:'PRODUCTION_COMPONENT_NATIVE_CHROMIUM_KEYBOARD_DISK_BACKED_CONTROLLED_PRODUCER',effects:{externalNetwork:0,realPublication:0,realSSH:0,syntheticReviewSubmissions:calls.filter(c=>c.action==='publishing.review').length},scope:'No full App/server/provider/AT/human or appearance acceptance'},null,2));
}
console.log(JSON.stringify({cases:cases.length,failed:cases.filter(c=>c.status==='FAIL').map(c=>c.id),pageErrors:errors}));if(cases.some(c=>c.status==='FAIL')||errors.length)process.exitCode=1;
