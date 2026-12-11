// Synthetic client peer only. No OAuth provider, real tool or live host.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {McpSandboxTransport} from '../../src/mcp-app-proxy.js';
import {AppBridge} from '@modelcontextprotocol/ext-apps/app-bridge';
import {SmartToolsSettings} from '../../src/smart-tools.jsx';
import {CanvasWorkspace} from '../../src/canvas-workspace.jsx';
import {AppReloadContext,AppReloadNotice,useAppReload} from '../../src/app-reload.jsx';
import {McpAppVisibilityProvider} from '../../src/mcp-app-lifecycle.jsx';
import '../../src/base.css';
import '../../src/reference.css';
import '../../src/settings-experience.css';

const calls=[],events=[];
const reloadCase=new URLSearchParams(location.search).get('reloadCase');
if(reloadCase){
 // Synthetic lifecycle metadata only, retained across the actual page reload.
 const push=events.push.bind(events);
 events.push=(...entries)=>{
  const count=push(...entries),previous=JSON.parse(sessionStorage.getItem('mcp-reload-test')||'[]');
  previous.push(...entries.map(({type,at,method})=>({type,at,method})));
  sessionStorage.setItem('mcp-reload-test',JSON.stringify(previous));return count;
 };
 window.addEventListener('pagehide',()=>events.push({type:'pagehide',at:performance.now()}));
}
const updatedClient={kind:'web',hostInstanceId:'fixture-host',build:{frontend:{id:'2222222222222222',version:'fixture-updated'}}};
// Only accelerate the production heartbeat interval, not request or teardown
// deadlines. The App uses a real shorter SDK timeout in this finite case.
const interval=window.setInterval.bind(window);
window.setInterval=(callback,delay,...args)=>interval(callback,delay===10000?50:delay,...args);
const teardownResource=AppBridge.prototype.teardownResource;
AppBridge.prototype.teardownResource=async function(...args){
 try{const result=await teardownResource.apply(this,args);events.push({type:'host-teardown-ack',at:performance.now()});return result;}
 catch(error){events.push({type:'host-teardown-failed',at:performance.now()});throw error;}
};
// Observe real SDK transport invocation and real DOM removal, without replacing
// transport delivery or synthesizing an App receipt/acknowledgement.
const send=McpSandboxTransport.prototype.send,start=McpSandboxTransport.prototype.start,removeChild=Node.prototype.removeChild;
McpSandboxTransport.prototype.start=function(...args){
 const receive=this.onmessage;
 this.onmessage=message=>{events.push({type:'wire-in',method:message.method,id:message.id,at:performance.now()});return receive?.(message);};
 return start.apply(this,args);
};
McpSandboxTransport.prototype.send=function(message,...args){
  events.push({type:'wire-out',method:message.method,id:message.id,result:!!message.result,at:performance.now()});
  if(message.method==='ui/resource-teardown')events.push({type:'transport-send',framePresent:!!document.querySelector('iframe')?.isConnected,at:performance.now()});
  return send.call(this,message,...args);
};
Node.prototype.removeChild=function(child){
  if(child.nodeType===1&&(child.matches('iframe')||child.querySelector('iframe')))events.push({type:'dom-remove',at:performance.now()});
  return removeChild.call(this,child);
};
window.addEventListener('message',event=>{
  if(event.data?.fixture==='mcp-teardown')events.push({...event.data,at:performance.now(),framePresent:!!document.querySelector('iframe')});
});
function Fixture(){
  const [state,setState]=useState({selectedSessionId:'fixture',smartTools:{servers:[],operations:[]},view:{}});
  const [canvas,setCanvas]=useState({id:'fixture',kind:'mcp-app',sessionId:'fixture-chat',open:true,mcp:{toolArguments:{initial:true},result:{content:[{type:'text',text:'Saved tool result'}]}}}),[visible,setVisible]=useState(true),[mounted,setMounted]=useState(true);
  const [pending,setPending]=useState(false);
  const reload=useAppReload({client:updatedClient,blocked:'',prepare:async()=>events.push({type:'reload-saved',at:performance.now()}),canvasWorkspace:{views:[]}});
  window.modernFixture={
    calls,events,
    saved:oauth=>setState({selectedSessionId:'fixture',smartTools:{servers:[{id:'saved',name:'Saved tool',transport:'streamable-http',url:'https://tool.example/mcp',auth:'oauth',oauth,tools:[]}],operations:[]},view:{smartToolsEditor:{page:'server',serverId:'saved'}}}),
    reload:id=>setCanvas(value=>({...value,id:id||value.id,view:{reload:Date.now()}})),
    visible:setVisible,unmount:()=>setMounted(false),
    pending:setPending,
    mode:mode=>document.querySelector('iframe').contentWindow.postMessage({fixture:'mode',mode},'*'),
  };
  const act=async(action,args)=>{
    if(action==='view.update')setState(value=>({...value,view:{...value.view,...args.patch}}));
    else calls.push({action,args});
    return {accepted:true};
  };
  const viewer=new URLSearchParams(location.search).get('mode')==='teardown';
  const view={viewId:'primary',resourceId:canvas.id,resourceRevision:'body',generation:1,renderIdentity:canvas.id,renderer:'builtin.canvas.mcp-app',available:true,choices:[{id:'builtin.canvas.mcp-app',label:'Interactive tool'}]};
  const canvasState={selectedSessionId:pending?'optimistic-other':canvas.sessionId,canvas:pending?{}:canvas,navigationPending:pending,canvasWorkspace:{views:mounted&&!pending?[view]:[]},smartTools:{servers:[]}};
  return <main id="amp-one" data-theme-scheme="light" data-interface-detail="standard" style={viewer?{height:'100vh',minHeight:0}:undefined}>
    {reloadCase&&<AppReloadContext.Provider value={reload}><AppReloadNotice/></AppReloadContext.Provider>}
    {viewer?<McpAppVisibilityProvider visible={visible}><CanvasWorkspace state={canvasState} dispatch={act} hidden={!visible}/></McpAppVisibilityProvider>:
      <section className="a-settings-section"><SmartToolsSettings state={state} act={act}/></section>}
  </main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);