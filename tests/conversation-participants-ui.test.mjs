import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act as renderAct} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ConversationParticipants}=await server.ssrLoadModule('/src/conversation-participants.jsx');
const {ChatPages}=await server.ssrLoadModule('/src/chat-pages.jsx');
const {ChatOverview}=await server.ssrLoadModule('/src/work-overview.jsx');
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
  assert.deepEqual(calls,[]);
  const details=root.root.findByType('details');
  assert.equal(details.props.open,false);
  assert.equal(root.root.findAllByProps({'data-action':'conversation.participants.remove'}).length,0);

  await renderAct(async()=>{details.props.onToggle({currentTarget:{open:true}})});
  assert.deepEqual(calls,[{name:'externalAgents.list',args:{}}]);
  const options=root.root.findByType('select').findAllByType('option').map(o=>o.props.value);
  assert.deepEqual(options,['soren','nova']);

  await renderAct(async()=>{root.root.findByType('select').props.onChange({target:{value:'nova'}})});
  const addBtn=root.root.findByProps({'data-action':'conversation.participants.add'});
  await renderAct(async()=>{await addBtn.props.onClick()});
  assert.deepEqual(calls[1],{name:'conversation.participants.add',args:{sessionId:'chat-1',externalAgentId:'nova'}});
  assert.match(text(root.root.findByType('details')),/Added Nova\./);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('external-only chat can add Amplifier and mixed room can remove a participant with exact payloads',async()=>{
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
  assert.deepEqual(
   calls.find(c=>c.name==='conversation.participants.add'),
   {name:'conversation.participants.add',args:{sessionId:'ext-1',includeLocalAgent:true}},
  );

  await renderAct(async()=>{root.update(React.createElement(ChatPages,{page:'session-details',state:{view:{}},session:mixedSession,act,open:()=>{}}))});
  const mixDetails=root.root.findAllByType('details').find(d=>text(d.findByType('summary'))==='Participants (2)');
  await renderAct(async()=>{mixDetails.props.onToggle({currentTarget:{open:true}})});
  const removeSoren=mixDetails.findByProps({'aria-label':'Remove Soren'});
  await renderAct(async()=>{await removeSoren.props.onClick()});
  assert.deepEqual(
   calls.find(c=>c.name==='conversation.participants.remove'),
   {name:'conversation.participants.remove',args:{sessionId:'mix-1',participantId:'soren'}},
  );
 }finally{await renderAct(async()=>root?.unmount())}
});

test('shared-external rooms, reserved local ID, and missing-workspace chats enforce membership bounds',async()=>{
 const calls=[];
 const sharedExternal={
  id:'sh-1',status:'idle',sessionKind:'root',workspace:'/work/proj',
  externalAgent:{participation:'shared',participants:[{id:'soren',label:'Soren'},{id:'nova',label:'Nova'}]},
 };
 const reservedLocal={
  id:'res-1',status:'idle',sessionKind:'root',workspace:'/work/proj',
  externalAgent:{id:'local',label:'External Local'},
 };
 const noWorkspace={id:'nw-1',status:'idle',sessionKind:'root',workspace:''};
 const act=async(name,args)=>{calls.push({name,args});return {accepted:true,result:{agents:[{id:'soren',label:'Soren'},{id:'echo',label:'Echo'}]}}};
 let root;
 try{
  await renderAct(async()=>{root=create(React.createElement(ConversationParticipants,{session:sharedExternal,state:{},act}))});
  await renderAct(async()=>{root.root.findByType('details').props.onToggle({currentTarget:{open:true}})});
  assert.equal(root.root.findAllByProps({'data-action':'conversation.participants.remove'}).length,2);
  assert.ok(root.root.findAllByType('button').some(b=>text(b)==='Add Amplifier'));
  assert.deepEqual(root.root.findByType('select').findAllByType('option').map(o=>o.props.value),['echo']);

  await renderAct(async()=>{root.update(React.createElement(ConversationParticipants,{session:reservedLocal,state:{},act}))});
  assert.equal(root.root.findAllByType('button').some(b=>text(b)==='Add Amplifier'),false);

  calls.length=0;
  await renderAct(async()=>{root.update(React.createElement(ConversationParticipants,{session:noWorkspace,state:{},act}))});
  assert.deepEqual(calls,[]);
  assert.match(text(root.root.findByType('details')),/Choose a workspace/);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('ownership-blocked, pendingConfiguration, archived, read-only, non-root, managed and working chats block edits',async()=>{
 const calls=[];
 const act=async(name,args)=>{calls.push({name,args});return {accepted:true,result:{agents:[{id:'nova',label:'Nova'}]}}};
 const cases=[
  {label:'ownership-blocked',session:{id:'o-1',status:'idle',sessionKind:'root',workspace:'/w',ownership:{status:'yielded'}},state:{}},
  {label:'archived-org',session:{id:'ar-1',status:'idle',sessionKind:'root',workspace:'/w'},state:{conversationOrganization:{archived:{'ar-1':true}}}},
  {label:'read-only',session:{id:'ro-1',status:'idle',sessionKind:'root',workspace:'/w',historyReadOnlyReason:'Read only'},state:{}},
  {label:'non-root',session:{id:'nr-1',status:'idle',sessionKind:'subagent',workspace:'/w'},state:{}},
 ];
 let root;
 try{
  for(const item of cases){
   calls.length=0;
   await renderAct(async()=>{
    if(root)root.update(React.createElement(ConversationParticipants,{session:item.session,state:item.state,act}));
    else root=create(React.createElement(ConversationParticipants,{session:item.session,state:item.state,act}));
   });
   await renderAct(async()=>{root.root.findByType('details').props.onToggle({currentTarget:{open:true}})});
   assert.deepEqual(calls,[],`${item.label} should not load external agent catalog`);
   assert.equal(root.root.findAllByProps({'data-action':'conversation.participants.add'}).length,0,item.label);
   assert.equal(root.root.findAllByProps({'data-action':'conversation.participants.remove'}).length,0,item.label);
  }

  // Managed chat shows promote guidance without fetching catalog.
  calls.length=0;
  await renderAct(async()=>{root.update(React.createElement(ConversationParticipants,{session:{id:'m-1',status:'idle',sessionKind:'root',location:{kind:'managed'},workspace:'/managed/m-1'},state:{},act}))});
  assert.deepEqual(calls,[]);
  assert.match(text(root.root.findByType('details')),/Promote this chat to a workspace/);

  // pendingConfiguration and working status disable mutation buttons.
  for(const busy of [{status:'working'},{status:'idle',pendingConfiguration:{bundle:'other'}}]){
   const sess={
    id:'b-1',sessionKind:'root',workspace:'/w',...busy,
    participants:[{id:'local',kind:'native-amplifier',label:'Amplifier'},{id:'soren',kind:'external-acp',label:'Soren'}],
    externalAgent:{participation:'shared',participants:[{id:'soren',label:'Soren'}],capabilities:{nativeControls:true}},
   };
   await renderAct(async()=>{root.update(React.createElement(ConversationParticipants,{session:sess,state:{},act}))});
   assert.match(text(root.root.findByType('details')),/Wait for active work to finish/);
   for(const btn of root.root.findAllByProps({'data-action':'conversation.participants.remove'})){
    assert.equal(btn.props.disabled,true);
   }
  }
 }finally{await renderAct(async()=>root?.unmount())}
});

test('catalog errors retry cleanly, mutation errors display inline, single-flight and unmount/session-switch fences hold',async()=>{
 let failCatalog=true;
 let resolveMutation;
 const calls=[];
 const act=async(name,args)=>{
  calls.push({name,args});
  if(name==='externalAgents.list'){
   if(failCatalog){failCatalog=false;return {accepted:false,error:'Catalog offline'}}
   return {accepted:true,result:{agents:[{id:'soren',label:'Soren'}]}};
  }
  if(args.externalAgentId==='soren'&&!resolveMutation){
   return new Promise(resolve=>{resolveMutation=resolve});
  }
  return {accepted:false,error:'Resolve pending approvals first.'};
 };
 const s1={id:'s-1',status:'idle',sessionKind:'root',workspace:'/w'};
 const s2={id:'s-2',status:'idle',sessionKind:'root',workspace:'/w'};
 let root;
 try{
  await renderAct(async()=>{root=create(React.createElement(ConversationParticipants,{session:s1,state:{},act}))});
  await renderAct(async()=>{root.root.findByType('details').props.onToggle({currentTarget:{open:true}})});
  assert.match(text(root.root.findByType('details')),/Catalog offline/);
  const retryBtn=root.root.findAllByType('button').find(b=>text(b)==='Retry');
  await renderAct(async()=>{await retryBtn.props.onClick()});
  assert.deepEqual(root.root.findByType('select').findAllByType('option').map(o=>o.props.value),['soren']);

  // Single-flight: clicking twice while in flight dispatches only once.
  const addBtn=root.root.findByProps({'data-action':'conversation.participants.add'});
  await renderAct(async()=>{addBtn.props.onClick();addBtn.props.onClick()});
  assert.equal(calls.filter(c=>c.name==='conversation.participants.add').length,1);

  // Switching sessions before the promise resolves fences the late reply.
  await renderAct(async()=>{root.update(React.createElement(ConversationParticipants,{session:s2,state:{},act}))});
  await renderAct(async()=>{resolveMutation({accepted:true,result:{}})});
  assert.doesNotMatch(text(root.root.findByType('details')),/Added Soren/);

  // Explicit refusal displays role="alert" inline.
  const addBtn2=root.root.findByProps({'data-action':'conversation.participants.add'});
  await renderAct(async()=>{await addBtn2.props.onClick()});
  assert.match(text(root.root.findByProps({role:'alert'})),/Resolve pending approvals first\./);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('ChatOverview surfaces inline Participants Add/Remove without duplicates on real external:<id> summaries, quick actions, Access & settings, and error banners',async()=>{
 const calls=[];
 const extSession={
  id:'soren-1',title:'Soren Chat',status:'idle',sessionKind:'root',workspace:'/work/soren',
  externalAgent:{id:'soren',label:'Soren'},
  // Real host shape from chat_agents.py::_external_entry uses external:<id>.
  agentSummary:{primary:{id:'external:soren',label:'Soren'},participants:[],participantsKnown:true},
 };
 const mixedPreTurn={
  id:'mix-ov-1',title:'Mixed Chat',status:'idle',sessionKind:'root',workspace:'/work/soren',bundle:'work-amp-dev',
  participants:[
   {id:'local',kind:'native-amplifier',label:'Amplifier',status:'idle'},
   {id:'soren',kind:'external-acp',label:'Soren',status:'idle'},
  ],
  externalAgent:{label:'Amplifier, Soren',participation:'shared',participants:[{id:'soren',label:'Soren',status:'idle'}],capabilities:{nativeControls:true}},
  // Newly-added Soren before its first turn (not yet in agentSummary.participants).
  agentSummary:{primary:{id:'work-amp-dev',label:'Work · Amplifier development'},participants:[],participantsKnown:true},
  error:'Tool execution failed',
 };
 const mixedAfterTurn={
  ...mixedPreTurn,
  id:'mix-ov-2',
  error:null,
  agentSummary:{
   primary:{id:'work-amp-dev',label:'Work · Amplifier development'},
   participants:[{id:'external:soren',label:'Soren',count:2}],
   participantsKnown:true,
  },
 };
 const sharedExternalRoom={
  id:'sh-ov-1',title:'Shared External',status:'idle',sessionKind:'root',workspace:'/work/soren',
  participants:[
   {id:'soren',kind:'external-acp',label:'Soren',status:'idle',error:'Agent disconnected'},
   {id:'nova',kind:'external-acp',label:'Nova',status:'idle'},
  ],
  agentSummary:{
   primary:null,
   participants:[{id:'external:soren',label:'Soren',count:1},{id:'external:nova',label:'Nova',count:1}],
   participantsKnown:true,
  },
 };
 const mixedNullPrimaryWithExplorer={
  id:'mix-null-1',title:'Mixed Without Bundle Primary',status:'idle',sessionKind:'root',workspace:'/work/soren',
  participants:[
   {id:'local',kind:'native-amplifier',label:'Amplifier',status:'idle'},
   {id:'soren',kind:'external-acp',label:'Soren',status:'idle'},
  ],
  agentSummary:{
   primary:null,
   participants:[{id:'external:soren',label:'Soren',count:1},{id:'foundation:explorer',label:'Explorer',count:3}],
   participantsKnown:true,
  },
 };
 const act=async(name,args)=>{
  calls.push({name,args});
  if(name==='externalAgents.list')return {accepted:true,result:{agents:[{id:'soren',label:'Soren'},{id:'nova',label:'Nova'}]}};
  return {accepted:true,result:{}};
 };
 const stateFor=session=>({
  selectedSessionId:session.id,
  selectedWorkspaceId:'ws-1',
  pinnedSessionIds:[],
  sessions:[session],
  workspaces:[{id:'ws-1',name:'Soren',path:'/work/soren'}],
  view:{canvasDraft:{library:true}},
  client:{hostInstanceId:'h1'},
 });
 let root;
 try{
  // 1. External-only chat with real external:<id> primary: exact 1 row ("1 agent"), no duplicate, no Remove.
  await renderAct(async()=>{root=create(React.createElement(ChatOverview,{state:stateFor(extSession),act,changeDraft:()=>{}}))});
  assert.deepEqual(calls,[]);
  const extPart=root.root.findByProps({'data-overview-section':'participants'});
  assert.match(text(extPart),/1 agent/);
  assert.equal(extPart.findAllByProps({'data-action':'view.update'}).length,1);
  assert.equal(extPart.findAllByProps({'data-action':'conversation.participants.remove'}).length,0);
  assert.equal(root.root.findAllByProps({'data-overview-action':'share'}).length,0);
  assert.equal(root.root.findAllByProps({'data-overview-action':'chat-settings'}).length,0);
  assert.equal(root.root.findAllByProps({'data-overview-action':'access-approvals'}).length,1);

  await renderAct(async()=>{root.root.findByProps({'data-overview-action':'participants-add-toggle'}).props.onClick()});
  assert.deepEqual(calls,[{name:'externalAgents.list',args:{}}]);
  const panel=root.root.findByProps({'data-overview-participants-panel':true});
  const addAmp=panel.findAllByType('button').find(b=>text(b)==='Add Amplifier');
  assert.ok(addAmp);
  await renderAct(async()=>{await addAmp.props.onClick()});
  assert.deepEqual(calls[1],{name:'conversation.participants.add',args:{sessionId:'soren-1',includeLocalAgent:true}});

  // Quick actions + Access & approvals dispatch exact panels/actions.
  await renderAct(async()=>{root.root.findByProps({'data-overview-action':'rename'}).props.onClick()});
  assert.deepEqual(calls.at(-1),{name:'view.update',args:{patch:{panel:'chat-rename'}}});
  await renderAct(async()=>{root.root.findByProps({'data-overview-action':'pin'}).props.onClick()});
  assert.deepEqual(calls.at(-1),{name:'session.pin',args:{id:'soren-1',pinned:true}});
  await renderAct(async()=>{root.root.findByProps({'data-overview-action':'info'}).props.onClick()});
  assert.deepEqual(calls.at(-1),{name:'view.update',args:{patch:{panel:'session-details'}}});
  await renderAct(async()=>{root.root.findByProps({'data-overview-action':'access-approvals'}).props.onClick()});
  assert.deepEqual(calls.at(-1),{name:'view.update',args:{patch:{panel:'chat-write-files'}}});

  // 2. Mixed chat before Soren's first turn: 2 rows, non-nested sibling Remove buttons, Share visible, Chat settings, Error details.
  calls.length=0;
  await renderAct(async()=>{root.update(React.createElement(ChatOverview,{state:stateFor(mixedPreTurn),act,changeDraft:()=>{}}))});
  const partSection=root.root.findByProps({'data-overview-section':'participants'});
  assert.match(text(partSection),/2 in conversation/);
  assert.equal(partSection.findAllByProps({'data-action':'view.update'}).length,2);
  const removeBtns=partSection.findAllByProps({'data-action':'conversation.participants.remove'});
  assert.equal(removeBtns.length,2);
  // Assert filter and remove buttons are never nested inside each other.
  for(const filterBtn of partSection.findAllByProps({'data-action':'view.update'})){
   assert.equal(filterBtn.findAllByType('button').length,1);
  }
  const removeSoren=partSection.findByProps({'aria-label':'Remove Soren'});
  await renderAct(async()=>{await removeSoren.props.onClick()});
  assert.deepEqual(calls[0],{name:'conversation.participants.remove',args:{sessionId:'mix-ov-1',participantId:'soren'}});
  assert.match(text(partSection),/Removed Soren\./);
  assert.equal(root.root.findAllByProps({'data-overview-action':'share'}).length,1);
  await renderAct(async()=>{root.root.findByProps({'data-overview-action':'share'}).props.onClick()});
  assert.deepEqual(calls.at(-1),{name:'view.update',args:{patch:{panel:'chat-share'}}});
  await renderAct(async()=>{root.root.findByProps({'data-overview-action':'chat-settings'}).props.onClick()});
  assert.deepEqual(calls.at(-1),{name:'view.update',args:{patch:{panel:'chat-advanced'}}});
  await renderAct(async()=>{root.root.findByProps({'data-overview-action':'error-details'}).props.onClick()});
  assert.deepEqual(calls.at(-1),{name:'view.update',args:{patch:{panel:'chat-error'}}});

  // 3. Mixed chat AFTER Soren's first turn (external:soren in agentSummary.participants): still exact 2 rows, no duplicate.
  await renderAct(async()=>{root.update(React.createElement(ChatOverview,{state:stateFor(mixedAfterTurn),act,changeDraft:()=>{}}))});
  const afterPart=root.root.findByProps({'data-overview-section':'participants'});
  assert.match(text(afterPart),/2 in conversation/);
  assert.equal(afterPart.findAllByProps({'data-action':'view.update'}).length,2);
  assert.equal(afterPart.findAllByProps({'data-action':'conversation.participants.remove'}).length,2);

  // 4. Canonical participants-only external room (no session.externalAgent): exact 2 rows, Share hidden, participant error opens session-details.
  calls.length=0;
  await renderAct(async()=>{root.update(React.createElement(ChatOverview,{state:stateFor(sharedExternalRoom),act,changeDraft:()=>{}}))});
  const shPart=root.root.findByProps({'data-overview-section':'participants'});
  assert.match(text(shPart),/2 in conversation/);
  assert.equal(shPart.findAllByProps({'data-action':'view.update'}).length,2);
  assert.equal(shPart.findAllByProps({'data-action':'conversation.participants.remove'}).length,2);
  assert.equal(root.root.findAllByProps({'data-overview-action':'share'}).length,0);
  await renderAct(async()=>{root.root.findByProps({'data-overview-action':'error-details'}).props.onClick()});
  assert.deepEqual(calls.at(-1),{name:'view.update',args:{patch:{panel:'session-details'}}});

  // 5. Mixed chat with primary:null and historical Explorer: Explorer is NOT removable, Amplifier is appended with participantId 'local'.
  calls.length=0;
  await renderAct(async()=>{root.update(React.createElement(ChatOverview,{state:stateFor(mixedNullPrimaryWithExplorer),act,changeDraft:()=>{}}))});
  const nullPart=root.root.findByProps({'data-overview-section':'participants'});
  assert.equal(nullPart.findAllByProps({'aria-label':'Remove Explorer'}).length,0);
  const removeAmp=nullPart.findByProps({'aria-label':'Remove Amplifier'});
  await renderAct(async()=>{await removeAmp.props.onClick()});
  assert.deepEqual(calls[0],{name:'conversation.participants.remove',args:{sessionId:'mix-null-1',participantId:'local'}});

  // 6. Mixed chat falling back directly to session.participants (empty agentSummary): exact 2 rows (no duplicate Amplifier) and 2 Remove buttons.
  calls.length=0;
  const mixedFallback={
   id:'mix-fallback-1',title:'Mixed Fallback',status:'idle',sessionKind:'root',workspace:'/work/soren',
   participants:[
    {id:'local',kind:'native-amplifier',label:'Amplifier',status:'idle'},
    {id:'soren',kind:'external-acp',label:'Soren',status:'idle'},
   ],
   agentSummary:{primary:null,participants:[],participantsKnown:true},
  };
  await renderAct(async()=>{root.update(React.createElement(ChatOverview,{state:stateFor(mixedFallback),act,changeDraft:()=>{}}))});
  const fbPart=root.root.findByProps({'data-overview-section':'participants'});
  assert.match(text(fbPart),/2 in conversation/);
  assert.equal(fbPart.findAllByProps({'data-action':'view.update'}).length,2);
  assert.equal(fbPart.findAllByProps({'data-action':'conversation.participants.remove'}).length,2);
  await renderAct(async()=>{await fbPart.findByProps({'aria-label':'Remove Amplifier'}).props.onClick()});
  assert.deepEqual(calls[0],{name:'conversation.participants.remove',args:{sessionId:'mix-fallback-1',participantId:'local'}});
 }finally{await renderAct(async()=>root?.unmount())}
});
