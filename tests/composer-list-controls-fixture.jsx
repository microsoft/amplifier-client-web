// Production composer + rendered Markdown inside the real bottom-anchored composer shell; no host/provider connection.
import React,{useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MarkdownComposer} from '../src/markdown-composer.jsx';
import {Markdown} from '../src/markdown.js';
import '../src/base.css';
import '../src/reference.css';
import '../src/chat-presentation.css';
import '../src/compact-composer.css';
import '../src/markdown-content.css';

function Fixture(){
 const [value,setValue]=useState(''),[document,setDocument]=useState(null),[rendered,setRendered]=useState(''),[showJump,setShowJump]=useState(false),[jumpClicks,setJumpClicks]=useState(0),editorRef=useRef(null);
 window.composerProbe={markdown:()=>value,set(next){setDocument(null);setValue(next);},render(next){setRendered(next);},setJump(next){setShowJump(!!next);},jumpClicks:()=>jumpClicks};
 return <main id="amp-one" style={{height:'100dvh',display:'flex',flexDirection:'column',minHeight:0}}>
  <section className="a-conversation" style={{flex:'1 1 auto',minHeight:0,display:'flex',flexDirection:'column'}}>
   <div className="a-transcript-viewport" data-part="transcript-viewport" style={{position:'relative',flex:'1 1 auto',minHeight:0,display:'flex',flexDirection:'column'}}>
    <div className="a-messages" style={{flex:'1 1 auto',minHeight:0,overflow:'auto',padding:'16px'}}>
     <button type="button" id="outside-target">Outside</button>
     <div id="markdown-probe-host"><Markdown text={rendered}/></div>
    </div>
    {showJump&&<div className="a-chat-jump" style={{position:'absolute',left:'50%',bottom:'12px',transform:'translateX(-50%)',zIndex:5}}>
     <button type="button" className="a-soft" aria-label="End & follow" onClick={()=>setJumpClicks(n=>n+1)}>End &amp; follow</button>
    </div>}
   </div>
   <form className="a-composer" onSubmit={e=>e.preventDefault()}>
    <div className="a-compose-surface" data-part="composer-surface" data-expanded="true">
     <div className="a-compose-writing">
      <MarkdownComposer value={value} document={document} onChange={(next,doc)=>{setValue(next);setDocument(doc);}} onSend={()=>{throw Error('This fixture must not send');}} editorRef={editorRef}/>
     </div>
     <div className="a-compose-end">
      <button type="submit" className="a-send" aria-label="Send">Send</button>
     </div>
    </div>
   </form>
  </section>
 </main>;
}

createRoot(document.getElementById('root')).render(<Fixture/>);
