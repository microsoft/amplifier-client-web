// Real React hook (useInterimReplies), real chat-scroll owner (createChatScroll),
// real browser geometry/focus/selection; synthetic rows only.
import React,{useCallback,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {createChatScroll} from '../../src/chat-scroll.js';
import {useInterimReplies} from '../../src/interim-replies.jsx';
import {conversationWorkRows,turnPlacements} from '../../src/timeline-data.js';
import {withArtifactRows} from '../../src/artifact-placement.js';

function Fixture(){
 const pane=useRef(null),scroll=useRef(null),following=useRef(true);
 const [paneNode,setPaneNode]=useState(null);
 const [sessionId,setSessionId]=useState('alpha');
 const [enabled,setEnabled]=useState(true);
 const [messages,setMessages]=useState(()=>window.__initialMessages||[]);
 const setPane=useCallback(node=>{pane.current=node;setPaneNode(current=>current===node?current:node)},[]);
 const data=useMemo(()=>({nodes:[],turns:[]}),[]);
 const rawRows=useMemo(()=>withArtifactRows(conversationWorkRows(messages,turnPlacements(messages,data))),[messages,data]);
 // Match src/main.jsx hook ordering: useInterimReplies runs before createChatScroll/select.
 const interim=useInterimReplies(rawRows,data,enabled,sessionId,pane,[],()=>{},paneNode,scroll);
 useLayoutEffect(()=>{
  if(!paneNode)return;
  const controller=createChatScroll(paneNode,following);
  scroll.current=controller;
  return()=>{controller.dispose();scroll.current=null};
 },[paneNode]);
 useLayoutEffect(()=>{scroll.current?.update()},[messages,interim.rows]);
 useLayoutEffect(()=>{scroll.current?.select(sessionId,true)},[sessionId,paneNode]);
 useLayoutEffect(()=>{
  window.interimTest={
   pane:pane.current,
   scroll,
   following,
   setMessages:next=>flushSync(()=>setMessages(next)),
   setSessionId:next=>flushSync(()=>setSessionId(next)),
   setEnabled:next=>flushSync(()=>setEnabled(next)),
   rows:()=>interim.rows.filter(r=>r.kind!=='artifacts').map(r=>r.interim?`interim:${r.generationId}`:r.id),
  };
 });
 return <div id="pane" ref={setPane}>
  {interim.rows.filter(r=>r.kind!=='artifacts').map(row=>row.interim
   ?<section key={row.id} className="interim-group" data-interim-group={row.id} data-generation-id={row.generationId}>
     <button type="button" className="interim-summary">Worked · {row.items.length} updates</button>
    </section>
   :<article key={row.id} className={`msg ${row.message.className||''}`} data-message-id={row.message.id} data-input-id={row.message.inputId||undefined}>
     <p className="msg-text">{row.message.text}</p>
     <button type="button" className="msg-btn">Action {row.message.id}</button>
    </article>
  )}
 </div>;
}

createRoot(document.getElementById('root')).render(<Fixture/>);
