import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act as renderAct} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ConversationParticipants}=await server.ssrLoadModule('/src/conversation-participants.jsx');
const {ChatPages}=await server.ssrLoadModule('/src/chat-pages.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>server.close());

const text=node=>typeof node==='string'?node:(node?.children||[]).map(text).join('');

test('native workspace chat opens Participants disclosure, loads catalog lazily, and adds an external agent',async()=>{
 const calls=[];
 const session={id:'chat-1',status:'idle',sessionKind:'root',workspace:'/work/proj'};
 const act=async(name,args)=>{
  calls.push({name,args});
  if(name==='externalAgents.list'){
   return {accepted:true,result:{agents:[{id:'soren',label:'Soren'},{id:'nova',label:'Nova'},{id:'local',label:'Bad Local'}]}};
  }
  return {accepted:true,result:{sessionId:session.id,participants:[]}};
 };
 let root;
 try{
  await renderAct(async()=>{root=create(React.createElement(ConversationParticipants,{session,state:{client:{hostInstanceId:'h1'}},act}))});
  // Stays closed by default and makes zero requests until opened.
  assert.deepEqual(calls,[]);
  const details=root.root.findByType('details');
  assert.equal(details.props.open,false);
  assert.equal(root.root.findAllByProps({'data-action':'conversation.participants.remove'}).length,0);

  await renderAct(async()=>{details.props.onToggle({currentTarget:{open:true}})});
  assert.deepEqual(calls,[{name:'externalAgents.list',args:{}}]);
  // Reserved 'local' external ID is filtered out of the add dropdown.
  const options=root.root.findByType('select').findAllByType('option').map(o=>o.props.value);
  assert.deepEqual(options,['soren','nova']);

  await renderAct(async()=>{root.root.findByType('select').props.onChange({target:{value:'nova'}})});
  const addBtn=root.root.findByProps({'data-action':'conversation.participants.add'});
  await renderAct(async()=>{await addBtn.props.onClick()});
  assert.deepEqual(calls[1],{name:'conversation.participants.add',args:{sessionId:'chat-1',externalAgentId:'nova'}});
  assert.match(text(root.root.findByType('details')),/Added Nova\./);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('external-only chat can add Amplifier and mixed room can remove a participant',async()=>{
 const calls=[];
 const extSession={id:'ext-1',status:'idle',sessionKind:'root',workspace:'/work/proj',externalAgent:{id:'soren',label:'Soren'}};
 const mixedSession={
  id:'mix-1',status:'idle',sessionKind:'root',workspace:'/work/proj',
  participants:[
   {id:'local',kind:'native-amplifier',label:'Amplifier',status:'idle'},
   {id:'soren',kind:'external-acp',label:'Soren',status:'idle'},
  ],
  externalAgent:{label:'Amplifier, Soren',participation:'shared',participants:[{id:'soren',label:'Soren',status:'idle'}],capabilities:{nativeControls:true}},
 };
 const act=async(name,args)=>{
  calls.push({name,args});
  if(name==='externalAgents.list')return {accepted:true,result:{agents:[{id:'soren',label:'Soren'}]}};
  return {accepted:true,result:{}};
 };
 let root;
 try{
  await renderAct(async()=>{root=create(React.createElement(ChatPages,{page:'session-details',state:{view:{}},session:extSession,act,open:()=>{}}))});
  const details=root.root.findAllByType('details').find(d=>text(d.findByType('summary')).startsWith('Participants'));
  await renderAct(async()=>{details.props.onToggle({currentTarget:{open:true}})});
  const addAmp=details.findAllByType('button').find(b=>text(b)==='Add Amplifier');
  assert.ok(addAmp);
  await renderAct(async()=>{await addAmp.props.onClick()});
  assert.ok(calls.some(c=>c.name==='conversation.participants.add'&&c.args.sessionId==='ext-1'&&c.args.includeLocalAgent===true));

  await renderAct(async()=>{root.update(React.createElement(ChatPages,{page:'session-details',state:{view:{}},session:mixedSession,act,open:()=>{}}))});
  const mixDetails=root.root.findAllByType('details').find(d=>text(d.findByType('summary'))==='Participants (2)');
  await renderAct(async()=>{mixDetails.props.onToggle({currentTarget:{open:true}})});
  const removeSoren=mixDetails.findByProps({'aria-label':'Remove Soren'});
  await renderAct(async()=>{await removeSoren.props.onClick()});
  assert.ok(calls.some(c=>c.name==='conversation.participants.remove'&&c.args.sessionId==='mix-1'&&c.args.participantId==='soren'));
 }finally{await renderAct(async()=>root?.unmount())}
});

test('managed and working chats disable participant mutations with clear guidance',async()=>{
 const calls=[];
 const managed={id:'m-1',status:'idle',sessionKind:'root',location:{kind:'managed'},workspace:'/managed/m-1'};
 const working={
  id:'w-1',status:'working',sessionKind:'root',workspace:'/work/proj',
  participants:[
   {id:'local',kind:'native-amplifier',label:'Amplifier',status:'working'},
   {id:'soren',kind:'external-acp',label:'Soren',status:'idle'},
  ],
  externalAgent:{participation:'shared',participants:[{id:'soren',label:'Soren'}],capabilities:{nativeControls:true}},
 };
 const act=async(name,args)=>{calls.push({name,args});return {accepted:true,result:{agents:[{id:'nova',label:'Nova'}]}}};
 let root;
 try{
  await renderAct(async()=>{root=create(React.createElement(ConversationParticipants,{session:managed,state:{},act}))});
  await renderAct(async()=>{root.root.findByType('details').props.onToggle({currentTarget:{open:true}})});
  assert.deepEqual(calls,[]);
  assert.match(text(root.root.findByType('details')),/Promote this chat to a workspace/);

  await renderAct(async()=>{root.update(React.createElement(ConversationParticipants,{session:working,state:{},act}))});
  await renderAct(async()=>{root.root.findByType('details').props.onToggle({currentTarget:{open:true}})});
  assert.match(text(root.root.findByType('details')),/Wait for active work to finish/);
  for(const btn of root.root.findAllByProps({'data-action':'conversation.participants.remove'})){
   assert.equal(btn.props.disabled,true);
  }
 }finally{await renderAct(async()=>root?.unmount())}
});
