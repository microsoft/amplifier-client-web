import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const h=React.createElement;
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {Questions}=await server.ssrLoadModule('/src/questions.jsx');
const {normalizeQuestionFields,initialFieldValues,validateFieldValues,readQuestionFieldDraft,writeQuestionFieldDraft}=await server.ssrLoadModule('/src/question-fields.js');
const {readQuestionAnswer,questionComposeScope,questionComposeKey}=await server.ssrLoadModule('/src/question-compose.js');
const {confirmAuthenticationBaseline,authenticationBoundary}=await server.ssrLoadModule('/src/api.js');
test.after(()=>server.close());

const textOf=node=>{
 if(node==null||typeof node==='boolean')return '';
 if(typeof node==='string'||typeof node==='number')return String(node);
 if(Array.isArray(node))return node.map(textOf).join('');
 return textOf(node.children);
};

const sampleFields=[
 {id:'name',label:'Assistant name',type:'text',required:true,default:'CLU',placeholder:'e.g. CLU',description:'Short display name'},
 {id:'usage',label:'Usage',type:'select',required:true,default:'personal',options:[{value:'personal',label:'Personal',description:'Non-work'},{value:'work',label:'Work'}]},
 {id:'slack',label:'Connect Slack',type:'boolean',default:true,description:'Enable Slack DM chat'},
 {id:'github',label:'Connect GitHub',type:'boolean',default:false},
];

const makeQuestion=(patch={})=>({
 id:'q-intake-1',
 sessionId:'s-1',
 prompt:'Confirm your personal assistant setup details.',
 dependency:'Creating the personal assistant instance',
 required:true,
 options:[],
 allowFreeText:false,
 fields:sampleFields,
 status:'pending',
 revision:1,
 contentRevision:1,
 ...patch,
});

const makeStorage=()=>{
 const map=new Map();
 return {
  getItem:k=>map.has(k)?map.get(k):null,
  setItem:(k,v)=>map.set(k,String(v)),
  removeItem:k=>map.delete(k),
 };
};

test('normalizeQuestionFields, initialFieldValues, and validateFieldValues enforce types, defaults, required fields, and unknown-key rejection',()=>{
 const norm=normalizeQuestionFields(sampleFields);
 assert.equal(norm.length,4);
 assert.deepEqual(initialFieldValues(norm),{name:'CLU',usage:'personal',slack:true,github:false});

 const ok=validateFieldValues(norm,{name:'  CLU  ',usage:'personal',slack:true,github:false});
 assert.equal(ok.ok,true);
 assert.deepEqual(ok.values,{name:'CLU',usage:'personal',slack:true,github:false});

 // Missing required text
 const miss=validateFieldValues(norm,{name:'   ',usage:'personal',slack:true,github:false});
 assert.equal(miss.ok,false);
 assert.deepEqual(miss.missing,['name']);

 // Invalid select option
 const badOpt=validateFieldValues(norm,{name:'CLU',usage:'enterprise',slack:true,github:false});
 assert.equal(badOpt.ok,false);
 assert.ok(badOpt.errors.usage);

 // Unknown key rejected
 const extra=validateFieldValues(norm,{name:'CLU',usage:'personal',slack:true,github:false,evil:'x'});
 assert.equal(extra.ok,false);

 // Duplicate field IDs rejected cleanly
 assert.deepEqual(normalizeQuestionFields([{id:'a',label:'A',type:'text'},{id:'a',label:'B',type:'text'}]),[]);
});

test('readQuestionFieldDraft and readQuestionAnswer support structured field drafts and saved-answer recovery',()=>{
 const storage=makeStorage();
 const norm=normalizeQuestionFields(sampleFields);
 writeQuestionFieldDraft(storage,'k:fields',{name:'Nova',usage:'work',slack:false,github:true});
 const loaded=readQuestionFieldDraft(storage,'k:fields',norm);
 assert.equal(loaded.corrupt,false);
 assert.deepEqual(loaded.values,{name:'Nova',usage:'work',slack:false,github:true});

 // Corrupt draft flags corrupt:true
 storage.setItem('k:fields',JSON.stringify({version:1,values:{name:123}}));
 assert.equal(readQuestionFieldDraft(storage,'k:fields',norm).corrupt,true);

 // readQuestionAnswer validates structured values payload
 const q=makeQuestion();
 const scope={sessionId:'s-1',questionId:'q-intake-1'};
 storage.setItem('k:answer',JSON.stringify({
  id:'cmd-1',
  args:{sessionId:'s-1',id:'q-intake-1',expectedRevision:1,values:{name:'CLU',usage:'personal',slack:true,github:false}},
 }));
 const rec=readQuestionAnswer(storage,'k:answer',scope,q);
 assert.equal(rec.corrupt,false);
 assert.deepEqual(rec.request.args.values,{name:'CLU',usage:'personal',slack:true,github:false});

 // Invalid saved values payload fails closed as corrupt
 storage.setItem('k:answer',JSON.stringify({
  id:'cmd-2',
  args:{sessionId:'s-1',id:'q-intake-1',expectedRevision:1,values:{name:'CLU',usage:'bogus',slack:true}},
 }));
 assert.equal(readQuestionAnswer(storage,'k:answer',scope,q).corrupt,true);
});

test('QuestionCard renders compact single-card intake with pre-filled defaults and submits in 1 click, plus supports edits and answered summary',async()=>{
 const origLocal=globalThis.localStorage,origSession=globalThis.sessionStorage;
 globalThis.localStorage=makeStorage();
 globalThis.sessionStorage=makeStorage();
 try{
  const state={client:{id:'c-1',hostInstanceId:'h-1',historyScope:'hs-1'}};
  confirmAuthenticationBaseline(state.client,authenticationBoundary().generation);
  const calls=[];
  const dispatch=async(action,args,meta)=>{
   calls.push({action,args,meta});
   return {accepted:true};
  };
  const session={id:'s-1',questions:[makeQuestion()]};
  let renderer;
  act(()=>{renderer=create(h(Questions,{session,state,dispatch}));});

  // Pre-filled defaults render cleanly and Submit works in 1 click!
  const nameInput=renderer.root.find(el=>el.type==='input'&&el.props.type==='text');
  assert.equal(nameInput.props.value,'CLU');
  const personalPill=renderer.root.find(el=>el.type==='button'&&el.props['data-field-option']==='personal');
  assert.equal(personalPill.props['aria-checked'],true);

  // Edit name + select Work + toggle GitHub, then submit!
  act(()=>{nameInput.props.onChange({target:{value:'JARVIS'}});});
  const workPill=renderer.root.find(el=>el.type==='button'&&el.props['data-field-option']==='work');
  act(()=>{workPill.props.onClick();});
  const checkboxes=renderer.root.findAll(el=>el.type==='input'&&el.props.type==='checkbox');
  assert.equal(checkboxes.length,2);
  act(()=>{checkboxes[1].props.onChange({target:{checked:true}});});

  const formEl=renderer.root.findByType('form');
  await act(async()=>{await formEl.props.onSubmit({preventDefault(){}});});
  assert.equal(calls.length,1);
  assert.equal(calls[0].action,'question.answer');
  assert.deepEqual(calls[0].args,{
   sessionId:'s-1',
   id:'q-intake-1',
   expectedRevision:1,
   values:{name:'JARVIS',usage:'work',slack:true,github:true},
  });

  // Required-field error blocks submit cleanly without calling dispatch
  const emptyQ=makeQuestion({id:'q-intake-2',fields:[{id:'name',label:'Assistant name',type:'text',required:true}]});
  let rReq;
  act(()=>{rReq=create(h(Questions,{session:{id:'s-1',questions:[emptyQ]},state,dispatch}));});
  await act(async()=>{await rReq.root.findByType('form').props.onSubmit({preventDefault(){}});});
  assert.equal(calls.length,1);
  assert.match(textOf(rReq.toJSON()),/This field is required/i);

  // Answered state displays clean QuestionFieldsSummary (<dl>)
  const answeredSession={
   id:'s-1',
   questions:[makeQuestion({
    status:'answered',
    answer:{text:'- **Assistant name:** JARVIS',values:{name:'JARVIS',usage:'work',slack:true,github:true},questionRevision:1},
    delivery:{status:'accepted',inputId:'question:q-intake-1:answer'},
   })],
  };
  let rAns;
  act(()=>{rAns=create(h(Questions,{session:answeredSession,state,dispatch,history:true}));});
  const ansText=textOf(rAns.toJSON());
  assert.match(ansText,/Assistant name/);
  assert.match(ansText,/JARVIS/);
  assert.match(ansText,/Work/);
  assert.match(ansText,/Yes/);
 }finally{
  globalThis.localStorage=origLocal;
  globalThis.sessionStorage=origSession;
 }
});
