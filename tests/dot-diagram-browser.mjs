import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createServer} from 'vite';
import {chromium} from 'playwright';

const root=process.cwd();
const outDir=process.env.AMPLIFIER_TEST_ARTIFACTS||'';
const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined;

// Large multi-stage branching DOT pipeline (~28 nodes, back-edges, subgraphs, edge labels)
// so fit scale is well below 0.25 and 100% natural scale requires zoom > 4x fit.
const LARGE_DOT=`digraph EnterprisePipeline {
  rankdir=TB;
  label="Multi-Stage Verification & Deployment Pipeline";
  labelloc=t;

  subgraph cluster_ingest {
    label="1. Ingestion & Validation";
    start [label="Trigger: PR Opened\\n(Commit SHA)"];
    lint [label="Static Lint & Schema Check"];
    secrets [label="Secret & License Scan"];
    deps [label="Dependency Resolution\\n(Lockfile Audit)"];
    merge_check [label="Gate: Pre-Build Approval"];
    start -> lint;
    start -> secrets;
    start -> deps;
    lint -> merge_check;
    secrets -> merge_check;
    deps -> merge_check;
  }

  subgraph cluster_build {
    label="2. Multi-Target Build";
    web_build [label="Build Web Client\\n(Vite + Assets)"];
    api_build [label="Build API Server\\n(Go / Container)"];
    worker_build [label="Build Worker Runtime\\n(Graphviz + Sandbox)"];
    sbom [label="Generate SBOM &\\nProvenance Attestation"];
    merge_check -> web_build;
    merge_check -> api_build;
    merge_check -> worker_build;
    web_build -> sbom;
    api_build -> sbom;
    worker_build -> sbom;
  }

  subgraph cluster_verify {
    label="3. Verification Matrix";
    unit [label="Unit Tests (Node & Go)"];
    browser_light [label="Chromium E2E (Light Theme)"];
    browser_dark [label="Chromium E2E (Dark Theme)"];
    perf [label="Pan/Zoom & Render Perf"];
    a11y [label="Keyboard & Focus Audit"];
    gate_qa [label="Gate: Qualification Matrix"];
    sbom -> unit;
    sbom -> browser_light;
    sbom -> browser_dark;
    unit -> perf;
    browser_light -> a11y;
    browser_dark -> a11y;
    perf -> gate_qa;
    a11y -> gate_qa;
  }

  subgraph cluster_release {
    label="4. Staged Rollout & Recovery";
    canary [label="Deploy Canary (5%)"];
    telemetry [label="Monitor Error Budget\\n& Latency SLOs"];
    rollback [label="Automated Rollback\\n& Incident Capture"];
    staging_eu [label="Promote EU Region (50%)"];
    staging_us [label="Promote US Region (50%)"];
    prod_full [label="Global Production (100%)"];
    archive [label="Archive Immutable Proof\\n& Notify Maintainers"];
    gate_qa -> canary [label="pass"];
    canary -> telemetry;
    telemetry -> rollback [label="breach"];
    rollback -> lint [label="fix & retry"];
    telemetry -> staging_eu [label="healthy"];
    telemetry -> staging_us [label="healthy"];
    staging_eu -> prod_full;
    staging_us -> prod_full;
    prod_full -> archive;
  }

  // Deep tail chain to ensure tall vertical extent (>2400px natural height)
  t1 [label="Post-Deploy Synthetic Probe 1"];
  t2 [label="Post-Deploy Synthetic Probe 2"];
  t3 [label="Post-Deploy Synthetic Probe 3"];
  t4 [label="Post-Deploy Synthetic Probe 4"];
  t5 [label="Post-Deploy Synthetic Probe 5"];
  t6 [label="Post-Deploy Synthetic Probe 6"];
  t7 [label="Post-Deploy Synthetic Probe 7"];
  t8 [label="Post-Deploy Synthetic Probe 8"];
  archive -> t1 -> t2 -> t3 -> t4 -> t5 -> t6 -> t7 -> t8;
}`;

const SMALL_DOT=`digraph SimpleFlow {
  rankdir=LR;
  a [label="Draft"];
  b [label="Review"];
  c [label="Publish"];
  a -> b [label="submit"];
  b -> c [label="approve"];
}`;

const records=[];
const record=(step,data)=>{
 records.push({step,...data});
 console.log(JSON.stringify({step,...data}));
};

async function maybeShot(page,name){
 if(!outDir)return null;
 await fs.mkdir(outDir,{recursive:true});
 const dest=path.join(outDir,name);
 await page.screenshot({path:dest});
 return name;
}

const server=await createServer({
 root,
 configFile:path.join(root,'vite.config.js'),
 server:{host:'127.0.0.1',port:0,strictPort:false},
 logLevel:'error',
});
await server.listen();
const address=server.httpServer.address();
const baseUrl=`http://127.0.0.1:${address.port}`;

const launchOptions={headless:true,...(executablePath?{executablePath}:{})};
const browser=await chromium.launch(launchOptions);
const browserVersion=browser.version();
record('browser-env',{browserVersion,launchOptions:{headless:true,executablePath:executablePath||'playwright-bundled'}});

const pageErrors=[];
const consoleErrors=[];

try{
 const context=await browser.newContext({viewport:{width:1024,height:760}});
 const page=await context.newPage();
 page.on('pageerror',err=>pageErrors.push(err.message));
 page.on('console',msg=>{if(msg.type()==='error')consoleErrors.push(msg.text())});

 await page.goto(`${baseUrl}/tests/dot-diagram-fixture.html`,{waitUntil:'networkidle'});

 // Load large complex DOT graph
 await page.evaluate(content=>{
  window.dotFixture.setCanvas({content,title:'Enterprise Pipeline',view:{}});
 },LARGE_DOT);

 // Wait for Graphviz worker render + visible fit-scaled <img>
 await page.waitForFunction(()=>{
  const img=document.querySelector('.a-diagram-stage img');
  return Boolean(img&&img.complete&&img.naturalWidth>0&&getComputedStyle(img).visibility==='visible');
 },{timeout:20000});
 await page.waitForTimeout(100);

 // 1. Initial framing & fit check
 const initial=await page.evaluate(()=>{
  const stage=document.querySelector('.a-diagram-stage');
  const img=stage.querySelector('img');
  const stageRect=stage.getBoundingClientRect();
  const imgRect=img.getBoundingClientRect();
  const toolbar=document.querySelector('.a-diagram-toolbar');
  const oneToOne=toolbar.querySelector('button[aria-label="1:1 actual size"]');
  const zoomSpan=toolbar.querySelector('span');
  return {
   naturalWidth:img.naturalWidth,
   naturalHeight:img.naturalHeight,
   stageWidth:Math.round(stageRect.width),
   stageHeight:Math.round(stageRect.height),
   imgWidth:Math.round(imgRect.width),
   imgHeight:Math.round(imgRect.height),
   fitsHorizontally:imgRect.left>=stageRect.left-1&&imgRect.right<=stageRect.right+1,
   fitsVertically:imgRect.top>=stageRect.top-1&&imgRect.bottom<=stageRect.bottom+1,
   fitScale:imgRect.height/img.naturalHeight,
   percentText:zoomSpan?.textContent,
   percentChildNodes:zoomSpan?.childNodes.length,
   has1to1Button:Boolean(oneToOne),
   oneToOneLabel:oneToOne?.getAttribute('aria-label')||'',
   imgWillChangeAtRest:getComputedStyle(img).willChange,
   bg:getComputedStyle(stage).backgroundColor,
  };
 });
 await maybeShot(page,'dot-large-initial-fit-light.png');
 record('initial-fit-large-dot',initial);

 assert.ok(initial.naturalHeight>1800,`Expected tall natural DOT graph (>1800px), got ${initial.naturalHeight}`);
 assert.ok(initial.fitScale<0.35,`Expected large DOT fitScale < 0.35, got ${initial.fitScale}`);
 assert.equal(initial.fitsHorizontally,true,'Initial fit must fit horizontally within stage');
 assert.equal(initial.fitsVertically,true,'Initial fit must fit vertically within stage');
 assert.equal(initial.percentText,'100%','Initial fit zoom label should show 100%');
 assert.equal(initial.percentChildNodes,1,'Zoom percentage span must have a single text node child');
 assert.equal(initial.has1to1Button,true,'Large downscaled diagram should expose 1:1 actual-size button');
 assert.ok(initial.oneToOneLabel.includes('1:1'),'1:1 button aria-label must include visible "1:1" label');
 assert.ok(!initial.oneToOneLabel.includes('100%'),'1:1 button aria-label must not conflict with "100%"');
 assert.equal(initial.imgWillChangeAtRest,'auto','will-change: transform must not be active at rest');

 // 2. Adaptive maxZoom: 1:1 actual size button AND zooming in reaches >= 100% natural scale
 await page.locator('button[aria-label="1:1 actual size"]').click();
 await page.waitForTimeout(80);
 const actualSize=await page.evaluate(()=>{
  const img=document.querySelector('.a-diagram-stage img');
  const rect=img.getBoundingClientRect();
  const view=window.dotFixture.getState().canvas.view;
  return {
   renderedWidth:Math.round(rect.width),
   renderedHeight:Math.round(rect.height),
   naturalWidth:img.naturalWidth,
   naturalHeight:img.naturalHeight,
   scaleVsNatural:rect.height/img.naturalHeight,
   zoom:view.zoom,
   percentText:document.querySelector('.a-diagram-toolbar span')?.textContent,
  };
 });
 await maybeShot(page,'dot-large-1to1-natural.png');
 record('adaptive-1to1-natural-scale',actualSize);

 assert.ok(actualSize.scaleVsNatural>=0.98,`1:1 button must reach >= 100% natural scale, got ${actualSize.scaleVsNatural}`);
 assert.ok(actualSize.zoom>4,`For this large DOT graph, 100% natural scale requires zoom > 4x fit, got ${actualSize.zoom}`);

 // Zoom even further via Zoom in button to verify we can go past 100% natural scale (up to ~200% natural)
 await page.locator('button[aria-label="Zoom in"]').click();
 await page.locator('button[aria-label="Zoom in"]').click();
 await page.waitForTimeout(80);
 const zoomedBeyondNatural=await page.evaluate(()=>{
  const img=document.querySelector('.a-diagram-stage img');
  const rect=img.getBoundingClientRect();
  return {
   scaleVsNatural:rect.height/img.naturalHeight,
   zoom:window.dotFixture.getState().canvas.view.zoom,
  };
 });
 record('zoom-beyond-natural',zoomedBeyondNatural);
 assert.ok(zoomedBeyondNatural.scaleVsNatural>1.25,`Should zoom past 100% natural scale for crisp label reading, got ${zoomedBeyondNatural.scaleVsNatural}`);

 // Reset to Fit
 await page.locator('button',{hasText:'Fit'}).click();
 await page.waitForTimeout(80);

 // 3. Pointer-centered wheel zoom: the exact diagram coordinate under the cursor stays pinned
 const stageBox=await page.locator('.a-diagram-stage').boundingBox();
 // Use integer CSS pixel coordinates so Chromium mouse/wheel event.clientX/Y match exactly
 const cursorClientX=Math.round(stageBox.x+stageBox.width*0.72);
 const cursorClientY=Math.round(stageBox.y+stageBox.height*0.28);

 const beforeWheel=await page.evaluate(({cx,cy})=>{
  const img=document.querySelector('.a-diagram-stage img');
  const r=img.getBoundingClientRect();
  return {
   fracX:(cx-r.left)/r.width,
   fracY:(cy-r.top)/r.height,
   width:r.width,
   height:r.height,
  };
 },{cx:cursorClientX,cy:cursorClientY});

 await page.mouse.move(cursorClientX,cursorClientY);
 for(let i=0;i<6;i++){
  await page.mouse.wheel(0,-120);
  await page.waitForTimeout(16);
 }
 // Wait for wheel debounce persistence (180ms)
 await page.waitForTimeout(260);

 const afterWheel=await page.evaluate(({cx,cy})=>{
  const img=document.querySelector('.a-diagram-stage img');
  const r=img.getBoundingClientRect();
  const view=window.dotFixture.getState().canvas.view;
  return {
   fracX:(cx-r.left)/r.width,
   fracY:(cy-r.top)/r.height,
   width:r.width,
   height:r.height,
   zoom:view.zoom,
   panX:view.panX,
   panY:view.panY,
  };
 },{cx:cursorClientX,cy:cursorClientY});
 const driftPxX=Math.abs(afterWheel.fracX-beforeWheel.fracX)*afterWheel.width;
 const driftPxY=Math.abs(afterWheel.fracY-beforeWheel.fracY)*afterWheel.height;
 await maybeShot(page,'dot-large-wheel-zoomed.png');
 record('pointer-centered-wheel-zoom',{beforeWheel,afterWheel,driftPxX,driftPxY});

 assert.ok(afterWheel.zoom>2.5,`Wheel zoom-in should increase zoom meaningfully, got ${afterWheel.zoom}`);
 assert.ok(driftPxX<2.5,`Pointer X anchor drifted by ${driftPxX}px (must be < 2.5px)`);
 assert.ok(driftPxY<2.5,`Pointer Y anchor drifted by ${driftPxY}px (must be < 2.5px)`);

 // 4. Drag-to-pan responsiveness: 1:1 cursor tracking, single persisted canvas.view call on release, low latency
 await page.evaluate(()=>window.dotFixture.clearCalls());
 const dragStartX=stageBox.x+stageBox.width*0.5;
 const dragStartY=stageBox.y+stageBox.height*0.5;
 const dragDeltaX=140;
 const dragDeltaY=-95;

 const beforeDragRect=await page.locator('.a-diagram-stage img').boundingBox();
 const dragStartTime=Date.now();
 await page.mouse.move(dragStartX,dragStartY);
 await page.mouse.down();
 // 12 incremental moves to simulate real interactive drag
 const steps=12;
 for(let s=1;s<=steps;s++){
  await page.mouse.move(dragStartX+(dragDeltaX*s)/steps,dragStartY+(dragDeltaY*s)/steps);
 }
 // Verify data-dragging attribute is active during drag, will-change: transform applies only during drag, and zero canvas.view calls fired mid-drag
 const midDrag=await page.evaluate(()=>({
  draggingAttr:document.querySelector('.a-diagram-stage')?.getAttribute('data-dragging'),
  imgWillChangeDuringDrag:getComputedStyle(document.querySelector('.a-diagram-stage img')).willChange,
  viewCallsDuringDrag:window.dotFixture.calls.filter(c=>c.name==='canvas.view').length,
 }));
 await page.mouse.up();
 const dragDurationMs=Date.now()-dragStartTime;
 await page.waitForTimeout(50);

 const afterDragRect=await page.locator('.a-diagram-stage img').boundingBox();
 const afterDragState=await page.evaluate(()=>({
  view:window.dotFixture.getState().canvas.view,
  viewCallsAfterDrag:window.dotFixture.calls.filter(c=>c.name==='canvas.view').length,
  draggingAttr:document.querySelector('.a-diagram-stage')?.getAttribute('data-dragging'),
  imgWillChangeAfterDrag:getComputedStyle(document.querySelector('.a-diagram-stage img')).willChange,
 }));
 const movedX=afterDragRect.x-beforeDragRect.x;
 const movedY=afterDragRect.y-beforeDragRect.y;
 record('drag-pan-responsiveness',{
  midDrag,
  afterDragState,
  expectedDelta:{x:dragDeltaX,y:dragDeltaY},
  actualDelta:{x:Math.round(movedX),y:Math.round(movedY)},
  dragDurationMs,
 });

 assert.equal(midDrag.draggingAttr,'true','Stage must set data-dragging="true" during pointer drag');
 assert.equal(midDrag.imgWillChangeDuringDrag,'transform','will-change: transform must apply while data-dragging="true"');
 assert.equal(midDrag.viewCallsDuringDrag,0,'No canvas.view persistence calls should fire mid-drag');
 assert.equal(afterDragState.viewCallsAfterDrag,1,'Exactly one canvas.view persistence call should fire on pointerup');
 assert.equal(afterDragState.draggingAttr,null,'data-dragging attribute must clear after pointerup');
 assert.equal(afterDragState.imgWillChangeAfterDrag,'auto','will-change must return to auto after drag completes');
 assert.ok(Math.abs(movedX-dragDeltaX)<=2,`Dragged X delta (${movedX}) must track cursor 1:1 (${dragDeltaX})`);
 assert.ok(Math.abs(movedY-dragDeltaY)<=2,`Dragged Y delta (${movedY}) must track cursor 1:1 (${dragDeltaY})`);

 // 5. View-state persistence AND settled status replay across generation-only rebind (tab/pane transition)
 await page.evaluate(()=>window.dotFixture.clearCalls());
 const savedBeforeRebind=await page.evaluate(()=>({...window.dotFixture.getState().canvas.view}));
 // Simulate generation increment on the same artifact revision (pane/tab rebind)
 await page.evaluate(()=>{
  window.dotFixture.setCanvas(prev=>({generation:(prev.generation||1)+1}));
 });
 await page.waitForTimeout(80);
 const afterRebind=await page.evaluate(()=>({
  view:window.dotFixture.getState().canvas.view,
  transform:document.querySelector('.a-diagram-stage img')?.style.transform,
  reports:window.dotFixture.calls.filter(c=>c.name==='canvas.report').map(c=>c.args),
 }));
 record('generation-rebind-persistence',{savedBeforeRebind,afterRebind});
 assert.equal(afterRebind.view.zoom,savedBeforeRebind.zoom,'Zoom must survive generation-only rebind');
 assert.equal(afterRebind.view.panX,savedBeforeRebind.panX,'panX must survive generation-only rebind');
 assert.equal(afterRebind.view.panY,savedBeforeRebind.panY,'panY must survive generation-only rebind');
 assert.equal(afterRebind.reports.length,1,'Generation advance must replay settled render status');
 assert.equal(afterRebind.reports[0].status,'ready','Generation advance must replay ready status');
 assert.equal(afterRebind.reports[0].message,'Diagram rendered');

 // Unmount while a wheel save is still pending (within 180ms debounce) -> must flush to host view!
 await page.mouse.move(cursorClientX,cursorClientY);
 await page.mouse.wheel(0,-120);
 await page.waitForTimeout(30); // well inside 180ms debounce window
 await page.evaluate(()=>window.dotFixture.setState({mounted:false}));
 await page.waitForTimeout(60);
 const flushedView=await page.evaluate(()=>({...window.dotFixture.getState().canvas.view}));
 // Remount and confirm persisted zoomed state comes right back
 await page.evaluate(()=>window.dotFixture.setState({mounted:true}));
 await page.waitForFunction(()=>{
  const img=document.querySelector('.a-diagram-stage img');
  return Boolean(img&&img.complete&&img.naturalWidth>0&&getComputedStyle(img).visibility==='visible');
 },{timeout:20000});
 await page.waitForTimeout(80);
 const remountedView=await page.evaluate(()=>({
  view:window.dotFixture.getState().canvas.view,
  percentText:document.querySelector('.a-diagram-toolbar span')?.textContent,
 }));
 record('unmount-wheel-flush-and-remount',{flushedView,remountedView});
 assert.ok(flushedView.zoom>savedBeforeRebind.zoom,'Pending wheel zoom must flush on unmount rather than being dropped');
 assert.equal(remountedView.view.zoom,flushedView.zoom,'Remounted diagram must restore flushed zoom');

 // Helper reading the exact rendered transform, stage geometry, natural center under viewport center, and host view
 const readNavSnapshot=()=>page.evaluate(()=>{
  const stage=document.querySelector('.a-diagram-stage');
  const img=stage.querySelector('img');
  const stageRect=stage.getBoundingClientRect();
  const imgRect=img.getBoundingClientRect();
  const view=window.dotFixture.getState().canvas.view;
  const styleTransform=img.style.transform;
  const parsed=/translate3d\(([-\d.e]+)px,\s*([-\d.e]+)px,\s*0(?:px)?\)\s*scale\(([-\d.e]+)\)/.exec(styleTransform)||[];
  const domPanX=Number(parsed[1]);
  const domPanY=Number(parsed[2]);
  const domZoom=Number(parsed[3]);
  // Natural diagram coordinate currently at the center of the stage content box:
  const stageCenterX=stageRect.left+stage.clientLeft+stage.clientWidth/2;
  const stageCenterY=stageRect.top+stage.clientTop+stage.clientHeight/2;
  const naturalCenterX=((stageCenterX-imgRect.left)/imgRect.width)*img.naturalWidth;
  const naturalCenterY=((stageCenterY-imgRect.top)/imgRect.height)*img.naturalHeight;
  return {
   stageW:stage.clientWidth,
   stageH:stage.clientHeight,
   imgBaseW:parseFloat(img.style.width),
   imgBaseH:parseFloat(img.style.height),
   visible:getComputedStyle(img).visibility==='visible',
   domZoom,
   domPanX,
   domPanY,
   view:{zoom:view.zoom,panX:view.panX,panY:view.panY},
   percentText:document.querySelector('.a-diagram-toolbar span')?.textContent,
   naturalCenterX,
   naturalCenterY,
  };
 });

 // 5b. Real horizontal & vertical resize invariance, debounced persistence, hidden 0x0 stage, and resize-during-drag reconciliation (Light mode)
 // Width-only resize of this height-bound tall DOT graph MUST NOT alter fitScale or shift pan.
 const beforeWOnly=await readNavSnapshot();
 await page.evaluate(()=>window.dotFixture.setState({width:760,height:680}));
 await page.waitForTimeout(260);
 const afterWOnly=await readNavSnapshot();
 record('resize-width-only-light',{beforeWOnly,afterWOnly});
 assert.ok(afterWOnly.stageW<beforeWOnly.stageW-100,`Expected real stage width shrink (${beforeWOnly.stageW} -> ${afterWOnly.stageW})`);
 assert.equal(afterWOnly.stageH,beforeWOnly.stageH,'Width-only resize must not change stage height');
 assert.ok(Math.abs(afterWOnly.imgBaseH-beforeWOnly.imgBaseH)<0.5,'Height-bound fit image height must remain unchanged on width-only resize');
 assert.ok(Math.abs(afterWOnly.domPanX-beforeWOnly.domPanX)<1e-3,'Width-only resize must not drift DOM panX');
 assert.ok(Math.abs(afterWOnly.domPanY-beforeWOnly.domPanY)<1e-3,'Width-only resize must not drift DOM panY');
 assert.ok(Math.abs(afterWOnly.view.panX-afterWOnly.domPanX)<1e-3,'DOM and canvas.view panX must stay synchronized');
 assert.ok(Math.abs(afterWOnly.view.panY-afterWOnly.domPanY)<1e-3,'DOM and canvas.view panY must stay synchronized');

 // Hidden display:none stage (0x0) must preserve pan with zero writes
 await page.evaluate(()=>window.dotFixture.clearCalls());
 await page.evaluate(()=>window.dotFixture.setState({hidden:true}));
 await page.waitForTimeout(260);
 await page.evaluate(()=>window.dotFixture.setState({hidden:false}));
 await page.waitForTimeout(100);
 const afterHidden=await readNavSnapshot();
 const hiddenViewCalls=await page.evaluate(()=>window.dotFixture.calls.filter(c=>c.name==='canvas.view').length);
 record('hidden-stage-zero-size-preserves-pan',{beforeHidden:afterWOnly.view,afterHidden:afterHidden.view,hiddenViewCalls});
 assert.equal(hiddenViewCalls,0,'Hiding stage (display:none / 0x0) must emit zero canvas.view writes');
 assert.ok(Math.abs(afterHidden.domPanX-afterWOnly.domPanX)<1e-3,'Hiding stage must preserve DOM panX');
 assert.ok(Math.abs(afterHidden.domPanY-afterWOnly.domPanY)<1e-3,'Hiding stage must preserve DOM panY');
 assert.ok(Math.abs(afterHidden.view.panX-afterWOnly.view.panX)<1e-3,'Hiding stage must preserve persisted panX');
 assert.ok(Math.abs(afterHidden.view.panY-afterWOnly.view.panY)<1e-3,'Hiding stage must preserve persisted panY');

 // Vertical shrink via rapid splitter steps: pan scales immediately, and persistence coalesces into 1 debounced write
 await page.evaluate(()=>window.dotFixture.clearCalls());
 for(const nextH of [640,600,560,520]){
  await page.evaluate(h=>window.dotFixture.setState({width:760,height:h}),nextH);
  await page.waitForTimeout(15);
 }
 const midResizeViewCalls=await page.evaluate(()=>window.dotFixture.calls.filter(c=>c.name==='canvas.view').length);
 await page.waitForTimeout(260);
 const afterHShrink=await readNavSnapshot();
 const postResizeViewCalls=await page.evaluate(()=>window.dotFixture.calls.filter(c=>c.name==='canvas.view').length);
 const expectedRatio=afterHShrink.imgBaseH/afterWOnly.imgBaseH;
 record('resize-height-shrink-light',{afterWOnly,afterHShrink,expectedRatio,midResizeViewCalls,postResizeViewCalls});
 assert.equal(midResizeViewCalls,0,'Rapid consecutive resizes must debounce instead of posting per frame');
 assert.equal(postResizeViewCalls,1,'Rapid consecutive resizes must coalesce into exactly one canvas.view write');
 assert.equal(afterHShrink.visible,true,'Diagram must remain visible after height shrink');
 assert.ok(afterHShrink.stageH<afterWOnly.stageH-100,`Expected real stage height shrink (${afterWOnly.stageH} -> ${afterHShrink.stageH})`);
 assert.ok(Math.abs(afterHShrink.domPanX-afterWOnly.domPanX*expectedRatio)<1.5,'Height shrink must scale DOM panX by fit ratio without reverting');
 assert.ok(Math.abs(afterHShrink.domPanY-afterWOnly.domPanY*expectedRatio)<1.5,'Height shrink must scale DOM panY by fit ratio without reverting');
 assert.ok(Math.abs(afterHShrink.view.panX-afterHShrink.domPanX)<1e-2,'Height shrink must persist scaled panX to canvas.view');
 assert.ok(Math.abs(afterHShrink.view.panY-afterHShrink.domPanY)<1e-2,'Height shrink must persist scaled panY to canvas.view');
 assert.ok(Math.abs(afterHShrink.naturalCenterX-afterWOnly.naturalCenterX)<3,'Viewed natural center X must stay stable across vertical shrink');
 assert.ok(Math.abs(afterHShrink.naturalCenterY-afterWOnly.naturalCenterY)<3,'Viewed natural center Y must stay stable across vertical shrink');

 // Viewport grow from short pane at high adaptive zoom -> zoom clamps to new lower maxZoom
 // AND DOM scale, toolbar percent, and canvas.view.zoom remain fully synchronized.
 await page.evaluate(()=>window.dotFixture.setCanvas(prev=>({
  view:{...prev.view,zoom:16,panX:120,panY:-90},
 })));
 await page.waitForTimeout(100);
 const highZoomShort=await readNavSnapshot();
 await page.evaluate(()=>window.dotFixture.setState({width:920,height:740}));
 await page.waitForTimeout(260);
 const afterGrowHighZoom=await readNavSnapshot();
 record('resize-grow-clamps-sync',{highZoomShort,afterGrowHighZoom});
 assert.ok(afterGrowHighZoom.stageH>highZoomShort.stageH+150,`Expected real stage height grow (${highZoomShort.stageH} -> ${afterGrowHighZoom.stageH})`);
 assert.ok(afterGrowHighZoom.domZoom<highZoomShort.domZoom,'Growing stage lowers adaptive maxZoom and clamps high zoom');
 assert.ok(Math.abs(afterGrowHighZoom.view.zoom-afterGrowHighZoom.domZoom)<1e-3,'canvas.view.zoom must stay synchronized with clamped DOM zoom');
 assert.ok(Math.abs(afterGrowHighZoom.view.panX-afterGrowHighZoom.domPanX)<1e-2,'canvas.view.panX must stay synchronized with DOM panX');
 assert.ok(Math.abs(afterGrowHighZoom.view.panY-afterGrowHighZoom.domPanY)<1e-2,'canvas.view.panY must stay synchronized with DOM panY');
 assert.equal(afterGrowHighZoom.percentText,`${Math.round(afterGrowHighZoom.domZoom*100)}%`,'Toolbar percent must match clamped zoom');
 assert.ok(Math.abs(afterGrowHighZoom.naturalCenterX-highZoomShort.naturalCenterX)<3,'Viewed natural center X must stay stable when clamp triggers on grow');
 assert.ok(Math.abs(afterGrowHighZoom.naturalCenterY-highZoomShort.naturalCenterY)<3,'Viewed natural center Y must stay stable when clamp triggers on grow');

 // Resize during active drag: shrink to short pane at high adaptive zoom, start drag, grow container mid-drag, release -> must reconcile zoom & pan cleanly!
 await page.evaluate(()=>window.dotFixture.setState({width:760,height:520}));
 await page.waitForTimeout(260);
 await page.evaluate(()=>window.dotFixture.setCanvas(prev=>({
  view:{...prev.view,zoom:16,panX:100,panY:-80},
 })));
 await page.waitForTimeout(100);
 const beforeDragResize=await readNavSnapshot();
 const dragResizeBox=await page.locator('.a-diagram-stage').boundingBox();
 await page.mouse.move(dragResizeBox.x+dragResizeBox.width/2,dragResizeBox.y+dragResizeBox.height/2);
 await page.mouse.down();
 await page.mouse.move(dragResizeBox.x+dragResizeBox.width/2+30,dragResizeBox.y+dragResizeBox.height/2-20,{steps:4});
 // Grow stage height while pointer is held down
 await page.evaluate(()=>window.dotFixture.setState({width:920,height:740}));
 await page.waitForTimeout(80);
 await page.mouse.up();
 await page.waitForTimeout(80);
 const afterDragResize=await readNavSnapshot();
 record('resize-during-drag-reconciliation',{beforeDragResize,afterDragResize});
 assert.ok(afterDragResize.domZoom<beforeDragResize.domZoom,'Releasing drag after mid-drag stage grow must clamp zoom to new lower maxZoom');
 assert.ok(Math.abs(afterDragResize.view.zoom-afterDragResize.domZoom)<1e-3,'Mid-drag resize reconciliation must sync canvas.view.zoom');
 assert.ok(Math.abs(afterDragResize.view.panX-afterDragResize.domPanX)<1e-2,'Mid-drag resize reconciliation must sync canvas.view.panX');
 assert.ok(Math.abs(afterDragResize.view.panY-afterDragResize.domPanY)<1e-2,'Mid-drag resize reconciliation must sync canvas.view.panY');
 assert.equal(afterDragResize.percentText,`${Math.round(afterDragResize.domZoom*100)}%`);

 // Restore container size
 await page.evaluate(()=>window.dotFixture.setState({width:920,height:680}));
 await page.waitForTimeout(260);

 // 5c. Real browser viewport resize sequence (1100x900 -> 700x500 -> 1100x900)
 await page.setViewportSize({width:1100,height:900});
 await page.evaluate(()=>window.dotFixture.setState({width:920,height:860}));
 await page.waitForTimeout(260);
 await page.evaluate(()=>window.dotFixture.setCanvas(prev=>({view:{...prev.view,zoom:4.6,panX:200,panY:-150}})));
 await page.waitForTimeout(100);
 const beforeVpShrink=await readNavSnapshot();
 await page.setViewportSize({width:700,height:500});
 await page.evaluate(()=>window.dotFixture.setState({width:680,height:480}));
 await page.waitForTimeout(260);
 const afterVpShrink=await readNavSnapshot();
 await page.setViewportSize({width:1100,height:900});
 await page.evaluate(()=>window.dotFixture.setState({width:920,height:860}));
 await page.waitForTimeout(260);
 const afterVpRestore=await readNavSnapshot();
 record('viewport-resize-roundtrip',{beforeVpShrink,afterVpShrink,afterVpRestore});
 assert.ok(afterVpShrink.stageH<beforeVpShrink.stageH-200,'Viewport shrink must reduce stage height substantially');
 assert.ok(Math.abs(afterVpShrink.view.panX-afterVpShrink.domPanX)<1e-2,'Viewport shrink keeps panX synced');
 assert.ok(Math.abs(afterVpShrink.view.panY-afterVpShrink.domPanY)<1e-2,'Viewport shrink keeps panY synced');
 assert.ok(Math.abs(afterVpShrink.naturalCenterX-beforeVpShrink.naturalCenterX)<3,'Viewport shrink preserves natural center X');
 assert.ok(Math.abs(afterVpShrink.naturalCenterY-beforeVpShrink.naturalCenterY)<3,'Viewport shrink preserves natural center Y');
 assert.ok(Math.abs(afterVpRestore.domPanX-beforeVpShrink.domPanX)<1.5,'Viewport restore round-trips panX without drift');
 assert.ok(Math.abs(afterVpRestore.domPanY-beforeVpShrink.domPanY)<1.5,'Viewport restore round-trips panY without drift');

 // Reset viewport & fixture size back to 1024x760 / 920x680
 await page.setViewportSize({width:1024,height:760});
 await page.evaluate(()=>window.dotFixture.setState({width:920,height:680}));
 await page.waitForTimeout(260);

 // 6. Keyboard navigation & focus outline check (arrows, +, -, 0)
 const stage=page.locator('.a-diagram-stage');
 await stage.focus();
 await page.keyboard.press('0');
 await page.waitForTimeout(60);
 const afterZero=await page.evaluate(()=>({...window.dotFixture.getState().canvas.view}));
 await page.keyboard.press('+');
 await page.keyboard.press('ArrowRight');
 await page.keyboard.press('ArrowDown');
 await page.waitForTimeout(60);
 const afterKeys=await page.evaluate(()=>{
  const el=document.querySelector('.a-diagram-stage');
  const style=getComputedStyle(el);
  const stageRect=el.getBoundingClientRect();
  const parentRect=el.parentElement.getBoundingClientRect();
  return {
   view:window.dotFixture.getState().canvas.view,
   focused:document.activeElement===el,
   outlineStyle:style.outlineStyle,
   outlineWidth:style.outlineWidth,
   insideParent:stageRect.left>=parentRect.left-1&&stageRect.right<=parentRect.right+1&&stageRect.top>=parentRect.top-1&&stageRect.bottom<=parentRect.bottom+1,
  };
 });
 record('keyboard-navigation',{afterZero,afterKeys});
 assert.deepEqual({zoom:afterZero.zoom,panX:afterZero.panX,panY:afterZero.panY},{zoom:1,panX:0,panY:0},'Key 0 must fit/reset diagram');
 assert.ok(Math.abs(afterKeys.view.zoom-1.2)<1e-6,'Key + must zoom in by 1.2x');
 assert.equal(afterKeys.view.panX,30,'ArrowRight must panX by +30');
 assert.equal(afterKeys.view.panY,30,'ArrowDown must panY by +30');
 assert.equal(afterKeys.focused,true,'Stage must retain keyboard focus');
 assert.equal(afterKeys.insideParent,true,'Stage focus ring bounds must sit cleanly inside its container');

 // 7. Wheel-to-engine-switch cancellation: even when host already holds 1/0/0,
 // switching layout engine inside the 180ms wheel debounce cancels the timer and resets local view cleanly.
 await page.locator('button',{hasText:'Fit'}).click();
 await page.waitForTimeout(60);
 await page.evaluate(()=>window.dotFixture.clearCalls());
 const wheelBox=await page.locator('.a-diagram-stage').boundingBox();
 await page.mouse.move(Math.round(wheelBox.x+wheelBox.width*0.6),Math.round(wheelBox.y+wheelBox.height*0.4));
 await page.mouse.wheel(0,-240);
 await page.waitForTimeout(25); // well inside 180ms debounce while host still holds 1/0/0
 await page.locator('select[aria-label="Graph layout"]').selectOption('neato');
 await page.waitForFunction(()=>{
  const img=document.querySelector('.a-diagram-stage img');
  return Boolean(img&&img.complete&&img.naturalWidth>0&&getComputedStyle(img).visibility==='visible');
 },{timeout:20000});
 await page.waitForTimeout(260); // wait past cancelled 180ms wheel debounce
 const afterEngine=await page.evaluate(()=>({
  view:{...window.dotFixture.getState().canvas.view},
  percentText:document.querySelector('.a-diagram-toolbar span')?.textContent,
  viewCalls:window.dotFixture.calls.filter(c=>c.name==='canvas.view').map(c=>c.args.patch),
 }));
 record('layout-engine-switch-cancels-pending-wheel',afterEngine);
 assert.equal(afterEngine.view.engine,'neato');
 assert.equal(afterEngine.view.zoom,1,'Switching layout engine must cancel pending wheel and reset zoom to fit');
 assert.equal(afterEngine.view.panX,0,'Switching layout engine must reset panX');
 assert.equal(afterEngine.view.panY,0,'Switching layout engine must reset panY');
 assert.equal(afterEngine.percentText,'100%','Toolbar zoom label must reset to 100% even when host already held 1/0/0');
 assert.equal(afterEngine.viewCalls.length,1,'Cancelled wheel timer must never emit a trailing canvas.view write');

 // 8. Dark theme readability, resize, and state persistence check
 await page.locator('select[aria-label="Graph layout"]').selectOption('dot');
 await page.evaluate(()=>window.dotFixture.setState({scheme:'dark',width:920,height:680}));
 await page.waitForFunction(()=>{
  const img=document.querySelector('.a-diagram-stage img');
  return Boolean(img&&img.complete&&img.naturalWidth>0&&getComputedStyle(img).visibility==='visible');
 },{timeout:20000});
 await page.waitForTimeout(100);
 // Zoom to 1:1 and drag in dark mode, then resize vertically and toggle generation to prove dark-mode resize + persistence
 await page.locator('button[aria-label="1:1 actual size"]').click();
 await page.waitForTimeout(80);
 const darkStageBox=await page.locator('.a-diagram-stage').boundingBox();
 await page.mouse.move(darkStageBox.x+darkStageBox.width/2,darkStageBox.y+darkStageBox.height/2);
 await page.mouse.down();
 await page.mouse.move(darkStageBox.x+darkStageBox.width/2+90,darkStageBox.y+darkStageBox.height/2-70,{steps:6});
 await page.mouse.up();
 await page.waitForTimeout(80);
 const darkBeforeResize=await readNavSnapshot();
 await page.evaluate(()=>window.dotFixture.setState({width:760,height:520}));
 await page.waitForTimeout(260);
 const darkAfterResize=await readNavSnapshot();
 // Generation rebind in dark mode preserves view
 await page.evaluate(()=>window.dotFixture.setCanvas(prev=>({generation:(prev.generation||1)+1})));
 await page.waitForTimeout(80);
 const darkAfterRebind=await readNavSnapshot();
 const darkCheck=await page.evaluate(()=>{
  const rootEl=document.getElementById('amp-one');
  const stageEl=document.querySelector('.a-diagram-stage');
  return {
   scheme:rootEl.getAttribute('data-theme-scheme'),
   stageColorScheme:getComputedStyle(stageEl).colorScheme,
   stageBg:getComputedStyle(stageEl).backgroundColor,
  };
 });
 await maybeShot(page,'dot-large-dark-theme.png');
 record('dark-theme-resize-and-persistence',{darkCheck,darkBeforeResize,darkAfterResize,darkAfterRebind});
 assert.equal(darkCheck.scheme,'dark');
 assert.equal(darkCheck.stageColorScheme,'light','Canvas diagram stage must preserve light color-scheme for contrast');
 assert.ok(darkAfterResize.stageH<darkBeforeResize.stageH-100,'Dark mode resize must actually shrink stage height');
 assert.ok(Math.abs(darkAfterResize.view.panX-darkAfterResize.domPanX)<1e-2,'Dark mode resize must keep panX synced');
 assert.ok(Math.abs(darkAfterResize.view.panY-darkAfterResize.domPanY)<1e-2,'Dark mode resize must keep panY synced');
 assert.ok(Math.abs(darkAfterResize.naturalCenterX-darkBeforeResize.naturalCenterX)<3,'Dark mode resize must keep natural center X stable');
 assert.ok(Math.abs(darkAfterResize.naturalCenterY-darkBeforeResize.naturalCenterY)<3,'Dark mode resize must keep natural center Y stable');
 assert.equal(darkAfterRebind.view.zoom,darkAfterResize.view.zoom,'Dark mode generation rebind must preserve zoom');
 assert.equal(darkAfterRebind.view.panX,darkAfterResize.view.panX,'Dark mode generation rebind must preserve panX');
 assert.equal(darkAfterRebind.view.panY,darkAfterResize.view.panY,'Dark mode generation rebind must preserve panY');

 // Restore container dimensions before negative-control and small-graph checks
 await page.evaluate(()=>window.dotFixture.setState({scheme:'light',width:920,height:680}));
 await page.waitForTimeout(260);

 // 8b. Negative controls: failed setPointerCapture outside-stage release, pointercancel, buttons===0 stuck-drag guard,
 // rejected canvas.view save, invalid persisted view
 await page.locator('button',{hasText:'Fit'}).click();
 await page.waitForTimeout(80);

 // Failed setPointerCapture (synthetic non-active pointerId throws DOMException) + outside-stage window pointerup
 const failedCaptureReleaseDrag=await page.evaluate(()=>{
  const stageEl=document.querySelector('.a-diagram-stage');
  stageEl.dispatchEvent(new PointerEvent('pointerdown',{pointerId:77,button:0,buttons:1,clientX:200,clientY:200,bubbles:true}));
  const draggingBefore=stageEl.getAttribute('data-dragging');
  // Release on window outside the stage
  window.dispatchEvent(new PointerEvent('pointerup',{pointerId:77,button:0,buttons:0,clientX:255,clientY:230,bubbles:true}));
  return {draggingBefore,draggingAfter:stageEl.getAttribute('data-dragging')};
 });
 await page.waitForTimeout(80);
 const failedCaptureRelease={
  ...failedCaptureReleaseDrag,
  view:await page.evaluate(()=>({...window.dotFixture.getState().canvas.view})),
 };
 record('failed-capture-outside-window-release',failedCaptureRelease);
 assert.equal(failedCaptureRelease.draggingBefore,'true');
 assert.equal(failedCaptureRelease.draggingAfter,null,'Outside-stage window pointerup must end drag cleanly when setPointerCapture fails');
 assert.equal(failedCaptureRelease.view.panX,55);
 assert.equal(failedCaptureRelease.view.panY,30);

 // pointercancel restores start pan and clears data-dragging
 const cancelBefore=await page.evaluate(()=>({...window.dotFixture.getState().canvas.view}));
 const cancelDraggingAfter=await page.evaluate(()=>{
  const stageEl=document.querySelector('.a-diagram-stage');
  stageEl.dispatchEvent(new PointerEvent('pointerdown',{pointerId:78,button:0,buttons:1,clientX:200,clientY:200,bubbles:true}));
  stageEl.dispatchEvent(new PointerEvent('pointermove',{pointerId:78,buttons:1,clientX:320,clientY:310,bubbles:true}));
  stageEl.dispatchEvent(new PointerEvent('pointercancel',{pointerId:78,bubbles:true}));
  return stageEl.getAttribute('data-dragging');
 });
 await page.waitForTimeout(60);
 const cancelCheck={
  before:cancelBefore,
  draggingAfter:cancelDraggingAfter,
  after:await page.evaluate(()=>({...window.dotFixture.getState().canvas.view})),
 };
 record('pointercancel-restores-pan',cancelCheck);
 assert.equal(cancelCheck.draggingAfter,null,'pointercancel must clear data-dragging');
 assert.equal(cancelCheck.after.panX,cancelCheck.before.panX,'pointercancel must restore original panX');
 assert.equal(cancelCheck.after.panY,cancelCheck.before.panY,'pointercancel must restore original panY');

 // Stuck drag guard: pointermove with buttons===0 ends drag at last dragged position without jumping
 const stuckBefore=await page.evaluate(()=>({...window.dotFixture.getState().canvas.view}));
 const stuckDraggingAfter=await page.evaluate(()=>{
  const stageEl=document.querySelector('.a-diagram-stage');
  stageEl.dispatchEvent(new PointerEvent('pointerdown',{pointerId:79,button:0,buttons:1,clientX:200,clientY:200,bubbles:true}));
  stageEl.dispatchEvent(new PointerEvent('pointermove',{pointerId:79,buttons:1,clientX:240,clientY:220,bubbles:true}));
  stageEl.dispatchEvent(new PointerEvent('pointermove',{pointerId:79,buttons:0,clientX:480,clientY:460,bubbles:true}));
  return stageEl.getAttribute('data-dragging');
 });
 await page.waitForTimeout(60);
 const stuckDragCheck={
  before:stuckBefore,
  draggingAfter:stuckDraggingAfter,
  after:await page.evaluate(()=>({...window.dotFixture.getState().canvas.view})),
 };
 record('stuck-drag-buttons-zero-guard',stuckDragCheck);
 assert.equal(stuckDragCheck.draggingAfter,null,'pointermove with buttons===0 must clear data-dragging');
 assert.equal(stuckDragCheck.after.panX,stuckDragCheck.before.panX+40,'Stuck drag must commit last dragged panX without jumping to hover offset');
 assert.equal(stuckDragCheck.after.panY,stuckDragCheck.before.panY+20,'Stuck drag must commit last dragged panY without jumping to hover offset');

 // Reset to Fit so Zoom in is guaranteed to change zoom and invoke canvas.view
 await page.locator('button',{hasText:'Fit'}).click();
 await page.waitForTimeout(80);

 // Rejected canvas.view save surfaces concise error status without corrupting state, and clears on next successful action
 await page.evaluate(()=>window.dotFixture.rejectNextViewSave());
 await page.locator('button[aria-label="Zoom in"]').click();
 await page.waitForTimeout(100);
 const rejectedSaveState=await page.evaluate(()=>({
  statusTexts:[...document.querySelectorAll('.a-diagram p[role="status"]')].map(el=>el.textContent),
  percentText:document.querySelector('.a-diagram-toolbar span')?.textContent,
 }));
 await page.locator('button',{hasText:'Fit'}).click();
 await page.waitForTimeout(80);
 const recoveredSaveState=await page.evaluate(()=>({
  statusTexts:[...document.querySelectorAll('.a-diagram p[role="status"]')].map(el=>el.textContent),
  view:window.dotFixture.getState().canvas.view,
 }));
 record('negative-control-rejected-save',{rejectedSaveState,recoveredSaveState});
 assert.ok(rejectedSaveState.statusTexts.some(t=>/Could not save the diagram view/i.test(t)),'Rejected canvas.view save must surface concise status feedback');
 assert.equal(rejectedSaveState.percentText,'120%','Local navigation state should remain responsive even when host save rejects');
 assert.equal(recoveredSaveState.statusTexts.length,0,'Subsequent successful view control must clear prior save error');
 assert.deepEqual({zoom:recoveredSaveState.view.zoom,panX:recoveredSaveState.view.panX,panY:recoveredSaveState.view.panY},{zoom:1,panX:0,panY:0});

 // Invalid / out-of-bounds persisted view fails closed safely
 await page.evaluate(()=>window.dotFixture.setCanvas(prev=>({
  view:{...prev.view,zoom:-5,panX:999999,panY:NaN},
 })));
 await page.waitForTimeout(80);
 const invalidViewState=await readNavSnapshot();
 record('negative-control-invalid-view',invalidViewState);
 assert.equal(invalidViewState.domZoom,1,'Invalid negative zoom must clamp/fallback to 1');
 assert.equal(invalidViewState.domPanX,10000,'Out-of-bounds panX must clamp to 10000');
 assert.equal(invalidViewState.domPanY,0,'NaN panY must fallback to 0');
 assert.equal(invalidViewState.percentText,'100%');

 // 9. Small DOT graph sanity check (fits cleanly, does not show unnecessary 1:1 button when fit >= 1)
 await page.evaluate(content=>{
  window.dotFixture.setState({scheme:'light'});
  window.dotFixture.setCanvas({id:'dot-small',content,title:'Simple Flow',view:{}});
 },SMALL_DOT);
 await page.waitForFunction(()=>{
  const img=document.querySelector('.a-diagram-stage img');
  return Boolean(img&&img.complete&&img.naturalWidth>0&&getComputedStyle(img).visibility==='visible');
 },{timeout:20000});
 await page.waitForTimeout(80);
 const smallCheck=await page.evaluate(()=>{
  const stage=document.querySelector('.a-diagram-stage');
  const img=stage.querySelector('img');
  const stageRect=stage.getBoundingClientRect();
  const imgRect=img.getBoundingClientRect();
  return {
   naturalWidth:img.naturalWidth,
   naturalHeight:img.naturalHeight,
   imgWidth:Math.round(imgRect.width),
   imgHeight:Math.round(imgRect.height),
   fits:imgRect.width<=stageRect.width+1&&imgRect.height<=stageRect.height+1,
   has1to1Button:Boolean(document.querySelector('button[aria-label="1:1 actual size"]')),
  };
 });
 await maybeShot(page,'dot-small-fit-light.png');
 record('small-dot-check',smallCheck);
 assert.equal(smallCheck.fits,true,'Small DOT graph must fit inside stage');
 assert.equal(smallCheck.has1to1Button,false,'Small graph already at >= 100% natural scale should not show 1:1 button');

 // 10. Unreachable 1:1 hidden when fit < 1/64 (e.g. >5500px tall chain in ~82px stage -> 1/fit > 64)
 const ULTRA_TALL_DOT=`digraph UltraTall {\n  rankdir=TB;\n  ${Array.from({length:95},(_,i)=>`n${i} -> n${i+1};`).join('\n  ')}\n}`;
 await page.evaluate(content=>{
  window.dotFixture.setState({scheme:'light',width:920,height:240});
  window.dotFixture.setCanvas({id:'dot-ultra-tall',kind:'dot',content,title:'Ultra Tall Chain',view:{}});
 },ULTRA_TALL_DOT);
 await page.waitForFunction(()=>{
  const img=document.querySelector('.a-diagram-stage img');
  return Boolean(img&&img.complete&&img.naturalWidth>0&&getComputedStyle(img).visibility==='visible');
 },{timeout:20000});
 await page.waitForTimeout(100);
 const ultraTallCheck=await page.evaluate(()=>{
  const stage=document.querySelector('.a-diagram-stage');
  const img=stage.querySelector('img');
  const fit=Math.min((stage.clientWidth-8)/img.naturalWidth,(stage.clientHeight-8)/img.naturalHeight);
  return {
   naturalHeight:img.naturalHeight,
   stageHeight:stage.clientHeight,
   fit,
   requiredZoomFor1to1:1/fit,
   has1to1Button:Boolean(document.querySelector('button[aria-label="1:1 actual size"]')),
  };
 });
 record('unreachable-1to1-hidden',ultraTallCheck);
 assert.ok(ultraTallCheck.requiredZoomFor1to1>64,`Expected ultra-tall test graph to require >64x zoom for 1:1, got ${ultraTallCheck.requiredZoomFor1to1}`);
 assert.equal(ultraTallCheck.has1to1Button,false,'1:1 button must be hidden when 1/fit exceeds maxZoom (64)');

 // 11. Embedded Markdown diagram preserves bottom margin (10px)
 await page.evaluate(dot=>{
  window.dotFixture.setState({scheme:'light',width:920,height:680});
  window.dotFixture.setCanvas({
   id:'md-embedded-dot',
   kind:'markdown',
   content:`# Embedded\n\n\`\`\`dot\n${dot}\n\`\`\`\n\nParagraph below diagram.`,
   title:'Markdown with DOT',
   view:{},
  });
 },SMALL_DOT);
 await page.waitForFunction(()=>{
  const img=document.querySelector('.a-diagram.embedded .a-diagram-stage img');
  return Boolean(img&&img.complete&&img.naturalWidth>0);
 },{timeout:20000});
 await page.waitForTimeout(80);
 const embeddedMargin=await page.evaluate(()=>{
  const stage=document.querySelector('.a-diagram.embedded .a-diagram-stage');
  const style=getComputedStyle(stage);
  return {marginTop:style.marginTop,marginBottom:style.marginBottom};
 });
 record('embedded-markdown-diagram-margin',embeddedMargin);
 assert.equal(embeddedMargin.marginBottom,'10px','Embedded Markdown diagram must preserve 10px bottom margin');

 // 12. Generation advance replays error status on errored diagram
 await page.evaluate(()=>{
  window.dotFixture.clearCalls();
  window.dotFixture.setCanvas({
   id:'dot-too-large',
   kind:'dot',
   generation:1,
   content:'digraph {'+'a->b;'.repeat(11000)+'}',
   title:'Oversized DOT',
   view:{},
  });
 });
 await page.waitForTimeout(80);
 await page.evaluate(()=>window.dotFixture.clearCalls());
 await page.evaluate(()=>window.dotFixture.setCanvas(prev=>({generation:(prev.generation||1)+1})));
 await page.waitForTimeout(80);
 const errorReplayReports=await page.evaluate(()=>window.dotFixture.calls.filter(c=>c.name==='canvas.report').map(c=>c.args));
 record('generation-advance-error-replay',{errorReplayReports});
 assert.equal(errorReplayReports.length,1,'Generation advance on errored diagram must replay error status');
 assert.equal(errorReplayReports[0].status,'error');

 assert.deepEqual(pageErrors,[],`Unexpected page errors: ${pageErrors.join('; ')}`);
 assert.deepEqual(consoleErrors,[],`Unexpected console errors: ${consoleErrors.join('; ')}`);

 if(outDir){
  await fs.writeFile(path.join(outDir,'dot-diagram-observations.json'),JSON.stringify({records,pageErrors,consoleErrors},null,2));
 }
 console.log('ALL_DOT_DIAGRAM_BROWSER_CHECKS_PASSED');
}finally{
 await browser.close();
 await server.close();
}
