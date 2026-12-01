// N25 only: finite new leaves. Inert component tier, not host/account acceptance.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act as actRender} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {FeedbackPanel,FeedbackDiagnostics,LocalFeedbackReport,FeedbackNotice}=await server.ssrLoadModule('/src/feedback.jsx');
const {FeedbackExcerpt}=await server.ssrLoadModule('/src/feedback-excerpt.jsx');
const {FeedbackFiles,FeedbackFollowup}=await server.ssrLoadModule('/src/feedback-followup.jsx');
const {FeedbackCorrection}=await server.ssrLoadModule('/src/feedback-edits.jsx');
test.after(()=>server.close());globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const base=()=>({selectedSessionId:'chat-a',client:{id:'client-a'},view:{feedbackDraft:{title:'T',body:'B',category:'bug',attachments:[]}},feedback:{requests:[],followups:[],additions:[]}});
const text=root=>JSON.stringify(root.toJSON());
const button=(root,label)=>root.root.findAllByType('button').find(node=>node.children.join('')===label);
const click=async(root,label)=>actRender(async()=>button(root,label).props.onClick());
const unmount=async root=>actRender(async()=>root.unmount());
const mount=async(type,props)=>{let root;await actRender(async()=>{root=create(React.createElement(type,props))});return root};
const excerptState=(messages=[])=>({...base(),sessions:[{id:'chat-a',messages}]});
const goodReview=(extra={})=>({reviewId:'review-fixture',snapshotId:'snapshot-fixture',text:'safe literal',filename:'excerpt.md',bytes:12,repository:'microsoft/amplifier-unified',visibility:'private',summary:{messageCount:1},redactions:[],warnings:[],requiresExtraReview:false,...extra});
const message=(id,role='user',streaming=false)=>({id,role,streaming,text:id});

test('FB.01 all categories and exact native length/trim constraints; refused save retains draft',async()=>{
 for(const category of ['bug','idea','question','other']){
  const state=base();state.view.feedbackDraft.category=category;const calls=[];
  const root=await mount(FeedbackPanel,{state,act:async(a,b)=>{calls.push({a,b});return {accepted:false}}});
  assert.equal(root.root.findByProps({id:'feedback-category'}).props.value,category);
  assert.equal(text(root).includes('feedback-reproduction-help'),category==='bug');
  assert.equal(root.root.findByProps({id:'feedback-title'}).props.maxLength,200);
  assert.equal(root.root.findByProps({id:'feedback-body'}).props.maxLength,16000);
  for(const [id,value] of [['feedback-title',' '],['feedback-title','界'.repeat(200)],['feedback-body','\t'],['feedback-body','界'.repeat(16000)]]){
   await actRender(async()=>root.root.findByProps({id}).props.onChange({target:{value}}));
   assert.equal(root.root.findByProps({id}).props.value,value);
   if(!value.trim())assert.equal(root.root.findByProps({type:'submit'}).props.disabled,true);
  }
  await unmount(root);assert.ok(calls.every(row=>row.a==='view.update'));
 }
});

test('FB.11 unreadable/missing/false durable ACK never dispatches initial submit',async()=>{
 for(const ack of [{},null,{accepted:false}]){
  const state=base(),calls=[];
  const root=await mount(FeedbackPanel,{state,act:async(a,b)=>{calls.push({a,b});return ack}});
  await actRender(async()=>root.root.findByType('form').props.onSubmit({preventDefault(){}}));
  assert.equal(calls.filter(row=>row.a==='feedback.submit').length,0,JSON.stringify(ack));
  assert.ok(calls[0].b.patch.feedbackDraft.pending.requestId);
  await unmount(root);
 }
});

test('FB.08 EX.07 changed SSE attachment set invalidates all consent before compact staging ACK',async()=>{
 const state=base(),old={id:'a'.repeat(32),name:'old.txt',size:1,sha256:'b'.repeat(64)},calls=[];
 state.view.feedbackDraft={...state.view.feedbackDraft,attachments:[old],uploadDestination:{repository:'microsoft/amplifier-unified',repositoryId:101,visibility:'private'},confirmedFiles:[{id:old.id,sha256:old.sha256}],confirmExcerpts:true,confirmedExcerpts:[{id:'old-excerpt',sha256:'c'.repeat(64)}]};
 const action=async(a,b)=>{calls.push({a,b});return {accepted:true}};
 const root=await mount(FeedbackPanel,{state,act:action});
 const next={...state,view:{...state.view,feedbackDraft:{...state.view.feedbackDraft,attachments:[old,{...old,id:'d'.repeat(32),name:'new.txt'}]}}};
 await actRender(async()=>root.update(React.createElement(FeedbackPanel,{state:next,act:action})));
 const saved=calls.at(-1).b.patch.feedbackDraft;
 assert.deepEqual(saved.confirmedFiles,[]);assert.deepEqual(saved.confirmedExcerpts,[]);assert.equal(saved.confirmExcerpts,false);assert.equal(saved.uploadDestination,null);await unmount(root);
});

test('FB.06 refused/missing diagnostic receipts fail closed and exact refresh context retained',async()=>{
 for(const response of [{accepted:false,result:{diagnostics:{forbidden:'REFUSED'}}},{accepted:true},null]){
  const calls=[],failureContext={sessionId:'chat-a',inputId:'old-input',generationId:'old-gen'};
  const root=await mount(FeedbackDiagnostics,{state:base(),failureContext,act:async(a,b)=>{calls.push({a,b});return response}});
  await click(root,'Refresh diagnostics');assert.doesNotMatch(text(root),/REFUSED/);assert.match(text(root),/could not be loaded/);
  assert.deepEqual(calls[0].b.failureContext,failureContext);await unmount(root);
 }
});

test('FB.06 both chat and failure identity changes suppress late diagnostic results; submitted snapshot exact',async()=>{
 for(const change of ['chat','failure']){
  let release;const state=base(),ctx={sessionId:'chat-a',inputId:'old',generationId:'gen'};
  const props={state,failureContext:ctx,act:()=>new Promise(r=>release=r)};
  const root=await mount(FeedbackDiagnostics,props);await actRender(async()=>button(root,'Refresh diagnostics').props.onClick());
  const next=change==='chat'?{...props,state:{...state,selectedSessionId:'chat-b'}}:{...props,failureContext:{...ctx,inputId:'new'}};
  await actRender(async()=>root.update(React.createElement(FeedbackDiagnostics,next)));
  await actRender(async()=>release({accepted:true,result:{diagnostics:{late:'STALE'}}}));assert.doesNotMatch(text(root),/STALE/);await unmount(root);
 }
 const calls=[],root=await mount(FeedbackDiagnostics,{state:base(),requestId:'submitted-exact',act:async(a,b)=>{calls.push({a,b});return {accepted:true,result:{diagnostics:{snapshot:'old saved'}}}}});
 await click(root,'Refresh diagnostics');assert.deepEqual(calls[0].b,{requestId:'submitted-exact'});assert.match(text(root),/old saved/);
 assert.equal(button(root,'Copy report'),undefined);assert.equal(button(root,'Save report'),undefined);await unmount(root);
});

test('FB.12 five historical receipts exact links and matching Mark reviewed/notice commands only',async()=>{
 for(const status of ['queued','sending','submitted','failed','unknown']){
  const state=base(),calls=[],id='request-'+status;
  state.feedback.requests=[{requestId:id,title:status,status,url:'https://github.com/microsoft/amplifier-unified/issues/91',attachmentsUrl:'https://github.com/microsoft/amplifier-unified/tree/feedback-assets/'+id,message:status}];
  state.attention={items:[{id:'attention-'+id,requestId:id,status,fingerprint:'exact-'+id,read:false}]};
  const act=async(a,b)=>{calls.push({a,b});throw Error('navigation refused')};
  let root=await mount(FeedbackPanel,{state,act});assert.match(text(root),/issues\/91/);
  await actRender(async()=>{try{await button(root,'Mark reviewed').props.onClick()}catch{}});assert.equal(calls.at(-1).a,'attention.read');assert.match(JSON.stringify(calls.at(-1).b),new RegExp('attention-'+id));await unmount(root);
  calls.length=0;root=await mount(FeedbackNotice,{state,act});
  const visible=status!=='submitted';assert.equal(root.toJSON()!==null,visible);
  if(visible){await actRender(async()=>{try{await root.root.findAllByType('button')[0].props.onClick()}catch{}});assert.equal(calls[0].a,'view.update');assert.match(text(root),new RegExp(status==='queued'||status==='sending'?'sending in the background':status));}
  assert.equal(calls.some(row=>row.a==='feedback.submit'),false);await unmount(root);
  for(const panel of ['feedback','activity']){root=await mount(FeedbackNotice,{state:{...state,view:{panel}},act});assert.equal(root.toJSON(),null);await unmount(root)}
 }
});

test('EX.01 no/zero/one/multiple eligible rows; only user/assistant nonstreaming and last-message default',async()=>{
 let root=await mount(FeedbackExcerpt,{state:base(),act:async()=>{},onStage:async()=>{}});assert.equal(root.toJSON(),null);await unmount(root);
 for(const rows of [[],[message('only')],[message('one'),message('tool','tool'),message('stream','assistant',true),message('two','assistant')]]){
  const calls=[];root=await mount(FeedbackExcerpt,{state:excerptState(rows),act:async(a,b)=>{calls.push({a,b});return {accepted:true,result:a==='session.export'?{snapshotId:'snapshot-fixture'}:goodReview()}},onStage:async()=>{}});
  await click(root,'Attach transcript excerpt');const selects=root.root.findAllByType('select'),eligible=rows.filter(r=>['user','assistant'].includes(r.role)&&!r.streaming);
  assert.deepEqual(selects[0].findAllByType('option').map(n=>n.props.value),eligible.map(r=>r.id));assert.equal(selects[0].props.value,eligible.at(-1)?.id||'');
  if(!eligible.length)assert.equal(button(root,'Preview selected excerpt').props.disabled,true);
  else{await click(root,'Preview selected excerpt');assert.equal(calls[0].b.fromMessageId,eligible.at(-1).id);assert.equal(calls[0].b.throughMessageId,eligible.at(-1).id)}
  const count=calls.length;await click(root,'Hide excerpt review');assert.equal(root.root.findAllByType('select').length,0);await click(root,'Attach transcript excerpt');assert.equal(calls.length,count);await unmount(root);
 }
});

test('EX.06 malformed/rejected review shapes never crash or expose attach consent',async()=>{
 for(const response of [{accepted:true,result:{}},{accepted:true,result:goodReview({warnings:null})},{accepted:false,result:goodReview()}]){
  const root=await mount(FeedbackExcerpt,{state:excerptState([message('one')]),onStage:async()=>{},act:async a=>a==='session.export'?{accepted:true,result:{snapshotId:'snapshot-fixture'}}:response});
  await click(root,'Attach transcript excerpt');await click(root,'Preview selected excerpt');
  assert.ok(!button(root,'Attach reviewed excerpt')||button(root,'Attach reviewed excerpt').props.disabled);assert.match(text(root),/could not be checked/);await unmount(root);
 }
});

test('EX.06 exact public/private disclosure and summaries; edit invalidates both consents and maxLength64000',async()=>{
 for(const visibility of ['public','private']){
  const review=goodReview({visibility,requiresExtraReview:visibility==='public',warnings:visibility==='public'?['Scope warning']:[],redactions:visibility==='public'?[{kind:'TOKEN',count:2}]:[]});
  const root=await mount(FeedbackExcerpt,{state:excerptState([message('one')]),onStage:async()=>{},act:async a=>({accepted:true,result:a==='session.export'?{snapshotId:'snapshot-fixture'}:review})});
  await click(root,'Attach transcript excerpt');await click(root,'Preview selected excerpt');assert.match(text(root),new RegExp(visibility==='public'?'Publicly visible':'Private GitHub'));
  const summary=root.root.findAllByType('p').map(node=>node.children.join('')).join('\n');
  assert.match(summary,/excerpt.md/);assert.match(summary,/1 source messages/);assert.match(summary,/12 bytes/);
  const area=root.root.findByType('textarea');assert.equal(area.props.maxLength,64000);
  for(const cb of root.root.findAllByProps({type:'checkbox'}))await actRender(async()=>cb.props.onChange({target:{checked:true}}));
  assert.equal(button(root,'Attach reviewed excerpt').props.disabled,false);
  await actRender(async()=>area.props.onChange({target:{value:'界'.repeat(64000)}}));
  assert.ok(root.root.findAllByProps({type:'checkbox'}).every(n=>!n.props.checked&&n.props.disabled));assert.equal(button(root,'Attach reviewed excerpt').props.disabled,true);await unmount(root);
 }
});

const report=()=>({feedbackId:'report-aaa',requestId:'read-original',editableTitle:'Title',editableBody:'Body',url:'https://github.com/microsoft/amplifier-unified/issues/91'});
const comparison=()=>({original:{title:'Original',body:'Original body'},previous:{title:'Previous',body:'Prev body',textTruncated:true},latest:{title:'Latest',body:'Latest body',revision:'latest-rev'},proposed:{title:'Proposed',body:'Proposed body'},changedSinceRead:true});
const correctionState=()=>{const state=base();state.view.feedbackCorrectionDraft={feedbackId:'report-aaa',title:'Proposed',body:'Proposed body',reviewRequestId:'review-correct',readRequestId:'read-original'};state.feedback.editReview={requestId:'review-correct',feedbackId:'report-aaa',status:'completed',review:comparison(),message:'Ready'};return state};
test('FU.04 version disclosures stale/truncated plus editing invalidates review and consent',async()=>{
 const state=correctionState(),calls=[];const root=await mount(FeedbackCorrection,{state,report:report(),act:async(a,b)=>{calls.push({a,b});return {accepted:true}}});
 assert.deepEqual(root.root.findAllByType('summary').map(n=>n.children.join('')),['Originally submitted','Previously viewed on GitHub','Latest on GitHub','Proposed correction comment']);assert.match(text(root),/previous preview was shortened/);assert.match(text(root),/report changed since/);
 await actRender(async()=>root.root.findByProps({type:'checkbox'}).props.onChange({target:{checked:true}}));assert.equal(root.root.findByProps({'data-action':'feedback.update'}).props.disabled,false);
 await actRender(async()=>root.root.findByProps({id:'feedback-corrected-title'}).props.onChange({target:{value:'New proposed'}}));assert.equal(root.root.findAllByType('summary').length,0);assert.equal(root.root.findByProps({'data-action':'feedback.update'}).props.disabled,true);await unmount(root);assert.ok(calls.every(row=>row.a==='view.update'));
});

test('FU.04 missing/incomplete comparison fails closed without crash or publish',async()=>{
 for(const value of [{},comparison(),{...comparison(),latest:null},{...comparison(),previous:null}]){
  const state=correctionState();state.feedback.editReview.review=value;
  if(value.latest)value.proposed=null;
  const root=await mount(FeedbackCorrection,{state,report:report(),act:async()=>({accepted:true})});
  assert.equal(root.root.findByProps({'data-action':'feedback.update'}).props.disabled,true);assert.equal(root.root.findAllByProps({type:'checkbox'}).length,0);await unmount(root);
 }
});

test('FU.12 invalid file count/size/total sends zero staging; empty selection no effect',async()=>{
 for(const sizes of [[],[0],[8388609],Array(9).fill(1),[8388608,8388608,8388608,1]]){
  const calls=[],root=await mount(FeedbackFiles,{feedbackId:'report-aaa',state:base(),act:async(a,b)=>{calls.push({a,b});return {accepted:true}},save:async()=>{}});
  await actRender(async()=>root.root.findByProps({type:'file'}).props.onChange({target:{files:sizes.map((size,i)=>({size,name:'duplicate.txt',type:'text/plain'})),value:'x'}}));
  assert.equal(calls.length,0);if(sizes.length)assert.match(text(root),/Choose up to 8 nonempty/);await unmount(root);
 }
});

test('FU.12 complete exact manifest required; removal invalidates review; optional comment limits',async()=>{
 const file={id:'a'.repeat(32),name:'duplicate.txt',mime:'text/plain',size:1,sha256:'b'.repeat(64)},fid='report-aaa';
 for(const malformed of [true,false]){
  const state=base();state.feedback.attachmentDrafts={[fid]:[{...file,url:'/local'}]};state.feedback.additions=[{requestId:'review-file',feedbackId:fid,action:'feedback.attachments.review',status:'completed',message:'Reviewed',review:{manifest:malformed?[]:[file],repository:{full_name:'microsoft/amplifier-unified',id:101,private:true},account:{id:7,login:'fixture'},issueId:91,url:'https://github.com/microsoft/amplifier-unified/issues/91',disclosure:'Retention'}}];
  const saved={reviewRequestId:'review-file',comment:''},calls=[],saves=[];
  const root=await mount(FeedbackFiles,{feedbackId:fid,state,saved,act:async(a,b)=>{calls.push({a,b});return {accepted:true}},save:async v=>saves.push(v)});
  assert.equal(root.root.findByType('textarea').props.maxLength,16000);
  const cb=root.root.findAllByProps({type:'checkbox'});
  if(malformed)assert.equal(cb.length,0);else assert.equal(cb[0].props.disabled,false);
  await click(root,'Remove');assert.equal(calls.at(-1).a,'feedback.attachment.remove');assert.equal(calls.at(-1).b.id,file.id);assert.equal(saves.at(-1).reviewRequestId,undefined);await unmount(root);
 }
});

test('FU.13 report switch preserves per-report file drafts and never emits comment/lifecycle writes',async()=>{
 const state=base();state.feedback.requests=[{requestId:'report-aaa',status:'submitted',title:'A'},{requestId:'report-bbb',status:'submitted',title:'B'}];state.view.feedbackFollowupDraft={feedbackId:'report-aaa',body:'comment A',fileAdditions:{'report-aaa':{comment:'files A'},'report-bbb':{comment:'files B'}}};
 const calls=[];let root;const action=async(a,b)=>{calls.push({a,b});if(a==='view.update'){state.view={...state.view,...b.patch};root.update(React.createElement(FeedbackFollowup,{state,act:action}))}return {accepted:true}};
 root=await mount(FeedbackFollowup,{state,act:action});assert.equal(root.root.findByProps({'aria-label':'File addition comment (optional)'}).props.value,'files A');
 await actRender(async()=>root.root.findByProps({id:'feedback-report'}).props.onChange({target:{value:'report-bbb'}}));await actRender(async()=>root.root.findByProps({id:'feedback-comment'}).props.onBlur());assert.equal(root.root.findByProps({'aria-label':'File addition comment (optional)'}).props.value,'files B');
 assert.ok(calls.every(row=>row.a==='view.update'));await unmount(root);
});

test('FU.12 malformed stored review never crashes or enables confirmation',async()=>{
 for(const review of [undefined,{manifest:[]},{manifest:null},{manifest:[],repository:{},account:{}}]){
  const state=base(),fid='report-aaa';
  state.feedback.additions=[{requestId:'review-file',feedbackId:fid,action:'feedback.attachments.review',status:'completed',review}];
  const root=await mount(FeedbackFiles,{feedbackId:fid,state,saved:{reviewRequestId:'review-file'},act:async()=>({accepted:true}),save:async()=>{}});
  assert.equal(root.root.findAllByProps({type:'checkbox'}).length,0);
  assert.equal(button(root,'Add reviewed files').props.disabled,true);await unmount(root);
 }
});

test('FU.04 refused review/save/read and terminal other-report correction never publish',async()=>{
 for(const refusal of ['save','review']){
  const state=correctionState();state.view.feedbackCorrectionDraft.reviewRequestId=null;state.feedback.editReview=null;
  const calls=[],root=await mount(FeedbackCorrection,{state,report:report(),act:async(a,b)=>{calls.push({a,b});return {accepted:!(refusal==='save'&&a==='view.update'||refusal==='review'&&a==='feedback.edits.review')}}});
  await click(root,'Review changes');assert.match(text(root),/could not be saved|not acknowledged/);assert.equal(calls.some(row=>row.a==='feedback.update'),false);assert.equal(calls.filter(row=>row.a==='feedback.edits.review').length,refusal==='save'?0:1);await unmount(root);
 }
 const state=correctionState();state.view.feedbackCorrectionDraft.pending={requestId:'old-correction',feedbackId:'report-aaa'};state.feedback.followups=[{requestId:'old-correction',feedbackId:'report-aaa',status:'unknown',message:'Unconfirmed'}];
 let root=await mount(FeedbackCorrection,{state,report:{...report(),feedbackId:'report-bbb'},act:async()=>{throw Error('must not run')}});
 assert.equal(button(root,'Draft a correction').props.disabled,true);assert.match(text(root),/another report is saved/);await unmount(root);
 const follow=base();follow.view.feedbackFollowupDraft={feedbackId:'report-aaa',body:'saved body'};follow.feedback.requests=[{requestId:'report-aaa',status:'submitted',title:'A'}];
 root=await mount(FeedbackFollowup,{state:follow,act:async action=>{if(action==='feedback.get')throw Error('unavailable');return {accepted:true}}});await click(root,'Refresh report');assert.match(text(root),/Could not load the report/);assert.equal(root.root.findByProps({id:'feedback-comment'}).props.value,'saved body');await unmount(root);
});

test('FU.12 exact optional blank/max comment payload; consumed/read-only review cannot authorize add',async()=>{
 const fid='report-aaa',file={id:'a'.repeat(32),name:'literal.txt',mime:'text/plain',size:1,sha256:'b'.repeat(64)};
 const rev={url:'https://github.com/microsoft/amplifier-unified/issues/91',issueId:91,repository:{id:101,full_name:'microsoft/amplifier-unified',private:true},account:{id:7,login:'fixture'},manifest:[file],disclosure:'Retention'};
 for(const comment of ['', '界'.repeat(16000)]){
  const state=base(),calls=[];state.feedback.attachmentDrafts={[fid]:[{...file,url:'/local'}]};state.feedback.additions=[{requestId:'review-file',feedbackId:fid,action:'feedback.attachments.review',status:'completed',review:rev}];
  const root=await mount(FeedbackFiles,{feedbackId:fid,state,saved:{comment,reviewRequestId:'review-file'},save:async()=>{},act:async(a,b)=>{calls.push({a,b});throw Error('inert dispatch sink')}});
  await actRender(async()=>root.root.findByProps({type:'checkbox'}).props.onChange({target:{checked:true}}));await click(root,'Add reviewed files');
  assert.equal(calls.length,1);assert.equal(calls[0].a,'feedback.attachments.add');assert.equal(calls[0].b.comment,comment);assert.deepEqual(calls[0].b.confirmedFiles,[{id:file.id,sha256:file.sha256}]);await unmount(root);
 }
 for(const guard of [{consumedBy:'old-addition'},{readOnly:true},{status:'failed'}]){
  const state=base();state.feedback.attachmentDrafts={[fid]:[{...file,url:'/local'}]};state.feedback.additions=[{requestId:'review-file',feedbackId:fid,action:'feedback.attachments.review',status:'completed',review:rev,...guard}];
  const root=await mount(FeedbackFiles,{feedbackId:fid,state,saved:{reviewRequestId:'review-file'},save:async()=>{},act:async()=>{throw Error('must not run')}});
  assert.equal(button(root,'Add reviewed files').props.disabled,true);assert.equal(root.root.findByProps({type:'checkbox'}).props.disabled,true);await unmount(root);
 }
});

test('FU.13 closing correction returns keyboard focus; refused close retains exact draft',async()=>{
 for(const accepted of [true,false]){
  let root,focused=0;const state=correctionState(),document={body:{}},trigger={ownerDocument:document};document.activeElement=trigger;
  await actRender(async()=>{root=create(React.createElement(FeedbackCorrection,{state,report:report(),act:async()=>({accepted})}),{createNodeMock:element=>element.type==='button'?{focus(){focused++}}:null})});
  await actRender(async()=>button(root,'Close correction draft').props.onClick({currentTarget:trigger}));
  if(accepted){assert.equal(focused,1);assert.ok(button(root,'Draft a correction'))}
  else{assert.equal(root.root.findByProps({id:'feedback-corrected-title'}).props.value,'Proposed');assert.match(text(root),/could not be saved/);assert.equal(focused,0)}
  await unmount(root);
 }
});

test('FB.12 unknown pending links bind exact request and Dismiss only marks that attention item',async()=>{
 const state=base(),rid='request-unknown',url='https://github.com/microsoft/amplifier-unified/issues/91',branch='https://github.com/microsoft/amplifier-unified/tree/feedback-assets/'+rid,calls=[];
 state.view.feedbackDraft.pending={...state.view.feedbackDraft,requestId:rid,attachmentIds:[]};
 state.feedback.requests=[{requestId:rid,status:'unknown',title:'Unconfirmed',url,attachmentsUrl:branch,message:'Unknown literal'}];
 state.attention={items:[{id:'attention-exact',requestId:rid,read:false,status:'unknown',fingerprint:'exact-fingerprint'}]};
 const action=async(a,b)=>{calls.push({a,b});return {accepted:true}};
 let root=await mount(FeedbackPanel,{state,act:action});
 assert.ok(root.root.findAllByType('a').some(n=>n.props.href===branch));assert.ok(root.root.findAllByType('a').some(n=>n.props.href===url));await unmount(root);calls.length=0;
 root=await mount(FeedbackNotice,{state,act:action});
 await actRender(async()=>root.root.findByProps({'aria-label':'Dismiss feedback notification'}).props.onClick());
 assert.equal(calls.length,1);assert.equal(calls[0].a,'attention.read');assert.match(JSON.stringify(calls[0].b),/attention-exact/);assert.match(JSON.stringify(calls[0].b),/exact-fingerprint/);assert.equal(calls.some(r=>r.a==='feedback.submit'),false);await unmount(root);
});

test('FU.04 FU.13 delayed correction close keeps A and its exact pending intent until ACK',async()=>{
 let release,closing;const state=correctionState(),calls=[];
 const pending={requestId:'pending-correction-A',feedbackId:'report-aaa',title:'Proposed',body:'Proposed body',expectedRevision:'a'.repeat(64),reviewRequestId:'review-correct'};
 state.view.feedbackCorrectionDraft.pending=pending;
 state.feedback.followups=[{requestId:pending.requestId,feedbackId:pending.feedbackId,status:'unknown',message:'Unconfirmed A'}];
 const root=await mount(FeedbackCorrection,{state,report:report(),act:async(a,b)=>{calls.push({a,b});return new Promise(resolve=>release=resolve)}});
 try{
  await actRender(async()=>{closing=button(root,'Close correction draft').props.onClick()});
  assert.equal(button(root,'Draft a correction'),undefined,'A must not become a new-draft control before its close ACK');
  assert.equal(button(root,'Close correction draft').props.disabled,true);
  assert.equal(root.root.findByProps({id:'feedback-corrected-title'}).props.value,pending.title);
 }finally{await actRender(async()=>{release({accepted:false});await closing})}
 assert.equal(root.root.findByProps({id:'feedback-corrected-body'}).props.value,pending.body);
 assert.equal(button(root,'Close correction draft').props.disabled,false,'refused close settles, permitting a deliberate new close');
 assert.equal(button(root,'Check correction status'),undefined,'unknown pending intent is retained, never silently retried');
 assert.deepEqual(state.view.feedbackCorrectionDraft.pending,pending);
 assert.deepEqual(calls,[{a:'view.update',b:{patch:{feedbackCorrectionDraft:null}}}]);
 await unmount(root);
});

test('FU.04 FU.13 late close A cannot overwrite a reselected B pending draft or focus it',async()=>{
 for(const accepted of [true,false]){
  let root,release,closing,focused=0;const a=correctionState(),calls=[];
  const action=async(name,args)=>{calls.push({name,args});return new Promise(resolve=>release=resolve)};
  await actRender(async()=>{root=create(React.createElement(FeedbackCorrection,{key:'A',state:a,report:report(),act:action}),{createNodeMock:element=>element.type==='button'?{focus(){focused++}}:null})});
  await actRender(async()=>{closing=button(root,'Close correction draft').props.onClick()});
  const b=correctionState(),pending={requestId:'pending-correction-B',feedbackId:'report-bbb',title:'B exact title',body:'B exact body',expectedRevision:'b'.repeat(64),reviewRequestId:'review-B'};
  b.view.feedbackCorrectionDraft={feedbackId:pending.feedbackId,title:pending.title,body:pending.body,pending};
  b.feedback.followups=[{requestId:pending.requestId,feedbackId:pending.feedbackId,status:'unknown',message:'Unconfirmed B'}];
  await actRender(async()=>root.update(React.createElement(FeedbackCorrection,{key:'B',state:b,report:{...report(),feedbackId:'report-bbb'},act:action})));
  await actRender(async()=>{release({accepted});await closing});
  assert.equal(root.root.findByProps({id:'feedback-corrected-title'}).props.value,pending.title);
  assert.equal(root.root.findByProps({id:'feedback-corrected-body'}).props.value,pending.body);
  assert.deepEqual(b.view.feedbackCorrectionDraft.pending,pending);assert.equal(focused,0);
  assert.equal(calls.length,1,'retiring A must not queue an old draft restore after B is selected');
  await unmount(root);
 }
});

test('FU.13 delayed successful close does not take focus intentionally moved elsewhere',async()=>{
 let root,release,closing,focused=0;const state=correctionState(),document={body:{}},trigger={ownerDocument:document},elsewhere={name:'Submitted report'};document.activeElement=trigger;
 await actRender(async()=>{root=create(React.createElement(FeedbackCorrection,{state,report:report(),act:()=>new Promise(resolve=>release=resolve)}),{createNodeMock:element=>element.type==='button'?{focus(){focused++}}:null})});
 await actRender(async()=>{closing=button(root,'Close correction draft').props.onClick({currentTarget:trigger})});
 document.activeElement=elsewhere;
 await actRender(async()=>{release({accepted:true});await closing});
 assert.equal(focused,0);assert.equal(document.activeElement,elsewhere);
 assert.equal(button(root,'Draft a correction').props.disabled,false,'settled successful close leaves the next draft available');
 await unmount(root);
});

// Controlled document mocks below isolate the guards; native focus is qualified separately.
test('FU.13 V85.01 owned delayed correction close restores from BODY exactly once',async()=>{
 let root,release,closing,focused=0;const state=correctionState(),calls=[],document={body:{}},trigger={ownerDocument:document};
 const start={focus(){focused++;document.activeElement=start}};document.activeElement=trigger;
 const props={state,report:report(),act:(action,args)=>{calls.push({action,args});return new Promise(resolve=>release=resolve)}};
 await actRender(async()=>{root=create(React.createElement(FeedbackCorrection,props),{createNodeMock:element=>element.type==='button'?start:null})});
 try{
  await actRender(async()=>{closing=button(root,'Close correction draft').props.onClick({currentTarget:trigger})});
  assert.equal(button(root,'Close correction draft').props.disabled,true);assert.equal(button(root,'Draft a correction'),undefined);assert.equal(focused,0);
  document.activeElement=document.body;
  await actRender(async()=>{release({accepted:true});await closing});
  assert.equal(button(root,'Draft a correction').props.disabled,false);assert.equal(focused,1);assert.equal(document.activeElement,start);
  await actRender(async()=>root.update(React.createElement(FeedbackCorrection,props)));
  assert.equal(focused,1,'a subsequent render must not repeat focus return');
  assert.deepEqual(calls,[{action:'view.update',args:{patch:{feedbackCorrectionDraft:null}}}]);
 }finally{await unmount(root)}
});

test('FU.13 V85.02 initially unowned correction close cannot gain focus permission from later BODY or trigger',async()=>{
 for(const initial of ['Elsewhere','BODY'])for(const settled of ['BODY','trigger']){
  let root,release,closing,focused=0;const state=correctionState(),calls=[],document={body:{}},trigger={ownerDocument:document},elsewhere={name:'Elsewhere'};
  document.activeElement=initial==='BODY'?document.body:elsewhere;
  await actRender(async()=>{root=create(React.createElement(FeedbackCorrection,{state,report:report(),act:(action,args)=>{calls.push({action,args});return new Promise(resolve=>release=resolve)}}),{createNodeMock:element=>element.type==='button'?{focus(){focused++}}:null})});
  try{
   await actRender(async()=>{closing=button(root,'Close correction draft').props.onClick({currentTarget:trigger})});
   assert.equal(button(root,'Close correction draft').props.disabled,true);
   const active=settled==='BODY'?document.body:trigger;document.activeElement=active;
   await actRender(async()=>{release({accepted:true});await closing});
   assert.equal(button(root,'Draft a correction').props.disabled,false);
   assert.equal(focused,0,initial+' at invocation must not acquire permission from later '+settled);assert.equal(document.activeElement,active);
   assert.deepEqual(calls,[{action:'view.update',args:{patch:{feedbackCorrectionDraft:null}}}]);
  }finally{await unmount(root)}
 }
});

test('FU.13 V85.03 owned correction close preserves focus moved outside after pending BODY',async()=>{
 let root,release,closing,focused=0;const state=correctionState(),calls=[],document={body:{}},trigger={ownerDocument:document},elsewhere={name:'Elsewhere'};document.activeElement=trigger;
 await actRender(async()=>{root=create(React.createElement(FeedbackCorrection,{state,report:report(),act:(action,args)=>{calls.push({action,args});return new Promise(resolve=>release=resolve)}}),{createNodeMock:element=>element.type==='button'?{focus(){focused++}}:null})});
 try{
  await actRender(async()=>{closing=button(root,'Close correction draft').props.onClick({currentTarget:trigger})});
  assert.equal(button(root,'Close correction draft').props.disabled,true);document.activeElement=document.body;
  await actRender(async()=>{});assert.equal(focused,0);document.activeElement=elsewhere;
  await actRender(async()=>{release({accepted:true});await closing});
  assert.equal(button(root,'Draft a correction').props.disabled,false);assert.equal(focused,0);assert.equal(document.activeElement,elsewhere);
  assert.deepEqual(calls,[{action:'view.update',args:{patch:{feedbackCorrectionDraft:null}}}]);
 }finally{await unmount(root)}
});

test('FU.04 FU.13 V85.04 refused missing or rejected close ACK retains exact pending draft without focus return',async()=>{
 for(const receipt of [{accepted:false},undefined,null,{},'rejected']){
  let root,release,reject,closing,focused=0;const state=correctionState(),calls=[],document={body:{}},trigger={ownerDocument:document};document.activeElement=trigger;
  state.view.feedbackCorrectionDraft.pending={requestId:'pending-correction-A',feedbackId:'report-aaa',title:'Proposed',body:'Proposed body',expectedRevision:'a'.repeat(64),reviewRequestId:'review-correct'};
  state.feedback.followups=[{requestId:'pending-correction-A',feedbackId:'report-aaa',status:'unknown',message:'Unconfirmed A'}];
  const original=structuredClone(state.view.feedbackCorrectionDraft);
  await actRender(async()=>{root=create(React.createElement(FeedbackCorrection,{state,report:report(),act:(action,args)=>{calls.push({action,args});return new Promise((resolve,refuse)=>{release=resolve;reject=refuse})}}),{createNodeMock:element=>element.type==='button'?{focus(){focused++}}:null})});
  try{
   await actRender(async()=>{closing=button(root,'Close correction draft').props.onClick({currentTarget:trigger})});
   assert.equal(button(root,'Close correction draft').props.disabled,true);document.activeElement=document.body;
   await actRender(async()=>{if(receipt==='rejected')reject(Error('Close receipt rejected'));else release(receipt);await closing});
   assert.equal(button(root,'Close correction draft').props.disabled,false);assert.equal(button(root,'Draft a correction'),undefined);
   assert.equal(root.root.findByProps({id:'feedback-corrected-title'}).props.value,original.title);
   assert.equal(root.root.findByProps({id:'feedback-corrected-body'}).props.value,original.body);
   assert.match(text(root),/could not be saved|Close receipt rejected/);assert.match(text(root),/Unconfirmed A/);
   assert.deepEqual(state.view.feedbackCorrectionDraft,original);assert.equal(focused,0);assert.equal(document.activeElement,document.body);
   assert.deepEqual(calls,[{action:'view.update',args:{patch:{feedbackCorrectionDraft:null}}}]);
  }finally{await unmount(root)}
 }
});
