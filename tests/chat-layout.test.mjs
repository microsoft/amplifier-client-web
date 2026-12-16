import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chatColumnWidth,createLayoutPreference,CHAT_LAYOUT_STORAGE,DEFAULT_CHAT_LAYOUT} from '../src/chat-layout.js';

test('width is relative to the conversation panel, from comfortable through full width',()=>{
 assert.equal(chatColumnWidth(DEFAULT_CHAT_LAYOUT,3840),820);
 assert.equal(chatColumnWidth({width:1200},3840),1200);
 assert.equal(chatColumnWidth({widthMode:'percentage',percentage:50},3840),1896);
 assert.equal(chatColumnWidth({widthMode:'percentage',percentage:100},3840),3792);
 assert.equal(chatColumnWidth({widthMode:'full'},3840),3792);
 assert.equal(chatColumnWidth({widthMode:'percentage',percentage:75},1200),864);
 assert.equal(chatColumnWidth({widthMode:'percentage',percentage:75},900),639,'Canvas resizing changes the panel source, not global viewport units');
});
test('narrow panels use readable available width without rewriting the saved percentage',()=>{
 const preference={widthMode:'percentage',percentage:50};
 assert.equal(chatColumnWidth(preference,390),362);
 assert.equal(chatColumnWidth(preference,320),292);
 assert.equal(chatColumnWidth(preference,800),752,'a 376px percentage column yields to available width');
 assert.deepEqual(preference,{widthMode:'percentage',percentage:50});
 assert.equal(chatColumnWidth({width:2400},320),292);
});
test('store preserves invalid numeric input and never changes unrelated appearance or reading keys',()=>{
 const values=new Map([['appearance','unchanged'],['amplifier.chat.return.v1','latest']]);
 const storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
 const pref=createLayoutPreference({storage:()=>storage});
 assert.deepEqual(pref.getSnapshot().value,DEFAULT_CHAT_LAYOUT);
 assert.equal(pref.set({width:1200}),true);
 for(const patch of [{width:0},{width:NaN},{width:480.5},{width:2401},{percentage:49},{widthMode:'viewport'}])assert.equal(pref.set(patch),false);
 assert.equal(pref.getSnapshot().value.width,1200);
 assert.equal(values.get('appearance'),'unchanged');assert.equal(values.get('amplifier.chat.return.v1'),'latest');
 assert.equal(JSON.parse(values.get(CHAT_LAYOUT_STORAGE)).width,1200);
});
test('storage unavailable/full/refusing readback keeps the explicit current tab choice with an error',()=>{
 for(const storage of [()=>undefined,()=>{throw Error('denied')},()=>({getItem:()=>null,setItem:()=>{throw Error('full')}}),()=>({getItem:()=>null,setItem:()=>{}})]){
  const pref=createLayoutPreference({storage});pref.getSnapshot();assert.equal(pref.set({navigation:'open',widthMode:'full'}),true);
  assert.equal(pref.getSnapshot().value.widthMode,'full');assert.equal(pref.getSnapshot().value.navigation,'open');
  assert.match(pref.getSnapshot().error,/tab only/);
 }
});
test('cross-tab storage refresh is key-scoped and never writes normalized defaults on read',()=>{
 let raw=JSON.stringify({...DEFAULT_CHAT_LAYOUT,canvas:'open'}),writes=0,calls=0;
 const target=new EventTarget(),storage={getItem:()=>raw,setItem:()=>writes++},pref=createLayoutPreference({storage:()=>storage,eventTarget:target});
 const stop=pref.subscribe(()=>calls++);assert.equal(pref.getSnapshot().value.canvas,'open');
 raw=JSON.stringify({...DEFAULT_CHAT_LAYOUT,percentage:80,widthMode:'percentage'});
 const other=new Event('storage');Object.assign(other,{key:'appearance'});target.dispatchEvent(other);assert.equal(calls,0);
 const change=new Event('storage');Object.assign(change,{key:CHAT_LAYOUT_STORAGE});target.dispatchEvent(change);
 assert.equal(calls,1);assert.equal(pref.getSnapshot().value.percentage,80);assert.equal(writes,0);
 stop();target.dispatchEvent(change);assert.equal(calls,1);
 raw='invalid';const invalid=createLayoutPreference({storage:()=>storage});assert.deepEqual(invalid.getSnapshot().value,DEFAULT_CHAT_LAYOUT);assert.equal(writes,0);
});
test('actual app hooks measured panel width and independent Layout settings without profile/schema writes',async()=>{
 const main=await readFile(process.env.CHAT_LAYOUT_MAIN_SOURCE||new URL('../src/main.jsx',import.meta.url),'utf8');
 assert.match(main,/<LayoutSettings\/>/);assert.match(main,/useChatColumn\(conversationElement,layoutPreference.value/);
 assert.match(main,/ref=\{setConversationElement\} data-chat-width=/);
 assert.ok(main.indexOf('const shell=useShell(')<main.indexOf('useChatColumn(conversationElement'),'the mount gate must not read shell in its temporal dead zone');
});
test('actual dispatch initializes only settled creation/draft/select receipts and fences before POST',async()=>{
 const main=await readFile(process.env.CHAT_LAYOUT_MAIN_SOURCE||new URL('../src/main.jsx',import.meta.url),'utf8');
 assert.match(main,/layoutStarts\.current\.manual\(layoutIntent,serverState.current,result.accepted===true\)/);
 assert.match(main,/result.accepted===true&&layoutIntent&&\['session.create','session.draft','session.select'\]\.includes\(layoutIntent.action\)/);
 assert.match(main,/getState:\(\)=>serverState.current,dispatch,receipt:result/);
 assert.equal((main.match(/meta.layoutIsCurrent&&!meta.layoutIsCurrent\(\)/g)||[]).length,2);
 assert.ok(main.indexOf('queue.current=promise.catch')<main.indexOf('await applyStartingLayout('),'optional dispatch must run outside the source queue-owned promise');
});