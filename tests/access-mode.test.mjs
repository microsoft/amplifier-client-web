import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act as renderAct} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {AccessMode}=await server.ssrLoadModule('/src/access-mode.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>server.close());
const report=(id,mode='ask')=>({sessionId:id,mode,source:mode==='full'?'workspace':'default',revision:'rev-'+id,
 overrides:{session:{mode:'inherit'},workspace:{mode},app:{mode:'inherit'}}});
const button=(root,label)=>root.root.findAllByType('button').find(node=>node.children.includes(label));
test('explicit scope and revision; a failed save requires reload and is not repeated',async()=>{
 const calls=[];let root;
 const act=async(action,args)=>{calls.push([action,args]);if(action==='access.set')throw Error('Connection lost');return {accepted:true,result:report('owner')}};
 await renderAct(async()=>{root=create(React.createElement(AccessMode,{session:{id:'owner'},act}))});
 await renderAct(async()=>root.root.findByProps({'aria-label':'Access scope'}).props.onChange({target:{value:'workspace'}}));
 await renderAct(async()=>root.root.findByProps({'aria-label':'Access mode'}).props.onChange({target:{value:'full'}}));
 await renderAct(async()=>button(root,'Save access preference').props.onClick());
 assert.deepEqual(calls[1],['access.set',{sessionId:'owner',scope:'workspace',mode:'full',expectedRevision:'rev-owner'}]);
 assert.equal(root.root.findByType('fieldset').props.disabled,true);
 assert.match(JSON.stringify(root.toJSON()),/Connection lost/);
 await renderAct(async()=>button(root,'Reload access settings').props.onClick());
 assert.equal(calls.filter(([action])=>action==='access.set').length,1);
 await renderAct(async()=>root.unmount());
});
test('late previous-chat preview cannot replace current-chat mode',async()=>{
 let root;const waits=new Map();const act=(_,args)=>new Promise(resolve=>waits.set(args.sessionId,resolve));
 const render=id=>React.createElement(AccessMode,{session:{id},act});
 await renderAct(async()=>{root=create(render('old'))});
 await renderAct(async()=>root.update(render('new')));
 await renderAct(async()=>waits.get('new')({accepted:true,result:report('new','full')}));
 await renderAct(async()=>waits.get('old')({accepted:true,result:report('old')}));
 assert.equal(root.root.findByProps({'aria-label':'Access mode'}).props.value,'inherit');
 assert.match(JSON.stringify(root.toJSON()),/Full access/);
 assert.equal(root.root.findByType('strong').children[0],'Full access');
 await renderAct(async()=>root.unmount());
});
test('global settings works with no chat and saves app scope explicitly',async()=>{
 const calls=[];let root;
 const act=async(action,args)=>{calls.push([action,args]);return {accepted:true,result:{mode:action==='access.set'?'full':'ask',source:'app',revision:'global-rev',overrides:{app:{mode:action==='access.set'?'full':'inherit'}}}}};
 await renderAct(async()=>{root=create(React.createElement(AccessMode,{globalOnly:true,act}))});
 assert.deepEqual(calls[0],['access.get',{scope:'app'}]);
 assert.equal(root.root.findAllByProps({'aria-label':'Access scope'}).length,0);
 await renderAct(async()=>root.root.findByProps({'aria-label':'Access mode'}).props.onChange({target:{value:'full'}}));
 await renderAct(async()=>button(root,'Save access preference').props.onClick());
 assert.deepEqual(calls[1],['access.set',{scope:'app',mode:'full',expectedRevision:'global-rev'}]);
 assert.equal(root.root.findByType('strong').children[0],'Full access');
 await renderAct(async()=>root.unmount());
});

test('native and app access disclose OS-permitted file scope without changing access preferences',async()=>{
 for(const globalOnly of [false,true]){
  let root;const calls=[];
  const act=async(action,args)=>{calls.push([action,args]);return {accepted:true,result:report('native')}};
  try{
   await renderAct(async()=>{root=create(React.createElement(AccessMode,{...(globalOnly?{globalOnly:true}:{session:{id:'native'}}),act}))});
   const text=JSON.stringify(root.toJSON());
   assert.match(text,/Supported file tools can use files outside the workspace wherever your operating system account permits/);
   assert.match(text,/overriding configured allowed and blocked folder restrictions/);
   assert.match(text,/Ask when needed restores those restrictions/);
   assert.match(text,/Operating system permissions, account sign-ins and task ownership still apply/);
   assert.deepEqual(calls,[['access.get',globalOnly?{scope:'app'}:{sessionId:'native'}]],'Disclosure is presentation only, never consent to change access');
  }finally{await renderAct(async()=>root?.unmount())}
 }
});

test('external access explains current-request approval separately from remembered agent policy',async()=>{
 let root;const calls=[];
 const act=async(action,args)=>{calls.push([action,args]);return {accepted:true,result:report('external')}};
 await renderAct(async()=>{root=create(React.createElement(AccessMode,{session:{id:'external',externalAgent:{id:'anchor'}},act}))});
 try{
  const text=JSON.stringify(root.toJSON());
  assert.match(text,/Ask when needed shows the agent’s offered approval choices/);
  assert.match(text,/Full access uses Allow once when offered/);
  assert.match(text,/does not save Always choices/);
  assert.doesNotMatch(text,/Permission prompts are not shown/);
  assert.doesNotMatch(text,/Supported file tools can use files outside the workspace|overriding configured allowed and blocked folder restrictions/,'External agents retain their own tools and execution boundary');
  assert.deepEqual(calls,[['access.get',{sessionId:'external'}]],'Rendering does not enable Full access or remembered policy');
 }finally{await renderAct(async()=>root.unmount())}
});

test('mixed room access mode discloses both native Amplifier file access and external agent approval rules',async()=>{
 let root;const calls=[];
 const act=async(action,args)=>{calls.push([action,args]);return {accepted:true,result:report('mixed')}};;
 const mixedSession={
  id:'mixed',
  participants:[
   {id:'local',kind:'native-amplifier',label:'Amplifier',executionSessionId:'exec-1',status:'idle'},
   {id:'soren',kind:'external-acp',label:'Soren',status:'idle'},
  ],
  externalAgent:{label:'Amplifier, Soren',participation:'shared',capabilities:{nativeControls:true},participants:[{id:'soren',label:'Soren'}]},
 };
 await renderAct(async()=>{root=create(React.createElement(AccessMode,{session:mixedSession,act}))});
 try{
  const text=JSON.stringify(root.toJSON());
  assert.match(text,/Supported file tools can use files outside the workspace/);
  assert.match(text,/overriding configured allowed and blocked folder restrictions/);
  assert.match(text,/Ask when needed shows the agent’s offered approval choices/);
  assert.match(text,/Full access uses Allow once when offered/);
  assert.deepEqual(calls,[['access.get',{sessionId:'mixed'}]]);
 }finally{await renderAct(async()=>root.unmount())}
});
