import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {chatPage,chatAgentOptions,normalizeAgentSummary} from '../src/chat-navigation.js';

const vite=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ChatOverview}=await vite.ssrLoadModule('/src/work-overview.jsx');
const {ChatList,ChatSearch}=await vite.ssrLoadModule('/src/shell/navigation-components.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>vite.close());

function makeSession(overrides={}){
 return {
  id:'chat-1',
  title:'Release prep',
  workspaceId:'ws-1',
  workspace:'/work/alpha',
  navigationActivityAt:1_700_000_000,
  messages:[{id:'m1',role:'user',content:'Check draft',attachments:[{id:'a1',name:'Spec.md'}]}],
  workers:[],
  artifacts:[],
  ...overrides
 };
}

function makeState(overrides={}){
 const sessions=overrides.sessions||[makeSession()];
 return {
  selectedWorkspaceId:'ws-1',
  selectedSessionId:sessions[0]?.id||null,
  workspaces:[{id:'ws-1',name:'Alpha',path:'/work/alpha',available:true}],
  workspaceShortcuts:[{workspaceId:'ws-1',name:'Alpha',path:'/work/alpha',available:true}],
  sessions,
  view:{canvasDraft:{}},
  ...overrides
 };
}

test('ChatOverview omits Workspace and Activity sections while preserving Outputs, Sources, Context inspector, and Agents',()=>{
 const state=makeState({
  sessions:[
   makeSession({
    agentSummary:{
     primary:{id:'work',label:'Amplifier'},
     participants:[{id:'codex',label:'Codex',count:2}],
     participantsKnown:true,
     nonDefault:true
    }
   })
  ]
 });
 const html=renderToStaticMarkup(React.createElement(ChatOverview,{state,act:()=>{},changeDraft:()=>{}}));
 assert.match(html,/Context inspector/);
 assert.match(html,/data-overview-section="outputs"/);
 assert.match(html,/data-overview-section="sources"/);
 assert.match(html,/data-overview-section="agents"/);
 assert.doesNotMatch(html,/data-overview-section="workspace"/);
 assert.doesNotMatch(html,/data-overview-section="activity"/);
 assert.doesNotMatch(html,/View workspace chats|Chat coordination review|Chat info/);
});

test('ChatOverview renders Primary agent and Participating agents distinctly from object agentSummary contract (even with zero workers)',()=>{
 const state=makeState({
  sessions:[
   makeSession({
    workers:[],
    agentSummary:{
     primary:{id:'work',label:'Amplifier'},
     participants:[
      {id:'codex',label:'Codex',count:3},
      {id:'work',label:'Amplifier',count:1},
      {id:'explorer',label:'Explorer',count:1},
      {id:'codex',label:'Codex',count:2}
     ],
     participantsKnown:true,
     nonDefault:true
    }
   })
  ]
 });
 const html=renderToStaticMarkup(React.createElement(ChatOverview,{state,act:()=>{},changeDraft:()=>{}}));
 assert.match(html,/data-overview-section="agents"[^>]*open=""/);
 assert.match(html,/<span class="a-overview-summary">Amplifier · \+2<\/span>/);
 assert.match(html,/<dt>Primary agent<\/dt><dd><button[^>]*data-agent-id="work"[^>]*>Amplifier<\/button><\/dd>/);
 assert.match(html,/<dt>Participating agents<\/dt>/);
 assert.match(html,/data-agent-id="codex"[^>]*>Codex \(3\)<\/button>/);
 assert.match(html,/data-agent-id="explorer"[^>]*>Explorer<\/button>/);
 assert.doesNotMatch(html,/finished observations/);
});

test('ChatOverview falls back to catalog agentSummary from chatNavigation when session lacks agentSummary',()=>{
 const state=makeState({
  sessions:[makeSession({id:'chat-catalog',agentSummary:undefined})],
  chatNavigation:{
   items:[
    {
     id:'chat-catalog',
     agentSummary:{
      primary:{id:'claude',label:'Claude'},
      participants:[{id:'reviewer',label:'Reviewer',count:1}],
      participantsKnown:true,
      nonDefault:true
     }
    }
   ]
  }
 });
 const html=renderToStaticMarkup(React.createElement(ChatOverview,{state,act:()=>{},changeDraft:()=>{}}));
 assert.match(html,/data-overview-section="agents"/);
 assert.match(html,/data-agent-id="claude"[^>]*>Claude<\/button>/);
 assert.match(html,/data-agent-id="reviewer"[^>]*>Reviewer<\/button>/);
});

test('ChatOverview renders honest unavailable/unknown note when participantsKnown === false instead of a fake 0',()=>{
 const state=makeState({
  sessions:[
   makeSession({
    workers:[],
    agentSummary:{
     primary:{id:'work',label:'Amplifier'},
     participants:[],
     participantsKnown:false,
     nonDefault:false
    }
   })
  ]
 });
 const html=renderToStaticMarkup(React.createElement(ChatOverview,{state,act:()=>{},changeDraft:()=>{}}));
 assert.match(html,/data-overview-section="agents"[^>]*open=""/);
 assert.match(html,/data-participants-unknown="true"[^>]*>Unavailable for older chat</);
 assert.doesNotMatch(html,/0 participants|0 participating|0 agents/i);
 assert.doesNotMatch(html,/data-agents-compact="true"/);

 const noPrimaryLegacy=makeState({
  sessions:[
   makeSession({
    workers:[],
    agentSummary:{primary:null,participants:[],participantsKnown:false,nonDefault:false}
   })
  ]
 });
 const htmlLegacy=renderToStaticMarkup(React.createElement(ChatOverview,{state:noPrimaryLegacy,act:()=>{},changeDraft:()=>{}}));
 assert.match(htmlLegacy,/data-overview-section="agents"/);
 assert.match(htmlLegacy,/data-participants-unknown="true"[^>]*>Unavailable for older chat</);
});

test('ChatOverview keeps default-only chats compact (collapsed disclosure + compact primary row, no Participating section)',()=>{
 const state=makeState({
  sessions:[
   makeSession({
    workers:[],
    agentSummary:{
     primary:{id:'work',label:'Amplifier'},
     participants:[],
     participantsKnown:true,
     nonDefault:false
    }
   })
  ]
 });
 const html=renderToStaticMarkup(React.createElement(ChatOverview,{state,act:()=>{},changeDraft:()=>{}}));
 assert.match(html,/data-overview-section="agents"/);
 // Collapsed by default for default-only chats (no open="" attribute on the <details>)
 assert.doesNotMatch(html,/<details[^>]*data-overview-section="agents"[^>]*open=""/);
 assert.match(html,/<span class="a-overview-summary">Amplifier<\/span>/);
 assert.match(html,/data-agents-compact="true"/);
 assert.doesNotMatch(html,/<dt>Participating agents<\/dt>/);

 // Also stays omitted when neither agentSummary nor workers exist
 const empty=makeState({sessions:[makeSession({workers:[],agentSummary:undefined})]});
 const htmlEmpty=renderToStaticMarkup(React.createElement(ChatOverview,{state:empty,act:()=>{},changeDraft:()=>{}}));
 assert.doesNotMatch(htmlEmpty,/data-overview-section="agents"/);
});

test('ChatOverview Agents section preserves active workers, attention status, and finished observations alongside agentSummary',()=>{
 const state=makeState({
  sessions:[
   makeSession({
    agentSummary:{
     primary:{id:'work',label:'Amplifier'},
     participants:[{id:'codex',label:'Codex',count:1}],
     participantsKnown:true,
     nonDefault:true
    },
    workers:[
     {id:'w1',name:'Build check',status:'working'},
     {id:'w2',name:'Security audit',status:'error'}
    ]
   })
  ]
 });
 const html=renderToStaticMarkup(React.createElement(ChatOverview,{state,act:()=>{},changeDraft:()=>{}}));
 assert.match(html,/<span class="a-overview-summary">1 needs attention<\/span>/);
 assert.match(html,/data-agent-id="work"[^>]*>Amplifier<\/button>/);
 assert.match(html,/data-agent-id="codex"[^>]*>Codex<\/button>/);
 assert.match(html,/Build check/);
 assert.match(html,/An agent observation needs attention/);
 assert.match(html,/1 finished observations/);
 assert.match(html,/Security audit · error/);
});

test('Clicking or keyboard-activating an agent button in ChatOverview dispatches view.update with navAgentFilter and toggles off when already active',async()=>{
 const calls=[];
 const session=makeSession({
  agentSummary:{
   primary:{id:'work',label:'Amplifier'},
   participants:[{id:'codex',label:'Codex',count:2}],
   participantsKnown:true,
   nonDefault:true
  }
 });
 let root;
 await act(async()=>{
  root=create(React.createElement(ChatOverview,{
   state:makeState({sessions:[session]}),
   act:(action,args)=>{calls.push([action,args]);},
   changeDraft:()=>{}
  }));
 });
 try{
  const codexBtn=root.root.findByProps({'data-agent-id':'codex'});
  assert.equal(codexBtn.type,'button');
  assert.equal(codexBtn.props.type,'button');
  assert.equal(codexBtn.props['aria-label'],'Filter chats by Codex');
  // Native <button type="button"> handles both pointer click and keyboard Enter/Space activation via onClick
  await act(async()=>{codexBtn.props.onClick();});
  assert.deepEqual(calls.at(-1),['view.update',{patch:{navAgentFilter:'Codex',workSurface:'chats'}}]);

  // Re-render with navAgentFilter already set to Codex (or its id 'codex') and verify toggle-clear
  await act(async()=>{
   root.update(React.createElement(ChatOverview,{
    state:makeState({sessions:[session],view:{canvasDraft:{},navAgentFilter:'codex'}}),
    act:(action,args)=>{calls.push([action,args]);},
    changeDraft:()=>{}
   }));
  });
  const activeBtn=root.root.findByProps({'data-agent-id':'codex'});
  assert.equal(activeBtn.props['aria-pressed'],true);
  assert.equal(activeBtn.props['aria-label'],'Clear Codex chat filter');
  await act(async()=>{activeBtn.props.onClick();});
  assert.deepEqual(calls.at(-1),['view.update',{patch:{navAgentFilter:'',workSurface:'chats'}}]);
 }finally{
  await act(async()=>{root.unmount();});
 }
});

test('chatPage filters object-contract agentSummary by id or label, includes agent terms in typed navFilter, and ignores stale projections',()=>{
 const sessions=[
  makeSession({
   id:'c-amp',
   title:'Main build',
   agentSummary:{
    primary:{id:'work',label:'Amplifier'},
    participants:[{id:'codex-agent',label:'Codex',count:2}],
    participantsKnown:true,
    nonDefault:true
   }
  }),
  makeSession({
   id:'c-codex',
   title:'Code review',
   agentSummary:{
    primary:{id:'codex-agent',label:'Codex'},
    participants:[],
    participantsKnown:true,
    nonDefault:true
   }
  }),
  makeSession({
   id:'c-claude',
   title:'Design notes',
   agentSummary:{
    primary:{id:'claude',label:'Claude'},
    participants:[{id:'explorer',label:'Explorer',count:1}],
    participantsKnown:true,
    nonDefault:true
   }
  }),
  makeSession({
   id:'c-legacy',
   title:'Older chat',
   agentSummary:{primary:{id:'work',label:'Amplifier'},participants:[],participantsKnown:false,nonDefault:false}
  }),
  makeSession({id:'c-none',title:'Plain chat'})
 ];
 const base=makeState({sessions,view:{navChatScope:'all'}});

 // Match by label (case-insensitive) across primary & participants
 const codexByLabel=chatPage({...base,view:{navChatScope:'all',navAgentFilter:'codex'}},null,{section:'search'});
 assert.deepEqual(codexByLabel.items.map(item=>item.id),['c-amp','c-codex']);
 assert.equal(codexByLabel.scope.agentFilter,'codex');

 // Match by agent id as well as label
 const codexById=chatPage({...base,view:{navChatScope:'all',navAgentFilter:'codex-agent'}},null,{section:'search'});
 assert.deepEqual(codexById.items.map(item=>item.id),['c-amp','c-codex']);

 // Typed navFilter also matches agent labels and ids
 const typedLabel=chatPage({...base,view:{navChatScope:'all',navFilter:'Explorer'}},null,{section:'search'});
 assert.deepEqual(typedLabel.items.map(item=>item.id),['c-claude']);
 const typedId=chatPage({...base,view:{navChatScope:'all',navFilter:'codex-agent'}},null,{section:'search'});
 assert.deepEqual(typedId.items.map(item=>item.id),['c-amp','c-codex']);

 // Stale projection with different agentFilter is ignored
 const staleProjection={
  items:[sessions[4]],
  total:1,
  index:0,
  pages:1,
  start:1,
  end:1,
  scope:{mode:'all',workspaceId:null,filter:'',selectedSessionId:'c-amp',section:'search',group:'recent'}
 };
 const withStale={
  ...base,
  view:{navChatScope:'all',navAgentFilter:'Claude'},
  sidebarNavigation:{search:staleProjection}
 };
 assert.deepEqual(chatPage(withStale,null,{section:'search'}).items.map(item=>item.id),['c-claude']);

 // Bounded snapshot returns pending until scoped projection arrives
 const boundedPending=chatPage({
  ...base,
  library:{bounded:true},
  view:{navChatScope:'all',navAgentFilter:'Claude'},
  sidebarNavigation:{search:staleProjection}
 },null,{section:'search'});
 assert.equal(boundedPending.pending,true);
 assert.equal(boundedPending.scope.agentFilter,'Claude');

 // chatAgentOptions collects deduplicated {value, id, label} options from contract objects and legacy strings
 const options=chatAgentOptions(base,{items:sessions,agentOptions:[{id:'gemini',label:'Gemini'},'codex']});
 assert.deepEqual(options.map(o=>o.label),['Amplifier','Claude','Codex','Explorer','Gemini']);

 // Defensive string-only legacy fallback still works
 const stringNormalized=normalizeAgentSummary({primary:'Amplifier',participating:['Reviewer']});
 assert.equal(stringNormalized.primary.label,'Amplifier');
 assert.deepEqual(stringNormalized.participants.map(p=>p.label),['Reviewer']);
});

test('ChatList and ChatSearch expose Agent filter inside Filters disclosure and Clear filters resets navAgentFilter',async()=>{
 const sessions=[
  makeSession({
   id:'c1',
   title:'Alpha chat',
   agentSummary:{
    primary:{id:'work',label:'Amplifier'},
    participants:[{id:'codex',label:'Codex',count:1}],
    participantsKnown:true,
    nonDefault:true
   }
  }),
  makeSession({
   id:'c2',
   title:'Beta chat',
   agentSummary:{
    primary:{id:'claude',label:'Claude'},
    participants:[],
    participantsKnown:true,
    nonDefault:true
   }
  })
 ];
 const state=makeState({sessions,view:{navChatScope:'all',navAgentFilter:'Codex'}});
 const page=chatPage(state,null,{section:'search'});
 const listHtml=renderToStaticMarkup(React.createElement(ChatList,{
  page,
  model:{state,draft:{}},
  view:state.view,
  viewAct:()=>{},
  now:1_700_000_100,
  showLocation:true
 }));
 assert.match(listHtml,/<summary>Filters · active<\/summary>/);
 assert.match(listHtml,/aria-label="Filter chats by agent"/);
 assert.match(listHtml,/<option value="">Any agent<\/option>/);
 assert.match(listHtml,/<option value="Amplifier">Amplifier<\/option>/);
 assert.match(listHtml,/<option value="Claude">Claude<\/option>/);
 assert.match(listHtml,/<option value="Codex" selected="">Codex<\/option>/);

 const calls=[];
 let root;
 await act(async()=>{
  root=create(React.createElement(ChatSearch,{
   page,
   model:{state,draft:{}},
   view:state.view,
   viewAct:(action,args)=>{calls.push([action,args]);return Promise.resolve({accepted:true});},
   now:1_700_000_100,
   showLocation:true
  }));
 });
 try{
  const select=root.root.findByProps({'aria-label':'Filter chats by agent'});
  assert.equal(select.props.value,'Codex');
  await act(async()=>{select.props.onChange({target:{value:'Claude'}});});
  assert.deepEqual(calls.at(-1),['view.update',{patch:{navAgentFilter:'Claude'}}]);

  const clearBtn=root.root.findAllByType('button').find(btn=>btn.children.includes('Clear filters'));
  assert.ok(clearBtn,'Clear filters button should appear when navAgentFilter is active');
  await act(async()=>{clearBtn.props.onClick();});
  assert.deepEqual(calls.at(-1),['view.update',{patch:{navArchive:'active',navStatusFilter:'all',navLocationFilter:'all',navAgentFilter:''}}]);
 }finally{
  await act(async()=>{root.unmount();});
 }
});
