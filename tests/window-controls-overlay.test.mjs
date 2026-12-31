import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {bindWindowControlsOverlay,validTitlebarRect} from '../src/window-controls-overlay.js';

function fixture({api=true,width=1000,height=800}={}){
  const overlay=new EventTarget(),win=new EventTarget(),attributes=new Map(),styles=new Map(),frames=new Map();
  let next=0,rect={x:80,y:0,width:920,height:32};
  overlay.visible=true;overlay.getTitlebarAreaRect=()=>rect;
  Object.assign(win,{navigator:api?{windowControlsOverlay:overlay}:{},innerWidth:width,innerHeight:height,
    requestAnimationFrame:fn=>{frames.set(++next,fn);return next},cancelAnimationFrame:id=>frames.delete(id)});
  const root={ownerDocument:{defaultView:win},style:{setProperty:(key,value)=>styles.set(key,value),removeProperty:key=>styles.delete(key)},
    setAttribute:(key,value)=>attributes.set(key,value),removeAttribute:key=>attributes.delete(key)};
  return {root,win,overlay,attributes,styles,frames,setRect:value=>{rect=value},change:()=>overlay.dispatchEvent(new Event('geometrychange')),
    flush:()=>{const callbacks=[...frames.values()];frames.clear();for(const fn of callbacks)fn()}};
}

test('visible valid geometry sets precise variables and supports both native-control sides',()=>{
  const f=fixture(),dispose=bindWindowControlsOverlay(f.root);
  assert.equal(f.attributes.get('data-window-controls-overlay'),'true');
  assert.equal(f.styles.get('--wco-x'),'80px');assert.equal(f.styles.get('--wco-safe-top'),'48px');
  assert.equal(f.styles.get('--wco-right-inset'),'0px');
  f.setRect({x:0,y:12,width:860,height:52});f.change();f.flush();
  assert.equal(f.styles.get('--wco-y'),'12px');assert.equal(f.styles.get('--wco-width'),'860px');
  assert.equal(f.styles.get('--wco-height'),'52px');assert.equal(f.styles.get('--wco-safe-top'),'64px');
  assert.equal(f.styles.get('--wco-right-inset'),'140px');
  assert.equal(f.attributes.get('data-window-controls-overlay-stacked'),'false');
  f.setRect({x:0,y:8,width:860,height:32});f.change();f.flush();
  assert.equal(f.attributes.get('data-window-controls-overlay-stacked'),'true');
  assert.equal(f.styles.get('--wco-safe-top'),'48px');
  dispose();assert.equal(f.attributes.size,0);assert.equal(f.styles.size,0);
});

test('prototype-backed DOMRect geometry produces finite CSS pixels and caption clearance',()=>{
  class PrototypeRect{
    get x(){return 76}
    get y(){return 4}
    get width(){return 900}
    get height(){return 48}
  }
  const f=fixture(),rect=new PrototypeRect();
  assert.deepEqual(Object.keys(rect),[],'DOMRect coordinates are prototype getters, not enumerable own properties');
  f.setRect(rect);
  const dispose=bindWindowControlsOverlay(f.root);
  for(const [property,value] of [
    ['--wco-x','76px'],['--wco-y','4px'],['--wco-width','900px'],['--wco-height','48px'],
    ['--wco-right-inset','24px']
  ]){
    assert.equal(f.styles.get(property),value,`${property} is a valid pixel value`);
  }
  dispose();
});

test('wide titlebars keep exact measured caption clearance and centered header groups',async()=>{
  const f=fixture({width:3840,height:2160});
  f.setRect({x:0,y:0,width:3760,height:48});
  const dispose=bindWindowControlsOverlay(f.root);
  assert.equal(f.styles.get('--wco-right-inset'),'80px','Right-side caption geometry comes from the usable title area');
  assert.equal(f.styles.get('--wco-height'),'48px');
  assert.equal(f.attributes.get('data-window-controls-overlay-stacked'),'false');
  f.setRect({x:12,y:0,width:3600,height:36});f.change();f.flush();
  assert.equal(f.styles.get('--wco-right-inset'),'228px');
  assert.equal(f.styles.get('--wco-height'),'36px');
  assert.equal(f.styles.get('--wco-safe-top'),'48px','Paint-band padding does not change the 36px centered control row');
  f.win.innerWidth=1920;f.setRect({x:0,y:0,width:1800,height:24});f.change();f.flush();
  assert.equal(f.attributes.get('data-window-controls-overlay-stacked'),'true','A 200%-scaled compact strip stacks instead of shrinking its controls');
  assert.equal(f.styles.get('--wco-right-inset'),'120px');
  dispose();

  const css=await readFile(new URL('../src/window-controls-overlay.css',import.meta.url),'utf8');
  const work=await readFile(new URL('../src/work-shell.css',import.meta.url),'utf8');
  assert.ok(css.includes('padding:0 calc(var(--wco-right-inset) + 8px)'),'Caption clearance uses measured geometry plus a small visual gap');
  assert.match(css,/display:flex!important;align-items:center!important/,'The integrated header owns its vertical alignment');
  assert.ok(css.includes('.a-work-header :is(.a-site-navigation,.a-work-heading,.a-work-header-actions)'));
  assert.ok(work.includes('#amp-one.a-approachable-shell .a-work-header{flex:none;display:flex;align-items:center'),'The ordinary header groups remain centered outside native overlay mode');
});

test('absent API and hidden/throwing geometry never guess overlay clearance',()=>{
  const unsupported=fixture({api:false});bindWindowControlsOverlay(unsupported.root)();
  assert.equal(unsupported.attributes.size,0);assert.equal(unsupported.styles.size,0);
  const f=fixture(),dispose=bindWindowControlsOverlay(f.root);
  f.overlay.visible=false;f.change();f.flush();assert.equal(f.attributes.size,0);assert.equal(f.styles.size,0);
  f.overlay.visible=true;f.overlay.getTitlebarAreaRect=()=>{throw Error('Unavailable')};f.change();f.flush();
  assert.equal(f.attributes.size,0);
  f.overlay.getTitlebarAreaRect=()=>({x:0,y:0,width:900,height:32});f.change();f.flush();
  assert.equal(f.attributes.get('data-window-controls-overlay'),'true');dispose();
});

test('finite, positive, viewport-bounded geometry only; malformed geometry recovers',()=>{
  const valid={x:80,y:0,width:920,height:32};
  const bad=[null,{...valid,x:-1},{...valid,y:-1},{...valid,x:NaN},{...valid,y:Infinity},{...valid,width:0},
    {...valid,width:'920'},{...valid,width:921},{...valid,height:0},{...valid,height:161},{...valid,y:161},
    {...valid,y:150,height:32}];
  for(const rect of bad){const height=rect?.y===150?160:800;assert.equal(validTitlebarRect(rect,1000,height),false,JSON.stringify(rect))}
  const f=fixture(),dispose=bindWindowControlsOverlay(f.root);
  f.setRect({...valid,width:Infinity});f.change();f.flush();assert.equal(f.attributes.size,0);assert.equal(f.styles.size,0);
  f.setRect(valid);f.change();f.flush();assert.equal(f.attributes.get('data-window-controls-overlay'),'true');dispose();
});

test('resize/geometry events coalesce, narrow windows stack, teardown cancels pending work',()=>{
  const f=fixture(),dispose=bindWindowControlsOverlay(f.root);
  f.win.innerWidth=320;f.setRect({x:80,y:0,width:240,height:32});
  f.win.dispatchEvent(new Event('resize'));f.change();f.change();assert.equal(f.frames.size,1);f.flush();
  assert.equal(f.attributes.get('data-window-controls-overlay-stacked'),'true');
  f.win.innerWidth=1280;f.setRect({x:0,y:0,width:1120,height:24});f.change();f.flush();
  assert.equal(f.attributes.get('data-window-controls-overlay-stacked'),'true','A short native strip must not squeeze app targets');
  f.setRect({x:0,y:0,width:1120,height:48});f.change();f.flush();
  assert.equal(f.attributes.get('data-window-controls-overlay-stacked'),'false');
  f.change();assert.equal(f.frames.size,1);dispose();assert.equal(f.frames.size,0);
  f.change();f.win.dispatchEvent(new Event('resize'));f.flush();assert.equal(f.attributes.size,0);assert.equal(f.styles.size,0);
  // React Strict Mode may bind again immediately after teardown.
  const again=bindWindowControlsOverlay(f.root);assert.equal(f.attributes.get('data-window-controls-overlay'),'true');again();
});

test('native overlay binds to the current presentation root after DOM replacement',async()=>{
  const main=await readFile(new URL('../src/main.jsx',import.meta.url),'utf8');
  assert.ok(main.includes('const [overlayRoot,setOverlayRoot]=useState(null);'));
  assert.ok(main.includes('const setRoot=useCallback(node=>{root.current=node;setOverlayRoot(current=>current===node?current:node)},[]);'));
  assert.ok(main.includes('useLayoutEffect(()=>bindWindowControlsOverlay(overlayRoot),[overlayRoot]);'));
  assert.ok(main.includes('ref={setRoot}'));
  assert.ok(!main.includes('useLayoutEffect(()=>bindWindowControlsOverlay(root.current),[shell.ready,!!state]);'));
});
test('manifest requests WCO before the standalone fallback',async()=>{
  const manifest=JSON.parse(await readFile(new URL('../public/manifest.webmanifest',import.meta.url),'utf8'));
  assert.deepEqual(manifest.display_override,['window-controls-overlay','standalone']);assert.equal(manifest.display,'standalone');
});

test('integrated native chrome omits duplicate brand navigation but keeps the Home control',async()=>{
  const css=await readFile(new URL('../src/window-controls-overlay.css',import.meta.url),'utf8');
  const source=await readFile(new URL('../src/work-shell.jsx',import.meta.url),'utf8');
  const selector='#amp-one[data-window-controls-overlay=true]:not([data-window-controls-overlay-stacked=true]) .a-work-header .a-work-brand';
  const rule=[...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([,head])=>head.trim().endsWith(selector));
  assert.ok(rule,'Only the constrained integrated strip omits the duplicate brand button');
  assert.match(rule[2],/display:\s*none!important/);
  assert.doesNotMatch(rule[2],/font-size|line-height|height:/,'Do not squeeze enlarged brand text into the native strip');
  assert.match(source,/className="a-icon a-work-home-nav"[^]*?aria-label="Home"[^]*?onClick=\{\(\)=>nav\.home\(/);
  assert.match(source,/className="a-brand a-work-brand" data-instance-brand/,'Normal and stacked headers retain instance branding');
});

test('focused Canvas header in canvas-experience.css excludes WCO so WCO chrome background paint is preserved',async()=>{
  const canvasCss=await readFile(new URL('../src/canvas-experience.css',import.meta.url),'utf8');
  const wcoCss=await readFile(new URL('../src/window-controls-overlay.css',import.meta.url),'utf8');
  const canvasRules=[...canvasCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  const focusedBgRule=canvasRules.find(
    ([,head,body])=>head.includes('.a-canvas-panel[data-focused=true] .a-canvas-head')&&/\bbackground\s*:/.test(body),
  );
  assert.ok(focusedBgRule,'canvas-experience.css must style the focused Canvas header');
  assert.ok(
    focusedBgRule[1].includes('#amp-one.a-chat-shell:where(:not([data-window-controls-overlay=true])) .a-canvas-panel[data-focused=true] .a-canvas-head'),
    'canvas-experience.css must wrap the WCO exclusion in :where() so focused touch header stays 48px at specificity (1,4,0)',
  );
  assert.ok(
    !focusedBgRule[1].includes('#amp-one.a-chat-shell:not([data-window-controls-overlay=true])'),
    'canvas-experience.css must not raise specificity above (1,4,0) and override @media(pointer:coarse) 48px focused header height',
  );
  assert.ok(
    !focusedBgRule[1].includes('#amp-one.a-chat-shell .a-canvas-panel[data-focused=true] .a-canvas-head'),
    'canvas-experience.css must not unconditionally override focused Canvas header background under WCO',
  );
  const wcoFocusedRule=[...wcoCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(
    ([,head])=>head.trim()==='#amp-one[data-window-controls-overlay=true] .a-canvas-panel[data-focused=true] .a-canvas-head',
  );
  assert.ok(wcoFocusedRule,'window-controls-overlay.css must define focused Canvas header rule');
  assert.match(wcoFocusedRule[2],/background:\s*var\(--a-chrome-bg,\s*var\(--a-bg\)\)/);
});
