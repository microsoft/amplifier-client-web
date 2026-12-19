import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {Markdown,ensureFocusClearOfSticky,findStickyHeaderPane,shouldBreakoutTable,shouldStickFirstColumn,shouldStickTableHeader} from '../src/markdown.js';
const render=text=>renderToStaticMarkup(React.createElement(Markdown,{text}));
test('assistant and worker Markdown renders headings, code, lists, and GFM tables',()=>{
 const html=render('# Summary\n\n**Ready** with `code`.\n\n- One\n- Two\n\n| Task | Status |\n|---|---|\n| Build | Done |\n\n```python\nprint("hello")\n```');
 for(const fragment of ['<h1>Summary</h1>','<strong>Ready</strong>','<ul>','<table>','<pre>','language-python'])assert.ok(html.includes(fragment),fragment);
});
test('Markdown blocks raw HTML and unsafe URLs, and secures new-window links',()=>{
 const html=render('<script>alert(1)</script>\n\n[Bad](javascript:alert)\n\n[Good](https://example.com)\n\n<img src=x onerror=alert(1)>');
 assert.ok(!html.includes('<script'));assert.ok(!html.includes('<img'));assert.ok(!html.includes('href="javascript:'));
 assert.match(html,/href="https:\/\/example.com"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);
});
test('images require an explicit click instead of fetching remote assets',()=>{
 const html=render('![A diagram](https://example.com/diagram.png)');
 assert.ok(!html.includes('<img'));assert.ok(html.includes('Image: A diagram'));assert.ok(html.includes('href="https://example.com/diagram.png"'));
});

test('reusable writing retains safe Markdown and inert metadata',()=>{
 const html=render(':::writing{variant="document" id="12345"}\n**A draft**\n\n<script>alert(1)</script>\n:::');
 assert.ok(html.includes('Reusable writing'));assert.ok(html.includes('<strong>A draft</strong>'));assert.ok(html.includes('Copy writing'));assert.ok(!html.includes('<script>'));
});

test('user Markdown keeps literal HTML and writing notation as inert text',()=>{
 const html=renderToStaticMarkup(React.createElement(Markdown,{userContent:true,text:'**Hello** <script>alert(1)</script>\n\n:::writing{variant="document" id="12345"}\nDraft\n:::'}));
 assert.ok(html.includes('<strong>Hello</strong>'));assert.ok(html.includes('&lt;script&gt;'));assert.ok(!html.includes('<script'));assert.ok(!html.includes('Copy writing'));assert.ok(html.includes(':::writing'));
});

test('block copy controls are labelled once per code/quote, never inline text',()=>{
 const html=render('Ordinary `inline` paragraph.\n\n```js\nconst x = 1;\n```\n\n    indented\n\n> **Quote**\n');
 assert.equal((html.match(/aria-label="Copy code block"/g)||[]).length,2);
 assert.equal((html.match(/aria-label="Copy quote block"/g)||[]).length,1);
 assert.ok(html.includes('<code>inline</code>'));
 assert.ok(html.includes('aria-live="polite"'));
 assert.ok(!html.includes('data-copy-text'));
 assert.equal((render('Only `inline` text.').match(/data-copy-block/g)||[]).length,0);
});

test('Canvas pre overrides retain one shared copy control and safe source spans',()=>{
 const html=renderToStaticMarkup(React.createElement(Markdown,{text:'Before **bold**.\n\n```dot\ndigraph { a -> b }\n```',mapSource:true,
  overrides:{pre:({children})=>React.createElement('div',{className:'custom-preview'},children)}}));
 assert.equal((html.match(/aria-label="Copy code block"/g)||[]).length,1);
 assert.ok(html.includes('custom-preview'));
 assert.ok(html.includes('data-canvas-source-start'));
});

test('writing keeps its own toolbar without adding a second whole-writing copy',()=>{
 const html=render(':::writing{variant="document" id="12345"}\nA reusable paragraph.\n\n```txt\nAn inner block\n```\n:::');
 assert.equal((html.match(/>Copy writing</g)||[]).length,1);
 assert.equal((html.match(/aria-label="Copy code block"/g)||[]).length,1);
 assert.equal((html.match(/aria-label="Copy quote block"/g)||[]).length,0);
});

test('list-contained blocks and tables each have one enabled, explicitly scoped control',()=>{
 const html=render('- Item\n\n  ```txt\n  content\n  ```\n\n  > **quoted**\n\n  | Left | Right |\n  |:---|---:|\n  |a\\|b|α😀|\n\nNeighbor `inline`.');
 for(const label of ['Copy code block','Copy quote block','Copy Markdown source']){
  assert.equal((html.match(new RegExp(`aria-label="${label}"`,'g'))||[]).length,1);
  assert.ok(!html.includes(`disabled="" aria-label="${label}"`));
 }
 assert.ok(html.includes('a-table-scroll'));assert.ok(html.includes('<code>inline</code>'));
 assert.ok(!html.includes('Exact block copy inside lists is not available.'));
});
test('table copy wrappers preserve Canvas text source spans including writing offsets',()=>{
 const table='| Left | Right |\r\n| :--- | ---: |\r\n| a\\|b | **α😀** |\r\n';
 const before=':::writing{variant="document" id="12345"}\nA draft\n:::\n\n';
 const text=before+table;
 const html=renderToStaticMarkup(React.createElement(Markdown,{text,mapSource:true}));
 const start=text.indexOf('α😀'),end=start+'α😀'.length;
 assert.ok(html.includes(`data-canvas-source-start="${start}" data-canvas-source-end="${end}"`));
 assert.equal((html.match(/aria-label="Copy Markdown source"/g)||[]).length,1);
 assert.ok(html.includes('a-table-scroll'));
});
test('custom table renderer retains exactly one raw-source control',()=>{
 const html=renderToStaticMarkup(React.createElement(Markdown,{text:'| One |\n|---|\n|two|',overrides:{
  table:({children})=>React.createElement('table',{'data-custom-table':true},children)
 }}));
 assert.equal((html.match(/aria-label="Copy Markdown source"/g)||[]).length,1);
 assert.ok(html.includes('data-custom-table'));
});

test('native table headers, GFM alignment and safe inline content survive the scroll wrapper',()=>{
 const html=render('| Left | Center | Right |\n|:---|:---:|---:|\n|a\\|b|`code`|[safe](https://example.test)|\n|[bad](javascript:alert)|**bold**|*emphasis*|');
 assert.match(html,/<thead>/);assert.match(html,/<tbody>/);
 for(const align of ['left','center','right'])assert.match(html,new RegExp(`<th scope="col" style="text-align:${align}">`));
 assert.match(html,/a\|b/);assert.match(html,/<code>code<\/code>/);
 assert.match(html,/<strong>bold<\/strong>/);assert.match(html,/<em>emphasis<\/em>/);
 assert.doesNotMatch(html,/href="javascript:/);
 assert.match(html,/class="a-table-scroll" tabindex="-1"/);
 assert.doesNotMatch(html,/role="region"|aria-label="Scrollable table"/,'SSR does not invent overflow measurements');
});

test('empty GFM headers keep native column header cells',()=>{
 const html=render('| | |\n|---|---|\n|a|b|');
 assert.equal((html.match(/<th scope="col">/g)||[]).length,2);
 assert.equal((html.match(/aria-label="Copy Markdown source"/g)||[]).length,1);
});

test('overflow focusability follows resize and replacement, cleans observers, and copies exact table bytes',async()=>{
 const {default:Renderer,act}=await import('react-test-renderer');
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const original=Object.getOwnPropertyDescriptor(globalThis,'navigator'),writes=[],observers=[],listeners=new Set();
 const element={scrollWidth:200,clientWidth:400,firstElementChild:{},ownerDocument:{defaultView:{
  ResizeObserver:class{constructor(callback){this.callback=callback;this.targets=[];observers.push(this)}observe(node){this.targets.push(node)}disconnect(){this.disconnected=true}},
  addEventListener:(type,fn)=>listeners.add(fn),removeEventListener:(type,fn)=>listeners.delete(fn),
 }}};
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{clipboard:{writeText:async value=>writes.push(value)}}});
 const source='| Left | Right |\r\n| :--- | ---: |\r\n| a\\|b | **α😀** |\r\n';
 let renderer;
 try{
  await act(async()=>{renderer=Renderer.create(React.createElement(Markdown,{text:source}),{createNodeMock:node=>node.props.className==='a-table-scroll'?element:null})});
  const viewport=()=>renderer.root.findByProps({className:'a-table-scroll'});
  assert.equal(viewport().props.tabIndex,-1);assert.equal(viewport().props.role,undefined);
  assert.deepEqual(observers.at(-1).targets,[element,element.firstElementChild]);
  element.scrollWidth=800;
  await act(async()=>observers.at(-1).callback());
  assert.equal(viewport().props.tabIndex,0);assert.equal(viewport().props['aria-label'],'Scrollable table');
  element.clientWidth=1000;
  await act(async()=>observers.at(-1).callback());
  assert.equal(viewport().props.tabIndex,-1);
  await act(async()=>renderer.root.findByProps({'aria-label':'Copy Markdown source'}).props.onClick());
  assert.deepEqual(writes,[source]);
  assert.equal(renderer.root.findByProps({role:'status'}).props.children,'Copied.');
  element.scrollWidth=1500;
  await act(async()=>renderer.update(React.createElement(Markdown,{text:source.replace('a\\|b','updated')})));
  assert.equal(viewport().props.tabIndex,0,'content replacement is remeasured');
  await act(async()=>renderer.unmount());renderer=null;
  assert.ok(observers.every(row=>row.disconnected));assert.equal(listeners.size,0);
 }finally{
  if(renderer)await act(async()=>renderer.unmount());
  if(original)Object.defineProperty(globalThis,'navigator',original);else delete globalThis.navigator;
 }
});

test('table cells render <br> and HTML bullet/ordered lists cleanly while blocking unsafe HTML',()=>{
 const html=render('| Aspect | Details | List |\n|---|---|---|\n| Triggers | • **Initial:** Turn 1<br>• **Refresh:** Every 5 turns<br/>• **Manual:** Button | <ul><li>**Scan:** 15s</li><li>**Batch:** `2`</li></ul> |\n| Steps | <ol><li>First</li><li>Second</li></ol> | <script>alert(1)</script><sup onclick="x()">nope</sup> |');
 assert.equal((html.match(/<br\/>/g)||[]).length,2);
 assert.match(html,/<ul><li><strong>Scan:<\/strong> 15s<\/li><li><strong>Batch:<\/strong> <code>2<\/code><\/li><\/ul>/);
 assert.match(html,/<ol><li>First<\/li><li>Second<\/li><\/ol>/);
 assert.ok(!html.includes('<script'));assert.ok(!html.includes('onclick'));
});

test('safe inline HTML, non-HTML generics, single-tilde ranges, and unique footnote IDs render cleanly',()=>{
 const html=render('2<sup>10</sup> H<sub>2</sub>O <kbd>Cmd</kbd>+<kbd>K</kbd> <mark>note</mark>\n\n<details><summary>Details</summary>\n\nInside **bold**.\n\n</details>\n\nUse Vec<T>, Map<K, V>, and <session_id> (~50ms to ~200ms, ~~removed~~).');
 assert.ok(html.includes('2<sup>10</sup>'));
 assert.ok(html.includes('H<sub>2</sub>O'));
 assert.ok(html.includes('<kbd>Cmd</kbd>+<kbd>K</kbd>'));
 assert.ok(html.includes('<mark>note</mark>'));
 assert.match(html,/<details><summary>Details<\/summary><p>Inside <strong>bold<\/strong>\.<\/p><\/details>/);
 assert.ok(html.includes('Vec&lt;T&gt;'));
 assert.ok(html.includes('&lt;session_id&gt;'));
 assert.ok(html.includes('~50ms to ~200ms'));
 assert.ok(!html.includes('<del>50ms to </del>'));
 assert.ok(html.includes('<del>removed</del>'));
 const twoMessages=renderToStaticMarkup(React.createElement(React.Fragment,null,
  React.createElement(Markdown,{text:'First[^1]\n\n[^1]: Note one'}),
  React.createElement(Markdown,{text:'Second[^1]\n\n[^1]: Note two'})));
 const fnIds=[...twoMessages.matchAll(/id="([^"]*fn-1)"/g)].map(m=>m[1]);
 assert.equal(fnIds.length,2);
 assert.notEqual(fnIds[0],fnIds[1],'separate messages must not share footnote DOM IDs');
});

test('formatted copy shares safe inline HTML and single-tilde rules with the viewer',async()=>{
 const {readFileSync}=await import('node:fs');
 const formattedCopySource=readFileSync(new URL('../src/formatted-copy.jsx',import.meta.url),'utf8');
 assert.match(formattedCopySource,/from '\.\/markdown-plugins\.js'/);
 assert.match(formattedCopySource,/\[remarkGfm,GFM_OPTIONS\],remarkSafeHtml/);
 assert.match(formattedCopySource,/'sup','sub','kbd','details','summary'/);
});

test('wide table breakout requires genuine margin headroom and keeps hysteresis against oscillation',()=>{
 // Full-width or narrow-pane layouts where breakout cannot widen the table past 26px frame chrome must stay off.
 assert.equal(shouldBreakoutTable({topLevelAssistant:true,proseWidth:1364,breakoutWidth:1240,tableWidth:1364,colCount:5,prevWide:false}),false);
 assert.equal(shouldBreakoutTable({topLevelAssistant:true,proseWidth:784,breakoutWidth:784,tableWidth:784,colCount:5,prevWide:false}),false);
 assert.equal(shouldBreakoutTable({topLevelAssistant:true,proseWidth:792,breakoutWidth:824,tableWidth:792,colCount:5,prevWide:false}),false);

 // Genuine unused side margin activates breakout for wide tables and keeps narrow tables in-column.
 assert.equal(shouldBreakoutTable({topLevelAssistant:true,proseWidth:792,breakoutWidth:1240,tableWidth:792,colCount:5,prevWide:false}),true);
 assert.equal(shouldBreakoutTable({topLevelAssistant:true,proseWidth:792,breakoutWidth:1240,tableWidth:320,colCount:5,prevWide:false}),false);
 assert.equal(shouldBreakoutTable({topLevelAssistant:true,proseWidth:792,breakoutWidth:1240,tableWidth:860,colCount:2,prevWide:false}),true);

 // Hysteresis band (20px) absorbs a 15-17px classic vertical scrollbar appearing or disappearing.
 assert.equal(shouldBreakoutTable({topLevelAssistant:true,proseWidth:792,breakoutWidth:840,tableWidth:792,colCount:3,prevWide:false}),true);
 assert.equal(shouldBreakoutTable({topLevelAssistant:true,proseWidth:792,breakoutWidth:823,tableWidth:797,colCount:3,prevWide:true}),true);
 assert.equal(shouldBreakoutTable({topLevelAssistant:true,proseWidth:792,breakoutWidth:819,tableWidth:793,colCount:3,prevWide:true}),false);
 assert.equal(shouldBreakoutTable({topLevelAssistant:true,proseWidth:792,breakoutWidth:836,tableWidth:792,colCount:3,prevWide:false}),false);

 // Non-top-level or non-assistant tables never claim breakout.
 assert.equal(shouldBreakoutTable({topLevelAssistant:false,proseWidth:792,breakoutWidth:1240,tableWidth:792,colCount:5,prevWide:false}),false);
});

test('MarkdownTable observes conversation width changes and never oscillates in full-width mode',async()=>{
 const {default:Renderer,act}=await import('react-test-renderer');
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const observers=[];
 const conversation={clientWidth:1440};
 const messages={clientWidth:1440};
 const prose={clientWidth:1364,classList:{contains:name=>name==='a-markdown'}};
 const assistant={};
 const frame={
  parentElement:prose,
  closest:selector=>selector==='.a-conversation[data-chat-width]'?conversation:selector==='.a-message.a-assistant'?assistant:null,
 };
 const tableEl={scrollWidth:1364};
 const element={
  clientWidth:1364,
  scrollWidth:1364,
  firstElementChild:tableEl,
  querySelectorAll:()=>[{},{},{}],
  querySelector:()=>({getBoundingClientRect:()=>({width:120})}),
  closest:selector=>selector==='.a-table-frame'?frame:selector==='.a-messages'?messages:null,
  ownerDocument:{defaultView:{
   ResizeObserver:class{constructor(callback){this.callback=callback;this.targets=[];observers.push(this)}observe(node){this.targets.push(node)}disconnect(){this.disconnected=true}},
   addEventListener(){},removeEventListener(){},
  }},
 };
 const source='| A | B | C |\n|---|---|---|\n| 1 | 2 | 3 |\n';
 let renderer;
 try{
  await act(async()=>{renderer=Renderer.create(React.createElement(Markdown,{text:source}),{createNodeMock:node=>node.props.className==='a-table-scroll'?element:null})});
  const tableFrame=()=>renderer.root.findByProps({className:'a-block-copy a-copy-frame a-table-frame'});
  assert.deepEqual(observers.at(-1).targets,[element,tableEl,prose,conversation]);
  assert.equal(tableFrame().props['data-wide'],undefined,'full-width table does not enable breakout');

  // Switch to fixed reading column with ample margins: breaks out once and stays stable.
  prose.clientWidth=792;element.clientWidth=792;element.scrollWidth=792;tableEl.scrollWidth=792;
  await act(async()=>observers.at(-1).callback());
  assert.equal(tableFrame().props['data-wide'],'true','wide-margin table enables breakout');

  // Opening a side panel shrinks available width so breakout no longer widens the table: cleanly exits.
  conversation.clientWidth=860;messages.clientWidth=860;prose.clientWidth=784;
  await act(async()=>observers.at(-1).callback());
  assert.equal(tableFrame().props['data-wide'],undefined,'shrinking conversation disables breakout');
 }finally{
  if(renderer)await act(async()=>renderer.unmount());
 }
});

test('shouldStickFirstColumn enforces compact width, remaining reading space, and non-empty cells',()=>{
 // Comfortable desktop/tablet horizontal scroll with compact col 1.
 assert.equal(shouldStickFirstColumn({overflow:true,colCount:5,firstCellWidth:140,viewportWidth:800}),true);
 // Narrow pane where col 1 leaves >= 240px and stays <= 30%.
 assert.equal(shouldStickFirstColumn({overflow:true,colCount:3,firstCellWidth:100,viewportWidth:380}),true);
 // Narrow pane where col 1 exceeds 30% or leaves < 240px reading width.
 assert.equal(shouldStickFirstColumn({overflow:true,colCount:3,firstCellWidth:130,viewportWidth:360}),false);
 assert.equal(shouldStickFirstColumn({overflow:true,colCount:2,firstCellWidth:90,viewportWidth:320}),false);
 // Wide pane where col 1 exceeds the 240px absolute ceiling.
 assert.equal(shouldStickFirstColumn({overflow:true,colCount:5,firstCellWidth:260,viewportWidth:1200}),false);
 // Non-overflowing, single-column, or empty first-column tables never stick.
 assert.equal(shouldStickFirstColumn({overflow:false,colCount:5,firstCellWidth:120,viewportWidth:800}),false);
 assert.equal(shouldStickFirstColumn({overflow:true,colCount:1,firstCellWidth:120,viewportWidth:800}),false);
 assert.equal(shouldStickFirstColumn({overflow:true,colCount:5,firstCellWidth:120,viewportWidth:800,hasFirstColContent:false}),false);
});

test('shouldStickTableHeader enforces pane height floor, 20% header share, and non-empty headers',()=>{
 // Motivating case: ~80px 3-line header in ~670px pane (~12%).
 assert.equal(shouldStickTableHeader({paneHeight:670,headerHeight:80,colCount:5,bodyRowCount:4}),true);
 // Cramped pane (< 360px, e.g., Settings tool output or compact inline preview).
 assert.equal(shouldStickTableHeader({paneHeight:300,headerHeight:40,colCount:4,bodyRowCount:10}),false);
 // Tall header eating > 20% of a 400px pane.
 assert.equal(shouldStickTableHeader({paneHeight:400,headerHeight:85,colCount:4,bodyRowCount:10}),false);
 // Compact 1-line header in a 400px pane (10%) fits cleanly.
 assert.equal(shouldStickTableHeader({paneHeight:400,headerHeight:40,colCount:4,bodyRowCount:10}),true);
 // Empty headers or single-row tables never stick.
 assert.equal(shouldStickTableHeader({paneHeight:700,headerHeight:40,colCount:4,bodyRowCount:10,hasHeaderContent:false}),false);
 assert.equal(shouldStickTableHeader({paneHeight:700,headerHeight:40,colCount:4,bodyRowCount:1}),false);
});

test('findStickyHeaderPane opts in vertical reading panes and excludes cramped or nested scroll containers',()=>{
 const view={getComputedStyle:node=>({overflowY:node.overflowY||'visible'})};
 const messages={selector:'.a-messages'};
 const assistant={parentElement:messages};
 const tableScroll={
  parentElement:assistant,
  closest:sel=>sel.includes('.a-messages')?messages:null,
 };
 assert.equal(findStickyHeaderPane(tableScroll,view),messages,'top-level message table resolves .a-messages');

 // Intermediate scroll/clip ancestor (e.g. .a-execution-turn or .a-execution-summary) opts out.
 const nestedScroll={parentElement:messages,overflowY:'auto'};
 const nestedTable={parentElement:nestedScroll,closest:sel=>sel.includes('.a-messages')?messages:null};
 assert.equal(findStickyHeaderPane(nestedTable,view),null,'intermediate scroll container disables sticky header');

 // Explicitly excluded ancestor (e.g. .a-execution-payload) opts out.
 const execTable={parentElement:assistant,closest:sel=>sel.includes('.a-messages')?messages:sel.includes('.a-execution-payload')?{}:null};
 assert.equal(findStickyHeaderPane(execTable,view),null,'execution payload disables sticky header');
});

test('ensureFocusClearOfSticky protects tbody + thead keyboard focus vertically and horizontally (LTR + RTL) without jumping on container/pointer focus',()=>{
 const firstCell={getBoundingClientRect:()=>({left:0,right:120}),contains:()=>false};
 const row={firstElementChild:firstCell};
 const col2Cell={parentElement:row};
 const headFirstCell={getBoundingClientRect:()=>({left:0,right:120}),contains:()=>false};
 const headCol2Cell={parentElement:{firstElementChild:headFirstCell}};
 const th={getBoundingClientRect:()=>({bottom:140})};
 const obscuredLink={
  closest:()=>col2Cell,
  getBoundingClientRect:()=>({top:96,left:60,right:110}),
  matches:sel=>sel===':focus'||sel===':focus-visible',
 };
 const headerCol2Link={
  closest:()=>headCol2Cell,
  getBoundingClientRect:()=>({top:10,left:60,right:110}),
  matches:sel=>sel===':focus'||sel===':focus-visible',
 };
 const pointerLink={
  closest:()=>col2Cell,
  getBoundingClientRect:()=>({top:96,left:60,right:110}),
  matches:sel=>sel===':focus',
 };
 const col1Link={
  closest:()=>firstCell,
  getBoundingClientRect:()=>({top:180,left:10,right:90}),
  matches:sel=>sel===':focus'||sel===':focus-visible',
 };
 const tbody={contains:node=>node===obscuredLink||node===pointerLink||node===col1Link};
 const thead={contains:node=>node===headerCol2Link};
 const container={querySelector:sel=>sel==='tbody'?tbody:sel==='thead'?thead:sel==='thead th'?th:null,getBoundingClientRect:()=>({top:-500,left:0,right:800})};
 const scrollPane={
  scrollTop:400,scrollLeft:200,
  ownerDocument:{defaultView:{getComputedStyle:()=>({direction:'ltr'})}},
 };

 // Container/scrollPane focus or pointer click never shifts scroll position.
 ensureFocusClearOfSticky(scrollPane,container,scrollPane,{vertical:true,horizontal:true});
 ensureFocusClearOfSticky(scrollPane,container,container,{vertical:true,horizontal:true});
 ensureFocusClearOfSticky(scrollPane,container,pointerLink,{vertical:true,horizontal:true});
 assert.equal(scrollPane.scrollTop,400,'container or pointer focus must not shift scrollTop');
 assert.equal(scrollPane.scrollLeft,200,'container or pointer focus must not shift scrollLeft');

 // Keyboard-visible focus inside tbody clears both pinned header and pinned first column (LTR).
 ensureFocusClearOfSticky(scrollPane,container,obscuredLink,{vertical:true,horizontal:true});
 assert.equal(scrollPane.scrollTop,400-(140-96+8),'nudges scrollTop 8px below pinned header');
 assert.equal(scrollPane.scrollLeft,200-(120-60+8),'nudges scrollLeft 8px right of pinned col 1 in LTR');

 // Keyboard-visible focus on a link in thead col 2+ clears pinned col 1 horizontally without changing scrollTop.
 scrollPane.scrollTop=300;
 scrollPane.scrollLeft=200;
 ensureFocusClearOfSticky(scrollPane,container,headerCol2Link,{vertical:true,horizontal:true});
 assert.equal(scrollPane.scrollTop,300,'header link focus must not nudge scrollTop');
 assert.equal(scrollPane.scrollLeft,200-(120-60+8),'header link focus clears pinned col 1 horizontally');

 // Column 1 itself is not horizontally nudged.
 const leftAfter=scrollPane.scrollLeft;
 ensureFocusClearOfSticky(scrollPane,container,col1Link,{horizontal:true});
 assert.equal(scrollPane.scrollLeft,leftAfter);

 // RTL horizontal clearance increases negative scrollLeft toward 0 (inline-start edge on right).
 const rtlFirst={getBoundingClientRect:()=>({left:680,right:800}),contains:()=>false};
 const rtlCol2={parentElement:{firstElementChild:rtlFirst}};
 const rtlLink={closest:()=>rtlCol2,getBoundingClientRect:()=>({top:200,left:650,right:740}),matches:()=>true};
 const rtlPane={scrollTop:0,scrollLeft:-200,ownerDocument:{defaultView:{getComputedStyle:()=>({direction:'rtl'})}}};
 const rtlContainer={querySelector:sel=>sel==='tbody'?{contains:node=>node===rtlLink}:null};
 ensureFocusClearOfSticky(rtlPane,rtlContainer,rtlLink,{horizontal:true});
 assert.equal(rtlPane.scrollLeft,-200+(740-680+8),'nudges RTL scrollLeft toward 0 to clear pinned right col 1');
});
