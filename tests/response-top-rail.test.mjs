import test from 'node:test';
import assert from 'node:assert/strict';
import {
 PILL_MAX_PANE_WIDTH_PX,
 RESPONSE_CLIP_TRIGGER_PX,
 SPINE_CARD_GAP_PX,
 SPINE_EDGE_MARGIN_PX,
 SPINE_WIDTH_PX,
 applyResponseTopLayout,
 measureClippedAssistantResponse,
 observeResponseTopTarget,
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

function makeAssistant({id,streamId,agentId,top,height,left=120,width=760,hidden=false,bodyHeight=height,nested=false}){
 const body={
  getBoundingClientRect:()=>({top:body.top-body.pane.scrollTop,bottom:body.top+body.height-body.pane.scrollTop,left:body.left,right:body.left+body.width,width:body.width,height:body.height}),
  top,height:bodyHeight,left,width,
 };
 const article={
  dataset:{...(id?{messageId:id}:{}),...(streamId?{streamId}:{}),...(agentId?{agentId}:{})},
  top,height,left,width,hidden,nested,body,isConnected:true,
  parentElement:nested?{closest:sel=>sel.includes('a-assistant')?{}:null}:null,
  closest:sel=>{
   if(hidden&&sel.includes('[hidden]'))return article;
   return null;
  },
  querySelector:sel=>sel===':scope > .a-message-body'?body:null,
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
 railRect=null,
 scrollPaddingTop='16px',
 messages=[],
}={}){
 const frames=new Map();
 let frameId=0;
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
  requestAnimationFrame(cb){const id=++frameId;frames.set(id,cb);return id},
  cancelAnimationFrame(id){frames.delete(id)},
  getComputedStyle(node){
   if(node===rail)return {display:'flex',visibility:'visible'};
   return {direction,scrollPaddingTop,lineHeight:'24px',fontSize:'16px',display:'block',visibility:'visible'};
  },
  matchMedia:query=>({matches:query==='(pointer: coarse)'?coarsePointer:false}),
 });

 const rail=railRect?{
  isConnected:true,
  closest:()=>null,
  getBoundingClientRect:()=>railRect,
 }:null;

 const viewport={
  querySelector:sel=>sel===':scope > .a-conversation-rail'?rail:null,
  getBoundingClientRect:()=>({top:0,left:0,right:width,bottom:height,width,height}),
 };

 const pane=new TrackedEventTarget();
 let currentScrollTop=scrollTop;
 Object.defineProperties(pane,{
  scrollTop:{get:()=>currentScrollTop,set:v=>{currentScrollTop=Math.max(0,Number(v)||0)}},
  scrollHeight:{get:()=>scrollHeight},
  clientHeight:{get:()=>height},
  clientWidth:{get:()=>width},
 });
 Object.assign(pane,{
  ownerDocument:doc,
  parentElement:viewport,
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
  pane,view,doc,frames,resizeObservers,mutationObservers,
  flushFrames(){for(const [id,cb] of [...frames])if(frames.delete(id))cb()},
  scrollTo(v){pane.scrollTop=v;pane.dispatchEvent(new Event('scroll'))},
 };
}

test('stays hidden when assistant response top is visible or barely clipped',()=>{
 const msg=makeAssistant({id:'a-1',top:20,height:1400});
 const h=makePane({messages:[msg],scrollTop:0});
 assert.equal(measureClippedAssistantResponse(h.pane),null);

 // Barely scrolled past top (within clipTrigger = 48px) stays quiet.
 h.pane.scrollTop=20+RESPONSE_CLIP_TRIGGER_PX;
 assert.equal(measureClippedAssistantResponse(h.pane),null);
});

test('activates spine mode on wide desktop with clear outer gutter and computes progress',()=>{
 const msg=makeAssistant({id:'a-1',top:100,height:1600,left:140,width:720});
 const h=makePane({width:1000,height:500,messages:[msg],scrollTop:700});
 const target=measureClippedAssistantResponse(h.pane);
 assert.ok(target);
 assert.equal(target.id,'a-1');
 assert.equal(target.mode,'spine');
 assert.equal(target.rtl,false);
 assert.equal(target.spineInlineStart,140-SPINE_WIDTH_PX-SPINE_CARD_GAP_PX);
 assert.ok(target.progress>30&&target.progress<70,`unexpected progress ${target.progress}`);
 assert.equal(responseTopScrollPosition(h.pane,msg),100-16);
});

test('switches to top-center pill on narrow panes, tight gutters, or coarse pointers',()=>{
 // Narrow pane <= 600px
 const narrowMsg=makeAssistant({id:'a-n',top:0,height:1400,left:60,width:440});
 const narrow=makePane({width:PILL_MAX_PANE_WIDTH_PX,height:500,messages:[narrowMsg],scrollTop:400});
 assert.equal(measureClippedAssistantResponse(narrow.pane)?.mode,'pill');

 // Wide pane with tight gutter (< 30px beside card)
 const tightMsg=makeAssistant({id:'a-t',top:0,height:1400,left:20,width:860});
 const tight=makePane({width:900,height:500,messages:[tightMsg],scrollTop:400});
 assert.equal(measureClippedAssistantResponse(tight.pane)?.mode,'pill');

 // Coarse touch pointer even with wide gutter
 const touchMsg=makeAssistant({id:'a-touch',top:0,height:1400,left:160,width:680});
 const touch=makePane({width:1000,height:500,coarsePointer:true,messages:[touchMsg],scrollTop:400});
 assert.equal(measureClippedAssistantResponse(touch.pane)?.mode,'pill');
});

test('respects visible ConversationRail clearance and falls back to pill if rail leaves too little room',()=>{
 // Rail occupies x: 4..52 (+4px gap => railSafeEdge = 56). Card at x: 120 => 64px gutter => spine at 90.
 const roomMsg=makeAssistant({id:'a-r',top:0,height:1400,left:120,width:960});
 const roomy=makePane({width:1200,height:600,railRect:{left:4,right:52,top:16,bottom:400,width:48,height:384},messages:[roomMsg],scrollTop:400});
 const roomyTarget=measureClippedAssistantResponse(roomy.pane);
 assert.equal(roomyTarget?.mode,'spine');
 assert.equal(roomyTarget?.spineInlineStart,120-SPINE_WIDTH_PX-SPINE_CARD_GAP_PX);
 assert.ok(roomyTarget.spineInlineStart>=56);

 // Card at x: 76 => only 20px left of card after rail => falls back to pill instead of colliding.
 const crampedMsg=makeAssistant({id:'a-c',top:0,height:1400,left:76,width:960});
 const cramped=makePane({width:1112,height:600,railRect:{left:4,right:52,top:16,bottom:400,width:48,height:384},messages:[crampedMsg],scrollTop:400});
 assert.equal(measureClippedAssistantResponse(cramped.pane)?.mode,'pill');
});

test('positions spine on inline-start (right) edge in RTL without false collision with left ConversationRail',()=>{
 const rtlMsg=makeAssistant({id:'a-rtl',top:0,height:1400,left:140,width:720});
 // Card right = 860, viewport right = 1000 => inline-start gutter on right = 140px.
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

test('targets live streaming responses, skips hidden/nested cards, and selects the topmost clipped response',()=>{
 const hidden=makeAssistant({id:'a-hidden',top:0,height:1400,hidden:true});
 const nested=makeAssistant({id:'a-nested',top:0,height:1400,nested:true});
 const passed=makeAssistant({id:'a-old',top:0,height:600});
 const active=makeAssistant({streamId:'streaming-1',top:620,height:1600});
 const h=makePane({width:1000,height:500,messages:[hidden,nested,passed,active],scrollTop:900});
 const target=measureClippedAssistantResponse(h.pane);
 assert.ok(target);
 assert.equal(target.id,'streaming-1');
 assert.equal(target.element,active);
});

test('observer coalesces scroll events, avoids redundant React updates, applies CSS vars, and disposes cleanly',()=>{
 const msg=makeAssistant({id:'a-obs',top:0,height:1800,left:140,width:720});
 const h=makePane({width:1000,height:500,messages:[msg],scrollTop:0});
 const targets=[],layouts=[];
 const dispose=observeResponseTopTarget(h.pane,{
  onTarget:t=>targets.push(t),
  onLayout:l=>layouts.push(l),
 });

 // Initially at top -> null reported once.
 assert.equal(targets.length,1);
 assert.equal(targets[0],null);

 // Scroll mid-response -> discrete target fires once.
 h.scrollTo(400);
 h.flushFrames();
 assert.equal(targets.length,2);
 assert.equal(targets[1]?.id,'a-obs');
 assert.equal(targets[1]?.mode,'spine');

 // Further scrolling inside the same response updates layout only (no extra React target render).
 h.scrollTo(650);
 h.flushFrames();
 assert.equal(targets.length,2);
 assert.ok(layouts.at(-1).progress>layouts.at(-2).progress);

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

 // Clean disposal removes all listeners and observers.
 dispose();
 assert.equal(h.pane.listenerCount(),0);
 assert.equal(h.view.listenerCount(),0);
 assert.ok(h.resizeObservers.every(o=>o.disconnected));
 assert.ok(h.mutationObservers.every(o=>o.disconnected));
});
