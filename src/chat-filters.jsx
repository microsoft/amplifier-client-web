import React,{useId,useRef} from 'react';
import {Filter} from 'lucide-react';
import {CHAT_AGES,chatAge,chatFiltersActive} from './chat-navigation';

const patch=(act,value)=>act('view.update',{patch:value});

export const CLEAR_CHAT_FILTERS=Object.freeze({navAge:'all',navShowAgentCreated:true,navHidePinned:false});

export function ChatAgeFilter({view,act,inputRef}){
 const age=chatAge(view),id=useId();
 // Preserve an existing/API year filter without silently widening it. Its
 // unticked current position retires on the first explicit six-stop choice.
 const legacy=age==='1y';
 return <div className="a-chat-age-filter"><label htmlFor={id}>Show last <strong>{age==='all'?'All':age}</strong></label><div className="a-chat-age-track"><input ref={inputRef} id={id} type="range" min="0" max="10" step={legacy?1:2} value={legacy?9:CHAT_AGES.indexOf(age)*2} aria-label="Show chats active within" aria-valuetext={age==='all'?'All activity dates':`Within the last ${({'24h':'24 hours','7d':'7 days','14d':'14 days','30d':'30 days','90d':'90 days','1y':'year'})[age]}`} data-action="view.update" onChange={e=>patch(act,{navAge:CHAT_AGES[Math.round(Number(e.target.value)/2)]})}/><div className="a-chat-age-stops" aria-hidden="true">{CHAT_AGES.map(value=><span key={value}/>)}</div></div></div>;
}

export function ChatFilterToggle({open,controlsId,view,onToggle,label='Recent chat filters',title=label,className='a-icon a-recent-filter-toggle',showLabel=false,buttonRef}){
 const active=chatFiltersActive(view);
 return <button ref={buttonRef} type="button" className={className} aria-label={active?`${label} (active)`:label} title={title} aria-expanded={open} aria-controls={controlsId} data-active={active?'true':'false'} onClick={onToggle}><Filter aria-hidden="true"/>{showLabel&&<span>Filters</span>}</button>;
}

export function ChatFilterTray({id,open,view,act,className='a-recent-filter-tray'}){
 const active=chatFiltersActive(view),sliderRef=useRef(null);
 const reset=()=>{patch(act,CLEAR_CHAT_FILTERS);sliderRef.current?.focus()};
 return <div id={id} className={className} hidden={!open}>
  <ChatAgeFilter view={{...view,navAge:chatAge(view)}} act={act} inputRef={sliderRef}/>
  <label className="a-recent-agent-filter"><input type="checkbox" checked={view?.navShowAgentCreated!==true} onChange={event=>patch(act,{navShowAgentCreated:!event.target.checked})}/>Hide agent-created chats</label>
  <label className="a-recent-agent-filter"><input type="checkbox" checked={view?.navHidePinned===true} onChange={event=>patch(act,{navHidePinned:event.target.checked})}/>Hide pinned chats</label>
  {active&&<div className="a-recent-filter-footer"><button type="button" className="a-link a-recent-filter-reset" data-action="view.update" onClick={reset}>Show all</button></div>}
 </div>;
}
