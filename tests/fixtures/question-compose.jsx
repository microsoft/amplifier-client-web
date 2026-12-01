// Synthetic component peer only. No actual host state, human text or providers.
import React,{useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Questions} from '../../src/questions.jsx';
import {MarkdownComposer} from '../../src/markdown-composer.jsx';
import {ComposerReturnSettings} from '../../src/composer-return-preference.jsx';
import {attachClient,clientId,confirmAuthenticationBaseline,authenticationBoundary,request,captureReviewMutation,assertReviewMutationCurrent} from '../../src/api.js';
import {useChatFileDrop} from '../../src/chat-file-drop.js';
import '../../src/reference.css';
import '../../src/questions.css';

const initialQuestion=(id,options=[])=>({id,prompt:'Synthetic question '+id,dependency:'',required:true,status:'pending',revision:1,contentRevision:1,allowFreeText:true,options});
function Fixture(){
 const [source,setSource]=useState({host:'fixture-host',client:clientId,history:'fixture-history',session:'fixture-chat'});
 const [questions,setQuestions]=useState([initialQuestion('one'),initialQuestion('two',[{id:'keep',label:'Keep option'}])]);
 const [draft,setDraft]=useState('Ordinary chat draft'),[document,setDocument]=useState(null),[normalSends,setNormalSends]=useState(0),[normalFiles,setNormalFiles]=useState(0);
 const editorRef=useRef(null),calls=useRef([]),latest=useRef(),postGate=useRef(null),heldDispatches=useRef([]),normalSendIntent=useRef(0);latest.current=source;
 const chatDrop=useChatFileDrop({ownerKey:JSON.stringify(source),enabled:true,onFiles:files=>setNormalFiles(value=>value+files.length),onError:()=>{}});
 async function dispatch(action,args,meta={}){
  const captured=source;
  const authClient=value=>({id:value.client,hostInstanceId:value.host,historyScope:value.history});
  const authentication=captureReviewMutation(action,authClient(captured));
  calls.current.push({action,sessionId:args.sessionId,questionId:args.questionId||args.id,commandId:meta.id});
  const run=(async()=>{
   if(postGate.current)await postGate.current.promise;
   assertReviewMutationCurrent(authentication,authClient(latest.current));
   const receipt=await request('/api/actions',{method:'POST',body:{action,args,id:meta.id,source:captured}});
   if(action==='question.answer'&&latest.current===captured&&receipt.result?.question)setQuestions(current=>current.map(q=>q.id===args.id?receipt.result.question:q));
   return receipt;
  })();
  if(postGate.current)heldDispatches.current.push(run.then(()=>true,()=>false));
  return run;
 }
 window.questionFixture={
  snapshot:()=>({normalLength:draft.length,normalSends,normalSendIntent:normalSendIntent.current,normalFiles,calls:calls.current.map(row=>({...row})),pending:questions.filter(q=>q.status==='pending').map(q=>q.id)}),
  source:patch=>{
   const next={...source,...patch};setSource(next);
   confirmAuthenticationBaseline({hostInstanceId:next.host,historyScope:next.history},authenticationBoundary().generation);
   setQuestions([initialQuestion('one'),initialQuestion('two',[{id:'keep',label:'Keep option'}])]);
  },
  holdPost:()=>{heldDispatches.current=[];let release;postGate.current={promise:new Promise(resolve=>release=resolve),release:()=>release()};},
  releasePost:async()=>{postGate.current?.release();postGate.current=null;return await Promise.all(heldDispatches.current);},
  changeAccount:async()=>{
   const next=await request('/question-peer/auth',{method:'POST',body:{}});
   await request('/api/state'); // Actual API observes a changed authentication header.
   setSource(current=>({...current,history:next.historyScope}));
  },
  ready:()=>confirmAuthenticationBaseline({hostInstanceId:latest.current.host,historyScope:latest.current.history},authenticationBoundary().generation),
 };
 // The real App supplies a-chat-shell, which owns AttachmentStrip sizing.
 // Keep this finite scene scrollable rather than dropping the shared context.
 return <div id="amp-one" className="a-chat-shell a-conversation" {...chatDrop.handlers} style={{display:'block',overflow:'auto',padding:20,maxWidth:760,margin:'auto'}}>
  <ComposerReturnSettings/>
  <Questions session={{id:source.session,questions}} state={{client:{id:source.client,hostInstanceId:source.host,historyScope:source.history}}} dispatch={dispatch}/>
  <Questions session={{id:source.session,questions}} state={{client:{id:source.client,hostInstanceId:source.host,historyScope:source.history}}} dispatch={dispatch} history/>
  <section aria-label="Ordinary chat"><MarkdownComposer value={draft} document={document} onChange={(text,doc)=>{setDraft(text);setDocument(doc)}} onSend={()=>{normalSendIntent.current++;setNormalSends(value=>value+1)}} onFiles={files=>setNormalFiles(value=>value+files.length)} editorRef={editorRef}/></section>
 </div>;
}
await attachClient();
confirmAuthenticationBaseline({hostInstanceId:'fixture-host',historyScope:'fixture-history'},authenticationBoundary().generation);
createRoot(document.getElementById('fixture-root')).render(<Fixture/>);