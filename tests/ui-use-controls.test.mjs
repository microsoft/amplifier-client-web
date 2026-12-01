import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const server=await createServer({configFile:false,cacheDir:'/tmp/ui-use-controls-vite',server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {UIUsePanel}=await server.ssrLoadModule('/src/ui-use.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const originalFetch=globalThis.fetch,roots=new Set();
const report={csrf:'synthetic-csrf',preferences:{target:'managed',selection:'configured'},target:'managed',targets:[{id:'managed',label:'Amplifier browser',ready:true}],opened:true,stopped:false,computer:{detail:'Inert executor'},featureSetup:{supported:false}};
const response=value=>new Response(JSON.stringify(value));
const field=root=>root.root.findByProps({'aria-label':'Type in browser'});
const button=(root,name)=>root.root.findAllByType('button').find(node=>node.children.join('')===name);
const deferred=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve}};
async function render(){
 let root;await act(async()=>{root=create(React.createElement(UIUsePanel,{state:{},session:{id:'synthetic-chat'},act:async()=>{throw Error('No app actions in fixture')}}))});roots.add(root);
 await act(async()=>button(root,'Watch & interact').props.onClick());return root;
}
async function draft(root,text){await act(async()=>field(root).props.onChange({target:{value:text}}))}
function submit(root){return field(root).parent.props.onSubmit({preventDefault(){}})}
test.afterEach(async()=>{for(const root of roots)await act(async()=>root.unmount());roots.clear();globalThis.fetch=originalFetch});
test.after(async()=>server.close());

test('private typing is preserved on blocked, denied, unknown and HTTP failure; successful request alone clears it',async()=>{
 for(const mode of ['blocked','denied','unknown','http','success']){
  const calls=[];
  globalThis.fetch=async(path,options)=>{
   if(!options)return response(report);
   calls.push({path,headers:options.headers,body:JSON.parse(options.body)});
   if(mode==='http')return new Response('Synthetic offline',{status:503});
   return response(mode==='success'?report:{status:mode,recovery:'Synthetic '+mode});
  };
  const root=await render();await draft(root,'synthetic-secret');
  assert.equal(field(root).props.type,'password');assert.equal(field(root).props['data-private'],'true');assert.equal(field(root).props.autoComplete,'off');
  await act(async()=>submit(root));
  assert.equal(field(root).props.value,mode==='success'?'':'synthetic-secret',mode);
  assert.deepEqual(calls,[{path:'/api/ui-use/v1/interact?sessionId=synthetic-chat',headers:{'Content-Type':'application/json','X-Connection-CSRF':'synthetic-csrf'},body:{action:'type',text:'synthetic-secret'}}]);
  await act(async()=>root.unmount());roots.delete(root);
 }
});
test('older successful typing does not erase a newer draft entered while pending',async()=>{
 const pending=deferred();globalThis.fetch=async(path,options)=>options?pending.promise:response(report);
 const root=await render();await draft(root,'synthetic-first');await act(async()=>submit(root));
 assert.equal(button(root,'Type').props.disabled,true);
 await draft(root,'synthetic-next');await act(async()=>pending.resolve(response(report)));
 assert.equal(field(root).props.value,'synthetic-next');assert.equal(button(root,'Type').props.disabled,false);
});
test('unconfirmed status refresh keeps typing after an accepted interaction',async()=>{
 let reads=0;globalThis.fetch=async(path,options)=>options?response(report):++reads===1?response(report):new Response('Synthetic refresh unavailable',{status:503});
 const root=await render();await draft(root,'synthetic-draft');await act(async()=>submit(root));
 assert.equal(field(root).props.value,'synthetic-draft');
 assert.equal(root.root.findByProps({role:'alert'}).children.join(''),'Could not refresh browser status.');
});
test('Stop supersedes an older pending type and keeps its draft',async()=>{
 const pending=deferred();let current=report;
 globalThis.fetch=async(path,options)=>{
  if(!options)return response(current);
  if(path.includes('/stop?')){current={...report,stopped:true};return response(current)}
  return pending.promise;
 };
 const root=await render();await draft(root,'synthetic-draft');await act(async()=>submit(root));
 await act(async()=>button(root,'Stop agent access').props.onClick());
 await act(async()=>pending.resolve(response(report)));
 assert.equal(field(root).props.value,'synthetic-draft');assert.ok(button(root,'Resume agent access'));
});
test('Stop during accepted type status refresh fences its stale success and preserves draft',async()=>{
 const pending=deferred();let reads=0,current=report;
 globalThis.fetch=async(path,options)=>{
  if(!options)return ++reads===2?pending.promise:response(current);
  if(path.includes('/stop?'))current={...report,stopped:true};
  return response(current);
 };
 const root=await render();await draft(root,'synthetic-draft');await act(async()=>submit(root));
 assert.equal(reads,2);await act(async()=>button(root,'Stop agent access').props.onClick());
 await act(async()=>pending.resolve(response(report)));
 assert.equal(field(root).props.value,'synthetic-draft');assert.ok(button(root,'Resume agent access'));
});
test('a periodic read started before Stop cannot overwrite its confirmed paused state',async()=>{
 const pending=deferred();let reads=0,poll,current=report;
 const originalInterval=globalThis.setInterval;
 globalThis.setInterval=(callback,ms,...args)=>{if(ms===4000)poll=callback;return originalInterval(callback,ms===4000?360000:ms,...args)};
 globalThis.fetch=async(path,options)=>{
  if(!options)return ++reads===2?pending.promise:response(current);
  current={...report,stopped:true};return response(current);
 };
 let root;try{root=await render()}finally{globalThis.setInterval=originalInterval}
 await act(async()=>{poll()});await act(async()=>button(root,'Stop agent access').props.onClick());
 assert.ok(button(root,'Resume agent access'));
 await act(async()=>pending.resolve(response(report)));
 assert.ok(button(root,'Resume agent access'),'pre-Stop poll must not display Ready');
});

test('successive five-second initial status reads populate and keep refreshing past four-second ticks',async t=>{
 t.mock.timers.enable({apis:['setInterval','setTimeout']});
 const calls=[];let active=0,maximumActive=0,root;
 globalThis.fetch=(path,options)=>{
  assert.equal(options,undefined,'slow status fixture admits no mutations');
  assert.equal(path,'/api/ui-use/v1/state?sessionId=synthetic-chat');
  const call=calls.length+1;calls.push(call);active++;maximumActive=Math.max(maximumActive,active);
  return new Promise(resolve=>setTimeout(()=>{active--;resolve(response({...report,url:'status-'+call}))},5000));
 };
 try{
  await act(async()=>{root=create(React.createElement(UIUsePanel,{state:{},session:{id:'synthetic-chat'},act:()=>assert.fail('No app action expected')}))});roots.add(root);
  assert.equal(root.root.findAllByType('select').length,0);
  await act(async()=>t.mock.timers.tick(4000));
  await act(async()=>t.mock.timers.tick(1000));
  assert.equal(root.root.findByProps({'aria-label':'Browser target'}).props.value,'managed','first slow success must reveal controls');
  assert.ok(JSON.stringify(root.toJSON()).includes('status-1'));
  for(const count of [2,3]){
   await act(async()=>t.mock.timers.tick(3000)); // Next periodic read starts at 8s/16s.
   await act(async()=>t.mock.timers.tick(4000)); // An intervening tick cannot supersede it.
   await act(async()=>t.mock.timers.tick(1000));
   assert.ok(JSON.stringify(root.toJSON()).includes('status-'+count),'success '+count+' must remain consumable');
  }
  assert.deepEqual(calls,[1,2,3]);assert.equal(maximumActive,1,'coalesce periodic reads while one is pending');
 }finally{await act(async()=>root?.unmount());roots.delete(root);t.mock.timers.reset()}
});

test('a populated panel keeps consuming successful five-second refreshes without losing its local URL draft',async t=>{
 t.mock.timers.enable({apis:['setInterval','setTimeout']});
 let reads=0,active=0,maximumActive=0;
 globalThis.fetch=(path,options)=>{
  assert.equal(options,undefined);
  const call=++reads;
  if(call===1)return Promise.resolve(response(report));
  active++;maximumActive=Math.max(maximumActive,active);
  return new Promise(resolve=>setTimeout(()=>{active--;resolve(response({...report,url:'fresh-'+call}))},5000));
 };
 const root=await render();
 try{
  await act(async()=>root.root.findByProps({'aria-label':'Website address'}).props.onChange({target:{value:'https://public.invalid/unsent'}}));
  for(const call of [2,3]){
   await act(async()=>t.mock.timers.tick(call===2?4000:3000));
   await act(async()=>t.mock.timers.tick(4000));
   await act(async()=>t.mock.timers.tick(1000));
   assert.ok(JSON.stringify(root.toJSON()).includes('fresh-'+call));
   assert.equal(root.root.findByProps({'aria-label':'Website address'}).props.value,'https://public.invalid/unsent');
  }
  assert.equal(reads,3);assert.equal(maximumActive,1);
 }finally{await act(async()=>root.unmount());roots.delete(root);t.mock.timers.reset()}
});

test('a failed slow initial status read releases the periodic slot for a later successful read',async t=>{
 t.mock.timers.enable({apis:['setInterval','setTimeout']});
 let reads=0,root;
 globalThis.fetch=(path,options)=>{
  assert.equal(options,undefined);const call=++reads;
  return new Promise(resolve=>setTimeout(()=>resolve(call===1?new Response('Synthetic slow read failed',{status:503}):response(report)),5000));
 };
 try{
  await act(async()=>{root=create(React.createElement(UIUsePanel,{state:{},session:{id:'synthetic-chat'},act:()=>assert.fail('No app actions')}))});roots.add(root);
  await act(async()=>t.mock.timers.tick(4000));await act(async()=>t.mock.timers.tick(1000));
  assert.equal(root.root.findByProps({role:'status'}).children.join(''),'Synthetic slow read failed');
  await act(async()=>t.mock.timers.tick(3000));await act(async()=>t.mock.timers.tick(4000));await act(async()=>t.mock.timers.tick(1000));
  assert.equal(root.root.findByProps({'aria-label':'Browser target'}).props.value,'managed');assert.equal(reads,2);
 }finally{await act(async()=>root?.unmount());roots.delete(root);t.mock.timers.reset()}
});

test('status coalescing includes a five-second response body and releases after body rejection',async t=>{
 t.mock.timers.enable({apis:['setInterval','setTimeout']});
 let reads=0,root;
 globalThis.fetch=async(path,options)=>{
  assert.equal(options,undefined);const call=++reads;
  return {ok:true,json:()=>new Promise((resolve,reject)=>setTimeout(()=>call===1?reject(Error('Synthetic body interrupted')):resolve(report),5000))};
 };
 try{
  await act(async()=>{root=create(React.createElement(UIUsePanel,{state:{},session:{id:'synthetic-chat'},act:()=>assert.fail('No app actions')}))});roots.add(root);
  await act(async()=>t.mock.timers.tick(4000));assert.equal(reads,1,'headers alone do not release a pending read');
  await act(async()=>t.mock.timers.tick(1000));assert.equal(root.root.findByProps({role:'status'}).children.join(''),'Synthetic body interrupted');
  await act(async()=>t.mock.timers.tick(3000));await act(async()=>t.mock.timers.tick(4000));assert.equal(reads,2);
  await act(async()=>t.mock.timers.tick(1000));assert.equal(root.root.findByProps({'aria-label':'Browser target'}).props.value,'managed');
 }finally{await act(async()=>root?.unmount());roots.delete(root);t.mock.timers.reset()}
});