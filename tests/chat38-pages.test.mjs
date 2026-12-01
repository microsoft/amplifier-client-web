import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {FeedbackDiagnostics}=await server.ssrLoadModule('/src/feedback.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>server.close());
for(const mode of ['create-url-error','anchor-click-error','success-then-error'])test('chat38-pages diagnostic download '+mode+' keeps exact preview and truthful result',async()=>{
 let root,fail=mode==='create-url-error',revoked=[],clicks=[];
 const original={document:globalThis.document,create:URL.createObjectURL,revoke:URL.revokeObjectURL,setTimeout:globalThis.setTimeout};
 const diagnostics={source:'Synthetic exact captured report Ω',submitted:false};
 const calls=[];
 try{
  URL.createObjectURL=()=>{if(fail)throw Error('Synthetic unavailable');return 'blob:chat38-report'};
  URL.revokeObjectURL=value=>revoked.push(value);
  globalThis.setTimeout=(fn,ms,...args)=>ms===1000?(fn(),0):original.setTimeout(fn,ms,...args);
  globalThis.document={createElement:kind=>{assert.equal(kind,'a');return {click(){if(mode==='anchor-click-error')throw Error('Synthetic click unavailable');clicks.push({href:this.href,download:this.download})}}}};
  await act(async()=>{root=create(React.createElement(FeedbackDiagnostics,{state:{selectedSessionId:'chat38-a-native'},downloadable:true,act:async(name,args)=>{calls.push({name,args});return {accepted:true,result:{diagnostics}}}}))});
  await act(async()=>root.root.findByType('details').props.onToggle({currentTarget:{open:true}}));
  const save=()=>root.root.findAllByType('button').find(node=>node.children.includes('Save report'));
  await act(async()=>save().props.onClick());
  if(mode==='success-then-error'){
   assert.match(JSON.stringify(root.toJSON()),/Report download started\./);
   assert.deepEqual(clicks,[{href:'blob:chat38-report',download:'amplifier-diagnostics.json'}]);
   fail=true;await act(async()=>save().props.onClick());
  }
  assert.match(JSON.stringify(root.toJSON()),/Download unavailable\. Select the report above and copy it\./);
  assert.doesNotMatch(JSON.stringify(root.toJSON()),/Report saved|Report download started/);
  assert.equal(root.root.findByType('pre').children.join(''),JSON.stringify(diagnostics,null,2));
  assert.equal(root.root.findAllByProps({role:'alert'}).length,1);
  assert.equal(calls.length,1);assert.equal(calls[0].name,'feedback.diagnostics');
  assert.deepEqual(revoked,mode==='create-url-error'?[]:['blob:chat38-report']);
 }finally{
  await act(async()=>root?.unmount());globalThis.document=original.document;URL.createObjectURL=original.create;URL.revokeObjectURL=original.revoke;globalThis.setTimeout=original.setTimeout;
 }
});
