import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import React,{act as renderAct} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {createSettingsActionQueue} from '../src/settings-action-queue.js';
import {searchSettings} from '../src/settings-navigation.js';

const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {focusedChatPreference,supportsFocusedChatPreference,useFocusedChatPreference,FocusedChatSettings}=await server.ssrLoadModule('/src/focused-chat-preference.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
globalThis.localStorage={getItem(){throw Error('Browser storage must not be read')},setItem(){throw Error('Browser storage must not be written')}};
globalThis.sessionStorage=globalThis.localStorage;
test.after(()=>server.close());

const frame=()=>({client:{hostInstanceId:'host',historyScope:'a'.repeat(64)},settings:{focusOnMyChats:false,focusOnMyChatsRevision:0}});
const receipt=(value=true,revision=1)=>({accepted:true,result:{scope:'installation-owner',settings:{focusOnMyChats:value,focusOnMyChatsRevision:revision}}});
async function mount(state,action){
 let root,choice;const calls=[];
 const act=async(name,args,meta)=>{calls.push({name,args});return action(name,args,meta)};
 function Probe(){choice=useFocusedChatPreference(state,act);return null}
 const render=()=>renderAct(async()=>{if(root)root.update(React.createElement(Probe));else root=create(React.createElement(Probe))});
 await render();
 return {calls,get enabled(){return choice[0]},get error(){return choice[2]},get busy(){return choice[3]},set:next=>choice[1](next),render,close:()=>renderAct(async()=>root.unmount())};
}

test('only a canonical boolean enables focus; absent settings remain off without migrating browser storage',()=>{
 for(const state of [undefined,{}, {settings:{}},{settings:{focusOnMyChats:'true'}},{settings:{focusOnMyChats:false}}])assert.equal(focusedChatPreference(state),false);
 assert.equal(focusedChatPreference({settings:{focusOnMyChats:true}}),true);
});

test('capability requires a published boolean and a nonnegative integer revision',async()=>{
 for(const settings of [undefined,{}, {focusOnMyChats:false},{focusOnMyChatsRevision:0},{focusOnMyChats:'true',focusOnMyChatsRevision:0},{focusOnMyChats:false,focusOnMyChatsRevision:-1},{focusOnMyChats:false,focusOnMyChatsRevision:0.5},{focusOnMyChats:false,focusOnMyChatsRevision:'0'}]){
  const state={...frame(),settings};assert.equal(supportsFocusedChatPreference(state),false);
  const h=await mount(state,async()=>receipt());
  try{await renderAct(async()=>assert.equal(await h.set(true),false));assert.deepEqual(h.calls,[])}finally{await h.close()}
 }
 assert.equal(supportsFocusedChatPreference(frame()),true);
 const state=frame();delete state.client;
 const h=await mount(state,async()=>receipt());
 try{await renderAct(async()=>assert.equal(await h.set(true),false));assert.deepEqual(h.calls,[])}finally{await h.close()}
});

test('one exact CAS field is submitted alone; only published state paints the saved choice',async()=>{
 const state=frame(),h=await mount(state,async()=>receipt());
 try{
  await renderAct(async()=>assert.equal(await h.set(true),true));
  assert.equal(h.enabled,false);assert.equal(h.error,'');
  assert.deepEqual(h.calls,[{name:'settings.update',args:{patch:{focusOnMyChats:true},expectedFocusOnMyChatsRevision:0}}]);
  state.settings={focusOnMyChats:true,focusOnMyChatsRevision:1};await h.render();assert.equal(h.enabled,true);
  state.settings={focusOnMyChats:false,focusOnMyChatsRevision:2};await h.render();assert.equal(h.enabled,false);
 }finally{await h.close()}
});

test('a remounted client reads published On and turns it Off with the displayed revision',async()=>{
 const state={...frame(),settings:{focusOnMyChats:true,focusOnMyChatsRevision:7}},h=await mount(state,async()=>receipt(false,8));
 try{
  assert.equal(h.enabled,true);assert.deepEqual(h.calls,[]);
  await renderAct(async()=>assert.equal(await h.set(false),true));
  assert.equal(h.enabled,true);
  assert.deepEqual(h.calls,[{name:'settings.update',args:{patch:{focusOnMyChats:false},expectedFocusOnMyChatsRevision:7}}]);
  state.settings={focusOnMyChats:false,focusOnMyChatsRevision:8};await h.render();assert.equal(h.enabled,false);
 }finally{await h.close()}
 const reloaded=await mount(state,async()=>{throw Error('Mount must not save')});
 try{assert.equal(reloaded.enabled,false);assert.deepEqual(reloaded.calls,[])}finally{await reloaded.close()}
});

test('rejected, uncertain, malformed, wrong-scope and stale receipts never retry or paint a local choice',async()=>{
 for(const outcome of [
  ()=>({accepted:false}),
  ()=>{throw Error('Connection lost. Review the saved setting.')},
  ()=>{throw Error('Settings changed elsewhere. Review the saved setting.')},
  ()=>({accepted:true}),
  ()=>({...receipt(),result:{...receipt().result,scope:'browser'}}),
  ()=>receipt(false),
  ()=>receipt(true,0),
  ()=>receipt(true,-1),
  ()=>receipt(true,1.5),
  ()=>receipt(true,'1'),
 ]){
  const state=frame(),h=await mount(state,async()=>outcome());
  try{
   await renderAct(async()=>assert.equal(await h.set(true),false));
   assert.equal(h.enabled,false);assert.ok(h.error);assert.equal(h.busy,false);
   await h.render();assert.equal(h.calls.length,1);
  }finally{await h.close()}
 }
});

test('a delayed ACK cannot override newer published Off and repeated gestures submit once',async()=>{
 let release;const state=frame(),h=await mount(state,()=>new Promise(resolve=>release=resolve));
 try{
  let pending;await renderAct(async()=>{pending=h.set(true);assert.equal(await h.set(true),false)});
  assert.equal(h.busy,true);assert.equal(h.calls.length,1);
  state.settings={focusOnMyChats:false,focusOnMyChatsRevision:2};await h.render();
  await renderAct(async()=>{release(receipt());assert.equal(await pending,false)});
  assert.equal(h.enabled,false);assert.equal(h.error,'');assert.equal(h.busy,false);assert.equal(h.calls.length,1);
 }finally{await h.close()}
});

test('a delayed failure does not restore obsolete feedback after a newer published setting',async()=>{
 let reject;const state=frame(),h=await mount(state,()=>new Promise((resolve,fail)=>reject=fail));
 try{
  let pending;await renderAct(async()=>{pending=h.set(true)});
  state.settings={focusOnMyChats:true,focusOnMyChatsRevision:1};await h.render();
  await renderAct(async()=>{reject(Error('Old failure'));assert.equal(await pending,false)});
  assert.equal(h.enabled,true);assert.equal(h.error,'');
 }finally{await h.close()}
});

test('owner or host A-B-A changes and capability loss invalidate held results',async()=>{
 for(const field of ['historyScope','hostInstanceId','capability']){
  let release;const state=frame(),h=await mount(state,()=>new Promise(resolve=>release=resolve));
  try{
   let pending;await renderAct(async()=>{pending=h.set(true)});
   if(field==='capability')state.settings={};else state.client={...state.client,[field]:'other'};
   await h.render();state.client=frame().client;state.settings=frame().settings;await h.render();
   await renderAct(async()=>{release(receipt());assert.equal(await pending,false)});
   assert.equal(h.enabled,false);assert.equal(h.error,'');
  }finally{await h.close()}
 }
});

test('queued settings transport is fenced after an owner change, including A-B-A',async()=>{
 for(const returnToA of [false,true]){
  let release;const queue={current:new Promise(resolve=>release=resolve)},enqueue=createSettingsActionQueue(),state=frame(),writes=[];
  const h=await mount(state,(name,args,meta)=>enqueue(queue,async()=>{
   if(!meta.suggestionIsCurrent())return {accepted:false};
   writes.push({name,args});return receipt();
  }));
  try{
   let pending;await renderAct(async()=>{pending=h.set(true)});
   state.client={...state.client,historyScope:'b'.repeat(64)};await h.render();
   if(returnToA){state.client=frame().client;await h.render()}
   await renderAct(async()=>{release();assert.equal(await pending,false)});
   assert.deepEqual(writes,[]);
  }finally{await h.close()}
 }
});

test('errors clear on a fresh explicit attempt or newer publication, never an automatic write',async()=>{
 let fail=true;const state=frame(),h=await mount(state,async()=>{if(fail)throw Error('Could not save');return receipt()});
 try{
  await renderAct(async()=>await h.set(true));assert.ok(h.error);assert.equal(h.calls.length,1);
  fail=false;await renderAct(async()=>await h.set(true));assert.equal(h.error,'');assert.equal(h.calls.length,2);
  fail=true;await renderAct(async()=>await h.set(true));assert.ok(h.error);
  state.settings={focusOnMyChats:true,focusOnMyChatsRevision:1};await h.render();
  assert.equal(h.error,'');assert.equal(h.calls.length,3);
 }finally{await h.close()}
});

test('unmount invalidates an outstanding receipt without another write',async()=>{
 let release;const h=await mount(frame(),()=>new Promise(resolve=>release=resolve));
 let pending;await renderAct(async()=>{pending=h.set(true)});await h.close();
 release(receipt());assert.equal(await pending,false);assert.equal(h.calls.length,1);
});

test('checkbox is labelled, explained, owner-scoped and disabled on unsupported hosts',async()=>{
 const state=frame(),calls=[];let root;
 const render=()=>renderAct(async()=>{
  const element=React.createElement(FocusedChatSettings,{state,act:async(name,args)=>{calls.push({name,args});return receipt()}});
  if(root)root.update(element);else root=create(element);
 });
 await render();
 try{
  let input=root.root.findByType('input');
  assert.equal(input.props.type,'checkbox');assert.equal(input.props.checked,false);assert.equal(input.props.disabled,false);
  const label=root.root.findByType('label');assert.equal(label.props.htmlFor,input.props.id);assert.deepEqual(label.children,['Focus on my chats']);
  const text=JSON.stringify(root.toJSON());
  assert.match(text,/Keep delegated threads under their originating conversation\. Search and All still find them\./);
  assert.match(text,/installation owner/);assert.match(text,/Off by default/);
  assert.equal(input.props['aria-describedby'].split(' ').every(id=>root.root.findAll(node=>node.props.id===id).length===1),true);
  await renderAct(async()=>await input.props.onChange({target:{checked:true}}));
  assert.equal(root.root.findByType('input').props.checked,false);assert.equal(calls.length,1);
  state.settings={focusOnMyChats:true,focusOnMyChatsRevision:1};await render();assert.equal(root.root.findByType('input').props.checked,true);
  state.settings={};await render();input=root.root.findByType('input');assert.equal(input.props.disabled,true);
  assert.match(JSON.stringify(root.toJSON()),/unavailable on this connection/);
 }finally{await renderAct(async()=>root.unmount())}
});

test('Chat & input owns the control independently of suggestions and is searchable by familiar terms',()=>{
 for(const query of ['focus','threads','my chats','focus on my chats'])assert.ok(searchSettings(query).some(row=>row.page==='chat-input'),query);
 const source=readFileSync(new URL('../src/settings-experience.jsx',import.meta.url),'utf8');
 assert.match(source,/page==='chat-input'.*<FocusedChatSettings state=\{state\} act=\{dispatch\|\|act\}\/>/);
 assert.doesNotMatch(source,/suggestionEditor\(FocusedChatSettings\)/);
});