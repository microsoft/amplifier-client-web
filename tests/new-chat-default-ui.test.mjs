import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const vite=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {
 buildNewChatDefaultClearPayload,
 buildNewChatDefaultGetPayload,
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
  assert.deepEqual(calls,[
   {action:'newChat.default.get',args:{}},
   {action:'newChat.default.set',args:{scope:'app',selection:null}},
  ]);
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

// The host's view of damaged defaults: every selection is null beside the error.
const corrupt=(workspacePath='/repo/alpha',error='Corrupt new-chat defaults file: invalid JSON at line 1')=>(
 {app:null,workspace:null,effective:null,source:null,workspacePath,error}
);
const saved=(workspacePath,{app=null,workspace=null}={})=>(
 {app,workspace,effective:workspace||app,source:workspace?'workspace':app?'app':null,workspacePath}
);
// The host refuses to read damaged defaults with HTTP 409.
const refusal=(status,message)=>Object.assign(new Error(message),{status,accepted:false});
const readReceipt=snapshot=>{if(snapshot.error)throw refusal(409,snapshot.error);return {accepted:true,result:snapshot}};
// Mirrors main.jsx `act`: a refused action resolves undefined unless the caller propagates errors.
const hostAct=dispatch=>(action,args,meta={})=>dispatch(action,args,meta).catch(error=>{if(meta.propagateError)throw error;});
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return {promise,resolve,reject}};

async function mount(t,props){
 let root;
 const element=next=>React.createElement(NewChatDefaultCard,{providers:sampleProviders,labels:sampleLabels,busy:false,...next});
 await act(async()=>root=create(element(props)));
 t.after(()=>act(async()=>root.unmount()));
 const view={
  root,
  update:next=>act(async()=>root.update(element(next))),
  part:name=>root.root.findAllByProps({'data-part':name})[0]||null,
  text:name=>{const node=view.part(name);return node?textOf(node.children):null},
  button:label=>root.root.findAllByType('button').find(b=>textOf(b.children)===label),
  click:label=>act(async()=>{const button=view.button(label);assert.ok(button,`missing ${label}`);assert.ok(!button.props.disabled,`${label} is disabled`);await button.props.onClick()}),
  choose:(suffix,value)=>act(async()=>root.root.findAll(node=>typeof node.type==='string'&&node.props.id===`new-chat-default-${suffix}`)[0].props.onChange({target:{value}})),
  field:suffix=>root.root.findAll(node=>typeof node.type==='string'&&node.props.id===`new-chat-default-${suffix}`)[0]?.props.value,
 };
 return view;
}

const refusals={
 'act resolves undefined':async()=>undefined,
 'host rejects the action':async()=>{throw new Error('Workspace settings changes were kept.')},
 'receipt is not accepted':async()=>({accepted:false,error:'Refused by host.'}),
 'receipt omits accepted':async()=>({result:{}}),
};

for(const [name,refuse] of Object.entries(refusals))test(`a refused save, clear or repair never claims success: ${name}`,async t=>{
 const dispatched=[];
 const actStub=hostAct(async(action,args,meta)=>{
  dispatched.push({action,meta});
  return action==='newChat.default.get'?{accepted:true}:refuse();
 });
 const appOnly=saved('/repo/alpha',{app:{instance:'openai-work',model:'gpt-5.4'}});
 const view=await mount(t,{act:actStub,state:{modelCatalogs:sampleCatalogs,newChatDefaults:appOnly,setup:{providersLoadedAt:1}}});
 await view.click('Change');
 for(const label of ['Save app default','Clear app default']){
  await view.click(label);
  assert.equal(view.part('new-chat-default-notice'),null,label);
  assert.ok(view.text('new-chat-default-action-error'),label);
  assert.ok(view.part('new-chat-default-editor'),`${label}: editor stays open`);
 }
 await view.update({act:actStub,state:{modelCatalogs:sampleCatalogs,newChatDefaults:corrupt(),setup:{providersLoadedAt:1}}});
 await act(async()=>view.root.root.findByProps({'data-repair':'app'}).props.onClick());
 assert.equal(view.part('new-chat-default-notice'),null);
 assert.ok(view.text('new-chat-default-action-error'));
 assert.ok(dispatched.every(call=>call.meta.propagateError===true),'every read and write propagates errors');
});

test('corrupt defaults block the fallback and offer explicit scoped repair that is verified',async t=>{
 const calls=[];
 let host=corrupt();
 const actStub=hostAct(async(action,args)=>{
  calls.push({action,args});
  if(action==='newChat.default.get')return readReceipt(host);
  // Only the workspace file is damaged: clearing app-wide leaves the error.
  if(args.scope==='workspace'){host=saved('/repo/alpha');return {accepted:true,result:host};}
  return {accepted:true,result:host};
 });
 const state={modelCatalogs:sampleCatalogs,newChatDefaults:host,setup:{providersLoadedAt:1}};
 const view=await mount(t,{act:actStub,state});
 assert.equal(view.text('new-chat-default-source'),'Saved default needs repair');
 assert.equal(view.part('new-chat-default-model'),null,'no fallback model is promised');
 assert.doesNotMatch(textOf(view.root.toJSON()),/Fallback to connection priority|None \(connection priority\)/);
 const diagnostic=view.part('new-chat-default-error');
 assert.equal(diagnostic.props.role,'alert');
 assert.deepEqual(diagnostic.findAllByType('button').map(b=>textOf(b.children)),['Clear app-wide default','Clear workspace default']);

 await view.click('Clear app-wide default');
 assert.deepEqual(calls,[{action:'newChat.default.set',args:{scope:'app',selection:null}}]);
 assert.equal(view.part('new-chat-default-notice'),null);
 assert.match(view.text('new-chat-default-action-error'),/still needs repair: Corrupt/);

 await view.click('Clear workspace default');
 assert.deepEqual(calls[1].args,{scope:'workspace',workspace:'/repo/alpha',selection:null});
 assert.match(view.text('new-chat-default-notice'),/Workspace default for new chats cleared/);
});

test('repair without a returned snapshot is confirmed by a follow-up read',async t=>{
 const calls=[];
 let reread=async()=>readReceipt(corrupt(null,'Still unreadable'));
 const actStub=hostAct(async(action,args)=>{
  calls.push({action,args});
  return action==='newChat.default.get'?reread():{accepted:true};
 });
 const state={modelCatalogs:sampleCatalogs,newChatDefaults:corrupt(null),setup:{providersLoadedAt:1}};
 const view=await mount(t,{act:actStub,state});
 assert.deepEqual(view.part('new-chat-default-error').findAllByType('button').map(b=>textOf(b.children)),['Clear app-wide default']);
 await view.click('Clear app-wide default');
 assert.deepEqual(calls.map(c=>c.action),['newChat.default.set','newChat.default.get']);
 assert.equal(view.part('new-chat-default-notice'),null);
 assert.match(view.text('new-chat-default-action-error'),/still needs repair: Still unreadable/);

 reread=async()=>{throw new Error('Offline')};
 await view.click('Clear app-wide default');
 assert.equal(view.part('new-chat-default-notice'),null);
 assert.match(view.text('new-chat-default-action-error'),/could not be confirmed\. Offline/);

 reread=async()=>({accepted:true,result:saved(null)});
 await view.click('Clear app-wide default');
 assert.match(view.text('new-chat-default-notice'),/cleared/);
});

test('a workspace settings target reads its own defaults and ignores out-of-order responses',async t=>{
 const reads=[],writes=[];
 const actStub=hostAct((action,args)=>{
  if(action!=='newChat.default.get'){writes.push(args);return Promise.resolve({accepted:true,result:saved(args.workspace,{app:hostDefaults.app})});}
  const read={args,...deferred()};reads.push(read);return read.promise;
 });
 const hostDefaults=saved('/repo/alpha',{app:{instance:'anthropic-team',model:'claude-sonnet-4-6'},workspace:{instance:'anthropic-team',model:'claude-opus-4-6'}});
 const workspaces=[{id:'ws-a',path:'/repo/alpha'},{id:'ws-b',path:'/repo/beta'},{id:'ws-c',path:'/repo/gamma'}];
 const props=(workspaceId,defaults=hostDefaults)=>({
  act:actStub,
  configurationTarget:{kind:'workspace',workspaceId},
  state:{modelCatalogs:sampleCatalogs,newChatDefaults:defaults,workspaces,setup:{providersLoadedAt:1}},
 });
 const answer=(read,path,model)=>act(async()=>read.resolve({accepted:true,result:saved(path,{app:hostDefaults.app,workspace:{instance:'openai-work',model}})}));
 assert.equal(resolveNewChatWorkspacePath(props('ws-b').state,null,{kind:'workspace',workspaceId:'ws-b'}),'/repo/beta');
 assert.equal(resolveNewChatWorkspacePath(props('gone').state,{workspace:'/repo/session'},{kind:'workspace',workspaceId:'gone'}),'');

 const view=await mount(t,props('ws-b'));
 assert.deepEqual(reads.map(r=>r.args),[{workspace:'/repo/beta'}]);
 assert.equal(view.button('Change').props.disabled,true,'no mutation before the target defaults are known');
 assert.match(view.text('new-chat-default-loading'),/Loading/);
 assert.doesNotMatch(textOf(view.root.toJSON()),/Claude Opus/,'another workspace is never shown');

 // An app-wide change elsewhere starts a newer read; the older one answers last.
 await view.update(props('ws-b',{...hostDefaults,app:{instance:'openai-work',model:'gpt-5.4'}}));
 assert.equal(reads.length,2);
 await answer(reads[1],'/repo/beta','gpt-5.4-mini');
 await answer(reads[0],'/repo/beta','gpt-5.4');
 assert.equal(view.text('new-chat-default-model'),'GPT-5.4 Mini');
 assert.equal(view.button('Change').props.disabled,false);

 // A response for a workspace that is no longer open is dropped.
 await view.update(props('ws-c'));
 assert.deepEqual(reads[2].args,{workspace:'/repo/gamma'});
 await view.update(props('ws-b'));
 await answer(reads[3],'/repo/beta','gpt-5.4-mini');
 await answer(reads[2],'/repo/gamma','gpt-5.4');
 assert.equal(view.text('new-chat-default-model'),'GPT-5.4 Mini');
 assert.match(view.text('new-chat-default-scopes'),/GPT-5\.4 Mini/);

 // Opening the editor reads again; saving writes to the target and shows its receipt.
 await view.click('Change');
 await answer(reads[4],'/repo/beta','gpt-5.4-mini');
 await view.click('Clear workspace default');
 assert.deepEqual(writes,[{scope:'workspace',workspace:'/repo/beta',selection:null}]);
 assert.equal(view.text('new-chat-default-source'),'App-wide default');
});

test('a failed target workspace read is shown, keeps changes disabled, and can be retried',async t=>{
 let reply=async()=>{throw new Error('Workspace is not registered.')};
 const actStub=hostAct(()=>reply());
 const view=await mount(t,{
  act:actStub,
  configurationTarget:{kind:'workspace',workspaceId:'ws-b'},
  state:{modelCatalogs:sampleCatalogs,newChatDefaults:saved('/repo/alpha'),workspaces:[{id:'ws-b',path:'/repo/beta'}],setup:{providersLoadedAt:1}},
 });
 assert.match(view.text('new-chat-default-load-error'),/Workspace is not registered/);
 assert.equal(view.button('Change').props.disabled,true);
 reply=async()=>({accepted:true,result:saved('/repo/beta')});
 await view.click('Retry');
 assert.equal(view.part('new-chat-default-load-error'),null);
 assert.equal(view.button('Change').props.disabled,false);
});

test('the workspace settings boundary supplies the target before its provider list arrives',async t=>{
 const calls=[];
 const actStub=async(action,args)=>{calls.push({action,args});return {accepted:true,result:saved('/repo/beta')}};
 const state={
  view:{aiConnectionEditor:{step:'list'}},modelCatalogs:sampleCatalogs,workspaces:[{id:'ws-b',path:'/repo/beta'}],
  newChatDefaults:saved('/repo/alpha',{workspace:{instance:'openai-work',model:'gpt-5.4-mini'}}),
  setup:{operations:{}},
 };
 let root;
 await act(async()=>root=create(React.createElement(SettingsDraftProvider,null,
  React.createElement(ConfigurationBoundary,{state,act:actStub,target:{kind:'workspace',workspaceId:'ws-b'}},
   props=>React.createElement(AIConnections,{...props,navigate:()=>{}})))));
 t.after(()=>act(async()=>root.unmount()));
 assert.deepEqual(calls.filter(c=>c.action.startsWith('newChat.')),[{action:'newChat.default.get',args:{workspace:'/repo/beta'}}]);
 assert.doesNotMatch(textOf(root.toJSON()),/GPT-5\.4 Mini/);
});

test('a saved default stays clearable when no eligible connection remains',async t=>{
 const calls=[];
 const actStub=async(action,args)=>{calls.push({action,args});return {accepted:true}};
 const removed={instance:'gone',model:'old-model'};
 const view=await mount(t,{
  act:actStub,providers:[],
  state:{modelCatalogs:{},newChatDefaults:saved('/repo/alpha',{app:removed,workspace:removed}),setup:{providers:[],providersLoadedAt:1}},
 });
 assert.match(view.text('new-chat-default-unavailable'),/Provider unavailable — update or clear/);
 await view.click('Change');
 assert.equal(view.button('Save workspace default'),undefined);
 assert.ok(view.button('Clear app default'));
 await view.click('Clear workspace default');
 assert.deepEqual(calls.at(-1),{action:'newChat.default.set',args:{scope:'workspace',workspace:'/repo/alpha',selection:null}});
});

test('an unavailable saved connection is flagged and its model is not moved to another connection',async t=>{
 const calls=[];
 const actStub=async(action,args)=>{calls.push({action,args});return {accepted:true}};
 const view=await mount(t,{
  act:actStub,
  state:{modelCatalogs:sampleCatalogs,newChatDefaults:saved(null,{app:{instance:'removed-p',model:'retired-model',effort:'high'}}),setup:{providersLoadedAt:1}},
 });
 assert.match(view.text('new-chat-default-unavailable'),/Provider unavailable — update or clear/);
 await view.click('Change');
 assert.match(view.text('new-chat-default-editor-unavailable'),/removed-p/);
 assert.equal(view.field('provider'),'openai-work');
 assert.equal(view.field('model'),'gpt-5.4');
 await view.click('Save app default');
 assert.deepEqual(calls.at(-1).args,{scope:'app',selection:{instance:'openai-work',model:'gpt-5.4'}});
});

test('effort is kept only for the same available connection and model',async t=>{
 const calls=[];
 const actStub=async(action,args)=>{calls.push({action,args});return {accepted:true}};
 const view=await mount(t,{
  act:actStub,
  state:{modelCatalogs:sampleCatalogs,newChatDefaults:saved(null,{app:{instance:'anthropic-team',model:'claude-opus-4-6',effort:'high'}}),setup:{providersLoadedAt:1}},
 });
 const saveAfter=async(...changes)=>{
  await view.click('Change');
  for(const change of changes)await view.choose(...change);
  await view.click('Save app default');
  return calls.at(-1).args.selection;
 };
 assert.deepEqual(await saveAfter(),{instance:'anthropic-team',model:'claude-opus-4-6',effort:'high'});
 assert.deepEqual(await saveAfter(['model','claude-sonnet-4-6']),{instance:'anthropic-team',model:'claude-sonnet-4-6'});
 assert.deepEqual(await saveAfter(['provider','openai-work']),{instance:'openai-work',model:'gpt-5.4'});
});

test('payload builders refuse unknown scopes and values longer than the host schema',()=>{
 for(const scope of [undefined,'','App','global','project','session']){
  assert.equal(buildNewChatDefaultClearPayload({scope,workspacePath:'/repo'}).ok,false,`clear ${scope}`);
  assert.equal(buildNewChatDefaultSetPayload({scope,instance:'openai-work',model:'gpt-5.4',workspacePath:'/repo',providers:sampleProviders}).ok,false,`set ${scope}`);
 }
 const id='i'.repeat(200);
 const providers=[{id,config:{}},{id:id+'i',config:{}}];
 const set=extra=>buildNewChatDefaultSetPayload({scope:'workspace',instance:id,model:'m'.repeat(500),effort:'e'.repeat(100),workspacePath:'/'.repeat(4000),providers,...extra});
 assert.equal(set({}).ok,true);
 assert.equal(set({instance:id+'i'}).ok,false);
 assert.equal(set({model:'m'.repeat(501)}).ok,false);
 assert.equal(set({effort:'e'.repeat(101)}).ok,false);
 assert.equal(set({workspacePath:'/'.repeat(4001)}).ok,false);
 assert.equal(buildNewChatDefaultClearPayload({scope:'workspace',workspacePath:'/'.repeat(4001)}).ok,false);
});

const repairScopes=view=>view.part('new-chat-default-error').findAllByType('button').map(b=>textOf(b.children));
const repair=(view,scope)=>act(async()=>view.root.root.findByProps({'data-repair':scope}).props.onClick());
const foreignProps=(actStub,extra={})=>({
 act:actStub,
 configurationTarget:{kind:'workspace',workspaceId:'ws-b'},
 state:{modelCatalogs:sampleCatalogs,newChatDefaults:saved('/repo/alpha'),workspaces:[{id:'ws-b',path:'/repo/beta'}],setup:{providersLoadedAt:1}},
 ...extra,
});

test('a 409 read of another workspace shows the repair diagnostic and scoped repair works',async t=>{
 const calls=[];
 let host=corrupt('/repo/beta');
 const actStub=hostAct(async(action,args)=>{
  calls.push({action,args});
  if(action==='newChat.default.get')return readReceipt(host);
  // Only the workspace file is damaged: clearing app-wide leaves the error.
  if(args.scope==='workspace')host=saved('/repo/beta');
  return {accepted:true};
 });
 const view=await mount(t,foreignProps(actStub));
 assert.equal(view.text('new-chat-default-source'),'Saved default needs repair');
 assert.equal(view.part('new-chat-default-load-error'),null,'not a Retry-only failure');
 assert.equal(view.part('new-chat-default-model'),null);
 assert.match(view.text('new-chat-default-error'),/Corrupt new-chat defaults file/);
 assert.deepEqual(repairScopes(view),['Clear app-wide default','Clear workspace default']);

 await repair(view,'app');
 assert.equal(view.part('new-chat-default-notice'),null);
 assert.match(view.text('new-chat-default-action-error'),/still needs repair: Corrupt/);

 await repair(view,'workspace');
 assert.deepEqual(calls.filter(c=>c.action==='newChat.default.set').map(c=>c.args),[
  {scope:'app',selection:null},
  {scope:'workspace',workspace:'/repo/beta',selection:null},
 ]);
 assert.equal(view.part('new-chat-default-error'),null);
 assert.match(view.text('new-chat-default-notice'),/Workspace default for new chats cleared/);
});

test('a non-409 read failure of another workspace stays Retry-only',async t=>{
 const view=await mount(t,foreignProps(hostAct(async()=>{throw refusal(500,'Host failed.')})));
 assert.match(view.text('new-chat-default-load-error'),/Host failed/);
 assert.equal(view.part('new-chat-default-error'),null);
 assert.equal(view.root.root.findAll(node=>node.props['data-repair']).length,0);
});

const appSaved=(model='gpt-5.4')=>saved('/repo/alpha',{app:{instance:'openai-work',model}});
function pendingReads(){
 const reads=[],writes=[];
 const actStub=hostAct((action,args)=>{
  if(action!=='newChat.default.get'){writes.push(args);return Promise.resolve({accepted:true});}
  const read=deferred();reads.push(read);return read.promise;
 });
 return {reads,writes,actStub};
}
const answerWith=(read,snapshot)=>act(async()=>read.resolve({accepted:true,result:snapshot}));
const sameProps=(actStub,defaults=appSaved(),extra={})=>({act:actStub,state:{modelCatalogs:sampleCatalogs,newChatDefaults:defaults,setup:{providersLoadedAt:1},...extra}});

test('Save and Clear wait for every pending read and the editor uses what was read',async t=>{
 const {reads,writes,actStub}=pendingReads();
 const view=await mount(t,sameProps(actStub));
 await view.click('Change');
 assert.equal(view.button('Save app default').props.disabled,true);
 assert.equal(view.button('Clear app default').props.disabled,true);
 assert.equal(view.button('Close').props.disabled,false,'the editor can still be closed');

 // Reopening starts a newer read; the older one is still pending too.
 await view.click('Close');
 await view.click('Change');
 assert.equal(reads.length,2);
 await answerWith(reads[1],appSaved('gpt-5.4-mini'));
 assert.equal(view.button('Save app default').props.disabled,true,'an older read is still in flight');
 await answerWith(reads[0],appSaved('gpt-5.4'));
 assert.equal(view.button('Save app default').props.disabled,false);
 assert.equal(view.field('model'),'gpt-5.4-mini');
 assert.equal(view.text('new-chat-default-model'),'GPT-5.4 Mini');
 assert.deepEqual(writes,[]);

 // A later state snapshot replaces the one that was read.
 await view.update(sameProps(actStub,saved('/repo/alpha',{app:{instance:'anthropic-team',model:'claude-opus-4-6'}})));
 assert.equal(view.text('new-chat-default-model'),'Claude Opus 4.6');
});

test('a 409 read while opening the editor offers repair and the receipt clears it',async t=>{
 let host=corrupt();
 const actStub=hostAct(async(action)=>{
  if(action==='newChat.default.get')return readReceipt(host);
  host=saved('/repo/alpha');
  return {accepted:true,result:host};
 });
 const view=await mount(t,sameProps(actStub));
 await view.click('Change');
 assert.equal(view.text('new-chat-default-source'),'Saved default needs repair');
 await repair(view,'workspace');
 assert.equal(view.part('new-chat-default-error'),null);
 assert.match(view.text('new-chat-default-notice'),/cleared/);
});

test('in-progress edits survive the read and unrelated state pushes',async t=>{
 const {reads,writes,actStub}=pendingReads();
 const view=await mount(t,sameProps(actStub));
 await view.click('Change');
 await view.choose('provider','anthropic-team');
 await view.choose('model','claude-opus-4-6');
 await answerWith(reads[0],appSaved('gpt-5.4-mini'));
 await view.update(sameProps(actStub,appSaved('gpt-5.4-mini'),{revision:2}));
 await view.update({...sameProps(actStub,appSaved('gpt-5.4-mini')),providers:[...sampleProviders].reverse()});
 assert.equal(view.field('provider'),'anthropic-team');
 assert.equal(view.field('model'),'claude-opus-4-6');
 await view.click('Save app default');
 assert.deepEqual(writes,[{scope:'app',selection:{instance:'anthropic-team',model:'claude-opus-4-6'}}]);
});

test('another workspace\u2019s refresh blocks writes until it settles',async t=>{
 const {reads,actStub}=pendingReads();
 const view=await mount(t,foreignProps(actStub));
 const beta=saved('/repo/beta',{workspace:{instance:'openai-work',model:'gpt-5.4-mini'}});
 await answerWith(reads[0],beta);
 await view.click('Change');
 assert.equal(view.button('Save workspace default').props.disabled,true);
 assert.equal(view.button('Clear workspace default').props.disabled,true);
 await answerWith(reads[1],beta);
 assert.equal(view.button('Save workspace default').props.disabled,false);
 assert.equal(view.button('Clear workspace default').props.disabled,false);
});

test('the read payload enforces the workspace length cap before dispatch',async t=>{
 assert.deepEqual(buildNewChatDefaultGetPayload(),{ok:true,args:{}});
 assert.deepEqual(buildNewChatDefaultGetPayload({workspacePath:' /repo/alpha '}),{ok:true,args:{workspace:'/repo/alpha'}});
 // Code points, not UTF-16 units.
 assert.equal(buildNewChatDefaultGetPayload({workspacePath:'\u{1F600}'.repeat(4000)}).ok,true);
 assert.equal(buildNewChatDefaultGetPayload({workspacePath:'/'.repeat(4001)}).ok,false);

 const calls=[];
 const view=await mount(t,foreignProps(async action=>{calls.push(action);return {accepted:true}},{
  configurationTarget:{kind:'workspace',workspaceId:'long',workspacePath:'/'.repeat(4001)},
 }));
 assert.deepEqual(calls,[]);
 assert.match(view.text('new-chat-default-load-error'),/longer than 4000 characters/);
 assert.equal(view.button('Change').props.disabled,true);
});
