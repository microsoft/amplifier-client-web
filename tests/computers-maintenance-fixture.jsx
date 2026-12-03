// Current production components only; synthetic action transport rejects all
// actions except the bounded computers.* peer in computers-maintenance-browser.
import React from 'react';
import {createRoot} from 'react-dom/client';
import {ComputersProvider,ComputersSettings,ComputerPicker,ComputerDialogs,ComputerActivity} from '../src/computers.jsx';
import '../src/base.css';
import '../src/reference.css';
const root=createRoot(document.getElementById('root'));
function Fixture(){
 const [binding,setBinding]=React.useState({selected:'selected-chat',explicit:'explicit-chat'});
 const [draft,setDraft]=React.useState('Private unsent draft');
 window.fixtureBinding=value=>setBinding(value);
 const send=React.useCallback(async(action,args)=>{
  const response=await fetch('/fixture/actions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,args})});
  return response.json();
 },[]);
 return <main id="amp-one" data-theme-scheme="light" data-binding={JSON.stringify(binding)}>
  <label>Message<input aria-label="Message" value={draft} onChange={event=>setDraft(event.target.value)}/></label>
  <ComputersProvider state={{client:{historyScope:'synthetic-owner',hostInstanceId:'synthetic-host',id:'synthetic-browser'},selectedSessionId:binding.selected}} session={binding.explicit?{id:binding.explicit}:undefined} act={send} onShare={()=>{throw Error('Sharing is not exercised by this maintenance fixture')}}>
   <ComputersSettings/><ComputerPicker/><button type="button" id="next-focus">Next action</button><ComputerActivity/><ComputerDialogs/>
  </ComputersProvider>
 </main>;
}
root.render(<Fixture/>);
