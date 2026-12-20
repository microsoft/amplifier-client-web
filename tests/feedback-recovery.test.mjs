import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act as renderAct} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {FeedbackPanel}=await server.ssrLoadModule('/src/feedback.jsx');
test.after(()=>server.close());
globalThis.IS_REACT_ACT_ENVIRONMENT=true;

const draft={title:'Canvas bug',body:'A preview stopped responding.',category:'bug',includeDiagnostics:false,attachments:[]};
const base=()=>({view:{feedbackDraft:{...draft}},feedback:{requests:[]}});

test('normal send stays quiet while draft persistence and POST are in flight',async()=>{
 let releaseSave,releaseSubmit,root,state=base();const calls=[];
 const saveWait=new Promise(resolve=>releaseSave=resolve),submitWait=new Promise(resolve=>releaseSubmit=resolve);
 async function action(name,args){
  calls.push({name,args});
  if(name==='view.update'){
   await saveWait;state={...state,view:{...state.view,...args.patch}};
   root.update(React.createElement(FeedbackPanel,{state,act:action}));
  }else if(name==='feedback.submit'){
   await submitWait;state={...state,feedback:{...state.feedback,requests:[{requestId:args.requestId,status:'sending',title:args.title}]}};
   root.update(React.createElement(FeedbackPanel,{state,act:action}));
  }
  return {accepted:true};
 }
 await renderAct(async()=>{root=create(React.createElement(FeedbackPanel,{state,act:action}))});
 let submit;
 await renderAct(async()=>{submit=root.root.findByType('form').props.onSubmit({preventDefault(){}})});
 assert.equal(root.root.findByProps({id:'feedback-body'}).props.disabled,true);
 assert.equal(JSON.stringify(root.toJSON()).includes('earlier submission is unconfirmed'),false);
 await renderAct(async()=>root.root.findByType('form').props.onSubmit({preventDefault(){}}));
 await renderAct(async()=>{releaseSave();await new Promise(resolve=>setTimeout(resolve,0))});
 assert.equal(root.root.findByProps({id:'feedback-body'}).props.disabled,true);
 assert.equal(JSON.stringify(root.toJSON()).includes('earlier submission is unconfirmed'),false,'A normal POST in flight is not framed as an earlier unknown delivery');
 await renderAct(async()=>{releaseSubmit();await submit});
 const sends=calls.filter(call=>call.name==='feedback.submit');
 assert.equal(sends.length,1);assert.equal(sends[0].args.body,draft.body);
 await renderAct(async()=>root.unmount());
});

test('a refused durable pending-draft save leaves the editable source and never sends',async()=>{
 const state=base(),calls=[];let root;
 const action=async(name,args)=>{
  calls.push({name,args});
  if(name==='view.update'&&args.patch.feedbackDraft?.pending)return {accepted:false,status:503,error:'Draft store unavailable.'};
  return {accepted:true};
 };
 await renderAct(async()=>{root=create(React.createElement(FeedbackPanel,{state,act:action}))});
 await renderAct(async()=>root.root.findByType('form').props.onSubmit({preventDefault(){}}));
 assert.equal(calls.some(row=>row.name==='feedback.submit'),false);
 assert.equal(state.view.feedbackDraft.pending,undefined);
 assert.equal(root.root.findByProps({id:'feedback-title'}).props.value,draft.title);
 assert.equal(root.root.findByProps({id:'feedback-body'}).props.value,draft.body);
 assert.equal(root.root.findByProps({id:'feedback-title'}).props.disabled,false);
 assert.ok(JSON.stringify(root.toJSON()).includes('Draft store unavailable.'));
 await renderAct(async()=>root.unmount());
});

test('a definitive host refusal clears pending, shows its error, and permits editing and retry',async()=>{
 let state=base(),root;const calls=[],refusal='An attachment changed or is unavailable. Remove it and attach it again.';
 const action=async(name,args)=>{
  calls.push({name,args:structuredClone(args)});
  if(name==='view.update'){
   state={...state,view:{...state.view,...args.patch}};
   root.update(React.createElement(FeedbackPanel,{state,act:action}));
  }
  if(name==='feedback.submit'){
   const sends=calls.filter(row=>row.name==='feedback.submit');
   if(sends.length===1)throw Object.assign(Error(refusal),{accepted:false,status:400});
   state={...state,feedback:{...state.feedback,requests:[{requestId:args.requestId,status:'queued',title:args.title,message:'Queued.'}]}};
   root.update(React.createElement(FeedbackPanel,{state,act:action}));
  }
  return {accepted:true,state};
 };
 await renderAct(async()=>{root=create(React.createElement(FeedbackPanel,{state,act:action}))});
 await renderAct(async()=>root.root.findByType('form').props.onSubmit({preventDefault(){}}));
 const first=calls.find(row=>row.name==='feedback.submit').args;
 assert.equal(state.view.feedbackDraft.pending,undefined);
 assert.equal(root.root.findByProps({id:'feedback-title'}).props.disabled,false);
 assert.ok(JSON.stringify(root.toJSON()).includes(refusal));
 assert.equal(calls.some(row=>row.name==='feedback.submission'),false,'A definitive refusal does not need reconciliation');
 await renderAct(async()=>root.root.findByProps({id:'feedback-body'}).props.onChange({target:{value:'Edited after refusal.'}}));
 await renderAct(async()=>root.root.findByType('form').props.onSubmit({preventDefault(){}}));
 const sends=calls.filter(row=>row.name==='feedback.submit');
 assert.equal(sends.length,2);
 assert.notEqual(sends[1].args.requestId,first.requestId);
 assert.equal(sends[1].args.body,'Edited after refusal.');
 await renderAct(async()=>root.unmount());
});

test('a 404 receipt check allows a same-ID resend and a lost retry acknowledgement forces a fresh status read',async()=>{
 let state=base(),root;const calls=[];
 const action=async(name,args)=>{
  calls.push({name,args:structuredClone(args)});
  if(name==='view.update'){
   state={...state,view:{...state.view,...args.patch}};
   root.update(React.createElement(FeedbackPanel,{state,act:action}));
  }else if(name==='feedback.submit')throw Object.assign(Error('POST response lost.'),{unconfirmed:true})
  else if(name==='feedback.submission')throw Object.assign(Error('No submission record.'),{accepted:false,status:404});
  return {accepted:true,state};
 };
 await renderAct(async()=>{root=create(React.createElement(FeedbackPanel,{state,act:action}))});
 await renderAct(async()=>root.root.findByType('form').props.onSubmit({preventDefault(){}}));
 const firstRequest=calls.find(row=>row.name==='feedback.submit').args;
 assert.equal(calls.filter(row=>row.name==='feedback.submit').length,1,'No automatic repost follows a lost acknowledgement');
 assert.ok(JSON.stringify(root.toJSON()).includes('Retry same submission'));
 assert.equal(root.root.findAllByProps({'data-action':'feedback.report'}).length,1,'A confirmed missing receipt also permits local handoff');
 await renderAct(async()=>root.root.findByType('form').props.onSubmit({preventDefault(){}}));
 const sends=calls.filter(row=>row.name==='feedback.submit');
 assert.equal(sends.length,2);
 assert.deepEqual(sends[1].args,firstRequest,'The retry uses the exact saved payload and request ID');
 assert.equal(calls.filter(row=>row.name==='feedback.submission').length,2,
  'The lost retry acknowledgement triggers a fresh read instead of reusing the cached first 404');
 await renderAct(async()=>root.unmount());
});

for(const {status,buttonText,requestId} of [
 {status:'unknown',buttonText:'Start new feedback',requestId:'unknown-discard'},
 {status:'failed',buttonText:'New feedback',requestId:'failed-discard'},
]){
 test(`${status} delivery can start new feedback after the busy render commits`,async()=>{
  const state=base(),calls=[];let root,releaseSave,saveStartedResolve,saveResolved=false;
  const saveWait=new Promise(resolve=>releaseSave=resolve),saveStarted=new Promise(resolve=>saveStartedResolve=resolve);
  state.view.feedbackDraft={...draft,pending:{...draft,requestId}};
  state.feedback.requests=[{requestId,status,title:draft.title,message:'Delivery is not confirmed.'}];
  const action=async(name,args)=>{
   calls.push({name,args});
   if(name==='view.update'){
    saveStartedResolve();
    await saveWait;
    saveResolved=true;
    state.view={...state.view,...args.patch};
    root.update(React.createElement(FeedbackPanel,{state,act:action}));
   }
   return {accepted:true};
  };
  await renderAct(async()=>{root=create(React.createElement(FeedbackPanel,{state,act:action}))});
  const start=root.root.findAllByType('button').find(node=>node.children.join('').includes(buttonText));
  assert.ok(start);
  let starting;
  await renderAct(()=>{starting=start.props.onClick()});
  await saveStarted;
  assert.equal(saveResolved,false,'The deferred view update has not resolved');
  assert.equal(root.root.findByProps({id:'feedback-body'}).props.disabled,true,'The setBusy(true) render committed before saving the blank draft');
  assert.equal(root.root.findAllByProps({className:'a-feedback-result'}).length,1,'The previous receipt is still visible while its draft is pending');
  await renderAct(async()=>{releaseSave();await starting});
  assert.equal(state.view.feedbackDraft.pending,undefined);
  assert.equal(root.root.findByProps({id:'feedback-body'}).props.value,'');
  assert.equal(root.root.findAllByProps({className:'a-feedback-result'}).length,0,'Starting new feedback clears the previous receipt banner');
  assert.equal(calls.some(row=>row.name==='feedback.submit'),false);
  assert.equal(state.feedback.requests[0].status,status,'The earlier host receipt remains available in submissions');
  await renderAct(async()=>root.unmount());
 });
}