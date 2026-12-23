import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ApprovalCard,approvalGroups,PermissionHistory}=await server.ssrLoadModule('/src/approval-card.jsx');
test.after(()=>server.close());

const makeApproval=(patch={})=>({
 id:'provider-handoff:req-1',
 kind:'provider-handoff',
 requiresHuman:true,
 status:'pending',
 title:'Share an AI API key with Vigil (clu)',
 prompt:'Select one eligible static API key to copy once to Vigil (clu).',
 requestHash:'hash-abc-123',
 expiresAt:1800000900,
 handoff:{
  requestId:'req-1',
  target:'vigil:clu',
  targetDisplayName:'Vigil (clu)',
  secretName:'model-key',
  deliveryMode:'stdin-command',
  replacesExisting:false,
  includeAmbientEnv:false,
  options:[
   {optionId:'openai-main',providerLabel:'OpenAI Personal',providerFamily:'openai',module:'provider-openai',sourceKind:'keys_env',envVar:'OPENAI_API_KEY',preview:'••••1100',provenance:'Amplifier private key store (OPENAI_API_KEY)'},
   {optionId:'gemini-main',providerLabel:'Gemini Keyfile',providerFamily:'gemini',module:'provider-gemini',sourceKind:'keys_env',envVar:'GEMINI_API_KEY',preview:'••••3210',provenance:'Amplifier private key store (GEMINI_API_KEY)'},
  ],
  ineligible:[
   {optionId:'chatgpt-oauth',providerLabel:'ChatGPT Plus',module:'provider-openai-chatgpt',reason:'Not shareable; sign in directly inside Vigil (clu).'},
  ],
  trustBoundaryDisclosure:'This one-time handoff writes only the selected static API key.',
  revocationDisclosure:'The target receives an independent one-time copy; rotate at the provider to revoke.',
  onceOnly:true,
  fullAccessExempt:true,
 },
 ...patch,
});

const renderCard=(approval,send,sessionId='chat-1')=>React.createElement(ApprovalCard,{approval,sessionId,act:send});
const btn=(root,decision)=>root.root.find(el=>el.type==='button'&&el.props['data-decision']===decision);

test('multi-option handoff card renders previews, provenance, disclosures, requires explicit selection, and submits optionId + expectedRequestHash',async()=>{
 const calls=[];let root;
 await act(async()=>{root=create(renderCard(makeApproval(),async(...args)=>{calls.push(args);return {accepted:true,result:{state:'granted'}}}))});
 try{
  const text=JSON.stringify(root.toJSON());
  assert.match(text,/Vigil \(clu\)/);
  assert.match(text,/model-key/);
  assert.match(text,/stdin-command/);
  assert.match(text,/Creates new credential/);
  assert.match(text,/••••1100/);
  assert.match(text,/••••3210/);
  assert.match(text,/Amplifier private key store \(GEMINI_API_KEY\)/);
  assert.match(text,/Not shareable; sign in directly inside Vigil \(clu\)/);
  assert.match(text,/independent one-time copy/);
  assert.match(text,/writes only the selected static API key/);

  const allowBtn=btn(root,'allow'),denyBtn=btn(root,'deny');
  assert.equal(allowBtn.props.disabled,true);
  assert.equal(denyBtn.props.disabled,false);

  const radios=root.root.findAllByType('input').filter(el=>el.props.type==='radio');
  assert.equal(radios.length,2);
  await act(async()=>radios[1].props.onChange());
  assert.equal(allowBtn.props.disabled,false);

  await act(async()=>allowBtn.props.onClick());
  assert.deepEqual(calls,[['approval.respond',{
   sessionId:'chat-1',id:'provider-handoff:req-1',decision:'allow',
   optionId:'gemini-main',expectedRequestHash:'hash-abc-123',
  }]]);
  assert.match(JSON.stringify(root.toJSON()),/Key copied once to target/);
  assert.equal(allowBtn.props.disabled,true);
 }finally{await act(async()=>root.unmount())}
});

test('decline submits expectedRequestHash without optionId and prevents replay',async()=>{
 const calls=[];let root;
 await act(async()=>{root=create(renderCard(makeApproval(),async(...args)=>{calls.push(args);return {accepted:true,result:{state:'declined'}}}))});
 try{
  await act(async()=>btn(root,'deny').props.onClick());
  assert.deepEqual(calls,[['approval.respond',{
   sessionId:'chat-1',id:'provider-handoff:req-1',decision:'deny',expectedRequestHash:'hash-abc-123',
  }]]);
  await act(async()=>btn(root,'deny').props.onClick());
  assert.equal(calls.length,1);
 }finally{await act(async()=>root.unmount())}
});

test('single-option handoff preselects sole option, highlights replacesExisting, and prevents double-click/rejected replay',async()=>{
 let reject;const calls=[];let root;
 const base=makeApproval();
 const single=makeApproval({handoff:{...base.handoff,replacesExisting:true,options:[base.handoff.options[0]]}});
 const held=new Promise((_,fail)=>{reject=fail});
 await act(async()=>{root=create(renderCard(single,(...args)=>{calls.push(args);return held}))});
 try{
  assert.match(JSON.stringify(root.toJSON()),/replaces existing key/i);
  const click=btn(root,'allow').props.onClick;
  let pending;
  await act(async()=>{pending=click();await click()});
  assert.equal(calls.length,1,'Concurrent double-click submits once');
  await act(async()=>{reject(Error('Network lost'));await pending});
  assert.match(JSON.stringify(root.toJSON()),/Network lost/);
  await act(async()=>click());
  assert.equal(calls.length,1,'Rejected/uncertain response never replays');
 }finally{await act(async()=>root.unmount())}
});

test('missing mandatory disclosures, missing replacesExisting, missing hash, or malformed options disable BOTH Share and Decline and submit nothing',async()=>{
 const base=makeApproval();
 const brokenCases=[
  ['missing hash',makeApproval({requestHash:''})],
  ['missing trustBoundaryDisclosure',makeApproval({handoff:{...base.handoff,trustBoundaryDisclosure:''}})],
  ['missing revocationDisclosure',makeApproval({handoff:{...base.handoff,revocationDisclosure:''}})],
  ['missing target',makeApproval({handoff:{...base.handoff,target:''}})],
  ['missing secretName',makeApproval({handoff:{...base.handoff,secretName:''}})],
  ['missing deliveryMode',makeApproval({handoff:{...base.handoff,deliveryMode:''}})],
  ['missing replacesExisting',makeApproval({handoff:{...base.handoff,replacesExisting:undefined}})],
  ['missing provenance',makeApproval({handoff:{...base.handoff,options:[{...base.handoff.options[0],provenance:''}]}})],
  ['duplicate optionId',makeApproval({handoff:{...base.handoff,options:[base.handoff.options[0],base.handoff.options[0]]}})],
  ['null ineligible entry still renders safely without crashing',makeApproval({handoff:{...base.handoff,replacesExisting:undefined,ineligible:[null]}})],
 ];
 for(const [label,broken] of brokenCases){
  const calls=[];let root;
  await act(async()=>{root=create(renderCard(broken,async(...args)=>{calls.push(args);return {accepted:true}}))});
  try{
   const allowBtn=btn(root,'allow'),denyBtn=btn(root,'deny');
   assert.equal(allowBtn.props.disabled,true,`${label}: allow disabled`);
   assert.equal(denyBtn.props.disabled,true,`${label}: deny disabled`);
   await act(async()=>{await allowBtn.props.onClick();await denyBtn.props.onClick()});
   assert.deepEqual(calls,[],`${label}: submits nothing even when handlers called`);
   assert.doesNotMatch(JSON.stringify(root.toJSON()),/Creates new credential/,`${label}: never fabricates no-overwrite assurance`);
  }finally{await act(async()=>root.unmount())}
 }
});

test('revalidates selection when options change under same key and isolates state across chat/hash swaps',async()=>{
 const calls=[];let root;
 const base=makeApproval();
 const one=makeApproval({handoff:{...base.handoff,options:[base.handoff.options[0]]}});
 const two=makeApproval({handoff:{...base.handoff,options:[base.handoff.options[1]]}});
 await act(async()=>{root=create(renderCard(one,async(...args)=>{calls.push(args);return {accepted:true}}))});
 try{
  // Same key, options replaced with a different optionId -> old selection is invalidated!
  await act(async()=>{root.update(renderCard(two,async(...args)=>{calls.push(args);return {accepted:true}}))});
  assert.equal(btn(root,'allow').props.disabled,true,'Stale optionId cannot be submitted');
  await act(async()=>btn(root,'allow').props.onClick());
  assert.deepEqual(calls,[]);

  // New requestHash resets card cleanly via key
  const fresh=makeApproval({requestHash:'hash-new-999',handoff:{...base.handoff,options:[base.handoff.options[1]]}});
  await act(async()=>{root.update(renderCard(fresh,async(...args)=>{calls.push(args);return {accepted:true}},'chat-2'))});
  assert.equal(btn(root,'allow').props.disabled,false);
  await act(async()=>btn(root,'allow').props.onClick());
  assert.equal(calls[0][1].sessionId,'chat-2');
  assert.equal(calls[0][1].optionId,'gemini-main');
  assert.equal(calls[0][1].expectedRequestHash,'hash-new-999');
 }finally{await act(async()=>root.unmount())}
});

test('PermissionHistory prioritizes explicit handoffOutcome over status and never misreports unconfirmed/unknown/failed/unavailable outcomes',async()=>{
 const session={approvals:[
  {id:'provider-handoff:r1',status:'allow',handoffOutcome:'granted',prompt:'r1'},
  {id:'provider-handoff:r2',status:'allow',handoffOutcome:'failed',prompt:'r2'},
  {id:'provider-handoff:r3',status:'allow',handoffOutcome:'unknown',prompt:'r3'},
  {id:'provider-handoff:r4',status:'allow',handoffOutcome:'unavailable',prompt:'r4'},
  {id:'provider-handoff:r5',status:'unknown',prompt:'r5'},
  {id:'provider-handoff:r6',status:'allow',prompt:'r6'},
  {id:'custom-kind-row',kind:'provider-handoff',status:'deny',handoffOutcome:'declined',prompt:'r7'},
 ]};
 const groups=approvalGroups(session);
 assert.equal(groups.pending.length,0);
 assert.equal(groups.history.length,7);
 let root;
 await act(async()=>{root=create(React.createElement(PermissionHistory,{session}))});
 try{
  const labels=root.root.findAllByType('strong').map(el=>el.children.join(''));
  assert.deepEqual(labels,[
   'Key shared once',
   'Key handoff failed',
   'Key handoff outcome unknown',
   'Key handoff unavailable',
   'Key handoff outcome unknown',
   'Key handoff approved (outcome unconfirmed)',
   'Key handoff declined',
  ]);
 }finally{await act(async()=>root.unmount())}
});
