import {feedbackDiagnostics} from './feedback-diagnostics';
import React,{useEffect,useRef,useState} from 'react';
import {ExternalLink,Send,Plus,Paperclip,File,X,Image as ImageIcon} from 'lucide-react';
import {ResultNotice} from './settings-ui';
import './feedback.css';
import {readItems} from './attention';
import {FeedbackFollowup} from './feedback-followup';
import {FeedbackExcerpt} from './feedback-excerpt';
import {FeedbackReconcile} from './feedback-lifecycle';

const empty=()=>({title:'',body:'',category:'bug',includeDiagnostics:false,attachments:[],confirmExcerpts:false,confirmedExcerpts:[],uploadDestination:null,confirmedFiles:[]});
const sizeLabel=bytes=>bytes<1024?`${bytes} B`:bytes<1024*1024?`${Math.ceil(bytes/1024)} KB`:`${(bytes/(1024*1024)).toFixed(1)} MB`;
const encodeFile=file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(new Error('Could not read this file.'));reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.readAsDataURL(file)});
function githubUrl(value){
 if(typeof value!=='string')return null;
 try{const url=new URL(value);return url.protocol==='https:'&&url.hostname==='github.com'&&!url.port&&!url.username&&!url.password?url.href:null}catch{return null}
}
function repositoryName(value){
 if(typeof value==='string')return value;
 if(value&&typeof value==='object')return value.full_name||value.fullName||value.name||null;
 return null;
}
function issueReceipt(value){
 const issue=value?.issue&&typeof value.issue==='object'?value.issue:value;
 const url=githubUrl(issue?.url||issue?.html_url||issue?.issueUrl);
 let number=issue?.number??issue?.issueNumber;
 if(typeof number==='string'&&/^\d+$/.test(number))number=Number(number);
 if(!Number.isSafeInteger(number)||number<1)number=null;
 let repository=repositoryName(issue?.repository||issue?.repositoryName||value?.browserHandoff?.repository);
 if(url){
  const parts=new URL(url).pathname.split('/').filter(Boolean);
  if(!repository&&parts.length>=2)repository=`${parts[0]}/${parts[1]}`;
  if(!number){const match=/^issues\/(\d+)$/.exec(parts.slice(2).join('/'));if(match)number=Number(match[1])}
 }
 return {url,number,repository};
}
function submissionResult(response,requestId){
 if(response?.accepted!==true)return null;
 const outer=response.result;
 if(!outer||typeof outer!=='object'||Array.isArray(outer))return null;
 const nested=outer.submission&&typeof outer.submission==='object'&&!Array.isArray(outer.submission)?outer.submission:{};
 const report=outer.report??nested.report;
 const browserHandoff=outer.browserHandoff??nested.browserHandoff??report?.browserHandoff;
 return {requestId:outer.requestId||nested.requestId||requestId,
  ...(report?{report}:{}),...(browserHandoff?{browserHandoff}:{})};
}
function responseMessage(value,fallback){
 const candidates=[value?.error?.message,value?.error,value?.message];
 return candidates.find(text=>typeof text==='string'&&text.trim())||fallback;
}
function responseError(value,fallback){
 const error=Error(responseMessage(value,fallback));
 for(const key of ['accepted','status','code','unconfirmed','beforePost'])if(value?.[key]!==undefined)error[key]=value[key];
 return error;
}
function definitiveRefusal(error){
 if(error?.unconfirmed===true)return false;
 if(error?.beforePost===true)return true;
 return error?.accepted===false&&(error.status==null||Number.isInteger(error.status)&&error.status>=400&&error.status<500&&error.status!==408);
}
function missingSubmission(error){
 return error?.status===404&&error?.unconfirmed!==true&&error?.accepted!==true;
}
function submissionPayload(source,state){
 return {requestId:crypto.randomUUID(),title:source.title,body:source.body,category:source.category,includeDiagnostics:source.includeDiagnostics===true,
  ...(source.failureContext?{failureContext:source.failureContext}:{}),
  ...(source.includeDiagnostics===true?{deviceDiagnostics:feedbackDiagnostics(state)}:{}),
  confirmExcerpts:source.confirmExcerpts===true,confirmedExcerpts:source.confirmedExcerpts||[],
  ...(source.uploadDestination?{uploadDestination:source.uploadDestination,confirmedFiles:source.confirmedFiles||[]}:{}),
  attachmentIds:(source.attachments||[]).map(row=>row.id)};
}
async function submitFeedbackRequest({source,state,act,save,readSubmission,allowRetry,setError,onAccepted,onDefinitiveRefusal}){
 const existing=source.pending;
 if(existing&&!allowRetry){
  const status=await readSubmission(existing.requestId,'manual',{force:true});
  if(status?.phase==='missing')setError('No submission record was found. You can retry the same request or start new feedback.');
  else if(status?.phase!=='ready')setError('Submission status could not be checked. No new submission was sent.');
  else setError('The report is saved, but its live submission status is not available. No new submission was sent.');
  return;
 }
 const payload=existing||submissionPayload(source,state);
 let saved=!!existing;
 try{
  if(!existing){await save({...source,pending:payload});saved=true}
  const response=await act('feedback.submit',payload);
  if(response?.accepted===false)throw responseError(response,'The submission was not accepted.');
  if(response?.accepted===true)onAccepted?.(payload.requestId);
  if(response?.accepted!==true){
   const checked=await readSubmission(payload.requestId,'unknown',{force:true});
   setError(checked?.phase==='missing'?'No submission record was found. You can retry the same request or start new feedback.':'The submission was not acknowledged. Checking its status; it will not be sent again automatically.');
  }
 }catch(error){
  if(!saved){setError(responseMessage(error,'The submission request could not be saved. Nothing was submitted. Reconnect and try again.'));return}
  if(definitiveRefusal(error)){await onDefinitiveRefusal(source,error);return}
  const checked=await readSubmission(payload.requestId,'unknown',{force:true});
  setError(checked?.phase==='missing'?'No submission record was found. You can retry the same request or start new feedback.':'The submission was not acknowledged. Checking its status; it will not be sent again automatically.');
 }
}
// Only mounted/retiring editors own draft writes. A report-opening handoff waits
// for their ordinary saves, including a final save delayed past unmount.
const draftEditors=new Set();
export async function openProblemReport(state,act,failureContext=null){
 const editors=[...draftEditors];
 if(editors.some(editor=>editor.submitting?.()))throw Error('Finish checking the existing report before starting another.');
 await Promise.all(editors.map(editor=>editor.flush()));
 const draft=editors.findLast(editor=>editor.edited())?.value()||state?.view?.feedbackDraft||{};
 if(draft.pending||editors.some(editor=>editor.submitting?.()))throw Error('Finish checking the existing report before starting another.');
 const response=await act('view.update',{patch:{panel:'feedback',feedbackDraft:{...draft,includeDiagnostics:false,failureContext}}});
 if(response?.accepted!==true)throw Error('Could not open the report. Nothing was submitted.');
 return response;
}
export function FeedbackPanel({state,act,open=state.view?.panel==='feedback'}){
 const shared=state.view?.feedbackDraft;
 const selectedSession=useRef(state.selectedSessionId);selectedSession.current=state.selectedSessionId;
 const alive=useRef(true);useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
 const [draft,setDraft]=useState(()=>shared||empty()),[busy,setBusy]=useState(false),[error,setError]=useState(''),[uploading,setUploading]=useState(false),[dragging,setDragging]=useState(false),[retryUpload,setRetryUpload]=useState(null),[readiness,setReadiness]=useState(null),[submissionCheck,setSubmissionCheck]=useState(null);
 const current=useRef(draft),submitting=useRef(false),fileInput=useRef(null),staging=useRef(false),dirty=useRef(false),timer=useRef(null),saving=useRef(null);
 const attachmentWork=useRef(null);
 const edited=useRef(false);
 const submissionReads=useRef(new Map()),submissionVersions=useRef(new Map()),liveSubmissionState=useRef(new Map());
 const lastReceiptId=useRef(null);
 useEffect(()=>{
  if(!open){setReadiness(null);return}
  let live=true;setReadiness({phase:'checking'});
  Promise.resolve().then(()=>act('feedback.readiness',{})).then(response=>{
   if(!live)return;
   const value=response?.result;
   setReadiness(response?.accepted===true&&value&&typeof value.available==='boolean'?value:null);
  }).catch(()=>{if(live)setReadiness(null)});
  return()=>{live=false};
 },[open]);
 useEffect(()=>{
  const editor={flush:settleDraft,value:()=>current.current,edited:()=>edited.current,submitting:()=>submitting.current};
  draftEditors.add(editor);
  return()=>{clearTimeout(timer.current);void settleDraft().catch(()=>{}).finally(()=>draftEditors.delete(editor))};
 },[]);
 useEffect(()=>{
  if(!shared||dirty.current||submitting.current)return;
  const changed=JSON.stringify(shared.attachments)!==JSON.stringify(current.current.attachments);
  current.current=changed?{...shared,confirmExcerpts:false,confirmedExcerpts:[],uploadDestination:null,confirmedFiles:[]}:shared;
  setDraft(current.current);
  // The authoritative SSE update can arrive before the compact staging ACK.
  // Clear consent on that path too, rather than relying on response.state.
  if(changed){edited.current=true;dirty.current=true;void flush().catch(()=>setError('The updated attachment list could not be saved.'))}
 },[shared]);
 const requests=state.feedback?.requests||[],pending=draft.pending;
 const stateResult=pending&&requests.find(item=>item.requestId===pending.requestId);
 const checkedSubmission=submissionCheck?.requestId===pending?.requestId?submissionCheck:null;
 if(stateResult&&['submitted','failed','unknown'].includes(stateResult.status))lastReceiptId.current=stateResult.requestId;
 const result=stateResult||(!pending&&requests.find(item=>item.requestId===lastReceiptId.current))||null;
 const missing=!!pending&&!stateResult&&checkedSubmission?.phase==='missing';
 const uncertain=!!pending&&!missing&&(!stateResult||stateResult.status==='unknown'||!['submitted','failed','queued','sending'].includes(stateResult.status));
 const shown=pending||draft;
 useEffect(()=>{if(stateResult&&['submitted','failed','unknown'].includes(stateResult.status))setError('')},[stateResult?.status]);
 function invalidateSubmission(requestId){
  if(!requestId)return;
  submissionVersions.current.set(requestId,(submissionVersions.current.get(requestId)||0)+1);
  for(const [key,entry] of submissionReads.current)if(entry.requestId===requestId)submissionReads.current.delete(key);
  setSubmissionCheck(current=>current?.requestId===requestId?null:current);
 }
 async function readSubmission(requestId,status='unknown',{force=false}={}){
  if(!requestId)return null;
  if(force)invalidateSubmission(requestId);
  const version=submissionVersions.current.get(requestId)||0;
  const inFlight=[...submissionReads.current.values()].find(row=>row.requestId===requestId&&row.version===version&&row.phase==='loading');
  if(inFlight)return inFlight.promise;
  const key=`${requestId}:${status}:${version}`;
  const cached=submissionReads.current.get(key);
  if(cached&&!force)return cached.promise;
  const entry={requestId,version,phase:'loading',promise:null};
  entry.promise=(async()=>{
   if(alive.current)setSubmissionCheck({requestId,status,phase:'loading',record:null});
   let outcome;
   try{
    const response=await act('feedback.submission',{requestId});
    if(response?.accepted===false)outcome={requestId,status,phase:missingSubmission(response)?'missing':'unavailable',record:null};
    else{
     const value=submissionResult(response,requestId);
     outcome={requestId,status,phase:value?'ready':'unavailable',record:value};
    }
   }catch(error){outcome={requestId,status,phase:missingSubmission(error)?'missing':'unavailable',record:null}}
   entry.phase='complete';
   if(alive.current&&(submissionVersions.current.get(requestId)||0)===version)setSubmissionCheck(outcome);
   return (submissionVersions.current.get(requestId)||0)===version?outcome:{requestId,status,phase:'stale',record:null};
  })();
  submissionReads.current.set(key,entry);
  return entry.promise;
 }
 useEffect(()=>{
  if(!stateResult)return;
  const signature=JSON.stringify([stateResult.status,stateResult.url,stateResult.issueUrl,stateResult.number,stateResult.issueNumber,
   stateResult.repository,stateResult.repositoryName,stateResult.submittedAt,stateResult.message]);
  if(liveSubmissionState.current.get(stateResult.requestId)===signature)return;
  liveSubmissionState.current.set(stateResult.requestId,signature);
  invalidateSubmission(stateResult.requestId);
 },[stateResult?.requestId,stateResult?.status,stateResult?.url,stateResult?.issueUrl,stateResult?.number,stateResult?.issueNumber,
  stateResult?.repository,stateResult?.repositoryName,stateResult?.submittedAt,stateResult?.message]);
 useEffect(()=>{
  if(!open||!pending||!stateResult||!['failed','unknown'].includes(stateResult.status))return;
  if(stateResult.report&&stateResult.browserHandoff)return;
  void readSubmission(stateResult.requestId,stateResult.status);
 },[open,pending?.requestId,stateResult?.requestId,stateResult?.status]);
 useEffect(()=>{
  if(stateResult?.status!=='submitted'||current.current.pending?.requestId!==stateResult.requestId)return;
  setRetryUpload(null);
  void save(empty()).catch(()=>setError('Feedback was sent, but the cleared draft could not be saved. Reconnect and try again.'));
 },[stateResult?.status,stateResult?.requestId]);
 const working=busy||['queued','sending'].includes(stateResult?.status),done=['submitted','failed','unknown'].includes(stateResult?.status);
 const frozen=!!pending||uploading||busy,preview=draft.previewId,selected=(draft.attachments||[]).filter(row=>!pending||pending.attachmentIds?.includes(row.id));
 const issues=state.feedback?.issuesUrl||'https://github.com/microsoft/amplifier-unified/issues';
 async function flush(){
  clearTimeout(timer.current);
  if(saving.current){await saving.current;return flush()}
  if(!dirty.current)return;
  const value=current.current;
  const job=act('view.update',{patch:{feedbackDraft:value}});saving.current=job;
  try{const response=await job;if(response?.accepted!==true)throw responseError(response,'The draft could not be saved.');if(current.current===value)dirty.current=false}
  finally{saving.current=null}
  if(dirty.current)return flush();
 }
 async function save(next){
  clearTimeout(timer.current);
  await flush();
  const job=act('view.update',{patch:{feedbackDraft:next}});saving.current=job;
  let response;
  try{response=await job}
  finally{if(saving.current===job)saving.current=null}
  if(response?.accepted!==true)throw responseError(response,'The draft could not be saved.');
  current.current=next;dirty.current=false;edited.current=true;setDraft(next);
 }
 function edit(patch){edited.current=true;setError('');current.current={...current.current,...patch};dirty.current=true;setDraft(current.current);clearTimeout(timer.current);timer.current=setTimeout(()=>flush().catch(()=>setError('The draft could not be saved. Reconnect and try again.')),250)}
 function attachmentStarted(){
  let finish;attachmentWork.current=new Promise(resolve=>finish=resolve);
  return()=>{attachmentWork.current=null;finish()};
 }
 async function settleDraft(){if(attachmentWork.current)await attachmentWork.current;await flush()}
 function setPreview(id){edit({previewId:id})}
 async function stageExcerpt(args){
  if(staging.current||current.current.pending)throw Error('Wait for the current attachment or submission to finish.');
  const finish=attachmentStarted();
  staging.current=true;setUploading(true);
  try{
   await flush();
   if(selectedSession.current!==args.id)throw Error('The selected conversation changed. Review its excerpt again.');
   const response=await act('feedback.excerpt.stage',args);
   if(!response?.result)throw Error('The excerpt was not attached. Check the same review again.');
   if(selectedSession.current===args.id)acceptDraft(response);
  }finally{staging.current=false;setUploading(false);finish()}
 }
 function acceptDraft(response){const next=response?.state?.view?.feedbackDraft;if(next){const changed=JSON.stringify(next.attachments)!==JSON.stringify(current.current.attachments);current.current={...current.current,attachments:next.attachments,...(changed?{confirmExcerpts:false,confirmedExcerpts:[],uploadDestination:null,confirmedFiles:[]}: {})};setDraft(current.current);if(changed){edited.current=true;dirty.current=true;void flush().catch(()=>setError('The updated attachment list could not be saved.'))}}}
 async function stageFiles(files,retry){
  if(staging.current||current.current.pending)return;
  const finish=attachmentStarted();
  staging.current=true;setUploading(true);setError('');setDragging(false);
  try{
   await flush();
   if(retry){acceptDraft(await act('feedback.attachment.add',retry));setRetryUpload(null)}
   for(const file of files){
    if(!file.size||file.size>8*1024*1024)throw new Error('Choose nonempty files up to 8 MB each.');
    const request={requestId:crypto.randomUUID(),name:file.name||'pasted-image.png',base64:await encodeFile(file)};
    try{acceptDraft(await act('feedback.attachment.add',request))}
    catch(error){setRetryUpload(request);throw error}
   }
  }catch(error){setError(error?.message||'The file could not be added. Check the draft and retry; it will not be added twice.')}
  finally{staging.current=false;setUploading(false);finish()}
 }
 async function removeFile(id){if(frozen||staging.current)return;const finish=attachmentStarted();staging.current=true;setUploading(true);setError('');try{await flush();acceptDraft(await act('feedback.attachment.remove',{id}));if(preview===id)setPreview(null)}catch(error){setError(error?.message||'The attachment could not be removed.')}finally{staging.current=false;setUploading(false);finish()}}
 function paste(event){const files=Array.from(event.clipboardData?.files||[]);if(files.length){event.preventDefault();event.stopPropagation();if(!frozen)stageFiles(files)}}
 function drop(event){if(!event.dataTransfer?.types?.includes('Files'))return;event.preventDefault();event.stopPropagation();setDragging(false);if(!frozen)stageFiles(Array.from(event.dataTransfer.files||[]))}
 async function handleDefinitiveRefusal(source,error){
  const refusal=responseMessage(error,'The submission was refused.');
  const {pending:_pending,...editable}=source;
  current.current=editable;dirty.current=true;edited.current=true;setDraft(editable);
  try{await flush();setError(refusal)}
  catch{setError(`${refusal} The pending marker could not be cleared from saved draft state. Your draft is still editable; reconnect to save it.`)}
 }
 async function submit(event){
  event.preventDefault();if(submitting.current||staging.current||working||done||retryUpload)return;
  submitting.current=true;setBusy(true);setError('');
  try{
   const source=current.current;
   await submitFeedbackRequest({source,state,act,save,readSubmission,
    allowRetry:!!source.pending&&missing&&!stateResult,setError,onAccepted:invalidateSubmission,onDefinitiveRefusal:handleDefinitiveRefusal});
  }finally{submitting.current=false;setBusy(false)}
 }
 async function startNew(discardUnconfirmed=false){
  if(busy||uploading||uncertain&&!discardUnconfirmed)return;
  lastReceiptId.current=null;
  setError('');setRetryUpload(null);setBusy(true);
  try{await save(empty())}catch{setError('Could not start a new draft. Reconnect and try again.')}
  finally{setBusy(false)}
 }
 const issue=issueReceipt(result),attachmentsUrl=githubUrl(result?.attachmentsUrl);
 const fetched=pending&&checkedSubmission?.record?.requestId===pending.requestId?checkedSubmission.record:null;
 const liveReport=stateResult?.report,report=liveReport||fetched?.report;
 const liveHandoff=stateResult?.browserHandoff,fetchedHandoff=fetched?.browserHandoff,
  browserHandoff=fetchedHandoff||report?.browserHandoff||liveHandoff;
 const cannotSubmit=[liveHandoff,fetchedHandoff,report?.browserHandoff].some(handoff=>handoff?.canSubmit===false);
 const submissionForDraft=pending?{requestId:pending.requestId,...(report?{report}:{}),
  ...(browserHandoff?{browserHandoff:{...browserHandoff,...(cannotSubmit?{canSubmit:false}:{})}}:{})}:null;
 const unavailableReadiness=readiness?.available===false&&readiness.reason==='gh-missing';
 const readinessAdvisory=readiness?.available===false&&['gh-error','gh-unauthenticated'].includes(readiness.reason);
 return <section className={`a-feedback${dragging?' is-dragging':''}`} data-part="feedback" onPaste={paste} onDrop={drop} onDragOver={event=>{if(event.dataTransfer?.types?.includes('Files')){event.preventDefault();event.stopPropagation();if(!frozen)setDragging(true)}}} onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget))setDragging(false)}}>
  <p>Send a bug report, idea, or question to <a href={issues} target="_blank" rel="noopener noreferrer">microsoft/amplifier-unified</a>. Direct submission uses the host’s GitHub CLI sign-in. You can also prepare a local report below and review it in your browser.</p>
  {readiness?.phase==='checking'&&<p className="a-feedback-readiness" role="status">Checking GitHub CLI sign-in on this computer…</p>}
  {readiness?.available===true&&<p className="a-feedback-readiness" role="status">GitHub CLI is ready for direct feedback submission.</p>}
  {unavailableReadiness&&<div className="a-feedback-readiness" role="status"><strong>Direct submission through GitHub CLI is not available on this computer.</strong>{readiness.message&&<p>{readiness.message}</p>}<p>Use the browser handoff below to review a prefilled GitHub issue before anything is posted.</p></div>}
  {readinessAdvisory&&<p className="a-feedback-readiness" role="status">{readiness.message||'Could not verify GitHub CLI; you can still try sending.'}</p>}
  {shown.failureContext&&<p role="status">Reporting the recorded request you selected. Optional diagnostics use that request’s saved evidence, not the latest chat failure.</p>}
  {(result||error||checkedSubmission?.phase==='loading')&&<div className="a-feedback-result">{result&&<ResultNotice phase={result.status==='submitted'?'success':['failed','unknown'].includes(result.status)?'error':'working'} message={result.message||'Feedback submission status received.'}/>} {!result&&checkedSubmission?.phase==='loading'&&<ResultNotice phase="working" message="Checking the saved submission status…"/>}{error&&<ResultNotice phase="error" message={error}/>} {issue.url&&<a className="a-feedback-link" href={issue.url} target="_blank" rel="noopener noreferrer">View issue{issue.number?` #${issue.number}`:''}{issue.repository?` · ${issue.repository}`:''} <ExternalLink size={14}/></a>} {result?.status==='unknown'&&<><a href={issues} target="_blank" rel="noopener noreferrer">Check repository issues <ExternalLink size={14}/></a>{attachmentsUrl&&<a href={attachmentsUrl} target="_blank" rel="noopener noreferrer">Check attachment branch <ExternalLink size={14}/></a>}</>}</div>}
  <form onSubmit={submit} data-action="feedback.submit">
   <label htmlFor="feedback-category">Type</label><select id="feedback-category" data-action="view.update" value={shown.category||'bug'} disabled={frozen} onChange={e=>edit({category:e.target.value})}><option value="bug">Bug report</option><option value="idea">Feature idea</option><option value="question">Question</option><option value="other">Other feedback</option></select>
   <label htmlFor="feedback-title">Title</label><input id="feedback-title" data-action="view.update" maxLength={200} required disabled={frozen} value={shown.title||''} onChange={e=>edit({title:e.target.value})} placeholder="A short description"/>
   <label htmlFor="feedback-body">Details</label><textarea id="feedback-body" data-action="view.update" maxLength={16000} rows={4} required disabled={frozen} value={shown.body||''} onChange={e=>edit({body:e.target.value})} placeholder="What happened, what you expected, or what you’d like to do…" aria-describedby={shown.category==='bug'?'feedback-reproduction-help':undefined}/>{shown.category==='bug'&&<p id="feedback-reproduction-help" className="a-caption">What action triggered it? Was this a new chat or an existing one? Describe what you expected, what happened, and whether it repeats. Leave out private conversation text and credentials.</p>}
   <div className="a-feedback-files" aria-label="Feedback attachments">
    <input ref={fileInput} type="file" multiple hidden disabled={frozen} aria-label="Choose feedback files" onChange={event=>{const files=Array.from(event.target.files||[]);event.target.value='';stageFiles(files)}}/>
    {!pending&&<button type="button" className="a-soft a-feedback-add-files" data-action="feedback.attachment.add" disabled={uploading||!!retryUpload} onClick={()=>fileInput.current?.click()}><Paperclip size={16}/>{uploading?'Adding files…':'Add files or images'}</button>}
    {!pending&&<p className="a-caption">Or drop files here, or paste an image. Up to 8 files, 8 MB each, 24 MB total.</p>}
    {!!selected.length&&<ul>{selected.map(row=><li key={row.id}>
     <button type="button" className="a-feedback-file-preview" data-action="view.update" disabled={uploading} aria-label={`Preview ${row.name}`} onClick={()=>setPreview(preview===row.id?null:row.id)}>{row.mime?.startsWith('image/')&&/^[a-f0-9]{32}$/.test(row.id)?<img src={`/api/attachments/${row.id}`} alt=""/>:<File size={22}/>}<span><strong>{row.name}</strong><small>{sizeLabel(row.size)} · {pending?'Included':row.excerpt?`Reviewed excerpt · ${row.excerpt.visibility}`:'Ready to include'}</small></span></button>
     {!pending&&<button type="button" className="a-icon" data-action="feedback.attachment.remove" aria-label={`Remove ${row.name}`} disabled={uploading} onClick={()=>removeFile(row.id)}><X size={16}/></button>}
    </li>)}</ul>}
    {selected.filter(row=>row.id===preview&&/^[a-f0-9]{32}$/.test(row.id)).map(row=><div className="a-feedback-preview" key={row.id}>{row.mime?.startsWith('image/')?<img src={`/api/attachments/${row.id}`} alt={`Preview of ${row.name}`}/>:<File size={32}/>}<a href={`/api/attachments/${row.id}`} download={row.name}>{row.mime?.startsWith('image/')?<ImageIcon size={14}/>:<File size={14}/>}Open {row.name}</a></div>)}
    {retryUpload&&<div className="a-feedback-upload-retry"><button type="button" className="a-soft" disabled={uploading} onClick={()=>stageFiles([],retryUpload)}>Check attachment: {retryUpload.name}</button><button type="button" className="a-soft" disabled={uploading} onClick={()=>{setRetryUpload(null);setError('')}}>Stop retrying</button></div>}
   </div>
   {selected.some(row=>!row.excerpt)&&<div>
    {!pending&&<button type="button" disabled={frozen} onClick={async()=>{try{await flush();const response=await act('feedback.destination',{});if(!alive.current)return;const hashes=new Map((response.files||[]).map(row=>[row.id,row.sha256]));edit({uploadDestination:response.result,confirmedFiles:[],attachments:current.current.attachments.map(row=>hashes.has(row.id)?{...row,sha256:hashes.get(row.id)}:row)})}catch{if(alive.current)setError('Could not check the file destination. Nothing was uploaded.')}}}>Review file destination</button>}
    {shown.uploadDestination&&<><p>Files will be stored in {shown.uploadDestination.repository} · {shown.uploadDestination.visibility==='public'?'Public — anyone can read these files':'Private — repository access required'}. Files remain in repository history. Visibility can change later; removing local files does not remove uploaded files.</p>
     <label><input type="checkbox" disabled={frozen} checked={JSON.stringify(shown.confirmedFiles||[])===JSON.stringify(selected.filter(row=>!row.excerpt).map(row=>({id:row.id,sha256:row.sha256})))} onChange={event=>edit({confirmedFiles:event.target.checked?selected.filter(row=>!row.excerpt).map(row=>({id:row.id,sha256:row.sha256})):[]})}/>Send the exact files listed above to this destination when I submit.</label></>}
   </div>}
   {!pending&&<FeedbackExcerpt state={state} act={act} frozen={frozen} onStage={stageExcerpt}/>}
   {selected.some(row=>row.excerpt)&&<label className="a-feedback-checkbox"><input type="checkbox" checked={shown.confirmExcerpts===true} disabled={frozen} onChange={e=>edit({confirmExcerpts:e.target.checked,confirmedExcerpts:e.target.checked?selected.filter(row=>row.excerpt).map(row=>({id:row.id,sha256:row.excerpt.sha256})):[]})}/>Include the reviewed conversation excerpts listed above when I send this feedback.</label>}
   <label className="a-feedback-checkbox"><input type="checkbox" data-action="view.update" checked={shown.includeDiagnostics===true} disabled={frozen} onChange={e=>edit({includeDiagnostics:e.target.checked})}/>Include reproduction diagnostics</label>
   {shown.includeDiagnostics===true&&<FeedbackDiagnostics key={stateResult?`receipt:${stateResult.requestId}`:JSON.stringify([state.selectedSessionId,shown.failureContext])} state={state} act={act} requestId={stateResult?.requestId} device={pending?.deviceDiagnostics} failureContext={shown.failureContext}/> }
   <p className="a-caption">Your text, selected diagnostics and the files listed above are sent when you submit. Files stay in repository history and are linked from the issue. Reviewed excerpts use the visibility shown during review; ordinary files use the destination and visibility you explicitly review; your GitHub sign-in needs repository Contents write access. Chats, paths, provider settings, and credentials are not attached automatically.</p>
   <div className="a-dialog-actions">
    {!done&&<button type="submit" className="a-primary" data-action="feedback.submit" disabled={working||uploading||!!retryUpload||!pending&&selected.some(row=>!row.excerpt)&&(!shown.uploadDestination||JSON.stringify(shown.confirmedFiles||[])!==JSON.stringify(selected.filter(row=>!row.excerpt).map(row=>({id:row.id,sha256:row.sha256}))))||selected.some(row=>row.excerpt)&&!shown.confirmExcerpts||!shown.title?.trim()||!shown.body?.trim()}><Send/>{working?'Sending…':pending?missing?'Retry same submission':'Check submission':'Send feedback'}</button>}
    {(done||pending&&!busy)&&!uncertain&&<button type="button" className="a-soft" data-action="view.update" onClick={()=>startNew()}><Plus/>New feedback</button>}
    {uncertain&&!busy&&<><p className="a-caption">Starting over discards this saved unconfirmed draft. It will not resend the earlier report.</p><button type="button" className="a-soft" data-action="view.update" onClick={()=>startNew(true)}><Plus/>Start new feedback</button></>}
   </div>
  </form>
  <LocalFeedbackReport draft={shown} state={state} act={act} working={working||uploading} uncertain={uncertain} readiness={readiness} submission={submissionForDraft} checkingSubmission={checkedSubmission?.phase==='loading'}/>
  {!!requests.filter(item=>item.requestId!==pending?.requestId).length&&<div className="a-feedback-recent"><h3>Submissions</h3>{requests.filter(item=>item.requestId!==pending?.requestId).map(row=>{const receipt=issueReceipt(row);return <div key={row.requestId} className="a-feedback-receipt"><strong>{row.title}</strong><ResultNotice phase={row.status==='submitted'?'success':['failed','unknown'].includes(row.status)?'error':'working'} message={row.message}/>{receipt.url&&<a href={receipt.url} target="_blank" rel="noopener noreferrer">View issue{receipt.number?` #${receipt.number}`:''}{receipt.repository?` · ${receipt.repository}`:''} <ExternalLink size={14}/></a>}<FeedbackDiagnostics state={state} act={act} requestId={row.requestId}/>{row.status==='unknown'&&<a href={issues} target="_blank" rel="noopener noreferrer">Check repository issues</a>}{(state.attention?.items||[]).filter(i=>i.requestId===row.requestId&&!i.read).map(i=><button key={i.id} className="a-link" type="button" data-action="attention.read" onClick={()=>readItems(act,[i])}>Mark reviewed</button>)}</div>})}</div>}
  <FeedbackReconcile state={state} act={act}/>
  <FeedbackFollowup state={state} act={act}/>
 </section>;
}

export function LocalFeedbackReport({draft,state,act,working=false,uncertain=false,readiness,submission,checkingSubmission=false}){
 const [report,setReport]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const flight=useRef(false),alive=useRef(true),owner=useRef(null);
 const identity=JSON.stringify([state.selectedSessionId,draft?.title,draft?.body,draft?.category,draft?.includeDiagnostics===true,draft?.failureContext,draft?.pending?.requestId||draft?.requestId]);
 if(owner.current?.identity!==identity)owner.current={identity};
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
 useEffect(()=>{setReport(null);setError('');setNotice('')},[identity]);
 async function prepare(){
  if(flight.current||working||uncertain||!draft?.title?.trim()||!draft?.body?.trim())return;
  const captured=owner.current;
  flight.current=true;setBusy(true);setError('');setNotice('');
  try{
   const response=await act('feedback.report',{title:draft.title,body:draft.body,category:draft.category||'bug',
    includeDiagnostics:draft.includeDiagnostics===true,...(draft.failureContext?{failureContext:draft.failureContext}:{}),...(draft.includeDiagnostics===true?{deviceDiagnostics:feedbackDiagnostics(state)}:{}),destination:'none'});
   if(response?.accepted!==true||response.result?.submitted!==false||typeof response.result.content!=='string')throw Error(response?.error||'The local report could not be prepared.');
   if(alive.current&&owner.current===captured)setReport({owner:captured,...response.result});
  }catch(error){if(alive.current&&owner.current===captured)setError(error.message||'The local report could not be prepared.')}
  finally{flight.current=false;if(alive.current)setBusy(false)}
 }
 const requestId=draft?.pending?.requestId||draft?.requestId;
 const savedContent=submission&&submission.requestId===requestId&&typeof submission.report?.content==='string'?submission.report.content:null;
 const current=savedContent!==null
  ?{owner:owner.current,content:savedContent,browserHandoff:submission.browserHandoff||submission.report?.browserHandoff}
  :report?.owner===owner.current?report:null;
 const handoff=current?.browserHandoff,repository=repositoryName(handoff?.repository);
 const canSubmit=handoff?.canSubmit===false?false:!uncertain||handoff?.canSubmit===true;
 const handoffUrl=handoff?githubUrl(handoff.url):current&&!uncertain?'https://github.com/microsoft/amplifier-unified/issues/new':null;
 const titlePrefilled=!!handoffUrl&&!!new URL(handoffUrl).searchParams.get('title')?.trim();
 const requiresClipboardPaste=handoff?.requiresClipboardPaste===true;
 return <section aria-label="Local feedback report"><h3>No host GitHub sign-in?</h3>
  <p>You can prepare a local report here without GitHub CLI. Nothing is posted here. Attachments and excerpts are not included; add them separately after reviewing the destination in your browser.</p>
  {uncertain&&!working&&<p role="alert">{canSubmit?'The host says this report can be submitted. Review the saved report and GitHub form before posting.':checkingSubmission?'Checking the earlier submission. Do not post this report again yet.':'The earlier submission is unconfirmed. Check its status before posting this report again.'}</p>}
  {handoff?.canSubmit===false&&!uncertain&&<p role="alert">The host has not authorized another submission for this report.</p>}
  {!current&&!uncertain&&<button type="button" className="a-soft" data-action="feedback.report" disabled={busy||working||!draft?.title?.trim()||!draft?.body?.trim()} onClick={prepare}>{busy?'Preparing report…':'Prepare local report'}</button>}
  {current&&<><label>Local report preview<textarea aria-label="Local feedback report preview" readOnly rows={10} value={current.content}/></label>
   {repository&&<p className="a-caption">Repository: {repository}</p>}
   {handoff?.disclosure&&<p className="a-feedback-disclosure">{handoff.disclosure}</p>}
   {requiresClipboardPaste&&canSubmit&&<p className="a-feedback-handoff-note">{titlePrefilled?'The issue title is prefilled, but the full report is not in the link. ':'The full report is not in the link. '}Copy the report below, open GitHub, and paste it into the issue body.</p>}
   {handoff?.fullBodyIncluded===true&&!requiresClipboardPaste&&canSubmit&&<p className="a-feedback-handoff-note">The full report is included in the prefilled GitHub issue. Review it before submitting.</p>}
   {handoff?.bodyTruncated===true&&canSubmit&&<p className="a-feedback-handoff-note">The report in the link is shortened. Copy or download this full report so no details are lost.</p>}
   {handoff?.redacted===true&&<p className="a-caption">{canSubmit?'Sensitive details were omitted from the GitHub link. They remain in this local preview; review it before copying or pasting.':'Sensitive details were omitted from the GitHub link. They remain in this local preview for your review.'}</p>}
   {uncertain&&!canSubmit&&<p role="alert">Do not submit this report again until the earlier delivery is verified.</p>}
   {!handoff&&canSubmit&&<p className="a-caption">This host did not provide a prefilled link. Copy or download the report, then paste it into the GitHub issue form.</p>}
   {canSubmit&&<div className="a-dialog-actions"><button type="button" className="a-soft" onClick={async()=>{const captured=owner.current;try{await navigator.clipboard.writeText(current.content);if(alive.current&&owner.current===captured)setNotice('Report copied. Nothing was submitted.')}catch{if(alive.current&&owner.current===captured)setError('Clipboard unavailable. Select and copy the report preview.')}}}>Copy report</button>
    <button type="button" className="a-soft" onClick={()=>{let url;try{url=URL.createObjectURL(new Blob([current.content],{type:'text/markdown'}));const link=document.createElement('a');link.href=url;link.download='amplifier-feedback.md';link.click();setNotice('Report download started. Nothing was submitted.')}catch{setError('Download unavailable. Select and copy the report preview.')}finally{if(url)setTimeout(()=>URL.revokeObjectURL(url),1000)}}}>Download report</button>
    {handoffUrl&&<a href={handoffUrl} target="_blank" rel="noopener noreferrer">{handoff?'Open prefilled issue in GitHub':'Open GitHub issue form'} <ExternalLink size={14}/></a>}
   </div>}
   {!uncertain&&<p className="a-caption">Nothing is sent automatically. Review the issue in your browser before submitting; GitHub sign-in and repository access may still be required.</p>}</>}
  {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
 </section>;
}


export function FeedbackDiagnostics({state,act,requestId,device,downloadable=false,failureContext}){
 const [result,setResult]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const loading=useRef(false),loaded=useRef(false),alive=useRef(true);
 const identity=JSON.stringify([state.selectedSessionId,requestId,failureContext]),owner=useRef(null);
 if(owner.current?.identity!==identity)owner.current={identity};
 useEffect(()=>{setResult(null);setError('');setNotice('');loaded.current=false},[identity]);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
 async function load(){
  if(loading.current)return;
  const captured=owner.current;
  loading.current=true;setBusy(true);setError('');
  try{
   const response=await act('feedback.diagnostics',requestId?{requestId}:{deviceDiagnostics:device||feedbackDiagnostics(state),...(failureContext?{failureContext}:{})});
   if(response?.accepted===false||!response?.result||typeof response.result!=='object'||Array.isArray(response.result))throw Error('Unavailable');
   if(alive.current&&owner.current===captured){setResult({owner:captured,value:response.result});loaded.current=true}
  }catch{if(alive.current&&owner.current===captured)setError('Diagnostics could not be loaded. Try Refresh.')}
  finally{loading.current=false;if(alive.current)setBusy(false)}
 }
 const current=result?.owner===owner.current?result.value:null;
 return <details data-part="feedback-diagnostics" onToggle={event=>{if(event.currentTarget.open&&!loaded.current)void load()}}>
  <summary>{requestId?'Submitted diagnostics':'Preview reproduction diagnostics'}</summary>
  {!requestId&&<p>Review the sanitized evidence below before including it in a report to <a href={state.feedback?.issuesUrl||'https://github.com/microsoft/amplifier-unified/issues'} target="_blank" rel="noopener noreferrer">microsoft/amplifier-unified</a>. Opening this preview does not upload it. Local conversation diagnostics are separate and are not attached automatically.</p>}
  <p className="a-caption">{requestId?'This is the snapshot saved when this submission was accepted.':failureContext?'Loads only when opened. The host checks the selected request reference; unavailable evidence is not replaced with a newer failure.':'Loads only when opened. This is a current preview; live status may change before you submit.'} Host active component generation does not prove which code a running worker loaded. Reported online views counts device reports, not live event-stream connections. No message text, workspace paths, raw logs, or credentials.</p>
  {busy&&<p role="status">Loading diagnostics…</p>}
  {error&&<p role="alert">{error}</p>}
  {current&&(current.diagnostics?<pre className="a-state-view">{JSON.stringify(current.diagnostics,null,2)}</pre>:<p>No diagnostics were saved with this submission.</p>)}
  <button type="button" className="a-soft" data-action="feedback.diagnostics" disabled={busy} onClick={()=>void load()}>Refresh diagnostics</button>
  {downloadable&&current?.diagnostics&&<div className="a-dialog-actions"><button type="button" className="a-soft" onClick={async()=>{try{await navigator.clipboard.writeText(JSON.stringify(current.diagnostics,null,2));setNotice('Diagnostics copied')}catch{setError('Clipboard unavailable. Select the report above and copy it.')}}}>Copy report</button><button type="button" className="a-soft" onClick={()=>{let url;setNotice('');setError('');try{url=URL.createObjectURL(new Blob([JSON.stringify(current.diagnostics,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='amplifier-diagnostics.json';link.click();setNotice('Report download started.')}catch{setError('Download unavailable. Select the report above and copy it.')}finally{if(url)setTimeout(()=>URL.revokeObjectURL(url),1000)}}}>Save report</button></div>}
  {notice&&<p role="status">{notice}</p>}
 </details>;
}


export function FeedbackNotice({state,act}){
 if(['feedback','activity'].includes(state.view?.panel))return null;
 const items=(state.attention?.items||[]).filter(i=>i.requestId&&!i.read&&!i.informational&&i.status!=='submitted');
 const pending=state.feedback?.requests?.find(r=>['queued','sending'].includes(r.status));
 const item=items[0],receipt=pending||state.feedback?.requests?.find(r=>r.requestId===item?.requestId);
 if(!receipt)return null;
 return <aside className="a-feedback-notice" aria-label="Feedback status"><div role="status"><ResultNotice phase={pending?'working':receipt.status==='submitted'?'success':'error'} message={pending?'Feedback received — sending in the background.':receipt.message}/></div><div className="a-feedback-notice-actions"><button type="button" className="a-link" data-action="view.update" onClick={()=>act('view.update',{patch:{panel:'feedback'}})}>View {pending?'status':'feedback'}</button>{receipt.url&&<a href={receipt.url} target="_blank" rel="noopener noreferrer">View issue <ExternalLink size={14}/></a>}{!pending&&item&&<button type="button" className="a-icon" aria-label="Dismiss feedback notification" data-action="attention.read" onClick={()=>readItems(act,[item])}><X size={16}/></button>}</div></aside>;
}
