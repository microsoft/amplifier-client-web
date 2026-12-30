import React, {Children,createContext,isValidElement,memo,useContext,useEffect,useId,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import ReactMarkdown, {defaultUrlTransform} from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {LayoutList,Maximize2,Table2,X} from 'lucide-react';
import {sourceSpans} from './canvas-reference.js';
import {bindQuoteSource,quoteSourceSpans} from './message-quote-selection.js';
import {writingParts} from './writing-blocks.js';
import {WritingBlock} from './writing-block.js';
import {canvasReference,CanvasReferenceLink} from './canvas-links.js';
import {localFilePath,LocalFileLink,remarkLocalFiles} from './local-file-links.js';
import {parseSessionUri,remarkSessionLinks,SessionUriInline} from './session-link.js';
import {BlockCopy,CopyControl,copySourceBlocks} from './block-copy.js';
import {GFM_OPTIONS,remarkSafeHtml} from './markdown-plugins.js';
import {registerStickyTable} from './transcript-overflow.js';
import {InlineMermaidBlock,extractMermaidCodeInfo} from './mermaid-diagram.js';

function elementTag(child){
 if(!isValidElement(child))return '';
 return typeof child.type==='string'?child.type.toLowerCase():child.props?.node?.tagName?.toLowerCase()||'';
}

function extractTableData(children){
 const headers=[],rows=[];
 for(const section of Children.toArray(children)){
  const tag=elementTag(section);
  if(tag==='thead'){
   const firstRow=Children.toArray(section.props?.children).find(row=>elementTag(row)==='tr');
   if(firstRow){
    for(const cell of Children.toArray(firstRow.props?.children)){
     if(['th','td'].includes(elementTag(cell)))headers.push(cell.props?.children);
    }
   }
  }else if(tag==='tbody'){
   for(const row of Children.toArray(section.props?.children)){
    if(elementTag(row)!=='tr')continue;
    const cells=[];
    for(const cell of Children.toArray(row.props?.children)){
     if(['td','th'].includes(elementTag(cell)))cells.push(cell.props?.children);
    }
    if(cells.length)rows.push(cells);
   }
  }
 }
 return {headers,rows};
}

function hasNonEmptyCells(cells){
 if(!cells?.length)return true;
 let hasTextField=false;
 for(const cell of cells){
  if(typeof cell?.textContent!=='string')continue;
  hasTextField=true;
  if(cell.textContent.trim())return true;
 }
 return !hasTextField;
}

export function shouldStickFirstColumn({overflow,colCount,firstCellWidth,viewportWidth,hasFirstColContent=true}){
 // Only pin column 1 when horizontal scrolling is active, column 1 has content,
 // stays compact (<= 30% of viewport and <= 240px), and leaves >= 240px to read.
 if(!overflow||colCount<2||!hasFirstColContent)return false;
 if(!(firstCellWidth>0)||!(viewportWidth>0))return false;
 return firstCellWidth<=Math.min(viewportWidth*0.3,240)&&viewportWidth-firstCellWidth>=240;
}

export function shouldStickTableHeader({paneHeight,headerHeight,colCount,bodyRowCount,hasHeaderContent=true}){
 // Keep at least 80% of a >= 360px reading pane unobstructed (guarantees >= 288px).
 if(!hasHeaderContent||colCount<2||bodyRowCount<2)return false;
 if(!(paneHeight>=360)||!(headerHeight>0))return false;
 return headerHeight<=paneHeight*0.2;
}

const STICKY_HEADER_PANE_SELECTOR='.a-messages, .a-canvas-preview, .a-peer-preview-scroll';
const STICKY_HEADER_EXCLUDED_ANCESTOR='.a-execution-payload, .a-question-sheet, .a-message-editor';

export function findStickyHeaderPane(element,view){
 const pane=element?.closest?.(STICKY_HEADER_PANE_SELECTOR);
 if(!pane||element.closest?.(STICKY_HEADER_EXCLUDED_ANCESTOR))return null;
 for(let cur=element.parentElement;cur&&cur!==pane;cur=cur.parentElement){
  const oy=view?.getComputedStyle?.(cur)?.overflowY;
  if(oy==='auto'||oy==='scroll'||oy==='hidden')return null;
 }
 return pane;
}

function measureColCount(element){
 const headerCells=element.querySelectorAll?.('thead tr:first-child > *');
 if(headerCells?.length)return headerCells.length;
 return element.querySelectorAll?.('tbody tr:first-child > *').length||0;
}

function stickyStyleVars(headerHeight,firstColWidth){
 if(!headerHeight&&!firstColWidth)return undefined;
 const style={};
 if(headerHeight)style['--a-sticky-header-height']=`${headerHeight}px`;
 if(firstColWidth)style['--a-sticky-first-width']=`${firstColWidth}px`;
 return style;
}

export function ensureFocusClearOfSticky(scrollPane,tableContainer,target,{vertical=false,horizontal=false}={}){
 if(!scrollPane||!tableContainer||!target||target===scrollPane||target===tableContainer)return;
 if(typeof target.matches==='function'&&target.matches(':focus')&&!target.matches(':focus-visible'))return;
 const tbody=tableContainer.querySelector?.('tbody');
 const thead=tableContainer.querySelector?.('thead');
 const inBody=!!tbody?.contains?.(target);
 const inHead=!!thead?.contains?.(target);
 if(!inBody&&!inHead)return;
 const targetRect=target.getBoundingClientRect?.();
 if(!targetRect)return;
 if(vertical&&inBody){
  const th=tableContainer.querySelector?.('thead th');
  const headerBottom=th?.getBoundingClientRect?.().bottom;
  if(typeof headerBottom==='number'&&targetRect.top<headerBottom){
   scrollPane.scrollTop=Math.max(0,(scrollPane.scrollTop||0)-(headerBottom-targetRect.top+8));
  }
 }
 if(horizontal){
  const cell=target.closest?.('td, th');
  const firstCell=cell?.parentElement?.firstElementChild||tableContainer.querySelector?.('tbody tr > :first-child, thead tr:first-child > :first-child');
  if(!firstCell||firstCell===cell||firstCell.contains?.(target))return;
  const firstRect=firstCell.getBoundingClientRect?.();
  if(!firstRect)return;
  const dir=scrollPane.ownerDocument?.defaultView?.getComputedStyle?.(scrollPane)?.direction||'ltr';
  if(dir==='rtl'){
   if(targetRect.right>firstRect.left){
    scrollPane.scrollLeft=Math.min(0,(scrollPane.scrollLeft||0)+(targetRect.right-firstRect.left+8));
   }
  }else if(targetRect.left<firstRect.right){
   scrollPane.scrollLeft=Math.max(0,(scrollPane.scrollLeft||0)-(firstRect.right-targetRect.left+8));
  }
 }
}

function measureDialogTableMetrics(element){
 const clientWidth=element.clientWidth||0,scrollWidth=element.scrollWidth||0;
 const clientHeight=element.clientHeight||0,scrollHeight=element.scrollHeight||0;
 const overflow=scrollWidth>clientWidth+1,verticalOverflow=scrollHeight>clientHeight+1;
 const colCount=measureColCount(element);
 const firstCellWidth=element.querySelector?.('thead tr:first-child > *, tbody tr:first-child > *')?.getBoundingClientRect?.().width||0;
 const stickyFirst=shouldStickFirstColumn({
  overflow,colCount,firstCellWidth,viewportWidth:clientWidth,
  hasFirstColContent:hasNonEmptyCells(element.querySelectorAll?.('tbody tr > :first-child')),
 });
 const rawHeaderHeight=element.querySelector?.('thead')?.getBoundingClientRect?.().height||0;
 const hasHeaderContent=(element.querySelectorAll?.('thead tr').length||0)===1
  &&hasNonEmptyCells(element.querySelectorAll?.('thead tr:first-child th'));
 const bodyRowCount=element.querySelectorAll?.('tbody tr').length||0;
 const stickyHeader=shouldStickTableHeader({paneHeight:clientHeight,headerHeight:rawHeaderHeight,colCount,bodyRowCount,hasHeaderContent});
 return {
  scrollable:overflow||verticalOverflow,
  stickyHeader,
  stickyFirst,
  scrollStart:overflow&&Math.abs(element.scrollLeft||0)>1,
  scrollTop:verticalOverflow&&(element.scrollTop||0)>1,
  headerHeight:stickyHeader?Math.ceil(rawHeaderHeight):0,
  firstColWidth:stickyFirst?Math.ceil(firstCellWidth):0,
 };
}

function ExpandedTableDialog({children,tableProps,copyPayload,onClose}){
 const [view,setView]=useState('table');
 const [metrics,setMetrics]=useState({scrollable:false,stickyHeader:false,stickyFirst:false,scrollStart:false,scrollTop:false,headerHeight:0,firstColWidth:0});
 const closeRef=useRef(null),scrollRef=useRef(null);
 const titleId=useId();
 const {headers,rows}=useMemo(()=>extractTableData(children),[children]);
 const canShowCards=headers.length>=2&&rows.length>0;
 const summaryParts=[];
 if(headers.length)summaryParts.push(`${headers.length} ${headers.length===1?'column':'columns'}`);
 if(rows.length)summaryParts.push(`${rows.length} ${rows.length===1?'row':'rows'}`);

 useEffect(()=>{
  closeRef.current?.focus();
  const onKeyDown=event=>{
   if(event.key==='Escape'){event.preventDefault();event.stopPropagation();onClose()}
  };
  document.addEventListener('keydown',onKeyDown,true);
  return()=>document.removeEventListener('keydown',onKeyDown,true);
 },[onClose]);

 useEffect(()=>{
  if(view!=='table')return;
  const element=scrollRef.current,win=element?.ownerDocument?.defaultView;
  if(!element)return;
  const updateLayout=()=>{
   const next=measureDialogTableMetrics(element);
   setMetrics(prev=>prev.scrollable===next.scrollable&&prev.stickyHeader===next.stickyHeader&&prev.stickyFirst===next.stickyFirst&&prev.scrollStart===next.scrollStart&&prev.scrollTop===next.scrollTop&&prev.headerHeight===next.headerHeight&&prev.firstColWidth===next.firstColWidth?prev:next);
  };
  const updateScroll=()=>{
   const overflow=(element.scrollWidth||0)>(element.clientWidth||0)+1;
   const verticalOverflow=(element.scrollHeight||0)>(element.clientHeight||0)+1;
   const scrollStart=overflow&&Math.abs(element.scrollLeft||0)>1;
   const scrollTop=verticalOverflow&&(element.scrollTop||0)>1;
   setMetrics(prev=>prev.scrollStart===scrollStart&&prev.scrollTop===scrollTop?prev:{...prev,scrollStart,scrollTop});
  };
  updateLayout();
  const observer=win?.ResizeObserver?new win.ResizeObserver(updateLayout):null;
  observer?.observe(element);
  if(element.firstElementChild)observer?.observe(element.firstElementChild);
  const onFocusIn=event=>{
   const vertical=element.dataset?.stickyHeader==='true';
   const horizontal=element.dataset?.stickyFirst==='true';
   if(vertical||horizontal)ensureFocusClearOfSticky(element,element,event.target,{vertical,horizontal});
  };
  element.addEventListener?.('scroll',updateScroll,{passive:true});
  element.addEventListener?.('focusin',onFocusIn);
  win?.addEventListener('resize',updateLayout);
  return()=>{
   observer?.disconnect();
   element.removeEventListener?.('scroll',updateScroll);
   element.removeEventListener?.('focusin',onFocusIn);
   win?.removeEventListener('resize',updateLayout);
  };
 },[children,view]);

 const target=typeof document!=='undefined'?(document.getElementById('amp-one')||document.body):null;
 if(!target)return null;

 return createPortal(
  React.createElement('div',{className:'a-overlay a-table-overlay',onMouseDown:event=>{if(event.target===event.currentTarget)onClose()}},
   React.createElement('div',{className:'a-dialog a-table-dialog',role:'dialog','aria-modal':true,'aria-labelledby':titleId},
    React.createElement('div',{className:'a-table-dialog-head'},
     React.createElement('div',{className:'a-table-dialog-title'},
      React.createElement('h2',{id:titleId},'Table'),
      summaryParts.length>0&&React.createElement('span',{className:'a-table-dialog-meta'},summaryParts.join(' · '))),
     React.createElement('div',{className:'a-table-dialog-actions'},
      canShowCards&&React.createElement('div',{className:'a-table-view-switch',role:'group','aria-label':'Table view'},
       React.createElement('button',{type:'button',className:'a-soft'+(view==='table'?' is-active':''),'aria-pressed':view==='table',onClick:()=>setView('table')},
        React.createElement(Table2,{'aria-hidden':true}),'Table'),
       React.createElement('button',{type:'button',className:'a-soft'+(view==='cards'?' is-active':''),'aria-pressed':view==='cards',onClick:()=>setView('cards')},
        React.createElement(LayoutList,{'aria-hidden':true}),'Cards')),
      copyPayload&&React.createElement(CopyControl,{...copyPayload,label:'Copy Markdown source',compact:true}),
      React.createElement('button',{ref:closeRef,type:'button',className:'a-icon a-table-close','aria-label':'Close expanded table',title:'Close (Esc)',onClick:onClose},
       React.createElement(X,{'aria-hidden':true})))),
    React.createElement('div',{className:'a-table-dialog-body a-markdown'},
     view==='cards'&&canShowCards
      ?React.createElement('div',{className:'a-table-dialog-cards-scroll'},
        React.createElement('div',{className:'a-table-cards'},
         rows.map((cells,rowIndex)=>React.createElement('article',{key:rowIndex,className:'a-table-card'},
          React.createElement('dl',{className:'a-table-card-list'},
           cells.map((cell,colIndex)=>React.createElement('div',{key:colIndex,className:'a-table-card-row'},
            React.createElement('dt',null,headers[colIndex]??`Column ${colIndex+1}`),
            React.createElement('dd',null,cell))))))))
      :React.createElement('div',{
        ref:scrollRef,
        className:'a-table-dialog-scroll',
        tabIndex:metrics.scrollable?0:-1,
        role:metrics.scrollable?'region':undefined,
        'aria-label':metrics.scrollable?'Scrollable table':undefined,
        'data-sticky-header':metrics.stickyHeader?'true':undefined,
        'data-sticky-first':metrics.stickyFirst?'true':undefined,
        'data-scroll-start':metrics.scrollStart?'true':undefined,
        'data-scroll-top':metrics.scrollTop?'true':undefined,
        style:stickyStyleVars(metrics.headerHeight,metrics.firstColWidth),
       },
        React.createElement('table',tableProps,children))))),
  target
 );
}

export function shouldBreakoutTable({topLevelAssistant,proseWidth,breakoutWidth,tableWidth,colCount,prevWide}){
 // Breakout adds 26px horizontal frame chrome (12px padding + 1px border per side).
 // Only break out when unused chat margins widen the table beyond the prose column,
 // with a 20px hysteresis band (> classic scrollbar width) so neither frame chrome
 // nor scrollbar toggling can oscillate data-wide.
 if(!topLevelAssistant||proseWidth<=0)return false;
 if(breakoutWidth<proseWidth+(prevWide?28:48))return false;
 return prevWide
  ?tableWidth>proseWidth-18||(colCount>=3&&tableWidth>=proseWidth-44)
  :tableWidth>proseWidth+1||(colCount>=3&&tableWidth>=proseWidth-24);
}

function measureBreakoutSpace(element,view){
 const frame=element.closest?.('.a-table-frame');
 const prose=frame?.parentElement;
 const proseWidth=prose?.clientWidth||0;
 const conversation=frame?.closest?.('.a-conversation[data-chat-width]');
 const topLevelAssistant=!!(conversation&&prose?.classList?.contains?.('a-markdown')&&frame.closest?.('.a-message.a-assistant'));
 if(!topLevelAssistant||proseWidth<=0)return {topLevelAssistant:false,proseWidth,breakoutWidth:0};
 const messages=element.closest?.('.a-messages')||conversation.querySelector?.('.a-messages');
 const panelWidth=Math.min(conversation.clientWidth||0,messages?.clientWidth||conversation.clientWidth||0);
 const edge=(conversation.clientWidth||0)<=520?14:24;
 const cssAvailable=parseFloat(view?.getComputedStyle?.(conversation)?.getPropertyValue('--a-chat-available-width'))||0;
 const availableWidth=panelWidth>0?Math.max(0,panelWidth-edge*2):cssAvailable;
 return {topLevelAssistant:true,proseWidth,breakoutWidth:Math.min(Math.max(0,availableWidth-28),1240)};
}

function MarkdownTable({node,children,copyPayload,...props}){
 const scrollRef=useRef(null),expandRef=useRef(null);
 const [metrics,setMetrics]=useState({overflow:false,wide:false,stickyFirst:false,stickyHeader:false,headerHeight:0,firstColWidth:0,scrollStart:false,scrollEnd:false});
 const [expanded,setExpanded]=useState(false);

 useEffect(()=>{
  const element=scrollRef.current,view=element?.ownerDocument?.defaultView;
  if(!element)return;
  const pane=findStickyHeaderPane(element,view);
  const updateLayout=()=>{
   const clientWidth=element.clientWidth||0,scrollWidth=element.scrollWidth||0;
   const overflow=scrollWidth>clientWidth+1;
   const offset=Math.abs(element.scrollLeft||0);
   const scrollStart=overflow&&offset>1;
   const scrollEnd=overflow&&offset+clientWidth<scrollWidth-1;
   const tableEl=element.firstElementChild;
   const colCount=measureColCount(element);
   const firstCellWidth=element.querySelector?.('thead tr:first-child > *, tbody tr:first-child > *')?.getBoundingClientRect?.().width||0;
   const hasFirstColContent=hasNonEmptyCells(element.querySelectorAll?.('tbody tr > :first-child'));
   const stickyFirst=shouldStickFirstColumn({overflow,colCount,firstCellWidth,viewportWidth:clientWidth,hasFirstColContent});
   const activePane=!overflow?findStickyHeaderPane(element,view):null;
   const rawHeaderHeight=activePane?element.querySelector?.('thead')?.getBoundingClientRect?.().height||0:0;
   const hasHeaderContent=activePane&&(element.querySelectorAll?.('thead tr').length||0)===1
    &&hasNonEmptyCells(element.querySelectorAll?.('thead tr:first-child th'));
   const bodyRowCount=activePane?element.querySelectorAll?.('tbody tr').length||0:0;
   const stickyHeader=!!activePane&&shouldStickTableHeader({paneHeight:activePane.clientHeight||0,headerHeight:rawHeaderHeight,colCount,bodyRowCount,hasHeaderContent});
   const headerHeight=stickyHeader?Math.ceil(rawHeaderHeight):0;
   const firstColWidth=stickyFirst?Math.ceil(firstCellWidth):0;
   const tableWidth=tableEl?.scrollWidth||scrollWidth;
   const space=measureBreakoutSpace(element,view);
   setMetrics(prev=>{
    const wide=shouldBreakoutTable({...space,tableWidth,colCount,prevWide:prev.wide});
    return prev.overflow===overflow&&prev.wide===wide&&prev.stickyFirst===stickyFirst&&prev.stickyHeader===stickyHeader&&prev.headerHeight===headerHeight&&prev.firstColWidth===firstColWidth&&prev.scrollStart===scrollStart&&prev.scrollEnd===scrollEnd
     ?prev:{overflow,wide,stickyFirst,stickyHeader,headerHeight,firstColWidth,scrollStart,scrollEnd};
   });
  };
  const updateScroll=()=>{
   const clientWidth=element.clientWidth||0,scrollWidth=element.scrollWidth||0;
   const overflow=scrollWidth>clientWidth+1;
   const offset=Math.abs(element.scrollLeft||0);
   const scrollStart=overflow&&offset>1;
   const scrollEnd=overflow&&offset+clientWidth<scrollWidth-1;
   setMetrics(prev=>prev.scrollStart===scrollStart&&prev.scrollEnd===scrollEnd?prev:{...prev,scrollStart,scrollEnd});
  };
  updateLayout();
  const observer=view?.ResizeObserver?new view.ResizeObserver(updateLayout):null;
  observer?.observe(element);
  if(element.firstElementChild)observer?.observe(element.firstElementChild);
  const frame=element.closest?.('.a-table-frame');
  if(frame?.parentElement)observer?.observe(frame.parentElement);
  const conversation=frame?.closest?.('.a-conversation[data-chat-width]');
  if(conversation&&conversation!==frame?.parentElement)observer?.observe(conversation);
  if(pane&&pane!==frame?.parentElement&&pane!==conversation)observer?.observe(pane);
  element.addEventListener?.('scroll',updateScroll,{passive:true});
  view?.addEventListener('resize',updateLayout);
  return()=>{
   observer?.disconnect();
   element.removeEventListener?.('scroll',updateScroll);
   view?.removeEventListener('resize',updateLayout);
  };
 },[children]);

 useEffect(()=>{
  if(!metrics.stickyHeader&&!metrics.stickyFirst)return;
  const element=scrollRef.current,view=element?.ownerDocument?.defaultView;
  if(!element)return;
  const pane=metrics.stickyHeader?findStickyHeaderPane(element,view):null;
  const unregister=pane?.classList?.contains?.('a-messages')?registerStickyTable(pane,element):null;
  const onFocusIn=event=>{
   if(metrics.stickyHeader&&pane)ensureFocusClearOfSticky(pane,element,event.target,{vertical:true});
   if(metrics.stickyFirst)ensureFocusClearOfSticky(element,element,event.target,{horizontal:true});
  };
  element.addEventListener?.('focusin',onFocusIn);
  return()=>{
   element.removeEventListener?.('focusin',onFocusIn);
   unregister?.();
  };
 },[metrics.stickyHeader,metrics.stickyFirst]);

 const closeExpanded=()=>{
  setExpanded(false);
  expandRef.current?.focus();
 };

 // Only an overflowing viewport joins the tab order. Native Arrow scrolling
 // remains untouched; a fitting table must not gain an extra browser tab stop.
 const viewport=React.createElement('div',{className:'a-table-scroll-shell'},
  React.createElement('div',{ref:scrollRef,className:'a-table-scroll',tabIndex:metrics.overflow?0:-1,role:metrics.overflow?'region':undefined,'aria-label':metrics.overflow?'Scrollable table':undefined},
   React.createElement('table',props,children)));

 if(!copyPayload)return viewport;

 return React.createElement('div',{
  className:'a-block-copy a-copy-frame a-table-frame',
  'data-copy-block':true,
  'data-overflow':metrics.overflow?'true':undefined,
  'data-wide':metrics.wide?'true':undefined,
  'data-sticky-first':metrics.stickyFirst?'true':undefined,
  'data-sticky-header':metrics.stickyHeader?'true':undefined,
  'data-scroll-start':metrics.scrollStart?'true':undefined,
  'data-scroll-end':metrics.scrollEnd?'true':undefined,
  style:stickyStyleVars(metrics.headerHeight,metrics.firstColWidth),
 },
  React.createElement('div',{className:'a-table-toolbar'},
   React.createElement('button',{ref:expandRef,type:'button',className:'a-icon a-table-expand','aria-label':'Expand table',title:'Expand table',onClick:()=>setExpanded(true)},
    React.createElement(Maximize2,{'aria-hidden':true})),
   React.createElement(CopyControl,{...copyPayload,label:'Copy Markdown source',compact:true})),
  viewport,
  expanded&&React.createElement(ExpandedTableDialog,{tableProps:props,copyPayload,onClose:closeExpanded},children));
}

const components={
 a:({node,href,children,...props})=>React.createElement('a',{...props,href,target:href?.startsWith('#')?undefined:'_blank',rel:'noopener noreferrer'},children),
 // Loading remote images can disclose the reader's address. Offer an explicit link instead.
 img:({src,alt})=>React.createElement('a',{href:src,target:'_blank',rel:'noopener noreferrer'},alt?`Image: ${alt}`:'Open image'),
 table:MarkdownTable,
 th:({node,...props})=>React.createElement('th',{scope:'col',...props}),
};
const FileContext=createContext(null);
const BlockContext=createContext(null);
function CopyableMarkdownBlock({tag,node,...props}){
 const {payloads,overrides,userContent,inlineMermaid}=useContext(BlockContext);
 const payload=payloads.get(node?.position?.start?.offset)||{unavailable:'Exact block source is unavailable.'};
 if(tag==='table'&&!overrides.table){
  return React.createElement(MarkdownTable,{node,copyPayload:payload,...props});
 }
 if(tag==='pre'&&!overrides.pre&&inlineMermaid&&!userContent){
  const mermaid=extractMermaidCodeInfo(props.children);
  if(mermaid){
   return React.createElement(InlineMermaidBlock,{
    source:mermaid.source,
    closed:payload.closed===true,
    copyPayload:payload,
    preProps:props,
   },props.children);
  }
 }
 const renderer=overrides[tag]||components[tag];
 const body=renderer?React.createElement(renderer,{node,...props}):React.createElement(tag,props);
 return React.createElement(BlockCopy,{...payload,label:tag==='pre'?'Copy code block':tag==='table'?'Copy Markdown source':'Copy quote block'},body);
}
const CopyPre=props=>React.createElement(CopyableMarkdownBlock,{...props,tag:'pre'});
const CopyQuote=props=>React.createElement(CopyableMarkdownBlock,{...props,tag:'blockquote'});
const CopyTable=props=>React.createElement(CopyableMarkdownBlock,{...props,tag:'table'});
function FileAnchor({node,href,children,...props}){
 const context=useContext(FileContext),reference=context&&canvasReference(href),path=context?.workspace&&localFilePath(href);
 if(parseSessionUri(href))return React.createElement(SessionUriInline,{key:href,href,context},children);
 if(reference)return React.createElement(CanvasReferenceLink,{key:href,reference,context},children);
 return path?React.createElement(LocalFileLink,{key:JSON.stringify([context.sessionId,context.workspace,path]),path,context},children):React.createElement(components.a,{href,...props},children);
}
export const Markdown=memo(function Markdown({text,className='',overrides={},writingContext,fileContext,mapSource=false,userContent=false,inlineMermaid=false}){
 const instanceId=useId().replace(/[^a-zA-Z0-9_-]/g,'');
 const canvasActions=!!(fileContext?.sessionId&&fileContext?.act),fileActions=!!(canvasActions&&fileContext.workspace);
 const original=String(text||'');
 const quoteMap={source:original,leaves:[],flow:[]};
 const render=(value,offset,copySource=value)=>{
  const payloads=new Map();
  return React.createElement(BlockContext.Provider,{value:{payloads,overrides,userContent,inlineMermaid}},React.createElement(ReactMarkdown,{
   remarkPlugins:[[remarkGfm,GFM_OPTIONS],...(!userContent?[remarkSafeHtml]:[]),copySourceBlocks(copySource,payloads),...(mapSource&&Number.isInteger(offset)?[sourceSpans(value,offset),quoteSourceSpans(value,offset,quoteMap)]:[]),remarkSessionLinks,...(fileActions?[remarkLocalFiles]:[])],
   remarkRehypeOptions:{clobberPrefix:`md-${instanceId}-`},
   skipHtml:!userContent,
   urlTransform:url=>parseSessionUri(url)||canvasActions&&canvasReference(url)||fileActions&&localFilePath(url)?url:defaultUrlTransform(url),
   components:{...components,a:FileAnchor,...overrides,pre:CopyPre,blockquote:CopyQuote,table:CopyTable},
  },value));
 };
 return React.createElement(FileContext.Provider,{value:canvasActions?fileContext:null},React.createElement('div',{className:`a-markdown ${userContent?'a-markdown-user-content ':''}${className}`.trim(),...(mapSource?{'data-message-quote-source':'',ref:node=>bindQuoteSource(node,quoteMap)}:{})},
  ...(userContent?[{type:'text',text:original,sourceOffset:0}]:writingParts(original,{offsets:true})).map((part,index)=>{
   const renderPart=value=>{
    const unchanged=value===part.text,end=part.sourceOffset+part.text.length;
    const after=unchanged?/^(?:\r\n|\n|\r)/.exec(original.slice(end,end+2))?.[0]||'':'';
    return render(value,unchanged?part.sourceOffset:undefined,value+after);
   };
   return part.type==='writing'?React.createElement(WritingBlock,{key:part.id+':'+index,part,context:writingContext,render:renderPart}):React.createElement(React.Fragment,{key:index},renderPart(part.text));
  })));
});
