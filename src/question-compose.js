import {viewStorageFor} from './view-storage.js';
import {parseQuestionFields,validateFieldValues} from './question-fields.js';
// Question-private intake. Encoding stays in the shared readAttachment helper;
// only host-confirmed metadata and unresolved upload identities survive reload.
export const QUESTION_TEXT_LIMIT=8000;
// Match the host's Unicode string length, not UTF-16 storage units.
export const questionTextLength=text=>Array.from(text).length;
export const QUESTION_FILE_LIMIT=8;
export const QUESTION_FILE_BYTES=32*1024*1024;

export function questionComposeScope(state,sessionId,question,resume,authentication={generation:0,baseline:null}){
 const client=state.client?.id||'local',host=state.client?.hostInstanceId||globalThis.location?.origin||'local',historyScope=state.client?.historyScope||null;
 const baseline=authentication.baseline,authenticated=!!historyScope&&baseline?.host===host&&baseline?.scope===historyScope&&baseline.generation===authentication.generation;
 const draftClient=authenticated&&resume?.clientId===client&&resume.hostInstanceId===host&&resume.historyScope===historyScope?resume.questionRecoveryClientId:client;
 return {host,client,draftClient,historyScope,authGeneration:authentication.generation,authenticated,sessionId,questionId:question.id,contentRevision:question.contentRevision||1};
}
// Authentication generation fences live work, not durable identity: its counter
// restarts on page load. Confirmed host/account + resumed tab namespace retain
// recovery across reload without admitting another account's records.
export const questionComposeKey=scope=>JSON.stringify(['amplifier.questionDraft.v3',scope.host,scope.historyScope,scope.draftClient||scope.client,scope.sessionId,scope.questionId,scope.contentRevision]);
export const legacyQuestionComposeKey=scope=>JSON.stringify(['amplifier.questionDraft.v1',scope.host,scope.sessionId,scope.questionId,scope.contentRevision]);
export const questionMediaArgs=scope=>({sessionId:scope.sessionId,questionId:scope.questionId,contentRevision:scope.contentRevision});
export function questionDraftStorage(owner=globalThis){try{return viewStorageFor(owner)}catch{return undefined}}
export function questionPreviewItems(items,clientId){
 // Never restore preview URLs from private browser storage. Only fresh scoped
 // host metadata is eligible, and pending GETs require the originating client.
 return items.filter(file=>file.url===`/api/attachments/${file.id}`).map(file=>({...file,url:file.url+'?clientId='+encodeURIComponent(clientId)}));
}

export function readQuestionDraft(storage,key,legacyKey){
 try{
  const raw=storage?.getItem(key);
  if(raw!==null&&raw!==undefined){const draft=JSON.parse(raw);return draft?.version===2&&typeof draft.text==='string'?{text:draft.text,corrupt:false}:{text:'',corrupt:true};}
  return {text:legacyKey?storage?.getItem(legacyKey)||'':'',corrupt:false};
 }catch{return {text:'',corrupt:true};}
}
export function writeQuestionDraft(storage,key,legacyKey,text){
 if(!storage)throw Error('Draft storage unavailable');
 if(text)storage.setItem(key,JSON.stringify({version:2,text}));
 else storage.removeItem(key);
 if(legacyKey)storage.removeItem(legacyKey);
}
const commandId=value=>typeof value==='string'&&/^[A-Za-z0-9:_-]{1,100}$/.test(value);
const attachmentId=value=>typeof value==='string'&&/^[a-f0-9]{32}$/.test(value);
export function readQuestionAnswer(storage,key,scope,question){
 try{
  const raw=storage?.getItem(key);
  if(raw===null||raw===undefined)return {request:null,corrupt:false};
  const saved=JSON.parse(raw),args=saved?.args;
  const binding=commandId(saved?.id)&&args?.id===scope.questionId&&args?.sessionId===scope.sessionId&&Number.isInteger(args.expectedRevision)&&args.expectedRevision>0;
  const permitted=args&&Object.keys(args).every(key=>['sessionId','id','expectedRevision','text','optionId','attachmentIds','values'].includes(key));
  const ids=args?.attachmentIds,files=ids===undefined||Array.isArray(ids)&&ids.length<=QUESTION_FILE_LIMIT&&new Set(ids).size===ids.length&&ids.every(attachmentId);
  const parsedFields=parseQuestionFields(question.fields);
  if(parsedFields.present&&!parsedFields.valid)return {request:null,corrupt:true};
  const structured=parsedFields.present&&args?.values!==undefined&&args?.optionId===undefined&&args?.text===undefined&&ids===undefined&&validateFieldValues(parsedFields.fields,args.values,{strict:true}).ok;
  const choice=!parsedFields.present&&typeof args?.optionId==='string'&&question.options.some(row=>row.id===args.optionId)&&args.text===undefined&&args.values===undefined&&ids===undefined;
  const text=!parsedFields.present&&question.allowFreeText&&args?.optionId===undefined&&args?.values===undefined&&typeof args?.text==='string'&&questionTextLength(args.text)<=QUESTION_TEXT_LIMIT&&files&&(!!args.text.trim()||ids?.length>0);
  if(!binding||!permitted||!files||!choice&&!text&&!structured)return {request:null,corrupt:true};
  return {request:{id:saved.id,args,uncertain:true},corrupt:false};
 }catch{return {request:null,corrupt:true};}
}

// dispatch may throw a later /api/state refresh failure after an admitted write.
// Only the action endpoint (or a proven before-post refusal) settles that write.
export const questionActionRefused=error=>error?.accepted===false&&!error?.unconfirmed&&(error.beforePost===true||error.requestPath==='/api/actions');
const confirmedFailure=questionActionRefused;
const receiptError=receipt=>Object.assign(Error('The file operation could not be confirmed.'),{accepted:receipt?.accepted,requestPath:'/api/actions'});
const metadata=file=>({id:file.id,name:file.name,size:file.size,mime:file.mime,url:file.url,...(file.source?{source:file.source}:{}),...(file.preview?{preview:file.preview}:{}),...(file.sha256?{sha256:file.sha256}:{})});

export function createQuestionMedia({scope,dispatch,readFile,isCurrent=()=>true,canMutate=()=>true,storage,uuid=()=>crypto.randomUUID()}){
 const args=questionMediaArgs(scope),key=questionComposeKey(scope)+':uploads',listeners=new Set();
 let alive=true,queue=Promise.resolve(),state={ready:false,loading:false,items:[],rows:[],error:'',corrupt:false};
 try{
  const saved=scope.authenticated===false?[]:JSON.parse(storage?.getItem(key)||'[]');
  if(!Array.isArray(saved))throw Error('Invalid recovery set');
  const seen=new Set();
  for(const row of saved){
   if(!row||!commandId(row.uploadId)||seen.has(row.uploadId)||row.removeId!==undefined&&!attachmentId(row.removeId)||
    row.name!==undefined&&typeof row.name!=='string'||row.size!==undefined&&(!Number.isFinite(row.size)||row.size<0)||
    row.status!==undefined&&!['uploading','unknown','checking','removing','remove-unknown'].includes(row.status)){
    state.corrupt=true;continue;
   }
   seen.add(row.uploadId);
   state.rows.push({uploadId:row.uploadId,name:row.name||'File',size:row.size||0,...(row.removeId?{removeId:row.removeId}:{}),status:row.removeId?'remove-unknown':'unknown'});
  }
 }catch{state.corrupt=true;}
 if(state.corrupt)state.error='Some saved file recovery data could not be read. Existing files and unconfirmed uploads are kept; nothing was retried.';
 const current=()=>alive&&isCurrent();
 function publish(patch){
  if(!current())return;
  state={...state,...patch};
  try{
   const unresolved=state.rows.filter(row=>['uploading','unknown','checking','removing','remove-unknown'].includes(row.status)).map(({uploadId,name,size,removeId})=>({uploadId,name,size,...(removeId?{removeId}:{})}));
   if(!state.corrupt){if(unresolved.length)storage?.setItem(key,JSON.stringify(unresolved));else storage?.removeItem(key);}
  }catch{state={...state,error:'This browser could not retain upload recovery across reload. Keep this page open.'};}
  listeners.forEach(fn=>fn());
 }
 const rowPatch=(row,patch)=>publish({rows:state.rows.map(item=>item===row?{...row,...patch}:item)});
 function result(receipt){
  if(receipt?.accepted!==true)throw receiptError(receipt);
  const value=receipt.result;
  if(value?.sessionId!==args.sessionId||value?.questionId!==args.questionId||value?.contentRevision!==args.contentRevision||!Array.isArray(value.attachments))
   throw Error('The file reply belongs to a different question. Nothing was applied.');
  return value.attachments.map(metadata);
 }
 async function load(){
  if(!current()||state.loading||state.rows.some(row=>['reading','uploading','queued','checking','removing'].includes(row.status)))return;
  publish({loading:true,error:''});
  try{const items=result(await dispatch('question.attachment.list',args,{feedback:false,propagateError:true}));publish({items,ready:true});}
  catch{publish({error:'Files could not be checked. Check files before attaching or submitting.'});}
  finally{publish({loading:false});}
 }
 async function upload(row){
  if(!current())return;
  // Re-find the live row: a queued batch never captures another batch's snapshot.
  row=state.rows.find(item=>item.uploadId===row.uploadId);
  if(!row||!['queued','failed'].includes(row.status)||!row.file)return;
  rowPatch(row,{status:'reading'});row=state.rows.find(item=>item.uploadId===row.uploadId);
  let posted=false;
  try{
   const base64=await readFile(row.file);
   if(!current())return;
   rowPatch(row,{status:'uploading'});row=state.rows.find(item=>item.uploadId===row.uploadId);
   posted=true;
   const items=result(await dispatch('question.attachment.add',{...args,uploadId:row.uploadId,name:row.file.name,base64,...(row.file.attachmentSource?{source:row.file.attachmentSource}:{})},{id:row.uploadId,feedback:false,propagateError:true}));
   if(current())publish({items,rows:state.rows.filter(item=>item.uploadId!==row.uploadId)});
  }catch(error){rowPatch(row,{status:!posted||confirmedFailure(error)?'failed':'unknown'});}
 }
 function add(files){
  if(!current()||state.corrupt||!canMutate()||!state.ready||state.loading||state.rows.some(row=>['unknown','checking','removing','remove-unknown'].includes(row.status)))return;
  const selected=Array.from(files||[]);
  if(!selected.length)return;
  if(state.items.length+state.rows.length+selected.length>QUESTION_FILE_LIMIT){publish({error:'Attach up to 8 files to this answer.'});return;}
  if(selected.some(file=>!file.size||file.size>QUESTION_FILE_BYTES)){publish({error:'Choose nonempty files up to 32 MB each.'});return;}
  const rows=selected.map(file=>({uploadId:uuid(),name:file.name,size:file.size,status:'queued',file}));
  publish({rows:[...state.rows,...rows],error:''});
  for(const row of rows)queue=queue.then(()=>upload(row),()=>upload(row));
  return queue;
 }
 async function check(uploadId){
  const row=state.rows.find(item=>item.uploadId===uploadId);
  if(!current()||row?.status!=='unknown')return;
  rowPatch(row,{status:'checking'});
  try{
   const receipt=await dispatch('question.attachment.status',{...args,uploadId},{feedback:false,propagateError:true});
   if(receipt?.accepted!==true)throw receiptError(receipt);
   const value=receipt.result;
   if(value?.sessionId!==args.sessionId||value?.questionId!==args.questionId||value?.contentRevision!==args.contentRevision)throw Error('Different question');
   if(value.status==='attached'||value.status==='removed'){
    if(!current())return;
    // Fetch the complete authoritative set, never trust a URL from local storage.
    const items=result(await dispatch('question.attachment.list',args,{feedback:false,propagateError:true}));
    publish({items,rows:state.rows.filter(item=>item.uploadId!==uploadId)});
   }else throw Error('Unconfirmed'); // not_found is NOT proof that an in-flight POST cannot arrive.
  }catch{rowPatch(state.rows.find(item=>item.uploadId===uploadId),{status:'unknown'});}
 }
 function retry(uploadId){
  const row=state.rows.find(item=>item.uploadId===uploadId);
  if(row?.status!=='failed'||!row.file||!current()||!canMutate())return;
  rowPatch(row,{status:'queued'});
  queue=queue.then(()=>upload(row),()=>upload(row));
  return queue;
 }
 function discard(uploadId){
  const row=state.rows.find(item=>item.uploadId===uploadId);
  if(row?.status==='failed')publish({rows:state.rows.filter(item=>item!==row)});
 }
 async function remove(id){
  if(!current()||state.corrupt||!canMutate()||state.loading||state.rows.some(row=>!['failed','remove-unknown'].includes(row.status)))return;
  let row=state.rows.find(item=>item.removeId===id);
  if(row&&row.status!=='remove-unknown')return;
  row=row||{uploadId:uuid(),removeId:id,name:state.items.find(item=>item.id===id)?.name||'File'};
  const uncertain=row.status==='remove-unknown';
  publish({rows:[...state.rows.filter(item=>item.removeId!==id),{...row,status:'removing'}],error:''});
  try{
   const items=result(await dispatch('question.attachment.remove',{...args,id},{id:row.uploadId,feedback:false,propagateError:true}));
   publish({items,rows:state.rows.filter(item=>item.removeId!==id)});
  }catch(error){
   const rejected=!uncertain&&confirmedFailure(error);
   publish({rows:rejected?state.rows.filter(item=>item.removeId!==id):state.rows.map(item=>item.removeId===id?{...item,status:'remove-unknown'}:item),error:rejected?'The file was not removed. Try removing it again.':'File removal is unconfirmed. Confirm removal before submitting.'});
  }
 }
 return {
  subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn);},getSnapshot:()=>state,
  load,add,check,retry,discard,remove,
  reportError:error=>publish({error}),
  activate(){alive=true;},
  // Invalidate synchronously on layout cleanup. Already admitted bytes remain
  // in the original host's private custody; late encoding cannot start a post.
  dispose(){alive=false;listeners.clear();},
 };
}