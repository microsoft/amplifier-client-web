import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act as renderAct} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {webcrypto} from 'node:crypto';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ExternalAgentSettings}=await server.ssrLoadModule('/src/external-agent-settings.jsx');
const {newChatSetup}=await server.ssrLoadModule('/src/new-chat.jsx');
const {ComposerOptions}=await server.ssrLoadModule('/src/composer-options.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.crypto??=webcrypto;
test.after(()=>server.close());
const button=(root,label)=>root.root.findAllByType('button').find(node=>node.children.includes(label));
const edit=(root,id,value)=>renderAct(async()=>root.root.findByProps({id}).props.onChange({target:{value}}));
const click=(root,label)=>renderAct(async()=>button(root,label).props.onClick());
const agent={id:'one',label:'My agent',command:'/agents/connect',args:['acp','--token-file','/private/token'],cwd:'/launch',sessionCwd:'/remote'};
const catalog=[{id:agent.id,label:agent.label,revision:'row-one'}];
const ok=result=>({accepted:true,result});
async function mount(act){let root;await renderAct(async()=>{root=create(React.createElement(ExternalAgentSettings,{act}))});return root}

test('create saves private launch fields only through the connection action',async()=>{
 const calls=[];const act=async(name,args,meta)=>{calls.push({name,args,meta});return ok(name.endsWith('list')?{agents:[]}:{savedId:'new',agents:[{id:'new',label:args.agent.label,revision:'new-row'}]})};
 const root=await mount(act);await click(root,'Add external agent');
 await edit(root,'external-agent-name','Constellation');await edit(root,'external-agent-command','/agents/instance');
 await edit(root,'external-agent-arguments','acp\n--token-file\n/private/file with spaces');
 assert.equal(root.root.findAllByProps({type:'checkbox'}).length,4,'Only the four backend-supported scoped capabilities are checkboxes');
 assert.equal(root.root.findByProps({id:'external-agent-canvas'}).props.checked,true);
 for(const id of ['external-agent-outputs','external-agent-questions','external-agent-returns']){
  const box=root.root.findByProps({id});
  assert.equal(box.props.checked,false);assert.equal(box.props.disabled,false);
 }
 assert.doesNotMatch(JSON.stringify(root.toJSON()),/Owner Outbox|outbox poller|cannot currently be enabled or disabled/i);
 assert.equal(root.root.findAllByProps({id:'external-agent-include-chat-workspace'}).length,0);
 await edit(root,'external-agent-session-cwd','/remote/project');
 const sharing=root.root.findByProps({id:'external-agent-include-chat-workspace'});
 assert.equal(sharing.props.checked,false);
 await renderAct(async()=>sharing.props.onChange({target:{checked:true}}));
 for(const input of root.root.findAll(node=>['input','textarea'].includes(node.type))){
  let boundary=input;while(boundary&&boundary.props['data-private']!=='true')boundary=boundary.parent;
  assert.ok(boundary,`${input.props.id} must be excluded from ordinary rendered-view reports`);
 }
 await click(root,'Save connection');
 assert.deepEqual(calls.map(row=>row.name),['externalAgents.list','externalAgents.save']);
 assert.deepEqual(calls[1].args,{agent:{label:'Constellation',command:'/agents/instance',args:['acp','--token-file','/private/file with spaces'],sessionCwd:'/remote/project',includeChatWorkspace:true}});
 assert.ok(calls[1].meta.id);assert.match(JSON.stringify(root.toJSON()),/Connection saved/);
 assert.equal(root.root.findAllByProps({id:'external-agent-name'}).length,0);
 assert.equal(root.root.findAllByProps({id:'external-agent-command'}).length,0);
 await renderAct(async()=>root.unmount());
});

test('Instance discovery shows identity and blockers, then saves opted-in scoped capabilities without retired outbox fields',async()=>{
 const calls=[];let discoveries=0;
 const instance={instanceId:'soren-instance',name:'Soren',url:'https://spark-1.tail8f3c4e.ts.net:18480'};
 const entry={id:'soren-instance',instanceId:'soren-instance',label:'Soren',command:'/usr/bin/agent-instance',args:['acp','--url',instance.url,'--token-file','/private/acp-token']};
 const root=await mount(async(name,args,meta)=>{
  calls.push({name,args,meta});
  if(name==='externalAgents.list')return ok({agents:[]});
  if(name==='externalAgents.discoverInstance'){
   discoveries++;
   return ok({instance,entry,attachmentVerified:false,blockers:discoveries===1?['Install the native agent-instance ACP bridge on this Amplifier host.']:[],saved:false});
  }
  return ok({agents:[{id:'soren-instance',label:'Soren'}],savedId:'soren-instance'});
 });
 try{
  await edit(root,'external-agent-discovery-url',instance.url);
  await edit(root,'external-agent-discovery-token-file','/private/acp-token');
  await click(root,'Discover instance');
  assert.match(JSON.stringify(root.toJSON()),/Soren/);assert.match(JSON.stringify(root.toJSON()),/soren-instance/);
  assert.match(JSON.stringify(root.toJSON()),/Install the native agent-instance ACP bridge/);
  assert.equal(button(root,'Save verified connection').props.disabled,true,'Missing prerequisites block enrollment');
  assert.doesNotMatch(JSON.stringify(root.toJSON()),/Owner Outbox|outbox poller|cannot currently be enabled or disabled/i);

  await edit(root,'external-agent-discovery-token-file','/private/acp-token');
  await click(root,'Discover instance');
  assert.equal(button(root,'Save verified connection').props.disabled,false);
  assert.equal(root.root.findByProps({id:'instance-discovery-canvas'}).props.checked,true);
  await renderAct(async()=>root.root.findByProps({id:'instance-discovery-outputs'}).props.onChange({target:{checked:true}}));
  await renderAct(async()=>root.root.findByProps({id:'instance-discovery-canvas'}).props.onChange({target:{checked:false}}));
  for(const id of ['instance-discovery-outputs','instance-discovery-questions','instance-discovery-returns']){
   assert.equal(root.root.findByProps({id}).props.checked,false);
   assert.equal(root.root.findByProps({id}).props.disabled,true);
  }
  await renderAct(async()=>root.root.findByProps({id:'instance-discovery-canvas'}).props.onChange({target:{checked:true}}));
  for(const id of ['instance-discovery-outputs','instance-discovery-questions','instance-discovery-returns']){
   assert.equal(root.root.findByProps({id}).props.disabled,false);
   await renderAct(async()=>root.root.findByProps({id}).props.onChange({target:{checked:true}}));
  }
  await click(root,'Save verified connection');
  assert.deepEqual(calls.map(row=>row.name),['externalAgents.list','externalAgents.discoverInstance','externalAgents.discoverInstance','externalAgents.save']);
  assert.deepEqual(calls[1].args,{url:instance.url,tokenFile:'/private/acp-token'});
  assert.deepEqual(calls[3].args.agent,{
   id:'soren-instance',label:'Soren',command:'/usr/bin/agent-instance',args:entry.args,instanceId:'soren-instance',
   externalOutputs:true,externalQuestions:true,externalReturns:true,
  });
  assert.equal('externalOutbox' in calls[3].args.agent,false);
  assert.equal('outbox' in calls[3].args.agent,false);
  assert.ok(calls[3].meta.id);assert.doesNotMatch(JSON.stringify(calls[3]),/token-value|secret-value/);
  assert.match(JSON.stringify(root.toJSON()),/Connection saved/);
 }finally{await renderAct(async()=>root.unmount())}
});

test('disabling externalCanvas clears and disables dependent capabilities and persists externalCanvas: false',async()=>{
 const calls=[];
 const root=await mount(async(name,args)=>{
  calls.push({name,args});
  if(name==='externalAgents.list')return ok({agents:[]});
  return ok({savedId:'ssh-peer',agents:[{id:'ssh-peer',label:'SSH peer',revision:'r1'}]});
 });
 try{
  await click(root,'Add external agent');
  await edit(root,'external-agent-name','SSH peer');
  await edit(root,'external-agent-command','/usr/bin/ssh');
  for(const id of ['external-agent-outputs','external-agent-questions','external-agent-returns']){
   await renderAct(async()=>root.root.findByProps({id}).props.onChange({target:{checked:true}}));
   assert.equal(root.root.findByProps({id}).props.checked,true);
  }
  await renderAct(async()=>root.root.findByProps({id:'external-agent-canvas'}).props.onChange({target:{checked:false}}));
  assert.equal(root.root.findByProps({id:'external-agent-canvas'}).props.checked,false);
  for(const id of ['external-agent-outputs','external-agent-questions','external-agent-returns']){
   const box=root.root.findByProps({id});
   assert.equal(box.props.checked,false);
   assert.equal(box.props.disabled,true);
   await renderAct(async()=>box.props.onChange({target:{checked:true}}));
   assert.equal(root.root.findByProps({id}).props.checked,false,'Dependent capabilities cannot be enabled while Canvas is off');
  }
  await click(root,'Save connection');
  assert.deepEqual(calls.at(-1),{
   name:'externalAgents.save',
   args:{agent:{label:'SSH peer',command:'/usr/bin/ssh',args:[],externalCanvas:false}},
  });
 }finally{await renderAct(async()=>root.unmount())}
});

test('editing externalCanvas: false preserves it on rename and explicitly sends externalCanvas: true when re-enabled with externalReturns',async()=>{
 let current={id:'ssh-peer',label:'SSH peer',command:'/usr/bin/ssh',args:['host','acp'],externalCanvas:false};
 const saves=[];
 const root=await mount(async(name,args)=>{
  if(name==='externalAgents.list')return ok({agents:[{id:current.id,label:current.label,revision:'rev-1'}]});
  if(name==='externalAgents.get')return ok({agent:current,revision:'rev-1'});
  saves.push(args);
  current={...args.agent};
  return ok({agents:[{id:current.id,label:current.label,revision:'rev-2'}],savedId:current.id});
 });
 try{
  await click(root,'Edit');
  assert.equal(root.root.findByProps({id:'external-agent-canvas'}).props.checked,false);
  for(const id of ['external-agent-outputs','external-agent-questions','external-agent-returns']){
   assert.equal(root.root.findByProps({id}).props.disabled,true);
   assert.equal(root.root.findByProps({id}).props.checked,false);
  }
  await edit(root,'external-agent-name','SSH peer renamed');
  await click(root,'Save connection');
  assert.deepEqual(saves[0],{
   agent:{id:'ssh-peer',label:'SSH peer renamed',command:'/usr/bin/ssh',args:['host','acp'],externalCanvas:false},
   expectedRevision:'rev-1',
  });

  await click(root,'Edit');
  await renderAct(async()=>root.root.findByProps({id:'external-agent-canvas'}).props.onChange({target:{checked:true}}));
  assert.equal(root.root.findByProps({id:'external-agent-returns'}).props.disabled,false);
  await renderAct(async()=>root.root.findByProps({id:'external-agent-returns'}).props.onChange({target:{checked:true}}));
  await click(root,'Save connection');
  assert.deepEqual(saves[1],{
   agent:{id:'ssh-peer',label:'SSH peer renamed',command:'/usr/bin/ssh',args:['host','acp'],externalCanvas:true,externalReturns:true},
   expectedRevision:'rev-1',
  });
 }finally{await renderAct(async()=>root.unmount())}
});

test('editing an existing agent round-trips externalReturns and never emits retired externalOutbox or outbox fields',async()=>{
 const legacy={
  id:'legacy',label:'Legacy peer',command:'/agents/connect',args:['acp'],
  externalReturns:true,externalOutbox:true,outbox:{enabled:true,url:'http://127.0.0.1:47911',tokenFile:'/private/tok',pollIntervalSeconds:15},
 };
 const saves=[];
 const root=await mount(async(name,args)=>{
  if(name==='externalAgents.list')return ok({agents:[{id:legacy.id,label:legacy.label,revision:'rev-legacy'}]});
  if(name==='externalAgents.get')return ok({agent:legacy,revision:'rev-legacy'});
  saves.push(args);
  return ok({agents:[{id:legacy.id,label:legacy.label,revision:'rev-next'}],savedId:legacy.id});
 });
 try{
  await click(root,'Edit');
  assert.equal(root.root.findByProps({id:'external-agent-canvas'}).props.checked,true);
  assert.equal(root.root.findByProps({id:'external-agent-returns'}).props.checked,true);
  assert.doesNotMatch(JSON.stringify(root.toJSON()),/Owner Outbox|outbox poller/i);
  await renderAct(async()=>root.root.findByProps({id:'external-agent-returns'}).props.onChange({target:{checked:false}}));
  await click(root,'Save connection');
  assert.deepEqual(saves[0],{
   agent:{id:'legacy',label:'Legacy peer',command:'/agents/connect',args:['acp']},
   expectedRevision:'rev-legacy',
  });
  assert.equal('externalOutbox' in saves[0].agent,false);
  assert.equal('outbox' in saves[0].agent,false);
  assert.equal('externalReturns' in saves[0].agent,false);
 }finally{await renderAct(async()=>root.unmount())}
});

test('Instance discovery will not create a second connection with the same identity',async()=>{
 const calls=[],instance={instanceId:'soren-instance',name:'Soren',url:'https://127.0.0.1:58454'};
 const root=await mount(async(name,args)=>{calls.push(name);return ok(name==='externalAgents.list'?{agents:[{id:'soren-instance',label:'Soren'}]}:{instance,entry:{id:'soren-instance',instanceId:'soren-instance',label:'Soren',command:'/agent',args:[]},blockers:[],attachmentVerified:false})});
 try{
  await edit(root,'external-agent-discovery-url',instance.url);await click(root,'Discover instance');
  assert.equal(button(root,'Save verified connection').props.disabled,true);
  assert.match(JSON.stringify(root.toJSON()),/already configured as.*Soren/);
  assert.deepEqual(calls,['externalAgents.list','externalAgents.discoverInstance']);
 }finally{await renderAct(async()=>root.unmount())}
});

test('edit and remove use the loaded revision; removing preserves history wording',async()=>{
 const calls=[];const act=async(name,args)=>{calls.push({name,args});return ok(name.endsWith('list')?{agents:catalog}:name.endsWith('get')?{agent,revision:'row-one'}:{agents:[]})};
 const root=await mount(act);await click(root,'Edit');
 assert.equal(root.root.findByProps({id:'external-agent-arguments'}).props.value,agent.args.join('\n'));
 assert.match(JSON.stringify(root.toJSON()),/Removing this connection keeps saved history/);
 await click(root,'Remove connection');assert.deepEqual(calls.at(-1),{name:'externalAgents.remove',args:{id:'one',expectedRevision:'row-one'}});
 assert.match(JSON.stringify(root.toJSON()),/Saved chats are kept/);await renderAct(async()=>root.unmount());
});

test('stale edit preserves form until explicit reload; it cannot silently overwrite',async()=>{
 let loads=0;const writes=[];
 const root=await mount(async(name,args)=>{
  if(name.endsWith('list'))return ok({agents:catalog});
  if(name.endsWith('get'))return ok({agent:{...agent,label:loads++?'Changed elsewhere':agent.label},revision:loads===1?'row-one':'row-two'});
  writes.push(args);throw Object.assign(Error('Connection changed elsewhere. Reload before saving.'),{status:409});
 });
 await click(root,'Edit');await edit(root,'external-agent-name','My edit');await click(root,'Save connection');
 assert.equal(writes[0].expectedRevision,'row-one');assert.equal(root.root.findByProps({id:'external-agent-name'}).props.value,'My edit');
 assert.equal(button(root,'Check the same change'),undefined);assert.match(JSON.stringify(root.toJSON()),/changed elsewhere/);
 assert.equal(root.root.findByProps({role:'alert'}).props['data-private'],'true','Server validation errors may quote private launch settings');
 await click(root,'Discard edits and reload');assert.equal(root.root.findByProps({id:'external-agent-name'}).props.value,'Changed elsewhere');
 await renderAct(async()=>root.unmount());
});

for(const failure of [Error('Connection lost'),Object.assign(Error('Unreadable proxy response'),{status:403,unconfirmed:true})])test(`unconfirmed save retries the same command: ${failure.message}`,async()=>{
 const saves=[];const root=await mount(async(name,args,meta)=>{
  if(name.endsWith('list'))return ok({agents:[]});saves.push({name,args,meta});if(saves.length===1)throw failure;return ok({agents:catalog,savedId:'one'});
 });
 await click(root,'Add external agent');await edit(root,'external-agent-name','My agent');await edit(root,'external-agent-command','/agent');await click(root,'Save connection');
 assert.equal(root.root.findByType('fieldset').props.disabled,true);assert.ok(JSON.stringify(root.toJSON()).includes(failure.message));
 await click(root,'Check the same change');assert.deepEqual(saves[0],saves[1]);assert.match(JSON.stringify(root.toJSON()),/Connection saved/);
 await renderAct(async()=>root.unmount());
});

test('external creation carries only the endpoint and existing workspace; native defaults are unchanged',()=>{
 const state={selectedWorkspaceId:'w',workspaces:[{id:'w',path:'/work'}],view:{newSessionDraft:{externalAgentId:'one',title:'Hello',bundle:'native-bundle',selection:{provider:'native'},inheritContext:true,location:{kind:'managed'}}}};
 assert.deepEqual(newChatSetup(state),{externalAgentId:'one',title:'Hello',workspace:'/work',location:{kind:'workspace'}});
 const native=newChatSetup({...state,view:{newSessionDraft:{bundle:'native-bundle',selection:{provider:'native'}}}});
 assert.equal(native.bundle,'native-bundle');assert.deepEqual(native.selection,{provider:'native'});
 assert.equal(native.location.kind,'workspace');
 assert.deepEqual(newChatSetup({view:{newSessionDraft:{externalAgentId:'one'}}}),{externalAgentId:'one',title:'',workspace:'',location:{kind:'workspace'}});
});

test('a name-only edit preserves exact existing launch bytes, including unusual arguments and paths',async()=>{
 const original={...agent,command:'/agent with trailing space ',args:['','line one\nline two','\r'],cwd:'/launch ',sessionCwd:'/remote '};let saved;
 const root=await mount(async(name,args)=>{
  if(name.endsWith('list'))return ok({agents:catalog});if(name.endsWith('get'))return ok({agent:original,revision:'row-one'});
  saved=args;return ok({agents:catalog,savedId:'one'});
 });
 await click(root,'Edit');await edit(root,'external-agent-name','Renamed');await click(root,'Save connection');
 assert.deepEqual(saved,{agent:{...original,label:'Renamed'},expectedRevision:'row-one'});await renderAct(async()=>root.unmount());
});

test('external draft mounts no native model/bundle discovery controls',async()=>{
 const calls=[];let root;
 await renderAct(async()=>{root=create(React.createElement(ComposerOptions,{state:{view:{newSessionDraft:{externalAgentId:'one'}}},act:async(...args)=>calls.push(args)}))});
 assert.match(JSON.stringify(root.toJSON()),/Model and tools are managed by the external agent/);
 assert.equal(root.root.findAllByType('button').length,0);assert.deepEqual(calls,[]);
 await renderAct(async()=>root.unmount());
});
