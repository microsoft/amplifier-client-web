// Production Canvas consumers; every host intent goes to a closed inert HTTP peer.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {AgentCanvas,CanvasToggle} from '../src/shell-panels.jsx';
import {WorkspaceLayout} from '../src/panel-layout.jsx';
import {createCanvasReloadGuard} from '../src/canvas-reload-guard.js';
import '../src/base.css';
import '../src/reference.css';
import '../src/work-shell.css';
import '../src/main-refresh.css';
import '../src/chat-pages.css';
import '../src/canvas-experience.css';
import '../src/canvas-workspace.css';
const sid='canvas39-chat',wid='canvas39-workspace';
const title='Picnic café 東京';
export const target={viewId:'primary',resourceId:'canvas39-document',resourceRevision:'r2',generation:7};
const api=window.canvas39={calls:[],state:null,setup:null,patch:null,config:{},guard:null};
const view=(options={})=>({...target,renderer:'builtin.canvas.'+(options.kind||'text'),available:true,choices:[{id:'builtin.canvas.'+(options.kind||'text'),label:'Standard viewer'}],versions:[{version:1},{version:2}],latestVersion:2,runningVersion:2,selectedVersion:null,view:{},...options.view});
function initial(options){
 const kind=options.kind||'text',v=view(options);
 return {selectedSessionId:options.noChat?null:sid,selectedWorkspaceId:wid,client:{historyScope:'synthetic-canvas39-account',hostInstanceId:'synthetic-canvas39-host'},view:{layout:'conversation',canvasWidth:options.canvasWidth||1000,canvasOverviewWidth:options.canvasWidth||1000,canvasDraft:{library:!!options.overview},interfaceDetail:options.detail||'standard'},
 canvas:{id:target.resourceId,title,kind,sessionId:sid,workspaceId:wid,open:true,content:'Retained picnic notes — café 東京\n'+('Reading context stays.\n'.repeat(35)),view:{},...options.canvas},
 canvasWorkspace:{views:options.empty?[]:[v]},
 canvasArtifacts:options.empty?[]:Array.from({length:options.many?24:3},(_,i)=>({id:i?'doc-'+i:target.resourceId,title:i?'Saved picnic '+i:title,kind:'text',sessionId:sid,workspaceId:wid,tabOpen:true})),
 sessions:[{id:sid,name:'Synthetic picnic chat',status:'idle',archived:!!options.archived,historyLoaded:true,messages:[{id:'m1',role:'user',content:'Synthetic note',attachments:[{id:'a1',name:'Supplies.txt'}]}],workers:[{id:'w1',name:'Finished basket check',status:'completed'},{id:'w2',name:'Failed weather observation',status:'error'}],...options.session}],
 workspaces:[{id:wid,name:'Picnic workspace',path:'/synthetic/picnic',available:true}],recentNavigation:{items:[],total:0},permissions:{},actionStatus:{},...options.state};
}
function Fixture(){
 const [state,setState]=useState(initial({})),[epoch,setEpoch]=useState(0),[error,setError]=useState('');
 api.state=state;
 api.patch=value=>setState(previous=>({...previous,...value}));
 api.setup=async options=>{
  if(api.guard){api.guard.unmount();api.guard=null}
  api.calls=[];api.config=options;setError('');
  sessionStorage.clear();localStorage.clear();
  if(options.navigation)localStorage.setItem('amplifier.canvas-navigation.v1',options.navigation);
  if(options.dirty){const guard=createCanvasReloadGuard(),unmount=guard.mount();await guard.declare(true,()=>Promise.resolve());api.guard={unmount}}
  setState(initial(options));setEpoch(x=>x+1);
 };
 const dispatch=async(name,args={})=>{
  api.calls.push({name,args});
  const response=await fetch('/__canvas39/dispatch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,args,config:api.config,view:state.canvasWorkspace.views[0]})});
  const receipt=await response.json();
  if(receipt.throw)throw Object.assign(Error(receipt.throw),receipt.unconfirmed?{unconfirmed:true}:{});
  if(receipt.accepted){
   if(name==='view.update')setState(previous=>({...previous,view:{...previous.view,...args.patch}}));
   if(name==='canvas.visibility')setState(previous=>({...previous,canvas:{...previous.canvas,open:args.open}}));
   if(name==='canvas.select')setState(previous=>({...previous,view:{...previous.view,canvasDraft:{...previous.view.canvasDraft,library:false}},canvas:{...previous.canvas,id:args.id},canvasWorkspace:{views:previous.canvasWorkspace.views.map(v=>({...v,selectedVersion:args.version??null}))}}));
   if(name==='canvas.tabClose')setState(previous=>({...previous,canvasArtifacts:previous.canvasArtifacts.filter(r=>r.id!==args.id),canvas:{...previous.canvas,id:previous.canvas.id===args.id?'doc-1':previous.canvas.id}}));
   if(name==='canvas.views.inspect'&&api.config.inspected)setState(previous=>({...previous,canvasWorkspace:{views:receipt.result.views}}));
   if(name==='canvas.views.loadVersion'&&!receipt.stateConfirmation)setState(previous=>({...previous,canvasWorkspace:{views:previous.canvasWorkspace.views.map(v=>({...v,runningVersion:args.version,selectedVersion:args.followLatest?null:args.version,previewRetained:false,generation:v.generation+1,resourceRevision:'loaded-r'+args.version}))}}));
  }
  return receipt;
 };
 // Match App's distinct contracts: act reports non-propagating errors; dispatch
 // remains rejectable for the production consumer's own local error handling.
 const act=(name,args)=>dispatch(name,args).catch(error=>{setError(error.message);return {accepted:false}});
 return <div id="amp-one" className="a-chat-shell a-approachable-shell" data-interface-detail={state.view.interfaceDetail} style={{height:'100dvh',display:'flex',flexDirection:'column'}}>
  <header className="a-work-header" style={{minHeight:48,display:'flex',alignItems:'center'}}><CanvasToggle state={state} act={act}/><label>Outside draft<input aria-label="Outside draft" defaultValue="Keep private picnic draft"/></label></header>
  {error&&<p role="alert">{error}</p>}
  <WorkspaceLayout state={state} act={act}><section className="a-conversation"><p>Inert conversation reader</p></section><AgentCanvas key={epoch} state={state} act={act} dispatch={dispatch}/></WorkspaceLayout>
 </div>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
