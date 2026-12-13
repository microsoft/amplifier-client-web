// Finite U01/U02 options, all producers inert and local to this test process.
import test from 'node:test';import assert from 'node:assert/strict';import React,{act} from 'react';import {create} from 'react-test-renderer';import {createServer} from 'vite';import {chatPage} from '../src/chat-navigation.js';
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {PathField,CreateFolder}=await vite.ssrLoadModule('/src/settings-ui.jsx');
const {WorkspaceResources}=await vite.ssrLoadModule('/src/workspace-resource-inventory.jsx');
const {WorkspaceAwareness}=await vite.ssrLoadModule('/src/workspace-awareness.jsx');
const {WorkspaceSettings}=await vite.ssrLoadModule('/src/workspace-setup.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;const saved={window:globalThis.window,document:globalThis.document,sessionStorage:globalThis.sessionStorage};
globalThis.window={addEventListener(){},removeEventListener(){}};globalThis.document={addEventListener(){},removeEventListener(){}};globalThis.sessionStorage={getItem:()=>null,setItem(){},removeItem(){}};
test.after(()=>{Object.assign(globalThis,saved);return vite.close()});
const ok=result=>({accepted:true,result}),workspace={id:'w',name:'Synthetic',path:'/synthetic',available:true};
const text=node=>typeof node==='string'?node:(Array.isArray(node)?node:node?.children||[]).map(text).join('');
const button=(root,label)=>root.root.findAllByType('button').find(row=>text(row)===label),click=(root,label)=>act(async()=>{const b=button(root,label);assert.ok(b,label);assert.ok(!b.props.disabled);await b.props.onClick()}),clean=root=>act(async()=>root.unmount());
const base={view:{navChatScope:'all',navAge:'all',navShowAgentCreated:true},workspaces:[workspace],sessions:Array.from({length:125},(_,i)=>({id:'c'+i,title:'Report '+String(i).padStart(3,'0'),description:i%2?'Quarter report':'Private plan',workspaceId:'w',location:{kind:'workspace'},createdAt:i,navigationActivityAt:i,sessionKind:'root',agentCreated:i%3===0})),selectedWorkspaceId:'w',attention:{sessions:{}}};
for(const navSort of ['activity','created','name'])for(const navGroup of ['recent','workspace','status'])test('U01.options.sort-'+navSort+'.group-'+navGroup,()=>{
 const state={...base,view:{...base.view,navSort,navGroup}},page=chatPage(state,workspace,{section:'search'});assert.equal(page.total,125);assert.equal(page.items.length,40);assert.equal(page.pages,4);assert.equal(page.scope.group,navGroup);assert.equal(page.items[0].id,navSort==='name'?(navGroup==='recent'?'c1':'c0'):'c124');assert.ok(page.items.every(row=>typeof row.group.title==='string'));
});
for(const [filter,total] of [['Report 00?',10],['*Quarter*',62],['*no-such-match*',0],['',125]])test('U01.options.wildcard.'+filter,()=>{const page=chatPage({...base,view:{...base.view,navFilter:filter}},workspace,{section:'search'});assert.equal(page.total,total)});
for(const navArchive of ['active','archived','all'])test('U01.options.archive.'+navArchive,()=>{const page=chatPage({...base,view:{...base.view,navArchive},conversationOrganization:{archived:{c0:1,c2:1}}},workspace,{section:'search'});assert.equal(page.total,navArchive==='active'?123:navArchive==='archived'?2:125)});
test('U01.options.agent-created is Recent-only and bounded unavailable is not a guessed zero',()=>{
 assert.equal(chatPage({...base,view:{...base.view,navShowAgentCreated:false}},workspace,{section:'recent'}).total,83);
 assert.equal(chatPage({...base,view:{...base.view,navShowAgentCreated:true}},workspace,{section:'recent'}).total,125);
 const page=chatPage({...base,library:{bounded:true},navigationResourcePending:{sidebarRecent:{status:'retry'}}},workspace,{section:'recent'});
 assert.equal(page.unavailable,true);assert.equal(page.pending,false);assert.deepEqual(page.items,[]);
});
for(const state of ['ready','error'])test('U02.folder.create.'+state+' exact operation binding',async()=>{
 let root;const calls=[],created=[],props={id:'folder',parent:'/synthetic',act:async(...args)=>{calls.push(args);return {accepted:true,operationId:'exact-op'}},onCreated:path=>created.push(path)};
 await act(async()=>{root=create(React.createElement(CreateFolder,props))});
 try{await click(root,'New folder');await act(async()=>root.root.findByType('input').props.onChange({target:{value:'child'}}));await click(root,'Create folder');assert.deepEqual(calls,[['locations.create',{controlId:'folder',path:'/synthetic',name:'child'}]]);await act(async()=>root.update(React.createElement(CreateFolder,{...props,status:{commandId:'other-op',phase:state},listing:{createdBy:'other-op',path:'/synthetic/other'}})));assert.deepEqual(created,[]);await act(async()=>root.update(React.createElement(CreateFolder,{...props,status:{commandId:'exact-op',phase:state,error:'Synthetic denied'},listing:{createdBy:'exact-op',path:'/synthetic/child'}})));if(state==='ready')assert.deepEqual(created,['/synthetic/child']);else {assert.match(text(root.toJSON()),/Synthetic denied/);assert.equal(root.root.findByType('input').props.value,'child')}}finally{await clean(root)}
});
test('U02.folder.read refusal and empty listing never create a folder',async()=>{
 let root;const calls=[],state={view:{locationPicker:{controlId:'folder',path:'/synthetic'}},locationListing:{controlId:'folder',path:'/synthetic',entries:[],truncated:false},actionStatus:{'locations.list':{phase:'error',error:'Permission denied',target:{controlId:'folder'}}}};
 await act(async()=>{root=create(React.createElement(PathField,{id:'folder',value:'',onChange:()=>{},state,directory:true,act:async(...args)=>{calls.push(args);return {accepted:false}}}))});
 try{assert.match(text(root.toJSON()),/Permission denied/);assert.ok(button(root,'New folder'));await click(root,'Browse');assert.match(text(root.toJSON()),/Could not load locations/);assert.equal(calls.filter(([name])=>name==='locations.create').length,0)}finally{await clean(root)}
});
for(const status of ['active','observed_absent','reaped'])test('U02.resources.observation.'+status+' carries exact revision and evidence without cleanup',async()=>{
 let root;const calls=[],resource={id:'inert-record',revision:7,kind:'preview',resourceId:'not-a-real-resource',owner:'test',status:'active'},dispatch=async(name,args)=>{calls.push([name,args]);return ok(name==='workspace.resources.list'?{resources:[resource]}:{})};
 await act(async()=>{root=create(React.createElement(WorkspaceResources,{workspaceId:'w',state:{workspaces:[workspace]},act:dispatch}))});
 try{await click(root,'Record observation');await act(async()=>root.root.findAllByType('select')[0].props.onChange({target:{value:status}}));await act(async()=>root.root.findByType('textarea').props.onChange({target:{value:'Synthetic observation only'}}));await act(async()=>root.root.findByType('form').props.onSubmit({preventDefault(){}}));assert.deepEqual(calls[1],['workspace.resources.update',{workspaceId:'w',id:'inert-record',expectedRevision:7,status,evidence:'Synthetic observation only'}]);assert.deepEqual(calls.map(([name])=>name),['workspace.resources.list','workspace.resources.update','workspace.resources.list'])}finally{await clean(root)}
});
test('U02.resources stale refusal keeps evidence and exact observation target',async()=>{
 let root;const calls=[],resource={id:'r',revision:2,kind:'test',resourceId:'inert',owner:'test',status:'active'},dispatch=async(name,args)=>{calls.push([name,args]);return name==='workspace.resources.list'?ok({resources:[resource]}):{accepted:false,error:'Revision changed'}};
 await act(async()=>{root=create(React.createElement(WorkspaceResources,{workspaceId:'w',state:{workspaces:[workspace]},act:dispatch}))});
 try{await click(root,'Record observation');await act(async()=>root.root.findByType('textarea').props.onChange({target:{value:'Kept private evidence'}}));await act(async()=>root.root.findByType('form').props.onSubmit({preventDefault(){}}));
  assert.equal(text(root.root.findByProps({role:'alert'})),'Revision changed');assert.equal(root.root.findByType('textarea').props.value,'Kept private evidence');
  assert.deepEqual(calls.map(([name])=>name),['workspace.resources.list','workspace.resources.update']);
  await click(root,'Refresh resource records');
  assert.deepEqual(calls.map(([name])=>name),['workspace.resources.list','workspace.resources.update','workspace.resources.list']);
  assert.equal(root.root.findByType('textarea').props.value,'Kept private evidence');
 }finally{await clean(root)}
});
test('U02.awareness peer pages/full declaration preserve passive read-only behavior',async()=>{
 let root;const calls=[],intent={status:'available',paths:[{path:'/synthetic/notes',kind:'file'}],pathCount:1,revision:1},peer={sessionId:'peer',title:'Independent',kind:'root',status:'working',executionDirectory:'/synthetic',sameExecutionDirectory:true,declaredOverlap:true,intent};const awareness={own:{sessionId:'own',executionRevision:0,executionDirectory:'/synthetic',intent},peers:[peer],truncated:true,nextOffset:1,totalActivePeers:2};
 const dispatch=async(name,args)=>{calls.push([name,args]);return ok(name==='coordination.intent.read'?{sessionId:'peer',paths:[{resolvedPath:'/synthetic/notes',kind:'file'}]}:{...awareness,peers:[],truncated:false,nextOffset:null})};
 await act(async()=>{root=create(React.createElement(WorkspaceAwareness,{sessionId:'own',context:{awareness,writeIntent:{...intent,sessionId:'own'}},dispatch,refresh:async()=>{}}))});
 try{assert.match(text(root.toJSON()),/Declared files overlap/);await click(root,'View full declaration');assert.match(text(root.toJSON()),/Shared file declaration/);await click(root,'More active chats');assert.deepEqual(calls,[['coordination.intent.read',{sessionId:'peer'}],['coordination.awareness',{sessionId:'own',offset:1}]]);await click(root,'Previous active chats');assert.equal(calls.at(-1)[1].offset,0)}finally{await clean(root)}
});
test('U02.awareness successful declaration retry clears its refusal and retains the unsaved local draft',async()=>{
 let root,release,reads=0;const calls=[];
 const intent={status:'available',paths:[{path:'/synthetic/notes',kind:'file'}],pathCount:1,revision:1};
 const peer={sessionId:'peer',title:'Synthetic peer',kind:'root',status:'working',
  executionDirectory:'/synthetic',sameExecutionDirectory:true,intent};
 const awareness={own:{sessionId:'own',executionRevision:0,executionDirectory:'/synthetic',intent},
  peers:[peer],truncated:false,nextOffset:null,totalActivePeers:1};
 const dispatch=async(name,args)=>{
  calls.push([name,args]);assert.equal(name,'coordination.intent.read');
  if(++reads===1)throw Error('Synthetic prior declaration read refused');
  return new Promise(resolve=>{release=()=>resolve(ok({sessionId:'peer',
   paths:[{resolvedPath:'/synthetic/notes',kind:'file'}]}));});
 };
 await act(async()=>{root=create(React.createElement(WorkspaceAwareness,{
  sessionId:'own',context:{awareness,writeIntent:{...intent,sessionId:'own'}},
  dispatch,refresh:async()=>{throw Error('Passive inspect must not refresh or save');}}))});
 try{
  await act(async()=>root.root.findByType('textarea').props.onChange({target:{value:'unsaved-synthetic-plan/'}}));
  await click(root,'View full declaration');
  assert.match(text(root.toJSON()),/Synthetic prior declaration read refused/);
  let pending;await act(async()=>{pending=button(root,'View full declaration').props.onClick();});
  assert.equal(typeof release,'function','The successful retry must be genuinely pending first');
  assert.equal(root.root.findByType('textarea').props.value,'unsaved-synthetic-plan/');
  await act(async()=>{release();await pending;});
  assert.equal(root.root.findAllByProps({'aria-label':'Shared file declaration'}).length,1);
  assert.equal(root.root.findByType('textarea').props.value,'unsaved-synthetic-plan/');
  assert.deepEqual(calls,[['coordination.intent.read',{sessionId:'peer'}],['coordination.intent.read',{sessionId:'peer'}]]);
  assert.equal(root.root.findAllByProps({role:'alert'}).length,0,
   'A successful retry must not leave its previous refusal visible');
 }finally{await clean(root)}
});
test('U02.awareness late or unmatched declaration reads do not hide a newer failure, and retry preserves save errors',async()=>{
 let root;const pending=[];
 const intent={status:'available',paths:[{path:'/synthetic/notes',kind:'file'}],pathCount:1,revision:1};
 const peer={sessionId:'peer',title:'Synthetic peer',kind:'root',status:'working',
  executionDirectory:'/synthetic',sameExecutionDirectory:true,intent};
 const awareness={own:{sessionId:'own',executionRevision:0,executionDirectory:'/synthetic',intent},
  peers:[peer],truncated:false,nextOffset:null,totalActivePeers:1};
 const declaration=(sessionId='peer')=>ok({sessionId,paths:[{resolvedPath:'/synthetic/notes',kind:'file'}]});
 const dispatch=async(name,args)=>{
  if(name==='coordination.intent')throw Error('Synthetic save failed');
  assert.equal(name,'coordination.intent.read');assert.deepEqual(args,{sessionId:'peer'});
  return new Promise((resolve,reject)=>pending.push({resolve,reject}));
 };
 await act(async()=>{root=create(React.createElement(WorkspaceAwareness,{
  sessionId:'own',context:{awareness,writeIntent:{...intent,sessionId:'own'}},dispatch,
  refresh:async()=>{throw Error('Unexpected refresh');}}))});
 const begin=async()=>{await act(async()=>{button(root,'View full declaration').props.onClick();});return pending.at(-1)};
 const alerts=()=>root.root.findAllByProps({role:'alert'}).map(text);
 const detail=()=>root.root.findAllByProps({'aria-label':'Shared file declaration'}).length;
 try{
  await act(async()=>root.root.findByType('textarea').props.onChange({target:{value:'unsaved-synthetic-plan/'}}));
  await act(async()=>root.root.findByType('form').props.onSubmit({preventDefault(){}}));
  const old=await begin(),latest=await begin();
  await act(async()=>latest.reject(Error('Synthetic newer refusal')));
  await act(async()=>old.resolve(declaration()));
  assert.deepEqual(alerts(),['Synthetic save failed','Synthetic newer refusal']);assert.equal(detail(),0);
  const wrong=await begin();await act(async()=>wrong.resolve(declaration('other')));
  assert.deepEqual(alerts(),['Synthetic save failed','The declaration could not be read. Try again.']);assert.equal(detail(),0);
  const retry=await begin();await act(async()=>retry.resolve(declaration()));
  assert.deepEqual(alerts(),['Synthetic save failed']);assert.equal(detail(),1);
  assert.equal(root.root.findByType('textarea').props.value,'unsaved-synthetic-plan/');
 }finally{await clean(root)}
});
test('U02.settings.workspaces failed default-root save keeps private draft and Manage starters destination',async()=>{
 let root;const calls=[],destinations=[];await act(async()=>{root=create(React.createElement(WorkspaceSettings,{state:{view:{},settings:{workspaces:{defaultRoot:'/synthetic'}}},act:async()=>ok({}),dispatch:async(name,args)=>{calls.push([name,args]);return {accepted:false,error:'Synthetic path refused'}},navigate:page=>destinations.push(page)}))});
 try{await act(async()=>root.root.findAll(node=>node.type==='input'&&node.props.id==='default-workspace-root')[0].props.onChange({target:{value:'/not-a-real-folder'}}));await act(async()=>root.root.findByType('form').props.onSubmit({preventDefault(){}}));assert.equal(root.root.findAll(node=>node.type==='input'&&node.props.id==='default-workspace-root')[0].props.value,'/not-a-real-folder');assert.match(text(root.toJSON()),/Synthetic path refused/);await act(async()=>root.root.findByProps({'data-settings-destination':'workspace-starters'}).props.onClick());assert.deepEqual(destinations,['workspace-starters']);assert.deepEqual(calls,[['settings.update',{patch:{workspaces:{defaultRoot:'/not-a-real-folder'}}}]])}finally{await clean(root)}
});
