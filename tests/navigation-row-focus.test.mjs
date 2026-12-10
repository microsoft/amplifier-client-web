// Source-unit fixtures only: actual NavigationRow JSX, handlers and effects.
// Hook commits, portal hosts and focus nodes are synthetic. The injected modal
// hook models layout release / passive cleanup ordering, not useModalFocus's
// implementation or native pointer, React scheduler, inert or browser behavior.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {transformSync} from 'esbuild';

const source=readFileSync(new URL('../src/navigation-details.jsx',import.meta.url),'utf8');
const boundary='export function NavigationRow(';
const start=source.indexOf(boundary);
assert.ok(start>=0,'NavigationRow source boundary missing');
assert.equal(source.indexOf(boundary,start+boundary.length),-1,'Ambiguous NavigationRow boundary');
// Compile the complete actual component without rewriting its focus decisions.
const compiled=transformSync(source.slice(start).replace(/^export /gm,''),{
 loader:'jsx',format:'cjs',jsx:'transform',sourcefile:'navigation-row.source.jsx',
}).code;
const elements=value=>Array.isArray(value)?value.flatMap(elements):
 value&&typeof value==='object'&&value.props?[value,...elements(value.props.children)]:[];
const hasClass=(node,name)=>node.props.className?.split(' ').includes(name);
const plain=value=>JSON.parse(JSON.stringify(value));

function fixture(){
 let cursor=0,dirty=false,tree,hosts=new Map(),pending=[],detailsClose;
 const slots=[],listeners=new Map(),trace=[],focusCalls=[],timers=new Map();
 const settings={contextKey:'context-a',navigationOpen:true,selection:null};
 const modal={onClose:null,cleanupFocus:'body'};
 const document={activeElement:null,focusCalls};
 class Host{
  constructor(name){this.name=name;this.props={};this.isConnected=true;this.parentNode=null;this.inert=false;this.hidden=false}
  contains(node){for(let at=node;at;at=at.parentNode)if(at===this)return true;return false}
  closest(selector){
   for(let at=this;at;at=at.parentNode){
    if(selector==='.a-nav-slot'&&hasClass(at,'a-nav-slot'))return at;
    if(selector==='[data-reordering="true"]'&&at.props['data-reordering']==='true')return at;
    if(selector==='[hidden],[inert]'&&(at.hidden||at.inert||at.props.hidden||at.props.inert))return at;
    if(selector==='[data-navigation-select]'&&Object.hasOwn(at.props,'data-navigation-select'))return at;
   }
   return null;
  }
  querySelector(selector){
   assert.equal(selector,'button','Unexpected synthetic host selector');
   return [...hosts.values()].find(node=>node!==this&&this.contains(node)&&node.element.type==='button')||null;
  }
  getBoundingClientRect(){return {left:10,right:60,top:20,width:100,height:80}}
  focus(options){
   trace.push('focus:'+this.name);focusCalls.push({node:this,options});
   if(this.isConnected&&!this.props.disabled&&!this.closest('[hidden],[inert]'))document.activeElement=this;
  }
 }
 document.body=new Host('BODY');document.outside=new Host('Outside action');
 const slot=new Host('Navigation slot');slot.props.className='a-nav-slot';slot.parentNode=document.body;
 document.activeElement=document.body;
 document.getElementById=id=>id==='amp-one'?slot:null;
 document.querySelector=selector=>{
  assert.equal(selector,'.a-navigation-flyout[data-locked="true"]');
  return [...hosts.values()].find(node=>hasClass(node,'a-navigation-flyout')&&node.props['data-locked'])||null;
 };
 document.addEventListener=(type,callback)=>{if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(callback)};
 document.removeEventListener=(type,callback)=>listeners.get(type)?.delete(callback);
 document.dispatchEvent=event=>{for(const callback of [...listeners.get(event.type)||[]])callback(event)};
 const hook=(kind,create)=>{
  const index=cursor++;
  if(!slots[index])slots[index]={kind,...create()};
  assert.equal(slots[index].kind,kind,`Hook order changed at ${index}`);
  return slots[index];
 };
 let effects=[];
 const effect=(kind,callback,deps)=>{
  const entry=hook(kind,()=>({deps:null,cleanup:null}));
  if(!entry.deps||deps.length!==entry.deps.length||deps.some((value,index)=>!Object.is(value,entry.deps[index]))){
   entry.deps=deps;effects.push({kind,entry,callback});
  }
 };
 const NavigationOpen=Symbol('NavigationOpen'),NavigationSelection=Symbol('NavigationSelection'),portal=Symbol('Portal');
 const React={
  Fragment:Symbol('Fragment'),
  createElement(type,attributes,...children){return {type,props:{...attributes,children}}},
  useContext(context){if(context===NavigationSelection)return settings.selection;assert.equal(context,NavigationOpen);return settings.navigationOpen},
  useRef(value){return hook('ref',()=>({value:{current:value}})).value},
  useId(){return hook('id',()=>({value:'row-fixture'})).value},
  useState(initial){
   const entry=hook('state',()=>({value:typeof initial==='function'?initial():initial}));
   entry.set ||= value=>{const next=typeof value==='function'?value(entry.value):value;if(!Object.is(next,entry.value)){entry.value=next;dirty=true}};
   return [entry.value,entry.set];
  },
  useEffect(callback,deps){effect('passive',callback,deps)},
  useLayoutEffect(callback,deps){effect('layout',callback,deps)},
 };
 function useModalFocus(ref,enabled,onClose){
  modal.onClose=onClose;
  // Deliberately leave BODY in passive cleanup to exercise NavigationRow's
  // fallback when modal cleanup cannot restore its captured opener. No copy of
  // the production modal's targeting, sibling-inert or key handling logic.
  React.useLayoutEffect(()=>{
   if(!enabled)return;
   assert.ok(ref.current,'The modal must mount after panel refs');
   trigger().host.inert=true;
   return()=>{trace.push('modal-layout-release');trigger().host.inert=false};
  },[enabled,ref]);
  React.useEffect(()=>{
   if(enabled)return()=>{trace.push('modal-passive-cleanup');if(modal.cleanupFocus==='body')document.activeElement=document.body};
  },[enabled,ref]);
 }
 const {NavigationRow}=runInNewContext(compiled+'\n;({NavigationRow})',{
  React,...React,document,NavigationOpen,NavigationSelection,useNarrowScreen:()=>true,useModalFocus,
  createPortal:(children,target)=>({type:portal,props:{children,target}}),MoreHorizontal:()=>null,Node:Host,
  CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail}},
  setTimeout(callback){const token={};timers.set(token,callback);return token},clearTimeout:token=>timers.delete(token),
  ResizeObserver:class{observe(){}disconnect(){}},innerWidth:390,innerHeight:800,
  window:{addEventListener(){},removeEventListener(){}},
 },{filename:'navigation-row.source.vm.js'});
 const details=({close})=>{detailsClose=close;return React.createElement('button',{'aria-label':'Fixture detail action'},'Action')};
 function one(predicate,label){
  const matches=elements(tree).filter(predicate);assert.equal(matches.length,1,`Expected one ${label}`);return matches[0];
 }
 function trigger(){return one(node=>node.type==='button'&&hasClass(node,'a-navigation-more'),'Details trigger')}
 function scrim(){return one(node=>hasClass(node,'a-details-scrim'),'owned scrim')}
 function panel(){return one(node=>node.props.role==='dialog','Details panel')}
 function commitHosts(){
  const next=new Map();
  function visit(value,path='root',parent=slot){
   if(Array.isArray(value)){value.forEach((child,index)=>visit(child,path+'.'+index,parent));return}
   if(!value||typeof value!=='object'||!value.props)return;
   if(value.type===portal){visit(value.props.children,path+'.portal',value.props.target);return}
   if(typeof value.type==='string'){
    const key=path+':'+value.type,node=hosts.get(key)||new Host(value.props['aria-label']||value.type);
    node.props=value.props;node.element=value;node.parentNode=parent;node.isConnected=true;
    value.host=node;next.set(key,node);parent=node;
   }
   visit(value.props.children,path+'.children',parent);
  }
  visit(tree);
  for(const [key,node] of hosts)if(next.get(key)!==node){
   node.isConnected=false;node.parentNode=null;
   if(document.activeElement===node)document.activeElement=document.body;
   if(node.props.ref)node.props.ref.current=null;
  }
  hosts=next;
  for(const node of hosts.values())if(node.props.ref)node.props.ref.current=node;
 }
 function run(batch){
  // React's passive unmount cleanups precede passive mount setups. Keep both
  // phases explicit so return-focus cannot accidentally run before cleanup.
  for(const {entry} of batch){entry.cleanup?.();entry.cleanup=null}
  for(const {entry,callback} of batch)entry.cleanup=callback();
 }
 function commit(patch={}){
  assert.equal(pending.length,0,'Flush the previous commit passive phase first');
  Object.assign(settings,patch);cursor=0;dirty=false;effects=[];
  tree=NavigationRow({label:'Chat A',contextKey:settings.contextKey,details});commitHosts();
  run(effects.filter(item=>item.kind==='layout'));
  pending=effects.filter(item=>item.kind==='passive');
 }
 function settle(){
  let count=0;
  while(pending.length||dirty){
   assert.ok(++count<=20,'Source unit failed to settle');
   const batch=pending;pending=[];run(batch);
   if(dirty)commit();
  }
 }
 function reset(){trace.length=0;focusCalls.length=0}
 function open(){trigger().props.onClick();settle();assert.equal(trigger().props['aria-expanded'],true);reset()}
 function dispose(){
  for(const entry of slots)entry.cleanup?.();
  listeners.clear();timers.clear();
 }
 commit();settle();reset();
 return {document,modal,trace,trigger,scrim,panel,commit,settle,open,reset,dispose,
  close:(...args)=>detailsClose(...args),
  render(patch){commit(patch);settle()},
  pointerdown(target){document.dispatchEvent({type:'pointerdown',target})},
  escape(){document.dispatchEvent({type:'keydown',key:'Escape',preventDefault(){},stopPropagation(){}})},
 };
}

test('owned scrim pointerdown preserves its normal click; row/panel hits stay open, ordinary outside closes',()=>{
 const f=fixture();
 try{
  f.open();
  const scrim=f.scrim(),panel=f.panel();
  f.pointerdown(f.trigger().host);f.pointerdown(panel.host);f.pointerdown(panel.host.querySelector('button'));
  f.settle();assert.equal(f.trigger().props['aria-expanded'],true);
  f.pointerdown(scrim.host);f.settle();
  assert.equal(f.trigger().props['aria-expanded'],true,'Owned scrim must survive until click');
  assert.equal(f.scrim().host,scrim.host);
  scrim.props.onClick();f.settle();
  assert.equal(f.trigger().props['aria-expanded'],false);
  assert.equal(f.document.activeElement,f.trigger().host);
  f.open();f.pointerdown(f.document.outside);f.settle();
  assert.equal(f.trigger().props['aria-expanded'],false);
  assert.deepEqual(f.document.focusCalls,[],'Normal outside dismissal does not request trigger focus');
 }finally{f.dispose()}
});

for(const method of ['scrim','Escape','modal'])test(`${method}: return focus waits for layout release and passive modal cleanup before BODY fallback`,()=>{
 const f=fixture();
 try{
  f.open();const trigger=f.trigger().host;
  assert.equal(trigger.inert,true,'Synthetic modal holds the trigger inert');
  if(method==='scrim')f.scrim().props.onClick();
  else if(method==='Escape')f.escape();
  else f.modal.onClose();
  assert.deepEqual(f.document.focusCalls,[],'No immediate focus attempt while modal is active');
  f.commit();
  assert.equal(f.trigger().props['aria-expanded'],false);assert.equal(trigger.inert,false);
  assert.deepEqual(f.trace,['modal-layout-release'],'Return must not happen in layout');
  assert.equal(f.document.activeElement,f.document.body);
  f.settle();
  assert.deepEqual(f.trace,['modal-layout-release','modal-passive-cleanup','focus:Details and actions for Chat A']);
  assert.equal(f.document.activeElement,trigger);assert.equal(f.document.focusCalls.length,1);
  assert.deepEqual(plain(f.document.focusCalls[0].options),{preventScroll:true});
 }finally{f.dispose()}
});

for(const guard of ['disconnected','inert ancestor','hidden ancestor','changed context','navigation closed','outside focus'])
 test(`pending return does not steal focus with ${guard}`,()=>{
  const f=fixture();
  try{
   f.open();f.modal.onClose();
   f.commit(guard==='changed context'?{contextKey:'context-b'}:guard==='navigation closed'?{navigationOpen:false}:{});
   const trigger=f.trigger().host,ancestor=trigger.parentNode;
   // Guards are installed after layout release, before passive return. The
   // outside-focus case explicitly preserves that meaningful cleanup outcome.
   if(guard==='disconnected')trigger.isConnected=false;
   if(guard==='inert ancestor')ancestor.inert=true;
   if(guard==='hidden ancestor')ancestor.hidden=true;
   if(guard==='outside focus'){f.modal.cleanupFocus='preserve';f.document.activeElement=f.document.outside}
   f.settle();assert.deepEqual(f.document.focusCalls,[]);
   assert.equal(f.document.activeElement,guard==='outside focus'?f.document.outside:f.document.body);
   trigger.isConnected=true;ancestor.inert=false;ancestor.hidden=false;
   f.document.activeElement=f.document.body;f.render();
   assert.deepEqual(f.document.focusCalls,[],'A skipped return cannot fire on an unrelated rerender');
  }finally{f.dispose()}
 });

test('close(false) clears an earlier return request in the same update batch',()=>{
 const f=fixture();
 try{
  f.open();f.modal.onClose();f.close(false);f.settle();
  assert.equal(f.trigger().props['aria-expanded'],false);
  assert.deepEqual(f.document.focusCalls,[]);assert.equal(f.document.activeElement,f.document.body);
 }finally{f.dispose()}
});

test('reopening invalidates the previous close intent before its passive phase',()=>{
 const f=fixture();
 try{
  f.open();const trigger=f.trigger().host;
  f.modal.onClose();f.commit();
  // Explicit synthetic interleaving, not a claim about discrete native event
  // scheduling: call the newly committed trigger before draining passive work.
  f.trigger().props.onClick();f.settle();
  assert.equal(f.trigger().props['aria-expanded'],true);
  assert.equal(f.document.focusCalls.some(call=>call.node===trigger),false,'Old intent cannot focus the reopened trigger');
  assert.equal(f.document.activeElement,f.panel().host.querySelector('button'));
  f.reset();f.close(false);f.settle();
  assert.equal(f.trigger().props['aria-expanded'],false);
  assert.deepEqual(f.document.focusCalls,[],'The old intent cannot survive the next non-returning close');
 }finally{f.dispose()}
});

test('a new selection renders the peek closed in the commit that shows it, before the row\'s own context follows',()=>{
 const f=fixture();
 try{
  f.render({selection:'selection-a'});f.open();assert.equal(f.panel().props.role,'dialog');
  // One commit, not yet settled: the page shows the newly chosen chat while the
  // row still has its old list data. The composer's focus claim looks for a
  // visible dialog in this commit.
  f.commit({selection:'selection-b'});
  assert.throws(()=>f.panel(),/Expected one Details panel/,'The old peek is not in the new selection\'s first commit');
  assert.equal(f.trigger().props['aria-expanded'],false);
  f.settle();
  assert.deepEqual(f.document.focusCalls,[],'Closing for a new selection returns focus to nothing');
  // The row's own context follows a snapshot later. The peek stays closed, also
  // when the old selection comes back, and a new one opens under the new selection.
  f.render({contextKey:'context-b'});
  assert.throws(()=>f.panel(),/Expected one Details panel/);
  f.render({selection:'selection-a'});
  assert.equal(f.trigger().props['aria-expanded'],false);
  f.render({selection:'selection-b'});f.open();
  assert.equal(f.panel().props.role,'dialog');
 }finally{f.dispose()}
});

test('without a page selection a row closes its peek with its own context, in the same commit',()=>{
 const f=fixture();
 try{
  f.open();
  f.commit({contextKey:'context-b'});
  assert.throws(()=>f.panel(),/Expected one Details panel/);
  f.settle();
  assert.equal(f.trigger().props['aria-expanded'],false);
 }finally{f.dispose()}
});
