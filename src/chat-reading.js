export const READING_RETURN_STORAGE='amplifier.chat.return.v1';
export const readingReturnValue=value=>['unseen','latest','follow'].includes(value)?value:'unseen';
// Content-addressed detail references, never response bodies or arbitrary
// reference properties. Stable ordering ignores unrelated projection changes.
const detailIdentity=reference=>Object.fromEntries(
 ['sessionId','part','id','field','digest','sha256','length','bytes','kind','type','mediaType','version','revision']
  .filter(key=>['string','number','boolean'].includes(typeof reference?.[key]))
  .map(key=>[key,reference[key]]));
export function transcriptVisible(state,{navigationNarrow=false,compactCanvas=false,canvasOverlay=false,peerPreview=false,stepInspector=false,threadPreview=false}={}){
 const view=state?.view||{};
 const inChat=(view.workSurface||'chat')==='chat';
 // Match AgentCanvas ownership: saved flags survive closing/suppression and
 // cannot cover chat unless that Canvas is actually visible.
 const canvasVisible=inChat&&!peerPreview&&!stepInspector&&!threadPreview&&!!state?.selectedSessionId&&!!state?.canvas?.open;
 return inChat&&!view.panel&&!(canvasVisible&&(view.settingsCanvas||view.canvasFocused))&&
  !(navigationNarrow&&(view.navExpanded||view.toolbarMenuOpen))&&
  !((canvasVisible||peerPreview||stepInspector||threadPreview)&&(compactCanvas||canvasOverlay));
}

// Browser-local, independent of shared appearance CAS and server attention state.
// Failed persistence keeps the explicit choice for this tab and reports the limit.
export function createReadingPreference({storage=()=>globalThis.localStorage,eventTarget=globalThis.window}={}){
 let snapshot;
 const listeners=new Set(),emit=()=>listeners.forEach(listener=>listener());
 const getSnapshot=()=>{
  if(!snapshot){
   try{
    const target=storage();if(!target)throw Error('Storage unavailable');
    const saved=target.getItem(READING_RETURN_STORAGE);
    snapshot={value:readingReturnValue(saved),error:saved!=null&&saved!==readingReturnValue(saved)?'The saved reading preference is invalid. Using First unseen response.':''};
   }catch{snapshot={value:'unseen',error:'This browser could not read the reading preference. Using First unseen response.'}}
  }
  return snapshot;
 };
 const changed=event=>{if(event.key===READING_RETURN_STORAGE||event.key===null){snapshot=undefined;emit()}};
 return {
  getSnapshot,
  subscribe(listener){
   if(!listeners.size)eventTarget?.addEventListener('storage',changed);
   listeners.add(listener);
   return()=>{listeners.delete(listener);if(!listeners.size)eventTarget?.removeEventListener('storage',changed)};
  },
  set(value){
   if(value!==readingReturnValue(value))return;
   let error='';
   try{
    const target=storage();if(!target)throw Error('Storage unavailable');
    target.setItem(READING_RETURN_STORAGE,value);
    if(target.getItem(READING_RETURN_STORAGE)!==value)throw Error('Storage not confirmed');
   }catch{error='The reading preference applies in this tab only. This browser could not confirm saving it for next time.'}
   snapshot={value,error};emit();
  },
 };
}

// Only identifiers and lengths leave this adapter; never retain response bodies.
// Work/tool bursts share the response's input anchor rather than making new
// responses. Input identity wins; generation/message identity is the fallback
// for a bounded window with no known input, never a guessed global read receipt.
export function readingResponses(session){
 const groups=new Map(),details=new Map();let input=null;
 const add=(message,streaming=false)=>{
  if(message.role==='user'&&!message.observation){input=message.inputId||message.commandId||message.id;return}
  if(message.role!=='assistant'||message.observation)return;
  const id=message.inputId||input||message.generationId||message.id;
  if(!id||!message.id)return;
  const previous=groups.get(id);
  const size=typeof message.text==='string'?message.text.length:0;
  const detailMessageIds=[...(previous?.detailMessageIds||[]),...(message.textDetail?[message.id]:[])];
  if(message.textDetail)details.set(id,[...(details.get(id)||[]),[message.id,detailIdentity(message.textDetail)]]);
  const signature=JSON.stringify([message.id,streaming,detailMessageIds,...(details.has(id)?[details.get(id)]:[])]);
  groups.set(id,{id,messageId:previous?.messageId||message.id,tailMessageId:message.id,size:(previous?.size||0)+size,streaming,signature,...(detailMessageIds.length?{detailMessageIds}:{})});
 };
 for(const message of session?.messages||[])add(message);
 if(session?.streaming&&session.streamingId)add({id:session.streamingId,role:'assistant',inputId:session.streamingInputId,text:session.streaming},true);
 return [...groups.values()];
}