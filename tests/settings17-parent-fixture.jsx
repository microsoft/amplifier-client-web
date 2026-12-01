// Parent-only Settings17 real component scenes. Literal inert HTTP producer.
import React,{useState,useRef,useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {AppearanceSettings} from '../src/appearance-settings.jsx';
import {appearanceCatalogFor,clearAppearanceCatalogs} from '../src/appearance-catalog.js';
import {SettingsExperience} from '../src/settings-experience.jsx';
import {ShellContext,useShell} from '../src/shell/runtime.jsx';
import {request} from '../src/api.js';
import {settingsBaseNavigation} from '../src/settings-mobile.js';
import '../src/base.css';import '../src/reference.css';import '../src/settings-experience.css';import '../src/settings-mobile.css';
const root=createRoot(document.getElementById('fixture'));
const action=(action,args={})=>request('/api/actions',{method:'POST',body:{action,args}});
const prefs={appearanceId:'reference',scheme:'light',density:'comfortable',interfaceDetail:'standard',executionDetail:'standard',layout:'balanced'};
function Appearance(){
 const [state,setState]=useState({client:{hostInstanceId:'settings17-appearance'},view:{},appearance:{namespace:'amplifier.appearance.v2:'+'3'.repeat(32),generation:'s17-document',activeScope:'client',writeScope:'client',effective:prefs,local:{revision:1,storageVersion:1,values:prefs},shared:{revision:1,values:prefs},theme:{id:'reference',name:'Reference',css:''}}});
 const [draft,setDraft]=useState({entry:null,name:'Private literal look',css:'#amp-one{--a-accent:#123456}',description:'literal',dirty:true});const owner=useRef({}),current=useRef(draft);current.current=draft;
 const act=async(name,args)=>{const value=await action(name,args);if(name==='appearance.preview')setState(s=>({...s,appearance:{...s.appearance,preview:{theme:{name:args.name,css:args.css}}}}));if(name==='appearance.preview.cancel')setState(s=>({...s,appearance:{...s.appearance,preview:null}}));return value};
 window.appearanceScene={project:()=>({draft,state}),refresh:()=>{appearanceCatalogFor('settings17-appearance').invalidate();return appearanceCatalogFor('settings17-appearance').refresh(act,{force:true})},scheme:scheme=>setState(s=>({...s,appearance:{...s.appearance,effective:{...s.appearance.effective,scheme},local:{...s.appearance.local,values:{...s.appearance.local.values,scheme}}}}))};
 window.appearanceScene.missingSelection=()=>setState(s=>({...s,appearance:{...s.appearance,effective:{...s.appearance.effective,appearanceId:'saved:missing'},local:{...s.appearance.local,values:{...s.appearance.local.values,appearanceId:'saved:missing'}},theme:{id:'saved:missing',name:'Missing literal look',available:false,css:''}}}));
 return <>{new URLSearchParams(location.search).has('offscreen')&&<div style={{height:2400}} aria-hidden="true"/>}<AppearanceSettings state={state} act={act} previewOwner={owner} editor={{draft,setDraft,compareAndSetDraft:(previous,next)=>{if(current.current!==previous)return false;setDraft(typeof next==='function'?next(previous):next);return true}}} onPreferenceChange={async(field,value,target)=>{window.preferenceIntents.push({field,value,target});return {accepted:false,error:'Fixture declines preference mutation'}}} onPreferenceSelect={async(scope,target)=>{window.preferenceIntents.push({kind:'literal-memory-profile-selection',scope,target});setState(s=>({...s,appearance:{...s.appearance,activeScope:scope,writeScope:scope}}));return {accepted:true,result:{namespace:state.appearance.namespace,generation:'s17-document',revision:1}}}}/><button id="outside-control">Outside fixture action</button></>;
}
function Extension(){
 const [state,setState]=useState(null),navigation=useRef(null);
 useEffect(()=>{const source=new EventSource('/api/events');source.addEventListener('state',event=>setState(JSON.parse(event.data)));return()=>source.close()},[]);
 const dispatch=async(name,args)=>{window.extPending=(window.extPending||0)+1;try{const result=await action(name,args);if(result.state)setState(result.state);return result}finally{window.extPending--}};
 const shell=useShell(state,dispatch,'settings17-extension-client');
 window.extensionScene={project:()=>({state,shell:shell.data}),refresh:()=>shell.refresh('composition')};
 if(!state||!shell.ready)return <p role="status">Loading literal descriptor</p>;
 return <ShellContext.Provider value={shell}><div className="a-overlay a-settings-overlay a-settings-redesign-overlay"><section className="a-dialog wide"><header className="a-dialog-head"><h2>Settings</h2></header><SettingsExperience state={state} act={dispatch} dispatch={dispatch} navigationRef={navigation}/></section></div></ShellContext.Provider>;
}
window.preferenceIntents=[];window.fixtureReady=true;
if(new URLSearchParams(location.search).get('scene')==='extension')root.render(<Extension/>);else{clearAppearanceCatalogs();root.render(<Appearance/>)}
