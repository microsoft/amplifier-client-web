import {CanvasControl} from './canvas-controls';
import {McpContractReview} from './mcp-contract-review';
import React,{useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {AppBridge} from '@modelcontextprotocol/ext-apps/app-bridge';
import {McpSandboxTransport,sandboxDescriptor,SANDBOX_NONCE} from './mcp-app-proxy.js';
import {McpOperation} from './mcp-tasks.jsx';
import {AlertCircle,Check,Info,Loader,RefreshCw} from 'lucide-react';
import {request} from './api';
import {useMcpAppTheme} from './mcp-app-theme';
import {MCP_MODEL_CONTEXT,MCP_VISIBILITY,useMcpAppVisibility} from './mcp-app-lifecycle';
import {createMcpReadGate} from './mcp-app-reads';
import {createMcpTeardown,registerMcpRetirement} from './mcp-app-teardown.js';
import {keepMcpRequestAlive} from './mcp-app-progress.js';

// The iframe can call tools only through its saved server binding. No host
// credentials, app_control handle, or server selector crosses postMessage.
async function command(action,args,signal,id=crypto.randomUUID()){
 const accepted=await request('/api/actions',{method:'POST',body:{id,action,args},signal});
 if(!accepted.operationId)return accepted;
 const deadline=Date.now()+310000;
 while(Date.now()<deadline){
  if(signal?.aborted)throw new Error('This view closed. Tool work has not been cancelled.');
  const op=await request(`/api/smart-tools/operations/${encodeURIComponent(accepted.operationId)}`,{signal});
  if(op.status==='completed')return op.result;
  if(op.status==='failed'&&op.result?.isError)return op.result;
  if(['failed','interrupted'].includes(op.status))throw new Error(op.error||'Tool work was interrupted; it was not replayed.');
  await new Promise(resolve=>setTimeout(resolve,350));
 }
 throw new Error('No completion received. Inspect Smart Tools activity before retrying.');
}

const availabilityPhase=status=>['ready','saved_version'].includes(status)?'ready':['contract_changed','review_required'].includes(status)?'review':'error';

const viewTarget=canvas=>Object.fromEntries(['viewId','resourceId','resourceRevision','generation'].filter(key=>canvas[key]!=null).map(key=>[key,canvas[key]]));
const viewUrl=(canvas,path,params={})=>{const query=new URLSearchParams({...viewTarget(canvas),...params}).toString();return `/api/canvas/${encodeURIComponent(canvas.id)}/${path}${query?'?'+query:''}`};

async function callTool(canvas,params,signal,onOperation){
 const id=crypto.randomUUID(),deadline=Date.now()+310000;
 let op=await request(viewUrl(canvas,'tools/call'),{method:'POST',body:{id,expectedRevision:canvas.revision||1,name:params.name,arguments:params.arguments||{}},signal});
 // A long-running call may outlive the HTTP wait. Inspect the same receipt;
 // never retry the mutation if the connection itself was lost.
 while(['pending','running','queued','input_required','input-required','working'].includes(op.status)||op.pendingInput?.status==='pending'||op.task&&!['completed','failed','cancelled'].includes(op.task.status)){
  onOperation?.(op);
  if(signal?.aborted||Date.now()>=deadline)throw new Error('No completion received. Inspect Smart Tools activity before retrying; input was not replayed.');
  await new Promise(resolve=>setTimeout(resolve,350));
  op=await request(`/api/smart-tools/operations/${encodeURIComponent(id)}`,{signal});
 }
 onOperation?.(op);
 if(op.status==='completed'||op.result?.isError)return op.result;
 throw new Error(op.error||'Tool work was interrupted; it was not replayed.');
}

function useHostTheme(scheme){
 const media=()=>window.matchMedia('(prefers-color-scheme: dark)');
 const [systemTheme,setSystemTheme]=useState(()=>media().matches?'dark':'light');
 useEffect(()=>{
  if(scheme!=='system')return;
  const query=media(),change=event=>setSystemTheme(event.matches?'dark':'light');
  setSystemTheme(query.matches?'dark':'light');
  query.addEventListener('change',change);
  return()=>query.removeEventListener('change',change);
 },[scheme]);
 return scheme==='dark'||scheme==='light'?scheme:systemTheme;
}

export function McpAppViewer({canvas,act,dispatch=act,connectionKey,lifecycleRef,active=true}){
 const frame=useRef(null),current=useRef(canvas),actRef=useRef(act),bridgeRef=useRef(null),hostContext=useRef(null),themeRef=useRef(),[status,setStatus]=useState({phase:'loading',text:'Connecting tool view…'});
 const lastSettledReport=useRef(null),reportedGeneration=useRef(null),mountGeneration=useRef(canvas.generation);
 const [resumeEpoch,setResumeEpoch]=useState(0);
 actRef.current=act;
 const connection=useRef(null),booted=useRef(false),[recovery,setRecovery]=useState(null),[recovering,setRecovering]=useState(false);
 const renderReport=useRef(null),resetCatalog=useRef(null),refreshConnection=useRef(null),lastConnection=useRef(null);
 const reconnectRevision=useRef(0),availabilityEpoch=useRef(0);
 const retiring=useRef(null),lastSyncedContextJson=useRef(null),pendingOwnWrites=useRef([]),ownWriteIds=useRef([]),lastRemoteWriteId=useRef(null),contextWriteChain=useRef(Promise.resolve()),newestContextWrite=useRef(null);
 const [frameVersion,setFrameVersion]=useState(0),frameSerial=useRef(0),frameUsed=useRef(false),frameWait=useRef(null);
 const bindFrame=useCallback(node=>{
  frame.current=node;
  const waiting=frameWait.current;
  if(node&&waiting?.version===frameVersion){frameWait.current=null;waiting.resolve(node);}
 },[frameVersion]);
 const [toolOperation,setToolOperation]=useState(null);
 const rememberConnection=value=>{
  const previous=connection.current;connection.current=value;setRecovery(value);
  if(booted.current&&previous&&previous.status!=='ready'&&value?.status==='ready'){
   // The allowed lists become available again. Notify the existing app using
   // SDK catalog notifications; never replay input/results or remount its draft.
   resetCatalog.current?.();
   const bridge=bridgeRef.current;
   const report=renderReport.current;
   if(bridge)Promise.all([bridge.sendToolListChanged(),bridge.sendResourceListChanged()]).catch(error=>{if(bridgeRef.current===bridge)report?.('error',error.message);});
  }
 };
 const renderIdentity=canvas.renderIdentity||JSON.stringify([canvas.resourceRevision,canvas.generation]);
 const theme=useHostTheme(useMcpAppTheme());
 const visible=useMcpAppVisibility(canvas.open!==false&&!canvas.visibilityPending),visibleRef=useRef(visible);
 visibleRef.current=visible;
 current.current=canvas;
 themeRef.current=theme;
 useEffect(()=>{
  const bridge=bridgeRef.current,previous=hostContext.current;
  if(!bridge||!previous||!booted.current||previous.theme===theme&&previous[MCP_VISIBILITY]===visible)return;
  const next={...previous,theme,[MCP_VISIBILITY]:visible};
  hostContext.current=next;
  bridge.setHostContext(next);
 },[theme,visible]);
 const normalizeContext=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:{};
 const canonicalValue=value=>Array.isArray(value)?value.map(canonicalValue):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonicalValue(value[key])])):value;
 const canonicalJson=value=>JSON.stringify(canonicalValue(value));
 const syncRemoteContext=(bridge,mcp)=>{
  if(!bridge||current.current.readOnlyVersion)return;
  const incoming=normalizeContext(mcp?.context);
  const serialized=canonicalJson(incoming);
  const writeId=typeof mcp?.contextWriteId==='string'&&mcp.contextWriteId?mcp.contextWriteId:null;
  if(writeId){
   const own=ownWriteIds.current.indexOf(writeId);
   if(own!==-1){
    // An own write stays own after its POST is answered: its frame is rendered
    // later than the answer, often after the next own write was submitted.
    ownWriteIds.current.splice(0,own);
    pendingOwnWrites.current=[];
    return;
   }
   if(writeId===lastRemoteWriteId.current)return;
   lastRemoteWriteId.current=writeId;
  }else{
   const queue=pendingOwnWrites.current;
   const match=queue.findIndex(entry=>entry.serialized===serialized);
   if(match!==-1){
    queue.splice(0,match+1);
    return;
   }
   if(serialized===lastSyncedContextJson.current)return;
  }
  // Delivering a remote context replaces what the app displays, so any later
  // frame carrying an earlier own write is a real state transition and must
  // reach the app instead of being suppressed.
  ownWriteIds.current=[];
  pendingOwnWrites.current=[];
  lastSyncedContextJson.current=serialized;
  const patch={[MCP_MODEL_CONTEXT]:incoming};
  if(typeof bridge.sendHostContextChange==='function')bridge.sendHostContextChange(patch);
  else if(hostContext.current){
   const next={...hostContext.current,...patch};
   hostContext.current=next;
   bridge.setHostContext(next);
  }
 };
 useEffect(()=>{
  const bridge=bridgeRef.current;
  if(!bridge||!hostContext.current||!booted.current||canvas.readOnlyVersion)return;
  syncRemoteContext(bridge,canvas.mcp);
 },[canvas.mcp?.context,canvas.mcp?.contextUpdatedAt,canvas.mcp?.contextWriteId,canvas.readOnlyVersion]);
 useEffect(()=>{
  if(!active)return;
  if(!booted.current){
   if(mountGeneration.current!==canvas.generation){
    mountGeneration.current=canvas.generation;
    setResumeEpoch(epoch=>epoch+1);
   }
   return;
  }
  if(!lastSettledReport.current||reportedGeneration.current===canvas.generation)return;
  const {phase,text}=lastSettledReport.current;
  reportedGeneration.current=canvas.generation;
  actRef.current('canvas.report',{id:canvas.id,part:'mcp-app',status:phase==='ready'?'ready':phase==='error'?'error':'pending',message:text});
 },[active,canvas.id,canvas.generation,renderIdentity]);
 useLayoutEffect(()=>{
  lastSettledReport.current=null;reportedGeneration.current=null;mountGeneration.current=current.current.generation;
  const controller=new AbortController();let bridge,teardown,resizeObserver,checkTimer,proxyTimer,initTimer,live=true,proxyReady=false,proxyFailed=false,initialized=false,lastReport='',availabilityRevision=0,latestAvailability;
  const clearTimers=()=>{clearTimeout(checkTimer);clearTimeout(proxyTimer);clearTimeout(initTimer);};
  const requireLive=()=>{if(!live)throw new Error('This tool view is closing. Input was not replayed.');if(!initialized)throw new Error('Initialize the tool view before sending requests.');};
  const reads=createMcpReadGate({isVisible:()=>visibleRef.current});
  let catalog;
  const clearCatalog=()=>{catalog=undefined};resetCatalog.current=clearCatalog;
  const listTools=()=>{requireLive();return current.current.readOnlyVersion||connection.current?.author==='agent'?Promise.resolve({tools:[]}):catalog||(catalog=request(viewUrl(current.current,'tools'),{signal:controller.signal}).catch(error=>{catalog=null;throw error}))};
  const report=(phase,text)=>{if(!live||lastReport===phase+text)return;lastReport=phase+text;setStatus({phase,text});lastSettledReport.current={phase,text};reportedGeneration.current=current.current.generation;actRef.current('canvas.report',{id:canvas.id,part:'mcp-app',status:phase==='ready'?'ready':phase==='error'?'error':'pending',message:text})};
  renderReport.current=report;
  const inspectConnection=()=>{
   const epoch=++availabilityEpoch.current;
   const check=++availabilityRevision;
   latestAvailability=(async()=>{try{
    const availability=await request(viewUrl(current.current,'status'),{signal:controller.signal});
    if(live&&check===availabilityRevision&&epoch===availabilityEpoch.current){
     rememberConnection(availability);
     if(initialized)report(availabilityPhase(availability.status),availability.message);
     clearCatalog();
    }
    return availability;
   }catch(error){if(live&&check===availabilityRevision&&epoch===availabilityEpoch.current)report('error',error.message);throw error}})();
   return latestAvailability;
  };
  refreshConnection.current=inspectConnection;
  const start=async()=>{
   // Reload/document replacement keeps the old iframe alive until its teardown
   // response or deadline. A later replacement supersedes this pending start.
   if(retiring.current)await retiring.current;
   if(!live)return;
   let pending=inspectConnection(),availability;
   while(live){
    try{availability=await pending}catch(error){if(pending===latestAvailability)throw error}
    if(pending===latestAvailability)break;pending=latestAvailability;
   }
   if(!live)return;
   if(availability.source!=='available'){report('error',availability.message);return}
   if(availability.sandbox?.ready===false){report('error',availability.sandbox.message||'Tool sandbox is unavailable.');return}
   const sandbox=sandboxDescriptor(await request(viewUrl(current.current,'sandbox'),{signal:controller.signal}),location.origin);
   if(!live)return;
   clearTimeout(checkTimer);
   const mountCandidate=async(index)=>{
    const candidate=sandbox.candidates[index];
    if(!live||!candidate)return;
    // A new nonce changes only the URL fragment. Navigating the same iframe
    // would retain the old one-shot proxy instead of running its handshake.
    // Replace its browsing context only AFTER the previous teardown settled.
    let targetFrame=frame.current;
    if(frameUsed.current){
     targetFrame=await new Promise(resolve=>{
      const version=++frameSerial.current;
      frameWait.current={version,resolve,owner:controller};
      setFrameVersion(version);
     });
     if(!live||!targetFrame)return;
    }
    frameUsed.current=true;
    resizeObserver?.disconnect();
    const dimensions=()=>{const size=targetFrame?.getBoundingClientRect?.();return {width:Math.max(0,Math.round(size?.width||0)),height:Math.max(0,Math.round(size?.height||0))};};
    const savedContext=current.current.mcp?.context;
    const hasSavedContext=savedContext&&typeof savedContext==='object'&&!Array.isArray(savedContext)&&Object.keys(savedContext).length>0;
    pendingOwnWrites.current=[];
    ownWriteIds.current=[];
    contextWriteChain.current=Promise.resolve();
    newestContextWrite.current=null;
    lastRemoteWriteId.current=typeof current.current.mcp?.contextWriteId==='string'&&current.current.mcp.contextWriteId?current.current.mcp.contextWriteId:null;
    lastSyncedContextJson.current=canonicalJson(hasSavedContext?savedContext:{});
    hostContext.current={theme:themeRef.current,[MCP_VISIBILITY]:visibleRef.current,displayMode:'inline',availableDisplayModes:['inline'],locale:navigator.language,containerDimensions:dimensions(),...(hasSavedContext?{[MCP_MODEL_CONTEXT]:savedContext}:{})};
    const attemptBridge=new AppBridge(null,{name:'Amplifier Unified',version:'0.6.0'},
     {serverTools:{listChanged:true},serverResources:{listChanged:true},updateModelContext:{text:{},structuredContent:{}},sandbox:{permissions:sandbox.permissions,csp:sandbox.csp}},
     {hostContext:hostContext.current});
    bridge=attemptBridge;
    teardown=createMcpTeardown(attemptBridge);
    // Canvas owns a fixed available rectangle. Advertise it honestly and update
    // it from the real frame, rather than promising unbounded View-driven size.
    if(typeof ResizeObserver!=='undefined'){
     resizeObserver=new ResizeObserver(()=>{
      if(!live||!hostContext.current||bridgeRef.current!==attemptBridge)return;
      const containerDimensions=dimensions(),previous=hostContext.current.containerDimensions;
      if(previous?.width===containerDimensions.width&&previous?.height===containerDimensions.height)return;
      hostContext.current={...hostContext.current,containerDimensions};
      if(initialized)attemptBridge.setHostContext(hostContext.current);
     });
     resizeObserver.observe(targetFrame);
    }
    attemptBridge.oncalltool=async(params,extra)=>{
     const callAvailabilityRevision=availabilityRevision;
     const context=extra?.mcpReq,signal=context?.signal?AbortSignal.any([controller.signal,context.signal]):controller.signal;
     let stopProgress=()=>{};
     try{
      requireLive();
      if(current.current.readOnlyVersion)throw Error('This saved version is read-only. Select Latest for live features.');
      // The host binds this catalogue and every call to the originating server.
      // Fail closed on unavailable or App-hidden definitions; read-only hints
      // still only govern local coalescing, never host admission.
      const tools=await listTools();
      requireLive();
      const definition=tools.tools?.find(tool=>tool.name===params.name);
      const visibility=definition?._meta?.ui?.visibility;
      if(!definition||visibility!==undefined&&(!Array.isArray(visibility)||!visibility.includes('app')))throw Error('This tool is not available to the App.');
      stopProgress=keepMcpRequestAlive(context,signal);
      const run=()=>callTool(current.current,params,signal,value=>{if(live)setToolOperation(value)});
      const readOnly=definition?.annotations?.readOnlyHint===true&&definition?.annotations?.destructiveHint!==true;
      const result=await (readOnly?reads.run(params,run):run());
      // The tool owns its progress UI. Routine calls (including typing) must
      // not toggle host controls or publish a render report on every batch.
      if(result?.isError)report('error','The tool reported an error. See its result below.');
      else if(callAvailabilityRevision===availabilityRevision&&connection.current?.status==='ready')report('ready','Tool view connected');
      return result;
     }catch(error){if(!error.backgroundReadPaused)report('error',error.message);throw error}
     finally{stopProgress()}
    };
    attemptBridge.setRequestHandler('tools/list',listTools);
    const resource=(kind,params={})=>{requireLive();return request(viewUrl(current.current,'resources',{kind,...params}),{signal:controller.signal})};
    attemptBridge.onreadresource=params=>resource('read',{uri:params.uri});
    attemptBridge.onlistresources=params=>resource('list',params?.cursor!=null?{cursor:params.cursor}:{});
    attemptBridge.onlistresourcetemplates=params=>resource('templates',params?.cursor!=null?{cursor:params.cursor}:{});
    attemptBridge.onupdatemodelcontext=async context=>{
     requireLive();
     if(current.current.readOnlyVersion)return {};
     const serialized=canonicalJson(normalizeContext(context));
     const writeId=crypto.randomUUID();
     const entry={serialized,writeId};
     // Remember the id before anything is awaited so every later frame for this
     // write is recognised as own, whenever it is rendered.
     ownWriteIds.current.push(writeId);
     if(ownWriteIds.current.length>1024)ownWriteIds.current.splice(0,ownWriteIds.current.length-1024);
     pendingOwnWrites.current.push(entry);
     lastSyncedContextJson.current=serialized;
     const forget=()=>{
      const idIdx=ownWriteIds.current.indexOf(writeId);
      if(idIdx!==-1)ownWriteIds.current.splice(idIdx,1);
      const queue=pendingOwnWrites.current;
      const idx=queue.indexOf(entry);
      if(idx!==-1)queue.splice(idx,1);
      if(lastSyncedContextJson.current===serialized){
       lastSyncedContextJson.current=queue.length?queue.at(-1).serialized:canonicalJson(normalizeContext(current.current.mcp?.context));
      }
     };
     // One context POST at a time per viewer, in submission order, so the host
     // can never store an older own write after a newer one.
     const prev=contextWriteChain.current;
     let release,settle;
     const gate=new Promise(resolve=>{release=resolve});
     contextWriteChain.current=gate;
     entry.settled=new Promise(resolve=>{settle=resolve});
     newestContextWrite.current=entry;
     try{
      await prev;
      requireLive();
      if(current.current.readOnlyVersion){forget();return {};}
      const newest=newestContextWrite.current;
      if(newest!==entry){
       // Every save replaces the whole context. A save that was overtaken while
       // it waited is not sent: the newest one carries the user's current state,
       // so the host is never more than one request behind. It shares that
       // save's outcome.
       forget();release();
       const failure=await newest.settled;
       if(failure)throw failure;
       return {};
      }
      await command('smartTools.context',{canvasId:canvas.id,expectedRevision:current.current.revision||1,context},controller.signal,writeId);
     }catch(error){
      forget();settle(error);
      throw error;
     }finally{
      settle(null);release();
     }
     return {};
    };
    let resourceSent=false;
    attemptBridge.addEventListener('sandboxready',async()=>{
     if(!live||resourceSent||bridgeRef.current!==attemptBridge)return;
     proxyReady=true;proxyFailed=false;clearTimeout(proxyTimer);
     resourceSent=true;
     clearTimeout(initTimer);
     initTimer=setTimeout(()=>{
      if(live&&!initialized&&bridgeRef.current===attemptBridge){
       report('error','The saved tool document did not initialize. Reload it to retry. Its scripts must work within the self-contained MCP App sandbox.');
      }
     },15000);
     try{await attemptBridge.sendSandboxResourceReady({html:sandbox.html,csp:sandbox.csp,permissions:sandbox.permissions,_meta:{[SANDBOX_NONCE]:candidate.nonce}});}
     catch(error){report('error',error.message);}
    });
    attemptBridge.oninitialized=async()=>{
     if(!live||initialized||!resourceSent||bridgeRef.current!==attemptBridge)return;
     initialized=true;booted.current=true;clearTimeout(initTimer);
     try{
      const next={...hostContext.current,theme:themeRef.current,[MCP_VISIBILITY]:visibleRef.current};
      hostContext.current=next;attemptBridge.setHostContext(next);
      // Reconcile any peer model-context update or clear that arrived during handshake.
      syncRemoteContext(attemptBridge,current.current.mcp);
      await attemptBridge.sendToolInput({arguments:current.current.mcp?.toolArguments||{}});
      if(!live)return;
      const operationId=current.current.mcp?.operationId;
      const result=current.current.mcp?.savedResult?(await request(viewUrl(current.current,'result'),{signal:controller.signal})).result:operationId?(await request(`/api/smart-tools/operations/${encodeURIComponent(operationId)}`,{signal:controller.signal})).result:current.current.mcp?.result;
      if(!live)return;
      if(result)await attemptBridge.sendToolResult(result);
      const availability=connection.current;
      report(availabilityPhase(availability?.status),availability?.message||'Tool view connected');
     }catch(error){report('error',error.message)}
    };
    attemptBridge.onerror=error=>{if(bridgeRef.current===attemptBridge)report('error',error.message);};
    bridgeRef.current=attemptBridge;
    await attemptBridge.connect(new McpSandboxTransport(targetFrame.contentWindow,candidate.proxyOrigin,candidate.nonce));
    // Connect before navigation so even a fast inline App.initialize is heard.
    if(live&&bridgeRef.current===attemptBridge){
     targetFrame.src=candidate.proxyUrl;
     const hasNext=index+1<sandbox.candidates.length;
     clearTimeout(proxyTimer);
     proxyTimer=setTimeout(()=>{
      if(!live||proxyReady||initialized||bridgeRef.current!==attemptBridge)return;
      if(hasNext){
       attemptBridge.close().catch(()=>{});
       mountCandidate(index+1).catch(error=>report('error',error.message));
      }else{
       proxyFailed=true;
       report('error',`Could not reach the tool sandbox at ${candidate.proxyOrigin}. Check local certificate trust or network access to its port.`);
      }
     },hasNext?4000:10000);
    }
   };
   await mountCandidate(0);
  };
  booted.current=false;rememberConnection(null);setToolOperation(null);
  reconnectRevision.current++;setRecovering(false);
  report('loading','Checking saved tool view…');start().catch(error=>report('error',error.message));
  checkTimer=setTimeout(()=>{if(live&&!initialized&&!proxyReady&&!proxyFailed)report('error',connection.current?.message||'The saved tool document could not be checked. Retry when the host is available.')},15000);
  let retired;
  const retire=()=>{
   if(retired)return retired;
   live=false;reconnectRevision.current++;clearTimers();resizeObserver?.disconnect();reads.close();controller.abort();
   if(frameWait.current?.owner===controller){
    const waiting=frameWait.current;frameWait.current=null;waiting.resolve(null);
   }
   // CanvasWorkspace retains this exact subtree while this promise settles.
   // Layout cleanup is the same idempotent fallback for whole-shell/page exit.
   if(teardown&&initialized)retiring.current=teardown();
   else if(bridge){try{Promise.resolve(bridge.close()).catch(()=>{})}catch{}retiring.current=null;}
   retired=retiring.current||Promise.resolve('not_initialized');
   if(renderReport.current===report)renderReport.current=null;
   if(refreshConnection.current===inspectConnection)refreshConnection.current=null;
   if(resetCatalog.current===clearCatalog)resetCatalog.current=null;
   if(bridgeRef.current===bridge)bridgeRef.current=null;
   hostContext.current=null;
   return retired;
  };
  const lifecycle={retire};
  if(lifecycleRef)lifecycleRef.current=lifecycle;
  const unregister=registerMcpRetirement(retire);
  return()=>{unregister();retire();if(lifecycleRef?.current===lifecycle)lifecycleRef.current=null;};
 },[canvas.id,renderIdentity,canvas.view?.reload,resumeEpoch]);
 // A second client or a backgrounded phone can keep its iframe mounted while
 // the shared connection changes. Refresh status only; never reconnect/replay.
 useEffect(()=>{
  const identity=JSON.stringify([canvas.id,renderIdentity,canvas.view?.reload]);
  const authority=JSON.stringify(viewTarget(canvas));
  const previous=lastConnection.current;
  lastConnection.current={identity,authority,connectionKey,visible};
  if(visible&&previous?.identity===identity&&(previous.connectionKey!==connectionKey||previous.authority!==authority||!previous.visible))refreshConnection.current?.().catch(()=>{});
 },[connectionKey,visible,canvas.id,renderIdentity,canvas.resourceRevision,canvas.generation,canvas.view?.reload]);
 const reconnect=async reviewedContract=>{
  const target=current.current,report=renderReport.current,revision=++reconnectRevision.current;
  const identity=value=>JSON.stringify([value.id,value.renderIdentity,value.view?.reload,value.readOnlyVersion,viewTarget(value)]);
  const original=identity(target),epoch=++availabilityEpoch.current,active=()=>revision===reconnectRevision.current&&epoch===availabilityEpoch.current&&original===identity(current.current);
  setRecovering(true);
  try{
   const available=await request(viewUrl(target,'status'));
   if(!active())return;
   rememberConnection(available);
   if(!available.canReconnect)throw new Error(available.message);
   const result=await command('smartTools.reconnectView',{canvasId:target.id,expectedBindingRevision:available.bindingRevision,...(reviewedContract?{reviewedContract}:{})});
   if(!active())return;
   rememberConnection(result);
   if(result.status==='ready')resetCatalog.current?.();
   const phase=result.status==='ready'?(booted.current?'ready':'error'):availabilityPhase(result.status);
   report?.(phase,result.status==='ready'&&!booted.current?'Tool reconnected. Reload the saved view to retry initialization.':result.message);
  }catch(error){
   if(!active())return;
   try{const available=await request(viewUrl(target,'status'));if(active())rememberConnection(available);}catch{}
   if(active())report?.('error',error.message);
  }
  finally{if(revision===reconnectRevision.current)setRecovering(false)}
 };
 return <div className="a-mcp-app-viewer" style={{display:'flex',flexDirection:'column',flex:1,width:'100%',height:'100%',minHeight:0}}>
  <CanvasControl inline={status.phase==='error'}><div data-phase={status.phase} className={`a-mcp-status a-canvas-result ${status.phase==='error'?'error':status.phase==='ready'?'success':''}`} role="status">
   {status.phase==='error'?<AlertCircle/>:status.phase==='ready'?<Check/>:status.phase==='review'?<Info/>:<Loader className="a-progress-spinner"/>}<span>{status.text}</span>
   {!canvas.readOnlyVersion&&recovery?.author!=='agent'&&<button type="button" className="a-icon" aria-label={recovering?'Reconnecting tool view…':'Reconnect tool view'} title={recovery?.canReconnect===false?recovery.message:'Reconnect without resetting unfinished inputs'} data-action="smartTools.reconnectView" disabled={recovering||recovery?.canReconnect===false} onClick={()=>reconnect()}><RefreshCw/></button>}
   {status.phase==='error'&&recovery?.source==='available'&&<button type="button" className="a-link" style={{whiteSpace:'nowrap'}} title="Reloading resets unfinished inputs in this tool view" data-action="canvas.view" onClick={()=>{if(window.confirm('Reload this saved tool view? Unfinished input inside it will be reset. Previous tool calls will not be replayed.'))act('canvas.view',{id:canvas.id,patch:{reload:Date.now()}})}}>Reload saved view</button>}
  </div></CanvasControl>
  <CanvasControl inline={recovery?.status!=='ready'}><McpContractReview canvas={canvas} recovery={recovery} command={command} onApplied={()=>refreshConnection.current?.()}/></CanvasControl>
  {toolOperation&&(toolOperation.pendingInput||toolOperation.task||toolOperation.continuation)&&<CanvasControl inline><McpOperation key={toolOperation.id} operation={toolOperation} act={dispatch}/></CanvasControl>}
  {canvas.sharedToolView&&<p className="a-caption">This view shares tool work with the original conversation.</p>}
  <iframe key={frameVersion} ref={bindFrame} title={canvas.title||'Interactive tool'} className="a-canvas-html" style={{flex:'1 1 auto',width:'100%',height:'100%',minHeight:0}} sandbox="allow-scripts allow-same-origin" referrerPolicy="no-referrer"/>
 </div>;
}
