import test from 'node:test';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {StorageCleanupSettings}=await vite.ssrLoadModule('/src/storage-cleanup-settings.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>vite.close());
const policy={revision:1,enabled:false,keepDays:14,maxUnusedBytes:0,workspaceArchiveKeepDays:null,operationOutputKeepDays:null};

test('the cleanup toggle is plain English, clean up runs directly, and retention edits stay separate',async()=>{
 let root;const calls=[],storage=new Map();
 globalThis.sessionStorage={getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
 const dispatch=async(name,args)=>{calls.push({name,args});if(name==='storage.cleanup.read')return {accepted:true,result:{policy}};if(name==='storage.cleanup.run')return {accepted:true,result:{status:'completed',removedFileBytes:1024**3}};if(name==='storage.cleanup.preview')return {accepted:true,result:{unusedFileBytes:2048,selectedFileBytes:1024,protectedFileBytes:0,complete:true,protectedMeasurementComplete:true,rows:[],protected:[],protectedCount:0}};return {accepted:false,error:'unexpected action'}};
 try{
  await act(async()=>{root=create(React.createElement(StorageCleanupSettings,{act:dispatch}))});
  const label=node=>node.children.map(child=>typeof child==='string'?child:label(child)).join('');
  const button=name=>root.root.findAllByType('button').find(node=>label(node)===name);
  const toggle=root.root.findAllByType('input').find(node=>node.props.type==='checkbox'&&node.props['aria-labelledby']);
  assert.equal(label(root.root.findByProps({id:toggle.props['aria-labelledby']})),'Automatic storage cleanup');
  assert.equal(label(root.root.findByProps({id:toggle.props['aria-describedby']})),'Automatically removes old app versions, temporary caches, and unused files. Your chats and saved work stay safe.');
  assert.equal(toggle.props.checked,false);
  await act(async()=>button('Clean up now').props.onClick());
  assert.deepEqual(calls.slice(0,2),[{name:'storage.cleanup.read',args:{}},{name:'storage.cleanup.run',args:{expectedRevision:1}}]);
  assert.match(label(root.root),/Cleanup finished\. Removed 1\.00 GB of unused file content\./);
  await act(async()=>button('Review unused copies').props.onClick());
  assert.equal(calls.at(-1).name,'storage.cleanup.preview','inspection remains optional');
  await act(async()=>toggle.props.onChange({target:{checked:true}}));
  assert.ok(button('Save'),'Save appears only when an edit is dirty');
  assert.ok(button('Discard'));
  assert.equal(button('Clean up now').props.disabled,false,'cleanup remains available with unsaved retention edits');
  await act(async()=>button('Discard').props.onClick());
  assert.equal(root.root.findAllByType('input').find(node=>node.props.type==='checkbox'&&node.props['aria-labelledby']).props.checked,false);
  assert.equal(button('Save'),undefined);
  assert.deepEqual(calls.map(call=>call.name),['storage.cleanup.read','storage.cleanup.run','storage.cleanup.preview']);
 }finally{await act(async()=>root?.unmount())}
});

test('known cleanup receipts settle pending requests and keep status copy grounded in receipt facts',async()=>{
 const outcomes=[
  {result:{status:'completed',removedFileBytes:1024},message:/Cleanup finished\. Removed 1\.0 KB of unused file content\./},
  {result:{status:'partial',removedFileBytes:512},message:/Cleanup was partial\. The receipt reports 512 B removed from unused file content\./},
  {result:{status:'failed',removedFileBytes:0},message:/Cleanup failed\. The receipt reports 0 B removed from unused file content\./},
  {result:{status:'deferred',detail:'Cleanup was deferred for a synthetic settings change.'},message:/Cleanup was deferred for a synthetic settings change\./,saved:/Cleanup was deferred for a synthetic settings change\./},
  {result:{status:'deferred'},message:/Cleanup was deferred while an update or settings change is in progress\. Existing files were kept\./},
  {result:{status:'interrupted'},message:/Cleanup stopped early\. Its receipt was saved; do not replay this request\./},
  {result:{status:'needs-inspection'},message:/Cleanup needs inspection\. Its receipt was saved; do not replay this request\./},
  {result:{status:'disabled'},message:/Cleanup did not run because it is disabled\./},
 ];
 for(const {result,message,saved} of outcomes){
  let root;const storage=new Map();
  globalThis.sessionStorage={getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
  const content=()=>root.root.findAllByType('p').map(node=>node.children.map(child=>typeof child==='string'?child:'').join('')).join('\n');
  const button=name=>root.root.findAllByType('button').find(node=>node.children.map(child=>typeof child==='string'?child:'').join('')===name);
  const dispatch=async name=>{
   if(name==='storage.cleanup.read')return {accepted:true,result:{policy}};
   if(name==='storage.cleanup.run')return {accepted:true,result};
   if(name==='storage.cleanup.preview')return {accepted:true,result:{unusedFileBytes:0,selectedFileBytes:0,protectedFileBytes:0,complete:true,protectedMeasurementComplete:true,rows:[],protected:[],protectedCount:0}};
   return {accepted:false,error:'unexpected action'};
  };
  try{
   await act(async()=>{root=create(React.createElement(StorageCleanupSettings,{act:dispatch}))});
   await act(async()=>button('Clean up now').props.onClick());
   assert.equal(storage.has('amplifier-storage-cleanup-pending'),false,result.status);
   assert.equal(button('Check the same request'),undefined,result.status);
   assert.ok(button('Clean up now'),result.status);
   assert.match(content(),message,result.status);
  await act(async()=>button('Review unused copies').props.onClick());
  assert.match(content(),saved||message,'the settled receipt remains available after its immediate notice');
  }finally{await act(async()=>root?.unmount())}
 }
});

test('dirty Advanced retention actions are rendered outside the collapsible disclosure',async()=>{
 let root;globalThis.sessionStorage={getItem:()=>null,setItem:()=>{},removeItem:()=>{}};
 const text=node=>node.children.map(child=>typeof child==='string'?child:'').join('');
 const button=name=>root.root.findAllByType('button').find(node=>text(node)===name);
 try{
  await act(async()=>root=create(React.createElement(StorageCleanupSettings,{act:async()=>({accepted:true,result:{policy}})})));
  const disclosure=()=>root.root.findAllByType('details').find(node=>node.props.className==='a-storage-advanced');
  assert.ok(disclosure());
  assert.equal(button('Save'),undefined);
  const keepDays=root.root.findAllByType('input').find(node=>node.props.type==='number'&&node.props.value===14);
  await act(async()=>keepDays.props.onChange({target:{value:'21'}}));
  assert.equal(button('Save').parent.props.className,'a-dialog-actions a-control-actions');
  assert.equal(button('Discard').parent.props.className,'a-dialog-actions a-control-actions');
  assert.equal(disclosure().findAllByType('button').some(node=>text(node)==='Save'||text(node)==='Discard'),false);
  await act(async()=>button('Discard').props.onClick());
  assert.equal(button('Save'),undefined);
  assert.equal(button('Discard'),undefined);
 }finally{await act(async()=>root?.unmount())}
});

test('saved tests distinguish verified results-only exports from complete totals and unknown sizes',async()=>{
 const {SavedTestStorage}=await vite.ssrLoadModule('/src/saved-test-storage.jsx');
 const partial={id:'partial',label:'Results only',position:1,workspaceAvailability:'not-exported',totalBytes:null,sourceBytes:null,workspaceBytes:null,resultBytes:2048};
 const complete={id:'complete',label:'Fully accounted',position:2,totalBytes:3072,sourceBytes:1024,workspaceBytes:1024,resultBytes:1024};
 const unknown={id:'unknown',label:'Incomplete',position:3,totalBytes:null,sourceBytes:null,workspaceBytes:null,resultBytes:null};
 const pages=[
  {items:[partial],recordedBytes:0,accountedCount:0,unaccountedCount:1},
  {items:[complete,{...partial,resultBytes:0},unknown],recordedBytes:3072,accountedCount:1,unaccountedCount:2},
 ];
 let root;
 const read=async()=>act(async()=>root.root.findByType('button').props.onClick());
 const text=node=>typeof node==='string'?node:node.children.map(text).join('');
 try{
  await act(async()=>{root=create(React.createElement(SavedTestStorage,{act:async action=>{
   assert.equal(action,'storage.cleanup.evidence');return {accepted:true,result:{...pages.shift(),pageSize:32}};
  }}))});
  await read();
  assert.match(text(root.root),/2\.0 KB in verified result archives from 1 test/);
  assert.doesNotMatch(text(root.root),/0 B recorded/);
  assert.match(text(root.root.findByType('summary')),/2\.0 KB in results/);
  assert.match(text(root.root),/Original source: Unavailable.*Final workspace: Not exported\. Test results: 2\.0 KB/);
  await read();
  assert.match(text(root.root),/3\.0 KB recorded across 1 test on this page\. 0 B in verified result archives from 1 test\. 1 other test has incomplete size records/);
  assert.deepEqual(root.root.findAllByType('summary').map(text),['Fully accounted · 3.0 KB','Results only · 0 B in results','Incomplete · Unavailable']);
 }finally{await act(async()=>root?.unmount())}
});

test('cleanup validation explains correction, preserves blank drafts and prevents an invalid save',async()=>{
 let root;const calls=[];
 globalThis.sessionStorage={getItem:()=>null,setItem:()=>{},removeItem:()=>{}};
 const text=node=>node.children.filter(c=>typeof c==='string').join('').trim();
 const field=label=>root.root.findAllByType('label').find(node=>text(node)===label).findByType('input');
 const button=label=>root.root.findAllByType('button').find(node=>text(node)===label);
 try{
  await act(async()=>root=create(React.createElement(StorageCleanupSettings,{act:async(name,args)=>{calls.push([name,args]);return {accepted:true,result:{policy}}}})));
  for(const [label,values] of [
   ['Keep unused files for days',['','-1','0.5','3651']],
   ['Size limit for unused files (GB)',['','-1','100000000000']],
  ]){
   for(const value of values){
    await act(async()=>field(label).props.onChange({target:{value}}));
    assert.equal(field(label).props['aria-invalid'],true);
    assert.match(root.root.findByProps({id:field(label).props['aria-describedby']}).children.join(''),/Enter/);
    if(value==='')assert.equal(field(label).props.value,'','empty size is not rendered as zero');
    assert.equal(button('Save').props.disabled,true);
    await act(async()=>button('Save').props.onClick());
    assert.deepEqual(calls.map(([name])=>name),['storage.cleanup.read']);
   }
   await act(async()=>field(label).props.onChange({target:{value:'0'}}));
   assert.equal(field(label).props['aria-invalid'],undefined,'zero duration/size remains supported');
  }
  for(const [toggle,label] of [['Remove temporary test workspaces','Keep temporary test workspaces for days'],['Remove saved operation output','Keep saved operation output for days']]){
   await act(async()=>field(toggle).props.onChange({target:{checked:true}}));
   for(const value of ['','0','1.5','3651']){
    await act(async()=>field(label).props.onChange({target:{value}}));
    assert.equal(field(label).props['aria-invalid'],true);
   }
   await act(async()=>field(label).props.onChange({target:{value:'3650'}}));
   assert.equal(field(label).props['aria-invalid'],undefined);
   await act(async()=>field(toggle).props.onChange({target:{checked:false}}));
  }
  assert.equal(root.root.findAllByProps({role:'alert'}).length,0);
 }finally{await act(async()=>root?.unmount())}
});

test('a cleanup field keeps one name while it is valid, invalid and corrected; its message stands outside the label',async()=>{
 let root;
 globalThis.sessionStorage={getItem:()=>null,setItem:()=>{},removeItem:()=>{}};
 // Everything a label contains is the field's name, not only its direct text.
 const wholeText=node=>node.children.map(child=>typeof child==='string'?child:child.type==='input'?'':wholeText(child)).join('').trim();
 const label=name=>root.root.findAllByType('label').find(node=>wholeText(node)===name);
 const toggle=name=>root.root.findAllByType('label').find(node=>wholeText(node)===name).findByType('input');
 try{
  await act(async()=>root=create(React.createElement(StorageCleanupSettings,{act:async()=>({accepted:true,result:{policy}})})));
  for(const [name,invalid,valid,switchOn] of [
   ['Keep unused files for days','-1','14',null],
   ['Size limit for unused files (GB)','-1','2',null],
   ['Keep temporary test workspaces for days','0','45','Remove temporary test workspaces'],
   ['Keep saved operation output for days','0','45','Remove saved operation output'],
  ]){
   if(switchOn)await act(async()=>toggle(switchOn).props.onChange({target:{checked:true}}));
   const input=()=>label(name).findByType('input');
   assert.ok(label(name),name+': named by its label while valid');
   assert.equal(input().props['aria-invalid'],undefined);assert.equal(input().props['aria-describedby'],undefined);
   await act(async()=>input().props.onChange({target:{value:invalid}}));
   assert.ok(label(name),name+': the same name while invalid');
   assert.equal(input().props['aria-invalid'],true);
   const messageId=input().props['aria-describedby'],message=root.root.findByProps({id:messageId});
   assert.match(message.children.join(''),/^Enter /,name+': the field points at its message');
   assert.equal(label(name).findAllByProps({id:messageId}).length,0,name+': the message is not inside the label');
   assert.notEqual(message.parent.type,'label');
   assert.equal(message.props.className,'a-storage-field-message',name+': the message keeps the label colour through its own class');
   await act(async()=>input().props.onChange({target:{value:valid}}));
   assert.ok(label(name),name+': the same name once corrected');
   assert.equal(input().props['aria-invalid'],undefined);assert.equal(input().props['aria-describedby'],undefined);
   assert.equal(root.root.findAllByProps({id:messageId}).length,0,name+': the message is gone');
  }
 }finally{await act(async()=>root?.unmount())}
});

test('storage feedback and dirty-action styles remain present',async()=>{
 const css=await readFile(new URL('../src/storage-settings.css',import.meta.url),'utf8');
 assert.ok(css.includes('#amp-one .a-storage .a-storage-field-message{color:var(--a-muted)}'));
 assert.ok(css.includes('#amp-one .a-storage-cleanup-settings>.a-dialog-actions{display:flex;flex-wrap:wrap;gap:.5rem;margin-top:.75rem}'));
});
