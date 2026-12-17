// Test-only mount of the real editor. A chosen chat is a new key whose draft
// arrives one render later, as in the page. No replacement editor and no
// ProseMirror private-field access.
import React,{useLayoutEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MarkdownComposer} from '../../src/markdown-composer.jsx';
import '../../src/reference.css';

function App(){
 const [chat,setChat]=useState({id:'start',text:'',document:undefined});
 const editorRef=useRef(null),quoteApi=useRef(null),current=useRef(null),record=useRef({changes:0,sends:0});
 current.current=chat;
 useLayoutEffect(()=>{
  const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  window.chosenFixture={
   // The editor of a chosen chat first mounts with the draft before, then gets its own.
   async open(id,text,document){setChat(old=>({...old,id}));await frame();setChat({id,text,document});await frame()},
   // A later value from outside this editor. The same text again is the echo of its own save.
   async load(text,document){setChat(old=>({...old,text,document}));await frame()},
   focusChosen(){quoteApi.current.focusChosen()},
   focusPlain(){editorRef.current.focus({preventScroll:true})},
   blur(){editorRef.current.blur()},
   quote(quote){quoteApi.current.insert(quote,quoteApi.current.capture())},
   snapshot(){
    const selection=getSelection();
    return {chat:current.current.id,draft:current.current.text,document:quoteApi.current.document(),caret:quoteApi.current.capture().pos,
     focused:document.activeElement===editorRef.current,collapsed:selection.isCollapsed,selected:selection.toString(),
     changes:record.current.changes,sends:record.current.sends};
   },
  };
  return()=>{delete window.chosenFixture};
 },[]);
 return <form aria-label="Chosen chat composer fixture" onSubmit={event=>event.preventDefault()}>
  <MarkdownComposer key={chat.id} editorRef={editorRef} quoteApi={quoteApi} value={chat.text} document={chat.document}
   onChange={(text,document)=>{record.current.changes++;setChat(old=>({...old,text,document}))}}
   onSend={()=>{record.current.sends++}} onFiles={()=>{}}/>
 </form>;
}
createRoot(document.getElementById('fixture')).render(<App/>);
