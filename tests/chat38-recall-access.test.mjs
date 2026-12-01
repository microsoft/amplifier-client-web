// Package B scope regressions: valid producer-bound references, no real history.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {RecallSettings}=await vite.ssrLoadModule('/src/recall.jsx');
test.after(()=>vite.close());globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const settings={revision:1,contribute:false,use:false,excludedSessions:[],maxCallsPerDay:1};
const session={id:'scope-reader',workspace:'/fixture/scope-reader'};
const button=(root,label)=>root.root.findAllByType('button').find(node=>node.children.join('')===label);
const field=(root,id)=>root.root.findByProps({id});
const source=(sessionId,scope,offset)=>({scope,sessionId,messageId:'message-b',sourceRevision:'source-r1',text:offset?'more':'first',nextOffset:offset?null:1});
for(const scope of ['task','workspace','all'])test(`chat38 Recall source retains producer ${scope} scope after picker change and while paging`,async()=>{
 const calls=[];let root;
 const target=scope==='task'?session:scope==='all'?{id:'synthetic-cross-source',workspace:'/fixture/other-scope-reader'}:{id:'synthetic-source',workspace:session.workspace};
 const dispatch=async(name,args)=>{
  calls.push({name,args});
  if(name==='memory.status')return {accepted:true,result:{settings,running:false,attempts:[]}};
  if(name==='recall.search')return {accepted:true,result:{scope,coverage:{status:'ready',indexed:1,total:1},items:[{sessionId:target.id,messageId:'message-b',sourceRevision:'source-r1',reference:{scope,sessionId:target.id,messageId:'message-b',sourceRevision:'source-r1'},session:{...target,title:'Synthetic source'},snippet:'café',role:'user'}],nextOffset:null}};
  if(name==='recall.read'){
   const effectiveScope=args.scope??'workspace';
   assert.equal(args.sourceSessionId,target.id);
   if(!(effectiveScope==='all'||effectiveScope==='task'&&target.id===session.id||effectiveScope==='workspace'&&target.workspace===session.workspace))return {accepted:false,status:403,error:'Synthetic conversation is outside the requested history scope'};
   return {accepted:true,result:source(target.id,effectiveScope,args.offset)};
  }
  throw Error('Unplanned inert action '+name);
 };
 try{
  await act(async()=>{root=create(React.createElement(RecallSettings,{session,act:dispatch}))});
  await act(async()=>field(root,'recall-query').props.onChange({target:{value:'café 決定'}}));
  await act(async()=>field(root,'recall-scope').props.onChange({target:{value:scope}}));
  const searchForm=root.root.findAllByType('form')[0];
  await act(async()=>searchForm.props.onSubmit({preventDefault(){}}));
  await act(async()=>field(root,'recall-scope').props.onChange({target:{value:scope==='all'?'task':'all'}}));
  await act(async()=>button(root,'Read source').props.onClick());
  assert.equal(root.root.findAllByProps({'aria-label':'Verified source'}).length,1,'the registered result must be readable under its producer-bound scope');
  assert.deepEqual(calls.at(-1),{name:'recall.read',args:{sessionId:'scope-reader',sourceSessionId:target.id,messageId:'message-b',sourceRevision:'source-r1',scope}});
  await act(async()=>field(root,'recall-scope').props.onChange({target:{value:scope==='workspace'?'task':'workspace'}}));
  await act(async()=>button(root,'Read more').props.onClick());
  assert.deepEqual(calls.at(-1),{name:'recall.read',args:{sessionId:'scope-reader',sourceSessionId:target.id,messageId:'message-b',sourceRevision:'source-r1',scope,offset:1}});
  assert.match(JSON.stringify(root.toJSON()),/firstmore/);
 }finally{await act(async()=>root?.unmount())}
});
test('chat38 legacy note source without an explicit source scope keeps the narrower default',async()=>{
 const calls=[];let root;
 const dispatch=async(name,args)=>{
  calls.push({name,args});
  if(name==='memory.status')return {accepted:true,result:{settings,running:false,attempts:[]}};
  if(name==='memory.list')return {accepted:true,result:{items:[{id:'legacy-note',scope:'task',revision:1,text:'Legacy source',provenance:{origin:'explicit'},source:{sessionId:'synthetic-source',messageId:'message-b',sourceRevision:'source-r1'}}],nextOffset:null}};
  if(name==='recall.read'){
   const effectiveScope=args.scope??'workspace',target={id:'synthetic-source',workspace:session.workspace};
   assert.equal(args.sourceSessionId,target.id);
   if(!(effectiveScope==='all'||effectiveScope==='task'&&target.id===session.id||effectiveScope==='workspace'&&target.workspace===session.workspace))return {accepted:false,status:403,error:'Synthetic conversation is outside the requested history scope'};
   return {accepted:true,result:source(target.id,effectiveScope,args.offset)};
  }
  throw Error('Unplanned inert action '+name);
 };
 try{
  await act(async()=>{root=create(React.createElement(RecallSettings,{session,act:dispatch}))});
  await act(async()=>field(root,'recall-scope').props.onChange({target:{value:'all'}}));
  await act(async()=>button(root,'Inspect saved memory').props.onClick());
  await act(async()=>button(root,'Read original source').props.onClick());
  assert.deepEqual(calls.at(-1),{name:'recall.read',args:{sessionId:'scope-reader',sourceSessionId:'synthetic-source',messageId:'message-b',sourceRevision:'source-r1'}},'a legacy note must omit scope, not borrow the current all-search selector');
  await act(async()=>field(root,'recall-scope').props.onChange({target:{value:'task'}}));
  await act(async()=>button(root,'Read more').props.onClick());
  assert.deepEqual(calls.at(-1),{name:'recall.read',args:{sessionId:'scope-reader',sourceSessionId:'synthetic-source',messageId:'message-b',sourceRevision:'source-r1',scope:'workspace',offset:1}},'paging must retain the producer workspace readback, not borrow the later task selector');
  assert.match(JSON.stringify(root.toJSON()),/firstmore/);
 }finally{await act(async()=>root?.unmount())}
});
