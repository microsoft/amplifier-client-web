import test from 'node:test';
import assert from 'node:assert/strict';
import {composerHeightBudget,composerOverflow,resizeComposer,observeComposerLayout} from '../src/composer.js';

test('panel budget includes every composer row and normally leaves three quarters for reading',()=>{
 const budget=composerHeightBudget({panelHeight:1000,chromeHeight:64,outsideHeight:18,lineHeight:24,editorInsets:20});
 assert.equal(budget.formMaxHeight,232);
 assert.equal(budget.editorMaxHeight,168);
 assert.equal(budget.editorMinHeight,92);
 assert.equal(budget.minimumLines,3);
});

test('empty chats fit setup controls and writing capacity instead of reserving blank reading space',()=>{
 for(const panelHeight of [540,684]){
  const budget=composerHeightBudget({panelHeight,chromeHeight:180,outsideHeight:18,hasTranscript:false});
  assert.ok(budget.formMaxHeight>=180+92);
  assert.equal(budget.chromeScroll,false);
  assert.ok(budget.formMaxHeight+18<=panelHeight);
 }
 const keyboard=composerHeightBudget({panelHeight:200,chromeHeight:180,outsideHeight:18,hasTranscript:false});
 assert.ok(keyboard.formMaxHeight+18<=200,'A short visual viewport still bounds the whole form');
 assert.equal(keyboard.chromeScroll,true,'Oversized chrome stays scrollable');
});

test('three useful lines can use a third, but attachment chrome cannot consume the panel',()=>{
 const ordinary=composerHeightBudget({panelHeight:650,chromeHeight:64,outsideHeight:18,lineHeight:24,editorInsets:20});
 assert.equal(ordinary.formMaxHeight,156);
 assert.equal(ordinary.editorMaxHeight,92);
 const attachments=composerHeightBudget({panelHeight:650,chromeHeight:240,outsideHeight:18,lineHeight:24,editorInsets:20});
 assert.ok(attachments.formMaxHeight+18<=650/3);
 assert.equal(attachments.editorMinHeight,92);
 assert.equal(attachments.editorMaxHeight,92,'Chrome scrolls rather than crushing the editor');
 assert.equal(attachments.chromeScroll,true);
});

test('fractional line heights round the required minimum up, never the hard panel ceiling',()=>{
 const budget=composerHeightBudget({panelHeight:400,outsideHeight:18,lineHeight:34.5,editorInsets:20,chromeHeight:108});
 assert.equal(budget.minimumLines,3);
 assert.equal(budget.formMaxHeight,124);
 assert.equal(budget.editorMinHeight,124);
 assert.ok(budget.formMaxHeight<=182);
 const tight=composerHeightBudget({panelHeight:282.5,outsideHeight:18,lineHeight:34.5,editorInsets:20,chromeHeight:108});
 assert.equal(tight.minimumLines,2,'Three lines do not fit a floored 123px hard ceiling');
 assert.ok(tight.formMaxHeight<=123);
});

test('split, keyboard and large-font budgets protect half the usable panel',()=>{
 for(const panelHeight of [1000,650,400,300,180,90]){
  for(const lineHeight of [24,36,48]){
   for(const reservedHeight of [0,40,120]){
    const budget=composerHeightBudget({panelHeight,reservedHeight,chromeHeight:130,outsideHeight:18,lineHeight,editorInsets:20});
    if(budget.readingSpacePossible)assert.ok(budget.formMaxHeight+18<=Math.max(18,panelHeight/2-reservedHeight));
    assert.ok(budget.editorMinHeight<=budget.formMaxHeight);
    assert.ok(budget.editorMaxHeight>=budget.editorMinHeight);
    if(budget.formMaxHeight>=lineHeight*3+20)assert.equal(budget.minimumLines,3);
    else if(budget.formMaxHeight>=lineHeight*2+20)assert.equal(budget.minimumLines,2);
    else assert.ok(budget.minimumLines<2,'Pathologically short space is reported, not hidden by a forced min-height');
   }
  }
 }
});

test('non-editor siblings and wrapper chrome count even when they exceed half the panel',()=>{
 const budget=composerHeightBudget({panelHeight:300,reservedHeight:180,chromeHeight:60,outsideHeight:18,lineHeight:24,editorInsets:20});
 assert.equal(budget.formMaxHeight,44,'An emergency scrollport retains reachable controls');
 assert.equal(budget.editorMinHeight,44);
 assert.equal(budget.minimumLines,1);
 assert.equal(budget.readingSpacePossible,false);
});

test('notices near the half-panel boundary never collapse the control scrollport to one or zero pixels',()=>{
 for(const reservedHeight of [88,89,120,131,132,133,180]){
  const budget=composerHeightBudget({panelHeight:300,reservedHeight,outsideHeight:18,chromeHeight:60});
  assert.ok(budget.formMaxHeight>=44);
  assert.equal(budget.readingSpacePossible,reservedHeight<=88);
 }
});

test('overflow cues have a one-pixel tolerance and track each edge independently',()=>{
 assert.deepEqual(composerOverflow({scrollTop:0,scrollHeight:80,clientHeight:80}),{above:false,below:false});
 assert.deepEqual(composerOverflow({scrollTop:0,scrollHeight:200,clientHeight:80}),{above:false,below:true});
 assert.deepEqual(composerOverflow({scrollTop:40,scrollHeight:200,clientHeight:80}),{above:true,below:true});
 assert.deepEqual(composerOverflow({scrollTop:120,scrollHeight:200,clientHeight:80}),{above:true,below:false});
 assert.deepEqual(composerOverflow({scrollTop:-2,scrollHeight:80.5,clientHeight:80}),{above:false,below:false});
});

// Deterministic geometry adapter, not DOM/browser rendering evidence.
function layout({panelHeight=650,chrome=108,reserved=0,wrapper=0}={}){
 const style=()=>Object.assign(Object.create(null),{
  getPropertyValue(key){return this[key]||'';},setProperty(key,value){this[key]=value;},removeProperty(key){delete this[key];},
 });
 const box=(height,top=0)=>({height,top,bottom:top+height,left:0,right:390,width:390});
 const node=()=>Object.assign(new EventTarget(),{
  style:style(),dataset:{},computed:{lineHeight:'24px',fontSize:'16px',paddingTop:'0',paddingBottom:'0',position:'static'},
  children:[],parentElement:null,scrollTop:0,getClientRects:()=>[{}],contains(other){return this===other||this.children.some(child=>child.contains(other));},
 });
 const conversation=node(),form=node(),element=node(),messages=node(),host=node(),other=node(),messageRow=wrapper?node():messages;
 const viewport=Object.assign(new EventTarget(),{height:1200,offsetTop:0});
 const observed=[],mutations=[],frames=new Map();let frameId=0;
 class Observer{
  constructor(callback){this.callback=callback;this.targets=new Map();this.disconnected=false;}
  observe(target,options){this.targets.set(target,options);}
  unobserve(target){this.targets.delete(target);}
  disconnect(){this.targets.clear();this.disconnected=true;}
 }
 const win=Object.assign(new EventTarget(),{
  visualViewport:viewport,innerHeight:1200,getComputedStyle:node=>node.computed,
  ResizeObserver:class extends Observer{constructor(callback){super(callback);observed.push(this);}},
  MutationObserver:class extends Observer{constructor(callback){super(callback);mutations.push(this);}},
  requestAnimationFrame:callback=>{frames.set(++frameId,callback);return frameId;},
  cancelAnimationFrame:id=>frames.delete(id),
 });
 const doc={defaultView:win,fonts:new EventTarget()},app=node();conversation.parentElement=app;
 const editorHeight=()=>Math.max(parseFloat(element.style.minHeight)||0,Math.min(parseFloat(element.style.maxHeight)||Infinity,500));
 const formHeight=()=>Math.min(editorHeight()+chrome,parseFloat(form.style.maxHeight)||Infinity);
 const height=()=>Math.min(panelHeight,parseFloat(conversation.style.getPropertyValue('--a-composer-visible-panel-height'))||Infinity);
 conversation.getBoundingClientRect=()=>box(height());
 form.getBoundingClientRect=()=>box(formHeight(),height()-18-formHeight());
 element.getBoundingClientRect=()=>box(editorHeight(),form.getBoundingClientRect().top);
 messages.getBoundingClientRect=()=>box(Math.max(0,height()-formHeight()-18-reserved-wrapper));
 if(wrapper)messageRow.getBoundingClientRect=()=>box(messages.getBoundingClientRect().height+wrapper);
 other.getBoundingClientRect=()=>box(reserved);
 form.computed.marginBottom='18px';
 element.computed.paddingTop='10px';element.computed.paddingBottom='10px';
 element.hasAttribute=name=>name==='contenteditable';element.ownerDocument=doc;
 element.closest=selector=>({'.a-conversation':conversation,'.a-composer':form,'.a-markdown-composer-host':host}[selector]);
 conversation.querySelector=()=>messages;form.querySelectorAll=()=>[host,element];
 conversation.children=[messageRow,other,form];form.children=[host];host.children=[element];
 messageRow.parentElement=conversation;messages.parentElement=wrapper?messageRow:conversation;form.parentElement=conversation;
 Object.defineProperties(element,{clientHeight:{get:editorHeight},scrollHeight:{get:()=>600}});
 const flush=()=>{const pending=[...frames.values()];frames.clear();pending.forEach(callback=>callback());};
 return {element,conversation,form,win,viewport,observed,mutations,frames,app,flush};
}

test('measured whole-form budget is stable with a transcript wrapper and nested chrome',()=>{
 const f=layout({panelHeight:650,chrome:176,reserved:40,wrapper:12});
 resizeComposer(f.element);
 const first={max:f.form.style.maxHeight,min:f.element.style.minHeight,editorMax:f.element.style.maxHeight};
 assert.equal(first.max,'198px');assert.equal(first.min,'44px');assert.equal(first.editorMax,'92px');
 for(let repeat=0;repeat<4;repeat++)resizeComposer(f.element);
 assert.deepEqual({max:f.form.style.maxHeight,min:f.element.style.minHeight,editorMax:f.element.style.maxHeight},first,'No squeezed-messages feedback ratchet');
 assert.equal(f.form.dataset.chromeScroll,'true');
});

test('natural short-draft minimum is one line while three-line capacity and explicit height survive',()=>{
 const f=layout({panelHeight:1000,chrome:64});
 f.element.style.height='140px';
 resizeComposer(f.element);
 assert.equal(f.element.style.minHeight,'44px','Do not force three empty editing lines');
 assert.equal(f.element.style.maxHeight,'168px','Long drafts retain the protected writing capacity');
 assert.equal(f.element.style.height,'140px','Do not reset an explicit editor height');
 assert.equal(f.form.dataset.minimumLines,'3','The budget still accommodates three lines when needed');
});

test('visual viewport caps only the local panel and restores after keyboard dismissal',()=>{
 const f=layout({panelHeight:1000});
 resizeComposer(f.element);assert.equal(f.form.style.maxHeight,'232px');
 f.viewport.height=300;resizeComposer(f.element);
 assert.equal(f.conversation.style.getPropertyValue('--a-composer-visible-panel-height'),'300px');
 assert.equal(f.form.style.maxHeight,'92px');assert.equal(f.form.dataset.minimumLines,'3');
 f.viewport.height=1200;resizeComposer(f.element);assert.equal(f.form.style.maxHeight,'232px');
});

test('observer schedules inherited type and nested chrome changes, edges, then releases all observers',()=>{
 const f=layout();const dispose=observeComposerLayout(f.element);
 assert.equal(f.observed.length,1);assert.equal(f.mutations.length,2);
 assert.ok(f.mutations[1].targets.has(f.app),'Inherited appearance tokens are observed outside our own inline bounds');
 f.flush();
 f.element.computed.lineHeight='36px';
 f.mutations[1].callback([]);f.flush();assert.equal(f.element.style.minHeight,'56px');
 f.mutations[0].callback([{target:f.element}]);assert.equal(f.frames.size,1,'Quote expansion/editor DOM updates refresh overflow too');
 f.flush();
 f.element.scrollTop=20;f.element.dispatchEvent(new Event('scroll'));
 assert.equal(f.element.closest('.a-markdown-composer-host').dataset.overflowAbove,'true');
 f.win.dispatchEvent(new Event('resize'));assert.equal(f.frames.size,1);
 dispose();assert.equal(f.frames.size,0);
 assert.ok([...f.observed,...f.mutations].every(observer=>observer.disconnected));
 assert.equal(f.conversation.style.getPropertyValue('--a-composer-visible-panel-height'),'');
 f.win.dispatchEvent(new Event('resize'));f.viewport.dispatchEvent(new Event('scroll'));
 assert.equal(f.frames.size,0);
});

test('unmounting a form-less inline editor cannot release the main editor panel cap',()=>{
 const f=layout(),inline=new EventTarget();
 inline.style={};inline.ownerDocument=f.element.ownerDocument;
 inline.contains=target=>target===inline;
 inline.hasAttribute=()=>true;
 inline.closest=selector=>selector==='.a-conversation'?f.conversation:null;
 const stopMain=observeComposerLayout(f.element);f.flush();
 const cap=f.conversation.style.getPropertyValue('--a-composer-visible-panel-height');
 const stopInline=observeComposerLayout(inline);f.flush();
 stopInline();
 assert.equal(f.conversation.style.getPropertyValue('--a-composer-visible-panel-height'),cap);
 stopMain();
 assert.equal(f.conversation.style.getPropertyValue('--a-composer-visible-panel-height'),'');
});

test('main cap cleanup restores the previous value but never overwrites a newer external value',()=>{
 const f=layout(),key='--a-composer-visible-panel-height';
 f.conversation.style.setProperty(key,'980px');
 const stop=observeComposerLayout(f.element);f.flush();
 assert.equal(f.conversation.style.getPropertyValue(key),'1200px');
 stop();
 assert.equal(f.conversation.style.getPropertyValue(key),'980px');
 const stopAgain=observeComposerLayout(f.element);f.flush();
 f.conversation.style.setProperty(key,'700px');stopAgain();
 assert.equal(f.conversation.style.getPropertyValue(key),'700px');
});
