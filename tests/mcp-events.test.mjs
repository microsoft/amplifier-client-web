import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {McpEvents,McpSubscription,McpSubscriptions}=await vite.ssrLoadModule('/src/mcp-events.jsx');
test.after(()=>vite.close());
const button=(component,name)=>component.root.findAllByType('button').find(node=>node.children.join('')===name);
const server={id:'server',name:'Server'};
const catalog={events:[{name:'changes',delivery:['poll','push'],inputSchema:{type:'object'}},{name:'webhook',delivery:['webhook']}],nextCursor:''};
test('event discovery preserves empty cursor and webhook-only events cannot start',async()=>{
 const calls=[],command=async(action,args)=>{calls.push({action,args});return {accepted:true}};
 let component;await act(async()=>{component=create(React.createElement(McpEvents,{server,sessionId:'chat',catalog,act:command}))});
 try{
  assert.equal(calls.length,0);
  await act(async()=>button(component,'More events').props.onClick());
  assert.deepEqual(calls,[{action:'smartTools.eventsDiscover',args:{id:'server',cursor:''}}]);
  await act(async()=>component.root.findByProps({'aria-label':'Event'}).props.onChange({target:{value:'webhook'}}));
  assert.equal(button(component,'Watch event'),undefined);
  await act(async()=>component.root.findByProps({'aria-label':'Event'}).props.onChange({target:{value:'changes'}}));
  await act(async()=>component.root.findByProps({'aria-label':'Event delivery'}).props.onChange({target:{value:'push'}}));
  await act(async()=>component.root.findByProps({'aria-label':'Event filters (JSON)'}).props.onChange({target:{value:'{"type":"edited"}'}}));
  await act(async()=>button(component,'Watch event').props.onClick());
  assert.deepEqual(calls.at(-1),{action:'smartTools.eventsSubscribe',args:{id:'server',sessionId:'chat',name:'changes',mode:'push',arguments:{type:'edited'}}});
  assert.equal(button(component,'Watch event').props.disabled,true);
 }finally{await act(async()=>component.unmount())}
});
test('subscription payloads only render; close acceptance waits for exact row closure before explicit reconnect',async()=>{
 const calls=[],command=async(action,args)=>{calls.push({action,args});return {accepted:true}};
 const row={id:'stream',revision:4,serverId:'server',sessionId:'chat',mode:'push',name:'changes',status:'active',events:[{eventId:'one',data:{action:'tools/call',arguments:{cmd:'never run'}}}]};
 let component;const render=subscription=>React.createElement(McpSubscription,{subscription,act:command});
 await act(async()=>{component=create(render(row))});
 try{
  assert.equal(calls.length,0);
  await act(async()=>button(component,'Stop watching').props.onClick());
  assert.equal(button(component,'Stop watching').props.disabled,true);
  assert.ok(component.root.findByProps({role:'status'}).children.join('').includes('not yet confirmed'));
  await act(async()=>component.update(render({...row,revision:5,status:'closed'})));
  assert.equal(button(component,'Watch again').props.disabled,false);
  await act(async()=>button(component,'Watch again').props.onClick());
  assert.deepEqual(calls,[{action:'smartTools.eventsCancel',args:{subscriptionId:'stream',expectedRevision:4}},{action:'smartTools.eventsReconnect',args:{subscriptionId:'stream',expectedRevision:5}}]);
 }finally{await act(async()=>component.unmount())}
});
test('unknown subscription cancellation never becomes a false closed or automatic reconnect',async()=>{
 let calls=0,component;const row={id:'stream',revision:1,name:'events',status:'active',mode:'poll'};
 await act(async()=>{component=create(React.createElement(McpSubscription,{subscription:row,act:async()=>{calls++;throw Object.assign(Error('Unknown'),{unconfirmed:true})}}))});
 try{
  await act(async()=>button(component,'Stop watching').props.onClick());
  assert.equal(calls,1);assert.equal(button(component,'Stop watching').props.disabled,true);
  assert.equal(button(component,'Watch again'),undefined);
  assert.equal(component.root.findByProps({role:'status'}).children.join(''),'Watching · Close outcome unconfirmed');
  await act(async()=>component.update(React.createElement(McpSubscription,{subscription:{...row,revision:2,status:'closed'},act:async()=>{calls++;return {accepted:true}}})));
  assert.equal(button(component,'Watch again').props.disabled,false);
  assert.equal(calls,1,'authoritative closure enables explicit future observation but never retries');
 }finally{await act(async()=>component.unmount())}
});
test('lost start acknowledgment reconciles only its exact command ID, never another client stream',async()=>{
 let id,calls=0,component;
 const command=async(action,args,meta)=>{calls++;id=meta.id;throw Object.assign(Error('Unknown'),{unconfirmed:true})};
 const render=subscriptions=>React.createElement(McpEvents,{server,sessionId:'chat',catalog,subscriptions,act:command});
 await act(async()=>{component=create(render([]))});
 try{
  await act(async()=>component.root.findByProps({'aria-label':'Event'}).props.onChange({target:{value:'changes'}}));
  await act(async()=>button(component,'Watch event').props.onClick());
  assert.ok(id);
  await act(async()=>component.update(render([{id:'foreign',commandId:'foreign',serverId:'server',sessionId:'chat',name:'changes',mode:'poll'}])));
  assert.equal(button(component,'Watch another event'),undefined);
  await act(async()=>component.update(render([{id,commandId:id,serverId:'server',sessionId:'chat',name:'changes',mode:'poll'}])));
  assert.ok(button(component,'Watch another event'));assert.equal(calls,1);
 }finally{await act(async()=>component.unmount())}
});

const active={id:'stream',revision:4,serverId:'server',sessionId:'chat',mode:'push',name:'changes',status:'active',events:[]};
const refusal=(id,action,revision=4)=>({id,action,target:{subscriptionId:'stream',expectedRevision:revision},status:'failed',requestState:'not_sent',failureReason:'observation_changed',error:'This observation changed. Read its current controls.'});
const alerts=component=>component.root.findAllByProps({role:'alert'}).map(node=>node.children.join(''));

test('heartbeat/data updates retain the control revision while a single close command is in flight',async()=>{
 let finish,component;const calls=[];
 const command=(action,args)=>{calls.push({action,args});return new Promise(resolve=>finish=resolve)};
 const render=row=>React.createElement(McpSubscription,{subscription:row,act:command});
 await act(async()=>{component=create(render(active))});
 try{
  let sending;await act(async()=>{sending=button(component,'Stop watching').props.onClick()});
  await act(async()=>component.update(render({...active,heartbeatAt:100,events:[{eventId:'new',data:'observed'}]})));
  await act(async()=>button(component,'Stop watching').props.onClick());
  assert.deepEqual(calls,[{action:'smartTools.eventsCancel',args:{subscriptionId:'stream',expectedRevision:4}}]);
  assert.ok(component.root.findByType('pre').children.join('').includes('observed'));
  await act(async()=>{finish({accepted:true,operationId:'cancel-one'});await sending});
  assert.equal(button(component,'Stop watching').props.disabled,true);
  await act(async()=>component.update(render({...active,revision:5,status:'closed'})));
  assert.equal(button(component,'Watch again').props.disabled,false);
  assert.equal(calls.length,1);
 }finally{await act(async()=>component.unmount())}
});

test('matched asynchronous no-effect refusal enables an explicit new command, not automatic replay',async t=>{
 for(const action of ['smartTools.eventsCancel','smartTools.eventsReconnect'])await t.test(action,async()=>{
  const original=action.endsWith('Cancel')?active:{...active,status:'closed'};
  const label=action.endsWith('Cancel')?'Stop watching':'Watch again';
  const calls=[],command=async(action,args)=>{calls.push({action,args});return {accepted:true,operationId:`control-${calls.length}`}};
  let component;
  const render=(row,operations=[])=>React.createElement(McpSubscriptions,{subscriptions:[row],operations,sessionId:'chat',serverId:'server',act:command});
  await act(async()=>{component=create(render(original))});
  try{
   await act(async()=>button(component,label).props.onClick());
   assert.equal(button(component,label).props.disabled,true);
   await act(async()=>component.update(render({...original,revision:5},[refusal('control-1',action)])));
   assert.equal(button(component,label).props.disabled,false);
   assert.deepEqual(alerts(component),[refusal('control-1',action).error]);
   assert.equal(calls.length,1);
   await act(async()=>component.update(render({...original,revision:5})));
   assert.equal(button(component,label).props.disabled,false,'pruning an observed rejection cannot relock it');
   await act(async()=>button(component,label).props.onClick());
   assert.equal(calls.length,2);assert.equal(calls[1].args.expectedRevision,5);
   assert.deepEqual(alerts(component),[],'new explicit action replaces the old error');
   // Delayed rejection for the prior operation cannot release this new attempt.
   await act(async()=>component.update(render({...original,revision:5},[refusal('control-1',action)])));
   assert.equal(button(component,label).props.disabled,true);
   const success={...refusal('control-2',action,5),status:'completed',requestState:undefined,failureReason:undefined,error:undefined,result:{subscriptionId:action.endsWith('Cancel')?'stream':'new-stream'}};
   await act(async()=>component.update(render({...original,revision:6,status:'closed'},[success])));
   assert.deepEqual(alerts(component),[]);
   assert.equal(button(component,'Watch again').props.disabled,action.endsWith('Reconnect'),'old closed row never duplicates a successful reconnect');
   assert.equal(calls.length,2);
  }finally{await act(async()=>component.unmount())}
 });
});

test('mismatched receipt, generic failure and timeout cannot release a pending control on heartbeats',async()=>{
 const calls=[],command=async(action,args)=>{calls.push({action,args});return {accepted:true,operationId:'control'}};
 let component;const render=operations=>React.createElement(McpSubscription,{subscription:{...active,heartbeatAt:999},operations,act:command});
 await act(async()=>{component=create(render([]))});
 try{
  await act(async()=>button(component,'Stop watching').props.onClick());
  const exact=refusal('control','smartTools.eventsCancel');
  for(const record of [
   {...exact,id:'other'},{...exact,action:'smartTools.eventsReconnect'},
   {...exact,target:{subscriptionId:'other',expectedRevision:4}},
   {...exact,target:{subscriptionId:'stream',expectedRevision:3}},
   {...exact,requestState:undefined},{...exact,status:'interrupted',error:'Timeout'},
   {...exact,status:'failed',requestState:undefined,failureReason:undefined,error:'This observation changed. Read its current controls.'},
  ]){
   await act(async()=>component.update(render([record])));
   assert.equal(button(component,'Stop watching').props.disabled,true);
   await act(async()=>button(component,'Stop watching').props.onClick());
   assert.equal(calls.length,1);
  }
  assert.ok(component.root.findAllByProps({role:'status'})[0].children.join('').includes('unconfirmed'));
 }finally{await act(async()=>component.unmount())}
});

test('closed old stream does not resolve an uncertain reconnect or permit another one',async()=>{
 let calls=0,component;
 const command=async()=>{calls++;throw Object.assign(Error('Response lost'),{unconfirmed:true})};
 const render=row=>React.createElement(McpSubscription,{subscription:row,act:command});
 await act(async()=>{component=create(render({...active,status:'closed'}))});
 try{
  await act(async()=>button(component,'Watch again').props.onClick());
  await act(async()=>component.update(render({...active,status:'closed',revision:8,heartbeatAt:1000})));
  assert.equal(button(component,'Watch again').props.disabled,true);
  assert.ok(component.root.findAllByProps({role:'status'})[0].children.join('').includes('outcome unconfirmed'));
  await act(async()=>button(component,'Watch again').props.onClick());
  assert.equal(calls,1);
 }finally{await act(async()=>component.unmount())}
});

test('changed subscription/session/server fences late acknowledgment and no-effect receipts',async t=>{
 for(const changed of [{id:'other'},{sessionId:'other'},{serverId:'other'}])await t.test(Object.keys(changed)[0],async()=>{
  let finish,calls=0,component;const command=()=>{calls++;return new Promise(resolve=>finish=resolve)};
  const render=(row,operations=[])=>React.createElement(McpSubscription,{subscription:row,operations,act:command});
  await act(async()=>{component=create(render(active))});
  try{
   let sending;await act(async()=>{sending=button(component,'Stop watching').props.onClick()});
   await act(async()=>component.update(render({...active,...changed},[refusal('control','smartTools.eventsCancel')])));
   await act(async()=>{finish({accepted:true,operationId:'control'});await sending});
   await act(async()=>button(component,'Stop watching').props.onClick());
   assert.equal(calls,1);assert.equal(button(component,'Stop watching').props.disabled,true);
   assert.ok(alerts(component).join('').includes('account or conversation changed'));
   await act(async()=>component.update(render(active,[refusal('control','smartTools.eventsCancel')])));
   assert.equal(button(component,'Stop watching').props.disabled,true,'switching back does not revive the old authority');
  }finally{await act(async()=>component.unmount())}
 });
});

test('authentication change fences late event decisions and matching old no-effect receipts',async()=>{
 const api=await vite.ssrLoadModule('/src/api.js');
 const oldFetch=globalThis.fetch;
 let finish,calls=0,component;
 const command=()=>{calls++;return new Promise(resolve=>finish=resolve)};
 const render=operations=>React.createElement(McpSubscription,{subscription:active,operations,act:command});
 await act(async()=>{component=create(render([]))});
 try{
  let sending;await act(async()=>{sending=button(component,'Stop watching').props.onClick()});
  globalThis.fetch=async()=>new Response('{"error":"Expired"}',{status:401});
  await act(async()=>{await assert.rejects(api.request('/api/state'))});
  await act(async()=>{finish({accepted:true,operationId:'control'});await sending});
  await act(async()=>component.update(render([refusal('control','smartTools.eventsCancel')])));
  assert.equal(button(component,'Stop watching').props.disabled,true);
  assert.ok(alerts(component).join('').includes('account or conversation changed'));
  await act(async()=>button(component,'Stop watching').props.onClick());
  assert.equal(calls,1);
 }finally{globalThis.fetch=oldFetch;await act(async()=>component.unmount())}
});