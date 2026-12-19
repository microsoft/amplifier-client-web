// Production MarkdownComposer with controlled draft and file-attachment recorder; no host connection.
import React,{useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MarkdownComposer} from '../src/markdown-composer.jsx';
import '../src/base.css';
import '../src/reference.css';

function Fixture(){
 const [value,setValue]=useState('');
 const [documentValue,setDocumentValue]=useState(null);
 const [files,setFiles]=useState([]);
 const editorRef=useRef(null);
 const quoteApi=useRef(null);
 const controlRef=useRef(null);
 window.composerPasteProbe={
  markdown:()=>value,
  files:()=>files.map(file=>({name:file.name,type:file.type,size:file.size,attachmentSource:file.attachmentSource||null})),
  setMarkdown(next){setDocumentValue(null);setValue(next);},
  controlPaste(clipboardData,options){return controlRef.current?.paste(clipboardData,options)??false;},
  armPlainPaste(active=true){return controlRef.current?.armPlainPaste(active)??false;},
  reset(){setDocumentValue(null);setValue('');setFiles([]);},
 };
 return (
  <main id="amp-one" style={{padding:40,minHeight:'100vh',maxWidth:840}}>
   <h1>Local composer clipboard paste verification</h1>
   <MarkdownComposer
    value={value}
    document={documentValue}
    quoteApi={quoteApi}
    controlRef={controlRef}
    onChange={(next,doc)=>{setValue(next);setDocumentValue(doc);}}
    onFiles={incoming=>setFiles(prev=>[...prev,...incoming])}
    onSend={()=>{throw Error('This fixture must not send');}}
    editorRef={editorRef}
   />
   <pre data-testid="markdown-output" style={{marginTop:16,whiteSpace:'pre-wrap'}}>{value}</pre>
  </main>
 );
}
createRoot(document.getElementById('root')).render(<Fixture/>);
