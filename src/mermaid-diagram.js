import React,{useEffect,useId,useMemo,useRef,useState} from 'react';
import DOMPurify from 'dompurify';
import {Code,Eye} from 'lucide-react';
import {CopyControl} from './block-copy.js';

export const MERMAID_MAX_CHARS=50000;
const DEFAULT_DIAGRAM_ALT='Mermaid diagram';

export const MERMAID_THEME_VARIABLES=Object.freeze({
 light:Object.freeze({
  primaryColor:'#f3f2ff',
  primaryTextColor:'#1d2528',
  primaryBorderColor:'#7e74c7',
  lineColor:'#5c6670',
  secondaryColor:'#eaf1f7',
  secondaryTextColor:'#1d2528',
  secondaryBorderColor:'#8fa0b0',
  tertiaryColor:'#f4f6f8',
  tertiaryTextColor:'#1d2528',
  tertiaryBorderColor:'#a3b0bc',
  background:'#ffffff',
  mainBkg:'#f3f2ff',
  nodeBkg:'#f3f2ff',
  nodeBorder:'#7e74c7',
  clusterBkg:'#f7f8fa',
  clusterBorder:'#9aa6b2',
  titleColor:'#1d2528',
  edgeLabelBackground:'#ffffff',
  actorBkg:'#f3f2ff',
  actorBorder:'#7e74c7',
  actorTextColor:'#1d2528',
  actorLineColor:'#5c6670',
  signalColor:'#1d2528',
  signalTextColor:'#1d2528',
  labelBoxBkgColor:'#f7f8fa',
  labelBoxBorderColor:'#8fa0b0',
  labelTextColor:'#1d2528',
  noteBkgColor:'#fff7d6',
  noteBorderColor:'#c8a94b',
  noteTextColor:'#1d2528',
  fontFamily:'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  fontSize:'14px',
 }),
 dark:Object.freeze({
  darkMode:true,
  primaryColor:'#2a3245',
  primaryTextColor:'#eef2f7',
  primaryBorderColor:'#96a8d6',
  lineColor:'#b2bfd4',
  secondaryColor:'#252e3a',
  secondaryTextColor:'#eef2f7',
  secondaryBorderColor:'#7e93b3',
  tertiaryColor:'#202731',
  tertiaryTextColor:'#eef2f7',
  tertiaryBorderColor:'#6d7f96',
  background:'#1b2128',
  mainBkg:'#2a3245',
  nodeBkg:'#2a3245',
  nodeBorder:'#96a8d6',
  clusterBkg:'#202631',
  clusterBorder:'#6e7f99',
  titleColor:'#eef2f7',
  edgeLabelBackground:'#202629',
  actorBkg:'#2a3245',
  actorBorder:'#96a8d6',
  actorTextColor:'#eef2f7',
  actorLineColor:'#b2bfd4',
  signalColor:'#eef2f7',
  signalTextColor:'#eef2f7',
  labelBoxBkgColor:'#202631',
  labelBoxBorderColor:'#7e93b3',
  labelTextColor:'#eef2f7',
  noteBkgColor:'#3a3420',
  noteBorderColor:'#c4a957',
  noteTextColor:'#f6f1dc',
  fontFamily:'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  fontSize:'14px',
 }),
});

export function mermaidConfig(scheme='light'){
 const dark=scheme==='dark';
 return {
  startOnLoad:false,
  securityLevel:'strict',
  secure:[
   'secure',
   'securityLevel',
   'startOnLoad',
   'maxTextSize',
   'suppressErrorRendering',
   'maxEdges',
   'themeCSS',
   'fontFamily',
  ],
  maxTextSize:MERMAID_MAX_CHARS,
  maxEdges:500,
  suppressErrorRendering:true,
  theme:'base',
  themeVariables:{...MERMAID_THEME_VARIABLES[dark?'dark':'light']},
  flowchart:{htmlLabels:false},
  htmlLabels:false,
 };
}

export function cleanMermaidSvg(svg){
 if(!DOMPurify?.isSupported||typeof DOMPurify.sanitize!=='function')return '';
 return DOMPurify.sanitize(String(svg??''),{
  USE_PROFILES:{svg:true,svgFilters:true},
  FORBID_TAGS:['foreignObject','script','image','a','use','animate','set'],
  FORBID_ATTR:['href','xlink:href'],
 });
}

function withIntrinsicSvgSize(svg){
 const match=/<svg\b[^>]*>/i.exec(svg);
 if(!match)return svg;
 const tag=match[0];
 const viewBox=/\bviewBox\s*=\s*(["'])\s*[+-]?[\d.eE-]+\s+[+-]?[\d.eE-]+\s+([+-]?[\d.eE-]+)\s+([+-]?[\d.eE-]+)\s*\1/i.exec(tag);
 if(!viewBox)return svg;
 const width=Number(viewBox[2]),height=Number(viewBox[3]);
 if(!(width>0&&height>0&&Number.isFinite(width)&&Number.isFinite(height)))return svg;
 const widthAttr=/\bwidth\s*=\s*(["'])([^"']*)\1/i.exec(tag);
 const heightAttr=/\bheight\s*=\s*(["'])([^"']*)\1/i.exec(tag);
 const hasNumericWidth=Boolean(widthAttr&&/^\s*[\d.]+(?:px|pt)?\s*$/i.test(widthAttr[2]));
 const hasNumericHeight=Boolean(heightAttr&&/^\s*[\d.]+(?:px|pt)?\s*$/i.test(heightAttr[2]));
 if(hasNumericWidth&&hasNumericHeight)return svg;
 let nextTag=tag;
 const w=String(Math.ceil(width)),h=String(Math.ceil(height));
 if(!hasNumericWidth){
  nextTag=widthAttr?nextTag.replace(widthAttr[0],`width="${w}"`):nextTag.replace(/<svg\b/i,`<svg width="${w}"`);
 }
 if(!hasNumericHeight){
  nextTag=heightAttr?nextTag.replace(heightAttr[0],`height="${h}"`):nextTag.replace(/<svg\b/i,`<svg height="${h}"`);
 }
 return svg.slice(0,match.index)+nextTag+svg.slice(match.index+tag.length);
}

export function mermaidSvgDataUri(svg,sanitize=cleanMermaidSvg){
 if(!svg||typeof sanitize!=='function')return null;
 const clean=sanitize(String(svg));
 if(!clean||!/<svg[\s>]/i.test(clean))return null;
 return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(withIntrinsicSvgSize(clean));
}

function cleanAccessibleTitle(value){
 const trimmed=String(value??'').trim().replace(/^(['"])(.*)\1$/,'$2').replace(/\s+/g,' ').trim();
 return trimmed?trimmed.slice(0,160):'';
}

export function extractMermaidAccessibleName(source){
 const text=String(source??'').replace(/\r\n?/g,'\n');
 if(!text.trim())return DEFAULT_DIAGRAM_ALT;
 const lines=text.split('\n');
 let frontmatterTitle='';
 let bodyStart=0;
 if(lines[0]?.trim()==='---'){
  for(let i=1;i<lines.length;i++){
   const line=lines[i];
   if(line.trim()==='---'){bodyStart=i+1;break}
   if(!frontmatterTitle){
    const fmMatch=/^\s*title\s*:\s*(.+)$/.exec(line);
    if(fmMatch)frontmatterTitle=cleanAccessibleTitle(fmMatch[1]);
   }
  }
 }
 let inlineTitle='';
 for(let i=bodyStart;i<lines.length;i++){
  const line=lines[i];
  if(/^\s*%%/.test(line))continue;
  const accMatch=/^\s*accTitle\s*:\s*(.+)$/i.exec(line);
  if(accMatch){
   const title=cleanAccessibleTitle(accMatch[1]);
   if(title)return title;
  }
  if(!inlineTitle){
   const pieMatch=/^\s*pie(?:\s+showData)?\s+title\s+(.+)$/i.exec(line);
   if(pieMatch){inlineTitle=cleanAccessibleTitle(pieMatch[1]);continue}
   const titleMatch=/^\s*title\s+(.+)$/i.exec(line);
   if(titleMatch)inlineTitle=cleanAccessibleTitle(titleMatch[1]);
  }
 }
 return frontmatterTitle||inlineTitle||DEFAULT_DIAGRAM_ALT;
}

export function resolveMermaidScheme(node){
 const doc=node?.ownerDocument||(typeof document!=='undefined'?document:null);
 const win=doc?.defaultView||(typeof window!=='undefined'?window:null);
 const root=node?.closest?.('#amp-one')||doc?.getElementById?.('amp-one');
 const explicit=root?.getAttribute?.('data-theme-scheme');
 if(explicit==='dark'||explicit==='light')return explicit;
 const computed=root&&win?.getComputedStyle?win.getComputedStyle(root).colorScheme:'';
 if(computed==='dark')return 'dark';
 if(computed==='light')return 'light';
 return win?.matchMedia?.('(prefers-color-scheme: dark)')?.matches?'dark':'light';
}

export function useResolvedColorScheme(nodeRef){
 const [scheme,setScheme]=useState(()=>resolveMermaidScheme(nodeRef?.current));
 useEffect(()=>{
  const node=nodeRef?.current;
  const doc=node?.ownerDocument||(typeof document!=='undefined'?document:null);
  const win=doc?.defaultView||(typeof window!=='undefined'?window:null);
  if(!doc||!win)return;
  const update=()=>setScheme(resolveMermaidScheme(nodeRef?.current));
  update();
  const root=node?.closest?.('#amp-one')||doc.getElementById?.('amp-one');
  const observer=root&&typeof win.MutationObserver==='function'?new win.MutationObserver(update):null;
  observer?.observe(root,{attributes:true,attributeFilter:['data-theme-scheme','style']});
  const media=typeof win.matchMedia==='function'?win.matchMedia('(prefers-color-scheme: dark)'):null;
  media?.addEventListener?.('change',update);
  return()=>{
   observer?.disconnect();
   media?.removeEventListener?.('change',update);
  };
 },[nodeRef]);
 return scheme;
}

let mermaidModulePromise=null;
let renderQueue=Promise.resolve();
let activeScheme=null;
let renderCounter=0;

function loadMermaid(){
 if(!mermaidModulePromise){
  mermaidModulePromise=import('mermaid').then(mod=>mod.default).catch(error=>{
   mermaidModulePromise=null;
   throw error;
  });
 }
 return mermaidModulePromise;
}

// Mermaid's global configuration is shared across calls. Serialize initialize+render
// so concurrent diagrams (or theme changes) cannot stomp each other's palette.
export function renderMermaidSvg(source,scheme='light',idPrefix='mermaid'){
 const text=String(source??'');
 if(!text.trim())return Promise.reject(new Error('Empty Mermaid diagram.'));
 if(text.length>MERMAID_MAX_CHARS)return Promise.reject(new Error('Diagrams must be 50,000 characters or smaller.'));
 const normalized=scheme==='dark'?'dark':'light';
 const run=async()=>{
  const mermaid=await loadMermaid();
  if(activeScheme!==normalized){
   mermaid.initialize(mermaidConfig(normalized));
   activeScheme=normalized;
  }
  const safePrefix=String(idPrefix||'mermaid').replace(/[^a-zA-Z0-9_-]/g,'')||'mermaid';
  const renderId=`${safePrefix}-${++renderCounter}`;
  const rendered=await mermaid.render(renderId,text);
  const svg=cleanMermaidSvg(rendered?.svg||'');
  if(!svg||!/<svg[\s>]/i.test(svg))throw new Error('Mermaid produced no SVG output.');
  return svg;
 };
 const task=renderQueue.then(run,run);
 renderQueue=task.then(()=>{},()=>{});
 return task;
}

export function isMermaidLanguage(className){
 const match=/(?:^|\s)language-([^\s]+)/i.exec(String(className||''));
 return match?.[1]?.toLowerCase()==='mermaid';
}

export function extractMermaidCodeInfo(children){
 const items=React.Children.toArray(children);
 if(items.length!==1||!React.isValidElement(items[0]))return null;
 const child=items[0];
 const tag=typeof child.type==='string'?child.type.toLowerCase():child.props?.node?.tagName?.toLowerCase()||'';
 if(tag!=='code')return null;
 if(!isMermaidLanguage(child.props?.className))return null;
 const raw=child.props?.children;
 const text=(Array.isArray(raw)?raw.join(''):String(raw??'')).replace(/\n$/,'');
 return {source:text,codeElement:child};
}

export function InlineMermaidBlock({source,closed=false,copyPayload,preProps,children,renderSvg=renderMermaidSvg,sanitizeSvg=cleanMermaidSvg}){
 const frameRef=useRef(null);
 const lastSuccessRef=useRef(null);
 const id=useId().replace(/[^a-zA-Z0-9_-]/g,'');
 const scheme=useResolvedColorScheme(frameRef);
 const [view,setView]=useState('diagram');
 const [state,setState]=useState({status:'idle',source:'',scheme:'',svg:'',renderedScheme:''});
 const [brokenUri,setBrokenUri]=useState(null);

 const readyToRender=closed===true&&source.trim().length>0&&source.length<=MERMAID_MAX_CHARS;

 useEffect(()=>{
  if(!readyToRender)return;
  const last=lastSuccessRef.current;
  if(last&&last.source===source&&last.scheme===scheme&&last.renderSvg===renderSvg)return;
  let active=true;
  setState(prev=>{
   if(prev.source===source&&prev.scheme===scheme&&prev.status==='pending')return prev;
   // Keep the previous rendered image and controls mounted across theme-only rerenders
   // so keyboard focus never drops and the diagram never flashes back to raw source.
   const keepPrevious=prev.source===source&&Boolean(prev.svg)&&prev.status!=='error';
   return {
    status:'pending',
    source,
    scheme,
    svg:keepPrevious?prev.svg:'',
    renderedScheme:keepPrevious?prev.renderedScheme:'',
   };
  });
  Promise.resolve().then(()=>renderSvg(source,scheme,`inline-mermaid-${id}`)).then(svg=>{
   if(!active)return;
   lastSuccessRef.current={source,scheme,renderSvg};
   setState({status:'ready',source,scheme,svg:String(svg||''),renderedScheme:scheme});
  }).catch(()=>{
   if(!active)return;
   lastSuccessRef.current=null;
   setState({status:'error',source,scheme,svg:'',renderedScheme:''});
  });
  return()=>{active=false};
 },[readyToRender,source,scheme,id,renderSvg]);

 const hasSvgForSource=readyToRender&&state.source===source&&Boolean(state.svg)&&state.status!=='error';
 const uri=useMemo(()=>hasSvgForSource?mermaidSvgDataUri(state.svg,sanitizeSvg):null,[hasSvgForSource,state.svg,sanitizeSvg]);
 const imageFailed=Boolean(uri)&&brokenUri===uri;
 const usableUri=uri&&!imageFailed?uri:null;
 const currentFailed=readyToRender&&(
  (state.status==='error'&&state.source===source&&state.scheme===scheme)
  ||(state.status==='ready'&&state.source===source&&state.scheme===scheme&&!usableUri)
  ||imageFailed
 );
 const showControls=Boolean(usableUri);
 const showDiagram=view==='diagram'&&Boolean(usableUri);
 const accessibleName=useMemo(()=>extractMermaidAccessibleName(source),[source]);
 const displayedScheme=usableUri?(state.renderedScheme||scheme):scheme;

 if(!readyToRender||currentFailed){
  return React.createElement('div',{ref:frameRef,className:'a-block-copy a-copy-frame a-mermaid-fallback','data-copy-block':true,'data-mermaid-state':closed===true?'fallback':'streaming'},
   React.createElement(CopyControl,{...copyPayload,label:'Copy code block',compact:true}),
   React.createElement('pre',preProps,children));
 }

 return React.createElement('div',{ref:frameRef,className:'a-block-copy a-copy-frame a-mermaid-frame','data-copy-block':true,'data-mermaid-state':showDiagram?'diagram':view==='source'&&showControls?'source':'pending','data-mermaid-scheme':displayedScheme},
  React.createElement('div',{className:'a-mermaid-toolbar'},
   React.createElement('span',{className:'a-mermaid-label'},'Diagram'),
   showControls&&React.createElement('div',{className:'a-mermaid-view-switch',role:'group','aria-label':'Diagram view'},
    React.createElement('button',{type:'button',className:'a-soft'+(view==='diagram'?' is-active':''),'aria-pressed':view==='diagram',onClick:()=>setView('diagram')},
     React.createElement(Eye,{'aria-hidden':true}),'Diagram'),
    React.createElement('button',{type:'button',className:'a-soft'+(view==='source'?' is-active':''),'aria-pressed':view==='source',onClick:()=>setView('source')},
     React.createElement(Code,{'aria-hidden':true}),'Source')),
   React.createElement(CopyControl,{...copyPayload,label:'Copy diagram source',compact:true})),
  showDiagram
   ?React.createElement('div',{className:'a-mermaid-stage'},
     React.createElement('img',{
      className:'a-mermaid-image',
      src:usableUri,
      alt:accessibleName,
      draggable:false,
      onError:()=>setBrokenUri(usableUri),
     }))
   :React.createElement('pre',preProps,children));
}
