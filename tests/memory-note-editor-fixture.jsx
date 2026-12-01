// Real RecallSettings with inert producer; no host/provider/file effects.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {RecallSettings} from '../src/recall.jsx';
import '../src/base.css';
import '../src/reference.css';
const probe={calls:[],hold:false,release:null,fail:false,refuse:false,switch:null,hide:null};window.memoryProbe=probe;
const note={id:'synthetic-memory',scope:'task',revision:1,text:'Synthetic picnic note to correct.',provenance:{origin:'fixture'},versions:[{revision:1,text:'Synthetic picnic note to correct.'}]};
async function dispatch(action,args){
 probe.calls.push({action,args});
 if(action==='memory.status')return{accepted:true,result:null};
 if(action==='memory.list')return{accepted:true,result:{items:[note],nextOffset:null}};
 if(action==='memory.read'){
  if(probe.hold)await new Promise(resolve=>probe.release=resolve);
  if(probe.fail)throw Error('Synthetic note read failed; note preserved.');
  if(probe.refuse)return{accepted:false,result:null};
  return{accepted:true,result:note};
 }
 if(action==='memory.update')return{accepted:false,result:null};
 throw Error('No synthetic action handler: '+action);
}
function Fixture(){const[sid,setSid]=useState('one'),[hidden,setHidden]=useState(false);probe.switch=setSid;probe.hide=setHidden;return <main id="amp-one" data-test-session={sid} style={{maxWidth:800,margin:'auto',padding:24}}><h1>Memory note edit fixture</h1><label>Unrelated draft<input aria-label="Unrelated draft" defaultValue="Keep this draft"/></label><button type="button" onClick={()=>setHidden(!hidden)}>Another chat panel</button><div hidden={hidden}><RecallSettings session={{id:sid}} act={dispatch}/></div></main>}
createRoot(document.getElementById('root')).render(<Fixture/>);
