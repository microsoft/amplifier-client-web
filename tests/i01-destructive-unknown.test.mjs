import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {writeFile} from 'node:fs/promises';
import {createServer} from 'vite';
import {unknownPeer,identities,actions} from './i01-destructive-unknown-fixture.mjs';
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,ws:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ChatDelete}=await vite.ssrLoadModule('/src/chat-delete.jsx');
const {StorageSettings,WorkspaceCleanup}=await vite.ssrLoadModule('/src/storage-settings.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const ledger={kind:'I01_NEGATIVE_CHARACTERIZATION_NOT_RECOVERY_PASS',cases:[]};
test.after(async()=>{await vite.close();if(process.env.I01_REPORT)await writeFile(process.env.I01_REPORT,JSON.stringify(ledger,null,2)+'\n')});
const text=node=>typeof node==='string'?node:(node?.children||[]).map(text).join('');
const button=(root,label)=>root.root.findAllByType('button').find(n=>text(n).trim()===label);
const click=async(root,label)=>{const node=button(root,label);assert.ok(node,label);assert.ok(!node.props.disabled,label+' enabled');await act(async()=>node.props.onClick())};
async function mount(kind,peer){
 let root;
 await act(async()=>root=create(kind==='chat'?React.createElement(ChatDelete,{
  id:identities.chat,detailedReview:true,act:peer.dispatch,cancel:()=>peer.state.closed++,onDeleted:()=>peer.state.successCallbacks++,
 }):kind==='workspace'?React.createElement(WorkspaceCleanup,{
  id:identities.workspace,act:peer.act,onDone:()=>peer.state.successCallbacks++,
 }):React.createElement(StorageSettings,{act:peer.act})));
 return root;
}
async function openBackup(root){
 const category=root.root.findAllByType('button').find(node=>node.findAllByType('strong').some(n=>text(n)==='Private backups'));
 assert.ok(category,'Private backups category');await act(async()=>category.props.onClick());
 const review=root.root.findAllByType('button').find(n=>text(n).startsWith('Review cleanup')&&text(n).includes('Inert I01 backup'));
 assert.ok(review);await act(async()=>review.props.onClick());
 await click(root,'Review backup contents');
}
for(const kind of ['chat','backup','workspace'])test(`I01.${kind}.unconfirmed409.close-remount.fresh-preview-characterization`,async()=>{
 const peer=unknownPeer(kind),row={id:`I01.${kind}.unknown409.remount`,options:{response:{status:409,unconfirmed:true},originalTarget:identities[kind]},expected:'Characterize exact original request, no automatic mutation replay, actual fresh-preview emissions and missing status identity across close/remount; recovery is NOT qualified.',status:'RUNNING'};
 ledger.cases.push(row);let root;
 try{
  root=await mount(kind,peer);
  if(kind==='backup')await openBackup(root);
  if(kind==='workspace'){
   await click(root,'Review workspace file cleanup');
   const confirmation=root.root.findAllByType('input').find(node=>node.props.type==='text');
   assert.ok(confirmation,'workspace review requires typed folder confirmation');
   await act(async()=>confirmation.props.onChange({target:{value:'workspace'}}));
  }
  await click(root,kind==='chat'?'Delete permanently':kind==='backup'?'Permanently delete backup':'Permanently delete workspace files');
  assert.equal(peer.state.outcome,'UNKNOWN');
  assert.equal(peer.state.mutationAttempts,1);
  assert.equal(peer.state.successCallbacks,0,'unknown confirmation cannot announce successful cleanup');
  assert.deepEqual(peer.original.args,{id:identities[kind],confirmationToken:`inert-${kind}-preview-1`,...(kind==='workspace'?{confirmationPath:'/inert/I01/workspace'}:{})});
  assert.equal(peer.original.componentSuppliedCommandId,null,'component supplies no meta.id; the real public dispatch layer may generate its own wire ID');
  const original=structuredClone(peer.original),beforePreview=peer.state.previews;
  if(kind==='workspace'){
   assert.equal(button(root,'Review workspace file cleanup').props.disabled,true);
   await act(async()=>button(root,'Review workspace file cleanup').props.onClick());
   assert.equal(peer.state.previews,beforePreview,'mounted fence prevents extra preview');
   assert.match(text(root.toJSON()),/outcome is unknown/);
   row.mountedFreshPreviewEmitted=false;
  }else{
   await click(root,kind==='chat'?'Review again':'Review backup contents');
   assert.equal(peer.state.previews,beforePreview+1,'negative characterization: current UI emits another preview without settlement');
   assert.equal(peer.calls.at(-1).afterUnknown,true);
   row.mountedFreshPreviewEmitted=true;
   await click(root,kind==='chat'?'Keep chat':'Keep backup');
  }
  await act(async()=>root.unmount());root=null;
  const beforeRemount=peer.calls.length;
  root=await mount(kind,peer);
  if(kind==='backup')await openBackup(root);
  if(kind==='workspace')await click(root,'Review workspace file cleanup');
  const newCalls=peer.calls.slice(beforeRemount);
  assert.ok(newCalls.some(c=>c.name===actions[kind].preview&&c.afterUnknown),'close/remount admits a fresh preview while original remains UNKNOWN');
  assert.equal(peer.state.mutationAttempts,1,'this fixture never sends a second mutation');
  assert.equal(peer.state.successCallbacks,0);
  assert.equal(button(root,kind==='chat'?'Delete permanently':kind==='backup'?'Permanently delete backup':'Permanently delete workspace files'),undefined,'producer refusal must leave no new destructive confirmation');
  assert.deepEqual(peer.original,original,'original exact call/token record is not replaced by later preview');
  assert.ok(peer.calls.every(c=>[actions[kind].preview,actions[kind].mutation,'storage.inspect','storage.cleanup.read'].includes(c.name)));
  assert.deepEqual(peer.blocked,[]);
  row.observed={originalIdentityRetainedBy:'external characterization ledger only, NOT UI recovery',componentSuppliedCommandId:null,wireCommandId:'not observed at this component seam; public dispatch can generate one',originalArgs:original.args,mountedFreshPreviewEmitted:row.mountedFreshPreviewEmitted,remountFreshPreviewEmitted:true,producerRefusedFreshPreview:true,newDestructiveConfirmation:false,mutationAttempts:1,statusLookups:0,originalOutcome:peer.state.outcome};
  row.status='CHARACTERIZED_UNSUPPORTED_RECOVERY';
 }catch(error){row.status='CHARACTERIZATION_FAILED';row.error=error.message;throw error}
 finally{row.producer=peer.proof();if(root)await act(async()=>root.unmount())}
});