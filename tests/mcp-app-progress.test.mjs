import test from 'node:test';
import assert from 'node:assert/strict';
import {keepMcpRequestAlive} from '../src/mcp-app-progress.js';
test('SDK request heartbeat accepts zero token and stops on exact signal without cancelling tool work',()=>{
 const messages=[],callbacks=new Map();let serial=0;
 const timers={setInterval:(fn,delay)=>{assert.equal(delay,10000);callbacks.set(++serial,fn);return serial;},clearInterval:id=>callbacks.delete(id)};
 const controller=new AbortController();
 const stop=keepMcpRequestAlive({_meta:{progressToken:0},notify:value=>messages.push(value)},controller.signal,{timers});
 const tick=callbacks.get(1);tick();tick();
 assert.deepEqual(messages.map(value=>value.params),[{progressToken:0,progress:1},{progressToken:0,progress:2}]);
 controller.abort();tick();stop();assert.equal(callbacks.size,0);assert.equal(messages.length,2);
 assert.ok(messages.every(value=>value.method==='notifications/progress'));
});
test('failed heartbeat and settlement end observation; absent tokens create no timer',async()=>{
 let tick,removed=0,created=0;
 const timers={setInterval:fn=>{created++;tick=fn;return 1},clearInterval:()=>removed++};
 keepMcpRequestAlive({},undefined,{timers})();assert.equal(created,0);
 const stop=keepMcpRequestAlive({_meta:{progressToken:'token'},notify:()=>Promise.reject(Error('closed'))},undefined,{timers});
 tick();await Promise.resolve();stop();assert.equal(removed,1);
 const syncStop=keepMcpRequestAlive({_meta:{progressToken:'token'},notify:()=>{throw Error('closed')}},undefined,{timers});
 tick();syncStop();assert.equal(removed,2);
});