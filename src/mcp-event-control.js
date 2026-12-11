// A command's admission is not its outcome. Only this exact pre-effect host
// rejection permits another explicit action; progress and generic failure do not.
export function eventControlOperation(pending,row,operations=[]){
 if(!pending?.operationId||pending.subscriptionId!==row.id||pending.serverId!==row.serverId||
    pending.sessionId!==row.sessionId||!Number.isSafeInteger(pending.expectedRevision))return null;
 const records=Array.isArray(operations)?operations:Object.values(operations||{});
 return records.find(operation=>operation.id===pending.operationId&&operation.action===pending.action&&
  operation.target?.subscriptionId===pending.subscriptionId&&
  operation.target?.expectedRevision===pending.expectedRevision)||null;
}

export function eventControlRejected(operation){
 return operation?.status==='failed'&&operation.requestState==='not_sent'&&
  operation.failureReason==='observation_changed';
}