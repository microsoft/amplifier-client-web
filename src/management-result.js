import {request} from './api.js';

// Read one accepted management command's retained outcome. A result that is not
// published yet is absent, not failed: return null and never repeat the command.
export async function readManagementResult(id,{signal,read=request,limit=2}={}){
 const path='/managementResults/'+id.replaceAll('~','~0').replaceAll('/','~1');
 let result;
 try{result=await read('/api/state/detail?'+new URLSearchParams({path,limit:String(limit)}),{signal})}
 catch(error){
  if(error.status===400&&error.message==='Invalid request: That state path does not exist.')return null;
  throw error;
 }
 if(result.path!==path||result.type!=='object'||result.nextOffset!==null)return null;
 const value=Object.fromEntries((result.items||[]).map(item=>[item.key,item.value]));
 return ['ready','error'].includes(value.phase)?value:null;
}
