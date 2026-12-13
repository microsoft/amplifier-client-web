import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {SettingsExperience} from './settings-experience.jsx';
import {settingsSections,settingsPatch} from './settings-navigation.js';
import {nativeSettingsNavigate,nativeSettingsGroups} from './native-settings.js';
import './base.css';
import './reference.css';
import './settings-experience.css';
import './settings-everyday.css';
import './settings-mobile.css';

function groupView(group){
 if(group==='companion')return settingsPatch('companion');
 return settingsPatch(settingsSections.find(section=>section.id===group)?.pages[0][0]||'chat-input');
}
function NativeSettings(){
 const [view,setView]=useState(()=>groupView(new URLSearchParams(window.location.search).get('settings')));
 useEffect(()=>{
  const navigate=event=>{if(nativeSettingsGroups.includes(event.detail?.group))setView(groupView(event.detail.group))};
  window.addEventListener(nativeSettingsNavigate,navigate);return()=>window.removeEventListener(nativeSettingsNavigate,navigate);
 },[]);
 // Offline navigation is presentation only. Host settings are never cached,
 // edited or submitted here, and mounting this entry starts no service.
 const act=async(name,args)=>{if(name!=='view.update')return {accepted:false};setView(current=>({...current,...args.patch}));return {accepted:true}};
 return <div id="amp-one" data-native-settings-offline="true"><header className="a-native-settings-title"><h1>Settings</h1></header><SettingsExperience offline state={{view,client:{},attention:{pages:{}}}} chatHelpersSupported={false} act={act} close={()=>{}}/></div>;
}
createRoot(document.getElementById('root')).render(<NativeSettings/>);
