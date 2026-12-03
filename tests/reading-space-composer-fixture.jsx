// Real production editor + attachment strip, synthetic local draft/controls.
// No host state adapter, providers, persisted drafts or service connection.
import React,{useLayoutEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MarkdownComposer} from '../src/markdown-composer.jsx';
import {AttachmentStrip} from '../src/chat-controls.jsx';
import {composerExpanded} from '../src/composer.js';
import {TranscriptViewport} from '../src/transcript-viewport.jsx';
import {SuggestionStatus} from '../src/suggestion-status.jsx';
import defaultCss from './fixtures/storage-audit-default.css?raw';
import '../src/base.css';
import '../src/reference.css';
import '../src/unified.css';
import '../src/work-shell.css';
import '../src/main-refresh.css';
import '../src/chat-presentation.css';
import '../src/attachment-preview.css';
import '../src/message-interactions.css';
import '../src/compact-composer.css';
import '../src/transcript-suggestion.css';

const digest=async value=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))].map(n=>n.toString(16).padStart(2,'0')).join('');
function Fixture(){
 const [draft,setDraft]=useState({text:'Synthetic short draft',document:null});
 const [config,setConfig]=useState({height:650,width:390,font:16,attachments:0});
 const [removed,setRemoved]=useState([]),[away,setAway]=useState(false);
 const editorRef=useRef(null),quoteApi=useRef(null),firstEditor=useRef(null),current=useRef(null),changes=useRef(0);
 const inlineRef=useRef(null),currentItems=useRef([]);
 const liveConfig=useRef(config),removalRequests=useRef([]);
 liveConfig.current=config;
 current.current=draft;
 useLayoutEffect(()=>{
  firstEditor.current=editorRef.current;
  window.readingSpaceFixture={
   configure:next=>{setConfig(value=>({...value,...next}));setRemoved([]);},
   setDraft:text=>setDraft({text,document:null}),
   pendingRemovals:()=>removalRequests.current.map(({id,sessionId})=>({id,sessionId})),
   settleRemoval:(index,accepted=true)=>{
    const request=removalRequests.current[index];
    if(accepted&&liveConfig.current.sessionId===request.sessionId)setRemoved(value=>[...value,request.id]);
    request.resolve({accepted});
   },
   attachments:()=>Promise.all(currentItems.current.map(async file=>{
    const bytes=await (await fetch(file.url)).arrayBuffer();
    const sha256=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');
    return {...file,byteLength:bytes.byteLength,sha256};
   })),
   quote:(excerpt,speaker)=>quoteApi.current.insert({id:'fixture',sessionId:'fixture',messageId:'fixture',speaker:speaker||'Synthetic source',role:'assistant',origin:'assistant',excerpt:excerpt||'Immutable synthetic reference.\n'.repeat(30),sourceDigest:'a'.repeat(64),spans:[{start:0,end:30}]},quoteApi.current.capture()),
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
 // 'excerpt' is one pasted text with a 300-character name and a 780-character
 // excerpt, and one image with a 300-character name: far beyond any card.
 const allItems=config.attachmentNames==='excerpt'?[
  {id:'file-0',name:'synthetic-retained-reference-'.repeat(10)+'-paste.txt',mime:'text/plain',source:'clipboard-text',preview:'A long synthetic pasted excerpt with original text. '.repeat(15),url:`/api/attachments/${'0'.repeat(32)}`,size:4096},
  {id:'file-1',name:'Synthetic image '+'long-label-'.repeat(25)+'final.gif',mime:'image/gif',url:`/api/attachments/${'1'.padStart(32,'0')}`,size:2048},
 ]:Array.from({length:config.attachments},(_,i)=>({id:`file-${i}`,name:config.attachmentNames==='short'?`Image ${i+1}.gif`:`Synthetic attachment ${i} ${'long-label-'.repeat(config.attachmentNames==='long'?20:4)}.gif`,mime:'image/gif',url:`/api/attachments/${i.toString(16).padStart(32,'0')}`,size:2048}));
 const items=allItems.filter(file=>!removed.includes(file.id));
 currentItems.current=items;
 const messages=<div className="a-messages" role="log" aria-label="Synthetic transcript" onScroll={event=>{const node=event.currentTarget;setAway(node.scrollHeight-node.clientHeight-node.scrollTop>4);}}>{Array.from({length:40},(_,i)=><p key={i}>Synthetic transcript row {i}. Reading space must remain available.</p>)}
  {config.inline&&<MarkdownComposer ariaLabel="Synthetic inline answer" value="Synthetic inline draft" editorRef={inlineRef} onChange={()=>{}}
   onSend={()=>{throw Error('Forbidden inline send');}} onFiles={()=>{throw Error('Forbidden inline file chooser');}}/>}
  {config.whitespace&&<div data-fixture-tail>{config.running?'Working · synthetic activity':'Synthetic completed response'}</div>}
  {config.submittedControl&&<div data-fixture-submitted><AttachmentStrip transcript sessionId="fixture" items={allItems}
   act={()=>{throw Error('Forbidden submitted attachment action');}}/></div>}
 </div>;
 const suggestion=config.suggestion==='present'?{text:'Synthetic suggested message',available:()=>true}:null;
 const remove=id=>{
  if(!config.deferRemoval){setRemoved(value=>[...value,id]);return;}
  return new Promise(resolve=>removalRequests.current.push({id,sessionId:config.sessionId,resolve}));
 };
 return <main id="amp-one" className="a-chat-shell a-approachable-shell" data-theme-scheme={config.scheme||'light'} data-density={config.density||'comfortable'} data-work-surface="chat" style={{'--a-text-lg':`${config.font}px`}}>
  <style data-fixture-appearance="builtin:default">{defaultCss}</style>
  <div className="a-layout" data-pane-layout="fixture" style={{flex:'0 0 auto',height:config.height,width:config.width,maxWidth:'100%'}}>
   <section className="a-conversation has-messages" style={{height:'100%'}} aria-label="Synthetic conversation">
    <TranscriptViewport away={config.whitespace&&away} active={config.running} onEnd={()=>{const node=document.querySelector('.a-messages');node.scrollTop=node.scrollHeight;}}>{messages}</TranscriptViewport>
    <form className="a-composer a-compact-composer" onSubmit={event=>event.preventDefault()}>
     <div className="a-compose-surface" data-expanded={composerExpanded({draft:draft.text,attachments:items,quote:draft.document?.segments?.some(part=>part.type==='quote')})}>
      <div className="a-compose-writing">
       <AttachmentStrip privateDraft sessionId={config.sessionId||'fixture'} items={items} remove={remove}/>
       <MarkdownComposer value={draft.text} document={draft.document} quoteApi={quoteApi} editorRef={editorRef} ariaLabel={config.ariaLabel} suggestion={suggestion}
        onChange={(text,document)=>{changes.current++;setDraft({text,document});}}
        onSend={()=>{throw Error('Forbidden synthetic send');}} onFiles={()=>{throw Error('Forbidden file chooser');}} onReveal={()=>'Synthetic source only'}/>
       {config.suggestion==='loading'&&<SuggestionStatus disposition={{status:'pending'}}/>}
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