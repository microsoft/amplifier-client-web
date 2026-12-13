// New v20 finite model classes only. No provider, filesystem or host action.
import test from 'node:test';
import assert from 'node:assert/strict';
import {chatPage} from '../src/chat-navigation.js';
const now=Math.floor(Date.now()/60000)*60;
const workspace={id:'w',name:'Project',path:'/literal',available:true};
const base=()=>({view:{navChatScope:'all',navAge:'all',navShowAgentCreated:true},selectedSessionId:'selected',workspaces:[workspace],attention:{sessions:{}},sessions:[]});
const chat=(id,extra={})=>({id,title:id,workspaceId:'w',sessionKind:'root',recentActivityAt:now,...extra});
const page=s=>chatPage(s,workspace,{section:'search'}),recentPage=s=>chatPage(s,workspace,{section:'recent'});
test('C22 Recent hides agent-created chats by default while Search ignores the Recent-only preference',()=>{
 const s=base();s.sessions=[chat('selected',{agentCreated:true}),chat('hidden',{agentCreated:true}),chat('ordinary')];
 s.view.navShowAgentCreated=false;
 assert.deepEqual(recentPage(s).items.map(x=>x.id),['ordinary']);
 assert.equal(recentPage(s).scope.showAgentCreated,false);
 assert.deepEqual(page(s).items.map(x=>x.id),['selected','hidden','ordinary']);
 assert.equal(Object.hasOwn(page(s).scope,'showAgentCreated'),false);
 s.view.navShowAgentCreated=true;
 assert.deepEqual(recentPage(s).items.map(x=>x.id),['selected','hidden','ordinary']);
 assert.deepEqual(page(s).items.map(x=>x.id),['selected','hidden','ordinary']);
 const ready=recentPage(s);s.sidebarNavigation={recent:ready};s.library={bounded:true};
 s.view.navShowAgentCreated=false;assert.equal(recentPage(s).pending,true);assert.deepEqual(recentPage(s).items,[]);
});
test('C32 section search exact 0/1/40/50/51/125 threshold and clamped/scoped cursor classes',()=>{
 for(const [n,size,pages] of [[0,0,1],[1,1,1],[40,40,1],[50,50,1],[51,40,2],[125,40,4]]){
  const s=base();s.sessions=Array.from({length:n},(_,i)=>chat('c'+i));
  const first=page(s);assert.equal(first.total,n);assert.equal(first.items.length,size);assert.equal(first.pages,pages);assert.equal(first.index,0);assert.equal(first.start,0);assert.equal(first.end,size);
  for(const index of [-2,0,1,900]){
   s.view.navChatPage={...first.scope,index};const p=page(s),expected=Math.max(0,Math.min(pages-1,index));
   assert.equal(p.index,expected);assert.equal(p.start,expected*(n>50?40:50));assert.equal(p.end,Math.min(n,p.start+(n>50?40:50)));
  }
  s.view.navChatPage={...first.scope,index:900};s.view.navFilter='not-present';assert.equal(page(s).index,0);assert.equal(page(s).total,0);
 }
});
test('C13 all date buckets and unknown, workspace tie identity and six status groups with pinned precedence',()=>{
 const s=base();s.view.navGroup='recent';s.sessions=[0,2,8,31,91,366,null].map((days,i)=>chat('d'+i,{recentActivityAt:days===null?0:now-days*86400}));
 assert.deepEqual(page(s).items.map(x=>x.group.title),['Last 24 hours','1–7 days ago','7–30 days ago','30–90 days ago','90 days–1 year ago','Over 1 year ago','Activity time unavailable']);
 s.workspaces=[{...workspace,id:'b',name:'Same'},{...workspace,id:'a',name:'Same'}];s.view.navGroup='workspace';s.sessions=[chat('b',{workspaceId:'b'}),chat('a',{workspaceId:'a'})];
 assert.deepEqual(page(s).items.map(x=>x.group.id),['workspace:a','workspace:b']);
 s.workspaces=[workspace];s.view.navGroup='status';
 const kinds=['attention','unread','working','waiting','paused','idle'];
 s.sessions=kinds.map(kind=>chat(kind));s.navigationActivityById=Object.fromEntries(kinds.map(kind=>[kind,{kind,label:kind}]));s.pinnedSessionIds=['idle'];
 assert.deepEqual(page(s).items.map(x=>[x.id,x.group.title]),[['idle','Pinned'],['attention','Needs you'],['unread','Ready for you'],['working','Working'],['waiting','Waiting'],['paused','Paused']]);
 s.pinnedSessionIds=[];assert.equal(page(s).items.at(-1).group.title,'Pick up again');
});
