import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import TestRenderer,{act} from 'react-test-renderer';
import {Markdown} from '../src/markdown.js';
import {
 InlineMermaidBlock,
 MERMAID_MAX_CHARS,
 MERMAID_THEME_VARIABLES,
 cleanMermaidSvg,
 extractMermaidAccessibleName,
 extractMermaidCodeInfo,
 isMermaidLanguage,
 mermaidConfig,
 mermaidSvgDataUri,
 resolveMermaidScheme,
} from '../src/mermaid-diagram.js';

const renderAssistant=text=>renderToStaticMarkup(React.createElement(Markdown,{text,inlineMermaid:true}));
const renderDefault=text=>renderToStaticMarkup(React.createElement(Markdown,{text}));
const identitySanitize=svg=>svg;

async function flush(){
 await act(async()=>{
  await Promise.resolve();
  await Promise.resolve();
 });
}

test('isMermaidLanguage matches mermaid fence classes case-insensitively and ignores other languages',()=>{
 assert.equal(isMermaidLanguage('language-mermaid'),true);
 assert.equal(isMermaidLanguage('hljs language-Mermaid'),true);
 assert.equal(isMermaidLanguage('language-MERMAID'),true);
 assert.equal(isMermaidLanguage('language-mermaid-extra'),false);
 assert.equal(isMermaidLanguage('language-javascript'),false);
 assert.equal(isMermaidLanguage(''),false);
 assert.equal(isMermaidLanguage(undefined),false);
});

test('extractMermaidCodeInfo extracts fenced mermaid code text and ignores non-mermaid blocks',()=>{
 const mermaidCode=React.createElement('code',{className:'language-mermaid'},'flowchart LR\nA-->B\n');
 const extracted=extractMermaidCodeInfo(mermaidCode);
 assert.ok(extracted);
 assert.equal(extracted.source,'flowchart LR\nA-->B');
 assert.equal(extractMermaidCodeInfo(React.createElement('code',{className:'language-js'},'const x=1;\n')),null);
 assert.equal(extractMermaidCodeInfo(React.createElement('span',null,'mermaid')),null);
});

test('extractMermaidAccessibleName extracts accTitle, frontmatter title, diagram title, and falls back cleanly',()=>{
 assert.equal(
  extractMermaidAccessibleName('flowchart LR\n  accTitle: Order Checkout Flow\n  A --> B'),
  'Order Checkout Flow'
 );
 assert.equal(
  extractMermaidAccessibleName('---\ntitle: "Request Lifecycle"\n---\nflowchart LR\n  A --> B'),
  'Request Lifecycle'
 );
 assert.equal(
  extractMermaidAccessibleName('pie title Pets adopted by volunteers\n  "Dogs" : 386'),
  'Pets adopted by volunteers'
 );
 assert.equal(
  extractMermaidAccessibleName('gantt\n  title Release Schedule\n  section Core'),
  'Release Schedule'
 );
 assert.equal(
  extractMermaidAccessibleName('flowchart LR\n  %% title: ignored comment\n  A --> B'),
  'Mermaid diagram'
 );
 assert.equal(
  extractMermaidAccessibleName('flowchart LR\n  A --> B'),
  'Mermaid diagram'
 );
});

test('mermaidConfig provides distinct light and dark theme variables with strict security and secure directive lock',()=>{
 const light=mermaidConfig('light');
 const dark=mermaidConfig('dark');
 assert.equal(light.securityLevel,'strict');
 assert.equal(dark.securityLevel,'strict');
 assert.ok(light.secure.includes('themeCSS'));
 assert.ok(light.secure.includes('fontFamily'));
 assert.ok(dark.secure.includes('themeCSS'));
 assert.ok(dark.secure.includes('fontFamily'));
 assert.equal(light.startOnLoad,false);
 assert.equal(dark.startOnLoad,false);
 assert.equal(light.suppressErrorRendering,true);
 assert.equal(dark.suppressErrorRendering,true);
 assert.equal(light.htmlLabels,false);
 assert.equal(dark.htmlLabels,false);
 assert.equal(light.maxTextSize,MERMAID_MAX_CHARS);
 assert.equal(dark.maxTextSize,MERMAID_MAX_CHARS);
 assert.equal(dark.themeVariables.darkMode,true);
 assert.notEqual(light.themeVariables.primaryColor,dark.themeVariables.primaryColor);
 assert.notEqual(light.themeVariables.primaryTextColor,dark.themeVariables.primaryTextColor);
 assert.notEqual(light.themeVariables.lineColor,dark.themeVariables.lineColor);
 assert.deepEqual(light.themeVariables,{...MERMAID_THEME_VARIABLES.light});
 assert.deepEqual(dark.themeVariables,{...MERMAID_THEME_VARIABLES.dark});
});

test('resolveMermaidScheme respects #amp-one data-theme-scheme, computed color-scheme, and matchMedia',()=>{
 const makeNode=(attr,computed,prefersDark)=>({
  closest:selector=>selector==='#amp-one'?{getAttribute:name=>name==='data-theme-scheme'?attr:null}:null,
  ownerDocument:{
   getElementById:()=>null,
   defaultView:{
    getComputedStyle:()=>({colorScheme:computed}),
    matchMedia:()=>({matches:prefersDark}),
   },
  },
 });
 assert.equal(resolveMermaidScheme(makeNode('dark','light',false)),'dark');
 assert.equal(resolveMermaidScheme(makeNode('light','dark',true)),'light');
 assert.equal(resolveMermaidScheme(makeNode(null,'dark',false)),'dark');
 assert.equal(resolveMermaidScheme(makeNode(null,'light',true)),'light');
 assert.equal(resolveMermaidScheme(makeNode(null,'light dark',true)),'dark');
 assert.equal(resolveMermaidScheme(makeNode(null,'normal',false)),'light');
});

test('Markdown scopes inline Mermaid strictly to assistant opt-in and requires affirmative fence closure',()=>{
 const closedHtml=renderAssistant('Intro\n\n```mermaid\nflowchart LR\n  A[Start] --> B[End]\n```\n\nOutro');
 assert.ok(closedHtml.includes('a-mermaid-frame'));
 assert.ok(closedHtml.includes('>Diagram<'));
 assert.ok(!closedHtml.includes('>Mermaid<'));
 assert.ok(closedHtml.includes('Copy diagram source'));
 assert.ok(closedHtml.includes('A[Start] --&gt; B[End]'));

 const streamingHtml=renderAssistant('Streaming...\n\n```mermaid\nflowchart LR\n  A[Start] --> B');
 assert.ok(streamingHtml.includes('data-mermaid-state="streaming"'));
 assert.ok(!streamingHtml.includes('a-mermaid-toolbar'));
 assert.ok(streamingHtml.includes('Copy code block'));

 const regularCodeHtml=renderAssistant('```javascript\nconst a = 1;\n```');
 assert.ok(!regularCodeHtml.includes('a-mermaid-frame'));
 assert.ok(!regularCodeHtml.includes('a-mermaid-fallback'));

 // Default Markdown (e.g. raw tool output / execution summaries) must NOT render inline Mermaid.
 const defaultToolHtml=renderDefault('```mermaid\nflowchart LR\n  A --> B\n```');
 assert.ok(!defaultToolHtml.includes('a-mermaid-frame'));
 assert.ok(!defaultToolHtml.includes('a-mermaid-fallback'));

 // User messages must NOT render inline Mermaid even if inlineMermaid is set.
 const userMermaidHtml=renderToStaticMarkup(React.createElement(Markdown,{
  text:'```mermaid\nflowchart LR\n  A --> B\n```',
  userContent:true,
  inlineMermaid:true,
 }));
 assert.ok(!userMermaidHtml.includes('a-mermaid-frame'));
});

test('InlineMermaidBlock renders isolated data-URI img, toggles Diagram/Source, requires closed===true, and falls back gracefully',async()=>{
 const calls=[];
 const fakeRender=async(source,scheme)=>{
  calls.push({source,scheme});
  if(source.includes('INVALID'))throw new Error('Syntax error in text');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 40"><rect width="120" height="40"/><text x="10" y="24">${scheme}:rendered</text></svg>`;
 };
 const source='flowchart LR\n  accTitle: Checkout Pipeline\n  A --> B';
 const codeChild=React.createElement('code',{className:'language-mermaid'},source+'\n');
 let renderer;
 await act(async()=>{
  renderer=TestRenderer.create(React.createElement(InlineMermaidBlock,{
   source,
   closed:true,
   copyPayload:{text:source+'\n'},
   preProps:{},
   renderSvg:fakeRender,
   sanitizeSvg:identitySanitize,
  },codeChild));
 });
 await flush();
 assert.equal(calls.length,1);
 assert.equal(calls[0].source,source);

 const stage=renderer.root.findByProps({className:'a-mermaid-stage'});
 assert.equal(stage.props.dangerouslySetInnerHTML,undefined,'Must never inject SVG via dangerouslySetInnerHTML');
 const img=stage.findByType('img');
 assert.equal(img.props.alt,'Checkout Pipeline');
 assert.ok(img.props.src.startsWith('data:image/svg+xml;charset=utf-8,'));
 assert.match(decodeURIComponent(img.props.src),/<svg[\s>]/);
 assert.match(decodeURIComponent(img.props.src),/rendered/);

 const label=renderer.root.findByProps({className:'a-mermaid-label'});
 assert.equal(label.children.join(''),'Diagram');

 const buttons=renderer.root.findAllByType('button');
 const diagramBtn=buttons.find(b=>b.children.includes('Diagram'));
 const sourceBtn=buttons.find(b=>b.children.includes('Source'));
 assert.ok(diagramBtn&&sourceBtn,'Diagram and Source toggle buttons must be rendered');
 assert.equal(diagramBtn.props['aria-pressed'],true);
 assert.equal(sourceBtn.props['aria-pressed'],false);

 await act(async()=>{sourceBtn.props.onClick()});
 assert.equal(renderer.root.findAllByProps({className:'a-mermaid-stage'}).length,0);
 assert.equal(renderer.root.findAllByType('pre').length,1);
 assert.equal(sourceBtn.props['aria-pressed'],true);

 await act(async()=>{diagramBtn.props.onClick()});
 assert.equal(renderer.root.findAllByProps({className:'a-mermaid-stage'}).length,1);
 assert.equal(diagramBtn.props['aria-pressed'],true);

 // Omitted / undefined closed prop must stay in streaming fallback and not invoke renderer.
 const unknownClosureCalls=[];
 await act(async()=>{
  renderer.update(React.createElement(InlineMermaidBlock,{
   source:'flowchart LR\nA -->',
   copyPayload:{unavailable:'Exact block source is unavailable.'},
   preProps:{},
   renderSvg:async s=>{unknownClosureCalls.push(s);return '<svg/>'},
   sanitizeSvg:identitySanitize,
  },React.createElement('code',{className:'language-mermaid'},'flowchart LR\nA -->')));
 });
 await flush();
 assert.equal(unknownClosureCalls.length,0);
 assert.equal(renderer.root.findAllByProps({'data-mermaid-state':'streaming'}).length,1);
 assert.equal(renderer.root.findAllByType('pre').length,1);

 // Malformed mermaid block must gracefully fall back to the readable code block.
 const badSource='flowchart LR\nINVALID --> [';
 await act(async()=>{
  renderer.update(React.createElement(InlineMermaidBlock,{
   source:badSource,
   closed:true,
   copyPayload:{text:badSource+'\n'},
   preProps:{},
   renderSvg:fakeRender,
   sanitizeSvg:identitySanitize,
  },React.createElement('code',{className:'language-mermaid'},badSource+'\n')));
 });
 await flush();
 assert.equal(renderer.root.findAllByProps({'data-mermaid-state':'fallback'}).length,1);
 assert.equal(renderer.root.findAllByProps({className:'a-mermaid-stage'}).length,0);
 assert.equal(renderer.root.findAllByType('pre').length,1);
 assert.equal(renderer.root.findByType('code').props.children,badSource+'\n');
 await act(async()=>{renderer.unmount()});
});

test('InlineMermaidBlock preserves controls and previous image while a theme-only rerender is pending',async()=>{
 let resolveDark;
 let renderCount=0;
 const controlledRender=(source,scheme)=>new Promise(resolve=>{
  renderCount++;
  const svg=`<svg xmlns="http://www.w3.org/2000/svg"><text>${scheme}</text></svg>`;
  if(renderCount===1){resolve(svg);return}
  resolveDark=()=>resolve(svg);
 });
 const source='flowchart LR\nA --> B';
 const codeChild=React.createElement('code',{className:'language-mermaid'},source+'\n');
 let renderer;
 await act(async()=>{
  renderer=TestRenderer.create(React.createElement(InlineMermaidBlock,{
   source,
   closed:true,
   copyPayload:{text:source+'\n'},
   preProps:{},
   renderSvg:controlledRender,
   sanitizeSvg:identitySanitize,
  },codeChild));
 });
 await flush();
 const firstImg=renderer.root.findByType('img');
 const initialSrc=firstImg.props.src;
 assert.ok(initialSrc.startsWith('data:image/svg+xml;charset=utf-8,'));

 // Trigger a re-render with a new renderSvg reference simulating a theme change in flight
 const pendingRender=()=>new Promise(resolve=>{
  resolveDark=()=>resolve('<svg xmlns="http://www.w3.org/2000/svg"><text>dark-updated</text></svg>');
 });
 await act(async()=>{
  renderer.update(React.createElement(InlineMermaidBlock,{
   source,
   closed:true,
   copyPayload:{text:source+'\n'},
   preProps:{},
   renderSvg:pendingRender,
   sanitizeSvg:identitySanitize,
  },codeChild));
 });
 // While pending: controls and previous image MUST stay mounted (no flash to <pre>).
 assert.equal(renderer.root.findAllByProps({className:'a-mermaid-view-switch'}).length,1,'Controls must remain mounted while pending');
 assert.equal(renderer.root.findAllByType('pre').length,0,'Must not flash back to raw <pre> while pending');
 assert.equal(renderer.root.findByType('img').props.src,initialSrc,'Previous diagram image must remain visible while pending');

 await act(async()=>{resolveDark()});
 await flush();
 assert.match(decodeURIComponent(renderer.root.findByType('img').props.src),/dark-updated/);
 await act(async()=>{renderer.unmount()});
});

test('cleanMermaidSvg fails closed without a DOM and mermaidSvgDataUri normalizes percentage SVG dimensions from viewBox',()=>{
 assert.equal(cleanMermaidSvg('<svg><script>alert(1)</script></svg>'),'');
 assert.equal(mermaidSvgDataUri('<svg/>',cleanMermaidSvg),null);
 assert.equal(mermaidSvgDataUri('<div>not svg</div>',identitySanitize),null);
 const uri=mermaidSvgDataUri('<svg width="100%" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 205.6 62"><rect/></svg>',identitySanitize);
 assert.ok(uri.startsWith('data:image/svg+xml;charset=utf-8,'));
 const decoded=decodeURIComponent(uri.slice('data:image/svg+xml;charset=utf-8,'.length));
 assert.match(decoded,/width="206"/);
 assert.match(decoded,/height="62"/);
 assert.ok(!decoded.includes('width="100%"'));
});
