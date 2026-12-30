// Real composer/hook/settings with synthetic action responses, no host.
import React,{useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Lightbulb} from 'lucide-react';
import {MarkdownComposer,SuggestionButton} from '../../src/markdown-composer.jsx';
import {useTranscriptSuggestion} from '../../src/use-transcript-suggestion.jsx';
import {ChatHelpersSettings} from '../../src/chat-helpers-settings.jsx';
import {focusComposerFromSurface} from '../../src/composer.js';
import {visibleView} from '../../src/api.js';
import '../../src/reference.css';
import '../../src/compact-composer.css';
import '../../src/settings-everyday.css';
import '../../src/transcript-suggestion.css';
import '../../src/action-feedback.css';

const fixtureMetadata={info:{config_fields:[]},configSchema:{fields:[{id:'reasoning_effort',choices:['low','medium','high'],requires_model:true}]}};
const providers=[
 {id:'sol',displayName:'OpenAI API',module:'provider-openai',enabled:true,sharedCatalogKey:'sol-key'},
 {id:'chatgpt',displayName:'ChatGPT Plan',module:'provider-openai-chatgpt',enabled:true,config:{auth_mode:'chatgpt_plan'},sharedCatalogKey:'chatgpt-key'},
];
const initialHelpers={
 autoName:true,
 continuousRenaming:false,
 suggestedMessages:true,
 mode:'auto',
 provider:null,
 model:null,
 effort:null,
 suggestionPrompt:null,
 defaultSuggestionPrompt:'Default helper instruction.',
 resolved:{provider:'sol',providerDisplayName:'OpenAI API',model:'gpt-6-luna',effort:null,basis:'provider-fast',configured:true},
 revision:'rev-1',
};
const initialState={
 client:{hostInstanceId:'fixture',historyScope:'a'.repeat(64)},
 configurationRevision:1,
 selectedSessionId:'one',
 view:{},
 settings:{chatHelpers:initialHelpers},
 modelCatalogs:{
  'sol-key':{phase:'ready',supported:true,provenance:'provider-api',sharedCatalogKey:'sol-key',models:['gpt-6-luna','gpt-6.1-sol'],metadata:fixtureMetadata},
  'chatgpt-key':{phase:'ready',supported:true,provenance:'provider-api',sharedCatalogKey:'chatgpt-key',models:['gpt-5.4-mini','gpt-5.4'],metadata:fixtureMetadata},
 },
 sessions:[
  {id:'one',status:'idle',messages:[{id:'user1',role:'user',text:'An earlier request.'},{id:'answer1',role:'assistant',text:'A visible answer.'}]},
  {id:'two',status:'idle',messages:[{id:'answer2',role:'assistant',text:'A second visible answer.'}]},
  {id:'three',status:'idle',messages:[{id:'answer3',role:'assistant',text:'A third visible answer.'}]},
  {id:'slow',status:'idle',messages:[{id:'answer4',role:'assistant',text:'A fourth visible answer.'}]},
 ],
};

function App(){
 const [state,setState]=useState(initialState);
 const [draft,setDraft]=useState('');
 const [composing,setComposing]=useState(false);
 const editorRef=useRef(null);
 const calls=useRef([]);
 const sequence=useRef(1);
 const live=useRef(null);
 live.current={...state,view:{...state.view,draft}};

 const slowOutcome=useRef(null);
 const act=useRef(async(action,args={})=>{
  calls.current.push({action,args});
  if(action==='providers.chatHelpers'){
   return {accepted:true,result:{chatHelpers:live.current.settings.chatHelpers,providers}};
  }
  if(action==='providers.configureChatHelpers'){
   const prev=live.current.settings.chatHelpers;
   const next={...prev,...args,revision:'rev-'+(++sequence.current)};
   if(args.mode==='auto'){
    next.provider=null;next.model=null;
    next.resolved={provider:'sol',providerDisplayName:'OpenAI API',model:'gpt-6-luna',effort:next.effort||null,basis:'provider-fast',configured:true};
   }else if(args.mode==='custom'){
    const row=providers.find(p=>p.id===args.provider);
    next.resolved={provider:args.provider,providerDisplayName:row?.displayName||args.provider,model:args.model,effort:next.effort||null,basis:'custom',configured:true};
   }
   setState(current=>({...current,configurationRevision:current.configurationRevision+1,settings:{...current.settings,chatHelpers:next}}));
   return {accepted:true,result:{chatHelpers:next,providers}};
  }
  if(action==='session.suggestion.request'||action==='session.suggestion.status'){
   if(args.sessionId==='slow'){
    const settled=slowOutcome.current;
    if(!settled)return {accepted:true,result:{sessionId:'slow',requestId:args.requestId,status:'pending',suggestion:null,sourceKey:'src:slow',error:null,reused:false}};
    return {accepted:true,result:{sessionId:'slow',requestId:args.requestId,status:settled.status,suggestion:settled.suggestion??null,sourceKey:'src:slow',error:null,reused:false}};
   }
   if(action==='session.suggestion.request'){
    if(args.manual&&typeof args.draft==='string'&&args.draft.trim()){
     const declined=Array.isArray(args.declined)?args.declined:[];
     const text=declined.length===0
      ?'Refined draft:\n\n- Keep tests green\n- Add [docs](https://example.com)'
      :declined.length===1
       ?'Alternative draft:\n\nPlease tighten the API and keep tests green.'
       :'Alternative draft:\n\nPlease tighten the API and keep tests green.';
     return {accepted:true,result:{sessionId:args.sessionId??null,requestId:args.requestId,status:'ready',suggestion:text,sourceKey:null,error:null,reused:false}};
    }
    const declined=Array.isArray(args.declined)?args.declined:[];
    const baseText=args.sessionId==='one'
     ?'**literal** follow-up'
     :args.sessionId==='three'
      ?'Proceed with the implementation plan, update the mobile composer touch controls so suggestions can be accepted or dismissed with one tap, verify all layout checks on narrow screens, and prepare the release once every automated test suite passes cleanly.'
      :'Second chat follow-up';
    const text=declined.length>0?`Alternative for ${args.sessionId} (#${declined.length+1})`:baseText;
    return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'ready',suggestion:text,sourceKey:'src:'+args.sessionId,error:null,reused:false}};
   }
  }
  return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'idle'}};
 }).current;

 const suggestion=useTranscriptSuggestion({state:live.current,supported:true,act,blocked:false,draftBlocked:false,draft,connected:true,composing,pollMs:40});
 window.suggestionFixture={
  snapshot:()=>({draft,calls:calls.current,selectedSessionId:live.current.selectedSessionId,chatHelpers:live.current.settings.chatHelpers,pending:suggestion.pending}),
  select:(id,initialDraft='')=>{setDraft(initialDraft);setState(current=>({...current,selectedSessionId:id}));},
  resolveSlow:(status,suggestionTextValue=null)=>{slowOutcome.current=status?{status,suggestion:suggestionTextValue}:null;},
  visibleView:(options={})=>visibleView(document.getElementById('amp-one'),'fixture',options),
 };

 return <div className="a-compact-composer" style={{padding:24}}>
  <div className="a-compose-surface" data-part="composer-surface" style={{padding:'16px 20px'}} onMouseDown={event=>focusComposerFromSurface(event,editorRef.current)}>
   <div className="a-compose-writing">
    <MarkdownComposer
     key={state.selectedSessionId??'new-chat'}
     editorRef={editorRef}
     value={draft}
     onChange={value=>setDraft(value)}
     onSend={()=>{}}
     suggestion={suggestion.ghost}
     draftSuggestion={suggestion.draftSuggestion}
     suggestionNotice={suggestion.notice}
     onSuggestionSupersede={suggestion.supersede}
     onComposing={setComposing}
    />
   </div>
   <div className="a-compose-end">
    <SuggestionButton button={suggestion.button} onTrigger={suggestion.trigger} onFocusEditor={()=>editorRef.current?.focus()}/>
    <button type="button" className="a-send" aria-label="Send message">Send</button>
   </div>
  </div>
  <div style={{marginTop:32}}>
   <ChatHelpersSettings state={live.current} act={act}/>
   <button type="button" className="a-icon" aria-label="Ordinary busy action" aria-busy="true" data-part="ordinary-busy-button"><Lightbulb/></button>
  </div>
 </div>;
}

createRoot(document.getElementById('fixture')).render(<App/>);
