// Applicable former UI-use controls guarantees on Computers. Typing/URL/native
// capture/install/decision editors are retired; see retired-computer-journeys.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ComputersProvider,ComputersSettings,ComputerPicker,ComputerDialogs,ComputerActivity}=await vite.ssrLoadModule('/src/computers.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;test.after(()=>vite.close());
const text=n=>typeof n==='string'?n:Array.isArray(n)?n.map(text).join(''):(n?.children||[]).map(text).join('');
const button=(root,name)=>root.root.findAllByType('button').find(n=>text(n).trim()===name);
const report=(patch={})=>({sessionId:'chat',devices:[{id:'device',name:'Computer',state:'ready',accessMode:'browser-only',canManage:true}],selected:{deviceId:'device',target:{id:'tab',title:'Draft',kind:'browser'}},activity:{state:'working',canInterrupt:true},...patch});
const children=React.createElement(React.Fragment,null,React.createElement(ComputersSettings),React.createElement(ComputerPicker),React.createElement(ComputerDialogs),React.createElement(ComputerActivity));
async function mount(send){let root;await act(async()=>{root=create(React.createElement(ComputersProvider,{state:{selectedSessionId:'chat'},act:send},children))});return root}
for(const stage of ['response','body-error'])test(`slow Computers list coalesces while ${stage} is pending and recovers`,async t=>{
 t.mock.timers.enable({apis:['setInterval','setTimeout']});let root,reads=0,active=0,max=0;
 const send=async name=>{assert.equal(name,'computers.list');const n=++reads;active++;max=Math.max(max,active);try{return await new Promise((resolve,reject)=>setTimeout(()=>stage==='body-error'&&n===1?reject(Error('Interrupted list response')):resolve({accepted:true,result:report({devices:[{id:'device',name:'Refresh '+n,state:'ready'}]})}),5000))}finally{active--}};
 try{
  root=await mount(send);await act(async()=>button(root,'Computer').props.onClick());
  await act(async()=>t.mock.timers.tick(3000));assert.equal(reads,1);
  await act(async()=>t.mock.timers.tick(2000));
  if(stage==='body-error')assert.match(text(root.toJSON()),/Interrupted list response/);else assert.match(text(root.toJSON()),/Refresh 1/);
  // Successful initial activity starts a fresh three-second poll interval.
  // Advance to that boundary before timing the next five-second response;
  // MockTimers schedules nested timeouts at the current tick, not its old due time.
  await act(async()=>t.mock.timers.tick(3000));assert.equal(reads,2);
  await act(async()=>t.mock.timers.tick(3000));assert.equal(reads,2);
  await act(async()=>t.mock.timers.tick(2000));assert.match(text(root.toJSON()),/Refresh 2/);assert.equal(max,1);
 }finally{await act(async()=>root?.unmount());t.mock.timers.reset()}
});
for(const reason of ['blocked','denied','unknown','HTTP failure'])test(`refused/unconfirmed Computers selection leaves chooser open without fallback: ${reason}`,async()=>{
 const calls=[];let root;
 const send=async(name,args)=>{calls.push({name,args});if(name==='computers.list')return {accepted:true,result:report({selected:null})};return {accepted:false,error:'Synthetic '+reason}};
 try{
  root=await mount(send);await act(async()=>button(root,'Computer').props.onClick());
  await act(async()=>button(root,'ComputerReady · Browser only').props.onClick());
  assert.match(text(root.toJSON()),new RegExp(reason));assert.equal(root.root.findAllByType('dialog').length,1);
  assert.equal(calls.filter(c=>c.name==='computers.select').length,1);
  assert.ok(calls.every(c=>['computers.list','computers.select'].includes(c.name)));
 }finally{await act(async()=>root?.unmount())}
});
test('Interrupt remains independent while preview is pending, and closing view fences its late image',async()=>{
 let release,root,current=report();const calls=[];
 const send=async(name,args)=>{calls.push({name,args});if(name==='computers.list')return {accepted:true,result:current};if(name==='computers.preview')return new Promise(r=>release=r);assert.equal(name,'computers.interrupt');current=report({activity:{state:'interrupted',canInterrupt:false}});return {accepted:true,result:{state:'interrupted'}}};
 try{
  root=await mount(send);await act(async()=>button(root,'View').props.onClick());
  assert.equal(!!button(root,'Interrupt').props.disabled,false);await act(async()=>button(root,'Interrupt').props.onClick());
  await act(async()=>button(root,'Close view').props.onClick());
  await act(async()=>release({accepted:true,result:{image:{mimeType:'image/png',data:'aGVsbG8='}}}));
  assert.equal(root.root.findAllByType('img').length,0);assert.match(text(root.toJSON()),/Interrupted/);
  assert.deepEqual(calls.filter(c=>c.name!=='computers.list').map(c=>c.name),['computers.preview','computers.interrupt']);
 }finally{await act(async()=>root?.unmount())}
});
