// Actual App boot using the maintained synthetic HTTP/shell adapter. No models.
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
import {readClientArtifact,startClientArtifactFixture} from './client-artifact-fixture.mjs';
import {shellScope,sameScope} from '../src/shell/resources.js';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/transcript-suggestion-boot';
const canvasTransitionOnly=process.argv.includes('--settings-canvas-only');
const durableOnly=process.argv.includes('--durable-only');
const positional=process.argv.slice(2).filter(arg=>!['--activation-only','--settings-canvas-only','--durable-only'].includes(arg));
const artifact=positional[0]?await readClientArtifact(positional[0],positional[1]):null;
const activationOutcomes=new Map();
const acknowledgementModes=new Map();
let failedSettingsReads=0,nextSetupChange=null;
let state={revision:1,settings:{workspace:'/fixture'},runtime:{available:true},view:{setupJourney:'done',scheme:'system',navPinned:true},sessions:[],workspaces:[{id:'project',name:'Fixture',path:'/fixture',available:true}],selectedSessionId:null,selectedWorkspaceId:'project',setup:{providers:[{id:'fixture',module:'provider-fixture',enabled:true,config:{default_model:'fixture-model'}}],providersLoadedAt:1,providersWorkspace:'/fixture'},canvas:{open:false},attention:{items:[],sessions:{}}};
const catalogMetadata={info:{config_fields:[]},configSchema:{fields:[{id:'reasoning_effort',choices:['low','medium','high'],requires_model:true}]}};
const suggestionCatalog=['settings.update','providers.chatHelpers','providers.configureChatHelpers','session.suggestion.request','session.suggestion.status','session.suggestion.cancel'].map(name=>({name}));
let supportsSuggestions=false,historyScope='b'.repeat(64),holdCatalog=false,heldCatalog=null,configSeq=0;
let suggestionConfig={
 autoName:true,continuousRenaming:false,suggestedMessages:true,mode:'auto',
 provider:null,model:null,effort:'low',suggestionPrompt:null,
 defaultSuggestionPrompt:'Default fixture instruction.',
 resolved:{provider:'fixture',providerDisplayName:'Fixture account',model:'fixture-model',effort:'low',basis:'provider-fast',configured:true},
 revision:'boot-config',
},rejectSetup=false;
state.modelCatalogs={'global-fixture-key':{phase:'ready',supported:true,provenance:'provider-api',sharedCatalogKey:'global-fixture-key',loadedAt:100,models:['fixture-model','haiku-fixture','sonnet-fixture','fourth-model'],metadata:catalogMetadata}};
const shell=createShellHttpFixture(()=>state),calls=[],errors=[],external=[],reads=[];
const shells=new Map();
const snapshot=(target=page)=>{const next=(shells.get(target)||shell).state();return {...next,client:{...next.client,historyScope,...(artifact?{build:{serverVersion:artifact.built.version,frontend:artifact.built}}:{})}}};
const catalogResponse=()=>supportsSuggestions?suggestionCatalog:[{name:'settings.update'}];
const suggestionCalls=()=>calls.filter(row=>suggestionCatalog.some(entry=>entry.name!=='settings.update'&&entry.name===row.action));
const suggestionActions=()=>calls.filter(row=>row.action.startsWith('session.suggestion.'));
const writes=()=>calls.filter(row=>['conversation.send','session.create','session.draft','conversation.configure'].includes(row.action));
let browser,vite,staticFixture,page,heldAttach,attempt,holdSelection=false,attached=false,modelCalls=0,rejectPreference=false,holdPreference=false;
const heldPreferences=[];
// Host-side durable-result adapter lives outside browser documents. This does
// not persist candidates in drafts or browser storage and is not a DB test.
const cachedResults=new Map(),attemptResults=new Map(),responseEvidence=[];
const sourceFor=id=>JSON.stringify(['b'.repeat(64),suggestionConfig.revision,id,state.sessions.find(row=>row.id===id)?.messages]);
const heldSelections=[];
let holdRestore=false;const heldRestores=[];
const selectChat=id=>{state.selectedSessionId=id;const row=state.sessions.find(row=>row.id===id);state.view={...state.view,panel:null,workSurface:'chat',draft:row?.draft||'',draftDocument:null};state.revision++};
const report={scope:'actual production App with maintained synthetic HTTP/shell/event adapters; no installed host, provider or physical focus acceptance'};
report.shellScopeConflicts=[];
if(artifact)report.artifact={source:artifact.manifest.source,pairedServer:artifact.manifest.pairedServer,build:artifact.built,assetsVerified:true};
await mkdir(output,{recursive:true});
try{
 let origin;
 if(artifact){staticFixture=await startClientArtifactFixture(artifact,{errors});origin=staticFixture.origin;}
 else{const {createServer}=await import('vite');vite=await createServer({configFile:false,root,server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime']}});await vite.listen();origin=new URL(vite.resolvedUrls.local[0]).origin;}
 console.log(JSON.stringify({fixtureOrigin:origin,mode:artifact?'compiled-artifact':'source-vite'}));
 browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})});
 const context=await browser.newContext({viewport:{width:1280,height:900}});page=await context.newPage();shells.set(page,shell);page.on('pageerror',error=>errors.push(error.message));
 await page.clock.install();
 await context.addInitScript(installFixtureEvents);
 // Old local ON may exist, but must never set the synced feature preference.
 await context.addInitScript(()=>localStorage.setItem('amplifier.transcript-suggestions.v2:'+'b'.repeat(64),'true'));
 await context.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin!==origin){external.push(url.href);return route.abort('blockedbyclient')}
  if(!url.pathname.startsWith('/api/'))return route.continue();
  const owner=route.request().frame().page();if(!shells.has(owner))shells.set(owner,createShellHttpFixture(()=>state));const ownerShell=shells.get(owner);
  reads.push({path:url.pathname,method:route.request().method()});
  if(url.pathname==='/api/clients/attach'){
   if(!attached){heldAttach=route;attached=true;return}
   return route.fulfill({json:ownerShell.response(route.request())});
  }
  if(['/api/shell','/api/shell/resources'].includes(url.pathname)){
   const demand=url.pathname==='/api/shell/resources'?route.request().postDataJSON():{clientId:url.searchParams.get('clientId'),demandId:Number(url.searchParams.get('demandId')),resources:JSON.parse(url.searchParams.get('navigationResources')),scope:JSON.parse(url.searchParams.get('scope'))};
   // A valid old demand can arrive after synthetic selection/reconnect changes
   // the server scope. Production shell_resources.py rejects this with 409;
   // it must not crash Node outside this journey's finally/cleanup boundary.
   if(demand.clientId===ownerShell.state().client.id&&Number.isSafeInteger(demand.demandId)&&demand.demandId>0&&Array.isArray(demand.resources)&&Array.isArray(demand.scope)&&demand.scope.length===5&&!sameScope(demand.scope,shellScope(state))){
    if(report.shellScopeConflicts.length<16)report.shellScopeConflicts.push({demandId:demand.demandId,requested:demand.scope,current:shellScope(state)});
    return route.fulfill({status:409,json:{error:'Shell scope changed; request the current client scope.'}});
   }
  }
  const result=ownerShell.response(route.request());if(result!==undefined)return route.fulfill({json:result});
  if(url.pathname==='/api/state')return route.fulfill({json:snapshot(owner)});
  if(url.pathname==='/api/actions'&&route.request().method()==='GET'){
   if(holdCatalog){heldCatalog=route;return}
   return route.fulfill({json:catalogResponse()});
  }
  if(url.pathname!=='/api/actions')return route.fulfill({json:{ok:true}});
  const body=route.request().postDataJSON();calls.push(body);
  const helperProviders=[{id:'fixture',displayName:'Fixture account',module:'provider-fixture',enabled:true,sharedCatalogKey:'global-fixture-key'}];
  if(body.action==='providers.chatHelpers'){
   if(failedSettingsReads>0){failedSettingsReads--;return route.fulfill({json:{accepted:false,error:'Fixture settings read failed'}})}
   return route.fulfill({json:{accepted:true,result:{chatHelpers:suggestionConfig,providers:helperProviders}}});
  }
  if(body.action==='providers.configureChatHelpers'){
   if(holdPreference&&body.args.suggestedMessages===true){await new Promise(done=>heldPreferences.push({body,release:done}));}
   if(rejectPreference)return route.fulfill({json:{accepted:false,error:'Fixture synced save rejected'}});
   if(rejectSetup)return route.fulfill({json:{accepted:false,error:'Fixture setup rejected'}});
   if(nextSetupChange){suggestionConfig={...suggestionConfig,...nextSetupChange};nextSetupChange=null}
   if(body.args.expectedRevision&&body.args.expectedRevision!==suggestionConfig.revision)return route.fulfill({json:{accepted:false,code:'chat_helpers_changed',error:'Chat helper settings changed elsewhere. Review the current settings before saving again.'}});
   const next={...suggestionConfig};
   for(const key of ['autoName','continuousRenaming','suggestedMessages','mode','provider','model','effort','suggestionPrompt']){
    if(Object.hasOwn(body.args,key))next[key]=body.args[key];
   }
   if(next.mode==='auto'){
    next.provider=null;next.model=null;
    next.resolved={provider:'fixture',providerDisplayName:'Fixture account',model:'fixture-model',effort:next.effort||null,basis:'provider-fast',configured:true};
   }else if(next.mode==='custom'&&next.provider&&next.model){
    next.resolved={provider:next.provider,providerDisplayName:'Fixture account',model:next.model,effort:next.effort||null,basis:'custom',configured:true};
   }
   next.revision='consumer-config-'+(++configSeq);
   suggestionConfig=next;
   state.settings={...state.settings,chatHelpers:suggestionConfig};
   state.revision++;
   await route.fulfill({json:{accepted:true,result:{chatHelpers:suggestionConfig,providers:helperProviders,configurationRevision:state.configurationRevision||0}}});
   await Promise.all(context.pages().map(p=>p.evaluate(nextState=>window.emitFixtureState?.(nextState),snapshot(p)).catch(()=>{})));
   return;
  }
  if(body.action.startsWith('session.suggestion.')){
   assert.equal(Object.hasOwn(body.args,'regenerate'),false,'Automatic-only wire never sends a regeneration mode');
   if(body.action==='session.suggestion.restore'){
    if(holdRestore)await new Promise(done=>heldRestores.push(done));
    const saved=cachedResults.get(sourceFor(body.args.sessionId));
    const hit=saved&&['ready','empty'].includes(saved.status),result=hit?{...saved,requestId:body.args.requestId,sessionId:body.args.sessionId,reused:true}:{...body.args,status:'empty',reason:'restore_no_match',generationId:null,suggestion:null};
    if(hit)attemptResults.set(body.args.requestId,result);
    responseEvidence.push({action:body.action,requestId:body.args.requestId,status:result.status,generationId:result.generationId});
    return route.fulfill({json:{accepted:true,result}});
   }
   if(body.action==='session.suggestion.request'){
    attempt=body.args;const sourceKey=sourceFor(attempt.sessionId),reused=cachedResults.has(sourceKey);
    if(!reused){modelCalls++;const status=activationOutcomes.get(attempt.sessionId)||(attempt.sessionId==='empty'?'empty':'ready');cachedResults.set(sourceKey,{status,suggestion:status==='ready'?'Try the next step.':null,sourceKey,configRevision:suggestionConfig.revision,generationId:'completion-'+modelCalls,expiresAt:status==='ready'?null:Date.now()+60000,retention:status==='ready'?'source':null})}
    attemptResults.set(attempt.requestId,{...cachedResults.get(sourceKey),reused});
    const ack=acknowledgementModes.get(attempt.sessionId);
    if(ack==='lost')return route.abort('connectionreset');
    if(ack==='truncated')return route.fulfill({contentType:'application/json',body:'{"accepted":true,"result":'});
   }
   const saved=attemptResults.get(body.args.requestId),result={...saved,requestId:body.args.requestId,sessionId:body.args.sessionId};
   if(!saved)return route.fulfill({json:{accepted:true,result:{...result,status:'expired',sourceKey:null,configRevision:null,suggestion:null,expiresAt:null}}});
   if(saved?.status==='pending'&&activationOutcomes.has(body.args.sessionId)){
    result.status=body.action==='session.suggestion.cancel'?'cancelled':activationOutcomes.get(body.args.sessionId);
    if(result.status!=='pending')Object.assign(saved,result);
   }
   if(result.sourceKey!==sourceFor(body.args.sessionId))Object.assign(result,{status:'stale',suggestion:null});
   responseEvidence.push({action:body.action,requestId:result.requestId,sessionId:result.sessionId,status:result.status,reused:result.reused});
   return route.fulfill({json:{accepted:true,result}});
  }
  if(body.action==='view.update'){
   state.view={...state.view,...body.args.patch};
   if(Object.hasOwn(body.args.patch||{},'draft')){const row=state.sessions.find(row=>row.id===(body.args.sessionId??state.selectedSessionId));if(row)row.draft=body.args.patch.draft}
   state.revision++;
  }
  if(body.action==='canvas.visibility'){state.canvas={...state.canvas,open:body.args.open};state.revision++}
  if(canvasTransitionOnly&&body.action==='canvas.show'){
   state.canvas={id:'fixture-settings-canvas',kind:'settings',title:'Settings',open:true};
   state.canvasArtifacts=[{...state.canvas,sessionId:state.selectedSessionId,workspaceId:state.selectedWorkspaceId,tabOpen:true}];
   state.canvasWorkspace={views:[{id:'primary',resourceId:state.canvas.id,renderer:'builtin.canvas.settings'}]};
   state.view={...state.view,panel:null,settingsCanvas:true};state.revision++;
  }
  if(canvasTransitionOnly&&body.action==='canvas.tabClose'){
   // Actual e5b8 after-close witness: an ordinary non-Settings Canvas remains
   // open and the raw settingsCanvas intent flag is stale, with no Settings DOM.
   state.canvas={id:'fixture-ordinary-canvas',open:true};state.canvasArtifacts=[];state.canvasWorkspace={views:[]};
   state.view={...state.view,panel:null};state.revision++;
  }
  if(body.action==='session.select'){
   if(holdSelection){heldSelections.push({route,body});return}
   selectChat(body.args.id);
  }
  return route.fulfill({json:{accepted:true,state:snapshot(owner)}});
 });
 await page.goto(origin);await expect.poll(()=>!!heldAttach).toBe(true);
 await expect(page.locator('.boot')).toBeVisible();await page.waitForFunction(()=>typeof window.amplifier?.getState==='function');
 assert.equal(await page.evaluate(()=>window.amplifier.getState().selectedSessionId),undefined);
 assert.deepEqual(calls,[],'No actions before client attachment and first state');assert.deepEqual(errors,[]);
 await heldAttach.fulfill({json:shell.response(heldAttach.request())});
 const composer=page.getByRole('textbox',{name:'Message Amplifier',exact:true});await expect(composer).toBeVisible();
 await expect(composer).not.toBeFocused();
 await page.waitForFunction(()=>window.amplifier.getState().client?.historyScope==='b'.repeat(64));
 if(artifact)assert.equal(await page.evaluate(()=>window.amplifier.getState().client.build.frontend.id),artifact.built.id);
 // A host may retain suggested-message preferences after downgrading. Only its
 // advertised actions authorize the optional controls and the background read.
 await page.waitForFunction(()=>window.amplifier.getActions().some(row=>row.name==='settings.update'));
 await page.evaluate(()=>window.amplifier.dispatch('view.update',{patch:{panel:'settings',settingsExpanded:['chat-input']}}));
 await expect(page.getByRole('combobox',{name:'Enter / Return key'})).toBeVisible();
 await expect(page.locator('[data-part="chat-helpers-settings"]')).toHaveCount(0);
 await expect(page.getByLabel('Suggested next messages',{exact:true})).toHaveCount(0);
 await page.evaluate(()=>window.amplifier.dispatch('view.update',{patch:{panel:'settings',settingsExpanded:['advanced']}}));
 await page.locator('.a-advanced-group summary').filter({hasText:'AI configuration'}).click();
 await expect(page.getByRole('button',{name:/provider configuration/i})).toBeVisible();
 await expect(page.getByRole('button',{name:/suggested messages: host setup/i})).toHaveCount(0);
 await page.evaluate(()=>window.amplifier.dispatch('view.update',{patch:{panel:null,settingsExpanded:[]}}));
 assert.deepEqual(calls.filter(row=>suggestionCatalog.some(({name})=>name!=='settings.update'&&name===row.action)),[]);
 supportsSuggestions=true;
 state.settings={...state.settings,chatHelpers:suggestionConfig};
 await page.reload();
 await expect(composer).toBeVisible();
 assert.equal(await page.evaluate(()=>window.amplifier.getState().selectedSessionId),null);
 assert.equal(await page.evaluate(()=>window.amplifier.getState().view?.panel??null),null,'Normal chat boot is not masked by a settings panel');
 assert.deepEqual(suggestionActions(),[]);assert.deepEqual(writes(),[]);
 if(durableOnly){
  const requests=()=>suggestionActions().filter(row=>row.action==='session.suggestion.request');
  const restores=()=>suggestionActions().filter(row=>row.action==='session.suggestion.restore');
  const dispatch=(action,args)=>page.evaluate(({action,args})=>window.amplifier.dispatch(action,args),{action,args});
  const publish=async()=>{state.revision++;await page.evaluate(next=>window.emitFixtureState(next),snapshot())};
  state.sessions=[{id:'durable-chat',title:'Unused suggestion restoration',sessionKind:'root',workspace:'/fixture',workspaceId:'project',status:'idle',historyManaged:true,historyLoaded:true,messages:[{id:'durable-answer',role:'assistant',text:'A committed visible reply.'}],workers:[]}];
  state.selectedSessionId='durable-chat';state.view={...state.view,panel:'settings',settingsExpanded:['chat-input'],draft:'',draftDocument:null};await publish();
  assert.equal(requests().length,0);
  await dispatch('view.update',{patch:{panel:null}});
  const ghost=page.getByRole('button',{name:'Use suggested message'}),status=page.locator('[data-part="suggestion-status"]');
  await expect(ghost).toBeVisible();assert.equal(modelCalls,1);const original=requests()[0].args.requestId;
  await dispatch('view.update',{patch:{panel:'settings'}});attemptResults.clear();
  await dispatch('view.update',{patch:{panel:null}});await expect(ghost).toBeVisible();
  assert.equal(requests().length,1);assert.equal(modelCalls,1);assert.equal(restores().length,1);assert.notEqual(restores()[0].args.requestId,original);
  assert.equal(await composer.textContent(),'');await expect(status).toHaveCount(0);
  // Expire the restored receipt before Tab: explicit acceptance must still
  // perform cache-only revalidation of the same completion, never inference.
  attemptResults.clear();await composer.focus();await composer.press('Tab');
  await expect.poll(()=>composer.textContent()).toBe('Try the next step.');
  assert.equal(restores().length,2);assert.equal(modelCalls,1);assert.equal(requests().length,1);
  assert.equal(calls.filter(row=>row.action==='conversation.send').length,0);
  await composer.press('ControlOrMeta+z');await expect(ghost).toBeVisible();
  // Hold a valid cache read, then let newer user text supersede it.
  await dispatch('view.update',{patch:{panel:'settings'}});attemptResults.clear();holdRestore=true;
  await dispatch('view.update',{patch:{panel:null}});await expect.poll(()=>heldRestores.length).toBe(1);
  await composer.fill('My newer unsent draft');holdRestore=false;heldRestores.shift()();
  await expect(ghost).toHaveCount(0);await expect(composer).toHaveText('My newer unsent draft');
  await composer.focus();await composer.press('ControlOrMeta+a');await composer.press('Backspace');
  await expect.poll(()=>composer.textContent()).toBe('');await expect(ghost).toBeVisible();assert.equal(modelCalls,1);assert.equal(requests().length,1);
  await dispatch('view.update',{patch:{panel:'settings'}});
  const beforeReload=modelCalls;await page.reload();await expect(composer).toBeVisible();
  assert.equal(requests().length,1,'A fresh document with Settings open has no demand');
  await dispatch('view.update',{patch:{panel:null}});await expect(ghost).toBeVisible();
  assert.equal(modelCalls,beforeReload,'Fresh browser ownership uses the ordinary host-cache-first request, not another completion');
  assert.equal(requests().length,2);assert.notEqual(requests().at(-1).args.requestId,original);
  // Model a host receipt restart/cache eviction; miss is not permission to
  // start work and does not show an irrelevant setup/expiry action.
  await dispatch('view.update',{patch:{panel:'settings'}});attemptResults.clear();cachedResults.clear();
  await dispatch('view.update',{patch:{panel:null}});await expect(ghost).toHaveCount(0);await expect(status).toHaveCount(0);
  await page.clock.fastForward(1000);assert.equal(requests().length,2);assert.equal(modelCalls,1);
  // Fresh documents retain their existing cache-first request admission. This
  // check deliberately stops before creating fresh demand after cache eviction.
  report.durable={sameOriginalSource:true,expiredReceiptReadOnlyRestore:true,TabAfterRebind:true,lateRestorePreservesDraft:true,freshClientReusesHostCompletion:true,cacheMissNoInferenceRetry:true,scope:'Source App with synthetic cache/binding peers; no actual DB/provider restart qualification'};
  report.status='PASS';assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('PASS: durable read-only restore, expired acceptance binding, Tab draft-only, newer draft priority and quiet miss without replacement inference.');
 }else if(canvasTransitionOnly){
  state.sessions=[{id:'canvas-chat',title:'Already-On Canvas transition',sessionKind:'root',workspace:'/fixture',workspaceId:'project',status:'idle',historyManaged:true,historyLoaded:true,messages:[{id:'canvas-answer',role:'assistant',text:'An already completed public reply.'}],workers:[]}];
  state.selectedSessionId='canvas-chat';state.view={...state.view,panel:'chat-computer',settingsCanvas:false,draft:'',draftDocument:null};state.revision++;
  await page.evaluate(next=>window.emitFixtureState(next),snapshot());
  const openControls=page.getByRole('button',{name:'Open controls in canvas',exact:true});
  await expect(openControls).toBeVisible();assert.deepEqual(suggestionActions(),[],'Already-On modal has no prior attempt');
  await openControls.click();
  await expect(page.locator('[data-part="canvas"]')).toBeVisible();
  await expect(page.getByRole('button',{name:'Close tab Settings',exact:true}).first()).toBeVisible();
  await page.clock.fastForward(500);
  report.canvasBeforeClose={actions:suggestionActions().map(row=>({action:row.action,args:row.args})),modelCalls};
  assert.deepEqual(suggestionActions(),[],'Modal -> Canvas must never allocate, request or cancel a suggestion');
  await page.getByRole('button',{name:'Close tab Settings',exact:true}).first().click();
  await expect(page.getByRole('button',{name:'Use suggested message'})).toBeVisible();
  await expect.poll(()=>suggestionActions().filter(row=>row.action==='session.suggestion.request').length).toBe(1);
  await page.clock.fastForward(1000);
  assert.equal(modelCalls,1);assert.equal(suggestionActions().filter(row=>row.action==='session.suggestion.cancel').length,0);
  assert.equal(suggestionActions().filter(row=>row.action==='session.suggestion.request').length,1);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  report.canvasTransition={alreadyOn:true,ordinaryButton:true,ordinaryTabClose:true,zeroWhileOwned:true,firstRequestAfterClose:true,modelCalls,synthetic:true};report.status='PASS';
  console.log('PASS: already-On same-chat ordinary modal-to-Settings-Canvas has zero attempts until ordinary tab close, then one request.');
 }else if(process.argv.includes('--activation-only')){
  const {checkSuggestionActivation}=await import('./suggestion-activation-journey.mjs');
  report.activation=await checkSuggestionActivation({page,expect,assert,state,calls,snapshot,activationOutcomes,output,acknowledgementModes,configureFixture:patch=>{if(patch.config)suggestionConfig={...suggestionConfig,...patch.config};if('rejectSetup'in patch)rejectSetup=patch.rejectSetup;if('rejectPreference'in patch)rejectPreference=patch.rejectPreference;if('failedSettingsReads'in patch)failedSettingsReads=patch.failedSettingsReads;if(patch.nextSetupChange)nextSetupChange=patch.nextSetupChange}});
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);report.status='PASS';
  console.log('PASS: focused suggestion setup/close activation, old-chat hydration, private exact terminal reconciliation and draft priority in production App (synthetic host).');
 }else{
 // Hydration can omit selection, then normalize it to null. Neither is a source.
 delete state.selectedSessionId;state.revision++;await page.evaluate(next=>window.emitFixtureState(next),snapshot());
 await page.waitForFunction(()=>window.amplifier.getState().selectedSessionId===undefined);await expect(composer).toBeVisible();
 state.selectedSessionId=null;state.revision++;await page.evaluate(next=>window.emitFixtureState(next),snapshot());
 await page.waitForFunction(()=>window.amplifier.getState().selectedSessionId===null);await expect(composer).toBeVisible();
 assert.equal(await composer.evaluate(node=>node.textContent),'');assert.deepEqual(suggestionActions(),[]);assert.deepEqual(writes(),[]);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 await page.evaluate(()=>window.amplifier.dispatch('view.update',{patch:{panel:'settings',settingsSection:'general',settingsExpanded:['chat-input']}}));
 const personal=page.getByLabel('Suggested next messages',{exact:true});
 await expect(personal).toBeVisible();
 await expect(page.getByLabel('Enter / Return key',{exact:true})).toBeVisible();
 await expect.poll(()=>calls.filter(row=>row.action==='providers.chatHelpers').length).toBeGreaterThanOrEqual(1);
 await expect(personal).toBeChecked();
 await personal.click();await expect(personal).not.toBeChecked();
 await personal.click();await expect(personal).toBeChecked();
 const peerPage=await context.newPage();await peerPage.goto(origin);
 const peerToggle=peerPage.getByLabel('Suggested next messages',{exact:true});
 await expect(peerToggle).toBeChecked();
 await peerToggle.click();
 await expect(personal).not.toBeChecked();
 await peerPage.reload();await expect(peerToggle).not.toBeChecked();
 assert.equal(await peerPage.evaluate(()=>localStorage.getItem('amplifier.transcript-suggestions.v2:'+'b'.repeat(64))),'true','Old local ON never promotes to synced ON');
 rejectPreference=true;await peerToggle.click();await expect(peerPage.getByRole('alert').filter({hasText:'Fixture synced save rejected'})).toBeVisible();await expect(peerToggle).not.toBeChecked();
 rejectPreference=false;await peerToggle.click();
 await expect(peerToggle).toBeChecked();
 // Hold an ON after capture; another client saves OFF at a newer revision.
 await peerToggle.click();
 await expect(peerToggle).not.toBeChecked();
 holdPreference=true;const beforeRace=calls.filter(row=>row.action==='providers.configureChatHelpers').length;
 await personal.click();await expect.poll(()=>heldPreferences.length).toBe(1);
 const captured=heldPreferences[0].body.args.expectedRevision;
 await peerPage.evaluate(revision=>window.amplifier.dispatch('providers.configureChatHelpers',{suggestedMessages:false,expectedRevision:revision,scope:'global',configurationTarget:{kind:'global'}}),suggestionConfig.revision);
 assert.notEqual(suggestionConfig.revision,captured);holdPreference=false;heldPreferences.shift().release();
 await expect(page.getByRole('alert').filter({hasText:'Chat helper settings changed elsewhere.'})).toBeVisible();
 await expect(personal).not.toBeChecked();
 await expect(peerToggle).not.toBeChecked();
 await page.clock.fastForward(5000);
 assert.equal(calls.filter(row=>row.action==='providers.configureChatHelpers').length,beforeRace+2,'No stale-ON retry during the bounded five-second observation');
 await page.reload();await expect(personal).not.toBeChecked();
 assert.equal(calls.filter(row=>row.action==='providers.configureChatHelpers').length,beforeRace+2,'Reload does not replay stale ON');
 await personal.click();await expect(peerToggle).toBeChecked();
 report.staleOnRace={capturedRevision:captured,offWon:true,noRetryWithinMs:5000,reloadOff:true,reloadNoReplay:true};
 await peerPage.close();await page.bringToFront();
 // Helper model popover and Advanced disclosure live directly inside Chat helpers.
 const helperTrigger=page.locator('.a-helper-model-trigger');
 await expect(helperTrigger).toBeVisible();
 await helperTrigger.click();
 const helperDialog=page.getByRole('dialog',{name:'Helper model',exact:true});
 await expect(helperDialog).toBeVisible();
 await expect(helperDialog.getByRole('combobox',{name:'Connection',exact:true})).toBeVisible();
 await helperDialog.getByRole('button',{name:'Close helper model selector',exact:true}).click();
 await expect(helperDialog).toHaveCount(0);
 const helpersAdvanced=page.locator('.a-chat-helpers-advanced');
 await helpersAdvanced.locator('summary').click();
 await expect(page.getByLabel('Helper reasoning effort')).toHaveValue('low');
 await expect(page.getByRole('textbox',{name:'Custom suggestion instruction'})).toBeVisible();
 assert.equal(calls.filter(row=>row.action==='providers.models').length,0,'Matching complete host projection needs no redundant discovery');
 assert.deepEqual(suggestionActions(),[]);assert.deepEqual(writes(),[]);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 state.sessions=[{id:'one',title:'Synthetic response',sessionKind:'root',workspace:'/fixture',workspaceId:'project',status:'idle',historyManaged:true,historyLoaded:true,messages:[{id:'a',role:'assistant',text:'Complete.'}],workers:[]}];
 state.selectedSessionId='one';state.view={...state.view,panel:null,workSurface:'chat',draft:'',draftDocument:null};state.revision++;
 await page.evaluate(next=>window.emitFixtureState(next),snapshot());
 const ghost=page.getByRole('button',{name:'Use suggested message'});await expect(ghost).toBeVisible();
 await expect(page.getByRole('button',{name:/^(Suggest next message|Generate another suggestion)$/})).toHaveCount(0);
 await expect(page.locator('[data-part="suggestion-availability"]')).toHaveCount(0);
 assert.equal(await composer.evaluate(node=>node.textContent),'');
 assert.equal(await page.evaluate(()=>[localStorage,sessionStorage].some(storage=>Object.values(storage).some(value=>value.includes('Try the next step.')))),false,'Unaccepted ghost is not a browser-persisted draft/cache');
 await page.clock.fastForward(61001);await expect(ghost).toBeVisible();
 const clear=async()=>{await composer.focus();await composer.press('ControlOrMeta+a');await composer.press('Backspace');await expect.poll(()=>page.evaluate(()=>window.amplifier.getState().view.draft||'')).toBe('');await expect(ghost).toBeVisible()};
 await composer.pressSequentially('Temporary user text');await expect(ghost).toHaveCount(0);await clear();
 await composer.evaluate(node=>{const event=new Event('paste',{bubbles:true,cancelable:true});Object.defineProperty(event,'clipboardData',{value:{types:['text/plain'],files:[],getData:t=>t==='text/plain'?'Temporary paste':''}});node.dispatchEvent(event)});await expect(ghost).toHaveCount(0);await clear();
 await composer.press('Tab');await expect.poll(()=>page.evaluate(()=>window.amplifier.getState().view.draft)).toBe('Try the next step.');
 await composer.press('ControlOrMeta+z');await expect(ghost).toBeVisible();assert.equal(await composer.evaluate(node=>node.textContent),'');
 assert.equal(suggestionActions().filter(row=>row.action==='session.suggestion.request').length,1);
 assert.equal(suggestionActions().filter(row=>row.action==='session.suggestion.cancel').length,0);
 assert.ok(suggestionActions().filter(row=>row.action==='session.suggestion.status').every(row=>row.args.requestId===attempt.requestId));
 assert.deepEqual(writes(),[]);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 const originalAttempt=attempt.requestId,beforeReloadModelCalls=modelCalls;
 await page.reload();await expect(ghost).toBeVisible();
 assert.notEqual(attempt.requestId,originalAttempt);assert.equal(modelCalls,beforeReloadModelCalls,'Fresh browser request reuses the host result, not inference');
 assert.equal(responseEvidence.filter(row=>row.action==='session.suggestion.request').at(-1).reused,true);
 await composer.pressSequentially('Unsent text wins');
 await expect.poll(()=>state.sessions.find(row=>row.id==='one')?.draft).toBe('Unsent text wins');
 const populatedRequestCount=suggestionActions().filter(row=>row.action==='session.suggestion.request').length;
 await page.reload();await expect(composer).toBeVisible();await expect.poll(()=>page.evaluate(()=>window.amplifier.getState().view.draft)).toBe('Unsent text wins');
 await expect(ghost).toHaveCount(0);assert.equal(suggestionActions().filter(row=>row.action==='session.suggestion.request').length,populatedRequestCount);
 await clear();assert.equal(modelCalls,beforeReloadModelCalls);
 assert.equal(responseEvidence.filter(row=>row.action==='session.suggestion.request').at(-1).reused,true);
 // Unknown/failed outcomes never cause a client retry loop; a fresh document
 // can obtain a durable known-empty result from the host without another model.
 const one=state.sessions[0];
 state.sessions.push({...one,id:'empty',title:'Cached empty response',draft:'',messages:[{id:'empty-answer',role:'assistant',text:'Complete empty source'}]});selectChat('empty');
 await page.evaluate(next=>window.emitFixtureState(next),snapshot());
 await expect.poll(()=>responseEvidence.filter(row=>row.action==='session.suggestion.request'&&row.sessionId==='empty').length).toBe(1);
 await expect(ghost).toHaveCount(0);const afterEmptyModelCalls=modelCalls,emptyRequests=suggestionActions().filter(row=>row.action==='session.suggestion.request').length;
 state.revision++;await page.evaluate(next=>window.emitFixtureState(next),snapshot());assert.equal(suggestionActions().filter(row=>row.action==='session.suggestion.request').length,emptyRequests);
 await page.reload();await expect(composer).toBeVisible();
 await expect.poll(()=>responseEvidence.filter(row=>row.action==='session.suggestion.request'&&row.sessionId==='empty').length).toBe(2);
 assert.equal(modelCalls,afterEmptyModelCalls);await expect(ghost).toHaveCount(0);
 selectChat('one');await page.evaluate(next=>window.emitFixtureState(next),snapshot());await expect(ghost).toBeVisible();
 state.sessions.push(...['two','three'].map(id=>({...state.sessions[0],id,title:'Switch '+id,messages:[{id:'answer-'+id,role:'assistant',text:'Complete '+id}]})));
 state.revision++;await page.evaluate(next=>window.emitFixtureState(next),snapshot());
 // Exercise the actual App dispatch/navigation owner from a DOM activation.
 // The synthetic shell's cached navigation resource need not republish its list.
 await page.evaluate(()=>{
  for(const id of ['two','three']){const button=document.createElement('button');button.id='fixture-select-'+id;button.textContent='Switch '+id;button.onclick=()=>window.amplifier.dispatch('session.select',{id});document.body.append(button)}
 });
 const chatButton=id=>page.locator('#fixture-select-'+id);
 await chatButton('two').click();await expect(composer).toBeFocused();await expect(ghost).toBeVisible();
 await page.keyboard.press('Tab');await expect.poll(()=>page.evaluate(()=>window.amplifier.getState().view.draft)).toBe('Try the next step.');
 await composer.press('ControlOrMeta+z');await expect(ghost).toBeVisible();
 assert.equal(calls.filter(row=>row.action==='conversation.send').length,0);
 // A delayed explicit selection must not steal focus back from a newer action.
 holdSelection=true;await chatButton('three').click();await expect.poll(()=>heldSelections.length).toBe(1);
 const other=page.getByRole('button',{name:'Home',exact:true}).first();await other.focus();
 const held=heldSelections.shift();selectChat(held.body.args.id);await held.route.fulfill({json:{accepted:true,state:snapshot()}});holdSelection=false;
 await page.waitForFunction(()=>window.amplifier.getState().selectedSessionId==='three'&&!window.amplifier.getState().navigationPending);
 await expect(composer).not.toBeFocused();
 state.revision++;await page.evaluate(next=>window.emitFixtureState(next),snapshot());await expect(composer).not.toBeFocused();
 await page.evaluate(()=>Object.defineProperty(navigator,'maxTouchPoints',{configurable:true,get:()=>1}));
 await chatButton('two').click();await page.waitForFunction(()=>window.amplifier.getState().selectedSessionId==='two'&&!window.amplifier.getState().navigationPending);await expect(composer).not.toBeFocused();
 await expect(page.getByRole('button',{name:/^(Suggest next message|Generate another suggestion)$/})).toHaveCount(0);
 assert.ok(suggestionActions().filter(row=>row.action==='session.suggestion.request').every(row=>Object.keys(row.args).sort().join(',')==='expectedLastMessageId,requestId,sessionId'));
 // Consumer configuration outcomes use the real retained Settings owner.
 await page.evaluate(()=>window.amplifier.dispatch('view.update',{patch:{panel:'settings',settingsSection:'general',settingsExpanded:['chat-input']}}));
 await expect(personal).toBeVisible();
 const advancedDisclosure=page.locator('.a-chat-helpers-advanced');
 if(!await advancedDisclosure.evaluate(node=>node.open))await advancedDisclosure.locator('summary').click();
 const instruction=page.getByRole('textbox',{name:'Custom suggestion instruction'});
 await instruction.fill('Consumer custom instruction.');
 rejectSetup=true;
 await page.getByRole('button',{name:'Save instruction',exact:true}).click();
 await expect(page.getByRole('alert').filter({hasText:'Fixture setup rejected'})).toBeVisible();
 await expect(instruction).toHaveValue('Consumer custom instruction.');
 rejectSetup=false;
 await page.getByRole('button',{name:'Save instruction',exact:true}).click();
 await expect(page.getByText('Instruction saved.',{exact:true})).toBeVisible();
 const setupArgs=calls.filter(row=>row.action==='providers.configureChatHelpers').at(-1).args;
 assert.equal(setupArgs.suggestionPrompt,'Consumer custom instruction.');
 assert.deepEqual(setupArgs.configurationTarget,{kind:'global'});
 await page.getByRole('button',{name:'Reset to default',exact:true}).click();
 await expect(page.getByText('Reset to default instruction.',{exact:true})).toBeVisible();
 await expect(instruction).toHaveValue('');
 report.settingsGeometry=[];
 for(const sample of [{name:'desktop',width:1280,font:14},{name:'narrow',width:390,font:14},{name:'narrow-200pct',width:390,font:28}]){
  await page.setViewportSize({width:sample.width,height:900});
  await page.evaluate(()=>window.amplifier.dispatch('view.update',{patch:{panel:'settings',settingsExpanded:['chat-input']}}));
  const content=page.locator('.a-settings-page-content:visible');await expect(content).toBeVisible();
  await content.evaluate(node=>{for(const details of node.querySelectorAll('details'))details.open=false});
  if(sample.font===28)await content.evaluate(node=>{for(const el of [node,...node.querySelectorAll('p,label,select,summary,button,input,textarea,h4')]){el.dataset.syntheticFontStyle=el.getAttribute('style')||'';el.style.setProperty('font-size','28px','important')}});
  await page.screenshot({path:output+'/'+sample.name+'-chat-input.png'});
  await content.locator('.a-chat-helpers-advanced summary').click();
  const geometry=await content.evaluate(node=>{
   const rect=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom}};
   return {content:rect(node),client:node.clientWidth,scroll:node.scrollWidth,fields:[...node.querySelectorAll('.a-suggestion-field')].filter(el=>el.getClientRects().length).map(field=>({field:rect(field),label:rect(field.querySelector('label')),control:rect(field.querySelector('select,input,.a-model-select')),gap:getComputedStyle(field).rowGap})),selectFonts:[...node.querySelectorAll('select')].filter(el=>el.getClientRects().length).map(el=>parseFloat(getComputedStyle(el).fontSize))};
  });
  assert.ok(geometry.scroll<=geometry.client+2,JSON.stringify({sample:sample.name,destination:'chat-input',geometry}));
  for(const row of geometry.fields){const {label,control}=row;assert.ok(label.bottom<=control.y+1||label.right<=control.x+1,'Labels and controls do not overlap');assert.ok(control.right<=geometry.content.right+2)}
  if(sample.font===28)assert.ok(geometry.selectFonts.every(size=>size>=28),'Controls respect enlarged font');
  await page.screenshot({path:output+'/'+sample.name+'-chat-input-expanded.png'});
  report.settingsGeometry.push({sample:sample.name,destination:'chat-input',...geometry});
  if(sample.font===28)await content.evaluate(node=>{for(const el of [node,...node.querySelectorAll('[data-synthetic-font-style]')]){el.setAttribute('style',el.dataset.syntheticFontStyle||'');delete el.dataset.syntheticFontStyle}});
 }
 await page.evaluate(()=>window.amplifier.dispatch('view.update',{patch:{panel:null}}));
 // The same compiled App must retain main's chat picker, not the suggestion
 // form's compact settings presentation. Opening either never saves a model.
 const currentChat=state.sessions.find(row=>row.id===state.selectedSessionId);
 currentChat.selection={instance:'fixture',model:'fixture-model'};
 currentChat.nextMessageRevision=0;
 currentChat.nextMessageImpact={source:{instance:'fixture',model:'fixture-model'},inputTokens:12000,coldModels:true};
 const chatProviders=[{id:'fixture',displayName:'Fixture account',sharedCatalogKey:'global-fixture-key',info:{defaults:{model:'fixture-model'},config_fields:[]}}];
 state.modelCatalogs['global-fixture-key']={phase:'ready',supported:true,models:['fixture-model','haiku-fixture','sonnet-fixture','fourth-model'],metadata:catalogMetadata};
 state.runtimeControl={[currentChat.id]:{'configuration.catalog':{configurationRevision:state.configurationRevision||0,nextMessageRevision:0,providers:chatProviders,effective:currentChat.selection}}};
 state.view={...state.view,composerModel:{open:false,sessionId:currentChat.id,...currentChat.selection}};state.revision++;
 await page.evaluate(next=>window.emitFixtureState(next),snapshot());
 report.chatPickerGeometry=[];
 for(const width of [1280,390]){
  await page.setViewportSize({width,height:844});
  await page.getByRole('button',{name:'Model and reasoning settings',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Model for this chat',exact:true});await expect(dialog).toBeVisible();
  await expect(dialog.locator('[data-model-presentation="full"]')).toHaveCount(1);
  await expect(dialog.getByRole('searchbox')).toHaveCount(0);
  const advanced=dialog.locator('.a-picker-advanced');await expect(advanced).not.toHaveAttribute('open','');
  await expect(dialog.locator('#chat-provider')).toBeVisible();await expect(dialog.locator('#chat-model')).toBeVisible();
  await expect(dialog.locator('#chat-model option[value="haiku-fixture"]')).not.toHaveText(/May cost more/);
  await expect(dialog.locator('#chat-effort')).toBeVisible();
  await advanced.locator('summary').click();await expect(dialog.locator('#chat-effort')).toBeVisible();
  await expect(advanced.locator('[data-part="model-pricing-announcement"]')).toHaveCount(1);
  const geometry=await dialog.evaluate(node=>{
   const bounds=node.getBoundingClientRect();
   return {x:bounds.x,right:bounds.right,width:bounds.width,client:node.clientWidth,scroll:node.scrollWidth,
    controls:[...node.querySelectorAll('select,input')].filter(el=>el.getClientRects().length).map(el=>{const r=el.getBoundingClientRect();return {id:el.id,x:r.x,right:r.right,width:r.width}})};
  });
  assert.ok(geometry.x>=-1&&geometry.right<=width+1,JSON.stringify(geometry));
  assert.ok(geometry.scroll<=geometry.client+2,JSON.stringify(geometry));
  for(const control of geometry.controls)assert.ok(control.x>=geometry.x-1&&control.right<=geometry.right+1,JSON.stringify(control));
  await page.screenshot({path:output+'/chat-picker-'+width+'.png'});report.chatPickerGeometry.push({viewport:width,...geometry});
  await dialog.getByRole('button',{name:'Close chat options',exact:true}).click();await expect(dialog).toHaveCount(0);
 }
 for(const width of [1280,390]){
  await page.setViewportSize({width,height:844});
  state.canvas={...state.canvas,open:false,kind:'text',content:'Fixed synthetic canvas document',title:'Fixture canvas'};state.revision++;await page.evaluate(next=>window.emitFixtureState(next),snapshot());
  const headerToggle=page.locator('#canvas-toggle');await expect(headerToggle).toHaveAttribute('aria-expanded','false');await headerToggle.focus();await headerToggle.press('Enter');
  await expect(page.locator('#workspace-canvas')).toBeVisible();await expect(headerToggle).toHaveAttribute('aria-expanded','true');
  await expect(page.getByRole('button',{name:'Close canvas panel',exact:true})).toHaveCount(0);
  await expect(page.locator('#workspace-canvas [aria-label="Close canvas panel"]')).toHaveCount(0);
  await headerToggle.focus();await headerToggle.press('Enter');await expect(page.locator('#workspace-canvas')).toBeHidden();await expect(headerToggle).toHaveAttribute('aria-expanded','false');
  assert.equal(await composer.evaluate(node=>node.textContent),'');assert.equal(state.canvas.content,'Fixed synthetic canvas document');
 }
 await page.setViewportSize({width:1280,height:900});
 await page.evaluate(()=>window.amplifier.dispatch('view.update',{patch:{panel:'settings',settingsExpanded:['chat-input']}}));
 const disclosure=page.locator('.a-chat-helpers-advanced');
 if(!await disclosure.evaluate(node=>node.open))await disclosure.locator('summary').click();
 await instruction.fill('Private draft from the previous owner');
 const beforeReplacement=suggestionCalls().length;
 holdCatalog=true;supportsSuggestions=false;historyScope='c'.repeat(64);delete state.settings.chatHelpers;state.revision++;
 await page.evaluate(next=>window.emitFixtureState(next),snapshot());
 await expect.poll(()=>!!heldCatalog).toBe(true);
 const suggestionEditors=page.locator('[data-part="chat-helpers-settings"]');
 await expect(suggestionEditors).toHaveCount(0);
 holdCatalog=false;await heldCatalog.fulfill({json:catalogResponse()});heldCatalog=null;
 await page.waitForFunction(()=>window.amplifier.getActions().some(row=>row.name==='settings.update'));
 await expect(page.getByLabel('Enter / Return key',{exact:true})).toBeVisible();
 await expect(suggestionEditors).toHaveCount(0);
 assert.equal(suggestionCalls().length,beforeReplacement,'Retained Settings pages cannot read optional actions for the replacement owner');
 report.reconnect={initialSetupDraftPreserved:true,advancedInstructionDraftPreserved:true,replacementRetainedEditors:0,replacementSuggestionCalls:suggestionCalls().length-beforeReplacement};
 report.polish={desktopNarrowAnd200PercentFont:true,geometryNoHorizontalOverflowOrFieldOverlap:true,screenshotsCaptured:true,pixelsInspected:false,canvasInnerCloseAbsentHeaderKeyboardTogglePreserved:true};
 assert.equal(calls.filter(row=>['conversation.configure','conversation.send','session.create'].includes(row.action)).length,0);
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 report.status='PASS';report.checks={preClientBoot:true,clientApiExposed:true,authenticatedUnselectedAppRendered:true,undefinedAndNullSelection:true,enabledOptedInNoSourceNoSuggestion:true,noSendsOrChatModelMutation:true,deferredProjectionWithMatchingFullSetup:true,hostCatalogOptionsAndEffort:true,typeAndPasteClearSameAttempt:true,acceptedUndoRestores:true,explicitChatSwitchFocus:true,immediateTabAcceptance:true,userMovedFocusProtected:true,touchEnvironmentNoAutoFocus:true,sourceBoundBeyond61seconds:true,automaticOnlyNoCreationControls:true,reloadUsesHostCachedReady:true,reloadPopulatedDraftAlwaysWins:true,reloadUsesHostCachedEmpty:true,knownEmptyNoAutoLoop:true,ChatInputConsumerToggle:true,configuredToggleZeroModelSetupWrites:true,syncedTwoClientReloadAndFailure:true,oldBrowserOnNotPromoted:true,missingSetupCancelFailureSuccess:true,partialGlobalSetup:true,customInstructionStagedResetAndDraftReview:true,oneAdvancedEditorAndNarrowLayout:true};report.cacheAdapter={modelCalls,responses:responseEvidence};
 console.log('PASS: actual App boot/catalog plus synthetic READY type/paste-clear and accepted-Undo status-only restoration; zero provider calls or sends.');
 }
}catch(error){report.status='FAIL';report.error=error.stack;throw error}
finally{
 const failedBeforeCleanup=report.status==='FAIL';
 for(const release of heldRestores)release();
 for(const held of heldPreferences)held.release();
 const cleanup=await Promise.allSettled([
  Promise.resolve().then(()=>browser?.close()),
  Promise.resolve().then(()=>vite?.close()),
  Promise.resolve().then(()=>staticFixture?.close()),
 ]);
 report.cleanup=cleanup.map((row,index)=>({resource:['browser','sourceVite','staticFixture'][index],status:row.status,...(row.status==='rejected'?{error:String(row.reason)}:{})}));
 report.calls=calls;report.errors=errors;report.external=external;report.reads=reads;
 const failures=cleanup.filter(row=>row.status==='rejected').map(row=>row.reason);
 if(failures.length){console.error('Suggestion fixture cleanup failed',failures);if(report.status!=='FAIL'){report.status='FAIL';report.error='Fixture cleanup failed'}}
 try{await writeFile(output+'/result.json',JSON.stringify(report,null,2)+'\n')}
 catch(error){console.error('Could not save suggestion fixture report',error);if(!failedBeforeCleanup)throw error}
 if(failures.length&&!failedBeforeCleanup)throw new AggregateError(failures,'Suggestion fixture cleanup failed');
}
