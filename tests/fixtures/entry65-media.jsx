// Literal inert producers surround the real components/controllers; no App slice.
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ComputerVisualClient} from '../../src/voice-visual.js';
import {VoiceVisualControls,SharingIndicator} from '../../src/voice-visual.jsx';
import {VoiceClient} from '../../src/voice.js';
import {LiveChatActivity} from '../../src/work-shell.jsx';
import {VoiceWorkMessage} from '../../src/voice-work-message.jsx';
import {DictationButton,DictationSettings} from '../../src/dictation-controls.jsx';
import '../../src/base.css';
import '../../src/reference.css';
import '../../src/work-shell.css';
const mode=new URLSearchParams(location.search).get('surface')||'screen';
const h=window.mediaHarness={calls:[],requests:[],draftChanges:[],errors:[],effects:[]};
const g=window.mediaGuards;if(!g?.installed)throw Error('Before-mount fake media guards required');
function Screen(){
 const [visual,setVisual]=useState({status:'idle'}),[panel,setPanel]=useState(true),[error,setError]=useState('');
 const sid=useRef('media-chat-one'),client=useRef(null),grantSequence=useRef(0);
 if(!client.current)client.current=new ComputerVisualClient({getSession:()=>sid.current,onState:setVisual,
  request:async(path,options)=>{const body=options?.body;h.requests.push({path,body});g.fakeCalls.push({name:'literal.request',args:{path,body}});
   if(path.endsWith('/native/status'))return structuredClone(g.native);
   if(path.endsWith('/grant')){
    if(g.grantCancel)throw new DOMException('Literal native canceled','AbortError');
    if(g.grantReject)throw Error('Literal permission error');
    const grant={id:'literal-grant-'+(++grantSequence.current),callId:null,sessionId:body.sessionId,expiresAt:Date.now()/1000+900,source:body.source};
    if(g.grantHold)return new Promise(resolve=>g.resolveGrant=()=>resolve(grant));
    return grant;
   }return {revoked:true};}});
 const dispatch=async(action,args)=>{h.calls.push({action,args});
  if(action==='computer.visual.capture')await client.current.capture({id:'literal-capture',grantId:client.current.grant.id,sessionId:sid.current,callId:null});
  return {accepted:true};};
 useEffect(()=>{client.current.sync(null,true,{});return()=>client.current.dispose()},[]);
 useLayoutEffect(()=>{h.client=client.current;h.switch=id=>{sid.current=id;client.current.sync(null,true,{})};
  h.disconnect=()=>client.current.sync(null,false,{});
  h.snapshot=()=>({visual,sessionId:sid.current,panel,error,grant:client.current.grant,tracks:g.screenTracks.map(t=>({readyState:t.readyState,stops:t.stops}))});});
 return <><button onClick={()=>setPanel(!panel)}>Toggle controls</button>
  <SharingIndicator sessionId={sid.current} visual={visual} client={client} dispatch={dispatch} onError={e=>{h.errors.push(e.message);setError(e.message)}}/>
  {panel&&<VoiceVisualControls sessionId={sid.current} visual={visual} client={client} dispatch={dispatch} onError={e=>{h.errors.push(e.message);setError(e.message)}}/>}
  {error&&<p role="alert">{error}</p>}</>;
}
const literalMessage={id:'voice-result-one',role:'assistant',text:'Literal public result only',source:'amplifier',via:'call',inputId:'voice:literal',generationId:'literal-generation',privateChunks:['PRIVATE_CHUNK_MUST_NOT_RENDER'],response:{version:1,status:'completed',phase:'final',generationId:'literal-generation',finalMessageIds:['voice-result-one']}};
function Voice(){
 const [voice,setVoice]=useState({status:'idle'}),[work,setWork]=useState('working'),[error,setError]=useState('');
 const client=useRef(null),workStatus=useRef('working');workStatus.current=work;
 if(!client.current)client.current=new VoiceClient({onState:setVoice,onError:e=>{h.errors.push(e.message);setError(e.message)},timeouts:{health:60000,connect:60000,request:5000,close:200,closeFallback:50},
  request:async(path,options)=>{h.requests.push({path,body:options?.body});
   if(path.endsWith('/config'))return {available:true};
   if(path.endsWith('/connect')){if(g.connectMode==='reject')throw Error('Literal connect refused');if(g.connectMode==='hold')await new Promise(r=>g.resolveConnect=r);
    return {id:'literal-call',provider:'live',sdp:'v=0\n',model:'Literal voice model with a long public name',voice:'Literal voice'};}
   if(path.endsWith('/ready'))return {ready:true};
   if(path.endsWith('/end'))return {closed:true,finalized:true,workContinues:true};
   throw Error('Unexpected fake voice request '+path);}});
 const act=async(action,args={})=>{h.calls.push({action,args});
  if(action==='call.mute')return client.current.control(action,{...client.current.scope(),...args});
  if(action==='call.end')return client.current.end();
  if(action==='call.keepAwake')return client.current.setKeepAwake(args.enabled);
  if(action==='call.resumeAudio')return client.current.callAudio.resumePlayback();
  if(action==='conversation.stop'){if(args.sessionId!=='media-chat-one')throw Error('Wrong work target');setWork('stopping');if(g.stopReject){setWork('working');setError('Literal Stop work refused');return {accepted:false}}return {accepted:true};}
  throw Error('Unexpected action '+action);};
 useEffect(()=>()=>client.current.dispose(),[]);
 useLayoutEffect(()=>{h.client=client.current;h.start=()=>client.current.start({sessionId:'media-chat-one',attemptId:crypto.randomUUID()}).catch(e=>{h.errors.push(e.message);setError(e.message)});
  h.snapshot=()=>({voice,work,error,track:g.audioTracks.at(-1)?{enabled:g.audioTracks.at(-1).enabled,readyState:g.audioTracks.at(-1).readyState}:null});});
 return <><button onClick={()=>h.start()}>Start fake call</button>
  <LiveChatActivity voice={voice} callActive={!['idle','error','ended'].includes(voice.status)} callSession={{id:'media-chat-one',title:'Literal running work',status:work}} act={act}/>
  {error&&<p role="alert">{error}</p>}
  <VoiceWorkMessage message={literalMessage} session={{id:'media-chat-one'}} state={{view:{}}}><p>Literal public result only</p></VoiceWorkMessage></>;
}
function Dictation(){
 const [draft,setDraft]=useState('Typed draft'),field=useRef(null),control=useRef(null);
 useLayoutEffect(()=>{h.snapshot=()=>({draft,selection:[field.current.selectionStart,field.current.selectionEnd],listening:!!control.current?.current});});
 return <><DictationSettings/><label>Message Amplifier<textarea ref={field} value={draft} onChange={e=>setDraft(e.target.value)}/></label>
  <DictationButton draft={draft} controlRef={control} onChange={value=>{h.draftChanges.push(value);setDraft(value)}} disabled={false}/></>;
}
createRoot(document.getElementById('fixture')).render(<div id="amp-one" style={{display:'block',padding:16,minHeight:'100vh',boxSizing:'border-box'}}>
 <button type="button" aria-label="Keyboard start">Keyboard start</button><main aria-label="ED22 fake media">{mode==='screen'?<Screen/>:mode==='voice'?<Voice/>:<Dictation/>}</main><button type="button">Keyboard end</button></div>);
