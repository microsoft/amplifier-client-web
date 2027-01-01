import test from 'node:test';
import assert from 'node:assert/strict';
import {foldInterimRows,interimResponse,interimOpen,groupForMessage,retainInterimIds,interimCompact,interimCandidateGroups,unfoldedInFlightAssistantIds} from '../src/interim-replies.js';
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
test('deferred generations remain unchanged while other completed history can fold',()=>{
 const {rows,data}=fixture();
 assert.deepEqual(foldInterimRows(rows,data,true,{deferred:new Set(['g'])}),rows);
});
test('explicit disclosure choices win; Everything is not a default-open override',()=>{
 const {rows,data}=fixture(),group=foldInterimRows(rows,data,true).find(row=>row.interim);
 assert.equal(interimOpen(new Set(),group),false);
 assert.equal(interimOpen(new Set([group.id]),group),true);
 assert.equal(interimOpen(new Set(['turn:input@progress']),group),true);
 assert.equal(interimOpen(new Set(['turn:input@progress','closed:'+group.id]),group),false);
});
test('interimCandidateGroups maps each foldable generation to its exact interim messages and folded work turns',()=>{
 const {rows,data}=fixture();
 const groups=interimCandidateGroups(rows,data);
 assert.deepEqual([...groups.keys()],['g']);
 assert.deepEqual([...groups.get('g').messageIds],['progress','update']);
 assert.deepEqual([...groups.get('g').turnIds],['input@user','input@progress','input@update']);
 // Voice work rows are never foldable interim candidates.
 const voice={id:'voice-msg',role:'assistant',source:'amplifier',via:'call',inputId:'voice:call:1',generationId:'vg',
  response:{version:1,generationId:'vg',status:'completed',phase:'interim',finalMessageIds:['vf'],inputIds:['voice:call:1']}};
 assert.equal(interimCandidateGroups([{kind:'message',id:'voice-msg',message:voice}],{turns:[]}).size,0);
});
test('unfoldedInFlightAssistantIds tracks only uncompleted non-voice assistant messages',()=>{
 const finalCompleted={version:1,generationId:'g',status:'completed',phase:'final',finalMessageIds:['final'],inputIds:['input']};
 const rows=[
  {kind:'message',id:'user',message:{id:'user',role:'user',text:'hi'}},
  {kind:'message',id:'running',message:{id:'running',role:'assistant',generationId:'g2',text:'working...'}},
  {kind:'message',id:'running-status',message:{id:'running-status',role:'assistant',generationId:'g2',response:{version:1,status:'running',phase:'interim',generationId:'g2'}}},
  {kind:'message',id:'partial',message:{id:'partial',role:'assistant',generationId:'g2',partial:true,response}},
  {kind:'message',id:'streaming',message:{id:'streaming',role:'assistant',generationId:'g2',streaming:true,response}},
  {kind:'message',id:'completed-interim',message:message('progress',{response})},
  {kind:'message',id:'completed-final',message:message('final',{response:finalCompleted})},
  {kind:'message',id:'obs',message:{id:'obs',role:'assistant',observation:true,text:'obs'}},
  {kind:'message',id:'voice',message:{id:'voice',role:'assistant',source:'amplifier',via:'call',inputId:'voice:call:1',text:'v'}},
  {kind:'work',id:'work:1',items:[{turnId:'t1'}]},
 ];
 assert.deepEqual([...unfoldedInFlightAssistantIds(rows)],['running','running-status','partial','streaming']);
});