import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {AIConnections}=await vite.ssrLoadModule('/src/ai-connections.jsx');
const {ConfigurationBoundary}=await vite.ssrLoadModule('/src/configuration-scope.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>vite.close());
const target={kind:'global'};
const provider=(id,enabled=true)=>({id,enabled,module:'provider-openai',sharedCatalogKey:'account:'+id,credentialsConfigured:true,config:{default_model:'inert-model'}});
async function fixture({step='detail',enabled=true,provenance='provider-api'}={}){
 const calls=[];let root;
 const selected=provider('one',enabled),other=provider('two');
 const state={view:{aiConnectionEditor:{step,id:selected.id,module:selected.module}},
  setup:{configurationTarget:target,providersLoadedAt:1,providers:[selected,other],operations:{}},
  modelCatalogs:{[selected.sharedCatalogKey]:{phase:'ready',provenance,models:['inert-model']},
   [other.sharedCatalogKey]:{phase:'ready',provenance:provenance==='configured'?'provider-api':'configured',models:['other-model']}}};
 await act(async()=>{root=create(React.createElement(ConfigurationBoundary,{state,act:async(action,args)=>{calls.push({action,args});return {accepted:false,error:'Inert refused'}}},props=>React.createElement(AIConnections,{...props,navigate:()=>{}})))});
 const button=name=>root.root.findAllByType('button').find(node=>node.children.filter(item=>typeof item==='string').join('')===name);
 return {root,calls,button,close:()=>act(async()=>root.unmount())};
}
test('settings17-ai disabled detail retains selected catalog identity and fences both checks',async()=>{
 const f=await fixture({enabled:false});
 try{
  assert.equal(f.button('Check connection').props.disabled,true);
  assert.equal(f.button('Send test message').props.disabled,true);
  assert.ok(JSON.stringify(f.root.toJSON()).includes('inert-model'),'disabled selected row metadata remains available');
  assert.equal(f.calls.some(call=>['providers.test','providers.testMessage','providers.save'].includes(call.action)),false);
 }finally{await f.close()}
});
test('settings17-ai disabled selection stays excluded from ordinary list and preference',async()=>{
 const f=await fixture({step:'list',enabled:false});
 try{
  const serial=JSON.stringify(f.root.toJSON());
  assert.ok(serial.includes('two'));assert.ok(!serial.includes('one (one)'));
  assert.equal(f.root.root.findAll(node=>node.type==='select'&&node.props.id==='preferred-chat-connection').length,0);
 }finally{await f.close()}
});
for(const provenance of ['configured','provider-api'])test('settings17-ai enabled '+provenance+' detail preserves ordinary testability',async()=>{
 const f=await fixture({provenance});
 try{
  assert.equal(f.button('Check connection').props.disabled,provenance==='configured');
  assert.equal(Boolean(f.button('Send test message').props.disabled),false);
  assert.deepEqual(f.calls.map(call=>call.action),['providers.list','providers.decisionModels','routing.list']);
  if(provenance==='provider-api'){
   await act(async()=>f.button('Check connection').props.onClick());
   assert.deepEqual(f.calls.slice(3),[{action:'providers.test',args:{id:'one',scope:'global',configurationTarget:target}}]);
   assert.ok(JSON.stringify(f.root.toJSON()).includes('Inert refused'));
  }
  await act(async()=>f.button('Send test message').props.onClick());
  assert.deepEqual(f.calls.at(-1),{action:'providers.testMessage',args:{id:'one',scope:'global',configurationTarget:target}});
  assert.equal(f.calls.filter(call=>call.action==='providers.testMessage').length,1);
  const messageTest=f.root.root.findByProps({'data-part':'provider-message-test'});
  assert.deepEqual(messageTest.findByProps({role:'alert'}).children,['Inert refused']);
 }finally{await f.close()}
});
