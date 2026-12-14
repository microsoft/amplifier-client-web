import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {McpSandboxTransport,sandboxDescriptor,SANDBOX_NONCE,PROXY_READY,RESOURCE_READY} from '../src/mcp-app-proxy.js';

const origin='https://sandbox.example',host='https://host.example',nonce='1234567890abcdef1234567890abcdef';
const ready={jsonrpc:'2.0',method:PROXY_READY,params:{_meta:{[SANDBOX_NONCE]:nonce}}};
const descriptor=(url=`${origin}/sandbox.html#${new URLSearchParams({parentOrigin:host,nonce})}`)=>({proxyUrl:url,proxyOrigin:new URL(url).origin,hostOrigin:host,nonce,html:'<p>App</p>',csp:{},permissions:{}});

test('proxy descriptor requires real origin isolation, exact parent/nonce and safe transport',()=>{
 assert.equal(sandboxDescriptor(descriptor(),host).nonce,nonce);
 // Option A: same-hostname different-port is a distinct RFC 6454 origin (for remote/mobile/Tailscale without extra domains).
 const portIsolated=`https://host.example:9443/sandbox.html#${new URLSearchParams({parentOrigin:host,nonce})}`;
 assert.equal(sandboxDescriptor(descriptor(portIsolated),host).proxyOrigin,'https://host.example:9443');
 for(const url of [`${host}/sandbox.html#parentOrigin=${host}&nonce=${nonce}`,`${origin}/sandbox.html#parentOrigin=https://wrong.example&nonce=${nonce}`,`${origin}/sandbox.html?token=secret#parentOrigin=${host}&nonce=${nonce}`,`${origin}/document#parentOrigin=${host}&nonce=${nonce}`,'data:text/html,<p>app</p>'])assert.throws(()=>sandboxDescriptor(descriptor(url),host));
 assert.throws(()=>sandboxDescriptor({...descriptor(),nonce:'other'},host));
 const localHost='http://localhost:8765',localProxy='http://mcp.localhost:8942';
 const local={...descriptor(),hostOrigin:localHost,proxyOrigin:localProxy,proxyUrl:`${localProxy}/sandbox.html#${new URLSearchParams({parentOrigin:localHost,nonce})}`};
 assert.equal(sandboxDescriptor(local,localHost).proxyOrigin,localProxy);
 // Option A: opposite-loopback and different-port loopback origins are valid distinct origins.
 for(const allowed of ['http://127.0.0.1:8942','http://[::1]:8942','http://localhost:8942']){
  assert.equal(sandboxDescriptor({...local,proxyOrigin:allowed,proxyUrl:`${allowed}/sandbox.html#${new URLSearchParams({parentOrigin:localHost,nonce})}`},localHost).proxyOrigin,allowed);
 }
 // Same origin on loopback must still be rejected; non-loopback HTTP must still be rejected.
 for(const rejected of [localHost,'http://mcp.localhost.evil.test:8942','http://remote.example:8942']){
  assert.throws(()=>sandboxDescriptor({...local,proxyOrigin:rejected,proxyUrl:`${rejected}/sandbox.html#${new URLSearchParams({parentOrigin:localHost,nonce})}`},localHost));
 }
 assert.throws(()=>sandboxDescriptor({...local,hostOrigin:host,proxyUrl:`${localProxy}/sandbox.html#${new URLSearchParams({parentOrigin:host,nonce})}`},host),'HTTPS host cannot embed an HTTP local proxy');
});

test('origin-bound official-schema transport rejects foreign/stale frames and preinitialization effects',async()=>{
 const sent=[],received=[],listeners=new Set(),target={postMessage:(message,origin)=>sent.push({message,origin})};
 const events={addEventListener:(_,fn)=>listeners.add(fn),removeEventListener:(_,fn)=>listeners.delete(fn)};
 const transport=new McpSandboxTransport(target,origin,nonce,{events});
 transport.onmessage=message=>received.push(message);
 await transport.start();
 const deliver=(data,{source=target,from=origin}={})=>listeners.forEach(fn=>fn({source,origin:from,data}));
 deliver(ready,{source:{}});deliver(ready,{from:'https://attacker.example'});deliver({...ready,params:{_meta:{[SANDBOX_NONCE]:'old'}}});
 assert.equal(received.length,0);
 await assert.rejects(transport.send({jsonrpc:'2.0',method:RESOURCE_READY,params:{html:'secret'}}),/not ready/);
 deliver(ready);deliver(ready);assert.equal(received.length,1);
 deliver({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'write'}});
 assert.equal(received.length,1);assert.equal(sent.at(-1).message.error.code,-32600);
 await assert.rejects(transport.send({jsonrpc:'2.0',id:90,method:'ui/resource-teardown',params:{}}),/not initialized/);
 await assert.rejects(transport.send({jsonrpc:'2.0',method:'notifications/tools/list_changed'}),/not initialized/);
 deliver({jsonrpc:'2.0',method:'ui/initialize',params:{}});
 deliver({jsonrpc:'2.0',id:91,method:'ui/initialize',params:{}});
 assert.equal(received.length,1,'malformed initialize cannot consume the valid handshake slot');
 deliver({jsonrpc:'2.0',id:2,method:'ui/initialize',params:{protocolVersion:'2026-01-26',appInfo:{name:'fixture',version:'1'},appCapabilities:{}}});
 deliver({jsonrpc:'2.0',method:'ui/notifications/initialized'});
 assert.equal(received.length,2);
 await transport.send({jsonrpc:'2.0',id:2,result:{protocolVersion:'2026-01-26'}});
 deliver({jsonrpc:'2.0',id:92,method:'ui/notifications/initialized',params:{}});
 assert.equal(transport.initialized,false,'initialized must be a notification');
 deliver({jsonrpc:'2.0',method:'ui/notifications/initialized'});
 deliver({jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'write'}},{from:'https://navigated.example'});
 assert.equal(received.length,3);
 deliver({jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'write'}});
 assert.equal(received.length,4);
 deliver({jsonrpc:'2.0',method:RESOURCE_READY,params:{html:'forged'}});
 assert.equal(received.length,4);
 await transport.send({jsonrpc:'2.0',id:3,result:{content:[]}});
 assert.ok(sent.every(row=>row.origin===origin));
 await transport.close();assert.equal(listeners.size,0);
 await assert.rejects(transport.send({jsonrpc:'2.0',id:4,result:{}}),/not ready/);
});

test('actual static relay accepts one bound resource and only its opaque child, never sandbox namespace from child',()=>{
 const listeners={},posted=[],childPosts=[],parent={postMessage:(message,origin)=>posted.push({message,origin})},child={postMessage:(message,origin)=>childPosts.push({message,origin})};
 const inner={setAttribute(){},contentWindow:child};
 const window={parent,addEventListener:(name,fn)=>listeners[name]=fn,removeEventListener:(name,fn)=>{if(listeners[name]===fn)delete listeners[name]}};
 const document={body:{appendChild(){}},createElement:()=>inner};
 vm.runInNewContext(readFileSync(new URL('../public/assets/sandbox-proxy.js',import.meta.url),'utf8'),{window,document,location:{origin,hostname:'sandbox.example',hash:'#'+new URLSearchParams({parentOrigin:host,nonce})},URL,URLSearchParams});
 assert.equal(posted[0].message.method,PROXY_READY);
 const resource={jsonrpc:'2.0',method:RESOURCE_READY,params:{html:'original',_meta:{[SANDBOX_NONCE]:nonce}}};
 const deliver=(source,origin,data)=>listeners.message({source,origin,data});
 deliver({},host,resource);deliver(parent,'https://wrong.example',resource);
 deliver(parent,host,{...resource,params:{html:'old',_meta:{[SANDBOX_NONCE]:'old'}}});
 assert.equal(inner.srcdoc,undefined);
 deliver(parent,host,resource);assert.equal(inner.srcdoc,'original');
 deliver(parent,host,{...resource,params:{...resource.params,html:'replaced'}});assert.equal(inner.srcdoc,'original');
 deliver(child,'null',ready);assert.equal(posted.length,1);
 deliver(child,'null',{jsonrpc:'2.0',method:7});assert.equal(posted.length,1);
 const call={jsonrpc:'2.0',id:4,method:'tools/call',params:{name:'tool'}};
 deliver({},'null',call);deliver(child,origin,call);assert.equal(posted.length,1);
 deliver(child,'null',call);assert.equal(posted.length,2);assert.equal(posted[1].origin,host);
 deliver(parent,host,{jsonrpc:'2.0',id:4,result:{content:[]}});assert.equal(childPosts.length,1);
 listeners.pagehide();assert.equal(listeners.message,undefined);
});

test('static relay admits same-hostname different-port origin while still rejecting same-origin',()=>{
 const run=(proxyOrigin,proxyHost)=>{
  const posted=[];
  const inner={setAttribute(){},contentWindow:{postMessage(){}}};
  const window={parent:{postMessage:(message,target)=>posted.push({message,target})},addEventListener(){},removeEventListener(){}};
  const document={body:{appendChild(){}},createElement:()=>inner};
  vm.runInNewContext(readFileSync(new URL('../public/assets/sandbox-proxy.js',import.meta.url),'utf8'),{window,document,location:{origin:proxyOrigin,hostname:proxyHost,hash:'#'+new URLSearchParams({parentOrigin:host,nonce})},URL,URLSearchParams});
  return posted;
 };
 assert.equal(run('https://host.example:9443','host.example').length,1);
 assert.equal(run(host,'host.example').length,0);
});

test('proxy descriptor validates ordered fallbackProxies candidates and rejects invalid fallbacks',()=>{
 const fbNonce='fedcba0987654321fedcba0987654321';
 const fbOrigin='https://host.example:9443';
 const withFallbacks={
  ...descriptor(),
  fallbackProxies:[{proxyOrigin:fbOrigin,nonce:fbNonce,proxyUrl:`${fbOrigin}/sandbox.html#${new URLSearchParams({parentOrigin:host,nonce:fbNonce})}`}],
 };
 const parsed=sandboxDescriptor(withFallbacks,host);
 assert.equal(parsed.candidates.length,2);
 assert.equal(parsed.candidates[0].proxyOrigin,origin);
 assert.equal(parsed.candidates[1].proxyOrigin,fbOrigin);
 assert.equal(parsed.candidates[1].nonce,fbNonce);
 // Same-origin fallback must be rejected.
 assert.throws(()=>sandboxDescriptor({
  ...descriptor(),
  fallbackProxies:[{proxyOrigin:host,nonce:fbNonce,proxyUrl:`${host}/sandbox.html#${new URLSearchParams({parentOrigin:host,nonce:fbNonce})}`}],
 },host));
});