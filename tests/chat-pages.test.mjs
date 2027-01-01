import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act as renderAct} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ChatPages}=await server.ssrLoadModule('/src/chat-pages.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>server.close());
const text=node=>typeof node==='string'?node:(node?.children||[]).map(text).join('');
const inside=(node,ancestor)=>{for(let parent=node.parent;parent;parent=parent.parent)if(parent===ancestor)return true;return false};
for(const failed of [false,true])test(`native ${failed?'failed':'healthy'} chat keeps ordinary facts outside its closed technical disclosure`,async()=>{
 const calls=[],opened=[],session={id:'synthetic-record',runtimeSessionId:'synthetic-runtime',status:failed?'error':'idle',createdAt:1700000000,workspace:'/synthetic/workspace',bundle:'synthetic:bundle',
  ...(failed?{failure:{category:'provider',summary:'Synthetic service unavailable',guidance:'Review the saved problem before continuing.'},error:'Synthetic recorded failure'}:{})};
 const act=async(name,args)=>{calls.push({name,args});return {accepted:true,result:name==='session.inspect'?{historyDirectory:'/synthetic/history',executionDirectory:'/synthetic/execution'}:{}}};
 let root;
 try{
  await renderAct(async()=>{root=create(React.createElement(ChatPages,{page:'session-details',state:{view:{}},session,act,open:page=>opened.push(page)}))});
  const info=root.root.findByProps({className:'a-chat-info'});
  const locations=info.findAllByType('details').find(node=>text(node.findByType('summary'))==='Locations & identifiers');
  assert.equal(locations.props.open,undefined,'The existing native disclosure stays closed by default');
  const copies=info.findAll(node=>node.type==='button'&&/^Copy /.test(node.props['aria-label']||''));
  for(const label of ['session link','app record id','history folder on disk','execution folder']){
   assert.ok(inside(copies.find(node=>node.props['aria-label']==='Copy '+label),locations),label+' remains copyable inside the disclosure');
  }
  assert.match(text(locations),/synthetic-runtime/);assert.match(text(locations),/synthetic-record/);
  assert.ok(inside(info.findAllByType('dt').find(node=>text(node)==='Bundle'),locations));
  for(const label of ['Status','Created'])assert.ok(!inside(info.findAllByType('dt').find(node=>text(node)===label),locations));
  assert.ok(!inside(copies.find(node=>node.props['aria-label']==='Copy workspace / saved settings home'),locations));
  assert.ok(!inside(info.findAllByType('summary').find(node=>text(node)==='Questions & answers'),locations));
  assert.ok(!inside(info.findByType((await server.ssrLoadModule('/src/conversation-usage.jsx')).ConversationUsage),locations));
  const access=info.findAllByType('button').find(node=>text(node)==='Access & approvals');
  assert.ok(!inside(access,locations));await renderAct(async()=>access.props.onClick());assert.deepEqual(opened,['chat-write-files']);
  if(failed){
   const failure=info.findByProps({'aria-label':'Recorded error details'});
   assert.ok(!inside(failure,locations));assert.match(text(failure),/Synthetic service unavailable/);assert.match(text(failure),/Review the saved problem before continuing/);
  }else assert.equal(info.findAllByProps({'aria-label':'Recorded error details'}).length,0);
  assert.equal(calls.filter(call=>call.name==='session.inspect').length,1);
  assert.ok(!calls.some(call=>call.name==='canvas.show'||call.name==='context.inspect'),'No request inspection is opened by rendering Info');
  const inspect=locations.findAllByType('button').find(node=>text(node)==='Inspect last observed model request');
  await renderAct(async()=>inspect.props.onClick());
  assert.deepEqual(calls.filter(call=>call.name==='canvas.show'),[{name:'canvas.show',args:{kind:'context-inspector',sessionId:'synthetic-record'}}]);
  assert.ok(!calls.some(call=>call.name==='context.inspect'),'The existing opener only requests navigation; it does not read request bodies');
 }finally{await renderAct(async()=>root?.unmount())}
});
test('external chat info retains distinct identities and never inspects native history',async()=>{
 const calls=[],session={id:'host-chat',status:'idle',workspace:'/project',externalAgent:{id:'remote',label:'Project assistant',sessionId:'remote-session'}};
 let root;
 try{
  for(const page of ['session-details','chat-models','chat-context','chat-advanced']){
   const element=React.createElement(ChatPages,{page,state:{view:{}},session,act:async(name,args)=>{calls.push({name,args});return {accepted:true}},open:()=>{}});
   await renderAct(async()=>{if(root)root.update(element);else root=create(element)});
   const text=JSON.stringify(root.toJSON());
   assert.match(text,/Project assistant/);assert.match(text,/host-chat/);assert.match(text,/remote-session/);
   assert.equal(root.root.findAllByProps({'data-external-agent-info':true}).length,1);
  }
  assert.deepEqual(calls,[],'No native history, model or context request is made');
 }finally{await renderAct(async()=>root?.unmount())}
});
test('chat info discards old locations and errors immediately and ignores late inspections',async()=>{
 const pending=new Map();
 const act=(name,args)=>name==='session.inspect'?new Promise((resolve,reject)=>pending.set(args.id,{resolve,reject})):Promise.resolve({accepted:true});
 const render=id=>React.createElement(ChatPages,{page:'session-details',state:{view:{}},session:{id,status:'idle',workspace:`/workspace/${id}`},act,open:()=>{}});
 let root;await renderAct(async()=>{root=create(render('a'))});
 await renderAct(async()=>pending.get('a').resolve({result:{historyDirectory:'/history/a',executionDirectory:'/execution/a'}}));
 assert.match(JSON.stringify(root.toJSON()),/\/history\/a/);
 await renderAct(async()=>root.update(render('b')));
 assert.doesNotMatch(JSON.stringify(root.toJSON()),/\/history\/a|\/execution\/a/);
 await renderAct(async()=>pending.get('b').reject(Error('B inspection failed')));
 assert.match(JSON.stringify(root.toJSON()),/B inspection failed/);
 await renderAct(async()=>root.update(render('c')));
 assert.doesNotMatch(JSON.stringify(root.toJSON()),/B inspection failed/);
 await renderAct(async()=>root.update(render('d')));
 await renderAct(async()=>pending.get('c').resolve({result:{historyDirectory:'/history/c'}}));
 assert.doesNotMatch(JSON.stringify(root.toJSON()),/\/history\/c/);
 await renderAct(async()=>pending.get('d').resolve({result:{historyDirectory:'/history/d'}}));
 assert.match(JSON.stringify(root.toJSON()),/\/history\/d/);
 await renderAct(async()=>root.unmount());
});

test('external chat retains explicit Full access without mounting native file settings',async()=>{
 const calls=[],session={id:'host-chat',externalAgent:{id:'remote',label:'Project assistant'}};
 let root;
 const act=async(name,args)=>{calls.push({name,args});return {accepted:true,result:{revision:'access-r1',mode:'ask',source:'default',overrides:{session:{mode:'inherit'},workspace:{mode:'inherit'},app:{mode:'inherit'}}}}};
 try{
  await renderAct(async()=>root=create(React.createElement(ChatPages,{page:'chat-write-files',state:{view:{}},session,act,open:()=>{}})));
  assert.deepEqual(calls,[{name:'access.get',args:{sessionId:'host-chat'}}]);
  await renderAct(async()=>root.root.findByProps({'aria-label':'Access mode'}).props.onChange({target:{value:'full'}}));
  await renderAct(async()=>root.root.findAllByType('button').find(node=>node.children.includes('Save access preference')).props.onClick());
  assert.deepEqual(calls[1],{name:'access.set',args:{sessionId:'host-chat',scope:'session',mode:'full',expectedRevision:'access-r1'}});
  assert.doesNotMatch(JSON.stringify(root.toJSON()),/File restrictions/);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('external navigation never mounts previously visited native pages in the background',async()=>{
 const calls=[],session={id:'external-chat',title:'Project assistant',externalAgent:{id:'remote'}};
 let root;
 const act=async(name,args)=>{calls.push({name,args});return {accepted:true,result:{revision:'r1',mode:'ask',source:'default',overrides:{session:{mode:'inherit'},workspace:{mode:'inherit'},app:{mode:'inherit'}}}}};
 try{
  for(const page of ['session-details','chat-models','chat-rename','chat-write-files','chat-help']){
   await renderAct(async()=>{const element=React.createElement(ChatPages,{page,state:{view:{}},session,act,open:()=>{}});if(root)root.update(element);else root=create(element)});
  }
  assert.deepEqual(calls.filter(call=>call.name!=='diagnostics.report'),[{name:'access.get',args:{sessionId:'external-chat'}}]);
  assert.equal(root.root.findAllByProps({'aria-label':'Access and approvals'}).length,0);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('deep web checks toggle renders for real local chats, dispatches verification.authorize, and handles busy and error states',async()=>{
 const calls=[];
 let pendingResolve=null,failNext=false,root;
 const act=async(name,args)=>{
  calls.push({name,args});
  if(name==='access.get')return {accepted:true,result:{revision:'r1',mode:'ask',source:'default',overrides:{session:{mode:'inherit'},workspace:{mode:'inherit'},app:{mode:'inherit'}}}};
  if(name==='verification.authorize'){
   if(failNext)return {accepted:false,error:'Deep checks could not be updated.'};
   return new Promise(resolve=>{pendingResolve=resolve});
  }
  return {accepted:true,result:{}};
 };
 const baseSession={id:'real-chat',draft:'unsent text',deepVerificationAuthorized:false};
 try{
  await renderAct(async()=>{root=create(React.createElement(ChatPages,{page:'chat-write-files',state:{view:{}},session:baseSession,act,open:()=>{}}))});
  const toggle=()=>root.root.findByProps({'aria-label':'Deep web checks'});
  assert.equal(toggle().props.checked,false);
  assert.equal(toggle().props.disabled,false);
  const rendered=JSON.stringify(root.toJSON());
  assert.match(rendered,/Deep web checks/);
  assert.match(rendered,/Allow Amplifier to spend extra model turns interactively checking web deliverables in this chat\./);
  assert.doesNotMatch(rendered,/Reality Check/i);
  await renderAct(async()=>{void toggle().props.onChange({target:{checked:true}})});
  assert.equal(toggle().props.disabled,true,'Checkbox disables while verification.authorize is in flight');
  assert.deepEqual(calls.filter(c=>c.name==='verification.authorize'),[{name:'verification.authorize',args:{sessionId:'real-chat',authorized:true}}]);
  await renderAct(async()=>{pendingResolve({accepted:true,result:{sessionId:'real-chat',authorized:true}})});
  assert.equal(toggle().props.disabled,false);
  await renderAct(async()=>{root.update(React.createElement(ChatPages,{page:'chat-write-files',state:{view:{}},session:{...baseSession,deepVerificationAuthorized:true},act,open:()=>{}}))});
  assert.equal(toggle().props.checked,true);
  failNext=true;
  await renderAct(async()=>{await toggle().props.onChange({target:{checked:false}})});
  assert.deepEqual(calls.filter(c=>c.name==='verification.authorize').at(-1),{name:'verification.authorize',args:{sessionId:'real-chat',authorized:false}});
  assert.match(JSON.stringify(root.toJSON()),/Deep checks could not be updated\./);
  assert.equal(toggle().props.disabled,false);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('deep web checks toggle is hidden on draft and external-agent chats',async()=>{
 const act=async(name)=>name==='access.get'?{accepted:true,result:{revision:'r1',mode:'ask',source:'default',overrides:{session:{mode:'inherit'},workspace:{mode:'inherit'},app:{mode:'inherit'}}}}:{accepted:true,result:{}};
 for(const session of [null,{id:'',deepVerificationAuthorized:true},{id:'draft-chat',draft:true,deepVerificationAuthorized:true},{id:'ext-chat',externalAgent:{id:'remote',label:'Remote'},deepVerificationAuthorized:true}]){
  let root;
  try{
   await renderAct(async()=>{root=create(React.createElement(ChatPages,{page:'chat-write-files',state:{view:{}},session,act,open:()=>{}}))});
   assert.equal(root.root.findAllByProps({'aria-label':'Deep web checks'}).length,0);
  }finally{await renderAct(async()=>root?.unmount())}
 }
});

test('mixed rooms expose native chat info with participant list and deep web checks',async()=>{
 const act=async(name)=>name==='access.get'
  ?{accepted:true,result:{revision:'r1',mode:'ask',source:'default',overrides:{session:{mode:'inherit'},workspace:{mode:'inherit'},app:{mode:'inherit'}}}}
  :{accepted:true,result:{}};
 const mixedSession={
  id:'mixed-chat',
  status:'idle',
  deepVerificationAuthorized:false,
  participants:[
   {id:'local',kind:'native-amplifier',label:'Amplifier',executionSessionId:'exec-1',status:'idle'},
   {id:'soren',kind:'external-acp',label:'Soren',status:'idle'},
  ],
  externalAgent:{
   label:'Amplifier, Soren',
   participation:'shared',
   capabilities:{text:true,stop:true,nativeControls:true},
   participants:[{id:'soren',label:'Soren',status:'idle'}],
  },
 };
 let root;
 try{
  await renderAct(async()=>{root=create(React.createElement(ChatPages,{page:'session-details',state:{view:{}},session:mixedSession,act,open:()=>{}}))});
  const infoText=JSON.stringify(root.toJSON());
  assert.match(infoText,/Participants/);
  assert.match(infoText,/Amplifier, Soren/);
  assert.doesNotMatch(infoText,/manages its model, tools and execution/);
  await renderAct(async()=>{root.update(React.createElement(ChatPages,{page:'chat-write-files',state:{view:{}},session:mixedSession,act,open:()=>{}}))});
  assert.equal(root.root.findAllByProps({'aria-label':'Deep web checks'}).length,1);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('canonical external-only session without externalAgent renders chat info safely without throwing',async()=>{
 const canonicalExt={
  id:'canon-ext-1',
  status:'idle',
  workspace:'/ws',
  participants:[{id:'soren',kind:'external-acp',label:'Soren',executionSessionId:'remote-s1',status:'idle'}],
 };
 let root;
 try{
  await renderAct(async()=>{root=create(React.createElement(ChatPages,{page:'session-details',state:{view:{}},session:canonicalExt,act:async()=>({accepted:true,result:{}}),open:()=>{}}))});
  const text=JSON.stringify(root.toJSON());
  assert.match(text,/Soren/);
  assert.match(text,/manages its model, tools and execution/);
  assert.match(text,/remote-s1/);
 }finally{await renderAct(async()=>root?.unmount())}
});
