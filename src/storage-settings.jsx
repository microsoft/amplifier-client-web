import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ChevronRight,ArrowLeft,HardDrive,Folder,MessagesSquare,Archive,Database,Settings} from 'lucide-react';
import {ChatDelete} from './chat-delete';
import {StorageCleanupSettings} from './storage-cleanup-settings';
import {SavedTestStorage} from './saved-test-storage';
import './storage-settings.css';
import {formatStorageBytes as bytes} from './storage-bytes';
function WorkspaceCleanupResult({result}){return <p role="status">{result.status==='completed'?`Workspace files deleted (${bytes(result.deletedBytes)} of file content). Chat history was retained.`:result.message||'Cleanup was interrupted; inspect the recorded folder before proceeding.'}{result.status!=='completed'&&<code style={{display:'block',overflowWrap:'anywhere'}}>{result.cleanupPath}</code>}</p>}
export function WorkspaceCleanup({id,act,onDone}){
 const [review,setReview]=useState(null),[path,setPath]=useState(''),[managedConfirmed,setManagedConfirmed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[result,setResult]=useState(null),[unconfirmed,setUnconfirmed]=useState(false);
 const pending=useRef(false);
 const folderName=review?.path?.split(/[\\/]+/).filter(Boolean).at(-1)||review?.path||'';
 const folderNameConfirmed=!!folderName&&(path===folderName||path===review?.path);
 const confirmed=review?.managed?managedConfirmed:folderNameConfirmed;
 async function run(confirm=false){if(pending.current||unconfirmed||confirm&&(!review||!confirmed))return;pending.current=true;setBusy(true);setError('');if(!confirm){setReview(null);setPath('');setManagedConfirmed(false)}try{
  const response=await act(confirm?'workspace.deleteFiles':'workspace.deleteFilesPreview',confirm?{id,confirmationToken:review.token,confirmationPath:review.path}:{id},{propagateError:true});
  if(!response?.accepted||!response.result)throw Object.assign(Error(response?.error||'Workspace cleanup could not complete.'),{accepted:response?.accepted,unconfirmed:response?.unconfirmed});
  if(confirm){setResult(response.result);onDone?.(response.result)}else{setReview(response.result);setPath('');setManagedConfirmed(false)}
 }catch(e){if(confirm&&(e.unconfirmed||e.accepted!==false||e.requestPath&&e.requestPath!=='/api/actions')){setUnconfirmed(true);setError('Workspace cleanup outcome is unknown. Do not repeat deletion or start another review. Ask the host operator to inspect the original operation.')}else{setReview(null);setPath('');setManagedConfirmed(false);setError(e.message||'The folder could not be checked.')}}finally{pending.current=false;setBusy(false)}}
 return <section aria-label="Workspace file cleanup">
  {!result&&<button type="button" disabled={busy||unconfirmed} onClick={()=>run()}>Review workspace file cleanup</button>}
  {error&&<p role="alert">{error}</p>}
  {review&&!result&&<div className="a-workspace-cleanup-review"><p>{review.description}</p><p><strong>{review.managed?'App-managed workspace':'Project folder'}</strong> · {bytes(review.inventory.fileBytes)} in {review.inventory.fileCount} files. {review.chatCount} {review.chatCount===1?'chat':'chats'} will stay in your archive.</p><code style={{overflowWrap:'anywhere'}}>{review.path}</code>
   {review.managed
    ?<label className="a-workspace-cleanup-confirm"><input type="checkbox" checked={managedConfirmed} onChange={e=>setManagedConfirmed(e.target.checked)} disabled={busy||unconfirmed}/>I understand these workspace files will be permanently deleted.</label>
    :<label className="a-field">Type <code>{folderName}</code> to confirm, or paste the full folder path<input type="text" placeholder={folderName} value={path} onChange={e=>setPath(e.target.value)} disabled={busy||unconfirmed}/></label>}
   <button type="button" className="a-danger" disabled={busy||unconfirmed||!confirmed} onClick={()=>run(true)}>Permanently delete workspace files</button></div>}
  {result&&!onDone&&<WorkspaceCleanupResult result={result}/>}
 </section>;
}
const categories={
 workspaces:{icon:Folder,color:'#277f98',title:'Review workspace folders',description:'Project files and folders',help:'Remove files from a project folder after checking what is inside. Its chats and saved results stay safe.'},
 sessions:{icon:MessagesSquare,color:'#8662c5',title:'Review chats you no longer need',description:'Saved chats and history',help:'Delete a chat after reviewing what will be removed. Project files and settings stay safe.'},
 runtime:{icon:HardDrive,color:'#b98131',title:'Keep your working installation',description:'App files needed to run',help:'These files help Amplifier run and may be in use. You cannot remove them here.'},
 backups:{icon:Archive,color:'#b15b82',title:'Review older backups',description:'Saved recovery copies',help:'Remove an older backup after checking its contents. Your newest backup stays safe.'},
 cache:{icon:Database,color:'#478879',title:'Inspect caches and logs',description:'Temporary and unused files',help:'Some files are in use. Automatic cleanup only removes old app versions, temporary caches, and unused files.'},
 other:{icon:Settings,color:'#77808d',title:'Keep your settings and records',description:'Settings and app records',help:'Settings and app records are protected. See other categories for items you can review.'}
};
const size=row=>row.pending?(row.bytes?`${bytes(row.bytes)} so far`:'Measuring…'):row.bytes==null?'Not measured':`${row.incomplete?'At least ':''}${bytes(row.bytes)}`;
function BackupCleanup({id,act,close,onDone}){
 const [review,setReview]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[result,setResult]=useState(null);
 const pending=useRef(false);
 async function run(confirm=false){if(pending.current)return;pending.current=true;setBusy(true);setError('');try{
  const response=await act(confirm?'storage.backupDelete':'storage.backupDeletePreview',confirm?{id,confirmationToken:review.token}:{id});
  if(!response?.accepted||!response.result)throw Error(response?.error||'Backup cleanup could not complete.');
  if(confirm){setResult(response.result);onDone?.()}else setReview(response.result);
 }catch(e){setError(e.message);setReview(null)}finally{pending.current=false;setBusy(false)}}
 return <section aria-label="Backup cleanup"><h4>Review backup removal</h4>{error&&<p role="alert">{error}</p>}
 {result?<p role="status">{result.status==='completed'?`Backup removed (${bytes(result.deletedBytes)}).`:result.message}{result.cleanupPath&&result.status!=='completed'&&<code>{result.cleanupPath}</code>}</p>:review?<><p>{review.description}</p><p>{bytes(review.inventory.fileBytes)} in {review.inventory.fileCount} files.</p><code>{review.path}</code><p><strong>This cannot be undone.</strong></p><button className="a-soft a-danger" disabled={busy} onClick={()=>run(true)}>Permanently delete backup</button></>:<button className="a-soft" disabled={busy} onClick={()=>run()}>Review backup contents</button>}
 <button className="a-soft" disabled={busy} onClick={close}>{result?'Close':'Keep backup'}</button></section>;
}
export function StorageSettings({act,onPrivacy,navigate}){
 const [args,setArgs]=useState({}),[trail,setTrail]=useState([]),[data,setData]=useState(null),[error,setError]=useState(''),[refresh,setRefresh]=useState(0),[filter,setFilter]=useState(''),[count,setCount]=useState(5),[sort,setSort]=useState('size'),[cleanupOnly,setCleanupOnly]=useState(false),[review,setReview]=useState(null),[notice,setNotice]=useState(''),[workspaceResult,setWorkspaceResult]=useState(null);
 const key=JSON.stringify(args),action=useRef(act),heading=useRef(null),shown=useRef(key),reviewPanel=useRef(null),cache=useRef(new Map()),epoch=useRef(0),requested=useRef(null),snapshot=useRef(null);action.current=act;
 const levelHeading=useRef(null),pendingFocus=useRef(null);
 useLayoutEffect(()=>{
  const intent=pendingFocus.current;
  if(!intent)return;
  pendingFocus.current=null;
  if(intent.key!==key)return;
  // Consume the keyboard handoff at commit, not on a delayed read. A
  // replacement result must not scroll a newer focus out of view.
  shown.current=key;
  const {trigger}=intent,doc=trigger.ownerDocument,node=levelHeading.current;
  if(!node?.isConnected||trigger.isConnected||doc.activeElement!==doc.body)return;
  node.focus({preventScroll:true});
  if(doc.activeElement===node)node.scrollIntoView({block:'center',inline:'nearest'});
 },[key]);
 useEffect(()=>{if(data&&shown.current!==key){shown.current=key;heading.current?.scrollIntoView({block:'start'})}},[data,key]);
 useEffect(()=>{if(review)reviewPanel.current?.scrollIntoView({block:'nearest'})},[review]);
 useEffect(()=>{
  let live=true,timer,scanId,scanning=false;setError('');const previous=requested.current;requested.current=key;
  const saved=cache.current.get(key);if(saved){setData(saved);if(!saved.measuring)return}
  if(previous!==key)setData(null);const version=epoch.current;
  const cancel=()=>{if(scanId&&scanning)action.current('storage.inspect',{...args,scanId,cancel:true}).catch(()=>{})};
  async function read(){try{
   const response=await action.current('storage.inspect',{...args,progressive:true,...(scanId?{scanId}:snapshot.current?{fromScanId:snapshot.current}:{})});
   if(!response?.result)throw Error(response?.error||'Storage could not be read.');
   scanId=response.result.scanId;
   scanning=!!response.result.scanning;
   if(!live||version!==epoch.current){cancel();return}
   snapshot.current=scanId;
   if(response.result.measurementError)throw Error(response.result.measurementError);
   setData(response.result);
   if(response.result.scanning)timer=setTimeout(read,350);
   else cache.current.set(key,response.result);
  }catch(e){if(live)setError(e.message||'Storage could not be read.')}}
  read();return()=>{live=false;clearTimeout(timer);cancel()};
 },[key,refresh]);
 function invalidate(){epoch.current++;snapshot.current=null;cache.current.clear();setRefresh(n=>n+1)}
 function reset(){setWorkspaceResult(null);setNotice('');setSort('size');setCount(5);setFilter('');setCleanupOnly(false);setReview(null)}
 function rememberLevelFocus(nextKey,event){
  const trigger=event?.currentTarget;
  pendingFocus.current=nextKey!==key&&event?.nativeEvent?.isTrusted&&event.detail===0&&!event.nativeEvent.pointerType&&
   trigger?.ownerDocument.activeElement===trigger&&trigger.matches(':focus-visible')?{key:nextKey,trigger}:null;
 }
 function go(next,event){const nextKey=JSON.stringify(next);rememberLevelFocus(nextKey,event);setTrail(old=>[...old,{args,label:data?.label||'Storage'}]);setData(cache.current.get(nextKey)||null);setArgs(next);reset()}
 function jump(index,event){const next=trail[index].args,nextKey=JSON.stringify(next);rememberLevelFocus(nextKey,event);setData(cache.current.get(nextKey)||null);setArgs(next);setTrail(old=>old.slice(0,index));reset()}
 const overview=!args.category&&!args.scope,category=categories[args.category],cleanupable=row=>!!(row.historySelection||row.workspaceId||row.sessionId||(row.backupId&&!row.protected));
 const filtered=(data?.rows||[]).filter(row=>row.label.toLowerCase().includes(filter.toLowerCase())&&(!cleanupOnly||cleanupable(row))).sort((a,b)=>sort==='name'?a.label.localeCompare(b.label):(b.bytes||0)-(a.bytes||0));
 const rows=filtered.slice(0,count),total=data?.bytes||0;
 let offset=0;const stops=(data?.rows||[]).map(row=>{const start=offset;offset+=total?100*(row.bytes||0)/total:0;return `${categories[row.id]?.color||'#77808d'} ${start}% ${offset}%`});
 function open(row,event){if(overview)go({category:row.id},event);else if(row.destination)go(row.destination,event);else if(args.rootId)go({...args,path:row.path},event);else go({category:args.category,rootId:row.id},event)}
 function done(){setReview(null)}
 function workspaceDeleted(result){setWorkspaceResult(result);invalidate()}
 function historyDeleted(result){invalidate();const selection=review?.historySelection;if(selection?.nativeId&&args.path===`${selection.project}/sessions/${selection.nativeId}`&&trail.length)jump(trail.length-1);setNotice(result?.cleanupPending?'The sessions were removed. Some file cleanup is still pending.':'Session data deleted. Project working files were kept.')}
 return <section className="a-storage" aria-label="Storage usage">
 {notice&&<p role="status">{notice}</p>}
 {workspaceResult&&<WorkspaceCleanupResult result={workspaceResult}/>}
 {overview&&<StorageCleanupSettings act={act} navigate={navigate}/>}
 {overview&&<details className="a-storage-saved-details"><summary>Saved test &amp; tool storage</summary><SavedTestStorage act={act}/></details>}
 <nav className="a-storage-breadcrumbs" aria-label="Storage navigation">{onPrivacy&&<><button className="a-link" onClick={onPrivacy}>Privacy &amp; files</button><ChevronRight size={14}/></>}{trail.map((entry,index)=><React.Fragment key={index}><button className="a-link" onClick={event=>jump(index,event)}>{index===0?'Storage':entry.label}</button><ChevronRight size={14}/></React.Fragment>)}<span aria-current="page">{overview?'Storage':data?.label||'Loading…'}</span></nav>
 <div className="a-storage-heading" ref={heading}><div><h3 ref={levelHeading} tabIndex={-1}>{overview?'Storage on this computer':data?.label||category?.title||'Storage'}</h3></div><button className="a-soft" disabled={!data&&!error} onClick={invalidate}>Refresh storage</button></div>
 {error&&<p role="alert">{error}</p>}{!data&&!error?<p role="status">Opening storage…</p>:data&&<>
 {data.workspaceScope&&(overview||args.category==='workspaces')&&<p className="a-caption"><span>Workspace folder: </span><code style={{overflowWrap:'anywhere'}}>{data.workspaceScope.root}</code></p>}
 {data.scanning&&<p role="status">Checking file sizes. You can open a category now.</p>}
 {data.measuredAt&&!data.scanning&&<p className="a-caption">Last checked at {new Date(data.measuredAt*1000).toLocaleTimeString()}. Refresh to check again.</p>}
 {overview?<><div className="a-storage-summary"><div className="a-storage-donut" aria-hidden="true" style={{background:total?`conic-gradient(${stops.join(',')})`:'var(--a-border)'}}><div><strong>{bytes(total)}</strong><span>{data.incomplete?'measured so far':'of file content'}</span></div></div><div><p className="a-storage-sr">Total: {bytes(total)} {data.incomplete?'measured so far':'of file content'}.</p><h4>See where your space is going</h4><p>Choose a category to see what is using space and review what you can remove.</p></div></div>
 <ul className="a-storage-categories">{data.rows.map(row=>{const meta=categories[row.id],Icon=meta.icon;return <li key={row.id}><button onClick={event=>open(row,event)}><Icon style={{color:meta.color}} size={22}/><span className="a-storage-name"><strong>{row.label}</strong><span className="a-caption">{meta.description}</span></span><span className="a-storage-size">{size(row)}</span><ChevronRight size={18}/><span className="a-storage-bar"><span style={{width:`${total?100*row.bytes/total:0}%`,background:meta.color}}/></span></button></li>})}</ul></>:<>
 <p className="a-storage-total"><strong>{size(data)}</strong>{data.path&&<code>{data.path}</code>}</p>
 {!args.rootId&&!args.sessionId&&category&&<div className="a-storage-cleanup"><h4>{category.title}</h4><p>{category.help}</p>{['workspaces','sessions','backups'].includes(args.category)&&<button className="a-soft" aria-pressed={cleanupOnly} onClick={()=>{setCleanupOnly(v=>!v);setCount(5)}}>{cleanupOnly?'Show all items':'Show items I can review for cleanup'}</button>}</div>}
 {args.rootId&&!args.path&&data.workspaceId&&<WorkspaceCleanup key={data.workspaceId} id={data.workspaceId} act={act} onDone={workspaceDeleted}/>}
 {data.historySelection&&<button className="a-soft" onClick={()=>setReview({historySelection:data.historySelection})}>{data.historySelection.nativeId?'Review session deletion':'Review deletion of all project sessions'}</button>}
 {data.sessionId&&<button className="a-soft" onClick={()=>setReview({sessionId:data.sessionId})}>Review chat cleanup</button>}
 {review&&<div className="a-storage-review" ref={reviewPanel}>{review.historySelection?<ChatDelete key={JSON.stringify(review.historySelection)} historySelection={review.historySelection} act={act} cancel={done} onDeleted={historyDeleted}/>:review.sessionId?<ChatDelete key={review.sessionId} id={review.sessionId} act={act} cancel={done} onDeleted={invalidate}/>:review.backupId?<BackupCleanup key={review.backupId} id={review.backupId} act={act} close={done} onDone={invalidate}/>:<><WorkspaceCleanup key={review.workspaceId} id={review.workspaceId} act={act} onDone={workspaceDeleted}/><button className="a-soft" onClick={done}>Close review</button></>}</div>}
 <h4 className="a-storage-list-heading">{cleanupOnly?'Review cleanup':'Largest items'}</h4>
 <div className="a-storage-filters"><label className="a-field">Find an item<input type="search" aria-label="Filter storage" value={filter} onChange={e=>{setFilter(e.target.value);setCount(5)}}/></label><label className="a-field">Sort<select aria-label="Sort storage" value={sort} onChange={e=>setSort(e.target.value)}><option value="size">Largest first</option><option value="name">Name</option></select></label></div>
 <ul className="a-storage-items">{rows.map(row=><li key={row.id}><div className="a-storage-item-line">{row.directory?<button className="a-link a-storage-item-name" onClick={event=>open(row,event)}>{row.label}<ChevronRight size={16}/></button>:<span className="a-storage-item-name">{row.label}</span>}<span className="a-storage-size">{size(row)}</span></div><div className="a-storage-bar"><span style={{width:`${total?Math.min(100,100*(row.bytes||0)/total):0}%`,background:category?.color||'var(--a-accent)'}}/></div>{row.measurementNote&&<p className="a-caption">{row.measurementNote}</p>}<div className="a-storage-item-actions">{row.protected&&<span className="a-caption">{row.backupId?'Newest backup · kept':'Read only'}</span>}{row.archived&&<span className="a-caption">Archived</span>}{cleanupable(row)&&<button className="a-link" onClick={()=>setReview(row)}>Review cleanup<span className="a-storage-sr"> for {row.label}</span></button>}</div></li>)}</ul>
 {!rows.length&&!data.scanning&&<p>{cleanupOnly?'No items available for cleanup in this category.':'No items to show.'}</p>}{filtered.length>count&&<button className="a-soft" onClick={()=>setCount(n=>n+10)}>Show more ({filtered.length-count} remaining)</button>}
 </>}
 {data.incomplete&&!data.scanning&&<p className="a-caption">Some files could not be checked, so the total shown may be lower than the actual size.</p>}
 <p className="a-caption">Deleting work always starts with a review. Automatic cleanup removes old app versions and temporary caches while keeping your chats and code safe.</p>
 </>}</section>;
}
