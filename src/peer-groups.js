// Keep saved rows and their identities intact. Group only activity with an
// explicit origin. A peer transport alone does not identify its sender.
const isPlainObject=value=>Boolean(value&&typeof value==='object'&&!Array.isArray(value));
const nonPeerOrigins=new Set(['ui','voice','human','user']);
const nonPeerChannels=new Set(['chat','call','voice']);
const hasNonPeerOrigin=message=>(
 (typeof message?.inputOrigin==='string'&&nonPeerOrigins.has(message.inputOrigin.trim().toLowerCase()))
 ||(typeof message?.via==='string'&&nonPeerChannels.has(message.via.trim().toLowerCase()))
);

export function isPeerMessage(message){
 if(message?.role!=='user')return false;
 if(hasNonPeerOrigin(message))return false;
 return message.inputOrigin==='peer'
  ||message.via==='peer'
  ||isPlainObject(message.attribution?.peer);
}

function verifiedPeerPresentation(message){
 return isPeerMessage(message)&&isPlainObject(message?.peerPresentation)?message.peerPresentation:null;
}

export function peerKind(message){
 if(!isPeerMessage(message))return null;
 const presentation=verifiedPeerPresentation(message);
 const kind=presentation?.kind||message?.attribution?.kind;
 if(kind==='system'||kind==='agent'||kind==='chat')return kind;
 if(message?.attribution?.caption==='Amplifier update')return 'system';
 if(isPlainObject(message?.attribution?.peer)||message?.attribution?.caption==='Sent by Amplifier from another chat')return 'agent';
 if(message?.attribution?.caption==='From another chat')return 'chat';
 return null;
}

export function peerSenderTitle(message){
 const presentation=verifiedPeerPresentation(message);
 return typeof presentation?.senderTitle==='string'&&presentation.senderTitle.trim()?presentation.senderTitle.trim():null;
}

export function peerMessageBody(message){
 const presentation=verifiedPeerPresentation(message);
 if(typeof presentation?.body==='string')return presentation.body;
 return message?.text||'';
}

export function peerPassageQuoteAllowed(message){
 if(!isPeerMessage(message))return true;
 return peerMessageBody(message)===(message?.text??'');
}

export function peerMessageDetails(message){
 const presentation=verifiedPeerPresentation(message);
 if(!presentation)return null;
 const preamble=typeof presentation.preamble==='string'&&presentation.preamble.trim()?presentation.preamble.trim():null;
 const footer=typeof presentation.footer==='string'&&presentation.footer.trim()?presentation.footer.trim():null;
 const outcome=typeof presentation.outcome==='string'&&presentation.outcome.trim()?presentation.outcome.trim():null;
 const qualified=typeof presentation.qualified==='boolean'?presentation.qualified:null;
 const envelope=isPlainObject(presentation.envelope)?presentation.envelope:null;
 if(!preamble&&!footer&&!envelope)return null;
 return {preamble,footer,outcome,qualified,envelope};
}

export function peerMessageTitle(message,attribution){
 const peer=isPeerMessage(message)&&isPlainObject(message?.attribution?.peer)?message.attribution.peer:null;
 if(peer?.available)return 'Message from '+peer.title;
 const kind=peerKind(message);
 const senderTitle=peerSenderTitle(message);
 if(kind==='system')return senderTitle?'Coordination notice from '+senderTitle:'Coordination notice';
 if(senderTitle&&(kind==='agent'||kind==='chat'))return 'Message from '+senderTitle;
 return attribution||'Chat update';
}

export function peerSummary(rows){
 let messages=0,notices=0;
 for(const {message} of rows){
  const kind=peerKind(message);
  if(kind==='system')notices++;
  else if(message.attribution?.peer||kind==='agent'||kind==='chat')messages++;
 }
 const unknown=rows.length-messages-notices;
 return [messages&&`${messages} ${messages===1?'message from another chat':'messages from other chats'}`,
  notices&&`${notices} coordination ${notices===1?'notice':'notices'}`,
  unknown&&`${unknown} ${unknown===1?'update':'updates'}`].filter(Boolean).join(' · ');
}

const attentionPhases=new Set(['error','failed','cancelled','interrupted','stopped','blocked','needs_input','awaiting_approval','outcome_unknown']);
function routineWork(row,turns){
 return row.kind==='work'&&!row.interim&&!row.voiceWork&&row.items?.length&&row.items.every(item=>{
  const turn=turns.get(item.turnId);
  return turn&&!item.message&&!turn.observationWindow&&!attentionPhases.has(turn.status||turn.phase);
 });
}

export function peerRuns(rows,artifactMessages=null,turns=[]){
 const result=[],byId=new Map(turns.map(turn=>[turn.id,turn]));
 let local=[],peers=[],first=null;
 const flush=()=>{
  if(!first)return;
  const peerGroup=peers.length?{kind:'peers',id:'peers:'+peers[0].id,rows:peers}:null;
  if(!local.length)result.push(peers.length===1?peers[0]:peerGroup);
  else if(!peerGroup)result.push(...local);
  else{
   const localGroup={...local[0],groupedLocal:true,items:local.flatMap(row=>row.items)};
   result.push({kind:'activity',id:'activity:'+first.id,local:localGroup,peers:peerGroup,
    groups:first.kind==='work'?[localGroup,peerGroup]:[peerGroup,localGroup]});
  }
  peers=[];local=[];first=null;
 };
 for(const row of rows){
  // withArtifactRows reserves an output slot even when the renderer returns
  // null. Only confirmed empty slots can disappear between activity entries.
  if(row.kind==='artifacts'&&artifactMessages&&!artifactMessages.has(row.message?.id))continue;
  if(row.kind==='message'&&isPeerMessage(row.message)&&!row.message.localDelivery&&!peerAttention([row.message]).length){
   first??=row;peers.push(row);
  }else if(routineWork(row,byId)){
   first??=row;local.push(row);
  }else{flush();result.push(row)}
 }
 flush();
 return result;
}

export function peerAttention(messages){
 const counts=new Map();
 for(const m of messages){
  const status=m.delivery?.status||m.attribution?.peer?.delivery;
  const label=['failed','error','rejected'].includes(status)?'delivery error':
   ['queued','pending','submitting'].includes(status)?'pending delivery':
   ['unknown','held'].includes(status)?'delivery unconfirmed':null;
  if(label)counts.set(label,(counts.get(label)||0)+1);
 }
 return [...counts].map(([label,n])=>`${n} ${label}`);
}
