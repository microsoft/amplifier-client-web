import React,{useEffect,useId,useRef,useState} from 'react';
import {request} from './api';

// A manual developer control, not a second action router. The host still owns
// validation, approval, execution and uncertainty; this form never retries Run.
export function AgentActionForm({catalog,action,args,onAction,onArgs,act,operation,scope='local'}){
 const fallback=useRef({}),owner=operation||fallback.current;
 const id=useId(),[listed,setListed]=useState(null),[feedback,setFeedback]=useState(owner.feedback||null),[busy,setBusy]=useState(!!owner.pending);
 const flight=useRef(false),visit=useRef(0),alive=useRef(true);
 // Binding stays in private component memory. An old receipt is not evidence
 // for an edited action or even differently formatted argument text.
 const matching=feedback?.scope===scope&&feedback.action===action&&feedback.args===args;
 const error=matching?feedback.error:'',result=matching?feedback.result:undefined;
 const record=value=>{const entry={scope,action,args,error:'',result:undefined,...value};owner.feedback=entry;setFeedback(entry);return entry};
 useEffect(()=>{
  if(!owner.pending)return;
  let current=true;setBusy(true);
  owner.pending.finally(()=>{if(current){setBusy(false);setFeedback({...owner.feedback})}});
  return()=>{current=false};
 },[owner]);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;visit.current++}},[]);
 useEffect(()=>{visit.current++},[action,args,scope]);
 useEffect(()=>{setListed(null)},[catalog,scope]);
 const actions=listed||catalog||[],selected=actions.find(row=>(row.name||row.action)===action);
 const refresh=async()=>{
  if(flight.current||owner.pending)return;flight.current=true;setBusy(true);const current=visit.current;
  try{
   const value=await request('/api/actions'),rows=Array.isArray(value)?value:value?.actions,names=new Set();
   if(!Array.isArray(rows)||(!Array.isArray(value)&&Object.hasOwn(value,'accepted')&&value.accepted!==true)||rows.some(row=>{
    const name=row?.name||row?.action;
    if(!row||typeof row!=='object'||Array.isArray(row)||typeof name!=='string'||!name.trim()||names.has(name)||
     row.description!==undefined&&typeof row.description!=='string'||
     row.inputSchema!==undefined&&(!row.inputSchema||typeof row.inputSchema!=='object'||Array.isArray(row.inputSchema)))return true;
    names.add(name);return false;
   }))throw Error('The action catalog could not be read.');
   if(alive.current&&current===visit.current)setListed(rows);
  }
  catch(error){if(alive.current&&current===visit.current)record({error:error.message})}
  finally{flight.current=false;if(alive.current)setBusy(false)}
 };
 const run=async event=>{
  event.preventDefault();if(flight.current||owner.pending||!selected)return;
  const entry=record({});
  let value;try{value=JSON.parse(args);if(!value||typeof value!=='object'||Array.isArray(value))throw Error()}catch{record({error:'Arguments were not sent. Enter a valid JSON object, for example {}.'});return}
  flight.current=true;setBusy(true);const current=visit.current;
  const pending=Promise.resolve().then(()=>act(action,value)).then(response=>{
   if(response?.accepted!==true)throw Error(response?.error||'The action result was not confirmed. Inspect its effects before running it again.');
   entry.result=response.result===undefined?response:response.result;
  }).catch(error=>{entry.error=error.message+' No automatic retry was made.'}).finally(()=>{if(owner.pending===pending)owner.pending=null});
  owner.pending=pending;
  try{await pending;if(alive.current&&current===visit.current)setFeedback({...entry})}
  finally{flight.current=false;if(alive.current)setBusy(false)}
 };
 return <form aria-label="Run an app action" onSubmit={run}>
  <label htmlFor={id+'action'}>Run an app action</label><select id={id+'action'} value={selected?action:''} disabled={busy} onChange={event=>onAction(event.target.value)}><option value="" disabled>Choose an app action</option>{actions.map(row=><option key={row.name||row.action} value={row.name||row.action}>{row.name||row.action}</option>)}</select>
  {!actions.length&&<p role="status">No app actions are listed. Refresh the catalog to check availability.</p>}
  <button type="button" disabled={busy} onClick={refresh}>Refresh action catalog</button>
  {selected?.description&&<p>{selected.description}</p>}{selected?.inputSchema&&<details><summary>Arguments schema</summary><pre className="a-state-view" tabIndex={0} aria-label="Arguments schema">{JSON.stringify(selected.inputSchema,null,2)}</pre></details>}
  <label htmlFor={id+'args'}>Arguments (JSON)</label><textarea id={id+'args'} className="a-css-editor" style={{minHeight:100}} value={args} disabled={busy} data-private="true" onChange={event=>onArgs(event.target.value)} aria-describedby={id+'help'}/>
  <p id={id+'help'} className="a-caption">Use a JSON object. Running an action may change app data; read its schema first.</p>
  <button type="submit" className="a-primary" disabled={busy||!selected}>{busy?'Waiting for app response…':'Run action'}</button>
  {busy&&<p role="status">A manual action is pending. Closing this panel does not cancel it.</p>}
  {error&&<p role="alert" data-private="true">{error}</p>}{result!==undefined&&<section aria-label="App action result"><h4>App action result · {feedback.action}</h4><pre data-private="true" className="a-state-view" tabIndex={0} aria-label="App action result">{JSON.stringify(result,null,2)}</pre></section>}
 </form>;
}
