// Exercise production dispatch + retained command queue + API transport. No host.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as queueApi from '../src/settings-action-queue.js';
import * as api from '../src/api.js';
import {layoutCommand} from '../src/chat-layout-start.js';
import {createSidebarPreferences} from '../src/sidebar-preferences.js';
import {createPendingView} from '../src/pending-view.js';
const main=readFileSync(new URL('../src/main.jsx',import.meta.url),'utf8');
const body=main.split(' const dispatch=useCallback(')[1]?.split('\n },[acceptState,handleEffects,awaitState]);')[0];
assert.ok(body?.includes('enqueueSettings.current(queue,timedExecute'),'Use the production dispatch and queue call');
const ref=current=>({current}),gate=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve}};
const client=()=>({id:'private-client',historyScope:'account-a',hostInstanceId:'host-a'});
async function authenticate(value){
 const old=globalThis.fetch;
 try{globalThis.fetch=async()=>new Response('{}',{headers:{'X-Amplifier-History-Scope':value.historyScope}});await api.request('/api/state');api.confirmAuthenticationBaseline(value,api.authenticationBoundary().generation)}
 finally{globalThis.fetch=old}
}
function setup(initial=client(),{awaitState=async()=>{}}={}){
 const blocked=gate(),latest=ref({client:initial,selectedSessionId:'chat-a',view:{panel:'chat-share'}}),commands=ref(blocked.promise);
 const noop=()=>{},no=()=>false;
 const sidebarPreferences=createSidebarPreferences({storage:()=>undefined});
 const env={...queueApi,...api,layoutCommand,sidebarPreferences,latest,commandQueue:commands,providerReadQueue:ref(Promise.resolve()),enqueueSettings:ref(queueApi.createSettingsActionQueue()),
  layoutStarts:ref({resume:noop,begin:()=>null,manual:noop}),clientResume:()=>null,layoutChoice:ref(null),suggestionFence:ref(null),
  deliveryAuthentication:ref(0),isCapabilityCardAction:no,isNavigationAction:no,usesNavigationQueue:no,archiveRevision:ref(0),
  settingsNavigation:ref(null),workspaceSettingsNavigation:ref(null),canvasDirtyBarrier:ref(null),canvasInputRevision:ref(0),
  pendingView:ref(createPendingView()),actionFeedback:ref({begin:()=>noop}),trackAction:()=>noop,
  navigationQueue:ref(Promise.resolve()),voiceControlQueue:ref(Promise.resolve()),canvasVisibilityQueue:ref(Promise.resolve()),reviewQueue:ref(Promise.resolve()),sendQueue:ref(Promise.resolve()),capabilityCardQueue:ref(Promise.resolve()),
  handledActionResults:ref(new WeakSet()),handleEffects:noop,acceptState:noop,awaitState,recordActionTiming:noop,stopFailureOutcome:noop,
  setState:noop,serverState:ref(null),conversationNavigation:ref({settleFocus:noop}),destinationHistory:ref({}),capabilityStopFence:ref({}),
  captureReviewMutation:api.captureReviewMutation,assertReviewMutationCurrent:api.assertReviewMutationCurrent};
 const dispatch=new Function(...Object.keys(env),`let dispatch; dispatch=${body}\n }; return dispatch;`)(...Object.values(env));
 return {dispatch,latest,blocked,commands,sidebarPreferences};
}
const mutations=[['session.threadDisplay',{id:'child',mode:'primary',expectedRevision:4}],['session.shareCreate',{id:'snapshot-private',contentHash:'a'.repeat(64),visibility:'anyone_with_link'}],['session.shareRevoke',{id:'snapshot-private'}],...['outputs.attach','outputs.write','outputs.review','outputs.comment','outputs.unlink','outputs.relink'].map(action=>[action,{sessionId:'chat-a',id:'output-private',body:'PRIVATE REVIEW NOTE'}])];
for(const [action,args] of mutations)for(const change of ['host','account','auth-expiry'])test(`queued ${action} refuses ${change} replacement before any POST`,async()=>{
 const oldFetch=globalThis.fetch,posts=[];const h=setup();
 try{
  await authenticate(h.latest.current.client);
  globalThis.fetch=async(path,options)=>{if(options?.method==='POST')posts.push({path,options});return new Response('{"accepted":true,"result":{"id":"ok"}}')};
  const pending=h.dispatch(action,args);
  assert.deepEqual(posts,[],'held behind the real retained queue');
  if(change==='auth-expiry'){
   globalThis.fetch=async()=>new Response('{"error":"Expired"}',{status:401});
   await assert.rejects(api.request('/api/state'));
  }else h.latest.current={...h.latest.current,client:{...h.latest.current.client,[change==='host'?'hostInstanceId':'historyScope']:'replacement'}};
  globalThis.fetch=async(path,options)=>{if(options?.method==='POST')posts.push({path,options});return new Response('{"accepted":true,"result":{"id":"ok"}}')};
  h.blocked.resolve();
  await assert.rejects(pending,error=>{assert.doesNotMatch(JSON.stringify(error)+error.message,/PRIVATE REVIEW NOTE|snapshot-private|output-private/);return error.accepted===false&&error.beforePost===true});
  assert.deepEqual(posts,[],'no payload reaches fetch under replacement credentials');
 }finally{globalThis.fetch=oldFetch}
});

test('queued review for an explicit old chat survives panel close and ordinary chat navigation',async()=>{
 const oldFetch=globalThis.fetch,posts=[];const h=setup();
 try{
  await authenticate(h.latest.current.client);
  globalThis.fetch=async(path,options)=>{posts.push(JSON.parse(options.body));return new Response('{"accepted":true,"result":{"id":"stored-note"}}')};
  const pending=h.dispatch('outputs.comment',{sessionId:'chat-a',id:'old-chat-output',body:'Reviewed in chat A'});
  h.latest.current={...h.latest.current,selectedSessionId:'chat-b',view:{panel:null}};
  h.blocked.resolve();await pending;
  assert.equal(posts.length,1);assert.equal(posts[0].args.sessionId,'chat-a');assert.equal(posts[0].args.body,'Reviewed in chat A');
 }finally{globalThis.fetch=oldFetch}
});

test('an already POSTed review mutation is not cancelled or repeated by later authentication changes',async()=>{
 const oldFetch=globalThis.fetch,posted=gate(),response=gate(),h=setup();let posts=0;
 try{
  await authenticate(h.latest.current.client);
  globalThis.fetch=async()=>{posts++;posted.resolve();return response.promise};
  const pending=h.dispatch('outputs.comment',{sessionId:'chat-a',id:'sent-output',body:'Sent original payload'});
  h.blocked.resolve();await posted.promise;
  globalThis.fetch=async()=>new Response('{"error":"Expired"}',{status:401});
  await assert.rejects(api.request('/api/state'));
  h.latest.current={...h.latest.current,client:{...h.latest.current.client,hostInstanceId:'later-host'}};
  response.resolve(new Response('{"accepted":true,"result":{"id":"stored-original"}}'));
  assert.equal((await pending).accepted,true);assert.equal(posts,1);
 }finally{globalThis.fetch=oldFetch}
});

test('a review boundary is checked after meta.before, not merely on dequeue',async()=>{
 const old=globalThis.fetch,h=setup(),before=gate(),entered=gate();let posts=0;
 try{
  await authenticate(h.latest.current.client);
  globalThis.fetch=async()=>{posts++;return new Response('{"accepted":true}')};
  const barrier={then(resolve,reject){entered.resolve();return before.promise.then(resolve,reject)}};
  const pending=h.dispatch('outputs.write',{sessionId:'chat-a',content:'PRIVATE BEFORE PAYLOAD'},{before:barrier});
  h.blocked.resolve();await entered.promise;
  h.latest.current={...h.latest.current,client:{...h.latest.current.client,hostInstanceId:'changed-during-wait'}};
  before.resolve();await assert.rejects(pending,error=>error.beforePost===true);
  assert.equal(posts,0);
 }finally{globalThis.fetch=old}
});

test('API-observed account replacement blocks an old queued mutation while its retained client frame is unchanged',async()=>{
 const old=globalThis.fetch,h=setup();let posts=0;
 try{
  await authenticate(h.latest.current.client);
  const pending=h.dispatch('session.shareCreate',{id:'PRIVATE OLD SNAPSHOT',contentHash:'a'.repeat(64),visibility:'anyone_with_link'});
  globalThis.fetch=async()=>new Response('{}',{headers:{'X-Amplifier-History-Scope':'replacement-from-header'}});
  await api.request('/api/state');
  assert.equal(h.latest.current.client.historyScope,'account-a');
  globalThis.fetch=async()=>{posts++;return new Response('{"accepted":true}')};
  h.blocked.resolve();await assert.rejects(pending,error=>error.beforePost===true);
  assert.equal(posts,0);
 }finally{globalThis.fetch=old}
});

test('current-generation queued review still waits for a confirmed authenticated transport baseline',async()=>{
 const old=globalThis.fetch,h=setup();let posts=0;
 try{
  await authenticate(h.latest.current.client);
  globalThis.fetch=async()=>new Response('{"error":"Expired"}',{status:401});
  await assert.rejects(api.request('/api/state'));
  globalThis.fetch=async()=>new Response('{}',{headers:{'X-Amplifier-History-Scope':h.latest.current.client.historyScope}});
  await api.request('/api/state');
  const pending=h.dispatch('outputs.comment',{sessionId:'chat-a',body:'PRIVATE UNREADY AUTH'});
  globalThis.fetch=async()=>{posts++;return new Response('{"accepted":true}')};
  h.blocked.resolve();await assert.rejects(pending,error=>error.beforePost===true);
  assert.equal(posts,0);
 }finally{globalThis.fetch=old}
});

test('same-account reauthentication still invalidates previously queued review intent',async()=>{
 const old=globalThis.fetch,h=setup();let posts=0;
 try{
  await authenticate(h.latest.current.client);
  const pending=h.dispatch('outputs.comment',{sessionId:'chat-a',body:'PRIVATE OLD AUTH'});
  globalThis.fetch=async()=>new Response('{"error":"Expired"}',{status:401});
  await assert.rejects(api.request('/api/state'));await authenticate(h.latest.current.client);
  globalThis.fetch=async()=>{posts++;return new Response('{"accepted":true}')};
  h.blocked.resolve();await assert.rejects(pending,error=>error.beforePost===true);assert.equal(posts,0);
 }finally{globalThis.fetch=old}
});

test('review queue refuses missing identities, but does not add a guard to passive reads or unrelated actions',async()=>{
 const old=globalThis.fetch,h=setup({id:'incomplete-client'});let posts=0;
 try{
  globalThis.fetch=async()=>{posts++;return new Response('{"accepted":true}')};
  const pending=h.dispatch('outputs.comment',{sessionId:'old-chat',body:'PRIVATE UNBOUND NOTE'});
  h.blocked.resolve();await assert.rejects(pending,error=>error.beforePost===true);assert.equal(posts,0);
  for(const name of ['outputs.read','outputs.list','session.sharePreview','session.shareList','view.update','feedback.submit'])
   assert.equal(api.captureReviewMutation(name,client()),null);
 }finally{globalThis.fetch=old}
});

test('actual dispatch retains a positively accepted sidebar choice when following state confirmation fails',async()=>{
 const old=globalThis.fetch,h=setup(client(),{awaitState:async()=>{throw Error('Synthetic state recovery failure')}});let posts=0;
 try{
  await authenticate(h.latest.current.client);
  globalThis.fetch=async()=>{posts++;return new Response('{"accepted":true,"stateRevision":10,"hostInstanceId":"host-a"}')};
  const pending=h.dispatch('view.update',{patch:{navPinned:false}});
  h.blocked.resolve();await assert.rejects(pending,/Synthetic state recovery failure/);
  assert.equal(posts,1);assert.deepEqual(h.sidebarPreferences.read(client()),{navPinned:false});
 }finally{globalThis.fetch=old}
});
