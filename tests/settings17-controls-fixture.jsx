// Settings17 controls only. All requests terminate at the private literal peer.
import React from 'react';
import {createRoot} from 'react-dom/client';
import {request} from '../src/api.js';
import {createStateStream} from '../src/state-stream.js';
import {DesktopReadiness} from '../src/desktop-readiness.jsx';
import {DecisionModelSettings} from '../src/decision-model-settings.jsx';
import {ExecutionLimits} from '../src/testing-execution-settings.jsx';
import {SettingsExperience} from '../src/settings-experience.jsx';
import {UpdateSettings} from '../src/updates.jsx';

const root=createRoot(document.getElementById('amp-one'));
const {kind,state:initial}=await request('/fixture/state');
function Scene(){
 const [state,setState]=React.useState(initial),[closed,setClosed]=React.useState(false);
 const send=async(action,args={},meta={})=>{
  const reply=await request('/api/actions',{method:'POST',body:{action,args,id:meta.id||crypto.randomUUID()}});
  if(action==='view.update')setState(old=>({...old,view:{...old.view,...args.patch}}));
  return reply;
 };
 const act=(name,args,meta={})=>send(name,args,meta).catch(error=>{if(meta.propagateError)throw error;window.publicErrors.push({message:error.message,status:error.status,requestPath:error.requestPath});return undefined});
 React.useEffect(()=>{
  const stream=createStateStream('/fixture/events',['sse']);
  stream.addEventListener('state',event=>{if(event.decodeError)throw event.decodeError;setState(event.data)});
  window.fixtureStream=stream;
  return()=>stream.close();
 },[]);
 window.currentState=state;
 window.fixtureUnmount=()=>root.unmount();
 if(closed)return <p data-closed>Settings closed</p>;
 if(kind==='capacity')return <div className="a-dialog"><SettingsExperience state={state} act={act} dispatch={send} open close={()=>setClosed(true)}/></div>;
 if(kind==='desktop')return <DesktopReadiness state={state} session={{id:'controls-chat'}} act={act}/>;
 if(kind==='decision')return <DecisionModelSettings state={state} act={act} navigate={()=>{throw Error('Unexpected decision navigation')}} onConnect={()=>{throw Error('Unexpected account connection')}}/>;
 if(kind==='execution')return <ExecutionLimits act={send} navigate={()=>{}}/>;
 return <UpdateSettings state={state} act={act}/>;
}
window.publicErrors=[];
root.render(<Scene/>);
window.fixtureReady=true;
