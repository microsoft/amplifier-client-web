import React,{useState,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {AttachmentPreview} from '../src/attachment-preview';
import {GifCanvasViewer,CanvasViewer} from '../src/canvas-viewer';
import PdfPreview from '../src/pdf-preview';
import {ImageActions} from '../src/image-actions';
import {SavedFileDownload,ArtifactFileDetails} from '../src/artifact-file-details';
import {ArtifactLinks} from '../src/inline-artifacts';
import {getDocument} from 'pdfjs-dist';
import {request} from '../src/api';
import '../src/reference.css';
import '../src/canvas-workspace.css';
const opts=window.mediaOptions;
window.intents=[];window.reports=[];window.leases={};window.held=[];window.heldReject=[];
window.validateEncrypted=async bytes=>{
 const task=getDocument({data:new Uint8Array(bytes),password:'secret',isEvalSupported:false});
 try{const pdf=await task.promise;const page=await pdf.getPage(1);return {pages:pdf.numPages,text:(await page.getTextContent()).items.map(x=>x.str).join(' ')}}
 finally{await task.destroy()}
};
// Only observed actions in this finite fixture are admitted. No runtime or host.
const allowed=new Set(['canvas.download','canvas.views.command','canvas.views.imageDraft','canvas.versions.inspect','canvas.views.inline','canvas.views.release','canvas.select','canvas.report']);
function record(action,args){window.intents.push({action,args:structuredClone(args)});if(!allowed.has(action))throw Error('Unexpected effect '+action)}
function Fixture(){
 const [kind,setKind]=useState(opts.kind||'pdf'),[version,setVersion]=useState(1),[resource,setResource]=useState('ordinary'),[attachment,setAttachment]=useState(null),[visible,setVisible]=useState(true),[gallery,setGallery]=useState(null),[leases,setLeases]=useState([]);
 const opener=useRef(null),[draft,setDraft]=useState('private Ω draft');
 const revision=opts.revisions[resource+':'+version]||opts.revisions['ordinary:'+version];
 const canvas={id:resource,sessionId:'media-session',selectedVersion:version,revision:version,viewId:'primary',resourceId:resource,resourceRevision:revision,generation:version,title:'Owned media'};
 const report=React.useCallback((...row)=>{window.reports.push({resource,version,row});return Promise.resolve({accepted:true})},[resource,version]);
 const dispatch=React.useCallback(async(action,args)=>{
  record(action,args);
  if(window.holdAction===action)return new Promise((resolve,reject)=>{window.held.push(resolve);window.heldReject.push(reject)});
  if(window.refuseAction===action)throw Error('Owned fixture refusal');
  // Real api.request turns an HTTP accepted:false receipt into a rejection.
  // Returning accepted:false directly to ImageActions is not a real caller.
  if(window.rejectAction===action)return request('/api/actions',{method:'POST',body:{action,args}});
  if(action==='canvas.versions.inspect')return {accepted:true,result:{id:args.id,version:args.version,filePaths:{},...(args.id==='pdf-details'?{}:{download:{url:'/saved/'+(window.savedMode||'valid')+'?version='+args.version,filename:'owned-v'+args.version+'.txt'}})}};
  if(action==='canvas.views.inline'){
   // The first real resolve activates the renderer, advancing generation 0→1.
   const v={viewId:'inline-'+crypto.randomUUID(),resourceId:args.resourceId,resourceRevision:opts.revisions[args.resourceId+':'+args.version],generation:1,dirty:false,view:{},available:true,renderer:'builtin.canvas.image',choices:[{id:'builtin.canvas.image'}]};window.leases[v.viewId]=v;setLeases(rows=>[...rows,v]);return {accepted:true,result:v};
  }
  if(action==='canvas.select')setGallery(args.presentation==='canvas'?args.id:null);
  return {accepted:true,result:action==='canvas.views.imageDraft'?{status:'attached',attachmentId:'f'.repeat(32),sent:false}:{status:'ok'}};
 },[]);
 const item={id:resource,sessionId:'media-session',version,sha256:opts.gifShas[version]||opts.gifShas[1],title:'Two moving color frames',filename:'owned.gif',media:{mimeType:'image/gif',loopCount:0}};
 const gifCanvas={...canvas,mediaReference:{messageId:'media-message',item}};
 if(resource==='invalid')gifCanvas.mediaReference={messageId:'',item};
 const rows=['gallery-a','gallery-b'].map(id=>({id,kind:'image',sessionId:'media-session',title:id,revision:1,versions:[{version:1,title:id}],publications:[{messageId:'media-message',version:1}]}));
 const state={selectedSessionId:'media-session',selectedWorkspaceId:undefined,canvasArtifacts:rows,sessions:[{id:'media-session'}],canvas:gallery?{id:gallery,open:true,selectedVersion:1}:null,canvasWorkspace:{views:leases,presentations:[]}};
 window.setLeaseGeneration=(viewId,generation)=>setLeases(rows=>rows.map(row=>row.viewId===viewId?{...row,generation}:row));
 React.useEffect(()=>{window.currentLeases=leases},[leases]);
 window.setMedia=({kind:k,version:v,resource:r,show}={})=>{if(k)setKind(k);if(v)setVersion(v);if(r)setResource(r);if(show!==undefined)setVisible(show)};
 window.showAttachment=(id='a',name='owned.png')=>setAttachment({id:id.repeat(32),name,mime:'image/png',url:'/api/attachments/'+id.repeat(32)});
 return <><label>Private draft<textarea aria-label="Private draft" value={draft} onChange={e=>setDraft(e.target.value)}/></label><button ref={opener} onClick={()=>window.showAttachment()}>Preview owned image</button><button onClick={()=>setVisible(v=>!v)}>Hide or return</button>
 <div aria-label="Reader" style={{height:80,overflow:'auto'}}><p style={{height:400}}>Reading context Ω preserved</p></div>
 <section aria-label="Owned consumer" data-source={resource+':'+version}>{visible&&(kind==='pdf'?<PdfPreview {...{canvas,report}} act={dispatch}/>:kind==='gif'?<GifCanvasViewer canvas={gifCanvas} act={dispatch} reportStatus={report}/>:kind==='image'?<CanvasViewer canvas={{...canvas,kind:'image',content:opts.imageSources[resource]||opts.imageSources.ordinary}} act={dispatch} dispatch={dispatch}/>:kind==='actions'?<ImageActions {...{canvas,dispatch}}/>:kind==='saved'?<SavedFileDownload target={{id:resource,version,sessionId:'media-session'}} dispatch={dispatch}/>:kind==='pdf-details'?<ArtifactFileDetails target={{id:'pdf-details',version,sessionId:'media-session'}} dispatch={dispatch}/>:kind==='gallery'?<ArtifactLinks state={state} message={{id:'media-message'}} dispatch={dispatch}/>:null)}</section>
 {attachment&&<AttachmentPreview file={attachment} privateDraft opener={opener.current} onClose={()=>setAttachment(null)}/>}
 </>;
}
createRoot(document.getElementById('amp-one')).render(<Fixture/>);
