import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {SmartToolsSettings}=await vite.ssrLoadModule('/src/smart-tools.jsx');
test.after(()=>vite.close());
const server={id:'local',name:'Local test',status:'disconnected',tools:[]};
const state=(page='server')=>({selectedSessionId:'chat',view:{smartToolsEditor:{page,serverId:'local'}},smartTools:{servers:[server],installations:[],catalog:[],operations:[]}});
const remove=view=>view.root.findAllByType('button').find(b=>b.props['data-action']==='smartTools.remove');
for(const simple of [true,false])test('empty '+(simple?'ordinary':'advanced')+' tool list describes additional tools only',async()=>{
 let component;const calls=[];
 const empty={...state('home'),smartTools:{servers:[],installations:[],catalog:[],operations:[]}};
 try{
  await act(async()=>{component=create(React.createElement(SmartToolsSettings,{state:empty,simple,act:async(action,args)=>{calls.push({action,args});return {accepted:true}}}))});
  assert.ok(component.root.findAllByType('h4').some(node=>node.children.join('')==='No additional tools installed'));
  assert.ok(!component.root.findAllByType('h4').some(node=>node.children.join('')==='No tools installed yet'));
  assert.ok(calls.every(call=>call.action==='view.update'),'reading an empty tool list only updates its view; it does not install, connect or inspect a tool');
 }finally{await act(async()=>component?.unmount())}
});
for(const receipt of [{accepted:true,operationId:'queued-removal'},{accepted:true,status:'unknown'}])test(`removal ${receipt.operationId?'acceptance':'unknown'} keeps the connection editor until configuration confirms removal`,async()=>{
 let component,s=state();const calls=[];
 const dispatch=async(action,args)=>{calls.push({action,args});if(action==='smartTools.remove')return receipt;return {accepted:true}};
 const render=()=>React.createElement(SmartToolsSettings,{state:s,act:dispatch});
 await act(async()=>{component=create(render())});calls.length=0;
 try{
  await act(async()=>remove(component).props.onClick());
  assert.deepEqual(calls.filter(c=>c.action==='smartTools.remove'),[{action:'smartTools.remove',args:{id:'local'}}]);
  assert.equal(calls.some(c=>c.action==='view.update'&&c.args.patch.smartToolsEditor?.page==='home'),false);
  assert.ok(remove(component));
 }finally{await act(async()=>component.unmount())}
});
test('confirmed removal returns home only after the original server disappears',async()=>{
 let component,s=state();const calls=[];
 const dispatch=async(action,args)=>{calls.push({action,args});return {accepted:true,operationId:'remove-1'}};
 const render=()=>React.createElement(SmartToolsSettings,{state:s,act:dispatch});
 await act(async()=>{component=create(render())});calls.length=0;
 try{
  await act(async()=>remove(component).props.onClick());
  assert.equal(calls.some(c=>c.action==='view.update'),false);
  s={...s,smartTools:{...s.smartTools,servers:[]}};await act(async()=>component.update(render()));
  assert.equal(calls.filter(c=>c.action==='view.update'&&c.args.patch.smartToolsEditor?.page==='home').length,1);
 }finally{await act(async()=>component.unmount())}
});
test('removal completion cannot navigate a subsequently selected editor',async()=>{
 let component,s=state(),release;const waiting=new Promise(resolve=>release=resolve),calls=[];
 const dispatch=async(action,args)=>{calls.push({action,args});return action==='smartTools.remove'?waiting:{accepted:true}};
 const render=()=>React.createElement(SmartToolsSettings,{state:s,act:dispatch});
 await act(async()=>{component=create(render())});calls.length=0;
 try{
  let promise;await act(async()=>{promise=remove(component).props.onClick()});
  s=state('source');await act(async()=>component.update(render()));
  await act(async()=>{release({accepted:true});await promise});
  s={...s,smartTools:{...s.smartTools,servers:[]}};await act(async()=>component.update(render()));
  assert.equal(calls.some(c=>c.action==='view.update'&&c.args.patch.smartToolsEditor?.page==='home'),false);
 }finally{release({accepted:true});await act(async()=>component.unmount())}
});

// Review-inferred combined schedule; execution awaits the capacity release.
// Unlike the preceding case, deletion and navigation arrive in ONE update.
for(const destination of ['source','server'])test(`combined removal and shared ${destination} editor selection cannot navigate the new editor home`,async()=>{
 const other={...server,id:'other',name:'Other connection'};
 let component,s=state();s={...s,smartTools:{...s.smartTools,servers:[server,other]}};
 const calls=[];
 const dispatch=async(action,args)=>{calls.push({action,args});return {accepted:true,operationId:'remove-combined'}};
 const render=()=>React.createElement(SmartToolsSettings,{state:s,act:dispatch});
 await act(async()=>{component=create(render())});calls.length=0;
 try{
  await act(async()=>remove(component).props.onClick());
  assert.equal(calls.some(c=>c.action==='view.update'),false,'Acceptance alone must not navigate');
  const nextEditor={page:destination,serverId:other.id,repository:'https://example.invalid/keep-this-draft',ref:'draft-ref',path:'draft-folder',extras:'mcp'};
  // The layout effect synchronizes the new shared editor before the old render's
  // passive removal effect runs. Its navigation guard must observe that editor.
  s={...s,view:{...s.view,smartToolsEditor:nextEditor},smartTools:{...s.smartTools,servers:[other]}};
  await act(async()=>component.update(render()));
  assert.deepEqual(calls.filter(c=>c.action==='view.update'),[],'Removal must not overwrite the editor selected in the same incoming state');
  assert.deepEqual(calls.filter(c=>c.action==='smartTools.remove'),[{action:'smartTools.remove',args:{id:'local'}}]);
  if(destination==='source'){
   assert.equal(component.root.findByProps({id:'smart-tool-repository'}).props.value,nextEditor.repository);
   assert.equal(component.root.findByProps({id:'smart-tool-ref'}).props.value,nextEditor.ref);
   assert.equal(component.root.findByProps({id:'smart-tool-path'}).props.value,nextEditor.path);
   assert.equal(component.root.findByProps({id:'smart-tool-extras'}).props.value,nextEditor.extras);
  }else{
   assert.ok(component.root.findAllByType('h4').some(node=>node.children.join('')===other.name),'The newly selected connection must remain rendered');
  }
 }finally{await act(async()=>component.unmount())}
});
