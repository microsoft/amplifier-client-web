// Card-level regression against production Questions/QuestionCompose. The DOMless
// editor exposes its real props; actual paste/keyboard and real-host projection
// are separate browser checks, not implied by this suite.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {questionComposeKey} from '../src/question-compose.js';
const baseline=process.env.QUESTION_BASELINE_REF;
if(baseline)assert.equal(baseline,'a3fa92a8b3d720a0d32116d62e0dedc0d33e50b1');
// Managed source snapshots do not carry Git history. A caller may supply the
// exact two read-only baseline blobs; verify them before overriding Vite inputs.
const baselineSources=baseline&&process.env.QUESTION_BASELINE_SOURCES
 ?JSON.parse(gunzipSync(Buffer.from(process.env.QUESTION_BASELINE_SOURCES,'base64'))):null;
const baselineHashes={
 'questions.jsx':'bb00de1c63781fd7b9efbe171213446e4c546e3ac2340e578e2b191f36a6bf2e',
 'question-compose.jsx':'07e9ce805affda04e40e70ea0261afb5552971bea50d78c7fd3a9fada2bbb2f6',
};
const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]},plugins:[{
 name:'question-external-domless',enforce:'pre',
 resolveId(source,importer){
  if(source==='./markdown-composer.jsx'&&importer?.endsWith('/src/question-compose.jsx'))return '\0external-test-editor';
  if(['./api','./api.js'].includes(source)&&/\/src\/(questions|question-compose)\.jsx$/.test(importer||''))return '\0external-test-auth';
 },
 load(id){
  if(id==='\0external-test-editor')return `import React from 'react';export function MarkdownComposer(props){return React.createElement('textarea',{...props,onChange:event=>props.onChange(event.target.value,null)})}`;
  if(id==='\0external-test-auth')return `export const clientResume=()=>null;export const authenticationBoundary=()=>globalThis.questionTestAuth;export const captureReviewMutation=()=>({generation:globalThis.questionTestAuth.generation});export const assertReviewMutationCurrent=value=>{if(value.generation!==globalThis.questionTestAuth.generation)throw Error('Authentication changed')};export const onAuthenticationChange=()=>()=>{};export const onAuthenticationBaseline=()=>()=>{};`;
  if(baseline&&/\/src\/(questions|question-compose)\.jsx$/.test(id)){
   const name=id.split('/').at(-1),source=baselineSources?baselineSources[name]:execFileSync('git',['show',baseline+':src/'+name],{encoding:'utf8'});
   assert.equal(createHash('sha256').update(source).digest('hex'),baselineHashes[name]);
   return source;
  }
 }
}]});
const {Questions}=await server.ssrLoadModule('/src/questions.jsx');
test.after(()=>server.close());globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const state={client:{id:'client',hostInstanceId:'host',historyScope:'account'}};
const q={id:'question',revision:3,contentRevision:1,status:'pending',prompt:'Choose a path',required:false,allowFreeText:true,options:[{id:'yes',label:'Yes'}]};
const scope={host:'host',client:'client',historyScope:'account',sessionId:'chat',questionId:q.id,contentRevision:1};
const key=questionComposeKey(scope);
const text=n=>typeof n==='string'?n:Array.isArray(n)?n.map(text).join(''):(n?.children||[]).map(text).join('');
const button=(root,name)=>root.root.findAllByType('button').find(n=>text(n)===name);
const option=root=>root.root.findByProps({className:'a-question-option'});
const compose=root=>root.root.findByType('textarea');
const roots=[];let values;
test.beforeEach(t=>{
 globalThis.questionTestAuth={generation:0,baseline:{host:'host',scope:'account',generation:0}};
 const previous=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');values=new Map();
 Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)}});
 t.after(()=>{if(previous)Object.defineProperty(globalThis,'sessionStorage',previous);else delete globalThis.sessionStorage});
});
test.afterEach(async()=>{for(const root of roots.splice(0))await act(async()=>root.unmount());delete globalThis.questionTestAuth});
function fixture({external=true,mediaReply,answerReply}={}){
 const calls=[];let root;
 const dispatch=async(name,args,meta)=>{
  calls.push({name,args,meta});
  if(name.startsWith('question.attachment.'))return mediaReply?mediaReply(name,args,meta):{accepted:false,status:409,error:'External-agent questions accept text-only answers.'};
  return answerReply?answerReply(name,args,meta):{accepted:true};
 };
 const element=(isExternal=external,question=q)=>React.createElement(Questions,{state,session:{id:'chat',...(isExternal?{externalAgent:{id:'fixture-acp'}}:{}),questions:[question]},dispatch});
 return {calls,async mount(){await act(async()=>{root=create(element())});roots.push(root);return root},async update(isExternal,question=q){await act(async()=>root.update(element(isExternal,question)))}};
}
for(const action of ['text','option','skip'])test('external text-only '+action+' never requests unsupported media',async()=>{
 const f=fixture(),root=await f.mount();
 assert.deepEqual(f.calls,[],'No external attachment discovery');
 assert.equal(root.root.findAllByProps({type:'file'}).length,0);
 assert.equal(button(root,'Attach files'),undefined);assert.equal(button(root,'Check files'),undefined);
 assert.equal(option(root).props.disabled,false);assert.equal(button(root,'Skip question').props.disabled,false);
 if(action==='text'){
  await act(async()=>compose(root).props.onChange({target:{value:'Private Markdown **answer**'}}));
  assert.equal(button(root,'Submit answer').props.disabled,false);
  assert.equal(JSON.parse(values.get(key)).text,'Private Markdown **answer**');
  await act(async()=>root.root.findByType('form').props.onSubmit({preventDefault(){}}));
  assert.deepEqual(f.calls[0].args,{sessionId:'chat',id:q.id,expectedRevision:3,text:'Private Markdown **answer**'});
 }else if(action==='option'){
  await act(async()=>option(root).props.onClick({preventDefault(){}}));
  assert.deepEqual(f.calls[0].args,{sessionId:'chat',id:q.id,expectedRevision:3,optionId:'yes'});
 }else{
  await act(async()=>button(root,'Skip question').props.onClick());
  assert.equal(f.calls[0].name,'question.cancel');assert.equal(f.calls[0].args.expectedRevision,3);
 }
 assert.equal(f.calls.length,1);assert.ok(!f.calls[0].name.startsWith('question.attachment.'));
});
test('external text-only editor permits text paste but refuses file callbacks and drop without reading bytes',async()=>{
 const f=fixture(),root=await f.mount();
 assert.equal(compose(root).props.pasteDisabled,false);
 const file={get name(){assert.fail('File metadata must not be read')},get size(){assert.fail('File bytes must not be read')}};
 await act(async()=>compose(root).props.onFiles([file]));
 let prevented=0,stopped=0;
 await act(async()=>root.root.findByProps({'data-question-compose':''}).props.onDropCapture({dataTransfer:{types:['Files'],files:[file]},preventDefault(){prevented++},stopPropagation(){stopped++}}));
 assert.equal(prevented,1);assert.equal(stopped,1);assert.deepEqual(f.calls,[]);
 assert.match(text(root.toJSON()),/text-only/);
});
test('external unknown answer keeps exact command and draft, disables alternate answer and skip',async()=>{
 const f=fixture({answerReply:()=>{throw Error('Lost answer acknowledgement')}}),root=await f.mount();
 await act(async()=>compose(root).props.onChange({target:{value:'Original private answer'}}));
 await act(async()=>root.root.findByType('form').props.onSubmit({preventDefault(){}}));
 assert.equal(f.calls.length,1);assert.equal(option(root).props.disabled,true);assert.equal(button(root,'Skip question').props.disabled,true);
 assert.equal(compose(root).props.readOnly,true);assert.equal(compose(root).props.value,'Original private answer');
 const first=structuredClone(f.calls[0]);await act(async()=>root.root.findByType('form').props.onSubmit({preventDefault(){}}));
 assert.deepEqual(f.calls[1],first);assert.equal(f.calls.length,2);
});
test('external authentication boundary still rejects retained text/option/skip handlers',async()=>{
 const f=fixture(),root=await f.mount();const oldEdit=compose(root).props.onChange,oldOption=option(root).props.onClick,oldSkip=button(root,'Skip question').props.onClick;
 globalThis.questionTestAuth={generation:1,baseline:null};
 await act(async()=>{oldEdit({target:{value:'must not store'}});oldOption({preventDefault(){}});oldSkip()});
 assert.equal(values.has(key),false);assert.deepEqual(f.calls,[]);
});
for(const mode of ['unsupported','unconfirmed-upload'])test('native media remains fenced without fallback: '+mode,async()=>{
 if(mode==='unconfirmed-upload')values.set(key+':uploads',JSON.stringify([{uploadId:'old-upload',name:'Original.png',size:42}]));
 const f=fixture({external:false,mediaReply:mode==='unsupported'?undefined:async(name,args)=>({accepted:true,result:{...args,attachments:[]}})}),root=await f.mount();
 assert.equal(f.calls[0].name,'question.attachment.list');
 await act(async()=>compose(root).props.onChange({target:{value:'Native draft'}}));
 assert.equal(button(root,'Submit answer').props.disabled,true);assert.equal(option(root).props.disabled,true);assert.equal(button(root,'Skip question').props.disabled,true);
 await act(async()=>{root.root.findByType('form').props.onSubmit({preventDefault(){}});option(root).props.onClick({preventDefault(){}});button(root,'Skip question').props.onClick()});
 assert.ok(f.calls.every(c=>c.name==='question.attachment.list'));
 if(mode==='unconfirmed-upload')assert.ok(values.get(key+':uploads').includes('old-upload'));
});
test('native to external transition keeps unknown upload custody and fences late native callbacks',async()=>{
 const saved=JSON.stringify([{uploadId:'old-upload',name:'Original.png',size:42}]);values.set(key+':uploads',saved);
 let release;const f=fixture({external:false,mediaReply:()=>new Promise(resolve=>release=resolve)}),root=await f.mount();
 const oldFiles=compose(root).props.onFiles;
 await f.update(true);const before=f.calls.length;
 await act(async()=>{oldFiles([{name:'Must not read',size:42}]);release({accepted:true,result:{sessionId:'chat',questionId:q.id,contentRevision:1,attachments:[]}})});
 assert.equal(f.calls.length,before);assert.equal(option(root).props.disabled,false);
 assert.equal(values.get(key+':uploads'),saved);
 await f.update(true,{...q,status:'cancelled'});assert.equal(values.get(key+':uploads'),saved,'External closure must not delete native unresolved records');
});
test('external remount refuses a saved native attachment answer without altering its uncertain identity',async()=>{
 const saved=JSON.stringify({id:'old-answer',args:{sessionId:'chat',id:q.id,expectedRevision:3,text:'Original',attachmentIds:['a'.repeat(32)]},uncertain:true});values.set(key+':answer',saved);
 const f=fixture(),root=await f.mount();
 assert.equal(root.root.findByType('fieldset').props.disabled,true);
 await act(async()=>root.root.findByType('form').props.onSubmit({preventDefault(){}}));
 assert.deepEqual(f.calls,[]);assert.equal(values.get(key+':answer'),saved);
});
