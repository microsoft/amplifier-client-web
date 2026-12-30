import {test} from 'node:test';
import assert from 'node:assert/strict';
import {changedFrontend,createAutoReload,isEditableElement,reloadWhenSaved} from '../src/app-reload.js';
import {registerMcpRetirement,retireMcpAppsForReload} from '../src/mcp-app-teardown.js';
test('only a different valid installed frontend prompts reload, including a same-version rebuild',()=>{
 const loaded={id:'aaaaaaaaaaaaaaaa',version:'0.20.15'};
 assert.equal(changedFrontend(loaded,{id:'bbbbbbbbbbbbbbbb',version:'0.20.15'}),true);
 assert.equal(changedFrontend(loaded,{...loaded,version:'0.20.16'}),true);
 assert.equal(changedFrontend(loaded,{...loaded}),false);
 for(const value of [null,{}, {id:'dev'},{id:'unknown'}])assert.equal(changedFrontend(loaded,value),false);
 assert.equal(changedFrontend({id:'dev'},loaded),false);
});
test('reload waits for saves and refuses to reload after a failed save',async()=>{
 const events=[];let finish;const saved=new Promise(resolve=>finish=resolve);
 const pending=reloadWhenSaved({prepare:()=>saved,reload:()=>events.push('reload')});
 assert.deepEqual(events,[]);finish();await pending;assert.deepEqual(events,['reload']);
 await assert.rejects(reloadWhenSaved({prepare:async()=>{throw Error('offline')},reload:()=>events.push('lost draft')}),/offline/);
 assert.deepEqual(events,['reload']);
});
test('controlled reload saves then awaits mounted App retirement including a newly mounted owner',async()=>{
 const events=[];let finish;const held=new Promise(resolve=>finish=resolve);
 const remove=registerMcpRetirement(()=>{events.push('teardown');return held});
 let removeNew;
 try{
  const reloading=reloadWhenSaved({prepare:async()=>events.push('saved'),retire:retireMcpAppsForReload,reload:()=>events.push('reload')});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(events,['saved','teardown']);
  removeNew=registerMcpRetirement(async()=>events.push('new teardown'));
  finish();await reloading;
  assert.deepEqual(events,['saved','teardown','new teardown','reload']);
 }finally{remove();removeNew?.();}
});
test('failed save or late dirty guard never starts App retirement',async()=>{
 let retires=0,checks=0;
 const remove=registerMcpRetirement(()=>{retires++});
 try{
  await assert.rejects(reloadWhenSaved({prepare:async()=>{throw Error('failed')},retire:retireMcpAppsForReload,reload:()=>assert.fail()}),/failed/);
  await assert.rejects(reloadWhenSaved({prepare:async()=>{},assertReady:()=>{if(++checks===2)throw Error('dirty')},retire:retireMcpAppsForReload,reload:()=>assert.fail()}),/dirty/);
  assert.equal(retires,0);
 }finally{remove()}
});

function createClock(){
 let time=1000,nextId=1;
 const timers=new Map();
 return {
  now:()=>time,
  setTimer:(fn,ms)=>{const id=nextId++;timers.set(id,{fn,at:time+Math.max(0,ms)});return id},
  clearTimer:id=>timers.delete(id),
  async advance(ms){
   const target=time+ms;
   while(true){
    let earliest=null;
    for(const [id,entry] of timers){
     if(entry.at<=target&&(!earliest||entry.at<earliest.at))earliest={id,...entry};
    }
    if(!earliest)break;
    timers.delete(earliest.id);
    time=earliest.at;
    await earliest.fn();
   }
   time=target;
  },
  pendingCount:()=>timers.size,
 };
}

test('createAutoReload reloads after unfocused grace period and cancels if focus returns',async()=>{
 const clock=createClock();
 let focused=false,visible=true,reloads=0;
 const ctrl=createAutoReload({
  onReload:async()=>{reloads++},
  isFocused:()=>focused,
  isVisible:()=>visible,
  isEditing:()=>false,
  hasSelection:()=>false,
  hasOpenDialog:()=>false,
  now:clock.now,setTimer:clock.setTimer,clearTimer:clock.clearTimer,
  unfocusedDelayMs:20_000,idleDelayMs:120_000,
 });
 try{
  ctrl.setTarget({id:'bbbbbbbbbbbbbbbb',version:'0.3.4'});
  await clock.advance(19_999);
  assert.equal(reloads,0);
  // Returning focus before the 20s grace period expires cancels the unfocused reload.
  focused=true;ctrl.refresh();
  await clock.advance(5_000);
  assert.equal(reloads,0);
  // Stepping away again starts a fresh 20s grace period and reloads cleanly.
  focused=false;ctrl.refresh();
  await clock.advance(20_000);
  assert.equal(reloads,1);
 }finally{ctrl.dispose()}
});

test('createAutoReload waits for focused idle and never fires while editing, blocked, selecting, or in a dialog',async()=>{
 const clock=createClock();
 let blocked=false,editing=true,selection=false,dialog=false,reloads=0;
 const ctrl=createAutoReload({
  onReload:async()=>{reloads++},
  isBlocked:()=>blocked,
  isEditing:()=>editing,
  isFocused:()=>true,
  isVisible:()=>true,
  hasSelection:()=>selection,
  hasOpenDialog:()=>dialog,
  now:clock.now,setTimer:clock.setTimer,clearTimer:clock.clearTimer,
  unfocusedDelayMs:20_000,idleDelayMs:120_000,
 });
 try{
  ctrl.setTarget({id:'cccccccccccccccc',version:'0.3.4'});
  // Editing in a focused field suppresses scheduling completely.
  await clock.advance(200_000);
  assert.equal(reloads,0);
  // Leaving the input schedules the idle timer, which activity resets.
  editing=false;ctrl.activity();
  await clock.advance(100_000);
  assert.equal(reloads,0);
  ctrl.activity();
  await clock.advance(100_000);
  assert.equal(reloads,0);
  // Blocking conditions suppress firing even past the idle threshold.
  dialog=true;ctrl.refresh();
  await clock.advance(50_000);
  assert.equal(reloads,0);
  dialog=false;selection=true;ctrl.refresh();
  await clock.advance(50_000);
  assert.equal(reloads,0);
  selection=false;blocked=true;ctrl.refresh();
  await clock.advance(50_000);
  assert.equal(reloads,0);
  // Clearing guards while already idle past 120s triggers reload immediately.
  blocked=false;ctrl.refresh();
  await clock.advance(0);
  assert.equal(reloads,1);
 }finally{ctrl.dispose()}
});

test('createAutoReload stops auto-retrying after a real failure but reschedules on user-activity deferral',async()=>{
 const clock=createClock();
 let attempts=0,mode='defer';
 const ctrl=createAutoReload({
  onReload:async()=>{
   attempts++;
   if(mode==='defer')throw Object.assign(Error('active'),{autoReloadDeferred:true});
   if(mode==='fail')throw Error('offline');
  },
  isFocused:()=>false,
  isVisible:()=>true,
  isEditing:()=>false,
  hasSelection:()=>false,
  hasOpenDialog:()=>false,
  now:clock.now,setTimer:clock.setTimer,clearTimer:clock.clearTimer,
  unfocusedDelayMs:10_000,idleDelayMs:60_000,
 });
 try{
  ctrl.setTarget({id:'dddddddddddddddd',version:'0.3.4'});
  await clock.advance(10_000);
  assert.equal(attempts,1);
  // Real failure records failedId and never loops for the same build.
  mode='fail';
  ctrl.refresh();
  await clock.advance(10_000);
  assert.equal(attempts,2);
  ctrl.refresh();
  await clock.advance(60_000);
  assert.equal(attempts,2);
  // A newer build clears failedId and can auto-reload again.
  mode='ok';
  ctrl.setTarget({id:'eeeeeeeeeeeeeeee',version:'0.3.5'});
  await clock.advance(10_000);
  assert.equal(attempts,3);
 }finally{ctrl.dispose()}
});

test('isEditableElement distinguishes text inputs, selects, and contenteditable from buttons',()=>{
 assert.equal(isEditableElement({tagName:'INPUT'}),true);
 assert.equal(isEditableElement({tagName:'TEXTAREA'}),true);
 assert.equal(isEditableElement({tagName:'SELECT'}),true);
 assert.equal(isEditableElement({tagName:'DIV',isContentEditable:true}),true);
 assert.equal(isEditableElement({tagName:'BUTTON',isContentEditable:false}),false);
 assert.equal(isEditableElement(null),false);
});
