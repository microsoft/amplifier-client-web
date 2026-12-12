// AMPLIFIER_TEST_ARTIFACTS=output/delivery-focus node tests/check-delivery-focus-browser.mjs --build
// The exact pinned parent can instead be measured with --baseline.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,expect} from '@playwright/test';
import {buildIdentity} from '../scripts/build-identity.mjs';
import {startClientArtifactFixture} from './client-artifact-fixture.mjs';
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),dist=join(root,'dist');
const output=process.env.AMPLIFIER_TEST_ARTIFACTS,baseline=process.argv.includes('--baseline');
assert.ok(output,'Set AMPLIFIER_TEST_ARTIFACTS to an owned directory');
if(process.argv.includes('--build'))execFileSync('npm',['run','build'],{cwd:root,stdio:'inherit'});
const built=JSON.parse(await readFile(join(dist,'build.json')));
assert.deepEqual(built,buildIdentity(root),'Test must exercise the current compiled client');
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
const hash=file=>readFile(join(root,file)).then(bytes=>createHash('sha256').update(bytes).digest('hex'));
const report={baseline,built,source:git('rev-parse','HEAD'),cases:[],errors:[],unexpected:[],offOrigin:[],cleanup:{},
 hashes:Object.fromEntries(await Promise.all(['dist/index.html','build-inputs.lock.json','tests/check-delivery-focus-browser.mjs',
  'src/message-delivery.jsx','src/message-actions.jsx','src/reference.css'].map(async name=>[name,await hash(name)])))};
const sid='fixture-chat',other='other-chat',inputId='saved-input';
const draft='Independent unsent café — exact  draft.',otherDraft='Other chat:  separate draft.';
const workspace={id:'focus-project',name:'Synthetic project',path:'/synthetic-focus',available:true};
const original='Saved original message';
const message=(delivery,id=inputId)=>({id:'history-'+id,inputId:id,role:'user',text:original,delivery:{status:delivery}});
const chat=(id,status)=>({id,title:id===sid?'Fixture chat':'Other chat',sessionKind:'root',status:'idle',
 workspace:workspace.path,workspaceId:workspace.id,nativeIdentity:id,historyManaged:true,historyLoaded:true,messages:[message(status)]});
const seed=(steering)=>({revision:1,runtime:{available:true},settings:{workspace:workspace.path,suggestedMessages:false},
 sessions:[chat(sid,steering?'accepted':'unknown'),chat(other,'accepted')].map(row=>row.id===sid&&steering?
  {...row,messages:[{...row.messages[0],steering:{disposition:'unknown',generationId:'original-run'}}]}:row),
 workspaces:[workspace],selectedSessionId:sid,selectedWorkspaceId:workspace.id,
 canvas:{open:false},view:{setupJourney:'done',workSurface:'chat',draft,navExpanded:false,navPinned:false}});
const passiveBackground=new Set(['appearance.client.report','attention.read','configuration.defaults','externalAgents.list',
 'providers.list','shell.report','theme.list','canvas.views.status','canvas.views.command','computers.list']);
const frames=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
const active=page=>page.evaluate(()=>{
 const node=document.activeElement,rect=node.getBoundingClientRect();
 const hit=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2),css=getComputedStyle(node);
 return {tag:node.tagName,text:node===document.body?'':node.textContent.trim().slice(0,120),
  inputId:node.closest('[data-input-id]')?.dataset.inputId,visible:node.matches(':focus-visible'),
  ring:css.outlineStyle!=='none'&&parseFloat(css.outlineWidth)>0,
  hit:!!hit&&node.contains(hit),inert:!!node.closest('[inert],[hidden]'),tabIndex:node.tabIndex};
});
const focusRing=state=>assert.ok(state.visible&&state.ring&&state.hit&&!state.inert,JSON.stringify(state));
async function tabTo(page,target){
 await expect(target).toBeVisible();
 for(let i=0;i<90;i++){
  if(await target.evaluate(node=>node===document.activeElement))return;
  await page.keyboard.press('Tab');
 }
 assert.fail('Not reachable with native Tab: '+target);
}
let fixture,browser;
async function journey(name,width,key='Enter'){
 let state=seed(name==='steering'),held;
 const shell=createShellHttpFixture(()=>state);
 const checkCalls=[],viewDrafts=[];
 const record={name,width,key,checkCalls};report.cases.push(record);
 const context=await browser.newContext({viewport:{width,height:width<500?844:900},serviceWorkers:'block'});
 const page=await context.newPage();
 const row=page.locator(`[data-input-id="${inputId}"]`);
 const check=row.getByRole('button',{name:'Check delivery',exact:true});
 const checking=row.getByRole('button',{name:'Checking…',exact:true});
 const editor=page.getByRole('textbox',{name:'Message Amplifier',exact:true});
 const update=patch=>{state={...state,...patch,revision:state.revision+1}};
 async function emit(patch){
  update(patch);
  await page.evaluate(value=>window.emitState(value),shell.state());
  await expect.poll(()=>page.evaluate(()=>window.amplifier.getState().revision)).toBe(state.revision);
 }
 const setDelivery=status=>emit({sessions:state.sessions.map(row=>row.id!==sid?row:
  {...row,messages:[message(status)]})});
 async function settle(delivery,copy,options={}){
  assert.ok(held);const route=held;held=null;
  await route.fulfill(options.reject?{status:409,json:{accepted:false,error:copy}}:{json:{
   accepted:true,hostInstanceId:shell.state().client.hostInstanceId,result:{sessionId:sid,inputId,delivery,
    source:{workspace:workspace.path,nativeIdentity:sid},message:copy,...options.result},
  }});
 }
 try{
  page.on('pageerror',error=>report.errors.push(error.message));
  await page.addInitScript(installFixtureEvents);
  if(name!=='automatic')await page.addInitScript(()=>Object.defineProperty(navigator,'onLine',{get:()=>false}));
  await context.routeWebSocket('**/*',socket=>{report.unexpected.push({socket:socket.url()});socket.close()});
  await context.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.origin!==fixture.origin){report.offOrigin.push(url.href);await route.abort();return}
   if(!url.pathname.startsWith('/api/')){await route.continue();return}
   const response=shell.response(request);
   if(response!==undefined){await route.fulfill({json:response});return}
   if(url.pathname==='/api/conversation/navigation'&&request.method()==='GET'&&request.postData()===null&&url.searchParams.size===1){
    const session=state.sessions.find(row=>row.id===url.searchParams.get('sessionId'));
    if(session){
     const [saved]=session.messages;assert.equal(session.messages.length,1);assert.equal(saved.role,'user');
     await route.fulfill({json:{revision:createHash('sha256').update(saved.id).digest('hex'),source:'saved',turns:[{id:saved.id,position:0}],totalMessages:1}});return;
    }
   }
   if(url.pathname==='/api/state'&&request.method()==='GET'){await route.fulfill({json:shell.state()});return}
   if(url.pathname==='/api/actions'&&request.method()==='GET'){await route.fulfill({json:[]});return}
   if(url.pathname==='/api/view'&&request.method()==='POST'){await route.fulfill({json:{accepted:true}});return}
   if(url.pathname==='/api/actions'&&request.method()==='POST'){
    const {action,args}=request.postDataJSON();
    if(action==='conversation.delivery'){
     checkCalls.push(args);
     if(!held){held=route;return}
    }
    if(action==='view.update'){
     if(Object.hasOwn(args.patch,'draft'))viewDrafts.push(args.patch.draft);
     update({view:{...state.view,...args.patch}});
     await route.fulfill({json:{accepted:true,state:shell.state()}});return;
    }
    // The computer chooser reads its list for each chat: a host with no computer.
    if(passiveBackground.has(action)){await route.fulfill({json:{accepted:true,result:action==='computers.list'?{sessionId:args?.sessionId||null,devices:[]}:{}}});return}
    report.unexpected.push({action,args});
   }else report.unexpected.push({method:request.method(),path:url.pathname});
   await route.fulfill({status:403,json:{accepted:false,error:'Outside the passive fixture'}});
  });
  await page.goto(fixture.origin);
  await expect(editor).toHaveText(draft);
  if(name==='automatic'){
   await expect(checking).toBeDisabled();
   assert.equal(await checking.evaluate(node=>node.disabled),true);
   await tabTo(page,editor);
  }else{
   await tabTo(page,check);
   record.before=await active(page);focusRing(record.before);
   await page.keyboard.press(key);
   await expect(checking).toBeDisabled();
   await expect(row.getByRole('status').filter({hasText:'Checking…'})).toBeVisible();
   await expect.poll(()=>checkCalls.length).toBe(1);
   await frames(page);
   record.pending=await active(page);
   if(baseline)assert.equal(record.pending.tag,'BODY','Pinned parent must lose focus while the reply is held');
   else{
    await expect(checking).toBeFocused();focusRing(record.pending);
    await page.keyboard.press('Enter');await page.keyboard.press('Space');
    await frames(page);assert.equal(checkCalls.length,1,'Checking must not reactivate');
   }
  }
  if(name==='newer-tab'){
   await page.keyboard.press('Tab');await tabTo(page,editor);
  }
  if(name==='newer-pointer')await editor.click();
  if(name==='cross-chat'){
   await emit({selectedSessionId:other,view:{...state.view,draft:otherDraft}});
   await expect(editor).toHaveText(otherDraft);await tabTo(page,editor);
  }
  if(name==='held-snapshot'){
   await setDelivery('held');
   await expect(row.getByRole('status').filter({hasText:'Not sent.'})).toBeVisible();
   await expect(row.locator('.a-message-body')).toBeFocused();focusRing(await active(page));
  }
  if(name==='failed-snapshot'){
   await setDelivery('failed');
   await expect(row.getByRole('status').filter({hasText:'Not sent'})).toBeVisible();
   await expect(row.locator('.a-message-body')).toBeFocused();focusRing(await active(page));
  }
  if(name==='accepted-snapshot'){
   await setDelivery('accepted');
   const body=row.locator('.a-message-body');
   await expect(body).toBeFocused();focusRing(await active(page));
  }
  const accepted=['accepted','accepted-snapshot','newer-tab','newer-pointer','cross-chat'].includes(name);
  const sending=name==='sending',rejected=name==='rejected';
  const copy=rejected?'Synthetic check refused':accepted?'Saved. Nothing was resent.':sending?'Sending…':'Still uncertain. Nothing was resent.';
  record.receipt=accepted?'accepted':sending?'sending':rejected?'HTTP 409':'unknown';
  const response=page.waitForResponse(response=>response.url().endsWith('/api/actions')&&response.request().postDataJSON()?.action==='conversation.delivery');
  await settle(record.receipt,copy,rejected?{reject:true}:{});
  await response;
  if(accepted)await expect(check).toHaveCount(0);
  else if(sending)await expect(row.getByRole('status').filter({hasText:'Sending…'})).toBeVisible();
  else if(rejected)await expect(row.getByRole('alert')).toHaveText(copy);
  else if(!name.endsWith('-snapshot')){
   await expect(check).toBeEnabled();
   await expect(row.getByRole('status').filter({hasText:copy})).toBeVisible();
  }
  await frames(page);record.after=await active(page);
  if(baseline)assert.equal(record.after.tag,'BODY','Pinned parent must also leave focus lost after settlement');
  else if(['automatic','newer-tab','newer-pointer','cross-chat'].includes(name))await expect(editor).toBeFocused();
  else{
   const target=accepted||sending||name.endsWith('-snapshot')?row.locator('.a-message-body'):check;
   await expect(target).toBeFocused();focusRing(record.after);
   assert.equal(record.after.inputId,inputId);
   if(target===check){
    const next=row.getByRole('button',{name:'Dismiss warning',exact:true});
    await page.keyboard.press('Tab');
    // The existing explicit retry affordance may be between the two passive controls.
    // Traverse, but never activate it.
    if(!await next.evaluate(node=>node===document.activeElement))await page.keyboard.press('Tab');
    await expect(next).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    if(!await check.evaluate(node=>node===document.activeElement))await page.keyboard.press('Shift+Tab');
    await expect(check).toBeFocused();
   }else{
    await page.keyboard.press('Tab');
    const next=await active(page);
    assert.notEqual(next.tag,'BODY');focusRing(next);
    if(accepted)assert.equal(next.inputId,inputId,'Tab stays at the original message after focus handoff');
    await expect(row.locator('.a-message-body')).not.toHaveAttribute('tabindex');
   }
  }
  const expectedDraft=name==='cross-chat'?otherDraft:draft;
  assert.equal(await editor.textContent(),expectedDraft);
  assert.ok(viewDrafts.every(value=>value===expectedDraft),'Passive check must never change the draft');
  assert.equal(await page.evaluate(()=>window.amplifier.getState().selectedSessionId),name==='cross-chat'?other:sid);
  await expect(row.getByText(original,{exact:true})).toBeVisible();
  assert.deepEqual(checkCalls,[{sessionId:sid,inputId}]);record.exactDraft=expectedDraft;
 }catch(error){record.failure=String(error);record.lastFocus=await active(page).catch(()=>null);throw error}
 finally{await context.close()}
}

try{
 fixture=await startClientArtifactFixture({webDirectory:dist},{errors:report.errors});
 browser=await chromium.launch({headless:true});report.chromium=browser.version();
 const primary=[['unknown',1440],['unknown',390,'Space'],['accepted',1440],['accepted',390,'Space']];
 for(const args of (baseline?primary:[...primary,['rejected',1440],['sending',390],['held-snapshot',1440],
  ['failed-snapshot',390],['accepted-snapshot',390],['steering',1440],['newer-tab',1440],['newer-pointer',390],
  ['cross-chat',390],['automatic',1440]]))await journey(...args);
 assert.deepEqual(report.unexpected,[]);assert.deepEqual(report.offOrigin,[]);assert.deepEqual(report.errors,[]);
 report.passed=true;
 console.log(`${report.cases.length} ${baseline?'baseline reproductions':'delivery focus cases'}; zero Send, Retry or unexpected requests`);
}catch(error){report.failure=String(error);throw error}
finally{
 if(browser){await browser.close();report.cleanup.browserClosed=!browser.isConnected()}
 if(fixture){
  await fixture.close();
  await assert.rejects(fetch(fixture.origin),error=>error.cause?.code==='ECONNREFUSED');
  report.cleanup.listenerAfter='ECONNREFUSED';
 }
 await mkdir(output,{recursive:true});
 await writeFile(join(output,'result.json'),JSON.stringify(report,null,2)+'\n');
}
