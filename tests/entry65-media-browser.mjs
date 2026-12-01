// Frozen ED22 client-media leaves, real consumers and inert literal producers.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {installMediaGuards} from './entry65-media-guards.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),out=process.env.MEDIA_OUTPUT;
assert.ok(out?.startsWith('/'),'MEDIA_OUTPUT absolute local directory required');
assert.equal(process.getuid(),65534);await mkdir(out,{recursive:true});
const report={schema:1,source:process.env.MEDIA_SOURCE,frozenSha256:'2f0ad80ff7e04b739d9449469a3b0994148cb67636dd34220a6b036c121f67f8',tier:'ACTUAL COMPONENTS / CONTROLLERS / INERT FAKE APIS',cases:[],errors:[],forbidden:[],limits:['No actual device/media/grant/capture/provider/paid/model/send/Stop effects. Fake callbacks counted.','DOM geometry and AX only; no pixels/AT/physical zoom or conformance.','Four dictation main caller causes are qualified by separate fullApp native HTTP SSE runner.']};
report.hashes=Object.fromEntries(await Promise.all(['src/voice.js','src/voice-visual.js','src/voice-visual.jsx','src/work-shell.jsx','src/dictation.js','src/dictation-controls.jsx','src/call-audio-session.js','src/call-wake-lock.js','src/voice-work-message.jsx','src/voice-work-message.js','tests/entry65-media-guards.mjs','tests/entry65-media-browser.mjs','tests/fixtures/entry65-media.jsx','tests/fixtures/entry65-media.html','package-lock.json','build-inputs.lock.json'].map(async p=>[p,createHash('sha256').update(await readFile(join(root,p))).digest('hex')])));
let vite,browser,page,context;
const allContexts=[];
const snapshot=()=>page.evaluate(()=>window.mediaHarness.snapshot());
const button=name=>page.getByRole('button',{name,exact:true});
async function open(surface,options={}){
 if(context)await context.close();context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});allContexts.push(context);
 await context.addInitScript(installMediaGuards,options);
 await context.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==new URL(vite.resolvedUrls.local[0]).origin||u.pathname.startsWith('/api/')){report.forbidden.push(u.origin+u.pathname);return r.abort()}return r.continue()});
 page=await context.newPage();page.setDefaultTimeout(7000);page.on('pageerror',e=>report.errors.push(e.message));
 await page.goto(vite.resolvedUrls.local[0]+'tests/fixtures/entry65-media.html?surface='+surface);await page.waitForFunction(()=>window.mediaHarness?.snapshot);
}
const effects=()=>page.evaluate(()=>({calls:window.mediaHarness.calls,requests:window.mediaHarness.requests,draftChanges:window.mediaHarness.draftChanges,errors:window.mediaHarness.errors,realAttempts:window.mediaGuards.realAttempts,fakeCalls:window.mediaGuards.fakeCalls}));
async function check(id,variant,fn){const key='ED22.device.'+id+'::'+variant;if(process.env.MEDIA_FILTER&&!key.includes(process.env.MEDIA_FILTER))return;if(process.env.MEDIA_EXCLUDE&&new RegExp(process.env.MEDIA_EXCLUDE).test(key))return;const row={id:'ED22.device.'+id,variant,status:'RUNNING'};report.cases.push(row);try{await fn(row);row.final=await snapshot();row.effects=await effects();assert.deepEqual(row.effects.realAttempts,[]);row.status='PASS'}catch(e){row.status='FAIL';row.error=e.message;try{row.failure={snapshot:await snapshot(),effects:await effects(),dom:await page.locator('main').innerText()}}catch{}}await writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n')}
const start=async()=>{await button('Start fake call').click();await expect.poll(async()=>(await snapshot()).voice.status).toBe('connected')};
async function choose(){await button('Choose screen source').click();await expect.poll(async()=>(await snapshot()).visual.status).toBe('ready')}
try{
 vite=await createServer({configFile:false,root,cacheDir:out+'/vite-cache',server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{entries:['tests/fixtures/entry65-media.html'],include:['react','react-dom/client','react/jsx-dev-runtime','lucide-react']}});await vite.listen();
 browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--renderer-process-limit=2','--no-zygote','--no-sandbox','--disable-dev-shm-usage']});
 for(const mode of ['cancel','deny','error'])await check('screen-sharing.choose-source-cancel-deny',mode,async row=>{
  await open('screen');await page.evaluate(mode=>{window.mediaGuards.pickerMode='hold';window.mediaGuards.pendingMode=mode},mode);
  await button('Choose screen source').click();await expect(button('Choose screen source')).toBeDisabled();await expect(button('Capture screen')).toBeDisabled();
  assert.equal((await snapshot()).visual.status,'choosing');
  await page.evaluate(mode=>window.mediaGuards.rejectPicker(mode==='error'?Error('Literal picker failed'):new DOMException('Literal '+mode,mode==='deny'?'NotAllowedError':'AbortError')),mode);
  await expect.poll(async()=>(await snapshot()).visual.status).toBe('error');
  await expect(page.getByRole('alert')).toContainText(mode==='error'?'Literal picker failed':'Literal '+mode);
  if(mode==='deny')await expect(page.getByRole('status').filter({hasText:'Screen permission was not granted.'})).toBeVisible();
  assert.equal((await effects()).requests.filter(r=>r.path.endsWith('/grant')).length,0);assert.equal((await snapshot()).visual.source,null);row.beforeGrant='none';
 });
 for(const kind of ['browser','window','monitor'])await check('screen-sharing.choose-source-cancel-deny','literal-'+kind,async()=>{await open('screen');await page.evaluate(k=>window.mediaGuards.displaySurface=k,kind);await choose();assert.equal((await snapshot()).visual.source.kind,kind);assert.equal((await effects()).requests.filter(r=>r.path.endsWith('/grant')).length,1)});
 // v46 parent correction supersedes the frozen preservation phrase: replacing
 // a source stops first, and cancellation must leave no prior or new sharing.
 for(const mode of ['cancel','deny','error'])await check('screen-sharing.choose-source-cancel-deny','replacement-stop-first-'+mode,async row=>{
  await open('screen');await choose();row.before=await snapshot();
  const start=(await effects()).fakeCalls.length;
  await page.evaluate(()=>window.mediaGuards.pickerMode='hold');await button('Choose screen source').click();
  await expect(button('Choose screen source')).toBeDisabled();await expect(button('Capture screen')).toBeDisabled();
  await expect(page.getByRole('status',{name:'Screen sharing active'})).toHaveCount(0);
  assert.equal((await snapshot()).grant,null);assert.equal((await snapshot()).tracks[0].stops,1);
  row.pendingAX=await page.locator('main').ariaSnapshot();
  await page.evaluate(mode=>window.mediaGuards.rejectPicker(mode==='error'?Error('Literal replacement failed'):new DOMException('Literal '+mode,mode==='deny'?'NotAllowedError':'AbortError')),mode);
  await expect(page.getByRole('alert')).toBeVisible();
  const after=await snapshot();assert.equal(after.visual.status,'error');assert.equal(after.visual.source,null);assert.equal(after.grant,null);assert.equal(after.tracks[0].stops,1);
  const timeline=(await effects()).fakeCalls.slice(start),stopIndex=timeline.findIndex(c=>c.name==='track.stop'),revokeIndex=timeline.findIndex(c=>c.name==='literal.request'&&c.args.path.endsWith('/revoke')),pickerIndex=timeline.findIndex(c=>c.name==='fake.getDisplayMedia');
  assert.ok(stopIndex>=0&&revokeIndex>stopIndex&&pickerIndex>revokeIndex);
  assert.equal((await effects()).requests.filter(r=>r.path.endsWith('/grant')).length,1);
  await expect(page.getByRole('status',{name:'Screen sharing active'})).toHaveCount(0);await expect(button('Capture screen')).toBeDisabled();
  if(mode==='deny')await expect(page.getByRole('status').filter({hasText:'Screen permission was not granted.'})).toBeVisible();
  row.supersession='v46: stop-first, not source preservation';row.timeline=timeline;
 });
 await check('screen-sharing.capture-stop-indicator','explicit-capture-close-keyboard-stop',async row=>{
  await open('screen');await expect(button('Capture screen')).toBeDisabled();await choose();
  assert.equal((await effects()).requests.filter(r=>r.path.endsWith('/complete')).length,0);
  await button('Capture screen').click();await expect.poll(async()=>(await effects()).requests.filter(r=>r.path.endsWith('/complete')).length).toBe(1);
  assert.ok((await effects()).requests.find(r=>r.path.endsWith('/complete')).body.image);assert.equal((await effects()).fakeCalls.filter(c=>c.name==='fake.grabFrame').length,1);
  await button('Toggle controls').click();await expect(page.getByRole('region',{name:'Computer use'})).toHaveCount(0);const strip=page.getByRole('status',{name:'Screen sharing active'});await expect(strip).toBeVisible();
  await button('Stop sharing').focus();await page.keyboard.press('Enter');await expect(strip).toHaveCount(0);
  assert.equal((await snapshot()).tracks[0].stops,1);assert.equal((await effects()).calls.at(-1).action,'computer.visual.revoke');row.order=(await effects()).fakeCalls;
  const stopped=row.order.findIndex(c=>c.name==='track.stop'),revoked=row.order.findIndex(c=>c.name==='literal.request'&&c.args.path.endsWith('/revoke'));assert.ok(stopped>=0&&revoked>stopped,'Local fake track stops before revoke request');
 });
 for(const code of ['none','unsupported','backend_not_installed','available'])await check('screen-sharing.native-host-check',code,async row=>{
  await open('screen');await page.evaluate(code=>window.mediaGuards.native={available:code==='available',status:code==='available'?'available':'unavailable',code,host:{id:'literal-host',label:'Literal named desktop host'},hostInstanceId:'literal-instance'},code);
  await button('Check desktop host').click();await expect(page.getByRole('status').filter({hasText:'Desktop host:'})).toBeVisible();
  assert.equal((await effects()).requests.length,1);assert.equal((await snapshot()).grant,null);assert.equal((await effects()).fakeCalls.filter(c=>c.name==='fake.getDisplayMedia').length,0);
  if(code==='unsupported')await expect(page.locator('main')).toContainText('The native source requires a local macOS host. Choose a browser screen source instead.');
  if(code==='backend_not_installed')await expect(page.locator('main')).toContainText('The optional native-desktop library is missing from the serving app environment; a worker installation does not supply it.');
  if(code==='none')await expect(page.locator('main')).toContainText('Checking does not request permission or capture the screen.');
  if(code!=='available'){await button('Open desktop setup').click();assert.deepEqual((await effects()).calls.at(-1),{action:'view.update',args:{patch:{panel:'settings',settingsSection:'setup',settingsExpanded:['desktop']}}});}
  else await expect(page.getByRole('button',{name:/Allow foreground snapshots/})).toBeEnabled();row.native=(await snapshot()).visual.native;
 });
 for(const boundary of ['expiry','session','disconnect','ended','latepicker','native-permission','native-cancel','native-allow'])await check('screen-sharing.snapshot-grant-expiry',boundary,async row=>{
  await open('screen');
  if(boundary==='native-permission'||boundary==='native-cancel'){
   await page.evaluate(boundary=>{window.mediaGuards.native={available:true,host:{id:'literal-host',label:'Literal named desktop host'},hostInstanceId:'literal-instance'};window.mediaGuards.grantReject=boundary==='native-permission';window.mediaGuards.grantCancel=boundary==='native-cancel'},boundary);await button('Check desktop host').click();await page.getByRole('button',{name:/Allow foreground snapshots/}).click();await expect(page.getByRole('alert')).toHaveText(boundary==='native-cancel'?'Literal native canceled':'Literal permission error');assert.equal((await snapshot()).grant,null);return;
  }
  if(boundary==='native-allow'){
   await page.evaluate(()=>window.mediaGuards.native={available:true,host:{id:'literal-host',label:'Literal named desktop host'},hostInstanceId:'literal-instance'});await button('Check desktop host').click();await page.getByRole('button',{name:/Allow foreground snapshots/}).click();await expect.poll(async()=>(await snapshot()).visual.status).toBe('ready');assert.deepEqual((await effects()).requests.find(r=>r.path.endsWith('/grant')).body.source,{kind:'native-foreground',hostId:'literal-host',hostInstanceId:'literal-instance'});assert.equal((await effects()).fakeCalls.filter(c=>c.name==='fake.getDisplayMedia').length,0);assert.equal((await effects()).requests.filter(r=>r.path.endsWith('/complete')).length,0);return;
  }
  if(boundary==='latepicker'){await page.evaluate(()=>{window.mediaGuards.pickerMode='hold';window.mediaHarness.client.sync(null,true,{})});await button('Choose screen source').click();await page.evaluate(()=>{window.mediaHarness.switch('media-chat-two');window.mediaGuards.resolvePicker()});await expect(page.getByRole('alert')).toContainText('changed');assert.equal((await snapshot()).tracks[0].stops,1);return;}
  if(boundary==='expiry')await page.clock.install();
  await choose();
  if(boundary==='expiry'){
   await expect(page.getByRole('region',{name:'Computer use'})).toContainText('15 minutes');await button('Capture screen').click();await expect(page.getByRole('region',{name:'Computer use'})).toContainText('30 seconds');
   row.expiry=(await snapshot()).grant.expiresAt;await page.clock.fastForward(900001);
  }else if(boundary==='session')await page.evaluate(()=>window.mediaHarness.switch('media-chat-two'));
  else if(boundary==='disconnect')await page.evaluate(()=>window.mediaHarness.disconnect());
  else await page.evaluate(()=>{const t=window.mediaGuards.screenTracks[0];t.readyState='ended';t.dispatchEvent(new Event('ended'))});
  await expect.poll(async()=>(await snapshot()).visual.status).toBe('idle');assert.equal((await snapshot()).grant,null);assert.equal((await snapshot()).tracks[0].stops,1);
 });
 for(const phase of ['picker','grant','native-grant'])for(const boundary of ['disconnect','A-B-A'])await check('screen-sharing.snapshot-grant-expiry','pending-'+phase+'-'+boundary,async row=>{
  await open('screen');
  if(phase==='native-grant'){
   await page.evaluate(()=>{window.mediaGuards.native={available:true,host:{id:'literal-host',label:'Literal named desktop host'},hostInstanceId:'literal-instance'};window.mediaGuards.grantHold=true});
   await button('Check desktop host').click();await page.getByRole('button',{name:/Allow foreground snapshots/}).click();
  }else{
   await page.evaluate(phase=>{window.mediaGuards.pickerMode=phase==='picker'?'hold':'resolve';window.mediaGuards.grantHold=phase==='grant'},phase);await button('Choose screen source').click();
  }
  await page.waitForFunction(phase=>typeof (phase==='picker'?window.mediaGuards.resolvePicker:window.mediaGuards.resolveGrant)==='function',phase);
  await page.evaluate(boundary=>{if(boundary==='disconnect')window.mediaHarness.disconnect();else{window.mediaHarness.switch('media-chat-two');window.mediaHarness.switch('media-chat-one')}},boundary);
  if(phase==='grant')assert.equal((await snapshot()).tracks[0].stops,1);
  await page.evaluate(phase=>(phase==='picker'?window.mediaGuards.resolvePicker:window.mediaGuards.resolveGrant)(),phase);
  await expect(page.getByRole('alert')).toContainText('changed');assert.equal((await snapshot()).visual.status,'idle');assert.equal((await snapshot()).grant,null);
  assert.ok((await snapshot()).tracks.every(t=>t.stops===1));await expect(page.getByRole('status',{name:'Screen sharing active'})).toHaveCount(0);
  const requests=(await effects()).requests;assert.equal(requests.filter(r=>r.path.endsWith('/grant')).length,phase==='picker'?0:1);assert.equal(requests.filter(r=>r.path.endsWith('/revoke')).length,phase==='picker'?0:1);
  await page.evaluate(()=>window.mediaHarness.client.sync(null,true,{}));assert.equal((await snapshot()).grant,null);row.afterReconnect=await snapshot();
 });
 await check('screen-sharing.snapshot-grant-expiry','old-track-ended-fenced',async()=>{
  await open('screen');await choose();await choose();const grant=(await snapshot()).grant;
  await page.evaluate(()=>window.mediaGuards.screenTracks[0].dispatchEvent(new Event('ended')));
  assert.deepEqual((await snapshot()).grant,grant);assert.equal((await snapshot()).tracks[1].stops,0);await expect(page.getByRole('status',{name:'Screen sharing active'})).toBeVisible();
  await page.evaluate(()=>window.mediaGuards.screenTracks[1].dispatchEvent(new Event('ended')));await expect(page.getByRole('status',{name:'Screen sharing active'})).toHaveCount(0);
 });
 for(const mode of ['mic-denied','connect-refused','connect-resolve'])await check('voice-call.fake-lifecycle',mode,async row=>{
  await open('voice');await page.evaluate(mode=>{if(mode==='mic-denied')window.mediaGuards.micMode='deny';else window.mediaGuards.connectMode=mode==='connect-refused'?'reject':'hold'},mode);await button('Start fake call').click();
  if(mode==='connect-resolve'){await expect.poll(async()=>(await effects()).requests.filter(r=>r.path.endsWith('/connect')).length).toBe(1);assert.equal((await snapshot()).voice.status,'connecting');await button('Start fake call').click();assert.equal((await effects()).requests.filter(r=>r.path.endsWith('/connect')).length,1);await page.evaluate(()=>window.mediaGuards.resolveConnect());await expect.poll(async()=>(await snapshot()).voice.status).toBe('connected');await button('End call').click();await expect.poll(async()=>(await snapshot()).voice.status).toBe('ended');assert.equal((await effects()).requests.filter(r=>r.path.endsWith('/end')).length,1);assert.equal((await snapshot()).work,'working');}
  else {await expect.poll(async()=>(await snapshot()).voice.status).toBe('error');await expect(page.getByRole('alert')).toContainText(mode==='mic-denied'?'Microphone access was declined':'Literal connect refused');assert.equal((await effects()).requests.filter(r=>r.path.endsWith('/end')).length,0);}
 });
 await check('voice-call.mute-and-stopwork','separate-mute-stop-end',async row=>{
  await open('voice');await start();await button('Mute microphone').focus();await page.keyboard.press('Enter');await expect(button('Unmute microphone')).toBeVisible();assert.equal((await snapshot()).track.enabled,false);assert.equal((await snapshot()).work,'working');
  await button('Unmute microphone').click();assert.equal((await snapshot()).track.enabled,true);await button('Stop work').focus();await page.keyboard.press('Space');await expect(button('Stopping work…')).toBeDisabled();await page.keyboard.press('Space');
  assert.deepEqual((await effects()).calls.filter(c=>c.action==='conversation.stop'),[{action:'conversation.stop',args:{sessionId:'media-chat-one'}}]);assert.equal((await snapshot()).voice.status,'connected');
  await button('End call').click();await expect.poll(async()=>(await snapshot()).voice.status).toBe('ended');assert.equal((await snapshot()).work,'stopping');row.ax=await page.locator('main').ariaSnapshot();
 });
 await check('voice-call.mute-and-stopwork','literal-stop-refusal',async()=>{await open('voice');await start();await page.evaluate(()=>window.mediaGuards.stopReject=true);await button('Stop work').click();await expect(page.getByRole('alert')).toHaveText('Literal Stop work refused');assert.equal((await snapshot()).voice.status,'connected');await expect(button('Stop work')).toBeEnabled()});
 for(const type of ['control','media'])await check('voice-call.control-media-reconnect',type,async row=>{
  await open('voice');await start();await button('Mute microphone').click();
  await page.evaluate(type=>{if(type==='control')window.mediaHarness.client.sync({id:'literal-call',status:'connected'},false);else{const p=window.mediaGuards.peers[0];p.connectionState='disconnected';p.dispatchEvent(new Event('connectionstatechange'))}},type);
  await expect(page.locator('main')).toContainText(type==='control'?'Reconnecting to Amplifier. Mute and End call remain available.':'Voice audio is reconnecting.');await expect(button('End call')).toBeEnabled();await expect(button('Unmute microphone')).toBeEnabled();assert.equal((await snapshot()).voice.muted,true);
  await page.evaluate(type=>{if(type==='control')window.mediaHarness.client.sync({id:'literal-call',status:'connected'},true);else{const p=window.mediaGuards.peers[0];p.connectionState='connected';p.dispatchEvent(new Event('connectionstatechange'))}},type);
  assert.equal((await effects()).requests.filter(r=>r.path.endsWith('/connect')).length,1);assert.equal((await snapshot()).track.enabled,false);row.recovered=await snapshot();
 });
 await check('voice-call.audio-resume','interrupted-ended-playback-blocked',async row=>{
  await open('voice');await page.evaluate(()=>window.mediaGuards.playReject=true);await start();await expect(button('Resume audio')).toBeVisible();
  const count=(await effects()).fakeCalls.filter(c=>c.name==='fake.audio.play').length;await page.evaluate(()=>window.mediaGuards.playReject=false);await button('Resume audio').focus();await page.keyboard.press('Enter');await expect(button('Resume audio')).toHaveCount(0);assert.equal((await effects()).fakeCalls.filter(c=>c.name==='fake.audio.play').length,count+1);
  await page.evaluate(()=>{navigator.audioSession.state='interrupted';navigator.audioSession.dispatchEvent(new Event('statechange'))});await expect(page.locator('main')).toContainText('Call audio interrupted by your device');
  await page.evaluate(()=>{navigator.audioSession.state='active';navigator.audioSession.dispatchEvent(new Event('statechange'));const t=window.mediaGuards.audioTracks[0];t.muted=true;t.dispatchEvent(new Event('mute'))});await expect(page.locator('main')).toContainText('Microphone temporarily unavailable.');
  await page.evaluate(()=>{const t=window.mediaGuards.audioTracks[0];t.readyState='ended';t.dispatchEvent(new Event('ended'))});await expect(page.locator('main')).toContainText('Microphone stopped. End this call and start again.');row.ax=await page.locator('main').ariaSnapshot();
  assert.equal((await effects()).requests.filter(r=>r.path.endsWith('/connect')).length,1);
  await button('End call').click();await expect.poll(async()=>(await snapshot()).voice.status).toBe('ended');await start();assert.equal((await effects()).requests.filter(r=>r.path.endsWith('/connect')).length,2);
 });
 for(const mode of ['resolve','reject','unsupported'])await check('voice-call.wake-lock',mode,async row=>{
  await open('voice',{wakeMode:mode});await start();if(mode==='resolve'){
   await expect(button('Screen staying awake')).toHaveAttribute('aria-pressed','true');assert.equal((await effects()).fakeCalls.filter(c=>c.name==='fake.wake.request').length,1);
   await page.evaluate(()=>{window.mediaGuards.visibility('hidden');window.mediaGuards.sentinels[0].release()});await expect(button('Keep screen awake')).toBeVisible();await expect(page.locator('main')).toContainText('Screen may lock.');
   await page.evaluate(()=>{window.mediaGuards.visibility('hidden');window.mediaGuards.visibility('visible')});await expect(button('Screen staying awake')).toBeVisible();assert.equal((await effects()).fakeCalls.filter(c=>c.name==='fake.wake.request').length,2);
   await button('Screen staying awake').click();await expect(button('Keep screen awake')).toHaveAttribute('aria-pressed','false');await button('Keep screen awake').click();await expect(button('Screen staying awake')).toHaveAttribute('aria-pressed','true');
  }else{await expect(page.locator('main')).toContainText('Screen may lock.');await expect(button('Keep screen awake')).toHaveAttribute('aria-pressed','true');assert.equal((await snapshot()).voice.wakeLock,mode==='reject'?'unavailable':'unsupported');}row.heldLocks=await page.evaluate(()=>window.mediaGuards.sentinels.filter(s=>!s.released).length);assert.ok(row.heldLocks<=1);row.ax=await page.locator('main').ariaSnapshot();
 });
 await check('voice-call.voice-work-transcript','keyboard-disclosure',async row=>{await open('voice');const summary=page.getByRole('button',{name:/Amplifier result From your voice request/});await expect(summary).toHaveAttribute('aria-expanded','false');await expect(page.getByText('Literal public result only',{exact:true})).toHaveCount(0);await summary.focus();await page.keyboard.press('Enter');await expect(summary).toHaveAttribute('aria-expanded','true');await expect(page.getByRole('region')).toHaveText('Literal public result only');await expect(page.getByText('Literal public result only',{exact:true})).toHaveCount(1);assert.doesNotMatch(await page.locator('body').innerText(),/PRIVATE_CHUNK_MUST_NOT_RENDER/);await page.keyboard.press('Space');await expect(summary).toHaveAttribute('aria-expanded','false');assert.deepEqual((await effects()).calls,[]);row.ax=await page.locator('main').ariaSnapshot()});
 await check('dictation.append-and-stop-positive','latest-draft-final-interim-dedup-stop',async row=>{
  await open('dictation');const field=page.getByRole('textbox',{name:'Message Amplifier'});await field.fill('Latest typed draft');await field.evaluate(n=>n.setSelectionRange(0,6));row.before=await snapshot();await button('Dictate message').click();await page.evaluate(()=>window.mediaGuards.emit('interim ignored',{final:false}));await expect(field).toHaveValue('Latest typed draft');await field.fill('Changed while listening');await page.evaluate(()=>{window.mediaGuards.emit('final words');window.mediaGuards.emit('final words')});await expect(field).toHaveValue('Changed while listening final words');await page.evaluate(()=>window.mediaGuards.emit(', punctuation',{index:1}));await expect(field).toHaveValue('Changed while listening final words, punctuation');row.afterAppend=await snapshot();await button('Stop dictation').focus();await page.keyboard.press('Enter');await expect(button('Dictate message')).toHaveAttribute('aria-pressed','false');assert.equal((await effects()).fakeCalls.filter(c=>c.name==='fake.recognition.stop').length,1);assert.deepEqual((await effects()).calls,[]);row.selectionPromise='append to latest draft; React field selection recorded, no caret insertion claim';
 });
 for(const platform of ['desktop','ios','android','no-api','ipad-touch'])await check('dictation.visibility-choices',platform,async row=>{
  await open('dictation',platform==='ios'?{ua:'iPhone'}:platform==='android'?{ua:'Android'}:platform==='no-api'?{noRecognition:true}:platform==='ipad-touch'?{ua:'Macintosh',platform:'MacIntel',touch:5}:{});
  const select=page.getByRole('combobox',{name:'Microphone in the message box'});for(const pref of ['auto','show','hide']){await select.selectOption(pref);await expect(button('Dictate message')).toHaveCount(platform==='no-api'||pref==='hide'||pref==='auto'&&platform!=='desktop'?0:1);assert.equal(await page.evaluate(()=>localStorage.getItem('amplifier.dictation.visibility')),pref)}
  await page.evaluate(()=>window.mediaGuards.storageReject=true);await select.selectOption('show');await expect(page.getByRole('alert')).toContainText('Could not save this preference');await expect(select).toHaveValue('hide');row.ax=await page.locator('main').ariaSnapshot();
 });
 await check('dictation.visibility-choices','hide-while-listening-late-result',async()=>{
  await open('dictation');await button('Dictate message').click();await page.getByRole('combobox',{name:'Microphone in the message box'}).selectOption('hide');await expect(button('Stop dictation')).toHaveCount(0);await page.evaluate(()=>window.mediaGuards.emit('LATE HIDDEN TEXT',{late:true}));await expect(page.getByRole('textbox')).toHaveValue('Typed draft');assert.equal((await effects()).fakeCalls.filter(c=>c.name==='fake.recognition.abort').length,1);assert.deepEqual((await effects()).calls,[]);
 });
 for(const [surface,leaf] of [['screen','screen-sharing'],['voice','voice-call'],['dictation','dictation']])for(const width of [320,1440])for(const stateClass of ['active','pending','error'])await check(leaf+'.sensory-reflow-remainder','DOM-AX-'+width+'-'+stateClass,async row=>{
  await open(surface);await page.setViewportSize({width,height:1000});await page.emulateMedia({forcedColors:'active',reducedMotion:'reduce'});
  if(surface==='screen'){
   if(stateClass==='active'){await choose();await button('Capture screen').click();}
   else {await page.evaluate(stateClass=>window.mediaGuards.pickerMode=stateClass==='pending'?'hold':'error',stateClass);await button('Choose screen source').click();if(stateClass==='pending')await expect(button('Choose screen source')).toBeDisabled();else await expect(page.getByRole('alert')).toHaveText('Literal picker failed');}
  }
  if(surface==='voice'){
   if(stateClass==='active'){await page.evaluate(()=>window.mediaGuards.playReject=true);await start();await button('Mute microphone').click();await page.evaluate(()=>window.mediaHarness.client.sync({id:'literal-call',status:'connected'},false));}
   else {await page.evaluate(stateClass=>window.mediaGuards.connectMode=stateClass==='pending'?'hold':'reject',stateClass);await button('Start fake call').click();if(stateClass==='pending')await expect.poll(async()=>(await snapshot()).voice.status).toBe('connecting');else await expect(page.getByRole('alert')).toHaveText('Literal connect refused');}
  }
  if(surface==='dictation'){
   if(stateClass!=='error')await button('Dictate message').click();
   else {await page.evaluate(()=>window.mediaGuards.storageReject=true);await page.getByRole('combobox',{name:'Microphone in the message box'}).selectOption('hide');await expect(page.getByRole('alert')).toContainText('Could not save this preference.');}
  }
  await page.addStyleTag({content:'html{font-size:200% !important} #amp-one *{line-height:1.5 !important;letter-spacing:.12em !important;word-spacing:.16em !important} #amp-one p{margin-bottom:2em !important}'});
  row.media=await page.evaluate(()=>({forced:matchMedia('(forced-colors:active)').matches,reduced:matchMedia('(prefers-reduced-motion:reduce)').matches,font:getComputedStyle(document.documentElement).fontSize}));assert.deepEqual(row.media,{forced:true,reduced:true,font:'32px'});
  const controls=page.locator('main button:visible,main select:visible,main textarea:visible');row.controls=[];
  for(let i=0;i<await controls.count();i++){const c=controls.nth(i);if(await c.isDisabled())continue;await c.focus();await expect(c).toBeFocused();await c.scrollIntoViewIfNeeded();const geo=await c.evaluate(n=>{const r=n.getBoundingClientRect(),s=getComputedStyle(n);return {name:n.getAttribute('aria-label')||n.textContent||n.tagName,left:r.left,right:r.right,width:r.width,height:r.height,outline:s.outlineStyle,scroll:n.scrollWidth,client:n.clientWidth}});row.controls.push(geo);assert.ok(geo.left>=-1&&geo.right<=width+1,'Control horizontally clipped '+JSON.stringify(geo));assert.ok(geo.height>0);assert.ok(geo.scroll<=geo.client+2,'Control text overflow '+JSON.stringify(geo));}
  await button('Keyboard start').focus();row.keyboardFocus=[];
  for(let i=0;i<row.controls.length;i++){
   await page.keyboard.press('Tab');const focus=await page.evaluate(()=>{const n=document.activeElement,s=getComputedStyle(n),r=n.getBoundingClientRect();return {name:n.getAttribute('aria-label')||n.textContent||n.tagName,inMain:!!n.closest('main'),visible:n.matches(':focus-visible'),outline:s.outlineStyle,outlineWidth:s.outlineWidth,left:r.left,right:r.right}});
   row.keyboardFocus.push(focus);assert.equal(focus.name,row.controls[i].name,'Tab reaches each actual control in DOM order');assert.equal(focus.inMain,true);assert.equal(focus.visible,true);assert.notEqual(focus.outline,'none');assert.ok(parseFloat(focus.outlineWidth)>0);assert.ok(focus.left>=-1&&focus.right<=width+1);
  }
  for(let i=0;i<row.controls.length;i++)await page.keyboard.press('Shift+Tab');
  await expect(button('Keyboard start')).toBeFocused();row.tab={forward:row.controls.length,reverse:row.controls.length,reverseTarget:'Keyboard start'};
  row.ax=await page.locator('main').ariaSnapshot();assert.match(row.ax,/button/);
  if(stateClass==='error')assert.match(row.ax,/alert/);
  if(stateClass==='active'&&surface==='screen')assert.match(row.ax,/Screen sharing active/);
  if(stateClass==='active'&&surface==='voice')assert.match(row.ax,/Reconnecting to Amplifier/);
  if(stateClass!=='error'&&surface==='dictation')assert.match(row.ax,/Listening/);
  row.geometry=await page.locator('main').evaluate(n=>({scroll:n.scrollWidth,client:n.clientWidth}));assert.ok(row.geometry.scroll<=row.geometry.client+2,'Surface horizontal overflow '+JSON.stringify(row.geometry));
 });
}finally{
 await context?.close();await browser?.close();await vite?.close();
 report.closure={browserDisconnected:browser?!browser.isConnected():true,viteListenerClosed:!vite?.httpServer?.listening,contexts:allContexts.length};report.summary={cases:report.cases.length,pass:report.cases.filter(r=>r.status==='PASS').length,fail:report.cases.filter(r=>r.status==='FAIL').length,errors:report.errors.length,forbidden:report.forbidden.length};await writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({summary:report.summary,failures:report.cases.filter(r=>r.status==='FAIL').map(r=>({id:r.id,variant:r.variant,error:r.error})),closure:report.closure}));
}
assert.ok(report.summary.cases>0,'No matching cases is not qualification');
if(!process.env.MEDIA_FILTER&&!process.env.MEDIA_EXCLUDE)assert.equal(new Set(report.cases.map(r=>r.id)).size,15,'Exact component leaf census; fullApp leaf is separate');
assert.equal(report.summary.fail,0);assert.deepEqual(report.errors,[]);assert.deepEqual(report.forbidden,[]);
