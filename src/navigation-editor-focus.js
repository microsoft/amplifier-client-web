// Local, one-shot presentation intent. Never persist DOM targets in host drafts.
export function workspaceEditorFocus(form,workspaceId){
 const document=form?.ownerDocument;
 if(!document)return null;
 const root=form.closest('[data-part="work-browser"],#workspace-navigation');
 if(!root)return null;
 const usable=node=>!!node?.isConnected&&!node.disabled&&!node.closest('[hidden],[inert]')&&node.checkVisibility();
 const invoker=root.contains(document.activeElement)&&!form.contains(document.activeElement)?document.activeElement:null;
 let eligible=true,armed=false,disposed=false;
 const outside=event=>{if(!form.contains(event.target))eligible=false};
 const visibility=()=>{if(document.visibilityState==='hidden')eligible=false};
 const stop=()=>{
  document.removeEventListener('focusin',outside,true);
  document.removeEventListener('pointerdown',outside,true);
  document.removeEventListener('visibilitychange',visibility);
 };
 return {
  eligible(){return !disposed&&eligible&&document.visibilityState!=='hidden'},
  watch(inheritedEligibility){
   if(disposed)return;
   eligible=inheritedEligibility??form.contains(document.activeElement);
   document.addEventListener('focusin',outside,true);
   document.addEventListener('pointerdown',outside,true);
   document.addEventListener('visibilitychange',visibility);
  },
  arm(explicit=false){
   if(disposed)return;
   if(explicit)eligible=form.contains(document.activeElement);
   armed=eligible;
  },
  restore(){
   stop();
   if(disposed||!armed||!eligible||document.visibilityState==='hidden'||!usable(root))return;
   armed=false;
   const focused=document.activeElement;
   if(focused&&focused!==document.body&&focused.isConnected&&!form.contains(focused))return;
   const row=[...root.querySelectorAll('[data-workspace-id]')].find(node=>node.dataset.workspaceId===workspaceId);
   const fallback=root.querySelector('[data-workspace-editor-fallback], [data-sidebar-section="workspaces"] .a-sidebar-section-heading button, input[aria-label="Filter workspaces"]');
   const target=[invoker,row?.querySelector('.a-navigation-more'),fallback].find(usable);
   target?.focus({preventScroll:true});
  },
  dispose(){disposed=true;armed=false;stop()}
 };
}
