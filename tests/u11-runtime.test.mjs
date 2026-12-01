import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

// The injected producers cannot perform any real operation.
const vite=await createServer({configFile:false,resolve:{preserveSymlinks:true},
 server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {PortabilityControls}=await vite.ssrLoadModule('/src/portability.jsx');
const {WorktreeControls}=await vite.ssrLoadModule('/src/worktrees.jsx');
const {CapacityControls}=await vite.ssrLoadModule('/src/capacity.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>vite.close());
const session={id:'u11',workspace:'/synthetic',workingDirectory:'/synthetic',executionRevision:1,
 worktreeInspection:{repositorySelection:'',repository:{root:'/synthetic',sourceRevision:'exact',dirty:true}}};
const text=root=>JSON.stringify(root.toJSON());
const button=(root,name)=>root.root.findAllByType('button').find(row=>row.props.children===name);
async function mount(Component,props){
 let root;await act(()=>{root=create(React.createElement(Component,props))});return root;
}
const field=(root,id)=>root.root.findByProps({id});
const change=(root,id,value)=>act(()=>field(root,id).props.onChange({target:{value}}));
test('U11.P03 explicit signature refusal is visible, not silently successful',async()=>{
 const calls=[],root=await mount(PortabilityControls,{state:{},session,act:async(...args)=>{
  calls.push(args);return {accepted:false,error:'Signature refused; no import staged.'};
 }});
 try{
  await change(root,'portability-package','/synthetic/package');await change(root,'portability-repository','/synthetic/repo');
  await act(()=>button(root,'Verify and stage import').props.onClick());
  assert.match(text(root),/Signature refused; no import staged/);
  assert.equal(calls.length,1);
 }finally{await act(()=>root.unmount())}
});
for(const transport of ['negative','throw']){
 test('U11.W01 '+transport+' manifest refusal has local alert and preserves source',async()=>{
  const before=structuredClone(session),calls=[],root=await mount(WorktreeControls,{session,act:async(...args)=>{
   calls.push(args);if(transport==='throw')throw Error('Stale manifest; no checkout created.');
   return {accepted:false,error:'Stale manifest; no checkout created.'};
  }});
  try{
   await act(()=>button(root,'Create managed checkout').props.onClick());
   assert.match(text(root),/Stale manifest; no checkout created/);assert.deepEqual(session,before);
   assert.equal(calls.length,1);assert.equal(calls[0][1].sourceRevision,'exact');
  }finally{await act(()=>root.unmount())}
 });
}
for(const [id,invalid,valid] of [
 ['capacity-cost',['-1','0','0.0000001'],['0.000001','0.1']],
 ['capacity-warning',['0','0.5','101'],['1','100']]
]){
 test('U11.C01 save observes advertised '+id+' minimum/maximum',async()=>{
  const result={budget:{revision:1,enabled:false,maxTotalTokens:5,warningFraction:.8},
   admission:{state:'active',reasons:[],warnings:[]},usage:{calls:0,metrics:{},providers:[],receipts:[],receiptCount:0,offset:0},observedAt:1};
  const root=await mount(CapacityControls,{session,act:async()=>({accepted:true,result})});
  try{
   await act(()=>button(root,'Inspect task usage').props.onClick());
   for(const value of invalid){await change(root,id,value);assert.equal(button(root,'Save budget').props.disabled,true,id+'='+value)}
   for(const value of valid){await change(root,id,value);assert.equal(button(root,'Save budget').props.disabled,false,id+'='+value)}
  }finally{await act(()=>root.unmount())}
 });
}