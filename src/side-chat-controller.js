// One browser owner for Side Chat requests and private unsent side text.
// The host owns the side chat; nothing here is a second transcript. A question
// keeps one command ID until the host positively accepts it or it is refused,
// and is only sent again when the person selects Check delivery.
import {viewStorage} from './view-storage.js';
import {addPassage,definiteRefusal,errorText,normalizeRead,sideInputId,wireQuote} from './side-chat-model.js';

const emptyDraft=Object.freeze({text:'',quote:null});
const empty=Object.freeze({read:null,readError:'',transfer:null,sent:null,notice:null,draft:emptyDraft,confirm:null,adding:null,stopping:false,asked:false});
const sameQuote=(a,b)=>JSON.stringify(wireQuote(a)??null)===JSON.stringify(wireQuote(b)??null);
// The host refused this add itself. Nothing sent, a 5xx, a lost reply or a failed
// request around it (draft save, state read) is not a refusal of the add.
// `request` names only all-lowercase actions, so the add itself is usually unnamed.
const hostRefusedAdd=error=>!error.beforePost&&!(error.status>=500)&&definiteRefusal(error)
 &&(!error.requestPath||error.requestPath==='/api/actions')
 &&(!error.requestAction||error.requestAction==='sideChat.addToDraft');

export function createSideChatController({storage=viewStorage,clientId,uuid=()=>crypto.randomUUID()}={}){
 let scope='',generation=0,port=null,announcement={id:0,text:''},focusRequest=null,focusCount=0,opener=null;
 const records=new Map(),listeners=new Set(),reads=new Map(),discarded=new Set();
 const emit=()=>{for(const listener of [...listeners])listener()};
 const storageKey=sessionId=>'amplifier.sideChat.v1:'+JSON.stringify([scope,sessionId]);
 function load(sessionId){
  let saved=null;try{saved=JSON.parse(storage.getItem(storageKey(sessionId))||'null')}catch{}
  const draft=typeof saved?.draft?.text==='string'?{text:saved.draft.text,quote:saved.draft.quote||null}:emptyDraft;
  // A request that outlived its page has no known outcome.
  const transfer=saved?.transfer?.commandId?{...saved.transfer,status:'unknown'}:null;
  return {...empty,draft,transfer};
 }
 function persist(sessionId,record){
  try{
   if(record.transfer||record.draft.text||record.draft.quote)storage.setItem(storageKey(sessionId),JSON.stringify({draft:record.draft,transfer:record.transfer}));
   else storage.removeItem(storageKey(sessionId));
  }catch{/* Still kept for this visit. */}
 }
 function get(sessionId){
  if(!sessionId)return empty;
  let record=records.get(sessionId);
  if(!record){record=load(sessionId);records.set(sessionId,record)}
  return record;
 }
 function set(sessionId,patch){
  const record={...get(sessionId),...patch};
  records.set(sessionId,record);
  if('draft' in patch||'transfer' in patch)persist(sessionId,record);
  emit();return record;
 }
 function announce(text){announcement={id:announcement.id+1,text};emit()}

 const owns=(record,at)=>at===generation&&get(record.sessionId).transfer?.commandId===record.commandId;
 function settleAccepted(record,result){
  const sessionId=record.sessionId;
  let kept='';
  if(record.source==='draft'){
   const now=port.readDraft();
   const exact=now.sessionId===sessionId&&now.text===record.text&&!now.hasExtras
    &&(now.epoch!==record.epoch||now.revision===record.revision);
   if(exact)port.clearDraft();
   else kept=now.sessionId===sessionId?'Asked on the side. Your newer draft was kept.':'Asked on the side. Your draft was kept.';
  }else{
   const draft=get(sessionId).draft;
   if(draft.text===record.text&&sameQuote(draft.quote,record.quote))set(sessionId,{draft:emptyDraft});
   else kept='Asked on the side. Your newer text was kept.';
  }
  // `asked`: this browser already reported the start of the answer.
  // `sent`: the accepted question stays visible until the host's copy arrives.
  const {inputId}=result;
  set(sessionId,{transfer:null,sent:inputId?{inputId,text:record.text}:null,notice:kept?{kind:'kept',text:kept,source:record.source}:null,asked:true});
  announce(kept||'Asked on the side.');
 }
 async function deliver(record,checking=false){
  const at=generation,{sessionId}=record;
  const unknown=()=>{
   set(sessionId,{transfer:{...get(sessionId).transfer,status:'unknown'}});
   announce('Delivery of your side question could not be confirmed. Your text was kept.');
   return {status:'unknown'};
  };
  const refused=error=>{
   const text=errorText(error);
   set(sessionId,{transfer:null,notice:{kind:'refused',text,source:record.source}});
   announce(text);
   return {status:'refused',error};
  };
  try{
   const receipt=await port.dispatch('sideChat.ask',
    {sessionId,text:record.text,...(record.quote?{quote:wireQuote(record.quote)}:{})},
    {id:record.commandId,feedback:false});
   if(!owns(record,at))return {status:'superseded'};
   if(receipt?.accepted===false)return refused(receipt);
   if(receipt?.accepted!==true||!receipt.result)return unknown();
   let {delivery}=receipt.result;
   // The host replays its first receipt for this command. Only the saved
   // question shows whether delivery has happened since.
   if(checking&&delivery!=='accepted'&&delivery!=='failed'){
    const saved=await read(sessionId);
    if(!owns(record,at))return {status:'superseded'};
    delivery=saved?.messages.find(message=>message.inputId===receipt.result.inputId)?.delivery??delivery;
   }
   // The host can record a question it could not deliver. Keep the text then.
   if(delivery==='failed'){
    void read(sessionId);
    return refused({message:'Your question was saved in Side chat but was not delivered. Your text was kept.'});
   }
   void read(sessionId);
   // Only a positive acceptance moves the text.
   if(delivery!=='accepted')return unknown();
   const result={...receipt.result,delivery};
   settleAccepted(record,result);
   return {status:'accepted',result};
  }catch(error){
   if(!owns(record,at))return {status:'superseded'};
   return definiteRefusal(error)?refused(error):unknown();
  }
 }
 function ask({sessionId,text,quote=null,source='composer',revision,epoch}){
  const current=get(sessionId);
  if(current.transfer){
   const reason=current.transfer.status==='sending'?'Your side question is still being sent.':'Check delivery for your earlier side question first.';
   announce(reason);return Promise.resolve({status:'blocked',reason});
  }
  if(!sessionId||!text?.trim())return Promise.resolve({status:'blocked'});
  const record={commandId:uuid(),sessionId,text,quote,source,revision,epoch,status:'sending'};
  set(sessionId,{transfer:record,sent:null,notice:null});
  // Resolves before any host frame can carry this question.
  void sideInputId(record.commandId).then(inputId=>{
   const transfer=get(sessionId).transfer;
   if(transfer?.commandId===record.commandId)set(sessionId,{transfer:{...transfer,inputId}});
  });
  return deliver(record);
 }
 function check(sessionId){
  const transfer=get(sessionId).transfer;
  if(transfer?.status!=='unknown')return Promise.resolve({status:'blocked'});
  const record={...transfer,status:'sending'};
  set(sessionId,{transfer:record,notice:null});
  return deliver(record,true);
 }

 // The host pages messages oldest first; follow every page.
 async function readAll(sessionId){
  const page=async offset=>(await port.dispatch('sideChat.read',{sessionId,limit:100,...(offset?{offset}:{})},{feedback:false}))?.result;
  let result=await page(0),offset=0;
  const messages=[...(result?.messages||[])];
  while(Number.isInteger(result?.nextOffset)&&result.nextOffset>offset){
   offset=result.nextOffset;result=await page(offset);
   messages.push(...(result?.messages||[]));
  }
  return {...result,messages};
 }

 function read(sessionId){
  if(!sessionId||!port)return Promise.resolve(null);
  const running=reads.get(sessionId);
  if(running){running.again=true;return running.promise}
  const entry={again:false},at=generation;reads.set(sessionId,entry);
  entry.promise=(async()=>{
   do{
    entry.again=false;
    try{
     const result=await readAll(sessionId);
     if(at!==generation)return null;
     set(sessionId,{read:normalizeRead(result),readError:''});
    }catch(error){
     if(at!==generation)return null;
     // A queued re-read means this answer may predate an accepted question.
     if(error.code==='side_chat_missing'||error.status===404)set(sessionId,{read:normalizeRead({missing:true}),readError:'',...(entry.again?{}:{sent:null})});
     else set(sessionId,{readError:errorText(error)});
    }
   }while(entry.again);
   return get(sessionId).read;
  })().finally(()=>{if(reads.get(sessionId)===entry)reads.delete(sessionId)});
  return entry.promise;
 }

 async function stop(sessionId){
  if(get(sessionId).stopping)return;
  set(sessionId,{stopping:true,notice:null});
  try{
   const receipt=await port.dispatch('sideChat.stop',{sessionId},{feedback:false});
   announce(receipt?.result?.stopped===false?'Nothing was answering on the side.':'Side answer stop requested.');
  }
  catch(error){const text=errorText(error);set(sessionId,{notice:{kind:'error',text}});announce(text)}
  finally{set(sessionId,{stopping:false});void read(sessionId)}
 }

 // Discard is preview, then delete with the returned token. New side chat is the
 // same permanent delete followed by an empty tab.
 const removed=(sessionId,mode,sideId)=>{
  if(sideId)discarded.add(sideId);
  // An unconfirmed question went with the deleted history; its text stays put.
  const unconfirmed=get(sessionId).transfer?.status==='unknown';
  set(sessionId,{read:normalizeRead({missing:true}),readError:'',confirm:null,notice:null,sent:null,...(unconfirmed?{transfer:null}:{})});
  announce(mode==='new'?'Previous side chat deleted. Ask your first question.':'Side chat discarded.');
  return true;
 };
 async function requestDelete(sessionId,mode){
  if(['loading','deleting'].includes(get(sessionId).confirm?.status))return;
  const request={mode,status:'loading'},at=generation;set(sessionId,{confirm:request});
  try{
   const receipt=await port.dispatch('sideChat.discard',{sessionId},{feedback:false});
   if(at!==generation||get(sessionId).confirm!==request)return;
   const token=receipt?.result?.confirmationToken;
   if(!token)throw Error('Could not review this side chat for deletion.');
   set(sessionId,{confirm:{mode,status:'ready',token,preview:receipt.result}});
  }catch(error){
   if(at!==generation||get(sessionId).confirm!==request)return;
   if(error.code==='side_chat_missing')removed(sessionId,mode);
   else set(sessionId,{confirm:{mode,status:'error',error:errorText(error)}});
  }
 }
 async function confirmDelete(sessionId,sideId){
  const confirm=get(sessionId).confirm;
  if(confirm?.status!=='ready')return false;
  const at=generation;
  set(sessionId,{confirm:{...confirm,status:'deleting'}});
  try{
   const receipt=await port.dispatch('sideChat.discard',{sessionId,confirmationToken:confirm.token},{feedback:false});
   if(receipt?.result?.discarded!==true)throw Error('Deletion was not confirmed.');
   return at===generation&&removed(sessionId,confirm.mode,sideId);
  }catch(error){
   if(at!==generation)return false;
   if(error.code==='side_chat_missing')return removed(sessionId,confirm.mode,sideId);
   // The delete is never replayed. A new review observes what actually happened.
   set(sessionId,{confirm:{mode:confirm.mode,status:'error',error:errorText(error)}});
   void read(sessionId);return false;
  }
 }
 const cancelDelete=sessionId=>{if(get(sessionId).confirm?.status!=='deleting')set(sessionId,{confirm:null})};

 // A failure shown beside the answer it concerns. Without `retry`, no Try again.
 function fail(sessionId,messageId,text,retry){set(sessionId,{notice:{kind:'add-failed',text,messageId,...(retry?{retry}:{})}});announce(text)}

 async function addToDraft({sessionId,messageId,selection}){
  if(get(sessionId).adding)return {ok:false,pending:true};
  set(sessionId,{adding:messageId,notice:null});
  try{
   const receipt=await port.dispatch('sideChat.addToDraft',{sessionId,messageId,clientId,...(selection?{selection}:{})},{feedback:false});
   if(receipt?.accepted!==true)throw Object.assign(Error(receipt?.error||'Adding to the main draft was not confirmed.'),{code:receipt?.code});
   return {ok:true};
  }catch(error){
   // Only a request the host refused can be tried again, exactly as made.
   const text=errorText(error);fail(sessionId,messageId,text,hostRefusedAdd(error)?{messageId,selection}:undefined);
   return {ok:false,error:text};
  }finally{set(sessionId,{adding:null})}
 }

 return {
  get,ask,check,read,stop,requestDelete,confirmDelete,cancelDelete,addToDraft,fail,announce,
  discarded,
  bind(next){port=next},
  // A frame without a sign-in scope is not a change of sign-in.
  setScope(next){
   if(!next||next===scope)return;
   if(scope){generation++;reads.clear();discarded.clear();focusRequest=null;opener=null}
   scope=next;records.clear();
  },
  setDraft(sessionId,draft){set(sessionId,{draft:{text:draft.text,quote:draft.quote||null}})},
  attachPassage(sessionId,passage){set(sessionId,{draft:addPassage(get(sessionId).draft,passage)})},
  // A source limits clearing to results of asks made from that composer.
  clearNotice(sessionId,source){const notice=get(sessionId).notice;if(notice&&(!source||notice.source===source))set(sessionId,{notice:null})},
  answered(sessionId){if(get(sessionId).asked)set(sessionId,{asked:false})},
  subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener)},
  announcement:()=>announcement,
  // Only an explicit open asks for focus; newer input elsewhere cancels it.
  requestFocus(sessionId,from){focusRequest={sessionId};focusCount++;if(from!==undefined)opener=from;emit()},
  focusSequence:()=>focusCount,
  focusRequested:sessionId=>!!focusRequest&&focusRequest.sessionId===sessionId,
  consumeFocus(sessionId){if(focusRequest?.sessionId!==sessionId)return false;focusRequest=null;return true},
  cancelFocus(){focusRequest=null},
  opener:()=>opener,
 };
}
