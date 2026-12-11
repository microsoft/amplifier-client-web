import test from 'node:test';
import assert from 'node:assert/strict';
import {createNativeViewLifecycle,installNativeViewLifecycle} from '../public/native-view-lifecycle.js';
const id='a'.repeat(32),requestId='1'.repeat(32),nextId='2'.repeat(32);
const defer=()=>{let resolve;const promise=new Promise(done=>{resolve=done});return {promise,resolve}};
test('restart returns only correlated readiness after the existing preparation finishes',async()=>{
 const wait=defer();let calls=0;
 const owner=createNativeViewLifecycle({identity:()=>({id}),blocked:()=>null,prepare:()=>{calls++;return wait.promise}});
 const first=owner.prepareRestart(requestId);assert.equal(owner.prepareRestart(requestId),first);assert.equal(calls,1);
 assert.equal((await owner.prepareRestart(nextId)).reason,'not-ready');wait.resolve();
 assert.deepEqual(await first,{version:1,viewId:id,requestId,ready:true});
});
test('current editor/local-effect/storage refusal does not prepare or discard anything',async()=>{
 for(const reason of ['unsaved-editor','local-effect','storage-unavailable']){
  const owner=createNativeViewLifecycle({identity:()=>({id}),blocked:()=>reason,prepare:()=>assert.fail('must not prepare')});
  assert.deepEqual(await owner.prepareRestart(requestId),{version:1,viewId:id,requestId,ready:false,reason});
 }
});
test('cancel, document replacement and disposal invalidate late readiness',async()=>{
 for(const mode of ['cancel','document','dispose']){
  const wait=defer();let current=id;
  const owner=createNativeViewLifecycle({identity:()=>({id:current}),blocked:()=>null,prepare:()=>wait.promise});
  const pending=owner.prepareRestart(requestId);
  if(mode==='cancel')owner.cancelRestart(requestId);else if(mode==='document')current='b'.repeat(32);else owner.dispose();
  wait.resolve();assert.equal((await pending).reason,'cancelled');
 }
});
test('preparation checks current conditions again and never exports exception text',async()=>{
 let reason=null;
 const changed=createNativeViewLifecycle({identity:()=>({id}),blocked:()=>reason,prepare:()=>{reason='unsaved-editor'}});
 assert.equal((await changed.prepareRestart(requestId)).reason,'unsaved-editor');
 const failed=createNativeViewLifecycle({identity:()=>({id}),blocked:()=>null,prepare:()=>{throw Error('private editor content')}});
 assert.deepEqual(await failed.prepareRestart(requestId),{version:1,viewId:id,requestId,ready:false,reason:'preparation-failed'});
});
test('installed native interface has only fixed prepare/cancel methods and is removed on retirement',()=>{
 const browser={},remove=installNativeViewLifecycle(browser,{identity:()=>({id}),blocked:()=>null,prepare:()=>{}});
 assert.deepEqual(Object.keys(browser.amplifierViewLifecycle),['version','prepareRestart','cancelRestart']);
 assert.equal(Object.isFrozen(browser.amplifierViewLifecycle),true);remove();assert.equal(browser.amplifierViewLifecycle,undefined);
});
