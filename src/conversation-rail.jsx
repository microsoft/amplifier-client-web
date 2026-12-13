import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Bookmark} from 'lucide-react';
import {request} from './api';
import {isPeerMessage} from './peer-groups';
import './conversation-rail.css';
import {observeVisibleTurns} from './conversation-rail-viewport';
const key='amplifier.message-bookmarks.v1';
function savedBookmarks(){try{const rows=JSON.parse(localStorage.getItem(key)||'{}');return rows&&typeof rows==='object'&&!Array.isArray(rows)?Object.fromEntries(Object.entries(rows).filter(([,ids])=>Array.isArray(ids)&&ids.every(id=>typeof id==='string'))):{}}catch{return {}}}
export function humanTurn(message){
 return message?.role==='user'&&!message.observation&&!isPeerMessage(message)&&!message.agentId&&
  !['agent','system','unknown'].includes(message.inputActor?.kind)&&
  !['agent','peer','scheduler','approval','observation','system'].includes(message.inputOrigin)&&
  !message.peerEnvelope&&!message.scheduledRunId&&!message.taskInput;
}
export function ConversationRail({sessionId,messages,onJump,paneRef,liveTail}){
 const [hover,setHover]=useState(null),[bookmarks,setBookmarks]=useState(savedBookmarks);
 const [index,setIndex]=useState(null),[preview,setPreview]=useState(null),[indexError,setIndexError]=useState('');
 const railRef=useRef(null),[available,setAvailable]=useState(false);
 const loaded=useMemo(()=>{
  const result=new Map();let turn;
  for(const message of messages){
   if(message.role==='user'){
    turn={...message,text:message.text||'Attached message',reply:''};result.set(message.id,turn);
   }else if(turn&&message.role==='assistant'&&!message.observation&&!turn.reply)turn.reply=message.text||'';
  }
  return result;
 },[messages]);
 useLayoutEffect(()=>{
  const rail=railRef.current;if(!rail)return;
  const measure=()=>setAvailable(rail.getBoundingClientRect().width>0);
  const observer=new ResizeObserver(measure);observer.observe(rail);measure();
  return()=>observer.disconnect();
 },[]);
 // Fetch only compact user-message identities when the visible rail or live
 // tail changes. Paging the reader does not reread the history index.
 useEffect(()=>{
  if(!sessionId||!available)return;
  const abort=new AbortController();setIndexError('');
  request('/api/conversation/navigation?'+new URLSearchParams({sessionId}),{signal:abort.signal})
   .then(value=>{if(!abort.signal.aborted&&Array.isArray(value?.turns))setIndex({sessionId,source:value.source,turns:value.turns})})
   .catch(error=>{if(!abort.signal.aborted)setIndexError(error.message)});
  return()=>abort.abort();
 },[sessionId,liveTail,available]);
 const turns=useMemo(()=>{
  const saved=index?.sessionId===sessionId?index.turns:[],offsets=new Map();
  if(index?.source==='native')for(const row of loaded.values())if(row.sourceReference?.kind==='transcript-window')offsets.set(row.sourceReference.byteOffset,row.id);
  const rows=saved.map(row=>({...row,localId:offsets.get(row.byteOffset)||row.id}));
  const known=new Set(rows.flatMap(row=>[row.id,row.localId]));
  for(const row of loaded.values())if(humanTurn(row)&&!known.has(row.id))rows.push({...row,localId:row.id});
  return rows;
 },[index,sessionId,loaded]);
 const showRail=turns.length>=2;
 const active=hover?.sessionId===sessionId?turns.findIndex(turn=>turn.id===hover.id):null;
 const target=active===null?null:turns[active];
 const row=target&&{...(loaded.get(target.localId)||(preview?.sessionId===sessionId&&preview.id===target.id?preview:{})),id:target.id,localId:target.localId};
 useEffect(()=>{
  if(!target||loaded.has(target.localId))return;
  const abort=new AbortController();setPreview(null);
  request('/api/conversation/navigation?'+new URLSearchParams({sessionId,messageId:target.id}),{signal:abort.signal})
   .then(value=>{if(!abort.signal.aborted)setPreview({...value,sessionId})})
   .catch(error=>{if(!abort.signal.aborted)setPreview({sessionId,id:target.id,error:error.message})});
  return()=>abort.abort();
 },[sessionId,target?.id,loaded.has(target?.localId)]);
 const previewRef=useRef(null),[visible,setVisible]=useState([]),[previewTop,setPreviewTop]=useState(0);
 const marksRef=useRef(null),[railWindow,setRailWindow]=useState({start:0,count:80});
 const turnIds=turns.map(turn=>turn.id+'\t'+turn.localId).join('\n');
 const dense=turns.length>railWindow.count,first=dense?railWindow.start:0,last=dense?Math.min(turns.length,first+railWindow.count+2):turns.length;
 useLayoutEffect(()=>{
  const marks=marksRef.current;if(!marks)return;
  const measure=()=>{const count=Math.max(1,Math.ceil(marks.clientHeight/6));setRailWindow({start:Math.max(0,Math.floor(marks.scrollTop/6)-1),count});marks.dataset.overflowAbove=String(marks.scrollTop>3);marks.dataset.overflowBelow=String(marks.scrollHeight-marks.clientHeight-marks.scrollTop>3)};
  const resize=new ResizeObserver(measure);resize.observe(marks);marks.addEventListener('scroll',measure,{passive:true});measure();
  return()=>{resize.disconnect();marks.removeEventListener('scroll',measure)};
 },[sessionId,turns.length]);
 useLayoutEffect(()=>{const marks=marksRef.current;if(marks){marks.scrollTop=marks.scrollHeight;marks.dispatchEvent(new Event('scroll'))}},[sessionId,index?.sessionId]);
 function focusMark(next){
  const marks=marksRef.current;if(!marks)return;
  if(dense){marks.scrollTop=Math.max(0,next*6-marks.clientHeight/2);setRailWindow(old=>({...old,start:Math.max(0,Math.floor(marks.scrollTop/6)-1)}))}
  requestAnimationFrame(()=>marks.querySelector(`[data-turn-id="${CSS.escape(turns[next]?.id||'')}"]`)?.focus());
 }
 useLayoutEffect(()=>{setVisible([]);const pane=paneRef?.current;if(pane)return observeVisibleTurns(pane,turns.map(turn=>turn.localId),setVisible)},[sessionId,turnIds,paneRef]);
 const marked=bookmarks[sessionId]||[];
 useLayoutEffect(()=>{
  const rail=railRef.current,preview=previewRef.current,mark=rail?.querySelector(`[data-turn-id="${CSS.escape(row?.id||'')}"]`);
  if(!row||!rail||!preview||!mark)return;
  const place=()=>{
   const bounds=rail.getBoundingClientRect(),anchor=mark.getBoundingClientRect(),container=rail.parentElement.getBoundingClientRect();
   const lower=Math.max(8,container.top+8),upper=Math.min(window.innerHeight-8,container.bottom-8)-preview.offsetHeight;
   const top=Math.max(lower,Math.min(upper,anchor.top+anchor.height/2-preview.offsetHeight/2));
   setPreviewTop(top-bounds.top);
  };
  place();const resize=new ResizeObserver(place);[rail,preview,rail.parentElement].forEach(node=>resize.observe(node));
  window.addEventListener('resize',place);window.addEventListener('scroll',place,true);
  return()=>{resize.disconnect();window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true)};
 },[active,sessionId,turnIds,row?.text,row?.reply]);

 function toggle(id){
  const ids=marked.includes(id)?marked.filter(value=>value!==id):[...marked,id].slice(-100);
  const next={...bookmarks,[sessionId]:ids};const entries=Object.entries(next).slice(-100);
  setBookmarks(Object.fromEntries(entries));try{localStorage.setItem(key,JSON.stringify(Object.fromEntries(entries)))}catch{}
 }
 return <nav ref={railRef} className="a-conversation-rail" style={{visibility:showRail?undefined:'hidden'}} aria-label="Chat navigator" onMouseLeave={()=>setHover(null)} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setHover(null)}} onKeyDown={event=>{if(event.key==='Escape')setHover(null)}}>
  {showRail&&<div ref={marksRef} className="a-rail-marks" data-tooltip="off" data-dense={dense} aria-label={indexError?'Recent message navigation':'Your messages'}>{dense&&<span aria-hidden="true" style={{height:first*6,flex:'none'}}/>}{turns.slice(first,last).map((turn,offset)=>{const index=first+offset;return <button type="button" key={turn.id} className="a-rail-mark" aria-label={`Jump to message ${index+1}: ${(loaded.get(turn.localId)?.text||'').slice(0,60)}`} tabIndex={index===(active!==null&&active>=first&&active<last?active:first)?0:-1} onKeyDown={event=>{const next=event.key==='ArrowDown'?Math.min(turns.length-1,index+1):event.key==='ArrowUp'?Math.max(0,index-1):event.key==='Home'?0:event.key==='End'?turns.length-1:null;if(next!==null){event.preventDefault();focusMark(next)}}} data-visible={visible.includes(turn.localId)} data-turn-id={turn.id} data-bookmarked={marked.includes(turn.id)} style={{'--rail-scale':active===null?1:1+Math.max(0,4-Math.abs(index-active))*.8}} onMouseEnter={()=>setHover({sessionId,id:turn.id})} onFocus={()=>setHover({sessionId,id:turn.id})} onClick={()=>onJump(turn.localId)}><span/></button>})}{dense&&<span aria-hidden="true" style={{height:(turns.length-last)*6,flex:'none'}}/>}</div>}
  {showRail&&row&&<div ref={previewRef} className="a-rail-preview" style={{top:previewTop}}>
   <div><button type="button" className="a-rail-preview-jump" onClick={()=>onJump(row.localId)}>{row.text?.slice(0,180)|| (row.error?'Open this message':'Loading message preview…')}</button><button type="button" className="a-icon" aria-label={marked.includes(row.id)?'Remove message bookmark':'Bookmark message'} aria-pressed={marked.includes(row.id)} title="Saved in this browser" onClick={()=>toggle(row.id)}><Bookmark fill={marked.includes(row.id)?'currentColor':'none'}/></button></div>
   {row.reply&&<p>{row.reply.slice(0,280)}</p>}
  </div>}
 </nav>;
}
