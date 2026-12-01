// Synthetic controlled producers; production controls, no host/model/action effect.
import React,{useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MarkdownComposer} from '../../src/markdown-composer.jsx';
import {ComposerReturnSettings} from '../../src/composer-return-preference.jsx';
import {ComposerAdd} from '../../src/composer-add.jsx';
import {AttachmentStrip,readAttachment} from '../../src/chat-controls.jsx';
import {MessageInteractions,QuoteCard} from '../../src/message-interactions.jsx';
import {FormattedCopy} from '../../src/formatted-copy.jsx';
import {ImageActions} from '../../src/image-actions.jsx';
import {InlineMedia,MediaFigure} from '../../src/inline-media.jsx';
import {ArtifactLinks} from '../../src/inline-artifacts.jsx';
import {Markdown} from '../../src/markdown.js';
import '../../src/base.css';
import '../../src/reference.css';
import '../../src/composer-options.jsx';

const sessionId='chat38-synthetic-c',messageId='message-c';
const inlineTarget={viewId:'inline-2966c179-3abf-4f0e-8155-66a927504655',resourceId:'1'.repeat(32),resourceRevision:'a'.repeat(64),generation:1};
const versionTarget=version=>version===2?{...inlineTarget,viewId:'inline-2966c179-3abf-4f0e-8155-66a927504656',resourceRevision:'b'.repeat(64)}:inlineTarget;
export const excerpt='café é 東京 synthetic quote';
async function quote(id,text=excerpt){return {id,sessionId,messageId:id,role:'assistant',origin:'assistant',speaker:'Amplifier',kind:'whole',excerpt:text,sourceDigest:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))).map(n=>n.toString(16).padStart(2,'0')).join(''),spans:[{start:0,end:[...text].length}]}}
function Fixture(){
 const [config,setConfig]=useState({scene:'editor',value:'ordinary café 東京'}),[value,setValue]=useState(config.value),[document,setDocument]=useState(null),[files,setFiles]=useState([]),[reaction,setReaction]=useState({id:messageId,text:'ordinary source',reactions:[],annotationRevision:0});
 const editorRef=useRef(null),quoteApi=useRef(null),calls=useRef([]),pending=useRef([]),sequence=useRef(0),captured=useRef(null);
 const record=(action,args,options)=>{calls.current.push({action,args,options});};
 const dispatch=async(action,args,options)=>{
  record(action,args,options);
  if(action==='message.reaction'){
   if(config.reaction==='held')return new Promise(resolve=>pending.current.push({resolve,args}));
   if(config.reaction==='unknown')throw Object.assign(Error('Synthetic lost acknowledgement'),{unconfirmed:true});
   if(config.reaction==='refused')throw Object.assign(Error('Synthetic reaction refused'),{status:409});
   const result={...args,reactionActor:'user',reactions:args.present?[args.emoji]:[],annotationRevision:++sequence.current};setReaction(current=>({...current,...result}));return {accepted:true,result};
  }
  if(config.scene==='imageCaller'){
   if(action==='canvas.views.inline')return {accepted:true,result:versionTarget(args.version)};
   if(action==='canvas.views.release')return {accepted:true,result:{status:'released'}};
   if(action==='canvas.views.imageDraft'){
    if(config.action==='held')return new Promise((resolve,reject)=>pending.current.push({resolve,reject}));
    if(config.action==='refused')throw Object.assign(Error('Synthetic image unavailable; draft kept.'),{status:409});
    return {accepted:true,result:{status:'attached',attachmentId:'3'.repeat(32),sent:false}};
   }
  }
  if(config.action==='refused')throw Object.assign(Error('Synthetic image unavailable; draft kept.'),{status:404});
  if(config.action==='cancelled')return {accepted:false,error:'Synthetic action cancelled; no image added.'};
  if(config.action==='unknown')throw Object.assign(Error('Synthetic action not confirmed.'),{unconfirmed:true});
  if(action==='canvas.views.imageDraft')return {accepted:true,result:{status:'attached',attachmentId:'3'.repeat(32),sent:false}};
  return {accepted:true,result:{...args,status:'completed',synthetic:true}};
 };
 window.chat38={
  set(next){calls.current=[];pending.current=[];setDocument(null);setValue(next.value??'ordinary café 東京');setFiles(next.files??[]);setReaction({id:next.messageId??crypto.randomUUID(),text:next.text??'ordinary source',reactions:[],annotationRevision:0});setConfig(next)},
  calls:()=>calls.current,
  replaceSource:text=>setReaction(current=>({...current,text})),
  advanceInline(){setConfig(current=>({...current,inlineGeneration:(current.inlineGeneration??1)+1}))},
  refreshInline(){setConfig(current=>({...current}))},
  settleImage(error){const row=pending.current.shift();if(error)row.reject(Object.assign(Error('Old generation refused'),{status:409}));else row.resolve({accepted:true,result:{status:'attached',attachmentId:'3'.repeat(32),sent:false}})},
  state:()=>({value,document,files}),
  async insert(id,text){const q=await quote(id,text);quoteApi.current.insert(q,quoteApi.current.capture());return q},
  capture(){captured.current=quoteApi.current.capture();return true},
  async insertCaptured(){try{quoteApi.current.insert(await quote('stale'),captured.current);return 'unexpected'}catch(error){return error.message}},
  readAttachment:async(size,name='café 東京.txt')=>{try{return {value:await readAttachment(new File([new Uint8Array(size)],name))}}catch(error){return {error:error.message}}},
  settle(){const row=pending.current.shift();const result={...row.args,reactionActor:'user',reactions:row.args.present?[row.args.emoji]:[],annotationRevision:++sequence.current};setReaction(current=>({...current,...result}));row.resolve({accepted:true,result})},
 };
 return <main id="amp-one" style={{padding:24,minHeight:'100vh'}}><h1>Package C synthetic controls</h1>
  {config.scene==='editor'&&<><MarkdownComposer key={config.key??'editor'} value={value} document={document} onChange={(next,doc)=>{setValue(next);setDocument(doc)}} onSend={()=>record('inert.Send',{})} onFiles={items=>record('inert.files',{names:items.map(row=>row.name)})} onReveal={async q=>{record('inert.reveal',{sessionId:q.sessionId,messageId:q.messageId});if(config.reveal==='held')return new Promise(resolve=>pending.current.push({resolve}));if(config.reveal)throw Error(config.reveal);return 'Original located; reading draft retained.'}} quoteApi={quoteApi} editorRef={editorRef}/><ComposerReturnSettings/></>}
  {config.scene==='attachments'&&<><ComposerAdd sessionId={config.noSession?null:sessionId} onFiles={kind=>record('inert.chooser',{kind})} onAccess={()=>record('inert.access',{})}/><AttachmentStrip sessionId={sessionId} privateDraft items={files} remove={id=>{record('inert.remove',{id});setFiles(current=>current.filter(row=>row.id!==id))}} act={dispatch}/></>}
  {config.scene==='reaction'&&<article data-message-id={reaction.id}><div className="a-detail-text"><Markdown text={reaction.text} mapSource/></div><MessageInteractions message={reaction} sessionId={sessionId} dispatch={dispatch}/></article>}
  {config.scene==='copy'&&<><p data-source>{config.source??'**ordinary café** 東京'}</p><FormattedCopy identity={config.key??'copy'} source={config.source??'**ordinary café** 東京'} sourceUrl={config.sourceUrl}/></>}
  {config.scene==='image'&&<ImageActions canvas={{viewId:'primary',resourceId:'1'.repeat(32),resourceRevision:'a'.repeat(64),generation:1}} dispatch={dispatch}/>}
  {config.scene==='quote'&&<QuoteCard quote={config.quote} sessionId={sessionId} dispatch={dispatch}/>}
  {config.scene==='media'&&<InlineMedia sessionId={config.sessionId??sessionId} messageId={config.messageId??messageId} mediaRevision={config.revision??1} linkedMediaAvailable={true} dispatch={dispatch}/>}
  {config.scene==='figure'&&<MediaFigure key={config.key??'figure'} item={config.item} messageId={messageId} reportMedia={payload=>{record('inert.mediaReport',payload);return Promise.resolve({accepted:true,result:{synthetic:true}})}} dispatch={dispatch} openInCanvas/>}
  {config.scene==='artifacts'&&<ArtifactLinks {...config.props} dispatch={dispatch}/>}
  {config.scene==='imageCaller'&&<section data-inline-generation={config.inlineGeneration??1}><label>Private image follow-up<textarea aria-label="Private image follow-up" value={value} onChange={event=>setValue(event.target.value)}/></label><ArtifactLinks message={{id:messageId}} dispatch={dispatch} state={{selectedSessionId:sessionId,selectedWorkspaceId:'synthetic-workspace',sessions:[{id:sessionId}],canvas:{open:false},canvasWorkspace:{views:[{...inlineTarget,generation:config.inlineGeneration??1},versionTarget(2)]},canvasArtifacts:[{id:inlineTarget.resourceId,sessionId,workspaceId:'synthetic-workspace',kind:'image',title:'Exact retained inline image',revision:config.galleryVersions?2:1,versions:[{version:1,title:'Original retained image'},{version:2,title:'Revised retained image'}],publications:(config.galleryVersions?[1,2]:[1]).map(version=>({messageId,version}))}]}}/></section>}
  <button type="button" data-outside>Outside reading target</button>
 </main>;
}
createRoot(window.document.getElementById('root')).render(<Fixture/>);
