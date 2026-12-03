// Synthetic host for browser UX checks, never a computer/device implementation.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ComputersProvider,ComputerPicker,ComputerDialogs,ComputerActivity,ComputersSettings} from '../src/computers.jsx';
import '../src/reference.css';
function Fixture(){
 const client={historyScope:'synthetic-installation-owner',hostInstanceId:'synthetic-host',id:'synthetic-browser'};
 const [state,setState]=useState({client,selectedSessionId:'a'}),[draft,setDraft]=useState(''),[settings,setSettings]=useState(false);
 window.setComputerFixture=report=>setState({client,selectedSessionId:report.sessionId,computers:report});
 async function act(action,args,options){
  if(action==='view.update'){setSettings(true);return {accepted:true}}
  const response=await fetch('/fixture/actions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,args,...(options?.id?{id:options.id}:{})})});
  const result=await response.json();if(!response.ok||result.accepted===false)throw Error(result.error||'Fixture request failed');return result;
 }
 return <ComputersProvider state={state} session={{id:state.selectedSessionId}} act={act} onShare={()=>{window.fixtureSharedWithActivation=navigator.userActivation.isActive}}><main id="amp-one" style={{minHeight:'100vh',padding:24,maxWidth:800,margin:'auto'}}><h1>Computers fixture</h1><ComputerActivity/><label>Message<textarea aria-label="Message" value={draft} onChange={e=>setDraft(e.target.value)} style={{width:'100%'}}/></label><ComputerPicker/><button type="button" onClick={()=>setSettings(!settings)}>Settings</button>{settings&&<ComputersSettings/>}<ComputerDialogs/></main></ComputersProvider>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
