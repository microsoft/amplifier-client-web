import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {WorkspaceForm,WorkspacePicker,WorkspaceSettings}=await vite.ssrLoadModule('/src/workspace-setup.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>vite.close());
const text=node=>typeof node==='string'?node:(node?.children||[]).map(text).join('');
const accepted=result=>({accepted:true,result});
const state={workspaceDefaults:{root:'/synthetic'},workspaceStarters:{items:[{id:'blank',name:'Blank',repositories:[],rootGit:false}]}};
const button=(root,name)=>root.root.findAllByType('button').find(row=>text(row)===name);
const update=async(root,mode)=>act(async()=>root.root.findAllByType('input')[0].props.onChange({target:{value:mode==='create'?'Synthetic':'/synthetic/existing'}}));
const submit=root=>act(async()=>root.root.findByType('form').props.onSubmit({preventDefault(){}}));

test('Pinned workspaces location auto-saves as a browser view preference',async()=>{
 let root;const calls=[],current={...state,view:{navPinnedWorkspaceLocation:'pinned'}};
 const actSettings=async(...args)=>{calls.push(args);return accepted({})};
 await act(async()=>{root=create(React.createElement(WorkspaceSettings,{state:current,act:actSettings}))});
 try{
  const select=root.root.findByProps({'aria-label':'Pinned workspaces'}),sidebar=root.root.findByProps({'aria-label':'Workspace sidebar'});
  assert.equal(select.props.value,'pinned');
  assert.deepEqual(select.findAllByType('option').map(text),['In Pinned section','At the top of Workspaces']);
  assert.equal(sidebar.findAllByType('button').length,0,'The location choice has no separate Save button.');
  await act(async()=>select.props.onChange({target:{value:'workspaces'}}));
  assert.deepEqual(calls,[['view.update',{patch:{navPinnedWorkspaceLocation:'workspaces'}}]]);
  assert.equal(root.root.findByProps({role:'status'}).children.join(''),'Saved for this browser.');
 }finally{await act(async()=>root.unmount())}
});
for(const mode of ['create','attach'])test(mode+' lost ACK retains its literal identity and does not resubmit',async()=>{
 let root;const calls=[];
 const adapter=async(action,args)=>{
  calls.push({action,args});
  if(action==='workspace.starters.list')return accepted(state.workspaceStarters);
  if(action==='workspace.prepare')return accepted({disposition:'create',planId:'synthetic-plan-001',path:'/synthetic/new'});
  throw Object.assign(Error('Synthetic ACK lost'),{unconfirmed:true});
 };
 await act(async()=>{root=create(React.createElement(WorkspaceForm,{state,act:adapter,mode}))});
 try{
  await update(root,mode);await submit(root);
  assert.match(text(root.toJSON()),/not confirmed/);
  assert.match(text(root.toJSON()),mode==='create'?/synthetic-plan-001/:/\/synthetic\/existing/);
  assert.equal(button(root,mode==='create'?'Create workspace':'Use folder').props.disabled,true);
  await submit(root);assert.equal(calls.filter(row=>row.action===(mode==='create'?'workspace.create':'workspace.add')).length,1);
 }finally{await act(async()=>root.unmount())}
});
test('definite refusal permits an explicit corrected attempt without a new preparation',async()=>{
 let root,refused=true;const calls=[];
 const adapter=async(action,args)=>{
  calls.push({action,args});
  if(action==='workspace.starters.list')return accepted(state.workspaceStarters);
  if(action==='workspace.prepare')return accepted({disposition:'create',planId:'synthetic-plan-001',path:'/synthetic/new'});
  return refused?{accepted:false,status:403,error:'Synthetic forbidden'}:accepted({path:'/synthetic/new'});
 };
 await act(async()=>{root=create(React.createElement(WorkspaceForm,{state,act:adapter}))});
 try{
  await update(root,'create');await submit(root);
  assert.match(text(root.toJSON()),/Synthetic forbidden/);assert.doesNotMatch(text(root.toJSON()),/not confirmed/);
  assert.equal(button(root,'Create workspace').props.disabled,false);
  refused=false;await submit(root);
  assert.equal(calls.filter(row=>row.action==='workspace.prepare').length,1);
  assert.deepEqual(calls.filter(row=>row.action==='workspace.create').map(row=>row.args.planId),['synthetic-plan-001','synthetic-plan-001']);
 }finally{await act(async()=>root.unmount())}
});
test('pending reference suppresses repeated synthetic submit events',async()=>{
 let root,finish;const calls=[];
 const adapter=async(action,args)=>{
  calls.push({action,args});
  if(action==='workspace.starters.list')return accepted(state.workspaceStarters);
  if(action==='workspace.prepare')return accepted({disposition:'create',planId:'synthetic-plan-001',path:'/synthetic/new'});
  return new Promise(resolve=>{finish=resolve});
 };
 await act(async()=>{root=create(React.createElement(WorkspaceForm,{state,act:adapter}))});
 try{
  await update(root,'create');await act(async()=>{void root.root.findByType('form').props.onSubmit({preventDefault(){}})});
  await submit(root);assert.equal(calls.filter(row=>row.action==='workspace.create').length,1);
  await act(async()=>finish(accepted({path:'/synthetic/new'})));
 }finally{await act(async()=>root.unmount())}
});

for(const mode of ['create','attach'])for(const phase of ['pending','unconfirmed'])test(`copied-path edit stays with original ${mode} target while ${phase}`,async()=>{
 let root,finish;const calls=[];
 const adapter=async(action,args)=>{
  calls.push({action,args});
  if(action==='workspace.starters.list')return accepted(state.workspaceStarters);
  if(action==='workspace.prepare')return accepted({disposition:'create',planId:'literal-plan-A',path:'/literal/A'});
  if(phase==='unconfirmed')throw Object.assign(Error('Literal lost ACK'),{unconfirmed:true});
  return new Promise(resolve=>{finish=resolve});
 };
 await act(async()=>{root=create(React.createElement(WorkspaceForm,{state,act:adapter,mode}))});
 const path=()=>root.root.findAllByType('input').find(node=>node.props.id.endsWith(mode==='create'?'-root':'-folder'));
 try{
  if(mode==='create')await update(root,mode);
  await act(async()=>path().props.onChange({target:{value:'/literal/A'}}));
  await act(async()=>{void root.root.findByType('form').props.onSubmit({preventDefault(){}})});
  const before=text(root.toJSON());
  await act(async()=>root.root.findByProps({className:'a-path-field '}).props.onDrop({
   preventDefault(){},dataTransfer:{getData:type=>type==='text/plain'?'/literal/B':''},
  }));
  const observed=path().props.value,after=text(root.toJSON());
  if(finish)await act(async()=>finish(accepted({path:'/literal/A'})));
  assert.equal(observed,'/literal/A','Drop callback must not bypass the form-local request owner');
  if(phase==='unconfirmed'){
   assert.match(before,/not confirmed/);assert.match(after,/Literal lost ACK/);assert.match(after,/not confirmed/);
   await submit(root);
  }
  assert.equal(calls.filter(row=>row.action===(mode==='create'?'workspace.create':'workspace.add')).length,1);
 }finally{await act(async()=>root.unmount())}
});
for(const mode of ['create','attach'])test(`queued copied-path callback cannot edit ${mode} in the submit turn`,async()=>{
 let root,finish;const calls=[];
 const adapter=async(action,args)=>{
  calls.push({action,args});
  if(action==='workspace.starters.list')return accepted(state.workspaceStarters);
  return new Promise(resolve=>{finish=resolve});
 };
 await act(async()=>{root=create(React.createElement(WorkspaceForm,{state,act:adapter,mode}))});
 const path=()=>root.root.findAllByType('input').find(node=>node.props.id.endsWith(mode==='create'?'-root':'-folder'));
 try{
  if(mode==='create')await update(root,mode);
  await act(async()=>path().props.onChange({target:{value:'/literal/A'}}));
  const queued=root.root.findByProps({className:'a-path-field '}).props.onDrop;
  await act(async()=>{
   void root.root.findByType('form').props.onSubmit({preventDefault(){}});
   queued({preventDefault(){},dataTransfer:{getData:type=>type==='text/plain'?'/literal/B':''}});
  });
  const observed=path().props.value;
  // A definite refusal settles the original read/add without creating a workspace.
  await act(async()=>finish({accepted:false,status:403,error:'Literal refusal'}));
  assert.equal(observed,'/literal/A');
  assert.equal(calls.filter(row=>row.action===(mode==='create'?'workspace.prepare':'workspace.add')).length,1);
  assert.equal(calls.filter(row=>row.action==='workspace.create').length,0);
 }finally{await act(async()=>root.unmount())}
});
test('refused workspace choice retains the list and previous pressed selection',async()=>{
 let root;const choices=[],items=[{id:'a',name:'Previous',path:'/synthetic/previous'},{id:'b',name:'Other',path:'/synthetic/other'}];
 await act(async()=>{root=create(React.createElement(WorkspacePicker,{
  state:{workspaces:items},setup:{workspace:'/synthetic/previous',location:{kind:'workspace'}},
  act:async()=>accepted({items,total:2,nextOffset:null}),
  onChange:async value=>{choices.push(value);throw Error('Synthetic selection refused')},
 }))});
 await act(async()=>new Promise(resolve=>setTimeout(resolve,10)));
 try{
  await act(async()=>root.root.findByProps({'aria-label':'Other · /synthetic/other'}).props.onClick());
  assert.match(text(root.toJSON()),/Synthetic selection refused/);
  assert.equal(root.root.findByProps({'aria-label':'Previous · /synthetic/previous'}).props['aria-pressed'],true);
  assert.equal(root.root.findByProps({'aria-label':'Other · /synthetic/other'}).props['aria-pressed'],false);
  assert.equal(choices.length,1);
 }finally{await act(async()=>root.unmount())}
});

for(const mode of ['create','attach'])for(const outcome of ['pending','lost'])test(`nested ${mode} ${outcome} Back cannot abandon and resubmit`,async()=>{
 let root;const calls=[],choices=[],finishes=[];
 const adapter=async(action,args)=>{
  calls.push({action,args});
  if(action==='workspace.list')return accepted({items:[],total:0,nextOffset:null});
  if(action==='workspace.starters.list')return accepted(state.workspaceStarters);
  if(action==='workspace.prepare')return accepted({disposition:'create',planId:'synthetic-plan-001',path:'/synthetic/new'});
  if(outcome==='lost')throw Object.assign(Error('Synthetic ACK lost'),{unconfirmed:true});
  return new Promise(resolve=>finishes.push(resolve));
 };
 await act(async()=>{root=create(React.createElement(WorkspacePicker,{state,act:adapter,setup:{},onChange:async value=>choices.push(value)}))});
 const enter=async()=>{
  await act(async()=>button(root,mode==='create'?'New workspace':'Use existing folder').props.onClick());
  await update(root,mode);
  await act(async()=>{void root.root.findByType('form').props.onSubmit({preventDefault(){}})});
 };
 try{
  await enter();const back=button(root,'Back to workspaces'),wasDisabled=back.props.disabled;
  // Also exercise the handler directly: an old queued callback cannot evade it.
  await act(async()=>back.props.onClick());
  if(root.root.findAllByType('form').length===0)await enter();
  const writes=calls.filter(row=>row.action===(mode==='create'?'workspace.create':'workspace.add'));
  await act(async()=>{for(const finish of finishes)finish(accepted({path:'/synthetic/new'}))});
  assert.deepEqual(writes.map(row=>row.args),[mode==='create'?{planId:'synthetic-plan-001',fromDraft:true}:{path:'/synthetic/existing',fromDraft:true}]);
  assert.equal(wasDisabled,true);assert.equal(choices.length,outcome==='pending'?1:0);
 }finally{await act(async()=>root.unmount())}
});
for(const mode of ['create','attach'])test(`nested abandoned ${mode} never chooses after its saved result`,async()=>{
 let root,finish;const choices=[];
 const adapter=async(action)=>{
  if(action==='workspace.list')return accepted({items:[],total:0,nextOffset:null});
  if(action==='workspace.starters.list')return accepted(state.workspaceStarters);
  if(action==='workspace.prepare')return accepted({disposition:'create',planId:'synthetic-plan-001',path:'/synthetic/new'});
  return new Promise(resolve=>{finish=resolve});
 };
 await act(async()=>{root=create(React.createElement(WorkspacePicker,{state,act:adapter,setup:{},onChange:async value=>choices.push(value)}))});
 await act(async()=>button(root,mode==='create'?'New workspace':'Use existing folder').props.onClick());
 await update(root,mode);await act(async()=>{void root.root.findByType('form').props.onSubmit({preventDefault(){}})});
 await act(async()=>root.unmount());
 await act(async()=>finish(accepted({path:'/synthetic/new'})));
 assert.deepEqual(choices,[]);
});
test('nested ordinary pre-submit Back still returns without any mutation',async()=>{
 let root;const calls=[];
 await act(async()=>{root=create(React.createElement(WorkspacePicker,{state,setup:{},act:async(action)=>{
  calls.push(action);return accepted(action==='workspace.starters.list'?state.workspaceStarters:{items:[],nextOffset:null,total:0});
 }}))});
 try{
  for(const mode of ['New workspace','Use existing folder']){
   await act(async()=>button(root,mode).props.onClick());assert.equal(!!button(root,'Back to workspaces').props.disabled,false);
   await act(async()=>button(root,'Back to workspaces').props.onClick());assert.equal(root.root.findAllByType('form').length,0);
  }
  assert.equal(calls.some(row=>['workspace.prepare','workspace.create','workspace.add'].includes(row)),false);
 }finally{await act(async()=>root.unmount())}
});
for(const mode of ['create','attach'])test(`nested same-turn ${mode} submit guards the previously rendered Back handler`,async()=>{
 let root,finish;
 const adapter=async action=>{
  if(action==='workspace.list')return accepted({items:[],total:0,nextOffset:null});
  if(action==='workspace.starters.list')return accepted(state.workspaceStarters);
  if(action==='workspace.prepare')return accepted({disposition:'create',planId:'synthetic-plan-001',path:'/synthetic/new'});
  return new Promise(resolve=>{finish=resolve});
 };
 await act(async()=>{root=create(React.createElement(WorkspacePicker,{state,act:adapter,setup:{},onChange:async()=>{}}))});
 try{
  await act(async()=>button(root,mode==='create'?'New workspace':'Use existing folder').props.onClick());
  await update(root,mode);
  const back=button(root,'Back to workspaces').props.onClick,form=root.root.findByType('form').props.onSubmit;
  await act(async()=>{void form({preventDefault(){}});back()});
  assert.equal(root.root.findAllByType('form').length,1,'Previously rendered Back cannot unmount the pending form');
 }finally{
  if(finish)await act(async()=>finish(accepted({path:'/synthetic/new'})));
  await act(async()=>root.unmount());
 }
});