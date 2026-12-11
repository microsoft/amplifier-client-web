import test from 'node:test';
import assert from 'node:assert/strict';
import {createViewStorage,nativeViewIdentity} from '../src/view-storage.js';
const memory=()=>{const values=new Map();return {values,getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)}};
const id='a'.repeat(32),scope='1'.repeat(64),otherScope='2'.repeat(64);
function native(persistent=memory(),viewId=id){
 const browser={location:{origin:'https://amplifier.example'},amplifierView:{version:1,id:viewId,origin:'https://amplifier.example'}};browser.top=browser;
 const session=memory(),owner=createViewStorage({browser:()=>browser,session:()=>session,persistent:()=>persistent});
 return {owner,browser,session,persistent};
}
test('ordinary browser retains exact sessionStorage keys and no persistent storage',()=>{
 const session=memory(),owner=createViewStorage({browser:()=>({}),session:()=>session,persistent:()=>{throw Error('must not read persistent storage')}});
 owner.storage.setItem('amplifier.messageOutbox.v1','saved');owner.remember('browser-client');
 assert.equal(session.getItem('amplifier.messageOutbox.v1'),'saved');assert.deepEqual(owner.resume(),{resumeClientId:'browser-client'});
 owner.storage.removeItem('amplifier.messageOutbox.v1');assert.equal(session.getItem('amplifier.messageOutbox.v1'),null);
});
test('native recovery stays unreadable until attach and survives a new document without a copy',()=>{
 const first=native();assert.deepEqual(first.owner.resume(),{});
 first.owner.bind({clientId:'old',historyScope:scope});first.owner.remember('old');
 const record=JSON.stringify([{id:'original',commandId:'same-request',status:'unknown',text:'private draft',sessionId:'chat',attachmentIds:[]}]);
 first.owner.storage.setItem('amplifier.messageOutbox.v1',record);
 const next=native(first.persistent);
 assert.deepEqual(next.owner.resume(),{resumeClientId:'old',resumeHistoryScope:scope});
 assert.throws(()=>next.owner.storage.getItem('amplifier.messageOutbox.v1'),/not attached/);
 next.owner.bind({clientId:'new',historyScope:scope});
 assert.equal(next.owner.storage.getItem('amplifier.messageOutbox.v1'),record);
 assert.equal(next.session.values.size,0);assert.ok([...next.persistent.values.keys()].every(key=>key.startsWith('["amplifier.view.v1"')));
});
test('same-origin windows and new authenticated sign-ins cannot read each other',()=>{
 const first=native();first.owner.bind({clientId:'one',historyScope:scope});first.owner.remember('one');first.owner.storage.setItem('draft','private');
 const other=native(first.persistent,'b'.repeat(32));other.owner.bind({clientId:'two',historyScope:scope});assert.equal(other.owner.storage.getItem('draft'),null);
 const changed=native(first.persistent);assert.equal(changed.owner.resume().resumeHistoryScope,scope);
 changed.owner.bind({clientId:'fresh',historyScope:otherScope});assert.equal(changed.owner.storage.getItem('draft'),null);
 assert.equal(first.owner.storage.getItem('draft'),'private','Earlier scope remains inert, not deleted or replayed');
 first.owner.suspend();assert.throws(()=>first.owner.storage.getItem('draft'),/not attached/);assert.equal(first.owner.ready(),false);
});
test('only exact native top-frame identity and confirmed scope select persistent storage',()=>{
 const f=native();f.browser.amplifierView.origin='https://another.example';assert.throws(()=>nativeViewIdentity(f.browser),/identity/);
 f.browser.amplifierView.origin=f.browser.location.origin;f.browser.top={};assert.throws(()=>nativeViewIdentity(f.browser),/identity/);
 f.browser.top=f.browser;assert.throws(()=>f.owner.bind({clientId:'new',historyScope:'unconfirmed'}),/not confirmed/);
 f.owner.bind({clientId:'new',historyScope:scope});f.browser.amplifierView.id='b'.repeat(32);assert.throws(()=>f.owner.storage.getItem('draft'),/changed/);
});
test('a failed write prevents restart only until that current value is saved or removed',()=>{
 const data=memory(),f=native(data);f.owner.bind({clientId:'one',historyScope:scope});f.owner.remember('one');
 const set=data.setItem;data.setItem=()=>{throw Error('quota')};
 assert.throws(()=>f.owner.storage.setItem('draft','unsaved'),/quota/);assert.equal(f.owner.ready(),false);
 data.setItem=set;f.owner.storage.setItem('other','fine');assert.equal(f.owner.ready(),false);
 f.owner.storage.setItem('draft','now saved');assert.equal(f.owner.ready(),true);
});
