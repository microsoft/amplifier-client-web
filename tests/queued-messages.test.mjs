import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {afterTurnMessageError} from '../src/queued-messages-policy.js';
const vite=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {QueuedMessages,SendTiming}=await vite.ssrLoadModule('/src/queued-messages.jsx');
const {outboxMessages}=await vite.ssrLoadModule('/src/message-outbox.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
globalThis.window={matchMedia:()=>({matches:true}),addEventListener(){},removeEventListener(){}};
globalThis.document={activeElement:null,addEventListener(){},removeEventListener(){}};
globalThis.CSS={escape:value=>value};
globalThis.requestAnimationFrame=fn=>fn();
test.after(()=>vite.close());
const item=(id='one',text='**First** queued message')=>({id,text,attachments:[],canSendNow:true,configuration:{bundle:'work',selection:{instance:'account',model:'next-model'}}});
const button=(root,label)=>root.root.findByProps({'aria-label':label});
async function mount({items=[item()],status='ready',reason,dispatch,onEdit,disabled=false,external=false}={}){
 const calls=[],edits=[],state={client:{hostInstanceId:crypto.randomUUID()}},session={id:'chat',...(external?{externalAgent:{id:'agent'}}:{}),queuedMessages:{revision:8,status,items,...(reason!==undefined?{reason}:{})}};
 let root;
 const render=()=>React.createElement(QueuedMessages,{session,state,disabled,dispatch:dispatch||(async(action,args)=>{calls.push({action,args});return {accepted:true,result:{revision:9}}}),onEdit:onEdit||(async(...args)=>{edits.push(args);return {accepted:true}}),onDraftFocus:()=>calls.push('focus')});
 await act(async()=>root=create(render()));
 return {root,calls,edits,session,update:()=>act(async()=>root.update(render())),close:()=>act(async()=>root.unmount())};
}
test('one collapsed line has accessible actions and expands rendered Markdown',async()=>{
 const f=await mount();try{
  assert.equal(f.root.root.findAllByProps({className:'a-queued-body'}).length,0);
  for(const label of ['Cancel queued message','Edit queued message','Send queued message now'])assert.equal(button(f.root,label).props.disabled,false);
  await act(async()=>f.root.root.findByProps({className:'a-queued-preview'}).props.onClick());
  assert.equal(f.root.root.findByType('strong').children.join(''),'First');
  assert.deepEqual(f.calls,[]);
 }finally{await f.close()}
});
for(const [label,action]of [['Cancel queued message','cancel'],['Send queued message now','sendNow']])test(label+' binds exact queue revision without changing model or Stop',async()=>{
 const f=await mount({status:'held'});try{
  await act(async()=>button(f.root,label).props.onClick());
  assert.deepEqual(f.calls,[{action:'conversation.queue.'+action,args:{sessionId:'chat',expectedQueueRevision:8,itemId:'one'}}]);
  assert.equal(f.session.queuedMessages.status,'held');
 }finally{await f.close()}
});
test('held queue resumes only through its explicit control',async()=>{
 const f=await mount({status:'held'});try{
  await f.update();assert.deepEqual(f.calls,[]);
  await act(async()=>button(f.root,'Resume queued messages').props.onClick());
  assert.deepEqual(f.calls,[{action:'conversation.queue.resume',args:{sessionId:'chat',expectedQueueRevision:8}}]);
 }finally{await f.close()}
});
test('edit delegates atomic saved-draft transfer and preserves an existing draft conflict',async()=>{
 const f=await mount({onEdit:async()=>{throw Object.assign(Error('Your current draft is kept.'),{code:'draft_not_empty'})}});try{
  await act(async()=>button(f.root,'Edit queued message').props.onClick());
  assert.match(JSON.stringify(f.root.toJSON()),/Your current draft is kept/);
  assert.equal(f.session.queuedMessages.items.length,1);assert.deepEqual(f.calls,[]);
  await act(async()=>f.root.root.findByProps({className:'a-link'}).props.onClick());assert.deepEqual(f.calls,['focus']);
 }finally{await f.close()}
});
test('successful edit passes saved item and exact revision once',async()=>{
 const f=await mount();try{await act(async()=>button(f.root,'Edit queued message').props.onClick());assert.deepEqual(f.edits,[[item(),8]]);assert.deepEqual(f.calls,[])}finally{await f.close()}
});
test('unsettled queue action survives unmount and prevents duplicate submission',async()=>{
 let finish,count=0;const pending=new Promise(resolve=>finish=resolve);
 const f=await mount({dispatch:async()=>{count++;return pending}});
 await act(async()=>{button(f.root,'Send queued message now').props.onClick()});
 assert.equal(button(f.root,'Cancel queued message').props.disabled,true);
 await f.close();await act(async()=>finish({accepted:true}));assert.equal(count,1);
});
test('multiple messages collapse to a count and reorder by accessible keyboard with revision',async()=>{
 const f=await mount({items:[item('one','First'),item('two','Second')]});try{
  assert.equal(f.root.root.findAllByProps({'aria-label':'Reorder Second'}).length,0);
  await act(async()=>f.root.root.findByProps({className:'a-queued-preview a-queued-count'}).props.onClick());
  await act(async()=>button(f.root,'Reorder Second').props.onKeyDown({key:'ArrowUp',preventDefault(){}}));
  assert.deepEqual(f.calls,[{action:'conversation.queue.reorder',args:{sessionId:'chat',expectedQueueRevision:8,ids:['two','one']}}]);
 }finally{await f.close()}
});
test('queue conflict keeps original rows and exposes the refusal without retry',async()=>{
 let count=0;const f=await mount({dispatch:async()=>{count++;throw Object.assign(Error('The queue changed.'),{code:'queue_changed'})}});try{
  await act(async()=>button(f.root,'Cancel queued message').props.onClick());await f.update();
  assert.match(JSON.stringify(f.root.toJSON()),/The queue changed/);assert.equal(count,1);assert.equal(f.session.queuedMessages.items.length,1);
 }finally{await f.close()}
});
test('host availability controls Send now and disabled queues do not mutate',async()=>{
 const f=await mount({items:[{...item(),canSendNow:false}],disabled:true});try{
  assert.equal(f.root.root.findAllByProps({'aria-label':'Send queued message now'}).length,0);
  await act(async()=>button(f.root,'Cancel queued message').props.onClick());assert.deepEqual(f.calls,[]);
 }finally{await f.close()}
});
test('external ACP queues hide native-only Send now but retain edit and cancel',async()=>{
 const f=await mount({external:true});try{
  assert.equal(f.root.root.findAllByProps({'aria-label':'Send queued message now'}).length,0);
  assert.equal(button(f.root,'Cancel queued message').props.disabled,false);
  assert.equal(button(f.root,'Edit queued message').props.disabled,false);
 }finally{await f.close()}
});
test('after-turn follow-ups are available only for a direct existing conversation',()=>{
 assert.equal(afterTurnMessageError('now',null,false,null),'');
 assert.equal(afterTurnMessageError('after_turn',{id:'direct',externalAgent:{id:'soren'}},false,null),'');
 assert.match(afterTurnMessageError('after_turn',{id:'shared',externalAgent:{participation:'shared'}},true,null),/Shared rooms cannot queue/);
 assert.match(afterTurnMessageError('after_turn',null,false,null),/cannot queue a message/);
 assert.match(afterTurnMessageError('after_turn',{id:'native'},false,{offerId:'one-time'}),/cannot queue a message/);
});
test('a busy direct external ACP chat offers an explicit queue-after-turn option',async()=>{
 let root;const calls=[];
 await act(async()=>root=create(React.createElement(SendTiming,{external:true,disabled:true,queueDisabled:false,onSend:(_,mode)=>calls.push(mode)}),{createNodeMock:()=>({open:true})}));
 try{
  assert.deepEqual(root.root.findAllByType('button').map(button=>button.children.join('')),['Send now','Queue after this turn']);
  assert.equal(root.root.findAllByType('button')[0].props.disabled,true,'Immediate send remains disabled while the agent is busy.');
  assert.equal(root.root.findAllByType('button')[1].props.disabled,false,'The after-turn queue remains available.');
  assert.equal(root.root.findByType('summary').props['aria-disabled'],undefined);
  await act(async()=>root.root.findAllByType('button')[1].props.onClick({}));
  assert.deepEqual(calls,['after_turn']);
  assert.equal(afterTurnMessageError('after_turn',{id:'direct',externalAgent:{id:'soren',status:'working'}},false,null),'');
  assert.match(afterTurnMessageError('after_turn',{id:'shared',externalAgent:{participation:'shared'}},true,null),/Shared rooms cannot queue/);
 }finally{await act(async()=>root.unmount())}
});
test('service acknowledgement removes duplicate outbox bubble before HTTP response',()=>{
 const entry={id:'local',commandId:'one',sessionId:'chat',scope:'scope',text:'First',status:'sending'};
 assert.equal(outboxMessages([], [entry],'chat','scope').length,1);
 assert.equal(outboxMessages([], [entry],'chat','scope',[item()]).length,0);
});
test('send timing offers the two explicit deliveries without submitting on open',async()=>{
 let root;const calls=[];await act(async()=>root=create(React.createElement(SendTiming,{onSend:(_,mode)=>calls.push(mode)}),{createNodeMock:()=>({open:true})}));
 try{
  assert.equal(root.root.findByType('summary').props['aria-label'],'Choose when to send');assert.deepEqual(calls,[]);
  for(const [i,mode]of ['now','after_turn'].entries()){await act(async()=>root.root.findAllByType('button')[i].props.onClick({}));assert.equal(calls.at(-1),mode)}
 }finally{await act(async()=>root.unmount())}
});

test('a held queue exposes its saved delivery reason and removes it when ready',async()=>{
 const reason='The saved source changed. Review this message before sending it.';
 const f=await mount({status:'held',reason});try{
  assert.equal(f.root.root.findByProps({role:'status'}).children.join(''),reason);
  assert.equal(f.session.queuedMessages.items.length,1);assert.deepEqual(f.calls,[]);
  f.session.queuedMessages={...f.session.queuedMessages,status:'ready'};await f.update();
  assert.equal(f.root.root.findAllByProps({role:'status'}).length,0);assert.deepEqual(f.calls,[]);
 }finally{await f.close()}
});
for(const reason of [undefined,'','  '])test('ordinary Stop with '+JSON.stringify(reason)+' reason stays compact',async()=>{
 const f=await mount({status:'held',reason});try{
  assert.equal(f.root.root.findAllByProps({role:'status'}).length,0);
  assert.equal(button(f.root,'Resume queued messages').props.disabled,false);
  assert.deepEqual(f.calls,[]);
 }finally{await f.close()}
});
