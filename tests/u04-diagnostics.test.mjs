import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
import {stateFor,baseConfig,destination,streamOptions,createInertPeer} from './u04-diagnostics-fixture.mjs';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {DiagnosticsSettings}=await server.ssrLoadModule('/src/diagnostics.jsx');
test.after(()=>server.close());globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const text=node=>typeof node==='string'?node:node?.props?.style?.visibility==='hidden'?'':(node?.children||[]).map(text).join('');
function button(root,label){return root.root.findAllByType('button').find(n=>text(n)===label)}
function input(root,label){return root.root.findAll(n=>['input','select'].includes(n.type)).find(n=>text(n.parent).startsWith(label))}
function html(state){return renderToStaticMarkup(React.createElement(DiagnosticsSettings,{state,act:()=>{}}))}
async function mount(t,initial=stateFor(),intercept){
 const peer=createInertPeer(initial);let root;
 const dispatch=(...args)=>intercept?intercept(peer,...args):peer.dispatch(...args);
 const render=()=>root.update(React.createElement(DiagnosticsSettings,{state:peer.state,act:dispatch}));
 await act(()=>{root=create(React.createElement(DiagnosticsSettings,{state:peer.state,act:dispatch}))});peer.notify=render;
 t.after(async()=>{peer.notify=()=>{};await act(()=>root.unmount())});
 return {peer,root,update:async change=>act(()=>{change(peer.state);render()})};
}
const configured=peer=>peer.calls.filter(c=>c.name==='diagnostics.configure');
async function edit(root,label,value){await act(()=>input(root,label).props.onChange({target:{value}}))}
async function blur(root,label,value,valid=true){await act(()=>{input(root,label).props.onBlur({target:{value,checkValidity:()=>valid}})})}

test('U04.capture.missing-config: unavailable source does not fabricate controls',()=>{
 const s=stateFor();s.diagnostics.config=null;assert.equal(html(s),'');
});
for(const [id,local,expected] of [
 ['configuration-error',{configurationError:true},'Capture and forwarding are disabled'],
 ['storage-error',{storageError:true,records:null},'Indexed: unavailable'],
 ['storage-zero',{records:0},'Indexed: 0 records'],
 ['dropped',{records:5,dropped:2,outboxDropped:3,expiredPending:4},'Dropped: 2; outbox limit: 3; expired before delivery: 4'],
])test('U04.capture.'+id,()=>assert.ok(html(stateFor({info:{local}})).includes(expected)));

for(const [label,key,value] of [['Index days','retentionDays','1'],['Index days','retentionDays','365'],['Maximum indexed records','maxRecords','100'],['Maximum indexed records','maxRecords','100000']]){
 test(`U04.capture.numeric.${key}.${value}: exact numeric patch only`,async t=>{
  const {root,peer}=await mount(t);await edit(root,label,value);await blur(root,label,value);
  assert.deepEqual(configured(peer).map(c=>c.args),[{patch:{[key]:Number(value)}}]);assert.equal(peer.state.diagnostics.config[key],Number(value));
 });
}
for(const [label,key,value,valid] of [['Index days','retentionDays','',true],['Index days','retentionDays','0',false],['Index days','retentionDays','366',false],['Index days','retentionDays','1.5',false],['Maximum indexed records','maxRecords','99',false],['Maximum indexed records','maxRecords','100001',false],['Maximum indexed records','maxRecords','1e',false]]){
 test(`U04.capture.invalid.${key}.${value||'empty'}: keep draft without save`,async t=>{
  const {root,peer}=await mount(t);await edit(root,label,value);await blur(root,label,value,valid);
  assert.equal(configured(peer).length,0);assert.equal(input(root,label).props.value,value);
 });
}
test('U04.capture.numeric.enter: Enter commits via native blur only',async t=>{
 const {root,peer}=await mount(t);let blurred=0;
 await act(()=>input(root,'Index days').props.onKeyDown({key:'Enter',currentTarget:{blur:()=>blurred++}}));
 assert.equal(blurred,1);assert.equal(configured(peer).length,0);
});
for(const [label,key,value] of [
 ['Collect app diagnostics','enabled',false],['Record provider requests','providerRequests',true],
])test('U04.capture.toggle.'+key,async t=>{
 const {root,peer}=await mount(t);await act(()=>{input(root,label).props.onChange({target:{checked:value}})});
 assert.deepEqual(configured(peer).map(c=>c.args),[{patch:{[key]:value}}]);
});
for(const stream of streamOptions)test('U04.capture.stream.'+stream.id,async t=>{
 const {root,peer}=await mount(t);const checked=!baseConfig.streams.includes(stream.id);
 await act(()=>{input(root,stream.label).props.onChange({target:{checked}})});
 const expected=checked?[...baseConfig.streams,stream.id]:baseConfig.streams.filter(s=>s!==stream.id);
 assert.deepEqual(configured(peer).map(c=>c.args),[{patch:{streams:expected}}]);
});
test('U04.capture.refused: draft and retry retained until explicit retry succeeds',async t=>{
 const {root,peer}=await mount(t);peer.configureResult={accepted:false};await edit(root,'Index days','21');await blur(root,'Index days','21');
 assert.match(text(root.toJSON()),/Could not save diagnostics settings/);assert.equal(input(root,'Index days').props.value,'21');
 peer.configureResult={accepted:true};await act(()=>button(root,'Retry saving preference').props.onClick());
 assert.equal(configured(peer).length,2);assert.deepEqual(configured(peer)[1].args,{patch:{retentionDays:21}});
 assert.equal(peer.state.diagnostics.config.retentionDays,21);
});
test('U04.capture.pending-revert: newest numeric choice queues even when it equals old saved value',async t=>{
 const {root,peer}=await mount(t);let release;peer.configureResult=()=>new Promise(done=>release=done);
 await edit(root,'Index days','21');await blur(root,'Index days','21');
 await edit(root,'Index days','30');await blur(root,'Index days','30');
 peer.configureResult={accepted:true};await act(async()=>release({accepted:true}));
 assert.deepEqual(configured(peer).map(c=>c.args),[{patch:{retentionDays:21}},{patch:{retentionDays:30}}]);
 assert.equal(peer.state.diagnostics.config.retentionDays,30);
});
test('U04.capture.destination-save-preserves-refused-number: independent save cannot discard failed preference',async t=>{
 const {root,peer}=await mount(t);peer.configureResult={accepted:false};await edit(root,'Index days','21');await blur(root,'Index days','21');
 await act(()=>root.root.findAllByType('button').find(n=>text(n).startsWith('Inert receiver')).props.onClick());
 peer.configureResult={accepted:true};await act(()=>button(root,'Save destination').props.onClick());
 assert.equal(peer.state.view.diagnosticsDraft.config?.retentionDays,'21');
 assert.ok(button(root,'Retry saving preference'));assert.match(text(root.toJSON()),/Could not save diagnostics settings/);
 await act(()=>button(root,'Retry saving preference').props.onClick());
 assert.equal(peer.state.view.diagnosticsDraft.config,null);assert.equal(button(root,'Test connection').props.disabled,false);
});
test('U04.capture.queued-disjoint-success-keeps-failure: queued closure cannot erase failed numeric retry',async t=>{
 const {root,peer}=await mount(t);let release;peer.configureResult=()=>new Promise(done=>release=done);
 await edit(root,'Index days','21');await blur(root,'Index days','21');
 await act(()=>{input(root,'Record provider requests').props.onChange({target:{checked:true}})});
 peer.configureResult={accepted:true};await act(()=>release({accepted:false}));
 assert.ok(button(root,'Retry saving preference'));assert.equal(peer.state.diagnostics.config.providerRequests,true);
 assert.equal(peer.state.diagnostics.config.retentionDays,30);assert.equal(input(root,'Index days').props.value,'21');
 await act(()=>button(root,'Retry saving preference').props.onClick());assert.equal(peer.state.diagnostics.config.retentionDays,21);
});
for(const value of ['30','22',''])test('U04.capture.edit-supersedes-failed-retry.'+(value||'empty'),async t=>{
 const {root,peer}=await mount(t);peer.configureResult={accepted:false};await edit(root,'Index days','21');await blur(root,'Index days','21');
 assert.ok(button(root,'Retry saving preference'));await edit(root,'Index days',value);
 assert.ok(!button(root,'Retry saving preference'),'Superseded numeric retry must disappear');peer.configureResult={accepted:true};
 await blur(root,'Index days',value);assert.equal(peer.state.diagnostics.config.retentionDays,value==='22'?22:30);
 assert.ok(configured(peer).slice(1).every(c=>c.args.patch.retentionDays!==21));
});
test('U04.capture.destination-refusal-keeps-preference-retry: errors for independent saves do not erase recovery',async t=>{
 const {root,peer}=await mount(t);peer.configureResult={accepted:false};await edit(root,'Index days','21');await blur(root,'Index days','21');
 await act(()=>root.root.findAllByType('button').find(n=>text(n).startsWith('Inert receiver')).props.onClick());
 await act(()=>button(root,'Save destination').props.onClick());assert.ok(button(root,'Retry saving preference'));
 peer.configureResult={accepted:true};await act(()=>button(root,'Save destination').props.onClick());assert.ok(button(root,'Retry saving preference'));
 await act(()=>button(root,'Retry saving preference').props.onClick());assert.equal(peer.state.diagnostics.config.retentionDays,21);
 assert.equal(button(root,'Test connection').props.disabled,false);
});
for(const enabled of [false,true])test('U04.destination.status.'+enabled,()=>{
 assert.match(html(stateFor({config:{destinations:[{...destination,enabled}]}})),enabled?/Sending selected streams/:/Disabled/);
});
test('U04.destination.add-disabled: no configuration or delivery on draft creation',async t=>{
 const {root,peer}=await mount(t);await act(()=>button(root,'Add server').props.onClick());
 const d=peer.state.view.diagnosticsDraft.config.destinations.at(-1);assert.equal(d.enabled,false);assert.equal(d.authMode,'static');
 assert.equal(configured(peer).length,0);assert.deepEqual(peer.inbox,[]);assert.equal(button(root,'Test connection').props.disabled,true);
});
test('U04.destination.static-env-missing: only variable name crosses inert action boundary',async t=>{
 const {root,peer}=await mount(t,stateFor({draft:{destinationId:'inert'}}));
 await act(()=>button(root,'Check variable').props.onClick());assert.deepEqual(peer.calls.at(-1),{name:'diagnostics.environment',args:{name:'U04_MISSING_KEY'}});
 assert.match(text(root.toJSON()),/Environment variable is not set/);assert.equal(root.root.findAll(n=>n.type==='input'&&n.props.type==='password').length,0);
});
for(const pattern of ['*','/work/*','/work/project-?'])test('U04.destination.wildcard.'+pattern,async t=>{
 const {root,peer}=await mount(t,stateFor({draft:{destinationId:'inert'}}));await edit(root,'Capture from workspace paths',pattern);
 await act(()=>button(root,'Save destination').props.onClick());assert.equal(configured(peer)[0].args.config.destinations[0].workspacePattern,pattern);
 assert.deepEqual(peer.inbox,[]);
});
test('U04.destination.entra-enabled-paths: exact reviewed draft saves without account/network',async t=>{
 const {root,peer}=await mount(t,stateFor({draft:{destinationId:'inert'}}));await edit(root,'Authentication','entra');await edit(root,'Entra resource URI','api://inert');
 await act(()=>{input(root,'Send new selected').props.onChange({target:{checked:true}})});
 await act(()=>{input(root,'Include workspace folder').props.onChange({target:{checked:true}})});
 await act(()=>button(root,'Save destination').props.onClick());const d=configured(peer)[0].args.config.destinations[0];
 assert.equal(d.authMode,'entra');assert.equal(d.authResource,'api://inert');assert.equal(d.enabled,true);assert.equal(d.includePaths,true);
 assert.deepEqual(peer.inbox,[]);assert.equal(button(root,'Check variable'),undefined);
});
for(const stream of streamOptions)test('U04.destination.stream-dependency.'+stream.id,async t=>{
 const {root}=await mount(t,stateFor({draft:{destinationId:'inert'}}));
 assert.equal(input(root,stream.label).props.disabled,!baseConfig.streams.includes(stream.id));
});
test('U04.destination.save-test: test enabled only after reviewed destination save; exact id to inert receiver',async t=>{
 const {root,peer}=await mount(t,stateFor({draft:{destinationId:'inert'}}));await edit(root,'Server URL','https://new.invalid');
 assert.equal(button(root,'Test connection').props.disabled,true);await act(()=>button(root,'Save destination').props.onClick());
 assert.equal(button(root,'Test connection').props.disabled,false);await act(()=>button(root,'Test connection').props.onClick());
 assert.deepEqual(peer.calls.filter(c=>c.name==='diagnostics.test'),[{name:'diagnostics.test',args:{id:'inert'}}]);assert.deepEqual(peer.inbox,[{destinationId:'inert',synthetic:true}]);
});
test('U04.destination.stale-save: late success does not clear newer destination draft',async t=>{
 const {root,peer,update}=await mount(t,stateFor({draft:{destinationId:'inert',config:{...baseConfig,destinations:[{...destination,name:'Submitted'}]}}}));
 let release;peer.configureResult=()=>new Promise(done=>release=done);await act(()=>{button(root,'Save destination').props.onClick()});
 await update(s=>{s.view.diagnosticsDraft={destinationId:'inert',config:{...baseConfig,destinations:[{...destination,name:'Newer'}]}}});
 await act(()=>release({accepted:true}));assert.equal(peer.state.view.diagnosticsDraft.config.destinations[0].name,'Newer');
});
for(const receipt of [{accepted:false},undefined])test('U04.destination.refused.'+String(receipt?.accepted),async t=>{
 const initial=stateFor({draft:{destinationId:'inert',config:{...baseConfig,destinations:[{...destination,url:'https://kept.invalid'}]}}});
 const {root,peer}=await mount(t,initial);peer.configureResult=receipt;await act(()=>button(root,'Save destination').props.onClick());
 assert.equal(peer.state.view.diagnosticsDraft.config.destinations[0].url,'https://kept.invalid');assert.match(text(root.toJSON()),/Could not save/);assert.equal(button(root,'Test connection').props.disabled,true);
});
for(const accepted of [false,true])test('U04.destination.remove.'+accepted,async t=>{
 const {root,peer}=await mount(t,stateFor({draft:{destinationId:'inert'}}));peer.configureResult={accepted};
 await act(()=>button(root,'Remove destination').props.onClick());assert.deepEqual(configured(peer)[0].args.config.destinations,[]);
 assert.equal(peer.state.diagnostics.config.destinations.length,accepted?0:1);
 assert.equal(peer.state.view.diagnosticsDraft.destinationId,accepted?null:'inert');
 if(!accepted)assert.match(text(root.toJSON()),/Could not save/);
 assert.deepEqual(peer.inbox,[]);
});
for(const failed of [0,2])test('U04.destination.retry-count.'+failed,async t=>{
 const {root,peer}=await mount(t,stateFor({draft:{destinationId:'inert'},info:{destinations:[{id:'inert',counts:{failed}}]}}));
 assert.equal(button(root,'Retry failed deliveries').props.disabled,!failed);
 if(failed){await act(()=>button(root,'Retry failed deliveries').props.onClick());assert.deepEqual(peer.calls.at(-1),{name:'diagnostics.retry',args:{id:'inert'}})}
});
test('U04.destination.retry-unsaved: draft endpoint cannot appear to retry saved endpoint',async t=>{
 const {root}=await mount(t,stateFor({draft:{destinationId:'inert',config:{...baseConfig,destinations:[{...destination,url:'https://edited.invalid'}]}},info:{destinations:[{id:'inert',counts:{failed:2}}]}}));
 assert.equal(button(root,'Retry failed deliveries').props.disabled,true);
});
test('U04.destination.delivery-error-counts: bounded error without payload or secret',()=>{
 const value=html(stateFor({draft:{destinationId:'inert'},info:{destinations:[{id:'inert',counts:{accepted:2,duplicate:3,pending:4,failed:5,cancelled:6},error:{type:'HTTPError',statusCode:403}}]}}));
 assert.match(value,/2.*accepted.*3.*recognized retries.*4.*queued.*5.*failed.*6.*cancelled/s);assert.match(value,/HTTPError.*HTTP 403/);
});
test('U04.records.filters-pages-export: exact filters, bounded cursor, explicit page only',async t=>{
 const {root,peer}=await mount(t);await edit(root,'Stream filter','updat?s');
 await act(()=>button(root,'Read records').props.onClick());assert.deepEqual(peer.calls.at(-1),{name:'diagnostics.records',args:{stream:'updat?s'}});
 assert.deepEqual(peer.state.diagnostics.lastResult.items.map(r=>r.id),[5,3]);
 await act(()=>button(root,'Export this page').props.onClick());assert.deepEqual(peer.exports[0].map(r=>r.id),[5,3]);
 await act(()=>button(root,'Older records').props.onClick());assert.deepEqual(peer.calls.at(-1),{name:'diagnostics.records',args:{stream:'updat?s',before:3}});
 assert.deepEqual(peer.state.diagnostics.lastResult.items.map(r=>r.id),[2]);assert.equal(button(root,'Older records'),undefined);
 await edit(root,'Session ID (optional)','session-a');await act(()=>button(root,'Read records').props.onClick());
 assert.deepEqual(peer.calls.at(-1),{name:'diagnostics.records',args:{stream:'updat?s',sessionId:'session-a'}});assert.deepEqual(peer.state.diagnostics.lastResult.items.map(r=>r.id),[5,3]);
});
test('U04.records.changed-filter: old cursor cannot combine with a new stream or session',async t=>{
 const {root,peer}=await mount(t);await act(()=>button(root,'Read records').props.onClick());
 await edit(root,'Stream filter','tools');await edit(root,'Session ID (optional)','session-b');
 const older=button(root,'Older records');assert.ok(!older||older.props.disabled,'Changed query must block old cursor');
 assert.equal(peer.calls.filter(c=>c.name==='diagnostics.records').length,1);
});
test('U04.records.refused-new-query: accepted:false without state publication cannot bind old cursor to new query',async t=>{
 let refuse=false;
 const {root,peer}=await mount(t,stateFor(),(peer,name,args)=>name==='diagnostics.records'&&refuse?{accepted:false}:peer.dispatch(name,args));
 await act(()=>button(root,'Read records').props.onClick());await edit(root,'Stream filter','tools');refuse=true;
 await act(()=>button(root,'Read records').props.onClick());assert.equal(peer.state.diagnostics.lastResult.items[0].id,5);
 assert.equal(button(root,'Export this page'),undefined);assert.equal(button(root,'Older records'),undefined);
 assert.match(text(root.toJSON()),/Could not read diagnostic records/);
});
test('U04.records.receipt-before-render: exact phase-less result binds repeated identical page safely',async t=>{
 let publish;
 const {root,update}=await mount(t,stateFor(),async(peer,name,args)=>{
  if(name!=='diagnostics.records')return peer.dispatch(name,args);
  const savedNotify=peer.notify;peer.notify=()=>{};const receipt=await peer.dispatch(name,args);peer.notify=savedNotify;
  publish=()=>savedNotify();return receipt;
 });
 await act(()=>button(root,'Read records').props.onClick());await act(()=>publish());
 assert.equal(button(root,'Older records').props.disabled,false);
 await act(()=>button(root,'Read records').props.onClick());await update(()=>{});
 assert.equal(button(root,'Older records').props.disabled,false);
});
test('U04.records.immutable-delayed-state: receipt binds page before immutable parent state publication',async t=>{
 let page;
 const {root,update}=await mount(t,stateFor(),async(peer,name,args)=>{
  if(name!=='diagnostics.records')return peer.dispatch(name,args);
  page={items:[{id:9}],nextBefore:9};return {accepted:true,result:page};
 });
 await act(()=>button(root,'Read records').props.onClick());assert.equal(button(root,'Older records'),undefined);
 await update(s=>{s.diagnostics={...s.diagnostics,lastResult:{action:'diagnostics.records',...structuredClone(page)}}});
 assert.equal(button(root,'Older records').props.disabled,false);
});
test('U04.records.replacement-page-before-render: old visible page cannot export accepted unseen replacement',async t=>{
 const oldPage={action:'diagnostics.records',items:[{id:'visible-A'}],nextBefore:null};
 const replacement={action:'diagnostics.records',items:[{id:'unseen-B'}],nextBefore:null};
 const {root,peer,update}=await mount(t,stateFor({info:{lastResult:oldPage}}),async(peer,name,args)=>{
  if(name!=='diagnostics.records')return peer.dispatch(name,args);
  return {accepted:true,result:replacement};
 });
 assert.ok(button(root,'Export this page'),'previously inspected page starts available');
 await act(()=>button(root,'Read records').props.onClick());
 assert.match(text(root.toJSON()),/visible-A/);
 assert.equal(!!button(root,'Export this page'),false,'accepted unseen replacement must not lend export eligibility to stale rendered page');
 assert.deepEqual(peer.exports,[]);
 await update(s=>{s.diagnostics={...s.diagnostics,lastResult:structuredClone(replacement)}});
 assert.match(text(root.toJSON()),/unseen-B/);
 await act(()=>button(root,'Export this page').props.onClick());
 assert.deepEqual(peer.exports,[[{id:'unseen-B'}]]);
});
test('U04.records.empty: explicit empty successful page exports an empty inspected list only',async t=>{
 const {root,peer}=await mount(t);await edit(root,'Stream filter','no-match');await act(()=>button(root,'Read records').props.onClick());
 assert.deepEqual(peer.state.diagnostics.lastResult.items,[]);assert.equal(button(root,'Older records'),undefined);
 await act(()=>button(root,'Export this page').props.onClick());assert.deepEqual(peer.exports,[[]]);
});
test('U04.records.refused: error visible and no export/paging for failed page',()=>{
 const value=html(stateFor({info:{lastResult:{action:'diagnostics.records',phase:'error',message:'Read refused',nextBefore:3}}}));
 assert.match(value,/Read refused/);assert.doesNotMatch(value,/Export this page|Older records/);
});
test('U04.records.action-error: prior page remains visible but current read failure is announced',()=>{
 const value=html(stateFor({info:{lastResult:{action:'diagnostics.records',items:[{id:'retained'}],nextBefore:3}},actionStatus:{'diagnostics.records':{phase:'error',error:'Storage unavailable'}}}));
 assert.match(value,/Storage unavailable/);assert.match(value,/retained/);assert.doesNotMatch(value,/Export this page|Older records/);
});
test('U04.peer.reject-unlisted-and-invalid: refusal evidence is not a magic accepted receipt',async()=>{
 const peer=createInertPeer();await assert.rejects(()=>peer.dispatch('providers.refresh',{}),/refuses unlisted/);
 await assert.rejects(()=>peer.dispatch('diagnostics.environment',{name:'KEY',secret:'never'}),/refuses request shape/);
 assert.equal(peer.refused.length,2);assert.deepEqual(peer.inbox,[]);
});
