// Production consumers, synthetic producer-coherent records, and exact inert
// dispatch. No runtime/provider/global preference/tool or filesystem effects.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {A2UISurface} from '../src/a2ui.jsx';
import {CanvasAppViewer} from '../src/canvas-app-viewer.jsx';
import {DocumentOutput} from '../src/inline-artifacts.jsx';
import {OutputSettings} from '../src/outputs.jsx';
import {WritingBlock} from '../src/writing-block.js';
import {writingParts} from '../src/writing-blocks.js';
import {clientId} from '../src/api.js';
import {sid,viewOf,canvasOf,output,outputRecords,surface} from './canvas39-app-records.mjs';
import '../src/base.css';
import '../src/reference.css';
import '../src/canvas-workspace.css';

const api=window.canvas39={clientId,calls:[],replies:[],leases:{},mode:'a2ui',options:{},holds:{},records:{},show:null};
const clone=x=>structuredClone(x);
const receipt=result=>({accepted:true,result});
function Fixture(){
 const [screen,setScreen]=useState({mode:'a2ui',epoch:0}),[revision,setRevision]=useState(1),[placement,setPlacement]=useState('saved'),[connected,setConnected]=useState(true),[primary,setPrimary]=useState(false);
 const canvas=canvasOf(revision,api.options.proposal);
 api.expectedAppTarget={viewId:canvas.viewId,resourceId:canvas.resourceId,resourceRevision:canvas.resourceRevision,generation:String(canvas.generation),clientId};
 api.show=(mode,options={})=>{
  api.calls=[];api.replies=[];api.leases={};api.options=options;api.mode=mode;api.holds={};api.saved=0;
  api.records=outputRecords();
  setRevision(1);setPlacement(options.inline?'inline':'saved');setConnected(!options.disconnected);setPrimary(false);setScreen(s=>({mode,epoch:s.epoch+1}));
 };
 api.bump=()=>setRevision(r=>r+1);
 api.depart=()=>setScreen(s=>({mode:'empty',epoch:s.epoch+1}));
 api.connect=value=>setConnected(value);
 api.release=key=>{api.holds[key]?.();delete api.holds[key]};
 const dispatch=async(name,args,meta)=>{
  api.calls.push({name,args:clone(args),...(meta?{meta:clone(meta)}:{})});
  const options=api.options;
  if(options.hold===name)await new Promise(resolve=>api.holds[name]=resolve);
  if(options.failure===name)throw Object.assign(Error(options.failureText||'Synthetic refusal; original input retained.'),options.unconfirmed?{unconfirmed:true}:{});
  if(name==='canvas.event')return receipt({saved:true,...args});
  if(name==='canvas.views.release'){delete api.leases[args.viewId];return receipt({})}
  if(name==='canvas.views.dirty'||name==='canvas.views.status'||name==='canvas.views.command')return receipt({});
  if(name==='canvas.apps.inspect')return receipt({requestInput:{name:'No-op picnic',css:':root { --unused-canvas39: 0; }'}});
  if(name==='canvas.apps.resolve')throw Error('Synthetic current request refused. No appearance changed.');
  if(['canvas.apps.state','canvas.apps.event'].includes(name))return receipt({app:{...canvas.app,stateRevision:(args.expectedStateRevision||0)+1,state:{note:args.patch?.note||'Saved picnic'}}});
  if(name==='canvas.select'){
   if(options.removed)throw Error('The exact saved version is no longer available.');
   if(options.resetRequired&&!args.resetPreview)throw Object.assign(Error('Synthetic exact preview has unfinished input.'),{code:'canvas_preview_reset_required'});
   setPlacement(args.presentation);setPrimary(args.presentation==='canvas');return receipt({});
  }
  if(name==='canvas.views.inline'){const view=viewOf(args.resourceId,args.version,args.previewId,api.options.kind||'text');api.leases[view.viewId]=view;return receipt(view)}
  if(name==='outputs.list'){
   if(![0,2].includes(args.offset))throw Error('Unexpected list offset');
   const ids=options.empty?[]:args.offset?['png','external']:['a','b'];
   return receipt({items:ids.map(id=>clone(api.records[id])).filter(row=>args.includeUnlinked||row.linked),nextOffset:!options.empty&&!args.offset?2:null});
  }
  if(name==='outputs.read'){
   if(api.refuseRead===args.id)throw Error('Synthetic expired output read refused.');
   const row=api.records[args.id];if(!row)throw Error('Unknown synthetic output');
   if(args.offset!==undefined){if(args.id!=='a'||args.offset!==7)throw Error('Unexpected content offset');return receipt({...clone(row),text:' plus later Unicode café 東京',nextOffset:null})}
   if(args.commentOffset!==undefined){if(args.id!=='a'||args.commentOffset!==1)throw Error('Unexpected note offset');return receipt({...clone(row),comments:[{id:'c2',body:'Later note'}],nextCommentOffset:null})}
   return receipt(clone(row));
  }
  if(name==='outputs.unlink'||name==='outputs.relink'){
   if(options.stale)throw Error('Synthetic stale output revision. Inspect before retry.');
   api.records[args.id]={...api.records[args.id],revision:args.expectedRevision+1,linked:name==='outputs.relink'};
   return receipt(clone(api.records[args.id]));
  }
  if(name==='outputs.image')return receipt({imageUrl:'/owned-image.png',width:2,height:2});
  if(name==='outputs.comment'){
   api.records[args.id].comments.push({id:'c'+crypto.randomUUID(),...args});
   return receipt({saved:true});
  }
  if(['outputs.attach','outputs.write','outputs.review'].includes(name)){
   const id='new-'+(++api.saved),value=output(id,{...args,kind:name==='outputs.write'?'writing':name==='outputs.review'?'git_review':args.kind,text:args.content||'Synthetic snapshot',version:args.parentId?2:1});
   api.records[id]=value;return receipt(clone(value));
  }
  throw Error('Effect refused by exact inert recorder: '+name);
 };
 api.dispatch=dispatch;
 const kind=api.options.kind||'text',row={id:'placement39',sessionId:sid,title:'Same picnic title',kind,revision:2,versions:[{version:1,title:'Same picnic title'},{version:2,title:'Same picnic title'}],publications:[{version:1,messageId:'m39'}]};
 const binding=api.options.question?{questionId:'question39',questionContentRevision:'q-r3'}:{messageId:'m39'};
 const state={client:{historyScope:'synthetic-account',hostInstanceId:'synthetic-host'},sessions:[{id:sid,workspace:'/synthetic'}],canvas:{id:primary?row.id:'other-target',open:primary,selectedVersion:1},canvasWorkspace:{views:[],presentations:[{id:row.id,version:1,presentation:placement,...binding}]}};
 return <main id="amp-one" data-interface-detail={api.options.detail||'standard'} style={{height:'100vh',overflow:'auto',padding:16,boxSizing:'border-box'}}>
  <h1>Finite Canvas consumer checks</h1><label>Outside draft<input aria-label="Outside draft" defaultValue="Keep outside input"/></label>
  <div key={screen.epoch}>
   {screen.mode==='empty'?null:screen.mode==='a2ui'?<A2UISurface surface={surface(revision)} act={dispatch}/>:
    screen.mode==='app'?<CanvasAppViewer canvas={canvas} dispatch={dispatch}/>:
    screen.mode==='placement'?<DocumentOutput item={{row,version:1}} state={state} dispatch={dispatch} {...(api.options.question?{questionBinding:binding}:{messageId:'m39'})}/>:
    screen.mode==='writing'?<WritingBlock part={writingParts(`:::writing{variant="${api.options.variant||'email'}" id="12345" subject="Picnic invitation"}\nBring café supplies\n:::`)[0]} context={{sessionId:sid,messageId:'m39',act:dispatch}} render={text=><p>{text}</p>}/>:
    <OutputSettings state={connected?state:{...state,client:{}}} session={api.options.noSession?null:{id:sid}} act={dispatch}/>}
  </div>
  <button type="button" onClick={()=>setScreen(s=>({...s,mode:'return'}))}>Leave local view</button>
 </main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);