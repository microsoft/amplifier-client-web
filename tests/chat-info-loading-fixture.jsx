import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ChatPages} from '../src/chat-pages.jsx';
import '../src/base.css';
import '../src/reference.css';
const probe={pending:{},calls:[],opened:[],show:null};window.infoProbe=probe;
const dispatch=(action,args)=>{probe.calls.push({action,args});if(action==='session.inspect')return new Promise((resolve,reject)=>probe.pending[args.id]={resolve,reject});return Promise.resolve({accepted:true})};
function Fixture(){
 const[id,setId]=useState(new URLSearchParams(location.search).get('chat')||'one');probe.show=setId;
 const session={id,status:id==='failed'?'error':'idle',workspace:'/synthetic/'+id,
  ...(['healthy','failed'].includes(id)?{runtimeSessionId:'synthetic-runtime-'+id,bundle:'synthetic:bundle',createdAt:1700000000}:{}),
  ...(id==='failed'?{failure:{category:'provider',summary:'Synthetic service unavailable',guidance:'Review the saved problem before continuing.'},error:'Synthetic recorded failure'}:{}),
  ...(id==='external'?{externalAgent:{id:'synthetic-agent',label:'Project assistant',sessionId:'synthetic-agent-session'}}:{})};
 return <main id="amp-one" data-session={id} style={{padding:24,maxWidth:760,margin:'auto'}}><h1>Chat information loading fixture</h1><label>Unrelated draft<input aria-label="Unrelated draft" defaultValue="Preserve me"/></label><ChatPages page="session-details" state={{view:{}}} session={session} act={dispatch} open={page=>probe.opened.push(page)}/></main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
