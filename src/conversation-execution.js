/** Public native execution projection. Never infer a continuation from history. */
export function executionControl(session){
 if(!session?.id||session.externalAgent)return null;
 const interruption=session.interruptionRevision??0;
 if(!Number.isSafeInteger(interruption)||interruption<0)return null;
 const execution=session.execution,turn=execution?.turns?.find(row=>row.id===execution.currentTurnId);
 if(!turn||turn.endedAt||typeof turn.generationId!=='string'||!turn.generationId)return null;
 const saved=session.executionSuspension;
 const matched=saved&&saved.generationId===turn.generationId&&saved.interruptionRevision===interruption
  &&typeof saved.epoch==='string'&&saved.epoch&&saved.state===session.status;
 const base={sessionId:session.id,interruptionRevision:interruption};
 let control;
 if(matched&&session.status==='paused'&&turn.phase==='paused')
  control={action:'conversation.resume',args:{...base,epoch:saved.epoch},label:'Resume',state:'paused',disabled:false};
 else if(matched&&['pausing','resuming'].includes(session.status))
  control={action:session.status==='pausing'?'conversation.pause':'conversation.resume',args:null,
   label:session.status==='pausing'?'Pausing…':'Resuming…',state:session.status,disabled:true};
 else if(session.executionSuspensionSupported===true&&['working','running'].includes(session.status)&&turn.phase==='running')
  control={action:'conversation.pause',args:{...base,generationId:turn.generationId},label:'Pause',state:'working',disabled:false};
 if(!control)return null;
 return {...control,key:JSON.stringify([session.id,session.workspace,session.workingDirectory,session.nativeIdentity,session.runtimeSessionId,
  session.executionRevision,interruption,turn.generationId,turn.runtimeOwnerId,control.state,saved?.epoch]),generationId:turn.generationId};
}

export function retainedExecution(session){
 return ['pausing','paused','resuming'].includes(executionControl(session)?.state);
}
