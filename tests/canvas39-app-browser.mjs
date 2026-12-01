import {createServer} from 'node:http';
import {chromium,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {cases,blockers,sourceCommit} from './canvas39-app-cases.mjs';
import {pngBase64,pngSha256} from './canvas39-app-records.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),out=process.env.AMPLIFIER_TEST_ARTIFACTS;
if(!out)throw Error('Explicit owned result directory required');
const selectedIds=process.env.CANVAS39_CASE_IDS?.split(',').filter(Boolean)||cases.map(c=>c.id);
assert.ok(selectedIds.length>0,'At least one frozen case must be selected before startup');
assert.equal(new Set(selectedIds).size,selectedIds.length,'Duplicate selected IDs');
for(const id of selectedIds)assert.ok(cases.some(c=>c.id===id),'Unknown selected case '+id);
const prepared=process.env.CANVAS39_PREPARED_DIR;
assert.ok(prepared,'Compile fixture separately before starting browser');
const manifest=JSON.parse(await readFile(path.join(prepared,'manifest.json'),'utf8'));
for(const[file,value]of Object.entries(manifest.sources))assert.equal(createHash('sha256').update(await readFile(path.isAbsolute(file)?file:path.join(root,file))).digest('hex'),typeof value==='string'?value:value.sha256,'Prepared source differs '+file);
for(const[file,hash]of Object.entries(manifest.files))assert.equal(createHash('sha256').update(await readFile(path.join(prepared,file.slice(1)))).digest('hex'),hash,'Prepared bytes differ '+file);
assert.ok(manifest.inputGraph?.modules>0,'Actual compiled input graph required');
const graphBytes=await readFile(path.join(prepared,manifest.inputGraph.file));
assert.equal(createHash('sha256').update(graphBytes).digest('hex'),manifest.inputGraph.sha256,'Prepared graph identity changed');
const actualGraph=JSON.parse(graphBytes);
for(const row of actualGraph.inputs)if(row.file)assert.equal(createHash('sha256').update(await readFile(row.file)).digest('hex'),row.sha256,'Compiled input changed '+row.file);
await mkdir(out,{recursive:true});
const hashes=Object.fromEntries(await Promise.all(['src/a2ui.jsx','src/canvas-app-viewer.jsx','src/inline-artifacts.jsx','src/outputs.jsx','src/writing-block.js','src/writing-blocks.js','tests/canvas39-app-cases.mjs','tests/canvas39-app-records.mjs','tests/canvas39-app-fixture.jsx','tests/canvas39-app-browser.mjs'].map(async file=>[file,createHash('sha256').update(await readFile(path.join(root,file))).digest('hex')])));
const report={sourceCommit,hashes,preparedManifest:manifest,cases:[],selectedIds,unselectedIds:cases.map(c=>c.id).filter(id=>!selectedIds.includes(id)),frozenCases:cases,blockers,pageErrors:[],deniedNetwork:[],http:[],closedNormally:false,harnessAdapters:['Static private fixture bundle; compiler exited before browser','Service-worker registration refusal with opaque-frame-safe init (no real service-worker test)']};
await writeFile(path.join(out,'frozen-before-execution.json'),JSON.stringify({sourceCommit,cases,blockers},null,2));
let server,browser,context,page;
const calls=()=>page.evaluate(()=>window.canvas39.calls);
const of=async name=>(await calls()).filter(c=>c.name===name);
const tick=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
async function screen(mode,options={}){
 await page.evaluate(({mode,options})=>{window.canvas39.refuseRead=null;window.canvas39.show(mode,options)},{mode,options});
 await tick();await expect(page.getByRole('textbox',{name:'Outside draft',exact:true})).toBeVisible();
}
async function key(control,key='Enter'){await expect(control).toBeVisible();await control.focus();await page.keyboard.press(key)}
async function tabTo(control){
 await page.getByRole('textbox',{name:'Outside draft',exact:true}).focus();
 for(let i=0;i<100;i++){await page.keyboard.press('Tab');if(await control.evaluate(n=>n===document.activeElement))return i+1}
 throw Error('Native Tab did not reach named control');
}
async function check(id,fn){
 assert.ok(cases.some(c=>c.id===id),'Unfrozen case '+id);
 if(!selectedIds.includes(id))return;
 const row={id};try{row.observed=await fn();row.status='PASS'}catch(e){row.status='FAIL';row.failure=e.message}finally{
  // Finish this component lifetime before clearing the next case's recorder.
  await page.evaluate(()=>window.canvas39.depart());await tick();
  await page.waitForFunction(()=>Object.keys(window.canvas39.leases).length===0);
  report.bodyRefusal=false;report.bodyKind='text';await page.locator('style[data-canvas39-treatment]').evaluateAll(rows=>rows.forEach(n=>n.remove()));await page.setViewportSize({width:1100,height:1000});
 }
 row.calls=await calls();report.cases.push(row);console.log(JSON.stringify({id,status:row.status,failure:row.failure}));
}
async function peer(data){
 await page.evaluate(data=>{
  const frame=document.querySelector('.a-canvas-app iframe'),snapshot=window.canvas39.replies.findLast(x=>x.snapshot);
  if(!snapshot)throw Error('No current channel snapshot');
  window.dispatchEvent(new MessageEvent('message',{source:frame.contentWindow,data:{type:'canvas-app',id:'app39',channel:snapshot.channel,revision:snapshot.snapshot.app.revision,stateRevision:snapshot.snapshot.app.stateRevision,editVersion:1,...data}}));
 },data);await tick();
}
async function app(options={}){
 await screen('app',options);
 // A local script-free same-origin peer. Test code records postMessage and
 // drives only schema-coherent synthetic protocol data; no SDK/runtime claim.
 await page.waitForFunction(()=>document.querySelector('.a-canvas-app iframe')?.contentDocument?.readyState==='complete');
 await page.evaluate(()=>{
  const frame=document.querySelector('.a-canvas-app iframe');
  frame.contentWindow.addEventListener('message',e=>window.canvas39.replies.push(e.data));
  window.dispatchEvent(new MessageEvent('message',{source:frame.contentWindow,data:{type:'canvas-app',id:'app39',op:'ready'}}));
 });
 await page.waitForFunction(()=>window.canvas39.replies.some(x=>x.snapshot));
 return page.evaluate(()=>window.canvas39.replies.find(x=>x.snapshot).channel);
}
const inspect=async()=>{await key(page.getByRole('button',{name:'Inspect outputs',exact:true}));await expect(page.getByRole('button',{name:'Read saved output: Saved a, version 1',exact:true})).toBeVisible()};
const read=async id=>{await key(page.getByRole('button',{name:`Read saved output: Saved ${id}, version 1`,exact:true}));await expect(page.getByLabel('Saved output detail',{exact:true})).toContainText('Saved '+id)};
const setOptions=patch=>page.evaluate(patch=>Object.assign(window.canvas39.options,patch),patch);
async function placement(options={}){await screen('placement',options);return page.locator('[data-artifact-id="placement39"]')}
async function geometry(control){
 await control.scrollIntoViewIfNeeded();
 return control.evaluate(n=>{
  const box=n.getBoundingClientRect(),style=getComputedStyle(n),walker=document.createTreeWalker(n,NodeFilter.SHOW_TEXT),textNodes=[];let node;
  while((node=walker.nextNode())){
   if(!node.textContent.trim())continue;
   const p=node.parentElement,s=getComputedStyle(p);
   let clip={left:0,top:0,right:innerWidth,bottom:innerHeight};
   for(let a=p;a;a=a.parentElement){const cs=getComputedStyle(a),r=a.getBoundingClientRect();if(/auto|scroll|hidden|clip/.test(cs.overflowX)){clip.left=Math.max(clip.left,r.left);clip.right=Math.min(clip.right,r.left+a.clientWidth)}if(/auto|scroll|hidden|clip/.test(cs.overflowY)){clip.top=Math.max(clip.top,r.top);clip.bottom=Math.min(clip.bottom,r.top+a.clientHeight)}}
   // Preserve every glyph and interior whitespace advance. Only a whitespace
   // run at a text-node/visual-line end is a non-painted trailing advance.
   const characters=[];let offset=0;
   for(const character of node.textContent){const end=offset+character.length,range=document.createRange();range.setStart(node,offset);range.setEnd(node,end);characters.push({character,offset,end,rects:[...range.getClientRects()].filter(r=>r.width&&r.height).map(r=>({left:r.left,top:r.top,right:r.right,bottom:r.bottom}))});offset=end}
   const rects=[],trailingWhitespace=[];
   for(let i=0;i<characters.length;i++){
    const item=characters[i],next=characters.slice(i+1).find(c=>!/\s/u.test(c.character)),white=/\s/u.test(item.character);
    for(const r of item.rects){
     const lineEnd=white&&(!next||!next.rects.some(nr=>Math.abs(nr.top-r.top)<1));
     if(lineEnd){trailingWhitespace.push({...r,text:item.character,offset:item.offset,reason:next?'visual-line-end':'text-node-end'});continue}
     const hit=document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2);rects.push({...r,unobscured:hit===n||n.contains(hit)});
    }
   }
   textNodes.push({text:node.textContent,glyphText:characters.filter(c=>!/\s/u.test(c.character)).map(c=>c.character).join(''),trailingWhitespace,font:parseFloat(s.fontSize),visible:s.display!=='none'&&s.visibility==='visible'&&s.opacity!=='0',clip,rects});
  }
  const rects=textNodes.flatMap(x=>x.rects);
  const owners=[];let clip={left:0,top:0,right:innerWidth,bottom:innerHeight};for(let p=n.parentElement;p;p=p.parentElement){const s=getComputedStyle(p),r=p.getBoundingClientRect();if(/auto|scroll|hidden|clip/.test(s.overflowY+s.overflowX)){owners.push({tag:p.tagName,cl:p.className,client:[p.clientWidth,p.clientHeight],scroll:[p.scrollWidth,p.scrollHeight],position:[p.scrollLeft,p.scrollTop]});if(/auto|scroll|hidden|clip/.test(s.overflowX)){clip.left=Math.max(clip.left,r.left);clip.right=Math.min(clip.right,r.left+p.clientWidth)}if(/auto|scroll|hidden|clip/.test(s.overflowY)){clip.top=Math.max(clip.top,r.top);clip.bottom=Math.min(clip.bottom,r.top+p.clientHeight)}}}
  const cx=Math.max(0,Math.min(innerWidth-1,box.left+box.width/2)),cy=Math.max(0,Math.min(innerHeight-1,box.top+box.height/2)),top=document.elementFromPoint(cx,cy);
  return {font:parseFloat(style.fontSize),lineHeight:style.lineHeight,letterSpacing:style.letterSpacing,box:{left:box.left,top:box.top,right:box.right,bottom:box.bottom,width:box.width,height:box.height},textNodes,rects,clip,owners,unobscured:top===n||n.contains(top),viewport:[innerWidth,innerHeight],fullText:n.textContent};
 });
}
async function measured(control){
 const value=await geometry(control);
 assert.ok(value.textNodes.length>0&&value.rects.length>0&&value.fullText.trim(),'Expected nonempty rendered label');
 assert.ok(value.box.width>0&&value.box.height>0&&value.unobscured,JSON.stringify(value));
 for(const text of value.textNodes){assert.ok(text.visible&&text.rects.length>0,JSON.stringify(text));for(const r of text.rects)assert.ok(r.unobscured&&r.left>=value.box.left-1&&r.right<=value.box.right+1&&r.top>=value.box.top-1&&r.bottom<=value.box.bottom+1&&r.left>=text.clip.left-1&&r.right<=text.clip.right+1&&r.top>=text.clip.top-1&&r.bottom<=text.clip.bottom+1,JSON.stringify(value))}
 return value;
}
try{
 server=createServer(async(req,res)=>{
  try{
  const u=new URL(req.url,'http://127.0.0.1');
  if(Object.hasOwn(manifest.files,u.pathname)){
   res.setHeader('Content-Type',u.pathname.endsWith('.css')?'text/css':u.pathname.endsWith('.js')?'text/javascript':'application/octet-stream');
   return res.end(await readFile(path.join(prepared,u.pathname.slice(1))));
  }
  if(u.pathname==='/canvas39'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">'+Object.keys(manifest.files).filter(file=>file.endsWith('.css')).map(file=>`<link rel="stylesheet" href="${file}">`).join('')+'</head><body style="margin:0"><div id="root"></div><script type="module" src="/fixture.js"></script></body></html>')}
  if(u.pathname==='/api/canvas/app39/app-host'){report.http.push({path:u.pathname,query:Object.fromEntries(u.searchParams)});res.setHeader('Content-Type','text/html');return res.end('<!doctype html><html><body><label>Peer private note<input aria-label="Peer private note" value="Keep picnic input"></label><p>Script-free local peer</p></body></html>')}
  if(u.pathname==='/api/canvas/placement39/document'){report.http.push({path:u.pathname,query:Object.fromEntries(u.searchParams)});res.setHeader('Content-Type','text/html');return res.end('<!doctype html><html><body><p>Script-free picnic document</p></body></html>')}
  if(u.pathname.startsWith('/api/canvas/views/')&&u.pathname.endsWith('/resource')){
   report.http.push({path:u.pathname,query:Object.fromEntries(u.searchParams)});
   if(report.bodyRefusal){res.writeHead(404,{'Content-Type':'application/json'});return res.end(JSON.stringify({error:'Synthetic exact saved body unavailable.'}))}
   const kind=report.bodyKind||'text';res.setHeader('Content-Type','application/json');
   return res.end(JSON.stringify({id:'placement39',title:'Same picnic title',sessionId:'canvas39-synthetic-chat',kind,content:kind==='image'?'/owned-image.png':kind==='html'?'<p>Script-free picnic document</p>':'Benign saved version one\n'+('Long Unicode café 東京 picnic text\n'.repeat(30))}));
  }
  if(u.pathname==='/owned-image.png'){res.setHeader('Content-Type','image/png');return res.end(Buffer.from(pngBase64,'base64'))}
  if(u.pathname.startsWith('/api/')){report.deniedNetwork.push(u.pathname);res.writeHead(403,{'Content-Type':'application/json'});return res.end(JSON.stringify({accepted:false,error:'No actual backend allowed'}))}
  res.writeHead(404);res.end('Unexpected private fixture path');
  }catch(error){res.writeHead(500);res.end(error.message);report.pageErrors.push({server:error.message})}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;report.origin=origin;
 browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--single-process','--no-zygote','--disable-dev-shm-usage','--disable-gpu']});
 context=await browser.newContext({viewport:{width:1100,height:1000}});
 // Playwright's built-in serviceWorkers:block init accesses navigator's
 // serviceWorker getter in opaque HTML frames and throws before product code.
 // Refuse registration explicitly instead; opaque frames already cannot use it.
 await context.addInitScript(()=>{
  window.canvas39WorkerAttempts=[];
  // Window.origin reflects the effective sandbox origin; location.origin
  // reflects the URL and is non-null even for an opaque same-URL frame.
  if(globalThis.origin!=='null'){
   const container=navigator.serviceWorker;if(container)Object.defineProperty(container,'register',{configurable:false,value:async(...args)=>{window.canvas39WorkerAttempts.push(String(args[0]));throw Error('Service workers forbidden by finite test harness')}});
  }
 });
 await context.routeWebSocket('**/*',ws=>{report.deniedNetwork.push({webSocket:ws.url()});ws.close()});
 page=await context.newPage();page.setDefaultTimeout(3000);
 page.on('pageerror',e=>report.pageErrors.push({message:e.message,stack:e.stack}));
 await context.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  let allowed=false;
  if(u.origin===origin&&req.method()==='GET'){
   const entries=[...u.searchParams],unique=new Set(entries.map(([k])=>k)).size===entries.length;
   if(u.pathname==='/api/canvas/app39/app-host'){
    const expected=await page.evaluate(()=>window.canvas39.expectedAppTarget);
    allowed=unique&&JSON.stringify(entries.sort())===JSON.stringify(Object.entries(expected).sort());
   }else if(/^\/api\/canvas\/views\/[^/]+\/resource$/.test(u.pathname)||u.pathname==='/api/canvas/placement39/document'){
    const q=Object.fromEntries(entries),expected=await page.evaluate(({viewId,document})=>{const v=window.canvas39.leases[viewId];return v?{viewId:v.viewId,resourceId:v.resourceId,resourceRevision:v.resourceRevision,generation:String(v.generation),...(document?{clientId:window.canvas39.clientId}:{})}:null},{viewId:q.viewId,document:u.pathname.endsWith('/document')});
    allowed=unique&&!!expected&&JSON.stringify(entries.sort())===JSON.stringify(Object.entries(expected).sort())&&(!u.pathname.endsWith('/resource')||u.pathname===`/api/canvas/views/${q.viewId}/resource`);
   }else allowed=['/canvas39','/owned-image.png','/favicon.ico'].includes(u.pathname)||Object.hasOwn(manifest.files,u.pathname);
  }else if(['data:','blob:'].includes(u.protocol))allowed=true;
  if(allowed)return route.continue();report.deniedNetwork.push({url:u.origin+u.pathname,method:req.method(),query:Object.fromEntries(u.searchParams)});return route.abort();
 });
 await page.goto(origin+'/canvas39',{waitUntil:'domcontentloaded',timeout:60000});await page.waitForFunction(()=>window.canvas39?.show);

 await check('V12-layout',async()=>{
  await screen('a2ui');const a=page.getByRole('button',{name:/Review picnic 1/});await key(a);await expect(a).toBeFocused();
  await page.evaluate(()=>window.canvas39.bump());await expect(page.getByRole('heading',{name:'Picnic revision 2',exact:true})).toBeVisible();assert.equal(await page.getByRole('button',{name:/Review picnic 1/}).count(),0);
  const b=page.getByRole('button',{name:/Review picnic 2/});await page.getByRole('textbox',{name:'Outside draft',exact:true}).focus();await page.keyboard.press('Tab');await expect(b).toBeFocused();await page.keyboard.press('Space');
  assert.deepEqual(await of('canvas.event'),[{name:'canvas.event',args:{surfaceId:'surface39-1',componentId:'button',name:'save-1'}},{name:'canvas.event',args:{surfaceId:'surface39-2',componentId:'button',name:'save-2'}}]);
  assert.equal(await page.locator('hr').count(),1);assert.equal(await page.locator('.a-canvas-card > .a-canvas-column > .a-canvas-row > button').count(),1);assert.equal(await page.locator('.a-canvas-column').evaluate(n=>n.firstElementChild.tagName),'HR');return{ax:await page.locator('[data-part=agent-surface]').ariaSnapshot(),exactSavedEvents:true};
 });
 await check('V13-status',async()=>{
  await app();await peer({op:'status',status:'error',message:'Synthetic rendering error'});await peer({op:'status',status:'error',message:'Synthetic rendering error'});
  await expect(page.getByRole('alert')).toContainText('Synthetic rendering error');assert.equal((await of('canvas.views.status')).length,1);
  assert.deepEqual((await of('canvas.views.status'))[0].args,{viewId:'app39-primary',resourceId:'app39',resourceRevision:'r1',generation:1,status:'error',message:'Synthetic rendering error'});
  await peer({op:'status',status:'ready',message:'Synthetic ready'});await expect(page.getByRole('alert')).toHaveCount(0);assert.deepEqual((await of('canvas.views.status')).map(x=>x.args),[['error','Synthetic rendering error'],['ready','Synthetic ready']].map(([status,message])=>({viewId:'app39-primary',resourceId:'app39',resourceRevision:'r1',generation:1,status,message})));return{readyExplicit:true,statuses:await of('canvas.views.status')};
 });
 await check('V13-channel',async()=>{
  await app();const old=await page.evaluate(()=>window.canvas39.replies.findLast(x=>x.snapshot));
  await page.evaluate(()=>window.canvas39.bump());await expect(page.locator('.a-canvas-app-bar')).toContainText('Revision 2');
  await page.waitForFunction(()=>document.querySelector('.a-canvas-app iframe')?.contentDocument?.readyState==='complete');
  await page.evaluate(old=>{const f=document.querySelector('.a-canvas-app iframe');f.contentWindow.addEventListener('message',e=>window.canvas39.replies.push(e.data));window.dispatchEvent(new MessageEvent('message',{source:f.contentWindow,data:{type:'canvas-app',id:'app39',op:'event',channel:old.channel,revision:1,stateRevision:0,requestId:'retired-event',args:{name:'save',payload:{}}}}));window.dispatchEvent(new MessageEvent('message',{source:f.contentWindow,data:{type:'canvas-app',id:'app39',op:'ready'}}))},old);
  await page.waitForFunction(()=>window.canvas39.replies.some(x=>x.snapshot?.app.revision===2));assert.equal((await of('canvas.apps.event')).length,0);
  const current=await page.evaluate(()=>window.canvas39.replies.findLast(x=>x.snapshot));assert.notEqual(current.channel,old.channel);return{retiredChannelIgnored:true,newRevision:2,wrapperLifecycle:'BLOCKED; synthetic ready only'};
 });
 for(const[id,unconfirmed]of[['V13-conflict',false],['V13-unknown',true]])await check(id,async()=>{
  const channel=await app({failure:'canvas.apps.state',unconfirmed,failureText:unconfirmed?'Synthetic save completion is unconfirmed.':'Synthetic state revision conflict.'});
  await page.frameLocator('.a-canvas-app iframe').getByRole('textbox',{name:'Peer private note'}).fill('Private picnic');
  await peer({op:'editing'});await peer({op:'state',requestId:'save39-'+id,args:{patch:{note:'Private picnic'}},commit:1});
  await expect(page.getByRole('status').filter({hasText:'Unsaved input'})).toBeVisible();await expect(page.getByRole('alert')).toContainText(unconfirmed?'unconfirmed':'conflict');
  const rows=await of('canvas.apps.state');assert.equal(rows.length,1);assert.deepEqual(rows[0].args,{patch:{note:'Private picnic'},id:'app39',sessionId:'canvas39-synthetic-chat',expectedRevision:1,expectedStateRevision:0});
  await expect(page.frameLocator('.a-canvas-app iframe').getByRole('textbox',{name:'Peer private note'})).toHaveValue('Private picnic');
  const errors=await page.evaluate(()=>window.canvas39.replies.filter(x=>x.error));assert.deepEqual(errors,[{type:'canvas-app-host',id:'app39',channel,requestId:'save39-'+id,error:unconfirmed?'Synthetic save completion is unconfirmed.':'Synthetic state revision conflict.'}]);return{oneIntent:true,dirtyRetained:true,peerError:errors[0]};
 });
 await check('V13-duplicate',async()=>{
  const channel=await app({hold:'canvas.apps.event'}),event={op:'event',requestId:'event39',args:{name:'save',payload:{note:'Picnic'}}};
  await peer(event);await peer(event);assert.equal((await of('canvas.apps.event')).length,1);
  await page.evaluate(()=>window.canvas39.release('canvas.apps.event'));await page.waitForFunction(()=>window.canvas39.replies.some(x=>x.requestId==='event39'));
  await peer(event);assert.equal((await of('canvas.apps.event')).length,1);
  const replies=await page.evaluate(()=>window.canvas39.replies.filter(x=>x.requestId==='event39'));assert.equal(replies.length,2);assert.deepEqual(replies[0],replies[1]);assert.equal(replies[0].type,'canvas-app-host');assert.equal(replies[0].id,'app39');assert.equal(replies[0].channel,channel);assert.equal(replies[0].snapshot.app.stateRevision,1);assert.deepEqual(await of('canvas.apps.event'),[{name:'canvas.apps.event',args:{name:'save',payload:{note:'Picnic'},id:'app39',sessionId:'canvas39-synthetic-chat',expectedRevision:1,expectedStateRevision:0},meta:{id:channel+':event39'}}]);return{oneDispatchTwoSameReplies:true};
 });
 await check('V13-edit-race',async()=>{
  await app({hold:'canvas.apps.state'});await peer({op:'editing',editVersion:1});await peer({op:'state',requestId:'commit1',args:{patch:{note:'one'}},commit:1});
  await peer({op:'editing',editVersion:2});await page.evaluate(()=>window.canvas39.release('canvas.apps.state'));await page.waitForFunction(()=>window.canvas39.replies.some(x=>x.requestId==='commit1'));
  await expect(page.getByRole('status').filter({hasText:'Unsaved input'})).toBeVisible();assert.equal((await of('canvas.views.dirty')).filter(x=>!x.args.dirty).length,0);
  await setOptions({hold:null});await peer({op:'state',requestId:'commit2',stateRevision:1,editVersion:2,args:{patch:{note:'two'}},commit:2});
  await expect(page.getByText('Unsaved input',{exact:true})).toHaveCount(0);assert.equal((await of('canvas.views.dirty')).filter(x=>!x.args.dirty).length,1);return{newerEditRetainedUntilExactCommit:true};
 });
 await check('V13-resolve-refused',async()=>{
  await app({proposal:true});await key(page.getByRole('button',{name:'Review appearance change',exact:true}));await expect(page.getByRole('region',{name:'Review requested appearance change'})).toContainText('--unused-canvas39');
  await key(page.getByRole('button',{name:'Approve appearance change',exact:true}));await expect(page.getByRole('alert')).toContainText('No appearance changed');
  await expect(page.getByRole('region',{name:'Review requested appearance change'})).toBeVisible();assert.deepEqual((await of('canvas.apps.resolve'))[0].args,{id:'app39',sessionId:'canvas39-synthetic-chat',expectedRevision:1,expectedStateRevision:0,requestId:'proposal-1',approve:true});
  await key(page.getByRole('button',{name:'Back',exact:true}),'Space');await expect(page.getByRole('button',{name:'Review appearance change',exact:true})).toBeFocused();return{noAppearanceEffect:true,refusedCurrentRequest:true};
 });
 for(const kind of ['image','text','html'])await check('V14-placement-'+kind,async()=>{
  report.bodyKind=kind;const card=await placement({kind});
  await key(card.getByRole('button',{name:'Preview in chat',exact:true}));await expect(card.getByRole('button',{name:'Hide preview',exact:true})).toHaveAttribute('aria-expanded','true');
  if(kind==='image')await expect.poll(()=>card.getByRole('img',{name:'Same picnic title',exact:true}).evaluate(n=>n.complete&&n.naturalWidth===2&&n.naturalHeight===2)).toBe(true);
  else if(kind==='text')await expect(card).toContainText('Benign saved version one');
  else await expect(card.frameLocator('iframe').getByText('Script-free picnic document',{exact:true})).toBeVisible();
  await key(card.locator('button.a-document-output-open'));await expect(card.getByRole('button',{name:'Preview in chat',exact:true})).toHaveAttribute('aria-expanded','false');
  const selections=await of('canvas.select');assert.deepEqual(selections.map(x=>x.args),['inline','canvas'].map(presentation=>({id:'placement39',version:1,messageId:'m39',sessionId:'canvas39-synthetic-chat',presentation})));
  const leases=await of('canvas.views.inline');assert.equal(leases.length,1);await page.waitForFunction(()=>window.canvas39.calls.some(c=>c.name==='canvas.views.release'));
  assert.deepEqual((await of('canvas.views.release')).map(x=>x.args),[{viewId:leases[0].args.previewId,resourceId:'placement39',resourceRevision:'r1',generation:1}]);return{kind,exactVersion:1,leaseReleased:true,zeroOtherTargetReset:true};
 });
 await check('V14-placement-app',async()=>{
  const card=await placement({kind:'canvas-app'});await expect(card.getByRole('button',{name:'Preview in chat',exact:true})).toHaveCount(0);
  await key(card.getByRole('button',{name:'Open Same picnic title in canvas',exact:true}));assert.deepEqual((await of('canvas.select')).map(x=>x.args),[{id:'placement39',version:1,messageId:'m39',sessionId:'canvas39-synthetic-chat',presentation:'canvas'}]);assert.equal((await of('canvas.views.inline')).length,0);return{inlineContractExcluded:true,exactCanvasIntent:true};
 });
 await check('V14-unavailable',async()=>{
  report.bodyKind='text';report.bodyRefusal=true;const card=await placement();await key(card.getByRole('button',{name:'Preview in chat',exact:true}));
  await expect(card.getByRole('status')).toContainText('Synthetic exact saved body unavailable');
  report.bodyRefusal=false;await key(card.getByRole('button',{name:'Try preview again',exact:true}));await expect(card).toContainText('Benign saved version one');
  const rows=await calls(),leases=rows.filter(x=>x.name==='canvas.views.inline');assert.equal(leases.length,2);assert.notEqual(leases[0].args.previewId,leases[1].args.previewId);
  const released=rows.findIndex(x=>x.name==='canvas.views.release');assert.ok(released>=0&&released<rows.findLastIndex(x=>x.name==='canvas.views.inline'));assert.deepEqual(rows[released].args,{viewId:leases[0].args.previewId,resourceId:'placement39',resourceRevision:'r1',generation:1});return{newUniqueLeaseAfterRelease:true};
 });
 await check('V14-removed',async()=>{
  const card=await placement({removed:true});await key(card.getByRole('button',{name:'Open Same picnic title in canvas',exact:true}));await expect(card.getByRole('status')).toContainText('exact saved version');
  assert.deepEqual((await of('canvas.select'))[0].args,{id:'placement39',version:1,messageId:'m39',sessionId:'canvas39-synthetic-chat',presentation:'canvas'});assert.equal((await of('canvas.select')).filter(x=>x.args.resetPreview).length,0);return{version1Retained:true};
 });
 for(const outside of [false,true])await check(outside?'V14-outside-focus':'V14-body-focus',async()=>{
  report.bodyKind='text';await placement({inline:true,question:true,hold:'canvas.select'});
  const card=page.getByRole('region',{name:'Same picnic title, text, version 1',exact:true}),toggle=card.getByRole('button',{name:'Hide preview: Same picnic title, version 1',exact:true});
  await expect(card).toContainText('Benign saved version one');await toggle.focus();await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!!window.canvas39.holds['canvas.select']);
  if(outside){await page.getByRole('textbox',{name:'Outside draft',exact:true}).fill('Keep deliberate outside picnic draft');await page.getByRole('textbox',{name:'Outside draft',exact:true}).focus()}
  else await page.evaluate(()=>document.activeElement.blur());
  await page.evaluate(()=>window.canvas39.release('canvas.select'));const saved=card.getByRole('button',{name:'Preview here: Same picnic title, version 1',exact:true});await expect(saved).toHaveAttribute('aria-expanded','false');
  await expect(outside?page.getByRole('textbox',{name:'Outside draft',exact:true}):saved).toBeFocused();if(outside)await expect(page.getByRole('textbox',{name:'Outside draft',exact:true})).toHaveValue('Keep deliberate outside picnic draft');assert.deepEqual((await of('canvas.select'))[0].args,{id:'placement39',version:1,questionId:'question39',questionContentRevision:'q-r3',sessionId:'canvas39-synthetic-chat',presentation:'saved'});return{outsideFocusPreserved:outside,bodyReturnsToggle:!outside};
 });
 await check('V14-dirty-keep',async()=>{
  const card=await placement({kind:'html',resetRequired:true});await key(card.getByRole('button',{name:'Open Same picnic title in canvas',exact:true}));await expect(card.getByRole('status')).toContainText('unfinished input');
  await key(card.getByRole('button',{name:'Keep current preview',exact:true}),'Space');await expect(card.getByRole('button',{name:'Preview in chat',exact:true})).toBeFocused();assert.equal((await of('canvas.select')).length,1);assert.equal((await of('canvas.select')).filter(x=>x.args.resetPreview).length,0);return{keepNoReset:true};
 });
 await check('V14-explicit-reset',async()=>{
  const card=await placement({kind:'html',resetRequired:true});await key(card.getByRole('button',{name:'Open Same picnic title in canvas',exact:true}));await expect(card.getByRole('status')).toContainText('unfinished input');
  await key(card.getByRole('button',{name:'Reset preview and open in Canvas',exact:true}),'Space');await expect(card.getByRole('status')).toHaveCount(0);
  const args={id:'placement39',version:1,messageId:'m39',sessionId:'canvas39-synthetic-chat',presentation:'canvas'};assert.deepEqual((await of('canvas.select')).map(x=>x.args),[args,{...args,resetPreview:true}]);assert.equal((await of('canvas.views.inline')).length,0);return{inertResetOnly:true,otherTargetUntouched:true};
 });
 await check('V15-empty',async()=>{
  await screen('outputs',{noSession:true});await expect(page.getByText('Choose a conversation to inspect its outputs.',{exact:true})).toBeVisible();assert.equal((await calls()).length,0);
  await screen('outputs',{disconnected:true});await expect(page.getByRole('status')).toContainText('Reconnecting');assert.equal((await calls()).length,0);
  await screen('outputs',{empty:true});await key(page.getByRole('button',{name:'Inspect outputs',exact:true}));await expect(page.getByRole('status')).toContainText('No linked outputs');
  await page.getByRole('checkbox',{name:'Include unlinked outputs',exact:true}).check();await expect(page.getByRole('status')).toContainText('No outputs in this conversation');return{noPrematureRead:true};
 });
 await check('V15-paging',async()=>{
  await screen('outputs');await inspect();await key(page.getByRole('button',{name:'More outputs',exact:true}));assert.equal((await of('outputs.list'))[1].args.offset,2);
  await read('a');await page.getByRole('textbox',{name:'Review note',exact:true}).fill('Keep private paged draft');await key(page.getByRole('button',{name:'Read more',exact:true}));await expect(page.getByLabel('Saved output detail',{exact:true})).toContainText('First a plus later Unicode café 東京');
  await key(page.getByRole('button',{name:'More review notes',exact:true}));await expect(page.getByLabel('Saved output detail',{exact:true})).toContainText('Later note');await expect(page.getByLabel('Saved output detail',{exact:true})).toContainText('First note');await expect(page.getByRole('textbox',{name:'Review note',exact:true})).toHaveValue('Keep private paged draft');assert.deepEqual((await of('outputs.read')).map(x=>x.args),[{sessionId:'canvas39-synthetic-chat',id:'a'},{sessionId:'canvas39-synthetic-chat',id:'a',offset:7},{sessionId:'canvas39-synthetic-chat',id:'a',commentOffset:1}]);
  await page.getByRole('checkbox',{name:'Include unlinked outputs',exact:true}).check();assert.deepEqual((await of('outputs.list')).at(-1).args,{sessionId:'canvas39-synthetic-chat',includeUnlinked:true,offset:0});return{offsets:await of('outputs.read'),draftRetained:true};
 });
 await check('V15-references',async()=>{
  await screen('outputs');await inspect();await key(page.getByRole('button',{name:'More outputs',exact:true}));await read('png');
  const detail=page.getByLabel('Saved output detail',{exact:true});await expect(detail.getByRole('link',{name:'Download exact version'})).toHaveAttribute('href','/owned-download/png');
  await key(detail.getByRole('button',{name:'View saved PNG',exact:true}));await expect(detail.getByRole('img',{name:'Saved output: Saved png'})).toBeVisible();assert.deepEqual((await of('outputs.image'))[0].args,{sessionId:'canvas39-synthetic-chat',id:'png',sha256:pngSha256});
  await expect.poll(()=>detail.getByRole('img').evaluate(n=>n.complete&&n.naturalWidth===2&&n.naturalHeight===2)).toBe(true);await expect(detail).toContainText('2 × 2');
  await key(detail.getByRole('button',{name:'Read prior version',exact:true}));await expect(detail).toContainText('Saved prior');
  await read('png');await key(detail.getByRole('button',{name:'Read evidence evidence',exact:true}));await expect(detail).toContainText('Saved evidence');
  await read('external');await expect(detail).toContainText('remote contents were not fetched');const link=detail.getByRole('link',{name:'Open external reference'});await expect(link).toHaveAttribute('href','https://example.invalid/synthetic');await expect(link).toHaveAttribute('target','_blank');await expect(link).toHaveAttribute('rel','noopener noreferrer');return{exactMetadataOnly:true,noExternalRequest:true};
 });
 await check('V15-links',async()=>{
  await screen('outputs');await inspect();await page.getByRole('checkbox',{name:'Include unlinked outputs',exact:true}).check();
  await key(page.getByRole('button',{name:'Unlink Saved a, version 1',exact:true}));await expect(page.getByRole('button',{name:'Restore link Saved a, version 1',exact:true})).toBeVisible();
  await key(page.getByRole('button',{name:'Restore link Saved a, version 1',exact:true}));await expect(page.getByRole('button',{name:'Unlink Saved a, version 1',exact:true})).toBeVisible();
  assert.equal((await of('outputs.unlink'))[0].args.expectedRevision,1);assert.equal((await of('outputs.relink'))[0].args.expectedRevision,2);
  await read('a');await page.getByRole('textbox',{name:'Review note',exact:true}).fill('Keep stale note');await setOptions({stale:true});await key(page.getByRole('button',{name:'Unlink Saved a, version 1',exact:true}));await expect(page.getByRole('alert')).toContainText('stale output revision');await expect(page.getByRole('textbox',{name:'Review note',exact:true})).toHaveValue('Keep stale note');return{CAS:[1,2,3],staleDraftRetained:true};
 });
 for(const kind of ['file','dataset','canvas','pull_request','external_document'])await check('V15-attach-'+kind,async()=>{
  await screen('outputs');await page.getByLabel('Output type',{exact:true}).selectOption(kind);await page.getByLabel('Output title',{exact:true}).fill('Picnic '+kind);
  const location=kind==='canvas'?'canvas39-saved':['file','dataset'].includes(kind)?'picnic.txt':'https://example.invalid/picnic';
  await page.getByLabel(kind==='canvas'?'Saved canvas ID':['file','dataset'].includes(kind)?'File in this workspace':'External URL',{exact:true}).fill(location);
  if(['pull_request','external_document'].includes(kind))await page.getByLabel('Version reference (optional)',{exact:true}).fill('r39');
  await key(page.getByRole('button',{name:'Attach output',exact:true}));await expect(page.getByLabel('Saved output detail',{exact:true})).toContainText('Picnic '+kind);
  assert.deepEqual((await of('outputs.attach'))[0].args,{sessionId:'canvas39-synthetic-chat',kind,title:'Picnic '+kind,...(kind==='canvas'?{canvasId:location}:['file','dataset'].includes(kind)?{path:location}:{url:location,version:'r39'})});return{inertOnly:true};
 });
 for(const variant of ['document','email','chat_message','social_post','standard'])await check('V15-write-'+variant,async()=>{
  await screen('outputs');await page.getByLabel('Writing type',{exact:true}).selectOption(variant);await page.getByLabel('Output title',{exact:true}).fill('Café 東京 '+variant);await page.getByLabel('Writing content',{exact:true}).fill('Private picnic 🙂\nSecond line');
  await key(page.getByRole('button',{name:'Save writing version',exact:true}));await expect(page.getByLabel('Saved output detail',{exact:true})).toContainText('Private picnic');
  assert.deepEqual((await of('outputs.write'))[0].args,{sessionId:'canvas39-synthetic-chat',title:'Café 東京 '+variant,content:'Private picnic 🙂\nSecond line',variant});return{noSend:true};
 });
 await check('V15-new-version',async()=>{
  await screen('outputs');await inspect();await read('a');await key(page.getByRole('button',{name:'Edit as a new version',exact:true}));
  await expect(page.getByLabel('Writing content',{exact:true})).toHaveValue('First a plus later Unicode café 東京');await page.getByLabel('Writing content',{exact:true}).fill('New immutable picnic');await key(page.getByRole('button',{name:'Save writing version',exact:true}));
  assert.equal((await of('outputs.write'))[0].args.parentId,'a');assert.equal(await page.evaluate(()=>window.canvas39.records.a.text),'First a');await expect(page.getByLabel('Saved output detail',{exact:true})).toContainText('New immutable picnic');return{priorUnchanged:true};
 });
 for(const mode of ['unstaged','staged','branch'])await check('V15-git-'+mode,async()=>{
  await screen('outputs');await page.getByLabel('Changes to inspect',{exact:true}).selectOption(mode);await page.getByLabel('Relative file path (optional)',{exact:true}).fill('picnic.txt');
  if(mode==='branch')await page.getByLabel('Existing base revision',{exact:true}).fill('accepted-base39');
  await key(page.getByRole('button',{name:'Save review snapshot',exact:true}));assert.deepEqual((await of('outputs.review'))[0].args,{sessionId:'canvas39-synthetic-chat',mode,...(mode==='branch'?{base:'accepted-base39'}:{}),path:'picnic.txt'});return{noGitMutation:true};
 });
 await check('V15-comment',async()=>{
  await screen('outputs');await inspect();await read('b');
  for(const side of ['left','right']){
   await page.getByRole('textbox',{name:'Review note',exact:true}).fill('Picnic '+side);await page.getByLabel('Diff file (optional)',{exact:true}).fill('picnic.txt');await page.getByLabel('Displayed line (optional)',{exact:true}).fill('2');await page.getByLabel('Diff side',{exact:true}).selectOption(side);
   await key(page.getByRole('button',{name:'Save local review note',exact:true}));await expect(page.getByRole('status')).toContainText('Nothing was posted remotely');
  }
  assert.deepEqual((await of('outputs.comment')).map(x=>x.args),['left','right'].map(side=>({sessionId:'canvas39-synthetic-chat',id:'b',body:'Picnic '+side,path:'picnic.txt',side,line:2})));return{bothSides:true,localOnly:true};
 });
 await check('V15-private-draft',async()=>{
  await screen('outputs');await inspect();await read('b');await page.getByRole('textbox',{name:'Review note',exact:true}).fill('Private B');await page.getByLabel('Diff file (optional)',{exact:true}).fill('picnic.txt');await page.getByLabel('Displayed line (optional)',{exact:true}).fill('4');await page.getByLabel('Diff side',{exact:true}).selectOption('left');
  await read('a');await page.getByRole('textbox',{name:'Review note',exact:true}).fill('Private A');await read('b');await expect(page.getByRole('textbox',{name:'Review note',exact:true})).toHaveValue('Private B');await expect(page.getByLabel('Displayed line (optional)',{exact:true})).toHaveValue('4');await expect(page.getByLabel('Diff side',{exact:true})).toHaveValue('left');
  await page.evaluate(()=>window.canvas39.refuseRead='a');await key(page.getByRole('button',{name:'Read saved output: Saved a, version 1',exact:true}));await expect(page.getByRole('alert')).toContainText('expired');await expect(page.getByRole('textbox',{name:'Review note',exact:true})).toHaveValue('Private B');
  await setOptions({failure:'outputs.comment'});await key(page.getByRole('button',{name:'Save local review note',exact:true}));await expect(page.getByRole('textbox',{name:'Review note',exact:true})).toHaveValue('Private B');return{perOutputDrafts:true,failedReadSaveRetain:true};
 });
 await check('V15-boundaries',async()=>{
  await screen('outputs');await expect(page.getByRole('button',{name:'Attach output',exact:true})).toBeDisabled();await expect(page.getByRole('button',{name:'Save writing version',exact:true})).toBeDisabled();
  assert.equal(await page.getByLabel('Output title',{exact:true}).getAttribute('maxlength'),'200');assert.equal(await page.getByLabel('Writing content',{exact:true}).getAttribute('maxlength'),'100000');
  await page.getByLabel('Output title',{exact:true}).fill('x'.repeat(201));assert.equal((await page.getByLabel('Output title',{exact:true}).inputValue()).length,200);await page.getByLabel('Writing content',{exact:true}).fill('x'.repeat(100001));assert.equal((await page.getByLabel('Writing content',{exact:true}).inputValue()).length,100000);await page.getByLabel('Writing content',{exact:true}).fill('   ');await expect(page.getByRole('button',{name:'Save writing version',exact:true})).toBeDisabled();
  await page.getByLabel('Output type',{exact:true}).selectOption('external_document');await page.getByLabel('Output title',{exact:true}).fill('Café 東京');await page.getByLabel('External URL',{exact:true}).fill('javascript:synthetic-refused');
  await setOptions({failure:'outputs.attach',failureText:'Synthetic host rejects unsafe external URL.'});await key(page.getByRole('button',{name:'Attach output',exact:true}));await expect(page.getByRole('alert')).toContainText('unsafe external URL');await expect(page.getByLabel('External URL',{exact:true})).toHaveValue('javascript:synthetic-refused');assert.equal((await of('outputs.attach')).length,1);return{producerRejectionInert:true,noFalseSuccess:true};
 });
 for(const variant of ['document','email','chat_message','social_post','standard'])await check('V15-writing-block-'+variant,async()=>{
   await screen('writing',{variant});await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('Synthetic denied clipboard')}}}));
   await key(page.getByRole('button',{name:'Edit copy',exact:true}));await page.getByRole('textbox',{name:'Edit writing copy',exact:true}).fill('Private '+variant);await key(page.getByRole('button',{name:'Preview copy',exact:true}));await expect(page.getByRole('region',{name:'Reusable writing',exact:true})).toContainText('Private '+variant);
   await key(page.getByRole('button',{name:'Copy writing',exact:true}));await expect(page.getByRole('status')).toContainText('Select the text to copy it');
   await key(page.getByRole('button',{name:'Save writing version',exact:true}));await expect(page.getByRole('status')).toContainText('Saved a writing version');await key(page.getByRole('button',{name:'Save writing version',exact:true}));const rows=await of('outputs.write'),expected={sessionId:'canvas39-synthetic-chat',messageId:'m39',title:'Picnic invitation',subject:'Picnic invitation',variant,content:'Private '+variant};assert.deepEqual(rows.map(x=>x.args),[expected,{...expected,parentId:'new-1'}]);
  return{variant,clipboardSyntheticOnly:true,immutableParentBinding:true};
 });
 for(const mode of ['a2ui','app','placement','outputs'])for(const width of [320,390,1100])for(const detail of ['standard','minimal'])await check('UX-'+mode+'-'+width+'-'+detail,async()=>{
   await page.setViewportSize({width,height:900});
   const options={detail,...(mode==='app'?{proposal:true}:{})};
   await screen(mode,options);
   const control=mode==='a2ui'?page.getByRole('button',{name:/Review picnic 1/}):mode==='app'?page.getByRole('button',{name:'Review appearance change',exact:true}):mode==='placement'?page.getByRole('button',{name:'Preview in chat',exact:true}):page.getByRole('button',{name:'Inspect outputs',exact:true});
   const untreated=await geometry(control);
   // Matched untreated baseline then REMOUNT after installing text treatment:
   // inherited and fixed-size critical controls are doubled, never shrunk.
   const treatment=await page.addStyleTag({content:'#amp-one{--a-text-base:28px;--a-text-sm:24px;font-size:28px!important} #amp-one :is(button,input,select,textarea,p,label,summary){font-size:28px!important;line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}'});
   await treatment.evaluate(n=>n.dataset.canvas39Treatment='true');
   await screen(mode,options);const treated=await measured(control);
   assert.ok(treated.font>=untreated.font*1.9,JSON.stringify({untreated,treated}));
   assert.equal(treated.fullText,untreated.fullText);assert.equal(treated.textNodes.length,untreated.textNodes.length);treated.textNodes.forEach((t,i)=>assert.ok(t.font>=untreated.textNodes[i].font*1.9,JSON.stringify({untreated,treated})));
   const tabSteps=await tabTo(control);await page.keyboard.press('Enter');const revealed=[];
   if(mode==='app'){await expect(page.getByRole('region',{name:'Review requested appearance change'})).toBeVisible();revealed.push(await measured(page.getByRole('button',{name:'Approve appearance change',exact:true})),await measured(page.getByRole('button',{name:'Back',exact:true})));await key(page.getByRole('button',{name:'Back',exact:true}),'Space');await expect(control).toBeFocused()}
   if(mode==='outputs'){const readButton=page.getByRole('button',{name:'Read saved output: Saved a, version 1',exact:true});await expect(readButton).toBeVisible();revealed.push(await measured(readButton));await read('a');await page.getByRole('textbox',{name:'Review note',exact:true}).fill('Keep UX draft');revealed.push(await measured(page.getByRole('button',{name:'Read more',exact:true})),await measured(page.getByRole('button',{name:'Save local review note',exact:true})));await key(page.getByRole('button',{name:'Read more',exact:true}));await expect(page.getByRole('textbox',{name:'Review note',exact:true})).toHaveValue('Keep UX draft')}
   if(mode==='placement'){const hide=page.getByRole('button',{name:'Hide preview',exact:true});await expect(hide).toBeVisible();revealed.push(await measured(hide));await key(hide,'Space');await expect(control).toBeFocused()}
   return{width,detail,untreated,treated,revealed,tabSteps,calls:await calls(),scope:'Component shell only; actual host detail projection/native AT remain BLOCKED'};
 });
 report.pass=report.cases.filter(x=>x.status==='PASS').length;report.fail=report.cases.filter(x=>x.status==='FAIL').length;
 report.workerRegistrationAttempts=await page.evaluate(()=>window.canvas39WorkerAttempts);assert.deepEqual(report.workerRegistrationAttempts,[]);
 assert.deepEqual(report.cases.map(x=>x.id).sort(),[...selectedIds].sort(),'Every selected frozen case must execute exactly once; unselected are not passes');
 if(report.fail||report.pageErrors.length||report.deniedNetwork.length)process.exitCode=1;
}finally{
 await browser?.close();if(server)await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));report.closedNormally=true;
 await writeFile(path.join(out,'result.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({pass:report.pass,fail:report.fail,pageErrors:report.pageErrors,deniedNetwork:report.deniedNetwork,closedNormally:report.closedNormally}));
}