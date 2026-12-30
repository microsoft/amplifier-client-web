import React,{useEffect,useRef,useState} from 'react';
import {SessionLink} from './session-link.jsx';

// Single-chat deletion uses a concise, instant confirmation without a blocking
// pre-scan. Storage settings bulk/history cleanups (historySelection or
// detailedReview) keep the explicit token-reviewed scope flow.
export function ChatDelete({id,title,managed,act,cancel,onDeleted,onBusyChange,historySelection,detailedReview=false}){
 const reviewed=!!(historySelection||detailedReview);
 const [preview,setPreview]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[cleanupNotice,setCleanupNotice]=useState('');
 const generation=useRef(0),pending=useRef(false);
 useEffect(()=>{onBusyChange?.(busy);return()=>{onBusyChange?.(false)}},[busy,onBusyChange]);
 async function review(){
  const version=++generation.current;setPreview(null);setError('');setBusy(true);
  try{const receipt=await act(historySelection?'storage.historyDeletePreview':'session.deletePreview',historySelection||{id});
   if(!receipt?.accepted||!receipt.result?.confirmationToken)throw Error(receipt?.error||'Could not review this chat for deletion.');
   if(version===generation.current)setPreview(receipt.result);
  }catch(e){if(version===generation.current)setError(e.message)}
  finally{if(version===generation.current)setBusy(false)}
 }
 useEffect(()=>{
  if(!reviewed){generation.current++;setError('');setCleanupNotice('');setBusy(false);return()=>{generation.current++}}
  review();return()=>{generation.current++};
 },[id,reviewed]);
 async function remove(){
  if(pending.current||(reviewed&&!preview))return;
  const version=generation.current;pending.current=true;setBusy(true);setError('');
  try{
   const receipt=reviewed
    ?await act(historySelection?'storage.historyDelete':'session.delete',{...(historySelection||{id}),confirmationToken:preview.confirmationToken})
    :await act('session.delete',{id});
   if(!receipt?.accepted)throw Error(receipt?.error||'Could not delete this chat.');
   if(version===generation.current){
    onDeleted?.(receipt.result);
    if(receipt.result?.cleanupPending){
     setCleanupNotice(receipt.result.warning||'The chat has been removed. File cleanup is pending and will resume on the next restart.');
     setPreview(null);
    }else cancel();
   }
  }catch(e){if(version===generation.current){setError(e.message);if(reviewed)setPreview(null)}}
  finally{pending.current=false;if(version===generation.current)setBusy(false)}
 }

 if(!reviewed){
  const label=title?.trim()||'this chat';
  return <div className="a-chat-delete" aria-busy={busy}>
   {!cleanupNotice&&<>
    <p>Delete <strong>{label}</strong>?</p>
    <p className="a-caption">{managed
     ?'This permanently deletes this chat and its saved files. This cannot be undone.'
     :'This permanently deletes this chat history. Your workspace files won\u2019t be touched. This cannot be undone.'}</p>
   </>}
   {cleanupNotice&&<p role="status">{cleanupNotice}</p>}
   {error&&<p role="alert" className="a-danger">{error}</p>}
   <div className="a-dialog-actions">
    <button type="button" className="a-soft" data-action="view.update" disabled={busy} onClick={cancel}>{cleanupNotice?'Close':'Cancel'}</button>
    {!cleanupNotice&&<button type="button" className="a-soft a-danger" data-action="session.delete" disabled={busy} onClick={remove}>{busy?'Deleting\u2026':'Delete'}</button>}
   </div>
  </div>;
 }

 const summary=preview?.summary,identity=preview?.reviewIdentity;
 const activity=typeof identity?.lastActivityAt==='number'?new Date(identity.lastActivityAt*1000):null;
 return <div className="a-chat-delete" aria-busy={busy}>
  {preview?<><p>Permanently delete <strong>{preview.title||'this chat'}</strong>?</p><p>{preview.description}</p>
   {identity&&<div data-part="deletion-review-identity"><p>Workspace: <strong className="a-wrap">{identity.workspace}</strong></p>
    {activity&&Number.isFinite(activity.getTime())&&<p>Last recorded activity: <time dateTime={activity.toISOString()}>{activity.toLocaleString()}</time></p>}
    <details><summary>Exact data being removed</summary>{identity.scope==='project'?<p>All saved sessions in this workspace, including their worker history.</p>:<><SessionLink sessionId={identity.sessionId} label="Session link"/><p className="a-caption">This includes its worker history.</p></>}</details>
   </div>}
   {summary&&<p className="a-caption">{summary.conversationCount} saved conversation{summary.conversationCount===1?'':'s'} · {summary.fileCount} file{summary.fileCount===1?'':'s'} · {summary.attachmentCount} attachment{summary.attachmentCount===1?'':'s'} · {summary.artifactCount} artifact{summary.artifactCount===1?'':'s'} · {summary.shareCount} published link{summary.shareCount===1?'':'s'}</p>}
   <p><strong>This cannot be undone.</strong></p>
   {!!preview.preserved?.length&&<p className="a-caption">Kept: {preview.preserved.join('; ')}.</p>}
  </>:busy?<p role="status">Checking what will be deleted…</p>:null}
  {cleanupNotice&&<p role="status">{cleanupNotice}</p>}
  {error&&<p role="alert" className="a-danger">{error}</p>}
  <div className="a-dialog-actions">
   {preview?<button type="button" className="a-soft a-danger" data-action="session.delete" disabled={busy} onClick={remove}>{busy?'Deleting…':'Delete permanently'}</button>:!busy&&!cleanupNotice&&<button type="button" className="a-soft" data-action="session.deletePreview" onClick={review}>Review again</button>}
   <button type="button" className="a-soft" data-action="view.update" disabled={pending.current} onClick={cancel}>{cleanupNotice?'Close':historySelection?'Keep session data':'Keep chat'}</button>
  </div>
 </div>;
}
