// I06 discriminators only. Every dispatch returns inert producer data.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,cacheDir:'node_modules/.vite-i06-unit',
 server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {RelatedWork,CoordinationPanel}=await vite.ssrLoadModule('/src/coordination.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>vite.close());
const text=node=>typeof node==='string'?node:(node?.children||[]).map(text).join('');
const button=(root,label)=>root.root.findAllByType('button').find(node=>text(node)===label);
// Opening an original records this specific button for focus restoration.
const openOriginal=node=>act(async()=>node.props.onClick({currentTarget:node}));
const ok=result=>({accepted:true,result});
const defer=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve}};
const peer=(id,title='Same visible name')=>({target:{sessionId:id},title,kind:'root',status:'idle'});
const request={requestId:'exact-A',senderSessionId:'own',target:{sessionId:'peer-A'},messageId:'submitted-A',delivery:'accepted',
 response:{status:'sealed',outcome:'success',qualified:false,text:'Context-only report',responseRevision:1}};
const exact=(id='exact-A')=>({receipt:{...request,requestId:id,response:{status:'sealed',outcome:'success',qualified:true,
 text:'Previously inspected report',terminalMessageId:'terminal-A-3',responseRevision:3}},
 returnState:{subscription:{registered:true,status:'waiting'}},detail:'Exact inspected identity A/3'});
async function mount(Component,props){let root;await act(async()=>{root=create(React.createElement(Component,props))});return root}
async function close(root){await act(async()=>root?.unmount())}

test('a confirmed targets refresh clears only its own alert and keeps watched state and the unsent draft',async()=>{
 let root;const reads=[],calls=[];
 const target={...peer('A','Original target'),canFollowup:true};
 const key=JSON.stringify(['A',null]),storage=new Map([['amplifier-coordination-v1',JSON.stringify({
  selected:[target.target],drafts:{[key]:'Unsent synthetic draft'},cursors:{[key]:'prior-cursor'},
  results:{[key]:[{id:'r1',text:'Prior watched report'}]}
 })]]);
 const previousStorage=globalThis.sessionStorage;
 globalThis.sessionStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 const dispatch=async(action,args)=>{
  calls.push({action,args});
  if(action==='coordination.context')return ok({workspace:'/inert',requests:[]});
  if(action==='coordination.list'){
   if(args.limit===20)return ok({items:[]});
   assert.deepEqual(args,{workspace:'/inert',limit:100});
   if(!reads.length){reads.push(null);return ok({items:[target]})}
   const read=defer();reads.push(read);return read.promise;
  }
  if(action==='coordination.wait')return ok({errors:[{error:'Synthetic watch error'}]});
  if(action==='coordination.followup')return {delivery:'unknown'};
  throw Error('Forbidden '+action);
 };
 const alerts=()=>root.root.findAllByProps({role:'alert'}).map(text);
 try{
  root=await mount(CoordinationPanel,{dispatch,sessionId:'own'});
  const details=root.root.findAllByType('details').find(node=>text(node.findAllByType('summary')[0])==='Follow up or watch work');
  await act(async()=>details.props.onToggle({currentTarget:{open:true}}));
  const targetRow=()=>details.findAllByType('section').find(node=>node.props.className==='a-coordination-target');
  await act(async()=>targetRow().findByType('form').props.onSubmit({preventDefault(){}}));
  const unknown='Delivery is unknown. Work was not replayed. Inspect the target before sending another instruction.';
  const begin=async()=>{await act(async()=>{button(root,'Refresh targets').props.onClick()});return reads.at(-1)};
  const refused=await begin(),late=await begin(),newer=await begin();
  await act(async()=>newer.resolve({accepted:false,error:'Current list refusal'}));
  await act(async()=>late.resolve(ok({items:[{...target,title:'Stale target'}]})));
  await act(async()=>refused.resolve({accepted:false,error:'Stale refusal'}));
  assert.deepEqual(alerts(),['Current list refusal',unknown,'Synthetic watch error']);
  assert.match(text(root.toJSON()),/Original target/);assert.doesNotMatch(text(root.toJSON()),/Stale target/);
  const malformed=await begin();await act(async()=>malformed.resolve(ok({items:[{target:{}}]})));
  assert.deepEqual(alerts(),['Targets could not be read. Refresh to try again.',unknown,'Synthetic watch error']);
  const repeated=await begin();await act(async()=>repeated.resolve({accepted:false,error:'Repeated list refusal'}));
  assert.deepEqual(alerts(),['Repeated list refusal',unknown,'Synthetic watch error']);
  const retry=await begin();
  assert.equal(alerts()[0],'Repeated list refusal');
  await act(async()=>retry.resolve(ok({items:[{...target,title:'Recovered target'}]})));
  assert.deepEqual(alerts(),[unknown,'Synthetic watch error']);
  assert.match(text(root.toJSON()),/Recovered target/);
  assert.match(text(root.toJSON()),/Prior watched report/);
  assert.equal(targetRow().findByType('input').props.checked,true);
  assert.equal(targetRow().findByType('textarea').props.value,'Unsent synthetic draft');
  assert.equal(calls.filter(c=>c.action==='coordination.followup').length,1);
  assert.deepEqual(calls.filter(c=>c.action==='coordination.wait').map(c=>c.args.targets),
   [[{sessionId:'A',afterCursor:'prior-cursor'}]]);
 }finally{
  for(const read of reads)read?.resolve(ok({items:[]}));
  await close(root);globalThis.sessionStorage=previousStorage;
 }
});

test('closing the targets panel retires a pending context read before listing',async()=>{
 let root,hold=false;const read=defer(),calls=[];
 const dispatch=async(action,args)=>{
  calls.push([action,args]);
  if(action==='coordination.context')return hold?read.promise:ok({workspace:'/inert',requests:[]});
  if(action==='coordination.list')return ok({items:args.limit===100?[peer('A','Original target')]:[]});
  throw Error('Forbidden '+action);
 };
 try{
  root=await mount(CoordinationPanel,{dispatch,sessionId:'own'});
  const details=root.root.findAllByType('details').find(node=>text(node.findAllByType('summary')[0])==='Follow up or watch work');
  await act(async()=>details.props.onToggle({currentTarget:{open:true}}));
  hold=true;const before=calls.length;
  await act(async()=>{button(root,'Refresh targets').props.onClick()});
  assert.deepEqual(calls.slice(before),[['coordination.context',{sessionId:'own'}]]);
  await act(async()=>details.props.onToggle({currentTarget:{open:false}}));
  await act(async()=>read.resolve(ok({workspace:'/old'})));
  assert.deepEqual(calls.slice(before),[['coordination.context',{sessionId:'own'}]]);
  assert.equal(button(root,'Refresh targets'),undefined);
 }finally{read.resolve(ok({workspace:'/inert'}));await close(root)}
});

test('overlapping workspace pages deduplicate stable IDs, not identical visible titles',async()=>{
 const calls=[];let root;
 const dispatch=async(action,args)=>{
  calls.push({action,args});
  if(action==='coordination.context')return ok({workspace:'/inert',requests:[]});
  if(action==='coordination.list')return ok(args.offset?
   {items:[peer('A','Updated A'),peer('B')],nextOffset:null}:{items:[peer('A')],nextOffset:20});
  throw Error('Unexpected action '+action);
 };
 try{
  root=await mount(RelatedWork,{dispatch,sessionId:'own'});
  await act(async()=>button(root,'Load more workspace chats').props.onClick());
  const rows=root.root.findAll(node=>node.props['data-workspace-chat-id']);
  assert.deepEqual(rows.map(node=>node.props['data-workspace-chat-id']),['A','B']);
  assert.match(text(root.toJSON()),/Updated A/);
  assert.deepEqual(calls.filter(c=>c.action==='coordination.list').map(c=>c.args.offset??0),[0,20]);
 }finally{await close(root)}
});

test('watched report IDs deduplicate within one emission and across emissions; equal text with distinct IDs remains',async()=>{
 const map=new Map();globalThis.sessionStorage={getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)};
 const reads=[],calls=[];let root;
 const dispatch=async(action,args,meta={})=>{
  calls.push({action,args});
  if(action==='coordination.context')return ok({workspace:'/inert',requests:[]});
  if(action==='coordination.list')return ok({items:[peer('A','Watch A')],nextOffset:null});
  if(action==='coordination.wait'){
   const pending=defer();reads.push(pending);
   meta.signal.addEventListener('abort',()=>pending.resolve(ok({errors:[],targets:[]})),{once:true});
   return pending.promise;
  }
  throw Error('Forbidden action '+action);
 };
 const emission=(results,nextCursor)=>ok({errors:[],targets:[{...peer('A','Watch A'),nextCursor,results}]});
 try{
  root=await mount(CoordinationPanel,{dispatch,sessionId:'own'});
  const details=root.root.findAllByType('details').find(node=>text(node.findAllByType('summary')[0])==='Follow up or watch work');
  await act(async()=>details.props.onToggle({currentTarget:{open:true}}));
  await act(async()=>root.root.findByType('input').props.onChange());
  await act(async()=>reads[0].resolve(emission([
   {id:'R1',text:'Original exact text'},{id:'R1',text:'Duplicate ID must not replace original'},
   {id:'R2',text:'Original exact text'}],'cursor-1')));
  let rows=root.root.findAll(node=>node.props['data-report-id']);
  assert.deepEqual(rows.map(node=>node.props['data-report-id']),['R1','R2']);
  assert.doesNotMatch(text(root.toJSON()),/Duplicate ID must/);
  await act(async()=>reads[1].resolve(emission([
   {id:'R1',text:'Old ID in later emission'},{id:'R3',text:'Third exact text'}],'cursor-2')));
  rows=root.root.findAll(node=>node.props['data-report-id']);
  assert.deepEqual(rows.map(node=>node.props['data-report-id']),['R1','R2','R3']);
  assert.doesNotMatch(text(root.toJSON()),/Old ID in later/);
  const waits=calls.filter(c=>c.action==='coordination.wait');
  assert.equal(waits[1].args.targets[0].afterCursor,'cursor-1');
  assert.equal(waits[2].args.targets[0].afterCursor,'cursor-2');
  assert.ok(calls.every(c=>['coordination.context','coordination.list','coordination.wait'].includes(c.action)));
 }finally{await close(root)}
});

for(const [name,reply] of [
 ['refused',{accepted:false,error:'Exact result refused'}],
 ['missing',{accepted:true}],
 ['null',{accepted:true,result:null}],
 ['array',{accepted:true,result:[]}],
 ['empty-object',{accepted:true,result:{}}],
 ['foreign-request',{accepted:true,result:exact('exact-B')}],
])test(`${name} exact result preserves the prior inspected result, terminal identity and opened original`,async()=>{
 let root,resultReads=0;const calls=[];
 const dispatch=async(action,args)=>{
  calls.push({action,args});
  if(action==='coordination.context')return ok({workspace:'/inert',requests:[request]});
  if(action==='coordination.list')return ok({items:[]});
  if(action==='coordination.result')return ++resultReads===1?ok(exact()):reply;
  if(action==='coordination.read')return ok({message:{role:'assistant',sessionId:'peer-A',text:'Original saved A/3',id:args.messageId}});
  throw Error('Forbidden '+action);
 };
 try{
  root=await mount(RelatedWork,{dispatch,sessionId:'own'});
  await act(async()=>button(root,'Inspect exact result').props.onClick());
  await openOriginal(button(root,'Open exact terminal message'));
  await act(async()=>button(root,'Inspect exact result').props.onClick());
  const body=text(root.toJSON());
  assert.match(body,/Previously inspected report/);assert.doesNotMatch(body,/Context-only report/);
  assert.match(body,/Original saved A\/3/);assert.match(body,/Exact inspected identity A\/3/);
  assert.equal(root.root.findByProps({'data-request-id':'exact-A'}).props['data-request-id'],'exact-A');
  assert.equal(button(root,'Open exact terminal message').props['data-message-id'],'terminal-A-3');
  assert.ok(root.root.findAllByProps({role:'alert'}).length>0,'Refusal/malformed result is visible, not silently installed');
  assert.equal(calls.filter(c=>c.action==='coordination.read').length,1,'A fallback does not reread or substitute another original');
 }finally{await close(root)}
});

test('exact result recovery clears its own malformed-read alert without replacing prior evidence',async()=>{
 let root,resultReads=0;const calls=[],recovery=defer();
 const dispatch=async(action,args)=>{
  calls.push({action,args});
  if(action==='coordination.context')return ok({workspace:'/inert',requests:[request]});
  if(action==='coordination.list')return ok({items:[]});
  if(action==='coordination.result'){
   resultReads++;
   return resultReads===1?ok(exact()):resultReads===2?ok([]):recovery.promise;
  }
  if(action==='coordination.read')return ok({message:{role:'assistant',sessionId:'peer-A',text:'Original saved A/3',id:args.messageId}});
  throw Error('Forbidden '+action);
 };
 const alerts=()=>root.root.findAll(node=>node.type==='p'&&node.props.role==='alert');
 try{
  root=await mount(RelatedWork,{dispatch,sessionId:'own'});
  await act(async()=>button(root,'Inspect exact result').props.onClick());
  await openOriginal(button(root,'Open exact terminal message'));
  assert.equal(alerts().length,0);
  await act(async()=>button(root,'Inspect exact result').props.onClick());
  assert.equal(alerts().length,1);
  assert.match(text(alerts()[0]),/The exact result could not be read/);
  let settled;
  await act(async()=>{settled=button(root,'Inspect exact result').props.onClick()});
  assert.equal(resultReads,3);
  assert.equal(alerts().length,1,'Pending recovery is not successful recovery');
  await act(async()=>{recovery.resolve(ok(exact()));await settled});
  assert.match(text(root.toJSON()),/Previously inspected report/);
  assert.match(text(root.toJSON()),/Original saved A\/3/);
  assert.equal(button(root,'Open exact terminal message').props['data-message-id'],'terminal-A-3');
  assert.deepEqual(calls.filter(c=>c.action==='coordination.result').map(c=>c.args),
   [{requestId:'exact-A'},{requestId:'exact-A'},{requestId:'exact-A'}]);
  assert.equal(calls.filter(c=>c.action==='coordination.read').length,1);
  assert.equal(alerts().length,0,'A settled successful exact read must clear the error from its prior malformed read');
 }finally{recovery.resolve(ok(exact()));await close(root)}
});

test('late result cannot erase a newer refusal; successful retry preserves other requests and read errors',async()=>{
 let root;const pending=[];
 const dispatch=async(action,args)=>{
  if(action==='coordination.context')return ok({workspace:'/inert',requests:[request,
   {...request,requestId:'exact-B',target:{sessionId:'peer-B'}}]});
  if(action==='coordination.list')return ok({items:[]});
  if(action==='coordination.result'){
   const read=defer();pending.push({...read,id:args.requestId});return read.promise;
  }
  if(action==='coordination.read')throw Error('Original message unavailable');
  throw Error('Forbidden '+action);
 };
 const begin=async id=>{
  const row=root.root.findByProps({'data-request-id':id});
  const inspect=row.findAllByType('button').find(node=>text(node)==='Inspect exact result');
  await act(async()=>{inspect.props.onClick()});
  const read=pending.at(-1);assert.equal(read.id,id);return read;
 };
 const alerts=()=>root.root.findAll(node=>node.type==='p'&&node.props.role==='alert').map(text);
 try{
  root=await mount(RelatedWork,{dispatch,sessionId:'own'});
  await openOriginal(button(root,'Open submitted message'));
  const late=await begin('exact-A'),latest=await begin('exact-A'),unrelated=await begin('exact-B');
  await act(async()=>latest.resolve({accepted:false,error:'Current A refusal'}));
  await act(async()=>unrelated.resolve({accepted:false,error:'Current B refusal'}));
  await act(async()=>late.resolve(ok(exact())));
  assert.deepEqual(alerts(),['Original message unavailable','Current A refusal','Current B refusal']);
  assert.doesNotMatch(text(root.toJSON()),/Previously inspected report/);
  const retry=await begin('exact-A');
  await act(async()=>retry.resolve(ok(exact())));
  assert.deepEqual(alerts(),['Original message unavailable','Current B refusal']);
  assert.match(text(root.toJSON()),/Previously inspected report/);
 }finally{for(const read of pending)read.resolve(ok(exact(read.id)));await close(root)}
});

test('matching unknown receipt without a response remains inspectable rather than being treated as malformed',async()=>{
 let root;const calls=[];
 const dispatch=async(action,args)=>{
  calls.push({action,args});
  if(action==='coordination.context')return ok({workspace:'/inert',requests:[request]});
  if(action==='coordination.list')return ok({items:[]});
  if(action==='coordination.result')return ok({receipt:{...request,response:null,delivery:'unknown'},
   detail:'Original request admission remains unknown',returnState:{subscription:{registered:true,status:'waiting'},
    response:{status:'absent'},qualification:{status:'unknown'}}});
  throw Error('Forbidden '+action);
 };
 try{
  root=await mount(RelatedWork,{dispatch,sessionId:'own'});
  await act(async()=>button(root,'Inspect exact result').props.onClick());
  assert.match(text(root.toJSON()),/Original request admission remains unknown/);
  assert.match(text(root.toJSON()),/Automatic return: Registered/);
  assert.equal(root.root.findAllByProps({role:'alert'}).length,0);
  assert.ok(!button(root,'Open exact terminal message'));
  assert.deepEqual(calls.map(c=>c.action),['coordination.context','coordination.list','coordination.result']);
 }finally{await close(root)}
});