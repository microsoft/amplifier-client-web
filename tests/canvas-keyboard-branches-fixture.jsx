// NEXT04/08/09 real components + inert producers; no actual app service or appearance effect.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {A2UISurface} from '../src/a2ui.jsx';
import {CanvasAppViewer} from '../src/canvas-app-viewer.jsx';
import {DocumentOutput} from '../src/inline-artifacts.jsx';
import '../src/base.css';import '../src/reference.css';
const api=window.branchFixture={calls:[],mode:'a2ui',inspectHold:false,hideHold:false,resolveFailure:true,releaseInspect:null,releaseHide:null,show:null,swap:null,scope:'client'};
const title='Same synthetic picnic document',sid='synthetic-canvas-chat';
const nameA='Review picnic α — café 東京 checklist '+ 'long label '.repeat(6),nameB='Keep picnic β — résumé 🙂 supplies '+ 'different label '.repeat(5);
api.names={nameA,nameB,title,sid};
const request=(action,id)=>({id,name:'Synthetic request',input:{$resource:'opaque-inert-input'},origin:'fixture',at:1700000000,appearanceGeneration:'reference-v2',status:'pending',action,summary:action==='appearance.preview'?'Preview indigo accent on this device':'Set selected browser appearance preference'});
const surface={surfaceId:'next04-surface',root:'card',components:[{id:'card',component:{Card:{child:'column'}}},{id:'column',component:{Column:{children:{explicitList:['heading','a','divider','b']}}}},{id:'heading',component:{Text:{usageHint:'h2',text:{literalString:'Synthetic picnic actions'}}}},{id:'a',component:{Button:{child:'text-a',action:{name:'review-picnic'}}}},{id:'text-a',component:{Text:{text:{literalString:nameA}}}},{id:'divider',component:{Divider:{}}},{id:'b',component:{Button:{child:'text-b',action:{name:'keep-picnic'}}}},{id:'text-b',component:{Text:{text:{literalString:nameB}}}}]};
function Fixture(){
 const [screen,setScreen]=useState({mode:'a2ui',epoch:0}),[revision,setRevision]=useState(1),[requestId,setRequestId]=useState('request-preview'),[action,setAction]=useState('appearance.preview'),[inline,setInline]=useState(true);
 api.show=(mode,options={})=>{api.calls=[];api.inspectHold=!!options.inspectHold;api.hideHold=!!options.hideHold;api.scope=options.scope||'client';api.releaseInspect=null;api.releaseHide=null;setRevision(1);setRequestId(options.requestId||'request-preview');setAction(options.action||'appearance.preview');setInline(true);setScreen(s=>({mode,epoch:s.epoch+1}));};
 api.swap=()=>{setRevision(x=>x+1);setRequestId('request-current');setAction('appearance.preferences.update')};
 const canvas={id:'next08-app',sessionId:sid,title:'Script-free appearance request peer',open:true,viewId:'next08-view',resourceId:'next08-app',resourceRevision:'r'+revision,generation:revision,app:{revision,stateRevision:revision,state:{},manifest:{version:1,stateSchema:{type:'object'},events:{},requests:{'Synthetic request':{action,schema:{type:'object'}}}},versions:[{version:revision}],requests:[request(action,requestId)]}};
 const dispatch=async(name,args)=>{
  api.calls.push({name,args});
  if(name==='canvas.event')return{accepted:true};
  if(name==='canvas.apps.inspect'){const response={accepted:true,result:{requestInput:action==='appearance.preview'?{name:'Synthetic indigo preview',css:':root { --a-accent: #4056a1; }'}:{scope:api.scope,expectedRevision:0,...(api.scope==='client'?{generation:'fixture-appearance-generation',expectedStorageVersion:'fixture-storage-v1'}:{}),patch:{interfaceDetail:'standard'}}}};if(api.inspectHold)await new Promise(resolve=>api.releaseInspect=resolve);return response;}
  if(name==='canvas.apps.resolve'){if(api.resolveFailure)throw Error('Synthetic refusal: request remains pending in its exact scope.');return{accepted:true,result:{app:canvas.app}};}
  if(name==='canvas.select'){
   if(args.id==='next09-a')throw Object.assign(Error('Synthetic preview has unfinished input for artifact A v1.'),{code:'canvas_preview_reset_required'});
   if(args.id==='next09-b'&&args.presentation==='saved'){if(api.hideHold)await new Promise(resolve=>api.releaseHide=resolve);setInline(false);return{accepted:true};}
   throw Error('Unexpected placement target');
  }
  if(name==='canvas.views.inline')return{accepted:true,result:{viewId:'next09-b-view',resourceId:'next09-b',resourceRevision:'r2',generation:1,renderer:'builtin.canvas.text',choices:[{id:'builtin.canvas.text',label:'Text'}],available:true}};
  if(['canvas.views.release','canvas.views.status','canvas.views.command'].includes(name))return{accepted:true};
  throw Error('Effect-refusing fixture: '+name);
 };
 const rows=[{id:'next09-a',title,kind:'html',revision:1,sessionId:sid},{id:'next09-b',title,kind:'text',revision:2,sessionId:sid}];
 const state={sessions:[{id:sid,workspace:'/synthetic'}],canvas:{open:false},canvasWorkspace:{presentations:[{id:'next09-b',version:2,presentation:inline?'inline':'saved',questionId:'question-next09',questionContentRevision:'question-r3'}],views:[]}};
 return <main id="amp-one" style={{padding:24,maxWidth:760,margin:'auto'}}><h1>Finite Canvas keyboard branches</h1><label>Outside draft<input aria-label="Outside draft" defaultValue="Keep outside context"/></label><div key={screen.epoch}>
 {screen.mode==='a2ui'?<A2UISurface surface={surface} act={dispatch}/>:screen.mode==='review'?<CanvasAppViewer canvas={canvas} dispatch={dispatch}/>:<><DocumentOutput item={{row:rows[0],version:1}} state={state} messageId="message-next09" dispatch={dispatch}/><DocumentOutput item={{row:rows[1],version:2}} state={state} questionBinding={{questionId:'question-next09',questionContentRevision:'question-r3'}} dispatch={dispatch}/></>}
 </div></main>
}
createRoot(document.getElementById('root')).render(<Fixture/>);
