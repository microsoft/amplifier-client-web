import test from 'node:test';
import assert from 'node:assert/strict';
import {chatDeepLink,workspaceLinkTarget,createWorkspaceLinkReceiver} from '../src/chat-deep-link.js';
import {settingsSections,settingsOpenPatch,settingsPatch} from '../src/settings-navigation.js';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function harness(url='https://host/?keep=yes#canvas'){
 const location=new URL(url),selected=[],states=[];let launch;
 const receiver=createWorkspaceLinkReceiver({location,
  history:{state:{private:'kept'},replaceState(state,_title,url){assert.deepEqual(state,{private:'kept'});location.href=url.href}},
  launchQueue:{setConsumer(fn){launch=fn}},onChange:state=>states.push(state)});
 return {location,selected,states,receiver,launch:targetURL=>launch({targetURL})};
}
test('only a bounded explicit chat target is accepted',()=>{
 assert.equal(chatDeepLink('?chat=session-123'),'session-123');
 assert.equal(chatDeepLink('?chat=%2Fodd%20id'),'/odd id');
 for(const query of ['?action=conversation.send&text=hello','?chat=','?chat=%00','?chat='+'a'.repeat(201)])assert.equal(chatDeepLink(query),null);
});
test('latest pre-boot launch wins; cold duplicates and foreign targets are ignored',async()=>{
 const h=harness('https://host/?chat=first&keep=yes#canvas');
 h.launch(h.location.href);h.launch('https://host/?chat=second');
 assert.deepEqual(h.selected,[]);
 const unbind=h.receiver.bind(async ({id})=>{h.selected.push(id);return {accepted:true}});await tick();
 assert.deepEqual(h.selected,['second']);assert.equal(h.location.href,'https://host/?keep=yes#canvas');
 h.launch('https://evil/?chat=foreign');h.launch('https://host/other?chat=wrong-path');
 h.launch('https://host/?chat=third');await tick();assert.deepEqual(h.selected,['second','third']);
 unbind();h.launch('https://host/?chat=fourth');assert.equal(h.selected.length,2);
 h.receiver.bind(async ({id})=>{h.selected.push(id);return {accepted:true}});await tick();assert.equal(h.selected.at(-1),'fourth');
});
test('failed warm target survives in URL, does not retry on rebind, and explicit retry recovers',async()=>{
 const h=harness();let fail=true;
 const select=async ({id})=>{h.selected.push(id);if(fail)throw Error('Offline');return {accepted:true}};
 const unbind=h.receiver.bind(select);h.launch('https://host/?chat=exact');await tick();
 assert.equal(h.location.search,'?keep=yes&chat=exact');assert.equal(h.states.at(-1).status,'failed');
 unbind();h.receiver.bind(select);await tick();assert.deepEqual(h.selected,['exact']);
 fail=false;h.receiver.retry();await tick();assert.deepEqual(h.selected,['exact','exact']);
 assert.equal(h.location.href,'https://host/?keep=yes#canvas');assert.equal(h.states.at(-1),null);
});
test('missing and forbidden targets remain retryable without looping; dismissal clears intent',async()=>{
 for(const status of [403,404]){
  const h=harness();h.receiver.bind(async ({id})=>{h.selected.push(id);throw Object.assign(Error('Unavailable'),{status})});
  h.launch('https://host/?chat=missing');await tick();await tick();
  assert.equal(h.selected.length,1);assert.equal(h.location.searchParams.get('chat'),'missing');
  h.receiver.dismiss();h.receiver.retry();await tick();assert.equal(h.selected.length,1);assert.equal(h.location.search,'?keep=yes');
 }
});
test('rejected selection keeps the cold target and its reason',async()=>{
 const h=harness('https://host/?chat=missing');
 h.receiver.bind(async()=>({accepted:false,error:'Settings changes were kept.'}));await tick();
 assert.equal(h.location.search,'?chat=missing');assert.equal(h.states.at(-1).error.message,'Settings changes were kept.');
});
test('new user navigation supersedes an in-flight failure without reporting or replaying it',async()=>{
 const h=harness();let reject,isCurrent;
 h.receiver.bind(({id},current)=>{isCurrent=current;h.selected.push(id);return new Promise((_resolve,no)=>{reject=no})});
 h.launch('https://host/?chat=old');assert.equal(isCurrent(),true);h.receiver.dismiss();assert.equal(isCurrent(),false);reject(Error('Late failure'));await tick();
 h.receiver.retry();await tick();assert.deepEqual(h.selected,['old']);assert.equal(h.states.at(-1),null);assert.equal(h.location.search,'?keep=yes');
});
test('a newer launch survives an older success and is selected next',async()=>{
 const h=harness();let complete;
 h.receiver.bind(({id})=>{h.selected.push(id);return id==='old'?new Promise(resolve=>{complete=resolve}):Promise.resolve({accepted:true})});
 h.launch('https://host/?chat=old');h.launch('https://host/?chat=new');
 assert.equal(h.location.searchParams.get('chat'),'new');complete({accepted:true});await tick();
 assert.deepEqual(h.selected,['old','new']);assert.equal(h.location.search,'?keep=yes');
});

test('Settings accepts only existing destinations, never a mixed chat or command',()=>{
 for(const section of settingsSections)for(const [page] of section.pages)
  assert.deepEqual(workspaceLinkTarget('?settings='+page),{kind:'settings',page});
 for(const query of ['?settings','?settings='])
  assert.deepEqual(workspaceLinkTarget(query),{kind:'settings',page:'settings'});
 for(const query of ['?settings=updates&chat=other','?chat=other&settings=unknown',
  '?settings=updates&settings=privacy','?settings=shell:extension','?settings=maintenance.reset',
  '?settings=https://another','?action=conversation.send'])assert.equal(workspaceLinkTarget(query),null,query);
});

test('cold and warm Settings share readiness and preserve the current computer, chat and drafts',async()=>{
 const h=harness('https://host/?settings=updates&keep=yes#canvas');
 const state={computer:'kept',selectedSessionId:'chat',view:{draft:'Keep typing',providerEditor:{key:'private unfinished value'}}};
 const protectedState=structuredClone(state);
 h.launch(h.location.href);h.launch('https://host/?settings=privacy');
 assert.equal(h.states.at(-1).status,'pending');
 h.receiver.bind(async target=>{
  assert.equal(target.kind,'settings');h.selected.push(target.page);
  Object.assign(state.view,target.page==='settings'?settingsOpenPatch():settingsPatch(target.page));
  return {accepted:true};
 });await tick();
 assert.deepEqual(h.selected,['privacy']);
 assert.equal(h.location.href,'https://host/?keep=yes#canvas');
 h.launch('https://host/?settings');await tick();
 assert.deepEqual(h.selected,['privacy','settings']);
 assert.equal(state.view.settingsExpanded[0],'privacy','root entry retains the current desktop editor');
 assert.equal(state.computer,protectedState.computer);assert.equal(state.selectedSessionId,protectedState.selectedSessionId);
 assert.equal(state.view.draft,protectedState.view.draft);assert.deepEqual(state.view.providerEditor,protectedState.view.providerEditor);
 for(const url of ['https://another/?settings=updates','https://user:pass@host/?settings=updates','https://host/other?settings=updates'])h.launch(url);
 await tick();assert.deepEqual(h.selected,['privacy','settings']);
});

test('new Settings intent supersedes a chat waiting for the existing unsaved-editor guard',async()=>{
 const h=harness();let answer,currentChat;
 const posts=[];
 h.receiver.bind(async(target,isCurrent)=>{
  if(target.kind==='chat'){
   currentChat=isCurrent;
   await new Promise(resolve=>{answer=resolve});
  }
  if(!isCurrent())return {accepted:false};
  posts.push(target);return {accepted:true};
 });
 h.launch('https://host/?chat=waiting');assert.equal(currentChat(),true);
 h.launch('https://host/?settings=updates');assert.equal(currentChat(),false);
 answer();await tick();
 assert.deepEqual(posts,[{kind:'settings',page:'updates'}]);
 assert.equal(h.states.some(row=>row?.status==='failed'),false);assert.equal(h.location.search,'?keep=yes');
});

test('new chat or ordinary navigation wins over a queued Settings entry',async()=>{
 for(const replacement of ['chat','ordinary']){
  const h=harness();let finish,currentSettings;const posts=[];
  h.receiver.bind(async(target,isCurrent)=>{
   if(target.kind==='settings'){
    currentSettings=isCurrent;await new Promise(resolve=>{finish=resolve});
   }
   if(!isCurrent())return {accepted:false};
   posts.push(target);return {accepted:true};
  });
  h.launch('https://host/?settings=updates');
  if(replacement==='chat')h.launch('https://host/?chat=new');else h.receiver.dismiss();
  assert.equal(currentSettings(),false);finish();await tick();
  assert.deepEqual(posts,replacement==='chat'?[{kind:'chat',id:'new'}]:[]);
  assert.equal(h.location.search,'?keep=yes');assert.equal(h.states.at(-1),null);
 }
});

test('failed Settings remains explicit and never replays on reconnect',async()=>{
 const h=harness();let failed=true;
 const select=async target=>{h.selected.push(target);if(failed)throw Error('Connection unavailable');return {accepted:true}};
 const unbind=h.receiver.bind(select);h.launch('https://host/?settings=updates');await tick();
 assert.equal(h.states.at(-1).kind,'settings');assert.equal(h.states.at(-1).status,'failed');
 assert.equal(h.location.searchParams.get('settings'),'updates');
 unbind();h.receiver.bind(select);await tick();assert.equal(h.selected.length,1);
 failed=false;h.receiver.retry();await tick();assert.equal(h.selected.length,2);
 assert.equal(h.location.search,'?keep=yes');assert.equal(h.states.at(-1),null);
});
