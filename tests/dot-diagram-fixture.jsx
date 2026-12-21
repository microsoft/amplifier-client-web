import React,{useCallback,useState} from 'react';
import {createRoot} from 'react-dom/client';
import '../src/unified.css';
import '../src/canvas-workspace.css';
import '../src/canvas-experience.css';
import {CanvasViewer} from '../src/canvas-viewer.jsx';

const initialCanvas={
 id:'dot-1',
 sessionId:'s-1',
 viewId:'v-1',
 resourceId:'dot-1',
 resourceRevision:1,
 generation:1,
 kind:'dot',
 title:'Complex Pipeline Graph',
 content:'',
 view:{},
 quality:{status:'not_checked',message:'Saved; rendering has not been checked.',diagnostics:[]},
};

function DotDiagramFixture(){
 const [state,setState]=useState({
  scheme:'light',
  width:920,
  height:680,
  mounted:true,
  hidden:false,
  canvas:initialCanvas,
 });
 const calls=window.__dotFixtureCalls||(window.__dotFixtureCalls=[]);
 const rejectRef=React.useRef(false);

 const act=useCallback((name,args)=>{
  calls.push({name,args:JSON.parse(JSON.stringify(args||{}))});
  if(name==='canvas.view'){
   if(rejectRef.current){
    rejectRef.current=false;
    return Promise.reject(new Error('Simulated save failure'));
   }
   setState(prev=>({
    ...prev,
    canvas:{...prev.canvas,view:{...(prev.canvas.view||{}),...(args?.patch||{})}},
   }));
  }else if(name==='canvas.report'){
   setState(prev=>({
    ...prev,
    canvas:{
     ...prev.canvas,
     quality:{
      status:args?.status==='error'?'issues':args?.status==='ready'?'rendered':'not_checked',
      message:args?.message||'',
      diagnostics:[],
     },
    },
   }));
  }
  return Promise.resolve({accepted:true});
 },[calls]);

 window.dotFixture={
  setState:patch=>setState(prev=>({
   ...prev,
   ...(typeof patch==='function'?patch(prev):patch),
  })),
  setCanvas:patch=>setState(prev=>({
   ...prev,
   canvas:{...prev.canvas,...(typeof patch==='function'?patch(prev.canvas):patch)},
  })),
  rejectNextViewSave:()=>{rejectRef.current=true},
  getState:()=>state,
  calls,
  clearCalls:()=>{calls.length=0},
 };

 return (
  <div id="amp-one" data-theme-scheme={state.scheme} style={{
   width:state.width+'px',
   height:state.height+'px',
   minHeight:0,
   display:'flex',
   flexDirection:'column',
   background:state.scheme==='dark'?'#15141c':'#f6f5f9',
   color:state.scheme==='dark'?'#f3f2f8':'#1d1b29',
  }}>
   <div style={{flex:1,minHeight:0,display:state.hidden?'none':'flex',flexDirection:'column'}}>
    {state.mounted
     ?<CanvasViewer canvas={state.canvas} act={act}/>
     :<div data-unmounted="true">Unmounted</div>}
   </div>
  </div>
 );
}

createRoot(document.getElementById('root')).render(<DotDiagramFixture/>);
