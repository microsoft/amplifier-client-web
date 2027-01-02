import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {createPendingView} from '../src/pending-view.js';
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
globalThis.location={origin:'https://fixture.invalid'};
globalThis.mcpTestBridges=[];
const listeners=new Map();
globalThis.document={visibilityState:'visible',addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name)};
globalThis.window={matchMedia:()=>({matches:false,addEventListener(){},removeEventListener(){}})};
const server=await createServer({resolve:{alias:{'@modelcontextprotocol/ext-apps/app-bridge':fileURLToPath(new URL('./fixtures/mcp-app-bridge-stub.js',import.meta.url))}},server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {McpAppViewer}=await server.ssrLoadModule('/src/mcp-app-viewer.jsx');
const {McpContractReview}=await server.ssrLoadModule('/src/mcp-contract-review.jsx');
const {McpAppVisibilityProvider,MCP_MODEL_CONTEXT,MCP_VISIBILITY}=await server.ssrLoadModule('/src/mcp-app-lifecycle.jsx');
test.after(()=>server.close());
const response=value=>({ok:true,status:200,text:async()=>JSON.stringify(value)});
// All component scenarios share the new bootstrap endpoint. Their individual
// mocks continue to own status/call behavior; actual transport has separate tests.
let scenarioFetch;
Object.defineProperty(globalThis,'fetch',{configurable:true,set(value){scenarioFetch=value},get(){return(path,...args)=>{
 if(/\/sandbox(?:\?|$)/.test(path)){
  const id=path.split('/')[3],nonce=`fixture-${id}-0123456789abcdef`;
  return Promise.resolve(response({hostOrigin:location.origin,proxyOrigin:'https://sandbox.invalid',proxyUrl:`https://sandbox.invalid/sandbox.html#${new URLSearchParams({parentOrigin:location.origin,nonce})}`,nonce,html:'<p>saved</p>',csp:{},permissions:{}}));
 }
 return scenarioFetch(path,...args);
}}});
const available={source:'available',status:'ready',message:'Tool view connected',canReconnect:true,bindingRevision:'saved-binding'};
test.beforeEach(()=>{globalThis.fetch=async path=>{assert.ok(path.endsWith('/status'));return response(available)}});

test('resource list and template list preserve opaque empty cursors, omitting only nullish ones',async()=>{
 let component;const requests=[];
 globalThis.fetch=async path=>{
  if(path.endsWith('/status'))return response(available);
  requests.push(new URL(path,'http://fixture.invalid').searchParams);
  return response({resources:[],resourceTemplates:[]});
 };
 await act(async()=>{component=create(React.createElement(McpAppViewer,{canvas:{id:'cursors',open:true},act:async()=>({})}),{createNodeMock:node=>node.type==='iframe'?{contentWindow:{}}:null})});
 const bridge=mcpTestBridges.at(-1);
 try{
  for(const [handler,kind] of [[bridge.onlistresources,'list'],[bridge.onlistresourcetemplates,'templates']]){
   for(const cursor of [undefined,null,'','next:/?=+& token']){
    await handler({cursor});
    const params=requests.at(-1);
    assert.equal(params.get('kind'),kind);
    assert.equal(params.has('cursor'),cursor!=null);
    assert.equal(params.get('cursor'),cursor??null);
   }
  }
 }finally{await act(async()=>component.unmount())}
});

test('late catalog notification failure is confined to its originating bridge',async()=>{
 let component,fail;const pending=new Promise((_,reject)=>fail=reject),reports=[];
 let status={...available,status:'reconnect_required'};
 globalThis.fetch=async path=>{assert.ok(path.includes('/status'));return response(status)};
 const render=(id,key)=>React.createElement(McpAppViewer,{canvas:{id,open:true},connectionKey:key,act:async(name,args)=>reports.push(args)});
 await act(async()=>{component=create(render('old','initial'),{createNodeMock:node=>node.type==='iframe'?{contentWindow:{}}:null})});
 const bridge=mcpTestBridges.at(-1);
 try{
  await act(async()=>bridge.oninitialized());
  bridge.sendToolListChanged=()=>pending;
  status=available;await act(async()=>component.update(render('old','connected')));
  await act(async()=>component.update(render('new','connected')));
  const before=reports.length;
  await act(async()=>{fail(Error('Old notification failed'));await Promise.resolve()});
  assert.equal(reports.length,before);
 }finally{await act(async()=>component.unmount())}
});

for(const destination of ['new-view','new-connection'])for(const stage of ['status','command'])for(const outcome of ['resolved','rejected'])test(`late ${outcome} reconnect ${stage} cannot report on or reconnect a ${destination}`,async()=>{
 let finish,fail,component,hold=false;const held=new Promise((resolve,reject)=>{finish=resolve;fail=reject}),commands=[],reports=[];
 globalThis.fetch=async(path,options)=>{
  if(path==='/api/actions'){commands.push(JSON.parse(options.body));return stage==='command'?held:response(available)}
  assert.ok(path.includes('/status'));
  if(hold&&stage==='status'){hold=false;return held}
  return response(path.includes('/new/')?{...available,status:'configuration_changed',canReconnect:false,message:'New view needs review'}:available);
 };
 let changed=false;
 const render=id=>React.createElement(McpAppViewer,{canvas:{id,open:true},connectionKey:changed?'new':'old',act:async(name,args)=>reports.push(args)});
 await act(async()=>{component=create(render('old'),{createNodeMock:node=>node.type==='iframe'?{contentWindow:{}}:null})});
 try{
  hold=true;let reconnect;
  await act(async()=>{reconnect=component.root.findByProps({'data-action':'smartTools.reconnectView'}).props.onClick()});
  changed=true;
  globalThis.fetch=async(path,options)=>{
   if(path==='/api/actions'){commands.push(JSON.parse(options.body));return response(available)}
   return response({...available,status:'contract_changed',canReconnect:false,message:'New view needs review'});
  };
  await act(async()=>component.update(render(destination==='new-view'?'new':'old')));
  const before=reports.length;
  await act(async()=>{outcome==='resolved'?finish(response(available)):fail(Error('Old view failed'));await reconnect});
  assert.equal(reports.length,before,'Old result/error must not publish into the new render lifecycle');
  assert.equal(commands.length,stage==='command'?1:0,'No reconnect may be admitted after its original view is replaced');
  assert.equal(component.root.findByProps({'data-action':'smartTools.reconnectView'}).props.disabled,true,'Replacement view retains its own connection refusal');
 }finally{await act(async()=>component.unmount())}
});

test('canvas, Library and document visibility update context without remounting an edited iframe',async()=>{
 const frame={contentWindow:{},draft:'unsaved'},canvas={id:'view',open:true};let component,visible=true;
 const render=()=>React.createElement(McpAppVisibilityProvider,{visible},React.createElement(McpAppViewer,{canvas,act:async()=>({})}));
 await act(async()=>{component=create(render(),{createNodeMock:node=>node.type==='iframe'?frame:null})});
 const bridge=mcpTestBridges.at(-1),initialSrc=frame.src,initialCount=mcpTestBridges.length;
 try{
  assert.equal(bridge.contexts.at(-1)[MCP_VISIBILITY],true);
  canvas.open=false;await act(async()=>component.update(render()));assert.equal(bridge.contexts.at(-1)[MCP_VISIBILITY],false);
  canvas.open=true;visible=false;await act(async()=>component.update(render()));assert.equal(bridge.contexts.at(-1)[MCP_VISIBILITY],false);
  visible=true;await act(async()=>component.update(render()));assert.equal(bridge.contexts.at(-1)[MCP_VISIBILITY],true);
  document.visibilityState='hidden';await act(async()=>listeners.get('visibilitychange')());assert.equal(bridge.contexts.at(-1)[MCP_VISIBILITY],false);
  document.visibilityState='visible';await act(async()=>listeners.get('visibilitychange')());assert.equal(bridge.contexts.at(-1)[MCP_VISIBILITY],true);
  assert.equal(mcpTestBridges.length,initialCount);assert.equal(frame.src,initialSrc);assert.equal(frame.draft,'unsaved');assert.equal(bridge.closed,undefined);assert.equal(bridge.teardowns,undefined);
 }finally{await act(async()=>component.unmount())}
 assert.equal(bridge.closed,true);assert.equal(listeners.has('visibilitychange'),false);
 assert.equal(bridge.teardowns,1);
});

test('replacement waits for old app teardown and fences old callbacks; newer replacement wins',async()=>{
 let component,finish;const navigation=[],frames=[];
 const mockFrame=()=>{const frame={contentWindow:{},set src(value){assert.equal(mcpTestBridges.at(-1).transport.target,frame.contentWindow,'transport binds new window before navigation');navigation.push({frame,url:value})}};frames.push(frame);return frame;};
 const render=(id,reload)=>React.createElement(McpAppViewer,{canvas:{id,open:true,view:{reload}},act:async()=>({})});
 globalThis.fetch=async path=>{assert.ok(path.includes('/status'));return response(available)};
 await act(async()=>{component=create(render('old',0),{createNodeMock:node=>node.type==='iframe'?mockFrame():null})});
 const old=mcpTestBridges.at(-1),count=mcpTestBridges.length;
 old.teardownResource=()=>new Promise(resolve=>finish=resolve);
 try{
  await act(async()=>component.update(render('old',1)));
  assert.equal(navigation.length,1);assert.equal(frames.length,1);assert.equal(old.closed,undefined);
  await assert.rejects(old.oncalltool({name:'write'}),/closing/);
  await assert.rejects(old.onupdatemodelcontext({}),/closing/);
  await act(async()=>component.update(render('latest',2)));
  assert.equal(navigation.length,1);assert.equal(frames.length,1);
  await act(async()=>{finish({});await Promise.resolve()});
  assert.equal(old.closed,true);assert.equal(mcpTestBridges.length,count+1);
  assert.equal(navigation.length,2);assert.equal(frames.length,2);assert.match(navigation[1].url,/nonce=fixture-latest-/);
  assert.notEqual(navigation[0].frame,navigation[1].frame);
  assert.notEqual(navigation[0].frame.contentWindow,navigation[1].frame.contentWindow);
 }finally{await act(async()=>component.unmount())}
});

test('same-resource reload obtains a fresh browsing context even when the proxy URL is unchanged',async()=>{
 const frames=[],navigation=[];let component,finish,teardowns=0;
 const render=reload=>React.createElement(McpAppViewer,{canvas:{id:'same-resource',open:true,view:{reload}},act:async()=>({})});
 const mockFrame=()=>{const frame={contentWindow:{},set src(url){navigation.push({frame,url})}};frames.push(frame);return frame;};
 await act(async()=>{component=create(render(0),{createNodeMock:node=>node.type==='iframe'?mockFrame():null})});
 const original=mcpTestBridges.at(-1),count=mcpTestBridges.length;
 original.teardownResource=()=>{teardowns++;return new Promise(resolve=>finish=resolve);};
 try{
  await act(async()=>component.update(render(1)));
  assert.equal(frames.length,1);assert.equal(navigation.length,1);
  await act(async()=>component.update(render(2)));
  assert.equal(frames.length,1);assert.equal(navigation.length,1);assert.equal(teardowns,1);
  await act(async()=>{finish({});});
  assert.equal(original.closed,true);assert.equal(frames.length,2);assert.equal(navigation.length,2);
  assert.equal(mcpTestBridges.length,count+1,'superseded reload cannot connect an intermediate bridge');
  assert.equal(navigation[1].url,navigation[0].url,'the fixture intentionally repeats the exact proxy URL');
  assert.notEqual(navigation[1].frame.contentWindow,navigation[0].frame.contentWindow);
  assert.equal(mcpTestBridges.at(-1).transport.target,frames[1].contentWindow);
 }finally{await act(async()=>component.unmount());}
});

test('unmount during retirement cannot create or navigate a replacement frame',async()=>{
 const frames=[],navigation=[];let component,finish;
 const render=reload=>React.createElement(McpAppViewer,{canvas:{id:'departed',open:true,view:{reload}},act:async()=>({})});
 await act(async()=>{component=create(render(0),{createNodeMock:node=>{
  if(node.type!=='iframe')return null;
  const frame={contentWindow:{},set src(url){navigation.push(url)}};frames.push(frame);return frame;
 }});});
 const original=mcpTestBridges.at(-1),count=mcpTestBridges.length;
 original.teardownResource=()=>new Promise(resolve=>finish=resolve);
 await act(async()=>component.update(render(1)));
 await act(async()=>component.unmount());
 await act(async()=>{finish({});});
 assert.equal(frames.length,1);assert.equal(navigation.length,1);
 assert.equal(mcpTestBridges.length,count);assert.equal(original.closed,true);
});
test('optimistic restore pauses MCP reads until acknowledgement and retains the edited iframe on failure',async()=>{
 const pending=createPendingView(),reports=[],sent=[],frame={contentWindow:{},draft:'unsaved'};
 let state={selectedSessionId:'chat',client:{hostInstanceId:'host'},canvas:{id:'acknowledged',open:true},view:{}},component;
 globalThis.fetch=async(path,options)=>{
  if(path.endsWith('/status'))return response(available);
  if(path.endsWith('/tools'))return response({tools:[{name:'read',annotations:{readOnlyHint:true}}]});
  assert.equal(state.canvas.open,true,'A tool call must not race the server visibility acknowledgement');
  sent.push(JSON.parse(options.body));return response({status:'completed',result:{content:[]}});
 };
 const render=()=>React.createElement(McpAppViewer,{canvas:pending.apply(state).canvas,act:async(name,args)=>reports.push({name,args})});
 await act(async()=>{component=create(render(),{createNodeMock:node=>node.type==='iframe'?frame:null})});
 const bridge=mcpTestBridges.at(-1),initialSrc=frame.src,initialCount=mcpTestBridges.length;
 const update=()=>component.update(render());
 const begin=async open=>{let token;await act(async()=>{token=pending.addCanvas(state,open);update()});return token};
 const finish=async(token,open)=>act(async()=>{state={...state,canvas:{...state.canvas,open}};pending.settle(token);update()});
 try{
  await act(async()=>bridge.oncalltool({name:'read'}));assert.equal(sent.length,1);
  const hide=await begin(false);
  assert.equal(bridge.contexts.at(-1)[MCP_VISIBILITY],false);
  await finish(hide,false);
  const restore=await begin(true);
  assert.equal(pending.apply(state).canvas.open,true,'The panel still paints before acknowledgement');
  assert.equal(bridge.contexts.at(-1)[MCP_VISIBILITY],false);
  await act(async()=>assert.rejects(bridge.oncalltool({name:'read'}),/paused/));
  assert.equal(sent.length,1,'No server request is admitted while restore is pending');
  await finish(restore,true);
  assert.equal(bridge.contexts.at(-1)[MCP_VISIBILITY],true);
  await act(async()=>bridge.oncalltool({name:'read'}));assert.equal(sent.length,2);
  const hideAgain=await begin(false);await finish(hideAgain,false);
  const rejectedRestore=await begin(true);await finish(rejectedRestore,false);
  assert.equal(bridge.contexts.at(-1)[MCP_VISIBILITY],false,'A failed restore cannot enable reads');
  await act(async()=>assert.rejects(bridge.oncalltool({name:'read'}),/paused/));
  assert.equal(sent.length,2);assert.equal(reports.filter(row=>row.args.status==='error').length,0);
  assert.equal(mcpTestBridges.length,initialCount);assert.equal(frame.src,initialSrc);assert.equal(frame.draft,'unsaved');assert.equal(bridge.closed,undefined);
 }finally{await act(async()=>component.unmount())}
});
test('only explicitly read-only calls are coalesced; mutations retain separate IDs and App-hidden/unknown tools are refused',async()=>{
 let release;const slow=new Promise(resolve=>release=resolve),sent=[];
 globalThis.fetch=async(path,options)=>{
  if(path.endsWith('/status'))return response(available);
  if(path.endsWith('/tools'))return response({tools:[{name:'read',annotations:{readOnlyHint:true}},{name:'write',annotations:{readOnlyHint:false}},{name:'model-only',_meta:{ui:{visibility:['model']}}},{name:'nobody',_meta:{ui:{visibility:[]}}}]});
  const body=JSON.parse(options.body);sent.push(body);if(body.name==='read')await slow;
  return response({status:'completed',result:{content:[]}});
 };
 let component;await act(async()=>{component=create(React.createElement(McpAppViewer,{canvas:{id:'calls',open:true},act:async()=>({})}),{createNodeMock:node=>node.type==='iframe'?{contentWindow:{}}:null})});
 const bridge=mcpTestBridges.at(-1);
 try{
  let calls;await act(async()=>{
   calls=[bridge.oncalltool({name:'read'}),bridge.oncalltool({name:'read'}),bridge.oncalltool({name:'write'}),bridge.oncalltool({name:'write'})];
   for(const name of ['unknown','model-only','nobody'])await assert.rejects(bridge.oncalltool({name}),/not available to the App/);
   await new Promise(resolve=>setImmediate(resolve));
  });
  assert.equal(sent.filter(row=>row.name==='read').length,1);
  assert.equal(sent.filter(row=>row.name==='write').length,2);
  assert.equal(sent.filter(row=>['unknown','model-only','nobody'].includes(row.name)).length,0);
  assert.equal(new Set(sent.map(row=>row.id)).size,3);
  await act(async()=>{release();await Promise.all(calls)});
 }finally{await act(async()=>component.unmount())}
});
test('catalog failure fails closed rather than forwarding an unclassified App tool',async()=>{
 const sent=[];
 globalThis.fetch=async(path,options)=>{
  if(path.endsWith('/status'))return response(available);
  if(path.endsWith('/tools'))throw Error('Catalog temporarily unavailable');
  sent.push(JSON.parse(options.body));return response({status:'completed',result:{content:[]}});
 };
 let component;await act(async()=>{component=create(React.createElement(McpAppViewer,{canvas:{id:'missing-catalog',open:true},act:async()=>({})}),{createNodeMock:node=>node.type==='iframe'?{contentWindow:{}}:null})});
 const bridge=mcpTestBridges.at(-1);
 try{
  await act(async()=>assert.rejects(bridge.oncalltool({name:'save'}),/Catalog temporarily unavailable|interrupted/));
  assert.equal(sent.length,0);
 }finally{await act(async()=>component.unmount())}
});
test('expected paused or overloaded reads do not publish host errors or attention',async()=>{
 let release;const slow=new Promise(resolve=>release=resolve),reports=[],sent=[];
 globalThis.fetch=async(path,options)=>{
  if(path.endsWith('/status'))return response(available);
  if(path.endsWith('/tools'))return response({tools:[{name:'read',annotations:{readOnlyHint:true}}]});
  sent.push(JSON.parse(options.body));await slow;return response({status:'completed',result:{content:[]}});
 };
 let component;const canvas={id:'suspended',open:false},actCommand=async(name,args)=>{reports.push({name,args})};
 const render=()=>React.createElement(McpAppViewer,{canvas,act:actCommand});
 await act(async()=>{component=create(render(),{createNodeMock:node=>node.type==='iframe'?{contentWindow:{}}:null})});
 const bridge=mcpTestBridges.at(-1);
 try{
  await act(async()=>assert.rejects(bridge.oncalltool({name:'read'}),/paused/));assert.equal(sent.length,0);
  canvas.open=true;await act(async()=>component.update(render()));
  let pending;await act(async()=>{
   pending=Array.from({length:6},(_,i)=>bridge.oncalltool({name:'read',arguments:{i}}));
   await assert.rejects(bridge.oncalltool({name:'read',arguments:{i:6}}),/Too many/);
  });
  assert.equal(sent.length,2);assert.equal(reports.filter(row=>row.args.status==='error').length,0);
  await act(async()=>{release();await Promise.all(pending)});
 }finally{await act(async()=>component.unmount())}
});
test('missing saved source is reported before frame navigation or a misleading handshake timeout',async()=>{
 globalThis.fetch=async()=>response({...available,source:'unavailable',status:'source_unavailable',canReconnect:false,message:'Saved source is unavailable; its reference remains.'});
 const frame={contentWindow:{}},before=mcpTestBridges.length,reports=[];let component;
 await act(async()=>{component=create(React.createElement(McpAppViewer,{canvas:{id:'missing',open:true},act:async(name,args)=>reports.push(args)}),{createNodeMock:node=>node.type==='iframe'?frame:null})});
 try{
  assert.equal(mcpTestBridges.length,before);assert.equal(frame.src,undefined);
  assert.equal(reports.at(-1).message,'Saved source is unavailable; its reference remains.');
  assert.equal(component.root.findByProps({'aria-label':'Reconnect tool view'}).props.disabled,true);
 }finally{await act(async()=>component.unmount())}
});
test('explicit reconnect uses the reviewed binding and retains the mounted frame and input',async()=>{
 const frame={contentWindow:{},draft:'unsaved'},sent=[];let component;
 globalThis.fetch=async(path,options)=>{
  if(path.endsWith('/status'))return response({...available,status:'disconnected',message:'Saved source available; reconnect.'});
  if(path==='/api/actions'){sent.push(JSON.parse(options.body));return response({accepted:true,operationId:'reconnect-receipt'})}
  assert.equal(path,'/api/smart-tools/operations/reconnect-receipt');return response({status:'completed',result:available});
 };
 await act(async()=>{component=create(React.createElement(McpAppViewer,{canvas:{id:'retained',open:true,mcp:{}},act:async()=>({})}),{createNodeMock:node=>node.type==='iframe'?frame:null})});
 const bridge=mcpTestBridges.at(-1),count=mcpTestBridges.length,src=frame.src;
 try{
  await act(async()=>bridge.oninitialized());
  await act(async()=>component.root.findByProps({'aria-label':'Reconnect tool view'}).props.onClick());
  assert.equal(sent.length,1);assert.equal(sent[0].action,'smartTools.reconnectView');
  assert.deepEqual(sent[0].args,{canvasId:'retained',expectedBindingRevision:'saved-binding'});
  assert.equal(mcpTestBridges.length,count);assert.equal(frame.src,src);assert.equal(frame.draft,'unsaved');
  assert.equal(component.root.findByProps({'data-phase':'ready'}).props.role,'status');
  assert.equal(bridge.toolListChanges,1);assert.equal(bridge.resourceListChanges,1);
  await act(async()=>component.root.findByProps({'aria-label':'Reconnect tool view'}).props.onClick());
  assert.equal(bridge.toolListChanges,2,'A second explicit disconnected-to-ready recovery emits one new notification');
 }finally{await act(async()=>component.unmount())}
});

test('shared connection recovery notifies an initialized app once without a reload or grant change',async()=>{
 const frame={contentWindow:{},draft:'unsaved'},canvas={id:'shared-recovery',open:true,mcp:{allowedTools:['read']}},sent=[];
 let component,connectionKey='offline',availability={...available,status:'disconnected'};
 globalThis.fetch=async path=>{assert.ok(path.endsWith('/status'));sent.push(path);return response(availability)};
 const render=()=>React.createElement(McpAppViewer,{canvas,connectionKey,act:async()=>({})});
 await act(async()=>{component=create(render(),{createNodeMock:node=>node.type==='iframe'?frame:null})});
 const bridge=mcpTestBridges.at(-1),src=frame.src,count=mcpTestBridges.length;
 try{
  await act(async()=>bridge.oninitialized());
  assert.equal(bridge.toolListChanges,undefined);
  availability={...available};connectionKey='online';
  await act(async()=>component.update(render()));
  assert.equal(bridge.toolListChanges,1);assert.equal(bridge.resourceListChanges,1);
  connectionKey='online-again';await act(async()=>component.update(render()));
  assert.equal(bridge.toolListChanges,1,'Repeated ready status must not repeat startup reads');
  assert.equal(bridge.resourceListChanges,1);
  assert.equal(frame.src,src);assert.equal(frame.draft,'unsaved');assert.equal(mcpTestBridges.length,count);
  assert.deepEqual(canvas.mcp.allowedTools,['read']);assert.equal(sent.length,3);
  assert.deepEqual(bridge.args[2].serverTools,{listChanged:true});
  assert.deepEqual(bridge.args[2].serverResources,{listChanged:true});
 }finally{await act(async()=>component.unmount())}
});

test('historical views omit reconnection and denied views explain disabled recovery without notifications',async()=>{
 for(const status of ['saved_version','contract_changed','account_review_required','configuration_changed']){
  globalThis.fetch=async()=>response({...available,status,canReconnect:false,message:'Review the saved view before using live features.'});
  let component;
  await act(async()=>{component=create(React.createElement(McpAppViewer,{canvas:{id:status,open:true,readOnlyVersion:status==='saved_version'},act:async()=>({})}),{createNodeMock:node=>node.type==='iframe'?{contentWindow:{}}:null})});
  const bridge=mcpTestBridges.at(-1);
  try{
   await act(async()=>bridge.oninitialized());
   if(status==='saved_version'){
    assert.equal(component.root.findAllByProps({'aria-label':'Reconnect tool view'}).length,0);
   }else{
    const button=component.root.findByProps({'aria-label':'Reconnect tool view'});
    assert.equal(button.props.disabled,true);assert.equal(button.props.title,'Review the saved view before using live features.');
   }
   assert.equal(bridge.toolListChanges,undefined);assert.equal(bridge.resourceListChanges,undefined);
  }finally{await act(async()=>component.unmount())}
 }
});


test('automatic saved-version pin preserves DOM but changes authority and denies old app calls',async()=>{
 const frame={contentWindow:{},draft:'unfinished'},initial={id:'pin',open:true,revision:1,resourceRevision:'live',generation:1,renderIdentity:'mounted-live'};
 let component,canvas=initial;const calls=[];
 globalThis.fetch=async path=>{calls.push(path);assert.ok(path.includes('/status'));return response({...available,status:canvas.readOnlyVersion?'saved_version':'ready'})};
 const render=()=>React.createElement(McpAppViewer,{canvas,act:async()=>({})});
 await act(async()=>{component=create(render(),{createNodeMock:node=>node.type==='iframe'?frame:null})});
 const bridge=mcpTestBridges.at(-1),count=mcpTestBridges.length,src=frame.src;
 try{
  await act(async()=>bridge.oninitialized());
  canvas={...initial,readOnlyVersion:true,selectedVersion:1,resourceRevision:'historical',generation:2};
  await act(async()=>component.update(render()));
  assert.equal(frame.src,src);assert.equal(frame.draft,'unfinished');assert.equal(mcpTestBridges.length,count);
  assert.ok(calls.at(-1).includes('resourceRevision=historical'));
  await assert.rejects(bridge.oncalltool({name:'write',arguments:{}}),/read-only/);
  assert.deepEqual(await bridge.onlisttools(),{tools:[]});
  assert.equal(bridge.closed,undefined);assert.equal(bridge.toolListChanges,undefined);
 }finally{await act(async()=>component.unmount())}
});

test('late approval status refresh cannot mask a newer contract refusal',async()=>{
 let finish,component,reads=0;
 const held=new Promise(resolve=>{finish=resolve});
 let canvas={id:'review-status',open:true,revision:1,resourceRevision:'v1',generation:1,renderIdentity:'retained'};
 globalThis.fetch=async()=>{
  reads++;
  if(reads===2)return held;
  return response(reads===1?available:{...available,status:'contract_changed',canReconnect:false,bindingRevision:'new-binding',message:'Newer contract requires review'});
 };
 const render=()=>React.createElement(McpAppViewer,{canvas,act:async()=>({})});
 await act(async()=>{component=create(render(),{createNodeMock:node=>node.type==='iframe'?{contentWindow:{}}:null})});
 try{
  await act(async()=>mcpTestBridges.at(-1).oninitialized());
  let pending;await act(async()=>{pending=component.root.findByType(McpContractReview).props.onApplied()});
  canvas={...canvas,revision:2,resourceRevision:'v2',generation:2};
  await act(async()=>component.update(render()));
  assert.equal(reads,3);
  await act(async()=>{finish(response(available));await pending});
  const reconnect=component.root.findByProps({'aria-label':'Reconnect tool view'});
  assert.equal(reconnect.props.disabled,true);
  assert.equal(reconnect.props.title,'Newer contract requires review');
 }finally{await act(async()=>component.unmount())}
});

test('saved modelContext is passed on init, suppresses sorted-key & overlapping own-write echoes, delivers A->B->A peer reverts, clears, and handshake updates, and ignores read-only updates',async()=>{
 const savedA={content:[{type:'text',text:'1/13 decided'}],structuredContent:{choices:{'d-3074':'yes_build'}}};
 const ownB={content:[{type:'text',text:'hel'}],structuredContent:{note:'hel',step:1}};
 const ownBSorted={content:[{text:'hel',type:'text'}],structuredContent:{step:1,note:'hel'}};
 const ownC={content:[{type:'text',text:'hello'}],structuredContent:{note:'hello',step:2}};
 const ownCSorted={content:[{text:'hello',type:'text'}],structuredContent:{step:2,note:'hello'}};
 const pendingPosts=[];
 let component,canvas={id:'hydrate',open:true,revision:1,mcp:{author:'agent',context:savedA,contextUpdatedAt:1}};
 globalThis.fetch=async(path)=>{
  if(path==='/api/actions')return new Promise(resolve=>{pendingPosts.push(resolve)});
  return response(available);
 };
 const render=()=>React.createElement(McpAppViewer,{canvas,act:async()=>({})});
 const frame={contentWindow:{}};
 await act(async()=>{
  component=create(render(),{createNodeMock:node=>node.type==='iframe'?frame:null});
 });
 try{
  const bridge=mcpTestBridges.at(-1),initialCount=mcpTestBridges.length,initialSrc=frame.src;
  assert.deepEqual(bridge.args[3].hostContext[MCP_MODEL_CONTEXT],savedA);

  // Overlapping local writes B then C: server echoes sorted-key B while C is in flight -> MUST NOT overwrite C!
  const beforeOwn=bridge.hostContextChanges.length;
  let writeB,writeC;
  await act(async()=>{writeB=bridge.onupdatemodelcontext(ownB)});
  await act(async()=>{writeC=bridge.onupdatemodelcontext(ownC)});
  // B settles and its sorted-key SSE arrives while C is still in flight
  await act(async()=>{pendingPosts.shift()(response({accepted:true}));await writeB});
  canvas={...canvas,mcp:{...canvas.mcp,context:ownBSorted,contextUpdatedAt:2}};
  await act(async()=>component.update(render()));
  assert.equal(bridge.hostContextChanges.length,beforeOwn,'Sorted-key SSE echo of earlier overlapping write B must not overwrite newer C');
  // C settles and its sorted-key SSE arrives BEFORE POST resolves (frame-first ordering), then peer reverts C -> B!
  canvas={...canvas,mcp:{...canvas.mcp,context:ownCSorted,contextUpdatedAt:3}};
  await act(async()=>component.update(render()));
  assert.equal(bridge.hostContextChanges.length,beforeOwn,'Frame-first sorted-key SSE echo of own write C must not notify the app');
  await act(async()=>{pendingPosts.shift()(response({accepted:true}));await writeC});

  // Peer reverts C -> B after frame-first C settled: must be delivered (queue cleared on SSE(C))!
  canvas={...canvas,mcp:{...canvas.mcp,context:ownBSorted,contextUpdatedAt:4}};
  await act(async()=>component.update(render()));
  assert.deepEqual(bridge.hostContextChanges.at(-1),{[MCP_MODEL_CONTEXT]:ownBSorted});

  // Peer reverts B -> A (same as initial mount value A): must still be delivered to this app!
  canvas={...canvas,mcp:{...canvas.mcp,context:savedA,contextUpdatedAt:5,contextWriteId:'peer-revert-a'}};
  await act(async()=>component.update(render()));
  assert.equal(mcpTestBridges.length,initialCount);assert.equal(frame.src,initialSrc);
  assert.deepEqual(bridge.hostContextChanges.at(-1),{[MCP_MODEL_CONTEXT]:savedA});

  // Local writes are serialized in submission order: overlapping B -> C -> B
  // dispatches one POST at a time, suppresses the coalesced final B frame, and
  // still delivers a subsequent peer write to C.
  const sentIds=[],sentContexts=[];
  let activePosts=0,maxConcurrentPosts=0;
  globalThis.fetch=async(path,opts)=>{
   if(path==='/api/actions'){
    sentIds.push(JSON.parse(opts.body).id);sentContexts.push(JSON.parse(opts.body).args.context);
    activePosts+=1;maxConcurrentPosts=Math.max(maxConcurrentPosts,activePosts);
    return new Promise(resolve=>{pendingPosts.push(res=>{activePosts-=1;resolve(res)})});
   }
   return response(available);
  };
  const beforeCoalesced=bridge.hostContextChanges.length;
  let w1,w2,w3;
  await act(async()=>{w1=bridge.onupdatemodelcontext(ownB)});
  await act(async()=>{w2=bridge.onupdatemodelcontext(ownC)});
  await act(async()=>{w3=bridge.onupdatemodelcontext(ownB)});
  await new Promise(resolve=>setTimeout(resolve,40));
  assert.equal(sentIds.length,1,'Only the first serialized POST is dispatched while in flight even across a delayed response');
  assert.equal(activePosts,1,'Queued writes never escape serialization while an earlier POST is unresolved');
  // Resolve w1 -> the newest queued save (w3) dispatches. w2 was overtaken while it
  // waited: every save replaces the whole context, so it is never sent and shares
  // w3's outcome. The host is never more than one request behind the user.
  await act(async()=>{pendingPosts.shift()(response({accepted:true}));await w1});
  canvas={...canvas,mcp:{...canvas.mcp,context:ownBSorted,contextUpdatedAt:5.5,contextWriteId:sentIds[0]}};
  await act(async()=>component.update(render()));
  assert.equal(bridge.hostContextChanges.length,beforeCoalesced,'Intermediate own echo stays quiet while newer writes are queued');
  assert.equal(sentIds.length,2,'After the first answer only the newest queued save is sent');
  assert.equal(JSON.parse(JSON.stringify(sentContexts.at(-1))).structuredContent.note,'hel','The save that is sent carries the newest state');
  let w2Settled=false;w2.then(()=>{w2Settled=true});
  await act(async()=>{await Promise.resolve()});
  assert.equal(w2Settled,false,'An overtaken save does not report success before the save that replaced it is stored');
  await act(async()=>{pendingPosts.shift()(response({accepted:true}));await Promise.all([w2,w3])});
  assert.equal(maxConcurrentPosts,1,'Context writes are strictly serialized per viewer');
  assert.equal(sentIds.length,2);assert.equal(pendingPosts.length,0);
  // The final B arrives on SSE with writeId=sentIds[1].
  canvas={...canvas,mcp:{...canvas.mcp,context:ownBSorted,contextUpdatedAt:6,contextWriteId:sentIds[1]}};
  await act(async()=>component.update(render()));
  assert.equal(bridge.hostContextChanges.length,beforeCoalesced,'Coalesced own write B with matching contextWriteId is suppressed');
  // Peer changes context to C with its own writeId -> MUST be delivered!
  canvas={...canvas,mcp:{...canvas.mcp,context:ownCSorted,contextUpdatedAt:7,contextWriteId:'peer-c-after-coalesce'}};
  await act(async()=>component.update(render()));
  assert.deepEqual(bridge.hostContextChanges.at(-1),{[MCP_MODEL_CONTEXT]:ownCSorted});

  // Intervening peer write while own write is in flight: peer A is delivered,
  // then own write B commits after A -> B MUST still reach the app so the iframe
  // converges with authoritative server state!
  let wRace;
  await act(async()=>{wRace=bridge.onupdatemodelcontext(ownB)});
  canvas={...canvas,mcp:{...canvas.mcp,context:savedA,contextUpdatedAt:7.1,contextWriteId:'peer-before-own'}};
  await act(async()=>component.update(render()));
  assert.deepEqual(bridge.hostContextChanges.at(-1),{[MCP_MODEL_CONTEXT]:savedA});
  canvas={...canvas,mcp:{...canvas.mcp,context:ownBSorted,contextUpdatedAt:7.2,contextWriteId:sentIds.at(-1)}};
  await act(async()=>component.update(render()));
  assert.deepEqual(bridge.hostContextChanges.at(-1),{[MCP_MODEL_CONTEXT]:ownBSorted},'own write applied after a delivered peer write must reach the app');
  await act(async()=>{pendingPosts.shift()(response({accepted:true}));await wRace});

  // Frames are rendered later than POST answers. Two own writes are answered in
  // turn (A, then C); the frame for A is rendered only after C was submitted and
  // answered, then the frame for C. Neither is news to the app: handing A back
  // would revert what the user sees to their previous edit.
  const lateStart=sentIds.length,beforeLate=bridge.hostContextChanges.length;
  let wLateA,wLateC;
  await act(async()=>{wLateA=bridge.onupdatemodelcontext(savedA)});
  await act(async()=>{pendingPosts.shift()(response({accepted:true}));await wLateA});
  await act(async()=>{wLateC=bridge.onupdatemodelcontext(ownC)});
  await act(async()=>{pendingPosts.shift()(response({accepted:true}));await wLateC});
  canvas={...canvas,mcp:{...canvas.mcp,context:savedA,contextUpdatedAt:7.3,contextWriteId:sentIds[lateStart]}};
  await act(async()=>component.update(render()));
  assert.equal(bridge.hostContextChanges.length,beforeLate,'late frame for an earlier own write must not be handed back to the app');
  canvas={...canvas,mcp:{...canvas.mcp,context:ownCSorted,contextUpdatedAt:7.4,contextWriteId:sentIds[lateStart+1]}};
  await act(async()=>component.update(render()));
  assert.equal(bridge.hostContextChanges.length,beforeLate,'late frame for the latest own write stays quiet');

  // An overtaken save shares the outcome of the save that replaced it, including a refusal.
  let wHeld,wOvertaken,wNewest;
  await act(async()=>{wHeld=bridge.onupdatemodelcontext(ownB)});
  await act(async()=>{wOvertaken=bridge.onupdatemodelcontext(ownC).then(()=>'ok',error=>'failed: '+error.message)});
  await act(async()=>{wNewest=bridge.onupdatemodelcontext(ownB).then(()=>'ok',error=>'failed: '+error.message)});
  await act(async()=>{pendingPosts.shift()(response({accepted:true}));await wHeld});
  await act(async()=>{pendingPosts.shift()({ok:true,status:200,text:async()=>JSON.stringify({accepted:false,error:'refused',status:409})})});
  assert.match(await wNewest,/refused/);assert.match(await wOvertaken,/refused/);

  // Remote explicit clear to {} -> propagated explicitly.
  canvas={...canvas,mcp:{...canvas.mcp,context:{},contextUpdatedAt:8,contextWriteId:'peer-clear'}};
  await act(async()=>component.update(render()));
  assert.deepEqual(bridge.hostContextChanges.at(-1),{[MCP_MODEL_CONTEXT]:{}});

  // Read-only view does not accept live remote updates.
  const beforeRo=bridge.hostContextChanges.length;
  canvas={...canvas,readOnlyVersion:true,mcp:{...canvas.mcp,context:{structuredContent:{ignored:true}},contextUpdatedAt:9,contextWriteId:'peer-ro-ignored'}};
  await act(async()=>component.update(render()));
  assert.equal(bridge.hostContextChanges.length,beforeRo);
 }finally{await act(async()=>component.unmount())}

 // Remote update landing during the initialization handshake is reconciled on oninitialized.
 globalThis.fetch=async()=>response(available);
 const origConnect=mcpTestBridges.at(-1).constructor.prototype.connect;
 let finishInit;
 mcpTestBridges.at(-1).constructor.prototype.connect=async function(transport){
  this.transport=transport;
  await this.listeners.sandboxready?.();
  await new Promise(resolve=>{finishInit=resolve});
  await this.oninitialized?.();
 };
 let handshakeCanvas={id:'handshake-sync',open:true,mcp:{author:'agent',context:savedA,contextUpdatedAt:1}};
 const renderHandshake=()=>React.createElement(McpAppViewer,{canvas:handshakeCanvas,act:async()=>({})});
 try{
  await act(async()=>{component=create(renderHandshake(),{createNodeMock:node=>node.type==='iframe'?{contentWindow:{}}:null})});
  const bridge=mcpTestBridges.at(-1);
  // Update arrives while iframe is still initializing
  handshakeCanvas={...handshakeCanvas,mcp:{...handshakeCanvas.mcp,context:ownC,contextUpdatedAt:2}};
  await act(async()=>component.update(renderHandshake()));
  await act(async()=>{finishInit();await Promise.resolve()});
  assert.deepEqual(bridge.hostContextChanges.at(-1),{[MCP_MODEL_CONTEXT]:ownC});
 }finally{
  mcpTestBridges.at(-1).constructor.prototype.connect=origConnect;
  await act(async()=>component.unmount());
 }

 await act(async()=>{
  component=create(React.createElement(McpAppViewer,{canvas:{id:'empty-ctx',open:true,mcp:{author:'agent',context:{}}},act:async()=>({})}),{createNodeMock:node=>node.type==='iframe'?{contentWindow:{}}:null});
 });
 try{
  const bridge=mcpTestBridges.at(-1);
  assert.equal(MCP_MODEL_CONTEXT in bridge.args[3].hostContext,false);
 }finally{await act(async()=>component.unmount())}
});

test('generation-only rebind uses fresh act callback for reports and current generation for delayed result fetches',async()=>{
 const fetchedUrls=[],reportCalls=[];
 const available={status:'ready',source:'available',message:'Tool view connected',sandbox:{ready:true},html:'<p>ok</p>',csp:{},permissions:{},candidates:[{proxyOrigin:'https://sandbox.test',proxyUrl:'https://sandbox.test/proxy#nonce=1',nonce:'1'}]};
 let releaseInit;
 globalThis.fetch=async path=>{
  fetchedUrls.push(String(path));
  if(String(path).includes('/result'))return response({result:{content:[{type:'text',text:'ok'}]}});
  return response(available);
 };
 const origConnect=mcpTestBridges.at(-1).constructor.prototype.connect;
 mcpTestBridges.at(-1).constructor.prototype.connect=async function(transport){
  this.transport=transport;
  await this.listeners.sandboxready?.();
  await new Promise(resolve=>{releaseInit=resolve});
  await this.oninitialized?.();
 };
 let gen=1;
 const makeCanvas=()=>({id:'rebind-mcp',open:true,viewId:'primary',resourceId:'rebind-mcp',resourceRevision:'rev1',generation:gen,renderIdentity:'rev1:1',mcp:{author:'agent',savedResult:true}});
 const makeAct=g=>async(action,args)=>{reportCalls.push({gen:g,action,status:args?.status,message:args?.message});return {accepted:true}};
 let component;
 try{
  await act(async()=>{component=create(React.createElement(McpAppViewer,{canvas:makeCanvas(),act:makeAct(1)}),{createNodeMock:node=>node.type==='iframe'?{contentWindow:{}}:null})});
  // Before initialization finishes, a tab/chat rebind bumps generation 1 -> 2 while renderIdentity stays 'rev1:1'.
  gen=2;
  await act(async()=>component.update(React.createElement(McpAppViewer,{canvas:makeCanvas(),act:makeAct(2)})));
  await act(async()=>{releaseInit();await Promise.resolve();await Promise.resolve()});
  const resultUrl=fetchedUrls.find(url=>url.includes('/result'));
  assert.ok(resultUrl&&resultUrl.includes('generation=2'),'Delayed saved-result fetch uses current generation=2: '+resultUrl);
  assert.equal(reportCalls.at(-1).gen,2,'Render report after generation-only rebind dispatches through the fresh generation=2 act');
  assert.equal(reportCalls.at(-1).status,'ready');
  // Subsequent runtime error on the same mounted bridge also dispatches through generation=2 act.
  await act(async()=>{mcpTestBridges.at(-1).onerror(Error('runtime hiccup'))});
  assert.equal(reportCalls.at(-1).gen,2);
  assert.equal(reportCalls.at(-1).status,'error');
 }finally{
  mcpTestBridges.at(-1).constructor.prototype.connect=origConnect;
  await act(async()=>component.unmount());
 }
});

test('unbooted MCP App whose initial load failed with 409 self-heals on resume with current generation',async()=>{
 const fetchedUrls=[],reportCalls=[];
 const available={status:'ready',source:'available',message:'Tool view connected',sandbox:{ready:true},html:'<p>ok</p>',csp:{},permissions:{},candidates:[{proxyOrigin:'https://sandbox.test',proxyUrl:'https://sandbox.test/proxy#nonce=1',nonce:'1'}]};
 globalThis.fetch=async path=>{
  const url=String(path);
  fetchedUrls.push(url);
  if(url.includes('generation=1'))return {ok:false,status:409,text:async()=>JSON.stringify({error:'This artifact view changed.'})};
  return response(available);
 };
 const makeCanvas=generation=>({id:'self-heal-mcp',open:true,viewId:'primary',resourceId:'self-heal-mcp',resourceRevision:'rev1',generation,renderIdentity:'rev1:1',mcp:{author:'agent'}});
 const makeAct=g=>async(action,args)=>{reportCalls.push({gen:g,action,status:args?.status});return {accepted:true}};
 let component;
 await act(async()=>{component=create(React.createElement(McpAppViewer,{canvas:makeCanvas(1),act:makeAct(1),active:true}),{createNodeMock:node=>node.type==='iframe'?{contentWindow:{}}:null})});
 try{
  assert.equal(reportCalls.at(-1).status,'error','Initial quick-switch 409 puts unbooted viewer in error state');
  // Park and return on generation=2 with the same renderIdentity -> must retry and boot cleanly!
  await act(async()=>component.update(React.createElement(McpAppViewer,{canvas:makeCanvas(1),act:makeAct(1),active:false})));
  await act(async()=>component.update(React.createElement(McpAppViewer,{canvas:makeCanvas(2),act:makeAct(2),active:true})));
  assert.ok(fetchedUrls.some(url=>url.includes('/status')&&url.includes('generation=2')),'Resume retries /status with generation=2');
  assert.equal(reportCalls.at(-1).gen,2);
  assert.equal(reportCalls.at(-1).status,'ready','Self-healed MCP App boots cleanly on resume');
 }finally{await act(async()=>component.unmount())}
});

test('contract_changed and review_required use calm review phase instead of red error status bar',async()=>{
 for(const status of ['contract_changed','review_required']){
  globalThis.fetch=async()=>response({...available,status,canReconnect:false,message:"This tool's action schemas changed. The saved document is retained; review tool changes before enabling live features."});
  const reports=[];let component;
  await act(async()=>{component=create(React.createElement(McpAppViewer,{canvas:{id:`calm-${status}`,open:true},act:async(name,args)=>reports.push(args)}),{createNodeMock:node=>node.type==='iframe'?{contentWindow:{}}:null})});
  try{
   const statusBar=component.root.findByProps({role:'status'});
   assert.equal(statusBar.props['data-phase'],'review',`${status} maps to calm review phase`);
   assert.equal(statusBar.props.className.includes('error'),false,`${status} omits alarming red error class`);
   assert.equal(reports.at(-1).status,'pending',`${status} does not report a render error`);
   const banner=component.root.findByProps({'data-tone':'info'});
   assert.equal(banner.props['aria-label'],'Tool update available');
  }finally{await act(async()=>component.unmount())}
 }
});
