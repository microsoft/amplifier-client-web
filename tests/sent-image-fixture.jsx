import React from 'react';
import {createRoot} from 'react-dom/client';
import {MessageEntry} from '../src/message-actions.jsx';
import {TranscriptViewport} from '../src/transcript-viewport.jsx';
import '../src/base.css';
import '../src/reference.css';
import workShell from '../src/work-shell.css?raw';
import chatPresentation from '../src/chat-presentation.css?raw';
import mainRefresh from '../src/main-refresh.css?raw';
import compactComposer from '../src/compact-composer.css?raw';
import '../src/conversation-rail.css';

const {scheme,attachments,css}=window.sentImageFixture;
const root=document.getElementById('amp-one');
root.dataset.themeScheme=scheme;
root.dataset.workSurface='chat';
root.style.colorScheme=scheme;
const session={id:'synthetic-chat'},state={};
const act=action=>{throw Error(`No host actions allowed: ${action}`);};
createRoot(root).render(<>
 {css&&<style>{css}</style>}
 <style>{workShell+chatPresentation+mainRefresh+compactComposer}</style>
 <header style={{height:153,flex:'none'}}><button type="button">Before transcript</button></header>
 <div className="a-layout" data-pane-layout="fixture" style={{display:'block'}}>
  <section className="a-conversation has-messages" data-chat-width="auto" style={{height:'100%'}}>
   <TranscriptViewport>
    <div className="a-messages" role="log" aria-label="Synthetic transcript">
     <article className="a-message a-assistant"><div className="a-message-body" style={{minHeight:150}}>Earlier synthetic message</div></article>
     <MessageEntry message={{id:'synthetic-message',role:'user',text:'Synthetic retained message',attachments}} session={session} state={state} act={act}/>
    </div>
   </TranscriptViewport>
   <div style={{height:122,flex:'none'}}>No live composer</div>
  </section>
 </div>
</>);