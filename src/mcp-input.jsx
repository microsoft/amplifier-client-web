import React,{useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {request,authenticationBoundary,onAuthenticationChange} from './api';
import {elicitationFields,initialElicitationValues,collectElicitation,elicitationLink,elicitationIdentity,urlConsentMatches} from './mcp-input.js';
import './interaction-card.css';
import './mcp-input.css';

const inputPath=id=>`/api/smart-tools/operations/${encodeURIComponent(id)}/input`;
const pending=value=>value?.status==='pending';

// Private request details and answers live only in this mounted component. Never
// put them in operation results, question answers, view state or browser storage.
export function McpInput({operation,serverName,requestInput=request}){
 const input=operation.pendingInput;
 if(!input)return null;
 return <InputLifetime key={elicitationIdentity(operation,input)} operation={operation} input={input} serverName={serverName} requestInput={requestInput}/>;
}

function InputLifetime(props){
 // Settlement is not a replacement prompt. Keep the original pending instance
 // until its response settles; a new pending revision still starts fresh.
 const [revision,setRevision]=useState(props.input.revision);
 if(pending(props.input)&&props.input.revision!==revision)setRevision(props.input.revision);
 return <Input key={pending(props.input)?props.input.revision:revision} {...props}/>;
}

function Input({operation,input,serverName,requestInput}){
 const [details,setDetails]=useState(null),[values,setValues]=useState({}),[errors,setErrors]=useState({}),[error,setError]=useState(''),[busy,setBusy]=useState(false),[locked,setLocked]=useState(false),[localStatus,setLocalStatus]=useState(null),[authChanged,setAuthChanged]=useState(false);
 const [readback,setReadback]=useState(null);
 const [openedHere,setOpenedHere]=useState(false);
 const popupRef=useRef(null);
 const closePopup=()=>{popupRef.current?.close();popupRef.current=null;};
 const prefix=useId(),form=useRef(null),heading=useRef(null),trigger=useRef(null),focus=useRef(false),active=useRef(true),flight=useRef(false),epoch=useRef(0),authentication=useRef(authenticationBoundary().generation);
 const current=useRef({operation,input});current.current={operation,input};
 const interaction=useRef(0),statusTarget=useRef(null);
 useLayoutEffect(()=>{
  active.current=true;
  const moved=()=>{interaction.current++;};
  for(const type of ['focusin','pointerdown','keydown'])document.addEventListener(type,moved,true);
  const off=onAuthenticationChange(()=>{epoch.current++;closePopup();setDetails(null);setValues({});setErrors({});setReadback(null);setAuthChanged(true);setLocked(true);});
  return()=>{active.current=false;epoch.current++;closePopup();off();for(const type of ['focusin','pointerdown','keydown'])document.removeEventListener(type,moved,true);};
 },[]);
 useLayoutEffect(()=>{
  const requested=focus.current;
  if(requested&&!busy){
   focus.current=null;
   if(requested.interaction===interaction.current&&(document.activeElement===requested.origin||document.activeElement===document.body))
    (requested.destination==='status'?statusTarget:heading).current?.focus();
  }
 },[details,busy,localStatus,readback]);
 const stillCurrent=token=>active.current&&epoch.current===token&&authentication.current===authenticationBoundary().generation;
 const terminalStatus=value=>['completed','declined','cancelled','expired'].includes(value);
 const status=readback?.revision>input.revision?readback.status:terminalStatus(input.status)?input.status:terminalStatus(localStatus)?localStatus:pending(input)?localStatus||input.status:input.status;
 useEffect(()=>{
  if(!pending(input)){setValues({});setErrors({});setDetails(null);setLocked(true);}
 },[input.status]);
 const currentPending=()=>pending(current.current.input)&&!localStatus&&!readback&&!authChanged&&authentication.current===authenticationBoundary().generation;
 const inspect=async()=>{
  if(flight.current||authChanged)return;
  flight.current=true;setBusy(true);setError('');
  const token=++epoch.current,focusWas={origin:document.activeElement,interaction:interaction.current};
  try{
   const response=await requestInput(`${inputPath(operation.id)}?${new URLSearchParams({inputId:input.id,revision:String(input.revision)})}`);
   if(!stillCurrent(token))return;
   const found=response?.input,latest=current.current.input;
   if(!found||found.id!==latest.id||found.mode!==latest.mode||!Number.isInteger(found.revision)||found.revision<Math.max(latest.revision,readback?.revision||0)||
    ['serverOrigin','requestOrigin'].some(key=>latest[key]!=null&&found[key]!==latest[key])||
    pending(found)&&(found.revision!==latest.revision||!pending(latest)))throw Error('This request changed. Open the current request before responding.');
   if(!pending(found)){
    if(!['accepted','opened','pendingexternal','completed','declined','cancelled','expired','submitted'].includes(found.status))throw Error('The request status is not supported. Check the originating tool.');
    focus.current={...focusWas,destination:'status'};setReadback({status:found.status,revision:found.revision});setLocalStatus(found.status);setLocked(true);setValues({});setDetails(null);return;
   }
   // A read never re-enables an uncertain answer or replaces its user's draft.
   if(!details){
    let fields=[],link;
    if(found.mode==='form')fields=elicitationFields(found.requestedSchema);
    else if(found.mode==='url')link=elicitationLink(found.url,{allowLoopbackHttp:found.allowLoopbackHttp===true});
    else throw Error('This information request is not supported.');
    setDetails({...found,fields,link});setValues(initialElicitationValues(fields));
    focus.current={...focusWas,destination:'heading'};
   }
  }catch(caught){if(stillCurrent(token))setError(caught.message||'The request could not be read.');}
  finally{flight.current=false;if(stillCurrent(token))setBusy(false);}
 };
 const respond=async(action)=>{
  if(flight.current||locked||!currentPending())return;
  let content;
  if(action==='accept'){
   if(details?.mode!=='form')return;
   const result=collectElicitation(details.fields,values);
   setErrors(result.errors);
   if(!result.valid){
    const first=Object.keys(result.errors)[0];
    [...(form.current?.querySelectorAll('[data-field]')||[])].find(element=>element.dataset.field===first)?.focus();
    return;
   }
   content=result.content;
  }
  const attempt={action,identity:elicitationIdentity(operation,input),input:{...input},link:details?.link};
  let popup;
  if(action==='open'){
   if(details?.mode!=='url')return;
   // Open an inert tab during the gesture, then navigate only after the host
   // records consent. Disown its opener before any external page is loaded.
   popup=window.open('about:blank','_blank');
   if(!popup){setError('Allow this site to open a new tab, then try Open website again. Nothing was sent.');return;}
   popupRef.current=popup;
   popup.opener=null;
   const meta=popup.document.createElement('meta');meta.name='referrer';meta.content='no-referrer';popup.document.head.append(meta);
  }
  flight.current=true;setBusy(true);setError('');
  const token=++epoch.current,focusWas={origin:document.activeElement,interaction:interaction.current};
  try{
   const result=await requestInput(inputPath(operation.id),{method:'POST',body:{requestId:crypto.randomUUID(),inputId:input.id,revision:input.revision,action,...(content===undefined?{}:{content})}});
   if(!stillCurrent(token)){popup?.close();return;}
   if(result?.accepted!==true)throw Object.assign(Error('The response could not be confirmed. Check its status; it was not sent again.'),{unconfirmed:true});
   if(action==='open'){
    if(!urlConsentMatches(attempt,current.current.operation,current.current.input,result))throw Object.assign(Error('The website request changed after consent. Nothing was opened. Check the request status.'),{unconfirmed:true});
    if(popup.closed)throw Object.assign(Error('The website tab closed before it could open. Consent was recorded; check the request status.'),{unconfirmed:true});
    const link=popup.document.createElement('a');link.href=attempt.link.href;link.rel='noopener noreferrer';link.referrerPolicy='no-referrer';
    popup.document.body.append(link);link.click();popupRef.current=null;popup=null;setOpenedHere(true);
   }
   setLocalStatus(action==='decline'?'declined':action==='cancel'?'cancelled':action==='open'?'opened':'accepted');
   focus.current={...focusWas,destination:'status'};
   setValues({});setErrors({});setDetails(null);setLocked(true);
  }catch(caught){
   popup?.close();
   if(popupRef.current===popup)popupRef.current=null;
   if(stillCurrent(token)){
    // A rejected request may be edited; an uncertain mutation cannot be replayed.
    if(caught.unconfirmed||caught.accepted!==false)setLocked(true);
    setError(caught.message||'The response could not be confirmed. Check its status; it was not sent again.');
   }
  }finally{flight.current=false;if(stillCurrent(token))setBusy(false);}
 };
 const dismiss=()=>respond('cancel');
 const fieldControl=field=>{
  const id=`${prefix}-${encodeURIComponent(field.name)}`,hint=field.description?`${id}-hint`:undefined,message=Object.hasOwn(errors,field.name)?errors[field.name]:undefined;
  const value=Object.hasOwn(values,field.name)?values[field.name]:undefined,change=value=>{setValues(current=>({...current,[field.name]:value}));setErrors(current=>Object.fromEntries(Object.entries(current).filter(([name])=>name!==field.name)));};
  const props={id,'data-field':field.name,'aria-invalid':!!message||undefined,'aria-describedby':[hint,message?`${id}-error`:null].filter(Boolean).join(' ')||undefined,'aria-required':field.required||undefined,disabled:busy||locked};
  let control;
  if(field.schema.type==='array')control=<div role="group" aria-labelledby={`${id}-label`}>{field.options.map((option,index)=><label key={option.value}><input {...props} id={`${id}-${index}`} type="checkbox" checked={Array.isArray(value)&&value.includes(option.value)} onChange={event=>change(event.target.checked?[...(Array.isArray(value)?value:[]),option.value]:(value||[]).filter(item=>item!==option.value))}/>{option.label}</label>)}</div>;
  else if(field.options)control=<select {...props} value={value===undefined?'':String(field.options.findIndex(option=>option.value===value))} onChange={event=>change(event.target.value===''?undefined:field.options[Number(event.target.value)]?.value)}><option value="">Choose…</option>{field.options.map((option,index)=><option key={option.value} value={String(index)}>{option.label}</option>)}</select>;
  else if(field.schema.type==='boolean')control=<select {...props} value={String(value??'')} onChange={event=>change(event.target.value)}><option value="">Choose…</option><option value="true">Yes</option><option value="false">No</option></select>;
  else control=<input {...props} type={['integer','number'].includes(field.schema.type)?'number':field.schema.format==='email'?'email':field.schema.format==='date'?'date':'text'} step={field.schema.type==='integer'?1:'any'} min={field.schema.minimum} max={field.schema.maximum} autoComplete="off" value={value??''} onChange={event=>change(event.target.value)}/>;
  return <div className="a-mcp-input-field" key={field.name}><label id={`${id}-label`} htmlFor={field.schema.type==='array'?undefined:id}>{field.label}{field.required&&<small>Required</small>}</label>{hint&&<p id={hint}>{field.description}</p>}{control}{message&&<p id={`${id}-error`} role="alert">{message}</p>}</div>;
 };
 const statusText=authChanged?'Sign in again before opening this request. Private input has been cleared.':['opened','pendingexternal'].includes(status)?(openedHere?'Website opened with your consent. Completion has not yet been confirmed.':'Website consent recorded. Completion has not yet been confirmed.'):status==='submitted'?'Response submitted to the task. Waiting for the provider’s next update.':status==='accepted'?(operation.task?'Response recorded. Continue tool work to send the answered inputs.':'Response sent to the tool. Waiting for its next update.'):status==='declined'?'Request declined. No answer was sent.':status==='cancelled'?'Information request cancelled. This does not confirm that tool work stopped.':status==='expired'?'This information request expired.':status==='completed'?'The provider confirmed this step is complete.':null;
 return <section className="a-mcp-input a-interaction-card" data-attention={!statusText?'pending':undefined} aria-label="Tool information request" data-operation-id={operation.id} data-input-id={input.id} data-private="true">
  <p className="a-caption">Requested by <strong>{serverName||operation.serverId||'Connected tool'}</strong></p>
  <p className="a-mcp-input-origin">{input.serverOrigin}{input.requestOrigin&&input.requestOrigin!==input.serverOrigin&&<> · Request origin: {input.requestOrigin}</>}</p>
  {statusText?<p ref={statusTarget} tabIndex={-1} role="status">{statusText}</p>:!details?<button ref={trigger} type="button" className="a-primary" disabled={busy||authChanged} onClick={inspect}>{busy?'Loading request…':'Provide information'}</button>:<>
   <h4 ref={heading} tabIndex={-1}>Information requested</h4>
   <p className="a-mcp-input-message">{details.message}</p>
   {details.mode==='url'?<>
    <p>Open <strong>{details.link.hostname}</strong> in a separate tab. Enter credentials only on the provider’s website, never in chat.</p>
    <p className="a-mcp-input-url" dir="ltr">{details.link.fullUrl}</p>
    {details.link.warning&&<p role="note">{details.link.warning}</p>}
    <button type="button" className="a-primary" disabled={busy||locked||!pending(input)} onClick={()=>respond('open')}>{busy?'Recording consent…':'Open website'}</button>
   </>:<form ref={form} noValidate onSubmit={event=>{event.preventDefault();respond('accept')}}>
    <p className="a-caption">Review your answers before sending them to this tool. Do not enter passwords, access tokens or payment credentials.</p>
    {details.fields.map(fieldControl)}
    <button type="submit" className="a-primary" disabled={busy||locked||!pending(input)}>{busy?'Sending response…':'Send response'}</button>
   </form>}
  </>}
  {!statusText&&<div className="a-dialog-actions"><button type="button" className="a-soft" disabled={busy||locked||!pending(input)} onClick={()=>respond('decline')}>Decline</button><button type="button" className="a-link" disabled={busy||locked||!pending(input)} onClick={dismiss}>Cancel request</button></div>}
  {error&&<p role="alert">{error}</p>}
  {(error||locked&&['accepted','opened','pendingexternal'].includes(status))&&!authChanged&&<button type="button" className="a-link" disabled={busy} onClick={inspect}>{busy?'Checking status…':'Check request status'}</button>}
  {locked&&!statusText&&<p role="status">Delivery is unconfirmed. Check the request status; your response will not be sent again.</p>}
 </section>;
}