// Focused real-component regressions. Every dispatch is synthetic.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,cacheDir:'node_modules/.vite-u12-unit',resolve:{preserveSymlinks:true},
 server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {CoordinationPanel,RelatedWork}=await vite.ssrLoadModule('/src/coordination.jsx');
const {IntegrationValidation}=await vite.ssrLoadModule('/src/integration-validation.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const storage=new Map();
globalThis.sessionStorage={getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
test.after(()=>vite.close());test.beforeEach(()=>storage.clear());
const text=node=>typeof node==='string'?node:(node?.children||[]).map(text).join('');
const button=(root,label)=>root.root.findAllByType('button').find(n=>text(n)===label);
const click=(root,label)=>act(async()=>{const b=button(root,label);assert.ok(b,label);assert.ok(!b.props.disabled,label+' enabled');await b.props.onClick()});
const ok=result=>({accepted:true,result});
async function mount(Component,props){let root;await act(async()=>{root=create(React.createElement(Component,props))});return root}
async function close(root){await act(async()=>root?.unmount())}
const target={target:{sessionId:'peer'},title:'Peer',kind:'root',status:'idle',canFollowup:true,canInterrupt:true};
for(const settled of [false,true])test(`stop watching clears waiting state with ${settled?'one settled page and a pending next read':'a pending first read'}`,async()=>{
 let root,aborts=0,waits=0;const calls=[];
 const dispatch=async(action,args,meta={})=>{
  calls.push({action,args});
  if(action==='coordination.context')return ok({workspace:'/synthetic',requests:[]});
  if(action==='coordination.list')return ok({items:[target],nextOffset:null});
  if(action==='coordination.wait'){
   if(settled&&waits++===0)return ok({errors:[],targets:[{...target,results:[],nextCursor:'seen'}]});
   return new Promise((resolve,reject)=>meta.signal.addEventListener('abort',()=>{aborts++;reject(Object.assign(Error('aborted'),{name:'AbortError'}))},{once:true}));
  }
  throw Error('FORBIDDEN '+action);
 };
 try{
  root=await mount(CoordinationPanel,{dispatch,sessionId:'own'});
  const details=root.root.findAllByType('details').find(node=>node.findAllByType('summary').some(n=>text(n)==='Follow up or watch work'));
  await act(async()=>details.props.onToggle({currentTarget:{open:true}}));
  await act(async()=>root.root.findByType('input').props.onChange());
  assert.match(text(root.toJSON()),/Waiting for updates/);
  await click(root,'Stop watching');
  assert.match(text(root.toJSON()),/Choose targets to watch/);
  assert.doesNotMatch(text(root.toJSON()),/Waiting for updates/);
  assert.equal(root.root.findByType('input').props.checked,false);
  assert.equal(aborts,1);
  assert.ok(calls.every(c=>['coordination.context','coordination.list','coordination.wait'].includes(c.action)));
 }finally{await close(root)}
});

test('denied exact-result read surfaces producer qualification error without replacing retained report',async()=>{
 let root;const request={requestId:'exact',senderSessionId:'own',target:{sessionId:'peer'},delivery:'accepted'};
 const dispatch=async action=>action==='coordination.context'?ok({workspace:'/synthetic',requests:[request]}):
  action==='coordination.list'?ok({items:[]}):{accepted:false,error:'Synthetic qualification denied'};
 try{
  root=await mount(RelatedWork,{dispatch,sessionId:'own'});
  await click(root,'Inspect exact result');
  assert.match(text(root.toJSON()),/Synthetic qualification denied/);
 }finally{await close(root)}
});

test('unknown validation request survives remount with exact original command and request identity',async()=>{
 const calls=[];let fail=true,root;
 const candidate={id:'candidate',kind:'capture',repositories:[{repositoryPath:'/synthetic/repo',sourceRevision:'exact'}]};
 const dispatch=async(action,args,meta)=>{calls.push({action,args,meta});if(fail)throw Error('Synthetic acknowledgement lost');return ok({id:'run',kind:'validation',captureId:'candidate',repositoryPath:'/synthetic/repo',phase:'unknown',command:args.command})};
 const props={session:{id:'own'},act:dispatch,candidate};
 try{
  root=await mount(IntegrationValidation,props);
  await act(async()=>root.root.findByProps({id:'validation-command'}).props.onChange({target:{value:'INERT original'}}));
  await click(root,'Run validation command');await close(root);root=await mount(IntegrationValidation,props);
  assert.equal(calls.length,1,'remount does not submit');
  assert.equal(root.root.findByProps({id:'validation-command'}).props.disabled,true);
  fail=false;await click(root,'Check the same integration request');
  assert.equal(calls.length,2);assert.deepEqual(calls[0],calls[1]);
  assert.equal(calls[1].args.command,'INERT original');
  assert.match(text(root.toJSON()),/Validation request: unknown/);
 }finally{await close(root)}
});