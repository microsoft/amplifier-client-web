// Real browser interaction and production Send with a controlled service peer.
// The host/provider continuation check belongs to Unified, not this fixture.
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
import {readComposerDraft} from './composer-test-helpers.mjs';

const output=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/manual-model-entry-browser';
const initial={instance:'openai',model:'gpt-6.2-sol'},next={instance:'openai',model:'gpt-6.1-sol'};
const originalMessages=[
 {id:'first-question',role:'user',text:'Remember the marker bluebird-47.'},
 {id:'first-answer',role:'assistant',text:'I will remember bluebird-47.'},
];
const session={id:'existing-chat',title:'Existing model conversation',sessionKind:'root',workspace:'/fixture',workspaceId:'project',status:'idle',historyManaged:true,historyLoaded:true,messages:structuredClone(originalMessages),workers:[],selection:initial,nextMessageRevision:7,interruptionRevision:2};
const secondSession={...session,id:'second-chat',title:'Second existing conversation',messages:structuredClone(originalMessages)};
const catalog={configurationRevision:0,nextMessageRevision:7,providers:[{id:'openai',displayName:'OpenAI',module:'provider-openai',sharedCatalogKey:'openai-account',info:{defaults:{model:initial.model,reasoning_effort:'none'}}}],effective:initial,selection:initial,pinned:true};
let state={revision:1,configurationRevision:0,settings:{workspace:'/fixture'},runtime:{available:true},view:{navPinned:true},sessions:[session,secondSession],workspaces:[{id:'project',name:'Fixture',path:'/fixture',available:true}],selectedSessionId:session.id,selectedWorkspaceId:'project',runtimeControl:{},modelCatalogs:{'openai-account':{phase:'ready',models:[initial.model],metadata:{configSchema:{fields:[{id:'reasoning_effort',choices:['none','low','medium','high','xhigh','max']}]}}}},canvas:{open:false}};
const shell=createShellHttpFixture(()=>state),calls=[],errors=[];
const report={scope:'Exact manual ID through full production browser UI and Send, synthetic service receipts; no provider/model-execution claim',checks:[]};
let vite,browser,page;
const actions=name=>calls.filter(call=>call.action===name);
const pendingReads=new Map();
async function emit(){state.revision++;await page.evaluate(state=>window.emitFixtureState(state),shell.state())}
try{
 await mkdir(output,{recursive:true});
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),cacheDir:fileURLToPath(new URL('../.vite-manual-model-fixture',import.meta.url)),server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime']}});
 await vite.listen();
 browser=await chromium.launch({headless:true});page=await browser.newPage({viewport:{width:1280,height:900}});
 page.setDefaultTimeout(15000);page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(installFixtureEvents);
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  const response=shell.response(request);if(response!==undefined)return route.fulfill({json:response});
  if(path==='/api/state')return route.fulfill({json:shell.state()});
  if(path==='/api/actions'&&request.method()==='GET')return route.fulfill({json:[]});
  if(path!=='/api/actions')return route.fulfill({json:{ok:true}});
  const body=request.postDataJSON();calls.push(body);const {action,args}=body;let result={};
  if(action==='view.update')state.view={...state.view,...args.patch};
  if(action==='runtime.control'&&args.operation==='configuration.catalog'&&!state.runtimeControl[args.sessionId]){
   assert.equal(pendingReads.has(args.sessionId),false,'One pending scope read per chat');pendingReads.set(args.sessionId,route);return;
  }
  if(action==='conversation.configure'){
   const target=state.sessions.find(row=>row.id===args.sessionId);assert.ok(target);
   assert.equal(args.expectedRevision,7);assert.deepEqual(args.selection,next);
   target.pendingModelSelection=structuredClone(args.selection);target.nextMessageRevision=8;
   const targetCatalog=state.runtimeControl[target.id]['configuration.catalog'];
   targetCatalog.nextMessageRevision=8;targetCatalog.effective=structuredClone(next);result={revision:8};
  }
  if(action==='conversation.send'){
   const target=state.sessions.find(row=>row.id===args.sessionId);assert.ok(target);
   assert.equal(args.expectedConfigurationRevision,8);
   assert.equal(args.expectedInterruptionRevision,2);assert.equal(args.deliveryMode,'now');
   assert.equal(Object.hasOwn(args,'expectedGenerationId'),false);assert.equal(Object.hasOwn(args,'allowNextTurn'),false);
   target.messages.push({id:'continued-question',inputId:body.id,role:'user',text:args.text,delivery:{status:'accepted'}});
   state.revision++;return route.fulfill({json:{accepted:true,delivery:'accepted',inputId:body.id,state:shell.state()}});
  }
  state.revision++;return route.fulfill({json:{accepted:true,result,state:shell.state()}});
 });
 await page.goto(vite.resolvedUrls.local[0]);
 await page.getByRole('button',{name:'Model and reasoning settings',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Model for this chat'});
 const close=()=>dialog.getByRole('button',{name:/Close (chat options|model settings)/});
 async function expectLoading(knownConnection=false){
  await expect(dialog).toContainText('Loading model settings…');
  await expect(dialog.locator('#chat-model')).toHaveValue(initial.model);
  await expect(dialog.locator('#chat-model')).toBeDisabled();
  await expect(dialog).not.toContainText(/not available|not in the discovered list|Manual ID|Loading model capabilities|Effort is not configurable/);
  await expect(dialog.locator('.a-picker-advanced')).toHaveCount(knownConnection?1:0);
 }
 async function finishRead(id,value){
  await expect.poll(()=>pendingReads.has(id)).toBe(true);
  state.runtimeControl[id]={'configuration.catalog':value};state.revision++;
  const route=pendingReads.get(id);pendingReads.delete(id);
  await route.fulfill({json:{accepted:true,result:value,state:shell.state()}});
 }
 await expectLoading();await expect(dialog.locator('#chat-provider')).toHaveValue('openai');
 await close().focus();await finishRead(session.id,catalog);
 await expect(page.locator('#chat-model')).toHaveValue(initial.model);
 await expect(dialog.locator('select#chat-model')).toBeEnabled();await expect(close()).toBeFocused();
 await close().click();
 const firstReads=actions('runtime.control').length;
 await page.getByRole('button',{name:'Model and reasoning settings',exact:true}).click();
 await expect(dialog.locator('select#chat-model')).toBeEnabled();
 await expect(dialog).not.toContainText('Loading model settings');
 assert.equal(actions('runtime.control').length,firstReads,'Warm reopen needs no new scope read');
 await close().click();
 state.selectedSessionId=secondSession.id;state.view.composerModel={open:false,sessionId:secondSession.id};await emit();
 await expect.poll(()=>page.evaluate(()=>window.amplifier.getState().selectedSessionId)).toBe(secondSession.id);
 await page.getByRole('button',{name:'Model and reasoning settings',exact:true}).click();await expectLoading();
 const secondCatalog={...catalog,providers:[{...catalog.providers[0],sharedCatalogKey:'second-account'}]};
 await finishRead(secondSession.id,secondCatalog);await expectLoading(true);
 await expect(dialog.locator('#chat-provider')).toBeEnabled();
 await close().focus();state.modelCatalogs['second-account']=structuredClone(state.modelCatalogs['openai-account']);await emit();
 await expect(dialog.locator('select#chat-model')).toBeEnabled();await expect(close()).toBeFocused();
 await close().click();
 state.selectedSessionId=session.id;state.view.composerModel={open:false,sessionId:session.id};await emit();
 await expect.poll(()=>page.evaluate(()=>window.amplifier.getState().selectedSessionId)).toBe(session.id);
 await page.getByRole('button',{name:'Model and reasoning settings',exact:true}).click();
 await expect(dialog.locator('select#chat-model')).toBeEnabled();
 report.checks.push('Two first-open chats retain saved labels through delayed scope and exact shared-body hydration; warm reopen is immediate and resolution preserves focus');
 const firstCatalogBody=state.modelCatalogs['openai-account'];delete state.modelCatalogs['openai-account'];await emit();
 await expectLoading(true);
 await page.locator('.a-picker-advanced > summary').click();
 await page.getByRole('button',{name:'Enter an exact model ID',exact:true}).click();
 const model=page.locator('input#chat-model');await expect(model).toBeVisible();
 await model.fill(next.model);
 assert.equal(actions('conversation.configure').length,0,'Typing alone does not save or send');
 state.modelCatalogs['openai-account']={...firstCatalogBody,sharedCatalogKey:'openai-account'};await emit();
 await expect(model).toBeFocused();await expect(model).toHaveValue(next.model);
 await expect(dialog.locator('#chat-model-catalog')).toBeVisible();
 assert.equal(actions('conversation.configure').length,0,'Late discovery preserves manual text without saving');
 await model.press('Enter');await expect.poll(()=>actions('conversation.configure').length).toBe(1);
 await expect.poll(()=>session.nextMessageRevision).toBe(8);
 assert.equal(actions('conversation.send').length,0,'Enter in model input only saves selection');
 assert.deepEqual(session.messages,originalMessages);
 report.checks.push('Unlisted gpt-6.1-sol saves once on the existing OpenAI connection; typing/Enter do not send');
 await close().click();await expect(dialog).toHaveCount(0);
 const composer=page.getByRole('textbox',{name:'Message Amplifier',exact:true});
 await composer.click();await page.keyboard.insertText('Continue this conversation and repeat the marker.');
 await expect.poll(()=>readComposerDraft(composer)).toBe('Continue this conversation and repeat the marker.');
 await page.locator('[data-part="composer-primary-action"][data-action="conversation.send"]').click();
 await expect.poll(()=>actions('conversation.send').length).toBe(1);
 await expect(page.getByText('Continue this conversation and repeat the marker.',{exact:true})).toBeVisible();
 assert.deepEqual(session.messages.slice(0,2),originalMessages);assert.equal(state.sessions.length,2);
 assert.equal(state.selectedSessionId,session.id);assert.deepEqual(session.pendingModelSelection,next);
 assert.equal(calls.some(call=>['session.create','session.fork','conversation.stop','providers.models'].includes(call.action)),false);
 assert.equal(calls.some(call=>call.action==='runtime.control'&&call.args?.args?.refresh),false);
 assert.deepEqual(errors,[]);
 report.checks.push('Production Send uses the acknowledged configuration revision and same chat; original history/Stop preserved, no restart, fork or discovery');
 // A known connection must also save and send while discovery never finishes.
 const secondCatalogBody=state.modelCatalogs['second-account'];delete state.modelCatalogs['second-account'];
 state.selectedSessionId=secondSession.id;state.view.composerModel={open:false,sessionId:secondSession.id};await emit();
 await expect.poll(()=>page.evaluate(()=>window.amplifier.getState().selectedSessionId)).toBe(secondSession.id);
 await page.getByRole('button',{name:'Model and reasoning settings',exact:true}).click();await expectLoading(true);
 await dialog.locator('.a-picker-advanced > summary').click();
 await dialog.getByRole('button',{name:'Enter an exact model ID',exact:true}).click();
 await model.fill(next.model);await model.press('Enter');
 await expect.poll(()=>actions('conversation.configure').length).toBe(2);
 assert.equal(state.modelCatalogs['second-account'],undefined,'Manual selection is saved before discovery returns');
 assert.deepEqual(secondSession.pendingModelSelection,next);assert.deepEqual(secondSession.messages,originalMessages);
 await close().click();await expect(dialog).toHaveCount(0);
 await composer.click();await page.keyboard.insertText('Continue while discovery is still pending.');
 await expect.poll(()=>readComposerDraft(composer)).toBe('Continue while discovery is still pending.');
 await page.locator('[data-part="composer-primary-action"][data-action="conversation.send"]').click();
 await expect.poll(()=>actions('conversation.send').length).toBe(2);
 assert.equal(state.modelCatalogs['second-account'],undefined,'Send does not wait for model discovery');
 assert.deepEqual(secondSession.messages.slice(0,2),originalMessages);
 state.modelCatalogs['second-account']={...secondCatalogBody,sharedCatalogKey:'second-account'};await emit();
 await expect(page.getByRole('button',{name:'Model and reasoning settings',exact:true})).toContainText(next.model);
 assert.deepEqual(secondSession.pendingModelSelection,next);assert.equal(secondSession.interruptionRevision,2);
 assert.equal(actions('conversation.configure').length,2);assert.equal(actions('conversation.send').length,2);
 assert.equal(calls.some(call=>['session.create','session.fork','conversation.stop','providers.models'].includes(call.action)),false);
 assert.deepEqual(errors,[]);
 report.checks.push('Known connection permits explicit manual configure and Send while discovery is pending; late catalog preserves typed focus/text and saved selection');
 report.configure=actions('conversation.configure');report.send=actions('conversation.send');report.status='PASS';
 await page.screenshot({path:output+'/manual-model.png',fullPage:true});
}catch(error){
 report.status='FAIL';report.failure=error.stack||String(error);report.calls=calls;report.errors=errors;
 if(page)await page.screenshot({path:output+'/failure.png',fullPage:true}).catch(()=>{});
 throw error;
}finally{
 try{await writeFile(output+'/result.json',JSON.stringify(report,null,2)+'\n')}
 finally{await browser?.close();await vite?.close()}
}
console.log(JSON.stringify(report));
