import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceEditorFocus} from '../src/navigation-editor-focus.js';
function fixture(){
 const listeners=new Map(),focused=[];
 const node=name=>({name,isConnected:true,disabled:false,hidden:false,checkVisibility(){return !this.hidden},closest(){return this.inert?{}:null},focus(){focused.push(name);document.activeElement=this}});
 const body=node('body'),inside=node('input'),outside=node('outside'),invoker=node('invoker'),rowTrigger=node('row'),heading=node('heading');
 const document={body,activeElement:invoker,visibilityState:'visible',addEventListener(type,callback){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(callback)},removeEventListener(type,callback){listeners.get(type)?.delete(callback)}};
 const row={dataset:{workspaceId:'one'},querySelector:()=>rowTrigger};
 const root={...node('root'),contains:n=>[inside,invoker,outside].includes(n),querySelectorAll:selector=>selector==='[data-workspace-id]'?(row.isConnected===false?[]:[row]):[],querySelector:()=>heading};
 const form={ownerDocument:document,closest:()=>root,contains:n=>n===inside};
 const emit=(type,target)=>[...(listeners.get(type)||[])].forEach(fn=>fn({target}));
 const open=()=>{const intent=workspaceEditorFocus(form,'one');document.activeElement=inside;return intent};
 return {document,listeners,focused,inside,outside,invoker,row,rowTrigger,heading,root,form,emit,open};
}
test('Cancel returns to original surviving local invoker once',()=>{
 const f=fixture(),intent=f.open();intent.arm(true);f.document.activeElement=f.document.body;intent.restore();intent.restore();assert.deepEqual(f.focused,['invoker']);intent.dispose();
});
test('delayed Save returns after native disabling/removal displaced focus to body',()=>{
 const f=fixture(),intent=f.open();intent.watch();f.document.activeElement=f.document.body;intent.arm();intent.restore();assert.deepEqual(f.focused,['invoker']);intent.dispose();
});
for(const change of ['disconnected','hidden','disabled','inert'])test(`removed/unusable ${change} invoker uses same workspace row, not global duplicate`,()=>{
 const f=fixture(),intent=f.open();if(change==='disconnected')f.invoker.isConnected=false;else if(change==='hidden')f.invoker.hidden=true;else f.invoker[change]=true;
 intent.arm(true);f.document.activeElement=f.document.body;intent.restore();assert.deepEqual(f.focused,['row']);intent.dispose();
});
test('removed row falls back to deliberate local focusable heading',()=>{
 const f=fixture(),intent=f.open();f.invoker.isConnected=false;f.row.isConnected=false;intent.arm(true);f.document.activeElement=f.document.body;intent.restore();assert.deepEqual(f.focused,['heading']);intent.dispose();
});
for(const type of ['focusin','pointerdown'])test(`outside ${type} during Save permanently withdraws that return even if target is later removed`,()=>{
 const f=fixture(),intent=f.open();intent.watch();f.emit(type,f.outside);f.outside.isConnected=false;f.document.activeElement=f.document.body;intent.arm();intent.restore();assert.deepEqual(f.focused,[]);intent.dispose();
});
test('current meaningful focus is never replaced when close readback arrives',()=>{
 const f=fixture(),intent=f.open();intent.watch();intent.arm();f.document.activeElement=f.outside;intent.restore();assert.deepEqual(f.focused,[]);intent.dispose();
});
test('navigation/disposal invalidates delayed completion and consumes all listeners',()=>{
 const f=fixture(),intent=f.open();intent.watch();intent.dispose();f.document.activeElement=f.document.body;intent.arm();intent.restore();assert.deepEqual(f.focused,[]);assert.ok([...f.listeners.values()].every(set=>set.size===0));
});
test('document hidden during pending Save does not reclaim focus on later visibility',()=>{
 const f=fixture(),intent=f.open();intent.watch();f.document.visibilityState='hidden';f.emit('visibilitychange');f.document.visibilityState='visible';f.document.activeElement=f.document.body;intent.arm();intent.restore();assert.deepEqual(f.focused,[]);intent.dispose();
});
test('unarmed failure or mere editor disappearance never restores focus',()=>{
 const f=fixture(),intent=f.open();intent.watch();f.document.activeElement=f.document.body;intent.restore();assert.deepEqual(f.focused,[]);intent.dispose();
});
test('pending withdrawal is observable before replacing a disabled editor',()=>{
 const f=fixture(),intent=f.open();intent.watch();assert.equal(intent.eligible(),true);
 f.emit('pointerdown',f.outside);f.document.activeElement=f.document.body;assert.equal(intent.eligible(),false);
 intent.dispose();assert.equal(intent.eligible(),false);
});
test('watch can preserve inherited permission after native disabled controls move focus to body',()=>{
 const f=fixture(),intent=f.open();f.document.activeElement=f.document.body;intent.watch(true);intent.arm();intent.restore();assert.deepEqual(f.focused,['invoker']);intent.dispose();
});
