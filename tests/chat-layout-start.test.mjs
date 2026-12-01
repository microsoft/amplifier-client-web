import test from 'node:test';
import assert from 'node:assert/strict';
import {createConversationNavigation} from '../src/conversation-navigation.js';
import {createLayoutStarts,startingLayoutActions,applyStartingLayout} from '../src/chat-layout-start.js';

const prefs={navigation:'open',canvas:'open'};
const source=(id=null)=>({revision:10,client:{id:'client',hostInstanceId:'host',historyScope:'history'},selectedSessionId:id,attachmentDraftId:'draft-a',selectedWorkspaceId:'workspace',
 sessions:id?[{id}]:[],view:{navPinned:false},canvas:{id:'empty',placeholder:true,open:false,sessionId:id,workspaceId:'workspace'},canvasWorkspace:{views:[]},canvasArtifacts:[]});
const environment={available:1920};
const authFor=(state=source(),generation=0)=>({generation,baseline:{generation,scope:state.client.historyScope,host:state.client.hostInstanceId}});
const lineageFor=state=>({clientId:state.client.id,resumeClientId:'client',resumedClientId:'client',historyScope:state.client.historyScope,hostInstanceId:state.client.hostInstanceId,generation:0});
const harness=()=>{
 const data=new Map(),storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};
 const owner=createLayoutStarts({storage:()=>storage,authentication:()=>authFor()}),initialize=owner.initialize;
 // Existing pure lifecycle cases model a confirmed creation receipt. Missing
 // and mismatched receipts are supplied explicitly in the regressions below.
 owner.initialize=(token,state,env,receipt={accepted:true,sessionId:state.selectedSessionId})=>initialize(token,state,env,receipt);
 return {owner,storage,data};
};
const actions=plan=>plan?.actions.map(row=>[row.action,row.args])||[];

test('confirmed fresh creation applies two starting defaults despite complete host false projection',()=>{
 const {owner}=harness(),from=source(),token=owner.begin('session.create',{fromDraft:true},from,prefs),state=source('fresh');
 const plan=owner.initialize(token,state,environment);
 assert.deepEqual(actions(plan),[['view.update',{patch:{navPinned:true,navExpanded:false}}],['canvas.visibility',{sessionId:'fresh',canvasId:'empty',open:true}]]);
 assert.equal(owner.initialize(token,state,environment),null,'one shot even before the first asynchronous receipt');
});
test('ordinary existing selection, reconnect, unknown old state and recovered creation never initialize',()=>{
 const {owner}=harness(),state=source('old');
 for(const action of ['session.select','view.update','connection.open']){
  const token=owner.begin(action,{id:'old'},state,prefs);
  assert.equal(owner.initialize(token,state,environment),null);
 }
 const token=owner.begin('session.create',{fromDraft:true},state,prefs);
 assert.equal(owner.initialize(token,state,environment),null);
 const direct=owner.begin('session.create',{},source(),prefs);
 assert.equal(owner.initialize(direct,source('fresh'),environment),null);
});
test('draft gets navigation default only, Canvas waits for a confirmed session',()=>{
 const {owner}=harness(),token=owner.begin('session.draft',{},source('old'),prefs);
 assert.deepEqual(actions(owner.initialize(token,source(),environment)),[['view.update',{patch:{navPinned:true,navExpanded:false}}]]);
});
test('manual false is saved only after acceptance, inherited from draft and restored per chat',()=>{
 const {owner}=harness(),draft=source(),manual=owner.begin('view.update',{patch:{navPinned:false}},draft,prefs);
 owner.manual(manual,draft,true);
 const creating=owner.begin('session.create',{fromDraft:true},draft,prefs),fresh=source('fresh');
 assert.deepEqual(actions(owner.initialize(creating,fresh,environment)).map(row=>row[0]),['canvas.visibility']);
 const closed=owner.begin('view.update',{patch:{navPinned:false}},fresh,prefs);owner.manual(closed,fresh,true);
 const selecting=owner.begin('session.select',{id:'fresh'},source('other'),prefs);
 assert.equal(owner.restoredNavigation(selecting,fresh),false);
 assert.equal(owner.restoredNavigation(selecting,source('wrong')),null);
});
test('rejected manual choice never fabricates an accepted cache override',()=>{
 const {owner}=harness(),draft=source(),manual=owner.begin('view.update',{patch:{navPinned:false}},draft,prefs);
 owner.manual(manual,draft,false);
 const token=owner.begin('session.create',{fromDraft:true},draft,prefs);
 assert.equal(actions(owner.initialize(token,source('fresh'),environment))[0][0],'view.update');
});
test('a manual close or newer destination during creation cancels its starting defaults',()=>{
 for(const [action,args] of [['view.update',{patch:{navPinned:false}}],['canvas.visibility',{open:false}],['session.select',{id:'other'}],['canvas.show',{}]]){
  const {owner}=harness(),token=owner.begin('session.create',{fromDraft:true},source(),prefs);
  owner.begin(action,args,source('fresh'),prefs);
  assert.equal(owner.initialize(token,source('fresh'),environment),null,action);
 }
});
test('preference edits do not toggle the current panes, initialization captures prior choice',()=>{
 const {owner}=harness(),choice={...prefs},token=owner.begin('session.create',{fromDraft:true},source(),choice);
 choice.navigation='closed';choice.canvas='closed';
 assert.equal(actions(owner.initialize(token,source('fresh'),environment)).length,2);
 assert.equal(startingLayoutActions(source('fresh'),{navigation:'layout',canvas:'layout'},environment).length,0);
});
test('small layouts consume defaults without overlays and do not reopen on later resize/reconnect',()=>{
 for(const available of [320,390,640]){
  const {owner}=harness(),token=owner.begin('session.create',{fromDraft:true},source(),prefs),state=source('fresh');
  assert.deepEqual(actions(owner.initialize(token,state,{available})),[]);
  assert.equal(owner.initialize(token,state,environment),null);
 }
 assert.equal(startingLayoutActions(source('fresh'),prefs,{available:800}).some(row=>row.action==='canvas.visibility'),false);
});
test('host/client boundaries and persistent initialization records survive remount without replay',()=>{
 const {owner,storage}=harness(),token=owner.begin('session.create',{fromDraft:true},source(),prefs),state=source('fresh');
 owner.initialize(token,state,environment);
 const reloaded=createLayoutStarts({storage:()=>storage,authentication:()=>authFor()}),again=reloaded.begin('session.create',{fromDraft:true},source(),prefs);
 assert.equal(reloaded.initialize(again,state,environment,{accepted:true,sessionId:'fresh'}),null);
 const changed=structuredClone(state);changed.client.hostInstanceId='other';
 assert.equal(owner.current({epoch:token.epoch,scope:token.scope,sessionId:'fresh'},changed),false);
});
test('dirty settings, pending visibility, browsing or scoped artifacts suppress optional defaults',()=>{
 for(const change of [
  state=>state.view.panel='settings',
  state=>state.view.settingsCanvas=true,
  state=>state.view.canvasDraft={open:true},
  state=>state.view.workSurface='home',
  state=>state.canvas.visibilityPending=true,
  state=>state.navigationPending=true,
 ]){
  const state=source('fresh');change(state);assert.deepEqual(startingLayoutActions(state,prefs,environment),[]);
 }
 assert.deepEqual(startingLayoutActions(source('fresh'),prefs,{...environment,dirty:true}),[]);
 for(const change of [
  state=>state.canvasArtifacts.push({id:'published',sessionId:'fresh',workspaceId:'workspace'}),
  state=>state.canvasWorkspace.views.push({id:'dirty',dirty:true}),
  state=>state.canvas.placeholder=false,
  state=>state.canvas.sessionId='another',
  state=>delete state.canvasArtifacts,
 ]){
  const state=source('fresh');change(state);
  assert.equal(startingLayoutActions(state,prefs,environment).some(row=>row.action==='canvas.visibility'),false);
 }
});
test('unrelated chat artifacts do not suppress a fresh empty overview default',()=>{
 const state=source('fresh');state.canvasArtifacts.push({id:'other',sessionId:'other',workspaceId:'workspace'});
 assert.equal(startingLayoutActions(state,prefs,environment).some(row=>row.action==='canvas.visibility'),true);
});
test('Closed is never a command to close existing tool output; Open is never canvas.show',()=>{
 const state=source('fresh');state.canvas={...state.canvas,open:true,placeholder:false};
 assert.deepEqual(startingLayoutActions(state,{navigation:'layout',canvas:'closed'},environment),[]);
 assert.deepEqual(startingLayoutActions(state,{navigation:'layout',canvas:'open'},environment),[]);
});
test('runner uses exact revision, normal dispatch, no retry after conflict or stale/manual input',async()=>{
 const {owner}=harness(),token=owner.begin('session.create',{fromDraft:true},source(),prefs),state=source('fresh'),calls=[];
 await applyStartingLayout(owner,token,{getState:()=>state,environment:()=>environment,dispatch:async(action,args,meta)=>{
  calls.push({action,args,meta});return {accepted:false};
 }});
 assert.equal(calls.length,1);assert.equal(calls[0].meta.expectedRevision,10);assert.equal(calls[0].meta.layoutAutomatic,true);
 assert.equal(calls[0].meta.layoutIsCurrent(),true);
 owner.begin('canvas.visibility',{open:false},state,prefs);
 assert.equal(calls[0].meta.layoutIsCurrent(),false);
 await applyStartingLayout(owner,token,{getState:()=>state,environment:()=>environment,dispatch:()=>assert.fail('must not retry')});
});
test('each optional Canvas open rechecks current publication and room after navigation settles',async()=>{
 for(const change of ['artifact','narrow']){
  const {owner}=harness(),token=owner.begin('session.create',{fromDraft:true},source(),prefs),state=source('fresh'),calls=[];
  let available=1920;
  await applyStartingLayout(owner,token,{getState:()=>state,environment:()=>({available}),dispatch:async(action,args)=>{
   calls.push(action);state.revision++;
   if(action==='view.update'){
    state.view={...state.view,...args.patch};
    if(change==='artifact')state.canvasArtifacts.push({id:'new',sessionId:'fresh',workspaceId:'workspace'});
    else available=390;
   }
   return {accepted:true};
  }});
  assert.deepEqual(calls,['view.update'],change);
 }
});
test('unrelated Canvas intent cannot erase an accepted manual navigation close',()=>{
 const {owner}=harness(),draft=source(),close=owner.begin('view.update',{patch:{navPinned:false}},draft,prefs);
 owner.begin('canvas.show',{},draft,prefs);owner.manual(close,draft,true);
 const token=owner.begin('session.create',{fromDraft:true},draft,prefs);
 assert.equal(actions(owner.initialize(token,source('fresh'),environment)).some(row=>row[0]==='view.update'),false);
});
test('a rejected newer navigation choice cannot erase an older accepted manual false',()=>{
 const {owner}=harness(),state=source('A');
 const first=owner.begin('view.update',{patch:{navPinned:true}},state,prefs);owner.manual(first,state,true);
 const close=owner.begin('view.update',{patch:{navPinned:false}},state,prefs);
 const reopen=owner.begin('view.update',{patch:{navPinned:true}},state,prefs);
 owner.manual(close,state,true);owner.manual(reopen,state,false);
 const select=owner.begin('session.select',{id:'A'},source('B'),prefs);
 assert.equal(owner.restoredNavigation(select,state),false);
});
test('manual receipt retains captured chat identity after optimistic navigation moves elsewhere',()=>{
 const {owner}=harness(),state=source('A');
 const close=owner.begin('view.update',{patch:{navPinned:false}},state,prefs);
 owner.begin('session.select',{id:'B'},state,prefs);
 owner.manual(close,source('B'),true);
 const select=owner.begin('session.select',{id:'A'},source('B'),prefs);
 assert.equal(owner.restoredNavigation(select,state),false);
});
test('draft manual false transfers to created chat and older late acceptance cannot overwrite it',()=>{
 const {owner}=harness(),draft=source(),state=source('A');
 const close=owner.begin('view.update',{patch:{navPinned:false}},draft,prefs);owner.manual(close,draft,true);
 const create=owner.begin('session.create',{fromDraft:true},draft,prefs);owner.initialize(create,state,environment);
 const select=owner.begin('session.select',{id:'A'},source('B'),prefs);
 assert.equal(owner.restoredNavigation(select,state),false);
 const older=owner.begin('view.update',{patch:{navPinned:false}},state,prefs);
 const newer=owner.begin('view.update',{patch:{navPinned:true}},state,prefs);
 owner.manual(newer,state,true);owner.manual(older,state,true);
 const returned=owner.begin('session.select',{id:'A'},source('B'),prefs);
 assert.equal(owner.restoredNavigation(returned,state),true);
});
test('normal navigation queue releases creation before its optional starting update joins',async()=>{
 const {owner}=harness();let state=source('old'),tail=Promise.resolve();const executed=[];
 function dispatch(action,args={},meta={}){
  const token=owner.begin(action,args,state,prefs,{automatic:meta.layoutAutomatic});
  const base=tail.then(()=>{
   executed.push(action);
   if(action==='session.draft')state=source();
   else if(action==='view.update')state={...state,revision:state.revision+1,view:{...state.view,...args.patch}};
   owner.manual(token,state,true);return {accepted:true};
  });
  tail=base.catch(()=>{});
  return base.then(async result=>{
   if(action==='session.draft')await applyStartingLayout(owner,token,{getState:()=>state,dispatch,environment:()=>environment});
   return result;
  });
 }
 const result=await Promise.race([dispatch('session.draft'),new Promise((_,reject)=>setTimeout(()=>reject(Error('queue deadlock')),100))]);
 assert.equal(result.accepted,true);assert.deepEqual(executed,['session.draft','view.update']);
 // The accepted outgoing manual receipt is bound to captured A, not the
 // actual optimistic navigation owner's current B projection.
 const navigation=createConversationNavigation(),a=source('A'),token=owner.begin('view.update',{patch:{navPinned:false}},a,prefs);
 a.sessions.push({id:'B'});navigation.begin(a,'B');
 assert.equal(navigation.apply(a).selectedSessionId,'B');
 owner.manual(token,a,true);
 const select=owner.begin('session.select',{id:'A'},source('B'),prefs);
 assert.equal(owner.restoredNavigation(select,a),false);
});

test('normal builtin shell selection restores accepted A false through A-B-A unchanged envelope',async()=>{
 const {owner}=harness(),a=source('A'),b=source('B');
 const close=owner.begin('view.update',{patch:{navPinned:false}},a,prefs);owner.manual(close,a,true);
 const open=owner.begin('view.update',{patch:{navPinned:true}},b,prefs);owner.manual(open,b,true);
 const envelope={clientId:'client',instanceId:'builtin-chats',generation:4,action:'session.select',args:{id:'A'}};
 const before=structuredClone(envelope),token=owner.begin('shell.command',envelope,b,prefs),calls=[];
 const state={...a,view:{navPinned:true}};
 await applyStartingLayout(owner,token,{getState:()=>state,environment:()=>environment,dispatch:async(action,args)=>{calls.push([action,args]);return {accepted:true}}});
 assert.deepEqual(calls,[['view.update',{patch:{navPinned:false,navExpanded:false}}]]);
 assert.deepEqual(envelope,before,'intent normalization never rewrites the server command');
});
test('wrapped sidebar selection invalidates older pending creation and guards its follow-up',()=>{
 const {owner}=harness(),create=owner.begin('session.create',{fromDraft:true},source(),prefs);
 owner.begin('shell.command',{clientId:'client',instanceId:'chats',action:'session.select',args:{id:'other'}},source(),prefs);
 assert.equal(owner.initialize(create,source('fresh'),environment),null);
});
test('fresh creation must match its confirmed receipt session ID, not any newly selected unseen chat',()=>{
 const {owner}=harness(),token=owner.begin('session.create',{fromDraft:true},source(),prefs);
 assert.equal(owner.initialize(token,source('unrelated'),environment,{accepted:true,sessionId:'created'}),null);
});
test('creation without a receipt-created identity cannot initialize guessed current selection',()=>{
 const {owner}=harness(),token=owner.begin('session.create',{fromDraft:true},source(),prefs);
 assert.equal(owner.initialize(token,source('fresh'),environment,{accepted:true}),null);
});
test('confirmed attach request plus matching authenticated baseline copies bounded A false across page IDs',()=>{
 const {owner,storage}=harness(),a=source('A'),closed=owner.begin('view.update',{patch:{navPinned:false}},a,prefs);
 owner.manual(closed,a,true);
 const page=source('B');page.client.id='new-page';page.view.navPinned=true;
 const reloaded=createLayoutStarts({storage:()=>storage,authentication:()=>authFor(page)});
 assert.equal(reloaded.resume(page,lineageFor(page)),true);
 const token=reloaded.begin('shell.command',{clientId:'new-page',instanceId:'chats',action:'session.select',args:{id:'A'}},page,prefs);
 const returned=source('A');returned.client.id='new-page';
 assert.equal(reloaded.restoredNavigation(token,returned),false);
});
test('resume rejects different history/host/current-client and an unconfirmed authentication baseline',()=>{
 for(const change of ['history','host','client','unconfirmed']){
  const {owner,storage}=harness(),a=source('A'),closed=owner.begin('view.update',{patch:{navPinned:false}},a,prefs);owner.manual(closed,a,true);
  const state=source('B');state.client.id='new-page';
  if(change==='history')state.client.historyScope='other-history';
  if(change==='host')state.client.hostInstanceId='other-host';
  const reloaded=createLayoutStarts({storage:()=>storage,authentication:()=>change==='unconfirmed'?{generation:0,baseline:null}:authFor(state)});
  reloaded.resume(state,{...lineageFor(state),clientId:change==='client'?'wrong-client':'new-page'});
  const returned={...state,selectedSessionId:'A'},token=reloaded.begin('session.select',{id:'A'},state,prefs);
  assert.equal(reloaded.restoredNavigation(token,returned),null,change);
 }
});
test('resume never overwrites a current-page manual choice or replays a migrated initialization',()=>{
 const {owner,storage}=harness(),a=source('A');
 const closed=owner.begin('view.update',{patch:{navPinned:false}},a,prefs);owner.manual(closed,a,true);
 const page={...a,client:{...a.client,id:'new-page'}};
 const reloaded=createLayoutStarts({storage:()=>storage,authentication:()=>authFor(page)});
 const opened=reloaded.begin('view.update',{patch:{navPinned:true}},page,prefs);reloaded.manual(opened,page,true);
 reloaded.resume(page,lineageFor(page));
 const token=reloaded.begin('session.select',{id:'A'},source('B'),prefs);
 // Use a token actually issued by the current page, not the old live client.
 const selected=reloaded.begin('session.select',{id:'A'},{...page,selectedSessionId:'B'},prefs);
 assert.equal(reloaded.restoredNavigation(selected,page),true);assert.equal(reloaded.restoredNavigation(token,page),null);
});
test('authentication generation changes suspend old plans/restoration and legacy host-only rows do not migrate',()=>{
 const {owner,storage}=harness(),state=source('A');let generation=0;
 const guarded=createLayoutStarts({storage:()=>storage,authentication:()=>authFor(state,generation)});
 const closed=guarded.begin('view.update',{patch:{navPinned:false}},state,prefs);guarded.manual(closed,state,true);
 const token=guarded.begin('session.select',{id:'A'},state,prefs);
 generation++;
 assert.equal(guarded.restoredNavigation(token,state),null);
 storage.setItem('amplifier.chat.layout-start.v1',JSON.stringify({[JSON.stringify([JSON.stringify(['host','client']),'A'])]:{manualNavigation:true,navigation:false}}));
 const page={...state,client:{...state.client,id:'new-page'}},legacy=createLayoutStarts({storage:()=>storage,authentication:()=>authFor(page)});
 legacy.resume(page,lineageFor(page));
 const selected=legacy.begin('session.select',{id:'A'},page,prefs);assert.equal(legacy.restoredNavigation(selected,page),null);
});
test('requested resume ID alone or a stale attach/auth identity never authorizes private journal migration',()=>{
 const {owner,storage}=harness(),a=source('A'),close=owner.begin('view.update',{patch:{navPinned:false}},a,prefs);owner.manual(close,a,true);
 const page={...a,client:{...a.client,id:'new-page'}};
 for(const lineage of [
  {clientId:'new-page',resumeClientId:'client'},
  {...lineageFor(page),resumedClientId:null},
  {...lineageFor(page),generation:1},
  {...lineageFor(page),historyScope:'other'},
  {...lineageFor(page),hostInstanceId:'other'},
 ]){
  const reloaded=createLayoutStarts({storage:()=>storage,authentication:()=>authFor(page)});
  assert.equal(reloaded.resume(page,lineage),false);
  const select=reloaded.begin('session.select',{id:'A'},page,prefs);assert.equal(reloaded.restoredNavigation(select,page),null);
 }
});