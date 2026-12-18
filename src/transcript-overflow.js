import {nearBottomThreshold,SCROLL_APPLIED_EVENT} from './chat-scroll.js';

export const TOP_FADE_TRIGGER=8;

const stickyTablesByPane=new WeakMap();
const stickyPaneReporters=new WeakMap();

export function registerStickyTable(pane,scrollElement){
 if(!pane||!scrollElement)return ()=>{};
 let tables=stickyTablesByPane.get(pane);
 if(!tables){tables=new Set();stickyTablesByPane.set(pane,tables)}
 tables.add(scrollElement);
 stickyPaneReporters.get(pane)?.();
 return ()=>{
  const frame=scrollElement.closest?.('.a-table-frame');
  if(frame?.dataset&&'stickyPinned' in frame.dataset)delete frame.dataset.stickyPinned;
  const current=stickyTablesByPane.get(pane);
  if(current){
   current.delete(scrollElement);
   if(!current.size)stickyTablesByPane.delete(pane);
  }
  stickyPaneReporters.get(pane)?.();
 };
}

function syncStickyTableHeaders(pane){
 const tables=stickyTablesByPane.get(pane);
 if(!tables?.size){
  if('stickyHeaderPinned' in pane.dataset)delete pane.dataset.stickyHeaderPinned;
  if(pane.style?.getPropertyValue?.('--a-active-sticky-header-height'))pane.style.removeProperty('--a-active-sticky-header-height');
  return;
 }
 const paneTop=pane.getBoundingClientRect().top;
 let activeHeight=0;
 for(const scrollEl of tables){
  const sr=scrollEl.getBoundingClientRect?.();
  const th=scrollEl.querySelector?.('thead th');
  const headH=th?.getBoundingClientRect?.().height||0;
  const pinned=!!(sr&&headH>0&&sr.top<=paneTop+1&&sr.bottom>paneTop+headH);
  const frame=scrollEl.closest?.('.a-table-frame');
  if(frame?.dataset){
   if(pinned){if(frame.dataset.stickyPinned!=='true')frame.dataset.stickyPinned='true'}
   else if('stickyPinned' in frame.dataset)delete frame.dataset.stickyPinned;
  }
  if(pinned)activeHeight=Math.max(activeHeight,Math.ceil(headH));
 }
 if(activeHeight>0){
  if(pane.dataset.stickyHeaderPinned!=='true')pane.dataset.stickyHeaderPinned='true';
  const cssValue=`${activeHeight}px`;
  if(pane.style?.getPropertyValue?.('--a-active-sticky-header-height')!==cssValue)pane.style?.setProperty?.('--a-active-sticky-header-height',cssValue);
 }else{
  if('stickyHeaderPinned' in pane.dataset)delete pane.dataset.stickyHeaderPinned;
  if(pane.style?.getPropertyValue?.('--a-active-sticky-header-height'))pane.style.removeProperty('--a-active-sticky-header-height');
 }
}

function createGutterTracker(pane,view){
 const names=['--_a-transcript-gutter-left','--_a-transcript-gutter-right'];
 const previous=new Map(names.map(name=>[name,{value:pane.style.getPropertyValue(name),priority:pane.style.getPropertyPriority(name)}]));
 let measured=null;
 return {
  update(){
   const box=`${pane.offsetWidth}:${pane.clientWidth}:${pane.clientLeft}`;
   if(box===measured)return;
   measured=box;
   const style=view.getComputedStyle(pane);
   const borderLeft=parseFloat(style.borderLeftWidth)||0,borderRight=parseFloat(style.borderRightWidth)||0;
   const left=Math.max(0,pane.clientLeft-borderLeft);
   const right=Math.max(0,pane.offsetWidth-pane.clientLeft-pane.clientWidth-borderRight);
   const set=(name,value)=>{const cssValue=`${Math.ceil(value*1000)/1000}px`;if(pane.style.getPropertyValue(name)!==cssValue||pane.style.getPropertyPriority(name))pane.style.setProperty(name,cssValue)};
   set(names[0],left);set(names[1],right);
  },
  restore(){
   for(const [name,{value,priority}] of previous){
    if(value)pane.style.setProperty(name,value,priority);
    else pane.style.removeProperty(name);
   }
  },
 };
}

// Passive, stateless transcript overflow observer.
// Reflects edge-fade dataset flags, gutter insets, iframe-focus mask bypass,
// and jump-to-bottom visibility purely from live DOM geometry — never gated on
// scroll-intent state, navigation readiness, or async history loads.
export function observeTranscriptOverflow(pane,onAway=()=>{}){
 const document=pane.ownerDocument,view=document.defaultView;
 const gutters=createGutterTracker(pane,view);
 let disposed=false,frame=0,iframeFocusFrame=0,iframeFocused=false;
 let lastAway=null,lastClientHeight=pane.clientHeight,cachedNearBottom=nearBottomThreshold(pane),metricsDirty=false;

 const refreshThreshold=()=>{
  cachedNearBottom=nearBottomThreshold(pane);
  lastClientHeight=pane.clientHeight;
  metricsDirty=false;
 };

 const setDatasetFlag=(key,value)=>{
  const next=String(value);
  if(pane.dataset[key]!==next)pane.dataset[key]=next;
 };

 const report=()=>{
  if(disposed)return;
  if(metricsDirty||pane.clientHeight!==lastClientHeight)refreshThreshold();
  const remaining=Math.max(0,pane.scrollHeight-pane.clientHeight-pane.scrollTop);
  setDatasetFlag('overflowAbove',pane.scrollTop>TOP_FADE_TRIGGER);
  setDatasetFlag('overflowBelow',remaining>1);
  syncStickyTableHeaders(pane);
  gutters.update();
  const away=remaining>cachedNearBottom;
  if(away!==lastAway){lastAway=away;onAway(away)}
 };

 const flush=()=>{frame=0;report()};
 const schedule=()=>{if(!frame&&!disposed)frame=view.requestAnimationFrame(flush)};
 const onApplied=()=>{if(frame){view.cancelAnimationFrame(frame);frame=0}report()};

 const flushIframeFocus=()=>{
  iframeFocusFrame=0;
  if(disposed)return;
  const active=document.activeElement;
  const next=!!(pane.isConnected&&active?.localName==='iframe'&&pane.contains(active));
  if(next===iframeFocused)return;
  iframeFocused=next;
  if(next)pane.dataset.transcriptIframeFocus='true';
  else delete pane.dataset.transcriptIframeFocus;
 };
 const queueIframeFocus=()=>{
  if(!disposed&&!iframeFocusFrame)iframeFocusFrame=view.requestAnimationFrame(flushIframeFocus);
 };

 const observed=new Set();
 const resize=new view.ResizeObserver(()=>{metricsDirty=true;schedule()});
 const observeChildren=()=>{
  for(const child of observed)if(child.parentElement!==pane){resize.unobserve(child);observed.delete(child)}
  for(const child of pane.children)if(!observed.has(child)){resize.observe(child);observed.add(child)}
 };
 const mutations=new view.MutationObserver(records=>{
  if(!records||records.some(record=>record.type==='childList'))observeChildren();
  metricsDirty=true;
  schedule();
  queueIframeFocus();
 });

 resize.observe(pane);
 observeChildren();
 mutations.observe(pane,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['hidden','data-reading-complete']});

 pane.addEventListener('scroll',report,{passive:true});
 pane.addEventListener(SCROLL_APPLIED_EVENT,onApplied);
 document.addEventListener('focusin',queueIframeFocus);
 document.addEventListener('focusout',queueIframeFocus);
 view.addEventListener('blur',queueIframeFocus);
 view.addEventListener('focus',queueIframeFocus);

 stickyPaneReporters.set(pane,schedule);
 report();
 queueIframeFocus();

 return ()=>{
  disposed=true;
  if(stickyPaneReporters.get(pane)===schedule)stickyPaneReporters.delete(pane);
  view.cancelAnimationFrame(frame);frame=0;
  view.cancelAnimationFrame(iframeFocusFrame);iframeFocusFrame=0;
  resize.disconnect();
  mutations.disconnect();
  pane.removeEventListener('scroll',report);
  pane.removeEventListener(SCROLL_APPLIED_EVENT,onApplied);
  document.removeEventListener('focusin',queueIframeFocus);
  document.removeEventListener('focusout',queueIframeFocus);
  view.removeEventListener('blur',queueIframeFocus);
  view.removeEventListener('focus',queueIframeFocus);
  delete pane.dataset.overflowAbove;
  delete pane.dataset.overflowBelow;
  delete pane.dataset.transcriptIframeFocus;
  if('stickyHeaderPinned' in pane.dataset)delete pane.dataset.stickyHeaderPinned;
  if(pane.style?.getPropertyValue?.('--a-active-sticky-header-height'))pane.style.removeProperty('--a-active-sticky-header-height');
  gutters.restore();
 };
}
