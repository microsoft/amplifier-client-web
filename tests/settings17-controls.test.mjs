// Focused capacity recovery regressions, never a scheduler or quota operation.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act as renderAct} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const server=await createServer({configFile:false,cacheDir:process.cwd()+'/.settings17-controls-vite',server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ModelCapacitySettings}=await server.ssrLoadModule('/src/model-capacity-settings.jsx');
const {SettingsDraftProvider}=await server.ssrLoadModule('/src/settings-drafts.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const storage=new Map(),roots=[];let deniedRead=false,deniedWrite=false,deniedRemove=false;
globalThis.sessionStorage={getItem:key=>{if(deniedRead)throw Error('read denied');return storage.get(key)||null},setItem:(key,value)=>{if(deniedWrite)throw Error('write denied');storage.set(key,value)},removeItem:key=>{if(deniedRemove)throw Error('remove denied');storage.delete(key)}};
const initial={revision:3,maxWaitingCalls:256,waitTimeoutSeconds:60};
const button=(root,name)=>root.root.findAllByType('button').find(b=>b.children.join('')===name);
const click=async(root,name)=>{const b=button(root,name);assert.ok(b,name);assert.equal(!!b.props.disabled,false,name);await renderAct(async()=>b.props.onClick())};
async function scene(write){let root,entry;const calls=[];const dispatch=async(action,args={},meta={})=>{calls.push({action,args,meta});return action==='modelCapacity.read'?{accepted:true,result:initial}:write(action,args,meta)};const registry={register:(id,value)=>{entry=value},remove:()=>{}};await renderAct(async()=>{root=create(React.createElement(SettingsDraftProvider,{value:registry},React.createElement(ModelCapacitySettings,{act:dispatch})))});roots.push(root);return {root,calls,get entry(){return entry}}}
const edit=root=>renderAct(async()=>root.root.findByProps({id:'model-capacity-max-waiting'}).props.onChange({target:{value:'777'}}));
test.beforeEach(()=>{storage.clear();deniedRead=false;deniedWrite=false;deniedRemove=false});
test.afterEach(async()=>{for(const r of roots.splice(0))await renderAct(async()=>r.unmount())});
test.after(()=>server.close());

test('settings17-controls.capacity pending root Discard must refuse and keep exact command',async()=>{
 let finish;const s=await scene(()=>new Promise(resolve=>finish=resolve));await edit(s.root);let pending;
 await renderAct(async()=>{pending=button(s.root,'Save model-capacity settings').props.onClick()});
 const original=JSON.parse(storage.get('amplifier-model-capacity-pending'));
 let discarded;await renderAct(async()=>{discarded=s.entry.discard()});assert.equal(discarded,false);assert.deepEqual(JSON.parse(storage.get('amplifier-model-capacity-pending')),original);
 await renderAct(async()=>{finish({accepted:true});await pending});assert.match(JSON.stringify(s.root.toJSON()),/not confirmed|could not|not be confirmed/i);assert.equal(button(s.root,'Check the same save').props.disabled,false);
});
test('settings17-controls.capacity malformed accepted ACK cannot erase the original token',async()=>{
 const s=await scene(()=>({accepted:true}));await edit(s.root);await click(s.root,'Save model-capacity settings');assert.ok(storage.get('amplifier-model-capacity-pending'));assert.ok(button(s.root,'Check the same save'));assert.equal(s.calls.filter(c=>c.action==='modelCapacity.set').length,1);
});
test('settings17-controls.capacity storage write denial sends no save',async()=>{
 const s=await scene(()=>({accepted:true,result:{...initial,revision:4}}));await edit(s.root);deniedWrite=true;await click(s.root,'Save model-capacity settings');assert.equal(s.calls.filter(c=>c.action==='modelCapacity.set').length,0);assert.match(JSON.stringify(s.root.toJSON()),/storage|retain/i);
});
test('settings17-controls.capacity storage read denial cannot allow a fresh operation',async()=>{
 deniedRead=true;const s=await scene(()=>({accepted:true,result:initial}));await edit(s.root);assert.equal(button(s.root,'Save model-capacity settings').props.disabled,true);assert.match(JSON.stringify(s.root.toJSON()),/storage|retain/i);assert.equal(s.calls.filter(c=>c.action==='modelCapacity.set').length,0);
});
test('settings17-controls.capacity unconfirmed403 is not a proven refusal',async()=>{
 const s=await scene(()=>{throw Object.assign(Error('Unconfirmed response'),{status:403,requestPath:'/api/actions',unconfirmed:true})});await edit(s.root);await click(s.root,'Save model-capacity settings');const token=storage.get('amplifier-model-capacity-pending');assert.ok(token);await click(s.root,'Check the same save');assert.deepEqual(s.calls.filter(c=>c.action==='modelCapacity.set')[0],s.calls.filter(c=>c.action==='modelCapacity.set')[1]);
});
test('settings17-controls.capacity unsent storage-denied edits can be discarded without clearing storage',async()=>{
 const s=await scene(()=>{throw Error('Must not send')});await edit(s.root);deniedWrite=true;await click(s.root,'Save model-capacity settings');let discarded;await renderAct(async()=>{discarded=s.entry.discard()});assert.notEqual(discarded,false);assert.equal(s.calls.filter(c=>c.action==='modelCapacity.set').length,0);assert.equal(s.root.root.findByProps({id:'model-capacity-max-waiting'}).props.value,256);
});
test('settings17-controls.capacity confirmed save and failed record removal remain distinct',async()=>{
 const s=await scene((action,args)=>({accepted:true,result:{revision:4,maxWaitingCalls:args.maxWaitingCalls,waitTimeoutSeconds:args.waitTimeoutSeconds}}));await edit(s.root);deniedRemove=true;await click(s.root,'Save model-capacity settings');const text=JSON.stringify(s.root.toJSON());assert.match(text,/save is confirmed/);assert.doesNotMatch(text,/save is not confirmed/);assert.ok(storage.get('amplifier-model-capacity-pending'));assert.equal(button(s.root,'Check the same save').props.disabled,true);assert.equal(s.calls.filter(c=>c.action==='modelCapacity.set').length,1);
});
for(const result of [{revision:'4',maxWaitingCalls:777,waitTimeoutSeconds:60},{revision:2,maxWaitingCalls:777,waitTimeoutSeconds:60},{revision:4,maxWaitingCalls:778,waitTimeoutSeconds:60},{revision:4,maxWaitingCalls:777,waitTimeoutSeconds:61}]){
 test('settings17-controls.capacity mismatched ACK retains exact original '+JSON.stringify(result),async()=>{
  const s=await scene(()=>({accepted:true,result}));await edit(s.root);await click(s.root,'Save model-capacity settings');await click(s.root,'Check the same save');assert.deepEqual(s.calls.filter(c=>c.action==='modelCapacity.set')[0],s.calls.filter(c=>c.action==='modelCapacity.set')[1]);assert.ok(storage.get('amplifier-model-capacity-pending'));
 });
}
for(const error of [{status:409,requestPath:'/api/actions'},{status:403},{status:403,requestPath:'/api/state'},{status:403,requestPath:'/api/actions',receipt:{requestId:'original'}}]){
 test('settings17-controls.capacity refusal classification '+JSON.stringify(error),async()=>{
  const s=await scene(()=>{throw Object.assign(Error('Synthetic refusal'),error)});await edit(s.root);await click(s.root,'Save model-capacity settings');const retained=error.requestPath!=='/api/actions'||!!error.receipt;assert.equal(!!storage.get('amplifier-model-capacity-pending'),retained);if(retained){await click(s.root,'Check the same save');assert.deepEqual(s.calls.filter(c=>c.action==='modelCapacity.set')[0],s.calls.filter(c=>c.action==='modelCapacity.set')[1])}
 });
}
test('settings17-controls.capacity explicit non-action accepted:false error retains original outcome',async()=>{
 const s=await scene(()=>{throw Object.assign(Error('Post-action state read refused'),{status:403,accepted:false,requestPath:'/api/state'})});
 await edit(s.root);await click(s.root,'Save model-capacity settings');
 const original=storage.get('amplifier-model-capacity-pending');assert.ok(original,'A state-read refusal is not proof the save was refused');
 assert.equal(s.entry.discard(),false);await click(s.root,'Check the same save');
 assert.equal(storage.get('amplifier-model-capacity-pending'),original);
 assert.deepEqual(s.calls.filter(c=>c.action==='modelCapacity.set')[0],s.calls.filter(c=>c.action==='modelCapacity.set')[1]);
});
test('settings17-controls.capacity duplicate events before React commit dispatch once',async()=>{
 let finish;const s=await scene(()=>new Promise(resolve=>finish=resolve));await edit(s.root);const submit=button(s.root,'Save model-capacity settings').props.onClick;let first;
 await renderAct(async()=>{first=submit();submit();assert.equal(s.entry.discard(),false)});assert.equal(s.calls.filter(c=>c.action==='modelCapacity.set').length,1);await renderAct(async()=>{finish({accepted:true});await first});
});
test('settings17-controls.capacity proven stale refusal retains draft until explicit discard',async()=>{
 let root,read=0;const dispatch=async action=>{
  if(action==='modelCapacity.read')return {accepted:true,result:read++?{...initial,revision:4,maxWaitingCalls:400}:initial};
  throw Object.assign(Error('Settings changed'),{status:409,accepted:false,requestPath:'/api/actions'});
 };
 await renderAct(async()=>{root=create(React.createElement(ModelCapacitySettings,{act:dispatch}))});roots.push(root);
 await edit(root);await click(root,'Save model-capacity settings');assert.equal(storage.size,0);await click(root,'Reload saved settings');assert.equal(root.root.findByProps({id:'model-capacity-max-waiting'}).props.value,777);assert.equal(button(root,'Save model-capacity settings').props.disabled,true);await click(root,'Discard edits and use saved settings');assert.equal(root.root.findByProps({id:'model-capacity-max-waiting'}).props.value,400);
});
