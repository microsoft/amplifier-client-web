// Existing facts only: never attach an unbound chat-wide notice to "the latest
// user". Unknown/off-window anchors remain at the current timeline tail.
export function noticeRowId(rows,reference,turns=[]){
 if(!reference)return null;
 const turn=reference.turnId?turns.find(row=>row.id===reference.turnId):
  reference.generationId?turns.find(row=>row.generationId===reference.generationId):
  turns.find(row=>reference.inputId&&row.inputId===reference.inputId);
 const inputId=reference.inputId||reference.inputIds?.[0]||turn?.inputId;
 const messageId=reference.messageId||turn?.messageId||turn?.userMessageId;
 const matches=message=>!!message&&(reference.messageId?message.id===reference.messageId:
  reference.generationId?message.generationId===reference.generationId:
  reference.turnId?messageId?message.id===messageId:!!turn&&message.inputId===turn.inputId:
  messageId?message.id===messageId:!!inputId&&message.inputId===inputId);
 const contains=row=>row.kind!=='artifacts'&&(
  matches(row.message)||row.items?.some(item=>matches(item.message)||!reference.messageId&&turn&&item.turnId===turn.id)||
  row.rows?.some(item=>matches(item.message))||row.groups?.some(contains));
 return rows.findLast(contains)?.id||null;
}
// One flat keyed sibling list preserves interactive notice identity when an
// anchor enters/leaves the window or a later response follows the same input.
export function interleaveNotices(rows,notices){
 const groups=new Map();
 for(const notice of notices){
  const anchor=rows.some(row=>row.id===notice.after)?notice.after:null;
  if(!groups.has(anchor))groups.set(anchor,[]);
  groups.get(anchor).push(notice);
 }
 return [...rows.flatMap(row=>[row,...(groups.get(row.id)||[])]),...(groups.get(null)||[])];
}
// Freeze a mounted decision's placement (including an unknown tail) for its
// content identity. Polling and delivery receipts must not move an open editor.
export function stableNoticeAnchor(placements,key,after){
 if(!placements.has(key)){
  placements.set(key,after);
  if(placements.size>500)placements.delete(placements.keys().next().value);
 }
 return placements.get(key);
}