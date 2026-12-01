import React,{useLayoutEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ChatPages,chatPageTitles} from '../../src/chat-pages';
import '../../src/base.css';
import '../../src/unified.css';
import '../../src/reference.css';
import '../../src/settings-experience.css';

const calls=[],held=new Map(),settled=[],unexpected=[];
async function act(action,args){
 calls.push({action,args});
 if(action==='memory.status')return {accepted:true,result:null};
 if(!['memory.list','task.get','schedule.list'].includes(action)){
  unexpected.push(action);
  throw Error(`Unexpected fixture action: ${action}`);
 }
 const result=await new Promise(resolve=>held.set(calls.length,{action,resolve}));
 settled.push(action);
 return result;
}

function Fixture(){
 const [page,open]=useState(null),[owner,setOwner]=useState('synthetic-a');
 const [draft,setDraft]=useState('');
 const session={id:owner,title:owner,status:'idle',workspace:'/synthetic',messages:[],workers:[],schedules:[]};
 const state={client:{hostInstanceId:'inert-host'},view:{},runtimeControl:{}};
 window.readFixture={calls,settled,unexpected,held:()=>[...held.keys()],switchChat:()=>setOwner('synthetic-b'),
  release(id,response){const request=held.get(id);held.delete(id);request.resolve(response)}};
 useLayoutEffect(()=>{if(page)document.getElementById('fixture-close').focus()},[page,owner]);
 return <div id="amp-one">
  <label>Unsent chat draft<textarea value={draft} onChange={e=>setDraft(e.target.value)}/></label>
  <button type="button" onClick={()=>open('chat-advanced')}>Open Advanced</button>
  {page&&<div className="a-overlay"><section role="dialog" aria-modal="true" aria-labelledby="fixture-heading" className="a-dialog wide">
   <header className="a-dialog-head"><h2 id="fixture-heading">{chatPageTitles[page]||'Other dialog'}</h2><button id="fixture-close" type="button" onClick={()=>open(null)}>Close panel</button></header>
   {page==='other'?<input aria-label="Other dialog field"/>:<ChatPages key={owner} page={page} state={state} session={session} act={act} open={open}/>}
  </section></div>}
  <button type="button" onClick={()=>open('other')}>Open other dialog</button>
 </div>;
}

createRoot(document.getElementById('root')).render(<Fixture/>);