import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {transcriptVisible,readingResponses} from '../src/chat-reading.js';
const {createChatScroll}=await import(process.env.AMPLIFIER_CHAT_SCROLL_MODULE||'../src/chat-scroll.js');

const LEFT_GUTTER='--_a-transcript-gutter-left';
const RIGHT_GUTTER='--_a-transcript-gutter-right';
const railCss=await readFile(new URL('../src/conversation-rail.css',import.meta.url),'utf8');
const maskStart=railCss.indexOf('/* Shared transcript mask');
const maskEnd=railCss.indexOf('\n.a-rail-marks',maskStart);
const maskCss=railCss.slice(maskStart,maskEnd);

class InlineStyle{
 constructor(){this.values=new Map();this.priorities=new Map();this.overflowAnchor='auto'}
 getPropertyValue(name){return this.values.get(name)||''}
 getPropertyPriority(name){return this.priorities.get(name)||''}
 setProperty(name,value,priority=''){this.values.set(name,String(value));if(priority)this.priorities.set(name,priority);else this.priorities.delete(name)}
 removeProperty(name){const value=this.getPropertyValue(name);this.values.delete(name);this.priorities.delete(name);return value}
}

class TrackedEventTarget extends EventTarget{
 listeners=new Map();
 addEventListener(type,listener,options){super.addEventListener(type,listener,options);if(!this.listeners.has(type))this.listeners.set(type,new Set());this.listeners.get(type).add(listener)}
 removeEventListener(type,listener,options){super.removeEventListener(type,listener,options);this.listeners.get(type)?.delete(listener)}
 listenerCount(){return [...this.listeners.values()].reduce((count,listeners)=>count+listeners.size,0)}
}

function append(parent,child){
 remove(child);parent.children.push(child);child.parentElement=parent;return child;
}
function remove(child){
 const parent=child.parentElement;if(parent)parent.children.splice(parent.children.indexOf(child),1);child.parentElement=null;
}
function element(localName){
 const node={localName,children:[],parentElement:null,matches:()=>false};
 if(localName==='iframe')Object.defineProperties(node,{
  contentDocument:{get(){assert.fail('focus observation must not read the embedded document')}},
  contentWindow:{get(){assert.fail('focus observation must not read the embedded window')}},
 });
 return node;
}

function harness(options={}){
 const geometry={scrollHeight:options.scrollHeight??1000,clientHeight:options.clientHeight??300,
  offsetWidth:options.offsetWidth??320,clientWidth:options.clientWidth??305,clientLeft:options.clientLeft??2,
  borderLeftWidth:options.borderLeftWidth??'2px',borderRightWidth:options.borderRightWidth??'3px',
  direction:options.direction??'ltr'};
 const frames=new Map(),resizeObservers=[],mutationObservers=[],storage=new Map(),timers=new Map(),away=[],datasetWrites=[];
 const effects={frameRequests:0,timerRequests:0,storageWrites:0,scrollWrites:0,geometryReads:0,messageQueries:0};
 let frameId=0,timerId=0;
 const view=new TrackedEventTarget(),document=new TrackedEventTarget();
 Object.assign(document,{defaultView:view,activeElement:null});
 class ResizeObserver{
  constructor(callback){this.callback=callback;resizeObservers.push(this)}
  observe(){}
  unobserve(){}
  disconnect(){this.disconnected=true}
 }
 class MutationObserver{
  constructor(callback){this.callback=callback;mutationObservers.push(this)}
  observe(){}
  disconnect(){this.disconnected=true}
 }
 Object.assign(view,{
  sessionStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>{effects.storageWrites++;storage.set(key,value)}},
  ResizeObserver,MutationObserver,
  requestAnimationFrame(callback){effects.frameRequests++;const id=++frameId;frames.set(id,callback);return id},
  cancelAnimationFrame(id){frames.delete(id)},
  setTimeout(callback){effects.timerRequests++;const id=++timerId;timers.set(id,callback);return id},
  clearTimeout(id){timers.delete(id)},
  getComputedStyle(){return {borderLeftWidth:geometry.borderLeftWidth,borderRightWidth:geometry.borderRightWidth,direction:geometry.direction}},
 });
 const pane=new TrackedEventTarget(),rows=[...(options.messages||[])],style=new InlineStyle();
 for(const [name,{value,priority=''}] of Object.entries(options.inline||{}))style.setProperty(name,value,priority);
 let scrollTop=options.scrollTop??0;
 Object.defineProperties(pane,{
  scrollTop:{get(){scrollTop=Math.min(Math.max(0,scrollTop),Math.max(0,geometry.scrollHeight-geometry.clientHeight));return scrollTop},
   set(value){effects.scrollWrites++;const target=Number(value)||0;scrollTop=Math.min(Math.max(0,options.quantize?options.quantize(target):target),Math.max(0,geometry.scrollHeight-geometry.clientHeight))}},
  scrollHeight:{get(){return geometry.scrollHeight},set(value){geometry.scrollHeight=value}},
  clientHeight:{get(){return geometry.clientHeight},set(value){geometry.clientHeight=value}},
  offsetWidth:{get(){return geometry.offsetWidth},set(value){geometry.offsetWidth=value}},
  clientWidth:{get(){return geometry.clientWidth},set(value){geometry.clientWidth=value}},
  clientLeft:{get(){return geometry.clientLeft},set(value){geometry.clientLeft=value}},
 });
 Object.assign(pane,{
  ownerDocument:document,isConnected:true,parentElement:null,
  dataset:new Proxy({},{
   set(target,key,value){datasetWrites.push({key,value});target[key]=value;return true},
   deleteProperty(target,key){datasetWrites.push({key});delete target[key];return true},
  }),style,children:[],
  contains(node){for(let current=node;current;current=current.parentElement)if(current===pane)return true;return false},
  querySelectorAll:()=>{effects.messageQueries++;return rows},
  getBoundingClientRect:()=>{effects.geometryReads++;return {top:0,left:0,right:geometry.offsetWidth,bottom:geometry.clientHeight,
   width:geometry.offsetWidth,height:geometry.clientHeight}},
 });
 for(const row of rows){row.pane=pane;row.children=[];append(pane,row)}
 const following=options.following||{current:true};
 const controller=createChatScroll(pane,following,value=>away.push(value),{loadAnchor:options.loadAnchor,readingReference:options.readingReference,...options.controllerOptions});
 return {pane,rows,geometry,following,controller,away,resizeObservers,mutationObservers,frames,view,document,storage,timers,effects,datasetWrites,
  settle(){controller.settleLayout()},
  flushFrames(){for(const [id,callback] of [...frames])if(frames.delete(id))callback()},
  scrollTo(value){pane.scrollTop=value;pane.dispatchEvent(new Event('scroll'))},
 };
}

function message(id,contentTop,height=80,inputId){
 const row={dataset:{messageId:id,...(inputId?{inputId}:{})},contentTop,height};
 row.getBoundingClientRect=()=>({top:row.contentTop-row.pane.scrollTop,
  bottom:row.contentTop+row.height-row.pane.scrollTop});
 return row;
}

test('native rounding does not accumulate or replace the saved reading offset',()=>{
 const row=message('reading',1800,1000),h=harness({messages:[row],scrollHeight:11000,quantize:Math.round});
 h.controller.select('alpha');h.settle();h.scrollTo(1850);
 for(const top of [1699.625,1599.25,1499]){
  row.contentTop=top;h.controller.update();h.settle();
  assert.equal(h.pane.scrollTop,Math.round(top+50));
  // Our native scroll event and another layout report must not adopt rounding.
  h.pane.dispatchEvent(new Event('scroll'));h.settle();
  h.view.dispatchEvent(new Event('pagehide'));
  assert.equal(JSON.parse(h.storage.get('amplifier.chat-reading.v1')).alpha.offset,-50);
 }
 assert.equal(row.getBoundingClientRect().top,-50,'The integral final displacement restores exactly');
 h.controller.dispose();
});

test('quantized reading goal survives a bounded-window return',()=>{
 const row=message('reading',100.578125,1000),h=harness({messages:[row],scrollHeight:2000,quantize:Math.round});
 h.controller.select('alpha');h.settle();h.scrollTo(101);
 row.contentTop+=100.71875;h.settle();
 assert.equal(row.getBoundingClientRect().top,-0.703125);
 h.controller.select('other',false);
 assert.equal(JSON.parse(h.storage.get('amplifier.chat-reading.v1')).alpha.offset,-0.421875);
 row.contentTop=80.859375;h.controller.select('alpha');h.settle();
 assert.equal(h.pane.scrollTop,81);
 assert.equal(row.getBoundingClientRect().top,-0.140625);
 h.controller.dispose();
 assert.equal(JSON.parse(h.storage.get('amplifier.chat-reading.v1')).alpha.offset,-0.421875);
});

test('new reading intent supersedes a native-rounding residual',()=>{
 for(const intent of ['wheel','touchmove','keydown','external-scroll']){
  const row=message('reading',100,1000),h=harness({messages:[row],scrollHeight:2000,quantize:Math.round});
  h.controller.select('alpha');h.settle();h.scrollTo(150);
  row.contentTop=99.625;h.settle();
  const event=new Event(intent==='external-scroll'?'scroll':intent);
  if(intent==='wheel')Object.defineProperty(event,'deltaY',{value:-1});
  if(intent==='keydown'){
   Object.defineProperty(event,'key',{value:'ArrowDown'});
   h.pane.closest=()=>null;
  }
  if(intent==='external-scroll')h.pane.scrollTop=160;
  h.pane.dispatchEvent(event);
  const chosen=row.getBoundingClientRect().top;
  row.contentTop+=1;h.settle();
  assert.equal(row.getBoundingClientRect().top,chosen,intent+': newer reading choice wins');
  h.controller.dispose();
 }
});

test('history layout compensation owns its native scroll event and preserved source reference',()=>{
 const reference={kind:'transcript-window',restoreCursor:'original-window'};
 const row=message('reading',100.578125,1000),h=harness({messages:[row],scrollHeight:3000,
  quantize:Math.round,readingReference:()=>reference});
 h.controller.select('alpha');h.settle();h.scrollTo(101);
 for(const shift of [100.71875,99.28125]){
  const token=h.controller.captureLayout();
  row.contentTop+=shift;
  assert.equal(h.controller.restoreLayout(token),true);
  h.pane.dispatchEvent(new Event('scroll'));h.settle();
  h.view.dispatchEvent(new Event('pagehide'));
  const saved=JSON.parse(h.storage.get('amplifier.chat-reading.v1')).alpha;
  assert.equal(saved.offset,-0.421875);assert.deepEqual(saved.reference,reference);
  assert.equal(h.controller.restoreLayout(token),false,'Consumed handoff cannot run twice');
 }
 assert.equal(row.getBoundingClientRect().top,-0.421875,'An integral combined prepend returns exactly');
 h.controller.dispose();
});

test('history capture takes a fresh reading snapshot without discarding a retained rounding goal',()=>{
 const row=message('reading',100,1000),h=harness({messages:[row],scrollHeight:3000,quantize:Math.round});
 h.controller.select('alpha');h.settle();h.scrollTo(150);
 // Capture is immediately before DOM replacement, not a stale earlier callback.
 h.pane.scrollTop=170;
 const token=h.controller.captureLayout();
 row.contentTop+=100.25;h.controller.restoreLayout(token);
 h.pane.dispatchEvent(new Event('scroll'));
 const next=h.controller.captureLayout();
 row.contentTop+=100.75;h.controller.restoreLayout(next);
 assert.equal(row.getBoundingClientRect().top,-70);
 h.controller.dispose();
});

test('history capture respects a newer external move before its native event',()=>{
 const row=message('reading',100,1000),h=harness({messages:[row],scrollHeight:3000,quantize:Math.round});
 h.controller.select('alpha');h.settle();h.scrollTo(150);
 row.contentTop=99.625;h.settle(); // Retains the original -50 goal.
 h.pane.scrollTop=170; // Native event has not arrived yet.
 const token=h.controller.captureLayout();
 row.contentTop+=100;
 assert.equal(h.controller.restoreLayout(token),true);
 assert.equal(h.pane.scrollTop,270);
 assert.equal(row.getBoundingClientRect().top,-70.375,'The new reading choice wins over the old residual');
 h.pane.dispatchEvent(new Event('scroll'));h.settle();
 assert.equal(h.pane.scrollTop,270);
 h.controller.dispose();
});

test('history restoration refuses a newer external move after capture before its native event',()=>{
 const row=message('reading',100,1000),h=harness({messages:[row],scrollHeight:3000,quantize:Math.round});
 h.controller.select('alpha');h.settle();h.scrollTo(150);
 row.contentTop=99.625;h.settle();
 const token=h.controller.captureLayout();
 row.contentTop+=100;h.pane.scrollTop=270; // Focus move, native event still pending.
 assert.equal(h.controller.restoreLayout(token),false);
 assert.equal(h.pane.scrollTop,270);
 assert.equal(row.getBoundingClientRect().top,-70.375);
 h.pane.dispatchEvent(new Event('scroll'));h.settle();
 assert.equal(h.pane.scrollTop,270);
 h.controller.dispose();
});

test('new user intent and lifecycle boundaries reject a pending history-layout handoff',()=>{
 for(const kind of ['wheel','touch','key','external-scroll','session','unready','submit','jump','latest','call','new-capture','removed','hidden','disposed']){
  const row=message('reading',100,1000,'input'),h=harness({messages:[row],scrollHeight:3000,quantize:Math.round});
  h.controller.select('alpha');h.settle();h.scrollTo(150);
  const token=h.controller.captureLayout();
  if(kind==='wheel'){const e=new Event('wheel');Object.defineProperty(e,'deltaY',{value:1});h.pane.dispatchEvent(e)}
  if(kind==='touch')h.pane.dispatchEvent(new Event('touchmove'));
  if(kind==='key'){const e=new Event('keydown');Object.defineProperty(e,'key',{value:'ArrowDown'});h.pane.closest=()=>null;h.pane.dispatchEvent(e)}
  if(kind==='external-scroll')h.scrollTo(180);
  if(kind==='session')h.controller.select('beta');
  if(kind==='unready')h.controller.select('alpha',false);
  if(kind==='submit')h.controller.submitted('input');
  if(kind==='jump'){row.focus=()=>{};h.controller.jump('reading')}
  if(kind==='latest')h.controller.reveal();
  if(kind==='call')h.controller.setCall('new-call','alpha');
  if(kind==='new-capture')h.controller.captureLayout();
  if(kind==='removed')h.rows.length=0;
  if(kind==='hidden')row.closest=selector=>selector==='[hidden]'?{}:null;
  if(kind==='disposed')h.controller.dispose();
  row.contentTop+=100.25;const before=h.pane.scrollTop;
  assert.equal(h.controller.restoreLayout(token),false,kind);
  assert.equal(h.pane.scrollTop,before,kind+': stale handoff does not move the pane');
  if(kind!=='disposed')h.controller.dispose();
 }
});

test('reports the existing 8px, 80px and one-pixel overflow boundaries',()=>{
 const h=harness();
 h.controller.select('alpha');h.settle();
 h.scrollTo(8);
 assert.equal(h.pane.dataset.overflowAbove,'false','top fade keeps the existing strict >8px threshold');
 assert.equal(h.pane.dataset.overflowBelow,'true');
 assert.equal(h.away.at(-1),true,'Latest remains available beyond 80px');
 h.scrollTo(8.01);assert.equal(h.pane.dataset.overflowAbove,'true');
 h.scrollTo(619);assert.equal(h.away.at(-1),true,'81px still exposes Latest');
 h.scrollTo(620);assert.equal(h.away.at(-1),false,'80px does not expose Latest');
 h.scrollTo(699);assert.equal(h.pane.dataset.overflowBelow,'false','exactly 1px is not visible overflow');
 h.scrollTo(698.99);assert.equal(h.pane.dataset.overflowBelow,'true','more than 1px is visible overflow');
 h.controller.dispose();
});

test('short transcripts stay unmasked and existing updates refresh bottom overflow',()=>{
 const h=harness({scrollHeight:200,clientHeight:300});
 h.controller.select('short');h.settle();
 assert.equal(h.pane.dataset.overflowAbove,'false');
 assert.equal(h.pane.dataset.overflowBelow,'false');
 h.controller.jump('not-mounted'); // explicit reading pauses the new tail-follow default

 h.pane.scrollHeight=302;h.controller.update();h.settle();
 assert.equal(h.pane.dataset.overflowBelow,'true','2px of remaining content enables the bottom edge');
 h.pane.clientHeight=301;h.resizeObservers[0].callback();h.settle();
 assert.equal(h.pane.dataset.overflowBelow,'false','resize recomputes the 1px boundary');
 h.pane.scrollHeight=350;h.mutationObservers[0].callback();h.settle();
 assert.equal(h.pane.dataset.overflowBelow,'true','the existing mutation owner reports appended content');
 assert.equal(h.resizeObservers.length,1,'no additional resize observer is installed');
 assert.equal(h.mutationObservers.length,1,'no additional mutation observer is installed');
 h.controller.dispose();
});

const readingHarness=(choice='unseen')=>{
 const responses=[],rows=[message('old',0,1000)],h=harness({messages:rows,controllerOptions:{readingResponses:()=>responses,returnPreference:()=>choice}});
 h.controller.select('alpha');h.settle();
 const reply=(id,top=1000,height=800,size=100)=>{
  const row=message(id,top,height);row.pane=h.pane;h.rows.push(row);h.pane.scrollHeight=top+height;
  responses.push({id,messageId:id,size});return row;
 };
 const hidden=value=>{h.document.hidden=value;h.document.dispatchEvent(new Event('visibilitychange'));h.settle()};
 return {...h,responses,reply,hidden};
};

test('End & follow follows streams, appended rows and image/viewport growth until deliberate upward reading',()=>{
 const h=readingHarness();h.controller.reveal();assert.equal(h.following.current,true);
 h.reply('new');h.settle();assert.equal(h.pane.scrollTop,1500);
 h.pane.scrollHeight=2100;h.settle();assert.equal(h.pane.scrollTop,1800);
 const event=new Event('wheel');Object.assign(event,{deltaY:-1});h.pane.dispatchEvent(event);
 h.scrollTo(1770);h.pane.scrollHeight=2400;h.settle();
 assert.equal(h.following.current,false);assert.equal(h.pane.scrollTop,1770);
 h.controller.dispose();
});

test('near-bottom threshold is coherent, forgiving downward resume never fights upward intent',()=>{
 const h=readingHarness();h.scrollTo(500);
 const down=new Event('wheel');Object.assign(down,{deltaY:120});h.pane.dispatchEvent(down);
 h.scrollTo(620);h.settle();assert.equal(h.following.current,true);assert.equal(h.pane.scrollTop,700);
 const up=new Event('wheel');Object.assign(up,{deltaY:-1});h.pane.dispatchEvent(up);h.scrollTo(690);
 h.pane.scrollHeight+=5;h.settle();assert.equal(h.pane.scrollTop,690);assert.equal(h.following.current,false);
 h.controller.dispose();
});

test('hidden streaming does not scroll or mark seen and return chooses first unseen response head',()=>{
 const h=readingHarness();h.hidden(true);const row=h.reply('first');h.settle();h.reply('second',1800,900);h.settle();
 assert.equal(h.pane.scrollTop,700);h.hidden(false);
 assert.equal(row.getBoundingClientRect().top,16);assert.equal(h.following.current,false);
 const top=h.pane.scrollTop;row.height+=300;h.responses[0].size+=100;h.settle();assert.equal(h.pane.scrollTop,top);
 h.controller.dispose();const stored=JSON.parse(h.storage.get('amplifier.chat-reading.v1')).alpha;
 assert.equal(stored.responses.first,undefined,'the long tail was never in view');
});

test('return while waiting anchors the later response rather than following its long tail',()=>{
 const h=readingHarness();h.hidden(true);h.hidden(false);
 const row=h.reply('later');h.settle();assert.equal(row.getBoundingClientRect().top,16);
 row.height+=500;h.pane.scrollHeight+=500;h.responses[0].size++;h.settle();
 assert.equal(row.getBoundingClientRect().top,16);h.controller.dispose();
});

test('latest response returns to its head; End & follow preference follows instead',()=>{
 for(const choice of ['latest','follow']){
  const h=readingHarness(choice);h.hidden(true);h.reply('first');const last=h.reply('last',1800,900);h.hidden(false);
  if(choice==='latest'){assert.equal(last.getBoundingClientRect().top,16);assert.equal(h.following.current,false)}
  else{assert.equal(h.pane.scrollTop,2400);assert.equal(h.following.current,true)}
  h.controller.dispose();
 }
});

test('manual scrollback always wins over every return preference and unseen arrivals',()=>{
 for(const choice of ['unseen','latest','follow']){
  const h=readingHarness(choice);h.scrollTo(200);h.hidden(true);h.reply('new');h.hidden(false);
  assert.equal(h.pane.scrollTop,200);assert.equal(h.following.current,false);h.controller.dispose();
 }
});

test('session switch retains first unseen knowledge; a cold new tab starts naturally at end',()=>{
 const h=readingHarness();h.controller.select('beta',false);const row=h.reply('away');
 h.controller.select('alpha');h.settle();assert.equal(row.getBoundingClientRect().top,16);h.controller.dispose();
 const cold=harness({messages:[message('long',0,1800)],scrollHeight:1800,controllerOptions:{readingResponses:()=>[{id:'known',messageId:'long',size:200}]}});
 cold.controller.select('new-tab');cold.settle();assert.equal(cold.pane.scrollTop,1500);cold.controller.dispose();
});

test('a short returned response naturally clamps at end without invented whitespace',()=>{
 const h=readingHarness();h.hidden(true);h.reply('short',1000,80);h.hidden(false);
 assert.equal(h.pane.scrollTop,780);h.controller.dispose();
});

test('late manual history restoration waits for the loader DOM commit and cancels on switch',async()=>{
 let resolve,loads=0;
 const h=harness({messages:[message('tail',0,1800)],scrollHeight:1800,controllerOptions:{loadAnchor:()=>{loads++;return new Promise(done=>resolve=done)}}});
 h.controller.select('alpha');h.settle();h.scrollTo(300);h.controller.select('beta',false);
 h.rows[0].dataset.messageId='different';h.controller.select('alpha');h.settle();await Promise.resolve();
 assert.equal(loads,1);resolve(true);await new Promise(done=>setImmediate(done));h.settle();
 assert.equal(h.pane.scrollTop,300);
 h.rows[0].dataset.messageId='tail';h.rows[0].contentTop=100;h.settle();assert.equal(h.pane.scrollTop,400);
 h.controller.dispose();
});

test('End & follow survives native clamp scroll before its resize frame',()=>{
 const h=readingHarness();h.controller.reveal();
 h.pane.clientHeight=400;h.pane.dispatchEvent(new Event('scroll'));
 assert.equal(h.following.current,true);h.pane.scrollHeight=1500;h.settle();
 assert.equal(h.pane.scrollTop,1100);assert.equal(h.following.current,true);h.controller.dispose();
});

test('folded unseen heads load once, wait for DOM commit and cancel on manual reading',async()=>{
 for(const cancel of [false,true]){
  let calls=0,finish,current;
  const responses=[],h=harness({messages:[message('old',0,1000)],controllerOptions:{readingResponses:()=>responses,loadAnchor:(_sid,_id,isCurrent)=>{calls++;current=isCurrent;return new Promise(resolve=>finish=resolve)}}});
  h.controller.select('alpha');h.settle();h.document.hidden=true;h.document.dispatchEvent(new Event('visibilitychange'));
  responses.push({id:'input',messageId:'folded',tailMessageId:'final',size:500});
  h.document.hidden=false;h.document.dispatchEvent(new Event('visibilitychange'));h.settle();await Promise.resolve();
  assert.equal(calls,1);
  if(cancel){h.scrollTo(200);assert.equal(current(),false)}
  finish(true);await new Promise(resolve=>setImmediate(resolve));h.settle();
  const row=message('folded',1000,800);row.pane=h.pane;h.rows.push(row);h.pane.scrollHeight=1800;h.settle();
  assert.equal(calls,1);
  if(cancel)assert.equal(h.pane.scrollTop,200);else assert.equal(row.getBoundingClientRect().top,16);
  h.controller.dispose();
 }
});

test('Latest return while waiting does not anchor a previous seen response',()=>{
 const h=readingHarness('latest');h.reply('previous',1000,80);h.settle();h.controller.reveal();
 h.controller.submitted('pending-input');h.hidden(true);h.hidden(false);
 const row=h.reply('pending-input',1080,900);h.settle();
 assert.equal(row.getBoundingClientRect().top,16);h.controller.dispose();
});

test('bounded detail previews are not locally seen until their full body is rendered',()=>{
 const h=readingHarness();h.hidden(true);const row=h.reply('preview',1000,80,7);
 h.responses[0].detailMessageIds=['preview'];let complete=false;
 row.querySelector=selector=>selector==='[data-reading-complete="true"]'&&complete?{}:null;
 h.hidden(false);h.controller.select('beta',false);
 assert.equal(JSON.parse(h.storage.get('amplifier.chat-reading.v1')).alpha.responses.preview,undefined);
 h.controller.select('alpha');h.settle();complete=true;h.settle();h.controller.dispose();
 assert.equal(JSON.parse(h.storage.get('amplifier.chat-reading.v1')).alpha.responses.preview.size,7);
});

test('a cold tab first mounted hidden uses natural end rather than inventing an unseen target',()=>{
 const h=harness({messages:[message('old',0,1800)],scrollHeight:1800,controllerOptions:{readingResponses:()=>[{id:'old',messageId:'old',size:500}]}});
 h.document.hidden=true;h.controller.select('alpha');h.settle();assert.equal(h.pane.scrollTop,0);
 h.document.hidden=false;h.document.dispatchEvent(new Event('visibilitychange'));h.settle();
 assert.equal(h.pane.scrollTop,1500);h.controller.dispose();
});

test('keyboard and touch pause upward reading while ordinary selection has no follow side effect',()=>{
 const h=readingHarness();h.pane.closest=()=>null;
 h.pane.dispatchEvent(new Event('pointerdown'));assert.equal(h.following.current,true);
 const key=new Event('keydown');Object.assign(key,{key:'PageUp'});h.pane.dispatchEvent(key);
 h.scrollTo(300);h.pane.scrollHeight+=50;h.settle();assert.equal(h.pane.scrollTop,300);assert.equal(h.following.current,false);
 h.controller.reveal();
 const touch=(type,y)=>{const event=new Event(type);Object.assign(event,{touches:[{clientY:y}]});h.pane.dispatchEvent(event)};
 touch('touchstart',100);touch('touchmove',150);h.scrollTo(400);h.pane.scrollHeight+=50;h.settle();
 assert.equal(h.following.current,false);assert.equal(h.pane.scrollTop,400);h.controller.dispose();
});

test('stream sealing to a detail preview invalidates the old seen signature',()=>{
 const h=readingHarness();const row=h.reply('response',1000,80,100);
 h.responses[0].signature='stream';h.settle();h.hidden(true);
 h.responses[0].size=100;h.responses[0].signature='sealed-detail';h.responses[0].detailMessageIds=['response'];
 row.height=900;h.pane.scrollHeight=1900;row.querySelector=()=>null;h.hidden(false);
 assert.equal(row.getBoundingClientRect().top,16);h.controller.dispose();
});
test('CSS-hidden or inert occluded chat never scrolls or marks a short response seen',()=>{
 for(const cover of ['hidden','inert']){
  const responses=[],h=harness({messages:[message('old',0,1000)],controllerOptions:{readingResponses:()=>responses}});
  h.controller.select('alpha');h.settle();let covered=true;
  const style=h.view.getComputedStyle;
  h.view.getComputedStyle=()=>({...style(),visibility:covered&&cover==='hidden'?'hidden':'visible'});
  h.pane.closest=selector=>selector==='[inert]'&&covered&&cover==='inert'?{}:null;
  const before=h.pane.scrollTop;
  const row=message('covered',1000,80);row.pane=h.pane;h.rows.push(row);h.pane.scrollHeight=1080;
  responses.push({id:'covered',messageId:'covered',size:20});h.settle();
  assert.equal(h.pane.scrollTop,before,cover+' must not follow behind cover');
  for(const callback of h.timers.values())callback();
  const saved=JSON.parse(h.storage.get('amplifier.chat-reading.v1')||'{}').alpha;
  assert.equal(saved?.responses?.covered,undefined,cover+' content is not locally seen');
  covered=false;h.settle();assert.equal(h.pane.scrollTop,780);h.controller.dispose();
 }
});
test('covered modal/Canvas/drawer arrivals remain unseen and return to response head when uncovered',()=>{
 for(const cover of ['modal','canvas','drawer']){
  const state={selectedSessionId:'alpha',view:{},canvas:{open:false}},options={navigationNarrow:true,compactCanvas:true},responses=[];
  const h=harness({messages:[message('old',0,1000)],controllerOptions:{readingResponses:()=>responses,isVisible:()=>transcriptVisible(state,options)}});
  h.controller.select('alpha');h.settle();const before=h.pane.scrollTop;
  if(cover==='modal')state.view.panel='settings';if(cover==='canvas')state.canvas.open=true;if(cover==='drawer')state.view.navExpanded=true;
  h.settle();
  const row=message('covered',1000,800);row.pane=h.pane;h.rows.push(row);h.pane.scrollHeight=1800;
  responses.push({id:'covered',messageId:'covered',size:20});h.settle();
  assert.equal(h.pane.scrollTop,before,cover);
  state.view={};state.canvas.open=false;h.settle();
  assert.equal(row.getBoundingClientRect().top,16,cover+' closes at first unseen head');
  assert.equal(h.following.current,false);h.controller.dispose();
 }
});
test('closing Canvas with retained focus/settings returns to unseen head and End & follow resumes',()=>{
 for(const flag of ['canvasFocused','settingsCanvas']){
  const state={selectedSessionId:'alpha',view:{},canvas:{open:false}},responses=[];
  const h=harness({messages:[message('old',0,1000)],controllerOptions:{readingResponses:()=>responses,isVisible:()=>transcriptVisible(state)}});
  h.controller.select('alpha');h.settle();
  state.view[flag]=true;state.canvas.open=true;h.controller.update();h.flushFrames();
  const row=message('covered',1000,800);row.pane=h.pane;h.rows.push(row);h.pane.scrollHeight=1800;
  responses.push({id:'covered',messageId:'covered',size:20});h.settle();
  assert.equal(h.pane.scrollTop,700,'actual Canvas cover cannot follow');
  // The owner keeps its saved focus flag, but closing is an existing main
  // layout-effect dependency and must immediately re-evaluate reading.
  state.canvas.open=false;h.controller.update();h.flushFrames();
  assert.equal(row.getBoundingClientRect().top,16,flag+' must not keep a closed Canvas in charge');
  h.controller.reveal();assert.equal(h.pane.scrollTop,1500);assert.equal(h.following.current,true);
  h.pane.scrollHeight=2100;h.settle();assert.equal(h.pane.scrollTop,1800,'End & follow keeps working');
  h.controller.dispose();
 }
});
test('retained closed-Canvas flags do not bypass a hidden document or a separate native modal',()=>{
 for(const cover of ['hidden','modal']){
  const state={selectedSessionId:'alpha',view:{canvasFocused:true,settingsCanvas:true},canvas:{open:false}},responses=[];
  const h=harness({messages:[message('old',0,1000)],controllerOptions:{readingResponses:()=>responses,isVisible:()=>transcriptVisible(state)}});
  let modal=false;h.document.querySelector=selector=>selector==='dialog:modal'&&modal?{}:null;
  h.controller.select('alpha');h.settle();
  if(cover==='hidden')h.document.hidden=true;else modal=true;
  h.settle();
  const row=message('covered',1000,80);row.pane=h.pane;h.rows.push(row);h.pane.scrollHeight=1080;
  responses.push({id:'covered',messageId:'covered',size:20});h.settle();
  assert.equal(h.pane.scrollTop,700,cover+' must not follow behind its own cover');
  for(const callback of h.timers.values())callback();
  const saved=JSON.parse(h.storage.get('amplifier.chat-reading.v1')||'{}').alpha;
  assert.equal(saved?.responses?.covered,undefined,cover+' must not mark the reply seen');
  h.document.hidden=false;modal=false;h.controller.update();h.flushFrames();
  assert.equal(h.pane.scrollTop,780);h.controller.dispose();
 }
});
test('native showModal implicit inertness blocks follow/seen and close schedules restoration',()=>{
 const responses=[],h=harness({messages:[message('old',0,1000)],controllerOptions:{readingResponses:()=>responses}});
 let modal=false;h.document.querySelector=selector=>selector==='dialog:modal'&&modal?{}:null;
 h.controller.select('alpha');h.settle();modal=true;h.document.dispatchEvent(new Event('toggle'));h.settle();
 const row=message('covered',1000,800);row.pane=h.pane;h.rows.push(row);h.pane.scrollHeight=1800;
 responses.push({id:'covered',messageId:'covered',size:20});h.settle();
 assert.equal(h.pane.scrollTop,700);
 modal=false;h.document.dispatchEvent(new Event('close'));h.flushFrames();
 assert.equal(row.getBoundingClientRect().top,16);h.controller.dispose();
});
test('canonical same-preview detail replacement invalidates locally seen body tail',()=>{
 const detail=digest=>({id:'answer',sessionId:'alpha',part:'messages',field:'text',digest,length:100});
 const session={messages:[{role:'user',id:'input'},{role:'assistant',id:'answer',text:'preview',textDetail:detail('first')}]};
 const row=message('answer',1000,80);let complete=true;row.querySelector=()=>complete?{}:null;
 const h=harness({messages:[message('old',0,1000),row],scrollHeight:1080,controllerOptions:{readingResponses:()=>readingResponses(session)}});
 h.controller.select('alpha');h.settle();
 h.document.hidden=true;h.document.dispatchEvent(new Event('visibilitychange'));
 session.messages[1].textDetail=detail('second');complete=false;row.height=800;h.pane.scrollHeight=1800;h.settle();
 h.document.hidden=false;h.document.dispatchEvent(new Event('visibilitychange'));h.settle();
 assert.equal(row.getBoundingClientRect().top,16);assert.equal(h.following.current,false);h.controller.dispose();
});

test('session changes, unready state and disposal clear overflow flags and restore inline styles',()=>{
 const h=harness({inline:{[LEFT_GUTTER]:{value:'7px',priority:'important'},[RIGHT_GUTTER]:{value:'3px'}}});
 h.controller.select('alpha');h.settle();h.scrollTo(300);
 assert.equal(h.pane.dataset.overflowAbove,'true');
 assert.equal(h.pane.dataset.overflowBelow,'true');

 h.controller.select('beta',false);
 assert.equal('overflowAbove' in h.pane.dataset,false,'switch clears the prior top state immediately');
 assert.equal('overflowBelow' in h.pane.dataset,false,'switch clears the prior bottom state immediately');
 h.controller.reveal();
 assert.equal('overflowAbove' in h.pane.dataset,false,'unready reports cannot recreate the top state');
 assert.equal('overflowBelow' in h.pane.dataset,false,'unready reports cannot recreate the bottom state');
 h.controller.select('beta',true);h.settle();h.controller.select('beta',false);
 assert.equal('overflowAbove' in h.pane.dataset,false,'unready clears the same-session state');
 assert.equal('overflowBelow' in h.pane.dataset,false);

 h.controller.select('beta',true);h.settle();h.scrollTo(300);h.controller.dispose();
 assert.equal('overflowAbove' in h.pane.dataset,false,'dispose clears the top state');
 assert.equal('overflowBelow' in h.pane.dataset,false,'dispose clears the bottom state');
 assert.equal(h.pane.style.getPropertyValue(LEFT_GUTTER),'7px');
 assert.equal(h.pane.style.getPropertyPriority(LEFT_GUTTER),'important');
 assert.equal(h.pane.style.getPropertyValue(RIGHT_GUTTER),'3px');
 assert.equal(h.pane.style.getPropertyPriority(RIGHT_GUTTER),'');
 assert.equal(h.pane.style.overflowAnchor,'auto');
});

test('gutter insets are measured from the actual classic scrollbar side',()=>{
 const ltr=harness({offsetWidth:320,clientWidth:305,clientLeft:2,borderLeftWidth:'2px',borderRightWidth:'3px'});
 ltr.controller.select('ltr');ltr.settle();
 assert.equal(ltr.pane.style.getPropertyValue(LEFT_GUTTER),'0px');
 assert.equal(ltr.pane.style.getPropertyValue(RIGHT_GUTTER),'10px');
 ltr.pane.clientWidth=300;ltr.resizeObservers[0].callback();ltr.settle();
 assert.equal(ltr.pane.style.getPropertyValue(RIGHT_GUTTER),'15px','resize remeasures the classic gutter');
 ltr.controller.dispose();

 const rtl=harness({offsetWidth:320,clientWidth:305,clientLeft:12,borderLeftWidth:'2px',borderRightWidth:'3px',direction:'rtl'});
 rtl.controller.select('rtl');rtl.settle();
 assert.equal(rtl.pane.style.getPropertyValue(LEFT_GUTTER),'10px');
 assert.equal(rtl.pane.style.getPropertyValue(RIGHT_GUTTER),'0px');
 rtl.controller.dispose();

 const overlay=harness({offsetWidth:320,clientWidth:315,clientLeft:2,borderLeftWidth:'2px',borderRightWidth:'3px'});
 overlay.controller.select('overlay');overlay.settle();
 assert.equal(overlay.pane.style.getPropertyValue(LEFT_GUTTER),'0px');
 assert.equal(overlay.pane.style.getPropertyValue(RIGHT_GUTTER),'0px');
 overlay.controller.dispose();
});

test('overflow reporting leaves submitted anchors, call following and reading intent unchanged',()=>{
 const row=message('reply',500,80,'input-1'),h=harness({messages:[row]});
 h.controller.select('alpha');h.settle();
 h.controller.submitted('input-1');h.settle();
 assert.equal(h.following.current,true,'submitted replies retain their existing follow intent');
 assert.equal(row.getBoundingClientRect().bottom,16,'submitted reply remains anchored 16px from the pane edge');

 h.controller.setCall('call-1','alpha');h.settle();
 assert.equal(h.following.current,false,'call following retains its existing controller semantics');
 assert.equal(h.pane.scrollTop,700);
 const wheel=new Event('wheel');Object.defineProperty(wheel,'deltaY',{value:-100});h.pane.dispatchEvent(wheel);
 h.scrollTo(300);
 row.contentTop=540;h.controller.update();h.settle();
 assert.equal(h.pane.scrollTop,340,'layout growth restores the same message anchor');
 assert.equal(row.getBoundingClientRect().top,200);
 assert.equal(h.following.current,false,'reading intent does not resume the call');
 h.controller.dispose();
});

test('a temporarily unreachable reading offset survives a pane reflow round trip',()=>{
 const row=message('reading',32,1200),h=harness({messages:[row],scrollHeight:1300});
 h.controller.select('alpha');h.settle();h.scrollTo(0);
 const offset=row.getBoundingClientRect().top;
 // A narrow pane reduces top padding. The old offset would require negative
 // scrollTop, so opening can only reach the boundary; closing can restore it.
 row.contentTop=18;h.controller.update();h.settle();
 assert.equal(h.pane.scrollTop,0);
 assert.equal(row.getBoundingClientRect().top,18);
 h.pane.dispatchEvent(new Event('scroll'));h.flushFrames();
 row.contentTop=32;h.controller.update();h.settle();
 assert.equal(row.getBoundingClientRect().top,offset,'A clamped intermediate layout is not a new reading choice');
 assert.equal(h.pane.scrollTop,0);
 assert.equal(h.following.current,false);
 h.controller.dispose();
});

test('a below-viewport fallback cannot hold an unreachable goal over the newly visible message',()=>{
 const question=message('question',32),answer=message('answer',1600),h=harness({messages:[question,answer],scrollHeight:2000});
 h.controller.select('alpha');h.settle();h.scrollTo(500);
 // Work between messages can fill the whole viewport. The first later message
 // remains a useful ordinary layout fallback, but was never visible here.
 assert.equal(answer.getBoundingClientRect().top,1100);
 answer.contentTop=1000;h.controller.update();h.settle();
 assert.equal(h.pane.scrollTop,0);
 assert.equal(question.getBoundingClientRect().top,32);
 answer.contentTop=1285;h.controller.update();h.settle();
 assert.equal(h.pane.scrollTop,0,'Reopening Work preserves the visible question, not an unreachable offscreen answer offset');
 assert.equal(question.getBoundingClientRect().top,32);
 h.controller.dispose();
});

test('capture-time visible goals survive a smaller viewport while partial tall messages remain eligible',()=>{
 for(const kind of ['viewport','tall']){
  const row=kind==='viewport'?message('reading',700,80):message('reading',100,1200);
  const h=harness({messages:[row],scrollHeight:2000,clientHeight:800});
  h.controller.select('alpha');h.settle();h.scrollTo(kind==='viewport'?0:600);
  const before=row.getBoundingClientRect().top;
  if(kind==='viewport'){h.pane.clientHeight=600;row.contentTop=650}
  else{h.pane.scrollHeight=1300;row.contentTop=900}
  h.controller.update();h.settle();
  if(kind==='viewport'){h.pane.clientHeight=800;row.contentTop=700}
  else{h.pane.scrollHeight=2000;row.contentTop=100}
  h.controller.update();h.settle();
  assert.equal(row.getBoundingClientRect().top,before,kind);
  h.view.dispatchEvent(new Event('pagehide'));
  const saved=JSON.parse(h.storage.get('amplifier.chat-reading.v1')).alpha;
  assert.deepEqual(Object.keys(saved).sort(),['messageId','offset','seenAt','submittedId','top'],'Visibility evidence is not persisted');
  h.controller.dispose();
 }
});

test('saved offscreen fallback restores once without becoming a retained reading goal',()=>{
 const question=message('question',32),answer=message('answer',1000),h=harness({messages:[question,answer],scrollHeight:2000});
 h.controller.select('alpha');h.settle();h.scrollTo(500);
 // Persist an ordinary fallback below the viewport, then revisit after collapse.
 answer.contentTop=1600;h.scrollTo(501);h.controller.select('beta');h.settle();
 answer.contentTop=1000;h.controller.select('alpha');h.settle();
 assert.equal(h.pane.scrollTop,0);
 answer.contentTop=1284;h.controller.update();h.settle();
 assert.equal(h.pane.scrollTop,0,'A saved offscreen fallback cannot take over the newly visible question');
 h.controller.dispose();
});

test('new reading movement supersedes an offset that was clamped by pane reflow',()=>{
 for(const intent of ['wheel','touchmove','keydown','scrollbar']){
  const row=message('reading',32,1200),h=harness({messages:[row],scrollHeight:1300});
  h.controller.select('alpha');h.settle();h.scrollTo(0);
  row.contentTop=18;h.controller.update();h.settle();
  if(intent!=='scrollbar'){
   const event=new Event(intent);
   Object.assign(event,{deltaY:80,key:'PageDown'});
   // The keyboard handler checks whether the target is an editor.
   h.pane.closest=()=>null;h.pane.dispatchEvent(event);
  }
  h.scrollTo(80);const latest=row.getBoundingClientRect().top;
  row.contentTop=32;h.controller.update();h.settle();
  assert.equal(row.getBoundingClientRect().top,latest,intent+': latest reading choice wins over the opener');
  assert.equal(h.pane.scrollTop,94);
  assert.equal(h.following.current,false);
  h.controller.dispose();
 }
});

test('a boundary gesture with no scroll replaces and persists the constrained goal',()=>{
 for(const intent of ['wheel','touchmove','keydown']){
  const row=message('reading',32,1200),h=harness({messages:[row],scrollHeight:1300});
  h.controller.select('alpha');h.settle();h.scrollTo(0);
  row.contentTop=18;h.controller.update();h.settle();
  h.view.dispatchEvent(new Event('pagehide'));
  const saved=()=>JSON.parse(h.storage.get('amplifier.chat-reading.v1')).alpha;
  assert.equal(saved().offset,32,'Persistence keeps the desired offset and actual fallback top');
  assert.equal(saved().top,0);
  const event=new Event(intent);Object.assign(event,{deltaY:-80,key:'Home'});
  h.pane.closest=()=>null;h.pane.dispatchEvent(event);
  h.view.dispatchEvent(new Event('pagehide'));
  assert.equal(saved().offset,18,'New boundary intent is saved even without movement');
  row.contentTop=32;h.controller.update();h.settle();
  assert.equal(row.getBoundingClientRect().top,18);
  h.controller.dispose();
 }
});

test('constrained bottom restoration retains its goal through repeated layout reports',()=>{
 const row=message('reading',500,800),h=harness({messages:[row],scrollHeight:900});
 h.controller.select('alpha');h.settle();h.scrollTo(480);
 row.contentTop=700;h.controller.update();h.settle();
 assert.equal(h.pane.scrollTop,600);
 assert.equal(row.getBoundingClientRect().top,100);
 for(let i=0;i<3;i++){h.pane.dispatchEvent(new Event('scroll'));h.controller.update();h.settle()}
 row.contentTop=500;h.controller.update();h.settle();
 assert.equal(h.pane.scrollTop,480);
 assert.equal(row.getBoundingClientRect().top,20);
 h.controller.dispose();
});

test('horizontal wheel, editor keys and text selection do not replace a vertical reading goal',()=>{
 for(const intent of ['horizontal','zero','editor-key','selection']){
  const row=message('reading',32,1200),h=harness({messages:[row],scrollHeight:1300});
  h.controller.select('alpha');h.settle();h.scrollTo(0);
  row.contentTop=18;h.controller.update();h.settle();
  if(intent==='horizontal'||intent==='zero'){
   const event=new Event('wheel');Object.assign(event,{deltaX:intent==='horizontal'?80:0,deltaY:0});h.pane.dispatchEvent(event);
  }else if(intent==='editor-key'){
   h.pane.closest=()=>({});const event=new Event('keydown');Object.assign(event,{key:'Home'});h.pane.dispatchEvent(event);
  }else{h.pane.dispatchEvent(new Event('pointerdown'));h.document.dispatchEvent(new Event('selectionchange'))}
  row.contentTop=32;h.controller.update();h.settle();
  assert.equal(row.getBoundingClientRect().top,32,intent);
  h.controller.dispose();
 }
});

test('unexplained pre-frame bottom movement remains a newer external reading position',()=>{
 const row=message('reading',500,800),h=harness({messages:[row],scrollHeight:900});
 h.controller.select('alpha');h.settle();h.scrollTo(480);
 row.contentTop=700;h.controller.update();h.settle();
 assert.equal(h.pane.scrollTop,600);
 // The controller did not make this move. A native clamp and a scrollbar/focus
 // move to the same new boundary are indistinguishable here. Keep the existing
 // conservative external-scroll rule rather than overriding newer input.
 h.pane.scrollHeight=800;h.pane.dispatchEvent(new Event('scroll'));
 const latest=row.getBoundingClientRect().top;assert.equal(latest,200);
 h.pane.scrollHeight=900;row.contentTop=500;h.controller.update();h.settle();
 assert.equal(row.getBoundingClientRect().top,latest);
 h.controller.dispose();
});

test('constrained reading restores across chat visits without moving the other chat',()=>{
 const row=message('reading',32,1200),h=harness({messages:[row],scrollHeight:1300});
 h.controller.select('alpha');h.settle();h.scrollTo(0);
 row.contentTop=18;h.controller.update();h.settle();
 h.controller.select('beta');h.settle();
 assert.equal(h.pane.scrollTop,1000,'The other chat keeps its normal initial position');
 row.contentTop=32;h.controller.select('alpha');h.settle();
 assert.equal(row.getBoundingClientRect().top,32);
 assert.equal(h.pane.scrollTop,0);
 h.controller.dispose();
});

test('a hidden constrained anchor is not resurrected on a later layout',()=>{
 const row=message('reading',32,1200),h=harness({messages:[row],scrollHeight:1300});
 h.controller.select('alpha');h.settle();h.scrollTo(0);
 row.contentTop=18;h.controller.update();h.settle();
 row.closest=()=>({});h.controller.update();h.settle();
 row.closest=()=>null;row.contentTop=32;h.controller.update();h.settle();
 assert.equal(h.pane.scrollTop,0,'The missing anchor leaves only the actual fallback position');
 h.scrollTo(60);const latest=row.getBoundingClientRect().top;
 row.contentTop=18;h.controller.update();h.settle();
 assert.equal(row.getBoundingClientRect().top,latest);
 h.controller.dispose();
});

test('explicit latest, jump, submission and call supersede constrained reading',()=>{
 for(const intent of ['latest','jump','submitted','call']){
  const row=message('reading',32,1200,'input'),h=harness({messages:[row],scrollHeight:1600});
  let focusCount=0;row.focus=()=>focusCount++;
  h.controller.select('alpha');h.settle();h.scrollTo(0);
  row.contentTop=18;h.controller.update();h.settle();
  if(intent==='latest')h.controller.reveal();
  if(intent==='jump')h.controller.jump('reading');
  if(intent==='submitted')h.controller.submitted('input');
  if(intent==='call')h.controller.setCall('call','alpha');
  h.settle();row.contentTop=32;h.controller.update();h.settle();
  if(intent==='jump'){assert.equal(row.getBoundingClientRect().top,16);assert.equal(focusCount,1)}
  else if(intent==='submitted')assert.equal(row.getBoundingClientRect().bottom,16);
  else if(intent==='call')assert.equal(h.pane.scrollTop,1300);
  else assert.equal(h.pane.scrollTop,1300,'Latest remains at its nearest reachable offset, not the old top anchor');
  h.controller.dispose();
 }
});

test('mounted inactive, external and disconnected iframe hosts do not suppress fades',()=>{
 const h=harness(),wrapper=append(h.pane,element('article')),iframe=append(wrapper,element('iframe'));
 h.controller.select('alpha');h.settle();h.flushFrames();
 assert.equal('transcriptIframeFocus' in h.pane.dataset,false,'mounting a preview alone is not focus');
 h.document.activeElement=element('iframe');h.view.dispatchEvent(new Event('blur'));h.flushFrames();
 assert.equal('transcriptIframeFocus' in h.pane.dataset,false,'an external active iframe is not inside the transcript');
 h.document.activeElement=iframe;h.pane.isConnected=false;h.view.dispatchEvent(new Event('focus'));h.flushFrames();
 assert.equal('transcriptIframeFocus' in h.pane.dataset,false,'a detached pane cannot publish active focus');
 h.pane.isConnected=true;h.view.dispatchEvent(new Event('focus'));h.flushFrames();
 assert.equal(h.pane.dataset.transcriptIframeFocus,'true','a connected nested iframe is observed through explicit child links');
 h.controller.dispose();
});

test('window blur and document focusout read the host activeElement after event dispatch',()=>{
 for(const [targetName,eventName] of [['view','blur'],['document','focusout']]){
  const h=harness(),iframe=append(h.pane,element('iframe'));
  h.document.hasFocus=()=>assert.fail('document.hasFocus is not evidence of an active iframe');
  h.controller.select('alpha');h.settle();h.flushFrames();
  assert.equal(iframe.matches(':focus'),false,'reproduce the native CSS focus mismatch');
  h[targetName].dispatchEvent(new Event(eventName));
  assert.equal('transcriptIframeFocus' in h.pane.dataset,false,'event handlers only invalidate');
  h.document.activeElement=iframe;
  h.flushFrames();
  assert.equal(h.pane.dataset.transcriptIframeFocus,'true',`${eventName} observes the later host activeElement without inner access`);
  h.controller.dispose();
 }
});

test('focus bursts coalesce one frame, cache unchanged state and clear for composer/native controls',()=>{
 const h=harness(),iframe=append(h.pane,element('iframe')),button=append(h.pane,element('button'));
 h.controller.select('alpha');h.settle();h.flushFrames();
 const before=h.effects.frameRequests;
 for(let i=0;i<3;i++){
  h.document.dispatchEvent(new Event('focusout'));h.document.dispatchEvent(new Event('focusin'));
  h.view.dispatchEvent(new Event('blur'));h.view.dispatchEvent(new Event('focus'));
 }
 assert.equal(h.frames.size,1,'focus events do not queue a scroll frame');
 assert.equal(h.effects.frameRequests,before+1,'one focus-only frame handles the burst');
 h.document.activeElement=iframe;h.flushFrames();
 assert.equal(h.pane.dataset.transcriptIframeFocus,'true');
 const writes=h.datasetWrites.length;
 h.view.dispatchEvent(new Event('focus'));h.flushFrames();
 assert.equal(h.datasetWrites.length,writes,'unchanged focus does not rewrite the cached attribute');
 for(const control of [button,element('textarea')]){
  h.document.activeElement=control;h.document.dispatchEvent(new Event('focusin'));h.flushFrames();
  assert.equal('transcriptIframeFocus' in h.pane.dataset,false,'native transcript or composer focus removes the host iframe flag');
  h.document.activeElement=iframe;h.view.dispatchEvent(new Event('blur'));h.flushFrames();
  assert.equal(h.pane.dataset.transcriptIframeFocus,'true');
 }
 h.document.activeElement=null;h.view.dispatchEvent(new Event('blur'));h.flushFrames();
 assert.equal('transcriptIframeFocus' in h.pane.dataset,false,'blur does not invent iframe focus');
 h.controller.dispose();
});

test('ready selection observes current focus while switch and unready cancel stale observations immediately',()=>{
 const h=harness(),iframe=append(h.pane,element('iframe'));
 h.document.activeElement=iframe;h.view.dispatchEvent(new Event('blur'));
 assert.equal(h.frames.size,0,'an unready controller does not queue observations');
 h.controller.select('alpha');h.settle();
 assert.equal('transcriptIframeFocus' in h.pane.dataset,false,'initial ready selection observes asynchronously');
 h.flushFrames();assert.equal(h.pane.dataset.transcriptIframeFocus,'true');

 h.document.dispatchEvent(new Event('focusout'));
 const [oldFocusFrame]=h.frames.keys();
 h.controller.select('beta');
 assert.equal('transcriptIframeFocus' in h.pane.dataset,false,'a ready chat switch clears the old flag synchronously');
 assert.equal(h.frames.has(oldFocusFrame),false,'switch cancels the prior focus callback');
 h.document.activeElement=element('button');h.settle();h.flushFrames();
 assert.equal('transcriptIframeFocus' in h.pane.dataset,false,'the new observation reads current host focus');

 h.document.activeElement=iframe;h.view.dispatchEvent(new Event('blur'));h.flushFrames();
 assert.equal(h.pane.dataset.transcriptIframeFocus,'true');
 h.view.dispatchEvent(new Event('focus'));
 const [pendingFocusFrame]=h.frames.keys();
 h.controller.select('beta',false);
 assert.equal('transcriptIframeFocus' in h.pane.dataset,false,'same-session unready state clears immediately');
 assert.equal(h.frames.has(pendingFocusFrame),false,'unready cancels the pending focus callback');
 h.settle();h.flushFrames();
 h.document.dispatchEvent(new Event('focusin'));h.view.dispatchEvent(new Event('blur'));
 assert.equal(h.frames.size,0,'focus events cannot recreate unready work');
 h.controller.select('beta',true);h.settle();h.flushFrames();
 assert.equal(h.pane.dataset.transcriptIframeFocus,'true','ready selection observes native focus without a new focus event');
 h.controller.dispose();
});

test('the existing mutation observer rechecks removed and replacement iframe hosts',()=>{
 const h=harness(),wrapper=append(h.pane,element('article')),original=append(wrapper,element('iframe'));
 h.document.activeElement=original;h.controller.select('alpha');h.settle();h.flushFrames();
 assert.equal(h.pane.dataset.transcriptIframeFocus,'true');
 remove(original);h.mutationObservers[0].callback();h.settle();h.flushFrames();
 assert.equal('transcriptIframeFocus' in h.pane.dataset,false,'even a stale activeElement must still be contained');
 const replacement=append(wrapper,element('iframe'));
 h.mutationObservers[0].callback();h.settle();h.flushFrames();
 assert.equal('transcriptIframeFocus' in h.pane.dataset,false,'replacement presence does not imply focus');
 h.document.activeElement=replacement;h.mutationObservers[0].callback();h.settle();h.flushFrames();
 assert.equal(h.pane.dataset.transcriptIframeFocus,'true','mutations also observe the actual replacement focus');
 assert.equal(h.mutationObservers.length,1,'focus reuses the existing mutation observer');
 assert.equal(h.resizeObservers.length,1,'focus adds no resize observer');
 h.controller.dispose();
});

test('disposal cancels focus work, removes all listeners and prevents flag resurrection',()=>{
 const h=harness(),iframe=append(h.pane,element('iframe'));
 h.document.activeElement=iframe;h.controller.select('alpha');h.settle();h.flushFrames();
 assert.equal(h.pane.dataset.transcriptIframeFocus,'true');
 h.document.dispatchEvent(new Event('focusout'));
 const [lateCallback]=h.frames.values();
 h.controller.dispose();
 assert.equal('transcriptIframeFocus' in h.pane.dataset,false);
 assert.equal(h.frames.size,0,'both scroll and focus callbacks are canceled');
 assert.equal(h.timers.size,0);
 assert.equal(h.document.listenerCount(),0);assert.equal(h.view.listenerCount(),0);assert.equal(h.pane.listenerCount(),0);
 assert.equal(h.resizeObservers[0].disconnected,true);assert.equal(h.mutationObservers[0].disconnected,true);
 lateCallback();
 h.document.dispatchEvent(new Event('focusin'));h.document.dispatchEvent(new Event('focusout'));
 h.view.dispatchEvent(new Event('focus'));h.view.dispatchEvent(new Event('blur'));
 h.controller.select('beta');h.flushFrames();
 assert.equal(h.frames.size,0,'disposed ready selection and focus events cannot queue new work');
 assert.equal('transcriptIframeFocus' in h.pane.dataset,false,'a late callback cannot resurrect the flag');
});

test('focus-only observations leave submitted anchors, call following and reading persistence untouched',()=>{
 for(const intent of ['submitted','call','reading']){
  const row=message('reply',500,80,'input-1'),h=harness({messages:[row]});
  const iframe=append(row,element('iframe'));
  h.controller.select('alpha');h.settle();h.flushFrames();
  if(intent==='submitted')h.controller.submitted('input-1');
  if(intent==='call')h.controller.setCall('call-1','alpha');
  h.settle();h.flushFrames();
  if(intent==='reading')h.scrollTo(300);
  // A pending geometry change makes accidental anchor capture/restore detectable.
  row.contentTop+=40;h.pane.scrollHeight+=40;
  const state=()=>({
   top:h.pane.scrollTop,anchorOffset:row.contentTop-h.pane.scrollTop,following:h.following.current,
   away:[...h.away],storage:[...h.storage],timers:[...h.timers],
   overflowAbove:h.pane.dataset.overflowAbove,overflowBelow:h.pane.dataset.overflowBelow,
   effects:{...h.effects,frameRequests:0},
  });
  const before=state();
  h.view.dispatchEvent(new Event('blur'));h.document.activeElement=iframe;h.flushFrames();
  assert.equal(h.pane.dataset.transcriptIframeFocus,'true');
  assert.deepEqual(state(),before,`${intent}: focus does not read/write geometry, report Away, capture anchors, save or reschedule timers`);
  h.document.dispatchEvent(new Event('focusout'));h.document.activeElement=element('textarea');h.flushFrames();
  assert.equal('transcriptIframeFocus' in h.pane.dataset,false);
  assert.deepEqual(state(),before,`${intent}: clearing focus also leaves the scroll owner untouched`);
  h.controller.update();h.settle();
  if(intent==='submitted'){
   assert.equal(h.following.current,true);assert.equal(row.getBoundingClientRect().bottom,16,'submitted anchor intent survives focus');
  }else if(intent==='call')assert.equal(h.pane.scrollTop,740,'owned call still follows the new bottom');
  else assert.equal(h.pane.scrollTop,340,'scrollback restores the original captured anchor, not the pending geometry');
  h.controller.dispose();
 }
});

test('shared mask uses bounded fades, modality-aware focus suppression and an additive measured gutter',()=>{
 assert.notEqual(maskStart,-1,'shared transcript mask block exists');
 assert.notEqual(maskEnd,-1,'mask block ends before navigator styling');
 assert.match(maskCss,/--a-transcript-fade-top,\s*18px/);
 assert.match(maskCss,/--a-transcript-fade-bottom,\s*24px/);
 assert.match(maskCss,/min\(clamp\(0px,\s*var\(--a-transcript-fade-top,\s*18px\),\s*48px\),\s*50%\)/);
 assert.match(maskCss,/min\(clamp\(0px,\s*var\(--a-transcript-fade-bottom,\s*24px\),\s*48px\),\s*50%\)/);
 assert.match(maskCss,/data-overflow-above=true\]\[data-overflow-below=true/);
 assert.match(maskCss,/data-overflow-above=true\]:not\(\[data-overflow-below=true\]\)\{\s*--_a-transcript-edge-mask:linear-gradient\(to bottom,\s*transparent 0,\s*black var\(--_a-transcript-fade-top\),\s*black 100%\)/);
 assert.match(maskCss,/@media\(forced-colors:active\)/);
 const normalFocusStart=maskCss.indexOf('/* Keep text readable for keyboard-visible controls');
 const forcedColorsStart=maskCss.indexOf('@media(forced-colors:active)',normalFocusStart);
 const selectors=section=>section.match(/^[ \t]*#amp-one \.a-messages\[data-overflow-(?:above|below)=true\].*$/gm)?.map(row=>row.trim())||[];
 const normalFocusSelectors=selectors(maskCss.slice(normalFocusStart,forcedColorsStart));
 const forcedFocusSelectors=selectors(maskCss.slice(forcedColorsStart));
 assert.equal(normalFocusSelectors.length,2,'Both overflow edges use a focus guard');
 assert.ok(normalFocusSelectors.every(selector=>selector.includes(':not([data-transcript-iframe-focus=true])')),
  'Only an actually active transcript iframe host suppresses the shared mask');
 assert.ok(normalFocusSelectors.every(selector=>/:not\(:focus-visible\):not\(:has\(:focus-visible,\s*input:focus,\s*textarea:focus,\s*select:focus,\s*\[contenteditable\]:focus,\s*iframe:focus\)\)/.test(selector)),
  'Keyboard-visible descendants and active editors keep the transcript unmasked');
 assert.deepEqual(forcedFocusSelectors,normalFocusSelectors,'Forced-colors suppression matches the mask selector specificity');
 assert.doesNotMatch(maskCss,/:focus-within/,'Non-visible container focus alone does not suppress both fades');
 assert.match(maskCss,/mask-composite:add!important/);
 assert.match(maskCss,/linear-gradient\(to right,\s*black 0,\s*black var\(--_a-transcript-gutter-left,0px\)/);
 assert.match(maskCss,/Overlay scrollbars expose no layout gutter/);
 assert.doesNotMatch(maskCss,/animation|transition/i);
 assert.doesNotMatch(maskCss,/\.a-(?:conversation|conversation-rail|composer|history-window-controls)/);
});
test('jump waits for the exact grouped message to become visible before focusing it',async()=>{
 const a=message('visible',0),b=message('requested',460),requests=[];
 let hidden=true,focused=false;
 b.closest=selector=>selector==='[hidden]'&&hidden?{}:null;
 b.focus=()=>{assert.equal(hidden,false);focused=true};
 const h=harness({messages:[a,b],loadAnchor:async(sessionId,id)=>{requests.push([sessionId,id]);return true}});
 h.controller.select('alpha');h.settle();
 h.controller.jump('requested');h.settle();
 await new Promise(resolve=>setImmediate(resolve));
 h.settle();
 assert.deepEqual(requests,[['alpha','requested']]);
 assert.equal(focused,false);
 hidden=false;h.mutationObservers[0].callback();h.settle();
 assert.equal(focused,true);assert.equal(h.pane.scrollTop,444);
 h.controller.dispose();
});

// React commits a work-status change and settles in one step. The boundary
// reports a pending move before the commit changes the DOM; the settle follows.
const commitWithBoundary=(h,change=()=>{})=>{h.controller.classifyExternalMove();change();h.settle()};
const settleStates={
 'reply anchor':h=>{h.controller.submitted('input-1');h.settle()},
 'end and follow':h=>{h.controller.reveal()},
 'reading':h=>{h.scrollTo(1500);h.settle()},
};
const settleHarness=state=>{
 const source=message('source',200,300),reply=message('reply',2500,80,'input-1'),h=harness({messages:[source,reply],scrollHeight:3000,clientHeight:700});
 h.controller.select('alpha');h.settle();settleStates[state](h);
 // A work notice of 40px appears above the transcript in the commit.
 const notice=()=>{source.contentTop+=40;reply.contentTop+=40;h.pane.scrollHeight+=40};
 return {h,source,reply,notice};
};

test('a settle keeps a move the reader made just before its commit, in every reading state',()=>{
 for(const state of Object.keys(settleStates)){
  const {h,source,notice}=settleHarness(state),before=h.pane.scrollTop;
  assert.equal(before,state==='reading'?1500:2300,state);
  h.pane.scrollTop=100; // Scrollbar, focus or scripted move. Its native event has not arrived.
  commitWithBoundary(h,notice);
  assert.equal(h.pane.scrollTop,140,`${state}: the notice is compensated from where the reader went`);
  assert.equal(source.getBoundingClientRect().top,100,`${state}: the text the reader chose stays in place`);
  assert.equal(h.following.current,false,state);
  h.pane.dispatchEvent(new Event('scroll'));h.settle();
  assert.equal(h.pane.scrollTop,140,`${state}: the late native event changes nothing`);
  h.controller.dispose();

  // The same commit without the boundary: the settle takes the move for layout.
  const control=settleHarness(state);
  control.h.pane.scrollTop=100;control.notice();control.h.settle();
  assert.equal(control.h.pane.scrollTop,before+40,`${state}: without the boundary the move is undone`);
  control.h.controller.dispose();

  // Native event first, as in a frame: unchanged behavior.
  const framed=settleHarness(state);
  framed.h.scrollTo(100);commitWithBoundary(framed.h,framed.notice);
  assert.equal(framed.h.pane.scrollTop,140,`${state}: event first`);
  framed.h.controller.dispose();
 }
});

test('the commit boundary leaves layout compensation, anchors and follow intent alone',()=>{
 // Reading: a clamp caused by the commit itself is not a reading choice.
 const row=message('reading',0,1300),reading=harness({messages:[row],scrollHeight:1300});
 reading.controller.select('alpha');reading.settle();reading.scrollTo(900);
 commitWithBoundary(reading,()=>{reading.pane.scrollHeight=1100});
 assert.equal(reading.pane.scrollTop,800);
 reading.pane.dispatchEvent(new Event('scroll'));
 commitWithBoundary(reading,()=>{reading.pane.scrollHeight=1300});
 assert.equal(reading.pane.scrollTop,900,'The clamped commit was not taken for a move');
 assert.equal(reading.following.current,false);
 reading.controller.dispose();

 // End & follow, reply anchor and call: an earlier clamp whose native event is
 // still pending, then growth in the commit. Before the commit the pane is
 // still at its bottom, so the clamp is recognized and nothing is paused.
 for(const state of ['end and follow','reply anchor','call']){
  const {h,reply}=settleHarness(state==='call'?'end and follow':state);
  if(state==='call'){h.controller.setCall('call-1','alpha');h.settle()}
  const following=h.following.current;
  h.pane.clientHeight=800; // The composer shrank: the browser clamps 2300 to 2200.
  assert.equal(h.pane.scrollTop,2200);
  commitWithBoundary(h,()=>{h.pane.scrollHeight=3400});
  assert.equal(h.pane.scrollTop,state==='reply anchor'?reply.contentTop+reply.height-16:2600,`${state}: still anchored after the commit grew the transcript`);
  assert.equal(h.following.current,following,`${state}: follow intent is unchanged`);
  h.pane.dispatchEvent(new Event('scroll'));h.settle();
  assert.equal(h.pane.scrollTop,state==='reply anchor'?reply.contentTop+reply.height-16:2600,state);
  h.controller.dispose();
 }

 // Explicit End & follow after a classified move follows again.
 const explicit=settleHarness('reply anchor');
 explicit.h.pane.scrollTop=100;commitWithBoundary(explicit.h,explicit.notice);
 assert.equal(explicit.h.following.current,false);
 explicit.h.controller.reveal();
 commitWithBoundary(explicit.h,()=>{explicit.h.pane.scrollHeight+=500});
 assert.equal(explicit.h.pane.scrollTop,explicit.h.pane.scrollHeight-explicit.h.pane.clientHeight);
 assert.equal(explicit.h.following.current,true);
 explicit.h.controller.dispose();

 // Downward intent near the end resumes following, as it does on the native event.
 const resume=readingHarness();resume.scrollTo(500);
 const wheel=new Event('wheel');Object.defineProperty(wheel,'deltaY',{value:100});resume.pane.dispatchEvent(wheel);
 resume.pane.scrollTop=690;
 commitWithBoundary(resume,()=>{resume.pane.scrollHeight=1200});
 assert.equal(resume.following.current,true);
 assert.equal(resume.pane.scrollTop,900);
 resume.controller.dispose();
});

test('main settles a work-status change behind the boundary that reads the same status',async()=>{
 const main=await readFile(new URL('../src/main.jsx',import.meta.url),'utf8');
 assert.ok(main.includes('<ReadingSettleBoundary scroll={chatScroll} sessionId={session?.id} status={session?.workProjection?.status}/>'));
 assert.ok(main.includes('useLayoutEffect(()=>{chatScroll.current?.settleLayout()},[session?.workProjection?.status,session?.id,shell.ready]);'));
});

test('scroll-to-bottom and overflow fades still report while responseAnchor or restore waits on loadAnchor',async()=>{
 // Case 1: returning to a chat with a folded/missing unseen response head.
 let finish;
 const responses=[];
 const h=harness({messages:[message('old',0,1800)],scrollHeight:1800,clientHeight:300,
  controllerOptions:{readingResponses:()=>responses,loadAnchor:()=>new Promise(resolve=>{finish=resolve})}});
 h.controller.select('alpha');h.settle();
 h.scrollTo(400);
 // Switch away while in follow mode with a known seen baseline, then return with an unmounted response head.
 h.controller.reveal();
 h.controller.select('beta',false);
 responses.push({id:'turn-2',messageId:'folded-interim',tailMessageId:'final-2',size:400});
 h.pane.scrollTop=400; // Reused .a-messages pane sits far above the 1500 max scrollTop.
 h.controller.select('alpha');h.settle();await Promise.resolve();
 assert.equal(h.away.at(-1),true,'jump-to-bottom must show immediately while waiting on responseAnchor load');
 assert.equal(h.pane.dataset.overflowAbove,'true');
 assert.equal(h.pane.dataset.overflowBelow,'true');
 // Even if loadAnchor resolves true and the folded message never mounts, the commit timeout releases the wedge.
 finish(true);await new Promise(resolve=>setImmediate(resolve));h.settle();
 assert.equal(h.away.at(-1),true,'jump-to-bottom stays visible while waiting for DOM commit');
 assert.equal(h.timers.size>0,true,'bounded commit-wait timer is armed');
 for(const [id,callback] of [...h.timers]){h.timers.delete(id);callback()}
 h.flushFrames();
 // After fallback, snapshot is restored and flush() is no longer wedged.
 assert.equal(h.pane.dataset.overflowBelow!==undefined,true);
 h.controller.dispose();

 // Case 2: manual restore waiting on loadAnchor still reports overflow and scrollbar movement.
 let finishRestore;
 const r=harness({messages:[message('tail',0,1800)],scrollHeight:1800,clientHeight:300,
  controllerOptions:{loadAnchor:()=>new Promise(resolve=>{finishRestore=resolve})}});
 r.controller.select('alpha');r.settle();r.scrollTo(300);r.controller.select('beta',false);
 r.rows[0].dataset.messageId='different';r.pane.scrollTop=300;
 r.controller.select('alpha');r.settle();await Promise.resolve();
 assert.equal(r.away.at(-1),true,'jump-to-bottom must show while manual restore awaits loadAnchor');
 assert.equal(r.pane.dataset.overflowAbove,'true');
 assert.equal(r.pane.dataset.overflowBelow,'true');
 // Scrollbar drag to bottom while restore is pending updates away immediately.
 r.pane.scrollTop=1500;r.pane.dispatchEvent(new Event('scroll'));
 assert.equal(r.away.at(-1),false,'scrollbar move to bottom clears away even while restore is pending');
 finishRestore(false);await new Promise(resolve=>setImmediate(resolve));
 r.controller.dispose();
});
