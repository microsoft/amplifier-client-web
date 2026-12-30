import {AccessMode} from './access-mode';
import {ModelCapacitySettings} from './model-capacity-settings';
import {ExternalAgentSettings} from './external-agent-settings';
import {LinkedInstancesSettings} from './linked-instances-settings.jsx';
import './external-agents.css';
import {ConfigurationBoundary} from './configuration-scope';
import {RegistrySettings} from './registry';
import {StorageSettings} from './storage-settings';
import {TestingSettings} from './testing-settings';
import {createPortal} from 'react-dom';
import {SetupJourney,AssistedSettingsButton} from './setup-journey';
import {ShellSlot,useShellContext} from './shell/runtime';
import React,{useCallback,useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {SlidersHorizontal,Palette,Network,Layers,Download,Archive,ArrowLeft,X,Monitor,Sparkles} from 'lucide-react';
import {settingsSections,settingsLocation,settingsUnread,settingsTitle,settingsParent,settingsScope,settingsSectionPages,searchSettings} from './settings-navigation';
import {AIConnections} from './ai-connections';
import {PrivacySettings,AdvancedSettings} from './settings-everyday';
import {ChatHelpersSettings} from './chat-helpers-settings.jsx';
import {ComposerReturnSettings} from './composer-return-preference.jsx';
import {ReadingSettings} from './chat-reading-preference.jsx';
import {DeveloperModeSettings} from './developer-mode.jsx';
import {SettingsPageContext} from './settings-ui';
import {AttentionBadge,AttentionReview} from './attention';
import {ProviderSettings,RoutingSettings} from './setup';
import {BundleSettings} from './bundles';
import {BundleDefaults} from './bundle-controls';
import {SmartToolsSettings} from './smart-tools';
import {MaintenanceSettings} from './maintenance';
import {UpdateSettings} from './updates';
import {WorkerRetentionSettings} from './worker-retention';
import {ComputersSettings} from './computers';
import {WorkspaceSettings} from './workspace-setup';
import {StarterSettings} from './workspace-starters';
import {VoiceSettings,InstallAppSettings,RemoteSignInSettings} from './settings-personal';
import {SettingsLayoutContext,settingsScrollOwner,useSettingsCompact,useSettingsHistory,useSettingsViewport} from './settings-layout';
import {settingsTrail,settingsBaseNavigation,mergeSettingsNavigation} from './settings-mobile';
import {SettingsDraftProvider,useSettingsDrafts} from './settings-drafts';
import {InstanceBrandingSettings} from './instance-branding.jsx';
import {useNativeWindowState} from './native-window.jsx';
import {nativeSettingsEvent} from './native-window.js';
import {useNativeSettings,NativeSettingsContent,NativeSettingsFeedback,OfflineSettingsNotice,hasCompanionPreferences} from './native-settings.jsx';

const icons={ai:Sparkles,general:SlidersHorizontal,'connected-apps':Network,computers:Monitor,privacy:Archive,appearance:Palette,updates:Download};
export function SettingsExperience({state,chatHelpersSupported=true,session,act,dispatch,open,close=()=>act('view.update',{patch:{panel:null}}),navigationRef,appearance,instanceAccent,setupRequest,onSetupError,offline=false}){
 useEffect(()=>{const legacy=state.view?.settingsExpanded?.find(page=>['conversation','runtime','outputs','publishing','loaded-modules','share-bundle','recall'].includes(page));if(legacy)act('view.update',{patch:{panel:'settings',settingsExpanded:[legacy]}})},[]);
 const shell=useShellContext();
 const extensions=(shell?.data?.resolvedInstances||[]).filter(item=>item.slot==='settings.section');
 const nativeWindow=useNativeWindowState();
 const native=useNativeSettings();
 const showCompanionTab=native.available&&(!native.state||hasCompanionPreferences(native.state));
 const showRemoteSignIn=state.client?.passwordSignIn===true;
 const availableSections=settingsSections.map(section=>({...section,pages:offline?(section.id==='appearance'&&showCompanionTab?[['notifications','Notifications'],['companion','Companion']]:[[section.pages[0][0],section.title]]):section.pages.filter(([id])=>(!nativeWindow||id!=='install-app')&&(id!=='companion'||showCompanionTab)&&(id!=='remote-sign-in'||showRemoteSignIn)).map(([id,title])=>[id,native.available&&id==='chat-input'?'General':title])}));
 const sections=availableSections.map(section=>section.id==='connected-apps'?{...section,pages:[...section.pages,...extensions.map(item=>['shell:'+item.id,shell.data.packages[item.package]?.manifest?.label||item.id])]}:section);
 const [query,setQuery]=useState(''),search=useRef(null),searchId=useId(),results=searchSettings(query,sections);
 const {page,section}=settingsLocation(state.view,sections),heading=useRef(null),body=useRef(null),root=useRef(null),[footer,setFooter]=useState(null),[headerTarget,setHeaderTarget]=useState(null);
 useLayoutEffect(()=>{setHeaderTarget(root.current?.closest('.a-dialog')?.querySelector('[data-settings-help]')||null)},[]);
 const compact=useSettingsCompact(root),trail=settingsTrail(state.view,state,sections),route=trail.at(-1),index=compact&&route.key==='index',detail=compact&&trail.length>(settingsParent(page,sections)?3:2);
 useLayoutEffect(()=>{
  const node=root.current,win=node?.ownerDocument?.defaultView;
  if(!win)return;
  const announce=()=>node.dispatchEvent(new win.Event(nativeSettingsEvent,{bubbles:true}));
  announce();return announce;
 },[]);
 useSettingsViewport(root,compact);
 const drafts=useSettingsDrafts({ownerRef:root,scope:JSON.stringify([state.client?.hostInstanceId,session?.id,!!state.view?.settingsCanvas])});
 const navigation=useSettingsHistory({compact,trail,view:state.view||{},act,close,body,heading,navigationRef,confirmClose:drafts.confirmClose,hasUnsaved:drafts.hasUnsaved});
 const navigate=(page,reset=false)=>{
  setQuery('');
  navigation.rememberScroll();
  const destination=settingsBaseNavigation(page,sections);
  // Returning to a retained unfinished connection should reveal its work, not
  // silently put the list in front of it. Explicit Back still owns list entry.
  if(['ai-connections','overview'].includes(page)&&drafts.hasUnsaved()&&state.view?.aiConnectionEditor?.step!=='list')delete destination.aiConnectionEditor;
  const patch={...destination,...(reset?{settingsRootVisit:crypto.randomUUID()}:{})};
  return act('view.update',{patch:mergeSettingsNavigation(state.view||{},patch)},{settingsNavigation:patch});
 };
 // A root visit is the person's act. A marker the view already carried when
 // Settings mounted (a reload, or Settings opened again) is not a new visit:
 // it must not close a section its page has just opened, such as the details
 // of a failed update.
 const rootVisit=useRef(state.view?.settingsRootVisit);
 useLayoutEffect(()=>{if(rootVisit.current===state.view?.settingsRootVisit)return;rootVisit.current=state.view?.settingsRootVisit;if(!state.view?.settingsRootVisit)return;const owner=settingsScrollOwner(body.current);if(owner)owner.scrollTop=0;for(const item of root.current?.querySelectorAll('.a-settings-page-content:not([hidden]) details[open]')||[])item.open=false;},[state.view?.settingsRootVisit]);
 useEffect(()=>{
  // A committed Review can already have focused a visible dirty editor in its
  // layout effect. Page orientation must not replace that deliberate target.
  if(!drafts.takeReviewFocus(navigation.preserveReviewScroll)){
   heading.current?.focus({preventScroll:true});
   if(!compact&&body.current)body.current.scrollTop=0;
  }
 },[page,route.key,compact,state.view?.settingsRootVisit]);
 const help=!offline&&(headerTarget||!state.view?.settingsCanvas)&&<AssistedSettingsButton state={state} dispatch={dispatch||act} disabled={!(state.setup?.providers||[]).some(p=>p.enabled!==false&&p.config?.chat_enabled!==false&&!p.authenticationRequired&&(p.config?.default_model||p.config?.model))} onBeforeStart={drafts.confirmClose} compact={compact} setupRequest={setupRequest} onSetupError={onSetupError}/>;
 const props={state,session,act,navigate};
 // Keep visited editors mounted while the dialog is open. Private fields stay
 // in component memory, never in shared view state, when changing sections.
 const editors=useRef(new Map());
 const family=page=>['ai-connections','overview'].includes(page)?'ai-connections':page==='appearance'?'appearance':['smart-tools','tool-connections'].includes(page)?'smart-tools':['app-bundles','add-bundles','loaded-modules','share-bundle','registries'].includes(page)?'bundles':['notifications','diagnostics','history','permissions','automation','repair','reset'].includes(page)?'maintenance':page;
 // A page that is no longer offered must not stay mounted as a retained editor.
 if(!showRemoteSignIn)editors.current.delete('remote-sign-in');
 const active=family(page);if(!index)editors.current.set(active,page);
 function renderPage(page){
 const localGroup=sections.find(section=>section.pages.some(([id])=>id===page))?.id;
 if(offline){
  const offlineGroup=page==='companion'?'companion':page==='notifications'?'notifications':localGroup;
  return <><NativeSettingsContent native={native} group={offlineGroup} offline onOpenCompanion={showCompanionTab?()=>navigate('companion'):null}/><OfflineSettingsNotice native={native} group={localGroup}/></>;
 }
 let content;
 if(['overview','ai-connections','providers','routing','registries'].includes(page))content=<ConfigurationBoundary state={state} act={dispatch||act}>{config=>['overview','ai-connections'].includes(page)?<AIConnections {...config} navigate={navigate} onReturnToChat={navigation.dismiss}/>:page==='providers'?<ProviderSettings {...config} navigate={navigate}/>:page==='routing'?<RoutingSettings {...config}/>:<RegistrySettings {...config}/>}</ConfigurationBoundary>;
 else if(page==='storage')content=active==='storage'?<StorageSettings state={state} act={dispatch||act} onPrivacy={()=>navigate('privacy')} navigate={navigate}/>:null;
 else if(page==='testing')content=<TestingSettings act={dispatch||act} navigate={navigate}/>;
 else if(page==='access-approvals')content=<AccessMode globalOnly act={dispatch||act}/>;
 else if(page==='privacy')content=<PrivacySettings state={state} navigate={navigate}/>;
 else if(page==='chat-input')content=<>{chatHelpersSupported!==false&&<ChatHelpersSettings state={state} act={dispatch||act}/>}<ComposerReturnSettings/><ReadingSettings/><DeveloperModeSettings/></>;
 else if(page==='model-capacity')content=<ModelCapacitySettings act={dispatch||act} navigate={navigate}/>;
 else if(page==='external-agents')content=<ExternalAgentSettings act={dispatch||act} navigate={navigate}/>;
 else if(page==='linked-instances')content=<LinkedInstancesSettings active={active===page&&!index} key={JSON.stringify([state.client?.hostInstanceId,state.client?.historyScope])}/>;
 else if(page==='advanced')content=<AdvancedSettings {...props} sections={sections} navigate={navigate}/>;
 else if(page==='appearance')content=<ShellSlot name="settings.appearance">{appearance}</ShellSlot>;
 else if(page==='instance-branding')content=<InstanceBrandingSettings {...props} act={dispatch||act} instanceAccent={instanceAccent}/>;
 else if(page.startsWith('shell:'))content=<ShellSlot name="settings.section" instanceId={page.slice(6)}/>;
 else if(page==='workspaces')content=<WorkspaceSettings {...props} dispatch={dispatch||act}/>;
 else if(page==='workspace-starters')content=<StarterSettings {...props} dispatch={dispatch||act}/>;
 else if(page==='voice')content=<><p className="a-everyday-intro">Choose how your conversations sound.</p><VoiceSettings {...props}/></>;
 else if(page==='defaults')content=<BundleDefaults {...props}/>;
 else if(['app-bundles','add-bundles'].includes(page))content=<BundleSettings {...props}/>;
 else if(['smart-tools','tool-connections'].includes(page))content=<SmartToolsSettings {...props} simple={page==='smart-tools'} navigateSettings={navigate}/>;
 else if(page==='updates')content=<UpdateSettings {...props} native={native.available?native:null} nativeSettings={native.available&&native.state?.connectedHost?.isLocal===true}/>;
 else if(page==='ready-conversations')content=state.runtime?.retention?<WorkerRetentionSettings {...props}/>:<p>This host does not expose conversation readiness settings.</p>;
 else if(page==='install-app')content=nativeWindow?null:<InstallAppSettings/>;
 else if(page==='remote-sign-in')content=showRemoteSignIn?<RemoteSignInSettings/>:null;
 else if(page==='computers'||page==='desktop')content=<><ComputersSettings {...props} integrated={native.available}/><details><summary>Advanced connections</summary><button className="a-link" type="button" data-settings-destination="linked-instances" onClick={()=>navigate('linked-instances')}>Connections between Amplifiers</button></details></>;
 else if(page==='repair')content=<>{native.available&&native.state?.localService?.canRepair&&<section className="a-native-settings-block" aria-label="Repair this installation"><h4>Repair this installation</h4><p>Reinstall the Amplifier service files on {native.state.deviceName} if updates or startup aren&rsquo;t working. Repair keeps your chats and settings.</p><div className="a-native-setting-controls"><button type="button" className="a-soft" disabled={!!native.pending} onClick={()=>native.perform('repair')}>{native.pending==='repair'?'Working\u2026':'Open repair\u2026'}</button></div></section>}<MaintenanceSettings {...props}/></>;
 else if(page==='companion')content=native.available?<NativeSettingsContent native={native} group="companion"/>:null;
 else content=<MaintenanceSettings {...props}/>;
 const nativePage={general:'chat-input',computers:'computers',appearance:'notifications',privacy:'privacy'}[localGroup];
 const nativeGroup=localGroup==='appearance'?'notifications':localGroup;
 return <>{native.available&&page===nativePage&&<NativeSettingsContent native={native} group={nativeGroup} onOpenCompanion={showCompanionTab?()=>navigate('companion'):null}/>} {content}</>;
 }
 return <SettingsDraftProvider value={drafts.context}><div ref={root} onScroll={navigation.rememberScroll} className="a-settings-experience a-settings-everyday" data-part="settings-experience" data-settings-page={page} data-settings-group={index?'':section.id} data-compact={compact} data-settings-index={index} data-settings-detail={detail} data-settings-route={route.key}>
  <header className="a-settings-mobile-head">
   {index?<span/>:<button type="button" className="a-link" data-action="view.update" aria-label={'Back to '+(trail.at(-2)?.title||'Settings')} onClick={navigation.back}><ArrowLeft/><span>{trail.length>2?'Back':'Settings'}</span></button>}
   <h3 ref={compact?heading:undefined} tabIndex={-1}>{route.title}</h3>
   <div className="a-settings-header-actions">{compact&&help}{!offline&&<button type="button" className="a-icon" data-action="view.update" aria-label="Close settings" onClick={navigation.dismiss}><X/></button>}</div>
  </header>
  <nav className="a-settings-sidebar" aria-label="Settings sections">
   <div className="a-settings-search"><label htmlFor={searchId}>Find a setting</label><input ref={search} id={searchId} type="search" value={query} autoComplete="off" placeholder="Search settings" onChange={event=>setQuery(event.target.value)} onKeyDown={event=>{if(event.key==='Escape'&&query){event.preventDefault();event.stopPropagation();setQuery('')}}}/>
    {query&&<button type="button" className="a-link" onClick={()=>{setQuery('');search.current?.focus()}}>Clear search</button>}
   </div>
   {query.trim()?<><p className="a-caption" role="status">{results.length?`${results.length} ${results.length===1?'setting':'settings'} found`:'No matching settings. Try another word.'}</p>{results.map(row=><button key={row.page} type="button" className="a-settings-search-result" data-action="view.update" onClick={()=>navigate(row.page,true)}><span>{row.title}<small>{[row.section,row.category!==row.section?row.category:null,row.group,row.match].filter(Boolean).join(' · ')}</small></span></button>)}</>:sections.map(item=>{const Icon=icons[item.id]||Layers;return <button key={item.id} type="button" data-action="view.update" data-settings-section={item.id} aria-current={item.id===section.id?'page':undefined} onClick={()=>navigate(item.pages[0][0],true)}><Icon aria-hidden="true"/><span>{item.title}</span><AttentionBadge count={settingsUnread(state,item)}/></button>})}
  </nav>
  <div ref={body} onScroll={navigation.rememberScroll} className="a-settings-content" role="region" aria-label="Settings content">
   <header className="a-settings-page-heading"><div><h3 ref={!compact?heading:undefined} tabIndex={-1}>{settingsTitle(page,sections)}</h3></div></header>
   {!offline&&<p className="a-settings-scope-note">{native.available&&page==='computers'?'Choose where to work and what Amplifier can access.':settingsScope(page)}</p>}
   {native.available&&<NativeSettingsFeedback native={native}/>}
   {offline&&!native.available&&<p role="alert">Local settings are unavailable. Open Settings from the Amplifier app.</p>}
   {settingsSectionPages(section).length>1&&<>
    <nav className="a-settings-subnav" aria-label={section.title+' pages'}>{settingsSectionPages(section).map(([id,title])=><button key={id} type="button" data-action="view.update" data-settings-destination={id} aria-current={id===page||id===settingsParent(page,sections)||page==='overview'&&id==='ai-connections'?'page':undefined} onClick={()=>navigate(id)}>{title}</button>)}</nav>
    <label className="a-settings-section-picker">{section.title}<select aria-label="Settings page" value={settingsParent(page,sections)||(page==='overview'?'ai-connections':page)} onChange={event=>navigate(event.target.value)}>{settingsSectionPages(section).map(([id,title])=><option key={id} value={id}>{title}</option>)}</select></label>
   </>}
   {page!=='storage'&&settingsParent(page,sections)&&<button type="button" className="a-link a-settings-breadcrumb" data-action="view.update" onClick={()=>navigate(settingsParent(page,sections))}><ArrowLeft/>Back to {settingsTitle(settingsParent(page,sections),sections)}</button>}
   {!offline&&page!=='updates'&&<AttentionReview state={state} act={act} page={page}/>}
   {!offline&&page==='ai-connections'&&<SetupJourney state={state} act={act} dispatch={dispatch||act} onBeforeStart={drafts.confirmClose} setupRequest={setupRequest} onSetupError={onSetupError}/>}
   {drafts.count>0&&<p className="a-alert" role="status">You have unsaved settings changes. They are kept while Settings stays open.</p>}
   {state.management?.error&&page!=='add-bundles'&&page!=='updates'&&<div className="a-alert" role="alert">{state.management.error}</div>}
   <>{[...editors.current].map(([key,editorPage])=><SettingsPageContext.Provider key={key} value={editorPage}><SettingsLayoutContext.Provider value={{compact,active:key===active&&!index,footer}}><div className="a-settings-page-content" hidden={key!==active}>{renderPage(editorPage)}</div></SettingsLayoutContext.Provider></SettingsPageContext.Provider>)}</>
  </div>
  {!compact&&headerTarget&&createPortal(help,headerTarget)}
  <div ref={setFooter} className="a-settings-mobile-actions"/>
  {drafts.dialog&&createPortal(drafts.dialog,document.getElementById('amp-one')||document.body)}
 </div></SettingsDraftProvider>;
}
