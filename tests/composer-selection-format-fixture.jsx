// Production editor with a local controlled draft; no host/provider connection.
import React,{useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MarkdownComposer} from '../src/markdown-composer.jsx';
import '../src/base.css';
import '../src/reference.css';
function Fixture(){
 const [value,setValue]=useState('```text\nliteral words\n```'),[document,setDocument]=useState(null),editorRef=useRef(null),quoteApi=useRef(null);
 window.composerProbe={markdown:()=>value,set(value){setDocument(null);setValue(value)},quote(){quoteApi.current.insert({id:'synthetic',sessionId:'synthetic',messageId:'synthetic',speaker:'Amplifier',role:'assistant',origin:'assistant',excerpt:'Protected reference',sourceDigest:'a'.repeat(64),spans:[{start:0,end:19}]},quoteApi.current.capture())}};
 return <main id="amp-one" style={{padding:40,minHeight:'100vh'}}><h1>Local composer selection regression</h1><MarkdownComposer value={value} document={document} quoteApi={quoteApi} onChange={(next,document)=>{setValue(next);setDocument(document)}} onSend={()=>{throw Error('This fixture must not send')}} editorRef={editorRef}/></main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
