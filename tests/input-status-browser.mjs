// Rendered source UI with synthetic HTTP/SSE; no model, external push or live permission.
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
import './composer-test-helpers.mjs';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const artifact=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/input-status';await mkdir(artifact,{recursive:true});
const now=Math.floor(Date.now()/1000);
const input={id:'input',inputId:'one',role:'user',via:'text',text:'A short request.',createdAt:now-100,delivery:{status:'accepted'}};
const state={revision:1,settings:{workspace:'/fixture'},runtime:{available:true},view:{navPinned:true},sessions:[{id:'chat',title:'Status fixture',sessionKind:'root',workspace:'/fixture',workspaceId:'project',status:'working',historyManaged:true,historyLoaded:true,messages:[input],workers:[],execution:{turns:[{id:'unrelated',inputId:'other',phase:'running',startedAt:now-999}],nodes:[]}}],workspaces:[{id:'project',name:'Fixture',path:'/fixture',available:true}],selectedSessionId:'chat',selectedWorkspaceId:'project',setup:{providers:[{id:'fixture',module:'provider-fixture',config:{default_model:'fixture-model'}}],providersLoadedAt:1,providersWorkspace:'/fixture'},canvas:{open:false},notificationMessages:[]};
// A notification opens an existing chat. An absent target would render the new
// chat picker and request its unrelated catalog instead of testing navigation.
state.sessions.push({id:'other',title:'Notification target',sessionKind:'root',workspace:'/fixture',workspaceId:'project',
 status:'idle',historyManaged:true,historyLoaded:true,messages:[],workers:[]});
const shell=createShellHttpFixture(()=>state),calls=[],errors=[],retryLayout=[];let vite,browser,page,retryResult='refused',releaseRetry;
const emit=async()=>{const revision=++state.revision;await page.evaluate(s=>window.emitState(s),shell.state());await expect.poll(()=>page.evaluate(()=>window.amplifier.getState().revision)).toBeGreaterThanOrEqual(revision)};
try{
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),cacheDir:artifact+'/vite-cache',server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime']}});await vite.listen();
 browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})});page=await browser.newPage({viewport:{width:1280,height:900},hasTouch:true,isMobile:true});page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(installFixtureEvents);
 await page.addInitScript(()=>{
  window.fixtureNotifications=[];
  window.Notification=class{
   static permission='granted';
   constructor(title,options){this.title=title;this.options=options;window.fixtureNotifications.push(this)}
  };
  Object.defineProperty(navigator,'serviceWorker',{value:{register:async()=>{throw Error('fixture does not register a worker')},getRegistration:async()=>undefined}});
 });
 await page.route('**/api/**',async route=>{
  const path=new URL(route.request().url()).pathname,response=shell.response(route.request());
  if(response!==undefined)return route.fulfill({json:response});
  if(path==='/api/state')return route.fulfill({json:shell.state()});
  if(path==='/api/actions'&&route.request().method()==='GET')return route.fulfill({json:[]});
  if(path!=='/api/actions')return route.fulfill({json:{ok:true}});
  const body=route.request().postDataJSON();calls.push(body);
  if(body.action==='message.edit'){
   assert.deepEqual(body.args,{sessionId:'chat',messageId:'input',text:input.text,mode:'current'});
   assert.equal(Object.hasOwn(body,'expectedRevision'),false);assert.ok(body.id&&body.id!==input.inputId);
   if(retryResult==='refused')return route.fulfill({status:409,json:{accepted:false,error:'The conversation changed. Review it before trying again.'}});
   if(retryResult==='delayed')await new Promise(resolve=>releaseRetry=resolve);
   state.sessions[0].status='working';
   state.sessions[0].messages=[{...input,id:'retried-input',inputId:body.id,inputStatus:{version:1,inputId:body.id,phase:'working',basis:'generation_started',generationId:'new-attempt'}}];
  }
  if(body.action==='view.update')state.view={...state.view,...body.args.patch};
  if(body.action==='session.select'){
   assert.ok(state.sessions.some(row=>row.id===body.args.id),'Notification target is a real fixture conversation');
   state.selectedSessionId=body.args.id;
  }
  state.revision++;return route.fulfill({json:{accepted:true,state:shell.state()}});
 });
 await page.goto(vite.resolvedUrls.local[0]);
 const row=page.locator('[data-message-id="input"]'),status=row.locator('.a-input-status');
 await expect(row).toBeVisible();await expect(status).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Cancel response',exact:true})).toBeVisible();
 const composer=page.getByRole('textbox',{name:'Message Amplifier'});await composer.fill('Another thought while working');
 input.inputStatus={version:1,inputId:'one',phase:'working',basis:'execution',startedAt:now-42,updatedAt:now};
 await emit();await expect(status).toHaveCount(0);
 await expect(row.locator('.a-input-duration')).toHaveCount(0);
 await expect(composer).toHaveDraft('Another thought while working');
 await page.screenshot({path:artifact+'/status-desktop.png'});
 for(const width of [390,320]){
  await page.setViewportSize({width,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const button=row.getByRole('button',{name:'Copy message as Markdown'});
  assert.ok((await button.boundingBox()).height>=44);
  await page.screenshot({path:artifact+`/status-mobile-${width}.png`});
 }
 for(const phase of ['included','queued','waiting','done','unknown']){
  input.inputStatus={...input.inputStatus,phase,endedAt:now,reason:phase==='waiting'?'Waiting for background work.':undefined};
  await emit();await expect(status).toHaveCount(0);
 }
 input.inputStatus={...input.inputStatus,phase:'failed',reason:'Synthetic request failure.'};
 await emit();await expect(status).toHaveAttribute('data-input-phase','failed');
 state.sessions[0].status='error';await emit();
 const retry=row.getByRole('button',{name:'Retry',exact:true});
 await expect(retry).toBeVisible();await expect(retry).toBeEnabled();
 await expect(retry).toHaveAccessibleDescription('Run this message again');
 await expect(status).toHaveJSProperty('open',false);
 assert.ok((await retry.boundingBox()).height>=44);
 // Align actual text, not the differently padded control boxes, at enlarged
 // layout scales and both pointer modes. Opening details must keep the first row.
 const devtools=await page.context().newCDPSession(page);
 for(const touch of [false,true]){
  await devtools.send('Emulation.setTouchEmulationEnabled',{enabled:touch,maxTouchPoints:1});
  assert.equal(await page.evaluate(()=>matchMedia('(pointer:coarse)').matches),touch);
  for(const scheme of ['light','dark'])for(const [width,zoom] of [[1280,1],[1280,1.25],[1280,2],[390,1],[320,1]]){
   await page.emulateMedia({colorScheme:scheme});await page.setViewportSize({width,height:900});
   await page.evaluate(value=>document.documentElement.style.zoom=String(value),zoom);
   for(const open of [false,true]){
    await status.evaluate((element,value)=>element.open=value,open);
    const geometry=await row.locator('.a-input-status-row').evaluate(element=>{
     const textBox=node=>{const range=document.createRange();range.selectNodeContents(node);const box=range.getBoundingClientRect();return {top:box.top,bottom:box.bottom,height:box.height}};
     const label=element.querySelector('summary > span'),button=element.querySelector('.a-input-retry');
     const statusText=textBox(label),retryText=textBox(button),statusFont=getComputedStyle(label),retryFont=getComputedStyle(button);
     return {statusText,retryText,fontSize:[statusFont.fontSize,retryFont.fontSize],fontFamily:[statusFont.fontFamily,retryFont.fontFamily],delta:retryText.bottom-statusText.bottom,buttonHeight:button.getBoundingClientRect().height};
    });
    retryLayout.push({touch,scheme,width,zoom,open,...geometry});
    await writeFile(artifact+'/retry-layout.json',JSON.stringify(retryLayout,null,2));
    assert.equal(geometry.fontSize[0],geometry.fontSize[1],'Status and Retry use the same text size.');
    assert.equal(geometry.fontFamily[0],geometry.fontFamily[1],'Status and Retry use the same text face.');
    assert.ok(Math.abs(geometry.delta)<=1,`Retry text baseline: ${JSON.stringify(retryLayout.at(-1))}`);
    if(touch)assert.ok(geometry.buttonHeight>=44*zoom-1);
   }
   await status.evaluate(element=>element.open=false);
   if((width===1280&&zoom===1)||(touch&&width===320))await row.screenshot({path:artifact+`/retry-${touch?'touch':'mouse'}-${scheme}-${width}.png`});
  }
 }
 await devtools.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
 await page.emulateMedia({colorScheme:'light'});await page.evaluate(()=>document.documentElement.style.zoom='1');
 await page.setViewportSize({width:320,height:844});await status.evaluate(element=>element.open=false);
 await page.screenshot({path:artifact+'/retry-mobile-320.png'});
 await retry.focus();await retry.press('Enter');
 const confirm=row.getByRole('button',{name:'Retry message',exact:true});
 await expect(confirm).toBeVisible();assert.equal(calls.filter(call=>call.action==='message.edit').length,0);
 await emit();await expect(confirm).toBeVisible(); // Unrelated publication does not dismiss confirmation.
 await confirm.focus();await confirm.press('Escape');await expect(confirm).toHaveCount(0);await expect(retry).toBeFocused();
 await retry.press('Enter');await confirm.focus();await confirm.press('Enter');
 await expect(row).toContainText('The conversation changed');
 await expect(retry).toBeEnabled();assert.equal(calls.filter(call=>call.action==='message.edit').length,1);
 await expect(composer).toHaveDraft('Another thought while working');
 retryResult='accepted';await confirm.focus();await confirm.press('Enter');
 await expect(page.locator('[data-message-id="retried-input"]')).toBeVisible();
 await expect(page.locator('.a-input-status')).toHaveCount(0);await expect(page.locator('.a-input-retry-confirm')).toHaveCount(0);
 await expect(composer).toBeFocused();await expect(composer).toHaveDraft('Another thought while working');
 await composer.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement===document.body),false);
 assert.equal(calls.filter(call=>call.action==='message.edit').length,2);
 // A newer keyboard choice wins over a late successful Retry response.
 state.sessions[0].messages=[input];state.sessions[0].status='error';await emit();
 retryResult='delayed';await retry.focus();await retry.press('Enter');await confirm.focus();await confirm.press('Enter');
 await expect.poll(()=>typeof releaseRetry).toBe('function');
 await composer.focus();await composer.press('Tab');
 await page.evaluate(()=>window.retryNewerFocus=document.activeElement);
 assert.equal(await page.evaluate(()=>window.retryNewerFocus===document.body),false);
 releaseRetry();
 await expect(page.locator('[data-message-id="retried-input"]')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>document.activeElement===window.retryNewerFocus)).toBe(true);
 await expect(composer).not.toBeFocused();await expect(composer).toHaveDraft('Another thought while working');
 assert.equal(calls.filter(call=>call.action==='message.edit').length,3);
 state.sessions[0].messages=[input];state.sessions[0].status='working';
 // Correction survives reload; no synthetic session-idle/ambient busy inference.
 input.inputStatus={...input.inputStatus,phase:'done'};await emit();await page.reload();
 await expect(page.locator('[data-message-id="input"] .a-input-status')).toHaveCount(0);
 assert.equal(await page.evaluate(()=>window.fixtureNotifications.length),0);
 // The host's bounded native transcript rows are display-only, but an exact
 // native binding can carry actionable saved failure details, never success prose.
 const saved={id:'native-window:failed',role:'user',displayOnly:true,nativeInputId:'saved',text:'Saved exact request.',inputStatus:{version:1,inputId:'saved',phase:'failed',basis:'execution_observed',startedAt:now-100,updatedAt:now-58,reason:'Saved fixture request failed.'}};
 const controls=[
  ['no-evidence',{inputStatus:undefined,delivery:{status:'accepted'}}],
  ['no-receipt',{inputStatus:undefined}],
  ['unbound',{nativeInputId:undefined,inputId:'saved'}],
  ['ambiguous',{nativeInputAmbiguous:true}],
  ['conflict',{inputId:'other'}],
  ['mismatched',{inputStatus:{...saved.inputStatus,inputId:'other'}}],
  ['unversioned',{inputStatus:{...saved.inputStatus,version:undefined}}],
  ['no-basis',{inputStatus:{...saved.inputStatus,basis:'no_evidence'}}],
  ['observation',{observation:{source:'amplifier-delegate'}}],
  ['peer',{via:'peer',inputOrigin:'peer'}],
 ].map(([name,patch])=>({...saved,...patch,id:'native-window:'+name}));
 const finished={...saved,id:'native-window:done',nativeInputId:'finished',inputStatus:{...saved.inputStatus,inputId:'finished',phase:'done',endedAt:now-50}};
 state.sessions[0].messages=[input,saved,finished,...controls];await emit();
 const savedRow=page.locator('[data-message-id="native-window:failed"]'),savedStatus=savedRow.locator('.a-input-status');
 const checkSaved=async()=>{
  await expect(savedStatus).toHaveAttribute('data-input-phase','failed');
  await expect(savedStatus.locator('summary > [aria-live="polite"][aria-atomic="true"]')).toHaveText('Turn failed');
  await expect(savedStatus.locator('.a-input-duration')).toHaveCount(0);
  await expect(savedStatus.locator('summary')).toHaveAccessibleName(/^Turn failed.*Status observed /);
  await expect(page.locator('[data-message-id="native-window:done"] .a-input-status')).toHaveCount(0);
  for(const control of controls)await expect(page.locator(`[data-message-id="${control.id}"] .a-input-status`)).toHaveCount(0);
  await expect(savedRow.getByRole('button',{name:'Copy message as Markdown'})).toHaveCount(1);
  await expect(savedRow.getByRole('button',{name:/Edit message|Fork conversation|Reply to|React to/})).toHaveCount(0);
 };
 await checkSaved();
 const summary=savedStatus.locator('summary'),explanation='Saved fixture request failed.';
 const detail=savedStatus.locator('.a-input-status-detail');
 await summary.focus();
 for(const key of ['Enter','Space']){
  await expect(detail).toBeHidden();assert.ok(!(await savedStatus.ariaSnapshot()).includes(explanation));
  await summary.press(key);await expect(savedStatus).toHaveJSProperty('open',true);
  await expect(detail).toBeVisible();assert.ok((await savedStatus.ariaSnapshot()).includes(explanation));
  await expect(summary).toBeFocused();
  await summary.press(key);await expect(savedStatus).toHaveJSProperty('open',false);
  await expect(detail).toBeHidden();assert.ok(!(await savedStatus.ariaSnapshot()).includes(explanation));
  await expect(summary).toBeFocused();
 }
 await page.waitForTimeout(1200);await checkSaved();
 await page.reload();await checkSaved();
 state.notificationSettings={desktop:true,needsInput:false,preview:true};
 state.attention={items:[{id:'question:disabled',sessionId:'other',fingerprint:'disabled-v1',detail:'Private disabled question'}]};
 await emit();assert.equal(await page.evaluate(()=>window.fixtureNotifications.length),0);
 state.notificationSettings.needsInput=true;
 await emit();assert.equal(await page.evaluate(()=>window.fixtureNotifications.length),0); // No replay on opt-in.
 state.attention.items.push({id:'question:q1',sessionId:'other',fingerprint:'q1v1',detail:'Private question'});
 await emit();await expect.poll(()=>page.evaluate(()=>window.fixtureNotifications.length)).toBe(1);
 assert.equal(await page.evaluate(()=>window.fixtureNotifications[0].options.body),'Amplifier needs your input.');
 await emit();assert.equal(await page.evaluate(()=>window.fixtureNotifications.length),1);
 // A visible selected-chat event is suppressed, not deferred until hidden.
 state.attention.items.push({id:'question:visible',sessionId:'chat',fingerprint:'visible-v1'});
 await emit();assert.equal(await page.evaluate(()=>window.fixtureNotifications.length),1);
 const messages=page.getByRole('log',{name:'Conversation messages'});
 await expect(messages).toHaveAttribute('data-session-id','chat');
 assert.equal(await page.evaluate(()=>window.amplifier.getState().selectedSessionId),'chat');
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'))});
 await emit();assert.equal(await page.evaluate(()=>window.fixtureNotifications.length),1); // No replay on hiding.
 state.attention.items.push({id:'question:q2',sessionId:state.selectedSessionId,fingerprint:'q2v1',detail:'Private selected-chat question'});
 input.inputStatus={...input.inputStatus,phase:'failed'}; // Detect a render improperly advancing while hidden.
 await emit();await expect.poll(()=>page.evaluate(()=>window.fixtureNotifications.length)).toBe(2);
 assert.deepEqual(await page.evaluate(()=>({hidden:document.hidden,selected:window.amplifier.getState().selectedSessionId,target:window.fixtureNotifications[1].options.data.sessionId,body:window.fixtureNotifications[1].options.body})),{hidden:true,selected:'chat',target:'chat',body:'Amplifier needs your input.'});
 await expect(messages).toHaveAttribute('data-session-id','chat');
 await expect(status).toHaveCount(0); // Notification arrived before foreground/render.
 await emit();assert.equal(await page.evaluate(()=>window.fixtureNotifications.length),2);
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>false});document.dispatchEvent(new Event('visibilitychange'))});
 await expect(status).toHaveAttribute('data-input-phase','failed');
 assert.equal(await page.evaluate(()=>window.fixtureNotifications.length),2);
 const clickStart=calls.length;
 await page.evaluate(()=>window.fixtureNotifications[0].onclick());
 await expect.poll(()=>calls.filter(c=>c.action==='session.select').map(c=>c.args.id)).toEqual(['other']);
 await expect.poll(()=>calls.slice(clickStart).some(c=>c.action==='view.update'&&c.args.patch.mode==='text')).toBe(true);
  await expect(messages).toHaveAttribute('data-session-id','other');
  assert.ok(calls.slice(clickStart).every(c=>['session.select','view.update'].includes(c.action)||
   c.action==='computers.list'&&c.args.sessionId==='other'),JSON.stringify(calls.slice(clickStart)));
 assert.deepEqual(calls.filter(c=>['conversation.send','conversation.retry','approval.respond','question.answer','question.cancel','question.supersede','message.react'].includes(c.action)),[]);
 await page.reload();await expect(page.locator('[data-part="app"]')).toBeVisible();
 assert.equal(await page.evaluate(()=>window.fixtureNotifications.length),0); // Existing attention is not replayed on opening.
 assert.deepEqual(errors,[]);
 await writeFile(artifact+'/input-status-browser.json',JSON.stringify({passed:true,widths:[1280,390,320],retryLayout,cases:['retry-text-baseline-light-dark-zoom-touch-mouse-expanded','quiet-host-receipt','quiet-execution-observations','quiet-included-done-unknown','actionable-failure','visible-retry','retry-confirmation-before-effect','retry-confirmation-survives-unrelated-publication','retry-escape','retry-refusal-no-auto-resend','retry-exact-edit-envelope','retry-preserves-draft','retry-keyboard-focus-and-next-tab','retry-delayed-result-keeps-newer-focus','retry-clean-replacement','cancel-response-label','keyboard-enter-space-failure-disclosure','failure-explanation-expanded-only','disclosure-focus-retained','draft-while-working','status-corrections','reload','touch-targets','native-saved-exact-failure','native-saved-no-timer','native-saved-quiet-terminal','native-saved-no-fallback','native-saved-unbound-ambiguous-conflict','native-saved-malformed-evidence','native-saved-observation-peer-excluded','native-saved-copy-only','native-saved-reload','opt-in-decision-notice','no-replay-on-opt-in','visible-selected-chat-suppressed','no-replay-on-hiding','hidden-selected-chat-notice-before-render','generic-decision-body-with-preview','dedup','no-replay-on-foreground-or-reload','click-is-navigation-only','only-explicit-restart'],actionNames:calls.map(call=>call.action),pageErrorCount:errors.length},null,2));
 console.log('Input status browser passed, including explicit confirmed Retry, clean replacement and Cancel response (synthetic peer, no provider or push).');
}catch(error){
 await writeFile(artifact+'/input-status-failure.json',JSON.stringify({error:String(error.stack||error),calls,errors,
  selectedSessionId:state.selectedSessionId,sessionIds:state.sessions.map(row=>row.id)},null,2));
 throw error;
}finally{await browser?.close();await vite?.close()}
