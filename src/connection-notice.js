// Transport interruption is distinct from a server rejection. A reconnect does
// not prove that a mutation whose acknowledgement was lost actually succeeded.
export const RECONNECT_GRACE_MS=60*1000;
export function transportFailure(error){return error?.code==='transport_unavailable'}
const transientActions=new Set(['view.update','attention.read','shell.view.update','updates.check','updates.diagnostics']);
const restartActions=new Set(['updates.install','updates.waitForIdle','updates.safeResume','updates.forceRestart']);
export function updateRestarting(updates={}){
 const failed=!!updates.error||['error','interrupted'].includes(updates.phase)||updates.pendingRestart?.requestStatus==='rejected';
 return !failed&&(!!updates.pendingRestart||updates.activation==='installing'||updates.phase==='activating');
}
export function noticeFailure(error,state={}){
 // Presentation/read acknowledgements never need a sticky mutation warning.
 // Do not weaken the API's unknown-effect receipt or retry the original request.
 if(transientActions.has(error.requestAction))return null;
 return {...error,unconfirmed:error.unconfirmed,requestAction:error.requestAction,
  hostInstanceId:state.client?.hostInstanceId,
  updateRestart:updateRestarting(state.updates)&&restartActions.has(error.requestAction)};
}
export function retainUnconfirmed(previous,next){
 if(!next)return previous;
 if(previous?.unconfirmed&&!next?.unconfirmed)return previous;
 return next;
}
export function afterReconnect(failure,state={}){
 if(!failure?.unconfirmed||transientActions.has(failure.requestAction))return null;
 // A new host settles restart transport feedback, not arbitrary user mutations.
 if(failure.updateRestart&&failure.hostInstanceId&&state.client?.hostInstanceId&&failure.hostInstanceId!==state.client.hostInstanceId)return null;
 return failure;
}
export function connectionNotice({connected,updates={},failure,delayed=false}){
 const updating=updateRestarting(updates);
 if(failure&&(transientActions.has(failure.requestAction)||failure.updateRestart&&updating))failure=null;
 if(!connected||failure&&!failure.unconfirmed)return {
  error:delayed,
  title:delayed?'Unable to reconnect to Amplifier':updating?'Updating Amplifier—reconnecting…':'Reconnecting to Amplifier…',
  detail:delayed?'The connection has not recovered after one minute. Check the server status or retry. This tab will keep trying to reconnect.':updating?'The app is restarting to finish the update. This tab will reconnect automatically.':'This tab will reconnect automatically.',
  retry:delayed,
 };
 if(failure?.unconfirmed)return {title:'An action could not be confirmed',detail:'The connection was interrupted before confirmation arrived. Check the latest state before retrying; nothing was automatically repeated.',dismiss:true};
 return null;
}
