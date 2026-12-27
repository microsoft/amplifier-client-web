import {useEffect,useRef,useState} from 'react';
import {request} from './api';

// Closed/off-screen groups do no detail IO. Bound reads across open groups.
let active=0;
const waiting=[];
function drain(){
 while(active<4&&waiting.length){const job=waiting.shift();if(job.signal.aborted){job.reject(new DOMException('Aborted','AbortError'));continue}active++;
  request(job.path,{...job.options,signal:job.signal}).then(job.resolve,job.reject).finally(()=>{active--;drain()});
 }
}
function read(path,signal,options={}){return new Promise((resolve,reject)=>{waiting.push({path,signal,options,resolve,reject});drain()})}

const MAX_WORK_SYNC_KNOWN=800;

function trimWorkItems(items,limit=MAX_WORK_SYNC_KNOWN){
 if(!items||items.length<=limit)return items||[];
 return items.slice(-limit);
}

export function useWorkDetail(data,turn,open,automatic=false){
 const element=useRef(null),run=useRef(null),[visible,setVisible]=useState(false),[saved,setSaved]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[windowNotice,setWindowNotice]=useState('');
 const key=JSON.stringify([data.sessionId,turn.id,turn.windowMessageId]),current=useRef(key);current.current=key;
 const supplied=turn.detailPage?.group===turn.id&&turn.detailPage.revision===turn.detailRevision?turn.detailPage:null;
 const deferred=!!data.detailsDeferred||!!supplied;
 const enabled=deferred&&open&&(visible||!automatic)&&turn.detailRevision!=null;
 const page=saved?.key===key?saved:supplied?{key,...supplied}:null;
 const latest=useRef(turn.detailRevision);latest.current=turn.detailRevision;
 useEffect(()=>{
  if(!open||!automatic){setVisible(false);return}
  if(!globalThis.IntersectionObserver){setVisible(true);return}
  const observer=new IntersectionObserver(entries=>setVisible(entries.some(entry=>entry.isIntersecting)),{rootMargin:'400px'});
  if(element.current)observer.observe(element.current);return()=>observer.disconnect();
 },[open,automatic]);
 useEffect(()=>{
  const state={abort:new AbortController(),page:page||null,busy:false,wanted:latest.current,handled:supplied&&page?.revision===latest.current?latest.current:null,timer:null};run.current=state;
  if(!open){state.page=null;setSaved(null)}
  setError('');setBusy(false);setWindowNotice('');
  const live=()=>!state.abort.signal.aborted&&current.current===key;
  state.schedule=()=>{if(!enabled||state.busy||state.timer||!live())return;state.timer=setTimeout(()=>{state.timer=null;state.load()},100)};
  state.load=async(before=null)=>{
   if(!live()||!enabled||state.busy)return;
   state.busy=true;setBusy(true);setError('');const target=state.wanted;
   try{
    const previous=state.page;
    const windowArgs=turn.windowMessageId?{windowMessageId:turn.windowMessageId}:{};
    const args={sessionId:data.sessionId,part:'nodes',group:turn.id,...windowArgs};if(before)args.before=before;
    const overLimit=!!previous&&!before&&previous.items.length>MAX_WORK_SYNC_KNOWN;
    const sync=!!previous&&!before&&!overLimit;
    const loadFull=()=>read('/api/conversation/detail?'+new URLSearchParams(args),state.abort.signal);
    const loadSync=knownRows=>read('/api/conversation/work-sync',state.abort.signal,{method:'POST',body:{sessionId:data.sessionId,group:turn.id,...windowArgs,known:Object.fromEntries(knownRows.map(row=>[row.id,row.detailVersion]))}});
    let usedSync=sync,recovered=overLimit,result;
    if(sync){
     try{result=await loadSync(previous.items)}
     catch(syncError){
      if(!live()||syncError?.name==='AbortError'||syncError?.status!==400)throw syncError;
      usedSync=false;
      recovered=true;
      result=await loadFull();
     }
    }else result=await loadFull();
    if(!live())return;
    let byId=new Map((previous?.items||[]).map(row=>[row.id,row]));
    for(const row of result.items)byId.set(row.id,row);
    // If work-sync shifted across the resident window boundary, contains duplicate
    // IDs, references missing step IDs, or exceeds the 800-row budget, recover with
    // a complete /api/conversation/detail read so rows and signed server cursors stay valid.
    const invalidSyncOrder=usedSync&&(
     !Array.isArray(result.order)
     ||result.order.length>MAX_WORK_SYNC_KNOWN
     ||new Set(result.order).size!==result.order.length
     ||result.order.some(id=>!byId.has(id))
    );
    if(invalidSyncOrder){
     usedSync=false;
     recovered=true;
     result=await loadFull();
     if(!live())return;
     byId=new Map((previous?.items||[]).map(row=>[row.id,row]));
     for(const row of result.items)byId.set(row.id,row);
    }
    const merged=usedSync?result.order.map(id=>byId.get(id)):before?[...result.items,...previous.items.filter(row=>!result.items.some(older=>older.id===row.id))]:result.items;
    // Never fabricate a raw row ID as a signed server cursor; preserve result.before.
    const trimmed=!before&&merged.length>MAX_WORK_SYNC_KNOWN;
    const items=trimmed?trimWorkItems(merged):merged;
    const nextBefore=result.before??null;
    state.page={key,...result,items,before:nextBefore};setSaved(state.page);
    if(before)setWindowNotice('');
    else if(recovered||trimmed){
     setWindowNotice(nextBefore
      ?'Showing the latest work window after a live update. Use Load earlier steps to view older steps again.'
      :'Work details refreshed to the latest window.');
    }else if(previous&&items.length<previous.items.length&&nextBefore){
     setWindowNotice('Showing the latest work window after a live update. Use Load earlier steps to view older steps again.');
    }else{
     setWindowNotice('');
    }
    if(!before)state.handled=target;
   }catch(e){if(live()){setError(e.message);if(!before)state.handled=target}}
   finally{state.busy=false;if(live()){setBusy(false);if(state.handled!==state.wanted)state.schedule()}}
  };
  if(enabled&&state.handled!==state.wanted)state.schedule();
  return()=>{clearTimeout(state.timer);state.abort.abort()};
 },[enabled,key,open,supplied]);
 useEffect(()=>{const state=run.current;if(state){state.wanted=turn.detailRevision;if(state.handled!==state.wanted)state.schedule()}},[turn.detailRevision]);
 const nodes=deferred?(page?.items||[]).map(node=>({...node,turnId:turn.id})):data.nodes;
 return {element,nodes,busy:enabled&&(!page&&!error||busy),initialLoading:enabled&&!page&&!error,error,before:page?.before,
  windowNotice,
  reload:()=>run.current?.schedule(),earlier:()=>{if(page?.before)run.current?.load(page.before)}};
}
