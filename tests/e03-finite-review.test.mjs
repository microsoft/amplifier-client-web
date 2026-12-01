// Finite E03 component contract fixtures only: no app, account or publishing service.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ConversationExport}=await server.ssrLoadModule('/src/conversation-export.jsx');
const {PublishingSettings}=await server.ssrLoadModule('/src/publishing.jsx');
const {FeedbackStateControl,FeedbackReconcile}=await server.ssrLoadModule('/src/feedback-lifecycle.jsx');
const {FeedbackFollowup,FeedbackFiles}=await server.ssrLoadModule('/src/feedback-followup.jsx');
const {FeedbackCorrection}=await server.ssrLoadModule('/src/feedback-edits.jsx');
const {FeedbackExcerpt}=await server.ssrLoadModule('/src/feedback-excerpt.jsx');
test.after(()=>server.close());globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const text=node=>typeof node==='string'?node:(node?.children||[]).map(text).join('');
const button=(root,label)=>root.root.findAllByType('button').find(row=>text(row)===label);
const change=async(root,label,value)=>act(async()=>root.root.findByProps({'aria-label':label}).props.onChange({target:{value}}));
const field=async(root,id,value)=>act(async()=>root.root.findByProps({id}).props.onChange({target:{value}}));
const invoke=async(root,action)=>{const node=root.root.findAllByProps({'data-action':action}).find(row=>row.type==='button');assert.ok(node,action);assert.equal(node.props.disabled,false,action+' enabled');await act(async()=>node.props.onClick?node.props.onClick():node.parent.props.onSubmit({preventDefault(){}}))};
const session={id:'synthetic-export',messages:[{id:'m1',role:'user',text:'First'},{id:'tool',role:'tool',text:'excluded'},{id:'m2',role:'assistant',text:'Second'},{id:'stream',role:'assistant',streaming:true,text:'unfinished'}]};
const summary={messageCount:2,bytes:21,attachmentCount:1,artifactCount:1,omissions:['Tool payloads omitted']};
const snapshot={snapshotId:'frozen-e03',url:'/synthetic-export-bytes',summary,capturedAt:'2026-11-21T12:00:00Z'};

for(const scope of ['all','from','range'])for(const minimal of [false,true])for(let bits=0;bits<8;bits++)test(`E03.export.markdown.${scope}.minimal-${minimal}.details-${bits}`,async()=>{
 let root;const calls=[],old=globalThis.fetch,content='# Exact synthetic text\nα\n';
 const metadata={includeExecution:!!(bits&1),includeTimestamps:!!(bits&2),includeReferenceIds:!!(bits&4)};
 try{
  globalThis.fetch=async path=>{assert.equal(path,snapshot.url);return new Response(JSON.stringify({content}))};
  await act(async()=>{root=create(React.createElement(ConversationExport,{session,state:{view:{}},act:async(name,args)=>{calls.push({name,args});return {accepted:true,result:snapshot}}}))});
  await change(root,'Export scope',scope);
  if(scope!=='all')await change(root,'Starting message','m1');
  if(scope==='range')await change(root,'Ending message','m2');
  const boxes=root.root.findAllByType('input');
  for(const [index,checked] of [minimal,...Object.values(metadata)].entries())await act(async()=>boxes[index].props.onChange({target:{checked}}));
  await act(async()=>button(root,'Preview Markdown').props.onClick());
  assert.deepEqual(calls[0],{name:'session.export',args:{id:session.id,format:'markdown',destination:'none',scope,minimal,...metadata,...(scope!=='all'?{fromMessageId:'m1'}:{}),...(scope==='range'?{throughMessageId:'m2'}:{})}});
  assert.equal(root.root.findByProps({'aria-label':'Reviewed Markdown'}).props.value,content);
  assert.ok(text(root.root.findByProps({'aria-label':'Conversation export preview'})).includes('Tool payloads omitted'));
  await act(async()=>button(root,'Copy Markdown').props.onClick());
  await act(async()=>button(root,'Download Markdown').props.onClick());
  assert.deepEqual(calls.slice(1),['clipboard','download'].map(destination=>({name:'session.exportDeliver',args:{id:session.id,snapshotId:snapshot.snapshotId,destination}})));
 }finally{globalThis.fetch=old;if(root)await act(async()=>root.unmount())}
});

test('E03.export.json remains explicit legacy full JSON independent of Markdown filters',async()=>{
 let root;const calls=[];
 try{
  await act(async()=>{root=create(React.createElement(ConversationExport,{session,state:{view:{}},act:async(name,args)=>{calls.push({name,args});return {accepted:true}}}))});
  await change(root,'Export scope','range');
  await act(async()=>button(root,'Export JSON').props.onClick());
  assert.deepEqual(calls,[{name:'session.export',args:{id:session.id}}]);
 }finally{if(root)await act(async()=>root.unmount())}
});

test('E03.export.empty excludes range choices; reversed boundaries report host refusal and never deliver',async()=>{
 for(const messages of [[],session.messages]){
  let root;const calls=[];
  try{
   await act(async()=>{root=create(React.createElement(ConversationExport,{session:{...session,messages},state:{view:{}},act:async(name,args)=>{calls.push({name,args});throw Error(messages.length?'Starting message must precede ending message.':'Saved transcript unavailable.')}}))});
   const choices=root.root.findByProps({'aria-label':'Export scope'}).findAllByType('option');
   assert.equal(!!choices[1].props.disabled,!messages.length);assert.equal(!!choices[2].props.disabled,!messages.length);
   if(messages.length){await change(root,'Export scope','range');await change(root,'Starting message','m2');await change(root,'Ending message','m1')}
   await act(async()=>button(root,'Preview Markdown').props.onClick());
   assert.ok(root.root.findByProps({role:'alert'}));assert.equal(button(root,'Copy Markdown'),undefined);
   assert.equal(calls.length,1);assert.equal(calls[0].name,'session.export');
  }finally{if(root)await act(async()=>root.unmount())}
 }
});

test('E03.export.detail edit invalidates preview and delivery failure stays on reviewed bytes',async()=>{
 const old=globalThis.fetch;let root;const calls=[];
 try{
  globalThis.fetch=async()=>new Response(JSON.stringify({content:'Frozen synthetic bytes'}));
  await act(async()=>{root=create(React.createElement(ConversationExport,{session,state:{view:{}},act:async(name,args)=>{calls.push({name,args});if(name==='session.exportDeliver')throw Error('Clipboard denied');return {accepted:true,result:snapshot}}}))});
  await act(async()=>button(root,'Preview Markdown').props.onClick());
  await act(async()=>button(root,'Copy Markdown').props.onClick());
  assert.match(JSON.stringify(root.toJSON()),/Clipboard denied/);
  assert.equal(root.root.findByProps({'aria-label':'Reviewed Markdown'}).props.value,'Frozen synthetic bytes');
  await act(async()=>root.root.findAllByType('input')[0].props.onChange({target:{checked:true}}));
  assert.equal(button(root,'Copy Markdown'),undefined);assert.equal(calls.filter(row=>row.name==='session.exportDeliver').length,1);
 }finally{globalThis.fetch=old;if(root)await act(async()=>root.unmount())}
});

test('E03.export.boundaries exclude tool and streaming rows; missing message and delivery status remain explicit',async()=>{
 const old=globalThis.fetch;let root;const calls=[];
 try{
  globalThis.fetch=async()=>new Response(JSON.stringify({content:'Exact ready snapshot'}));
  const action=async(name,args)=>{calls.push({name,args});if(args.fromMessageId==='missing')throw Error('The selected starting message is unavailable.');return {accepted:true,result:snapshot}};
  await act(async()=>{root=create(React.createElement(ConversationExport,{session,state:{view:{}},act:action}))});
  await change(root,'Export scope','from');
  assert.deepEqual(root.root.findByProps({'aria-label':'Starting message'}).findAllByType('option').map(row=>row.props.value),['m1','m2']);
  await change(root,'Starting message','missing');await act(async()=>button(root,'Preview Markdown').props.onClick());
  assert.match(JSON.stringify(root.toJSON()),/starting message is unavailable/);assert.equal(button(root,'Copy Markdown'),undefined);
  await change(root,'Starting message','m1');await act(async()=>button(root,'Preview Markdown').props.onClick());
  for(const status of ['pending','error','ready']){
   await act(async()=>root.update(React.createElement(ConversationExport,{session,state:{view:{conversationExport:{sessionId:session.id,status,message:'Synthetic delivery '+status}}},act:action})));
   if(status==='pending')assert.match(JSON.stringify(root.toJSON()),/Delivering reviewed export/);
   else assert.match(JSON.stringify(root.toJSON()),new RegExp('Synthetic delivery '+status));
  }
  assert.ok(calls.every(row=>row.name==='session.export'));
 }finally{globalThis.fetch=old;if(root)await act(async()=>root.unmount())}
});

const release=(id,extra={})=>({id,siteId:'synthetic-site',manifestDigest:id.repeat(16),createdAt:id,files:[{path:'index.html',size:5,sha256:'a'.repeat(64)}],totalBytes:5,...extra});
function publishingPeer({ssh=false,inspected=true,selectedRevision=2,siteStatus='running',mode='success'}={}){
 const target={id:'inert-ssh',kind:'ssh',label:'Inert fixture target',revision:2,hostname:'example.invalid',python:'/inert/python',socketPath:'/inert/socket',expectedBind:'127.0.0.1',...(inspected?{inspection:{revision:2,serviceId:'fixture-service',capabilities:{accessPolicy:'loopback-only',bind:'127.0.0.1',authentication:'fixture'}}}:{})};
 const registry={targets:[{id:'loopback',kind:'loopback',label:'Inert loopback'},target],selectedTargetId:ssh?target.id:'loopback',selectedTargetRevision:selectedRevision,selectedServiceId:'fixture-service'};
 const data={sites:[{id:'synthetic-site',status:siteStatus,revision:7,releaseId:'release-new',previousReleaseId:'release-old',accessPolicy:'loopback-only'}],releases:[release('release-new',{review:{note:'Reviewed exact new release'}}),release('release-old')],receipts:[],target:{accessPolicy:'loopback-only'}};
 const calls=[];let behavior=mode;
 const act=async(name,args)=>{
  calls.push({name,args:structuredClone(args)});
  if(name==='publishing.target.list')return {accepted:true,result:structuredClone(registry)};
  if(name==='publishing.list')return {accepted:true,result:structuredClone(data)};
  if(name==='publishing.status'||name==='publishing.logs')return {accepted:true,result:{siteId:args.siteId,status:siteStatus,lines:['Synthetic retained log']}};
  if(behavior==='lost')throw Error('Synthetic acknowledgement lost');
  if(behavior==='409')throw Object.assign(Error('Synthetic retry rejected without final receipt'),{status:409});
  if(behavior==='none')return {accepted:true,result:{accepted:false,effect:'none',reason:'Fixture refuses all real effects'}};
  if(name.startsWith('publishing.target.')){
   if(name==='publishing.target.select'){registry.selectedTargetId=args.targetId;registry.selectedTargetRevision=args.expectedRevision}
   if(name==='publishing.target.remove')registry.targets=registry.targets.filter(row=>row.id!==args.targetId);
   if(name==='publishing.target.save'){const row={...target,...args,id:args.targetId,revision:args.expectedRevision+1};registry.targets=registry.targets.filter(t=>t.id!==row.id).concat(row)}
   if(name==='publishing.target.inspect')registry.targets.find(t=>t.id===args.targetId).inspection=target.inspection;
   return {accepted:true,result:structuredClone(registry)};
  }
  if(name==='publishing.build'){const row=release('new-capture');data.releases.push(row);return {accepted:true,result:row}}
  return {accepted:true,result:{state:behavior==='unknown'?'unknown':'succeeded',requestId:args.requestId}};
 };
 return {act,calls,registry,data,mode:value=>behavior=value,mutations:()=>calls.filter(row=>!['publishing.target.list','publishing.list','publishing.status','publishing.logs'].includes(row.name))};
}
async function mountPublishing(peer,id){let root;await act(async()=>{root=create(React.createElement(PublishingSettings,{session:{id},act:peer.act}))});return root}
async function chooseRelease(root,id='release-new'){
 await field(root,'publishing-site','synthetic-site');await field(root,'publishing-release',id);
}

for(const action of ['publishing.preview','publishing.review','publishing.deploy','publishing.rollback','publishing.stop','publishing.remove'])test('E03.publishing.inert.'+action,async()=>{
 const peer=publishingPeer({ssh:true});const root=await mountPublishing(peer,'fixture-'+action);
 try{
  await chooseRelease(root);
  if(action==='publishing.review')await field(root,'publishing-note','Review only these bytes');
  await invoke(root,action);
  const sent=peer.mutations().find(row=>row.name===action);assert.ok(sent);
  assert.equal(sent.args.targetId,'inert-ssh');assert.equal(sent.args.targetRevision,2);assert.equal(sent.args.serviceId,'fixture-service');assert.ok(sent.args.requestId);
  if(['publishing.deploy','publishing.rollback','publishing.stop','publishing.remove'].includes(action)){assert.equal(sent.args.expectedRevision,7);assert.equal(sent.args.siteId,'synthetic-site')}
  if(['publishing.preview','publishing.review','publishing.deploy'].includes(action))assert.equal(sent.args.releaseId,'release-new');
  if(action==='publishing.rollback')assert.equal(sent.args.releaseId,'release-old');
  assert.equal(peer.mutations().length,1,'fixture records one explicit intent; no actual service exists');
 }finally{await act(async()=>root.unmount())}
});

test('E03.publishing.release switch drops local review text and unreviewed release cannot deploy',async()=>{
 const peer=publishingPeer(),root=await mountPublishing(peer,'release-switch');
 try{
  await chooseRelease(root);await field(root,'publishing-note','Unsent new release note');
  await field(root,'publishing-release','release-old');
  assert.equal(root.root.findByProps({id:'publishing-note'}).props.value,'');
  assert.equal(button(root,'Deploy reviewed release').props.disabled,true);
  assert.match(JSON.stringify(root.toJSON()),/index.html/);assert.match(JSON.stringify(root.toJSON()),/Not reviewed/);
  assert.equal(peer.mutations().length,0);
 }finally{await act(async()=>root.unmount())}
});

test('E03.publishing.target revision changed or uninspected prevents lifecycle admission',async()=>{
 for(const options of [{ssh:true,selectedRevision:1},{ssh:true,inspected:false}]){
  const peer=publishingPeer(options),root=await mountPublishing(peer,'target-not-ready-'+JSON.stringify(options));
  try{
   assert.equal(button(root,'Capture release').props.disabled,true);
   await chooseRelease(root);
   assert.equal(button(root,'Deploy reviewed release').props.disabled,true);assert.equal(button(root,'Roll back to previous release').props.disabled,true);
   assert.match(JSON.stringify(root.toJSON()),/Inspect and select this exact target/);
   assert.equal(peer.mutations().length,0);
  }finally{await act(async()=>root.unmount())}
 }
});

test('E03.publishing.lost response remount and explicit retry preserve target/release/request despite selected-target drift',async()=>{
 const peer=publishingPeer({ssh:true,mode:'lost'}),id='publishing-exact-retry';let root=await mountPublishing(peer,id);
 try{
  await chooseRelease(root);await invoke(root,'publishing.deploy');const first=peer.mutations()[0];
  await act(async()=>root.unmount());peer.registry.selectedTargetId='loopback';
  root=await mountPublishing(peer,id);assert.equal(peer.mutations().length,1,'remount reads only');
  peer.mode('409');await act(async()=>button(root,'Retry exact request').props.onClick());
  assert.deepEqual(peer.mutations().at(-1),first,'HTTP409 after lost effect cannot invent a new request');
  assert.ok(button(root,'Retry exact request'));assert.equal(button(root,'Capture release').props.disabled,true);
  peer.mode('success');await act(async()=>button(root,'Retry exact request').props.onClick());
  assert.deepEqual(peer.mutations().at(-1),first);assert.equal(button(root,'Retry exact request'),undefined);
 }finally{await act(async()=>root.unmount())}
});

test('E03.publishing.unknown acknowledge is local only; retained running liveness is not proof',async()=>{
 const peer=publishingPeer({mode:'unknown'}),root=await mountPublishing(peer,'unknown-local-ack');
 try{
  await chooseRelease(root);await invoke(root,'publishing.preview');
  const before=peer.mutations().length;await act(async()=>button(root,'Acknowledge unknown outcome').props.onClick());
  assert.equal(peer.mutations().length,before);assert.match(JSON.stringify(root.toJSON()),/does not|Unknown outcome acknowledged/);
  await invoke(root,'publishing.status');await invoke(root,'publishing.logs');
  assert.match(JSON.stringify(root.toJSON()),/Synthetic retained log/);assert.equal(peer.mutations().length,before);
 }finally{await act(async()=>root.unmount())}
});

test('E03.publishing.no effect admission and unavailable historical service never imply live success',async()=>{
 const peer=publishingPeer({mode:'none'}),root=await mountPublishing(peer,'effect-none');
 try{
  await chooseRelease(root);await invoke(root,'publishing.deploy');
  assert.match(JSON.stringify(root.toJSON()),/Fixture refuses all real effects/);assert.equal(button(root,'Retry exact request'),undefined);
  peer.data.availability={available:false,reason:'Synthetic service unreachable'};peer.data.historicalOnly=true;peer.data.liveness='unconfirmed';
  await invoke(root,'publishing.list');
  assert.equal(root.root.findAllByProps({'data-action':'publishing.deploy'}).length,0);
  assert.match(JSON.stringify(root.toJSON()),/Saved URLs and running states do not prove current listeners/);
 }finally{await act(async()=>root.unmount())}
});

for(const stateName of ['open','closed'])test('E03.feedback.lifecycle.'+stateName+' saves exact intent before inert effect and fences stale read',async()=>{
 let root,state={view:{},feedback:{followups:[]}},rejectSave=false;const calls=[];
 const report={feedbackId:'synthetic-'+stateName,requestId:'read-1',revision:'revision-1',state:stateName};
 const action=async(name,args)=>{
  calls.push({name,args:structuredClone(args)});
  if(name==='view.update'){if(rejectSave)return {accepted:false};state={...state,view:{...state.view,...args.patch}};root.update(React.createElement(FeedbackStateControl,{state,report,act:action}));return {accepted:true}}
  throw Error('Synthetic effect outcome lost');
 };
 try{
  await act(async()=>{root=create(React.createElement(FeedbackStateControl,{state,report,act:action}))});
  rejectSave=true;await act(async()=>root.root.findByType('button').props.onClick());assert.equal(calls.filter(row=>row.name!=='view.update').length,0);
  rejectSave=false;await act(async()=>root.root.findByType('button').props.onClick());
  const expectedAction=stateName==='open'?'feedback.close':'feedback.reopen',first=calls.find(row=>row.name===expectedAction);
  assert.equal(first.args.feedbackId,report.feedbackId);assert.equal(first.args.expectedRevision,'revision-1');assert.ok(first.args.requestId);
  await act(async()=>root.unmount());await act(async()=>{root=create(React.createElement(FeedbackStateControl,{state,report,act:action}))});
  await act(async()=>root.root.findByType('button').props.onClick());assert.deepEqual(calls.filter(row=>row.name===expectedAction).map(row=>row.args),[first.args,first.args]);
  state={...state,feedback:{followups:[{requestId:first.args.requestId,status:'unknown',message:'Synthetic unknown saved outcome'}]}};
  await act(async()=>root.update(React.createElement(FeedbackStateControl,{state,report,act:action})));
  assert.equal(root.root.findByType('button').props.disabled,true);assert.match(JSON.stringify(root.toJSON()),/Refresh the report/);
  const before=calls.length;
  await act(async()=>root.update(React.createElement(FeedbackStateControl,{state,report:{...report,requestId:'new-read',state:stateName==='open'?'closed':'open'},act:action})));
  assert.equal(root.root.findByType('button').props.disabled,false);
  assert.equal(text(root.root.findByType('button')),stateName==='open'?'Reopen my report':'Close my report');
  assert.equal(calls.length,before,'fresh read releases the stale gate without a state mutation');
 }finally{if(root)await act(async()=>root.unmount())}
});

test('E03.feedback.unknown reconcile reads original identity without resubmission',async()=>{
 let root;const calls=[];
 try{
  const state={feedback:{requests:[{requestId:'original-unknown',title:'Synthetic original',status:'unknown'},{requestId:'another-unknown',title:'Another original',status:'unknown'},...['submitted','failed'].map(status=>({requestId:status,title:status,status}))]}};
  const action=async(name,args)=>{calls.push({name,args});return {accepted:true}};
  await act(async()=>{root=create(React.createElement(FeedbackReconcile,{state,act:action}))});
  assert.equal(root.root.findAllByProps({'data-action':'feedback.reconcile'}).length,2);
  await act(async()=>root.root.findAllByProps({'data-action':'feedback.reconcile'})[0].props.onClick());
  assert.equal(calls.length,1);assert.equal(calls[0].name,'feedback.reconcile');assert.equal(calls[0].args.feedbackId,'original-unknown');assert.ok(calls[0].args.requestId);
  await act(async()=>root.update(React.createElement(FeedbackReconcile,{state:{...state,feedback:{...state.feedback,followups:[{requestId:'foreign-read',status:'submitted',message:'FOREIGN RESULT'}]}},act:action})));
  assert.doesNotMatch(JSON.stringify(root.toJSON()),/FOREIGN RESULT/);
  await act(async()=>root.update(React.createElement(FeedbackReconcile,{state:{...state,feedback:{...state.feedback,followups:[{requestId:calls[0].args.requestId,status:'submitted',message:'Matching original read result'}]}},act:action})));
  assert.match(JSON.stringify(root.toJSON()),/Matching original read result/);assert.equal(calls.length,1);
 }finally{if(root)await act(async()=>root.unmount())}
});

test('E03.feedback.comment pages keep exact report identity and expose correct previous/next controls',async()=>{
 let root;const calls=[];
 let state={view:{feedbackFollowupDraft:{feedbackId:'report-pages',body:'Unsent note'}},feedback:{requests:[{requestId:'report-pages',status:'submitted',title:'Pages'}],followups:[]}};
 const action=async(name,args)=>{
  calls.push({name,args:structuredClone(args)});
  if(name==='view.update')state={...state,view:{...state.view,...args.patch}};
  if(name==='feedback.get')state={...state,feedback:{...state.feedback,report:{feedbackId:'report-pages',requestId:args.requestId,title:'Pages',body:'Original',editableTitle:'Pages',editableBody:'Original',state:'open',url:'/inert',comments:[{id:args.page,body:'Page '+args.page,author:{login:'synthetic'}}],page:args.page,hasMore:args.page<3}}};
  root.update(React.createElement(FeedbackFollowup,{state,act:action}));return {accepted:true};
 };
 try{
  await act(async()=>{root=create(React.createElement(FeedbackFollowup,{state,act:action}))});
  await act(async()=>button(root,'Refresh report').props.onClick());assert.equal(button(root,'Previous comments'),undefined);
  await act(async()=>button(root,'More comments').props.onClick());assert.ok(button(root,'Previous comments'));
  await act(async()=>button(root,'More comments').props.onClick());assert.equal(button(root,'More comments'),undefined);
  await act(async()=>button(root,'Previous comments').props.onClick());
  assert.deepEqual(calls.filter(row=>row.name==='feedback.get').map(row=>[row.args.feedbackId,row.args.page]),[['report-pages',1],['report-pages',2],['report-pages',3],['report-pages',2]]);
  assert.match(JSON.stringify(root.toJSON()),/Page 2/);assert.doesNotMatch(JSON.stringify(root.toJSON()),/Page 3/);
  assert.equal(root.root.findByProps({id:'feedback-comment'}).props.value,'Unsent note');
  assert.equal(calls.some(row=>row.name==='feedback.comment'),false);
 }finally{if(root)await act(async()=>root.unmount())}
});

test('E03.feedback.new comment after unknown is explicit, empty, and does not resend the old request',async()=>{
 let root;const calls=[],pending={requestId:'old-unknown',feedbackId:'report',body:'Old uncertain text'};
 let state={view:{feedbackFollowupDraft:{feedbackId:'report',body:pending.body,pending}},feedback:{requests:[{requestId:'report',status:'submitted',title:'Original'}],followups:[{...pending,status:'unknown',message:'Delivery unknown',url:'/inert'}]}};
 const action=async(name,args)=>{calls.push({name,args:structuredClone(args)});if(name==='view.update'){state={...state,view:{...state.view,...args.patch}};root.update(React.createElement(FeedbackFollowup,{state,act:action}))}return {accepted:true}};
 try{
  await act(async()=>{root=create(React.createElement(FeedbackFollowup,{state,act:action}))});
  assert.equal(button(root,'Send comment'),undefined);
  await act(async()=>button(root,'New comment').props.onClick());
  assert.equal(root.root.findByProps({id:'feedback-comment'}).props.value,'');
  assert.equal(calls.filter(row=>row.name==='feedback.comment').length,0);
  await field(root,'feedback-comment','New deliberate comment');
  await act(async()=>root.root.findByProps({'data-action':'feedback.comment',type:'submit'}).parent.props.onSubmit({preventDefault(){}}));
  const sent=calls.find(row=>row.name==='feedback.comment').args;
  assert.notEqual(sent.requestId,pending.requestId);assert.equal(sent.body,'New deliberate comment');
 }finally{if(root)await act(async()=>root.unmount())}
});

for(const privateRepo of [false,true])test('E03.feedback.files exact destination, manifest, frozen retry and unknown read-only check private='+privateRepo,async()=>{
 const files=[{id:'a'.repeat(32),name:'reviewed.txt',mime:'text/plain',size:3,sha256:'b'.repeat(64),url:'/inert-file'}];
 const review={requestId:'exact-review',feedbackId:'report-files',action:'feedback.attachments.review',status:'completed',message:'Exact review',
  review:{url:'https://github.com/microsoft/amplifier-unified/issues/42',issueId:42,repository:{id:101,full_name:'microsoft/amplifier-unified',private:privateRepo},account:{id:7,login:'synthetic-user'},manifest:files.map(({url,...row})=>row),disclosure:'Synthetic destination; retention applies.'}};
 let root,saved={ownerClientId:'client-files',reviewRequestId:review.requestId,comment:'Only this file comment'};
 let state={client:{id:'client-files'},feedback:{attachmentDrafts:{'report-files':files},additions:[review]}};
 const calls=[];const save=async next=>{saved=next};
 const action=async(name,args)=>{calls.push({name,args:structuredClone(args)});if(name==='feedback.attachments.add')throw Error('Synthetic lost upload acknowledgement');return {accepted:true}};
 const props=()=>({feedbackId:'report-files',state,act:action,saved,save});
 try{
  await act(async()=>{root=create(React.createElement(FeedbackFiles,props()))});
  const frozen=root.root.findByProps({'aria-label':'Frozen file review'}),rendered=text(frozen);
  assert.ok(rendered.includes(`Repository microsoft/amplifier-unified (ID 101) · ${privateRepo?'Private':'Public — anyone can read'} · Issue ID 42`));
  assert.ok(rendered.includes('GitHub account synthetic-user (ID 7)'));
  assert.ok(rendered.includes('reviewed.txt · text/plain · 3 bytes'));
  assert.ok(rendered.includes('SHA256 '+'b'.repeat(64)));
  assert.ok(rendered.includes(review.review.disclosure));
  assert.equal(frozen.findByType('a').props.href,review.review.url);
  assert.equal(button(root,'Add reviewed files').props.disabled,true);
  await act(async()=>root.root.findByProps({type:'checkbox'}).props.onChange({target:{checked:true}}));
  await act(async()=>button(root,'Add reviewed files').props.onClick());
  const first=calls.find(row=>row.name==='feedback.attachments.add').args;
  assert.deepEqual(first.confirmedFiles,[{id:files[0].id,sha256:files[0].sha256}]);
  assert.equal(first.feedbackId,'report-files');assert.equal(first.reviewRequestId,'exact-review');assert.equal(first.comment,'Only this file comment');
  await act(async()=>button(root,'Check same file request').props.onClick());assert.deepEqual(calls.at(-1).args,first);
  state={...state,feedback:{...state.feedback,additions:[review,{...first,action:'feedback.attachments.add',status:'unknown',message:'Synthetic unknown',filesStored:false}]}};
  await act(async()=>root.update(React.createElement(FeedbackFiles,props())));
  assert.equal(button(root,'Add reviewed files'),undefined);assert.equal(button(root,'Start a new file draft'),undefined);
  await act(async()=>button(root,'Check file delivery (read only)').props.onClick());
  assert.equal(calls.at(-1).name,'feedback.attachments.reconcile');assert.equal(calls.at(-1).args.additionRequestId,first.requestId);
  assert.equal(calls.filter(row=>row.name==='feedback.attachments.add').length,2);
 }finally{if(root)await act(async()=>root.unmount())}
});

test('E03.feedback.files hash mismatch disables consent and saved addition history survives a new draft',async()=>{
 const file={id:'a'.repeat(32),name:'stored.txt',mime:'text/plain',size:3,sha256:'b'.repeat(64),url:'/inert-file'};
 const {url,...manifest}=file;
 const review={requestId:'history-review',feedbackId:'report-history',action:'feedback.attachments.review',status:'completed',review:{url:'https://github.com/microsoft/amplifier-unified/issues/42',issueId:42,repository:{id:101,full_name:'microsoft/amplifier-unified',private:true},account:{id:7,login:'fixture'},manifest:[manifest],disclosure:'Synthetic review'}};
 let root,saved={reviewRequestId:review.requestId},state={client:{id:'client-history'},feedback:{attachmentDrafts:{'report-history':[file]},additions:[review]}};
 const calls=[],save=async next=>{saved=next},action=async(name,args)=>{calls.push({name,args});return {accepted:true}},props=()=>({feedbackId:'report-history',state,act:action,saved,save});
 try{
  await act(async()=>{root=create(React.createElement(FeedbackFiles,props()))});
  assert.equal(root.root.findByProps({type:'checkbox'}).props.disabled,false,'positive control has exact five-field manifest');
  state={...state,feedback:{...state.feedback,additions:[{...review,review:{...review.review,manifest:[{...manifest,sha256:'c'.repeat(64)}]}}]}};
  await act(async()=>root.update(React.createElement(FeedbackFiles,props())));
  assert.equal(root.root.findByProps({type:'checkbox'}).props.disabled,true);assert.equal(button(root,'Add reviewed files').props.disabled,true);
  const receipt={requestId:'stored-history',feedbackId:'report-history',action:'feedback.attachments.add',status:'submitted',message:'Saved synthetic upload',attachments:[file],commentUrl:'/inert-comment'};
  saved={pending:{requestId:receipt.requestId,feedbackId:receipt.feedbackId},comment:'Old'};state={...state,feedback:{...state.feedback,additions:[receipt]}};
  await act(async()=>root.unmount());await act(async()=>{root=create(React.createElement(FeedbackFiles,props()))});
  await act(async()=>button(root,'Start a new file draft').props.onClick());
  await act(async()=>root.update(React.createElement(FeedbackFiles,props())));
  const history=root.root.findByProps({'aria-label':'Saved file addition history'});
  assert.match(text(history),/stored-history.*submitted.*Saved synthetic upload/);
  assert.ok(history.findAllByType('a').some(row=>row.props.href==='/inert-comment'));
  assert.equal(saved.pending,undefined);assert.equal(saved.comment,'');assert.equal(calls.length,0);
 }finally{if(root)await act(async()=>root.unmount())}
});

for(const status of ['submitted','unknown','failed'])test('E03.feedback.correction terminal close and fresh draft resets consent '+status,async()=>{
 const report={feedbackId:'correction-'+status,requestId:'current-read',editableTitle:'Current title',editableBody:'Current body',url:'/inert'};
 let root,state={view:{feedbackCorrectionDraft:{feedbackId:report.feedbackId,title:'Previous title',body:'Previous body',pending:{requestId:'old-correction'}}},feedback:{followups:[{requestId:'old-correction',status,message:'Original correction '+status}]}};
 const calls=[],action=async(name,args)=>{calls.push({name,args});if(name==='view.update'){state={...state,view:{...state.view,...args.patch}};root.update(React.createElement(FeedbackCorrection,{state,report,act:action}))}return {accepted:true}};
 try{
  await act(async()=>{root=create(React.createElement(FeedbackCorrection,{state,report,act:action}))});
  assert.equal(button(root,'Publish correction comment'),undefined);assert.match(JSON.stringify(root.toJSON()),/Original correction/);
  await act(async()=>button(root,'Close correction draft').props.onClick());
  await act(async()=>button(root,'Draft a correction').props.onClick());
  assert.equal(state.view.feedbackCorrectionDraft.title,report.editableTitle);assert.equal(state.view.feedbackCorrectionDraft.body,report.editableBody);
  assert.equal(state.view.feedbackCorrectionDraft.readRequestId,report.requestId);assert.equal(state.view.feedbackCorrectionDraft.pending,undefined);
  assert.ok(calls.every(row=>row.name==='view.update'));assert.equal(root.root.findAllByProps({type:'checkbox'}).length,0);
 }finally{if(root)await act(async()=>root.unmount())}
});

test('E03.feedback.warned excerpt requires both acknowledgements and explicit retry retains exact stage identity',async()=>{
 let root;const calls=[],staged=[];
 const state={selectedSessionId:session.id,sessions:[session]};
 const review={snapshotId:'warned-snapshot',reviewId:'warned-review',text:'Synthetic excerpt',visibility:'private',repository:'synthetic/private',summary:{messageCount:1},bytes:18,filename:'excerpt.md',redactions:[{kind:'Credential',count:1}],warnings:['Review the synthetic warning'],requiresExtraReview:true};
 const action=async(name,args)=>{calls.push({name,args});return {accepted:true,result:name==='session.export'?{snapshotId:review.snapshotId}:review}};
 try{
  await act(async()=>{root=create(React.createElement(FeedbackExcerpt,{state,act:action,onStage:async args=>{staged.push(structuredClone(args));throw Error('Synthetic lost local staging acknowledgement')}}))});
  await act(async()=>button(root,'Attach transcript excerpt').props.onClick());
  await act(async()=>button(root,'Preview selected excerpt').props.onClick());
  const boxes=root.root.findAllByProps({type:'checkbox'});
  await act(async()=>boxes[0].props.onChange({target:{checked:true}}));assert.equal(button(root,'Attach reviewed excerpt').props.disabled,true);
  await act(async()=>boxes[1].props.onChange({target:{checked:true}}));
  await act(async()=>button(root,'Attach reviewed excerpt').props.onClick());
  await act(async()=>button(root,'Attach reviewed excerpt').props.onClick());
  assert.equal(staged.length,2);assert.deepEqual(staged[0],staged[1]);assert.equal(staged[0].reviewId,'warned-review');assert.equal(staged[0].acknowledgeWarnings,true);
  await change(root,'Excerpt start','m1');assert.equal(button(root,'Attach reviewed excerpt'),undefined);
  assert.equal(calls.some(row=>row.name==='feedback.submit'),false);
 }finally{if(root)await act(async()=>root.unmount())}
});

test('E03.publishing.target configuration edits save fields/revision, inspect/select exact identity, and remove only configuration',async()=>{
 const peer=publishingPeer(),root=await mountPublishing(peer,'target-config-fields');
 try{
  const group=root.root.findByProps({'aria-label':'Target inert-ssh'});await act(async()=>group.findAllByType('button').find(row=>text(row)==='Edit target').props.onClick());
  assert.equal(root.root.findByProps({id:'publishing-target-hostname'}).props.value,'example.invalid');
  await field(root,'publishing-target-label','Updated inert label');await invoke(root,'publishing.target.save');
  const saved=peer.mutations().find(row=>row.name==='publishing.target.save');assert.equal(saved.args.expectedRevision,2);assert.equal(saved.args.label,'Updated inert label');assert.equal(saved.args.socketPath,'/inert/socket');
  await act(async()=>button(root,'Clear target form').props.onClick());assert.equal(root.root.findByProps({id:'publishing-target-targetId'}).props.value,'');
  const current=root.root.findByProps({'aria-label':'Target inert-ssh'});
  await act(async()=>current.findAllByProps({'data-action':'publishing.target.inspect'})[0].props.onClick());
  const inspected=peer.mutations().find(row=>row.name==='publishing.target.inspect');assert.equal(inspected.args.expectedRevision,3);
  // Restore a synthetic complete service inspection for revision3.
  peer.registry.targets.find(row=>row.id==='inert-ssh').inspection={revision:3,serviceId:'fixture-service',capabilities:{accessPolicy:'loopback-only'}};
  await invoke(root,'publishing.list');
  await act(async()=>root.root.findByProps({'aria-label':'Target inert-ssh'}).findByProps({'data-action':'publishing.target.select'}).props.onClick());
  const selected=peer.mutations().find(row=>row.name==='publishing.target.select');assert.equal(selected.args.serviceId,'fixture-service');assert.equal(selected.args.expectedRevision,3);
  assert.equal(root.root.findByProps({'aria-label':'Target inert-ssh'}).findByProps({'data-action':'publishing.target.remove'}).props.disabled,true,'selected target configuration cannot be removed');
  await act(async()=>root.root.findByProps({'aria-label':'Target loopback'}).findByProps({'data-action':'publishing.target.select'}).props.onClick());
  await act(async()=>root.root.findByProps({'aria-label':'Target inert-ssh'}).findByProps({'data-action':'publishing.target.remove'}).props.onClick());
  const removed=peer.mutations().find(row=>row.name==='publishing.target.remove');
  assert.equal(removed.args.targetId,'inert-ssh');assert.equal(removed.args.expectedRevision,3);
  assert.match(JSON.stringify(root.toJSON()),/Existing remote sites were not stopped/);
  assert.equal(root.root.findAllByProps({'aria-label':'Target inert-ssh'}).length,0);
  assert.ok(peer.mutations().every(row=>row.name.startsWith('publishing.target.')));
 }finally{if(root)await act(async()=>root.unmount())}
});

test('E03.publishing.capture trims source/site and selects the exact new inert release',async()=>{
 const peer=publishingPeer({ssh:true}),root=await mountPublishing(peer,'capture-inert');
 try{
  await field(root,'publishing-site','  synthetic-site  ');await field(root,'publishing-source','  synthetic/dist  ');
  await invoke(root,'publishing.build');
  const sent=peer.mutations()[0];assert.equal(sent.name,'publishing.build');
  assert.equal(sent.args.siteId,'synthetic-site');assert.equal(sent.args.sourcePath,'synthetic/dist');
  assert.equal(sent.args.targetId,'inert-ssh');assert.equal(sent.args.targetRevision,2);assert.equal(sent.args.serviceId,'fixture-service');assert.ok(sent.args.requestId);
  assert.equal(root.root.findByProps({id:'publishing-release'}).props.value,'new-capture');
  assert.ok(text(root.root.findByProps({'aria-label':'Selected release'})).includes('new-capture'.repeat(16)));
  assert.equal(peer.mutations().length,1);
 }finally{await act(async()=>root.unmount())}
});

test('E03.publishing.malformed capture retains exact original request for explicit retry only',async()=>{
 const peer=publishingPeer(),calls=peer.calls,base=peer.act;
 peer.act=async(name,args)=>{if(name==='publishing.build'){calls.push({name,args:structuredClone(args)});return {accepted:true,result:{}}}return base(name,args)};
 let root=await mountPublishing(peer,'malformed-capture');
 try{
  await field(root,'publishing-site','synthetic-site');await field(root,'publishing-source','synthetic/dist');await invoke(root,'publishing.build');
  const first=peer.mutations()[0];assert.match(JSON.stringify(root.toJSON()),/no complete publishing receipt/);
  await act(async()=>root.unmount());root=await mountPublishing(peer,'malformed-capture');
  assert.equal(peer.mutations().length,1);
  await act(async()=>button(root,'Retry exact request').props.onClick());assert.deepEqual(peer.mutations()[1],first);
 }finally{if(root)await act(async()=>root.unmount())}
});

for(const status of ['nonmatching','running','unknown','succeeded','failed'])test('E03.publishing.saved exact receipt reconciliation '+status,async()=>{
 const peer=publishingPeer({mode:'lost'}),root=await mountPublishing(peer,'receipt-'+status);
 try{
  await chooseRelease(root);await invoke(root,'publishing.deploy');
  const first=peer.mutations()[0];
  peer.data.receipts=[{id:'receipt-'+status,requestId:status==='nonmatching'?'other-request':first.args.requestId,state:status==='nonmatching'?'succeeded':status,error:status==='failed'?'Synthetic final failure':undefined}];
  if(status==='running'){peer.data.historicalOnly=true;peer.data.liveness='unconfirmed'}
  await invoke(root,'publishing.list');
  const pending=root.root.findAllByProps({'aria-label':'Unconfirmed publishing request'});
  assert.equal(pending.length,['succeeded','failed'].includes(status)?0:1);
  if(status==='running')assert.match(JSON.stringify(root.toJSON()),/Historical saved state.*current progress is unconfirmed/);
  if(status==='unknown')assert.ok(button(root,'Acknowledge unknown outcome'));
  if(status==='succeeded')assert.match(JSON.stringify(root.toJSON()),/saved receipt confirms this request succeeded/);
  if(status==='failed')assert.match(JSON.stringify(root.toJSON()),/Synthetic final failure/);
  assert.equal(peer.mutations().length,1,'inspection never resends the mutation');
 }finally{await act(async()=>root.unmount())}
});

for(const status of ['unknown','stopped','removed'])test('E03.publishing.site lifecycle gates '+status,async()=>{
 const peer=publishingPeer({siteStatus:status}),root=await mountPublishing(peer,'site-gates-'+status);
 try{
  await chooseRelease(root);
  if(status==='unknown')assert.equal(button(root,'Deploy reviewed release').props.disabled,true);
  if(['stopped','removed'].includes(status))assert.equal(button(root,'Stop site').props.disabled,true);
  if(status==='removed')assert.equal(button(root,'Remove site').props.disabled,true);
  delete peer.data.sites[0].previousReleaseId;await invoke(root,'publishing.list');
  assert.equal(button(root,'Roll back to previous release'),undefined);
  await invoke(root,'publishing.status');await invoke(root,'publishing.logs');
  for(const call of peer.calls.filter(row=>['publishing.status','publishing.logs'].includes(row.name))){assert.equal(call.args.siteId,'synthetic-site');assert.equal(call.args.targetId,'loopback')}
  assert.equal(peer.mutations().length,0);
 }finally{await act(async()=>root.unmount())}
});
