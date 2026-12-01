import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),out=process.env.AMPLIFIER_TEST_ARTIFACTS;
if(!out)throw Error('Explicit owned result directory required');
await mkdir(out,{recursive:true});
const report={tier:'Real production components and installed libraries, inert actions/clipboard, controlled loopback HTTP; not actual host/native/AT',cases:[],pageErrors:[],blocked:[],workers:[]};
const selected=process.env.CANVAS39_CASES?.split(',');
const caseIDs=['T01','T02','T03','T04','T05','T06','S01','S02','S03','S04','D01','D02','D03','D04','D05','UX01'];
if(selected)assert.ok(selected.length&&new Set(selected).size===selected.length&&selected.every(id=>caseIDs.includes(id)),'Unknown/empty/duplicate case selection');
report.requestedCases=selected||caseIDs;
let vite,browser,page,origin;
let sourceReply={status:200,text:'{"current":"東京 🙂"}'},heldSource=null,holdSource=false;
const calls=()=>page.evaluate(()=>window.textFixture.calls);
const frames=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
async function show(canvas={},options={}){
 await page.evaluate(({canvas,options})=>window.textFixture.show(canvas,options),{canvas,options});await frames();
}
async function patch(value){await page.evaluate(value=>window.textFixture.patch(value),value);await frames()}
const button=name=>page.getByRole('button',{name,exact:true});
const sourceCopy=()=>page.locator('.a-canvas-preview').getByRole('button',{name:'Copy canvas source',exact:true});
async function key(target,key='Enter'){await expect(target).toBeVisible();await target.focus();await page.keyboard.press(key)}
async function check(id,fn){
 if(selected&&!selected.includes(id))return;
 const row={id};const before=report.pageErrors.length;
 try{row.observed=await fn();row.status='PASS'}catch(error){row.status='FAIL';row.error=error.message}
 row.pageErrors=report.pageErrors.slice(before);row.calls=await calls();report.cases.push(row);
 await writeFile(path.join(out,'result.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({id,status:row.status,error:row.error}));
}
async function ready(){await expect(page.locator('.a-diagram-stage img')).toBeVisible({timeout:30000});await expect.poll(async()=>(await calls()).some(c=>c.name==='canvas.report'&&c.args.status==='ready')).toBe(true)}
async function loadPage(options={}){
 const context=await browser.newContext({viewport:{width:1100,height:1000}});
 const p=await context.newPage();p.setDefaultTimeout(3500);
 p.on('pageerror',e=>report.pageErrors.push(e.message));
 p.on('worker',w=>report.workers.push(w.url().replace(origin,'')));
 await context.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==origin&&!['data:','blob:'].includes(url.protocol)){report.blocked.push(url.origin+url.pathname);return route.abort()}
  if(url.origin===origin&&url.pathname.startsWith('/api/')&&url.pathname!=='/api/canvas/canvas39/source'){report.blocked.push(url.pathname);return route.abort('blockedbyclient')}
  if(options.failLibrary&&/mermaid|graphviz\.worker|viz-js/.test(url.pathname))return route.abort('failed');
  return route.continue();
 });
 await p.goto(origin+'/canvas39-text',{waitUntil:'domcontentloaded',timeout:30000});
 await p.waitForFunction(()=>!!window.textFixture?.show);return{context,page:p};
}
try{
 const packaged=process.env.CANVAS39_PAIRED_CSS?await readFile(process.env.CANVAS39_PAIRED_CSS,'utf8'):null;
 const delta=process.env.CANVAS39_APPEARANCE?await readFile(process.env.CANVAS39_APPEARANCE,'utf8'):'';
 if(delta){report.appearanceSha256=createHash('sha256').update(delta).digest('hex');assert.equal(report.appearanceSha256,'ca9f63e68e01a13dde8688a3dc39007bf6c171f7b7505e5af509325d2204addf')}
 if(packaged){report.pairedCssSha256=createHash('sha256').update(packaged).digest('hex');assert.equal(report.pairedCssSha256,'9d8f34054a30d14a23708841579b69a0c1e5389e94a81270d6015f2740fb4ea7')}
 vite=await createServer({root,configFile:false,cacheDir:process.env.AMPLIFIER_TEST_CACHE||path.join(out,'cache'),
  server:{host:'127.0.0.1',port:0,hmr:false},
  optimizeDeps:{include:['react','react-dom','react-dom/client','lucide-react','dompurify','mermaid','highlight.js','@viz-js/viz']},
  plugins:[{name:'finite-owned-peer',configureServer(server){server.middlewares.use((req,res,next)=>{
   const u=new URL(req.url,'http://127.0.0.1');
   if(u.pathname==='/canvas39-text'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Finite Canvas39 text consumers</title>'+(packaged?'<link rel="stylesheet" href="/paired-source.css">':'')+'</head><body><div id="root"></div><script type="module" src="/tests/canvas39-text-fixture.jsx"></script></body></html>');return}
   if(u.pathname==='/paired-source.css'&&packaged){res.setHeader('Content-Type','text/css');res.end(packaged);return}
   if(u.pathname==='/api/canvas/canvas39/source'){
    const send=()=>{res.writeHead(sourceReply.status,{'Content-Type':'text/plain'});res.end(sourceReply.text)};
    if(holdSource){const reply={...sourceReply};heldSource=()=>{res.writeHead(reply.status,{'Content-Type':'text/plain'});res.end(reply.text)}}else send();return;
   }
   if(u.pathname.startsWith('/api/')){res.writeHead(403);res.end('Effect-refusing fixture');return}
   next();
  })}}]});
 await vite.listen();origin=new URL(vite.resolvedUrls.local[0]).origin;report.origin=origin;
 browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--disable-dev-shm-usage','--disable-gpu','--no-zygote','--renderer-process-limit=2']});
 ({page}=await loadPage());
 await check('T01',async()=>{
  const source='# Picnic\n\nconst picnic = "東京 🙂";';
  await show({content:source});await expect(page.getByRole('heading',{name:'Picnic'})).toBeVisible();
  await key(button('Source'));await expect(page.locator('.a-canvas-code')).toHaveText(source);
  await key(sourceCopy());assert.equal(await page.evaluate(()=>window.textFixture.copies.at(-1)),source);
  await key(button('Preview'),'Space');await expect(page.getByRole('heading',{name:'Picnic'})).toBeVisible();
  await show({kind:'code',content:'function picnic() { return 42; }\n'});await expect(page.locator('.a-canvas-code .hljs-keyword').first()).toBeVisible({timeout:15000});
  assert.equal(await button('Reference in chat').count(),0);
  return{sourceExact:true,realHighlight:true,referenceForCode:'UNSUPPORTED',viewIntents:(await calls()).filter(c=>c.name==='canvas.view')};
 });
 await check('T02',async()=>{
  const phrase='café 東京 🙂',source=`😀 Start\n\n${phrase}\n\n${phrase}\n\n\`\`\`js\nconst n = "🙂";\n\`\`\`\n`;
  await show({content:source});
  await page.locator('.a-markdown p span').filter({hasText:phrase}).nth(1).evaluate(n=>{const r=document.createRange();r.selectNodeContents(n);window.getSelection().removeAllRanges();window.getSelection().addRange(r)});
  await expect(button('Reference in chat')).toBeEnabled();await key(button('Reference in chat'));
  const record=(await calls()).find(c=>c.name==='canvas.reference'),start=[...source.slice(0,source.lastIndexOf(phrase))].length;
  assert.deepEqual(record.args,{id:'canvas39',sessionId:'synthetic39',version:1,excerpt:phrase,spans:[{start,end:start+[...phrase].length}]});
  await expect(page.getByText('Reference added to your draft. Nothing was sent.',{exact:true})).toBeVisible();
  await key(button('Copy code block'));assert.equal(await page.evaluate(()=>window.textFixture.copies.at(-1)),'const n = "🙂";\n');
  return{exactReference:record.args,literalCodeCopy:true};
 });
 await check('T03',async()=>{
  const source='[safe](https://example.invalid/read) [here](#local) [unsafe](javascript:alert)\n\n[missing](docs/missing.md)\n\n![never load](https://example.invalid/image.png)\n\n<script>window.bad = 1</script>';
  await show({content:source});
  const body=page.locator('.a-markdown');assert.equal(await body.locator('script,img,[href^="javascript:"]').count(),0);
  await expect(body.getByRole('link',{name:'safe',exact:true})).toHaveAttribute('rel','noopener noreferrer');
  await expect(body.getByRole('link',{name:'here',exact:true})).toHaveAttribute('href','#local');
  assert.equal(await page.evaluate(()=>window.bad),undefined);
  // Canvas Markdown currently offers ordinary relative links, not a file-read action.
  await expect(body.getByRole('link',{name:'missing',exact:true})).toHaveAttribute('href','docs/missing.md');
  return{noExecutableOrAutomaticRemoteFetch:true,localFileAction:'UNSUPPORTED in this Canvas Markdown wrapper; ordinary relative link retained, not clicked',brokenLinkRecovery:'Controlled source remains readable; no off-origin request authorized'};
 });
 await check('T04',async()=>{
  const original='Before\n\n:::writing{variant="document" id="12345" subject="Picnic note"}\nCafé supplies\n:::\n\nAfter';
  await show({content:original});await key(button('Edit copy'));
  const edit=page.getByRole('textbox',{name:'Edit writing copy'});await edit.fill('Private 東京 🙂 copy');
  await key(button('Preview copy'));await expect(page.getByRole('region',{name:'Reusable writing'})).toContainText('Private 東京 🙂 copy');
  await key(button('Copy writing'));assert.equal(await page.evaluate(()=>window.textFixture.copies.at(-1)),'Private 東京 🙂 copy');
  await key(button('Edit copy'));await expect(edit).toHaveValue('Private 東京 🙂 copy');
  await key(button('Source'));await expect(page.locator('.a-canvas-code')).toHaveText(original);
  assert.equal((await calls()).filter(c=>c.name==='outputs.write').length,0);
  return{privateEditRetainedBeforeSource:true,sourceUnchanged:true,noSave:true,returnAcrossUnmount:'Writing copy is local to writing component; no persistence promised'};
 });
 await check('T05',async()=>{
  sourceReply={status:410,text:'Expired'};await show({contentResource:true,view:{source:true},content:'Truncated retained preview'});
  await expect(page.getByRole('alert')).toHaveText('The saved source could not be loaded.');
  assert.equal(await page.locator('.a-canvas-preview button[aria-label="Copy canvas source"]').count(),0);
  sourceReply={status:200,text:'Old delayed source'};holdSource=true;await patch({selectedVersion:2,resourceRevision:'r2',generation:2});
  await expect(page.getByText('Loading saved source…',{exact:true})).toBeVisible();
  await expect.poll(()=>!!heldSource).toBe(true);const release=heldSource;
  holdSource=false;sourceReply={status:200,text:'Current complete 東京 🙂 source'};await patch({selectedVersion:3,resourceRevision:'r3',generation:3});
  await expect(page.locator('.a-canvas-code')).toHaveText(sourceReply.text);release();await frames();
  await expect(page.locator('.a-canvas-code')).toHaveText(sourceReply.text);
  await key(page.locator('.a-canvas-preview').getByRole('button',{name:'Copy canvas source',exact:true}));
  assert.equal(await page.evaluate(()=>window.textFixture.copies.at(-1)),sourceReply.text);
  return{expiredTruthful:true,currentReadWins:true,exactCurrentCopy:true};
 });
 await check('T06',async()=>{
  const text='🙂東京'.repeat(25000)+'x';await show({kind:'text',content:text});
  assert.equal(await page.locator('.a-canvas-plain').textContent(),text);
  const sizes=[];for(const length of [99999,100000]){const source='a'.repeat(length);await show({kind:'code',content:source});await expect(page.locator('.a-canvas-code')).toHaveText(source);if(length===100000)assert.equal(await page.locator('.a-canvas-code [class^="hljs"]').count(),0);sizes.push(length)}
  return{longUnicodeCodeUnits:text.length,thresholds:sizes,noLoss:true};
 });
 await check('S01',async()=>{
  const observed=[];
  for(const source of ['{"name":"東京 🙂"}','[1,{"x":2}]','[]','null','{"broken":','[{"truncated":true}']){
   await show({kind:'json',content:source});
   let value,error;try{value=JSON.parse(source)}catch{error=true}
   if(error){await expect(page.getByRole('alert')).toBeVisible();assert.equal(await page.locator('.a-canvas-data').count(),0)}
   else{await expect(page.getByRole('searchbox',{name:'Filter data records'})).toBeVisible();await expect(page.locator('.a-canvas-data')).toContainText(`${Array.isArray(value)?value.length:1} of ${Array.isArray(value)?value.length:1} records`)}
   observed.push({source,error:!!error});
  }
  return{observed,treeShowMore:'UNSUPPORTED',reference:'UNSUPPORTED'};
 });
 await check('S02',async()=>{
  await show({kind:'jsonl',content:'\n{"city":"東京"}\n\n{"mood":"🙂"}\n'});
  await expect(page.locator('.a-canvas-data')).toContainText('2 of 2 records');assert.equal(await page.locator('.a-canvas-data pre').count(),2);
  for(const source of ['{"new":1}\nnot json','{"new":1}\n{"partial":']){await patch({content:source,resourceRevision:source,generation:2});await expect(page.getByRole('alert')).toBeVisible();assert.equal(await page.locator('.a-canvas-data pre').count(),0)}
  return{blankLinesIgnored:true,invalidTruncatedAtomic:true};
 });
 await check('S03',async()=>{
  await show({kind:'json',content:'[{"name":"old"},{"name":"東京"}]'}, {copyMode:'held'});
  const filter=page.getByRole('searchbox',{name:'Filter data records'});await filter.fill('東京');
  await expect(page.locator('.a-canvas-data')).toContainText('1 of 2 records');
  await key(button('Copy record 2 as JSON'));await page.waitForFunction(()=>!!window.textFixture.releaseCopy);
  await patch({content:'[{"name":"new 東京"}]',resourceRevision:'r2',generation:2});
  await page.evaluate(()=>{window.textFixture.copyMode='ready';window.textFixture.releaseCopy()});await frames();
  await expect(page.locator('.a-canvas-data')).toContainText('1 of 1 records');assert.equal(await page.getByText('Copied.',{exact:true}).count(),0);
  await key(button('Copy record 1 as JSON'));assert.equal(await page.evaluate(()=>window.textFixture.copies.at(-1)),JSON.stringify({name:'new 東京'},null,2));
  await expect(page.getByText('Copied.',{exact:true})).toBeVisible();
  return{currentFilterRetained:true,staleCopyCompletionSuppressed:true,currentBytes:true};
 });
 await check('S04',async()=>{
  const source='{"a":1}\n{"b":"🙂"}';await show({kind:'jsonl',content:source});
  await key(button('Source'));await expect(page.locator('.a-canvas-code')).toHaveText(source);
  await key(sourceCopy());assert.equal(await page.evaluate(()=>window.textFixture.copies.at(-1)),source);
  sourceReply={status:403,text:'Refused'};await patch({contentResource:true,resourceRevision:'r2',generation:2});
  await expect(page.getByRole('alert')).toHaveText('The saved source could not be loaded.');assert.equal(await page.locator('.a-canvas-code').count(),0);
  return{exactJsonlSourceCopy:true,readRefusalNoStaleSource:true};
 });
 await check('D01',async()=>{
  const source='flowchart LR\n A[Picnic] --> B[東京]';await show({kind:'mermaid',content:source});await ready();
  const svg=await page.locator('.a-diagram-stage img').getAttribute('src');assert.match(decodeURIComponent(svg),/<svg/);
  await key(button('Source'));await expect(page.locator('.a-canvas-code')).toHaveText(source);await key(sourceCopy());assert.equal(await page.evaluate(()=>window.textFixture.copies.at(-1)),source);
  await patch({content:'flowchart LR\nA --> [',view:{source:false},generation:2,resourceRevision:'r2'});
  await expect(page.getByRole('alert')).toContainText('Preview could not be rendered.');
  assert.ok((await calls()).some(c=>c.name==='canvas.report'&&c.args.status==='error'&&/parse|syntax/i.test(c.args.message)));
  await key(button('Source'));await expect(page.locator('.a-canvas-code')).toHaveText('flowchart LR\nA --> [');
  return{actualMermaid:true,invalidReported:true,sourceRecovery:true,reference:'UNSUPPORTED'};
 });
 await check('D02',async()=>{
  const large='flowchart LR\n'+Array.from({length:100},(_,i)=>`n${i}-->n${i+1}`).join('\n');
  await show({kind:'mermaid',content:large});await ready();
  const small='flowchart LR\nA-->B\n',boundary=small+' '.repeat(50000-small.length);
  await patch({content:boundary,generation:2,resourceRevision:'r2'});await ready();
  await patch({content:boundary+' ',generation:3,resourceRevision:'r3'});
  await expect(page.getByRole('alert')).toBeVisible();
  assert.ok((await calls()).some(c=>c.args.message==='Diagrams must be 50,000 characters or smaller.'&&c.binding.generation===3));
  return{representativeEdges:100,boundaries:[50000,50001],actualLibrary:true};
 });
 await check('D03',async()=>{
  await show({kind:'dot',content:'digraph { a[label="Picnic"]; a -> b; }'});await ready();await expect(page.locator('.a-node-inspector')).toContainText('Node details · 2');
  const stage=page.locator('.a-diagram-stage');await stage.focus();await page.keyboard.press('ArrowRight');await page.keyboard.press('+');await frames();
  assert.ok((await calls()).some(c=>c.name==='canvas.view'&&c.args.patch.panX===30));
  await key(button('Fit'),'Space');await expect.poll(()=>page.evaluate(()=>window.textFixture.canvas.view.zoom)).toBe(1);
  assert.deepEqual(await page.evaluate(()=>window.textFixture.canvas.view),{zoom:1,panX:0,panY:0});
  await key(button('Zoom in'));await expect.poll(()=>page.evaluate(()=>window.textFixture.canvas.view.zoom)).toBe(1.2);
  const box=await stage.boundingBox();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width/2+25,box.y+box.height/2+12);await page.mouse.up();
  await expect.poll(()=>page.evaluate(()=>window.textFixture.canvas.view.panX)).not.toBe(0);
  await page.evaluate(()=>window.textFixture.refuseView=true);await key(button('Zoom out'));await expect(page.getByText('Could not save the diagram view. Try the view controls again.',{exact:true})).toBeVisible();
  return{realWorker:true,nativePanZoomFit:true,pointerPan:true,refusedViewTruthful:true};
 });
 await check('D04',async()=>{
  const old=page,negative=await loadPage({failLibrary:true});page=negative.page;
  try{
   await show({kind:'dot',content:'digraph { a -> b }'});await expect(page.getByRole('alert')).toBeVisible({timeout:20000});
   assert.equal((await calls()).filter(c=>c.args?.status==='ready').length,0);
   await key(button('Source'));await expect(page.locator('.a-canvas-code')).toHaveText('digraph { a -> b }');
   await show({kind:'mermaid',content:'flowchart LR\nA-->B'});await expect(page.getByRole('alert')).toBeVisible({timeout:20000});
   await key(button('Source'));await expect(page.locator('.a-canvas-code')).toHaveText('flowchart LR\nA-->B');
   return{actualNetworkLibraryFailure:true,noReady:true,recoverySource:true};
  }finally{await negative.context.close();page=old}
 });
 await check('D05',async()=>{
  let held,first=true;
  const gate=async route=>{if(first){first=false;held=route;return}await route.continue()};
  await page.route('**/src/graphviz.worker.js*',gate);
  try{
   await show({kind:'dot',content:'digraph { OLD -> OTHER }',generation:1});
   await expect.poll(()=>!!held).toBe(true);
   await patch({content:'digraph { CURRENT -> NOW }',resourceRevision:'current-r2',generation:2});await ready();
   const oldRequestRelease=await held.continue().then(()=>'continued',()=>'cancelled when old worker terminated');await frames();
   await key(page.locator('.a-node-inspector summary'));
   await expect(page.getByRole('combobox',{name:'Inspect graph node'})).toContainText('CURRENT');
   assert.equal((await calls()).filter(c=>c.name==='canvas.report'&&c.args.status==='ready'&&c.binding.generation===1).length,0);
   await key(button('Source'));await expect(page.locator('.a-canvas-code')).toHaveText('digraph { CURRENT -> NOW }');
   return{currentGenerationOnly:true,oldActualWorkerInitialLoadHeld:true,oldRequestRelease,lateComputedResult:'NOT_TESTED; old worker terminates on generation replacement'};
  }finally{await held?.abort().catch(()=>{});await page.unroute('**/src/graphviz.worker.js*',gate)}
 });
 await check('UX01',async()=>{
  const observations=[];
  const variants=[{appearance:'reference',css:'',scheme:'light',width:320,minimal:false},{appearance:'reference',css:'',scheme:'light',width:320,minimal:true},
   {appearance:'builtin:default',css:delta,scheme:'light',width:320,minimal:false},{appearance:'builtin:default',css:delta,scheme:'light',width:320,minimal:true},
   {appearance:'builtin:default',css:delta,scheme:'dark',width:390,minimal:false},{appearance:'builtin:default',css:delta,scheme:'light',width:1100,minimal:false}];
  assert.ok(packaged&&delta,'UX01 requires exact prior foundation and representative default delta');
  const measure=async()=>page.locator('[aria-label="Finite consumer"]').evaluate(root=>{
   const targets=[...root.querySelectorAll('button,input,summary,.a-markdown p,.a-markdown h1,.a-canvas-data pre,[role="status"]')].filter(n=>n.checkVisibility()&&n.textContent.trim()||n.matches('button,input,summary')&&n.checkVisibility());
   return targets.map((n,i)=>{const parts=[];for(let p=n;p&&p!==root;p=p.parentElement){const siblings=[...p.parentElement.children].filter(s=>s.tagName===p.tagName);parts.unshift(p.tagName.toLowerCase()+':nth-of-type('+(siblings.indexOf(p)+1)+')')}const c=getComputedStyle(n);return{i,selector:'#amp-one [aria-label="Finite consumer"]>'+parts.join('>'),label:n.getAttribute('aria-label')||n.textContent,font:parseFloat(c.fontSize),family:c.fontFamily,lineHeight:c.lineHeight}});
  });
  const bounds=async target=>target.evaluate(n=>{
   n.scrollIntoView({block:'nearest',inline:'nearest'});const b=n.getBoundingClientRect(),style=getComputedStyle(n),fragments=[],clipped=[];
   const walker=document.createTreeWalker(n,NodeFilter.SHOW_TEXT);
   for(let text=walker.nextNode();text;text=walker.nextNode()){
    if(!text.textContent.trim()||text.parentElement.closest('svg'))continue;
    const range=document.createRange();range.selectNodeContents(text);
    for(const r of range.getClientRects()){
     if(!r.width||!r.height)continue;fragments.push({left:r.left,right:r.right,top:r.top,bottom:r.bottom});
     if(r.left<b.left-2||r.right>b.right+2||r.top<b.top-2||r.bottom>b.bottom+2)clipped.push('own-box');
     for(let a=n.parentElement;a;a=a.parentElement){const s=getComputedStyle(a),q=a.getBoundingClientRect();if(['hidden','clip'].includes(s.overflowX)&&(r.left<q.left-2||r.right>q.right+2))clipped.push('ancestor-x:'+a.className);if(['hidden','clip'].includes(s.overflowY)&&(r.top<q.top-2||r.bottom>q.bottom+2))clipped.push('ancestor-y:'+a.className)}
    }
   }
   let owner=n.parentElement;while(owner&&!(owner.scrollHeight>owner.clientHeight&&/auto|scroll/.test(getComputedStyle(owner).overflowY)||owner.scrollWidth>owner.clientWidth&&/auto|scroll/.test(getComputedStyle(owner).overflowX)))owner=owner.parentElement;
   const hit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
   const input=n instanceof HTMLInputElement?{value:n.value,scrollWidth:n.scrollWidth,clientWidth:n.clientWidth}:null;
   return{label:n.getAttribute('aria-label')||n.textContent,box:{x:b.x,y:b.y,width:b.width,height:b.height},font:style.fontSize,fragments,clipped,input,unobscured:hit===n||n.contains(hit),owner:owner?.className||owner?.tagName,inViewport:b.left>=-1&&b.right<=innerWidth+1&&b.top>=-1&&b.bottom<=innerHeight+1};
  });
  for(const [kind,content]of [['markdown','# Picnic\n\nReadable café 東京 🙂'],['json','[{"name":"Picnic 東京 🙂"}]'],['mermaid','flowchart LR\nA-->B']]){
   for(const spec of variants){
    const {width,minimal}=spec;
    await page.setViewportSize({width,height:1000});
    await page.evaluate(spec=>window.textFixture.presentation({css:spec.css,scheme:spec.scheme}),spec);await show({kind,content},{minimal});
    if(kind==='mermaid')await ready();
    if(minimal)await key(button('Details'));
    const baseline=await measure();
    if(minimal)await key(button('Details'));
    for(const enlarged of [false,true]){
     if(enlarged){
      const treatment=baseline.map(t=>`${t.selector}{font-size:${t.font*2}px!important;line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}`).join('\n')+'\n#amp-one .a-markdown p{margin-bottom:2em!important}';
      // Exact structural selectors from the untreated mount exist before the
      // next consumer mounts; treatment needs no post-paint element mutation.
      await page.evaluate(({spec,treatment})=>window.textFixture.presentation({css:spec.css,scheme:spec.scheme,treatment}),{spec,treatment});
      await show({kind,content},{minimal});if(kind==='mermaid')await ready();
      await frames();
     }
    const source=button('Source');await expect(source).toBeVisible();
    await page.getByRole('textbox',{name:'Outside draft'}).focus();await page.keyboard.press('Tab');
    await expect(button('Preview')).toBeFocused();await page.keyboard.press('Tab');await expect(source).toBeFocused();await page.keyboard.press('Space');
    await expect(page.locator('.a-canvas-code')).toHaveText(content);await key(button('Preview'));
    if(kind==='json')await expect(page.getByRole('searchbox',{name:'Filter data records'})).toBeVisible();
    if(kind==='mermaid')await ready();
    if(minimal){await key(button('Details'));await expect(page.locator('#fixture-details')).toBeVisible()}
    const targets=[source,button('Preview'),button('Details')];
    if(kind==='json')targets.push(page.getByRole('searchbox',{name:'Filter data records'}));
    if(kind==='mermaid')targets.push(button('Zoom in'),button('Zoom out'),button('Fit'));
    if(kind==='markdown')targets.push(page.locator('.a-markdown p'),page.locator('.a-markdown h1'));
    if(kind==='json')targets.push(page.locator('.a-canvas-data pre'));
    const geometry=[];for(const target of targets){const fact=await bounds(target);geometry.push(fact);assert.ok(fact.box.width>0&&fact.box.height>0&&fact.unobscured&&fact.inViewport&&!fact.clipped.length,JSON.stringify(fact))}
    const metrics=await measure();
    if(enlarged)for(const target of metrics){const original=baseline.find(t=>t.selector===target.selector&&t.label===target.label);assert.ok(original,'Missing untreated baseline for '+target.label);assert.ok(target.font>=original.font*1.99,JSON.stringify({original,target}))}
    observations.push({kind,width,minimal,appearance:spec.appearance,scheme:spec.scheme,enlarged,geometry,metrics});
    }
   }
  }
  await page.getByRole('textbox',{name:'Outside draft'}).focus();await expect(page.getByRole('textbox',{name:'Outside draft'})).toHaveValue('Keep my private context');
  return{componentControlsOnly:true,observations,wholeShellEscapeBack:'Separate shell owner; not fabricated by this fixture',AT:'BLOCKED',appearance:'Representative default+Reference, exact runtime seven-overlay order; no packaged parity'};
 });
 report.pass=report.cases.filter(c=>c.status==='PASS').length;report.fail=report.cases.filter(c=>c.status==='FAIL').length;
 assert.deepEqual(report.cases.map(c=>c.id),report.requestedCases,'Executed case IDs must equal the frozen selected set');
 if(report.fail||report.pageErrors.length||report.blocked.length)process.exitCode=1;
}finally{
 await browser?.close();await vite?.close();report.closedNormally=true;
 await writeFile(path.join(out,'result.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({pass:report.pass,fail:report.fail,pageErrors:report.pageErrors,blocked:report.blocked,closedNormally:true}));
}