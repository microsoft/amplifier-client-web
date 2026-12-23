import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ApprovalCard,approvalGroups,PermissionHistory}=await server.ssrLoadModule('/src/approval-card.jsx');
const {SetupProxyViewer}=await server.ssrLoadModule('/src/setup-proxy-viewer.jsx');
test.after(()=>server.close());

const makeApproval=(patch={})=>({
 id:'setup-proxy:req-setup-1',
 kind:'setup-proxy',
 requiresHuman:true,
 status:'pending',
 title:'Open local setup: Google Workspace MCP',
 prompt:'Open the local setup page on this host inside an isolated Canvas view.',
 requestHash:'setup-hash-123',
 expiresAt:1800000900,
 setupProxy:{
  requestId:'req-setup-1',
  targetHost:'127.0.0.1',
  targetPort:39791,
  scheme:'http',
  initialPath:'/setup',
  queryRedacted:true,
  listenerProcess:'google-workspace-mcp',
  label:'Google Workspace MCP',
  purpose:'Connect personal Gmail and Calendar accounts',
  providedByAssistant:true,
  ttlSeconds:900,
  localDirectUrl:null,
 },
 ...patch,
});

const renderCard=(approval,send,sessionId='chat-1')=>React.createElement(ApprovalCard,{approval,sessionId,act:send});
const btn=(root,decision)=>root.root.find(el=>el.type==='button'&&el.props['data-decision']===decision);

test('SetupProxyApprovalCard renders LH1 disclosures, Provided by the assistant, and submits expectedRequestHash on Open setup',async()=>{
 const calls=[];let root;
 await act(async()=>{root=create(renderCard(makeApproval(),async(...args)=>{calls.push(args);return {accepted:true,result:{state:'active'}}}))});
 try{
  const text=JSON.stringify(root.toJSON());
  assert.match(text,/provided by the assistant/i);
  assert.match(text,/Google Workspace MCP/);
  assert.match(text,/Connect personal Gmail and Calendar accounts/);
  assert.match(text,/127\.0\.0\.1:39791/);
  assert.match(text,/google-workspace-mcp/);
  assert.match(text,/query parameters redacted/i);
  assert.match(text,/15/);

  await act(async()=>btn(root,'allow').props.onClick());
  assert.deepEqual(calls,[['approval.respond',{
   sessionId:'chat-1',id:'setup-proxy:req-setup-1',decision:'allow',expectedRequestHash:'setup-hash-123',
  }]]);
  assert.match(JSON.stringify(root.toJSON()),/Local setup opened in Canvas/);
  await act(async()=>btn(root,'allow').props.onClick());
  assert.equal(calls.length,1,'No duplicate replay');
 }finally{await act(async()=>root.unmount())}
});

test('SetupProxyApprovalCard shows safe local direct shortcut only when URL matches approved loopback authority',async()=>{
 const base=makeApproval();
 let root;
 await act(async()=>{root=create(renderCard(makeApproval({setupProxy:{...base.setupProxy,localDirectUrl:'http://127.0.0.1:39791/setup'}}),async()=>({accepted:true})))});
 try{
  const link=root.root.find(el=>el.type==='a'&&el.props['data-part']==='setup-proxy-local-link');
  assert.equal(link.props.href,'http://127.0.0.1:39791/setup');
 }finally{await act(async()=>root.unmount())}

 // Mismatched port or external URL must NEVER render as a local shortcut
 await act(async()=>{root=create(renderCard(makeApproval({setupProxy:{...base.setupProxy,localDirectUrl:'http://127.0.0.1:9999/evil'}}),async()=>({accepted:true})))});
 try{
  assert.equal(root.root.findAll(el=>el.type==='a').length,0);
 }finally{await act(async()=>root.unmount())}
});

test('SetupProxyApprovalCard fails closed on missing hash, non-loopback host, or incomplete disclosures',async()=>{
 const base=makeApproval();
 const broken=[
  ['missing hash',makeApproval({requestHash:''})],
  ['DNS host',makeApproval({setupProxy:{...base.setupProxy,targetHost:'localhost'}})],
  ['0.0.0.0 host',makeApproval({setupProxy:{...base.setupProxy,targetHost:'0.0.0.0'}})],
  ['missing assistant tag',makeApproval({setupProxy:{...base.setupProxy,providedByAssistant:false}})],
  ['missing purpose',makeApproval({setupProxy:{...base.setupProxy,purpose:''}})],
  ['invalid port',makeApproval({setupProxy:{...base.setupProxy,targetPort:70000}})],
 ];
 for(const [label,item] of broken){
  const calls=[];let root;
  await act(async()=>{root=create(renderCard(item,async(...args)=>{calls.push(args);return {accepted:true}}))});
  try{
   assert.equal(btn(root,'allow').props.disabled,true,`${label}: allow disabled`);
   assert.equal(btn(root,'deny').props.disabled,true,`${label}: deny disabled`);
   await act(async()=>{await btn(root,'allow').props.onClick();await btn(root,'deny').props.onClick()});
   assert.deepEqual(calls,[],`${label}: submits nothing`);
  }finally{await act(async()=>root.unmount())}
 }
});

test('SetupProxyViewer renders persistent Local setup page banner, Keep open / End setup actions, and non-active ended state',async()=>{
 const calls=[];let root;
 const activeCanvas={
  id:'setup-proxy:req-setup-1',
  kind:'setup-proxy',
  sessionId:'chat-1',
  setupProxy:{
   requestId:'req-setup-1',
   state:'active',
   targetHost:'127.0.0.1',
   targetPort:39791,
   scheme:'http',
   initialPath:'/setup',
   listenerProcess:'google-workspace-mcp',
   expiresAt:1800000900,
  },
 };
 await act(async()=>{root=create(React.createElement(SetupProxyViewer,{canvas:activeCanvas,dispatch:async(...args)=>{calls.push(args);return {accepted:true}}}))});
 try{
  const text=JSON.stringify(root.toJSON());
  assert.match(text,/Local setup page — not Amplifier/);
  const iframe=root.root.findByType('iframe');
  assert.match(iframe.props.src,/\/api\/setup-proxy\/req-setup-1\/frame/);

  const keepBtn=root.root.find(el=>el.type==='button'&&el.props['data-action']==='setupProxy.keepOpen');
  const endBtn=root.root.find(el=>el.type==='button'&&el.props['data-action']==='setupProxy.end');
  await act(async()=>keepBtn.props.onClick());
  await act(async()=>endBtn.props.onClick());
  assert.deepEqual(calls,[
   ['setupProxy.keepOpen',{sessionId:'chat-1',requestId:'req-setup-1'}],
   ['setupProxy.end',{sessionId:'chat-1',requestId:'req-setup-1'}],
  ]);

  // Ended state removes iframe and displays truthful ended message
  await act(async()=>{root.update(React.createElement(SetupProxyViewer,{canvas:{...activeCanvas,setupProxy:{...activeCanvas.setupProxy,state:'ended'}},dispatch:async()=>({accepted:true})}))});
  assert.equal(root.root.findAllByType('iframe').length,0);
  assert.match(JSON.stringify(root.toJSON()),/Setup session ended/);
 }finally{await act(async()=>root.unmount())}
});

test('SetupProxyViewer intercepts external https redirect from its own frame and blocks javascript/http redirects',async()=>{
 const listeners=[];
 const prevWindow=globalThis.window;
 globalThis.window={
  addEventListener(type,fn){if(type==='message')listeners.push(fn)},
  removeEventListener(type,fn){const i=listeners.indexOf(fn);if(i>=0)listeners.splice(i,1)},
 };
 const fakeWin={};
 const activeCanvas={
  id:'setup-proxy:req-redir',
  kind:'setup-proxy',
  sessionId:'chat-1',
  setupProxy:{requestId:'req-redir',state:'active',targetHost:'127.0.0.1',targetPort:39791,scheme:'http',initialPath:'/setup',expiresAt:1800000900},
 };
 let root;
 try{
  await act(async()=>{root=create(React.createElement(SetupProxyViewer,{canvas:activeCanvas,dispatch:async()=>({accepted:true})}),{createNodeMock:el=>el.type==='iframe'?{contentWindow:fakeWin}:null})});
  assert.equal(listeners.length,1);
  // Ignore messages from wrong source
  await act(async()=>listeners[0]({source:{},data:{type:'setup-proxy-redirect',requestId:'req-redir',origin:'https://accounts.google.com',url:'https://accounts.google.com/o/oauth2/v2/auth'}}));
  assert.equal(root.root.findAll(el=>el.props['data-part']==='setup-proxy-redirect').length,0);

  // Accept valid https redirect from frame
  await act(async()=>listeners[0]({source:fakeWin,data:{type:'setup-proxy-redirect',requestId:'req-redir',origin:'https://accounts.google.com',url:'https://accounts.google.com/o/oauth2/v2/auth'}}));
  const link=root.root.find(el=>el.type==='a'&&el.props['data-part']==='setup-proxy-continue-link');
  assert.equal(link.props.href,'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(link.props.rel,'noopener noreferrer');

  // Block javascript: redirect (never renders an <a> link)
  await act(async()=>listeners[0]({source:fakeWin,data:{type:'setup-proxy-redirect',requestId:'req-redir',origin:'javascript:',url:'javascript:alert(1)'}}));
  assert.equal(root.root.findAll(el=>el.type==='a').length,0);
  assert.match(JSON.stringify(root.toJSON()),/Blocked non-HTTPS destination/);
 }finally{
  if(root)await act(async()=>root.unmount());
  globalThis.window=prevWindow;
 }
});

test('PermissionHistory classifies settled setup-proxy records truthfully without ever claiming completed',async()=>{
 const session={approvals:[
  {id:'setup-proxy:s1',status:'allow',setupProxyOutcome:'active',prompt:'s1'},
  {id:'setup-proxy:s2',status:'retired',setupProxyOutcome:'ended',prompt:'s2'},
  {id:'setup-proxy:s3',status:'deny',setupProxyOutcome:'declined',prompt:'s3'},
  {id:'setup-proxy:s4',status:'expired',setupProxyOutcome:'expired',prompt:'s4'},
  {id:'setup-proxy:s5',status:'retired',setupProxyOutcome:'unavailable',prompt:'s5'},
  {id:'setup-proxy:s6',status:'retired',setupProxyOutcome:'unknown',prompt:'s6'},
  {id:'setup-proxy:s7',status:'allow',prompt:'s7'},
 ]};
 const groups=approvalGroups(session);
 assert.equal(groups.history.length,7);
 let root;
 await act(async()=>{root=create(React.createElement(PermissionHistory,{session}))});
 try{
  const labels=root.root.findAllByType('strong').map(el=>el.children.join(''));
  assert.deepEqual(labels,[
   'Local setup opened',
   'Local setup ended',
   'Local setup declined',
   'Local setup expired',
   'Local setup unavailable',
   'Local setup outcome unknown',
   'Local setup approved (outcome unconfirmed)',
  ]);
 }finally{await act(async()=>root.unmount())}
});
