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
 const rendered={contains:node=>node===rendered,getBoundingClientRect:()=>({top:0,bottom:100,height:100})};
 const node={dataset:{messageId:'progress'}};
 rendered.contains=value=>value===node||value===rendered;
 const pane={
  ownerDocument:{activeElement:null,getSelection:()=>null,addEventListener:add,removeEventListener:remove},
  addEventListener:add,removeEventListener:remove,children:[rendered],querySelectorAll:()=>[node],
  getBoundingClientRect:()=>({top:0,bottom:500,height:500}),
  scrollHeight:5000,clientHeight:500,scrollTop:100,
 };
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
 await act(async()=>root.update(view.render({value:completedRows})));
 assert.deepEqual(view.seen.at(-1),['progress','final']);
 pane.ownerDocument.activeElement=null;pane.ownerDocument.getSelection=()=>null;
 pane.children[0].getBoundingClientRect=()=>({top:900,bottom:1000,height:100});
 listeners.get('scroll')();await flush();
 assert.deepEqual(view.seen.at(-1),['group','final']);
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
const collapsed=(session,state={})=>React.createElement(ConversationWork,{row:group,data:{turns:[],nodes:[]},
 state:{view:{},sessions:[],...state},act:()=>{},dispatch:()=>{},session:{id:'chat',...session}});
const wrappers=()=>root.root.findAll(node=>typeof node.type==='string'&&node.props['data-interim-output']).map(node=>node.props['data-interim-output']);

test('collapsed text-only updates mount no output wrapper, observer or media lookup',async()=>{
 for(const linkedMediaAvailable of [undefined,false,null]){
  await act(async()=>{root=create(collapsed({linkedMediaAvailable}))});
  assert.deepEqual(wrappers(),[]);
  await act(async()=>root.unmount());root=null;
 }
 assert.equal(observers,0);assert.equal(requests.length,0);
});

test('linked media or a saved artifact keeps its collapsed owner',async()=>{
 // The host marks media per chat, not per message, so every update may own some.
 await act(async()=>{root=create(collapsed({linkedMediaAvailable:true}),{createNodeMock:()=>({})})});
 assert.equal(wrappers().length,16);assert.equal(observers,16);
 await act(async()=>root.unmount());
 const artifact={id:'doc',sessionId:'chat',messageId:'update-3',kind:'markdown',title:'Saved note',revision:1};
 await act(async()=>{root=create(collapsed({},{selectedSessionId:'chat',canvasArtifacts:[artifact]}),{createNodeMock:()=>({})})});
 assert.deepEqual(wrappers(),['update-3']);
});
