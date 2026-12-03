import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resizeComposer,composerPrimaryAction,composerExpanded} from '../src/composer.js';
import * as composer from '../src/composer.js';
test('text-only agents retain send and Stop without offering a voice launch',()=>{
 const textOnly={voiceAvailable:false};
 assert.deepEqual(composerPrimaryAction(textOnly),{action:'conversation.send',label:'Send message',icon:'send',disabled:true});
 assert.equal(composerPrimaryAction({...textOnly,draft:'Continue the project'}).disabled,false);
 assert.equal(composerPrimaryAction({...textOnly,responseActive:true}).action,'conversation.stop');
 assert.equal(composerPrimaryAction({...textOnly,responseActive:true,stopping:true}).disabled,true);
 assert.equal(composerPrimaryAction({...textOnly,voiceStatus:'active'}).action,'call.end','An existing call can still be ended');
 assert.equal(composerPrimaryAction().action,'call.start','Native and draft behavior is unchanged');
});
test('compact presentation expands content without altering it or action priority',()=>{
 assert.equal(composerExpanded({draft:''}),false);
 assert.equal(composerExpanded({draft:'Ready to send'}),false);
 for(const value of [{draft:'First\nSecond'},{draft:'x'.repeat(81)},{attachments:[{id:'file'}]},{quote:{id:'quote'}}]){
  const before=structuredClone(value);
  assert.equal(composerExpanded(value),true);assert.deepEqual(value,before);
 }
 assert.equal(composerExpanded({draft:'x'.repeat(80)}),false);
});
test('unmounted composers reserve three useful lines without a global viewport ceiling',()=>{
 const element={style:{},scrollHeight:28};resizeComposer(element);assert.equal(element.style.height,'92px');assert.equal(element.style.overflowY,'auto');
 element.scrollHeight=260;resizeComposer(element);assert.equal(element.style.height,'92px');
});
test('plain and quoted rich drafts share the same panel budget and natural sizing',()=>{
 let quote=true;
 const element={style:{},hasAttribute:()=>true,querySelector:()=>quote?{}:null};
 resizeComposer(element);assert.equal(element.style.maxHeight,'92px');assert.equal(element.style.overflowY,'auto');assert.equal(element.style.height,undefined);
 quote=false;resizeComposer(element);assert.equal(element.style.maxHeight,'92px');
});

test('content keeps Send during voice, work, and pending attachments',()=>{
 for(const input of [{draft:'A message'},{attachments:[{id:'file'}]}]){
  for(const voiceStatus of ['idle','connecting','connected','ending']){
   const action=composerPrimaryAction({...input,voiceStatus,working:true,responseActive:true});
   assert.equal(action.action,'conversation.send');assert.equal(action.label,'Send message');assert.equal(action.disabled,false);
  }
 }
 const upload=composerPrimaryAction({uploading:true,voiceStatus:'connected',responseActive:true});
 assert.equal(upload.action,'conversation.send');assert.equal(upload.disabled,true);
});

test('an empty composer ends voice before stopping background work, otherwise offers voice',()=>{
 for(const voiceStatus of ['connecting','connected','ending']){
  const action=composerPrimaryAction({draft:' \n',voiceStatus,responseActive:true,executionUnavailable:true,historyPending:true});
  assert.equal(action.action,'call.end');assert.equal(action.disabled,voiceStatus==='ending');assert.equal(action.icon,'cancel');
 }
 const stop=composerPrimaryAction({responseActive:true});
 assert.equal(stop.action,'conversation.stop');assert.equal(stop.label,'Cancel response');assert.equal(stop.disabled,false);assert.equal(stop.icon,'cancel');
 assert.equal(composerPrimaryAction({responseActive:true,stopping:true}).label,'Cancelling response…');
 assert.equal(composerPrimaryAction({responseActive:true,stopping:true}).disabled,true);
 for(const voiceStatus of ['idle','ended','error'])assert.equal(composerPrimaryAction({voiceStatus}).action,'call.start');
});

test('pending sends never expose an accidental voice launch and readiness still gates sending',()=>{
 for(const flag of ['newChatPending','sending']){
  const pending=composerPrimaryAction({[flag]:true});assert.equal(pending.action,'conversation.send');assert.equal(pending.disabled,true);
 }
 for(const flag of ['busy','historyPending','executionUnavailable']){
  assert.equal(composerPrimaryAction({[flag]:true}).disabled,true);
  const send=composerPrimaryAction({draft:'Retain this draft',voiceStatus:'connected',[flag]:true});
  assert.equal(send.action,'conversation.send');assert.equal(send.disabled,true);
 }
 assert.equal(composerPrimaryAction({voiceStarting:true}).disabled,true);
});

test('the shared selection popup measures its mounted size instead of reserving a fixed height',()=>{
 const source=readFileSync(new URL('../src/markdown-composer.jsx',import.meta.url),'utf8');
 const css=readFileSync(new URL('../src/composer-formatting.css',import.meta.url),'utf8');
 assert.match(source,/useLayoutEffect\(\(\)=>\{\s*if\(selection&&toolbar\.current\)return observeComposerToolbar\(toolbar\.current,selection\);\s*\},\[selection,linkOpen,linkError\]\)/);
 assert.doesNotMatch(source,/window\.innerHeight-160/);
 assert.match(css,/#amp-one \.a-composer-format\{[^}]*box-sizing:border-box/);
});

test('the text-style picker keeps the width of its longest label and takes the next line when it must',()=>{
 const css=readFileSync(new URL('../src/composer-formatting.css',import.meta.url),'utf8');
 // The browser sizes a select to its longest option. The picker must not be allowed to shrink below that.
 assert.match(css,/#amp-one \.a-composer-format-row select\{flex:1 0 auto;/);
 assert.doesNotMatch(css,/#amp-one \.a-composer-format-row select\{[^}]*min-width:0/);
 assert.match(css,/#amp-one \.a-composer-format-row\{[^}]*flex-wrap:wrap/);
 assert.match(css,/#amp-one \.a-composer-format\{[^}]*width:max-content;min-width:min\(330px,calc\(100vw - 16px\)\);max-width:calc\(100vw - 16px\)/);
 assert.doesNotMatch(css,/#amp-one \.a-composer-format\{[^}]*[;{]width:330px/);
});

// Deterministic layout/observer adapter, not actual rendered-browser evidence.
function toolbarLayout({width=304,height=320,viewportWidth=320,viewportHeight=844,left=21,top=684}={}){
 const observers=[],viewport=Object.assign(new EventTarget(),{width:viewportWidth,height:viewportHeight,offsetLeft:0,offsetTop:0});
 const win=Object.assign(new EventTarget(),{
  innerWidth:viewportWidth,innerHeight:viewportHeight,visualViewport:viewport,
  ResizeObserver:class{
   constructor(callback){this.callback=callback;observers.push(this)}
   observe(element,options){this.element=element;this.options=options}
   disconnect(){this.disconnected=true}
  },
 });
 const element={ownerDocument:{defaultView:win},style:{},getBoundingClientRect(){
  return {width:Math.min(width,parseFloat(this.style.maxWidth)||width),height:Math.min(height,parseFloat(this.style.maxHeight)||height)};
 }};
 return {element,win,viewport,observers,anchor:{left,top},size(w,h){width=w;height=h}};
}

test('enlarged 320px popup fits the 320×844 viewport before and after native focus moves its anchor',()=>{
 for(const top of [577,684]){
  const f=toolbarLayout({top}),anchor={...f.anchor};
  const dispose=composer.observeComposerToolbar(f.element,f.anchor);
  assert.equal(f.element.style.top,'516px');
  assert.equal(f.element.style.left,'8px');
  assert.equal(parseFloat(f.element.style.top)+320,836);
  assert.deepEqual(f.anchor,anchor,'Positioning must not rewrite the editor-selection anchor');
  assert.deepEqual(f.observers[0].options,{box:'border-box'});
  dispose();assert.equal(f.observers[0].disconnected,true);
 }
});

test('wide popup keeps its anchor and follows content growth, shrink and viewport resize without focus or editor operations',()=>{
 const f=toolbarLayout({width:330,height:48,viewportWidth:1280,viewportHeight:900,left:600,top:700});
 const dispose=composer.observeComposerToolbar(f.element,f.anchor);
 assert.equal(f.element.style.left,'600px');assert.equal(f.element.style.top,'700px');
 f.size(330,320);f.observers[0].callback();assert.equal(f.element.style.top,'572px');
 f.size(330,440);f.observers[0].callback();assert.equal(f.element.style.top,'452px','Validation alert growth must fit too');
 f.size(330,48);f.observers[0].callback();assert.equal(f.element.style.top,'700px');
 f.viewport.width=320;f.viewport.height=400;f.win.dispatchEvent(new Event('resize'));
 assert.equal(f.element.style.left,'8px');assert.equal(f.element.style.top,'344px');
 dispose();
 const styles={...f.element.style};f.viewport.height=600;
 f.win.dispatchEvent(new Event('resize'));f.observers[0].callback();
 assert.deepEqual(f.element.style,styles,'Disposed callbacks cannot reposition a closed popup');
});

test('short or panned visual viewports cap the whole border-box and restore the original anchor',()=>{
 const f=toolbarLayout({width:330,height:500,left:-100,top:-100});
 f.viewport.width=280;f.viewport.height=240;f.viewport.offsetTop=30;f.viewport.offsetLeft=10;
 const dispose=composer.observeComposerToolbar(f.element,f.anchor);
 assert.equal(f.element.style.maxHeight,'224px');assert.equal(f.element.style.maxWidth,'264px');
 assert.equal(f.element.style.top,'38px');assert.equal(f.element.style.left,'18px');
 f.viewport.offsetTop=0;f.viewport.offsetLeft=0;f.viewport.height=844;f.viewport.width=320;
 f.viewport.dispatchEvent(new Event('scroll'));
 assert.equal(f.element.style.top,'8px');assert.equal(f.element.style.left,'8px');
 f.viewport.height=400;f.viewport.dispatchEvent(new Event('resize'));
 assert.equal(f.element.style.maxHeight,'384px');
 dispose();
});

test('layout viewport fallback fits the popup when visualViewport is unavailable',()=>{
 const f=toolbarLayout({width:330,height:160,viewportWidth:800,viewportHeight:600,left:750,top:570});
 delete f.win.visualViewport;
 const dispose=composer.observeComposerToolbar(f.element,f.anchor);
 assert.equal(f.element.style.top,'432px');assert.equal(f.element.style.left,'462px');
 f.win.innerHeight=200;f.win.dispatchEvent(new Event('resize'));
 assert.equal(f.element.style.top,'32px');assert.equal(f.element.style.maxHeight,'184px');
 dispose();
});
