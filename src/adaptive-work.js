import {viewStorageFor,registerViewStorageFlush} from './view-storage.js';
import {workGroups} from './work-status.js';
import {CHAT_AGES,chatAge} from './chat-navigation.js';
const workKinds=Object.keys(workGroups);
export const workViews=['brief','focus'];
export function normalizeFilterOverride(value,{includeHidePinned=true}={}){
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const next={};
 if(CHAT_AGES.includes(value.navAge)||value.navAge==='1y')next.navAge=value.navAge;
 if(typeof value.navShowAgentCreated==='boolean')next.navShowAgentCreated=value.navShowAgentCreated;
 if(includeHidePinned&&typeof value.navHidePinned==='boolean')next.navHidePinned=value.navHidePinned;
 return Object.keys(next).length?next:null;
}
export function normalizeWorkView(value){
 return value==='focus'?'focus':'brief';
}
export function startingWorkView(presentation={}){
 if(presentation.workStartView==='focus')return 'focus';
 if(presentation.workStartView==='brief'||presentation.workStartView==='studio')return 'brief';
 return (presentation.interfaceDetail||presentation.executionDetail)==='minimal'?'focus':'brief';
}
export function homePatch(presentation={},extra={},view={}){
 return {workSurface:'home',workHomeView:view.workHomeView||startingWorkView(presentation),workHomeFilter:view.workHomeFilter||'all',
  navExpanded:view.navExpanded??false,navPinned:view.navPinned??((presentation.interfaceDetail||presentation.executionDetail)==='detailed'),...extra};
}

// Each workspace keeps one bounded set of tab-local choices. Only the active
// query/page request goes to the producer; the browser's saved map never does.
function workspaceChatChoices(value={}){
 const filters=normalizeFilterOverride(value?.workHomeFilters);
 return {workHomeFilter:workKinds.includes(value?.workHomeFilter)?value.workHomeFilter:'all',
  workHomeQuery:typeof value?.workHomeQuery==='string'?value.workHomeQuery.slice(0,500):'',
  workHomePages:Object.fromEntries(workKinds.filter(kind=>Number.isSafeInteger(value?.workHomePages?.[kind])
   &&value.workHomePages[kind]>=0&&value.workHomePages[kind]<=1_000_000).map(kind=>[kind,value.workHomePages[kind]])),
  ...(filters?{workHomeFilters:filters}:{})};
}
export function readWorkspaceChatChoices(browser,workspaceId){
 try{return workspaceChatChoices(JSON.parse(viewStorageFor(browser).getItem('amplifier.workspace-chats.v1:'+workspaceId)))}catch{return workspaceChatChoices()}
}
export function saveWorkspaceChatChoices(browser,workspaceId,values){
 const choices=workspaceChatChoices(values);
 try{viewStorageFor(browser).setItem('amplifier.workspace-chats.v1:'+workspaceId,JSON.stringify(choices))}catch{}
 return choices;
}
export function workspaceChatQuery(view,workspaceId){
 const choices=workspaceChatChoices(view);
 return choices.workHomeFilters
  ?{workspaceId,query:choices.workHomeQuery,pages:choices.workHomePages,filters:choices.workHomeFilters}
  :{workspaceId,query:choices.workHomeQuery,pages:choices.workHomePages};
}
export function sameFilterOverride(left,right,{includeHidePinned=true}={}){
 const a=normalizeFilterOverride(left,{includeHidePinned}),b=normalizeFilterOverride(right,{includeHidePinned});
 if(a===b)return true;
 if(!a||!b)return false;
 return a.navAge===b.navAge&&a.navShowAgentCreated===b.navShowAgentCreated
  &&(!includeHidePinned||a.navHidePinned===b.navHidePinned);
}
export function currentWorkspaceChatQuery(value,view,workspaceId){
 const query=workspaceChatQuery(view,workspaceId);
 return value?.workspaceId===workspaceId&&value?.query===query.query
  &&sameFilterOverride(value?.filters,query.filters)
  &&workKinds.every(kind=>(value?.pages?.[kind]||0)===(query.pages[kind]||0));
}

// Like chat reading positions, Home's scroll stays in this browser tab. Wait for
// the matching resource before restoring; a loading placeholder has no height.
export function workReadingKey(view,mode){
 return JSON.stringify([mode,view.workHomeScope||'all',view.workHomeQuery||'',view.workHomeFilter||'all',
  ...workKinds.map(key=>view.workHomePages?.[key]||0)]);
}
export function rememberHomeScroll(pane,key,storageKey='amplifier.work-home-reading.v1'){
 const browser=pane.ownerDocument.defaultView;
 let storage,saved,timer;
 try{storage=viewStorageFor(browser);saved=JSON.parse(storage.getItem(storageKey)||'null')}catch{}
 pane.scrollTop=saved?.key===key&&Number.isFinite(saved.top)?Math.max(0,saved.top):0;
 let top=pane.scrollTop;
 const persist=()=>{browser.clearTimeout(timer);try{storage?.setItem(storageKey,JSON.stringify({key,top}))}catch{}};
 const unregister=registerViewStorageFlush(persist);
 const scroll=()=>{top=pane.scrollTop;browser.clearTimeout(timer);timer=browser.setTimeout(persist,200)};
 pane.addEventListener('scroll',scroll,{passive:true});browser.addEventListener('pagehide',persist);
 return ()=>{unregister();persist();pane.removeEventListener('scroll',scroll);browser.removeEventListener('pagehide',persist)};
}
export function currentWorkPage(value,view={},pinnedScope=null){
 const local=normalizeFilterOverride(view.workHomeFilters);
 const effective=local?{...view,...local}:view;
 return value?.scope===(pinnedScope||view.workHomeScope||'all')
  &&value?.requestedScope===(view.workHomeScope||'all')&&value?.query===(view.workHomeQuery||'')
  &&(value.age===undefined||value.age===chatAge(effective))
  &&(value.showAgentCreated===undefined||value.showAgentCreated===(effective.navShowAgentCreated===true))
  &&(value.hidePinned===undefined||value.hidePinned===(effective.navHidePinned===true))
  &&(value.localFilters===undefined||value.localFilters===!!local)
  &&workKinds.every(key=>(value.requestedPages?.[key]||0)===(view.workHomePages?.[key]||0));
}
export function currentWorkContext(value,view={},pinnedScope=null){
 return value?.scope===(pinnedScope||view.workHomeScope||'all')
  &&value?.requestedScope===(view.workHomeScope||'all')?value:null;
}

// A Focus pass is a tab-local reading position, never a shared skip/read state.
const focusStorageKey='amplifier.work-home-focus.v1';
export function readFocusCursor(browser,storageKey=focusStorageKey){
 try{
  const value=JSON.parse(viewStorageFor(browser).getItem(storageKey));
  return value&&typeof value.key==='string'&&workKinds.includes(value.kind)
   &&Number.isSafeInteger(value.page)&&value.page>=0&&Number.isSafeInteger(value.index)&&value.index>=-1
   &&(value.id===null||typeof value.id==='string')?value:null;
 }catch{return null}
}
export function saveFocusCursor(browser,value,storageKey=focusStorageKey){
 try{viewStorageFor(browser).setItem(storageKey,JSON.stringify(value))}catch{}
}
export function focusPosition(page,cursor){
 if(!page?.items?.length)return null;
 const saved=cursor?.page===page.index?cursor:null;
 const found=saved?.id?page.items.findIndex(chat=>chat.id===saved.id):-1;
 const index=found>=0?found:Math.min(page.items.length-1,Math.max(0,saved?.index===-1?page.items.length-1:saved?.index||0));
 return {page:page.index,index,id:page.items[index].id};
}
export function stepFocus(page,position,direction){
 if(!position)return null;
 const index=position.index+direction;
 if(index>=0&&index<page.items.length)return {page:page.index,index,id:page.items[index].id};
 if(direction>0&&page.index+1<page.pages)return {page:page.index+1,index:0,id:null};
 if(direction<0&&page.index>0)return {page:page.index-1,index:-1,id:null};
 return null;
}
