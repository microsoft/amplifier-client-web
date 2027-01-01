import {CanvasControl,CanvasControlsHost,CanvasPrimaryAction,CanvasPrimaryActionsHost,CanvasViewControls,useCanvasVersionLoad,usePrimaryCanvas,canvasLoadSelection,canvasLoadBinding,acceptedCanvasLoad,failedCanvasLoad} from './canvas-controls';
import React,{useCallback,useContext,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {RotateCw} from 'lucide-react';
import {request} from './api';
import {CanvasAppViewer} from './canvas-app-viewer';
import {CanvasViewer,GifCanvasViewer} from './canvas-viewer';
import {BrowserPreview} from './canvas-library';
import {McpAppViewer} from './mcp-app-viewer';
import {McpAppVisibilityProvider,useMcpAppVisibility} from './mcp-app-lifecycle';
import {A2UISurface} from './a2ui';
import './canvas-workspace.css';
import {useCanvasReloadGuard} from './canvas-reload-guard.jsx';
import {hasLocalCanvasEdits} from './canvas-reload-guard.js';
import {canvasReloadAriaKeyShortcut,canvasReloadTooltip,dispatchCanvasReload,isCanvasReloadBlocked,isCanvasReloadShortcut,isFocusInsideCanvas} from './canvas-reload.js';
import {ArtifactFileDetails} from './artifact-file-details';
import {ContextInspector} from './context-inspector';
import {SetupProxyViewer} from './setup-proxy-viewer';

const Surface=({canvas,act})=><A2UISurface surface={canvas.surface} act={act}/>;
const WorkspaceCanvasViewer=props=><CanvasViewer {...props} workspaceManaged/>;
// Every built-in format and every contributed renderer enters the same host.
const builtins=Object.fromEntries(['markdown','text','code','json','jsonl','image','pdf','html','babylon','mermaid','dot'].map(kind=>['builtin.canvas.'+kind,WorkspaceCanvasViewer]));
// Native retained references are not new contributed-renderer SDK kinds.
builtins['builtin.canvas.gif']=GifCanvasViewer;
// A native live view, not an HTML artifact or another prompt-body store.
builtins['builtin.canvas.context-inspector']=({canvas,dispatch})=><ContextInspector key={canvas.view?.reload||0} session={{id:canvas.sessionId}} act={dispatch} open={panel=>dispatch('view.update',{patch:{panel}})}/>;
Object.assign(builtins,{'builtin.canvas.settings':({canvas,dispatch})=><button type="button" className="a-soft" onClick={()=>dispatch('canvas.select',{id:canvas.id})}>Open Settings in Canvas</button>,'builtin.canvas.side-chat':({canvas,dispatch})=><button type="button" className="a-soft" onClick={()=>dispatch('canvas.select',{id:canvas.id})}>Open Side chat in Canvas</button>,'builtin.canvas.browser':BrowserPreview,'builtin.canvas.mcp-app':McpAppViewer,'builtin.canvas.a2ui':Surface,'builtin.canvas.setup-proxy':SetupProxyViewer});
const targetOf=view=>Object.fromEntries(['viewId','resourceId','resourceRevision','generation'].map(key=>[key,view[key]]));
const factoryCache=new Map();
async function loadRenderer(url){
 if(!factoryCache.has(url))factoryCache.set(url,import(/* @vite-ignore */ url).then(module=>{
  const Component=module.default({React});if(typeof Component!=='function')throw Error('The renderer did not export a component.');return Component;
 }).catch(error=>{factoryCache.delete(url);throw error}));
 return factoryCache.get(url);
}

class RendererBoundary extends React.Component{
 state={error:null};
 static getDerivedStateFromError(error){return {error}}
 componentDidCatch(error){this.props.onError(error.message)}
 render(){return this.state.error?this.props.fallback:this.props.children}
}
function Mounted({report}){useEffect(()=>{report('ready','Renderer mounted')},[report]);return null}

export function Renderer({view,canvas,dispatch,recovery,connectionKey,lifecycleRef,active=true}){
 const reloadGuard=useCanvasReloadGuard();
 const targetKey=JSON.stringify(targetOf(view));
 const target=useMemo(()=>JSON.parse(targetKey),[targetKey]);
 const listeners=useRef(new Set()),snapshot=useMemo(()=>({visible:!!canvas.open,viewId:view.viewId,resource:{id:canvas.id,kind:canvas.kind,title:canvas.title,content:canvas.content,surface:canvas.surface,url:canvas.url,path:canvas.path,revision:view.resourceRevision},view:canvas.view||{}}),[canvas,view.viewId,view.resourceRevision]);
 const latest=useRef(snapshot);latest.current=snapshot;
 useEffect(()=>{listeners.current.forEach(listener=>listener())},[snapshot]);
 const host=useMemo(()=>Object.freeze({apiVersion:'1.0',instanceId:target.viewId,viewId:target.viewId,
  getSnapshot:()=>latest.current,subscribe:listener=>{listeners.current.add(listener);return()=>listeners.current.delete(listener)},
  readSource:()=>request(`/api/canvas/views/${target.viewId}/source?`+new URLSearchParams(target)).then(result=>result.content),
  dispatch:(action,args={})=>{
   const mapped={'view.update':'canvas.view','view.report':'canvas.report'}[action];
   if(!mapped)return Promise.reject(Error('Unsupported renderer capability.'));
   return dispatch('canvas.views.command',{...target,action:mapped,args});
  },setDirty:dirty=>reloadGuard.declare(!!dirty,()=>dispatch('canvas.views.dirty',{...target,dirty:!!dirty}))
 }),[target,dispatch,reloadGuard]);
 const report=useMemo(()=> (status,message)=>{
  const result=dispatch('canvas.views.status',{...target,status,message:String(message).slice(0,2000)});
  result.catch(()=>{});return result; // Observe ignored mount reports; preserve settlement for media.
 },[target,dispatch]);
 const bypassed=recovery&&!view.renderer.startsWith('builtin.');
 const reportMounted=useMemo(()=>(status,message)=>report(bypassed||!view.available?'error':status,bypassed?'Recovery mode is displaying the standard viewer.':!view.available?'The saved renderer is unavailable; displaying the standard viewer.':message),[report,bypassed,view.available]);
 const act=useMemo(()=> (action,args={})=>{
  let resolvedAction=action,resolvedArgs=args;
  if(action==='canvas.reload'){
   const raw=args?.reload!==undefined?args.reload:args?.patch?.reload;
   const token=raw===undefined||raw===null?Date.now():raw;
   if(typeof token!=='number'||!Number.isFinite(token)||token<0)return Promise.reject(Error('Invalid reload token.'));
   resolvedAction='canvas.view';
   resolvedArgs={id:args?.id??target.resourceId,patch:{...(args?.patch||{}),reload:token}};
  }
  const result=dispatch('canvas.views.command',{...target,action:resolvedAction,args:resolvedArgs});
  if(resolvedAction==='canvas.report'){result.catch(()=>{});return result}
  return resolvedAction==='canvas.reference'?result:result.catch(()=>{});
 },[target,dispatch]);
 const builtin='builtin.canvas.'+canvas.kind,Default=builtins[builtin];
 const choice=view.choices.find(choice=>choice.id===view.renderer);
 const selected=recovery||!choice?builtin:view.renderer;
 const [external,setExternal]=useState(null),[error,setError]=useState('');
 useEffect(()=>{
  let current=true;setExternal(null);setError('');
  if(builtins[selected])return;
  report('loading','Loading renderer');
  loadRenderer(choice.url).then(Component=>{if(current)setExternal(()=>Component)}).catch(error=>{if(current){setError(error.message);report('error',error.message)}});
  return()=>{current=false};
 },[selected,choice?.url,report]);
 const fail=message=>{setError(message);report('error',message)};
 const fallback=Default?<Default canvas={canvas} act={act} dispatch={dispatch} reportStatus={reportMounted} connectionKey={connectionKey} lifecycleRef={lifecycleRef} active={active}/>:<p role="alert">No standard viewer supports this artifact.</p>;
 const Builtin=builtins[selected],Component=external;
 const remountOnReload=['gif','a2ui','setup-proxy'].includes(canvas.kind);
 const reloadKey=canvas.view?.reload||0;
 return <>
  {(error||!choice||recovery)&&<div role="status" className="a-renderer-notice"><span>{recovery?'Recovery mode uses standard viewers.':error?`This renderer needs attention: ${error}`:'The saved renderer is unavailable. Showing the standard viewer; your artifact is retained.'}</span><button type="button" className="a-link" onClick={()=>dispatch('canvas.views.recover',target)}>Use standard viewer</button></div>}
  {Builtin?<><Builtin key={remountOnReload?reloadKey:undefined} canvas={canvas} act={act} dispatch={dispatch} reportStatus={reportMounted} connectionKey={connectionKey} lifecycleRef={lifecycleRef} active={active}/>{canvas.kind!=='gif'&&<Mounted report={reportMounted}/>}</>:Component?<RendererBoundary key={reloadKey} onError={fail} fallback={fallback}><Component host={host}/><Mounted report={reportMounted}/></RendererBoundary>:error?fallback:<p role="status">Loading viewer…</p>}
 </>;
}

function ResourceView({view,state,dispatch,recovery,lifecycleRef,active=true}){
 const primary=usePrimaryCanvas();
 const [error,setError]=useState(''),[choice,setChoice]=useState(null),[choosing,setChoosing]=useState(false),choicePending=useRef(false);
 const [reloading,setReloading]=useState(false),reloadPending=useRef(false),sectionRef=useRef(null);
 const {state:[load,setLoad],pending:loadPending}=useCanvasVersionLoad();
 const selection=canvasLoadSelection(view),binding=canvasLoadBinding(view);
 const unresolved=load?.selection===selection&&load.needsCheck;
 const canvas=useMemo(()=>state.canvas?{...state.canvas,...(view.app?{app:view.app}:{}),...targetOf(view),renderIdentity:view.renderIdentity,view:view.view||state.canvas.view,renderReports:view.renderReports,quality:view.quality}:null,[state.canvas,view]);
 const server=state.smartTools?.servers?.find(row=>row.id===canvas?.mcp?.serverId);
 const connectionKey=JSON.stringify([server?.status,server?.catalogState,server?.catalogRevision,server?.account,server?.accountBinding,canvas?.mcp?.catalogRevision,canvas?.mcp?.contractFingerprint]);
 const run=async(action,args)=>{try{const result=await dispatch(action,args);setError(result?.result?.status==='deferred'?result.result.reason:'')}catch(error){setError(error.message)}};
 const reloadLabel=canvasReloadTooltip(),reloadKeyShortcut=canvasReloadAriaKeyShortcut();
 const reloadCanvas=useCallback(async()=>{
  if(!canvas||reloadPending.current)return;
  if(isCanvasReloadBlocked({view,workspace:state.canvasWorkspace})){setError('Save or discard your unfinished Canvas edits before reloading.');return}
  if(canvas.kind==='mcp-app'&&!canvas.app&&typeof window!=='undefined'&&typeof window.confirm==='function'){
   if(!window.confirm('Reload this saved tool view? Unfinished input inside it will be reset. Previous tool calls will not be replayed.'))return;
  }
  reloadPending.current=true;setReloading(true);
  try{
   const result=await dispatchCanvasReload({view,canvas,workspace:state.canvasWorkspace,dispatch});
   if(result?.blocked){setError(result.reason||'Save or discard your unfinished Canvas edits before reloading.');return}
   if(result?.result?.status==='deferred'){setError(result.result.reason||'');return}
   setError('');
  }catch(error){setError(error.message||'Could not reload the canvas preview.')}
  finally{reloadPending.current=false;setReloading(false)}
 },[view,canvas,state.canvasWorkspace,dispatch]);
 useEffect(()=>{
  setError('');
 },[view.viewId,view.resourceId,view.resourceRevision,view.generation,view.dirty,canvas?.view?.reload]);
 useEffect(()=>{
  if(!active||!canvas||canvas.kind==='context-inspector'||typeof window==='undefined')return;
  const onKeyDown=event=>{
   if(!isCanvasReloadShortcut(event))return;
   if(!isFocusInsideCanvas(sectionRef.current,typeof document!=='undefined'?document.activeElement:null,event.target))return;
   event.preventDefault();
   reloadCanvas();
  };
  window.addEventListener('keydown',onKeyDown);
  return()=>window.removeEventListener('keydown',onKeyDown);
 },[active,canvas,reloadCanvas]);
 const choose=async(version,confirmed=false)=>{
  if(choicePending.current||loadPending.current||unresolved)return;
  if(hasLocalCanvasEdits()){setError('Save or cancel unfinished Canvas edits before changing the preview.');return}
  const executable=['html','babylon'].includes(canvas?.kind)&&!canvas?.app;
  if(executable&&!confirmed&&(version??view.latestVersion)!==view.runningVersion){
   setChoice({id:view.resourceId,version,exactVersion:version??view.latestVersion,target:targetOf(view)});return;
  }
  choicePending.current=true;setChoosing(true);
  if(confirmed){loadPending.current=true;setLoad({selection,binding,pending:true,source:'details'})}
  try{
   const result=confirmed
    ?await dispatch('canvas.views.loadVersion',{...choice.target,version:choice.exactVersion,followLatest:choice.version===null})
    :await dispatch('canvas.select',{id:view.resourceId,...(version!=null?{version}:{})});
   if(!result?.accepted)throw Error('The saved version was not selected.');
   if(confirmed){const feedback=acceptedCanvasLoad(result);setLoad(feedback?{selection,binding,source:'details',...feedback}:null)}
   setChoice(null);setError('');
  }catch(error){
   if(confirmed){const feedback=failedCanvasLoad(error);setLoad({selection,binding,source:'details',...feedback});if(feedback.needsCheck)setChoice(null)}
   else setError(error.message);
  }
  finally{choicePending.current=false;setChoosing(false);if(confirmed)loadPending.current=false}
 };
 useEffect(()=>{setChoice(null);setError('')},[view.resourceId,view.resourceRevision,view.generation]);
 const viewAttr=active?{'data-canvas-view':view.viewId}:{'data-canvas-parked-view':view.viewId};
 if(canvas?.kind==='context-inspector')return <section ref={sectionRef} className="a-resource-view" {...viewAttr} aria-label="Context inspector view"><div className="a-resource-renderer"><Renderer key={view.resourceId} view={view} canvas={canvas} dispatch={dispatch} recovery={recovery}/></div></section>;
 return <CanvasViewControls label="Artifact controls"><section ref={sectionRef} className="a-resource-view" {...viewAttr} aria-label="Artifact view">
  {canvas&&!primary&&<CanvasPrimaryAction><button type="button" className="a-icon a-canvas-reload" aria-label="Reload canvas preview" aria-keyshortcuts={reloadKeyShortcut} title={reloadLabel} data-tooltip={reloadLabel} data-action="canvas.view" data-canvas-reload="true" aria-disabled={reloading||undefined} onClick={reloadCanvas}><RotateCw aria-hidden="true"/></button></CanvasPrimaryAction>}
  <CanvasControl><div className="a-resource-view-controls a-canvas-toolbar">
   {!!view.versions?.length&&<><label>Version<select aria-label="Artifact version" disabled={!!unresolved} value={view.selectedVersion??'latest'} onChange={event=>choose(event.target.value==='latest'?null:Number(event.target.value))}>
    <option value="latest">Latest · Version {view.latestVersion}</option>
    {view.versions.slice().reverse().map(version=><option key={version.version} value={version.version}>Version {version.version}{version.createdAt?' · '+new Date(version.createdAt*1000).toLocaleString():''}</option>)}
   </select></label>{view.selectedVersion!=null&&<><button type="button" className="a-link" onClick={()=>choose(null)}>Go to Latest</button>{canvas?.app&&<button type="button" className="a-soft" onClick={()=>run('canvas.apps.restore',{id:view.resourceId,sessionId:canvas.sessionId,version:view.selectedVersion,expectedRevision:view.latestVersion,expectedStateRevision:view.latestStateRevision})}>Restore as new version</button>}{!canvas?.app&&!['mcp-app','browser','gif'].includes(canvas?.kind)&&<button type="button" className="a-soft" onClick={()=>run('canvas.versions.restore',{id:view.resourceId,sessionId:canvas.sessionId,version:view.selectedVersion,expectedRevision:view.latestVersion})}>Restore as new version</button>}</>}</>}
   {choice?.id===view.resourceId&&<div role="group" aria-label="Confirm saved preview version"><p>Loading v{choice.exactVersion} resets the current preview, discards its local input and runs the saved code.</p><button type="button" className="a-soft" disabled={choosing} onClick={()=>setChoice(null)}>Keep current preview</button><button type="button" className="a-soft" disabled={choosing} onClick={()=>choose(choice.exactVersion,true)}>Load v{choice.exactVersion} — resets preview and runs its code</button></div>}
   <label>Open with<select aria-label="Open with" value={view.renderer} onFocus={()=>dispatch('canvas.views.inspect',{}).catch(()=>{})} onChange={event=>run('canvas.views.renderer',{...targetOf(view),renderer:event.target.value})}>
    {!view.available&&<option value={view.renderer}>Unavailable renderer</option>}
    {view.choices.map(choice=><option key={choice.id} value={choice.id}>{choice.label}</option>)}
   </select></label>
   <ArtifactFileDetails target={{id:view.resourceId,version:view.runningVersion??view.selectedVersion??view.latestVersion,sessionId:canvas?.sessionId}} placement={JSON.stringify([view.filePaths?.base,view.filePaths?.workspace])} dispatch={dispatch}>
    {view.fileReveal&&<><p>On {view.fileReveal.host.label}</p><p>{view.fileReveal.detail}</p>{view.fileReveal.available?<button type="button" onClick={()=>run('canvas.views.reveal',{...targetOf(view),hostId:view.fileReveal.host.id,instanceId:view.fileReveal.instanceId})}>{view.fileReveal.label} on {view.fileReveal.host.label}</button>:<p>No supported desktop file manager is available on this host.</p>}</>}
   </ArtifactFileDetails>
  </div></CanvasControl>
  {view.selectedVersion!=null&&<p role="status" className="a-renderer-notice"><span>{canvas?.kind==='browser'?'Saved address · Website is live':'Saved version · Read only'}</span>{canvas?.kind==='mcp-app'&&<button type="button" className="a-link" onClick={()=>run('canvas.select',{id:view.resourceId})}>Open live view</button>}</p>}
  {error&&<p role="alert" className="a-renderer-notice">{error}</p>}
  {load?.selection===selection&&load.source==='details'&&load.error&&(load.needsCheck||load.binding===binding)&&<CanvasControl><p role="alert" className="a-renderer-notice">{load.error}{load.needsCheck&&' Use Refresh in Canvas details to check the current version.'}</p></CanvasControl>}
  <div className="a-resource-renderer">{canvas?.app?<CanvasAppViewer key={view.resourceId+':'+(view.selectedVersion??'latest')} canvas={canvas} dispatch={dispatch}/>:canvas?<Renderer key={view.resourceId+':'+(view.renderIdentity||view.resourceRevision+':'+view.generation)} view={view} canvas={canvas} dispatch={dispatch} recovery={recovery} connectionKey={connectionKey} lifecycleRef={lifecycleRef} active={active}/>:<p role="status">Loading saved artifact…</p>}</div>
 </section></CanvasViewControls>;
}

export const DEFAULT_CANVAS_POOL_SIZE=4;
const POOLABLE_CANVAS_KINDS=new Set(['mcp-app','html','babylon']);
export function isPoolableCanvas(state,view,recovery=false){
 const canvas=state?.canvas;
 if(!view||!canvas||canvas.app||canvas.readOnlyVersion||canvas.selectedVersion!=null||view.selectedVersion!=null)return false;
 const renderer=recovery||!view.choices?.some(choice=>choice.id===view.renderer)?'builtin.canvas.'+canvas.kind:view.renderer;
 if(!renderer.startsWith('builtin.canvas.'))return false;
 return POOLABLE_CANVAS_KINDS.has(canvas.kind);
}
export function canvasPresentationKey(resourceId,view,canvas){
 if(!resourceId)return null;
 const version=view?.runningVersion??view?.selectedVersion??canvas?.runningVersion??canvas?.selectedVersion??view?.latestVersion??canvas?.revision??null;
 return version!=null?`${resourceId}:${version}`:null;
}
export function canvasResourceIdentity(state,view,recovery=false){
 const renderer=view&&(recovery||!view.choices?.some(choice=>choice.id===view.renderer)?'builtin.canvas.'+state.canvas?.kind:view.renderer);
 // Native Canvas Apps already own revision changes and dirty-state recovery.
 // Their original selected-version key must not be preempted by this MCP slot.
 const documentIdentity=state.canvas?.app?(view?.selectedVersion??'latest'):view?.renderIdentity||`${view?.resourceRevision}:${view?.generation}`;
 return view?JSON.stringify([state.client?.hostInstanceId,state.client?.historyScope,state.selectedSessionId,view.viewId,view.resourceId,state.canvas?.kind,!!state.canvas?.app,renderer,documentIdentity]):null;
}
export function CanvasWorkspace({state,dispatch,hidden=false}){
 const recovery=typeof location!=='undefined'&&new URLSearchParams(location.search).get('shell')==='recovery';
 const allViews=state.canvasWorkspace?.views||[];
 // Settings and Side Chat are injected live views with their own session state.
 const view=!['settings','side-chat'].includes(state.canvas?.kind)&&!state.canvas?._presentationDisposed&&allViews.find(view=>view.viewId==='primary');
 const identity=canvasResourceIdentity(state,view,recovery);
 const scopeKey=JSON.stringify([state.client?.hostInstanceId??null,state.client?.historyScope??null]);
 const snapshot=view?{
  identity,view,state:{canvas:state.canvas,canvasWorkspace:state.canvasWorkspace,smartTools:{servers:state.smartTools?.servers}},dispatch,recovery,
  mcp:state.canvas?.kind==='mcp-app'&&!state.canvas?.app,
  poolable:isPoolableCanvas(state,view,recovery),
  scopeKey,
  sessionId:state.selectedSessionId??null,
  resourceKey:JSON.stringify([state.selectedSessionId??null,view.resourceId??null]),
  presentationKey:canvasPresentationKey(view.resourceId,view,state.canvas),
 }:null;
 const disposedResourceId=state.canvas?._presentationDisposed?(state.canvas.id??null):null;
 const inlinePresentationKeys=useMemo(()=>{
  const keys=new Set();
  for(const item of allViews){
   if(item.viewId==='primary'||!item.resourceId)continue;
   const key=canvasPresentationKey(item.resourceId,item,null);
   if(key)keys.add(key);
  }
  return keys;
 },[allViews]);
 return <RetainedCanvasResource desired={snapshot} open={!!state.canvas?.open} pending={!!state.navigationPending} hidden={hidden}
  artifacts={state.canvasArtifacts??null} sessionId={state.selectedSessionId??null} scopeKey={scopeKey}
  disposedResourceId={disposedResourceId} inlinePresentationKeys={inlinePresentationKeys}/>;
}

// Parked slots skip re-renders while concealed so chat streaming does not
// re-render every hidden iframe subtree.
const PooledSlot=React.memo(function PooledSlot({View,snapshot,active,concealed,visible,controls,actions,token,lifecycleRef}){
 return <CanvasControlsHost.Provider value={concealed&&controls!==undefined?null:controls}>
  <CanvasPrimaryActionsHost.Provider value={concealed&&actions!==undefined?null:actions}>
   <McpAppVisibilityProvider visible={visible}>
    <div className="a-canvas-workspace-slot" data-canvas-slot={token} data-canvas-slot-active={active&&!concealed?'true':'false'} hidden={concealed} inert={concealed}>
     <View {...snapshot} active={active} lifecycleRef={lifecycleRef}/>
    </div>
   </McpAppVisibilityProvider>
  </CanvasPrimaryActionsHost.Provider>
 </CanvasControlsHost.Provider>;
},(prev,next)=>{
 if(prev.concealed&&next.concealed&&prev.active===next.active&&prev.visible===next.visible&&prev.snapshot===next.snapshot&&prev.View===next.View&&prev.token===next.token
  &&(prev.controls!==undefined)===(next.controls!==undefined)&&(prev.actions!==undefined)===(next.actions!==undefined)){
  return true;
 }
 return prev.View===next.View&&prev.snapshot===next.snapshot&&prev.active===next.active&&prev.concealed===next.concealed
  &&prev.visible===next.visible&&prev.controls===next.controls&&prev.actions===next.actions&&prev.token===next.token&&prev.lifecycleRef===next.lifecycleRef;
});

// Bounded LRU keep-alive pool for interactive Canvas views (MCP Apps, HTML,
// Babylon). Entries stay in append-only creation order so existing iframes are
// never moved in the DOM; inactive entries are concealed with hidden/inert,
// MCP visibility=false, and detached external portals. Evictions, tab closes,
// upgrades, and non-poolable swaps retire MCP Apps gracefully before removal.
export function RetainedCanvasResource({
 desired,open,pending=false,hidden=false,View=ResourceView,maxEntries=DEFAULT_CANVAS_POOL_SIZE,
 artifacts=null,sessionId=null,scopeKey=null,disposedResourceId=null,inlinePresentationKeys=null,
}){
 const controls=useContext(CanvasControlsHost),actions=useContext(CanvasPrimaryActionsHost),visible=useMcpAppVisibility(open);
 const admit=visible&&!hidden&&!pending;
 const capacity=Math.max(1,Number.isFinite(maxEntries)?Math.floor(maxEntries):DEFAULT_CANVAS_POOL_SIZE);
 const serial=useRef(0),useTick=useRef(0),alive=useRef(true),retiringTokens=useRef(new Set()),completedRetirements=useRef(new Set()),lastCurrentToken=useRef(null);
 const createEntry=snap=>({
  token:++serial.current,
  identity:snap.identity,
  resourceKey:snap.resourceKey??null,
  sessionId:snap.sessionId??null,
  resourceId:snap.view?.resourceId??snap.state?.canvas?.id??null,
  presentationKey:snap.presentationKey??canvasPresentationKey(snap.view?.resourceId??snap.state?.canvas?.id??null,snap.view,snap.state?.canvas),
  scopeKey:snap.scopeKey??null,
  poolable:!!snap.poolable&&capacity>1,
  mcp:!!snap.mcp,
  snapshot:snap,
  lastUsed:++useTick.current,
  retiring:false,
  lifecycleRef:{current:null},
 });
 const [entries,setEntries]=useState(()=>desired&&admit?[createEntry(desired)]:[]);
 const matched=desired?entries.find(entry=>!entry.retiring&&entry.identity===desired.identity):null;
 // Hidden newly selected artifacts are not initialized. A mounted view is kept
 // when merely hidden; GIF keeps its pre-existing close/disposal behavior.
 const target=desired&&(admit||(matched&&desired.state?.canvas?.kind!=='gif'))?desired:null;
 useLayoutEffect(()=>{
  alive.current=true;
  return()=>{alive.current=false;};
 },[]);
 useLayoutEffect(()=>{
  if(completedRetirements.current.size){
   const present=new Set(entries.map(entry=>entry.token));
   for(const token of completedRetirements.current){
    if(!present.has(token)&&!retiringTokens.current.has(token))completedRetirements.current.delete(token);
   }
  }
  if(pending)return;
  const targetPoolable=!!target?.poolable&&capacity>1;
  const evictTokens=new Set();
  for(const entry of entries){
   if(entry.retiring)continue;
   const isCurrent=!!target&&entry.identity===target.identity;
   if(scopeKey!=null&&entry.scopeKey!=null&&entry.scopeKey!==scopeKey){evictTokens.add(entry.token);continue;}
   if(entry.resourceId!=null&&disposedResourceId!=null&&entry.resourceId===disposedResourceId&&!isCurrent){evictTokens.add(entry.token);continue;}
   if(entry.presentationKey!=null&&inlinePresentationKeys?.has(entry.presentationKey)&&!isCurrent){evictTokens.add(entry.token);continue;}
   if(Array.isArray(artifacts)&&sessionId!=null&&entry.sessionId===sessionId&&entry.resourceId!=null&&!isCurrent){
    if(!artifacts.some(row=>row.id===entry.resourceId&&row.tabOpen)){evictTokens.add(entry.token);continue;}
   }
   if((!entry.poolable||capacity<=1)&&!isCurrent){evictTokens.add(entry.token);continue;}
   if(artifacts==null&&!desired&&!hidden&&visible&&(sessionId==null||entry.sessionId===sessionId)){evictTokens.add(entry.token);continue;}
   if(target&&!matched&&entry.resourceKey!=null&&target.resourceKey!=null&&entry.resourceKey===target.resourceKey&&entry.identity!==target.identity){
    evictTokens.add(entry.token);continue;
   }
  }
  const willRetire=entry=>entry.retiring||(evictTokens.has(entry.token)&&entry.mcp&&!!entry.lifecycleRef.current);
  const willRemoveNow=entry=>!entry.retiring&&evictTokens.has(entry.token)&&(!entry.mcp||!entry.lifecycleRef.current);
  let blocked=false;
  if(target&&!matched){
   // Never revive a retiring instance of the same identity or overlap a retiring
   // version of the same resource.
   if(entries.some(entry=>willRetire(entry)&&entry.identity===target.identity))blocked=true;
   if(target.resourceKey!=null&&entries.some(entry=>willRetire(entry)&&entry.resourceKey===target.resourceKey))blocked=true;
   if(!blocked){
    if(capacity<=1){
     if(entries.some(entry=>willRetire(entry)))blocked=true;
    }else if(!targetPoolable){
     // Non-poolable views share one immediate slot without evicting pooled iframes.
     if(entries.some(entry=>!entry.poolable&&willRetire(entry)))blocked=true;
    }else{
     const survivingPoolable=entries.filter(entry=>entry.poolable&&!willRemoveNow(entry));
     if(survivingPoolable.length>=capacity){
      const retiringPoolable=survivingPoolable.filter(entry=>willRetire(entry));
      if(survivingPoolable.length-retiringPoolable.length<capacity){
       blocked=true;
      }else{
       const needed=survivingPoolable.length-retiringPoolable.length-capacity+1;
       const victims=survivingPoolable
        .filter(entry=>!entry.retiring&&!evictTokens.has(entry.token)&&entry.identity!==target.identity)
        .sort((a,b)=>(a.snapshot.view?.dirty?1:0)-(b.snapshot.view?.dirty?1:0)||a.lastUsed-b.lastUsed)
        .slice(0,needed);
       for(const victim of victims)evictTokens.add(victim.token);
       if(entries.filter(entry=>entry.poolable&&!willRemoveNow(entry)).length>=capacity)blocked=true;
      }
     }
    }
   }
  }
  let changed=false;
  const toStartRetiring=[];
  const syncRemovedTokens=new Set();
  for(const entry of entries){
   if(!entry.retiring&&evictTokens.has(entry.token)){
    changed=true;
    if(entry.mcp&&entry.lifecycleRef.current)toStartRetiring.push(entry);
    else syncRemovedTokens.add(entry.token);
   }else if(matched&&entry.token===matched.token&&target){
    // Refresh snapshot, presentation key, and poolability in place (e.g. an
    // automatically pinned MCP App transitions from live to read-only while
    // retaining its mounted DOM, then retires cleanly once the user leaves it).
    entry.snapshot=target;
    entry.poolable=!!target.poolable&&capacity>1;
    entry.presentationKey=target.presentationKey??canvasPresentationKey(entry.resourceId,target.view,target.state?.canvas);
    if(admit)entry.lastUsed=++useTick.current;
   }
  }
  const newEntry=target&&!matched&&!blocked?createEntry(target):null;
  if(newEntry)changed=true;
  const startTokens=new Set(toStartRetiring.map(entry=>entry.token));
  for(const retiringEntry of toStartRetiring){
   const token=retiringEntry.token;
   if(retiringTokens.current.has(token))continue;
   retiringTokens.current.add(token);
   let wait;try{wait=retiringEntry.lifecycleRef.current.retire()}catch{wait=Promise.resolve();}
   Promise.resolve(wait).catch(()=>{}).then(()=>{
    retiringTokens.current.delete(token);
    completedRetirements.current.add(token);
    if(!alive.current)return;
    setEntries(current=>current.filter(item=>item.token!==token));
   });
  }
  if(changed){
   // Always use functional setEntries filtering completedRetirements so an
   // async retirement completion can never be resurrected by a stale snapshot.
   setEntries(current=>{
    const next=[];
    for(const item of current){
     if(completedRetirements.current.has(item.token)||syncRemovedTokens.has(item.token))continue;
     if(!item.retiring&&startTokens.has(item.token))next.push({...item,retiring:true});
     else next.push(item);
    }
    if(newEntry&&!next.some(item=>item.token===newEntry.token))next.push(newEntry);
    return next;
   });
  }
 });
 const activeEntry=!pending&&target?entries.find(entry=>!entry.retiring&&entry.identity===target.identity):null;
 if(activeEntry)lastCurrentToken.current=activeEntry.token;
 else if(!pending&&!target&&!entries.some(entry=>entry.token===lastCurrentToken.current))lastCurrentToken.current=null;
 const currentToken=activeEntry?activeEntry.token:(pending?lastCurrentToken.current:null);
 const workspaceConcealed=!visible||hidden||pending||!activeEntry;
 // undefined means controls are inline, not a portal waiting for its host.
 // Preserve that mode when hidden: switching it to null changes the wrapper
 // tree in CanvasViewControls and remounts the retained iframe. Inline controls
 // are already hidden/inert with this resource; only external portals need null.
 return <div className="a-canvas-workspace" hidden={workspaceConcealed} inert={workspaceConcealed}>
  {entries.map(entry=>{
   const isCurrentSlot=currentToken!==null&&entry.token===currentToken;
   const isActive=!!activeEntry&&entry.token===activeEntry.token&&!workspaceConcealed;
   const entryConcealed=!isActive;
   // Pass fresh target props to the matched entry even while concealed so
   // open=false and peer modelContext updates apply without a 1-render lag.
   const entrySnapshot=!entry.retiring&&matched&&entry.token===matched.token&&target?target:entry.snapshot;
   return <PooledSlot key={entry.token} View={View} snapshot={entrySnapshot} active={isCurrentSlot} concealed={entryConcealed}
    visible={visible&&isActive} controls={controls} actions={actions} token={entry.token} lifecycleRef={entry.lifecycleRef}/>;
  })}
 </div>;
}
