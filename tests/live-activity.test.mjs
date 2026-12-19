import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {LiveActivity}=await server.ssrLoadModule('/src/live-activity.jsx');
const {request,resetHostClock}=await server.ssrLoadModule('/src/api.js');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.afterEach(()=>resetHostClock());
test.after(()=>server.close());

test('elapsed ticks render only the activity leaf, stay outside aria-live polite, and stop while hidden or idle',async()=>{
 const original={document:globalThis.document,now:Date.now,interval:globalThis.setInterval,clear:globalThis.clearInterval};
 let now=100000,tick,root,parentRenders=0;const listeners=new Set();
 globalThis.document={hidden:false,addEventListener:(_name,fn)=>listeners.add(fn),removeEventListener:(_name,fn)=>listeners.delete(fn)};
 Date.now=()=>now;globalThis.setInterval=fn=>{tick=fn;return 1};globalThis.clearInterval=()=>{tick=null};
 let session={id:'one',status:'working',activity:{startedAt:100},messages:[{role:'user',createdAt:100}]};
 function Parent(){parentRenders++;return React.createElement(LiveActivity,{session})}
 try{
  await act(async()=>{root=create(React.createElement(Parent))});assert.equal(parentRenders,1);
  const container=root.root.findByProps({className:'a-live-activity'});
  assert.equal(container.props['aria-live'],undefined,'outer container is not a live region');
  const statusNode=root.root.findByProps({role:'status'});
  assert.equal(statusNode.props['aria-live'],'polite');
  const timer=root.root.findByProps({role:'timer'});
  assert.equal(timer.props['aria-live'],'off');
  assert.equal(timer.parent,container,'timer is a sibling of the polite status node, not inside it');
  assert.equal(timer.children[0],'working · 0:00');
  assert.equal(timer.props['aria-label'],'Working for 0 seconds');
  now+=1000;await act(async()=>tick());
  assert.equal(root.root.findByProps({role:'timer'}).children[0],'working · 0:01');
  assert.equal(root.root.findByProps({role:'timer'}).props['aria-label'],'Working for 1 second');
  assert.equal(parentRenders,1);
  document.hidden=true;now+=1000;await act(async()=>tick());
  assert.equal(root.root.findByProps({role:'timer'}).children[0],'working · 0:01');
  document.hidden=false;await act(async()=>listeners.forEach(fn=>fn()));
  assert.equal(root.root.findByProps({role:'timer'}).children[0],'working · 0:02');
  // Reconnect / remount resumes from authoritative server start time rather than resetting to 0:00.
  now+=40000;
  await act(async()=>{root.unmount();root=create(React.createElement(Parent))});
  assert.equal(root.root.findByProps({role:'timer'}).children[0],'working · 0:42');
  assert.equal(root.root.findByProps({role:'timer'}).props['aria-label'],'Working for 42 seconds');
  // Hour rollover renders compact H:MM:SS with a spelled-out accessible label.
  now=100000+3667000;await act(async()=>tick());
  assert.equal(root.root.findByProps({role:'timer'}).children[0],'working · 1:01:07');
  assert.equal(root.root.findByProps({role:'timer'}).props['aria-label'],'Working for 1 hour, 1 minute, 7 seconds');
  session={...session,status:'idle'};await act(async()=>root.update(React.createElement(Parent)));
  assert.equal(root.toJSON(),null);assert.equal(tick,null);assert.equal(listeners.size,0);
 }finally{
  await act(async()=>root?.unmount());resetHostClock();globalThis.document=original.document;Date.now=original.now;
  globalThis.setInterval=original.interval;globalThis.clearInterval=original.clear;
 }
});

test('elapsed timer anchors to the HTTP Date host clock even when the device clock is skewed',async()=>{
 const original={document:globalThis.document,fetch:globalThis.fetch,now:Date.now,perfNow:performance.now.bind(performance),interval:globalThis.setInterval,clear:globalThis.clearInterval};
 let perfMs=5000,tick,root;const listeners=new Set();
 const serverHeader='Sun, 20 Sep 2026 12:01:05 GMT';
 const serverSeconds=Date.parse(serverHeader)/1000;
 globalThis.document={hidden:false,addEventListener:(_name,fn)=>listeners.add(fn),removeEventListener:(_name,fn)=>listeners.delete(fn)};
 // Device clock is 1 hour ahead of the server clock.
 Date.now=()=>(serverSeconds+3600)*1000;
 performance.now=()=>perfMs;
 globalThis.setInterval=fn=>{tick=fn;return 1};globalThis.clearInterval=()=>{tick=null};
 globalThis.fetch=async()=>new Response('{}',{headers:{date:serverHeader}});
 const session={id:'skewed',status:'working',activity:{startedAt:serverSeconds-65},messages:[{role:'user',createdAt:serverSeconds-65}]};
 try{
  await request('/api/state');
  await act(async()=>{root=create(React.createElement(LiveActivity,{session}))});
  assert.equal(root.root.findByProps({role:'timer'}).children[0],'working · 1:05');
  assert.equal(root.root.findByProps({role:'timer'}).props['aria-label'],'Working for 1 minute, 5 seconds');
  perfMs+=3000;await act(async()=>tick());
  assert.equal(root.root.findByProps({role:'timer'}).children[0],'working · 1:08');
  assert.equal(root.root.findByProps({role:'timer'}).props['aria-label'],'Working for 1 minute, 8 seconds');
 }finally{
  await act(async()=>root?.unmount());resetHostClock();globalThis.document=original.document;globalThis.fetch=original.fetch;
  Date.now=original.now;performance.now=original.perfNow;
  globalThis.setInterval=original.interval;globalThis.clearInterval=original.clear;
 }
});