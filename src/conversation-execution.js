/** Keep Cancel available for exact unfinished execution retained by the host. */
export function retainedExecution(session){
 if(!session?.id||session.externalAgent||!['pausing','paused','resuming'].includes(session.status))return false;
 const interruption=session.interruptionRevision??0;
 if(!Number.isSafeInteger(interruption)||interruption<0)return false;
 const execution=session.execution,turn=execution?.turns?.find(row=>row.id===execution.currentTurnId);
 if(!turn||turn.endedAt||typeof turn.generationId!=='string'||!turn.generationId)return false;
 const saved=session.executionSuspension;
 return !!(saved&&saved.generationId===turn.generationId&&saved.interruptionRevision===interruption
  &&typeof saved.epoch==='string'&&saved.epoch&&saved.state===session.status
  &&(session.status!=='paused'||turn.phase==='paused'));
}
