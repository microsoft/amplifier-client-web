import {viewStorageFor,registerViewStorageFlush} from './view-storage.js';
// Reading positions contain identifiers and offsets only, never message text.
const STORAGE_KEY='amplifier.chat-reading.v1';
export const NEAR_BOTTOM=80;
export const DEFAULT_ANCHOR_PADDING=16;

export function readingPositions(storage){
 let rows={};try{rows=JSON.parse(storage?.getItem(STORAGE_KEY)||'{}')}catch{}
 if(!rows||typeof rows!=='object'||Array.isArray(rows))rows={};
 return {
  get(id){const value=Object.hasOwn(rows,id)?rows[id]:null;return value&&typeof value==='object'&&!Array.isArray(value)?value:null},
  set(id,value){
   if(!id)return;
   rows[id]={...value,seenAt:Date.now()};
   rows=Object.fromEntries(Object.entries(rows).sort((a,b)=>b[1].seenAt-a[1].seenAt).slice(0,100));
   try{storage?.setItem(STORAGE_KEY,JSON.stringify(rows))}catch{}
  },
 };
}

// Collapsed peer transcripts can retain message elements for accessibility and
// exact identity. They are not usable anchors until their disclosure is open.
const nodeId=node=>node.dataset.messageId||node.dataset.streamId;
const visibleRows=pane=>Array.from(pane?.querySelectorAll('[data-message-id],[data-stream-id]')||[]).filter(node=>!node.closest?.('[hidden]'));
export const visibleMessage=(pane,id)=>visibleRows(pane).find(node=>nodeId(node)===id);

const parsePx=value=>{const n=Number.parseFloat(value);return Number.isFinite(n)?n:NaN};

// Appearance-aware scroll geometry derived from computed CSS tokens, typography
// and viewport height — never hardcoded theme heights.
export function scrollMetrics(pane){
 const view=pane?.ownerDocument?.defaultView;
 const style=pane&&view?.getComputedStyle?view.getComputedStyle(pane):null;
 const scrollPad=parsePx(style?.scrollPaddingTop);
 const anchorPadding=Number.isFinite(scrollPad)&&scrollPad>=0?scrollPad:DEFAULT_ANCHOR_PADDING;
 const customNear=parsePx(style?.getPropertyValue?.('--a-scroll-near-bottom'));
 let nearBottom=NEAR_BOTTOM;
 if(Number.isFinite(customNear)&&customNear>=0){
  nearBottom=customNear;
 }else if(pane&&pane.clientHeight>0){
  const line=parsePx(style?.lineHeight)||(parsePx(style?.fontSize)*1.5);
  if(Number.isFinite(line)&&line>0){
   nearBottom=Math.max(Math.round(line*2.5),Math.min(120,Math.round(pane.clientHeight*0.12)));
  }
 }
 const fadeTop=parsePx(style?.getPropertyValue?.('--_a-transcript-fade-top'));
 const topFadeTrigger=Number.isFinite(fadeTop)&&fadeTop>0?Math.min(8,Math.max(1,fadeTop/2)):8;
 const remaining=pane?Math.max(0,pane.scrollHeight-pane.clientHeight-pane.scrollTop):0;
 return {
  remaining,
  anchorPadding,
  nearBottom,
  topFadeTrigger,
  atBottom:pane?Math.abs(pane.scrollHeight-pane.clientHeight-pane.scrollTop)<=1:true,
  nearEnd:remaining<=nearBottom,
  overflowAbove:pane?pane.scrollTop>topFadeTrigger:false,
  overflowBelow:remaining>1,
 };
}

export const isNearBottom=pane=>scrollMetrics(pane).nearEnd;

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

// Explicit 3-state chat scroll controller:
//   - follow-tail:    keeps scrolled to the end on DOM growth/resize (also used by live voice calls)
//   - pinned-anchor:  keeps a specific message edge aligned to CSS scroll-padding-top
//   - manual-reading: preserves the reader's topmost visible message across layout shifts
// Passive UI affordances (jump-to-bottom button, edge fades, gutter insets) update
// independently from pure geometry on every scroll, resize, mutation, and flush.
export function createChatScroll(pane,following={current:true},onAway=()=>{},{loadAnchor,readingReference,sendPreference=()=>'pin',isVisible=()=>true}={}){
 const document=pane.ownerDocument,view=document.defaultView;
 const previousOverflowAnchor=pane.style.overflowAnchor;pane.style.overflowAnchor='none';
 const gutters=createGutterTracker(pane,view);
 let storage;try{storage=viewStorageFor(view)}catch{}
 const positions=readingPositions(storage);

 let state={kind:'follow-tail',call:false};
 let frame=0,disposed=false,sessionId=null,ready=false,saveTimer=0;
 let lastAppliedTop=null,layoutToken=null;
 let callId=null,callSessionId=null;
 let anchorLoad=null,attemptedAnchor=null,pendingReturnTailId=null;

 const isLiveCall=()=>!!callId&&callSessionId===sessionId;
 const nativeModal=()=>!!document.querySelector?.('dialog:modal');
 let modalWasOpen=nativeModal();
 const visible=()=>ready&&!document.hidden&&pane.isConnected&&pane.clientHeight>0&&isVisible()&&!nativeModal()&&
  !pane.closest?.('[inert]')&&view.getComputedStyle(pane).visibility!=='hidden';
 const messages=()=>visibleRows(pane);
 const clearOverflow=()=>{delete pane.dataset.overflowAbove;delete pane.dataset.overflowBelow};
 const clearAnchorLoad=()=>{if(anchorLoad?.timer)view.clearTimeout(anchorLoad.timer);anchorLoad=null};

 let iframeFocusFrame=0,iframeFocused=false;
 const clearIframeFocus=()=>{view.cancelAnimationFrame(iframeFocusFrame);iframeFocusFrame=0;iframeFocused=false;delete pane.dataset.transcriptIframeFocus};
 const flushIframeFocus=()=>{
  iframeFocusFrame=0;if(disposed)return;
  const active=document.activeElement;
  const next=!!(ready&&pane.isConnected&&active?.localName==='iframe'&&pane.contains(active));
  if(next===iframeFocused)return;
  iframeFocused=next;
  if(next)pane.dataset.transcriptIframeFocus='true';else delete pane.dataset.transcriptIframeFocus;
 };
 const modalChanged=()=>{const next=nativeModal();if(next!==modalWasOpen){modalWasOpen=next;update()}};
 const queueIframeFocus=()=>{modalChanged();if(ready&&!disposed&&!iframeFocusFrame)iframeFocusFrame=view.requestAnimationFrame(flushIframeFocus)};

 const syncFollowing=()=>{
  following.current=state.kind==='follow-tail'||(state.kind==='pinned-anchor'&&state.edge==='bottom');
 };

 const captureAnchor=()=>{
  const top=pane.getBoundingClientRect().top,rows=messages();
  const anchor=rows.find(node=>node.getBoundingClientRect().bottom>top)||rows.at(-1);
  const messageId=anchor&&nodeId(anchor),reference=readingReference?.(sessionId,messageId);
  const box=anchor?.getBoundingClientRect();
  return {
   top:pane.scrollTop,
   messageId:messageId||null,
   offset:box?box.top-top:0,
   visible:!!box&&box.top<top+pane.clientHeight&&box.bottom>top,
   ...(reference?.kind==='transcript-window'&&typeof reference.restoreCursor==='string'?{reference:{kind:reference.kind,restoreCursor:reference.restoreCursor}}:{}),
  };
 };

 // Pure geometry reporting for UI affordances — never gated by scroll state or anchor loads.
 const reportOverflow=()=>{
  const metrics=scrollMetrics(pane);
  if(ready){
   pane.dataset.overflowAbove=String(metrics.overflowAbove);
   pane.dataset.overflowBelow=String(metrics.overflowBelow);
   gutters.update();
  }else clearOverflow();
  onAway(ready&&!metrics.nearEnd);
  return metrics;
 };

 const persist=()=>{
  view.clearTimeout(saveTimer);
  if(!ready||!sessionId)return;
  const rows=messages();
  const tailId=rows.length?nodeId(rows.at(-1)):null;
  if(state.kind==='manual-reading'){
   positions.set(sessionId,{
    mode:'manual-reading',
    messageId:state.messageId,
    offset:state.offset,
    top:state.top,
    ...(state.reference?{reference:state.reference}:{}),
    ...(tailId?{tailId}:{}),
   });
  }else if(state.kind==='pinned-anchor'&&state.edge==='bottom'){
   positions.set(sessionId,{
    mode:'pinned-anchor',
    edge:'bottom',
    messageId:state.messageId,
    inputId:state.inputId||state.messageId,
    top:pane.scrollTop,
    ...(tailId?{tailId}:{}),
   });
  }else{
   positions.set(sessionId,{
    mode:'follow-tail',
    top:pane.scrollTop,
    ...(tailId?{tailId}:{}),
   });
  }
 };

 const schedulePersist=()=>{
  if(!visible())return;
  view.clearTimeout(saveTimer);
  saveTimer=view.setTimeout(persist,200);
 };

 const report=()=>{
  syncFollowing();
  reportOverflow();
  schedulePersist();
 };

 const requestAnchor=(messageId,reference)=>{
  clearAnchorLoad();
  const token={sessionId,messageId,reference,timer:0};
  anchorLoad=token;attemptedAnchor=messageId;
  const current=()=>!disposed&&anchorLoad===token;
  Promise.resolve()
   .then(()=>current()&&loadAnchor(token.sessionId,token.messageId,current,token.reference))
   .catch(()=>false)
   .then(queued=>{
    if(!current())return;
    if(queued!==true)clearAnchorLoad();
    else token.timer=view.setTimeout(()=>{if(current()){anchorLoad=null;update()}},1500);
    update();
   });
 };

 const findAnchorNode=(id,inputId)=>{
  const rows=messages();
  return rows.find(node=>nodeId(node)===id||(inputId&&node.dataset.inputId===inputId))||null;
 };

 const applyManualPosition=()=>{
  const anchor=state.messageId?visibleMessage(pane,state.messageId):null;
  if(anchor){
   const box=anchor.getBoundingClientRect();
   const visibleAnchor=state.visible??(state.offset<pane.clientHeight&&state.offset+(box.bottom-box.top)>0);
   const target=pane.scrollTop+box.top-pane.getBoundingClientRect().top-state.offset;
   pane.scrollTop=target;
   if(visibleAnchor){
    // Preserve desired state.messageId/state.offset across clamping or subpixel
    // rounding; only record the attained scrollTop so native scroll events match.
    state.top=pane.scrollTop;
    state.visible=true;
   }else{
    // Offscreen fallback (e.g. Work filled the viewport) restores once without
    // overriding whichever real message becomes visible after reflow.
    state={kind:'manual-reading',...captureAnchor()};
   }
   lastAppliedTop=pane.scrollTop;
   return true;
  }
  if(state.restoring){
   pane.scrollTop=Math.min(state.top||0,pane.scrollHeight);
   state.top=pane.scrollTop;
   lastAppliedTop=pane.scrollTop;
   return false;
  }
  // Anchor node was evicted or removed; re-capture from current viewport.
  const fresh=captureAnchor();
  state={kind:'manual-reading',...fresh};
  lastAppliedTop=pane.scrollTop;
  return false;
 };

 const applyPinnedAnchor=()=>{
  const anchor=findAnchorNode(state.messageId,state.inputId);
  if(anchor){
   clearAnchorLoad();
   state.resuming=false;
   const padding=scrollMetrics(pane).anchorPadding;
   const box=anchor.getBoundingClientRect(),paneTop=pane.getBoundingClientRect().top;
   const edgePos=state.edge==='bottom'?box.bottom:box.top;
   pane.scrollTop=Math.max(0,pane.scrollTop+edgePos-paneTop-padding);
   lastAppliedTop=pane.scrollTop;
   if(state.focus){anchor.tabIndex=-1;anchor.focus({preventScroll:true});state.focus=false}
   // If returning to the newest message and it already fits completely at the
   // bottom, settle into follow-tail so short replies keep live-following.
   if(state.returnNewest&&scrollMetrics(pane).atBottom){
    state={kind:'follow-tail',call:isLiveCall()};
   }
   return 'applied';
  }
  if(state.edge==='top'&&state.messageId&&loadAnchor&&attemptedAnchor!==state.messageId){
   requestAnchor(state.messageId,state.reference||readingReference?.(sessionId,state.messageId));
   return 'waiting';
  }
  if(anchorLoad)return 'waiting';
  if(state.resuming&&messages().length){
   state={kind:'follow-tail',call:isLiveCall()};
   pane.scrollTop=pane.scrollHeight;
   lastAppliedTop=pane.scrollTop;
   return 'applied';
  }
  return 'applied';
 };

 const resolveReturnToNewest=()=>{
  if(!pendingReturnTailId||state.kind!=='follow-tail'||state.call)return;
  const rows=messages();
  if(!rows.length)return;
  const tailId=pendingReturnTailId;
  pendingReturnTailId=null;
  const newest=rows.at(-1);
  const newestId=newest&&nodeId(newest);
  if(newestId&&newestId!==tailId){
   state={kind:'pinned-anchor',messageId:newestId,edge:'top',returnNewest:true};
  }
 };

 const flush=()=>{
  frame=0;
  if(disposed||!ready)return;
  if(!visible()){reportOverflow();return}
  resolveReturnToNewest();
  if(state.kind==='follow-tail'){
   clearAnchorLoad();
   pane.scrollTop=pane.scrollHeight;
   lastAppliedTop=pane.scrollTop;
  }else if(state.kind==='pinned-anchor'){
   if(applyPinnedAnchor()==='waiting'){syncFollowing();reportOverflow();return}
  }else if(state.kind==='manual-reading'){
   if(state.restoring&&state.messageId){
    if(!messages().length&&!pane.querySelector?.('[data-activity-group],[data-peer-run]')){syncFollowing();reportOverflow();return}
    if(!visibleMessage(pane,state.messageId)&&loadAnchor&&attemptedAnchor!==state.messageId){
     requestAnchor(state.messageId,state.reference);
     syncFollowing();reportOverflow();return;
    }
    const anchorReady=!!visibleMessage(pane,state.messageId);
    if(anchorLoad&&!anchorReady){syncFollowing();reportOverflow();return}
    if(anchorReady)clearAnchorLoad();
   }
   applyManualPosition();
   state.restoring=false;
  }
  report();
 };

 const update=()=>{if(!frame&&!disposed)frame=view.requestAnimationFrame(flush)};

 const enterManualReading=()=>{
  layoutToken=null;pendingReturnTailId=null;clearAnchorLoad();
  const captured=captureAnchor();
  state={kind:'manual-reading',...captured};
  lastAppliedTop=pane.scrollTop;
  syncFollowing();
 };

 const wheel=event=>{
  if(event.ctrlKey||!event.deltaY)return;
  const metrics=scrollMetrics(pane);
  if(state.kind==='follow-tail'){
   if(event.deltaY>0&&metrics.atBottom)return;
   if(state.call&&event.deltaY<0&&pane.scrollTop<=0)return;
  }
  enterManualReading();
 };

 const keyDown=event=>{
  if(event.target?.closest?.('input,textarea,select,[contenteditable="true"]'))return;
  if(['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(event.key))enterManualReading();
 };

 const touchMove=()=>{enterManualReading()};

 const scroll=()=>{
  if(!visible())return;
  if(lastAppliedTop===null||(state.kind==='manual-reading'&&state.restoring)){reportOverflow();return}
  if(pane.scrollTop===lastAppliedTop){reportOverflow();return}
  const previousTop=lastAppliedTop;
  const limit=Math.max(0,pane.scrollHeight-pane.clientHeight);
  const metrics=scrollMetrics(pane);
  // Removing a notice or enlarging the viewport can clamp scrollTop before our
  // layout frame runs; preserve follow-tail / sent-reply pin on that clamp.
  if((state.kind==='follow-tail'||(state.kind==='pinned-anchor'&&state.edge==='bottom'))&&previousTop>limit&&metrics.atBottom){
   lastAppliedTop=pane.scrollTop;
   update();
   return;
  }
  // Any downward user scroll (wheel, touch, keys, or scrollbar thumb drag) into
  // the bottom snap zone cleanly re-engages follow-tail.
  if(pane.scrollTop>previousTop&&metrics.nearEnd){
   layoutToken=null;pendingReturnTailId=null;clearAnchorLoad();
   state={kind:'follow-tail',call:isLiveCall()};
   lastAppliedTop=pane.scrollTop;
   update();
   report();
   return;
  }
  enterManualReading();
  report();
 };

 const visibility=()=>{if(!visible())persist();else update()};
 const pageHide=()=>{persist()};
 const resize=new view.ResizeObserver(update),observed=new Set();
 const observeChildren=()=>{
  for(const child of observed)if(child.parentElement!==pane){resize.unobserve(child);observed.delete(child)}
  for(const child of pane.children)if(!observed.has(child)){resize.observe(child);observed.add(child)}
 };
 const mutations=new view.MutationObserver(()=>{observeChildren();update();queueIframeFocus()});
 resize.observe(pane);observeChildren();
 mutations.observe(pane,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['hidden','data-reading-complete']});
 if(document.documentElement)mutations.observe(document.documentElement,{subtree:true,attributes:true,attributeFilter:['open','inert']});

 pane.addEventListener('scroll',scroll,{passive:true});
 pane.addEventListener('wheel',wheel,{passive:true});
 pane.addEventListener('touchmove',touchMove,{passive:true});
 pane.addEventListener('keydown',keyDown);
 view.addEventListener('pagehide',pageHide);
 document.addEventListener('visibilitychange',visibility);
 document.addEventListener('focusin',queueIframeFocus);
 document.addEventListener('focusout',queueIframeFocus);
 view.addEventListener('blur',queueIframeFocus);
 view.addEventListener('focus',queueIframeFocus);
 document.addEventListener('toggle',modalChanged,true);
 document.addEventListener('close',modalChanged,true);
 const unregisterStorageFlush=registerViewStorageFlush(persist);

 return {
  update,
  getState:()=>({...state}),
  settleLayout(){view.cancelAnimationFrame(frame);flush()},
  classifyExternalMove(){if(!disposed&&lastAppliedTop!==null)scroll()},
  captureLayout(){
   if(disposed||!visible()||(state.kind==='manual-reading'&&state.restoring))return null;
   if(lastAppliedTop!==null&&pane.scrollTop!==lastAppliedTop)scroll();
   const anchor=state.kind==='manual-reading'&&state.messageId&&visibleMessage(pane,state.messageId)
    ?{messageId:state.messageId,offset:state.offset,top:state.top,reference:state.reference}
    :captureAnchor();
   return layoutToken={sessionId,position:anchor};
  },
  restoreLayout(token){
   if(!token||token!==layoutToken)return false;
   if(disposed||!visible()||token.sessionId!==sessionId||!token.position.messageId||!visibleMessage(pane,token.position.messageId)){layoutToken=null;return false}
   if(lastAppliedTop!==null&&pane.scrollTop!==lastAppliedTop)scroll();
   if(token!==layoutToken)return false;
   layoutToken=null;
   view.cancelAnimationFrame(frame);frame=0;
   state={kind:'manual-reading',...token.position,restoring:false};
   applyManualPosition();
   report();
   return true;
  },
  setCall(id,conversationId){
   if(id===callId&&conversationId===callSessionId)return;
   layoutToken=null;
   callId=id;callSessionId=conversationId;
   if(isLiveCall()){clearAnchorLoad();pendingReturnTailId=null;state={kind:'follow-tail',call:true}}
   else if(state.kind==='follow-tail'){state={kind:'follow-tail',call:false}}
   syncFollowing();update();
  },
  select(id,isReady=true){
   if(id!==sessionId){
    clearIframeFocus();persist();clearOverflow();clearAnchorLoad();
    const sendingNewChat=sessionId===null&&state.kind==='pinned-anchor'&&state.edge==='bottom';
    const sendingPin=sendingNewChat?state:null;
    sessionId=id;layoutToken=null;lastAppliedTop=null;attemptedAnchor=null;pendingReturnTailId=null;
    const saved=positions.get(id);
    if(sendingPin){
     state=sendingPin;
    }else if(isLiveCall()){
     state={kind:'follow-tail',call:true};
    }else if(saved&&(saved.mode==='pinned-anchor'||saved.submittedId)){
     const msgId=saved.messageId||saved.submittedId;
     state={kind:'pinned-anchor',messageId:msgId,inputId:saved.inputId||msgId,edge:saved.edge||'bottom',resuming:true};
    }else if(saved&&(saved.mode==='manual-reading'||(!saved.mode&&saved.messageId))){
     state={kind:'manual-reading',messageId:saved.messageId||null,offset:saved.offset||0,top:saved.top||0,reference:saved.reference,restoring:true};
    }else{
     pendingReturnTailId=saved?.mode==='follow-tail'?saved.tailId||null:null;
     state={kind:'follow-tail',call:false};
    }
    syncFollowing();onAway(false);
   }
   ready=isReady;
   if(!ready){layoutToken=null;clearOverflow();clearIframeFocus();onAway(false)}
   else queueIframeFocus();
   update();
  },
  submitted(id){
   layoutToken=null;pendingReturnTailId=null;clearAnchorLoad();
   if(isLiveCall()||sendPreference()==='follow'){
    state={kind:'follow-tail',call:isLiveCall()};
   }else{
    state={kind:'pinned-anchor',messageId:id,inputId:id,edge:'bottom'};
   }
   syncFollowing();update();
  },
  jump(id){
   layoutToken=null;pendingReturnTailId=null;clearAnchorLoad();attemptedAnchor=null;
   state={kind:'pinned-anchor',messageId:id,edge:'top',focus:true};
   if(visibleMessage(pane,id)){applyPinnedAnchor();report()}
   else{syncFollowing();update()}
  },
  restoreTop(top){
   layoutToken=null;pendingReturnTailId=null;clearAnchorLoad();
   pane.scrollTop=Math.min(Math.max(0,top||0),pane.scrollHeight);
   enterManualReading();
   report();
  },
  reveal(){
   layoutToken=null;pendingReturnTailId=null;clearAnchorLoad();
   state={kind:'follow-tail',call:isLiveCall()};
   syncFollowing();
   if(visible()){pane.scrollTop=pane.scrollHeight;lastAppliedTop=pane.scrollTop;report()}
   else update();
  },
  dispose(){
   unregisterStorageFlush();persist();disposed=true;
   clearAnchorLoad();clearOverflow();clearIframeFocus();gutters.restore();
   pane.style.overflowAnchor=previousOverflowAnchor;
   view.cancelAnimationFrame(frame);view.clearTimeout(saveTimer);
   resize.disconnect();mutations.disconnect();
   pane.removeEventListener('scroll',scroll);
   pane.removeEventListener('wheel',wheel);
   pane.removeEventListener('touchmove',touchMove);
   pane.removeEventListener('keydown',keyDown);
   view.removeEventListener('pagehide',pageHide);
   document.removeEventListener('visibilitychange',visibility);
   document.removeEventListener('focusin',queueIframeFocus);
   document.removeEventListener('focusout',queueIframeFocus);
   view.removeEventListener('blur',queueIframeFocus);
   view.removeEventListener('focus',queueIframeFocus);
   document.removeEventListener('toggle',modalChanged,true);
   document.removeEventListener('close',modalChanged,true);
  },
 };
}
