// One explicitly inert consumer fixture. Actual HTTP/API and native SSE feed
// real owning components; only this file's literal producer records mutations.
import React from 'react';
import {createRoot} from 'react-dom/client';
import {AIConnections} from '../src/ai-connections.jsx';
import {ProviderSettings} from '../src/setup.jsx';
import {DeviceSignIn} from '../src/device-sign-in.jsx';
import {ChatGPTSignInChoice} from '../src/chatgpt-sign-in.jsx';
import {ModelSelect} from '../src/model-select.jsx';
import {ConfigurationBoundary,createProviderEditorRevisions} from '../src/configuration-scope.jsx';
import {SettingsLayoutContext} from '../src/settings-layout.jsx';
import {SettingsDraftProvider,useSettingsDrafts} from '../src/settings-drafts.jsx';
import {applyStateDelta} from '../src/state-transport.js';
import {request} from '../src/api.js';
const root=createRoot(document.getElementById('fixture'));
let state,kind,target,generation=0;
const revisions=createProviderEditorRevisions();
window.localCalls=[];
window.receivedACKs=[];
const inFlight=new Set();
window.quiesceFixture=async()=>{while(inFlight.size)await Promise.allSettled([...inFlight])};
const local=(name,value)=>window.localCalls.push({name,...(value===undefined?{}:{value})});
async function send(action,args={},meta={}){
 const pending=request('/api/actions',{method:'POST',body:{action,args}});
 inFlight.add(pending);
 let result;try{result=await pending}finally{inFlight.delete(pending)}
 if(result.operationId)window.receivedACKs.push(result.operationId);
 return result;
}
function Frame(){
 const renderedRevision=state.revision,renderedGeneration=generation;
 React.useEffect(()=>{queueMicrotask(()=>{window.committed={revision:renderedRevision,generation:renderedGeneration}})},[renderedRevision,renderedGeneration]);
 const ownerRef=React.useRef(null),drafts=useSettingsDrafts({ownerRef});
 const [choice,setChoice]=React.useState('chatgpt_codex'),[welcome,setWelcome]=React.useState(false),[model,setModel]=React.useState(state.fixtureModel||'');
 const navigate=page=>local('navigate',page);
 return <SettingsLayoutContext.Provider value={{compact:false,active:state.fixtureActive!==false,footer:null}}>
  <SettingsDraftProvider value={drafts.context}>
   <main ref={ownerRef} tabIndex={-1} data-settings-focus-scope="settings17-ai" data-generation={generation}>
    <button id="anchor" onClick={()=>local('anchor')}>Fixture anchor</button>
    {kind==='signin'?<><ChatGPTSignInChoice mode={choice} onChange={setChoice}/><DeviceSignIn login={state.fixtureLogin} busy={state.fixtureBusy||false} onCancel={()=>local('cancel')} onRetry={()=>local('retry')} onEnablePlan={()=>local('enable-plan')} onWelcomeDismiss={()=>{local('welcome');setWelcome(true)}} welcomeDismissed={welcome}/></>:
     kind==='model'?<ModelSelect id="fixture-model" label="Model" value={model} entry={state.fixtureCatalog} state={state} act={send} onChange={setModel}/>:
     <ConfigurationBoundary state={revisions.project(state)} target={target} act={send}>{props=>kind==='provider'?<ProviderSettings {...props} navigate={navigate}/>:<AIConnections {...props} navigate={navigate} onReturnToChat={()=>local('return-chat')}/>}</ConfigurationBoundary>}
    <button onClick={async()=>{if(await drafts.confirmClose())local('leave')}}>Leave fixture</button>
   </main>
   {drafts.dialog}
  </SettingsDraftProvider>
 </SettingsLayoutContext.Provider>;
}
function paint(){root.render(<Frame key={generation}/>)}
window.mountFixture=(next,nextKind,nextTarget={kind:'global'})=>{
 state=next;kind=nextKind;target=nextTarget;generation++;window.localCalls=[];window.receivedACKs=[];revisions.observe(state);paint();return generation;
};
window.inspectFixture=()=>({state,localCalls:window.localCalls});
window.closeFixture=()=>{stream.close();root.unmount();window.fixtureClosed=true};
const stream=new EventSource('/fixture/events');
stream.addEventListener('state-delta',event=>{
 const delta=JSON.parse(event.data);
 if(!state)return;
 state=applyStateDelta(state,delta);revisions.observe(state,{delta});paint();
});
stream.onopen=()=>window.streamReady=true;
window.fixtureReady=true;
