import React, { useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
 AlertCircle,
 Bug,
 Check,
 ChevronRight,
 Copy,
 FileText,
 Folder,
 Gauge,
 Globe,
 Info,
 Layers,
 Link2,
 MoreHorizontal,
 Paperclip,
 Pencil,
 Pin,
 Plus,
 Settings,
 Share2,
 Shield,
 Trash2,
 X,
} from 'lucide-react';
import { ChatPlan } from './chat-plan';
import { isExternalOnlyConversation } from './external-participants';
import { ParticipantAddPanel, useConversationParticipants } from './conversation-participants.jsx';
import { sessionStatus } from './session-status';
import { activityFor, sessionIdentity } from './navigation-presentation';
import { SavedArtifacts, chatArtifacts } from './canvas-library';
import { OutputSettings } from './outputs';
import { PublishingSettings } from './publishing';
import { PermissionHistory, approvalGroups } from './approval-card';
import { SubagentHistoryButton } from './subagent-history';
import { openContextInspector } from './context-inspector';
import { SessionLink } from './session-link.jsx';
import { buildSessionUri } from './session-link.js';
import { resolveSessionAgentSummary, sessionAgentParticipants } from './chat-search.js';
import { useDeveloperMode } from './developer-mode.jsx';
import { useComposerPopover } from './composer-popover';
import { useOutsideDismiss } from './use-outside-dismiss';
import { focusFirstCanvasPopoverItem, handleCanvasMenuKeyDown } from './canvas-popover-focus.js';
import { ArchiveButton } from './archive-feedback.jsx';
import { isTopLevelChat, searchView, searchViewPatch } from './chat-navigation';
import { WorkNavigationContext } from './work-navigation';
import { writeClipboardText } from './clipboard-copy';
import { useShellContext } from './shell/runtime';
import { metricsVisible } from './execution-observability.js';
import { overviewSectionOpen, overviewSectionPatch } from './canvas-overview-state';

const noSubscription = () => () => {}, noSnapshot = () => null;

// Participant rows filter All chats, reading and writing the Chats instance view
// when mounted inside ShellContext (with a fallback for standalone tests).
function useAgentChatFilter(sessionId, state, act) {
 const shell = useShellContext();
 const chats = shell?.composition?.instances?.find(row => row.package === 'builtin.chats');
 const host = chats ? shell.hostFor(chats) : null;
 const snapshot = useSyncExternalStore(
  host?.subscribe || noSubscription,
  host?.getSnapshot || noSnapshot,
  host?.getSnapshot || noSnapshot,
 );
 const [error, setError] = useState('');
 const visit = useRef(sessionId);
 visit.current = sessionId;
 useEffect(() => { setError(''); }, [sessionId]);
 const active = host ? (searchView(snapshot).navAgentFilter || '').trim().toLowerCase() : '';
 const isActive = agent => Boolean(
  active && (active === (agent.name || '').toLowerCase() || active === (agent.id || '').toLowerCase()),
 );
 const select = async agent => {
  if (!agent?.id && !agent?.name) return;
  if (!host) {
   const value = agent.id || agent.name;
   act('view.update', {
    patch: {
     workSurface: 'chats',
     navAgentFilter: value,
     navRecentView: { ...(state?.view?.navRecentView || {}), navAgentFilter: value },
    },
   });
   return;
  }
  const failed = 'The chat filter was not saved. Try again.';
  setError('');
  try {
   const nextValue = isActive(agent) ? '' : (agent.name || agent.id);
   const patch = searchViewPatch(host.getSnapshot(), { navAgentFilter: nextValue });
   const receipt = await host.dispatch('view.update', { patch });
   if (receipt?.accepted === false) {
    setError(receipt.error || failed);
    return;
   }
   // Open All chats after the save, unless the reader already moved on.
   if (visit.current === sessionId) await act('view.update', { patch: { workSurface: 'chats' } });
  } catch (err) {
   setError(err?.message || failed);
  }
 };
 return { isActive, select, error };
}

function formatCompactTokens(value) {
 if (!Number.isFinite(value) || value < 0) return '';
 if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
 if (value >= 1_000) return `${Math.round(value / 1_000)}k`;
 return String(Math.round(value));
}

function contextSummaryFor(session) {
 const metrics = session?.contextSummary || session?.lastContext || session?.execution?.lastContext || null;
 const used = metrics?.inputTokens ?? metrics?.grossInputTokens ?? metrics?.usedTokens ?? null;
 const limit = metrics?.modelWindow ?? metrics?.windowTokens ?? metrics?.limitTokens ?? null;
 if (Number.isFinite(used) && Number.isFinite(limit) && limit > 0) {
  const pct = Math.min(100, Math.max(0, Math.round((used / limit) * 100)));
  return {
   pct,
   text: `${pct}% \u00b7 ${formatCompactTokens(used)} / ${formatCompactTokens(limit)} tokens`,
  };
 }
 return { pct: null, text: 'Last observed request \u00b7 usage & contents' };
}

function usageSummaryFor(session) {
 const agg = session?.execution?.aggregateUsage || session?.usageSummary || null;
 const calls = agg?.calls ?? agg?.modelCalls ?? null;
 const cost = agg?.costUsd?.value ?? agg?.costUsd ?? null;
 const parts = [];
 if (Number.isFinite(calls) && calls > 0) parts.push(`${calls} ${calls === 1 ? 'call' : 'calls'}`);
 if (Number.isFinite(cost) && cost > 0) parts.push(`$${cost.toFixed(2)} est.`);
 return parts.length ? parts.join(' \u00b7 ') : 'Cumulative calls, tokens, budget & quota';
}

function statusDotTone(session, state) {
 const activity = session ? activityFor(session, state) : { kind: 'idle' };
 if (activity.kind === 'working') return 'accent';
 if (activity.kind === 'attention') return 'danger';
 if (activity.kind === 'unread') return 'green';
 if (['working', 'running', 'starting'].includes(session?.status)) return 'accent';
 if (['error', 'failed', 'interrupted'].includes(session?.status)) return 'danger';
 if (session?.status === 'idle' || session?.status === 'completed' || session?.status === 'ready') return 'green';
 return 'muted';
}

function selectText(element) {
 if (!element || typeof window === 'undefined' || typeof document === 'undefined') return;
 try {
  const selection = window.getSelection?.();
  if (!selection) return;
  const range = document.createRange();
  range.selectNodeContents(element);
  selection.removeAllRanges();
  selection.addRange(range);
 } catch {
  // Ignore environments without DOM selection support.
 }
}

function DeveloperCopyRow({ label, value }) {
 const [copied, setCopied] = useState(false);
 const timer = useRef(null);
 useEffect(() => () => clearTimeout(timer.current), []);
 if (!value) return null;
 const copy = async () => {
  clearTimeout(timer.current);
  try {
   await writeClipboardText(value);
   setCopied(true);
   timer.current = setTimeout(() => setCopied(false), 1600);
  } catch {
   setCopied(false);
  }
 };
 return (
  <div className="a-ov-dev-row">
   <span className="a-ov-dev-label">{label}</span>
   <div className="a-ov-dev-val-wrap">
    <code
     className="a-ov-dev-code"
     tabIndex={0}
     title={value}
     onClick={event => selectText(event.currentTarget)}
     onFocus={event => selectText(event.currentTarget)}
    >
     {value}
    </code>
    <button
     type="button"
     className="a-icon a-ov-dev-copy"
     aria-label={`Copy ${label.toLowerCase()}`}
     title={`Copy ${label.toLowerCase()}`}
     onClick={copy}
    >
     {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
    </button>
   </div>
  </div>
 );
}

function OverviewChatActions({ session, state, act }) {
 const nav = useContext(WorkNavigationContext);
 const [open, setOpen] = useState(false);
 const [notice, setNotice] = useState('');
 const wrap = useRef(null);
 const { style: popoverStyle, panelRef, renderPopover, ready: popoverReady } = useComposerPopover(open, wrap, { preferBelow: true });
 const close = (restore = false) => {
  if (restore) wrap.current?.querySelector('button')?.focus({ preventScroll: true });
  setOpen(false);
 };
 useOutsideDismiss(open, wrap, reason => close(reason !== 'outside'), panelRef);
 useEffect(() => { if (popoverReady) focusFirstCanvasPopoverItem(panelRef.current); }, [popoverReady]);
 useEffect(() => { setOpen(false); setNotice(''); }, [session?.id]);

 if (!session) return null;
 const pinned = (state.pinnedSessionIds || []).includes(session.id);
 const archived = Object.hasOwn(state.conversationOrganization?.archived || {}, session.id);
 const openPanel = panel => {
  setOpen(false);
  act('view.update', { patch: { panel } });
 };
 const copyValue = async (text, label) => {
  close(true);
  setNotice('');
  try {
   await writeClipboardText(text);
   setNotice(`${label} copied.`);
  } catch {
   setNotice(`Could not copy ${label.toLowerCase()}.`);
  }
 };
 const uri = buildSessionUri(session, state);
 const rawId = sessionIdentity(session);
 const workingDir = session.workingDirectory || session.executionDirectory || '';
 const copyDirPath = workingDir || session.workspace || '';
 const copyDirLabel = workingDir ? 'Working directory' : 'Workspace path';
 const copyDirButtonLabel = workingDir ? 'Copy working directory' : 'Copy workspace path';

 return (
  <div className="a-ov-chat-actions" ref={wrap}>
   <button
    type="button"
    className="a-icon a-ov-more-btn"
    aria-label="Chat actions"
    title="Chat actions"
    aria-haspopup="menu"
    aria-expanded={open}
    onClick={() => setOpen(v => !v)}
   >
    <MoreHorizontal aria-hidden="true" />
   </button>
   {open && renderPopover(
    <div
     ref={panelRef}
     className="a-canvas-popover a-ov-actions-popover"
     style={popoverStyle}
     role="menu"
     aria-label="Chat actions"
     onKeyDown={event => handleCanvasMenuKeyDown(event, panelRef.current, close)}
    >
     <button type="button" className="a-canvas-popover-row" role="menuitem" onClick={() => openPanel('chat-rename')}>
      <Pencil aria-hidden="true" /><span className="a-canvas-popover-row-main"><strong>Rename</strong></span>
     </button>
     <button
      type="button"
      className="a-canvas-popover-row"
      role="menuitem"
      data-action="session.pin"
      onClick={() => { close(true); act('session.pin', { id: session.id, pinned: !pinned }); }}
     >
      <Pin aria-hidden="true" /><span className="a-canvas-popover-row-main"><strong>{pinned ? 'Unpin' : 'Pin'}</strong></span>
     </button>
     {!session.externalAgent && (
      <button type="button" className="a-canvas-popover-row" role="menuitem" onClick={() => openPanel('chat-share')}>
       <Share2 aria-hidden="true" /><span className="a-canvas-popover-row-main"><strong>Share or save</strong></span>
      </button>
     )}
     <button type="button" className="a-canvas-popover-row" role="menuitem" onClick={() => openPanel('session-details')}>
      <Info aria-hidden="true" /><span className="a-canvas-popover-row-main"><strong>Chat info</strong></span>
     </button>
     {isExternalOnlyConversation(session) && (
      <button type="button" className="a-canvas-popover-row" role="menuitem" onClick={() => openPanel('chat-write-files')}>
       <Settings aria-hidden="true" /><span className="a-canvas-popover-row-main"><strong>Access &amp; approvals</strong></span>
      </button>
     )}
     <button type="button" className="a-canvas-popover-row" role="menuitem" onClick={() => openPanel('chat-help')}>
      <Bug aria-hidden="true" /><span className="a-canvas-popover-row-main"><strong>Help &amp; diagnostics</strong></span>
     </button>
     {!isExternalOnlyConversation(session) && (
      <button type="button" className="a-canvas-popover-row" role="menuitem" onClick={() => openPanel('chat-advanced')}>
       <Settings aria-hidden="true" /><span className="a-canvas-popover-row-main"><strong>Advanced</strong></span><ChevronRight aria-hidden="true" />
      </button>
     )}
     <div className="a-canvas-popover-hr" />
     <button type="button" className="a-canvas-popover-row" role="menuitem" onClick={() => copyValue(uri, 'Session link')}>
      <Link2 aria-hidden="true" /><span className="a-canvas-popover-row-main"><strong>Copy link</strong></span>
     </button>
     <button type="button" className="a-canvas-popover-row" role="menuitem" onClick={() => copyValue(rawId, 'Session ID')}>
      <Copy aria-hidden="true" /><span className="a-canvas-popover-row-main"><strong>Copy session ID</strong></span>
     </button>
     {copyDirPath && (
      <button type="button" className="a-canvas-popover-row" role="menuitem" onClick={() => copyValue(copyDirPath, copyDirLabel)}>
       <Folder aria-hidden="true" /><span className="a-canvas-popover-row-main"><strong>{copyDirButtonLabel}</strong></span>
      </button>
     )}
     <div className="a-canvas-popover-hr" />
     <div className="a-ov-popover-archive" onClick={() => close(true)}>
      <ArchiveButton chat={session} archived={archived} />
     </div>
     {isTopLevelChat(session) && (
      <button
       type="button"
       className="a-canvas-popover-row a-danger"
       role="menuitem"
       onClick={() => {
        setOpen(false);
        if (nav?.deleteChat) nav.deleteChat({ id: session.id, title: session.title, managed: session.location?.kind === 'managed' });
        else act('view.update', { patch: { panel: 'delete-session' } });
       }}
      >
       <Trash2 aria-hidden="true" /><span className="a-canvas-popover-row-main"><strong>Delete</strong></span>
      </button>
     )}
    </div>,
   )}
   {notice && <span className="a-sr-only" role="status" aria-live="polite">{notice}</span>}
  </div>
 );
}

function DeveloperOverviewSection({ session, act, visible = true }) {
 const [report, setReport] = useState(null);
 const identity = session ? sessionIdentity(session) : '';
 useEffect(() => { setReport(null); }, [session?.id]);
 useEffect(() => {
  if (!visible || !session?.id || !act) return;
  let alive = true;
  Promise.resolve(act('session.inspect', { id: session.id }, { feedback: false }))
   .then(res => { if (alive && res?.accepted !== false && res?.result) setReport(res.result); })
   .catch(() => {});
  return () => { alive = false; };
 }, [visible, session?.id, act]);
 if (!session) return null;
 const appRecordId = identity && identity !== session.id ? session.id : '';
 const historyDir = report?.historyDirectory || '';
 const execDir = report?.executionDirectory || session.workingDirectory || session.executionDirectory || session.workspace || '';
 const bundle = session.bundle || '';
 if (!appRecordId && !historyDir && !execDir && !bundle) return null;
 return (
  <section className="a-ov-section" data-overview-section="developer" aria-label="Developer details">
   <div className="a-ov-head">
    <h3 className="a-ov-title">Developer</h3>
    <span className="a-ov-meta">Dev Mode On</span>
   </div>
   <div className="a-ov-dev-list">
    <DeveloperCopyRow label="App record ID" value={appRecordId} />
    <DeveloperCopyRow label="History folder" value={historyDir} />
    <DeveloperCopyRow label="Execution folder" value={execDir} />
    <DeveloperCopyRow label="Bundle" value={bundle} />
   </div>
  </section>
 );
}

function OverviewDisclosure({ id, title, draft, defaultOpen = false, onSectionChange, lazy = false, children }) {
 const open = overviewSectionOpen(draft, id, defaultOpen);
 const [expanded, setExpanded] = useState(open);
 const body = useRef(null);
 const heading = useRef(null);
 useEffect(() => { setExpanded(open); }, [open]);
 const mounted = !lazy || open || expanded;
 return (
  <details
   className="a-ov-disclosure"
   data-overview-section={id}
   open={open}
   onToggle={event => {
    if (event.target !== event.currentTarget) return;
    const next = event.currentTarget.open;
    setExpanded(next);
    if (!next && body.current?.contains(document.activeElement)) heading.current?.focus({ preventScroll: true });
    if (next !== open) onSectionChange?.(overviewSectionPatch(draft, id, next));
   }}
  >
   <summary ref={heading}>
    <span>{title}</span>
    <ChevronRight className="a-overview-chevron" aria-hidden="true" />
   </summary>
   <div ref={body} className="a-ov-disclosure-body">
    {mounted && children}
   </div>
  </details>
 );
}

function mergeOverviewParticipants(participants, roster, hasNative) {
 const externalById = new Map();
 let nativeRow = null;
 for (const row of roster || []) {
  if (!row?.id) continue;
  if (row.kind === 'native-amplifier') nativeRow = row;
  else externalById.set(row.id.toLowerCase(), row);
 }
 const matchedIds = new Set();
 let nativeAssigned = false;
 const merged = (participants || []).map(participant => {
  if (participant.kind === 'human') return { ...participant, removeId: null, removeLabel: '' };
  const extMatch = participant.id ? externalById.get(participant.id.toLowerCase()) : null;
  if (extMatch) {
   matchedIds.add(extMatch.id.toLowerCase());
   return { ...participant, removeId: extMatch.id, removeLabel: extMatch.label || participant.name || extMatch.id };
  }
  if (hasNative && nativeRow && !nativeAssigned) {
   nativeAssigned = true;
   matchedIds.add('local');
   return { ...participant, removeId: 'local', removeLabel: participant.name || nativeRow.label || 'Amplifier' };
  }
  return { ...participant, removeId: null, removeLabel: '' };
 });
 for (const row of roster || []) {
  if (!row?.id) continue;
  const key = row.kind === 'native-amplifier' ? 'local' : row.id.toLowerCase();
  if (matchedIds.has(key)) continue;
  const isNative = row.kind === 'native-amplifier';
  const name = row.label || (isNative ? 'Amplifier' : row.id);
  merged.push({
   id: row.id,
   name,
   initial: (name.trim()[0] || 'A').toUpperCase(),
   kind: 'agent',
   meta: isNative ? 'Amplifier' : 'External agent',
   subagents: [],
   removeId: row.id,
   removeLabel: name,
  });
 }
 return merged;
}

export function ChatOverview({ state, act, dispatch = act, changeDraft, onSectionChange = changeDraft, onFilter, onOpenUsage, visible = true }) {
 const session = state.sessions?.find(row => row.id === state.selectedSessionId);
 const outputs = chatArtifacts(state);
 const draft = state.view?.canvasDraft || {};
 const workspace = state.workspaces?.find(row => row.id === state.selectedWorkspaceId);
 const devMode = useDeveloperMode();
 const presentation = useShellContext()?.composition?.presentation || {};
 const showUsage = metricsVisible(presentation, 'conversation') || Boolean(session?.execution?.aggregateUsage || session?.usageSummary);
 const permissionsHistory = approvalGroups(session).history;
 const showPermissions = permissionsHistory.length > 0 || draft.delivery === 'permissions';
 const permissionsOpen = overviewSectionOpen(draft, 'permissions', draft.delivery === 'permissions');
 const workers = session?.workers || [];
 const activeWorkers = workers.filter(row => ['queued', 'starting', 'working', 'running', 'stopping'].includes(row.status));
 const attentionWorkers = workers.filter(row => ['error', 'failed', 'blocked', 'awaiting_human'].includes(row.status));
 const finishedWorkers = workers.filter(row => !activeWorkers.includes(row));
 const finishedWorkerCount = session?.workerSummary?.finished ?? finishedWorkers.length;
 const recentFinishedWorkers = session?.workerSummary?.recentFinished ?? finishedWorkers.slice(-5);

 const sources = [
  ...new Map((session?.messages || []).flatMap(row => row.attachments || []).map(row => [row.id || row.name, row])).values(),
 ];

 const [addParticipantOpen, setAddParticipantOpen] = useState(false);
 useEffect(() => { setAddParticipantOpen(false); }, [session?.id]);
 const pm = useConversationParticipants({ session, state, act: dispatch, active: addParticipantOpen });

 const rawAgentSummary = resolveSessionAgentSummary(session, state);
 const { known: participantsKnown, participants } = sessionAgentParticipants(session, state);
 const displayParticipants = participantsKnown && participants.length > 0
  ? mergeOverviewParticipants(participants, pm.roster, pm.hasNative)
  : participants;
 const historyIncomplete = Boolean(rawAgentSummary && rawAgentSummary.coverage !== 'unknown' && rawAgentSummary.participantsKnown === false);
 const nonPrimaryParticipantCount = displayParticipants.filter(p => p.kind !== 'human' && (p.role || '').toLowerCase() !== 'primary').length;
 const { isActive: isAgentActive, select: filterByAgent, error: filterError } = useAgentChatFilter(session?.id, state, act);
 const hasActivePlan = Boolean(
  session?.execution?.plan && !session.execution.plan.unavailable && Array.isArray(session.execution.plan.items) && session.execution.plan.items.length > 0,
 );
 const ctx = contextSummaryFor(session);
 const statusInfo = sessionStatus(session);
 const dotTone = statusDotTone(session, state);
 const pinned = Boolean(session && (state?.pinnedSessionIds || []).includes(session.id));
 const externalOnly = isExternalOnlyConversation(session);
 const hasFailure = Boolean(session && (session.failure || session.error || session.moduleFailures?.length > 0));
 const canRemoveParticipants = pm.editable && pm.roster.length > 1;
 const openPanel = panel => act('view.update', { patch: { panel } });

 const workspaceOpen = () => {
  if (!workspace) return;
  act('view.update', { patch: { workSurface: 'workspace', workWorkspaceId: workspace.id, workWorkspaceTab: 'chats' } });
 };

 return (
  <div className="a-chat-overview a-overview-hairline">
   {/* 1. Conversation header section */}
   <section className="a-ov-section" data-overview-section="header" aria-label="Conversation">
    <div className="a-ov-meta-top">
     <span className="a-ov-status-inline">
      <span className={`a-ov-dot is-${dotTone}`} aria-hidden="true" />
      <span>{statusInfo.label}</span>
     </span>
     <div className="a-ov-meta-actions">
      {workspace && (
       <button
        type="button"
        className="a-ov-workspace-btn"
        title={`Open workspace: ${workspace.name}`}
        onClick={workspaceOpen}
       >
        <Folder aria-hidden="true" />
        <span>{workspace.name}</span>
       </button>
      )}
      <OverviewChatActions session={session} state={state} act={act} />
     </div>
    </div>
    {session && <SessionLink session={session} state={state} label="Session link" compact />}
    {session && (
     <div className="a-ov-quick-actions" role="group" aria-label="Quick chat actions">
      <button
       type="button"
       className="a-ov-quick-btn"
       data-overview-action="rename"
       onClick={() => openPanel('chat-rename')}
      >
       <Pencil aria-hidden="true" /><span>Rename</span>
      </button>
      <button
       type="button"
       className="a-ov-quick-btn"
       data-overview-action="pin"
       aria-pressed={pinned}
       onClick={() => act('session.pin', { id: session.id, pinned: !pinned })}
      >
       <Pin aria-hidden="true" /><span>{pinned ? 'Unpin' : 'Pin'}</span>
      </button>
      {!session.externalAgent && (
       <button
        type="button"
        className="a-ov-quick-btn"
        data-overview-action="share"
        onClick={() => openPanel('chat-share')}
       >
        <Share2 aria-hidden="true" /><span>Share</span>
       </button>
      )}
      <button
       type="button"
       className="a-ov-quick-btn"
       data-overview-action="info"
       onClick={() => openPanel('session-details')}
      >
       <Info aria-hidden="true" /><span>Chat info</span>
      </button>
     </div>
    )}
    {hasFailure && (
     <button
      type="button"
      className="a-ov-row a-ov-error-banner"
      data-overview-action="error-details"
      onClick={() => openPanel(externalOnly ? 'session-details' : 'chat-error')}
     >
      <span className="a-ov-row-left">
       <AlertCircle aria-hidden="true" />
       <span className="a-ov-row-text">
        <span className="a-ov-row-title">Error details</span>
        <span className="a-ov-row-sub">Review recorded failure or recovery options</span>
       </span>
      </span>
      <span className="a-ov-row-right"><ChevronRight aria-hidden="true" /></span>
     </button>
    )}
   </section>

   {/* 2. Plan (only when active) */}
   {hasActivePlan && (
    <section className="a-ov-section" data-overview-section="plan" aria-label="Plan">
     <ChatPlan session={session} state={state} act={act} placement="overview" draft={draft} onSectionChange={onSectionChange} />
    </section>
   )}

   {/* 3. Participants (Constellation-aligned vertical list — honest omission when coverage === 'unknown', honest note when participantsKnown === false) */}
   {((participantsKnown && (displayParticipants.length > 0 || historyIncomplete)) || activeWorkers.length > 0 || attentionWorkers.length > 0) && (
    <section className="a-ov-section" data-overview-section="participants" aria-label="Participants">
     <div className="a-ov-head">
      <h3 className="a-ov-title">Participants</h3>
      <div className="a-ov-head-right">
       {participantsKnown && displayParticipants.length > 0 && (
        <span className="a-ov-meta">
         {displayParticipants.length === 1 ? '1 agent' : `${displayParticipants.length} in conversation`}
        </span>
       )}
       {pm.editable && (
        <button
         type="button"
         className="a-ov-add-btn"
         data-overview-action="participants-add-toggle"
         aria-expanded={addParticipantOpen}
         onClick={() => setAddParticipantOpen(v => !v)}
        >
         <Plus aria-hidden="true" />
         <span>{addParticipantOpen ? 'Done' : 'Add'}</span>
        </button>
       )}
      </div>
     </div>
     {participantsKnown && displayParticipants.length > 0 && (
      <div className="a-ov-list">
       {displayParticipants.map(participant => {
        const active = participant.kind !== 'human' && isAgentActive(participant);
        const removable = canRemoveParticipants && Boolean(participant.removeId);
        return (
         <React.Fragment key={participant.id}>
          {participant.kind === 'human' ? (
           <div className="a-ov-row is-static">
            <span className="a-ov-row-left">
             <span className="a-avatar-sq is-human" aria-hidden="true">{participant.initial}</span>
             <span className="a-ov-row-text"><span className="a-ov-row-title">{participant.name}</span></span>
            </span>
            {participant.meta && <span className="a-ov-row-right">{participant.meta}</span>}
           </div>
          ) : removable ? (
           <div className="a-ov-participant-row" data-participant-id={participant.removeId}>
            <button
             type="button"
             className="a-ov-row"
             data-action="view.update"
             data-participant-agent={participant.id}
             data-agent-id={participant.id}
             aria-pressed={active || undefined}
             aria-label={active ? `Clear ${participant.name} chat filter` : `Filter chats by ${participant.name}`}
             title={active ? `Clear ${participant.name} chat filter` : `Find chats with ${participant.name}`}
             onClick={() => filterByAgent(participant)}
            >
             <span className="a-ov-row-left">
              <span className="a-avatar-sq" aria-hidden="true">{participant.initial}</span>
              <span className="a-ov-row-text"><span className="a-ov-row-title">{participant.name}</span></span>
             </span>
             {participant.meta && <span className="a-ov-row-right">{participant.meta}</span>}
            </button>
            <button
             type="button"
             className="a-icon a-ov-participant-remove"
             data-action="conversation.participants.remove"
             aria-label={`Remove ${participant.removeLabel}`}
             title={`Remove ${participant.removeLabel}`}
             disabled={pm.controlsDisabled}
             onClick={() => pm.removeParticipant(participant.removeId, participant.removeLabel)}
            >
             <X aria-hidden="true" />
            </button>
           </div>
          ) : (
           <button
            type="button"
            className="a-ov-row"
            data-action="view.update"
            data-participant-agent={participant.id}
            data-agent-id={participant.id}
            aria-pressed={active || undefined}
            aria-label={active ? `Clear ${participant.name} chat filter` : `Filter chats by ${participant.name}`}
            title={active ? `Clear ${participant.name} chat filter` : `Find chats with ${participant.name}`}
            onClick={() => filterByAgent(participant)}
           >
            <span className="a-ov-row-left">
             <span className="a-avatar-sq" aria-hidden="true">{participant.initial}</span>
             <span className="a-ov-row-text"><span className="a-ov-row-title">{participant.name}</span></span>
            </span>
            {participant.meta && <span className="a-ov-row-right">{participant.meta}</span>}
           </button>
          )}
          {participant.subagents?.length > 0 && (
           <div className="a-ov-subagents">
            {participant.subagents.map(sub => {
             const subActive = isAgentActive(sub);
             return (
              <button
               key={sub.id}
               type="button"
               className="a-ov-row is-subagent"
               data-action="view.update"
               data-participant-agent={sub.id}
               data-agent-id={sub.id}
               aria-pressed={subActive || undefined}
               aria-label={subActive ? `Clear ${sub.name} chat filter` : `Filter chats by ${sub.name}`}
               title={subActive ? `Clear ${sub.name} chat filter` : `Find chats with ${sub.name}`}
               onClick={() => filterByAgent(sub)}
              >
               <span className="a-ov-row-left"><span className="a-ov-row-sub">{sub.name}</span></span>
               <span className="a-ov-row-right">&times;{sub.runs}</span>
              </button>
             );
            })}
           </div>
          )}
         </React.Fragment>
        );
       })}
      </div>
     )}
     {addParticipantOpen && pm.editable && (
      <div className="a-ov-participants-panel" data-overview-participants-panel>
       <ParticipantAddPanel pm={pm} showFeedback={false} />
      </div>
     )}
     {pm.notice && <p className="a-caption" role="status">{pm.notice}</p>}
     {pm.error && <p role="alert">{pm.error}</p>}
     {historyIncomplete && (
      <p className="a-ov-agent-unknown" data-participants-unknown="true">
       {nonPrimaryParticipantCount > 0
        ? 'Older history is unavailable; this list may be incomplete'
        : 'Unavailable for older chat'}
      </p>
     )}
     {filterError && <p role="alert">{filterError}</p>}
     {(activeWorkers.length > 0 || attentionWorkers.length > 0) && (
      <p className="a-ov-worker-indicator" role="status">
       <span className={`a-ov-dot is-${attentionWorkers.length > 0 ? 'danger' : 'accent'}`} aria-hidden="true" />
       <span>
        {attentionWorkers.length > 0 && activeWorkers.length > 0
         ? `${activeWorkers.length} working \u00b7 ${attentionWorkers.length} needs attention`
         : attentionWorkers.length > 0
          ? `${attentionWorkers.length} ${attentionWorkers.length === 1 ? 'worker needs' : 'workers need'} attention`
          : `${activeWorkers.length} ${activeWorkers.length === 1 ? 'worker' : 'workers'} actively running`}
       </span>
      </p>
     )}
    </section>
   )}

   {/* 4. Outputs (ONLY saved artifacts + attachments — NO Open file / Open website buttons!) */}
   <section className="a-ov-section" data-overview-section="outputs" aria-label="Outputs">
    <div className="a-ov-head">
     <h3 className="a-ov-title">Outputs</h3>
     <span className="a-ov-meta">{outputs.length ? `${outputs.length} saved` : 'None yet'}</span>
    </div>
    {outputs.length > 0 ? (
     <SavedArtifacts state={state} act={act} compact onFilter={onFilter} />
    ) : (
     <p className="a-ov-empty">Saved files and visuals from this chat appear here. Use <strong>+</strong> above to open a workspace file or website.</p>
    )}
    {sources.length > 0 && (
     <div className="a-ov-attachments" data-overview-section="sources">
      <div className="a-ov-subhead"><Paperclip aria-hidden="true" /><span>Attachments ({sources.length})</span></div>
      <ul className="a-ov-attachment-list">
       {sources.map(row => <li key={row.id || row.name}>{row.name || 'Attachment'}</li>)}
      </ul>
     </div>
    )}
    {session && (
     <>
      <OverviewDisclosure
       id="review"
       title="Outputs & review"
       draft={draft}
       defaultOpen={draft.delivery === 'outputs'}
       onSectionChange={onSectionChange}
       lazy
      >
       <OutputSettings session={session} state={state} act={act} />
      </OverviewDisclosure>
      <OverviewDisclosure
       id="publishing"
       title="Publishing"
       draft={draft}
       defaultOpen={draft.delivery === 'publishing'}
       onSectionChange={onSectionChange}
       lazy
      >
       <PublishingSettings session={session} state={state} act={dispatch} />
      </OverviewDisclosure>
     </>
    )}
   </section>

   {/* 5. Context (in the SAME vertical section list — NO footer!) */}
   {session && (
    <section className="a-ov-section" data-overview-section="context" aria-label="Context">
     <div className="a-ov-head">
      <h3 className="a-ov-title">Context</h3>
     </div>
     <button
      type="button"
      className="a-ov-row a-context-entry"
      onClick={() => openContextInspector(act, session)}
     >
      <span className="a-ov-row-left">
       <Layers aria-hidden="true" />
       <span className="a-ov-row-text">
        <span className="a-ov-row-title">Context inspector</span>
        <span className="a-ov-row-sub">{ctx.text}</span>
       </span>
      </span>
      <span className="a-ov-row-right">
       {ctx.pct !== null && (
        <span className="a-ov-meter" aria-hidden="true">
         <span className="a-ov-meter-fill" style={{ width: `${ctx.pct}%` }} />
        </span>
       )}
       <ChevronRight aria-hidden="true" />
      </span>
     </button>
    </section>
   )}

   {/* 6. Activity, Access & Settings */}
   {session && (
    <section className="a-ov-section" data-overview-section="activity" aria-label="Activity and settings">
     <div className="a-ov-head">
      <h3 className="a-ov-title">Activity &amp; Settings</h3>
     </div>
     <button
      type="button"
      className="a-ov-row"
      data-overview-action="access-approvals"
      onClick={() => openPanel('chat-write-files')}
     >
      <span className="a-ov-row-left">
       <Shield aria-hidden="true" />
       <span className="a-ov-row-text">
        <span className="a-ov-row-title">Access &amp; approvals</span>
        <span className="a-ov-row-sub">
         {session.fileAccessPending ? 'File access update pending' : 'Ask when needed or Full access'}
        </span>
       </span>
      </span>
      <span className="a-ov-row-right"><ChevronRight aria-hidden="true" /></span>
     </button>
     {!externalOnly && (
      <button
       type="button"
       className="a-ov-row"
       data-overview-action="chat-settings"
       onClick={() => openPanel('chat-advanced')}
      >
       <span className="a-ov-row-left">
        <Settings aria-hidden="true" />
        <span className="a-ov-row-text">
         <span className="a-ov-row-title">Chat settings</span>
         <span className="a-ov-row-sub">
          {session.bundle ? `${session.bundle} · Memory, model & tools` : 'Memory, model, tools & automation'}
         </span>
        </span>
       </span>
       <span className="a-ov-row-right"><ChevronRight aria-hidden="true" /></span>
      </button>
     )}
     {showUsage && (
      <button
       type="button"
       className="a-ov-row"
       data-action="canvas.usage"
       onClick={() => onOpenUsage ? onOpenUsage() : changeDraft?.({ library: false, usageView: true })}
      >
       <span className="a-ov-row-left">
        <Gauge aria-hidden="true" />
        <span className="a-ov-row-text">
         <span className="a-ov-row-title">Usage, budget &amp; quota</span>
         <span className="a-ov-row-sub">{usageSummaryFor(session)}</span>
        </span>
       </span>
       <span className="a-ov-row-right"><ChevronRight aria-hidden="true" /></span>
      </button>
     )}
     {workspace && (
      <button
       type="button"
       className="a-ov-row"
       data-action="view.update"
       onClick={() => act('view.update', { patch: { panel: 'coordination' } })}
      >
       <span className="a-ov-row-left">
        <Folder aria-hidden="true" />
        <span className="a-ov-row-text">
         <span className="a-ov-row-title">Chat coordination review</span>
         <span className="a-ov-row-sub">{workspace.name}</span>
        </span>
       </span>
       <span className="a-ov-row-right"><ChevronRight aria-hidden="true" /></span>
      </button>
     )}
     {finishedWorkerCount > 0 && (
      <details className="a-ov-disclosure a-overview-history">
       <summary>
        <span>{finishedWorkerCount} finished observations</span>
        <ChevronRight className="a-overview-chevron" aria-hidden="true" />
       </summary>
       <div className="a-ov-disclosure-body">
        <ul>
         {recentFinishedWorkers.map(row => (
          <li key={row.id}>{row.name || 'Worker'} &middot; {row.status}</li>
         ))}
        </ul>
        <SubagentHistoryButton state={state} session={session} act={act} />
       </div>
      </details>
     )}
     {showPermissions && (
      <details
       className="a-ov-disclosure"
       data-overview-section="permissions"
       open={permissionsOpen}
       onToggle={event => {
        if (event.target !== event.currentTarget) return;
        onSectionChange?.(overviewSectionPatch(draft, 'permissions', event.currentTarget.open));
       }}
      >
       <summary>
        <Shield aria-hidden="true" />
        <span className="a-ov-row-text">
         <span className="a-ov-row-title">Permissions history</span>
         <span className="a-ov-row-sub">
          {permissionsHistory.length} recorded {permissionsHistory.length === 1 ? 'decision' : 'decisions'}
         </span>
        </span>
        <ChevronRight className="a-overview-chevron" aria-hidden="true" />
       </summary>
       <div className="a-ov-disclosure-body">
        <PermissionHistory session={session} />
       </div>
      </details>
     )}
    </section>
   )}

   {/* 7. Developer (in the SAME vertical section list when Developer Mode is On — NO footer!) */}
   {devMode.enabled && session && <DeveloperOverviewSection session={session} act={act} visible={visible} />}
  </div>
 );
}
