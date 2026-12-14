import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ModelControl}=await vite.ssrLoadModule('/src/chat-controls.jsx');
test.after(()=>vite.close());
globalThis.IS_REACT_ACT_ENVIRONMENT=true;

test('draft ModelControl re-requests discovery when state.client.hostInstanceId changes after a host restart',async()=>{
 const calls=[];
 const actFn=async(name,args)=>{calls.push({name,args});return {accepted:true}};
 const base={
  settings:{workspace:'/ws'},
  view:{newSessionDraft:{workspace:'/ws'}},
  setup:{providersRequestedWorkspace:'/ws',providers:[]},
  draftDefaults:{'|/ws|':{phase:'unloaded'}},
  modelCatalogs:{},
 };
 let root;
 try{
  await act(async()=>{root=create(React.createElement(ModelControl,{state:{...base,client:{hostInstanceId:'host-1'}},session:null,act:actFn,working:false}))});
  await new Promise(r=>setTimeout(r,320));
  const firstCount=calls.filter(c=>c.name==='configuration.defaults').length;
  assert.ok(firstCount>=1,'initial defaults request should run');
  await act(async()=>{root.update(React.createElement(ModelControl,{state:{...base,client:{hostInstanceId:'host-2'}},session:null,act:actFn,working:false}))});
  await new Promise(r=>setTimeout(r,320));
  const secondCount=calls.filter(c=>c.name==='configuration.defaults').length;
  assert.ok(secondCount>firstCount,'hostInstanceId change should trigger a fresh defaults request');
 }finally{await act(async()=>root?.unmount())}
});
