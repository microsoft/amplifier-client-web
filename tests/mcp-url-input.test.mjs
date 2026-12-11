import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
globalThis.document={activeElement:null,body:{},addEventListener(){},removeEventListener(){}};
globalThis.window={};
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {McpInput}=await vite.ssrLoadModule('/src/mcp-input.jsx');
const api=await vite.ssrLoadModule('/src/api.js');
test.after(()=>vite.close());
const button=(component,name)=>component.root.findAllByType('button').find(node=>node.children.join('')===name);
const target='https://provider.example/authorize?step=one';
const input={id:'input',revision:1,status:'pending',mode:'url',serverOrigin:'https://provider.example',requestOrigin:'ui'};
const operation={id:'operation',revision:1,serverId:'server',sessionId:'chat',pendingInput:input};
const receipt={accepted:true,input:{...input,status:'opened',revision:2},operationRevision:2,url:target};
const json=value=>new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}});

async function harness({blocked=false}={}){
 const previousFetch=globalThis.fetch,previousOpen=window.open,posts=[],reads=[],navigations=[],nodes=[],opens=[];
 let finish,component,current=operation;
 const popup={closed:false,opener:{},close(){this.closed=true},document:{
  createElement(tag){const element={tag,click(){navigations.push({href:this.href,rel:this.rel,referrerPolicy:this.referrerPolicy,opener:popup.opener})}};nodes.push(element);return element},
  head:{append(){}},body:{append(){}},
 }};
 window.open=(...args)=>{opens.push(args);return blocked?null:popup};
 globalThis.fetch=async(path,options={})=>{
  if(options.method==='POST'){posts.push({path,body:JSON.parse(options.body)});return new Promise(resolve=>finish=value=>resolve(json(value)))}
  reads.push(path);
  return json({input:{...current.pendingInput,message:'Open the provider',...(current.pendingInput.status==='pending'?{url:target}:{})}});
 };
 const render=()=>React.createElement(McpInput,{operation:current});
 await act(async()=>{component=create(render())});
 return {component,popup,posts,reads,navigations,nodes,opens,
  inspect:()=>act(async()=>{await button(component,'Provide information').props.onClick()}),
  async send(){let response;await act(async()=>{response=button(component,'Open website').props.onClick()});return {response}},
  async project(next){current=next;await act(async()=>component.update(render()))},
  async respond(value,call){await act(async()=>{finish(value);await call.response})},
  unmount:()=>act(async()=>component.unmount()),
  async close(){await act(async()=>component.unmount());globalThis.fetch=previousFetch;window.open=previousOpen},
 };
}

test('actual private request survives public opened revision before HTTP response, and the reverse order',async t=>{
 for(const publicationFirst of [true,false])await t.test(publicationFirst?'publication first':'response first',async()=>{
  const h=await harness();
  try{
   await h.inspect();
   const call=await h.send();
   assert.equal(h.posts.length,1);assert.deepEqual(h.opens,[['about:blank','_blank']]);
   assert.equal(h.popup.opener,null);assert.equal(h.navigations.length,0);
   assert.ok(h.nodes.some(node=>node.tag==='meta'&&node.name==='referrer'&&node.content==='no-referrer'));
   if(publicationFirst){
    await h.project({...operation,revision:2,pendingInput:receipt.input});
    assert.equal(h.popup.closed,false,'the published acknowledgement must not unmount the gesture owner');
    assert.equal(button(h.component,'Open website'),undefined);
    assert.equal(h.navigations.length,0,'publication alone does not navigate');
   }
   await h.respond(receipt,call);
   if(!publicationFirst)await h.project({...operation,revision:2,pendingInput:receipt.input});
   assert.deepEqual(h.navigations,[{href:target,rel:'noopener noreferrer',referrerPolicy:'no-referrer',opener:null}]);
   assert.equal(h.popup.closed,false);assert.equal(h.posts.length,1);
   assert.deepEqual(h.posts[0].body,{requestId:h.posts[0].body.requestId,inputId:'input',revision:1,action:'open'});
   assert.ok(h.posts[0].body.requestId);
   assert.equal(h.posts[0].path,'/api/smart-tools/operations/operation/input');
   assert.equal(h.component.root.findByProps({role:'status'}).children.join(''),'Website opened with your consent. Completion has not yet been confirmed.');
  }finally{await h.close()}
 });
});

test('changed authority, replacement prompt, terminal state or unmount cannot navigate the old gesture',async t=>{
 const cases=[
  ['operation',{...operation,id:'other'}],['server',{...operation,serverId:'other'}],['session',{...operation,sessionId:'other'}],
  ...['id','mode','serverOrigin','requestOrigin'].map(key=>[key,{...operation,pendingInput:{...input,[key]:'other'}}]),
  ['new pending revision',{...operation,pendingInput:{...input,revision:2}}],
  ['expired',{...operation,pendingInput:{...receipt.input,status:'expired'}}],
  ['cancelled',{...operation,pendingInput:{...receipt.input,status:'cancelled'}}],
  ['unexpected revision',{...operation,pendingInput:{...receipt.input,revision:3}}],
  ['removed',{...operation,pendingInput:null}],['unmount',null],
 ];
 for(const [name,next] of cases)await t.test(name,async()=>{
  const h=await harness();
  try{
   await h.inspect();const call=await h.send();
   if(next)await h.project(next);else await h.unmount();
   await h.respond(receipt,call);
   assert.equal(h.navigations.length,0);assert.equal(h.popup.closed,true);assert.equal(h.posts.length,1);
   if(name==='new pending revision'){
    assert.ok(button(h.component,'Provide information'));
    await h.inspect();
    assert.match(h.reads.at(-1),/revision=2/);
   }
  }finally{await h.close()}
 });
});

test('published consent cannot replace a missing or wrong exact private receipt',async t=>{
 for(const [name,changed] of [
  ['URL',{...receipt,url:target+'-different'}],['identity',{...receipt,input:{...receipt.input,id:'other'}}],
  ['revision',{...receipt,input:{...receipt.input,revision:3}}],['status',{...receipt,input:{...receipt.input,status:'pending'}}],
  ['origin',{...receipt,input:{...receipt.input,serverOrigin:'https://other.example'}}],
  ['missing input',{accepted:true,url:target}],['unconfirmed',{accepted:false}],
 ])await t.test(name,async()=>{
  const h=await harness();
  try{
   await h.inspect();const call=await h.send();
   await h.project({...operation,revision:2,pendingInput:receipt.input});
   await h.respond(changed,call);
   assert.equal(h.navigations.length,0);assert.equal(h.popup.closed,true);assert.equal(h.posts.length,1);
   assert.equal(button(h.component,'Open website'),undefined);
   assert.equal(h.component.root.findByProps({role:'status'}).children.join(''),'Website consent recorded. Completion has not yet been confirmed.');
   await act(async()=>{await button(h.component,'Check request status').props.onClick()});
   assert.equal(h.posts.length,1);assert.equal(h.opens.length,1,'readback never recreates the gesture');
  }finally{await h.close()}
 });
});

test('popup refusal posts nothing; a user-closed tab is not silently recreated',async()=>{
 const blocked=await harness({blocked:true});
 try{await blocked.inspect();await blocked.send();assert.equal(blocked.posts.length,0);assert.equal(blocked.opens.length,1)}
 finally{await blocked.close()}
 const h=await harness();
 try{
  await h.inspect();const call=await h.send();h.popup.close();
  await h.respond(receipt,call);
  assert.equal(h.navigations.length,0);assert.equal(h.opens.length,1);assert.equal(h.posts.length,1);
 }finally{await h.close()}
});

test('authentication change closes the pending blank tab and fences a later accepted URL',async()=>{
 const h=await harness();
 try{
  await h.inspect();const call=await h.send();
  globalThis.fetch=async()=>new Response('{"error":"Expired"}',{status:401});
  await act(async()=>{await assert.rejects(api.request('/api/state'))});
  assert.equal(h.popup.closed,true);
  await h.respond(receipt,call);
  assert.equal(h.navigations.length,0);assert.equal(h.posts.length,1);
 }finally{await h.close()}
});