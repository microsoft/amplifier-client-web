import React,{useCallback,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import '../src/unified.css';
import '../src/canvas-workspace.css';
import '../src/canvas-experience.css';
import {CanvasControlsHost,CanvasPrimaryActionsHost} from '../src/canvas-controls';
import {CanvasWorkspace} from '../src/canvas-workspace.jsx';

const makeState=(scheme='light',kind='html',dirty=false,reload=0)=>{
 const id=`art-${kind}`;
 const content=kind==='html'
  ?'<!doctype html><html><body><h1 id="preview-heading">HTML Preview</h1></body></html>'
  :kind==='dot'
   ?'digraph { start -> reloaded; }'
   :kind==='markdown'
    ?'# Markdown Preview\n\nReloadable file content.'
    :'Plain file preview.';
 return {
  scheme,
  selectedSessionId:'sess-1',
  client:{hostInstanceId:'host-1',historyScope:'scope-1'},
  canvas:{
   id,
   sessionId:'sess-1',
   kind,
   title:`${kind.toUpperCase()} Preview`,
   content,
   open:true,
   revision:1,
   latestVersion:1,
   selectedVersion:1,
   view:reload?{reload}:{},
  },
  canvasWorkspace:{
   activeViewId:'primary',
   views:[{
    viewId:'primary',
    resourceId:id,
    resourceRevision:1,
    generation:1,
    renderIdentity:`${id}:1`,
    renderer:`builtin.canvas.${kind}`,
    available:true,
    dirty,
    choices:[{id:`builtin.canvas.${kind}`,label:`${kind} viewer`,builtin:true}],
    versions:[{version:1,title:'v1'}],
    selectedVersion:1,
    view:reload?{reload}:{},
   }],
  },
  smartTools:{servers:[]},
 };
};

function CanvasReloadFixture(){
 const [state,setState]=useState(()=>makeState('light','html',false,0));
 const [concealed,setConcealed]=useState(false);
 const [controlsHost,setControlsHost]=useState(null);
 const [actionsHost,setActionsHost]=useState(null);
 const callsRef=useRef([]);
 window.__canvasReloadCalls=callsRef.current;

 const dispatch=useCallback((action,args)=>{
  callsRef.current.push({action,args:JSON.parse(JSON.stringify(args||{}))});
  if(action==='canvas.views.command'&&args?.action==='canvas.view'){
   const patch=args?.args?.patch||{};
   setState(prev=>({
    ...prev,
    canvas:{...prev.canvas,view:{...(prev.canvas.view||{}),...patch}},
    canvasWorkspace:{
     ...prev.canvasWorkspace,
     views:prev.canvasWorkspace.views.map(v=>v.viewId===args.viewId?{...v,view:{...(v.view||{}),...patch}}:v),
    },
   }));
  }
  return Promise.resolve({accepted:true});
 },[]);

 window.canvasReloadFixture={
  setScheme:scheme=>setState(prev=>({...prev,scheme})),
  setKind:kind=>setState(prev=>makeState(prev.scheme,kind,false,0)),
  setConcealed:next=>setConcealed(!!next),
  setDirty:dirty=>setState(prev=>({
   ...prev,
   canvasWorkspace:{
    ...prev.canvasWorkspace,
    views:prev.canvasWorkspace.views.map(v=>({...v,dirty:!!dirty})),
   },
  })),
  getState:()=>state,
  clearCalls:()=>{callsRef.current.length=0},
  calls:callsRef.current,
 };

 return (
  <div id="amp-one" className="a-chat-shell a-approachable-shell" data-theme-scheme={state.scheme} style={{
   colorScheme:state.scheme,
   width:'1200px',
   height:'760px',
   padding:0,
   display:'grid',
   gridTemplateColumns:'380px 1fr',
   background:'var(--a-soft)',
   color:'var(--a-ink)',
  }}>
   <aside aria-label="Chat pane" style={{padding:'16px',borderRight:'1px solid var(--border, #d0cedb)',display:'flex',flexDirection:'column',gap:'12px'}}>
    <label htmlFor="chat-composer">Chat composer</label>
    <textarea id="chat-composer" placeholder="Focus outside Canvas" rows={4} defaultValue="Draft outside Canvas"/>
   </aside>
   <section className="a-canvas-panel" aria-label="Canvas" style={{width:'100%',maxWidth:'none',display:'flex',flexDirection:'column',minHeight:0,overflow:'hidden'}}>
    <div className="a-canvas-chrome">
     <header className="a-canvas-head">
      <strong>{state.canvas.title}</strong>
     </header>
     <div className="a-canvas-artifact-toolbar">
      <div className="a-canvas-primary-actions" ref={setActionsHost}/>
      <details className="a-canvas-details">
       <summary className="a-icon" aria-label="Artifact options">Options</summary>
       <div ref={setControlsHost}/>
      </details>
     </div>
    </div>
    <div className="a-canvas-body" style={{flex:1,minHeight:0,display:'flex',flexDirection:'column'}}>
     <CanvasControlsHost.Provider value={controlsHost}>
      <CanvasPrimaryActionsHost.Provider value={actionsHost}>
       <CanvasWorkspace state={state} dispatch={dispatch} hidden={concealed}/>
       <div id="canvas-overview-mock" hidden={!concealed}>
        <button id="overview-focus-btn" type="button">Overview action</button>
       </div>
      </CanvasPrimaryActionsHost.Provider>
     </CanvasControlsHost.Provider>
    </div>
   </section>
  </div>
 );
}

createRoot(document.getElementById('root')).render(<CanvasReloadFixture/>);
