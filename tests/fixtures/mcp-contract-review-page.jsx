// Synthetic component peer for real-browser layout and UX checks of McpContractReview
// inside a Canvas MCP App viewer flex container.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {McpContractReview} from '../../src/mcp-contract-review.jsx';
import '../../src/base.css';
import '../../src/reference.css';
import '../../src/canvas-workspace.css';

const bigToolList=Array.from({length:28},(_,index)=>({
 name:`tool_action_${index+1}`,
 description:`Synthetic action #${index+1} used to exercise scroll and layout bounds inside Technical details.`,
 inputSchema:{
  type:'object',
  properties:{
   query:{type:'string',description:'Filter expression'},
   limit:{type:'integer',minimum:1,maximum:200},
   options:{type:'object',properties:{includeArchived:{type:'boolean'},sortBy:{type:'string'}}},
  },
 },
}));

const scenarios={
 benign:{
  bindingRevision:'binding-benign',
  fingerprint:'fp-benign',
  changes:{
   previousDefinitionsAvailable:true,
   documentChanged:true,
   added:['export_csv','bulk_tag'],
   removed:[],
   removedCatalog:[],
   changed:[{name:'list_items',fields:['inputSchema','description']}],
   launcherChanged:[],
   tools:bigToolList,
   requestedCsp:{},
   requestedPermissions:{},
   requestedCspChanged:false,
   requestedPermissionsChanged:false,
  },
 },
 elevated:{
  bindingRevision:'binding-elevated',
  fingerprint:'fp-elevated',
  changes:{
   previousDefinitionsAvailable:true,
   documentChanged:true,
   added:['sync_remote'],
   removed:[],
   removedCatalog:[],
   changed:[],
   launcherChanged:[],
   tools:bigToolList.slice(0,8),
   requestedCsp:{connectDomains:['https://api.example.com']},
   requestedPermissions:{camera:{}},
   requestedCspChanged:true,
   requestedPermissionsChanged:true,
  },
 },
};

function Fixture(){
 const params=new URLSearchParams(location.search);
 const mode=params.get('mode')==='elevated'?'elevated':'benign';
 const [calls,setCalls]=useState([]);
 const [applied,setApplied]=useState(0);
 const [revision,setRevision]=useState(1);

 const command=async(action,args)=>{
  setCalls(prev=>[...prev,{action,args}]);
  if(action==='smartTools.reviewView')return scenarios[mode];
  return {status:'ready'};
 };

 window.reviewFixture={
  getCalls:()=>calls,
  getApplied:()=>applied,
  bumpRevision:()=>setRevision(r=>r+1),
 };

 return <main id="amp-one" className="a-chat-shell" data-theme-scheme="light" data-interface-detail="standard" style={{height:'100dvh',display:'flex',flexDirection:'column'}}>
  <div className="a-canvas-panel" style={{flex:1,display:'flex',flexDirection:'column',minHeight:0,width:'100%'}}>
   <div className="a-canvas-body" style={{flex:1,display:'flex',flexDirection:'column',minHeight:0,overflow:'hidden'}}>
    <div className="a-resource-renderer" style={{flex:1,display:'flex',flexDirection:'column',minHeight:0}}>
     <div className="a-mcp-app-viewer" style={{display:'flex',flexDirection:'column',flex:1,width:'100%',height:'100%',minHeight:0}}>
      <McpContractReview
       canvas={{id:'canvas-mcp-review',revision}}
       recovery={{status:'contract_changed',bindingRevision:scenarios[mode].bindingRevision}}
       command={command}
       onApplied={async()=>{setApplied(n=>n+1)}}
      />
      <iframe
       title="Synthetic MCP App"
       className="a-canvas-html"
       style={{flex:'1 1 auto',width:'100%',height:'100%',minHeight:0}}
       srcDoc="<!doctype html><body style='margin:0;padding:16px;font-family:system-ui'><p>Saved MCP App content</p></body>"
      />
     </div>
    </div>
   </div>
  </div>
 </main>;
}

createRoot(document.getElementById('root')).render(<Fixture/>);
