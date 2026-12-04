import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {cleanStartKey,cleanStartReference,saveCleanStartReference,readCleanStartCompletion,mountResetOutcome} from '../public/reset-status.js';
import {settingsEntry} from '../src/settings-navigation.js';
const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {CleanStartReset,PreferenceReset}=await server.ssrLoadModule('/src/maintenance.jsx');
test.after(()=>server.close());globalThis.IS_REACT_ACT_ENVIRONMENT=true;
let storage;
test.beforeEach(()=>{
 storage=new Map();globalThis.sessionStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
});
const token='a'.repeat(32),operationId='b'.repeat(32),base={client:{id:'client-one',hostInstanceId:'host-one',historyScope:'account-one'}};
const preview=(patch={})=>({parts:['cleanStart'],allowed:true,requiresSharedHomeConsent:false,sharedHome:true,
 sharedScope:{path:'/private/shared',affectsOtherApps:true,detail:'These saved connections are also used by your other Amplifier apps.'},
 changes:['Saved AI connections','Local browser access'],retained:['Chats, drafts and held messages','Files and installed software'],
 externalCredentialsRetained:['OS permissions and remote account keys'],message:'You will be signed out.',confirmationToken:token,operationId,...patch});
const button=(view,label)=>{const rows=view.root.findAllByType('button').filter(node=>node.children.join('')===label);assert.equal(rows.length,1,label);return rows[0]};
const text=view=>JSON.stringify(view.toJSON());
async function mounted({dispatch,read=async()=>({scope:'cleanStart',phase:'ready',operationId}),component=CleanStartReset}={}){
 let root,state=base;const calls=[];
 const invoke=async(...args)=>{calls.push(args);return dispatch?dispatch(...args):{accepted:true,operationId:args[2].id}};
 const render=()=>React.createElement(component,{state,act:invoke,readCleanCompletion:read});
 await act(()=>{root=create(render())});
 return {root,calls,async show(next){state=next;await act(async()=>{root.update(render());await Promise.resolve()})},async close(){await act(()=>root.unmount())}};
}
async function settle(view,value){await view.show({...base,maintenance:{resetPreview:value},actionStatus:{'maintenance.reset':{commandId:view.calls.at(-1)[2].id,phase:'ready'}}})}
async function reviewed(view){await act(()=>button(view.root,'Review Start fresh').props.onClick());await settle(view,preview({sharedHome:false,sharedScope:{path:'/private/home',detail:'Only this Amplifier.',affectsOtherApps:false}}));}

test('shared impact requires an unchecked choice, a new bound preview, and one confirmed apply',async()=>{
 const view=await mounted();try{
  assert.equal(view.calls.length,0);
  await act(()=>button(view.root,'Review Start fresh').props.onClick());
  assert.deepEqual(view.calls[0][1],{parts:['cleanStart'],sharedHome:false});
  await settle(view,preview({allowed:false,requiresSharedHomeConsent:true,sharedHome:false,confirmationToken:undefined,operationId:undefined}));
  assert.equal(button(view.root,'Review shared settings').props.disabled,true);
  assert.match(text(view.root),/other Amplifier apps/);assert.match(text(view.root),/\/private\/shared/);
  assert.equal(view.root.root.findAllByType('button').some(node=>node.children.join('')==='Start fresh'),false);
  const checkbox=view.root.root.findByType('input');assert.equal(checkbox.props.checked,false);
  await act(()=>checkbox.props.onChange({target:{checked:true}}));
  await act(()=>button(view.root,'Review shared settings').props.onClick());
  assert.deepEqual(view.calls[1][1],{parts:['cleanStart'],sharedHome:true});
  await settle(view,preview());
  const apply=button(view.root,'Start fresh');await act(async()=>{await Promise.all([apply.props.onClick(),apply.props.onClick()])});
  assert.equal(view.calls.length,3);
  assert.deepEqual(view.calls[2][1],{parts:['cleanStart'],sharedHome:true,apply:true,confirmation:'RESET',confirmationToken:token,operationId});
  const saved=cleanStartReference();assert.equal(saved.commandId,view.calls[2][2].id);assert.equal(saved.operationId,operationId);
  assert.equal(saved.token,token);assert.doesNotMatch(storage.get(cleanStartKey),/private\/shared|Saved AI|Chats/);
  await view.show({...base,maintenance:{scope:'cleanStart',phase:'ready',operationId},actionStatus:{'maintenance.reset':{commandId:saved.commandId,phase:'ready'}}});
  assert.match(text(view.root),/Start fresh finished/);assert.equal(storage.size,0);
 }finally{await view.close()}
});

test('blocked preview explains refusal without lending an apply token or asking for unrelated consent',async()=>{
 const view=await mounted();try{
  await act(()=>button(view.root,'Review Start fresh').props.onClick());
  await settle(view,preview({allowed:false,requiresSharedHomeConsent:false,confirmationToken:undefined,operationId:undefined,message:'Finish the active operation first.'}));
  assert.match(text(view.root),/Finish the active operation/);
  assert.equal(view.root.root.findAllByType('input').length,0);
  assert.equal(view.root.root.findAllByType('button').some(node=>node.children.join('')==='Start fresh'),false);
 }finally{await view.close()}
});

for(const changed of [{operationId:'short'},{confirmationToken:null},{parts:['cleanStart','preferences']},{retained:'kept'},{sharedHome:'true'}])
test('malformed closed clean-start preview is never actionable '+JSON.stringify(changed),async()=>{
 const view=await mounted();try{await act(()=>button(view.root,'Review Start fresh').props.onClick());await settle(view,preview(changed));assert.match(text(view.root),/could not be confirmed/);assert.equal(view.calls.length,1)}finally{await view.close()}
});

test('cancelled and changed-source previews cannot apply and do not save a token',async()=>{
 const view=await mounted();try{
  await reviewed(view);await act(()=>button(view.root,'Cancel').props.onClick());assert.equal(storage.size,0);assert.equal(view.calls.length,1);
  await reviewed(view);await view.show({...base,client:{...base.client,hostInstanceId:'another-host'}});
  assert.equal(view.root.root.findAllByType('button').some(node=>node.children.join('')==='Start fresh'),false);assert.equal(storage.size,0);
 }finally{await view.close()}
});

test('a malformed replacement of a reviewed preview cannot render or confirm its scope',async()=>{
 const view=await mounted();try{
  await reviewed(view);
  await settle(view,preview({retained:null}));
  assert.match(text(view.root),/preview changed/);
  assert.equal(view.root.root.findAllByType('button').some(node=>node.children.join('')==='Start fresh'),false);
  assert.equal(view.calls.length,1);assert.equal(storage.size,0);
 }finally{await view.close()}
});

test('lost apply survives sign-out and changed browser client with only the original status capability',async()=>{
 const view=await mounted({dispatch:async(action,args,meta)=>{if(args.apply)throw Error('lost');return {accepted:true,operationId:meta.id}}});
 await reviewed(view);await act(()=>button(view.root,'Start fresh').props.onClick());const saved=cleanStartReference();await view.close();
 let result={scope:'cleanStart',phase:'unknown',operationId},reads=[];
 const reopened=await mounted({read:async reference=>{reads.push(reference);return result}});
 try{
  await reopened.show({client:{id:'new-client',hostInstanceId:'new-host',historyScope:'new-sign-in'}});
  await act(()=>button(reopened.root,'Check result').props.onClick());assert.equal(storage.size,1);assert.equal(reopened.calls.length,0);
  assert.equal(reads[0].client,'client-one');assert.equal(reads[0].token,token);
  result={scope:'cleanStart',phase:'ready',operationId:'c'.repeat(32)};
  await act(()=>button(reopened.root,'Check result').props.onClick());assert.equal(storage.size,1);
  result={scope:'cleanStart',phase:'ready',operationId};await act(()=>button(reopened.root,'Check result').props.onClick());
  assert.equal(storage.size,0);assert.match(text(reopened.root),/Start fresh finished/);assert.equal(reopened.calls.length,0);assert.ok(saved.commandId);
 }finally{await reopened.close()}
});

test('other Reset scopes cannot execute while clean-start outcome is unknown',async()=>{
 saveCleanStartReference({apply:true,commandId:'saved',operationId,token,account:'account-one',host:'host-one',client:'client-one'});
 const view=await mounted({component:PreferenceReset});try{
  await act(()=>button(view.root,'Review reset').props.onClick());assert.equal(view.calls.length,0);assert.match(text(view.root),/earlier Reset result/);assert.equal(storage.size,1);
 }finally{await view.close()}
});

test('confirmed no-participant effect releases only the original receipt for a new explicit review',async()=>{
 const view=await mounted({dispatch:async(action,args,meta)=>{if(args.apply)throw Error('lost');return {accepted:true,operationId:meta.id}},
  read:async()=>({scope:'cleanStart',phase:'unchanged',operationId})});
 try{
  await reviewed(view);await act(()=>button(view.root,'Start fresh').props.onClick());
  assert.equal(view.calls.length,2);assert.equal(storage.size,1);
  await act(()=>button(view.root,'Check result').props.onClick());
  assert.equal(storage.size,0);assert.equal(view.calls.length,2);
  assert.match(text(view.root),/did not change settings or access/);assert.doesNotMatch(text(view.root),/Start fresh finished/);
  await act(()=>button(view.root,'Review Start fresh').props.onClick());
  assert.equal(view.calls.length,3);assert.deepEqual(view.calls[2][1],{parts:['cleanStart'],sharedHome:false});
  assert.notEqual(view.calls[2][2].id,view.calls[1][2].id);
 }finally{await view.close()}
});

test('outcome reader sends no cookie/token in URL and accepts only exact bounded fixed status',async()=>{
 const ref={operationId,token,client:'original-client'},calls=[];let body={scope:'cleanStart',phase:'ready',operationId},status=200;
 const fetcher=async(...args)=>{calls.push(args);return new Response(typeof body==='string'?body:JSON.stringify(body),{status})};
 assert.deepEqual(await readCleanStartCompletion(ref,fetcher),body);
 const [url,opts]=calls[0];assert.equal(url,'/api/maintenance/reset-result/'+operationId);assert.ok(!url.includes(token));
 assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'error');assert.equal(opts.mode,'same-origin');assert.equal(opts.method,'GET');
 assert.deepEqual(opts.headers,{'X-Amplifier-Reset-Token':token,'X-Amplifier-Client':'original-client'});
 body={scope:'cleanStart',phase:'unchanged',operationId};assert.deepEqual(await readCleanStartCompletion(ref,fetcher),body);
 for(const invalid of [{scope:'other',phase:'ready',operationId},{scope:'cleanStart',phase:'ready',operationId:'c'.repeat(32)},
  {scope:'cleanStart',phase:'ready',operationId,credentials:'secret'},{scope:'cleanStart',phase:'error',operationId},'x'.repeat(1100),'not JSON']){
  body=invalid;assert.equal(await readCleanStartCompletion(ref,fetcher),null);
 }
 body={scope:'cleanStart',phase:'ready',operationId};status=404;assert.equal(await readCleanStartCompletion(ref,fetcher),null);
});

for(const phase of ['ready','unchanged'])test('login page observes original '+phase+' result only, handles double click and never signs in or resends',async()=>{
 const node=()=>({children:[],hidden:true,setAttribute(){},replaceChildren(...children){this.children=children},append(child){this.children.push(child)},remove(){this.removed=true}});
 const element=node();element.ownerDocument={createElement:()=>node()};let finish,reads=0;
 saveCleanStartReference({apply:true,commandId:'saved',operationId,token,account:'account-one',host:'host-one',client:'client-one'});
 mountResetOutcome(element,{read:async()=>{reads++;return new Promise(resolve=>{finish=resolve})}});
 const button=element.children[1];const first=button.onclick();await button.onclick();assert.equal(reads,1);
 finish({scope:'cleanStart',phase,operationId});await first;
 assert.equal(storage.size,0);assert.equal(button.removed,true);assert.match(element.children[0].textContent,/Sign in/);
 if(phase==='unchanged'){assert.match(element.children[0].textContent,/did not change settings or access/);assert.doesNotMatch(element.children[0].textContent,/finished/)}
});

test('native settings links select only closed navigation and never a reset operation',()=>{
 assert.equal(settingsEntry('?settings=reset'),'reset');assert.equal(settingsEntry('?settings=computers'),'computers');
 for(const search of ['?settings=reset&settings=repair','?settings=maintenance.reset','?settings=https://another','?reset=apply'])assert.equal(settingsEntry(search),null);
});

test('unavailable browser storage is fenced without throwing during sign-in rendering',()=>{
 const previous=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
 try{
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,get(){throw Error('Unavailable')}});
  assert.deepEqual(cleanStartReference(),{unreadable:true,apply:true});
  const element={ownerDocument:{createElement(){return {setAttribute(){}}}},replaceChildren(...children){this.children=children}};
  assert.doesNotThrow(()=>mountResetOutcome(element));assert.match(element.children[0].textContent,/could not be read/);
 }finally{Object.defineProperty(globalThis,'sessionStorage',previous)}
});

test('live ready cannot replace the private journal outcome',async()=>{
 const view=await mounted({read:async()=>({scope:'cleanStart',phase:'unknown',operationId})});
 try{
  await reviewed(view);await act(()=>button(view.root,'Start fresh').props.onClick());
  const id=view.calls.at(-1)[2].id;
  await view.show({...base,maintenance:{scope:'cleanStart',phase:'ready',operationId},actionStatus:{'maintenance.reset':{commandId:id,phase:'ready'}}});
  assert.equal(storage.size,1);assert.doesNotMatch(text(view.root),/Start fresh finished/);assert.match(text(view.root),/still unknown/);assert.equal(view.calls.length,2);
 }finally{await view.close()}
});
