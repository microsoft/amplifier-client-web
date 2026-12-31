import React,{useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {ClipboardPaste,Copy} from 'lucide-react';
import {hostNow} from './api.js';
import {writeClipboardText} from './clipboard-copy.js';
import {LinkQrReader} from './link-qr.jsx';
import {LINK_INVITATION_MAX,linkInvitation,linkedInstancesRequest,remoteInstallRequest} from './linked-instances-api.js';
import './linked-instances.css';

// These outcomes attest to the exact enrollment, including on retry. A
// rejection before enrollment admission only describes the current attempt.
const joinOutcomes=new Map([['link_already_linked',409],['link_offer_used',409],['link_offer_expired',410],['link_revoked',403]]);
const joinAdmissionRefusals=new Map([['link_invalid',400],['link_command_conflict',409],['link_capacity',409],['link_unsupported',403]]);
function isUnconfirmed(route,error,retrying){
 if(error?.code==='link_join_unconfirmed'||error?.unconfirmed||error?.status===408)return true;
 if(route!=='join')return error?.status>=500&&error?.accepted!==false;
 const refusalStatus=joinOutcomes.get(error?.code)??(!retrying?joinAdmissionRefusals.get(error?.code):undefined);
 return !(refusalStatus&&error.accepted===false&&error.status===refusalStatus);
}
const isConflict=(error,code)=>error?.status===409&&error?.accepted===false&&error.code===code;
const linkName=link=>link.origin||'Amplifier '+link.instanceId.slice(0,8);
const repeatedLinkNotice='A link in this direction already exists. In Linked instances, confirm the matching entries: “This Amplifier can check its status” here, and “Can check this Amplifier’s status” on the invitation creator. To pair again, revoke the existing link on both Amplifiers, then create a new invitation.';
const pendingJoinNotice='Amplifier couldn’t confirm this link. The link may already have been created. Keep Settings open and choose Retry same request to use the original invitation and request.';
const changeLabels={offer:'Creating invitation…',join:'Verifying invitation…',revoke:'Revoking link…'};
const ambiguousAvailability='Availability not checked: multiple links in this direction';
const linkingErrors={
 link_offer_expired:'This invitation expired. Create a new invitation on the other Amplifier.',
 link_offer_used:'This invitation has already been used. Refresh links, or create a new invitation on the other Amplifier.',
 link_verification_failed:'Amplifier could not verify the other instance’s identity. Ask its owner for a new invitation.',
 link_unavailable:'Could not reach the other Amplifier. Check the connection and try again.',
};
const joinErrors={
 link_revoked:'This link was previously created and has been revoked.',
 link_invalid:'Amplifier did not recognize this invitation. Copy the full invitation and try again.',
 link_command_conflict:'Amplifier refused this request because its ID was already used for a different request.',
 link_capacity:'Too many links are saved on this Amplifier. Review your linked instances before trying again.',
 link_unsupported:'Linking is not available on this Amplifier.',
};
function Notice({result}){
 return result&&<p role={result.error?'alert':'status'} className={result.error?'a-danger':undefined}>{result.text}</p>;
}

function Offer({offer,copyNote}){
 const [showQR,setShowQR]=useState(false),[notice,setNotice]=useState(copyNote),[now,setNow]=useState(hostNow);
 const field=useRef(null);
 const expired=now>=offer.expiresAt;
 useEffect(()=>{
  if(expired)return;
  const timer=setTimeout(()=>setNow(hostNow()),Math.min(1000,Math.max(50,(offer.expiresAt-now)*1000)));
  return()=>clearTimeout(timer);
 },[now,expired,offer.expiresAt]);
 useEffect(()=>{setNotice(copyNote)},[copyNote]);
 async function copy(){
  if(hostNow()>=offer.expiresAt){setNow(hostNow());return;}
  try{await writeClipboardText(offer.code);setNotice('Invitation copied.');}
  catch{field.current?.focus();field.current?.select();setNotice('Clipboard unavailable. Copy the selected invitation with your browser’s Copy command.');}
 }
 const qr=typeof offer.qrPngBase64==='string'&&/^iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(offer.qrPngBase64)&&offer.qrPngBase64.length<=512_000;
 if(expired)return <p role="status">This invitation expired. Create a new invitation to continue.</p>;
 return <div className="a-link-offer" data-private="true">
  <p>On the Amplifier you want to give access to, open <strong>Settings → Linked instances → Join with invitation</strong>. Share this invitation only with the owner of that Amplifier.</p>
  <div className="a-link-actions">
   <input ref={field} className="a-link-invitation" aria-label="Created invitation" readOnly value={offer.code} spellCheck={false}/>
   <button type="button" className="a-soft" aria-label="Copy invitation" onClick={copy}><Copy aria-hidden="true"/>Copy</button>
   {qr&&<button type="button" className="a-soft" aria-expanded={showQR} onClick={()=>setShowQR(!showQR)}>{showQR?'Hide QR code':'Show QR code'}</button>}
  </div>
  {showQR&&qr&&<img className="a-link-qr-image" alt="Amplifier pairing QR code" src={'data:image/png;base64,'+offer.qrPngBase64}/>}
  <p role="status">{notice}</p>
  <p className="a-caption">Expires at {new Date(offer.expiresAt*1000).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'})}. Amplifier verifies the invitation and whether it can still be used when you join.</p>
 </div>;
}

function Join({onJoin,disabled}){
 const id=useId(),input=useRef(null),stamp=useRef(0);
 const [code,setCode]=useState(''),[notice,setNotice]=useState('');
 useLayoutEffect(()=>{if(disabled)stamp.current++;return()=>{stamp.current++}},[disabled]);
 function edit(value){stamp.current++;setCode(value);setNotice('');}
 function accept(value){
  const invitation=linkInvitation(value);
  if(!invitation){setNotice('That is not an Amplifier invitation. Copy the full invitation and try again.');return;}
  edit(invitation);
 }
 async function paste(){
  const field=input.current;field.focus();
  const version=++stamp.current;
  try{
   if(!navigator.clipboard?.readText)throw Error();
   const text=await navigator.clipboard.readText();
   if(version===stamp.current&&document.activeElement===field)accept(text);
  }catch{if(version===stamp.current&&document.activeElement===field)setNotice('Use your browser’s Paste command in the invitation field.');}
 }
 const invitation=linkInvitation(code);
 return <div className="a-link-join" data-private="true">
  <label htmlFor={id}>Amplifier invitation</label>
  <textarea ref={input} id={id} rows={2} autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={LINK_INVITATION_MAX}
   disabled={disabled} value={code} onChange={event=>edit(event.target.value)}
   onBlur={()=>{stamp.current++}}
   onPaste={event=>{event.preventDefault();accept(event.clipboardData.getData('text/plain'));}}/>
  <div className="a-link-actions">
   <button type="button" className="a-soft" disabled={disabled} onClick={paste}><ClipboardPaste aria-hidden="true"/>Paste</button>
   <button type="button" className="a-primary" disabled={disabled||!invitation} onClick={async()=>{if(await onJoin(invitation))edit('')}}>Join</button>
  </div>
  {notice&&<p role="status">{notice}</p>}
  <LinkQrReader disabled={disabled} onRead={accept}/>
 </div>;
}

// Set up another Linux computer (#2393). The host does all SSH work; this view
// reviews it and sends the plan's own apply arguments once, after a click.
const REMOTE_POLL_MS=2000;
// About six minutes of automatic checks; after that the person asks.
const MAX_STATUS_POLLS=180;
const LINGER_COMMAND='sudo loginctl enable-linger ';
const inProgress=operation=>operation?.phase==='queued'||operation?.phase==='running';
const sourceNames={tailscale:'Tailscale',ssh_config:'SSH config',both:'Tailscale and SSH config'};
const modeNames={install_and_link:'Install and link',link_only:'Link existing Amplifier'};
const phaseNames={queued:'Waiting',running:'In progress',ready:'Finished and linked',failed:'Did not finish',rolled_back:'Failed and rolled back'};
const validPort=port=>!port||/^\d+$/.test(port)&&Number(port)>=1&&Number(port)<=65535;
const sshIdentity='Setup uses the SSH or Tailscale SSH sign-in already set up on the computer that runs Amplifier. It never asks for a password or private key.';
function remoteError(error){
 if(error.status===404&&/^Unknown action/.test(error.message))return 'This Amplifier cannot set up other computers yet. Update Amplifier, then try again.';
 return error.accepted===false&&error.message?error.message:'Amplifier could not complete that request. Check the connection and try again.';
}

function usePageVisible(){
 const [visible,setVisible]=useState(()=>globalThis.document?.visibilityState!=='hidden');
 useEffect(()=>{
  const page=globalThis.document,change=()=>setVisible(page?.visibilityState!=='hidden');
  change();
  page?.addEventListener?.('visibilitychange',change);
  return()=>page?.removeEventListener?.('visibilitychange',change);
 },[]);
 return visible;
}

function useRemoteSetup(active,onFinished){
 const [open,setOpen]=useState(false),[found,setFound]=useState(null),[scanning,setScanning]=useState(false),
  [form,setForm]=useState({target:'',user:'',port:''}),[report,setReport]=useState(null),[trusted,setTrusted]=useState(false),
  [address,setAddress]=useState(''),[channel,setChannel]=useState('stable'),[plan,setPlan]=useState(null),
  [operation,setOperation]=useState(null),[busy,setBusy]=useState(''),[notice,setNotice]=useState(null),
  [stalled,setStalled]=useState(''),[unconfirmed,setUnconfirmed]=useState(null);
 // One check, plan or apply at a time. The ref refuses a second click before React renders.
 const step=useRef(null),reads=useRef(new Set()),trigger=useRef(null),sent=useRef('');
 const budget=useRef({operationId:'',polls:0}),visible=usePageVisible();
 useEffect(()=>()=>{step.current?.abort();step.current=null;for(const read of reads.current)read.abort();reads.current.clear()},[]);
 async function run(label,work){
  if(step.current)return;
  const controller=new AbortController();step.current=controller;
  trigger.current=globalThis.document?.activeElement;setBusy(label);setNotice(null);
  try{await work(controller.signal);}
  catch(error){if(!controller.signal.aborted)setNotice(remoteError(error));}
  finally{if(step.current===controller){step.current=null;setBusy('');}}
 }
 async function read(work){
  const controller=new AbortController();reads.current.add(controller);
  try{await work(controller.signal);}finally{reads.current.delete(controller);}
 }
 function discover(){
  setScanning(true);
  return read(async signal=>{
   try{const result=await remoteInstallRequest('discover',{},signal);if(!signal.aborted)setFound(result);}
   catch(error){if(!signal.aborted)setFound({error:remoteError(error)});}
   finally{if(!signal.aborted)setScanning(false);}
  });
 }
 // A setup may still be running from before Settings was closed.
 function resume(){
  return read(async signal=>{
   try{
    const {operations}=await remoteInstallRequest('status',{limit:5},signal);
    const running=operations.find(inProgress);
    if(running&&!signal.aborted)setOperation(current=>current||running);
   }catch{}
  });
 }
 function toggle(){
  if(!open){
   if(!scanning&&!found?.candidates)discover();
   // An unconfirmed setup is inspected on request, never picked up as progress.
   if(!operation&&!unconfirmed)resume();
  }
  setOpen(!open);
 }
 function reset(){setReport(null);setPlan(null);setTrusted(false);setAddress('');setNotice(null);}
 function edit(patch){setForm(previous=>({...previous,...patch}));reset();}
 function connection(values){
  return {target:values.target.trim(),...(values.user.trim()?{user:values.user.trim()}:{}),...(values.port?{port:Number(values.port)}:{})};
 }
 function check(values,fingerprint){
  // A discovered computer is checked with the typed port; the form shows why nothing happens.
  if(!validPort(values.port))return;
  return run('Checking the computer\u2026 This can take a minute.',async signal=>{
   setPlan(null);
   const next=await remoteInstallRequest('probe',{...connection(values),...(fingerprint?{knownHostKeySha256:fingerprint}:{})},signal);
   if(signal.aborted)return;
   if(!fingerprint||next.hostKeyStatus==='mismatch')setTrusted(false);
   setReport(next);
  });
 }
 function choose(host){
  if(step.current)return;
  const next={...form,target:host};setForm(next);reset();
  return check(next);
 }
 function review(){
  return run('Making the plan\u2026',async signal=>{
   const next=await remoteInstallRequest('plan',{...connection(form),mode:report.recommendedMode,
    knownHostKeySha256:report.hostKeySha256,...(report.hostKeyStatus==='unknown'&&trusted?{trustNewHostKey:true}:{}),
    ...(address.trim()?{publicOrigin:address.trim()}:{}),
    ...(report.recommendedMode==='install_and_link'&&channel!=='stable'?{channel}:{})},signal);
   if(!signal.aborted)setPlan(next);
  });
 }
 // Recent records are shown to the person. A similar record is never taken as
 // proof that their confirmation started it.
 async function find(wanted,signal){
  let recent=null;
  try{
   const {operations}=await remoteInstallRequest('status',{limit:10},signal);
   recent=operations.filter(row=>row.target===wanted.target&&row.mode===wanted.mode&&row.startedAt>=wanted.since);
  }catch{}
  if(!signal.aborted)setUnconfirmed(current=>current&&{...current,recent});
 }
 function apply(){
  // A plan's token is sent once, even from a handler that predates the reply.
  if(!plan||step.current||sent.current===plan.apply.confirmationToken)return;
  if(hostNow()>=plan.expiresAt){setPlan(null);setNotice('This plan expired. Review a new plan.');return;}
  return run('Starting setup\u2026',async signal=>{
   const reviewed=plan,since=hostNow()-5;
   sent.current=reviewed.apply.confirmationToken;
   try{
    const started=await remoteInstallRequest('apply',reviewed.apply,signal);
    if(!signal.aborted){setPlan(null);setOperation(started);}
   }catch(error){
    if(signal.aborted)return;
    // The host keeps a plan it refused only because that computer is busy.
    if(error.accepted===false&&error.code==='remote_install_busy'){sent.current='';await resume();throw error;}
    setPlan(null);
    if(error.accepted===false&&error.code!=='remote_install_token_used')throw error;
    // The host names the operation that a used plan started. Only that exact id is followed.
    const operationId=error.accepted===false&&/\bstarted operation ([a-f0-9]{32})\b/.exec(error.message)?.[1];
    if(operationId){
     try{
      const started=await remoteInstallRequest('status',{operationId},signal);
      if(!signal.aborted)setOperation(started);
      return;
     }catch{if(signal.aborted)return;}
    }
    const wanted={target:reviewed.target,mode:reviewed.mode,since};
    setUnconfirmed(wanted);await find(wanted,signal);
   }
  });
 }
 // Automatic checks run only while someone can see them, and within the budget.
 const following=open&&visible&&inProgress(operation)&&!stalled;
 useEffect(()=>{
  if(!active||!following)return;
  const controller=new AbortController(),operationId=operation.operationId;
  if(budget.current.operationId!==operationId)budget.current={operationId,polls:0};
  let timer,failures=0;
  function next(delay){
   if(budget.current.polls<MAX_STATUS_POLLS)timer=setTimeout(poll,delay);
   else setStalled('paused');
  }
  async function poll(){
   budget.current.polls++;
   try{
    const received=await remoteInstallRequest('status',{operationId},controller.signal);
    if(controller.signal.aborted)return;
    failures=0;setOperation(received);
    if(inProgress(received))next(REMOTE_POLL_MS);
   }catch(error){
    if(controller.signal.aborted)return;
    if(error.code==='remote_install_not_found')setStalled('lost');
    else if(++failures<5)next(REMOTE_POLL_MS*failures);
    else setStalled('unreachable');
   }
  }
  next(REMOTE_POLL_MS);
  return()=>{controller.abort();clearTimeout(timer)};
 },[active,following,operation?.operationId]);
 const finished=operation&&!inProgress(operation)?operation.operationId:'';
 useEffect(()=>{if(finished)onFinished(operation)},[finished]);
 // Status only: a continued check never applies anything.
 function retry(){budget.current.polls=0;setStalled('');}
 function done(){setOperation(null);setStalled('');setForm({target:'',user:'',port:''});reset();discover();}
 return {open,toggle,found,scanning,discover,form,edit,check,choose,report,trusted,setTrusted,address,setAddress,
  channel,setChannel,review,plan,setPlan,apply,operation,done,busy,notice,stalled,retry,unconfirmed,
  checkStatus:()=>run('Checking status\u2026',signal=>find(unconfirmed,signal)),dismiss:()=>setUnconfirmed(null),trigger};
}

// Moves focus to a new result unless the person has since moved somewhere else.
function ResultHeading({stamp,trigger,children}){
 const heading=useRef(null);
 useEffect(()=>{
  const focused=globalThis.document?.activeElement;
  if(!focused||focused===document.body||focused===trigger.current)heading.current?.focus();
 },[stamp]);
 return <h4 ref={heading} tabIndex={-1}>{children}</h4>;
}

function HostNote({text}){
 const at=text.indexOf(LINGER_COMMAND);
 return <p>{at<0?text:<>{text.slice(0,at)}<code>{text.slice(at)}</code></>}</p>;
}

function Discovery({setup}){
 const {found,scanning}=setup;
 return <div className="a-remote-found">
  {scanning&&<p role="status">Looking for computers{'\u2026'}</p>}
  {found?.error&&<p role="alert" className="a-danger">{found.error}</p>}
  {found?.candidates&&<>
   {found.candidates.length===0?<p>No computers were found. Enter one below.</p>:<ul aria-label="Computers found">
    {found.candidates.map(row=>{
     const name=row.displayName||row.host;
     const details=[row.host!==name&&row.host,sourceNames[row.source],row.os,row.online===false&&'offline'].filter(Boolean).join(' \u00b7 ');
     return <li key={row.source+' '+row.host}>{row.alreadyLinked
      ?<div className="a-remote-linked"><strong>{name}</strong><span className="a-remote-badge">Already linked</span><span className="a-caption">{details}</span></div>
      :<button type="button" className="a-soft a-remote-host" disabled={!!setup.busy} aria-pressed={setup.form.target===row.host} onClick={()=>setup.choose(row.host)}>
       <strong>{name}</strong><span className="a-caption">{details}</span>
      </button>}</li>;
    })}
   </ul>}
   {found.tailscaleAvailable===false&&<p className="a-caption">Tailscale devices could not be listed. Tailscale is not available on the computer that runs Amplifier.</p>}
   {found.sshConfigRead===false&&<p className="a-caption">No SSH config was read.</p>}
   {found.sshConfigIncludesSkipped&&<p className="a-caption">Files that your SSH config includes were not read.</p>}
   {found.linkedInstancesAvailable===false&&<p className="a-caption">Already linked computers could not be marked.</p>}
   {found.truncated&&<p className="a-caption">The list is shortened. Enter a missing computer below.</p>}
  </>}
  <button type="button" className="a-link" disabled={scanning} onClick={setup.discover}>Scan again</button>
 </div>;
}

function ProbeResult({setup}){
 const {report,trusted,busy}=setup;
 const mismatch=report.hostKeyStatus==='mismatch',unknown=report.hostKeyStatus==='unknown';
 const confirmKey=unknown&&!report.probed&&!!report.hostKeySha256&&!report.errorCode;
 const platform=report.platform,install=report.recommendedMode==='install_and_link';
 const ready=report.probed&&platform?.supported&&report.recommendedMode&&!(install&&!report.systemdUser)&&
  (report.hostKeyStatus==='trusted'||unknown&&trusted);
 const suggested=report.linking?.suggestedOrigin;
 return <div className="a-remote-card">
  <ResultHeading stamp={report} trigger={setup.trigger}>{mismatch?'Refused: the host key does not match':'Check results for '+report.target}</ResultHeading>
  {report.hostKeySha256&&<p>Host key ({mismatch?'mismatch':unknown?'not yet known':'trusted'}): <code>{report.hostKeySha256}</code></p>}
  {platform&&<p>System: {platform.os}{platform.arch?' \u00b7 '+platform.arch:''}</p>}
  {platform&&!platform.supported&&<p role="alert" className="a-danger">Not supported yet. {platform.reason}</p>}
  {report.probed&&platform?.supported&&<>
   <p><strong>{report.existingInstall
    ?`Amplifier is already installed${report.installation?.version?' (version '+report.installation.version+')':''}.`
    :'Amplifier is not installed. It can be installed and linked.'}</strong></p>
   {install&&<p>Keeps running after sign-out (systemd linger): {report.linger===true?'on':report.linger===false?'off':'unknown'}</p>}
   {install&&!report.systemdUser&&<p className="a-danger">systemd user services are not available, so setup cannot continue.</p>}
  </>}
  {confirmKey?<>
   <p>Compare this fingerprint with the one on that computer. Nothing has been sent yet.</p>
   <label className="a-remote-trust"><input type="checkbox" checked={trusted} disabled={!!busy} onChange={event=>setup.setTrusted(event.target.checked)}/>I compared the fingerprint and I trust this computer</label>
   <button type="button" className="a-primary" disabled={!trusted||!!busy} onClick={()=>setup.check(setup.form,report.hostKeySha256)}>Continue with this key</button>
  </>:report.notes.map((note,index)=><HostNote key={index} text={note}/>)}
  {ready&&!setup.plan&&<form className="a-remote-form" onSubmit={event=>{event.preventDefault();setup.review()}}>
   <details open={!suggested||undefined}><summary>Options</summary>
    <label>Address this computer uses to reach it
     <input type="url" value={setup.address} required={!suggested} maxLength={300} disabled={!!busy} placeholder={suggested||'https://computer.example.ts.net:8941'} autoCapitalize="off" spellCheck={false} onChange={event=>setup.setAddress(event.target.value)}/>
    </label>
    {install&&<label>Release channel
     <select value={setup.channel} disabled={!!busy} onChange={event=>setup.setChannel(event.target.value)}>
      <option value="stable">Stable</option><option value="preview">Preview</option><option value="experimental">Experimental</option>
     </select>
    </label>}
   </details>
   <button type="submit" className="a-primary" disabled={!!busy||!suggested&&!setup.address.trim()}>Review plan</button>
  </form>}
 </div>;
}

function PlanReview({setup}){
 const {plan,busy}=setup;
 const [now,setNow]=useState(hostNow);
 const expired=now>=plan.expiresAt,install=plan.mode==='install_and_link';
 useEffect(()=>{
  if(expired)return;
  const timer=setTimeout(()=>setNow(hostNow()),Math.min(1000,Math.max(50,(plan.expiresAt-now)*1000)));
  return()=>clearTimeout(timer);
 },[now,expired,plan.expiresAt]);
 return <div className="a-remote-card">
  <ResultHeading stamp={plan} trigger={setup.trigger}>Review before you continue</ResultHeading>
  <p>{plan.summary}</p>
  <ol>{plan.steps.map(step=><li key={step}>{step}</li>)}</ol>
  <dl>
   <dt>Computer</dt><dd>{(plan.user?plan.user+'@':'')+plan.target+(plan.port?' (port '+plan.port+')':'')}</dd>
   <dt>Action</dt><dd>{modeNames[plan.mode]}</dd>
   {install&&plan.recipe&&<><dt>Release</dt><dd>{plan.recipe.version} ({plan.recipe.channel})</dd><dt>Release SHA-256</dt><dd><code>{plan.recipe.sha256}</code></dd></>}
   <dt>Host key</dt><dd><code>{plan.security.hostKeySha256}</code>{plan.security.newHostKey&&<strong className="a-remote-new-key">New host key. You chose to trust it now.</strong>}</dd>
   <dt>Address</dt><dd>{plan.publicOrigin}</dd>
   <dt>Confirm before</dt><dd>{new Date(plan.expiresAt*1000).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</dd>
  </dl>
  {install&&<p>If setup fails, only the unfinished new installation is removed.</p>}
  {plan.scope&&<p className="a-caption">{plan.scope}</p>}
  <p className="a-caption">{sshIdentity}</p>
  {expired&&<p role="alert">This plan expired. Review a new plan.</p>}
  <div className="a-link-actions">
   <button type="button" className="a-primary" disabled={!!busy||expired} onClick={setup.apply}>{install?'Confirm install and link':'Confirm link'}</button>
   <button type="button" className="a-soft" disabled={!!busy} onClick={()=>setup.setPlan(null)}>{expired?'Review again':'Cancel'}</button>
  </div>
 </div>;
}

function Unconfirmed({setup,onDismiss}){
 const {target,since,recent}=setup.unconfirmed;
 return <div className="a-remote-card">
  <ResultHeading stamp={since} trigger={setup.trigger}>Setup of {target} is not confirmed</ResultHeading>
  <p role="alert">Amplifier did not confirm which operation started. Nothing is sent again. Check that computer before you make a new plan.</p>
  <div className="a-remote-progress" role="status">
   {recent===null&&<p>Recent activity could not be read.</p>}
   {recent?.length===0&&<p>No recent activity for this computer was found. Setup might still have started.</p>}
   {recent?.length>0&&<>
    <p>Recent activity for this computer. It might not come from your confirmation.</p>
    <ul aria-label="Recent activity">{recent.map(row=><li key={row.operationId}>
     <strong>{phaseNames[row.phase]}</strong> {'\u00b7'} started {new Date(row.startedAt*1000).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}
     {row.message&&<HostNote text={row.message}/>}
    </li>)}</ul>
   </>}
  </div>
  <div className="a-link-actions">
   <button type="button" className="a-soft" disabled={!!setup.busy} onClick={setup.checkStatus}>Check status</button>
   <button type="button" className="a-soft" disabled={!!setup.busy} onClick={onDismiss}>Dismiss</button>
  </div>
 </div>;
}

function Progress({setup,links,onDone}){
 const {operation,stalled}=setup;
 const {phase,target,rollbackResult}=operation;
 const linked=links?.find(link=>link.instanceId===operation.linkedInstanceId&&!link.revoked);
 const headline=phase==='ready'?'Linked '+target:phase==='rolled_back'?`Setup of ${target} failed and was rolled back`:
  phase==='failed'?`Setup of ${target} did not finish`:phase==='queued'?'Waiting to set up '+target:'Setting up '+target;
 return <div className="a-remote-card">
  <div className="a-remote-progress" role="status" aria-live="polite">
   <ResultHeading stamp={operation.operationId} trigger={setup.trigger}>{headline}</ResultHeading>
   <p>{modeNames[operation.mode]}</p>
   {/* The host words each step; a queued operation has no message yet. */}
   {operation.message?<HostNote text={operation.message}/>:inProgress(operation)&&<p>Waiting to start.</p>}
   {rollbackResult&&<p>Cleanup: {rollbackResult==='unknown'?'unknown. Check that computer before you try again.':rollbackResult}</p>}
   {phase==='ready'&&<p>{linked?`It is in your links as ${linkName(linked)}.`:'Use Refresh links to see it in your links.'}</p>}
   {stalled==='lost'&&<p>Amplifier restarted and no longer has this progress. Check that computer before you try again.</p>}
   {stalled==='unreachable'&&<p>Progress could not be read. Setup may still be running.</p>}
   {stalled==='paused'&&<p>Automatic checks are paused.</p>}
  </div>
  <div className="a-link-actions">
   {stalled==='unreachable'&&<button type="button" className="a-soft" onClick={setup.retry}>Check progress</button>}
   {stalled==='paused'&&<button type="button" className="a-soft" onClick={setup.retry}>Still running {'\u2014'} Check status</button>}
   {(!inProgress(operation)||stalled)&&<button type="button" className="a-soft" onClick={onDone}>Done</button>}
  </div>
 </div>;
}

function RemoteSetup({setup,links}){
 const toggle=useRef(null);
 const {form,busy,operation}=setup;
 const portValid=validPort(form.port);
 return <div className="a-remote-setup">
  <button ref={toggle} type="button" className="a-soft" aria-expanded={setup.open} onClick={setup.toggle}>Set up another Linux computer (SSH)</button>
  {setup.open&&<div className="a-remote-panel">
   <p>Install Amplifier on a Linux computer and link it, or link the Amplifier already there.</p>
   <p className="a-caption">{sshIdentity}</p>
   <p role="status">{busy}</p>
   {setup.notice&&<p role="alert" className="a-danger">{setup.notice}</p>}
   {setup.unconfirmed&&<Unconfirmed setup={setup} onDismiss={()=>{toggle.current?.focus();setup.dismiss()}}/>}
   {operation?<Progress setup={setup} links={links} onDone={()=>{toggle.current?.focus();setup.done()}}/>:<>
    <Discovery setup={setup}/>
    <form className="a-remote-form" aria-label="Choose a computer" onSubmit={event=>{event.preventDefault();if(form.target.trim())setup.check(form)}}>
     <label>Computer name, SSH alias or IP address
      <input value={form.target} maxLength={253} disabled={!!busy} autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={event=>setup.edit({target:event.target.value})}/>
     </label>
     <div className="a-remote-fields">
      <label>Account (optional)
       <input value={form.user} maxLength={32} disabled={!!busy} autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={event=>setup.edit({user:event.target.value})}/>
      </label>
      <label>Port (optional)
       <input value={form.port} inputMode="numeric" maxLength={5} disabled={!!busy} aria-invalid={!portValid} autoComplete="off" onChange={event=>setup.edit({port:event.target.value})}/>
      </label>
     </div>
     {!portValid&&<p role="alert" className="a-danger">The port must be a number from 1 to 65535.</p>}
     <button type="submit" className="a-soft" disabled={!!busy||!form.target.trim()||!portValid}>Check computer</button>
    </form>
    {setup.report&&<ProbeResult setup={setup}/>}
    {setup.plan&&<PlanReview setup={setup}/>}
   </>}
  </div>}
 </div>;
}

export function LinkedInstancesSettings({active=true}){
 const [list,setList]=useState(null),[notSupported,setNotSupported]=useState(false),[busy,setBusy]=useState(''),
  [mode,setMode]=useState(null),[result,setResult]=useState(null),[origin,setOrigin]=useState(''),[offer,setOffer]=useState(null),
  [copyNote,setCopyNote]=useState(''),[checks,setChecks]=useState({}),[confirm,setConfirm]=useState(null);
 const operation=useRef(null),visible=useRef(active);
 const resume=useRef(null),[pending,setPending]=useState(null);
 const selectedOrigin=list?.origins.includes(origin)?origin:list?.origins.length===1?list.origins[0]:'';

 useLayoutEffect(()=>{visible.current=active;return()=>{visible.current=false}},[active]);
 useEffect(()=>()=>{operation.current?.abort();operation.current=null;resume.current=null},[]);
 useEffect(()=>{if(active&&!list)load()},[active]);
 async function run(label,work){
  if(operation.current)return false;
  const controller=new AbortController();operation.current=controller;setBusy(label);setResult(null);
  try{const completed=await work(controller.signal);return completed!==false&&!controller.signal.aborted;}
  catch(error){
   if(!controller.signal.aborted)setResult({error:true,text:error.displayText||'Amplifier could not complete that request.'});
   return false;
  }finally{
   if(operation.current===controller){operation.current=null;setBusy('');}
  }
 }
 async function refresh(signal){
  const received=await linkedInstancesRequest('list',{},signal);
  if(!signal.aborted){setList(received);setNotSupported(false);}
 }
 const remote=useRemoteSetup(active,async operation=>{
  setChecks(previous=>{const next={...previous};delete next[operation.linkedInstanceId];return next});
  try{await refresh(new AbortController().signal);}catch{}
 });
 function load(){return run('Loading linked instances…',async signal=>{
  try{await refresh(signal);}
  catch(error){
   if(signal.aborted)return;
    if(error.status===404||error.status===405||error.code==='link_unsupported'){setNotSupported(error.code==='link_unsupported'?'off':true);setList(null);return;}
   throw Object.assign(error,{displayText:error.status===401||error.status===403?'Sign in as the owner of this Amplifier to manage linking.':'Could not load linked instances. Try Refresh links.'});
  }
 });}
 async function createOrChange(command,signal,retrying){
  const {route,body}=command;
  let response;
  try{response=await linkedInstancesRequest(route,body,signal);}
  catch(error){
   if(signal.aborted)throw error;
   if(isUnconfirmed(route,error,retrying)){
    resume.current=command;setPending(route);
    if(route==='join')return false;
    error.displayText='The result is not confirmed. Retry the same request before starting another change.';
   }else{
    resume.current=null;setPending(null);
    // The duplicate refusal does not identify a verified peer row.
    if(route==='join'&&isConflict(error,'link_already_linked')){
     setMode(null);
     error.displayText=repeatedLinkNotice;
    }else{
     error.displayText=(route==='join'&&joinErrors[error.code])||linkingErrors[error.code]||
      (route==='revoke'?'The link was not revoked. Refresh links and try again.':'Could not create an invitation for this address.');
    }
   }
   throw error;
  }
  if(signal.aborted)return;
  resume.current=null;setPending(null);
  if(route==='offer'){
   setOffer(response);setCopyNote('');
   if(visible.current&&document.hasFocus()&&hostNow()<response.expiresAt){
    try{await writeClipboardText(response.code);if(!signal.aborted)setCopyNote('Invitation copied.');}
    catch{if(!signal.aborted)setCopyNote('Could not copy automatically. Use Copy or select the invitation text.');}
   }
   return;
  }
  setMode(null);setOffer(null);setConfirm(null);
  setChecks(previous=>{const next={...previous};delete next[response.instanceId];return next});
  const text=route==='join'?'Amplifier verified the invitation and linked the instance.':'Amplifier revoked the link.';
  try{await refresh(signal);if(!signal.aborted)setResult({text});}
  catch{if(!signal.aborted)setResult({error:true,text:text+' Could not refresh the list. Use Refresh links.'});}
 }
 function change(route,args){
  if(resume.current)return Promise.resolve(false);
  return run(changeLabels[route],signal=>createOrChange({route,body:{commandId:crypto.randomUUID().replaceAll('-',''),...args}},signal,false));
 }
 function retry(){
  const command=resume.current;
  if(command)return run('Retrying the same request…',signal=>createOrChange(command,signal,true));
 }
 function check(link){
  return run('Checking availability…',async signal=>{
   try{
    const status=await linkedInstancesRequest('status',{instanceId:link.instanceId},signal);
    if(!signal.aborted)setChecks(previous=>({...previous,[link.instanceId]:status.availability==='online'?'Online at last check':'Offline at last check'}));
   }catch(error){
    if(!signal.aborted){
     if(error.code==='link_revoked'){
      // A remote denial is a status observation, not a local revoke
      // receipt. The server may still list the saved outgoing grant.
      setChecks(previous=>({...previous,[link.instanceId]:'Access was revoked or no longer authorized at last check'}));
      try{await refresh(signal);}catch{}
      throw Object.assign(Error(),{displayText:'Amplifier reported that access was revoked.'});
     }
    if(isConflict(error,'link_ambiguous')){
     // Status identifies the instance, not a particular grant or the host
     // that saw duplicates. Leave every grant unchanged.
     setChecks(previous=>({...previous,[link.instanceId]:ambiguousAvailability}));
     throw Object.assign(Error(),{displayText:`Could not check ${linkName(link)}. More than one link is active in this direction. Refresh links before reviewing which entries are extra.`});
    }
     setChecks(previous=>({...previous,[link.instanceId]:error.code==='link_unavailable'?'Unreachable at last check':'Could not check availability'}));
     throw Object.assign(Error(),{displayText:linkingErrors[error.code]||'Availability was not confirmed. Check the connection and try again.'});
    }
   }
  });
 }
 const toggle=next=>{setMode(mode===next?null:next);setOffer(null);setResult(null);setConfirm(null);};
 // Retain exact unconfirmed command identity when switching Settings sections,
 // but unmount invitation fields and camera whenever this page is not visible.
 if(!active)return null;
 return <section className="a-settings-section a-linked-instances" aria-label="Manage linked instances">
  <p>Link two Amplifiers to let one check whether the other is online. Links do not give access to chats, files, or controls.</p>
  {busy&&<p role="status">{busy}</p>}
  <Notice result={result}/>
  {pending==='join'&&<Notice result={{error:true,text:pendingJoinNotice}}/>}
  {pending&&<button type="button" className="a-soft" disabled={!!busy} onClick={retry}>Retry same request</button>}
  {notSupported&&<p role="status">Linking is not available on this Amplifier.</p>}
  {list&&<>
   {pending==='join'&&list.links.length>0&&<p className="a-caption">Links from the last refresh</p>}
   {list.links.length===0?(pending!=='join'&&<p>No links in the last loaded list.</p>):<ul className="a-link-list">
    {list.links.map(link=>{
     const matching=list.links.filter(other=>!other.revoked&&other.instanceId===link.instanceId&&other.direction===link.direction);
     const duplicate=!link.revoked&&matching.length>1;
     const availability=checks[link.instanceId];
     return <li key={link.grantId}>
     <div><strong>{linkName(link)}</strong>
      <p>{link.revoked?'Revoked':link.direction==='incoming'?'Can check this Amplifier’s status':'This Amplifier can check its status'}</p>
      {duplicate&&<p className="a-caption">Link ID: <code>{link.grantId}</code></p>}
      {!link.revoked&&link.direction==='outgoing'&&<>
       <p>{availability||'Availability not checked'}</p>
       {availability===ambiguousAvailability&&matching[0]===link&&<p className="a-caption">{duplicate
        ?'Compare these entries by Link ID. Revoke only the links you’ve identified as extra.'
        :'Only one matching link is listed here. Ask the other owner to review the entries for this Amplifier labeled “Can check this Amplifier’s status”.'}</p>}
      </>}
     </div>
     {!link.revoked&&<div className="a-link-actions">
      {link.direction==='outgoing'&&<button type="button" className="a-soft" disabled={!!busy||pending} onClick={()=>check(link)}>Check availability</button>}
      <button type="button" className="a-soft a-danger" disabled={!!busy||pending} onClick={()=>setConfirm(link.grantId)}>Revoke link</button>
     </div>}
     {!link.revoked&&confirm===link.grantId&&<div>
      <p>Revoke status access for {linkName(link)}{duplicate&&<> (link <code>{link.grantId}</code>)</>}?</p>
      <div className="a-link-actions">
       <button type="button" className="a-soft a-danger" disabled={!!busy||pending} onClick={()=>change('revoke',{grantId:link.grantId})}>Confirm revoke</button>
       <button type="button" className="a-soft" disabled={!!busy||pending} onClick={()=>setConfirm(null)}>Cancel</button>
      </div>
     </div>}
    </li>;
    })}
   </ul>}
   <div className="a-link-actions">
    <button type="button" className="a-primary" aria-expanded={mode==='offer'} disabled={!!busy||pending||!list.origins.length} onClick={()=>toggle('offer')}>Create invitation</button>
    <button type="button" className="a-soft" aria-expanded={mode==='join'} disabled={!!busy||pending} onClick={()=>toggle('join')}>Join with invitation</button>
    <button type="button" className="a-soft" disabled={!!busy||pending} onClick={load}>Refresh links</button>
   </div>
   {!list.origins.length&&<p className="a-caption">Creating an invitation requires a secure address configured for this Amplifier. You can still join with an invitation.</p>}
   {mode==='offer'&&<div className="a-link-offer">
    {!offer&&<><label>Share this Amplifier’s address <select value={selectedOrigin} disabled={!!busy||pending} onChange={event=>setOrigin(event.target.value)}>
     <option value="" disabled>Select an address</option>
     {list.origins.map(value=><option key={value} value={value}>{value}</option>)}
    </select></label>
    <button type="button" className="a-primary" disabled={!selectedOrigin||!!busy||pending} onClick={()=>change('offer',{origin:selectedOrigin})}>Create</button></>}
    {offer&&<><Offer offer={offer} copyNote={copyNote}/><div className="a-link-actions"><button type="button" className="a-soft" onClick={()=>setOffer(null)} disabled={!!busy||pending}>Done</button></div></>}
   </div>}
   {mode==='join'&&<Join disabled={!!busy||pending} onJoin={code=>change('join',{code})}/>}
  </>}
  {!list&&<button type="button" className="a-soft" disabled={!!busy} onClick={load}>Refresh links</button>}
  {list&&<RemoteSetup setup={remote} links={list.links}/>}
  {notSupported==='off'&&<p className="a-caption">To set up another computer, this one needs linked instances turned on (linked_instances, an HTTPS address in public_origins and local TLS; restart Amplifier after a change). If they are already on, open this page at that HTTPS address and sign in as the owner.</p>}
 </section>;
}