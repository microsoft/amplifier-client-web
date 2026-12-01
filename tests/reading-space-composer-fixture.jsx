// Real production editor + attachment strip, synthetic local draft/controls.
// No host state adapter, providers, persisted drafts or service connection.
import React,{useLayoutEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MarkdownComposer} from '../src/markdown-composer.jsx';
import {AttachmentStrip} from '../src/chat-controls.jsx';
import {composerExpanded} from '../src/composer.js';
import {TranscriptViewport} from '../src/transcript-viewport.jsx';
import '../src/base.css';
import '../src/reference.css';
import '../src/unified.css';
import '../src/work-shell.css';
import '../src/main-refresh.css';
import '../src/chat-presentation.css';
import '../src/attachment-preview.css';
import '../src/message-interactions.css';
import '../src/compact-composer.css';

const pixel='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const digest=async value=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))].map(n=>n.toString(16).padStart(2,'0')).join('');
function Fixture(){
 const [draft,setDraft]=useState({text:'Synthetic short draft',document:null});
 const [config,setConfig]=useState({height:650,width:390,font:16,attachments:0});
 const [removed,setRemoved]=useState([]);
 const editorRef=useRef(null),quoteApi=useRef(null),firstEditor=useRef(null),current=useRef(null),changes=useRef(0);
 const inlineRef=useRef(null);
 current.current=draft;
 useLayoutEffect(()=>{
  firstEditor.current=editorRef.current;
  window.readingSpaceFixture={
   configure:next=>{setConfig(value=>({...value,...next}));setRemoved([]);},
   setDraft:text=>setDraft({text,document:null}),
   quote:()=>quoteApi.current.insert({id:'fixture',sessionId:'fixture',messageId:'fixture',speaker:'Synthetic source',role:'assistant',origin:'assistant',excerpt:'Immutable synthetic reference.\n'.repeat(30),sourceDigest:'a'.repeat(64),spans:[{start:0,end:30}]},quoteApi.current.capture()),
   async snapshot(){
    const captured=quoteApi.current.capture(),selection=getSelection();
    const path=node=>{
     const result=[];
     while(node&&node!==editorRef.current){const parent=node.parentNode;if(!parent)return null;result.unshift([...parent.childNodes].indexOf(node));node=parent;}
     return node?result:null;
    };
    return {length:current.current.text.length,hash:await digest(JSON.stringify({text:current.current.text,doc:captured.doc.toJSON()})),
     caret:captured.pos,changes:changes.current,sameEditor:editorRef.current===firstEditor.current,
     selection:{anchor:path(selection?.anchorNode),anchorOffset:selection?.anchorOffset,focus:path(selection?.focusNode),focusOffset:selection?.focusOffset,editorFocused:document.activeElement===editorRef.current}};
   },
  };
  return()=>{delete window.readingSpaceFixture;};
 },[]);
 const items=Array.from({length:config.attachments},(_,i)=>({id:`file-${i}`,name:`Synthetic attachment ${i} ${'long-label-'.repeat(4)}.gif`,mime:'image/gif',url:pixel,size:2048})).filter(file=>!removed.includes(file.id));
 const messages=<div className="a-messages" role="log" aria-label="Synthetic transcript">{Array.from({length:20},(_,i)=><p key={i}>Synthetic transcript row {i}. Reading space must remain available.</p>)}
  {config.inline&&<MarkdownComposer ariaLabel="Synthetic inline answer" value="Synthetic inline draft" editorRef={inlineRef} onChange={()=>{}}
   onSend={()=>{throw Error('Forbidden inline send');}} onFiles={()=>{throw Error('Forbidden inline file chooser');}}/>}
 </div>;
 return <main id="amp-one" className="a-chat-shell a-approachable-shell" data-work-surface="chat" style={{'--a-text-lg':`${config.font}px`}}>
  <div className="a-layout" data-pane-layout="fixture" style={{flex:'0 0 auto',height:config.height,width:config.width,maxWidth:'100%'}}>
   <section className="a-conversation has-messages" style={{height:'100%'}} aria-label="Synthetic conversation">
    <TranscriptViewport>{messages}</TranscriptViewport>
    <form className="a-composer a-compact-composer" onSubmit={event=>event.preventDefault()}>
     <div className="a-compose-surface" data-expanded={composerExpanded({draft:draft.text,attachments:items,quote:draft.document?.segments?.some(part=>part.type==='quote')})}>
      <div className="a-compose-writing">
       <AttachmentStrip privateDraft sessionId="fixture" items={items} remove={id=>setRemoved(value=>[...value,id])}/>
       <MarkdownComposer value={draft.text} document={draft.document} quoteApi={quoteApi} editorRef={editorRef} ariaLabel={config.ariaLabel}
        onChange={(text,document)=>{changes.current++;setDraft({text,document});}}
        onSend={()=>{throw Error('Forbidden synthetic send');}} onFiles={()=>{throw Error('Forbidden file chooser');}} onReveal={()=>'Synthetic source only'}/>
      </div>
      <div className="a-compose-add"><button type="button" className="a-icon" aria-label="Synthetic add">+</button></div>
      <div className="a-compose-end"><button type="button" className="a-send" aria-label="Synthetic primary">↑</button></div>
     </div>
     <div className="a-compose-configuration"><button type="button" className="a-model-trigger" aria-label="Synthetic options">Model and tools</button></div>
    </form>
   </section>
  </div>
 </main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);