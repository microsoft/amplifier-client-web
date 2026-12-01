import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createSavedChatWorkflow,initialTitle,renamedTitle} from './default-screen-saved-chat-workflows.mjs';

const sid='11111111-1111-4111-8111-111111111111', cmd='22222222-2222-4222-8222-222222222222';
const requestId='33333333-3333-4333-8333-333333333333', effectId='44444444-4444-4444-8444-444444444444';
const messages=[
 {id:sid+'-question',role:'user',text:'Synthetic fixture: summarize the review.'},
 {id:sid+'-answer',role:'assistant',text:'## Saved review\n\nThe synthetic review is ready.'},
];
const manifest={sessionId:sid,initialName:initialTitle,runtimeStarted:false,messages};
const post=(action,args,id=cmd)=>({method:'POST',pathname:'/api/actions',search:'',attached:true,body:{action,args,id}});
const result=(effects=[],value)=>({accepted:true,revision:3,effects,result:value});
const preview=post('session.export',{id:sid,format:'markdown',destination:'none',scope:'all',minimal:false,
 includeExecution:false,includeTimestamps:false,includeReferenceIds:true});
const content=`# ${initialTitle}\n\nConversation: \`${sid}\`\n\n${messages.map(m=>m.text).join('\n\n')}\n`;
const snapshotId='b'.repeat(64), url='/api/conversation/exports/'+snapshotId;
const snapshot={snapshotId,url,filename:'Synthetic-saved-review-391.md',mimeType:'text/markdown',sessionId:sid,
 summary:{bytes:Buffer.byteLength(content),messageCount:2,scope:'all'}};
const resource={content,filename:snapshot.filename,mimeType:snapshot.mimeType};
const get={method:'GET',pathname:url,search:'',attached:true};
const markdown=post('session.exportDeliver',{id:sid,snapshotId,destination:'download'});
const effect={type:'conversation.export',id:effectId,requestId,destination:'download',url};
const report=post('session.exportResult',{requestId,status:'ready',message:'Markdown download started'});
delete report.body.id;
const fresh=()=>createSavedChatWorkflow(manifest);
const complete=(w,request,response)=>w.settle(w.admit(request),200,response);

test('fixture identity, exact mutation args, and one-shot forwarding fail closed',()=>{
 assert.throws(()=>createSavedChatWorkflow({...manifest,runtimeStarted:true}),/Exact two-message/);
 assert.throws(()=>createSavedChatWorkflow({...manifest,sessionId:'live'}),/Exact two-message/);
 for (const attempts of [
  [post('session.rename',{id:sid,title:'  '+renamedTitle}),post('session.naming',{id:sid,regenerate:true})],
  [{...post('session.rename',{id:sid,title:renamedTitle}),attached:false},
   post('shell.command',{action:'session.rename',args:{id:sid,title:renamedTitle}})],
  [post('session.rename',{id:'other',title:renamedTitle}),post('session.rename',{id:sid,title:renamedTitle,automatic:true})],
 ]) {
  const w=fresh();
  w.arm('rename',initialTitle);
  for (const bad of attempts) assert.equal(w.admit(bad).allowed,false);
 }
 const w=fresh(), request=post('session.rename',{id:sid,title:renamedTitle});
 assert.equal(w.admit(post('view.update',{patch:{panel:'chat-rename'}})),null);
 w.arm('rename',initialTitle);
 const decision=w.admit(request);
 assert.equal(decision.allowed,true);
 assert.throws(()=>w.arm('preview',initialTitle),/unsettled/);
 w.settle(decision,200,result());
 assert.equal(w.receipt('rename').checked,true);
 assert.equal(w.admit(request).allowed,false);
 assert.throws(()=>w.arm('rename',initialTitle),/already attempted/);
});

test('only accepted own snapshot opens exactly two GETs and one bound download report',()=>{
 const w=fresh();
 assert.throws(()=>w.arm('markdown',initialTitle),/rendered review/);
 w.arm('preview',initialTitle);
 complete(w,preview,result([],snapshot));
 complete(w,get,resource);
 assert.throws(()=>w.checkReview(content.trim()),/differs/);
 const review=w.checkReview(content);
 assert.equal(review.bytes,Buffer.byteLength(content));
 w.arm('markdown',initialTitle);
 complete(w,markdown,result([effect],snapshot));
 complete(w,get,resource);
 complete(w,report,result());
 assert.equal(w.receipt('report').args.requestId,w.receipt('markdown').requestId);
 assert.equal(w.receipt('reviewRead').sha256,w.receipt('downloadRead').sha256);
 assert.deepEqual(w.evidence().map(x=>x.step),['preview','reviewRead','markdown','downloadRead','report']);
 assert.equal(JSON.stringify(w.evidence()).includes(messages[0].text),false);
 assert.equal(w.admit(get).allowed,false);
 for (const bad of [
  {...get,search:'?id=foreign'}, {...get,pathname:url.replaceAll('b','a')}, {...get,attached:false},
 ]) {
  const limited=fresh();limited.arm('preview',initialTitle);complete(limited,preview,result([],snapshot));
  assert.equal(limited.admit(bad).allowed,false);
 }
});

test('wrong receipt/snapshot bytes and clipboard/foreign-report actions do not qualify',()=>{
 const wrong=fresh();wrong.arm('preview',initialTitle);
 assert.throws(()=>complete(wrong,preview,result([],{...snapshot,sessionId:'other'})),/Unexpected frozen/);
 assert.throws(()=>wrong.arm('json',initialTitle),/unsettled/);
 const w=fresh();w.arm('preview',initialTitle);
 complete(w,preview,result([],snapshot));complete(w,get,resource);w.checkReview(content);
 w.arm('markdown',initialTitle);
 assert.equal(w.admit(post('session.exportDeliver',{...markdown.body.args,destination:'clipboard'})).allowed,false);
 complete(w,markdown,result([effect],snapshot));complete(w,get,resource);
 assert.equal(w.admit({...report,body:{...report.body,args:{...report.body.args,requestId:cmd}}}).allowed,false);
 const changed=fresh();changed.arm('preview',initialTitle);
 complete(changed,preview,result([],snapshot));complete(changed,get,resource);changed.checkReview(content);
 changed.arm('markdown',initialTitle);complete(changed,markdown,result([effect],snapshot));
 assert.throws(()=>complete(changed,get,{...resource,content:content.replace('\n\n','\n ')}),/exact synthetic conversation/);
});

test('JSON receipt verifies exact ID/title and ordered complete owned transcript, not markers alone',()=>{
 const w=fresh(), json={id:sid,title:renamedTitle,messages,exportAvailability:{status:'complete',unavailableFields:[]}};
 for (const bad of [
  '{',JSON.stringify({...json,id:'other'}),JSON.stringify({...json,title:initialTitle}),
  JSON.stringify({...json,messages:messages.toReversed()}),JSON.stringify({...json,messages:messages.slice(1)}),
  JSON.stringify({...json,exportAvailability:{status:'partial',unavailableFields:['messages']}}),
 ]) assert.throws(()=>w.checkJson(bad,renamedTitle),/parseable|exact complete/);
 w.arm('json',renamedTitle);
 const body=JSON.stringify(json);
 complete(w,post('session.export',{id:sid}),result([{type:'download',id:effectId,filename:'amplifier-export.json',
  mimeType:'application/json',content:body}]));
 assert.equal(w.receipt('json').bytes,Buffer.byteLength(body));
 assert.equal(JSON.stringify(w.evidence()).includes(messages[1].text),false);
});