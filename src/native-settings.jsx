import React,{useCallback,useEffect,useRef,useState} from 'react';
import {nativeSettingsAdapter,nativeSettingsSnapshot,nativeSettingsArgs,nativeSettingsChanged} from './native-settings.js';
import './native-settings.css';

export function useNativeSettings(){
 const adapter=typeof window==='undefined'?null:nativeSettingsAdapter(window);
 const [state,setState]=useState(null),[pending,setPending]=useState(''),[error,setError]=useState('');
 const current=useRef(null),mounted=useRef(false),busy=useRef(false),readId=useRef(0);
 const read=useCallback(async()=>{
  if(!adapter)return;
  const id=++readId.current;
  try{const next=nativeSettingsSnapshot(await adapter.read());if(!next)throw Error();if(mounted.current&&id===readId.current&&nativeSettingsAdapter(window)===adapter){current.current=next;setState(next);setError('')}}
  catch{if(mounted.current&&id===readId.current)setError('Local settings are unavailable. Try again.');}
 },[adapter]);
 useEffect(()=>{mounted.current=true;read();window.addEventListener(nativeSettingsChanged,read);return()=>{mounted.current=false;readId.current++;window.removeEventListener(nativeSettingsChanged,read)}},[read]);
 async function perform(action,args={}){
  if(!adapter||!current.current||busy.current||nativeSettingsAdapter(window)!==adapter)return;
  busy.current=true;setPending(action);setError('');
  try{const next=nativeSettingsSnapshot(await adapter.perform(action,nativeSettingsArgs(action,args,current.current.revision)));if(!next)throw Error();if(mounted.current&&nativeSettingsAdapter(window)===adapter){readId.current++;current.current=next;setState(next)}}
  catch{if(mounted.current)setError('That change could not be confirmed. Check the current settings before trying again.');}
  finally{busy.current=false;if(mounted.current)setPending('')}
 }
 return {available:!!adapter,state,pending,error,perform,refresh:read};
}
function Row({title,detail,children}){return <div className="a-native-setting-row"><div><strong>{title}</strong>{detail&&<p>{detail}</p>}</div><div className="a-native-setting-controls">{children}</div></div>}
function Toggle({native,name,title,detail}){const value=native.state.preferences[name];return typeof value==='boolean'?<Row title={title} detail={detail}><input type="checkbox" aria-label={title} checked={value} disabled={!!native.pending} onChange={event=>native.perform('preference',{key:name,value:event.target.checked})}/></Row>:null}
function Action({native,action,args,children,disabled=false}){return <button type="button" className="a-soft" disabled={!!native.pending||disabled} onClick={()=>native.perform(action,args)}>{native.pending===action?'Working…':children}</button>}
function Choice({native,name,title,choices}){const value=native.state.preferences[name];return typeof value==='string'?<Row title={title}><select aria-label={title} value={value} disabled={!!native.pending} onChange={event=>native.perform('preference',{key:name,value:event.target.value})}>{choices.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></Row>:null}

export function NativeSettingsFeedback({native}){return <>{native.error&&<p className="a-alert" role="alert">{native.error} <button type="button" className="a-link" onClick={native.refresh}>Refresh settings</button></p>}{native.state?.notice&&<p role="status">{native.state.notice}</p>}</>}
export function NativeSettingsContent({native,group,offline=false}){
 const s=native.state;if(!s)return native.available?<p role="status">Loading local settings…</p>:null;
 const service=s.localService,scope=<p className="a-native-setting-scope">On {s.deviceName}</p>;
 if(group==='general')return <section className="a-native-settings-block" aria-label="App startup"><h4>App & startup</h4>{scope}
  <Toggle native={native} name="openAtLogin" title="Open Amplifier at sign-in"/>
  {s.login?.detail&&<p>{s.login.detail}</p>}{s.login?.needsApproval&&<Action native={native} action="login-settings">Open sign-in settings</Action>}
  <Row title="Amplifier service" detail={service.summary}><ServiceActions native={native}/></Row>
  <Row title="About Amplifier" detail={s.appVersion}/>
 </section>;
 if(group==='computers')return <section className="a-native-settings-block" aria-label="Chats and work"><h4>Chats & work</h4><p>Open the Amplifier where your conversations live. Computer access is managed separately below.</p>
  {s.connections.map(row=><div className="a-native-computer-card" key={row.id}><Row title={row.name} detail={`${row.status==='ready'?'Current workspace':row.status==='saved'?'Saved connection':row.status==='connecting'?'Connecting…':'Connection paused'}${row.isDefault?' · Opens by default':''}`}><Action native={native} action={row.status==='disconnected'&&row.canDisconnect&&!row.tempoPaired?'connection-disconnect':'connection-open'} args={{id:row.id}}>{row.status==='disconnected'&&!row.tempoPaired?'Reconnect':'Open'}</Action></Row>
   <details><summary>Connection options</summary>{row.tempoStatus&&<p>Tempo: {row.tempoStatus}</p>}<div className="a-native-setting-controls"><Action native={native} action="connection-edit" args={{id:row.id}}>Edit connection…</Action>{!row.isDefault&&<Action native={native} action="connection-default" args={{id:row.id}}>Open by default</Action>}{row.canTempo&&<Action native={native} action="connection-tempo" args={{id:row.id}}>{s.pairingConnectionId===row.id?'Cancel approval':'Connect Tempo…'}</Action>}{row.canDisconnect&&(row.tempoPaired||row.status!=='disconnected')&&<Action native={native} action="connection-disconnect" args={{id:row.id}}>{row.tempoPaired?(row.tempoPaused?'Resume Tempo':'Pause Tempo'):'Disconnect'}</Action>}<Action native={native} action="connection-forget" args={{id:row.id}}>Forget…</Action></div></details>
  </div>)}
  <div className="a-native-setting-controls"><Action native={native} action="connection-add">Add computer…</Action><Action native={native} action="connection-local">{service.setupLabel}</Action>
   {service.canSetupCertificate&&<Action native={native} action="certificate-setup">Set up secure connection…</Action>}</div>
  {offline&&s.canManageDevices&&s.currentConnectionId&&<Row title="Connected apps" detail="Review apps approved to connect to this Amplifier."><Action native={native} action="manage-devices">Manage connected apps…</Action></Row>}
 </section>;
 if(group==='appearance'&&!Object.keys(s.preferences).some(key=>key!=='openAtLogin'))return null;
 if(group==='appearance')return <section className="a-native-settings-block" aria-label="Notifications and Tempo"><h4>Notifications & Tempo</h4>{scope}
  <Toggle native={native} name="notificationsEnabled" title="Show notifications"/>
  <Toggle native={native} name="includeAllChats" title="Include all chats"/>
  <Toggle native={native} name="tempoEnabled" title="Show Tempo" detail="Keep quick messages and work notices close at hand."/>
  {Object.keys(s.preferences).some(key=>key.startsWith('tempo')&&key!=='tempoEnabled')&&<details><summary>Tempo appearance & notices</summary>
  <Toggle native={native} name="tempoOngoingWork" title="Show ongoing work in Tempo"/>
  <Toggle native={native} name="tempoGroupByComputer" title="Group notices by computer"/>
  <Toggle native={native} name="tempoComputerHeadings" title="Show computer names"/>
  <Choice native={native} name="tempoNoticeVisibility" title="Show notices" choices={[['visible','Visible'],['hidden','Hidden'],['hover','On hover']]}/>
  <Choice native={native} name="tempoNoticeSize" title="Notice size" choices={[['compact','Compact'],['comfortable','Comfortable'],['large','Large']]}/>
  <Choice native={native} name="tempoShape" title="Tempo shape" choices={[['relay','Relay'],['accord','Accord'],['d20','D20'],['crest','Crest'],['meter','Meter'],['clippy','Clippy']]}/>
  <Choice native={native} name="tempoPalette" title="Tempo color" choices={[['blue','Blue'],['cyan','Cyan'],['amber','Amber'],['crimson','Crimson'],['green','Green'],['purple','Purple'],['cyan-amber','Cyan & amber'],['purple-blue','Purple & blue']]}/>
  <Choice native={native} name="tempoFinish" title="Tempo finish" choices={[['clear','Clear'],['dark','Dark']]}/>
  </details>}
 </section>;
 if(group==='updates')return <section className="a-native-settings-block" aria-label="Installation updates"><h4>Amplifier on {s.deviceName}</h4>
  <p role="status">{s.updates.summary}</p><div className="a-native-setting-controls"><Action native={native} action="update-check" disabled={!s.updates.canCheck&&!s.updates.canRefresh}>{s.updates.canRefresh?'Refresh status':s.connectedHost?.isLocal===true?'Check for updates':'Check desktop app updates'}</Action>{(s.updates.canUpdate||s.updates.canFinish)&&<Action native={native} action="update-install">{s.updates.canFinish?'Reopen to finish':'Update Amplifier'}</Action>}</div>
  {typeof s.updates.automatic==='boolean'&&<details><summary>Desktop update details</summary><Row title="Check for desktop app updates automatically"><input type="checkbox" aria-label="Check for desktop app updates automatically" checked={s.updates.automatic} disabled={!!native.pending} onChange={event=>native.perform('update-automatic',{value:event.target.checked})}/></Row></details>}
  {service.canRepair&&<details><summary>Repair this installation</summary><p>Repair keeps your chats and settings.</p><Action native={native} action="repair">Open repair…</Action></details>}
 </section>;
 const removable=service.canReset||service.canRemoveHost||s.canRemoveApp;
 if(group==='privacy'&&!s.canManageDevices&&!removable)return null;
 if(group==='privacy')return <section className="a-native-settings-block" aria-label="Local access and installation"><h4>{s.canManageDevices?'Connected app access':'Installation'}</h4>{scope}{s.canManageDevices&&(s.currentConnectionId?<Action native={native} action="manage-devices">Manage connected apps…</Action>:<p>Open a saved workspace to review its connected apps.</p>)}
  {removable&&<details><summary>Reset or remove</summary>{service.canReset&&<Action native={native} action="reset">Reset preferences…</Action>}{service.canRemoveHost&&<Action native={native} action="remove-host">Remove local service…</Action>}{s.canRemoveApp&&<Action native={native} action="remove-app">Remove Amplifier app…</Action>}</details>}
 </section>;
 return null;
}
export function ServiceActions({native}){const s=native.state?.localService;return s&&<>{s.canStart&&<Action native={native} action="service-start">Start</Action>}{s.canStop&&<Action native={native} action="service-stop">Stop…</Action>}{s.canRestart&&<Action native={native} action="service-restart">Restart…</Action>}</>}
export function OfflineSettingsNotice({native,group}){const s=native.state;if(!s)return null;return <div className="a-native-offline-note" role="status"><strong>{s.connectedHost?.name||s.deviceName}: workspace unavailable</strong><p>{group==='ai'?'AI connections and tool settings will be available when this workspace reconnects.':group==='appearance'?'Workspace appearance will be available when this workspace reconnects. Your local preferences remain available.':'Local settings remain available. Start or reconnect to use workspace settings.'}</p><div className="a-native-setting-controls">{group!=='general'&&(s.connectedHost?.isLocal!==false?<ServiceActions native={native}/>:s.currentConnectionId&&<Action native={native} action="connection-open" args={{id:s.currentConnectionId}}>Reconnect</Action>)}</div></div>}
