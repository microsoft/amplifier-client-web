import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeWindowEvent,nativeSettingsEvent,nativeWindowState,openNativeComputers,windowDragRegions,opaqueWindowColor,bindNativeWindowLayout} from '../src/native-window.js';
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
  const root=Object.assign(new EventTarget(),{ownerDocument:doc,querySelector:selector=>selector==='.a-work-header'?header:null,
    style:{setProperty:(key,value)=>styles.set(key,value),removeProperty:key=>styles.delete(key)},
    setAttribute:(key,value)=>attrs.set(key,value),removeAttribute:key=>attrs.delete(key)});
  return {win,root,button,header,attrs,styles,messages,frames,get state(){return state},
    replace:value=>{state=value;win.dispatchEvent(new Event(nativeWindowEvent))},
    flush:()=>{const work=[...frames.values()];frames.clear();for(const run of work)run()}};
}

test('only a complete current top-level presentation state is accepted',()=>{
  const f=fixture();assert.deepEqual(nativeWindowState(f.win),{...f.state,geometryCurrent:true});
  for(const patch of [{version:2},{revision:-1},{revision:1.1},{revision:Number.MAX_SAFE_INTEGER+1},
    {origin:'https://another.test'},{visible:1},{scale:0},{scale:Infinity},{computerName:''},
    {computerName:'x'.repeat(161)},{computerName:'name\nother'},{rect:{...f.state.rect,x:-1}},
    {rect:{...f.state.rect,height:161}},{visible:false}]){
    const bad=fixture();bad.replace({...bad.state,...patch});assert.equal(nativeWindowState(bad.win),null,JSON.stringify(patch));
  }
  f.replace({...f.state,visible:false,rect:null,scale:2});assert.equal(nativeWindowState(f.win).scale,2);
  f.win.top={};assert.equal(nativeWindowState(f.win),null);
  f.win.top=f.win;f.win.amplifierWindow.getState=()=>{throw Error('not bound')};assert.equal(nativeWindowState(f.win),null);
});

test('stale viewport preserves native identity and clearance but disables hit testing until geometry recovers',()=>{
 const f=fixture(),dispose=bindWindowControlsOverlay(f.root);
 assert.equal(f.attrs.get('data-window-controls-overlay'),'true');
 assert.equal(f.attrs.get('data-window-controls-overlay-stacked'),'false');
 assert.equal(f.styles.get('--wco-width'),'920px');
 f.win.innerWidth=500;f.win.dispatchEvent(new Event('resize'));f.flush();
 const state=nativeWindowState(f.win);assert.ok(state);assert.equal(state.geometryCurrent,false);
 assert.equal(openNativeComputers(f.win,f.button,{isTrusted:true}),false);
 assert.equal(f.attrs.get('data-window-controls-overlay-stale'),'true');
 assert.equal(f.attrs.get('data-window-controls-overlay-stacked'),'false','Stale native geometry keeps the last good layout instead of flashing the stacked fallback');
 assert.equal(f.styles.get('--wco-safe-top'),'48px');
 assert.equal(f.styles.get('--wco-width'),'920px');
 assert.deepEqual(f.messages.at(-1).dragRegions,[]);
 f.win.innerWidth=1000;f.win.dispatchEvent(new Event('resize'));f.flush();
 assert.equal(f.attrs.get('data-window-controls-overlay-stale'),undefined);
 assert.ok(f.messages.at(-1).dragRegions.length>0);
 dispose();
});

test('local maintenance presentation requires version 3 and an exact boolean',()=>{
 for(const version of [1,2]){
  const f=fixture();f.win.amplifierWindow.version=version;
  f.replace({...f.state,version,localMaintenance:true});
  assert.equal(nativeWindowState(f.win).localMaintenance,undefined);
 }
 for(const localMaintenance of [true,false]){
  const f=fixture();f.win.amplifierWindow.version=3;
  f.replace({...f.state,version:3,localMaintenance});
  assert.deepEqual(nativeWindowState(f.win),{...f.state,geometryCurrent:true});
  assert.equal(openNativeComputers(f.win,f.button,{isTrusted:true}),true);
  assert.deepEqual(Object.keys(f.messages.at(-1)).sort(),['anchor','revision','type','version']);
 }
 for(const localMaintenance of [undefined,null,1,'local']){
  const f=fixture();f.win.amplifierWindow.version=3;
  f.replace({...f.state,version:3,localMaintenance});
  assert.equal(nativeWindowState(f.win),null);
  assert.equal(openNativeComputers(f.win,f.button,{isTrusted:true}),false);
 }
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

function settingsFixture(version=2){
  const f=fixture(),observations=[];let nodes=[],scans=0;
  f.win.amplifierWindow.version=version;f.replace({...f.state,version,...(version===3?{localMaintenance:true}:{})});
  f.root.querySelectorAll=selector=>{assert.equal(selector,'.a-settings-experience');scans++;return nodes};
  f.win.MutationObserver=class{constructor(callback){this.callback=callback}observe(node,options){observations.push({node,options,callback:this.callback})}disconnect(){}};
  const node={isConnected:true,parentElement:f.root,group:'ai',hidden:false,
    closest:()=>node.hidden?{}:null,getClientRects:()=>[1],getAttribute:name=>name==='data-settings-group'?node.group:null,
    textContent:'Private unfinished value',value:'Private unfinished value'};
  return {...f,node,observations,get scans(){return scans},setNodes(value){nodes=value;f.root.dispatchEvent(new Event(nativeSettingsEvent));f.flush()}};
}

test('version 2 layout reports only the active bounded Settings group and closed/index states',()=>{
  const f=settingsFixture();f.setNodes([f.node]);const dispose=bindNativeWindowLayout(f.root);
  assert.deepEqual(Object.keys(f.messages.at(-1)).sort(),['background','dragRegions','revision','settings','type','version','viewport']);
  assert.equal(f.messages.at(-1).version,2);
  for(const group of ['general','ai','computers','appearance','updates','privacy']){
    f.node.group=group;f.win.dispatchEvent(new Event('resize'));f.flush();
    assert.deepEqual(f.messages.at(-1).settings,{group});
    assert.equal(JSON.stringify(f.messages.at(-1)).includes('Private unfinished value'),false);
  }
  f.node.group='';f.win.dispatchEvent(new Event('resize'));f.flush();assert.deepEqual(f.messages.at(-1).settings,{group:null});
  f.node.group='shell:extension';f.win.dispatchEvent(new Event('resize'));f.flush();assert.equal(f.messages.at(-1).settings,null);
  f.node.group='privacy';f.node.hidden=true;f.win.dispatchEvent(new Event('resize'));f.flush();assert.equal(f.messages.at(-1).settings,null);
  f.node.hidden=false;f.setNodes([f.node,{...f.node}]);assert.equal(f.messages.at(-1).settings,null,'ambiguous visible Settings cannot select a native group');
  f.setNodes([f.node,...Array.from({length:5},()=>({...f.node,closest:()=>({hidden:true})}))]);
  assert.deepEqual(f.messages.at(-1).settings,{group:'privacy'},'retained hidden views do not suppress the one visible Settings view');
  f.setNodes([]);assert.equal(f.messages.at(-1).settings,null);dispose();
});

test('Settings observation is confined to mounted nodes and visibility ancestors without transcript scans',()=>{
  const f=settingsFixture(),ancestors=[];
  for(let parent=f.root,i=0;i<36;i++){const node={parentElement:parent};ancestors.push(node);parent=node}
  f.node.parentElement=ancestors.at(-1);f.setNodes([f.node]);const dispose=bindNativeWindowLayout(f.root);
  const initial=f.scans,settingsObserver=f.observations.filter(row=>row.node===f.node);
  assert.equal(settingsObserver.length,1);
  assert.deepEqual(settingsObserver[0].options,{attributes:true,attributeFilter:['data-settings-group','class','style','hidden','inert','aria-hidden']});
  assert.ok(ancestors.every(node=>f.observations.some(row=>row.node===node)),'all actual visibility ancestors stay observed without an arbitrary depth cutoff');
  f.node.group='privacy';settingsObserver[0].callback([{type:'attributes'}]);f.flush();
  assert.deepEqual(f.messages.at(-1).settings,{group:'privacy'});assert.equal(f.scans,initial,'group/visibility uses the retained mounted node');
  f.win.dispatchEvent(new Event('resize'));f.flush();assert.equal(f.scans,initial,'unrelated layout scheduling does not rescan the document');
  assert.ok(f.observations.filter(row=>row.node===f.node||row.node===f.root).every(row=>!row.options.subtree&&!row.options.childList&&!row.options.characterData));
  const count=f.messages.length;dispose();
  assert.ok(f.messages.length>=count);assert.deepEqual(f.messages.at(-1).dragRegions,[],'Teardown clears native drag hit regions.');
  const disposed=f.messages.length;f.setNodes([]);assert.equal(f.messages.length,disposed);
});

test('version 1 messages and observation remain unchanged when Settings mounts',()=>{
  const f=settingsFixture(1);f.setNodes([f.node]);const dispose=bindNativeWindowLayout(f.root);
  f.node.group='updates';f.setNodes([f.node]);f.win.dispatchEvent(new Event('resize'));f.flush();
  assert.equal(f.scans,0);assert.equal(f.messages.length,1);
  assert.deepEqual(Object.keys(f.messages[0]).sort(),['background','dragRegions','revision','type','version','viewport']);
  assert.equal(f.messages[0].version,1);assert.equal(openNativeComputers(f.win,f.button,{isTrusted:true}),true);
  assert.deepEqual(f.messages.at(-1),{version:1,type:'computers',revision:1,anchor:{x:90,y:4,width:120,height:40}});dispose();
});

test('version 3 retains the closed Settings layout without sending maintenance commands',()=>{
 const f=settingsFixture(3),dispose=bindNativeWindowLayout(f.root);
 f.node.group='updates';f.setNodes([f.node]);f.flush();
 assert.deepEqual(f.messages.at(-1).settings,{group:'updates'});
 assert.equal(f.messages.at(-1).version,3);
 assert.deepEqual(Object.keys(f.messages.at(-1)).sort(),['background','dragRegions','revision','settings','type','version','viewport']);
 f.replace({...f.state,revision:2,localMaintenance:false});f.flush();
 assert.deepEqual(f.messages.at(-1).settings,{group:'updates'});
 assert.equal(f.messages.at(-1).revision,2);
 dispose();
});

test('adapter version changes cannot receive a message captured under another schema',()=>{
  const f=fixture(),state=f.state;let calls=0;
  f.win.amplifierWindow.getState=()=>{const version=++calls===1?1:2;f.win.amplifierWindow.version=version;return {...state,version}};
  assert.equal(openNativeComputers(f.win,f.button,{isTrusted:true}),false);assert.deepEqual(f.messages,[]);
  f.win.amplifierWindow.getState=()=>({...state,version:2});f.win.amplifierWindow.version=2;
  assert.equal(openNativeComputers(f.win,f.button,{isTrusted:true}),true);
  assert.deepEqual(f.messages.at(-1),{version:2,type:'computers',revision:1,anchor:{x:90,y:4,width:120,height:40}});
  f.win.amplifierWindow.version=3;assert.equal(nativeWindowState(f.win),null);
  f.win.amplifierWindow.version=1;assert.equal(nativeWindowState(f.win),null,'adapter and state versions must match');
});
