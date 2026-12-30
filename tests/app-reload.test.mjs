import {test} from 'node:test';
import assert from 'node:assert/strict';
import {changedFrontend,createAutoReload,hasActiveSelection,hasBlockingModal,isEditableElement,readAttemptedAutoReload,reloadWhenSaved,writeAttemptedAutoReload} from '../src/app-reload.js';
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
  readAttempted:()=>({available:true,id:null}),
  writeAttempted:()=>true,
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

test('createAutoReload waits for focused idle, rechecks when blocked, and bumps idle on focus return',async()=>{
 const clock=createClock();
 let focused=true,blocked=false,editing=true,selection=false,dialog=false,reloads=0;
 const ctrl=createAutoReload({
  onReload:async()=>{reloads++},
  isBlocked:()=>blocked,
  isEditing:()=>editing,
  isFocused:()=>focused,
  isVisible:()=>true,
  hasSelection:()=>selection,
  hasOpenDialog:()=>dialog,
  readAttempted:()=>({available:true,id:null}),
  writeAttempted:()=>true,
  now:clock.now,setTimer:clock.setTimer,clearTimer:clock.clearTimer,
  unfocusedDelayMs:20_000,idleDelayMs:120_000,blockedRecheckMs:30_000,
 });
 try{
  ctrl.setTarget({id:'cccccccccccccccc',version:'0.3.4'});
  // Editing in a focused field defers via the slow recheck timer without firing.
  await clock.advance(200_000);
  assert.equal(reloads,0);
  // Returning from a short away period resets the idle timer instead of reloading immediately.
  editing=false;ctrl.activity();
  await clock.advance(110_000);
  assert.equal(reloads,0);
  focused=false;ctrl.refresh();
  await clock.advance(15_000);
  assert.equal(reloads,0);
  focused=true;ctrl.refresh();
  await clock.advance(119_999);
  assert.equal(reloads,0);
  // Blocking conditions defer firing and recheck every 30s without going dormant.
  dialog=true;
  await clock.advance(1);
  assert.equal(reloads,0);
  dialog=false;selection=true;
  await clock.advance(30_000);
  assert.equal(reloads,0);
  selection=false;blocked=true;
  await clock.advance(30_000);
  assert.equal(reloads,0);
  // Silent clearing of an imperative guard still reloads on the next recheck tick.
  blocked=false;
  await clock.advance(30_000);
  assert.equal(reloads,1);
 }finally{ctrl.dispose()}
});

test('createAutoReload cancels in-flight preparation on refocus, activity, or disposal before MCP retirement',async()=>{
 const clock=createClock();
 let focused=false,reloads=0,retires=0;
 let releasePrepare;
 const removeMcp=registerMcpRetirement(()=>{retires++});
 const ctrl=createAutoReload({
  onReload:async(_target,{isCancelled})=>{
   await reloadWhenSaved({
    prepare:()=>new Promise(resolve=>{releasePrepare=resolve}),
    assertReady:()=>{if(isCancelled())throw Object.assign(Error('cancelled'),{autoReloadDeferred:true})},
    assertBeforeRetire:()=>{if(isCancelled())throw Object.assign(Error('cancelled'),{autoReloadDeferred:true})},
    assertBeforeReload:()=>{},
    retire:retireMcpAppsForReload,
    reload:()=>{reloads++},
   });
  },
  isFocused:()=>focused,
  isVisible:()=>true,
  isEditing:()=>false,
  hasSelection:()=>false,
  hasOpenDialog:()=>false,
  readAttempted:()=>({available:true,id:null}),
  writeAttempted:()=>true,
  now:clock.now,setTimer:clock.setTimer,clearTimer:clock.clearTimer,
  unfocusedDelayMs:20_000,idleDelayMs:120_000,
 });
 try{
  ctrl.setTarget({id:'ffffffffffffffff',version:'0.3.4'});
  const firstRun=clock.advance(20_000);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(typeof releasePrepare,'function');
  // User returns while prepare() is still pending -> must cancel before retire() and reload().
  focused=true;ctrl.refresh();ctrl.activity();
  releasePrepare();
  await firstRun;
  assert.equal(retires,0);
  assert.equal(reloads,0);
  // Disposal while prepare() is pending also cancels before retire() and reload().
  releasePrepare=null;
  focused=false;ctrl.refresh();
  const secondRun=clock.advance(20_000);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(typeof releasePrepare,'function');
  ctrl.dispose();
  releasePrepare();
  await secondRun;
  assert.equal(retires,0);
  assert.equal(reloads,0);
 }finally{ctrl.dispose();removeMcp()}
});

test('createAutoReload prevents infinite reload loops across reloads and disables auto-reload when storage is unavailable',async()=>{
 const clock=createClock();
 let attempted='1111111111111111',storageAvailable=true,reloads=0;
 const ctrl=createAutoReload({
  onReload:async(_target,{markAttempted})=>{markAttempted();reloads++},
  isFocused:()=>false,
  isVisible:()=>true,
  isEditing:()=>false,
  hasSelection:()=>false,
  hasOpenDialog:()=>false,
  readAttempted:()=>({available:storageAvailable,id:attempted}),
  writeAttempted:id=>{if(!storageAvailable)return false;attempted=id;return true},
  now:clock.now,setTimer:clock.setTimer,clearTimer:clock.clearTimer,
  unfocusedDelayMs:10_000,idleDelayMs:60_000,
 });
 try{
  // Same build ID that was already attempted in this tab must not auto-reload again.
  ctrl.setTarget({id:'1111111111111111',version:'0.3.4'});
  await clock.advance(60_000);
  assert.equal(reloads,0);
  // A newer build ID is allowed and records itself before reloading.
  ctrl.setTarget({id:'2222222222222222',version:'0.3.5'});
  await clock.advance(10_000);
  assert.equal(reloads,1);
  assert.equal(attempted,'2222222222222222');
 }finally{ctrl.dispose()}
 // Restricted/throwing sessionStorage disables auto-reload safely without throwing.
 storageAvailable=false;
 const throwingStorage={getItem(){throw new Error('SecurityError')},setItem(){throw new Error('SecurityError')}};
 assert.deepEqual(readAttemptedAutoReload(throwingStorage),{available:false,id:null});
 assert.equal(writeAttemptedAutoReload('3333333333333333',throwingStorage),false);
 const noStorageCtrl=createAutoReload({
  onReload:async()=>{reloads++},
  isFocused:()=>false,
  isVisible:()=>true,
  isEditing:()=>false,
  hasSelection:()=>false,
  hasOpenDialog:()=>false,
  readAttempted:()=>readAttemptedAutoReload(throwingStorage),
  writeAttempted:id=>writeAttemptedAutoReload(id,throwingStorage),
  now:clock.now,setTimer:clock.setTimer,clearTimer:clock.clearTimer,
  unfocusedDelayMs:10_000,idleDelayMs:60_000,
 });
 try{
  noStorageCtrl.setTarget({id:'3333333333333333',version:'0.3.6'});
  await clock.advance(60_000);
  assert.equal(reloads,1);
 }finally{noStorageCtrl.dispose()}
 // Readable storage whose setItem throws (e.g. quota exceeded) fails before MCP retirement and navigation.
 let retires=0;
 const removeMcp=registerMcpRetirement(()=>{retires++});
 const writeFailCtrl=createAutoReload({
  onReload:async(_target,{markAttempted})=>{
   await reloadWhenSaved({
    prepare:async()=>{},
    assertBeforeRetire:()=>markAttempted(),
    assertBeforeReload:()=>{},
    retire:retireMcpAppsForReload,
    reload:()=>{reloads++},
   });
  },
  isFocused:()=>false,
  isVisible:()=>true,
  isEditing:()=>false,
  hasSelection:()=>false,
  hasOpenDialog:()=>false,
  readAttempted:()=>({available:true,id:null}),
  writeAttempted:()=>false,
  now:clock.now,setTimer:clock.setTimer,clearTimer:clock.clearTimer,
  unfocusedDelayMs:10_000,idleDelayMs:60_000,
 });
 try{
  writeFailCtrl.setTarget({id:'5555555555555555',version:'0.3.7'});
  await clock.advance(10_000);
  assert.equal(retires,0);
  assert.equal(reloads,1);
 }finally{writeFailCtrl.dispose();removeMcp()}
});

test('createAutoReload delays unfocused reload while user scrolls or has a file picker already open at discovery',async()=>{
 const clock=createClock();
 let pickerOpen=true,reloads=0;
 const ctrl=createAutoReload({
  onReload:async()=>{reloads++},
  isBlocked:()=>pickerOpen,
  isFocused:()=>false,
  isVisible:()=>true,
  isEditing:()=>false,
  hasSelection:()=>false,
  hasOpenDialog:()=>false,
  readAttempted:()=>({available:true,id:null}),
  writeAttempted:()=>true,
  now:clock.now,setTimer:clock.setTimer,clearTimer:clock.clearTimer,
  unfocusedDelayMs:20_000,idleDelayMs:120_000,blockedRecheckMs:30_000,
 });
 try{
  // File picker already open before the update target is discovered stays protected.
  ctrl.setTarget({id:'4444444444444444',version:'0.3.6'});
  await clock.advance(55_000);
  assert.equal(reloads,0);
  // Closing picker plus unfocused scroll activity pushes out the 20s timer cleanly.
  pickerOpen=false;
  ctrl.activity();
  await clock.advance(15_000);
  ctrl.activity();
  await clock.advance(15_000);
  assert.equal(reloads,0);
  await clock.advance(5_000);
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
  readAttempted:()=>({available:true,id:null}),
  writeAttempted:()=>true,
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

test('isEditableElement protects iframes and all inputs including composer file inputs while exempting only markdown composer when away',()=>{
 const composerField={tagName:'DIV',isContentEditable:true,matches:sel=>sel==='.a-markdown-composer',closest:sel=>sel==='.a-markdown-composer'?{}:null};
 const composerFileInput={tagName:'INPUT',type:'file',matches:()=>false,closest:sel=>sel==='.a-composer'?{}:null};
 const modalInput={tagName:'INPUT',matches:()=>false,closest:()=>null};
 const iframe={tagName:'IFRAME',matches:()=>false,closest:()=>null};
 assert.equal(isEditableElement(modalInput),true);
 assert.equal(isEditableElement(modalInput,{allowComposer:true}),true);
 assert.equal(isEditableElement(composerFileInput),true);
 assert.equal(isEditableElement(composerFileInput,{allowComposer:true}),true);
 assert.equal(isEditableElement(iframe),true);
 assert.equal(isEditableElement(iframe,{allowComposer:true}),true);
 assert.equal(isEditableElement(composerField),true);
 assert.equal(isEditableElement(composerField,{allowComposer:true}),false);
 assert.equal(isEditableElement({tagName:'TEXTAREA'}),true);
 assert.equal(isEditableElement({tagName:'SELECT'}),true);
 assert.equal(isEditableElement({tagName:'BUTTON',isContentEditable:false}),false);
 assert.equal(isEditableElement(null),false);
});

test('hasBlockingModal detects ARIA dialogs and alertdialogs while exempting clean Settings overlay and hidden nodes',()=>{
 const makeNode=({hidden=false,part=null,inSettings=false,inHidden=false}={})=>({
  hidden,
  getAttribute:name=>name==='data-part'?part:null,
  closest:sel=>sel==='.a-settings-overlay'?(inSettings?{}:null):sel==='[hidden],[inert]'?(inHidden?{}:null):null,
 });
 assert.equal(hasBlockingModal({querySelectorAll:()=>[makeNode()]}),true);
 assert.equal(hasBlockingModal({querySelectorAll:()=>[makeNode({hidden:true})]}),false);
 assert.equal(hasBlockingModal({querySelectorAll:()=>[makeNode({inHidden:true})]}),false);
 assert.equal(hasBlockingModal({querySelectorAll:()=>[makeNode({part:'dialog',inSettings:true})]}),false);
 assert.equal(hasBlockingModal({querySelectorAll:()=>[makeNode({part:'dialog',inSettings:true}),makeNode()]}),true);
 assert.equal(hasActiveSelection({getSelection:()=>({isCollapsed:false})}),true);
 assert.equal(hasActiveSelection({getSelection:()=>({isCollapsed:true})}),false);
 assert.equal(hasActiveSelection({getSelection:()=>null}),false);
});
