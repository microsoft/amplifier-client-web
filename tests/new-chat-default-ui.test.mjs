import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const vite=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {
 buildNewChatDefaultClearPayload,
 buildNewChatDefaultSetPayload,
 chatEligibleProviders,
 normalizeNewChatSelection,
 resolveNewChatDefaultView,
 resolveNewChatWorkspacePath,
}=await vite.ssrLoadModule('/src/ai-connections-data.js');
const {NewChatDefaultCard}=await vite.ssrLoadModule('/src/ai-connection-detail.jsx');
const {AIConnections}=await vite.ssrLoadModule('/src/ai-connections.jsx');
const {ConfigurationBoundary}=await vite.ssrLoadModule('/src/configuration-scope.jsx');
const {SettingsDraftProvider}=await vite.ssrLoadModule('/src/settings-drafts.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>vite.close());

const textOf=node=>{
 if(node==null||typeof node==='boolean')return '';
 if(typeof node==='string'||typeof node==='number')return String(node);
 if(Array.isArray(node))return node.map(textOf).join('');
 return textOf(node.children);
};

const sampleProviders=[
 {id:'disabled-p',enabled:false,module:'provider-openai',displayName:'Disabled',config:{default_model:'old-model'}},
 {id:'decision-p',enabled:true,module:'provider-azure',displayName:'Decision Router',config:{chat_enabled:false,default_model:'decision-mini'}},
 {id:'openai-work',enabled:true,module:'provider-openai',sharedCatalogKey:'cat:openai',displayName:'OpenAI Work',credentialsConfigured:true,config:{default_model:'gpt-5.4'}},
 {id:'anthropic-team',enabled:true,module:'provider-anthropic',sharedCatalogKey:'cat:anthropic',displayName:'Anthropic Team',credentialsConfigured:true,config:{default_model:'claude-sonnet-4-6'}},
];

const sampleCatalogs={
 'cat:openai':{
  models:[
   {id:'gpt-5.4',displayName:'GPT-5.4'},
   {id:'gpt-5.4-mini',displayName:'GPT-5.4 Mini'},
  ],
 },
 'cat:anthropic':{
  models:[
   {id:'claude-sonnet-4-6',displayName:'Claude Sonnet 4.6'},
   {id:'claude-opus-4-6',displayName:'Claude Opus 4.6'},
  ],
 },
};

const sampleLabels=new Map([
 ['openai-work','OpenAI Work'],
 ['anthropic-team','Anthropic Team'],
]);

test('resolveNewChatDefaultView distinguishes workspace default, app-wide default, and priority fallback',()=>{
 assert.deepEqual(chatEligibleProviders(sampleProviders).map(row=>row.id),['openai-work','anthropic-team']);
 assert.equal(normalizeNewChatSelection({instance:'openai-work',model:''}),null);
 assert.deepEqual(normalizeNewChatSelection({instance:'openai-work',model:'gpt-5.4',effort:'high'}),{
  instance:'openai-work',model:'gpt-5.4',effort:'high',
 });

 // 1. Fallback to connection priority when state.newChatDefaults has no app/workspace selection
 const fallback=resolveNewChatDefaultView({
  state:{newChatDefaults:{app:null,workspace:null,effective:null,source:null,workspacePath:null}},
  providers:sampleProviders,
  labels:sampleLabels,
 });
 assert.equal(fallback.source,'priority');
 assert.equal(fallback.hasSavedDefault,false);
 assert.equal(fallback.effective.instance,'openai-work');
 assert.equal(fallback.effective.model,'gpt-5.4');
 assert.equal(fallback.hasWorkspaceContext,false);

 // 2. App-wide default
 const appScope=resolveNewChatDefaultView({
  state:{
   newChatDefaults:{
    app:{instance:'anthropic-team',model:'claude-sonnet-4-6'},
    workspace:null,
    effective:{instance:'anthropic-team',model:'claude-sonnet-4-6'},
    source:'app',
    workspacePath:'/repo/alpha',
   },
  },
  providers:sampleProviders,
  labels:sampleLabels,
 });
 assert.equal(appScope.source,'app');
 assert.equal(appScope.hasSavedDefault,true);
 assert.equal(appScope.effective.instance,'anthropic-team');
 assert.equal(appScope.effective.model,'claude-sonnet-4-6');
 assert.equal(appScope.app.instance,'anthropic-team');
 assert.equal(appScope.workspace,null);
 assert.equal(appScope.workspacePath,'/repo/alpha');

 // 3. Workspace default overriding app-wide default
 const wsScope=resolveNewChatDefaultView({
  state:{
   newChatDefaults:{
    app:{instance:'anthropic-team',model:'claude-sonnet-4-6'},
    workspace:{instance:'openai-work',model:'gpt-5.4-mini'},
    effective:{instance:'openai-work',model:'gpt-5.4-mini'},
    source:'workspace',
    workspacePath:'/repo/alpha',
   },
  },
  providers:sampleProviders,
  labels:sampleLabels,
 });
 assert.equal(wsScope.source,'workspace');
 assert.equal(wsScope.effective.instance,'openai-work');
 assert.equal(wsScope.effective.model,'gpt-5.4-mini');
 assert.equal(wsScope.app.instance,'anthropic-team');
 assert.equal(wsScope.workspace.instance,'openai-work');
 assert.equal(resolveNewChatWorkspacePath({
  setup:{configurationTarget:{kind:'workspace',workspaceId:'ws-1'}},
  workspaces:[{id:'ws-1',path:'/work/project'}],
 }),'/work/project');
});

test('buildNewChatDefaultSetPayload and buildNewChatDefaultClearPayload enforce fail-closed validation',()=>{
 // Reject decision-only provider
 const decisionRejected=buildNewChatDefaultSetPayload({
  scope:'app',
  instance:'decision-p',
  model:'decision-mini',
  providers:sampleProviders,
 });
 assert.equal(decisionRejected.ok,false);
 assert.match(decisionRejected.error,/decision-only/i);

 // Reject disabled provider
 const disabledRejected=buildNewChatDefaultSetPayload({
  scope:'app',
  instance:'disabled-p',
  model:'old-model',
  providers:sampleProviders,
 });
 assert.equal(disabledRejected.ok,false);

 // Reject missing model (requires both provider instance and model)
 const missingModel=buildNewChatDefaultSetPayload({
  scope:'app',
  instance:'openai-work',
  model:'   ',
  providers:sampleProviders,
 });
 assert.equal(missingModel.ok,false);
 assert.match(missingModel.error,/model/i);

 // Reject missing provider instance
 const missingInstance=buildNewChatDefaultSetPayload({
  scope:'app',
  instance:'',
  model:'gpt-5.4',
  providers:sampleProviders,
 });
 assert.equal(missingInstance.ok,false);

 // Reject workspace scope without workspacePath
 const missingWorkspace=buildNewChatDefaultSetPayload({
  scope:'workspace',
  instance:'openai-work',
  model:'gpt-5.4',
  workspacePath:'',
  providers:sampleProviders,
 });
 assert.equal(missingWorkspace.ok,false);
 assert.equal(buildNewChatDefaultClearPayload({scope:'workspace',workspacePath:''}).ok,false);

 // Valid app-scope set & clear payloads
 assert.deepEqual(buildNewChatDefaultSetPayload({
  scope:'app',
  instance:'anthropic-team',
  model:'claude-opus-4-6',
  providers:sampleProviders,
 }),{
  ok:true,
  args:{scope:'app',selection:{instance:'anthropic-team',model:'claude-opus-4-6'}},
 });
 assert.deepEqual(buildNewChatDefaultClearPayload({scope:'app'}),{
  ok:true,
  args:{scope:'app',selection:null},
 });

 // Valid workspace-scope set & clear payloads
 assert.deepEqual(buildNewChatDefaultSetPayload({
  scope:'workspace',
  instance:'openai-work',
  model:'gpt-5.4-mini',
  workspacePath:'/repo/alpha',
  providers:sampleProviders,
 }),{
  ok:true,
  args:{scope:'workspace',workspace:'/repo/alpha',selection:{instance:'openai-work',model:'gpt-5.4-mini'}},
 });
 assert.deepEqual(buildNewChatDefaultClearPayload({scope:'workspace',workspacePath:'/repo/alpha'}),{
  ok:true,
  args:{scope:'workspace',workspace:'/repo/alpha',selection:null},
 });
});

test('NewChatDefaultCard excludes decision-only accounts, requires paired provider+model, and sets app and workspace defaults via newChat.default.set',async()=>{
 const calls=[];
 const state={
  modelCatalogs:sampleCatalogs,
  newChatDefaults:{
   app:{instance:'openai-work',model:'gpt-5.4'},
   workspace:null,
   effective:{instance:'openai-work',model:'gpt-5.4'},
   source:'app',
   workspacePath:'/repo/alpha',
  },
  setup:{providers:sampleProviders,providersLoadedAt:1},
 };
 const actStub=async(action,args)=>{
  calls.push({action,args});
  return {accepted:true};
 };
 let root;
 try{
  await act(async()=>root=create(React.createElement(NewChatDefaultCard,{
   state,
   providers:sampleProviders,
   labels:sampleLabels,
   busy:false,
   act:actStub,
   onSetDefault:args=>actStub('newChat.default.set',args),
   onClearDefault:args=>actStub('newChat.default.set',args),
   onRefreshDefaults:ws=>actStub('newChat.default.get',ws?{workspace:ws}:{}),
  })));

  // Summary distinguishes app-wide default and preserves existing-chats assurance
  const summaryText=textOf(root.toJSON());
  assert.match(summaryText,/Default for new chats/);
  assert.match(summaryText,/App-wide default/);
  assert.match(summaryText,/GPT-5\.4/);
  assert.match(summaryText,/OpenAI Work/);
  assert.match(summaryText,/Existing chats keep their choices/);

  // Open Change editor -> refreshes via newChat.default.get
  const changeBtn=root.root.findAllByType('button').find(b=>textOf(b.children)==='Change');
  await act(async()=>changeBtn.props.onClick());
  assert.deepEqual(calls[0],{action:'newChat.default.get',args:{workspace:'/repo/alpha'}});

  // Provider dropdown excludes decision-p and disabled-p
  const providerSelect=root.root.findByProps({id:'new-chat-default-provider'});
  assert.deepEqual(providerSelect.findAllByType('option').map(o=>o.props.value),['openai-work','anthropic-team']);

  // Switch scope to workspace, switch provider to anthropic-team, choose claude-opus-4-6, save
  const scopeSelect=root.root.findByProps({id:'new-chat-default-scope'});
  await act(async()=>scopeSelect.props.onChange({target:{value:'workspace'}}));
  await act(async()=>root.root.findByProps({id:'new-chat-default-provider'}).props.onChange({target:{value:'anthropic-team'}}));
  const modelSelect=root.root.findAllByType('select').find(s=>s.props.id==='new-chat-default-model');
  assert.ok(modelSelect);
  await act(async()=>modelSelect.props.onChange({target:{value:'claude-opus-4-6'}}));

  const saveBtn=root.root.findAllByType('button').find(b=>textOf(b.children)==='Save workspace default');
  assert.equal(saveBtn.props.disabled,false);
  await act(async()=>saveBtn.props.onClick());

  const setCall=calls.find(c=>c.action==='newChat.default.set');
  assert.deepEqual(setCall,{
   action:'newChat.default.set',
   args:{
    scope:'workspace',
    workspace:'/repo/alpha',
    selection:{instance:'anthropic-team',model:'claude-opus-4-6'},
   },
  });
  // Must NEVER dispatch legacy providers.reorder or providers.finishSetup
  assert.equal(calls.some(c=>c.action==='providers.reorder'||c.action==='providers.finishSetup'),false);
 }finally{
  await act(async()=>root?.unmount());
 }
});

test('NewChatDefaultCard disables Save when model is empty (negative control) and clears saved default via selection:null',async()=>{
 const calls=[];
 const noModelProviders=[
  {id:'openai-empty',enabled:true,module:'provider-openai',displayName:'OpenAI Empty',config:{}},
 ];
 const state={
  modelCatalogs:{},
  newChatDefaults:{
   app:{instance:'openai-empty',model:'gpt-5.4'},
   workspace:null,
   effective:{instance:'openai-empty',model:'gpt-5.4'},
   source:'app',
   workspacePath:null,
  },
  setup:{providers:noModelProviders,providersLoadedAt:1},
 };
 const actStub=async(action,args)=>{
  calls.push({action,args});
  return {accepted:true};
 };
 let root;
 try{
  await act(async()=>root=create(React.createElement(NewChatDefaultCard,{
   state,
   providers:noModelProviders,
   labels:new Map([['openai-empty','OpenAI Empty']]),
   busy:false,
   act:actStub,
   onSetDefault:args=>actStub('newChat.default.set',args),
   onClearDefault:args=>actStub('newChat.default.set',args),
  })));
  const changeBtn=root.root.findAllByType('button').find(b=>textOf(b.children)==='Change');
  await act(async()=>changeBtn.props.onClick());

  // Clear model text -> Save button must disable (requiring both instance and model)
  const modelInput=root.root.findByProps({id:'new-chat-default-model'});
  await act(async()=>modelInput.props.onChange({target:{value:'   '}}));
  const saveBtn=root.root.findAllByType('button').find(b=>textOf(b.children)==='Save app default');
  assert.equal(saveBtn.props.disabled,true);

  // Click Clear app default -> dispatches newChat.default.set with selection: null
  const clearBtn=root.root.findAllByType('button').find(b=>textOf(b.children)==='Clear app default');
  assert.ok(clearBtn);
  await act(async()=>clearBtn.props.onClick());
  assert.deepEqual(calls,[{action:'newChat.default.set',args:{scope:'app',selection:null}}]);
 }finally{
  await act(async()=>root?.unmount());
 }
});

test('NewChatDefaultCard surfaces state.newChatDefaults.error diagnostic and repairs in one click via selection:null',async()=>{
 const calls=[];
 const state={
  modelCatalogs:sampleCatalogs,
  newChatDefaults:{
   app:null,
   workspace:null,
   effective:null,
   source:null,
   workspacePath:'/repo/alpha',
   error:'Corrupt new-chat defaults file: invalid JSON at line 1',
  },
  setup:{providers:sampleProviders,providersLoadedAt:1},
 };
 const actStub=async(action,args)=>{
  calls.push({action,args});
  return {accepted:true};
 };
 let root;
 try{
  await act(async()=>root=create(React.createElement(NewChatDefaultCard,{
   state,
   providers:sampleProviders,
   labels:sampleLabels,
   busy:false,
   act:actStub,
   onSetDefault:args=>actStub('newChat.default.set',args),
   onClearDefault:args=>actStub('newChat.default.set',args),
  })));
  const diag=root.root.findByProps({'data-part':'new-chat-default-error'});
  assert.equal(diag.props.role,'alert');
  assert.match(textOf(diag.children),/Corrupt new-chat defaults file/);

  const repairBtn=diag.findByProps({'data-repair':'true'});
  assert.match(textOf(repairBtn.children),/Clear \/ Reset default/);
  await act(async()=>repairBtn.props.onClick());
  assert.deepEqual(calls,[{action:'newChat.default.set',args:{scope:'app',selection:null}}]);
 }finally{
  await act(async()=>root?.unmount());
 }
});

test('AIConnections renders both NewChatDefaultCard and ConnectionPreference without dispatching newChat.default.get on initial mount',async()=>{
 const calls=[];
 const target={kind:'global'};
 const state={
  view:{aiConnectionEditor:{step:'list'}},
  modelCatalogs:sampleCatalogs,
  newChatDefaults:{
   app:{instance:'anthropic-team',model:'claude-sonnet-4-6'},
   workspace:{instance:'openai-work',model:'gpt-5.4-mini'},
   effective:{instance:'openai-work',model:'gpt-5.4-mini'},
   source:'workspace',
   workspacePath:'/repo/alpha',
  },
  setup:{configurationTarget:target,providers:sampleProviders,providersLoadedAt:1,operations:{}},
 };
 const actStub=async(action,args)=>{
  calls.push({action,args});
  return {accepted:true};
 };
 let root;
 try{
  await act(async()=>root=create(
   React.createElement(SettingsDraftProvider,null,
    React.createElement(ConfigurationBoundary,{state,act:actStub,target},
     props=>React.createElement(AIConnections,{...props,navigate:()=>{}})
    )
   )
  ));
  // Mount must NOT emit newChat.default.get (preserves existing mount action contract)
  assert.equal(calls.some(c=>c.action==='newChat.default.get'),false);
  // Both NewChatDefaultCard (showing workspace default) and ConnectionPreference remain visible
  const card=root.root.findByProps({'data-part':'new-chat-default'});
  assert.equal(card.props['data-source'],'workspace');
  assert.match(textOf(card.findByProps({'data-part':'new-chat-default-source'}).children),/Workspace default/);
  assert.match(textOf(card.findByProps({'data-part':'new-chat-default-model'}).children),/GPT-5\.4 Mini/);
  assert.equal(root.root.findAllByProps({'data-action':'providers.reorder'}).length,1);

  // Open editor and clear workspace default through AIConnections wiring
  const changeBtn=card.findAllByType('button').find(b=>textOf(b.children)==='Change');
  await act(async()=>changeBtn.props.onClick());
  assert.ok(calls.some(c=>c.action==='newChat.default.get'&&c.args.workspace==='/repo/alpha'));

  const clearBtn=card.findByProps({'data-clear':'true'});
  await act(async()=>clearBtn.props.onClick());
  assert.ok(calls.some(c=>c.action==='newChat.default.set'&&c.args.scope==='workspace'&&c.args.workspace==='/repo/alpha'&&c.args.selection===null));
 }finally{
  await act(async()=>root?.unmount());
 }
});
