import {test} from 'node:test';
import assert from 'node:assert/strict';
import {changedFrontend,reloadWhenSaved} from '../src/app-reload.js';
import {registerMcpRetirement,retireMcpAppsForReload} from '../src/mcp-app-teardown.js';
test('only a different valid installed frontend prompts reload, including a same-version rebuild',()=>{
 const loaded={id:'aaaaaaaaaaaaaaaa',version:'0.20.15'};
 assert.equal(changedFrontend(loaded,{id:'bbbbbbbbbbbbbbbb',version:'0.20.15'}),true);
 assert.equal(changedFrontend(loaded,{...loaded,version:'0.20.16'}),true);
 assert.equal(changedFrontend(loaded,{...loaded}),false);
 for(const value of [null,{}, {id:'dev'},{id:'unknown'}])assert.equal(changedFrontend(loaded,value),false);
 assert.equal(changedFrontend({id:'dev'},loaded),false);
});
test('reload waits for saves and refuses to reload after a failed save',async()=>{
 const events=[];let finish;const saved=new Promise(resolve=>finish=resolve);
 const pending=reloadWhenSaved({prepare:()=>saved,reload:()=>events.push('reload')});
 assert.deepEqual(events,[]);finish();await pending;assert.deepEqual(events,['reload']);
 await assert.rejects(reloadWhenSaved({prepare:async()=>{throw Error('offline')},reload:()=>events.push('lost draft')}),/offline/);
 assert.deepEqual(events,['reload']);
});
test('controlled reload saves then awaits mounted App retirement including a newly mounted owner',async()=>{
 const events=[];let finish;const held=new Promise(resolve=>finish=resolve);
 const remove=registerMcpRetirement(()=>{events.push('teardown');return held});
 let removeNew;
 try{
  const reloading=reloadWhenSaved({prepare:async()=>events.push('saved'),retire:retireMcpAppsForReload,reload:()=>events.push('reload')});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(events,['saved','teardown']);
  removeNew=registerMcpRetirement(async()=>events.push('new teardown'));
  finish();await reloading;
  assert.deepEqual(events,['saved','teardown','new teardown','reload']);
 }finally{remove();removeNew?.();}
});
test('failed save or late dirty guard never starts App retirement',async()=>{
 let retires=0,checks=0;
 const remove=registerMcpRetirement(()=>{retires++});
 try{
  await assert.rejects(reloadWhenSaved({prepare:async()=>{throw Error('failed')},retire:retireMcpAppsForReload,reload:()=>assert.fail()}),/failed/);
  await assert.rejects(reloadWhenSaved({prepare:async()=>{},assertReady:()=>{if(++checks===2)throw Error('dirty')},retire:retireMcpAppsForReload,reload:()=>assert.fail()}),/dirty/);
  assert.equal(retires,0);
 }finally{remove()}
});
