// Side Chat rules, exactly-once transfer and rendered structure. Focus, layout,
// selection geometry and main.jsx wiring are in side-chat-browser.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import * as wire from './side-chat-wire.mjs';

const vite=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const load=path=>vite.ssrLoadModule(path);
const model=await load('/src/side-chat-model.js');
const {createSideChatController}=await load('/src/side-chat-controller.js');
const {SideAskRow,SideChatAnnouncer,SideChatMenu,SideChatNotice,SideChatPanel}=await load('/src/side-chat.jsx');
const {SendTiming}=await load('/src/queued-messages.jsx');
const {AgentCanvas}=await load('/src/shell-panels.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
globalThis.window={matchMedia:()=>({matches:false,addEventListener(){},removeEventListener(){}}),addEventListener(){},removeEventListener(){}};
globalThis.requestAnimationFrame??=fn=>fn();
test.after(()=>vite.close());

const textOf=node=>typeof node==='string'?node:Array.isArray(node)?node.map(textOf).join(''):node?.children?textOf(node.children):'';
const memory=(values=new Map())=>({values,getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)});
const refusal=(code,status=409,message=code)=>Object.assign(Error(message),{code,status,accepted:false});
const hostRefusal=name=>refusal(wire.HOST_ERRORS[name].code,wire.HOST_ERRORS[name].status,wire.HOST_ERRORS[name].error);
const accepted=(commandId,patch)=>wire.receipt(wire.askResult(commandId,patch));
const lost=()=>Object.assign(Error('The connection to Amplifier was interrupted.'),{code:'transport_unavailable',unconfirmed:true});
const deferred=()=>{let resolve,reject;const promise=new Promise((done,fail)=>{resolve=done;reject=fail});return {promise,resolve,reject}};
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
// The digest is asynchronous; it always beats a network reply, not a timer.
const inputKnown=async controller=>{while(!controller.get('main').transfer?.inputId)await tick()};

// A controller with a recording host peer and a fake main composer.
function fixture({storage=memory(),ask,read,handlers={},draft={},ids=['cmd-1','cmd-2','cmd-3']}={}){
 const calls=[],main={sessionId:'main',text:'Why SQLite?',revision:4,epoch:'page-1',hasExtras:false,...draft};
 let cleared=0,next=0;
 const controller=createSideChatController({storage,clientId:'browser-1',uuid:()=>ids[next++]});
 controller.bind({
  dispatch:async(action,args,meta)=>{
   calls.push({action,args,id:meta?.id});
   if(action==='sideChat.ask')return ask?ask(args,meta):accepted(meta.id);
   if(action==='sideChat.read'){if(read)return read(args);throw hostRefusal('missing')}
   return handlers[action]?handlers[action](args):wire.receipt({sessionId:args.sessionId});
  },
  readDraft:()=>({...main}),clearDraft:()=>{cleared++;main.text=''},
 });
 const asks=()=>calls.filter(row=>row.action==='sideChat.ask');
 const fromDraft=(extra={})=>controller.ask({sessionId:'main',text:main.text,source:'draft',revision:main.revision,epoch:main.epoch,...extra});
 return {controller,calls,asks,main,storage,fromDraft,cleared:()=>cleared};
}

test('Side Chat is detected only from sideChat.ask in the action catalog',()=>{
 assert.equal(model.sideChatSupported(undefined),false);
 assert.equal(model.sideChatSupported([]),false);
 assert.equal(model.sideChatSupported([{name:'sideChat.read'},{name:'conversation.send'}]),false);
 assert.equal(model.sideChatSupported([{name:'sideChat.ask'}]),true);
 assert.equal(model.sideChatSupported([{action:'sideChat.ask'}]),true);
});

test('external, worker, internal and side sessions have no side chat; forks do',()=>{
 assert.equal(model.sideChatEligible({id:'a',sessionKind:'root'}),true);
 assert.equal(model.sideChatEligible({id:'a',parentId:'b',forkTranscript:[{}]}),true);
 for(const row of [null,{id:'a',externalAgent:{id:'acp'}},{id:'a',sessionKind:'worker'},{id:'a',sessionKind:'internal'},
  {id:'a',nativeParentId:'p'},{id:'a',sessionPurpose:'side-chat'},{id:'a',sideChat:{sourceSessionId:'m'}}])assert.equal(model.sideChatEligible(row),false,JSON.stringify(row));
});

test('capture facts: omission, moved on, usage and passage handling',()=>{
 assert.equal(model.omissionNotice({included:85,total:312}),'Includes the first message and the latest 84 of 312.');
 assert.equal(model.omissionNotice({included:12,total:12}),'');
 const session={messages:[{id:'a',role:'user',createdAt:10},{id:'b',role:'assistant',createdAt:11}]};
 assert.equal(model.mainMovedOn(session,{throughMessageId:'b',capturedAt:12}),false);
 assert.equal(model.mainMovedOn(session,{throughMessageId:'a',inProgressMessageIds:['b']}),false);
 assert.equal(model.mainMovedOn(session,{throughMessageId:'a',capturedAt:10}),true);
 assert.equal(model.mainMovedOn(session,{throughMessageId:'older',capturedAt:20}),false,'An unknown boundary is not a claim');
 assert.equal(model.usageText(wire.usage(1000,0.0125)),'1,000 tokens \u00b7 $0.0125');
 assert.equal(model.usageText(wire.usage()),'','Unobserved metrics are not claimed');
 assert.equal(model.usageText(null),'');
 assert.equal(model.capturedInProgress(wire.capture()),false);assert.equal(model.capturedInProgress(wire.capture({inProgressMessageIds:['m2']})),true);
 assert.equal(model.modelText(wire.MODEL),'model-a \u00b7 low effort');assert.equal(model.modelText({instance:'i',model:'m'}),'m');

 const first={messageId:'m',sourceDigest:'d',source:'abcdefghij',spans:[{start:0,end:3}],text:'abc'};
 const merged=model.addPassage({text:'question',quote:first},{...first,spans:[{start:2,end:5}],text:'cde'});
 assert.deepEqual(merged.quote.spans,[{start:0,end:5}]);assert.equal(merged.quote.text,'abcde');assert.equal(merged.text,'question');
 const appended=model.addPassage({text:'question',quote:first},{...first,messageId:'other',text:'two\nlines'});
 assert.equal(appended.quote,first,'The first passage is never replaced');
 assert.equal(appended.text,'question\n\n> two\n> lines\n\n');
 assert.deepEqual(model.wireQuote(first),{messageId:'m',sourceDigest:'d',spans:[{start:0,end:3}]});
});

test('the inputId is the host uuid5 of the command, and a live row follows the host busy rule',async()=>{
 // Python: uuid.uuid5(uuid.NAMESPACE_URL,'side-chat:cmd-1')
 assert.equal(await model.sideInputId('cmd-1'),'63aa6f63-d785-5258-a9dd-8e29bb356f9f');
 assert.equal(wire.inputId('cmd-1'),'63aa6f63-d785-5258-a9dd-8e29bb356f9f');
 for(const status of ['starting','working','running','stopping'])assert.equal(model.sideBusy({status}),true,status);
 for(const status of ['idle','stopped','error'])assert.equal(model.sideBusy({status,messages:[wire.question('q','c','Why?')]}),false,status);
 assert.equal(model.sideBusy({status:'idle',messages:[wire.question('q','c','Why?','sending')]}),true);
 assert.equal(model.messageInterrupted(wire.interrupted('a','Partial')),true);
});

test('only a positive refusal is definite; transport and gateway failures are unknown',()=>{
 assert.equal(model.definiteRefusal(refusal('side_chat_busy')),true);
 assert.equal(model.definiteRefusal({beforePost:true}),true);
 assert.equal(model.definiteRefusal(lost()),false);
 assert.equal(model.definiteRefusal({status:500}),false);
 assert.equal(model.definiteRefusal({status:408}),false);
 assert.equal(model.definiteRefusal({status:403,unconfirmed:true}),false);
});

test('the main draft is kept while pending and cleared once after acceptance',async()=>{
 const held=deferred(),f=fixture({ask:()=>held.promise});
 const result=f.fromDraft();
 assert.equal(f.cleared(),0);assert.equal(f.controller.get('main').transfer.status,'sending');
 assert.deepEqual(f.asks()[0],{action:'sideChat.ask',args:{sessionId:'main',text:'Why SQLite?'},id:'cmd-1'});
 await inputKnown(f.controller);assert.equal(f.controller.get('main').transfer.inputId,wire.inputId('cmd-1'),'Known before the reply');
 held.resolve(accepted('cmd-1'));
 assert.equal((await result).status,'accepted');
 assert.equal(f.cleared(),1);assert.equal(f.controller.get('main').transfer,null);assert.equal(f.asks().length,1);
 assert.deepEqual(f.controller.get('main').sent,{inputId:wire.inputId('cmd-1'),text:'Why SQLite?'});
 assert.equal(f.calls.some(row=>row.action==='conversation.send'),false);
});

for(const [label,change] of [
 ['a newer edit',main=>{main.text='Why SQLite? And when?';main.revision++}],
 ['an edit back to the same words',main=>{main.revision+=2}],
 ['a quote or attachment added while pending',main=>{main.hasExtras=true}],
 ['another selected chat',main=>{main.sessionId='other'}],
])test('acceptance keeps the main draft after '+label,async()=>{
 const held=deferred(),f=fixture({ask:()=>held.promise});
 const result=f.fromDraft();change(f.main);
 held.resolve(accepted('cmd-1'));await result;
 assert.equal(f.cleared(),0);assert.match(f.controller.get('main').notice.text,/draft was kept/i);
 assert.match(f.controller.announcement().text,/^Asked on the side/);
});

test('a refusal keeps the draft, explains why and allows a new question',async()=>{
 let count=0;
 const f=fixture({ask:(args,meta)=>{if(!count++)throw hostRefusal('readOnly');return accepted(meta.id)}});
 assert.equal((await f.fromDraft()).status,'refused');
 assert.equal(f.cleared(),0);assert.equal(f.controller.get('main').transfer,null);
 assert.equal(f.controller.get('main').notice.text,wire.HOST_ERRORS.readOnly.error);
 f.controller.clearNotice('main','composer');assert.ok(f.controller.get('main').notice);
 f.controller.clearNotice('main','draft');assert.equal(f.controller.get('main').notice,null,'A main draft edit retires its old result');
 await f.fromDraft();assert.deepEqual(f.asks().map(row=>row.id),['cmd-1','cmd-2']);
});

test('a lost reply is never resent automatically; Check delivery reuses the command and text',async()=>{
 let fail=true;
 const f=fixture({ask:(args,meta)=>{if(fail)throw lost();return accepted(meta.id,{created:false})}});
 assert.equal((await f.fromDraft()).status,'unknown');
 await inputKnown(f.controller);
 assert.equal(f.asks().length,1);assert.equal(f.cleared(),0);assert.equal(f.controller.get('main').transfer.status,'unknown');
 // A second question cannot start, from either composer.
 assert.equal((await f.fromDraft()).status,'blocked');
 assert.equal((await f.controller.ask({sessionId:'main',text:'another'})).status,'blocked');
 assert.equal(f.asks().length,1);
 // A further loss stays unknown with the same command.
 await f.controller.check('main');assert.equal(f.controller.get('main').transfer.commandId,'cmd-1');
 assert.equal(f.controller.get('main').transfer.inputId,wire.inputId('cmd-1'));
 fail=false;await f.controller.check('main');
 assert.deepEqual(f.asks().map(row=>row.id),['cmd-1','cmd-1','cmd-1']);
 assert.deepEqual(f.asks().at(-1).args,f.asks()[0].args);
 assert.equal(f.cleared(),1,'The unchanged draft moves once confirmed');
});

test('a request that outlived its page is unknown and waits for the person',async()=>{
 const storage=memory(),first=fixture({storage,ask:()=>new Promise(()=>{})});
 void first.fromDraft();
 const second=fixture({storage,draft:{epoch:'page-2',revision:0}});
 const record=second.controller.get('main');
 assert.equal(record.transfer.status,'unknown');assert.equal(record.transfer.commandId,'cmd-1');
 await tick();assert.equal(second.asks().length,0,'Nothing is restored and resent');
 await second.controller.check('main');
 assert.equal(second.asks()[0].id,'cmd-1');assert.equal(second.cleared(),1);
});

test('the side composer keeps newer text and its private draft survives reload',async()=>{
 const held=deferred(),storage=memory(),f=fixture({storage,ask:()=>held.promise});
 f.controller.setDraft('main',{text:'first'});
 const result=f.controller.ask({sessionId:'main',text:'first'});
 f.controller.setDraft('main',{text:'first and more'});
 held.resolve(accepted('cmd-1'));await result;
 assert.equal(f.controller.get('main').draft.text,'first and more');assert.equal(f.cleared(),0);
 assert.equal(fixture({storage}).controller.get('main').draft.text,'first and more');
 assert.equal(fixture({storage}).controller.get('other').draft.text,'');
});

test('a recorded but undelivered question keeps the text',async()=>{
 const f=fixture({ask:(args,meta)=>accepted(meta.id,{delivery:'failed'})});
 assert.equal((await f.fromDraft()).status,'refused');
 assert.equal(f.cleared(),0);assert.equal(f.controller.get('main').transfer,null);
 assert.match(f.controller.get('main').notice.text,/saved in Side chat but was not delivered/);
});

// A question row as the host's read page carries it after `delivery`.
const savedQuestion=delivery=>()=>wire.receipt(wire.readResult({messages:[wire.question('q1','cmd-1','Why SQLite?',delivery)]}));

for(const delivery of ['unknown','sending','queued_for_update','held',null])test('an accepted receipt with delivery '+delivery+' keeps the main draft and its recovery record',async()=>{
 const storage=memory(),f=fixture({storage,ask:(args,meta)=>accepted(meta.id,{delivery:delivery??''})});
 assert.equal((await f.fromDraft()).status,'unknown');
 await inputKnown(f.controller);
 assert.equal(f.cleared(),0);assert.equal(f.main.text,'Why SQLite?');
 const {transfer,sent,notice}=f.controller.get('main');
 assert.equal(transfer.status,'unknown');assert.equal(transfer.commandId,'cmd-1');assert.equal(transfer.text,'Why SQLite?');
 assert.equal(sent,null);assert.equal(notice,null);
 assert.match(f.controller.announcement().text,/could not be confirmed/);
 assert.equal(fixture({storage}).controller.get('main').transfer.commandId,'cmd-1','Kept across a reload');
 assert.equal((await f.fromDraft()).status,'blocked');
 await tick();assert.equal(f.asks().length,1,'Never resent automatically');
});

test('Check delivery settles from the saved question, not the replayed first receipt',async()=>{
 let saved='unknown';
 const f=fixture({ask:(args,meta)=>accepted(meta.id,{delivery:'unknown'}),read:()=>savedQuestion(saved)()});
 await f.fromDraft();
 assert.equal((await f.controller.check('main')).status,'unknown');
 assert.equal(f.cleared(),0);assert.equal(f.controller.get('main').transfer.commandId,'cmd-1');
 saved='accepted';
 // A read alone never moves the text: only the person's check does.
 await f.controller.read('main');assert.equal(f.cleared(),0);assert.equal(f.controller.get('main').transfer.status,'unknown');
 assert.equal((await f.controller.check('main')).status,'accepted');
 assert.equal(f.cleared(),1);assert.equal(f.controller.get('main').transfer,null);
 assert.deepEqual(f.asks().map(row=>row.id),['cmd-1','cmd-1','cmd-1'],'Only the same command, only when asked');
});

test('Check delivery reports a saved question that failed, and keeps the side text',async()=>{
 const f=fixture({ask:(args,meta)=>accepted(meta.id,{delivery:'unknown'}),read:savedQuestion('failed')});
 f.controller.setDraft('main',{text:'Why SQLite?'});
 await f.controller.ask({sessionId:'main',text:'Why SQLite?'});
 assert.equal(f.controller.get('main').draft.text,'Why SQLite?');
 assert.equal((await f.controller.check('main')).status,'refused');
 assert.equal(f.controller.get('main').draft.text,'Why SQLite?');assert.equal(f.controller.get('main').transfer,null);
 assert.match(f.controller.get('main').notice.text,/was not delivered/);
});

test('discarding the side chat ends an unconfirmed question and keeps its text',async()=>{
 const storage=memory(),f=fixture({storage,ask:(args,meta)=>accepted(meta.id,{delivery:'unknown'}),
  handlers:{'sideChat.discard':args=>wire.receipt(args.confirmationToken?{sessionId:'main',discarded:true}:wire.discardPreview())}});
 f.controller.setDraft('main',{text:'Why SQLite?'});
 await f.controller.ask({sessionId:'main',text:'Why SQLite?'});
 await f.controller.requestDelete('main','discard');
 assert.equal(f.controller.get('main').transfer.status,'unknown','A preview deletes nothing');
 assert.equal(await f.controller.confirmDelete('main','side-1'),true);
 assert.equal(f.controller.get('main').transfer,null);
 assert.equal(fixture({storage}).controller.get('main').draft.text,'Why SQLite?');
});

test('a partial or incomplete row is never addable, with or without a live row',()=>{
 for(const message of [{partial:true},{partial:true,complete:true},{complete:false},{source:'interrupted-stream'}])
  assert.equal(model.messageAddable(message),false,JSON.stringify(message));
 assert.equal(model.messageAddable({partial:false,complete:true}),true);
 assert.equal(model.messageAddable({}),true);
 const saved=(patch,answering=false)=>({answering,messages:[{id:'a1',role:'assistant',text:'Half',...patch}]});
 const live={messages:[{id:'a1',role:'assistant',text:'Half'}]};
 const merged=(read,row=live)=>model.messageAddable(model.sideMessages(read,row)[0]);
 assert.equal(merged(saved({partial:true,complete:false}),null),false);
 assert.equal(merged(saved({partial:true,complete:false})),false);
 assert.equal(merged(saved({partial:true},true)),false);
 assert.equal(merged(saved({partial:true}),{messages:[{...live.messages[0],partial:false}]}),false);
 assert.equal(merged(saved({complete:false})),false,'Incomplete in a settled read');
 assert.equal(merged(saved({complete:false},true)),false,'A bare live row is not completion evidence');
 assert.equal(merged(saved({complete:false},true),{messages:[{...live.messages[0],complete:true}]}),true,'The live row states completion');
 assert.equal(merged(saved({complete:true})),true,'A newer read states completion');
});

test('an earlier incomplete answer stays ineligible while a later question is answering with a live row',async()=>{
 const rows=[wire.question('q1','c1','First?'),wire.answer('a1','Cut off'),wire.question('q2','c2','Second?')];
 const page=wire.readResult({status:'working',answering:true,messages:rows});
 page.messages[1].complete=false;
 const f=fixture({read:()=>wire.receipt(page)});
 const root=await render(panel(f,stateWith(sideRow({status:'working',messages:rows}))));
 try{
  assert.match(textOf(root.toJSON()),/Cut off/);
  assert.equal(labelled(root,'Stop side answer').length,1,'The later question is answering');
  assert.equal(buttons(root,'Add to main draft').length,0);
 }finally{await act(async()=>root.unmount())}
});

test('the panel offers no Add to main draft for a partial read row',async()=>{
 const messages=[wire.question('q1','c1','Why?'),wire.answer('p1','Half an answer',{partial:true})];
 assert.deepEqual(wire.readResult({messages}).messages.map(row=>[row.partial,row.complete]),[[false,true],[true,false]]);
 for(const row of [null,sideRow({messages:[wire.question('q1','c1','Why?'),wire.answer('p1','Half an answer')]})]){
  const f=fixture({read:read({messages})});
  const root=await render(panel(f,stateWith(row)));
  try{
   assert.match(textOf(root.toJSON()),/Half an answer/);
   assert.equal(buttons(root,'Add to main draft').length,0);
  }finally{await act(async()=>root.unmount())}
 }
});

// A panel whose answer has a selection that cannot be mapped to its source.
async function answerPanel(text,props){
 const f=fixture({read:read({messages:[wire.question('q1','c1','Why?'),wire.answer('a1',text)]})});
 const added=[];
 const element=()=>panel(f,stateWith(null),{onAddToDraft:async args=>{added.push(args);return f.controller.addToDraft(args)},...props});
 let root;await act(async()=>{root=create(element(),{createNodeMock:node=>node.type==='article'?{contains:()=>true,querySelectorAll:()=>[]}:null})});
 return {f,root,added,element,add:()=>act(async()=>{await buttons(root,'Add to main draft')[0].props.onClick()})};
}
const calledAdd=f=>f.calls.filter(call=>call.action==='sideChat.addToDraft');

test('an unmappable selection adds nothing and is never retried as the whole answer',async()=>{
 const view=await answerPanel('A whole answer.');
 const range={startContainer:{},endContainer:{}};
 window.getSelection=()=>({isCollapsed:false,rangeCount:1,getRangeAt:()=>range});
 try{
  await view.add();
  const text=textOf(view.root.toJSON());
  assert.match(text,/Select text within one message\. Select the passage again, or clear the selection and choose Add to main draft for the whole answer\. Nothing was added\./);
  assert.equal(buttons(view.root,'Try again').length,0);
  assert.equal(view.added.length,0);assert.equal(calledAdd(view.f).length,0);
  // Only an explicit new choice adds the whole answer.
  delete window.getSelection;
  await view.add();
  assert.deepEqual(calledAdd(view.f).map(call=>call.args),[{sessionId:'main',messageId:'a1',clientId:'browser-1'}]);
 }finally{delete window.getSelection;await act(async()=>view.root.unmount())}
});

test('an over-long answer is refused locally without Try again',async()=>{
 const view=await answerPanel('y'.repeat(12001));
 try{
  await view.add();
  assert.match(textOf(view.root.toJSON()),/longer than 12,000 characters/);
  assert.equal(buttons(view.root,'Try again').length,0);assert.equal(calledAdd(view.f).length,0);
 }finally{await act(async()=>view.root.unmount())}
});

test('Try again repeats exactly the request the host refused, even after the panel remounts',async()=>{
 const f=fixture({read:read({messages:[wire.question('q1','c1','Why?'),wire.answer('a1','A whole answer.')]}),
  handlers:{'sideChat.addToDraft':()=>{throw hostRefusal('draft')}}});
 const selection={spans:[{start:0,end:1}],sourceDigest:'d'};
 await f.controller.addToDraft({sessionId:'main',messageId:'a1',selection});
 const added=[];
 const root=await render(panel(f,stateWith(null),{onAddToDraft:async args=>{added.push(args);return {ok:true}}}));
 try{
  await act(async()=>buttons(root,'Try again')[0].props.onClick());
  assert.deepEqual(added,[{sessionId:'main',messageId:'a1',selection}]);
 }finally{await act(async()=>root.unmount())}
});

test('Try again follows only a host refusal of the add, never an unconfirmed or unsent one',async()=>{
 // Errors come from the real request(), so they carry exactly what the app sees.
 const {request}=await load('/src/api.js'),fetch=globalThis.fetch;
 const reply=(status,body)=>async()=>new Response(typeof body==='string'?body:JSON.stringify(body),{status});
 const post=(answer,action='sideChat.addToDraft')=>()=>{globalThis.fetch=answer;return request('/api/actions',{method:'POST',body:{action,args:{}}})};
 const refused={accepted:false,code:wire.HOST_ERRORS.draft.code,error:wire.HOST_ERRORS.draft.error};
 let add;
 const f=fixture({read:read({messages:[wire.question('q1','c1','Why?'),wire.answer('a1','A whole answer.')]}),
  handlers:{'sideChat.addToDraft':()=>add()}});
 const root=await render(panel(f,stateWith(null),{onAddToDraft:args=>f.controller.addToDraft(args)}));
 const attempt=async run=>{
  add=run;let result;
  await act(async()=>{result=await f.controller.addToDraft({sessionId:'main',messageId:'a1'})});
  assert.equal(result.ok,false);assert.ok(textOf(root.toJSON()).includes(result.error),result.error);
  return buttons(root,'Try again').length;
 };
 try{
  for(const [label,run] of [
   ['transport',post(async()=>{throw TypeError('fetch failed')})],
   ['5xx refusal',post(reply(500,{accepted:false,error:'Server error.'}))],
   ['gateway page',post(reply(502,'<html>Bad gateway</html>'))],
   ['local, before any request',()=>{throw Error('A reference is already being added.')}],
   ['local, marked before POST',()=>{throw Object.assign(Error('Nothing was sent.'),{accepted:false,beforePost:true})}],
   ['refused draft save, add never posted',post(reply(409,refused),'view.update')],
   ['state read after the add',()=>{globalThis.fetch=reply(403,{error:'State refused.'});return request('/api/state')}],
  ])assert.equal(await attempt(run),0,label);
  assert.equal(await attempt(post(reply(409,refused))),1,'draft_changed');
 }finally{globalThis.fetch=fetch;await act(async()=>root.unmount())}
});

test('add to main draft sends identity and optional selection, and reports conflicts without text',async()=>{
 let conflict=true;
 const f=fixture({handlers:{'sideChat.addToDraft':args=>{if(conflict)throw hostRefusal('draft');return wire.receipt({sessionId:args.sessionId,messageId:args.messageId,clientId:args.clientId,added:true,sent:false,draftRevision:2})}}});
 const result=await f.controller.addToDraft({sessionId:'main',messageId:'a1'});
 assert.equal(result.ok,false);assert.deepEqual(f.controller.get('main').notice,{kind:'add-failed',text:wire.HOST_ERRORS.draft.error,messageId:'a1',retry:{messageId:'a1',selection:undefined}});
 conflict=false;
 const selection={spans:[{start:0,end:2}],sourceDigest:'d'};
 assert.deepEqual(await f.controller.addToDraft({sessionId:'main',messageId:'a1',selection}),{ok:true});
 assert.deepEqual(f.calls.map(row=>[row.action,row.args]),[
  ['sideChat.addToDraft',{sessionId:'main',messageId:'a1',clientId:'browser-1'}],
  ['sideChat.addToDraft',{sessionId:'main',messageId:'a1',clientId:'browser-1',selection}],
 ]);
});

test('discard previews before deleting, and a failed delete is reviewed again, never replayed',async()=>{
 let fail=true;
 const f=fixture({handlers:{'sideChat.discard':args=>{
  if(!args.confirmationToken)return wire.receipt(wire.discardPreview());
  if(fail)throw lost();return wire.receipt({sessionId:'main',discarded:true});
 }}});
 await f.controller.requestDelete('main','new');
 assert.equal(f.controller.get('main').confirm.status,'ready');assert.deepEqual(f.calls[0].args,{sessionId:'main'});
 f.controller.cancelDelete('main');assert.equal(f.controller.get('main').confirm,null);
 await f.controller.requestDelete('main','new');
 assert.equal(await f.controller.confirmDelete('main','side-1'),false);
 assert.equal(f.controller.get('main').confirm.status,'error');
 assert.equal(await f.controller.confirmDelete('main','side-1'),false,'A failed review cannot delete');
 const deletes=()=>f.calls.filter(row=>row.args.confirmationToken).length;
 assert.equal(deletes(),1);
 fail=false;await f.controller.requestDelete('main','new');
 assert.equal(await f.controller.confirmDelete('main','side-1'),true);
 assert.equal(deletes(),2);assert.equal(f.controller.discarded.has('side-1'),true);
 assert.equal(f.controller.get('main').read.missing,true);
});

test('read follows the host pages',async()=>{
 const messages=Array.from({length:230},(_,index)=>wire.answer('a'+index,'Answer '+index));
 const f=fixture({read:args=>wire.receipt(wire.readResult({messages,offset:args.offset||0,limit:args.limit}))});
 await f.controller.read('main');
 assert.deepEqual(f.calls.map(row=>row.args),[{sessionId:'main',limit:100},{sessionId:'main',limit:100,offset:100},{sessionId:'main',limit:100,offset:200}]);
 assert.equal(f.controller.get('main').read.messages.length,230);
});

test('stop reports when nothing was answering',async()=>{
 const f=fixture({handlers:{'sideChat.stop':()=>wire.receipt({sessionId:'main',stopped:false})}});
 await f.controller.stop('main');assert.equal(f.controller.announcement().text,'Nothing was answering on the side.');
});

test('a missing side chat is an empty tab, and concurrent reads collapse',async()=>{
 const held=deferred();let reads=0;
 const f=fixture({read:()=>{reads++;return held.promise}});
 const one=f.controller.read('main'),two=f.controller.read('main');
 assert.equal(reads,1);
 held.resolve(wire.receipt(wire.readResult()));await Promise.all([one,two]);
 assert.equal(reads,2,'A change during a read is read once more');
 const empty=fixture();await empty.controller.read('main');
 assert.equal(empty.controller.get('main').read.missing,true);assert.equal(empty.controller.get('main').readError,'');
});

// Rendered structure.
const mainSession={id:'main',title:'Import fix',sessionKind:'root',status:'working',messages:[{id:'m1',role:'user',text:'Why?',createdAt:10},{id:'m2',role:'assistant',text:'Because.',createdAt:11},{id:'m3',role:'assistant',text:'Later.',createdAt:30}]};
const capture=wire.capture({capturedAt:20,inProgressMessageIds:['m2'],included:85,total:312});
const sideRow=patch=>wire.sideRow({copy:capture,messages:[
 wire.question('q1','c1','Why SQLite?'),wire.answer('a1','No server.'),
 wire.interrupted('a2','Partial'),{id:'ref',role:'user',text:'Hidden copy',hidden:true}],...patch});
const read=patch=>()=>wire.receipt(wire.readResult({copy:capture,...patch}));
const stateWith=row=>({client:{hostInstanceId:'h'},selectedSessionId:'main',view:{},sessions:[mainSession,...(row?[row]:[])]});
async function render(element){let root;await act(async()=>{root=create(element)});return root}
const panel=(f,state,props={})=>React.createElement(SideChatPanel,{controller:f.controller,state,act:async()=>({accepted:true}),session:mainSession,onAddToDraft:async()=>({ok:true}),...props});
const labelled=(root,label)=>root.root.findAll(node=>typeof node.type==='string'&&node.props['aria-label']===label);
const buttons=(root,text)=>root.root.findAll(node=>node.type==='button'&&textOf(node)===text);

test('the panel is private, has no log region and shows an honest copy header',async()=>{
 const f=fixture({read:read()});
 const root=await render(panel(f,stateWith(sideRow())));
 try{
  const section=root.root.findByProps({'data-part':'side-chat'});
  assert.equal(section.props['data-private'],'true');assert.equal(section.props['aria-label'],'Side chat for Import fix');
  assert.equal(root.root.findAll(node=>node.props.role==='log').length,0);
  const list=root.root.findByProps({'aria-label':'Side chat messages'});
  assert.equal(list.props['aria-live'],'off');
  assert.equal(root.root.findAll(node=>node.props['aria-live']==='polite'||node.props['aria-live']==='assertive').length,0,'Only the separate announcer speaks');
  const text=textOf(root.toJSON());
  assert.match(text,/Copied from main chat at /);assert.match(text,/Work was in progress/);assert.match(text,/No tools/);
  assert.match(text,/Includes the first message and the latest 84 of 312\./);assert.match(text,/Main chat moved on\./);
  assert.match(text,/model-a \u00b7 low effort/);assert.equal(text.includes('was edited after this copy'),false);
  assert.equal(text.includes('Hidden copy'),false);
  assert.equal(buttons(root,'Add to main draft').length,1,'Only completed answers can be added');
  assert.match(text,/Interrupted\. Nothing was sent again\./);assert.match(text,/\[Interrupted response\]/);
  assert.equal(labelled(root,'Ask about this chat').length,1);assert.equal(labelled(root,'Send to side chat').length,1);
  assert.equal(labelled(root,'Ask on the side').length,0);
  assert.equal(labelled(root,'Stop side answer').length,0);
  assert.equal(f.asks().length,0,'Showing the tab starts no work');
 }finally{await act(async()=>root.unmount())}
});

test('while answering, Stop appears, a second question is refused and streaming is not announced',async()=>{
 const f=fixture({read:read({status:'working',answering:true})});
 f.controller.setDraft('main',{text:'second question'});
 const row=sideRow({status:'working',streaming:'Token stream',streamingId:'s1'});
 const root=await render(React.createElement(React.Fragment,null,React.createElement(SideChatAnnouncer,{controller:f.controller}),panel(f,stateWith(row))));
 try{
  assert.match(textOf(root.toJSON()),/Token stream/);
  assert.equal(labelled(root,'Send to side chat')[0].props.disabled,true);
  assert.equal(labelled(root,'Stop side answer').length,1);
  const status=()=>textOf(root.root.findByProps({'data-part':'side-chat-status'}));
  assert.equal(status(),'');
  await act(async()=>root.root.findByType('form').props.onSubmit({preventDefault(){}}));
  assert.equal(f.asks().length,0);assert.equal(status(),'Wait for this answer to finish. One question at a time.');
  await act(async()=>labelled(root,'Stop side answer')[0].props.onClick());
  assert.deepEqual(f.calls.filter(call=>call.action==='sideChat.stop').map(call=>call.args),[{sessionId:'main'}]);
  assert.equal(status(),'Side answer stop requested.');
 }finally{await act(async()=>root.unmount())}
});

test('start and finish are announced once, without the answer text',async()=>{
 const f=fixture({read:read()});
 const view=row=>React.createElement(React.Fragment,null,React.createElement(SideChatAnnouncer,{controller:f.controller}),panel(f,stateWith(row)));
 const status=root=>textOf(root.root.findByProps({'data-part':'side-chat-status'}));
 const root=await render(view(sideRow({messages:[wire.question('q1','c1','Why?')]})));
 try{
  await act(async()=>root.update(view(sideRow({status:'working',streaming:'Secret tokens',streamingId:'s1',messages:[wire.question('q1','c1','Why?')]}))));
  assert.equal(status(root),'Answering on the side.');
  await act(async()=>root.update(view(sideRow({messages:[wire.question('q1','c1','Why?'),wire.answer('a1','Secret answer')]}))));
  assert.equal(status(root),'The side answer finished.');
 }finally{await act(async()=>root.unmount())}
});

test('New side chat from the moved-on notice confirms before deleting, and Escape cancels only the question',async()=>{
 const f=fixture({read:read(),handlers:{'sideChat.discard':args=>wire.receipt(args.confirmationToken?{sessionId:'main',discarded:true}:wire.discardPreview({token:'token'}))}});
 const root=await render(panel(f,stateWith(sideRow())));
 try{
  await act(async()=>buttons(root,'New side chat')[0].props.onClick());
  const dialog=()=>root.root.findAllByProps({role:'alertdialog'});
  assert.equal(dialog().length,1);assert.match(textOf(dialog()[0]),/Permanently delete this side chat and its history\. The main chat and all files remain\./);
  assert.equal(textOf(dialog()[0]).includes('still answering'),false);
  await act(async()=>root.root.findByProps({'data-part':'side-chat'}).props.onKeyDown({key:'Escape',preventDefault(){},stopPropagation(){}}));
  assert.equal(dialog().length,0);assert.equal(f.calls.filter(call=>call.args.confirmationToken).length,0);
  await act(async()=>buttons(root,'New side chat')[0].props.onClick());
  await act(async()=>buttons(root,'Delete and start new')[0].props.onClick());
  assert.equal(f.calls.filter(call=>call.args.confirmationToken==='token').length,1);
  assert.equal(dialog().length,0);
 }finally{await act(async()=>root.unmount())}
});

test('an unsupported host says so and reads nothing',async()=>{
 const f=fixture(),root=await render(panel(f,stateWith(null),{available:false}));
 try{
  assert.match(textOf(root.toJSON()),/Side Chat is not available on this host\./);
  assert.equal(labelled(root,'Send to side chat')[0].props.disabled,true);assert.equal(f.calls.length,0);
 }finally{await act(async()=>root.unmount())}
});

test('an unconfirmed question offers Check delivery beside the composer',async()=>{
 const f=fixture({ask:()=>{throw lost()}});await f.fromDraft();
 const root=await render(React.createElement(SideChatNotice,{controller:f.controller,sessionId:'main'}));
 try{
  assert.equal(buttons(root,'Check delivery').length,1);
  await act(async()=>buttons(root,'Check delivery')[0].props.onClick());
  assert.deepEqual(f.asks().map(row=>row.id),['cmd-1','cmd-1']);
 }finally{await act(async()=>root.unmount())}
});

test('discarding while the side answers says so with the host description',async()=>{
 const f=fixture({read:read({status:'working',answering:true}),handlers:{'sideChat.discard':()=>wire.receipt(wire.discardPreview({answering:true}))}});
 const root=await render(panel(f,stateWith(sideRow({status:'working'}))));
 try{
  await act(async()=>f.controller.requestDelete('main','discard'));
  const text=textOf(root.root.findByProps({role:'alertdialog'}));
  assert.match(text,/The side chat is still answering\./);assert.match(text,/Its answer will stop\./);
 }finally{await act(async()=>root.unmount())}
});

test('a pending question yields to the host copy, even before the reply, and never vanishes between them',async()=>{
 const held=deferred(),f=fixture({ask:()=>held.promise,read:()=>new Promise(()=>{})});
 const view=row=>panel(f,stateWith(row));
 const root=await render(view(null));
 const questions=()=>root.root.findAll(node=>node.type==='article'&&node.props['data-role']==='user').map(textOf);
 try{
  let result;await act(async()=>{result=f.controller.ask({sessionId:'main',text:'Why SQLite?'});await inputKnown(f.controller)});
  assert.deepEqual(questions(),['You Sending\u2026Why SQLite?']);
  // The host publishes the question (with its quoted passage) before replying.
  const saved=wire.question('q1','cmd-1','Passage from the main chat, by me:\n> x\n\nWhy SQLite?','sending');
  await act(async()=>root.update(view(sideRow({status:'working',messages:[saved]}))));
  assert.equal(questions().length,1);assert.match(questions()[0],/Sending/);assert.match(questions()[0],/Passage from the main chat/);
  await act(async()=>{held.resolve(accepted('cmd-1'));await result});
  assert.equal(questions().length,1);
  // An accepted question stays visible while no frame carries it yet.
  await act(async()=>root.update(view(null)));
  assert.deepEqual(questions(),['You Why SQLite?']);
 }finally{await act(async()=>root.unmount())}
});

test('without a state row the read page supplies completion, delivery, edits and interruption',async()=>{
 const messages=[wire.question('q1','c1','First?'),wire.answer('a1','Done.'),wire.question('q2','c2','Second?','failed')];
 const f=fixture({read:read({messages,mainEdited:true,used:wire.usage(1000),error:null})});
 const root=await render(panel(f,stateWith(null)));
 try{
  const text=textOf(root.toJSON());
  assert.match(text,/The main chat was edited after this copy\./);assert.match(text,/The answer was interrupted\. Nothing was sent again\./);
  assert.match(text,/You Not delivered/);assert.match(text,/model-a \u00b7 low effort/);
  assert.equal(buttons(root,'Add to main draft').length,1);
  await act(async()=>f.controller.read('main'));
 }finally{await act(async()=>root.unmount())}
 const busy=fixture({read:read({status:'working',answering:true,preparing:true,messages:[wire.question('q1','c1','Why?'),wire.answer('a1','Half')]})});
 const answering=await render(panel(busy,stateWith(null)));
 try{
  assert.match(textOf(answering.toJSON()),/Preparing\u2026/);assert.equal(buttons(answering,'Add to main draft').length,0,'Incomplete per the host');
 }finally{await act(async()=>answering.unmount())}
});

// Entry point: the Send menu.
const timing=sideAsk=>React.createElement(SendTiming,{disabled:false,onSend(){},sideAsk});
test('the Send menu is unchanged without Side Chat',async()=>{
 const root=await render(timing(null));
 try{
  assert.equal(root.root.findByType('summary').props['aria-label'],'Choose when to send');
  assert.deepEqual(root.root.findAllByType('button').map(textOf),['Send now','Send after this turn']);
 }finally{await act(async()=>root.unmount())}
});

test('the Send menu offers Ask on the side, explains why it is disabled and says when it continues',async()=>{
 const f=fixture();let asked=0;
 const row=(state,blocked)=>({close})=>React.createElement(SideAskRow,{controller:f.controller,state,sessionId:'main',blocked,onAsk:()=>{close();asked++}});
 const root=await render(timing(row(stateWith(null),model.TEXT_ONLY)));
 try{
  assert.equal(root.root.findByType('summary').props['aria-label'],'Send options');
  const button=()=>labelled(root,'Ask on the side')[0];
  assert.equal(button().props.disabled,true);
  assert.equal(textOf(root.root.findByProps({id:button().props['aria-describedby']})),'Side chat supports text only. Your quotes and attachments stay here.');
  await act(async()=>root.update(timing(row(stateWith(null),''))));
  assert.equal(button().props.disabled,false);assert.match(textOf(button()),/The main chat keeps going/);
  await act(async()=>button().props.onClick());assert.equal(asked,1);
  await act(async()=>root.update(timing(row(stateWith(sideRow()),''))));
  assert.match(textOf(button()),/Continues side chat · copied /);
  await act(async()=>root.update(timing(row(stateWith(sideRow({status:'working'})),''))));
  assert.equal(button().props.disabled,true);assert.match(textOf(button()),/One question at a time/);
  // A read from a closed tab may be old: it never blocks; the host decides.
  await act(async()=>root.update(timing(row(stateWith(null),''))));
  await act(async()=>{f.controller.bind({dispatch:async()=>wire.receipt(wire.readResult({status:'working',answering:true}))});await f.controller.read('main')});
  assert.equal(button().props.disabled,false);assert.match(textOf(button()),/Continues side chat/);
 }finally{await act(async()=>root.unmount())}
});

// Entry point: Canvas + and the injected Canvas view.
const canvasState=(canvas,artifacts)=>({selectedSessionId:'main',selectedWorkspaceId:'ws',workspaces:[{id:'ws',path:'/w',name:'w'}],
 sessions:[mainSession],view:{canvasDraft:{}},canvas,canvasArtifacts:artifacts,
 canvasWorkspace:{views:[{viewId:'primary',resourceId:canvas.id,resourceRevision:'1',generation:1,renderer:'builtin.canvas.'+canvas.kind,choices:[],available:true,versions:[{version:1}],latestVersion:1,view:{}}]}});
const row=(id,kind,title)=>({id,kind,title,sessionId:'main',workspaceId:'ws',tabOpen:true});
const markdown=canvasState({open:true,id:'doc',kind:'markdown',title:'a.md',content:'# a',sessionId:'main',workspaceId:'ws',view:{}},[row('doc','markdown','a.md')]);
const sideCanvas=canvasState({open:true,id:'side-tab',kind:'side-chat',title:'Side chat',sessionId:'main',workspaceId:'ws',view:{}},[row('side-tab','side-chat','Side chat')]);

// The minimal document the Canvas header popovers need outside a browser.
async function withDocument(run){
 globalThis.document={addEventListener(){},removeEventListener(){},getElementById:()=>null,body:{querySelector:()=>null},activeElement:null};
 try{await run()}finally{delete globalThis.document}
}

test('Canvas + is named Add to Canvas and offers Side Chat only when provided',()=>withDocument(async()=>{
 const actions=[],opened=[];
 const view=sideChat=>React.createElement(AgentCanvas,{state:markdown,act:async(...args)=>{actions.push(args);return {accepted:true}},sideChat});
 const root=await render(view(null));
 const plus=()=>labelled(root,'Add to Canvas').find(node=>node.type==='button');
 const items=()=>root.root.findAll(node=>node.type==='button'&&node.props.role==='menuitem').map(textOf);
 try{
  await act(async()=>plus().props.onClick());
  assert.equal(items().length,2);assert.equal(items().some(text=>text.includes('Ask on the side')),false);
  await act(async()=>root.update(view({open:from=>opened.push(from),surface:null,menu:null})));
  const ask=root.root.find(node=>node.type==='button'&&node.props['aria-label']==='Ask on the side');
  await act(async()=>ask.props.onClick());
  assert.equal(opened.length,1);assert.deepEqual(actions.map(args=>args[0]).filter(name=>!name.startsWith('canvas.views.')),[],'Opening from the menu starts no work by itself');
 }finally{await act(async()=>root.unmount())}
}));

test('the Side Chat tab renders the injected surface without document controls',()=>withDocument(async()=>{
 const f=fixture();
 const sideChat={open(){},surface:React.createElement('p',{'data-part':'injected'},'Injected side chat'),
  menu:close=>React.createElement(SideChatMenu,{controller:f.controller,state:stateWith(sideRow()),sessionId:'main',close})};
 f.controller.bind({dispatch:async()=>wire.receipt(wire.readResult({used:wire.usage(1000)}))});await f.controller.read('main');
 const root=await render(React.createElement(AgentCanvas,{state:sideCanvas,act:async()=>({accepted:true}),sideChat}));
 try{
  assert.equal(root.root.findAllByProps({'data-part':'injected'}).length,1);
  for(const label of ['Reload canvas preview','Copy canvas content','Download canvas source','View source'])assert.equal(labelled(root,label).length,0,label);
  await act(async()=>labelled(root,'More canvas options').find(node=>node.type==='button').props.onClick());
  const items=root.root.findAll(node=>node.type==='button'&&node.props.role==='menuitem').map(textOf);
  assert.ok(items.some(text=>text.startsWith('New side chat')));assert.ok(items.includes('Discard side chat'));
  assert.equal(items.some(text=>text.includes('Document details')),false);
  assert.match(textOf(root.root.findByProps({'data-part':'side-chat-usage'})),/Side usage: 1,000 tokens\. Not part of main chat usage\./);
 }finally{await act(async()=>root.unmount())}
}));
