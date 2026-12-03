// Real React commit, real pane and real scroll owner; synthetic rows only.
// No host state, application shell, providers or stored conversation.
import React,{useLayoutEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {createChatScroll} from '../src/chat-scroll.js';
import {ReadingSettleBoundary} from '../src/transcript-viewport.jsx';

function Fixture({boundary}){
 const pane=useRef(null),scroll=useRef(null),following=useRef(true),[status,setStatus]=useState('ready');
 useLayoutEffect(()=>{
  const controller=createChatScroll(pane.current,following);scroll.current=controller;controller.select('alpha');
  // commit() renders and commits in the calling task, before the next frame.
  window.readingSettle={pane:pane.current,controller,following,commit:next=>flushSync(()=>setStatus(next))};
  return()=>{controller.dispose();scroll.current=null};
 },[]);
 // As in src/main.jsx: the reading position settles in the commit that changes the status.
 useLayoutEffect(()=>{scroll.current?.settleLayout()},[status]);
 return <>
  {boundary&&<ReadingSettleBoundary scroll={scroll} sessionId="alpha" status={status}/>}
  <div id="pane" ref={pane}>
   {status==='loading'&&<p id="notice">Loading work…</p>}
   <article id="source" data-message-id="source">Source the reader goes to</article>
   <article id="old" data-message-id="old">Older messages</article>
   <article id="request" data-message-id="request" data-input-id="input-1">Latest request</article>
   <article id="reply" data-message-id="reply">Reply</article>
  </div>
 </>;
}
createRoot(document.getElementById('root')).render(<Fixture boundary={new URLSearchParams(location.search).get('boundary')!=='0'}/>);
