import React,{useEffect,useRef,useState} from 'react';
import {Share2,Copy} from 'lucide-react';
import {useReviewScope} from './review-scope';

// A lost acknowledgement is not cancelled by closing a review. Retain only
// the snapshot identity for status inspection, never an automatic retry.
const unconfirmedSnapshots=new Map();
const snapshotListeners=new Map();
const pendingSnapshots=sid=>[...(unconfirmedSnapshots.get(sid)?.values()||[])];
function rememberSnapshot(sid,id,action,expected,restore){
 const pending=unconfirmedSnapshots.get(sid)||new Map();
 if(action){const entry={id,action};pending.set(id,entry);unconfirmedSnapshots.set(sid,pending);snapshotListeners.get(sid)?.forEach(refresh=>refresh());return entry}
 if(pending.get(id)!==expected)return;
 if(restore)pending.set(id,restore);else pending.delete(id);
 if(pending.size)unconfirmedSnapshots.set(sid,pending);else unconfirmedSnapshots.delete(sid);
 snapshotListeners.get(sid)?.forEach(refresh=>refresh());
}
export function LibraryFilters({state,act}){
 const view=state.view||{},organization=state.conversationOrganization||{};
 return <div aria-label="Conversation library filters"><label>Conversations<select aria-label="Active or archived conversations" value={view.navArchive||'active'} data-action="view.update" onChange={e=>act('view.update',{patch:{navArchive:e.target.value}})}><option value="active">Active</option><option value="archived">Archived ({organization.archivedCount||0})</option><option value="all">Active and archived</option></select></label></div>;
}
export function ConversationSharing(props){
 const review=useReviewScope(props.state,props.session.id);
 if(review.waiting)return <p role="status">Reconnecting before snapshot sharing is available.</p>;
 return <SnapshotSharing key={review.key} {...props} scope={review.scope} isCurrent={review.isCurrent}/>;
}
function SnapshotSharing({session,act,scope,isCurrent}){
 const [preview,setPreview]=useState(null),[links,setLinks]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[expiry,setExpiry]=useState(604800),[notice,setNotice]=useState(''),[unconfirmed,setUnconfirmed]=useState(()=>pendingSnapshots(scope));
 const generation=useRef(0),flight=useRef(false),previewButton=useRef(null),[nextOffset,setNextOffset]=useState(null);
 useEffect(()=>{
  generation.current++;flight.current=false;setPreview(null);setLinks([]);setNextOffset(null);setError('');setNotice('');setUnconfirmed(pendingSnapshots(scope));setBusy(false);
  const listeners=snapshotListeners.get(scope)||new Set(),refresh=()=>setUnconfirmed(pendingSnapshots(scope));
  listeners.add(refresh);snapshotListeners.set(scope,listeners);
  return ()=>{generation.current++;listeners.delete(refresh);if(!listeners.size)snapshotListeners.delete(scope)};
 },[scope]);
 async function run(action,args,apply){
  if(flight.current||!isCurrent())return;
  const current=generation.current;flight.current=true;setBusy(true);setError('');
  const mutation=action==='session.shareCreate'||action==='session.shareRevoke';
  const previous=mutation?pendingSnapshots(scope).find(row=>row.id===args.id):null;
  const pending=mutation?rememberSnapshot(scope,args.id,action):null;
  setNotice(action==='session.sharePreview'?'Preparing snapshot…':action==='session.shareRead'?'Reading snapshot…':action==='session.shareCreate'?'Creating share link…':action==='session.shareRevoke'?'Revoking share link…':'Reading shared snapshots…');
  try{
   const receipt=await act(action,args,{propagateError:true});if(receipt?.accepted!==true||!receipt.result)throw Error(receipt?.error||'The snapshot action did not return a result.');
   if(mutation){
    if(receipt.result.id!==args.id||receipt.result.status!==(action==='session.shareCreate'?'shared':'revoked'))throw Error('The snapshot status was not confirmed.');
    rememberSnapshot(scope,args.id,null,pending);
   }
   if(isCurrent()&&current===generation.current){apply(receipt.result);setNotice(action==='session.sharePreview'||action==='session.shareRead'?receipt.result.nextOffset==null?'Snapshot ready. Review it before creating a link.':'Snapshot loaded in part. Read the remaining text before sharing.':action==='session.shareCreate'?'Share link created. Anyone with the link can read this snapshot.':action==='session.shareRevoke'?'Share link revoked. The original conversation is unchanged.':receipt.result.items.length?'Shared snapshots loaded.':'No shared snapshots yet.')}
  }
  catch(e){
   if(mutation&&e.accepted===false&&e.beforePost===true)rememberSnapshot(scope,args.id,null,pending,previous);
   if(isCurrent()&&current===generation.current){setNotice('');setError(e.message)}
  }finally{if(isCurrent()&&current===generation.current){flight.current=false;setBusy(false)}}
 }
 async function copyLink(row){
  const current=generation.current;setError('');setNotice('');
  try{await navigator.clipboard.writeText(new URL(row.path,window.location.origin).href);if(isCurrent()&&current===generation.current)setNotice('Link copied.')}
  catch{if(isCurrent()&&current===generation.current)setError('Copy was unavailable. Select the link and copy it.')}
 }
 const upsert=row=>setLinks(current=>[row,...current.filter(item=>item.id!==row.id)]);
 const list=(offset=0)=>{
  const observed=pendingSnapshots(scope);
  return run('session.shareList',{sessionId:session.id,offset},result=>{
  setLinks(current=>offset?[...current,...result.items.filter(row=>!current.some(item=>item.id===row.id))]:result.items);setNextOffset(result.nextOffset);
  for(const pending of observed){
   const saved=result.items.find(row=>row.id===pending.id);
   if(saved&&(pending.action==='session.shareCreate'?saved.status==='shared':saved.status==='revoked'))rememberSnapshot(scope,pending.id,null,pending);
  }
  });
 };
 return <section className="a-settings-section"><h3>Share a snapshot</h3>
  <p>A snapshot includes visible conversation text and voice exchanges. File contents and interactive artifacts are not embedded.</p>
  <div className="a-dialog-actions"><button ref={previewButton} type="button" className="a-soft" disabled={busy} data-action="session.sharePreview" onClick={()=>run('session.sharePreview',{sessionId:session.id},setPreview)}><Share2/>Preview snapshot</button><button type="button" className="a-soft" disabled={busy} data-action="session.shareList" onClick={()=>list()}>Show shared snapshots</button></div>
  {notice&&<p role="status">{notice}</p>}
  {!!unconfirmed.length&&<div role="alert"><p>{unconfirmed.length===1?'A share request is':'Share requests are'} unconfirmed. Closing this review does not undo them. Show shared snapshots to check saved status before trying again.</p><p>A fresh preview creates a separate snapshot and may create another link. It does not resolve an earlier request.</p><ul>{unconfirmed.map(row=><li key={row.id}>{row.action==='session.shareCreate'?'Share link creation':'Link revocation'} · {row.id}</li>)}</ul></div>}
  {preview&&<><pre className="a-state-view" aria-label="Snapshot preview" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:320}}>{preview.text}</pre>{preview.nextOffset!==null&&<button type="button" className="a-link" disabled={busy} data-action="session.shareRead" onClick={()=>run('session.shareRead',{id:preview.id,offset:preview.nextOffset},page=>setPreview(current=>({...current,text:current.text+page.text,nextOffset:page.nextOffset})))}>Read more of this snapshot</button>}
   <p>Anyone with the link can read this snapshot while this host is reachable. Later edits stay private to the original chat. You can revoke the link.</p>
   <label htmlFor="share-expiry">Link expires after</label><select id="share-expiry" value={expiry} onChange={e=>setExpiry(Number(e.target.value))}><option value={86400}>One day</option><option value={604800}>One week</option><option value={2592000}>Thirty days</option></select>
   <button type="button" className="a-primary" disabled={busy||preview.nextOffset!=null} data-action="session.shareCreate" onClick={()=>run('session.shareCreate',{id:preview.id,contentHash:preview.contentHash,visibility:'anyone_with_link',expiresInSeconds:expiry},result=>{upsert(result);setPreview(null)})}>Create share link</button>
   <button type="button" className="a-soft" disabled={busy} onClick={()=>{setPreview(null);setError('');setNotice('Snapshot review cancelled. No share link was created by cancelling.');previewButton.current?.focus()}}>Cancel snapshot review</button>
  </>}
  {links.map(row=><div className="a-selection-card" key={row.id} role="group" aria-label={`Snapshot: ${row.title} · ${row.id}`}><strong>{row.title}</strong><p>{row.status}{row.expiresAt?' · expires '+new Date(row.expiresAt*1000).toLocaleString():''}</p>{row.path&&<><label htmlFor={'share-'+row.id}>Snapshot link</label><input id={'share-'+row.id} readOnly value={new URL(row.path,window.location.origin).href}/><button type="button" className="a-soft" onClick={()=>copyLink(row)}><Copy/>Copy link</button><button type="button" className="a-soft" disabled={busy} data-action="session.shareRevoke" onClick={()=>run('session.shareRevoke',{id:row.id},upsert)}>Revoke link</button></>}</div>)}
  {nextOffset!==null&&<button type="button" className="a-soft" disabled={busy} data-action="session.shareList" onClick={()=>list(nextOffset)}>Load older snapshots</button>}
  {error&&<p role="alert" className="a-danger">{error}</p>}
 </section>;
}
