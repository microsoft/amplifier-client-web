import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {useInterimReplies,ConversationWork}=await server.ssrLoadModule('/src/interim-replies.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const original={document:globalThis.document,observer:globalThis.IntersectionObserver,frame:globalThis.requestAnimationFrame,cancel:globalThis.cancelAnimationFrame,fetch:globalThis.fetch};
let root,observers,requests,frames;
test.beforeEach(()=>{
 observers=0;requests=[];frames=[];
 globalThis.document={addEventListener(){},removeEventListener(){},body:{},activeElement:null};
 globalThis.IntersectionObserver=class{constructor(){observers++}observe(){}disconnect(){}};
 globalThis.requestAnimationFrame=callback=>frames.push(callback);
 globalThis.cancelAnimationFrame=()=>{};
 globalThis.fetch=url=>{requests.push(url);return new Promise(()=>{})};
});
test.afterEach(async()=>{
 await act(async()=>root?.unmount());root=null;
 Object.assign(globalThis,{document:original.document,IntersectionObserver:original.observer,requestAnimationFrame:original.frame,cancelAnimationFrame:original.cancel,fetch:original.fetch});
});
test.after(()=>server.close());

const response={version:1,generationId:'g',status:'completed',phase:'interim',finalMessageIds:['final'],inputIds:['input']};
const message=(id,extra={})=>({id,role:'assistant',generationId:'g',text:id,...extra});
const rows=messages=>messages.map(value=>({kind:'message',id:value.id,message:value}));
const completedRows=rows([message('progress',{response}),message('final')]);
const liveRows=rows([message('progress')]);

// A transcript pane far from its end, as under send-scroll pinning.
function fakePane(){
 const listeners=new Map(),add=(type,fn)=>listeners.set(type,fn),remove=type=>listeners.delete(type);
 const node={dataset:{messageId:'progress'}};
 const rendered={contains:value=>value===node||value===rendered,getBoundingClientRect:()=>({top:0,bottom:100,height:100})};
 const pane={
  ownerDocument:{activeElement:null,getSelection:()=>null,addEventListener:add,removeEventListener:remove},
  addEventListener:add,removeEventListener:remove,children:[rendered],querySelectorAll:()=>[node],
  getBoundingClientRect:()=>({top:0,bottom:500,height:500}),
  scrollHeight:5000,clientHeight:500,scrollTop:100,
 };
 node.parentElement=rendered;rendered.parentElement=pane;
 return {pane,rendered,listeners};
}
function harness(pane,{kind='pinned-anchor'}={}){
 const calls=[],seen=[],ref={current:pane};
 const scroll={current:{getState:()=>({kind}),classifyExternalMove:()=>calls.push('classify'),settleLayout:()=>calls.push('settle')}};
 function View({value,enabled=true,session='chat'}){
  const result=useInterimReplies(value,{turns:[],nodes:[]},enabled,session,ref,[],()=>{},pane,scroll);
  seen.push(result.rows.map(row=>row.interim?'group':row.id));
  return null;
 }
 return {calls,seen,render:props=>React.createElement(View,props)};
}
const flush=()=>act(async()=>{for(const callback of frames.splice(0))callback()});

test('completed history folds in its first render even when the reader is far from the end',async()=>{
 const {pane}=fakePane(),view=harness(pane);
 await act(async()=>{root=create(view.render({value:completedRows}))});
 assert.deepEqual(view.seen,[['group','final']]);
 // An earlier page and a chat switch arrive the same way.
 const older=rows([message('older',{generationId:'o',response:{...response,generationId:'o'}})]);
 view.seen.length=0;
 await act(async()=>root.update(view.render({value:[...older,...completedRows]})));
 assert.deepEqual(view.seen.at(-1),['group','group','final']);
 view.seen.length=0;
 await act(async()=>root.update(view.render({value:completedRows,session:'other'})));
 assert.deepEqual(view.seen,[['group','final']]);
});

test('updates that arrive later fold at once even when their final answer is already shown',async()=>{
 const {pane,rendered}=fakePane(),view=harness(pane,{kind:'manual-reading'});
 // The page boundary splits the turn: only the final answer is loaded first.
 await act(async()=>{root=create(view.render({value:rows([message('final')])}))});
 pane.ownerDocument.activeElement=rendered;
 view.seen.length=0;
 await act(async()=>root.update(view.render({value:completedRows})));
 assert.deepEqual(view.seen,[['group','final']]);
});

test('a live turn folds on completion under send-scroll and settles the reading position',async()=>{
 const {pane}=fakePane(),view=harness(pane);
 await act(async()=>{root=create(view.render({value:liveRows}))});
 await act(async()=>root.update(view.render({value:completedRows})));
 assert.deepEqual(view.seen.at(-1),['group','final']);
 assert.deepEqual(view.calls,['classify','settle']);
});

for(const [name,use,options] of [
 ['focus inside the updates',(pane,rendered)=>{pane.ownerDocument.activeElement=rendered},{}],
 ['selected text inside the updates',pane=>{pane.ownerDocument.getSelection=()=>({isCollapsed:false,containsNode:()=>true})},{}],
 ['manual reading with the updates in view',()=>{},{kind:'manual-reading'}],
])test(`a live completion waits for ${name}, then folds`,async()=>{
 const {pane,rendered,listeners}=fakePane(),view=harness(pane,options);
 await act(async()=>{root=create(view.render({value:liveRows}))});
 use(pane,rendered);
 await act(async()=>{root.update(view.render({value:completedRows}))});
 assert.deepEqual(view.seen.at(-1),['progress','final']);
 // Every newly completed update is held: zero rows fold, so neither refresh() nor settleLayout() runs.
 assert.equal(view.seen.length,2);
 assert.deepEqual(view.calls,['classify']);
 pane.ownerDocument.activeElement=null;pane.ownerDocument.getSelection=()=>null;
 pane.children[0].getBoundingClientRect=()=>({top:900,bottom:1000,height:100});
 listeners.get('scroll')();await flush();
 assert.deepEqual(view.seen.at(-1),['group','final']);
 assert.deepEqual(view.calls,['classify','settle']);
});

// One generation split by a peer message into two independent groups.
const peer={id:'peer',role:'user',inputOrigin:'peer',text:'peer'};
const splitLive=rows([message('first'),peer,message('second')]);
const splitDone=rows([message('first',{response}),peer,message('second',{response}),message('final')]);
function splitPane(){
 const {pane,listeners}=fakePane();
 const parts=Object.fromEntries(['first','peer','second'].map((id,index)=>{
  const node={dataset:{messageId:id}},box={top:index*1000,bottom:index*1000+100,height:100};
  const child={parentElement:pane,contains:value=>value===node,getBoundingClientRect:()=>box};
  node.parentElement=child;
  return [id,{node,box,child}];
 }));
 pane.children=Object.values(parts).map(part=>part.child);
 pane.querySelectorAll=()=>Object.values(parts).map(part=>part.node);
 // Nothing is in view until a test moves a row there.
 pane.getBoundingClientRect=()=>({top:5000,bottom:5500,height:500});
 return {pane,listeners,parts};
}
const select=(pane,child)=>{pane.ownerDocument.getSelection=()=>({isCollapsed:false,containsNode:element=>element===child})};
for(const [name,use,options] of [
 ['focus',(pane,part)=>{pane.ownerDocument.activeElement=part.node},{}],
 ['selected text',(pane,part)=>select(pane,part.child),{}],
 ['manual reading',(pane,part)=>{pane.getBoundingClientRect=()=>({top:part.box.top,bottom:part.box.top+500,height:500})},{kind:'manual-reading'}],
])for(const [used,expected] of [['first',['first','peer','group','final']],['second',['group','peer','second','final']]])
 test(`${name} in the ${used} group of a split generation holds only that group`,async()=>{
  const {pane,listeners,parts}=splitPane(),view=harness(pane,options);
  await act(async()=>{root=create(view.render({value:splitLive}))});
  use(pane,parts[used]);
  await act(async()=>root.update(view.render({value:splitDone})));
  assert.deepEqual(view.seen.at(-1),expected);
  // The unheld sibling group folded immediately, so settleLayout() ran once.
  assert.deepEqual(view.calls,['classify','settle']);
  pane.ownerDocument.activeElement=null;pane.ownerDocument.getSelection=()=>null;
  pane.getBoundingClientRect=()=>({top:5000,bottom:5500,height:500});
  listeners.get('scroll')();await flush();
  assert.deepEqual(view.seen.at(-1),['group','peer','group','final']);
  assert.deepEqual(view.calls,['classify','settle','settle']);
 });

test('two held groups of one generation release one at a time',async()=>{
 const {pane,listeners,parts}=splitPane(),view=harness(pane);
 await act(async()=>{root=create(view.render({value:splitLive}))});
 pane.ownerDocument.activeElement=parts.first.node;select(pane,parts.second.child);
 await act(async()=>root.update(view.render({value:splitDone})));
 assert.deepEqual(view.seen.at(-1),['first','peer','second','final']);
 // Every newly completed group is held: skip refresh() and settleLayout() until one actually folds.
 assert.equal(view.seen.length,2);
 assert.deepEqual(view.calls,['classify']);
 pane.ownerDocument.getSelection=()=>null;
 listeners.get('selectionchange')();await flush();
 assert.deepEqual(view.seen.at(-1),['first','peer','group','final']);
 assert.deepEqual(view.calls,['classify','settle']);
 pane.ownerDocument.activeElement=null;
 listeners.get('focusout')();await flush();
 assert.deepEqual(view.seen.at(-1),['group','peer','group','final']);
 assert.deepEqual(view.calls,['classify','settle','settle']);
});

test('turning the setting off and on again folds completed turns at once',async()=>{
 const {pane,rendered}=fakePane(),view=harness(pane);
 await act(async()=>{root=create(view.render({value:liveRows}))});
 pane.ownerDocument.activeElement=rendered;
 await act(async()=>root.update(view.render({value:completedRows,enabled:false})));
 assert.deepEqual(view.seen.at(-1),['progress','final']);
 await act(async()=>root.update(view.render({value:completedRows})));
 assert.deepEqual(view.seen.at(-1),['group','final']);
});

const updates=Array.from({length:16},(_,index)=>message('update-'+index,{response}));
const group={id:'interim:g',interim:true,items:updates.map(value=>({message:value}))};
const collapsed=(session,state={},row=group)=>React.createElement(ConversationWork,{row,data:{turns:[],nodes:[]},
 state:{view:{},sessions:[],...state},act:()=>{},dispatch:()=>{},session:{id:'chat',...session}});
const wrappers=()=>root.root.findAll(node=>typeof node.type==='string'&&node.props['data-interim-output']).map(node=>node.props['data-interim-output']);

test('collapsed text-only updates mount no output wrapper, observer or media lookup',async()=>{
 const plain={...group,items:updates.map((value,index)=>({message:index===1?{...value,hasLinkedMedia:false}:value}))};
 for(const linkedMediaAvailable of [undefined,false,null,true]){
  await act(async()=>{root=create(collapsed({linkedMediaAvailable},{},plain),{createNodeMock:()=>({})})});
  assert.deepEqual(wrappers(),[]);
  await act(async()=>root.unmount());root=null;
 }
 // Per-message hasLinkedMedia alone cannot trigger discovery without chat-level coverage.
 const flagged={...group,items:updates.map((value,index)=>({message:index===4?{...value,hasLinkedMedia:true}:value}))};
 for(const linkedMediaAvailable of [undefined,false,null]){
  await act(async()=>{root=create(collapsed({linkedMediaAvailable},{},flagged),{createNodeMock:()=>({})})});
  assert.deepEqual(wrappers(),[]);
  await act(async()=>root.unmount());root=null;
 }
 assert.equal(observers,0);assert.equal(requests.length,0);
});

test('linked media or a saved artifact keeps its collapsed owner',async()=>{
 const mixed={...group,items:updates.map((value,index)=>({message:index===5||index===11?{...value,hasLinkedMedia:true}:index===1?{...value,hasLinkedMedia:false}:value}))};
 const artifact={id:'doc',sessionId:'chat',messageId:'update-3',kind:'markdown',title:'Saved note',revision:1};
 await act(async()=>{root=create(collapsed({linkedMediaAvailable:true},{selectedSessionId:'chat',canvasArtifacts:[artifact]},mixed),{createNodeMock:()=>({})})});
 assert.deepEqual(wrappers(),['update-3','update-5','update-11']);
 // Only hasLinkedMedia messages mount InlineMedia / IntersectionObserver; artifact-only and text-only updates do not.
 assert.equal(observers,2);assert.equal(requests.length,0);
 await act(async()=>root.unmount());root=null;
 // Without IntersectionObserver, /api/outputs/media is requested only for hasLinkedMedia messages.
 globalThis.IntersectionObserver=undefined;
 await act(async()=>{root=create(collapsed({linkedMediaAvailable:true},{selectedSessionId:'chat',canvasArtifacts:[artifact]},mixed),{createNodeMock:()=>({})})});
 assert.deepEqual(wrappers(),['update-3','update-5','update-11']);
 assert.deepEqual(requests.map(url=>new URL(url,'http://local').searchParams.get('messageId')),['update-5','update-11']);
 await act(async()=>root.unmount());root=null;
 requests.length=0;
 await act(async()=>{root=create(collapsed({},{selectedSessionId:'chat',canvasArtifacts:[artifact]}),{createNodeMock:()=>({})})});
 assert.deepEqual(wrappers(),['update-3']);
 assert.equal(requests.length,0);
});

test('collapsed media owners track live host hasLinkedMedia attach and unlink updates',async()=>{
 const withFlag=ids=>({...group,items:updates.map(value=>({message:ids.includes(value.id)?{...value,hasLinkedMedia:true}:value}))});
 await act(async()=>{root=create(collapsed({linkedMediaAvailable:false},{},group),{createNodeMock:()=>({})})});
 assert.deepEqual(wrappers(),[]);assert.equal(observers,0);
 // Host attaches media to update-6: session.linkedMediaAvailable + message.hasLinkedMedia arrive together.
 await act(async()=>root.update(collapsed({linkedMediaAvailable:true,mediaRevision:1},{},withFlag(['update-6']))));
 assert.deepEqual(wrappers(),['update-6']);assert.equal(observers,1);
 // Host unlinks media from update-6 while another message in the chat keeps linkedMediaAvailable true.
 await act(async()=>root.update(collapsed({linkedMediaAvailable:true,mediaRevision:2},{},group)));
 assert.deepEqual(wrappers(),[]);assert.equal(observers,1);
 assert.equal(requests.length,0);
});
