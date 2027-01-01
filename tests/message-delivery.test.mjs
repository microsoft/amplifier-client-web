import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {MessageDelivery}=await server.ssrLoadModule('/src/message-delivery.jsx');
const {useMessageOutbox,outboxMessages,readOutbox,ClosedDeliveryItems}=await server.ssrLoadModule('/src/message-outbox.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>server.close());
const text=node=>typeof node==='string'?node:(node?.children||[]).map(text).join('');
const button=(root,label)=>root.root.findAllByType('button').find(row=>text(row)===label);
async function fixture(saved=true){
 const calls=[],retryCalls=[],message={id:'m',inputId:'original',role:'user',text:'Request'},session={id:'chat',status:'stopped',messages:saved?[message]:[]};
 const dispatch=async(action,args)=>{calls.push({action,args});return {accepted:true,result:action==='conversation.delivery'?{sessionId:args.sessionId,inputId:args.inputId,delivery:'unknown',message:'Checking does not resend it.'}:{delivery:'accepted',resent:true}}};
 const retry=async m=>retryCalls.push(m);let root;
 await act(async()=>{root=create(React.createElement(MessageDelivery,{message,session,delivery:{status:'unknown'},localDelivery:saved?null:{commandId:'original'},dispatch,retry}))});
 return {root,calls,retryCalls,session};
}
for(const [disposition,label] of Object.entries({sending:'Sending…',queued:'Sending…',applied:null,held:'Not sent',next_turn:null,unknown:'Steering delivery could not be confirmed'})){
 test(`steering ${disposition} stays distinct from ordinary delivery and never offers resend`,async()=>{
  const message={id:'m',inputId:'correction',role:'user',text:'Pause',steering:{generationId:'run',disposition}};
  let root;
  await act(async()=>{root=create(React.createElement(MessageDelivery,{message,session:{id:'chat',status:'idle',messages:[message]},delivery:disposition==='applied'?null:{status:'unknown'},dispatch:async()=>({result:{steering:message.steering}})}))});
  if(label)assert.ok(JSON.stringify(root.toJSON()).includes(label));
  else assert.equal(root.toJSON(),null);
  if(['sending','queued'].includes(disposition)){
   assert.equal(text(root.toJSON()),'Sending…');
   assert.equal(button(root,'Check delivery'),undefined);
  }
  assert.doesNotMatch(JSON.stringify(root.toJSON()),/Send again|Retry|Send this message again/);
  await act(async()=>root.unmount());
 });
}
test('another browser can check saved delivery and confirm one explicit resend',async()=>{
 const {root,calls,retryCalls}=await fixture();
 await act(async()=>button(root,'Check delivery').props.onClick());
 assert.deepEqual(calls,[{action:'conversation.delivery',args:{sessionId:'chat',inputId:'original'}}]);
 assert.match(JSON.stringify(root.toJSON()),/Checking does not resend it/);
 await act(async()=>button(root,'Send again').props.onClick());
 assert.equal(calls.length,1);assert.match(JSON.stringify(root.toJSON()),/could repeat/);
 await act(async()=>button(root,'Cancel').props.onClick());assert.equal(calls.length,1);
 await act(async()=>button(root,'Send again').props.onClick());
 await act(async()=>button(root,'Send this message again').props.onClick());
 assert.deepEqual(calls[1],{action:'conversation.retry',args:{sessionId:'chat',inputId:'original',confirmUncertain:true}});
    assert.doesNotMatch(JSON.stringify(root.toJSON()),/Delivery not confirmed|Not sent/);
 assert.equal(retryCalls.length,0);await act(async()=>root.unmount());
});
for(const [phase,label] of Object.entries({sent:'Sending…',accepted:'Sending…',pending:'Sending…',applied:null})){
 test(`native ${phase} is not presented as app-held boundary input`,async()=>{
  const message={id:'m',inputId:'direction',steering:{generationId:'run',mode:'native',phase,disposition:phase==='applied'?'applied':'queued'}};
  let root;await act(async()=>{root=create(React.createElement(MessageDelivery,{message,session:{id:'chat',status:'working',messages:[message]}}))});
  if(label)assert.equal(text(root.toJSON()),label);
  else assert.equal(root.toJSON(),null);
  assert.doesNotMatch(JSON.stringify(root.toJSON()),/waiting for its next step|Added to the active run|Send again|Retry/);
  await act(async()=>root.unmount());
 });
}
test('a local-only unknown message requires explicit intent before retrying its original identity',async()=>{
 const {root,calls,retryCalls}=await fixture(false);
 await act(async()=>button(root,'Check delivery').props.onClick());
 assert.equal(retryCalls.length,0);
 await act(async()=>button(root,'Retry original submission').props.onClick());
 assert.match(JSON.stringify(root.toJSON()),/could repeat that work/);
 assert.equal(retryCalls.length,0);
 await act(async()=>button(root,'Send this message again').props.onClick());
 assert.equal(retryCalls[0].inputId,'original');assert.equal(calls.length,1);
 await act(async()=>root.unmount());
});
test('known startup failure retries only the saved identity and preserves history without a draft write',async()=>{
 const calls=[],message={id:'m',inputId:'original',role:'user',text:'Request',attachments:[{id:'file',name:'saved.txt'}]};
 const session={id:'chat',status:'error',messages:[{id:'prior',role:'assistant',text:'Earlier response'},message]},before=structuredClone(session);let root;
 await act(async()=>{root=create(React.createElement(MessageDelivery,{message,session,delivery:{status:'failed'},localDelivery:{commandId:'original',status:'failed'},dispatch:async(action,args)=>{calls.push({action,args});return {result:{delivery:'accepted'}}},retry:()=>{throw Error('Must reuse saved input')}}))});
 assert.deepEqual(calls,[]);
 await act(async()=>button(root,'Retry').props.onClick());
 assert.deepEqual(calls,[{action:'conversation.retry',args:{sessionId:'chat',inputId:'original',confirmUncertain:true}}]);
 assert.deepEqual(session,before);
 assert.doesNotMatch(JSON.stringify(root.toJSON()),/could repeat that work/);
 await act(async()=>root.unmount());
});
test('a pending input shows only Sending while the chat warms',async()=>{
 const message={id:'m',inputId:'original',role:'user',text:'Request'};let root;
 for(const session of [{status:'starting'},{status:'working',activity:{phase:'runtime-setup'}}]){
  await act(async()=>{root=create(React.createElement(MessageDelivery,{message,session,delivery:{status:'sending'}}))});
  assert.equal(text(root.toJSON()),'Sending…');
  assert.doesNotMatch(JSON.stringify(root.toJSON()),/Preparing chat|Send again|Retry/);
  await act(async()=>root.unmount());
 }
});

function storage(){
 const values=new Map();
 return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key),values};
}
test('dismissal preserves uncertainty, survives remount, restores and stays scoped to chat/input',async()=>{
 globalThis.sessionStorage=storage();
 const {root,calls,retryCalls,session}=await fixture();
 await act(async()=>button(root,'Dismiss warning').props.onClick());
 assert.equal(root.root.findByType('details').props.open,false);
 assert.equal(root.root.findByType('summary').children.join(''),'Delivery details');
 assert.equal(calls.length,0);assert.equal(retryCalls.length,0);
 assert.match(JSON.stringify(root.toJSON()),/Delivery not confirmed/);
 assert.equal(session.messages[0].inputId,'original');
 await act(async()=>root.unmount());
 const again=await fixture();
 assert.equal(again.root.root.findByType('details').props.open,false);
 await act(async()=>button(again.root,'Show warning').props.onClick());
 assert.ok(button(again.root,'Dismiss warning'));assert.equal(sessionStorage.values.size,0);
 await act(async()=>button(again.root,'Dismiss warning').props.onClick());
 const props={message:{id:'m',inputId:'original'},session:{id:'other-chat',messages:[]},delivery:{status:'unknown'}};
 await act(async()=>again.root.update(React.createElement(MessageDelivery,props)));
 assert.ok(button(again.root,'Dismiss warning'),'same input in another chat is not dismissed');
 await act(async()=>again.root.update(React.createElement(MessageDelivery,{...props,session:{id:'chat'},message:{inputId:'other-input'}})));
 assert.ok(button(again.root,'Dismiss warning'),'another input is not dismissed');
 await act(async()=>again.root.unmount());delete globalThis.sessionStorage;
});
test('exact accepted check removes stale warning without a message in the visible window',async()=>{
 const calls=[],message={id:'m',inputId:'original'},session={id:'chat',messages:[],status:'idle'};let root;
 await act(async()=>{root=create(React.createElement(MessageDelivery,{message,session,delivery:{status:'unknown'},dispatch:async(action,args)=>{calls.push({action,args});return {accepted:true,result:{sessionId:args.sessionId,inputId:args.inputId,delivery:'accepted',message:'Received, not resent.'}}}}))});
 await act(async()=>button(root,'Check delivery').props.onClick());
 assert.doesNotMatch(JSON.stringify(root.toJSON()),/Delivery not confirmed|Not sent|Send again/);
 assert.deepEqual(calls,[{action:'conversation.delivery',args:{sessionId:'chat',inputId:'original'}}]);
 await act(async()=>root.unmount());
});

test('checked steering success stays quiet when acknowledgement retires only its local overlay',async()=>{
 const message={inputId:'overlay-retirement',role:'user',delivery:{status:'unknown'},steering:{disposition:'unknown'}};
 const localDelivery={commandId:message.inputId,status:'unknown',closed:false,error:'Old local timeout'};
 const props={message,session:{id:'overlay-retirement-chat',status:'idle',messages:[message]},localDelivery,delivery:localDelivery,
  dispatch:async(action,args)=>({accepted:true,result:{...args,delivery:'accepted',steering:{disposition:'applied'}}})};
 let root;await act(async()=>{root=create(React.createElement(MessageDelivery,props))});
 await act(async()=>button(root,'Check delivery').props.onClick());
 assert.equal(root.toJSON(),null);
 await act(async()=>root.update(React.createElement(MessageDelivery,{...props,localDelivery:null,delivery:message.delivery})));
 assert.equal(root.toJSON(),null);
 // A new explicit host delivery/steering outcome is not overlay retirement.
 await act(async()=>root.update(React.createElement(MessageDelivery,{...props,localDelivery:null,delivery:{status:'held'},
  message:{...message,delivery:{status:'held'},steering:{disposition:'held'}}})));
 assert.match(text(root.toJSON()),/Not sent/);
 await act(async()=>root.unmount());
});

for(const local of [true,false])test(`checked held preserves eligible ${local?'close':'dismiss'} controls without retry`,async()=>{
 const message={inputId:'checked-held',role:'user'};
 const props={message,session:{id:'checked-held-chat',status:'idle',messages:local?[]:[message]},delivery:{status:'unknown'},
  localDelivery:local?{commandId:message.inputId,status:'unknown'}:null,
  dispatch:async(action,args)=>({accepted:true,result:{...args,delivery:'held',message:'Synthetic retained without sending'}})};
 let root;await act(async()=>{root=create(React.createElement(MessageDelivery,props))});
 await act(async()=>button(root,'Check delivery').props.onClick());
 assert.match(text(root.toJSON()),/Not sent/);
 assert.ok(button(root,local?'Close delivery item':'Dismiss warning'));
 assert.equal(button(root,'Send again'),undefined);assert.equal(button(root,'Retry'),undefined);
 await act(async()=>root.unmount());
});
for(const status of ['sending','queued','queued_for_update','accepted']){
 test(`cannot dismiss ${status}`,async()=>{
  const message={inputId:'same'},session={id:'chat',status:'idle'};let root;
  await act(async()=>{root=create(React.createElement(MessageDelivery,{message,session,delivery:{status}}))});
  assert.equal(button(root,'Dismiss warning'),undefined);
  await act(async()=>root.unmount());
 });
}
test('unknown warning cannot hide the exact active input or a pending check; old warnings remain dismissible during unrelated work',async()=>{
 let finish,root;
 const props={message:{inputId:'original'},session:{id:'chat',status:'working',execution:{currentTurnId:'original'}},delivery:{status:'unknown'},dispatch:()=>new Promise(r=>{finish=r})};
 await act(async()=>{root=create(React.createElement(MessageDelivery,props))});
 assert.equal(button(root,'Dismiss warning'),undefined);
 await act(async()=>root.update(React.createElement(MessageDelivery,{...props,session:{...props.session,execution:{currentTurnId:'new'}}})));
 assert.ok(button(root,'Dismiss warning'));
 let request;await act(async()=>{request=button(root,'Check delivery').props.onClick()});
 assert.equal(button(root,'Dismiss warning').props.disabled,true);
 await act(async()=>{finish({accepted:true,result:{sessionId:'chat',inputId:'original',delivery:'unknown'}});await request});
 assert.equal(button(root,'Dismiss warning').props.disabled,false);
 await act(async()=>root.unmount());
});
test('exact positive check retires only matching outbox and a late error cannot recreate it',async()=>{
 globalThis.sessionStorage=storage();let api,root;
 function Harness(){api=useMessageOutbox();return null}
 await act(async()=>{root=create(React.createElement(Harness))});
 await act(async()=>{
  api.update('one',{scope:'source-a',sessionId:'chat',commandId:'input',text:'Keep',attachmentIds:['a'],status:'unknown'});
  api.update('two',{scope:'source-a',sessionId:'other',commandId:'input',text:'Other',attachmentIds:[],status:'unknown'});
 });
 await act(async()=>api.acknowledge('chat','input',{accepted:true,delivery:'unknown'},'source-a'));
 assert.equal(api.entries.length,2);
 await act(async()=>api.acknowledge('chat','input',{delivery:'accepted'},'source-b'));
 assert.equal(api.entries.length,2,'A different source must not retire the saved input');
 await act(async()=>api.acknowledge('chat','input',{delivery:'accepted'},'source-a'));
 assert.deepEqual(api.entries.map(row=>row.id),['two']);
 await act(async()=>api.update('one',{status:'unknown',error:'Late timeout'}));
 assert.deepEqual(api.entries.map(row=>row.id),['two']);
 await act(async()=>root.unmount());delete globalThis.sessionStorage;
});
test('a check reporting active sending is concise and cannot be dismissed while the original frame is uncertain',async()=>{
 let root;
 await act(async()=>{root=create(React.createElement(MessageDelivery,{message:{inputId:'input'},session:{id:'chat'},delivery:{status:'unknown'},dispatch:async()=>({accepted:true,result:{sessionId:'chat',inputId:'input',delivery:'sending',message:'Still in progress'}})}))});
 await act(async()=>button(root,'Check delivery').props.onClick());
 assert.equal(text(root.toJSON()),'Sending…');
 assert.equal(button(root,'Dismiss warning'),undefined);
 await act(async()=>root.unmount());
});

for(const checkedStatus of ['unknown','queued','accepted'])for(const status of ['sending','queued_for_update','held','failed'])test(
 `new source ${status} supersedes a retained ${checkedStatus} passive check`,async()=>{
 const props={message:{inputId:'freshness'},session:{id:'freshness-chat',status:'idle'},delivery:{status:'unknown'},
  dispatch:async(action,args)=>({accepted:true,result:{...args,delivery:checkedStatus}})};
 let root;await act(async()=>{root=create(React.createElement(MessageDelivery,props))});
 await act(async()=>button(root,'Check delivery').props.onClick());
 await act(async()=>root.update(React.createElement(MessageDelivery,{...props,delivery:{status,reason:'New source evidence'}})));
 if(status==='sending')assert.equal(text(root.toJSON()),'Sending…');
 else if(status==='queued_for_update')assert.equal(text(root.toJSON()),'Saved · waiting for the app update. You do not need to send it again.');
 else assert.match(text(root.toJSON()),/Not sent/);
 assert.equal(button(root,'Send again'),undefined);
 await act(async()=>root.unmount());
});
test('pending delivery check survives remount without collapse, duplicate request or cross-chat borrowing',async()=>{
 globalThis.sessionStorage=storage();let finish,root,calls=0;
 const props={message:{inputId:'pending'},session:{id:'chat'},delivery:{status:'unknown'},
  dispatch:()=>{calls++;return new Promise(resolve=>{finish=resolve})}};
 await act(async()=>{root=create(React.createElement(MessageDelivery,props))});
 await act(async()=>button(root,'Dismiss warning').props.onClick());
 let running;await act(async()=>{running=button(root,'Check delivery').props.onClick()});
 await act(async()=>root.unmount());
 await act(async()=>{root=create(React.createElement(MessageDelivery,{...props,session:{id:'other'}}))});
 assert.ok(button(root,'Check delivery'));assert.ok(button(root,'Dismiss warning'));
 await act(async()=>root.unmount());
 await act(async()=>{root=create(React.createElement(MessageDelivery,props))});
 assert.equal(root.root.findByType('details').props.open,true);
 assert.equal(button(root,'Checking…').props.disabled,true);
 assert.equal(button(root,'Show warning').props.disabled,true);
 await act(async()=>button(root,'Checking…').props.onClick());
 assert.equal(calls,1);
 await act(async()=>{finish({accepted:true,result:{sessionId:'chat',inputId:'pending',delivery:'unknown',message:'Settled uncertain'}});await running});
 assert.match(JSON.stringify(root.toJSON()),/Settled uncertain/);
 await act(async()=>root.unmount());delete globalThis.sessionStorage;
});

test('closed local submissions retain payload but leave the active tail and remain inspectable',async()=>{
 globalThis.sessionStorage=storage();let api,root;
 function Harness(){api=useMessageOutbox();return null}
 await act(async()=>{root=create(React.createElement(Harness))});
 const entry={scope:'source',sessionId:'chat',commandId:'original',text:'  Keep exact text\n',attachmentIds:['file'],attachments:[{id:'file',name:'reference.txt'}],status:'unknown',error:'Original 500'};
 await act(async()=>api.update('one',entry));
 await act(async()=>api.update('one',{closed:true}));
 assert.deepEqual(outboxMessages([],api.entries,'chat','source'),[]);
 assert.deepEqual(readOutbox(sessionStorage),[{id:'one',...entry,closed:true}]);
 await act(async()=>api.update('one',{status:'unknown',error:'Late read'}));
 assert.equal(api.entries[0].closed,true);
 let details;await act(async()=>{details=create(React.createElement(ClosedDeliveryItems,{entries:api.entries,sessionId:'chat',scope:'source',reopen:id=>api.update(id,{closed:false})}))});
 assert.match(text(details.toJSON()),/Keep exact text/);
 assert.match(text(details.toJSON()),/reference.txt/);
 assert.match(text(details.toJSON()),/Delivery unconfirmed/);
 await act(async()=>button(details,'Reopen delivery item').props.onClick());
 assert.equal(outboxMessages([],api.entries,'chat','source')[0].inputId,'original');
 assert.equal(api.entries[0].text,entry.text);
 await act(async()=>api.update('one',{closed:true}));
 await act(async()=>api.acknowledge('chat','original',{delivery:'accepted'},'source'));
 await act(async()=>api.update('one',{status:'unknown',error:'Too late'}));
 assert.deepEqual(api.entries,[]);
 await act(async()=>{details.unmount();root.unmount()});delete globalThis.sessionStorage;
});

test('local close replaces cosmetic dismissal, never sends, and suppresses automatic checks',async()=>{
 const calls=[],closes=[],message={id:'local',inputId:'original',text:'Retain'},session={id:'chat',status:'idle',messages:[]};
 const localDelivery={id:'local',commandId:'original',status:'unknown'};
 const props={message,session,delivery:{status:'unknown'},localDelivery,discard:m=>closes.push(m),dispatch:async()=>{calls.push('check');return {accepted:true,result:{sessionId:'chat',inputId:'original',delivery:'unknown'}}}};
 let root;await act(async()=>{root=create(React.createElement(MessageDelivery,props))});
 assert.equal(button(root,'Dismiss warning'),undefined);
 await act(async()=>button(root,'Close delivery item').props.onClick());
 assert.deepEqual(closes,[message]);assert.deepEqual(calls,[]);
 await act(async()=>root.update(React.createElement(MessageDelivery,{...props,localDelivery:{...localDelivery,closed:true},recovery:{scope:'source',connection:'host'}})));
 assert.equal(root.toJSON(),null);assert.deepEqual(calls,[]);
 // A genuine active host row still wins a previously closed local presentation.
 await act(async()=>root.update(React.createElement(MessageDelivery,{...props,localDelivery:{...localDelivery,closed:true},delivery:{status:'sending'}})));
 assert.match(text(root.toJSON()),/Sending/);assert.equal(button(root,'Close delivery item'),undefined);
 await act(async()=>root.unmount());
});

test('closing does not wait for a passive check or let its late reply reopen the item',async()=>{
 let root,finish,closed=false;const calls=[];
 const props={message:{id:'local-pending',inputId:'pending-original',text:'Retain'},session:{id:'pending-chat',status:'idle',messages:[]},
  delivery:{status:'unknown'},localDelivery:{id:'local-pending',commandId:'pending-original',status:'unknown'},
  recovery:{scope:'pending-source',connection:'host'},
  dispatch:async()=>{calls.push('check');return new Promise(resolve=>{finish=resolve})},
  discard:()=>{closed=true;root.update(React.createElement(MessageDelivery,{...props,localDelivery:{...props.localDelivery,closed:true}}))}};
 await act(async()=>{root=create(React.createElement(MessageDelivery,props))});
 assert.deepEqual(calls,['check']);assert.equal(button(root,'Close delivery item').props.disabled,false);
 await act(async()=>button(root,'Close delivery item').props.onClick());
 assert.equal(closed,true);assert.equal(root.toJSON(),null);
 await act(async()=>finish({accepted:true,result:{sessionId:'pending-chat',inputId:'pending-original',delivery:'unknown'}}));
 assert.equal(root.toJSON(),null);assert.deepEqual(calls,['check']);
 await act(async()=>root.unmount());
});

for(const [status,disposition] of [['failed','held'],['held','held'],['unknown','unknown']]){
 test(`historical steering ${status}/${disposition} uses the existing dismiss/restore envelope during unrelated work`,async()=>{
  globalThis.sessionStorage=storage();
  const message={inputId:'old-direction',role:'user',text:'  Keep this request\n',attachments:[{id:'file',name:'reference.txt'}],
   delivery:{status},steering:{generationId:'old-run',disposition,reason:'No active native owner is available for anchored steering.'}};
  const session={id:'steering-chat',status:'working',execution:{currentTurnId:'new-input'},messages:[message]},before=structuredClone(session),calls=[];
  const props={message,session,delivery:message.delivery,dispatch:async action=>calls.push(action)};
  let root;await act(async()=>{root=create(React.createElement(MessageDelivery,props))});
  assert.ok(button(root,'Dismiss warning'));
  await act(async()=>button(root,'Dismiss warning').props.onClick());
  assert.equal(root.root.findByType('details').props.open,false);
  await act(async()=>root.unmount());
  await act(async()=>{root=create(React.createElement(MessageDelivery,props))});
  assert.equal(root.root.findByType('details').props.open,false);
  await act(async()=>button(root,'Show warning').props.onClick());
  assert.equal(root.root.findByType('details').props.open,true);
  assert.match(text(root.toJSON()),/No active native owner/);
  assert.doesNotMatch(text(root.toJSON()),/Retry|Send again/);
  assert.deepEqual(session,before);assert.deepEqual(calls,[]);
  await act(async()=>root.unmount());delete globalThis.sessionStorage;
 });
}
for(const disposition of ['applied','next_turn']){
test(`a closed steering overlay stays quiet after late confirmed ${disposition} evidence`,async()=>{
 const message={inputId:'closed-steering',steering:{disposition:'held',reason:'No active native owner'}};
 const props={message,session:{id:'closed-chat',status:'idle'},delivery:{status:'unknown'},
  localDelivery:{commandId:message.inputId,status:'unknown',closed:true}};
 let root;await act(async()=>{root=create(React.createElement(MessageDelivery,props))});
 assert.equal(root.toJSON(),null);
 await act(async()=>root.update(React.createElement(MessageDelivery,{...props,message:{...message,steering:{disposition}}})));
 assert.equal(root.toJSON(),null);
 assert.equal(props.localDelivery.status,'unknown','Rendering must not acknowledge the retained overlay');
 await act(async()=>root.unmount());
});
}
test('steering active identities and all queued states cannot be dismissed or closed',async()=>{
 const base={message:{inputId:'active-steering',steering:{disposition:'held'}},session:{id:'active-chat',status:'working',execution:{currentTurnId:'active-steering'}},delivery:{status:'unknown'}};
 const variants=[base,...['sending','queued','queued_for_update'].map(status=>({...base,session:{id:'active-chat'},delivery:{status}})),
  ...['sending','queued'].map(disposition=>({...base,session:{id:'active-chat'},message:{...base.message,steering:{disposition}}}))];
 for(const props of variants){
  for(const localDelivery of [null,{commandId:'active-steering',status:'unknown',closed:true}]){
   let root;await act(async()=>{root=create(React.createElement(MessageDelivery,{...props,localDelivery}))});
   assert.notEqual(root.toJSON(),null);
   assert.equal(button(root,'Dismiss warning'),undefined);assert.equal(button(root,'Close delivery item'),undefined);
   assert.doesNotMatch(text(root.toJSON()),/Retry|Send again/);
   await act(async()=>root.unmount());
  }
 }
});
for(const disposition of ['applied','next_turn']){
test(`an explicit steering check supersedes stale warning with ${disposition} evidence without replay`,async()=>{
 globalThis.sessionStorage=storage();
 const calls=[],message={inputId:'checked-steering',steering:{disposition:'unknown'}};
 const props={message,session:{id:'checked-chat',messages:[message]},delivery:{status:'unknown'},
  dispatch:async(action,args)=>{calls.push({action,args});return {accepted:true,result:{...args,delivery:'accepted',steering:{disposition},message:'Received. Nothing resent.'}}}};
 let root;await act(async()=>{root=create(React.createElement(MessageDelivery,props))});
 await act(async()=>button(root,'Check delivery').props.onClick());
 assert.equal(root.toJSON(),null);
 assert.doesNotMatch(text(root.toJSON()),/could not be confirmed|Dismiss warning|Retry|Send again/);
 assert.deepEqual(calls,[{action:'conversation.delivery',args:{sessionId:'checked-chat',inputId:'checked-steering'}}]);
 await act(async()=>root.unmount());delete globalThis.sessionStorage;
});
}
test('steering dismissal and restoration still work when browser preference writes fail',async()=>{
 globalThis.sessionStorage={getItem:()=>null,setItem:()=>{throw Error('Blocked')},removeItem:()=>{throw Error('Blocked')}};
 const message={inputId:'storage-steering',steering:{disposition:'held'}};
 let root;await act(async()=>{root=create(React.createElement(MessageDelivery,{message,session:{id:'storage-chat'},delivery:{status:'failed'}}))});
 await act(async()=>button(root,'Dismiss warning').props.onClick());
 assert.equal(root.root.findByType('details').props.open,false);
 await act(async()=>button(root,'Show warning').props.onClick());
 assert.equal(root.root.findByType('details').props.open,true);
 assert.match(text(root.toJSON()),/Warning preference could not be saved/);
 await act(async()=>root.unmount());delete globalThis.sessionStorage;
});
for(const checkedDisposition of ['unknown','queued']){
 for(const disposition of ['applied','next_turn','held']){
 test(`new ${disposition} source evidence supersedes a retained ${checkedDisposition} check without remount`,async()=>{
  const message={inputId:'newer-steering',steering:{disposition:'unknown',reason:'Old evidence'}},calls=[];
  const props={message,session:{id:'newer-chat'},delivery:{status:'unknown'},
   dispatch:async(action,args)=>{calls.push({action,args});return {accepted:true,result:{...args,delivery:checkedDisposition,steering:{disposition:checkedDisposition,reason:'Checked evidence'}}}}};
  let root;await act(async()=>{root=create(React.createElement(MessageDelivery,props))});
  await act(async()=>button(root,'Check delivery').props.onClick());
  if(checkedDisposition==='unknown')assert.match(text(root.toJSON()),/Checked evidence/);
  else assert.equal(text(root.toJSON()),'Sending…');
  await act(async()=>root.update(React.createElement(MessageDelivery,{...props,message:{...message,steering:{disposition,reason:'New evidence'}}})));
  assert.doesNotMatch(text(root.toJSON()),/Checked evidence/);
  if(disposition==='held'){assert.match(text(root.toJSON()),/New evidence/);assert.ok(button(root,'Dismiss warning'))}
  else assert.equal(root.toJSON(),null);
  if(disposition!=='held'){assert.equal(button(root,'Dismiss warning'),undefined);assert.equal(button(root,'Check delivery'),undefined)}
  assert.equal(calls.length,1);await act(async()=>root.unmount());
 });
 }
}
for(const disposition of ['sending','queued']){
 for(const checkedDisposition of ['unknown','held']){
 test(`a late ${checkedDisposition} check cannot hide newer source steering ${disposition}`,async()=>{
  for(const localDelivery of [null,{commandId:'guarded-steering',status:'unknown',closed:true}]){
   let finish;
   const message={inputId:'guarded-steering',steering:{disposition:'unknown'}};
   const props={message,session:{id:'guarded-chat'},delivery:{status:'unknown'},localDelivery,
    dispatch:async(action,args)=>new Promise(resolve=>{finish=()=>resolve({accepted:true,result:{...args,delivery:checkedDisposition,steering:{disposition:checkedDisposition}}})})};
   let root;await act(async()=>{root=create(React.createElement(MessageDelivery,props))});
   // Reopen for the explicit read, then restore the closed overlay while the
   // source acquires newer pending evidence. No Check control on normal pending.
   if(localDelivery)await act(async()=>root.update(React.createElement(MessageDelivery,{...props,localDelivery:{...localDelivery,closed:false}})));
   let running;await act(async()=>{running=button(root,'Check delivery').props.onClick()});
   await act(async()=>root.update(React.createElement(MessageDelivery,{...props,message:{...message,steering:{disposition}}})));
   await act(async()=>{finish();await running});
   assert.equal(text(root.toJSON()),'Sending…');
   assert.equal(button(root,'Dismiss warning'),undefined);assert.equal(button(root,'Close delivery item'),undefined);
   await act(async()=>root.unmount());
  }
 });
 }
}
test('a generic accepted check cannot hide an exact active steering input',async()=>{
 const props={message:{inputId:'active-accepted',steering:{disposition:'unknown'}},
  session:{id:'active-accepted-chat',status:'working',execution:{currentTurnId:'active-accepted'}},delivery:{status:'unknown'},
  dispatch:async(action,args)=>({accepted:true,result:{...args,delivery:'accepted'}})};
 let root;await act(async()=>{root=create(React.createElement(MessageDelivery,props))});
 await act(async()=>button(root,'Check delivery').props.onClick());
 assert.notEqual(root.toJSON(),null);assert.equal(button(root,'Dismiss warning'),undefined);
 await act(async()=>root.unmount());
});

test('a generic accepted check cannot hide newer explicit held steering without application evidence',async()=>{
 let finish;
 const props={message:{inputId:'held-accepted',steering:{disposition:'unknown'}},
  session:{id:'held-accepted-chat',status:'idle'},delivery:{status:'accepted'},
  dispatch:async(action,args)=>new Promise(resolve=>{finish=()=>resolve({accepted:true,result:{...args,delivery:'accepted'}})})};
 let root;await act(async()=>{root=create(React.createElement(MessageDelivery,props))});
 let running;await act(async()=>{running=button(root,'Check delivery').props.onClick()});
 await act(async()=>root.update(React.createElement(MessageDelivery,{...props,message:{...props.message,steering:{disposition:'held',reason:'Explicit not applied'}}})));
 await act(async()=>{finish();await running});
 assert.match(text(root.toJSON()),/Not sent/);assert.match(text(root.toJSON()),/Explicit not applied/);
 assert.equal(button(root,'Retry'),undefined);assert.equal(button(root,'Send again'),undefined);
 await act(async()=>root.unmount());
});

for(const saved of [true,false])for(const status of ['failed','unknown'])test(
 `one-time allowance ${saved?'saved':'local'} ${status} allows a passive read and a fresh Send only`,async()=>{
 const grant={offerId:'used-once',additionalCalls:1};
 const message={inputId:'once',role:'user',text:'Fresh request',...(saved?{recoveryAllowance:grant}:{})};
 const session={id:'chat',status:'idle',messages:saved?[message]:[]};
 const calls=[];
 const dispatch=async(action,args)=>{calls.push(action);return {accepted:true,result:{sessionId:args.sessionId,inputId:args.inputId,delivery:'unknown'}}};
 let root;
 await act(async()=>{root=create(React.createElement(MessageDelivery,{message,session,delivery:{status},localDelivery:saved?null:{commandId:'once',recoveryAllowance:grant},dispatch,retry:()=>assert.fail('Grant cannot be retried')}))});
 assert.ok(button(root,'Check delivery'));assert.equal(button(root,'Retry'),undefined);
 await act(async()=>button(root,'Check delivery').props.onClick());
 assert.deepEqual(calls,['conversation.delivery']);
 assert.match(JSON.stringify(root.toJSON()),/send a fresh message/);
 assert.equal(button(root,'Retry original submission'),undefined);assert.equal(button(root,'Send again'),undefined);
 await act(async()=>root.unmount());
});

test('resume a saved message only against the observed paused work',async()=>{
 const {resumeForMessage}=await server.ssrLoadModule('/src/paused-chat.js');
 const offer={sessionId:'chat',assignmentRevision:7,taskRevision:11},actions=[];
 const dispatch=async(action,args,meta)=>{actions.push([action,args,meta.id]);return {accepted:true}};
 await resumeForMessage(dispatch,offer,'submission',()=>true);
 assert.deepEqual(actions,[
  ['assignment.resume',{sessionId:'chat',expectedRevision:7},'submission-assignment.resume-7'],
  ['task.resume',{sessionId:'chat',expectedRevision:11},'submission-task.resume-11'],
 ]);
 let reads=0;
 await assert.rejects(resumeForMessage(dispatch,offer,'moved',()=>++reads===1),/chat changed/);
 assert.equal(actions.length,3,'Changing chats during resume prevents the second action');
 await assert.rejects(resumeForMessage(async()=>({accepted:false}),offer,'refused',()=>true),/not been confirmed/);
});

test('only a definitely unsent message refused by Stop offers inline resume',async()=>{
 const message={id:'m',role:'user',text:'Please continue'},session={id:'chat',messages:[]},pausedChat={sessionId:'chat'};
 let root;const calls=[];
 async function show(status,error,errorCode){
  const delivery={status,error,errorCode,commandId:'original'};
  const el=React.createElement(MessageDelivery,{message,session,pausedChat,delivery,localDelivery:delivery,retry:(...args)=>calls.push(args)});
  await act(async()=>{if(root)root.update(el);else root=create(el)});
  return root.root.findAllByType('button').map(button=>text(button));
 }
 assert.ok((await show('failed','This assignment is stopped. Open Shared tasks and assignment.')).includes('Resume and send'));
 root.root.findAllByType('button').find(button=>text(button)==='Resume and send').props.onClick();
 assert.deepEqual(calls,[[message,undefined,pausedChat]]);
 assert.ok((await show('failed','Workspace unavailable','unavailable')).includes('Retry'));
 assert.ok(text(root.root).includes('Workspace unavailable'));
 assert.ok((await show('unknown','Connection lost')).includes('Check delivery'));
 await act(async()=>root.unmount());
});

test('a paused member cannot reopen the group and a late read stays in its original chat',async()=>{
 const {usePausedChat}=await server.ssrLoadModule('/src/paused-chat.js');
 const reads=[];
 function dispatch(action,args){
  assert.equal(action,'assignment.brief');
  return new Promise(resolve=>reads.push({id:args.sessionId,reply:ownerSessionId=>resolve({
   result:{assignmentId:'group',assignmentRevision:5,status:'stopped',ownerSessionId},
  })}));
 }
 function Chat({id}){
  const [offer]=usePausedChat(dispatch,{id,status:'stopped'},{status:'paused',revision:3},id,'host',false);
  return offer?.sessionId??'paused';
 }
 let root;
 await act(async()=>{root=create(React.createElement(Chat,{id:'member'}))});
 await act(async()=>reads[0].reply('owner'));
 assert.equal(root.toJSON(),'paused');
 await act(async()=>root.update(React.createElement(Chat,{id:'first'})));
 await act(async()=>root.update(React.createElement(Chat,{id:'second'})));
 await act(async()=>reads[2].reply('second'));
 await act(async()=>reads[1].reply('first'));
 assert.equal(root.toJSON(),'second');
 await act(async()=>root.unmount());
});

test('an accepted later copy explains an old stopped send without resending it',async()=>{
 const message={id:'original',role:'user',text:'Resume'};
 const attempt={commandId:'original',error:'This assignment is stopped. Open Shared tasks and assignment.',status:'failed',text:'Resume',via:'chat',createdAt:1};
 const later={inputId:'different',role:'user',inputOrigin:'ui',via:'chat',createdAt:2,text:'Resume',delivery:{status:'accepted'}};
 let root;
 for(const [patch,matched] of [[{},true],[{inputOrigin:'agent'},false],[{replyTo:{id:'quote'}},false],[{createdAt:0},false],[{delivery:{status:'unknown'}},false]]){
  const props={message,localDelivery:attempt,delivery:attempt,session:{id:'chat',messages:[{...later,...patch}]}};
  await act(async()=>{const el=React.createElement(MessageDelivery,props);if(root)root.update(el);else root=create(el)});
  assert.equal(text(root.root).includes('You sent the same message later.'),matched);
  assert.equal(text(root.root).includes('Retry'),!matched);
  assert.equal(text(root.root).includes('Open Shared tasks'),false);
 }
 await act(async()=>root.unmount());
});

for(const local of [true,false])test(`not_saved check retains ${local?'close':'dismiss'} without claiming delivery or inventing saved retry`,async()=>{
 const calls=[],closes=[],retries=[],message={inputId:'not-saved-escape',role:'user',text:'Synthetic retained submission'};
 const localDelivery=local?{commandId:message.inputId,status:'unknown'}:null;
 const props={message,session:{id:'not-saved-chat',status:'idle',messages:local?[]:[message]},delivery:{status:'unknown'},localDelivery,
  dispatch:async(action,args)=>{calls.push(action);return {accepted:true,result:{...args,delivery:'not_saved'}}},
  retry:async row=>retries.push(row),discard:row=>closes.push(row)};
 const before=structuredClone(props.session);let root;
 await act(async()=>{root=create(React.createElement(MessageDelivery,props))});
 await act(async()=>button(root,'Check delivery').props.onClick());
 assert.match(text(root.toJSON()),/Delivery not confirmed/);
 assert.ok(button(root,local?'Close delivery item':'Dismiss warning'));
 assert.equal(button(root,'Send again'),undefined,'No saved-only retry after not_saved');
 if(local){
  assert.ok(button(root,'Retry original submission'),'Retained local payload keeps its explicit original-identity route');
  await act(async()=>button(root,'Close delivery item').props.onClick());assert.deepEqual(closes,[message]);
 }else{
  assert.equal(button(root,'Retry original submission'),undefined);
  await act(async()=>button(root,'Dismiss warning').props.onClick());
  assert.equal(root.root.findByType('details').props.open,false);
 }
 assert.deepEqual(calls,['conversation.delivery']);assert.deepEqual(retries,[]);
 assert.deepEqual(props.session,before);
 await act(async()=>root.unmount());
});

for(const [name,patch] of [
 ['held',{delivery:{status:'held'}}],
 ['sending',{delivery:{status:'sending'}}],
 ['queued',{delivery:{status:'queued'}}],
 ['update-queued',{delivery:{status:'queued_for_update'}}],
 ['unknown-steering',{steering:{disposition:'unknown'}}],
 ['queued-steering',{steering:{disposition:'queued'}}],
 ['held-steering',{steering:{disposition:'held'}}],
 ['applied-steering',{steering:{disposition:'applied'}}],
 ['allowance',{recoveryAllowance:{offerId:'new-grant',additionalCalls:1}}],
 ['scope',{recovery:{scope:'new-source',connection:'host'}}],
 ['blocked',{session:{configurationBusy:true}}],
])test(`open retry confirmation is invalidated by ${name}; current and retained handlers cannot resend`,async()=>{
 const calls=[],message={inputId:'confirm-transition',role:'user',text:'Synthetic saved request'};
 const session={id:'confirm-transition-chat',status:'idle',messages:[message]};
 const props={message,session,delivery:{status:'unknown'},
  dispatch:async(action,args)=>{calls.push({action,args});return {accepted:true,result:{...args,delivery:action==='conversation.delivery'?'unknown':'accepted'}}}};
 let root;await act(async()=>{root=create(React.createElement(MessageDelivery,props))});
 await act(async()=>button(root,'Check delivery').props.onClick());
 const open=button(root,'Send again').props.onClick;
 await act(async()=>open());
 const oldResend=button(root,'Send this message again').props.onClick;
 const next={...props,...(patch.delivery?{delivery:patch.delivery}:{}),
  message:{...message,...(patch.steering?{steering:patch.steering}:{}),...(patch.recoveryAllowance?{recoveryAllowance:patch.recoveryAllowance}:{})},
  session:{...session,...patch.session},...(patch.recovery?{recovery:patch.recovery}:{})};
 await act(async()=>root.update(React.createElement(MessageDelivery,next)));
 assert.equal(button(root,'Send this message again'),undefined);
 // Retained event closures are not fresh consent under a new source/scope.
 await act(async()=>{open();await oldResend()});
 assert.ok(calls.every(call=>call.action==='conversation.delivery'),'Scope remount may passively check but never replays');
 assert.equal(button(root,'Send this message again'),undefined);
 // Returning to unknown does not resurrect old intent; a new exact check and
 // a new explicit confirmation are required.
 await act(async()=>root.update(React.createElement(MessageDelivery,props)));
 assert.equal(button(root,'Send this message again'),undefined);
 const beforeFreshCheck=calls.length;
 await act(async()=>button(root,'Check delivery').props.onClick());
 await act(async()=>button(root,'Send again').props.onClick());
 await act(async()=>button(root,'Send this message again').props.onClick());
 assert.deepEqual(calls.slice(beforeFreshCheck).map(call=>call.action),['conversation.delivery','conversation.retry']);
 assert.deepEqual(calls.at(-1).args,{sessionId:session.id,inputId:message.inputId,confirmUncertain:true});
 await act(async()=>root.unmount());
});

test('a retained confirmed-negative Retry handler is fenced by newer held evidence too',async()=>{
 const calls=[],message={inputId:'failed-to-held',role:'user'};
 const props={message,session:{id:'failed-held-chat',status:'idle',messages:[message]},delivery:{status:'failed'},
  dispatch:async action=>{calls.push(action);return {result:{delivery:'accepted'}}}};
 let root;await act(async()=>{root=create(React.createElement(MessageDelivery,props))});
 const retry=button(root,'Retry').props.onClick;
 await act(async()=>root.update(React.createElement(MessageDelivery,{...props,delivery:{status:'held'}})));
 await act(async()=>retry());
 assert.deepEqual(calls,[]);assert.match(text(root.toJSON()),/Not sent/);
 await act(async()=>root.unmount());
});

test('a new pending passive check invalidates open confirmation and its retained resend handler',async()=>{
 const calls=[],message={inputId:'confirm-check',role:'user'};let finish;
 const props={message,session:{id:'confirm-check-chat',status:'idle',messages:[message]},delivery:{status:'unknown'},
  dispatch:async(action,args)=>{
   calls.push(action);
   if(calls.length===2)return new Promise(resolve=>{finish=()=>resolve({accepted:true,result:{...args,delivery:'unknown'}})});
   return {accepted:true,result:{...args,delivery:'unknown'}};
  }};
 let root;await act(async()=>{root=create(React.createElement(MessageDelivery,props))});
 await act(async()=>button(root,'Check delivery').props.onClick());
 await act(async()=>button(root,'Send again').props.onClick());
 const oldResend=button(root,'Send this message again').props.onClick;
 let checking;await act(async()=>{checking=button(root,'Check delivery').props.onClick()});
 assert.equal(button(root,'Send this message again'),undefined);
 await act(async()=>oldResend());assert.deepEqual(calls,['conversation.delivery','conversation.delivery']);
 await act(async()=>{finish();await checking});
 assert.equal(button(root,'Send this message again'),undefined);
 assert.ok(button(root,'Send again'),'A new explicit confirmation is still possible after the check');
 await act(async()=>root.unmount());
});

test('retry from unknown returning sending clears when host transitions unknown -> sending -> unknown',async()=>{
 const message={id:'m',inputId:'retry-roundtrip',role:'user',text:'Request',delivery:{status:'unknown'}};
 const session={id:'retry-roundtrip-chat',status:'error',messages:[message]};
 const dispatch=async(action,args)=>({accepted:true,result:action==='conversation.delivery'
  ?{sessionId:args.sessionId,inputId:args.inputId,delivery:'unknown'}
  :{delivery:'sending',resent:true}});
 const props={message,session,delivery:message.delivery,dispatch};
 let root;await act(async()=>{root=create(React.createElement(MessageDelivery,props))});
 await act(async()=>button(root,'Check delivery').props.onClick());
 await act(async()=>button(root,'Send again').props.onClick());
 await act(async()=>button(root,'Send this message again').props.onClick());
 assert.equal(text(root.toJSON()),'Sending\u2026');
 const sendingMessage={...message,delivery:{status:'sending'}};
 await act(async()=>root.update(React.createElement(MessageDelivery,{...props,message:sendingMessage,delivery:sendingMessage.delivery,session:{...session,status:'working',messages:[sendingMessage]}})));
 assert.equal(text(root.toJSON()),'Sending\u2026');
 const settledMessage={...message,delivery:{status:'unknown'}};
 await act(async()=>root.update(React.createElement(MessageDelivery,{...props,message:settledMessage,delivery:settledMessage.delivery,session:{...session,status:'error',messages:[settledMessage]}})));
 assert.doesNotMatch(text(root.toJSON()),/Sending\u2026/);
 assert.match(text(root.toJSON()),/Delivery not confirmed/);
 assert.ok(button(root,'Check delivery'));
 await act(async()=>button(root,'Check delivery').props.onClick());
 assert.ok(button(root,'Send again'));
 await act(async()=>root.unmount());
});

test('retry from unknown clears when host already transitioned to sending before retry resolved',async()=>{
 const message={id:'m',inputId:'retry-inflight-race',role:'user',text:'Request',delivery:{status:'unknown'}};
 const session={id:'retry-inflight-race-chat',status:'error',messages:[message]};
 let root,finishRetry;
 const dispatch=async(action,args)=>{
  if(action==='conversation.delivery')return {accepted:true,result:{sessionId:args.sessionId,inputId:args.inputId,delivery:'unknown'}};
  return new Promise(resolve=>{finishRetry=()=>resolve({accepted:true,result:{delivery:'sending',resent:true}})});
 };
 const props={message,session,delivery:message.delivery,dispatch};
 await act(async()=>{root=create(React.createElement(MessageDelivery,props))});
 await act(async()=>button(root,'Check delivery').props.onClick());
 await act(async()=>button(root,'Send again').props.onClick());
 let retrying;await act(async()=>{retrying=button(root,'Send this message again').props.onClick()});
 const sendingMessage={...message,delivery:{status:'sending'}};
 await act(async()=>root.update(React.createElement(MessageDelivery,{...props,message:sendingMessage,delivery:sendingMessage.delivery,session:{...session,status:'working',messages:[sendingMessage]}})));
 await act(async()=>{finishRetry();await retrying});
 assert.equal(text(root.toJSON()),'Sending\u2026');
 const settledMessage={...message,delivery:{status:'unknown'}};
 await act(async()=>root.update(React.createElement(MessageDelivery,{...props,message:settledMessage,delivery:settledMessage.delivery,session:{...session,status:'error',messages:[settledMessage]}})));
 assert.doesNotMatch(text(root.toJSON()),/Sending\u2026/);
 assert.match(text(root.toJSON()),/Delivery not confirmed/);
 await act(async()=>button(root,'Check delivery').props.onClick());
 assert.ok(button(root,'Send again'));
 await act(async()=>root.unmount());
});

for(const settledStatus of ['error','idle'])test(`retry from unknown returning sending clears on fast settle to ${settledStatus}`,async()=>{
 const message={id:'m',inputId:`retry-fast-${settledStatus}`,role:'user',text:'Request',delivery:{status:'unknown'}};
 const session={id:`retry-fast-${settledStatus}-chat`,status:'stopped',messages:[message]};
 const dispatch=async(action,args)=>({accepted:true,result:action==='conversation.delivery'
  ?{sessionId:args.sessionId,inputId:args.inputId,delivery:'unknown'}
  :{delivery:'sending',resent:true}});
 const props={message,session,delivery:message.delivery,dispatch};
 let root;await act(async()=>{root=create(React.createElement(MessageDelivery,props))});
 await act(async()=>button(root,'Check delivery').props.onClick());
 await act(async()=>button(root,'Send again').props.onClick());
 await act(async()=>button(root,'Send this message again').props.onClick());
 assert.equal(text(root.toJSON()),'Sending\u2026');
 await act(async()=>root.update(React.createElement(MessageDelivery,{...props,session:{...session,status:settledStatus}})));
 assert.doesNotMatch(text(root.toJSON()),/Sending\u2026/);
 assert.match(text(root.toJSON()),/Delivery not confirmed/);
 await act(async()=>button(root,'Check delivery').props.onClick());
 assert.ok(button(root,'Send again'));
 await act(async()=>root.unmount());
});

for(const fastSettle of [false,true])test(`retry from failed returning sending clears when settling back to failed (${fastSettle?'fast':'via sending'})`,async()=>{
 const message={id:'m',inputId:`retry-failed-${fastSettle}`,role:'user',text:'Request',delivery:{status:'failed'}};
 const session={id:`retry-failed-${fastSettle}-chat`,status:'error',messages:[message]};
 const dispatch=async()=>({accepted:true,result:{delivery:'sending',resent:true}});
 const props={message,session,delivery:message.delivery,dispatch};
 let root;await act(async()=>{root=create(React.createElement(MessageDelivery,props))});
 await act(async()=>button(root,'Retry').props.onClick());
 assert.equal(text(root.toJSON()),'Sending\u2026');
 if(!fastSettle){
  const sendingMessage={...message,delivery:{status:'sending'}};
  await act(async()=>root.update(React.createElement(MessageDelivery,{...props,message:sendingMessage,delivery:sendingMessage.delivery,session:{...session,status:'working',messages:[sendingMessage]}})));
  assert.equal(text(root.toJSON()),'Sending\u2026');
 }
 const settledMessage={...message,delivery:{status:'failed'}};
 await act(async()=>root.update(React.createElement(MessageDelivery,{...props,message:settledMessage,delivery:settledMessage.delivery,session:{...session,status:'error',messages:[settledMessage]}})));
 assert.doesNotMatch(text(root.toJSON()),/Sending\u2026/);
 assert.match(text(root.toJSON()),/Not sent/);
 assert.ok(button(root,'Retry'));
 await act(async()=>root.unmount());
});

for(const activeStatus of ['working','starting'])test(`normal in-flight retry keeps showing Sending while session is ${activeStatus}`,async()=>{
 const message={id:'m',inputId:`retry-inflight-${activeStatus}`,role:'user',text:'Request',delivery:{status:'unknown'}};
 const session={id:`retry-inflight-${activeStatus}-chat`,status:'error',messages:[message]};
 const dispatch=async(action,args)=>({accepted:true,result:action==='conversation.delivery'
  ?{sessionId:args.sessionId,inputId:args.inputId,delivery:'unknown'}
  :{delivery:'sending',resent:true}});
 const props={message,session,delivery:message.delivery,dispatch};
 let root;await act(async()=>{root=create(React.createElement(MessageDelivery,props))});
 await act(async()=>button(root,'Check delivery').props.onClick());
 await act(async()=>button(root,'Send again').props.onClick());
 await act(async()=>button(root,'Send this message again').props.onClick());
 assert.equal(text(root.toJSON()),'Sending\u2026');
 await act(async()=>root.update(React.createElement(MessageDelivery,{...props,session:{...session,status:activeStatus}})));
 assert.equal(text(root.toJSON()),'Sending\u2026');
 const sendingMessage={...message,delivery:{status:'sending'}};
 await act(async()=>root.update(React.createElement(MessageDelivery,{...props,message:sendingMessage,delivery:sendingMessage.delivery,session:{...session,status:activeStatus,messages:[sendingMessage]}})));
 assert.equal(text(root.toJSON()),'Sending\u2026');
 assert.equal(button(root,'Send again'),undefined);
 await act(async()=>root.unmount());
});

test('older saved failed message keeps working Retry per server contract while older uncertain message hides Send again',async()=>{
 const olderFailed={id:'m-older-failed',inputId:'input-older-failed',role:'user',text:'Earlier failed prompt',delivery:{status:'failed',error:'Provider error'}};
 const olderUnknown={id:'m-older-unknown',inputId:'input-older-unknown',role:'user',text:'Earlier uncertain prompt',delivery:{status:'unknown'}};
 const laterReply={id:'m-later-assistant',role:'assistant',text:'Later turn output'};
 const latest={id:'m-latest',inputId:'input-latest',role:'user',text:'Latest failed prompt',delivery:{status:'failed',error:'Provider error'}};
 const session={id:'older-retry-chat',status:'idle',messages:[olderFailed,olderUnknown,laterReply,latest]};
 const calls=[];
 const dispatch=async(action,args)=>{
  calls.push({action,args});
  if(action==='conversation.delivery')return {accepted:true,result:{sessionId:args.sessionId,inputId:args.inputId,delivery:'unknown',message:'Delivery is still uncertain.'}};
  return {accepted:true,result:{delivery:'sending',resent:true}};
 };
 let failedRoot,unknownRoot,latestRoot;
 await act(async()=>{
  failedRoot=create(React.createElement(MessageDelivery,{message:olderFailed,session,delivery:olderFailed.delivery,dispatch}));
  unknownRoot=create(React.createElement(MessageDelivery,{message:olderUnknown,session,delivery:olderUnknown.delivery,dispatch}));
  latestRoot=create(React.createElement(MessageDelivery,{message:latest,session,delivery:latest.delivery,dispatch}));
 });
 // Server service.py:4412-4416 deliberately allows retrying positively failed older messages.
 const olderFailedRetry=button(failedRoot,'Retry');
 assert.ok(olderFailedRetry,'older positively failed message keeps working Retry');
 assert.equal(olderFailedRetry.props.disabled,false);
 await act(async()=>olderFailedRetry.props.onClick());
 assert.ok(calls.some(c=>c.action==='conversation.retry'&&c.args.inputId==='input-older-failed'),'clicking older failed Retry dispatches conversation.retry for older inputId');
 // Older uncertain message keeps passive Check delivery, but hides Send again after checking.
 await act(async()=>button(unknownRoot,'Check delivery').props.onClick());
 assert.equal(button(unknownRoot,'Send again'),undefined,'older uncertain message must not offer Send again');
 assert.match(text(unknownRoot.toJSON()),/Only the latest unconfirmed message can be sent again/);
 assert.ok(button(unknownRoot,'Dismiss warning'),'older uncertain message keeps non-destructive Dismiss warning');
 const latestRetry=button(latestRoot,'Retry');
 assert.ok(latestRetry,'latest saved failed message keeps Retry button');
 await act(async()=>latestRetry.props.onClick());
 assert.ok(calls.some(c=>c.action==='conversation.retry'&&c.args.inputId==='input-latest'));
 await act(async()=>{failedRoot.unmount();unknownRoot.unmount();latestRoot.unmount()});
});

test('older saved message that transitions from latest to non-latest invalidates open retry confirmation and hides Send again',async()=>{
 const first={id:'m-first',inputId:'input-first',role:'user',text:'First prompt',delivery:{status:'unknown'}};
 const second={id:'m-second',inputId:'input-second',role:'user',text:'Second prompt',delivery:{status:'accepted'}};
 const sessionBefore={id:'older-confirm-chat',status:'idle',messages:[first]};
 const sessionAfter={id:'older-confirm-chat',status:'idle',messages:[first,second]};
 const calls=[];
 const dispatch=async(action,args)=>{
  calls.push({action,args});
  if(action==='conversation.delivery')return {accepted:true,result:{sessionId:args.sessionId,inputId:args.inputId,delivery:'unknown',message:'Still unknown.'}};
  return {accepted:true,result:{delivery:'sending',resent:true}};
 };
 let root;
 await act(async()=>{root=create(React.createElement(MessageDelivery,{message:first,session:sessionBefore,delivery:first.delivery,dispatch}))});
 await act(async()=>button(root,'Check delivery').props.onClick());
 await act(async()=>button(root,'Send again').props.onClick());
 const confirmHandler=button(root,'Send this message again').props.onClick;
 await act(async()=>root.update(React.createElement(MessageDelivery,{message:first,session:sessionAfter,delivery:first.delivery,dispatch})));
 assert.equal(button(root,'Send again'),undefined);
 assert.equal(button(root,'Send this message again'),undefined);
 await act(async()=>confirmHandler());
 assert.equal(calls.filter(c=>c.action==='conversation.retry').length,0,'retained confirmation handler cannot retry superseded older message');
 await act(async()=>root.unmount());
});

test('latest saved uncertain user message retains Send again when followed by observation or assistant notices',async()=>{
 const latestUser={id:'m-latest-user',inputId:'input-latest-user',role:'user',text:'Latest user prompt',delivery:{status:'unknown'}};
 const invisibleObs={id:'m-obs',role:'user',observation:{source:'system',id:'obs-1'},text:'Internal observation'};
 const outboxNotice={id:'m-outbox',role:'assistant',via:'owner_outbox',text:'Background status notice'};
 const session={id:'trailing-non-user-chat',status:'idle',messages:[latestUser,invisibleObs,outboxNotice]};
 const calls=[];
 const dispatch=async(action,args)=>{
  calls.push({action,args});
  if(action==='conversation.delivery')return {accepted:true,result:{sessionId:args.sessionId,inputId:args.inputId,delivery:'unknown',message:'Uncertain.'}};
  return {accepted:true,result:{delivery:'sending',resent:true}};
 };
 let root;
 await act(async()=>{root=create(React.createElement(MessageDelivery,{message:latestUser,session,delivery:latestUser.delivery,dispatch}))});
 await act(async()=>button(root,'Check delivery').props.onClick());
 const sendAgainBtn=button(root,'Send again');
 assert.ok(sendAgainBtn,'genuinely latest uncertain user message must keep Send again with trailing observation/outbox rows');
 await act(async()=>sendAgainBtn.props.onClick());
 await act(async()=>button(root,'Send this message again').props.onClick());
 assert.ok(calls.some(c=>c.action==='conversation.retry'&&c.args.inputId==='input-latest-user'));
 await act(async()=>root.unmount());
});

test('real useConversationDetail focus window (both with after cursor and at tail with live arrival) hides Send again on uncertain message',async()=>{
 const {useConversationDetail}=await server.ssrLoadModule('/src/conversation-detail.jsx');
 const olderUnknown={id:'m-older',inputId:'input-older',role:'user',text:'Older uncertain in focus slice',delivery:{status:'unknown'}};
 const liveLatest={id:'m-latest',inputId:'input-latest',role:'user',text:'Newer live prompt',delivery:{status:'accepted'}};
 let sourceSession={id:'real-focus-chat',status:'idle',messages:[olderUnknown],messageWindow:{mode:'cursor',hasEarlier:false,before:null},execution:{nodes:[],turns:[],segments:[]},executionWindow:null};
 const originalFetch=globalThis.fetch;
 const retryCalls=[];
 globalThis.fetch=async url=>{
  const parsed=new URL(url,'http://test');
  if(parsed.pathname==='/api/conversation/navigation'){
   // Focused slice initially reaches the tail (after: null)
   return new Response(JSON.stringify({messages:[olderUnknown],before:null,after:null,offset:0,execution:{nodes:[],turns:[],segments:[]}}),{status:200,headers:{'content-type':'application/json'}});
  }
  return new Response(JSON.stringify({items:[],before:null,hasEarlier:false,mode:'cursor'}),{status:200,headers:{'content-type':'application/json'}});
 };
 let detail,root;
 function Probe(){
  detail=useConversationDetail(sourceSession);
  const shown=detail.session.messages.find(m=>m.id==='m-older');
  return shown?React.createElement(MessageDelivery,{message:shown,session:detail.session,delivery:shown.delivery,dispatch:async(a,args)=>{
   if(a==='conversation.delivery')return {accepted:true,result:{sessionId:args.sessionId,inputId:args.inputId,delivery:'unknown',message:'Uncertain.'}};
   retryCalls.push({a,args});return {accepted:true};
  }}):null;
 }
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  await act(async()=>detail.around('m-older'));
  assert.equal(detail.session.messageWindow?.mode,'focus');
  assert.equal(detail.session.hasLaterHistory,false);
  await act(async()=>button(root,'Check delivery').props.onClick());
  assert.ok(button(root,'Send again'),'focus at tail with no later message keeps Send again');
  // Now a newer live user message arrives in sourceSession while focused at the tail!
  sourceSession={...sourceSession,messages:[olderUnknown,liveLatest]};
  await act(async()=>root.update(React.createElement(Probe)));
  assert.equal(detail.session.hasLaterHistory,true,'focused tail slice must reconcile live newer user arrival');
  // Also verify non-null focused after cursor hides Send again immediately.
  let navAfter='m-latest';
  globalThis.fetch=async url=>{
   const parsed=new URL(url,'http://test');
   if(parsed.pathname==='/api/conversation/navigation'){
    return new Response(JSON.stringify({messages:[olderUnknown],before:null,after:navAfter,offset:0,execution:{nodes:[],turns:[],segments:[]}}),{status:200,headers:{'content-type':'application/json'}});
   }
   return new Response(JSON.stringify({items:[],before:null,hasEarlier:false,mode:'cursor'}),{status:200,headers:{'content-type':'application/json'}});
  };
  sourceSession={id:'real-focus-chat',status:'idle',messages:[olderUnknown],messageWindow:{mode:'cursor',hasEarlier:false,before:null},execution:{nodes:[],turns:[],segments:[]},executionWindow:null};
  await act(async()=>root.update(React.createElement(Probe)));
  await act(async()=>detail.around('m-older'));
  assert.equal(detail.session.messageWindow?.after,'m-latest');
  assert.equal(detail.session.hasLaterHistory,true);
  assert.equal(button(root,'Send again'),undefined,'non-null focused after cursor must hide Send again');
  assert.equal(retryCalls.length,0);
 }finally{await act(async()=>root?.unmount());globalThis.fetch=originalFetch}
});

test('real useConversationDetail frozen earlier window reconciles chronological order and preserves native messageWindow identity',async()=>{
 const {useConversationDetail}=await server.ssrLoadModule('/src/conversation-detail.jsx');
 const olderHydrated={id:'m-hydrated-older',inputId:'input-hydrated',role:'user',text:'Older hydrated'};
 const earlierUnknown={id:'m-earlier',inputId:'input-earlier',role:'user',text:'Earlier uncertain',delivery:{status:'unknown'}};
 const newerLiveUser={id:'m-newer-live',inputId:'input-newer-live',role:'user',text:'Newer live user',delivery:{status:'accepted'}};
 let sourceSession={id:'frozen-window-chat',status:'idle',messages:[earlierUnknown],messageWindow:{mode:'cursor',hasEarlier:true,before:'m-earlier'},execution:{nodes:[],turns:[],segments:[]},executionWindow:null};
 const originalFetch=globalThis.fetch;
 globalThis.fetch=async()=>new Response(JSON.stringify({items:[{id:'m-oldest',role:'user',inputId:'input-oldest',text:'Oldest'}],before:null,hasEarlier:false,mode:'cursor'}),{status:200,headers:{'content-type':'application/json'}});
 let detail,root;
 function Probe(){
  detail=useConversationDetail(sourceSession);
  const shown=detail.session.messages.find(m=>m.id==='m-earlier');
  return shown?React.createElement(MessageDelivery,{message:shown,session:detail.session,delivery:shown.delivery,dispatch:async(a,args)=>{
   if(a==='conversation.delivery')return {accepted:true,result:{sessionId:args.sessionId,inputId:args.inputId,delivery:'unknown',message:'Uncertain.'}};
   throw Error('must not retry');
  }}):null;
 }
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  await act(async()=>detail.earlier());
  await act(async()=>button(root,'Check delivery').props.onClick());
  // Adding an OLDER hydrated message before m-earlier in live source must NOT falsely hide Send again!
  sourceSession={...sourceSession,messages:[olderHydrated,earlierUnknown]};
  await act(async()=>root.update(React.createElement(Probe)));
  assert.equal(detail.session.hasLaterHistory,undefined,'older hydrated message must not falsely set hasLaterHistory');
  assert.ok(button(root,'Send again'),'legitimate Send again stays available when only older messages hydrated');
  // Now a NEWER live user message arrives after m-earlier -> must hide Send again!
  sourceSession={...sourceSession,messages:[olderHydrated,earlierUnknown,newerLiveUser]};
  await act(async()=>root.update(React.createElement(Probe)));
  assert.equal(detail.session.hasLaterHistory,true);
  assert.equal(button(root,'Send again'),undefined,'frozen earlier slice must hide Send again once newer user message arrives live');
 }finally{await act(async()=>root?.unmount());globalThis.fetch=originalFetch}
});

test('saved failed and uncertain messages in mixed rooms never offer unsupported conversation.retry',async()=>{
 const calls=[];
 const savedMsg={id:'m-mixed',role:'user',inputId:'inp-mixed',text:'Hello room',delivery:{status:'failed',error:'Native leg failed'}};
 const mixedSession={
  id:'mixed-room',
  status:'idle',
  messages:[savedMsg],
  participants:[
   {id:'local',kind:'native-amplifier',label:'Amplifier',executionSessionId:'exec-1',status:'idle'},
   {id:'soren',kind:'external-acp',label:'Soren',status:'idle'},
  ],
  externalAgent:{label:'Amplifier, Soren',participation:'shared',capabilities:{nativeControls:true},participants:[{id:'soren',label:'Soren'}]},
 };
 const dispatch=async(action,args)=>{
  calls.push({action,args});
  if(action==='conversation.delivery')return {accepted:true,result:{sessionId:args.sessionId,inputId:args.inputId,delivery:'unknown',message:'Local Amplifier delivery unconfirmed.'}};
  throw Error('conversation.retry must never be called in shared/mixed rooms');
 };
 let root;
 try{
  await act(async()=>{root=create(React.createElement(MessageDelivery,{message:savedMsg,session:mixedSession,delivery:savedMsg.delivery,dispatch}))});
  assert.match(text(root.toJSON()),/Local Amplifier delivery failed/);
  assert.doesNotMatch(text(root.toJSON()),/Not sent/);
  assert.equal(button(root,'Retry'),undefined);
  assert.equal(button(root,'Send again'),undefined);
  assert.ok(button(root,'Check delivery'));
  await act(async()=>button(root,'Check delivery').props.onClick());
  assert.equal(calls.length,1);
  assert.equal(calls[0].action,'conversation.delivery');
  assert.equal(button(root,'Send again'),undefined);
  assert.equal(button(root,'Retry'),undefined);
 }finally{await act(async()=>root?.unmount())}
});
