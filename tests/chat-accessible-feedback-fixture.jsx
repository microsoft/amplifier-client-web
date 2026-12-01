// Synthetic data around production components. No host or provider is contacted.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {RecallSettings} from '../src/recall.jsx';
import {ConversationExport} from '../src/conversation-export.jsx';
import {MessageEntry} from '../src/message-actions.jsx';
import '../src/base.css';
import '../src/reference.css';
import '../src/settings-experience.css';
const api={calls:[],copyFailure:false,hold:false,release:null,show:null};window.feedbackFixture=api;
Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>{api.copied=value;if(api.copyFailure)throw Error('Clipboard permission denied. Allow clipboard access and try again.')}},configurable:true});
const note={id:'note',scope:'task',revision:1,text:'Synthetic picnic preference',provenance:{origin:'manual'},source:{kind:'attributed-user'}};
async function dispatch(action,args){
 api.calls.push({action,args});
 if(api.hold)await new Promise(resolve=>{api.release=resolve});
 const result=action==='memory.status'?null:action==='memory.list'?{items:[note],nextOffset:null}:action==='memory.source'?{sessionId:'fixture-chat',sourceKind:'record',recordId:'record',text:'Original synthetic picnic statement',nextOffset:null}:action==='session.export'?{snapshotId:'exact-fixture',url:'/frozen-feedback',capturedAt:0,summary:{messageCount:2,bytes:50,attachmentCount:0,artifactCount:0,omissions:[]}}:{};
 return {accepted:true,result};
}
function Fixture(){
 const [surface,setSurface]=useState('memory'),[sid,setSid]=useState('fixture-chat');
 api.show=(name,id='fixture-chat')=>{setSurface(name);setSid(id)};
 const session={id:sid,messages:[]};
 return <main id="amp-one" style={{padding:24,maxWidth:800,margin:'auto',minHeight:'100vh'}}><h1>Synthetic chat feedback checks</h1><p>Production components with synthetic responses; no actual host actions.</p><input aria-label="Unrelated draft" defaultValue="Keep this draft"/>
 {surface==='memory'?<RecallSettings session={session} act={dispatch}/>:surface==='export'?<ConversationExport session={session} state={{view:{}}} act={dispatch}/>:<MessageEntry session={session} state={{view:{}}} message={{id:sid,role:'user',displayOnly:true,text:'Exact **synthetic Markdown**'}} act={dispatch}/>}</main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
