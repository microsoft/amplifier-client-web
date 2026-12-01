// Mount the real Settings router and Storage/Repair pages. This peer accepts
// only supported read actions; an unsupported call is an error, never mocked
// into a successful optimizer response. No effectful controls are activated.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {readFile} from 'node:fs/promises';
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {SettingsExperience}=await vite.ssrLoadModule('/src/settings-experience.jsx');
test.after(()=>vite.close());globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const text=node=>typeof node==='string'?node:(node.children||[]).map(text).join('');
const storagePolicy={revision:1,enabled:false,keepDays:14,maxUnusedBytes:0,workspaceArchiveKeepDays:null,operationOutputKeepDays:null};
const inertOptimizerReceipt='{"pending":{"id":"retained-unknown","action":"maintenance.optimize.apply","args":{"operationId":"future-retained"}}}';

test('mounted Repair → Storage → other page → back uses supported reads only and keeps ordinary controls',async t=>{
 const prior={window:globalThis.window,document:globalThis.document,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame,sessionStorage:Object.getOwnPropertyDescriptor(globalThis,'sessionStorage')};
 globalThis.window=Object.assign(new EventTarget(),{matchMedia:()=>({matches:false})});
 globalThis.document=Object.assign(new EventTarget(),{getElementById:()=>null});
 globalThis.requestAnimationFrame=()=>1;globalThis.cancelAnimationFrame=()=>{};
 const saved=new Map([['amplifier-optimize-storage-v1:fixture-host',inertOptimizerReceipt]]);
 const accesses=[];
 Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{
  getItem:key=>{accesses.push(['read',key]);return saved.get(key)||null},
  setItem:(key,value)=>{accesses.push(['write',key]);saved.set(key,value)},
  removeItem:key=>{accesses.push(['remove',key]);saved.delete(key)},
 }});
 t.after(()=>{
  for(const [key,value] of Object.entries(prior)){
   if(key==='sessionStorage'){if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key]}
   else if(value===undefined)delete globalThis[key];else globalThis[key]=value;
  }
 });
 const calls=[];
 let root,state={client:{hostInstanceId:'fixture-host',historyScope:'fixture-account'},view:{panel:'settings',settingsExpanded:['repair']},setup:{providers:[]},maintenance:{installationRepair:{operation:null}}};
 const dispatch=async(name,args={})=>{
  calls.push({name,args});
  if(name==='view.update'){state={...state,view:{...state.view,...args.patch}};return {accepted:true}}
  if(name==='maintenance.installationRepairStatus')return {accepted:true,result:{operation:null}};
  if(name==='storage.cleanup.read')return {accepted:true,result:{policy:storagePolicy}};
  if(name==='storage.inspect')return {accepted:true,result:{bytes:0,rows:[],description:'Fixture measured storage'}};
  throw Error('Unknown action: '+name);
 };
 const render=()=>React.createElement(SettingsExperience,{state,act:dispatch,dispatch,open:true});
 const route=async page=>{
  state={...state,view:{...state.view,settingsExpanded:[page]}};
  await act(async()=>root.update(render()));
 };
 try{
  await act(async()=>root=create(render()));
  for(const label of ['Create full backup','Repair runtime','Preview installation repair','Check repair status'])assert.ok(root.root.findAllByType('button').some(node=>text(node)===label),label);
  await route('storage');
  assert.ok(root.root.findAllByType('button').some(node=>text(node)==='Refresh storage'));
  assert.ok(root.root.findAllByType('button').some(node=>text(node)==='Save cleanup settings'));
  assert.ok(root.root.findAllByType('button').some(node=>text(node)==='Review unused copies'));
  await route('privacy');await route('repair');await route('storage');await route('repair');
  assert.ok(!calls.some(call=>call.name.startsWith('maintenance.optimize.')),'no unsupported optimizer read or mutation is dispatched');
  assert.doesNotMatch(JSON.stringify(root.toJSON()),/Unknown action|Manual diagnostic expiry|Optimize saved session storage/);
  assert.ok(calls.some(call=>call.name==='storage.inspect'));
  assert.ok(calls.some(call=>call.name==='storage.cleanup.read'));
  assert.ok(calls.some(call=>call.name==='maintenance.installationRepairStatus'));
  assert.ok(calls.every(call=>['view.update','storage.inspect','storage.cleanup.read','maintenance.installationRepairStatus'].includes(call.name)));
  assert.equal(saved.get('amplifier-optimize-storage-v1:fixture-host'),inertOptimizerReceipt,'historical browser recovery data is untouched');
  assert.ok(accesses.every(([,key])=>!key.startsWith('amplifier-optimize-storage-v1')),'removed code never even reads inert optimizer receipts');
  await route('reset');
  assert.ok(root.root.findAllByType('button').some(node=>text(node)==='Preview selected reset'),'separate explicit reset stays available');
 }finally{await act(async()=>root?.unmount())}
});

test('supported Settings source retains storage, capture and repair ownership without optimizer imports',async()=>{
 const source=await readFile(new URL('../src/settings-experience.jsx',import.meta.url),'utf8');
 assert.doesNotMatch(source,/OptimizeStorage|optimize-storage|optimizePage|optimizeVisible/);
 for(const component of ['StorageSettings','MaintenanceSettings','ProviderSettings'])assert.match(source,new RegExp(component));
 const diagnostics=await readFile(new URL('../src/diagnostics.jsx',import.meta.url),'utf8');
 assert.match(diagnostics,/Record provider requests and responses for troubleshooting/);
 assert.match(diagnostics,/fingerprint instead of image data/);
});