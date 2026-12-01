// No host connection. Only exact in-memory read vocabulary is implemented.
import React from 'react';
import {createRoot} from 'react-dom/client';
import {CoordinationPanel,RelatedWork} from '../../src/coordination.jsx';
import '../../src/base.css';
import '../../src/reference.css';

const mode=new URLSearchParams(location.search).get('mode')||'related';
sessionStorage.clear();
window.i06={calls:[],emissions:[],resultMode:'valid',navigation:[]};
const ok=result=>({accepted:true,result});
const peer=(id,title='Same visible title')=>({target:{sessionId:id},title,kind:'root',status:'idle'});
const response=(revision,text)=>({status:'sealed',kind:'result',outcome:'success',qualified:true,responseRevision:revision,
 text,terminalMessageId:'terminal-A-'+revision,artifactVerification:'not_requested',references:[]});
const request=id=>({requestId:id,senderSessionId:'own',target:{sessionId:id==='exact-A'?'peer-A':'peer-B',title:'Recorded '+id},
 messageId:'submitted-'+id,delivery:'accepted',response:response(1,'Context-only '+id)});
const exact=revision=>({receipt:{...request('exact-A'),response:response(revision,'Inspected report A/'+revision)},
 revisions:[{...response(2,'Earlier original report A/2'),qualified:false},response(revision,'Inspected report A/'+revision)],
 detail:'Exact saved request A / revision '+revision,
 returnState:{subscription:{registered:true,status:'waiting'},response:{status:'sealed',outcome:'success'},
 qualification:{status:'qualified'},observation:{coverage:'bounded'}}});
function emit(action,args,value){
 window.i06.emissions.push({action,args,value:structuredClone(value)});
 return value;
}
let waiting=null;
async function dispatch(action,args={},meta={}){
 window.i06.calls.push({action,args});
 if(action==='coordination.context')return emit(action,args,ok({workspace:'/inert-i06',requests:mode==='results'?[request('exact-A'),request('exact-B')]:[]}));
 if(action==='coordination.list'){
  const page=args.includeWorkers===false?
   args.offset?{items:[peer('A','Updated stable A'),peer('B')],nextOffset:null}:{items:[peer('A'),peer('C')],nextOffset:20}:
   {items:[peer('A','Watch A')],nextOffset:null,truncated:true};
  return emit(action,args,ok(page));
 }
 if(action==='assignment.read')return emit(action,args,ok({assignment:null}));
 if(action==='coordination.wait')return new Promise((resolve,reject)=>{
  waiting=value=>{waiting=null;resolve(emit(action,args,ok({errors:[],targets:[{...peer('A','Watch A'),nextCursor:value.cursor,results:value.results}]})))};
  meta.signal.addEventListener('abort',()=>{waiting=null;reject(Object.assign(Error('Read aborted'),{name:'AbortError'}))},{once:true});
 });
 if(action==='coordination.result'){
  const mode=window.i06.resultMode;
  const value=mode==='refused'?{accepted:false,error:'Inert exact-result refusal'}:
   mode==='missing'?{accepted:true}:mode==='array'?ok([]):mode==='empty'?ok({}):
   mode==='foreign'?ok({...exact(9),receipt:{...request('exact-B'),response:response(9,'FOREIGN report B/9')}}):
   mode==='unknown'?ok({receipt:{...request('exact-A'),response:null,delivery:'unknown'},
    detail:'Original request admission remains unknown',returnState:{subscription:{registered:true,status:'waiting'},
     response:{status:'absent'},qualification:{status:'unknown'}}}):
   ok(exact(mode==='newer'?4:3));
  return emit(action,args,value);
 }
 if(action==='coordination.read')return emit(action,args,ok({message:{role:'assistant',sessionId:args.sessionId,
  text:'Original saved body '+args.messageId,id:args.messageId}}));
 throw Error('Inert fixture refuses '+action);
}
function release(which){
 if(!waiting)throw Error('No pending read to emit');
 if(which===1)waiting({cursor:'cursor-1',results:[{id:'R1',text:'Exact first report'},
  {id:'R1',text:'Duplicate same-emission ID'}, {id:'R2',text:'Exact first report'}]});
 else waiting({cursor:'cursor-2',results:[{id:'R1',text:'Duplicate later ID'}, {id:'R3',text:'Distinct third report'}]});
}
createRoot(document.getElementById('fixture')).render(
 <div id="amp-one" data-interface-detail="standard" style={{display:'block',padding:16,boxSizing:'border-box',minHeight:'100vh'}}>
  <p>I06 · real components / inert read producer · no actual work</p>
  <button type="button" aria-label="Keyboard start">Keyboard start</button>
  <main aria-label="I06 coordination" style={{maxWidth:900,margin:'auto'}}>
   {mode==='watch'?<CoordinationPanel dispatch={dispatch} sessionId="own" expectedWorkspace="/inert-i06"/>:
    <RelatedWork dispatch={dispatch} sessionId="own" expectedWorkspace="/inert-i06"
     onOpenChat={async id=>{window.i06.navigation.push(id);return {accepted:false,error:'Inert navigation refused; current view kept.'}}}/>}
  </main>
  {mode==='watch'?<aside aria-label="Inert producer controls">
   <button onClick={()=>release(1)}>Emit first report read</button><button onClick={()=>release(2)}>Emit second report read</button>
  </aside>:mode==='results'?<label>Next inert exact response<select aria-label="Next inert exact response" defaultValue="valid" onChange={e=>window.i06.resultMode=e.target.value}>
   {['valid','refused','missing','array','empty','foreign','newer','unknown'].map(value=><option key={value}>{value}</option>)}
  </select></label>:null}
 </div>);