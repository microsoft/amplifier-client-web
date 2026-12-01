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
const reference=(sid,id,text)=>({sessionId:sid,part:'messages',id,field:'text',digest:hash(text),length:[...text].length});
const a=()=>({id:'message-a',role:'user',text:A.slice(0,4096),textDetail:reference('chat-a','message-a',A)}),b=()=>({id:'message-b',role:'user',text:B});
const cancelOnly=process.argv[2]==='--cancel-only';
assert.ok(process.argv.length===2||cancelOnly&&process.argv.length===3,'Expected only optional --cancel-only');
const report={scope:'Production MessageEntry with caller-style keyed lifecycle/global view patch and real HTTP detail read; synthetic producer only',mode:cancelOnly?'cancel-only':'detail-ownership',startedAt:new Date().toISOString(),cases:[],pageErrors:[],refusedNetwork:[],forbiddenActions:[],requests:[]};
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
  const q=Object.fromEntries(url.searchParams),item={case:current,query:q,arrivedAt:Date.now(),closed:false,responded:false};report.requests.push(item);
  const text=q.digest===hash(NEW)?NEW:A;
  try{
   const candidates=cancelOnly?[reference('chat-a','message-a',A)]:['chat-a','chat-b'].flatMap(sid=>[A,NEW].map(text=>reference(sid,'message-a',text)));
   assert.equal([...url.searchParams].length,Object.keys(q).length,'no duplicate keys');
   assert.ok((cancelOnly?['0']:['0','9']).includes(q.offset),'exact allowed offset');
   const {offset,...actual}=q;
   assert.ok(candidates.some(ref=>Object.keys(actual).length===Object.keys(ref).length&&Object.entries(ref).every(([key,value])=>actual[key]===String(value))),'exact synthetic detail reference');
  }catch(error){json(res,{error:'Invalid synthetic producer reference'},400);item.schemaError=error.message;return;}
  req.on('close',()=>item.closed=true);held.push({item,res,text,release({fail=false,malformed=false,paged=false}={}){item.responded=true;item.respondedAt=Date.now();if(res.destroyed){item.abortedBeforeResponse=true;return;}if(fail){json(res,{error:'Synthetic read refusal'},409);return;}if(malformed){json(res,{nextOffset:null,total:[...text].length});return;}const chars=[...text],offset=Number(q.offset);json(res,{value:(paged&&offset===0?chars.slice(0,9):chars.slice(offset)).join(''),total:chars.length,nextOffset:paged&&offset===0?9:null});}});return;
 }
 next();}
const field=()=>page.getByRole('textbox',{name:'Edit your message',exact:true});
const row=id=>page.locator(`[data-message-id="${id}"]`);
async function reset(config={}){held=[];await page.evaluate(config=>window.detailFixture.reset(config),{messages:[a(),b()],...config});await expect(field()).toHaveCount(0);await expect(row('message-a')).toBeVisible();}
async function begin(){await row('message-a').getByRole('button',{name:'Edit message',exact:true}).click();await expect.poll(()=>held.length).toBe(1);return held.shift();}
async function settle(read,options={}){read.release(options);await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));await page.waitForTimeout(30);}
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
     if(retained){
      await expect.poll(()=>held.length).toBe(1);
      await expect(field()).toHaveCount(0);
      await settle(held.shift());
     }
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
  await check(`${viewport.width}-delayed-read-preserves-newer-focus`,async()=>{
   await reset();await outside().fill(outsideDraft);
   const edit=editButton('message-a');
   await tabTo(edit);await visibleFocus(edit);await page.keyboard.press('Enter');
   await expect.poll(()=>held.length).toBe(1);
   // Start a real keyboard move to the unrelated draft before releasing the response.
   await tabTo(outside());
   await visibleFocus(outside());
   await page.keyboard.insertText('newer ');
   const newer=await outside().inputValue();
   assert.notEqual(newer,outsideDraft);
   const read=held.shift();
   const response=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/conversation/detail');
   await settle(read);assert.equal(await (await response).finished(),null);
   await expect(edit).toBeEnabled();await expect(field()).toHaveCount(0);
   await expect(outside()).toHaveValue(newer);
   assert.equal((await snapshot()).viewCalls.length,0);
   return {viewport,afterRead:await visibleFocus(outside()),newerOutsideDraftPreserved:true};
  });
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
 await check('current-paged-positive',async()=>{await reset();const read=await begin();await settle(read,{paged:true});await expect.poll(()=>held.length).toBe(1);await settle(held.shift());await expect(field()).toHaveValue(A);await expect(field()).toBeFocused();const calls=(await snapshot()).viewCalls;assert.equal(calls.length,1);assert.equal(calls[0].args.patch.messageEdit.text,A);return{exactOriginal:true,pages:2,focused:true};});
 await check('outside-focus-during-current-read',async()=>{await reset();const read=await begin();const outside=page.getByRole('textbox',{name:'Outside draft',exact:true});await outside.fill('New outside draft stays focused');await settle(read);await expect(field()).toHaveCount(0);await expect(outside).toHaveValue('New outside draft stays focused');await expect(outside).toBeFocused();assert.equal((await snapshot()).viewCalls.length,0);return{newOutsideFocusPreserved:true};});
 await check('newer-B-editor-and-outside-focus',async()=>{await reset();const old=await begin();await row('message-b').getByRole('button',{name:'Edit message',exact:true}).click();await expect(field()).toHaveValue(B);await field().fill('Newer B local draft');await page.getByRole('textbox',{name:'Outside draft',exact:true}).focus();const count=(await snapshot()).viewCalls.length;await settle(old);await expect(field()).toHaveValue('Newer B local draft');await expect(page.getByRole('textbox',{name:'Outside draft',exact:true})).toBeFocused();assert.equal((await snapshot()).viewCalls.length,count);return{newerDraftAndFocusPreserved:true};});
 await check('newer-editor-cancel-ABA',async()=>{await reset();const old=await begin();await row('message-b').getByRole('button',{name:'Edit message',exact:true}).click();await expect(field()).toHaveValue(B);await page.getByRole('button',{name:'Cancel',exact:true}).click();await expect(field()).toHaveCount(0);await settle(old);await expect(field()).toHaveCount(0);return{closedAfterNewerIntent:true};});
 await check('unmount-session-A-B-and-newer-draft',async()=>{await reset();const old=await begin();await page.evaluate(message=>window.detailFixture.show({sid:'chat-b',messages:[message]}),b());await expect(row('message-a')).toHaveCount(0);await row('message-b').getByRole('button',{name:'Edit message',exact:true}).click();await expect(field()).toHaveValue(B);await field().fill('B survives departed A');const count=(await snapshot()).viewCalls.length;await settle(old);await expect(field()).toHaveValue('B survives departed A');assert.equal((await snapshot()).viewCalls.length,count);return{departedCallbackNoPatch:true};});
 await check('unmount-and-return-A-ABA',async()=>{await reset();const old=await begin();await page.evaluate(()=>window.detailFixture.show({sid:'chat-b',messages:[]}));await expect(row('message-a')).toHaveCount(0);await page.evaluate(messages=>window.detailFixture.show({sid:'chat-a',messages}),[a(),b()]);await expect(row('message-a')).toBeVisible();await page.getByRole('textbox',{name:'Outside draft',exact:true}).focus();await settle(old);await expect(field()).toHaveCount(0);await expect(page.getByRole('textbox',{name:'Outside draft',exact:true})).toBeFocused();return{newMountNotOwnedByOldRead:true};});
 await check('same-message-detail-revision-change',async()=>{await reset();const old=await begin();await page.evaluate(messages=>window.detailFixture.update({messages}),[{...a(),text:'New bounded A',textDetail:reference('chat-a','message-a',NEW)},b()]);await expect(row('message-a')).toContainText('New bounded A');await settle(old);await expect(field()).toHaveCount(0);return{oldReferenceCannotEditNewSource:true};});
 await check('host-identity-A-B-A',async()=>{await reset();const old=await begin();await page.evaluate(()=>window.detailFixture.update({host:'host-b'}));await expect(page.locator('main')).toHaveAttribute('data-host','host-b');await page.evaluate(()=>window.detailFixture.update({host:'host-a'}));await expect(page.locator('main')).toHaveAttribute('data-host','host-a');await settle(old);await expect(field()).toHaveCount(0);return{ABAHostNotSameReadOwner:true};});
 await check('same-key-session-A-B-A',async()=>{await reset();const old=await begin();await page.evaluate(message=>window.detailFixture.show({sid:'chat-b',messages:[message]}),{...a(),textDetail:reference('chat-b','message-a',A)});await expect(page.locator('main')).toHaveAttribute('data-sid','chat-b');await page.evaluate(message=>window.detailFixture.show({sid:'chat-a',messages:[message]}),a());await expect(page.locator('main')).toHaveAttribute('data-sid','chat-a');await settle(old);await expect(field()).toHaveCount(0);assert.equal((await snapshot()).viewCalls.length,0);return{sameMessageKeyDoesNotRestoreOldSessionOwner:true};});
 await check('became-readonly-while-pending',async()=>{await reset();const old=await begin();await page.evaluate(()=>window.detailFixture.update({session:{historyReadOnlyReason:'Synthetic retained read-only history'}}));await expect(row('message-a').getByRole('button',{name:'Edit message',exact:true})).toBeDisabled();await settle(old);await expect(field()).toHaveCount(0);return{noEditAfterEligibilityLost:true};});
 await check('retired-read-cannot-unlock-replacement',async()=>{await reset();const old=await begin();await page.evaluate(()=>window.detailFixture.update({session:{historyReadOnlyReason:'Synthetic temporary read-only'}}));await expect(row('message-a').getByRole('button',{name:'Edit message',exact:true})).toBeDisabled();await page.evaluate(()=>window.detailFixture.update({session:{}}));await expect(row('message-a').getByRole('button',{name:'Edit message',exact:true})).toBeEnabled();const replacement=await begin();await settle(old,{fail:true});await expect(row('message-a').getByRole('button',{name:'Edit message',exact:true})).toBeDisabled();await expect(row('message-a').getByRole('alert')).toHaveCount(0);await expect(field()).toHaveCount(0);await settle(replacement);await expect(field()).toHaveValue(A);assert.equal((await snapshot()).viewCalls.length,1);return{oldFailureAndFinallyCannotTouchReplacement:true};});
 await check('current-refusal-and-malformed-no-empty-editor',async()=>{for(const options of [{fail:true},{malformed:true}]){await reset();const read=await begin();await settle(read,options);await expect(row('message-a').getByRole('alert')).toContainText(options.fail?'Synthetic read refusal':'could not finish');await expect(field()).toHaveCount(0);assert.equal((await snapshot()).viewCalls.length,0);}return{errorsVisibleNoOpeningPatch:true};});
 await check('late-error-does-not-contaminate-new-editor',async()=>{await reset();const old=await begin();await row('message-b').getByRole('button',{name:'Edit message',exact:true}).click();await expect(field()).toHaveValue(B);await settle(old,{fail:true});await expect(row('message-a').getByRole('alert')).toHaveCount(0);await expect(field()).toHaveValue(B);return{staleErrorSuppressed:true};});
 await check('narrow-current-keyboard-positive',async()=>{await page.setViewportSize({width:390,height:1000});await reset();await row('message-a').getByRole('button',{name:'Edit message',exact:true}).focus();await page.keyboard.press('Enter');await expect.poll(()=>held.length).toBe(1);await settle(held.shift());await expect(field()).toHaveValue(A);await expect(field()).toBeFocused();await field().press('Escape');await expect(field()).toHaveCount(0);return{currentReadAndCancelStillUsable:true,focused:true};});
 }
 report.pass=report.cases.filter(x=>x.status==='PASS').length;report.fail=report.cases.filter(x=>x.status==='FAIL').length;report.gaps=report.cases.filter(x=>x.status==='GAP').length;
 assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.refusedNetwork,[]);assert.ok(report.requests.every(x=>!x.schemaError));
 if(cancelOnly)assert.equal(report.requests.length,6,'Two retained opens and one superseded read per viewport');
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
