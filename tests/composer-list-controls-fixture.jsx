// Production composer + rendered Markdown preview with local state; no host/provider connection.
import React,{useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MarkdownComposer} from '../src/markdown-composer.jsx';
import {Markdown} from '../src/markdown.js';
import '../src/base.css';
import '../src/reference.css';
import '../src/markdown-content.css';

function Fixture(){
 const [value,setValue]=useState(''),[document,setDocument]=useState(null),[rendered,setRendered]=useState(''),editorRef=useRef(null);
 window.composerProbe={markdown:()=>value,set(next){setDocument(null);setValue(next);},render(next){setRendered(next);}};
 return <main id="amp-one" style={{padding:40,minHeight:'100vh'}}>
  <h1>Local list controls fixture</h1>
  <MarkdownComposer value={value} document={document} onChange={(next,doc)=>{setValue(next);setDocument(doc);}} onSend={()=>{throw Error('This fixture must not send');}} editorRef={editorRef}/>
  <section id="markdown-probe-host"><Markdown text={rendered}/></section>
 </main>;
}

createRoot(document.getElementById('root')).render(<Fixture/>);
