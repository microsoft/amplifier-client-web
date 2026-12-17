import {revealNavigationTitles} from './navigation-title';
import {useRegionActivity} from './activity-region';
import React,{useEffect,useId,useRef,useState} from 'react';
import {ArrowLeft,ChevronRight,Folder,FolderDot,MoreHorizontal,Search,FolderPlus,Pencil,Trash2,MessageCircle,MessageSquarePlus,Pin,PinOff,ArrowUp,ArrowDown} from 'lucide-react';
import {NavigationRow,NavigationStatus,WorkspaceDetails,useActivityClock,navigationDetailsContext} from './navigation-details';
import {workspaceContext,parentPath,pinnedWorkspaceSubtitle} from './navigation-presentation';
import {chatAge,movePin} from './chat-navigation';
import {ChatFilterToggle,ChatFilterTray} from './chat-filters';
import {normalizeFilterOverride} from './adaptive-work.js';
import {LandingCollection} from './work-landing';

export function WorkspaceRow({row,state,act,now,open,newChat,browse,onEdit,compact=false,pinnedShortcut=false,pinnedInList=false,handle,floating=false,landing=false}){
 const workspace=!!row.workspaceId;
 const countsPending=row.navigationCountsRetained===true;
 const count=workspace?row.chatCount:row.descendantWorkspaceCount,knownCount=!countsPending&&Number.isSafeInteger(count)&&count>=0;
 const noun=workspace?(count===1?'chat':'chats'):(count===1?'workspace':'workspaces');
 const countLabel=countsPending?'Updating workspace activity':knownCount?`${count} ${noun}`:workspace?'Chat count unavailable':'Workspace count unavailable';
 const selectedWorkspace=state.view?.workSurface==='workspace'?state.view.workWorkspaceId||state.selectedWorkspaceId:null;
 const selected=workspace&&row.workspaceId===selectedWorkspace;
 const canDraft=workspace&&row.available!==false&&typeof row.path==='string'&&row.path.length>0&&row.path.length<=4000&&!row.path.includes('\0')&&(/^(\/|[a-zA-Z]:[\\/]|\\\\)/.test(row.path))&&!row.path.split(/[\\/]/).includes('..');
 const browseLabel='Browse '+row.path,pinKey='workspace:'+row.workspaceId;
 const mixed=state.pinnedItemIds, pins=mixed||state.pinnedWorkspaceIds||[],key=mixed?pinKey:row.workspaceId,index=pins.indexOf(key),orderAction=mixed?'navigation.pinOrder':'workspace.pinOrder';
 const [error,setError]=useState(''),moveOwner=useRef(null);
 const moveContext=row.workspaceId+'|'+navigationDetailsContext(state);
 if(moveOwner.current?.context!==moveContext)moveOwner.current={context:moveContext};
 useEffect(()=>{setError('')},[moveContext]);
 useEffect(()=>()=>{moveOwner.current=null},[]);
 const move=async offset=>{const requested={context:moveContext};moveOwner.current=requested;try{setError('');const result=await act(orderAction,{ids:movePin(pins,key,pins[index+offset])});const receipt=result?.result?.accepted!==undefined?result.result:result;if(receipt?.accepted===false)throw Error(receipt.error||'Could not reorder pins.')}catch(err){if(moveOwner.current===requested)setError(err.message||'Could not reorder pins.')}};
 const [actionPending,setActionPending]=useState(false),actionFlight=useRef(null),actionContext=useRef({context:moveContext});
 if(actionContext.current?.context!==moveContext)actionContext.current={context:moveContext};
 useEffect(()=>()=>{actionContext.current=null},[]);
 const change=async(action,args,close)=>{
  if(actionFlight.current)return;
  const requested={owner:actionContext.current};actionFlight.current=requested;setActionPending(true);setError('');
  try{
   const response=await act(action,args),receipt=response?.result?.accepted!==undefined?response.result:response;
   if(receipt?.accepted!==true)throw Error(receipt?.error||'The workspace change could not be confirmed. Review its current state before trying again.');
   if(actionContext.current===requested.owner)close();
  }catch(failure){if(actionContext.current===requested.owner)setError(failure.message||'The workspace change could not be confirmed.')}
  finally{if(actionFlight.current===requested)actionFlight.current=null;if(actionContext.current!==null)setActionPending(false)}
 };
 const counts=countsPending?{}:row.activityCounts||{},summary=counts.attention?{kind:'attention',attentionType:counts.error?'error':counts.decision?'decision':counts.blocked?'blocked':'error',label:`${counts.attention} chats need attention`}:counts.working?{kind:'working',label:`${counts.working} chats working`}:counts.waiting?{kind:'waiting',label:`${counts.waiting} chats waiting`}:!countsPending&&row.unread?{kind:'unread',label:`${row.unread} chats with unread activity`}:counts.paused?{kind:'paused',label:`${counts.paused} chats paused`}:null;
 const paths=!!state.settings?.workspaces?.showPaths;
 const subtitle=pinnedShortcut?pinnedWorkspaceSubtitle(row,paths):paths?row.path:'in '+workspaceContext(row);
 const content=<>{handle}
  <button type="button" className="a-workspace-select" data-tooltip="off" onPointerEnter={revealNavigationTitles} onFocus={revealNavigationTitles} data-navigation-select data-action={workspace?'workspace.select':'view.update'} aria-label={workspace?'Open chats in '+row.path:browseLabel} aria-pressed={workspace?selected:undefined} onClick={()=>workspace?open(row):browse(row.path)}>
   {pinnedShortcut?<span className="a-workspace-identity"><Folder aria-hidden="true"/>{summary&&<NavigationStatus activity={summary}/>}</span>:pinnedInList?<span className="a-navigation-status a-workspace-pin-mark" aria-hidden="true"><Pin/></span>:summary?<NavigationStatus activity={summary}/>:<span className="a-navigation-status" aria-hidden="true">{workspace?<FolderDot/>:<Folder/>}</span>}<span className="a-workspace-label"><span data-scroll-title><span>{row.customName||row.name}</span></span><small className="a-workspace-result-path" data-scroll-title><span>{subtitle}</span></small>{landing&&<small className="a-landing-status">{workspace&&summary?summary.label:countLabel}</small>}</span>
   {!pinnedShortcut&&<span className="a-workspace-count" aria-label={countLabel}>{knownCount?count:'—'}</span>}{!workspace&&row.canBrowse&&<ChevronRight className="a-workspace-arrow"/>}
  </button>
  {!compact&&workspace&&row.canBrowse&&<button type="button" className="a-workspace-drill" data-action="view.update" aria-label={browseLabel} title={`${row.descendantWorkspaceCount} nested workspaces`} onClick={()=>browse(row.path)}><ChevronRight/></button>}
  {compact&&workspace&&<button type="button" className="a-icon a-workspace-new-chat" data-action="session.draft" aria-label={'New chat in '+row.path} title={canDraft?'New chat in '+row.path:'Workspace folder unavailable'} disabled={!canDraft} onClick={e=>{e.stopPropagation();newChat(row)}}><MessageSquarePlus/></button>}
 </>;
 const className=`a-workspace-row ${landing?'a-landing-workspace ':''}${workspace?'is-workspace':''} ${selected?'is-selected':''}${pinnedShortcut?' a-pinned-workspace':''}`;
 if(floating)return <div className={className} data-show-paths={!!state.settings?.workspaces?.showPaths}>{content}<MoreHorizontal className="a-navigation-more"/></div>;
 if(!workspace)return <div className={className} data-show-paths={!!state.settings?.workspaces?.showPaths} data-workspace-path={row.path}>{content}</div>;
 return <NavigationRow contextKey={navigationDetailsContext(state)} className={className} data-show-paths={!!state.settings?.workspaces?.showPaths} data-workspace-id={row.workspaceId} data-workspace-path={row.path} data-qualified={!row.customName&&row.pathLabel?.includes('/')} label={row.customName||row.name} details={({close})=><WorkspaceDetails row={row} now={now} countsPending={countsPending} actions={<>
  <button type="button" className="a-link" data-action="workspace.select" onClick={()=>{close();open(row)}}><MessageCircle/>Open chats</button>
  <button type="button" disabled={actionPending} aria-busy={actionPending||undefined} data-action={row.archived?'workspace.restore':'workspace.archive'} onClick={()=>change(row.archived?'workspace.restore':'workspace.archive',{id:row.workspaceId},close)}>{row.archived?'Restore workspace':'Archive workspace'}</button>
  <button type="button" disabled={actionPending} aria-busy={actionPending||undefined} data-action="workspace.pin" aria-label={(row.pinned?'Unpin workspace ':'Pin workspace ')+row.path} onClick={()=>change('workspace.pin',{id:row.workspaceId,pinned:!row.pinned},close)}>{row.pinned?<PinOff/>:<Pin/>}{row.pinned?'Unpin workspace':'Pin workspace'}</button>
  {row.pinned&&<><button type="button" data-action={orderAction} aria-label={'Move workspace up '+row.path} disabled={index<=0} onClick={()=>move(-1)}><ArrowUp/>Move up</button><button type="button" data-action={orderAction} aria-label={'Move workspace down '+row.path} disabled={index<0||index>=pins.length-1} onClick={()=>move(1)}><ArrowDown/>Move down</button></>}
  {error&&<span role="alert">{error}</span>}
  <button type="button" data-action="view.update" onClick={()=>{close();browse(row.parentPath??parentPath(row.path))}}><Folder/>Browse parent</button>
  {onEdit&&<><button type="button" data-action="view.update" onClick={()=>{close();onEdit({mode:'rename',id:row.workspaceId,name:row.customName||row.name})}}><Pencil/>Rename</button><button type="button" className="a-danger" disabled={state.library?.workspaceCount<2} data-action="view.update" onClick={()=>{close();onEdit({mode:'remove',id:row.workspaceId,name:row.customName||row.name})}}><Trash2/>Remove workspace</button></>}
 </>}/>} >{content}</NavigationRow>;
}

// The server supplies the same bounded folder projection to users and agents.
// Browsing changes only the view; workspace.select changes the active project.
export function WorkspaceExplorer({state,act,filterAct=null,globalView=null,ready=true,status=null,onOpen,onEdit,heading=true,previewLimit=Infinity,compact=false,onSelect,layout,identity='workspaces',promotedWorkspaceIds=[]}){
 const now=useActivityClock();
 const explorer=state.workspaceExplorer||{},rows=ready?(compact?(state.workspaceShortcuts||[]):explorer.rows||[]):[],crumbs=explorer.breadcrumbs||[];
 const mode=ready?explorer.mode:(state.view?.navWorkspaceMode??explorer.mode??'recent');
 const archive=ready?(explorer.archive||'active'):(state.view?.navWorkspaceArchive||explorer.archive||'active');
 const promoted=new Set(promotedWorkspaceIds);
 const [showAll,setShowAll]=useState(false);
 const [filtersOpen,setFiltersOpen]=useState(false),filterTrayId=useId(),filterToggleRef=useRef(null);
 const showFilters=!compact&&typeof filterAct==='function'&&globalView!=null;
 const filterSource=globalView??state.view??{};
 const globalFilters={navAge:filterSource.navAge??state.view?.navAge,navShowAgentCreated:filterSource.navShowAgentCreated??state.view?.navShowAgentCreated};
 const localOverride=normalizeFilterOverride(filterSource.navWorkspaceFilters??state.view?.navWorkspaceFilters,{includeHidePinned:false});
 const effectiveFilters=localOverride?{...globalFilters,...localOverride}:globalFilters;
 const setLocalFilters=next=>filterAct?.('view.update',{patch:{navWorkspaceFilters:next}});
 const workspaceFilterAct=(name,args)=>{
  if(name!=='view.update')return filterAct?.(name,args);
  if(localOverride)return setLocalFilters({...localOverride,...args.patch});
  return filterAct?.('view.update',{patch:args.patch});
 };
 const localScope={
  label:'Only this view',
  active:!!localOverride,
  onToggle:next=>setLocalFilters(next?{navAge:chatAge(effectiveFilters),navShowAgentCreated:effectiveFilters.navShowAgentCreated===true}:null),
  onUseGlobal:()=>setLocalFilters(null),
 };
 const preview=!showAll&&!explorer.filter&&mode==='recent'&&(explorer.page||1)===1;
 const shownRows=preview?rows.slice(0,previewLimit):rows;
 const [query,setQuery]=useState(()=>explorer.filter||state.view?.navWorkspaceFilter||''),pendingQuery=useRef(null);
 useEffect(()=>{pendingQuery.current=null;if(ready)setQuery(explorer.filter||'')},[state.selectedWorkspaceId]);
 useEffect(()=>{if(!ready)return;if(pendingQuery.current===null||pendingQuery.current.value===explorer.filter){pendingQuery.current=null;setQuery(explorer.filter||'')}},[explorer.filter,ready]);
 const pending=!!state.navigationResourcePending?.[compact?'workspaceShortcuts':'workspaceExplorer'];
 const [requests,setRequests]=useState(0),region=useRef(null);useRegionActivity(region,requests>0||pending||!!state.sharedHistory?.loading);
 const patch=async value=>{setRequests(count=>count+1);try{return await act('view.update',{patch:value})}finally{setRequests(count=>count-1)}};
 const browse=path=>{pendingQuery.current=null;setQuery('');return patch({navWorkspacePath:path,navWorkspaceFilter:'',navWorkspacePage:1,navWorkspaceAncestorsOpen:false,navWorkspaceMode:'folders'})};
 const search=value=>{
  const requested={value};pendingQuery.current=requested;setQuery(value);
  Promise.resolve(patch({navWorkspaceFilter:value,navWorkspacePage:1})).then(result=>{
   if(pendingQuery.current!==requested)return;
   if(!result||result.accepted===false){pendingQuery.current=null;setQuery(explorer.filter||'')}
   else pendingQuery.current=null;
  }).catch(()=>{if(pendingQuery.current===requested){pendingQuery.current=null;setQuery(explorer.filter||'')}});
 };
 const open=async row=>{if(onSelect)return onSelect(row);const result=await act('workspace.select',{id:row.workspaceId});if(result&&result.accepted!==false)await onOpen?.()};
 const newChat=async row=>{const result=await act('session.draft',{workspace:row.path,workspaceId:row.workspaceId,location:{kind:'workspace'}});if(result&&result.accepted!==false)await onOpen?.()};
 const previous=crumbs.length>3?crumbs.slice(0,-2):[],visible=previous.length?crumbs.slice(-2):crumbs;
 const page=explorer.page||1,pages=explorer.pages||1;
 const crumbLabel=crumb=>crumb.name===crumb.path?(crumb.path.replace(/[\\/]+$/,'').split(/[\\/]/).at(-1)||crumb.name):crumb.name;
 return <section ref={region} data-activity-region="workspace-folders" className="a-workspace-explorer" data-part="workspace-explorer" data-compact={compact} data-show-paths={!!state.settings?.workspaces?.showPaths} aria-label="Workspace folders">
  {!compact&&<div className="a-workspace-modes" role="group" aria-label="Workspace list"><button type="button" aria-pressed={mode==='recent'} data-action="view.update" onClick={()=>patch({navWorkspaceMode:'recent',navWorkspacePage:1})}>Recent</button><button type="button" aria-pressed={!compact&&mode!=='recent'} data-action="view.update" onClick={()=>patch({navWorkspaceMode:'folders',navWorkspacePage:1})}>Browse folders</button></div>}
  {!compact&&<label className="a-field">Workspaces<select aria-label="Workspace archive filter" value={archive} onChange={e=>patch({navWorkspaceArchive:e.target.value,navWorkspaceMode:'recent',navWorkspacePage:1})}><option value="active">Active</option><option value="archived">Archived</option><option value="all">All workspaces</option></select></label>}
  {heading&&!compact&&<div className="a-workspace-explorer-heading"><strong>Workspaces</strong><span>{explorer.totalWorkspaces||0}</span></div>}
  {!compact&&(showFilters?<div className="a-workspace-query"><div className="a-nav-search a-workspace-search"><Search/><input type="search" aria-label="Filter workspaces" placeholder="Find workspace · * ? patterns" value={query} data-action="view.update" onChange={e=>search(e.target.value)}/></div><ChatFilterToggle buttonRef={filterToggleRef} open={filtersOpen} controlsId={filterTrayId} view={effectiveFilters} onToggle={()=>setFiltersOpen(open=>!open)} label="Workspace filters" title="Workspace filters" className="a-soft a-home-filter-toggle" showLabel showHidePinned={false} isLocal={!!localOverride}/></div>:<div className="a-nav-search a-workspace-search"><Search/><input type="search" aria-label="Filter workspaces" placeholder="Find workspace · * ? patterns" value={query} data-action="view.update" onChange={e=>search(e.target.value)}/></div>)}
  {showFilters&&<ChatFilterTray id={filterTrayId} open={filtersOpen} view={effectiveFilters} act={workspaceFilterAct} className="a-recent-filter-tray a-home-filter-tray" showHidePinned={false} localScope={localScope}/>}
  {status}
  {ready&&!compact&&explorer.mode!=='recent'&&!explorer.filter&&<div className="a-workspace-location">
   <button type="button" className="a-icon" aria-label="Go to parent workspace folder" disabled={explorer.parentPath==null} data-action="view.update" onClick={()=>browse(explorer.parentPath)}><ArrowLeft/></button>
   <nav className="a-workspace-breadcrumbs" aria-label="Workspace folder path">
    {previous.length>0&&<div className="a-workspace-ancestors" data-open={!!state.view?.navWorkspaceAncestorsOpen}><button type="button" className="a-workspace-ancestor-toggle" aria-label="Show ancestor folders" aria-expanded={!!state.view?.navWorkspaceAncestorsOpen} data-action="view.update" onClick={()=>patch({navWorkspaceAncestorsOpen:!state.view?.navWorkspaceAncestorsOpen})}><MoreHorizontal/></button>{state.view?.navWorkspaceAncestorsOpen&&<div>{previous.map(crumb=><button key={crumb.path} type="button" data-action="view.update" aria-label={'Browse '+(crumb.path||'all workspace folders')} onClick={()=>browse(crumb.path)}>{crumb.path||'All workspace folders'}</button>)}</div>}</div>}
    {visible.map((crumb,index)=><React.Fragment key={crumb.path}>{(index>0||previous.length>0)&&<ChevronRight aria-hidden="true"/>}<button type="button" data-action="view.update" aria-current={index===visible.length-1?'location':undefined} title={crumb.path||'All workspace folders'} aria-label={'Browse '+(crumb.path||'all workspace folders')} onClick={()=>browse(crumb.path)}>{crumbLabel(crumb)}</button></React.Fragment>)}
   </nav>
  </div>}
  {!ready?(!pending&&<p role="status">Loading workspaces…</p>):<>
   {layout&&!compact?<LandingCollection className="a-workspace-folders" layout={layout} identity={identity} queryKey={[explorer.filter,explorer.mode,explorer.archive,explorer.path,explorer.filters?.age,explorer.filters?.showAgentCreated,explorer.filters?.local]} page={{items:shownRows,total:explorer.totalRows||0,index:page-1,pages,start:explorer.start||0,end:explorer.end||shownRows.length}} onPage={index=>patch({navWorkspacePage:index+1})}>{row=><WorkspaceRow {...{row,state,act,now,open,newChat,browse,onEdit}} landing/>}</LandingCollection>:<div className="a-workspace-folders">{shownRows.map(row=><WorkspaceRow key={row.path} {...{row,state,act,now,open,newChat,browse,onEdit,compact}} pinnedInList={promoted.has(row.workspaceId)}/>)}</div>}
   {shownRows.length<rows.length&&<button type="button" className="a-link" onClick={()=>setShowAll(true)}>More workspaces<ChevronRight/></button>}
   {!rows.length&&pending?<p role="status">Loading workspaces…</p>:!rows.length&&!state.sharedHistory?.loading&&<p className="a-nav-empty">{explorer.filter?'No matching workspaces.':explorer.archive==='archived'?'No archived workspaces.':explorer.totalWorkspaces&&explorer.mode==='folders'?'No workspaces in this folder.':'No workspaces yet. You can still start a chat.'}</p>}
   {!compact&&layout!=='focus'&&pages>1&&shownRows.length===rows.length&&<div className="a-nav-pagination a-workspace-pagination"><span>Page {page} of {pages}</span><div><button type="button" className="a-link" aria-label="Show previous workspace folders" data-action="view.update" disabled={page<=1} onClick={()=>patch({navWorkspacePage:page-1})}>Previous</button><button type="button" className="a-link" aria-label="Show more workspace folders" data-action="view.update" disabled={page>=pages} onClick={()=>patch({navWorkspacePage:page+1})}>More<ChevronRight/></button></div></div>}
  </>}
 </section>;
}
