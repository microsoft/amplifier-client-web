import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {conversationWorkRows,turnPlacements} from '../src/timeline-data.js';
import {withArtifactRows} from '../src/artifact-placement.js';
import {SCROLL_APPLIED_EVENT} from '../src/chat-scroll.js';

const vite=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {useInterimReplies,readingInterimGroup}=await vite.ssrLoadModule('/src/interim-replies.jsx');
const {useConversationDetail}=await vite.ssrLoadModule('/src/conversation-detail.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>vite.close());

function completedResponse(generationId,finalMessageIds,inputIds=['input']){
 return {version:1,generationId,status:'completed',phase:'interim',finalMessageIds,inputIds};
}
function finalResponse(generationId,finalMessageIds,inputIds=['input']){
 return {version:1,generationId,status:'completed',phase:'final',finalMessageIds,inputIds};
}
function rowsFor(messages,turns=[]){
 const data={nodes:[],turns};
 return {data,rows:withArtifactRows(conversationWorkRows(messages,turnPlacements(messages,data)))};
}
function summarize(rows){
 return rows.filter(r=>r.kind!=='artifacts').map(r=>r.interim?`interim:${r.generationId}`:r.id);
}

function makeFakeElement({messageId,groupId,top=0,height=100,hidden=false}={}){
 const children=[];
 const el={
  dataset:{...(messageId?{messageId}:{}),...(groupId?{groupId}:{})},
  top,
  height,
  hidden,
  children,
  contains(target){
   return target===el||children.some(child=>child===target||child.contains?.(target));
  },
  closest(selector){
   return selector==='[hidden]'&&el.hidden?el:null;
  },
  getBoundingClientRect(){
   return {top:el.top,bottom:el.top+el.height,height:el.height,left:0,right:400,width:400};
  },
 };
 return el;
}

function makeFakePane({scrollTop=0,scrollHeight=2000,clientHeight=500,elements=[]}={}){
 const listeners=new Map(),docListeners=new Map(),frames=[];
 let nextFrame=1;
 const add=(map,type,fn)=>{if(!map.has(type))map.set(type,new Set());map.get(type).add(fn)};
 const remove=(map,type,fn)=>{map.get(type)?.delete(fn)};
 const emit=(map,type,event={})=>{for(const fn of [...(map.get(type)||[])])fn(event)};
 const view={
  getComputedStyle:()=>({lineHeight:'20px',fontSize:'14px',scrollPaddingTop:'16px',getPropertyValue:()=>''}),
  requestAnimationFrame(fn){const id=nextFrame++;frames.push({id,fn,cancelled:false});return id},
  cancelAnimationFrame(id){for(const f of frames)if(f.id===id)f.cancelled=true},
 };
 const doc={
  defaultView:view,
  activeElement:null,
  _selection:{isCollapsed:true,anchorNode:null,focusNode:null},
  getSelection(){return doc._selection},
  addEventListener(type,fn){add(docListeners,type,fn)},
  removeEventListener(type,fn){remove(docListeners,type,fn)},
  dispatch(type,event={}){emit(docListeners,type,event)},
 };
 const pane={
  scrollTop,
  scrollHeight,
  clientHeight,
  ownerDocument:doc,
  elements,
  contains(target){return target===pane||pane.elements.some(el=>el.contains(target))},
  querySelectorAll(selector){
   if(selector==='[data-message-id]')return pane.elements.filter(el=>el.dataset.messageId);
   if(selector==='[data-group-id]')return pane.elements.filter(el=>el.dataset.groupId);
   return [];
  },
  getBoundingClientRect(){return {top:0,bottom:pane.clientHeight,height:pane.clientHeight,left:0,right:400,width:400}},
  addEventListener(type,fn){add(listeners,type,fn)},
  removeEventListener(type,fn){remove(listeners,type,fn)},
  dispatch(type,event={}){emit(listeners,type,event)},
  flushFrames(){
   const pending=frames.splice(0);
   for(const f of pending)if(!f.cancelled)f.fn();
  },
 };
 return {pane,doc};
}

const jsonResponse=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});

test('initial open with saved mid-chat scroll position folds already-completed historical turns immediately without deferring',async()=>{
 const {pane}=makeFakePane({
  scrollTop:200,
  scrollHeight:2400,
  clientHeight:500,
  elements:[
   makeFakeElement({messageId:'h-progress',top:100,height:200}),
   makeFakeElement({messageId:'h-final',top:300,height:400}),
  ],
 });
 const paneRef={current:pane};
 const scrollRef={current:{getState:()=>({kind:'manual-reading',messageId:'h-progress',offset:0,top:200,restoring:true})}};
 const {rows,data}=rowsFor([
  {id:'h-user',role:'user',text:'Earlier question'},
  {id:'h-progress',role:'assistant',generationId:'g-hist',text:'Working on it...',response:completedResponse('g-hist',['h-final'],['in-hist'])},
  {id:'h-final',role:'assistant',generationId:'g-hist',text:'Done.',response:finalResponse('g-hist',['h-final'],['in-hist'])},
 ]);
 const renderSnapshots=[];
 let root;
 function Probe(){
  const res=useInterimReplies(rows,data,true,'chat-mid',paneRef,[],()=>{},pane,scrollRef);
  renderSnapshots.push(summarize(res.rows));
  return null;
 }
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  // Folded on the very first render (never pre-deferred and no extra re-render).
  assert.equal(renderSnapshots.length,1);
  assert.deepEqual(renderSnapshots[0],['h-user','interim:g-hist','h-final']);
 }finally{await act(async()=>root?.unmount())}
});

test('paginated earlier history (detail.earlier) folds historical completed turns immediately while scrolled above bottom',async()=>{
 const originalFetch=globalThis.fetch;
 const tailMessages=[
  {id:'t-user',role:'user',text:'Tail question'},
  {id:'t-progress',role:'assistant',generationId:'g-tail',text:'Tail update',response:completedResponse('g-tail',['t-final'],['in-tail'])},
  {id:'t-final',role:'assistant',generationId:'g-tail',text:'Tail answer',response:finalResponse('g-tail',['t-final'],['in-tail'])},
  // Split-page turn: its final is already on the tail page while its interim arrives via detail.earlier().
  {id:'s-final',role:'assistant',generationId:'g-split',text:'Split final',response:finalResponse('g-split',['s-final'],['in-split'])},
 ];
 const earlierMessages=[
  {id:'e-user',role:'user',text:'Older question'},
  {id:'e-progress',role:'assistant',generationId:'g-old',text:'Old interim 1',response:completedResponse('g-old',['e-final'],['in-old'])},
  {id:'e-update',role:'assistant',generationId:'g-old',text:'Old interim 2',response:completedResponse('g-old',['e-final'],['in-old'])},
  {id:'e-final',role:'assistant',generationId:'g-old',text:'Old final',response:finalResponse('g-old',['e-final'],['in-old'])},
  {id:'s-progress',role:'assistant',generationId:'g-split',text:'Split interim',response:completedResponse('g-split',['s-final'],['in-split'])},
 ];
 globalThis.fetch=async()=>jsonResponse({
  items:earlierMessages,
  offset:0,
  sourceOffset:0,
  userOffset:0,
  total:9,
  hasMore:false,
 });
 const {pane}=makeFakePane({
  scrollTop:120,
  scrollHeight:3000,
  clientHeight:500,
  elements:[
   makeFakeElement({messageId:'e-progress',top:20,height:180}),
   makeFakeElement({messageId:'e-update',top:200,height:180}),
   makeFakeElement({messageId:'s-progress',top:380,height:180}),
  ],
 });
 const paneRef={current:pane};
 const scrollRef={current:{getState:()=>({kind:'manual-reading',messageId:'t-user',offset:0,top:120})}};
 const source={
  id:'chat-paged',
  messages:tailMessages,
  messageWindow:{offset:5,before:'t-user',total:9},
  execution:{nodes:[],turns:[],segments:[]},
  executionWindow:null,
 };
 let detail,interim,root;
 const snapshots=[];
 function Probe(){
  detail=useConversationDetail(source);
  const {rows,data}=rowsFor(detail.session.messages,detail.session.execution?.turns||[]);
  interim=useInterimReplies(rows,data,true,detail.session.id,paneRef,[],()=>{},pane,scrollRef);
  snapshots.push(summarize(interim.rows));
  return null;
 }
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  assert.deepEqual(summarize(interim.rows),['t-user','interim:g-tail','t-final','s-final']);
  const beforeCount=snapshots.length;
  await act(async()=>{await detail.earlier()});
  const afterSnapshots=snapshots.slice(beforeCount);
  assert.ok(afterSnapshots.length>=1);
  // Every render that includes the earlier page already has g-old and g-split folded (never deferred).
  for(const snap of afterSnapshots){
   if(snap.includes('e-user')){
    assert.ok(snap.includes('interim:g-old'),'older completed turn must fold immediately on detail.earlier()');
    assert.ok(snap.includes('interim:g-split'),'split-page completed turn must fold immediately on detail.earlier()');
    assert.ok(!snap.includes('e-progress')&&!snap.includes('e-update')&&!snap.includes('s-progress'));
   }
  }
 }finally{
  await act(async()=>root?.unmount());
  globalThis.fetch=originalFetch;
 }
});

test('focused history window (detail.around) folds historical completed turns immediately without deferring',async()=>{
 const originalFetch=globalThis.fetch;
 globalThis.fetch=async()=>jsonResponse({
  messages:[
   {id:'a-user',role:'user',text:'Historical question'},
   {id:'a-progress',role:'assistant',generationId:'g-around',text:'Investigating...',response:completedResponse('g-around',['a-final'],['in-a'])},
   {id:'a-final',role:'assistant',generationId:'g-around',text:'Historical answer',response:finalResponse('g-around',['a-final'],['in-a'])},
  ],
  execution:{nodes:[],turns:[],segments:[]},
  before:null,
  after:'tail-1',
  offset:0,
  sourceOffset:0,
  userOffset:0,
 });
 const {pane}=makeFakePane({scrollTop:100,scrollHeight:2500,clientHeight:500,elements:[makeFakeElement({messageId:'a-progress',top:40,height:150})]});
 const paneRef={current:pane};
 const scrollRef={current:{getState:()=>({kind:'manual-reading',messageId:'a-final',offset:0,top:100})}};
 const source={id:'chat-around',messages:[{id:'tail-1',role:'assistant',text:'Latest'}],execution:{nodes:[],turns:[],segments:[]}};
 let detail,interim,root;
 function Probe(){
  detail=useConversationDetail(source);
  const {rows,data}=rowsFor(detail.session.messages,detail.session.execution?.turns||[]);
  interim=useInterimReplies(rows,data,true,detail.session.id,paneRef,[],()=>{},pane,scrollRef);
  return null;
 }
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  await act(async()=>{await detail.around('a-final',{jump:false})});
  assert.deepEqual(summarize(interim.rows),['a-user','interim:g-around','a-final']);
 }finally{
  await act(async()=>root?.unmount());
  globalThis.fetch=originalFetch;
 }
});

test('live turn under default pinned-anchor collapses cleanly even when tall output makes !isNearBottom true',async()=>{
 const {pane}=makeFakePane({
  scrollTop:400,
  scrollHeight:2600,
  clientHeight:500,
  elements:[
   makeFakeElement({messageId:'l-progress',top:16,height:350}),
   makeFakeElement({messageId:'l-update',top:366,height:350}),
   makeFakeElement({messageId:'l-final',top:716,height:1200}),
  ],
 });
 const paneRef={current:pane};
 // Default "Stay at start of reply" pinned-anchor state while output exceeds 1 viewport.
 const scrollRef={current:{getState:()=>({kind:'pinned-anchor',messageId:'l-user',inputId:'in-live',edge:'bottom'})}};
 let messages=[
  {id:'l-user',role:'user',inputId:'in-live',text:'Build the report'},
  {id:'l-progress',role:'assistant',generationId:'g-live',text:'Step 1...'},
  {id:'l-update',role:'assistant',generationId:'g-live',text:'Step 2...'},
 ];
 let interim,root;
 function Probe(){
  const {rows,data}=rowsFor(messages);
  interim=useInterimReplies(rows,data,true,'chat-live',paneRef,[],()=>{},pane,scrollRef);
  return null;
 }
 try{
  // Render 1: live in-flight interim updates are unfolded.
  await act(async()=>{root=create(React.createElement(Probe))});
  assert.deepEqual(summarize(interim.rows),['l-user','l-progress','l-update']);

  // Render 2: turn completes under pinned-anchor with output taller than the viewport.
  messages=[
   {id:'l-user',role:'user',inputId:'in-live',text:'Build the report'},
   {id:'l-progress',role:'assistant',generationId:'g-live',text:'Step 1...',response:completedResponse('g-live',['l-final'],['in-live'])},
   {id:'l-update',role:'assistant',generationId:'g-live',text:'Step 2...',response:completedResponse('g-live',['l-final'],['in-live'])},
   {id:'l-final',role:'assistant',generationId:'g-live',text:'Final detailed report',response:finalResponse('g-live',['l-final'],['in-live'])},
  ];
  await act(async()=>{root.update(React.createElement(Probe))});
  assert.deepEqual(summarize(interim.rows),['l-user','interim:g-live','l-final']);
 }finally{await act(async()=>root?.unmount())}
});

test('live transition defers for focus inside that interim group and releases when focus moves to final answer',async()=>{
 const progressBtn={};
 const progressEl=makeFakeElement({messageId:'l-progress',top:16,height:250});
 progressEl.children.push(progressBtn);
 const finalBtn={};
 const finalEl=makeFakeElement({messageId:'l-final',top:266,height:900});
 finalEl.children.push(finalBtn);
 const {pane,doc}=makeFakePane({scrollTop:400,scrollHeight:2000,clientHeight:500,elements:[progressEl,finalEl]});
 const paneRef={current:pane};
 const scrollRef={current:{getState:()=>({kind:'pinned-anchor',messageId:'l-user',inputId:'in-live',edge:'bottom'})}};
 let messages=[
  {id:'l-user',role:'user',text:'Prompt'},
  {id:'l-progress',role:'assistant',generationId:'g-focus',text:'Step 1...'},
 ];
 let interim,root;
 function Probe(){
  const {rows,data}=rowsFor(messages);
  interim=useInterimReplies(rows,data,true,'chat-focus',paneRef,[],()=>{},pane,scrollRef);
  return null;
 }
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  doc.activeElement=progressBtn;
  messages=[
   {id:'l-user',role:'user',text:'Prompt'},
   {id:'l-progress',role:'assistant',generationId:'g-focus',text:'Step 1...',response:completedResponse('g-focus',['l-final'])},
   {id:'l-final',role:'assistant',generationId:'g-focus',text:'Final answer',response:finalResponse('g-focus',['l-final'])},
  ];
  await act(async()=>{root.update(React.createElement(Probe))});
  // Still deferred while focused inside the interim message.
  assert.deepEqual(summarize(interim.rows),['l-user','l-progress','l-final']);

  // Moving focus from the interim message to the final answer (still inside pane!) must release and fold.
  doc.activeElement=finalBtn;
  await act(async()=>{
   pane.dispatch('focusout',{relatedTarget:finalBtn});
   pane.flushFrames();
  });
  assert.deepEqual(summarize(interim.rows),['l-user','interim:g-focus','l-final']);
 }finally{await act(async()=>root?.unmount())}
});

test('live transition defers for selection inside that interim group, not selection in the final answer',async()=>{
 const progressText={};
 const progressEl=makeFakeElement({messageId:'l-progress',top:16,height:250});
 progressEl.children.push(progressText);
 const finalText={};
 const finalEl=makeFakeElement({messageId:'l-final',top:266,height:900});
 finalEl.children.push(finalText);
 const {pane,doc}=makeFakePane({scrollTop:400,scrollHeight:2000,clientHeight:500,elements:[progressEl,finalEl]});
 const paneRef={current:pane};
 const scrollRef={current:{getState:()=>({kind:'pinned-anchor',messageId:'l-user',edge:'bottom'})}};

 // Selection in final answer does NOT count as reading the interim group.
 doc._selection={isCollapsed:false,anchorNode:finalText,focusNode:finalText};
 assert.equal(readingInterimGroup(pane,{messageIds:new Set(['l-progress']),turnIds:new Set()},scrollRef),false);

 // Selection inside interim message DOES defer, then releases on selectionchange when collapsed.
 doc._selection={isCollapsed:false,anchorNode:progressText,focusNode:progressText};
 let messages=[
  {id:'l-user',role:'user',text:'Prompt'},
  {id:'l-progress',role:'assistant',generationId:'g-sel',text:'Step 1...'},
 ];
 let interim,root;
 function Probe(){
  const {rows,data}=rowsFor(messages);
  interim=useInterimReplies(rows,data,true,'chat-sel',paneRef,[],()=>{},pane,scrollRef);
  return null;
 }
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  messages=[
   {id:'l-user',role:'user',text:'Prompt'},
   {id:'l-progress',role:'assistant',generationId:'g-sel',text:'Step 1...',response:completedResponse('g-sel',['l-final'])},
   {id:'l-final',role:'assistant',generationId:'g-sel',text:'Final answer',response:finalResponse('g-sel',['l-final'])},
  ];
  await act(async()=>{root.update(React.createElement(Probe))});
  assert.deepEqual(summarize(interim.rows),['l-user','l-progress','l-final']);

  doc._selection={isCollapsed:true,anchorNode:progressText,focusNode:progressText};
  await act(async()=>{doc.dispatch('selectionchange')});
  assert.deepEqual(summarize(interim.rows),['l-user','interim:g-sel','l-final']);
 }finally{await act(async()=>root?.unmount())}
});

test('manual-reading defers only when that interim group is visible in viewport and releases on scroll-away or return to follow-tail',async()=>{
 const progressEl=makeFakeElement({messageId:'m-progress',top:80,height:240});
 const otherProgressEl=makeFakeElement({messageId:'m2-progress',top:900,height:240});
 const {pane}=makeFakePane({scrollTop:300,scrollHeight:2600,clientHeight:500,elements:[progressEl,otherProgressEl]});
 const paneRef={current:pane};
 let scrollState={kind:'manual-reading',messageId:'m-progress',offset:80,top:300};
 const scrollRef={current:{getState:()=>scrollState}};
 let messages=[
  {id:'u1',role:'user',text:'First'},
  {id:'m-progress',role:'assistant',generationId:'g1',text:'First interim'},
  {id:'u2',role:'user',text:'Second'},
  {id:'m2-progress',role:'assistant',generationId:'g2',text:'Offscreen interim'},
 ];
 let interim,root;
 function Probe(){
  const {rows,data}=rowsFor(messages);
  interim=useInterimReplies(rows,data,true,'chat-manual',paneRef,[],()=>{},pane,scrollRef);
  return null;
 }
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  // Both live generations complete while the reader is manually reading g1 (visible) with g2 off-screen below.
  messages=[
   {id:'u1',role:'user',text:'First'},
   {id:'m-progress',role:'assistant',generationId:'g1',text:'First interim',response:completedResponse('g1',['m-final'])},
   {id:'m-final',role:'assistant',generationId:'g1',text:'First final',response:finalResponse('g1',['m-final'])},
   {id:'u2',role:'user',text:'Second'},
   {id:'m2-progress',role:'assistant',generationId:'g2',text:'Offscreen interim',response:completedResponse('g2',['m2-final'])},
   {id:'m2-final',role:'assistant',generationId:'g2',text:'Second final',response:finalResponse('g2',['m2-final'])},
  ];
  await act(async()=>{root.update(React.createElement(Probe))});
  // g1 is deferred (actively visible under manual-reading), while off-screen g2 folds immediately.
  assert.deepEqual(summarize(interim.rows),['u1','m-progress','m-final','u2','interim:g2','m2-final']);

  // Scrolling g1 above the viewport releases g1.
  progressEl.top=-300;
  await act(async()=>{pane.dispatch('scroll')});
  assert.deepEqual(summarize(interim.rows),['u1','interim:g1','m-final','u2','interim:g2','m2-final']);
 }finally{await act(async()=>root?.unmount())}

 // Also verify releasing via SCROLL_APPLIED_EVENT when returning to follow-tail even if element remains in viewport.
 progressEl.top=80;
 scrollState={kind:'manual-reading',messageId:'m-progress',offset:80,top:300};
 messages=[
  {id:'u1',role:'user',text:'First'},
  {id:'m-progress',role:'assistant',generationId:'g3',text:'Visible interim'},
 ];
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  messages=[
   {id:'u1',role:'user',text:'First'},
   {id:'m-progress',role:'assistant',generationId:'g3',text:'Visible interim',response:completedResponse('g3',['m-final'])},
   {id:'m-final',role:'assistant',generationId:'g3',text:'Final',response:finalResponse('g3',['m-final'])},
  ];
  await act(async()=>{root.update(React.createElement(Probe))});
  assert.deepEqual(summarize(interim.rows),['u1','m-progress','m-final']);

  scrollState={kind:'follow-tail',call:false};
  await act(async()=>{pane.dispatch(SCROLL_APPLIED_EVENT)});
  assert.deepEqual(summarize(interim.rows),['u1','interim:g3','m-final']);
 }finally{await act(async()=>root?.unmount())}
});
