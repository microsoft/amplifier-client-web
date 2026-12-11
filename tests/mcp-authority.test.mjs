import test from 'node:test';
import assert from 'node:assert/strict';
const actions=['smartTools.taskCancel','smartTools.taskUpdate','smartTools.taskRecover','smartTools.taskSubscribe','smartTools.resume','smartTools.skillsSource','smartTools.skillsGrant','smartTools.eventsSubscribe','smartTools.eventsCancel','smartTools.eventsReconnect','smartTools.subscribe'];
test('queued MCP decisions are fenced to their original authenticated host/account generation',async()=>{
 const api=await import('../src/api.js?mcp-authority');
 const client={hostInstanceId:'host',historyScope:'account'};
 for(const action of actions)assert.throws(()=>api.assertReviewMutationCurrent(api.captureReviewMutation(action,client),client),error=>error.beforePost===true);
 api.confirmAuthenticationBaseline(client,api.authenticationBoundary().generation);
 const captured=actions.map(action=>api.captureReviewMutation(action,client));
 captured.forEach(value=>assert.doesNotThrow(()=>api.assertReviewMutationCurrent(value,client)));
 const oldFetch=globalThis.fetch;
 try{
  globalThis.fetch=async()=>new Response('{"error":"Expired"}',{status:401});
  await assert.rejects(api.request('/api/state'));
  captured.forEach(value=>assert.throws(()=>api.assertReviewMutationCurrent(value,client),error=>error.beforePost===true));
 }finally{globalThis.fetch=oldFetch;}
});