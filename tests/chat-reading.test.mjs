import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createReadingPreference,createSendScrollPreference,READING_RETURN_STORAGE,SEND_SCROLL_STORAGE,readingResponses,transcriptVisible} from '../src/chat-reading.js';
import {noticeRowId,interleaveNotices,stableNoticeAnchor} from '../src/transcript-notices.js';

test('send-scroll preference defaults to pin, migrates legacy follow once, and persists locally',()=>{
 const values=new Map([['appearance','retain']]),storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
 const pref=createSendScrollPreference({storage:()=>storage}),snapshot=pref.getSnapshot();
 assert.equal(snapshot.value,'pin');assert.equal(pref.getSnapshot(),snapshot);
 pref.set('follow');assert.equal(values.get(SEND_SCROLL_STORAGE),'follow');assert.equal(values.get('appearance'),'retain');
 pref.set('invalid');assert.equal(pref.getSnapshot().value,'follow');
 const legacyValues=new Map([[READING_RETURN_STORAGE,'follow']]);
 const migrated=createSendScrollPreference({storage:()=>({getItem:key=>legacyValues.get(key)??null,setItem:(k,v)=>legacyValues.set(k,v)})});
 assert.equal(migrated.getSnapshot().value,'follow');
});

test('reading choice defaults once, persists only its own key, and does not clobber shared settings',()=>{
 const values=new Map([['appearance','retain']]),storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
 const pref=createReadingPreference({storage:()=>storage}),snapshot=pref.getSnapshot();
 assert.equal(snapshot.value,'unseen');assert.equal(pref.getSnapshot(),snapshot);
 pref.set('latest');assert.equal(values.get(READING_RETURN_STORAGE),'latest');assert.equal(values.get('appearance'),'retain');
 pref.set('invalid');assert.equal(pref.getSnapshot().value,'latest');
});
test('storage denial or unavailable storage is visible and explicit choice still applies this tab',()=>{
 for(const storage of [()=>null,()=>{throw Error('denied')},()=>({getItem:()=>null,setItem:()=>{throw Error('full')}})]){
  const pref=createReadingPreference({storage});pref.getSnapshot();pref.set('follow');
  assert.equal(pref.getSnapshot().value,'follow');assert.match(pref.getSnapshot().error,/tab only/);
 }
 const pref=createReadingPreference({storage:()=>({getItem:()=>'bad'})});
 assert.equal(pref.getSnapshot().value,'unseen');assert.match(pref.getSnapshot().error,/invalid/);
});
test('cross-tab events refresh only reading preference, subscribe/unsubscribe is balanced',()=>{
 const target=new EventTarget();let value='latest',calls=0;
 const pref=createReadingPreference({storage:()=>({getItem:()=>value}),eventTarget:target}),stop=pref.subscribe(()=>calls++);
 assert.equal(pref.getSnapshot().value,'latest');value='follow';
 const event=new Event('storage');Object.assign(event,{key:'appearance'});target.dispatchEvent(event);assert.equal(calls,0);
 const changed=new Event('storage');Object.assign(changed,{key:READING_RETURN_STORAGE});target.dispatchEvent(changed);
 assert.equal(calls,1);assert.equal(pref.getSnapshot().value,'follow');stop();target.dispatchEvent(changed);assert.equal(calls,1);
});
test('one input response head survives tool bursts, stream sealing and old-input replies',()=>{
 const session={messages:[
  {id:'u1',role:'user',inputId:'input-one'},{id:'head',role:'assistant',inputId:'input-one',text:'private'},
  {id:'tool',role:'tool',text:'secret'},{id:'u2',role:'user',inputId:'input-two'},
  {id:'late',role:'assistant',inputId:'input-one',generationId:'gen',text:'tail'},
 ],streaming:'stream',streamingId:'stream-id',streamingInputId:'input-one'};
 const rows=readingResponses(session);
 assert.deepEqual(rows,[{id:'input-one',messageId:'head',tailMessageId:'stream-id',size:17,streaming:true,signature:JSON.stringify(['stream-id',true])}]);
 assert.doesNotMatch(JSON.stringify(rows),/private|secret|tail"/);
});
test('modal panel, focused/overlay Canvas and narrow navigation occlude local transcript visibility',()=>{
 const state={selectedSessionId:'chat',view:{},canvas:{open:false}};
 assert.equal(transcriptVisible(state),true);
 for(const view of [{panel:'settings'},{workSurface:'home'},{navExpanded:true},{toolbarMenuOpen:true}]){
  assert.equal(transcriptVisible({...state,view},{navigationNarrow:true}),false);
 }
 for(const view of [{settingsCanvas:true},{canvasFocused:true}]){
  assert.equal(transcriptVisible({...state,canvas:{open:true},view}),false,'an actually visible Canvas owns its focus/settings flags');
 }
 assert.equal(transcriptVisible({...state,view:{navPinned:true,navExpanded:true}},{navigationNarrow:false}),true,'docked navigation does not cover the transcript');
 assert.equal(transcriptVisible({...state,canvas:{open:true}},{canvasOverlay:true}),false);
 assert.equal(transcriptVisible({...state,canvas:{open:true}},{compactCanvas:true}),false);
 assert.equal(transcriptVisible(state,{compactCanvas:true,peerPreview:true}),false);
 assert.equal(transcriptVisible(state,{canvasOverlay:true,stepInspector:true}),false);
 assert.equal(transcriptVisible({...state,canvas:{open:true},view:{canvasFocused:true}},{stepInspector:true}),true);
 assert.equal(transcriptVisible({...state,canvas:{open:true}},{compactCanvas:false,canvasOverlay:false}),true,'ordinary split Canvas leaves chat visible');
});
test('closed or suppressed Canvas does not let retained focus/settings flags hide the transcript',()=>{
 for(const view of [{settingsCanvas:true},{canvasFocused:true},{settingsCanvas:true,canvasFocused:true}]){
  const state={selectedSessionId:'chat',view,canvas:{open:false}};
  assert.equal(transcriptVisible(state),true,'closed Canvas does not own focus');
  assert.equal(transcriptVisible({...state,selectedSessionId:null,canvas:{open:true}},{compactCanvas:true,canvasOverlay:true}),true,'Canvas without a selected chat is not visible');
  assert.equal(transcriptVisible({...state,canvas:{open:true}},{peerPreview:true}),true,'wide source preview suppresses the flagged AgentCanvas');
  assert.equal(transcriptVisible({...state,canvas:{open:true}},{peerPreview:true,canvasOverlay:true}),false,'the actual source-preview overlay still blocks');
  assert.equal(transcriptVisible({...state,view:{...view,panel:'settings'}}),false,'a separate modal panel still blocks');
  assert.equal(transcriptVisible({...state,view:{...view,workSurface:'home'}}),false,'browsing never marks chat visible');
 }
});
test('notices use exact known input/generation/turn anchors, never a guessed newest user',()=>{
 const rows=[{kind:'message',id:'old',message:{id:'old',inputId:'original'}},{kind:'work',id:'work:t',items:[{turnId:'t'}]},{kind:'message',id:'new',message:{id:'new',inputId:'newer'}}];
 assert.equal(noticeRowId(rows,{inputId:'original'}),'old');
 assert.equal(noticeRowId(rows,{turnId:'t'},[{id:'t',inputId:'original'}]),'work:t');
 assert.equal(noticeRowId(rows,{generationId:'g'},[{id:'t',inputId:'original',generationId:'g'}]),'work:t');
 assert.equal(noticeRowId(rows,{inputId:'off-window'}),null);
 assert.equal(noticeRowId([{kind:'activity',id:'group',groups:rows}],{messageId:'old'}),'group');
 assert.equal(noticeRowId([{kind:'activity',id:'group',groups:rows}],{turnId:'t'},[{id:'t',inputId:'original'}]),'group');
 assert.equal(noticeRowId(rows,{}),null);
});
test('precise notice bindings override shared input matches; flat keys survive relocation',()=>{
 const rows=[{kind:'message',id:'old-answer',message:{id:'old-answer',inputId:'input',generationId:'old-generation'}},{kind:'message',id:'new-answer',message:{id:'new-answer',inputId:'input',generationId:'new-generation'}}];
 assert.equal(noticeRowId(rows,{inputId:'input',generationId:'old-generation'}),'old-answer');
 assert.equal(noticeRowId(rows,{inputId:'input',messageId:'old-answer'}),'old-answer');
 assert.equal(noticeRowId(rows,{inputId:'input',generationId:'missing'}),null);
 const workRows=[rows[0],{kind:'work',id:'new-work',items:[{turnId:'new-turn'}]}];
 assert.equal(noticeRowId(workRows,{messageId:'old-answer',inputId:'input'},[{id:'new-turn',inputId:'input',generationId:'new-generation'}]),'old-answer');
 const question={kind:'notice',id:'question:stable',after:'old-answer',content:{}};
 const before=interleaveNotices(rows,[question]),after=interleaveNotices(rows,[{...question,after:'new-answer'}]);
 assert.equal(before.find(row=>row.id===question.id),question);
 assert.equal(after.find(row=>row.id===question.id).content,question.content);
 assert.equal(before.length,3);assert.equal(after.length,3);
});
test('pending decision anchor stays stable across polling, receipt changes and late-known bindings',()=>{
 const placements=new Map();
 assert.equal(stableNoticeAnchor(placements,'q:content1',null),null);
 assert.equal(stableNoticeAnchor(placements,'q:content1','new-answer'),null);
 assert.equal(stableNoticeAnchor(placements,'q:content2','exact-answer'),'exact-answer');
 assert.equal(stableNoticeAnchor(placements,'q:content2','newer-answer'),'exact-answer');
});
test('source integration retains scroll owner, removes pinned cluster and deduplicates question/plan summaries',async()=>{
 const main=await readFile(new URL('../src/main.jsx',import.meta.url),'utf8');
 const viewport=main.slice(main.indexOf('<TranscriptViewport'),main.indexOf('</TranscriptViewport>'));
 for(const name of ['DependencyWaiting','ClosedDeliveryItems','ConversationStatus'])assert.match(viewport,new RegExp('<'+name+'\\b'));
 const bound=main.slice(main.indexOf('const timelineEntries='),main.indexOf("if(!state||!shell.ready)"));
 for(const name of ['LiveActivity','ApprovalPanel','ChatPlan','Questions','ConversationError','ContextDegradationNotice'])assert.match(bound,new RegExp('<'+name+'\\b'));
 assert.match(main,/timelineEntries\.map/);assert.match(main,/noticeRowId\(conversationRows,session\?\.failure/);
 assert.match(main,/isVisible:\(\)=>transcriptVisible/);
 assert.match(main,/state\?\.view\?\.panel,state\?\.view\?\.settingsCanvas,state\?\.view\?\.canvasFocused/);
 assert.match(main,/useLayoutEffect\(\(\)=>\{chatScroll\.current\?\.update\(\)\},\[[^\]]*state\?\.canvas\?\.open/,'closing Canvas already schedules the reading visibility return');
 assert.doesNotMatch(main,/<QuestionNotice|className="a-chat-jump"/);assert.equal((main.match(/<ChatPlan\b/g)||[]).length,1);
 assert.match(viewport,/className="a-messages" ref=\{setMessagesPane\}/);assert.match(viewport,/role="log"/);
 assert.doesNotMatch(main,/messagesEnd/,'An unused empty flex end-marker must not add another message gap');
 const settings=await readFile(new URL('../src/appearance-settings.jsx',import.meta.url),'utf8');
 assert.doesNotMatch(settings,/Above composer/);assert.match(settings,/valueFor\('planPlacement'\)==='overview'\?'overview':'inline'/);
 const viewportSource=await readFile(new URL('../src/transcript-viewport.jsx',import.meta.url),'utf8');
 assert.match(viewportSource,/away\|\|focused/);assert.match(viewportSource,/active\?<Ellipsis/);
 assert.match(viewportSource,/onClick=\{reveal\}/);assert.doesNotMatch(viewportSource,/aria-live|animation/);
 assert.match(viewportSource,/\{navigation\}\s*\{\(pendingQuestions>0\|\|away\|\|focused\)&&<div className="a-chat-jump"[\s\S]*<\/div>\}\s*<\/div>/,'End & follow floats inside the transcript viewport without reserving a separate footer row');
 const css=await readFile(new URL('../src/work-shell.css',import.meta.url),'utf8');
 const jumpRule=css.match(/\.a-chat-jump\{([^}]*)\}/)?.[1];
 assert.ok(jumpRule);assert.match(jumpRule,/(?:^|;)position:absolute(?:;|$)/,'The follow control floats over the bottom of the transcript viewport');
 assert.match(jumpRule,/(?:^|;)pointer-events:none(?:;|$)/,'The floating wrapper must not block surrounding transcript interaction');
 assert.match(jumpRule,/(?:^|;)display:flex(?:;|$)/);
 assert.match(css,/\.a-chat-jump button\{[^}]*pointer-events:auto;/);assert.match(css,/min-width:44px;width:44px;min-height:44px/);
 assert.match(css,/\.a-transcript-viewport\{[^}]*flex:1 1 0;min-height:0/);
 assert.match(css,/\.a-chat-jump button:focus-visible\{outline:2px/);
 const scrollRule=css.match(/\.a-conversation>\.a-transcript-viewport>\.a-messages\{([^}]*)\}/)?.[1];
 assert.ok(scrollRule);
 assert.doesNotMatch(scrollRule,/(?:^|;)padding-bottom:/,'Do not stack unconditional physical padding onto the scroll-content inset');
 // Native focus scrolling must clear the floating button: its offset, 44px
 // height and both focus outlines. This adds no layout space.
 const [,top,offset,room]=scrollRule.match(/(?:^|;)scroll-padding-block:(\d+)px calc\(var\(--a-chat-jump-offset,(\d+)px\) \+ (\d+)px\)(?:;|$)/)||[];
 assert.equal(Number(top),16,'Keep the ordinary scroll-target clearance above');
 assert.equal(jumpRule.match(/inset:auto 0 var\(--a-chat-jump-offset,(\d+)px\)/)?.[1],offset,'Clearance follows the follow control offset');
 const height=Number(css.match(/\.a-chat-jump button\{[^}]*;height:(\d+)px/)?.[1]);
 const outline=css.match(/\.a-chat-jump button:focus-visible\{outline:(\d+)px[^;]*;outline-offset:(\d+)px/);
 assert.ok(Number(room)>=height+2*(Number(outline[1])+Number(outline[2])),'A keyboard-focused approval action stays above End & follow');
 const inset=await readFile(new URL('../src/main-refresh.css',import.meta.url),'utf8');
 assert.match(inset,/--_a-message-pad-block:32px/,'Retain the modest ordinary transcript inset');
 assert.match(inset,/\.a-messages::after\{margin-top:calc\(-1 \* var\(--_a-message-gap\)\)\}/);
});
