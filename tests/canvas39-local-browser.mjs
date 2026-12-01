import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {build,stop as stopCompiler} from 'esbuild';
import {chromium,expect as baseExpect} from '@playwright/test';
import {epoch as admissionEpoch,readSnapshot,evaluate as evaluateAdmission} from './canvas39-local-admission.mjs';
import {CANVAS39_CLIENT,C39_BENIGN as benign,C39_REPLACEMENT as replacement,C39_TOKENS as tokens,C39_UX_INVENTORY as inventories,canvas39LocalCases,canvas39LocalUX,canvas39UXCases} from './canvas39-local-plan.mjs';

const expect=baseExpect.configure({timeout:5000});
assert.equal(process.env.C39_ENTRY65_LOCK_HELD,admissionEpoch,'Invoke under the existing whole-lifetime nonblocking Entry65 flock');
const baseline=await readSnapshot(),resourceCheckpoints=[];
async function resourceCheckpoint(stage,admission=true){
 const snapshot=await readSnapshot(),decision=evaluateAdmission(snapshot,{baseline,admission});
 resourceCheckpoints.push({stage,snapshot,decision});
 console.log(JSON.stringify({resourceEpoch:admissionEpoch,stage,decision}));
 if(!decision.allowed)throw Error('v69 resource boundary: '+decision.reasons.join('; '));
 return decision;
}
await resourceCheckpoint('before-compile');
const output=resolve(process.env.C39_LOCAL_OUTPUT||'/tmp/ux-canvas39-parent-915c/results-local-v2');
await mkdir(output,{recursive:false}); // A previous run is never overwritten.
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const bridgePath=resolve(process.argv[2]),bridge=await readFile(bridgePath,'utf8');
assert.equal(sha(bridge),'69a1edbf06214f9eacbfa13a2f37ae649719b1b65f3c24077eae9121bde03251');
const foundationPath=process.env.C39_FOUNDATION||'/home/test/ux-candidates/pair-f5c22901-95d4ee74/source/.build/web-client/dist/assets/app-DP0yf3om.css';
const foundation=await readFile(foundationPath);
assert.equal(sha(foundation),'9d8f34054a30d14a23708841579b69a0c1e5389e94a81270d6015f2740fb4ea7');
const runtimeNames=['responsive-navigation.css','work-shell.css','window-controls-overlay.css','chat-presentation.css','main-refresh.css','canvas-experience.css','compact-composer.css'];
const runtime=await Promise.all(runtimeNames.map(async name=>({name,text:await readFile('src/'+name,'utf8')})));
const sourceFiles=['tests/canvas39-local-admission.mjs','tests/canvas39-local-plan.mjs','tests/canvas39-local-fixture.jsx','tests/canvas39-local-browser.mjs','src/canvas-viewer.jsx','src/canvas-library.jsx','src/canvas-controls.jsx','src/canvas-workspace.jsx','src/api.js','src/block-copy.js','src/clipboard-copy.js','package.json','package-lock.json','build-inputs.lock.json',...runtimeNames.map(n=>'src/'+n)];
const hashes=Object.fromEntries(await Promise.all(sourceFiles.map(async f=>[f,sha(await readFile(f))])));
const compiled=await build({
 entryPoints:['tests/canvas39-local-fixture.jsx'],bundle:true,write:false,format:'esm',platform:'browser',outdir:output+'/memory-only',metafile:true,
 resolveExtensions:['.mjs','.js','.jsx','.json'],
 plugins:[{name:'unused-worker-url',setup(b){
  b.onResolve({filter:/\?url$/},a=>({path:a.path,namespace:'unused-worker-url'}));
  b.onLoad({filter:/.*/,namespace:'unused-worker-url'},a=>({contents:'export default '+JSON.stringify('/unrequested-worker/'+encodeURIComponent(a.path)),loader:'js'}));
 }}],
});
const js=compiled.outputFiles.find(f=>f.path.endsWith('.js')).text,componentCSS=compiled.outputFiles.filter(f=>f.path.endsWith('.css')).map(f=>f.text).join('\n'),definedSpecs=[...canvas39LocalCases,...canvas39UXCases];
stopCompiler();
const compilerChildren=async()=>{
 const found=[];for(const id of await readdir('/proc')){if(!/^\d+$/.test(id))continue;try{const status=await readFile(`/proc/${id}/status`,'utf8'),name=await readFile(`/proc/${id}/comm`,'utf8');if(new RegExp(`^PPid:\\s+${process.pid}$`,'m').test(status)&&name.trim()==='esbuild')found.push(id)}catch{}}
 return found;
};
let compilerLeft=[];for(let n=0;n<20;n++){compilerLeft=await compilerChildren();if(!compilerLeft.length)break;await new Promise(done=>setTimeout(done,50))}
assert.deepEqual(compilerLeft,[],'Owned compiler service must settle before Chromium');
await resourceCheckpoint('compiler-stopped');
const selectedIDs=process.env.C39_CASE_IDS?.split(',').filter(Boolean);
if(selectedIDs){assert.ok(selectedIDs.length);assert.equal(new Set(selectedIDs).size,selectedIDs.length);assert.ok(selectedIDs.every(id=>definedSpecs.some(s=>s.id===id)),'Unknown finite case ID')}
const allSpecs=selectedIDs?definedSpecs.filter(s=>selectedIDs.includes(s.id)):definedSpecs;
for(const f of Object.keys(compiled.metafile.inputs).filter(f=>f.endsWith('.css')))hashes[f]=sha(await readFile(f));
assert.equal(new Set(allSpecs.map(s=>s.id)).size,allSpecs.length);
assert.ok(allSpecs.every(s=>s.subchecks.length>0));
const report={
 kind:'CANVAS39_FINITE_V10_HTML_V11_WEBSITE_ACTUAL_RENDERER_LOCAL_HTTP_NOT_AUTH_WRAPPER',
 baseClient:CANVAS39_CLIENT,testCommit:process.env.C39_LOCAL_COMMIT||'unprovided',
 sourceHashes:hashes,bridgeSha256:sha(bridge),foundationSha256:sha(foundation),
 admissionEpoch,resourceBaseline:baseline,resourceCheckpoints,
 componentCSSSha256:sha(componentCSS),runtimeStyles:runtime.map(r=>({name:r.name,sha256:sha(r.text)})),
 plannedCases:allSpecs,selection:{explicit:!!selectedIDs,definedCaseCount:definedSpecs.length,selectedIDs:allSpecs.map(s=>s.id),unselectedIDs:definedSpecs.filter(s=>!allSpecs.includes(s)).map(s=>s.id)},commonUX:canvas39LocalUX,cases:[],pageErrors:[],consoleErrors:[],requests:[],responses:[],forbidden:[],contexts:[],cleanup:[],
 limits:['Actual Renderer/built-in components and canonical bridge, controlled literal local HTTP; NOT authenticated public route/SDK acceptance.',
 'Babylon kind verifies client source/binding only. No Babylon library or 3D scene in the benign peer; wrapper owner 8a owns that join.',
 'Old foundation CSS, actual imported component CSS, then seven actual overlay styles in declared order; not newly packaged parity. Real primary-action portal with inline detail controls, not full shell Details navigation.',
 'Text geometry/platform fonts and native DOM keyboard only: no screenshots/pixels/physical AT/browser zoom/human/WCAG claims.',
 'No app state, provider/model/tool/OS clipboard or external native-window effects. No A2/ABA claim.'],
};
const save=()=>writeFile(output+'/report.json',JSON.stringify(report,null,2)+'\n');
await writeFile(output+'/planned.json',JSON.stringify({definedBeforeExecution:true,sourceHashes:hashes,cases:allSpecs,commonUX:canvas39LocalUX,inventories},null,2)+'\n');
await save();
const documents=new Map([['html-a',{text:benign,revision:'r1',generation:1}]]);
const held=new Set();
let server,browser,origin;
const releaseHeld=()=>{for(const res of held){res.end('<!doctype html><p>Released benign held website</p>')}held.clear()};
server=createServer((req,res)=>{
 const u=new URL(req.url,'http://literal.invalid');
 const record={method:req.method,path:u.pathname,query:Object.fromEntries(u.searchParams)};report.requests.push(record);
 if(req.method==='GET'&&u.pathname==='/'){res.setHeader('content-type','text/html');res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/foundation.css"><div id="fixture"></div><script type="module" src="/fixture.js"></script>');return}
 if(req.method==='GET'&&u.pathname==='/fixture.js'){res.setHeader('content-type','text/javascript');res.end(js);return}
 if(req.method==='GET'&&u.pathname==='/foundation.css'){res.setHeader('content-type','text/css');res.end(foundation);return}
 const m=/^\/api\/canvas\/(html-a|html-b|html-error|html-babylon)\/document$/.exec(u.pathname);
 if(req.method==='GET'&&m){
  const id=m[1],data=documents.get(id);
  if(!data||u.searchParams.get('viewId')!=='primary'||u.searchParams.get('resourceId')!==id||u.searchParams.get('resourceRevision')!==data.revision||Number(u.searchParams.get('generation'))!==data.generation){res.writeHead(409);res.end('Wrong current resource binding');return}
  res.setHeader('content-type','text/html; charset=utf-8');
  res.setHeader('Content-Security-Policy',"sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'self'");
  res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=(), clipboard-read=(), clipboard-write=()');
  record.sourceSha256=sha(data.text);
  // Only pinned canonical bridge plus ONE fixed error micropeer. No arbitrary
  // user script or peer-selected script is accepted by this literal server.
  res.end('<!doctype html><meta charset="utf-8"><script data-canvas-bridge>'+bridge.replace('__CANVAS_ID__',JSON.stringify(id))+'</script>'+data.text+(data.error?'<script>throw Error("Canvas39 inert renderer failure")</script>':''));
  return;
 }
 if(req.method==='GET'&&['/site-ok','/site-blocked','/site-missing','/site-held'].includes(u.pathname)){
  res.setHeader('content-type','text/html; charset=utf-8');
  if(u.pathname==='/site-blocked')res.setHeader('Content-Security-Policy',"frame-ancestors 'none'");
  if(u.pathname==='/site-missing')res.statusCode=404;
  if(u.pathname==='/site-held'){held.add(res);res.on('close',()=>held.delete(res));return}
  res.end('<!doctype html><title>Inert peer</title><p>Known local script-free website Ω</p>');return;
 }
 if(req.method==='GET'&&u.pathname==='/favicon.ico'){res.writeHead(204);res.end();return}
 report.forbidden.push({method:req.method,path:u.pathname});res.writeHead(403);res.end('Unlisted fixture route/effect denied');
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
origin='http://127.0.0.1:'+server.address().port;

const project=p=>p.evaluate(()=>window.c39.project());
const snapshots=async p=>(await project(p)).calls.filter(c=>c.name==='canvas.snapshot');
// Clipboard reports MUST NOT masquerade as preview evidence.
const reports=async p=>(await project(p)).calls.filter(c=>c.name==='canvas.report'&&c.args.part==='preview');
const tuple=c=>({viewId:c.viewId,resourceId:c.resourceId,resourceRevision:c.resourceRevision,generation:c.generation});
const checkBinding=(calls,expected)=>{assert.ok(calls.length>0);for(const c of calls)assert.deepEqual(c.boundTarget,expected)};
async function scene(p,mode='html',options={}){
 const n=await p.evaluate(({mode,options})=>window.c39.scene(mode,options),{mode,options});
 await expect(p.locator('#amp-one')).toHaveAttribute('data-scene-generation',String(n));
}
async function ready(p,id='html-a'){
 await expect.poll(async()=>(await reports(p)).some(c=>c.args.id===id&&c.args.status==='ready')).toBe(true);
 await expect.poll(async()=>(await snapshots(p)).some(c=>c.args.id===id)).toBe(true);
}
async function patch(p,value){
 await p.evaluate(v=>window.c39.patch(v),value);
 // Node-side polling works with a paused browser clock as well.
 await expect.poll(async()=>{
  const {canvas}=await project(p);
  return Object.entries(value).every(([k,v])=>JSON.stringify(canvas[k])===JSON.stringify(v));
 }).toBe(true);
}
const frame=p=>p.frameLocator('iframe.a-canvas-html');
const nativeFrame=p=>p.frames().find(f=>f!==p.mainFrame());
const docCount=id=>report.requests.filter(r=>r.path===`/api/canvas/${id}/document`).length;
async function retain(p){
 await p.evaluate(()=>{window.c39.oldFrame=document.querySelector('iframe');window.c39.oldSource=window.c39.oldFrame.contentWindow});
}
async function challengeOldSource(p,id){
 const n=(await project(p)).allCalls.length;
 await p.evaluate(id=>{
  if(window.c39.oldFrame.isConnected)throw Error('Old frame was not removed');
  window.dispatchEvent(new MessageEvent('message',{source:window.c39.oldSource,data:{type:'canvas-render',id,status:'error',message:'C39 old-source probe'}}));
  window.dispatchEvent(new MessageEvent('message',{source:window.c39.oldSource,data:{type:'canvas-snapshot',id,document:{text:'C39 old-source probe',controls:[]}}}));
 },id);
 await p.waitForTimeout(100);
 const calls=(await project(p)).allCalls.slice(n);
 assert.equal(calls.filter(c=>['canvas.report','canvas.snapshot'].includes(c.name)).length,0);
 return {oldSourceRetained:true,currentIdProbe:id,addedReportOrSnapshot:0};
}
async function nativeTabFromOutside(p,expected){
 await p.getByRole('textbox',{name:'Outside private draft',exact:true}).focus();
 await p.keyboard.press('Tab');await expect(expected).toBeFocused();
}
const literalPaths=new Set(['/','/fixture.js','/foundation.css','/favicon.ico','/site-ok','/site-blocked','/site-missing','/site-held']);
async function configure(context,id,errors,row){
 await context.route('**/*',route=>{
  const req=route.request(),u=new URL(req.url());
  const allowed=req.method()==='GET'&&u.origin===origin&&(literalPaths.has(u.pathname)||/^\/api\/canvas\/(html-a|html-b|html-error|html-babylon)\/document$/.test(u.pathname));
  if(!allowed){report.forbidden.push({id,method:req.method(),url:req.url(),reason:'not-literal-allowlist-before-wire'});return route.abort()}
  return route.continue();
 });
 await context.addInitScript(()=>{
  // Runs in each window; recipient instrumentation observes every delivered
  // parent->iframe postMessage, independent of bridge snapshot deduplication.
  window.__c39Inbound=[];
  addEventListener('message',e=>{if(e.source===parent&&e.data?.type==='canvas-interact')window.__c39Inbound.push(structuredClone(e.data))});
  window.c39Clipboard=[];
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.c39Clipboard.push(text)}}});
 });
 context.on('page',p=>{
  p.setDefaultTimeout(5000);
  p.on('pageerror',e=>{
   if(id==='C39.HTML.error-source-return'&&e.message==='Canvas39 inert renderer failure'){row.expectedRuntimeErrors=(row.expectedRuntimeErrors||0)+1;return}
   errors.push(e.message);report.pageErrors.push({id,message:e.message});
  });
  p.on('console',msg=>{
   if(msg.type()!=='error')return;
   const message=msg.text();
   const expected=id==='C39.WEB.local-frame-csp404'&&[
    `Framing '${origin}/' violates the following Content Security Policy directive: "frame-ancestors 'none'". The request has been blocked.\n`,
    'Failed to load resource: the server responded with a status of 404 (Not Found)',
   ].includes(message);
   report.consoleErrors.push({id,message:message.slice(0,700),expected});
   if(!expected)errors.push('Unexpected console error: '+message);
  });
  p.on('response',r=>{const u=new URL(r.url());if(u.origin===origin&&u.pathname.startsWith('/site-'))report.responses.push({id,url:r.url(),status:r.status(),csp:r.headers()['content-security-policy']||null})});
 });
}
async function boot(p){
 await p.goto(origin);await p.waitForFunction(()=>window.c39?.ready);
 if(componentCSS)await p.addStyleTag({content:componentCSS});
 for(const r of runtime)await p.addStyleTag({content:r.text});
 await p.evaluate(()=>document.fonts.ready);
}
async function run(spec,fn){
 if(!allSpecs.some(s=>s.id===spec.id))return;
 await resourceCheckpoint('before-case:'+spec.id);
 const row={...spec,status:'RUNNING',subchecks:[]};report.cases.push(row);
 const errors=[],context=await browser.newContext({viewport:{width:spec.width||1440,height:spec.width===320?600:900}});
 const life={id:spec.id,closed:false};report.contexts.push(life);
 await configure(context,spec.id,errors,row);
 const check=async(id,action)=>{
  assert.ok(spec.subchecks.includes(id),'Unplanned subcheck '+id);
  assert.ok(!row.subchecks.some(c=>c.id===id),'Duplicate subcheck '+id);
  const item={id,status:'RUNNING'};row.subchecks.push(item);
  try{item.observed=await action();item.status='PASS'}catch(e){item.status='FAIL';item.error=e.message.slice(0,3000);throw e}
 };
 try{
  await fn(context,row,check);
  assert.deepEqual(errors,[]);
  assert.deepEqual(row.subchecks.map(s=>s.id).sort(),[...spec.subchecks].sort(),'Exact subcheck coverage');
  assert.ok(row.subchecks.every(s=>s.status==='PASS'));row.status='PASS';
 }catch(e){row.status='FAIL';row.error={name:e.name,message:e.message.slice(0,3500)}}
 finally{
  row.producers=[];
  for(const p of context.pages()){
   const data=await project(p).catch(()=>null);
   if(data){
    row.producers.push(data);
    if(data.allForbidden.length){row.status='FAIL';row.effectError='Append-only forbidden calls';report.forbidden.push(...data.allForbidden.map(f=>({id:spec.id,...f})))}
   }
  }
  releaseHeld();await context.close();life.closed=true;
  await save();
 }
 console.log(JSON.stringify({id:row.id,status:row.status,subchecks:row.subchecks.map(s=>({id:s.id,status:s.status,error:s.error})),error:row.error?.message}));
 await resourceCheckpoint('after-case:'+spec.id);
}
const functional=(id,fn)=>run(canvas39LocalCases.find(c=>c.id===id),async(context,row,check)=>{
 const p=await context.newPage();await boot(p);await fn(p,check,context,row);
});
async function assertSourceCopy(p,source,expected){
 const before=await project(p),n=before.allCalls.length,k=before.clipboard.length;
 await p.locator('.a-block-copy-control').getByRole('button',{name:'Copy canvas source',exact:true}).click();
 await expect.poll(async()=>(await project(p)).clipboard.length).toBe(k+1);
 await expect.poll(async()=>(await project(p)).allCalls.slice(n).filter(c=>c.name==='canvas.report'&&c.args.part==='clipboard').length).toBe(1);
 const after=await project(p),calls=after.allCalls.slice(n);
 assert.deepEqual(after.clipboard.slice(k),[source]);
 assert.equal(after.allCalls.filter(c=>c.name==='canvas.copy').length,0);
 const clipboard=calls.filter(c=>c.name==='canvas.report');
 assert.deepEqual(clipboard.map(c=>c.args),[{id:expected.resourceId,part:'clipboard',status:'ready',message:'Copied canvas source.'}]);
 checkBinding(clipboard,expected);
 return {stubWrites:after.clipboard.slice(k),canvasCopyCalls:0,clipboardReport:clipboard[0]};
}
async function assertB(p,id,expected,source){
 const calls=(await project(p)).calls.filter(c=>['canvas.report','canvas.snapshot'].includes(c.name)&&c.args.id===id);
 checkBinding(calls,expected);
 const src=await p.locator('iframe').getAttribute('src'),u=new URL(src,origin);
 const {clientId}=await project(p);assert.match(clientId,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
 assert.equal(u.pathname,`/api/canvas/${id}/document`);assert.deepEqual(Object.fromEntries(u.searchParams),{...Object.fromEntries(Object.entries(expected).map(([k,v])=>[k,String(v)])),clientId});
 const request=report.requests.filter(r=>r.path===u.pathname).at(-1);
 assert.equal(request.sourceSha256,sha(source));
 await p.getByRole('button',{name:'Source',exact:true}).click();
 await expect(p.locator('pre.a-canvas-code')).toHaveText(source);
 const before=(await reports(p)).length;
 await p.getByRole('button',{name:'Preview',exact:true}).click();
 await expect.poll(async()=>(await reports(p)).slice(before).some(c=>c.args.id===id&&c.args.status==='ready')).toBe(true);
 await expect(frame(p).getByRole('heading')).toBeVisible();
 return {tuple:expected,iframeURL:src,sourceSha256:sha(source),request};
}

// Named state inventory and geometry use actual controls, never selector counts
// as feature evidence. Text is measured on its visible label descendant.
async function metrics(p,inventory,cdp){
 assert.ok(inventory.length);
 const actual=await p.locator('#consumer button,#consumer a,#consumer input').evaluateAll(ns=>ns.filter(n=>n.checkVisibility()).map(n=>n.getAttribute('aria-label')||n.labels?.[0]?.textContent.trim()||n.textContent.trim()));
 assert.deepEqual(actual.sort(),inventory.map(v=>v.label).sort(),'Exact visible named control inventory');
 const rows=[];
 for(const item of inventory){
  const locator=p.locator('#consumer '+item.selector);await expect(locator).toHaveCount(1);await expect(locator).toBeVisible();await expect(locator).toHaveAccessibleName(item.label);
  const m=await locator.evaluate((n,item)=>{
   const texts=[...function*(){const w=document.createTreeWalker(n,NodeFilter.SHOW_TEXT);for(let t=w.nextNode();t;t=w.nextNode())if(t.textContent.trim()&&!t.parentElement.closest('svg')&&t.parentElement.checkVisibility())yield t}()];
   const label=item.kind==='input'?document.querySelector('label[for="'+n.id+'"]'):texts[0]?.parentElement||n;
   const s=getComputedStyle(label),c=getComputedStyle(n);
   const icon=n.querySelector('svg'),ib=icon?.getBoundingClientRect();
   return {...item,hasVisibleText:texts.length>0,visibleIcon:!!ib&&ib.width>0&&ib.height>0,font:parseFloat(s.fontSize),line:parseFloat(s.lineHeight),letter:parseFloat(s.letterSpacing)||0,word:parseFloat(s.wordSpacing)||0,family:s.fontFamily,weight:s.fontWeight,fontReady:document.fonts.check(`${s.fontWeight} ${s.fontSize} ${s.fontFamily}`),controlFont:parseFloat(c.fontSize),labelTag:label.tagName,disabled:!!n.disabled};
  },item);
  const {root}=await cdp.send('DOM.getDocument');
  const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:item.kind==='input'?'#consumer label[for="canvas-browser-url"]':'#consumer '+item.selector});
  const {fonts}=await cdp.send('CSS.getPlatformFontsForNode',{nodeId});
  m.platformFonts=fonts.filter(f=>f.glyphCount>0).map(({familyName,postScriptName,isCustomFont,glyphCount})=>({familyName,postScriptName,isCustomFont,glyphCount}));
  assert.ok(m.fontReady&&Number.isFinite(m.font)&&m.font>0,'Font not ready');
  if(m.hasVisibleText||item.kind==='input')assert.ok(m.platformFonts.length,'No actual platform font glyph evidence '+item.id);
  else assert.ok(['icon','responsive'].includes(item.kind)&&m.visibleIcon,'Unexpectedly missing visible label '+item.id);
  rows.push(m);
 }
 return rows;
}
async function bounds(p,inventory){
 const rows=[];
 for(const item of inventory){
  const locator=p.locator('#consumer '+item.selector);await locator.scrollIntoViewIfNeeded();
  const value=await locator.evaluate((n,item)=>{
   const box=n.getBoundingClientRect(),clips=[{name:'viewport',left:0,right:innerWidth,top:0,bottom:innerHeight}],scrollOwners=[];
   for(let a=n;a;a=a.parentElement){
    const s=getComputedStyle(a),r=a.getBoundingClientRect(),x=/(auto|scroll|hidden|clip)/.test(s.overflowX),y=/(auto|scroll|hidden|clip)/.test(s.overflowY);
    if(x||y)clips.push({name:a.id||a.className||a.tagName,left:x?r.left+a.clientLeft:0,right:x?r.left+a.clientLeft+a.clientWidth:innerWidth,top:y?r.top+a.clientTop:0,bottom:y?r.top+a.clientTop+a.clientHeight:innerHeight});
    if(a.scrollWidth>a.clientWidth+1||a.scrollHeight>a.clientHeight+1)scrollOwners.push({name:a.id||a.className||a.tagName,x:s.overflowX,y:s.overflowY,scrollWidth:a.scrollWidth,clientWidth:a.clientWidth,scrollHeight:a.scrollHeight,clientHeight:a.clientHeight});
   }
   const port=clips.reduce((a,b)=>({left:Math.max(a.left,b.left),right:Math.min(a.right,b.right),top:Math.max(a.top,b.top),bottom:Math.min(a.bottom,b.bottom)}));
   const visible={left:Math.max(box.left,port.left),right:Math.min(box.right,port.right),top:Math.max(box.top,port.top),bottom:Math.min(box.bottom,port.bottom)};
   const hit=document.elementFromPoint((visible.left+visible.right)/2,(visible.top+visible.bottom)/2);
   const bad=[];let fragments=0;
   const w=document.createTreeWalker(n,NodeFilter.SHOW_TEXT);
   for(let t=w.nextNode();t;t=w.nextNode()){
    if(!t.textContent.trim()||t.parentElement.closest('svg')||!t.parentElement.checkVisibility())continue;
    const range=document.createRange();range.selectNodeContents(t);
    for(const r of range.getClientRects()){
     if(!r.width||!r.height)continue;fragments++;
     for(const clip of [...clips,{name:'control',left:box.left,right:box.right,top:box.top,bottom:box.bottom}])
      if(r.left<clip.left-1.5||r.right>clip.right+1.5||r.top<clip.top-1.5||r.bottom>clip.bottom+1.5)bad.push({text:t.textContent,clip:clip.name,rect:{left:r.left,right:r.right,top:r.top,bottom:r.bottom}});
    }
   }
   return {id:item.id,kind:item.kind,box:{left:box.left,right:box.right,top:box.top,bottom:box.bottom},visible,hit:!!hit&&(n===hit||n.contains(hit)),disabled:!!n.disabled,inert:!!n.closest('[inert],[hidden]'),fragments,bad,clips,scrollOwners};
  },item);
  assert.ok(value.visible.right>value.visible.left&&value.visible.bottom>value.visible.top&&!value.inert,'No visible hit rectangle '+JSON.stringify(value));
  // Disabled Open still must be visible; pointer hit-testing can fall through
  // disabled controls, so there is no fake activation assertion for that state.
  assert.ok(value.disabled||value.hit,'Control not reachable '+JSON.stringify(value));
  assert.equal(value.bad.length,0,'Control text clipped '+JSON.stringify(value));
  if(item.kind==='text')assert.ok(value.fragments>0,'Text control has zero Range fragments '+item.id);
  rows.push(value);
 }
 return rows;
}
async function readableText(p,selector){
 const n=p.locator(selector);await expect(n).toHaveCount(1);await n.scrollIntoViewIfNeeded();
 return n.evaluate(n=>{
  const range=document.createRange();range.selectNodeContents(n);
  const rects=[...range.getClientRects()].filter(r=>r.width&&r.height);
  if(!rects.length)throw Error('No rendered full text');
  const ancestors=[];let owner=null;
  for(let a=n;a;a=a.parentElement){const s=getComputedStyle(a);if(/auto|scroll/.test(s.overflowX+s.overflowY)&&(a.scrollWidth>a.clientWidth+1||a.scrollHeight>a.clientHeight+1)&&!owner)owner=a;ancestors.push({tag:a.tagName,id:a.id,className:a.className,overflowX:s.overflowX,overflowY:s.overflowY,scrollWidth:a.scrollWidth,clientWidth:a.clientWidth,scrollHeight:a.scrollHeight,clientHeight:a.clientHeight})}
  const text=n.textContent,full={left:Math.min(...rects.map(r=>r.left)),right:Math.max(...rects.map(r=>r.right)),top:Math.min(...rects.map(r=>r.top)),bottom:Math.max(...rects.map(r=>r.bottom))};
  // Source has intentional horizontal/vertical scrolling. Verify both ends of
  // the real scroll owner rather than require all long source on one screen.
  const textNodes=[],walker=document.createTreeWalker(n,NodeFilter.SHOW_TEXT);
  for(let t=walker.nextNode();t;t=walker.nextNode())if(t.textContent.length)textNodes.push(t);
  const edge=(last=false)=>{
   const t=last?textNodes.at(-1):textNodes[0],r=document.createRange();
   r.setStart(t,last?t.length-1:0);r.setEnd(t,last?t.length:1);
   const b=r.getBoundingClientRect(),clips=[{name:'viewport',left:0,right:innerWidth,top:0,bottom:innerHeight}];
   for(let a=n;a;a=a.parentElement){
    const s=getComputedStyle(a),b=a.getBoundingClientRect(),x=/(hidden|clip|auto|scroll)/.test(s.overflowX),y=/(hidden|clip|auto|scroll)/.test(s.overflowY);
    if(x||y)clips.push({name:a.id||a.className||a.tagName,left:x?b.left+a.clientLeft:0,right:x?b.left+a.clientLeft+a.clientWidth:innerWidth,top:y?b.top+a.clientTop:0,bottom:y?b.top+a.clientTop+a.clientHeight:innerHeight});
   }
   for(const c of clips)if(b.left<c.left-1.5||b.right>c.right+1.5||b.top<c.top-1.5||b.bottom>c.bottom+1.5)throw Error('Full text edge clipped '+JSON.stringify({last,clip:c,edge:{left:b.left,right:b.right,top:b.top,bottom:b.bottom}}));
   return {left:b.left,right:b.right,top:b.top,bottom:b.bottom,clips};
  };
  if(owner)owner.scrollTo({left:0,top:0,behavior:'instant'});
  (owner||n).scrollIntoView({block:'start',inline:'start',behavior:'instant'});const first=edge();
  if(owner)owner.scrollTo({left:owner.scrollWidth,top:owner.scrollHeight,behavior:'instant'});
  const end=owner?{left:owner.scrollLeft,top:owner.scrollTop,maxX:owner.scrollWidth-owner.clientWidth,maxY:owner.scrollHeight-owner.clientHeight}:null;
  if(end&&(end.left<end.maxX-1||end.top<end.maxY-1))throw Error('Full text scroll end unreachable');
  // Scrolling the pre element itself back into view would reset its parent's
  // horizontal offset: the pre border box does not include overflowing text.
  (owner||n).scrollIntoView({block:'end',inline:'end',behavior:'instant'});const last=edge(true);
  if(owner)owner.scrollTo({left:0,top:0,behavior:'instant'});
  return {text,rangeCount:rects.length,full,first,last,scrollOwner:owner?.className||owner?.id||null,end,ancestors};
 });
}
function treatmentRules(rows){
 const bySelector=new Map();
 for(const m of rows){
  const selector='#consumer '+m.selector;
  if(bySelector.has(selector))assert.equal(bySelector.get(selector).font,m.font,'Mismatched same-control baseline');
  bySelector.set(selector,m);
 }
 return [...bySelector].map(([selector,m])=>{
  const value=`font-size:${(m.kind==='input'?m.controlFont:m.font)*2}px!important;line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important`;
  // Descendants are included because actual visible labels can have explicit
  // CSS sizes. SVG is not a substitute for measuring a text label.
  return `${selector},${selector} span,${selector} small{${value}}`+(m.kind==='input'?`\n#consumer label[for="canvas-browser-url"]{font-size:${m.font*2}px!important;line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}`:'');
 }).join('\n');
}
async function ux(spec){
 await run(spec,async(context,row,check)=>{
  const baseline=[];
  for(const treated of spec.width===320||spec.width===390?[false,true]:[false]){
   const p=await context.newPage();await boot(p);
   const cdp=await context.newCDPSession(p);await cdp.send('DOM.enable');await cdp.send('CSS.enable');
   if(treated){assert.ok(baseline.length);await p.addStyleTag({content:treatmentRules(baseline)})}
   const options={detail:spec.detail,canvas:spec.mode==='website'?{id:'ux-web',resourceId:'ux-web',url:origin+'/site-ok',kind:'browser'}:{}};
   await scene(p,spec.mode,options);
   if(spec.mode==='html')await ready(p);
   if(spec.mode==='website')await expect.poll(async()=>(await reports(p)).some(c=>c.args.status==='unverified')).toBe(true);
   for(const [state,inventory] of Object.entries(inventories[spec.mode])){
    await check(`${treated?'treated':'baseline'}.${state}`,async()=>{
     if(spec.mode==='html'){
      if(state==='preview'){await nativeTabFromOutside(p,p.getByRole('button',{name:'Preview',exact:true}));await expect(p.getByRole('button',{name:'Preview',exact:true})).toHaveAttribute('aria-pressed','true')}
      if(state==='source'){const b=p.getByRole('button',{name:'Source',exact:true});await b.focus();await p.keyboard.press('Enter');await expect(b).toBeFocused();await expect(b).toHaveAttribute('aria-pressed','true');await expect(p.locator('pre.a-canvas-code')).toHaveText(benign)}
      if(state==='return'){const b=p.getByRole('button',{name:'Preview',exact:true});await b.focus();await p.keyboard.press('Space');await expect(b).toHaveAttribute('aria-pressed','true');await expect(frame(p).getByLabel('Notes',{exact:true})).toHaveValue('Initial Ω')}
     }else if(spec.mode==='website'){
      const b=p.getByRole('button',{name:'Preview help',exact:true});
      if(state==='collapsed'){await nativeTabFromOutside(p,p.getByRole('button',{name:'Reload browser preview',exact:true}));await expect(b).toHaveAttribute('aria-expanded','false')}
      else{await b.focus();await p.keyboard.press('Space');await expect(b).toBeFocused();await expect(b).toHaveAttribute('aria-expanded','true');await expect(p.locator('.a-browser-help p')).toContainText('Authentication, frame policies, redirects, and sandbox restrictions')}
     }else{
      const input=p.getByRole('textbox',{name:'App or website address',exact:true});
      if(state==='blank'){await nativeTabFromOutside(p,input);await p.keyboard.press('Enter');await expect(p.getByRole('button',{name:'Open',exact:true})).toBeDisabled();assert.equal((await project(p)).calls.filter(c=>c.name==='canvas.show').length,0)}
      else{await input.fill(origin+'/site-ok');await expect(p.getByRole('button',{name:'Open',exact:true})).toBeEnabled();await input.press('Home');await input.press('End');assert.equal(await input.inputValue(),origin+'/site-ok')}
     }
     await p.evaluate(()=>document.fonts.ready);
     const measured=await metrics(p,inventory,cdp);
     if(!treated)baseline.push(...measured.map(m=>({...m,state})));
     else for(const m of measured){
      const b=baseline.find(b=>b.state===state&&b.id===m.id);assert.ok(b);
      assert.equal(m.family,b.family);assert.equal(m.weight,b.weight);
      assert.deepEqual(m.platformFonts.map(f=>f.familyName),b.platformFonts.map(f=>f.familyName));
      assert.ok(Math.abs(m.font-b.font*2)<.2,'Not actual 2x '+m.id);
      if(m.kind==='input')assert.ok(Math.abs(m.controlFont-b.controlFont*2)<.2,'Not actual input 2x');
      assert.ok(Math.abs(m.line-m.font*1.5)<.2&&Math.abs(m.letter-m.font*.12)<.2&&Math.abs(m.word-m.font*.16)<.2,'Spacing not applied '+m.id);
     }
     const reach=await bounds(p,inventory);
     let fullText,copy,keyboardReturn;
     if(spec.mode==='html'&&state==='source'){fullText=await readableText(p,'pre.a-canvas-code');assert.equal(fullText.text,benign);copy=await assertSourceCopy(p,benign,tokens.A)}
     if(spec.mode==='website'&&state==='expanded'){fullText=await readableText(p,'.a-browser-help p');assert.ok(fullText.text.includes('The service must stay running'))}
     if(spec.mode==='address'){
      fullText=await readableText(p,'#consumer label[for="canvas-browser-url"]');
      assert.equal(fullText.text,'App or website address');
     }
     if(spec.mode==='website'&&state==='expanded'){
      const b=p.getByRole('button',{name:'Preview help',exact:true});await b.focus();await p.keyboard.press('Enter');
      await expect(b).toHaveAttribute('aria-expanded','false');await p.keyboard.press('Escape');await expect(b).toBeFocused();
      await p.keyboard.press('Tab');await expect(p.locator('#outside')).toBeFocused();keyboardReturn={helpCollapsedByEnter:true,escapeKeptFocus:true,nativeTabExited:true};
     }
     if(spec.mode==='html'&&state==='return'){
      const b=p.getByRole('button',{name:'Preview',exact:true});await b.focus();await p.keyboard.press('Escape');await expect(b).toBeFocused();
      await p.keyboard.press('Shift+Tab');await expect(p.getByRole('textbox',{name:'Outside private draft',exact:true})).toBeFocused();keyboardReturn={escapeKeptFocus:true,nativeReverseTabExited:true};
     }
     if(spec.mode==='address'&&state==='filled'){
      const input=p.getByRole('textbox',{name:'App or website address',exact:true});await input.focus();await p.keyboard.press('Escape');await expect(input).toHaveValue(origin+'/site-ok');
      await p.keyboard.press('Shift+Tab');await expect(p.getByRole('textbox',{name:'Outside private draft',exact:true})).toBeFocused();keyboardReturn={escapeKeptAddress:true,nativeReverseTabExited:true};
     }
     await expect(p.getByRole('textbox',{name:'Outside private draft',exact:true})).toHaveValue('Keep outside Ω');
     return {measured,reach,fullText,copy,keyboardReturn,privateDraftKept:true};
    });
   }
   // Per-page effect/error checks are required, not just the last scene.
   const data=await project(p);assert.deepEqual(data.allForbidden,[]);
   row.closedPageProducers??=[];row.closedPageProducers.push(data);
   await cdp.detach();await p.close();
  }
 });
}

try{
 report.browserCapacity={...(await resourceCheckpoint('before-chromium')),ownedCompilerChildren:compilerLeft};
 browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--disable-dev-shm-usage','--disable-background-networking']});
 report.libraries={chromium:browser.version(),playwright:JSON.parse(await readFile('node_modules/@playwright/test/package.json','utf8')).version,react:JSON.parse(await readFile('node_modules/react/package.json','utf8')).version,esbuild:JSON.parse(await readFile('node_modules/esbuild/package.json','utf8')).version};
 await functional('C39.HTML.scriptfree-ready-snapshot',async(p,check)=>{
  await scene(p);await ready(p);
  await check('ready-dom',async()=>{await expect(frame(p).getByRole('heading',{name:'Benign local document',exact:true})).toBeVisible();checkBinding((await reports(p)).filter(c=>c.args.status==='ready'),tokens.A);return {ready:true}});
  await check('snapshot-redaction',async()=>{const s=(await snapshots(p)).at(-1).args.document;assert.ok(s.controls.some(c=>c.label==='Notes'&&c.value==='Initial Ω'));assert.ok(s.controls.some(c=>c.type==='password'&&c.value==='[redacted]'));assert.ok(!JSON.stringify(s).includes('not-a-secret-test-value'));assert.ok(s.text.length<=16000&&s.controls.length<=100);return s});
  await check('frame-policy',async()=>{await expect(p.locator('iframe')).toHaveAttribute('sandbox','allow-scripts');await expect(p.locator('iframe')).toHaveAttribute('referrerpolicy','no-referrer');return {sandbox:'allow-scripts',referrer:'no-referrer'}});
 });
 await functional('C39.HTML.error-source-return',async(p,check,context,row)=>{
  documents.set('html-error',{text:benign,revision:'r1',generation:1,error:true});await scene(p,'html',{canvas:{id:'html-error',resourceId:'html-error',content:benign}});
  await check('fixed-error',async()=>{await expect.poll(async()=>(await reports(p)).some(c=>c.args.id==='html-error'&&c.args.status==='error'&&c.args.message==='Uncaught Error: Canvas39 inert renderer failure')).toBe(true);assert.ok(row.expectedRuntimeErrors>=1);return {exact:'Uncaught Error: Canvas39 inert renderer failure'}});
  await check('source-copy-path',async()=>{await p.getByRole('button',{name:'Source',exact:true}).click();await expect(p.locator('pre.a-canvas-code')).toHaveText(benign);return assertSourceCopy(p,benign,tokens.error)});
  await check('preview-return',async()=>{const before=(await reports(p)).length;await p.getByRole('button',{name:'Preview',exact:true}).click();await expect(frame(p).getByRole('heading')).toHaveText('Benign local document');await expect.poll(async()=>(await reports(p)).slice(before).some(c=>c.args.status==='error'&&c.args.message==='Uncaught Error: Canvas39 inert renderer failure')).toBe(true);checkBinding((await reports(p)),tokens.error);assert.equal((await reports(p)).filter(c=>c.args.status==='ready').length,0);return {current:'html-error',errorNotFalseReady:true}});
 });
 await functional('C39.HTML.input-passive-resize',async(p,check)=>{
  await scene(p);await ready(p);const before=docCount('html-a');await retain(p);
  await check('typed-input',async()=>{await frame(p).getByLabel('Notes',{exact:true}).fill('Private typed café 東京 Ω');return {typed:true}});
  await check('passive-frame-retained',async()=>{await patch(p,{title:'Metadata only',view:{...((await project(p)).canvas.view),passive:true},quality:{status:'not_checked',message:'Still synthetic'}});await p.setViewportSize({width:320,height:600});await expect(frame(p).getByLabel('Notes',{exact:true})).toHaveValue('Private typed café 東京 Ω');assert.equal(docCount('html-a'),before);assert.equal(await p.evaluate(()=>document.querySelector('iframe')===window.c39.oldFrame&&document.querySelector('iframe').contentWindow===window.c39.oldSource),true);return {documentRequestsAdded:0,sameNodeAndWindow:true}});
 });
 await functional('C39.HTML.interaction-current-control',async(p,check)=>{
  await scene(p);await ready(p);let interaction;
  await check('current-input',async()=>{const control=(await snapshots(p)).at(-1).args.document.controls.find(c=>c.label==='Notes');assert.ok(control?.id);interaction={id:'html-a',requestId:'input-new',controlId:control.id,event:'input',value:'Inert controlled input Ω'};await patch(p,{interaction});await expect(frame(p).getByLabel('Notes',{exact:true})).toHaveValue(interaction.value);await expect.poll(async()=>(await snapshots(p)).at(-1).args.document.controls.some(c=>c.value===interaction.value)).toBe(true);const messages=await nativeFrame(p).evaluate(()=>window.__c39Inbound);assert.deepEqual(messages,[{type:'canvas-interact',...interaction}]);return {messages}});
  await check('same-id-no-resend',async()=>{await retain(p);await patch(p,{interaction:{...interaction},title:'Same view, new object same ID and payload'});await p.waitForTimeout(350);const messages=await nativeFrame(p).evaluate(()=>window.__c39Inbound);assert.deepEqual(messages,[{type:'canvas-interact',...interaction}]);await expect(frame(p).getByLabel('Notes',{exact:true})).toHaveValue(interaction.value);assert.equal(await p.evaluate(()=>document.querySelector('iframe')===window.c39.oldFrame),true);return {reprojectedNewObject:true,identicalPayload:true,sameRequestId:interaction.requestId,deliveredPostMessages:1}});
  await check('password-refused',async()=>{const secret=(await snapshots(p)).at(-1).args.document.controls.find(c=>c.type==='password'),attempt='C39 denied attempt Ω',before=await frame(p).locator('#secret').inputValue();await patch(p,{interaction:{id:'html-a',requestId:'password-denied',controlId:secret.id,event:'input',value:attempt}});await expect.poll(async()=>(await reports(p)).some(c=>c.args.status==='error'&&c.args.message==='This field requires direct user input.')).toBe(true);await p.waitForTimeout(300);assert.equal(await frame(p).locator('#secret').inputValue(),before);assert.ok(!(await snapshots(p)).some(s=>JSON.stringify(s).includes(attempt)));assert.equal(await nativeFrame(p).evaluate(()=>window.__c39Inbound.length),2);return {DOMUnchanged:true,attemptAbsentFromAllSnapshots:true}});
 });
 await functional('C39.HTML.source-generation-replacement',async(p,check)=>{
  documents.set('html-b',{text:replacement,revision:'r2',generation:2});await scene(p);await ready(p);
  await check('retain-A',async()=>{await retain(p);return {oldURL:await p.locator('iframe').getAttribute('src')}});
  await patch(p,{id:'html-b',...tokens.B,selectedVersion:2,revision:2,content:replacement});await ready(p,'html-b');
  await check('coherent-B',async()=>{await expect(frame(p).getByRole('heading')).toHaveText('Replacement current Ω');return assertB(p,'html-b',tokens.B,replacement)});
  await check('stale-source-refused',async()=>challengeOldSource(p,'html-b'));
 });
 await functional('C39.HTML.wrong-window-refused',async(p,check)=>{
  await scene(p);await ready(p);await check('parent-source-refused',async()=>{const n=(await project(p)).allCalls.length;await p.evaluate(()=>{for(const data of [{type:'canvas-render',id:'html-a',status:'error',message:'Forged parent report'},{type:'canvas-snapshot',id:'html-a',document:{text:'Forged',controls:[]}}])window.dispatchEvent(new MessageEvent('message',{source:window,data}))});await p.waitForTimeout(100);assert.equal((await project(p)).allCalls.slice(n).filter(c=>['canvas.report','canvas.snapshot'].includes(c.name)).length,0);return {accepted:0}});
 });
 await functional('C39.HTML.declared-lib-current-binding',async(p,check)=>{
  const source='<main><h1>Babylon client binding only</h1></main>',binding={viewId:'primary',resourceId:'html-babylon',resourceRevision:'r3',generation:3};documents.set('html-babylon',{text:source,revision:'r3',generation:3});await scene(p,'html',{canvas:{id:'html-babylon',...binding,kind:'babylon',content:source}});await ready(p,'html-babylon');
  await check('declared-kind-binding',async()=>{await expect(frame(p).getByRole('heading')).toHaveText('Babylon client binding only');return assertB(p,'html-babylon',binding,source)});
  await check('source-coherent',async()=>{await p.getByRole('button',{name:'Source',exact:true}).click();await expect(p.locator('pre.a-canvas-code')).toHaveText(source);return {sourceSha256:sha(source),sceneLibrary:'NOT_EXERCISED_WRAPPER_OWNER_8a'}});
 });
 await functional('C39.WEB.address-required-invalid',async(p,check)=>{
  await scene(p,'address');const input=p.getByRole('textbox',{name:'App or website address',exact:true});
  await check('blank-enter',async()=>{await input.focus();await p.keyboard.press('Enter');assert.equal(await input.evaluate(n=>n.validity.valueMissing),true);await expect(p.getByRole('button',{name:'Open',exact:true})).toBeDisabled();assert.equal((await project(p)).calls.filter(c=>c.name==='canvas.show').length,0);return {nativeEnter:true,showCalls:0}});
  await check('invalid-enter',async()=>{for(const value of ['not a URL','http://[invalid']){await input.fill(value);await input.press('Enter');assert.equal(await input.evaluate(n=>n.checkValidity()),false)}assert.equal((await project(p)).calls.filter(c=>c.name==='canvas.show').length,0);return {retained:await input.inputValue(),showCalls:0}});
  await check('native-tab',async()=>{await nativeTabFromOutside(p,input);await p.keyboard.press('Tab');await expect(p.getByRole('button',{name:'Open',exact:true})).toBeFocused();return {outsideToInputToOpen:true}});
 });
 await functional('C39.WEB.address-valid-exact',async(p,check)=>{
  await scene(p,'address');await check('exact-show',async()=>{const url=origin+'/site-ok',input=p.getByRole('textbox',{name:'App or website address',exact:true});await input.fill(url);await input.press('Enter');assert.deepEqual((await project(p)).calls.filter(c=>c.name==='canvas.show').map(({name,args})=>({name,args})),[{name:'canvas.show',args:{kind:'browser',url}}]);return {inertIntent:url,actualAppMutation:false}});
 });
 await functional('C39.WEB.local-frame-csp404',async(p,check,context,row)=>{
  const observed=[];
  await check('actual-responses',async()=>{for(const peer of canvas39LocalCases.find(c=>c.id===row.id).options.peers){const response=p.waitForResponse(r=>r.url()===origin+peer.path);const id='web-'+peer.path.slice(6);await scene(p,'website',{canvas:{id,resourceId:id,url:origin+peer.path,kind:'browser',title:'Known local site'}});const r=await response;assert.equal(r.status(),peer.status);assert.equal(r.headers()['content-security-policy']||null,peer.csp);await expect.poll(async()=>(await reports(p)).some(c=>c.args.id===id&&c.args.status==='unverified')).toBe(true);await expect(p.locator('iframe')).toHaveAttribute('src',origin+peer.path);await expect(p.locator('iframe')).toHaveAttribute('sandbox','allow-scripts allow-forms');await expect(p.locator('iframe')).toHaveAttribute('referrerpolicy','no-referrer');observed.push({path:peer.path,status:r.status(),csp:r.headers()['content-security-policy']||null})}return observed});
  await check('site-ok-dom',async()=>{await scene(p,'website',{canvas:{id:'web-ok-again',resourceId:'web-ok-again',url:origin+'/site-ok',kind:'browser'}});await expect(frame(p).getByText('Known local script-free website Ω',{exact:true})).toBeVisible();return {actualDOM:true}});
  await check('never-ready',async()=>{const calls=(await project(p)).allCalls.filter(c=>c.name==='canvas.report'&&c.args.part==='preview');assert.ok(calls.some(c=>c.args.status==='unverified'));assert.equal(calls.filter(c=>c.args.status==='ready').length,0);return {previewReadyReports:0,scenes:4}});
 });
 await functional('C39.WEB.reload-help-external',async(p,check,context)=>{
  const id='web-reload',url=origin+'/site-ok';await scene(p,'website',{canvas:{id,resourceId:id,url,kind:'browser'}});await expect(frame(p).getByText('Known local script-free website Ω',{exact:true})).toBeVisible();
  await check('reload-new-frame-request',async()=>{await retain(p);const n=report.requests.filter(r=>r.path==='/site-ok').length;await nativeTabFromOutside(p,p.getByRole('button',{name:'Reload browser preview',exact:true}));await p.keyboard.press('Enter');await expect.poll(()=>report.requests.filter(r=>r.path==='/site-ok').length).toBe(n+1);await expect(frame(p).getByText('Known local script-free website Ω',{exact:true})).toBeVisible();assert.equal(await p.evaluate(()=>document.querySelector('iframe')!==window.c39.oldFrame&&!window.c39.oldFrame.isConnected),true);const calls=(await project(p)).calls.filter(c=>c.name==='canvas.view');assert.equal(calls.length,1);assert.equal(calls[0].args.id,id);assert.ok(Number.isFinite(calls[0].args.patch.reload));return {newIframe:true,newRequest:true,view:calls[0]}});
  await check('help-text',async()=>{const b=p.getByRole('button',{name:'Preview help',exact:true});await b.focus();await p.keyboard.press('Space');await expect(b).toHaveAttribute('aria-expanded','true');await expect(p.locator('.a-browser-help p')).toContainText('The service must stay running and be reachable from this device.');return {text:await p.locator('.a-browser-help p').textContent()}});
  await check('external-no-popup',async()=>{const link=p.getByRole('link',{name:'Open in browser',exact:true});await expect(link).toHaveCount(1);await expect(link).toHaveAttribute('href',url);await expect(link).toHaveAttribute('target','_blank');assert.deepEqual((await link.getAttribute('rel')).split(/\s+/).sort(),['noopener','noreferrer']);const pages=context.pages().length,requests=report.requests.length;await link.evaluate(n=>n.addEventListener('click',e=>{e.preventDefault();window.c39.externalIntent={url:n.href,defaultPrevented:e.defaultPrevented}},{capture:true,once:true}));await link.focus();await p.keyboard.press('Enter');await p.waitForTimeout(100);assert.deepEqual(await p.evaluate(()=>window.c39.externalIntent),{url,defaultPrevented:true});assert.equal(context.pages().length,pages);assert.equal(report.requests.length,requests);return {target:'_blank',rel:['noopener','noreferrer'],defaultPreventedBeforeWire:true,pagesBefore:pages,pagesAfter:context.pages().length}});
  await check('held-12s-fallback',async()=>{const now=new Date('2030-01-01T00:00:00Z');await p.clock.install({time:now});await p.clock.pauseAt(now);const request=p.waitForRequest(origin+'/site-held');await scene(p,'website',{canvas:{id:'web-held',resourceId:'web-held',url:origin+'/site-held',kind:'browser'}});await request;assert.equal((await reports(p)).filter(c=>c.args.status==='unverified').length,0);await p.clock.fastForward(12050);await expect.poll(async()=>(await reports(p)).some(c=>c.args.status==='unverified'&&c.args.message.startsWith('Preview could not be verified.'))).toBe(true);return {actualHeldHTTP:true,actualTimerCallback:true,clockAdvancedMs:12050,ready:false}});
 });
 await functional('C39.WEB.replacement-no-stale-ready',async(p,check)=>{
  const now=new Date('2030-01-01T00:00:00Z');await p.clock.install({time:now});await p.clock.pauseAt(now);await scene(p,'website',{canvas:{id:'website-a',resourceId:'website-a',url:origin+'/site-held',kind:'browser'}});
  await check('retain-A',async()=>{await expect.poll(()=>report.requests.some(r=>r.path==='/site-held')).toBe(true);await retain(p);await p.clock.fastForward(1000);return {oldURL:await p.locator('iframe').getAttribute('src')}});
  await patch(p,{id:'website-b',...tokens.websiteB,url:origin+'/site-ok',kind:'browser'});
  await check('coherent-B',async()=>{await expect(frame(p).getByText('Known local script-free website Ω',{exact:true})).toBeVisible();await expect.poll(async()=>(await reports(p)).some(c=>c.args.id==='website-b'&&c.args.status==='unverified')).toBe(true);await expect(p.locator('iframe')).toHaveAttribute('src',origin+'/site-ok');checkBinding((await reports(p)).filter(c=>c.args.id==='website-b'),tokens.websiteB);assert.equal(await p.evaluate(()=>!window.c39.oldFrame.isConnected&&window.c39.oldSource!==document.querySelector('iframe').contentWindow),true);return {url:origin+'/site-ok',tuple:tokens.websiteB}});
  const before=(await project(p)).allCalls.length;
  await check('old-timer-gone',async()=>{await p.clock.fastForward(11050);const late=(await project(p)).allCalls.slice(before).filter(c=>c.name==='canvas.report');assert.deepEqual(late,[]);return {departedATimerDueAt:12000,totalAdvancedMs:12050,lateReports:late}});
  await check('B-own-timer',async()=>{await p.clock.fastForward(1100);const late=(await project(p)).allCalls.slice(before).filter(c=>c.name==='canvas.report');assert.equal(late.length,1);assert.equal(late[0].args.id,'website-b');assert.ok(late[0].args.message.startsWith('Preview could not be verified.'));checkBinding(late,tokens.websiteB);assert.equal((await reports(p)).filter(c=>c.args.status==='ready').length,0);return {currentTimer:late[0],oldTimerReports:0}});
 });
 await functional('C39.WEB.policy-bounds',async(p,check)=>{
  await scene(p,'address');await check('policy-facts',async()=>{const facts=await p.evaluate(()=>({mixed:window.c39.policy('http://example.invalid/path','https://host.invalid'),local:window.c39.policy('http://127.0.0.1:1234/path','https://host.invalid'),same:window.c39.policy('https://example.invalid/path','https://host.invalid')}));assert.equal(facts.mixed.blocked,true);assert.equal(facts.local.blocked,false);assert.equal(facts.local.localWarning,true);assert.equal(facts.same.blocked,false);return facts});
 });
 for(const spec of canvas39UXCases)await ux(spec);
}catch(e){report.fatal={name:e.name,message:e.message,stack:e.stack?.slice(0,3500)}}
finally{
 releaseHeld();
 for(const [name,present,close] of [['browser',!!browser,()=>browser.close()],['server',!!server,()=>new Promise((done,reject)=>server.close(e=>e?reject(e):done()))]]){
  const item={name,closed:false};report.cleanup.push(item);
  if(present)try{await close();item.closed=true}catch(e){item.error=e.message}
 }
 try{await resourceCheckpoint('after-own-teardown',false)}catch(e){report.fatal??={name:e.name,message:e.message};report.resourceUnqualified=true}
 const actual=report.cases.map(c=>c.id).sort(),expected=allSpecs.map(c=>c.id).sort();
 report.coverage={expectedCaseIDs:expected,actualCaseIDs:actual,exactCases:JSON.stringify(actual)===JSON.stringify(expected),exactSubchecks:report.cases.every(c=>JSON.stringify(c.subchecks.map(s=>s.id).sort())===JSON.stringify(allSpecs.find(s=>s.id===c.id).subchecks.slice().sort()))};
 report.counts={planned:allSpecs.length,cases:report.cases.length,pass:report.cases.filter(c=>c.status==='PASS').length,fail:report.cases.filter(c=>c.status==='FAIL').length,plannedSubchecks:allSpecs.reduce((n,s)=>n+s.subchecks.length,0),passedSubchecks:report.cases.flatMap(c=>c.subchecks).filter(s=>s.status==='PASS').length};
 report.finishedAt=new Date().toISOString();
 report.status=!report.fatal&&report.coverage.exactCases&&report.coverage.exactSubchecks&&report.counts.fail===0&&report.pageErrors.length===0&&report.consoleErrors.every(c=>c.expected)&&report.forbidden.length===0&&report.contexts.every(c=>c.closed)&&report.cleanup.every(c=>c.closed)?'PASS_FINITE_LOCAL_CONSUMERS':'FAIL_OR_INCOMPLETE';
 await save();console.log(JSON.stringify({output,status:report.status,counts:report.counts,coverage:report.coverage,cleanup:report.cleanup,fatal:report.fatal}));
}
if(report.status!=='PASS_FINITE_LOCAL_CONSUMERS')process.exitCode=1;