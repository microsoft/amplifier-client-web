import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {familyTrackOptions,formatModelChoice,requestEfforts} from '../src/model-catalog.js';
import {modelOptions} from '../src/setup-data.js';

const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ModelSelect}=await vite.ssrLoadModule('/src/model-select.jsx');
const {AIConnections}=await vite.ssrLoadModule('/src/ai-connections.jsx');
const {AIConnectionDetail}=await vite.ssrLoadModule('/src/ai-connection-detail.jsx');
const {ProviderSettings}=await vite.ssrLoadModule('/src/setup.jsx');
const {ChatHelpersSettings,clearChatHelpers}=await vite.ssrLoadModule('/src/chat-helpers-settings.jsx');
const {ModelControl}=await vite.ssrLoadModule('/src/chat-controls.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>vite.close());

const text=node=>node==null||typeof node==='boolean'?'':typeof node==='string'||typeof node==='number'?String(node):Array.isArray(node)?node.map(text).join(''):text(node.children);

const samplePricing={currency:'USD',input_per_million:2,output_per_million:10,cache_read_per_million:0.1,cache_write_per_million:2.5};
const sampleCatalog=()=>({
 phase:'ready',
 supported:true,
 provenance:'provider-api',
 models:[
  {id:'acme-pro-3',display_name:'Acme Pro 3',context_window:1000000,max_output_tokens:128000,pricing:samplePricing,defaults:{supported_reasoning_efforts:['low','medium','high','xhigh']}},
  {id:'acme-fast-2',display_name:'Acme Fast 2',context_window:200000,max_output_tokens:64000,pricing:{currency:'USD',input_per_million:0.5,output_per_million:2},defaults:{supported_reasoning_efforts:['low','high']}},
 ],
 metadata:{
  modelListInfo:{
   source:'provider-api',
   family_tracks:[
    {id:'acme-pro-*',display_name:'Latest Acme Pro',resolved_model:'acme-pro-3',source:'live'},
    {id:'acme-fast-*',displayName:'Latest Acme Fast',resolved_model:'acme-fast-2',source:'live'},
    {id:'acme-unavailable-*',display_name:'Latest Acme Unavailable',resolved_model:null,source:'live'},
   ],
   request_reasoning_efforts:{
    'acme-pro-3':['low','medium','high','xhigh','max'],
   },
  },
  configSchema:{fields:[]},
 },
});

test('familyTrackOptions filters invalid/null tracks, dedupes, avoids concrete collisions, and inherits pricing/metadata',()=>{
 const catalog={
  models:[
   {id:'acme-pro-3',display_name:'Acme Pro 3',displayName:'Acme Pro 3 Alt',model:'acme-pro-3',context_window:1000000,max_output_tokens:128000,pricing:samplePricing,defaults:{supported_reasoning_efforts:['low','high']}},
   {id:'concrete-id',display_name:'Concrete Model'},
  ],
  metadata:{
   modelListInfo:{
    family_tracks:[
     null,
     'bad',
     [],
     {id:'',resolved_model:'acme-pro-3'},
     {id:'null-track-*',display_name:'Null Track',resolved_model:null,source:'live'},
     {id:'blank-track-*',display_name:'Blank Track',resolved_model:'   ',source:'live'},
     {id:'concrete-id',display_name:'Colliding Concrete',resolved_model:'acme-pro-3',source:'live'},
     {id:' acme-pro-* ',display_name:' Latest Acme Pro ',resolved_model:' acme-pro-3 ',source:'live'},
     {id:'acme-pro-*',display_name:'Duplicate Should Be Ignored',resolved_model:'acme-pro-3',source:'static'},
     {id:'acme-camel-*',displayName:'Latest Camel',resolved_model:'acme-pro-3'},
     {id:'acme-raw-*',resolved_model:'unlisted-v4',source:'static'},
    ],
   },
  },
 };
 const tracks=familyTrackOptions(catalog);
 assert.equal(tracks.length,3);
 assert.equal(tracks[0].id,'acme-pro-*');
 assert.equal(tracks[0].name,'Latest Acme Pro (acme-pro-3)');
 assert.equal(tracks[0].isFamilyTrack,true);
 assert.equal(tracks[0].resolvedModel,'acme-pro-3');
 assert.equal(tracks[0].trackSource,'live');
 assert.deepEqual(tracks[0].pricing,samplePricing);
 assert.equal(tracks[0].context_window,1000000);
 assert.equal(tracks[0].max_output_tokens,128000);
 assert.deepEqual(tracks[0].defaults,{supported_reasoning_efforts:['low','high']});
 assert.equal('display_name' in tracks[0],false,'concrete display_name must not leak onto track');
 assert.equal('displayName' in tracks[0],false,'concrete displayName must not leak onto track');
 assert.equal('model' in tracks[0],false,'concrete model field must not leak onto track');
 // Repeated normalization via modelOptions preserves the formatted track label.
 assert.equal(modelOptions([tracks[0]])[0].name,'Latest Acme Pro (acme-pro-3)');

 assert.equal(tracks[1].id,'acme-camel-*');
 assert.equal(tracks[1].name,'Latest Camel (acme-pro-3)');
 assert.equal(tracks[1].trackSource,null);

 assert.equal(tracks[2].id,'acme-raw-*');
 assert.equal(tracks[2].name,'acme-raw-* (unlisted-v4)');
 assert.equal(tracks[2].trackSource,'static');
});

test('familyTrackOptions reads providerMetadata and provider fallback when metadata lacks family_tracks',()=>{
 const fromProviderMetadata=familyTrackOptions({
  models:['m-2'],
  providerMetadata:{modelListInfo:{family_tracks:[{id:'m-*',display_name:'Latest M',resolved_model:'m-2'}]}},
 });
 assert.deepEqual(fromProviderMetadata.map(row=>[row.id,row.name]),[['m-*','Latest M (m-2)']]);

 const fromProvider=familyTrackOptions(
  {models:['p-4']},
  {modelListInfo:{family_tracks:[{id:'p-*',display_name:'Latest P',resolved_model:'p-4',source:'live'}]}},
 );
 assert.deepEqual(fromProvider.map(row=>[row.id,row.name,row.trackSource]),[['p-*','Latest P (p-4)','live']]);
});

test('formatModelChoice formats matching family tracks and returns other values unchanged',()=>{
 const catalog=sampleCatalog();
 assert.equal(formatModelChoice('acme-pro-*',catalog),'Latest Acme Pro (acme-pro-3)');
 assert.equal(formatModelChoice('acme-unavailable-*',catalog),'acme-unavailable-*');
 assert.equal(formatModelChoice('acme-pro-3',catalog),'acme-pro-3');
 assert.equal(formatModelChoice('',catalog),'');
 assert.equal(formatModelChoice(null,catalog),null);
});

test('requestEfforts falls back through family_tracks resolved_model and guards against cycles',()=>{
 const catalog=sampleCatalog();
 // Follows family_tracks -> request_reasoning_efforts[resolved_model]
 assert.deepEqual(requestEfforts(catalog.metadata,null,'acme-pro-*',catalog.models),['low','medium','high','xhigh','max']);
 // Follows family_tracks -> models[resolved_model].defaults.supported_reasoning_efforts
 assert.deepEqual(requestEfforts(catalog.metadata,null,'acme-fast-*',catalog.models),['low','high']);
 // Null resolved_model returns null
 assert.equal(requestEfforts(catalog.metadata,null,'acme-unavailable-*',catalog.models),null);

 // Explicit empty array on track stays authoritative and does not fall back
 const explicitEmpty={modelListInfo:{
  request_reasoning_efforts:{'acme-pro-*':[],'acme-pro-3':['low','high']},
  family_tracks:[{id:'acme-pro-*',resolved_model:'acme-pro-3'}],
 }};
 assert.deepEqual(requestEfforts(explicitEmpty,null,'acme-pro-*',catalog.models),[]);

 // Explicit empty array on resolved_model is honored even when models has defaults
 const resolvedEmpty={modelListInfo:{
  request_reasoning_efforts:{'acme-fast-2':[]},
  family_tracks:[{id:'acme-fast-*',resolved_model:'acme-fast-2'}],
 }};
 assert.deepEqual(requestEfforts(resolvedEmpty,null,'acme-fast-*',catalog.models),[]);

 // Cycles terminate safely with null
 const cyclic={modelListInfo:{
  family_tracks:[
   {id:'loop-a-*',resolved_model:'loop-b-*'},
   {id:'loop-b-*',resolved_model:'loop-a-*'},
   {id:'self-*',resolved_model:'self-*'},
  ],
 }};
 assert.equal(requestEfforts(cyclic,null,'loop-a-*',[]),null);
 assert.equal(requestEfforts(cyclic,null,'self-*',[]),null);
});

test('ModelSelect preserves flat DOM without tracks and renders optgroups + inherited pricing with includeFamilyTracks',async()=>{
 const catalog=sampleCatalog();
 let root;
 try{
  // 1) Default includeFamilyTracks=false renders flat options even when catalog has family_tracks.
  await act(async()=>{root=create(React.createElement(ModelSelect,{id:'m',value:'acme-pro-3',entry:catalog,state:{view:{}},act:()=>{},onChange:()=>{}}))});
  const selectDefault=root.root.findByType('select');
  assert.equal(selectDefault.findAllByType('optgroup').length,0);
  assert.deepEqual(selectDefault.findAllByType('option').map(o=>o.props.value),['','acme-pro-3','acme-fast-2']);

  // 2) includeFamilyTracks=true with no valid tracks still renders flat options.
  const noTracks={...catalog,metadata:{modelListInfo:{family_tracks:[{id:'none-*',resolved_model:null}]}}};
  await act(async()=>{root.update(React.createElement(ModelSelect,{id:'m',value:'acme-pro-3',entry:noTracks,includeFamilyTracks:true,state:{view:{}},act:()=>{},onChange:()=>{}}))});
  assert.equal(root.root.findByType('select').findAllByType('optgroup').length,0);

  // 3) includeFamilyTracks=true with valid tracks renders optgroups, marks saved track as listed, and shows inherited pricing.
  await act(async()=>{root.update(React.createElement(ModelSelect,{id:'m',value:'acme-pro-*',entry:catalog,includeFamilyTracks:true,state:{view:{}},act:()=>{},onChange:()=>{}}))});
  const selectTracks=root.root.findByType('select');
  const groups=selectTracks.findAllByType('optgroup');
  assert.deepEqual(groups.map(g=>g.props.label),['Track latest','Specific versions']);
  assert.deepEqual(groups[0].findAllByType('option').map(o=>[o.props.value,text(o)]),[
   ['acme-pro-*','Latest Acme Pro (acme-pro-3)'],
   ['acme-fast-*','Latest Acme Fast (acme-fast-2)'],
  ]);
  assert.deepEqual(groups[1].findAllByType('option').map(o=>o.props.value),['acme-pro-3','acme-fast-2']);
  assert.equal(selectTracks.props.value,'acme-pro-*');
  const rendered=text(root.toJSON());
  assert.equal(rendered.includes('not in the discovered list'),false,'saved family track is recognized as listed');
  assert.match(rendered,/Listed price for Latest Acme Pro \(acme-pro-3\)/);
  assert.match(rendered,/\$2/);
  assert.match(rendered,/\$10/);
 }finally{await act(async()=>root?.unmount())}
});

test('ModelSelect filter hides empty optgroups when search narrows to tracks or concrete models',async()=>{
 const manyModels=Array.from({length:10},(_,i)=>({id:`acme-v${i}`,display_name:`Acme Version ${i}`}));
 const entry={phase:'ready',models:manyModels,metadata:{modelListInfo:{family_tracks:[{id:'acme-pro-*',display_name:'Latest Acme Pro',resolved_model:'acme-v9',source:'live'}]}}};
 let root;
 try{
  const stateOnlyTracks={view:{settingsFilters:{'model-picker-m':'Latest Acme Pro'}}};
  await act(async()=>{root=create(React.createElement(ModelSelect,{id:'m',value:'',entry,includeFamilyTracks:true,state:stateOnlyTracks,act:()=>{},onChange:()=>{}}))});
  assert.deepEqual(root.root.findByType('select').findAllByType('optgroup').map(g=>g.props.label),['Track latest']);

  const stateOnlyConcrete={view:{settingsFilters:{'model-picker-m':'acme-v3'}}};
  await act(async()=>{root.update(React.createElement(ModelSelect,{id:'m',value:'',entry,includeFamilyTracks:true,state:stateOnlyConcrete,act:()=>{},onChange:()=>{}}))});
  assert.deepEqual(root.root.findByType('select').findAllByType('optgroup').map(g=>g.props.label),['Specific versions']);

  const stateNoMatch={view:{settingsFilters:{'model-picker-m':'no-such-model'}}};
  await act(async()=>{root.update(React.createElement(ModelSelect,{id:'m',value:'',entry,includeFamilyTracks:true,state:stateNoMatch,act:()=>{},onChange:()=>{}}))});
  assert.equal(root.root.findByType('select').findAllByType('optgroup').length,0);
 }finally{await act(async()=>root?.unmount())}
});

test('AIConnections and AIConnectionDetail format saved family tracks, select tracks, and resolve effort choices',async()=>{
 const catalog=sampleCatalog();
 const provider={id:'acme',module:'provider-anthropic',sharedCatalogKey:'acme-key',credentialsConfigured:true,config:{default_model:'acme-pro-*'}};
 const calls=[];
 let root;
 const renderConnections=(editor,operations={})=>React.createElement(AIConnections,{
  state:{view:{aiConnectionEditor:editor},setup:{providersLoadedAt:1,providers:[provider],operations},modelCatalogs:{'acme-key':catalog}},
  act:async(...args)=>{calls.push(args);return {accepted:true,operationId:'op-'+calls.length}},
  navigate:()=>{},
 });
 try{
  // List view displays formatted track name.
  await act(async()=>{root=create(renderConnections({step:'list'}))});
  assert.match(text(root.toJSON()),/Latest Acme Pro \(acme-pro-3\)/);

  // Detail view displays formatted track name.
  let detailRoot;
  try{
   await act(async()=>{detailRoot=create(React.createElement(AIConnectionDetail,{
    selected:provider,service:{auth:'key'},state:{modelCatalogs:{'acme-key':catalog}},act:async()=>({accepted:true}),
   }))});
   assert.match(text(detailRoot.toJSON()),/Latest Acme Pro \(acme-pro-3\)/);
  }finally{await act(async()=>detailRoot?.unmount())}

  // Model step renders optgroups, recognizes saved track as listed (no redundant Save model button), and resolves effort via resolved_model.
  const modelEditor={step:'model',id:'acme',module:'provider-anthropic',model:'acme-pro-*',settingDefault:true};
  await act(async()=>{root.update(renderConnections(modelEditor))});
  const modelSelect=()=>root.root.find(node=>node.type==='select'&&node.props.id==='ai-model');
  assert.deepEqual(modelSelect().findAllByType('optgroup').map(g=>g.props.label),['Track latest','Specific versions']);
  assert.equal(modelSelect().props.value,'acme-pro-*');
  assert.equal(text(root.toJSON()).includes('not in the discovered list'),false);
  assert.equal(root.root.findAllByType('button').some(b=>text(b)==='Save model'),false,'listed track auto-saves without redundant Save model button');
  assert.match(text(root.toJSON()),/Listed price for Latest Acme Pro \(acme-pro-3\)/);

  const effortSelect=root.root.findByProps({id:'ai-default-effort'});
  assert.deepEqual(effortSelect.findAllByType('option').map(o=>o.props.value),['','low','medium','high','xhigh','max']);
  await act(async()=>{effortSelect.props.onChange({target:{value:'xhigh'}})});
  const effortCallIndex=calls.length;
  assert.deepEqual(calls.find(([a])=>a==='providers.finishSetup')[1],{
   id:'acme',model:'acme-pro-*',expectedModel:'acme-pro-*',effort:'xhigh',scope:'global',initializeRouting:false,
  });

  // Settle the effort operation, then choose another family track -> submits providers.finishSetup with the track ID.
  await act(async()=>{root.update(renderConnections(modelEditor,{'providers.finishSetup:acme':{phase:'ready',commandId:'op-'+effortCallIndex}}))});
  await act(async()=>{modelSelect().props.onChange({target:{value:'acme-fast-*'}})});
  assert.deepEqual(calls.filter(([a])=>a==='providers.finishSetup').at(-1)[1],{
   id:'acme',model:'acme-fast-*',scope:'global',initializeRouting:false,
  });
 }finally{await act(async()=>root?.unmount())}
});

test('ProviderSettings includes family tracks in default model picker and formats saved tracks in list',async()=>{
 const catalog=sampleCatalog();
 const calls=[];
 let root;
 const state={
  view:{providerEditor:{id:'acme',module:'provider-anthropic',model:'acme-pro-*',config:'{}',detailOpen:true,dirty:true,credentialMode:'private'}},
  setup:{providersLoadedAt:1,providers:[{id:'acme',module:'provider-anthropic',sharedCatalogKey:'acme-key',credentialsConfigured:true,config:{default_model:'acme-pro-*'},credential:{hasStoredKey:true}}]},
  modelCatalogs:{'acme-key':catalog},
 };
 try{
  await act(async()=>{root=create(React.createElement(ProviderSettings,{state,act:async(a,args)=>{calls.push([a,args]);return {accepted:true}}}))});
  assert.match(text(root.toJSON()),/Latest Acme Pro \(acme-pro-3\)/);
  assert.equal(text(root.toJSON()).includes('not in the discovered list'),false);
  const select=root.root.findByProps({id:'provider-model-catalog'});
  assert.deepEqual(select.findAllByType('optgroup').map(g=>g.props.label),['Track latest','Specific versions']);
  assert.equal(select.props.value,'acme-pro-*');
  const saveBtn=root.root.findAllByType('button').find(b=>text(b).includes('Save provider'));
  await act(async()=>{saveBtn.props.onClick()});
  assert.equal(calls.find(([a])=>a==='providers.save')[1].config.default_model,'acme-pro-*');
 }finally{await act(async()=>root?.unmount())}
});

test('ChatHelpersSettings supports selecting family tracks, formats trigger label, and resolves effort',async()=>{
 clearChatHelpers();
 const catalog=sampleCatalog();
 const providers=[{id:'acme',displayName:'Acme AI',module:'provider-anthropic',enabled:true,sharedCatalogKey:'acme-key'}];
 let currentState={
  client:{hostInstanceId:'host-1',historyScope:'principal'},
  configurationRevision:1,
  view:{},
  settings:{chatHelpers:{autoName:true,continuousRenaming:false,suggestedMessages:true,mode:'custom',provider:'acme',model:'acme-fast-*',effort:null,suggestionPrompt:null,defaultSuggestionPrompt:'',resolved:{provider:'acme',providerDisplayName:'Acme AI',model:'acme-fast-2',effort:null,basis:'custom',configured:true},revision:'rev-1'}},
  modelCatalogs:{'acme-key':catalog},
 };
 const calls=[];
 const actFn=async(action,args)=>{
  calls.push({action,args});
  if(action==='providers.chatHelpers')return {accepted:true,result:{chatHelpers:currentState.settings.chatHelpers,providers}};
  if(action==='providers.configureChatHelpers')return {accepted:true,result:{chatHelpers:{...currentState.settings.chatHelpers,...args},providers}};
  return {accepted:true};
 };
 let root;
 try{
  await act(async()=>{root=create(React.createElement(ChatHelpersSettings,{state:currentState,act:actFn}))});
  const trigger=root.root.findByProps({className:'a-helper-model-trigger'});
  assert.equal(text(trigger.children),'Acme AI \u00b7 Latest Acme Fast (acme-fast-2)');

  // Effort dropdown resolves through family_tracks -> resolved_model defaults.
  const effortSelect=root.root.find(node=>node.type==='select'&&node.props['aria-label']==='Helper reasoning effort');
  assert.deepEqual(effortSelect.findAllByType('option').map(o=>o.props.value),['','low','high']);

  // Popover model picker includes Track latest optgroup and commits selected track.
  await act(async()=>{trigger.props.onClick()});
  const popover=root.root.findByProps({role:'dialog','aria-label':'Helper model'});
  const modelSelect=popover.find(node=>node.type==='select'&&node.props['aria-label']==='Helper model');
  assert.deepEqual(modelSelect.findAllByType('optgroup').map(g=>g.props.label),['Track latest','Specific versions']);
  await act(async()=>{await modelSelect.props.onChange({target:{value:'acme-pro-*'}})});
  const saveCall=calls.find(c=>c.action==='providers.configureChatHelpers');
  assert.equal(saveCall.args.mode,'custom');
  assert.equal(saveCall.args.model,'acme-pro-*');
 }finally{await act(async()=>root?.unmount())}
});

test('Composer ModelControl stays concrete without family track options while still resolving effort for a track',async()=>{
 const catalog=sampleCatalog();
 const row={id:'acme',sharedCatalogKey:'acme-key'};
 const state={
  view:{composerModel:{open:true,sessionId:'chat',instance:'acme',model:'acme-pro-*',effort:''}},
  runtimeControl:{chat:{'configuration.catalog':{configurationRevision:0,providers:[row],effective:{instance:'acme',model:'acme-pro-*'}}}},
  modelCatalogs:{'acme-key':catalog},
 };
 let root;
 try{
  await act(async()=>{root=create(React.createElement(ModelControl,{state,session:{id:'chat'},act:async()=>({accepted:true})}))});
  const select=root.root.findByProps({id:'chat-model'});
  assert.equal(select.findAllByType('optgroup').length,0,'Composer model picker remains concrete');
  assert.deepEqual(select.findAllByType('option').map(o=>o.props.value),['','acme-pro-3','acme-fast-2']);

  // Effort slider still resolves through family_tracks -> resolved_model when active selection is a track.
  const slider=root.root.findByProps({id:'chat-effort'});
  assert.equal(slider.props.min,-1,'supports Provider default notch');
  assert.equal(slider.props.max,4,'resolves all 5 efforts from acme-pro-3');
 }finally{await act(async()=>root?.unmount())}
});

test('requestEfforts is strictly single-hop and familyTrackOptions strips concrete value property',()=>{
 const twoHop={
  modelListInfo:{
   family_tracks:[
    {id:'a-*',display_name:'Track A',resolved_model:'b-*',source:'live'},
    {id:'b-*',display_name:'Track B',resolved_model:'b-1',source:'live'},
   ],
  },
 };
 const models=[{id:'b-1',value:'b-1',display_name:'B1',defaults:{supported_reasoning_efforts:['high']}}];
 assert.deepEqual(requestEfforts(twoHop,null,'b-*',models),['high'],'single hop resolves to concrete model');
 assert.equal(requestEfforts(twoHop,null,'a-*',models),null,'two-hop track chain does not recurse, matching host');

 const tracks=familyTrackOptions({models,metadata:twoHop});
 const bTrack=tracks.find(t=>t.id==='b-*');
 assert.ok(bTrack);
 assert.equal('value' in bTrack,false,'concrete value property is stripped from track option');
});

test('ModelSelect omits pre-normalized track rows when includeFamilyTracks is false',async()=>{
 const preNormalized=[
  {id:'acme-pro-*',name:'Latest Acme Pro (acme-pro-3)',isFamilyTrack:true,resolvedModel:'acme-pro-3'},
  {id:'acme-pro-3',name:'Acme Pro 3'},
 ];
 let root;
 try{
  await act(async()=>{root=create(React.createElement(ModelSelect,{id:'m',value:'',models:preNormalized,includeFamilyTracks:false,state:{view:{settingsFilters:{}}},act:()=>{},onChange:()=>{}}))});
  const select=root.root.findByType('select');
  assert.equal(select.findAllByType('optgroup').length,0,'no optgroups when includeFamilyTracks is false');
  assert.deepEqual(select.findAllByType('option').map(o=>o.props.value),['','acme-pro-3']);
 }finally{await act(async()=>root?.unmount())}
});
