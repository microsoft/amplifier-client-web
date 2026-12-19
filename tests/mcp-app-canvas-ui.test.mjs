import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React,{act as renderAct} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {DocumentOutput}=await server.ssrLoadModule('/src/inline-artifacts.jsx');
const {CanvasReferenceLink}=await server.ssrLoadModule('/src/canvas-links.js');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>server.close());

test('MCP App chat cards show MCP App label and request server-authoritative liveIfLatest while preserving exact version and question bindings',async()=>{
 const original={document:globalThis.document};
 globalThis.document={addEventListener(){},removeEventListener(){},activeElement:null,body:null};
 const calls=[];
 const dispatch=async(action,args)=>{calls.push({action,args});return {accepted:true}};
 try{
  const latestRow={id:'mcp-latest',kind:'mcp-app',sessionId:'chat-1',title:'Live Demo',revision:2,versions:[{version:1},{version:2}],publications:[]};
  const state={sessions:[{id:'chat-1'}],canvas:null,canvasWorkspace:{views:[],presentations:[]}};
  let root;
  await renderAct(async()=>{root=create(React.createElement(DocumentOutput,{item:{row:latestRow,version:2},state,dispatch,messageId:'msg-1'}),{createNodeMock:()=>({closest:()=>null,contains:()=>false,focus(){}})})});
  const text=root.root.findAll(node=>typeof node.children?.[0]==='string').map(n=>n.children.join('')).join(' ');
  assert.match(text,/MCP App/, 'MCP App card uses human-readable MCP App label');
  assert.doesNotMatch(text,/\bmcp-app\b/,'MCP App card does not show raw kind mcp-app');
  const openBtn=root.root.find(node=>node.type==='button'&&node.props['data-action']==='canvas.select');
  await renderAct(async()=>{await openBtn.props.onClick()});
  assert.equal(calls.length,1);
  assert.equal(calls[0].action,'canvas.select');
  assert.equal(calls[0].args.id,'mcp-latest');
  assert.equal(calls[0].args.version,2,'Card keeps exact version so server validates binding and avoids TOCTOU race');
  assert.equal(calls[0].args.messageId,'msg-1','Card keeps publication messageId binding');
  assert.equal(calls[0].args.liveIfLatest,true,'MCP App Canvas card requests live view only if version is still latest on server');
  await renderAct(async()=>root.unmount());

  // Question-bound MCP App card on LATEST v2 must NOT set liveIfLatest (stays exact snapshot)
  calls.length=0;
  await renderAct(async()=>{root=create(React.createElement(DocumentOutput,{item:{row:latestRow,version:2},state,dispatch,questionBinding:{questionId:'q-1',questionContentRevision:3}}),{createNodeMock:()=>({closest:()=>null,contains:()=>false,focus(){}})})});
  const openQ=root.root.find(node=>node.type==='button'&&node.props['data-action']==='canvas.select');
  await renderAct(async()=>{await openQ.props.onClick()});
  assert.equal(calls.length,1);
  assert.equal(calls[0].args.version,2);
  assert.equal(calls[0].args.questionId,'q-1');
  assert.equal(calls[0].args.questionContentRevision,3);
  assert.equal('liveIfLatest' in calls[0].args,false,'Question-bound cards remain pinned to exact reviewed snapshot even on latest version');
  await renderAct(async()=>root.unmount());
 }finally{globalThis.document=original.document}
});

test('CanvasReferenceLink sends exact version with server-authoritative liveIfLatest intent',async()=>{
 const calls=[];
 const act=async(action,args)=>{calls.push({action,args});return {accepted:true}};
 let root;
 await renderAct(async()=>{
  root=create(React.createElement(CanvasReferenceLink,{reference:{id:'mcp-1',sessionId:'chat-1',version:2},context:{sessionId:'chat-1',act}},'Open'));
 });
 await renderAct(async()=>{await root.root.findByType('button').props.onClick()});
 await renderAct(async()=>root.unmount());
 assert.deepEqual(calls,[{action:'canvas.select',args:{id:'mcp-1',sessionId:'chat-1',version:2,liveIfLatest:true}}]);
});

test('Canvas MCP App CSS provides flex-gap notice spacing, full-height flex layout, and adaptive iframe background',async()=>{
 const [workspaceCss,unifiedCss,workspaceJsx,libraryJsx]=await Promise.all([
  readFile(new URL('../src/canvas-workspace.css',import.meta.url),'utf8'),
  readFile(new URL('../src/unified.css',import.meta.url),'utf8'),
  readFile(new URL('../src/canvas-workspace.jsx',import.meta.url),'utf8'),
  readFile(new URL('../src/canvas-library.jsx',import.meta.url),'utf8'),
 ]);
 assert.match(workspaceCss,/\.a-canvas-workspace\{[^}]*flex:1[^}]*height:100%/,'Canvas workspace expands inside flex-column body (fixes WebKit/WKWebView collapse)');
 assert.match(workspaceCss,/\.a-resource-renderer>\.a-mcp-app-viewer\{[^}]*flex:1[^}]*min-height:0/,'MCP App viewer stretches to fill .a-resource-renderer');
 assert.match(unifiedCss,/\.a-resource-renderer>\.a-mcp-app-viewer\{[^}]*flex:1[^}]*min-height:0/,'Shell CSS also stretches .a-mcp-app-viewer inside .a-resource-renderer');
 assert.match(workspaceCss,/\.a-mcp-app-viewer>\.a-canvas-html\{[^}]*background:transparent/,'MCP App iframe avoids forced light Canvas background');
 assert.match(workspaceCss,/\.a-renderer-notice\{[^}]*display:flex[^}]*gap:/,'Read-only notice separates text and action button with flex gap');
 assert.match(workspaceJsx,/className="a-renderer-notice"><span>\{canvas\?\.kind==='browser'/,'Read-only notice wraps text in span so flex gap separates Open live view');
 assert.match(libraryJsx,/kind==='mcp-app'\?'MCP App':/,'Canvas library uses MCP App display label');
});
