// UI protocol witnesses, not a local catalog or transcript persistence owner.
export function validateThreadPage(result,{sessionId,parentId,query,status='all',offset,directoryRevision}){
 const scope=result?.scope;
 if(result?.sessionId!==sessionId||result?.parentId!==parentId
  ||scope?.sessionId!==sessionId||scope?.parentId!==parentId||scope?.query!==query||scope?.status!==status||scope?.focusOnMyChats!==true
  ||typeof result.directoryRevision!=='string'||!result.directoryRevision
  ||offset>0&&result.directoryRevision!==directoryRevision
  ||result.offset!==offset||!Number.isSafeInteger(result.total)||result.total<0
  ||!Array.isArray(result.items)||result.items.length>50
  ||result.items.some(row=>typeof row?.id!=='string'||row.sessionKind==='internal')
  ||new Set(result.items.map(row=>row.id)).size!==result.items.length)
  throw Error('The thread list changed or could not be confirmed. Refresh from the first page.');
 return result;
}
export function threadSnapshot(result,childId,previous=null){
 if(result?.source?.id!==childId||!Array.isArray(result.page?.items)||result.page.items.length>20
  ||typeof result.page.revision!=='string'||!result.page.revision||typeof result.page.hasEarlier!=='boolean'
  ||result.page.hasEarlier&&(typeof result.page.before!=='string'||!result.page.before))
  throw Error('The preview identity could not be confirmed.');
 const messages=result.page.items;
 if(messages.some(row=>typeof row?.id!=='string'||!['user','assistant'].includes(row.role)||typeof row.text!=='string'||row.text.length>16000))
  throw Error('The preview contains an unsupported message.');
 if(new Set(messages.map(row=>row.id)).size!==messages.length)
  throw Error('The preview message identities are not unique.');
 if(previous&&(!result.page.revision||result.page.revision!==previous.page.revision))
  throw Error('Saved history changed. Refresh before paging.');
 const old=previous?.messages||[],ids=new Set(old.map(row=>row.id));
 if(messages.some(row=>ids.has(row.id)))throw Error('The earlier page overlaps. Refresh before paging.');
 if(messages.length+old.length>100)throw Error('Preview limit reached. Open chat to read further history.');
 if(previous&&result.page.before===previous.page.before&&result.page.hasEarlier)
  throw Error('The saved history page did not advance. Refresh before paging.');
 return {...result,messages:[...messages,...old]};
}