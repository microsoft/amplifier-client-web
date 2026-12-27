import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act as renderAct} from 'react';
import {create} from 'react-test-renderer';
import DOMPurify from 'dompurify';
import {createServer} from 'vite';
import {
 computeFitScale,
 computeMaxZoom,
 computeNaturalZoom,
 diagramTransform,
 normalizeDiagramView,
 reconcileViewForFitChange,
 scalePanForResize,
 useDiagramNavigation,
 wheelDeltaPixels,
 wheelZoomFactor,
 zoomTowardPoint,
} from '../src/diagram-navigation.js';

globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

// Lightweight deterministic browser environment harness for testing useDiagramNavigation
// and Diagram lifecycle without touching globals permanently.
function installBrowserEnv(){
 const prev={
  ResizeObserver:globalThis.ResizeObserver,
  requestAnimationFrame:globalThis.requestAnimationFrame,
  cancelAnimationFrame:globalThis.cancelAnimationFrame,
  window:globalThis.window,
  Worker:globalThis.Worker,
 };
 const observers=new Set();
 class MockResizeObserver{
  constructor(cb){this.cb=cb;this.targets=new Set();observers.add(this);}
  observe(target){this.targets.add(target);}
  disconnect(){this.targets.clear();observers.delete(this);}
  trigger(){this.cb([]);}
 }
 const windowListeners=new Map();
 const mockWindow={
  addEventListener(type,fn){
   if(!windowListeners.has(type))windowListeners.set(type,new Set());
   windowListeners.get(type).add(fn);
  },
  removeEventListener(type,fn){
   windowListeners.get(type)?.delete(fn);
  },
  dispatch(type,event){
   for(const fn of [...(windowListeners.get(type)||[])])fn(event);
  },
  listenerCount(type){
   return windowListeners.get(type)?.size||0;
  },
 };
 let nextRaf=1;
 const rafQueue=new Map();
 globalThis.ResizeObserver=MockResizeObserver;
 globalThis.requestAnimationFrame=cb=>{
  const id=nextRaf++;
  rafQueue.set(id,cb);
  return id;
 };
 globalThis.cancelAnimationFrame=id=>{rafQueue.delete(id);};
 globalThis.window=mockWindow;

 const flushRaf=()=>{
  const entries=[...rafQueue.entries()];
  rafQueue.clear();
  for(const [,cb] of entries)cb();
 };
 const triggerResize=()=>{
  for(const obs of [...observers])obs.trigger();
 };
 const createStage=({width=808,height=608,captureThrows=false,captureUnsupported=false}={})=>{
  const listeners=new Map();
  const attrs=new Map();
  const stage={
   clientWidth:width,
   clientHeight:height,
   clientLeft:0,
   clientTop:0,
   attrs,
   released:[],
   captured:[],
   getBoundingClientRect(){return {left:0,top:0,width:this.clientWidth,height:this.clientHeight};},
   addEventListener(type,fn){
    if(!listeners.has(type))listeners.set(type,new Set());
    listeners.get(type).add(fn);
   },
   removeEventListener(type,fn){listeners.get(type)?.delete(fn);},
   dispatch(type,event){
    for(const fn of [...(listeners.get(type)||[])])fn(event);
   },
   setAttribute(k,v){attrs.set(k,String(v));},
   getAttribute(k){return attrs.has(k)?attrs.get(k):null;},
   removeAttribute(k){attrs.delete(k);},
   releasePointerCapture(id){this.released.push(id);},
  };
  if(!captureUnsupported){
   stage.setPointerCapture=id=>{
    if(captureThrows)throw new DOMException('Invalid pointerId','NotFoundError');
    stage.captured.push(id);
   };
  }
  return stage;
 };
 const restore=()=>{
  for(const [k,v] of Object.entries(prev)){
   if(v===undefined)delete globalThis[k];
   else globalThis[k]=v;
  }
 };
 return {mockWindow,flushRaf,triggerResize,createStage,restore};
}

async function mountNav({view={},enabled=true,natural=null,maxZoom=null,settling=false,onSave=null}={}) {
 const saves=[];
 let currentProps={view,enabled,natural,maxZoom,settling};
 let nav,root;
 const save=patch=>{
  saves.push(patch);
  return onSave?onSave(patch):Promise.resolve({accepted:true});
 };
 function Probe(){
  nav=useDiagramNavigation(currentProps.view,save,currentProps.enabled,{
   natural:currentProps.natural,
   maxZoom:currentProps.maxZoom,
   settling:currentProps.settling,
  });
  return null;
 }
 const render=async(next={})=>{
  currentProps={...currentProps,...next};
  await renderAct(async()=>{
   if(root)root.update(React.createElement(Probe));
   else root=create(React.createElement(Probe));
  });
 };
 await render();
 return {
  saves,
  render,
  get current(){return nav;},
  unmount:()=>renderAct(async()=>root.unmount()),
 };
}

test('computeFitScale fits natural dimensions cleanly inside stage bounds',()=>{
 assert.equal(computeFitScale(null,{width:800,height:600}),null);
 assert.equal(computeFitScale({width:0,height:100},{width:800,height:600}),null);
 assert.equal(computeFitScale({width:100,height:100},{width:0,height:600}),null);
 // Large tall DOT graph (e.g., 700x3600) in an 800x600 stage -> fit = 600/3600 = 1/6
 const tallFit=computeFitScale({width:700,height:3600},{width:800,height:600});
 assert.ok(Math.abs(tallFit-600/3600)<1e-9);
 // Small diagram (300x200) in an 800x600 stage -> fit = 800/300 = 2.666...
 const smallFit=computeFitScale({width:300,height:200},{width:800,height:600});
 assert.ok(Math.abs(smallFit-800/300)<1e-9);
});

test('computeMaxZoom adapts to large graphs so >=100% natural scale is always reachable',()=>{
 // Default / invalid fit falls back to 4
 assert.equal(computeMaxZoom(null),4);
 assert.equal(computeMaxZoom(0),4);
 assert.equal(computeMaxZoom(-1),4);
 // Small graph (fit >= 0.5) keeps standard 4x fit ceiling
 assert.equal(computeMaxZoom(1),4);
 assert.equal(computeMaxZoom(0.6),4);
 // Large graph with fit = 0.15 -> 100% natural is 6.67x fit; maxZoom must exceed 1/fit (>= 100% natural, up to 200% natural)
 const largeFit=0.15;
 const largeMax=computeMaxZoom(largeFit);
 assert.ok(largeMax>=1/largeFit,`maxZoom (${largeMax}) must reach >= 100% natural scale (${1/largeFit})`);
 assert.ok(Math.abs(largeMax-2/largeFit)<1e-9,`maxZoom should allow up to 200% natural scale (${2/largeFit})`);
 // Extremely tiny fit (0.01) is capped safely at 64
 assert.equal(computeMaxZoom(0.01),64);
});

test('zoomTowardPoint keeps the exact diagram point under the cursor fixed',()=>{
 const before={zoom:1.5,panX:40,panY:-25};
 const cursorX=120;
 const cursorY=-80;
 // Point p on the unscaled image currently under cursor:
 // screenOffset = pan + p * zoom => p = (cursor - pan) / zoom
 const pX=(cursorX-before.panX)/before.zoom;
 const pY=(cursorY-before.panY)/before.zoom;

 const zoomedIn=zoomTowardPoint(before,3.2,cursorX,cursorY,16);
 assert.equal(zoomedIn.zoom,3.2);
 // After zoom, the same image point p must map back to cursorX, cursorY:
 assert.ok(Math.abs(zoomedIn.panX+pX*zoomedIn.zoom-cursorX)<1e-9);
 assert.ok(Math.abs(zoomedIn.panY+pY*zoomedIn.zoom-cursorY)<1e-9);

 // Zooming back out toward the same point restores the original pan
 const zoomedOut=zoomTowardPoint(zoomedIn,1.5,cursorX,cursorY,16);
 assert.ok(Math.abs(zoomedOut.panX-before.panX)<1e-9);
 assert.ok(Math.abs(zoomedOut.panY-before.panY)<1e-9);

 // Respects custom adaptive maxZoom
 const clamped=zoomTowardPoint(before,25,cursorX,cursorY,12);
 assert.equal(clamped.zoom,12);
 assert.ok(Math.abs(clamped.panX+pX*clamped.zoom-cursorX)<1e-9);
 assert.ok(Math.abs(clamped.panY+pY*clamped.zoom-cursorY)<1e-9);
});

test('normalizeDiagramView preserves persisted zoom above 4 when adaptive maxZoom allows it',()=>{
 assert.deepEqual(normalizeDiagramView({}),{zoom:1,panX:0,panY:0});
 assert.deepEqual(normalizeDiagramView({zoom:8.5,panX:150,panY:-220},12),{zoom:8.5,panX:150,panY:-220});
 // Clamps to effective maxZoom
 assert.deepEqual(normalizeDiagramView({zoom:20,panX:10,panY:20},10),{zoom:10,panX:10,panY:20});
 // Handles NaN / invalid inputs gracefully
 assert.deepEqual(normalizeDiagramView({zoom:NaN,panX:Infinity,panY:'bad'},8),{zoom:1,panX:0,panY:0});
});

test('wheelDeltaPixels and wheelZoomFactor normalize pixel/line/page modes and pinch ctrlKey',()=>{
 assert.equal(wheelDeltaPixels({deltaY:100,deltaMode:0},600),100);
 assert.equal(wheelDeltaPixels({deltaY:3,deltaMode:1},600),48);
 assert.equal(wheelDeltaPixels({deltaY:1,deltaMode:2},600),600);
 // Negative deltaY (wheel up) zooms in (> 1), positive deltaY (wheel down) zooms out (< 1)
 const up=wheelZoomFactor({deltaY:-120,deltaMode:0,ctrlKey:false},600);
 const down=wheelZoomFactor({deltaY:120,deltaMode:0,ctrlKey:false},600);
 assert.ok(up>1&&down<1);
 assert.ok(Math.abs(up*down-1)<1e-9);
 // Trackpad pinch (ctrlKey=true) uses finer sensitivity so small deltas still zoom smoothly
 const pinch=wheelZoomFactor({deltaY:-30,deltaMode:0,ctrlKey:true},600);
 const regular=wheelZoomFactor({deltaY:-30,deltaMode:0,ctrlKey:false},600);
 assert.ok(pinch>regular);
});

test('reconcileViewForFitChange preserves viewed center across limiting-axis resizes and leaves non-limiting-axis resizes untouched',()=>{
 // Height-constrained tall DOT graph (1000 x 3000) in stage 800x480 -> width-only shrink to 640x480
 // fitScale = 480/3000 = 0.16 before AND after -> pan must remain untouched (no spurious drift)
 const tall={width:1000,height:3000};
 const before={zoom:6,panX:200,panY:-150};
 const widthOnly=scalePanForResize(before,{width:800,height:480},{width:640,height:480},tall);
 assert.deepEqual(widthOnly,before);

 // Height shrink 640x480 -> 640x384 changes fitScale from 0.16 to 0.128 (ratio 0.8)
 // Viewed natural center n = -pan / (fit * zoom) must stay invariant:
 const prevFit=computeFitScale(tall,{width:640,height:480});
 const nextFit=computeFitScale(tall,{width:640,height:384});
 const heightShrink=reconcileViewForFitChange(before,prevFit,nextFit,computeMaxZoom(nextFit));
 assert.equal(heightShrink.zoom,before.zoom);
 const centerBeforeX=-before.panX/(prevFit*before.zoom);
 const centerBeforeY=-before.panY/(prevFit*before.zoom);
 const centerAfterX=-heightShrink.panX/(nextFit*heightShrink.zoom);
 const centerAfterY=-heightShrink.panY/(nextFit*heightShrink.zoom);
 assert.ok(Math.abs(centerAfterX-centerBeforeX)<1e-9);
 assert.ok(Math.abs(centerAfterY-centerBeforeY)<1e-9);

 // Viewport grow while at high adaptive zoom clamps zoom to new lower maxZoom AND keeps viewed center invariant
 const shortFit=393/2667;
 const tallFit=613/2667;
 const shortMax=computeMaxZoom(shortFit); // ~13.57
 const tallMax=computeMaxZoom(tallFit);   // ~8.70
 const highZoom={zoom:shortMax,panX:180,panY:-120};
 const grown=reconcileViewForFitChange(highZoom,shortFit,tallFit,tallMax);
 assert.ok(Math.abs(grown.zoom-tallMax)<1e-9,'Zoom must clamp to the new lower adaptive maxZoom');
 const grownCenterX=-grown.panX/(tallFit*grown.zoom);
 const grownCenterY=-grown.panY/(tallFit*grown.zoom);
 assert.ok(Math.abs(grownCenterX-(-highZoom.panX/(shortFit*highZoom.zoom)))<1e-9);
 assert.ok(Math.abs(grownCenterY-(-highZoom.panY/(shortFit*highZoom.zoom)))<1e-9);
});

test('normalizeDiagramView fails closed on negative, NaN, and out-of-bounds persisted views',()=>{
 assert.deepEqual(normalizeDiagramView({zoom:-5,panX:999999,panY:-999999},10),{zoom:1,panX:10000,panY:-10000});
 assert.deepEqual(normalizeDiagramView({zoom:0.01,panX:NaN,panY:undefined},10),{zoom:0.2,panX:0,panY:0});
 assert.deepEqual(normalizeDiagramView(null,10),{zoom:1,panX:0,panY:0});
});

test('scalePanForResize scales pan offsets proportionally without losing zoom when natural is omitted',()=>{
 const view={zoom:2.5,panX:100,panY:-200};
 const scaled=scalePanForResize(view,{width:800,height:600},{width:400,height:300});
 assert.deepEqual(scaled,{zoom:2.5,panX:50,panY:-100});
 // No-op when dimensions unchanged
 assert.deepEqual(scalePanForResize(view,{width:800,height:600},{width:800,height:600}),view);
});

test('diagramTransform formats GPU-friendly translate3d + scale transform',()=>{
 assert.equal(diagramTransform({zoom:2,panX:12.5,panY:-30}),'translate3d(12.5px,-30px,0) scale(2)');
});

test('computeNaturalZoom hides 1:1 when fit >= 1 or 1/fit exceeds maxZoom ceiling (64)',()=>{
 assert.equal(computeNaturalZoom(null),null);
 assert.equal(computeNaturalZoom(0),null);
 assert.equal(computeNaturalZoom(1),null);
 assert.equal(computeNaturalZoom(1.5),null);
 // Large diagram (fit = 0.15): 1/0.15 = 6.67 <= maxZoom (13.33) -> reachable
 const reachable=computeNaturalZoom(0.15);
 assert.ok(reachable&&Math.abs(reachable-1/0.15)<1e-9);
 // Exact boundary fit = 1/64: 1/fit = 64 <= 64 -> reachable
 assert.equal(computeNaturalZoom(1/64,64),64);
 // Beyond ceiling fit < 1/64: 1/fit > 64 -> unreachable, must return null
 assert.equal(computeNaturalZoom(1/65,64),null);
 assert.equal(computeNaturalZoom(0.01),null);
});

test('hidden 0x0 stage preserves last valid size and pan with zero writes',async()=>{
 const env=installBrowserEnv();
 try{
  const natural={width:1000,height:3000};
  const stage=env.createStage({width:808,height:608});
  const h=await mountNav({view:{zoom:4,panX:180,panY:-120},natural});
  await renderAct(async()=>{h.current.ref(stage);});
  assert.deepEqual(h.current.size,{width:800,height:600});
  assert.equal(h.saves.length,0);

  // Hide stage (display:none -> 0x0) and trigger ResizeObserver
  stage.clientWidth=0;
  stage.clientHeight=0;
  await renderAct(async()=>{env.triggerResize();});
  await sleep(230);

  assert.deepEqual(h.current.size,{width:800,height:600},'Zero-size measurement must not collapse stage size to 1x1');
  assert.deepEqual(h.current.value,{zoom:4,panX:180,panY:-120},'Hidden 0x0 stage must preserve zoom and pan');
  assert.equal(h.saves.length,0,'Hidden 0x0 stage must trigger zero persistence writes');

  // Show stage again at same dimensions -> still zero writes and identical pan
  stage.clientWidth=808;
  stage.clientHeight=608;
  await renderAct(async()=>{env.triggerResize();});
  await sleep(230);
  assert.deepEqual(h.current.value,{zoom:4,panX:180,panY:-120});
  assert.equal(h.saves.length,0);

  await h.unmount();
 }finally{
  env.restore();
 }
});

test('settling initial pending banner layout does not scale or persist saved pan on reload',async()=>{
 const env=installBrowserEnv();
 try{
  const natural={width:1000,height:3000};
  const stage=env.createStage({width:808,height:778});
  const saved={zoom:1.44,panX:-65.845,panY:30};
  const h=await mountNav({view:saved,natural,settling:true});
  await renderAct(async()=>{h.current.ref(stage);});
  assert.deepEqual(h.current.value,saved);
  assert.equal(h.saves.length,0);

  // Pending banner leaves the flex column as status flips to rendered; DOM height grows before ResizeObserver fires
  stage.clientHeight=806;
  await h.render({settling:false});
  await renderAct(async()=>{env.triggerResize();});
  await sleep(230);
  assert.deepEqual(h.current.value,saved,'Settling initial pending layout must not scale saved pan');
  assert.equal(h.saves.length,0,'Settling initial pending layout must not trigger resize persistence');

  // Subsequent real container resize reconciles normally against the settled fit (798 -> 600)
  stage.clientHeight=608;
  await renderAct(async()=>{env.triggerResize();});
  const expectedRatio=600/798;
  assert.ok(Math.abs(h.current.value.panX-saved.panX*expectedRatio)<1e-6);
  await h.unmount();
 }finally{
  env.restore();
 }
});

test('delayed or absent quality report does not freeze drag release or subsequent resizes',async()=>{
 const env=installBrowserEnv();
 try{
  const natural={width:1000,height:3000};
  const stage=env.createStage({width:808,height:608});
  const h=await mountNav({view:{zoom:4,panX:100,panY:-80},natural,settling:true});
  await renderAct(async()=>{h.current.ref(stage);});

  // User starts dragging while host quality is still settling; drag anchors lastFit cleanly
  await renderAct(async()=>{
   h.current.events.onPointerDown({button:0,pointerId:1,clientX:100,clientY:100,currentTarget:stage});
   h.current.events.onPointerMove({pointerId:1,buttons:1,clientX:120,clientY:110});
   h.current.events.onPointerUp({pointerId:1,clientX:120,clientY:110});
  });
  assert.deepEqual(h.current.value,{zoom:4,panX:120,panY:-70},'Drag release while settling must not jump');

  // Later container resize while settling is still true reconciles normally because lastFit is anchored
  stage.clientHeight=308; // usable 300 vs 600 -> 0.5x
  await renderAct(async()=>{env.triggerResize();});
  assert.ok(Math.abs(h.current.value.panX-60)<1e-6);
  assert.ok(Math.abs(h.current.value.panY-(-35))<1e-6);
  await h.unmount();
 }finally{
  env.restore();
 }
});

test('resize persistence is debounced across rapid splitter frames and flushes on unmount',async()=>{
 const env=installBrowserEnv();
 try{
  const natural={width:1000,height:3000};
  const stage=env.createStage({width:808,height:608});
  const h=await mountNav({view:{zoom:4,panX:200,panY:-100},natural});
  await renderAct(async()=>{h.current.ref(stage);});
  assert.equal(h.saves.length,0);

  // Simulate 4 rapid splitter resize frames within 40ms
  for(const nextH of [568,528,488,458]){
   stage.clientHeight=nextH;
   await renderAct(async()=>{env.triggerResize();});
  }
  // Local state reconciles immediately on every frame, while persistence is debounced
  assert.equal(h.saves.length,0,'Rapid resizes must not POST immediately per frame');
  const expectedRatio=450/600;
  assert.ok(Math.abs(h.current.value.panX-200*expectedRatio)<1e-6);
  assert.ok(Math.abs(h.current.value.panY-(-100*expectedRatio))<1e-6);

  // Wait past 180ms debounce -> exactly one persisted call with final reconciled pan
  await renderAct(async()=>{await sleep(230);});
  assert.equal(h.saves.length,1,'Rapid resizes must coalesce into a single persisted write');
  assert.ok(Math.abs(h.saves[0].panX-200*expectedRatio)<1e-6);

  // Resize again and unmount immediately within debounce window -> must flush once on unmount
  stage.clientHeight=308; // usable 300 -> ratio 300/450 = 2/3
  await renderAct(async()=>{env.triggerResize();});
  assert.equal(h.saves.length,1);
  await h.unmount();
  assert.equal(h.saves.length,2,'Pending debounced resize save must flush on unmount');
  assert.ok(Math.abs(h.saves[1].panX-200*(300/600))<1e-6);
 }finally{
  env.restore();
 }
});

test('resize during active drag defers lastFit and reconciles on release and cancel',async()=>{
 const env=installBrowserEnv();
 try{
  // fit0 = 400/2000 = 0.2 -> maxZoom0 = 10
  // fit1 = 600/2000 = 0.3 -> maxZoom1 = 2/0.3 = 6.666...
  const natural={width:1000,height:2000};
  const stage=env.createStage({width:808,height:408});
  const h=await mountNav({view:{zoom:10,panX:100,panY:-50},natural});
  await renderAct(async()=>{h.current.ref(stage);});
  assert.equal(h.current.maxZoom,10);

  // Start drag
  await renderAct(async()=>{
   h.current.events.onPointerDown({button:0,pointerId:1,clientX:200,clientY:200,currentTarget:stage});
   h.current.events.onPointerMove({pointerId:1,buttons:1,clientX:240,clientY:180});
  });
  // Stage grows mid-drag (lowering adaptive maxZoom from 10 -> 6.666...)
  stage.clientHeight=608;
  await renderAct(async()=>{env.triggerResize();});
  assert.equal(h.saves.length,0,'No resize save should fire mid-drag');

  // Release drag -> must reconcile dragged view against prevFit=0.2 -> nextFit=0.3 and new ceiling 6.666...
  await renderAct(async()=>{
   h.current.events.onPointerUp({pointerId:1,clientX:240,clientY:180,currentTarget:stage});
  });
  const max1=computeMaxZoom(0.3);
  const expected=reconcileViewForFitChange({zoom:10,panX:140,panY:-70},0.2,0.3,max1);
  assert.ok(Math.abs(h.current.value.zoom-expected.zoom)<1e-6,'Release must clamp zoom to new maxZoom');
  assert.ok(Math.abs(h.current.value.panX-expected.panX)<1e-6,'Release must reconcile panX for mid-drag fit change');
  assert.ok(Math.abs(h.current.value.panY-expected.panY)<1e-6,'Release must reconcile panY for mid-drag fit change');
  assert.equal(h.saves.length,1);
  assert.ok(Math.abs(h.saves[0].zoom-expected.zoom)<1e-6);

  // Now test pointercancel after a resize during drag: shrink stage 608 -> 408 while dragging
  await renderAct(async()=>{
   h.current.events.onPointerDown({button:0,pointerId:2,clientX:100,clientY:100,currentTarget:stage});
   h.current.events.onPointerMove({pointerId:2,buttons:1,clientX:160,clientY:150});
  });
  stage.clientHeight=408; // fit 0.3 -> 0.2
  await renderAct(async()=>{env.triggerResize();});
  await renderAct(async()=>{
   h.current.events.onPointerCancel({pointerId:2});
  });
  const expectedCancel=reconcileViewForFitChange(expected,0.3,0.2,10);
  assert.ok(Math.abs(h.current.value.panX-expectedCancel.panX)<1e-6,'Cancel must reconcile start view to new fit');
  assert.ok(Math.abs(h.current.value.panY-expectedCancel.panY)<1e-6);
  assert.equal(h.saves.length,2,'Cancel must persist reconciled view when fit changed during drag');

  await h.unmount();
 }finally{
  env.restore();
 }
});

test('reset cancels pending wheel debounce and resets local view even when host already holds 1/0/0',async()=>{
 const env=installBrowserEnv();
 try{
  const natural={width:800,height:2400};
  const stage=env.createStage({width:808,height:608});
  const imgNode={style:{transform:''}};
  const zoomSpan={textContent:'100%'};
  const h=await mountNav({view:{zoom:1,panX:0,panY:0},natural});
  await renderAct(async()=>{
   h.current.ref(stage);
   h.current.contentRef(imgNode);
   h.current.zoomTextRef.current=zoomSpan;
  });

  // Wheel zoom in -> local gesture active, 180ms timer pending, host still at 1/0/0
  stage.dispatch('wheel',{deltaY:-180,deltaMode:0,ctrlKey:false,clientX:400,clientY:300,preventDefault(){}});
  env.flushRaf();
  assert.notEqual(imgNode.style.transform,'translate3d(0px,0px,0) scale(1)');
  assert.notEqual(zoomSpan.textContent,'100%');
  assert.equal(h.saves.length,0);

  // Immediately reset with Graphviz engine switch payload before 180ms elapses
  await renderAct(async()=>{
   h.current.reset({engine:'neato',node:''});
  });
  assert.deepEqual(h.current.value,{zoom:1,panX:0,panY:0});
  assert.equal(imgNode.style.transform,'translate3d(0px,0px,0) scale(1)');
  assert.equal(zoomSpan.textContent,'100%');
  assert.equal(h.saves.length,1);
  assert.deepEqual(h.saves[0],{engine:'neato',node:'',zoom:1,panX:0,panY:0});

  // Wait past 180ms wheel debounce -> cancelled timer must NEVER fire and overwrite reset
  await sleep(230);
  assert.equal(h.saves.length,1,'Cancelled wheel timer must never fire after engine-switch reset');
  assert.deepEqual(h.current.value,{zoom:1,panX:0,panY:0});

  await h.unmount();
 }finally{
  env.restore();
 }
});

test('failed setPointerCapture falls back to window release/cancel, buttons===0 ends stuck drag, and unmount/stage-change flushes pending drag',async()=>{
 const env=installBrowserEnv();
 try{
  const natural={width:800,height:1600};
  const stage=env.createStage({width:808,height:608,captureThrows:true});
  const h=await mountNav({view:{zoom:2,panX:0,panY:0},natural});
  await renderAct(async()=>{h.current.ref(stage);});

  // 1. Failed setPointerCapture attaches window fallback and finishes on outside-stage pointerup
  await renderAct(async()=>{
   h.current.events.onPointerDown({button:0,pointerId:11,clientX:100,clientY:100,currentTarget:stage});
  });
  assert.equal(stage.getAttribute('data-dragging'),'true');
  assert.equal(env.mockWindow.listenerCount('pointerup'),1);
  assert.equal(env.mockWindow.listenerCount('pointercancel'),1);

  await renderAct(async()=>{
   env.mockWindow.dispatch('pointerup',{pointerId:11,clientX:175,clientY:130});
  });
  assert.equal(stage.getAttribute('data-dragging'),null);
  assert.equal(env.mockWindow.listenerCount('pointerup'),0,'Window pointerup listener must clean up after release');
  assert.equal(env.mockWindow.listenerCount('pointercancel'),0,'Window pointercancel listener must clean up after release');
  assert.deepEqual(h.current.value,{zoom:2,panX:75,panY:30});
  assert.equal(h.saves.length,1);

  // 2. Failed setPointerCapture window pointercancel restores start value cleanly
  await renderAct(async()=>{
   h.current.events.onPointerDown({button:0,pointerId:12,clientX:100,clientY:100,currentTarget:stage});
   h.current.events.onPointerMove({pointerId:12,buttons:1,clientX:190,clientY:190});
   env.mockWindow.dispatch('pointercancel',{pointerId:12});
  });
  assert.equal(stage.getAttribute('data-dragging'),null);
  assert.equal(env.mockWindow.listenerCount('pointerup'),0);
  assert.deepEqual(h.current.value,{zoom:2,panX:75,panY:30});
  assert.equal(h.saves.length,1,'Cancelled drag without pendingWheel or fit change should not emit redundant save');

  // 3. Stuck drag guard: pointermove with buttons===0 ends drag at last dragged position without jumping
  await renderAct(async()=>{
   h.current.events.onPointerDown({button:0,pointerId:13,clientX:100,clientY:100,currentTarget:stage});
   h.current.events.onPointerMove({pointerId:13,buttons:1,clientX:140,clientY:120});
   // Pointer button released outside window; cursor re-enters with buttons===0 at far offset (400, 400)
   h.current.events.onPointerMove({pointerId:13,buttons:0,clientX:400,clientY:400});
  });
  assert.equal(stage.getAttribute('data-dragging'),null,'buttons===0 must clear data-dragging');
  assert.equal(env.mockWindow.listenerCount('pointerup'),0,'buttons===0 must detach fallback window listeners');
  assert.deepEqual(h.current.value,{zoom:2,panX:115,panY:50},'Stuck drag end must keep last dragged pan without jumping to hover coords');
  assert.equal(h.saves.length,2);
  // Subsequent hover moves must not pan
  await renderAct(async()=>{
   h.current.events.onPointerMove({pointerId:13,buttons:1,clientX:500,clientY:500});
  });
  assert.deepEqual(h.current.value,{zoom:2,panX:115,panY:50});

  // 4. Stage node replacement mid-drag with pendingWheel clears drag and flushes cleanly
  stage.dispatch('wheel',{deltaY:-120,deltaMode:0,ctrlKey:false,clientX:400,clientY:300,preventDefault(){}});
  await renderAct(async()=>{
   h.current.events.onPointerDown({button:0,pointerId:14,clientX:100,clientY:100,currentTarget:stage});
  });
  assert.equal(stage.getAttribute('data-dragging'),'true');
  const stage2=env.createStage({width:808,height:608});
  await renderAct(async()=>{h.current.ref(stage2);});
  assert.equal(stage.getAttribute('data-dragging'),null,'Replacing stage node must clear old drag state');
  assert.equal(env.mockWindow.listenerCount('pointerup'),0);
  assert.equal(h.saves.length,3,'Stage node replacement must flush pendingWheel held by active drag');

  // 5. Unmount mid-drag flushes final dragged view and removes window listeners
  const stage3=env.createStage({width:808,height:608,captureUnsupported:true});
  await renderAct(async()=>{h.current.ref(stage3);});
  await renderAct(async()=>{
   h.current.events.onPointerDown({button:0,pointerId:15,clientX:100,clientY:100,currentTarget:stage3});
   h.current.events.onPointerMove({pointerId:15,buttons:1,clientX:150,clientY:110});
  });
  assert.equal(env.mockWindow.listenerCount('pointerup'),1);
  await h.unmount();
  assert.equal(env.mockWindow.listenerCount('pointerup'),0,'Unmount must remove fallback window listeners');
  assert.equal(stage3.getAttribute('data-dragging'),null);
  assert.equal(h.saves.length,4,'Unmount during active moved drag must flush final view');
 }finally{
  env.restore();
 }
});

test('Diagram replays settled ready/error status on generation advance, hides unreachable 1:1 (< 1/64), and keeps single-child zoom span',async()=>{
 const env=installBrowserEnv();
 const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 const prevSupported=DOMPurify.isSupported;
 const prevSanitize=DOMPurify.sanitize;
 try{
  DOMPurify.isSupported=true;
  DOMPurify.sanitize=svg=>String(svg);
  class MockWorker{
   postMessage(){
    queueMicrotask(()=>this.onmessage?.({data:{svg:'<svg xmlns="http://www.w3.org/2000/svg" width="800" height="2400"></svg>'}}));
   }
   terminate(){}
  }
  globalThis.Worker=MockWorker;
  const {Diagram}=await server.ssrLoadModule('/src/canvas-viewer.jsx');

  const calls=[];
  const act=(name,args)=>{
   calls.push({name,args});
   return Promise.resolve({accepted:true});
  };
  const stage=env.createStage({width:808,height:608});
  const baseCanvas={
   id:'diag-1',
   viewId:'v-1',
   selectedVersion:1,
   resourceRevision:'rev-1',
   generation:1,
   kind:'dot',
   title:'Test Graph',
   view:{zoom:1,panX:0,panY:0},
  };
  let root;
  await renderAct(async()=>{
   root=create(React.createElement(Diagram,{kind:'dot',source:'digraph{a->b}',canvas:baseCanvas,act}),{
    createNodeMock:el=>el.type==='div'&&el.props.className==='a-diagram-stage'?stage:el.type==='img'?{style:{transform:''}}:el.type==='span'?{textContent:''}:null,
   });
  });
  await renderAct(async()=>{await Promise.resolve();});

  // Initial render reports pending -> ready
  const reports=()=>calls.filter(c=>c.name==='canvas.report').map(c=>c.args);
  assert.deepEqual(reports().map(r=>r.status),['pending','ready']);

  // Single template-string child on zoom percentage span
  const toolbar=root.root.findByProps({role:'group','aria-label':'Diagram view'});
  const zoomSpan=toolbar.findAllByType('span')[0];
  assert.deepEqual(zoomSpan.children,['100%'],'Zoom percentage span must render a single text child');

  // Trigger image onLoad with normal tall diagram (fit = 600/2400 = 0.25 -> 1:1 reachable)
  const img=root.root.findByType('img');
  await renderAct(async()=>{
   img.props.onLoad({currentTarget:{naturalWidth:800,naturalHeight:2400}});
  });
  const oneToOneBtn=toolbar.findAllByType('button').find(b=>b.children.includes('1:1'));
  assert.ok(oneToOneBtn,'Reachable 1:1 button should render when fit < 1 and 1/fit <= maxZoom');
  assert.ok(oneToOneBtn.props['aria-label'].includes('1:1'),'1:1 aria-label must include visible "1:1" label');
  assert.ok(!oneToOneBtn.props['aria-label'].includes('100%'),'1:1 aria-label must not conflict with "100%"');

  // Extreme natural height (fit = 600/50000 = 0.012 < 1/64 -> 1/fit = 83.3 > 64) hides 1:1 button
  await renderAct(async()=>{
   img.props.onLoad({currentTarget:{naturalWidth:800,naturalHeight:50000}});
  });
  const hiddenBtn=toolbar.findAllByType('button').find(b=>b.children.includes('1:1'));
  assert.equal(hiddenBtn,undefined,'1:1 button must hide when 1/fit exceeds maxZoom (64)');

  // Advance generation 1 -> 2 without changing resourceRevision -> replays settled 'ready' status!
  await renderAct(async()=>{
   root.update(React.createElement(Diagram,{kind:'dot',source:'digraph{a->b}',canvas:{...baseCanvas,generation:2},act}));
  });
  assert.deepEqual(reports().map(r=>r.status),['pending','ready','ready'],'Generation advance must replay settled ready status');
  assert.equal(reports().at(-1).message,'Diagram rendered');

  await renderAct(async()=>{root.unmount();});

  // Also verify error status replays on generation advance (e.g., >50,000 char diagram)
  calls.length=0;
  const hugeSource='digraph{'+'a->b;'.repeat(11000)+'}';
  let errRoot;
  await renderAct(async()=>{
   errRoot=create(React.createElement(Diagram,{kind:'dot',source:hugeSource,canvas:{...baseCanvas,id:'diag-err',generation:1},act}));
  });
  assert.deepEqual(reports().map(r=>r.status),['pending','error']);
  await renderAct(async()=>{
   errRoot.update(React.createElement(Diagram,{kind:'dot',source:hugeSource,canvas:{...baseCanvas,id:'diag-err',generation:2},act}));
  });
  assert.deepEqual(reports().map(r=>r.status),['pending','error','error'],'Generation advance must replay settled error status');
  assert.match(reports().at(-1).message,/50,000 characters/);

  await renderAct(async()=>{errRoot.unmount();});
 }finally{
  DOMPurify.isSupported=prevSupported;
  DOMPurify.sanitize=prevSanitize;
  await server.close();
  env.restore();
 }
});
