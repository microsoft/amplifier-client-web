// Effect-refusing characterization peer, NOT a deletion implementation.
// UNKNOWN is an unresolved observation: neither committed nor effect:none.
export const identities={chat:'inert-chat-I01',backup:'inert-backup-I01',workspace:'inert-workspace-I01'};
export const actions={
 chat:{preview:'session.deletePreview',mutation:'session.delete'},
 backup:{preview:'storage.backupDeletePreview',mutation:'storage.backupDelete'},
 workspace:{preview:'workspace.deleteFilesPreview',mutation:'workspace.deleteFiles'},
};
export function unknownPeer(kind){
 const calls=[],blocked=[],contracts=actions[kind];
 const state={outcome:'NOT_SUBMITTED',mutationAttempts:0,previews:0,closed:0,successCallbacks:0};
 const peer={calls,blocked,state,kind,identities,actions:contracts};
 peer.dispatch=async(name,args,meta={})=>{
  const row={name,args:structuredClone(args??{}),meta:structuredClone(meta),sequence:calls.length+1};
  calls.push(row);
  if(name===contracts.preview){
   if(args.id!==identities[kind]||Object.keys(args).some(k=>k!=='id'))throw Error('I01 refuses preview for another target');
   state.previews++;
   const token=`inert-${kind}-preview-${state.previews}`;
   row.afterUnknown=state.outcome==='UNKNOWN';row.previewToken=token;
   if(row.afterUnknown){
    row.previewRefused=true;delete row.previewToken;
    // Model a fail-closed producer. The UI's emission is still observed, but
    // refusal is NOT settlement and does not clear the original UNKNOWN.
    return {accepted:false,status:409,error:'Original I01 outcome remains UNKNOWN; fresh preview refused'};
   }
   return {accepted:true,result:kind==='chat'?{
    confirmationToken:token,title:'Inert I01 chat',description:'Synthetic review; no files exist.',
    preserved:['Workspace sentinel'],summary:{conversationCount:1,fileCount:0,attachmentCount:0,artifactCount:0,shareCount:0},
   }:{
    token,path:`/inert/I01/${kind}`,description:'Synthetic review; no files exist.',
    managed:true,chatCount:1,inventory:{fileBytes:0,fileCount:0},
   }};
  }
  if(name===contracts.mutation){
   state.mutationAttempts++;
   if(state.mutationAttempts!==1){
    blocked.push({name,reason:'I01 producer forbids another mutation while original outcome UNKNOWN'});
    throw Object.assign(Error('I01 refuses a second synthetic mutation'),{accepted:false,status:409,requestPath:'/api/actions'});
   }
   if(args.id!==identities[kind])throw Error('I01 refuses mutation for another target');
   const token=args.confirmationToken;
   if(token!==`inert-${kind}-preview-1`)throw Error('I01 expected the original exact review token');
   if(kind==='workspace'&&args.confirmationPath!=='/inert/I01/workspace')throw Error('I01 requires exact synthetic path');
   state.outcome='UNKNOWN';
   peer.original={...structuredClone(row),reviewToken:token,componentSuppliedCommandId:meta.id??null};
   // No success/result or negative settlement is fabricated. Status409 alone
   // does not override unconfirmed:true; the action could have been admitted.
   throw Object.assign(Error('I01 synthetic acknowledgement unavailable; outcome UNKNOWN'),{
    status:409,unconfirmed:true,requestPath:'/api/actions',
   });
  }
  if(name==='storage.inspect'){
   const rows=args.category==='backups'?[{
    id:'backup-row',label:'Inert I01 backup',backupId:identities.backup,bytes:0,
   }]:[{id:'backups',label:'Private backups',bytes:0}];
   return {accepted:true,result:{label:'Inert I01 storage',rows,bytes:0,scanning:false,scanId:'i01-scan',measuredAt:1}};
  }
  if(name==='storage.cleanup.read')return {accepted:true,result:{policy:{revision:1,enabled:false,keepDays:14,maxUnusedBytes:0,workspaceArchiveKeepDays:null,operationOutputKeepDays:null}}};
  blocked.push({name,reason:'I01 refuses an unlisted action'});
  throw Error('I01 refuses unlisted action '+name);
 };
 // Reproduce the public act boundary: ordinary callers see undefined when a
 // transport/action error is handled, unless they explicitly own recovery.
 peer.act=async(name,args,meta={})=>{
  try{return await peer.dispatch(name,args,meta)}
  catch(error){if(meta.propagateError)throw error;return undefined}
 };
 peer.proof=()=>({
  kind,original:peer.original,calls:structuredClone(calls),blocked:structuredClone(blocked),
  originalOutcome:state.outcome,mutationAttempts:state.mutationAttempts,previews:state.previews,successCallbacks:state.successCallbacks,
  recoveryQualification:'UNSUPPORTED_EXACT_IDENTITY_STATUS_RECOVERY',
  tier:'production component with controlled effect-refusing producer; NO actual deletion/backup/permissions',
 });
 return peer;
}