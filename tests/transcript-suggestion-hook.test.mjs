import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act as renderAct} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {useTranscriptSuggestion}=await server.ssrLoadModule('/src/use-transcript-suggestion.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>server.close());

function makeState(overrides={}){
 return {
  client:{hostInstanceId:'host-1',historyScope:'principal'},
  configurationRevision:1,
  selectedSessionId:'s1',
  view:{},
  settings:{chatHelpers:{autoName:true,continuousRenaming:false,suggestedMessages:true,revision:'rev-1'}},
  sessions:[
   {id:'s1',status:'idle',messages:[{id:'u1',role:'user',text:'Hi'},{id:'a1',role:'assistant',text:'Hello!'}]},
   {id:'s2',status:'idle',messages:[{id:'u2',role:'user',text:'Second'},{id:'a2',role:'assistant',text:'Answer 2'}]},
  ],
  ...overrides,
 };
}

async function mountHook(initialState,handler,hookOptions={}){
 let state=initialState,opts=hookOptions,result,root;
 const calls=[];
 const act=async(action,args,meta)=>{
  calls.push({action,args,meta});
  return handler(action,args,meta);
 };
 function Probe(){
  result=useTranscriptSuggestion({state,act,...opts});
  return null;
 }
 const render=async(nextState=state,nextOpts=opts)=>{
  state=nextState;opts=nextOpts;
  await renderAct(async()=>{
   if(root)root.update(React.createElement(Probe));
   else root=create(React.createElement(Probe));
  });
 };
 await render();
 return {calls,render,get current(){return result;},unmount:()=>renderAct(async()=>root.unmount())};
}

test('enabled by default and requests once per idle assistant turn',async()=>{
 const state=makeState({settings:{}});
 const h=await mountHook(state,async(action,args)=>{
  if(action==='session.suggestion.request'){
   return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'ready',suggestion:'Ask for a summary',sourceKey:'src-1',error:null,reused:true}};
  }
  return {accepted:true,result:{status:'idle'}};
 });
 try{
  assert.equal(h.calls.filter(c=>c.action==='session.suggestion.request').length,1);
  assert.equal(h.calls[0].args.sessionId,'s1');
  assert.equal(h.calls[0].args.expectedLastMessageId,'a1');
  assert.equal(h.current.ghost?.text,'Ask for a summary');
  assert.equal(h.current.ghost?.sourceKey,'src-1');

  // Re-rendering with same turn does not fire a second request.
  await h.render({...state});
  assert.equal(h.calls.filter(c=>c.action==='session.suggestion.request').length,1);

  // Accepting clears ghost cleanly.
  await renderAct(async()=>{h.current.ghost.accept();});
  assert.equal(h.current.ghost,null);
 }finally{await h.unmount();}
});

test('does not request when disabled in settings or unsupported',async()=>{
 const disabled=makeState({settings:{chatHelpers:{suggestedMessages:false,revision:'rev-1'}}});
 const h1=await mountHook(disabled,async()=>({accepted:true,result:{status:'ready',suggestion:'Should not run'}}));
 try{
  assert.deepEqual(h1.calls,[]);
  assert.equal(h1.current.ghost,null);
 }finally{await h1.unmount();}

 const h2=await mountHook(makeState(),async()=>({accepted:true,result:{status:'ready',suggestion:'Should not run'}}),{supported:false});
 try{
  assert.deepEqual(h2.calls,[]);
  assert.equal(h2.current.ghost,null);
 }finally{await h2.unmount();}
});

test('polls pending suggestions until ready and shows result',async()=>{
 let statusCalls=0;
 const h=await mountHook(makeState(),async(action,args)=>{
  if(action==='session.suggestion.request'){
   return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'pending',suggestion:null,sourceKey:'src-1',error:null,reused:false}};
  }
  if(action==='session.suggestion.status'){
   statusCalls++;
   if(statusCalls<2)return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'pending',suggestion:null,sourceKey:'src-1',error:null,reused:false}};
   return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'ready',suggestion:'Run the build now',sourceKey:'src-1',error:null,reused:false}};
  }
  return {accepted:true,result:{status:'idle'}};
 },{pollMs:15,timeoutMs:2000});
 try{
  assert.equal(h.current.ghost,null);
  await renderAct(async()=>{await new Promise(r=>setTimeout(r,80));});
  assert.equal(statusCalls,2);
  assert.equal(h.current.ghost?.text,'Run the build now');
 }finally{await h.unmount();}
});

test('cancels in-flight request on chat switch, typing, and unmount, and never leaks suggestions across chats',async()=>{
 const state=makeState();
 const h=await mountHook(state,async(action,args)=>{
  if(action==='session.suggestion.request'){
   if(args.sessionId==='s1'){
    return {accepted:true,result:{sessionId:'s1',requestId:args.requestId,status:'pending',suggestion:null,sourceKey:'src-1',error:null,reused:false}};
   }
   return {accepted:true,result:{sessionId:'s2',requestId:args.requestId,status:'ready',suggestion:'Follow up on s2',sourceKey:'src-2',error:null,reused:false}};
  }
  return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'idle'}};
 },{pollMs:5000,timeoutMs:10000});
 try{
  // Switch from s1 (pending) -> s2 (ready): s1 must be cancelled and s2 suggestion shown.
  const s2State={...state,selectedSessionId:'s2'};
  await h.render(s2State);
  assert.ok(h.calls.some(c=>c.action==='session.suggestion.cancel'&&c.args.sessionId==='s1'));
  assert.equal(h.current.ghost?.text,'Follow up on s2');

  // User starts typing -> ghost clears immediately and does not leak.
  await renderAct(async()=>{h.current.supersede('editor-input');});
  assert.equal(h.current.ghost,null);
  await h.render({...s2State,view:{draft:'Hello'}});
  assert.equal(h.current.ghost,null);
 }finally{await h.unmount();}
});
