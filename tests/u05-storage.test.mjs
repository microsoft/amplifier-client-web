import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {transcriptFileArgs} from '../src/history-import.js';

// Finite client fixtures: every action is recorded; no host or filesystem
// mutation is available to this producer.
const vite=await createServer({configFile:false,cacheDir:'output/.vite-u05-unit',server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {StorageCleanupSettings}=await vite.ssrLoadModule('/src/storage-cleanup-settings.jsx');
const {WorkspaceCleanup,StorageSettings}=await vite.ssrLoadModule('/src/storage-settings.jsx');
const {ChatDelete}=await vite.ssrLoadModule('/src/chat-delete.jsx');
const {InstallationRepair}=await vite.ssrLoadModule('/src/installation-repair.jsx');
const {SavedTestStorage}=await vite.ssrLoadModule('/src/saved-test-storage.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>vite.close());
const text=node=>typeof node==='string'?node:(node?.children||[]).map(text).join('');
const policy={revision:4,enabled:false,keepDays:14,maxUnusedBytes:0,workspaceArchiveKeepDays:null,operationOutputKeepDays:null};
const report={policy,scope:'Synthetic policy only'};
const refused={accepted:false,status:403,error:'U05 fixture refuses effects'};
const review={token:'workspace-review-A',path:'/fixture/project',managed:true,description:'Synthetic review',inventory:{fileBytes:2048,fileCount:3},chatCount:2};
const preview={policy,unusedFileBytes:4096,selectedFileBytes:2048,protectedFileBytes:1024,protectedMeasurementComplete:false,complete:false,measurementNote:'Synthetic lower bound',rows:[{kind:'cache',id:'old',label:'Old copy',fileBytes:2048,reason:'eligible'}],protectedCount:1,protected:[{kind:'runtime',id:'live',label:'Live copy',reason:'active worker'}]};
function storage(){
 const data=new Map();
 globalThis.sessionStorage={getItem:key=>data.get(key)||null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};
 return data;
}
async function mount(Component,props){
 let tree;await act(async()=>{tree=create(React.createElement(Component,props))});
 return {
  tree,
  button:label=>tree.root.findAllByType('button').find(node=>text(node)===label),
  field:label=>{const node=tree.root.findAllByType('label').find(node=>text(node).trimStart().startsWith(label));assert.ok(node,`field ${label}`);return node.findByType('input')},
  click:async label=>{const node=tree.root.findAllByType('button').find(node=>text(node)===label);assert.ok(node,label);assert.ok(!node.props.disabled,`${label} enabled`);await act(async()=>node.props.onClick())},
  close:()=>act(async()=>tree.unmount()),
  content:()=>text(tree.toJSON()),
 };
}
async function typeWorkspaceConfirmation(h,value){
 const input=h.tree.root.findAllByType('input').find(node=>node.props.type==='text');
 assert.ok(input,'workspace cleanup uses typed folder confirmation');
 await act(async()=>input.props.onChange({target:{value}}));
}

test('U05-P01 Clean up now runs against the saved revision without a preview gate',async()=>{
 storage();const calls=[];
 const h=await mount(StorageCleanupSettings,{act:async(action,args,options)=>{calls.push({action,args,options});return action==='storage.cleanup.read'?{accepted:true,result:report}:{accepted:true,result:{status:'completed',removedFileBytes:256}}}});
 try{
  await h.click('Clean up now');
  assert.deepEqual(calls.map(call=>call.action),['storage.cleanup.read','storage.cleanup.run']);
  assert.deepEqual(calls.at(-1).args,{expectedRevision:4});
  assert.ok(calls.at(-1).options.id);
  assert.match(h.content(),/Cleanup finished\. Removed 256 B of unused file content\./);
 }finally{await h.close()}
});

test('U05-P02 optional inspection does not disable Clean up now for an empty or stale preview',async()=>{
 for(const result of [
  {...preview,complete:true,protectedMeasurementComplete:true,selectedFileBytes:0},
  {...preview,policy:{...policy,revision:3}},
 ]){
  storage();const calls=[];
  const h=await mount(StorageCleanupSettings,{act:async(action,args)=>{calls.push({action,args});return {accepted:true,result:action==='storage.cleanup.read'?report:result}}});
  try{
   assert.equal(h.button('Clean up now').props.disabled,false);
   await h.click('Review unused copies');
   assert.equal(calls.at(-1).action,'storage.cleanup.preview');
   assert.equal(h.button('Clean up now').props.disabled,false,'preview completeness and revision never gate cleanup');
  }finally{await h.close()}
 }
});

test('U05-P03 unknown cleanup request preserves exact ID and args across remount/readback',async()=>{
 const saved=storage(),calls=[];let check=false;
 const dispatch=async(action,args,options)=>{
  calls.push({action,args,options});
  if(action==='storage.cleanup.read')return {accepted:true,result:report};
  return check?{accepted:true,result:{status:'completed',removedFileBytes:128}}:{unconfirmed:true,status:503,error:'Synthetic acknowledgement unknown'};
 };
 let h=await mount(StorageCleanupSettings,{act:dispatch});
 try{
  await h.click('Clean up now');
  const intent=JSON.parse(saved.get('amplifier-storage-cleanup-pending'));
  assert.equal(intent.action,'storage.cleanup.run');
  assert.deepEqual(intent.args,{expectedRevision:4});
  assert.equal(h.button('Review unused copies').props.disabled,true);
  await h.close();h=await mount(StorageCleanupSettings,{act:dispatch});
  assert.equal(calls.filter(c=>c.action==='storage.cleanup.run').length,1,'mount only reads');
  check=true;await h.click('Check the same request');
  const effects=calls.filter(c=>c.action==='storage.cleanup.run');
  assert.equal(effects.length,2);
  assert.deepEqual(effects[0],effects[1],'explicit check binds exact original request, not a fresh effect');
  assert.equal(saved.has('amplifier-storage-cleanup-pending'),false);
 }finally{await h.close()}
});

test('U05-P04 unavailable browser recovery storage refuses cleanup submission',async()=>{
 storage();const calls=[];
 const h=await mount(StorageCleanupSettings,{act:async action=>{calls.push(action);return {accepted:true,result:report}}});
 try{
  globalThis.sessionStorage.setItem=()=>{throw Error('not available')};
  await h.click('Clean up now');
  assert.deepEqual(calls,['storage.cleanup.read']);
  assert.match(h.content(),/Nothing was submitted/);
 }finally{await h.close()}
});

for(const [id,variant] of [
 ['U05-C01',preview],
 ['U05-C02',{...preview,complete:true,protectedMeasurementComplete:true,selectedFileBytes:0}],
 ['U05-C03',{...preview,policy:{...policy,revision:3}}],
]){
 test(`${id} optional preview does not gate direct cleanup`,async()=>{
  storage();const calls=[];
  const h=await mount(StorageCleanupSettings,{act:async(action,args)=>{calls.push({action,args});return {accepted:true,result:action==='storage.cleanup.read'?report:action==='storage.cleanup.preview'?variant:{status:'completed',removedFileBytes:128}}}});
  try{
   assert.equal(h.button('Clean up now').props.disabled,false);
   await h.click('Review unused copies');
   assert.equal(h.button('Clean up now').props.disabled,false);
   if(variant.protected?.length)assert.match(h.content(),/Live copy: active worker/);
   if(!variant.complete)assert.match(h.content(),/This check was limited/);
   await h.click('Clean up now');
   assert.deepEqual(calls.map(c=>c.action),['storage.cleanup.read','storage.cleanup.preview','storage.cleanup.run']);
   assert.deepEqual(calls.at(-1).args,{expectedRevision:4});
  }finally{await h.close()}
 });
}

test('U05-C04 unsaved retention edits do not gate cleanup and use the saved revision',async()=>{
 storage();const calls=[];
 const h=await mount(StorageCleanupSettings,{act:async(action,args)=>{calls.push({action,args});return {accepted:true,result:action==='storage.cleanup.read'?{...report,lastCleanup:{status:'partial',removedFileBytes:512}}:{status:'completed',removedFileBytes:256}}}});
 try{
  await act(async()=>h.field('Automatic storage cleanup').props.onChange({target:{checked:true}}));
  assert.match(h.content(),/Cleanup was partial\. The receipt reports 512 B removed from unused file content\./);
  assert.equal(h.button('Clean up now').props.disabled,false);
  await h.click('Clean up now');
  assert.deepEqual(calls.at(-1),{action:'storage.cleanup.run',args:{expectedRevision:4}});
  assert.match(h.content(),/Cleanup finished\. Removed 256 B of unused file content/);
 }finally{await h.close()}
});

for(const [kind,workspace] of [
 ['managed',review],
 ['external',{...review,path:'/fixture/project/A',managed:false}],
]){
 const folderName=workspace.path.split(/[\\/]+/).filter(Boolean).at(-1);
 for(const [confirmationKind,value] of [['folder-name',folderName],['full-path',workspace.path]]){
  test(`U05-W01 ${kind} workspace accepts exact ${confirmationKind} only and carries the reviewed identity`,async()=>{
   const calls=[];
   const h=await mount(WorkspaceCleanup,{id:'workspace-A',act:async(action,args)=>{calls.push({action,args});return action.endsWith('Preview')?{accepted:true,result:workspace}:refused}});
   try{
    await h.click('Review workspace file cleanup');
    const input=()=>h.field(`Type ${folderName} to confirm, or paste the full folder path`);
    assert.equal(input().props.type,'text');
    for(const wrong of [`${folderName}-wrong`,`${folderName}/extra`,` ${folderName}`,`${workspace.path}/`]){
     await act(async()=>input().props.onChange({target:{value:wrong}}));
     assert.equal(h.button('Permanently delete workspace files').props.disabled,true,`${kind}: rejected ${wrong}`);
    }
    await act(async()=>input().props.onChange({target:{value}}));
    await h.click('Permanently delete workspace files');
    assert.deepEqual(calls.at(-1),{action:'workspace.deleteFiles',args:{id:'workspace-A',confirmationToken:workspace.token,confirmationPath:workspace.path}});
    assert.ok(!h.button('Permanently delete workspace files'),'explicit refusal invalidates the reviewed token');
   }finally{await h.close()}
  });
 }
}

test('U05-W02 same-tick workspace confirmation gestures cannot duplicate submission',async()=>{
 const finishes=[];let count=0;
 const h=await mount(WorkspaceCleanup,{id:'workspace-A',act:async action=>action.endsWith('Preview')?{accepted:true,result:review}:new Promise(resolve=>{count++;finishes.push(resolve)})});
 try{
  await h.click('Review workspace file cleanup');
  await typeWorkspaceConfirmation(h,'project');
  const gesture=h.button('Permanently delete workspace files').props.onClick;
  await act(async()=>{void gesture();void gesture()});
  assert.equal(count,1);
 }finally{await act(async()=>finishes.forEach(finish=>finish(refused)));await h.close()}
});

test('U05-W03 failed workspace re-review cannot leave the previous confirmation actionable',async()=>{
 let reads=0;
 const h=await mount(WorkspaceCleanup,{id:'workspace-A',act:async()=>++reads===1?{accepted:true,result:review}:refused});
 try{
  await h.click('Review workspace file cleanup');
  await typeWorkspaceConfirmation(h,'project');
  await h.click('Review workspace file cleanup');
  assert.ok(!h.button('Permanently delete workspace files'));
  assert.match(h.content(),/fixture refuses effects/);
 }finally{await h.close()}
});

test('U05-W04 interrupted workspace cleanup reports exact residual path, never completed deletion',async()=>{
 const h=await mount(WorkspaceCleanup,{id:'workspace-A',act:async action=>({accepted:true,result:action.endsWith('Preview')?review:{status:'interrupted',message:'Synthetic interruption; inspect retained folder',cleanupPath:'/fixture/residual'}})});
 try{
  await h.click('Review workspace file cleanup');
  await typeWorkspaceConfirmation(h,'project');
  await h.click('Permanently delete workspace files');
  assert.match(h.content(),/Synthetic interruption/);assert.match(h.content(),/\/fixture\/residual/);
  assert.doesNotMatch(h.content(),/Workspace files deleted/);assert.ok(!h.button('Permanently delete workspace files'));
 }finally{await h.close()}
});

test('U05-W05 unknown workspace acknowledgement fences this mounted review without pretending durable settlement',async()=>{
 const calls=[];
 const h=await mount(WorkspaceCleanup,{id:'workspace-A',act:async(action,args)=>{
  calls.push({action,args});
  if(action.endsWith('Preview'))return {accepted:true,result:review};
  throw Object.assign(Error('Synthetic acknowledgement loss'),{unconfirmed:true,status:409});
 }});
 try{
  await h.click('Review workspace file cleanup');
  await typeWorkspaceConfirmation(h,'project');
  await h.click('Permanently delete workspace files');
  assert.match(h.content(),/outcome is unknown/);
  assert.equal(h.button('Permanently delete workspace files').props.disabled,true);
  assert.equal(h.button('Review workspace file cleanup').props.disabled,true);
  assert.equal(calls.length,2);
  assert.match(h.content(),/\/fixture\/project/,'original reviewed folder remains visible');
 }finally{await h.close()}
});

test('U05-W06 follow-up state refusal cannot be mistaken for workspace deletion refusal',async()=>{
 const h=await mount(WorkspaceCleanup,{id:'workspace-A',act:async action=>{
  if(action.endsWith('Preview'))return {accepted:true,result:review};
  throw Object.assign(Error('Synthetic following state read refused'),{requestPath:'/api/state',status:403,accepted:false});
 }});
 try{
  await h.click('Review workspace file cleanup');
  await typeWorkspaceConfirmation(h,'project');
  await h.click('Permanently delete workspace files');
  assert.equal(h.button('Permanently delete workspace files')?.props.disabled,true);
  assert.equal(h.button('Review workspace file cleanup').props.disabled,true);
  assert.match(h.content(),/outcome is unknown/);
 }finally{await h.close()}
});

test('U05-BK01 older backup duplicate confirmation is single-flight and refusal requires fresh preview',async()=>{
 storage();const calls=[],finishes=[];
 const h=await mount(StorageSettings,{act:async(action,args)=>{
  calls.push({action,args});
  if(action==='storage.inspect')return {accepted:true,result:{label:args.category?'Backups':'Storage',bytes:2000,rows:args.category?[{id:'old',label:'Older backup',backupId:'older',bytes:1000},{id:'new',label:'Newest backup',backupId:'newest',protected:true,bytes:1000}]:[{id:'backups',label:'Backups',bytes:2000}]}};
  if(action==='storage.backupDeletePreview')return {accepted:true,result:{token:'backup-token',path:'/fixture/older',description:'Synthetic backup',inventory:{fileBytes:1000,fileCount:1}}};
  if(action==='storage.backupDelete')return new Promise(resolve=>finishes.push(resolve));
  return refused;
 }});
 try{
  const category=h.tree.root.findAllByType('button').find(node=>text(node).startsWith('Backups'));
  await act(async()=>category.props.onClick());
  const cleanup=h.tree.root.findAllByType('button').filter(node=>text(node).startsWith('Review cleanup'));
  assert.equal(cleanup.length,1,'newest backup has no cleanup action');
  await act(async()=>cleanup[0].props.onClick());
  await h.click('Review backup contents');
  const gesture=h.button('Permanently delete backup').props.onClick;
  await act(async()=>{void gesture();void gesture()});
  assert.deepEqual(calls.filter(c=>c.action==='storage.backupDelete'),[{action:'storage.backupDelete',args:{id:'older',confirmationToken:'backup-token'}}]);
  await act(async()=>finishes[0](refused));
  assert.ok(!h.button('Permanently delete backup'));
  assert.ok(h.button('Review backup contents'));
 }finally{await act(async()=>finishes.forEach(finish=>finish(refused)));await h.close()}
});

test('U05-P05 a 409 refreshes saved policy while preserving edits for discard',async()=>{
 storage();let reads=0;const calls=[];
 const h=await mount(StorageCleanupSettings,{act:async(action,args)=>{calls.push({action,args});if(action==='storage.cleanup.read')return {accepted:true,result:{policy:{...policy,revision:++reads===1?4:5}}};return {accepted:false,status:409,error:'Synthetic revision conflict'}}});
 try{
  await act(async()=>h.field('Automatic storage cleanup').props.onChange({target:{checked:true}}));
  await h.click('Save');
  assert.deepEqual(calls.map(call=>call.action),['storage.cleanup.read','storage.cleanup.save','storage.cleanup.read']);
  assert.equal(h.button('Save').props.disabled,true,'edits remain visible but cannot overwrite a newer revision');
  assert.match(h.content(),/Settings changed elsewhere/);
  assert.equal(h.field('Automatic storage cleanup').props.checked,true);
  await h.click('Discard');
  assert.equal(h.field('Automatic storage cleanup').props.checked,false,'discard uses the latest saved policy');
  assert.equal(h.button('Save'),undefined);
 }finally{await h.close()}
});

test('U05-P06 malformed 409 acknowledgement retains pending identity rather than treating status as refusal',async()=>{
 const saved=storage();
 const h=await mount(StorageCleanupSettings,{act:async action=>{
  if(action==='storage.cleanup.read')return {accepted:true,result:report};
  throw Object.assign(Error('Synthetic unreadable acknowledgement'),{status:409,unconfirmed:true});
 }});
 try{
  await h.click('Clean up now');
  assert.ok(saved.has('amplifier-storage-cleanup-pending'));
  assert.ok(h.button('Check the same request'));
  assert.equal(h.button('Review unused copies').props.disabled,true);
 }finally{await h.close()}
});

test('U05-P07 two same-render cleanup gestures share one in-flight request',async()=>{
 storage();const finishes=[],calls=[];
 const h=await mount(StorageCleanupSettings,{act:async(action,args,options)=>{
  if(action==='storage.cleanup.read')return {accepted:true,result:report};
  calls.push({action,args,options});return new Promise(resolve=>finishes.push(resolve));
 }});
 try{
  const gesture=h.button('Clean up now').props.onClick;
  await act(async()=>{void gesture();void gesture()});
  assert.equal(calls.length,1);
 }finally{await act(async()=>finishes.forEach(finish=>finish(refused)));await h.close()}
});

test('U05-P10 follow-up state read refusal retains the original cleanup request identity',async()=>{
 const saved=storage();
 const h=await mount(StorageCleanupSettings,{act:async action=>{
  if(action==='storage.cleanup.read')return {accepted:true,result:report};
  throw Object.assign(Error('Synthetic following state read refused'),{requestPath:'/api/state',status:403,accepted:false});
 }});
 try{
  await h.click('Clean up now');
  assert.ok(saved.has('amplifier-storage-cleanup-pending'));
  assert.ok(h.button('Check the same request'));
  assert.equal(h.button('Review unused copies').props.disabled,true);
 }finally{await h.close()}
});

for(const [id,accepted] of [['U05-P08',false],['U05-P09',true]]){
 test(`${id} ordinary policy save exact values and ${accepted?'saved readback':'refusal keeps edits'}`,async()=>{
  storage();const calls=[];
  const h=await mount(StorageCleanupSettings,{act:async(action,args,options)=>{
   calls.push({action,args,options});
   return action==='storage.cleanup.read'?{accepted:true,result:report}:accepted?{accepted:true,result:{policy:{...policy,...args,revision:5}}}:refused;
  }});
  try{
   await act(async()=>h.field('Automatic storage cleanup').props.onChange({target:{checked:true}}));
   await h.click('Save');
   assert.deepEqual(calls.at(-1).args,{expectedRevision:4,enabled:true,keepDays:14,maxUnusedBytes:0,workspaceArchiveKeepDays:null,operationOutputKeepDays:null});
   assert.equal(h.field('Automatic storage cleanup').props.checked,true);
   if(accepted){assert.equal(h.button('Save'),undefined);assert.match(h.content(),/Cleanup settings saved/)}
   else{assert.equal(h.button('Save').props.disabled,false);assert.match(h.content(),/fixture refuses effects/)}
  }finally{await h.close()}
 });
}

for(const [id,result,pattern,settled] of [
 ['U05-C05',{status:'completed',removedFileBytes:512},/Cleanup finished\. Removed 512 B of unused file content/,true],
 ['U05-C06',{status:'partial',removedFileBytes:512},/Cleanup was partial\. The receipt reports 512 B removed from unused file content/,true],
 ['U05-C07',{removedFileBytes:512},/outcome is not confirmed/,false],
 ['U05-C08',{status:'deferred'},/Cleanup was deferred while an update or settings change is in progress\. Existing files were kept/,true],
 ['U05-C09',{status:'interrupted'},/Cleanup stopped early\. Its receipt was saved; do not replay this request/,true],
 ['U05-C10',{status:'needs-inspection'},/Cleanup needs inspection\. Its receipt was saved; do not replay this request/,true],
 ['U05-C11',{status:'failed',removedFileBytes:128},/Cleanup failed\. The receipt reports 128 B removed from unused file content/,true],
 ['U05-C12',{status:'disabled'},/Cleanup did not run because it is disabled/,true],
]){
 test(`${id} synthetic cleanup receipt ${settled?'settles':'without status retains'} request identity`,async()=>{
  const saved=storage(),calls=[];
  const h=await mount(StorageCleanupSettings,{act:async(action,args,options)=>{
   calls.push({action,args,options});
   return {accepted:true,result:action==='storage.cleanup.read'?report:action==='storage.cleanup.preview'?preview:result};
  }});
  try{
   await h.click('Clean up now');
   assert.deepEqual(calls.at(-1).args,{expectedRevision:4});
   assert.equal(calls.filter(c=>c.action==='storage.cleanup.run').length,1);
   assert.match(h.content(),pattern);
   if(!settled){
    assert.ok(saved.has('amplifier-storage-cleanup-pending'));
    assert.ok(h.button('Check the same request'));
   }else{
    assert.equal(saved.has('amplifier-storage-cleanup-pending'),false);
    assert.equal(h.button('Check the same request'),undefined);
    assert.ok(h.button('Clean up now'));
   }
  }finally{await h.close()}
 });
}

test('U05-D01 history delete exact selection/token explicit refusal invalidates review and never auto retries',async()=>{
 const calls=[],selection={project:'/fixture/project',nativeId:'session-A'};
 const h=await mount(ChatDelete,{historySelection:selection,cancel:()=>{},act:async(action,args)=>{
  calls.push({action,args});return action.endsWith('Preview')?{accepted:true,result:{confirmationToken:'history-A',title:'Synthetic history',preserved:['project files'],reviewIdentity:{workspace:selection.project,scope:'session',sessionId:selection.nativeId},summary:{conversationCount:1,fileCount:2,attachmentCount:0,artifactCount:0,shareCount:0}}}:refused;
 }});
 try{
  assert.match(h.content(),/Exact data being removed/);await h.click('Delete permanently');
  assert.deepEqual(calls.at(-1),{action:'storage.historyDelete',args:{...selection,confirmationToken:'history-A'}});
  assert.ok(!h.button('Delete permanently'));
  assert.ok(h.button('Review again'));assert.equal(calls.length,2);
 }finally{await h.close()}
});

test('U05-D02 protected history refusal never exposes confirmation',async()=>{
 const calls=[];
 const selection={project:'fixture-protected',nativeId:'protected'};
 const h=await mount(ChatDelete,{historySelection:selection,cancel:()=>{},act:async(action,args)=>{calls.push({action,args});return {...refused,error:'Active work is protected'}}});
 try{assert.ok(!h.button('Delete permanently'));assert.match(h.content(),/Active work is protected/);assert.deepEqual(calls,[{action:'storage.historyDeletePreview',args:selection}])}finally{await h.close()}
});

test('U05-D03 partial history cleanup receipt reports retained pending files rather than clean deletion',async()=>{
 let closed=0;
 const h=await mount(ChatDelete,{historySelection:{project:'fixture-project'},cancel:()=>closed++,act:async action=>({accepted:true,result:action.endsWith('Preview')?{title:'Project history',confirmationToken:'project-token',reviewIdentity:{scope:'project',workspace:'/fixture/project'}}:{cleanupPending:true}})});
 try{
  assert.match(h.content(),/All saved sessions in this workspace/);
  await h.click('Delete permanently');
  assert.equal(closed,0);assert.match(h.content(),/File cleanup is pending/);
  assert.ok(!h.button('Delete permanently'));
 }finally{await h.close()}
});

for(const [id,variant,pattern] of [
 ['U05-E01',{recordedBytes:0,accountedCount:0,unaccountedCount:0,pageSize:2,items:[]},/No saved test size records/],
 ['U05-E02',{recordedBytes:1024,accountedCount:1,unaccountedCount:1,pageSize:2,items:[{id:'test-A',position:1,label:'Archived test',totalBytes:null,sourceBytes:100,combinedArchive:true,otherArchiveBytes:924}]},/full environment archive/],
]){
 test(`${id} saved evidence ${id==='U05-E01'?'empty':'combined archive and unavailable'} page is not disk-space measurement`,async()=>{
  const calls=[];
  const h=await mount(SavedTestStorage,{act:async(action,args)=>{calls.push({action,args});return {accepted:true,result:variant}}});
  try{
   await h.click('Review saved test sizes');
   assert.match(h.content(),pattern);assert.match(h.content(),/not an all-workspace total/);
   if(id==='U05-E02'){assert.match(h.content(),/Unavailable/);assert.match(h.content(),/incomplete size records/)}
   assert.deepEqual(calls,[{action:'storage.cleanup.evidence',args:{}}]);
  }finally{await h.close()}
 });
}
test('U05-E03 saved evidence read refusal stays retryable and does not fabricate a page',async()=>{
 const h=await mount(SavedTestStorage,{act:async()=>refused});
 try{await h.click('Review saved test sizes');assert.match(h.content(),/fixture refuses effects/);assert.doesNotMatch(h.content(),/recorded across/)}finally{await h.close()}
});

for(const [id,file,error] of [
 ['U05-I01',null,/Choose a conversation/],
 ['U05-I02',{name:'empty.jsonl',size:0,text:async()=>' \n'},/empty/],
 ['U05-I03',{name:'bad.txt',size:1,text:async()=>'x'},/JSON or JSONL/],
 ['U05-I04',{name:'large.json',size:1000001,text:async()=>{throw Error('must not read')}},/1 MB/],
]){
 test(`${id} invalid import stays client-only`,()=>assert.rejects(()=>transcriptFileArgs(file),error));
}
for(const [id,name,content] of [
 ['U05-I05','broken.json','{"messages":['],
 ['U05-I06','partial.jsonl','{"role":"user","content":"hi"}\n{"role":'],
]){
 test(`${id} partial syntax is preserved for authoritative parser, not declared valid locally`,async()=>{
  assert.deepEqual(await transcriptFileArgs({name,size:content.length,text:async()=>content},{title:' Trial ',bundle:' inert '}),{content,format:name.endsWith('jsonl')?'jsonl':'json',title:'Trial',bundle:'inert'});
 });
}

test('U05-I07 decoded UTF-8 limit and read failure remain client-only failures',async()=>{
 await assert.rejects(()=>transcriptFileArgs({name:'large.json',size:2,text:async()=>'é'.repeat(500001)}),/1 MB/);
 await assert.rejects(()=>transcriptFileArgs({name:'unreadable.jsonl',size:10,text:async()=>{throw Error('Synthetic unreadable file')}}),/unreadable/);
});
for(const [id,name,content,format] of [
 ['U05-I08','valid.json','{"messages":[]}','json'],
 ['U05-I09','valid.JSONL','{"role":"user","content":"hi"}\n','jsonl'],
]){
 test(`${id} accepted extension preserves exact valid fixture bytes without title/bundle defaults`,async()=>{
  assert.deepEqual(await transcriptFileArgs({name,size:content.length,text:async()=>content}),{content,format});
 });
}

test('U05-R01 missing advertised installation repair offers no confirm or automatic fallback',async()=>{
 storage();const calls=[];
 const h=await mount(InstallationRepair,{state:{maintenance:{}},act:async action=>{calls.push(action);return refused}});
 try{
  assert.equal(h.tree.root.findAllByProps({'data-action':'maintenance.installationRepairConfirm'}).length,0);
  assert.deepEqual(calls,[]);
 }finally{await h.close()}
});

test('U05-S01 storage measurement refusal exposes refresh without fabricated totals',async()=>{
 storage();const calls=[];
 const h=await mount(StorageSettings,{act:async(action,args)=>{calls.push({action,args});return action==='storage.inspect'?{accepted:false,error:'Synthetic measurement denied'}:refused}});
 try{
  assert.match(h.content(),/Synthetic measurement denied/);
  assert.equal(h.tree.root.findAllByProps({className:'a-storage-summary'}).length,0);
  assert.equal(h.button('Refresh storage').props.disabled,false);
  await h.click('Refresh storage');
  assert.equal(calls.filter(c=>c.action==='storage.inspect').length,2);
  assert.ok(calls.filter(c=>c.action==='storage.inspect').every(c=>c.args.progressive===true));
 }finally{await h.close()}
});

test('U05-S02 overview keeps the storage map and collapses saved test and tool details',async()=>{
 storage();const calls=[];
 const h=await mount(StorageSettings,{act:async(action,args)=>{calls.push({action,args});return action==='storage.inspect'?{accepted:true,result:{label:'Storage',bytes:4096,rows:[{id:'workspaces',label:'Workspace folders',bytes:4096,description:'fixture'}]}}:{accepted:true,result:report}}});
 try{
  assert.ok(h.tree.root.findByProps({className:'a-storage-summary'}));
  assert.ok(h.tree.root.findByProps({className:'a-storage-donut'}));
  assert.ok(h.tree.root.findByProps({className:'a-storage-categories'}));
  assert.ok(h.tree.root.findAllByType('nav').some(node=>node.props['aria-label']==='Storage navigation'));
  const saved=h.tree.root.findAllByType('summary').find(node=>text(node)==='Saved test & tool storage');
  assert.ok(saved,'saved test and tool storage has a named disclosure');
  assert.notEqual(saved.parent.props.open,true,'the dense details start collapsed');
  assert.match(h.content(),/Deleting work always starts with a review\. Automatic cleanup removes old app versions and temporary caches while keeping your chats and code safe\./);
  assert.equal(calls.some(call=>call.action==='storage.cleanup.evidence'),false,'the disclosure does not fetch details until requested');
 }finally{await h.close()}
});