import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {MessageEntry}=await server.ssrLoadModule('/src/message-actions.jsx');
const {RecallSettings}=await server.ssrLoadModule('/src/recall.jsx');
const {ConversationExport}=await server.ssrLoadModule('/src/conversation-export.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>server.close());
const text=node=>typeof node==='string'?node:(node?.children||[]).map(text).join('');
const button=(root,label)=>root.root.findAllByType('button').find(node=>text(node)===label||node.props['aria-label']===label);
const statuses=root=>root.root.findAllByProps({role:'status'}).map(text).join('\n');
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}};
function clipboard(t,writeText){const old=Object.getOwnPropertyDescriptor(navigator,'clipboard');Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText}});t.after(()=>{if(old)Object.defineProperty(navigator,'clipboard',old);else delete navigator.clipboard})}

for(const variant of ['saved','external','unsent'])test(`local ${variant} copy announces success, clears it on failure and permits recovery`,async t=>{
 const writes=[];let fail=false;
 clipboard(t,async value=>{if(fail)throw Error('Clipboard permission denied');writes.push(value)});
 const props={session:{id:'chat',...(variant==='external'?{externalAgent:{id:'external'}}:{})},state:{view:{}},message:{id:'message',role:'user',text:'Exact **Markdown**',...(variant==='saved'?{displayOnly:true}:variant==='unsent'?{localDelivery:{status:'failed'}}:{})},act:()=>assert.fail('Local copy does not dispatch')};
 let root;await act(async()=>{root=create(React.createElement(MessageEntry,props))});
 await act(async()=>button(root,'Copy message as Markdown').props.onClick());
 assert.deepEqual(writes,['Exact **Markdown**']);assert.match(statuses(root),/Copied Markdown/);
 fail=true;await act(async()=>button(root,'Copy message as Markdown').props.onClick());
 assert.doesNotMatch(statuses(root),/Copied Markdown/);assert.match(text(root.root.findByProps({role:'alert'})),/Clipboard permission denied/);
 fail=false;await act(async()=>button(root,'Copy message as Markdown').props.onClick());
 assert.match(statuses(root),/Copied Markdown/);assert.equal(root.root.findAllByProps({role:'alert'}).length,0);
 await act(async()=>root.update(React.createElement(MessageEntry,{...props,message:{...props.message,id:'next'}})));
 assert.doesNotMatch(statuses(root),/Copied Markdown/);
 await act(async()=>root.unmount());
});

test('a late local clipboard response does not announce success for another message',async t=>{
 const pending=deferred();clipboard(t,()=>pending.promise);
 const props={session:{id:'chat'},state:{view:{}},message:{id:'first',role:'user',text:'First',displayOnly:true},act:()=>{}};
 let root;await act(async()=>{root=create(React.createElement(MessageEntry,props))});
 let copying;await act(async()=>{copying=button(root,'Copy message as Markdown').props.onClick()});
 await act(async()=>root.update(React.createElement(MessageEntry,{...props,message:{...props.message,id:'next'}})));
 await act(async()=>{pending.resolve();await copying});
 assert.doesNotMatch(statuses(root),/Copied Markdown/);
 await act(async()=>root.unmount());
});

test('memory sources stay outside the closed search disclosure and preserve paging',async()=>{
 const calls=[];let fail=false;
 const note={id:'note',scope:'task',revision:1,text:'Picnic preference',provenance:{origin:'synthetic fixture'},source:{kind:'attributed-user'}};
 const dispatch=async(action,args)=>{calls.push([action,args]);if(action==='memory.status')return {accepted:true,result:null};if(action==='memory.list')return {accepted:true,result:{items:[note],nextOffset:null}};if(fail)throw Error('Source unavailable; note kept.');return {accepted:true,result:{text:'Original synthetic user statement',sourceKind:'record',recordId:'r1',sessionId:'chat',nextOffset:12,sourceRevision:'rev'}}};
 let root;await act(async()=>{root=create(React.createElement(RecallSettings,{session:{id:'chat'},act:dispatch}))});
 await act(async()=>button(root,'Inspect saved memory').props.onClick());
 await act(async()=>button(root,'Read original source').props.onClick());
 const source=root.root.findByProps({'aria-label':'Verified source'});
 assert.equal(source.type,'section');assert.match(text(source),/Original synthetic user statement/);
 for(let node=source.parent;node;node=node.parent)assert.notEqual(node.type,'details');
 assert.match(statuses(root),/Source loaded/);
 fail=true;await act(async()=>button(root,'Read original source').props.onClick());
 assert.match(text(root.root.findByProps({role:'alert'})),/Source unavailable/);
 assert.match(text(source),/Original synthetic user statement/);
 fail=false;await act(async()=>button(root,'Read more').props.onClick());
 assert.deepEqual(calls.at(-1),['recall.read',{sessionId:'chat',sourceSessionId:'chat',messageId:undefined,sourceRevision:'rev',offset:12}]);
 await act(async()=>root.unmount());
});

test('late memory source and errors cannot appear in a different conversation',async()=>{
 for(const rejection of [false,true]){
  const pending=deferred();let root;
  const dispatch=async action=>action==='memory.status'?{accepted:true,result:null}:action==='memory.list'?{accepted:true,result:{items:[{id:'note',text:'Fixture',scope:'task',revision:1,provenance:{origin:'fixture'},source:{kind:'attributed-user'}}],nextOffset:null}}:pending.promise;
  await act(async()=>{root=create(React.createElement(RecallSettings,{session:{id:'one'},act:dispatch}))});
  await act(async()=>button(root,'Inspect saved memory').props.onClick());
  let read;await act(async()=>{read=button(root,'Read original source').props.onClick()});
  await act(async()=>root.update(React.createElement(RecallSettings,{session:{id:'two'},act:dispatch})));
  await act(async()=>{if(rejection)pending.reject(Error('Old source failure'));else pending.resolve({accepted:true,result:{text:'Old source'}});await read});
  assert.equal(root.root.findAllByProps({'aria-label':'Verified source'}).length,0);
  assert.equal(root.root.findAllByProps({role:'alert'}).length,0);
  await act(async()=>root.unmount());
 }
});

test('export announces preparation and readiness without changing the reviewed snapshot delivery',async t=>{
 const response=deferred(),calls=[];
 t.mock.method(globalThis,'fetch',async()=>new Response(JSON.stringify({content:'# Exact reviewed text'}),{headers:{'Content-Type':'application/json'}}));
 let root;await act(async()=>{root=create(React.createElement(ConversationExport,{session:{id:'chat',messages:[]},state:{view:{}},act:async(action,args)=>{calls.push([action,args]);return action==='session.export'?response.promise:{accepted:true}}}))});
 let preparing;await act(async()=>{preparing=button(root,'Preview Markdown').props.onClick()});
 assert.match(statuses(root),/Preparing preview/);assert.equal(button(root,'Preparing preview…').props.disabled,true);
 await act(async()=>{response.resolve({result:{snapshotId:'frozen',url:'/frozen',capturedAt:0,summary:{messageCount:2,bytes:21,attachmentCount:0,artifactCount:0,omissions:[]}}});await preparing});
 assert.match(statuses(root),/Preview ready: 2 messages/);
 assert.equal(root.root.findByProps({'aria-label':'Reviewed Markdown'}).props.value,'# Exact reviewed text');
 const region=root.root.findByProps({'aria-label':'Conversation export preview'});
 assert.equal(button(root,'Refresh preview').props['aria-controls'],region.props.id);
 await act(async()=>button(root,'Copy Markdown').props.onClick());
 assert.deepEqual(calls.at(-1),['session.exportDeliver',{id:'chat',snapshotId:'frozen',destination:'clipboard'}]);
 await act(async()=>root.unmount());
});

test('export preparation failure stays actionable and a late old preview cannot cross chats',async()=>{
 for(const switchChat of [false,true]){
  const pending=deferred();let root;
  const props={session:{id:'one',messages:[]},state:{view:{}},act:()=>pending.promise};
  await act(async()=>{root=create(React.createElement(ConversationExport,props))});
  let reading;await act(async()=>{reading=button(root,'Preview Markdown').props.onClick()});
  if(switchChat)await act(async()=>root.update(React.createElement(ConversationExport,{...props,session:{id:'two',messages:[]}})));
  await act(async()=>{pending.reject(Error('Preview unavailable. Try again.'));await reading});
  assert.equal(root.root.findAllByProps({'aria-label':'Reviewed Markdown'}).length,0);
  assert.equal(root.root.findAllByProps({role:'alert'}).length,switchChat?0:1);
  assert.equal(button(root,'Preview Markdown').props.disabled,false);
  await act(async()=>root.unmount());
 }
});
