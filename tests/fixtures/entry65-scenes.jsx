// Exact entry consumers with local literal state. No host actions or model transport.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {NewChatSetup} from '../../src/new-chat.jsx';
import {SetupJourney} from '../../src/setup-journey.jsx';
import '../../src/reference.css';
import '../../src/base.css';
import '../../src/setup-journey.css';
import '../../src/window-controls-overlay.css';
const mode=new URLSearchParams(location.search).get('mode')||'suggestions';
window.entry65Local={calls:[],chosen:[],mode};
function Fixture(){
 const [draft,setDraft]=useState('');
 if(mode==='journey'){
  const variant=new URLSearchParams(location.search).get('variant');
  const provider={id:'fixture',enabled:variant!=='disabled',authenticationRequired:variant==='auth',config:{default_model:'literal-model',chat_enabled:variant!=='decisions'}};
  return <div id="amp-one"><SetupJourney state={{view:{setupJourney:'connect'},setup:{providers:variant==='empty'?[]:[provider]}}} act={async(name,args)=>{window.entry65Local.calls.push({name,args});return {accepted:true}}} dispatch={async()=>{throw Error('Assistant must not run in this fixture')}}/></div>;
 }
 return <div id="amp-one"><NewChatSetup draft={draft} onChoose={mode==='suggestions-unavailable'?undefined:value=>{window.entry65Local.chosen.push(value);setDraft(value)}}/><label>Literal message draft<textarea aria-label="Literal message draft" value={draft} onChange={e=>setDraft(e.target.value)}/></label><button onClick={()=>setDraft('')}>Clear local draft</button></div>;
}
createRoot(document.getElementById('entry65-fixture')).render(<Fixture/>);
