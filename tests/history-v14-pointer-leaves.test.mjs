// T09 exact timer boundaries are component evidence, not physical pen evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,cacheDir:process.env.HISTORY_UI_OUTPUT?process.env.HISTORY_UI_OUTPUT+'/pointer-vite-cache':undefined,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {DestinationHistory}=await vite.ssrLoadModule('/src/destination-history.jsx');
const previous=globalThis.document;
globalThis.document={activeElement:null,addEventListener(){},removeEventListener(){}};
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(async()=>{globalThis.document=previous;await vite.close()});
const entries=[{key:'chronological-first',kind:'chat',id:'place-a',label:'Literal A'},{key:'chronological-last',kind:'chat',id:'place-b',label:'Literal B'}];
const history={ready:true,entries,recent:[...entries].reverse(),current:entries[1],cursor:1,backKey:entries[0].key};
// Exercise production timers without wall time or Node's intermittent exact-deadline mock.
function clock(t){
 let now=0;const jobs=new Map(),delays=[],set=globalThis.setTimeout,clear=globalThis.clearTimeout;
 t.mock.method(globalThis,'setTimeout',(fn,delay,...args)=>{if(delay!==450)return set(fn,delay,...args);const key={};delays.push(delay);jobs.set(key,{fn:()=>fn(...args),at:now+delay});return key});
 t.mock.method(globalThis,'clearTimeout',key=>jobs.has(key)?jobs.delete(key):clear(key));
 return {delays,tick(ms){now+=ms;for(;;){const next=[...jobs].filter(([,job])=>job.at<=now).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;jobs.delete(next[0]);next[1].fn()}},restore(){jobs.clear();t.mock.restoreAll()}};
}
for(const pointerType of ['mouse','pen']){
 for(const movement of [0,8,8.001]){
  test(`T09 ${pointerType} movement ${movement}:449/450 exact boundary and follow-up click`,async t=>{
   const time=clock(t);let root;const calls=[];
   await act(async()=>{root=create(React.createElement(DestinationHistory,{history,onVisit:key=>calls.push(key),onRecent:()=>assert.fail('not a place')}))});
   const arrow=()=>root.root.findByProps({'aria-label':'Back in navigation history'});
   const event={pointerType,button:0,clientX:0,clientY:0,currentTarget:{focus(){}}};
   try{
    await act(async()=>{arrow().props.onPointerDown(event);arrow().props.onPointerMove({clientX:movement,clientY:0});time.tick(449)});
    assert.deepEqual(time.delays,[450]);
    assert.equal(root.root.findAllByProps({role:'menu'}).length,0);
    await act(async()=>time.tick(1));
    assert.equal(root.root.findAllByProps({role:'menu'}).length,movement<=8?1:0);
    await act(async()=>{arrow().props.onPointerUp();arrow().props.onClick({preventDefault(){}})});
    assert.deepEqual(calls,movement<=8?[]:['chronological-first']);
   }finally{await act(async()=>root.unmount());time.restore()}
  });
 }
 for(const boundary of [0,449]){
  test(`T09 ${pointerType} release ${boundary} cancels timer and preserves ordinary chronological click`,async t=>{
   const time=clock(t);let root;const calls=[];
   try{
    await act(async()=>{root=create(React.createElement(DestinationHistory,{history,onVisit:key=>calls.push(key)}))});
    const arrow=root.root.findByProps({'aria-label':'Back in navigation history'});
    await act(async()=>{arrow.props.onPointerDown({pointerType,button:0,clientX:0,clientY:0,currentTarget:{focus(){}}});time.tick(boundary);arrow.props.onPointerUp();time.tick(500)});
    assert.deepEqual(time.delays,[450]);
    assert.equal(root.root.findAllByProps({role:'menu'}).length,0);
    await act(async()=>arrow.props.onClick({preventDefault(){}}));assert.deepEqual(calls,['chronological-first']);
   }finally{if(root)await act(async()=>root.unmount());time.restore()}
  });
 }
 for(const button of [1,2]){
  test(`T09 ${pointerType} nonprimary button ${button} never starts hold`,async t=>{
   const time=clock(t);let root;
   try{
    await act(async()=>{root=create(React.createElement(DestinationHistory,{history,onVisit:()=>assert.fail('nonprimary navigation')}))});
    const arrow=root.root.findByProps({'aria-label':'Back in navigation history'});
    await act(async()=>{arrow.props.onPointerDown({pointerType,button,clientX:0,clientY:0,currentTarget:{}});time.tick(900);arrow.props.onPointerUp()});
    assert.deepEqual(time.delays,[]);
    assert.equal(root.root.findAllByProps({role:'menu'}).length,0);
   }finally{if(root)await act(async()=>root.unmount());time.restore()}
  });
 }
}