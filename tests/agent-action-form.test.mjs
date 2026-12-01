import test from 'node:test';import assert from 'node:assert/strict';import React,{act,useState} from 'react';import {create} from 'react-test-renderer';import {createServer} from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {AgentActionForm}=await vite.ssrLoadModule('/src/agent-action-form.jsx');globalThis.IS_REACT_ACT_ENVIRONMENT=true;test.after(()=>vite.close());
const catalog=[{name:'operations.inspect',inputSchema:{type:'object',properties:{id:{type:'string'}},required:['id']},description:'Synthetic read operation'},{action:'computation.inspect'}];
const text=node=>typeof node==='string'?node:(Array.isArray(node)?node:node?.children||[]).map(text).join('');
const submit=root=>act(async()=>root.root.findByType('form').props.onSubmit({preventDefault(){}}));
async function fixture(args='{}',dispatch=async()=>({accepted:true,result:{synthetic:true}}),items=catalog){let root,set;const calls=[];function Frame(){const [value,update]=useState(args),[action,onAction]=useState('operations.inspect');set=update;return React.createElement(AgentActionForm,{catalog:items,action,args:value,onAction,onArgs:update,act:async(...values)=>{calls.push(values);return dispatch(...values)}})}await act(async()=>{root=create(React.createElement(Frame))});return {root,calls,set:async value=>act(async()=>set(value)),clean:()=>act(async()=>root.unmount())}}
for(const args of ['{broken','null','[]','5','"text"','true'])test('U14.inspector.rejects.'+args,async()=>{const f=await fixture(args);try{await submit(f.root);assert.equal(f.calls.length,0);assert.match(text(f.root.toJSON()),/Arguments were not sent/);assert.equal(f.root.root.findByType('textarea').props.value,args)}finally{await f.clean()}});
test('U14.inspector shows exact schema, named action receipt and private input/result',async()=>{const f=await fixture('{"id":"inert"}');try{assert.match(text(f.root.toJSON()),/Arguments schema/);assert.match(text(f.root.toJSON()),/required/);await submit(f.root);assert.deepEqual(f.calls,[['operations.inspect',{id:'inert'}]]);assert.match(text(f.root.toJSON()),/synthetic/);assert.equal(f.root.root.findByType('textarea').props['data-private'],'true');const result=f.root.root.findByProps({'aria-label':'App action result'});assert.equal(result.findByType('pre').props['data-private'],'true');await f.set('{}');assert.equal(f.root.root.findAllByProps({'aria-label':'App action result'}).length,0)}finally{await f.clean()}});
for(const failure of [{accepted:false,error:'Synthetic refusal'},Error('Synthetic transport unknown')])test('U14.inspector refusal/unknown preserves draft, never replays',async()=>{const f=await fixture('{"id":"kept"}',async()=>{if(failure instanceof Error)throw failure;return failure});try{await submit(f.root);assert.match(text(f.root.toJSON()),/Synthetic/);assert.match(text(f.root.toJSON()),/No automatic retry/);assert.equal(f.calls.length,1);assert.equal(f.root.root.findByType('textarea').props.value,'{"id":"kept"}')}finally{await f.clean()}});
test('U14.inspector same-render submit is single flight and unmounted response is ignored',async()=>{let resolve;const f=await fixture('{}',()=>new Promise(done=>resolve=done));let first,second;await act(async()=>{first=f.root.root.findByType('form').props.onSubmit({preventDefault(){}});second=f.root.root.findByType('form').props.onSubmit({preventDefault(){}})});assert.equal(f.calls.length,1);await f.clean();await act(async()=>{resolve({accepted:true,result:{old:true}});await Promise.all([first,second])})});
test('U14.inspector empty catalog cannot send an arbitrary default action',async()=>{const f=await fixture('{}',undefined,[]);try{await submit(f.root);assert.equal(f.calls.length,0);assert.match(text(f.root.toJSON()),/No app actions are listed/);assert.ok(f.root.root.findAllByType('button').find(row=>text(row)==='Run action').props.disabled)}finally{await f.clean()}});
test('U14.inspector close/reopen retains pending operation and exact receipt without a second dispatch',async()=>{
 let root,resolve;const operation={},calls=[],props={catalog,action:'operations.inspect',args:'{}',operation,scope:'host/account/chat',onAction(){},onArgs(){},act:async(...args)=>{calls.push(args);return new Promise(done=>resolve=done)}};
 await act(async()=>{root=create(React.createElement(AgentActionForm,props))});let pending;
 await act(async()=>{pending=root.root.findByType('form').props.onSubmit({preventDefault(){}})});
 await act(async()=>root.unmount());
 await act(async()=>{root=create(React.createElement(AgentActionForm,props))});
 await submit(root);assert.equal(calls.length,1);assert.match(text(root.toJSON()),/Closing this panel does not cancel/);
 await act(async()=>{resolve({accepted:true,result:{exact:'retained receipt'}});await pending});
 assert.match(text(root.toJSON()),/retained receipt/);
 await act(async()=>root.unmount());await act(async()=>{root=create(React.createElement(AgentActionForm,{...props,scope:'different-account'}))});
 assert.doesNotMatch(text(root.toJSON()),/retained receipt/);await act(async()=>root.unmount());
});
test('U14.inspector invalid arguments never echo private parser text and raw errors are private',async()=>{
 const f=await fixture('PRIVATE_SENTINEL',async()=>{throw Error('PRIVATE_SENTINEL echoed by host')});
 try{await submit(f.root);assert.doesNotMatch(text(f.root.toJSON()),/PRIVATE_SENTINEL/);await f.set('{}');await submit(f.root);assert.equal(f.root.root.findByProps({role:'alert'}).props['data-private'],'true')}finally{await f.clean()}
});
for(const changed of [{args:'{"id":"B"}'},{action:'computation.inspect'},{args:'{invalid-private-B'}])test('U14.inspector receipt A cannot return beside an edited submission after remount '+JSON.stringify(changed),async()=>{
 let root;const operation={},calls=[],props={catalog,action:'operations.inspect',args:'{"id":"A"}',operation,scope:'host/account/chat',onAction(){},onArgs(){},act:async(...args)=>{calls.push(args);return {accepted:true,result:{receipt:'RESULT-A'}}}};
 await act(async()=>{root=create(React.createElement(AgentActionForm,props))});
 try{
  await submit(root);assert.match(text(root.toJSON()),/RESULT-A/);
  await act(async()=>root.update(React.createElement(AgentActionForm,{...props,...changed})));
  if(changed.args?.startsWith('{invalid')){await submit(root);assert.match(text(root.toJSON()),/Arguments were not sent/)}
  await act(async()=>root.unmount());await act(async()=>{root=create(React.createElement(AgentActionForm,{...props,...changed}))});
  assert.doesNotMatch(text(root.toJSON()),/RESULT-A/);
  if(changed.args?.startsWith('{invalid'))assert.match(text(root.toJSON()),/Arguments were not sent/);
  assert.equal(calls.length,1,'Edit, invalid input and remount never dispatch again');
 }finally{await act(async()=>root.unmount())}
});
test('U14.inspector exact private argument text binds retained feedback, including whitespace',async()=>{
 let root;const operation={},props={catalog,action:'operations.inspect',args:'{"id":"A"}',operation,scope:'host/account/chat',onAction(){},onArgs(){},act:async()=>({accepted:true,result:{receipt:'EXACT-A'}})};
 await act(async()=>{root=create(React.createElement(AgentActionForm,props))});
 try{await submit(root);await act(async()=>root.unmount());await act(async()=>{root=create(React.createElement(AgentActionForm,props))});assert.match(text(root.toJSON()),/EXACT-A/);
  await act(async()=>root.unmount());await act(async()=>{root=create(React.createElement(AgentActionForm,{...props,args:'{ "id": "A" }'}))});assert.doesNotMatch(text(root.toJSON()),/EXACT-A/);
 }finally{await act(async()=>root.unmount())}
});
