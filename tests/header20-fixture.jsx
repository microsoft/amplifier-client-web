// Test-only literal producer. No real account, archive/delete commit or naming.
import React,{useState,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {WorkHeader,WorkDialog} from '../src/work-shell.jsx';
import {WorkNavigationContext} from '../src/work-navigation.js';
import {ArchiveContext,ArchiveNotice} from '../src/archive-feedback.jsx';
import {createArchiveAction} from '../src/archive-action.js';
import {ShellContext} from '../src/shell/runtime.jsx';
import {CanvasToggle} from '../src/shell-panels.jsx';
const root=createRoot(document.getElementById('fixture'));
const workspace={id:'workspace-one',path:'/inert/workspace',name:'Research Ω',available:true};
const chat={id:'header-chat',title:'Header notes',workspaceId:workspace.id,workspace:workspace.path,location:{kind:'workspace'},sessionKind:'root'};
let generation=0;
function Scene({options}){
 const [state,setState]=useState(()=>({client:{historyScope:'literal-header-scope',hostInstanceId:'literal-header-host'},selectedSessionId:options.noSession?null:(options.session?.id||chat.id),selectedWorkspaceId:workspace.id,workspaces:options.noWorkspace?[]:[workspace],pinnedSessionIds:[],conversationOrganization:{archived:{}},view:{workSurface:'chat',...options.view},canvas:{open:false},...options.state}));
 const [session,setSession]=useState(()=>options.noSession?null:{...chat,...options.session});
 const [dialog,setDialog]=useState(null),[error,setError]=useState(''),[privateDraft,setPrivateDraft]=useState('Literal private draft Ω');
 const [archiveValue,setArchiveValue]=useState({pending:[],notice:null}),latest=useRef(state);latest.current=state;
 const log=(name,args={},result='recorded-inert')=>{window.calls.push({name,args:structuredClone(args),result})};
 const act=async(name,args={})=>{
  log(name,args,'refused-default');
  if(name==='view.update'){setState(current=>({...current,view:{...current.view,...args.patch}}));return {accepted:true}}
  if(name==='session.pin'){setError('Fixture refused pin. Current selection and private draft are kept.');return {accepted:false,error:'Fixture refused pin'}}
  if(name==='canvas.visibility'){setState(current=>({...current,canvas:{...current.canvas,open:args.open}}));return {accepted:true}}
  window.forbidden.push(name);return {accepted:false,error:'Fixture refuses '+name};
 };
 const archive=useRef(null);
 if(!archive.current)archive.current=createArchiveAction({getState:()=>latest.current,getRevision:()=>0,onChange:setArchiveValue,
  dispatch:async(name,args)=>{log(name,args,'held-inert-archive');return new Promise((resolve,reject)=>window.finishArchive=outcome=>outcome==='refused'?resolve({accepted:false,error:'Fixture archive refused. Nothing confirmed.'}):outcome==='unknown'?resolve({}):reject(Error('Unknown fixture archive response')))},
  navigate:async args=>{log('fixture.archiveNavigate',args);return {accepted:false}}});
 const nav={history:null,home:args=>{log('nav.home',args);return {accepted:true}},browse:(surface,id)=>{log('nav.browse',{surface,id});return {accepted:true}}};
 const open=panel=>{log('open',{panel},'review-only');if(options.openDialog){setDialog(panel);setState(current=>({...current,view:{...current.view,panel}}))}};
 const host={getSnapshot:()=>({generation:1}),subscribe:()=>()=>{},dispatch:async()=>{window.forbidden.push('shell.command');return {accepted:false}}};
 const status=()=>{};
 const instances=options.slot==='empty'?[]:[{id:'literal-header',package:options.slot==='replacement'?'literal.replacement':options.slot==='error'?'literal.error':options.slot==='render-error'?'literal.throw':'builtin.header',slot:'conversation.header'}];
 const shell=options.slot?{data:{resolvedInstances:instances,slots:{'conversation.header':{default:'builtin.header'}},instanceGenerations:{'literal-header':1},packages:{'literal.replacement':{url:'/literal-header.mjs'},'literal.throw':{url:'/literal-throw.mjs'},'literal.error':{error:'Literal header component unavailable'}}},hostFor:()=>host,statusFor:()=>status}:null;
 window.patch=patch=>{if(Object.hasOwn(patch,'session'))setSession(patch.session);setState(current=>({...current,...patch.state,view:{...current.view,...patch.view}}))};
 window.project=()=>({calls:window.calls,forbidden:window.forbidden,state,session,privateDraft,archive:archiveValue});
 window.beginOtherArchive=()=>archive.current.run({id:'other-chat',title:'Other literal chat'},true);
 const archiveContext={...archiveValue,run:archive.current.run,dismiss:archive.current.dismiss,keep:archive.current.keep,expire:archive.current.expire};
 return <div id="amp-one" data-fixture-generation={generation} className={'a-approachable-shell'+(options.productionRoot?' a-chat-shell':'')} data-theme-scheme="light" data-work-surface={state.view.workSurface} data-interface-detail="standard" data-density="comfortable">
  <WorkNavigationContext.Provider value={nav}><ArchiveContext.Provider value={archiveContext}><ShellContext.Provider value={shell}>
   {options.canvasOnly?<CanvasToggle state={state} act={act} layout={options.layout||'balanced'}/>:<WorkHeader state={state} session={session} act={act} open={open} narrow={innerWidth<=760} presentation={{layout:options.layout||'balanced'}}/>}
  </ShellContext.Provider></ArchiveContext.Provider></WorkNavigationContext.Provider>
  <ArchiveNotice value={archiveContext}/>{error&&<p role="alert">{error}</p>}
  <main><label htmlFor="literal-private-draft">Literal private draft</label><input id="literal-private-draft" value={privateDraft} onChange={e=>setPrivateDraft(e.target.value)}/><button id="outside-action" style={{position:'fixed',left:8,bottom:8}}>Outside action</button></main>
  {dialog&&<WorkDialog label="Literal review" onClose={()=>{setDialog(null);setState(current=>({...current,view:{...current.view,panel:null}}))}}><p>Review only: {dialog}. No commit control exists in this fixture.</p><input aria-label="Review draft" defaultValue="Literal review draft"/></WorkDialog>}
 </div>;
}
window.scene=(options={})=>{generation++;window.calls=[];window.forbidden=[];window.finishArchive=null;root.render(<Scene key={generation} options={options}/>);return generation};
window.fixtureReady=true;
