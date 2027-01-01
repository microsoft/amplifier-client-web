// One browser owner for Side Chat requests and private unsent side text.
// The host owns the side chat; nothing here is a second transcript. A question
// keeps one command ID until the host positively accepts or refuses it, and is
// only sent again when the person selects Check delivery.
import {viewStorage} from './view-storage.js';
import {addPassage,definiteRefusal,errorText,normalizeRead,wireQuote} from './side-chat-model.js';

const emptyDraft=Object.freeze({text:'',quote:null});
const empty=Object.freeze({read:null,readError:'',transfer:null,notice:null,draft:emptyDraft,confirm:null,adding:null,stopping:false,asked:false});
const sameQuote=(a,b)=>JSON.stringify(wireQuote(a)??null)===JSON.stringify(wireQuote(b)??null);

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
 function settleAccepted(record){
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
  set(sessionId,{transfer:null,notice:kept?{kind:'kept',text:kept,source:record.source}:null,asked:true});
  announce(kept||'Asked on the side.');
 }
 async function deliver(record){
  const at=generation,{sessionId}=record;
  const unknown=()=>{
   set(sessionId,{transfer:{...record,status:'unknown'}});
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
   if(receipt?.accepted!==true)return unknown();
   settleAccepted(record);
   void read(sessionId);
   return {status:'accepted',result:receipt.result};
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
  set(sessionId,{transfer:record,notice:null});
  return deliver(record);
 }
 function check(sessionId){
  const transfer=get(sessionId).transfer;
  if(transfer?.status!=='unknown')return Promise.resolve({status:'blocked'});
  const record={...transfer,status:'sending'};
  set(sessionId,{transfer:record,notice:null});
  return deliver(record);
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
     const receipt=await port.dispatch('sideChat.read',{sessionId},{feedback:false});
     if(at!==generation)return null;
     set(sessionId,{read:normalizeRead(receipt?.result),readError:''});
    }catch(error){
     if(at!==generation)return null;
     if(error.code==='side_chat_missing'||error.status===404)set(sessionId,{read:normalizeRead({missing:true}),readError:''});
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
  try{await port.dispatch('sideChat.stop',{sessionId},{feedback:false});announce('Side answer stop requested.')}
  catch(error){const text=errorText(error);set(sessionId,{notice:{kind:'error',text}});announce(text)}
  finally{set(sessionId,{stopping:false});void read(sessionId)}
 }

 // Discard is preview, then delete with the returned token. New side chat is the
 // same permanent delete followed by an empty tab.
 const removed=(sessionId,mode,sideId)=>{
  if(sideId)discarded.add(sideId);
  set(sessionId,{read:normalizeRead({missing:true}),readError:'',confirm:null,notice:null});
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
   if(error.code==='side_chat_missing')removed(sessionId,mode,get(sessionId).read?.id);
   else set(sessionId,{confirm:{mode,status:'error',error:errorText(error)}});
  }
 }
 async function confirmDelete(sessionId,sideId){
  const confirm=get(sessionId).confirm;
  if(confirm?.status!=='ready')return false;
  const id=sideId||get(sessionId).read?.id,at=generation;
  set(sessionId,{confirm:{...confirm,status:'deleting'}});
  try{
   await port.dispatch('sideChat.discard',{sessionId,confirmationToken:confirm.token},{feedback:false});
   return at===generation&&removed(sessionId,confirm.mode,id);
  }catch(error){
   if(at!==generation)return false;
   if(error.code==='side_chat_missing')return removed(sessionId,confirm.mode,id);
   // The delete is never replayed. A new review observes what actually happened.
   set(sessionId,{confirm:{mode:confirm.mode,status:'error',error:errorText(error)}});
   void read(sessionId);return false;
  }
 }
 const cancelDelete=sessionId=>{if(get(sessionId).confirm?.status!=='deleting')set(sessionId,{confirm:null})};

 // A local refusal (nothing was sent) shown beside the answer it concerns.
 function fail(sessionId,messageId,text){set(sessionId,{notice:{kind:'add-failed',text,messageId}});announce(text)}

 async function addToDraft({sessionId,messageId,selection}){
  if(get(sessionId).adding)return {ok:false,pending:true};
  set(sessionId,{adding:messageId,notice:null});
  try{
   const receipt=await port.dispatch('sideChat.addToDraft',{sessionId,messageId,clientId,...(selection?{selection}:{})},{feedback:false});
   if(receipt?.accepted!==true)throw Object.assign(Error(receipt?.error||'Adding to the main draft was not confirmed.'),{code:receipt?.code});
   return {ok:true};
  }catch(error){
   const text=errorText(error);fail(sessionId,messageId,text);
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
