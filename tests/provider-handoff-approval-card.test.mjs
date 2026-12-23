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

test('multi-option handoff card renders disclosures, requires explicit selection, and submits optionId + expectedRequestHash',async()=>{
 const calls=[];let root;
 await act(async()=>{root=create(renderCard(makeApproval(),async(...args)=>{calls.push(args);return {accepted:true}}))});
 try{
  const text=JSON.stringify(root.toJSON());
  assert.match(text,/Vigil \(clu\)/);
  assert.match(text,/model-key/);
  assert.match(text,/stdin-command/);
  assert.match(text,/Not shareable; sign in directly inside Vigil \(clu\)/);
  assert.match(text,/independent one-time copy/);
  assert.match(text,/writes only the selected static API key/);

  const allowBtn=root.root.find(el=>el.type==='button'&&el.props['data-decision']==='allow');
  const denyBtn=root.root.find(el=>el.type==='button'&&el.props['data-decision']==='deny');
  assert.equal(allowBtn.props.disabled,true,'Share stays disabled until owner explicitly picks a connection');
  assert.equal(denyBtn.props.disabled,false,'Decline is enabled immediately');

  const radios=root.root.findAllByType('input').filter(el=>el.props.type==='radio');
  assert.equal(radios.length,2);
  await act(async()=>radios[1].props.onChange());
  assert.equal(allowBtn.props.disabled,false);

  await act(async()=>allowBtn.props.onClick());
  assert.deepEqual(calls,[['approval.respond',{
   sessionId:'chat-1',
   id:'provider-handoff:req-1',
   decision:'allow',
   optionId:'gemini-main',
   expectedRequestHash:'hash-abc-123',
  }]]);
  assert.equal(allowBtn.props.disabled,true,'No duplicate submission after click');
 }finally{await act(async()=>root.unmount())}
});

test('decline submits expectedRequestHash without optionId and prevents replay',async()=>{
 const calls=[];let root;
 await act(async()=>{root=create(renderCard(makeApproval(),async(...args)=>{calls.push(args);return {accepted:true}}))});
 try{
  const denyBtn=root.root.find(el=>el.type==='button'&&el.props['data-decision']==='deny');
  await act(async()=>denyBtn.props.onClick());
  assert.deepEqual(calls,[['approval.respond',{
   sessionId:'chat-1',
   id:'provider-handoff:req-1',
   decision:'deny',
   expectedRequestHash:'hash-abc-123',
  }]]);
  await act(async()=>denyBtn.props.onClick());
  assert.equal(calls.length,1);
 }finally{await act(async()=>root.unmount())}
});

test('single-option handoff preselects sole eligible option and highlights replacesExisting warning',async()=>{
 const calls=[];let root;
 const base=makeApproval();
 const single=makeApproval({handoff:{...base.handoff,replacesExisting:true,options:[base.handoff.options[0]]}});
 await act(async()=>{root=create(renderCard(single,async(...args)=>{calls.push(args);return {accepted:true}}))});
 try{
  const text=JSON.stringify(root.toJSON());
  assert.match(text,/replaces existing key/i);
  const allowBtn=root.root.find(el=>el.type==='button'&&el.props['data-decision']==='allow');
  assert.equal(allowBtn.props.disabled,false);
  await act(async()=>allowBtn.props.onClick());
  assert.deepEqual(calls,[['approval.respond',{
   sessionId:'chat-1',
   id:'provider-handoff:req-1',
   decision:'allow',
   optionId:'openai-main',
   expectedRequestHash:'hash-abc-123',
  }]]);
 }finally{await act(async()=>root.unmount())}
});

test('missing requestHash disables both Share and Decline and submits nothing',async()=>{
 const calls=[];let root;
 await act(async()=>{root=create(renderCard(makeApproval({requestHash:''}),async(...args)=>{calls.push(args);return {accepted:true}}))});
 try{
  const allowBtn=root.root.find(el=>el.type==='button'&&el.props['data-decision']==='allow');
  const denyBtn=root.root.find(el=>el.type==='button'&&el.props['data-decision']==='deny');
  assert.equal(allowBtn.props.disabled,true);
  assert.equal(denyBtn.props.disabled,true);
  assert.deepEqual(calls,[]);
 }finally{await act(async()=>root.unmount())}
});

test('settled provider-handoff rows appear in approvalGroups history and PermissionHistory',async()=>{
 const session={approvals:[
  {id:'provider-handoff:r1',status:'allow',handoffOutcome:'granted',prompt:'Shared OpenAI with Vigil (clu)'},
  {id:'provider-handoff:r2',status:'retired',handoffOutcome:'unknown',prompt:'Uncertain handoff to Agent Instance'},
 ]};
 const groups=approvalGroups(session);
 assert.equal(groups.pending.length,0);
 assert.equal(groups.history.length,2);
 let root;
 await act(async()=>{root=create(React.createElement(PermissionHistory,{session}))});
 try{
  const text=JSON.stringify(root.toJSON());
  assert.match(text,/Key shared once/);
  assert.match(text,/Key handoff outcome unknown/);
 }finally{await act(async()=>root.unmount())}
});
