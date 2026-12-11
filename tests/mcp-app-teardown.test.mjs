import test from 'node:test';
import assert from 'node:assert/strict';
import {createMcpTeardown} from '../src/mcp-app-teardown.js';

test('teardown dispatch is synchronous, deduplicated and precedes closing',async()=>{
  const events=[];let finish;
  const bridge={teardownResource(params,options){events.push(['request',params,options]);return new Promise(resolve=>finish=resolve)},close(){events.push(['close'])}};
  const dispose=createMcpTeardown(bridge),first=dispose();
  assert.deepEqual(events,[['request',{}, {timeout:1000}]]);
  assert.equal(dispose(),first);
  finish({});
  assert.equal(await first,'acknowledged');
  assert.deepEqual(events.at(-1),['close']);
  assert.equal(dispose(),first);
});

test('unresponsive app reaches deadline once without claiming cleanup acknowledgement',async()=>{
  let requests=0,closes=0;
  const dispose=createMcpTeardown({teardownResource(){requests++;return new Promise(()=>{})},close(){closes++;return new Promise(()=>{})}},10);
  assert.equal(await dispose(),'timeout');
  assert.equal(requests,1);assert.equal(closes,1);
});

test('unsupported/rejected/synchronous failure still closes once; close failure is contained',async()=>{
  for(const teardownResource of [()=>Promise.reject(Error('unsupported')),()=>{throw Error('failed')}]){
    let closes=0;
    const dispose=createMcpTeardown({teardownResource,close(){closes++;throw Error('close failed')}},10);
    assert.equal(await dispose(),'failed');assert.equal(closes,1);
  }
});