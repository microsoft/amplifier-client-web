import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useEffect,useState} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const id='a'.repeat(32),scope='1'.repeat(64),otherScope='2'.repeat(64);
const memory=()=>{const values=new Map();return {values,getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)}};
const defer=()=>{let resolve;const promise=new Promise(done=>{resolve=done});return {promise,resolve}};
async function fixture(run){
 const names=['window','location','document','sessionStorage','localStorage','fetch','IS_REACT_ACT_ENVIRONMENT'],before=Object.fromEntries(names.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
 const events={addEventListener:()=>{},removeEventListener:()=>{}},document={...events,hidden:false};
 const persistent=memory(),session=memory(),location={origin:'https://amplifier.example',reload:()=>{}},browser={...events,location,amplifierView:{version:1,id,origin:location.origin}};browser.top=browser;
 for(const [name,value] of Object.entries({window:browser,location,document,sessionStorage:session,localStorage:persistent,IS_REACT_ACT_ENVIRONMENT:true}))Object.defineProperty(globalThis,name,{configurable:true,writable:true,value});
 const key=(scope,name)=>JSON.stringify(['amplifier.view.v1',id,scope,name]);
 persistent.setItem(JSON.stringify(['amplifier.view.v1',id,'binding']),JSON.stringify({clientId:'previous',historyScope:scope}));
 persistent.setItem(key(scope,'amplifier.pendingDrafts.v1'),JSON.stringify({owner:'previous',rows:[{sessionId:'chat',text:'unsent text',revision:'one'}]}));
 persistent.setItem(key(scope,'amplifier.messageOutbox.v1'),JSON.stringify([{id:'input',commandId:'original-request',sessionId:'chat',text:'uncertain',attachmentIds:[],status:'sending',scope}]));
 const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 let tree;
 try{
  const {NativeViewEntry}=await server.ssrLoadModule('/src/native-view-entry.jsx'),api=await server.ssrLoadModule('/src/api.js');
  const {viewStorage,viewStorageOwner}=await server.ssrLoadModule('/src/view-storage.js');
  const {useAppReload}=await server.ssrLoadModule('/src/app-reload.jsx');
  const {readOutbox}=await server.ssrLoadModule('/src/message-outbox.jsx');
  let mounts=0,entries,preparations=0,localBlock=null;
  function Child(){
   mounts++;const [saved]=useState(()=>readOutbox(viewStorage));entries=saved;
   useEffect(()=>()=>{try{viewStorage.setItem('reading position','last local position')}catch{}},[]);
   useAppReload({client:null,blocked:'',canvasWorkspace:null,restartBlocked:()=>localBlock,
    prepare:()=>assert.fail('Native restart must not need the reload network request'),
    prepareRestart:()=>{preparations++;if(!api.draftJournal.flush())throw Error('Unavailable storage')}});
   return React.createElement('div',{'data-ready':true});
  }
  await run({api,browser,persistent,key,viewStorage,viewStorageOwner,get mounts(){return mounts},get entries(){return entries},get preparations(){return preparations},
   block:reason=>{localBlock=reason},
   async mount(){await act(async()=>{tree=create(React.createElement(NativeViewEntry,{fallback:props=>React.createElement('div',{'data-fallback':true,'data-sign-in':props.authenticationRequired},props.error)},React.createElement(Child)))})},
   get tree(){return tree},
  });
 }finally{
  if(tree)await act(async()=>tree.unmount());await server.close();
  for(const name of names){if(before[name])Object.defineProperty(globalThis,name,before[name]);else delete globalThis[name]}
 }
}
test('native private readers wait for scoped attach; original uncertain input is recovered without replay',()=>fixture(async f=>{
 const gate=defer(),calls=[];
 globalThis.fetch=async(path,options)=>{
  const body=JSON.parse(options.body);calls.push({path,body});
  if(path==='/api/clients/attach'){await gate.promise;return new Response(JSON.stringify({clientId:body.clientId,resumedClientId:'previous',historyScope:scope,hostInstanceId:'host'}),{headers:{'X-Amplifier-History-Scope':scope}})}
  return new Response('{"accepted":true}',{headers:{'X-Amplifier-History-Scope':scope}});
 };
 await f.mount();assert.equal(f.mounts,0);assert.deepEqual(calls[0].body,{clientId:f.api.clientId,resumeClientId:'previous',resumeHistoryScope:scope,kind:'web',protocolVersion:1});
 const requestId='1'.repeat(32);
 assert.equal((await f.browser.amplifierViewLifecycle.prepareRestart(requestId)).ready,true,'An empty connecting page has no local work to lose');
 f.browser.amplifierViewLifecycle.cancelRestart(requestId);
 await act(async()=>{gate.resolve();await f.api.attachClient()});
 assert.equal(f.mounts,1);assert.equal(f.entries[0].commandId,'original-request');assert.equal(f.entries[0].status,'unknown');
 assert.deepEqual(calls.slice(1).map(row=>row.body.action),['view.update']);assert.equal(f.viewStorageOwner.ready(),true);
}));
test('a new sign-in receives a fresh private view and leaves old recovery data inert',()=>fixture(async f=>{
 const calls=[];globalThis.fetch=async(path,options)=>{calls.push(path);return new Response(JSON.stringify({clientId:JSON.parse(options.body).clientId,resumedClientId:null,historyScope:otherScope,hostInstanceId:'host'}),{headers:{'X-Amplifier-History-Scope':otherScope}})};
 await f.mount();assert.equal(f.mounts,1);assert.deepEqual(f.entries,[]);assert.deepEqual(calls,['/api/clients/attach']);
 assert.equal(JSON.parse(f.persistent.getItem(f.key(scope,'amplifier.pendingDrafts.v1'))).rows[0].text,'unsent text');
}));
test('authentication expiry retires mounted private readers before another sign-in',()=>fixture(async f=>{
 globalThis.fetch=async(path,options)=>new Response(JSON.stringify(path==='/api/clients/attach'?{clientId:JSON.parse(options.body).clientId,resumedClientId:null,historyScope:scope,hostInstanceId:'host'}:{accepted:true}),{headers:{'X-Amplifier-History-Scope':scope}});
 await f.mount();assert.equal(f.tree.root.findAllByProps({'data-ready':true}).length,1);
 globalThis.fetch=async()=>new Response('{"error":"Sign in"}',{status:401});
 await act(async()=>{await assert.rejects(f.api.request('/api/state'),/Sign in/)});
 assert.equal(f.tree.root.findAllByProps({'data-ready':true}).length,0);assert.equal(f.tree.root.findByProps({'data-fallback':true}).props['data-sign-in'],true);
 assert.equal(f.viewStorageOwner.attached(),false);
 assert.equal((await f.browser.amplifierViewLifecycle.prepareRestart('1'.repeat(32))).ready,true,'Expired sign-in alone is not a restart blocker');
}));
test('native attach refuses inconsistent authenticated scope before private readers mount',()=>fixture(async f=>{
 globalThis.fetch=async(path,options)=>new Response(JSON.stringify({clientId:JSON.parse(options.body).clientId,resumedClientId:'previous',historyScope:otherScope,hostInstanceId:'host'}),{headers:{'X-Amplifier-History-Scope':scope}});
 await f.mount();assert.equal(f.mounts,0);assert.equal(f.viewStorageOwner.attached(),false);
 assert.equal(JSON.parse(f.persistent.getItem(f.key(scope,'amplifier.pendingDrafts.v1'))).rows[0].text,'unsent text');
}));
test('mounted offline native view restarts from durable local recovery, while current edits still refuse',()=>fixture(async f=>{
 globalThis.fetch=async(path,options)=>new Response(JSON.stringify(path==='/api/clients/attach'?{clientId:JSON.parse(options.body).clientId,resumedClientId:'previous',historyScope:scope,hostInstanceId:'host'}:{accepted:true}),{headers:{'X-Amplifier-History-Scope':scope}});
 await f.mount();globalThis.fetch=()=>assert.fail('Offline restart creates no network request');
 f.api.draftJournal.stage('chat','just typed offline');
 const lifecycle=f.browser.amplifierViewLifecycle,requestId='1'.repeat(32);
 assert.equal((await lifecycle.prepareRestart(requestId)).ready,true);assert.equal(f.preparations,1);
 assert.equal(JSON.parse(f.persistent.getItem(f.key(scope,'amplifier.pendingDrafts.v1'))).rows[0].text,'just typed offline');
 lifecycle.cancelRestart(requestId);f.block('unsaved-editor');
 assert.equal((await lifecycle.prepareRestart(requestId)).reason,'unsaved-editor');assert.equal(f.preparations,1);
}));
test('a failed current local write is still protected after authenticated readers unmount',()=>fixture(async f=>{
 globalThis.fetch=async(path,options)=>new Response(JSON.stringify({clientId:JSON.parse(options.body).clientId,resumedClientId:null,historyScope:scope,hostInstanceId:'host'}),{headers:{'X-Amplifier-History-Scope':scope}});
 await f.mount();const write=f.persistent.setItem;f.persistent.setItem=()=>{throw Error('quota')};
 assert.throws(()=>f.viewStorage.setItem('current edit','private'),/quota/);
 globalThis.fetch=async()=>new Response('{"error":"Sign in"}',{status:401});
 await act(async()=>{await assert.rejects(f.api.request('/api/state'),/Sign in/)});
 assert.equal(f.tree.root.findAllByProps({'data-ready':true}).length,0);
 assert.equal((await f.browser.amplifierViewLifecycle.prepareRestart('1'.repeat(32))).reason,'storage-unavailable');
 f.persistent.setItem=write;
}));
