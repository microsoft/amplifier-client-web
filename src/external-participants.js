export function draftExternalAgentIds(draft){
 return Array.isArray(draft?.externalAgentIds)&&draft.externalAgentIds.length?draft.externalAgentIds:draft?.externalAgentId?[draft.externalAgentId]:[];
}

export function draftIncludeLocalAgent(draft){
 return draft?.includeLocalAgent===true&&draftExternalAgentIds(draft).length>0;
}

export function nativeParticipant(session){
 if(!Array.isArray(session?.participants))return null;
 return session.participants.find(row=>row&&typeof row==='object'&&row.kind==='native-amplifier')||null;
}

export function externalParticipants(session){
 const agent=session?.externalAgent;
 if(Array.isArray(agent?.participants))return agent.participants;
 if(agent?.id)return [agent];
 if(Array.isArray(session?.participants)){
  return session.participants.filter(row=>row&&typeof row==='object'&&row.kind==='external-acp');
 }
 return [];
}

export function conversationParticipants(session){
 if(Array.isArray(session?.participants)&&session.participants.length)return session.participants;
 return externalParticipants(session);
}

export function isMixedConversation(session){
 const native=nativeParticipant(session);
 if(native&&Array.isArray(session?.participants)&&session.participants.some(row=>row&&typeof row==='object'&&row.kind==='external-acp'))return true;
 return session?.externalAgent?.participation==='shared'&&session?.externalAgent?.capabilities?.nativeControls===true;
}

function hasExternalParticipant(session){
 return !!session?.externalAgent||(Array.isArray(session?.participants)&&session.participants.some(row=>row&&typeof row==='object'&&row.kind==='external-acp'));
}

export function hasNativeParticipant(session){
 return !hasExternalParticipant(session)||isMixedConversation(session);
}

export function isExternalOnlyConversation(session){
 return hasExternalParticipant(session)&&!isMixedConversation(session);
}

export function nativeParticipantStatus(session){
 const native=nativeParticipant(session);
 if(typeof native?.status==='string'&&native.status.trim())return native.status;
 return typeof session?.status==='string'&&session.status.trim()?session.status:'idle';
}

export function isSharedExternalConversation(session){
 return session?.externalAgent?.participation==='shared'||isMixedConversation(session);
}

function attachmentKind(file){
 const mime=(file?.mime||file?.type||'').toLowerCase();
 const name=(file?.name||'').toLowerCase();
 if(['image/png','image/jpeg','image/gif','image/webp'].includes(mime)||/\.(gif|jpe?g|png|webp)$/.test(name))return 'image';
 if(mime==='audio/wav'||mime==='audio/x-wav'||/\.wav$/.test(name))return 'audio';
 return 'resource';
}

export function externalAttachmentAvailability(session,recipientAgentId,{external=false,shared=false}={}){
 if(!external&&!session?.externalAgent)return {files:true,images:true,resources:true,audio:true,fileAccept:'',fileReason:'',imageReason:'',summary:''};
 const sharedRoom=shared||isSharedExternalConversation(session);
 if(sharedRoom){
  const reason="Attachments aren't supported in shared external-agent rooms.";
  return {files:false,images:false,resources:false,audio:false,fileAccept:'',fileReason:reason,imageReason:reason,summary:reason};
 }
 if(!session?.externalAgent){
  const reason='Attachment support is available after the external agent connects.';
  return {files:false,images:false,resources:false,audio:false,fileAccept:'',fileReason:reason,imageReason:reason,summary:reason};
 }
 const participants=externalParticipants(session);
 const participant=participants.find(agent=>agent.id===recipientAgentId)||(participants.length===1?participants[0]:null);
 if(!participant&&participants.length>1){
  const reason='Choose an agent before attaching files.';
  return {files:false,images:false,resources:false,audio:false,fileAccept:'',fileReason:reason,imageReason:reason,summary:reason};
 }
 const capabilities=participant?.capabilities||session.externalAgent.capabilities||participant||{};
 const images=capabilities.image===true,resources=capabilities.embeddedContext===true,audio=capabilities.audio===true;
 const summary=`Attachments: ${images?'images supported':'images not advertised'} · ${resources?'files/resources supported':'files/resources not advertised'}${audio?' · WAV audio supported':''}.`;
 return {
  files:resources||audio,images,resources,audio,
  fileAccept:!resources&&audio?'audio/wav,.wav':'',
  fileReason:resources?'':audio?'Only WAV audio is advertised.':'This agent does not advertise file/resource or audio prompt support.',
  imageReason:images?'':'This agent does not advertise image prompt support.',
  summary,
 };
}

export function externalAttachmentError(session,recipientAgentId,files,options={}){
 const support=externalAttachmentAvailability(session,recipientAgentId,options);
 for(const file of files||[]){
  const prefix=file?.name?`${file.name}: `:'';
  const kind=attachmentKind(file);
  if(kind==='image'&&!support.images)return prefix+(support.imageReason||'This agent does not advertise image prompt support.');
  if(kind==='audio'&&!support.audio)return prefix+"This agent does not advertise audio prompt support. The WAV file wasn't uploaded.";
  if(kind==='resource'&&!support.resources)return prefix+(support.fileReason||'This agent does not advertise file/resource prompt support.');
 }
 return '';
}

export function externalMessageError({external=false,shared=false,session,recipientAgentId,attachments=[],quoted=false}={}){
 if(!external)return '';
 if(quoted)return 'Quotations are not supported in external ACP chats. Remove the quotation before sending.';
 return externalAttachmentError(session,recipientAgentId,attachments,{external:true,shared});
}

export function externalAgentLabel(session,id,savedLabel){
 return savedLabel
  ||conversationParticipants(session).find(agent=>agent?.id===id)?.label
  ||externalParticipants(session).find(agent=>agent?.id===id)?.label
  ||(id==='local'?'Amplifier':id)
  ||'External agent';
}

export function externalMessageAttribution(message,session){
 if(message.role==='user')return message.recipientAgentId?`To ${externalAgentLabel(session,message.recipientAgentId,message.recipientAgentLabel)}`:'';
 if(message.role!=='assistant'||(!session?.externalAgent&&!isMixedConversation(session)))return '';
 if(isMixedConversation(session)&&(message.agentId==='local'||(!message.agentId&&message.source!=='external'))){
  return externalAgentLabel(session,'local',message.agentLabel);
 }
 const id=message.agentId||(!session?.externalAgent?.participants?session?.externalAgent?.id:null);
 return externalAgentLabel(session,id,message.agentLabel);
}
