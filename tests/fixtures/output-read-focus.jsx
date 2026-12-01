// Real Canvas disclosure and output controls with an inert, deferred host.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {CanvasOverviewSection} from '../../src/canvas-overview-state';
import {OutputSettings} from '../../src/outputs';
import '../../src/base.css';
import '../../src/reference.css';
import '../../src/canvas-workspace.css';

const calls=[],pending=new Map(),unexpected=[];
function act(action,args){
 calls.push({action,args});
 if(!['outputs.list','outputs.read'].includes(action)){
  unexpected.push(action);
  throw Error(`Unexpected fixture action: ${action}`);
 }
 return new Promise((resolve,reject)=>pending.set(calls.length,{resolve,reject}));
}

function Fixture(){
 const [id,setId]=useState('synthetic-a');
 const state={client:{historyScope:'synthetic-account',hostInstanceId:'synthetic-host'}};
 window.outputFixture={calls,unexpected,pending:()=>[...pending.keys()],finish(number,receipt,failure){
  const request=pending.get(number);
  pending.delete(number);
  if(failure)request.reject(Error(failure));else request.resolve(receipt);
 }};
 return <main id="amp-one" style={{height:'100vh',overflow:'auto',padding:16,boxSizing:'border-box'}}>
  <h2>Canvas fixture</h2>
  <label>Outside draft<textarea/></label>
  <button type="button" onClick={()=>setId('synthetic-b')}>Switch fixture chat</button>
  <CanvasOverviewSection id="review" title="Outputs & review">
   <OutputSettings session={{id}} state={state} act={act}/>
  </CanvasOverviewSection>
 </main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
