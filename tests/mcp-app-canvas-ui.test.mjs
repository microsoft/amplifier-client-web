import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React,{act as renderAct} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {DocumentOutput}=await server.ssrLoadModule('/src/inline-artifacts.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>server.close());

test('MCP App chat cards show MCP App label and open the latest version live while older versions stay read-only',async()=>{
 const original={document:globalThis.document};
 globalThis.document={addEventListener(){},removeEventListener(){},activeElement:null,body:null};
 const calls=[];
 const dispatch=async(action,args)=>{calls.push({action,args});return {accepted:true}};
 try{
  const latestRow={id:'mcp-latest',kind:'mcp-app',sessionId:'chat-1',title:'Live Demo',revision:1,versions:[{version:1}],publications:[]};
  const state={sessions:[{id:'chat-1'}],canvas:null,canvasWorkspace:{views:[],presentations:[]}};
  let root;
  await renderAct(async()=>{root=create(React.createElement(DocumentOutput,{item:{row:latestRow,version:1},state,dispatch,messageId:'msg-1'}),{createNodeMock:()=>({closest:()=>null,contains:()=>false,focus(){}})})});
  const text=root.root.findAll(node=>typeof node.children?.[0]==='string').map(n=>n.children.join('')).join(' ');
  assert.match(text,/MCP App/, 'MCP App card uses human-readable MCP App label');
  assert.doesNotMatch(text,/\bmcp-app\b/,'MCP App card does not show raw kind mcp-app');
  const openBtn=root.root.find(node=>node.type==='button'&&node.props['data-action']==='canvas.select');
  await renderAct(async()=>{await openBtn.props.onClick()});
  assert.equal(calls.length,1);
  assert.equal(calls[0].action,'canvas.select');
  assert.equal(calls[0].args.id,'mcp-latest');
  assert.equal('version' in calls[0].args,false,'Opening the latest MCP App version omits version so Canvas opens live view');
  await renderAct(async()=>root.unmount());

  // Historical version 1 when version 2 is latest must still pass explicit version: 1 (read-only snapshot)
  calls.length=0;
  const multiRow={id:'mcp-multi',kind:'mcp-app',sessionId:'chat-1',title:'Live Demo',revision:2,versions:[{version:1},{version:2}],publications:[]};
  await renderAct(async()=>{root=create(React.createElement(DocumentOutput,{item:{row:multiRow,version:1},state,dispatch,messageId:'msg-1'}),{createNodeMock:()=>({closest:()=>null,contains:()=>false,focus(){}})})});
  const openOld=root.root.find(node=>node.type==='button'&&node.props['data-action']==='canvas.select');
  await renderAct(async()=>{await openOld.props.onClick()});
  assert.equal(calls.length,1);
  assert.equal(calls[0].args.version,1,'Opening an older MCP App version retains explicit version for read-only view');
  await renderAct(async()=>root.unmount());
 }finally{globalThis.document=original.document}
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
