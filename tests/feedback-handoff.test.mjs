import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act as renderAct} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {FeedbackPanel,LocalFeedbackReport}=await server.ssrLoadModule('/src/feedback.jsx');
test.after(()=>server.close());
globalThis.IS_REACT_ACT_ENVIRONMENT=true;

const draft={title:'Canvas bug',body:'A preview stopped responding.',category:'bug',includeDiagnostics:false,attachments:[]};
const base=()=>({view:{feedbackDraft:{...draft}},feedback:{requests:[]}});
const text=root=>JSON.stringify(root.toJSON());
const mount=async element=>{let root;await renderAct(async()=>{root=create(element)});return root};
const unmount=async root=>{await renderAct(async()=>root.unmount())};

test('readiness runs only while feedback is open and missing CLI exposes a prefilled browser handoff',async()=>{
 const opened=base();opened.view.panel='feedback';
 const closed={...opened,view:{...opened.view,panel:null}},calls=[];
 const url='https://github.com/microsoft/amplifier-unified/issues/new?title=Canvas%20bug&body=Reviewed%20report';
 const handoff={url,repository:'microsoft/amplifier-unified',fullBodyIncluded:true,bodyTruncated:false,requiresClipboardPaste:false,redacted:false,disclosure:'This report goes to the public microsoft/amplifier-unified issue tracker. Review it before submitting.'};
 const action=async(name,args)=>{
  calls.push({name,args});
  if(name==='feedback.readiness')return {accepted:true,result:{available:false,reason:'gh-missing',message:'GitHub CLI is missing on this computer.'}};
  if(name==='feedback.report')return {accepted:true,result:{submitted:false,content:'# Prefilled report',browserHandoff:handoff}};
  return {accepted:true};
 };
 let root=await mount(React.createElement(FeedbackPanel,{state:closed,act:action}));
 await unmount(root);
 assert.equal(calls.some(row=>row.name==='feedback.readiness'),false,'Closed feedback must not check the host');
 root=await mount(React.createElement(FeedbackPanel,{state:opened,act:action}));
 await renderAct(async()=>new Promise(resolve=>setTimeout(resolve,0)));
 assert.deepEqual(calls.filter(row=>row.name==='feedback.readiness'),[{name:'feedback.readiness',args:{}}]);
 assert.ok(text(root).includes('Direct submission through GitHub CLI is not available on this computer.'));
 assert.ok(text(root).includes('GitHub CLI is missing on this computer.'));
 assert.ok(text(root).includes('Prepare local report'));
 assert.equal(calls.some(row=>row.name==='feedback.submit'),false);
 await renderAct(async()=>root.root.findByProps({'data-action':'feedback.report'}).props.onClick());
 const link=root.root.findAllByType('a').find(node=>node.props.href===url);
 assert.ok(link);assert.ok(link.children.join('').includes('Open prefilled issue in GitHub'));
 assert.ok(text(root).includes('public microsoft/amplifier-unified issue tracker'));
 assert.ok(text(root).includes('full report is included in the prefilled GitHub issue'));
 assert.equal(calls.some(row=>row.name==='feedback.submit'),false,'Preparing and opening a report never submits it');
 await unmount(root);
});

test('unauthenticated and failed GitHub CLI checks stay informational and keep Send available',async()=>{
 for(const [reason,message] of [
  ['gh-unauthenticated','GitHub CLI is not signed in on this computer.'],
  ['gh-error','Could not verify GitHub CLI; you can still try sending.']
 ]){
  const state=base();state.view.panel='feedback';
  const action=async name=>name==='feedback.readiness'
   ?{accepted:true,result:{available:false,reason,message}}
   :{accepted:true};
  const root=await mount(React.createElement(FeedbackPanel,{state,act:action}));
  await renderAct(async()=>new Promise(resolve=>setTimeout(resolve,0)));
  assert.ok(text(root).includes(message),`${reason} keeps its advisory message`);
  assert.equal(text(root).includes('Direct submission through GitHub CLI is not available'),false,`${reason} is not a missing-CLI notice`);
  const send=root.root.findAllByType('button').find(node=>node.props.type==='submit');
  assert.ok(send);assert.equal(send.props.disabled,false,`${reason} must not disable direct submission`);
  await unmount(root);
 }
});

test('older hosts without feedback.readiness keep the local report flow without an error banner',async()=>{
 const state=base();state.view.panel='feedback';const calls=[];
 const action=async(name,args)=>{
  calls.push({name,args});
  if(name==='feedback.readiness')throw Error('Unknown action');
  if(name==='feedback.report')return {accepted:true,result:{submitted:false,content:'# Older host report'}};
  return {accepted:true};
 };
 const root=await mount(React.createElement(FeedbackPanel,{state,act:action}));
 await renderAct(async()=>new Promise(resolve=>setTimeout(resolve,0)));
 assert.equal(root.root.findAll(node=>node.props.role==='alert').length,0);
 assert.ok(text(root).includes('Prepare local report'));
 await renderAct(async()=>root.root.findByProps({'data-action':'feedback.report'}).props.onClick());
 assert.ok(root.root.findAllByType('a').some(node=>node.props.href==='https://github.com/microsoft/amplifier-unified/issues/new'));
 assert.equal(calls.some(row=>row.name==='feedback.submit'),false);
 await unmount(root);
});

test('an indeterminate GitHub CLI check stays informational and does not disable direct submission',async()=>{
 const state=base();state.view.panel='feedback';const calls=[];let resolveReadiness,root;
 const action=async(name,args)=>{
  calls.push({name,args});
  if(name==='feedback.readiness')return new Promise(resolve=>resolveReadiness=resolve);
  return {accepted:true};
 };
 root=await mount(React.createElement(FeedbackPanel,{state,act:action}));
 await renderAct(async()=>new Promise(resolve=>setTimeout(resolve,0)));
 const send=root.root.findAllByType('button').find(node=>node.props.type==='submit');
 assert.ok(send);assert.equal(send.props.disabled,false,'An unverified CLI probe must not block sending');
 await renderAct(async()=>root.root.findByType('form').props.onSubmit({preventDefault(){}}));
 assert.ok(calls.some(row=>row.name==='feedback.submit'),'The direct submission proceeds while readiness is unresolved');
 await renderAct(async()=>{resolveReadiness({accepted:true,result:{available:false,reason:'gh-error',message:'Could not verify GitHub CLI; you can still try sending.'}});await new Promise(resolve=>setTimeout(resolve,0))});
 assert.ok(text(root).includes('Could not verify GitHub CLI; you can still try sending.'));
 assert.equal(text(root).includes('Direct submission through GitHub CLI is not available'),false);
 await unmount(root);
});

test('long browser handoff keeps the complete report available to copy and download',async()=>{
 const url='https://github.com/microsoft/amplifier-unified/issues/new?title=Canvas%20bug';
 const handoff={url,repository:'microsoft/amplifier-unified',fullBodyIncluded:false,bodyTruncated:true,requiresClipboardPaste:true,redacted:true,disclosure:'This public issue will be visible to anyone. The full report stays in the preview until you paste it.'};
 const content='# Complete report\n\nA detail that must not be truncated.';
 const calls=[];let copied,root;
 const previous=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{clipboard:{writeText:async value=>{copied=value}}}});
 try{
  root=await mount(React.createElement(LocalFeedbackReport,{draft,state:{selectedSessionId:'chat'},act:async(name,args)=>{calls.push({name,args});return {accepted:true,result:{submitted:false,content,browserHandoff:handoff}}}}));
  await renderAct(async()=>root.root.findByProps({'data-action':'feedback.report'}).props.onClick());
  const open=root.root.findAllByType('a').find(node=>node.props.href===url);
  assert.ok(open);assert.ok(open.children.join('').includes('Open prefilled issue in GitHub'));
  assert.ok(text(root).includes('issue title is prefilled'));
  assert.ok(text(root).includes('no details are lost'));
  assert.ok(text(root).includes('Sensitive details were omitted from the GitHub link'));
  assert.ok(text(root).includes('They remain in this local preview'));
  assert.ok(text(root).includes('public issue will be visible to anyone'));
  assert.equal(root.root.findByProps({'aria-label':'Local feedback report preview'}).props.value,content);
  const copy=root.root.findAllByType('button').find(node=>node.children.join('')==='Copy report');
  const download=root.root.findAllByType('button').find(node=>node.children.join('')==='Download report');
  assert.ok(copy);assert.ok(download);
  await renderAct(async()=>copy.props.onClick());
  assert.equal(copied,content);assert.ok(text(root).includes('Report copied'));
  assert.equal(calls[0].name,'feedback.report');
  assert.equal(calls[0].args.destination,'none');
 }finally{
  await renderAct(async()=>root?.unmount());
  if(previous)Object.defineProperty(globalThis,'navigator',previous);else delete globalThis.navigator;
 }
});

test('failed and unknown submissions read the saved report; unknown canSubmit false hides duplicate handoff actions',async()=>{
 for(const status of ['failed','unknown']){
  const state=base(),requestId='saved-'+status,url='https://github.com/microsoft/amplifier-unified/issues/new?title=Canvas%20bug',calls=[];
  state.view.panel='feedback';state.view.feedbackDraft={...draft,pending:{...draft,requestId}};
  state.feedback.requests=[{requestId,status,title:draft.title,message:`Submission ${status}`,
   browserHandoff:{url:'https://github.com/microsoft/amplifier-unified/issues/new',repository:'microsoft/amplifier-unified',
    fullBodyIncluded:false,bodyTruncated:false,requiresClipboardPaste:true,redacted:false,canSubmit:true},
   ...(status==='unknown'?{attachmentsUrl:'https://outside.example/attachment-branch'}:{})}];
  const action=async(name,args)=>{
   calls.push({name,args});
   if(name==='feedback.readiness')return {accepted:true,result:{available:false,reason:'gh-missing',message:'GitHub CLI is missing.'}};
   if(name==='feedback.submission')return {accepted:true,result:{requestId,status,message:`Submission ${status}`,report:{content:'# Preserved submitted report'},browserHandoff:{
    url:status==='unknown'?'https://github.com/microsoft/amplifier-unified/issues/new':url,repository:'microsoft/amplifier-unified',fullBodyIncluded:status!=='unknown',
    bodyTruncated:status==='unknown',requiresClipboardPaste:status==='unknown',redacted:status==='unknown',
    canSubmit:status==='failed',disclosure:'Review the public issue before submitting.'
   }}};
   return {accepted:true};
  };
  const root=await mount(React.createElement(FeedbackPanel,{state,act:action}));
  await renderAct(async()=>new Promise(resolve=>setTimeout(resolve,0)));
  assert.deepEqual(calls.filter(row=>row.name==='feedback.submission').map(row=>row.args),[{requestId}]);
  assert.equal(root.root.findByProps({id:'feedback-title'}).props.value,draft.title);
  assert.equal(root.root.findByProps({id:'feedback-body'}).props.value,draft.body);
  assert.equal(root.root.findByProps({'aria-label':'Local feedback report preview'}).props.value,'# Preserved submitted report');
  const links=root.root.findAllByType('a');
  if(status==='failed'){
   assert.ok(links.some(node=>node.props.href===url));
   assert.equal(links.some(node=>node.props.href==='https://github.com/microsoft/amplifier-unified/issues/new'),false,
    'The owner-scoped prefilled URL replaces the blank shared handoff placeholder');
   assert.ok(root.root.findAllByType('button').some(node=>node.children.join('')==='Copy report'));
  }else{
   assert.equal(links.some(node=>node.props.href===url),false);
   assert.equal(root.root.findAllByType('button').some(node=>node.children.join('')==='Copy report'),false);
   assert.ok(text(root).includes('Do not submit this report again'));
   assert.ok(text(root).includes('Sensitive details were omitted from the GitHub link'));
   assert.equal(text(root).includes('Copy the report below, open GitHub'),false);
   assert.equal(text(root).includes('The issue title is prefilled'),false);
   assert.equal(text(root).includes('report in the link is shortened'),false);
   assert.equal(links.some(node=>node.props.href==='https://outside.example/attachment-branch'),false);
   assert.equal(root.root.findAllByType('button').some(node=>node.children.join('')==='New feedback'),false);
   assert.ok(root.root.findAllByType('button').some(node=>node.children.join('').includes('Start new feedback')));
  }
  assert.equal(calls.some(row=>row.name==='feedback.submit'),false);
  await unmount(root);
 }
});

test('live no-resubmit authority is preserved over an owner-scoped handoff that permits submission',async()=>{
 const state=base(),requestId='live-no-resubmit',prefilledUrl='https://github.com/microsoft/amplifier-unified/issues/new?title=Canvas%20bug&body=Reviewed%20report';
 state.view.panel='feedback';state.view.feedbackDraft={...draft,pending:{...draft,requestId}};
 state.feedback.requests=[{requestId,status:'unknown',title:draft.title,message:'Delivery is not confirmed.',
  browserHandoff:{url:'https://github.com/microsoft/amplifier-unified/issues/new',repository:'microsoft/amplifier-unified',
   fullBodyIncluded:false,bodyTruncated:false,requiresClipboardPaste:true,redacted:false,canSubmit:false}}];
 const action=async name=>{
  if(name==='feedback.readiness')return {accepted:true,result:{available:true}};
  if(name==='feedback.submission')return {accepted:true,result:{requestId,status:'unknown',report:{content:'# Saved report'},browserHandoff:{
   url:prefilledUrl,repository:'microsoft/amplifier-unified',fullBodyIncluded:true,bodyTruncated:false,requiresClipboardPaste:false,
   redacted:false,canSubmit:true
  }}};
  return {accepted:true};
 };
 const root=await mount(React.createElement(FeedbackPanel,{state,act:action}));
 await renderAct(async()=>new Promise(resolve=>setTimeout(resolve,0)));
 assert.ok(text(root).includes('Do not submit this report again'));
 assert.equal(root.root.findAllByType('a').some(node=>node.props.href===prefilledUrl),false);
 assert.equal(root.root.findAllByType('button').some(node=>['Copy report','Download report'].includes(node.children.join(''))),false,
  'The live no-resubmit decision disables handoff actions even when the owner-scoped report permits them');
 await unmount(root);
});

test('a known live success receipt shows its current issue link without an extra read',async()=>{
 const state=base(),requestId='success-42',url='https://github.com/microsoft/amplifier-unified/issues/42',calls=[];
 state.view.panel='feedback';state.view.feedbackDraft={...draft,pending:{...draft,requestId}};
 state.feedback.requests=[{requestId,status:'submitted',title:draft.title,url,number:42,repository:'microsoft/amplifier-unified',message:'Feedback sent.'}];
 const action=async(name,args)=>{
  calls.push({name,args});
  if(name==='feedback.readiness')return {accepted:true,result:{available:true}};
  if(name==='feedback.submission')return {accepted:true,result:{requestId,status:'submitted',url,number:42,repository:'microsoft/amplifier-unified',message:'Feedback sent.'}};
  if(name==='view.update'){state.view={...state.view,...args.patch};return {accepted:true,state}}
  return {accepted:true};
 };
 const root=await mount(React.createElement(FeedbackPanel,{state,act:action}));
 await renderAct(async()=>new Promise(resolve=>setTimeout(resolve,0)));
 assert.deepEqual(calls.filter(row=>row.name==='feedback.submission'),[],'A complete live success receipt does not need a second read');
 const link=root.root.findAllByType('a').find(node=>node.props.href===url);
 assert.ok(link,root.root.findAllByType('a').map(node=>node.props.href).join(', '));assert.ok(link.children.join('').includes('View issue #42'));
 assert.ok(link.children.join('').includes('microsoft/amplifier-unified'));
 assert.equal(root.root.findByProps({id:'feedback-body'}).props.value,'','Only confirmed success clears the form fields');
 await unmount(root);
});

test('paste-only handoff does not claim a blank sensitive title is prefilled',async()=>{
 const handoff={url:'https://github.com/microsoft/amplifier-unified/issues/new',repository:'microsoft/amplifier-unified',
  fullBodyIncluded:false,bodyTruncated:false,requiresClipboardPaste:true,redacted:true,canSubmit:true};
 const content='# Original report\\n\\nSensitive details remain for review.';
 const root=await mount(React.createElement(LocalFeedbackReport,{draft,state:{selectedSessionId:'chat'},act:async()=>({accepted:true,result:{submitted:false,content,browserHandoff:handoff}})}));
 await renderAct(async()=>root.root.findByProps({'data-action':'feedback.report'}).props.onClick());
 assert.ok(text(root).includes('The full report is not in the link.'));
 assert.equal(text(root).includes('The issue title is prefilled'),false);
 assert.ok(text(root).includes('Sensitive details were omitted from the GitHub link'));
 assert.equal(root.root.findByProps({'aria-label':'Local feedback report preview'}).props.value,content);
 await unmount(root);
});

test('live unknown and queued receipts transition to submitted without stale cached state winning',async()=>{
 for(const initialStatus of ['unknown','queued']){
  let state=base(),root;const requestId=`transition-${initialStatus}`,liveUrl='https://github.com/microsoft/amplifier-unified/issues/55';
  const staleUrl='https://github.com/microsoft/amplifier-unified/issues/44',calls=[];
  state.view.panel='feedback';state.view.feedbackDraft={...draft,pending:{...draft,requestId}};
  state.feedback.requests=[{requestId,status:initialStatus,title:draft.title,message:`Initial ${initialStatus}`}];
  const action=async(name,args)=>{
   calls.push({name,args});
   if(name==='feedback.readiness')return {accepted:true,result:{available:true}};
   if(name==='feedback.submission')return {accepted:true,result:{requestId,status:'unknown',url:staleUrl,message:'Stale cached status',
    report:{content:'# Cached report'},browserHandoff:{url:'https://github.com/microsoft/amplifier-unified/issues/new',canSubmit:false}}};
   if(name==='view.update'){
    state={...state,view:{...state.view,...args.patch}};
    root.update(React.createElement(FeedbackPanel,{state,act:action}));
   }
   return {accepted:true};
  };
  root=await mount(React.createElement(FeedbackPanel,{state,act:action}));
  await renderAct(async()=>new Promise(resolve=>setTimeout(resolve,0)));
  if(initialStatus==='unknown')assert.equal(calls.filter(row=>row.name==='feedback.submission').length,1);
  state={...state,feedback:{...state.feedback,requests:[{requestId,status:'submitted',title:draft.title,url:liveUrl,number:55,
   repository:'microsoft/amplifier-unified',submittedAt:'2026-12-19T20:00:00Z',message:'Live submission succeeded.',attachmentsUrl:'https://outside.example/branch'}]}};
  await renderAct(async()=>root.update(React.createElement(FeedbackPanel,{state,act:action})));
  await renderAct(async()=>new Promise(resolve=>setTimeout(resolve,0)));
  const links=root.root.findAllByType('a');
  assert.ok(links.some(node=>node.props.href===liveUrl),'The live issue link replaces an older fetched receipt');
  assert.equal(links.some(node=>node.props.href===staleUrl),false);
  assert.equal(links.some(node=>node.props.href==='https://outside.example/branch'),false,'Untrusted attachment links are not rendered');
  assert.ok(text(root).includes('Live submission succeeded.'));
  assert.equal(text(root).includes('Stale cached status'),false);
  assert.equal(root.root.findByProps({id:'feedback-title'}).props.value,'');
  assert.equal(root.root.findByProps({id:'feedback-body'}).props.value,'');
  assert.equal(state.view.feedbackDraft.pending,undefined,'A live success clears the frozen draft');
  const reads=calls.filter(row=>row.name==='feedback.submission').length;
  assert.equal(reads,initialStatus==='unknown'?1:0,'A known submitted receipt is not fetched again');
  await unmount(root);
 }
});