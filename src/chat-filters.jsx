import React,{useId,useRef} from 'react';
import {Filter} from 'lucide-react';
import {CHAT_AGES,chatAge,chatFiltersActive,workspaceFiltersActive} from './chat-navigation';

const patch=(act,value)=>act('view.update',{patch:value});

export const CLEAR_CHAT_FILTERS=Object.freeze({navAge:'all',navShowAgentCreated:true,navHidePinned:false});
export const CLEAR_WORKSPACE_FILTERS=Object.freeze({navAge:'all',navShowAgentCreated:true});

export function ChatAgeFilter({view,act,inputRef}){
 const age=chatAge(view),id=useId();
 // Preserve an existing/API year filter without silently widening it. Its
 // unticked current position retires on the first explicit six-stop choice.
 const legacy=age==='1y';
 return <div className="a-chat-age-filter"><label htmlFor={id}>Show last <strong>{age==='all'?'All':age}</strong></label><div className="a-chat-age-track"><input ref={inputRef} id={id} type="range" min="0" max="10" step={legacy?1:2} value={legacy?9:CHAT_AGES.indexOf(age)*2} aria-label="Show chats active within" aria-valuetext={age==='all'?'All activity dates':`Within the last ${({'24h':'24 hours','7d':'7 days','14d':'14 days','30d':'30 days','90d':'90 days','1y':'year'})[age]}`} data-action="view.update" onChange={e=>patch(act,{navAge:CHAT_AGES[Math.round(Number(e.target.value)/2)]})}/><div className="a-chat-age-stops" aria-hidden="true">{CHAT_AGES.map(value=><span key={value}/>)}</div></div></div>;
}

export function ChatFilterToggle({open,controlsId,view,onToggle,label='Recent chat filters',title=label,className='a-icon a-recent-filter-toggle',showLabel=false,showHidePinned=true,isLocal=false,buttonRef}){
 const active=showHidePinned?chatFiltersActive(view):workspaceFiltersActive(view);
 const tags=[...(isLocal?['this view only']:[]),...(active?['active']:[])];
 const ariaLabel=tags.length?`${label} (${tags.join(', ')})`:label;
 return <button ref={buttonRef} type="button" className={className} aria-label={ariaLabel} title={title} aria-expanded={open} aria-controls={controlsId} data-active={active?'true':'false'} data-local={isLocal?'true':'false'} onClick={onToggle}><Filter aria-hidden="true"/>{showLabel&&<span>Filters</span>}{showLabel&&isLocal&&<span className="a-filter-scope-pill">Local</span>}</button>;
}

export function ChatFilterTray({id,open,view,act,className='a-recent-filter-tray',showHidePinned=true,localScope=null,agents=[]}){
 const active=showHidePinned?chatFiltersActive(view):workspaceFiltersActive(view),sliderRef=useRef(null),agentId=useId();
 const clearValues=showHidePinned?CLEAR_CHAT_FILTERS:CLEAR_WORKSPACE_FILTERS;
 const reset=()=>{patch(act,{...clearValues,...(view?.navAgentFilter?{navAgentFilter:''}:{})});sliderRef.current?.focus()};
 const useGlobal=()=>{localScope?.onUseGlobal?.();sliderRef.current?.focus()};
 const selectedAgent=view?.navAgentFilter||'';
 const agentOptions=selectedAgent&&!agents.some(item=>item.id===selectedAgent)?[{id:selectedAgent,label:selectedAgent},...agents]:agents;
 return <div id={id} className={className} hidden={!open}>
  <ChatAgeFilter view={{...view,navAge:chatAge(view)}} act={act} inputRef={sliderRef}/>
  <label className="a-recent-agent-filter"><input type="checkbox" checked={view?.navShowAgentCreated!==true} onChange={event=>patch(act,{navShowAgentCreated:!event.target.checked})}/>Hide agent-created chats</label>
  {showHidePinned&&<label className="a-recent-agent-filter"><input type="checkbox" checked={view?.navHidePinned===true} onChange={event=>patch(act,{navHidePinned:event.target.checked})}/>Hide pinned chats</label>}
  {(agentOptions.length>0||selectedAgent)&&<label className="a-recent-agent-select" htmlFor={agentId}><span>Agent</span><select id={agentId} aria-label="Filter recent chats by agent" value={selectedAgent} data-action="view.update" onChange={event=>patch(act,{navAgentFilter:event.target.value})}><option value="">All agents</option>{agentOptions.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}</select></label>}
  {localScope&&<label className="a-recent-agent-filter a-filter-scope-toggle"><input type="checkbox" checked={!!localScope.active} onChange={event=>localScope.onToggle(event.target.checked)}/>{localScope.label||'Only this view'}</label>}
  {(active||localScope?.active)&&<div className="a-recent-filter-footer">{localScope?.active&&<button type="button" className="a-link a-recent-filter-reset" data-action="view.update" onClick={useGlobal}>Use global</button>}{active&&<button type="button" className="a-link a-recent-filter-reset" data-action="view.update" onClick={reset}>Show all</button>}</div>}
 </div>;
}
