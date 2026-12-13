// Finite captured catalogs exercised against production forms with synthetic
// peers. No provider refresh, credential lookup, probe, inference or hardware.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {create} from 'react-test-renderer';
import {readFile} from 'node:fs/promises';
import {createServer} from 'vite';
import {providerFields} from '../src/setup-data.js';
const fixture=JSON.parse(await readFile(new URL('./fixtures/model-options-depth.json',import.meta.url),'utf8'));
const voice=JSON.parse(await readFile(new URL('../.build-inputs/amplifier_web/voice_options.json',import.meta.url),'utf8'));
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ProviderSettings}=await vite.ssrLoadModule('/src/setup.jsx');
const {AIConnections}=await vite.ssrLoadModule('/src/ai-connections.jsx');
const {VoiceSettings}=await vite.ssrLoadModule('/src/settings-personal.jsx');
const {DictationSettings}=await vite.ssrLoadModule('/src/dictation-controls.jsx');
const {ConfigurationBoundary}=await vite.ssrLoadModule('/src/configuration-scope.jsx');
const {SettingsDraftProvider}=await vite.ssrLoadModule('/src/settings-drafts.jsx');
const {knownProviders}=await vite.ssrLoadModule('/src/ai-connections-data.js');
const {ModelSelect}=await vite.ssrLoadModule('/src/model-select.jsx');
test.after(()=>vite.close());globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const text=node=>typeof node==='string'?node:(node.children||[]).map(text).join('');
const button=(root,label)=>root.root.findAllByType('button').find(node=>text(node)===label);
const control=(root,id)=>root.root.findAll(node=>['input','select','textarea'].includes(node.type)&&node.props.id===id)[0];
test.beforeEach(t=>{
 const prior={window:globalThis.window,document:globalThis.document,storage:Object.getOwnPropertyDescriptor(globalThis,'localStorage')};
 globalThis.window=Object.assign(new EventTarget(),{SpeechRecognition:undefined});
 globalThis.document=new EventTarget();
 const storage=new Map();
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)}});
 t.after(()=>{
  if(prior.window===undefined)delete globalThis.window;else globalThis.window=prior.window;
  if(prior.document===undefined)delete globalThis.document;else globalThis.document=prior.document;
  if(prior.storage)Object.defineProperty(globalThis,'localStorage',prior.storage);else delete globalThis.localStorage;
 });
});
function providerState(provider,model,config={}){
 const sharedCatalogKey='fixture-account:'+provider.id;
 return {view:{providerEditor:{id:provider.id,module:provider.module,model,config:JSON.stringify(config),detailOpen:true,dirty:true,credentialMode:'private'}},
  setup:{providersLoadedAt:1,providers:[{id:provider.id,module:provider.module,sharedCatalogKey,credentialsConfigured:true,config:{default_model:model,...config},credential:{hasStoredKey:true}}]},
  modelCatalogs:{[sharedCatalogKey]:{phase:'ready',provenance:'configured',models:provider.models,metadata:{configSchema:{fields:provider.fields}}}}};
}
const noProbe=calls=>assert.ok(calls.every(([name])=>['view.update','providers.list','providers.save','voice.configuration','settings.update','voice.configure'].includes(name)),JSON.stringify(calls.map(([name])=>name)));
for(const provider of fixture.providers)for(const model of provider.models)test(`provider.${provider.id}.model.${model}.every-visible-option`,async()=>{
 let root,state=providerState(provider,model);const calls=[];
 const dispatch=async(name,args)=>{
  calls.push([name,args]);
  if(name==='view.update')state={...state,view:{...state.view,...args.patch}};
  if(name==='providers.save')return {accepted:false,error:'Fixture refusal'};
  assert.ok(['providers.list','view.update'].includes(name),'no discovery/probe/credential request');
  return {accepted:true};
 };
 const render=()=>React.createElement(ProviderSettings,{state,act:dispatch});
 try{
  await act(async()=>root=create(render()));
  const catalog=control(root,'provider-model-catalog');
  assert.deepEqual(catalog.findAllByType('option').map(node=>node.props.value),['',...provider.models]);
  assert.equal(catalog.props.value,model);
  const visible=providerFields({configSchema:{fields:provider.fields}},{default_model:model});
  const actual=root.root.findAllByType('label').map(node=>node.props.htmlFor).filter(id=>id?.startsWith('provider-option-'));
  assert.deepEqual(actual,visible.map(field=>'provider-option-'+field.id));
  for(const field of visible){
   const id='provider-option-'+field.id;
   const values=field.choices?['',...field.choices]:field.field_type==='boolean'?['','true','false']:['','https://fixture.invalid/v1'];
   for(const value of values){
    await act(async()=>control(root,id).props.onChange({target:{value}}));
    await act(async()=>root.update(render()));
    const config=JSON.parse(state.view.providerEditor.config);
    if(value==='')assert.equal(config[field.id],field.id==='reasoning_effort'?null:undefined);
    else assert.equal(config[field.id],field.field_type==='boolean'?value==='true':value);
    assert.equal(state.view.providerEditor.model,model);
   }
   if(field.choices||field.field_type==='boolean'){
    assert.deepEqual(control(root,id).findAllByType('option').map(node=>node.props.value),values);
   }
  }
  const current=structuredClone(state.view.providerEditor);
  await act(async()=>button(root,'Save provider').props.onClick());
  assert.match(text(root.toJSON()),/Fixture refusal/);
  assert.equal(state.view.providerEditor.model,current.model);
  assert.deepEqual(calls.filter(([name])=>name==='providers.save'),[
   ['providers.save',{id:provider.id,module:provider.module,scope:'global',config:{...JSON.parse(current.config),default_model:model}}]
  ]);
  noProbe(calls);
 }finally{await act(async()=>root?.unmount())}
});

for(const provider of fixture.providers)for(const model of provider.models)test(`ai-connection.${provider.id}.${model}.all-default-effort-options`,async()=>{
 let root,state=providerState(provider,model),sequence=0;const calls=[];
 state={...state,view:{aiConnectionEditor:{id:provider.id,module:provider.module,step:'model',model,settingDefault:true}},setup:{...state.setup,providers:[{...state.setup.providers[0],config:{default_model:model}}]}};
 const send=async(name,args)=>{
  calls.push([name,args]);
  if(name==='view.update')state={...state,view:{...state.view,...args.patch}};
  return name==='providers.finishSetup'?{accepted:false,error:'Fixture effort refusal; choice kept'}:{accepted:true,operationId:'read-'+(++sequence)};
 };
 const render=()=>React.createElement(AIConnections,{state,act:send,navigate:()=>{}});
 try{
  await act(async()=>root=create(render()));
  assert.deepEqual(control(root,'ai-model').findAllByType('option').map(node=>node.props.value),['',...provider.models]);
  const effort=provider.fields.find(field=>field.id==='reasoning_effort');
  const options=control(root,'ai-default-effort').findAllByType('option');
  assert.deepEqual(options.map(node=>node.props.value),['',...effort.choices]);
  assert.equal(text(options[0]),'Use provider default'+(effort.default==null?'':` (${effort.default})`));
  assert.equal(control(root,'ai-default-effort').props.value,'');
  for(const value of ['',...effort.choices]){
   await act(async()=>control(root,'ai-default-effort').props.onChange({target:{value}}));
   assert.deepEqual(calls.at(-1),['providers.finishSetup',{id:provider.id,model,expectedModel:model,effort:value||null,scope:'global',initializeRouting:false}]);
   assert.equal(state.view.aiConnectionEditor.model,model);
   assert.equal(control(root,'ai-model').props.value,model);
   assert.match(text(root.toJSON()),/Fixture effort refusal/);
  }
  assert.equal(calls.filter(([name])=>name==='providers.finishSetup').length,1+effort.choices.length);
  const nextModel=provider.models.find(candidate=>candidate!==model);
  await act(async()=>control(root,'ai-model').props.onChange({target:{value:nextModel}}));
  assert.deepEqual(calls.at(-1),['providers.finishSetup',{id:provider.id,model:nextModel,scope:'global',initializeRouting:false}]);
  assert.equal(state.view.aiConnectionEditor.model,nextModel);
  assert.ok(calls.every(([name])=>['providers.list','providers.decisionModels','routing.list','providers.finishSetup','view.update'].includes(name)));
 }finally{await act(async()=>root?.unmount())}
});

for(const provider of fixture.providers)for(const model of ['', 'unlisted/exact-ID','claude-haiku-3-fixture'])test(`provider.${provider.id}.conditional.${model||'no-model'}`,async()=>{
 let root;const state=providerState(provider,model,{reasoning_effort:'historical-effort'});
 try{
  const calls=[];
  await act(async()=>root=create(React.createElement(ProviderSettings,{state,act:async(name,args)=>{
   calls.push([name,args]);
   return name==='providers.save'?{accepted:false,error:'Fixture exact model refusal'}:{accepted:true};
  }})));
  assert.equal(control(root,'provider-model').props.value,model);
  const catalog=control(root,'provider-model-catalog');
  assert.equal(catalog.props.value,'');
  assert.deepEqual(catalog.findAllByType('option').map(node=>node.props.value),['',...provider.models]);
  if(model)assert.ok(text(root.toJSON()).includes(`Saved selection: ${model} (not in the catalog)`));
  const expected=providerFields({configSchema:{fields:provider.fields}},{default_model:model});
  for(const field of provider.fields)assert.equal(!!control(root,'provider-option-'+field.id),expected.some(row=>row.id===field.id));
  if(expected.some(row=>row.id==='reasoning_effort'))assert.ok(control(root,'provider-option-reasoning_effort').findAllByType('option').some(node=>node.props.value==='historical-effort'),'unknown saved effort remains explicit');
  assert.deepEqual(calls.map(([name])=>name),['providers.list']);
  if(model){
   await act(async()=>button(root,'Save provider').props.onClick());
   assert.deepEqual(calls.slice(1),[['providers.save',{id:provider.id,module:provider.module,scope:'global',config:{default_model:model,reasoning_effort:'historical-effort'}}]]);
   assert.equal(control(root,'provider-model').props.value,model);
   assert.match(text(root.toJSON()),/Fixture exact model refusal/);
  }
 }finally{await act(async()=>root?.unmount())}
});

for(const model of voice.models)for(const choice of model.voices)test(`voice.${model.id}.${choice.id}.select-no-paid-sample`,async()=>{
 let root,state={settings:{preferredVoice:model.id,voiceName:model.voices.find(row=>row.id!==choice.id)?.id,fallbackVoice:''},voiceConfiguration:{available:true,environmentAvailable:true,source:'environment'}};const calls=[];
 const send=async(name,args)=>{calls.push([name,args]);if(name==='settings.update')state={...state,settings:{...state.settings,...args.patch}};return {accepted:true}};
 try{
  await act(async()=>root=create(React.createElement(VoiceSettings,{state,act:send})));
  await act(async()=>button(root,'Choose a voice').props.onClick());
  assert.deepEqual(root.root.findAllByProps({name:'speaking-voice'}).map(node=>node.parent.findByType('strong').children.join('')),model.voices.map(row=>row.name));
  await act(async()=>root.root.findAllByProps({name:'speaking-voice'})[model.voices.indexOf(choice)].props.onChange());
  await act(async()=>root.update(React.createElement(VoiceSettings,{state,act:send})));
  assert.equal(state.settings.voiceName,choice.id);
  assert.deepEqual(calls,[['voice.configuration',undefined],['settings.update',{patch:{voiceName:choice.id}}]]);
 }finally{await act(async()=>root?.unmount())}
});

for(const model of voice.models)test(`voice.${model.id}.fallback-every-option-and-unavailable`,async()=>{
 let root,state={settings:{preferredVoice:model.id,voiceName:'marin',fallbackVoice:model.id},voiceConfiguration:{available:false}};const calls=[];
 const render=()=>React.createElement(VoiceSettings,{state,act:async(name,args)=>{calls.push([name,args]);if(name==='settings.update')state={...state,settings:{...state.settings,...args.patch}};return {accepted:true}}});
 try{
  await act(async()=>root=create(render()));
  assert.deepEqual(control(root,'fallback-model').findAllByType('option').map(node=>node.props.value),['',...voice.models.map(row=>row.id)]);
  const expected=['',...model.voices.map(row=>row.id)];
  assert.deepEqual(control(root,'fallback-speaking-voice').findAllByType('option').map(node=>node.props.value),expected);
  for(const value of expected){
   await act(async()=>control(root,'fallback-speaking-voice').props.onChange({target:{value}}));await act(async()=>root.update(render()));
   assert.equal(state.settings.fallbackVoiceName,value);
  }
  for(const value of ['',...voice.models.map(row=>row.id)]){
   await act(async()=>control(root,'fallback-model').props.onChange({target:{value}}));await act(async()=>root.update(render()));
   assert.equal(state.settings.fallbackVoice,value);
  }
  state={...state,settings:{...state.settings,preferredVoice:'unknown-model',voiceName:'unknown-voice',fallbackVoice:'unknown-fallback'}};
  await act(async()=>root.update(render()));
  assert.match(text(root.toJSON()),/saved, unavailable/);assert.equal(button(root,'Choose a voice').props.disabled,true);
  assert.equal(button(root,'Preview voice').props.disabled,true);noProbe(calls);
 }finally{await act(async()=>root?.unmount())}
});

test('voice.search.cancel.failure.review.source-and-no-device-effects',async()=>{
 const model=voice.models[0],calls=[],entries=new Map();let root,reject=true;
 const state={settings:{preferredVoice:model.id,voiceName:'marin',fallbackVoice:''},voiceConfiguration:{available:true,environmentAvailable:true,source:'environment'}};
 const render=()=>React.createElement(SettingsDraftProvider,{value:{register:(id,value)=>entries.set(id,value),remove:id=>entries.delete(id)}},React.createElement(VoiceSettings,{state,act:async(name,args)=>{calls.push([name,args]);return name==='settings.update'&&reject?{accepted:false,error:'Fixture preference refused'}:{accepted:true}}}));
 try{
  await act(async()=>root=create(render()));
  await act(async()=>button(root,'Choose a voice').props.onClick());
  await act(async()=>control(root,'voice-search').props.onChange({target:{value:'no-such-voice'}}));
  assert.match(text(root.toJSON()),/No voices match/);
  await act(async()=>button(root,'Close voice list').props.onClick());
  assert.deepEqual(calls,[['voice.configuration',undefined]]);
  await act(async()=>button(root,'Choose a voice').props.onClick());
  assert.equal(control(root,'voice-search').props.value,'no-such-voice','cancel preserves search');
  await act(async()=>control(root,'voice-search').props.onChange({target:{value:'cedar'}}));
  await act(async()=>root.root.findByProps({name:'speaking-voice'}).props.onChange());
  assert.ok(button(root,'Close voice list'));assert.match(text(root.toJSON()),/Fixture preference refused/);
  reject=false;await act(async()=>root.root.findByProps({name:'speaking-voice'}).props.onChange());
  assert.ok(button(root,'Choose a voice'));
  await act(async()=>root.root.findAllByProps({name:'voice-key-source'})[1].props.onChange());
  await act(async()=>control(root,'voice-api-key').props.onChange({target:{value:'fixture-private-unsaved'}}));
  assert.equal(entries.get('voice-key').dirty,true);
  await act(async()=>entries.get('voice-key').review());
  assert.equal(control(root,'voice-api-key').props.value,'fixture-private-unsaved');
  await act(async()=>entries.get('voice-key').discard());
  assert.equal(control(root,'voice-api-key'),undefined);
  noProbe(calls);assert.ok(!JSON.stringify(state).includes('fixture-private-unsaved'));
 }finally{await act(async()=>root?.unmount())}
});

test('provider option help and scoped IDs stay associated in simultaneous configuration surfaces',async()=>{
 const provider=fixture.providers[0],model=provider.models[0];
 let root;
 const make=workspaceId=>{
  const target={kind:'workspace',workspaceId},data=providerState(provider,model);
  const state={...data,setup:{...data.setup,configurationTarget:target},view:{configurationDrafts:{['workspace:'+workspaceId]:{providerEditor:data.view.providerEditor}}}};
  return React.createElement(ConfigurationBoundary,{key:workspaceId,state,target,act:async()=>({accepted:true})},props=>React.createElement(ProviderSettings,props));
 };
 try{
  await act(async()=>root=create(React.createElement(React.Fragment,null,make('one'),make('two'))));
  const controls=root.root.findAll(node=>['input','select'].includes(node.type)&&node.props.id?.includes('provider-option-'));
  assert.equal(controls.length,2*provider.fields.length,'both workspaces render the captured options');
  assert.equal(new Set(controls.map(node=>node.props.id)).size,controls.length,'workspace option IDs cannot collide');
  for(const field of controls)assert.ok(root.root.findAllByType('p').some(node=>node.props.id===field.props['aria-describedby']));
 }finally{await act(async()=>root?.unmount())}
});

test('voice connection completion cannot discard a newer private draft',async()=>{
 let root,resolve;const state={settings:{preferredVoice:voice.models[0].id,voiceName:'marin'},voiceConfiguration:{available:true,environmentAvailable:true,source:'environment'}};
 try{
  await act(async()=>root=create(React.createElement(VoiceSettings,{state,act:async name=>name==='voice.configure'?new Promise(done=>resolve=done):{accepted:true}})));
  await act(async()=>root.root.findAllByProps({name:'voice-key-source'})[1].props.onChange());
  await act(async()=>control(root,'voice-api-key').props.onChange({target:{value:'fixture-first'}}));
  let submitted;await act(async()=>{submitted=root.root.findByProps({'data-action':'voice.configure'}).props.onClick()});
  // Same mounted control can receive an agent/queued edit while the request is pending.
  await act(async()=>control(root,'voice-api-key').props.onChange({target:{value:'fixture-newer'}}));
  await act(async()=>{resolve({accepted:true});await submitted});
  assert.equal(control(root,'voice-api-key')?.props.value,'fixture-newer','a successful older request cannot clear newer input');
 }finally{await act(async()=>root?.unmount())}
});

test('provider invalid JSON is associated, survives navigation disclosure and blocks save until corrected',async()=>{
 const provider=fixture.providers[0];let root,state=providerState(provider,provider.models[0]);const calls=[];
 const render=()=>React.createElement(ProviderSettings,{state,act:async(name,args)=>{
  calls.push([name,args]);if(name==='view.update')state={...state,view:{...state.view,...args.patch}};return {accepted:true};
 }});
 try{
  await act(async()=>root=create(render()));
  await act(async()=>button(root,'Show advanced configuration').props.onClick());await act(async()=>root.update(render()));
  await act(async()=>control(root,'provider-config').props.onChange({target:{value:'{'}}));
  const input=control(root,'provider-config');
  assert.equal(input.props['aria-invalid'],true);
  assert.equal(root.root.findByProps({id:input.props['aria-describedby']}).props.role,'alert');
  assert.equal(root.root.findAllByType('button').find(node=>node.props['data-action']==='providers.save').props.disabled,true);
  await act(async()=>button(root,'Hide advanced configuration').props.onClick());await act(async()=>root.update(render()));
  assert.equal(root.root.findAllByProps({role:'alert'}).length,1);
  await act(async()=>button(root,'Show advanced configuration').props.onClick());await act(async()=>root.update(render()));
  assert.equal(control(root,'provider-config').props.value,'{');
  await act(async()=>control(root,'provider-config').props.onChange({target:{value:'{"safe":true}'}}));
  assert.equal(control(root,'provider-config').props['aria-invalid'],undefined);
  assert.ok(calls.every(([name])=>['view.update','providers.list'].includes(name)));
 }finally{await act(async()=>root?.unmount())}
});

for(const value of ['auto','show','hide'])test(`dictation.local.${value}.no-microphone-request`,async()=>{
 let root;let reads=0;
 Object.defineProperty(window,'SpeechRecognition',{get(){reads++;return undefined},configurable:true});
 try{
  await act(async()=>root=create(React.createElement(DictationSettings)));
  assert.deepEqual(root.root.findByType('select').findAllByType('option').map(node=>node.props.value),['auto','show','hide']);
  await act(async()=>root.root.findByType('select').props.onChange({target:{value}}));
  assert.equal(root.root.findByType('select').props.value,value);
  assert.match(text(root.toJSON()),/This browser does not support speech recognition/);
  assert.ok(reads>0,'availability reads are not speech recognition start');
 }finally{await act(async()=>root?.unmount())}
});
test('dictation storage failure preserves selected preference and explains supported recovery',async()=>{
 let root;
 try{
  await act(async()=>root=create(React.createElement(DictationSettings)));
  localStorage.setItem=()=>{throw Error('Unavailable')};
  await act(async()=>root.root.findByType('select').props.onChange({target:{value:'show'}}));
  assert.equal(root.root.findByType('select').props.value,'auto');
  assert.match(text(root.root.findByProps({role:'alert'})),/Allow browser storage/);
 }finally{await act(async()=>root?.unmount())}
});

for(const branch of ['source-change','discard','refusal','unmount'])test(`voice.key-pending.${branch}.preserves-current-intent`,async()=>{
 let root,resolve;const calls=[],entries=new Map();
 const state={settings:{preferredVoice:voice.models[0].id,voiceName:'marin',fallbackVoice:''},voiceConfiguration:{available:true,environmentAvailable:true,source:branch==='source-change'?'private':'environment'}};
 const render=()=>React.createElement(SettingsDraftProvider,{value:{register:(id,entry)=>entries.set(id,entry),remove:id=>entries.delete(id)}},React.createElement(VoiceSettings,{state,act:async(name,args)=>{
  calls.push([name,args]);return name==='voice.configure'?new Promise(done=>resolve=done):{accepted:true};
 }}));
 try{
  await act(async()=>root=create(render()));
  await act(async()=>root.root.findAllByProps({name:'voice-key-source'})[1].props.onChange());
  await act(async()=>control(root,'voice-api-key').props.onChange({target:{value:'fixture-unsaved'}}));
  let sent;await act(async()=>{sent=root.root.findByProps({'data-action':'voice.configure'}).props.onClick()});
  if(branch==='source-change')await act(async()=>root.root.findAllByProps({name:'voice-key-source'})[0].props.onChange());
  if(branch==='discard')await act(async()=>entries.get('voice-key').discard());
  if(branch==='unmount'){await act(async()=>root.unmount());root=null}
  await act(async()=>{resolve(branch==='refusal'?{accepted:false,error:'Fixture key refused'}:{accepted:true});await sent});
  if(branch==='source-change')assert.equal(root.root.findAllByProps({name:'voice-key-source'})[0].props.checked,true);
  if(branch==='discard')assert.equal(control(root,'voice-api-key'),undefined);
  if(branch==='refusal'){assert.equal(control(root,'voice-api-key').props.value,'fixture-unsaved');assert.match(text(root.toJSON()),/Fixture key refused/)}
  assert.equal(calls.filter(([name])=>name==='voice.configure').length,1);
  assert.ok(!JSON.stringify(state).includes('fixture-unsaved'));
 }finally{if(root)await act(async()=>root.unmount())}
});

test('provider preset inventory has a visible name for every configured source, including uncommon modules',async()=>{
 let root;const provider=fixture.providers[0],state=providerState(provider,provider.models[0]);
 try{
  await act(async()=>root=create(React.createElement(ProviderSettings,{state,act:async()=>({accepted:true})})));
  const options=control(root,'provider-preset').findAllByType('option');
  assert.deepEqual(options.map(node=>node.props.value),['custom',...knownProviders.map(row=>row.module)]);
  for(const option of options)assert.ok(text(option).trim(),`visible label for ${option.props.value}`);
 }finally{await act(async()=>root?.unmount())}
});

for(const model of voice.models)test(`voice.${model.id}.preferred-model-switch-and-interruption-choices`,async()=>{
 let root,state={settings:{preferredVoice:model.id,voiceName:'cedar',fallbackVoice:''},voiceConfiguration:{available:true,environmentAvailable:true,source:'environment'}};const calls=[];
 const render=()=>React.createElement(VoiceSettings,{state,act:async(name,args)=>{
  calls.push([name,args]);if(name==='settings.update')state={...state,settings:{...state.settings,...args.patch}};return {accepted:true};
 }});
 try{
  await act(async()=>root=create(render()));
  assert.deepEqual(control(root,'preferred-voice').findAllByType('option').map(node=>node.props.value),voice.models.map(row=>row.id));
  for(const next of voice.models){
   await act(async()=>control(root,'preferred-voice').props.onChange({target:{value:next.id}}));await act(async()=>root.update(render()));
   assert.equal(state.settings.preferredVoice,next.id);assert.equal(state.settings.voiceName,'cedar','shared voice is retained');
   assert.equal(state.settings.fallbackVoice,'','model change cannot enable a fallback');
   const interrupt=root.root.findAllByType('label').find(node=>text(node).includes('Let me interrupt by speaking'));
   assert.equal(!!interrupt,next.id==='gpt-realtime-2.1');
   if(interrupt)for(const checked of [false,true]){
    await act(async()=>interrupt.findByType('input').props.onChange({target:{checked}}));await act(async()=>root.update(render()));
    assert.equal(state.settings.voiceInterruptions,checked);
   }
  }
  noProbe(calls);
 }finally{await act(async()=>root?.unmount())}
});
test('manual model guidance has a separating space before a discovery error',()=>{
 const html=renderToStaticMarkup(React.createElement(ModelSelect,{id:'manual-model',label:'Model',value:'exact-fixture-id',editable:true,
  entry:{phase:'error',error:'Connection discovery failed at import (ValueError)'},state:{view:{}},act:()=>({accepted:true})}));
 assert.ok(html.includes('The connection checks it when you send.</small> <small class="a-danger" role="status">Connection discovery failed at import'),html);
});