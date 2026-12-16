// Real delayed HTTP detail responses + production MessageEntry. No edit-submit or live host.
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';
import {verifyInputs} from '../scripts/prepare-inputs.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),out=process.env.AMPLIFIER_TEST_ARTIFACTS;if(!out)throw Error('Explicit output directory required');await mkdir(out,{recursive:true});
const hash=x=>createHash('sha256').update(x).digest('hex');const A='Original A — café é 東京\n> literal **source**\n'+'Synthetic retained detail; no user data. '.repeat(120),B='Original B kept',NEW='New source A\n'+'A newer synthetic detail revision. '.repeat(150);
assert.ok([...A].length>4096&&[...NEW].length>4096,'Detail fixtures must cross the producer text compaction threshold.');
const a=()=>({id:'message-a',role:'user',text:A}),b=()=>({id:'message-b',role:'user',text:B});
const cancelOnly=process.argv[2]==='--cancel-only';
assert.ok(process.argv.length===2||cancelOnly&&process.argv.length===3,'Expected only optional --cancel-only');
const report={scope:'Production MessageEntry with caller-style keyed lifecycle/global view patch and full inline text; synthetic producer only',mode:cancelOnly?'cancel-only':'inline-edit',startedAt:new Date().toISOString(),cases:[],pageErrors:[],refusedNetwork:[],forbiddenActions:[],requests:[]};
let vite,browser,page,context,held=[],current='boot',origin;
const clientPaths=new Set();
// Locked Vite's CSS modules import its dev client even with hmr:false.
// Suppress only that client's auto-connect; keep its CSS injection intact.
const viteClient='node_modules/vite/dist/client/client.mjs';
function withoutHmrTransport(code,id){
 if(id!==path.join(root,viteClient))return;
 const connect='transport.connect(createHMRHandler(handleMessage));';
 assert.equal(code.split(connect).length,2,'Review locked Vite client transport before running');
 report.viteClientTransportDisabled=true;
 return {code:code.replace(connect,''),map:null};
}
function json(res,body,status=200){res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body));}
function server(req,res,next){const url=new URL(req.url,'http://127.0.0.1');
 if(req.method!=='GET'||url.pathname.startsWith('/api/')&&url.pathname!=='/api/conversation/detail'){report.refusedNetwork.push({method:req.method,path:url.pathname});json(res,{error:'No host effects permitted'},403);return;}
 if(url.pathname==='/detail-fixture'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Detail ownership</title></head><body><div id="root"></div><script type="module" src="/tests/message-edit-detail-fixture.jsx"></script></body></html>');return;}
 if(url.pathname==='/api/conversation/detail'){
  const q=Object.fromEntries(url.searchParams);
  report.requests.push({case:current,query:q,arrivedAt:Date.now()});
  json(res,{error:'Unexpected message detail request'},403);
  return;
 }
 next();}
const field=()=>page.getByRole('textbox',{name:'Edit your message',exact:true});
const row=id=>page.locator(`[data-message-id="${id}"]`);
async function reset(config={}){await page.evaluate(config=>window.detailFixture.reset(config),{messages:[a(),b()],...config});await expect(field()).toHaveCount(0);await expect(row('message-a')).toBeVisible();}
async function snapshot(){return page.evaluate(()=>({viewCalls:window.detailFixture.calls.filter(row=>row.action==='view.update'),editors:[...document.querySelectorAll('textarea[aria-label="Edit your message"]')].map(n=>({value:n.value,messageId:n.closest('[data-message-id]')?.dataset.messageId,focused:document.activeElement===n})),focus:document.activeElement?.getAttribute('aria-label'),alerts:[...document.querySelectorAll('[role=alert]')].map(n=>n.textContent)}));}
async function check(id,fn){current=id;let result={id};try{result.observed=await fn();result.status=result.observed.gap?'GAP':'PASS'}catch(error){result.status='FAIL';result.failure=error.message;}result.snapshot=await snapshot();report.cases.push(result);console.log(JSON.stringify({id,status:result.status,gap:result.observed?.gap,failure:result.failure}));}
const outside=()=>page.getByRole('textbox',{name:'Outside draft',exact:true});
const editButton=id=>row(id).getByRole('button',{name:'Edit message',exact:true});
const forkOption=()=>page.getByRole('checkbox',{name:'Create a separate chat (fork)',exact:true});
const outsideDraft='  Unsent **synthetic** draft — e\u0301 東京  ',temporaryEdit='Local edit only — discard this';
const focusState=()=>page.evaluate(()=>{
 const node=document.activeElement,rect=node.getBoundingClientRect(),style=getComputedStyle(node);
 return {tag:node.tagName,label:node.getAttribute('aria-label')??(node.matches('button')?node.textContent.trim():null),
  message:node.closest('[data-message-id]')?.dataset.messageId??null,focusVisible:node.matches(':focus-visible'),
  outlineStyle:style.outlineStyle,outlineWidth:style.outlineWidth,outlineColor:style.outlineColor,
  hit:rect.width>0&&rect.height>0&&node.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2))};
});
async function visibleFocus(locator){
 await expect(locator).toBeFocused();
 const observed=await focusState();
 assert.ok(observed.focusVisible&&observed.hit&&observed.outlineStyle!=='none'&&parseFloat(observed.outlineWidth)>0,JSON.stringify(observed));
 return observed;
}
async function tabTo(locator){
 // Never move focus directly to the target under test.
 for(let i=0;i<20;i++){
  if(await locator.evaluate(el=>el===document.activeElement))return;
  await page.keyboard.press('Tab');
 }
 throw Error('Target not reached with Tab');
}
async function runCancellationCases(){
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  await page.setViewportSize(viewport);
  for(const {id,entry,cancel,retained,fork} of [
   {id:'inline-enter-cancel',entry:'Enter',cancel:'Enter',fork:true},
   {id:'inline-space-escape',entry:'Space',cancel:'Escape'},
   {id:'retained-enter-escape',entry:'Enter',cancel:'Escape',retained:true},
  ]){
   await check(`${viewport.width}-${id}`,async()=>{
    await reset();await outside().fill(outsideDraft);
    const messageId=retained?'message-a':'message-b',original=retained?A:B,edit=editButton(messageId);
    async function open(){
     await tabTo(edit);
     const trigger=await visibleFocus(edit);
     await page.keyboard.press(entry);
     await expect(field()).toHaveValue(original);
     return {trigger,editor:await visibleFocus(field())};
    }
    const opened=await open(),caption=row(messageId).locator('.a-message-editor .a-caption');
    await expect(caption).toHaveText('Continue in this chat, keeping its name, workspace and pin. Later messages leave the active conversation; saved event history and earlier tool effects remain.');
    const currentCopy=await caption.textContent();
    await expect(forkOption()).not.toBeChecked();
    await expect(row(messageId).getByRole('button',{name:'Save & regenerate',exact:true})).toBeVisible();
    await page.keyboard.insertText(temporaryEdit);
    await expect(field()).not.toHaveValue(original);
    assert.ok((await field().inputValue()).includes(temporaryEdit));
    let forkCopy=null,cancelControl=null;
    if(fork){
     await page.keyboard.press('Tab');
     await visibleFocus(forkOption());await page.keyboard.press('Space');
     await expect(forkOption()).toBeChecked();
     await expect(caption).toHaveText('Create and open a separate edited chat. This original chat and its pin stay unchanged.');
     forkCopy=await caption.textContent();
     await expect(row(messageId).getByRole('button',{name:'Create edited chat',exact:true})).toBeVisible();
     await page.keyboard.press('Tab');
     cancelControl=await visibleFocus(row(messageId).getByRole('button',{name:'Cancel',exact:true}));
    }
    await page.keyboard.press(cancel);
    await expect(field()).toHaveCount(0);
    await expect(edit).toBeVisible();
    const afterCancel=await focusState(),focusRestored=afterCancel.label==='Edit message'&&afterCancel.message===messageId&&afterCancel.focusVisible
     &&afterCancel.hit&&afterCancel.outlineStyle!=='none'&&parseFloat(afterCancel.outlineWidth)>0;
    assert.equal((await snapshot()).viewCalls.at(-1).args.patch.messageEdit,null);
    await expect(row(messageId)).toContainText(retained?'Original A':B);
    await expect(row(messageId)).not.toContainText(temporaryEdit);
    await expect(outside()).toHaveValue(outsideDraft);
    const reopened=await open();
    await expect(forkOption()).not.toBeChecked();
    await page.keyboard.press('Escape');
    await expect(field()).toHaveCount(0);
    await expect(outside()).toHaveValue(outsideDraft);
    return {viewport,opened,currentCopy,forkCopy,cancelControl,afterCancel,reopened,originalAndOutsideDraftPreserved:true,
     gap:focusRestored?null:'Cancellation did not restore visible keyboard focus to the same Edit trigger'};
   });
  }
  async function openInline(config){
   await reset(config);await outside().fill(outsideDraft);
   await tabTo(editButton('message-b'));await page.keyboard.press('Enter');await visibleFocus(field());
  }
  async function holdClose(){
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!!window.detailFixture.finishClose);
   await expect(field()).toBeVisible();
  }
  async function finishClose(config){
   await page.evaluate(config=>window.detailFixture.finishClose(config),config);
   await expect(field()).toHaveCount(0);
   await expect(outside()).toHaveValue(outsideDraft);
  }
  await check(`${viewport.width}-pointer-cancel-does-not-retarget`,async()=>{
   await openInline();
   await row('message-b').getByRole('button',{name:'Cancel',exact:true}).click();
   await expect(field()).toHaveCount(0);
   await expect(editButton('message-b')).toBeVisible();
   const afterCancel=await focusState();assert.equal(afterCancel.tag,'BODY');
   return {viewport,afterCancel};
  });
  await check(`${viewport.width}-closing-editor-preserves-newer-focus`,async()=>{
   await openInline({deferClose:true});await holdClose();
   await tabTo(outside());await visibleFocus(outside());
   await finishClose();
   return {viewport,afterCancel:await visibleFocus(outside())};
  });
  await check(`${viewport.width}-same-key-different-chat-does-not-retarget`,async()=>{
   await openInline({deferClose:true});await holdClose();
   await finishClose({sid:'chat-b',messages:[b()]});
   await expect(page.locator('main')).toHaveAttribute('data-sid','chat-b');
   await expect(editButton('message-b')).toBeVisible();
   const afterCancel=await focusState();assert.equal(afterCancel.tag,'BODY');
   return {viewport,afterCancel};
  });
  await check(`${viewport.width}-missing-opener-returns-to-same-message`,async()=>{
   await openInline({deferClose:true});await holdClose();
   await finishClose({messages:[a(),{...b(),displayOnly:true}]});
   await expect(editButton('message-b')).toHaveCount(0);
   const body=row('message-b').locator('.a-message-body');
   const afterCancel=await visibleFocus(body);assert.equal(afterCancel.message,'message-b');
   await page.keyboard.press('Tab');
   await expect(body).not.toHaveAttribute('tabindex',/.*/);
   return {viewport,afterCancel};
  });
 }
}
try{
 if(cancelOnly){
  const prepared=verifyInputs(root,path.join(root,'.build-inputs'));
  report.verifiedBuildInputs={source:prepared.source,inputs:prepared.inputs};
 }
 vite=await createServer({root,configFile:false,cacheDir:process.env.AMPLIFIER_TEST_CACHE||path.join(out,'cache'),server:{host:'127.0.0.1',port:0,hmr:false,ws:false},optimizeDeps:{include:['react','react-dom','react-dom/client','lucide-react']},plugins:[{name:'delayed-producer-detail',configureServer(s){s.middlewares.use(server)},transform:withoutHmrTransport}]});await vite.listen();origin=new URL(vite.resolvedUrls.local[0]).origin;
 const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
 browser=await chromium.launch({headless:true,executablePath,args:['--disable-dev-shm-usage']});
 report.browser={version:browser.version(),executable:executablePath??'Playwright locked headless shell'};
 context=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block'});
 await context.route('**/*',route=>{
  const request=route.request(),url=new URL(request.url());
  if(request.method()==='GET'&&(url.origin===origin||['data:','blob:'].includes(url.protocol))){
   if(url.origin===origin&&!url.pathname.startsWith('/api/'))clientPaths.add(url.pathname);
   return route.continue();
  }
  report.refusedNetwork.push({method:request.method(),origin:url.origin,path:url.pathname});return route.abort();
 });
 await context.routeWebSocket('**/*',socket=>{report.refusedNetwork.push({method:'WebSocket',origin:new URL(socket.url()).origin});return socket.close();});
 page=await context.newPage();page.setDefaultTimeout(2500);page.on('pageerror',e=>report.pageErrors.push(e.message));await page.goto(origin+'/detail-fixture');await page.waitForFunction(()=>window.detailFixture?.reset);
 if(cancelOnly)await runCancellationCases();
 else{
  await check('long-inline-positive',async()=>{await reset();await editButton('message-a').click();await expect(field()).toHaveValue(A);await expect(field()).toBeFocused();const calls=(await snapshot()).viewCalls;assert.equal(calls.length,1);assert.equal(calls[0].args.patch.messageEdit.text,A);return{exactOriginal:true,focused:true};});
  await check('narrow-current-keyboard-positive',async()=>{await page.setViewportSize({width:390,height:1000});await reset();await editButton('message-a').focus();await page.keyboard.press('Enter');await expect(field()).toHaveValue(A);await expect(field()).toBeFocused();await field().press('Escape');await expect(field()).toHaveCount(0);return{currentInlineAndCancelStillUsable:true,focused:true};});
 }
 report.pass=report.cases.filter(x=>x.status==='PASS').length;report.fail=report.cases.filter(x=>x.status==='FAIL').length;report.gaps=report.cases.filter(x=>x.status==='GAP').length;
 assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.refusedNetwork,[]);assert.equal(report.requests.length,0);
 if(report.fail||report.gaps)process.exitCode=1;
}catch(error){report.setupFailure=error.stack;process.exitCode=1;}
finally{
 for(const entry of held)if(!entry.res.destroyed)entry.res.destroy();
 if(page&&!page.isClosed())report.forbiddenActions=await page.evaluate(()=>window.detailFixture?.forbidden??[]).catch(error=>[error.message]);
 if(report.forbiddenActions.length)process.exitCode=1;
 report.cleanupErrors=[];
 for(const [owner,resource] of [['context',context],['browser',browser],['server',vite]]){
  try{await resource?.close();}catch(error){report.cleanupErrors.push({owner,error:error.message});process.exitCode=1;}
 }
 report.origin=origin;report.node=process.version;
 report.browserClosed=browser?!browser.isConnected():null;
 report.serverClosed=vite?.httpServer?!vite.httpServer.listening:null;
 report.finishedAt=new Date().toISOString();
 report.clientPaths=[...clientPaths].sort();
 const files=new Set(['package-lock.json','build-inputs.lock.json','scripts/prepare-inputs.mjs','tests/message-edit-detail-fixture.jsx','tests/message-edit-detail-browser.mjs',...report.clientPaths.filter(name=>name.startsWith('/src/')||name.startsWith('/.build-inputs/')).map(name=>name.slice(1))]);
 if(report.viteClientTransportDisabled)files.add(viteClient);
 report.sourceHashes=Object.fromEntries(await Promise.all([...files].sort().map(async name=>[name,hash(await readFile(path.join(root,name)))])));
 await writeFile(path.join(out,'result.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({pass:report.pass,fail:report.fail,gaps:report.gaps,setupFailure:report.setupFailure,pageErrors:report.pageErrors,browserClosed:report.browserClosed,serverClosed:report.serverClosed}));
}
