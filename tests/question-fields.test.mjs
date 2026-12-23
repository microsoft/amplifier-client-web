import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const h=React.createElement;
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {Questions}=await server.ssrLoadModule('/src/questions.jsx');
const {parseQuestionFields,normalizeQuestionFields,initialFieldValues,validateFieldValues,readQuestionFieldDraft,writeQuestionFieldDraft}=await server.ssrLoadModule('/src/question-fields.js');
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
 {id:'tier',label:'Optional tier',type:'select',required:false,default:'pro',options:[{value:'free',label:'Free'},{value:'pro',label:'Pro'}]},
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

test('parseQuestionFields distinguishes absent vs malformed schemas and validateFieldValues enforces strict types, Unicode code points, and required booleans',()=>{
 assert.deepEqual(parseQuestionFields(undefined),{present:false,valid:true,fields:[]});
 assert.deepEqual(parseQuestionFields(null),{present:false,valid:true,fields:[]});
 for(const bad of [
  [],
  'not-array',
  [{id:'a',label:'A',type:'text',required:'yes'}],
  [{id:'a',label:'A',type:'text'},{id:'a',label:'B',type:'text'}],
  [{id:'s',label:'S',type:'select',options:[{value:'only',label:'Only'}]}],
  Array.from({length:9},(_,i)=>({id:`f${i}`,label:`F${i}`,type:'text'})),
 ]){
  const parsed=parseQuestionFields(bad);
  assert.equal(parsed.present,true);
  assert.equal(parsed.valid,false);
  assert.deepEqual(parsed.fields,[]);
 }

 const norm=normalizeQuestionFields(sampleFields);
 assert.deepEqual(initialFieldValues(norm),{name:'CLU',usage:'personal',tier:'pro',slack:true,github:false});

 // Trimming + optional select omitted when ''
 const trimmed=validateFieldValues(norm,{name:'  CLU  ',usage:'personal',tier:'',slack:true,github:false});
 assert.equal(trimmed.ok,true);
 assert.deepEqual(trimmed.values,{name:'CLU',usage:'personal',slack:true,github:false});

 // 500 supplementary-plane emojis (1,000 UTF-16 code units) pass; 501 fail
 assert.equal(validateFieldValues(norm,{name:'🚀'.repeat(500),usage:'personal',slack:true,github:false}).ok,true);
 assert.equal(validateFieldValues(norm,{name:'🚀'.repeat(501),usage:'personal',slack:true,github:false}).ok,false);

 // Required text, required select, required boolean, unknown key, invalid option
 assert.equal(validateFieldValues(norm,{name:'   ',usage:'personal',slack:true,github:false}).ok,false);
 assert.equal(validateFieldValues(norm,{name:'CLU',usage:'',slack:true,github:false}).ok,false);
 assert.equal(validateFieldValues(norm,{name:'CLU',usage:'enterprise',slack:true,github:false}).ok,false);
 assert.equal(validateFieldValues(norm,{name:'CLU',usage:'personal',slack:true,github:false,evil:'x'}).ok,false);
 const reqBool=[{id:'agree',label:'Agree',type:'boolean',required:true,default:true}];
 assert.equal(validateFieldValues(reqBool,{}).ok,false);
 assert.equal(validateFieldValues(reqBool,{agree:false}).ok,true);
 assert.equal(validateFieldValues(norm,{name:'CLU',usage:'personal'},{strict:true}).ok,false);
});

test('Draft round-trip, wrong-type draft corruption, and saved-command value validation work cleanly',()=>{
 const storage=makeStorage();
 const norm=normalizeQuestionFields(sampleFields);
 writeQuestionFieldDraft(storage,'k:fields',{name:'Nova',usage:'work',tier:'',slack:false,github:true});
 const loaded=readQuestionFieldDraft(storage,'k:fields',norm);
 assert.equal(loaded.corrupt,false);
 assert.deepEqual(loaded.values,{name:'Nova',usage:'work',tier:'',slack:false,github:true});

 // Wrong value type in draft -> corrupt
 storage.setItem('k:fields',JSON.stringify({version:1,values:{name:123}}));
 assert.equal(readQuestionFieldDraft(storage,'k:fields',norm).corrupt,true);

 // Invalid saved command values -> corrupt
 const q=makeQuestion();
 const scope={sessionId:'s-1',questionId:'q-intake-1'};
 storage.setItem('k:answer',JSON.stringify({
  id:'cmd-bad',
  args:{sessionId:'s-1',id:'q-intake-1',expectedRevision:1,values:{name:'CLU',usage:'bogus',slack:true,github:false}},
 }));
 assert.equal(readQuestionAnswer(storage,'k:answer',scope,q).corrupt,true);
});

test('Happy path: edit text, select radio pill, clear optional pill to None, toggle checkbox, enforce required errors, submit trimmed values, and render answered summary',async()=>{
 const origLocal=globalThis.localStorage,origSession=globalThis.sessionStorage;
 globalThis.localStorage=makeStorage();
 globalThis.sessionStorage=makeStorage();
 try{
  const state={client:{id:'c-1',hostInstanceId:'h-1',historyScope:'hs-1'}};
  confirmAuthenticationBaseline(state.client,authenticationBoundary().generation);
  const calls=[];
  const dispatch=async(action,args,meta)=>{calls.push({action,args,meta});return {accepted:true};};

  let r;
  act(()=>{r=create(h(Questions,{session:{id:'s-1',questions:[makeQuestion()]},state,dispatch}));});

  // Edit text with whitespace, switch usage pill to Work, clear optional tier pill to None, toggle GitHub checkbox
  const textInp=r.root.find(el=>el.type==='input'&&el.props.type==='text');
  assert.equal(textInp.props.value,'CLU');
  act(()=>{textInp.props.onChange({target:{value:'  JARVIS  '}});});
  const workRadio=r.root.find(el=>el.type==='input'&&el.props.type==='radio'&&el.props.value==='work');
  act(()=>{workRadio.props.onChange();});
  const noneRadio=r.root.find(el=>el.type==='input'&&el.props.type==='radio'&&el.props.value==='');
  act(()=>{noneRadio.props.onChange();});
  const checkboxes=r.root.findAll(el=>el.type==='input'&&el.props.type==='checkbox');
  assert.equal(checkboxes.length,2);
  act(()=>{checkboxes[1].props.onChange({target:{checked:true}});});

  await act(async()=>{await r.root.findByType('form').props.onSubmit({preventDefault(){}});});
  assert.equal(calls.length,1);
  assert.equal(calls[0].action,'question.answer');
  assert.deepEqual(calls[0].args,{
   sessionId:'s-1',
   id:'q-intake-1',
   expectedRevision:1,
   values:{name:'JARVIS',usage:'work',slack:true,github:true},
  });

  // Required text & select errors prevent dispatch and set aria-invalid="true"
  const emptyQ=makeQuestion({
   id:'q-req-err',
   fields:[
    {id:'name',label:'Assistant name',type:'text',required:true},
    {id:'usage',label:'Usage',type:'select',required:true,options:[{value:'personal',label:'Personal'},{value:'work',label:'Work'}]},
   ],
  });
  let rErr;
  act(()=>{rErr=create(h(Questions,{session:{id:'s-1',questions:[emptyQ]},state,dispatch}));});
  await act(async()=>{await rErr.root.findByType('form').props.onSubmit({preventDefault(){}});});
  assert.equal(calls.length,1);
  const errText=textOf(rErr.toJSON());
  assert.match(errText,/This field is required/i);
  assert.match(errText,/Select an option/i);
  assert.equal(rErr.root.find(el=>el.type==='input'&&el.props.type==='text').props['aria-invalid'],'true');

  // Answered summary renders exact <dl data-part="question-fields-summary"> inside .a-question-result
  const answeredQ=makeQuestion({
   status:'answered',
   answer:{text:'plain fallback',values:{name:'JARVIS',usage:'work',slack:true,github:true},questionRevision:1},
   delivery:{status:'accepted',inputId:'question:q-intake-1:answer'},
  });
  let rAns;
  act(()=>{rAns=create(h(Questions,{session:{id:'s-1',questions:[answeredQ]},state,dispatch,history:true}));});
  const dl=rAns.root.find(el=>el.type==='dl'&&el.props['data-part']==='question-fields-summary');
  const dlText=textOf(dl);
  assert.match(dlText,/Assistant name/);
  assert.match(dlText,/JARVIS/);
  assert.match(dlText,/Work/);
  assert.match(dlText,/—/); // cleared optional tier shows em-dash
  assert.match(dlText,/Yes/);
 }finally{
  globalThis.localStorage=origLocal;
  globalThis.sessionStorage=origSession;
 }
});

test('Object.prototype field IDs (toString, constructor, hasOwnProperty) and 5+ option dropdown ellipsis work safely',async()=>{
 const origLocal=globalThis.localStorage,origSession=globalThis.sessionStorage;
 globalThis.localStorage=makeStorage();
 globalThis.sessionStorage=makeStorage();
 try{
  const state={client:{id:'c-1',hostInstanceId:'h-1',historyScope:'hs-1'}};
  confirmAuthenticationBaseline(state.client,authenticationBoundary().generation);
  const protoFields=[
   {id:'constructor',label:'Constructor field',type:'text',required:true,default:'ok'},
   {id:'toString',label:'Optional select',type:'select',required:false,options:[{value:'a',label:'Alpha'},{value:'b',label:'Beta'}]},
   {id:'hasOwnProperty',label:'Large required select',type:'select',required:true,options:[
    {value:'1',label:'One'},{value:'2',label:'Two'},{value:'3',label:'Three'},{value:'4',label:'Four'},{value:'5',label:'Five'},
   ]},
  ];
  const q=makeQuestion({id:'q-proto',fields:protoFields});
  let r;
  act(()=>{r=create(h(Questions,{session:{id:'s-1',questions:[q]},state,dispatch:async()=>({accepted:true})}));});
  assert.equal(r.root.findAll(n=>n.props?.role==='alert').length,0);
  const selText=textOf(r.toJSON());
  assert.doesNotMatch(selText,/\\u2026/);
  assert.match(selText,/Choose an option…/);
  assert.equal(r.root.find(el=>el.type==='input'&&el.props.type==='text').props.maxLength,undefined);

  const scope={sessionId:'s-1',questionId:'q-proto'};
  globalThis.sessionStorage.setItem('proto:answer',JSON.stringify({
   id:'cmd-proto-1',
   args:{sessionId:'s-1',id:'q-proto',expectedRevision:1,values:{constructor:'ok',hasOwnProperty:'3'}},
  }));
  const rec=readQuestionAnswer(globalThis.sessionStorage,'proto:answer',scope,q);
  assert.equal(rec.corrupt,false);
  assert.equal(rec.request.id,'cmd-proto-1');
 }finally{
  globalThis.localStorage=origLocal;
  globalThis.sessionStorage=origSession;
 }
});

test('Lost-reply recovery locks inputs, keeps command ID, preserves cleared optional select as None across reload (missing & conflicting drafts), and cleans :fields on close',async()=>{
 const origLocal=globalThis.localStorage,origSession=globalThis.sessionStorage;
 globalThis.localStorage=makeStorage();
 globalThis.sessionStorage=makeStorage();
 try{
  const state={client:{id:'c-1',hostInstanceId:'h-1',historyScope:'hs-1'}};
  confirmAuthenticationBaseline(state.client,authenticationBoundary().generation);
  const q=makeQuestion({id:'q-lost-1'});
  const scope=questionComposeScope(state,'s-1',q,null,authenticationBoundary());
  const draftKey=questionComposeKey(scope);

  const calls=[];
  let attempt=0;
  const dispatch=async(action,args,meta)=>{
   calls.push({action,args,meta});
   attempt++;
   if(attempt===1)throw Error('Network lost');
   return {accepted:true};
  };
  let r;
  act(()=>{r=create(h(Questions,{session:{id:'s-1',questions:[q]},state,dispatch}));});
  act(()=>{r.root.find(el=>el.type==='input'&&el.props.type==='text').props.onChange({target:{value:'JARVIS'}});});
  // Clear defaulted optional select `tier` (default: 'pro') to None ('') before lost submit!
  act(()=>{r.root.find(el=>el.type==='input'&&el.props.type==='radio'&&el.props.value==='').props.onChange();});
  assert.ok(globalThis.sessionStorage.getItem(draftKey+':fields'));
  await act(async()=>{await r.root.findByType('form').props.onSubmit({preventDefault(){}});});
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0].args.values,{name:'JARVIS',usage:'personal',slack:true,github:false});

  // Inputs locked, editField ignored, Confirm saved answer resends exact same command ID!
  const lockedInput=r.root.find(el=>el.type==='input'&&el.props.type==='text');
  assert.equal(lockedInput.props.disabled,true);
  act(()=>{lockedInput.props.onChange({target:{value:'MUTATED'}});});
  assert.equal(r.root.find(el=>el.type==='input'&&el.props.type==='text').props.value,'JARVIS');
  const confirmBtn=r.root.find(el=>el.type==='button'&&el.props.type==='submit');
  assert.match(textOf(confirmBtn.props),/Confirm saved answer/);
  await act(async()=>{await confirmBtn.props.onClick({preventDefault(){}});});
  assert.equal(calls.length,2);
  assert.equal(calls[1].meta.id,calls[0].meta.id);
  assert.deepEqual(calls[1].args,calls[0].args);

  // Reload with MISSING :fields draft -> MUST show None checked (NOT default 'pro') and 'JARVIS'!
  globalThis.sessionStorage.removeItem(draftKey+':fields');
  let rMissingDraft;
  act(()=>{rMissingDraft=create(h(Questions,{session:{id:'s-1',questions:[q]},state,dispatch}));});
  assert.equal(rMissingDraft.root.find(el=>el.type==='input'&&el.props.type==='text').props.value,'JARVIS');
  assert.equal(rMissingDraft.root.find(el=>el.type==='input'&&el.props.type==='radio'&&el.props.value==='').props.checked,true);
  assert.equal(rMissingDraft.root.find(el=>el.type==='input'&&el.props.type==='radio'&&el.props.value==='pro').props.checked,false);

  // Reload with CONFLICTING :fields draft -> MUST still display saved command values (JARVIS + None)!
  globalThis.sessionStorage.setItem(draftKey+':fields',JSON.stringify({version:1,values:{name:'STALE_DRAFT',usage:'work',tier:'pro',slack:false,github:true}}));
  let rConflictDraft;
  act(()=>{rConflictDraft=create(h(Questions,{session:{id:'s-1',questions:[q]},state,dispatch}));});
  assert.equal(rConflictDraft.root.find(el=>el.type==='input'&&el.props.type==='text').props.value,'JARVIS');
  assert.equal(rConflictDraft.root.find(el=>el.type==='input'&&el.props.type==='radio'&&el.props.value==='').props.checked,true);
  assert.equal(rConflictDraft.root.find(el=>el.type==='input'&&el.props.type==='radio'&&el.props.value==='pro').props.checked,false);

  // Closing removes :fields draft
  const closed=makeQuestion({id:'q-lost-1',status:'answered',answer:{text:'ok',values:{name:'JARVIS',usage:'personal',slack:true,github:false},questionRevision:1},delivery:{status:'accepted',inputId:'question:q-lost-1:answer'}});
  act(()=>{rConflictDraft.update(h(Questions,{session:{id:'s-1',questions:[closed]},state,dispatch,history:true}));});
  assert.equal(globalThis.sessionStorage.getItem(draftKey+':fields'),null);
 }finally{
  globalThis.localStorage=origLocal;
  globalThis.sessionStorage=origSession;
 }
});

test('Corrupt fields draft, unauthenticated isolation with seeded storage, malformed fields schema, and array answer.values fallback fail closed safely',async()=>{
 const origLocal=globalThis.localStorage,origSession=globalThis.sessionStorage;
 globalThis.localStorage=makeStorage();
 globalThis.sessionStorage=makeStorage();
 try{
  const state={client:{id:'c-1',hostInstanceId:'h-1',historyScope:'hs-1'}};
  confirmAuthenticationBaseline(state.client,authenticationBoundary().generation);
  const q=makeQuestion({id:'q-corrupt-1'});
  const scope=questionComposeScope(state,'s-1',q,null,authenticationBoundary());
  const draftKey=questionComposeKey(scope);

  // 1. Corrupt :fields draft disables card, keeps record, sends nothing!
  globalThis.sessionStorage.setItem(draftKey+':fields',JSON.stringify({version:99,values:{name:'X'}}));
  const calls=[];
  let rCor;
  act(()=>{rCor=create(h(Questions,{session:{id:'s-1',questions:[q]},state,dispatch:async()=>{calls.push(1);return {accepted:true};}}));});
  assert.equal(rCor.root.findByType('fieldset').props.disabled,true);
  assert.match(textOf(rCor.toJSON()),/Saved answer recovery could not be validated/i);
  await act(async()=>{await rCor.root.findByType('form').props.onSubmit({preventDefault(){}});});
  assert.equal(calls.length,0);
  assert.ok(globalThis.sessionStorage.getItem(draftKey+':fields'));

  // 2. Unauthenticated isolation: seed BOTH :fields and :answer under the unauthenticated key -> card MUST ignore both, show defaults, and NOT lock!
  const unauthState={client:{id:'c-1',hostInstanceId:'other-host',historyScope:'other-scope'}};
  const unauthQ=makeQuestion({id:'q-unauth-1'});
  const unauthScope=questionComposeScope(unauthState,'s-1',unauthQ,null,authenticationBoundary());
  const unauthKey=questionComposeKey(unauthScope);
  globalThis.sessionStorage.setItem(unauthKey+':fields',JSON.stringify({version:1,values:{name:'LEAKED_DRAFT',usage:'work',tier:'free',slack:false,github:true}}));
  globalThis.sessionStorage.setItem(unauthKey+':answer',JSON.stringify({
   id:'cmd-unauth',
   args:{sessionId:'s-1',id:'q-unauth-1',expectedRevision:1,values:{name:'LEAKED_ANSWER',usage:'work',slack:false,github:true}},
  }));
  let rUnauth;
  act(()=>{rUnauth=create(h(Questions,{session:{id:'s-1',questions:[unauthQ]},state:unauthState,dispatch:async()=>{calls.push(1);return {accepted:true};}}));});
  assert.equal(rUnauth.root.findByType('fieldset').props.disabled,true);
  assert.equal(rUnauth.root.find(el=>el.type==='input'&&el.props.type==='text').props.value,'CLU');
  assert.doesNotMatch(textOf(rUnauth.toJSON()),/Confirm saved answer|LEAKED_DRAFT|LEAKED_ANSWER/);

  // 3. Malformed fields schema shows truthful notice, NEVER falls back to legacy options/free text!
  const malformedQ=makeQuestion({
   id:'q-malformed-1',
   options:[{id:'opt1',label:'Legacy Option Should Not Render'}],
   allowFreeText:true,
   fields:[{id:'x',label:'Bad',type:'text',required:'yes'}],
  });
  let rMal;
  act(()=>{rMal=create(h(Questions,{session:{id:'s-1',questions:[malformedQ]},state,dispatch:async()=>{calls.push(1);return {accepted:true};}}));});
  const malText=textOf(rMal.toJSON());
  assert.match(malText,/structured question could not be validated/i);
  assert.doesNotMatch(malText,/Legacy Option Should Not Render/);
  assert.equal(rMal.root.findAll(el=>el.type==='button'&&el.props['data-action']==='question.answer').length,0);

  // 4. Saved option answer rejected as corrupt on a structured fields question!
  globalThis.sessionStorage.setItem('opt:answer',JSON.stringify({
   id:'cmd-opt',
   args:{sessionId:'s-1',id:'q-intake-1',expectedRevision:1,optionId:'opt1'},
  }));
  assert.equal(readQuestionAnswer(globalThis.sessionStorage,'opt:answer',{sessionId:'s-1',questionId:'q-intake-1'},makeQuestion()).corrupt,true);

  // 5. Array answer.values renders NO <dl> and renders FALLBACK_TEXT_SUMMARY inside .a-question-result!
  const arrAns=makeQuestion({
   id:'q-arr-1',
   status:'answered',
   answer:{text:'FALLBACK_TEXT_SUMMARY',values:['not','an','object'],questionRevision:1},
   delivery:{status:'accepted',inputId:'question:q-arr-1:answer'},
  });
  let rArr;
  act(()=>{rArr=create(h(Questions,{session:{id:'s-1',questions:[arrAns]},state,dispatch:async()=>({accepted:true}),history:true}));});
  assert.equal(rArr.root.findAllByType('dl').length,0);
  const resultDiv=rArr.root.find(el=>el.type==='div'&&el.props.className==='a-question-result');
  assert.match(textOf(resultDiv),/FALLBACK_TEXT_SUMMARY/);
 }finally{
  globalThis.localStorage=origLocal;
  globalThis.sessionStorage=origSession;
 }
});
