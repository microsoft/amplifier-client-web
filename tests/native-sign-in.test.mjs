import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mountNativeSignIn} from '../public/native-sign-in.js';
const id='a'.repeat(32),requestId='1'.repeat(32);
function fixture({windows=false}={}){
 const browser={location:{origin:'https://localhost',pathname:'/login',hash:''},amplifierView:{version:1,id,origin:'https://localhost'}};browser.top=browser;
 const listeners=new Map(),elements=[{type:'text',value:''},{type:'password',value:''}];elements.ticket={value:''};
 const form={id:windows?'browser-entry':'',elements,addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name)};
 const remove=mountNativeSignIn(browser,{querySelector:()=>form});
 return {browser,elements,listeners,remove,prepare:()=>browser.amplifierViewLifecycle.prepareRestart(requestId),cancel:()=>browser.amplifierViewLifecycle.cancelRestart(requestId)};
}
test('idle authored sign-in can restart without a service or reading retained Reset history',async()=>{
 const f=fixture();f.browser.sessionStorage={getItem:()=>assert.fail('Historical Reset cannot block restart')};
 assert.deepEqual(await f.prepare(),{version:1,viewId:id,requestId,ready:true});f.remove();
});
test('current password, submit and exact Windows one-use ticket remain local dependencies',async()=>{
 for(const kind of ['credentials','submit','ticket','fragment']){
  const f=fixture({windows:['ticket','fragment'].includes(kind)});
  if(kind==='credentials')f.elements[1].value='private-unsubmitted';
  if(kind==='submit')f.listeners.get('submit')();
  if(kind==='ticket')f.elements.ticket.value='t'.repeat(43);
  if(kind==='fragment')f.browser.location.hash='#ticket='+'t'.repeat(43);
  const receipt=await f.prepare();assert.equal(receipt.ready,false);assert.equal(receipt.reason,kind==='credentials'?'unsaved-editor':'local-effect');
  assert.ok(!JSON.stringify(receipt).includes('private'));f.remove();
 }
});
test('remembered usernames and unrelated or invalid fragments cannot prevent restart',async()=>{
 for(const windows of [false,true])for(const hash of ['','#help','#ticket=invalid','#ticket='+'t'.repeat(43)+'&other=value']){
  const f=fixture({windows});f.elements[0].value='remembered-account';f.browser.location.hash=hash;
  assert.equal((await f.prepare()).ready,true);f.remove();
 }
 const passwordPage=fixture();passwordPage.browser.location.hash='#ticket='+'t'.repeat(43);
 assert.equal((await passwordPage.prepare()).ready,true,'The password form does not redeem Windows tickets');passwordPage.remove();
});
test('clearing the current password releases its refusal; ordinary browser gets no native API',async()=>{
 const f=fixture();f.elements[1].value='unsubmitted-password';assert.equal((await f.prepare()).ready,false);
 f.cancel();f.elements[1].value='';assert.equal((await f.prepare()).ready,true);f.remove();
 const browser={};mountNativeSignIn(browser,{querySelector:()=>assert.fail('No native sign-in lifecycle for browsers')});
 assert.equal(browser.amplifierViewLifecycle,undefined);
 for(const file of ['login.html','windows-login.html'])assert.match(readFileSync(new URL('../public/'+file,import.meta.url),'utf8'),/type="module" src="\/native-sign-in.js"/);
});
