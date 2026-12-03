// Real Chromium input, frames and scroll; the real history follower; a
// synthetic pane. No application, host state or stored conversation.
// AMPLIFIER_HISTORY_SCROLL_SOURCE runs the same cases against another source file.
import {readFile} from 'node:fs/promises';
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';

const path=process.env.AMPLIFIER_HISTORY_SCROLL_SOURCE||new URL('../src/history-scroll.js',import.meta.url);
const source=await readFile(path,'utf8');
const expectLoads=process.env.AMPLIFIER_HISTORY_SCROLL_SOURCE?null:true; // Another source is measured, not asserted.
const report={source:String(path).split('/').slice(-2).join('/'),cases:[]};
const browser=await chromium.launch({headless:true});
try{
 const open=async(direction=-1)=>{
  const page=await browser.newPage({viewport:{width:800,height:600}});
  await page.setContent('<style>html,body{margin:0}#pane{height:400px;overflow:auto;overflow-anchor:none}#rows{height:4000px}</style><div id="pane" tabindex="0"><div id="rows"></div></div>');
  await page.evaluate(async({source,direction})=>{
   const {followEarlierHistory,followLaterHistory}=await import('data:text/javascript;base64,'+btoa(source));
   const pane=document.querySelector('#pane');
   Object.assign(window,{pane,loads:0,available:true,hold:false,release:null});
   const load=()=>{window.loads++;if(window.hold)return new Promise(resolve=>{window.release=resolve})};
   if(direction===-1)followEarlierHistory(pane,()=>window.available,load);else followLaterHistory(pane,()=>window.available,load);
   window.frames=count=>new Promise(resolve=>{const next=()=>count--?requestAnimationFrame(next):resolve();next()});
   // Put the pane 60px from the edge the follower watches and let that programmatic move settle.
   window.place=async()=>{pane.scrollTop=direction===-1?60:pane.scrollHeight-pane.clientHeight-60;await window.frames(3)};
   window.edge=direction===-1?0:pane.scrollHeight-pane.clientHeight;
   window.wheel=sign=>pane.dispatchEvent(new WheelEvent('wheel',{deltaY:sign*direction*60,bubbles:true}));
  },{source,direction});
  return page;
 };
 // The follower asks for its frame inside the wheel handler. A frame callback
 // requested right after the wheel therefore runs just after the follower's
 // first callback, in the same frame.
 const forced=async(name,steps,expected,direction=-1)=>{
  const page=await open(direction);
  const loads=await page.evaluate(async steps=>{
   await window.place();window.loads=0;
   for(const step of steps){
    if(step==='wheel')window.wheel(1);
    if(step==='opposite wheel')window.wheel(-1);
    if(step==='move')window.pane.scrollTop=window.edge;
    if(step==='after first callback')await new Promise(resolve=>requestAnimationFrame(resolve));
    if(step==='two frames')await window.frames(2);
    if(step==='focus')document.dispatchEvent(new FocusEvent('focusin'));
    if(step==='resize')window.dispatchEvent(new Event('resize'));
    if(step==='unavailable')window.available=false;
    if(step==='hold')window.hold=true;
    if(step==='place')await window.place();
    if(step==='release'){window.release?.();await window.frames(2)}
   }
   await window.frames(4);return window.loads;
  },steps);
  report.cases.push({name,direction,loads,expected});
  if(expectLoads)assert.equal(loads,expected,name);
  await page.close();
 };
 for(const direction of [-1,1]){
  await forced('pane moved in the task of the wheel',['wheel','move'],1,direction);
  await forced('pane moved right after the follower\'s first callback',['wheel','after first callback','move'],1,direction);
  await forced('pane moved two frames after the wheel',['wheel','two frames','move'],0,direction);
  await forced('no movement',['wheel','two frames'],0,direction);
  await forced('programmatic move without input',['move'],0,direction);
  await forced('contrary wheel inside the kept frame',['wheel','after first callback','opposite wheel','move'],0,direction);
  await forced('focus inside the kept frame',['wheel','after first callback','focus','move'],0,direction);
  await forced('resize inside the kept frame',['wheel','after first callback','resize','move'],0,direction);
  await forced('history no longer available inside the kept frame',['wheel','after first callback','unavailable','move'],0,direction);
  // The second gesture moves the pane again while the first page is still held;
  // after the release a third gesture is a new request.
  await forced('held page request: a second gesture adds none',['hold','wheel','after first callback','move','two frames','place','wheel','move'],1,direction);
  await forced('after the held request ends, a new gesture is a new request',['hold','wheel','after first callback','move','two frames','release','place','wheel','move'],2,direction);
 }
 // Real wheel input through the browser, one gesture at a time.
 for(const direction of [-1,1]){
  const page=await open(direction);let loaded=0,late=0,lateLoaded=0;const gestures=20;
  await page.locator('#pane').hover();
  for(let index=0;index<gestures;index++){
   await page.evaluate(async()=>{await window.place();window.loads=0;window.first=null;
    window.pane.addEventListener('wheel',()=>requestAnimationFrame(()=>{window.first=window.pane.scrollTop!==window.edge}),{once:true,capture:true,passive:true})});
   await page.mouse.wheel(0,direction*60);
   await page.waitForFunction(()=>window.pane.scrollTop===window.edge);
   const result=await page.evaluate(async()=>{await window.frames(4);return {loads:window.loads,unmovedAtFirstFrame:window.first}});
   loaded+=result.loads;if(result.unmovedAtFirstFrame){late++;lateLoaded+=result.loads}
   if(expectLoads)assert.equal(result.loads,1,`real wheel ${index+1}, direction ${direction}`);
  }
  report.cases.push({name:'real wheel gestures',direction,gestures,loaded,firstFrameBeforeMovement:late,loadedOfThose:lateLoaded});
  await page.close();
 }
 console.log(JSON.stringify(report));
}finally{await browser.close()}
