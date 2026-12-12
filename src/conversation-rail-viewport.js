// A mark represents the user message and the work/replies before the next one.
// Measure only loaded turns, coalescing scroll and layout changes into one frame.
export function observeVisibleTurns(pane,ids,onVisible){
 const view=pane.ownerDocument.defaultView;
 let frame=0,last='',disposed=false,rows=null;
 const observed=new Set(),turns=new Set(ids);
 const measure=()=>{
  frame=0;if(disposed)return;
  const bounds=pane.getBoundingClientRect();
  // DOM order includes only mounted turns. A reply belongs to the last
  // user message above it, even when that message is outside the viewport.
  rows??=Array.from(pane.querySelectorAll('[data-message-id]')).filter(node=>turns.has(node.dataset.messageId)&&!node.closest?.('[hidden]'));
  let lo=0,hi=rows.length;
  while(lo<hi){
   const mid=(lo+hi)>>>1;
   if(rows[mid].getBoundingClientRect().top<=bounds.top)lo=mid+1;
   else hi=mid;
  }
  const visible=[];
  for(let i=Math.max(0,lo-1);i<rows.length&&rows[i].getBoundingClientRect().top<bounds.bottom;i++)
   visible.push(rows[i].dataset.messageId);
  const signature=JSON.stringify(visible);
  if(signature!==last){last=signature;onVisible(visible)}
 };
 const schedule=()=>{if(!frame&&!disposed)frame=view.requestAnimationFrame(measure)};
 const resize=new view.ResizeObserver(schedule);
 const observeChildren=()=>{
  for(const child of observed)if(child.parentElement!==pane){resize.unobserve(child);observed.delete(child)}
  for(const child of pane.children)if(!observed.has(child)){resize.observe(child);observed.add(child)}
 };
 const mutations=new view.MutationObserver(records=>{
  if(records.some(record=>record.target===pane))observeChildren();
  rows=null;schedule();
 });
 resize.observe(pane);observeChildren();mutations.observe(pane,{childList:true,subtree:true,attributeFilter:['data-message-id','hidden']});
 pane.addEventListener('scroll',schedule,{passive:true});schedule();
 return ()=>{disposed=true;view.cancelAnimationFrame(frame);resize.disconnect();mutations.disconnect();pane.removeEventListener('scroll',schedule)};
}
