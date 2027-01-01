import {isExternalOnlyConversation,isMixedConversation,nativeParticipantStatus} from './external-participants.js';

/** Keep Cancel available for exact unfinished execution retained by the host. */
export function retainedExecution(session){
 const status=isMixedConversation(session)?nativeParticipantStatus(session):session?.status;
 if(!session?.id||isExternalOnlyConversation(session)||!['pausing','paused','resuming'].includes(status))return false;
 const interruption=session.interruptionRevision??0;
 if(!Number.isSafeInteger(interruption)||interruption<0)return false;
 const execution=session.execution,turn=execution?.turns?.find(row=>row.id===execution.currentTurnId);
 if(!turn||turn.endedAt||typeof turn.generationId!=='string'||!turn.generationId)return false;
 const saved=session.executionSuspension;
 return !!(saved&&saved.generationId===turn.generationId&&saved.interruptionRevision===interruption
  &&typeof saved.epoch==='string'&&saved.epoch&&saved.state===status
  &&(status!=='paused'||turn.phase==='paused'));
}
