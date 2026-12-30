import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {
 CLIENT_PREFERENCE_KEYS,
 CLIENT_PREFERENCE_SPECS,
 CLIENT_PREFERENCE_STORAGE_KEYS,
 DICTATION_PREFERENCE_EVENT,
 applyClientPreferencePatch,
 createClientPreferencesBridge,
 readClientPreferences,
 validateClientPreferencePatch,
} from '../src/client-preferences-bridge.js';
import {RETURN_KEY_STORAGE,createReturnKeyPreference} from '../src/composer-return.js';
import {READING_RETURN_STORAGE,SEND_SCROLL_STORAGE,createSendScrollPreference} from '../src/chat-reading.js';
import {CHAT_LAYOUT_STORAGE,createLayoutPreference} from '../src/chat-layout.js';
import {DICTATION_KEY} from '../src/dictation.js';
import {settingsCatalog} from '../src/settings-catalog.js';

function createMemoryStorage(initial={}){
 const map=new Map(Object.entries(initial));
 return {
  map,
  getItem:key=>map.has(key)?map.get(key):null,
  setItem:(key,value)=>{map.set(key,String(value))},
  removeItem:key=>{map.delete(key)},
  clear:()=>{map.clear()},
 };
}

function makeHostSnapshot(clientId,overrides={}){
 return {
  schemaVersion:1,
  clientId,
  generation:0,
  reported:false,
  revision:0,
  storageVersion:null,
  values:null,
  command:null,
  lastError:null,
  ...overrides,
 };
}

const flush=()=>new Promise(resolve=>setTimeout(resolve,0));

test('preference schema and settings catalog align with shipped backend contract',async()=>{
 assert.deepEqual([...CLIENT_PREFERENCE_KEYS].sort(),[
  'canvasStarts',
  'chatWidth',
  'chatWidthPercent',
  'chatWidthPixels',
  'dictationVisibility',
  'enterReturnKey',
  'navigationStarts',
  'sendScrollBehavior',
 ]);
 assert.deepEqual(CLIENT_PREFERENCE_STORAGE_KEYS,[
  'amplifier.composer.returnKey.v1',
  'amplifier.chat.sendScroll.v1',
  'amplifier.chat.layout.v1',
  'amplifier.dictation.visibility',
 ]);
 assert.equal(CLIENT_PREFERENCE_SPECS.enterReturnKey.default,'automatic');
 assert.deepEqual(CLIENT_PREFERENCE_SPECS.enterReturnKey.values,['automatic','newline','send']);
 assert.equal(CLIENT_PREFERENCE_SPECS.sendScrollBehavior.default,'pin');
 assert.deepEqual(CLIENT_PREFERENCE_SPECS.sendScrollBehavior.values,['pin','follow']);
 assert.equal(CLIENT_PREFERENCE_SPECS.chatWidth.default,'fixed');
 assert.deepEqual(CLIENT_PREFERENCE_SPECS.chatWidth.values,['fixed','percentage','full']);
 assert.deepEqual([CLIENT_PREFERENCE_SPECS.chatWidthPercent.minimum,CLIENT_PREFERENCE_SPECS.chatWidthPercent.maximum,CLIENT_PREFERENCE_SPECS.chatWidthPercent.default],[50,100,100]);
 assert.deepEqual([CLIENT_PREFERENCE_SPECS.chatWidthPixels.minimum,CLIENT_PREFERENCE_SPECS.chatWidthPixels.maximum,CLIENT_PREFERENCE_SPECS.chatWidthPixels.default],[480,2400,960]);
 assert.deepEqual(CLIENT_PREFERENCE_SPECS.navigationStarts.values,['layout','open','closed']);
 assert.deepEqual(CLIENT_PREFERENCE_SPECS.canvasStarts.values,['layout','open','closed']);
 assert.deepEqual(CLIENT_PREFERENCE_SPECS.dictationVisibility.values,['auto','show','hide']);

 // Verify settingsCatalog exposes every browser-local control cleanly so host
 // settings_navigation.py binds client.preferences.* and preferenceKeys without drift.
 const slug=value=>String(value||'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'item';
 const controlsById=new Map();
 for(const category of settingsCatalog.categories){
  for(const page of category.pages){
   for(const section of page.sections||[]){
    for(const control of section.controls||[]){
     const id=control.id||`${page.id}.${slug(control.label)}`;
     controlsById.set(id,control);
    }
   }
  }
 }
 for(const id of [
  'chat-input.enter-return-key',
  'chat-input.when-sending-a-message',
  'appearance.chat-width',
  'appearance.navigation-starts',
  'appearance.canvas-starts',
  'voice.dictation',
  'voice.microphone-in-the-message-box',
 ]){
  const entry=controlsById.get(id);
  assert.ok(entry,`missing settings catalog control ${id}`);
  assert.equal(entry.storage,'This browser',id);
  assert.deepEqual(entry.readActions,[],id);
  assert.deepEqual(entry.writeActions,[],id);
 }
 assert.doesNotMatch(JSON.stringify(settingsCatalog),/Testing & resources/);

 const mainSource=await readFile(new URL('../src/main.jsx',import.meta.url),'utf8');
 assert.match(mainSource,/createClientPreferencesBridge/);
 assert.match(mainSource,/state\?\.clientPreferences/);
 assert.match(mainSource,/client\.preferences\.report/);
});

test('reports full 8-key snapshot on SSE connect, honors legacy send-scroll fallback, and avoids redundant loops',async()=>{
 const storage=createMemoryStorage({
  [RETURN_KEY_STORAGE]:'newline',
  [READING_RETURN_STORAGE]:'follow',
  [CHAT_LAYOUT_STORAGE]:JSON.stringify({widthMode:'percentage',width:960,percentage:80,navigation:'open',canvas:'closed'}),
  [DICTATION_KEY]:'show',
 });
 const target=new EventTarget();
 const calls=[];
 const dispatch=async(action,args)=>{
  calls.push({action,args});
  return {accepted:true,result:{...args,reported:true}};
 };
 const bridge=createClientPreferencesBridge({
  clientId:'browser-a',
  dispatch,
  storage:()=>storage,
  eventTarget:()=>target,
 });

 // Wrong-client snapshot is ignored completely.
 await bridge.observe(makeHostSnapshot('browser-b'),{connected:true});
 assert.equal(calls.length,0);

 // Duplicate pre-report frames arriving back-to-back only emit one initial report.
 const first=bridge.observe(makeHostSnapshot('browser-a'),{connected:true});
 const duplicatePreReport=bridge.observe(makeHostSnapshot('browser-a'),{connected:true});
 await Promise.all([first,duplicatePreReport]);

 assert.equal(calls.length,1);
 assert.equal(calls[0].action,'client.preferences.report');
 assert.equal(calls[0].args.clientId,'browser-a');
 assert.equal(calls[0].args.generation,1);
 assert.equal(calls[0].args.revision,1);
 assert.equal(calls[0].args.status,'ready');
 assert.equal(typeof calls[0].args.storageVersion,'string');
 assert.ok(calls[0].args.storageVersion.length>0&&calls[0].args.storageVersion.length<=200);
 assert.deepEqual(calls[0].args.values,{
  enterReturnKey:'newline',
  sendScrollBehavior:'follow',
  chatWidth:'percentage',
  chatWidthPercent:80,
  chatWidthPixels:960,
  navigationStarts:'open',
  canvasStarts:'closed',
  dictationVisibility:'show',
 });

 // Echo of confirmed snapshot from host does not re-trigger reporting.
 await bridge.observe(makeHostSnapshot('browser-a',{
  generation:1,
  reported:true,
  revision:1,
  storageVersion:calls[0].args.storageVersion,
  values:{...calls[0].args.values},
 }),{connected:true});
 assert.equal(calls.length,1);

 bridge.disconnect();
});

test('reports live updates when any of the 4 preference modules or storage events change',async()=>{
 const storage=createMemoryStorage();
 const target=new EventTarget();
 const returnStore=createReturnKeyPreference({storage:()=>storage,eventTarget:target});
 const scrollStore=createSendScrollPreference({storage:()=>storage,eventTarget:target});
 const layoutStore=createLayoutPreference({storage:()=>storage,eventTarget:target});
 const calls=[];
 let hostState=makeHostSnapshot('browser-a');
 const dispatch=async(action,args)=>{
  calls.push({action,args});
  hostState={
   ...hostState,
   generation:args.generation,
   revision:args.revision,
   reported:args.status==='ready'||args.status==='stored',
   storageVersion:args.storageVersion,
   values:{...args.values},
  };
  return {accepted:true,result:hostState};
 };
 const bridge=createClientPreferencesBridge({
  clientId:'browser-a',
  dispatch,
  storage:()=>storage,
  eventTarget:()=>target,
  stores:[returnStore,scrollStore,layoutStore],
 });

 await bridge.observe(hostState,{connected:true});
 assert.equal(calls.length,1);
 assert.deepEqual(calls[0].args.values,{
  enterReturnKey:'automatic',
  sendScrollBehavior:'pin',
  chatWidth:'fixed',
  chatWidthPercent:100,
  chatWidthPixels:960,
  navigationStarts:'layout',
  canvasStarts:'layout',
  dictationVisibility:'auto',
 });

 // 1. Local UI change: Return key
 returnStore.set('send');
 await flush();
 assert.equal(calls.length,2);
 assert.equal(calls[1].args.revision,2);
 assert.equal(calls[1].args.values.enterReturnKey,'send');

 // 2. Local UI change: Send scroll behavior
 scrollStore.set('follow');
 await flush();
 assert.equal(calls.length,3);
 assert.equal(calls[2].args.revision,3);
 assert.equal(calls[2].args.values.sendScrollBehavior,'follow');

 // 3. Local UI change: Chat layout
 layoutStore.set({widthMode:'full',navigation:'closed',canvas:'open'});
 await flush();
 assert.equal(calls.length,4);
 assert.equal(calls[3].args.revision,4);
 assert.equal(calls[3].args.values.chatWidth,'full');
 assert.equal(calls[3].args.values.navigationStarts,'closed');
 assert.equal(calls[3].args.values.canvasStarts,'open');

 // 4. Local UI change: Dictation visibility (same-tab custom event)
 storage.setItem(DICTATION_KEY,'hide');
 target.dispatchEvent(new Event(DICTATION_PREFERENCE_EVENT));
 await flush();
 assert.equal(calls.length,5);
 assert.equal(calls[4].args.revision,5);
 assert.equal(calls[4].args.values.dictationVisibility,'hide');

 // 5. Cross-tab storage event on watched key
 storage.setItem(RETURN_KEY_STORAGE,'newline');
 target.dispatchEvent(Object.assign(new Event('storage'),{key:RETURN_KEY_STORAGE}));
 await flush();
 assert.equal(calls.length,6);
 assert.equal(calls[5].args.revision,6);
 assert.equal(calls[5].args.values.enterReturnKey,'newline');

 // 6. Unrelated storage key does not trigger report
 storage.setItem('unrelated.key','123');
 target.dispatchEvent(Object.assign(new Event('storage'),{key:'unrelated.key'}));
 await flush();
 assert.equal(calls.length,6);

 // 7. localStorage.clear() (storage event with key: null) resets to defaults and reports
 storage.clear();
 target.dispatchEvent(Object.assign(new Event('storage'),{key:null}));
 await flush();
 assert.equal(calls.length,7);
 assert.equal(calls[6].args.revision,7);
 assert.equal(calls[6].args.values.enterReturnKey,'automatic');
 assert.equal(calls[6].args.values.sendScrollBehavior,'pin');
 assert.equal(calls[6].args.values.chatWidth,'fixed');
 assert.equal(calls[6].args.values.dictationVisibility,'auto');

 bridge.disconnect();
});

test('applies host-initiated client.preferences.update with generation-matched full-key ack and ignores stale/duplicate/wrong-client commands',async()=>{
 const storage=createMemoryStorage();
 const target=new EventTarget();
 const returnStore=createReturnKeyPreference({storage:()=>storage,eventTarget:target});
 const scrollStore=createSendScrollPreference({storage:()=>storage,eventTarget:target});
 const layoutStore=createLayoutPreference({storage:()=>storage,eventTarget:target});
 let dictationEvents=0;
 target.addEventListener(DICTATION_PREFERENCE_EVENT,()=>{dictationEvents++});

 const calls=[];
 const dispatch=async(action,args)=>{
  calls.push({action,args});
  return {accepted:true,result:{...args,reported:true,stored:args.status==='stored',acknowledged:!!args.commandId}};
 };
 const bridge=createClientPreferencesBridge({
  clientId:'browser-a',
  dispatch,
  storage:()=>storage,
  eventTarget:()=>target,
  stores:[returnStore,scrollStore,layoutStore],
 });

 await bridge.observe(makeHostSnapshot('browser-a'),{connected:true});
 assert.equal(calls.length,1);
 const initialSV=calls[0].args.storageVersion;

 // Stale generation command is ignored without storage writes or ack.
 await bridge.observe(makeHostSnapshot('browser-a',{
  generation:1,
  reported:true,
  revision:1,
  storageVersion:initialSV,
  values:calls[0].args.values,
  command:{
   id:'cmd-stale-gen',
   clientId:'browser-a',
   generation:0,
   expectedRevision:1,
   expectedStorageVersion:initialSV,
   patch:{enterReturnKey:'send'},
  },
 }),{connected:true});
 assert.equal(calls.length,1);
 assert.equal(storage.getItem(RETURN_KEY_STORAGE),null);

 // Wrong-client command is ignored without storage writes or ack.
 await bridge.observe(makeHostSnapshot('browser-a',{
  generation:1,
  reported:true,
  revision:1,
  storageVersion:initialSV,
  values:calls[0].args.values,
  command:{
   id:'cmd-wrong-client',
   clientId:'browser-b',
   generation:1,
   expectedRevision:1,
   expectedStorageVersion:initialSV,
   patch:{enterReturnKey:'send'},
  },
 }),{connected:true});
 assert.equal(calls.length,1);
 assert.equal(storage.getItem(RETURN_KEY_STORAGE),null);

 // Valid multi-key command across all 4 storage keys.
 const cmd={
  id:'cmd-1',
  clientId:'browser-a',
  generation:1,
  expectedRevision:1,
  expectedStorageVersion:initialSV,
  patch:{
   enterReturnKey:'newline',
   sendScrollBehavior:'follow',
   chatWidth:'percentage',
   chatWidthPercent:85,
   chatWidthPixels:1120,
   navigationStarts:'open',
   canvasStarts:'closed',
   dictationVisibility:'hide',
  },
 };
 await bridge.observe(makeHostSnapshot('browser-a',{
  generation:1,
  reported:true,
  revision:1,
  storageVersion:initialSV,
  values:calls[0].args.values,
  command:cmd,
 }),{connected:true});

 // Exactly one ack report (no extra ready report from store refresh).
 assert.equal(calls.length,2);
 const ack=calls[1].args;
 assert.equal(calls[1].action,'client.preferences.report');
 assert.equal(ack.clientId,'browser-a');
 assert.equal(ack.generation,1);
 assert.equal(ack.revision,2);
 assert.equal(ack.commandId,'cmd-1');
 assert.equal(ack.status,'stored');
 assert.notEqual(ack.storageVersion,initialSV);
 assert.deepEqual(ack.values,{
  enterReturnKey:'newline',
  sendScrollBehavior:'follow',
  chatWidth:'percentage',
  chatWidthPercent:85,
  chatWidthPixels:1120,
  navigationStarts:'open',
  canvasStarts:'closed',
  dictationVisibility:'hide',
 });

 // Verify localStorage persisted exact shipped schemas.
 assert.equal(storage.getItem(RETURN_KEY_STORAGE),'newline');
 assert.equal(storage.getItem(SEND_SCROLL_STORAGE),'follow');
 assert.deepEqual(JSON.parse(storage.getItem(CHAT_LAYOUT_STORAGE)),{
  widthMode:'percentage',
  width:1120,
  percentage:85,
  navigation:'open',
  canvas:'closed',
 });
 assert.equal(storage.getItem(DICTATION_KEY),'hide');

 // Verify live stores and dictation event reflected the changes immediately.
 assert.equal(returnStore.getSnapshot().value,'newline');
 assert.equal(scrollStore.getSnapshot().value,'follow');
 assert.deepEqual(layoutStore.getSnapshot().value,{
  widthMode:'percentage',
  width:1120,
  percentage:85,
  navigation:'open',
  canvas:'closed',
 });
 assert.equal(dictationEvents,1);

 // Duplicate delivery of the same command ID is ignored.
 await bridge.observe(makeHostSnapshot('browser-a',{
  generation:1,
  reported:true,
  revision:1,
  storageVersion:initialSV,
  values:calls[0].args.values,
  command:cmd,
 }),{connected:true});
 assert.equal(calls.length,2);

 // Host restart (generation resets to 0) triggers clean re-report.
 await bridge.observe(makeHostSnapshot('browser-a',{
  generation:0,
  reported:false,
  revision:0,
 }),{connected:true});
 assert.equal(calls.length,3);
 assert.equal(calls[2].args.status,'ready');
 assert.equal(calls[2].args.generation,1);
 assert.equal(calls[2].args.values.enterReturnKey,'newline');

 bridge.disconnect();
});

test('new document advances generation past an old host command and clears it via ready report',async()=>{
 const storage=createMemoryStorage();
 const target=new EventTarget();
 const calls=[];
 const bridge=createClientPreferencesBridge({
  clientId:'browser-a',
  dispatch:async(action,args)=>{calls.push({action,args});return {accepted:true,result:{}}},
  storage:()=>storage,
  eventTarget:()=>target,
 });

 await bridge.observe(makeHostSnapshot('browser-a',{
  generation:3,
  reported:true,
  revision:5,
  command:{
   id:'cmd-from-previous-doc',
   clientId:'browser-a',
   generation:3,
   patch:{enterReturnKey:'send'},
  },
 }),{connected:true});

 assert.equal(calls.length,1);
 assert.equal(calls[0].args.generation,4);
 assert.equal(calls[0].args.status,'ready');
 assert.equal(calls[0].args.commandId,undefined);
 assert.equal(storage.getItem(RETURN_KEY_STORAGE),null);

 bridge.disconnect();
});

test('live React settings components update immediately without reload and report UI edits back to host',async t=>{
 const prior={
  window:globalThis.window,
  navigator:globalThis.navigator,
  localStorage:Object.getOwnPropertyDescriptor(globalThis,'localStorage'),
 };
 const storage=createMemoryStorage();
 const win=Object.assign(new EventTarget(),{matchMedia:()=>({matches:false})});
 globalThis.window=win;
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage});
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;

 const vite=await createServer({
  configFile:false,
  server:{middlewareMode:true,hmr:false,watch:null},
  appType:'custom',
  optimizeDeps:{noDiscovery:true,include:[]},
 });
 t.after(async()=>{
  await vite.close();
  if(prior.window===undefined)delete globalThis.window;else globalThis.window=prior.window;
  if(prior.localStorage)Object.defineProperty(globalThis,'localStorage',prior.localStorage);else delete globalThis.localStorage;
 });

 const {ComposerReturnSettings,returnKeyPreference}=await vite.ssrLoadModule('/src/composer-return-preference.jsx');
 const {ReadingSettings,sendScrollPreference}=await vite.ssrLoadModule('/src/chat-reading-preference.jsx');
 const {LayoutSettings,layoutPreferenceStore}=await vite.ssrLoadModule('/src/chat-layout-preference.jsx');
 const {DictationSettings}=await vite.ssrLoadModule('/src/dictation-controls.jsx');
 const {createClientPreferencesBridge:createBridge}=await vite.ssrLoadModule('/src/client-preferences-bridge.js');

 const calls=[];
 const bridge=createBridge({
  clientId:'browser-ui',
  dispatch:async(action,args)=>{calls.push({action,args});return {accepted:true,result:{...args,reported:true}}},
  storage:()=>storage,
  eventTarget:()=>win,
  stores:[returnKeyPreference,sendScrollPreference,layoutPreferenceStore],
 });

 let root;
 try{
  await act(async()=>{
   root=create(React.createElement(React.Fragment,null,
    React.createElement(ComposerReturnSettings),
    React.createElement(ReadingSettings),
    React.createElement(LayoutSettings),
    React.createElement(DictationSettings),
   ));
  });

  await bridge.observe(makeHostSnapshot('browser-ui'),{connected:true});
  assert.equal(calls.length,1);
  const initialSV=calls[0].args.storageVersion;

  // Apply host update across all 4 mounted preference sections without reload.
  await act(async()=>{
   await bridge.observe(makeHostSnapshot('browser-ui',{
    generation:1,
    reported:true,
    revision:1,
    storageVersion:initialSV,
    values:calls[0].args.values,
    command:{
     id:'cmd-live-ui',
     clientId:'browser-ui',
     generation:1,
     expectedRevision:1,
     expectedStorageVersion:initialSV,
     patch:{
      enterReturnKey:'send',
      sendScrollBehavior:'follow',
      chatWidth:'percentage',
      chatWidthPercent:75,
      navigationStarts:'closed',
      canvasStarts:'open',
      dictationVisibility:'hide',
     },
    },
   }),{connected:true});
  });

  // Verify every mounted select/input updated immediately!
  const selects=root.root.findAllByType('select');
  const selectValues=selects.map(node=>node.props.value);
  assert.ok(selectValues.includes('send'),'ComposerReturnSettings updated live');
  assert.ok(selectValues.includes('follow'),'ReadingSettings updated live');
  assert.ok(selectValues.includes('percentage'),'LayoutSettings chat width updated live');
  assert.ok(selectValues.includes('closed'),'LayoutSettings navigationStarts updated live');
  assert.ok(selectValues.includes('open'),'LayoutSettings canvasStarts updated live');
  assert.ok(selectValues.includes('hide'),'DictationSettings updated live');
  const slider=root.root.findByProps({type:'range'});
  assert.equal(slider.props.value,75,'LayoutSettings percentage slider updated live');

  assert.equal(calls.length,2);
  assert.equal(calls[1].args.status,'stored');
  assert.equal(calls[1].args.commandId,'cmd-live-ui');

  // Verify a user edit in the mounted UI triggers a live ready report back to host.
  const dictationSelect=root.root.findByProps({id:'dictation-visibility'});
  await act(async()=>{
   dictationSelect.props.onChange({target:{value:'show'}});
   await flush();
  });
  assert.equal(calls.length,3);
  assert.equal(calls[2].args.status,'ready');
  assert.equal(calls[2].args.values.dictationVisibility,'show');
  assert.equal(calls[2].args.values.enterReturnKey,'send');
 }finally{
  bridge.disconnect();
  await act(async()=>{root?.unmount()});
 }
});

test('handles malformed patches, CAS conflicts, storage unavailability, and write rollback cleanly',async()=>{
 // Direct validation checks
 assert.throws(()=>validateClientPreferencePatch(null),/must be an object/);
 assert.throws(()=>validateClientPreferencePatch({}),/at least one/);
 assert.throws(()=>validateClientPreferencePatch({bogus:'x'}),/Unknown browser preference/);
 assert.throws(()=>validateClientPreferencePatch({enterReturnKey:'tab'}),/must be one of/);
 assert.throws(()=>validateClientPreferencePatch({chatWidthPercent:49}),/integer between 50 and 100/);
 assert.throws(()=>validateClientPreferencePatch({chatWidthPercent:true}),/integer between 50 and 100/);
 assert.throws(()=>validateClientPreferencePatch({chatWidthPixels:2401}),/integer between 480 and 2400/);

 // 1. Storage unavailable on initial connect -> reports status: 'failed' with empty values, no loop, then recovers.
 let storageAvailable=false;
 const backing=createMemoryStorage();
 const flakyStorage={
  getItem:key=>{if(!storageAvailable)throw Error('SecurityError: storage denied');return backing.getItem(key)},
  setItem:(key,value)=>{if(!storageAvailable)throw Error('QuotaExceededError');backing.setItem(key,value)},
  removeItem:key=>{backing.removeItem(key)},
 };
 const target=new EventTarget();
 const calls=[];
 const bridge=createClientPreferencesBridge({
  clientId:'browser-err',
  dispatch:async(action,args)=>{calls.push({action,args});return {accepted:true,result:{...args}}},
  storage:()=>flakyStorage,
  eventTarget:()=>target,
 });

 await bridge.observe(makeHostSnapshot('browser-err'),{connected:true});
 assert.equal(calls.length,1);
 assert.equal(calls[0].args.status,'failed');
 assert.deepEqual(calls[0].args.values,{});
 assert.equal(calls[0].args.storageVersion,null);
 assert.match(calls[0].args.error,/SecurityError/);

 // SSE echo of our failed report must not cause an infinite retry loop.
 await bridge.observe(makeHostSnapshot('browser-err',{
  generation:1,
  reported:false,
  revision:1,
  storageVersion:null,
  values:null,
  lastError:calls[0].args.error,
 }),{connected:true});
 assert.equal(calls.length,1);

 // Storage recovers -> reconcile reports status: 'ready' with all 8 values.
 storageAvailable=true;
 await bridge.reconcile();
 assert.equal(calls.length,2);
 assert.equal(calls[1].args.status,'ready');
 assert.equal(calls[1].args.revision,2);
 assert.equal(Object.keys(calls[1].args.values).length,8);
 const readySV=calls[1].args.storageVersion;

 // 2. Malformed patch in host command -> refuses without mutating storage and sends status: 'failed' ack.
 await bridge.observe(makeHostSnapshot('browser-err',{
  generation:1,
  reported:true,
  revision:2,
  storageVersion:readySV,
  values:calls[1].args.values,
  command:{
   id:'cmd-bad-patch',
   clientId:'browser-err',
   generation:1,
   expectedRevision:2,
   expectedStorageVersion:readySV,
   patch:{chatWidthPercent:999},
  },
 }),{connected:true});
 assert.equal(calls.length,3);
 assert.equal(calls[2].args.commandId,'cmd-bad-patch');
 assert.equal(calls[2].args.status,'failed');
 assert.match(calls[2].args.error,/integer between 50 and 100/);
 assert.equal(backing.getItem(CHAT_LAYOUT_STORAGE),null);

 // 3. Concurrent storage modification (CAS mismatch) -> refuses to overwrite newer value and sends failed ack.
 backing.setItem(RETURN_KEY_STORAGE,'send');
 await bridge.observe(makeHostSnapshot('browser-err',{
  generation:1,
  reported:true,
  revision:3,
  storageVersion:readySV,
  values:calls[1].args.values,
  command:{
   id:'cmd-cas-conflict',
   clientId:'browser-err',
   generation:1,
   expectedRevision:3,
   expectedStorageVersion:readySV,
   patch:{enterReturnKey:'newline'},
  },
 }),{connected:true});
 assert.equal(calls.length,4);
 assert.equal(calls[3].args.commandId,'cmd-cas-conflict');
 assert.equal(calls[3].args.status,'failed');
 assert.match(calls[3].args.error,/changed before/);
 assert.equal(backing.getItem(RETURN_KEY_STORAGE),'send','newer local value preserved');

 // 4. Storage write failure mid-batch rolls back earlier written keys and sends failed ack.
 const freshSV=readClientPreferences(flakyStorage).storageVersion;
 const partialStorage={
  getItem:key=>backing.getItem(key),
  setItem:(key,value)=>{
   if(key===DICTATION_KEY)throw Error('QuotaExceededError: disk full');
   backing.setItem(key,value);
  },
  removeItem:key=>backing.removeItem(key),
 };
 assert.throws(()=>applyClientPreferencePatch(partialStorage,{
  enterReturnKey:'newline',
  dictationVisibility:'hide',
 }),/QuotaExceededError/);
 assert.equal(backing.getItem(RETURN_KEY_STORAGE),'send','rolled back earlier key in multi-key batch');
 assert.equal(backing.getItem(DICTATION_KEY),null);

 // 5. Storage fails on command execution -> sends failed ack with commandId.
 storageAvailable=false;
 await bridge.observe(makeHostSnapshot('browser-err',{
  generation:1,
  reported:true,
  revision:4,
  storageVersion:freshSV,
  values:calls[3].args.values,
  command:{
   id:'cmd-storage-gone',
   clientId:'browser-err',
   generation:1,
   expectedRevision:4,
   expectedStorageVersion:freshSV,
   patch:{sendScrollBehavior:'follow'},
  },
 }),{connected:true});
 assert.equal(calls.length,5);
 assert.equal(calls[4].args.commandId,'cmd-storage-gone');
 assert.equal(calls[4].args.status,'failed');
 assert.deepEqual(calls[4].args.values,{});
 assert.equal(calls[4].args.storageVersion,null);

 // 6. Unconfirmed storage read-back (silently dropped write) fails cleanly and rolls back.
 const lyingStorage={
  getItem:key=>backing.getItem(key),
  setItem:()=>{},
  removeItem:key=>backing.removeItem(key),
 };
 assert.throws(()=>applyClientPreferencePatch(lyingStorage,{sendScrollBehavior:'follow'}),/did not confirm/);

 bridge.disconnect();
});

test('retries failed stored and failed command ACKs without replaying storage writes and prunes obsolete generations',async()=>{
 const backing=createMemoryStorage();
 let setItemCalls=0;
 const storage={
  getItem:key=>backing.getItem(key),
  setItem:(key,value)=>{setItemCalls++;backing.setItem(key,value)},
  removeItem:key=>backing.removeItem(key),
 };
 const target=new EventTarget();
 const returnStore=createReturnKeyPreference({storage:()=>storage,eventTarget:target});
 let refreshCalls=0;
 const origRefresh=returnStore.refresh;
 returnStore.refresh=()=>{refreshCalls++;return origRefresh()};

 const calls=[];
 let failNextAck=false;
 const dispatch=async(action,args)=>{
  calls.push({action,args});
  if(args.commandId&&failNextAck){
   failNextAck=false;
   throw Error('HTTP 409 transient reconnect conflict');
  }
  return {accepted:true,result:{...args,reported:true,stored:args.status==='stored',acknowledged:!!args.commandId}};
 };

 const bridge=createClientPreferencesBridge({
  clientId:'browser-ack',
  dispatch,
  storage:()=>storage,
  eventTarget:()=>target,
  stores:[returnStore],
 });

 // 1. Initial ready report
 await bridge.observe(makeHostSnapshot('browser-ack'),{connected:true});
 assert.equal(calls.length,1);
 assert.equal(calls[0].args.status,'ready');
 const initialSV=calls[0].args.storageVersion;

 // 2. Host sends command -> storage succeeds -> first stored ACK rejects
 failNextAck=true;
 const cmd={
  id:'cmd-ack-retry',
  clientId:'browser-ack',
  generation:1,
  expectedRevision:1,
  expectedStorageVersion:initialSV,
  patch:{enterReturnKey:'newline'},
 };
 await bridge.observe(makeHostSnapshot('browser-ack',{
  generation:1,
  reported:true,
  revision:1,
  storageVersion:initialSV,
  values:calls[0].args.values,
  command:cmd,
 }),{connected:true});

 assert.equal(calls.length,2);
 assert.equal(calls[1].args.commandId,'cmd-ack-retry');
 assert.equal(calls[1].args.status,'stored');
 assert.equal(setItemCalls,1,'storage written once');
 assert.equal(refreshCalls,1,'live store refreshed once');
 assert.equal(backing.getItem(RETURN_KEY_STORAGE),'newline');
 assert.equal(bridge.getStatus().status,'failed');

 // 3. Next snapshot still carrying cmd-ack-retry resends stored ACK WITHOUT replaying storage writes
 await bridge.observe(makeHostSnapshot('browser-ack',{
  generation:1,
  reported:true,
  revision:1,
  storageVersion:initialSV,
  values:calls[0].args.values,
  command:cmd,
 }),{connected:true});

 assert.equal(calls.length,3);
 assert.equal(calls[2].args.commandId,'cmd-ack-retry');
 assert.equal(calls[2].args.status,'stored');
 assert.equal(calls[2].args.values.enterReturnKey,'newline');
 assert.equal(calls[2].args.storageVersion,calls[1].args.storageVersion);
 assert.equal(setItemCalls,1,'storage writes were NOT replayed on ACK retry');
 assert.equal(refreshCalls,1,'live store was NOT re-refreshed on ACK retry');
 assert.equal(bridge.getStatus().status,'stored');

 // 4. Subsequent duplicate snapshot after ACK succeeded is ignored cleanly
 await bridge.observe(makeHostSnapshot('browser-ack',{
  generation:1,
  reported:true,
  revision:1,
  storageVersion:initialSV,
  values:calls[0].args.values,
  command:cmd,
 }),{connected:true});
 assert.equal(calls.length,3);
 assert.equal(setItemCalls,1);

 // 5. Failed command ACK that rejects is retried via reconcile() without replaying writes
 failNextAck=true;
 const badCmd={
  id:'cmd-failed-ack-retry',
  clientId:'browser-ack',
  generation:1,
  expectedRevision:3,
  expectedStorageVersion:calls[2].args.storageVersion,
  patch:{chatWidthPercent:999},
 };
 await bridge.observe(makeHostSnapshot('browser-ack',{
  generation:1,
  reported:true,
  revision:3,
  storageVersion:calls[2].args.storageVersion,
  values:calls[2].args.values,
  command:badCmd,
 }),{connected:true});
 assert.equal(calls.length,4);
 assert.equal(calls[3].args.commandId,'cmd-failed-ack-retry');
 assert.equal(calls[3].args.status,'failed');

 await bridge.reconcile();
 assert.equal(calls.length,5);
 assert.equal(calls[4].args.commandId,'cmd-failed-ack-retry');
 assert.equal(calls[4].args.status,'failed');
 assert.match(calls[4].args.error,/integer between 50 and 100/);
 assert.equal(setItemCalls,1);

 // 6. Unacknowledged command from old generation is pruned when generation advances on reconnect
 failNextAck=true;
 const staleGenCmd={
  id:'cmd-stale-before-advance',
  clientId:'browser-ack',
  generation:1,
  expectedRevision:5,
  expectedStorageVersion:calls[2].args.storageVersion,
  patch:{sendScrollBehavior:'follow'},
 };
 await bridge.observe(makeHostSnapshot('browser-ack',{
  generation:1,
  reported:true,
  revision:5,
  storageVersion:calls[2].args.storageVersion,
  values:calls[2].args.values,
  command:staleGenCmd,
 }),{connected:true});
 assert.equal(calls.length,6);
 assert.equal(setItemCalls,2);

 bridge.disconnect();
 await bridge.observe(makeHostSnapshot('browser-ack',{
  generation:2,
  reported:true,
  revision:1,
  command:{
   ...staleGenCmd,
   generation:2,
  },
 }),{connected:true});
 // Generation advanced to 3; sends clean ready report without retrying stale gen-1 command.
 assert.equal(calls.length,7);
 assert.equal(calls[6].args.generation,3);
 assert.equal(calls[6].args.status,'ready');
 assert.equal(calls[6].args.commandId,undefined);
 assert.equal(setItemCalls,2);

 bridge.disconnect();
});

test('connection epoch invalidates queued commands across disconnect and reconnect without command',async()=>{
 const backing=createMemoryStorage();
 let setItemCalls=0;
 const storage={
  getItem:key=>backing.getItem(key),
  setItem:(key,value)=>{setItemCalls++;backing.setItem(key,value)},
  removeItem:key=>backing.removeItem(key),
 };
 const target=new EventTarget();
 const calls=[];
 let releaseInitialReport;
 const initialReportGate=new Promise(resolve=>{releaseInitialReport=resolve});

 const dispatch=async(action,args)=>{
  calls.push({action,args});
  if(calls.length===1){
   await initialReportGate;
  }
  return {accepted:true,result:{...args,reported:true}};
 };

 const bridge=createClientPreferencesBridge({
  clientId:'browser-epoch',
  dispatch,
  storage:()=>storage,
  eventTarget:()=>target,
 });

 // 1. Start initial connect (holds promise queue open while awaiting sendReport)
 const firstConnect=bridge.observe(makeHostSnapshot('browser-epoch'),{connected:true});
 await flush();
 assert.equal(calls.length,1);
 assert.equal(calls[0].args.status,'ready');

 // 2. Enqueue a command while firstConnect is still in-flight
 const queuedCommand=bridge.observe(makeHostSnapshot('browser-epoch',{
  generation:1,
  reported:true,
  revision:1,
  command:{
   id:'cmd-before-disconnect',
   clientId:'browser-epoch',
   generation:1,
   expectedRevision:1,
   patch:{enterReturnKey:'send'},
  },
 }),{connected:true});

 // 3. Disconnect (e.g. auth change / stream drop) and immediately reconnect with NO command
 bridge.disconnect();
 const reconnectWithoutCommand=bridge.observe(makeHostSnapshot('browser-epoch',{
  generation:1,
  reported:false,
  revision:0,
  command:null,
 }),{connected:true});

 // 4. Release the initial in-flight request so the queue drains
 releaseInitialReport();
 await Promise.all([firstConnect,queuedCommand,reconnectWithoutCommand]);

 // Queued pre-disconnect command must NOT have written storage or sent any command report!
 assert.equal(setItemCalls,0,'queued pre-disconnect command must not mutate storage');
 assert.equal(backing.getItem(RETURN_KEY_STORAGE),null);
 assert.equal(calls.some(entry=>entry.args.commandId==='cmd-before-disconnect'),false);
 assert.equal(calls.length,2,'only initial ready + post-reconnect ready reports sent');
 assert.equal(calls[1].args.status,'ready');
 assert.equal(calls[1].args.values.enterReturnKey,'automatic');

 bridge.disconnect();
});

test('verifies rollback on partial write failure, reconciles live stores, and reports incomplete rollback explicitly',async()=>{
 const backing=createMemoryStorage({
  [RETURN_KEY_STORAGE]:'send',
 });
 let writesToReturn=0;
 const failingRollbackStorage={
  getItem:key=>backing.getItem(key),
  setItem:(key,value)=>{
   if(key===RETURN_KEY_STORAGE){
    writesToReturn++;
    // First write succeeds ('newline'); second write (rollback to 'send') throws!
    if(writesToReturn===1){
     backing.setItem(key,value);
     return;
    }
    throw Error('RestoreWriteError: storage locked');
   }
   if(key===DICTATION_KEY){
    throw Error('QuotaExceededError: disk full');
   }
   backing.setItem(key,value);
  },
  removeItem:key=>backing.removeItem(key),
 };
 const target=new EventTarget();
 const returnStore=createReturnKeyPreference({storage:()=>failingRollbackStorage,eventTarget:target});
 assert.equal(returnStore.getSnapshot().value,'send');

 const calls=[];
 const bridge=createClientPreferencesBridge({
  clientId:'browser-rollback',
  dispatch:async(action,args)=>{calls.push({action,args});return {accepted:true,result:{...args}}},
  storage:()=>failingRollbackStorage,
  eventTarget:()=>target,
  stores:[returnStore],
 });

 await bridge.observe(makeHostSnapshot('browser-rollback'),{connected:true});
 assert.equal(calls.length,1);
 const initialSV=calls[0].args.storageVersion;

 await bridge.observe(makeHostSnapshot('browser-rollback',{
  generation:1,
  reported:true,
  revision:1,
  storageVersion:initialSV,
  values:calls[0].args.values,
  command:{
   id:'cmd-incomplete-rollback',
   clientId:'browser-rollback',
   generation:1,
   expectedRevision:1,
   expectedStorageVersion:initialSV,
   patch:{
    enterReturnKey:'newline',
    dictationVisibility:'hide',
   },
  },
 }),{connected:true});

 // Key 1 stayed written because rollback threw; live store MUST be reconciled to match actual storage!
 assert.equal(backing.getItem(RETURN_KEY_STORAGE),'newline');
 assert.equal(backing.getItem(DICTATION_KEY),null);
 assert.equal(returnStore.getSnapshot().value,'newline','live store reconciled to actual storage after incomplete rollback');

 // Exactly one failed ACK (no stray ready loop from store reconciliation), with explicit incomplete-rollback error + fresh actual values/storageVersion.
 assert.equal(calls.length,2);
 const ack=calls[1].args;
 assert.equal(ack.commandId,'cmd-incomplete-rollback');
 assert.equal(ack.status,'failed');
 assert.match(ack.error,/QuotaExceededError/);
 assert.match(ack.error,/Incomplete rollback/i);
 assert.match(ack.error,/RestoreWriteError/);
 assert.equal(ack.values.enterReturnKey,'newline');
 assert.equal(ack.values.dictationVisibility,'auto');
 assert.equal(ack.storageVersion,readClientPreferences(failingRollbackStorage).storageVersion);
 assert.notEqual(ack.storageVersion,initialSV);

 // Also verify silent rollback failure (removeItem no-op caught by read-back verification) throws incomplete rollback!
 const silentRemoveBacking=createMemoryStorage();
 const silentRemoveStorage={
  getItem:key=>silentRemoveBacking.getItem(key),
  setItem:(key,value)=>{
   if(key===DICTATION_KEY)throw Error('QuotaExceededError: disk full');
   silentRemoveBacking.setItem(key,value);
  },
  removeItem:()=>{/* silently fails to remove */},
 };
 assert.throws(
  ()=>applyClientPreferencePatch(silentRemoveStorage,{enterReturnKey:'newline',dictationVisibility:'hide'}),
  err=>err?.rollbackIncomplete===true&&/Incomplete rollback/i.test(err.message)&&/restore not confirmed/i.test(err.message)
 );

 bridge.disconnect();
});
