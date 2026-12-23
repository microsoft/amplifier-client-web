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

test('SetupProxyApprovalCard renders LH1 disclosures, Provided by the assistant, IPv6 authority, and submits expectedRequestHash on Open setup & Decline',async()=>{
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
  assert.match(text,/15 minutes/);

  await act(async()=>btn(root,'allow').props.onClick());
  assert.deepEqual(calls,[['approval.respond',{
   sessionId:'chat-1',id:'setup-proxy:req-setup-1',decision:'allow',expectedRequestHash:'setup-hash-123',
  }]]);
  assert.match(JSON.stringify(root.toJSON()),/Local setup opened in Canvas/);
  await act(async()=>btn(root,'allow').props.onClick());
  assert.equal(calls.length,1,'No duplicate replay');

  // Hash swap remounts with clean state; test IPv6 [::1] + Decline payload & in-flight label
  const base=makeApproval();
  let resolveDeny;
  const denyPromise=new Promise(r=>{resolveDeny=r});
  const ipv6=makeApproval({requestHash:'setup-hash-ipv6',setupProxy:{...base.setupProxy,targetHost:'::1',ttlSeconds:90}});
  await act(async()=>{root.update(renderCard(ipv6,(...args)=>{calls.push(args);return denyPromise}))});
  assert.match(JSON.stringify(root.toJSON()),/\[::1\]:39791/);
  assert.match(JSON.stringify(root.toJSON()),/1 minute 30 seconds/);
  let pending;
  await act(async()=>{pending=btn(root,'deny').props.onClick()});
  assert.match(JSON.stringify(root.toJSON()),/Declining local setup/);
  await act(async()=>{resolveDeny({accepted:true,result:{state:'declined'}});await pending});
  assert.deepEqual(calls[1],['approval.respond',{
   sessionId:'chat-1',id:'setup-proxy:req-setup-1',decision:'deny',expectedRequestHash:'setup-hash-ipv6',
  }]);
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

 for(const badUrl of ['http://127.0.0.1:9999/evil','http://user:pass@127.0.0.1:39791/setup','javascript:alert(1)']){
  await act(async()=>{root=create(renderCard(makeApproval({setupProxy:{...base.setupProxy,localDirectUrl:badUrl}}),async()=>({accepted:true})))});
  try{assert.equal(root.root.findAll(el=>el.type==='a').length,0)}
  finally{await act(async()=>root.unmount())}
 }
});

test('SetupProxyApprovalCard fails closed on missing hash, non-loopback host, malformed initialPath, or out-of-bounds TTL',async()=>{
 const base=makeApproval();
 const broken=[
  ['missing hash',makeApproval({requestHash:''})],
  ['DNS host',makeApproval({setupProxy:{...base.setupProxy,targetHost:'localhost'}})],
  ['0.0.0.0 host',makeApproval({setupProxy:{...base.setupProxy,targetHost:'0.0.0.0'}})],
  ['missing assistant tag',makeApproval({setupProxy:{...base.setupProxy,providedByAssistant:false}})],
  ['missing purpose',makeApproval({setupProxy:{...base.setupProxy,purpose:''}})],
  ['invalid port',makeApproval({setupProxy:{...base.setupProxy,targetPort:70000}})],
  ['unbounded TTL',makeApproval({setupProxy:{...base.setupProxy,ttlSeconds:1e9}})],
  ['path with query',makeApproval({setupProxy:{...base.setupProxy,initialPath:'/setup?token=SECRET'}})],
  ['path with dot prefix',makeApproval({setupProxy:{...base.setupProxy,initialPath:'.evil.example/setup'}})],
  ['path with @',makeApproval({setupProxy:{...base.setupProxy,initialPath:'@evil.example/'}})],
  ['path without leading slash',makeApproval({setupProxy:{...base.setupProxy,initialPath:'setup'}})],
  ['protocol-relative path',makeApproval({setupProxy:{...base.setupProxy,initialPath:'//evil.example/setup'}})],
  ['path with traversal',makeApproval({setupProxy:{...base.setupProxy,initialPath:'/setup/../admin'}})],
  ['path with encoded traversal',makeApproval({setupProxy:{...base.setupProxy,initialPath:'/setup/%2e%2e/admin'}})],
  ['path with control char',makeApproval({setupProxy:{...base.setupProxy,initialPath:'/setup\x07'}})],
 ];
 for(const [label,item] of broken){
  const calls=[];let root;
  await act(async()=>{root=create(renderCard(item,async(...args)=>{calls.push(args);return {accepted:true}}))});
  try{
   assert.equal(btn(root,'allow').props.disabled,true,`${label}: allow disabled`);
   assert.equal(btn(root,'deny').props.disabled,true,`${label}: deny disabled`);
   await act(async()=>{await btn(root,'allow').props.onClick();await btn(root,'deny').props.onClick()});
   assert.deepEqual(calls,[],`${label}: submits nothing`);
   assert.doesNotMatch(JSON.stringify(root.toJSON()),/token=SECRET/,`${label}: query secret never rendered`);
  }finally{await act(async()=>root.unmount())}
 }
});

test('SetupProxyViewer sets sandbox/referrerPolicy, binds keepOpen/end responses to current request, latches ended, and renders distinct truthful states',async()=>{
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
 const responder=async(action,args)=>{
  calls.push([action,args]);
  if(action==='setupProxy.keepOpen')return {accepted:true,result:{state:'active'},expiresAt:1800001800};
  if(action==='setupProxy.end')return {accepted:true,result:{state:'ended'}};
  return {accepted:true};
 };
 await act(async()=>{root=create(React.createElement(SetupProxyViewer,{canvas:activeCanvas,dispatch:responder}))});
 try{
  const iframe=root.root.findByType('iframe');
  assert.match(iframe.props.src,/\/api\/setup-proxy\/req-setup-1\/frame/);
  assert.equal(iframe.props.sandbox,'allow-scripts allow-forms allow-same-origin');
  assert.equal(iframe.props.referrerPolicy,'no-referrer');

  const keepBtn=root.root.find(el=>el.type==='button'&&el.props['data-action']==='setupProxy.keepOpen');
  const endBtn=root.root.find(el=>el.type==='button'&&el.props['data-action']==='setupProxy.end');
  await act(async()=>keepBtn.props.onClick());
  assert.match(JSON.stringify(root.toJSON()),/Session extended until/);
  await act(async()=>endBtn.props.onClick());
  assert.equal(root.root.findAllByType('iframe').length,0,'End setup latches ended immediately and removes iframe');
  assert.deepEqual(calls,[
   ['setupProxy.keepOpen',{sessionId:'chat-1',requestId:'req-setup-1'}],
   ['setupProxy.end',{sessionId:'chat-1',requestId:'req-setup-1'}],
  ]);

  // Verify distinct truthful messages for unknown, pending_approval, declined, unavailable (no false destruction claim!)
  for(const [st,expectedHeading,shouldClaimDestroyed] of [
   ['unknown',/status is unknown/i,false],
   ['pending_approval',/Waiting for your approval/i,false],
   ['declined',/was declined/i,false],
   ['unavailable',/is unavailable/i,false],
   ['expired',/session expired/i,true],
   ['ended',/session ended/i,true],
  ]){
   await act(async()=>{root.update(React.createElement(SetupProxyViewer,{canvas:{...activeCanvas,setupProxy:{...activeCanvas.setupProxy,requestId:`req-${st}`,state:st}},dispatch:responder}))});
   const text=JSON.stringify(root.toJSON());
   assert.match(text,expectedHeading,`state ${st}`);
   if(shouldClaimDestroyed)assert.match(text,/cookie jar have been destroyed/i);
   else assert.doesNotMatch(text,/cookie jar have been destroyed/i,`state ${st} must not falsely claim destruction`);
  }

  // Independently verify viewer filters invalid path even with a valid loopback host, and filters non-loopback host
  await act(async()=>{root.update(React.createElement(SetupProxyViewer,{canvas:{...activeCanvas,setupProxy:{...activeCanvas.setupProxy,requestId:'req-bad-path',targetHost:'127.0.0.1',initialPath:'/setup?secret=1'}},dispatch:responder}))});
  assert.doesNotMatch(JSON.stringify(root.toJSON()),/secret=1/);
  await act(async()=>{root.update(React.createElement(SetupProxyViewer,{canvas:{...activeCanvas,setupProxy:{...activeCanvas.setupProxy,requestId:'req-bad-host',targetHost:'10.0.0.5',initialPath:'/setup'}},dispatch:responder}))});
  assert.doesNotMatch(JSON.stringify(root.toJSON()),/10\.0\.0\.5/);
 }finally{await act(async()=>root.unmount())}
});

test('SetupProxyViewer invalidates stale Keep open responses after End setup, expiry, or request replacement',async()=>{
 let resolveKeep,resolveEnd;
 const keepPromise=new Promise(r=>{resolveKeep=r});
 const endPromise=new Promise(r=>{resolveEnd=r});
 const activeCanvas={
  id:'setup-proxy:req-race',kind:'setup-proxy',sessionId:'chat-1',
  setupProxy:{requestId:'req-race',state:'active',targetHost:'127.0.0.1',targetPort:39791,scheme:'http',initialPath:'/setup',expiresAt:1800000900},
 };
 const responder=async(action)=>action==='setupProxy.keepOpen'?keepPromise:endPromise;
 let root;
 await act(async()=>{root=create(React.createElement(SetupProxyViewer,{canvas:activeCanvas,dispatch:responder}))});
 try{
  const keepBtn=root.root.find(el=>el.type==='button'&&el.props['data-action']==='setupProxy.keepOpen');
  const endBtn=root.root.find(el=>el.type==='button'&&el.props['data-action']==='setupProxy.end');
  let pKeep,pEnd;
  await act(async()=>{pKeep=keepBtn.props.onClick()});
  assert.equal(endBtn.props.disabled,false,'End setup remains enabled while Keep open is in flight');
  await act(async()=>{pEnd=endBtn.props.onClick()});
  await act(async()=>{resolveEnd({accepted:true,result:{state:'ended'}});await pEnd});
  // Late Keep open resolves with 'active' AFTER session ended -> MUST NOT show "Session extended"!
  await act(async()=>{resolveKeep({accepted:true,result:{state:'active'},expiresAt:1800001800});await pKeep});
  const text=JSON.stringify(root.toJSON());
  assert.doesNotMatch(text,/Session extended/);
  assert.match(text,/Setup session ended/);
  assert.equal(root.root.findAllByType('iframe').length,0);
 }finally{await act(async()=>root.unmount())}
});

test('SetupProxyViewer intercepts external https redirect strictly from own frame, never echoes untrusted origin text, and clears redirect on termination',async()=>{
 const listeners=[];
 const prevWindow=globalThis.window;
 globalThis.window={
  location:{origin:'https://amplifier.test'},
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
  // Ignore wrong source, opaque/wrong origin, wrong requestId
  await act(async()=>listeners[0]({source:{},origin:'https://amplifier.test',data:{type:'setup-proxy-redirect',requestId:'req-redir',url:'https://accounts.google.com/o/oauth2/v2/auth'}}));
  await act(async()=>listeners[0]({source:fakeWin,origin:'null',data:{type:'setup-proxy-redirect',requestId:'req-redir',url:'https://accounts.google.com/o/oauth2/v2/auth'}}));
  await act(async()=>listeners[0]({source:fakeWin,origin:'https://evil.example',data:{type:'setup-proxy-redirect',requestId:'req-redir',url:'https://accounts.google.com/o/oauth2/v2/auth'}}));
  await act(async()=>listeners[0]({source:fakeWin,origin:'https://amplifier.test',data:{type:'setup-proxy-redirect',requestId:'other-req',url:'https://accounts.google.com/o/oauth2/v2/auth'}}));
  assert.equal(root.root.findAll(el=>el.props['data-part']==='setup-proxy-redirect').length,0);

  // Accept valid https redirect from same-origin outer frame
  await act(async()=>listeners[0]({source:fakeWin,origin:'https://amplifier.test',data:{type:'setup-proxy-redirect',requestId:'req-redir',url:'https://accounts.google.com/o/oauth2/v2/auth'}}));
  const link=root.root.find(el=>el.type==='a'&&el.props['data-part']==='setup-proxy-continue-link');
  assert.equal(link.props.href,'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(link.props.rel,'noopener noreferrer');

  // Block javascript:, http:, and userinfo URLs — and NEVER echo untrusted data.origin text!
  for(const bad of ['javascript:alert(1)','http://example.com/setup','https://user:pass@example.com/auth']){
   await act(async()=>listeners[0]({source:fakeWin,origin:'https://amplifier.test',data:{type:'setup-proxy-redirect',requestId:'req-redir',origin:'Amplifier Phishing Banner',url:bad}}));
   assert.equal(root.root.findAll(el=>el.type==='a').length,0);
   const txt=JSON.stringify(root.toJSON());
   assert.doesNotMatch(txt,/Amplifier Phishing Banner/);
   assert.match(txt,/disallowed or non-HTTPS destination was blocked/i);
  }

  // Re-trigger valid redirect, then transition to expired -> Continue at link MUST disappear!
  await act(async()=>listeners[0]({source:fakeWin,origin:'https://amplifier.test',data:{type:'setup-proxy-redirect',requestId:'req-redir',url:'https://accounts.google.com/o/oauth2/v2/auth'}}));
  assert.equal(root.root.findAll(el=>el.props['data-part']==='setup-proxy-continue-link').length,1);
  await act(async()=>{root.update(React.createElement(SetupProxyViewer,{canvas:{...activeCanvas,setupProxy:{...activeCanvas.setupProxy,state:'expired'}},dispatch:async()=>({accepted:true})}))});
  assert.equal(root.root.findAll(el=>el.props['data-part']==='setup-proxy-redirect').length,0);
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
