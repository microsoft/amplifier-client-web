// Package E: production consumers with literal synthetic inputs. No host client.
import React,{useState,useLayoutEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {ModelSelect} from '../../src/model-select.jsx';
import {ModelControl} from '../../src/chat-controls.jsx';
import {BundleControl} from '../../src/bundle-controls.jsx';
import {NewChatSetup} from '../../src/new-chat.jsx';
import {NewChatHandoffs} from '../../src/new-chat-handoffs.jsx';
import {ExternalAgentPicker} from '../../src/external-agent-picker.jsx';
import {ComposerOptions} from '../../src/composer-options.jsx';
import {WorkspacePicker} from '../../src/workspace-setup.jsx';

const root=createRoot(document.getElementById('amp-one'));
let generation=0;
window.calls=[];
function Frame({kind,initial={},session:original,entry:initialEntry,working=false,options={},mountedGeneration}){
 useLayoutEffect(()=>{window.mountedGeneration=mountedGeneration},[mountedGeneration]);
 const [state,setState]=useState(initial),[session,setSession]=useState(original),[entry,setEntry]=useState(initialEntry),[value,setValue]=useState(options.value||''),[draft,setDraft]=useState('');
 window.snapshot=()=>({state,session,value,draft});
 window.patch=patch=>setState(old=>({...old,...patch}));
 window.session=patch=>setSession(old=>({...old,...patch}));
 window.entry=next=>setEntry(next);
 async function act(name,args){
  window.calls.push({name,args});
  if(name==='view.update'){
   if(window.viewMode==='refused')return {accepted:false,error:'Synthetic draft change refused'};
   if(window.viewMode==='unknown')return {accepted:null,error:'Synthetic draft change unconfirmed'};
   setState(old=>({...old,view:{...old.view,...args.patch}}));return {accepted:true,result:{patch:args.patch}};
  }
  if(name==='externalAgents.list'){
   if(window.listMode==='hold')return new Promise(resolve=>{window.resolveList=resolve});
   if(window.listMode==='refused')return {accepted:false,error:'Synthetic agents unavailable'};
   return {accepted:true,result:{agents:options.agents||[]}};
  }
  if(name==='workspace.list'){
   if(window.listMode==='hold')return new Promise(resolve=>{window.resolveList=resolve});
   if(window.listMode==='refused')return {accepted:false,error:'Synthetic workspaces unavailable'};
   return {accepted:true,result:{items:[{id:'reports',name:'Reports',path:'/synthetic/reports'}],nextOffset:null,total:1}};
  }
  if(name==='conversation.configure'){
   if(window.configureMode==='hold')return new Promise(resolve=>{window.resolveConfigure=resolve});
   if(window.configureMode==='refused')throw Error('Synthetic stale revision; review current settings');
   if(window.configureMode==='unknown')throw Object.assign(Error('Synthetic configuration result unconfirmed'),{unconfirmed:true});
   return {accepted:true,result:{revision:args.expectedRevision+1}};
  }
  if(name==='bundle.preview'){
   const result={bundle:args.bundle,previewId:'preview-7',baseline:'saved',resolved:args.bundle,fingerprint:'b'.repeat(64),modelCompatible:true,selection:session?.selection,changes:{},instructionsChange:true,recovery:true,overridesReset:false,appCapabilities:['files.read'],detail:'Declared bundle settings only. Model and mounted capabilities are checked when work begins.'};
   setSession(old=>({...old,bundlePreview:result,bundleChange:{phase:'ready',action:'bundle.preview'}}));
   return {accepted:true,result};
  }
  if(name==='bundle.fork')return {accepted:true,result:{sessionId:'synthetic-fork',sourceSessionId:args.sessionId,bundle:args.bundle}};
  if(name.startsWith('session.handoff.')){
   if(window.handoffMode==='hold')return new Promise(resolve=>{window.resolveHandoff=resolve});
   if(window.handoffMode==='throw')throw Error('Synthetic handoff connection lost');
   return window.handoffResponse;
  }
  if(name==='session.select')return {accepted:true,result:{selectedSessionId:args.id}};
  if(name==='bundles.list')return {accepted:true,result:{items:state.registeredBundles||[]}};
  if(name==='runtime.control'&&args.operation==='configuration.catalog')return {accepted:true,result:state.runtimeControl?.[session?.id]?.['configuration.catalog']||{}};
  throw Error('Inert fixture refuses effect: '+name);
 }
 const props={state,session,act,working};
 return <>
  <button id="outside">Outside reading position</button>
  {kind==='select'&&<form onSubmit={event=>{event.preventDefault();window.calls.push({name:'form.submit'})}}><ModelSelect id="fixture-model" label="Conversation model" value={value} onChange={setValue} onCommit={model=>window.calls.push({name:'model.commit',args:{model}})} entry={entry} state={state} act={act} disabled={options.disabled}/></form>}
  {kind==='model'&&<ModelControl {...props} embedded/>}
  {kind==='bundle'&&<BundleControl {...props} compact={!!options.compact} embedded={!!options.compact}/>}
  {kind==='starter'&&<><NewChatSetup draft={draft} onChoose={setDraft}/><textarea aria-label="Synthetic editable draft" value={draft} onChange={event=>setDraft(event.target.value)}/></>}
  {kind==='external'&&<ExternalAgentPicker state={state} act={act} refreshKey={options.refreshKey||0} disabled={options.disabled}/>}
  {kind==='handoff'&&<NewChatHandoffs state={state} dispatch={act}/>}
  {kind==='workspace'&&<WorkspacePicker state={state} setup={state.view.newSessionDraft} act={act} onChange={patch=>{window.calls.push({name:'workspace.choose',args:patch});if(window.viewMode==='refused')return Promise.reject(Error('Synthetic choice refused'));setState(old=>({...old,view:{...old.view,newSessionDraft:{...old.view.newSessionDraft,...patch}}}));return Promise.resolve({accepted:true})}}/>}
  {kind==='recipients'&&<ComposerOptions {...props} recipientAgentId={value} onRecipientChange={id=>{setValue(id);window.calls.push({name:'recipient.choose',args:{id}})}}/>}
 </>;
}
window.mount=(kind,config={})=>{
 window.calls=[];window.viewMode='ready';window.configureMode='ready';window.listMode=config.options?.listMode||'ready';
 window.handoffMode='hold';window.handoffResponse=null;
 root.render(<Frame key={++generation} {...config} kind={kind} mountedGeneration={generation}/>);
 return generation;
};
window.fixtureReady=true;
