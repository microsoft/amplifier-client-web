// Inert local presentation checks, not delivery or host execution.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useState} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,cacheDir:'node_modules/.vite-next05-unit',
 server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ClosedDeliveryItems}=await vite.ssrLoadModule('/src/message-outbox.jsx');
test.after(()=>vite.close());
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const scope='["literal-host","/literal","chat"]';
const literal=[
 {id:'one',commandId:'command-one',sessionId:'chat',scope,text:'First original',status:'unknown',closed:true,attachmentIds:[]},
 {id:'two',commandId:'command-two',sessionId:'chat',scope,text:'Second original',status:'failed',closed:true,attachmentIds:[],error:'Literal refusal'},
];
const text=node=>typeof node==='string'?node:(node?.children||[]).map(text).join('');
async function fixture({focusElsewhere=false}={}){
 const body={},other={},focus=[],calls=[];let current,root;
 globalThis.document={body,activeElement:body};
 function Harness(){
  const [entries,setEntries]=useState(literal);current=entries;
  return React.createElement(ClosedDeliveryItems,{entries,sessionId:'chat',scope,reopen:id=>{
   calls.push(id);if(focusElsewhere)document.activeElement=other;
   setEntries(rows=>rows.map(row=>row.id===id?{...row,closed:false}:row));
  }});
 }
 await act(async()=>{root=create(React.createElement(Harness),{createNodeMock:element=>({
  focus:()=>{focus.push(element.type==='p'?'empty-status':element.props['aria-describedby']);},
 })})});
 return {root,focus,calls,entries:()=>current};
}
const buttons=root=>root.root.findAllByType('button');

test('each same-labelled reopen control has its own original text description',async()=>{
 const f=await fixture();try{
  const rows=buttons(f.root);
  assert.deepEqual(rows.map(text),['Reopen delivery item','Reopen delivery item']);
  assert.notEqual(rows[0].props['aria-describedby'],rows[1].props['aria-describedby']);
  for(const [index,button] of rows.entries()){
   assert.equal(text(f.root.root.findByProps({id:button.props['aria-describedby']})),literal[index].text);
  }
  assert.deepEqual(f.calls,[]);
 }finally{await act(async()=>f.root.unmount());delete globalThis.document}
});

test('reopen first changes only local closed field and focuses surviving next entry',async()=>{
 const f=await fixture();try{
  const nextDescription=buttons(f.root)[1].props['aria-describedby'];
  await act(async()=>buttons(f.root)[0].props.onClick());
  assert.deepEqual(f.entries(),[{...literal[0],closed:false},literal[1]]);
  assert.deepEqual(f.calls,['one']);assert.equal(f.focus.length,1);
  assert.equal(buttons(f.root).length,1);
  // Index-based description retargets consistently after removal.
  assert.equal(text(f.root.root.findByProps({id:buttons(f.root)[0].props['aria-describedby']})),'Second original');
 }finally{await act(async()=>f.root.unmount());delete globalThis.document}
});

test('last-item completion supplies a stable local focus status without confirming receipt',async()=>{
 const f=await fixture();try{
  await act(async()=>buttons(f.root)[1].props.onClick());
  await act(async()=>buttons(f.root)[0].props.onClick());
  assert.deepEqual(f.calls,['two','one']);
  assert.deepEqual(f.entries(),literal.map(row=>({...row,closed:false})));
  assert.equal(f.focus.at(-1),'empty-status');
  assert.match(text(f.root.toJSON()),/All closed delivery items reopened\. Nothing was sent again\./);
  assert.equal(f.root.root.findByProps({role:'status'}).props.tabIndex,-1);
 }finally{await act(async()=>f.root.unmount());delete globalThis.document}
});

test('reopen does not steal a meaningful focus choice made by the current caller',async()=>{
 const f=await fixture({focusElsewhere:true});try{
  await act(async()=>buttons(f.root)[0].props.onClick());
  assert.deepEqual(f.focus,[]);
  assert.deepEqual(f.entries()[1],literal[1]);
 }finally{await act(async()=>f.root.unmount());delete globalThis.document}
});

test('an old completion does not return when later closed records disappear by acknowledgement or owner change',async()=>{
 const body={};globalThis.document={body,activeElement:body};
 let replace,changeScope,root;
 function Harness(){
  const [entries,setEntries]=useState([literal[0]]),[currentScope,setScope]=useState(scope);
  replace=setEntries;changeScope=setScope;
  return React.createElement(ClosedDeliveryItems,{entries,sessionId:'chat',scope:currentScope,
   reopen:id=>setEntries(rows=>rows.map(row=>row.id===id?{...row,closed:false}:row))});
 }
 try{
  await act(async()=>{root=create(React.createElement(Harness),{createNodeMock:()=>({focus(){}})})});
  await act(async()=>buttons(root)[0].props.onClick());
  assert.match(text(root.toJSON()),/All closed delivery items reopened/);
  await act(async()=>replace([literal[1]]));
  await act(async()=>replace([]));
  assert.doesNotMatch(text(root.toJSON()),/All closed delivery items reopened/);
  await act(async()=>replace([literal[0]]));
  await act(async()=>buttons(root)[0].props.onClick());
  await act(async()=>changeScope('different-source'));
  await act(async()=>changeScope(scope));
  assert.doesNotMatch(text(root.toJSON()),/All closed delivery items reopened/);
 }finally{await act(async()=>root?.unmount());delete globalThis.document}
});