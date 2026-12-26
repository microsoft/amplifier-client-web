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
 canvasReloadShortcutLabel,
 canvasReloadTooltip,
 dispatchCanvasReload,
 isCanvasReloadBlocked,
 isCanvasReloadShortcut,
 isFocusInsideCanvas,
 normalizeCanvasReloadAction,
}=await server.ssrLoadModule('/src/canvas-reload.js');
const {createCanvasReloadGuard}=await server.ssrLoadModule('/src/canvas-reload-guard.js');
const {CanvasWorkspace}=await server.ssrLoadModule('/src/canvas-workspace.jsx');
const {CanvasViewer}=await server.ssrLoadModule('/src/canvas-viewer.jsx');
const {CanvasAppViewer}=await server.ssrLoadModule('/src/canvas-app-viewer.jsx');
test.after(()=>server.close());

test('canvasReloadShortcutLabel and tooltip adapt to platform',()=>{
 assert.equal(canvasReloadShortcutLabel('MacIntel'),'Cmd+R');
 assert.equal(canvasReloadTooltip('MacIntel'),'Reload canvas preview (Cmd+R)');
 assert.equal(canvasReloadShortcutLabel('Linux x86_64'),'Ctrl+R');
 assert.equal(canvasReloadTooltip('Win32'),'Reload canvas preview (Ctrl+R)');
});

test('isCanvasReloadShortcut accepts Meta+r / Ctrl+r and rejects Shift, Alt, composing, or other keys',()=>{
 assert.equal(isCanvasReloadShortcut({key:'r',metaKey:true,ctrlKey:false,shiftKey:false,altKey:false}),true);
 assert.equal(isCanvasReloadShortcut({key:'R',metaKey:true,ctrlKey:false,shiftKey:false,altKey:false}),true);
 assert.equal(isCanvasReloadShortcut({key:'r',metaKey:false,ctrlKey:true,shiftKey:false,altKey:false}),true);
 assert.equal(isCanvasReloadShortcut({key:'r',metaKey:true,ctrlKey:false,shiftKey:true,altKey:false}),false);
 assert.equal(isCanvasReloadShortcut({key:'r',metaKey:false,ctrlKey:true,shiftKey:true,altKey:false}),false);
 assert.equal(isCanvasReloadShortcut({key:'r',metaKey:true,ctrlKey:false,shiftKey:false,altKey:true}),false);
 assert.equal(isCanvasReloadShortcut({key:'r',metaKey:false,ctrlKey:false,shiftKey:false,altKey:false}),false);
 assert.equal(isCanvasReloadShortcut({key:'k',metaKey:true,ctrlKey:false,shiftKey:false,altKey:false}),false);
 assert.equal(isCanvasReloadShortcut({key:'r',metaKey:true,defaultPrevented:true}),false);
 assert.equal(isCanvasReloadShortcut({key:'r',metaKey:true,isComposing:true}),false);
});

test('isFocusInsideCanvas matches only focus inside the Canvas panel or container',()=>{
 const outside={id:'composer'};
 const toolbarBtn={id:'reload-btn'};
 const previewEl={id:'preview'};
 const body=globalThis.document.body;
 const docEl=globalThis.document.documentElement;
 const panel={contains:el=>el===toolbarBtn||el===previewEl};
 const section={closest:sel=>sel==='.a-canvas-panel'?panel:null,contains:el=>el===previewEl};
 assert.equal(isFocusInsideCanvas(section,toolbarBtn,toolbarBtn),true);
 assert.equal(isFocusInsideCanvas(section,previewEl,null),true);
 assert.equal(isFocusInsideCanvas(section,outside,outside),false);
 assert.equal(isFocusInsideCanvas(section,body,body),false);
 assert.equal(isFocusInsideCanvas(section,docEl,null),false);
 assert.equal(isFocusInsideCanvas(null,toolbarBtn,toolbarBtn),false);
});

test('dirty-edit guard blocks Canvas reload for local edits, dirty view, dirty canvas, or dirty workspace',async()=>{
 const calls=[];
 const dispatch=(action,args)=>{calls.push([action,args]);return Promise.resolve({accepted:true})};
 const guard=createCanvasReloadGuard();
 const unmountGuard=guard.mount();
 try{
  assert.equal(isCanvasReloadBlocked({view:{viewId:'v1',dirty:false},canvas:{id:'c1',dirty:false}}),false);
  assert.equal(isCanvasReloadBlocked({view:{viewId:'v1',dirty:true}}),true);
  assert.equal(isCanvasReloadBlocked({canvas:{id:'c1',dirty:true}}),true);
  assert.equal(isCanvasReloadBlocked({workspace:{views:[{viewId:'v2',dirty:true}]}}),true);

  const blockedByView=await dispatchCanvasReload({view:{viewId:'v1',resourceId:'c1',dirty:true},canvas:{id:'c1'},dispatch,reloadToken:101});
  assert.equal(blockedByView.blocked,true);
  assert.equal(calls.length,0);

  let releaseDirty;
  const pending=guard.declare(true,()=>new Promise(resolve=>{releaseDirty=resolve}));
  assert.equal(isCanvasReloadBlocked({view:{viewId:'v1',dirty:false},canvas:{id:'c1'}}),true);
  const blockedByLocal=await dispatchCanvasReload({view:{viewId:'v1',resourceId:'c1',dirty:false},canvas:{id:'c1'},dispatch,reloadToken:102});
  assert.equal(blockedByLocal.blocked,true);
  assert.equal(calls.length,0);

  releaseDirty?.({accepted:true});
  await pending;
  unmountGuard();
  assert.equal(isCanvasReloadBlocked({view:{viewId:'v1',dirty:false},canvas:{id:'c1'}}),false);
 }finally{
  unmountGuard();
 }
});

test('dispatchCanvasReload and normalizeCanvasReloadAction preserve canvas.view reload / canvas.reload parity',async()=>{
 const calls=[];
 const dispatch=(action,args)=>{calls.push([action,args]);return Promise.resolve({accepted:true})};
 const view={viewId:'v1',resourceId:'doc-1',resourceRevision:3,generation:2,dirty:false};
 const canvas={id:'doc-1',resourceRevision:3,generation:2};

 const res=await dispatchCanvasReload({view,canvas,dispatch,reloadToken:777});
 assert.equal(res.accepted,true);
 assert.deepEqual(calls,[
  ['canvas.views.command',{
   viewId:'v1',
   resourceId:'doc-1',
   resourceRevision:3,
   generation:2,
   action:'canvas.view',
   args:{id:'doc-1',patch:{reload:777}},
  }],
 ]);

 const directCalls=[];
 await dispatchCanvasReload({canvas:{id:'doc-2'},act:(a,p)=>{directCalls.push([a,p]);return Promise.resolve({accepted:true})},reloadToken:888});
 assert.deepEqual(directCalls,[['canvas.view',{id:'doc-2',patch:{reload:888}}]]);

 assert.deepEqual(buildCanvasReloadArgs({canvas:{id:'doc-3'},reloadToken:999}),{id:'doc-3',patch:{reload:999}});
 assert.deepEqual(normalizeCanvasReloadAction('canvas.reload',{id:'doc-4',reload:555}),{
  action:'canvas.view',
  args:{id:'doc-4',patch:{reload:555}},
 });
 assert.equal(normalizeCanvasReloadAction('canvas.reload',{},'doc-5').action,'canvas.view');
 assert.equal(normalizeCanvasReloadAction('canvas.reload',{},'doc-5').args.id,'doc-5');
 assert.equal(typeof normalizeCanvasReloadAction('canvas.reload',{},'doc-5').args.patch.reload,'number');
});

test('ResourceView renders accessible Reload button, dispatches canvas.view reload, and blocks dirty reload',async()=>{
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
   views:[{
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
   }],
  },
  smartTools:{servers:[]},
 });

 let tree;
 const insideEl={id:'inside-canvas'};
 const outsideEl={id:'outside-canvas'};
 const panelNode={contains:el=>el===insideEl};
 try{
  await act(async()=>{
   tree=create(React.createElement(CanvasWorkspace,{state:baseState(),dispatch}),{
    createNodeMock:el=>el.type==='section'?{closest:sel=>sel==='.a-canvas-panel'?panelNode:null,contains:node=>node===insideEl}:null,
   });
  });
  const reloadBtn=tree.root.find(node=>node.type==='button'&&node.props['data-canvas-reload']==='true');
  assert.equal(reloadBtn.props['data-action'],'canvas.view');
  assert.match(reloadBtn.props['aria-label'],/Reload canvas preview \((Cmd|Ctrl)\+R\)/);
  assert.equal(reloadBtn.props.title,reloadBtn.props['aria-label']);
  assert.equal(reloadBtn.props['data-tooltip'],reloadBtn.props['aria-label']);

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

  // Focused Meta+r triggers reload and calls preventDefault; unfocused and Shift+Meta+r do NOT
  calls.length=0;
  const keyHandlers=[...(listeners.get('keydown')||[])];
  assert.ok(keyHandlers.length>0,'Expected keydown listener on window');

  let prevented=false;
  globalThis.document.activeElement=outsideEl;
  await act(async()=>{
   keyHandlers.forEach(fn=>fn({key:'r',metaKey:true,ctrlKey:false,shiftKey:false,altKey:false,target:outsideEl,preventDefault:()=>{prevented=true}}));
  });
  assert.equal(prevented,false,'Unfocused Meta+r must NOT be intercepted');
  assert.equal(calls.length,0);

  globalThis.document.activeElement=insideEl;
  await act(async()=>{
   keyHandlers.forEach(fn=>fn({key:'r',metaKey:true,ctrlKey:false,shiftKey:true,altKey:false,target:insideEl,preventDefault:()=>{prevented=true}}));
  });
  assert.equal(prevented,false,'Cmd+Shift+R must NOT be intercepted');
  assert.equal(calls.length,0);

  await act(async()=>{
   keyHandlers.forEach(fn=>fn({key:'r',metaKey:true,ctrlKey:false,shiftKey:false,altKey:false,target:insideEl,preventDefault:()=>{prevented=true}}));
  });
  assert.equal(prevented,true,'Focused Meta+r must call preventDefault');
  assert.ok(calls.some(([action,args])=>action==='canvas.views.command'&&args?.action==='canvas.view'&&args?.args?.patch?.reload));

  // Dirty view blocks reload and surfaces alert instead of dispatching
  calls.length=0;
  await act(async()=>{
   tree.update(React.createElement(CanvasWorkspace,{state:baseState({dirty:true}),dispatch}));
  });
  const dirtyReloadBtn=tree.root.find(node=>node.type==='button'&&node.props['data-canvas-reload']==='true');
  await act(async()=>{
   await dirtyReloadBtn.props.onClick();
  });
  assert.equal(calls.filter(([action,args])=>action==='canvas.views.command'&&args?.action==='canvas.view').length,0);
  const alertNode=tree.root.find(node=>node.props?.role==='alert');
  assert.match(String(alertNode.children.join('')),/unfinished Canvas edits/i);
  await act(async()=>{tree.unmount()});
 }finally{
  globalThis.window=prevWindow;
  globalThis.document.activeElement=null;
 }
});

test('CanvasViewer standalone and CanvasAppViewer react to view.reload for file, diagram, and app views',async()=>{
 const calls=[];
 const actFn=(action,args)=>{calls.push([action,args]);return Promise.resolve({accepted:true})};
 const makeCanvas=(kind,reload)=>({
  id:`doc-${kind}`,
  kind,
  title:`Test ${kind}`,
  content:kind==='markdown'?'# Title\n\nBody':kind==='dot'?'digraph { a -> b }':'plain text',
  revision:1,
  resourceRevision:1,
  generation:1,
  view:reload?{reload}:{},
 });

 let tree;
 await act(async()=>{
  tree=create(React.createElement(CanvasViewer,{canvas:makeCanvas('markdown',0),act:actFn}));
 });
 const reloadBtn=tree.root.find(node=>node.type==='button'&&node.props['data-canvas-reload']==='true');
 await act(async()=>{
  await reloadBtn.props.onClick();
 });
 const dispatched=calls.find(([action,args])=>action==='canvas.view'&&args?.patch?.reload);
 assert.ok(dispatched,'Standalone CanvasViewer Reload button dispatches canvas.view reload');
 assert.equal(dispatched[1].id,'doc-markdown');

 await act(async()=>{
  tree.update(React.createElement(CanvasViewer,{canvas:makeCanvas('markdown',dispatched[1].patch.reload),act:actFn}));
 });
 const preview=tree.root.find(node=>node.props?.className==='a-canvas-preview');
 assert.equal(preview.props['data-reload-epoch'],dispatched[1].patch.reload);
 await act(async()=>{tree.unmount()});

 // CanvasAppViewer iframe URL includes reload query param when view.reload is set
 const prevWindow=globalThis.window;
 globalThis.window={addEventListener(){},removeEventListener(){}};
 try{
  const appCanvas={
   id:'app-1',
   sessionId:'s1',
   title:'App',
   viewId:'v-app',
   resourceId:'app-1',
   resourceRevision:1,
   generation:0,
   view:{reload:4321},
   app:{revision:1,stateRevision:0,state:{},manifest:{},versions:[],requests:[]},
  };
  let appTree;
  await act(async()=>{
   appTree=create(React.createElement(CanvasAppViewer,{canvas:appCanvas,dispatch:async()=>({accepted:true})}),{
    createNodeMock:node=>node.type==='iframe'?{contentWindow:{postMessage(){}}}:null,
   });
  });
  const appFrame=appTree.root.findByType('iframe');
  assert.match(appFrame.props.src,/reload=4321/);
  await act(async()=>{appTree.unmount()});
 }finally{
  globalThis.window=prevWindow;
 }
});
