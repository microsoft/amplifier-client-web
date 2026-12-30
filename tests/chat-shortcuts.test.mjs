import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

// Watcher timers must not survive the fake-clock resets used by these SSR checks.
const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ChatShortcutScope,ChatShortcutBadge}=await server.ssrLoadModule('/src/chat-shortcuts.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>server.close());

for(const missing of ['window','document'])test(`shortcut scope stays passive without ${missing}`,async()=>{
 const saved={window:globalThis.window,document:globalThis.document},calls=[];
 const target={addEventListener:()=>calls.push('add'),removeEventListener:()=>calls.push('remove')};
 globalThis.window=target;globalThis.document=target;delete globalThis[missing];
 let root;
 try{
  await act(async()=>{root=create(React.createElement(ChatShortcutScope,{enabled:true,navigation:{current:null},scope:'chat-a'},React.createElement('button',null,'Existing chat')))});
  assert.equal(root.root.findByType('button').children[0],'Existing chat');
  assert.deepEqual(calls,[]);
  await act(async()=>root.unmount());root=null;
 }finally{
  if(root)await act(async()=>root.unmount());
  for(const name of ['window','document'])if(saved[name]===undefined)delete globalThis[name];else globalThis[name]=saved[name];
 }
});

function createDomEnv({platform='MacIntel',rows=[],overlays=[],scrollerRect={top:0,bottom:500,height:500}}={}){
 const winListeners=new Map(),docListeners=new Map();
 const add=(map,type,fn)=>{if(!map.has(type))map.set(type,new Set());map.get(type).add(fn);};
 const remove=(map,type,fn)=>map.get(type)?.delete(fn);
 const emit=(map,type,event)=>{for(const fn of [...(map.get(type)||[])])fn(event);};

 const rowElements=rows.map((spec,idx)=>{
  const clicks=[];
  const button={
   isConnected:spec.buttonConnected??true,
   disabled:spec.disabled??false,
   closest:()=>null,
   getClientRects:()=>spec.buttonVisible===false?[]:[{}],
   click:()=>{clicks.push(spec.id);},
  };
  const el={
   dataset:{sessionId:spec.id},
   isConnected:spec.connected??true,
   _hidden:spec.hidden??false,
   _inert:spec.inert??false,
   _rect:spec.rect??{top:idx*40,bottom:(idx+1)*40,height:40},
   _clicks:clicks,
   _button:button,
   closest:sel=>((sel.includes('[hidden]')&&el._hidden)||(sel.includes('[inert]')&&el._inert))?el:null,
   getClientRects:()=>spec.visible===false?[]:[el._rect],
   getBoundingClientRect:()=>el._rect,
   querySelector:sel=>{
    if(sel==='.a-nav-chat-select:not(:disabled)')return button.disabled?null:button;
    if(sel==='.a-nav-chat-select')return button;
    return null;
   },
  };
  return el;
 });

 const scroller={getBoundingClientRect:()=>scrollerRect};
 const nav={
  isConnected:true,
  closest:()=>null,
  getClientRects:()=>[{}],
  querySelector:sel=>sel==='.a-nav-content'?scroller:null,
  querySelectorAll:sel=>sel==='.a-nav-chat[data-session-id]'?rowElements:[],
 };

 const doc={
  hidden:false,
  activeElement:{closest:()=>null},
  querySelectorAll:()=>overlays,
  addEventListener:(type,fn)=>add(docListeners,type,fn),
  removeEventListener:(type,fn)=>remove(docListeners,type,fn),
 };
 const win={
  addEventListener:(type,fn)=>add(winListeners,type,fn),
  removeEventListener:(type,fn)=>remove(winListeners,type,fn),
 };

 const saved={
  window:globalThis.window,
  document:globalThis.document,
  navigator:Object.getOwnPropertyDescriptor(globalThis,'navigator'),
 };
 globalThis.window=win;
 globalThis.document=doc;
 Object.defineProperty(globalThis,'navigator',{value:{platform},configurable:true});

 const keyEvent=(overrides={})=>{
  const state={prevented:false,stopped:false};
  return {
   key:'',code:'',metaKey:false,ctrlKey:false,altKey:false,shiftKey:false,repeat:false,isComposing:false,
   preventDefault(){state.prevented=true;},
   stopPropagation(){state.stopped=true;},
   _state:state,
   ...overrides,
  };
 };

 return {
  nav,doc,win,rowElements,keyEvent,
  emitWin:(type,e)=>emit(winListeners,type,e),
  emitDoc:(type,e)=>emit(docListeners,type,e),
  restore(){
   for(const name of ['window','document']){
    if(saved[name]===undefined)delete globalThis[name];else globalThis[name]=saved[name];
   }
   if(saved.navigator)Object.defineProperty(globalThis,'navigator',saved.navigator);
   else delete globalThis.navigator;
  },
 };
}

test('Cmd+1..9 on Mac and Ctrl+1..9 on Windows/Linux reveal after 400ms, switch immediately, include duplicates, work while editing, and skip Digit0',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 for(const {platform,key,mod} of [
  {platform:'MacIntel',key:'Meta',mod:'metaKey'},
  {platform:'Win32',key:'Control',mod:'ctrlKey'},
 ]){
  const env=createDomEnv({
   platform,
   rows:[
    {id:'chat-pinned'},
    {id:'chat-second'},
    {id:'chat-pinned'}, // duplicate session ID in Recent must get its own number (3)
    {id:'chat-offscreen',rect:{top:600,bottom:640,height:40}}, // below scroller viewport -> excluded
    {id:'chat-hidden',hidden:true},
   ],
  });
  // Simulate active composer textbox: shortcuts must still work while typing.
  env.doc.activeElement={closest:sel=>sel.includes('textbox')?{}:null};
  const refs=env.rowElements.map(el=>({current:el}));
  let root;
  try{
   await act(async()=>{
    root=create(React.createElement(
     ChatShortcutScope,
     {enabled:true,navigation:{current:env.nav},scope:'s1'},
     ...refs.map((rowRef,i)=>React.createElement(ChatShortcutBadge,{key:i,rowRef}))
    ));
   });
   // No live region (avoids NVDA/JAWS Ctrl speech-stop collision).
   assert.equal(root.root.findAll(n=>n.props?.role==='status').length,0);

   // Holding primary modifier alone does not flash before 400ms, reveals at 400ms.
   await act(async()=>{env.emitWin('keydown',env.keyEvent({key,[mod]:true}))});
   assert.equal(root.root.findAllByType('kbd').length,0);
   await act(async()=>{t.mock.timers.tick(399)});
   assert.equal(root.root.findAllByType('kbd').length,0);
   await act(async()=>{t.mock.timers.tick(1)});
   const kbds=root.root.findAllByType('kbd');
   assert.equal(kbds.length,3,'duplicate session ID gets its own badge; offscreen & hidden rows excluded');
   assert.deepEqual(kbds.map(k=>k.children[0]),['1','2','3']);
   assert.ok(kbds.every(k=>k.props['aria-hidden']==='true'));

   // Pressing Digit3 activates the 3rd row (duplicate of chat-pinned) and keeps badges visible while held.
   const press3=env.keyEvent({key:'3',code:'Digit3',[mod]:true});
   await act(async()=>{env.emitWin('keydown',press3)});
   assert.equal(press3._state.prevented,true);
   assert.equal(press3._state.stopped,true);
   assert.deepEqual(env.rowElements[2]._clicks,['chat-pinned']);
   assert.deepEqual(root.root.findAllByType('kbd').map(k=>k.children[0]),['1','2','3']);

   // Repeat Digit3 while held still prevents default/propagation without double-clicking or dismissing badges.
   const repeat3=env.keyEvent({key:'3',code:'Digit3',[mod]:true,repeat:true});
   await act(async()=>{env.emitWin('keydown',repeat3)});
   assert.equal(repeat3._state.prevented,true);
   assert.equal(repeat3._state.stopped,true);
   assert.equal(env.rowElements[2]._clicks.length,1);
   assert.equal(root.root.findAllByType('kbd').length,3);

   // Tapping another digit (distinct session) while still holding primary switches again without re-pressing primary.
   const press2whileHeld=env.keyEvent({key:'2',code:'Digit2',[mod]:true});
   await act(async()=>{env.emitWin('keydown',press2whileHeld)});
   assert.deepEqual(env.rowElements[1]._clicks,['chat-second']);
   assert.deepEqual(root.root.findAllByType('kbd').map(k=>k.children[0]),['1','2','3']);
   const press1=env.keyEvent({key:'1',code:'Digit1',[mod]:true});
   await act(async()=>{env.emitWin('keydown',press1)});
   assert.deepEqual(env.rowElements[0]._clicks,['chat-pinned']);
   assert.deepEqual(root.root.findAllByType('kbd').map(k=>k.children[0]),['1','2','3']);

   // Releasing primary finally hides badges.
   await act(async()=>{env.emitWin('keyup',env.keyEvent({key}))});
   assert.equal(root.root.findAllByType('kbd').length,0);

   // Immediate switch works before 400ms reveal fires, and releasing quickly never flashes badges.
   await act(async()=>{env.emitWin('keydown',env.keyEvent({key,[mod]:true}))});
   const press2=env.keyEvent({key:'2',code:'Digit2',[mod]:true});
   await act(async()=>{env.emitWin('keydown',press2)});
   assert.equal(env.rowElements[1]._clicks.length,2);
   assert.equal(root.root.findAllByType('kbd').length,0);
   await act(async()=>{env.emitWin('keyup',env.keyEvent({key}))});
   await act(async()=>{t.mock.timers.tick(500)});
   assert.equal(root.root.findAllByType('kbd').length,0);

   // Immediate switch followed by continuing to hold primary reveals numbers at 400ms for further taps.
   await act(async()=>{env.emitWin('keydown',env.keyEvent({key,[mod]:true}))});
   await act(async()=>{env.emitWin('keydown',env.keyEvent({key:'2',code:'Digit2',[mod]:true}))});
   assert.equal(env.rowElements[1]._clicks.length,3);
   await act(async()=>{t.mock.timers.tick(400)});
   assert.deepEqual(root.root.findAllByType('kbd').map(k=>k.children[0]),['1','2','3']);
   await act(async()=>{env.emitWin('keydown',env.keyEvent({key:'1',code:'Digit1',[mod]:true}))});
   assert.equal(env.rowElements[0]._clicks.length,2);
   assert.equal(root.root.findAllByType('kbd').length,3);
   await act(async()=>{env.emitWin('keyup',env.keyEvent({key}))});
   assert.equal(root.root.findAllByType('kbd').length,0);

   // Digit0 is left completely untouched (reserved for zoom reset) and disarms reveal.
   await act(async()=>{env.emitWin('keydown',env.keyEvent({key,[mod]:true}))});
   const press0=env.keyEvent({key:'0',code:'Digit0',[mod]:true});
   await act(async()=>{env.emitWin('keydown',press0)});
   assert.equal(press0._state.prevented,false);
   await act(async()=>{t.mock.timers.tick(500)});
   assert.equal(root.root.findAllByType('kbd').length,0);
   await act(async()=>{env.emitWin('keyup',env.keyEvent({key}))});

   // Old Alt+Shift chord does nothing.
   await act(async()=>{env.emitWin('keydown',env.keyEvent({key:'Shift',altKey:true,shiftKey:true}))});
   await act(async()=>{t.mock.timers.tick(1000)});
   assert.equal(root.root.findAllByType('kbd').length,0);
   await act(async()=>{root.unmount()});root=null;
  }finally{
   if(root)await act(async()=>root.unmount());
   env.restore();
  }
 }
});

test('strict modifier guard hides badges, never re-arms on extra modifier release, and respects overlays vs passive hover peek',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const hoverPeek={isConnected:true,closest:()=>null,getClientRects:()=>[{}],matches:sel=>sel==='.a-navigation-flyout[data-locked="false"]'};
 const modal={isConnected:true,closest:()=>null,getClientRects:()=>[{}],matches:()=>false};
 const overlays=[hoverPeek];
 const env=createDomEnv({platform:'MacIntel',rows:[{id:'a'},{id:'b'}],overlays});
 const refs=env.rowElements.map(el=>({current:el}));
 let root;
 try{
  await act(async()=>{
   root=create(React.createElement(
    ChatShortcutScope,
    {enabled:true,navigation:{current:env.nav},scope:'s1'},
    ...refs.map((rowRef,i)=>React.createElement(ChatShortcutBadge,{key:i,rowRef}))
   ));
  });

  // Passive hover-peek flyout does NOT block shortcuts.
  await act(async()=>{env.emitWin('keydown',env.keyEvent({key:'Meta',metaKey:true}))});
  await act(async()=>{t.mock.timers.tick(400)});
  assert.equal(root.root.findAllByType('kbd').length,2);

  // Adding Shift immediately hides badges; releasing Shift while Meta stays held must NOT re-arm.
  await act(async()=>{env.emitWin('keydown',env.keyEvent({key:'Shift',metaKey:true,shiftKey:true}))});
  assert.equal(root.root.findAllByType('kbd').length,0);
  await act(async()=>{env.emitWin('keyup',env.keyEvent({key:'Shift',metaKey:true,shiftKey:false}))});
  await act(async()=>{t.mock.timers.tick(600)});
  assert.equal(root.root.findAllByType('kbd').length,0,'releasing extra modifier must require fresh primary press');
  // Even a stray Meta keydown while still held stays disarmed until Meta keyup.
  await act(async()=>{env.emitWin('keydown',env.keyEvent({key:'Meta',metaKey:true}))});
  await act(async()=>{t.mock.timers.tick(600)});
  assert.equal(root.root.findAllByType('kbd').length,0);
  await act(async()=>{env.emitWin('keyup',env.keyEvent({key:'Meta',metaKey:false}))});

  // Fresh Meta press works again; pointerdown and wheel cancel immediately.
  for(const interrupt of ['pointerdown','wheel']){
   await act(async()=>{env.emitWin('keydown',env.keyEvent({key:'Meta',metaKey:true}))});
   await act(async()=>{t.mock.timers.tick(400)});
   assert.equal(root.root.findAllByType('kbd').length,2);
   await act(async()=>{env.emitWin(interrupt,{metaKey:true})});
   assert.equal(root.root.findAllByType('kbd').length,0);
   await act(async()=>{env.emitWin('keyup',env.keyEvent({key:'Meta',metaKey:false}))});
  }

  // Disconnected row during gesture is safely ignored on click revalidation.
  await act(async()=>{env.emitWin('keydown',env.keyEvent({key:'Meta',metaKey:true}))});
  await act(async()=>{t.mock.timers.tick(400)});
  env.rowElements[0].isConnected=false;
  await act(async()=>{env.emitWin('keydown',env.keyEvent({key:'1',code:'Digit1',metaKey:true}))});
  assert.deepEqual(env.rowElements[0]._clicks,[]);
  env.rowElements[0].isConnected=true;
  await act(async()=>{env.emitWin('keyup',env.keyEvent({key:'Meta',metaKey:false}))});

  // Visible modal dialog blocks shortcuts.
  overlays.push(modal);
  await act(async()=>{env.emitWin('keydown',env.keyEvent({key:'Meta',metaKey:true}))});
  await act(async()=>{t.mock.timers.tick(400)});
  assert.equal(root.root.findAllByType('kbd').length,0);
  await act(async()=>{env.emitWin('keyup',env.keyEvent({key:'Meta',metaKey:false}))});
  overlays.pop();

  // Escape, blur, visibilitychange, IME composition, and non-digit keys cancel cleanly.
  await act(async()=>{env.emitWin('keydown',env.keyEvent({key:'Meta',metaKey:true}))});
  await act(async()=>{t.mock.timers.tick(400)});
  assert.equal(root.root.findAllByType('kbd').length,2);
  const esc=env.keyEvent({key:'Escape'});
  await act(async()=>{env.emitWin('keydown',esc)});
  assert.equal(esc._state.prevented,true);
  assert.equal(root.root.findAllByType('kbd').length,0);
  await act(async()=>{env.emitWin('keyup',env.keyEvent({key:'Meta',metaKey:false}))});

  await act(async()=>{env.emitWin('keydown',env.keyEvent({key:'Meta',metaKey:true}))});
  await act(async()=>{t.mock.timers.tick(400)});
  assert.equal(root.root.findAllByType('kbd').length,2);
  await act(async()=>{env.emitWin('blur',{})});
  assert.equal(root.root.findAllByType('kbd').length,0);
  // Tapping a digit after blur without a fresh primary keydown must not re-arm badges.
  await act(async()=>{env.emitWin('keydown',env.keyEvent({key:'2',code:'Digit2',metaKey:true}))});
  await act(async()=>{t.mock.timers.tick(500)});
  assert.equal(root.root.findAllByType('kbd').length,0);
  await act(async()=>{env.emitWin('keyup',env.keyEvent({key:'Meta',metaKey:false}))});

  await act(async()=>{env.emitWin('keydown',env.keyEvent({key:'Meta',metaKey:true}))});
  await act(async()=>{t.mock.timers.tick(400)});
  assert.equal(root.root.findAllByType('kbd').length,2);
  env.doc.hidden=true;
  await act(async()=>{env.emitDoc('visibilitychange',{})});
  assert.equal(root.root.findAllByType('kbd').length,0);
  env.doc.hidden=false;
  await act(async()=>{env.emitWin('keydown',env.keyEvent({key:'2',code:'Digit2',metaKey:true}))});
  await act(async()=>{t.mock.timers.tick(500)});
  assert.equal(root.root.findAllByType('kbd').length,0);
  await act(async()=>{env.emitWin('keyup',env.keyEvent({key:'Meta',metaKey:false}))});

  // Scope prop change cancels active badges and tapping a digit without releasing Meta does not re-arm them.
  await act(async()=>{env.emitWin('keydown',env.keyEvent({key:'Meta',metaKey:true}))});
  await act(async()=>{t.mock.timers.tick(400)});
  assert.equal(root.root.findAllByType('kbd').length,2);
  await act(async()=>{
   root.update(React.createElement(
    ChatShortcutScope,
    {enabled:true,navigation:{current:env.nav},scope:'s2'},
    ...refs.map((rowRef,i)=>React.createElement(ChatShortcutBadge,{key:i,rowRef}))
   ));
  });
  assert.equal(root.root.findAllByType('kbd').length,0);
  await act(async()=>{env.emitWin('keydown',env.keyEvent({key:'2',code:'Digit2',metaKey:true}))});
  await act(async()=>{t.mock.timers.tick(500)});
  assert.equal(root.root.findAllByType('kbd').length,0);
  await act(async()=>{env.emitWin('keyup',env.keyEvent({key:'Meta',metaKey:false}))});

  // IME composition cancels without switching.
  await act(async()=>{env.emitWin('keydown',env.keyEvent({key:'Meta',metaKey:true}))});
  await act(async()=>{t.mock.timers.tick(400)});
  await act(async()=>{env.emitWin('keydown',env.keyEvent({key:'1',code:'Digit1',metaKey:true,isComposing:true}))});
  assert.equal(root.root.findAllByType('kbd').length,0);
  assert.deepEqual(env.rowElements[0]._clicks,[]);
  await act(async()=>{env.emitWin('keyup',env.keyEvent({key:'Meta',metaKey:false}))});

  // Non-digit shortcut (e.g. Cmd+C) cancels pending reveal without flashing.
  await act(async()=>{env.emitWin('keydown',env.keyEvent({key:'Meta',metaKey:true}))});
  await act(async()=>{env.emitWin('keydown',env.keyEvent({key:'c',code:'KeyC',metaKey:true}))});
  await act(async()=>{t.mock.timers.tick(500)});
  assert.equal(root.root.findAllByType('kbd').length,0);
  await act(async()=>{env.emitWin('keyup',env.keyEvent({key:'Meta',metaKey:false}))});

  // Synthetic wheel with modifier (e.g. pinch-zoom when not holding primary) must NOT disarm next hold.
  await act(async()=>{env.emitWin('wheel',{metaKey:true,ctrlKey:true})});
  await act(async()=>{env.emitWin('keydown',env.keyEvent({key:'Meta',metaKey:true}))});
  await act(async()=>{t.mock.timers.tick(400)});
  assert.equal(root.root.findAllByType('kbd').length,2);
  await act(async()=>{env.emitWin('keyup',env.keyEvent({key:'Meta',metaKey:false}))});

  await act(async()=>{root.unmount()});root=null;
 }finally{
  if(root)await act(async()=>root.unmount());
  env.restore();
 }
});

test('snapshot caps shortcut badges at 9 visible rows',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const rows=Array.from({length:12},(_,i)=>({id:`chat-${i+1}`,rect:{top:i*30,bottom:(i+1)*30,height:30}}));
 const env=createDomEnv({platform:'MacIntel',rows,scrollerRect:{top:0,bottom:500,height:500}});
 const refs=env.rowElements.map(el=>({current:el}));
 let root;
 try{
  await act(async()=>{
   root=create(React.createElement(
    ChatShortcutScope,
    {enabled:true,navigation:{current:env.nav},scope:'s1'},
    ...refs.map((rowRef,i)=>React.createElement(ChatShortcutBadge,{key:i,rowRef}))
   ));
  });
  await act(async()=>{env.emitWin('keydown',env.keyEvent({key:'Meta',metaKey:true}))});
  await act(async()=>{t.mock.timers.tick(400)});
  const kbds=root.root.findAllByType('kbd');
  assert.equal(kbds.length,9);
  assert.deepEqual(kbds.map(k=>k.children[0]),['1','2','3','4','5','6','7','8','9']);
  await act(async()=>{root.unmount()});root=null;
 }finally{
  if(root)await act(async()=>root.unmount());
  env.restore();
 }
});
