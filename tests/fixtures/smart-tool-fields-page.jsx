// Synthetic component peer: no real host, accounts, installation or tool work.
import React,{useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {SmartToolsSettings} from '../../src/smart-tools.jsx';
import {McpContractReview} from '../../src/mcp-contract-review.jsx';
import '../../src/base.css';
import '../../src/reference.css';
import '../../src/settings-experience.css';
const schema={type:'object',required:['label','quantity','confirmed','format','details','tags'],properties:{label:{type:'string',title:'Report label',description:'Synthetic input; no report is published.'},quantity:{type:'integer',minimum:1,maximum:5},ratio:{type:'number'},confirmed:{type:'boolean'},format:{enum:['brief','full']},details:{type:'object'},tags:{type:'array'},note:{type:'string'}}};
const tool={name:'preview_report',title:'Preview a local report',description:'Synthetic component fixture. No external effects.',inputSchema:schema};
const server={id:'local',name:'Local fixture',status:'connected',catalogRevision:'revision-1',loadedSchemaRevision:'revision-1',loadedSchemas:{preview_report:tool},tools:[tool]};
const changes={previousDefinitionsAvailable:true,added:['new_action'],removed:[],removedCatalog:[],changed:[],launcherChanged:[],tools:[],requestedCsp:{},requestedPermissions:{}};
function Fixture(){
 const [state,setState]=useState({selectedSessionId:'fixture',smartTools:{servers:[server],operations:[]},view:{smartToolsEditor:{page:'tool',serverId:'local',toolName:'preview_report'}}});
 const control=useRef({});window.toolsFixture=control.current;
 Object.assign(control.current,{getState:()=>state,setStale:()=>setState(s=>({...s,smartTools:{...s.smartTools,servers:[{...server,catalogState:'stale'}]}}))});
 const act=async(action,args)=>{
  if(action==='view.update'){setState(s=>({...s,view:{...s.view,...args.patch}}));return {accepted:true}}
  if(action==='smartTools.call'){
   const operation={id:'call-1',action,target:{id:'local',name:'preview_report',sessionId:'fixture'},status:'running'};
   setState(s=>({...s,smartTools:{...s.smartTools,operations:[operation]}}));
   window.toolsFixture.release=()=>setState(s=>({...s,smartTools:{...s.smartTools,operations:[{...operation,status:'completed',result:{structuredContent:args.arguments}}]}}));
   window.toolsFixture.lastCall=args;return {accepted:true,operationId:'call-1'};
  }
  return {accepted:true};
 };
 return <main id="amp-one" data-theme-scheme="light" data-interface-detail="standard"><section className="a-settings-section"><SmartToolsSettings state={state} act={act}/><McpContractReview canvas={{id:'review'}} recovery={{status:'contract_changed',bindingRevision:'binding-1'}} command={async action=>action==='smartTools.reviewView'?{bindingRevision:'binding-1',fingerprint:'reviewed',changes}:{status:'ready'}} onApplied={async()=>{}}/></section></main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
