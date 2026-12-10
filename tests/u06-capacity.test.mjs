import test from 'node:test';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {formatStorageBytes} from '../src/storage-bytes.js';
import {accepted,capacity,machine,backend,execution,runner,runners,environments,evidence,inertPeer,GiB,peers} from './u06-capacity-fixtures.mjs';

const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,ws:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {TestingSettings,MachineResources}=await server.ssrLoadModule('/src/testing-settings.jsx');
const {TestRunnerBackendLimits}=await server.ssrLoadModule('/src/test-runner-backend-limits.jsx');
const {TestRunnerSettings}=await server.ssrLoadModule('/src/test-runner-settings.jsx');
const {ExecutionLimits}=await server.ssrLoadModule('/src/testing-execution-settings.jsx');
const {TaskEnvironments}=await server.ssrLoadModule('/src/workspace-test-environments.jsx');
const {SavedTestStorage}=await server.ssrLoadModule('/src/saved-test-storage.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const originalStorage=globalThis.sessionStorage,storage=new Map();
globalThis.sessionStorage={getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)};
const report={tier:'production-component/inert-producer',cases:[]};
test.beforeEach(()=>storage.clear());
test.after(async()=>{
 globalThis.sessionStorage=originalStorage;
 await server.close();
 if(process.env.U06_REPORT)await writeFile(process.env.U06_REPORT,JSON.stringify(report,null,2));
});
const text=node=>typeof node==='string'?node:(node?.children||[]).map(text).join('');
const button=(root,label)=>{const node=root.root.findAllByType('button').find(n=>text(n)===label);assert.ok(node,'Control '+label);return node};
const input=(root,label)=>root.root.findAllByType('label').find(n=>text(n).startsWith(label)).findByType('input');
const edit=(node,value)=>act(async()=>node.props.onChange({target:{value}}));
const click=(root,label)=>act(async()=>button(root,label).props.onClick());
const names=peer=>peer.calls.map(c=>c.name);
function finite(id,options,expected,run){
 test(id,async()=>{
  const row={id,options,expected,status:'RUNNING',observed:null};report.cases.push(row);
  const start=peers.length;
  try{
   row.observed=await run();
   for(const peer of peers.slice(start))assert.deepEqual(peer.refused,[],'No unexpected effect was swallowed by the component');
   row.status='PASS';
  }catch(e){row.status='FAIL';row.observed=e.message;throw e}
 });
}
async function mounted(Component,props,run){
 let root;try{await act(async()=>{root=create(React.createElement(Component,props))});return await run(root)}
 finally{await act(async()=>root?.unmount())}
}
const baseHandlers=()=>({
 'testing.sandbox.read':()=>accepted({supported:false,package:{compatible:true},reason:'Inert Sandbox integration unavailable'}),
 'testing.capacity.read':()=>accepted(capacity()),
 'testing.machine.read':()=>accepted({supported:false,reason:'Inert machine unavailable'}),
 'testing.runners.read':()=>accepted(runners()),
 'testing.execution.read':()=>accepted(execution())
});

for(const runnerId of [null,'runner-a'])finite('U06.capacity.values.'+(runnerId||'global'),['empty','0','positive','GiB','runner identity'],'Exact revision and converted bytes; blank omitted, 0 retained; no edit-time writes',async()=>{
 const peer=inertPeer({...baseHandlers(),'testing.capacity.read':()=>accepted(capacity(runnerId)),
  'testing.capacity.save':args=>accepted({...capacity(runnerId),...args,revision:8})});
 return mounted(TestingSettings,{act:peer.act},async root=>{
  const global=root.root.findAllByType('fieldset').find(n=>text(n.findByType('legend'))==='Global defaults');
  const fields=global.findAllByType('input');
  await edit(fields[0],'0');await edit(fields[1],'');await edit(fields[2],'1.5');
  if(runnerId){
   const override=root.root.findAllByType('fieldset').find(n=>text(n.findByType('legend'))==='Runner overrides').findAllByType('input');
   await edit(override[0],'3');await edit(override[1],'0');
  }
  assert.equal(peer.calls.filter(c=>c.name.endsWith('.save')).length,0);
  await click(root,'Save testing limits');
  const expected={expectedRevision:7,defaults:{maxRunning:0,minFreeBytes:1.5*GiB},...(runnerId?{runnerId,runnerOverrides:{maxRunning:3,maxInstances:0}}:{})};
  assert.deepEqual(peer.calls.find(c=>c.name.endsWith('.save')).args,expected);
  assert.match(text(root.toJSON()),/Work already admitted keeps running/);assert.deepEqual(peer.refused,[]);
  return peer.calls;
 });
});

for(const matches of [false,true])finite('U06.capacity.lost-ack.'+matches,['lost ACK',matches?'matching connection':'different connection'],'One save and one passive read; only exact runner identity confirms',async()=>{
 let reads=0;
 const peer=inertPeer({...baseHandlers(),'testing.capacity.read':()=>accepted(++reads===1?capacity():{...capacity(matches?'runner-a':'alias-b'),runnerOverrides:{maxRunning:3}}),
  'testing.capacity.save':()=>{throw Error('Lost ACK')}});
 return mounted(TestingSettings,{act:peer.act},async root=>{
  const fields=root.root.findAllByType('fieldset').find(n=>text(n.findByType('legend'))==='Runner overrides').findAllByType('input');
  await edit(fields[0],'3');await click(root,'Save testing limits');
  assert.equal(peer.calls.filter(c=>c.name==='testing.capacity.save').length,1);assert.equal(reads,2);
  assert.match(text(root.toJSON()),matches?/No settings were replayed/:/Lost ACK.*Your edits are kept/);
  return peer.calls;
 });
});

finite('U06.machine.values',['empty','0','positive','GiB to MiB and bytes'],'All six exact amounts; automatic blanks omitted; no physical measurement claim',async()=>{
 const peer=inertPeer({'testing.machine.read':()=>accepted(machine()),'testing.machine.save':args=>accepted({...machine(),...args,revision:5})});
 return mounted(MachineResources,{act:peer.act},async root=>{
  const fields=root.root.findAllByType('input');
  for(const [i,value] of ['0','1.5','','2.25','95','3'].entries())await edit(fields[i],value);
  await click(root,'Save machine budgets');
  assert.deepEqual(peer.calls[1].args,{expectedRevision:4,limits:{maxReservedCpu:0,maxReservedMemoryMiB:1536,minFreeBytes:2.25*GiB,maxLoadPercent:95,maxPreparing:3}});
  assert.match(text(root.toJSON()),/Active work keeps running/);
  return peer.calls;
 });
});
for(const matches of [false,true])finite('U06.machine.lost-ack.'+matches,['lost ACK',matches?'saved exact amounts':'unchanged saved amounts'],'No replay; mismatch preserves edits and error',async()=>{
 let data=machine();
 const peer=inertPeer({'testing.machine.read':()=>accepted(data),'testing.machine.save':args=>{if(matches)data={...data,limits:args.limits};throw Error('Machine ACK lost')}});
 return mounted(MachineResources,{act:peer.act},async root=>{
  await edit(root.root.findAllByType('input')[0],'2');await click(root,'Save machine budgets');
  assert.deepEqual(names(peer),['testing.machine.read','testing.machine.save','testing.machine.read']);
  assert.match(text(root.toJSON()),matches?/No settings were replayed/:/Machine ACK lost.*Your edits are kept/);
  return peer.calls;
 });
});

for(const value of ['-1','0.5','Infinity'])finite('U06.backend.invalid.'+value,[value],'Invalid count retained; no save dispatched',async()=>{
 const peer=inertPeer({'testing.runners.capacity.read':()=>accepted(backend())});
 return mounted(TestRunnerBackendLimits,{act:peer.act,id:'a',name:'A'},async root=>{
  await edit(input(root,'Maximum active test environments'),value);await click(root,'Save environment limits');
  assert.match(text(root.toJSON()),/non-negative whole counts/);assert.equal(peer.calls.length,1);
  return peer.calls;
 });
});
finite('U06.backend.values',['empty','zero','fractional GiB'],'Runner id and revision bound; exact unit conversion',async()=>{
 const peer=inertPeer({'testing.runners.capacity.read':()=>accepted(backend()),'testing.runners.capacity.save':args=>accepted({...backend(),...args,revision:4})});
 return mounted(TestRunnerBackendLimits,{act:peer.act,id:'a',name:'A'},async root=>{
  await edit(input(root,'Maximum active test environments'),'');
  await edit(input(root,'Maximum total test environments'),'0');
  await edit(input(root,'Minimum free disk space'),'0.25');
  await click(root,'Save environment limits');
  assert.deepEqual(peer.calls[1].args,{id:'a',expectedRevision:3,limits:{maxInstances:0,minFreeBytes:GiB/4}});
  return peer.calls;
 });
});

for(const outcome of ['success','lost','refused','refresh'])finite('U06.backend.identity-late.'+outcome,['a→b→a',outcome],'Departed response/handler cannot replace fresh runner draft, unlock a newer request or reconcile through new act',async()=>{
 let root,settle;const peer=inertPeer({
  'testing.runners.capacity.read':args=>accepted(backend(args.id)),
  'testing.runners.capacity.save':()=>new Promise((resolve,reject)=>{settle=()=>outcome==='lost'?reject(Error('OLD LOST')):resolve(outcome==='refused'?{accepted:false,error:'OLD REFUSED'}:accepted({...backend('a'),limits:{maxRunning:19}}))})
 });
 const props=id=>({id,name:id.toUpperCase(),act:peer.act});
 try{
  await act(async()=>{root=create(React.createElement(TestRunnerBackendLimits,props('a')))});
  await edit(input(root,'Maximum active test environments'),'19');
  const staleSave=button(root,'Save environment limits').props.onClick;
  if(outcome==='refresh'){
   // The explicit refresh has a different captured producer response.
   let release;const original=peer.act;
   const deferred=async(name,args)=>name.endsWith('.read')?new Promise(resolve=>{release=()=>resolve(accepted({...backend('a'),limits:{maxRunning:19}}))}):original(name,args);
   await act(async()=>root.update(React.createElement(TestRunnerBackendLimits,{...props('a'),act:deferred})));
   await act(async()=>{button(root,'Discard environment edits and refresh').props.onClick()});settle=release;
  }else await act(async()=>{staleSave()});
  await act(async()=>root.update(React.createElement(TestRunnerBackendLimits,props('b'))));
  await act(async()=>root.update(React.createElement(TestRunnerBackendLimits,props('a'))));
  await edit(input(root,'Maximum active test environments'),'8');
  const count=peer.calls.length;
  await act(async()=>settle());
  assert.equal(input(root,'Maximum active test environments').props.value,'8');
  assert.equal(button(root,'Save environment limits').props.disabled,false);
  assert.doesNotMatch(text(root.toJSON()),/OLD|limits saved/);
  await act(async()=>{staleSave()});
  // Settle even a wrongly dispatched captured handler so a regression cannot
  // leave the finite test process waiting on its own synthetic promise.
  if(peer.calls.length!==count)await act(async()=>settle());
  assert.equal(peer.calls.length,count,'departed ACK and captured handler cause no new read or save');
  return peer.calls;
 }finally{await act(async()=>root?.unmount())}
});

finite('U06.backend.late-ack-new-pending',['a→b','two pending saves','old ACK first'],'Old finalizer cannot unlock newer request or replace b draft',async()=>{
 const waiting=[];
 const peer=inertPeer({'testing.runners.capacity.read':args=>accepted(backend(args.id)),
  'testing.runners.capacity.save':args=>new Promise(resolve=>waiting.push(()=>resolve(accepted({...backend(args.id),limits:args.limits}))))});
 let root;
 try{
  await act(async()=>{root=create(React.createElement(TestRunnerBackendLimits,{act:peer.act,id:'a',name:'A'}))});
  await edit(input(root,'Maximum active test environments'),'19');await act(async()=>{button(root,'Save environment limits').props.onClick()});
  await act(async()=>root.update(React.createElement(TestRunnerBackendLimits,{act:peer.act,id:'b',name:'B'})));
  await edit(input(root,'Maximum active test environments'),'8');await act(async()=>{button(root,'Save environment limits').props.onClick()});
  assert.equal(waiting.length,2);
  await act(async()=>waiting[0]());
  assert.equal(button(root,'Save environment limits').props.disabled,true,'new request still owns controls');
  assert.equal(input(root,'Maximum active test environments').props.value,'8');
  await act(async()=>waiting[1]());
  assert.match(text(root.toJSON()),/Environment limits saved/);assert.equal(peer.calls.length,4);
  return peer.calls;
 }finally{for(const done of waiting)await act(async()=>done());await act(async()=>root?.unmount())}
});
for(const failed of [false,true])finite('U06.backend.departed-reconciliation.'+failed,['save lost','reconciliation pending','a→b',failed?'late read error':'late matching read'],'Second await cannot publish stale reconciliation or error in replacement editor',async()=>{
 let settle,reads=0,root;
 const peer=inertPeer({
  'testing.runners.capacity.read':args=>{
   if(args.id==='a'&&++reads===2)return new Promise((resolve,reject)=>{settle=()=>failed?reject(Error('OLD RECONCILIATION')):resolve(accepted({...backend('a'),limits:{maxRunning:19}}))});
   return accepted(backend(args.id));
  },
  'testing.runners.capacity.save':()=>{throw Error('OLD SAVE')}
 });
 try{
  await act(async()=>{root=create(React.createElement(TestRunnerBackendLimits,{act:peer.act,id:'a',name:'A'}))});
  await edit(input(root,'Maximum active test environments'),'19');await act(async()=>{button(root,'Save environment limits').props.onClick()});
  assert.equal(typeof settle,'function');
  await act(async()=>root.update(React.createElement(TestRunnerBackendLimits,{act:peer.act,id:'b',name:'B'})));
  await edit(input(root,'Maximum active test environments'),'8');
  await act(async()=>settle());
  assert.equal(input(root,'Maximum active test environments').props.value,'8');
  assert.equal(button(root,'Save environment limits').props.disabled,false);
  assert.doesNotMatch(text(root.toJSON()),/OLD|match your change/);assert.equal(peer.calls.length,4);
  return peer.calls;
 }finally{await act(async()=>root?.unmount())}
});
for(const matches of [false,true])finite('U06.backend.lost-ack-current.'+matches,['current runner','lost ACK',matches?'matching':'mismatching'],'One passive read of exact id, no replay, edits retained on mismatch',async()=>{
 let data=backend();
 const peer=inertPeer({'testing.runners.capacity.read':()=>accepted(data),'testing.runners.capacity.save':args=>{if(matches)data={...data,limits:args.limits};throw Error('Current ACK lost')}});
 return mounted(TestRunnerBackendLimits,{id:'a',name:'A',act:peer.act},async root=>{
  await edit(input(root,'Maximum active test environments'),'8');await click(root,'Save environment limits');
  assert.deepEqual(names(peer),['testing.runners.capacity.read','testing.runners.capacity.save','testing.runners.capacity.read']);
  assert.deepEqual(peer.calls[2].args,{id:'a'});
  assert.match(text(root.toJSON()),matches?/save was not repeated/:/Current ACK lost.*edits are kept/);
  assert.equal(input(root,'Maximum active test environments').props.value,'8');return peer.calls;
 });
});
finite('U06.loaded.errors-and-retry',['capacity refusal','machine unsupported','explicit retry'],'Unavailable is not empty/zero; retry only reads',async()=>{
 let read=0;const peer=inertPeer({...baseHandlers(),'testing.capacity.read':()=>++read===1?{accepted:false,error:'Capacity unavailable'}:accepted(capacity())});
 return mounted(TestingSettings,{act:peer.act},async root=>{
  assert.match(text(root.toJSON()),/Capacity unavailable/);assert.match(text(root.toJSON()),/Inert machine unavailable/);
  assert.equal(root.root.findAllByType('button').some(n=>text(n)==='Save testing limits'),false);
  await click(root,'Reload testing settings');assert.ok(button(root,'Save testing limits'));assert.equal(read,2);
  assert.ok(peer.calls.every(c=>c.name.endsWith('.read')));return peer.calls;
 });
});
finite('U06.enrollment.cancel-partial',['partial setup','cancel request','cleanup still pending'],'Cancel exact original id; never claim terminal cancellation or remove anything',async()=>{
 const operation={id:'enroll-original',name:'A',status:'checking',detail:'Preparing original check',canCancel:true};
 const peer=inertPeer({'testing.runners.read':()=>accepted({...runners(),enrollments:[operation]}),
  'testing.runners.enrollment.cancel':()=>accepted({...runners(),enrollments:[{...operation,canCancel:false,status:'cancelling',detail:'Original cleanup still pending'}]})});
 return mounted(TestRunnerSettings,{act:peer.act},async root=>{
  await click(root,'Cancel connection check');
  assert.deepEqual(peer.calls[1].args,{id:'enroll-original'});assert.match(text(root.toJSON()),/Original cleanup still pending/);
  assert.match(text(root.toJSON()),/before cancellation is confirmed/);assert.equal(peer.calls.length,2);return peer.calls;
 });
});

finite('U06.execution.crossfield-refusal',['default timeout 301 > maximum 300','producer refuses'],'Retains both fields; one save then passive read, no false success or replay',async()=>{
 const peer=inertPeer({'testing.execution.read':()=>accepted(execution()),'testing.execution.save':()=>({accepted:false,error:'Default check time must not exceed maximum check time.'})});
 return mounted(ExecutionLimits,{act:peer.act},async root=>{
  await edit(root.root.findByProps({'aria-label':'Python: Default check time (seconds)'}),'301');
  await edit(root.root.findByProps({'aria-label':'Python: Maximum check time (seconds)'}),'300');
  await click(root,'Save execution limits');
  assert.deepEqual(names(peer),['testing.execution.read','testing.execution.save','testing.execution.read']);
  assert.deepEqual(peer.calls[1].args,{expectedRevision:5,concurrency:{},queue:{},profiles:{python:{defaultTimeoutSeconds:301,maxTimeoutSeconds:300}}});
  assert.match(text(root.toJSON()),/must not exceed/);
  assert.equal(root.root.findByProps({'aria-label':'Python: Default check time (seconds)'}).props.value,'301');
  assert.equal(root.root.findByProps({'aria-label':'Python: Maximum check time (seconds)'}).props.value,'300');
  return {calls:peer.calls,postRefusalReadback:{defaultTimeoutSeconds:'301',maxTimeoutSeconds:'300'},saveCount:peer.calls.filter(c=>c.name==='testing.execution.save').length};
 });
});
finite('U06.execution.timeout-units',['zero queue wait','positive default/max/preparation','inherit profile CPU'],'Exact seconds and independent fields; successful ACK updates comparison',async()=>{
 const peer=inertPeer({'testing.execution.read':()=>accepted(execution()),'testing.execution.save':args=>accepted({...execution(),...args,revision:6})});
 return mounted(ExecutionLimits,{act:peer.act},async root=>{
  for(const [label,value] of [['Default queue wait (seconds)','0'],['Python: Default check time (seconds)','120'],['Python: Maximum check time (seconds)','600'],['Python: Dependency preparation time (seconds)','180']])await edit(root.root.findByProps({'aria-label':label}),value);
  await click(root,'Save execution limits');
  assert.deepEqual(peer.calls[1].args,{expectedRevision:5,concurrency:{},queue:{defaultWaitSeconds:0},profiles:{python:{defaultTimeoutSeconds:120,maxTimeoutSeconds:600,preparationTimeoutSeconds:180}}});
  assert.equal(button(root,'Save execution limits').props.disabled,true);return peer.calls;
 });
});

for(const found of [false,true])finite('U06.enrollment.unknown.'+found,['lost register ACK',found?'original found':'no original found'],'No automatic duplicate registration; exact request identity reconciled',async()=>{
 let saved=null;
 const peer=inertPeer({'testing.runners.read':()=>accepted({...runners(),enrollments:saved&&found?[{id:'enroll',name:'A',requestId:saved.requestId,status:'unknown',detail:'Original outcome unknown',canReconcile:true}]:[]}),
  'testing.runners.register':args=>{saved=args;throw Error('Connection ACK lost')}});
 return mounted(TestRunnerSettings,{act:peer.act},async root=>{
  await edit(input(root,'Name to show'),' A ');await edit(input(root,'Saved SSH connection'),' inert-alias ');await edit(input(root,'Existing runner configuration file'),'/inert/runner.json');
  await click(root,'Connect and check');
  assert.deepEqual(names(peer),['testing.runners.read','testing.runners.register','testing.runners.read']);
  assert.deepEqual({...saved,requestId:'ID'},{name:'A',connection:'inert-alias',configPath:'/inert/runner.json',requestId:'ID',expectedRevision:10});
  assert.ok(saved.requestId);assert.match(text(root.toJSON()),found?/saved connection check was found/:/Connection ACK lost.*Your entries are kept/);
  assert.equal(input(root,'Name to show').props.value,found?'':' A ');
  return peer.calls;
 });
});
finite('U06.enrollment.partial-reconcile-pause',['partial progress','unknown','reconcile','pause'],'Reconcile original operation only; pause exact runner/revision, not stop/remove',async()=>{
 let data={...runners(),runners:[runner()],enrollments:[{id:'enroll',name:'A',connection:'inert-alias',status:'unknown',detail:'Controller copied; cleanup unconfirmed',canReconcile:true,canCancel:true}]};
 const peer=inertPeer({'testing.runners.read':()=>accepted(data),
  'testing.runners.machine.read':()=>accepted({supported:false,reason:'Not observed'}),
  'testing.runners.capacity.read':()=>accepted(backend()),
  'testing.runners.enrollment.reconcile':()=>accepted(data={...data,enrollments:[]}),
  'testing.runners.enable':args=>accepted(data={...data,revision:11,runners:[{...runner(),enabled:args.enabled}]})
 });
 return mounted(TestRunnerSettings,{act:peer.act},async root=>{
  assert.match(text(root.toJSON()),/cleanup unconfirmed/);assert.equal(button(root,'Check connection and controller').props.disabled,true);
  await click(root,'Check saved result');assert.deepEqual(peer.calls.find(c=>c.name.endsWith('.reconcile')).args,{id:'enroll'});
  await click(root,'Pause new checks');assert.deepEqual(peer.calls.at(-1).args,{id:'a',enabled:false,expectedRevision:10});
  assert.match(text(root.toJSON()),/Paused for new checks/);assert.match(text(root.toJSON()),/Existing checks keep their original machine/);
  assert.deepEqual(peer.refused,[]);return peer.calls;
 });
});

finite('U06.environment.create-retire',['inert start','stop','files retention','revision','protected source'],'Explicit mutations bind generated identities; removal wording preserves source, no real command run',async()=>{
 let data=environments();
 const peer=inertPeer({
  'workspace.environments.read':()=>accepted(data),
  'workspace.environments.start':()=>{data={...data,items:[{id:'env-u06',revision:1,status:'running',recovery:{available:true}}]};return accepted({request:{state:'completed'}})},
  'workspace.environments.stop':()=>{data={...data,items:[{id:'env-u06',revision:2,status:'stopped',recovery:{available:true},retention:{mode:'files',fullAvailable:true}}]};return accepted({request:{state:'completed'}})},
  'workspace.environments.remove':()=>{data={...data,items:[{id:'env-u06',revision:3,status:'removed',retention:{accounting:{verified:true,totalBytes:1024,policy:'files'}}}]};return accepted({request:{state:'completed'}})}
 });
 return mounted(TaskEnvironments,{workspaceId:'w',sessionId:'s',act:peer.act,active:true},async root=>{
  await act(async()=>root.root.findByProps({'aria-label':'Start test environment'}).props.onSubmit({preventDefault(){}}));
  await click(root,'Stop and keep data');await click(root,'Remove environment…');
  assert.match(text(root.toJSON()),/working folder, artifacts and saved check results will be retained/);
  await click(root,'Save files and remove environment');
  const mutations=peer.calls.filter(c=>!c.name.endsWith('.read'));
  assert.deepEqual(mutations.map(c=>c.name),['workspace.environments.start','workspace.environments.stop','workspace.environments.remove']);
  for(const c of mutations){assert.equal(c.args.workspaceId,'w');assert.equal(c.args.sessionId,'s');assert.ok(c.args.requestId);assert.ok(c.meta.id)}
  assert.equal(mutations[1].args.expectedRevision,1);assert.equal(mutations[2].args.expectedRevision,2);assert.equal(mutations[2].args.retentionMode,'files');
  assert.match(text(root.toJSON()),/Environment: removed/);assert.match(text(root.toJSON()),/source snapshot, working folder and artifacts/);
  return peer.calls;
 });
});
finite('U06.environment.output-paging',['two pages','capture truncation','unknown cleanup'],'Passive exact check id/offset only; original unknown separate from later recovery',async()=>{
 const data={...environments(),checks:[{id:'q',status:'unknown',check:{state:'outcome_unknown'}}],items:[{id:'env',revision:4,status:'stopped',lastOperation:{state:'outcome_unknown'},lastRecovery:{state:'completed'}}]};
 const peer=inertPeer({'workspace.environments.read':()=>accepted(data),'workspace.tests.result':args=>accepted({operation:{state:'outcome_unknown'},text:args.offset?'SECOND OUTPUT':'FIRST OUTPUT',exitCode:null,nextOffset:args.offset?null:40,truncatedAtSource:true})});
 return mounted(TaskEnvironments,{workspaceId:'w',sessionId:'s',act:peer.act,active:true},async root=>{
  await click(root,'Read check result');await click(root,'Next output page');
  assert.deepEqual(peer.calls.slice(1).map(c=>c.args),[0,40].map(offset=>({workspaceId:'w',sessionId:'s',requestId:'q',offset})));
  assert.match(text(root.toJSON()),/SECOND OUTPUT/);assert.doesNotMatch(text(root.toJSON()),/FIRST OUTPUT/);
  assert.match(text(root.toJSON()),/capture limit/);assert.match(text(root.toJSON()),/Last request: outcome unknown/);assert.match(text(root.toJSON()),/Last recovery check: completed/);
  return peer.calls;
 });
});
finite('U06.storage.protected-pages',['expired workspace','unknown size','exact cursor','combined archive'],'Read-only pages; source/results retained; unavailable never zero or all-workspace total',async()=>{
 const peer=inertPeer({'storage.cleanup.evidence':args=>accepted(args.before?{...evidence(true),items:[{...evidence(true).items[0],combinedArchive:true,otherArchiveBytes:4096}]}:evidence())});
 return mounted(SavedTestStorage,{act:peer.act},async root=>{
  assert.equal(peer.calls.length,0);await click(root,'Review saved test sizes');
  assert.match(text(root.toJSON()),/Final workspace: Unavailable/);assert.match(text(root.toJSON()),/source and test results remain retained/);
  assert.match(text(root.toJSON()),/not an all-workspace total/);await click(root,'Show earlier tests');
  assert.deepEqual(peer.calls.map(c=>c.args),[{}, {before:'cursor-exact-20'}]);
  assert.ok(peer.calls.every(c=>c.meta.feedback===false));
  assert.ok(text(root.toJSON()).includes('full environment archive: '+formatStorageBytes(4096)));assert.match(text(root.toJSON()),/older-test/);
  return peer.calls;
 });
});