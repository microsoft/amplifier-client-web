import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {providerOptions} from '../src/provider-options.js';

globalThis.IS_REACT_ACT_ENVIRONMENT=true;

const rootDir=fileURLToPath(new URL('../',import.meta.url));
const server=await createServer({root:rootDir,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
test.after(()=>server.close());

const {AIConnections}=await server.ssrLoadModule('/src/ai-connections.jsx');
const {ProviderSettings}=await server.ssrLoadModule('/src/setup.jsx');
const {SettingsDraftProvider}=await server.ssrLoadModule('/src/settings-drafts.jsx');
const {SettingsLayoutContext}=await server.ssrLoadModule('/src/settings-layout.jsx');

test('providerOptions only appends IDs when display names collide',()=>{
 const renamed=[
  {id:'provider-anthropic-1',module:'provider-anthropic',displayName:'Anthropic Opus'},
  {id:'provider-anthropic-2',module:'provider-anthropic',displayName:'Anthropic Fable'},
 ];
 assert.deepEqual(providerOptions(renamed),[
  {id:'provider-anthropic-1',label:'Anthropic Opus'},
  {id:'provider-anthropic-2',label:'Anthropic Fable'},
 ]);
 const duplicates=[
  {id:'provider-anthropic-1',module:'provider-anthropic',displayName:'Anthropic API'},
  {id:'provider-anthropic-2',module:'provider-anthropic',displayName:'Anthropic API'},
 ];
 assert.deepEqual(providerOptions(duplicates),[
  {id:'provider-anthropic-1',label:'Anthropic API (provider-anthropic-1)'},
  {id:'provider-anthropic-2',label:'Anthropic API (provider-anthropic-2)'},
 ]);
});

test('AIConnections detail screen offers inline pencil rename and dispatches providers.rename',async()=>{
 const calls=[];
 const provider={id:'anthropic-1',module:'provider-anthropic',displayName:'Anthropic API',enabled:true,credentialsConfigured:true,config:{default_model:'claude-opus-5-5'}};
 let state={
  revision:1,
  view:{aiConnectionEditor:{step:'detail',id:'anthropic-1',module:'provider-anthropic',saved:true,scope:'global'}},
  setup:{providers:[provider],providersLoadedAt:1,operations:{}},
  modelCatalogs:{},
 };
 const dispatch=async(action,args={})=>{
  calls.push([action,args]);
  if(action==='providers.rename')return {accepted:true,operationId:'rename-1'};
  return {accepted:true};
 };
 const wrap=element=>React.createElement(SettingsLayoutContext.Provider,{value:{compact:false,active:true,footer:null}},
  React.createElement(SettingsDraftProvider,{value:{register:()=>{},remove:()=>{}}},element));
 let renderer;
 try{
  await act(async()=>{renderer=create(wrap(React.createElement(AIConnections,{state,session:null,act:dispatch,navigate:()=>{}})));});

  const pencil=renderer.root.findByProps({'aria-label':'Rename connection'});
  await act(async()=>{pencil.props.onClick();});

  const input=renderer.root.findByProps({'aria-label':'Connection name'});
  assert.equal(input.props.value,'Anthropic API');
  await act(async()=>{input.props.onChange({target:{value:'Anthropic Opus'}});});
  const form=renderer.root.findByType('form');
  await act(async()=>{form.props.onSubmit({preventDefault(){}});});

  const renameCall=calls.find(([action])=>action==='providers.rename');
  assert.deepEqual(renameCall,['providers.rename',{id:'anthropic-1',label:'Anthropic Opus',scope:'global'}]);

  state={
   ...state,
   setup:{
    ...state.setup,
    providers:[{...provider,displayName:'Anthropic Opus'}],
    operations:{'providers.rename:anthropic-1':{phase:'ready',commandId:'rename-1',updatedAt:Date.now()/1000+1}},
   },
  };
  await act(async()=>{renderer.update(wrap(React.createElement(AIConnections,{state,session:null,act:dispatch,navigate:()=>{}})));});
  assert.equal(renderer.root.findAllByProps({'aria-label':'Connection name'}).length,0);
  assert.equal(renderer.root.findByType('h4').props.children,'Anthropic Opus');
 }finally{await act(async()=>renderer?.unmount());}
});

test('ProviderSettings sends previousId when renaming an existing connection and clears selection cleanly on remove',async()=>{
 const calls=[];
 const provider={id:'old-anthropic',module:'provider-anthropic',displayName:'Anthropic API',enabled:true,credentialsConfigured:true,config:{default_model:'claude-fable-5-2'},credential:{hasStoredKey:true,envVar:'AMPLIFIER_OLD_API_KEY'}};
 let state={
  revision:1,
  client:{hostInstanceId:'host-1'},
  view:{providerEditor:{id:'old-anthropic',selectionKey:'old-anthropic',module:'provider-anthropic',source:'',config:'{"default_model":"claude-fable-5-2"}',scope:'global',model:'claude-fable-5-2',effort:'',credentialMode:'private',envVar:'AMPLIFIER_OLD_API_KEY',detailOpen:true}},
  setup:{providers:[provider],providersLoadedAt:Date.now()/1000+1,operations:{}},
  modelCatalogs:{},
 };
 const dispatch=async(action,args={})=>{
  calls.push([action,args]);
  if(action==='view.update')state={...state,revision:state.revision+1,view:{...state.view,...args.patch}};
  return {accepted:true,operationId:action+'-1',stateRevision:state.revision,hostInstanceId:'host-1'};
 };
 const wrap=element=>React.createElement(SettingsLayoutContext.Provider,{value:{compact:false,active:true,footer:null}},
  React.createElement(SettingsDraftProvider,{value:{register:()=>{},remove:()=>{}}},element));
 let renderer;
 try{
  await act(async()=>{renderer=create(wrap(React.createElement(ProviderSettings,{state,session:null,act:dispatch,navigate:()=>{}})));});

  // Change Provider instance name from old-anthropic -> anthropic-fable and save
  const idInput=renderer.root.findByProps({placeholder:'openai'});
  await act(async()=>{idInput.props.onChange({target:{value:'anthropic-fable'}});});
  const saveBtn=renderer.root.findAllByType('button').find(b=>b.props['data-action']==='providers.save');
  await act(async()=>{await saveBtn.props.onClick();});

  const saveCall=calls.find(([action])=>action==='providers.save');
  assert.equal(saveCall[1].id,'anthropic-fable');
  assert.equal(saveCall[1].previousId,'old-anthropic');

  // Remove button remains enabled and targets the saved ID cleanly
  const removeBtn=renderer.root.findAllByType('button').find(b=>b.props['data-action']==='providers.remove');
  assert.equal(Boolean(removeBtn.props.disabled),false);
  await act(async()=>{await removeBtn.props.onClick();});
  const removeCall=calls.find(([action])=>action==='providers.remove');
  assert.equal(removeCall[1].id,'old-anthropic');

  // Once remove settles, selectionKey and id are cleared cleanly
  state={
   ...state,
   setup:{
    ...state.setup,
    providers:[],
    operations:{'providers.remove:old-anthropic':{phase:'ready',commandId:'providers.remove-1',updatedAt:Date.now()/1000+2}},
   },
  };
  await act(async()=>{renderer.update(wrap(React.createElement(ProviderSettings,{state,session:null,act:dispatch,navigate:()=>{}})));});
  assert.equal(state.view.providerEditor.id,'');
  assert.equal(state.view.providerEditor.selectionKey,'');
  assert.equal(state.view.providerEditor.detailOpen,false);
 }finally{await act(async()=>renderer?.unmount());}
});

test('ProviderSettings ignores stale save receipts, blocks blank IDs on existing connections, and binds actions to saved identity',async()=>{
 const calls=[];
 const connA={id:'conn-a',module:'provider-anthropic',displayName:'Conn A',enabled:true,credentialsConfigured:true,config:{default_model:'claude-opus-5-5'},credential:{hasStoredKey:true,envVar:'AMPLIFIER_A'}};
 const connB={id:'conn-b',module:'provider-anthropic',displayName:'Conn B',enabled:true,credentialsConfigured:true,config:{default_model:'claude-fable-5-2'},credential:{hasStoredKey:true,envVar:'AMPLIFIER_B'}};
 const now=Date.now()/1000;
 let state={
  revision:1,
  client:{hostInstanceId:'host-1'},
  view:{providerEditor:{id:'conn-a',selectionKey:'conn-a',module:'provider-anthropic',source:'',config:'{"default_model":"claude-opus-5-5"}',scope:'global',model:'claude-opus-5-5',effort:'',credentialMode:'private',envVar:'AMPLIFIER_A',detailOpen:true}},
  setup:{
   providers:[connA,connB],
   providersLoadedAt:now,
   // Retained earlier save receipt for conn-b must NOT be consumed when editing conn-a's ID to 'conn-b'
   operations:{'providers.save:conn-b':{phase:'ready',commandId:'old-save-b',updatedAt:now+5}},
  },
  modelCatalogs:{},
 };
 const dispatch=async(action,args={})=>{
  calls.push([action,args]);
  if(action==='view.update')state={...state,revision:state.revision+1,view:{...state.view,...args.patch}};
  return {accepted:true,operationId:action+'-live-1',stateRevision:state.revision,hostInstanceId:'host-1'};
 };
 const wrap=element=>React.createElement(SettingsLayoutContext.Provider,{value:{compact:false,active:true,footer:null}},
  React.createElement(SettingsDraftProvider,{value:{register:()=>{},remove:()=>{}}},element));
 let renderer;
 try{
  await act(async()=>{renderer=create(wrap(React.createElement(ProviderSettings,{state,session:null,act:dispatch,navigate:()=>{}})));});

  // 1. Typing 'conn-b' into conn-a's ID field must NOT consume conn-b's stale save receipt or overwrite selectionKey
  const idInput=renderer.root.findByProps({placeholder:'openai'});
  await act(async()=>{idInput.props.onChange({target:{value:'conn-b'}});});
  assert.equal(state.view.providerEditor.selectionKey,'conn-a');
  assert.equal(state.view.providerEditor.dirty,true);

  // 2. Clearing an existing connection's ID disables Save provider so blank IDs cannot bypass previousId
  await act(async()=>{idInput.props.onChange({target:{value:'   '}});});
  const saveBtnDisabled=renderer.root.findAllByType('button').find(b=>b.props['data-action']==='providers.save');
  assert.equal(Boolean(saveBtnDisabled.props.disabled),true);

  // 3. Typing a new valid ID and completing our own save reconciles selectionKey to the new ID
  await act(async()=>{idInput.props.onChange({target:{value:'conn-a-renamed'}});});
  const saveBtn=renderer.root.findAllByType('button').find(b=>b.props['data-action']==='providers.save');
  assert.equal(Boolean(saveBtn.props.disabled),false);
  await act(async()=>{await saveBtn.props.onClick();});
  const saveCall=calls.find(([action])=>action==='providers.save');
  assert.equal(saveCall[1].id,'conn-a-renamed');
  assert.equal(saveCall[1].previousId,'conn-a');

  state={
   ...state,
   setup:{
    ...state.setup,
    providers:[{...connA,id:'conn-a-renamed'},connB],
    operations:{
     ...state.setup.operations,
     'providers.save:conn-a-renamed':{phase:'ready',commandId:'providers.save-live-1',updatedAt:now+10},
    },
   },
  };
  await act(async()=>{renderer.update(wrap(React.createElement(ProviderSettings,{state,session:null,act:dispatch,navigate:()=>{}})));});
  assert.equal(state.view.providerEditor.id,'conn-a-renamed');
  assert.equal(state.view.providerEditor.selectionKey,'conn-a-renamed');
  assert.equal(state.view.providerEditor.dirty,false);
 }finally{await act(async()=>renderer?.unmount());}
});
