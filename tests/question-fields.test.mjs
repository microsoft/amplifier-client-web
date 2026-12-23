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
 // Malformed schemas -> present:true, valid:false (never silently treated as absent!)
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
 assert.deepEqual(initialFieldValues(norm),{name:'CLU',usage:'personal',slack:true,github:false});

 // 500 supplementary-plane emojis (1,000 UTF-16 code units) MUST pass; 501 MUST fail!
 const emoji500='🚀'.repeat(500);
 const emoji501='🚀'.repeat(501);
 assert.equal(validateFieldValues(norm,{name:emoji500,usage:'personal',slack:true,github:false}).ok,true);
 assert.equal(validateFieldValues(norm,{name:emoji501,usage:'personal',slack:true,github:false}).ok,false);

 // Required boolean missing MUST fail validation (and strict mode rejects missing boolean without synthesizing default!)
 const reqBool=[{id:'agree',label:'Agree',type:'boolean',required:true,default:true}];
 assert.equal(validateFieldValues(reqBool,{}).ok,false);
 assert.equal(validateFieldValues(reqBool,{agree:false}).ok,true);
 assert.equal(validateFieldValues(reqBool,{agree:true}).ok,true);
 assert.equal(validateFieldValues(norm,{name:'CLU',usage:'personal'},{strict:true}).ok,false);

 // Unknown key & invalid select option rejected
 assert.equal(validateFieldValues(norm,{name:'CLU',usage:'enterprise',slack:true,github:false}).ok,false);
 assert.equal(validateFieldValues(norm,{name:'CLU',usage:'personal',slack:true,github:false,evil:'x'}).ok,false);
});

test('Object.prototype field IDs (toString, constructor, hasOwnProperty), 5+ option dropdown ellipsis, and optional pill None clear work safely',async()=>{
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

  // Zero bogus alerts from Object.prototype lookups!
  assert.equal(r.root.findAll(n=>n.props?.role==='alert').length,0);

  // Required 5+ option dropdown renders real ellipsis (…), NEVER literal \u2026!
  const sel=r.root.findByType('select');
  const selText=textOf(r.toJSON());
  assert.doesNotMatch(selText,/\\u2026/);
  assert.match(selText,/Choose an option…/);
  assert.ok(sel);

  // Optional pill select uses native radio inputs and includes a "None" clear option!
  const radios=r.root.findAll(el=>el.type==='input'&&el.props.type==='radio');
  assert.ok(radios.some(rad=>rad.props.value===''));
  assert.ok(radios.some(rad=>rad.props.value==='a'));

  // Text input does NOT set UTF-16 HTML maxLength attribute!
  const textInp=r.root.find(el=>el.type==='input'&&el.props.type==='text');
  assert.equal(textInp.props.maxLength,undefined);

  // Saved answer with optional `toString` field omitted recovers cleanly (not corrupt!)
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

test('Lost-reply confirmation locks inputs, preserves command ID, syncs displayed values from saved command over missing/conflicting draft, and cleans :fields on close',async()=>{
 const origLocal=globalThis.localStorage,origSession=globalThis.sessionStorage;
 globalThis.localStorage=makeStorage();
 globalThis.sessionStorage=makeStorage();
 try{
  const state={client:{id:'c-1',hostInstanceId:'h-1',historyScope:'hs-1'}};
  confirmAuthenticationBaseline(state.client,authenticationBoundary().generation);
  const q=makeQuestion({id:'q-lost-1'});
  const scope=questionComposeScope(state,'s-1',q,null,authenticationBoundary());
  const draftKey=questionComposeKey(scope);

  // 1. Live lost reply -> locks inputs, ignores edits, Confirm saved answer resends EXACT same command ID!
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
  // Draft persisted to sessionStorage under :fields
  assert.ok(globalThis.sessionStorage.getItem(draftKey+':fields'));
  await act(async()=>{await r.root.findByType('form').props.onSubmit({preventDefault(){}});});
  assert.equal(calls.length,1);

  // Inputs are now disabled/locked, button reads "Confirm saved answer", editField is ignored!
  const lockedInput=r.root.find(el=>el.type==='input'&&el.props.type==='text');
  assert.equal(lockedInput.props.disabled,true);
  act(()=>{lockedInput.props.onChange({target:{value:'MUTATED'}});});
  assert.equal(r.root.find(el=>el.type==='input'&&el.props.type==='text').props.value,'JARVIS');
  const confirmBtn=r.root.find(el=>el.type==='button'&&el.props.type==='submit');
  assert.match(textOf(confirmBtn.props),/Confirm saved answer/);

  // Confirm saved answer resends EXACT same command ID & values!
  await act(async()=>{await confirmBtn.props.onClick({preventDefault(){}});});
  assert.equal(calls.length,2);
  assert.equal(calls[1].meta.id,calls[0].meta.id);
  assert.deepEqual(calls[1].args,calls[0].args);

  // 2. Reload recovery with conflicting/missing :fields draft MUST display the saved command's values!
  globalThis.sessionStorage.setItem(draftKey+':fields',JSON.stringify({version:1,values:{name:'STALE_DRAFT',usage:'personal',slack:true,github:false}}));
  let rReload;
  act(()=>{rReload=create(h(Questions,{session:{id:'s-1',questions:[q]},state,dispatch}));});
  assert.equal(rReload.root.find(el=>el.type==='input'&&el.props.type==='text').props.value,'JARVIS');
  assert.equal(rReload.root.find(el=>el.type==='input'&&el.props.type==='text').props.disabled,true);

  // 3. Answering/closing removes :fields draft cleanly!
  const closed=makeQuestion({id:'q-lost-1',status:'answered',answer:{text:'ok',values:{name:'JARVIS',usage:'personal',slack:true,github:false},questionRevision:1},delivery:{status:'accepted',inputId:'question:q-lost-1:answer'}});
  act(()=>{rReload.update(h(Questions,{session:{id:'s-1',questions:[closed]},state,dispatch,history:true}));});
  assert.equal(globalThis.sessionStorage.getItem(draftKey+':fields'),null);
 }finally{
  globalThis.localStorage=origLocal;
  globalThis.sessionStorage=origSession;
 }
});

test('Corrupt fields draft, unauthenticated card, malformed fields schema, and array answer.values fail closed safely',async()=>{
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

  // 2. Unauthenticated card reads NO draft, shows defaults while disabled!
  const unauthState={client:{id:'c-1',hostInstanceId:'other-host',historyScope:'other-scope'}};
  let rUnauth;
  act(()=>{rUnauth=create(h(Questions,{session:{id:'s-1',questions:[makeQuestion({id:'q-unauth-1'})]},state:unauthState,dispatch:async()=>{calls.push(1);return {accepted:true};}}));});
  assert.equal(rUnauth.root.findByType('fieldset').props.disabled,true);
  assert.equal(rUnauth.root.find(el=>el.type==='input'&&el.props.type==='text').props.value,'CLU');

  // 3. Malformed fields schema shows truthful unavailable notice, NEVER falls back to legacy options/free text!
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

  // 5. Non-object/array answer.values falls back cleanly to answer.text!
  const arrAns=makeQuestion({
   id:'q-arr-1',
   status:'answered',
   answer:{text:'FALLBACK_TEXT_SUMMARY',values:['not','an','object'],questionRevision:1},
   delivery:{status:'accepted',inputId:'question:q-arr-1:answer'},
  });
  let rArr;
  act(()=>{rArr=create(h(Questions,{session:{id:'s-1',questions:[arrAns]},state,dispatch:async()=>({accepted:true}),history:true}));});
  assert.match(textOf(rArr.toJSON()),/FALLBACK_TEXT_SUMMARY/);
 }finally{
  globalThis.localStorage=origLocal;
  globalThis.sessionStorage=origSession;
 }
});
