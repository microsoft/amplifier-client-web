import {viewStorageFor,registerViewStorageFlush} from './view-storage.js';
// Reading positions contain identifiers and offsets only, never message text.
const STORAGE_KEY='amplifier.chat-reading.v1';
export function readingPositions(storage){
 let rows={};try{rows=JSON.parse(storage?.getItem(STORAGE_KEY)||'{}')}catch{}
 if(!rows||typeof rows!=='object'||Array.isArray(rows))rows={};
 return {
  get(id){const value=Object.hasOwn(rows,id)?rows[id]:null;return value&&typeof value==='object'&&!Array.isArray(value)?value:null},
  set(id,value){if(!id)return;rows[id]={...value,seenAt:Date.now()};rows=Object.fromEntries(Object.entries(rows).sort((a,b)=>b[1].seenAt-a[1].seenAt).slice(0,100));try{storage?.setItem(STORAGE_KEY,JSON.stringify(rows))}catch{}},
 };
}
// Collapsed peer transcripts can retain message elements for accessibility and
// exact identity. They are not usable anchors until their disclosure is open.
const nodeId=node=>node.dataset.messageId||node.dataset.streamId;
const visibleRows=pane=>Array.from(pane?.querySelectorAll('[data-message-id],[data-stream-id]')||[]).filter(node=>!node.closest?.('[hidden]'));
export const visibleMessage=(pane,id)=>visibleRows(pane).find(node=>nodeId(node)===id);
export const NEAR_BOTTOM=80;
export function createChatScroll(pane,following={current:true},onAway=()=>{},{loadAnchor,readingReference,readingResponses,returnPreference=()=>'unseen',isVisible=()=>true}={}){
 const document=pane.ownerDocument,view=document.defaultView;
 // This owner preserves message anchors; browser anchoring can otherwise move
 // the reader independently when incoming transcript rows replace the tail.
 const previousOverflowAnchor=pane.style.overflowAnchor;pane.style.overflowAnchor='none';
 const gutterProperties=['--_a-transcript-gutter-left','--_a-transcript-gutter-right'];
 const previousGutterProperties=new Map(gutterProperties.map(name=>[name,{value:pane.style.getPropertyValue(name),priority:pane.style.getPropertyPriority(name)}]));
 let measuredGutterBox=null;
 const updateGutterInsets=()=>{
  const box=`${pane.offsetWidth}:${pane.clientWidth}:${pane.clientLeft}`;
  if(box===measuredGutterBox)return;
  measuredGutterBox=box;
  // clientLeft includes an RTL left scrollbar; subtract borders to keep only the gutter.
  const style=view.getComputedStyle(pane),borderLeft=parseFloat(style.borderLeftWidth)||0,borderRight=parseFloat(style.borderRightWidth)||0;
  const left=Math.max(0,pane.clientLeft-borderLeft),right=Math.max(0,pane.offsetWidth-pane.clientLeft-pane.clientWidth-borderRight);
  const set=(name,value)=>{const cssValue=`${Math.ceil(value*1000)/1000}px`;if(pane.style.getPropertyValue(name)!==cssValue||pane.style.getPropertyPriority(name))pane.style.setProperty(name,cssValue)};
  set(gutterProperties[0],left);set(gutterProperties[1],right);
 };
 const restoreGutterInsets=()=>{for(const [name,{value,priority}] of previousGutterProperties){if(value)pane.style.setProperty(name,value,priority);else pane.style.removeProperty(name)}};
 let storage;try{storage=viewStorageFor(view)}catch{}
 const positions=readingPositions(storage);
 let frame=0,disposed=false,sessionId=null,ready=false,restore=null,submitted=null,snapshot=null,saveTimer=0,initial=false,resuming=false;
 // Keep the desired reading offset separate from the actual geometry. A pane
 // can make it unreachable through either clamping or native scroll rounding.
 // Reporting the attained position must not turn a residual into a new choice.
 let constrainedPosition=null,layoutPosition=null;
 // Ordinary fallback anchors can lie beyond the viewport when Work fills it.
 // Only a genuinely visible reading goal may outlive a clamped restoration.
 // Keep capture-time evidence private, not in the stored reading record.
 const readingGoals=new WeakMap();
 let manualReading=false,returnPending=false,waitingForResponse=false,waitingInput=null,responseAnchor=null,seenResponses=null,downIntent=false;
 const nativeModal=()=>!!document.querySelector?.('dialog:modal');
 let modalWasOpen=nativeModal();
 const visible=()=>ready&&!document.hidden&&pane.isConnected&&pane.clientHeight>0&&isVisible()&&!nativeModal()&&
  !pane.closest?.('[inert]')&&view.getComputedStyle(pane).visibility!=='hidden';
 const responsesForSession=()=>readingResponses?.(sessionId)||[];
 // A sandboxed preview can be the host activeElement without matching CSS
 // :focus/:focus-within. Observe host focus only, never the embedded document.
 // Keep this frame separate: focus observation must not move or save anchors.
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
 let callId=null,callSessionId=null,callPaused=false;
 let anchorLoad=null,attemptedAnchor=null,unresolvedPosition=null;
 const clearAnchorLoad=()=>{if(anchorLoad?.timer)view.clearTimeout(anchorLoad.timer);anchorLoad=null};
 const followingCall=()=>!!callId&&callSessionId===sessionId&&!callPaused;
 // Heights are integer CSS pixels; scrollTop can be fractional after scaling.
 // This is geometry rounding, not a proximity threshold for reading intent.
 const atBottom=()=>Math.abs(pane.scrollHeight-pane.clientHeight-pane.scrollTop)<=1;
 const messages=()=>visibleRows(pane);
 const nearBottom=()=>pane.scrollHeight-pane.clientHeight-pane.scrollTop<=NEAR_BOTTOM;
 const responseNode=row=>messages().find(node=>nodeId(node)===row?.messageId);
 const seenRecord=row=>({messageId:row.messageId,size:row.size,...(row.signature?{signature:row.signature}:{})});
 const unseen=rows=>rows.filter(row=>!seenResponses||!Object.hasOwn(seenResponses,row.id)||row.size>seenResponses[row.id].size||row.signature!==seenResponses[row.id].signature);
 const noteVisibleResponses=rows=>{
  if(!visible())return;
  const bounds=pane.getBoundingClientRect();
  const nodes=new Map(messages().map(node=>[nodeId(node),node]));
  for(const row of rows){
   const node=nodes.get(row.tailMessageId||row.messageId),box=node?.getBoundingClientRect();
   // Seeing a response head is not seeing its long/unrendered tail. A response
   // is locally caught up only when its end is actually in this viewport.
   const complete=(row.detailMessageIds||[]).every(id=>nodes.get(id)?.querySelector('[data-reading-complete="true"]'));
   if(complete&&box&&box.bottom>bounds.top&&box.bottom<=bounds.bottom+1)
    Object.defineProperty(seenResponses,row.id,{value:seenRecord(row),enumerable:true,configurable:true,writable:true});
  }
 };
 const clearOverflow=()=>{delete pane.dataset.overflowAbove;delete pane.dataset.overflowBelow};
 const capture=()=>{
  const top=pane.getBoundingClientRect().top,rows=messages();
  const anchor=rows.find(node=>node.getBoundingClientRect().bottom>top)||rows.at(-1);
  const messageId=anchor&&nodeId(anchor),reference=readingReference?.(sessionId,messageId);
  const box=anchor?.getBoundingClientRect();
  snapshot={top:pane.scrollTop,messageId,offset:box?box.top-top:0,
   ...(reference?.kind==='transcript-window'&&typeof reference.restoreCursor==='string'?{reference:{kind:reference.kind,restoreCursor:reference.restoreCursor}}:{})};
  readingGoals.set(snapshot,!!box&&box.top<top+pane.clientHeight&&box.bottom>top);
 };
 // A reply anchor is different from deliberate scrollback. Preserve that intent
 // across chat switches, even when the reply had not arrived before leaving.
 const persist=()=>{view.clearTimeout(saveTimer);if(ready&&(unresolvedPosition||snapshot))positions.set(sessionId,{
  ...(unresolvedPosition||(constrainedPosition?{...constrainedPosition,top:snapshot.top}:snapshot)),submittedId:constrainedPosition?null:following.current?submitted:null,
  ...(readingResponses?{intent:manualReading?'manual':submitted?'reply':responseAnchor?'response':'follow'}:{}),
  ...(waitingInput?{waitingInput}:{}),
  ...(seenResponses?{responses:Object.fromEntries(Object.entries(seenResponses).slice(-256))}:{}),
 })};
 // Pure geometry affordance reporting (jump button + edge fades). Kept separate
 // from capture/seen/persist so pending restore/anchor loads never suppress it.
 const reportOverflow=()=>{const remaining=pane.scrollHeight-pane.scrollTop-pane.clientHeight;if(ready){pane.dataset.overflowAbove=String(pane.scrollTop>8);pane.dataset.overflowBelow=String(remaining>1);updateGutterInsets()}else clearOverflow();onAway(ready&&remaining>NEAR_BOTTOM)};
 const report=()=>{reportOverflow();if(visible()){capture();if(seenResponses)noteVisibleResponses(responsesForSession());view.clearTimeout(saveTimer);saveTimer=view.setTimeout(persist,200)}};
 const unregisterStorageFlush=registerViewStorageFlush(persist);
 const restorePosition=position=>{
  constrainedPosition=null;
  const anchor=visibleMessage(pane,position.messageId);
  if(anchor){
   const box=anchor.getBoundingClientRect();
   // Saved records have no capture-time viewport evidence. Restore them
   // normally; retain a constrained goal only if plausible in this viewport.
   if(!readingGoals.has(position))readingGoals.set(position,position.offset<pane.clientHeight&&position.offset+box.bottom-box.top>0);
   const target=pane.scrollTop+box.top-pane.getBoundingClientRect().top-position.offset;
   const limit=Math.max(0,pane.scrollHeight-pane.clientHeight);
   pane.scrollTop=target;
   const quantized=target>=0&&target<=limit&&pane.scrollTop!==target;
   if(!position.focus&&readingGoals.get(position)&&(quantized||target< -1&&pane.scrollTop<=1||target>limit+1&&Math.abs(pane.scrollTop-limit)<=1))constrainedPosition=position;
   if(position.focus){anchor.tabIndex=-1;anchor.focus({preventScroll:true})}
  }
  else pane.scrollTop=Math.min(position.top||0,pane.scrollHeight);
 };
 const requestAnchor=(messageId,reference)=>{
  clearAnchorLoad();
  const token={sessionId,messageId,reference,timer:0};anchorLoad=token;attemptedAnchor=token.messageId;
  const current=()=>!disposed&&anchorLoad===token;
  // Successful loading queues a render, not a committed DOM node. Bound the
  // commit wait so a folded/replaced message ID cannot wedge flush() forever.
  Promise.resolve().then(()=>current()&&loadAnchor(token.sessionId,token.messageId,current,token.reference)).catch(()=>false).then(queued=>{
   if(!current())return;
   if(queued!==true)clearAnchorLoad();
   else token.timer=view.setTimeout(()=>{if(current()){anchorLoad=null;update()}},1500);
   update();
  });
 };
 const flush=()=>{
  frame=0;if(disposed||!ready)return;
  if(!visible()){returnPending=true;return}
  const responses=responsesForSession();
  const cold=!seenResponses;
  // Cold tabs/reloads without a known local baseline start naturally at end;
  // mounted historical DOM is not evidence of having read unseen content.
  if(!seenResponses&&readingResponses)seenResponses=Object.fromEntries(responses.map(row=>[row.id,seenRecord(row)]));
  if(cold&&initial&&!submitted&&!restore)returnPending=false;
  if(returnPending&&readingResponses&&!manualReading&&!restore&&!followingCall()){
   returnPending=false;
   const choice=returnPreference(),pending=submitted||waitingInput;
   const waiting=pending&&!responses.some(row=>row.id===pending);
   const target=waiting?null:choice==='latest'?responses.at(-1):unseen(responses)[0];
   if(choice==='follow'){responseAnchor=null;submitted=null;waitingInput=null;waitingForResponse=false;following.current=true;initial=false}
   else{
    submitted=null;following.current=false;initial=false;
    responseAnchor=target||null;waitingForResponse=!target;waitingInput=waiting?pending:null;
   }
  }else returnPending=false;
  if(waitingForResponse&&!manualReading){
   const target=waitingInput?responses.find(row=>row.id===waitingInput):unseen(responses)[0];
   if(target){responseAnchor=target;waitingForResponse=false;waitingInput=null}
  }
  if(followingCall()){
   constrainedPosition=null;clearAnchorLoad();unresolvedPosition=null;restore=null;initial=false;submitted=null;resuming=false;following.current=false;pane.scrollTop=pane.scrollHeight;
  }else if(restore){
   if(restore.messageId&&!restore.focus&&!messages().length&&!pane.querySelector?.('[data-activity-group],[data-peer-run]')){reportOverflow();return}
   if(restore.messageId&&!visibleMessage(pane,restore.messageId)&&loadAnchor&&attemptedAnchor!==restore.messageId){
    const {focus,...position}=restore;unresolvedPosition=position;requestAnchor(restore.messageId,restore.reference);
    reportOverflow();return;
   }
   const anchorReady=messages().some(node=>nodeId(node)===restore.messageId);
   if(anchorLoad&&!anchorReady){reportOverflow();return}
   if(anchorReady){clearAnchorLoad();unresolvedPosition=null}
   restorePosition(restore);
   restore=null;initial=false;
  }else if(responseAnchor){
   const current=responses.find(row=>row.id===responseAnchor.id);
   if(current)responseAnchor=current;
   const node=responseNode(responseAnchor);
   if(node){clearAnchorLoad();pane.scrollTop+=node.getBoundingClientRect().top-pane.getBoundingClientRect().top-16}
   else if(loadAnchor&&attemptedAnchor!==responseAnchor.messageId){requestAnchor(responseAnchor.messageId,readingReference?.(sessionId,responseAnchor.messageId));reportOverflow();return}
   else if(anchorLoad){reportOverflow();return}
   else if(snapshot)restorePosition(snapshot);
  }else if(submitted&&following.current){
   const anchor=messages().find(node=>node.dataset.inputId===submitted||node.dataset.messageId===submitted);
   if(anchor){resuming=false;const end=pane.scrollTop+anchor.getBoundingClientRect().bottom-pane.getBoundingClientRect().top;pane.scrollTop=Math.max(0,end-16)}
   else if(resuming&&messages().length){resuming=false;submitted=null;following.current=false;pane.scrollTop=pane.scrollHeight}
  }else if(initial){pane.scrollTop=pane.scrollHeight;initial=false;following.current=!!readingResponses}
  else if(following.current)pane.scrollTop=pane.scrollHeight;
  else if(snapshot){
   if(constrainedPosition&&!visibleMessage(pane,constrainedPosition.messageId))constrainedPosition=null;
   restorePosition(constrainedPosition||snapshot);
  }
  report();
 };
 const update=()=>{if(!frame&&!disposed)frame=view.requestAnimationFrame(flush)};
 const stop=()=>{
  layoutPosition=null;
  if(callId&&callSessionId===sessionId)callPaused=true;
  clearAnchorLoad();unresolvedPosition=null;submitted=null;following.current=false;restore=null;initial=false;
  manualReading=true;waitingForResponse=false;waitingInput=null;responseAnchor=null;downIntent=false;
  // A boundary gesture can choose the current position without a scroll event.
  if(constrainedPosition){constrainedPosition=null;report()}
 };
 // Clicking/selecting transcript content is not scrollback. Actual scrollbar
 // moves are detected by scroll(); wheel/touch/keyboard express reading intent.
 const wheel=e=>{
  if(e.ctrlKey||!e.deltaY)return;
  if(followingCall()&&(!e.deltaY||e.deltaY>0&&atBottom()||e.deltaY<0&&pane.scrollTop<=0))return;
  // Downward movement at the boundary needn't cancel tail following. An
  // upward gesture pauses immediately, before the browser's scroll event.
  if(e.deltaY>0&&following.current&&!submitted&&atBottom())return;
  stop();downIntent=e.deltaY>0;
 };
 const keyDown=e=>{if(!e.target.closest('input,textarea,select,[contenteditable="true"]')&&['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(e.key)){stop();downIntent=['ArrowDown','PageDown','End'].includes(e.key)||e.key===' '&&!e.shiftKey}};
 let touchY=null;
 const touchStart=e=>{touchY=e.touches?.[0]?.clientY??null};
 const touchMove=e=>{const y=e.touches?.[0]?.clientY;const down=touchY!==null&&y<touchY;touchY=y??null;stop();downIntent=down};
 // Our own moves capture their final position synchronously in flush(). A
 // different position here came from outside this controller, including the
 // browser revealing a focused control in a sandboxed iframe. Those moves do
 // not necessarily send wheel/pointer events through the parent document.
 const scroll=()=>{
  if(!visible())return;
  if(restore){reportOverflow();return}
  if(snapshot&&pane.scrollTop===snapshot.top)return;
  // Removing a notice (or enlarging the viewport) can clamp the old bottom
  // before our layout frame runs. That does not cancel call or submitted intent.
  // Wheel/touch/key intent has already stopped following; other external
  // scrolls, including browser focus moves, retain their existing behavior.
  // Do not infer reading intent from an unexplained bottom clamp: a scrollbar
  // or focus move to that same position must still supersede a constrained goal.
  const limit=Math.max(0,pane.scrollHeight-pane.clientHeight);
  if(snapshot&&(followingCall()||following.current)&&snapshot.top>limit&&atBottom()){update();return}
  if(downIntent&&snapshot&&pane.scrollTop>snapshot.top&&nearBottom()){
   stop();manualReading=false;following.current=!!readingResponses;update();
  }else if(snapshot)stop();
  report();
 };
 const visibility=()=>{if(!visible()){returnPending=true;persist()}else update()};
 const pageHide=()=>{returnPending=true;persist()};
 const resize=new view.ResizeObserver(update),observed=new Set();
 const observeChildren=()=>{
  for(const child of observed)if(child.parentElement!==pane){resize.unobserve(child);observed.delete(child)}
  for(const child of pane.children)if(!observed.has(child)){resize.observe(child);observed.add(child)}
 };
 const mutations=new view.MutationObserver(()=>{observeChildren();update();queueIframeFocus()});
 resize.observe(pane);observeChildren();mutations.observe(pane,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['hidden','data-reading-complete']});
 // Native showModal() creates implicit inertness, not an [inert] attribute;
 // modal overlays set [inert] on sibling trees. Observe only those two attributes.
 if(document.documentElement)mutations.observe(document.documentElement,{subtree:true,attributes:true,attributeFilter:['open','inert']});
 pane.addEventListener('scroll',scroll,{passive:true});pane.addEventListener('wheel',wheel,{passive:true});pane.addEventListener('touchstart',touchStart,{passive:true});pane.addEventListener('touchmove',touchMove,{passive:true});pane.addEventListener('keydown',keyDown);view.addEventListener('pagehide',pageHide);document.addEventListener('visibilitychange',visibility);
 document.addEventListener('focusin',queueIframeFocus);document.addEventListener('focusout',queueIframeFocus);view.addEventListener('blur',queueIframeFocus);view.addEventListener('focus',queueIframeFocus);
 document.addEventListener('toggle',modalChanged,true);document.addEventListener('close',modalChanged,true);
 return {
  update,
  // React-owned layout changes can arrive after this frame's observer flush.
  // Settle them before paint; ordinary stream/resize updates stay batched.
  settleLayout(){view.cancelAnimationFrame(frame);flush()},
  // A settle runs in React's commit, outside a frame, and treats every change
  // of position as layout to compensate. A scrollbar, focus or scripted move
  // made just before that commit still awaits its native event. The caller
  // reports it here before the commit changes the DOM, while a bottom clamp
  // can still be told from a move.
  classifyExternalMove(){if(!disposed&&snapshot)scroll()},
  // History pages capture immediately before their DOM commit. Keep their
  // programmatic compensation under this owner, including its rounding goal.
  captureLayout(){
   if(disposed||!visible()||restore)return null;
   // A scrollbar/focus move can precede its native event. Classify it before
   // fresh capture erases the old actual top and masks that newer reading choice.
   scroll();
   capture();
   if(constrainedPosition&&!visibleMessage(pane,constrainedPosition.messageId))constrainedPosition=null;
   return layoutPosition={sessionId,position:constrainedPosition||snapshot};
  },
  restoreLayout(token){
   if(!token||token!==layoutPosition)return false;
   if(disposed||!visible()||token.sessionId!==sessionId||!visibleMessage(pane,token.position.messageId)){layoutPosition=null;return false}
   // Focus/scrollbar movement may also occur between capture and React's
   // commit. Its pending native event must not be masked by our compensation.
   scroll();
   if(token!==layoutPosition)return false;
   layoutPosition=null;
   view.cancelAnimationFrame(frame);frame=0;
   restorePosition(token.position);report();return true;
  },
  setCall(id,conversationId){
   if(id===callId&&conversationId===callSessionId)return;
   layoutPosition=null;
   callId=id;callSessionId=conversationId;callPaused=false;update();
  },
  select(id,isReady=true){
   if(id!==sessionId){
    clearIframeFocus();persist();clearOverflow();const sendingNewChat=sessionId===null&&submitted;
    sessionId=id;snapshot=null;constrainedPosition=null;layoutPosition=null;restore=positions.get(id)||null;clearAnchorLoad();attemptedAnchor=null;unresolvedPosition=null;
    const savedResponses=restore?.responses;
    seenResponses=savedResponses&&typeof savedResponses==='object'&&!Array.isArray(savedResponses)?Object.fromEntries(Object.entries(savedResponses).filter(([,row])=>row&&typeof row.messageId==='string'&&Number.isFinite(row.size)&&row.size>=0).slice(-256)):null;
    manualReading=!!restore&&(!restore.intent||restore.intent==='manual')&&!restore.submittedId;
    responseAnchor=null;waitingForResponse=false;waitingInput=typeof restore?.waitingInput==='string'?restore.waitingInput:null;downIntent=false;returnPending=!!restore&&!manualReading&&!!seenResponses;
    const savedSubmitted=restore?.submittedId;
    if(returnPending){snapshot={...restore};restore=null}
    submitted=sendingNewChat||(typeof savedSubmitted==='string'?savedSubmitted:null);
    resuming=!!submitted&&!sendingNewChat;
    following.current=!!submitted;
    if(submitted)restore=null;
    initial=!restore&&!submitted;onAway(false);
   }
   ready=isReady;if(!ready){layoutPosition=null;clearOverflow();clearIframeFocus();onAway(false)}else queueIframeFocus();update();
  },
  submitted(id){if(callId&&callSessionId===sessionId)callPaused=false;constrainedPosition=null;layoutPosition=null;clearAnchorLoad();unresolvedPosition=null;submitted=id;resuming=false;restore=null;initial=false;manualReading=false;responseAnchor=null;waitingForResponse=false;waitingInput=null;returnPending=false;following.current=true;update()},
  jump(id){
   stop();
   const target={messageId:id,top:pane.scrollTop,offset:16,focus:true};
   if(visibleMessage(pane,id)){restorePosition(target);report()}
   else if(loadAnchor){attemptedAnchor=null;restore=target;update()}
  },
  reveal(){stop();manualReading=false;returnPending=false;following.current=true;if(callId&&callSessionId===sessionId)callPaused=false;if(visible()){pane.scrollTop=pane.scrollHeight;report()}else update()},
  dispose(){unregisterStorageFlush();persist();disposed=true;clearAnchorLoad();clearOverflow();clearIframeFocus();restoreGutterInsets();pane.style.overflowAnchor=previousOverflowAnchor;view.cancelAnimationFrame(frame);view.clearTimeout(saveTimer);resize.disconnect();mutations.disconnect();pane.removeEventListener('scroll',scroll);pane.removeEventListener('wheel',wheel);pane.removeEventListener('touchstart',touchStart);pane.removeEventListener('touchmove',touchMove);pane.removeEventListener('keydown',keyDown);view.removeEventListener('pagehide',pageHide);document.removeEventListener('visibilitychange',visibility);document.removeEventListener('focusin',queueIframeFocus);document.removeEventListener('focusout',queueIframeFocus);view.removeEventListener('blur',queueIframeFocus);view.removeEventListener('focus',queueIframeFocus);document.removeEventListener('toggle',modalChanged,true);document.removeEventListener('close',modalChanged,true)},
 };
}
