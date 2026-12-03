import React from 'react';

const guide='https://github.com/microsoft/amplifier-unified/blob/main/docs/RESET.md';
// This page reads the connected host. It never starts a replacement from the
// process being repaired, and viewer OS/browser details choose no installer.
export function InstallationRepair({state,act}){
 const host=state.client?.hostInstanceId;
 const [request,setRequest]=React.useState(null),[requesting,setRequesting]=React.useState(false),[error,setError]=React.useState('');
 const owner=React.useRef(null),dispatch=React.useRef(act);
 dispatch.current=act;
 async function read(current){
  if(!current||owner.current!==current||current.requesting)return;
  const id=crypto.randomUUID();current.id=id;current.requesting=true;
  setRequest({host:current.host,id});setRequesting(true);setError('');
  try{
   const result=await dispatch.current('maintenance.repairInfo',{}, {id,propagateError:true});
   if(owner.current!==current||current.id!==id)return;
   if(result?.accepted!==true)throw Error('Read was not accepted.');
  }catch{
   if(owner.current===current&&current.id===id)setError('Could not check this installation. Nothing was repaired. You can check again or open the repair guide.');
  }finally{
   current.requesting=false;
   if(owner.current===current&&current.id===id)setRequesting(false);
  }
 }
 React.useEffect(()=>{
  const current=host?{host,requesting:false}:null;owner.current=current;
  setRequest(null);setError('');setRequesting(false);
  if(current)void read(current);
  return()=>{if(owner.current===current)owner.current=null};
 },[host]);
 const value=state.maintenance?.repairInfo;
 const info=value?.schemaVersion===1&&request?.host===host&&value.hostInstanceId===host&&value.commandId===request.id?value:null;
 const status=state.actionStatus?.['maintenance.repairInfo'];
 const failed=!!request&&status?.commandId===request.id&&status?.phase==='error';
 const waiting=!!host&&!info&&!error&&!failed;
 return <section data-part="installation-repair" aria-labelledby="installation-repair-heading">
  <h4 id="installation-repair-heading">Repair Amplifier</h4>
  <p>Reinstall the app’s program files while keeping your chats, settings, and saved AI accounts.</p>
  {waiting&&<p role="status">Checking the connected computer…</p>}
  {info&&<>
   <p>Repair applies to <strong>{info.hostLabel||'the connected computer'}</strong>, where this Amplifier is running.</p>
   <p role="status">{info.message}</p>
   {info.status==='available'&&info.command&&<details><summary>For a terminal or remote server</summary><p>Run this command on {info.hostLabel||'the connected computer'}:</p><pre className="a-state-view">{info.command}</pre><p>The command asks you to confirm the repair. If the app command is damaged, use the installer instead.</p></details>}
  </>}
  {(error||failed)&&<p role="alert">{error||'Could not check this installation. Nothing was repaired. Open the repair guide or check again.'}</p>}
  <div className="a-dialog-actions">
   <a className="a-primary" href={guide} target="_blank" rel="noopener noreferrer">Open repair guide</a>
   <button type="button" className="a-soft" data-action="maintenance.repairInfo" disabled={!host||requesting} onClick={()=>read(owner.current)}>Check again</button>
  </div>
 </section>;
}
