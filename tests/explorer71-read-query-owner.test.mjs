// Targeted query-identity checks from the actual runtime module. No real host.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
const vite=await createServer({configFile:false,cacheDir:'.vite-explorer71-read-owner',server:{middlewareMode:true,hmr:false,ws:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {acceptedNavigationReadQueries:key,navigationReadOwner:advance,useShell}=await vite.ssrLoadModule('/src/shell/runtime.jsx');
test.after(()=>vite.close());
function fixture(){
 const context={view:{navAge:'all',navRecentView:{navFilter:'A'}},selectedSessionId:'c0',selectedWorkspaceId:'w',workspaces:[{id:'w',available:true,path:'/literal'}],sidebarNavigation:{recentView:{navSort:'name'}}};
 return{bootstrap:{resolvedInstances:[{id:'chats',package:'builtin.chats'},{id:'workspaces',package:'builtin.workspaces'}]},
 envelope:{hostInstanceId:'h',bootstrapKey:'b',instances:{chats:{resources:{context:{value:context}}},workspaces:{resources:{context:{value:structuredClone(context)}}}}},
 demand:{id:1,resources:['sidebarSearch']},snapshots:{chats:{...context,generation:1},workspaces:{...structuredClone(context),generation:1}}};
}
const value=f=>key(f.bootstrap,f.envelope,f.demand,f.snapshots);
const ctx=(f,id='chats')=>f.envelope.instances[id].resources.context.value;
const scope={mode:'all',workspaceId:null,filter:'A',selectedSessionId:'c0',section:'search',group:'recent',sort:'name'};
test('read error owner ignores activity revisions layout disclosure and demand id',()=>{
 const f=fixture(),before=value(f);f.demand.id=42;f.envelope.demandId=42;Object.assign(f.snapshots.chats,{viewRevision:99,activity:{working:4},sidebarSearch:{items:[{title:'changed'}]}});Object.assign(ctx(f).view,{workHomeView:'focus',navExpanded:true,navWorkspaceAncestorsOpen:true,draft:'private'});assert.equal(value(f),before);
});
test('accepted search identity uses effective merged private fields and valid cursor',()=>{
 const f=fixture(),before=value(f);ctx(f).view.navFilter='not-effective';assert.equal(value(f),before);
 for(const [field,next]of Object.entries({navFilter:'B',navGroup:'status',navSort:'created',navArchive:'all',navStatusFilter:'waiting',navLocationFilter:'managed',navChatPage:{...scope,index:1}})){
  const g=fixture();ctx(g).view.navRecentView[field]=next;assert.notEqual(value(g),before,field);
 }
 for(const [field,next]of [['navAge','7d'],['navShowAgentCreated',true]]){
  const recentOnly=fixture();ctx(recentOnly).view[field]=next;assert.equal(value(recentOnly),before,field+' is Recent-only');
 }
});
test('out-of-scope or noninteger saved cursor cleanup does not retire current error',()=>{
 for(const page of [{...scope,filter:'old-query',index:2},{...scope,index:1.5},{index:2}]){
  const f=fixture(),before=value(f);ctx(f).view.navRecentView.navChatPage=page;assert.equal(value(f),before);
 }
});
test('matching cursor canonicalizes property order and equivalent optional defaults',()=>{
 const f=fixture();delete ctx(f).sidebarNavigation.recentView.navSort;
 const s={...scope};delete s.sort;ctx(f).view.navRecentView.navChatPage={...s,index:2};const before=value(f);
 ctx(f).view.navRecentView.navChatPage={index:2,sort:'activity',locationFilter:'all',...s};assert.equal(value(f),before);
 ctx(f).view.navRecentView.navChatPage={...s,index:3};assert.notEqual(value(f),before);
});
test('owning raw context is required; omitted page still preserves query witness',()=>{
 const f=fixture(),before=value(f);f.snapshots.chats.sidebarNavigation={...f.snapshots.chats.sidebarNavigation,search:{pending:true,items:[]}};assert.equal(value(f),before);
 delete f.envelope.instances.chats.resources.context;assert.equal(value(f),null,'caller retains prior token instead of default query');
});
test('effective accepted resource recentView follows consumer merge precedence',()=>{
 const f=fixture(),before=value(f);
 f.snapshots.chats.sidebarNavigation={recentView:{navSort:'created'}};assert.notEqual(value(f),before);
 const current=value(f);ctx(f).sidebarNavigation={recentView:{navSort:'activity'}};assert.equal(value(f),current);
});
test('non-owning builtin private query does not invalidate the main consumer',()=>{
 const f=fixture(),before=value(f);ctx(f,'workspaces').view.navRecentView.navFilter='unrelated';assert.equal(value(f),before);
 f.demand.resources=['workspaceExplorer'];const w=value(f);ctx(f).view.navWorkspaceFilter='not-owning';assert.equal(value(f),w);ctx(f,'workspaces').view.navWorkspaceFilter='current-owning';assert.notEqual(value(f),w);
});
test('workspace owner follows existing workspaces instance with chats fallback',()=>{
 const f=fixture();f.demand.resources=['workspaceExplorer'];const before=value(f);
 for(const [field,next]of Object.entries({navWorkspaceFilter:'B',navWorkspacePath:'/new',navWorkspaceMode:'folders',navWorkspaceArchive:'all',navWorkspacePage:2})){
  const g=fixture();g.demand.resources=['workspaceExplorer'];ctx(g,'workspaces').view[field]=next;assert.notEqual(value(g),before,field);
 }
 const recentOnly=fixture();recentOnly.demand.resources=['workspaceExplorer'];ctx(recentOnly,'workspaces').view.navAge='7d';assert.equal(value(recentOnly),before,'Recent age does not change workspace query identity');
 f.snapshots.workspaces.workspaceExplorer={rows:[],page:99};assert.equal(value(f),before);
 f.bootstrap.resolvedInstances=f.bootstrap.resolvedInstances.filter(x=>x.id!=='workspaces');assert.notEqual(value(f),before);
});
test('host bootstrap generation and concrete consumer instance fence errors',()=>{
 const f=fixture(),before=value(f);
 for(const [object,k]of [[f.envelope,'hostInstanceId'],[f.envelope,'bootstrapKey'],[f.snapshots.chats,'generation']]){const saved=object[k];object[k]='different';assert.notEqual(value(f),before);object[k]=saved;}
 f.bootstrap.resolvedInstances[0].id='replacement';f.snapshots.replacement=f.snapshots.chats;f.envelope.instances.replacement=f.envelope.instances.chats;delete f.snapshots.chats;assert.notEqual(value(f),before);
});

// Actual hook ownership lifecycle, with literal bounded HTTP/SSE-shaped input.
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
for(const resource of ['sidebarSearch','workspaceExplorer'])for(const transition of ['missing-context','changed-query-missing-page','query-ABA','same-query-activity'])
test(`query-error hook ${resource} ${transition}`,async()=>{
 const prior={fetch:globalThis.fetch,document:globalThis.document,window:globalThis.window},calls=[];
 globalThis.document=Object.assign(new EventTarget(),{hidden:false,documentElement:{setAttribute(){}}});globalThis.window=new EventTarget();
 globalThis.fetch=(path,options={})=>path.startsWith('/api/actions')?Promise.resolve(new Response('{}')):new Promise((resolve,reject)=>{calls.push({path,options,resolve,reject});options.signal?.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true})});
 const query=filter=>resource==='sidebarSearch'?{navRecentView:{navFilter:filter}}:{navWorkspaceFilter:filter};
 let input={revision:1,shellBootstrapKey:'b',client:{hostInstanceId:'h'},selectedSessionId:'c0',selectedWorkspaceId:'w',sessions:[],view:{navPinned:false,navExpanded:false,workSurface:resource==='sidebarSearch'?'chats':'workspaces',...query('A')}},current,root;
 const instance={id:'chats',package:'builtin.chats',slot:'navigation'};
 function Probe({state}){current=useShell(state,async()=>({accepted:true}),'client',state);return null}
 const render=async next=>{input=next;await act(async()=>{if(root)root.update(React.createElement(Probe,{state:input}));else root=create(React.createElement(Probe,{state:input}))})};
 const demand=()=>{
  const first=calls[0];if(first.options.method==='POST')return JSON.parse(first.options.body);
  const url=new URL(first.path,'http://literal');return{clientId:'client',demandId:Number(url.searchParams.get('demandId')),scope:JSON.parse(url.searchParams.get('scope')),resources:JSON.parse(url.searchParams.get('navigationResources'))};
 };
 const envelope=(revision,filter,{missingContext=false,missingPage=false,activity=false}={})=>{
  const requested=demand(),resources={};
  if(!missingContext)resources.context={revision,value:{view:{...input.view,...query(filter)},selectedSessionId:'c0',selectedWorkspaceId:'w',workspaces:[],library:{bounded:true},sidebarNavigation:{recentView:{}}}};
  for(const name of requested.resources)if(!missingPage||name!==resource)resources[name]={revision,value:name==='sidebarSearch'?{sidebarNavigation:{search:{items:[],scope:{filter},total:0}}}:{[name]:{rows:[],filter,page:1,pages:1,...(activity?{activityCounts:{working:5}}:{})}}};
  return{hostInstanceId:'h',clientId:'client',bootstrapKey:'b',demandId:requested.demandId,scope:requested.scope,instances:{chats:{generation:1,stateRevision:revision,pending:missingPage?{[resource]:{status:'retry'}}:{},resources}}};
 };
 try{
  await render(input);assert.equal(calls.length,1);const initial=envelope(1,'A');
  await act(async()=>calls[0].resolve(new Response(JSON.stringify({clientId:'client',hostInstanceId:'h',shellBootstrapKey:'b',revision:1,resolvedInstances:[instance],effectiveComposition:{instances:[instance]},instanceGenerations:{chats:1},shellResources:initial}))));
  let request;await act(async()=>{request=current.refresh('manual')});assert.equal(calls.length,2);
  if(transition==='query-ABA'){
   await render({...input,revision:2,shellResources:envelope(2,'B')});await render({...input,revision:3,shellResources:envelope(3,'A')});
  }else await render({...input,revision:2,shellResources:envelope(2,transition==='changed-query-missing-page'?'B':'A',{missingContext:transition==='missing-context',missingPage:transition==='changed-query-missing-page',activity:transition==='same-query-activity'})});
  await act(async()=>{calls[1].resolve(new Response(JSON.stringify({error:'Literal held public query failed'}),{status:409}));await request});
  assert.equal(current.error,['missing-context','same-query-activity'].includes(transition)?'Literal held public query failed':'');
  assert.equal(await request,undefined,'Existing rejection-return contract remains, not fabricated success');
  assert.equal(calls.length,2,'No extra HTTP request or retry loop');
 }finally{if(root)await act(async()=>root.unmount());Object.assign(globalThis,prior)}
});
test('first witness binds the same demand token; later accepted ABA does not revive it',()=>{
 const demand={id:2,resources:['sidebarSearch']},unwitnessed=advance(null,demand,'h','b',null);
 assert.equal(advance(unwitnessed,demand,'h','b','A'),unwitnessed);
 assert.equal(advance(unwitnessed,demand,'h','b',null),unwitnessed);
 const b=advance(unwitnessed,demand,'h','b','B'),a=advance(b,demand,'h','b','A');
 assert.notEqual(b,unwitnessed);assert.notEqual(a,unwitnessed);
});
test('new demand cannot borrow preceding resource token; current first-query failure stays owned',()=>{
 const prior=advance(null,{id:1,resources:['workspaceExplorer']},'h','b','workspace-A');
 const demand={id:2,resources:['sidebarSearch']},first=advance(prior,demand,'h','b',null);
 assert.notEqual(first,prior);assert.equal(advance(first,demand,'h','b','search-A'),first);
});
test('only validated first-source binding may fill unknown identity on an unwitnessed token',()=>{
 const demand={id:1,resources:['sidebarSearch']},first=advance(null,demand,undefined,undefined,null);
 assert.notEqual(advance(first,demand,'h','b','A'),first);
 assert.equal(advance(first,demand,'h','b','A',true),first);
 assert.notEqual(advance(first,demand,'replacement','b','A',true),first);
 assert.equal(advance(null,{id:1,resources:[]},'h','b',null),null);
});
for(const resource of ['sidebarSearch','workspaceExplorer'])for(const seed of [false,true])for(const transition of ['A-B','A-activity'])
test(`first-demand query-error ${resource} seed=${seed} ${transition}`,async()=>{
 const prior={fetch:globalThis.fetch,document:globalThis.document,window:globalThis.window},calls=[];
 globalThis.document=Object.assign(new EventTarget(),{hidden:false,documentElement:{setAttribute(){}}});globalThis.window=new EventTarget();
 globalThis.fetch=(path,options={})=>path.startsWith('/api/actions')?Promise.resolve(new Response('{}')):new Promise((resolve,reject)=>{calls.push({path,options,resolve,reject});options.signal?.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true})});
 const query=filter=>({navRecentView:{navFilter:filter},navWorkspaceFilter:filter});
 let input={revision:1,shellBootstrapKey:'b',client:{hostInstanceId:'h'},selectedSessionId:'c0',selectedWorkspaceId:'w',sessions:[],
  view:{navPinned:false,navExpanded:false,workSurface:resource==='workspaceExplorer'?'chats':'chat',...query('A')}},current,root;
 const instance={id:'chats',package:'builtin.chats',slot:'navigation'};
 function Probe({state}){current=useShell(state,async()=>({accepted:true}),'client',state);return null}
 const render=async next=>{input=next;await act(async()=>{if(root)root.update(React.createElement(Probe,{state:input}));else root=create(React.createElement(Probe,{state:input}))})};
 const demandFor=index=>{
  const call=calls[index];if(call.options.method==='POST')return JSON.parse(call.options.body);
  const url=new URL(call.path,'http://literal');return{clientId:'client',demandId:Number(url.searchParams.get('demandId')),scope:JSON.parse(url.searchParams.get('scope')),resources:JSON.parse(url.searchParams.get('navigationResources'))};
 };
 const envelope=(index,revision,filter,context=true,activity=false)=>{
  const demand=demandFor(index),resources={};
  if(context)resources.context={revision,value:{view:{...input.view,...query(filter)},selectedSessionId:'c0',selectedWorkspaceId:'w',workspaces:[],library:{bounded:true},sidebarNavigation:{recentView:{}}}};
  for(const name of demand.resources)resources[name]={revision,value:name==='sidebarSearch'?{sidebarNavigation:{search:{items:[],scope:{filter},total:0,activityCounts:activity?{working:5}:{}}}}:{[name]:{rows:[],filter,page:1,pages:1}}};
  return{hostInstanceId:'h',clientId:'client',bootstrapKey:'b',demandId:demand.demandId,scope:demand.scope,instances:{chats:{generation:1,stateRevision:revision,pending:{},resources}}};
 };
 try{
  await render(input);assert.equal(calls.length,1);
  await act(async()=>calls[0].resolve(new Response(JSON.stringify({clientId:'client',hostInstanceId:'h',shellBootstrapKey:'b',revision:1,resolvedInstances:[instance],effectiveComposition:{instances:[instance]},instanceGenerations:{chats:1},shellResources:envelope(0,1,'A',seed)}))));
  await render({...input,revision:2,shellResources:undefined,view:{...input.view,workSurface:resource==='sidebarSearch'?'chats':'workspaces'}});
  assert.equal(calls.length,2,'Exactly one first resource-demand HTTP read');
  // This is the FIRST accepted query witness for the new demand while its HTTP
  // job remains held, not the pre-established-A setup of earlier regressions.
  await render({...input,revision:3,shellResources:envelope(1,3,'A')});
  await render({...input,revision:4,shellResources:envelope(1,4,transition==='A-B'?'B':'A',true,transition==='A-activity')});
  await act(async()=>calls[1].resolve(new Response(JSON.stringify({error:'Literal first-demand current failure'}),{status:409})));
  assert.equal(current.error,transition==='A-activity'?'Literal first-demand current failure':'');
  assert.equal(calls.length,2,'No extra demand/coalescing/retry request');
 }finally{if(root)await act(async()=>root.unmount());Object.assign(globalThis,prior)}
});
for(const resource of ['sidebarSearch','workspaceExplorer'])
test(`validated initial source binding preserves current HTTP error ${resource}`,async()=>{
 const prior={fetch:globalThis.fetch,document:globalThis.document,window:globalThis.window},calls=[];
 globalThis.document=Object.assign(new EventTarget(),{hidden:false,documentElement:{setAttribute(){}}});globalThis.window=new EventTarget();
 globalThis.fetch=(path,options={})=>path.startsWith('/api/actions')?Promise.resolve(new Response('{}')):new Promise((resolve,reject)=>calls.push({path,options,resolve,reject}));
 let input={revision:1,selectedSessionId:'c0',selectedWorkspaceId:'w',sessions:[],
  view:{navPinned:false,navExpanded:false,workSurface:resource==='sidebarSearch'?'chats':'workspaces',navRecentView:{navFilter:'A'},navWorkspaceFilter:'A'}},root,current;
 const instance={id:'chats',package:'builtin.chats',slot:'navigation'};
 function Probe({state}){current=useShell(state,async()=>({accepted:true}),'client',state);return null}
 const render=async next=>{input=next;await act(async()=>{if(root)root.update(React.createElement(Probe,{state:input}));else root=create(React.createElement(Probe,{state:input}))})};
 const envelope=revision=>{
  const call=calls[0],url=new URL(call.path,'http://literal'),resources={context:{revision,value:{view:input.view,selectedSessionId:'c0',selectedWorkspaceId:'w',workspaces:[],library:{bounded:true},sidebarNavigation:{recentView:{}}}}};
  for(const name of JSON.parse(url.searchParams.get('navigationResources')))resources[name]={revision,value:name==='sidebarSearch'?{sidebarNavigation:{search:{items:[],total:0,scope:{filter:'A'}}}}:{[name]:{rows:[],filter:'A',page:1,pages:1}}};
  return{hostInstanceId:'h',clientId:'client',bootstrapKey:'b',demandId:Number(url.searchParams.get('demandId')),scope:JSON.parse(url.searchParams.get('scope')),instances:{chats:{generation:1,stateRevision:revision,pending:{},resources}}};
 };
 try{
  await render(input);await act(async()=>calls[0].resolve(new Response(JSON.stringify({clientId:'client',hostInstanceId:'h',shellBootstrapKey:'b',revision:1,resolvedInstances:[instance],effectiveComposition:{instances:[instance]},instanceGenerations:{chats:1},shellResources:envelope(1)}))));
  let request;await act(async()=>{request=current.refresh('manual')});assert.equal(calls.length,2);
  // The accepted source becomes authoritative after the job captured undefined
  // root fields. Its already-validated query-owner source remains the witness.
  await render({...input,revision:2,client:{hostInstanceId:'h'},shellBootstrapKey:'b',shellResources:envelope(2)});
  await act(async()=>{calls[1].resolve(new Response(JSON.stringify({error:'Literal initially unknown-source current failure'}),{status:409}));await request});
  assert.equal(current.error,'Literal initially unknown-source current failure');assert.equal(calls.length,2);
 }finally{if(root)await act(async()=>root.unmount());Object.assign(globalThis,prior)}
});
