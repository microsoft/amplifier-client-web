// Finite, memory-only U04 peer. It validates request shapes and refuses every
// unlisted action. It is NOT a server/forwarder/provider implementation.
export const streamOptions=[
 {id:'app',label:'App actions'},{id:'sessions',label:'Session lifecycle'},{id:'workers',label:'Worker activity'},
 {id:'tools',label:'Tool activity'},{id:'usage',label:'Models, tokens and cost'},
 {id:'canvas',label:'Canvas activity'},{id:'smartTools',label:'Smart Tool activity'},
 {id:'updates',label:'Update diagnostics'},{id:'conversation',label:'Conversation text (content)'},
];
export const destination={id:'inert',name:'Inert receiver',url:'https://receiver.invalid',enabled:false,streams:['updates'],workspace:'fixture',workspacePattern:'*',includePaths:false,authMode:'static',apiKeyEnv:'U04_MISSING_KEY',authResource:''};
export const baseConfig={enabled:true,providerRequests:false,retentionDays:30,maxRecords:25000,streams:['updates','tools'],destinations:[destination]};
export function stateFor({config={},draft={},info={},actionStatus={}}={}){
 return structuredClone({view:{settingsSection:'maintenance',settingsExpanded:['diagnostics'],diagnosticsDraft:draft},diagnostics:{config:{...baseConfig,...config},streams:streamOptions,local:{records:5},destinations:[{id:'inert',counts:{accepted:2,duplicate:1,pending:1,failed:0,cancelled:1}}],results:{},...info},actionStatus});
}
const records=[
 {id:5,stream:'updates',sessionId:'session-a',message:'synthetic five'},
 {id:4,stream:'tools',sessionId:'session-b',message:'synthetic four'},
 {id:3,stream:'updates',sessionId:'session-a',message:'synthetic three'},
 {id:2,stream:'updates',sessionId:'session-b',message:'synthetic two'},
 {id:1,stream:'tools',sessionId:'session-a',message:'synthetic one'},
];
const copy=value=>value===undefined?undefined:structuredClone(value);
function keys(value,allowed){if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!allowed.includes(key)))throw Error('U04 refuses request shape')}
export function createInertPeer(initial=stateFor()){
 const peer={state:copy(initial),calls:[],refused:[],inbox:[],exports:[],notify:()=>{},configureResult:{accepted:true}};
 peer.dispatch=async(name,args)=>{
  peer.calls.push({name,args:copy(args)});
  try{
   const info=peer.state.diagnostics;
   if(name==='view.update'){
    keys(args,['patch']);keys(args.patch,['diagnosticsDraft']);
    peer.state={...peer.state,view:{...peer.state.view,...copy(args.patch)}};
   }else if(name==='diagnostics.configure'){
    keys(args,['patch','config']);if(!!args.patch===!!args.config)throw Error('Expected one config or patch');
    if(args.patch)keys(args.patch,['enabled','providerRequests','retentionDays','maxRecords','streams']);
    const receipt=typeof peer.configureResult==='function'?await peer.configureResult(args):peer.configureResult;
    if(receipt?.accepted!==true)return receipt;
    info.config=args.config?copy(args.config):{...info.config,...copy(args.patch)};
    if(args.patch?.streams)info.config.destinations=info.config.destinations.map(d=>({...d,streams:d.streams.filter(s=>args.patch.streams.includes(s))}));
   }else if(name==='diagnostics.environment'){
    keys(args,['name']);if(typeof args.name!=='string')throw Error('Expected variable name, never a secret');
    info.lastResult={action:name,name:args.name,phase:'error',message:'Environment variable is not set in this inert fixture.'};
   }else if(name==='diagnostics.test'){
    keys(args,['id']);if(!info.config.destinations.some(d=>d.id===args.id)||peer.state.view.diagnosticsDraft?.config)throw Error('Save reviewed destination before testing');
    peer.inbox.push({destinationId:args.id,synthetic:true});
    info.results={...info.results,[args.id]:{phase:'ready',message:'Inert receiver accepted the synthetic test.'}};
   }else if(name==='diagnostics.records'){
    keys(args,['stream','sessionId','before']);if(typeof args.stream!=='string'||args.sessionId!==undefined&&typeof args.sessionId!=='string'||args.before!==undefined&&!Number.isInteger(args.before))throw Error('Invalid finite record query');
    const pattern=new RegExp('^'+args.stream.split('').map(c=>c==='*'?'.*':c==='?'?'.':c.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('')+'$');
    const matches=records.filter(r=>pattern.test(r.stream)&&(!args.sessionId||r.sessionId===args.sessionId)&&(!args.before||r.id<args.before));
    const items=matches.slice(0,2);
    info.lastResult={action:name,items:copy(items),nextBefore:matches.length>items.length?items.at(-1).id:null};
   }else if(name==='diagnostics.export'){
    if(args!==undefined)throw Error('Export takes no client arguments');
    if(info.lastResult?.action!=='diagnostics.records'||['error','failed'].includes(info.lastResult.phase)||!Array.isArray(info.lastResult.items))throw Error('No successful page to export');
    peer.exports.push(copy(info.lastResult.items));
   }else if(name==='diagnostics.retry'){
    keys(args,['id']);const row=info.destinations.find(d=>d.id===args.id);
    if(!row?.counts?.failed)throw Error('No failed deliveries eligible for retry');
    info.lastResult={action:name,phase:'ready',message:'Inert retry request recorded; no forwarding performed.'};
   }else throw Error('U04 refuses unlisted action: '+name);
   peer.notify();return {accepted:true,...(name==='diagnostics.records'?{result:copy(info.lastResult)}:{})};
  }catch(error){peer.refused.push({name,args:copy(args),error:error.message});throw error}
 };
 return peer;
}
