// Only literal synthetic notices and in-memory controlled effect receipts.
import React,{useState,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {ActivityPanel,ReadWhenVisible} from '../../src/attention.jsx';
import '../../src/base.css';import '../../src/reference.css';import '../../src/action-feedback.css';
const notice=(id,patch={})=>({id,title:'Synthetic '+id,fingerprint:'fp-'+id,...patch});
const failure=notice('failure',{actionRequired:true,dispositionOccurrence:'occurrence-one',occurrences:1,detail:'Recovery remains unknown.'});
function stateFor(scene){
 const base={view:{},attention:{items:[]},notificationSettings:{completionBadge:false},actionStatus:{},updates:{diagnostics:{failureDispositions:[]}}};
 if(scene==='ACT.04')base.attention.items=[failure];
 if(scene==='ACT.05')base.attention.items=[...Array.from({length:501},(_,i)=>notice('batch-'+i)),notice('excluded',{reviewable:false}),notice('information',{informational:true})];
 if(scene==='ACT.06'){base.attention.items=[...Array.from({length:11},(_,i)=>notice('reviewed-'+i,{read:true})),...Array.from({length:11},(_,i)=>notice('news-'+i,{informational:true}))];base.updates.diagnostics.failureDispositions=[{id:'closed-one',target:'updates:failure',at:1,occurrences:1}];}
 if(scene==='ACT.07')base.attention.items=[notice('chat',{sessionId:'literal-chat'}),notice('report',{requestId:'literal-report'}),notice('settings',{section:'advanced',page:'repair'})];
 if(scene==='ACT.09-failure')base.attention.items=[{...failure,read:true}];
 return base;
}
function Fixture(){
 const scene=new URLSearchParams(location.search).get('scene')||'ACT.04';
 const [state,setState]=useState(()=>stateFor(scene)),[routing,setRouting]=useState(''),control=useRef({calls:[],behavior:'ok',resolve:null});window.activity55=control.current;
 Object.assign(control.current,{getState:()=>state,newOccurrence:()=>setState(s=>({...s,attention:{items:s.attention.items.map(row=>({...row,dispositionOccurrence:'occurrence-two',occurrences:2}))}})),seed:()=>setState(stateFor(scene)),mode:value=>control.current.behavior=value,append:()=>setState(s=>({...s,attention:{items:[...s.attention.items,notice('arrival')]}})),release:()=>{control.current.resolve?.();control.current.resolve=null;},completePreference:(id,phase)=>setState(s=>({...s,notificationSettings:{completionBadge:phase==='ready'},actionStatus:{'notifications.save':{commandId:id,phase,error:phase==='error'?'Synthetic save refused':undefined}}}))});
 const act=React.useCallback(async(action,args)=>{
  control.current.calls.push({action,args:structuredClone(args)});
  if(control.current.behavior==='hold'){await new Promise(resolve=>control.current.resolve=resolve)}
  if(control.current.behavior==='refuse')throw Error('Synthetic target/refusal404');
  if(action==='updates.failureDisposition'){
   if(args.expectedOccurrence!==state.attention.items[0]?.dispositionOccurrence)throw Error('Synthetic newer occurrence');
   if(control.current.behavior==='malformed')return {accepted:true,result:{status:'succeeded',recoveryVerified:true}};
   setState(s=>({...s,attention:{items:s.attention.items.filter(r=>r.id!==args.id||r.dispositionOccurrence!==args.expectedOccurrence)},updates:{diagnostics:{failureDispositions:[{id:'closed',at:1,target:args.id,occurrences:1}]}}}));return {accepted:true,result:{status:'acknowledged-uncertainty',recoveryVerified:false}};
  }
  if(action==='attention.read'){setState(s=>({...s,attention:{items:s.attention.items.map(row=>args.ids.includes(row.id)&&args.fingerprints[row.id]===row.fingerprint?{...row,read:true}:row)}}));return {accepted:true,result:{read:args.ids}}}
  if(action==='notifications.save')return {accepted:true,operationId:'synthetic-notifications-command'};
  if(action==='session.select'){setRouting('chat:'+args.id);return {accepted:true,result:{id:args.id}}}
  if(action==='view.update'){setState(s=>({...s,view:{...s.view,...args.patch}}));setRouting('panel:'+args.patch.panel);return {accepted:true}}
  throw Error('Unexpected synthetic effect '+action);
 },[state.attention.items]);
 return <main id="amp-one" data-theme-scheme="light"><div className="a-dialog wide"><h1>Synthetic Activity {scene}</h1><output aria-label="Synthetic routing">{routing}</output><button type="button" aria-label="Unrelated fixture control">Unrelated fixture control</button><ActivityPanel state={state} act={act}/>{scene==='ACT.08'&&<ReadWhenVisible item={{id:'read-visible',title:'Readable synthetic notice',fingerprint:'visible-one'}} act={act}><p>Readable synthetic notice</p></ReadWhenVisible>}</div></main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
