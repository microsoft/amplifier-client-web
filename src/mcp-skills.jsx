import React,{useEffect,useRef,useState} from 'react';
import './mcp-input.css';

export function McpSkills({server,sessionId,source,act}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[submitted,setSubmitted]=useState(null);
 const current=useRef(null),flight=useRef(false);
 const identity=JSON.stringify([sessionId,server.id]);
 current.current=identity;
 useEffect(()=>{current.current=identity;setError('');setSubmitted(null);setBusy(false);return()=>{current.current=null}},[identity]);
 const sourceRevision=Number.isInteger(source?.revision)?source.revision:null;
 const observed=submitted?.action==='smartTools.skillsSource'?source?.enabled===submitted.args.enabled:
  submitted?.action==='smartTools.skillsGrant'&&source?.entries?.some(entry=>entry.uri===submitted.args.uri&&entry.manifestBinding===submitted.args.manifestBinding&&entry.executionGranted===submitted.args.allowed);
 const waiting=submitted&&submitted.identity===identity&&!observed;
 const run=async(action,args={})=>{
  const mutation=!['smartTools.skillsDiscover','smartTools.skillsInspect'].includes(action);
  if(flight.current||!sessionId||mutation&&(sourceRevision===null||waiting))return;
  flight.current=true;setBusy(true);setError('');
  try{
   const result=await act(action,{id:server.id,sessionId,...(mutation?{expectedRevision:sourceRevision}:{}),...args},{propagateError:true});
   if(current.current!==identity)return;
   if(result?.accepted!==true)throw Object.assign(Error('This request could not be confirmed. Refresh the skills before trying again.'),{unconfirmed:true});
   if(mutation)setSubmitted({identity,revision:sourceRevision,action,args});
  }catch(caught){
   if(current.current!==identity)return;
   if(mutation&&(caught.unconfirmed||caught.accepted!==false))setSubmitted({identity,revision:sourceRevision,action,args,unknown:true});
   setError(caught.message||'Skills could not be updated.');
  }finally{flight.current=false;if(current.current===identity)setBusy(false);}
 };
 return <section className="a-mcp-skills" aria-label="Skills from this connection">
  <h4>Skills</h4>
  {!sessionId?<p>Select a conversation to choose its skill sources.</p>:<>
   <p>Use skills from <strong>{server.name||server.id}</strong> in this conversation. Listing a skill does not load its files or grant permission to run code.</p>
   {source?.origin&&<p className="a-mcp-input-origin">{source.origin}</p>}
   {sourceRevision===null?<p role="status">Skill source settings are not loaded yet. Check the source settings before changing them.</p>:<label><input type="checkbox" checked={source.enabled===true} disabled={busy||!!waiting} onChange={event=>run('smartTools.skillsSource',{enabled:event.target.checked})}/>Use this connection as a skill source</label>}
   <div className="a-dialog-actions"><button type="button" className="a-link" disabled={busy} onClick={()=>run('smartTools.skillsInspect')}>Check source settings</button><button type="button" className="a-link" disabled={busy} onClick={()=>run('smartTools.skillsDiscover')}>{busy?'Reading skills…':'Refresh skills'}</button></div>
   {waiting&&<p role="status">{submitted.unknown?'Update unconfirmed. Refresh observes the existing source; nothing is sent again.':'Update requested. Waiting for the saved source settings.'}</p>}
   {source?.supported===false&&<p role="status">This connection does not support the negotiated Skills extension. Choose a supported connection or ask its provider to update it.</p>}
   {source?.error&&<p role="alert">{source.error}</p>}
   {source?.status&&<p className="a-caption">Source status: {source.status}</p>}
   {(source?.entries||[]).map(skill=><article key={skill.uri} className="a-mcp-skill" aria-label={skill.name||skill.uri}>
    <h5>{skill.name||skill.uri}</h5><p>{skill.description}</p>
    <p className="a-mcp-input-origin">{skill.uri}</p>
    <p>{skill.loaded?'Loaded for this conversation':'Not loaded'} · {skill.executionGranted?'Code execution allowed for this verified version':'Code execution not granted'}</p>
    {skill.error&&<p role="alert">{skill.error}</p>}
    <details><summary>Source and files</summary><dl><dt>Connection</dt><dd>{server.id}</dd><dt>Manifest version</dt><dd className="a-wrap">{skill.manifestBinding}</dd></dl><ul>{(skill.resources||[]).map(resource=><li key={resource.uri}><span className="a-wrap">{resource.uri}</span><small>{resource.size} bytes · {resource.digest}</small></li>)}</ul></details>
    {skill.manifestBinding&&<div className="a-dialog-actions"><button type="button" className="a-soft" disabled={busy||!!waiting||!source.enabled||sourceRevision===null} onClick={()=>run('smartTools.skillsGrant',{uri:skill.uri,manifestBinding:skill.manifestBinding,allowed:!skill.executionGranted})}>{skill.executionGranted?'Revoke code execution':'Allow code execution for this skill'}</button></div>}
   </article>)}
   {source?.enabled&&source.supported!==false&&!source.entries?.length&&source.status!=='loading'&&<p>No skills listed. Refresh reads metadata only.</p>}
   {source?.nextCursor!=null&&<button type="button" className="a-link" disabled={busy} onClick={()=>run('smartTools.skillsDiscover',{cursor:source.nextCursor})}>More skills</button>}
   {source?.enabled&&<p className="a-caption">Amplifier loads a selected skill through its shared skills loader when needed. Loading is separate from permission to execute code; changing a manifest revokes its previous grant.</p>}
  </>}
  {error&&<p role="alert">{error}</p>}
 </section>;
}