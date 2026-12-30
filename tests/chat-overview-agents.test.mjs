import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {chatPage,chatAgentOptions} from '../src/chat-navigation.js';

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

test('ChatOverview omits Workspace and Activity sections while preserving Outputs, Sources, and Context inspector',()=>{
 const state=makeState({
  sessions:[
   makeSession({
    agentSummary:{primary:'Amplifier',participating:['Reviewer']}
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

test('ChatOverview Agents section renders Primary and Participating from agentSummary even with zero workers',()=>{
 const state=makeState({
  sessions:[
   makeSession({
    workers:[],
    agentSummary:{
     primary:'Amplifier',
     participating:['Codex','amplifier','  Reviewer  ','codex','']
    }
   })
  ]
 });
 const html=renderToStaticMarkup(React.createElement(ChatOverview,{state,act:()=>{},changeDraft:()=>{}}));
 assert.match(html,/data-overview-section="agents"/);
 assert.match(html,/<span class="a-overview-summary">Amplifier \+2<\/span>/);
 assert.match(html,/<dt>Primary<\/dt><dd>Amplifier<\/dd>/);
 assert.match(html,/<dt>Participating<\/dt><dd>Codex, Reviewer<\/dd>/);
 assert.doesNotMatch(html,/finished observations/);
});

test('ChatOverview Agents section renders primary-only without Participating row and omits section when neither summary nor workers exist',()=>{
 const primaryOnly=makeState({
  sessions:[makeSession({agentSummary:{primary:'Claude',participating:['claude']}})]
 });
 const htmlPrimary=renderToStaticMarkup(React.createElement(ChatOverview,{state:primaryOnly,act:()=>{},changeDraft:()=>{}}));
 assert.match(htmlPrimary,/data-overview-section="agents"/);
 assert.match(htmlPrimary,/<span class="a-overview-summary">Claude<\/span>/);
 assert.match(htmlPrimary,/<dt>Primary<\/dt><dd>Claude<\/dd>/);
 assert.doesNotMatch(htmlPrimary,/<dt>Participating<\/dt>/);

 const empty=makeState({sessions:[makeSession({workers:[],agentSummary:undefined})]});
 const htmlEmpty=renderToStaticMarkup(React.createElement(ChatOverview,{state:empty,act:()=>{},changeDraft:()=>{}}));
 assert.doesNotMatch(htmlEmpty,/data-overview-section="agents"/);
});

test('ChatOverview Agents section preserves active workers, attention status, and finished observations alongside agentSummary',()=>{
 const state=makeState({
  sessions:[
   makeSession({
    agentSummary:{primary:'Amplifier',participating:['Codex']},
    workers:[
     {id:'w1',name:'Build check',status:'working'},
     {id:'w2',name:'Security audit',status:'error'}
    ]
   })
  ]
 });
 const html=renderToStaticMarkup(React.createElement(ChatOverview,{state,act:()=>{},changeDraft:()=>{}}));
 assert.match(html,/<span class="a-overview-summary">1 needs attention<\/span>/);
 assert.match(html,/<dt>Primary<\/dt><dd>Amplifier<\/dd>/);
 assert.match(html,/<dt>Participating<\/dt><dd>Codex<\/dd>/);
 assert.match(html,/Build check/);
 assert.match(html,/An agent observation needs attention/);
 assert.match(html,/1 finished observations/);
 assert.match(html,/Security audit · error/);
});

test('chatPage filters by navAgentFilter across primary and participating agents case-insensitively and ignores stale projections',()=>{
 const sessions=[
  makeSession({id:'c-amp',title:'Main build',agentSummary:{primary:'Amplifier',participating:['Codex']}}),
  makeSession({id:'c-codex',title:'Code review',agentSummary:{primary:'Codex',participating:[]}}),
  makeSession({id:'c-claude',title:'Design notes',agentSummary:{primary:'Claude',participating:['Amplifier']}}),
  makeSession({id:'c-none',title:'Plain chat'})
 ];
 const base=makeState({sessions,view:{navChatScope:'all'}});
 const codexPage=chatPage({...base,view:{navChatScope:'all',navAgentFilter:'codex'}},null,{section:'search'});
 assert.deepEqual(codexPage.items.map(item=>item.id),['c-amp','c-codex']);
 assert.equal(codexPage.scope.agentFilter,'codex');

 const claudePage=chatPage({...base,view:{navChatScope:'all',navAgentFilter:'Claude'}},null,{section:'search'});
 assert.deepEqual(claudePage.items.map(item=>item.id),['c-claude']);

 const staleProjection={
  items:[sessions[3]],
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

 const boundedPending=chatPage({
  ...base,
  library:{bounded:true},
  view:{navChatScope:'all',navAgentFilter:'Claude'},
  sidebarNavigation:{search:staleProjection}
 },null,{section:'search'});
 assert.equal(boundedPending.pending,true);
 assert.equal(boundedPending.scope.agentFilter,'Claude');

 const options=chatAgentOptions(base,{items:sessions,agentOptions:['codex','Gemini']});
 assert.deepEqual(options,['Amplifier','Claude','codex','Gemini']);
});

test('ChatList and ChatSearch expose Agent filter inside Filters disclosure and Clear filters resets navAgentFilter',async()=>{
 const sessions=[
  makeSession({id:'c1',title:'Alpha chat',agentSummary:{primary:'Amplifier',participating:['Codex']}}),
  makeSession({id:'c2',title:'Beta chat',agentSummary:{primary:'Claude',participating:[]}})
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
