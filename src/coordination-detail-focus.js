// Inline details can hand off focus before the focused close button unmounts.
// Do not defer the handoff or substitute a similar control in another row.
export function returnToDetailOpener(event,opener){
 const close=event.currentTarget,doc=close.ownerDocument;
 if(event.detail!==0||doc.activeElement!==close||!doc.hasFocus()||
    !opener?.isConnected||opener.ownerDocument!==doc||opener.matches(':disabled')||
    opener.closest('[inert],[hidden]')||!opener.checkVisibility({visibilityProperty:true}))return;
 opener.focus();
}