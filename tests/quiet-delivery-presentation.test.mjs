// Dependency-free evidence + source-wiring checks only, NOT React/DOM/browser proof.
// The maintained component suites and quiet-delivery-browser.mjs own rendering.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {inputStatus} from '../src/input-status.js';

const source=async name=>readFile(new URL('../src/'+name,import.meta.url),'utf8');
const input=await source('input-status.jsx'),delivery=await source('message-delivery.jsx'),actions=await source('message-actions.jsx');
test('quiet presentation does not discard exact evidence or reinterpret execution unknown as delivery failure',()=>{
 for(const phase of ['working','included','queued','waiting','done','failed','unknown']){
  const evidence={version:1,inputId:'fixture-input',phase,basis:'observed',startedAt:100,updatedAt:142};
  const message={role:'user',inputId:'fixture-input',delivery:{status:'accepted'},inputStatus:evidence};
  const before=structuredClone(message);
  assert.deepEqual(inputStatus(message),evidence);
  assert.deepEqual(message,before);
 }
 assert.equal(inputStatus({role:'user',inputId:'fixture-input',delivery:{status:'accepted'}}).phase,'received');
});
test('display-only evidence still requires its exact unambiguous native binding',()=>{
 const row={role:'user',displayOnly:true,nativeInputId:'fixture-input',inputStatus:{version:1,inputId:'fixture-input',phase:'failed',basis:'generation'}};
 assert.equal(inputStatus(row).phase,'failed');
 for(const patch of [{nativeInputAmbiguous:true},{inputId:'other'},{nativeInputId:undefined},{inputStatus:{...row.inputStatus,inputId:'other'}},{via:'peer'}])
  assert.equal(inputStatus({...row,...patch}),null);
});
test('source wiring: per-message execution presentation is one host receipt, without a success disclosure or timer',()=>{
 assert.match(input,/const status=receiptStatus\(message,\{latest\}\)/);
 assert.match(input,/if\(!status\)return null/);
 assert.match(input,/if\(status\.kind!=='problem'\)/);
 assert.doesNotMatch(input,/setInterval|workingDuration|Added to context|Model inclusion and execution|This input’s turn finished|Observed context insertion/);
 assert.match(input,/ConversationFailure/);
 assert.match(input,/Report this problem/);
});
test('source wiring: confirmed steering success is quiet only after recovery hooks have been called',()=>{
 const guard=delivery.indexOf("if(steering&&['applied','next_turn'].includes(steering.disposition))return null");
 assert.ok(guard>delivery.indexOf('useEffect(()=>{'));
 assert.ok(guard>delivery.indexOf('const resend=async'));
 assert.doesNotMatch(delivery,/Added to the active run|Received for the next turn|Live direction applied/);
 assert.match(delivery,/checked\?\.sourceSteering===sourceSteering/);
});
test('source wiring: ordinary pending delivery uses one concise indicator, update wait remains explicit, and held stays not sent',()=>{
 assert.match(delivery,/\['sending','queued'\]\.includes\(report\?\.delivery\|\|delivery\?\.status\)/);
 assert.match(delivery,/queued_for_update[^\n]*Saved · waiting for the app update\. You do not need to send it again\./);
 assert.match(delivery,/if\(sending\|\|steering&&\['sending','queued'\]\.includes\(steering.disposition\)\)return <span[^>]*role="status">.*Sending…<\/span>/);
 assert.match(delivery,/Not sent/);
 assert.doesNotMatch(delivery,/Preparing chat|Sending live direction|Accepted; applying|Received by the active run/);
});
test('source wiring: uncertainty checks, explicit retry safeguards, and ordinary footer controls remain',()=>{
 for(const text of ['usePendingDeliveryCheck','confirmUncertain:true','oneTimeAllowance','Close delivery item','Dismiss warning','Check delivery','The earlier attempt may have run'])
  assert.ok(delivery.includes(text),text);
 for(const text of ['Copy message as Markdown','MessageInteractions','Edit message','a-message-date','<InputStatus','<MessageDelivery'])
  assert.ok(actions.includes(text),text);
});
test('source wiring: not_saved keeps only the eligible close/dismiss escape without inventing saved payload',()=>{
 assert.match(delivery,/const warningEscape=unresolved\|\|!steering&&report\?\.delivery==='not_saved'/);
 assert.match(delivery,/const closeable=!!localDelivery&&!active&&warningEscape/);
 assert.match(delivery,/const dismissible=!localDelivery&&!!storageKey&&!active&&warningEscape/);
 assert.match(delivery,/originalSubmission\|\|saved&&report\.delivery!=='not_saved'/);
});
test('source wiring: confirmation and resend are bound to current evidence, not an unqualified boolean',()=>{
 assert.match(delivery,/confirm===retrySource/);
 assert.match(delivery,/useEffect\(\(\)=>\{setConfirm\(null\)\},\[retrySource\]\)/);
 assert.match(delivery,/guard\.source!==retrySource/);
 assert.match(delivery,/confirmed\?!guard\.confirmationOpen:!guard\.knownFailure/);
 assert.match(delivery,/!oneTimeAllowance&&!active&&!steering&&!heldSource/);
});