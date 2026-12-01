// Finite production-consumer check. Run only in the assigned isolated guest.
import {createServer as createHttpServer} from 'node:http';
import {chromium,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {deflateSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {join,dirname,resolve} from 'node:path';
import {animatedGif,validPdf,sha,cases,presentationCases} from './canvas39-media-fixtures.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),out=process.env.MEDIA_OUT;
assert.ok(out,'explicit MEDIA_OUT required');await mkdir(out);
const gif=animatedGif(),ordinary=validPdf(),encrypted=validPdf(2,{encrypted:true}),large=validPdf(120,{padding:800}),huge=validPdf(1,{huge:true});
const gif2=Buffer.from(gif);gif2[13]=32;gif2[14]=240;gif2[15]=48;
const crc=b=>{let c=0xffffffff;for(const v of b){c^=v;for(let k=0;k<8;k++)c=(c>>>1)^(0xedb88320&-(c&1))}return (c^0xffffffff)>>>0};
function png(w,h){const chunk=(t,data)=>{const type=Buffer.from(t),n=Buffer.alloc(4),c=Buffer.alloc(4);n.writeUInt32BE(data.length);c.writeUInt32BE(crc(Buffer.concat([type,data])));return Buffer.concat([n,type,data,c])};const header=Buffer.alloc(13);header.writeUInt32BE(w);header.writeUInt32BE(h,4);header[8]=8;header[9]=2;const line=Buffer.alloc(1+3*w,80);line[0]=0;return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',deflateSync(Buffer.concat(Array.from({length:h},()=>line)))),chunk('IEND',Buffer.alloc(0))])}
const image=png(2400,1800),small=png(30,20),requests=[],blocked=[],errors=[];
const savedText=Buffer.from('Canvas39 immutable saved text Ω\n');
const imageSources={ordinary:'data:image/png;base64,'+image.toString('base64'),small:'data:image/png;base64,'+small.toString('base64'),broken:'data:image/png;base64,'+Buffer.from('\x89PNG\r\n\x1a\nbroken','binary').toString('base64')};
const revisions={};
for(const resource of ['ordinary','replacement','third','gallery-a','gallery-b','broken','missing','invalid','large','huge','held','encrypted','corrupt','refused','range','small'])for(const version of [1,2,3]){
 const kind=['gallery-a','gallery-b','small','broken','replacement','third','ordinary'].includes(resource)?'image':'pdf';
 // Same stable sorted JSON shape as CanvasViews.revision at pinned f5c2290.
 const body={$resource:sha(Buffer.from(kind==='image'?(imageSources[resource]||imageSources.ordinary):resource+':'+version))};
 revisions[resource+':'+version]=sha(Buffer.from(JSON.stringify({body,id:resource,kind,revision:version,selectedVersion:version,url:null})));
}
const result={kind:'CANVAS39_MEDIA_FINITE_COMPONENT_HTTP_NOT_HOST_OR_PIXEL_ACCEPTANCE',source:process.env.MEDIA_SOURCE,fixtureHashes:{gif:sha(gif),ordinary:sha(ordinary),encrypted:sha(encrypted),large:sha(large),huge:sha(huge),image:sha(image)},sizes:{gif:gif.length,ordinary:ordinary.length,encrypted:encrypted.length,large:large.length,huge:huge.length},cases:[],requests,blocked,errors,resources:{guest:'/tmp/ux-canvas39-media-08fe',files:'ACTIVE; 08fe custody; parent cleanup decision',browser:'not_started',server:'not_started'},externalBlockers:['Physical AT/native keyboard/window/IME/touch acceptance BLOCKED: no named authorized target.','Configured remote image provider/input and actual pixel inspection BLOCKED: outside this finite component scope.','OS clipboard/download acceptance BLOCKED: no OS effect authorized.','Selected/released installed host pairing and representative human whole-UX acceptance BLOCKED: manager-owned downstream.']};
// Saved before any browser/module consumer execution. A later run never overwrites an earlier run directory.
await writeFile(join(out,'frozen.json'),JSON.stringify({cases,presentationCases,fixtureHashes:result.fixtureHashes},null,2));
let http,browser,origin;const holds=new Map();
const body=(res,bytes,type='application/pdf',code=200,headers={})=>{if(res.destroyed||res.writableEnded)return;res.statusCode=code;res.setHeader('Content-Type',type);for(const [k,v] of Object.entries(headers))res.setHeader(k,v);res.end(bytes)};
const selectedPrefixes=(process.env.MEDIA_CASE_PREFIXES||'').split(',').filter(Boolean);
const addressableIds=[...cases.filter(row=>row.id!=='UX01').map(row=>row.id),...presentationCases.map(row=>row.id)];
for(const prefix of selectedPrefixes)assert.ok(addressableIds.some(id=>id.startsWith(prefix)),`Unknown selected case prefix: ${prefix}`);
result.selectedPrefixes=selectedPrefixes;result.unselected=[];
async function check(id,fn){if(selectedPrefixes.length&&!selectedPrefixes.some(prefix=>id.startsWith(prefix))){result.unselected.push(id);return}const row={id,status:'RUNNING'};result.cases.push(row);try{row.evidence=await fn();row.status='PASS'}catch(error){row.status='FAIL';row.failure=error.stack;console.error(id,error.message);if(errors.length)throw error}finally{await writeFile(join(out,'result.json'),JSON.stringify(result,null,2))}}
let current;
async function pageFor(kind,{width=1000,motion='no-preference',detail='standard',density='comfortable',css=''}={}){
 if(current)await current.close();
 const context=await browser.newContext({viewport:{width,height:900},reducedMotion:motion,acceptDownloads:false});current=context;
 await context.route('**/*',async route=>{const url=new URL(route.request().url());if(url.origin!==origin){blocked.push(url.href);return route.abort('blockedbyclient')}if(url.pathname.startsWith('/api/')&&!/^\/api\/(actions|canvas\/[^/]+\/download|attachments\/[a-f0-9]{32}|outputs\/[^/]+\/media|canvas\/views\/[^/]+\/resource)$/.test(url.pathname)){blocked.push(url.href);return route.abort('blockedbyclient')}return route.continue()});
 await context.addInitScript(({kind,gifShas,detail,density,css,revisions,imageSources})=>{
  window.mediaOptions={kind,gifShas,revisions,imageSources};window.draws=[];window.downloads=[];window.savedBlobs=[];
  const objectUrl=URL.createObjectURL;URL.createObjectURL=function(blob){window.savedBlobs.push(blob);return objectUrl.call(this,blob)};
  const original=CanvasRenderingContext2D.prototype.drawImage;CanvasRenderingContext2D.prototype.drawImage=function(frame,...args){if(frame instanceof VideoFrame)window.draws.push({at:performance.now(),timestamp:frame.timestamp,duration:frame.duration,width:frame.displayWidth,height:frame.displayHeight});return original.call(this,frame,...args)};
  const click=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(this.download||this.href.startsWith('blob:')){window.downloads.push({href:this.href,name:this.download});return}return click.call(this)};
  // Parser-inserted style exists before the consumer's first React mount.
  document.addEventListener('DOMContentLoaded',()=>{const root=document.getElementById('amp-one');root.dataset.interfaceDetail=detail;root.dataset.density=density});
  if(css){const observer=new MutationObserver(()=>{if(document.head){const s=document.createElement('style');s.textContent=css;document.head.append(s);observer.disconnect()}});observer.observe(document,{childList:true,subtree:true})}
 },{kind,gifShas:{1:sha(gif),2:sha(gif2)},detail,density,css,revisions,imageSources});
 const page=await context.newPage();page.setDefaultTimeout(12000);page.on('pageerror',e=>errors.push({kind,message:e.message}));
 await page.goto(origin+'/media-fixture');await page.waitForFunction(()=>!!window.setMedia);
 return page;
}
const native=async(locator,key='Enter')=>{await locator.focus();await locator.page().keyboard.press(key)};
const pdfReady=async page=>{
 await expect.poll(()=>page.evaluate(()=>{
  const source=document.querySelector('[data-source]')?.dataset.source,last=window.reports.filter(x=>x.resource+':'+x.version===source).at(-1);
  return last?.row[0];
 })).toBe('ready');
 await expect(page.locator('.a-pdf-stage')).toHaveAttribute('aria-busy','false');
};
const freshPdfRender=async(page,change)=>{
 const cursor=await page.evaluate(()=>window.reports.length);
 await change();
 await expect.poll(()=>page.evaluate(cursor=>{
  const source=document.querySelector('[data-source]')?.dataset.source;
  return window.reports.slice(cursor).filter(x=>x.resource+':'+x.version===source).at(-1)?.row[0];
 },cursor)).toBe('ready');
 await expect(page.locator('.a-pdf-stage')).toHaveAttribute('aria-busy','false');
};
try{
 const prepared=process.env.MEDIA_PREPARED_BUNDLE;
 const bundle=prepared?join(prepared,'fixture-bundle'):join(out,'fixture-bundle');let built,outputs;
 const affectedOnly=selectedPrefixes.length>0&&selectedPrefixes.every(prefix=>['IMG06','PDF','UX01-pdf','UX01-attachment','UX02'].includes(prefix));
 result.buildBoundary=affectedOnly?'Actual PDF/AttachmentPreview/ImageActions/ArtifactLinks image branch; unselected CanvasViewer/GIF wrapper and non-image Renderer fail closed. Unchanged GIF UX02 evidence reused from run-r10, not rerun here.':'Full fixture graph';
 if(prepared){
  assert.equal(dirname(resolve(prepared)),'/tmp/ux-canvas39-media-08fe','Prepared input must be this task’s owned directory');
  assert.ok(affectedOnly,'Prepared finite bundle cannot qualify other consumers');
  assert.equal(process.env.MEDIA_COMPILE_ONLY,undefined,'Prepared bundle mode must not claim compilation');
  const manifestBytes=await readFile(join(prepared,'built-manifest.json'));
  assert.match(process.env.MEDIA_PREPARED_MANIFEST_SHA256||'',/^[a-f0-9]{64}$/);
  assert.equal(sha(manifestBytes),process.env.MEDIA_PREPARED_MANIFEST_SHA256);
  const sourceInputs=JSON.parse(await readFile(join(prepared,'source-inputs.json'),'utf8'));
  const original=JSON.parse(await readFile(join(prepared,'result.json'),'utf8'));
  assert.equal(original.compileOnly,true);assert.equal(original.runnerFailure,undefined);
  assert.deepEqual(original.selectedPrefixes,selectedPrefixes);
  assert.deepEqual(sourceInputs.excludedImports.slice().sort(),['../src/canvas-viewer','./canvas-workspace'].sort());
  for(const input of sourceInputs.productionInputs)assert.equal(sha(await readFile(join(root,input.path))),input.sha256,`Prepared production input changed: ${input.path}`);
  assert.match(process.env.MEDIA_PREPARED_FIXTURE_SHA256||'',/^[a-f0-9]{64}$/);
  assert.equal(sha(await readFile(join(root,'tests/canvas39-media-fixture.jsx'))),process.env.MEDIA_PREPARED_FIXTURE_SHA256);
  outputs=JSON.parse(manifestBytes);
  for(const asset of outputs){assert.match(asset.fileName,/^(fixture\.js|assets\/[a-zA-Z0-9._-]+)$/);assert.equal(sha(await readFile(join(bundle,asset.fileName))),asset.sha256)}
  const compiler=JSON.parse(await readFile(join(prepared,'compiler-stopped.json'),'utf8'));assert.deepEqual(compiler.ownedCompilerChildren,[]);
  result.resources.compiler='Earlier compile process terminal; prepared bundle/source hashes verified in fresh driver';
  result.compiledModuleCount=original.compiledModuleCount;
  result.preparedBundle={path:prepared,manifestSha256:sha(manifestBytes),fixtureSha256:process.env.MEDIA_PREPARED_FIXTURE_SHA256,meaning:'Existing build reused only after exact production/fixture/asset joins; fresh raw guard still required'};
  await writeFile(join(out,'prepared-bundle-verified.json'),JSON.stringify({prepared:result.preparedBundle,sourceInputs,assets:outputs},null,2));
 }else{
 const {build}=await import('vite'),{stop:stopCompiler}=await import('esbuild');
 const excludedRenderer='\0canvas39-unselected-renderer';
 const substitutions=new Set();
 const boundary=affectedOnly?[{name:'canvas39-affected-only-fail-closed',enforce:'pre',resolveId(source,importer){
  if(importer?.endsWith('/tests/canvas39-media-fixture.jsx')&&source==='../src/canvas-viewer'||
     importer?.endsWith('/src/inline-artifacts.jsx')&&source==='./canvas-workspace'){substitutions.add(source);return excludedRenderer}
 },load(id){if(id===excludedRenderer)return `const unavailable=()=>{throw Error('Unselected renderer invoked outside this finite affected media check')};export {unavailable as Renderer,unavailable as CanvasViewer,unavailable as GifCanvasViewer};`}}]:[];
 try{
  built=await build({root,configFile:false,publicDir:false,plugins:boundary,cacheDir:join(out,'private-vite-cache'),
   build:{outDir:bundle,emptyOutDir:false,minify:false,reportCompressedSize:false,assetsInlineLimit:0,
    rollupOptions:{input:join(root,'tests/canvas39-media-fixture.jsx'),output:{entryFileNames:'fixture.js'}}}});
 }finally{stopCompiler()}
 if(affectedOnly)assert.deepEqual([...substitutions].sort(),['../src/canvas-viewer','./canvas-workspace'].sort(),'Both excluded renderer boundaries must actually resolve to the fail-closed sentinel');
 await writeFile(join(out,'source-inputs.json'),JSON.stringify({boundary:result.buildBoundary,excludedImports:[...substitutions],productionInputs:await Promise.all(['src/pdf-preview.jsx','src/image-actions.jsx','src/attachment-preview.jsx','src/inline-artifacts.jsx','src/gif-player.js','src/inline-media.jsx','src/canvas-viewer.jsx','src/canvas-workspace.jsx','src/canvas-workspace.css'].map(async path=>({path,sha256:sha(await readFile(join(root,path)))})))},null,2));
 const compilerChildren=async()=>{const found=[];for(const id of await readdir('/proc')){if(!/^\d+$/.test(id))continue;try{const status=await readFile(`/proc/${id}/status`,'utf8'),name=await readFile(`/proc/${id}/comm`,'utf8');if(new RegExp(`^PPid:\\s+${process.pid}$`,'m').test(status)&&name.trim()==='esbuild')found.push(id)}catch{}}return found};
 let remaining=[];for(let n=0;n<20;n++){remaining=await compilerChildren();if(!remaining.length)break;await new Promise(resolve=>setTimeout(resolve,50))}
 assert.deepEqual(remaining,[],'Owned compiler service must exit before browser launch');
 result.resources.compiler='bundle completed; esbuild.stop called before browser';
 await writeFile(join(out,'compiler-stopped.json'),JSON.stringify({status:'bundle finished and esbuild service stopped before browser',ownedCompilerChildren:remaining}));
 outputs=Array.isArray(built)?built.flatMap(row=>row.output):built.output;
 await writeFile(join(out,'built-manifest.json'),JSON.stringify(outputs.map(row=>({fileName:row.fileName,sha256:sha(Buffer.from(row.type==='asset'?row.source:row.code))})),null,2));
 result.compiledModuleCount=new Set(outputs.flatMap(row=>row.type==='chunk'?Object.keys(row.modules):[])).size;
 }
 const css=outputs.filter(row=>row.fileName.endsWith('.css')).map(row=>`<link rel="stylesheet" href="/${row.fileName}">`).join('');
 const html=`<!doctype html><html><head>${css}</head><body><div id="amp-one"></div><script type="module" src="/fixture.js"></script></body></html>`;
 if(process.env.MEDIA_COMPILE_ONLY==='1'){
  result.compileOnly=true;
  result.compileDisposition='COMPILE_ONLY_NO_SERVER_OR_BROWSER_OR_CASES';
 }else{
 http=createHttpServer(async(req,res)=>{
  try{
  const url=new URL(req.url,'http://127.0.0.1');
  if(url.pathname==='/media-fixture')return body(res,html,'text/html');
  if(url.pathname==='/api/actions'){
   let raw='';for await(const part of req)raw+=part;const value=JSON.parse(raw);
   assert.equal(value.action,'canvas.views.imageDraft');assert.equal(typeof value.args.resourceRevision,'string');assert.equal(value.args.resourceRevision.length,64);
   requests.push({path:url.pathname,action:value.action,args:value.args});
   return body(res,JSON.stringify({accepted:false,status:409,error:'Owned fixture rejected'}),'application/json');
  }
  if(url.pathname.startsWith('/api/')||url.pathname.startsWith('/saved/')){
   requests.push({path:url.pathname,query:Object.fromEntries(url.searchParams),range:req.headers.range||null});
   const resource=url.pathname.split('/')[3];
   if(url.pathname.startsWith('/api/canvas/views/')){const id=url.searchParams.get('resourceId');return body(res,JSON.stringify({id,kind:'image',title:id,content:imageSources.ordinary,revision:1,sessionId:'media-session'}),'application/json')}
   if(url.pathname.startsWith('/api/outputs/')){const bytes=url.searchParams.get('version')==='2'?gif2:gif;if(resource!=='broken'&&resource!=='missing')assert.equal(url.searchParams.get('sha256'),sha(bytes));return body(res,resource==='broken'?Buffer.from('bad gif'):bytes,'image/gif',resource==='missing'?404:200)}
   if(url.pathname.startsWith('/api/attachments/')){
    if(resource==='e'.repeat(32)){holds.set('attachment',()=>body(res,image,'image/png'));return}
    return body(res,resource==='b'.repeat(32)?Buffer.from('broken image'):resource==='c'.repeat(32)?small:image,'image/png',resource==='d'.repeat(32)?404:200);
   }
   if(url.pathname.startsWith('/saved/')){const mode=url.pathname.split('/')[2];return body(res,mode==='html'?Buffer.from('<html>not a file</html>'):savedText,mode==='html'?'text/html':'text/plain',mode==='refused'?403:mode==='missing'?404:200,mode==='html'?{}:{'Content-Disposition':'attachment; filename="owned-v1.txt"'})}
   if(url.pathname.includes('/download')){
    const bytes=resource==='encrypted'?encrypted:['large','range-refused'].includes(resource)?large:resource==='huge'?huge:resource==='corrupt'?Buffer.from('%PDF-1.4 broken'):validPdf(3,{label:'Version'+url.searchParams.get('version')});
    const status={missing:404,refused:403,range:416}[resource]||200;
    if(resource==='held'){holds.set(url.searchParams.get('version'),()=>body(res,bytes));return}
    if(['large','range-refused'].includes(resource)){
     const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');
     if(range){const start=Number(range[1]),end=Math.min(bytes.length-1,range[2]?Number(range[2]):bytes.length-1);
      return resource==='range-refused'?body(res,'refused','text/plain',403):body(res,bytes.subarray(start,end+1),'application/pdf',206,{'Accept-Ranges':'bytes','Content-Range':`bytes ${start}-${end}/${bytes.length}`,'Content-Length':end-start+1});
     }
     res.writeHead(200,{'Content-Type':'application/pdf','Accept-Ranges':'bytes','Content-Length':bytes.length});res.write(bytes.subarray(0,65536));
     // Delay only our synthetic response so PDF.js must read the xref via Range.
     const timer=setTimeout(()=>resource==='range-refused'?res.destroy():res.end(bytes.subarray(65536)),750);res.on('close',()=>clearTimeout(timer));return;
    }
    return body(res,bytes,'application/pdf',status,{'Accept-Ranges':'bytes','Content-Length':bytes.length});
   }
   return body(res,'not permitted','text/plain',403);
  }
  if(url.pathname==='/fixture.js'||/^\/assets\/[a-zA-Z0-9._-]+$/.test(url.pathname)){
   const type=url.pathname.endsWith('.css')?'text/css':url.pathname.endsWith('.js')||url.pathname.endsWith('.mjs')?'text/javascript':'application/octet-stream';
   return body(res,await readFile(join(bundle,url.pathname.slice(1))),type);
  }
  if(/^\/vendor\/pdfjs\/(standard_fonts|cmaps|wasm)\/[a-zA-Z0-9._-]+$/.test(url.pathname))return body(res,await readFile(join(root,'node_modules/pdfjs-dist',url.pathname.slice('/vendor/pdfjs/'.length))),'application/octet-stream');
  body(res,'not permitted','text/plain',404);
  }catch(error){errors.push({stage:'owned-http',message:error.message});body(res,'owned fixture error','text/plain',500)}
 });
 await new Promise(resolve=>http.listen(0,'127.0.0.1',resolve));origin=`http://127.0.0.1:${http.address().port}`;result.resources.server='active controlled static loopback '+origin;
 // Parent v53: use raw headroom, not cache/slab reclaim estimates, at browser start too.
 const cgroup='/sys/fs/cgroup/',memory=Number(await readFile(cgroup+'memory.current','utf8')),limit=(await readFile(cgroup+'memory.max','utf8')).trim(),pids=Number(await readFile(cgroup+'pids.current','utf8'));
 const capacity={memoryCurrent:memory,memoryMax:limit,rawHeadroomBytes:limit==='max'?null:Number(limit)-memory,pidsCurrent:pids,minimumRawHeadroomBytes:768*1024*1024,maximumPids:350};
 await writeFile(join(out,'browser-capacity.json'),JSON.stringify(capacity,null,2));
 assert.ok((capacity.rawHeadroomBytes===null||capacity.rawHeadroomBytes>=capacity.minimumRawHeadroomBytes)&&pids<=350,'Parent v53 raw memory/PID browser guard');
 browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--disable-dev-shm-usage','--renderer-process-limit=2']});result.resources.browser='active one serial browser';
 await writeFile(join(out,'browser-started.json'),JSON.stringify({status:'browser launch resolved',source:process.env.MEDIA_SOURCE}));
 await check('IMG01',async()=>{
  const p=await pageFor('none');await p.getByLabel('Reader',{exact:true}).evaluate(n=>n.scrollTop=90);
  await native(p.getByRole('button',{name:'Preview owned image',exact:true}));await expect(p.locator('.a-image-preview-plane img')).toBeVisible();
  const stage=p.getByLabel('Image viewport',{exact:true});const fit=await stage.evaluate(n=>({client:[n.clientWidth,n.clientHeight],scroll:[n.scrollWidth,n.scrollHeight],width:n.querySelector('img').width,natural:n.querySelector('img').naturalWidth}));assert.deepEqual(fit.client,fit.scroll);assert.equal(fit.natural,2400);
  await stage.focus();await p.keyboard.press('1');await expect(p.getByLabel('Image scale',{exact:true})).toHaveText('100%');
  const panBefore=await stage.evaluate(n=>[n.scrollLeft,n.scrollTop]);await p.keyboard.press('ArrowRight');await p.keyboard.press('ArrowDown');await p.waitForTimeout(200);const panAfter=await stage.evaluate(n=>[n.scrollLeft,n.scrollTop]);assert.ok(panAfter[0]>panBefore[0]&&panAfter[1]>panBefore[1],'Native stage keys pan both axes');
  for(let i=0;i<15;i++)await p.keyboard.press('+');await expect(p.getByRole('button',{name:'Zoom in',exact:true})).toBeDisabled();await expect(p.getByLabel('Image scale',{exact:true})).toHaveText('800%');
  await p.keyboard.press('0');await expect(p.getByRole('button',{name:'Zoom out',exact:true})).toBeDisabled();
  const link=await p.getByRole('link',{name:'Download original',exact:true}).getAttribute('href');assert.equal(link,'/api/attachments/'+'a'.repeat(32));
  await p.keyboard.press('Escape');await expect(p.getByRole('button',{name:'Preview owned image',exact:true})).toBeFocused();await expect(p.getByLabel('Private draft',{exact:true})).toHaveValue('private Ω draft');assert.equal(await p.getByLabel('Reader',{exact:true}).evaluate(n=>n.scrollTop),90);return {fit,download:link};
 });
 await check('IMG02',async()=>{
  const p=await pageFor('none');await p.evaluate(()=>window.showAttachment('b'));await expect(p.getByRole('alert')).toContainText('could not be decoded');await native(p.getByRole('button',{name:'Retry preview',exact:true}));await expect(p.getByRole('alert')).toContainText('could not be decoded');
  await p.evaluate(()=>window.showAttachment('d'));await expect(p.getByRole('alert')).toContainText('unavailable');
  await p.evaluate(()=>window.showAttachment('e'));await expect.poll(()=>holds.has('attachment')).toBe(true);
  await p.evaluate(()=>window.showAttachment('c'));await expect(p.locator('.a-image-preview-plane img')).toHaveAttribute('src','/api/attachments/'+'c'.repeat(32));
  holds.get('attachment')();await p.waitForTimeout(150);await expect(p.locator('.a-image-preview-plane img')).toHaveAttribute('src','/api/attachments/'+'c'.repeat(32));assert.equal(await p.locator('.a-image-preview-plane img').evaluate(n=>n.naturalWidth),30);
  const noUpscale=await p.locator('.a-image-preview-plane img').evaluate(n=>({width:n.width,height:n.height,natural:[n.naturalWidth,n.naturalHeight]}));assert.deepEqual([noUpscale.width,noUpscale.height],noUpscale.natural);
  await p.keyboard.press('Escape');return {brokenRetry:true,missing:true,heldStale:true,replacement:'c',noUpscale};
 });
 await check('IMG03',async()=>{
  const p=await pageFor('gif');await expect(p.getByRole('button',{name:'Play GIF',exact:true})).toBeVisible();
  const decoded=await p.evaluate(async bytes=>{const d=new ImageDecoder({data:new Uint8Array(bytes),type:'image/gif',preferAnimation:true});await d.tracks.ready;const frames=[];for(let i=0;i<d.tracks.selectedTrack.frameCount;i++){const {image}=await d.decode({frameIndex:i});frames.push({timestamp:image.timestamp,duration:image.duration,width:image.displayWidth,height:image.displayHeight});image.close()}d.close();return frames},[...gif]);
  assert.equal(decoded.length,2);assert.notEqual(decoded[0].timestamp,decoded[1].timestamp);assert.notEqual(decoded[0].duration,decoded[1].duration);
  assert.equal(await p.evaluate(()=>window.draws.length),1);await native(p.getByRole('button',{name:'Play GIF',exact:true}),'Space');await p.waitForFunction(()=>window.draws.length>=5);
  const moving=await p.evaluate(()=>window.draws);assert.deepEqual(moving.slice(0,5).map(x=>x.timestamp),[0,200000,0,200000,0]);
  for(let i=2;i<5;i++){const elapsed=moving[i].at-moving[i-1].at,expected=moving[i-1].duration/1000;assert.ok(elapsed>=expected-25&&elapsed<=expected+125,'Production timer preserves nonuniform frame delay, not fixed350ms redraw')}
  await native(p.getByRole('button',{name:'Pause GIF',exact:true}));const paused=await p.evaluate(()=>window.draws.length);await p.waitForTimeout(650);assert.equal(await p.evaluate(()=>window.draws.length),paused);
  return {decoded,draws:await p.evaluate(()=>window.draws)};
 });
 await check('IMG04',async()=>{
  const p=await pageFor('gif');await native(p.getByRole('button',{name:'Play GIF',exact:true}));await p.waitForFunction(()=>window.draws.length>=3);
  await p.emulateMedia({reducedMotion:'reduce'});await expect(p.getByRole('button',{name:'Play GIF',exact:true})).toBeVisible();const paused=await p.evaluate(()=>window.draws.length);await p.waitForTimeout(650);assert.equal(await p.evaluate(()=>window.draws.length),paused);
  const q=await pageFor('gif',{motion:'reduce'});await expect(q.getByRole('button',{name:'Play GIF',exact:true})).toBeVisible();await q.waitForTimeout(650);assert.equal(await q.evaluate(()=>window.draws.length),1);await native(q.getByRole('button',{name:'Play GIF',exact:true}));await q.waitForFunction(()=>window.draws.length>=3);return {automaticPauseAfterMoving:paused,freshReducedPaused:true,explicitPlay:true};
 });
 await check('IMG05',async()=>{
  const p=await pageFor('gif');await native(p.getByRole('button',{name:'Play GIF',exact:true}));await p.waitForFunction(()=>window.draws.length>=3);await p.evaluate(()=>window.setMedia({version:2}));await expect(p.getByRole('button',{name:'Play GIF',exact:true})).toBeVisible();
  const count=await p.evaluate(()=>window.draws.length);await p.waitForTimeout(650);assert.equal(await p.evaluate(()=>window.draws.length),count,'Disposed old player cannot keep drawing into replacement');assert.ok(requests.some(x=>x.path==='/api/outputs/ordinary/media'&&x.query.version==='2'&&x.query.sha256===sha(gif2)));
  for(const resource of ['broken','missing','invalid']){await p.evaluate(resource=>window.setMedia({resource}),resource);await expect(p.locator('[role="alert"], .media-controls [role="status"]')).toContainText(/unavailable|Invalid|decode|reference|image|Failed/i);await expect(p.getByRole('button',{name:'Play GIF',exact:true})).toHaveCount(0)}return {replacementPaused:true,errors:['broken','missing','invalid']};
 });
 await check('IMG06',async()=>{
  const p=await pageFor('actions');await native(p.getByRole('button',{name:'Download image',exact:true}));await native(p.getByRole('button',{name:'Use in a follow-up',exact:true}));await expect(p.getByRole('status')).toContainText('Image added');
  const intents=await p.evaluate(()=>window.intents);assert.deepEqual(intents.map(x=>x.action),['canvas.views.command','canvas.views.imageDraft']);assert.deepEqual(intents[1].args,{viewId:'primary',resourceId:'ordinary',resourceRevision:revisions['ordinary:1'],generation:1});assert.deepEqual(intents[0].args,{...intents[1].args,action:'canvas.download',args:{}});return {intents,noSend:true};
 });
 await check('IMG06-refused',async()=>{
  const p=await pageFor('actions');for(const mode of ['rejectAction','refuseAction']){await p.evaluate(mode=>{window.rejectAction=null;window.refuseAction=null;window[mode]='canvas.views.imageDraft'},mode);await native(p.getByRole('button',{name:'Use in a follow-up',exact:true}));await expect(p.getByRole('status')).toContainText(/rejected|refusal/)}return {noFalseSuccess:true,intents:await p.evaluate(()=>window.intents)};
 });
 await check('IMG06-inline-generation',async()=>{
  const p=await pageFor('gallery');await expect(p.getByRole('button',{name:'Use in a follow-up',exact:true})).toBeVisible();await p.evaluate(()=>{window.originalImage=document.querySelector('.a-inline-image img');window.holdAction='canvas.views.imageDraft'});await p.getByLabel('Reader',{exact:true}).evaluate(n=>n.scrollTop=90);await native(p.getByRole('button',{name:'Use in a follow-up',exact:true}));await p.waitForFunction(()=>window.held.length===1);
  const target=await p.evaluate(()=>window.intents.filter(x=>x.action==='canvas.views.imageDraft').at(-1).args);assert.match(target.viewId,/^inline-/);assert.match(target.resourceRevision,/^[a-f0-9]{64}$/);assert.equal(target.generation,1);
  await p.evaluate(target=>window.setLeaseGeneration(target.viewId,target.generation+1),target);await p.waitForFunction(target=>window.currentLeases.some(x=>x.viewId===target.viewId&&x.generation===target.generation+1),target);
  // Current controls must be usable without waiting for the old request.
  await expect(p.getByRole('button',{name:'Use in a follow-up',exact:true})).toBeEnabled();await p.getByLabel('Private draft',{exact:true}).focus();
  await p.evaluate(()=>{window.holdAction=null;window.held.shift()({accepted:true,result:{status:'attached',attachmentId:'f'.repeat(32),sent:false}})});await expect(p.getByRole('button',{name:'Use in a follow-up',exact:true})).toBeEnabled();await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));await expect(p.getByLabel('Owned consumer',{exact:true})).not.toContainText('Image added');
  await expect(p.getByLabel('Private draft',{exact:true})).toBeFocused();await expect(p.getByLabel('Private draft',{exact:true})).toHaveValue('private Ω draft');assert.equal(await p.getByLabel('Reader',{exact:true}).evaluate(n=>n.scrollTop),90);assert.equal(await p.evaluate(()=>window.originalImage===document.querySelector('.a-inline-image img')),true,'Same saved image DOM retained across lease generation');
  await native(p.getByRole('button',{name:'Use in a follow-up',exact:true}));await expect(p.getByRole('status').filter({hasText:'Image added'})).toBeVisible();await p.evaluate(target=>window.setLeaseGeneration(target.viewId,target.generation+2),target);await p.waitForFunction(target=>window.currentLeases.some(x=>x.viewId===target.viewId&&x.generation===target.generation+2),target);await expect(p.getByLabel('Owned consumer',{exact:true})).not.toContainText('Image added');
  await p.evaluate(()=>{window.held=[];window.heldReject=[];window.holdAction='canvas.views.imageDraft'});await native(p.getByRole('button',{name:'Use in a follow-up',exact:true}));await p.waitForFunction(()=>window.heldReject.length===1);await p.evaluate(target=>window.setLeaseGeneration(target.viewId,target.generation+3),target);await p.waitForFunction(target=>window.currentLeases.some(x=>x.viewId===target.viewId&&x.generation===target.generation+3),target);await p.evaluate(()=>{window.holdAction=null;window.heldReject.shift()(Error('Old generation draft refused'))});await expect(p.getByRole('button',{name:'Use in a follow-up',exact:true})).toBeEnabled();await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));await expect(p.getByLabel('Owned consumer',{exact:true})).not.toContainText('Old generation draft refused');
  await p.evaluate(()=>window.refuseAction='canvas.views.imageDraft');await native(p.getByRole('button',{name:'Use in a follow-up',exact:true}));await expect(p.getByRole('status').filter({hasText:'Owned fixture refusal'})).toBeVisible();
  const intents=await p.evaluate(()=>window.intents.filter(x=>x.action==='canvas.views.imageDraft'));assert.deepEqual(intents.map(x=>x.args.generation),[target.generation,target.generation+1,target.generation+2,target.generation+3]);for(const intent of intents){assert.equal(intent.args.viewId,target.viewId);assert.equal(intent.args.resourceId,target.resourceId);assert.equal(intent.args.resourceRevision,target.resourceRevision)}
  return {oldCompletionSuppressed:true,oldNoticeCleared:true,oldErrorSuppressed:true,currentErrorVisible:true,intents};
 });
 await check('IMG07',async()=>{
  const p=await pageFor('gallery');await expect(p.getByRole('group',{name:'Choose an image'})).toBeVisible();await expect(p.locator('.a-inline-image img')).toHaveAttribute('alt','gallery-a');
  await native(p.getByRole('button',{name:'Image 2: gallery-b',exact:true}));await expect(p.locator('.a-inline-image img')).toHaveAttribute('alt','gallery-b');
  await native(p.getByRole('button',{name:'Image 1: gallery-a',exact:true}),'Space');await expect(p.locator('.a-inline-image img')).toHaveAttribute('alt','gallery-a');
  await p.evaluate(()=>window.refuseAction='canvas.select');await native(p.getByRole('button',{name:'Open gallery-a in canvas',exact:true}).first());await expect(p.getByRole('status').filter({hasText:'Owned fixture refusal'})).toBeVisible();await expect(p.locator('.a-inline-image img')).toHaveAttribute('alt','gallery-a');await expect(p.getByLabel('Private draft',{exact:true})).toHaveValue('private Ω draft');
  const intents=await p.evaluate(()=>window.intents);assert.deepEqual(intents.find(x=>x.action==='canvas.select').args,{id:'gallery-a',version:1,messageId:'media-message',sessionId:'media-session',presentation:'canvas'});for(const x of intents.filter(x=>x.action==='canvas.views.inline')){assert.equal(x.args.version,1);assert.equal(x.args.messageId,'media-message');assert.match(x.args.resourceId,/^gallery-[ab]$/);assert.ok(x.args.previewId)}return {intents,returnSource:'gallery-a'};
 });
 await check('IMG08',async()=>{
  const p=await pageFor('image');await expect(p.locator('.a-canvas-image')).toHaveJSProperty('naturalWidth',2400);
  await expect.poll(()=>p.evaluate(()=>window.intents.filter(x=>x.action==='canvas.report').at(-1)?.args)).toMatchObject({id:'ordinary',status:'ready',message:'Image loaded'});
  await p.evaluate(()=>window.setMedia({resource:'broken',version:2}));await expect.poll(()=>p.evaluate(()=>window.intents.filter(x=>x.action==='canvas.report').at(-1)?.args)).toMatchObject({id:'broken',status:'error'});
  await p.evaluate(()=>window.setMedia({resource:'small',version:3}));await expect(p.locator('.a-canvas-image')).toHaveJSProperty('naturalWidth',30);await expect(p.getByRole('button',{name:'Reference in chat',exact:true})).toHaveCount(0);return {reports:await p.evaluate(()=>window.intents.filter(x=>x.action==='canvas.report')),contract:'image uses follow-up, not text-span reference'};
 });
 await check('PDF01',async()=>{
  const p=await pageFor('pdf');await pdfReady(p);await expect(p.locator('.a-pdf-text')).toContainText('Version1 page 1 of 3');await expect(p.getByRole('button',{name:'Previous PDF page',exact:true})).toBeDisabled();
  const input=p.getByRole('spinbutton',{name:'PDF page',exact:true});await freshPdfRender(p,()=>input.fill('99'));await expect(input).toHaveValue('3');await expect(p.getByRole('button',{name:'Next PDF page',exact:true})).toBeDisabled();
  await input.fill('0');await expect(input).toHaveValue('3');await input.fill('-2');await expect(input).toHaveValue('3');await freshPdfRender(p,()=>input.fill('1'));
  for(let i=0;i<8;i++)await native(p.getByRole('button',{name:'Zoom PDF in',exact:true}));await expect(p.getByRole('button',{name:'Zoom PDF in',exact:true})).toBeDisabled();
  for(let i=0;i<11;i++)await native(p.getByRole('button',{name:'Zoom PDF out',exact:true}));await expect(p.getByRole('button',{name:'Zoom PDF out',exact:true})).toBeDisabled();
  await freshPdfRender(p,()=>native(p.getByRole('button',{name:'Fit width',exact:true})));return {text:await p.locator('.a-pdf-text').innerText(),stage:await p.locator('.a-pdf-stage').evaluate(n=>({client:n.clientWidth,scroll:n.scrollWidth}))};
 });
 await check('PDF02',async()=>{
  const p=await pageFor('pdf'),messages=[];await pdfReady(p);const positive=await p.evaluate(bytes=>window.validateEncrypted(bytes),[...encrypted]);assert.equal(positive.pages,2);assert.match(positive.text,/Canvas39 page 1/);
  for(const resource of ['encrypted','corrupt','missing','refused','range']){await p.getByLabel('Private draft',{exact:true}).focus();await p.evaluate(resource=>window.setMedia({resource}),resource);await expect.poll(()=>p.evaluate(resource=>window.reports.filter(x=>x.resource===resource).at(-1)?.row[0],resource)).toBe('error');assert.ok(requests.some(x=>x.path===`/api/canvas/${resource}/download`));await expect(p.getByRole('alert')).toContainText(resource==='encrypted'?'password-protected':'could not be opened');await expect(p.getByLabel('Private draft',{exact:true})).toBeFocused();messages.push({resource,message:await p.getByRole('alert').innerText()});await expect(p.locator('.a-pdf-stage')).toHaveAttribute('aria-busy','false')}return {positive,messages};
 });
 await check('PDF03',async()=>{
  const p=await pageFor('pdf');await p.evaluate(()=>window.setMedia({resource:'large'}));await expect(p.getByRole('spinbutton',{name:'PDF page',exact:true})).toHaveAttribute('max','120');await pdfReady(p);await freshPdfRender(p,()=>p.getByRole('spinbutton',{name:'PDF page',exact:true}).fill('120'));await expect(p.locator('.a-pdf-text')).toContainText('page 120 of 120');const ranges=requests.filter(x=>x.path==='/api/canvas/large/download'&&x.range);assert.ok(ranges.length,'Actual large PDF range request must be witnessed');
  await p.evaluate(()=>window.setMedia({resource:'huge'}));await pdfReady(p);await expect(p.getByRole('spinbutton',{name:'PDF page',exact:true})).toHaveAttribute('max','1');await freshPdfRender(p,()=>native(p.getByRole('button',{name:'Zoom PDF in',exact:true})));await expect(p.locator('.a-pdf-toolbar')).toContainText('125%');await expect.poll(()=>p.locator('.a-pdf-page').evaluate(n=>parseFloat(n.style.width))).toBe(25000);const raster=await p.locator('.a-pdf-page canvas').evaluate(n=>({width:n.width,height:n.height,area:n.width*n.height}));assert.ok(raster.area<=16020000&&raster.area>15900000);
  await p.evaluate(()=>window.setMedia({resource:'held',version:1}));await expect(p.getByRole('status')).toContainText('Loading');await expect.poll(()=>holds.has('1')).toBe(true);await p.getByLabel('Private draft',{exact:true}).focus();await p.evaluate(()=>window.setMedia({resource:'ordinary',version:2}));await pdfReady(p);await expect(p.locator('.a-pdf-text')).toContainText('Version2 page 1');await expect(p.getByLabel('Private draft',{exact:true})).toBeFocused();holds.get('1')();await p.waitForTimeout(250);await expect(p.locator('.a-pdf-text')).toContainText('Version2 page 1');return {largePages:120,largeBytes:large.length,raster,version:2,staleSuppressed:true};
 });
 await check('PDF02-range',async()=>{
  const p=await pageFor('pdf');await pdfReady(p);await p.getByLabel('Private draft',{exact:true}).focus();await p.evaluate(()=>window.setMedia({resource:'range-refused'}));
  await expect(p.getByRole('alert')).toContainText(/could not be opened|could not be rendered/);await expect(p.getByLabel('Private draft',{exact:true})).toBeFocused();
  const ranges=requests.filter(x=>x.path==='/api/canvas/range-refused/download'&&x.range);assert.ok(ranges.length,'Must actually reach the denied Range request, not merely initial HTTP 403');return {ranges,alert:await p.getByRole('alert').innerText()};
 });
 await check('PDF04',async()=>{
  const p=await pageFor('pdf');await pdfReady(p);await native(p.getByRole('button',{name:'Download original PDF',exact:true}));assert.deepEqual(await p.evaluate(()=>window.intents.at(-1)),{action:'canvas.download',args:{id:'ordinary'}});
  await p.evaluate(()=>window.setMedia({kind:'pdf-details'}));await native(p.getByText('File details',{exact:true}));await expect(p.getByText('Download is unavailable from file details for this artifact type. Use its viewer controls.',{exact:true})).toBeVisible();await expect(p.getByRole('button',{name:'Download saved file',exact:true})).toHaveCount(0);
  await p.evaluate(()=>window.setMedia({kind:'saved'}));await native(p.getByRole('button',{name:'Download saved file',exact:true}));await expect(p.getByRole('status')).toContainText('Download started');let downloaded=await p.evaluate(()=>window.downloads);assert.equal(downloaded.length,1);assert.equal(downloaded[0].name,'owned-v1.txt');
  const bytes=await p.evaluate(async()=>[...new Uint8Array(await window.savedBlobs[0].arrayBuffer())]);assert.equal(sha(Buffer.from(bytes)),sha(savedText));
  for(const mode of ['html','refused','missing']){await p.evaluate(mode=>window.savedMode=mode,mode);await native(p.getByRole('button',{name:'Download saved file',exact:true}));await expect(p.getByRole('status')).toContainText(/did not return|could not be downloaded/)}assert.equal((await p.evaluate(()=>window.downloads)).length,1);return {downloaded,intents:await p.evaluate(()=>window.intents),bytesHash:sha(Buffer.from(bytes))};
 });
 const baselines=new Map();
 for(const variant of presentationCases)await check(variant.id,async()=>{
   const {kind,width,enlarged:treatment}=variant,key=kind+width,baseline=baselines.get(key);
   const selector=kind==='pdf'?'.a-pdf-toolbar':kind==='gif'?'.media-controls':kind==='actions'?'.a-image-actions':'.a-image-preview-tools';
   if(treatment)assert.ok(baseline,'Untreated first mount must supply font sizes; no invented fallback.');
   const css=treatment?baseline.map((r,i)=>`${selector} ${r.selector}{font-size:${r.size*2}px!important;line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}`).join('\n'):'';
   const p=await pageFor(kind==='attachment'?'none':kind,{width,css});if(kind==='attachment'){await native(p.getByRole('button',{name:'Preview owned image',exact:true}));await expect(p.locator('.a-image-preview-plane img')).toBeVisible()}else if(kind==='pdf')await pdfReady(p);else if(kind==='gif')await expect(p.getByRole('button',{name:'Play GIF',exact:true})).toBeVisible();
   const geometry=await p.locator(selector).evaluate(n=>[...n.querySelectorAll('button,input,a,label,output,span')].filter(x=>(x.tagName!=='SPAN'||!x.children.length)&&x.getClientRects().length&&getComputedStyle(x).visibility!=='hidden').map(x=>{
    const r=x.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(x);const t=range.getBoundingClientRect();
    const path=[];let node=x;while(node!==n){const siblings=[...node.parentElement.children].filter(y=>y.tagName===node.tagName);path.unshift(node.tagName.toLowerCase()+':nth-of-type('+(siblings.indexOf(node)+1)+')');node=node.parentElement}
    return {name:x.getAttribute('aria-label')||x.textContent,selector:path.join(' > '),size:parseFloat(getComputedStyle(x).fontSize),box:[r.x,r.y,r.width,r.height],text:[t.x,t.y,t.width,t.height],scroll:[x.clientWidth,x.scrollWidth,x.clientHeight,x.scrollHeight],overflowOwner:n.scrollWidth>n.clientWidth}
   }));
   if(!treatment)baselines.set(key,geometry);
   // Record geometry even when an assertion fails, so failures remain addressable.
   await writeFile(join(out,variant.id+'.json'),JSON.stringify({variant,baseline,geometry},null,2));
   for(let i=0;i<geometry.length;i++){
    const g=geometry[i];assert.ok(g.box[2]>0&&g.box[3]>0);
    if(treatment)assert.ok(g.size>=baseline[i].size*1.99,`${kind} font treatment must actually double ${g.name}`);
    assert.ok(g.box[0]>=-1&&g.box[0]+g.box[2]<=width+1,`${kind}@${width} label/control escapes inline viewport ${JSON.stringify(g)}`);
    if(!g.name.includes('PDF page'))assert.ok(g.scroll[1]<=g.scroll[0]+2&&g.scroll[3]<=g.scroll[2]+2,`${kind} label clipped ${JSON.stringify(g)}`);
    if(g.text[2]&&g.text[3]&&!g.name.includes('PDF page'))assert.ok(g.text[0]>=g.box[0]-1&&g.text[0]+g.text[2]<=g.box[0]+g.box[2]+1&&g.text[1]>=g.box[1]-1&&g.text[1]+g.text[3]<=g.box[1]+g.box[3]+1,`${kind} text range escapes control in either axis ${JSON.stringify(g)}`);
   }
   for(const control of await p.locator(selector).locator('button:not(:disabled),a,input').all()){
    await control.focus();await expect(control).toBeFocused();await control.scrollIntoViewIfNeeded();
    const bounds=await control.boundingBox();assert.ok(bounds.y>=0&&bounds.y+bounds.height<=900+1,'Control vertically reachable through actual scroll owner');
   }
   const controls=p.locator(selector).locator('button:not(:disabled),a,input');
   await controls.first().focus();await p.keyboard.press('Tab');
   if(await controls.count()>1)await expect(controls.nth(1)).toBeFocused();
   return {geometry,firstMounted:true};
 });
 await check('UX02',async()=>{
  const proofs=[];for(const kind of (affectedOnly?['pdf','actions']:['pdf','gif','actions']))for(const detail of ['standard','minimal']){const p=await pageFor(kind,{width:390,detail,density:detail==='minimal'?'compact':'comfortable'});if(kind==='pdf')await pdfReady(p);if(kind==='gif')await expect(p.getByRole('button',{name:'Play GIF',exact:true})).toBeVisible();const name=kind==='pdf'?'Download original PDF':kind==='gif'?'Play GIF':'Use in a follow-up';await expect(p.getByRole('button',{name,exact:true})).toBeVisible();await p.getByLabel('Reader',{exact:true}).evaluate(n=>n.scrollTop=90);await native(p.getByRole('button',{name:'Hide or return',exact:true}));await expect(p.getByLabel('Owned consumer',{exact:true})).toBeEmpty();await native(p.getByRole('button',{name:'Hide or return',exact:true}),'Space');await expect(p.getByRole('button',{name,exact:true})).toBeVisible();await expect(p.getByLabel('Private draft',{exact:true})).toHaveValue('private Ω draft');assert.equal(await p.getByLabel('Reader',{exact:true}).evaluate(n=>n.scrollTop),90);const refs=await p.evaluate(()=>[...document.querySelectorAll('[aria-controls],[aria-describedby],[aria-labelledby]')].flatMap(n=>['aria-controls','aria-describedby','aria-labelledby'].flatMap(a=>(n.getAttribute(a)||'').split(' ').filter(Boolean).map(id=>({id,resolved:!!document.getElementById(id)})))));assert.ok(refs.every(x=>x.resolved));proofs.push({kind,detail,refs,intents:await p.evaluate(()=>window.intents)})}return {proofs,reusedUnchanged:affectedOnly?'run-r10 UX02 GIF wrapper standard/minimal assertions at unchanged media source; not executed in affected build':null,limit:'detail/density fixture attributes; no whole-shell projection claim'};
 });
 }
}catch(error){result.runnerFailure=error.stack;throw error}finally{
 for(const release of holds.values())release();await current?.close();await browser?.close();result.resources.browser=browser?'closed normally':'not_started';if(http)await new Promise((resolve,reject)=>http.close(error=>error?reject(error):resolve()));result.resources.server=http?'closed normally':'not_started';result.pass=result.cases.filter(x=>x.status==='PASS').length;result.fail=result.cases.filter(x=>x.status==='FAIL').length;if(!result.cases.length&&!result.compileOnly)result.runnerFailure||='No selected cases executed.';await writeFile(join(out,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({pass:result.pass,fail:result.fail,compileOnly:result.compileOnly||false,compiledModuleCount:result.compiledModuleCount,errors,blocked,resources:result.resources}));if(result.fail||result.runnerFailure||errors.length||blocked.length)process.exitCode=1;
}
