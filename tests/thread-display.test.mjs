import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ThreadDisplayControls,ThreadSummary,ThreadHierarchyContext,ThreadLineage}=await server.ssrLoadModule('/src/thread-hierarchy.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>server.close());
const thread={role:'subordinate',origin:'worker',parentId:'parent',rootId:'root',override:null,revision:4,counts:{total:0,working:0,attention:0}};
const state={settings:{focusOnMyChats:true},client:{hostInstanceId:'host'},sessions:[]};
const find=(tree,label)=>tree.root.findAllByType('button').find(row=>row.children.includes(label));
test('display controls are opt-in, promote explicitly with CAS, and do not change execution or pinning',async()=>{
 let tree;const calls=[],chat={id:'worker',sessionKind:'worker',parentId:'parent',thread},dispatch=async(...args)=>{calls.push(args);return {accepted:true,result:{id:'worker',thread:{...thread,role:'primary',override:'primary',revision:5}}}};
 await act(async()=>{tree=create(React.createElement(ThreadDisplayControls,{chat,state:{settings:{}},dispatch}))});
 assert.equal(tree.toJSON(),null);
 await act(async()=>tree.update(React.createElement(ThreadDisplayControls,{chat,state,dispatch})));
 await act(async()=>find(tree,'Show as primary').props.onClick());
 assert.deepEqual(calls,[['session.threadDisplay',{id:'worker',mode:'primary',expectedRevision:4}]]);
 assert.equal(chat.sessionKind,'worker');assert.equal(chat.parentId,'parent');
 await act(async()=>tree.update(React.createElement(ThreadDisplayControls,{chat:{...chat,thread:{...thread,role:'primary',override:'primary',revision:5}},state,dispatch})));
 await act(async()=>find(tree,'Return to subordinate').props.onClick());
 assert.deepEqual(calls.at(-1),['session.threadDisplay',{id:'worker',mode:'subordinate',parentId:'parent',expectedRevision:5}]);
 await act(async()=>tree.unmount());
});
test('failed or unknown display writes report without replay; in-flight duplicates are blocked',async()=>{
 let resolve,tree;const calls=[],dispatch=(...args)=>{calls.push(args);return new Promise(done=>{resolve=done})};
 await act(async()=>{tree=create(React.createElement(ThreadDisplayControls,{chat:{id:'child',thread},state,dispatch}))});
 let pending;
 await act(async()=>{pending=find(tree,'Show as primary').props.onClick()});
 await act(async()=>find(tree,'Show as primary').props.onClick());
 assert.equal(calls.length,1);
 await act(async()=>{resolve({accepted:false,error:'Revision changed'});await pending});
 assert.match(JSON.stringify(tree.toJSON()),/Revision changed/);
 assert.equal(calls.length,1);
 await act(async()=>tree.unmount());
});
test('unknown origin requires an explicit displayed primary parent; never classifies from title',async()=>{
 let tree;const calls=[],chat={id:'legacy',title:'delegate worker',thread:{...thread,role:'primary',origin:'unknown',parentId:null,rootId:null}};
 const ownState={...state,sessions:[chat,{id:'valid',title:'Human parent',thread:{...thread,role:'primary'}},{id:'internal',sessionKind:'internal',thread:{role:'primary'}},{id:'child',thread}]};
 await act(async()=>{tree=create(React.createElement(ThreadDisplayControls,{chat,state:ownState,dispatch:async(...args)=>{calls.push(args);return {accepted:true}}}))});
 assert.equal(calls.length,0);assert.ok(!find(tree,'Show as primary'));
 await act(async()=>find(tree,'Place under a chat…').props.onClick());
 assert.deepEqual(tree.root.findAllByType('option').map(row=>row.props.value),['','valid']);
 await act(async()=>tree.root.findByType('select').props.onChange({target:{value:'valid'}}));
 await act(async()=>tree.root.findByType('form').props.onSubmit({preventDefault(){}}));
 assert.deepEqual(calls,[['session.threadDisplay',{id:'legacy',mode:'subordinate',parentId:'valid',expectedRevision:4}]]);
 await act(async()=>tree.unmount());
});
test('rollup opens a passive hierarchy instead of selecting or marking read; lineage is explicit',async()=>{
 let tree;const calls=[],chat={id:'parent',title:'Project',thread:{...thread,parentTitle:'Coordinator',rootTitle:'Human root',counts:{total:8,working:3,attention:2}}};
 await act(async()=>{tree=create(React.createElement(ThreadHierarchyContext.Provider,{value:{open:(...args)=>calls.push(args)}},React.createElement(ThreadSummary,{chat}),React.createElement(ThreadLineage,{chat})))});
 const button=tree.root.findByProps({className:'a-link a-thread-summary'}),trigger={};
 assert.match(JSON.stringify(tree.toJSON()),/need you/);
 assert.match(JSON.stringify(tree.toJSON()),/Human root/);
 await act(async()=>button.props.onClick({currentTarget:trigger}));
 assert.deepEqual(calls,[[chat,trigger]]);
 await act(async()=>tree.root.findByProps({className:'a-link a-thread-attention'}).props.onClick({currentTarget:trigger}));
 assert.deepEqual(calls.at(-1),[chat,trigger,'attention']);
 await act(async()=>tree.unmount());
});

test('manual unknown parent survives promotion and explicit return; original display is a separate choice',async()=>{
 let tree;const calls=[],chat={id:'legacy',sessionKind:'root',thread:{...thread,origin:'unknown',role:'primary',override:'primary',parentId:'chosen-parent',revision:6}};
 const dispatch=async(name,args)=>{calls.push([name,args]);return {accepted:true}};
 await act(async()=>{tree=create(React.createElement(ThreadDisplayControls,{chat,state,dispatch}))});
 await act(async()=>find(tree,'Return to subordinate').props.onClick());
 assert.deepEqual(calls.at(-1),['session.threadDisplay',{id:'legacy',mode:'subordinate',parentId:'chosen-parent',expectedRevision:6}]);
 await act(async()=>find(tree,'Use original display').props.onClick());
 assert.deepEqual(calls.at(-1),['session.threadDisplay',{id:'legacy',mode:'auto',expectedRevision:6}]);
 assert.equal(chat.sessionKind,'root');
 await act(async()=>tree.unmount());
});

test('primary root does not describe itself as its own ancestor',async()=>{
 let tree;
 await act(async()=>{tree=create(React.createElement(ThreadLineage,{chat:{id:'root',thread:{...thread,parentId:null,rootId:'root'}}}))});
 assert.equal(tree.toJSON(),null);
 await act(async()=>tree.unmount());
});