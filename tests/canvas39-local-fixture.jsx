// Parent lane: real HTML/Website consumers with benign literal peers only.
// Authenticated public route/SDK acceptance belongs to the separate wrapper lane.
import React,{useLayoutEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Renderer} from '../src/canvas-workspace';
import {BrowserAddress,browserPreviewPolicy} from '../src/canvas-library';
import {CanvasControlsHost,CanvasPrimaryActionsHost} from '../src/canvas-controls';
import {clientId} from '../src/api';
import {C39_BENIGN} from './canvas39-local-plan.mjs';
const root=createRoot(document.getElementById('fixture'));
const base={id:'html-a',sessionId:'synthetic-session',kind:'html',title:'Benign HTML Ω',content:C39_BENIGN,open:true,viewId:'primary',resourceId:'html-a',resourceRevision:'r1',generation:1,selectedVersion:1,revision:1,view:{},quality:{status:'not_checked',message:'Fixture quality not independently checked.',diagnostics:[]}};
let generation=0;
window.c39={allCalls:[],allForbidden:[],scene:null,patch:null,project:null,policy:browserPreviewPolicy};
function App({mode,options}){
 const sceneGeneration=generation;
 const [canvas,setCanvas]=useState({...base,...options.canvas}),[state,setState]=useState({view:{canvasDraft:{}}});
 const [actionsHost,setActionsHost]=useState(null);
 const [containerReady,setContainerReady]=useState(false);
 // Actual Workspace resolves a resource after its sized host exists. Keep
 // this synchronous synthetic resource from racing that first layout.
 useLayoutEffect(()=>{
  if(!(document.getElementById('consumer').getBoundingClientRect().height>0))throw Error('C39 fixture host is not sized');
  setContainerReady(true);
 },[]);
 const api=window.c39;
 const target={viewId:canvas.viewId,resourceId:canvas.resourceId,resourceRevision:canvas.resourceRevision,generation:canvas.generation};
 const act=async(name,args={},binding=target,envelope=null)=>{
  api.allCalls.push({scene:sceneGeneration,name,args:structuredClone(args),boundTarget:structuredClone(binding),envelope:structuredClone(envelope)});
  if(name==='canvas.view'){
   if(args.id!==canvas.id)throw Error('Wrong current Canvas target');setCanvas(c=>({...c,view:{...c.view,...args.patch}}));return {accepted:true};
  }
  if(name==='canvas.report')return {accepted:true};
  if(name==='canvas.snapshot')return {accepted:true};
  // Deliberately NOT the navigator.clipboard stub. Inline Source Copy must
  // prove its own path; an accidental canvas.copy cannot satisfy that oracle.
  if(name==='canvas.copy'){if(args.id!==canvas.id)throw Error('Wrong copy target');return {accepted:true}}
  if(name==='view.update'){setState(s=>({...s,view:{...s.view,...args.patch}}));return {accepted:true}}
  if(name==='canvas.show'){if(args.kind!=='browser')throw Error('Expected website intent');return {accepted:true}}
  if(name==='canvas.views.status')return {accepted:true};
  api.allForbidden.push({scene:sceneGeneration,name,args});throw Error('C39 refuses unlisted effect '+name);
 };
 const dispatch=(name,args={})=>{
  if(name==='canvas.views.command'){
   const {action,args:payload,...binding}=args;
   return act(action,payload,binding,{name,args});
  }
  return act(name,args,target,{name,args});
 };
 const renderer='builtin.canvas.'+canvas.kind;
 const view={...target,renderer,available:true,choices:[{id:renderer,label:'Standard viewer'}]};
 api.patch=patch=>setCanvas(c=>({...c,...patch}));
 api.project=()=>({scene:sceneGeneration,clientId,canvas,state,calls:api.allCalls.filter(c=>c.scene===sceneGeneration),allCalls:api.allCalls,allForbidden:api.allForbidden,clipboard:window.c39Clipboard||[],messages:api.messages||[]});
 return <main id="amp-one" className="a-chat-shell a-approachable-shell" data-interface-detail={options.detail||'standard'} data-density="comfortable" data-theme-scheme="light" data-scene-generation={generation} style={{height:'100dvh',minHeight:0,display:'flex',flexDirection:'column',padding:8,boxSizing:'border-box'}}>
  <h1 style={{fontSize:16,margin:0}}>Safe Canvas consumer</h1><label>Outside private draft<input aria-label="Outside private draft" defaultValue="Keep outside Ω"/></label>
  <CanvasControlsHost.Provider value={undefined}><CanvasPrimaryActionsHost.Provider value={actionsHost}>
   <section id="consumer" style={{flex:'1',minHeight:0,overflow:'auto',display:'flex',flexDirection:'column'}}>
    {/* Real primary-action portal contract; details controls stay inline at this
        component tier. This is not a full shell/Details navigation fixture. */}
    {mode!=='address'&&<div className="a-canvas-artifact-toolbar"><div ref={setActionsHost} className="a-canvas-primary-actions"/></div>}
    {containerReady&&(mode==='address'?<BrowserAddress state={state} act={act}/>:<div className="a-resource-renderer"><Renderer key={[canvas.id,canvas.resourceRevision,canvas.generation].join(':')} view={view} canvas={canvas} dispatch={dispatch}/></div>)}
   </section>
  </CanvasPrimaryActionsHost.Provider></CanvasControlsHost.Provider>
  <button id="outside">Outside action</button>
 </main>;
}
window.c39.scene=(mode='html',options={})=>{generation++;root.render(<App key={generation} mode={mode} options={options}/>);return generation};
window.c39.ready=true;
