// U01/U02 finite production-component fixtures. All action producers are inert.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {WorkspaceRow,WorkspaceExplorer}=await vite.ssrLoadModule('/src/workspace-explorer.jsx');
const {WorkspaceForm,WorkspacePicker}=await vite.ssrLoadModule('/src/workspace-setup.jsx');
const {WorkspaceResources}=await vite.ssrLoadModule('/src/workspace-resource-inventory.jsx');
const {WorkspaceFiles}=await vite.ssrLoadModule('/src/work-shell.jsx');
const {WorkspaceAwareness}=await vite.ssrLoadModule('/src/workspace-awareness.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const savedWindow=globalThis.window,savedDocument=globalThis.document,savedStorage=globalThis.sessionStorage;
globalThis.window={addEventListener(){},removeEventListener(){}};
globalThis.document={addEventListener(){},removeEventListener(){},getElementById(){return null},activeElement:null};
const storage=new Map();globalThis.sessionStorage={getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
test.after(()=>{globalThis.window=savedWindow;globalThis.document=savedDocument;globalThis.sessionStorage=savedStorage;return vite.close()});
test.beforeEach(()=>storage.clear());
const ok=result=>({accepted:true,result});
const text=node=>typeof node==='string'?node:(node?.children||[]).map(text).join('');
const button=(root,label)=>root.root.findAllByType('button').find(node=>text(node)===label);
const click=(root,label)=>act(async()=>{const node=button(root,label);assert.ok(node,label);assert.ok(!node.props.disabled,label+' enabled');await node.props.onClick()});
const clean=root=>act(async()=>root.unmount());
const workspace={id:'w',name:'Synthetic workspace',path:'/synthetic/project',available:true};
const starter={id:'blank',name:'Blank',repositories:[],description:'',rootGit:false};
const state={view:{},workspaces:[workspace],workspaceStarters:{items:[starter],bundles:[]}};
const formEvent={preventDefault(){}};

for(const [value,expected] of [[undefined,'Chat count unavailable'],[null,'Chat count unavailable'],[0,'0 chats'],[1,'1 chat'],[42,'42 chats']])test(`U01.count.workspace.${String(value)}`,()=>{
 const html=renderToStaticMarkup(React.createElement(WorkspaceRow,{row:{workspaceId:'w',path:workspace.path,name:'Project',chatCount:value},state,now:0,landing:true}));
 assert.ok(html.includes(expected),expected);if(value==null)assert.doesNotMatch(html,/0 chats/);
});
for(const [value,expected] of [[undefined,'Workspace count unavailable'],[null,'Workspace count unavailable'],[0,'0 workspaces'],[1,'1 workspace']])test(`U01.count.folder.${String(value)}`,()=>{
 const html=renderToStaticMarkup(React.createElement(WorkspaceRow,{row:{path:'/synthetic',name:'Folder',descendantWorkspaceCount:value},state,now:0,landing:true}));assert.ok(html.includes(expected),expected);
});

test('U02.resources.initial-read explains how to retry without implying a previous list',async()=>{
 let resolve,root,calls=[];
 const dispatch=async(...args)=>{calls.push(args);return calls.length===1?new Promise(done=>resolve=done):ok({resources:[]})};
 await act(async()=>{root=create(React.createElement(WorkspaceResources,{state,workspaceId:'w',act:dispatch}))});
 try{
  assert.match(text(root.toJSON()),/Loading resource records/);assert.doesNotMatch(text(root.toJSON()),/No external resources/);
  await act(async()=>resolve({accepted:false,error:'This workspace is no longer registered.'}));
  assert.equal(text(root.root.findByProps({role:'alert'})),'Could not load external resource records. This workspace is no longer registered. Select “Refresh resource records” to try again.');
  assert.doesNotMatch(text(root.toJSON()),/No external resources/);
  await click(root,'Refresh resource records');assert.match(text(root.toJSON()),/No external resources recorded/);
  assert.equal(root.root.findAllByProps({role:'alert'}).length,0);
  assert.deepEqual(calls,Array(2).fill(['workspace.resources.list',{workspaceId:'w'},{propagateError:true}]));
 }finally{await clean(root)}
});
test('U02.resources refresh keeps private edits and retained rows after read failure',async()=>{
 let root,n=0;const calls=[],dispatch=async(name,args)=>{calls.push(name);if(++n>1)throw Object.assign(Error('Could not open /internal/fixture.json'),{status:409});return ok({resources:[{id:'r',kind:'preview',resourceId:'inert',owner:'test',status:'active'}]})};
 await act(async()=>{root=create(React.createElement(WorkspaceResources,{state,workspaceId:'w',act:dispatch}))});
 try{await click(root,'Record resource');await act(async()=>root.root.findAllByType('input')[1].props.onChange({target:{value:'private draft'}}));await click(root,'Refresh resource records');
  assert.equal(text(root.root.findByProps({role:'alert'})),'Could not refresh external resource records. Showing the last loaded records. Select “Refresh resource records” to try again.');
  assert.doesNotMatch(text(root.toJSON()),/\/internal\//);assert.match(text(root.toJSON()),/preview/);assert.equal(root.root.findAllByType('input')[1].props.value,'private draft');assert.deepEqual(calls,['workspace.resources.list','workspace.resources.list'])}finally{await clean(root)}
});
test('U02.resources refresh failure distinguishes a previously empty list',async()=>{
 let root,reads=0;
 const dispatch=async()=>++reads===1?ok({resources:[]}):{accepted:false};
 await act(async()=>{root=create(React.createElement(WorkspaceResources,{state,workspaceId:'w',act:dispatch}))});
 try{await click(root,'Refresh resource records');
  assert.equal(text(root.root.findByProps({role:'alert'})),'Could not refresh external resource records. The last loaded list was empty. Select “Refresh resource records” to try again.');
  assert.doesNotMatch(text(root.toJSON()),/No external resources recorded/);
 }finally{await clean(root)}
});
test('U02.resources cancellation stays available during a read-only refresh',async()=>{
 let root,resolve,n=0;const dispatch=async()=>++n===1?ok({resources:[]}):new Promise(done=>resolve=done);
 await act(async()=>{root=create(React.createElement(WorkspaceResources,{state,workspaceId:'w',act:dispatch}))});
 try{await click(root,'Record resource');await act(async()=>root.root.findAllByType('input')[0].props.onChange({target:{value:'private'}}));await act(async()=>{button(root,'Refresh resource records').props.onClick()});await click(root,'Cancel resource');assert.equal(root.root.findAllByType('input').length,0);await act(async()=>resolve(ok({resources:[]})));assert.ok(button(root,'Record resource'))}finally{await clean(root)}
});

for(const disposition of ['create','open','attach','collision'])test(`U02.create.${disposition}`,async()=>{
 const calls=[],done=[];let root;
 const dispatch=async(name,args)=>{calls.push([name,args]);return ok(name==='workspace.starters.list'?state.workspaceStarters:name==='workspace.prepare'?{disposition,planId:'p',path:'/synthetic/new'}:{path:'/synthetic/new'})};
 await act(async()=>{root=create(React.createElement(WorkspaceForm,{state,act:dispatch,onDone:value=>done.push(value)}))});
 try{
  const field=root.root.findAllByType('input').find(node=>node.props.maxLength===200);await act(async()=>field.props.onChange({target:{value:'New project'}}));
  await act(async()=>root.root.findByType('form').props.onSubmit(formEvent));
  assert.deepEqual(calls[1],['workspace.prepare',{name:'New project',starterId:'blank'}]);
  if(disposition==='create'){assert.deepEqual(calls[2],['workspace.create',{planId:'p',fromDraft:false}]);assert.equal(done.length,1)}
  else if(['open','attach'].includes(disposition)){assert.equal(done.length,0);await click(root,disposition==='open'?'Open workspace':'Use folder');assert.deepEqual(calls[2],['workspace.add',{path:'/synthetic/new',fromDraft:false}])}
  else {assert.match(text(root.toJSON()),/A file already uses this name/);assert.equal(calls.length,2)}
 }finally{await clean(root)}
});
for(const phase of ['prepare','create','attach'])test(`U02.create.${phase}-failure retains input without automatic retry`,async()=>{
 let root;const calls=[],dispatch=async(name,args)=>{calls.push(name);if(name==='workspace.starters.list')return ok(state.workspaceStarters);if(name==='workspace.prepare'&&phase!=='prepare')return ok({disposition:'create',planId:'p'});throw Error('Synthetic '+phase+' unavailable')};
 await act(async()=>{root=create(React.createElement(WorkspaceForm,{state,act:dispatch,mode:phase==='attach'?'attach':'create'}))});
 try{const input=root.root.findAllByType('input')[0];await act(async()=>input.props.onChange({target:{value:'Kept private input'}}));await act(async()=>root.root.findByType('form').props.onSubmit(formEvent));assert.match(text(root.toJSON()),new RegExp('Synthetic '+phase));assert.equal(root.root.findAllByType('input')[0].props.value,'Kept private input');assert.equal(calls.filter(name=>name==='workspace.'+phase).length,phase==='attach'?0:1);assert.equal(calls.filter(name=>name==='workspace.add').length,phase==='attach'?1:0)}finally{await clean(root)}
});

test('U02.picker pages 40 rows, stable duplicate names, refusal/retry and query resets offset',async()=>{
 let root,n=0;const calls=[],dispatch=async(name,args)=>{calls.push([name,args]);if(++n===2)return {accepted:false,error:'Page refused'};return ok({items:Array.from({length:40},(_,i)=>({id:'w'+(args.offset+i),name:'Same name',path:'/synthetic/'+(args.offset+i)})),nextOffset:args.offset===0?40:null,total:80})};
 await act(async()=>{root=create(React.createElement(WorkspacePicker,{state,setup:{},act:dispatch,onChange:async()=>{}}))});
 await act(async()=>new Promise(done=>setTimeout(done,10)));
 try{
  assert.equal(root.root.findAllByProps({className:'a-picker-choice'}).length,41);await click(root,'Next');await act(async()=>new Promise(done=>setTimeout(done,5)));assert.match(text(root.toJSON()),/Page refused/);await click(root,'Try again');await act(async()=>new Promise(done=>setTimeout(done,5)));
  assert.equal(calls.at(-1)[1].offset,40);assert.ok(root.root.findByProps({'aria-label':'Same name · /synthetic/79'}));
  await act(async()=>root.root.findByProps({'aria-label':'Find a workspace'}).props.onChange({target:{value:'match*'}}));await act(async()=>new Promise(done=>setTimeout(done,175)));assert.deepEqual(calls.at(-1),['workspace.list',{query:'match*',offset:0,limit:40}]);
 }finally{await clean(root)}
});

test('U01.explorer deep ancestor, root, archive and pagination preserve exact view-only patches',async()=>{
 let root;const calls=[],explorer={mode:'folders',rows:[],breadcrumbs:Array.from({length:6},(_,i)=>({name:'same',path:'/synthetic/'+i})),page:2,pages:3,parentPath:'/synthetic',totalWorkspaces:60};
 await act(async()=>{root=create(React.createElement(WorkspaceExplorer,{state:{...state,view:{navWorkspaceAncestorsOpen:true},workspaceExplorer:explorer},act:async(...args)=>{calls.push(args);return ok({})}}))});
 try{assert.equal(root.root.findAllByProps({'aria-label':'Show ancestor folders'})[0].props['aria-expanded'],true);await act(async()=>root.root.findByProps({'aria-label':'Browse /synthetic/0'}).props.onClick());assert.deepEqual(calls.at(-1),['view.update',{patch:{navWorkspacePath:'/synthetic/0',navWorkspaceFilter:'',navWorkspacePage:1,navWorkspaceAncestorsOpen:false,navWorkspaceMode:'folders'}}]);await act(async()=>root.root.findByProps({'aria-label':'Show more workspace folders'}).props.onClick());assert.equal(calls.at(-1)[1].patch.navWorkspacePage,3);await clean(root);root=null}finally{if(root)await clean(root)}
});

test('U02.files300 and stale Canvas reply never open a newly selected chat or replace its notices',async()=>{
 const calls=[];let root,resolve;
 const listing={controlId:'workspace-files-w',path:workspace.path,truncated:true,entries:Array.from({length:300},(_,i)=>({name:'file-'+i,path:workspace.path+'/file-'+i,directory:false}))};
 const initial={...state,selectedSessionId:'one',selectedWorkspaceId:'w',locationListing:listing,sessions:[{id:'one',title:'Same',workspace:workspace.path},{id:'two',title:'Same',workspace:workspace.path}]};
 const dispatch=async(name,args)=>{calls.push([name,args]);return name==='canvas.openFile'?new Promise(done=>resolve=done):ok({})};
 await act(async()=>{root=create(React.createElement(WorkspaceFiles,{workspace,state:initial,act:dispatch}))});
 try{
  assert.equal(root.root.findAllByProps({'data-action':'canvas.openFile'}).length,300);assert.match(text(root.toJSON()),/first 300 entries/);assert.match(text(root.toJSON()),/Same.*one/);
  await act(async()=>{root.root.findAllByProps({'data-action':'canvas.openFile'})[0].props.onClick()});
  await act(async()=>root.update(React.createElement(WorkspaceFiles,{workspace,state:{...initial,selectedSessionId:'two'},act:dispatch})));
  await act(async()=>resolve({accepted:false,error:'OLD CANVAS REFUSAL'}));assert.doesNotMatch(text(root.toJSON()),/OLD CANVAS REFUSAL/);assert.deepEqual(calls.filter(([name])=>name==='canvas.openFile'),[['canvas.openFile',{sessionId:'one',workspace:workspace.path,path:workspace.path+'/file-0',showConversation:true}]]);
 }finally{await clean(root)}
});

test('U02.awareness stale declaration keeps exact draft and revisions; explicit discard adopts latest',async()=>{
 let root,refreshes=0;const calls=[],intent={status:'available',revision:3,paths:[],pathCount:0},context={writeIntent:{...intent,sessionId:'own'},awareness:{own:{sessionId:'own',executionRevision:7,executionDirectory:'/synthetic',intent},peers:[],totalActivePeers:0}};
 const dispatch=async(name,args,meta)=>{calls.push([name,args,meta]);return ok({outcome:'stale',detail:'Placement changed; review before saving'})};
 await act(async()=>{root=create(React.createElement(WorkspaceAwareness,{sessionId:'own',context,dispatch,refresh:async()=>refreshes++}))});
 try{await act(async()=>root.root.findByType('textarea').props.onChange({target:{value:'notes/\nplan.txt'}}));await act(async()=>root.root.findByType('form').props.onSubmit(formEvent));assert.equal(root.root.findByType('textarea').props.value,'notes/\nplan.txt');assert.equal(calls[0][1].expectedRevision,3);assert.equal(calls[0][1].expectedExecutionRevision,7);assert.deepEqual(calls[0][1].paths,[{path:'notes/',kind:'directory'},{path:'plan.txt',kind:'file'}]);assert.equal(refreshes,1);await click(root,'Discard draft and use latest');assert.equal(root.root.findByType('textarea').props.value,'')}finally{await clean(root)}
});
