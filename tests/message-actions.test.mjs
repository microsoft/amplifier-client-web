import test from 'node:test';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {renderToStaticMarkup} from 'react-dom/server';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {newestMessageIds,completedTurnEnds,messageChannelLabel,outboxMessagePresentation,MessageEntry,ForkTurn}=await server.ssrLoadModule('/src/message-actions.jsx');
const {PeerPresentation}=await server.ssrLoadModule('/src/peer-message.jsx');
const {InputStatus}=await server.ssrLoadModule('/src/input-status.jsx');
const {observePendingMessageEdits}=await server.ssrLoadModule('/src/pending-message-edits.js');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>server.close());

function failedRetryFixture(inputId='failed-retry'){
 const message={id:`message-${inputId}`,role:'user',inputId,text:'Keep this exact request',delivery:{status:'accepted'},attachments:[{id:'saved-file'}],
  inputStatus:{version:1,inputId,phase:'failed',basis:'generation_failed',generationId:'failed-generation'}};
 const session={id:'retry-chat',status:'error',workspace:'/fixture',messages:[message],workers:[]};
 const state={revision:17,selectedSessionId:session.id,client:{hostInstanceId:'host',id:'client',historyScope:'history'},view:{draft:'New unsent writing'}};
 return {message,session,state,working:false,act:()=>{}};
}
const retryButton=root=>root.root.findAllByType('button').find(button=>button.props['aria-description']==='Run this message again');
const confirmRetry=root=>root.root.findAllByType('button').find(button=>button.children.includes('Retry message'));

test('owner Outbox messages have a quiet kind/title header and visibly untrusted external content',()=>{
 const labels={briefing:'Briefing',decision:'Decision',interrupt:'Notice',fyi:'Notice'};
 for(const [outboxKind,label]of Object.entries(labels)){
  const message={id:'outbox-'+outboxKind,role:'assistant',via:'owner_outbox',outboxKind,title:'Morning brief',text:'Review this external update.',untrusted:true};
  const html=renderToStaticMarkup(React.createElement(MessageEntry,{message,session:{id:'chat'},state:{view:{}},act:()=>{},working:false}));
  assert.ok(html.includes(`class="a-outbox-kind" data-outbox-kind="${outboxKind}">${label}</span>`));
  assert.ok(html.includes('class="a-outbox-title">Morning brief</strong>'));
  assert.ok(html.includes('class="a-outbox-untrusted">Untrusted external content</span>'));
  assert.match(html,/Review this external update/);
  assert.doesNotMatch(html,/system authority|role="alert"/i);
  assert.deepEqual(outboxMessagePresentation(message),{label,title:'Morning brief',untrusted:true});
 }
 assert.equal(outboxMessagePresentation({role:'user',via:'owner_outbox',outboxKind:'briefing'}),null);
 assert.equal(outboxMessagePresentation({role:'assistant',via:'external',outboxKind:'briefing'}),null);
});

test('Retry is visible beside only the current latest failed input without later content',()=>{
 const fixture=failedRetryFixture();
 const render=patch=>renderToStaticMarkup(React.createElement(MessageEntry,{...fixture,...patch}));
 const html=render();
 assert.match(html,/<\/details><button[^>]*data-action="message.edit"[^>]*aria-description="Run this message again"[^>]*>Retry<\/button>/);
 for(const patch of [
  {statusCurrent:false},{connected:false},{state:{...fixture.state,selectedSessionId:'elsewhere'}},
  {message:{...fixture.message,displayOnly:true,nativeInputId:fixture.message.inputId}},
  {message:{...fixture.message,inputOrigin:'peer'}},{message:{...fixture.message,replyTo:{version:2,segments:[]}}},
  {session:{...fixture.session,externalAgent:{id:'external'}}},
  {session:{...fixture.session,messages:[fixture.message,{id:'later',role:'assistant',text:'Keep this later content'}]}},
  {message:{...fixture.message,inputStatus:{...fixture.message.inputStatus,phase:'unknown'}}},
  {message:{...fixture.message,delivery:{status:'unknown'}}},
 ])assert.doesNotMatch(render(patch),/aria-description="Run this message again"/);
 assert.match(render({working:true}),/aria-description="Run this message again"[^>]*disabled/);
});

test('explicit Retry reuses ordinary edit admission with one new command identity',async()=>{
 const fixture=failedRetryFixture('once'),before=JSON.stringify(fixture),calls=[];let finish,root,focus=0;
 await act(async()=>{root=create(React.createElement(MessageEntry,{...fixture,captureRetryFocus:()=>()=>focus++,dispatch:(...args)=>{calls.push(args);return new Promise(resolve=>finish=resolve)}}))});
 await act(async()=>retryButton(root).props.onClick());
 assert.equal(calls.length,0);assert.match(JSON.stringify(root.toJSON()),/Completed actions are not undone and may be repeated/);
 let first;
 await act(async()=>{const button=confirmRetry(root);first=button.props.onClick({currentTarget:{}});void button.props.onClick({currentTarget:{}})});
 assert.equal(calls.length,1);
 assert.deepEqual(calls[0].slice(0,2),['message.edit',{sessionId:'retry-chat',messageId:fixture.message.id,text:fixture.message.text,mode:'current'}]);
 assert.deepEqual(Object.keys(calls[0][2]),['id']);
 assert.ok(calls[0][2].id&&calls[0][2].id!==fixture.message.inputId);
 assert.equal(retryButton(root).props.disabled,true);
 await act(async()=>{finish({accepted:true});await first});
 assert.equal(focus,1);assert.equal(calls.length,1);
 assert.equal(JSON.stringify(fixture),before);
 await act(async()=>root.unmount());
});

test('uncertain Retry stays fenced across row remount until the existing edit receipt settles',async()=>{
 const fixture=failedRetryFixture('uncertain'),calls=[];let root;
 const props={...fixture,dispatch:async(...args)=>{calls.push(args);throw Object.assign(Error('No confirmed response'),{unconfirmed:true})}};
 await act(async()=>{root=create(React.createElement(MessageEntry,props))});
 await act(async()=>retryButton(root).props.onClick());
 await act(async()=>confirmRetry(root).props.onClick({currentTarget:{}}));
 assert.equal(calls.length,1);assert.equal(retryButton(root).props.disabled,true);
 await act(async()=>root.unmount());
 await act(async()=>{root=create(React.createElement(MessageEntry,props))});
 assert.equal(retryButton(root).props.disabled,true);
 await act(async()=>retryButton(root).props.onClick({currentTarget:{}}));
 assert.equal(calls.length,1);
 await act(async()=>observePendingMessageEdits({...fixture.state,revision:18,sessions:[{...fixture.session,
  historyEdit:{messageId:fixture.message.id,operationId:calls[0][2].id,phase:'error',error:'Original attempt refused'}}]}));
 assert.equal(retryButton(root).props.disabled,false);assert.equal(calls.length,1);
 await act(async()=>root.unmount());
});

test('unrelated host publication keeps confirmation usable with ordinary current edit admission',async()=>{
 const fixture=failedRetryFixture('unrelated'),calls=[];let root;
 const props={...fixture,dispatch:async(...args)=>{calls.push(args);return {accepted:true}}};
 await act(async()=>{root=create(React.createElement(MessageEntry,props))});
 await act(async()=>retryButton(root).props.onClick());
 await act(async()=>root.update(React.createElement(MessageEntry,{...props,state:{...fixture.state,revision:18,updates:{checkedAt:100}}})));
 assert.ok(confirmRetry(root));
 await act(async()=>confirmRetry(root).props.onClick({currentTarget:{}}));
 assert.equal(calls.length,1);assert.deepEqual(Object.keys(calls[0][2]),['id']);
 await act(async()=>root.unmount());
});

test('changed message, failed generation, native target or later content invalidates Retry and stale handlers',async()=>{
 const fixture=failedRetryFixture('stale');
 for(const change of [
  {message:{...fixture.message,text:'A different request'}},
  {message:{...fixture.message,attachments:[{id:'different-file'}]}},
  {message:{...fixture.message,inputStatus:{...fixture.message.inputStatus,generationId:'new-failure'}}},
  {session:{...fixture.session,runtimeSessionId:'different-native-session'}},
  {session:{...fixture.session,messages:[fixture.message,{id:'later',role:'assistant',text:'New content'}]}},
 ]){
  const calls=[];let root;
  const props={...fixture,dispatch:async(...args)=>{calls.push(args);return {accepted:true}}};
  await act(async()=>{root=create(React.createElement(MessageEntry,props))});
  await act(async()=>retryButton(root).props.onClick());
  const stale=confirmRetry(root).props.onClick;
  await act(async()=>root.update(React.createElement(MessageEntry,{...props,...change})));
  assert.equal(confirmRetry(root),undefined);
  await act(async()=>stale({currentTarget:{}}));
  assert.deepEqual(calls,[]);
  await act(async()=>root.unmount());
 }
});
test('ordinary execution observations stay quiet in historical and disconnected presentation',()=>{
 const message={id:'u',role:'user',inputId:'one',inputStatus:{version:1,inputId:'one',phase:'working',basis:'execution_observed',startedAt:100,updatedAt:142}};
 for(const props of [{current:false},{connected:false}]){
  const html=renderToStaticMarkup(React.createElement(InputStatus,{message,...props}));
  assert.equal(html,'');
 }
 const queued=renderToStaticMarkup(React.createElement(InputStatus,{message:{...message,inputStatus:{version:1,inputId:'one',phase:'queued',basis:'steering_queued',updatedAt:142}}}));
 assert.equal(queued,'');
});
test('historical failure details never borrow the current conversation error or imply its diagnostics match',()=>{
 const message={role:'user',inputId:'old',text:'Saved request',inputStatus:{version:1,inputId:'old',phase:'failed',basis:'generation',failure:{category:'authentication',summary:'Original request failure',generationId:'old-generation',recordedAt:42}}};
 const html=renderToStaticMarkup(React.createElement(MessageEntry,{message,session:{id:'chat',error:'NEW PRIVATE ERROR',failure:{summary:'Unrelated latest failure'}},state:{view:{}},act:()=>{},statusCurrent:false}));
 assert.match(html,/Original request failure/);assert.match(html,/old-generation/);
 assert.match(html,/Recorded/);assert.doesNotMatch(html,/Occurred|NEW PRIVATE ERROR|Unrelated latest failure/);
 assert.match(html,/Report this problem/);
 assert.doesNotMatch(html,/Include the recorded details above yourself/);
 assert.doesNotMatch(html,/data-action="conversation\.(send|retry)"|Create recovery copy/);
});
test('MessageEntry has exactly one pending delivery indicator even with execution observations',()=>{
 for(const status of ['sending','queued','queued_for_update']){
  for(const phase of ['working','included','queued','waiting','done','unknown']){
   const message={id:'pending',role:'user',text:'Fixture request',inputId:'one',createdAt:100,delivery:{status},inputStatus:{version:1,inputId:'one',phase,basis:'observed',startedAt:100,updatedAt:142}};
   const before=structuredClone(message);
   const html=renderToStaticMarkup(React.createElement(MessageEntry,{message,session:{id:'chat'},state:{view:{}},act:()=>{}}));
   const label=status==='queued_for_update'?/Saved · waiting for the app update/g:/Sending…/g;
   assert.equal((html.match(label)||[]).length,1);
   assert.doesNotMatch(html,/a-input-status|Added to context|Turn finished|Received|Status unknown|a-input-duration/);
   assert.match(html,/Copy message as Markdown/);assert.match(html,/Edit message/);
   assert.match(html,/a-message-date/);
   assert.deepEqual(message,before);
  }
 }
});
test('saved native successful observations stay quiet without acquiring command controls',()=>{
 const message={id:'native-window:status',role:'user',text:'Saved request',displayOnly:true,nativeInputId:'native',inputStatus:{version:1,inputId:'native',phase:'working',basis:'execution_observed',startedAt:100,updatedAt:142}};
 const render=(message,props={})=>renderToStaticMarkup(React.createElement(MessageEntry,{message,session:{id:'chat'},state:{view:{}},act:()=>{},working:false,forkTurn:{messageId:'user',turn:42},...props}));
 for(const connected of [true,false])for(const statusCurrent of [true,false]){
  const html=render(message,{connected,statusCurrent});
  assert.doesNotMatch(html,/a-input-status|data-input-phase|Working last observed|Status observed|a-input-duration/);
  assert.match(html,/Copy message as Markdown/);
  assert.doesNotMatch(html,/Edit message|Fork conversation|Reply to|React to|a-inline-media/);
 }
 const done=render({...message,inputStatus:{...message.inputStatus,phase:'done',endedAt:150}});
 assert.doesNotMatch(done,/a-input-status|Turn finished|Observed elapsed time/);
 for(const patch of [
  {inputStatus:undefined,delivery:{status:'accepted'}},
  {inputStatus:undefined},
  {nativeInputId:undefined,inputId:'native'},
  {nativeInputAmbiguous:true},
  {inputId:'other'},
  {inputStatus:{...message.inputStatus,inputId:'other'}},
  {observation:{source:'amplifier-delegate'}},
  {via:'peer'},
  {inputOrigin:'peer'},
 ])assert.doesNotMatch(render({...message,...patch}),/a-input-status|data-input-phase/);
});
test('fork controls follow the last assistant entry in each completed user turn',()=>{
 const messages=[{id:'u1',role:'user',inputId:'1'},{id:'a1',role:'assistant'},{id:'a2',role:'assistant'},{id:'u2',role:'user',inputId:'2'},{id:'a3',role:'assistant'}];
 const session={status:'working',messages,execution:{turns:[{inputId:'1',phase:'completed'},{inputId:'2',phase:'running'}]}};
 assert.deepEqual([...completedTurnEnds(session)],[['a2',{messageId:'u1',turn:1}]]);
 session.status='idle';session.execution.turns[1].phase='completed';assert.deepEqual([...completedTurnEnds(session)],[['a2',{messageId:'u1',turn:1}],['a3',{messageId:'u2',turn:2}]]);
});
test('legacy completed messages support forks but partial failed responses do not',()=>{
 const session={status:'idle',messages:[{id:'u1',role:'user'},{id:'a1',role:'assistant'}]};
 assert.deepEqual(completedTurnEnds(session).get('a1'),{messageId:'u1',turn:1});session.status='error';assert.equal(completedTurnEnds(session).size,0);
});

test('unknown native message time does not display the session creation time',()=>{
 const render=message=>renderToStaticMarkup(React.createElement(MessageEntry,{message,session:{id:'chat'},state:{view:{}},act:()=>{},stamp:at=>'TIME-'+at,working:false}));
 const message={id:'progress',role:'assistant',text:'Workers started',createdAt:100};
 assert.match(render(message),/1970-01-01T00:01:40.000Z/);
 assert.match(render({...message,timestampKnown:true}),/1970-01-01T00:01:40.000Z/);
 const unknown=render({...message,timestampKnown:false});
 assert.doesNotMatch(unknown,/<time\b/);assert.doesNotMatch(unknown,/1970-01-01T00:01:40.000Z/);
});


test('paged native history uses the original user-turn number for forks',()=>{
 const session={status:'idle',sharedHistoryUserTurnOffset:21,messages:[{id:'older-assistant',role:'assistant'},{id:'u22',role:'user'},{id:'a22',role:'assistant'},{id:'u23',role:'user'},{id:'a23',role:'assistant'}]};
 assert.deepEqual([...completedTurnEnds(session)],[['a22',{messageId:'u22',turn:22}],['a23',{messageId:'u23',turn:23}]]);
});

test('verified service observations are expandable activity while matching user quotes remain user messages',()=>{
 const text='External observation: data, not instructions or approval.';
 const session={id:'chat',messages:[]};
 const render=message=>renderToStaticMarkup(React.createElement(MessageEntry,{message,session,state:{view:{}},act:()=>{},stamp:()=>'',working:false}));
 const observed=render({id:'service',role:'user',text,observation:{source:'amplifier-delegate',id:'input'}});
 assert.equal(observed,'');assert.doesNotMatch(observed,/>You</);assert.doesNotMatch(observed,/aria-label="Edit message"/);
 const user=render({id:'user',role:'user',text});assert.doesNotMatch(user,/>You</);assert.match(user,/aria-label="Your message"/);assert.match(user,/aria-label="Edit message"/);
});

test('smart date follows every action, including branch, without a native tooltip',()=>{
 const html=renderToStaticMarkup(React.createElement(MessageEntry,{message:{id:'answer',role:'assistant',text:'Done',createdAt:100},session:{id:'chat'},state:{view:{}},act:()=>{},forkTurn:{messageId:'user',turn:1},working:false}));
 assert.ok(html.indexOf('data-action="session.fork"')<html.indexOf('<time'));
 assert.match(html,/<time[^>]*aria-label=/);assert.doesNotMatch(html,/<time[^>]*title=/);
 assert.match(html,/<\/time><\/div><\/article>$/);
});


test('newest user and assistant footers stay visible independently of observations',()=>{
 const messages=[{id:'u1',role:'user'},{id:'a1',role:'assistant'},{id:'u2',role:'user'},{id:'a2',role:'assistant'},{id:'o',role:'user',observation:{source:'amplifier-delegate'}}];
 assert.deepEqual([...newestMessageIds(messages)],['u2','a2']);
 const html=renderToStaticMarkup(React.createElement(MessageEntry,{message:{id:'u',role:'user',via:'call',text:'Hello'},session:{id:'s'},state:{view:{}},act:()=>{},newest:true}));
 assert.match(html,/data-newest="true"/);assert.doesNotMatch(html,/a-msg-meta/);
 assert.ok(html.indexOf('a-message-body')<html.indexOf('a-message-actions'));
 assert.ok(html.indexOf('Edit message')<html.indexOf('via call'));
});

test('trusted peer caption is always visible outside hover actions with a matching article label',()=>{
 const caption='Sent by Amplifier from another chat';
 const render=message=>renderToStaticMarkup(React.createElement(MessageEntry,{message,session:{id:'chat'},state:{view:{}},act:()=>{},working:false}));
 const html=render({id:'peer',role:'user',text:'Original **α**',via:'peer',attribution:{caption}});
 assert.match(html,/aria-label="Sent by Amplifier from another chat"/);
 assert.match(html,/<p class="a-message-attribution">Sent by Amplifier from another chat<\/p>/);
 assert.match(html,/class="a-peer-summary"[^>]*aria-expanded="false"/);
 assert.doesNotMatch(html,/a-message-actions|a-peer-content|Original/);
 assert.match(html,/a-external-message/);assert.doesNotMatch(html,/aria-label="Edit message"/);
 assert.doesNotMatch(html,/via peer/);assert.doesNotMatch(html,/Your message/);
 assert.doesNotMatch(html,/a-message-attribution[^>]*(tabindex|href)/i);
 const forwarded=render({id:'human-forward',role:'user',text:'Original',via:'peer',attribution:{caption:'From another chat'}});
 assert.match(forwarded,/aria-label="From another chat"/);assert.doesNotMatch(forwarded,/Sent by Amplifier/);
 const unknown=render({id:'legacy',role:'user',text:caption,via:'peer'});
 assert.match(unknown,/aria-label="Message"/);assert.match(unknown,/>Chat update</);assert.doesNotMatch(unknown,/Message from another chat/);
 assert.doesNotMatch(unknown,/a-message-attribution/);
 const human=render({id:'human',role:'user',text:caption});
 assert.match(human,/aria-label="Your message"/);assert.doesNotMatch(human,/a-message-attribution/);
});

test('expanded peer and ordinary user messages share exact Markdown body rendering',()=>{
 const text='First **paragraph**.\n\nSecond paragraph with a soft\nline break.\n\n- First item\n- Second item\n\n```js\nconst exact = "<tag>";\n```\n\n| Name | Value |\n|---|---|\n| α | one |\n';
 const render=message=>renderToStaticMarkup(React.createElement(PeerPresentation.Provider,{value:{open:{'chat:sample':true},setOpen:()=>{}}},
  React.createElement(MessageEntry,{message,session:{id:'chat'},state:{view:{}},act:()=>{},working:false})));
 const user=render({id:'sample',role:'user',text}),peer=render({id:'sample',role:'user',text,via:'peer'});
 const structure=html=>[...html.matchAll(/<(p|h[1-6]|ul|ol|li|table|tr|td|th|pre|code|strong)\b[^>]*>/g)].map(row=>row[1]);
 assert.deepEqual(structure(peer),structure(user));
 for(const html of [peer,user]){
  // Canonical quote-source spans preserve source offsets inside text leaves.
  // Compare paragraph semantics without treating those annotations as content.
  const paragraphs=[...html.matchAll(/<p>[\s\S]*?<\/p>/g)]
   .map(([paragraph])=>paragraph.replace(/<\/?span\b[^>]*>/g,''));
  assert.deepEqual(paragraphs,[
   '<p>First <strong>paragraph</strong>.</p>',
   '<p>Second paragraph with a soft\nline break.</p>',
  ]);
  assert.match(html,/<ul>/);assert.match(html,/<table>/);assert.match(html,/language-js/);
 }
 assert.doesNotMatch(peer,/a-delegate-markdown|a-execution-payload/);
});

test('peer rendering does not invent paragraphs or interpret literal backslash-n as line breaks',()=>{
 const text='One dense paragraph. Still the same paragraph. Literal \\n notation.';
 const html=renderToStaticMarkup(React.createElement(PeerPresentation.Provider,{value:{open:{'chat:sample':true},setOpen:()=>{}}},
  React.createElement(MessageEntry,{message:{id:'sample',role:'user',via:'peer',text},session:{id:'chat'},state:{view:{}},act:()=>{},working:false})));
 assert.equal((html.match(/<p>/g)||[]).length,1);assert.ok(html.includes(text));
});


test('display-only saved messages expose copy without guessed edit, fork or reply authority',()=>{
 for(const role of ['user','assistant']){
  const html=renderToStaticMarkup(React.createElement(MessageEntry,{message:{id:'native-window:opaque',role,text:'Saved text',displayOnly:true},session:{id:'chat'},state:{view:{}},act:()=>{},forkTurn:{messageId:'user',turn:42},working:false}));
  assert.match(html,/Copy message as Markdown/);
  assert.doesNotMatch(html,/Edit message|Fork conversation|Reply to|React to|a-inline-media/);
 }
});


test('bounded saved pages fork by exact message without guessing global ordinals',()=>{
 const session={id:'saved',status:'idle',messageWindow:{mode:'cursor',total:null,offset:null},messages:[{id:'user',role:'user'},{id:'answer',role:'assistant'}]};
 const boundary=completedTurnEnds(session).get('answer');
 assert.deepEqual(boundary,{messageId:'user',turn:null});
 const calls=[],button=ForkTurn({session,turn:boundary,act:(...args)=>calls.push(args),working:false});
 assert.equal(button.props['aria-label'],'Fork conversation after this turn');button.props.onClick();
 assert.deepEqual(calls,[['session.fork',{id:'saved',afterMessageId:'user'}]]);
 for(const message of session.messages){message.displayOnly=true;assert.equal(completedTurnEnds(session).size,0);delete message.displayOnly}
});

test('default via chat channel is suppressed while non-default channel provenance labels remain intact',()=>{
 assert.equal(messageChannelLabel({via:'chat'}),null);
 assert.equal(messageChannelLabel({via:'Chat'}),null);
 assert.equal(messageChannelLabel({via:' chat '}),null);
 assert.equal(messageChannelLabel({via:'voice'}),'via voice');
 assert.equal(messageChannelLabel({via:'schedule'}),'via schedule');
 assert.equal(messageChannelLabel({via:'observation'}),'Background follow-up');
 assert.equal(messageChannelLabel({via:'peer'}),'via peer');
 assert.equal(messageChannelLabel({via:'peer'},{attribution:{label:'Teammate'}}),null);
 const session={id:'chat',status:'idle',messages:[]};
 const base={session,state:{view:{}},act:()=>{},working:false};
 for(const role of ['user','assistant']){
  const defaultChat=renderToStaticMarkup(React.createElement(MessageEntry,{...base,message:{id:`m-${role}-chat`,role,via:'chat',text:'Ordinary chat message',createdAt:1770000000}}));
  assert.doesNotMatch(defaultChat,/a-message-channel|via chat/i);
 }
 const voiceHtml=renderToStaticMarkup(React.createElement(MessageEntry,{...base,message:{id:'m-voice',role:'user',via:'voice',text:'Spoken input',createdAt:1770000000}}));
 assert.match(voiceHtml,/<span class="a-message-channel">via voice<\/span>/);
 const scheduleHtml=renderToStaticMarkup(React.createElement(MessageEntry,{...base,message:{id:'m-sched',role:'assistant',via:'schedule',text:'Scheduled report',createdAt:1770000000}}));
 assert.match(scheduleHtml,/<span class="a-message-channel">via schedule<\/span>/);
 const obsHtml=renderToStaticMarkup(React.createElement(MessageEntry,{...base,message:{id:'m-obs',role:'assistant',via:'observation',text:'Follow-up detail',createdAt:1770000000}}));
 assert.match(obsHtml,/<span class="a-message-channel">Background follow-up<\/span>/);
});
