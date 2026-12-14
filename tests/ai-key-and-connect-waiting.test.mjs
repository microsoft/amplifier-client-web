import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {updateOverview} from '../src/update-overview.js';

const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {keyFieldAutoComplete}=await vite.ssrLoadModule('/src/ai-connections-data.js');
const {SetupJourney}=await vite.ssrLoadModule('/src/setup-journey.jsx');
const {UpdateSettings}=await vite.ssrLoadModule('/src/updates.jsx');
const {UpdateDiagnostics}=await vite.ssrLoadModule('/src/update-diagnostics.jsx');
test.after(()=>vite.close());
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const text=node=>typeof node==='string'?node:(node.children||[]).map(text).join('');

test('API key password inputs use one-time-code autocomplete so browsers do not offer to save them as passwords',async()=>{
 assert.equal(keyFieldAutoComplete,'one-time-code');
 for(const file of ['src/ai-connections.jsx','src/setup.jsx','src/settings-personal.jsx']){
  const source=await readFile(new URL(`../${file}`,import.meta.url),'utf8');
  assert.match(source,/autoComplete=\{keyFieldAutoComplete\}/,`${file} should use keyFieldAutoComplete`);
 }
});

test('updateOverview suppresses installable and processing and exposes connect when host reports action=connect',()=>{
 const overview=updateOverview({
  application:{current:'0.143.0',status:'current'},
  items:[{id:'bundle',kind:'component',status:'update'}],
  currentStatus:{status:'waiting',action:'connect',title:'Waiting for an AI connection',detail:'Connect an AI service before updating components.'},
 });
 assert.equal(overview.connect,true);
 assert.equal(overview.installable,false);
 assert.equal(overview.processing,false);
});

test('UpdateSettings offers Set up an AI connection without spinner or busy state when action=connect',async()=>{
 const calls=[];
 const state={
  updates:{
   application:{current:'0.143.0',status:'current'},
   items:[{id:'bundle',kind:'component',status:'update'}],
   currentStatus:{status:'waiting',action:'connect',title:'Waiting for an AI connection',detail:'Connect an AI service first.'},
  },
  settings:{updates:{channel:'recommended',autoCheck:true,autoInstall:true}},
  attention:{items:[]},
 };
 let root;
 try{
  await act(async()=>{root=create(React.createElement(UpdateSettings,{state,act:async(name,args)=>{calls.push({name,args});return {accepted:true}},navigate:page=>calls.push({navigate:page})}))});
  const buttons=root.root.findAllByType('button').map(b=>text(b).trim());
  assert.ok(buttons.some(label=>label.includes('Set up an AI connection')));
  assert.ok(!buttons.some(label=>label.includes('Update Amplifier')));
  assert.equal(root.root.findAllByProps({className:'a-progress-spinner'}).length,0);
  const region=root.root.findByProps({'data-part':'updates'});
  assert.notEqual(region.props['aria-busy'],true);
  const connectBtn=root.root.findByProps({'data-settings-destination':'ai-connections'});
  await act(async()=>connectBtn.props.onClick());
  assert.deepEqual(calls,[{navigate:'ai-connections'}]);
 }finally{await act(async()=>root?.unmount())}
});

test('SetupJourney stops showing a spinner while waiting for an AI connection',async()=>{
 const state={
  view:{setupJourney:'welcome'},
  setup:{providers:[]},
  updates:{
   initialPreparation:true,
   sequence:{stage:'application'},
   currentStatus:{status:'waiting',action:'connect',title:'Waiting for an AI connection',detail:'Connect an AI service.'},
  },
 };
 let root;
 try{
  await act(async()=>{root=create(React.createElement(SetupJourney,{state,act:async()=>({accepted:true}),dispatch:async()=>({accepted:true})}))});
  const rendered=text(root.toJSON());
  assert.match(rendered,/Amplifier can update its components after you connect an AI service\./);
  assert.equal(root.root.findAllByProps({className:'a-progress-spinner'}).length,0);
 }finally{await act(async()=>root?.unmount())}
});

test('UpdateDiagnostics renders recovery guidance for ai-connection-needed and incomplete-conversation-profile',async()=>{
 for(const [reason,expected] of [
  ['ai-connection-needed',/Set up an AI connection in Settings/],
  ['incomplete-conversation-profile',/Choose another profile in Bundles & modules/],
 ]){
  let root;
  try{
   const state={updates:{diagnostics:{attemptId:'a1',events:[{id:'1',attemptId:'a1',at:1700000000,phase:'ecosystem-probe',status:'failed',reason}]}}};
   await act(async()=>{root=create(React.createElement(UpdateDiagnostics,{state,act:async()=>({accepted:true})}))});
   const toggle=root.root.findByProps({className:'a-link a-update-diagnostics-toggle'});
   await act(async()=>toggle.props.onClick());
   assert.match(text(root.toJSON()),expected);
  }finally{await act(async()=>root?.unmount())}
 }
});
