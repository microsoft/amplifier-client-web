// Inert adapters for the actual workspace consumers. Never connect to a host.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {WorkspaceForm,WorkspacePicker} from '../src/workspace-setup.jsx';
import {WorkspaceFiles} from '../src/work-shell.jsx';
import '../src/reference.css';
import '../src/workspace-setup.css';

const config=JSON.parse(new URLSearchParams(location.search).get('config')||'{}');
const workspace={id:'synthetic-w',name:'Synthetic workspace',path:'/synthetic/workspace'};
const blank={id:'blank',name:'Blank',description:'An empty folder.',repositories:[],rootGit:false,builtIn:true,revision:1};
const custom={...blank,id:'custom',name:'Team notes',description:'Synthetic custom starter.',builtIn:false};
const catalog={items:[blank,custom],bundles:[]};
const accepted=result=>({accepted:true,result});
window.calls=[];window.choices=[];window.done=[];window.cancelled=0;window.pending={};window.clipboardCalls=[];window.observations=[];
const requests={};
const defer=key=>new Promise((resolve,reject)=>{
 const request={resolve,reject};window.pending[key]=request;(requests[key]||=[]).push(request);
});
window.settle=(key,value,reject=false)=>{const request=window.pending[key];delete window.pending[key];reject?request.reject(Object.assign(Error(value.message||value),value)):request.resolve(value)};
window.settleAll=(key,value)=>{for(const request of requests[key]||[])request.resolve(value);delete window.pending[key]};
window.config=config;
Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{
 window.clipboardCalls.push(value);
 if(config.clipboard==='denied')throw new DOMException('Synthetic clipboard denial','NotAllowedError');
}}});

function Fixture(){
 const [mounted,setMounted]=useState(true);
 window.abandon=()=>setMounted(false);
 window.remount=()=>setMounted(true);
 const [setup,setSetup]=useState({workspace:config.surface==='picker'?'/synthetic/2':workspace.path,location:{kind:'workspace'}});
 const [state,setState]=useState({
  view:{workSurface:'workspace',workWorkspaceId:workspace.id,workWorkspaceTab:'files'},
  workspaceDefaults:{root:'/synthetic',hostLabel:'inert host'},workspaces:[workspace],
  ...(config.starters==='hold'||config.starters==='error'?{}:{workspaceStarters:catalog}),
  selectedWorkspaceId:workspace.id,selectedSessionId:'synthetic-chat',
  sessions:[{id:'synthetic-chat',title:'Synthetic chat',workspace:workspace.path}],
 });
 window.patch=patch=>setState(current=>({...current,...patch}));
 const list=(args,entries)=>setState(current=>({...current,
  locationListing:{controlId:args.controlId,path:args.path||'/synthetic',parent:(args.path||'/synthetic').replace(/\/[^/]+\/?$/,'')||'/',entries},
  actionStatus:{'locations.list':{phase:'ready',target:{controlId:args.controlId}}}
 }));
 const act=async(action,args={})=>{
  window.calls.push({action,args:structuredClone(args)});
  if(action==='view.update'){setState(current=>({...current,view:{...current.view,...args.patch}}));return accepted({})}
  if(action==='workspace.starters.list'){
   if(config.starters==='hold')return defer('starters');
   if(config.starters==='error')return {accepted:false,error:'Synthetic starter catalog unavailable'};
   return accepted(catalog);
  }
  if(action==='workspace.list'){
   if(config.list==='hold')return defer('list');
   if(config.list==='error')return {accepted:false,error:'Synthetic workspace list refused'};
   const items=config.list==='empty'||args.query==='absent'?[]:Array.from({length:40},(_,i)=>({id:'synthetic-'+(args.offset+i),name:'Workspace '+(args.offset+i),path:'/synthetic/'+(args.offset+i)}));
   return accepted({items,nextOffset:!args.offset&&items.length?40:null,total:items.length?80:0});
  }
  if(action==='workspace.prepare'){
   if(config.prepare==='hold')return defer('prepare');
   return accepted({disposition:config.disposition||'create',planId:'synthetic-plan-001',path:'/synthetic/workspace-new'});
  }
  if(action==='workspace.create'||action==='workspace.add'){
   if(config.save==='hold')return defer('save');
   if(config.save==='lost')throw Object.assign(Error('Synthetic ACK lost'),{unconfirmed:true});
   if(config.save==='refused')return {accepted:false,status:403,error:'Synthetic save refused'};
   return accepted({workspaceId:'synthetic-new',path:'/synthetic/workspace-new'});
  }
  if(action==='locations.list'){
   if(config.locations==='hold')return defer('locations');
   if(config.locations==='missing'||config.locations==='denied')return {accepted:false,error:'Synthetic '+config.locations+' location'};
   const isFiles=args.controlId==='workspace-files-'+workspace.id;
   const base=args.path||'/synthetic',child=(base==='/'?'':base)+'/child';
   const entries=config.locations==='empty'?[]:isFiles?[
    {name:'child',path:child,directory:true},
    {name:'notes.txt',path:(args.path||workspace.path)+'/notes.txt',directory:false}
   ]:[{name:'child',path:child,directory:true}];
   list(args,entries);return accepted({});
  }
  if(action==='canvas.openFile'){
   if(config.open==='hold')return defer('open');
   return {accepted:false,error:'Synthetic open refused'};
  }
  throw Error('Unexpected inert action: '+action);
 };
 const choose=async value=>{
  window.choices.push(value);
  if(config.choose==='hold')await defer('choose');
  if(config.choose==='refused')throw Error('Synthetic selection refused');
  setSetup(value);
 };
 return <main id="amp-one"><div id="fixture">
  <h1>Inert workspace consumers</h1>
  {mounted&&(config.surface==='files'?<WorkspaceFiles workspace={workspace} state={state} act={act}/>:
   config.surface==='picker'?<WorkspacePicker state={state} act={act} setup={setup} onChange={choose}/>:
   <WorkspaceForm state={state} act={act} mode={config.mode||'create'} onDone={value=>window.done.push(value)} onCancel={()=>window.cancelled++}/>)}
 </div></main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);