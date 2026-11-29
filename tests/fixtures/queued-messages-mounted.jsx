// Real client queue/composer/catalog components with synthetic service receipts.
// This does not claim installed-host persistence, inference or Stop qualification.
import React,{useLayoutEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {QueuedMessages,SendTiming} from '../../src/queued-messages.jsx';
import {MarkdownComposer} from '../../src/markdown-composer.jsx';
import {ModelControl} from '../../src/chat-controls.jsx';
import '../../src/reference.css';
const first={id:'one',text:'**First** queued message',attachments:[],canSendNow:true,configuration:{bundle:'work',selection:{instance:'account',model:'future-model'}}};
function App(){
 const [queue,setQueue]=useState({revision:1,status:'ready',items:[first]});
 const [view,setView]=useState({composerModel:{open:false,sessionId:'chat'}});
 const [draft,setDraft]=useState(''),[entry,setEntry]=useState({phase:'ready',models:['current-model','future-model'],metadata:{configSchema:{fields:[]}}});
 const editor=useRef(null),quoteApi=useRef(null),latest=useRef(null),calls=useRef([]),nextId=useRef(1);
 const session={id:'chat',status:'working',queuedMessages:queue};
 const state={client:{hostInstanceId:'fixture'},view,modelCatalogs:{account:entry},runtimeControl:{chat:{'configuration.catalog':{configurationRevision:0,providers:[{id:'account',sharedCatalogKey:'account'}],effective:{instance:'account',model:'current-model'}}}}};
 latest.current={queue,draft};
 async function dispatch(action,args){
  calls.current.push({action,args});
  if(action==='view.update'){setView(current=>({...current,...args.patch}));return {accepted:true}}
  if(!action.startsWith('conversation.queue.'))return {accepted:true};
  const current=latest.current.queue;
  if(args.expectedQueueRevision!==current.revision)throw Error('The queue changed.');
  let items=current.items,status=current.status;
  if(action==='conversation.queue.reorder')items=args.ids.map(id=>items.find(row=>row.id===id));
  else if(action==='conversation.queue.resume')status='ready';
  else items=items.filter(row=>row.id!==args.itemId);
  const next={revision:current.revision+1,status,items};setQueue(next);
  return {accepted:true,result:{queuedMessages:next,revision:next.revision}};
 }
 async function edit(item,expectedQueueRevision){
  if(latest.current.draft)throw Object.assign(Error('Your current draft is kept. Send or clear it first.'),{code:'draft_not_empty'});
  const receipt=await dispatch('conversation.queue.edit',{sessionId:'chat',itemId:item.id,expectedQueueRevision});setDraft(item.text);editor.current?.focus();return receipt;
 }
 function send(event,deliveryMode='now'){
  event.preventDefault();if(!latest.current.draft.trim())return;
  calls.current.push({action:'conversation.send',args:{deliveryMode,text:latest.current.draft}});
  if(deliveryMode==='after_turn')setQueue(current=>({...current,revision:current.revision+1,items:[...current.items,{...first,id:'item-'+nextId.current++,text:latest.current.draft}]}));
  setDraft('');
 }
 useLayoutEffect(()=>{window.queueFixture={snapshot:()=>({...latest.current,calls:structuredClone(calls.current)}),hold:()=>setQueue(current=>({...current,status:'held',revision:current.revision+1})),publishCatalog:setEntry,seed:items=>setQueue(current=>({...current,revision:current.revision+1,items}))};return()=>delete window.queueFixture},[]);
 return <div style={{height:'100vh',display:'flex',flexDirection:'column'}}>
  <div className="a-messages" data-part="messages" style={{overflowY:'auto',flex:1,padding:20}}><div style={{height:900}}>Earlier conversation</div><QueuedMessages session={session} state={state} dispatch={dispatch} onEdit={edit} onDraftFocus={()=>editor.current?.focus()}/></div>
  <form data-part="composer" onSubmit={send} style={{padding:16,borderTop:'1px solid #888'}}><MarkdownComposer value={draft} onChange={setDraft} editorRef={editor} quoteApi={quoteApi} onSend={send}/><div style={{display:'flex',alignItems:'center',justifyContent:'space-between'}}><ModelControl state={state} session={session} act={dispatch}/><span style={{display:'flex'}}><button type="submit">Send now</button><SendTiming onSend={send}/></span></div></form>
 </div>;
}
createRoot(document.getElementById('fixture')).render(<App/>);
