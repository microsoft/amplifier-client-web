// Actual React MessageEntry in a native browser, synthetic props/actions only.
// No application entrypoint, actual send, backend, provider, build or live host.
// Run with the normal Node22 client dependencies in the owning QA environment.
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const artifacts=process.env.AMPLIFIER_TEST_ARTIFACTS;
const cases=[],pageErrors=[],networkActions=[];
let vite,browser,page,passed=false;
const fixtureHtml=`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Quiet delivery fixture</title>
<style>body{font-family:system-ui;margin:24px}button{margin:4px}svg{width:20px;height:20px}.a-sr-only{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}.a-message-actions{display:flex;align-items:center;flex-wrap:wrap}</style></head>
<body><main id="root"></main><script type="module" src="/quiet-delivery-module.js"></script></body></html>`;
const fixtureModule=`
import React,{useLayoutEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {MessageEntry} from '/src/message-actions.jsx';
const root=createRoot(document.getElementById('root'));
window.fixtureCalls=[];window.fixtureWaiting=[];window.fixtureApplied=0;
const dispatch=async(action,args)=>{
 window.fixtureCalls.push({action,args});
 if(action==='conversation.delivery')return new Promise(resolve=>window.fixtureWaiting.push(()=>resolve({accepted:true,result:{...args,...window.fixtureReceipt}})));
 return {accepted:true,result:{delivery:'accepted'}};
};
function Scene({value,revision}){
 useLayoutEffect(()=>{window.fixtureApplied=revision});
 const session={id:value.sessionId||'synthetic-chat',status:'idle',messages:[value.message],...value.session};
 return React.createElement(MessageEntry,{key:value.remount||0,message:value.message,session,state:{view:{}},act:dispatch,dispatch,
  retry:async()=>window.fixtureCalls.push({action:'fixture.originalRetry'}),discard:()=>window.fixtureCalls.push({action:'fixture.close'}),
  connected:value.connected!==false,statusCurrent:value.current!==false});
}
window.fixtureRender=(value,revision)=>root.render(React.createElement(Scene,{value,revision}));
window.fixtureReady=true;`;

const base={id:'fixture-message',inputId:'fixture-input',role:'user',text:'Synthetic request.',createdAt:100,delivery:{status:'accepted'}};
let revision=0;
async function project(message,extra={}){
 const value={message,...extra},current=++revision;
 await page.evaluate(({value,current})=>window.fixtureRender(value,current),{value,current});
 await expect.poll(()=>page.evaluate(()=>window.fixtureApplied)).toBe(current);
}
const row=()=>page.locator('[data-message-id="fixture-message"]');
const pending=async()=>{
 await expect(row().getByText('Sending…',{exact:true})).toHaveCount(1);
 await expect(row().locator('.a-message-delivery')).toHaveCount(1);
 await expect(row().locator('.a-input-status')).toHaveCount(0);
 await expect(row().getByRole('button',{name:'Check delivery',exact:true})).toHaveCount(0);
 assert.doesNotMatch(await row().innerText(),/Added to|Received|Turn finished|Preparing chat|active run|successor response/);
};
const quiet=async()=>{
 await expect(row().locator('.a-message-delivery,.a-input-status')).toHaveCount(0);
 assert.doesNotMatch(await row().innerText(),/Added to|Received|Turn finished|Status unknown|Sending…|active run|successor response/);
};
async function footer(){
 for(const name of ['Copy message as Markdown','Reply to message','React to message','Edit message'])
  await expect(row().getByRole('button',{name,exact:true})).toHaveCount(1);
 await expect(row().locator('time.a-message-date')).toHaveAttribute('datetime','1970-01-01T00:01:40.000Z');
}
try{
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),
  server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime']},
  plugins:[{name:'quiet-delivery-fixture',
   resolveId:id=>id==='/quiet-delivery-module.js'?id:null,
   load:id=>id==='/quiet-delivery-module.js'?fixtureModule:null,
   configureServer(server){
   server.middlewares.use((request,response,next)=>{
    if(request.url!=='/quiet-delivery-fixture')return next();
    response.setHeader('Content-Type','text/html');response.end(fixtureHtml);
   });
  }}]});
 await vite.listen();browser=await chromium.launch({headless:true});
 page=await browser.newPage({viewport:{width:1000,height:800}});
 page.on('pageerror',error=>pageErrors.push(error.message));
 await page.route('**/api/**',route=>{networkActions.push(new URL(route.request().url()).pathname);return route.fulfill({status:418,json:{error:'No backend in this fixture'}})});
 await page.goto(new URL('quiet-delivery-fixture',vite.resolvedUrls.local[0]).href);
 await page.waitForFunction(()=>window.fixtureReady===true);
 for(const width of [1000,390,320]){
  await page.setViewportSize({width,height:800});
  for(const phase of ['working','included','queued','waiting','done','unknown']){
   const message={...base,inputStatus:{version:1,inputId:base.inputId,phase,basis:'observed',startedAt:50,updatedAt:90}};
   for(const status of ['sending','queued','queued_for_update']){
    await project({...message,delivery:{status}},{session:{status:'starting'}});
    if(status==='queued_for_update'){
     await expect(row().getByRole('status').getByText('Saved · waiting for the app update. You do not need to send it again.',{exact:true})).toHaveCount(1);
     await expect(row().getByText('Sending…',{exact:true})).toHaveCount(0);
    }else await pending();
    await footer();
   }
   await project(message);await quiet();await footer();
  }
  for(const mode of ['native','boundary']){
   for(const phase of ['sent','accepted','pending']){
    await project({...base,steering:{mode,phase,disposition:'queued'}});await pending();
   }
   for(const disposition of ['applied','next_turn']){
    await project({...base,steering:{mode,disposition}},{connected:false});await quiet();await footer();
   }
  }
  cases.push('pending-to-quiet-and-footers-'+width);
 }
 // Absent/missing/no-execution evidence cannot invent an error after a receipt.
 await project(base);await quiet();
 await project({...base,inputStatus:{version:1,inputId:base.inputId,phase:'unknown',basis:'observed'}},{connected:false});await quiet();
 cases.push('accepted-with-missing-or-unknown-execution-is-quiet');
 // Unknown only: one explicit passive read, retained across a row remount.
 const unknown={...base,steering:{disposition:'unknown',reason:'Synthetic uncertain receipt'}};
 await project(unknown);
 await page.evaluate(()=>{window.fixtureReceipt={delivery:'accepted',steering:{disposition:'applied'}}});
 await row().getByRole('button',{name:'Check delivery',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>window.fixtureWaiting.length)).toBe(1);
 await project(unknown,{remount:1});
 await expect(row().getByRole('button',{name:'Checking…',exact:true})).toBeDisabled();
 await page.evaluate(()=>window.fixtureWaiting.shift()());await quiet();
 assert.deepEqual(await page.evaluate(()=>window.fixtureCalls.map(call=>call.action)),['conversation.delivery']);
 cases.push('exact-passive-check-remount-success-quiet-no-replay');
 // New held evidence must not borrow the old positive check.
 await project({...base,steering:{disposition:'held',reason:'Synthetic explicit not applied'}},{remount:1});
 await expect(row()).toContainText('Not sent');
 await expect(row()).toContainText('Synthetic explicit not applied');
 await expect(row().getByRole('button',{name:/Retry|Send again/})).toHaveCount(0);
 cases.push('late-held-source-supersedes-checked-success');
 // An ordinary failed send retains retry, but a one-time allowance never does.
 await project({...base,delivery:{status:'failed',error:'Synthetic confirmed refusal'}},{remount:2});
 await expect(row()).toContainText('Not sent');
 await expect(row().getByRole('button',{name:'Retry',exact:true})).toBeEnabled();
 await project({...base,recoveryAllowance:{offerId:'fixture-once',additionalCalls:1},delivery:{status:'failed'}},{remount:3});
 await expect(row().getByRole('button',{name:'Retry',exact:true})).toHaveCount(0);
 await expect(row().getByRole('button',{name:'Check delivery',exact:true})).toBeEnabled();
 cases.push('failed-and-one-time-allowance-controls');
 // Saved native observations stay copy-only, including quiet success.
 const saved={...base,displayOnly:true,nativeInputId:base.inputId,inputStatus:{version:1,inputId:base.inputId,phase:'included',basis:'observed'}};
 await project(saved,{remount:4});await quiet();
 await expect(row().getByRole('button',{name:'Copy message as Markdown',exact:true})).toHaveCount(1);
 await expect(row().getByRole('button',{name:/Edit message|Reply to|React to/})).toHaveCount(0);
 cases.push('native-display-only-quiet-copy-only');
 // Review fixes: keep non-resending escapes after not_saved, never infer a
 // saved retry route from that passive result. Only dummy action collection.
 for(const local of [true,false]){
  const message={...base,inputId:'escape-input',delivery:{status:'unknown'},
   ...(local?{localDelivery:{commandId:'escape-input',status:'unknown'}}:{})};
  const extra={remount:local?'escape-local':'escape-saved',...(local?{session:{messages:[]}}:{})};
  await project(message,extra);
  await page.evaluate(()=>{window.fixtureReceipt={delivery:'not_saved'}});
  await row().getByRole('button',{name:'Check delivery',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.fixtureWaiting.length)).toBe(1);
  await page.evaluate(()=>window.fixtureWaiting.shift()());
  await expect(row().getByRole('button',{name:local?'Close delivery item':'Dismiss warning',exact:true})).toBeEnabled();
  await expect(row().getByRole('button',{name:'Send again',exact:true})).toHaveCount(0);
  await expect(row().getByRole('button',{name:'Retry original submission',exact:true})).toHaveCount(local?1:0);
 }
 cases.push('not-saved-preserves-close-dismiss-without-saved-retry');
 // A consent dialog may not survive newer same-input evidence. Retain the old
 // DOM handler through React's props only in component tests; here verify the
 // actual native controls disappear and never return on unknown reversion.
 for(const [name,patch] of [
  ['held',{delivery:{status:'held'}}],['queued',{delivery:{status:'queued'}}],
  ['update-queued',{delivery:{status:'queued_for_update'}}],
  ['unknown-steering',{steering:{disposition:'unknown'}}],
  ['queued-steering',{steering:{disposition:'queued'}}],
  ['held-steering',{steering:{disposition:'held'}}],
 ]){
  const message={...base,inputId:'consent-input',delivery:{status:'unknown'}},extra={remount:'consent-'+name};
  await project(message,extra);
  await page.evaluate(()=>{window.fixtureReceipt={delivery:'unknown'}});
  await row().getByRole('button',{name:'Check delivery',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.fixtureWaiting.length)).toBe(1);
  await page.evaluate(()=>window.fixtureWaiting.shift()());
  await row().getByRole('button',{name:'Send again',exact:true}).click();
  await expect(row().getByRole('button',{name:'Send this message again',exact:true})).toBeEnabled();
  await project({...message,...patch},extra);
  await expect(row().getByRole('button',{name:'Send this message again',exact:true})).toHaveCount(0);
  await project(message,extra);
  await expect(row().getByRole('button',{name:'Send this message again',exact:true})).toHaveCount(0);
  cases.push('confirmation-invalidated-'+name);
 }
 assert.deepEqual(await page.evaluate(()=>window.fixtureCalls.filter(call=>call.action!=='conversation.delivery')),[],
  'Recovery-control inspection performs no synthetic send/retry either');
 assert.equal(networkActions.length,0,'Direct component fixture must not contact a backend');
 assert.deepEqual(pageErrors,[]);
 passed=true;console.log('Quiet delivery browser: synthetic React component checks passed; no host/provider/live Send.');
}finally{
 if(artifacts){
  await mkdir(artifacts,{recursive:true});
  // Only finite public case labels, counts and booleans: no bodies, props, PRE or DOM dump.
  await writeFile(artifacts+'/quiet-delivery-result.json',JSON.stringify({passed,synthetic:true,
   boundary:'MessageEntry source React/native browser, no actual host pairing',cases,
   pageErrorCount:pageErrors.length,backendRequestCount:networkActions.length},null,2)+'\n');
 }
 await browser?.close();await vite?.close();
}