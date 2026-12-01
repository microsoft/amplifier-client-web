// New finite keyboard/AX branches only; no host, microphone or recognition API.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
const root=fileURLToPath(new URL('../',import.meta.url)),out=process.env.NEXT0507_OUTPUT||'output/next05-next07';
await mkdir(out,{recursive:true});
const report={schemaVersion:1,source:process.env.NEXT0507_SOURCE||null,tier:'PRODUCTION COMPONENT / LITERAL OUTBOX / FAKE RECOGNITION',
 cases:[],pageErrors:[],forbidden:[],sourceHashes:{},startedAt:new Date().toISOString(),
 limits:['No actual host, real SpeechRecognition/audio/microphone, network/API/permissions, AT/physical speech or visual quality qualification',
  'Inert local callbacks are counted, not described as zero calls','Local files only; no retention/export/upload/preview']};
for(const path of ['src/message-outbox.jsx','src/dictation-controls.jsx','src/dictation.js',
 'tests/fixtures/next05-next07.html','tests/fixtures/next05-next07.jsx','tests/next05-next07-browser.mjs']){
 report.sourceHashes[path]=createHash('sha256').update(await readFile(root+path)).digest('hex');
}
let vite,browser,page;
try{
 vite=await createServer({configFile:false,root,resolve:{preserveSymlinks:true},
  cacheDir:root+'node_modules/.vite-next0507',server:{host:'127.0.0.1',port:0,hmr:false},
  optimizeDeps:{entries:['tests/fixtures/next05-next07.html'],include:['react','react-dom','react-dom/client','lucide-react']}});
 await vite.listen();const origin=vite.resolvedUrls.local[0];report.fixtureOrigin=origin;
 browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',
  args:['--single-process','--no-zygote','--no-sandbox','--disable-dev-shm-usage']});
 page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce',colorScheme:'light'});
 page.setDefaultTimeout(5000);page.on('pageerror',e=>report.pageErrors.push(e.message));
 await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.origin!==new URL(origin).origin||u.pathname.startsWith('/api/')){
   report.forbidden.push(u.origin+u.pathname);return route.abort();
  }
  return route.continue();
 });
 await page.addInitScript(()=>{
  // Every page owns a new exact temporary namespace. No live browser origin.
  const store=window.sessionStorage,prefix='next0507-fixture:';
  Object.defineProperty(window,'sessionStorage',{value:{
   getItem:key=>store.getItem(prefix+key),setItem:(key,value)=>store.setItem(prefix+key,String(value)),
   removeItem:key=>store.removeItem(prefix+key)}});
  const guards={realApiAttempts:[],recognitionCalls:[],captured:null};window.next0507Guards=guards;
  const deny=name=>(...args)=>{guards.realApiAttempts.push(name);throw Error('Forbidden real API '+name)};
  Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:deny('getUserMedia'),
   enumerateDevices:deny('enumerateDevices'),getDisplayMedia:deny('getDisplayMedia')}});
  for(const name of ['AudioContext','webkitAudioContext','MediaRecorder'])Object.defineProperty(window,name,{value:deny(name)});
  if(navigator.permissions)Object.defineProperty(navigator.permissions,'query',{value:deny('permissions.query')});
  const constructorFailure=new URLSearchParams(location.search).get('case')==='dictation-constructor';
  class FakeRecognition{
   constructor(){guards.recognitionCalls.push({event:'construct'});
    if(constructorFailure)throw Error('Literal fake unavailable');
    window.next0507Fake=this;
   }
   start(){guards.recognitionCalls.push({event:'start'});guards.captured={result:this.onresult,error:this.onerror,end:this.onend}}
   stop(){guards.recognitionCalls.push({event:'stop'})}
   abort(){guards.recognitionCalls.push({event:'abort'})}
  }
  Object.defineProperty(window,'SpeechRecognition',{value:FakeRecognition});
  Object.defineProperty(window,'webkitSpeechRecognition',{get:deny('native webkit recognition')});
  window.next0507EmitError=error=>guards.captured.error({error});
  window.next0507LateResult=()=>guards.captured.result({resultIndex:0,results:[
   Object.assign([{transcript:'LATE FAKE TEXT MUST NOT APPEND'}],{isFinal:true})]});
 });
 const main=()=>page.getByRole('main',{name:'NEXT05 and NEXT07 component'});
 const cdp=await page.context().newCDPSession(page);
 const buttonAX=async()=>{
  const document=await cdp.send('DOM.getDocument');
  const nodes=await cdp.send('DOM.querySelectorAll',{nodeId:document.root.nodeId,selector:'main button'});
  const rows=[];
  for(const nodeId of nodes.nodeIds){
   const tree=await cdp.send('Accessibility.getPartialAXTree',{nodeId,fetchRelatives:false});
   const node=tree.nodes.find(node=>!node.ignored);
   if(node)rows.push({role:node.role?.value,name:node.name?.value,description:node.description?.value,
    properties:node.properties?.map(p=>({name:p.name,value:p.value.value}))});
  }
  return rows;
 };
 const snapshot=()=>page.evaluate(()=>window.next0507.snapshot());
 const open=async id=>{await page.goto(origin+'tests/fixtures/next05-next07.html?case='+id);
  await expect(main()).toBeVisible();await page.waitForFunction(()=>window.next0507?.snapshot)};
 const effects=()=>page.evaluate(()=>({calls:window.next0507.calls,effects:window.next0507.effects,guards:window.next0507Guards}));
 const assertNoReal=async()=>{
  const v=await effects();assert.deepEqual(v.effects,[]);assert.deepEqual(v.guards.realApiAttempts,[]);return v;
 };
 async function check(id,width,run){
  if(process.env.NEXT0507_FILTER&&!id.startsWith(process.env.NEXT0507_FILTER))return;
  const row={id:id+'::'+width,caseId:id,width,status:'RUNNING'};report.cases.push(row);
  try{await run(row);row.final=await assertNoReal();row.status='PASS'}
  catch(e){row.status='FAIL';row.error=e.message}
  await writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n');
 }
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:1000});
  for(const activation of ['Enter','Space'])await check('NEXT05-'+activation,width,async row=>{
   await open('delivery');row.before=await snapshot();
   assert.equal(row.before.entries.length,2);assert.deepEqual(row.before.entries.map(e=>e.status),['unknown','failed']);
   await page.getByRole('button',{name:'Keyboard start',exact:true}).click();
   await page.keyboard.press('Tab');
   const summary=main().locator('summary');await expect(summary).toBeFocused();
   await page.keyboard.press(activation);
   await expect(summary.locator('..')).toHaveAttribute('open','');
   const buttons=main().getByRole('button',{name:/^Reopen delivery item/});
   await expect(buttons).toHaveCount(2);
   row.initialAX=await main().ariaSnapshot();
   row.names=await buttonAX();
   assert.deepEqual(row.names.map(node=>node.name),['Reopen delivery item','Reopen delivery item']);
   assert.match(row.names[0].description,/First literal uncertain request/);
   assert.match(row.names[1].description,/Second literal not-sent request/);
   await page.keyboard.press('Tab');await expect(buttons.first()).toBeFocused();await page.keyboard.press('Enter');
   await expect(main().getByRole('button',{name:/^Reopen delivery item/})).toHaveCount(1);
   row.after=await snapshot();
   assert.deepEqual(row.after.entries[0],{...row.before.entries[0],closed:false});
   assert.deepEqual(row.after.entries[1],row.before.entries[1],'Second payload/source/command/outcome must be byte-equivalent');
   assert.deepEqual(row.after.sourceWitness,row.before.sourceWitness);
   assert.deepEqual((await effects()).calls,[{action:'local.reopen',id:'next05-unknown',source:row.before.sourceWitness.kind?{
    sessionId:row.before.sourceWitness.sessionId,scope:row.before.sourceWitness.scope}:null}]);
   row.focus=await page.evaluate(()=>({tag:document.activeElement.tagName,text:document.activeElement.textContent.trim().slice(0,100),inMain:!!document.activeElement.closest('main')}));
   assert.equal(row.focus.inMain,true,'Row removal must not silently send focus to BODY');
   const remaining=main().getByRole('button',{name:/^Reopen delivery item/});await expect(remaining).toBeFocused();
   row.finalAX=await main().ariaSnapshot();
   assert.match(row.initialAX,/First literal uncertain request|next05-unknown/);
   // The controls must identify their item without reading unrelated siblings.
   assert.notEqual(row.names[0].description,row.names[1].description,'Same visible/accessibility labels must retain distinct target descriptions');
  });
  await check('NEXT05-reverse-and-last',width,async row=>{
   await open('delivery');row.before=await snapshot();
   await page.getByRole('button',{name:'Keyboard start',exact:true}).click();
   await page.keyboard.press('Tab');await page.keyboard.press('Enter');
   const buttons=main().getByRole('button',{name:'Reopen delivery item',exact:true});
   await page.keyboard.press('Tab');await page.keyboard.press('Tab');
   await expect(buttons.last()).toBeFocused();await page.keyboard.press('Space');
   await expect(buttons).toHaveCount(1);await expect(buttons.first()).toBeFocused();
   row.afterFirst=await snapshot();
   assert.deepEqual(row.afterFirst.entries[0],row.before.entries[0]);
   assert.deepEqual(row.afterFirst.entries[1],{...row.before.entries[1],closed:false});
   row.remainingAX=await buttonAX();assert.match(row.remainingAX[0].description,/First literal uncertain request/);
   await page.keyboard.press('Enter');await expect(buttons).toHaveCount(0);
   const completion=main().getByRole('status');
   await expect(completion).toHaveText('All closed delivery items reopened. Nothing was sent again.');
   await expect(completion).toBeFocused();
   row.after=await snapshot();
   assert.deepEqual(row.after.entries,row.before.entries.map(entry=>({...entry,closed:false})));
   assert.deepEqual((await effects()).calls.map(c=>c.id),['next05-failed','next05-unknown']);
   await page.keyboard.press('Tab');await expect(page.getByRole('button',{name:'Keyboard end',exact:true})).toBeFocused();
   row.finalAX=await main().ariaSnapshot();
  });
  for(const error of ['not-allowed','no-speech','service-not-allowed'])await check('NEXT07-error-'+error,width,async row=>{
   await open('dictation');
   const field=main().getByRole('textbox',{name:'Message Amplifier',exact:true});
   await field.focus();await field.evaluate(node=>node.setSelectionRange(6,13,'forward'));row.before=await snapshot();
   await page.keyboard.press('Tab');
   const dictate=main().getByRole('button',{name:'Dictate message',exact:true});await expect(dictate).toBeFocused();
   await page.keyboard.press('Enter');
   const stop=main().getByRole('button',{name:'Stop dictation',exact:true});
   await expect(stop).toHaveAttribute('aria-pressed','true');await expect(main().getByRole('status')).toHaveText('Listening…');
   await expect(stop).toBeFocused();row.listeningAX=await main().ariaSnapshot();
   row.listeningComputedAX=await buttonAX();
   assert.equal(row.listeningComputedAX[0].name,'Stop dictation');
   assert.equal(row.listeningComputedAX[0].properties.find(p=>p.name==='pressed')?.value,'true');
   await page.evaluate(e=>window.next0507EmitError(e),error);
   const expected={'not-allowed':'Allow microphone access in your browser to dictate.',
    'no-speech':'No speech was heard. Try again.','service-not-allowed':'Dictation is unavailable in this browser. You can keep typing.'}[error];
   await expect(dictate).toHaveAttribute('aria-pressed','false');await expect(main().getByRole('status')).toHaveText(expected);
   await expect(dictate).toBeFocused();row.after=await snapshot();
   assert.equal(row.after.draft,row.before.draft);assert.deepEqual(row.after.selection,row.before.selection);
   assert.deepEqual((await effects()).calls,[]);row.errorAX=await main().ariaSnapshot();
   row.errorComputedAX=await buttonAX();assert.equal(row.errorComputedAX[0].name,'Dictate message');
   assert.equal(row.errorComputedAX[0].properties.find(p=>p.name==='pressed')?.value,'false');
   assert.deepEqual((await effects()).guards.recognitionCalls.map(c=>c.event),['construct','start','abort']);
   assert.match(row.errorAX,new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
  });
  await check('NEXT07-constructor-unavailable',width,async row=>{
   await open('dictation-constructor');row.before=await snapshot();
   await main().getByRole('textbox').focus();await page.keyboard.press('Tab');await page.keyboard.press('Enter');
   const dictate=main().getByRole('button',{name:'Dictate message',exact:true});
   await expect(dictate).toHaveAttribute('aria-pressed','false');
   await expect(main().getByRole('status')).toHaveText('Dictation could not start. Check your browser’s microphone settings.');
   await expect(dictate).toBeFocused();assert.equal((await snapshot()).draft,row.before.draft);
   assert.deepEqual((await effects()).calls,[]);row.finalAX=await main().ariaSnapshot();
  });
  for(const boundary of ['disabled','pagehide'])await check('NEXT07-late-'+boundary,width,async row=>{
   await open('dictation');const field=main().getByRole('textbox');
   await field.focus();await field.evaluate(node=>node.setSelectionRange(5,5));row.before=await snapshot();
   await page.keyboard.press('Tab');await page.keyboard.press('Enter');
   await expect(main().getByRole('button',{name:'Stop dictation'})).toHaveAttribute('aria-pressed','true');
   if(boundary==='disabled'){
    await page.evaluate(()=>window.next0507.disable());
    await expect(main().getByRole('button',{name:'Dictate message'})).toBeDisabled();
   }else await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
   await expect(main().getByRole('button',{name:'Dictate message'})).toHaveAttribute('aria-pressed','false');
   await page.evaluate(()=>window.next0507LateResult());
   row.after=await snapshot();assert.equal(row.after.draft,row.before.draft);
   assert.deepEqual(row.after.selection,row.before.selection);assert.deepEqual((await effects()).calls,[]);
   assert.equal(row.after.controllerCurrent,false);
   const fake=(await effects()).guards.recognitionCalls;assert.equal(fake.filter(e=>e.event==='abort').length,1);
   row.finalAX=await main().ariaSnapshot();
  });
 }
 report.summary={cases:report.cases.length,pass:report.cases.filter(c=>c.status==='PASS').length,
  fail:report.cases.filter(c=>c.status==='FAIL').length,pageErrors:report.pageErrors.length,forbidden:report.forbidden.length};
 console.log(JSON.stringify({...report.summary,failures:report.cases.filter(c=>c.status==='FAIL').map(c=>({id:c.id,error:c.error}))}));
 assert.equal(report.summary.fail,0);assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.forbidden,[]);
}finally{await browser?.close();await vite?.close();
 report.closure={browserDisconnected:browser?!browser.isConnected():true,viteListenerClosed:!vite?.httpServer?.listening};
 report.finishedAt=new Date().toISOString();
 await writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n')}