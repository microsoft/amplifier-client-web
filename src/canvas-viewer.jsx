import {selectedReference,sourceLineLookup} from './canvas-reference';
import {CanvasControl,CanvasPrimaryAction,usePrimaryCanvas} from './canvas-controls';
import {ImageActions} from './image-actions';
import {clientUrl} from './api';
import React,{lazy,Suspense,useCallback,useEffect,useId,useMemo,useRef,useState} from 'react';
import {Code,Eye,Copy,ZoomIn,ZoomOut,Maximize,Check,AlertCircle,RotateCw} from 'lucide-react';
import {Markdown} from './markdown';
import {FormattedCopy} from './formatted-copy';
import {BlockCopy,CopyControl} from './block-copy.js';
import {MediaFigure,validateMediaMetadata} from './inline-media';
import {computeNaturalZoom,diagramTransform,useDiagramNavigation} from './diagram-navigation';
import {SavedFileDownload} from './artifact-file-details';
import {mermaidSvgDataUri,renderMermaidSvg} from './mermaid-diagram.js';
import {canvasReloadAriaKeyShortcut,canvasReloadTooltip,dispatchCanvasReload,isCanvasReloadBlocked,isCanvasReloadShortcut,isFocusInsideCanvas} from './canvas-reload.js';

const PdfPreview=lazy(()=>import('./pdf-preview'));
const localReport=()=>Promise.resolve();
const viewAction=(canvas,act,patch)=>act('canvas.view',{id:canvas.id,patch});
function useReport(canvas,act,part='preview'){
 // Refresh adapters within one view without retargeting callbacks from an old
 // definition/generation. Media keeps a stable callback for backpressure.
 const bound=useMemo(()=>({current:act}),[canvas.id,canvas.viewId,canvas.resourceRevision,canvas.generation,part]);
 bound.current=act;
 return useMemo(()=> (status,message='',detail={})=>{if(canvas.id)return bound.current('canvas.report',{id:canvas.id,part,status,message:String(message).slice(0,2000),...detail})},[bound,canvas.id,part]);
}

export function GifCanvasViewer({canvas,act,reportStatus}){
 const report=useReport(canvas,act);
 const reference=useMemo(()=>{
  try{
   const value=canvas.mediaReference;
   if(!value||typeof value.messageId!=='string'||!value.messageId||value.messageId.length>200)
    throw Error('The retained GIF reference is unavailable.');
   validateMediaMetadata({items:[value.item],overflow:false,mediaRevision:0},canvas.sessionId);
   if(value.item.media.mimeType!=='image/gif')throw Error('This artifact is not a retained GIF.');
   return value;
  }catch(error){return {error:error.message}}
 },[canvas.mediaReference,canvas.sessionId]);
 const statusRef=useRef(reportStatus);statusRef.current=reportStatus;
 const reportMedia=useMemo(()=>payload=>{
  const status=payload.renderState==='loading'?'pending':payload.renderState;
  const message=payload.detail||`${payload.renderState} · ${payload.playback} · ${payload.presentedFrames} frames`;
  // Both client-local reports belong to one notification. Even a rejection
  // must wait for the other transport before MediaReporter can flush again.
  return Promise.allSettled([report(status,message),statusRef.current?.(status==='pending'?'loading':status,message)])
   .then(results=>{const failed=results.find(row=>row.status==='rejected');if(failed)throw failed.reason;return results.map(row=>row.value)});
 },[report]);
 useEffect(()=>{
  if(reference.error){report('error',reference.error);reportStatus?.('error',reference.error)}
 },[reference.error,report,reportStatus]);
 return reference.error?<p role="alert">{reference.error}</p>:<div className="a-canvas-viewer a-inline-media">
  <MediaFigure item={reference.item} messageId={reference.messageId} reportMedia={reportMedia}/>
 </div>;
}
export function Diagram({kind,source,canvas,act,part='preview',embedded=false,sourceLine,unreported=false}){
 // Omit canvas.generation so generation-only rebinds (pane/tab transitions on
 // the same artifact revision) preserve live zoom/pan state without remounting.
 // Include canvas.view?.reload so explicit reload re-renders the diagram cleanly.
 return <DiagramView key={[canvas.id,canvas.selectedVersion,canvas.resourceRevision,kind,part,canvas.view?.reload||0].join(':')} {...{kind,source,canvas,act,part,embedded,sourceLine,unreported}}/>;
}
function DiagramView({kind,source,canvas,act,part,embedded,sourceLine,unreported}){
 const id=useId().replace(/[^a-zA-Z0-9]/g,''),report=useReport(canvas,act,part),[result,setResult]=useState({}),[natural,setNatural]=useState(null);
 const reportRef=useRef(report);reportRef.current=report;
 const reportKey=`${canvas.viewId??''}:${canvas.generation??''}`;
 const reportKeyRef=useRef(reportKey);reportKeyRef.current=reportKey;
 const lastReportRef=useRef(null);
 const reportedKeyRef=useRef(reportKey);
 const view=canvas.view||{};
 const navigation=useDiagramNavigation(view,patch=>viewAction(canvas,act,patch),!embedded,{natural});
 const {zoom}=navigation.value;
 useEffect(()=>{
  let active=true,worker,timer;setResult({});setNatural(null);const detail=sourceLine?{sourceLine}:{};
  lastReportRef.current=null;
  reportedKeyRef.current=reportKeyRef.current;
  reportRef.current('pending','',detail);
  const complete=value=>{
   if(!active)return;
   clearTimeout(timer);worker?.terminate();
   setResult(value);
   const status=value.error?'error':'ready',message=value.error||'Diagram rendered';
   lastReportRef.current={status,message,detail};
   reportedKeyRef.current=reportKeyRef.current;
   reportRef.current(status,message,detail);
  };
  if(source.length>50000){complete({error:'Diagrams must be 50,000 characters or smaller.'});return}
  if(kind==='dot'){
   worker=new Worker(new URL('./graphviz.worker.js',import.meta.url),{type:'module'});
   timer=setTimeout(()=>complete({error:'Diagram layout took too long. Simplify the graph and try again.'}),15000);
   worker.onmessage=e=>complete(e.data);worker.onerror=e=>complete({error:e.message||'Graph renderer failed'});
   worker.postMessage({source,engine:view.engine||'dot'});
  }else{
   // The Canvas diagram stage always uses a light surface (color-scheme: light),
   // so keep Canvas Mermaid diagrams on the light palette in all app themes.
   renderMermaidSvg(source,'light',`canvas${id}`).then(svg=>complete({svg})).catch(e=>complete({error:e.message||String(e)}));
  }
  return()=>{active=false;clearTimeout(timer);worker?.terminate()};
 },[kind,source,view.engine,id,sourceLine]);
 // Re-send the last settled render/error status when generation advances on a
 // retained view (mirroring HtmlPreview) so host quality feedback stays accurate
 // while live zoom/pan state is preserved.
 useEffect(()=>{
  const last=lastReportRef.current;
  if(!last||reportedKeyRef.current===reportKey)return;
  reportedKeyRef.current=reportKey;
  reportRef.current(last.status,last.message,last.detail);
 },[reportKey]);
 const uri=useMemo(()=>result.svg?mermaidSvgDataUri(result.svg):null,[result.svg]);
 const set=patch=>viewAction(canvas,act,patch),selected=result.nodes?.find(n=>n.name===view.node);
 const effectiveFit=navigation.fitScale;
 const naturalZoom=computeNaturalZoom(effectiveFit,navigation.maxZoom);
 return <div className={`a-diagram ${embedded?'embedded':''}`}>
  {!embedded&&<div className="a-canvas-toolbar a-diagram-toolbar" role="group" aria-label="Diagram view">
   <button type="button" className="a-icon" aria-label="Zoom out" data-action="canvas.view" onClick={()=>navigation.zoom(1/1.2)}><ZoomOut/></button><span ref={navigation.zoomTextRef}>{`${Math.round(zoom*100)}%`}</span>
   <button type="button" className="a-icon" aria-label="Zoom in" data-action="canvas.view" onClick={()=>navigation.zoom(1.2)}><ZoomIn/></button>
   <button type="button" className="a-soft" data-action="canvas.view" onClick={navigation.fit}><Maximize/>Fit</button>
   {naturalZoom&&<button type="button" className="a-soft" aria-label="1:1 actual size" data-action="canvas.view" onClick={()=>navigation.zoomTo(naturalZoom)}>1:1</button>}
   {kind==='dot'&&<select aria-label="Graph layout" data-action="canvas.view" value={view.engine||'dot'} onChange={e=>navigation.reset({engine:e.target.value,node:''})}>{[['dot','Flow'],['neato','Network'],['fdp','Spread'],['sfdp','Large network'],['circo','Circular'],['twopi','Radial']].map(([engine,label])=><option key={engine} value={engine}>{label}</option>)}</select>}
   <span className="a-diagram-hint">Drag to pan · Scroll to zoom</span>
  </div>}
  {result.error?<div className="a-canvas-result error" role="alert"><AlertCircle/><span>{sourceLine?`Diagram at source line ${sourceLine}: `:''}{unreported?'This local preview could not be rendered. Its result is not included in saved artifact feedback.':'Preview could not be rendered. See the saved artifact feedback.'}</span></div>:uri?<div ref={navigation.ref} className="a-diagram-stage" tabIndex={0} aria-label={embedded?'Diagram. Scroll to explore; arrow keys scroll.':'Diagram. Drag to pan; scroll to zoom. Arrow keys move; plus and minus zoom; zero fits.'} {...navigation.events}><img ref={embedded?undefined:navigation.contentRef} alt={canvas.title||'Diagram'} draggable="false" src={uri} onLoad={event=>setNatural({width:event.currentTarget.naturalWidth,height:event.currentTarget.naturalHeight})} style={embedded?undefined:{width:effectiveFit?natural.width*effectiveFit:undefined,height:effectiveFit?natural.height*effectiveFit:undefined,visibility:effectiveFit?'visible':'hidden',transform:diagramTransform(navigation.value)}}/></div>:<p role="status">Drawing diagram…</p>}
  {navigation.error&&<p role="status">{navigation.error}</p>}
  {!embedded&&result.nodes?.length>0&&<details className="a-node-inspector"><summary>Node details · {result.nodes.length}</summary><label>Inspect a node<select aria-label="Inspect graph node" data-action="canvas.view" value={view.node||''} onChange={e=>set({node:e.target.value})}><option value="">Choose a node…</option>{result.nodes.map(n=><option key={n.name} value={n.name}>{n.label&&n.label!=='\\N'?n.label+' ('+n.name+')':n.name}</option>)}</select></label>{selected&&<dl>{Object.entries(selected).map(([key,value])=><React.Fragment key={key}><dt>{key}</dt><dd>{typeof value==='object'?JSON.stringify(value):String(value)}</dd></React.Fragment>)}</dl>}</details>}
 </div>;
}
function CanvasMarkdown({canvas,act}){
 const report=useReport(canvas,act),inventory=useMemo(()=>({parts:new Set(),complete:true}),[canvas.content]);
 const lineAt=useMemo(()=>sourceLineLookup(String(canvas.content||'')),[canvas.content]);
 const overrides=useMemo(()=>({pre:({children})=><div className="a-canvas-code-block">{children}</div>,code:({className,children,node,...props})=>{
  const language=/language-(\w+)/.exec(className||'')?.[1],source=String(children).replace(/\n$/,'');
  if(!['mermaid','dot','graphviz'].includes(language))return <code className={className} {...props}>{children}</code>;
  // Inventory comes from the actual Markdown renderer, including nested fences
  // and writing blocks, not a second regex parser or a second rendering pass.
  const offset=Number(props['data-canvas-fence-offset']),part=`fence-${offset}`;
  const mapped=Number.isInteger(offset)&&offset>=0;
  const tracked=mapped&&(inventory.parts.has(part)||inventory.parts.size<99);
  if(tracked)inventory.parts.add(part);else inventory.complete=false;
  // Editing a writing copy retains its preview, but it cannot report evidence
  // about the immutable saved definition or consume its bounded report slots.
  return <Diagram kind={language==='mermaid'?'mermaid':'dot'} source={source} canvas={canvas} act={tracked?act:localReport} embedded unreported={!tracked} part={tracked?part:`local-${node?.position?.start?.offset||0}`} sourceLine={mapped?lineAt(offset):undefined}/>;
 }}),[canvas.id,canvas.content,canvas.resourceRevision,canvas.generation,act,inventory,lineAt]);
 useEffect(()=>{report('ready','Markdown displayed',{parts:[...inventory.parts].slice(0,99),partsComplete:inventory.complete&&inventory.parts.size<=99})},[inventory,report]);
 return <Markdown text={canvas.content} overrides={overrides} mapSource/>;
}
function CodePreview({text}){
 const [result,setResult]=useState(null);
 useEffect(()=>{
  let current=true;
  // Automatic language detection is optional presentation, not a source limit.
  // Bound both total input and individual lines before invoking synchronous
  // language grammars; long/repetitive lines can otherwise block the reader.
  const highlight=text.length<=20000&&text.split(/\r\n|\r|\n/).every(line=>line.length<=1000);
  if(highlight)import('highlight.js').then(({default:h})=>{
   if(!current)return;
   const html=h.highlightAuto(text).value;
   if(current)setResult({text,html});
  }).catch(()=>{if(current)setResult(null)});
  return()=>{current=false};
 },[text]);
 const html=result?.text===text?result.html:'';
 return html?<pre className="a-canvas-code"><code dangerouslySetInnerHTML={{__html:html}}/></pre>:<pre className="a-canvas-code">{text}</pre>;
}
export function CanvasViewer({canvas,act,dispatch,active=true,workspaceManaged=false}){
 const primary=usePrimaryCanvas();
 const managed=primary||workspaceManaged;
 const report=useReport(canvas,act),view=canvas.view||{},source=canvas.content||'',rich=!['text','image','pdf'].includes(canvas.kind);
 const reportCopy=useReport(canvas,act,'clipboard');
 const copyIdentity=[canvas.id,canvas.selectedVersion,canvas.revision,canvas.resourceRevision,canvas.generation].join(':');
 const previewIdentity=[canvas.id,canvas.selectedVersion,canvas.revision,canvas.resourceRevision].join(':');
 const inlineSourceCopy=canvas.kind!=='pdf'&&!canvas.contentResource&&(view.source||['text','code','mermaid','dot'].includes(canvas.kind));
 const textBody=useRef(null),viewerRef=useRef(null),quoteControl=useRef(null),quotePending=useRef(false),[selection,setSelection]=useState(null),[quoting,setQuoting]=useState(false),[quoteNotice,setQuoteNotice]=useState('');
 const [reloadError,setReloadError]=useState(''),[reloading,setReloading]=useState(false),reloadPending=useRef(false);
 const reloadToken=view.reload||0;
 const reloadLabel=canvasReloadTooltip(),reloadKeyShortcut=canvasReloadAriaKeyShortcut();
 const reloadCanvas=useCallback(async()=>{
  if(!canvas?.id||reloadPending.current)return;
  if(isCanvasReloadBlocked({})){setReloadError('Save or discard your unfinished Canvas edits before reloading.');return}
  reloadPending.current=true;setReloading(true);
  try{
   const result=await dispatchCanvasReload({canvas,act,dispatch});
   if(result?.blocked){setReloadError(result.reason||'Save or discard your unfinished Canvas edits before reloading.');return}
   setReloadError('');
  }catch(error){setReloadError(error.message||'Could not reload the canvas preview.')}
  finally{reloadPending.current=false;setReloading(false)}
 },[canvas,act,dispatch]);
 useEffect(()=>{
  if(managed||!active||!canvas?.id||typeof window==='undefined')return;
  const onKeyDown=event=>{
   if(!isCanvasReloadShortcut(event))return;
   if(!isFocusInsideCanvas(viewerRef.current,typeof document!=='undefined'?document.activeElement:null,event.target))return;
   event.preventDefault();
   reloadCanvas();
  };
  window.addEventListener('keydown',onKeyDown);
  return()=>window.removeEventListener('keydown',onKeyDown);
 },[managed,active,canvas?.id,reloadCanvas]);
 useEffect(()=>{setReloadError('')},[canvas.id,canvas.resourceRevision,canvas.generation,reloadToken]);
 const referenceable=['markdown','text'].includes(canvas.kind)&&!view.source;
 useEffect(()=>{
  setSelection(null);setQuoteNotice('');
  if(!referenceable)return;
  const changed=()=>{if(quotePending.current||quoteControl.current?.contains(document.activeElement))return;setSelection(selectedReference(textBody.current,window.getSelection(),source));setQuoteNotice('')};
  document.addEventListener('selectionchange',changed);return()=>document.removeEventListener('selectionchange',changed);
 },[source,referenceable,canvas.id,canvas.resourceRevision]);
 async function referenceText(){
  if(!selection?.excerpt||quotePending.current)return;
  quotePending.current=true;setQuoting(true);setQuoteNotice('');
  try{const result=await act('canvas.reference',{id:canvas.id,sessionId:canvas.sessionId,version:canvas.selectedVersion||canvas.revision||canvas.latestVersion,...selection});if(result?.result?.status==='referenced'){setQuoteNotice('Reference added to your draft. Nothing was sent.');setSelection(null);window.getSelection()?.removeAllRanges()}}
  catch(error){setQuoteNotice(error.message||'The reference could not be added.')}
  finally{quotePending.current=false;setQuoting(false)}
 }
 const parsed=useMemo(()=>{if(!['json','jsonl'].includes(canvas.kind))return{};try{return{value:canvas.kind==='json'?JSON.parse(source):source.split('\n').filter(l=>l.trim()).map(l=>JSON.parse(l))}}catch(e){return{error:e.message}}},[canvas.kind,source]);
 useEffect(()=>{if(!view.source&&!['markdown','html','babylon','image','pdf','dot','mermaid'].includes(canvas.kind))report(parsed.error?'error':'ready',parsed.error||'Preview ready')},[canvas.id,canvas.kind,parsed.error,report,view.source]);
 const quality=canvas.quality||{status:'not_checked',message:'Saved; rendering has not been checked.',diagnostics:[]};
 const error=quality.status==='issues',rendered=quality.status==='rendered';
 return <div className="a-canvas-viewer" ref={viewerRef}>
  <CanvasPrimaryAction><div className="a-canvas-toolbar a-canvas-view-choice">
   {rich&&<><button type="button" className="a-soft" aria-pressed={!view.source} data-action="canvas.view" onClick={()=>viewAction(canvas,act,{source:false})}><Eye/>Preview</button><button type="button" className="a-soft" aria-pressed={!!view.source} data-action="canvas.view" onClick={()=>viewAction(canvas,act,{source:true})}><Code/>Source</button></>}
   {!managed&&<button type="button" className="a-icon a-canvas-reload" aria-label="Reload canvas preview" aria-keyshortcuts={reloadKeyShortcut} title={reloadLabel} data-tooltip={reloadLabel} data-action="canvas.view" data-canvas-reload="true" aria-disabled={reloading||undefined} disabled={reloading} onClick={reloadCanvas}><RotateCw aria-hidden="true"/></button>}
  </div></CanvasPrimaryAction>
  {reloadError&&<p role="alert" className="a-renderer-notice">{reloadError}</p>}
  <CanvasControl><div className="a-canvas-common-actions">
   <span className="a-canvas-format">{canvas.kind}</span>
   {canvas.kind==='markdown'&&<FormattedCopy source={source} identity={copyIdentity} sourceUrl={canvas.contentResource?clientUrl(`/api/canvas/${canvas.id}/source?version=${canvas.selectedVersion??canvas.revision??1}`):undefined}/>}
   {!['image','pdf'].includes(canvas.kind)&&(primary||!inlineSourceCopy&&!(view.source&&canvas.contentResource))&&<button type="button" className="a-icon" aria-label="Copy canvas source" data-action="canvas.copy" onClick={()=>act('canvas.copy',{id:canvas.id})}><Copy/><span>Copy</span></button>}
  </div></CanvasControl>
  <CanvasPrimaryAction>{!['image','pdf'].includes(canvas.kind)&&dispatch&&<SavedFileDownload target={{id:canvas.id,version:canvas.selectedVersion??canvas.revision??canvas.latestVersion,sessionId:canvas.sessionId}} dispatch={dispatch} label="Download canvas source" compact detailsFeedback/>}</CanvasPrimaryAction>
  {canvas.kind==='image'&&dispatch&&<ImageActions canvas={canvas} dispatch={dispatch}/>}
  {referenceable&&<div className="a-canvas-reference" ref={quoteControl}><button type="button" className="a-soft" data-action="canvas.reference" disabled={quoting||!selection?.excerpt} onMouseDown={event=>event.preventDefault()} onClick={referenceText}>{quoting?'Adding reference…':'Reference in chat'}</button><span role="status" className="a-caption">{quoteNotice||selection?.error||(selection?.excerpt?`${[...selection.excerpt].length} characters selected`:'Select document text to quote in your draft.')}</span></div>}
  <div className="a-canvas-preview" ref={textBody} tabIndex={referenceable?0:undefined} aria-label={referenceable?'Document text':undefined} data-reload-epoch={reloadToken||undefined}>
   {inlineSourceCopy&&<CopyControl text={source} label="Copy canvas source" identity={copyIdentity} onResult={reportCopy}/>}
   {canvas.kind==='pdf'?<Suspense fallback={<p role="status">Loading PDF viewer…</p>}><PdfPreview key={`${previewIdentity}:${reloadToken}`} canvas={canvas} report={report} act={act}/></Suspense>:view.source?(canvas.contentResource?<StoredSource key={`${previewIdentity}:${reloadToken}`} canvas={canvas}/>:<CodePreview key={`${previewIdentity}:${reloadToken}`} text={source}/>):['html','babylon'].includes(canvas.kind)?<HtmlPreview canvas={canvas} act={act} active={active}/>:['mermaid','dot'].includes(canvas.kind)?<Diagram kind={canvas.kind} source={source} canvas={canvas} act={act}/>:canvas.kind==='markdown'?<CanvasMarkdown key={`${previewIdentity}:${reloadToken}`} canvas={canvas} act={act}/>:canvas.kind==='image'?<img key={`${previewIdentity}:${reloadToken}`} className="a-canvas-image" src={source} alt={canvas.title||'Workspace image'} onLoad={()=>report('ready','Image loaded')} onError={()=>report('error','This image could not be decoded')}/>:['json','jsonl'].includes(canvas.kind)?parsed.error?<BlockCopy text={parsed.error} label="Copy preview error" identity={copyIdentity}><div className="a-canvas-result error" role="alert">{parsed.error}</div></BlockCopy>:<StructuredData key={`${previewIdentity}:${reloadToken}`} value={parsed.value} canvas={canvas} act={act}/>:canvas.kind==='code'?<CodePreview key={`${previewIdentity}:${reloadToken}`} text={source}/>:<pre key={`${previewIdentity}:${reloadToken}`} className="a-canvas-plain"><span data-canvas-source-start="0" data-canvas-source-end={source.length} data-canvas-literal="true">{source}</span></pre>}
  </div>
  <CanvasControl inline={!rendered}><div className={`a-canvas-result ${error?'error':rendered?'success':''}`} role="status" aria-label="Artifact quality feedback">{error?<AlertCircle/>:rendered?<Check/>:null}<span>{quality.message}{quality.diagnostics?.map((item,index)=><span key={index} style={{display:'block'}}>{item.sourceLine?`Source line ${item.sourceLine}: `:''}{item.message}</span>)}{quality.truncated&&<span>More diagnostic detail was omitted.</span>}</span></div></CanvasControl>
  {canvas.renderReports?.clipboard?.message&&<CanvasControl inline={canvas.renderReports.clipboard.status==='error'}><p role="status">{canvas.renderReports.clipboard.message}</p></CanvasControl>}
 </div>;
}
function StructuredData({value,canvas,act}){
 const query=canvas.view?.query||'',rows=Array.isArray(value)?value:[value],filtered=rows.map((v,i)=>({v,i})).filter(({v})=>!query||JSON.stringify(v).toLowerCase().includes(query.toLowerCase()));
 return <div className="a-canvas-data"><input aria-label="Filter data records" type="search" placeholder="Filter records…" value={query} data-action="canvas.view" onChange={e=>viewAction(canvas,act,{query:e.target.value})}/><small>{filtered.length} of {rows.length} records</small>{filtered.slice(0,200).map(({v,i})=>{const text=JSON.stringify(v,null,2);return <BlockCopy key={i} text={text} label={`Copy record ${i+1} as JSON`} identity={[canvas.id,canvas.selectedVersion,canvas.resourceRevision].join(':')}><pre>{text}</pre></BlockCopy>})}{filtered.length>200&&<p>Showing the first 200 matches. Narrow the filter to see more.</p>}</div>;
}

function HtmlPreview({canvas,act,active=true}){
 const frame=useRef(null),report=useReport(canvas,act),reportRef=useRef(report),actRef=useRef(act),activeRef=useRef(active),sent=useRef(null);
 const lastRenderRef=useRef(null),lastSnapshotRef=useRef(null),mountGenRef=useRef(canvas.generation),reportedGenRef=useRef(null),snapshotGenRef=useRef(null),pendingSnapshotRef=useRef(false);
 const [reloadEpoch,setReloadEpoch]=useState(0);
 const viewReload=canvas.view?.reload||0;
 reportRef.current=report;actRef.current=act;activeRef.current=active;
 // Keep iframe src stable across generation-only rebinds (tab/chat switches)
 // while renderIdentity is unchanged so pooled HTML/Babylon iframes never reload.
 // Explicit canvas.view.reload advances mountKey to trigger a clean iframe reload.
 const mountKey=`${canvas.renderIdentity||`${canvas.resourceRevision}:${canvas.generation}`}:${viewReload}`;
 useEffect(()=>{
  lastRenderRef.current=null;lastSnapshotRef.current=null;pendingSnapshotRef.current=false;
  mountGenRef.current=canvas.generation;reportedGenRef.current=canvas.generation;snapshotGenRef.current=null;
  reportRef.current('pending','Loading HTML document');
 },[canvas.id,canvas.viewId,mountKey,reloadEpoch]);
 // On resume of a still-mounted pooled preview (generation advanced while
 // mountKey stayed unchanged):
 // - If the initial load never reported a render (e.g. two back-to-back
 //   canvas.show calls caused the first /document fetch to get 409), reload
 //   once with the current generation so the preview self-heals instead of
 //   staying blank.
 // - Otherwise confirm live status, replay any cached snapshot, and ALWAYS
 //   request a fresh bridge snapshot (even when lastSnapshotRef is null
 //   because the document finished loading while parked display:none).
 useEffect(()=>{
  if(!active)return;
  if(!lastRenderRef.current){
   if(mountGenRef.current!==canvas.generation){
    mountGenRef.current=canvas.generation;
    setReloadEpoch(epoch=>epoch+1);
   }
   return;
  }
  if(reportedGenRef.current!==canvas.generation){
   reportedGenRef.current=canvas.generation;
   reportRef.current(lastRenderRef.current.status,lastRenderRef.current.message);
  }
  if(pendingSnapshotRef.current||snapshotGenRef.current!==canvas.generation){
   pendingSnapshotRef.current=false;
   snapshotGenRef.current=canvas.generation;
   if(lastSnapshotRef.current)actRef.current('canvas.snapshot',{id:canvas.id,document:lastSnapshotRef.current});
   frame.current?.contentWindow?.postMessage?.({type:'canvas-refresh-snapshot',id:canvas.id},'*');
  }
 },[active,canvas.id,canvas.generation,mountKey]);
 useEffect(()=>{
  const receive=e=>{
   if(e.source!==frame.current?.contentWindow||e.data?.id!==canvas.id)return;
   if(e.data.type==='canvas-render'&&['ready','error'].includes(e.data.status)){
    const status=e.data.status,message=String(e.data.message||'').slice(0,2000);
    lastRenderRef.current={status,message};
    if(activeRef.current){reportedGenRef.current=canvas.generation;reportRef.current(status,message);}
   }
   if(e.data.type==='canvas-snapshot'){
    const data=e.data.document;if(!data||typeof data.text!=='string'||!Array.isArray(data.controls))return;
    const document={text:data.text.slice(0,16000),controls:data.controls.slice(0,100).map(c=>({id:String(c.id||'').slice(0,100),tag:String(c.tag||'').slice(0,30),type:String(c.type||'').slice(0,30),label:String(c.label||'').slice(0,200),value:String(c.value||'').slice(0,4000),disabled:!!c.disabled}))};
    if(activeRef.current){
     lastSnapshotRef.current=document;pendingSnapshotRef.current=false;snapshotGenRef.current=canvas.generation;
     actRef.current('canvas.snapshot',{id:canvas.id,document});
    }else if(document.controls.length||!lastSnapshotRef.current?.controls?.length){
     // A parked (display:none) iframe reports empty visible controls because
     // getClientRects() is empty; never clobber the last visible control map.
     lastSnapshotRef.current=document;pendingSnapshotRef.current=true;
    }
   }
  };
  window.addEventListener('message',receive);return()=>window.removeEventListener('message',receive);
 },[canvas.id,canvas.generation]);
 useEffect(()=>{const request=canvas.interaction;if(request&&sent.current!==request.requestId){sent.current=request.requestId;frame.current?.contentWindow?.postMessage({type:'canvas-interact',...request},'*')}},[canvas.interaction]);
 const src=useMemo(()=>clientUrl(`/api/canvas/${canvas.id}/document`+((canvas.viewId||viewReload)?'?'+new URLSearchParams({...(canvas.viewId?{viewId:canvas.viewId,resourceId:canvas.id,resourceRevision:canvas.resourceRevision,generation:canvas.generation}:{}),...(viewReload?{reload:String(viewReload)}:{})}):'')),[canvas.id,canvas.viewId,mountKey,reloadEpoch,viewReload]);
 return <iframe key={`${mountKey}:${reloadEpoch}`} ref={frame} title={canvas.title||'Interactive canvas'} className="a-canvas-html" sandbox="allow-scripts" referrerPolicy="no-referrer" src={src}/>;
}


function StoredSource({canvas}){
 const [result,setResult]=useState({});
 useEffect(()=>{const controller=new AbortController();setResult({});fetch(clientUrl(`/api/canvas/${canvas.id}/source?version=${canvas.selectedVersion??canvas.revision??1}`),{signal:controller.signal}).then(async response=>{if(!response.ok)throw Error('The saved source could not be loaded.');return response.text()}).then(text=>setResult({text})).catch(error=>{if(error.name!=='AbortError')setResult({error:error.message})});return()=>controller.abort()},[canvas.id,canvas.selectedVersion,canvas.revision]);
 return result.error?<p role="alert">{result.error}</p>:result.text===undefined?<p role="status">Loading saved source…</p>:<BlockCopy text={result.text} label="Copy canvas source"><CodePreview text={result.text}/></BlockCopy>;
}
