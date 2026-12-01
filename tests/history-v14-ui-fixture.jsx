// Literal synthetic inputs only. This imports production UI/model/projection, not App.
import React,{useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {DestinationHistory} from '../src/destination-history.jsx';
import {createDestinationHistory} from '../src/destination-history.js';
import {visibleView} from '../src/api.js';
import '../src/reference.css';
import '../src/work-shell.css';

export const leaves=['T03','T04','T07','T09','T14','T16','T19','T21','T22','T23','T42','T45'];
const entries=[
 {key:'chronological-a1',kind:'chat',id:'private-id-alpha',label:'PRIVATE_LITERAL_ALPHA',workspaceLabel:'Literal project'},
 {key:'chronological-b1',kind:'chat',id:'private-id-beta',label:'PRIVATE_LITERAL_BETA',workspaceLabel:'Literal project'},
 {key:'chronological-a2',kind:'chat',id:'private-id-alpha',label:'PRIVATE_LITERAL_ALPHA',workspaceLabel:'Literal project'},
 {key:'chronological-c1',kind:'chat',id:'private-id-gamma',label:'PRIVATE_LITERAL_GAMMA',workspaceLabel:'Literal project'},
];
const base={ready:true,pending:false,entries,cursor:2,current:entries[2],recent:[entries[2],entries[3],entries[1]],backKey:entries[1].key,forwardKey:entries[3].key,detached:false,memoryOnly:false};
const storage={getItem:()=>null,setItem(){},removeItem(){}};
const frame=(i,route)=>({revision:i+1,client:{historyScope:'literal-scope',hostInstanceId:'literal-host'},...route});
function large(){
 let n=0;const model=createDestinationHistory({storage:()=>storage,key:()=>`literal-visit-${n++}`});
 const label='界éΩ'.repeat(53)+'界'; // exactly 160 UTF-16 code units, no surrogate truncation
 for(let i=0;i<30;i++){
  const workspace=i===2||i===3;
  model.observe(frame(i,{selectedSessionId:workspace?null:`literal-chat-${i}`,view:workspace?{workSurface:'workspace',workWorkspaceId:`literal-workspace-${i}`,workWorkspaceTab:i===2?'files':'work'}:{workSurface:'chat'},sessions:workspace?[]:[{id:`literal-chat-${i}`,title:i<2?label:`Literal chat ${i}`,workspaceId:`literal-project-${i%2}`}],workspaces:workspace?[{id:`literal-workspace-${i}`,name:label}]:[{id:`literal-project-${i%2}`,name:`Literal project ${i%2}`}]}),{baseline:i===0});
 }
 return model.snapshot();
}
function tabMismatch(){
 const row={key:'literal-work-visit',kind:'workspace',id:'literal-tab-project',tab:'work',label:'Literal tab project'};
 const model=createDestinationHistory({storage:()=>({...storage,getItem:()=>JSON.stringify({version:1,scope:'literal-scope',entries:[row],cursor:0,recent:[row]})})});
 model.observe(frame(0,{view:{workSurface:'workspace',workWorkspaceId:row.id,workWorkspaceTab:'files'},workspaces:[{id:row.id,name:row.label}]}),{baseline:true});
 return model.snapshot();
}
function App(){
 const [state,setState]=useState(base),[disabled,setDisabled]=useState(false),[version,setVersion]=useState(0);
 const local=useRef(null),revision=useRef(0);
 const route=row=>({view:{workSurface:'chat'},selectedSessionId:row.id,sessions:entries.map(({id,label})=>({id,title:label}))});
 window.calls??=[];window.keyEvents??=[];window.holds??=[];
 window.fixture={
  configure(kind,patch={}){
   window.calls=[];window.keyEvents=[];
   local.current=null;revision.current=0;let memory;
   if(kind==='memory'){
    let key=0;
    local.current=createDestinationHistory({storage:()=>({getItem(){throw Error('literal storage unavailable')},setItem(){throw Error('literal storage unavailable')},removeItem(){throw Error('literal storage unavailable')}}),key:()=>`memory-visit-${key++}`,changed:setState});
    for(const row of entries)local.current.observe(frame(revision.current++,route(row)),{baseline:revision.current===1});
    memory=local.current.snapshot();
   }
   const next=kind==='memory'?memory:kind==='large'?large():kind==='tab-mismatch'?tabMismatch():kind==='first'?{...base,cursor:0,current:entries[0],backKey:null,forwardKey:entries[1].key}:kind==='detached'?{...base,detached:true,current:null,backKey:entries[2].key}:kind==='empty'?{...base,recent:[]}:kind==='all-current'?{...base,recent:[entries[2]]}:kind==='null'?null:base;
   setState(next?{...next,...patch}:null);setDisabled(false);setVersion(v=>v+1);
  },
  patch(patch){setState(s=>({...s,...patch}))},
  disabled:setDisabled,
  body(){document.activeElement?.blur()},
  disconnectOpener(){
   const old=document.querySelector('[aria-label="Back in navigation history"]');
   const clone=old.cloneNode(true);old.replaceWith(clone);
   window.disconnectedOpener=old;return !old.isConnected;
  },
  projection(){return visibleView(document.getElementById('amp-one'),'literal-client')},
  snapshot:()=>state,
 };
 const record=(kind,key)=>{
  window.calls.push({kind,key});
  if(local.current){
   const selected=kind==='recent'?local.current.beginRecent(key):local.current.begin(key);
   if(!selected)return Promise.resolve(false);
   const next=frame(revision.current++,route(selected));
   local.current.observe(next);
   local.current.finish({accepted:true,hostInstanceId:'literal-host',stateRevision:next.revision});
   return selected.confirmed;
  }
  return Promise.resolve(false);
 };
 return <div data-history-fixture-version={version}><div className="a-work-header"><DestinationHistory key={version} history={state} disabled={disabled} onVisit={key=>record('visit',key)} onRecent={key=>record('recent',key)}/></div><button id="outside">Literal outside focus</button><p id="public-sentinel">Literal public projection sentinel</p></div>;
}
document.addEventListener('keydown',e=>window.keyEvents?.push({key:e.key,shift:e.shiftKey,trusted:e.isTrusted}));
document.addEventListener('contextmenu',e=>window.holds?.push({type:'contextmenu',trusted:e.isTrusted}));
createRoot(document.getElementById('fixture')).render(<App/>);