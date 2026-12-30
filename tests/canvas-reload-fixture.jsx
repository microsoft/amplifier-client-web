import React,{useCallback,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import '../src/unified.css';
import '../src/canvas-workspace.css';
import '../src/canvas-experience.css';
import {AgentCanvas} from '../src/shell-panels.jsx';

const makeState=(scheme='light',kind='html',dirty=false,reload=0,concealed=false,extraTabs=0)=>({
 scheme,
 selectedSessionId:'sess-1',
 selectedWorkspaceId:'ws-1',
 client:{hostInstanceId:'host-1',historyScope:'scope-1'},
 workspaces:[{id:'ws-1',name:'Test Workspace',path:'/work',available:true}],
 sessions:[{id:'sess-1',title:'Reload Test Chat',status:'idle',workspace:'/work'}],
 view:{canvasFocused:false,canvasControlsExpanded:false,canvasDraft:{library:concealed}},
 canvas:{
  id:`art-${kind}`,
  sessionId:'sess-1',
  workspaceId:'ws-1',
  kind,
  title:`${kind.toUpperCase()} Preview`,
  content:kind==='html'
   ?'<!doctype html><html><body><h1 id="preview-heading">HTML Preview</h1></body></html>'
   :kind==='dot'
    ?'digraph { start -> reloaded; }'
    :kind==='markdown'
     ?'# Markdown Preview\n\nReloadable file content.'
     :'Plain file preview.',
  open:true,
  revision:1,
  latestVersion:1,
  selectedVersion:1,
  view:reload?{reload}:{},
 },
 canvasArtifacts:[{
  id:`art-${kind}`,
  sessionId:'sess-1',
  workspaceId:'ws-1',
  kind,
  title:`${kind.toUpperCase()} Preview`,
  tabOpen:true,
 },...Array.from({length:extraTabs},(_,i)=>({
  id:`art-extra-${i+1}`,
  sessionId:'sess-1',
  workspaceId:'ws-1',
  kind:'markdown',
  title:`Long Architecture Document ${i+1}.md`,
  tabOpen:true,
 }))],
 canvasWorkspace:{
  activeViewId:'primary',
  views:[{
   viewId:'primary',
   resourceId:`art-${kind}`,
   resourceRevision:1,
   generation:1,
   renderIdentity:`art-${kind}:1`,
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
});

function CanvasReloadFixture(){
 const params=new URLSearchParams(location.search);
 const initialCanvasWidth=Number(params.get('canvasWidth'))||0;
 const initialExtraTabs=Math.max(0,Number(params.get('extraTabs'))||0);
 const [state,setState]=useState(()=>makeState('light','html',false,0,false,initialExtraTabs));
 const callsRef=useRef([]);
 window.__canvasReloadCalls=callsRef.current;

 const dispatch=useCallback((action,args)=>{
  callsRef.current.push({action,args:JSON.parse(JSON.stringify(args||{}))});
  if(action==='view.update'&&args?.patch){
   setState(prev=>({...prev,view:{...prev.view,...args.patch}}));
  }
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
  setKind:kind=>setState(prev=>makeState(prev.scheme,kind,false,0,!!prev.view?.canvasDraft?.library)),
  setConcealed:next=>setState(prev=>({...prev,view:{...prev.view,canvasDraft:{...(prev.view?.canvasDraft||{}),library:!!next}}})),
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
   width:initialCanvasWidth?`${initialCanvasWidth}px`:'1200px',
   height:'760px',
   padding:0,
   display:initialCanvasWidth?'flex':'grid',
   gridTemplateColumns:initialCanvasWidth?undefined:'380px 1fr',
   background:'var(--a-soft)',
   color:'var(--a-ink)',
  }}>
   {!initialCanvasWidth&&<aside aria-label="Chat pane" style={{padding:'16px',borderRight:'1px solid var(--border, #d0cedb)',display:'flex',flexDirection:'column',gap:'12px'}}>
    <label htmlFor="chat-composer">Chat composer</label>
    <textarea id="chat-composer" placeholder="Focus outside Canvas" rows={4} defaultValue="Draft outside Canvas"/>
   </aside>}
   {initialCanvasWidth
    ?<main className="a-layout" data-pane-layout="" style={{'--canvas-width':`${initialCanvasWidth}px`,width:`${initialCanvasWidth}px`,height:'100%',position:'relative',display:'flex'}}>
      <AgentCanvas state={state} act={dispatch} dispatch={dispatch}/>
     </main>
    :<AgentCanvas state={state} act={dispatch} dispatch={dispatch}/>}
  </div>
 );
}

createRoot(document.getElementById('root')).render(<CanvasReloadFixture/>);
