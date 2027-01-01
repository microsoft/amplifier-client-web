import test from 'node:test';
import assert from 'node:assert/strict';
import {foldInterimRows,interimResponse,interimOpen,groupForMessage,retainInterimIds,interimCompact,observeInterim,heldInterim} from '../src/interim-replies.js';
import {conversationWorkRows,turnPlacements,combinedWork} from '../src/timeline-data.js';
import {withArtifactRows} from '../src/artifact-placement.js';
import {voiceWorkRows} from '../src/voice-work-rows.js';

const response={version:1,generationId:'g',status:'completed',phase:'interim',finalMessageIds:['final','final-2'],inputIds:['input'],anchorMessageId:'user'};
const message=(id,extra={})=>({id,role:'assistant',generationId:'g',text:id,...extra});
function fixture(){
 const messages=[{id:'user',role:'user'},message('progress',{response}),message('update',{response}),message('final'),message('final-2')];
 const data={nodes:[],turns:['user','progress','update','final-2'].map((id,index)=>({
  id:'input@'+id,originalTurnId:'input',anchorMessageId:id,phase:'completed',
  startedAt:10+index*5,endedAt:15+index*5,aggregateUsage:{calls:1,totalTokens:10},
 }))};
 return {messages,data,rows:withArtifactRows(conversationWorkRows(messages,turnPlacements(messages,data)))};
}
test('off/missing/invalid preference returns original rows, without mutation',()=>{
 const {rows,data}=fixture(),before=JSON.stringify(rows);
 for(const value of [undefined,false,'true',1])assert.equal(foldInterimRows(rows,data,value),rows);
 foldInterimRows(rows,data,true);assert.equal(JSON.stringify(rows),before);
});
test('completion moves updates and work into one mixed group; multipart finals and later work stay outside',()=>{
 const {rows,data}=fixture(),folded=foldInterimRows(rows,data,true),group=folded.find(row=>row.interim);
 assert.deepEqual(group.items.map(item=>item.message?.id||item.turnId),['input@user','progress','input@progress','update','input@update']);
 assert.deepEqual(group.outputs.map(row=>row.message.id),['progress','update']);
 assert.deepEqual(folded.filter(row=>row.kind==='message').map(row=>row.id),['user','final','final-2']);
 assert.equal(folded.at(-2).items[0].turnId,'input@final-2');
 assert.equal(combinedWork(group.items.filter(i=>i.turnId).map(i=>data.turns.find(t=>t.id===i.turnId)),100).usage.totalTokens,30);
});
test('collapsed completed groups qualify for the one-line compact receipt; running or failing work does not',()=>{
 const {rows,data}=fixture(),group=foldInterimRows(rows,data,true).find(row=>row.interim);
 assert.equal(interimCompact(data,group.items),true);
 assert.equal(interimCompact(data,[{message:{id:'x'}}]),true);
 assert.equal(interimCompact(data,[]),false);
 assert.equal(interimCompact(data,[{message:{id:'x',streaming:true}}]),false);
 // Voice provenance keeps the progress message out of the plain interim fold;
 // the interim fold then reports no group, and compact never sees live work.
 const input='voice:call:request';
 const voiceBackend=(id,extra={})=>({id,role:'assistant',source:'amplifier',via:'call',inputId:input,text:id,...extra});
 const voiceTurn=(anchor,extra={})=>({id:input+'@'+anchor,originalTurnId:input,inputId:input,anchorMessageId:anchor,
  phase:'completed',startedAt:1,endedAt:3,aggregateUsage:{calls:1,totalTokens:10},...extra});
 // The running case exercises a live voice row; the failed case the same row
 // with a failed voice turn. Both must stay out of the plain interim fold.
 {
  const turns=[voiceTurn('user'),voiceTurn('update',{phase:'running',endedAt:undefined})],data={turns,nodes:[]};
  const live=voiceWorkRows(conversationWorkRows([{id:'user',role:'user'},voiceBackend('update')],turnPlacements([{id:'user',role:'user'},voiceBackend('update')],data)),data,null);
  assert.equal(foldInterimRows(live,data,true).some(row=>row.interim),false,'running voice work is not interim work');
 }
 {
  const turns=[voiceTurn('user'),voiceTurn('update',{phase:'failed'})],data={turns,nodes:[]};
  const live=voiceWorkRows(conversationWorkRows([{id:'user',role:'user'},voiceBackend('update')],turnPlacements([{id:'user',role:'user'},voiceBackend('update')],data)),data,null);
  assert.equal(foldInterimRows(live,data,true).some(row=>row.interim),false,'failed voice work is not interim work');
 }
});
test('interimCompact gate rejects streaming, unresolved, running and failed groups directly',()=>{
 const turn=(id,extra={})=>({id,phase:'completed',startedAt:1,endedAt:2,...extra});
 const settled=[{turnId:'t1'},{message:{id:'m1'}}];
 // A fully settled group with all referenced turns resolved and completed.
 assert.equal(interimCompact({turns:[turn('t1')]},settled),true);
 // Any streaming message keeps the full card.
 assert.equal(interimCompact({turns:[turn('t1')]},[{turnId:'t1'},{message:{id:'m1',streaming:true}}]),false);
 // An unresolved referenced turn is not fully settled.
 assert.equal(interimCompact({turns:[]},[{turnId:'missing'},{message:{id:'m1'}}]),false);
 // Running work is not collapsed into a receipt.
 assert.equal(interimCompact({turns:[turn('t1',{phase:'running',endedAt:undefined})]},settled),false);
 // Failed-family and stopped states are never collapsed.
 for(const phase of ['failed','error','cancelled','interrupted','stopped'])
  assert.equal(interimCompact({turns:[turn('t1',{phase})]},settled),false,phase+' is not collapsed');
 // status takes precedence over phase, matching timeline-data ordering.
 assert.equal(interimCompact({turns:[turn('t1',{status:'completed',phase:'failed'})]},settled),true);
 assert.equal(interimCompact({turns:[turn('t1',{status:'stopped'})]},settled),false);
 // No messages never qualifies.
 assert.equal(interimCompact({turns:[turn('t1')]},[{turnId:'t1'}]),false);
});
test('without confirmed provenance idle and later work never qualify a message',()=>{
 for(const extra of [{},{partial:true,response},{streaming:true,response},{response:{...response,status:'failed'}},
  {response:{...response,phase:'final'}},{response:{...response,generationId:'foreign'}},{response:{...response,finalMessageIds:[]}}]){
  assert.equal(interimResponse(message('progress',extra)),null);
 }
});
test('human/peer boundaries split groups and unrelated/live work is not swallowed',()=>{
 const {rows,data}=fixture();
 rows.splice(4,0,{kind:'message',id:'steer',message:{id:'steer',role:'user',inputOrigin:'peer'}});
 const folded=foldInterimRows(rows,data,true);
 assert.equal(folded.filter(row=>row.interim).length,2);
 assert.ok(folded.some(row=>row.id==='steer'));
 const live=structuredClone(fixture());live.data.turns[1].phase='running';delete live.data.turns[1].endedAt;
 assert.ok(foldInterimRows(live.rows,live.data,true).some(row=>!row.interim&&row.items?.some(i=>i.turnId==='input@progress')));
 const ids=foldInterimRows(live.rows,live.data,true).filter(row=>row.interim).map(row=>row.id);
 assert.equal(new Set(ids).size,ids.length);
});
test('earlier pages retain the open group identity rather than remounting its messages',()=>{
 const {rows,data}=fixture();
 const earlier=foldInterimRows(rows.slice(4),data,true);
 const all=retainInterimIds(foldInterimRows(rows,data,true),earlier);
 const old=earlier.find(row=>row.interim),current=all.find(row=>row.interim);
 assert.equal(current.id,old.id);
 assert.equal(interimOpen(new Set([old.id]),current),true);
});
test('message-only turns and final off-page use host annotation, not loaded suffix',()=>{
 const rows=withArtifactRows([{kind:'message',id:'progress',message:message('progress',{response})}]);
 const folded=foldInterimRows(rows,{turns:[]},true);
 assert.equal(folded.length,1);assert.equal(folded[0].items[0].message.id,'progress');
 assert.equal(groupForMessage(folded,'progress'),folded[0]);
 assert.equal(groupForMessage(folded,'final'),undefined);
});
test('deferred updates remain unchanged while other completed history can fold',()=>{
 const {rows,data}=fixture();
 assert.deepEqual(foldInterimRows(rows,data,true,{deferred:new Set(['progress','update'])}),rows);
});
test('one generation split into two groups defers and holds each group alone',()=>{
 const {rows,data}=fixture();
 rows.splice(rows.findIndex(row=>row.message?.id==='update'),0,
  {kind:'message',id:'steer',message:{id:'steer',role:'user',inputOrigin:'peer'}});
 const grouped=folded=>folded.filter(row=>row.interim).map(row=>row.items.flatMap(item=>item.message?[item.message.id]:[]));
 assert.deepEqual(grouped(foldInterimRows(rows,data,true)),[['progress'],['update']]);
 assert.deepEqual(grouped(foldInterimRows(rows,data,true,{deferred:new Set(['progress'])})),[['update']]);
 assert.deepEqual(grouped(foldInterimRows(rows,data,true,{deferred:new Set(['update'])})),[['progress']]);
 const doc={activeElement:null,getSelection:()=>null};
 const pane={ownerDocument:doc,children:[],querySelectorAll:()=>nodes};
 const nodes=['progress','steer','update'].map(messageId=>({dataset:{messageId}}));
 const children=nodes.map(node=>{const child={parentElement:pane,contains:value=>value===node};node.parentElement=child;return child});
 pane.children=children;
 const held=()=>[...heldInterim(pane,rows,data,new Set(['progress','update']))];
 for(const [index,expected] of [[0,['progress']],[1,[]],[2,['update']]]){doc.activeElement=nodes[index];assert.deepEqual(held(),expected)}
});
test('explicit disclosure choices win; Everything is not a default-open override',()=>{
 const {rows,data}=fixture(),group=foldInterimRows(rows,data,true).find(row=>row.interim);
 assert.equal(interimOpen(new Set(),group),false);
 assert.equal(interimOpen(new Set([group.id]),group),true);
 assert.equal(interimOpen(new Set(['turn:input@progress']),group),true);
 assert.equal(interimOpen(new Set(['turn:input@progress','closed:'+group.id]),group),false);
});
test('only updates shown before completion are observed; completed history never is',()=>{
 const observed=new Set(),{rows}=fixture();
 observeInterim(rows.filter(row=>row.message?.response),observed);
 assert.deepEqual([...observed],[]);
 // A final answer without an annotation does not mark its updates as live.
 observeInterim(rows,observed);
 assert.deepEqual([...observed],['final','final-2']);
 observeInterim([{kind:'message',message:message('progress')},{kind:'message',message:{id:'user',role:'user'}}],observed);
 assert.equal(observed.has('progress'),true);assert.equal(observed.has('user'),false);
});
test('only the completing group being used is held; unrelated focus is not',()=>{
 const {rows,data}=fixture(),box=(top,bottom)=>({getBoundingClientRect:()=>({top,bottom,height:bottom-top})});
 const doc={activeElement:null,getSelection:()=>null};
 const progress={dataset:{messageId:'progress'}},update={dataset:{messageId:'update'}},prompt={dataset:{messageId:'user'}};
 const pane={...box(0,500),ownerDocument:doc,children:[],querySelectorAll:()=>[prompt,progress,update],scrollHeight:5000,clientHeight:500,scrollTop:0};
 const child=(name,node,top)=>{const element={...box(top,top+100),name,parentElement:pane,contains:value=>!!value&&(value===node||value===name)};if(node)node.parentElement=element;return element};
 pane.children=[child('prompt',prompt,0),child('progress',progress,600),child('between',null,700),child('update',update,800)];
 const held=(manual)=>[...heldInterim(pane,rows,data,new Set(['progress','update']),manual)];
 assert.deepEqual(held(false),[],'far from the end is not reading');
 doc.activeElement='prompt';assert.deepEqual(held(false),[]);
 for(const inside of ['progress','between','update']){doc.activeElement=inside;assert.deepEqual(held(false),['progress','update'],inside)}
 doc.activeElement=null;
 doc.getSelection=()=>({isCollapsed:false,containsNode:element=>element.name==='update'});assert.deepEqual(held(false),['progress','update']);
 doc.getSelection=()=>({isCollapsed:true,containsNode:()=>true});assert.deepEqual(held(false),[]);
 assert.deepEqual(held(true),[],'manual reading elsewhere does not hold an offscreen group');
 pane.getBoundingClientRect=()=>({top:550,bottom:1050});assert.deepEqual(held(true),['progress','update']);
 pane.scrollTop=4500;assert.deepEqual(held(true),[],'the end of the transcript is not manual reading');
});
test('heldInterim resolves direct and nested nodes via parentElement walk without quadratic contains() scan',()=>{
 const {rows,data}=fixture(),box=(top,bottom)=>({getBoundingClientRect:()=>({top,bottom,height:bottom-top})});
 const doc={activeElement:null,getSelection:()=>null};
 let unrelatedContains=0;
 const pane={...box(0,500),ownerDocument:doc,children:[],querySelectorAll:()=>nodes,scrollHeight:80000,clientHeight:500,scrollTop:0};
 // 500 unrelated earlier transcript rows whose contains() must never be scanned.
 const earlier=Array.from({length:500},(_,index)=>{
  const row={...box(index*100,index*100+80),dataset:{messageId:`old-${index}`},parentElement:pane,
   contains:()=>{unrelatedContains++;return false}};
  return row;
 });
 // Direct .a-messages child (node === child, parentElement === pane).
 const directProgress={...box(50100,50200),dataset:{messageId:'progress'},parentElement:pane,
  contains:value=>{assert.notEqual(value,directProgress);return value==='progress-focus'}};
 const between={...box(50200,50300),parentElement:pane,contains:value=>value==='between-focus'};
 // Deeply nested artifact node (node -> inner -> outer -> child -> pane).
 const artifactChild={...box(50300,50400),parentElement:pane,
  contains:value=>{assert.notEqual(value,artifactNode);return value==='artifact-focus'}};
 const outer={parentElement:artifactChild},inner={parentElement:outer};
 const artifactNode={dataset:{artifactMessage:'update'},parentElement:inner};
 // Detached node whose parentElement chain never reaches pane.
 const detached={dataset:{messageId:'update'},parentElement:{parentElement:null}};
 const nodes=[...earlier,directProgress,artifactNode,detached];
 pane.children=[...earlier,directProgress,between,artifactChild];
 const held=(manual)=>[...heldInterim(pane,rows,data,new Set(['progress','update']),manual)];
 // Focus inside direct child, between row, and nested artifact row all hold the group.
 for(const focus of ['progress-focus','between-focus','artifact-focus']){
  doc.activeElement=focus;
  assert.deepEqual(held(false),['progress','update'],focus);
 }
 // Manual reading with only the deeply nested artifact child in view holds the group.
 doc.activeElement=null;
 pane.getBoundingClientRect=()=>({top:50310,bottom:50810});
 assert.deepEqual(held(true),['progress','update']);
 // Detached node alone never holds.
 pane.children=[...earlier];
 assert.deepEqual(held(true),[]);
 assert.equal(unrelatedContains,0,'unrelated transcript children are never scanned with contains()');
});
