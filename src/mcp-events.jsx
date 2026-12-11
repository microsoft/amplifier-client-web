import React,{useEffect,useRef,useState} from 'react';
import {authenticationBoundary,onAuthenticationChange} from './api';
import {eventControlOperation,eventControlRejected} from './mcp-event-control.js';
import './mcp-input.css';

// Event payloads are display data, never instructions or actions. Subscriptions
// live on the host; mounting this UI neither starts nor reconnects one.
export function McpEvents({server,sessionId,catalog,subscriptions=[],act}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [selected,setSelected]=useState(''),[mode,setMode]=useState('poll'),[argumentsText,setArgumentsText]=useState('{}');
 const [notifications,setNotifications]=useState({toolsListChanged:true,resourcesListChanged:false,promptsListChanged:false,eventsListChanged:false}),[resources,setResources]=useState('');
 const [locked,setLocked]=useState(false),[authChanged,setAuthChanged]=useState(false),flight=useRef(false),live=useRef(true);
 const [submitted,setSubmitted]=useState(null);
 useEffect(()=>{live.current=true;const off=onAuthenticationChange(()=>{setArgumentsText('{}');setResources('');setSubmitted(null);setAuthChanged(true);setLocked(true);setNotice('The account changed. Reopen this connection before starting an observation.');});return()=>{live.current=false;off()}},[]);
 const event=(catalog?.events||[]).find(event=>event.name===selected);
 const modes=(event?.delivery||[]).filter(mode=>['poll','push'].includes(mode));
 const rows=Array.isArray(subscriptions)?subscriptions:Object.values(subscriptions||{});
 const observed=submitted&&rows.find(row=>(row.commandId||row.id)===submitted.commandId&&row.serverId===server.id&&row.sessionId===sessionId);
 const run=async(action,args,starts=false)=>{
  if(flight.current||authChanged||starts&&(locked||!sessionId))return;
  flight.current=true;setBusy(true);setError('');setNotice('');
  const generation=authenticationBoundary().generation;
  const commandId=starts?crypto.randomUUID():undefined;
  if(starts)setSubmitted({commandId});
  try{
   const result=await act(action,{id:server.id,...args},{propagateError:true,...(starts?{id:commandId}:{})});
   if(!live.current||generation!==authenticationBoundary().generation)return;
   if(result?.accepted!==true)throw Object.assign(Error('The request could not be confirmed. Observe the subscription list before trying again.'),{unconfirmed:true});
   if(starts){setLocked(true);setNotice('Subscription requested. Its status will appear below; receiving events does not run tools.');}
  }catch(caught){if(live.current&&generation===authenticationBoundary().generation){if(starts&&(caught.unconfirmed||caught.accepted!==false))setLocked(true);else if(starts)setSubmitted(null);setError(caught.message);}}
  finally{flight.current=false;if(live.current)setBusy(false);}
 };
 const subscribe=()=>{
  if(!event||!modes.includes(mode))return;
  let args;try{args=JSON.parse(argumentsText);if(!args||typeof args!=='object'||Array.isArray(args))throw Error();}catch{setError('Enter an object for the event filters, such as {}.');return;}
  run('smartTools.eventsSubscribe',{name:event.name,arguments:args,mode,sessionId},true);
 };
 const listen=()=>{
  const resourceSubscriptions=resources.split('\n').map(value=>value.trim()).filter(Boolean);
  if(!Object.values(notifications).some(Boolean)&&!resourceSubscriptions.length){setError('Choose at least one change to watch.');return;}
  run('smartTools.subscribe',{sessionId,notifications:{...notifications,...(resourceSubscriptions.length?{resourceSubscriptions}:{})}},true);
 };
 return <section className="a-mcp-events" aria-label="Connection events">
  <h4>Events</h4>
  <p>Watch changes from {server.name||server.id}. Events do not run tools or send messages automatically.</p>
  <button type="button" className="a-link" disabled={busy} onClick={()=>run('smartTools.eventsDiscover',{})}>{busy?'Reading events…':'Refresh available events'}</button>
  {catalog?.error&&<p role="alert">{catalog.error}</p>}
  {!!catalog?.events?.length&&<>
   <label>Event<select aria-label="Event" value={selected} disabled={busy||locked} onChange={change=>{
    const name=change.target.value,entry=catalog.events.find(item=>item.name===name);
    setSelected(name);setMode(entry?.delivery?.find(value=>['poll','push'].includes(value))||'');setArgumentsText('{}');setError('');
   }}><option value="">Choose an event</option>{catalog.events.map(entry=><option key={entry.name} value={entry.name}>{entry.title||entry.name}</option>)}</select></label>
   {event&&<><p>{event.description}</p>{!modes.length?<p role="status">This event only supports an unavailable delivery method{event.delivery?.includes('webhook')?' (webhook)':''}. Amplifier has no webhook receiver.</p>:<>
    <label>Delivery<select aria-label="Event delivery" value={mode} disabled={busy||locked} onChange={change=>setMode(change.target.value)}>{modes.map(value=><option key={value} value={value}>{value==='push'?'Live updates':'Periodic checks'}</option>)}</select></label>
    <details><summary>Event filters</summary><p>Only filters matching the provider’s schema are accepted. They stay local until you start the subscription.</p><pre>{JSON.stringify(event.inputSchema||{},null,2)}</pre><label data-private="true">Filters (JSON)<textarea aria-label="Event filters (JSON)" spellCheck={false} value={argumentsText} disabled={busy||locked} onChange={change=>setArgumentsText(change.target.value)}/></label></details>
    <button type="button" className="a-primary" disabled={busy||locked||!sessionId} onClick={subscribe}>Watch event</button>
   </>}</>}
  </>}
  {catalog?.nextCursor!=null&&<button type="button" className="a-link" disabled={busy} onClick={()=>run('smartTools.eventsDiscover',{cursor:catalog.nextCursor})}>More events</button>}
  <details><summary>Watch connection changes</summary>
   <p>Receive supported MCP catalogue or resource changes without starting a tool call.</p>
   {Object.entries({toolsListChanged:'Tool list',resourcesListChanged:'Resource list',promptsListChanged:'Prompt list',eventsListChanged:'Event list'}).map(([key,label])=><label key={key}><input type="checkbox" checked={notifications[key]} disabled={busy||locked} onChange={change=>setNotifications(current=>({...current,[key]:change.target.checked}))}/>{label}</label>)}
   <label>Resource URIs (one per line)<textarea aria-label="Resource URIs to watch" value={resources} disabled={busy||locked} onChange={change=>setResources(change.target.value)}/></label>
   <button type="button" className="a-soft" disabled={busy||locked||!sessionId} onClick={listen}>Watch changes</button>
  </details>
  {!sessionId&&<p>Select a conversation before starting an observation.</p>}
  {locked&&observed&&!authChanged&&<button type="button" className="a-link" disabled={busy} onClick={()=>{setLocked(false);setSubmitted(null);setSelected('');setNotice('');setError('')}}>Watch another event</button>}
  {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
 </section>;
}

export function McpSubscription({subscription,operations=[],act}){
 const row=subscription,[busy,setBusy]=useState(false),[error,setError]=useState(''),[pending,setPending]=useState(null);
 const live=useRef(true),flight=useRef(false),latest=useRef(row);
 const [invalidated,setInvalidated]=useState(false);
 const [scope]=useState(()=>({id:row.id,serverId:row.serverId,sessionId:row.sessionId,generation:authenticationBoundary().generation}));
 latest.current=row;
 const currentScope=()=>scope.id===latest.current.id&&scope.serverId===latest.current.serverId&&
  scope.sessionId===latest.current.sessionId&&scope.generation===authenticationBoundary().generation;
 const authorityChanged=invalidated||!currentScope();
 useEffect(()=>{live.current=true;const off=onAuthenticationChange(()=>setInvalidated(true));return()=>{live.current=false;off()}},[]);
 useEffect(()=>{if(authorityChanged)setInvalidated(true)},[authorityChanged]);
 const operation=authorityChanged?null:eventControlOperation(pending,row,operations);
 const rejected=eventControlRejected(operation);
 // Consume the exact no-effect receipt once, so pruning old operation history
 // cannot relock a rejected command. A later click gets a new pending identity.
 useEffect(()=>{
  if(!rejected)return;
  setPending(current=>current===pending?null:current);
  setError(operation.error||'The observation changed before this request was sent. Check its current status and try again.');
 },[rejected,pending,operation?.error]);
 const closed=pending?.action==='smartTools.eventsCancel'&&row.status==='closed';
 const completed=operation?.status==='completed';
 const uncertain=pending?.unknown||['failed','interrupted'].includes(operation?.status)&&!rejected;
 const settled=['closed','ended','interrupted','failed'].includes(row.status);
 // Reconnect stays consumed even when the old row is closed: only a rejected,
 // not-sent command can unlock this old row for another explicit observation.
 const waiting=!!pending&&!rejected&&!closed;
 const commandError=!authorityChanged&&!closed&&!completed&&(operation?.error||error);
 const run=async action=>{
  if(flight.current||waiting||authorityChanged||!currentScope()||row.status==='closing')return;
  if(action==='smartTools.eventsCancel'?settled:!settled)return;
  if(!Number.isSafeInteger(row.revision)){setError('Read this observation’s current controls before trying again.');return;}
  flight.current=true;setBusy(true);setError('');
  const attempt={action,subscriptionId:row.id,expectedRevision:row.revision,serverId:row.serverId,sessionId:row.sessionId};
  setPending(attempt);
  try{
   const result=await act(action,{subscriptionId:attempt.subscriptionId,expectedRevision:attempt.expectedRevision},{propagateError:true});
   if(!live.current||!currentScope())return;
   if(result?.accepted!==true)throw Object.assign(Error('The request could not be confirmed. Nothing was retried.'),{unconfirmed:true});
   setPending({...attempt,operationId:result.operationId});
  }catch(caught){if(live.current&&currentScope()){
   setPending(caught.unconfirmed||caught.accepted!==false?{...attempt,unknown:true}:null);
   setError(caught.message);
  }}
  finally{flight.current=false;if(live.current)setBusy(false);}
 };
 const status=row.status==='active'?'Watching':row.status==='starting'?'Starting':row.status==='closing'?'Closing':row.status==='closed'?'Closed':row.status==='ended'?'Ended':row.status==='interrupted'?'Interrupted':row.status==='failed'?'Failed':'Status unavailable';
 return <article className="a-mcp-subscription" aria-label={`Event subscription ${row.name||row.id}`} data-subscription-id={row.id}>
  <h4>{row.name||'Connection changes'}</h4><p>{row.serverId} · {row.mode==='poll'?'Periodic checks':row.mode==='push'?'Live updates':'Connection notifications'}</p>
  <p role="status">{status}{pending?.action==='smartTools.eventsCancel'&&!closed&&!rejected?(uncertain?' · Close outcome unconfirmed':' · Close requested; not yet confirmed'):''}{pending?.action==='smartTools.eventsReconnect'&&!rejected?(uncertain?' · New observation outcome unconfirmed':completed?' · New observation started':' · New observation requested'):''}</p>
  {row.gap&&<p role="status">Some events may be missing. This observation cannot recover an exact history.</p>}
  {row.truncated&&<p className="a-caption">Showing the retained event window, not the full history.</p>}
  {row.hasMore&&<p className="a-caption">The host is reading more available events.</p>}
  {row.error&&<p role="alert">{row.error}</p>}
  <div className="a-dialog-actions">
   {!settled&&<button type="button" className="a-soft" disabled={authorityChanged||busy||waiting||row.status==='closing'} onClick={()=>run('smartTools.eventsCancel')}>Stop watching</button>}
   {settled&&<button type="button" className="a-soft" disabled={authorityChanged||busy||waiting} onClick={()=>run('smartTools.eventsReconnect')}>Watch again</button>}
  </div>
  <details><summary>Received events ({row.events?.length||0})</summary><ol className="a-mcp-task-events">{(row.events||[]).map((event,index)=><li key={`${event.eventId||index}:${index}`}><strong>{event.name||'Event'}</strong>{event.timestamp&&<small> · {event.timestamp}</small>}<pre>{JSON.stringify(event.data??event,null,2).slice(0,16000)}</pre></li>)}</ol></details>
  {authorityChanged?<p role="alert">The account or conversation changed. Reopen this observation before using its controls.</p>:commandError&&<p role="alert">{commandError}</p>}
 </article>;
}

export function McpSubscriptions({subscriptions=[],operations=[],sessionId,serverId,act}){
 const rows=(Array.isArray(subscriptions)?subscriptions:Object.values(subscriptions||{})).filter(row=>(!sessionId||row.sessionId===sessionId)&&(!serverId||row.serverId===serverId));
 return rows.length?<section aria-label="Event subscriptions">{rows.map(row=><McpSubscription key={row.id} subscription={row} operations={operations} act={act}/>)}</section>:null;
}