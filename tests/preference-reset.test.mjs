import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {PreferenceReset,readResetCompletion}=await server.ssrLoadModule('/src/maintenance.jsx');
test.after(()=>server.close());globalThis.IS_REACT_ACT_ENVIRONMENT=true;
let storage;
test.beforeEach(()=>{
 storage=new Map();globalThis.sessionStorage={getItem:key=>storage.get(key)??null,
  setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
});
const base=(extra={})=>({client:{id:'client-one',hostInstanceId:'host-one',historyScope:'account-one'},...extra});
const token='a'.repeat(32);
const text=root=>JSON.stringify(root.toJSON());
const buttons=(root,label)=>root.root.findAllByType('button').filter(button=>button.children.join('')===label);
const button=(root,label)=>{const list=buttons(root,label);assert.equal(list.length,1,label);return list[0]};
async function mounted(handler=null,readCompletion=async()=>null){
 let root,state=base();const calls=[];
 const dispatch=async(...args)=>{calls.push(args);return handler?handler(...args):{accepted:true,operationId:args[2]?.id}};
 const render=()=>React.createElement(PreferenceReset,{state,act:dispatch,readCompletion});
 await act(()=>{root=create(render())});
 return {root,calls,dispatch,async show(next){state=next;await act(()=>root.update(render()))},
  async close(){await act(()=>root.unmount())},state:()=>state};
}
function settled(calls,{phase='ready',preview={},error}={}){
 return base({actionStatus:{'maintenance.reset':{commandId:calls.at(-1)[2].id,phase,error}},
  maintenance:{resetPreview:{parts:['preferences'],confirmationToken:token,...preview}}});
}
async function reviewed(view){
 await act(()=>button(view.root,'Review reset').props.onClick());
 await view.show(settled(view.calls));
 assert.equal(button(view.root,'Reset preferences').props.disabled,undefined);
}

test('fixed consumer scope uses an explicit review and one source-bound confirmation',async()=>{
 const view=await mounted();
 try{
  assert.deepEqual(view.calls,[]);assert.match(text(view.root),/This browser appearance/);
  assert.doesNotMatch(text(view.root),/Type RESET|configuration and credentials|Remove saved conversations|clean start/);
  await reviewed(view);
  assert.deepEqual(view.calls[0].slice(0,2),['maintenance.reset',{parts:['preferences']}]);
  assert.equal(view.root.root.findByProps({'data-part':'preference-reset'}).props['aria-labelledby'],'preference-reset-confirmation');
  assert.doesNotMatch(text(view.root),/Restore Global appearance, suggested messages|The app stays running/);
  assert.match(text(view.root),/Where notifications are sent stays the same/);
  const apply=button(view.root,'Reset preferences');
  await act(async()=>{const first=apply.props.onClick();const second=apply.props.onClick();await Promise.all([first,second])});
  assert.equal(view.calls.length,2);
  assert.deepEqual(view.calls[1][1],{parts:['preferences'],apply:true,confirmation:'RESET',confirmationToken:token});
  const saved=JSON.parse([...storage.values()][0]);
  assert.deepEqual(saved,{apply:true,commandId:view.calls[1][2].id,account:'account-one',host:'host-one',client:'client-one'});
  assert.doesNotMatch([...storage.values()][0],/confirmationToken|preferences|RESET/);
  await view.show(base({actionStatus:{'maintenance.reset':{commandId:view.calls[1][2].id,phase:'ready'}},
   maintenance:{scope:'preferences',phase:'ready',operationId:'retained-reset'}}));
  assert.match(text(view.root),/Preferences reset/);assert.equal(storage.size,0);
  assert.equal(button(view.root,'Review reset').props.disabled,false);
 }finally{await view.close()}
});

test('matching old global preview or another command cannot supply confirmation',async()=>{
 const view=await mounted();
 try{
  await view.show(base({maintenance:{resetPreview:{parts:['preferences'],confirmationToken:token}},
   actionStatus:{'maintenance.reset':{commandId:'someone-else',phase:'ready'}}}));
  assert.equal(buttons(view.root,'Reset preferences').length,0);
  await act(()=>button(view.root,'Review reset').props.onClick());
  assert.equal(buttons(view.root,'Reset preferences').length,0);
  await view.show(settled(view.calls));
  await view.show(base({maintenance:{resetPreview:{parts:['preferences'],confirmationToken:'b'.repeat(32)}},
   actionStatus:{'maintenance.reset':{commandId:'someone-else',phase:'ready'}}}));
  assert.equal(buttons(view.root,'Reset preferences').length,0);
  assert.match(text(view.root),/preview changed/);
 }finally{await view.close()}
});

for(const invalid of [{confirmationToken:null},{confirmationToken:'short'},{parts:['preferences','settings']},{parts:['settings']}])
test('malformed or broader server preview never becomes the consumer action '+JSON.stringify(invalid),async()=>{
 const view=await mounted();
 try{
  await act(()=>button(view.root,'Review reset').props.onClick());
  await view.show(settled(view.calls,{preview:invalid}));
  assert.equal(buttons(view.root,'Reset preferences').length,0);assert.match(text(view.root),/could not be confirmed/);
  assert.equal(view.calls.length,1);
 }finally{await view.close()}
});

test('cancel invalidates an in-flight preview and every late response',async()=>{
 let resolve;const view=await mounted(()=>new Promise(done=>{resolve=done}));
 try{
  await act(()=>{void button(view.root,'Review reset').props.onClick()});
  const old=view.calls[0][2].id;
  await act(()=>button(view.root,'Cancel').props.onClick());
  await view.show(settled(view.calls));
  await act(()=>resolve({accepted:true,operationId:old}));
  assert.match(text(view.root),/Reset cancelled/);assert.equal(buttons(view.root,'Reset preferences').length,0);
  assert.equal(storage.size,0);assert.equal(view.calls.length,1);
 }finally{await view.close()}
});

test('cancel from the confirmation makes no apply and requires a new preview',async()=>{
 const view=await mounted();
 try{
  await reviewed(view);await act(()=>button(view.root,'Cancel').props.onClick());
  assert.equal(view.calls.length,1);assert.equal(storage.size,0);
  assert.equal(buttons(view.root,'Reset preferences').length,0);
  await act(()=>button(view.root,'Review reset').props.onClick());
  assert.notEqual(view.calls[0][2].id,view.calls[1][2].id);
 }finally{await view.close()}
});

for(const change of ['hostInstanceId','id','historyScope'])test('connection boundary discards the old preview: '+change,async()=>{
 const view=await mounted();
 try{
  await reviewed(view);
  await view.show({...settled(view.calls),client:{...base().client,[change]:'new-source'}});
  assert.equal(buttons(view.root,'Reset preferences').length,0);
  assert.equal(view.calls.length,1);assert.equal(storage.size,0);
 }finally{await view.close()}
});

test('unknown apply is retained over remount and is observed without another mutation',async()=>{
 const view=await mounted(async(action,args,meta)=>{
  if(args.apply)throw Object.assign(Error('lost response'),{unconfirmed:true});
  return {accepted:true,operationId:meta.id};
 });
 await reviewed(view);await act(()=>button(view.root,'Reset preferences').props.onClick());
 const pending=view.calls[1][2].id;
 assert.match(text(view.root),/result is unknown/);assert.equal(view.calls.length,2);
 await view.close();
 const reads=[];let result=null;
 const reopened=await mounted(null,async id=>{reads.push(id);return result});
 try{
  assert.equal(button(reopened.root,'Review reset').props.disabled,true);assert.deepEqual(reopened.calls,[]);
  await act(()=>button(reopened.root,'Check result').props.onClick());
  assert.deepEqual(reads,[pending]);assert.match(text(reopened.root),/still unknown/);assert.equal(storage.size,1);
  result={phase:'ready',error:null};await act(()=>button(reopened.root,'Check result').props.onClick());
  assert.equal(storage.size,0);assert.match(text(reopened.root),/Preferences reset/);
  assert.deepEqual(reopened.calls,[]);
 }finally{await reopened.close()}
});

test('terminal async error is not evidence that nothing changed and does not enable reapply',async()=>{
 const view=await mounted(null,async()=>({phase:'error',error:'Notification write failed'}));
 try{
  await reviewed(view);await act(()=>button(view.root,'Reset preferences').props.onClick());
  await view.show(settled(view.calls,{phase:'error',error:'Notification write failed'}));
  assert.match(text(view.root),/Some preferences may have changed/);
  assert.equal(button(view.root,'Review reset').props.disabled,true);assert.equal(storage.size,1);
  await act(()=>button(view.root,'Check result').props.onClick());
  assert.equal(storage.size,1);assert.equal(view.calls.length,2);
 }finally{await view.close()}
});

test('only the exact async no-effect refusal releases Apply and requires a fresh preview',async()=>{
 const view=await mounted();
 try{
  await reviewed(view);await act(()=>button(view.root,'Reset preferences').props.onClick());
  const original=view.calls.at(-1)[2].id;
  await view.show(base({actionStatus:{'maintenance.reset':{commandId:'another-reset',phase:'error',preferenceEffect:'none'}}}));
  assert.equal(storage.size,1);assert.equal(button(view.root,'Review reset').props.disabled,true);
  await view.show(base({actionStatus:{'maintenance.reset':{commandId:original,phase:'error',preferenceEffect:'none',error:'Preferences changed.'}}}));
  assert.equal(storage.size,0);assert.match(text(view.root),/Nothing was reset/);
  assert.equal(button(view.root,'Review reset').props.disabled,false);assert.equal(buttons(view.root,'Reset preferences').length,0);
  assert.equal(view.calls.length,2);
  await act(()=>button(view.root,'Review reset').props.onClick());
  assert.equal(view.calls.length,3);assert.equal(view.calls[2][1].apply,undefined);
  assert.notEqual(view.calls[2][2].id,original);
 }finally{await view.close()}
});

test('a lost async no-effect result is read after reload without replaying Apply',async()=>{
 const view=await mounted(async(action,args,meta)=>{
  if(args.apply)throw Error('lost response');
  return {accepted:true,operationId:meta.id};
 });
 await reviewed(view);await act(()=>button(view.root,'Reset preferences').props.onClick());
 const original=view.calls.at(-1)[2].id;
 await view.close();
 const reads=[],reopened=await mounted(null,async id=>{
  reads.push(id);return {phase:'error',error:'Preferences changed. Preview Reset again.',preferenceEffect:'none'};
 });
 try{
  assert.equal(button(reopened.root,'Review reset').props.disabled,true);
  await act(()=>button(reopened.root,'Check result').props.onClick());
  assert.deepEqual(reads,[original]);assert.deepEqual(reopened.calls,[]);
  assert.equal(storage.size,0);assert.match(text(reopened.root),/Nothing was reset/);
  assert.equal(button(reopened.root,'Review reset').props.disabled,false);
 }finally{await reopened.close()}
});

for(const effect of [undefined,'started','unknown',false])test('non-authoritative effect stays fenced: '+String(effect),async()=>{
 const view=await mounted(null,async()=>({phase:'error',error:'Unverified write',preferenceEffect:effect}));
 try{
  await reviewed(view);await act(()=>button(view.root,'Reset preferences').props.onClick());
  await view.show(base({actionStatus:{'maintenance.reset':{commandId:view.calls.at(-1)[2].id,phase:'error',preferenceEffect:effect}}}));
  await act(()=>button(view.root,'Check result').props.onClick());
  assert.equal(storage.size,1);assert.equal(button(view.root,'Review reset').props.disabled,true);
  assert.equal(view.calls.length,2);assert.match(text(view.root),/Some preferences may have changed/);
 }finally{await view.close()}
});

test('Reset original-result reader retains the closed no-effect outcome without changing Cleanup',async()=>{
 const originalFetch=globalThis.fetch,id='original/~reset',path='/managementResults/original~1~0reset';
 let response={path,type:'object',nextOffset:null,items:[{key:'phase',value:'error'},
  {key:'error',value:'Preferences changed.'},{key:'preferenceEffect',value:'none'}]};
 const urls=[];
 try{
  globalThis.fetch=async url=>{urls.push(new URL(url,'http://localhost'));return new Response(JSON.stringify(response))};
  assert.deepEqual(await readResetCompletion(id),{phase:'error',error:'Preferences changed.',preferenceEffect:'none'});
  assert.equal(urls[0].searchParams.get('path'),path);assert.equal(urls[0].searchParams.get('limit'),'3');
  const valid=structuredClone(response);
  for(const changed of [
   {...valid,nextOffset:3}, {...valid,path:'/managementResults/another'},
   {...valid,items:[...valid.items,{key:'extra',value:true}]},
   {...valid,items:[valid.items[0],valid.items[0],valid.items[1]]},
   {...valid,items:valid.items.map(item=>item.key==='preferenceEffect'?{...item,value:'started'}:item)},
   {...valid,items:valid.items.map(item=>item.key==='phase'?{...item,value:'ready'}:item)},
  ]){response=changed;assert.equal(await readResetCompletion(id),null)}
  response={...valid,items:[{key:'phase',value:'ready'},{key:'error',value:null}]};
  assert.deepEqual(await readResetCompletion(id),{phase:'ready',error:null});
  const cleanupSource=await readFile(new URL('../src/history-cleanup.jsx',import.meta.url),'utf8');
  assert.match(cleanupSource,/limit:'2'/);assert.doesNotMatch(cleanupSource,/preferenceEffect/);
 }finally{globalThis.fetch=originalFetch}
});

test('only a structured pre-admission refusal releases the pending identity',async()=>{
 const view=await mounted(async(action,args,meta)=>args.apply?{accepted:false,error:'Refused before admission'}:{accepted:true,operationId:meta.id});
 try{
  await reviewed(view);await act(()=>button(view.root,'Reset preferences').props.onClick());
  assert.equal(storage.size,0);assert.match(text(view.root),/Nothing was reset/);
  assert.equal(button(view.root,'Review reset').props.disabled,false);
 }finally{await view.close()}
});

test('storage failure prevents Apply before dispatch',async()=>{
 const view=await mounted();
 try{
  await reviewed(view);sessionStorage.setItem=()=>{throw Error('storage blocked')};
  await act(()=>button(view.root,'Reset preferences').props.onClick());
  assert.equal(view.calls.length,1);assert.match(text(view.root),/Nothing was submitted/);
 }finally{await view.close()}
});

for(const retained of ['invalid JSON',JSON.stringify({apply:true,commandId:'old-reset',account:'another-account-or-root',host:'host-one',client:'old-client'})])
test('unreadable or foreign pending Reset cannot be replaced or observed on this host: '+retained,async()=>{
 storage.set('amplifier.preference-reset.pending.v1:account-one',retained);
 const reads=[],view=await mounted(null,async id=>{reads.push(id);return {phase:'ready'}});
 try{
  assert.equal(button(view.root,'Review reset').props.disabled,true);
  assert.equal(buttons(view.root,'Check result').length,0);
  await view.show(base({actionStatus:{'maintenance.reset':{commandId:'old-reset',phase:'ready'}}}));
  assert.match(text(view.root),/No new Reset will be sent/);
  assert.deepEqual(view.calls,[]);assert.deepEqual(reads,[]);
  assert.equal(storage.get('amplifier.preference-reset.pending.v1:account-one'),retained);
 }finally{await view.close()}
});

test('late pre-admission refusal reconciles its exact pending reference after remount',async()=>{
 let resolveApply;
 const view=await mounted(async(action,args,meta)=>args.apply?new Promise(resolve=>{resolveApply=resolve}):{accepted:true,operationId:meta.id});
 await reviewed(view);await act(()=>{void button(view.root,'Reset preferences').props.onClick()});
 await view.close();
 const reopened=await mounted();
 try{
  assert.equal(button(reopened.root,'Review reset').props.disabled,true);
  await act(()=>resolveApply({accepted:false,error:'Refused before admission'}));
  assert.equal(storage.size,0);assert.deepEqual(reopened.calls,[]);
  assert.match(text(reopened.root),/refused before it started/);
  assert.equal(button(reopened.root,'Review reset').props.disabled,false);
 }finally{await reopened.close()}
});

test('actual host preview refusal is displayed; browser OS is not a capability',async()=>{
 const view=await mounted();
 try{
  await act(()=>button(view.root,'Review reset').props.onClick());
  await view.show(settled(view.calls,{phase:'error',error:'Preference Reset is not available on Windows yet.'}));
  assert.match(text(view.root),/not available on Windows yet/);assert.match(text(view.root),/Nothing was changed/);
  assert.equal(buttons(view.root,'Reset preferences').length,0);
  const source=await readFile(new URL('../src/maintenance.jsx',import.meta.url),'utf8');
  assert.doesNotMatch(source,/navigator\.(userAgent|platform)/);
 }finally{await view.close()}
});

test('lost preview may be reviewed again but never supplies an apply token',async()=>{
 const view=await mounted(async()=>{throw Error('preview response lost')});
 try{
  await act(()=>button(view.root,'Review reset').props.onClick());
  assert.equal(storage.size,0);assert.equal(buttons(view.root,'Reset preferences').length,0);
  assert.match(text(view.root),/Nothing was changed/);
 }finally{await view.close()}
});

test('restart changes process and client identity but permits only the original same-scope result read',async()=>{
 const reads=[];let result=null;
 const view=await mounted(async(action,args,meta)=>{
  if(args.apply)throw Error('lost response before host restart');
  return {accepted:true,operationId:meta.id};
 },async id=>{reads.push(id);return result});
 try{
  await reviewed(view);await act(()=>button(view.root,'Reset preferences').props.onClick());
  const originalId=view.calls[1][2].id,originalSaved=[...storage.values()][0];
  await view.show(base({client:{...base().client,hostInstanceId:'restarted-host',id:'reconnected-client'},
   actionStatus:{'maintenance.reset':{commandId:originalId,phase:'ready'}}}));
  assert.equal(button(view.root,'Review reset').props.disabled,true);
  assert.equal(buttons(view.root,'Reset preferences').length,0);
  assert.doesNotMatch(text(view.root),/Preferences reset\./,'a different process cannot settle the old live action');
  assert.equal([...storage.values()][0],originalSaved);
  await act(()=>button(view.root,'Check result').props.onClick());
  assert.match(text(view.root),/still unknown/);assert.equal(storage.size,1);
  result={phase:'ready',error:null};await act(()=>button(view.root,'Check result').props.onClick());
  assert.deepEqual(reads,[originalId,originalId]);assert.equal(view.calls.length,2);
  assert.equal(storage.size,0);assert.match(text(view.root),/Preferences reset\./);
  assert.equal(button(view.root,'Review reset').props.disabled,false);
 }finally{await view.close()}
});

test('changing account/root scope during the original-result read leaves its reference untouched',async()=>{
 let finishRead;
 const view=await mounted(async(action,args,meta)=>{
  if(args.apply)throw Error('lost response');
  return {accepted:true,operationId:meta.id};
 },()=>new Promise(resolve=>{finishRead=resolve}));
 try{
  await reviewed(view);await act(()=>button(view.root,'Reset preferences').props.onClick());
  const originalSaved=[...storage.values()][0];
  await act(()=>{void button(view.root,'Check result').props.onClick()});
  await view.show(base({client:{...base().client,historyScope:'different-authenticated-account-or-root'}}));
  await act(()=>finishRead({phase:'ready'}));
  assert.equal(buttons(view.root,'Check result').length,0);
  assert.doesNotMatch(text(view.root),/Preferences reset\./);
  assert.equal(storage.get('amplifier.preference-reset.pending.v1:account-one'),originalSaved);
  assert.equal(view.calls.length,2);
 }finally{await view.close()}
});

test('an authentication change in the HTTP result cannot settle the original pending Reset',async()=>{
 const api=await server.ssrLoadModule('/src/api.js'),originalFetch=globalThis.fetch;
 assert.equal(api.confirmAuthenticationBaseline(base().client,api.authenticationBoundary().generation),true);
 storage.set('amplifier.preference-reset.pending.v1:account-one',JSON.stringify({apply:true,commandId:'old-reset',account:'account-one',host:'previous-host',client:'previous-client'}));
 const saved=[...storage.values()][0],reads=[];
 const view=await mounted(null,async id=>{
  reads.push(id);
  return api.request('/api/state/detail?path='+encodeURIComponent('/managementResults/'+id));
 });
 try{
  globalThis.fetch=async()=>new Response(JSON.stringify({phase:'ready'}),{headers:{'X-Amplifier-History-Scope':'another-authenticated-scope'}});
  await act(()=>button(view.root,'Check result').props.onClick());
  assert.deepEqual(reads,['old-reset']);assert.deepEqual(view.calls,[]);
  assert.match(text(view.root),/connection changed while checking Reset/);
  assert.equal([...storage.values()][0],saved);assert.equal(button(view.root,'Review reset').props.disabled,true);
  await act(()=>button(view.root,'Check result').props.onClick());
  assert.deepEqual(reads,['old-reset'],'missing fresh authentication baseline makes no second read');
 }finally{globalThis.fetch=originalFetch;await view.close()}
});
