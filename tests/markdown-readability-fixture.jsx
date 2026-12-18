// Production renderer and the same ordered style layers, no app/host/API.
import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Markdown} from '../src/markdown.js';
import {observeTranscriptOverflow} from '../src/transcript-overflow.js';
import base from '../src/base.css?raw';
import reference from '../src/reference.css?raw';
import content from '../src/markdown-content.css?raw';
import rail from '../src/conversation-rail.css?raw';
import chat from '../src/chat-presentation.css?raw';
import {tableSources,readingSource} from './markdown-readability-fixtures.mjs';
const api=window.markdownFixture={show:null,delta:''};
function Fixture(){
 const [scene,setScene]=useState({name:'prose',scheme:'light',direction:'ltr',scale:1,scope:'chat',delta:''});
 const paneRef=useRef(null);
 api.show=patch=>setScene(current=>({...current,...patch}));
 useEffect(()=>{
  if(scene.scope!=='messages-pane'||!paneRef.current)return;
  return observeTranscriptOverflow(paneRef.current);
 },[scene.scope]);
 const source=scene.name==='reading'?readingSource:tableSources[scene.name];
 const body=scene.scope==='messages-pane'
  ?<div ref={paneRef} className="a-messages" style={{height:560,overflow:'auto',padding:'0 24px','--a-transcript-fade-top':'48px'}}>
    <div style={{height:220,flexShrink:0}}>Intro spacer</div>
    <section className="a-message a-assistant" style={{minWidth:0,maxWidth:'100%',flexShrink:0}}><div className="a-message-body"><Markdown text={source} mapSource/></div></section>
    <div style={{height:900,flexShrink:0}}>Trailing spacer</div>
   </div>
  :scene.scope==='canvas-pane'
   ?<div ref={paneRef} className="a-canvas-preview" style={{height:520,overflow:'auto',padding:16}}>
     <div style={{height:140}}>Canvas intro</div>
     <Markdown text={source} mapSource/>
     <div style={{height:900}}>Canvas trailing</div>
    </div>
   :scene.scope==='execution-pane'
    ?<div ref={paneRef} className="a-messages" style={{height:560,overflow:'auto',padding:'0 24px'}}>
      <div className="a-execution-payload" style={{maxHeight:240,overflow:'auto'}}><Markdown text={source} mapSource/></div>
     </div>
    :<section className={scene.scope==='question'?'a-question':scene.scope==='canvas'?'a-canvas-markdown':'a-message-body'} style={{minWidth:0,maxWidth:'100%'}}>
      <Markdown text={source} mapSource/>
     </section>;
 return <>
  <style>{content+'\n'+base+'\n'+reference}</style>
  <style>{scene.delta}</style>
  <style>{rail}</style>
  <style>{chat}</style>
  <main id="amp-one" dir={scene.direction} data-theme-scheme={scene.scheme}
   style={{padding:16,minHeight:'100vh','--a-text-lg':`${16*scene.scale}px`,'--a-text-base':`${14*scene.scale}px`}}>
   <button type="button" id="before">Before table</button>
   {body}
   <button type="button" id="after">After table</button>
  </main>
 </>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);