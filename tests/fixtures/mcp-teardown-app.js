import {App} from '@modelcontextprotocol/ext-apps';
const app=new App({name:'Teardown fixture',version:'1.0.0'},{},{autoResize:false});
// Observation goes straight to the test's top window, not through production
// protocol relay. No host resource or frame message policy is weakened for tests.
const report=(type,extra={})=>top.postMessage({fixture:'mcp-teardown',type,...extra},'*');
let mode='wait',release;
window.addEventListener('message',event=>{
  if(event.data?.fixture!=='mode')return;
  mode=event.data.mode;
  if(mode==='release')release?.();
});
window.fixtureMode=value=>{mode=value;if(mode==='release')release?.();};
window.fixtureCall=()=>app.callServerTool({name:'slow',arguments:{}},{timeout:200,maxTotalTimeout:3000,onprogress:()=>report('request-progress')});
app.ontoolinput=()=>report('tool-input');
app.ontoolresult=()=>report('tool-result');
window.addEventListener('message',event=>{
 if(event.source===parent&&event.data?.id==='pre-initialize'&&event.data.error)report('preinit-rejected');
});
// This is a real post from the untrusted child, before its SDK initializes.
parent.postMessage({jsonrpc:'2.0',id:'pre-initialize',method:'tools/call',params:{name:'forbidden'}},'*');
app.onteardown=async()=>{
  report('teardown',{draft:document.querySelector('input').value});
  if(mode==='wait')await new Promise(resolve=>release=resolve);
  if(mode==='timeout')await new Promise(()=>{});
  report('ack');
  return {};
};
app.connect().then(()=>report('ready'));