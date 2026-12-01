import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
import {shellFor} from './shell-host.mjs';
import {chatPage,CHAT_AGES} from '../src/chat-navigation.js';
const vite=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {WorkNavigationContext}=await vite.ssrLoadModule('/src/work-navigation.js');
const {WorkSurface}=await vite.ssrLoadModule('/src/work-shell.jsx');
const {ConversationList,WorkspaceManager,NavigationEditor,useNavigationController,ChatSearch,ChatList,ChatAgeFilter}=await vite.ssrLoadModule('/src/shell/navigation-components.jsx');
const {ShellContext}=await vite.ssrLoadModule('/src/shell/runtime.jsx');
const {WorkspaceExplorer}=await vite.ssrLoadModule('/src/workspace-explorer.jsx');
const {WorkspaceForm,WorkspaceSettings}=await vite.ssrLoadModule('/src/workspace-setup.jsx');
const {LandingToolbar}=await vite.ssrLoadModule('/src/work-landing.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>vite.close());
const navigation={browse(){},create(){},newChat(){},sidebarView:{},updateSidebar(){},setPresentation(){}};
const wrap=child=>React.createElement(WorkNavigationContext.Provider,{value:navigation},child);
const workspace={id:'one',name:'My workspace',path:'/one',available:true};
const page={items:[],total:0,pages:1,index:0,start:0,end:0,scope:{section:'search',mode:'all',group:'recent',age:'all'}};
const stateFor=(surface,mode)=>({view:{...(surface?{workSurface:surface}:{}),workWorkspaceId:'one',workspaceDraft:{mode,id:'one',name:'Retained name'}},workspaces:[workspace],selectedWorkspaceId:'one',sessions:[],library:{bounded:true,workspaceCount:2},workspaceExplorer:{rows:[],mode:'recent'},workspaceShortcuts:[],sidebarNavigation:{pinned:page,recent:page,search:page,recentView:{}},recentNavigation:{...page,remaining:0,limit:20,scope:{mode:'all',section:'shortcuts',age:'all',limit:20,showAgentCreated:false,viewRevision:0}},sharedHistory:{}});
for(const mode of ['rename','remove'])for(const surface of [null,'chat','home','workspaces','chats','workspace'])for(const paired of [true,false])test(`${mode} editor has one owner on ${surface||'default chat'} (${paired?'paired':'standalone'})`,async()=>{
 const calls=[],state=stateFor(surface,mode),shell=shellFor(state,(...args)=>{calls.push(args);return Promise.resolve({accepted:true})});
 const chats=shell.hostFor({id:'chats'}),workspaces=shell.hostFor({id:'workspaces'});
 // A standalone chats component reads the complete draft, as in a custom shell.
 const standalone={...chats,getSnapshot:()=>({...state,navigationResources:shell.data.snapshots.chats.navigationResources})};
 const sidebar=wrap(React.createElement(React.Fragment,null,paired&&React.createElement(WorkspaceManager,{host:workspaces,paired:true}),React.createElement(ConversationList,{host:paired?chats:standalone,workspaceHost:paired?workspaces:undefined})));
 const main=wrap(React.createElement(WorkSurface,{shell:paired?shell:{...shell,composition:{instances:[{id:'chats',package:'builtin.chats'}]},hostFor:()=>standalone},state,act:shell.hostFor({id:'chats'}).dispatch}));
 const sidebarHTML=renderToStaticMarkup(sidebar),mainHTML=renderToStaticMarkup(main),sidebarOwns=!surface||['chat','home'].includes(surface);
 assert.equal((sidebarHTML.match(/class="a-nav-form"/g)||[]).length,sidebarOwns?1:0);
 assert.equal((mainHTML.match(/class="a-nav-form"/g)||[]).length,sidebarOwns?0:1);
 assert.equal(state.view.workspaceDraft.name,'Retained name');assert.deepEqual(calls,[]);
});
for(const custom of ['no-builtin-chats','unpaired','legacy'])test(`${custom} sidebar keeps drafts without a matching main editor`,()=>{
 const state=stateFor('workspaces','rename'),base=shellFor(state,async()=>({accepted:true}));
 let shell,sidebar;
 if(custom==='no-builtin-chats'){
  shell={...base,composition:{instances:[{id:'workspaces',package:'builtin.workspaces'}]}};
  sidebar=React.createElement(WorkspaceManager,{host:base.hostFor({id:'workspaces'})});
 }else{
  const host={...base.hostFor({id:'chats'}),getSnapshot:()=>({...state,navigationResources:base.data.snapshots.chats.navigationResources})};
  shell={...base,composition:{instances:[{id:'chats',package:'builtin.chats'},{id:'workspaces',package:'builtin.workspaces'}]}};
  sidebar=React.createElement(ConversationList,{host});
 }
 const content=React.createElement(ShellContext.Provider,{value:shell},sidebar);
 const html=renderToStaticMarkup(custom==='legacy'?content:wrap(content));
 assert.equal((html.match(/class="a-nav-form"/g)||[]).length,1);assert.match(html,/Retained name/);
});
for(const outcome of ['success','refused','thrown'])test(`pending workspace save stays single-flight and ${outcome} cannot change a newer draft`,async()=>{
 let state=stateFor('chat','rename'),resolve,reject,models={},root;const calls=[];
 const host={instanceId:'workspaces',getSnapshot:()=>state,subscribe:()=>()=>{},dispatch:(name,args)=>{
  calls.push([name,args]);
  if(name==='workspace.rename')return new Promise((done,fail)=>{resolve=done;reject=fail});
  if(name==='view.update')state={...state,view:{...state.view,...args.patch}};
  return Promise.resolve({accepted:true});
 }};
 function Editor({id,active}){const model=useNavigationController(host,'workspaces');models[id]=model;return React.createElement(NavigationEditor,{model,active})}
 const tree=main=>React.createElement(React.Fragment,null,React.createElement(Editor,{id:'sidebar',active:!main}),React.createElement(Editor,{id:'main',active:main}));
 await act(async()=>{root=create(tree(false))});
 let pending;await act(async()=>{pending=models.sidebar.submit({preventDefault(){}})});
 await act(async()=>root.update(tree(true)));
 assert.equal(models.main.saving,true);
 assert.ok(root.root.findByType('input').props.disabled);
 await act(async()=>models.main.submit({preventDefault(){}}));
 assert.equal(calls.filter(([name])=>name==='workspace.rename').length,1);
 // A newer host draft can arrive independently while the old save settles.
 state={...state,view:{...state.view,workspaceDraft:{mode:'rename',id:'two',name:'Newer edit'}}};
 await act(async()=>root.update(tree(true)));
 await act(async()=>{if(outcome==='thrown')reject(Error('Old failure'));else resolve(outcome==='refused'?{accepted:false,error:'Old failure'}:{accepted:true});await pending});
 assert.equal(state.view.workspaceDraft.name,'Newer edit');
 assert.equal(models.main.saving,false);
 assert.equal(models.main.formError,'');
 assert.equal(calls.filter(([name])=>name==='view.update').length,0);
 await act(async()=>root.unmount());
});
for(const mode of ['rename','remove'])test(`${mode} editor focuses the safe field/control only while active`,async()=>{
 const focus=[],queries=[],model={state:{},draft:{mode,id:'one',name:'Retained'},form:{current:null},setDraft(){},updateDraft(){},submit(){}};
 let root;
 const element=active=>React.createElement(NavigationEditor,{model,active});
 await act(async()=>{root=create(element(false),{createNodeMock:node=>node.type==='form'?{scrollIntoView(){},querySelector:selector=>{queries.push(selector);return selector==='input:not(:disabled)'&&mode==='remove'?null:{focus:()=>focus.push(selector)}}}:null})});
 assert.deepEqual(focus,[]);
 await act(async()=>root.update(element(true)));
 assert.deepEqual(focus,[mode==='rename'?'input:not(:disabled)':'button[aria-label="Cancel navigation edit"]']);
 await act(async()=>root.update(element(false)));assert.equal(root.toJSON(),null);
 await act(async()=>root.update(element(true)));assert.equal(focus.length,2,'Same saved draft receives focus after ownership returns');
 await act(async()=>root.unmount());
});
for(const [explorer,expected] of [[{archive:'archived'},'No archived workspaces.'],[{filter:'not found'},'No matching workspaces.'],[{mode:'folders',totalWorkspaces:2},'No workspaces in this folder.'],[{},'No workspaces yet. You can still start a chat.']])test(`workspace empty state: ${expected}`,()=>{
 const html=renderToStaticMarkup(React.createElement(WorkspaceExplorer,{state:{workspaceExplorer:{rows:[],...explorer}},act(){}}));
 assert.match(html,new RegExp(expected.replaceAll('.','\\.')));assert.doesNotMatch(html,/Create a workspace to start a chat/);
});
test('workspace removal names the action and preserves the from-list data disclosure',()=>{
 const model={state:{},draft:{mode:'remove',id:'one',name:'My workspace'},form:{current:null},setDraft(){},updateDraft(){},submit(){}};
 const html=renderToStaticMarkup(React.createElement(NavigationEditor,{model}));
 assert.match(html,/Remove My workspace from this list\? Its files and chats will stay on disk\./);
 assert.match(html,/>Remove workspace<\/button>/);assert.doesNotMatch(html,/Remove registration/);
});
const catalog={items:[{id:'blank',name:'Blank',description:'An empty folder.',repositories:[],rootGit:false},{id:'dev',name:'Development',description:'Ready for development.',repositories:[{url:'https://example.com/repo'}],rootGit:true}]};
test('new workspace keeps ordinary steps short and discloses starter effects before creation',async()=>{
 let root;const calls=[],dispatch=async(action,args)=>{calls.push([action,args]);return {accepted:true,result:catalog}};
 await act(async()=>{root=create(React.createElement(WorkspaceForm,{state:{workspaceStarters:catalog},act:dispatch}))});
 const html=renderToStaticMarkup(React.createElement(WorkspaceForm,{state:{workspaceStarters:catalog},act:dispatch}));
 assert.ok(html.indexOf('No workspace-root Git repository is created')>html.indexOf('<details>'));
 const text=JSON.stringify(root.toJSON());assert.doesNotMatch(text,/scaffolded|attachment|child checkouts/);
 await act(async()=>root.root.findByType('select').props.onChange({target:{value:'dev'}}));
 assert.match(JSON.stringify(root.toJSON()),/1 repositories will be downloaded into this workspace/);
 assert.match(JSON.stringify(root.toJSON()),/Local workspace Git will be initialized for notes, without commits/);
 await act(async()=>root.root.findAllByType('button').find(n=>n.children.includes('Use an existing folder')).props.onClick());
 assert.match(JSON.stringify(root.toJSON()),/without changing the folder's setup/);assert.doesNotMatch(JSON.stringify(root.toJSON()),/More options/);
 assert.deepEqual(calls.map(c=>c[0]),['workspace.starters.list']);await act(async()=>root.unmount());
});
test('Manage starters is a visible destination, not an API-only shortcut',async()=>{
 let root;const destinations=[];
 await act(async()=>{root=create(React.createElement(WorkspaceSettings,{state:{settings:{workspaces:{}}},act(){},navigate:value=>destinations.push(value)}))});
 const button=root.root.findByProps({'data-settings-destination':'workspace-starters'});
 assert.deepEqual(button.children,['Manage starters →']);await act(async()=>button.props.onClick());assert.deepEqual(destinations,['workspace-starters']);
 await act(async()=>root.unmount());
});
test('Display distinguishes app detail from page layout and uses the shared Detailed label',async()=>{
 let root;const calls=[];
 await act(async()=>{root=create(React.createElement(WorkNavigationContext.Provider,{value:{...navigation,setPresentation:value=>calls.push(value)}},React.createElement(LandingToolbar,{mode:'brief',onMode(){},presentation:{interfaceDetail:'standard'}})))});
 await act(async()=>root.root.findByProps({'aria-label':'View appearance'}).props.onClick());
 assert.ok(root.root.findByProps({'aria-label':'App display detail'}));assert.match(JSON.stringify(root.toJSON()),/Starting layout for work pages/);
 const detailed=root.root.findAllByType('button').find(n=>n.children.includes('Detailed'));
 assert.equal(root.root.findAllByType('button').some(n=>n.children.includes('Everything')),false);
 await act(async()=>detailed.props.onClick());assert.deepEqual(calls,[{interfaceDetail:'detailed',executionDetail:'detailed'}]);await act(async()=>root.unmount());
});
// Actual component callbacks + actual local filtering. Focus is a node mock;
// native keyboard, layout and the bounded server read require browser evidence.
async function searchAgeFixture(navAge,extra={}){
 let state={view:{navAge,navFilter:'Old report',navArchive:'active',navStatusFilter:'all',navLocationFilter:'all',
  navChatScope:'all',navSort:'name',navGroup:'workspace',navShowAgentCreated:true,...extra},
  selectedWorkspaceId:'one',workspaces:[workspace],sessions:[
   {id:'old',title:'Old report',workspaceId:'one',navigationActivityAt:1},
   {id:'other',title:'Another report',workspaceId:'one',navigationActivityAt:1}
  ]};
 const calls=[],focus=[],input={focus:options=>focus.push(options)},host={getSnapshot:()=>state};
 const dispatch=(name,args)=>{calls.push([name,args]);state={...state,view:{...state.view,...args.patch}};return Promise.resolve({accepted:true})};
 const page=()=>chatPage(state,null,{section:'search'});
 const element=()=>React.createElement(ChatSearch,{page:page(),model:{state,host,draft:{},act:dispatch,choose(){},setDraft(){}},view:state.view,viewAct:dispatch,now:Date.now()/1000});
 let root;await act(async()=>{root=create(element(),{createNodeMock:node=>node.type==='input'?input:null})});
 const button=label=>root.root.findAllByType('button').find(node=>node.props['aria-label']===label||node.children.includes(label));
 return {root,calls,focus,page,state:()=>state,button,
  click:async label=>{const node=button(label);assert.ok(node,`Missing ${label}`);await act(async()=>{await node.props.onClick();root.update(element())})},
  close:()=>act(async()=>root.unmount())};
}
for(const age of ['7d','1y'])test(`search activity-date: Clear search and filters restores old unpinned chats (${age})`,async()=>{
 const f=await searchAgeFixture(age),before=f.state().view;
 try{
  assert.equal(f.page().total,0);assert.ok(f.button('Clear search and filters'));
  await f.click('Clear search and filters');
  assert.equal(f.state().view.navAge,'all');
  assert.equal(f.state().view.navFilter,'');assert.equal(f.page().total,2);
  assert.ok(f.page().items.some(row=>row.id==='old'&&!row.pinned));
  assert.equal(f.root.root.findByProps({'aria-label':'Search chats'}).props.value,'');
  assert.equal(f.root.root.findByType('summary').children.join(''),'Filters');
  assert.equal(f.button('Clear filters'),undefined);
  assert.deepEqual(f.calls,[['view.update',{patch:{navFilter:'',navArchive:'active',navStatusFilter:'all',navLocationFilter:'all',navAge:'all'}}]]);
  for(const key of ['navChatScope','navSort','navGroup','navShowAgentCreated'])assert.equal(f.state().view[key],before[key],key);
  assert.equal(f.focus.length,2,'existing clear-all callback returns focus to search once');
 }finally{await f.close()}
});
for(const age of ['7d','1y'])test(`search activity-date: Clear filters retains search and clears every restriction (${age})`,async()=>{
 const f=await searchAgeFixture(age,{navArchive:'all',navStatusFilter:'working',navLocationFilter:'managed'}),before=f.state().view;
 try{
  assert.equal(f.page().total,0);
  await f.click('Clear filters');
  assert.equal(f.state().view.navAge,'all');assert.equal(f.state().view.navFilter,'Old report');
  assert.deepEqual(f.page().items.map(row=>row.id),['old']);
  assert.equal(f.root.root.findByProps({'aria-label':'Search chats'}).props.value,'Old report');
  assert.equal(f.root.root.findByType('summary').children.join(''),'Filters');
  assert.deepEqual(f.calls,[['view.update',{patch:{navArchive:'active',navStatusFilter:'all',navLocationFilter:'all',navAge:'all'}}]]);
  for(const key of ['navChatScope','navSort','navGroup','navShowAgentCreated'])assert.equal(f.state().view[key],before[key],key);
 }finally{await f.close()}
});
test('search activity-date: age alone exposes Clear filters and clearing only text preserves age',async()=>{
 const f=await searchAgeFixture('7d');
 try{
  assert.equal(f.root.root.findByType('summary').children.join(''),'Filters · active');assert.ok(f.button('Clear filters'));
  await f.click('Clear search');
  assert.equal(f.state().view.navAge,'7d');assert.equal(f.state().view.navFilter,'');assert.equal(f.page().total,0);
  assert.deepEqual(f.calls,[['view.update',{patch:{navFilter:''}}]]);assert.equal(f.focus.length,2);
  await f.click('Clear filters');assert.equal(f.page().total,2);
 }finally{await f.close()}
});
for(const age of [...CHAT_AGES,'1y','invalid',undefined,null,''])test(`search activity-date: search/sidebar markers use the slider's normalized age (${String(age)})`,()=>{
 const view={navAge:age},page={items:[],total:0,pages:1,index:0,scope:{section:'search'}},model={state:{},draft:{}};
 const normalized=CHAT_AGES.includes(age)||age==='1y'?age:'all',active=normalized!=='all';
 for(const Component of [ChatSearch,ChatList]){
  const html=renderToStaticMarkup(React.createElement(Component,{view,page,model,viewAct(){},now:0}));
  assert.equal(html.includes('<summary>Filters · active</summary>'),active,Component.name);
  if(Component===ChatSearch)assert.equal(html.includes('>Clear filters</button>'),active);
 }
 const slider=renderToStaticMarkup(React.createElement(ChatAgeFilter,{view,act(){}}));
 assert.ok(slider.includes(`aria-valuetext="${active?(normalized==='1y'?'Within the last year':`Within the last ${{'24h':'24 hours','7d':'7 days','14d':'14 days','30d':'30 days','90d':'90 days'}[normalized]}`):'All activity dates'}"`));
});
for(const clear of ['Clear filters','Clear search and filters'])test(`search activity-date: All chats owner forwards global age for ${clear}`,async()=>{
 let state=stateFor('chats'),root;const calls=[],focus=[];
 state={...state,library:{},view:{...state.view,navAge:'7d',navChatScope:'workspace',
  navRecentView:{navFilter:'Old report',navArchive:'active',navStatusFilter:'all',navLocationFilter:'all',navSort:'name',navGroup:'workspace',navShowAgentCreated:true}},
  sessions:[{id:'old',title:'Old report',workspaceId:'one',navigationActivityAt:1}]};
 const dispatch=async(name,args)=>{calls.push([name,args]);assert.equal(name,'view.update');state={...state,view:{...state.view,...args.patch}};return {accepted:true}};
 const element=()=>wrap(React.createElement(WorkSurface,{shell:shellFor(state,dispatch),state,act:dispatch,dispatch}));
 try{
  await act(async()=>{root=create(element(),{createNodeMock:node=>node.type==='input'?{focus:()=>focus.push('search')}:null})});
  assert.equal(root.root.findByType(ChatSearch).props.page.total,0);
  const button=root.root.findAllByType('button').find(node=>node.children.includes(clear));assert.ok(button);
  await act(async()=>{await button.props.onClick()});
  await act(async()=>root.update(element()));
  assert.equal(state.view.navAge,'all');assert.equal(state.view.navChatScope,'workspace');
  assert.equal(Object.hasOwn(state.view.navRecentView,'navAge'),false,'activity date remains globally owned');
  assert.equal(state.view.navRecentView.navFilter,clear==='Clear filters'?'Old report':'');
  assert.equal(state.view.navRecentView.navSort,'name');assert.equal(state.view.navRecentView.navGroup,'workspace');
  assert.equal(state.view.navRecentView.navShowAgentCreated,true);
  assert.equal(root.root.findByType(ChatSearch).props.page.items[0]?.id,'old');
  assert.equal(calls.length,2);assert.equal(Object.hasOwn(calls[0][1].patch,'navAge'),false);
  assert.deepEqual(calls[1],['view.update',{patch:{navAge:'all'}}]);
  if(clear==='Clear search and filters')assert.equal(focus.length,2);
 }finally{await act(async()=>root?.unmount())}
});
for(const interaction of ['Clear search','typing'])test(`search activity-date: All chats owner text-only ${interaction} omits global age`,async()=>{
 let state=stateFor('chats'),root;const calls=[],focus=[];
 const recentView={navFilter:'Old report',navArchive:'active',navStatusFilter:'all',navLocationFilter:'all',navSort:'name',navGroup:'workspace',navShowAgentCreated:true};
 state={...state,library:{},view:{...state.view,navAge:'7d',navChatScope:'workspace',navRecentView:recentView},
  sessions:[{id:'old',title:'Old report',workspaceId:'one',navigationActivityAt:1}]};
 const dispatch=async(name,args)=>{calls.push([name,args]);assert.equal(name,'view.update');state={...state,view:{...state.view,...args.patch}};return {accepted:true}};
 const element=()=>wrap(React.createElement(WorkSurface,{shell:shellFor(state,dispatch),state,act:dispatch,dispatch}));
 const navFilter=interaction==='Clear search'?'':'Another report';
 try{
  await act(async()=>{root=create(element(),{createNodeMock:node=>node.type==='input'?{focus:()=>focus.push('search')}:null})});
  assert.equal(root.root.findByType(ChatSearch).props.page.total,0);
  await act(async()=>{
   if(interaction==='Clear search')await root.root.findByProps({'aria-label':'Clear search'}).props.onClick();
   else await root.root.findByProps({'aria-label':'Search chats'}).props.onChange({target:{value:navFilter}});
   root.update(element());
  });
  assert.deepEqual(calls,[['view.update',{patch:{navRecentView:{...recentView,navFilter}}}]],'one nested text update, no unconditional global age forwarding');
  assert.equal(Object.hasOwn(calls[0][1].patch,'navAge'),false);
  assert.equal(Object.hasOwn(state.view.navRecentView,'navAge'),false);
  assert.equal(state.view.navAge,'7d');assert.equal(state.view.navChatScope,'workspace');assert.equal(state.selectedWorkspaceId,'one');
  assert.equal(root.root.findByProps({'aria-label':'Search chats'}).props.value,navFilter);
  assert.equal(root.root.findByType(ChatSearch).props.page.total,0,'the old unpinned chat remains outside the retained age range');
  assert.equal(focus.length,interaction==='Clear search'?2:1,'typing does not reclaim focus');
 }finally{await act(async()=>root?.unmount())}
});
for(const outcome of ['refused','thrown'])test(`replaced host does not inherit the old host's pending save or ${outcome} error`,async()=>{
 let resolve,reject,root,model;const calls=[];
 const oldState=stateFor('workspaces','rename'),newState=stateFor('workspaces','rename');
 newState.view.workspaceDraft={mode:'rename',id:'new',name:'Replacement host draft'};
 const oldHost={instanceId:'old',getSnapshot:()=>oldState,subscribe:()=>()=>{},dispatch:(name,args)=>{
  calls.push(['old',name,args]);return new Promise((yes,no)=>{resolve=yes;reject=no});
 }};
 const newHost={instanceId:'new',getSnapshot:()=>newState,subscribe:()=>()=>{},dispatch:(name,args)=>{calls.push(['new',name,args]);return Promise.resolve({accepted:true})}};
 function Editor({host}){model=useNavigationController(host,'workspaces');return React.createElement(NavigationEditor,{model})}
 await act(async()=>{root=create(React.createElement(Editor,{host:oldHost}))});
 let pending;await act(async()=>{pending=model.submit({preventDefault(){}})});
 assert.equal(model.saving,true);
 await act(async()=>root.update(React.createElement(Editor,{host:newHost})));
 assert.equal(model.saving,false);assert.equal(model.formError,'');assert.equal(model.draft.name,'Replacement host draft');
 await act(async()=>{if(outcome==='thrown')reject(Error('Old host error'));else resolve({accepted:false,error:'Old host error'});await pending});
 assert.equal(model.saving,false);assert.equal(model.formError,'');assert.equal(model.draft.name,'Replacement host draft');
 assert.deepEqual(calls.map(row=>row.slice(0,2)),[['old','workspace.rename']]);
 await act(async()=>root.unmount());
});
