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
 // Empty vertical padding below the last visible line must not paint the bottom fade over descenders.
 assert.deepEqual(composerOverflow({scrollTop:115,scrollHeight:200,clientHeight:80,paddingTop:5,paddingBottom:5}),{above:true,below:false});
 assert.deepEqual(composerOverflow({scrollTop:113,scrollHeight:200,clientHeight:80,paddingTop:5,paddingBottom:5}),{above:true,below:true});
 assert.deepEqual(composerOverflow({scrollTop:5,scrollHeight:200,clientHeight:80,paddingTop:5,paddingBottom:5}),{above:false,below:true});
 assert.deepEqual(composerOverflow({scrollTop:7,scrollHeight:200,clientHeight:80,paddingTop:5,paddingBottom:5}),{above:true,below:true});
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

test('a collapsed quote card may ask for the room to show it whole, up to the unchanged hard limit',()=>{
 const base={outsideHeight:18,lineHeight:24,editorInsets:10};
 // No card: the budget is exactly what it was.
 for(const input of [{panelHeight:833,chromeHeight:145},{panelHeight:400,chromeHeight:89},{panelHeight:300,reservedHeight:180,chromeHeight:60},{panelHeight:600,chromeHeight:180,hasTranscript:false}])
  assert.deepEqual(composerHeightBudget({...base,...input,blockHeight:0}),composerHeightBudget({...base,...input}));
 // Little chrome: the form holds the card, its insets and the chrome inside the ordinary third.
 const plain=composerHeightBudget({...base,panelHeight:833,chromeHeight:89});
 const roomy=composerHeightBudget({...base,panelHeight:833,chromeHeight:89,blockHeight:126});
 assert.deepEqual([plain.formMaxHeight,plain.editorMaxHeight],[190,101]);
 assert.deepEqual([roomy.formMaxHeight,roomy.editorMaxHeight,roomy.chromeScroll],[225,136,false]);
 // More chrome: a third of the panel is a preference, not a wall for one card.
 // The form takes what the card needs and the editor is inside it with the chrome.
 const crowded=composerHeightBudget({...base,panelHeight:833,chromeHeight:145,blockHeight:126});
 assert.equal(composerHeightBudget({...base,panelHeight:833,chromeHeight:145}).editorMaxHeight,82);
 assert.deepEqual([crowded.formMaxHeight,crowded.editorMaxHeight,crowded.chromeScroll],[281,136,false]);
 for(const [budget,chrome] of [[roomy,89],[crowded,145]])
  assert.equal(budget.editorMaxHeight+chrome,budget.formMaxHeight,'Editor and chrome together are the form, so the editor is not clipped by it');
 assert.ok(crowded.formMaxHeight>833/3&&crowded.formMaxHeight<=833/2-18);
 // Reserved rows and margins count against the same hard limit.
 const reserved=composerHeightBudget({...base,panelHeight:833,chromeHeight:145,reservedHeight:150,blockHeight:126});
 assert.deepEqual([reserved.formMaxHeight,reserved.editorMaxHeight],[248,103],'Half the panel less 150 reserved and the margin; the editor scrolls to the rest of the card');
 // The hard limit holds whatever is asked for.
 const huge=composerHeightBudget({...base,panelHeight:833,chromeHeight:145,blockHeight:5000});
 assert.equal(huge.formMaxHeight,Math.floor(833/2-18));
 // The minimum, and with it what makes the form scroll its chrome, never comes from the card.
 for(const budget of [roomy,crowded,reserved,huge])assert.deepEqual([budget.editorMinHeight,budget.minimumLines],[82,3]);
 // A short panel with enlarged text: the form may use its half; the editor's
 // limits are the three-line ones and the card is reached by scrolling.
 const enlarged={panelHeight:400,outsideHeight:18,lineHeight:34.5,editorInsets:20,chromeHeight:108};
 const before=composerHeightBudget(enlarged),after=composerHeightBudget({...enlarged,blockHeight:180});
 assert.deepEqual([before.formMaxHeight,after.formMaxHeight],[124,182]);
 assert.deepEqual([after.editorMinHeight,after.editorMaxHeight,after.chromeScroll],[before.editorMinHeight,before.editorMaxHeight,true]);
 // No protected half is left at all: nothing changes.
 const none={...base,panelHeight:300,reservedHeight:180,chromeHeight:60};
 assert.deepEqual(composerHeightBudget({...none,blockHeight:126}),composerHeightBudget(none));
 // A new chat has no transcript to protect: card and controls fit before the form scrolls.
 const fresh=composerHeightBudget({...base,panelHeight:600,chromeHeight:180,hasTranscript:false,blockHeight:126});
 assert.deepEqual([fresh.formMaxHeight,fresh.editorMaxHeight,fresh.chromeScroll],[316,136,false]);
});

test('the resize pass reads the tallest collapsed quote card of its own editor, whatever the order',()=>{
 const f=layout({panelHeight:833,chrome:89});
 // A card's margins depend on its position and are deliberately not read.
 const card=(height,expanded=false)=>({get computed(){throw Error('A card style is not read');},getBoundingClientRect:()=>({height}),
  querySelector:selector=>selector==='[aria-expanded="true"]'&&expanded?{}:null});
 let cards=[];const queries=[];
 f.element.querySelectorAll=selector=>{queries.push(selector);return selector==='.a-composer-quote'?cards:[];};
 const limit=()=>{resizeComposer(f.element);return f.element.style.maxHeight;};
 const plain=limit();
 cards=[card(60),card(110)];
 const two=limit();
 assert.equal(two,'130px','The taller card and the editor insets');
 assert.notEqual(two,plain);
 cards=[card(110),card(60)];
 assert.equal(limit(),two,'Moving a card does not change the capacity');
 cards=[card(60),card(110),card(40)];
 assert.equal(limit(),two,'A further shorter card does not change it either');
 // An expanded card has no bound of its own and is not counted.
 cards=[card(60),card(900,true)];
 assert.equal(limit(),plain,'Only the collapsed card counts, and it is shorter than three lines');
 cards=[card(900,true)];
 assert.equal(limit(),plain);
 cards=[];
 assert.equal(limit(),plain,'Removing the last card returns the plain capacity');
 assert.equal(f.element.style.minHeight,'44px','The empty minimum stays one line');
 assert.ok(queries.every(selector=>selector==='.a-composer-quote'),'Only quote cards of this editor are read');
});

test('Send keeps a focus ring that can be seen; the composer boundary and the other controls keep theirs inside',async()=>{
 const {readFile}=await import('node:fs/promises');
 const css=await readFile(new URL('../src/compact-composer.css',import.meta.url),'utf8');
 const boundary=css.indexOf('#amp-one .a-compact-composer .a-compose-surface:focus-within{'),inside=css.indexOf('#amp-one .a-compact-composer :focus-visible{outline-offset:-2px}'),
  send=css.indexOf('#amp-one .a-compact-composer .a-compose-end>.a-send:focus-visible{outline-offset:2px}');
 assert.ok(boundary>=0&&/outline:2px solid var\(--a-accent\);outline-offset:-2px;/.test(css.slice(boundary,boundary+140)),'the composer boundary keeps its ring inside');
 assert.ok(inside>boundary,'the controls of the compact composer keep their rings inside');
 // Send is filled with the accent; its accent ring is only visible outside the fill.
 assert.ok(send>inside,'Send overrides the inside ring after it');
 assert.equal(css.split('.a-send:focus-visible').length,2,'one rule decides the Send ring');
 const editor=css.indexOf('#amp-one .a-compact-composer .a-compose-surface :is(.a-markdown-composer,textarea):focus-visible{');
 assert.ok(editor>inside&&/outline:none;box-shadow:none;/.test(css.slice(editor,editor+160)),'the inner composer editor defers focus ring styling to .a-compose-surface:focus-within');
});

test('dismissing a banner above .a-layout lifts --a-composer-visible-panel-height without a window resize',()=>{
 const f=layout({panelHeight:843});
 const shell=Object.assign(new EventTarget(),{children:[f.app],parentElement:null,contains:other=>other===shell||f.app.contains(other)});
 f.app.parentElement=shell;
 let top=57;
 f.conversation.getBoundingClientRect=()=>{
  const cap=parseFloat(f.conversation.style.getPropertyValue('--a-composer-visible-panel-height'))||Infinity;
  const h=Math.min(1200-top,cap);
  return {height:h,top,bottom:top+h,left:0,right:390,width:390};
 };
 const stop=observeComposerLayout(f.element);
 f.flush();
 assert.equal(f.conversation.style.getPropertyValue('--a-composer-visible-panel-height'),'1143px');
 assert.ok(f.observed[0].targets.has(f.app),'ResizeObserver watches conversation.parentElement (.a-layout)');
 assert.equal(f.mutations[1].targets.get(shell)?.childList,true,'Ancestor observer watches direct banner mounts/unmounts on shell');
 // Mount banner: conversation shifts down and shrinks, tightening the cap.
 top=116;
 f.observed[0].callback([{target:f.conversation}]);f.flush();
 assert.equal(f.conversation.style.getPropertyValue('--a-composer-visible-panel-height'),'1084px');
 // Unmount banner: .a-layout expands while .a-conversation itself is still capped.
 top=57;
 f.observed[0].callback([{target:f.app}]);f.flush();
 assert.equal(f.conversation.style.getPropertyValue('--a-composer-visible-panel-height'),'1143px');
 stop();
});

