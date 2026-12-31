// Navigation only: bring one pending question or approval card into view and
// focus the card itself. No control is activated, so nothing is decided.
export function findDecisionCard(root,{kind,id}){
 const attribute=kind==='approval'?'data-approval-id':'data-question-id';
 return [...root.querySelectorAll(`[${attribute}]`)].find(node=>node.getAttribute(attribute)===id&&!node.closest('[hidden],[inert]'))||null;
}
const pause=()=>new Promise(resolve=>setTimeout(resolve,50));
export async function revealDecision(trigger,needsInput,{reveal,wait=pause,attempts=20}={}){
 const document=trigger.ownerDocument,root=trigger.closest('.a-messages')||document,origin=document.activeElement;
 let card=findDecisionCard(root,needsInput);
 if(!card&&reveal){
  // The card can be outside the mounted window. Ask the chat to show it.
  try{await reveal(needsInput)}catch{}
  for(let attempt=0;!(card=findDecisionCard(root,needsInput))&&attempt<attempts;attempt++)await wait();
  // Newer focus wins over this delayed navigation.
  if(document.activeElement!==origin&&document.activeElement!==document.body)return 'superseded';
 }
 if(!card)return 'missing';
 card.tabIndex=-1;
 card.setAttribute('data-decision-target','true');
 card.scrollIntoView({block:'center'});
 card.focus({preventScroll:true});
 card.addEventListener('blur',()=>{card.removeAttribute('tabindex');card.removeAttribute('data-decision-target')},{once:true});
 return 'focused';
}
