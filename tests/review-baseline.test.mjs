// Execute the actual bounded full-state callback, not a copied listener.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createStreamStateReader} from '../src/state-transport.js';
import * as api from '../src/api.js';
const main=readFileSync(new URL('../src/main.jsx',import.meta.url),'utf8');
const callback=main.split("source.addEventListener('state',")[1]?.split("source.addEventListener('state-delta'")[0]?.trim();
assert.ok(callback?.endsWith(');'),'Find the production full-state callback');
const expression=callback.slice(0,-2);
const deltaCallback=main.split("source.addEventListener('state-delta',")[1]?.split("source.addEventListener('shell'")[0]?.trim();
assert.ok(deltaCallback?.endsWith(');'));
function trackedStream(){
 const reader=createStreamStateReader();let frame;
 return {
  baseline:snapshot=>frame=reader.baseline(snapshot),
  advance:delta=>frame=reader.advance(delta),
  current:()=>frame,
 };
}
function listener({admit=()=>true,confirm=()=>true}={}){
 const events=[],authentication=[];
 const receive=new Function('acceptState','confirmAuthenticationBaseline','stream','setAuthenticationRequired',`
  let alive=true,restarting=false,historyBaseline=true,authenticationBaselineNeeded=true,retryTimer;
  const latest={current:{}},clientId='private',streamAuthentication=4,timer=0;
  const authenticationBoundary=()=>({generation:streamAuthentication}),bindCatalog=()=>{};
  const streamRecovery={current:{}},setStreamClient=()=>{},reconnected=()=>{},setError=()=>{},clearTimeout=()=>{};
  const recoverReviewBaseline=()=>{};
  return ${expression};
 `)((next,options)=>{events.push('admit');return admit(next,options)},(client,generation)=>{events.push('confirm');return confirm(client,generation)},trackedStream(),value=>authentication.push(value));
 return {receive,events,authentication};
}
const frame=()=>({sessions:[],revision:1,view:{},client:{id:'private',historyScope:'account',hostInstanceId:'host'}});
test('review readiness confirms only after valid full state is admitted',()=>{
 const {receive,events,authentication}=listener();
 receive({data:{client:frame().client}});
 assert.deepEqual(events,[],'matching identity alone is not a valid full snapshot');
 assert.deepEqual(authentication,[],'unconfirmed state cannot clear the sign-in notice');
 receive({data:frame()});
 assert.deepEqual(events,['admit','confirm']);
 assert.deepEqual(authentication,[false],'accepted authenticated state clears the sign-in notice');
});

test('older full transport baseline stays available for its valid following delta without reopening authentication',()=>{
 let reconnects=0,confirmations=0;const presentations=[],authentication=[];
 const h=new Function('stream','acceptState','confirmAuthenticationBaseline','reconnect','setAuthenticationRequired',`
  let alive=true,restarting=false,historyBaseline=true,authenticationBaselineNeeded=true,retryTimer;
  const latest={current:{revision:6}},clientId='private',streamAuthentication=4,timer=0;
  const authenticationBoundary=()=>({generation:streamAuthentication}),bindCatalog=()=>{},actionCatalog={clear:()=>{}};
  const streamRecovery={current:{}},setStreamClient=()=>{},reconnected=()=>{},setError=()=>{},clearTimeout=()=>{},setFeedbackEventStream=()=>{},setConnected=()=>{};
  const source={close:()=>reconnect()},setBootAttempt=()=>reconnect();
  const recoverReviewBaseline=()=>{};
  return {receive:${expression},delta:${deltaCallback.slice(0,-2)},transport:stream.current};
 `)(trackedStream(),next=>{if(next.revision<6)return false;presentations.push(next.revision);return true},()=>{confirmations++;return true},()=>reconnects++,value=>authentication.push(value));
 h.receive({data:{...frame(),revision:5}});
 assert.equal(confirmations,0,'ignored presentation cannot confirm auth readiness');
 assert.equal(h.transport()?.revision,5,'validated transport R is independent of presentation HTTP R+1');
 h.delta({data:{baseRevision:5,revision:6,changes:[{path:['revision'],value:6}]}});
 assert.equal(h.transport()?.revision,6);assert.equal(reconnects,0);
 assert.deepEqual(presentations,[6]);assert.equal(confirmations,0,'a delta is not a full authenticated baseline');
 assert.deepEqual(authentication,[]);
 h.receive({data:{...frame(),revision:7}});
 assert.equal(confirmations,1);
 assert.deepEqual(authentication,[false]);
});
test('failed state admission and an unconfirmed first identity do not consume review readiness',()=>{
 let reject=true,confirmed=false;
 const {receive,events}=listener({admit:()=>{if(reject)throw Error('Malformed content');return true},confirm:()=>confirmed});
 receive({data:frame()});assert.deepEqual(events,['admit']);
 reject=false;receive({data:frame()});assert.deepEqual(events,['admit','admit','confirm']);
 confirmed=true;receive({data:frame()});
 assert.deepEqual(events,['admit','admit','confirm','admit','confirm']);
 receive({data:frame()});assert.equal(events.filter(row=>row==='confirm').length,2);
});
test('stale state and foreign private-client frames cannot release review readiness',()=>{
 let stale=true;
 const {receive,events}=listener({admit:()=>!stale});
 receive({data:frame()});assert.deepEqual(events,['admit']);
 stale=false;receive({data:{...frame(),client:{...frame().client,id:'another-browser'}}});
 assert.deepEqual(events,['admit','admit']);
 receive({data:frame()});assert.deepEqual(events,['admit','admit','admit','confirm']);
});

// Execute the whole production transport setup so its recovery closure and
// automatic callbacks, not a manually injected rescue frame, own this race.
const transportStart=main.indexOf('   const bindCatalog=frame=>');
const transportEnd=main.indexOf('\n  }).catch(e=>{',transportStart);
assert.ok(transportStart>=0&&transportEnd>transportStart,'Find the complete attached transport setup');
const transportSetup=main.slice(transportStart,transportEnd);
function recoveryTransport({request,admit,confirm=api.confirmAuthenticationBaseline}){
 const handlers={},latest={current:{...frame(),revision:6}},timers=[],cleared=[],authentication=[],deadline=new AbortController();
 let epoch=api.authenticationBoundary().generation,restarts=0;
 const h=new Function('request','acceptState','confirmAuthenticationBaseline','authenticationBoundary','createStreamStateReader','latest','handlers','timers','cleared','deadline','restarted','setAuthenticationRequired',`
  let alive=true,source,retryTimer,restarting=false;const controller=new AbortController(),clientId='private',timer='startup';
  const streamRecovery={current:{delay:2000}},attachment={transports:[]};
  const actionCatalog={select:()=>{},clear:()=>{}},suggestionScope=frame=>frame.client?.historyScope;
  const document={hidden:false},window={dispatchEvent:()=>{}},capabilityStopFence={current:{reconcile:()=>{}}},viewReporter={current:{invalidate:()=>{}}},publishView=()=>{};
  const setStreamClient=()=>{},reconnected=()=>{},setError=()=>{},clearTimeout=id=>{cleared.push(id);if(typeof id==='number'&&timers[id-1])timers[id-1].cancelled=true},setFeedbackEventStream=()=>{},setConnected=()=>{},setBootAttempt=()=>restarted();
  const setTimeout=(fn,delay)=>{timers.push({fn,delay,cancelled:false});return timers.length},restart=()=>restarted();
  const RealAbortSignal=globalThis.AbortSignal,AbortSignal={any:RealAbortSignal.any.bind(RealAbortSignal),timeout:delay=>{if(delay!==1500)throw Error('Expected bounded read');return deadline.signal}};
  const createStateStream=()=>({addEventListener:(name,fn)=>handlers[name]=fn,close:()=>restarted(),readyState:1});
  const clientUrl=path=>path;
  ${transportSetup}
  return {full:handlers.state,delta:handlers['state-delta'],transport:stream.current,
   recovery:()=>typeof reviewBaselineRecovery==='undefined'?Promise.resolve():reviewBaselineRecovery,
   end:()=>{alive=false;controller.abort()},newConnection:()=>source.onopen(),error:(readyState=1)=>{source.readyState=readyState;source.onerror()},
   startup:()=>{if(!cleared.includes(timer))controller.abort()},signal:controller.signal};
 `)(request,next=>{if(admit)return admit(next,latest);if(next.revision<latest.current.revision)return false;latest.current=next;return true},
 confirm,api.authenticationBoundary,trackedStream,latest,handlers,timers,cleared,deadline,()=>restarts++,value=>authentication.push(value));
 return {...h,latest,timers,cleared,authentication,timeout:()=>deadline.abort(),restarts:()=>restarts,epoch};
}
test('an auth-changed older baseline automatically recovers an accepted full snapshot while healthy deltas continue',async()=>{
 const oldFetch=globalThis.fetch,client={...frame().client,historyScope:'automatic-account'},reads=[];
 let release;
 try{
  globalThis.fetch=async()=>new Response('{"error":"Expired"}',{status:401});await assert.rejects(api.request('/api/state'));
  globalThis.fetch=async()=>new Response('{}',{headers:{'X-Amplifier-History-Scope':client.historyScope}});await api.request('/api/state');
  assert.equal(api.authenticationBoundary().baseline,null);
  const h=recoveryTransport({request:(path,options)=>{reads.push({path,options});return api.request(path,options)}});
  h.latest.current={...frame(),client,revision:6};
  globalThis.fetch=()=>new Promise(resolve=>release=resolve);
  h.full({data:{...frame(),client,revision:5}});
  h.delta({data:{baseRevision:5,revision:6,changes:[{path:['revision'],value:6}]}});
  h.delta({data:{baseRevision:6,revision:7,changes:[{path:['revision'],value:7}]}});
  assert.equal(h.transport().revision,7);assert.equal(h.restarts(),0);
  assert.deepEqual(reads.map(row=>row.path),['/api/state'],'one automatic full read, no manual second state frame');
  assert.equal(api.authenticationBoundary().baseline,null,'deltas do not confirm authentication');
  const pending=api.captureReviewMutation('outputs.comment',client);
  assert.throws(()=>api.assertReviewMutationCurrent(pending,client),error=>error.beforePost===true);
  release(new Response(JSON.stringify({...frame(),client,revision:7}),{headers:{'X-Amplifier-History-Scope':client.historyScope}}));
  await h.recovery();
  assert.equal(api.authenticationBoundary().baseline.scope,client.historyScope);
  assert.doesNotThrow(()=>api.assertReviewMutationCurrent(api.captureReviewMutation('outputs.comment',client),client));
  assert.equal(h.transport().revision,7,'full read must not replace the transport delta chain');
  assert.equal(h.timers.length,0);
  assert.deepEqual(h.authentication,[false],'full recovery clears only the current sign-in notice');
  h.startup();assert.equal(h.signal.aborted,false,'accepted full recovery clears the existing startup deadline');
  assert.ok(reads.every(row=>!row.options?.method||row.options.method==='GET'),'no action/mutation replay');
 }finally{globalThis.fetch=oldFetch}
});

test('deltas may trigger the full read after presentation catches the new owner, but never confirm readiness themselves',async()=>{
 let release,confirmed=0;const reads=[],client={...frame().client,historyScope:'new-presentation-owner'};
 const h=recoveryTransport({request:path=>{reads.push(path);return new Promise(resolve=>release=resolve)},confirm:()=>{confirmed++;return true}});
 h.latest.current={...frame(),client:{...client,historyScope:'previous-presentation-owner'},revision:6};
 h.full({data:{...frame(),client,revision:5}});
 assert.deepEqual(reads,[]);
 h.delta({data:{baseRevision:5,revision:6,changes:[{path:['revision'],value:6}]}});
 assert.equal(confirmed,0);
 assert.deepEqual(reads,['/api/state'],'read waits until its captured client owns presentation');
 release({...frame(),client,revision:6});await h.recovery();
 assert.equal(confirmed,1);
 assert.equal(h.transport().revision,6);
});

for(const mismatch of ['account','host','client','stale','malformed','failure','timeout'])test(`automatic full-read ${mismatch} cannot confirm readiness and schedules one bounded read-only transport recovery`,async()=>{
 const reads=[];let release,confirmed=0;
 const h=recoveryTransport({request:(path,options)=>{reads.push(path);return new Promise((resolve,reject)=>{release=resolve;if(mismatch==='failure')release=()=>reject(Error('Synthetic failed GET'));options.signal.addEventListener('abort',()=>reject(new DOMException('Timed out','AbortError')),{once:true})})},confirm:()=>{confirmed++;return true}});
 const c={...frame().client,historyScope:'recovery-'+mismatch};
 h.latest.current={...frame(),client:c,revision:6};
 h.full({data:{...frame(),client:c,revision:5}});
 h.full({data:{...frame(),client:c,revision:5}});
 assert.deepEqual(reads,['/api/state'],'duplicate old full frames do not start another read');
 const next={...frame(),client:{...c},revision:mismatch==='stale'?5:6};
 if(mismatch==='account')next.client.historyScope='foreign-account';
 if(mismatch==='host')next.client.hostInstanceId='foreign-host';
 if(mismatch==='client')next.client.id='foreign-browser';
 if(mismatch==='timeout')h.timeout();else release(mismatch==='malformed'?null:next);await h.recovery();
 assert.equal(confirmed,0);assert.equal(h.timers.length,1);assert.deepEqual(h.authentication,[]);
 assert.equal(h.timers[0].delay,2000);assert.equal(h.restarts(),0);
 assert.equal(h.latest.current.revision,6);
 h.timers[0].fn();assert.equal(h.restarts(),1);
});

test('reopened connection cancels the failed-read fallback and its old callback cannot restart healthy recovery',async()=>{
 let confirmed=0;
 const c={...frame().client,historyScope:'reopened-account'};
 const h=recoveryTransport({request:async()=>{throw Error('Synthetic read failed')},confirm:()=>{confirmed++;return true}});
 h.latest.current={...frame(),client:c,revision:6};
 h.full({data:{...frame(),client:c,revision:5}});await h.recovery();
 assert.equal(h.timers.length,1);
 const staleTimer=h.timers[0];
 h.newConnection();
 assert.equal(staleTimer.cancelled,true);
 h.full({data:{...frame(),client:c,revision:6}});
 assert.equal(confirmed,1);
 staleTimer.fn();assert.equal(h.restarts(),0,'even an already queued timer rechecks captured ownership');
 h.startup();assert.equal(h.signal.aborted,false);
});

test('a CLOSED transport replaces an invalidated full-read fallback with current bounded recovery',async()=>{
 const c={...frame().client,historyScope:'closed-after-fallback'};
 const h=recoveryTransport({request:async()=>{throw Error('Synthetic failed full read')},confirm:()=>true});
 h.latest.current={...frame(),client:c,revision:6};
 h.full({data:{...frame(),client:c,revision:5}});await h.recovery();
 assert.equal(h.timers.length,1);
 const old=h.timers[0];
 h.error(2);
 assert.equal(old.cancelled,true);
 assert.equal(h.timers.length,2,'CLOSED transport still owns a new restart');
 assert.equal(h.timers[1].delay,4000,'reuse the existing exponential backoff');
 old.fn();assert.equal(h.restarts(),0,'invalidated fallback does not restart');
 h.timers[1].fn();assert.equal(h.restarts(),1);
});

for(const invalidation of ['closed','connection','error','account','host','authentication'])test(`late full recovery after ${invalidation} invalidation cannot update another owner or restart`,async()=>{
 let release,confirmed=0;
 const c={...frame().client,historyScope:'late-'+invalidation};
 const h=recoveryTransport({request:()=>new Promise(resolve=>release=resolve),confirm:()=>{confirmed++;return true}});
 h.latest.current={...frame(),client:c,revision:6};
 h.full({data:{...frame(),client:c,revision:5}});
  const pending=h.recovery();assert.equal(typeof pending?.then,'function');
 const oldFetch=globalThis.fetch;
 try{
  if(invalidation==='closed')h.end();
  if(invalidation==='connection')h.newConnection();
  if(invalidation==='error')h.error();
  if(invalidation==='account')h.latest.current={...h.latest.current,client:{...c,historyScope:'replacement-account'}};
  if(invalidation==='host')h.latest.current={...h.latest.current,client:{...c,hostInstanceId:'replacement-host'}};
  if(invalidation==='authentication'){
   globalThis.fetch=async()=>new Response('{"error":"Expired"}',{status:401});
   await assert.rejects(api.request('/api/state'));
  }
  release({...frame(),client:c,revision:7});await pending;
  assert.equal(confirmed,0);assert.equal(h.timers.length,0);assert.equal(h.restarts(),0);assert.deepEqual(h.authentication,[]);
  assert.equal(h.latest.current.revision,6);
 }finally{globalThis.fetch=oldFetch}
});