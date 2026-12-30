import assert from 'node:assert/strict';
import test from 'node:test';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

globalThis.IS_REACT_ACT_ENVIRONMENT=true;
globalThis.location={origin:'http://fixture.invalid'};
globalThis.document={head:{},body:{id:'body'},documentElement:{id:'html'},activeElement:null,visibilityState:'visible',getElementById:()=>null,addEventListener(){},removeEventListener(){}};
globalThis.getComputedStyle=()=>({getPropertyValue:()=>'',colorScheme:'light'});
globalThis.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
globalThis.MutationObserver=class {observe(){} disconnect(){}};
globalThis.requestAnimationFrame=()=>1;
globalThis.cancelAnimationFrame=()=>{};

const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {
 buildCanvasReloadArgs,
 canvasReloadAriaKeyShortcut,
 canvasReloadShortcutLabel,
 canvasReloadTooltip,
 dispatchCanvasReload,
 isCanvasReloadBlocked,
 isCanvasReloadShortcut,
 isEditableTarget,
 isFocusInsideCanvas,
 normalizeCanvasReloadAction,
 normalizeReloadToken,
}=await server.ssrLoadModule('/src/canvas-reload.js');
const {createCanvasReloadGuard}=await server.ssrLoadModule('/src/canvas-reload-guard.js');
const {CanvasWorkspace}=await server.ssrLoadModule('/src/canvas-workspace.jsx');
const {CanvasViewer}=await server.ssrLoadModule('/src/canvas-viewer.jsx');
const {CanvasAppViewer}=await server.ssrLoadModule('/src/canvas-app-viewer.jsx');
test.after(()=>server.close());

test('canvasReloadShortcutLabel, aria keyshortcut, and tooltip adapt to platform',()=>{
 assert.equal(canvasReloadShortcutLabel('MacIntel'),'Cmd+R');
 assert.equal(canvasReloadAriaKeyShortcut('MacIntel'),'Meta+R');
 assert.equal(canvasReloadTooltip('MacIntel'),'Reload canvas preview (Cmd+R)');
 assert.equal(canvasReloadShortcutLabel('Linux x86_64'),'Ctrl+R');
 assert.equal(canvasReloadAriaKeyShortcut('Linux x86_64'),'Control+R');
 assert.equal(canvasReloadTooltip('Win32'),'Reload canvas preview (Ctrl+R)');
});

test('isCanvasReloadShortcut is platform-strict and rejects Meta+Ctrl, repeat, Shift, Alt, composing, and editable targets',()=>{
 assert.equal(isCanvasReloadShortcut({key:'r',metaKey:true,ctrlKey:false,shiftKey:false,altKey:false},'MacIntel'),true);
 assert.equal(isCanvasReloadShortcut({key:'R',metaKey:true,ctrlKey:false,shiftKey:false,altKey:false},'MacIntel'),true);
 assert.equal(isCanvasReloadShortcut({key:'r',metaKey:false,ctrlKey:true,shiftKey:false,altKey:false},'MacIntel'),false);
 assert.equal(isCanvasReloadShortcut({key:'r',metaKey:true,ctrlKey:true,shiftKey:false,altKey:false},'MacIntel'),false);

 assert.equal(isCanvasReloadShortcut({key:'r',metaKey:false,ctrlKey:true,shiftKey:false,altKey:false},'Linux x86_64'),true);
 assert.equal(isCanvasReloadShortcut({key:'r',metaKey:true,ctrlKey:false,shiftKey:false,altKey:false},'Linux x86_64'),false);
 assert.equal(isCanvasReloadShortcut({key:'r',metaKey:true,ctrlKey:true,shiftKey:false,altKey:false},'Win32'),false);

 assert.equal(isCanvasReloadShortcut({key:'r',metaKey:true,ctrlKey:false,shiftKey:true,altKey:false},'MacIntel'),false);
 assert.equal(isCanvasReloadShortcut({key:'r',metaKey:false,ctrlKey:true,shiftKey:true,altKey:false},'Win32'),false);
 assert.equal(isCanvasReloadShortcut({key:'r',metaKey:true,ctrlKey:false,shiftKey:false,altKey:true},'MacIntel'),false);
 assert.equal(isCanvasReloadShortcut({key:'r',metaKey:false,ctrlKey:false,shiftKey:false,altKey:false},'MacIntel'),false);
 assert.equal(isCanvasReloadShortcut({key:'k',metaKey:true,ctrlKey:false,shiftKey:false,altKey:false},'MacIntel'),false);
 assert.equal(isCanvasReloadShortcut({key:'r',metaKey:true,repeat:true},'MacIntel'),false);
 assert.equal(isCanvasReloadShortcut({key:'r',metaKey:true,defaultPrevented:true},'MacIntel'),false);
 assert.equal(isCanvasReloadShortcut({key:'r',metaKey:true,isComposing:true},'MacIntel'),false);

 const inputTarget={tagName:'INPUT'};
 const textareaTarget={tagName:'TEXTAREA'};
 const selectTarget={tagName:'SELECT'};
 const editableTarget={tagName:'DIV',isContentEditable:true};
 assert.equal(isEditableTarget(inputTarget),true);
 assert.equal(isCanvasReloadShortcut({key:'r',metaKey:true,target:inputTarget},'MacIntel'),false);
 assert.equal(isCanvasReloadShortcut({key:'r',metaKey:true,target:textareaTarget},'MacIntel'),false);
 assert.equal(isCanvasReloadShortcut({key:'r',metaKey:true,target:selectTarget},'MacIntel'),false);
 assert.equal(isCanvasReloadShortcut({key:'r',metaKey:true,target:editableTarget},'MacIntel'),false);
});

test('isFocusInsideCanvas scopes to visible artifact view and toolbar, rejecting concealed slots, overview/settings, and editable targets',()=>{
 const outside={id:'composer'};
 const overviewEl={id:'overview-heading'};
 const toolbarBtn={id:'reload-btn',tagName:'BUTTON'};
 const previewEl={id:'preview',tagName:'DIV'};
 const filterInput={id:'json-filter',tagName:'INPUT'};
 const body=globalThis.document.body;
 const docEl=globalThis.document.documentElement;
 const toolbar={contains:el=>el===toolbarBtn};
 const panel={
  hidden:false,
  inert:false,
  querySelector:sel=>sel.includes('.a-canvas-artifact-toolbar')?toolbar:null,
  contains:el=>el===toolbarBtn||el===previewEl||el===overviewEl,
 };
 const section={
  hidden:false,
  inert:false,
  closest:sel=>sel==='.a-canvas-panel'?panel:null,
  contains:el=>el===previewEl||el===filterInput,
 };
 assert.equal(isFocusInsideCanvas(section,toolbarBtn,toolbarBtn),true);
 assert.equal(isFocusInsideCanvas(section,previewEl,null),true);
 assert.equal(isFocusInsideCanvas(section,overviewEl,overviewEl),false,'Overview inside panel must NOT match artifact focus');
 assert.equal(isFocusInsideCanvas(section,filterInput,filterInput),false,'Editable input inside Canvas must NOT match');
 assert.equal(isFocusInsideCanvas(section,outside,outside),false);
 assert.equal(isFocusInsideCanvas(section,body,body),false);
 assert.equal(isFocusInsideCanvas(section,docEl,null),false);
 assert.equal(isFocusInsideCanvas(null,toolbarBtn,toolbarBtn),false);

 // Concealed slot (hidden/inert ancestor when Overview or Settings covers Canvas)
 const concealedSection={
  hidden:false,
  inert:false,
  closest:sel=>sel==='[hidden],[inert]'?{hidden:true}:sel==='.a-canvas-panel'?panel:null,
  contains:el=>el===previewEl,
 };
 assert.equal(isFocusInsideCanvas(concealedSection,toolbarBtn,toolbarBtn),false,'Concealed slot must NOT match focus');
 assert.equal(isFocusInsideCanvas(concealedSection,previewEl,previewEl),false);

 // Unified Canvas header (.a-canvas-head / .a-canvas-chrome) without legacy .a-canvas-artifact-toolbar
 const headBtn={id:'unified-reload',tagName:'BUTTON'};
 const unifiedHead={contains:el=>el===headBtn};
 const unifiedPanel={
  hidden:false,
  inert:false,
  querySelector:sel=>sel.includes('.a-canvas-head')||sel.includes('.a-canvas-chrome')?unifiedHead:null,
  contains:el=>el===headBtn||el===previewEl,
 };
 const unifiedSection={
  hidden:false,
  inert:false,
  closest:sel=>sel==='.a-canvas-panel'?unifiedPanel:null,
  contains:el=>el===previewEl,
 };
 assert.equal(isFocusInsideCanvas(unifiedSection,headBtn,headBtn),true,'Unified Canvas header focus must match Canvas reload shortcut');
});

test('normalizeReloadToken, buildCanvasReloadArgs, and normalizeCanvasReloadAction validate finite non-negative numbers',()=>{
 assert.equal(normalizeReloadToken(0),0);
 assert.equal(normalizeReloadToken(42),42);
 assert.equal(normalizeReloadToken(-1),null);
 assert.equal(normalizeReloadToken(Number.NaN),null);
 assert.equal(normalizeReloadToken(Number.POSITIVE_INFINITY),null);
 assert.equal(normalizeReloadToken('123'),null);
 assert.equal(buildCanvasReloadArgs({canvas:{id:'c1'},reloadToken:-5}),null);
 assert.equal(buildCanvasReloadArgs({canvas:{id:'c1'},reloadToken:Number.NaN}),null);
 assert.equal(normalizeCanvasReloadAction('canvas.reload',{id:'c1',reload:-1}),null);
 assert.equal(normalizeCanvasReloadAction('canvas.reload',{id:'c1',patch:{reload:'bad'}}),null);
 assert.deepEqual(normalizeCanvasReloadAction('canvas.reload',{id:'doc-4',reload:555}),{
  action:'canvas.view',
  args:{id:'doc-4',patch:{reload:555}},
 });
});

test('dirty-edit guard blocks Canvas reload for local edits, dirty view, or secondary dirty workspace view',async()=>{
 const calls=[];
 const dispatch=(action,args)=>{calls.push([action,args]);return Promise.resolve({accepted:true})};
 const guard=createCanvasReloadGuard();
 const unmountGuard=guard.mount();
 try{
  assert.equal(isCanvasReloadBlocked({view:{viewId:'v1',dirty:false}}),false);
  assert.equal(isCanvasReloadBlocked({view:{viewId:'v1',dirty:true}}),true);
  assert.equal(isCanvasReloadBlocked({workspace:{views:[{viewId:'v2',dirty:true}]}}),true);

  const blockedByView=await dispatchCanvasReload({view:{viewId:'v1',resourceId:'c1',dirty:true},canvas:{id:'c1'},dispatch,reloadToken:101});
  assert.equal(blockedByView.blocked,true);
  assert.equal(calls.length,0);

  const invalidToken=await dispatchCanvasReload({view:{viewId:'v1',resourceId:'c1',dirty:false},canvas:{id:'c1'},dispatch,reloadToken:-10});
  assert.equal(invalidToken.accepted,false);
  assert.equal(invalidToken.blocked,false);
  assert.equal(calls.length,0);

  let releaseDirty;
  const pending=guard.declare(true,()=>new Promise(resolve=>{releaseDirty=resolve}));
  assert.equal(isCanvasReloadBlocked({view:{viewId:'v1',dirty:false}}),true);
  const blockedByLocal=await dispatchCanvasReload({view:{viewId:'v1',resourceId:'c1',dirty:false},canvas:{id:'c1'},dispatch,reloadToken:102});
  assert.equal(blockedByLocal.blocked,true);
  assert.equal(calls.length,0);

  releaseDirty?.({accepted:true});
  await pending;
  unmountGuard();
  assert.equal(isCanvasReloadBlocked({view:{viewId:'v1',dirty:false}}),false);
 }finally{
  unmountGuard();
 }
});

test('CanvasWorkspace renders Reload button, dispatches canvas.view reload, blocks secondary dirty view, and cleans up keydown listener',async()=>{
 const listeners=new Map();
 const prevWindow=globalThis.window;
 globalThis.window={
  addEventListener:(name,fn)=>{if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(fn)},
  removeEventListener:(name,fn)=>listeners.get(name)?.delete(fn),
 };
 const calls=[];
 const dispatch=(action,args)=>{calls.push([action,args]);return Promise.resolve({accepted:true})};
 const baseState=(overrides={})=>({
  canvas:{
   id:'art-html',
   kind:'html',
   title:'Preview App',
   content:'<h1>Hello</h1>',
   open:true,
   revision:2,
   latestVersion:2,
   selectedVersion:2,
   view:overrides.viewPatch||{},
  },
  canvasWorkspace:{
   activeViewId:'primary',
   views:[
    {
     viewId:'primary',
     resourceId:'art-html',
     resourceRevision:2,
     generation:1,
     renderIdentity:'art-html:2',
     renderer:'builtin.canvas.html',
     available:true,
     dirty:!!overrides.dirty,
     choices:[{id:'builtin.canvas.html',label:'HTML preview',builtin:true}],
     versions:[{version:2,title:'v2'}],
     selectedVersion:2,
     view:overrides.viewPatch||{},
    },
    ...(overrides.secondaryDirty?[{
     viewId:'secondary',
     resourceId:'art-other',
     resourceRevision:1,
     generation:1,
     renderer:'builtin.canvas.html',
     available:true,
     dirty:true,
     choices:[],
     versions:[],
     view:{},
    }]:[]),
   ],
  },
  smartTools:{servers:[]},
 });

 let tree;
 const insideEl={id:'inside-canvas',tagName:'DIV'};
 const outsideEl={id:'outside-canvas',tagName:'DIV'};
 const inputEl={id:'inside-input',tagName:'INPUT'};
 const toolbarNode={contains:el=>el===insideEl};
 const panelNode={hidden:false,inert:false,querySelector:sel=>sel.includes('.a-canvas-artifact-toolbar')?toolbarNode:null,contains:el=>el===insideEl};
 const mac=canvasReloadShortcutLabel()==='Cmd+R';
 try{
  await act(async()=>{
   tree=create(React.createElement(CanvasWorkspace,{state:baseState(),dispatch}),{
    createNodeMock:el=>el.type==='section'?{hidden:false,inert:false,closest:sel=>sel==='.a-canvas-panel'?panelNode:null,contains:node=>node===insideEl||node===inputEl}:null,
   });
  });
  const reloadBtn=tree.root.find(node=>node.type==='button'&&node.props['data-canvas-reload']==='true');
  assert.equal(reloadBtn.props['data-action'],'canvas.view');
  assert.equal(reloadBtn.props['aria-label'],'Reload canvas preview');
  assert.equal(reloadBtn.props['aria-keyshortcuts'],canvasReloadAriaKeyShortcut());
  assert.equal(reloadBtn.props.title,canvasReloadTooltip());
  assert.equal(reloadBtn.props['data-tooltip'],canvasReloadTooltip());

  await act(async()=>{
   await reloadBtn.props.onClick();
  });
  const reloadCall=calls.find(([action,args])=>action==='canvas.views.command'&&args?.action==='canvas.view'&&args?.args?.patch?.reload);
  assert.ok(reloadCall,'Expected canvas.views.command with canvas.view reload patch');
  assert.equal(reloadCall[1].viewId,'primary');
  assert.equal(reloadCall[1].args.id,'art-html');
  assert.equal(typeof reloadCall[1].args.patch.reload,'number');

  // Updating view.reload updates HtmlPreview iframe src with reload query param
  const reloadToken=reloadCall[1].args.patch.reload;
  await act(async()=>{
   tree.update(React.createElement(CanvasWorkspace,{state:baseState({viewPatch:{reload:reloadToken}}),dispatch}));
  });
  const iframe=tree.root.findByType('iframe');
  assert.match(iframe.props.src,new RegExp(`reload=${reloadToken}`));

  // Platform-strict shortcut checks
  calls.length=0;
  const keyHandlers=[...(listeners.get('keydown')||[])];
  assert.ok(keyHandlers.length>0,'Expected keydown listener on window');

  let prevented=false;
  globalThis.document.activeElement=outsideEl;
  await act(async()=>{
   keyHandlers.forEach(fn=>fn({key:'r',metaKey:mac,ctrlKey:!mac,shiftKey:false,altKey:false,target:outsideEl,preventDefault:()=>{prevented=true}}));
  });
  assert.equal(prevented,false,'Unfocused shortcut must NOT be intercepted');
  assert.equal(calls.length,0);

  // Meta+Ctrl+R rejected
  globalThis.document.activeElement=insideEl;
  await act(async()=>{
   keyHandlers.forEach(fn=>fn({key:'r',metaKey:true,ctrlKey:true,shiftKey:false,altKey:false,target:insideEl,preventDefault:()=>{prevented=true}}));
  });
  assert.equal(prevented,false,'Combined Meta+Ctrl+R must NOT be intercepted');
  assert.equal(calls.length,0);

  // Editable target inside Canvas rejected
  globalThis.document.activeElement=inputEl;
  await act(async()=>{
   keyHandlers.forEach(fn=>fn({key:'r',metaKey:mac,ctrlKey:!mac,shiftKey:false,altKey:false,target:inputEl,preventDefault:()=>{prevented=true}}));
  });
  assert.equal(prevented,false,'Editable field inside Canvas must NOT be intercepted');
  assert.equal(calls.length,0);

  // Valid focused shortcut dispatches reload
  globalThis.document.activeElement=insideEl;
  await act(async()=>{
   keyHandlers.forEach(fn=>fn({key:'r',metaKey:mac,ctrlKey:!mac,shiftKey:false,altKey:false,target:insideEl,preventDefault:()=>{prevented=true}}));
  });
  assert.equal(prevented,true,'Focused platform shortcut must call preventDefault');
  assert.ok(calls.some(([action,args])=>action==='canvas.views.command'&&args?.action==='canvas.view'&&args?.args?.patch?.reload));

  // Secondary dirty view in workspace blocks reload even when primary is clean
  calls.length=0;
  await act(async()=>{
   tree.update(React.createElement(CanvasWorkspace,{state:baseState({dirty:false,secondaryDirty:true}),dispatch}));
  });
  const blockedBtn=tree.root.find(node=>node.type==='button'&&node.props['data-canvas-reload']==='true');
  await act(async()=>{
   await blockedBtn.props.onClick();
  });
  assert.equal(calls.filter(([action,args])=>action==='canvas.views.command'&&args?.action==='canvas.view').length,0);
  const alertNode=tree.root.find(node=>node.props?.role==='alert');
  assert.match(String(alertNode.children.join('')),/unfinished Canvas edits/i);

  // Unmount cleans up window keydown listener
  await act(async()=>{tree.unmount()});
  assert.equal(listeners.get('keydown')?.size||0,0,'Window keydown listener must be removed on unmount');
 }finally{
  globalThis.window=prevWindow;
  globalThis.document.activeElement=null;
 }
});

test('CanvasAppViewer routes view.reload through mount() bridge reset and defers reload while dirty',async()=>{
 const msgHandlers=new Set();
 const prevWindow=globalThis.window;
 globalThis.window={
  addEventListener:(name,fn)=>{if(name==='message')msgHandlers.add(fn)},
  removeEventListener:(name,fn)=>{if(name==='message')msgHandlers.delete(fn)},
 };
 const posted=[];
 const frameWindow={postMessage:msg=>posted.push(msg)};
 const calls=[];
 const dispatch=(action,args)=>{
  calls.push([action,args]);
  if(action==='canvas.views.dirty')return Promise.resolve({accepted:true});
  return Promise.resolve({accepted:true,result:{app:{revision:1,stateRevision:1,state:{ok:true},manifest:{},versions:[],requests:[]}}});
 };
 const makeAppCanvas=reload=>({
  id:'app-1',
  sessionId:'s1',
  title:'App',
  open:true,
  viewId:'v-app',
  resourceId:'app-1',
  resourceRevision:1,
  generation:0,
  view:reload?{reload}:{},
  app:{revision:1,stateRevision:0,state:{},manifest:{},versions:[],requests:[]},
 });

 try{
  let appTree;
  try{
   await act(async()=>{
    appTree=create(React.createElement(CanvasAppViewer,{canvas:makeAppCanvas(0),dispatch}),{
     createNodeMock:node=>node.type==='iframe'?{contentWindow:frameWindow}:null,
    });
   });
   // Initial handshake captures channel 1 and advances editVersion + seen cache
   const initialChannel=posted.at(-1)?.channel;
   assert.ok(initialChannel,'Initial snapshot must establish a bridge channel');

   // Send request #1 on channel 1 to populate seen cache and editVersion
   await act(async()=>{
    for(const fn of msgHandlers){
     await fn({source:frameWindow,data:{type:'canvas-app',id:'app-1',channel:initialChannel,op:'state',requestId:'1',revision:1,stateRevision:0,editVersion:0,args:{patch:{a:1}}}});
    }
   });
   assert.equal(calls.filter(([a])=>a==='canvas.apps.state').length,1);

   // Advance editVersion to 3 before reload to verify mount() resets editVersion back to 0.
   await act(async()=>{
    for(const fn of msgHandlers){
     await fn({source:frameWindow,data:{type:'canvas-app',id:'app-1',channel:initialChannel,op:'editing',editVersion:3}});
     await fn({source:frameWindow,data:{type:'canvas-app',id:'app-1',channel:initialChannel,op:'dirty',requestId:'d1',revision:1,stateRevision:0,editVersion:3,args:{dirty:false}}});
    }
   });

   // Trigger clean view.reload -> must call mount(), rotate channel, clear seen, reset editVersion, and update iframe src
   await act(async()=>{
    appTree.update(React.createElement(CanvasAppViewer,{canvas:makeAppCanvas(4321),dispatch}));
   });
   const frameAfterReload=appTree.root.findByType('iframe');
   assert.match(frameAfterReload.props.src,/reload=4321/);
   // Trigger frame onLoad so host sends snapshot on rotated channel
   await act(async()=>{
    frameAfterReload.props.onLoad();
   });
   const reloadedChannel=posted.at(-1)?.channel;
   assert.ok(reloadedChannel&&reloadedChannel!==initialChannel,'view.reload must rotate bridge channel via mount()');

   // Re-sending requestId:'1' on the new channel must NOT replay stale seen cache; it must execute fresh dispatch!
   await act(async()=>{
    for(const fn of msgHandlers){
     await fn({source:frameWindow,data:{type:'canvas-app',id:'app-1',channel:reloadedChannel,op:'state',requestId:'1',revision:1,stateRevision:0,editVersion:0,args:{patch:{a:2}}}});
    }
   });
   assert.equal(calls.filter(([a])=>a==='canvas.apps.state').length,2,'Cleared seen cache must execute requestId 1 after reload');

   // Verify editVersion reset to 0: a fresh editing message with editVersion:1 (< old 3) MUST mark dirty!
   await act(async()=>{
    for(const fn of msgHandlers){
     await fn({source:frameWindow,data:{type:'canvas-app',id:'app-1',channel:reloadedChannel,op:'editing',editVersion:1}});
    }
   });
   await act(async()=>{
    appTree.update(React.createElement(CanvasAppViewer,{canvas:makeAppCanvas(9999),dispatch}));
   });
   const frameWhileDirty=appTree.root.findByType('iframe');
   assert.match(frameWhileDirty.props.src,/reload=4321/,'Dirty CanvasAppViewer must defer reload without remounting iframe');
   const statusNotices=appTree.root.findAll(n=>n.props?.role==='status').map(n=>n.children.filter(c=>typeof c==='string').join('')).join(' ');
   assert.match(statusNotices,/A preview reload is ready/);

   // Clear dirty, then verify an in-flight busy request ALSO defers reload until settled!
   await act(async()=>{
    for(const fn of msgHandlers){
     await fn({source:frameWindow,data:{type:'canvas-app',id:'app-1',channel:reloadedChannel,op:'dirty',requestId:'d2',revision:1,stateRevision:1,editVersion:1,args:{dirty:false}}});
    }
   });
   const frameAfterClean=appTree.root.findByType('iframe');
   assert.match(frameAfterClean.props.src,/reload=9999/,'Settling dirty state must apply deferred reload');
   await act(async()=>{frameAfterClean.props.onLoad()});
   const busyChannel=posted.at(-1)?.channel;
   let resolvePendingState;
   const slowDispatch=(action,args)=>{
    calls.push([action,args]);
    if(action==='canvas.apps.state')return new Promise(resolve=>{resolvePendingState=()=>resolve({accepted:true,result:{app:{revision:1,stateRevision:2,state:{ok:true},manifest:{},versions:[],requests:[]}}})});
    return Promise.resolve({accepted:true});
   };
   await act(async()=>{
    appTree.update(React.createElement(CanvasAppViewer,{canvas:makeAppCanvas(9999),dispatch:slowDispatch}));
   });
   // Start an in-flight state request (busy.current === 1)
   let pendingMsgPromise;
   await act(async()=>{
    pendingMsgPromise=Promise.all([...msgHandlers].map(fn=>fn({source:frameWindow,data:{type:'canvas-app',id:'app-1',channel:busyChannel,op:'state',requestId:'busy-1',revision:1,stateRevision:1,editVersion:0,args:{patch:{b:1}}}})));
   });
   // Send reload 11111 while busy -> must defer remount!
   await act(async()=>{
    appTree.update(React.createElement(CanvasAppViewer,{canvas:makeAppCanvas(11111),dispatch:slowDispatch}));
   });
   assert.match(appTree.root.findByType('iframe').props.src,/reload=9999/,'Busy CanvasAppViewer must defer reload until request settles');
   // Settle the in-flight request -> finally block must mount reload 11111!
   await act(async()=>{
    resolvePendingState();
    await pendingMsgPromise;
   });
   assert.match(appTree.root.findByType('iframe').props.src,/reload=11111/,'Settled busy request must trigger deferred reload');
  }finally{
   if(appTree)await act(async()=>{appTree.unmount()});
  }
 }finally{
  globalThis.window=prevWindow;
 }
});

test('CanvasViewer standalone reacts to view.reload without remounting on generation-only updates',async()=>{
 const calls=[];
 const actFn=(action,args)=>{calls.push([action,args]);return Promise.resolve({accepted:true})};
 const makeCanvas=(kind,reload,generation=1)=>({
  id:`doc-${kind}`,
  kind,
  title:`Test ${kind}`,
  content:kind==='markdown'?'# Title\n\nBody':kind==='dot'?'digraph { a -> b }':'plain text',
  revision:1,
  resourceRevision:1,
  generation,
  view:reload?{reload}:{},
 });

 let tree;
 await act(async()=>{
  tree=create(React.createElement(CanvasViewer,{canvas:makeCanvas('markdown',0,1),act:actFn}));
 });
 const reloadBtn=tree.root.find(node=>node.type==='button'&&node.props['data-canvas-reload']==='true');
 await act(async()=>{
  await reloadBtn.props.onClick();
 });
 const dispatched=calls.find(([action,args])=>action==='canvas.view'&&args?.patch?.reload);
 assert.ok(dispatched,'Standalone CanvasViewer Reload button dispatches canvas.view reload');
 assert.equal(dispatched[1].id,'doc-markdown');

 // Generation-only update on HTML preview without renderIdentity must keep iframe src unchanged (no remount).
 const prevWin=globalThis.window;
 globalThis.window={addEventListener(){},removeEventListener(){}};
 let htmlTree;
 try{
  await act(async()=>{
   htmlTree=create(React.createElement(CanvasViewer,{canvas:makeCanvas('html',0,1),act:actFn}));
  });
  const initialHtmlSrc=htmlTree.root.findByType('iframe').props.src;
  await act(async()=>{
   htmlTree.update(React.createElement(CanvasViewer,{canvas:makeCanvas('html',0,2),act:actFn}));
  });
  assert.equal(htmlTree.root.findByType('iframe').props.src,initialHtmlSrc,'Generation-only update without renderIdentity must not remount HtmlPreview iframe');
  await act(async()=>{
   htmlTree.update(React.createElement(CanvasViewer,{canvas:makeCanvas('html',7654,2),act:actFn}));
  });
  assert.match(htmlTree.root.findByType('iframe').props.src,/reload=7654/,'Explicit reload token must remount HtmlPreview iframe');
  await act(async()=>{htmlTree.unmount()});
 }finally{
  globalThis.window=prevWin;
 }

 // Explicit reload token advances epoch on Markdown preview cleanly.
 await act(async()=>{
  tree.update(React.createElement(CanvasViewer,{canvas:makeCanvas('markdown',dispatched[1].patch.reload,2),act:actFn}));
 });
 const preview=tree.root.find(node=>node.props?.className==='a-canvas-preview');
 assert.equal(preview.props['data-reload-epoch'],dispatched[1].patch.reload);
 await act(async()=>{tree.unmount()});
});
