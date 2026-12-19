import {SCROLL_APPLIED_EVENT,scrollMetrics} from './chat-scroll.js';

export const RESPONSE_CLIP_TRIGGER_PX=48;
export const RESPONSE_MIN_VISIBLE_PX=64;
export const SPINE_WIDTH_PX=22;
export const SPINE_CARD_GAP_PX=4;
export const SPINE_EDGE_MARGIN_PX=5;
export const SPINE_REQUIRED_SPACE_PX=SPINE_WIDTH_PX+SPINE_CARD_GAP_PX;
export const PILL_MAX_PANE_WIDTH_PX=600;
export const RESPONSE_SCROLL_MIN_DURATION_MS=190;
export const RESPONSE_SCROLL_MAX_DURATION_MS=340;
const SPINE_TOP_INSET_PX=8;
const PILL_TOP_INSET_PX=10;
const CANCEL_SCROLL_KEYS=new Set(['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' ']);

const ASSISTANT_SELECTOR='article.a-message.a-assistant';
const WIDE_TABLE_SELECTOR='.a-table-frame[data-wide="true"]';
const PINNED_TABLE_HEADER_CELL_SELECTOR='.a-table-frame[data-sticky-header="true"][data-sticky-pinned="true"] thead th';

function isVisibleElement(node,view){
 if(!node||node.isConnected===false)return false;
 if(typeof node.closest==='function'&&node.closest('[hidden],[inert]'))return false;
 const style=view?.getComputedStyle?.(node);
 if(style&&(style.display==='none'||style.visibility==='hidden'||style.visibility==='collapse'))return false;
 return true;
}

function isNestedAssistant(node){
 const parent=node.parentElement;
 return !!(parent&&typeof parent.closest==='function'&&parent.closest(ASSISTANT_SELECTOR));
}

function resolveCardElement(article){
 if(typeof article?.querySelector!=='function')return article;
 return article.querySelector(':scope > .a-message-body')||article;
}

function cardInlineStartEdge(article,cardRect,ctx){
 let edge=ctx.rtl?ctx.viewportRect.right-cardRect.right:cardRect.left-ctx.viewportRect.left;
 if(typeof article.querySelectorAll!=='function')return edge;
 for(const table of article.querySelectorAll(WIDE_TABLE_SELECTOR)){
  const rect=table.getBoundingClientRect?.();
  if(!rect||rect.width<=0||rect.height<=0)continue;
  if(!isVisibleElement(table,ctx.view))continue;
  const tableEdge=ctx.rtl?ctx.viewportRect.right-rect.right:rect.left-ctx.viewportRect.left;
  if(tableEdge<edge)edge=tableEdge;
 }
 return edge;
}

function visibleRailClearance(viewport,viewportRect,rtl,view){
 if(!viewport||typeof viewport.querySelector!=='function')return SPINE_EDGE_MARGIN_PX;
 const rail=viewport.querySelector(':scope > .a-conversation-rail');
 if(!rail||!isVisibleElement(rail,view))return SPINE_EDGE_MARGIN_PX;
 const rect=rail.getBoundingClientRect?.();
 if(!rect||rect.width<=0||rect.height<=0)return SPINE_EDGE_MARGIN_PX;
 const midpoint=viewportRect.left+viewportRect.width/2;
 const onSameSide=rtl?rect.left>=midpoint:rect.right<=midpoint;
 if(!onSameSide)return SPINE_EDGE_MARGIN_PX;
 const occupied=rtl?Math.max(0,viewportRect.right-rect.left):Math.max(0,rect.right-viewportRect.left);
 return Math.max(SPINE_EDGE_MARGIN_PX,Math.ceil(occupied)+4);
}

function pinnedHeaderBottomOffset(pane,viewportRect,paneRect,view){
 if(pane.dataset?.stickyHeaderPinned!=='true'||typeof pane.querySelector!=='function')return 0;
 const cell=pane.querySelector(PINNED_TABLE_HEADER_CELL_SELECTOR);
 if(!cell||!isVisibleElement(cell,view))return 0;
 const rect=cell.getBoundingClientRect?.();
 if(!rect||rect.height<=0||rect.bottom<=paneRect.top)return 0;
 return Math.max(0,Math.ceil(rect.bottom-viewportRect.top));
}

function measureCandidate(article,ctx){
 const articleRect=article.getBoundingClientRect?.();
 if(!articleRect||articleRect.height<=0)return null;
 // Cheap viewport rejection before computed-style and nested-card checks.
 if(articleRect.bottom<ctx.paneRect.top+RESPONSE_MIN_VISIBLE_PX)return null;
 const clippedAbove=ctx.paneRect.top-articleRect.top;
 if(clippedAbove<=ctx.clipTrigger)return null;
 if(!isVisibleElement(article,ctx.view)||isNestedAssistant(article))return null;

 const cardRect=resolveCardElement(article).getBoundingClientRect?.()||articleRect;
 // Only activate for long responses that cannot fit on screen.
 if(cardRect.height<=ctx.paneRect.height-ctx.anchorPadding)return null;
 const visibleBottom=Math.min(ctx.paneRect.bottom,cardRect.bottom);
 if(visibleBottom-ctx.paneRect.top<RESPONSE_MIN_VISIBLE_PX)return null;

 const scrollableSpan=Math.max(1,cardRect.height-ctx.paneRect.height);
 const progress=Math.max(0,Math.min(100,Math.round((clippedAbove/scrollableSpan)*100)));

 const cardInlineStart=cardInlineStartEdge(article,cardRect,ctx);
 const availableGutter=cardInlineStart-ctx.railSafeEdge;
 const useSpine=!ctx.coarsePointer&&ctx.paneRect.width>PILL_MAX_PANE_WIDTH_PX&&availableGutter>=SPINE_REQUIRED_SPACE_PX;

 const spineTop=Math.max(SPINE_TOP_INSET_PX,Math.round(ctx.paneRect.top-ctx.viewportRect.top+SPINE_TOP_INSET_PX));
 const spineBottom=Math.round(visibleBottom-ctx.viewportRect.top-4);
 const spineHeight=Math.max(0,spineBottom-spineTop);
 const spineInlineStart=Math.max(ctx.railSafeEdge,Math.round(cardInlineStart-SPINE_WIDTH_PX-SPINE_CARD_GAP_PX));
 const pillTop=ctx.pinnedHeaderBottom>0
  ?Math.max(PILL_TOP_INSET_PX,ctx.pinnedHeaderBottom+8)
  :PILL_TOP_INSET_PX;

 const id=article.dataset?.messageId||article.dataset?.streamId||null;
 const key=id||(article.dataset?.agentId?`agent:${article.dataset.agentId}`:'assistant');
 return {
  key,
  id,
  element:article,
  mode:useSpine?'spine':'pill',
  rtl:ctx.rtl,
  progress,
  clippedAbove:Math.round(clippedAbove),
  anchorPadding:ctx.anchorPadding,
  spineTop,
  spineHeight,
  spineInlineStart,
  pillTop,
 };
}

/**
 * Pure geometry inspection of the active clipped long assistant response inside
 * a transcript scroll pane. Returns null when no long assistant response has
 * its top scrolled meaningfully above the viewport.
 */
export function measureClippedAssistantResponse(pane){
 if(!pane||pane.isConnected===false||pane.clientHeight<=0||typeof pane.querySelectorAll!=='function')return null;
 const doc=pane.ownerDocument,view=doc?.defaultView;
 const paneRect=pane.getBoundingClientRect?.();
 if(!paneRect||paneRect.height<=0||paneRect.width<=0)return null;

 const viewport=pane.parentElement||pane;
 const viewportRect=viewport.getBoundingClientRect?.()||paneRect;
 const rtl=view?.getComputedStyle?.(pane)?.direction==='rtl';
 const metrics=scrollMetrics(pane);
 const ctx={
  view,
  paneRect,
  viewportRect,
  rtl,
  coarsePointer:!!view?.matchMedia?.('(pointer: coarse)')?.matches,
  anchorPadding:metrics.anchorPadding,
  clipTrigger:Math.max(RESPONSE_CLIP_TRIGGER_PX,Math.round(metrics.anchorPadding+32)),
  railSafeEdge:visibleRailClearance(viewport,viewportRect,rtl,view),
  pinnedHeaderBottom:pinnedHeaderBottomOffset(pane,viewportRect,paneRect,view),
 };

 for(const article of pane.querySelectorAll(ASSISTANT_SELECTOR)){
  const measured=measureCandidate(article,ctx);
  if(measured)return measured;
 }
 return null;
}

/**
 * Computes the exact scrollTop that aligns the top of `element` with the pane's
 * CSS scroll-padding-top anchor offset.
 */
export function responseTopScrollPosition(pane,element){
 if(!pane||!element)return 0;
 const paneRect=pane.getBoundingClientRect?.();
 const elRect=element.getBoundingClientRect?.();
 if(!paneRect||!elRect)return 0;
 const padding=scrollMetrics(pane).anchorPadding;
 return Math.max(0,Math.round(pane.scrollTop+(elRect.top-paneRect.top)-padding));
}

export function prefersReducedMotion(view){
 return !!view?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
}

/**
 * Adaptive animation duration (190-340ms) scaled by sqrt(distance) so short
 * and very long responses both feel brisk, smooth, and orienting.
 */
export function responseTopScrollDuration(distance){
 const px=Math.abs(Number(distance)||0);
 if(px<4)return 0;
 return Math.round(Math.min(RESPONSE_SCROLL_MAX_DURATION_MS,Math.max(RESPONSE_SCROLL_MIN_DURATION_MS,170+Math.sqrt(px)*3.2)));
}

function easeOutCubic(t){
 const clamped=Math.max(0,Math.min(1,t));
 return 1-(1-clamped)**3;
}

function resolveLiveTarget(pane,current,targetId){
 if(current?.isConnected)return current;
 if(!targetId||typeof pane?.querySelectorAll!=='function')return null;
 for(const node of pane.querySelectorAll(ASSISTANT_SELECTOR)){
  if((node.dataset?.messageId===targetId||node.dataset?.streamId===targetId)&&node.isConnected!==false){
   return node;
  }
 }
 return null;
}

/**
 * Smoothly glides `pane` to the top of `element` using cubic ease-out,
 * immediately falling back to an instant jump when reduced motion is enabled
 * (matching Appearance -> Motion / device prefers-reduced-motion) or when the
 * travel distance is tiny. Cancels immediately on any user scroll/gesture,
 * external scrollTop change, chat switch, or disposal.
 */
export function animateResponseTopScroll(pane,element,{onStep,onTargetReplaced,onDone=()=>{}}={}){
 if(!pane||!element||element.isConnected===false)return ()=>{};
 const doc=pane.ownerDocument,view=doc?.defaultView;
 const apply=top=>{
  if(onStep)onStep(top);
  else{pane.scrollTop=top;pane.dispatchEvent(new Event('scroll'))}
 };
 let startTop=pane.scrollTop;
 const initialTarget=responseTopScrollPosition(pane,element);
 const duration=prefersReducedMotion(view)?0:responseTopScrollDuration(startTop-initialTarget);

 if(duration<=0||typeof view?.requestAnimationFrame!=='function'){
  apply(initialTarget);
  onDone(true);
  return ()=>{};
 }

 // Disengage follow-tail immediately on frame 0 so incoming stream chunks
 // cannot snap scrollTop back to the bottom before the first rAF tick.
 apply(startTop);
 let lastWrittenTop=pane.scrollTop;
 let lastEndTop=initialTarget;
 let activeEl=element;
 const targetId=element.dataset?.messageId||element.dataset?.streamId||null;
 const startSessionId=pane.dataset?.sessionId;
 const wheelHost=pane.parentElement||pane;
 const now=()=>typeof view.performance?.now==='function'?view.performance.now():null;
 let startTime=now(),frame=0,stopped=false;

 const cleanup=()=>{
  if(frame){view.cancelAnimationFrame?.(frame);frame=0}
  wheelHost.removeEventListener?.('wheel',cancel);
  pane.removeEventListener?.('touchmove',cancel);
  doc?.removeEventListener?.('keydown',onKeyDown,true);
 };

 const cancel=()=>{
  if(stopped)return;
  stopped=true;
  cleanup();
  onDone(false);
 };

 const onKeyDown=event=>{
  if(event.altKey||event.ctrlKey||event.metaKey)return;
  if(!CANCEL_SCROLL_KEYS.has(event.key))return;
  const target=event.target;
  if(target?.isContentEditable||target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])'))return;
  cancel();
 };

 wheelHost.addEventListener?.('wheel',cancel,{passive:true});
 pane.addEventListener?.('touchmove',cancel,{passive:true});
 doc?.addEventListener?.('keydown',onKeyDown,true);

 const step=timestamp=>{
  frame=0;
  if(stopped)return;
  if(pane.isConnected===false||pane.dataset?.sessionId!==startSessionId){cancel();return}
  const previousEl=activeEl;
  activeEl=resolveLiveTarget(pane,activeEl,targetId);
  if(!activeEl){cancel();return}
  if(activeEl!==previousEl)onTargetReplaced?.(previousEl,activeEl);

  const endTop=responseTopScrollPosition(pane,activeEl);
  const deltaEnd=endTop-lastEndTop;
  const maxScroll=Math.max(0,pane.scrollHeight-pane.clientHeight);
  const expectedTop=Math.min(Math.max(0,lastWrittenTop+deltaEnd),maxScroll);
  const uncompensatedTop=Math.min(Math.max(0,lastWrittenTop),maxScroll);
  const compensated=Math.abs(pane.scrollTop-expectedTop)<=2;
  const uncompensated=Math.abs(pane.scrollTop-uncompensatedTop)<=2;
  // Reflow above the reading anchor may already be compensated by chat-scroll
  // or still queued for the next frame, and bottom shrinking can clamp to
  // maxScroll; only genuine external scroll/navigation moves away from both.
  if(!compensated&&!uncompensated){cancel();return}
  if(compensated&&deltaEnd!==0)startTop+=deltaEnd;
  if(startTop>maxScroll)startTop=maxScroll;

  const currentTime=Number.isFinite(timestamp)?timestamp:(now()??0);
  if(startTime===null||currentTime<startTime-50)startTime=currentTime;
  const elapsed=Math.max(0,currentTime-startTime);
  const progress=Math.min(1,elapsed/duration);
  const rawNext=progress>=1?endTop:Math.round(startTop+(endTop-startTop)*easeOutCubic(progress));
  const atDestination=progress>=1||Math.abs(rawNext-endTop)<=1;
  const nextTop=atDestination?endTop:rawNext;

  apply(nextTop);
  lastWrittenTop=pane.scrollTop;
  lastEndTop=endTop;

  if(atDestination){
   stopped=true;
   cleanup();
   onDone(true);
   return;
  }
  frame=view.requestAnimationFrame(step);
 };

 frame=view.requestAnimationFrame(step);
 return cancel;
}

/**
 * Applies continuous spine/pill geometry CSS variables directly to a DOM node
 * so smooth scrolling never forces React re-renders.
 */
export function applyResponseTopLayout(node,layout){
 if(!node?.style||!layout)return;
 node.style.setProperty('--a-response-progress',`${layout.progress}%`);
 if(layout.mode==='spine'){
  node.style.setProperty('--a-spine-top',`${layout.spineTop}px`);
  node.style.setProperty('--a-spine-height',`${layout.spineHeight}px`);
  node.style.setProperty('--a-spine-inline-start',`${layout.spineInlineStart}px`);
 }else{
  node.style.setProperty('--a-pill-top',`${layout.pillTop}px`);
 }
}

/**
 * Passive, rAF-coalesced observer for the active clipped assistant response.
 * Separates discrete state transitions (passed to `onTarget`, without retaining
 * DOM nodes in React state) from continuous geometry updates (passed to
 * `onLayout`) so scrolling never triggers unneeded React re-renders.
 */
export function observeResponseTopTarget(pane,{onTarget=()=>{},onLayout=()=>{}}={}){
 const doc=pane.ownerDocument,view=doc.defaultView;
 let disposed=false,frame=0;
 let lastDiscrete=Symbol('unset');

 const report=()=>{
  if(disposed)return;
  const next=measureClippedAssistantResponse(pane);
  const discreteKey=next?`${next.key}|${next.mode}|${next.rtl}`:null;
  if(discreteKey!==lastDiscrete){
   lastDiscrete=discreteKey;
   onTarget(next?{key:next.key,id:next.id,mode:next.mode,rtl:next.rtl}:null);
  }
  onLayout(next);
 };

 const flush=()=>{frame=0;report()};
 const schedule=()=>{if(!frame&&!disposed)frame=view.requestAnimationFrame(flush)};
 const onApplied=()=>{if(frame){view.cancelAnimationFrame(frame);frame=0}report()};

 const observed=new Set();
 const resize=new view.ResizeObserver(schedule);
 const observeChildren=()=>{
  for(const child of observed)if(child.parentElement!==pane){resize.unobserve(child);observed.delete(child)}
  for(const child of pane.children)if(!observed.has(child)){resize.observe(child);observed.add(child)}
 };
 const mutations=new view.MutationObserver(records=>{
  if(!records||records.some(record=>record.type==='childList'))observeChildren();
  schedule();
 });

 resize.observe(pane);
 if(pane.parentElement)resize.observe(pane.parentElement);
 observeChildren();
 mutations.observe(pane,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['hidden','data-wide','data-sticky-pinned','data-sticky-header-pinned']});

 pane.addEventListener('scroll',schedule,{passive:true});
 pane.addEventListener(SCROLL_APPLIED_EVENT,onApplied);
 view.addEventListener?.('resize',schedule);

 report();

 return ()=>{
  disposed=true;
  view.cancelAnimationFrame(frame);frame=0;
  resize.disconnect();
  mutations.disconnect();
  pane.removeEventListener('scroll',schedule);
  pane.removeEventListener(SCROLL_APPLIED_EVENT,onApplied);
  view.removeEventListener?.('resize',schedule);
 };
}
