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
const catalog={configurationRevision:0,nextMessageRevision:7,providers:[{id:'openai',displayName:'OpenAI',module:'provider-openai',sharedCatalogKey:'openai-account',info:{defaults:{model:initial.model,reasoning_effort:'none'}}}],effective:initial,selection:initial,pinned:true};
let state={revision:1,configurationRevision:0,settings:{workspace:'/fixture'},runtime:{available:true},view:{navPinned:true},sessions:[session],workspaces:[{id:'project',name:'Fixture',path:'/fixture',available:true}],selectedSessionId:session.id,selectedWorkspaceId:'project',runtimeControl:{[session.id]:{'configuration.catalog':catalog}},modelCatalogs:{'openai-account':{phase:'ready',models:[initial.model],metadata:{configSchema:{fields:[{id:'reasoning_effort',choices:['none','low','medium','high','xhigh','max']}]}}}},canvas:{open:false}};
const shell=createShellHttpFixture(()=>state),calls=[],errors=[];
const report={scope:'Exact manual ID through full production browser UI and Send, synthetic service receipts; no provider/model-execution claim',checks:[]};
let vite,browser,page;
const actions=name=>calls.filter(call=>call.action===name);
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
  if(action==='conversation.configure'){
   assert.equal(args.sessionId,session.id);assert.equal(args.expectedRevision,7);assert.deepEqual(args.selection,next);
   session.pendingModelSelection=structuredClone(args.selection);session.nextMessageRevision=8;
   catalog.nextMessageRevision=8;catalog.effective=structuredClone(next);result={revision:8};
  }
  if(action==='conversation.send'){
   assert.equal(args.sessionId,session.id);assert.equal(args.expectedConfigurationRevision,8);
   assert.equal(args.expectedInterruptionRevision,2);assert.equal(args.deliveryMode,'now');
   assert.equal(Object.hasOwn(args,'expectedGenerationId'),false);assert.equal(Object.hasOwn(args,'allowNextTurn'),false);
   session.messages.push({id:'continued-question',inputId:body.id,role:'user',text:args.text,delivery:{status:'accepted'}});
   state.revision++;return route.fulfill({json:{accepted:true,delivery:'accepted',inputId:body.id,state:shell.state()}});
  }
  state.revision++;return route.fulfill({json:{accepted:true,result,state:shell.state()}});
 });
 await page.goto(vite.resolvedUrls.local[0]);
 await page.getByRole('button',{name:'Model and reasoning settings',exact:true}).click();
 await expect(page.locator('#chat-model')).toHaveValue(initial.model);
 await page.locator('.a-picker-advanced > summary').click();
 await page.getByRole('button',{name:'Enter an exact model ID',exact:true}).click();
 const model=page.locator('input#chat-model');await expect(model).toBeVisible();
 await model.fill(next.model);
 assert.equal(actions('conversation.configure').length,0,'Typing alone does not save or send');
 await model.press('Enter');await expect.poll(()=>actions('conversation.configure').length).toBe(1);
 await expect.poll(()=>session.nextMessageRevision).toBe(8);
 assert.equal(actions('conversation.send').length,0,'Enter in model input only saves selection');
 assert.deepEqual(session.messages,originalMessages);
 report.checks.push('Unlisted gpt-6.1-sol saves once on the existing OpenAI connection; typing/Enter do not send');
 const composer=page.getByRole('textbox',{name:'Message Amplifier',exact:true});
 await composer.click();await page.keyboard.insertText('Continue this conversation and repeat the marker.');
 await expect.poll(()=>readComposerDraft(composer)).toBe('Continue this conversation and repeat the marker.');
 await page.locator('[data-part="composer-primary-action"][data-action="conversation.send"]').click();
 await expect.poll(()=>actions('conversation.send').length).toBe(1);
 await expect(page.getByText('Continue this conversation and repeat the marker.',{exact:true})).toBeVisible();
 assert.deepEqual(session.messages.slice(0,2),originalMessages);assert.equal(state.sessions.length,1);
 assert.equal(state.selectedSessionId,session.id);assert.deepEqual(session.pendingModelSelection,next);
 assert.equal(calls.some(call=>['session.create','session.fork','conversation.stop','providers.models'].includes(call.action)),false);
 assert.equal(calls.some(call=>call.action==='runtime.control'&&call.args?.args?.refresh),false);
 assert.deepEqual(errors,[]);
 report.checks.push('Production Send uses the acknowledged configuration revision and same chat; original history/Stop preserved, no restart, fork or discovery');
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
