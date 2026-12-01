// No application client or transport attached. Literal own private records only.
import React,{useLayoutEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ClosedDeliveryItems,useMessageOutbox,outboxMessages} from '../../src/message-outbox.jsx';
import {DictationButton} from '../../src/dictation-controls.jsx';
import '../../src/base.css';
import '../../src/reference.css';
const mode=new URLSearchParams(location.search).get('case')||'delivery';
const owner='next05-own-literal-chat',scope=JSON.stringify(['next05-fixture-host','/literal-own-workspace',owner]);
const entries=[
 {id:'next05-unknown',commandId:'next05-original-unknown',sessionId:owner,scope,text:'First literal uncertain request',
  attachmentIds:[],attachments:[],status:'unknown',closed:true,expectedConfigurationRevision:3,expectedInterruptionRevision:1},
 {id:'next05-failed',commandId:'next05-original-failed',sessionId:owner,scope,text:'Second literal not-sent request',
  attachmentIds:['next05-literal-file'],attachments:[{id:'next05-literal-file',name:'literal-reference.txt'}],
  status:'failed',closed:true,error:'Literal definite refusal',expectedConfigurationRevision:9,expectedInterruptionRevision:2},
];
window.next0507={calls:[],sourceWitness:{sessionId:owner,scope,kind:'LITERAL TEMPORARY PRECONDITION'},effects:[]};
sessionStorage.setItem('amplifier.messageOutbox.v1',JSON.stringify(entries));
function Delivery(){
 const box=useMessageOutbox();
 useLayoutEffect(()=>{
  window.next0507.snapshot=()=>({entries:structuredClone(box.current.current),
   visiblePending:outboxMessages([],box.current.current,owner,scope),sourceWitness:structuredClone(window.next0507.sourceWitness)});
 });
 return <section aria-label="Literal closed delivery recovery">
  <ClosedDeliveryItems entries={box.entries} sessionId={owner} scope={scope} reopen={id=>{
   window.next0507.calls.push({action:'local.reopen',id,source:{sessionId:owner,scope}});
   box.update(id,{closed:false});
  }}/>
 </section>;
}
function Dictation(){
 const [draft,setDraft]=useState('Typed literal message before dictation'),[disabled,setDisabled]=useState(false);
 const field=useRef(null),control=useRef(null);
 useLayoutEffect(()=>{
  window.next0507.snapshot=()=>({draft:field.current.value,
   selection:[field.current.selectionStart,field.current.selectionEnd,field.current.selectionDirection],
   disabled,controllerCurrent:!!control.current?.current});
  window.next0507.disable=()=>setDisabled(true);
 });
 return <section aria-label="Literal draft dictation">
  <label>Message Amplifier<textarea aria-label="Message Amplifier" ref={field} value={draft} onChange={event=>setDraft(event.target.value)}/></label>
  <DictationButton draft={draft} disabled={disabled} controlRef={control} onChange={value=>{
   window.next0507.calls.push({action:'local.draftChange',value});setDraft(value);
  }}/>
 </section>;
}
createRoot(document.getElementById('fixture')).render(
 <div id="amp-one" style={{display:'block',padding:20,minHeight:'100vh',boxSizing:'border-box'}} data-interface-detail="standard">
  <p>Literal standalone components — no real microphone, message sending or host connection.</p>
  <button type="button" aria-label="Keyboard start">Keyboard start</button>
  <main aria-label="NEXT05 and NEXT07 component">{mode==='delivery'?<Delivery/>:<Dictation/>}</main>
  <button type="button" aria-label="Keyboard end">Keyboard end</button>
 </div>);