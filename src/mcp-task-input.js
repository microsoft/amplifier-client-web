// Public metadata only. Stable input IDs are owned by the host, and "submitted"
// is its evidence that an answer has left the unsent Tasks batch. Operation
// revisions or an update ACK alone cannot establish that fact.
export function taskInputState(operation,attempt){
 const inputs=operation.pendingInputs||[operation.pendingInput].filter(Boolean);
 const acknowledged=new Set(operation.task?.submittedInputIds||[]);
 const batch=inputs.filter(input=>!acknowledged.has(input.id)&&(['accepted','declined','cancelled'].includes(input.status)||
  input.mode==='url'&&['opened','completed'].includes(input.status))).map(({id,revision,mode})=>({id,revision,mode}));
 const sameAttempt=attempt?.action==='smartTools.taskUpdate'&&attempt.operationId===operation.id&&attempt.taskId===operation.task?.taskId&&attempt.serverId===operation.serverId&&attempt.sessionId===operation.sessionId;
 const observed=!!sameAttempt&&attempt.batch.length>0&&operation.revision>attempt.revision;
 const acknowledgedBatch=observed&&attempt.batch.every(sent=>acknowledged.has(sent.id));
 const submitted=observed&&
  attempt.batch.every(sent=>inputs.some(input=>input.id===sent.id&&input.mode===sent.mode&&input.status==='submitted'&&input.revision>sent.revision));
 // "submitted" rows may reflect a pre-dispatch replay fence. For an uncertain
 // request use only the host's retained successful-ACK witness, never an empty
 // input list or a later GET that merely clears outcomeUnknown.
 const unresolved=attempt?.action==='smartTools.taskUpdate'&&!!attempt.unknown&&!(acknowledgedBatch&&operation.task?.outcomeUnknown===false);
 // Overlap is intentionally by stable ID, not a regenerated local identity or
 // the entire outstanding-input set. A stale A response must not fence new B,
 // and adding B to a still-unconfirmed A batch must not permit replaying A.
 const overlapping=!!sameAttempt&&batch.some(input=>attempt.batch.some(sent=>sent.id===input.id));
 const waiting=!!sameAttempt&&!(acknowledgedBatch||!attempt.unknown&&submitted);
 return {batch,submitted,acknowledged:acknowledgedBatch,unresolved,overlapping,waiting,
  ready:operation.continuation?.status==='ready'&&batch.length>0};
}