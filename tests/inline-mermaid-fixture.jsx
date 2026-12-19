import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import '../src/base.css';
import '../src/reference.css';
import '../src/markdown-content.css';
import '../src/chat-presentation.css';
import '../src/canvas-workspace.css';
import {Markdown} from '../src/markdown.js';
import {Diagram} from '../src/canvas-viewer.jsx';
import {InlineMermaidBlock} from '../src/mermaid-diagram.js';

const fixtureStyle=document.createElement('style');
fixtureStyle.textContent=`
body{margin:0;padding:16px;background:var(--a-bg,#fff)}
#amp-one{max-width:900px;margin:0 auto;padding:16px;background:var(--a-bg);color:var(--a-ink);border:1px solid var(--a-line);border-radius:12px}
#amp-one[data-theme-scheme="light"]{color-scheme:light;--a-bg:#ffffff;--a-surface:#f7f8fa;--a-soft:#eef1f4;--a-ink:#1d2528;--a-muted:#55606b;--a-line:#d0d7de;--a-accent:#4f46e5;--a-card-radius:12px;--a-control-radius:8px}
#amp-one[data-theme-scheme="dark"]{color-scheme:dark;--a-bg:#14191f;--a-surface:#1b2128;--a-soft:#232b34;--a-ink:#eef2f7;--a-muted:#a3b0be;--a-line:#34404d;--a-accent:#818cf8;--a-card-radius:12px;--a-control-radius:8px}
`;
document.head.appendChild(fixtureStyle);

const noopAct=()=>Promise.resolve();

function Fixture(){
 const [state,setState]=useState({
  scheme:'light',
  messages:[],
  toolOutput:'',
  canvasDiagram:'',
  syntheticHostileSvg:'',
 });
 window.mermaidFixture={
  setState(next){
   setState(prev=>({...prev,...next}));
  },
 };
 return <div id="amp-one" className="a-chat-shell" data-theme-scheme={state.scheme}>
  <div className="a-messages" role="log" aria-label="Chat messages">
   {state.messages.map(msg=>(
    <article key={msg.id} className={`a-message ${msg.role==='user'?'a-user':'a-assistant'}`} data-message-id={msg.id}>
     <div className="a-message-body">
      <div className="a-detail-text">
       <Markdown text={msg.text} userContent={msg.role==='user'} inlineMermaid={msg.role==='assistant'}/>
      </div>
     </div>
    </article>
   ))}
  </div>
  {state.toolOutput&&<section className="a-tool-result" data-tool-output="true">
   <Markdown text={state.toolOutput}/>
  </section>}
  {state.canvasDiagram&&<section className="a-canvas-viewer" data-canvas-diagram="true">
   <div className="a-canvas-preview">
    <Diagram
     kind="mermaid"
     source={state.canvasDiagram}
     canvas={{id:'canvas-mermaid-1',title:'Canvas Architecture',selectedVersion:1,resourceRevision:1,generation:1,view:{}}}
     act={noopAct}
     embedded
    />
   </div>
  </section>}
  {state.syntheticHostileSvg&&<section data-synthetic-hostile="true">
   <InlineMermaidBlock
    source="flowchart LR\nA-->B"
    closed={true}
    copyPayload={{text:'flowchart LR\nA-->B\n'}}
    preProps={{}}
    renderSvg={async()=>state.syntheticHostileSvg}
   >
    <code className="language-mermaid">{'flowchart LR\nA-->B\n'}</code>
   </InlineMermaidBlock>
  </section>}
 </div>;
}

createRoot(document.getElementById('root')).render(<Fixture/>);
