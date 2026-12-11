// Production private-input/task components with a finite synthetic HTTP peer.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {McpOperation} from '../../src/mcp-tasks.jsx';
import {McpSkills} from '../../src/mcp-skills.jsx';
import {McpEvents,McpSubscriptions} from '../../src/mcp-events.jsx';
import {visibleView} from '../../src/api.js';
import '../../src/base.css';
import '../../src/reference.css';
import '../../src/settings-experience.css';

const calls=[],inputs=new Map(),batches=[];
let projectPartialAnswer,releasePartialUpdate,projectUrlConsent,releaseUrlConsent,holdUrlReply=false;
const form={id:'input-form',revision:1,mode:'form',status:'pending',serverOrigin:'https://provider.example',requestOrigin:'https://provider.example'};
const operation={id:'operation-form',revision:1,serverId:'fixture',sessionId:'chat',status:'input_required',pendingInput:form,continuation:{status:'input_required'}};
inputs.set(form.id,{...form,message:'Please provide your contact details. https://not-a-link.example',requestedSchema:{type:'object',properties:{name:{type:'string',title:'Display name',minLength:2},age:{type:'integer',title:'Age',minimum:0},yes:{type:'boolean',title:'Include summary'},colors:{type:'array',title:'Colors',minItems:1,items:{anyOf:[{const:'red',title:'Red'},{const:'blue',title:'Blue'}]}}},required:['name','yes','colors'],additionalProperties:false}});
const originalFetch=window.fetch.bind(window);let delayRead=null,failPost=false,postUnknown=false;
window.fetch=async(path,options={})=>{
 if(!String(path).startsWith('/api/smart-tools/operations/'))return originalFetch(path,options);
 const url=new URL(path,location.origin),method=options.method||'GET';
 const body=options.body?JSON.parse(options.body):null;
 calls.push({path,method,body});
 if(method==='GET'){
  if(delayRead)await delayRead;
  const value=inputs.get(url.searchParams.get('inputId'));
  const found=value?.status==='pending'?value:Object.fromEntries(Object.entries(value||{}).filter(([key])=>!['message','requestedSchema','url'].includes(key)));
  return new Response(JSON.stringify({input:found}),{status:200});
 }
 if(postUnknown)throw TypeError('Synthetic network failure');
 if(failPost)return new Response(JSON.stringify({accepted:false,error:'Review the highlighted fields.'}),{status:422});
 const value=inputs.get(body.inputId);
 const status=body.action==='open'?'opened':body.action==='accept'?'accepted':body.action==='cancel'?'cancelled':'declined';
 const updated={...value,status,...(body.inputId.startsWith('partial-')||body.action==='open'?{revision:value.revision+1}:{})};
 inputs.set(body.inputId,updated);
 if(body.inputId.startsWith('partial-'))projectPartialAnswer?.(body.inputId,status);
 const {message,requestedSchema,url:privateUrl,...publicInput}=updated;
 if(body.action==='open'){
  // Match the real host's publication-before-response ordering. The browser
  // regression may hold this response until it has observed the new revision.
  projectUrlConsent?.(publicInput);
  if(holdUrlReply)await new Promise(resolve=>releaseUrlConsent=()=>{holdUrlReply=false;resolve()});
 }
 return new Response(JSON.stringify({accepted:true,input:publicInput,...(body.action==='open'?{url:privateUrl}:{})}),{status:200});
};
function Fixture(){
 const [op,setOp]=useState(operation),[other,setOther]=useState(false);
 const [eventOperations,setEventOperations]=useState([]);
 const [surface,setSurface]=useState('input'),[skillSource,setSkillSource]=useState({revision:1,enabled:true,supported:true,status:'ready',origin:'https://provider.example',entries:[{uri:'skill://one/SKILL.md',name:'Invoice help',description:'Process invoices',manifestBinding:'manifest-one',loaded:false,executionGranted:false,resources:[{uri:'skill://one/SKILL.md',digest:'sha256:fixture',size:42}]}]}),[subscriptions,setSubscriptions]=useState([]);
 const act=async(action,args)=>{
  calls.push({action,args});
  if(action==='smartTools.taskUpdate'&&op.id==='task-partial'){
   if(args.operationId!==op.id||args.expectedRevision!==op.revision)throw Object.assign(Error('Stale task revision'),{accepted:false});
   const ids=op.pendingInputs.filter(row=>row.status==='accepted').map(row=>row.id);
   if(!ids.length)throw Object.assign(Error('No unsent answers'),{accepted:false});
   batches.push(ids);
   for(const id of ids){const value=inputs.get(id);inputs.set(id,{...value,status:'submitted',revision:value.revision+1});}
   setOp(current=>({...current,revision:current.revision+1,task:{...current.task,updateRequested:true,submittedInputIds:[...current.task.submittedInputIds,...ids]},
    pendingInputs:current.pendingInputs.map(row=>ids.includes(row.id)?{...row,status:'submitted',revision:row.revision+1}:row),continuation:{status:'input_required'}}));
   if(batches.length===1)return new Promise(resolve=>releasePartialUpdate=()=>resolve({accepted:true,result:{revision:1,status:'input_required'}}));
  }
  if(['smartTools.eventsCancel','smartTools.eventsReconnect'].includes(action)){
   return {accepted:true,operationId:`event-control-${calls.length}`};
  }
  return {accepted:true};
 };
 projectPartialAnswer=(id,status)=>setOp(current=>({...current,revision:current.revision+1,pendingInputs:current.pendingInputs.map(row=>row.id===id?{...row,status,revision:row.revision+1}:row),continuation:{status:'ready'}}));
 projectUrlConsent=input=>setOp(current=>current.pendingInput?.id===input.id?{...current,revision:current.revision+1,pendingInput:input}:current);
 window.inputFixture={
  calls,
  batches,releasePartial:()=>releasePartialUpdate?.(),
  holdUrlConsent:()=>{holdUrlReply=true},releaseUrlConsent:()=>releaseUrlConsent?.(),
  partial:()=>{
   postUnknown=false;
   const pendingInputs=['partial-a','partial-b'].map(id=>{
    const value={...form,id};
    inputs.set(id,{...value,message:`Answer ${id}`,requestedSchema:{type:'object',properties:{answer:{type:'string',title:'Answer',minLength:1}},required:['answer']}});
    return value;
   });
   setSurface('input');
   setOp({id:'task-partial',revision:1,serverId:'fixture',sessionId:'chat',status:'running',task:{taskId:'protocol-partial',status:'input_required',updateRequested:false,outcomeUnknown:false,submittedInputIds:[]},pendingInputs,continuation:{status:'input_required'}});
  },
  visible:value=>setOther(!value),
  observe:()=>visibleView(document.querySelector('#amp-one'),'fixture'),
  update:patch=>setOp(current=>({...current,...patch})),
  pendingStatus:status=>setOp(current=>({...current,pendingInput:{...current.pendingInput,status}})),
  failPost:value=>{failPost=value;},
  unknown:value=>{postUnknown=value;},
  holdRead:()=>{delayRead=new Promise(resolve=>window.inputFixture.releaseRead=()=>{delayRead=null;resolve()})},
  form:()=>setOp(operation),
  url:()=>{
   const input={...form,id:'input-url',mode:'url'};
   inputs.set(input.id,{...input,message:'Complete this step on the provider website.',url:'https://provider.example/authorization?step=abc'});
   setOp({...operation,id:'operation-url',pendingInput:input});
  },
  task:()=>setOp({id:'task-operation',revision:1,serverId:'fixture',sessionId:'chat',status:'working',task:{taskId:'protocol-task',status:'working'},progress:{progress:2,total:5,message:'Processing two of five items'}}),
  skills:()=>setSurface('skills'),events:()=>setSurface('events'),
  source:patch=>setSkillSource(current=>({...current,...patch})),
  subscriptions:setSubscriptions,
  eventOperations:setEventOperations,
  lastEventOperation:()=>`event-control-${calls.length}`,
 };
 return <main id="amp-one" data-theme-scheme="light" data-interface-detail="standard"><section className="a-settings-section">
  <label>Unsent message<input aria-label="Unsent message" defaultValue="Keep my chat draft"/></label>
  <button type="button">Other control</button>
  {!other&&surface==='input'&&<McpOperation key={op.id} operation={op} serverName="Fixture tool" act={act}/>}
  {surface==='skills'&&<McpSkills server={{id:'fixture',name:'Fixture tool'}} sessionId="chat" source={skillSource} act={act}/>}
  {surface==='events'&&<><McpEvents server={{id:'fixture',name:'Fixture tool'}} sessionId="chat" act={act} subscriptions={subscriptions} catalog={{events:[{name:'changes',delivery:['poll','push'],inputSchema:{type:'object',properties:{kind:{type:'string'}}}},{name:'webhook-only',delivery:['webhook']}],nextCursor:''}}/><McpSubscriptions subscriptions={subscriptions} operations={eventOperations} sessionId="chat" act={act}/></>}
 </section></main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);