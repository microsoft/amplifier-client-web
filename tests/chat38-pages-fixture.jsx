// Package A: real production consumers; HTTP adapter has no external effect path.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ChatPages} from '../src/chat-pages';
import {ChatDelete} from '../src/chat-delete';
import {FeedbackPanel} from '../src/feedback';
import {ContextInspector} from '../src/context-inspector';
import {ShellContext} from '../src/shell/runtime';
import '../src/base.css';
import '../src/reference.css';
import '../src/settings-experience.css';
import '../src/settings-mobile.css';
const initialSession={id:'chat38-a-native',runtimeSessionId:'native-chat38-a',title:'Saved synthetic name',autoName:true,status:'idle',workspace:'/synthetic/chat38-a',createdAt:1700000000,bundle:'synthetic-bundle',historyLoaded:true,messages:[],workers:[]};
const initialState={client:{historyScope:'chat38-inert-history',hostInstanceId:'chat38-inert-host'},view:{},settings:{},feedback:{requests:[]},runtimeControl:{}};
let api;
const allowed=new Set(['session.inspect','session.rename','session.naming','session.recover','capacity.read','capacity.quota','feedback.diagnostics','feedback.report','view.update','canvas.show','session.sharePreview','session.shareCreate','session.shareList','session.shareRevoke','session.deletePreview','storage.historyDeletePreview','context.inspect','runtime.control','access.get','permissions.get','memory.status','recall.status','schedule.list','schedules.list','configuration.grants.list','artifact.runtime.inspect','bundles.list']);
window.chat38Blocked=[];
function Fixture(){
 const [scene,setScene]=useState({page:'chat-advanced',session:initialSession,state:initialState,epoch:0});
 const [canvas,setCanvas]=useState(false),[closed,setClosed]=useState(false);
 const open=page=>setScene(old=>({...old,page}));
 async function act(action,args){
  if(!allowed.has(action)||action==='runtime.control'&&!['mode.list','catalog.inspect','configuration.catalog'].includes(args.operation)){window.chat38Blocked.push({action,args});throw Error('Forbidden before wire: '+action)}
  const response=await fetch('/chat38-action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,args})});
  const result=await response.json();
  if(result.transportUnknown)throw Error('Synthetic outcome unknown. Nothing was retried.');
  if(action==='view.update'&&result.accepted===true)setScene(old=>({...old,state:{...old.state,view:{...old.state.view,...args.patch,...(args.patch.runtimeDraft?{runtimeDraft:{...old.state.view.runtimeDraft,...args.patch.runtimeDraft}}:{})}}}));
  if(action==='canvas.show'&&result.accepted===true)setCanvas(true);
  return result;
 }
 api={scene(value){setCanvas(false);setClosed(false);setScene(old=>({page:value.page||'chat-advanced',session:value.session===null?null:{...initialSession,...value.session},state:{...initialState,...value.state,view:{...initialState.view,...value.state?.view}},epoch:old.epoch+1,historySelection:value.historySelection,presentation:value.presentation||{}}))},patch(value){setScene(old=>({...old,...value,session:value.session?{...old.session,...value.session}:old.session}))},open,state:()=>scene,closed:()=>closed};
 window.chat38=api;
 const shell={composition:{presentation:scene.presentation||{}}};
 return <ShellContext.Provider value={shell}><div id="amp-one" data-interface-detail={scene.presentation?.interfaceDetail||'standard'} data-density={scene.presentation?.density||'comfortable'} data-theme-scheme={scene.presentation?.appearance||'light'}>
  <main style={{maxWidth:900,margin:'0 auto',padding:16}}><h1>Chat38 synthetic consumer</h1><nav aria-label="Fixture page entry">{[['chat-rename','Rename'],['chat-share','Share'],['chat-help','Help'],['session-details','Info'],['chat-error','Error'],['chat-advanced','Advanced']].map(([id,label])=><button key={id} type="button" onClick={()=>open(id)}>Open {label}</button>)}</nav>
  <div id="current-page" data-page={scene.page}>
   {closed?<p role="status">Review closed without deleting</p>:scene.page==='delete'?<ChatDelete key={scene.epoch} id={scene.session?.id} historySelection={scene.historySelection} act={act} cancel={()=>setClosed(true)}/>:scene.page==='feedback'?<FeedbackPanel key={scene.epoch} state={{...scene.state,selectedSessionId:scene.session?.id}} act={act}/>:<ChatPages key={scene.epoch+':'+(scene.session?.id||'draft')} page={scene.page} state={{...scene.state,selectedSessionId:scene.session?.id}} session={scene.session} act={act} dispatch={act} open={open} working={scene.session?.status==='working'}/>}
  </div>{canvas&&<section aria-label="Fixture inspector"><button onClick={()=>setCanvas(false)}>Close inspector</button><ContextInspector key={scene.session.id} session={scene.session} act={act} open={open}/></section>}
  </main></div></ShellContext.Provider>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
