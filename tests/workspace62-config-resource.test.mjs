import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {WorkspaceReadiness}=await server.ssrLoadModule('/src/workspace-starters.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>server.close());
const setup={id:'setup-a',revision:2,status:'partial',files:[],repositories:[{directory:'retained',status:'complete'},{directory:'unfinished',status:'failed'}]};
const state={workspaces:[{id:'wa',setup}]};
const ok=result=>({accepted:true,result});
const button=(root,label)=>root.root.findAllByType('button').find(row=>row.children.includes(label));
for(const failure of ['lost','503','incomplete'])test('unconfirmed retry requires confirmed inspection before another retry: '+failure,async()=>{
 let root,release;const calls=[];
 const dispatch=(action,args)=>{calls.push({action,args});return new Promise((resolve,reject)=>release={resolve,reject})};
 try{
  await act(async()=>{root=create(React.createElement(WorkspaceReadiness,{state,act:dispatch,workspaceId:'wa'}))});
  await act(async()=>{button(root,'Retry unfinished setup').props.onClick()});
  await act(async()=>{
   if(failure==='lost')release.reject(Error('Lost retry ACK'));
   else if(failure==='503')release.resolve({accepted:false,status:503,error:'Unconfirmed retry'});
   else release.resolve(ok({id:'wrong-setup',revision:3,status:'partial'}));
  });
  assert.equal(button(root,'Retry unfinished setup').props.disabled,true,'no fresh retry after an ambiguous original result');
  await act(async()=>{button(root,'Retry unfinished setup').props.onClick()});
  assert.equal(calls.length,1);
  await act(async()=>{button(root,'Inspect retained imports').props.onClick()});
  await act(async()=>release.resolve(ok({...setup,revision:3,inspectionStatus:'pending'})));
  assert.equal(button(root,'Retry unfinished setup').props.disabled,true,'pending inspection cannot clear hold');
  await act(async()=>{button(root,'Inspect retained imports').props.onClick()});
  await act(async()=>release.resolve(ok({...setup,revision:4,inspectionStatus:'complete'})));
  assert.equal(button(root,'Retry unfinished setup').props.disabled,false);
  await act(async()=>{button(root,'Retry unfinished setup').props.onClick()});
  assert.deepEqual(calls.at(-1),{action:'workspace.setup.retry',args:{workspaceId:'wa',expectedRevision:4}});
  await act(async()=>release.resolve(ok({...setup,revision:5,status:'pending'})));
  assert.match(JSON.stringify(root.toJSON()),/Preparing workspace/);
 }finally{await act(async()=>root?.unmount())}
});
test('replacement setup identity ignores an old inspection and does not inherit its local hold',async()=>{
 let root,release;const calls=[];
 const dispatch=(action,args)=>{calls.push({action,args});return new Promise(resolve=>release=resolve)};
 try{
  await act(async()=>{root=create(React.createElement(WorkspaceReadiness,{state,workspaceId:'wa',act:dispatch}))});
  await act(async()=>{button(root,'Inspect retained imports').props.onClick()});
  await act(async()=>root.update(React.createElement(WorkspaceReadiness,{state:{workspaces:[{id:'wa',setup:{...setup,id:'setup-new',revision:8}}]},workspaceId:'wa',act:dispatch})));
  await act(async()=>release(ok({...setup,revision:99,status:'ready',inspectionStatus:'complete'})));
  assert.doesNotMatch(JSON.stringify(root.toJSON()),/Ready to work/);
  assert.equal(button(root,'Retry unfinished setup').props.disabled,false);
  assert.equal(calls.length,1);
 }finally{await act(async()=>root?.unmount())}
});
test('explicitly refused retry is not relabelled unknown and never automatically repeated',async()=>{
 let root;const calls=[];
 try{
  await act(async()=>{root=create(React.createElement(WorkspaceReadiness,{state,workspaceId:'wa',act:async(action,args)=>{calls.push({action,args});return {accepted:false,status:409,error:'Literal held refusal'}}}))});
  await act(async()=>button(root,'Retry unfinished setup').props.onClick());
  assert.equal(button(root,'Retry unfinished setup').props.disabled,false);assert.equal(calls.length,1);assert.match(JSON.stringify(root.toJSON()),/Literal held refusal/);
 }finally{await act(async()=>root?.unmount())}
});

for(const transition of ['missing setup','different setup','different workspace'])test('same-mounted original retry hold survives '+transition+' and requires its exact inspection',async()=>{
 let root,release;const calls=[];
 const dispatch=(action,args)=>{calls.push({action,args});return new Promise((resolve,reject)=>release={resolve,reject})};
 const view=(workspaceId,value)=>React.createElement(WorkspaceReadiness,{state:{workspaces:[{id:workspaceId,...(value?{setup:value}:{})}]},workspaceId,act:dispatch});
 try{
  await act(async()=>{root=create(view('wa',setup))});
  await act(async()=>{button(root,'Retry unfinished setup').props.onClick()});
  await act(async()=>release.reject(Error('Original retry ACK lost')));
  assert.equal(button(root,'Retry unfinished setup').props.disabled,true);
  const alternate=transition==='missing setup'?undefined:{...setup,...(transition==='different setup'?{id:'setup-b'}:{})};
  const alternateWorkspace=transition==='different workspace'?'wb':'wa';
  await act(async()=>root.update(view(alternateWorkspace,alternate)));
  if(!alternate)assert.equal(root.toJSON(),null,'projection absence hides the section, not its mounted owner');
  else{
   assert.equal(button(root,'Retry unfinished setup').props.disabled,false,'different workspace/setup must not inherit A hold');
   await act(async()=>{button(root,'Inspect retained imports').props.onClick()});
   await act(async()=>release.resolve(ok({...alternate,revision:3,inspectionStatus:'complete'})));
  }
  await act(async()=>root.update(view('wa',setup)));
  assert.equal(button(root,'Retry unfinished setup').props.disabled,true,'A return must retain the original unconfirmed retry hold');
  const before=calls.length;
  await act(async()=>{button(root,'Retry unfinished setup').props.onClick()});
  assert.equal(calls.length,before,'same-mounted hold blocks even direct callback invocation');
  for(const inspection of [
   {...setup,revision:1,inspectionStatus:'complete'},
   {...setup,id:'setup-b',revision:3,inspectionStatus:'complete'},
   {...setup,revision:3,inspectionStatus:'pending'},
  ]){
   await act(async()=>{button(root,'Inspect retained imports').props.onClick()});
   await act(async()=>release.resolve(ok(inspection)));
   assert.equal(button(root,'Retry unfinished setup').props.disabled,true,'only exact complete nondecreasing inspection may clear A');
  }
  await act(async()=>{button(root,'Inspect retained imports').props.onClick()});
  await act(async()=>release.resolve(ok({...setup,revision:4,inspectionStatus:'complete'})));
  assert.equal(button(root,'Retry unfinished setup').props.disabled,false);
  await act(async()=>{button(root,'Retry unfinished setup').props.onClick()});
  assert.deepEqual(calls.at(-1),{action:'workspace.setup.retry',args:{workspaceId:'wa',expectedRevision:4}});
  await act(async()=>release.resolve(ok({...setup,revision:5,status:'pending'})));
  assert.equal(calls.filter(row=>row.action==='workspace.setup.retry').length,2,'one original and one explicitly requested post-inspection retry');
 }finally{await act(async()=>root?.unmount())}
});

test('late complete inspection from before a projection hole cannot release the returned setup hold',async()=>{
 let root,release;const calls=[];
 const dispatch=(action,args)=>{calls.push({action,args});return new Promise((resolve,reject)=>release={resolve,reject})};
 const view=value=>React.createElement(WorkspaceReadiness,{state:{workspaces:[{id:'wa',setup:value}]},workspaceId:'wa',act:dispatch});
 try{
  await act(async()=>{root=create(view(setup))});
  await act(async()=>{button(root,'Retry unfinished setup').props.onClick()});
  await act(async()=>release.reject(Error('Lost ACK')));
  await act(async()=>{button(root,'Inspect retained imports').props.onClick()});
  const old=release;
  await act(async()=>root.update(view(undefined)));
  await act(async()=>root.update(view(setup)));
  await act(async()=>old.resolve(ok({...setup,revision:99,inspectionStatus:'complete'})));
  assert.equal(button(root,'Retry unfinished setup').props.disabled,true);
  assert.equal(button(root,'Inspect retained imports').props.disabled,false);
  assert.equal(calls.length,2,'no automatic request on disappearance or return');
 }finally{await act(async()=>root?.unmount())}
});

test('returned older projection cannot lower the held original inspection revision floor',async()=>{
 let root,release;const calls=[];
 const dispatch=(action,args)=>{calls.push({action,args});return new Promise((resolve,reject)=>release={resolve,reject})};
 const view=value=>React.createElement(WorkspaceReadiness,{state:{workspaces:[{id:'wa',setup:value}]},workspaceId:'wa',act:dispatch});
 try{
  await act(async()=>{root=create(view({...setup,revision:8}))});
  await act(async()=>{button(root,'Retry unfinished setup').props.onClick()});
  await act(async()=>release.reject(Error('Original revision 8 ACK lost')));
  await act(async()=>root.update(view(undefined)));
  await act(async()=>root.update(view(setup)));
  await act(async()=>{button(root,'Inspect retained imports').props.onClick()});
  await act(async()=>release.resolve(ok({...setup,revision:7,inspectionStatus:'complete'})));
  assert.equal(button(root,'Retry unfinished setup').props.disabled,true);
  await act(async()=>{button(root,'Inspect retained imports').props.onClick()});
  await act(async()=>release.resolve(ok({...setup,revision:8,inspectionStatus:'complete'})));
  assert.equal(button(root,'Retry unfinished setup').props.disabled,false);
  await act(async()=>{button(root,'Retry unfinished setup').props.onClick()});
  assert.deepEqual(calls.at(-1),{action:'workspace.setup.retry',args:{workspaceId:'wa',expectedRevision:8}});
  await act(async()=>release.resolve(ok({...setup,revision:9,status:'pending'})));
 }finally{await act(async()=>root?.unmount())}
});

for(const transition of ['absent','setup-b'])test('pending original retry owns its hold through '+transition+' and back before its reply',async()=>{
 let root,release;const calls=[];
 const dispatch=(action,args)=>{calls.push({action,args});return new Promise((resolve,reject)=>release={resolve,reject})};
 const view=value=>React.createElement(WorkspaceReadiness,{state:{workspaces:[{id:'wa',setup:value}]},workspaceId:'wa',act:dispatch});
 try{
  await act(async()=>{root=create(view({...setup,revision:8}))});
  await act(async()=>{button(root,'Retry unfinished setup').props.onClick()});
  const original=release;
  assert.deepEqual(calls,[{action:'workspace.setup.retry',args:{workspaceId:'wa',expectedRevision:8}}]);
  await act(async()=>root.update(view(transition==='absent'?undefined:{...setup,id:'setup-b'})));
  if(transition==='setup-b')assert.equal(button(root,'Retry unfinished setup').props.disabled,false,'B does not inherit A pending ownership');
  await act(async()=>root.update(view(setup)));
  assert.equal(button(root,'Retry unfinished setup').props.disabled,true,'A remains held before the original response');
  const before=calls.length;
  await act(async()=>{button(root,'Retry unfinished setup').props.onClick();button(root,'Inspect retained imports').props.onClick()});
  assert.equal(calls.length,before,'neither a second retry nor an inspection may overtake the pending original');
  await act(async()=>original.reject(Error('Original pending retry ACK lost after return')));
  assert.equal(button(root,'Retry unfinished setup').props.disabled,true,'stale loss does not drop A ownership');
  assert.equal(button(root,'Inspect retained imports').props.disabled,false,'original settled; exact inspection is now available');
  await act(async()=>{button(root,'Inspect retained imports').props.onClick()});
  await act(async()=>release.resolve(ok({...setup,revision:7,inspectionStatus:'complete'})));
  assert.equal(button(root,'Retry unfinished setup').props.disabled,true,'restored projection cannot lower original revision8 floor');
  await act(async()=>{button(root,'Inspect retained imports').props.onClick()});
  await act(async()=>release.resolve(ok({...setup,revision:8,inspectionStatus:'complete'})));
  assert.equal(button(root,'Retry unfinished setup').props.disabled,false);
  await act(async()=>{button(root,'Retry unfinished setup').props.onClick()});
  assert.deepEqual(calls.at(-1),{action:'workspace.setup.retry',args:{workspaceId:'wa',expectedRevision:8}});
  await act(async()=>release.resolve(ok({...setup,revision:9,status:'pending'})));
  assert.equal(calls.filter(row=>row.action==='workspace.setup.retry').length,2);
 }finally{await act(async()=>root?.unmount())}
});

for(const result of ['lost','accepted','refused'])test('departed retry '+result+' settles only its original owner while B is pending',async()=>{
 let root;const calls=[],receipts=[];
 const dispatch=(action,args)=>{calls.push({action,args});return new Promise((resolve,reject)=>receipts.push({resolve,reject}))};
 const view=value=>React.createElement(WorkspaceReadiness,{state:{workspaces:[{id:'wa',setup:value}]},workspaceId:'wa',act:dispatch});
 try{
  await act(async()=>{root=create(view({...setup,revision:8}))});
  await act(async()=>{button(root,'Retry unfinished setup').props.onClick()});
  await act(async()=>root.update(view({...setup,id:'setup-b'})));
  await act(async()=>{button(root,'Retry unfinished setup').props.onClick()});
  const [a,b]=receipts;
  await act(async()=>{
   if(result==='lost')a.reject(Error('Original A ACK lost while showing B'));
   else if(result==='accepted')a.resolve(ok({...setup,revision:9,status:'pending'}));
   else a.resolve({accepted:false,status:409,error:'Original A refused while showing B'});
  });
  assert.equal(button(root,'Retry unfinished setup').props.disabled,true);
  assert.equal(button(root,'Inspect retained imports').props.disabled,true,'A completion cannot release pending B');
  await act(async()=>root.update(view(setup)));
  assert.equal(button(root,'Retry unfinished setup').props.disabled,true,'departed A still needs an exact inspection');
  assert.equal(button(root,'Inspect retained imports').props.disabled,false,'A response settled even though it was not presented');
  await act(async()=>b.resolve(ok({...setup,id:'setup-b',revision:3,status:'ready'})));
  assert.equal(button(root,'Retry unfinished setup').props.disabled,true,'B completion cannot release returned A');
  const floor=result==='accepted'?9:8;
  await act(async()=>{button(root,'Inspect retained imports').props.onClick()});
  await act(async()=>receipts.at(-1).resolve(ok({...setup,revision:floor-1,inspectionStatus:'complete'})));
  assert.equal(button(root,'Retry unfinished setup').props.disabled,true);
  await act(async()=>{button(root,'Inspect retained imports').props.onClick()});
  await act(async()=>receipts.at(-1).resolve(ok({...setup,revision:floor,inspectionStatus:'complete'})));
  assert.equal(button(root,'Retry unfinished setup').props.disabled,false);
  assert.deepEqual(calls.filter(row=>row.action==='workspace.setup.retry'),[
   {action:'workspace.setup.retry',args:{workspaceId:'wa',expectedRevision:8}},
   {action:'workspace.setup.retry',args:{workspaceId:'wa',expectedRevision:2}},
  ],'no automatic or duplicate retries for either owner');
 }finally{await act(async()=>root?.unmount())}
});
