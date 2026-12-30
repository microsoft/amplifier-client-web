import React,{useEffect,useMemo,useState} from 'react';
import DOMPurify from 'dompurify';
import {Markdown} from './markdown';

export const FORMAT_AUTO_RAW_LIMIT=30000;
const JSON_MAX_INPUT=150000;
const JSON_MAX_OUTPUT=120000;
const JSON_MAX_DEPTH=16;
const HIGHLIGHT_MAX_CHARS=20000;
const HIGHLIGHT_MAX_LINE=1000;

function withinDepth(root,maxDepth){
 const stack=[[root,0]];
 let visited=0;
 while(stack.length){
  const [node,depth]=stack.pop();
  if(++visited>10000)return false;
  if(depth>maxDepth)return false;
  if(node&&typeof node==='object'){
   const values=Array.isArray(node)?node:Object.values(node);
   for(let i=0;i<values.length;i++){
    const child=values[i];
    if(child&&typeof child==='object')stack.push([child,depth+1]);
   }
  }
 }
 return true;
}

function safePrettyJson(value){
 if(!withinDepth(value,JSON_MAX_DEPTH))return null;
 try{
  const pretty=JSON.stringify(value,null,2);
  if(typeof pretty!=='string'||pretty.length>JSON_MAX_OUTPUT)return null;
  return pretty;
 }catch{return null}
}

function parseBoundedJson(text){
 if(typeof text!=='string')return null;
 const trimmed=text.trim();
 if(!trimmed||trimmed.length>JSON_MAX_INPUT)return null;
 const first=trimmed[0],last=trimmed[trimmed.length-1];
 if(!((first==='{'&&last==='}')||(first==='['&&last===']')))return null;
 try{
  const parsed=JSON.parse(trimmed);
  if(!parsed||typeof parsed!=='object')return null;
  if(!withinDepth(parsed,JSON_MAX_DEPTH))return null;
  return parsed;
 }catch{return null}
}

function isToolEnvelope(parsed){
 if(!parsed||Array.isArray(parsed)||typeof parsed!=='object')return false;
 if(!('output' in parsed))return false;
 const out=parsed.output;
 if(typeof out==='string'&&out.includes('\n'))return true;
 return out!==null&&typeof out==='object'&&!Array.isArray(out)&&
  (typeof out.stdout==='string'||typeof out.stderr==='string'||typeof out.content==='string'||typeof out.returncode==='number');
}

function isToolResultItem(item){
 if(item?.itemKind==='tool_result'||item?.itemKind==='tool_call')return true;
 return /^Tool(?:\s+·|\s+\d|\s+call|\s+result)/i.test(item?.label||'');
}

function looksLikeMarkdown(item,text){
 if(['instructions','summary','reminders'].includes(item?.category))return true;
 if(isToolResultItem(item))return false;
 return /(?:^|\n)(?:#{1,6}\s|[-*+]\s|\d+\.\s|```|\|[^\n]+\|)|\*\*[^*\n]+\*\*|`[^`\n]+`/.test(text);
}

export function detectFormat(item,text,{partialPage=false}={}){
 if(typeof text!=='string'||!text||partialPage)return {kind:'text',label:'Text',autoRaw:false};
 if((item?.category==='tooldefs'||item?.category==='tools'||item?.itemKind==='tool_def')&&/^Tool\s·\s/.test(item?.label||'')){
  const split=text.lastIndexOf('\n{');
  if(split>0){
   const schema=parseBoundedJson(text.slice(split+1));
   if(schema&&safePrettyJson(schema)!=null){
    return {kind:'tool_def',label:'Tool schema',description:text.slice(0,split),schema,autoRaw:false};
   }
  }
 }
 const parsed=parseBoundedJson(text);
 if(parsed){
  if(isToolEnvelope(parsed)){
   return {kind:'tool_envelope',label:'Tool output',parsed,autoRaw:false};
  }
  const pretty=safePrettyJson(parsed);
  if(pretty!=null){
   return {kind:'json',label:'JSON',parsed,pretty,autoRaw:false};
  }
 }
 if(looksLikeMarkdown(item,text)){
  return {kind:'markdown',label:'Markdown',autoRaw:text.length>FORMAT_AUTO_RAW_LIMIT};
 }
 return {kind:'text',label:'Text',autoRaw:false};
}

function HighlightedJson({value,pretty:precomputed,fallback}){
 const pretty=useMemo(()=>precomputed??safePrettyJson(value),[value,precomputed]);
 const [html,setHtml]=useState(null);
 useEffect(()=>{
  let alive=true;
  setHtml(null);
  if(pretty==null)return()=>{alive=false};
  const eligible=pretty.length<=HIGHLIGHT_MAX_CHARS&&pretty.split(/\r\n|\r|\n/).every(line=>line.length<=HIGHLIGHT_MAX_LINE);
  if(!eligible)return()=>{alive=false};
  import('highlight.js').then(({default:hljs})=>{
   if(!alive)return;
   const highlighted=hljs.highlight(pretty,{language:'json'}).value;
   setHtml(DOMPurify.sanitize(highlighted,{ALLOWED_TAGS:['span'],ALLOWED_ATTR:['class']}));
  }).catch(()=>{});
  return()=>{alive=false};
 },[pretty]);
 if(pretty==null)return <pre className="a-context-raw">{fallback??''}</pre>;
 if(html!=null){
  return <pre className="a-context-json a-canvas-code"><code dangerouslySetInnerHTML={{__html:html}}/></pre>;
 }
 return <pre className="a-context-json">{pretty}</pre>;
}

function formatErrorValue(error){
 if(typeof error==='string')return error;
 const pretty=safePrettyJson(error);
 return pretty||'[unformattable error]';
}

function ToolEnvelopeView({parsed,rawText}){
 const out=parsed.output;
 const isObjOut=out!==null&&typeof out==='object'&&!Array.isArray(out);
 const hasError=parsed.error!=null&&parsed.error!==false&&parsed.error!=='';
 const hasRc=isObjOut&&typeof out.returncode==='number';
 const explicitFailure=parsed.success===false||hasError||(hasRc&&out.returncode!==0);
 const explicitSuccess=!explicitFailure&&(parsed.success===true||(hasRc&&out.returncode===0));

 const renderedOutKeys=new Set();
 const textStreams=[];
 if(typeof out==='string'&&out.length>0){
  textStreams.push(['output',out]);
 }else if(isObjOut){
  if(hasRc)renderedOutKeys.add('returncode');
  for(const key of ['stdout','stderr','content']){
   if(typeof out[key]==='string'){
    renderedOutKeys.add(key);
    if(out[key].length>0)textStreams.push([key,out[key]]);
   }
  }
 }

 const restOut=isObjOut?Object.fromEntries(Object.entries(out).filter(([k])=>!renderedOutKeys.has(k))):{};
 const consumedTop=new Set(['output']);
 if(hasError||parsed.error===null)consumedTop.add('error');
 if(typeof parsed.success==='boolean')consumedTop.add('success');
 const restTop=Object.fromEntries(Object.entries(parsed).filter(([k])=>!consumedTop.has(k)));

 return <div className="a-context-envelope">
  <div className="a-context-envelope-meta">
   {hasRc&&<span className={`a-context-pill ${out.returncode===0?'is-ok':'is-err'}`}>Exit code <strong>{out.returncode}</strong></span>}
   {hasError&&<span className="a-context-pill is-err">Error <strong>{formatErrorValue(parsed.error)}</strong></span>}
   {!hasError&&explicitFailure&&<span className="a-context-pill is-err">Status <strong>Failed</strong></span>}
   {explicitSuccess&&<span className="a-context-pill is-ok">Status <strong>OK</strong></span>}
  </div>
  {textStreams.map(([name,stream])=><section key={name} className="a-context-stream">
   <header className="a-context-stream-head"><span>{name}</span><small>{stream.split('\n').length} {stream.split('\n').length===1?'line':'lines'}</small></header>
   <pre>{stream}</pre>
  </section>)}
  {Object.keys(restOut).length>0&&<section className="a-context-stream">
   <header className="a-context-stream-head"><span>Structured fields</span></header>
   <HighlightedJson value={restOut} fallback={rawText}/>
  </section>}
  {Object.keys(restTop).length>0&&<section className="a-context-stream">
   <header className="a-context-stream-head"><span>Envelope metadata</span></header>
   <HighlightedJson value={restTop} fallback={rawText}/>
  </section>}
 </div>;
}

export function FormattedBody({text,detected,rawMode,onFormatLarge}){
 let inner;
 if(rawMode||detected.kind==='text'){
  inner=<>
   {rawMode&&detected.autoRaw&&detected.kind!=='text'&&<p className="a-context-format-hint">Showing raw text ({text.length.toLocaleString()} characters) for faster rendering. <button type="button" className="a-link" onClick={onFormatLarge}>Format as {detected.label}</button></p>}
   <pre className="a-context-raw">{text}</pre>
  </>;
 }else if(detected.kind==='markdown'){
  // Restricted inspector mode: userContent preserves literal XML tags like
  // <system-reminder> and <context_file>, and omits fileContext/writingContext/inlineMermaid
  // so untrusted prompt or tool text never activates local-file or Canvas links.
  inner=<div className="a-context-formatted"><Markdown text={text} userContent/></div>;
 }else if(detected.kind==='tool_envelope'){
  inner=<ToolEnvelopeView parsed={detected.parsed} rawText={text}/>;
 }else if(detected.kind==='json'){
  inner=<HighlightedJson value={detected.parsed} pretty={detected.pretty} fallback={text}/>;
 }else{
  inner=<div className="a-context-tooldef">
   {detected.description&&<div className="a-context-formatted"><Markdown text={detected.description} userContent/></div>}
   <section className="a-context-stream">
    <header className="a-context-stream-head"><span>Parameter schema (JSON)</span></header>
    <HighlightedJson value={detected.schema} fallback={text}/>
   </section>
  </div>;
 }
 // One stable labeled outer wrapper for accessibility and layout measurements.
 return <div className="a-context-body" role="region" aria-label="Captured text">{inner}</div>;
}
