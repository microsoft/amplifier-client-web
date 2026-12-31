import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
import {latestHumanMessageId,observeReceipts,quietReplyIds,receiptStatus,withoutQuietReplies} from '../src/input-status.js';
import {findDecisionCard,revealDecision} from '../src/decision-reveal.js';
import {conversationWorkRows,turnPlacements} from '../src/timeline-data.js';
import {withArtifactRows} from '../src/artifact-placement.js';

const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {InputStatus,ReceiptAnnouncer}=await server.ssrLoadModule('/src/input-status.jsx');
const {MessageEntry,completedTurnEnds}=await server.ssrLoadModule('/src/message-actions.jsx');
const {MessageInteractions}=await server.ssrLoadModule('/src/message-interactions.jsx');
const {overlayAnnotation}=await server.ssrLoadModule('/src/message-annotations.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;test.after(()=>server.close());

const kinds=['working','background','done','needs_input','problem','interrupted','quiet','empty'];
const user=(receipt,extra={},{id='u',inputId='one',phase=receipt==='problem'?'failed':'done',...message}={})=>({
 id,role:'user',inputId,text:'Request',delivery:{status:'accepted'},...message,
 inputStatus:{version:1,inputId,generationId:'generation-'+inputId,phase,basis:'observed',updatedAt:10,...(receipt?{receipt}:{}),...extra},
});
const assistant=(text,extra={},id='a')=>({id,role:'assistant',text,...extra});
const html=(message,props={})=>renderToStaticMarkup(React.createElement(InputStatus,{message,...props}));
const words=markup=>markup.replace(/<[^>]*>/g,'');
const entry=(message,props={})=>renderToStaticMarkup(React.createElement(MessageEntry,{message,session:{id:'chat',messages:[message]},state:{view:{},selectedSessionId:'chat'},act:()=>{},working:false,...props}));

test('the reaction picker starts with thumbs up and thumbs down and adds no permanent buttons',async()=>{
 let root;
 await act(async()=>{root=create(React.createElement(MessageInteractions,{message:{id:'picker-order',role:'user',text:'Hi'},sessionId:'picker-chat',dispatch:async()=>({})}))});
 const toolbar=()=>root.root.findAllByType('button').map(button=>button.props['aria-label']);
 assert.deepEqual(toolbar(),['Reply to message','React to message']);
 await act(async()=>root.root.findByProps({'aria-label':'React to message'}).props.onClick({currentTarget:{closest:()=>null,getBoundingClientRect:()=>({top:200})}}));
 const picker=root.root.findByProps({'aria-label':'Choose reaction'}).findAllByType('button');
 assert.deepEqual(picker.map(button=>button.children.join('')),['👍','👎','❤️','🎉','😂','😮','😢','✅']);
 assert.deepEqual(picker.slice(0,2).map(button=>button.props['aria-label']),['Thumbs up','Thumbs down']);
 await act(async()=>root.unmount());
});

test('routine receipts need the latest human message; unresolved exceptions persist',()=>{
 for(const receipt of ['working','background','done','quiet']){
  assert.equal(receiptStatus(user(receipt),{latest:true}).kind,receipt);
  assert.equal(receiptStatus(user(receipt)),null,receipt);
  assert.equal(html(user(receipt)),'');
 }
 for(const receipt of ['needs_input','problem','empty','interrupted'])for(const latest of [true,false])
  assert.equal(receiptStatus(user(receipt),{latest}).kind,receipt);
 for(const patch of [{inputOrigin:'peer'},{via:'peer'},{via:'schedule'},{inputOrigin:'scheduler'},{inputOrigin:'agent'},{attribution:{caption:'From outside'}}])
  for(const receipt of ['working','background','done','quiet'])assert.equal(html(user(receipt,{},patch),{latest:true}),'',JSON.stringify(patch));
 const rows=[{id:'first',role:'user'},{id:'second',role:'user'},assistant('Reply'),{id:'peer',role:'user',via:'peer'},{id:'cron',role:'user',inputOrigin:'scheduler'},{id:'seen',role:'user',observation:{source:'tool'}}];
 assert.equal(latestHumanMessageId(rows),'second');
 assert.equal(latestHumanMessageId([]),null);
});

test('delivery keeps the slot until the host has the message',()=>{
 for(const patch of [{delivery:{status:'sending'}},{delivery:{status:'queued_for_update'}},{localDelivery:{status:'failed'}},{steering:{disposition:'held'}}])
  assert.equal(receiptStatus(user('working',{},patch),{latest:true}),null);
 assert.equal(receiptStatus(user('working',{},{steering:{disposition:'applied'}}),{latest:true}).kind,'working');
});

test('every receipt has visible words, at most one status, and decorative line icons',()=>{
 const expected={working:'Working',background:'Working in the background',done:'Finished',needs_input:'Needs you',problem:'Turn failed',
  interrupted:'Stopped before finishing',quiet:'Finished quietly',empty:'Finished without a reply'};
 const iconless=['quiet','empty'];
 for(const receipt of kinds){
  const markup=html(user(receipt),{latest:true});
  assert.ok(words(markup).includes(expected[receipt]),receipt);
  assert.equal(markup.match(/data-receipt="/g).length,1,receipt);
  const icons=markup.match(/<svg[^>]*>/g)||[];
  assert.equal(icons.length,iconless.includes(receipt)?0:1,receipt);
  for(const icon of icons)assert.match(icon,/aria-hidden="true"/);
  assert.doesNotMatch(markup,/aria-live="polite"|title="|⚠️|👀/);
  assert.match(markup,/aria-live="off"/);
  // Passive receipts add no tab stop.
  if(!['needs_input','problem'].includes(receipt))assert.doesNotMatch(markup,/<button|<summary|tabindex|<a /i,receipt);
 }
 assert.ok(words(html(user('needs_input',{needsInput:{kind:'question',id:'q',count:3}}))).includes('Needs you (3)'));
 assert.ok(words(html(user('needs_input',{needsInput:{kind:'question',id:'q',count:1}}))).endsWith('Needs you'));
 // Without an exact request there is nothing to open, so nothing is focusable.
 assert.doesNotMatch(html(user('needs_input')),/<button/);
});

test('working never claims live activity without a fresh connection',()=>{
 assert.match(html(user('working'),{latest:true,connected:false}),/Working last observed · connection lost/);
 assert.match(html(user('background'),{latest:true,connected:false}),/Background work last observed · connection lost/);
 assert.match(html(user('working'),{latest:true,current:false}),/Working last observed</);
 assert.match(entry(user('working',{},{phase:'working'}),{latestHuman:true,connected:false}),/connection lost/);
});

test('a missing receipt keeps the earlier behaviour and never invents an ending',()=>{
 for(const phase of ['working','included','queued','waiting','done','unknown'])for(const receipt of [undefined,'future_value'])
  assert.equal(html(user(receipt,{},{phase}),{latest:true}),'');
 const failed=user(undefined,{},{phase:'failed'});
 const markup=entry(failed,{latestHuman:true});
 assert.match(markup,/Turn failed/);assert.match(markup,/>Retry</);
 assert.doesNotMatch(markup,/Stopped before finishing|Finished without a reply/);
});

test('problem keeps details and Retry; empty and interrupted are neutral with no Retry',()=>{
 const failure={category:'provider',summary:'This request failed.',guidance:'Check the model.'};
 const problem=entry(user('problem',{failure}));
 assert.match(problem,/This request failed/);assert.match(problem,/Report this problem/);assert.match(problem,/>Retry</);
 assert.match(entry(user('problem',{},{phase:'unknown'})),/Hit a problem/);
 for(const receipt of ['empty','interrupted','quiet','done','needs_input']){
  const markup=entry(user(receipt,{},{phase:'failed'}),{latestHuman:true});
  assert.doesNotMatch(markup,/>Retry<|Turn failed|a-input-status"/,receipt);
 }
});

function fakeDocument({cards=[],active}={}){
 const events=[];
 const document={body:{},activeElement:null};
 const node=(attribute,id,{hidden=false}={})=>{
  const attributes={[attribute]:id},listeners={};
  return {attributes,listeners,tabIndex:null,getAttribute:name=>attributes[name]??null,setAttribute:(name,value)=>{attributes[name]=value},removeAttribute:name=>{delete attributes[name]},
   closest:()=>hidden?{}:null,scrollIntoView:options=>events.push(['scroll',id,options]),focus:()=>{events.push(['focus',id]);document.activeElement=attributes},addEventListener:(name,run)=>{listeners[name]=run},
   click:()=>events.push(['click',id])};
 };
 const nodes=cards.map(([attribute,id,options])=>node(attribute,id,options));
 const pane={querySelectorAll:selector=>nodes.filter(card=>selector==='['+Object.keys(card.attributes)[0]+']')};
 const trigger={ownerDocument:document,closest:selector=>selector==='.a-messages'?pane:null};
 document.activeElement=active??trigger;
 return {document,trigger,pane,nodes,events,node};
}

test('Needs you focuses the exact question or approval card and activates nothing',async()=>{
 const cards=[['data-question-id','other'],['data-question-id','q-2'],['data-approval-id','q-2'],['data-question-id','folded',{hidden:true}]];
 for(const [kind,index] of [['question',1],['approval',2]]){
  const dom=fakeDocument({cards});
  assert.equal(await revealDecision(dom.trigger,{kind,id:'q-2'}),'focused');
  assert.equal(findDecisionCard(dom.pane,{kind,id:'q-2'}),dom.nodes[index]);
  assert.equal(dom.nodes[index].attributes['data-decision-target'],'true');
  assert.equal(dom.nodes[index].tabIndex,-1);
  assert.deepEqual(dom.events.map(event=>event[0]),['scroll','focus']);
  dom.nodes[index].listeners.blur();
  assert.equal(dom.nodes[index].attributes['data-decision-target'],undefined);
 }
 assert.equal(findDecisionCard(fakeDocument({cards}).pane,{kind:'question',id:'folded'}),null);
});

test('an off-screen request is brought in first, and newer focus or absence is respected',async()=>{
 const dom=fakeDocument(),asked=[];
 assert.equal(await revealDecision(dom.trigger,{kind:'question',id:'later',messageId:'m'},{wait:async()=>{},
  reveal:async target=>{asked.push(target);dom.nodes.push(dom.node('data-question-id','later'))}}),'focused');
 assert.deepEqual(asked,[{kind:'question',id:'later',messageId:'m'}]);
 const moved=fakeDocument();
 assert.equal(await revealDecision(moved.trigger,{kind:'question',id:'later'},{wait:async()=>{},
  reveal:async()=>{moved.document.activeElement={elsewhere:true};moved.nodes.push(moved.node('data-question-id','later'))}}),'superseded');
 assert.deepEqual(moved.events,[]);
 const missing=fakeDocument();
 assert.equal(await revealDecision(missing.trigger,{kind:'approval',id:'gone'},{wait:async()=>{},attempts:2,reveal:async()=>{throw Error('offline')}}),'missing');
});

test('the Needs you button navigates to needsInput.id and never submits a decision',async()=>{
 const calls=[],dom=fakeDocument({cards:[['data-approval-id','first'],['data-approval-id','exact']]});
 const row=user('needs_input',{needsInput:{kind:'approval',id:'exact',count:2}});
 let root;
 await act(async()=>{root=create(React.createElement(InputStatus,{message:row,sessionId:'chat',state:{view:{}},act:(...args)=>calls.push(args),onShowDecision:()=>calls.push('reveal')}))});
 const button=root.root.findByType('button');
 assert.equal(button.props.type,'button');assert.equal(button.props['data-action'],undefined);
 await act(async()=>button.props.onClick({currentTarget:dom.trigger}));
 assert.deepEqual(dom.events.map(event=>event.slice(0,2)),[['scroll','exact'],['focus','exact']]);
 assert.deepEqual(calls,[]);
 await act(async()=>root.unmount());
});

test('only a flagged empty or single-emoji reply is suppressed',()=>{
 const quiet=user('quiet',{quietAck:{emoji:'👍',messageId:'a'}});
 for(const text of ['👍','👍🏽','❤️',' ✅ ',''])assert.deepEqual([...quietReplyIds([quiet,assistant(text)])],['a'],JSON.stringify(text));
 assert.deepEqual([...quietReplyIds([user(undefined),assistant('👍',{quietAck:{emoji:'👍',targetMessageId:'u'}})])],['a']);
 for(const patch of [{text:'👍 Done, see the file'},{text:'5'},{text:'👍👍'},{attachments:[{id:'f'}]},{partial:true},{streaming:true}])
  assert.equal(quietReplyIds([quiet,{...assistant('👍'),...patch}]).size,0,JSON.stringify(patch));
 const plain=[user('done'),assistant('👍')];
 assert.equal(withoutQuietReplies(plain),plain,'Unflagged replies render normally and keep identity');
 assert.deepEqual(withoutQuietReplies([quiet,assistant('👍')]).map(row=>row.id),['u']);
});

test('work and files anchored to a suppressed reply keep their place',()=>{
 const messages=[user('quiet',{quietAck:{emoji:'👍',messageId:'a'}}),assistant('👍'),{id:'next',role:'user'}];
 const turns={turns:[{id:'t',anchorMessageId:'a'}],nodes:[]};
 const rows=withArtifactRows(conversationWorkRows(messages,turnPlacements(messages,turns)));
 const shown=withoutQuietReplies(rows,messages).map(row=>row.id);
 assert.ok(shown.indexOf('work:t')>shown.indexOf('u')&&shown.indexOf('work:t')<shown.indexOf('next'),shown.join());
 assert.ok(shown.includes('artifacts:a'));
 assert.deepEqual(rows.map(row=>row.id).filter(id=>id!=='a'),shown);
});

test('a quiet turn keeps Fork on the person\'s message and its status without any reaction chip',()=>{
 const quiet=user('quiet',{quietAck:{emoji:'👍',messageId:'a'}});
 for(const messages of [[quiet,assistant('👍')],[quiet],[quiet,assistant('Working on it',{},'interim'),assistant('👍')]]){
  const session={status:'idle',messages};
  assert.deepEqual([...completedTurnEnds(session)],[['u',{messageId:'u',turn:1}]]);
  const markup=entry({...quiet,assistantReactions:[]},{latestHuman:true,forkTurn:completedTurnEnds(session).get('u')});
  assert.match(markup,/Fork conversation after turn 1/);
  assert.ok(words(markup).includes('Reacted with 👍'));
  assert.doesNotMatch(markup,/a-assistant-reaction|a-reaction-chip|>Retry</);
 }
 assert.deepEqual([...completedTurnEnds({status:'idle',messages:[user('done'),assistant('Answer')]})],[['a',{messageId:'u',turn:1}]]);
 assert.equal(completedTurnEnds({status:'idle',messages:[user('done')]}).size,0);
});

test('delayed annotation reads stay fresh without replacing newer receipts',()=>{
 const current=user('needs_input',{needsInput:{kind:'question',id:'q',count:1}});
 const status=(updatedAt,receipt)=>({version:1,inputId:'one',phase:'done',basis:'observed',updatedAt,receipt});
 assert.equal(overlayAnnotation(current,{inputStatus:status(11,'done')}).inputStatus.receipt,'done');
 assert.equal(overlayAnnotation(current,{inputStatus:status(11,'done')}).inputStatus.needsInput,undefined);
 for(const updatedAt of [9,10])assert.equal(overlayAnnotation(current,{inputStatus:status(updatedAt,'done')}).inputStatus.receipt,'needs_input');
 assert.equal(overlayAnnotation(user(undefined),{inputStatus:status(10,'quiet')}).inputStatus.receipt,'quiet');
 assert.deepEqual(overlayAnnotation(assistant('👍'),{quietAck:{emoji:'👍',targetMessageId:'u'}}).quietAck,{emoji:'👍',targetMessageId:'u'});
});

const said=(before,after)=>observeReceipts(observeReceipts(null,before).seen,after).announcements;
test('announcements cover Needs you, problems and quiet acknowledgments once, and nothing else',()=>{
 const working=[user('working',{},{phase:'working'})];
 for(const receipt of ['working','background','done','empty','interrupted'])assert.deepEqual(said(working,[user(receipt)]),[],receipt);
 assert.deepEqual(said(working,[user('needs_input',{needsInput:{kind:'question',id:'q'}})]),['Needs you']);
 assert.deepEqual(said(working,[user('problem')]),['Turn failed']);
 assert.deepEqual(said(working,[user('quiet',{quietAck:{emoji:'👍',messageId:'a'}})]),['Amplifier reacted with 👍. No written reply.']);
 assert.deepEqual(said(working,[user('quiet')]),['Amplifier finished without a written reply.']);
 let {seen}=observeReceipts(null,working);const heard=[];
 for(const receipt of ['needs_input','working','needs_input']){
  const next=observeReceipts(seen,[user(receipt,{needsInput:{kind:'question',id:'q'}})]);seen=next.seen;heard.push(...next.announcements);
 }
 assert.deepEqual(heard,['Needs you']);
});

test('loading a chat or older history is silent; a new tail message is not',()=>{
 const old=user('problem',{},{id:'old',inputId:'old'}),now=user('done');
 assert.deepEqual(observeReceipts(null,[old,now]).announcements,[]);
 assert.deepEqual(said([now],[old,now]),[],'Earlier history prepended');
 assert.deepEqual(said([now],[old]),[],'A replaced window is history');
 assert.deepEqual(said([old,now],[old,now]),[]);
 assert.deepEqual(said([now],[now,user('problem',{},{id:'n',inputId:'two'})]),['Turn failed']);
 assert.deepEqual(said([],[user('needs_input')]),['Needs you']);
 const peer=user('needs_input',{},{id:'p',inputId:'peer',via:'peer'});
 assert.deepEqual(said([now],[now,peer]),[]);
});

test('one polite region speaks for the open chat only',async()=>{
 const working=[user('working',{},{phase:'working'})];let root;
 const render=(chat,messages,ready=true)=>React.createElement(ReceiptAnnouncer,{key:chat,messages,ready});
 const spoken=()=>root.root.findByType('span').children.join('');
 await act(async()=>{root=create(render('one',[],false))});
 await act(async()=>root.update(render('one',working,false)));
 assert.equal(spoken(),'');
 await act(async()=>root.update(render('one',working)));
 await act(async()=>root.update(render('one',[user('quiet',{quietAck:{emoji:'👍'}})])));
 assert.equal(spoken(),'Amplifier reacted with 👍. No written reply.');
 assert.equal(root.root.findAllByProps({'aria-live':'polite'}).length,1);
 // Another chat starts from its own silent baseline.
 await act(async()=>root.update(render('two',[user('needs_input')])));
 assert.equal(spoken(),'');
 await act(async()=>root.unmount());
});

test('source wiring: one announcer outside the log, quiet rows filtered once, accessible styles',async()=>{
 const read=name=>readFile(new URL('../src/'+name,import.meta.url),'utf8');
 const [component,main,css]=await Promise.all(['input-status.jsx','main.jsx','message-interactions.css'].map(read));
 assert.equal(component.match(/aria-live="polite"/g).length,1);
 assert.equal(main.match(/<ReceiptAnnouncer /g).length,1);
 assert.ok(main.indexOf('<ReceiptAnnouncer ')>main.indexOf('</TranscriptViewport>'));
 assert.match(main,/<ReceiptAnnouncer key=\{selectedSession\.id\}/);
 assert.match(main,/withoutQuietReplies\(messages\)/);
 assert.match(css,/@media\(pointer:coarse\)\{#amp-one button\.a-receipt\{min-height:44px;min-width:44px\}\}/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{#amp-one \.a-input-status-row/);
 assert.match(css,/@media\(forced-colors:active\)\{#amp-one button\.a-receipt/);
 assert.doesNotMatch(css.slice(css.indexOf('.a-receipt{')),/@keyframes|animation:(?!none)/);
});
