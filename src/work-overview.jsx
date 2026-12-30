import React from 'react';
import {ChatPlan} from './chat-plan';
import {FileText,FolderOpen,Globe,GitBranch,Paperclip} from 'lucide-react';
import {SavedArtifacts,chatArtifacts} from './canvas-library';
import {SubagentHistoryButton} from './subagent-history';
import {CanvasOverviewSection} from './canvas-overview-state';
import {ContextEntry} from './context-inspector';

function agentLabel(value){
 return typeof value==='string'?value.trim():'';
}

function participatingAgents(summary){
 const seen=new Set();
 const primary=agentLabel(summary?.primary);
 if(primary)seen.add(primary.toLowerCase());
 const list=[];
 for(const raw of Array.isArray(summary?.participating)?summary.participating:[]){
  const name=agentLabel(raw);
  const key=name.toLowerCase();
  if(!name||seen.has(key))continue;
  seen.add(key);
  list.push(name);
 }
 return list;
}

export function ChatOverview({state,act,changeDraft,onSectionChange=changeDraft,onFilter}){
 const session=state.sessions?.find(row=>row.id===state.selectedSessionId),outputs=chatArtifacts(state),draft=state.view?.canvasDraft||{};
 const sources=[...new Map((session?.messages||[]).flatMap(row=>row.attachments||[]).map(row=>[row.id||row.name,row])).values()];
 const workers=session?.workers||[],activeWorkers=workers.filter(row=>['queued','starting','working','running','stopping'].includes(row.status));
 const finished=workers.filter(row=>!activeWorkers.includes(row)),total=session?.workerSummary?.total??workers.length,finishedCount=session?.workerSummary?.finished??finished.length,recent=session?.workerSummary?.recentFinished??finished.slice(-5);
 const attention=workers.filter(row=>['error','failed','blocked','awaiting_human'].includes(row.status)).length;
 const primaryAgent=agentLabel(session?.agentSummary?.primary);
 const participants=participatingAgents(session?.agentSummary);
 const hasAgents=Boolean(primaryAgent||participants.length||total);
 const agentsSummary=attention?`${attention} needs attention`:activeWorkers.length?`${activeWorkers.length} working`:primaryAgent?(participants.length?`${primaryAgent} +${participants.length}`:primaryAgent):total?`${finishedCount} finished`:`${participants.length} ${participants.length===1?'agent':'agents'}`;
 const section={draft,onChange:onSectionChange};
 return <div className="a-chat-overview">
  <ChatPlan session={session} state={state} act={act} placement="overview" draft={draft} onSectionChange={onSectionChange}/>
  <ContextEntry session={session} act={act}/>
  <CanvasOverviewSection {...section} id="outputs" title="Outputs" icon={FileText} summary={`${outputs.length} saved`}>
   {outputs.length?<SavedArtifacts state={state} act={act} compact onFilter={onFilter}/>:<p>Files and visuals from this chat will appear here.</p>}
   <div className="a-overview-actions"><button className="a-link" type="button" onClick={()=>changeDraft({open:true,browser:false,library:true})}><FolderOpen/>Open file</button><button className="a-link" type="button" onClick={()=>changeDraft({browser:true,open:false,library:true})}><Globe/>Open website</button></div>
  </CanvasOverviewSection>
  {!!sources.length&&<CanvasOverviewSection {...section} id="sources" title="Sources" icon={Paperclip} summary={sources.length}><ul>{sources.map(row=><li key={row.id||row.name}>{row.name||'Attachment'}</li>)}</ul><small>Attachments in loaded messages.</small></CanvasOverviewSection>}
  {hasAgents&&<CanvasOverviewSection {...section} id="agents" title="Agents" icon={GitBranch} summary={agentsSummary}>
   {(primaryAgent||participants.length>0)&&<dl className="a-overview-agents">
    {primaryAgent&&<div className="a-overview-agent-row"><dt>Primary</dt><dd>{primaryAgent}</dd></div>}
    {participants.length>0&&<div className="a-overview-agent-row"><dt>Participating</dt><dd>{participants.join(', ')}</dd></div>}
   </dl>}
   {activeWorkers.length>0&&<ul>{activeWorkers.map(row=><li key={row.id}>{row.name||row.instruction||'Worker'} <small>{row.status}</small></li>)}</ul>}
   {attention>0&&<p role="status">An agent observation needs attention. Its outcome is retained below.</p>}
   {!!total&&<details className="a-overview-history"><summary>{finishedCount} finished observations</summary><ul>{recent.map(row=><li key={row.id}>{row.name||'Worker'} · {row.status}</li>)}</ul><SubagentHistoryButton state={state} session={session} act={act}/></details>}
  </CanvasOverviewSection>}
 </div>;
}
