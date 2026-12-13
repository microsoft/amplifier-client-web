import React,{useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {FolderOpen,Folder,Search,Plus,Check,MessageCircle,ArrowLeft,X} from 'lucide-react';
import {PathField} from './settings-ui';
import {useStarters} from './workspace-starters';
import {useSettingsDraft} from './settings-drafts';
import {navigationDetailsContext} from './navigation-details';
import './workspace-setup.css';

// Built-in shell modules wrap action receipts once; all journeys use the same
// host actions, including the draft's workspace chooser and agent callers.
const receipt=value=>value?.result?.accepted!==undefined?value.result:value;
// The placement API has no field identifier for these two name rejections.
// Other conflicts (e.g. a destination symlink) are not invalid names.
const nameRejections=new Set(['Enter a workspace name, without a folder path.','Choose a different workspace name.']);
const invalidWorkspaceName=error=>error.accepted===false&&error.status===409&&!error.unconfirmed&&nameRejections.has(error.message);

function watchValidationFocus(origin){
 const document=origin.ownerDocument,window=document.defaultView;
 const intent={origin,eligible:document.visibilityState!=='hidden',rejected:false};
 const withdraw=()=>{intent.eligible=false};
 const focus=event=>{if(event.target!==origin&&event.target!==document.body)withdraw()};
 const events=['keydown','pointerdown','input','compositionstart','visibilitychange'];
 for(const event of events)document.addEventListener(event,withdraw,true);
 document.addEventListener('focusin',focus,true);window.addEventListener('blur',withdraw);
 intent.dispose=()=>{
  for(const event of events)document.removeEventListener(event,withdraw,true);
  document.removeEventListener('focusin',focus,true);window.removeEventListener('blur',withdraw);
 };
 return intent;
}

export function WorkspaceForm({state,act,mode='create',fromDraft=false,onDone,onCancel,onLockChange}){
 const [kind,setKind]=useState(mode),[name,setName]=useState(''),[path,setPath]=useState(''),[root,setRoot]=useState(''),[plan,setPlan]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [nameError,setNameError]=useState('');
 const {catalog,error:starterError}=useStarters(state,act),[starterId,setStarterId]=useState('blank');
 const starter=catalog?.items.find(row=>row.id===starterId);
 const submitting=useRef(false),unconfirmed=useRef(false),alive=useRef(true),[uncertain,setUncertain]=useState(null),form=useRef(null),id=useId(),locked=busy||!!uncertain;
 const nameInput=useRef(null),keyboardSubmit=useRef(null),focusAttempt=useRef(null),visit=useRef(null);
 const context=JSON.stringify([state.client?.hostInstanceId,navigationDetailsContext(state),state.view?.panel,fromDraft?state.view?.newSessionDraft?.workspace:null]);
 const nameErrorId=id+'-name-error';
 useLayoutEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
 useLayoutEffect(()=>{
  visit.current={};setNameError('');
  return()=>{visit.current=null;focusAttempt.current?.dispose();focusAttempt.current=null};
 },[context,kind]);
 useLayoutEffect(()=>{
  if(locked||!focusAttempt.current)return;
  const attempt=focusAttempt.current;focusAttempt.current=null;attempt.dispose();
  const input=nameInput.current,document=input?.ownerDocument;
  if(!attempt.rejected||!nameError||!attempt.eligible||!input?.isConnected||input.matches(':disabled')||
     input.closest('[inert],[hidden],[aria-hidden="true"]')||!input.getClientRects().length||document.visibilityState==='hidden')return;
  if(document.activeElement!==document.body&&document.activeElement!==attempt.origin)return;
  input.focus(); // Allow the browser to reveal the field inside a scrolled dialog.
 },[locked,nameError]);
 useEffect(()=>{form.current?.querySelector('input')?.focus()},[kind]);
 const edit=setter=>value=>{if(submitting.current||unconfirmed.current)return;setter(value);setPlan(null);setError('');if(setter===setName)setNameError('')};
 const captureSubmit=event=>{
  const {target,detail,isTrusted,pointerType}=event.nativeEvent,button=target.closest?.('button[type="submit"]');
  keyboardSubmit.current=null;
  if(!isTrusted||detail!==0||pointerType||!button)return;
  const origin=form.current?.ownerDocument.activeElement;
  if(!form.current?.contains(origin)||!origin.matches(':focus-visible'))return;
  // A native keyboard click also covers implicit Enter from a text input.
  // If native validation blocks submit, this click cannot arm a later one.
  const token={origin,button};keyboardSubmit.current=token;
  setTimeout(()=>{if(keyboardSubmit.current===token)keyboardSubmit.current=null},0);
 };
 const run=async(action,args)=>{
  try{
   // The form owns its errors; the app-wide wrapper must not consume or
   // duplicate the rejection (or discard the mutation's confirmation state).
   const response=receipt(await act(action,args,{propagateError:true}));
   if(response?.accepted!==true)throw Object.assign(Error(response?.error||'Could not save. Your choices are kept.'),{accepted:response?.accepted,status:response?.status,unconfirmed:response?.unconfirmed});
   return response.result;
  }catch(error){
   // Only a definite refusal permits a new mutation. A lost ACK is not failure
   // evidence, and this consumer has no same-command recovery API.
   const refused=error.beforePost===true||error.accepted===false&&!error.unconfirmed&&(error.status==null||error.status>=400&&error.status<500&&error.status!==408);
   if(['workspace.create','workspace.add'].includes(action)&&!refused){unconfirmed.current=true;if(alive.current)setUncertain({action,args})}
   throw error;
  }
 };
 const submit=async event=>{
  event.preventDefault();if(!alive.current||submitting.current||unconfirmed.current||!(kind==='create'?name.trim():path.trim()))return;
  const owner=visit.current,activation=keyboardSubmit.current;keyboardSubmit.current=null;
  const attempt=kind==='create'&&!plan&&activation&&activation.button===event.nativeEvent.submitter&&event.nativeEvent.isTrusted
   ?watchValidationFocus(activation.origin):null;
  if(attempt)focusAttempt.current=attempt;
  let preparing=kind==='create'&&!plan;
  submitting.current=true;onLockChange?.(true);setBusy(true);setError('');setNameError('');
  try{
   if(kind==='attach'){
    const result=await run('workspace.add',{path,fromDraft});if(alive.current)onDone?.(result);return;
   }
   const prepared=plan||await run('workspace.prepare',{name,starterId,...(root.trim()?{root:root.trim()}:{})});
   if(!alive.current||visit.current!==owner)return;
   preparing=false;
   setPlan(prepared);
   if(prepared.disposition!=='create')return;
   const result=await run('workspace.create',{planId:prepared.planId,fromDraft});if(alive.current)onDone?.(result);
  }catch(err){
   if(alive.current&&(!preparing||visit.current===owner)){
    if(preparing&&invalidWorkspaceName(err)){if(attempt)attempt.rejected=true;setNameError(err.message)}
    else setError(err.message);
   }
  }finally{
   if(attempt&&!attempt.rejected){attempt.dispose();if(focusAttempt.current===attempt)focusAttempt.current=null}
   submitting.current=false;if(alive.current){setBusy(false);onLockChange?.(unconfirmed.current)}
  }
 };
 const useExisting=async()=>{
  if(!alive.current||submitting.current||unconfirmed.current)return;submitting.current=true;onLockChange?.(true);setBusy(true);setError('');
  try{const result=await run('workspace.add',{path:plan.path,fromDraft});if(alive.current)onDone?.(result)}catch(err){if(alive.current)setError(err.message)}finally{submitting.current=false;if(alive.current){setBusy(false);onLockChange?.(unconfirmed.current)}}
 };
 return <form ref={form} className="a-workspace-setup" onClickCapture={captureSubmit} onSubmit={submit} aria-label={kind==='attach'?'Use existing folder':'Create workspace'} aria-busy={busy}>
  <div className="a-workspace-setup-heading"><h3>{kind==='attach'?'Use an existing folder':'New workspace'}</h3><button type="button" className="a-icon" aria-label="Cancel workspace setup" disabled={locked} onClick={onCancel}><X/></button></div>
  <fieldset disabled={locked}>
  {kind==='create'?<>
   <label htmlFor={id+'-name'}>Workspace name</label><input ref={nameInput} id={id+'-name'} value={name} maxLength={200} required disabled={busy} aria-invalid={nameError?true:undefined} aria-describedby={nameError?nameErrorId:undefined} placeholder="e.g. Launch plan" onChange={e=>edit(setName)(e.target.value)}/>
   {nameError&&<p id={nameErrorId} role="alert" className="a-danger">{nameError}</p>}
   <label htmlFor={id+'-starter'}>Start from…</label><select id={id+'-starter'} value={starterId} disabled={busy} onChange={e=>edit(setStarterId)(e.target.value)}>{(catalog?.items||[{id:'blank',name:'Blank'}]).map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select>
   <p className="a-caption">{starter?.description||'An empty folder. Use your existing defaults.'} {starter?.repositories.length>0&&`${starter.repositories.length} repositories will be downloaded into this workspace.`} {starter?.rootGit&&'Local workspace Git will be initialized for notes, without commits.'}</p>
   {starterError&&<p role="alert">{starterError} Blank creation remains available.</p>}
   <details><summary>More options</summary><label htmlFor={id+'-root'}>Create in</label><PathField id={id+'-root'} value={root} placeholder={state.workspaceDefaults?.root||'Default workspace folder'} directory state={state} act={act} onChange={edit(setRoot)}/><p className="a-caption">A new folder will be created here. Change the default in Settings → Workspaces.</p>{!starter?.rootGit&&<p className="a-caption">No workspace-root Git repository is created.</p>}<p className="a-caption">Customize starters in Settings → Workspaces → Manage starters.</p></details>
  </>:<><label htmlFor={id+'-folder'}>Folder on {state.workspaceDefaults?.hostLabel||'this host'}</label><PathField id={id+'-folder'} value={path} directory state={state} act={act} onChange={edit(setPath)} placeholder="~/dev/my-project"/><p className="a-caption">Use files here without changing the folder's setup. Existing Amplifier chats will appear automatically.</p></>}
  {plan&&plan.disposition!=='create'&&<p role="status">{plan.disposition==='open'?'This folder already has a workspace.':plan.disposition==='attach'?'This folder already exists. Use it as a workspace?':'A file already uses this name. Choose another name.'}<span className="a-workspace-destination">{plan.path}</span></p>}
  {error&&<p role="alert" className="a-danger">{error}{uncertain&&<> The workspace change was not confirmed. Do not submit it again. Check the workspace list before starting another setup.<span className="a-workspace-destination">{uncertain.action}: {uncertain.args.planId||uncertain.args.path}</span></>}</p>}
  <div className="a-workspace-setup-actions"><button type="button" className="a-link" disabled={locked} onClick={onCancel}>Cancel</button>{plan&&['open','attach'].includes(plan.disposition)?<button type="button" className="a-primary" disabled={locked} onClick={useExisting}>{plan.disposition==='open'?'Open workspace':'Use folder'}</button>:<button type="submit" className="a-primary" disabled={locked||!(kind==='create'?name.trim():path.trim())}>{busy?'Saving…':kind==='create'?'Create workspace':'Use folder'}</button>}</div>
  <button type="button" className="a-link" disabled={busy} onClick={()=>{setKind(kind==='create'?'attach':'create');setPlan(null);setError('')}}>{kind==='create'?'Use an existing folder':'Create a new workspace'}</button>
  </fieldset>
 </form>;
}

export function WorkspacePicker({state,act,setup,onChange}){
 const [mode,setMode]=useState(null),[rows,setRows]=useState([]),[query,setQuery]=useState(''),[error,setError]=useState(''),[choiceError,setChoiceError]=useState(''),[more,setMore]=useState(false),[page,setPage]=useState(0),[loading,setLoading]=useState(true),[total,setTotal]=useState(0),[retry,setRetry]=useState(0),[saving,setSaving]=useState(false);
 const search=useRef(null),submitting=useRef(false),list=useRef(null),id=useId(),pageSize=40;
 const setupLock=useRef(false),[setupLocked,setSetupLocked]=useState(false);
 // Back belongs to this form visit too: unmounting it must not discard a
 // pending or uncertain write and expose a fresh submit for the same intention.
 const lockSetup=locked=>{setupLock.current=locked;setSetupLocked(locked)};
 const backToWorkspaces=()=>{if(!setupLock.current&&!submitting.current)setMode(null)};
 useEffect(()=>{if(!mode)search.current?.focus()},[mode]);
 useEffect(()=>{
  if(mode)return;
  let current=true;setLoading(true);setError('');setRows([]);
  const timer=setTimeout(()=>{
   Promise.resolve(act('workspace.list',{query,offset:page*pageSize,limit:pageSize})).then(value=>{
    const result=receipt(value);if(!result?.accepted)throw Error(result?.error||'Could not load workspaces.');
    if(current){setRows(result.result.items);setMore(result.result.nextOffset!=null);setTotal(result.result.total||0);if(list.current)list.current.scrollTop=0}
   }).catch(err=>{if(current)setError(err.message)}).finally(()=>{if(current)setLoading(false)});
  },query?150:0);
  return()=>{current=false;clearTimeout(timer)};
 },[query,page,state.workspaces?.length,mode,retry]);
 const choose=async path=>{
  if(submitting.current)return;submitting.current=true;setSaving(true);setChoiceError('');
  try{await onChange({workspace:path,location:{kind:path?'workspace':'managed'}})}catch(err){setChoiceError(err.message)}finally{submitting.current=false;setSaving(false)}
 };
 const selected=setup.location?.kind==='managed'?'':setup.workspace||'';
 const parent=path=>{const parts=path.split('/').filter(Boolean);parts.pop();return parts.length>3?'…/'+parts.slice(-3).join('/'):'/'+parts.join('/')};
 if(mode)return <div className="a-workspace-picker"><button type="button" className="a-link a-picker-back" disabled={setupLocked||saving} onClick={backToWorkspaces}><ArrowLeft/>Back to workspaces</button><h3>{mode==='create'?'New workspace':'Use an existing folder'}</h3><WorkspaceForm state={state} act={act} mode={mode} fromDraft onLockChange={lockSetup} onCancel={backToWorkspaces} onDone={result=>choose(result.path)}/>{choiceError&&<p role="alert">{choiceError}</p>}</div>;
 return <div className="a-workspace-picker" aria-busy={saving}>
  <button type="button" className="a-picker-choice" aria-pressed={!selected} disabled={saving} onClick={()=>choose('')}><MessageCircle/><span><strong>No workspace</strong><small>Keep this conversation on its own.</small></span>{!selected&&<Check/>}</button>
  <label className="a-picker-search" htmlFor={id+'-search'}><Search/><input ref={search} id={id+'-search'} type="search" maxLength={500} aria-label="Find a workspace" placeholder="Search workspaces by name or folder" value={query} onChange={e=>{setPage(0);setQuery(e.target.value)}}/></label>
  <div ref={list} className="a-picker-results" aria-label="Workspaces" aria-busy={loading}>
   {loading?<p role="status">Finding workspaces…</p>:error?<p role="alert">{error} <button type="button" className="a-link" onClick={()=>setRetry(retry+1)}>Try again</button></p>:rows.length?<ul>{rows.map(row=><li key={row.id}><button type="button" className="a-picker-choice" aria-label={row.name+' · '+row.path} aria-pressed={selected===row.path} disabled={saving} title={row.path} onClick={()=>choose(row.path)}><Folder/><span><strong>{row.name}</strong><small>{parent(row.path)}</small></span>{selected===row.path&&<Check/>}</button></li>)}</ul>:<p role="status">{query?'No matching workspaces. Try a name or part of its folder path.':'No workspaces yet. Create one or use an existing folder below.'}</p>}
  </div>
  {choiceError&&<p role="alert">{choiceError}</p>}
  {!loading&&!error&&(page>0||more)&&<div className="a-picker-pages"><span>{page*pageSize+1}–{page*pageSize+rows.length} of {total}</span><button type="button" className="a-link" disabled={!page} onClick={()=>setPage(page-1)}>Previous</button><button type="button" className="a-link" disabled={!more} onClick={()=>setPage(page+1)}>Next</button></div>}
  <div className="a-picker-actions"><button type="button" disabled={saving} onClick={()=>setMode('create')}><Plus/>New workspace</button><button type="button" disabled={saving} onClick={()=>setMode('attach')}><FolderOpen/>Use existing folder</button></div>
 </div>;
}

export function WorkspaceSettings({state,act,dispatch=act,navigate}){
 const [root,setRoot]=useState(state.settings?.workspaces?.defaultRoot||''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
 const [pinnedStatus,setPinnedStatus]=useState(''),[pinnedSaving,setPinnedSaving]=useState(false);
 const pinnedLocation=state.view?.navPinnedWorkspaceLocation==='workspaces'?'workspaces':'pinned';
 const save=async e=>{e.preventDefault();setBusy(true);try{const result=receipt(await dispatch('settings.update',{patch:{workspaces:{defaultRoot:root.trim()}}}));if(!result||result.accepted===false)throw Error(result?.error||'Could not save.');setStatus('Saved. Existing workspaces stay where they are.')}catch(err){setStatus(err.message)}finally{setBusy(false)}};
 const savePinnedLocation=async value=>{setPinnedSaving(true);setPinnedStatus('Saving…');try{const result=receipt(await act('view.update',{patch:{navPinnedWorkspaceLocation:value}}));if(result?.accepted!==true)throw Error(result?.error||'Could not confirm the sidebar change.');setPinnedStatus('Saved for this browser.')}catch(error){setPinnedStatus(error.message||'Could not confirm the sidebar change.')}finally{setPinnedSaving(false)}};
 useSettingsDraft('workspace-root',{dirty:root!==(state.settings?.workspaces?.defaultRoot||''),label:'Workspace folder default',discard:()=>setRoot(state.settings?.workspaces?.defaultRoot||''),review:()=>navigate?.('workspaces')});
 return <>
  <form className="a-workspace-setup" onSubmit={save}>
   <h3>Where new workspaces live</h3><p>Name a workspace and Amplifier creates its folder here.</p>
   <label htmlFor="default-workspace-root">Default workspace folder on {state.workspaceDefaults?.hostLabel||'this host'}</label>
   <PathField id="default-workspace-root" value={root} directory state={state} act={act} onChange={setRoot} placeholder={state.workspaceDefaults?.root}/>
   <p className="a-caption">Leave blank to use Amplifier’s workspace folder. This only affects new workspaces.</p>
   <button className="a-primary" disabled={busy}>Save</button>{status&&<p role="status">{status}</p>}
   <label><input type="checkbox" checked={!!state.settings?.workspaces?.showPaths} onChange={e=>act('settings.update',{patch:{workspaces:{showPaths:e.target.checked}}})}/>Show folder paths in the sidebar</label>
  </form>
  <section className="a-workspace-setup" aria-label="Workspace sidebar">
   <h3>Workspace sidebar</h3>
   <label htmlFor="pinned-workspace-location">Pinned workspaces</label>
   <select id="pinned-workspace-location" aria-label="Pinned workspaces" value={pinnedLocation} disabled={pinnedSaving} aria-busy={pinnedSaving||undefined} data-action="view.update" onChange={event=>void savePinnedLocation(event.target.value)}>
    <option value="pinned">In Pinned section</option><option value="workspaces">At the top of Workspaces</option>
   </select>
   <p className="a-caption">Saved for this browser. Existing pin choices and their order stay the same.</p>
   {pinnedStatus&&<p role="status">{pinnedStatus}</p>}
  </section>
  <section className="a-workspace-setup"><h3>Starting setups</h3><p>Choose a built-in starter when you create a workspace. For reusable team setups, manage your own copies separately.</p><button type="button" className="a-link" data-settings-destination="workspace-starters" onClick={()=>navigate?.('workspace-starters')}>Manage starters →</button><p className="a-caption">Advanced customization · affects new workspaces only.</p></section>
 </>;
}
