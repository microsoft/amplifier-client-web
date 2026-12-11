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
const {McpOperation}=await vite.ssrLoadModule('/src/mcp-tasks.jsx');
test.after(()=>vite.close());
const input={id:'request',revision:1,status:'pending',mode:'form'};
const operation={id:'operation',revision:1,serverId:'server',pendingInput:input};
const schema={type:'object',properties:{name:{type:'string'}},required:['name']};
const button=(component,name)=>(component.root||component).findAllByType('button').find(node=>node.children.join('')===name);
const mount=async(type,props)=>{let component;await act(async()=>{component=create(React.createElement(type,props))});return component;};

test('closed flat form renders privately and supports explicit accept, decline and cancel',async t=>{
 for(const action of ['accept','decline','cancel'])await t.test(action,async()=>{
  const closed={type:'object',properties:{value:{type:'string',minLength:1}},required:['value'],additionalProperties:false};
  const posts=[],requestInput=async(path,options)=>{
   if(!options)return {input:{...input,message:'Provide a value',requestedSchema:closed}};
   posts.push({path,...options});return {accepted:true};
  };
  const component=await mount(McpInput,{operation,requestInput});
  try{
   await act(async()=>button(component,'Provide information').props.onClick());
   assert.equal(component.root.findAllByProps({role:'alert'}).length,0);
   assert.equal(component.root.findByType('section').props['data-private'],'true');
   assert.equal(component.root.findByType('input').props['aria-required'],true);
   assert.equal(posts.length,0,'loading a closed schema does not submit an answer');
   if(action==='accept'){
    await act(async()=>component.root.findByType('input').props.onChange({target:{value:'private answer'}}));
    await act(async()=>component.root.findByType('form').props.onSubmit({preventDefault(){}}));
   }else await act(async()=>button(component,action==='decline'?'Decline':'Cancel request').props.onClick());
   assert.equal(posts.length,1);
   assert.equal(posts[0].path,'/api/smart-tools/operations/operation/input');
   assert.equal(posts[0].body.action,action);
   assert.equal(posts[0].body.inputId,input.id);assert.equal(posts[0].body.revision,input.revision);
   assert.ok(posts[0].body.requestId);
   if(action==='accept')assert.deepEqual(posts[0].body.content,{value:'private answer'});
   else assert.equal(Object.hasOwn(posts[0].body,'content'),false);
   assert.equal(closed.additionalProperties,false,'the wire constraint is not stripped');
  }finally{await act(async()=>component.unmount());}
 });
});

test('private response stays on its dedicated endpoint; explicit refusal preserves edits and uncertainty locks',async()=>{
 const posts=[];let uncertain=false,refuse=false;
 const requestInput=async(path,options)=>{
  if(!options)return {input:{...input,message:'Name',requestedSchema:schema}};
  posts.push({path,...options});
  if(refuse)throw Object.assign(Error('Invalid input'),{accepted:false,status:422});
  if(uncertain)throw Object.assign(Error('Timeout'),{status:408});
  return {accepted:true};
 };
 const component=await mount(McpInput,{operation,requestInput});
 try{
  await act(async()=>button(component,'Provide information').props.onClick());
  const field=()=>component.root.findByType('input');
  await act(async()=>field().props.onChange({target:{value:'private'}}));
  assert.equal(component.root.findByType('section').props['data-private'],'true');
  refuse=true;await act(async()=>component.root.findByType('form').props.onSubmit({preventDefault(){}}));
  assert.equal(field().props.value,'private');assert.equal(button(component,'Send response').props.disabled,false);
  refuse=false;uncertain=true;await act(async()=>component.root.findByType('form').props.onSubmit({preventDefault(){}}));
  assert.equal(button(component,'Send response').props.disabled,true);
  await act(async()=>button(component,'Check request status').props.onClick());
  assert.equal(posts.length,2);
  assert.equal(posts[0].path,'/api/smart-tools/operations/operation/input');
  assert.ok(posts[0].body.requestId);assert.deepEqual(posts[0].body.content,{name:'private'});
  assert.equal(button(component,'Send response').props.disabled,true);
 }finally{await act(async()=>component.unmount());}
});

test('prototype-looking fields render without inherited errors and unrelated updates preserve values',async()=>{
 const special=JSON.parse('{"type":"object","properties":{"__proto__":{"type":"string"},"constructor":{"type":"string"},"toString":{"type":"string"}}}');
 const requestInput=async()=>({input:{...input,message:'Name',requestedSchema:special}});
 const component=await mount(McpInput,{operation,requestInput});
 try{
  await act(async()=>button(component,'Provide information').props.onClick());
  assert.equal(component.root.findAllByProps({role:'alert'}).length,0);
  await act(async()=>component.root.findAllByType('input')[0].props.onChange({target:{value:'data'}}));
  await act(async()=>component.update(React.createElement(McpInput,{operation:{...operation,revision:2,progress:{progress:1}},requestInput})));
  assert.equal(component.root.findAllByType('input')[0].props.value,'data');
 }finally{await act(async()=>component.unmount());}
});

test('old private details cannot fill a newer request after a late read',async()=>{
 let finish;const held=new Promise(resolve=>finish=resolve);
 const requestInput=async()=>held;
 const component=await mount(McpInput,{operation,requestInput});
 try{
  let read;await act(async()=>{read=button(component,'Provide information').props.onClick();});
  await act(async()=>component.update(React.createElement(McpInput,{operation:{...operation,pendingInput:{...input,id:'new'}},requestInput})));
  await act(async()=>{finish({input:{...input,message:'old',requestedSchema:schema}});await read;});
  assert.equal(component.root.findAllByType('input').length,0);
  assert.ok(button(component,'Provide information'));
 }finally{await act(async()=>component.unmount());}
});

test('a new pending revision resets private drafts and refuses the old pending read',async()=>{
 let finish,revision=1;
 const requestInput=async path=>{
  if(revision===1)return new Promise(resolve=>finish=resolve);
  assert.match(path,/revision=2/);
  return {input:{...input,revision:2,message:'Current form',requestedSchema:schema}};
 };
 const component=await mount(McpInput,{operation,requestInput});
 try{
  let read;await act(async()=>{read=button(component,'Provide information').props.onClick()});
  revision=2;
  await act(async()=>component.update(React.createElement(McpInput,{operation:{...operation,pendingInput:{...input,revision:2}},requestInput})));
  await act(async()=>{finish({input:{...input,message:'Old form',requestedSchema:schema}});await read});
  assert.equal(component.root.findAllByType('input').length,0);
  await act(async()=>button(component,'Provide information').props.onClick());
  await act(async()=>component.root.findByType('input').props.onChange({target:{value:'private draft'}}));
  await act(async()=>component.update(React.createElement(McpInput,{operation:{...operation,pendingInput:{...input,revision:3}},requestInput})));
  assert.equal(component.root.findAllByType('input').length,0,'replacement prompt does not inherit private values');
  assert.ok(button(component,'Provide information'));
 }finally{await act(async()=>component.unmount())}
});

test('newer settled private readback resolves an unknown response without loading newer pending details or re-posting',async()=>{
 const original={...input,serverOrigin:'https://tool.example'},op={...operation,pendingInput:original};
 let reads=0,posts=0,found={...original,revision:2,status:'pending',message:'new prompt',requestedSchema:schema};
 const requestInput=async(path,options)=>{
  if(options){posts++;throw Object.assign(Error('Unknown delivery'),{unconfirmed:true});}
  reads++;return {input:found};
 };
 const component=await mount(McpInput,{operation:op,requestInput});
 try{
  await act(async()=>button(component,'Cancel request').props.onClick());
  await act(async()=>button(component,'Check request status').props.onClick());
  assert.equal(component.root.findAllByType('input').length,0,'new pending revision cannot populate old form');
  found={...original,revision:2,status:'submitted',serverOrigin:'https://foreign.example'};
  await act(async()=>button(component,'Check request status').props.onClick());
  assert.ok(component.root.findByProps({role:'alert'}));
  found={...original,revision:3,status:'submitted'};
  await act(async()=>button(component,'Check request status').props.onClick());
  assert.equal(component.root.findAllByProps({role:'alert'}).length,0);
  assert.equal(button(component,'Provide information'),undefined);
  assert.equal(component.root.findByProps({role:'status'}).children.join(''),'Response submitted to the task. Waiting for the provider’s next update.');
  assert.equal(posts,1);assert.equal(reads,3);
 }finally{await act(async()=>component.unmount())}
});

test('status reads do not erase cancellation acceptance, and progress cannot imply stopped work',async()=>{
 const calls=[],op={id:'task',revision:1,task:{taskId:'task-id',status:'working'}};
 const actCommand=async(action,args,meta)=>{calls.push({action,args,meta});return {accepted:true};};
 const component=await mount(McpOperation,{operation:op,act:actCommand});
 try{
  await act(async()=>button(component,'Cancel tool work').props.onClick());
  assert.equal(button(component,'Cancel tool work').props.disabled,true);
  await act(async()=>button(component,'Check status').props.onClick());
  await act(async()=>component.update(React.createElement(McpOperation,{operation:{...op,revision:2,progress:{progress:1}},act:actCommand})));
  assert.equal(button(component,'Cancel tool work').props.disabled,true);
  assert.deepEqual(calls.map(call=>call.action),['smartTools.taskCancel','smartTools.taskGet']);
  assert.equal(calls[0].meta.propagateError,true);
  assert.ok(component.root.findByProps({role:'status'}).children.some(value=>typeof value==='string'&&value.includes('work may still be running')));
 }finally{await act(async()=>component.unmount());}
});

test('confirmed task rejection remains editable, ambiguous cancellation is not replayed',async()=>{
 let ambiguous=false;const calls=[];
 const op={id:'task',revision:1,task:{taskId:'task-id',status:'working'}};
 const actCommand=async(action)=>{calls.push(action);if(action==='smartTools.taskGet')return {accepted:true};throw Object.assign(Error('Refused'),ambiguous?{unconfirmed:true}:{accepted:false});};
 const component=await mount(McpOperation,{operation:op,act:actCommand});
 try{
  await act(async()=>button(component,'Cancel tool work').props.onClick());
  assert.equal(button(component,'Cancel tool work').props.disabled,false);
  ambiguous=true;await act(async()=>button(component,'Cancel tool work').props.onClick());
  assert.equal(button(component,'Cancel tool work').props.disabled,true);
  await act(async()=>button(component,'Check status').props.onClick());
  assert.equal(button(component,'Cancel tool work').props.disabled,true);assert.equal(calls.length,3);
 }finally{await act(async()=>component.unmount());}
});

test('all pending task inputs remain distinct and task continuation uses update, not MRTR resume',async()=>{
 const calls=[],command=async(action,args)=>{calls.push({action,args});return {accepted:true}};
 const inputs=[{...input,id:'first',status:'accepted'},{...input,id:'second',status:'accepted'}];
 const op={...operation,task:{taskId:'protocol-task',status:'input_required'},pendingInputs:inputs,continuation:{status:'ready'}};
 const component=await mount(McpOperation,{operation:op,act:command});
 try{
  assert.equal(component.root.findAllByType(McpInput).length,2);
  await act(async()=>button(component,'Continue tool work').props.onClick());
  assert.deepEqual(calls,[{action:'smartTools.taskUpdate',args:{operationId:'operation',expectedRevision:1}}]);
  await act(async()=>button(component,'Check status').props.onClick());
  assert.equal(button(component,'Continue tool work').props.disabled,true);
  await act(async()=>component.update(React.createElement(McpOperation,{operation:{...op,revision:2,task:{...op.task,submittedInputIds:['first','second']},pendingInputs:[{...input,id:'third',status:'accepted'}]},act:command})));
  assert.equal(button(component,'Continue tool work').props.disabled,false);
 }finally{await act(async()=>component.unmount())}
});

test('real components and private/public APIs submit partial A then B despite a late A ACK, without replaying A',async()=>{
 const api=await vite.ssrLoadModule('/src/api.js'),oldFetch=globalThis.fetch;
 const a={...input,id:'a'},b={...input,id:'b'},calls=[],batches=[],answers=new Map();
 let publicOp={id:'partial',revision:10,serverId:'server',task:{taskId:'protocol-partial',status:'input_required',outcomeUnknown:false,updateRequested:false},pendingInputs:[a,b],continuation:{status:'input_required'}};
 let finishA,component,firstUpdate=true;
 const command=(action,args)=>api.request('/api/actions',{method:'POST',body:{action,args}});
 const render=()=>React.createElement(McpOperation,{operation:publicOp,act:command});
 const project=async()=>act(async()=>component.update(render()));
 const region=id=>component.root.findByProps({'data-input-id':id});
 const edit=async(id,value)=>{
  await act(async()=>button(region(id),'Provide information').props.onClick());
  await act(async()=>region(id).findByType('input').props.onChange({target:{value}}));
 };
 const send=async id=>{await act(async()=>region(id).findByType('form').props.onSubmit({preventDefault(){}}));await project();};
 const json=value=>new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}});
 globalThis.fetch=async(path,options={})=>{
  const body=options.body&&JSON.parse(options.body);calls.push({path,body});
  if(path==='/api/actions'){
   assert.equal(body.action,'smartTools.taskUpdate');
   assert.deepEqual(Object.keys(body.args).sort(),['expectedRevision','operationId']);
   assert.equal(body.args.expectedRevision,publicOp.revision);
   const ids=[...answers.keys()];assert.ok(ids.length);batches.push(ids);answers.clear();
   publicOp={...publicOp,revision:publicOp.revision+1,task:{...publicOp.task,updateRequested:true,submittedInputIds:[...(publicOp.task.submittedInputIds||[]),...ids]},
    pendingInputs:publicOp.pendingInputs.map(row=>ids.includes(row.id)?{...row,status:'submitted',revision:row.revision+1}:row),
    continuation:{status:'input_required'}};
   if(firstUpdate){firstUpdate=false;return new Promise(resolve=>finishA=()=>resolve(json({accepted:true,result:{revision:11,status:'input_required'}})));}
   return json({accepted:true});
  }
  const url=new URL(path,'https://host.example');
  if(!body){const row=publicOp.pendingInputs.find(row=>row.id===url.searchParams.get('inputId'));return json({input:{...row,message:'Name',requestedSchema:schema}});}
  assert.equal(path,'/api/smart-tools/operations/partial/input');
  const row=publicOp.pendingInputs.find(row=>row.id===body.inputId);
  assert.equal(row.status,'pending');assert.equal(body.revision,row.revision);
  answers.set(row.id,body.content);
  publicOp={...publicOp,revision:publicOp.revision+1,pendingInputs:publicOp.pendingInputs.map(item=>item===row?{...row,status:'accepted',revision:row.revision+1}:item),continuation:{status:'ready'}};
  return json({accepted:true});
 };
 try{
  component=await mount(McpOperation,{operation:publicOp,act:command});
  assert.equal(button(component,'Continue tool work'),undefined);
  await edit('b','keep B draft');
  await edit('a','answer A');await send('a');
  assert.equal(button(component,'Continue tool work').props.disabled,false);
  let ack;await act(async()=>{ack=button(component,'Continue tool work').props.onClick();});
  await project();
  assert.equal(region('b').findByType('input').props.value,'keep B draft');
  assert.equal(region('a').findAllByType('button').length,0,'submitted A never becomes a new input');
  await send('b');
  assert.equal(button(component,'Continue tool work').props.disabled,true,'A request is still in flight');
  await act(async()=>{finishA();await ack;});
  assert.equal(button(component,'Continue tool work').props.disabled,false,'late A ACK cannot latch unsent B');
  await act(async()=>button(component,'Continue tool work').props.onClick());await project();
  assert.equal(button(component,'Continue tool work'),undefined);
  publicOp={...publicOp,revision:publicOp.revision+1,continuation:{status:'ready'}};await project();
  assert.equal(button(component,'Continue tool work'),undefined,'stale ready flag cannot submit an empty batch');
  assert.deepEqual(batches,[['a'],['b']]);
  assert.deepEqual(publicOp.pendingInputs.map(({id,status,revision})=>({id,status,revision})),[{id:'a',status:'submitted',revision:3},{id:'b',status:'submitted',revision:3}]);
  assert.equal(calls.filter(call=>call.body?.content).length,2);
 }finally{if(component)await act(async()=>component.unmount());globalThis.fetch=oldFetch;}
});

test('unknown partial update requires exact submitted readback; ordinary status ACK and new B alone never unlock it',async()=>{
 let failRead=false;
 const calls=[];let op={id:'partial',revision:10,task:{taskId:'task',status:'input_required',outcomeUnknown:false,updateRequested:false},pendingInputs:[{...input,id:'a',status:'accepted',revision:2},{...input,id:'b'}],continuation:{status:'ready'}};
 const command=async(action,args)=>{calls.push({action,args});if(action==='smartTools.taskUpdate')throw Object.assign(Error('Unknown update'),{unconfirmed:true});if(failRead)throw Object.assign(Error('Status unavailable'),{accepted:false});return {accepted:true};};
 const component=await mount(McpOperation,{operation:op,act:command});
 const project=async()=>act(async()=>component.update(React.createElement(McpOperation,{operation:op,act:command})));
 try{
  await act(async()=>button(component,'Continue tool work').props.onClick());
  await act(async()=>button(component,'Check status').props.onClick());
  assert.equal(button(component,'Continue tool work').props.disabled,true);
  op={...op,revision:11,pendingInputs:[{...input,id:'a',status:'accepted',revision:2},{...input,id:'b',status:'accepted',revision:2}]};await project();
  assert.equal(button(component,'Continue tool work').props.disabled,true);
  op={...op,revision:12,task:{...op.task,outcomeUnknown:true},pendingInputs:[{...input,id:'a',status:'submitted',revision:3},op.pendingInputs[1]]};await project();
  assert.equal(button(component,'Continue tool work').props.disabled,true);
  op={...op,revision:13,task:{...op.task,outcomeUnknown:false,updateRequested:true}};await project();
  assert.equal(button(component,'Continue tool work').props.disabled,true,'ordinary GET cannot create a successful update witness');
  op={...op,revision:14,task:{...op.task,submittedInputIds:['a']},pendingInputs:[op.pendingInputs[1]]};await project();
  assert.equal(button(component,'Continue tool work').props.disabled,false);
  assert.equal(component.root.findAllByProps({role:'alert'}).length,0);
  assert.equal(calls.filter(call=>call.action==='smartTools.taskUpdate').length,1,'readback never dispatches another batch');
  failRead=true;await act(async()=>button(component,'Check status').props.onClick());
  assert.equal(component.root.findByProps({role:'alert'}).children.join(''),'Status unavailable','resolved A cannot hide a later unrelated failure');
 }finally{await act(async()=>component.unmount());}
});
test('a stale partial update refusal releases only its own attempt; the next explicit batch uses the new revision',async()=>{
 const calls=[];let reject;
 let op={id:'partial',revision:10,task:{taskId:'task',status:'input_required',outcomeUnknown:false},pendingInputs:[{...input,id:'a',status:'accepted',revision:2},{...input,id:'b'}],continuation:{status:'ready'}};
 const command=async(action,args)=>{
  calls.push({action,args});
  if(calls.length===1)return new Promise((_,fail)=>reject=fail);
  return {accepted:true};
 };
 const component=await mount(McpOperation,{operation:op,act:command});
 try{
  const oldContinue=button(component,'Continue tool work').props.onClick;
  let pending;await act(async()=>{pending=oldContinue();});
  op={...op,revision:11,pendingInputs:[op.pendingInputs[0],{...input,id:'b',status:'accepted',revision:2}]};
  await act(async()=>component.update(React.createElement(McpOperation,{operation:op,act:command})));
  await act(async()=>{reject(Object.assign(Error('Stale revision'),{accepted:false}));await pending;});
  assert.equal(button(component,'Continue tool work').props.disabled,false);
  await act(async()=>oldContinue());
  assert.equal(calls.length,1,'stale captured click cannot post against a new revision');
  await act(async()=>button(component,'Continue tool work').props.onClick());
  assert.deepEqual(calls.map(call=>call.args.expectedRevision),[10,11]);
 }finally{await act(async()=>component.unmount());}
});