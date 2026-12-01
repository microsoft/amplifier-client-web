// Synthetic client peer over a loopback HTTP sink. Never use an external account.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {FeedbackPanel} from '../src/feedback';
import {ConversationSharing} from '../src/conversation-library';
import {PublishingSettings} from '../src/publishing';
import {OutputSettings} from '../src/outputs';
import {ActivityPanel} from '../src/attention';
import {ConversationExport} from '../src/conversation-export.jsx';
import '../src/base.css';
import '../src/reference.css';
import '../src/settings-experience.css';

const messages=[{id:'m1',role:'user',text:'Synthetic picnic plan'},{id:'m2',role:'assistant',text:'Bring sandwiches.'}];
const initial=()=>({selectedSessionId:'review-chat',client:{id:'synthetic-review-client',historyScope:'synthetic-account',hostInstanceId:'synthetic-host'},view:{feedbackDraft:{title:'Synthetic report',body:'Only deliberately entered fixture text.',category:'bug',includeDiagnostics:false,attachments:[]}},sessions:[{id:'review-chat',title:'Synthetic review chat',messages}],feedback:{requests:[],followups:[]}});
function App(){
 const [surface,setSurface]=useState('feedback'),[state,setState]=useState(initial),[mounted,setMounted]=useState(true),[mode,setMode]=useState('success');
 window.reviewFixture={state,surface,reset:()=>{setState(initial());setMounted(true);setMode('success')},show:value=>{setSurface(value);setMounted(true)},unmount:()=>setMounted(false),mode:setMode,
  seedActivity:()=>setState(s=>({...s,attention:{items:[
   {id:'update-uncertain',fingerprint:'occurrence-1',title:'Synthetic update failed',detail:'Fixture failure; recovery unverified',actionRequired:true,dispositionOccurrence:'occurrence-1',occurrences:1},
   {id:'feedback-review',fingerprint:'feedback-fp',title:'Review synthetic feedback',requestId:'unknown-report'},
   ...Array.from({length:12},(_,n)=>({id:'completion:'+n,fingerprint:'fp'+n,title:'Finished '+n,completedAt:n}))
  ]}})),
  seedFollowup:()=>setState(s=>({...s,view:{...s.view,feedbackFollowupDraft:{feedbackId:'report-1',body:''}},feedback:{...s.feedback,requests:[{requestId:'report-1',title:'Synthetic original report',status:'submitted',url:'/synthetic-issue/1'}]}}))};
 async function act(action,args){
  const response=await fetch('/review-action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,args,mode})});
  const receipt=await response.json();
  if(receipt.patch)setState(s=>({...s,...receipt.patch,view:{...s.view,...receipt.patch.view},feedback:{...s.feedback,...receipt.patch.feedback,...(receipt.patch.feedback?.followups?{followups:[...receipt.patch.feedback.followups,...(s.feedback.followups||[]).filter(row=>!receipt.patch.feedback.followups.some(next=>next.requestId===row.requestId))]}:{})}}));
  if(!response.ok||receipt.accepted!==true)throw Object.assign(Error(receipt.error||'Synthetic request failed'),{status:response.status});
  if(action==='view.update')setState(s=>({...s,view:{...s.view,...args.patch}}));
  if(action==='feedback.submit')setState(s=>({...s,feedback:{...s.feedback,requests:[{...args,status:mode==='unknown'?'unknown':'submitted',message:mode==='unknown'?'Delivery remains unknown. Nothing was resent.':'Feedback sent to synthetic local sink.',url:'/synthetic-issue/1'},...s.feedback.requests]}}));
  if(action==='attention.read')setState(s=>({...s,attention:{...s.attention,items:s.attention.items.map(row=>args.fingerprints[row.id]===row.fingerprint?{...row,read:true}:row)}}));
  return receipt;
 }
 return <main id="amp-one" style={{maxWidth:900,margin:'auto',padding:16}}><h1>Synthetic feedback and sharing review</h1><p>No GitHub account, public publication or real user data.</p>
  <nav aria-label="Fixture surfaces">{['feedback','sharing','publishing','outputs','activity','export'].map(value=><button key={value} onClick={()=>setSurface(value)}>{value}</button>)}</nav>
  <label>Unrelated draft<input aria-label="Unrelated draft" defaultValue="Preserve focus here"/></label>
  {mounted&&(surface==='feedback'?<FeedbackPanel state={state} act={act}/>:surface==='sharing'?<ConversationSharing session={state.sessions[0]} state={state} act={act}/>:surface==='publishing'?<PublishingSettings session={state.sessions[0]} act={act}/>:surface==='activity'?<ActivityPanel state={state} act={act}/>:surface==='export'?<ConversationExport session={state.sessions[0]} state={state} act={act}/>:<OutputSettings session={state.sessions[0]} state={state} act={act}/>)}
 </main>;
}
createRoot(document.getElementById('root')).render(<App/>);
