import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeWindowEvent,nativeWindowState,openNativeComputers,windowDragRegions,opaqueWindowColor,bindNativeWindowLayout} from '../src/native-window.js';
import {bindWindowControlsOverlay} from '../src/window-controls-overlay.js';

function fixture(){
  const win=new EventTarget(),messages=[],frames=new Map(),attrs=new Map(),styles=new Map();
  let sequence=0,state={version:1,revision:1,origin:'https://local.test',visible:true,
    rect:{x:80,y:0,width:920,height:48},scale:1,computerName:'This Mac'};
  Object.assign(win,{top:win,location:{origin:'https://local.test'},innerWidth:1000,innerHeight:800,
    requestAnimationFrame:fn=>{frames.set(++sequence,fn);return sequence},cancelAnimationFrame:id=>frames.delete(id),
    getComputedStyle:()=>({visibility:'visible',backgroundColor:'rgb(12, 34, 56)'})});
  win.amplifierWindow={version:1,getState:()=>state,postMessage:message=>messages.push(message)};
  const doc={defaultView:win,querySelector:()=>null};
  const button={ownerDocument:doc,isConnected:true,closest:()=>null,getClientRects:()=>[1],
    getBoundingClientRect:()=>({x:90,y:4,width:120,height:40})};
  const header={closest:()=>null,querySelectorAll:()=>[button]};
  const root={ownerDocument:doc,querySelector:selector=>selector==='.a-work-header'?header:null,
    style:{setProperty:(key,value)=>styles.set(key,value),removeProperty:key=>styles.delete(key)},
    setAttribute:(key,value)=>attrs.set(key,value),removeAttribute:key=>attrs.delete(key)};
  return {win,root,button,header,attrs,styles,messages,frames,get state(){return state},
    replace:value=>{state=value;win.dispatchEvent(new Event(nativeWindowEvent))},
    flush:()=>{const work=[...frames.values()];frames.clear();for(const run of work)run()}};
}

test('only a complete current top-level presentation state is accepted',()=>{
  const f=fixture();assert.deepEqual(nativeWindowState(f.win),f.state);
  for(const patch of [{version:2},{revision:-1},{revision:1.1},{revision:Number.MAX_SAFE_INTEGER+1},
    {origin:'https://another.test'},{visible:1},{scale:0},{scale:Infinity},{computerName:''},
    {computerName:'x'.repeat(161)},{computerName:'name\nother'},{rect:{...f.state.rect,x:-1}},
    {rect:{...f.state.rect,width:921}},{rect:{...f.state.rect,height:161}},{visible:false}]){
    const bad=fixture();bad.replace({...bad.state,...patch});assert.equal(nativeWindowState(bad.win),null,JSON.stringify(patch));
  }
  f.replace({...f.state,visible:false,rect:null,scale:2});assert.equal(nativeWindowState(f.win).scale,2);
  f.win.top={};assert.equal(nativeWindowState(f.win),null);
  f.win.top=f.win;f.win.amplifierWindow.getState=()=>{throw Error('not bound')};assert.equal(nativeWindowState(f.win),null);
});

test('computer menu uses only current bounded geometry and a trusted activation',()=>{
  const f=fixture();assert.equal(openNativeComputers(f.win,f.button,{isTrusted:false}),false);
  assert.equal(openNativeComputers(f.win,f.button,{isTrusted:true}),true);
  assert.deepEqual(f.messages,[{version:1,type:'computers',revision:1,anchor:{x:90,y:4,width:120,height:40}}]);
  f.button.closest=()=>({inert:true});assert.equal(openNativeComputers(f.win,f.button,{isTrusted:true}),false);
  f.button.closest=()=>null;f.button.getBoundingClientRect=()=>({x:990,y:4,width:120,height:40});
  assert.equal(openNativeComputers(f.win,f.button,{isTrusted:true}),false);
  f.button.getBoundingClientRect=()=>({x:90,y:4,width:120,height:40});
  let calls=0;const original=f.state;f.win.amplifierWindow.getState=()=>({...original,revision:++calls});
  assert.equal(openNativeComputers(f.win,f.button,{isTrusted:true}),false,'Changed native binding cannot receive stale menu intent');
  assert.equal(f.messages.length,1);
});

test('drag regions exclude complete interactive areas and fail closed on bounds',()=>{
  const area={x:80,y:0,width:920,height:48},control={x:90,y:4,width:120,height:40};
  const regions=windowDragRegions(area,[control]);assert.equal(regions.length,4);
  const overlap=(a,b)=>Math.min(a.x+a.width,b.x+b.width)>Math.max(a.x,b.x)&&Math.min(a.y+a.height,b.y+b.height)>Math.max(a.y,b.y);
  for(const region of regions){assert.equal(overlap(region,control),false);assert.ok(region.x>=80&&region.x+region.width<=1000)}
  assert.deepEqual(windowDragRegions(area,[area]),[]);
  assert.deepEqual(windowDragRegions(area,Array(129).fill(control)),[]);
  assert.deepEqual(windowDragRegions({x:0,y:0,width:1000,height:48},Array.from({length:70},(_,i)=>({x:i*10+1,y:0,width:1,height:48}))),[]);
});

test('theme accepts only a resolved opaque RGB color',()=>{
  assert.equal(opaqueWindowColor('rgb(12, 34, 56)'),'#0C2238');
  assert.equal(opaqueWindowColor('rgb(12 34 56 / 1)'),'#0C2238');
  assert.equal(opaqueWindowColor('#abcdef'),'#ABCDEF');
  for(const value of ['rgba(1, 2, 3, 0.5)','transparent','url(https://example.test)','rgb(256, 2, 3)',null])assert.equal(opaqueWindowColor(value),null);
});

test('null startup binds later, reuses overlay geometry, fullscreen restores normal layout',()=>{
  const f=fixture(),original=f.state;f.replace(null);
  const dispose=bindWindowControlsOverlay(f.root);assert.equal(f.attrs.size,0);assert.equal(f.messages.length,0);
  f.replace(original);f.flush();assert.equal(f.attrs.get('data-window-controls-overlay'),'true');
  assert.equal(f.styles.get('--wco-x'),'80px');assert.equal(f.messages.at(-1).type,'layout');
  f.replace({...original,revision:2,visible:false,rect:null});f.flush();
  assert.equal(f.attrs.size,0);assert.deepEqual(f.messages.at(-1).dragRegions,[]);
  f.win.innerWidth=640;f.replace({...original,revision:3,scale:2,rect:{x:40,y:0,width:600,height:18}});f.flush();
  assert.equal(f.attrs.get('data-window-controls-overlay-stacked'),'true');
  assert.equal(f.styles.get('--wco-safe-top'),'18px','Real native height remains protected at 200% zoom');
  f.replace({...original,origin:'https://another.test'});f.flush();assert.equal(f.attrs.size,0);
  dispose();assert.equal(f.frames.size,0);f.replace(original);f.flush();assert.equal(f.attrs.size,0);
});

test('compact native strips reserve measured height without reducing control clearance',()=>{
  const f=fixture(),original=f.state;
  f.replace({...original,rect:{...original.rect,height:32}});
  const dispose=bindWindowControlsOverlay(f.root);
  assert.equal(f.attrs.get('data-window-controls-overlay-stacked'),'false');
  assert.equal(f.styles.get('--wco-safe-top'),'32px');
  f.replace({...original,revision:2,scale:2,rect:{x:40,y:0,width:960,height:16}});f.flush();
  assert.equal(f.attrs.get('data-window-controls-overlay-stacked'),'true');
  assert.equal(f.styles.get('--wco-safe-top'),'16px');
  dispose();
});

test('layout is deduplicated and never includes registry or DOM text',()=>{
  const f=fixture(),dispose=bindNativeWindowLayout(f.root);assert.equal(f.messages.length,1);
  f.win.dispatchEvent(new Event('resize'));f.win.dispatchEvent(new Event('resize'));f.flush();
  assert.equal(f.messages.length,1);
  assert.deepEqual(Object.keys(f.messages[0]).sort(),['background','dragRegions','revision','type','version','viewport']);
  f.header.closest=()=>({inert:true});f.win.dispatchEvent(new Event('resize'));f.flush();
  assert.deepEqual(f.messages.at(-1).dragRegions,[]);
  const count=f.messages.length;dispose();f.replace({...f.state,revision:2});f.flush();assert.equal(f.messages.length,count);
});
