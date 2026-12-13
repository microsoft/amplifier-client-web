import test from 'node:test';
import assert from 'node:assert/strict';
import {transportFailure,noticeFailure,retainUnconfirmed,afterReconnect,connectionNotice,RECONNECT_GRACE_MS} from '../src/connection-notice.js';
test('only known activation is described as an update restart',()=>{
 assert.match(connectionNotice({connected:false,updates:{pendingRestart:{}}}).title,/Updating/);
 assert.match(connectionNotice({connected:false,updates:{phase:'activating',pendingReplacement:{}}}).title,/Updating/);
 for(const updates of [{},{phase:'checking'},{pendingApp:{}},{pendingRestart:{},error:'Restart failed'}])assert.equal(connectionNotice({connected:false,updates}).title,'Reconnecting to Amplifier…');
 assert.equal(connectionNotice({connected:true}),null);
});
test('presentation and check interruptions do not leave unconfirmed action banners',()=>{
 const mutation={code:'transport_unavailable',unconfirmed:true};
 for(const requestAction of ['view.update','attention.read','shell.view.update','updates.check','updates.diagnostics']){
  const failure={...mutation,requestAction};
  assert.equal(noticeFailure(failure),null);
  assert.equal(afterReconnect(failure),null);
  assert.equal(connectionNotice({connected:true,failure}),null);
  assert.equal(failure.unconfirmed,true,'The API receipt is not rewritten');
 }
 const real=noticeFailure({...mutation,requestAction:'workspace.delete'});
 assert.equal(retainUnconfirmed(real,null),real);
});
test('restart feedback clears on a new host baseline without clearing real mutation uncertainty',()=>{
 const before={client:{hostInstanceId:'before'},updates:{pendingRestart:{}}},after={client:{hostInstanceId:'after'}};
 for(const updates of [{pendingRestart:{}},{activation:'installing'},{phase:'activating'}]){
  const failure=noticeFailure({code:'transport_unavailable',unconfirmed:true,requestAction:'updates.install'},{...before,updates});
  assert.equal(connectionNotice({connected:true,updates,failure}),null);
  assert.equal(afterReconnect(failure,before),failure,'An open transport is not restart confirmation');
  assert.equal(afterReconnect(failure,after),null);
  assert.match(connectionNotice({connected:false,updates,failure}).title,/Updating/);
 }
 for(const requestAction of ['conversation.send','workspace.create','workspace.delete']){
  const failure=noticeFailure({code:'transport_unavailable',unconfirmed:true,requestAction},before);
  assert.equal(afterReconnect(failure,after),failure);
  assert.equal(connectionNotice({connected:true,failure}).dismiss,true);
 }
 const outside=noticeFailure({unconfirmed:true,requestAction:'updates.install'},{client:before.client});
 assert.equal(afterReconnect(outside,after),outside,'Do not infer an expected restart from an unrelated host change');
});
test('prolonged disconnection offers recovery instead of indefinite update reassurance',()=>{
 const notice=connectionNotice({connected:false,updates:{pendingRestart:{}},delayed:true});
 assert.equal(notice.retry,true);assert.match(notice.detail,/Check the server status/);assert.equal(notice.error,true);assert.equal(RECONNECT_GRACE_MS,60000);
});
test('reconnection clears transient reads but preserves unconfirmed mutations',()=>{
 const read={code:'transport_unavailable',unconfirmed:false},write={...read,unconfirmed:true};
 assert.ok(transportFailure(read));assert.equal(transportFailure(new TypeError('Failed to fetch')),false);
 assert.equal(afterReconnect(read),null);assert.equal(afterReconnect(write),write);
 assert.equal(retainUnconfirmed(write,read),write);
 assert.equal(connectionNotice({connected:true,failure:write}).dismiss,true);
 assert.match(connectionNotice({connected:true,failure:write}).detail,/nothing was automatically repeated/);
});
