// INS.08 causal source contract; native full-App browser test owns behavior.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
const source=await readFile(new URL('../src/main.jsx',import.meta.url),'utf8');
// Select the modal effect by its own admission guard and lifetime, not an
// unrelated controller declaration that may be removed independently.
const focusEffects=[...source.matchAll(/ useEffect\(\(\)=>\{\n  if\(!panel\|\|!shell\.ready\)return;[\s\S]*?\n \},\[panel,modalScope,shell\.ready,settingsModal\]\);/g)];
assert.equal(focusEffects.length,1,'Read exactly one production modal keyboard effect');
const focus=focusEffects[0][0];
test('INS08 modal lifetime binds source/panel, not changing action callback',()=>{
 assert.ok(focus.length>0);
 assert.match(source,/modalInput\.current=\{panel,scope:modalScope,act\}/);
 assert.match(focus,/\},\[panel,modalScope,shell\.ready,settingsModal\]\)/);
 assert.match(focus,/modalInput\.current\.act\('view.update'/);
});
test('INS08 opener and full source scope are wired to the shared owner tested by panel-focus.test.mjs',()=>{
 assert.match(source,/const modalScope=panelFocusScope\(state,authenticationBoundary\(\)\.generation\)/);
 assert.match(source,/panelFocus\.current\.commit\(\{panel,requestedPanel:view\.panel,scope:modalScope/);
 assert.match(source,/panelFocus\.current\.observeFocus\(event\.target\)/);
 assert.match(source,/const open=p=>\{[^\n]*panelFocus\.current\.capture\(root\.current/);
 assert.match(source,/const openSettings=useCallback\(\(\)=>\{panelFocus\.current\.capture\(root\.current[^)]*\);[^\n]*patch:settingsOpenPatch\(/);
 assert.match(source,/if\(p==='settings'\)\{openSettings\(\);return;\}/);
 assert.match(source,/const shortcut=event=>\{[\s\S]*?openSettings\(\);\n  \};/);
});

// A small DOM facade executes the production selector and complete key handler.
// It does not emulate native Tab order; the paired browser regression owns that.
function panelTabFixture({emptyControls=false,panel='session-details',nativeModal=false}={}) {
 const inside=new Set(),calls=[];
 const position={before:4,after:2};
 const node=(name,{visible=true,inert=false,outside=false,modal=null,indexHeading=false,firstPosition='before',parentElement=null}={})=>{
  const element={
   name,parentElement,getClientRects:()=>visible?[{}]:[],hasAttribute:()=>false,
   matches:selector=>indexHeading&&selector==='.a-settings-experience[data-settings-index="true"] > .a-settings-mobile-head > h3',
   compareDocumentPosition(other){assert.equal(other,close);return position[firstPosition]},
   closest:selector=>{
    if(selector==='[inert]')return inert?{}:null;
    assert.equal(selector,'dialog[open],[aria-modal="true"]');
    return modal||(outside?null:dialog);
   },
   focus(){document.activeElement=this;},
  };
  if(!outside)inside.add(element);
  return element;
 };
 const close=node('close'),preview=node('preview'),select=node('select'),last=node('last');
 const closedDisclosure={matches:selector=>selector==='details:not([open])',querySelector:()=>last};
 last.parentElement=closedDisclosure;last.contains=child=>child===last;
 const closedChild=node('closed disclosure child',{parentElement:closedDisclosure});
 const hidden=node('hidden',{visible:false}),inert=node('inert',{inert:true});
 const nativeDD=node('native DD'),outside=node('outside',{outside:true});
 const indexHeading=node('index heading',{indexHeading:true});
 const indexHeadingAfterControl=node('index heading after another control',{indexHeading:true,firstPosition:'after'});
 const pageHeading=node('subpage heading');
 const nativeDialog=node('native dialog child',{outside:true,modal:{}});
 const nestedModal=node('nested modal child',{modal:{}});
 const document={activeElement:preview,querySelector:selector=>{
  assert.equal(selector,'dialog:modal');return nativeModal?{}:null;
 }};
 const dialog={isConnected:true,contains:element=>element===dialog||inside.has(element),querySelectorAll:selector=>{
  assert.match(selector,/\[tabindex="0"\]/);
  return emptyControls?[]:[close,preview,hidden,inert,select,last,...(panel==='settings'?[closedChild]:[])];
 }};
 const panelFocusScope='current chat';
 const panelFocus={current:{panel,scope:panelFocusScope,act:(...args)=>calls.push(args)}};
 const settingsNavigation={current:null};
 const definition=focus.match(/const selector=[^\n]+\n  const controls=[\s\S]*?\n  \}\);/)?.[0];
 const handler=focus.match(/  const handler=e=>\{[\s\S]*?\n  \};/)?.[0];
 assert.ok(definition&&handler,'Read the actual production control list and complete key handler');
 const handle=runInNewContext(`(()=>{${definition}${handler}return handler})()`,
  {dialog,document,panel,modalScope:panelFocusScope,modalInput:panelFocus,settingsNavigation,settingsModal:panel==='settings'||panel==='appearance',
   getComputedStyle:()=>({visibility:'visible'}),Node:{DOCUMENT_POSITION_FOLLOWING:position.before}});
 const key=(active,overrides={})=>{
  document.activeElement=active;
  const event={key:'Tab',shiftKey:false,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},...overrides};
  handle(event);
  return {prevented:event.defaultPrevented,active:document.activeElement};
 };
 const press=(active,shiftKey=false)=>key(active,{shiftKey});
 return {close,preview,select,last,hidden,inert,nativeDD,outside,nativeDialog,nestedModal,indexHeading,indexHeadingAfterControl,pageHeading,press,key,calls,panelFocus,settingsNavigation};
}
test('Inspector scrollable readouts are explicit named private tab stops',()=>{
 const inspector=source.slice(source.indexOf("{panel==='agent'&&"),source.indexOf('<AgentActionForm key='));
 assert.equal((inspector.match(/<pre data-private="true"[^>]+tabIndex=\{0\} aria-label="[^"]+"/g)||[]).length,2);
 assert.equal((inspector.match(/<pre data-private="true"/g)||[]).length,2);
});
test('Inspector schema and private result scroll readouts participate in the same modal trap',async()=>{
 const form=await readFile(new URL('../src/agent-action-form.jsx',import.meta.url),'utf8');
 assert.match(form,/<summary>Arguments schema<\/summary><pre className="a-state-view" tabIndex=\{0\} aria-label="Arguments schema">/);
 assert.match(form,/<pre data-private="true" className="a-state-view" tabIndex=\{0\} aria-label="App action result">/);
});
test('Inspector Tab and ShiftTab from an included preview preserve native traversal',()=>{
 const f=panelTabFixture();
 for(const shift of [false,true]){
  const result=f.press(f.preview,shift);
  assert.equal(result.prevented,false);
  assert.equal(result.active,f.preview,'The handler must not send preview focus back to Close');
 }
});
test('Inspector boundary wrapping and outside-focus rescue remain intact',()=>{
 const f=panelTabFixture();
 assert.deepEqual(f.press(f.last),{prevented:true,active:f.close});
 assert.deepEqual(f.press(f.close,true),{prevented:true,active:f.last});
 for(const active of [f.outside,f.hidden,f.inert])for(const shift of [false,true]){
  assert.deepEqual(f.press(active,shift),{prevented:true,active:shift?f.last:f.close});
 }
});
test('Native scroll-stop focus inside the modal is not rescued to its first or last control',()=>{
 const f=panelTabFixture();
 // Like the evidenced native DD, this inside node is absent from querySelectorAll.
 // No focus registry or explicit tabindex is needed to permit native continuation.
 for(const shift of [false,true]){
  assert.deepEqual(f.press(f.nativeDD,shift),{prevented:false,active:f.nativeDD});
 }
});
test('Only reverse Tab from the compact Settings index heading before the first control wraps',()=>{
 for(const panel of ['settings','appearance']){
  const f=panelTabFixture({panel});
  assert.deepEqual(f.press(f.indexHeading,true),{prevented:true,active:f.last});
  assert.deepEqual(f.press(f.indexHeading),{prevented:false,active:f.indexHeading});
  for(const active of [f.indexHeadingAfterControl,f.pageHeading,f.nativeDD]){
   assert.deepEqual(f.press(active,true),{prevented:false,active});
  }
 }
 const other=panelTabFixture();
 assert.deepEqual(other.press(other.indexHeading,true),{prevented:false,active:other.indexHeading});
});
test('Settings wraps from the visible summary, not from a child of its closed disclosure',()=>{
 const f=panelTabFixture({panel:'settings'});
 assert.deepEqual(f.press(f.last),{prevented:true,active:f.close});
 assert.deepEqual(f.press(f.close,true),{prevented:true,active:f.last});
});
test('A modal with no rendered non-inert controls still contains Tab in either direction',()=>{
 const f=panelTabFixture({emptyControls:true});
 for(const active of [f.nativeDD,f.outside])for(const shift of [false,true]){
  assert.deepEqual(f.press(active,shift),{prevented:true,active});
 }
});
test('Consumed keys and nested native or ARIA modals retain their own Tab and Escape',()=>{
 const f=panelTabFixture({panel:'settings'});
 for(const active of [f.close,f.last,f.outside])for(const key of ['Tab','Escape']){
  assert.deepEqual(f.key(active,{key,defaultPrevented:true}),{prevented:true,active});
 }
 for(const active of [f.nativeDialog,f.nestedModal])for(const key of ['Tab','Escape'])for(const shiftKey of [false,true]){
  assert.deepEqual(f.key(active,{key,shiftKey}),{prevented:false,active});
 }
 assert.deepEqual(f.calls,[]);
});
test('Stale panel or source handlers do not move focus or dismiss the current panel',()=>{
 for(const change of [{panel:'feedback'},{scope:'different chat'}]){
  const f=panelTabFixture();Object.assign(f.panelFocus.current,change);
  for(const key of ['Tab','Escape']){
   assert.deepEqual(f.key(f.outside,{key}),{prevented:false,active:f.outside});
  }
  assert.deepEqual(f.calls,[]);
 }
});
test('A native modal keeps keyboard ownership even when focus is outside it',()=>{
 const f=panelTabFixture({nativeModal:true});
 for(const active of [f.close,f.last,f.outside])for(const key of ['Tab','Escape'])for(const shiftKey of [false,true]){
  assert.deepEqual(f.key(active,{key,shiftKey}),{prevented:false,active});
 }
 assert.deepEqual(f.calls,[]);
});
test('Current modal Escape still closes through the latest action or Settings guard',()=>{
 const f=panelTabFixture();
 f.key(f.close,{key:'Escape'});
 assert.equal(JSON.stringify(f.calls),JSON.stringify([['view.update',{patch:{panel:null}}]]));
 let guarded=0;f.settingsNavigation.current={close:()=>guarded++};
 f.key(f.close,{key:'Escape'});
 assert.equal(guarded,1);assert.equal(f.calls.length,1);
});
