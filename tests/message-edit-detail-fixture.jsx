// Production MessageEntry, caller-style message keys, and a global private-view patch.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MessageEntry} from '../src/message-actions.jsx';
import baseCss from '../src/base.css?inline';
import chatCss from '../src/chat-presentation.css?inline';
import referenceCss from '../src/reference.css?inline';
const api=window.detailFixture={calls:[],forbidden:[],reset:null,show:null,update:null,finishClose:null};
function Fixture(){
 const [scene,setScene]=useState({epoch:0,sid:'chat-a',host:'host-a',client:'client-a',shown:true,messages:[],working:false}),[view,setView]=useState({});
 api.reset=config=>{api.calls=[];api.finishClose=null;setView({});setScene(s=>({epoch:s.epoch+1,sid:'chat-a',host:'host-a',client:'client-a',shown:true,messages:[],working:false,...config}));};
 api.show=config=>{setView({});setScene(s=>({...s,...config}));};api.update=config=>setScene(s=>({...s,...config}));
 function refuse(action){api.forbidden.push(action);throw Error('This fixture forbids '+action)}
 async function act(action,args){
  api.calls.push({action,args});
  const edit=args?.patch?.messageEdit;
  if(action!=='view.update'||Object.keys(args??{}).join()!=='patch'||Object.keys(args.patch??{}).join()!=='messageEdit'
    ||(edit!==null&&(!edit||Object.keys(edit).sort().join()!=='fork,messageId,sessionId,text'
    ||edit.sessionId!==scene.sid||!scene.messages.some(message=>message.id===edit.messageId)
    ||typeof edit.text!=='string'||typeof edit.fork!=='boolean')))return refuse(action);
  if(edit===null&&scene.deferClose)return new Promise(resolve=>{
   api.finishClose=config=>{
    api.finishClose=null;setScene(s=>({...s,...config,deferClose:false}));
    setView({messageEdit:null});resolve({accepted:true});
   };
  });
  setView({messageEdit:edit});return{accepted:true};
 }
 return <><style>{[baseCss,chatCss,referenceCss].join('\n')}</style><main id="amp-one" data-sid={scene.sid} data-host={scene.host} data-client={scene.client} data-epoch={scene.epoch} style={{padding:24,maxWidth:800,margin:'auto'}}><h1>Delayed edit detail fixture</h1><label>Outside draft<input aria-label="Outside draft" defaultValue="Keep outside draft"/></label><div key={scene.epoch}>{scene.shown&&scene.messages.map(message=><MessageEntry key={message.id} message={message} session={{id:scene.sid,status:scene.working?'working':'idle',...scene.session}} state={{selectedSessionId:scene.sid,client:{id:scene.client,hostInstanceId:scene.host,historyScope:'fixture-history'},view}} act={act} retry={()=>refuse('Retry')} discard={()=>refuse('Discard')} working={scene.working}/>)}</div></main></>
}
createRoot(document.getElementById('root')).render(<Fixture/>);
