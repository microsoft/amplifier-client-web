import React,{useEffect,useMemo,useState} from 'react';
import DOMPurify from 'dompurify';
import {Markdown} from './markdown';

export const FORMAT_AUTO_RAW_LIMIT=30000;
const HIGHLIGHT_MAX_CHARS=20000;
const HIGHLIGHT_MAX_LINE=1000;

function parseBoundedJson(text){
 if(typeof text!=='string')return null;
 const trimmed=text.trim();
 if(!trimmed||trimmed.length>150000)return null;
 const first=trimmed[0],last=trimmed[trimmed.length-1];
 if(!((first==='{'&&last==='}')||(first==='['&&last===']')))return null;
 try{
  const parsed=JSON.parse(trimmed);
  return parsed&&typeof parsed==='object'?parsed:null;
 }catch{return null}
}

function isToolEnvelope(parsed){
 if(!parsed||Array.isArray(parsed)||typeof parsed!=='object')return false;
 if(!('output' in parsed))return false;
 const out=parsed.output;
 return out!==null&&typeof out==='object'&&!Array.isArray(out)&&
  ('stdout' in out||'stderr' in out||'content' in out||'returncode' in out);
}

function looksLikeMarkdown(item,text){
 if(['instructions','summary','reminders'].includes(item?.category))return true;
 return /(?:^|\n)(?:#{1,6}\s|[-*+]\s|\d+\.\s|```|\|[^\n]+\|)|\*\*[^*\n]+\*\*|`[^`\n]+`/.test(text);
}

export function detectFormat(item,text){
 if(typeof text!=='string'||!text)return {kind:'text',label:'Text',autoRaw:false};
 const autoRaw=text.length>FORMAT_AUTO_RAW_LIMIT;
 if((item?.category==='tooldefs'||item?.category==='tools'||item?.itemKind==='tool_def')&&/^Tool\s·\s/.test(item?.label||'')){
  const split=text.indexOf('\n{');
  if(split>0){
   const schema=parseBoundedJson(text.slice(split+1));
   if(schema)return {kind:'tool_def',label:'Tool schema',description:text.slice(0,split),schema,autoRaw};
  }
 }
 const parsed=parseBoundedJson(text);
 if(parsed){
  return {
   kind:isToolEnvelope(parsed)?'tool_envelope':'json',
   label:isToolEnvelope(parsed)?'Tool output':'JSON',
   parsed,
   autoRaw,
  };
 }
 if(looksLikeMarkdown(item,text)){
  return {kind:'markdown',label:'Markdown',autoRaw};
 }
 return {kind:'text',label:'Text',autoRaw:false};
}

function HighlightedJson({value}){
 const pretty=useMemo(()=>{try{return JSON.stringify(value,null,2)}catch{return String(value)}},[value]);
 const [html,setHtml]=useState(null);
 useEffect(()=>{
  let alive=true;
  setHtml(null);
  const eligible=pretty.length<=HIGHLIGHT_MAX_CHARS&&pretty.split(/\r\n|\r|\n/).every(line=>line.length<=HIGHLIGHT_MAX_LINE);
  if(!eligible)return()=>{alive=false};
  import('highlight.js').then(({default:hljs})=>{
   if(!alive)return;
   const highlighted=hljs.highlight(pretty,{language:'json'}).value;
   setHtml(DOMPurify.sanitize(highlighted,{ALLOWED_TAGS:['span'],ALLOWED_ATTR:['class']}));
  }).catch(()=>{});
  return()=>{alive=false};
 },[pretty]);
 if(html!=null){
  return <pre className="a-context-json a-canvas-code" aria-label="Captured text"><code dangerouslySetInnerHTML={{__html:html}}/></pre>;
 }
 return <pre className="a-context-json" aria-label="Captured text">{pretty}</pre>;
}

function ToolEnvelopeView({parsed}){
 const out=parsed.output||{};
 const hasError=parsed.error!=null&&parsed.error!==false&&parsed.error!=='';
 const hasRc=typeof out.returncode==='number';
 const textStreams=[
  typeof out.stdout==='string'&&out.stdout.length>0?['stdout',out.stdout]:null,
  typeof out.stderr==='string'&&out.stderr.length>0?['stderr',out.stderr]:null,
  typeof out.content==='string'&&out.content.length>0?['content',out.content]:null,
 ].filter(Boolean);
 const restOut=Object.fromEntries(Object.entries(out).filter(([k])=>!['stdout','stderr','content','returncode'].includes(k)));
 const restTop=Object.fromEntries(Object.entries(parsed).filter(([k])=>!['error','output','success'].includes(k)));
 return <div className="a-context-envelope" aria-label="Captured text">
  <div className="a-context-envelope-meta">
   {hasRc&&<span className={`a-context-pill ${out.returncode===0?'is-ok':'is-err'}`}>Exit code <strong>{out.returncode}</strong></span>}
   {hasError?<span className="a-context-pill is-err">Error <strong>{typeof parsed.error==='string'?parsed.error:JSON.stringify(parsed.error)}</strong></span>
    :<span className="a-context-pill is-ok">Status <strong>OK</strong></span>}
  </div>
  {textStreams.map(([name,stream])=><section key={name} className="a-context-stream">
   <header className="a-context-stream-head"><span>{name}</span><small>{stream.split('\n').length} {stream.split('\n').length===1?'line':'lines'}</small></header>
   <pre>{stream}</pre>
  </section>)}
  {Object.keys(restOut).length>0&&<section className="a-context-stream">
   <header className="a-context-stream-head"><span>Structured fields</span></header>
   <HighlightedJson value={restOut}/>
  </section>}
  {Object.keys(restTop).length>0&&<section className="a-context-stream">
   <header className="a-context-stream-head"><span>Envelope metadata</span></header>
   <HighlightedJson value={restTop}/>
  </section>}
 </div>;
}

export function FormattedBody({item,text,detected,rawMode,onFormatLarge}){
 if(rawMode||detected.kind==='text'){
  return <>
   {rawMode&&detected.autoRaw&&detected.kind!=='text'&&<p className="a-context-format-hint">Showing raw text ({text.length.toLocaleString()} characters) for faster rendering. <button type="button" className="a-link" onClick={onFormatLarge}>Format as {detected.label}</button></p>}
   <pre className="a-context-raw" aria-label="Captured text">{text}</pre>
  </>;
 }
 if(detected.kind==='markdown'){
  // Restricted inspector mode: userContent preserves literal XML tags like
  // <system-reminder> and <context_file>, and omits fileContext/writingContext/inlineMermaid
  // so untrusted prompt or tool text never activates local-file or Canvas links.
  return <div className="a-context-formatted" aria-label="Captured text"><Markdown text={text} userContent/></div>;
 }
 if(detected.kind==='tool_envelope'){
  return <ToolEnvelopeView parsed={detected.parsed}/>;
 }
 if(detected.kind==='json'){
  return <HighlightedJson value={detected.parsed}/>;
 }
 if(detected.kind==='tool_def'){
  return <div className="a-context-tooldef" aria-label="Captured text">
   {detected.description&&<div className="a-context-formatted"><Markdown text={detected.description} userContent/></div>}
   <section className="a-context-stream">
    <header className="a-context-stream-head"><span>Parameter schema (JSON)</span></header>
    <HighlightedJson value={detected.schema}/>
   </section>
  </div>;
 }
 return <pre className="a-context-raw" aria-label="Captured text">{text}</pre>;
}
