// Decision-model editors belong to Reach now. Verify its explicit handoff and
// retain the unrelated external-agent unknown-command protection unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ComputersSettings}=await vite.ssrLoadModule('/src/computers.jsx');
const {ExternalAgentSettings}=await vite.ssrLoadModule('/src/external-agent-settings.jsx');
const {SettingsDraftProvider}=await vite.ssrLoadModule('/src/settings-drafts.jsx');
test.after(()=>vite.close());globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const text=node=>typeof node==='string'?node:Array.isArray(node)?node.map(text).join(''):(node?.children||[]).map(text).join('');
const button=(root,label)=>root.root.findAllByType('button').find(node=>text(node).trim()===label);
const control=(root,id)=>root.root.findAll(node=>['select','input'].includes(node.type)&&node.props.id===id)[0];
for(const outcome of ['refused','ready','handoff'])test(`U08.computers.setup.${outcome}.explicit-no-local-permission-editor`,async()=>{
 const calls=[],storage=new Map(),previousStorage=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');let root;
 const client={historyScope:'u08-installation',hostInstanceId:'u08-host',id:'u08-browser'};
 Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)}});
 try{
  await act(async()=>{root=create(React.createElement(ComputersSettings,{state:{client},act:async(name,args,options)=>{
   calls.push({name,args});if(name==='computers.list')return {accepted:true,result:{sessionId:null,devices:[]}};
   assert.equal(name,'computers.connect');
   assert.deepEqual(args,{});assert.equal(options.propagateError,true);
   assert.match(options.id,/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
   assert.deepEqual(JSON.parse(storage.get('amplifier.computers.pending.v1:'+client.historyScope)),{
    version:1,id:options.id,account:client.historyScope,host:client.hostInstanceId,client:client.id,sessionId:null,deviceId:null,
   },'the exact connection identity is saved before dispatch');
   const result=outcome==='refused'?{ready:false,error:{message:'Fixture connection refused'}}:outcome==='ready'?{ready:true}:{ready:false,url:'https://reach.invalid/setup',reason:'Choose access in Amplifier Reach.'};
   return {accepted:true,result:{...result,request:{id:options.id,state:'completed'}}};
  }}))});
  assert.deepEqual(calls,[{name:'computers.list',args:{}}]);
  await act(async()=>button(root,'Connect a computer').props.onClick());assert.equal(calls.length,1);
  assert.equal(root.root.findAllByType('select').length,0);assert.equal(root.root.findAllByType('input').length,0);
  assert.equal(button(root,'Connect with Amplifier Reach').props.disabled,false);
  await act(async()=>button(root,'Connect with Amplifier Reach').props.onClick());
  assert.equal(calls.filter(c=>c.name==='computers.connect').length,1);
  assert.equal(storage.size,0,'the matching completed result releases its saved request');
  assert.equal(root.root.findAllByType('select').length,0);assert.equal(root.root.findAllByType('input').length,0);
  if(outcome==='refused'){assert.match(text(root.toJSON()),/Fixture connection refused/);assert.equal(root.root.findAllByType('a').length,0)}
  if(outcome==='ready')assert.equal(root.root.findAllByType('dialog').length,0);
  if(outcome==='handoff'){
   const link=root.root.findByType('a');assert.equal(link.props.href,'https://reach.invalid/setup');
   assert.equal(link.props.target,'_blank');assert.equal(link.props.rel,'noopener noreferrer');
   assert.match(text(root.toJSON()),/Choose access in Amplifier Reach/);
  }
  assert.ok(calls.every(c=>['computers.list','computers.connect'].includes(c.name)));
 }finally{
  try{await act(async()=>root?.unmount())}finally{
   if(previousStorage)Object.defineProperty(globalThis,'sessionStorage',previousStorage);else delete globalThis.sessionStorage;
  }
 }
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
