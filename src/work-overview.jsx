import React,{useRef,useState,useSyncExternalStore} from 'react';
import {ChatPlan} from './chat-plan';
import {sessionStatus} from './session-status';
import {FileText,FolderOpen,Globe,GitBranch,Activity,Paperclip,Folder} from 'lucide-react';
import {SavedArtifacts,chatArtifacts} from './canvas-library';
import {SubagentHistoryButton} from './subagent-history';
import {CanvasOverviewSection} from './canvas-overview-state';
import {ContextEntry} from './context-inspector';
import {normalizeAgentSummary,searchView,searchViewPatch} from './chat-navigation';
import {useShellContext} from './shell/runtime';

function sessionAgentSummary(state,session){
 if(session?.agentSummary)return normalizeAgentSummary(session.agentSummary);
 const id=session?.id;
 if(!id)return null;
 const catalogRow=[...(state.chatNavigation?.items||[]),...(state.recentNavigation?.items||[]),...(state.sidebarNavigation?.search?.items||[]),...(state.sidebarNavigation?.recent?.items||[])].find(row=>row?.id===id&&row.agentSummary);
 return catalogRow?normalizeAgentSummary(catalogRow.agentSummary):null;
}

function AgentFilterButton({agent,active,onSelect}){
 const label=agent.count&&agent.count>1?`${agent.label} (${agent.count})`:agent.label;
 return <button
  type="button"
  className="a-overview-agent-chip"
  data-action="view.update"
  data-agent-id={agent.id}
  disabled={!onSelect}
  aria-pressed={active||undefined}
  aria-label={active?`Clear ${agent.label} chat filter`:`Filter chats by ${agent.label}`}
  onClick={()=>onSelect(agent)}
 >{label}</button>;
}

const noSubscription=()=>()=>{},noSnapshot=()=>null;
// Chips filter All chats, so they read and write the same Chats instance view.
function useAgentChatFilter(sessionId,act){
 const shell=useShellContext(),chats=shell?.composition.instances.find(row=>row.package==='builtin.chats');
 const host=chats?shell.hostFor(chats):null;
 const snapshot=useSyncExternalStore(host?.subscribe||noSubscription,host?.getSnapshot||noSnapshot,host?.getSnapshot||noSnapshot);
 const [error,setError]=useState(''),visit=useRef(sessionId);visit.current=sessionId;
 const active=(searchView(snapshot).navAgentFilter||'').trim().toLowerCase();
 const isActive=agent=>Boolean(active&&(active===agent.label.toLowerCase()||active===agent.id.toLowerCase()));
 const select=host&&(async agent=>{
  const failed='The chat filter was not saved. Try again.';
  setError('');
  try{
   const patch=searchViewPatch(host.getSnapshot(),{navAgentFilter:isActive(agent)?'':agent.label});
   const receipt=await host.dispatch('view.update',{patch});
   if(receipt?.accepted===false){setError(receipt.error||failed);return}
   // Open All chats after the save, unless the reader already moved on.
   if(visit.current===sessionId)await act('view.update',{patch:{workSurface:'chats'}});
  }catch(error){setError(error.message||failed)}
 });
 return {isActive,select,error};
}

export function ChatOverview({state,act,changeDraft,onSectionChange=changeDraft,onFilter}){
 const session=state.sessions?.find(row=>row.id===state.selectedSessionId),outputs=chatArtifacts(state),draft=state.view?.canvasDraft||{};
 const sources=[...new Map((session?.messages||[]).flatMap(row=>row.attachments||[]).map(row=>[row.id||row.name,row])).values()];
 const workers=session?.workers||[],activeWorkers=workers.filter(row=>['queued','starting','working','running','stopping'].includes(row.status));
 const finished=workers.filter(row=>!activeWorkers.includes(row)),total=session?.workerSummary?.total??workers.length,finishedCount=session?.workerSummary?.finished??finished.length,recent=session?.workerSummary?.recentFinished??finished.slice(-5);
 const attention=workers.filter(row=>['error','failed','blocked','awaiting_human'].includes(row.status)).length;
 const workspace=state.workspaces?.find(row=>row.id===state.selectedWorkspaceId);
 const workspaceOpen=()=>act('view.update',{patch:{workSurface:'workspace',workWorkspaceId:workspace.id,workWorkspaceTab:'chats'}});
 const summary=sessionAgentSummary(state,session);
 const primary=summary?.primary||null;
 const participants=summary?.participants||[];
 const participantsKnown=summary?summary.participantsKnown:true;
 const defaultOnly=Boolean(summary&&!summary.nonDefault&&!participants.length&&participantsKnown&&!total);
 const hasAgents=Boolean(summary||total);
 const {isActive:isAgentActive,select:filterByAgent,error:filterError}=useAgentChatFilter(session?.id,act);
 const agentsSummary=attention
  ?`${attention} needs attention`
  :activeWorkers.length
   ?`${activeWorkers.length} working`
   :defaultOnly&&primary
    ?primary.label
    :primary
     ?(participants.length?`${primary.label} · +${participants.length}`:!participantsKnown?`${primary.label} · history unknown`:primary.label)
     :participants.length
      ?`${participants.length} ${participants.length===1?'agent':'agents'}`
      :!participantsKnown
       ?'Unknown'
       :`${finishedCount} finished`;
 const section={draft,onChange:onSectionChange};
 return <div className="a-chat-overview">
  <ChatPlan session={session} state={state} act={act} placement="overview" draft={draft} onSectionChange={onSectionChange}/>
  <ContextEntry session={session} act={act}/>
  <CanvasOverviewSection {...section} id="outputs" title="Outputs" icon={FileText} summary={`${outputs.length} saved`}>
   {outputs.length?<SavedArtifacts state={state} act={act} compact onFilter={onFilter}/>:<p>Files and visuals from this chat will appear here.</p>}
   <div className="a-overview-actions"><button className="a-link" type="button" onClick={()=>changeDraft({open:true,browser:false,library:true})}><FolderOpen/>Open file</button><button className="a-link" type="button" onClick={()=>changeDraft({browser:true,open:false,library:true})}><Globe/>Open website</button></div>
  </CanvasOverviewSection>
  {!!sources.length&&<CanvasOverviewSection {...section} id="sources" title="Sources" icon={Paperclip} summary={sources.length}><ul>{sources.map(row=><li key={row.id||row.name}>{row.name||'Attachment'}</li>)}</ul><small>Attachments in loaded messages.</small></CanvasOverviewSection>}
  {hasAgents&&<CanvasOverviewSection {...section} id="agents" title="Agents" icon={GitBranch} summary={agentsSummary} defaultOpen={!defaultOnly}>
   {defaultOnly&&primary
    ?<div className="a-overview-agents-compact" data-agents-compact="true">
     <span className="a-overview-agent-label">Primary agent</span>
     <AgentFilterButton agent={primary} active={isAgentActive(primary)} onSelect={filterByAgent}/>
    </div>
    :summary&&<dl className="a-overview-agents">
     {primary&&<div className="a-overview-agent-row"><dt>Primary agent</dt><dd><AgentFilterButton agent={primary} active={isAgentActive(primary)} onSelect={filterByAgent}/></dd></div>}
     {(participants.length>0||!participantsKnown)&&<div className="a-overview-agent-row"><dt>Participating agents</dt>
      {participants.length>0&&<dd className="a-overview-agent-list">{participants.map(agent=><AgentFilterButton key={agent.id} agent={agent} active={isAgentActive(agent)} onSelect={filterByAgent}/>)}</dd>}
      {!participantsKnown&&<dd className="a-overview-agent-unknown" data-participants-unknown="true">{participants.length?'Older history is unavailable; this list may be incomplete':'Unavailable for older chat'}</dd>}
     </div>}
    </dl>}
   {filterError&&<p role="alert">{filterError}</p>}
   {activeWorkers.length>0&&<ul>{activeWorkers.map(row=><li key={row.id}>{row.name||row.instruction||'Worker'} <small>{row.status}</small></li>)}</ul>}
   {attention>0&&<p role="status">An agent observation needs attention. Its outcome is retained below.</p>}
   {!!total&&<details className="a-overview-history"><summary>{finishedCount} finished observations</summary><ul>{recent.map(row=><li key={row.id}>{row.name||'Worker'} · {row.status}</li>)}</ul><SubagentHistoryButton state={state} session={session} act={act}/></details>}
  </CanvasOverviewSection>}
  {workspace&&<CanvasOverviewSection {...section} id="workspace" title="Workspace" icon={Folder} summary={workspace.name}>
   <div className="a-overview-actions"><button className="a-link" type="button" onClick={workspaceOpen}>View workspace chats</button><button className="a-link" type="button" data-action="view.update" onClick={()=>act('view.update',{patch:{panel:'coordination'}})}>Chat coordination review</button></div>
  </CanvasOverviewSection>}
  <CanvasOverviewSection {...section} id="activity" title="Activity" icon={Activity} summary={sessionStatus(session).label}><button className="a-link" type="button" onClick={()=>act('view.update',{patch:{panel:'session-details'}})}>Chat info</button></CanvasOverviewSection>
 </div>;
}
