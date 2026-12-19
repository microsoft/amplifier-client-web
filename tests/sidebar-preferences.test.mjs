import test from 'node:test';
import assert from 'node:assert/strict';
import {createSidebarPreferences,sidebarPreferencePatch} from '../src/sidebar-preferences.js';
import {createLayoutStarts} from '../src/chat-layout-start.js';

const client={id:'page-one',historyScope:'account',hostInstanceId:'host'};
const authentication={generation:0,baseline:{generation:0,scope:'account',host:'host'}};
const choices={navPinned:false,navMode:'status',navAge:'14d',navShowAgentCreated:false,navPinnedWorkspaceLocation:'workspaces',
 navSectionsCollapsed:['pinned','workspaces','recent'],navStatusCollapsed:['attention','idle'],navStatusExpanded:['working']};
const store=()=>{
 const rows=new Map();
 return {rows,getItem:key=>rows.get(key)??null,setItem:(key,value)=>rows.set(key,value)};
};
const save=(owner,patch=choices,accepted=true)=>owner.settle(owner.begin(client,patch,authentication),client,authentication,accepted);

test('explicit sidebar choices survive a fresh page and host restart, not another account or origin',()=>{
 const storage=store(),owner=createSidebarPreferences({storage:()=>storage});
 save(owner);
 const fresh=createSidebarPreferences({storage:()=>storage});
 assert.deepEqual(fresh.read({...client,id:'new-PWA-page'}),choices);
 assert.deepEqual(fresh.read({...client,historyScope:'other-account'}),{});
 assert.deepEqual(fresh.read({...client,hostInstanceId:'restarted-runtime'}),choices,'a per-start UUID is not durable identity');
 assert.deepEqual(createSidebarPreferences({storage:()=>store()}).read(client),{},'another origin has a separate localStorage');
 assert.deepEqual(fresh.read({id:client.id,hostInstanceId:client.hostInstanceId}),{});
 assert.equal(storage.rows.size,1);
 assert.ok(![...storage.rows.keys()][0].includes(client.id));
 assert.equal([...storage.rows.keys()][0],'amplifier.sidebar.v1:'+client.historyScope);
});
test('only the sidebar allowlist is stored; hover, searches, pages, drafts and cached results are never saved',()=>{
 const storage=store(),owner=createSidebarPreferences({storage:()=>storage});
 save(owner,{...choices,navExpanded:true,navFilter:'private search',draft:'private draft',navRecentView:{navFilter:'private'},
  navStatusPages:{idle:2},workspaceDraft:{name:'private'},sidebarNavigation:{items:['private']}});
 assert.deepEqual(owner.read(client),choices);
 assert.deepEqual(JSON.parse([...storage.rows.values()][0]),choices);
 assert.equal(owner.begin(client,{navExpanded:true},authentication),null);
 assert.equal(owner.begin(client,{navExpanded:false},authentication),null);
 assert.deepEqual(sidebarPreferencePatch({navPinned:'false',navMode:'typo',navAge:Date.now(),navShowAgentCreated:'yes',navHidePinned:'yes',navPinnedWorkspaceLocation:'other',navSectionsCollapsed:['unknown']}),{});
 assert.deepEqual(sidebarPreferencePatch({navShowAgentCreated:true,navHidePinned:true,navPinnedWorkspaceLocation:'pinned'}),
  {navShowAgentCreated:true,navHidePinned:true,navPinnedWorkspaceLocation:'pinned'});
});
test('rejected, unconfirmed and old-authentication choices cannot replace confirmed preferences',()=>{
 const storage=store(),owner=createSidebarPreferences({storage:()=>storage});
 save(owner);
 save(owner,{navPinned:true},false);
 assert.equal(owner.read(client).navPinned,false);
 const token=owner.begin(client,{navPinned:true},authentication);
 owner.settle(token,client,{generation:1,baseline:{...authentication.baseline,generation:1}},true);
 owner.settle(token,{...client,historyScope:'other-account'},authentication,true);
 owner.settle(token,{...client,hostInstanceId:'new-runtime'},{generation:0,baseline:{...authentication.baseline,host:'new-runtime'}},true);
 assert.equal(owner.read(client).navPinned,false);
 assert.equal(owner.begin(client,{navPinned:true},{generation:0,baseline:null}),null);
});
test('out-of-order accepted receipts merge by field; an older accepted choice survives a newer rejection',()=>{
 const storage=store(),owner=createSidebarPreferences({storage:()=>storage});
 const old=owner.begin(client,{navPinned:false,navMode:'status'},authentication),newer=owner.begin(client,{navPinned:true},authentication);
 owner.settle(newer,client,authentication,true);owner.settle(old,client,authentication,true);
 assert.deepEqual(owner.read(client),{navPinned:true,navMode:'status'});
 const close=owner.begin(client,{navPinned:false},authentication),reopen=owner.begin(client,{navPinned:true},authentication);
 owner.settle(reopen,client,authentication,false);owner.settle(close,client,authentication,true);
 assert.equal(owner.read(client).navPinned,false);
});
test('two stale tab owners merge only their explicit fields into the latest storage record',()=>{
 const storage=store(),a=createSidebarPreferences({storage:()=>storage}),b=createSidebarPreferences({storage:()=>storage});
 save(a,{navPinned:true});
 assert.equal(b.read(client).navPinned,true);
 save(a,{navPinned:false});
 assert.equal(b.read(client).navPinned,true,'no live layout synchronization is required');
 save(b,{navMode:'status'});
 assert.deepEqual(createSidebarPreferences({storage:()=>storage}).read(client),{navPinned:false,navMode:'status'});
 save(a,{navAge:'14d'});
 assert.deepEqual(createSidebarPreferences({storage:()=>storage}).read(client),{navPinned:false,navMode:'status',navAge:'14d'});
});
test('a full store retains unsaved page fields while merging another tab after storage recovers',()=>{
 const storage=store(),write=storage.setItem,a=createSidebarPreferences({storage:()=>storage}),b=createSidebarPreferences({storage:()=>storage});
 save(a,{navPinned:true});b.read(client);
 storage.setItem=()=>{throw Error('full')};
 save(a,{navPinned:false});
 assert.equal(a.read(client).navPinned,false);
 storage.setItem=write;
 save(b,{navAge:'14d'});
 save(a,{navMode:'status'});
 assert.deepEqual(createSidebarPreferences({storage:()=>storage}).read(client),{navPinned:false,navMode:'status',navAge:'14d'});
});
test('missing, blocked, full or corrupt storage cannot break navigation or leak malformed fields',()=>{
 for(const storage of [
  ()=>undefined,
  ()=>{throw Error('SecurityError')},
  ()=>({getItem:()=>'{bad JSON',setItem:()=>{throw Error('QuotaExceededError')}}),
  ()=>({getItem:()=>JSON.stringify({navPinned:false,navMode:'bad',navAge:'last Tuesday',navSectionsCollapsed:'workspaces'}),setItem:()=>{throw Error('full')}}),
 ]){
  const owner=createSidebarPreferences({storage});
  assert.doesNotThrow(()=>owner.read(client));
  save(owner);
  assert.deepEqual(owner.read(client),choices,'page-local explicit choices work even when persistence does not');
 }
});
test('browser-wide navigation overrides old per-chat restore and starting defaults without disabling Canvas starts',()=>{
 for(const pinned of [true,false]){
  const storage=store(),owner=createLayoutStarts({storage:()=>storage,authentication:()=>authentication,navigationPreference:()=>pinned});
  const source=id=>({client,revision:1,selectedSessionId:id,attachmentDraftId:'draft',selectedWorkspaceId:'workspace',sessions:id?[{id}]:[],
   view:{navPinned:pinned},canvas:{id:'canvas',placeholder:true,sessionId:id,workspaceId:'workspace',open:false},canvasWorkspace:{views:[]},canvasArtifacts:[]});
  const a=source('a'),manual=owner.begin('view.update',{patch:{navPinned:!pinned}},a,{navigation:pinned?'closed':'open',canvas:'open'});
  owner.manual(manual,a,true);
  assert.equal(owner.restoredNavigation(owner.begin('session.select',{id:'a'},source('b'),{}),a),null);
  const token=owner.begin('session.create',{fromDraft:true},source(null),{navigation:pinned?'closed':'open',canvas:'open'});
  const plan=owner.initialize(token,source('fresh'),{available:1920},{accepted:true,sessionId:'fresh'});
  assert.deepEqual(plan.actions.map(row=>row.action),['canvas.visibility']);
 }
});
test('unread status group is never persisted or restored collapsed while other groups and expanded state survive',()=>{
 assert.deepEqual(sidebarPreferencePatch({navStatusCollapsed:['unread'],navStatusExpanded:['unread','working']}),
  {navStatusCollapsed:[],navStatusExpanded:['unread','working']});
 assert.deepEqual(sidebarPreferencePatch({navStatusCollapsed:['unread','attention','idle','unread']}),
  {navStatusCollapsed:['attention','idle']});
 assert.deepEqual(sidebarPreferencePatch({navStatusCollapsed:['unread','unknown']}),{});
 const storage=store(),owner=createSidebarPreferences({storage:()=>storage});
 save(owner,{navMode:'status',navStatusCollapsed:['unread','idle'],navStatusExpanded:['unread']});
 assert.deepEqual(owner.read(client),{navMode:'status',navStatusCollapsed:['idle'],navStatusExpanded:['unread']});
 assert.deepEqual(JSON.parse([...storage.rows.values()][0]),{navMode:'status',navStatusCollapsed:['idle'],navStatusExpanded:['unread']});
 // Legacy localStorage records containing ['unread'] normalize on read without dropping other fields.
 storage.setItem('amplifier.sidebar.v1:'+client.historyScope,JSON.stringify({navMode:'status',navStatusCollapsed:['unread'],navSectionsCollapsed:['workspaces']}));
 const fresh=createSidebarPreferences({storage:()=>storage});
 assert.deepEqual(fresh.read(client),{navMode:'status',navStatusCollapsed:[],navSectionsCollapsed:['workspaces']});
 storage.setItem('amplifier.sidebar.v1:'+client.historyScope,JSON.stringify({navMode:'status',navStatusCollapsed:['unread','attention','idle']}));
 assert.deepEqual(createSidebarPreferences({storage:()=>storage}).read(client),{navMode:'status',navStatusCollapsed:['attention','idle']});
});