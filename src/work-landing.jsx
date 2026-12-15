import {viewStorage} from './view-storage.js';
import React,{useLayoutEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,X} from 'lucide-react';
import {focusPosition,stepFocus,startingWorkView,normalizeWorkView,workViews,rememberHomeScroll,readWorkspaceChatChoices,saveWorkspaceChatChoices} from './adaptive-work.js';
import {workGroups} from './work-status';
import './adaptive-work.css';

function readLocal(key,fallback){try{return JSON.parse(viewStorage.getItem(key))??fallback}catch{return fallback}}
function writeLocal(key,value){try{viewStorage.setItem(key,JSON.stringify(value))}catch{}}
function readCursor(key){
 const value=readLocal(key,null);
 return value&&typeof value.key==='string'&&Number.isSafeInteger(value.page)&&value.page>=0
  &&Number.isSafeInteger(value.index)&&value.index>=-1&&(value.id===null||typeof value.id==='string')?value:null;
}
export function useLandingLayout(identity,presentation){
 const key='amplifier.work-layout.v1:'+identity;
 const [saved,setSaved]=useState(()=>readLocal(key,null));
 const mode=saved?normalizeWorkView(saved):startingWorkView(presentation);
 return [mode,value=>{const next=normalizeWorkView(value);setSaved(next);writeLocal(key,next)}];
}

export function useWorkspaceChatView(workspaceId,mode,setMode){
 // Layout keeps useLandingLayout's original per-destination key.
 const [saved,setSaved]=useState(()=>readWorkspaceChatChoices(globalThis.window,workspaceId)),latest=useRef(saved);
 const update=values=>{
  const next=saveWorkspaceChatChoices(globalThis.window,workspaceId,{...latest.current,...values});
  latest.current=next;setSaved(next);
  if(values.workHomeView)setMode(values.workHomeView);
 };
 return [{...saved,workHomeScope:workspaceId,workHomeView:mode},update];
}

const viewLabels={brief:'Overview',focus:'One at a time'};

export function WorkViewSwitcher({value,onChange}){
 const active=normalizeWorkView(value);
 return <div className="a-work-layout"><div className="a-work-view-switch" role="group" aria-label="Work view">{workViews.map(key=><button key={key} type="button" aria-pressed={active===key} onClick={()=>onChange(key)}>{viewLabels[key]}</button>)}</div></div>;
}

export function LandingToolbar({mode,onMode,actions}){
 return <div className="a-home-toolbar"><WorkViewSwitcher value={mode} onChange={onMode}/><div className="a-home-tools">{actions}</div></div>;
}

export function WorkLandingFrame({paneRef,mode,presentation={},title,description,toolbar,children,identity='home',readingKey,ready=true,contentKind='landing'}){
 const own=useRef(null),pane=paneRef||own;
 useLayoutEffect(()=>{if(identity!=='home'&&ready&&pane.current)return rememberHomeScroll(pane.current,readingKey||mode,'amplifier.work-reading.v1:'+identity)},[identity,ready,readingKey,mode]);
 return <div ref={pane} className={'a-adaptive-home'+(identity!=='home'?' a-work-browser':'')} data-view={mode} data-level={presentation.interfaceDetail||presentation.executionDetail||'standard'} data-landing={identity.split(':')[0]} data-content-kind={contentKind} data-part="work-browser"><div className="a-home-content">{toolbar}<div className="a-home-intro"><h1 tabIndex={-1} data-workspace-editor-fallback>{title}</h1>{description&&<p>{description}</p>}</div>{children}</div></div>;
}

export function WorkStatusFilters({value='all',counts={},onChange,overview='All',hideEmpty=false}){
 const entries=Object.entries(workGroups);
 const visible=hideEmpty?entries.filter(([key])=>(counts[key]||0)>0||value===key):entries;
 if(hideEmpty&&visible.length<2&&value==='all')return null;
 return <div className="a-home-filter-bar"><div className="a-home-filters" role="group" aria-label="Filter work"><button type="button" aria-pressed={value==='all'} onClick={()=>onChange('all')}>{overview}</button>{visible.map(([key,group])=><button key={key} type="button" aria-pressed={value===key} title={`${counts[key]||0} ${group.meaning} in this scope`} onClick={()=>onChange(key)}>{group.title}{key!=='idle'&&<span>{counts[key]||0}</span>}</button>)}</div>{value!=='all'&&<button type="button" className="a-active-work-filter" aria-label="Clear status filter" onClick={()=>onChange('all')}>Showing: {workGroups[value]?.title||value}<X size={14}/></button>}</div>;
}

export function FocusNavigation({position,total,onPrevious,onNext,previousDisabled,nextLabel='Next',label='Browse Focus items',name}){
 return <nav className="a-focus-navigation" aria-label={label}><button type="button" data-focus-move="previous" aria-label="Previous Focus item" disabled={previousDisabled} onClick={onPrevious}><ArrowLeft size={16}/>Previous</button><span role="status" aria-live="polite" aria-atomic="true">{position} of {total}{name&&<span className="a-sr-only"> · {name}</span>}</span><button type="button" data-focus-move="next" aria-label={nextLabel==='Next'?'Next Focus item':'Start Focus pass again'} title="Browse without marking read or changing the work" onClick={onNext}>{nextLabel}<ArrowRight size={16}/></button></nav>;
}

// Presentation of one already bounded catalog page. No hidden-page loading,
// classification, acknowledgements or workspace/session mutations live here.
export function LandingCollection({page,layout,identity,queryKey,onPage,children,wrap,className='',groupHeading}){
 const storageKey='amplifier.work-pass.v1:'+identity;
 const [cursor,setCursor]=useState(()=>readCursor(storageKey)),pending=useRef(null),restore=useRef(true),root=useRef(null);
 const items=page.items.map(row=>({...row,id:row.id||row.workspaceId||row.path}));
 const normalized={...page,items},key=JSON.stringify(Array.isArray(queryKey)?queryKey:Object.keys(queryKey).sort().map(name=>[name,queryKey[name]]));
 const focus=focusPosition(normalized,cursor?.key===key?cursor:null);
 const save=value=>{setCursor(value);writeLocal(storageKey,value)};
 useLayoutEffect(()=>{
  if(cursor&&cursor.key!==key){pending.current=null;save(null)}
  if(page.pending)return;
  // The catalog's page hint includes the selected chat. Re-entering Focus may
  // therefore need one ordinary bounded page request to restore this visit.
  if(restore.current){
   restore.current=false;
   const savedPage=Math.max(0,Math.min(cursor?.page||0,page.pages-1));
   if(layout==='focus'&&cursor?.key===key&&savedPage!==page.index){pending.current={page:savedPage,direction:0};onPage(savedPage);return}
  }
  if(layout!=='focus'||!focus)return;
  if(pending.current&&Math.min(pending.current.page,page.pages-1)!==page.index)return;
  const next={key,...focus};if(JSON.stringify(next)!==JSON.stringify(cursor))save(next);
  if(pending.current){if(pending.current.direction)root.current?.querySelector(`[data-focus-move="${pending.current.direction>0?'next':'previous'}"]`)?.focus();pending.current=null}
 },[layout,key,page.pending,page.pages,focus?.id,focus?.page,focus?.index]);
 const move=(direction,restart=false)=>{
  const next=restart?{page:0,index:0,id:page.index===0?items[0]?.id:null}:stepFocus(normalized,focus,direction);
  if(!next)return;save({key,...next});
  if(next.page!==page.index){pending.current={page:next.page,direction};onPage(next.page)}
 };
 const last=focus&&page.start+focus.index+1===page.total;
 const visible=layout==='focus'?(focus?[page.items[focus.index]]:[]):page.items;
 const rendered=visible.map((row,index)=><React.Fragment key={row.id||row.workspaceId||row.path}>{groupHeading&&(layout==='focus'||index===0||row.group?.id!==visible[index-1].group?.id)&&groupHeading(row)}{children(row)}</React.Fragment>);
 return <div ref={root} className={'a-landing-collection '+className} data-layout={layout||'list'} aria-busy={!!page.pending}><div className="a-landing-items">{wrap?wrap(rendered,visible):rendered}</div>{layout==='focus'&&focus&&page.total>1&&<FocusNavigation position={page.start+focus.index+1} total={page.total} previousDisabled={!page.start&&!focus.index} onPrevious={()=>move(-1)} onNext={()=>move(1,last)} nextLabel={last?'Start again':'Next'} name={page.items[focus.index].title||page.items[focus.index].name}/>}</div>;
}
