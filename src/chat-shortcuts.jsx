import React,{createContext,useContext,useEffect,useRef,useState} from 'react';

const EMPTY_MAP=new Map();
const ChatShortcuts=createContext(EMPTY_MAP);
const isApple=()=>typeof navigator!=='undefined'&&/Mac|iPhone|iPad/.test(navigator.platform||'');
const primaryKey=()=>isApple()?'Meta':'Control';
const primaryDown=e=>isApple()?e.metaKey:e.ctrlKey;
const primaryOnly=e=>isApple()?(e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.shiftKey):(e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey);
const visible=node=>!!node?.isConnected&&!node.closest('[hidden],[inert]')&&node.getClientRects().length>0;

function visibleInSidebar(row,nav){
 if(!visible(row))return false;
 const scroller=nav?.querySelector?.('.a-nav-content');
 if(!scroller)return true;
 const sr=scroller.getBoundingClientRect?.();
 if(!sr||!(sr.height>0))return true;
 const rr=row.getBoundingClientRect?.();
 if(!rr)return true;
 return rr.bottom>sr.top&&rr.top<sr.bottom;
}

function toTargetMap(list){
 const map=new Map();
 list.forEach((item,index)=>map.set(item.element,index+1));
 return map;
}

// One gesture snapshots up to nine currently visible sidebar rows (including
// duplicates across sections). Holding Cmd/Ctrl alone reveals numbers after
// 400ms; pressing Cmd/Ctrl+1..9 switches immediately and keeps numbers visible
// across repeated digit taps until Cmd/Ctrl is released.
export function ChatShortcutScope({navigation,enabled,scope,children}){
 const [targetMap,setTargetMap]=useState(EMPTY_MAP),cancelRef=useRef(()=>{});
 useEffect(()=>{cancelRef.current()},[scope]);
 useEffect(()=>{
  if(!enabled||typeof window==='undefined'||typeof document==='undefined')return;
  let timer=null,held=false,disarmed=false,frozen=[];
  const cancel=()=>{clearTimeout(timer);timer=null;held=false;frozen=[];setTargetMap(prev=>prev.size?EMPTY_MAP:prev)};
  cancelRef.current=cancel;
  const blocked=()=>!visible(navigation.current)||
   [...document.querySelectorAll('[role="dialog"],dialog[open],[role="menu"],[aria-modal="true"]')].some(node=>node!==navigation.current&&!node.matches?.('.a-navigation-flyout[data-locked="false"]')&&visible(node));
  const snapshot=()=>{
   const nav=navigation.current;
   if(!nav)return [];
   const out=[];
   for(const row of nav.querySelectorAll('.a-nav-chat[data-session-id]')){
    if(visibleInSidebar(row,nav)&&row.querySelector('.a-nav-chat-select:not(:disabled)')){
     out.push({element:row,id:row.dataset.sessionId});
     if(out.length===9)break;
    }
   }
   return out;
  };
  const down=e=>{
   if(e.key==='Escape'){if(held){e.preventDefault();disarmed=true;cancel()}return}
   if(e.isComposing||e.key==='Process'){disarmed=true;cancel();return}
   if(!primaryOnly(e)){if(primaryDown(e))disarmed=true;cancel();return}
   if(blocked()){disarmed=true;cancel();return}
   const digit=/^Digit([1-9])$/.exec(e.code)?.[1];
   if(digit){
    e.preventDefault();e.stopPropagation();
    if(e.repeat)return;
    const list=held&&frozen.length?frozen:snapshot();
    if(!held&&!disarmed&&list.length){
     frozen=list;held=true;
     timer=setTimeout(()=>{if(!held||blocked()){cancel();return}setTargetMap(toTargetMap(frozen))},400);
    }
    const target=list[Number(digit)-1];
    if(!target)return;
    const nav=navigation.current;
    const button=target.element.isConnected&&target.element.dataset.sessionId===target.id&&visibleInSidebar(target.element,nav)
     ?target.element.querySelector('.a-nav-chat-select'):null;
    if(visible(button)&&!button.disabled)button.click();
    return;
   }
   if(e.key===primaryKey()){
    if(held||disarmed||e.repeat)return;
    frozen=snapshot();
    if(!frozen.length)return;
    held=true;
    timer=setTimeout(()=>{if(!held||blocked()){cancel();return}setTargetMap(toTargetMap(frozen))},400);
    return;
   }
   disarmed=true;cancel();
  };
  const up=e=>{
   if(e.key===primaryKey()||!primaryDown(e)){disarmed=false;cancel();return}
   if(!primaryOnly(e))cancel();
  };
  const dismiss=()=>{disarmed=false;cancel()};
  const interrupt=()=>{if(held){disarmed=true;cancel()}};
  const focus=()=>{if(blocked()){if(held)disarmed=true;cancel()}};
  const hidden=()=>{if(document.hidden)dismiss()};
  window.addEventListener('keydown',down,true);window.addEventListener('keyup',up,true);
  window.addEventListener('blur',dismiss);document.addEventListener('visibilitychange',hidden);
  document.addEventListener('focusin',focus);window.addEventListener('pointerdown',interrupt,true);
  window.addEventListener('wheel',interrupt,{capture:true,passive:true});
  return()=>{
   dismiss();cancelRef.current=()=>{};
   window.removeEventListener('keydown',down,true);window.removeEventListener('keyup',up,true);
   window.removeEventListener('blur',dismiss);document.removeEventListener('visibilitychange',hidden);
   document.removeEventListener('focusin',focus);window.removeEventListener('pointerdown',interrupt,true);
   window.removeEventListener('wheel',interrupt,{capture:true,passive:true});
  };
 },[navigation,enabled]);
 return <ChatShortcuts.Provider value={targetMap}>{children}</ChatShortcuts.Provider>;
}

export function ChatShortcutBadge({rowRef}){
 const map=useContext(ChatShortcuts),number=rowRef?.current?map.get(rowRef.current):undefined;
 return number==null?null:<kbd className="a-chat-shortcut" aria-hidden="true">{number}</kbd>;
}
