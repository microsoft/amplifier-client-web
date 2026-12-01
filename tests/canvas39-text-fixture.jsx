// Finite real consumer fixture. Only synthetic exact-argument recorders, never a host.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {CanvasViewer} from '../src/canvas-viewer.jsx';
import {CanvasControlsHost,CanvasPrimaryActionsHost} from '../src/canvas-controls.jsx';
import '../src/base.css';
import '../src/reference.css';
import responsive from '../src/responsive-navigation.css?inline';
import workShell from '../src/work-shell.css?inline';
import windowControls from '../src/window-controls-overlay.css?inline';
import chatPresentation from '../src/chat-presentation.css?inline';
import mainRefresh from '../src/main-refresh.css?inline';
import canvasExperience from '../src/canvas-experience.css?inline';
import compactComposer from '../src/compact-composer.css?inline';
const api=window.textFixture={calls:[],copies:[],copyMode:'ready',releaseCopy:null,show:null,patch:null,canvas:null};
Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
 writeText:async text=>{api.copies.push(text);if(api.copyMode==='denied')throw new DOMException('Synthetic clipboard refusal','NotAllowedError');if(api.copyMode==='held')await new Promise(resolve=>api.releaseCopy=resolve)},
}});
const initial={id:'canvas39',sessionId:'synthetic39',workspace:'/synthetic39',revision:1,latestVersion:1,selectedVersion:1,viewId:'view39',resourceRevision:'r1',generation:1,title:'Synthetic finite document',kind:'markdown',content:'# Picnic\n\ncafé 東京 🙂',view:{},quality:{status:'not_checked',message:'Not checked by a host.'}};
function Fixture(){
 const [canvas,setCanvas]=useState(initial),[epoch,setEpoch]=useState(0),[minimal,setMinimal]=useState(false),[details,setDetails]=useState(true),[tools,setTools]=useState(null),[primary,setPrimary]=useState(null),[appearance,setAppearance]=useState(''),[scheme,setScheme]=useState('light'),[treatment,setTreatment]=useState('');
 api.presentation=({css='',scheme='light',treatment=''})=>{setAppearance(css);setScheme(scheme);setTreatment(treatment)};
 api.canvas=canvas;
 api.patch=patch=>setCanvas(c=>({...c,...patch}));
 api.show=(value={},options={})=>{api.calls=[];api.copies=[];api.releaseCopy=null;api.copyMode=options.copyMode||'ready';api.refuseView=!!options.refuseView;setMinimal(!!options.minimal);setDetails(!options.minimal);setCanvas({...initial,...value});setEpoch(x=>x+1)};
 const act=async(name,args)=>{
  api.calls.push({name,args,binding:{generation:canvas.generation,resourceRevision:canvas.resourceRevision}});
  if(name==='canvas.report')return{accepted:true};
  if(name==='canvas.view'){if(api.refuseView)throw Error('Synthetic view save refusal');setCanvas(c=>({...c,view:{...c.view,...args.patch}}));return{accepted:true}}
  if(name==='canvas.copy'){await navigator.clipboard.writeText(canvas.content);return{accepted:true}}
  if(name==='canvas.reference')return{accepted:true,result:{status:'referenced'}};
  if(name==='canvas.openFile')return{accepted:false,result:{status:'unavailable',message:'Synthetic file is unavailable. The document is retained.'}};
  throw Error('Effect-refusing fixture: '+name);
 };
 return <main id="amp-one" data-theme-scheme={scheme} data-density="comfortable" data-interface-detail={minimal?'minimal':'standard'} style={{height:'100vh',overflow:'auto'}}>
  <style>{appearance}</style>
  <style>{responsive}</style><style>{workShell}</style><style>{windowControls}</style><style>{chatPresentation}</style><style>{mainRefresh}</style><style>{canvasExperience}</style><style>{compactComposer}</style>
  <style>{treatment}</style>
  <label>Outside draft<input aria-label="Outside draft" defaultValue="Keep my private context"/></label>
  <section aria-label="Finite consumer" className="a-canvas-workspace" style={{height:'80vh',minWidth:0,display:'flex',flexDirection:'column'}}>
   <div ref={setPrimary} className="a-canvas-toolbar"/>
   <button type="button" aria-expanded={details} aria-controls="fixture-details" onClick={()=>setDetails(v=>!v)}>Details</button>
   <div id="fixture-details" hidden={!details}><div ref={setTools}/></div>
   <CanvasPrimaryActionsHost.Provider value={primary}><CanvasControlsHost.Provider value={tools}>
    <div key={epoch} className="a-canvas-content" style={{minHeight:0,flex:1,display:'flex'}}><CanvasViewer canvas={canvas} act={act}/></div>
   </CanvasControlsHost.Provider></CanvasPrimaryActionsHost.Provider>
  </section>
  <button type="button">Return to draft</button>
 </main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);