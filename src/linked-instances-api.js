import {request} from './api.js';

const routes=new Set(['list','offer','join','status','revoke']);
export const LINK_INVITATION_MAX=1100;
export function linkInvitation(text){
 if(typeof text!=='string'||text.length>LINK_INVITATION_MAX)return null;
 const code=text.trim();
 return /^amp-link-v1\.[A-Za-z0-9_-]+$/.test(code)?code:null;
}

const identity=value=>typeof value==='string'&&value.length>0&&value.length<=128;
const linkRecord=value=>value&&identity(value.grantId)&&identity(value.instanceId)&&
 ['incoming','outgoing'].includes(value.direction)&&value.scope==='status'&&
 typeof value.revoked==='boolean'&&(value.origin===null||typeof value.origin==='string');
const valid={
 list:value=>identity(value.instanceId)&&Array.isArray(value.links)&&value.links.every(linkRecord)&&
  Array.isArray(value.origins)&&value.origins.every(origin=>typeof origin==='string'),
 offer:value=>!!linkInvitation(value.code)&&Number.isFinite(value.expiresAt),
 // Direction follows the status request: the joiner sends it, the
 // invitation creator receives it.
 join:value=>linkRecord(value)&&value.direction==='outgoing'&&!value.revoked,
 revoke:value=>linkRecord(value)&&value.revoked,
 status:(value,body)=>value.instanceId===body.instanceId&&['online','offline'].includes(value.availability),
};

export async function linkedInstancesRequest(route,body={},signal){
 if(!routes.has(route))throw new TypeError('Unknown linking operation.');
 const receipt=await request('/api/linked-instances/v1/'+route,{
  method:'POST',body,signal,cache:'no-store',redirect:'error',
 });
 const result=receipt?.result;
 const inconsistentJoin=route==='join'&&((receipt?.accepted!==undefined&&receipt.accepted!==true)||
  receipt?.error!=null||receipt?.code!=null);
 if(inconsistentJoin||!result||typeof result!=='object'||!valid[route](result,body)){
  throw Object.assign(Error('Linking response was not confirmed.'),{unconfirmed:true});
 }
 return result;
}

// Set up another Linux computer (#2393). Action names, arguments and result
// fields are the host's remoteInstall.* contract. SSH runs on the host with its
// own identity; no key or password passes through this client.
const operationPhases=new Set(['queued','running','ready','failed','rolled_back']);
const installMode=value=>value==='install_and_link'||value==='link_only';
const text=value=>typeof value==='string'&&value.length>0;
const operationRecord=value=>value&&text(value.operationId)&&operationPhases.has(value.phase);
// Exactly the host's remoteInstall.apply arguments. An absent account, port or
// release is the same as null in the reviewed plan.
const applyKeys=new Set(['confirmationToken','target','user','port','mode','hostKeySha256','publicOrigin','recipeVersion','recipeSha256']);
const optional=value=>value??null;
// Confirm sends plan.apply, so each value must equal the one that is shown.
const reviewedApply=({apply,...plan})=>text(apply?.confirmationToken)&&Object.keys(apply).every(key=>applyKeys.has(key))&&
 apply.target===plan.target&&optional(apply.user)===optional(plan.user)&&optional(apply.port)===optional(plan.port)&&
 apply.mode===plan.mode&&apply.publicOrigin===plan.publicOrigin&&apply.hostKeySha256===plan.security.hostKeySha256&&
 (plan.mode==='install_and_link'
  ?text(plan.recipe?.version)&&text(plan.recipe.sha256)&&apply.recipeVersion===plan.recipe.version&&apply.recipeSha256===plan.recipe.sha256
  :optional(apply.recipeVersion)===null&&optional(apply.recipeSha256)===null);
const validInstall={
 discover:value=>Array.isArray(value.candidates)&&value.candidates.every(row=>row&&text(row.host)&&typeof row.alreadyLinked==='boolean'),
 probe:value=>text(value.target)&&['trusted','unknown','mismatch'].includes(value.hostKeyStatus)&&
  typeof value.probed==='boolean'&&Array.isArray(value.notes),
 // The reviewed plan and the exact arguments it asks to apply must agree. It also
 // keeps the checked host key, and trusts a new one only when the person did.
 plan:(value,args)=>installMode(value.mode)&&text(value.publicOrigin)&&text(value.security?.hostKeySha256)&&
  Number.isFinite(value.expiresAt)&&Array.isArray(value.steps)&&reviewedApply(value)&&
  (!args.knownHostKeySha256||value.security.hostKeySha256===args.knownHostKeySha256)&&
  (!value.security.newHostKey||args.trustNewHostKey===true),
 apply:operationRecord,
 status:(value,args)=>args.operationId?operationRecord(value)&&value.operationId===args.operationId:
  Array.isArray(value.operations)&&value.operations.every(operationRecord),
};

export async function remoteInstallRequest(name,args={},signal){
 if(!Object.hasOwn(validInstall,name))throw new TypeError('Unknown remote setup operation.');
 const receipt=await request('/api/actions',{
  method:'POST',body:{action:'remoteInstall.'+name,args,id:crypto.randomUUID()},signal,cache:'no-store',redirect:'error',
 });
 const result=receipt?.result;
 if(receipt?.accepted!==true||!result||typeof result!=='object'||!validInstall[name](result,args)){
  throw Object.assign(Error('Remote setup response was not confirmed.'),{unconfirmed:true});
 }
 return result;
}
