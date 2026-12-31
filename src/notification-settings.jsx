import React,{useRef,useState,useEffect} from 'react';
import {SettingsActions} from './settings-layout';
import {ResultNotice} from './settings-ui';
import {useSettingsDraft} from './settings-drafts';
import {settingsBaseNavigation} from './settings-mobile';
import {readManagementResult} from './management-result';
const browserPermission=()=>typeof window==='undefined'||!window.Notification?'unsupported':window.Notification.permission;
function useNotificationPermission(){
 const [permission,setPermission]=useState(browserPermission);
 useEffect(()=>{
  let active=true,status;
  const refresh=()=>{if(active)setPermission(browserPermission())};
  window.addEventListener('amplifier:notification-permission',refresh);window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
  navigator.permissions?.query({name:'notifications'}).then(value=>{if(!active)return;status=value;status.addEventListener('change',refresh);refresh()}).catch(()=>{});
  return()=>{active=false;status?.removeEventListener('change',refresh);window.removeEventListener('amplifier:notification-permission',refresh);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh)};
 },[]);
 return permission;
}
const TEST_CHANNELS=[['ntfy','ntfy'],['telegram','Telegram']];
const TEST_STATUS={sent:['ready','Sent'],failed:['error','Failed'],skipped:['neutral','Not sent']};
const UNCONFIRMED='The test result is not confirmed. Check your phone before sending another test.';
const SAVE_UNCONFIRMED='This save is not confirmed. It may still finish. Your entries are kept. Check your notification settings before saving again.';
const timeZones=Intl.supportedValuesOf?.('timeZone')||[];

// One explicit send. Its outcome is read from the accepted command's own result,
// after that command settles (or after the host's delivery timeout has passed).
function TestDelivery({state,act,unsaved,readResult}){
 const [channel,setChannel]=useState('all'),[pending,setPending]=useState(null),[sending,setSending]=useState(false),[result,setResult]=useState(null),[error,setError]=useState('');
 const busy=useRef(false),alive=useRef(true),reading=useRef(null);
 const operation=state.actionStatus?.['notifications.test'];
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
 const settle=(message,value=null)=>{if(!alive.current)return;busy.current=false;setSending(false);setPending(null);setError(message);setResult(value)};
 const finish=async id=>{
  if(reading.current===id)return;reading.current=id;
  try{
   const outcome=await readResult(id,{limit:3});
   if(outcome?.phase==='error')settle(outcome.error||'Could not send the test notification.');
   else if(outcome?.result?.channels)settle('',outcome.result);
   else settle(UNCONFIRMED);
  }catch{settle(UNCONFIRMED)}
 };
 useEffect(()=>{if(pending&&operation?.commandId===pending&&['ready','error'].includes(operation.phase))finish(pending)},[pending,operation?.commandId,operation?.phase]);
 useEffect(()=>{if(!pending)return;const timer=setTimeout(()=>finish(pending),20000);return()=>clearTimeout(timer)},[pending]);
 const send=async()=>{
  if(busy.current)return;busy.current=true;setSending(true);setError('');setResult(null);
  try{
   // Only an explicit refusal proves that nothing was sent.
   const receipt=await act('notifications.test',{channel},{propagateError:true});
   if(receipt?.accepted===false)settle(receipt.error||'Could not send the test notification.');
   else if(!receipt?.accepted||!receipt.operationId)settle(UNCONFIRMED);
   else if(alive.current)setPending(receipt.operationId);
  }catch(e){settle(e.accepted===false?e.message:UNCONFIRMED)}
 };
 return <section className="a-notification-card a-notification-fields" aria-labelledby="notify-test-title"><div><h4 id="notify-test-title">Test delivery</h4>
  <p className="a-caption">Sends a short message to your phone using your saved settings, even during quiet hours.{unsaved&&' Save your changes first to include them.'}</p>
  <label htmlFor="notify-test-channel">Send to</label>
  <div className="a-topic-entry"><select id="notify-test-channel" value={channel} disabled={sending} data-action="notifications.test" onChange={e=>setChannel(e.target.value)}><option value="all">Every channel that is turned on</option>{TEST_CHANNELS.map(([value,label])=><option value={value} key={value}>{label}</option>)}</select>
  <button type="button" className="a-soft" data-action="notifications.test" disabled={sending} aria-busy={sending||undefined} onClick={send}>{sending?'Sending\u2026':'Send test notification'}</button></div>
  {error&&<ResultNotice phase="error" message={error}/>}
  {result&&<div data-part="notification-test-result">{result.quietHoursActive&&<p className="a-caption" role="status">Quiet hours are active, so automatic phone notifications are paused now.</p>}
   {TEST_CHANNELS.map(([name,label])=>{const row=result.channels[name];if(!row)return null;const [phase,word]=TEST_STATUS[row.status]||['neutral','Unknown'];return <ResultNotice key={name} phase={phase} message={label+': '+word} detail={row.detail}/>})}
  </div>}
 </div></section>;
}

const PRIVATE_EMPTY={topic:'',token:'',telegramBotToken:'',telegramChatId:''};
const SCHEDULE_DEFAULTS={quietHoursStart:'22:00',quietHoursEnd:'07:00',quietHoursTimezone:''};

export function NotificationSettings({state,act,readResult=readManagementResult}){
 const permission=useNotificationPermission();
 const notify=state.notificationSettings||{},draft=state.view?.maintenanceDraft||{};
 // Credentials and unsaved schedule edits stay in this component until saved.
 const [localPatch,setLocalPatch]=useState({}),[secrets,setSecrets]=useState(PRIVATE_EMPTY),[schedule,setSchedule]=useState({}),[pending,setPending]=useState(null),[error,setError]=useState(''),[notice,setNotice]=useState('');
 // saving holds true until the receipt arrives, then that accepted save.
 const edits=useRef({}),saving=useRef(false),topicInput=useRef(null),latestDraft=useRef(draft);
 latestDraft.current=draft;
 const {topic,token,telegramBotToken,telegramChatId}=secrets;
 const set=patch=>{act('view.update',{patch:{maintenanceDraft:{...draft,...patch}}})};
 const touch=key=>{edits.current[key]=(edits.current[key]||0)+1};
 const changeSecret=(key,value)=>{touch(key);setSecrets(old=>({...old,[key]:value}))};
 const changeSchedule=(key,value)=>{touch(key);setSchedule(old=>({...old,[key]:value}))};
 const enabled=draft.notifyEnabled??localPatch.enabled??notify.enabled??false,server=draft.notifyServer??notify.server??'https://ntfy.sh';
 const connectionDirty=!!topic||!!token||server!==(notify.server||'https://ntfy.sh')||enabled!==(notify.enabled??false);
 const telegramEnabled=draft.notifyTelegramEnabled??localPatch.telegramEnabled??notify.telegramEnabled??false;
 const telegramSaved=!!(notify.telegramBotTokenConfigured&&notify.telegramChatIdConfigured);
 const telegramDirty=!!telegramBotToken||!!telegramChatId||telegramEnabled!==(notify.telegramEnabled??false);
 const telegramIncomplete=telegramEnabled&&(!telegramBotToken.trim()&&!notify.telegramBotTokenConfigured||!telegramChatId.trim()&&!notify.telegramChatIdConfigured);
 const quietEnabled=localPatch.quietHoursEnabled??notify.quietHoursEnabled??false;
 const savedSchedule=key=>notify[key]??SCHEDULE_DEFAULTS[key];
 const scheduled=key=>schedule[key]??savedSchedule(key);
 const scheduleDirty=Object.keys(schedule).some(key=>schedule[key]!==savedSchedule(key));
 const unsaved=connectionDirty||telegramDirty||scheduleDirty;
 const busy=!!pending||!!saving.current;
 useSettingsDraft('notifications',{label:'Phone notification connection',dirty:unsaved||busy,
  review:()=>act('view.update',{patch:settingsBaseNavigation('notifications')}),
  reviewTarget:()=>connectionDirty?topicInput.current:document.getElementById(telegramDirty?'notify-telegram-token':'notify-quiet-start'),
  discard:()=>{if(saving.current||pending)return false;Object.keys({...PRIVATE_EMPTY,...SCHEDULE_DEFAULTS}).forEach(touch);setSecrets(PRIVATE_EMPTY);setSchedule({});setError('');setNotice('');set({notifyServer:undefined,notifyEnabled:undefined,notifyTelegramEnabled:undefined})}});
 const operation=state.actionStatus?.['notifications.save'];
 const settleSave=(sent,phase,message)=>{
  if(saving.current!==sent)return;
  saving.current=false;setPending(null);setLocalPatch({});
  if(phase==='error'){setError(message||'Could not save. Your entries are kept.');return}
  if(phase!=='ready'){setError(SAVE_UNCONFIRMED);return}
  // Clear only what this save sent and the person has not edited since.
  const kept=sent.fields.filter(key=>edits.current[key]===sent.version[key]);
  setSecrets(old=>({...old,...Object.fromEntries(kept.filter(key=>key in PRIVATE_EMPTY).map(key=>[key,'']))}));
  setSchedule(old=>Object.fromEntries(Object.entries(old).filter(([key])=>!kept.includes(key))));
  const current=latestDraft.current,done=Object.keys(sent.submitted).filter(key=>current[key]===sent.submitted[key]);
  if(done.length)act('view.update',{patch:{maintenanceDraft:{...current,...Object.fromEntries(done.map(key=>[key,undefined]))}}});
  setNotice('Notification preferences saved.');
 };
 useEffect(()=>{
  if(!pending||operation?.commandId!==pending.id||['queued','working'].includes(operation.phase))return;
  settleSave(pending,operation.phase,operation.error);
 },[operation?.commandId,operation?.phase,pending]);
 // Another tab or agent can take this status slot, and a stream can miss an
 // update. Then read the accepted command's own result. Never save again.
 const superseded=!!pending&&!!operation?.commandId&&![pending.id,pending.previous].includes(operation.commandId);
 useEffect(()=>{
  if(!pending)return;
  let active=true,timer,deadline;const controller=new AbortController();
  // A missing or failed read can be repeated safely until the deadline.
  const read=async()=>{
   const result=await readResult(pending.id,{signal:controller.signal}).catch(()=>null);
   if(!active)return;
   if(result)settleSave(pending,result.phase,result.error);
   else timer=setTimeout(read,500);
  };
  const reconcile=()=>{deadline=setTimeout(()=>{controller.abort();settleSave(pending)},10000);void read()};
  if(superseded)reconcile();else timer=setTimeout(reconcile,15000);
  return()=>{active=false;clearTimeout(timer);clearTimeout(deadline);controller.abort()};
 },[pending,superseded]);
 const save=async(patch,{fields=[],optimistic={},submitted={}}={})=>{if(saving.current)return;saving.current=true;setLocalPatch(optimistic);setError('');setNotice('');const version={...edits.current},previous=operation?.commandId;try{const result=await act('notifications.save',{patch});if(!result?.accepted||!result.operationId)throw Error(result?.error||'Could not save. Please retry.');const sent={id:result.operationId,previous,version,fields,submitted};saving.current=sent;setPending(sent)}catch(e){saving.current=false;setLocalPatch({});setError(e.message)}};
 const toggle=patch=>save(patch,{optimistic:patch});
 const saveConnection=()=>save({server,enabled,...(topic?{topic}:{}),...(token?{token}:{})},{fields:['topic','token'],submitted:{notifyServer:server,notifyEnabled:enabled}});
 const saveTelegram=()=>{const bot=telegramBotToken.trim(),chat=telegramChatId.trim();save({telegramEnabled,...(bot?{telegramBotToken:bot}:{}),...(chat?{telegramChatId:chat}:{})},{fields:['telegramBotToken','telegramChatId'],submitted:{notifyTelegramEnabled:telegramEnabled}})};
 const saveSchedule=()=>save(Object.fromEntries(Object.keys(SCHEDULE_DEFAULTS).map(key=>[key,scheduled(key).trim()])),{fields:Object.keys(SCHEDULE_DEFAULTS)});
 const secretInput=(key,id,placeholder)=><input id={id} type="password" autoComplete="off" data-private="true" data-action="notifications.save" value={secrets[key]} placeholder={placeholder} onChange={e=>changeSecret(key,e.target.value)}/>;
 return <div className="a-notification-settings"><p className="a-everyday-intro">Know when your response is ready or a decision needs you.</p>
 <section className="a-notification-card"><label className="a-everyday-toggle"><span><strong id="notify-desktop-label">On this device</strong><small id="notify-desktop-help">Show a browser notification when a response is ready.</small></span><input id="notify-desktop" aria-labelledby="notify-desktop-label" aria-describedby="notify-desktop-help notify-permission notify-browser-help" type="checkbox" checked={localPatch.desktop??notify.desktop??true} disabled={busy} data-action="notifications.save" onChange={e=>toggle({desktop:e.target.checked})}/></label><p id="notify-permission" className="a-caption" role="status">{permission==='denied'?'Browser notifications are blocked. Allow notifications for this site in your browser’s site settings, then return here. Your saved preference is unchanged.':permission==='unsupported'?'This browser does not support notifications. Responses remain available in Ready for you and their chats.':permission==='granted'?'This browser has permission to show notifications.':'Your browser also needs permission.'}</p>{permission==='default'&&<button className="a-link" data-action="notification.request" onClick={()=>act('notification.request')}>Allow browser notifications</button>}<p id="notify-browser-help" className="a-caption">Browser notifications need an open, connected app. Mobile browsers may pause it in the background; this is not background push delivery.</p>
 <label className="a-everyday-toggle"><span><strong id="notify-needs-input-label">Questions &amp; approvals</strong><small id="notify-needs-input-help">Requires device notifications above. Opens the chat; never answers or approves.</small></span><input id="notify-needs-input" aria-labelledby="notify-needs-input-label" aria-describedby="notify-needs-input-help notify-permission" type="checkbox" checked={localPatch.needsInput??notify.needsInput??false} disabled={busy} data-action="notifications.save" onChange={e=>toggle({needsInput:e.target.checked})}/></label></section>
 <section className="a-notification-card"><label className="a-everyday-toggle"><span><strong id="notify-completion-badge-label">Response badge</strong><small id="notify-completion-badge-help">Count finished responses in the app badge. Responses stay in Ready for you and their chats.</small></span><input id="notify-completion-badge" aria-labelledby="notify-completion-badge-label" aria-describedby="notify-completion-badge-help" type="checkbox" checked={localPatch.completionBadge??notify.completionBadge??false} disabled={busy} data-action="notifications.save" onChange={e=>toggle({completionBadge:e.target.checked})}/></label></section>
 <section className="a-notification-card"><label className="a-everyday-toggle"><span><strong id="notify-preview-label">Include a response preview</strong><small id="notify-preview-help">Include response content in browser and phone notifications. When off, only a ready notice is shown.</small></span><input id="notify-preview" aria-labelledby="notify-preview-label" aria-describedby="notify-preview-help" type="checkbox" data-action="notifications.save" checked={localPatch.preview??notify.preview??false} disabled={busy} onChange={e=>toggle({preview:e.target.checked})}/></label></section>
 <section className="a-notification-card"><label className="a-everyday-toggle"><span><strong>On another device</strong><small>{notify.enabled&&notify.topicConfigured?'Connected through ntfy.':'Get notifications on your phone with ntfy.'}</small></span><input type="checkbox" data-action="view.update" checked={enabled} disabled={busy} onChange={e=>{if(notify.topicConfigured){set({notifyEnabled:undefined});toggle({enabled:e.target.checked})}else set({notifyEnabled:e.target.checked})}}/></label>
 <details className="a-everyday-disclosure" open={enabled||undefined}><summary>{notify.topicConfigured?'Manage phone notifications':'Set up phone notifications'}</summary><div className="a-notification-steps">
 <div><h4>1. Choose a topic</h4><p>A topic is the name of your notification channel. Create a name here, or enter a topic you already use in ntfy.</p><label htmlFor="notify-topic">Topic name {notify.topicConfigured&&'(saved)'}</label><div className="a-topic-entry"><input ref={topicInput} id="notify-topic" type="password" autoComplete="off" aria-describedby="notify-topic-help" placeholder={notify.topicConfigured?'Leave blank to keep your saved topic':'Your topic name'} value={topic} data-private="true" data-action="notifications.save" onChange={e=>changeSecret('topic',e.target.value)}/><button className="a-soft" onClick={()=>changeSecret('topic','amplifier-'+crypto.randomUUID().replaceAll('-','').slice(0,20))}>Create a name</button></div>{topic&&<button className="a-link" onClick={async()=>{try{await navigator.clipboard.writeText(topic);setNotice('Topic copied. Subscribe to it in ntfy.')}catch{topicInput.current?.select();setNotice('Select and copy the topic, then subscribe to it in ntfy.')}}}>Copy topic name</button>}<p id="notify-topic-help" className="a-caption">Use an unguessable name or a protected topic. Anyone with access to the topic can read its notifications.</p></div>
 <div><h4>2. Subscribe on your phone</h4><p><a href="https://ntfy.sh" target="_blank" rel="noreferrer">Get the ntfy app</a>, then subscribe using the same topic name and notification server. Return here to save the phone connection.</p></div>
 <details className="a-everyday-disclosure"><summary>Server & account</summary><div><label htmlFor="notify-server">Notification server</label><input id="notify-server" type="url" data-action="view.update" value={server} onChange={e=>set({notifyServer:e.target.value})}/><p className="a-caption">Use the same server in the ntfy app. The default is ntfy.sh.</p><label htmlFor="notify-token">Access token (optional){notify.tokenConfigured?' · saved':''}</label><input id="notify-token" type="password" autoComplete="off" data-private="true" data-action="notifications.save" value={token} placeholder={notify.tokenConfigured?'Leave blank to keep saved token':''} onChange={e=>changeSecret('token',e.target.value)}/><p className="a-caption">For protected topics, create a token in your ntfy account. It stays private on this host.</p></div></details>
 </div></details></section>
 {connectionDirty&&<SettingsActions><button className="a-primary" disabled={!!pending||(enabled&&!topic&&!notify.topicConfigured)} data-action="notifications.save" onClick={saveConnection}>{pending?'Saving\u2026':'Save phone connection'}</button></SettingsActions>}
 <section className="a-notification-card"><label className="a-everyday-toggle"><span><strong id="notify-telegram-label">Telegram</strong><small id="notify-telegram-help">{notify.telegramEnabled&&telegramSaved?'Connected. ':''}Get a message from your own Telegram bot when a response is ready. Outbound only.</small></span><input id="notify-telegram" aria-labelledby="notify-telegram-label" aria-describedby="notify-telegram-help" type="checkbox" data-action={telegramSaved?'notifications.save':'view.update'} checked={telegramEnabled} disabled={busy} onChange={e=>{if(telegramSaved){set({notifyTelegramEnabled:undefined});toggle({telegramEnabled:e.target.checked})}else set({notifyTelegramEnabled:e.target.checked})}}/></label>
 <details className="a-everyday-disclosure" open={telegramEnabled||undefined}><summary>{telegramSaved?'Manage Telegram':'Set up Telegram'}</summary><div className="a-notification-fields">
 <p>Telegram is outbound only. Amplifier sends notifications to your chat; it does not read or act on anything sent to the bot.</p>
 <div><h4>1. Create a bot</h4><p>In Telegram, send <code>/newbot</code> to <a href="https://t.me/BotFather" target="_blank" rel="noreferrer">@BotFather</a> and copy the bot token.</p><label htmlFor="notify-telegram-token">Bot token {notify.telegramBotTokenConfigured&&'(saved)'}</label><div className="a-topic-entry">{secretInput('telegramBotToken','notify-telegram-token',notify.telegramBotTokenConfigured?'Leave blank to keep your saved token':'Token from @BotFather')}</div></div>
 <div><h4>2. Choose the chat</h4><p>Send your bot a message, then find your chat ID in the <a href="https://core.telegram.org/bots/api#getupdates" target="_blank" rel="noreferrer">bot’s updates</a>. For a channel, add the bot to it and use @channelname.</p><label htmlFor="notify-telegram-chat">Chat ID {notify.telegramChatIdConfigured&&'(saved)'}</label><div className="a-topic-entry">{secretInput('telegramChatId','notify-telegram-chat',notify.telegramChatIdConfigured?'Leave blank to keep your saved chat ID':'Number or @channelname')}</div></div>
 <p className="a-caption">The token and chat ID stay private on the computer running Amplifier and are never shown again.</p>
 </div></details></section>
 {telegramDirty&&<SettingsActions><button className="a-primary" disabled={!!pending||telegramIncomplete} data-action="notifications.save" onClick={saveTelegram}>{pending?'Saving\u2026':'Save Telegram connection'}</button></SettingsActions>}
 <section className="a-notification-card"><label className="a-everyday-toggle"><span><strong id="notify-quiet-label">Quiet hours</strong><small id="notify-quiet-help">Pause ntfy and Telegram notifications on a daily schedule. Browser notifications are not affected.</small></span><input id="notify-quiet" aria-labelledby="notify-quiet-label" aria-describedby="notify-quiet-help" type="checkbox" data-action="notifications.save" checked={quietEnabled} disabled={busy} onChange={e=>toggle({quietHoursEnabled:e.target.checked})}/></label>
 <details className="a-everyday-disclosure" open={quietEnabled||undefined}><summary>Schedule</summary><div className="a-notification-fields"><div>
 <label htmlFor="notify-quiet-start">Start</label><input id="notify-quiet-start" type="time" required data-action="notifications.save" value={scheduled('quietHoursStart')} onChange={e=>changeSchedule('quietHoursStart',e.target.value)}/>
 <label htmlFor="notify-quiet-end">End</label><input id="notify-quiet-end" type="time" required data-action="notifications.save" value={scheduled('quietHoursEnd')} onChange={e=>changeSchedule('quietHoursEnd',e.target.value)}/>
 <label htmlFor="notify-quiet-zone">Time zone (optional)</label><input id="notify-quiet-zone" type="text" list="notify-time-zones" autoComplete="off" aria-describedby="notify-quiet-zone-help" data-action="notifications.save" value={scheduled('quietHoursTimezone')} placeholder="America/Los_Angeles" onChange={e=>changeSchedule('quietHoursTimezone',e.target.value)}/><datalist id="notify-time-zones">{timeZones.map(zone=><option value={zone} key={zone}/>)}</datalist>
 <p id="notify-quiet-zone-help" className="a-caption">Leave blank to use the local time of the computer running Amplifier.</p></div></div></details></section>
 {scheduleDirty&&<SettingsActions><button className="a-primary" disabled={!!pending||!scheduled('quietHoursStart')||!scheduled('quietHoursEnd')} data-action="notifications.save" onClick={saveSchedule}>{pending?'Saving\u2026':'Save quiet hours'}</button></SettingsActions>}
 {error&&<ResultNotice phase="error" message={error}/>}<ResultNotice phase="ready" message={notice}/>
 <TestDelivery state={state} act={act} unsaved={unsaved} readResult={readResult}/>
 </div>;
}
