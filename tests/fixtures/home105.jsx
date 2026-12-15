// Real authored Home and SDK useNavigation subscription. Literal data/action
// producer only: no api.js dispatch, provider, runtime or user acknowledgements.
import React,{useState,useSyncExternalStore} from 'react';
import {createRoot} from 'react-dom/client';
import {AdaptiveWorkHome} from '../../src/adaptive-work.jsx';
import {WorkNavigationContext} from '../../src/work-navigation.js';
import {workGroups} from '../../src/work-status.js';
import '../../src/base.css';
import '../../src/reference.css';
import '../../src/work-shell.css';
import '../../src/responsive-navigation.css';
import '../../src/chat-presentation.css';
import responsiveNavigation from '../../src/responsive-navigation.css?raw';
import workShellCss from '../../src/work-shell.css?raw';
import windowControlsCss from '../../src/window-controls-overlay.css?raw';
import chatPresentationCss from '../../src/chat-presentation.css?raw';
import mainRefreshCss from '../../src/main-refresh.css?raw';
import canvasExperienceCss from '../../src/canvas-experience.css?raw';
import compactComposerCss from '../../src/compact-composer.css?raw';
const kinds=Object.keys(workGroups),listeners=new Set(),appListeners=new Set();
let config={},view={},presentation={},snapshot,version=0,epoch=0,readHeld=null,readPending=null,refreshHeld=null;
let mounted=true,visit=0,records=[],calls=[],receipts=[],boot,requests=[],treatment={scheme:'light',css:''};
const notify=()=>{listeners.forEach(fn=>fn());appListeners.forEach(fn=>fn())};
const makeRecords=()=>kinds.flatMap(kind=>Array.from({length:config.counts?.[kind]??8},(_,i)=>({
 id:kind+'-'+i,title:kind+' literal '+i,description:i===0?'Literal detail for '+kind:undefined,
 kind,fingerprint:'fp:'+kind+'-'+i,workspaceId:i%3===0?'managed':i%2?'w1':'w2',
 workspaceName:i%2?'Reports A':'Reports B',workspace:i%2?'/literal/A':'/literal/B',
 location:{kind:i%3===0?'managed':'workspace'},createdAt:1700000000,recentActivityAt:1700000100+i,
 activity:{kind,label:kind==='attention'?'Answer requested':kind==='unread'?'New response':workGroups[kind].title},
 ...config.recordPatch})));
function result(){
 const requestedScope=view.workHomeScope||'all',scope=config.pin||requestedScope,query=view.workHomeQuery||'';
 const groups=Object.fromEntries(kinds.map(kind=>{
  let all=records.filter(r=>(r.kind==='unread'&&r.read?'idle':r.kind)===kind&&(scope==='all'||scope==='managed'?scope==='all'||r.workspaceId==='managed':r.workspaceId===scope));
  if(query.trim())all=all.filter(r=>[r.title,r.description].some(s=>s?.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())));
  const requested=view.workHomePages?.[kind]||0,size=config.pageSize||5,pages=Math.max(1,Math.ceil(all.length/size)),index=Math.min(requested,pages-1),start=index*size;
  return [kind,{items:all.slice(start,start+size),total:all.length,index,pages,start,end:Math.min(all.length,start+size),requestedIndex:requested}];
 }));
 const total=Object.values(groups).reduce((sum,g)=>sum+g.total,0);
 return {scope,requestedScope,query,age:view.navAge||'7d',showAgentCreated:!!view.navShowAgentCreated,hidePinned:!!view.navHidePinned,unfilteredTotal:total,requestedPages:{...view.workHomePages},groups,
  unavailable:!!config.unavailable&&scope!=='all'&&scope!=='managed'};
}
function context(){
 const scope=config.pin||view.workHomeScope||'all';
 return {scope,requestedScope:view.workHomeScope||'all',unavailable:!!config.unavailable&&scope!=='all'&&scope!=='managed',
  ...(scope==='w1'||scope==='w2'?{workspace:{id:scope,path:scope==='w1'?'/literal/A':'/literal/B',name:'Reports',nameQualifier:scope}}:{})};
}
function publish({resource=true}={}){
 const data=result(),old=snapshot;
 snapshot={generation:visit,view:{...view},navigationResourceScope:['literal-home-host','client-'+(config.client||'a'),'home'],
  selectedSessionId:'draft-owner',selectedWorkspaceId:'w1',client:{id:'client-'+(config.client||'a'),hostInstanceId:'literal-home-host'},
  workHomePinnedScope:config.pin||null,navigationResources:config.cold?[]:['workHome'],
  workHome:resource?data:old?.workHome,workHomeContext:config.contextMissing?undefined:context(),
  workspaceShortcuts:[{workspaceId:'w1',name:'Reports',path:'/literal/A'},{workspaceId:'w2',name:'Reports',path:'/literal/B'}],
  navigationResourcePending:config.pending?{workHome:{status:config.pending}}:{},
  navigationResourceRetained:config.retained?{workHome:{}}:{},
  attention:{items:records.filter(r=>r.kind==='unread').map(r=>({id:'completion:'+r.id,sessionId:r.id,fingerprint:r.fingerprint,read:!!r.read})),
   sessions:Object.fromEntries(records.filter(r=>r.kind==='unread'&&!r.read).map(r=>[r.id,1]))},
  privateDraft:'UNCHARGED LITERAL PRIVATE DRAFT'};
 version++;notify();
}
function applyRead(args){
 records=records.map(row=>args.ids.includes('completion:'+row.id)&&args.fingerprints['completion:'+row.id]===row.fingerprint?
  {...row,read:true,activity:{kind:'idle',label:'Idle'}}:row);
 publish();
}
async function dispatch(action,args){
 const commandId='literal-home-command-'+(calls.length+1);
 calls.push({commandId,action,args:structuredClone(args),epoch});
 if(action==='view.update'){
  const previous=snapshot;
  const queryChange=['workHomeScope','workHomeQuery','workHomePages','navAge','navShowAgentCreated','navHidePinned'].some(k=>Object.hasOwn(args.patch,k));
  view={...view,...structuredClone(args.patch)};sessionStorage.setItem('home105-view:'+ (config.client||'a'),JSON.stringify(view));
  if(queryChange)epoch++;
  if(config.holdPage&&queryChange){
   config.pending='pending';readHeld={epoch,resource:structuredClone(result()),previous};
   requests.push(readHeld);
   publish({resource:false});
  }else publish({resource:!(config.holdPage&&readHeld)});
 }else if(action==='attention.read'){
  if(config.readMode==='held')return new Promise((resolve,reject)=>readPending={resolve,reject,args,commandId});
  if(config.readMode==='refused')return {accepted:false,error:'Literal read refused'};
  if(config.readMode==='throw')throw Error('Literal read failed');
  applyRead(args);
 }else if(action==='session.select'){
  if(config.navigateMode==='refused')throw Error('Literal selection refused');
 }else throw Error('Forbidden action '+action);
 const receipt={accepted:true,commandId,fixtureOnly:true};receipts.push(receipt);return receipt;
}
const host={apiVersion:'1.0',instanceId:'home105',clientId:'client-a',
 getSnapshot:()=>snapshot,subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn)},dispatch,
 refreshResources:async()=>{
  calls.push({action:'resource.read',epoch});
  if(config.refreshMode==='held')return new Promise((resolve,reject)=>refreshHeld={resolve,reject,epoch});
  if(config.refreshMode==='throw')throw Error('Literal resource refresh failed');
  config.pending=null;config.cold=false;publish();return snapshot;
 }};
const navigation={newChat:args=>calls.push({action:'INERT_NEW_CHAT_INTENT',args:structuredClone(args)}),
 browse:(...args)=>calls.push({action:'INERT_BROWSE',args}),setPresentation:value=>{
  calls.push({action:'INERT_PRESENTATION',args:value});presentation={...presentation,...value};publish();
 }};
function reset(next={}){
 config={...next};view={workHomeView:'brief',workHomeFilter:'all',workHomeScope:'all',workHomePages:{},...next.view};
 presentation={interfaceDetail:'standard',executionDetail:'standard',density:'comfortable',...next.presentation};
 if(next.resume)view={...view,...JSON.parse(sessionStorage.getItem('home105-view:'+(config.client||'a'))||'{}')};
 epoch++;visit++;mounted=true;records=makeRecords();calls=[];receipts=[];requests=[];readHeld=readPending=refreshHeld=null;publish();boot?.();
}
window.home105={
 setup:reset,state:()=>structuredClone({snapshot,view,presentation,records,calls,receipts,epoch,version,visit,requests:requests.map(({epoch,resource})=>({epoch,resource}))}),
 patchConfig:next=>{config={...config,...next};publish()},
 records:next=>{records=next;publish()},
 view:next=>{void dispatch('view.update',{patch:next})},
 releasePage:({index=requests.length-1}={})=>{
  const held=requests[index];if(!held)throw Error('No captured request '+index);
  // Deliver exactly the named immutable response; no fabricated current reply.
  snapshot={...snapshot,workHome:held.resource};
  if(held.epoch===epoch){config.pending=null;config.holdPage=false;snapshot={...snapshot,navigationResourcePending:{}}}
  version++;notify();
 },
 readReply:(mode='accepted')=>{
  const held=readPending;readPending=null;
  if(mode==='thrown')held.reject(Error('Literal held read failed'));
  else if(mode==='refused')held.resolve({accepted:false,error:'Literal held read refused'});
  else{applyRead(held.args);held.resolve({accepted:true,commandId:held.commandId})}
 },
 refreshReply:(mode='accepted')=>{
  const held=refreshHeld;refreshHeld=null;
  if(mode==='throw')held.reject(Error('Literal delayed refresh failed'));
  else{config.pending=null;config.cold=false;publish();held.resolve(snapshot)}
 },
 leave:()=>{mounted=false;version++;notify()},return:()=>{mounted=true;visit++;publish()},
 listenerCount:()=>listeners.size,
 treatment:next=>{treatment=next;version++;notify()},
 presentation:next=>{presentation={...presentation,...next};version++;notify()},
};
reset(JSON.parse(new URLSearchParams(location.search).get('config')||'{}'));
function App(){
 useSyncExternalStore(fn=>{appListeners.add(fn);return()=>appListeners.delete(fn)},()=>version);
 const [,render]=useState(0);boot=()=>render(n=>n+1);
 return <div id="amp-one" className="a-chat-shell a-approachable-shell a-app-idle" data-work-surface="home" data-part="app"
  data-theme-scheme={treatment.scheme} data-layout="balanced" data-decorations="on"
  data-interface-detail={presentation.interfaceDetail} data-execution-detail={presentation.executionDetail}
  data-density={presentation.density} style={{height:'100vh',width:'100%',display:'flex',flexDirection:'column',overflow:'hidden'}}>
  <style data-fixture-appearance>{treatment.css}</style>
  <style>{responsiveNavigation}</style><style>{workShellCss}</style><style>{windowControlsCss}</style>
  <style>{chatPresentationCss}</style><style>{mainRefreshCss}</style><style>{canvasExperienceCss}</style><style>{compactComposerCss}</style>
  <WorkNavigationContext.Provider value={navigation}>
   {mounted?<AdaptiveWorkHome key={visit} host={host} state={snapshot} act={dispatch} presentation={presentation}/>:<button>Return literal Home</button>}
  </WorkNavigationContext.Provider>
 </div>;
}
createRoot(document.getElementById('fixture')).render(<App/>);