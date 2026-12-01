// Bounded workspace62 consumer fixture. Only a loopback literal producer is used.
import React,{useRef,useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {WorkspaceConfiguration,WorkspaceSettingsBoundary} from '../src/workspace-configuration.jsx';
import {WorkspaceResources} from '../src/workspace-resource-inventory.jsx';
import {ManagedResources} from '../src/workspace-managed-resources.jsx';
import {WorkspaceReadiness} from '../src/workspace-starters.jsx';
import {WorkspaceAwareness} from '../src/workspace-awareness.jsx';
import {SettingsLayoutContext} from '../src/settings-layout.jsx';
import {createProviderEditorRevisions} from '../src/configuration-scope.jsx';
import {applyStateDelta} from '../src/state-transport.js';
import {request} from '../src/api.js';
import '../src/base.css';
import '../src/reference.css';
import '../src/workspace-setup.css';
import '../src/settings-experience.css';
import '../src/settings-mobile.css';
const root=createRoot(document.getElementById('fixture')),revisions=createProviderEditorRevisions();
let state,scene,generation=0;
const pending=new Set();
const send=async(action,args={},meta={})=>{
 const promise=request('/api/actions',{method:'POST',body:{action,args,meta}});pending.add(promise);
 try{return await promise}finally{pending.delete(promise)}
};
window.quiesce=async()=>{while(pending.size)await Promise.allSettled([...pending])};
function Frame(){
 const navigation=useRef(null),renderedRevision=state.revision;
 useEffect(()=>{window.committed={generation,revision:renderedRevision}},[renderedRevision]);
 const act=send,projected=revisions.project(state),workspace=state.workspaces.find(row=>row.id===state.view.workWorkspaceId)||state.workspaces[0];
 let content;
 if(scene==='config')content=<WorkspaceSettingsBoundary state={projected} act={act} dispatch={act} navigationRef={navigation}>{visible=><WorkspaceConfiguration state={visible} act={act} workspace={visible.workspaces.find(row=>row.id===visible.view.workWorkspaceId)}/>}</WorkspaceSettingsBoundary>;
 else if(scene==='resources')content=<WorkspaceResources state={state} workspaceId={workspace.id} act={act}/>;
 else if(scene==='managed')content=<ManagedResources workspace={workspace} state={state} act={act} active readOnly/>;
 else if(scene==='readiness')content=<WorkspaceReadiness state={state} act={act} workspaceId={workspace.id}/>;
 else content=<WorkspaceAwareness dispatch={act} sessionId={state.selectedSessionId} context={state.fixtureContext} refresh={async()=>{window.refreshCount=(window.refreshCount||0)+1}}/>;
 return <SettingsLayoutContext.Provider value={{active:true,compact:state.fixtureCompact??false,footer:null}}><button id="anchor">Fixture anchor</button>{content}</SettingsLayoutContext.Provider>;
}
function paint(){root.render(<Frame key={generation}/>)}
window.mountFixture=(next,kind)=>{state=next;scene=kind;generation++;revisions.observe(state);paint();return generation};
window.inspectFixture=()=>state;
const stream=new EventSource('/events');
stream.onopen=()=>window.streamReady=true;
stream.addEventListener('delta',event=>{const delta=JSON.parse(event.data);state=applyStateDelta(state,delta);revisions.observe(state,{delta});paint()});
window.closeFixture=()=>{stream.close();root.unmount();window.fixtureClosed=true};
window.fixtureReady=true;
