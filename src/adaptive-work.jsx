import React,{useContext,useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {ArrowRight,Search,Plus,CheckCircle2,Inbox,Folder,X} from 'lucide-react';
import {WorkNavigationContext} from './work-navigation';
import {useNavigationController} from './shell/navigation-components';
import {NavigationResourceStatus} from './shell/navigation-resource-status';
import {hasNavigationResource} from './shell/navigation-demand';
import {useChatTitle} from './use-chat-title';
import {useActivityClock} from './navigation-details';
import {readItems,unreadChatItems} from './attention';
import {relativeActivity,activityFor} from './navigation-presentation';
import {chatAge,chatFiltersActive} from './chat-navigation';
import {ChatFilterToggle,ChatFilterTray,CLEAR_CHAT_FILTERS} from './chat-filters';
import {startingWorkView,normalizeWorkView,normalizeFilterOverride,workspaceChatQuery,currentWorkspaceChatQuery,currentWorkPage,currentWorkContext,workReadingKey,rememberHomeScroll,readFocusCursor,saveFocusCursor,focusPosition,stepFocus} from './adaptive-work.js';
import {LandingToolbar,WorkLandingFrame,WorkStatusFilters,FocusNavigation} from './work-landing';
export {WorkViewSwitcher} from './work-landing';
import {workGroups as groups,workAction} from './work-status';


function WorkCard({chat,kind,state,act,hero=false,compact=false,hideWorkspace=false}){
 const title=useChatTitle(chat).title,activity=activityFor(chat,state),now=useActivityClock();
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const receipts=unreadChatItems(state,chat.id);
 const receiptKey=JSON.stringify(receipts.map(row=>[row.id,row.fingerprint])),reviewOwner=useRef(null),currentReceipts=useRef(receiptKey);
 currentReceipts.current=receiptKey;
 useEffect(()=>{setError('')},[receiptKey]);
 useEffect(()=>()=>{reviewOwner.current=null},[]);
 const at=chat.recentActivityAt||chat.navigationActivityAt||chat.createdAt,time=relativeActivity(at,now);
 const validTime=typeof at==='number'&&Number.isFinite(at)&&at>0&&Number.isFinite(new Date(at*1000).getTime());
 const verb=workAction(kind,activity);
 const showCta=hero||!(compact&&kind==='idle');
 const showWorkspace=!hideWorkspace;
 async function review(){if(!receipts.length||reviewOwner.current)return;
  const owner={key:receiptKey};reviewOwner.current=owner;setBusy(true);setError('');try{
  const response=await readItems(act,receipts);
  if(response?.accepted!==true)throw Error(response?.error||'The read state could not be confirmed. Your response is kept.');
 }catch(error){if(reviewOwner.current===owner&&currentReceipts.current===owner.key)setError(error.message)}
 finally{if(reviewOwner.current===owner){reviewOwner.current=null;setBusy(false)}}}
 return <article className={'a-work-card'+(hero?' is-hero':'')+(compact?' is-compact':'')} data-session-id={chat.id} data-kind={kind}>
  {(showWorkspace||validTime)&&<div className="a-work-card-meta">{showWorkspace&&<span>{chat.location?.kind==='managed'?'No workspace':chat.workspaceName||'Workspace'}</span>}{validTime&&<time dateTime={new Date(at*1000).toISOString()} title={'Last activity: '+time.long}>{time.short==='now'?'Just now':time.short+' ago'}</time>}</div>}
  <button className="a-work-card-open" type="button" onClick={()=>act('session.select',{id:chat.id})} data-action="session.select"><h3>{title}</h3>{chat.description&&<p>{chat.description}</p>}{showCta&&<span className={'a-work-card-cta'+(hero?' a-primary':'')}>{verb}<ArrowRight size={16}/></span>}</button>
  {(kind!=='idle'||receipts.length>0)&&<div className="a-work-card-foot"><span className="a-work-status" data-kind={activity.kind}><i/>{activity.kind==='idle'?'Saved conversation':activity.label}</span>{receipts.length>0&&<button type="button" disabled={busy} aria-label={'Mark response reviewed: '+title} onClick={review}>{busy?'Saving…':'Mark read'}<CheckCircle2 size={14}/></button>}</div>}
  {error&&<p role="alert">{error}</p>}
 </article>;
}

export function AdaptiveWorkHome({host,state,act,presentation}){
 const model=useNavigationController(host,'chats');
 return <AdaptiveWorkChats model={model} state={state} act={act} presentation={presentation}/>;
}

export function AdaptiveWorkChats({model,state,act,presentation={},workspaceId=null,workspaceView,onWorkspaceView}){
 const nav=useContext(WorkNavigationContext),localView=workspaceId?workspaceView:state.view||{};
 const shellView=model.state?.view||{};
 const globalFilters={navAge:state.view?.navAge??shellView.navAge,navShowAgentCreated:state.view?.navShowAgentCreated??shellView.navShowAgentCreated,navHidePinned:state.view?.navHidePinned??shellView.navHidePinned};
 const localOverride=normalizeFilterOverride(workspaceId?workspaceView?.workHomeFilters:state.view?.workHomeFilters);
 const effectiveFilters=localOverride?{...globalFilters,...localOverride}:globalFilters;
 const view={...localView,...effectiveFilters,workHomeFilters:localOverride};
 const pinnedScope=workspaceId||model.state.workHomePinnedScope,value=model.state.workHome,ready=(!workspaceId||currentWorkspaceChatQuery(state.view?.workWorkspaceChats,view,workspaceId))&&hasNavigationResource(model.state,'workHome')&&currentWorkPage(value,view,pinnedScope);
 const mode=view.workHomeView?normalizeWorkView(view.workHomeView):startingWorkView(presentation);
 const scope=pinnedScope||view.workHomeScope||'all',filter=view.workHomeFilter||'all',query=view.workHomeQuery||'';
 const context=currentWorkContext(model.state.workHomeContext,view,pinnedScope),workspace=context?.workspace;
 const pane=useRef(null),identity=workspaceId?'workspace:'+workspaceId+':chats':'home';
 const focusStorageKey=workspaceId?'amplifier.work-focus.v1:'+identity:undefined;
 const [filtersOpen,setFiltersOpen]=useState(false),filterTrayId=useId(),filterToggleRef=useRef(null);
 const [search,setSearch]=useState(query),timer=useRef(null),pendingSearch=useRef(null),flush=useRef(null),searchInput=useRef(null);
 const [focusCursor,setFocusCursor]=useState(()=>readFocusCursor(globalThis.window,focusStorageKey)),focusPending=useRef(null),focusRestore=useRef(null);
 useEffect(()=>{
  if(typeof document==='undefined'||typeof window==='undefined')return;
  const cancel=()=>{focusRestore.current=null};
  const moved=event=>{if(focusRestore.current&&event.target!==focusRestore.current.owner)cancel()};
  document.addEventListener('pointerdown',cancel,true);document.addEventListener('focusin',moved,true);
  window.addEventListener('blur',cancel);document.addEventListener('visibilitychange',cancel);
  return()=>{cancel();document.removeEventListener('pointerdown',cancel,true);document.removeEventListener('focusin',moved,true);
   window.removeEventListener('blur',cancel);document.removeEventListener('visibilitychange',cancel)};
 },[]);
 useEffect(()=>{setSearch(query)},[query]);useEffect(()=>()=>flush.current?.(),[]);
 const patch=values=>workspaceId?onWorkspaceView(values):act('view.update',{patch:values});
 const setLocalFilters=next=>{
  if(workspaceId)return onWorkspaceView({workHomeFilters:next,workHomePages:{}});
  return act('view.update',{patch:{workHomeFilters:next,workHomePages:{}}});
 };
 const filterAct=(name,args)=>{
  if(name!=='view.update')return act(name,args);
  if(localOverride)return setLocalFilters({...localOverride,...args.patch});
  if(workspaceId)onWorkspaceView({workHomePages:{}});
  return act('view.update',{patch:workspaceId?args.patch:{...args.patch,workHomePages:{}}});
 };
 const localScope={
  label:workspaceId?'Only this workspace':'Only Home',
  active:!!localOverride,
  onToggle:next=>setLocalFilters(next?{navAge:chatAge(effectiveFilters),navShowAgentCreated:effectiveFilters.navShowAgentCreated===true,navHidePinned:effectiveFilters.navHidePinned===true}:null),
  onUseGlobal:()=>setLocalFilters(null),
 };
 const requestedQuery=workspaceId?JSON.stringify(workspaceChatQuery(view,workspaceId)):null;
 useEffect(()=>{
  // A late request from another workspace is never used as this tab's query.
  // Reassert only the active bounded request, not any saved browser choices.
  if(workspaceId&&!currentWorkspaceChatQuery(state.view?.workWorkspaceChats,view,workspaceId))
   act('view.update',{patch:{workWorkspaceChats:JSON.parse(requestedQuery)}});
 },[requestedQuery,state.view?.workWorkspaceChats]);
 const readingKey=workReadingKey({...view,workHomeScope:scope},mode);
 useLayoutEffect(()=>{
  const scrollPane=workspaceId?pane.current?.closest('.a-adaptive-home'):pane.current;
  if(ready&&scrollPane)return rememberHomeScroll(scrollPane,readingKey,workspaceId?'amplifier.work-reading.v1:'+identity:undefined);
 },[ready,readingKey,identity]);
 const flushSearch=()=>{clearTimeout(timer.current);const value=pendingSearch.current;pendingSearch.current=null;if(value!==null)patch({workHomeQuery:value,workHomePages:{}})};
 flush.current=flushSearch;
 const chooseScope=scope=>{if(pinnedScope)return;clearTimeout(timer.current);pendingSearch.current=null;setSearch('');patch({workHomeScope:scope,workHomeQuery:'',workHomePages:{}})};
 const changeSearch=value=>{setSearch(value);pendingSearch.current=value;clearTimeout(timer.current);timer.current=setTimeout(flushSearch,220)};
 const pages=ready?value.groups:{},total=Object.values(pages).reduce((sum,page)=>sum+page.total,0);
 const stateForCards=model.state;
 const projects=[...new Map([...(model.state.workspaceShortcuts||[]).map(row=>({...row,id:row.workspaceId||row.id,name:row.customName||row.name})),...(workspace?[workspace]:[])].filter(row=>row.id&&row.name).map(row=>[row.id,row])).values()];
 const setFilter=key=>patch({workHomeFilter:key});
 // Search/page loading must not disable a click as the search field blurs.
 // Creation needs the confirmed project, not a matching page of search results.
 const canStart=!!context&&!context.unavailable&&(scope==='all'||scope==='managed'||!!workspace?.path);
 const newChat=event=>{if(canStart)return nav.newChat(scope==='all'||scope==='managed'?{location:{kind:'managed'}}:{workspaceId:workspace.id,workspace:workspace.path,location:{kind:'workspace'}},event)};
 const activeChatFilters=chatFiltersActive(view);
 const unfilteredTotal=Number.isInteger(value?.unfilteredTotal)?value.unfilteredTotal:null;
 const filteredEmpty=activeChatFilters&&unfilteredTotal!==null&&unfilteredTotal>0;
 const showAllChats=()=>{filterAct('view.update',{patch:CLEAR_CHAT_FILTERS});filterToggleRef.current?.focus()};
 function pageGroup(kind,limit,{featured=false,compact=false}={}){
  const page=pages[kind];if(!page)return null;
  const items=limit?page.items.slice(0,limit):page.items;
  return <section className="a-work-group" key={kind} data-group={kind} aria-label={groups[kind].title}><div className="a-work-group-heading"><h2>{groups[kind].title}</h2>{kind!=='idle'&&<span>{page.total}</span>}{limit&&page.total>limit&&<button type="button" aria-label={'See all '+groups[kind].title.toLowerCase()} onClick={()=>setFilter(kind)}>{kind==='idle'?'Browse saved chats':'See all'}<ArrowRight size={14}/></button>}</div>
   <div className="a-work-group-items">{items.map((chat,index)=><WorkCard key={chat.id} chat={chat} kind={kind} state={stateForCards} act={act} compact={compact||featured&&index>0} hideWorkspace={!!workspaceId}/>)}</div>
   {!page.total&&<p className="a-work-empty">{groups[kind].empty}</p>}
   {!limit&&page.pages>1&&<div className="a-work-pagination"><button type="button" aria-disabled={!page.index||undefined} onClick={()=>{if(page.index)patch({workHomePages:{...view.workHomePages,[kind]:page.index-1}})}}>Previous</button><span>{page.start+1}–{page.end} of {page.total}</span><button type="button" aria-disabled={page.index+1>=page.pages||undefined} onClick={()=>{if(page.index+1<page.pages)patch({workHomePages:{...view.workHomePages,[kind]:page.index+1}})}}>Next</button></div>}
  </section>;
 }
 const focusKey=JSON.stringify([scope,view.workHomeScope||'all',query,view.navAge,view.navShowAgentCreated,view.navHidePinned,!!localOverride]);
 const savedFocus=focusCursor?.key===focusKey?focusCursor:null;
 const focusKind=filter!=='all'?filter:pages[savedFocus?.kind]?.items.length?savedFocus.kind:Object.keys(groups).find(key=>pages[key]?.items.length);
 const focusPage=pages[focusKind],focus=focusPosition(focusPage,savedFocus?.kind===focusKind?savedFocus:null),focusChat=focus&&focusPage.items[focus.index];
 const focusMode=mode==='focus';
 const rememberFocus=value=>{setFocusCursor(value);saveFocusCursor(window,value,focusStorageKey)};
 useLayoutEffect(()=>{
  // Committed search/scope changes start a pass even with no result or while
  // another Home mode is visible. Otherwise returning revives the old key.
  if(focusCursor&&focusCursor.key!==focusKey){
   focusPending.current=null;focusRestore.current=null;rememberFocus(null);
  }
  if(!ready||!focusMode||!focus)return;
  // Do not overwrite the destination cursor while a page request is settling.
  if(focusPending.current?.key!==focusKey||focusPending.current?.kind!==focusKind)focusRestore.current=null;
  if(focusPending.current?.key===focusKey&&focusPending.current.page!==(view.workHomePages?.[focusKind]||0))return;
  focusPending.current=null;
  const next={key:focusKey,kind:focusKind,...focus};
  if(JSON.stringify(next)!==JSON.stringify(focusCursor))rememberFocus(next);
  if(focusRestore.current){
   const {direction,owner}=focusRestore.current,active=document.activeElement;
   // The old paging button can disappear during the read. Restore only while
   // that gesture still owns focus, never after the user moved to Search/Filters.
   if(active===owner||active===document.body&&!owner?.isConnected)
    pane.current?.querySelector(`[data-focus-move="${direction}"]`)?.focus();
   focusRestore.current=null;
  }
 },[ready,focusMode,focusKey,focusKind,focus?.page,focus?.index,focus?.id]);
 const moveFocus=(direction,restart=false)=>{
  const next=restart?{page:0,index:0,id:focusPage.index===0?focusPage.items[0]?.id:null}:stepFocus(focusPage,focus,direction);
  if(!next)return;
  rememberFocus({key:focusKey,kind:focusKind,...next});
  if(next.page!==focusPage.index){
   focusPending.current={key:focusKey,kind:focusKind,page:next.page};
   focusRestore.current={direction:direction>0?'next':'previous',owner:document.activeElement};
   patch({workHomePages:{...view.workHomePages,[focusKind]:next.page}});
  }
 };
 const lastFocus=focus&&focusPage.start+focus.index+1===focusPage.total;
 const filters=ready&&<WorkStatusFilters value={filter} counts={Object.fromEntries(Object.entries(pages).map(([key,page])=>[key,page.total]))} onChange={setFilter} hideEmpty/>;
 const toolbar=workspaceId?null:<LandingToolbar mode={mode} onMode={workHomeView=>patch({workHomeView})} actions={<button type="button" className="a-home-create a-soft" aria-label="New chat" disabled={!canStart} onClick={newChat}><Plus/><span>New chat</span></button>}/>;
 const primaryCount=(pages.attention?.total>0?1:0)+(pages.unread?.total>0?1:0);
 const content=<>
   <div className="a-home-query">
    <label className="a-home-search"><Search size={18}/><input ref={searchInput} type="search" aria-label="Search your work" placeholder={workspaceId?'Find chats in this workspace…':'Find your work…'} maxLength={500} value={search} onChange={event=>changeSearch(event.target.value)} onBlur={flushSearch}/>{search&&<button type="button" className="a-icon" aria-label="Clear work search" onClick={()=>{changeSearch('');searchInput.current?.focus()}}><X size={16}/></button>}</label>
    {!workspaceId&&<select aria-label="Work scope" value={scope} disabled={!!pinnedScope} onChange={event=>chooseScope(event.target.value)}>{pinnedScope?<option value={scope}>{projects.find(row=>row.id===scope)?.name||'Unavailable workspace'}</option>:<><option value="all">All workspaces</option><option value="managed">No workspace</option>{projects.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</>}</select>}
    {workspaceId&&<button type="button" className="a-home-create a-soft" aria-label="New chat" disabled={!canStart} onClick={newChat}><Plus/><span>New chat</span></button>}
    <ChatFilterToggle buttonRef={filterToggleRef} open={filtersOpen} controlsId={filterTrayId} view={view} onToggle={()=>setFiltersOpen(open=>!open)} label="Chat filters" title="Chat filters" className="a-soft a-home-filter-toggle" showLabel isLocal={!!localOverride}/>
   </div>
   <ChatFilterTray id={filterTrayId} open={filtersOpen} view={view} act={filterAct} className="a-recent-filter-tray a-home-filter-tray" localScope={localScope}/>
   {!workspaceId&&workspace&&!context.unavailable&&<div className="a-home-project"><Folder/><strong>{workspace.name}</strong><button type="button" onClick={()=>nav.browse('workspace',workspace.id)}>Open workspace<ArrowRight/></button></div>}
   <NavigationResourceStatus state={model.state} resource="workHome" label="your work" refresh={model.refreshResources}/>
   {!ready&&!model.state.navigationResourcePending?.workHome&&<p role="status">Loading your work…</p>}
   {ready&&value.unavailable?<p role="alert">This workspace is unavailable. {!pinnedScope&&<button type="button" onClick={()=>chooseScope('all')}>Show all work</button>}</p>:ready&&<>
    {filters}
    {!total?<div className="a-home-welcome"><Inbox size={32}/><h2>{query?'No matching work.':filteredEmpty?'No chats match your filters.':'A fresh place to begin.'}</h2><p>{query?'Try another phrase or widen your filters.':filteredEmpty?'Your filters are hiding older or background chats.':'Bring a question, an idea, or a project. You can organize it as it grows.'}</p><div className="a-home-welcome-actions">{query?<button type="button" className="a-primary" onClick={()=>changeSearch('')}>Clear search<ArrowRight/></button>:filteredEmpty?<><button type="button" className="a-primary" onClick={showAllChats}>Show all chats<ArrowRight/></button><button type="button" className="a-soft" disabled={!canStart} onClick={newChat}>Start a chat</button></>:<button type="button" className="a-primary" disabled={!canStart} onClick={newChat}>Start a chat<ArrowRight/></button>}</div></div>:
     focusMode?<div className="a-home-focus"><div className="a-focus-caption"><h2>{groups[focusKind].title}</h2>{focusPage.total>1&&<button type="button" onClick={()=>patch({workHomeView:'brief',workHomeFilter:focusKind})}>See all {focusPage.total}<ArrowRight size={15}/></button>}</div>{focusChat?<><WorkCard key={focusChat.id} chat={focusChat} kind={focusKind} state={stateForCards} act={act} hero hideWorkspace={!!workspaceId}/>
      {focusPage.total>1&&<FocusNavigation position={focusPage.start+focus.index+1} total={focusPage.total} previousDisabled={!focusPage.start&&!focus.index} onPrevious={()=>moveFocus(-1)} onNext={()=>moveFocus(1,lastFocus)} nextLabel={lastFocus?'Start again':'Next'} name={focusChat.title}/>}
</>:<p className="a-work-empty">{groups[focusKind].empty}</p>}
     </div>:
     filter!=='all'?<div className="a-home-filtered">{pageGroup(filter)}</div>:
     <>{primaryCount===0?<div className="a-home-clear"><CheckCircle2/><div><h2>You’re up to date.</h2><p>Nothing needs your attention right now.</p></div></div>:<div className="a-home-brief" data-columns={primaryCount}>
      {pages.attention?.total>0&&pageGroup('attention',3,{featured:true})}
      {pages.unread?.total>0&&pageGroup('unread',3,{featured:true})}
     </div>}{pages.working?.total>0&&<div className="a-home-running">{pageGroup('working',3,{compact:true})}</div>}
     {pages.waiting?.total>0&&<div className="a-home-recent">{pageGroup('waiting',3,{compact:true})}</div>}
     {pages.paused?.total>0&&<div className="a-home-recent">{pageGroup('paused',3,{compact:true})}</div>}
     {pages.idle?.total>0&&<div className="a-home-recent">{pageGroup('idle',4,{compact:true})}</div>}</>}
   </>}
 </>;
 return workspaceId?<section ref={pane} className="a-workspace-chats" aria-label="Workspace chats" data-view={mode}>{content}</section>:<WorkLandingFrame paneRef={pane} mode={mode} presentation={presentation}
  title={focusMode?'One thing at a time.':'Home'}
  toolbar={toolbar}>{content}</WorkLandingFrame>;
}
