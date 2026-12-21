import test from 'node:test';
import assert from 'node:assert/strict';
import {
 computeFitScale,
 computeMaxZoom,
 diagramTransform,
 normalizeDiagramView,
 scalePanForResize,
 wheelDeltaPixels,
 wheelZoomFactor,
 zoomTowardPoint,
} from '../src/diagram-navigation.js';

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

test('scalePanForResize scales pan offsets proportionally without losing zoom',()=>{
 const view={zoom:2.5,panX:100,panY:-200};
 const scaled=scalePanForResize(view,{width:800,height:600},{width:400,height:300});
 assert.deepEqual(scaled,{zoom:2.5,panX:50,panY:-100});
 // No-op when dimensions unchanged
 assert.deepEqual(scalePanForResize(view,{width:800,height:600},{width:800,height:600}),view);
});

test('diagramTransform formats GPU-friendly translate3d + scale transform',()=>{
 assert.equal(diagramTransform({zoom:2,panX:12.5,panY:-30}),'translate3d(12.5px,-30px,0) scale(2)');
});
