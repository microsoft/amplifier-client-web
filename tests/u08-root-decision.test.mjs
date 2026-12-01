// Inert configuration branches; no decision provider, support install or
// observations are sent outside this production-component fixture.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {DecisionModelSettings}=await vite.ssrLoadModule('/src/decision-model-settings.jsx');
const {ExternalAgentSettings}=await vite.ssrLoadModule('/src/external-agent-settings.jsx');
const {ConfigurationBoundary}=await vite.ssrLoadModule('/src/configuration-scope.jsx');
const {SettingsDraftProvider}=await vite.ssrLoadModule('/src/settings-drafts.jsx');
test.after(()=>vite.close());globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const text=node=>typeof node==='string'?node:(node.children||[]).map(text).join('');
const button=(root,label)=>root.root.findAllByType('button').find(node=>text(node)===label);
const control=(root,id)=>root.root.findAll(node=>['select','input'].includes(node.type)&&node.props.id===id)[0];
const catalog=[
 {id:'fixed',label:'Fixed fixture',models:['a','b'],fixed_models:true,default_model:'a',cost_note:'Fixture cost note'},
 {id:'local',label:'Local fixture',default_model:'local-one',endpoint_optional:true},
];
const data=(patch={})=>({catalog,services:[],selection:{browser:{mode:'standard'},computer:{mode:'standard'}},backends:{},...patch});
test.beforeEach(t=>{
 t.mock.method(globalThis,'fetch',async path=>{assert.equal(path,'/api/ui-use/v1/state');return new Response(JSON.stringify({featureSetup:{supported:false,reason:'Inert fixture has no install'}}))});
});
for(const purpose of ['both','browser','computer'])for(const provider of ['fixed','local'])for(const scope of ['global','project','local'])test(`U08.decision.${purpose}.${provider}.${scope}.consent-explicit-refused-kept`,async()=>{
 let root,state={view:{},setup:{decisionModels:data()}};const calls=[],entries=new Map(),target=scope==='global'?{kind:'global'}:{kind:'workspace',workspaceId:'inert-workspace'};
 state.setup.configurationTarget=target;
 const send=async(name,args)=>{
  calls.push({name,args});
  if(name==='providers.configureDecisions')return {accepted:false,error:'Fixture save refused'};
  assert.equal(name,'providers.decisionModels');return {accepted:true};
 };
 const render=()=>React.createElement(ConfigurationBoundary,{state,target,act:send},props=>React.createElement(SettingsDraftProvider,{value:{register:(id,value)=>entries.set(id,value),remove:id=>entries.delete(id)}},React.createElement(DecisionModelSettings,{...props,navigate:()=>{}})));
 const id=value=>scope==='global'?value:'workspace-inert-workspace-'+value;
 try{
  await act(async()=>root=create(render()));
  assert.deepEqual(control(root,id('decision-purpose')).findAllByType('option').map(n=>n.props.value),['both','browser','computer']);
  await act(async()=>control(root,id('decision-purpose')).props.onChange({target:{value:purpose}}));
  await act(async()=>control(root,id('decision-mode')).props.onChange({target:{value:'decision'}}));
  await act(async()=>control(root,id('decision-service')).props.onChange({target:{value:provider}}));
  if(provider==='fixed'){
   assert.deepEqual(control(root,id('decision-model')).findAllByType('option').map(n=>n.props.value),['a','b']);
   await act(async()=>control(root,id('decision-model')).props.onChange({target:{value:'b'}}));
  }else{
   await act(async()=>control(root,id('decision-model')).props.onChange({target:{value:'exact/local-id'}}));
   await act(async()=>control(root,id('decision-endpoint')).props.onChange({target:{value:'https://fixture.invalid/decide'}}));
  }
  if(scope!=='global')await act(async()=>control(root,id('decision-scope')).props.onChange({target:{value:scope}}));
  assert.equal(button(root,'Save selection').props.disabled,true,'external-observation consent required');
  const consent=root.root.findByProps({type:'checkbox'});
  await act(async()=>consent.props.onChange({target:{checked:true}}));
  assert.equal(button(root,'Save selection').props.disabled,false);
  await act(async()=>button(root,'Save selection').props.onClick());
  const saved=calls.find(c=>c.name==='providers.configureDecisions');
  assert.deepEqual(saved.args,{purpose,mode:'decision',scope,backend:provider==='fixed'?{provider,model:'b'}:{provider,model:'exact/local-id',endpoint:'https://fixture.invalid/decide'},allowExternalState:true,configurationTarget:target});
  assert.match(text(root.toJSON()),/Fixture save refused/);
  assert.equal(entries.get('decision-models').dirty,true);
  await act(async()=>button(root,'Discard changes').props.onClick());assert.equal(entries.get('decision-models').dirty,false);
  assert.equal(calls.filter(c=>c.name==='providers.configureDecisions').length,1);
 }finally{await act(async()=>root?.unmount())}
});
for(const scenario of ['no-provider','unavailable-saved','loading','error'])test(`U08.decision.${scenario}.standard-available-recovery`,async()=>{
 let root;const calls=[];
 const decision=scenario==='no-provider'?data({catalog:[]}):scenario==='unavailable-saved'?data({selection:{browser:{mode:'decision',backend:'removed'},computer:{mode:'standard'}},backends:{removed:{provider:'missing',model:'old-model'}}}):data();
 const state={setup:{decisionModels:decision,operations:scenario==='loading'?{'providers.decisionModels:':{phase:'working'}}:scenario==='error'?{'providers.decisionModels:':{phase:'error',error:'Catalog unavailable'}}:{}}};
 try{
  await act(async()=>root=create(React.createElement(DecisionModelSettings,{state,act:async(name,args)=>{calls.push({name,args});return {accepted:true}},navigate:()=>{}})));
  if(scenario==='no-provider')assert.equal(control(root,'decision-mode').findAllByType('option').find(n=>n.props.value==='decision').props.disabled,true);
  if(scenario==='unavailable-saved')assert.match(text(root.toJSON()),/Unavailable connection/);
  if(scenario==='loading')assert.match(text(root.toJSON()),/Updating decision model choices/);
  if(scenario==='error'){assert.match(text(root.toJSON()),/Catalog unavailable/);assert.ok(button(root,'Refresh choices'))}
  assert.equal(calls.filter(c=>c.name==='providers.configureDecisions').length,0);
 }finally{await act(async()=>root?.unmount())}
});
test('U08.decision.provider-or-endpoint-change-requires-fresh-consent',async()=>{
 let root;const state={setup:{decisionModels:data()}};const calls=[];
 try{
  await act(async()=>root=create(React.createElement(DecisionModelSettings,{state,act:async(name,args)=>{calls.push({name,args});return {accepted:true}},navigate:()=>{}})));
  await act(async()=>control(root,'decision-mode').props.onChange({target:{value:'decision'}}));
  await act(async()=>control(root,'decision-service').props.onChange({target:{value:'fixed'}}));
  await act(async()=>root.root.findByProps({type:'checkbox'}).props.onChange({target:{checked:true}}));
  await act(async()=>control(root,'decision-service').props.onChange({target:{value:'local'}}));
  assert.equal(root.root.findByProps({type:'checkbox'}).props.checked,false);
  await act(async()=>root.root.findByProps({type:'checkbox'}).props.onChange({target:{checked:true}}));
  await act(async()=>control(root,'decision-endpoint').props.onChange({target:{value:'https://new.invalid'}}));
  assert.equal(root.root.findByProps({type:'checkbox'}).props.checked,false);
  assert.equal(calls.filter(c=>c.name==='providers.configureDecisions').length,0);
 }finally{await act(async()=>root?.unmount())}
});
test('U08.root.external-agent-unknown-change-refuses-discard-and-retains-command',async()=>{
 let root;const calls=[],entries=new Map();
 try{
  await act(async()=>root=create(React.createElement(SettingsDraftProvider,{value:{register:(id,entry)=>entries.set(id,entry),remove:id=>entries.delete(id)}},React.createElement(ExternalAgentSettings,{act:async(name,args,meta)=>{
   calls.push({name,args,meta});
   if(name==='externalAgents.list')return {accepted:true,result:{agents:[]}};
   return {accepted:false,status:403,unconfirmed:true,error:'Fixture unknown acknowledgement'};
  }}))));
  await act(async()=>button(root,'Add external agent').props.onClick());
  await act(async()=>control(root,'external-agent-name').props.onChange({target:{value:'Inert agent'}}));
  await act(async()=>control(root,'external-agent-command').props.onChange({target:{value:'/fixture/agent'}}));
  await act(async()=>button(root,'Save connection').props.onClick());
  assert.ok(button(root,'Check the same change'));
  let discarded;await act(async()=>{discarded=entries.get('external-agents').discard()});
  assert.equal(discarded,false,'root Discard must not erase the only unconfirmed command identity');
  await act(async()=>button(root,'Check the same change').props.onClick());
  const sent=calls.filter(c=>c.name==='externalAgents.save');
  assert.equal(sent.length,2);
  assert.deepEqual(sent[1],sent[0],'readback uses the same exact command and arguments');
 }finally{await act(async()=>root?.unmount())}
});