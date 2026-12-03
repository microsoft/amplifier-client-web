import test from 'node:test';
import assert from 'node:assert/strict';
import {inputStatus,statusLabel,workingDuration} from '../src/input-status.js';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {InputStatus}=await server.ssrLoadModule('/src/input-status.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;test.after(()=>server.close());
const message={role:'user',inputId:'one',delivery:{status:'accepted'}};
test('host receipt never claims read, working, or completion',()=>{
 assert.deepEqual(inputStatus(message),{inputId:'one',phase:'received',basis:'delivery'});
 assert.equal(statusLabel(inputStatus(message)),'Received');
 assert.equal(inputStatus({...message,delivery:undefined}).phase,'unknown');
 assert.equal(inputStatus({...message,inputStatus:{version:1,inputId:'one',phase:'unknown',basis:'no_evidence'}}).phase,'received');
 assert.equal(inputStatus({...message,nativeInputId:'other'}),null);
 assert.equal(inputStatus({...message,role:'assistant'}),null);
 assert.equal(inputStatus({...message,displayOnly:true}),null);
 assert.equal(inputStatus({role:'user',text:'legacy'}),null);
});
test('only versioned exact input evidence controls status; unrelated or malformed data cannot',()=>{
 for(const status of [{version:1,inputId:'other',phase:'done',basis:'generation'}, {version:2,inputId:'one',phase:'done',basis:'generation'}, {version:1,inputId:'one',phase:'read',basis:'guess'}, {version:1,inputId:'one',phase:'working'}]){
  assert.equal(inputStatus({...message,inputStatus:status}).phase,'received');
 }
 for(const phase of ['working','waiting','queued','included','done','failed','unknown']){
  const inputStatusRecord={version:1,inputId:'one',phase,basis:'observed'};
  assert.equal(inputStatus({...message,inputStatus:inputStatusRecord}).phase,phase);
 }
});
test('saved native rows expose only exact nonambiguous versioned host evidence',()=>{
 const saved={role:'user',displayOnly:true,nativeInputId:'native',delivery:{status:'accepted'}};
 for(const phase of ['working','waiting','queued','included','done','failed','unknown']){
  const evidence={version:1,inputId:'native',phase,basis:'observed',startedAt:100,updatedAt:142};
  assert.deepEqual(inputStatus({...saved,inputStatus:evidence}),evidence);
  assert.deepEqual(inputStatus({...saved,inputId:'native',inputStatus:evidence}),evidence);
 }
 const inputStatusRecord={version:1,inputId:'native',phase:'working',basis:'execution_observed'};
 for(const [name,patch] of [
  ['missing evidence',{}],
  ['unbound evidence',{nativeInputId:undefined,inputStatus:inputStatusRecord}],
  ['canonical id alone',{nativeInputId:undefined,inputId:'native',inputStatus:inputStatusRecord}],
  ['blank native id',{nativeInputId:'',inputStatus:inputStatusRecord}],
  ['whitespace native id',{nativeInputId:' ',inputStatus:{...inputStatusRecord,inputId:' '}}],
  ['non-string native id',{nativeInputId:42,inputStatus:{...inputStatusRecord,inputId:42}}],
  ['ambiguous binding',{nativeInputAmbiguous:true,inputStatus:inputStatusRecord}],
  ['conflicting binding',{inputId:'other',inputStatus:inputStatusRecord}],
  ['observation',{observation:{source:'amplifier-delegate'},inputStatus:inputStatusRecord}],
  ['peer via',{via:'peer',inputStatus:inputStatusRecord}],
  ['peer origin',{inputOrigin:'peer',inputStatus:inputStatusRecord}],
  ['assistant',{role:'assistant',inputStatus:inputStatusRecord}],
  ...[
   {inputId:'other'}, {version:undefined}, {version:2}, {phase:'read'}, {basis:undefined}, {basis:42}, {basis:''}, {basis:' '}, {basis:'no_evidence'},
  ].map(correction=>[JSON.stringify(correction),{inputStatus:{...inputStatusRecord,...correction}}]),
 ])assert.equal(inputStatus({...saved,...patch}),null,name);
 // Without a positive host record neither a receipt nor its absence fabricates status.
 assert.equal(inputStatus({...saved,delivery:undefined}),null);
});
test('delivery recovery and steering retain their existing UI independently',()=>{
 for(const status of ['sending','failed','held','queued_for_update','unknown'])assert.equal(inputStatus({...message,delivery:{status}}),null);
 assert.equal(inputStatus({...message,delivery:undefined,steering:{disposition:'queued'}}),null);
 assert.equal(inputStatus({role:'user',nativeInputId:'native',inputStatus:{version:1,inputId:'native',phase:'working',basis:'execution'}}).phase,'working');
});
test('timer starts only at observed execution and stops on terminal or disconnected evidence',()=>{
 const status={phase:'working',startedAt:100,updatedAt:142};
 assert.equal(workingDuration(status,165),'1:05');
 assert.equal(workingDuration(status,165,false),'0:42');
 assert.equal(workingDuration({...status,phase:'done',endedAt:150},999),'0:50');
 assert.equal(workingDuration({...status,startedAt:null}),null);
 assert.equal(workingDuration({...status,endedAt:90}),null);
 assert.match(statusLabel(status,false),/last observed/);
 assert.equal(statusLabel({phase:'done'}),'Turn finished');
});

test('ordinary successful and non-actionable execution observations render no message status or disclosure',async()=>{
 for(const phase of ['received','working','included','queued','waiting','done','unknown']){
  for(const connected of [true,false])for(const current of [true,false]){
   const row=phase==='received'?message:{...message,inputStatus:{version:1,inputId:'one',phase,basis:'observed',startedAt:100,updatedAt:142}};
   const before=structuredClone(row);let root;
   await act(async()=>{root=create(React.createElement(InputStatus,{message:row,connected,current}))});
   assert.equal(root.toJSON(),null,`${phase}/${connected}/${current}`);
   assert.deepEqual(row,before);
   await act(async()=>root.unmount());
  }
 }
});

test('a held live direction is a delivery outcome, not a failed turn',async()=>{
 // The host reports a held Send now as phase failed on the basis steering_failed.
 // No response ran for it; MessageDelivery says "Not sent" with the host's reason.
 const held={role:'user',inputId:'one',delivery:{status:'failed'},
  steering:{generationId:'generation-one',disposition:'held',mode:'native',reason:'No active native response is ready for live direction.'},
  inputStatus:{version:1,inputId:'one',generationId:'generation-one',phase:'failed',basis:'steering_failed',updatedAt:10}};
 assert.equal(inputStatus(held),null);
 let root;
 await act(async()=>{root=create(React.createElement(InputStatus,{message:held,sessionId:'chat',state:{view:{}},act:async()=>({accepted:true}),onRetry(){}}))});
 assert.equal(root.toJSON(),null,'A held direction shows no failed turn, report or Retry of its own');
 // A turn that really failed keeps its label, its report and Retry, also when
 // the message carries a steering record.
 const failed={...held,delivery:{status:'accepted'},steering:{...held.steering,disposition:'applied'},
  inputStatus:{...held.inputStatus,basis:'generation'}};
 assert.equal(statusLabel(inputStatus(failed)),'Turn failed');
 await act(async()=>root.update(React.createElement(InputStatus,{message:failed,sessionId:'chat',state:{view:{}},act:async()=>({accepted:true}),onRetry(){}})));
 const text=JSON.stringify(root.toJSON());
 assert.match(text,/Turn failed/);assert.match(text,/Report this problem/);assert.match(text,/Retry/);
 // Other steering outcomes that the host reports are untouched.
 assert.equal(inputStatus({...held,delivery:{status:'accepted'},steering:{...held.steering,disposition:'applied'},
  inputStatus:{...held.inputStatus,phase:'included',basis:'steering_context'}}).phase,'included');
 assert.equal(inputStatus({...held,inputStatus:{...held.inputStatus,phase:'unknown',basis:'steering_unknown'}}).phase,'unknown');
 await act(async()=>root.unmount());
});
test('exact request-local failure details remain available without replay or current chat error state',async()=>{
 const failure={category:'provider',summary:'This request failed.',guidance:'Check the selected model.',errorType:'ProviderError',generationId:'generation-one',inputId:'one',exceptionChain:[{type:'ProviderError'}]};
 const row={...message,inputStatus:{version:1,inputId:'one',generationId:'generation-one',phase:'failed',basis:'generation',failure}};
 const calls=[];let root;
 await act(async()=>{root=create(React.createElement(InputStatus,{message:row,current:false,sessionId:'chat',state:{view:{feedbackDraft:{title:'Existing draft',body:'Kept text',includeDiagnostics:true}}},act:async(...args)=>{calls.push(args);return {accepted:true}}}))});
 const text=JSON.stringify(root.toJSON());
 assert.match(text,/This request failed/);assert.match(text,/generation-one/);assert.match(text,/Technical details/);
 assert.match(text,/Report this problem/);
 assert.equal(root.root.findAllByType('button').length,1);
 await act(async()=>root.root.findByType('button').props.onClick());
 assert.deepEqual(calls,[['view.update',{patch:{panel:'feedback',feedbackDraft:{title:'Existing draft',body:'Kept text',includeDiagnostics:false,failureContext:{sessionId:'chat',inputId:'one',generationId:'generation-one'}}}}]]);
 // A later completed input must not inherit the earlier failure or offer replay.
 await act(async()=>root.update(React.createElement(InputStatus,{message:{...message,inputStatus:{...row.inputStatus,phase:'done',failure:undefined}}})));
 assert.doesNotMatch(JSON.stringify(root.toJSON()),/This request failed|Report a problem|Turn failed/);
 await act(async()=>root.unmount());
});

test('historical report cannot replace a pending submission or run without an exact reference',async()=>{
 const row={...message,inputStatus:{version:1,inputId:'one',phase:'failed',basis:'generation',generationId:'one-generation'}};
 for(const props of [{state:{view:{feedbackDraft:{pending:{requestId:'saved'}}}}},{sessionId:undefined},{message:{...row,inputStatus:{...row.inputStatus,generationId:undefined}}}]){
  let root;const calls=[];
  await act(async()=>{root=create(React.createElement(InputStatus,{message:row,sessionId:'chat',act:async(...args)=>calls.push(args),...props}))});
  const button=root.root.findByType('button');assert.equal(button.props.disabled,true);
  await act(async()=>button.props.onClick());assert.deepEqual(calls,[]);
  await act(async()=>root.unmount());
 }
});

test('a retried turn leaves no old failure in the ordinary view; a later real failure appears',async()=>{
 const failed={...message,inputStatus:{version:1,inputId:'one',phase:'failed',basis:'generation_failed',generationId:'old',
  failure:{summary:'Old failure',guidance:'Old guidance',category:'provider'}}};let root;
 await act(async()=>{root=create(React.createElement(InputStatus,{message:failed,onRetry:()=>{},retryConfirmation:true}))});
 assert.match(JSON.stringify(root.toJSON()),/Old failure/);
 for(const phase of ['working','done']){
  await act(async()=>root.update(React.createElement(InputStatus,{message:{...message,inputStatus:{version:1,inputId:'one',phase,basis:'observed',generationId:'new'}}})));
  assert.equal(root.toJSON(),null);
 }
 await act(async()=>root.update(React.createElement(InputStatus,{message:{...failed,inputStatus:{...failed.inputStatus,generationId:'new',failure:{summary:'New failure',category:'provider'}}},onRetry:()=>{}})));
 assert.match(JSON.stringify(root.toJSON()),/New failure/);assert.doesNotMatch(JSON.stringify(root.toJSON()),/Old failure|Old guidance|Completed actions/);
 await act(async()=>root.unmount());
});
