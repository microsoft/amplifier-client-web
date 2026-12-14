import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {SettingsExperience}=await vite.ssrLoadModule('/src/settings-experience.jsx');
const {searchSettings}=await vite.ssrLoadModule('/src/settings-navigation.js');
test.after(()=>vite.close());
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const text=node=>typeof node==='string'?node:(node.children||[]).map(text).join('');

test('remote-sign-in settings page is hidden unless state.client.passwordSignIn is true',async t=>{
 const prior={window:globalThis.window,document:globalThis.document,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame};
 globalThis.window=Object.assign(new EventTarget(),{matchMedia:()=>({matches:false})});
 globalThis.document=Object.assign(new EventTarget(),{getElementById:()=>null});
 globalThis.requestAnimationFrame=()=>1;globalThis.cancelAnimationFrame=()=>{};
 t.after(()=>{
  for(const [k,v] of Object.entries(prior)){
   if(v===undefined)delete globalThis[k];else globalThis[k]=v;
  }
 });
 const baseState={
  client:{hostInstanceId:'host-1',historyScope:'acct-1'},
  view:{panel:'settings',settingsExpanded:['computers']},
  setup:{providers:[]},
  computers:{items:[]},
 };
 const actFn=async()=>({accepted:true});
 let root;
 try{
  await act(async()=>{root=create(React.createElement(SettingsExperience,{state:baseState,act:actFn,dispatch:actFn,open:true}))});
  assert.equal(root.root.findAllByProps({'data-settings-destination':'remote-sign-in'}).length,0);
  const enabledState={...baseState,client:{...baseState.client,passwordSignIn:true}};
  await act(async()=>{root.update(React.createElement(SettingsExperience,{state:enabledState,act:actFn,dispatch:actFn,open:true}))});
  assert.equal(root.root.findAllByProps({'data-settings-destination':'remote-sign-in'}).length,1);
  const onPageState={...enabledState,view:{panel:'settings',settingsExpanded:['remote-sign-in']}};
  await act(async()=>{root.update(React.createElement(SettingsExperience,{state:onPageState,act:actFn,dispatch:actFn,open:true}))});
  const link=root.root.findByProps({href:'/connect/sign-in'});
  assert.equal(link.props.target,'_blank');
  assert.match(text(link),/Set or change the password/);
  const revokedState={...baseState,client:{...baseState.client,passwordSignIn:false},view:{panel:'settings',settingsExpanded:['remote-sign-in']}};
  await act(async()=>{root.update(React.createElement(SettingsExperience,{state:revokedState,act:actFn,dispatch:actFn,open:true}))});
  assert.equal(root.root.findAllByProps({href:'/connect/sign-in'}).length,0);
 }finally{await act(async()=>root?.unmount())}
});

test('remote-sign-in appears in catalog search only when offered in sections and exposes semantic sign-in-password control ID',async()=>{
 const {settingsCatalog}=await vite.ssrLoadModule('/src/settings-catalog.js');
 const computers=settingsCatalog.categories.find(c=>c.id==='computers');
 const page=computers.pages.find(p=>p.id==='remote-sign-in');
 assert.equal(page.sections[0].controls[0].id,'sign-in-password');
 assert.ok(searchSettings('password').some(row=>row.page==='remote-sign-in'));
 assert.equal(searchSettings('password',[{id:'computers',title:'Computers & connections',pages:[['computers','Computers']]}]).length,0);
});
