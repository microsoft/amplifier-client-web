import test from 'node:test';
import assert from 'node:assert/strict';
import {createQuestionMedia,questionComposeKey,legacyQuestionComposeKey,questionComposeScope,readQuestionDraft,readQuestionAnswer,writeQuestionDraft,questionDraftStorage,questionActionRefused,questionPreviewItems,questionTextLength} from '../src/question-compose.js';

const scope={host:'host-one',client:'client-one',sessionId:'chat-one',questionId:'q-one',contentRevision:2};
const file=name=>({name,size:42,type:'image/png'});
const imageId='a'.repeat(32);
const metadata=(id=imageId)=>({id,name:'Screenshot.png',mime:'image/png',size:42,url:'/api/attachments/'+id,sha256:'a'.repeat(64)});
const memory=()=>{const rows=new Map();return {getItem:key=>rows.get(key)||null,setItem:(key,value)=>rows.set(key,value),removeItem:key=>rows.delete(key),rows};};
const defer=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject};};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(patch={}){
 const calls=[],items=[],storage=memory();let serial=0;
 const reply=attachments=>({accepted:true,result:{sessionId:scope.sessionId,questionId:scope.questionId,contentRevision:scope.contentRevision,attachments}});
 const dispatch=async(action,args,meta)=>{
  calls.push({action,args,meta});
  if(action==='question.attachment.add')items.push(metadata(args.uploadId));
  if(action==='question.attachment.remove')items.splice(items.findIndex(item=>item.id===args.id),1);
  return reply([...items]);
 };
 const media=createQuestionMedia({scope,dispatch,readFile:async()=> 'synthetic-encoded-bytes',storage,uuid:()=>`upload-${++serial}`,...patch});
 return {media,calls,items,storage,reply};
}

test('draft upgrades old text without truncation and isolates host/client/chat/question/content revision',()=>{
 const storage=memory(),key=questionComposeKey(scope),old=legacyQuestionComposeKey(scope),text='x'.repeat(8001);
 storage.setItem(old,text);assert.equal(readQuestionDraft(storage,key,old).text.length,8001);
 writeQuestionDraft(storage,key,old,text);
 assert.equal(storage.getItem(old),null);assert.equal(readQuestionDraft(storage,key,old).text,text);
 for(const field of Object.keys(scope))assert.notEqual(questionComposeKey({...scope,[field]:'different'}),key);
 assert.equal(questionComposeScope({client:{id:'browser',hostInstanceId:'host'}},'chat',{id:'q',contentRevision:7}).client,'browser');
 const denied={get sessionStorage(){throw Error('denied')}};
 assert.equal(questionDraftStorage(denied),undefined);
 assert.throws(()=>writeQuestionDraft(undefined,key,old,text),/unavailable/);
 assert.equal(questionTextLength('🧪'.repeat(8000)),8000);
 assert.equal(questionTextLength('🧪'.repeat(8000)+'x'),8001);
});

test('preview URLs bind only host metadata to the originating browser, without modifying shared saved URLs',()=>{
 const rows=[metadata()],preview=questionPreviewItems(rows,scope.client);
 assert.equal(preview[0].url,`/api/attachments/${imageId}?clientId=client-one`);
 assert.equal(rows[0].url,`/api/attachments/${imageId}`);
 assert.deepEqual(questionPreviewItems([{...metadata(),url:'https://untrusted.invalid/image'}],scope.client),[]);
});

test('stable tab recovery survives multiple unmounted reloads without resurrecting cleared or settled records',()=>{
 const storage=memory(),question={id:scope.questionId,contentRevision:scope.contentRevision};
 const make=(client,recovery)=>questionComposeScope({client:{id:client,hostInstanceId:scope.host,historyScope:'account'}},scope.sessionId,question,
  {clientId:client,questionRecoveryClientId:recovery,hostInstanceId:scope.host,historyScope:'account'},{generation:0,baseline:{host:scope.host,scope:'account',generation:0}});
 const a=make('A','A'),b=make('B','A'),c=make('C','A'),key=questionComposeKey(a);
 writeQuestionDraft(storage,key,legacyQuestionComposeKey(a),'synthetic');
 storage.setItem(key+':answer','original-command');storage.setItem(key+':uploads','original-upload');
 assert.equal(questionComposeKey(c),key);assert.equal(questionComposeKey(b),key);
 assert.notEqual(JSON.stringify(a),JSON.stringify(c),'live callback identity still changes');
 assert.equal(readQuestionDraft(storage,questionComposeKey(c),legacyQuestionComposeKey(c)).text,'synthetic');
 writeQuestionDraft(storage,key,legacyQuestionComposeKey(c),'');storage.removeItem(key+':uploads');
 assert.equal(readQuestionDraft(storage,questionComposeKey(c),legacyQuestionComposeKey(c)).text,'');
 assert.equal(storage.getItem(questionComposeKey(c)+':uploads'),null);
 assert.equal(storage.getItem(questionComposeKey(c)+':answer'),'original-command');
 assert.notEqual(questionComposeKey(make('fresh','fresh')),key);
 assert.notEqual(questionComposeKey({...c,host:'other-host'}),key);
});

test('only action-endpoint/before-post refusal settles a mutation, never a failed state refresh',async()=>{
 assert.equal(questionActionRefused({accepted:false,requestPath:'/api/state'}),false);
 assert.equal(questionActionRefused({accepted:false,requestPath:'/api/actions'}),true);
 assert.equal(questionActionRefused({accepted:false,beforePost:true}),true);
 assert.equal(questionActionRefused({accepted:false,requestPath:'/api/actions',unconfirmed:true}),false);
 const f=fixture({dispatch:async action=>{
  if(action.endsWith('.add'))throw Object.assign(Error('state refresh refused'),{accepted:false,requestPath:'/api/state'});
  return {accepted:true,result:{...scope,attachments:[]}};
 }});
 await f.media.load();await f.media.add([file('one')]);
 assert.equal(f.media.getSnapshot().rows[0].status,'unknown');
});

test('repeated pastes enter one ordered queue, synchronously pending and never ordinary attachment actions',async()=>{
 const gate=defer(),f=fixture({readFile:async file=>{if(file.name==='first')await gate.promise;return 'synthetic-encoded-bytes'}});
 await f.media.load();
 const first=f.media.add([file('first'),file('second')]),second=f.media.add([file('third')]);
 assert.equal(f.media.getSnapshot().rows.length,3);await tick();
 assert.equal(f.calls.length,1);
 gate.resolve();await Promise.all([first,second]);
 assert.deepEqual(f.calls.filter(row=>row.action.endsWith('.add')).map(row=>row.args.name),['first','second','third']);
 assert.equal(f.media.getSnapshot().items.length,3);
 assert.ok(f.calls.every(row=>row.action.startsWith('question.attachment.')));
 assert.ok(f.calls.filter(row=>row.action.endsWith('.add')).every(row=>row.meta.id===row.args.uploadId));
 assert.equal([...f.storage.rows.values()].some(value=>value.includes('synthetic-encoded-bytes')),false);
});

test('known read/add failures retain retryable original file, stable upload ID, and explicit discard',async()=>{
 const calls=[];let fail=true;
 const f=fixture({dispatch:async(action,args,meta)=>{
  calls.push({action,args,meta});
  if(action.endsWith('.add')&&fail)throw Object.assign(Error('rejected'),{accepted:false,requestPath:'/api/actions'});
  return {accepted:true,result:{...scope,attachments:action.endsWith('.add')?[metadata()]:[]}};
 }});
 await f.media.load();await f.media.add([file('one')]);
 const row=f.media.getSnapshot().rows[0];assert.equal(row.status,'failed');
 fail=false;await f.media.retry(row.uploadId);
 assert.equal(f.media.getSnapshot().rows.length,0);
 const adds=calls.filter(row=>row.action.endsWith('.add'));assert.equal(adds.length,2);assert.deepEqual(adds[0],adds[1]);
});

test('lost upload reply: status not_found remains unknown and cannot become a fresh retry or discard',async()=>{
 const calls=[];
 const f=fixture({dispatch:async(action,args,meta)=>{
  calls.push({action,args,meta});
  if(action.endsWith('.add'))throw Error('lost reply');
  if(action.endsWith('.status'))return {accepted:true,result:{...scope,status:'not_found'}};
  return {accepted:true,result:{...scope,attachments:[]}};
 }});
 await f.media.load();await f.media.add([file('one')]);
 const row=f.media.getSnapshot().rows[0];assert.equal(row.status,'unknown');
 await f.media.check(row.uploadId);await f.media.retry(row.uploadId);f.media.discard(row.uploadId);
 assert.equal(f.media.getSnapshot().rows[0].status,'unknown');
 assert.equal(calls.filter(row=>row.action.endsWith('.add')).length,1);
 const saved=[...f.storage.rows.values()][0];assert.ok(saved.includes(row.uploadId));assert.ok(!saved.includes('base64'));
});

test('attached recovery fetches authoritative full set; restored unresolved upload does not re-encode or repost',async()=>{
 const storage=memory(),key=questionComposeKey(scope)+':uploads';
 storage.setItem(key,JSON.stringify([{uploadId:'old-upload',name:'one',size:42}]));
 const calls=[],f=fixture({storage,readFile:()=>{throw Error('must not read')},dispatch:async(action,args)=>{
  calls.push({action,args});return {accepted:true,result:{...scope,...(action.endsWith('.status')?{status:'attached'}:{attachments:[metadata()]})}};
 }});
 await f.media.load();await f.media.check('old-upload');
 assert.equal(f.media.getSnapshot().rows.length,0);assert.equal(f.media.getSnapshot().items.length,1);
 assert.equal(storage.getItem(key),null);assert.equal(calls.filter(row=>row.action.endsWith('.add')).length,0);
});

test('remove lost reply keeps original command and membership until confirmation; no remove/upload race',async()=>{
 let removal=0;const calls=[];
 const f=fixture({dispatch:async(action,args,meta)=>{
  calls.push({action,args,meta});
  if(action.endsWith('.remove')&&++removal===1)throw Error('lost');
  return {accepted:true,result:{...scope,attachments:action.endsWith('.list')?[metadata()]:[]}};
 }});
 await f.media.load();await f.media.remove(imageId);
 assert.equal(f.media.getSnapshot().items.length,1);assert.equal(f.media.getSnapshot().rows[0].status,'remove-unknown');
 await f.media.remove(imageId);
 const removes=calls.filter(row=>row.action.endsWith('.remove'));assert.deepEqual(removes[0],removes[1]);
 assert.equal(f.media.getSnapshot().items.length,0);
});

test('a later removal rejection cannot settle an earlier lost reply, including after reload',async()=>{
 const storage=memory();let removal=0;
 const f=fixture({storage,dispatch:async(action)=>{
  if(action.endsWith('.remove')){removal++;throw removal===1?Error('lost'):Object.assign(Error('rejected'),{accepted:false});}
  return {accepted:true,result:{...scope,attachments:[metadata()]}};
 }});
 await f.media.load();await f.media.remove(imageId);await f.media.remove(imageId);
 assert.equal(f.media.getSnapshot().rows[0].status,'remove-unknown');
 const restored=fixture({storage,dispatch:async(action)=>{
  if(action.endsWith('.remove'))throw Object.assign(Error('rejected'),{accepted:false});
  return {accepted:true,result:{...scope,attachments:[metadata()]}};
 }});
 await restored.media.load();await restored.media.remove(imageId);
 assert.equal(restored.media.getSnapshot().rows[0].status,'remove-unknown');
 assert.equal(restored.media.getSnapshot().items.length,1);
});

test('eight-file/nonempty/32MB admission is whole-batch and includes queued files',async()=>{
 const gate=defer(),f=fixture({readFile:()=>gate.promise});await f.media.load();
 f.media.add([file('one')]);f.media.add(Array.from({length:8},(_,i)=>file(String(i))));
 assert.equal(f.media.getSnapshot().rows.length,1);assert.match(f.media.getSnapshot().error,/8 files/);
 f.media.add([{name:'empty',size:0}]);assert.match(f.media.getSnapshot().error,/nonempty/);
 f.media.add([{name:'large',size:32*1024*1024+1}]);assert.match(f.media.getSnapshot().error,/32 MB/);
 f.media.dispose();gate.resolve('bytes');await tick();
});

for(const phase of ['read','upload','list','status','remove'])test(`late ${phase} completion cannot dispatch or publish after source closure`,async()=>{
 const gate=defer();let current=true;
 const f=fixture({isCurrent:()=>current,readFile:async()=>{if(phase==='read')await gate.promise;return 'bytes'},dispatch:async(action,args)=>{
  if(action.endsWith('.'+({upload:'add',list:'list',status:'status',remove:'remove'}[phase]))){await gate.promise;}
  if(action.endsWith('.add')&&phase==='status')throw Error('lost');
  return {accepted:true,result:{...scope,...(action.endsWith('.status')?{status:'attached'}:{attachments:[metadata()]})}};
 }});
 if(phase==='list'){
  const running=f.media.load();current=false;gate.resolve();await running;
  assert.equal(f.media.getSnapshot().items.length,0);return;
 }
 await f.media.load();let running;
 if(phase==='read'||phase==='upload')running=f.media.add([file('one')]);
 if(phase==='status'){await f.media.add([file('one')]);running=f.media.check(f.media.getSnapshot().rows[0].uploadId);}
 if(phase==='remove')running=f.media.remove(imageId);
 await tick();const before=f.media.getSnapshot();current=false;gate.resolve();await running;
 assert.equal(f.media.getSnapshot(),before);
});

test('wrong question binding never imports metadata and stays unknown rather than silently retrying upload',async()=>{
 const f=fixture({dispatch:async(action)=>({accepted:true,result:{...scope,questionId:action.endsWith('.add')?'wrong':scope.questionId,attachments:[]}})});
 await f.media.load();await f.media.add([file('one')]);
 assert.equal(f.media.getSnapshot().items.length,0);assert.equal(f.media.getSnapshot().rows[0].status,'unknown');
});

test('mixed corrupt recovery retains each valid UNKNOWN and never overwrites the original records',async()=>{
 const storage=memory(),key=questionComposeKey(scope)+':uploads';
 const raw=JSON.stringify([{uploadId:'valid-upload',name:'one',size:42},null,{uploadId:''}]);
 storage.setItem(key,raw);
 const f=fixture({storage});await f.media.load();
 assert.equal(f.media.getSnapshot().corrupt,true);
 assert.equal(f.media.getSnapshot().rows.length,1);
 assert.equal(f.media.getSnapshot().rows[0].uploadId,'valid-upload');
 assert.equal(f.media.getSnapshot().rows[0].status,'unknown');
 f.media.add([file('new')]);assert.equal(f.calls.filter(row=>row.action.endsWith('.add')).length,0);
 assert.equal(storage.getItem(key),raw);
});

test('answer recovery validates native payload and rejects corrupt command objects without deleting them',()=>{
 const storage=memory(),key=questionComposeKey(scope)+':answer',question={allowFreeText:true,options:[{id:'yes'}]};
 const saved={id:'command-one',args:{sessionId:scope.sessionId,id:scope.questionId,expectedRevision:2,text:'synthetic'}};
 storage.setItem(key,JSON.stringify(saved));
 assert.deepEqual(readQuestionAnswer(storage,key,scope,question).request,{...saved,uncertain:true});
 for(const value of [{...saved,id:{}},{...saved,id:''},{...saved,args:{...saved.args,text:'x'.repeat(8001)}},{...saved,args:{...saved.args,text:undefined,optionId:'no'}},{...saved,args:{...saved.args,attachmentIds:['not-an-id']}},null]){
  const raw=JSON.stringify(value);storage.setItem(key,raw);
  assert.equal(readQuestionAnswer(storage,key,scope,question).corrupt,true);
  assert.equal(readQuestionAnswer(storage,key,scope,question).request,null);
  assert.equal(storage.getItem(key),raw);
 }
});

test('history/account and authentication generation isolate recovery; unscoped old records are not adopted',()=>{
 const q={id:scope.questionId,contentRevision:scope.contentRevision},client={id:scope.client,hostInstanceId:scope.host,historyScope:'account-one'};
 const a=questionComposeScope({client},scope.sessionId,q,null,{generation:0,baseline:{generation:0,host:scope.host,scope:'account-one'}});
 const b=questionComposeScope({client:{...client,historyScope:'account-two'}},scope.sessionId,q,null,{generation:1,baseline:{generation:1,host:scope.host,scope:'account-two'}});
 assert.notEqual(questionComposeKey(a),questionComposeKey(b));
 assert.equal(questionComposeKey(a),questionComposeKey({...a,authGeneration:1}),'same-account durable recovery survives page-local generation reset');
 assert.notEqual(JSON.stringify(a),JSON.stringify({...a,authGeneration:1}),'live work remains generation fenced');
 const storage=memory();storage.setItem(legacyQuestionComposeKey(scope),'old unscoped private text');
 assert.equal(readQuestionDraft(storage,questionComposeKey(a)).text,'');
 assert.equal(questionComposeScope({client},scope.sessionId,q,null).authenticated,false);
});