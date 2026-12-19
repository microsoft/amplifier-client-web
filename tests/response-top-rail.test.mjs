import test from 'node:test';
import assert from 'node:assert/strict';
import {
 PILL_MAX_PANE_WIDTH_PX,
 RESPONSE_CLIP_TRIGGER_PX,
 RESPONSE_SCROLL_MAX_DURATION_MS,
 RESPONSE_SCROLL_MIN_DURATION_MS,
 SPINE_CARD_GAP_PX,
 SPINE_EDGE_MARGIN_PX,
 SPINE_WIDTH_PX,
 animateResponseTopScroll,
 applyResponseTopLayout,
 measureClippedAssistantResponse,
 observeResponseTopTarget,
 responseTopScrollDuration,
 responseTopScrollPosition,
} from '../src/response-top-rail.js';
import {SCROLL_APPLIED_EVENT} from '../src/chat-scroll.js';

class TrackedEventTarget extends EventTarget{
 listeners=new Map();
 addEventListener(type,listener,options){
  super.addEventListener(type,listener,options);
  if(!this.listeners.has(type))this.listeners.set(type,new Set());
  this.listeners.get(type).add(listener);
 }
 removeEventListener(type,listener,options){
  super.removeEventListener(type,listener,options);
  this.listeners.get(type)?.delete(listener);
 }
 listenerCount(){return [...this.listeners.values()].reduce((sum,set)=>sum+set.size,0)}
}

function makeAssistant({id,streamId,agentId,top,height,left=120,width=760,hidden=false,bodyHeight=height,nested=false,wideTables=[]}){
 const body={
  getBoundingClientRect:()=>({top:body.top-body.pane.scrollTop,bottom:body.top+body.height-body.pane.scrollTop,left:body.left,right:body.left+body.width,width:body.width,height:body.height}),
  top,height:bodyHeight,left,width,
 };
 const tables=wideTables.map(t=>({
  isConnected:true,
  closest:()=>null,
  getBoundingClientRect:()=>({top:t.top-body.pane.scrollTop,bottom:t.top+t.height-body.pane.scrollTop,left:t.left,right:t.left+t.width,width:t.width,height:t.height}),
 }));
 const article={
  dataset:{...(id?{messageId:id}:{}),...(streamId?{streamId}:{}),...(agentId?{agentId}:{})},
  top,height,left,width,hidden,nested,body,isConnected:true,
  parentElement:nested?{closest:sel=>sel.includes('a-assistant')?{}:null}:null,
  closest:sel=>{
   if(hidden&&sel.includes('[hidden]'))return article;
   return null;
  },
  querySelector:sel=>sel===':scope > .a-message-body'?body:null,
  querySelectorAll:sel=>sel==='.a-table-frame[data-wide="true"]'?tables:[],
  getBoundingClientRect:()=>({top:article.top-article.pane.scrollTop,bottom:article.top+article.height-article.pane.scrollTop,left:article.left,right:article.left+article.width,width:article.width,height:article.height}),
 };
 return article;
}

function makePane({
 width=1000,
 height=500,
 scrollTop=0,
 scrollHeight=2600,
 direction='ltr',
 coarsePointer=false,
 reducedMotion=false,
 sessionId='chat-1',
 railRect=null,
 scrollPaddingTop='16px',
 messages=[],
}={}){
 const frames=new Map();
 let frameId=0,frameRequests=0,frameCancels=0,styleReads=0;
 const resizeObservers=[],mutationObservers=[];
 const view=new TrackedEventTarget();
 const doc=new TrackedEventTarget();
 doc.defaultView=view;

 class ResizeObserver{
  constructor(cb){this.cb=cb;this.observed=new Set();resizeObservers.push(this)}
  observe(el){this.observed.add(el)}
  unobserve(el){this.observed.delete(el)}
  disconnect(){this.disconnected=true}
 }
 class MutationObserver{
  constructor(cb){this.cb=cb;mutationObservers.push(this)}
  observe(){}
  disconnect(){this.disconnected=true}
 }
 Object.assign(view,{
  ResizeObserver,
  MutationObserver,
  requestAnimationFrame(cb){frameRequests++;const id=++frameId;frames.set(id,cb);return id},
  cancelAnimationFrame(id){if(frames.delete(id))frameCancels++},
  getComputedStyle(node){
   if(node!==pane&&node!==rail)styleReads++;
   if(node===rail)return {display:'flex',visibility:'visible'};
   return {direction,scrollPaddingTop,lineHeight:'24px',fontSize:'16px',display:'block',visibility:'visible'};
  },
  matchMedia:query=>({
   matches:query==='(pointer: coarse)'?coarsePointer:query==='(prefers-reduced-motion: reduce)'?reducedMotion:false,
  }),
 });

 const rail=railRect?{
  isConnected:true,
  closest:()=>null,
  getBoundingClientRect:()=>railRect,
 }:null;

 const viewport=Object.assign(new TrackedEventTarget(),{
  querySelector:sel=>sel===':scope > .a-conversation-rail'?rail:null,
  getBoundingClientRect:()=>({top:0,left:0,right:width,bottom:height,width,height}),
 });

 const pane=new TrackedEventTarget();
 let currentScrollTop=scrollTop,currentScrollHeight=scrollHeight;
 Object.defineProperties(pane,{
  scrollTop:{get:()=>currentScrollTop,set:v=>{currentScrollTop=Math.min(Math.max(0,currentScrollHeight-height),Math.max(0,Number(v)||0))}},
  scrollHeight:{get:()=>currentScrollHeight,set:v=>{currentScrollHeight=Math.max(0,Number(v)||0)}},
  clientHeight:{get:()=>height},
  clientWidth:{get:()=>width},
 });
 Object.assign(pane,{
  ownerDocument:doc,
  parentElement:viewport,
  dataset:{sessionId},
  isConnected:true,
  children:messages,
  querySelectorAll:sel=>sel==='article.a-message.a-assistant'?messages:[],
  getBoundingClientRect:()=>({top:0,left:0,right:width,bottom:height,width,height}),
 });
 for(const m of messages){
  m.pane=pane;
  m.body.pane=pane;
  if(!m.nested)m.parentElement=pane;
 }
 return {
  pane,viewport,view,doc,frames,resizeObservers,mutationObservers,messages,
  stats:()=>({frameRequests,frameCancels,styleReads}),
  flushFrames(timestamp){for(const [id,cb] of [...frames])if(frames.delete(id))cb(timestamp)},
  scrollTo(v){pane.scrollTop=v;pane.dispatchEvent(new Event('scroll'))},
 };
}

test('stays hidden when assistant response fits on screen or is barely clipped',()=>{
 const longMsg=makeAssistant({id:'a-1',top:20,height:1400});
 const h=makePane({messages:[longMsg],scrollTop:0});
 assert.equal(measureClippedAssistantResponse(h.pane),null);

 // Barely scrolled past top (within clipTrigger = 48px) stays quiet.
 h.pane.scrollTop=20+RESPONSE_CLIP_TRIGGER_PX;
 assert.equal(measureClippedAssistantResponse(h.pane),null);

 // Short response (260px in a 500px pane) stays hidden even when scrolled partway off-screen.
 const shortMsg=makeAssistant({id:'a-short',top:0,height:260});
 const filler=makeAssistant({id:'a-after',top:300,height:1200});
 const multi=makePane({height:500,messages:[shortMsg,filler],scrollTop:120});
 assert.equal(measureClippedAssistantResponse(multi.pane),null);
});

test('activates spine mode on wide desktop and progress reaches 50% mid and 100% at bottom',()=>{
 // Card height 1500 in 500px pane -> scrollableSpan = 1000px.
 const msg=makeAssistant({id:'a-1',top:100,height:1500,left:140,width:720});
 const h=makePane({width:1000,height:500,messages:[msg],scrollTop:600});
 const mid=measureClippedAssistantResponse(h.pane);
 assert.ok(mid);
 assert.equal(mid.id,'a-1');
 assert.equal(mid.mode,'spine');
 assert.equal(mid.rtl,false);
 assert.equal(mid.spineInlineStart,140-SPINE_WIDTH_PX-SPINE_CARD_GAP_PX);
 assert.equal(mid.progress,50);
 assert.equal(responseTopScrollPosition(h.pane,msg),100-16);

 // At the very bottom of the card (scrollTop = 100 + 1500 - 500 = 1100): progress reaches 100%.
 h.pane.scrollTop=1100;
 const end=measureClippedAssistantResponse(h.pane);
 assert.ok(end);
 assert.equal(end.progress,100);
});

test('switches to top-center pill on narrow panes, tight gutters, or coarse pointers',()=>{
 const narrowMsg=makeAssistant({id:'a-n',top:0,height:1400,left:60,width:440});
 const narrow=makePane({width:PILL_MAX_PANE_WIDTH_PX,height:500,messages:[narrowMsg],scrollTop:400});
 assert.equal(measureClippedAssistantResponse(narrow.pane)?.mode,'pill');

 const tightMsg=makeAssistant({id:'a-t',top:0,height:1400,left:20,width:860});
 const tight=makePane({width:900,height:500,messages:[tightMsg],scrollTop:400});
 assert.equal(measureClippedAssistantResponse(tight.pane)?.mode,'pill');

 const touchMsg=makeAssistant({id:'a-touch',top:0,height:1400,left:160,width:680});
 const touch=makePane({width:1000,height:500,coarsePointer:true,messages:[touchMsg],scrollTop:400});
 assert.equal(measureClippedAssistantResponse(touch.pane)?.mode,'pill');
});

test('clears wide breakout tables by shifting spine outside table or falling back to pill',()=>{
 // Body at left=200, wide table breaks out to left=120 -> plenty of gutter (120 - 5 = 115 >= 26) -> spine at 94.
 const shiftedMsg=makeAssistant({
  id:'a-wt-ok',top:0,height:1600,left:200,width:960,
  wideTables:[{top:300,height:400,left:120,width:1120}],
 });
 const shifted=makePane({width:1360,height:600,messages:[shiftedMsg],scrollTop:400});
 const shiftedTarget=measureClippedAssistantResponse(shifted.pane);
 assert.equal(shiftedTarget?.mode,'spine');
 assert.equal(shiftedTarget?.spineInlineStart,120-SPINE_WIDTH_PX-SPINE_CARD_GAP_PX);

 // Wide table breaks out to left=24 -> only 19px left of table -> falls back cleanly to pill (no table overlap).
 const crampedTableMsg=makeAssistant({
  id:'a-wt-pill',top:0,height:1600,left:140,width:960,
  wideTables:[{top:300,height:400,left:24,width:1192}],
 });
 const cramped=makePane({width:1240,height:600,messages:[crampedTableMsg],scrollTop:400});
 assert.equal(measureClippedAssistantResponse(cramped.pane)?.mode,'pill');
});

test('respects visible ConversationRail clearance and 5px edge margin for focus outline',()=>{
 const roomMsg=makeAssistant({id:'a-r',top:0,height:1400,left:120,width:960});
 const roomy=makePane({width:1200,height:600,railRect:{left:4,right:52,top:16,bottom:400,width:48,height:384},messages:[roomMsg],scrollTop:400});
 const roomyTarget=measureClippedAssistantResponse(roomy.pane);
 assert.equal(roomyTarget?.mode,'spine');
 assert.equal(roomyTarget?.spineInlineStart,120-SPINE_WIDTH_PX-SPINE_CARD_GAP_PX);
 assert.ok(roomyTarget.spineInlineStart>=56);

 const crampedMsg=makeAssistant({id:'a-c',top:0,height:1400,left:76,width:960});
 const cramped=makePane({width:1112,height:600,railRect:{left:4,right:52,top:16,bottom:400,width:48,height:384},messages:[crampedMsg],scrollTop:400});
 assert.equal(measureClippedAssistantResponse(cramped.pane)?.mode,'pill');

 // Without ConversationRail, 31px gutter places spine at 5px (>= SPINE_EDGE_MARGIN_PX) for unclipped focus ring.
 const edgeMsg=makeAssistant({id:'a-edge',top:0,height:1400,left:31,width:900});
 const edgePane=makePane({width:970,height:500,messages:[edgeMsg],scrollTop:400});
 const edgeTarget=measureClippedAssistantResponse(edgePane.pane);
 assert.equal(edgeTarget?.mode,'spine');
 assert.equal(edgeTarget?.spineInlineStart,SPINE_EDGE_MARGIN_PX);

 // Pill clears a pinned sticky table header cell (thead th) at the top of .a-messages.
 const pinnedHeadCell={isConnected:true,closest:()=>null,getBoundingClientRect:()=>({top:0,bottom:38,height:38,width:120})};
 const pillMsg=makeAssistant({id:'a-pin',top:0,height:1400,left:20,width:500});
 const pinnedPane=makePane({width:540,height:500,messages:[pillMsg],scrollTop:400});
 pinnedPane.pane.dataset={stickyHeaderPinned:'true'};
 pinnedPane.pane.querySelector=sel=>sel.includes('data-sticky-pinned="true"] thead th')?pinnedHeadCell:null;
 const pinnedTarget=measureClippedAssistantResponse(pinnedPane.pane);
 assert.equal(pinnedTarget?.mode,'pill');
 assert.equal(pinnedTarget?.pillTop,46);
 const pillStyle=new Map();
 applyResponseTopLayout({style:{setProperty:(k,v)=>pillStyle.set(k,v)}},pinnedTarget);
 assert.equal(pillStyle.get('--a-pill-top'),'46px');
});

test('positions spine on inline-start (right) edge in RTL without false collision with left ConversationRail',()=>{
 const rtlMsg=makeAssistant({id:'a-rtl',top:0,height:1400,left:140,width:720});
 const rtl=makePane({
  width:1000,height:500,direction:'rtl',
  railRect:{left:4,right:52,top:16,bottom:400,width:48,height:384},
  messages:[rtlMsg],scrollTop:400,
 });
 const target=measureClippedAssistantResponse(rtl.pane);
 assert.ok(target);
 assert.equal(target.rtl,true);
 assert.equal(target.mode,'spine');
 assert.equal(target.spineInlineStart,140-SPINE_WIDTH_PX-SPINE_CARD_GAP_PX);
 assert.ok(target.spineInlineStart>=SPINE_EDGE_MARGIN_PX);
});

test('targets live streaming responses, skips hidden/nested cards, and avoids computed-style reads on out-of-view rows',()=>{
 const farAbove=Array.from({length:25},(_,i)=>makeAssistant({id:`old-${i}`,top:i*100,height:80}));
 const hidden=makeAssistant({id:'a-hidden',top:2500,height:1400,hidden:true});
 const nested=makeAssistant({id:'a-nested',top:2500,height:1400,nested:true});
 const active=makeAssistant({streamId:'streaming-1',top:2600,height:1600});
 const farBelow=Array.from({length:25},(_,i)=>makeAssistant({id:`future-${i}`,top:4400+i*100,height:80}));
 const h=makePane({width:1000,height:500,scrollHeight:8000,messages:[...farAbove,hidden,nested,active,...farBelow],scrollTop:3000});
 const target=measureClippedAssistantResponse(h.pane);
 assert.ok(target);
 assert.equal(target.id,'streaming-1');
 assert.equal(target.element,active);
 // Only the 3 viewport-overlapping candidates (hidden, nested, active) touched computed style — not all 53 rows.
 assert.ok(h.stats().styleReads<=3,`expected lazy style reads <= 3, got ${h.stats().styleReads}`);
});

test('observer coalesces bursts, tracks same-ID DOM replacement via onLayout, cancels pending frame on dispose',()=>{
 const streamNode=makeAssistant({streamId:'msg-42',top:0,height:1800,left:140,width:720});
 const h=makePane({width:1000,height:500,messages:[streamNode],scrollTop:0});
 const targets=[],layouts=[];
 const dispose=observeResponseTopTarget(h.pane,{
  onTarget:t=>targets.push(t),
  onLayout:l=>layouts.push(l),
 });

 assert.equal(targets.length,1);
 assert.equal(targets[0],null);

 // 5 rapid scroll events coalesce into a single rAF request.
 h.scrollTo(200);
 h.scrollTo(300);
 h.scrollTo(400);
 h.scrollTo(500);
 h.scrollTo(600);
 assert.equal(h.stats().frameRequests,1,'rapid scroll burst must coalesce into one rAF');
 h.flushFrames();
 assert.equal(targets.length,2);
 assert.equal(targets[1]?.id,'msg-42');
 assert.equal('element' in targets[1],false,'React discrete target should not retain DOM nodes');
 assert.equal(layouts.at(-1).element,streamNode);

 // Replace streaming node with completed node bearing the SAME ID -> onLayout tracks the live connected node!
 streamNode.isConnected=false;
 const finalNode=makeAssistant({id:'msg-42',top:0,height:1800,left:140,width:720});
 finalNode.pane=h.pane;
 finalNode.body.pane=h.pane;
 finalNode.parentElement=h.pane;
 h.messages.splice(0,1,finalNode);
 h.scrollTo(650);
 h.flushFrames();
 assert.equal(targets.length,2,'discrete React state stays stable for same ID/mode/rtl');
 assert.equal(layouts.at(-1).element,finalNode,'onLayout must update to the new live DOM element');

 // CSS variable applicator writes expected custom properties.
 const styleProps=new Map();
 applyResponseTopLayout({style:{setProperty:(k,v)=>styleProps.set(k,v)}},layouts.at(-1));
 assert.equal(styleProps.get('--a-response-progress'),`${layouts.at(-1).progress}%`);
 assert.ok(styleProps.get('--a-spine-inline-start').endsWith('px'));

 // SCROLL_APPLIED_EVENT updates synchronously back to top -> clears target.
 h.pane.scrollTop=0;
 h.pane.dispatchEvent(new Event(SCROLL_APPLIED_EVENT));
 assert.equal(targets.length,3);
 assert.equal(targets[2],null);

 // Queue one pending frame, then dispose -> frame is cancelled and all observers/listeners clean up.
 h.scrollTo(400);
 assert.equal(h.frames.size,1);
 dispose();
 assert.equal(h.frames.size,0);
 assert.equal(h.stats().frameCancels,1);
 assert.equal(h.pane.listenerCount(),0);
 assert.equal(h.view.listenerCount(),0);
 assert.ok(h.resizeObservers.every(o=>o.disconnected));
 assert.ok(h.mutationObservers.every(o=>o.disconnected));
});

test('responseTopScrollDuration scales smoothly within 190-340ms and skips tiny distances',()=>{
 assert.equal(responseTopScrollDuration(0),0);
 assert.equal(responseTopScrollDuration(3),0);
 const shortDur=responseTopScrollDuration(200);
 const medDur=responseTopScrollDuration(1000);
 const longDur=responseTopScrollDuration(5000);
 assert.ok(shortDur>=RESPONSE_SCROLL_MIN_DURATION_MS&&shortDur<medDur);
 assert.ok(medDur<longDur&&longDur===RESPONSE_SCROLL_MAX_DURATION_MS);
});

test('animateResponseTopScroll eases smoothly with cubic ease-out, respects reduced motion, and cleans up all listeners',()=>{
 // Standard motion: eases across intermediate frames and settles at exact targetTop (100 - 16 = 84).
 // Travel = 1116px -> duration = round(170 + sqrt(1116)*3.2) = 277ms.
 const msg=makeAssistant({id:'a-anim',top:100,height:1800});
 const h=makePane({width:1000,height:500,messages:[msg],scrollTop:1200});
 const duration=responseTopScrollDuration(1200-84);
 const steps=[],done=[];
 animateResponseTopScroll(h.pane,msg,{
  onStep:top=>{steps.push(top);h.pane.scrollTop=top},
  onDone:completed=>done.push(completed),
 });
 assert.deepEqual(steps,[1200],'frame 0 should immediately pause follow-tail at startTop');
 assert.equal(h.frames.size,1);

 h.flushFrames(0);
 // At t = 0.5, easeOutCubic(0.5) = 0.875 (strictly past linear midpoint 0.5 -> ~224px instead of 642px).
 h.flushFrames(duration/2);
 const halfTop=h.pane.scrollTop;
 const expectedCubicHalf=Math.round(1200+(84-1200)*0.875);
 assert.ok(Math.abs(halfTop-expectedCubicHalf)<=2,`expected cubic ease-out midpoint near ${expectedCubicHalf}, got ${halfTop}`);
 h.flushFrames(duration+20);
 assert.equal(h.pane.scrollTop,84);
 assert.deepEqual(done,[true]);
 assert.equal(h.frames.size,0);
 assert.equal(h.viewport.listenerCount(),0);
 assert.equal(h.pane.listenerCount(),0);
 assert.equal(h.doc.listenerCount(),0);

 // Reduced motion (Appearance -> Motion): immediate single-step jump with zero animation frames.
 const rmMsg=makeAssistant({id:'a-rm',top:100,height:1800});
 const rm=makePane({width:1000,height:500,reducedMotion:true,messages:[rmMsg],scrollTop:1200});
 const rmSteps=[],rmDone=[];
 animateResponseTopScroll(rm.pane,rmMsg,{
  onStep:top=>{rmSteps.push(top);rm.pane.scrollTop=top},
  onDone:completed=>rmDone.push(completed),
 });
 assert.deepEqual(rmSteps,[84]);
 assert.deepEqual(rmDone,[true]);
 assert.equal(rm.stats().frameRequests,0);
});

test('animateResponseTopScroll cancels on wheel, touchmove, scroll keys, cancel(), external scroll, and chat switch',()=>{
 // 1. User wheel cancels mid-glide and removes all listeners.
 const msg1=makeAssistant({id:'a-w',top:100,height:1800});
 const h1=makePane({width:1000,height:500,messages:[msg1],scrollTop:1200});
 const done1=[];
 animateResponseTopScroll(h1.pane,msg1,{onStep:top=>{h1.pane.scrollTop=top},onDone:c=>done1.push(c)});
 h1.flushFrames(0);
 h1.flushFrames(60);
 const beforeWheel=h1.pane.scrollTop;
 h1.viewport.dispatchEvent(new Event('wheel'));
 assert.deepEqual(done1,[false]);
 assert.equal(h1.frames.size,0);
 assert.equal(h1.pane.scrollTop,beforeWheel);
 assert.equal(h1.viewport.listenerCount(),0);
 assert.equal(h1.pane.listenerCount(),0);
 assert.equal(h1.doc.listenerCount(),0);

 // 2. touchmove cancels, while plain pointerdown (e.g. double-click after rail unmounts) does NOT cancel.
 const msgTouch=makeAssistant({id:'a-tm',top:100,height:1800});
 const hTouch=makePane({width:1000,height:500,messages:[msgTouch],scrollTop:1200});
 const doneTouch=[];
 animateResponseTopScroll(hTouch.pane,msgTouch,{onStep:top=>{hTouch.pane.scrollTop=top},onDone:c=>doneTouch.push(c)});
 hTouch.flushFrames(0);
 hTouch.pane.dispatchEvent(new Event('pointerdown'));
 assert.equal(doneTouch.length,0,'pointerdown must not cancel glide (preserves double-click)');
 hTouch.pane.dispatchEvent(new Event('touchmove'));
 assert.deepEqual(doneTouch,[false]);

 // 3. Scroll key cancels outside text inputs, but Space in contenteditable or Alt+ArrowDown does NOT cancel.
 const msgKey=makeAssistant({id:'a-k',top:100,height:1800});
 const hKey=makePane({width:1000,height:500,messages:[msgKey],scrollTop:1200});
 const doneKey=[];
 animateResponseTopScroll(hKey.pane,msgKey,{onStep:top=>{hKey.pane.scrollTop=top},onDone:c=>doneKey.push(c)});
 hKey.flushFrames(0);
 const editorKey=Object.assign(new Event('keydown'),{key:' ',altKey:false,ctrlKey:false,metaKey:false});
 Object.defineProperty(editorKey,'target',{value:{isContentEditable:true}});
 hKey.doc.dispatchEvent(editorKey);
 hKey.doc.dispatchEvent(Object.assign(new Event('keydown'),{key:'ArrowDown',altKey:true,ctrlKey:false,metaKey:false}));
 assert.equal(doneKey.length,0,'typing in text input or modified keys must not cancel glide');
 hKey.doc.dispatchEvent(Object.assign(new Event('keydown'),{key:'ArrowDown',altKey:false,ctrlKey:false,metaKey:false}));
 assert.deepEqual(doneKey,[false]);

 // 4. Returned cancel() aborts cleanly.
 const msgCancel=makeAssistant({id:'a-can',top:100,height:1800});
 const hCancel=makePane({width:1000,height:500,messages:[msgCancel],scrollTop:1200});
 const doneCancel=[];
 const cancelFn=animateResponseTopScroll(hCancel.pane,msgCancel,{onStep:top=>{hCancel.pane.scrollTop=top},onDone:c=>doneCancel.push(c)});
 hCancel.flushFrames(0);
 cancelFn();
 assert.deepEqual(doneCancel,[false]);
 assert.equal(hCancel.frames.size,0);

 // 5. External scrollTop jump (e.g. End & follow) and session switch abort without overwriting position.
 const msg2=makeAssistant({id:'a-ext',top:100,height:1800});
 const h2=makePane({width:1000,height:500,messages:[msg2],scrollTop:1200});
 const done2=[];
 animateResponseTopScroll(h2.pane,msg2,{onStep:top=>{h2.pane.scrollTop=top},onDone:c=>done2.push(c)});
 h2.flushFrames(0);
 h2.flushFrames(60);
 h2.pane.scrollTop=1400;
 h2.flushFrames(120);
 assert.deepEqual(done2,[false]);
 assert.equal(h2.pane.scrollTop,1400);

 const msg3=makeAssistant({id:'a-ses',top:100,height:1800});
 const h3=makePane({width:1000,height:500,sessionId:'chat-a',messages:[msg3],scrollTop:1200});
 const done3=[];
 animateResponseTopScroll(h3.pane,msg3,{onStep:top=>{h3.pane.scrollTop=top},onDone:c=>done3.push(c)});
 h3.flushFrames(0);
 h3.pane.dataset.sessionId='chat-b';
 h3.flushFrames(80);
 assert.deepEqual(done3,[false]);
});

test('animateResponseTopScroll survives compensated reflow above target and tracks same-ID stream finalization',()=>{
 // Compensated layout shift above the target (+180px on BOTH target top and pane.scrollTop) continues smoothly!
 const msgReflow=makeAssistant({id:'a-reflow',top:100,height:1800});
 const hReflow=makePane({width:1000,height:500,scrollHeight:3200,messages:[msgReflow],scrollTop:1200});
 const doneReflow=[];
 animateResponseTopScroll(hReflow.pane,msgReflow,{onStep:top=>{hReflow.pane.scrollTop=top},onDone:c=>doneReflow.push(c)});
 hReflow.flushFrames(0);
 hReflow.flushFrames(80);
 msgReflow.top+=180;
 msgReflow.body.top+=180;
 hReflow.pane.scrollTop+=180;
 hReflow.flushFrames(160);
 assert.equal(doneReflow.length,0,'compensated reflow above anchor must not abort glide');
 hReflow.flushFrames(400);
 assert.deepEqual(doneReflow,[true]);
 assert.equal(hReflow.pane.scrollTop,280-16,'must land cleanly at the shifted response top');

 // Same-ID stream finalization mid-glide (even with bottom scrollHeight clamp!) fires onTargetReplaced and finishes at top.
 const streamNode=makeAssistant({streamId:'msg-live',top:100,height:1800});
 const h4=makePane({width:1000,height:500,scrollHeight:1900,messages:[streamNode],scrollTop:1400});
 const done4=[],replaced=[];
 animateResponseTopScroll(h4.pane,streamNode,{
  onStep:top=>{h4.pane.scrollTop=top},
  onTargetReplaced:(prev,next)=>replaced.push([prev,next]),
  onDone:c=>done4.push(c),
 });
 // Simulate stream footer shrinking scrollHeight by 60px right before frame 1, clamping scrollTop from 1400 -> 1340.
 h4.pane.scrollHeight=1840;
 h4.pane.scrollTop=1340;
 h4.flushFrames(0);
 h4.flushFrames(80);
 streamNode.isConnected=false;
 const finalNode=makeAssistant({id:'msg-live',top:100,height:1740});
 finalNode.pane=h4.pane;
 finalNode.body.pane=h4.pane;
 finalNode.parentElement=h4.pane;
 h4.messages.splice(0,1,finalNode);
 h4.flushFrames(400);
 assert.deepEqual(done4,[true]);
 assert.equal(replaced.length,1);
 assert.equal(replaced[0][0],streamNode);
 assert.equal(replaced[0][1],finalNode);
 assert.equal(h4.pane.scrollTop,84);

 // Uncompensated reflow above the target (chat-scroll compensation queued for next frame) also continues cleanly!
 const msgLate=makeAssistant({id:'a-late',top:100,height:1800});
 const hLate=makePane({width:1000,height:500,scrollHeight:3200,messages:[msgLate],scrollTop:1200});
 const doneLate=[];
 animateResponseTopScroll(hLate.pane,msgLate,{onStep:top=>{hLate.pane.scrollTop=top},onDone:c=>doneLate.push(c)});
 hLate.flushFrames(0);
 hLate.flushFrames(80);
 msgLate.top+=180;
 msgLate.body.top+=180;
 hLate.flushFrames(160);
 assert.equal(doneLate.length,0,'uncompensated reflow above target must not abort glide');
 hLate.flushFrames(400);
 assert.deepEqual(doneLate,[true]);
 assert.equal(hLate.pane.scrollTop,280-16,'must land cleanly at the shifted response top');
});
