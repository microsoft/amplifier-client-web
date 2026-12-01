import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

// Source-level regression, not a browser or React scheduling qualification.
// Execute the actual component prefix (effects + down/moving/finish handlers),
// replacing only its JSX return with handler access. The tiny hook/DOM facade
// separates render, DOM commit, passive effects and RAF so a hidden placeholder
// cannot falsely accept focus. Browser evidence owns native capture/CSS timing.
const source=readFileSync(new URL('../src/reorder-list.jsx',import.meta.url),'utf8');
const begin=source.indexOf('export function moveItem('),end=source.indexOf(' const handle=');
assert.ok(begin>=0&&end>begin,'Locate actual ReorderList pre-JSX source boundary');
const component=source.slice(begin,end).replace(/^export /gm,'')+
 '\n return {root,down,moving,finish,floating,preview,announcement};\n}\nReorderList';

function fixture(){
 const slots=[],frames=[],listeners=new Map(),attempts=[],saved=[],dragging=[];
 let cursor=0,pendingEffects=[],mounted=true,api,visible=true,connected=true;
 const body={name:'body'},outside={name:'composer'},document={body,activeElement:body,
  addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn)},
  removeEventListener(type,fn){listeners.get(type)?.delete(fn)},dispatchEvent(){}};
 const bounds={left:0,right:200,top:0,bottom:60,width:200,height:60};
 const grips=Object.fromEntries(['a','b'].map(id=>[id,{id,
  focus(options){attempts.push({id,visible,connected,options});if(visible&&connected)document.activeElement=grips[id]},
 }]));
 const rows=['a','b'].map((id,index)=>({dataset:{orderId:id},
  getBoundingClientRect:()=>({...bounds,top:index*30,bottom:index*30+30,height:30}),
 }));
 const captured=new Set();
 const root={ownerDocument:document,parentElement:null,getBoundingClientRect:()=>bounds,
  querySelectorAll:()=>rows,
  querySelector:selector=>['a','b'].map(id=>({id,selector:`[data-order-id="${id}"] .a-reorder-grip`}))
   .find(row=>row.selector===selector)?grips[selector.includes('"a"')?'a':'b']:null,
  contains:node=>node===root||Object.values(grips).includes(node),
  setPointerCapture:id=>captured.add(id),hasPointerCapture:id=>captured.has(id),releasePointerCapture:id=>captured.delete(id),
 };
 const depsEqual=(before,after)=>Array.isArray(before)&&Array.isArray(after)&&before.length===after.length&&before.every((value,index)=>Object.is(value,after[index]));
 function slot(kind,init){const index=cursor++;if(!slots[index])slots[index]={kind,...init()};assert.equal(slots[index].kind,kind,'Hook order remains stable');return [slots[index],index]}
 const hooks={
  useRef(initial){return slot('ref',()=>({value:{current:initial}}))[0].value},
  useState(initial){const [entry]=slot('state',()=>({value:typeof initial==='function'?initial():initial}));return [entry.value,value=>{if(mounted)entry.value=typeof value==='function'?value(entry.value):value}]},
  useEffect(callback,deps){effect('passive',callback,deps)},
  useLayoutEffect(callback,deps){effect('layout',callback,deps)},
 };
 function effect(kind,callback,deps){const [entry,index]=slot(kind,()=>({deps:undefined,cleanup:undefined}));if(!depsEqual(entry.deps,deps))pendingEffects.push({entry,index,callback,deps})}
 const ReorderList=runInNewContext(component,{...hooks,document,window:{matchMedia:()=>({matches:true})},
  CSS:{escape:value=>value},requestAnimationFrame:fn=>frames.push(fn),innerWidth:1000,
  CustomEvent:class{constructor(type,options){this.type=type;this.detail=options?.detail}},
 },{filename:'reorder-list.actual-pre-jsx.vm.js'});
 const props={items:[{id:'a',label:'A'},{id:'b',label:'B'}],ids:['a','b'],
  onChange:(...args)=>{saved.push(args);return Promise.resolve({accepted:true})},onDraggingChange:value=>dragging.push(value),renderItem(){}};
 function render(){assert.ok(mounted);cursor=0;pendingEffects=[];api=ReorderList(props);api.root.current=root}
 function commitView(){visible=!api.floating;if(!visible&&Object.values(grips).includes(document.activeElement))document.activeElement=body}
 function effects(){const work=pendingEffects;pendingEffects=[];for(const {entry,callback,deps} of work){entry.cleanup?.();entry.deps=deps;entry.cleanup=callback()}}
 function renderCommit(){render();commitView();effects()}
 function flushFrames(){while(frames.length)frames.shift()()}
 function down(id){api.down({button:0,pointerId:id==='a'?1:2,clientX:10,clientY:id==='a'?15:45,
  preventDefault(){},currentTarget:{closest:()=>rows.find(row=>row.dataset.orderId===id)}},id)}
 function moving(id){api.moving({clientX:18,clientY:id==='a'?45:15,preventDefault(){}})}
 function start(id='a'){document.activeElement=grips[id];down(id);moving(id);renderCommit();assert.ok(api.floating);assert.equal(visible,false);assert.equal(document.activeElement,body)}
 function unmount(){for(const entry of slots)entry.cleanup?.();pendingEffects=[];mounted=false;connected=false;api.root.current=null}
 renderCommit();
 return {document,body,outside,grips,attempts,saved,dragging,start,down,moving,
  cancel:()=>api.finish(true),render,commitView,effects,renderCommit,flushFrames,unmount,
  get visible(){return visible},get floating(){return api.floating},get announcement(){return api.announcement},
 };
}

test('cancelled pointer drag restores BODY-owned source focus only after visible DOM commit',()=>{
 const f=fixture();try{
  f.start();f.cancel();f.render();
  // A RAF can run before React removes the hidden placeholder: do not try focus.
  f.flushFrames();assert.equal(f.visible,false);assert.equal(f.attempts.length,0);assert.equal(f.document.activeElement,f.body);
  f.commitView();assert.equal(f.visible,true);assert.equal(f.attempts.length,0);
  f.effects();assert.equal(f.document.activeElement,f.grips.a);assert.equal(f.attempts.length,1);
  assert.equal(f.attempts[0].visible,true);assert.equal(f.attempts[0].connected,true);assert.equal(f.attempts[0].options.preventScroll,true);
  assert.equal(f.announcement,'Reorder cancelled.');assert.equal(f.saved.length,0);
  f.renderCommit();f.flushFrames();assert.equal(f.attempts.length,1,'Cancellation focus intent is consumed once');
 }finally{f.unmount()}
});

test('cancel focus rejects an external owner and a newer outside focus change, but accepts the same contained owner',()=>{
 for(const placement of ['outside-before-cancel','outside-after-cancel','same-contained-owner']){
  const f=fixture();try{
   f.start();if(placement==='outside-before-cancel')f.document.activeElement=f.outside;
   if(placement==='same-contained-owner')f.document.activeElement=f.grips.b;
   f.cancel();if(placement==='outside-after-cancel')f.document.activeElement=f.outside;
   f.renderCommit();f.flushFrames();
   assert.equal(f.saved.length,0);
   assert.equal(f.document.activeElement,placement==='same-contained-owner'?f.grips.a:f.outside,placement);
   assert.equal(f.attempts.length,placement==='same-contained-owner'?1:0,placement);
  }finally{f.unmount()}
 }
});

test('a new pointerdown clears an old pending cancel focus before it can target the previous grip',()=>{
 const f=fixture();try{
  f.start('a');f.cancel();
  // A later gesture starts before the cancellation state is committed/effected.
  f.down('b');f.renderCommit();f.flushFrames();assert.equal(f.attempts.length,0);assert.equal(f.saved.length,0);
  f.moving('b');f.renderCommit();assert.ok(f.floating);assert.equal(f.visible,false);
  f.cancel();f.renderCommit();f.flushFrames();
  assert.equal(f.attempts.length,1);assert.equal(f.attempts[0].id,'b');assert.equal(f.document.activeElement,f.grips.b);assert.equal(f.saved.length,0);
 }finally{f.unmount()}
});

test('unmount drops pending cancellation effects and late frames cannot focus a detached source',()=>{
 const f=fixture();f.start();f.cancel();f.render();f.commitView();
 // DOM has committed but passive cancellation focus has not yet been flushed.
 f.unmount();f.document.activeElement=f.outside;f.effects();f.flushFrames();
 assert.equal(f.document.activeElement,f.outside);assert.equal(f.attempts.length,0);assert.equal(f.saved.length,0);
});
