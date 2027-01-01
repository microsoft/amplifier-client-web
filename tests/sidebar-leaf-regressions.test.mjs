// Source-unit fixtures only: actual component handlers/effects, shallow JSX,
// deterministic hook commits and synthetic focus nodes. These are not DOM,
// browser, main-queue, producer, filesystem or physical-keyboard acceptance.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {transformSync} from 'esbuild';
import {activityFor,relativeActivity,sessionIdentity} from '../src/navigation-presentation.js';
import {hasNavigationResource,statusGroupBadgeCount} from '../src/shell/navigation-demand.js';
import {workGroups} from '../src/work-status.js';
import {sessionAgentSummaryLine} from '../src/chat-search.js';
import {buildSessionUri} from '../src/session-link.js';
import {writeClipboardText} from '../src/clipboard-copy.js';
import {isExternalOnlyConversation} from '../src/external-participants.js';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
function between(source,start,end){
 const begin=source.indexOf(start),finish=source.indexOf(end,begin+start.length);
 assert.ok(begin>=0&&finish>begin,`Source boundary missing: ${start} / ${end}`);
 assert.equal(source.indexOf(start,begin+start.length),-1,`Ambiguous source boundary: ${start}`);
 return source.slice(begin,finish).replace(/^export /gm,'');
}
const source=read('../src/shell/navigation-components.jsx');
// Only transpile owned source slices; do not rewrite handlers or reproduce the
// acceptance/focus formula in a test implementation. Imports are injected below.
const compiled=transformSync([
 between(source,'export function ChatRename(','\nexport function useNavigationController('),
 between(source,'export function ChatDetails(','\nfunction SidebarSection('),
 between(source,'function StatusGroup(','\nfunction QuietSidebar('),
 between(read('../src/attention.jsx'),'export const readItems=','// Capture only the items'),
 between(read('../src/navigation-details.jsx'),'export function navigationDetailsContext(','// Portals stay inside'),
].join('\n'),{loader:'jsx',format:'cjs',jsx:'transform',sourcefile:'sidebar-leaves.source.jsx'}).code;
const opaque=()=>null;
const dependencies={
 activityFor,relativeActivity,sessionIdentity,hasNavigationResource,statusGroupBadgeCount,workGroups,
 sessionAgentSummaryLine,buildSessionUri,writeClipboardText,isExternalOnlyConversation,
 ...Object.fromEntries([
  'MessageCircle','Check','RefreshCw','X','Pin','Pencil','ArrowUpRight','Trash2','ChevronRight','Share2','Copy','Link2','Folder',
  'NavigationStatus','CopyDetail','SessionLink','DependencyWaitingContent','ArchiveButton','ChatRow','NavigationResourceStatus',
 ].map(name=>[name,opaque])),
};
function deferred(){
 let resolve,reject;
 const promise=new Promise((yes,no)=>{resolve=yes;reject=no});
 return {promise,resolve,reject};
}
const plain=value=>JSON.parse(JSON.stringify(value));
// Cross-realm Promise.resolve adopts injected receipts through extra jobs.
// One host turn drains that chain without assuming a particular job count.
const microtasks=()=>new Promise(resolve=>setImmediate(resolve));

function focusDocument(){
 const document={activeElement:null,focusCalls:[]};
 document.node=(name,props={})=>({
  name,props,isConnected:true,
  focus(options){
   document.focusCalls.push({node:this,options});
   // Match the important native distinction: calling focus on a disabled node
   // is observable to the test, but must not make it the active element.
   if(this.isConnected&&!this.props.disabled)document.activeElement=this;
  },
 });
 document.body=document.node('BODY');
 document.outside=document.node('Outside action');
 document.editor=document.node('Rename editor');
 const renameForm={ownerDocument:document,contains:node=>node===document.editor};
 document.editor.closest=selector=>selector==='.a-nav-chat-rename'?renameForm:null;
 document.activeElement=document.body;
 return document;
}
function elements(value){
 if(Array.isArray(value))return value.flatMap(elements);
 if(!value||typeof value!=='object'||!value.props)return [];
 return [value,...elements(value.props.children)];
}
const text=node=>{
 if(Array.isArray(node))return node.map(text).join('');
 if(node==null||typeof node==='boolean')return '';
 return typeof node==='object'?text(node.props?.children):String(node);
};
function one(tree,predicate,label){
 const matches=elements(tree).filter(predicate);
 assert.equal(matches.length,1,`Expected one ${label}, got ${matches.length}`);
 return matches[0];
}

// This intentionally small injected React facade supports only these leaves:
// stable hook slots, dependency-sensitive effects after ref commit, state
// rerenders and unmount cleanup. Descendant components remain shallow/opaque.
// The host adapter implements selectors against the actual emitted JSX props,
// not a second copy of the component's focus-target selection logic.
function sourceUnit(name,document){
 let cursor=0,dirty=false,mounted=true,component,props,tree=null,hosts=new Map(),queue=[];
 const slots=[];
 let lateWrites=0;
 const slot=(kind,create)=>{
  const index=cursor++;
  if(!slots[index])slots[index]={kind,...create()};
  assert.equal(slots[index].kind,kind,`Hook order changed at ${index}`);
  return slots[index];
 };
 const effect=(kind,callback,deps)=>{
  const entry=slot(kind,()=>({deps:null,cleanup:null}));
  if(!entry.deps||!deps||deps.length!==entry.deps.length||deps.some((value,index)=>!Object.is(value,entry.deps[index]))){
   entry.deps=deps;
   queue.push({kind,run(){entry.cleanup?.();entry.cleanup=callback()}});
  }
 };
 const React={
  Fragment:Symbol('Fragment'),
  createElement(type,attributes,...children){return {type,props:{...attributes,children}}},
  useRef(value){return slot('ref',()=>({value:{current:value}})).value},
  useId(){return slot('id',()=>({value:'leaf-'+cursor})).value},
  useState(initial){
   const entry=slot('state',()=>({value:typeof initial==='function'?initial():initial}));
   entry.set ||= value=>{
    if(!mounted){lateWrites++;return}
    const next=typeof value==='function'?value(entry.value):value;
    if(!Object.is(next,entry.value)){entry.value=next;dirty=true}
   };
   return [entry.value,entry.set];
  },
  useEffect(callback,deps){effect('passive',callback,deps)},
  useLayoutEffect(callback,deps){effect('layout',callback,deps)},
 };
 const components=runInNewContext(compiled+'\n;({ChatRename,ChatDetails,StatusGroup})',{
  ...dependencies,...React,React,document,
 },{filename:'sidebar-leaves.source.vm.js'});
 component=components[name];
 assert.equal(typeof component,'function');
 function query(node,selector){
  const descendants=elements(node.element.props.children);
  if(selector==='.a-sidebar-section-heading button'){
   const heading=descendants.find(item=>item.props.className?.split(' ').includes('a-sidebar-section-heading'));
   return elements(heading?.props.children).find(item=>item.type==='button')?.host||null;
  }
  const attribute=selector.match(/^\[([^\]=]+)(?:="([^"]*)")?\](:not\(:disabled\))?$/);
  assert.ok(attribute,`Unsupported synthetic selector: ${selector}`);
  const [,key,value,enabled]=attribute;
  return descendants.find(item=>typeof item.type==='string'&&Object.hasOwn(item.props,key)
   &&(value===undefined||item.props[key]===value)&&(!enabled||!item.props.disabled))?.host||null;
 }
 function commit(){
  const next=new Map();
  function visit(value,path='root'){
   if(Array.isArray(value)){value.forEach((child,index)=>visit(child,path+'.'+index));return}
   if(!value||typeof value!=='object'||!value.props)return;
   if(typeof value.type==='string'){
    const key=path+':'+value.type,node=hosts.get(key)||document.node(key);
    node.props=value.props;node.element=value;node.isConnected=true;
    node.querySelector=selector=>query(node,selector);
    value.host=node;next.set(key,node);
   }
   visit(value.props.children,path+'.children');
  }
  visit(tree);
  for(const [key,node] of hosts)if(next.get(key)!==node){
   node.isConnected=false;
   if(document.activeElement===node)document.activeElement=document.body;
   if(node.props.ref&&typeof node.props.ref==='object')node.props.ref.current=null;
  }
  hosts=next;
  for(const node of hosts.values()){
   if(node.props.ref&&typeof node.props.ref==='object')node.props.ref.current=node;
   if(node.props.disabled&&document.activeElement===node)document.activeElement=document.body;
  }
 }
 function render(next=props){
  assert.ok(mounted,'Cannot render an unmounted source unit');
  props=next;
  let iterations=0;
  do{
   assert.ok(++iterations<=20,'Source unit did not settle within 20 commits');
   dirty=false;cursor=0;queue=[];
   tree=component(props);commit();
   const effects=queue;
   for(const phase of ['layout','passive'])for(const pending of effects)if(pending.kind===phase)pending.run();
  }while(dirty);
  return tree;
 }
 return {
  components,render,get tree(){return tree},get lateWrites(){return lateWrites},
  flush(){if(dirty&&mounted)render();return tree},
  unmount(){
   for(const entry of slots)entry.cleanup?.();
   for(const node of hosts.values()){
    node.isConnected=false;
    if(node.props.ref&&typeof node.props.ref==='object')node.props.ref.current=null;
    if(document.activeElement===node)document.activeElement=document.body;
   }
   mounted=false;tree=null;hosts.clear();
  },
 };
}

function detailsFixture({unread=false,document=focusDocument(),close,dispatch}={}){
 const receipt=deferred(),calls=[],draftCalls=[],closes=[];
 const chat={id:'a',title:'Chat A',workspace:'/workspace',workspaceName:'Workspace',recentActivityAt:1};
 let model={
  state:{selectedSessionId:'selected',selectedWorkspaceId:'workspace',view:{workSurface:'chat'},library:{bounded:true},
   attention:{sessions:{a:unread?1:0},items:unread?[
    {id:'completion:a',sessionId:'a',fingerprint:'seen-a',read:false},
    {id:'completion:other',sessionId:'other',fingerprint:'not-seen',read:false},
   ]:[]}},
  draft:{},prefix:'test-chats',
  act:(...args)=>{calls.push(plain(args));return dispatch?dispatch(...args):receipt.promise},
  setDraft:value=>{draftCalls.push(plain(value));return receipt.promise},
  choose(){throw Error('Unexpected selection in a leaf fixture')},
 };
 const unit=sourceUnit('ChatDetails',document);
 let currentChat=chat;
 const render=({draft=model.draft,state=model.state,chat=currentChat}={})=>{
  currentChat=chat;model={...model,draft,state};
  unit.render({chat,model,now:2,close:(...args)=>{closes.push(args);close?.(...args)}});
 };
 render();
 return {
  unit,document,receipt,calls,draftCalls,closes,render,
  get model(){return model},
  readButton:()=>one(unit.tree,node=>node.type==='button'&&node.props['data-action']===(unread?'attention.read':'session.markUnread'),'read-state action'),
  renameButton:()=>one(unit.tree,node=>node.type==='button'&&node.props['aria-label']==='Rename '+currentChat.title,'Rename invoker'),
  cancel:()=>one(unit.tree,node=>node.type===unit.components.ChatRename,'shallow ChatRename').props.cancel(),
  alerts:()=>elements(unit.tree).filter(node=>node.props.role==='alert').map(text),
 };
}

for(const unread of [true,false])for(const wrapped of [false,true]){
 const direction=unread?'read':'unread';
 test(`${direction}: resolved ${wrapped?'nested':'direct'} refusal keeps details open, reports error and reenables control`,async()=>{
  const f=detailsFixture({unread});
  try{
   const button=f.readButton(),pending=button.props.onClick();f.unit.flush();
   assert.equal(f.readButton().props.disabled,true);assert.equal(text(f.readButton()),'Saving…');
   await button.props.onClick();assert.equal(f.calls.length,1,'Pending action is single-flight');
   const result={accepted:false,error:`Fixture ${direction} callback refused`};
   f.receipt.resolve(wrapped?{accepted:true,result}:result);await pending;f.unit.flush();
   assert.deepEqual(f.closes,[]);assert.deepEqual(f.alerts(),[result.error]);
   assert.equal(f.readButton().props.disabled,false);
   assert.equal(text(f.readButton()),unread?'Mark read':'Mark unread');
   assert.deepEqual(f.calls,unread?
    [['attention.read',{ids:['completion:a'],fingerprints:{'completion:a':'seen-a'}}]]:
    [['session.markUnread',{id:'a'}]]);
  }finally{f.unit.unmount()}
 });
 test(`${direction}: only confirmed ${wrapped?'nested':'direct'} acceptance closes the current details once`,async()=>{
  const f=detailsFixture({unread});
  try{
   const pending=f.readButton().props.onClick();f.unit.flush();assert.deepEqual(f.closes,[]);
   f.receipt.resolve(wrapped?{accepted:true,result:{accepted:true}}:{accepted:true});
   await pending;f.unit.flush();
   assert.deepEqual(f.closes,[[]]);assert.deepEqual(f.alerts(),[]);assert.equal(f.calls.length,1);
  }finally{f.unit.unmount()}
 });
}
for(const unread of [true,false])test(`${unread?'read':'unread'}: a missing acceptance is not a successful close`,async()=>{
 const f=detailsFixture({unread});
 try{
  const pending=f.readButton().props.onClick();
  f.receipt.resolve({});await pending;f.unit.flush();
  assert.deepEqual(f.closes,[]);assert.match(f.alerts().join(''),/confirm the read state change/);
  assert.equal(f.readButton().props.disabled,false);assert.equal(f.calls.length,1);
 }finally{f.unit.unmount()}
});
for(const unread of [true,false])test(`${unread?'read':'unread'}: old unmounted success cannot close a newer peek`,async()=>{
 const document=focusDocument(),closed=[];let visible='old';
 const close=()=>{closed.push(visible);visible=null};
 const old=detailsFixture({unread,document,close}),pending=old.readButton().props.onClick();
 old.unit.flush();old.unit.unmount();visible='new';
 const current=detailsFixture({unread,document,close});
 try{
  old.receipt.resolve({accepted:true});await pending;
  assert.equal(visible,'new');assert.deepEqual(closed,[]);assert.equal(old.unit.lateWrites,0);
  assert.deepEqual(current.alerts(),[]);assert.equal(current.readButton().props.disabled,false);
  const own=current.readButton().props.onClick();
  current.receipt.resolve({accepted:true});await own;current.unit.flush();
  assert.deepEqual(closed,['new']);assert.equal(visible,null);
 }finally{current.unit.unmount()}
});
for(const outcome of ['accepted','refused'])test(`read: ${outcome} receipt from an old navigation context cannot affect current details`,async()=>{
 const f=detailsFixture({unread:true});
 try{
  const pending=f.readButton().props.onClick();f.unit.flush();
  f.render({state:{...f.model.state,selectedWorkspaceId:'new-workspace'}});
  f.receipt.resolve(outcome==='accepted'?{accepted:true}:{accepted:false,error:'Obsolete read error'});
  await pending;f.unit.flush();
  assert.deepEqual(f.closes,[]);assert.deepEqual(f.alerts(),[]);
  assert.equal(f.readButton().props.disabled,false);assert.equal(f.calls.length,1);
 }finally{f.unit.unmount()}
});

function beginRename(f){
 f.render({draft:{mode:'chat-rename',id:'a',name:'Kept draft'}});
 f.document.activeElement=f.document.editor;
 return f.cancel();
}
test('rename Cancel: clear snapshot before held ACK restores remounted Rename from BODY only after acceptance',async()=>{
 const f=detailsFixture();
 try{
  const pending=beginRename(f);
  f.render({draft:{}});f.document.activeElement=f.document.body;
  assert.deepEqual(f.document.focusCalls,[],'A clear snapshot alone is not close acceptance');
  f.receipt.resolve({accepted:true});await pending;f.unit.flush();
  assert.equal(f.document.activeElement,f.renameButton().host);
  assert.deepEqual(f.document.focusCalls.map(call=>call.node.props['aria-label']),['Rename Chat A']);
  assert.deepEqual(plain(f.document.focusCalls[0].options),{preventScroll:true});
  f.document.activeElement=f.document.body;f.render();
  assert.equal(f.document.focusCalls.length,1,'The return token is consumed');
  assert.deepEqual(f.draftCalls,[{}]);assert.deepEqual(f.closes,[]);
 }finally{f.unit.unmount()}
});
test('rename Cancel: meaningful outside focus is not stolen by the delayed accepted close',async()=>{
 const f=detailsFixture();
 try{
  const pending=beginRename(f);f.render({draft:{}});
  f.document.activeElement=f.document.outside;
  f.receipt.resolve({accepted:true,result:{accepted:true}});await pending;f.unit.flush();
  assert.equal(f.document.activeElement,f.document.outside);assert.deepEqual(f.document.focusCalls,[]);
  f.document.activeElement=f.document.body;f.render();
  assert.deepEqual(f.document.focusCalls,[],'A skipped return must not survive for later BODY focus');
 }finally{f.unit.unmount()}
});
for(const mode of ['chat-rename','rename'])for(const arrival of ['before ACK','after ACK before commit'])
test(`rename Cancel: newer ${mode} draft ${arrival} invalidates the old focus return permanently`,async()=>{
 const f=detailsFixture();
 try{
  const pending=beginRename(f);f.render({draft:{}});f.document.activeElement=f.document.body;
  const newer={mode,id:mode==='chat-rename'?'a':'workspace',name:'Newer editor visit'};
  if(arrival==='before ACK')f.render({draft:newer});
  f.receipt.resolve({accepted:true});await pending;
  // In the second ordering the ACK's state update and the newer host draft
  // commit together. The layout effect must consume, not defer, the old token.
  f.render({draft:newer});f.unit.flush();
  assert.deepEqual(f.document.focusCalls,[]);assert.deepEqual(f.model.draft,newer);
  f.render({draft:{}});assert.deepEqual(f.document.focusCalls,[]);
  assert.equal(f.document.activeElement,f.document.body);assert.deepEqual(f.draftCalls,[{}]);
 }finally{f.unit.unmount()}
});
for(const outcome of ['direct refusal','nested refusal','rejection'])test(`rename Cancel: held ${outcome} keeps the editor and exposes the close error`,async()=>{
 const f=detailsFixture();
 try{
  const pending=beginRename(f);
  assert.deepEqual(f.alerts(),[]);assert.deepEqual(f.document.focusCalls,[]);
  const error='Fixture rename close refused';
  if(outcome==='rejection')f.receipt.reject(Error(error));
  else f.receipt.resolve(outcome==='nested refusal'?{accepted:true,result:{accepted:false,error}}:{accepted:false,error});
  await pending;f.unit.flush();
  assert.equal(f.model.draft.name,'Kept draft');
  assert.equal(elements(f.unit.tree).filter(node=>node.type===f.unit.components.ChatRename).length,1);
  assert.deepEqual(f.alerts(),[error]);assert.deepEqual(f.document.focusCalls,[]);
  assert.deepEqual(f.draftCalls,[{}]);assert.deepEqual(f.closes,[]);
 }finally{f.unit.unmount()}
});

function statusFixture({index=0,pages=3,dispatch}={}){
 const kind='working',resource=workGroups[kind].resource,document=focusDocument(),calls=[],receipt=deferred();
 let model={state:{navigationResourceScope:['client','chats'],generation:1,selectedSessionId:'a',selectedWorkspaceId:'w',
  workHomePinnedScope:'all',navigationResources:[resource]},refreshResources(){}};
 let view={navStatusExpanded:[kind],navStatusPages:{[kind]:index},navAge:'all'};
 const page=(at,count=pages)=>({
  items:[],total:count*2,pages:count,index:at,requestedIndex:at,start:at*2,end:(at+1)*2,
  workScope:model.state.workHomePinnedScope||'all',scope:{age:view.navAge||'all'},
 });
 model.state[resource]=page(index);
 const updateSidebar=value=>{calls.push(plain(value));return dispatch?dispatch(value,calls.length):receipt.promise};
 const unit=sourceUnit('StatusGroup',document);
 const render=()=>unit.render({kind,model,navigation:{sidebarView:view,updateSidebar},now:2});
 const change=({state={},sidebar={}}={})=>{
  model={...model,state:{...model.state,...state}};view={...view,...sidebar};render();
 };
 render();
 const button=direction=>one(unit.tree,node=>node.type==='button'&&node.props['data-status-page']===direction,direction+' status page');
 return {
  unit,document,calls,receipt,button,change,
  turn(direction){
   const control=button(direction);assert.equal(control.props.disabled,false,'Fixture must start with an enabled page action');
   control.host.focus();document.focusCalls.length=0;control.props.onClick();
  },
  loading(at){
   view={...view,navStatusPages:{...view.navStatusPages,[kind]:at}};
   change({state:{navigationResources:[]}});
  },
  arrive(at,{count=pages,pageIndex=at}={}){
   view={...view,navStatusPages:{...view.navStatusPages,[kind]:at}};
   change({state:{navigationResources:[resource],[resource]:{...page(pageIndex,count),requestedIndex:at}}});
  },
 };
}
function expectFocus(f,direction){
 assert.equal(f.document.focusCalls.length,1);
 const target=f.document.focusCalls[0].node;
 assert.equal(target.props.disabled,false,'Must never attempt to focus a disabled endpoint');
 assert.equal(target.props['data-status-page'],direction);
 assert.equal(f.document.activeElement,target);assert.notEqual(target,f.document.body);
 assert.deepEqual(plain(f.document.focusCalls[0].options),{preventScroll:true});
}
for(const [direction,at,fallback] of [['previous',0,'next'],['next',2,'previous']])
test(`Status: arriving at ${at===0?'first':'last'} page focuses enabled ${fallback}, not disabled ${direction} or BODY`,()=>{
 const f=statusFixture({index:1});
 try{
  f.turn(direction);f.loading(at);
  assert.equal(f.document.activeElement,f.document.body);assert.deepEqual(f.document.focusCalls,[]);
  f.arrive(at);expectFocus(f,fallback);
  assert.equal(f.button(direction).props.disabled,true);
  assert.deepEqual(f.calls,[{navStatusPages:{working:at}}]);
 }finally{f.unit.unmount()}
});
for(const [index,direction] of [[0,'next'],[2,'previous']])
test(`Status: middle-page arrival preserves the enabled ${direction} direction`,()=>{
 const f=statusFixture({index});
 try{f.turn(direction);f.loading(1);f.arrive(1);expectFocus(f,direction)}finally{f.unit.unmount()}
});
test('Status: when pagination disappears the local section heading is the focusable fallback',()=>{
 const f=statusFixture({index:1});
 try{
  f.turn('previous');f.loading(0);f.arrive(0,{count:1});
  assert.equal(f.document.focusCalls.length,1);
  const target=f.document.focusCalls[0].node;
  assert.equal(target.element.type,'button');assert.equal(target.props['aria-expanded'],true);
  assert.notEqual(target.props.disabled,true);assert.equal(target.props['data-status-page'],undefined);
  assert.equal(f.document.activeElement,target);assert.notEqual(target,f.document.body);
 }finally{f.unit.unmount()}
});
test('Status: matching request metadata with the wrong displayed page cannot consume restoration',()=>{
 const f=statusFixture();
 try{
  f.turn('next');f.loading(1);f.arrive(1,{pageIndex:0});
  assert.equal(f.button('previous').props.disabled,true,'A real but wrong page is rendered');
  assert.equal(f.document.activeElement,f.document.body);assert.deepEqual(f.document.focusCalls,[]);
  f.arrive(1);expectFocus(f,'next');
 }finally{f.unit.unmount()}
});
for(const [label,change] of [
 ['resource owner',{state:{navigationResourceScope:['other-client','chats']}}],
 ['generation',{state:{generation:2}}],
 ['selected chat',{state:{selectedSessionId:'b'}}],
 ['selected workspace',{state:{selectedWorkspaceId:'other-workspace'}}],
 ['workspace scope',{state:{workHomePinnedScope:'workspace'}}],
 ['requested index',{sidebar:{navStatusPages:{working:2}}}],
])test(`Status: a newer ${label} invalidates pending focus even when its own page becomes ready`,()=>{
 const f=statusFixture();
 try{
  f.turn('next');f.loading(1);f.change(change);
  const at=label==='requested index'?2:1;
  f.arrive(at);
  assert.ok(f.button('previous'),'The new matching resource really is rendered');
  assert.equal(f.document.activeElement,f.document.body);assert.deepEqual(f.document.focusCalls,[]);
  assert.equal(f.calls.length,1,'Scope changes do not replay a page command');
 }finally{f.unit.unmount()}
});
test('Status: changing the Recent date filter does not invalidate pending Status focus',()=>{
 const f=statusFixture();
 try{
  f.turn('next');f.loading(1);f.change({sidebar:{navAge:'week'}});f.arrive(1);
  expectFocus(f,'next');
 }finally{f.unit.unmount()}
});
test('Status: ready arrival cannot replace meaningful outside focus or retain a deferred return',()=>{
 const f=statusFixture();
 try{
  f.turn('next');f.loading(1);f.document.activeElement=f.document.outside;f.arrive(1);
  assert.equal(f.document.activeElement,f.document.outside);assert.deepEqual(f.document.focusCalls,[]);
  f.document.activeElement=f.document.body;f.loading(1);f.arrive(1);
  assert.deepEqual(f.document.focusCalls,[],'The skipped return is consumed');
 }finally{f.unit.unmount()}
});
for(const outcome of ['refused','rejected'])test(`Status: ${outcome} page update removes pending focus without retrying`,async()=>{
 const f=statusFixture();
 try{
  f.turn('next');f.loading(1);
  if(outcome==='refused')f.receipt.resolve({accepted:false});
  else f.receipt.reject(Error('Fixture page update refused'));
  await microtasks();f.arrive(1);
  assert.ok(f.button('next'));assert.equal(f.document.activeElement,f.document.body);
  assert.deepEqual(f.document.focusCalls,[]);assert.equal(f.calls.length,1);
 }finally{f.unit.unmount()}
});
test('Status: an older failed ACK cannot cancel the newer page return',async()=>{
 const first=deferred(),second=deferred();
 const f=statusFixture({dispatch:(_,number)=>number===1?first.promise:second.promise});
 try{
  f.turn('next');f.loading(1);f.arrive(1);expectFocus(f,'next');
  f.turn('next');f.loading(2);
  first.resolve({accepted:false});await microtasks();
  f.arrive(2);expectFocus(f,'previous');
  assert.deepEqual(f.calls,[{navStatusPages:{working:1}},{navStatusPages:{working:2}}]);
  second.resolve({accepted:true});await microtasks();
  assert.equal(f.document.focusCalls.length,1);
 }finally{f.unit.unmount()}
});
test('Status: collapsed non-idle groups render positive count badges from covered unread or peer activityCounts',()=>{
 const document=focusDocument(),unit=sourceUnit('StatusGroup',document);
 try{
  const unreadPage={items:[],total:2,pages:1,index:0,requestedIndex:0,start:0,end:2,workScope:'all',
   activityCounts:{attention:1,unread:2,working:0,idle:4}};
  const model={state:{navigationResourceScope:['client','chats'],generation:1,workHomePinnedScope:'all',
   navigationResources:['workStatusUnread'],workStatusUnread:unreadPage},refreshResources(){}};
  const navigation={sidebarView:{navStatusCollapsed:['unread','attention','working','idle']},updateSidebar:()=>{}};
  unit.render({kind:'unread',model,navigation,now:2});
  const unreadBadge=one(unit.tree,node=>node.type==='small','collapsed unread badge');
  assert.equal(text(unreadBadge),'2');
  unit.render({kind:'attention',model,navigation,now:2});
  const attentionBadge=one(unit.tree,node=>node.type==='small','collapsed attention badge');
  assert.equal(text(attentionBadge),'1');
  unit.render({kind:'working',model,navigation,now:2});
  assert.equal(elements(unit.tree).filter(node=>node.type==='small').length,0,'zero count omits collapsed badge');
  unit.render({kind:'idle',model,navigation,now:2});
  assert.equal(elements(unit.tree).filter(node=>node.type==='small').length,0,'idle omits badge');
 }finally{unit.unmount()}
});