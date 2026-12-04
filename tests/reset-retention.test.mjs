import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {MaintenanceSettings}=await server.ssrLoadModule('/src/maintenance.jsx');
const {SettingsPageContext}=await server.ssrLoadModule('/src/settings-ui.jsx');
test.after(()=>server.close());
globalThis.IS_REACT_ACT_ENVIRONMENT=true;

test('Consumer reset has a fixed preference scope and recovery cleanup never repeats Reset',async t=>{
 const previous=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage'),storage=new Map();
 // This cleanup case has no unresolved Start fresh request in browser storage.
 Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)}});
 t.after(()=>{if(previous)Object.defineProperty(globalThis,'sessionStorage',previous);else delete globalThis.sessionStorage});
 const calls=[],state={sessions:[],view:{},maintenance:{resetOperationId:'fixture',
  retained:'/fixture/backups/reset-fixture',detail:'Reset succeeded; older-backup cleanup incomplete.',
  resetRetention:{cleanupComplete:false,errors:['Fixture access denied']}}};
 let renderer;
 await act(()=>{renderer=create(React.createElement(SettingsPageContext.Provider,{value:'reset'},
  React.createElement(MaintenanceSettings,{state,act:async(...args)=>calls.push(args)})))});
 try{
  const text=JSON.stringify(renderer.toJSON());
  assert.match(text,/Global appearance, suggested messages, and notification presentation/);
  assert.doesNotMatch(text,/Reset app configuration and credentials|Remove saved conversations|Type RESET|clean start/);
  assert.match(text,/Cleaning them up does not repeat Reset/);
  const retry=renderer.root.findByProps({'data-action':'maintenance.resetCleanup'});
  await act(()=>retry.props.onClick());
  assert.deepEqual(calls,[['maintenance.resetCleanup']]);
  state.actionStatus={'maintenance.resetCleanup':{phase:'working'}};
  await act(()=>renderer.update(React.createElement(SettingsPageContext.Provider,{value:'reset'},
   React.createElement(MaintenanceSettings,{state,act:async(...args)=>calls.push(args)}))));
  assert.equal(renderer.root.findByProps({'data-action':'maintenance.resetCleanup'}).props.disabled,true);
  assert.equal(storage.size,0);
 }finally{await act(()=>renderer.unmount())}
});
