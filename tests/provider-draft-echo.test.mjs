import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React,{act as renderAct,useState} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ProviderSettings}=await server.ssrLoadModule('/src/setup.jsx');
const {SettingsDraftProvider}=await server.ssrLoadModule('/src/settings-drafts.jsx');
const {createPendingView}=await server.ssrLoadModule('/src/pending-view.js');
const {createSettingsActionQueue,settingsDraftKey}=await server.ssrLoadModule('/src/settings-action-queue.js');
const {createProviderEditorRevisions,ConfigurationBoundary}=await server.ssrLoadModule('/src/configuration-scope.jsx');
const {applyStateDelta,onlyStateRevisionChanged}=await server.ssrLoadModule('/src/state-transport.js');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>server.close());

// The producer feeds real view.update snapshots back into component props.
// Holding/releasing snapshots models delayed shared state, not an accepted-only
// action stub (which cannot exercise the editor's synchronization effect).
async function editor({saveResult={accepted:true},deferred=false,optimistic=false,queued=false,provenance=true}={}){
 const initial={id:'one',selectionKey:'one',module:'provider-fixture',source:'',model:'saved',config:'{}',
  scope:'global',credentialMode:'private',advanced:true,detailOpen:true,dirty:false};
 const calls=[],snapshots=[],receipts=[],revisions=new WeakMap(),entries=new Map();
 const registry={register:(id,entry)=>entries.set(id,entry),remove:id=>entries.delete(id)};
 let publish,publishSetup,inspectSnapshot,paintAuthoritative,acceptWireDelta,root,revision=1,receiptMode='normal';
 const pendingView=createPendingView();
 const enqueue=createSettingsActionQueue(),queue={current:Promise.resolve()},executed=[];
 const providerRevisions=createProviderEditorRevisions();
 let authoritative={revision,client:{hostInstanceId:'fixture-host'},view:{providerEditor:initial}};
 providerRevisions.observe(authoritative);
 const providers=['one','two'].map(id=>({id,module:'provider-fixture',config:{default_model:'saved'},credentialsConfigured:true}));
 function Harness(){
  const [snapshot,setSnapshot]=useState(providerRevisions.project(authoritative));
  paintAuthoritative=()=>setSnapshot(pendingView.apply(providerRevisions.project(authoritative)));
  acceptWireDelta=(base,event)=>{
   const next=applyStateDelta(base,event);
   if(next.client.hostInstanceId===authoritative.client.hostInstanceId&&next.revision<authoritative.revision)return;
   providerRevisions.observe(next,{delta:event});
   authoritative=next;revision=Math.max(revision,next.revision);
   setSnapshot(pendingView.apply(providerRevisions.project(authoritative)));
  };
  inspectSnapshot=()=>snapshot;
  const {view}=snapshot;
  publish=(patch,at=++revision,host,{paint=true,delta=true}={})=>{
   const event={baseRevision:authoritative.revision,revision:at,changes:[
    {path:['revision'],value:at},...Object.entries(patch).map(([key,value])=>({path:['view',key],value})),
    ...(host?[{path:['client'],value:{hostInstanceId:host}}]:[])
   ]};
   const next=delta?applyStateDelta(authoritative,event):{revision:at,client:{hostInstanceId:host??authoritative.client.hostInstanceId},view:structuredClone({...authoritative.view,...patch})};
   if(next.client.hostInstanceId===authoritative.client.hostInstanceId&&at<authoritative.revision)return;
   providerRevisions.observe(next,{delta:delta?event:undefined});
   authoritative=next;
   if(paint)setSnapshot(pendingView.apply(providerRevisions.project(authoritative)));
  };
  const [extraSetup,setExtraSetup]=useState({});publishSetup=setExtraSetup;
  const dispatch=(name,args,meta={})=>{
   calls.push({name,args,meta});
   if(name==='view.update'){
    if(optimistic){
     // Same production helper/order as main.jsx: paint locally at unchanged
     // authoritative revision, then remove that frame before rejecting HTTP.
     const token=meta.pendingViewToken??pendingView.add(args.patch,args.sessionId);
     if(token)setSnapshot(pendingView.apply(providerRevisions.project(authoritative)));
     const execute=()=>{
      executed.push({name,args,meta});
      return new Promise((resolve,reject)=>receipts.push(()=>{
       if(['accept','accept-stream-first','accept-render-later','accept-lost'].includes(receiptMode)){
        const at=++revision,receipt={accepted:true,stateRevision:at,hostInstanceId:authoritative.client.hostInstanceId};
        publish(args.patch,at,undefined,{paint:receiptMode!=='accept-render-later'});
        if(receiptMode==='accept-lost'){reject(Object.assign(Error('Fixture response lost after applying write'),{unconfirmed:true}));return}
        if(receiptMode==='accept-stream-first')receipts.unshift(()=>resolve(receipt));
        else resolve(receipt);
       }else reject(Object.assign(Error('Fixture authoritative refusal without a write'),
        receiptMode==='reject-unknown'?{unconfirmed:true}:{accepted:false,status:400,...(receiptMode==='reject-foreign'?{hostInstanceId:'foreign-host'}:{})}));
      }));
     };
     const finish=()=>{if(token){pendingView.settle(token);setSnapshot(pendingView.apply(providerRevisions.project(authoritative)))}};
     const result=queued?enqueue(queue,execute,settingsDraftKey(name,args,meta)):execute();
     return result.then(value=>{finish();return value},error=>{finish();throw error});
    }
    // Production rejects a definitive refusal without applying the write.
    // Keep that path separate from fulfilled receipts and lost post-write ACKs.
    if(['reject-refused','throw-refused','defer-refused','reject-unknown','throw-unknown','reject-foreign','throw-foreign','reject-foreign-state','reject-foreign-receipt'].includes(receiptMode)){
     const error=Object.assign(Error('Fixture HTTP refusal'),['reject-unknown','throw-unknown'].includes(receiptMode)?{status:503}:
      {accepted:false,status:400,...(['reject-foreign','throw-foreign'].includes(receiptMode)?{hostInstanceId:'foreign-host'}:{}),
       ...(receiptMode==='reject-foreign-state'?{state:{client:{hostInstanceId:'foreign-host'}}}:{}),
       ...(receiptMode==='reject-foreign-receipt'?{receipt:{hostInstanceId:'foreign-host'}}:{})});
     if(receiptMode.startsWith('throw-'))throw error;
     if(receiptMode==='defer-refused')return new Promise((resolve,reject)=>receipts.push(()=>reject(error)));
     return Promise.reject(error);
    }
    const patch=structuredClone(args.patch),at=++revision;
    snapshots.push(patch);revisions.set(patch,at);publish(patch,at);
    if(receiptMode==='lost')return Promise.reject(Error('Fixture lost acknowledgement'));
    const receipt=receiptMode==='refused'?{accepted:false}:receiptMode==='legacy'?{accepted:true}:{accepted:true,stateRevision:at,hostInstanceId:receiptMode==='other-host'?'other-host':'fixture-host'};
    if(deferred)return new Promise(resolve=>receipts.push(()=>resolve(receipt)));
    return receipt;
   }
   return name==='providers.save'?saveResult:{accepted:true};
  };
  return React.createElement(SettingsDraftProvider,{value:registry},React.createElement(ProviderSettings,{act:dispatch,state:{...snapshot,view,providerEditorRevision:provenance?snapshot.providerEditorRevisions?.global:undefined,setup:{providers,metadata:{
   'provider-fixture':{info:{config_fields:[
    {id:'reasoning_effort',choices:['low','high'],field_type:'choice'},
    {id:'temperature',field_type:'string'}
   ]}}
  },...extraSetup}}}));
 }
 await renderAct(async()=>root=create(React.createElement(Harness)));
 const control=id=>root.root.find(node=>typeof node.type==='string'&&node.props.id===id);
 const change=(id,value)=>control(id).props.onChange({target:{value}});
 const button=action=>root.root.findAll(node=>node.type==='button'&&node.props['data-action']===action)[0];
 return {root,calls,snapshots,initial,control,change,button,entries,executed,
  authoritative:()=>authoritative,
  receiptMode:value=>{receiptMode=value},
  echo:async patch=>renderAct(async()=>publish(structuredClone(patch),revisions.get(patch)??++revision)),
  fresh:async patch=>renderAct(async()=>publish(structuredClone(patch),++revision)),
  freshOwner:async(patch,host)=>renderAct(async()=>publish(structuredClone(patch),++revision,host)),
  fullSnapshot:async patch=>renderAct(async()=>publish(structuredClone(patch),++revision,undefined,{delta:false})),
  wireDelta:async(base,event)=>renderAct(async()=>acceptWireDelta(base,event)),
  settle:async()=>renderAct(async()=>{for(const resolve of receipts.splice(0))resolve()}),
  settleNext:async()=>renderAct(async()=>receipts.shift()?.()),
  setup:async patch=>renderAct(async()=>publishSetup(patch)),
  inspect:()=>inspectSnapshot(),
  paintAuthoritative:async()=>renderAct(async()=>paintAuthoritative()),
  close:async()=>renderAct(async()=>root.unmount())};
}

test('Back keeps an unfinished provider order while its publication is delayed',async()=>{
 const e=await editor({deferred:true});
 const open=()=>e.root.root.findAll(node=>node.type==='button').find(node=>node.props.children==='Preference order').props.onClick();
 const order=()=>e.root.root.find(node=>typeof node.type==='function'&&node.props.title==='Provider preference order');
 try{
  await renderAct(async()=>open());await e.settle();
  const previous=e.snapshots.at(-1).providerEditor;
  await renderAct(async()=>order().props.onChange(['two','one']));
  await e.echo({providerEditor:{...previous,orderOpen:false}});
  await renderAct(async()=>open());
  assert.deepEqual(order().props.ids,['two','one']);
  await e.settle();
  // A navigation projection without a content revision cannot erase the draft.
  await e.fullSnapshot({providerEditor:{...previous,orderOpen:false}});
  await renderAct(async()=>open());
  assert.deepEqual(order().props.ids,['two','one']);
  await renderAct(async()=>order().props.onSave());
  assert.deepEqual(e.calls.find(call=>call.name==='providers.reorder').args.ids,['two','one']);
  await renderAct(async()=>order().props.onCancel());await e.settle();
  await renderAct(async()=>open());
  assert.deepEqual(order().props.ids,['one','two'],'Cancel discards the unfinished order');
 }finally{await e.close()}
});

test('a newer attributed provider order can replace the settled local order draft',async()=>{
 const e=await editor();
 const order=()=>e.root.root.find(node=>typeof node.type==='function'&&node.props.title==='Provider preference order');
 try{
  await renderAct(async()=>e.root.root.findAll(node=>node.type==='button').find(node=>node.props.children==='Preference order').props.onClick());
  await renderAct(async()=>order().props.onChange(['two','one']));
  const latest=e.snapshots.at(-1).providerEditor;
  await e.fresh({providerEditor:{...latest,order:{...latest.order,ids:['one','two']}}});
  assert.deepEqual(order().props.ids,['one','two']);
  await renderAct(async()=>order().props.onSave());
  assert.deepEqual(e.calls.find(call=>call.name==='providers.reorder').args.ids,['one','two']);
 }finally{await e.close()}
});

test('stale shared provider snapshots cannot erase newer structured or Advanced edits',async()=>{
 const e=await editor();
 try{
  await renderAct(async()=>e.change('provider-option-reasoning_effort','low'));
  const low=e.snapshots.at(-1);
  await renderAct(async()=>e.change('provider-option-reasoning_effort','high'));
  await e.echo(low);
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high');
  assert.equal(JSON.parse(e.control('provider-config').props.value).reasoning_effort,'high');
  const advanced='{"reasoning_effort":"low","temperature":"0.4","custom":true}';
  await renderAct(async()=>e.change('provider-config',advanced));
  await e.echo(low);
  assert.equal(e.control('provider-config').props.value,advanced);
  assert.equal(e.control('provider-option-temperature').props.value,'0.4');
  await renderAct(async()=>e.button('providers.save').props.onClick());
  assert.deepEqual(e.calls.find(call=>call.name==='providers.save').args.config,
   {reasoning_effort:'low',temperature:'0.4',custom:true,default_model:'saved'});
 }finally{await e.close()}
});

test('rapid editor patches publish cumulative snapshots, not render-captured siblings',async()=>{
 const e=await editor();
 try{
  await renderAct(async()=>{
   e.change('provider-source','/owned/provider');
   e.change('provider-id','renamed');
  });
  const last=e.snapshots.at(-1).providerEditor;
  assert.equal(last.source,'/owned/provider');
  assert.equal(last.id,'renamed');
  assert.equal(e.control('provider-source').props.value,'/owned/provider');
  await renderAct(async()=>e.button('providers.save').props.onClick());
  const saved=e.calls.find(call=>call.name==='providers.save').args;
  assert.equal(saved.source,'/owned/provider');assert.equal(saved.id,'renamed');
 }finally{await e.close()}
});

test('rapid structured changes and JSON-to-structured changes compose the latest configuration',async()=>{
 const e=await editor();
 try{
  await renderAct(async()=>{
   e.change('provider-option-reasoning_effort','low');
   e.change('provider-option-temperature','0.2');
  });
  assert.deepEqual(JSON.parse(e.control('provider-config').props.value),{reasoning_effort:'low',temperature:'0.2'});
  await renderAct(async()=>{
   e.change('provider-config','{"custom":"keep","temperature":"0.7"}');
   e.change('provider-option-reasoning_effort','high');
  });
  assert.deepEqual(JSON.parse(e.control('provider-config').props.value),{custom:'keep',temperature:'0.7',reasoning_effort:'high'});
  await renderAct(async()=>e.button('providers.save').props.onClick());
  assert.deepEqual(e.calls.find(call=>call.name==='providers.save').args.config,
   {custom:'keep',temperature:'0.7',reasoning_effort:'high',default_model:'saved'});
 }finally{await e.close()}
});

test('shared navigation and intentional agent edits still reach a dirty provider editor',async()=>{
 const e=await editor();
 try{
  await renderAct(async()=>e.change('provider-option-reasoning_effort','low'));
  const latest=e.snapshots.at(-1).providerEditor;
  await e.echo({providerEditor:{...latest,detailOpen:false,advanced:false}});
  assert.equal(e.root.root.findAll(node=>node.type==='textarea'&&node.props.id==='provider-config').length,0);
  await e.echo({providerEditor:{...latest,source:'/agent/provider',config:'{"temperature":"0.8"}'}});
  assert.equal(e.control('provider-source').props.value,'/agent/provider');
  assert.equal(e.control('provider-option-temperature').props.value,'0.8');
  await e.echo({providerEditor:{...latest,id:'two',selectionKey:'two',config:'{"reasoning_effort":"high"}'}});
  assert.equal(e.control('provider-id').props.value,'two');
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high');
 }finally{await e.close()}
});

test('malformed JSON and keys remain private across echoes and local connection switches',async()=>{
 const e=await editor();
 try{
  const unfinished='{"private-unfinished":',key='synthetic-not-a-real-key';
  await renderAct(async()=>e.change('provider-config',unfinished));
  await renderAct(async()=>e.change('provider-key',key));
  await e.echo({providerEditor:{...e.initial,detailOpen:true,source:'/agent/source'}});
  assert.equal(e.control('provider-config').props.value,unfinished);
  assert.equal(e.control('provider-key').props.value,key);
  assert.equal(e.button('providers.save').props.disabled,true);
  const {CollectionRow}=await server.ssrLoadModule('/src/settings-collections.jsx');
  const choose=id=>e.root.root.findAllByType(CollectionRow).find(row=>row.props.id===id).props.onSelect();
  await renderAct(async()=>choose('two'));
  await renderAct(async()=>choose('one'));
  assert.equal(e.control('provider-config').props.value,unfinished);
  assert.equal(e.control('provider-key').props.value,key);
  assert.equal(JSON.stringify(e.calls).includes(unfinished),false);
  assert.equal(JSON.stringify(e.calls).includes(key),false);
 }finally{await e.close()}
});

test('remote selections isolate private drafts, and a rename is not a selection change',async()=>{
 const e=await editor();
 try{
  const unfinished='{"private-one":',key='synthetic-key-for-one';
  await renderAct(async()=>e.change('provider-config',unfinished));
  await renderAct(async()=>e.change('provider-key',key));
  await renderAct(async()=>e.change('provider-id','renamed-one'));
  assert.equal(e.control('provider-config').props.value,unfinished);
  assert.equal(e.control('provider-key').props.value,key);
  await e.echo({providerEditor:{...e.initial,id:'two',selectionKey:'two',config:'{"temperature":"0.5"}'}});
  assert.equal(e.control('provider-key').props.value,'');
  assert.equal(e.control('provider-option-temperature').props.value,'0.5');
  await e.echo({providerEditor:{...e.initial,id:'renamed-one',selectionKey:'one'}});
  assert.equal(e.control('provider-config').props.value,unfinished);
  assert.equal(e.control('provider-key').props.value,key);
  assert.equal(e.button('providers.save').props.disabled,true);
  assert.equal(JSON.stringify(e.calls).includes(key),false);
 }finally{await e.close()}
});

test('structured controls cannot replace unfinished private JSON; empty effort and other fields retain their semantics',async()=>{
 const e=await editor();
 try{
  await renderAct(async()=>e.change('provider-config','{"unfinished":'));
  await renderAct(async()=>e.change('provider-option-reasoning_effort','high'));
  assert.equal(e.control('provider-config').props.value,'{"unfinished":');
  await renderAct(async()=>e.change('provider-config','{"temperature":"0.4","reasoning_effort":"high"}'));
  await renderAct(async()=>{
   e.change('provider-option-temperature','');
   e.change('provider-option-reasoning_effort','');
  });
  assert.deepEqual(JSON.parse(e.control('provider-config').props.value),{reasoning_effort:null});
  await renderAct(async()=>e.button('providers.save').props.onClick());
  assert.equal(e.calls.find(call=>call.name==='providers.save').args.config.reasoning_effort,null);
 }finally{await e.close()}
});

test('a refused save retains the draft, while completed save clears dirty without reverting content',async()=>{
 for(const accepted of [false,true]){
  const e=await editor({saveResult:accepted?{accepted:true}:{accepted:false,error:'Fixture refusal'}});
  try{
   await renderAct(async()=>e.change('provider-option-reasoning_effort','low'));
   const old=e.snapshots.at(-1);
   await renderAct(async()=>e.change('provider-option-reasoning_effort','high'));
   await renderAct(async()=>e.button('providers.save').props.onClick());
   if(accepted){
    await e.setup({operations:{'providers.save:one':{phase:'ready',updatedAt:Date.now()/1000+1}}});
    assert.equal(e.snapshots.at(-1).providerEditor.dirty,false);
   }else{
    assert.match(JSON.stringify(e.root.toJSON()),/Fixture refusal/);
    assert.equal(e.snapshots.at(-1).providerEditor.dirty,true);
   }
   await e.echo(old);
   assert.equal(e.control('provider-option-reasoning_effort').props.value,'high');
   assert.equal(e.snapshots.at(-1).providerEditor.dirty,!accepted);
  }finally{await e.close()}
 }
});

test('an old locally emitted selection cannot undo a newer local connection choice',async()=>{
 const e=await editor();
 try{
  const {CollectionRow}=await server.ssrLoadModule('/src/settings-collections.jsx');
  await renderAct(async()=>e.change('provider-option-reasoning_effort','low'));
  const old=e.snapshots.at(-1);
  await renderAct(async()=>e.root.root.findAllByType(CollectionRow).find(row=>row.props.id==='two').props.onSelect());
  await e.echo(old);
  assert.equal(e.control('provider-id').props.value,'two');
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'');
 }finally{await e.close()}
});

test('legacy ID-only remote selection clears the outgoing private key and navigation-only patches keep local edits',async()=>{
 const e=await editor();
 try{
  await renderAct(async()=>e.change('provider-key','synthetic-one-key'));
  const {selectionKey,...two}={...e.initial,id:'two',config:'{"temperature":"0.6"}'};
  await e.echo({providerEditor:two});
  assert.equal(e.control('provider-id').props.value,'two');
  assert.equal(e.control('provider-key').props.value,'');
  await renderAct(async()=>e.change('provider-option-reasoning_effort','high'));
  await e.echo({providerEditor:{advanced:false}});
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high');
  await e.echo({providerEditor:{advanced:true}});
  assert.equal(e.control('provider-option-temperature').props.value,'0.6');
 }finally{await e.close()}
});

test('a fresh remote config is not replaced by cached valid text on returning to a connection',async()=>{
 const e=await editor();
 try{
  await e.echo({providerEditor:{...e.initial,id:'two',selectionKey:'two',config:'{"temperature":"0.5"}'}});
  await e.echo({providerEditor:{...e.initial,config:'{"reasoning_effort":"high","temperature":"0.9"}'}});
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high');
  assert.equal(e.control('provider-option-temperature').props.value,'0.9');
  await renderAct(async()=>e.button('providers.save').props.onClick());
  assert.equal(e.calls.find(call=>call.name==='providers.save').args.config.temperature,'0.9');
 }finally{await e.close()}
});

test('fresh shared resets to prior content and selections work after publication and after save',async()=>{
 const e=await editor();
 try{
  await renderAct(async()=>e.change('provider-option-reasoning_effort','low'));
  await renderAct(async()=>e.change('provider-option-reasoning_effort','high'));
  await e.fresh({providerEditor:{...e.initial,config:'{}',dirty:true}});
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'');
  await renderAct(async()=>e.change('provider-option-reasoning_effort','high'));
  await renderAct(async()=>e.button('providers.save').props.onClick());
  await e.setup({operations:{'providers.save:one':{phase:'ready',updatedAt:Date.now()/1000+1}}});
  assert.equal(e.entries.get('providers').dirty,false);
  await e.fresh({providerEditor:{...e.initial,config:'{}',dirty:true}});
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'');
  assert.equal(e.entries.get('providers').dirty,true);
  const {CollectionRow}=await server.ssrLoadModule('/src/settings-collections.jsx');
  await renderAct(async()=>e.root.root.findAllByType(CollectionRow).find(row=>row.props.id==='two').props.onSelect());
  await e.fresh({providerEditor:{...e.initial}});
  assert.equal(e.control('provider-id').props.value,'one');
 }finally{await e.close()}
});

test('pending publications overlay only outstanding local fields and clear at the receipt boundary',async()=>{
 const e=await editor({deferred:true});
 try{
  await renderAct(async()=>e.change('provider-option-reasoning_effort','low'));
  const older=e.snapshots.at(-1);
  await renderAct(async()=>e.change('provider-option-reasoning_effort','high'));
  await e.echo(older);
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high','An earlier in-flight echo cannot replace a newer edit');
  await e.settle();
  await e.echo(older);
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high','Below-ack revision remains stale after settlement');
  await e.fresh({providerEditor:{...e.initial}});
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'','A fresh reset to the initial value is accepted');
 }finally{await e.close()}
});

test('shared edits during publication are reconsidered after the latest receipt, not frozen or replayed',async()=>{
 const e=await editor({deferred:true});
 try{
  await renderAct(async()=>e.change('provider-option-reasoning_effort','high'));
  await e.fresh({providerEditor:{...e.initial,id:'two',selectionKey:'two',config:'{"temperature":"0.8"}'}});
  assert.equal(e.control('provider-id').props.value,'one','Keep one coherent local selection while its write is outstanding');
  await e.settle();
  assert.equal(e.control('provider-id').props.value,'two');
  assert.equal(e.control('provider-option-temperature').props.value,'0.8');
  assert.equal(e.calls.filter(call=>call.name==='view.update').length,1,'Reconciliation is not another publication');
 }finally{await e.close()}
});

for(const mode of ['lost','other-host','legacy'])test(`${mode} receipt keeps one coherent local pending draft until a later exact receipt`,async()=>{
 const e=await editor();
 try{
  e.receiptMode(mode);
  await renderAct(async()=>e.change('provider-option-reasoning_effort','high'));
  await e.fresh({providerEditor:{...e.initial,config:'{}'}});
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high');
  e.receiptMode('normal');
  await renderAct(async()=>e.change('provider-option-temperature','0.3'));
  await e.fresh({providerEditor:{...e.initial,config:'{}'}});
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'');
  assert.equal(e.calls.filter(call=>call.name==='view.update').length,2,'No unknown write was automatically retried');
 }finally{await e.close()}
});

test('provider synchronization has constant-size pending bookkeeping, not a content history or TTL',async()=>{
 const source=await readFile(new URL('../src/setup.jsx',import.meta.url),'utf8');
 const hook=source.slice(source.indexOf('function useDraft('),source.indexOf('export function ProviderSettings'));
 assert.doesNotMatch(hook,/new (Set|Map)\b|setTimeout|setInterval|\.push\(|\.add\(/);
 assert.match(hook,/pending\.current=\{token,patch:/);
 assert.match(hook,/pending\.current=null/);
});

test('settled edits retain no value blacklist, including repeated values and no TTL wait',async()=>{
 const e=await editor();
 try{
  for(let index=0;index<80;index++){
   await renderAct(async()=>e.change('provider-option-temperature',String(index)));
  }
  // No expiry, sleep, maximum-history count, or changed-value exception: all
  // these older contents are fresh producer instructions at newer revisions.
  for(const temperature of ['0','79','1','78','']){
   await e.fresh({providerEditor:{...e.initial,config:JSON.stringify({temperature})}});
   assert.equal(e.control('provider-option-temperature').props.value,temperature);
  }
 }finally{await e.close()}
});

test('reselecting the current connection cannot leave a sticky local-selection flag for the next remote choice',async()=>{
 const e=await editor();
 try{
  const {CollectionRow}=await server.ssrLoadModule('/src/settings-collections.jsx');
  await renderAct(async()=>e.root.root.findAllByType(CollectionRow).find(row=>row.props.id==='one').props.onSelect());
  await renderAct(async()=>e.change('provider-key','synthetic-key-for-one'));
  await e.fresh({providerEditor:{...e.initial,id:'two',selectionKey:'two'}});
  assert.equal(e.control('provider-key').props.value,'');
  await renderAct(async()=>e.button('providers.save').props.onClick());
  assert.equal(e.calls.find(call=>call.name==='providers.save').args.apiKey,undefined);
 }finally{await e.close()}
});

test('same-batch edit then connection switch caches the latest draft and private text',async()=>{
 const e=await editor();
 try{
  const {CollectionRow}=await server.ssrLoadModule('/src/settings-collections.jsx');
  const choose=id=>e.root.root.findAllByType(CollectionRow).find(row=>row.props.id===id).props.onSelect();
  await renderAct(async()=>{
   e.change('provider-option-reasoning_effort','high');
   e.change('provider-config','{"unfinished":');
   e.change('provider-key','synthetic-same-batch-key');
   choose('two');
  });
  assert.equal(e.control('provider-id').props.value,'two');
  assert.equal(e.control('provider-key').props.value,'');
  await renderAct(async()=>choose('one'));
  assert.equal(e.control('provider-config').props.value,'{"unfinished":');
  assert.equal(e.control('provider-key').props.value,'synthetic-same-batch-key');
  assert.equal(JSON.stringify(e.calls).includes('synthetic-same-batch-key'),false);
  assert.equal(e.snapshots.at(-1).providerEditor.effort,'high');
 }finally{await e.close()}
});

test('nonconflicting shared fields survive a pending local edit followed by another local publication',async()=>{
 const e=await editor({deferred:true});
 try{
  await renderAct(async()=>e.change('provider-option-reasoning_effort','low'));
  const local=e.snapshots.at(-1).providerEditor;
  await e.fresh({providerEditor:{...local,source:'/agent/provider'}});
  assert.equal(e.control('provider-source').props.value,'/agent/provider');
  const advanced=e.root.root.findAll(node=>node.type==='button'&&node.props['aria-expanded']===true&&node.props.children?.includes?.(' advanced configuration'))[0];
  await renderAct(async()=>advanced.props.onClick());
  assert.equal(e.snapshots.at(-1).providerEditor.source,'/agent/provider','A navigation edit publishes the reconciled source, not its copied old value');
  await renderAct(async()=>e.change('provider-id','renamed'));
  assert.equal(e.snapshots.at(-1).providerEditor.source,'/agent/provider');
  await e.settle();
  await renderAct(async()=>e.button('providers.save').props.onClick());
  assert.equal(e.calls.find(call=>call.name==='providers.save').args.source,'/agent/provider');
 }finally{await e.close()}
});

test('an exact refused view publication does not indefinitely overlay later fresh shared edits',async()=>{
 const e=await editor();
 try{
  e.receiptMode('refused');
  await renderAct(async()=>e.change('provider-option-reasoning_effort','high'));
  await e.fresh({providerEditor:{...e.initial,config:'{"reasoning_effort":"low"}'}});
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'low');
  assert.equal(e.calls.filter(call=>call.name==='view.update').length,1);
 }finally{await e.close()}
});

for(const mode of ['reject-refused','throw-refused'])for(const field of ['structured','JSON']){
 test(`${mode} without applying a ${field} write releases shared corrections and connection selection`,async()=>{
  const e=await editor();
  try{
   e.receiptMode(mode);
   await renderAct(async()=>e.change(field==='JSON'?'provider-config':'provider-option-reasoning_effort',
    field==='JSON'?'{"reasoning_effort":"high"}':'high'));
   assert.equal(e.snapshots.length,0,'The refused write never enters shared state');
   const afterRefusal=e.inspect();
   assert.equal(e.control('provider-option-reasoning_effort').props.value,'high','Refusal releases publication, not valid unsaved input');
   if(field==='JSON')assert.equal(e.control('provider-config').props.value,'{"reasoning_effort":"high"}','Keep the exact valid JSON text');
   assert.equal(e.entries.get('providers').dirty,true);
   await e.setup({managementStatus:{phase:'ready',message:'Unrelated stable rerender'}});
   assert.equal(e.inspect().view.providerEditor,afterRefusal.view.providerEditor,'The unrelated render keeps the same pre-edit shared object');
   assert.equal(e.inspect().revision,afterRefusal.revision);
   assert.equal(e.control('provider-option-reasoning_effort').props.value,'high');
   if(field==='JSON')assert.equal(e.control('provider-config').props.value,'{"reasoning_effort":"high"}');
   assert.equal(e.entries.get('providers').dirty,true,'The unsaved guard survives without new shared intent');
   await e.fresh({providerEditor:{...e.initial,config:'{"reasoning_effort":"low"}'}});
   assert.equal(e.control('provider-option-reasoning_effort').props.value,'low');
   await e.fresh({providerEditor:{...e.initial,id:'two',selectionKey:'two',config:'{"temperature":"0.6"}'}});
   assert.equal(e.control('provider-id').props.value,'two');
   assert.equal(e.control('provider-option-temperature').props.value,'0.6');
   assert.equal(e.calls.filter(call=>call.name==='view.update').length,1,'Definitive refusal does not replay the write');
  }finally{await e.close()}
 });
}

for(const mode of ['reject-refused','throw-refused'])test(`${mode} preserves unfinished private JSON and per-connection keys`,async()=>{
 const e=await editor();
 try{
  const unfinished='{"private-refusal":',key='synthetic-refusal-key';
  await renderAct(async()=>e.change('provider-config',unfinished));
  e.receiptMode(mode);
  await renderAct(async()=>e.change('provider-key',key));
  assert.equal(e.snapshots.length,0,'Malformed JSON and the refused dirty marker never enter shared state');
  assert.equal(e.control('provider-config').props.value,unfinished);
  assert.equal(e.control('provider-key').props.value,key);
  assert.equal(e.entries.get('providers').dirty,true);
  await e.fresh({providerEditor:{...e.initial,source:'/agent/after-refusal',config:'{"temperature":"0.3"}'}});
  assert.equal(e.control('provider-source').props.value,'/agent/after-refusal');
  assert.equal(e.control('provider-config').props.value,unfinished);
  assert.equal(e.control('provider-key').props.value,key);
  await e.fresh({providerEditor:{...e.initial,id:'two',selectionKey:'two'}});
  assert.equal(e.control('provider-id').props.value,'two');
  assert.equal(e.control('provider-config').props.value,'{}');
  assert.equal(e.control('provider-key').props.value,'');
  await e.fresh({providerEditor:{...e.initial}});
  assert.equal(e.control('provider-config').props.value,unfinished);
  assert.equal(e.control('provider-key').props.value,key);
  assert.equal(e.button('providers.save').props.disabled,true);
  assert.equal(e.calls.filter(call=>call.name==='view.update').length,1);
  assert.equal(JSON.stringify(e.calls).includes(unfinished),false);
  assert.equal(JSON.stringify(e.calls).includes(key),false);
 }finally{await e.close()}
});

test('an older rejected refusal cannot settle a newer outstanding local edit',async()=>{
 const e=await editor({deferred:true});
 try{
  e.receiptMode('defer-refused');
  await renderAct(async()=>e.change('provider-option-reasoning_effort','low'));
  assert.equal(e.snapshots.length,0);
  e.receiptMode('normal');
  await renderAct(async()=>e.change('provider-option-reasoning_effort','high'));
  await e.settleNext();
  await e.fresh({providerEditor:{...e.initial,config:'{"reasoning_effort":"low"}'}});
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high','The newer token is still pending');
  await e.settle();
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'low','The newer exact receipt releases the overlay');
  assert.equal(e.calls.filter(call=>call.name==='view.update').length,2);
 }finally{await e.close()}
});

for(const mode of ['reject-unknown','throw-unknown','reject-foreign','throw-foreign','reject-foreign-state','reject-foreign-receipt'])test(`${mode} without a write cannot settle current local intent`,async()=>{
 const e=await editor();
 try{
  e.receiptMode(mode);
  await renderAct(async()=>e.change('provider-option-reasoning_effort','high'));
  assert.equal(e.snapshots.length,0);
  await e.fresh({providerEditor:{...e.initial,config:'{"reasoning_effort":"low"}'}});
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high');
  await e.fresh({providerEditor:{...e.initial,id:'two',selectionKey:'two'}});
  assert.equal(e.control('provider-id').props.value,'one');
  assert.equal(e.calls.filter(call=>call.name==='view.update').length,1);
 }finally{await e.close()}
});

test('a refusal from the previous owner cannot settle a new owner pending edit',async()=>{
 const e=await editor({deferred:true});
 try{
  e.receiptMode('defer-refused');
  await renderAct(async()=>e.change('provider-option-reasoning_effort','low'));
  await e.freshOwner({providerEditor:{...e.initial}},'new-host');
  e.receiptMode('normal');
  await renderAct(async()=>e.change('provider-option-reasoning_effort','high'));
  await e.settleNext();
  await e.fresh({providerEditor:{...e.initial,config:'{"reasoning_effort":"low"}'}});
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high');
  assert.equal(e.calls.filter(call=>call.name==='view.update').length,2);
 }finally{await e.close()}
});

for(const selection of ['same','different'])test(`fresh ${selection}-connection intent received before a deferred refusal is applied at settlement`,async()=>{
 const e=await editor();
 try{
  e.receiptMode('defer-refused');
  await renderAct(async()=>e.change('provider-option-reasoning_effort','high'));
  assert.equal(e.snapshots.length,0);
  await e.fresh({providerEditor:{...e.initial,...(selection==='different'?{id:'two',selectionKey:'two'}:{}),config:'{"reasoning_effort":"low"}',dirty:true}});
  assert.equal(e.control('provider-id').props.value,'one','Keep the pending connection coherent until refusal');
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high');
  await e.settle();
  assert.equal(e.control('provider-id').props.value,selection==='different'?'two':'one');
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'low','A genuinely changed shared view is reconsidered without another publication');
  assert.equal(e.entries.get('providers').dirty,true);
  assert.equal(e.calls.filter(call=>call.name==='view.update').length,1,'Refusal and reconciliation never replay the write');
 }finally{await e.close()}
});

for(const field of ['structured','JSON'])test(`real pending-view ${field} caller preserves valid input across refusal without duplicate optimistic ownership`,async()=>{
 const e=await editor({optimistic:true});
 try{
  const baseline=e.inspect(),text='{"reasoning_effort":"high","custom":"keep exact text"}';
  await renderAct(async()=>e.change(field==='JSON'?'provider-config':'provider-option-reasoning_effort',field==='JSON'?text:'high'));
  assert.equal(e.inspect().revision,baseline.revision,'Optimistic projection is not an authoritative revision');
  assert.equal(e.calls.find(call=>call.name==='view.update').meta.pendingViewToken,false,'The editor already paints its draft; main must not project the same draft again');
  assert.equal(e.inspect().view.providerEditor,baseline.view.providerEditor,'The shared view remains authoritative, not a second optimistic draft');
  assert.equal(e.authoritative().view.providerEditor,baseline.view.providerEditor,'The server did not apply the write');
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high');
  if(field==='JSON')assert.equal(e.control('provider-config').props.value,text,'Local JSON paints before publication settles');
  assert.equal(e.entries.get('providers').dirty,true,'The mounted editor owns its immediate unsaved guard');
  await e.settle();
  assert.equal(e.inspect().view.providerEditor,baseline.view.providerEditor,'Refusal removes the optimistic projection');
  assert.equal(e.inspect().revision,baseline.revision);
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high','Rollback is not an instruction to discard valid input');
  if(field==='JSON')assert.equal(e.control('provider-config').props.value,text);
  assert.equal(e.entries.get('providers').dirty,true);
  await e.setup({managementStatus:{phase:'ready',message:'Stable caller rerender'}});
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high');
  if(field==='JSON')assert.equal(e.control('provider-config').props.value,text);
  assert.equal(e.entries.get('providers').dirty,true);
  await e.fresh({providerEditor:{...e.initial,config:'{"reasoning_effort":"low"}',dirty:true}});
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'low','Genuine later authoritative intent still applies');
  await e.fresh({providerEditor:{...e.initial,id:'two',selectionKey:'two',config:'{"temperature":"0.6"}'}});
  assert.equal(e.control('provider-id').props.value,'two');
  assert.equal(e.control('provider-option-temperature').props.value,'0.6');
  assert.equal(e.calls.filter(call=>call.name==='view.update').length,1);
 }finally{await e.close()}
});

for(const selection of ['same','different'])test(`real pending-view caller applies authoritative ${selection}-connection intent received before refusal`,async()=>{
 const e=await editor({optimistic:true});
 try{
  await renderAct(async()=>e.change('provider-option-reasoning_effort','high'));
  await e.fresh({providerEditor:{...e.initial,...(selection==='different'?{id:'two',selectionKey:'two'}:{}),config:'{"reasoning_effort":"low"}',dirty:true}});
  assert.equal(e.inspect().revision,2);
  assert.equal(e.control('provider-id').props.value,'one','The editor keeps its pending selection coherent until settlement');
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high');
  await e.settle();
  assert.equal(e.control('provider-id').props.value,selection==='different'?'two':'one');
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'low');
  assert.equal(e.entries.get('providers').dirty,true);
  assert.equal(e.calls.filter(call=>call.name==='view.update').length,1);
 }finally{await e.close()}
});

test('real pending-view rollback on unknown transport retains one local patch without replay',async()=>{
 const e=await editor({optimistic:true});
 try{
  e.receiptMode('reject-unknown');
  await renderAct(async()=>e.change('provider-option-reasoning_effort','high'));
  await e.settle();
  await e.fresh({providerEditor:{...e.initial,id:'two',selectionKey:'two',config:'{}'}});
  assert.equal(e.control('provider-id').props.value,'one');
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high');
  assert.equal(e.calls.filter(call=>call.name==='view.update').length,1);
 }finally{await e.close()}
});

for(const field of ['structured','JSON'])test(`an unrelated authoritative revision during ${field} publication does not become a provider correction`,async()=>{
 const e=await editor({optimistic:true});
 try{
  const baseline=e.authoritative().view.providerEditor,text='{"reasoning_effort":"high","custom":"unchanged until real intent"}';
  await renderAct(async()=>e.change(field==='JSON'?'provider-config':'provider-option-reasoning_effort',field==='JSON'?text:'high'));
  await e.fresh({unrelatedProviderNotice:'Catalog status changed'});
  assert.equal(e.inspect().revision,2);
  assert.equal(e.inspect().view.providerEditor,baseline);
  await e.settle();
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high');
  if(field==='JSON')assert.equal(e.control('provider-config').props.value,text);
  assert.equal(e.entries.get('providers').dirty,true);
  assert.equal(e.calls.filter(call=>call.name==='view.update').length,1);
 }finally{await e.close()}
});

test('real caller preserves private malformed JSON and keys with no second optimistic publication',async()=>{
 const e=await editor({optimistic:true});
 try{
  const key='synthetic-caller-key',unfinished='{"private-caller":';
  await renderAct(async()=>e.change('provider-config',unfinished));
  await renderAct(async()=>e.change('provider-key',key));
  await e.settle();
  assert.equal(e.control('provider-config').props.value,unfinished);
  assert.equal(e.control('provider-key').props.value,key);
  assert.equal(e.entries.get('providers').dirty,true);
  await e.fresh({providerEditor:{...e.initial,id:'two',selectionKey:'two'}});
  assert.equal(e.control('provider-key').props.value,'');
  await e.fresh({providerEditor:{...e.initial}});
  assert.equal(e.control('provider-config').props.value,unfinished);
  assert.equal(e.control('provider-key').props.value,key);
  assert.equal(JSON.stringify(e.calls).includes(unfinished),false);
  assert.equal(JSON.stringify(e.calls).includes(key),false);
  assert.equal(e.calls.filter(call=>call.name==='view.update').length,1);
 }finally{await e.close()}
});

test('real pending-view and settings queue keep coalesced provider edits and exact ACK ordering',async()=>{
 const e=await editor({optimistic:true,queued:true});
 try{
  e.receiptMode('accept');
  await renderAct(async()=>e.change('provider-option-reasoning_effort','low'));
  await renderAct(async()=>{
   e.change('provider-option-temperature','0.4');
   e.change('provider-option-reasoning_effort','high');
  });
  const publications=e.calls.filter(call=>call.name==='view.update');
  assert.equal(publications.length,3);
  assert.ok(publications.every(call=>call.meta.pendingViewToken===false));
  assert.ok(publications.every(call=>settingsDraftKey(call.name,call.args,call.meta)===settingsDraftKey(call.name,call.args,{})),'False keeps normal draft coalescing eligibility');
  assert.equal(e.executed.length,1);
  assert.deepEqual(JSON.parse(e.control('provider-config').props.value),{reasoning_effort:'high',temperature:'0.4'});
  await e.settleNext();
  assert.equal(e.executed.length,2,'The two waiting edits coalesce to one actual publication');
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high','Earlier ACK cannot erase the newer cumulative local patch');
  await e.settleNext();
  assert.equal(e.executed.length,2);
  assert.deepEqual(JSON.parse(e.authoritative().view.providerEditor.config),{reasoning_effort:'high',temperature:'0.4'});
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high');
  const stale={...e.initial,config:'{"reasoning_effort":"low"}'};
  await e.echo({providerEditor:stale});
  // This is a new authoritative revision, not a replay, so it can intentionally
  // restore a previously used value after all coalesced calls settle.
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'low');
 }finally{await e.close()}
});

test('workspace configuration boundary forwards the single-owner metadata without changing draft scoping',async()=>{
 const {ConfigurationBoundary}=await server.ssrLoadModule('/src/configuration-scope.jsx');
 const target={kind:'workspace',workspaceId:'fixture-workspace'},key='workspace:fixture-workspace';
 const initial={id:'one',selectionKey:'one',module:'provider-fixture',config:'{}',advanced:true,detailOpen:true,credentialMode:'private'};
 let root;const calls=[];
 const state={revision:10,client:{hostInstanceId:'fixture-host'},view:{
  providerEditor:{id:'global-untouched'},configurationDrafts:{[key]:{providerEditor:initial}}
 },setup:{configurationTarget:target,providers:[],metadata:{
  'provider-fixture':{info:{config_fields:[{id:'reasoning_effort',choices:['low','high'],field_type:'choice'}]}}
 }}};
 const dispatch=(name,args,meta)=>{calls.push({name,args,meta});return Promise.reject(Object.assign(Error('Fixture refusal'),{accepted:false}))};
 try{
  await renderAct(async()=>root=create(React.createElement(ConfigurationBoundary,{state,target,act:dispatch},props=>React.createElement(ProviderSettings,props))));
  const option=()=>root.root.find(node=>node.type==='select'&&node.props.id==='workspace-fixture-workspace-provider-option-reasoning_effort');
  await renderAct(async()=>option().props.onChange({target:{value:'high'}}));
  const publication=calls.find(call=>call.name==='view.update');
  assert.equal(publication.meta.pendingViewToken,false);
  assert.equal(publication.args.patch.providerEditor,undefined);
  assert.equal(JSON.parse(publication.args.patch.configurationDrafts[key].providerEditor.config).reasoning_effort,'high');
  assert.equal(settingsDraftKey(publication.name,publication.args,publication.meta),null,'Workspace remapping retains its existing queue eligibility');
  assert.equal(state.view.providerEditor.id,'global-untouched');
  assert.equal(option().props.value,'high');
 }finally{await renderAct(async()=>root?.unmount())}
});

for(const field of ['structured','JSON','different-field'])test(`an earlier local ACK cannot erase a refused later ${field} draft through the real queue`,async()=>{
 const e=await editor({optimistic:true,queued:true});
 try{
  const text='{"reasoning_effort":"high","custom":"latest refused text"}';
  await renderAct(async()=>e.change(field==='different-field'?'provider-source':'provider-option-reasoning_effort',
   field==='different-field'?'/accepted/source':'low'));
  await renderAct(async()=>e.change(field==='JSON'?'provider-config':'provider-option-reasoning_effort',field==='JSON'?text:'high'));
  assert.equal(e.executed.length,1);
  e.receiptMode('accept');
  await e.settleNext();
  assert.equal(e.executed.length,2);
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high','The later intent stays local while A is acknowledged');
  e.receiptMode('reject-refused');
  await e.settleNext();
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high','A is an earlier local ACK, not new producer intent to discard B');
  if(field==='JSON')assert.equal(e.control('provider-config').props.value,text);
  if(field==='different-field')assert.equal(e.control('provider-source').props.value,'/accepted/source');
  assert.equal(e.entries.get('providers').dirty,true);
  await e.setup({managementStatus:{phase:'ready',message:'Stable after A ACK and B refusal'}});
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high');
  if(field==='JSON')assert.equal(e.control('provider-config').props.value,text);
  assert.equal(e.entries.get('providers').dirty,true);
  await e.fresh({providerEditor:{...e.initial,config:'{"reasoning_effort":"low"}',dirty:true}});
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'low','Fresh external intent is not a permanently blacklisted old value');
  await e.fresh({providerEditor:{...e.initial,id:'two',selectionKey:'two'}});
  assert.equal(e.control('provider-id').props.value,'two');
  assert.equal(e.calls.filter(call=>call.name==='view.update').length,2);
  assert.equal(e.executed.length,2);
 }finally{await e.close()}
});

for(const selection of ['same','different'])test(`new authoritative ${selection}-connection intent after an older local ACK still wins when the latest publication refuses`,async()=>{
 const e=await editor({optimistic:true,queued:true});
 try{
  await renderAct(async()=>e.change('provider-option-reasoning_effort','low'));
  await renderAct(async()=>e.change('provider-option-reasoning_effort','high'));
  e.receiptMode('accept');
  await e.settleNext();
  await e.fresh({providerEditor:{...e.initial,...(selection==='different'?{id:'two',selectionKey:'two'}:{}),config:'{"reasoning_effort":"medium"}',dirty:true}});
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high');
  e.receiptMode('reject-refused');
  await e.settleNext();
  assert.equal(e.control('provider-id').props.value,selection==='different'?'two':'one');
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'medium');
  assert.equal(e.entries.get('providers').dirty,true);
  assert.equal(e.executed.length,2);
 }finally{await e.close()}
});

for(const first of ['reject-refused','reject-unknown','reject-foreign'])test(`real queue ${first} A cannot settle B before B's exact acceptance`,async()=>{
 const e=await editor({optimistic:true,queued:true});
 try{
  await renderAct(async()=>e.change('provider-option-reasoning_effort','low'));
  await renderAct(async()=>e.change('provider-option-reasoning_effort','high'));
  e.receiptMode(first);
  await e.settleNext();
  assert.equal(e.executed.length,2);
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high');
  await e.fresh({providerEditor:{...e.initial,config:'{"reasoning_effort":"medium"}',dirty:true}});
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high');
  e.receiptMode('accept');
  await e.settleNext();
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high');
  assert.equal(JSON.parse(e.authoritative().view.providerEditor.config).reasoning_effort,'high');
  assert.equal(e.entries.get('providers').dirty,true);
  assert.equal(e.executed.length,2);
 }finally{await e.close()}
});

for(const timing of ['accept-stream-first','accept-render-later'])test(`older own ACK with ${timing} ordering cannot erase the latest refused JSON`,async()=>{
 const e=await editor({optimistic:true,queued:true});
 try{
  const text='{"reasoning_effort":"high","custom":"keep latest exact JSON"}';
  await renderAct(async()=>e.change('provider-option-reasoning_effort','low'));
  await renderAct(async()=>e.change('provider-config',text));
  e.receiptMode(timing);
  await e.settleNext();
  if(timing==='accept-stream-first'){
   assert.equal(e.executed.length,1,'The first authoritative stream update precedes its receipt');
   assert.equal(e.inspect().revision,2);
   assert.equal(e.control('provider-config').props.value,text);
   await e.settleNext();
  }else{
   assert.equal(e.inspect().revision,1,'React has not painted the acknowledged canonical revision yet');
   assert.equal(e.authoritative().revision,2);
  }
  assert.equal(e.executed.length,2);
  e.receiptMode('reject-refused');
  await e.settleNext();
  assert.equal(e.control('provider-config').props.value,text);
  await e.paintAuthoritative();
  assert.equal(e.inspect().revision,2);
  assert.equal(e.control('provider-config').props.value,text,'A delayed own-ACK render is consumed, not replayed over refused local input');
  assert.equal(e.entries.get('providers').dirty,true);
  await e.fresh({unrelatedProviderNotice:'Later unrelated revision'});
  assert.equal(e.control('provider-config').props.value,text,'Unrelated revision does not restamp the consumed own editor');
  await e.fresh({providerEditor:{...e.initial,config:'{"reasoning_effort":"low"}',dirty:true}});
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'low');
  assert.equal(e.executed.length,2);
 }finally{await e.close()}
});

test('an unrelated revision after the earlier own ACK does not make it new intent at latest refusal',async()=>{
 const e=await editor({optimistic:true,queued:true});
 try{
  await renderAct(async()=>e.change('provider-option-reasoning_effort','low'));
  await renderAct(async()=>e.change('provider-option-reasoning_effort','high'));
  e.receiptMode('accept');
  await e.settleNext();
  await e.fresh({unrelatedProviderNotice:'New catalog status'});
  assert.equal(e.inspect().revision,3);
  e.receiptMode('reject-refused');
  await e.settleNext();
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high');
  assert.equal(e.entries.get('providers').dirty,true);
  assert.equal(e.executed.length,2);
 }finally{await e.close()}
});

test('first paint of an earlier accepted local editor at a later unrelated revision is not new producer intent',async()=>{
 const e=await editor({optimistic:true,queued:true});
 try{
  const text='{"reasoning_effort":"high","custom":"retained latest refused JSON"}';
  await renderAct(async()=>e.change('provider-option-reasoning_effort','low'));
  await renderAct(async()=>e.change('provider-config',text));
  e.receiptMode('accept-render-later');
  await e.settleNext();
  assert.equal(e.inspect().revision,1);
  assert.equal(e.authoritative().revision,2);
  const accepted=e.authoritative().view.providerEditor;
  await e.fresh({unrelatedProviderNotice:'Global revision advanced before first paint'});
  assert.equal(e.inspect().revision,3);
  assert.equal(e.inspect().view.providerEditor,accepted,'No remote editor action or reconstruction occurred');
  e.receiptMode('reject-refused');
  await e.settleNext();
  assert.equal(e.control('provider-config').props.value,text);
  assert.equal(e.entries.get('providers').dirty,true);
  await e.fresh({providerEditor:{...e.initial,config:'{"reasoning_effort":"medium"}',dirty:true}});
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'medium');
  assert.equal(e.executed.length,2);
 }finally{await e.close()}
});

test('an applied A write with lost acknowledgement remains unknown when B refuses',async()=>{
 const e=await editor({optimistic:true,queued:true});
 try{
  const text='{"reasoning_effort":"high","custom":"keep while A remains unknown"}';
  await renderAct(async()=>e.change('provider-option-reasoning_effort','low'));
  await renderAct(async()=>e.change('provider-config',text));
  e.receiptMode('accept-lost');
  await e.settleNext();
  assert.equal(JSON.parse(e.authoritative().view.providerEditor.config).reasoning_effort,'low','A actually wrote before its response was lost');
  assert.equal(e.executed.length,2);
  e.receiptMode('reject-refused');
  await e.settleNext();
  assert.equal(e.control('provider-config').props.value,text,'A has no exact own receipt, so B refusal cannot manufacture settlement');
  await e.fresh({providerEditor:{...e.initial,id:'two',selectionKey:'two'}});
  assert.equal(e.control('provider-id').props.value,'one','One bounded uncertain patch still protects local intent');
  assert.equal(e.control('provider-config').props.value,text);
  assert.equal(e.entries.get('providers').dirty,true);
  assert.equal(e.executed.length,2,'No unknown publication is replayed');
 }finally{await e.close()}
});

test('a reconstructed equal baseline retains current branch attribution; changed full reads remain uncertain',async()=>{
 const e=await editor({optimistic:true,queued:true});
 try{
  const text='{"reasoning_effort":"high","custom":"retain through resynchronization"}';
  await renderAct(async()=>e.change('provider-option-reasoning_effort','low'));
  await renderAct(async()=>e.change('provider-config',text));
  e.receiptMode('accept');
  await e.settleNext();
  await e.fullSnapshot({unrelatedProviderNotice:'Full baseline, unchanged editor contents'});
  assert.deepEqual(e.inspect().providerEditorRevisions.global,{from:2,to:2},'An equal resynchronized branch is not a new provider action');
  e.receiptMode('reject-refused');
  await e.settleNext();
  assert.equal(e.control('provider-config').props.value,text);
  assert.equal(e.entries.get('providers').dirty,true);
  await e.fullSnapshot({providerEditor:{...e.initial,config:'{"reasoning_effort":"medium"}',dirty:true}});
  assert.equal(e.control('provider-config').props.value,text,'A full snapshot cannot prove an explicit editor intent; conservative mounted preservation is the fallback');
  await e.fresh({providerEditor:{...e.initial,config:'{"reasoning_effort":"low"}',dirty:true}});
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'low','An explicit provider branch delta reestablishes the boundary');
 }finally{await e.close()}
});

test('provider branch revisions are captured on raw accepted deltas before a collapsed render without mutating transport',()=>{
 const tracker=createProviderEditorRevisions();
 const global={id:'global',config:'{}'},workspace={id:'local',config:'{}'};
 const initial={revision:1,client:{hostInstanceId:'host-a'},view:{providerEditor:global,configurationDrafts:{'workspace:one':{providerEditor:workspace}}}};
 tracker.observe(initial);
 const accepted=applyStateDelta(initial,{baseRevision:1,revision:2,changes:[
  {path:['revision'],value:2},{path:['view','providerEditor'],value:{id:'global',config:'{"reasoning_effort":"low"}'}}
 ]});
 tracker.observe(accepted,{delta:{baseRevision:1,revision:2,changes:[{path:['view','providerEditor']}]}});
 const unrelated=applyStateDelta(accepted,{baseRevision:2,revision:3,changes:[{path:['revision'],value:3}]});
 tracker.observe(unrelated,{delta:{baseRevision:2,revision:3,changes:[{path:['revision']}]}});
 const projected=tracker.project(unrelated);
 assert.deepEqual(projected.providerEditorRevisions.global,{from:2,to:2});
 assert.deepEqual(projected.providerEditorRevisions['workspace:one'],{from:1,to:1});
 assert.equal(projected.revision,3,'Global state ordering stays separate');
 assert.equal(projected.view,unrelated.view);
 assert.equal(projected.view.providerEditor,accepted.view.providerEditor);
 assert.equal(Object.hasOwn(unrelated,'providerEditorRevisions'),false,'Raw stream baseline is untouched');
 assert.equal(onlyStateRevisionChanged(accepted,unrelated),true,'Presentation revision-only detection still compares raw state');
 assert.deepEqual(tracker.project(accepted).providerEditorRevisions.global,{from:2,to:2},'UI reprojection does not reobserve or restamp');
 const stale={...initial,revision:0};
 tracker.observe(stale,{delta:{baseRevision:0,revision:0,changes:[]}});
 assert.deepEqual(tracker.project(unrelated).providerEditorRevisions.global,{from:2,to:2});
});

test('provider branch tracking prunes absent workspace targets, separates namespaces and resets on host change',()=>{
 const tracker=createProviderEditorRevisions(),editor={id:'one',config:'{}'};
 const first={revision:10,client:{hostInstanceId:'one'},view:{providerEditor:editor,configurationDrafts:{
  global:{providerEditor:{id:'not-global'}},'workspace:a':{providerEditor:editor},'workspace:__proto__':{providerEditor:editor}
 }}};
 tracker.observe(first);
 assert.deepEqual(tracker.project(first).providerEditorRevisions,{global:{from:10,to:10},'workspace:a':{from:10,to:10},'workspace:__proto__':{from:10,to:10}});
 const removed={...first,revision:11,view:{configurationDrafts:{}}};
 tracker.observe(removed,{delta:{baseRevision:10,revision:11,changes:[{path:['view']}]}});
 assert.deepEqual(tracker.project(removed).providerEditorRevisions??{},{});
 const returned={...first,revision:12};
 tracker.observe(returned,{delta:{baseRevision:11,revision:12,changes:[{path:['view']}]}});
 assert.deepEqual(tracker.project(returned).providerEditorRevisions['workspace:a'],{from:12,to:12},'Reintroduced targets have no visited-target history');
 const other={...first,revision:1,client:{hostInstanceId:'two'}};
 tracker.observe(other);
 assert.deepEqual(tracker.project(other).providerEditorRevisions.global,{from:1,to:1});
 assert.deepEqual(tracker.project(first).providerEditorRevisions??{}, {},'Foreign-owner projection cannot inherit local branch attribution');
 const copy=structuredClone({...other,revision:2});
 tracker.observe(copy);
 assert.deepEqual(tracker.project(copy).providerEditorRevisions.global,{from:1,to:1},'Equal current branch reconstruction preserves its revision without a historical-value lookup');
 const changed=structuredClone({...copy,revision:3});changed.view.providerEditor.id='changed-only-in-full-read';
 tracker.observe(changed);
 assert.equal(tracker.project(changed).providerEditorRevisions.global,undefined,'A changed full read has no delta write boundary');
});

test('ConfigurationBoundary selects matching global/workspace provenance and clears any mismatched selected scalar',async()=>{
 let root,scoped;
 const raw={revision:12,client:{hostInstanceId:'host'},providerEditorRevision:999,view:{providerEditor:{id:'global'},configurationDrafts:{
   'workspace:a':{providerEditor:{id:'a'}},'workspace:b':{providerEditor:{id:'b'}}
  }}};
 const tracker=createProviderEditorRevisions();tracker.observe(raw);
 const state=tracker.project(raw);
 state.providerEditorRevisions['workspace:b']=undefined;
 const render=target=>React.createElement(ConfigurationBoundary,{state,target,act:()=>{}},props=>{scoped=props.state;return null});
 try{
  await renderAct(async()=>root=create(render({kind:'global'})));
  assert.deepEqual(scoped.providerEditorRevision,{from:12,to:12});
  await renderAct(async()=>root.update(render({kind:'workspace',workspaceId:'a'})));
  assert.equal(scoped.view.providerEditor.id,'a');
  assert.deepEqual(scoped.providerEditorRevision,{from:12,to:12});
  await renderAct(async()=>root.update(render({kind:'workspace',workspaceId:'b'})));
  assert.equal(scoped.view.providerEditor.id,'b');
  assert.equal(scoped.providerEditorRevision,undefined,'Never fall back to another target’s provenance');
 }finally{await renderAct(async()=>root?.unmount())}
});

test('main observes authoritative frames before UI projection and preserves raw state plus provenance on every reprojection',async()=>{
 const source=await readFile(new URL('../src/main.jsx',import.meta.url),'utf8');
 assert.match(source,/if\(serverState\.current && next\.client[\s\S]*?return false;\s*observePendingMessageEdits\(next,reportError\);\s*providerEditorRevisions\.current\.observe\(next,\{delta:historyOptions\.providerDelta\}\);/);
 assert.match(source,/serverState\.current=next;/);
 assert.equal((source.match(/providerEditorRevisions\.current\.observe\(/g)||[]).length,1,'Projection paths must not observe again');
 assert.equal((source.match(/latest\.current=providerEditorRevisions\.current\.project\(conversationNavigation\.current\.apply\(/g)||[]).length,4);
 assert.match(source,/stream\.advance\(e\.data\);bindCatalog\(streamState\);acceptState\(streamState,\{providerDelta:e\.data\}\)/);
});

test('missing provider revision conservatively preserves mounted local input rather than using first-paint global revision',async()=>{
 const e=await editor({optimistic:true,queued:true,provenance:false});
 try{
  const text='{"reasoning_effort":"high","custom":"preserve without branch attribution"}';
  await renderAct(async()=>e.change('provider-option-reasoning_effort','low'));
  await renderAct(async()=>e.change('provider-config',text));
  e.receiptMode('accept-render-later');
  await e.settleNext();
  await e.fresh({unrelatedProviderNotice:'A newer global revision is not editor attribution'});
  e.receiptMode('reject-refused');
  await e.settleNext();
  assert.equal(e.control('provider-config').props.value,text);
  assert.equal(e.entries.get('providers').dirty,true);
  assert.equal(e.executed.length,2);
 }finally{await e.close()}
});

test('independent HTTP and SSE chains do not attribute a revision-only stream return as an editor change',()=>{
 const tracker=createProviderEditorRevisions();
 const baseline={revision:1,client:{hostInstanceId:'host'},view:{providerEditor:{id:'one',config:'{}'}}};
 tracker.observe(baseline);
 const event={baseRevision:1,revision:2,changes:[{path:['revision'],value:2},{path:['view','providerEditor','config'],value:'{"reasoning_effort":"low"}'}]};
 const stream=applyStateDelta(baseline,event);
 tracker.observe(stream,{delta:event});
 const http=structuredClone({...stream,revision:3});
 tracker.observe(http);
 assert.notEqual(http.view.providerEditor,stream.view.providerEditor);
 assert.deepEqual(tracker.project(http).providerEditorRevisions.global,{from:2,to:2},'Equal current branch rehydration is not another write');
 const advance={baseRevision:2,revision:4,changes:[{path:['revision'],value:4}]};
 const returned=applyStateDelta(stream,advance);
 tracker.observe(returned,{delta:advance});
 assert.deepEqual(tracker.project(returned).providerEditorRevisions.global,{from:2,to:2},'An independent stream identity is not a fresh provider delta');
 const changedHTTP=structuredClone({...returned,revision:5});changedHTTP.view.providerEditor.config='{"reasoning_effort":"medium"}';
 tracker.observe(changedHTTP);
 assert.equal(tracker.project(changedHTTP).providerEditorRevisions.global,undefined);
 const unrelated={baseRevision:4,revision:6,changes:[{path:['revision'],value:6}]};
 const oldStream=applyStateDelta(returned,unrelated);
 tracker.observe(oldStream,{delta:unrelated});
 assert.equal(tracker.project(oldStream).providerEditorRevisions.global,undefined,'Revision-only deltas cannot promote unknown attribution after a different full read');
 const explicit={baseRevision:6,revision:7,changes:[{path:['revision'],value:7},{path:['view','providerEditor','config'],value:'{"reasoning_effort":"high"}'}]};
 const fresh=applyStateDelta(oldStream,explicit);
 tracker.observe(fresh,{delta:explicit});
 assert.deepEqual(tracker.project(fresh).providerEditorRevisions.global,{from:7,to:7});
 assert.equal(Object.hasOwn(stream,'providerEditorRevisions'),false);
});

test('a coalesced provider delta exposes its change lower bound, not a fabricated exact write revision',()=>{
 const tracker=createProviderEditorRevisions(),initial={revision:1,client:{hostInstanceId:'host'},view:{providerEditor:{id:'one',config:'{}'}}};
 tracker.observe(initial);
 const event={baseRevision:1,revision:4,changes:[{path:['revision'],value:4},{path:['view','providerEditor','config'],value:'{"reasoning_effort":"low"}'}]};
 const next=applyStateDelta(initial,event);
 tracker.observe(next,{delta:event});
 assert.deepEqual(tracker.project(next).providerEditorRevisions.global,{from:2,to:4},'Actual provider change occurred in (1,4], not necessarily at4');
 assert.equal(tracker.project(next).revision,4,'Whole-state causal ordering is unchanged');
});

test('an authoritative C observed after known A tightens a coalesced delta beyond the own ACK',async()=>{
 const e=await editor({optimistic:true,queued:true});
 try{
  const baseline=e.authoritative(),text='{"reasoning_effort":"high","custom":"keep across ambiguous coalesced change"}';
  await renderAct(async()=>e.change('provider-option-reasoning_effort','low'));
  await renderAct(async()=>e.change('provider-config',text));
  e.receiptMode('accept');await e.settleNext();
  assert.equal(e.inspect().revision,2);
  await e.wireDelta(baseline,{baseRevision:1,revision:3,changes:[
   {path:['revision'],value:3},{path:['view','providerEditor','config'],value:'{"reasoning_effort":"medium"}'},{path:['view','providerEditor','dirty'],value:true}
  ]});
  assert.deepEqual(e.inspect().providerEditorRevisions.global,{from:3,to:3},'A was already observed at2, so different C is demonstrably newer despite delta base1');
  e.receiptMode('reject-refused');await e.settleNext();
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'medium','Known fresh producer C must not be ignored as ambiguous with A');
  assert.equal(e.entries.get('providers').dirty,true);
  await e.setup({managementStatus:{phase:'ready'}});
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'medium');
  await e.fresh({providerEditor:{...e.initial,config:'{"reasoning_effort":"low"}',dirty:true}});
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'low','A later unambiguous changed branch still applies');
  assert.equal(e.executed.length,2);
 }finally{await e.close()}
});

for(const workspace of [false,true])test(`${workspace?'workspace':'global'} optimistic Settings Back copy cannot borrow raw editor attribution or erase a refused local draft`,async()=>{
 const target=workspace?{kind:'workspace',workspaceId:'back-fixture'}:{kind:'global'};
 const key=workspace?'workspace:back-fixture':'global',prefix=workspace?'workspace-back-fixture-':'';
 const initial={id:'one',selectionKey:'one',module:'provider-fixture',config:'{}',advanced:true,detailOpen:true,dirty:false,credentialMode:'private'};
 const tracker=createProviderEditorRevisions(),pending=createPendingView(),entries=new Map(),calls=[];
 const registry={register:(id,entry)=>entries.set(id,entry),remove:id=>entries.delete(id)};
 let raw={revision:1,client:{hostInstanceId:'fixture-host'},view:workspace?{configurationDrafts:{[key]:{providerEditor:initial}}}:{providerEditor:initial},
  setup:{configurationTarget:target,providers:[],metadata:{'provider-fixture':{info:{config_fields:[{id:'reasoning_effort',choices:['low','high'],field_type:'choice'}]}}}}};
 tracker.observe(raw);
 let root,paint,scoped;
 function Harness(){
  const [state,setState]=useState(tracker.project(raw));paint=()=>setState(pending.apply(tracker.project(raw)));
  const dispatch=(name,args,meta)=>{calls.push({name,args,meta});return Promise.reject(Object.assign(Error('Fixture local publication refused'),{accepted:false}))};
  return React.createElement(SettingsDraftProvider,{value:registry},React.createElement(ConfigurationBoundary,{state,target,act:dispatch},props=>{
   scoped=props.state;return React.createElement(ProviderSettings,props);
  }));
 }
 const control=id=>root.root.find(node=>typeof node.type==='string'&&node.props.id===prefix+id);
 try{
  await renderAct(async()=>root=create(React.createElement(Harness)));
  await renderAct(async()=>control('provider-option-reasoning_effort').props.onChange({target:{value:'high'}}));
  assert.equal(control('provider-option-reasoning_effort').props.value,'high');
  assert.equal(entries.get('providers').dirty,true);
  // Exact settings-layout.jsx Back publication shape: a whole shared editor
  // copy with only navigation changed. It uses normal caller optimism.
  const copied={...initial,detailOpen:false,advanced:false};
  const patch=workspace?{configurationDrafts:{[key]:{providerEditor:copied}}}:{providerEditor:copied};
  const token=pending.add(patch);
  await renderAct(async()=>paint());
  assert.equal(scoped.providerEditorRevision,undefined,'Raw attribution is invalid once pendingView replaces the branch identity');
  assert.equal(control('provider-option-reasoning_effort').props.value,'high','Navigation is not a content-discard instruction');
  assert.equal(entries.get('providers').dirty,true);
  assert.equal(root.root.findAll(node=>node.type==='textarea'&&node.props.id===prefix+'provider-config').length,0,'Optimistic Back navigation still applies immediately');
  pending.settle(token);
  await renderAct(async()=>paint());
  assert.equal(control('provider-option-reasoning_effort').props.value,'high');
  assert.equal(entries.get('providers').dirty,true);
  const path=workspace?['view','configurationDrafts',key,'providerEditor']:['view','providerEditor'];
  const back={baseRevision:1,revision:2,changes:[{path:['revision'],value:2},{path,value:copied}]};
  raw=applyStateDelta(raw,back);tracker.observe(raw,{delta:back});
  await renderAct(async()=>paint());
  assert.equal(control('provider-option-reasoning_effort').props.value,'high','Authoritative navigation-only copy is still not fresh content intent');
  assert.equal(root.root.findAll(node=>node.type==='textarea'&&node.props.id===prefix+'provider-config').length,0);
  assert.equal(entries.get('providers').dirty,true);
  const external={baseRevision:2,revision:3,changes:[{path:['revision'],value:3},{path:[...path,'config'],value:'{"reasoning_effort":"low"}'},{path:[...path,'dirty'],value:true}]};
  raw=applyStateDelta(raw,external);tracker.observe(raw,{delta:external});
  await renderAct(async()=>paint());
  assert.equal(control('provider-option-reasoning_effort').props.value,'low','A provably newer content delta remains allowed after Back');
  assert.equal(calls.filter(call=>call.name==='view.update').length,1,'No projection or rollback republishes content');
 }finally{await renderAct(async()=>root?.unmount())}
});

test('without an intermediate raw observation a coalesced delta retains its genuinely wide interval',()=>{
 const tracker=createProviderEditorRevisions(),initial={revision:1,client:{hostInstanceId:'host'},view:{providerEditor:{id:'one',config:'{}'}}};
 tracker.observe(initial);
 const event={baseRevision:1,revision:3,changes:[{path:['revision'],value:3},{path:['view','providerEditor','config'],value:'{"reasoning_effort":"medium"}'}]};
 const next=applyStateDelta(initial,event);
 tracker.observe(next,{delta:event});
 assert.deepEqual(tracker.project(next).providerEditorRevisions.global,{from:2,to:3},'No unobserved A@2 boundary is fabricated to tighten this interval');
});

test('navigation-only delta from an independent stream cannot attribute inherited old content as a fresh producer edit',async()=>{
 const e=await editor({optimistic:true,queued:true});
 try{
  const text='{"reasoning_effort":"high","custom":"keep through old-chain Back"}';
  await renderAct(async()=>e.change('provider-option-reasoning_effort','low'));
  await renderAct(async()=>e.change('provider-config',text));
  e.receiptMode('accept');await e.settleNext();
  const stream=e.authoritative();
  await e.fullSnapshot({providerEditor:{...stream.view.providerEditor,config:'{"reasoning_effort":"medium"}'}});
  await e.wireDelta(stream,{baseRevision:2,revision:4,changes:[
   {path:['revision'],value:4},{path:['view','providerEditor','advanced'],value:false},{path:['view','providerEditor','detailOpen'],value:false}
  ]});
  assert.equal(e.inspect().providerEditorRevisions.global,undefined,'Back did not update provider content in its own chain');
  e.receiptMode('reject-refused');await e.settleNext();
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high');
  assert.equal(e.entries.get('providers').dirty,true);
  assert.equal(e.root.root.findAll(node=>node.type==='textarea'&&node.props.id==='provider-config').length,0,'Navigation applies even while inherited content remains unattributed');
  await e.fresh({providerEditor:{...e.initial,config:'{"reasoning_effort":"medium"}',dirty:true}});
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'medium');
  assert.equal(e.executed.length,2);
 }finally{await e.close()}
});

test('an older own ACK echo still admits navigation without replaying its content',async()=>{
 const e=await editor({optimistic:true,queued:true});
 try{
  await renderAct(async()=>e.change('provider-option-reasoning_effort','low'));
  await renderAct(async()=>e.change('provider-option-reasoning_effort','high'));
  e.receiptMode('accept');await e.settleNext();
  e.receiptMode('reject-refused');await e.settleNext();
  const owned=e.authoritative().view.providerEditor;
  const tracker=createProviderEditorRevisions();tracker.observe(e.authoritative());
  // The targeted helper/caller test above proves invalidation. This companion
  // fixes the no-pending own-ACK guard that previously returned before nav.
  await e.fresh({providerEditor:{...owned,advanced:false,detailOpen:false}});
  assert.equal(e.root.root.findAll(node=>node.type==='textarea'&&node.props.id==='provider-config').length,0);
  assert.equal(e.control('provider-option-reasoning_effort').props.value,'high');
  assert.equal(e.entries.get('providers').dirty,true);
 }finally{await e.close()}
});

test('a waiting toggle keeps its navigation field across the delayed echo of an earlier own write',async()=>{
 // Actual queue, three toggles of Provider & access: A opens, B closes while A
 // is outstanding, the host's state for A arrives, C toggles what is displayed.
 for(const [order,expectedWrites] of [['accept-stream-first',[true,true]],['accept',[true,false,true]]]){
  const e=await editor({optimistic:true,queued:true});
  const access=()=>e.root.root.find(node=>node.type==='details'&&node.props.className==='a-provider-access');
  const toggle=()=>renderAct(async()=>access().findByType('summary').props.onClick({preventDefault(){}}));
  const writes=()=>e.executed.map(call=>call.args.patch.providerEditor.accessOpen);
  const advancedShown=()=>e.root.root.findAll(node=>node.type==='textarea'&&node.props.id==='provider-config').length===1;
  try{
   assert.equal(access().props.open,false,order);
   await toggle();assert.equal(access().props.open,true,order+': A is painted');
   await toggle();assert.equal(access().props.open,false,order+': B is painted');
   assert.deepEqual(writes(),[true],order+': B waits behind the outstanding A');
   e.receiptMode(order);await e.settleNext();
   assert.equal(e.authoritative().view.providerEditor.accessOpen,true,order+': the host holds A');
   assert.equal(access().props.open,false,order+': the echo of A cannot reopen what the waiting B closed');
   // Another producer's change to a navigation field that B did not touch
   // still applies, together with the host's older value of the one B owns.
   assert.equal(advancedShown(),true);
   await e.fresh({providerEditor:{...e.authoritative().view.providerEditor,advanced:false}});
   assert.equal(advancedShown(),false,order+': untouched shared navigation still applies');
   assert.equal(access().props.open,false,order+': the owned field stays with the waiting patch');
   await toggle();assert.equal(access().props.open,true,order+': C toggles the displayed state');
   for(let step=0;step<4;step++)await e.settleNext();
   assert.deepEqual(writes(),expectedWrites,order+': the write after C carries the displayed value');
   assert.equal(e.authoritative().view.providerEditor.accessOpen,true,order+': the host ends with C');
   assert.equal(e.authoritative().view.providerEditor.advanced,false,order);
   assert.equal(access().props.open,true,order+': the editor ends with C');
   // After settlement the shared view owns navigation again.
   await e.fresh({providerEditor:{...e.authoritative().view.providerEditor,accessOpen:false}});
   assert.equal(access().props.open,false,order+': navigation follows the shared view after settlement');
  }finally{await e.close()}
 }
});

test('the editor takes a close made by the page, and no later event undoes the click that follows',async()=>{
 // Actual queue. A opens Provider & access. The page then closes the element
 // (a Settings root visit) while A is outstanding; the browser reports that
 // with a toggle event, B. C is the next click.
 for(const order of ['accept-stream-first','accept']){
  const e=await editor({optimistic:true,queued:true});
  const access=()=>e.root.root.find(node=>node.type==='details'&&node.props.className==='a-provider-access');
  const click=()=>renderAct(async()=>access().findByType('summary').props.onClick({preventDefault(){}}));
  // The browser fires toggle after every change of the element, whoever made it.
  const toggled=(open,target)=>renderAct(async()=>{const element={open};access().props.onToggle?.({target:target||element,currentTarget:element})});
  const writes=()=>e.executed.map(call=>call.args.patch.providerEditor.accessOpen);
  try{
   assert.equal(access().props.open,false,order);
   await click();assert.equal(access().props.open,true,order+': A is painted');
   let sent=e.calls.length;
   await toggled(true);
   assert.equal(e.calls.length,sent,order+': the toggle after the editor\'s own repaint publishes nothing');
   await toggled(false);
   assert.equal(access().props.open,false,order+': B, the editor takes the page\'s close');
   assert.deepEqual(writes(),[true],order+': B waits behind the outstanding A');
   await click();assert.equal(access().props.open,true,order+': C, one click opens what the page closed');
   sent=e.calls.length;
   await toggled(true);
   assert.equal(e.calls.length,sent,order+': the toggle after the repaint of C publishes nothing');
   e.receiptMode(order);await e.settleNext();
   assert.equal(e.authoritative().view.providerEditor.accessOpen,true,order+': the host holds A');
   assert.equal(access().props.open,true,order+': the delayed echo of A leaves C in place');
   for(let step=0;step<4;step++)await e.settleNext();
   assert.equal(writes().at(-1),true,order+': the last write carries C');
   assert.equal(e.authoritative().view.providerEditor.accessOpen,true,order+': the host ends with C');
   assert.equal(access().props.open,true,order+': the editor ends with C');
   // A toggle that belongs to a disclosure inside the section is not its own.
   sent=e.calls.length;
   await toggled(false,{open:false});
   assert.equal(access().props.open,true,order+': a nested toggle is ignored');
   assert.equal(e.calls.length,sent,order);
   // A later close by the page is taken again, and one click reopens.
   await toggled(false);assert.equal(access().props.open,false,order+': a later close by the page is taken');
   await click();assert.equal(access().props.open,true,order+': and one click opens it');
  }finally{await e.close()}
 }
});

test('UI projection strips incoming attribution fields instead of trusting wire-supplied metadata',()=>{
 const tracker=createProviderEditorRevisions();
 const empty={revision:1,client:{hostInstanceId:'host'},view:{},providerEditorRevisions:{global:{from:999,to:999}},providerEditorRevision:{from:999,to:999}};
 tracker.observe(empty);
 const noEditor=tracker.project(empty);
 assert.equal(Object.hasOwn(noEditor,'providerEditorRevisions'),false);
 assert.equal(Object.hasOwn(noEditor,'providerEditorRevision'),false);
 assert.equal(empty.providerEditorRevisions.global.from,999,'Raw input is not mutated');
 const actual={...empty,revision:2,view:{providerEditor:{id:'one',config:'{}'}}};
 const event={baseRevision:1,revision:2,changes:[{path:['view','providerEditor']}]};
 tracker.observe(actual,{delta:event});
 const projected=tracker.project(actual);
 assert.deepEqual(projected.providerEditorRevisions.global,{from:2,to:2});
 assert.equal(Object.hasOwn(projected,'providerEditorRevision'),false);
 assert.notEqual(projected.providerEditorRevisions,actual.providerEditorRevisions);
});
