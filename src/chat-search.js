// Pure state and presentation helpers for saved-chat search across chat titles
// and conversation message content via the shared `chats.search` contract.

export const CHAT_SEARCH_DEBOUNCE_MS = 180;
export const CHAT_SEARCH_DEFAULT_LIMIT = 20;
export const CHAT_SEARCH_SCOPES = ['workspace', 'all'];
export const CHAT_SEARCH_INDEX_POLL_MS = 750;
export const CHAT_SEARCH_INDEX_MAX_POLLS = 240;

export function normalizeChatSearchScope(scope, hasWorkspace) {
 if (scope === 'all') return 'all';
 if ((scope === 'workspace' || scope === 'current') && hasWorkspace) return 'workspace';
 return hasWorkspace ? 'workspace' : 'all';
}

export function buildChatSearchRequest({
 query = '',
 agent = '',
 scope = 'workspace',
 workspaceId = null,
 workspace = null,
 offset = 0,
 limit = CHAT_SEARCH_DEFAULT_LIMIT,
 includeArchived = false,
} = {}) {
 const text = typeof query === 'string' ? query.trim() : '';
 const agentValue = typeof agent === 'string' ? agent.trim() : '';
 const hasWorkspace = Boolean(workspaceId || workspace);
 const effectiveScope = normalizeChatSearchScope(scope, hasWorkspace);
 const normalizedOffset = Number.isInteger(offset) && offset >= 0 ? offset : 0;
 const normalizedLimit = Number.isInteger(limit) && limit >= 1 && limit <= 50 ? limit : CHAT_SEARCH_DEFAULT_LIMIT;
 const args = {
  scope: effectiveScope,
  offset: normalizedOffset,
  limit: normalizedLimit,
  includeArchived: Boolean(includeArchived),
  includeChildren: false,
 };
 if (text) args.query = text;
 if (agentValue) args.agent = agentValue;
 if (effectiveScope === 'workspace') {
  if (workspaceId) args.workspaceId = workspaceId;
  if (workspace) args.workspace = workspace;
 }
 return args;
}

export function normalizeChatSearchTimestamp(value) {
 if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
  return value > 1e11 ? Math.floor(value / 1000) : value;
 }
 if (typeof value === 'string' && value.trim()) {
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 0) {
   return numeric > 1e11 ? Math.floor(numeric / 1000) : numeric;
  }
  const parsedMs = Date.parse(value);
  if (Number.isFinite(parsedMs) && parsedMs > 0) return Math.floor(parsedMs / 1000);
 }
 return null;
}

export function chatSearchDateTimeIso(value) {
 const epochSeconds = normalizeChatSearchTimestamp(value);
 if (epochSeconds === null) return undefined;
 return new Date(epochSeconds * 1000).toISOString();
}

export function chatSearchTimestamp(item) {
 // A zero timestamp means "unknown", so fall through to the next canonical field.
 for (const value of [item?.matchedAt, item?.updatedAt, item?.recentActivityAt]) {
  const epochSeconds = normalizeChatSearchTimestamp(value);
  if (epochSeconds !== null) return epochSeconds;
 }
 return null;
}

export function chatSearchWorkspaceLabel(item) {
 if (!item || typeof item !== 'object') return '';
 for (const value of [item.workspaceLabel, item.workspaceName, item.workspacePath, item.workspace]) {
  if (typeof value === 'string' && value.trim()) return value.trim();
 }
 return '';
}

const isRecord = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const receiptError = (response, fallback) =>
 typeof response?.error === 'string' && response.error.trim() ? response.error : fallback;

export function unwrapChatSearchReceipt(response) {
 const failed = error => ({ ok: false, error, payload: null });
 if (response?.accepted !== true) {
  return failed(receiptError(response, 'Saved chat search was not confirmed. Try again.'));
 }
 const payload = response.result;
 if (!isRecord(payload) || !Array.isArray(payload.items)
  || !payload.items.every(item => isRecord(item) && typeof item.sessionId === 'string' && item.sessionId)) {
  return failed('Saved chat search returned an unreadable result. Try again.');
 }
 const items = payload.items;
 const total = Number.isInteger(payload.total) && payload.total >= 0 ? payload.total : items.length;
 const nextOffset = Number.isInteger(payload.nextOffset) && payload.nextOffset >= 0 ? payload.nextOffset : null;
 return {
  ok: true,
  error: '',
  payload: {
   items,
   total,
   nextOffset,
   hasMore: nextOffset !== null,
   // Missing coverage is unknown coverage: never claim the search was complete.
   coverage: isRecord(payload.coverage) ? payload.coverage : { complete: false },
   agentCoverage: isRecord(payload.agentCoverage) ? payload.agentCoverage : null,
  },
 };
}

// Shared receipt check for `recall.refresh` and `recall.status`.
export function unwrapRecallReceipt(response) {
 const failed = error => ({ ok: false, error, payload: null });
 if (response?.accepted !== true) {
  return failed(receiptError(response, 'The search index update was not confirmed. Try again.'));
 }
 if (!isRecord(response.result) || typeof response.result.status !== 'string' || !response.result.status) {
  return failed('The search index status could not be read. Try again.');
 }
 return { ok: true, error: '', payload: response.result };
}

export function recallStatusProblem(status) {
 const unavailable = Number(status?.errorCount) > 0 ? ` ${status.errorCount} conversations could not be read.` : '';
 if (status?.status === 'failed') return `The search index update failed.${unavailable} Results may be incomplete.`;
 if (status?.status === 'partial') return `The search index was only partly updated.${unavailable} Results may be incomplete.`;
 if (status?.status === 'interrupted') return `The search index update was interrupted.${unavailable} Results may be incomplete.`;
 return '';
}

export function mergeChatSearchItems(existing = [], incoming = []) {
 if (!existing.length) return [...incoming];
 const seen = new Set(existing.map(item => `${item.sessionId || ''}::${item.messageId || ''}::${item.matchKind || ''}`));
 const merged = [...existing];
 for (const item of incoming) {
  const key = `${item.sessionId || ''}::${item.messageId || ''}::${item.matchKind || ''}`;
  if (seen.has(key)) continue;
  seen.add(key);
  merged.push(item);
 }
 return merged;
}

export function chatSearchCoverageNotice(coverage) {
 if (!isRecord(coverage)) coverage = { complete: false };
 const incomplete = Boolean(
  coverage.complete !== true ||
  coverage.indexingInProgress === true ||
  (Number(coverage.unindexedSessions) > 0) ||
  coverage.partial ||
  coverage.capped ||
  coverage.degraded
 );
 const explicit = typeof coverage.notice === 'string' && coverage.notice.trim()
  ? coverage.notice.trim()
  : typeof coverage.message === 'string' && coverage.message.trim()
   ? coverage.message.trim()
   : typeof coverage.note === 'string' && coverage.note.trim()
    ? coverage.note.trim()
    : '';
 if (!incomplete && !explicit) return null;
 const indexingInProgress = Boolean(coverage.indexingInProgress || coverage.status === 'indexing');
 if (explicit) {
  return {
   incomplete,
   indexingInProgress,
   text: explicit,
  };
 }
 if (Number.isInteger(coverage.indexedSessions) && Number.isInteger(coverage.totalSessions)) {
  return {
   incomplete,
   indexingInProgress,
   text: indexingInProgress
    ? `Indexing conversation content (${coverage.indexedSessions} of ${coverage.totalSessions} saved chats indexed). Results may be incomplete.`
    : `Content indexing is incomplete (${coverage.indexedSessions} of ${coverage.totalSessions} saved chats indexed). Refresh the index to search all message content.`,
  };
 }
 return {
  incomplete,
  indexingInProgress,
  text: indexingInProgress
   ? 'Conversation content indexing is still in progress. Results may be incomplete.'
   : 'Content indexing is incomplete. Refresh the index to search all saved conversation content.',
 };
}

export function highlightQueryParts(text, query) {
 const source = typeof text === 'string' ? text : '';
 if (!source) return [];
 const terms = typeof query === 'string'
  ? [...new Set(query.trim().split(/\s+/).filter(Boolean))]
  : [];
 if (!terms.length) return [{ text: source, match: false }];
 const escaped = terms
  .sort((a, b) => b.length - a.length)
  .map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
 const pattern = new RegExp(`(${escaped.join('|')})`, 'gi');
 const parts = [];
 let lastIndex = 0;
 for (const match of source.matchAll(pattern)) {
  const index = match.index ?? 0;
  if (index > lastIndex) parts.push({ text: source.slice(lastIndex, index), match: false });
  parts.push({ text: match[0], match: true });
  lastIndex = index + match[0].length;
 }
 if (lastIndex < source.length) parts.push({ text: source.slice(lastIndex), match: false });
 return parts.length ? parts : [{ text: source, match: false }];
}

export function chatSearchMatchLabel(item) {
 if (!item || typeof item !== 'object') return 'Saved match';
 const role = item.messageRole || null;
 const roleSuffix = role === 'user' ? ' · You' : role === 'assistant' ? ' · Assistant' : '';
 if (item.matchKind === 'both') return `Title & content${roleSuffix}`;
 if (item.matchKind === 'content') return `Content match${roleSuffix}`;
 if (item.matchKind === 'title') return 'Title match';
 if (item.messageId) return `Content match${roleSuffix}`;
 return 'Title match';
}

export function chatSearchResultAction(item) {
 const sessionId = item?.sessionId || '';
 if (!sessionId) return null;
 if (item.messageId) {
  // `message.reveal` accepts only the target; extra keys are rejected.
  return { action: 'message.reveal', args: { sessionId, messageId: item.messageId } };
 }
 return { action: 'session.select', args: { id: sessionId } };
}

export function shouldUseSavedChatSearch(query, agent = '') {
 return (typeof query === 'string' && query.trim().length > 0)
  || (typeof agent === 'string' && agent.trim().length > 0);
}

export function chatSearchAgentCoverageNotice(agentCoverage) {
 if (!isRecord(agentCoverage)) return null;
 const explicit = typeof agentCoverage.notice === 'string' && agentCoverage.notice.trim()
  ? agentCoverage.notice.trim()
  : typeof agentCoverage.message === 'string' && agentCoverage.message.trim()
   ? agentCoverage.message.trim()
   : typeof agentCoverage.note === 'string' && agentCoverage.note.trim()
    ? agentCoverage.note.trim()
    : '';
 const incomplete = Boolean(
  agentCoverage.complete === false ||
  agentCoverage.coverage === 'partial' ||
  agentCoverage.coverage === 'unknown' ||
  agentCoverage.partial ||
  agentCoverage.unknown ||
  Number(agentCoverage.unknownSessions) > 0,
 );
 if (!explicit && !incomplete) return null;
 return {
  incomplete,
  text: explicit || 'Some older conversations do not have recorded participant metadata and may not appear in agent-filtered results.',
 };
}

function cleanText(value) {
 return typeof value === 'string' ? value.trim() : '';
}

function normalizeParticipantEntry(entry, defaultRole = '') {
 if (!entry) return null;
 if (typeof entry === 'string') {
  const name = entry.trim();
  if (!name) return null;
  return {
   id: name,
   name,
   kind: 'agent',
   role: defaultRole,
   meta: defaultRole,
   initial: name[0].toUpperCase(),
   subagents: [],
  };
 }
 if (typeof entry !== 'object') return null;
 const id = cleanText(entry.id || entry.agentId || entry.key || entry.slug || entry.name || entry.label);
 const name = cleanText(entry.label || entry.displayName || entry.name || entry.id || entry.agentId);
 if (!name) return null;
 const kind = entry.kind === 'human' || entry.role === 'human' || entry.type === 'human' ? 'human' : 'agent';
 const rawSubagents = Array.isArray(entry.subagents) ? entry.subagents : [];
 const subagents = rawSubagents
  .map(sub => {
   if (!sub) return null;
   if (typeof sub === 'string') return { id: sub.trim(), name: sub.trim(), runs: 1 };
   const subName = cleanText(sub.label || sub.displayName || sub.name || sub.agent || sub.id);
   if (!subName) return null;
   const subId = cleanText(sub.id || sub.agentId || sub.key || subName);
   const runs = Number.isFinite(Number(sub.runs ?? sub.count)) && Number(sub.runs ?? sub.count) > 0
    ? Number(sub.runs ?? sub.count)
    : 1;
   return { id: subId, name: subName, runs };
  })
  .filter(Boolean);
 const turns = Number(entry.turns ?? entry.messages);
 const count = Number.isInteger(entry.count) && entry.count > 0 ? entry.count : null;
 const meta = cleanText(entry.meta || entry.activity || entry.statusLabel)
  || (Number.isFinite(turns) && turns > 0 ? `Spoke ${turns}\u00d7` : '')
  || (count && count > 1 ? `\u00d7${count}` : '')
  || cleanText(entry.roleLabel || entry.role)
  || defaultRole
  || (kind === 'human' ? 'Person' : '');
 return {
  id: id || name,
  name,
  kind,
  role: cleanText(entry.role) || defaultRole,
  count,
  meta,
  initial: cleanText(entry.initial) || name[0].toUpperCase(),
  subagents,
 };
}

export function resolveSessionAgentSummary(session, state = null) {
 if (session?.agentSummary && typeof session.agentSummary === 'object') return session.agentSummary;
 const id = session?.id;
 if (!id || !state || typeof state !== 'object') return null;
 const catalogRow = [
  ...(state.chatNavigation?.items || []),
  ...(state.recentNavigation?.items || []),
  ...(state.sidebarNavigation?.search?.items || []),
  ...(state.sidebarNavigation?.recent?.items || []),
 ].find(row => row?.id === id && row.agentSummary && typeof row.agentSummary === 'object');
 return catalogRow ? catalogRow.agentSummary : null;
}

// Normalizes session participants from agentSummary (handling both primary +
// deduplicated participants[]/participating[] and participants[]-only payloads,
// with catalog and externalAgent / workers fallbacks).
// Honors coverage === 'unknown' by returning { known: false, participants: [] }.
export function sessionAgentParticipants(session, state = null) {
 if (!session || typeof session !== 'object') return { known: true, participants: [] };
 const summary = resolveSessionAgentSummary(session, state);
 if (summary && typeof summary === 'object') {
  if (summary.coverage === 'unknown') return { known: false, participants: [] };
  const list = [];
  const seen = new Set();
  const addSeen = entry => {
   if (entry.id) seen.add(entry.id.toLowerCase());
   if (entry.name) seen.add(entry.name.toLowerCase());
  };
  const primary = normalizeParticipantEntry(summary.primary, 'Primary');
  if (primary) {
   addSeen(primary);
   list.push(primary);
  }
  const rawParticipants = Array.isArray(summary.participants)
   ? summary.participants
   : Array.isArray(summary.participating)
    ? summary.participating
    : [];
  for (const item of rawParticipants) {
   const parsed = normalizeParticipantEntry(item);
   if (!parsed) continue;
   if (seen.has(parsed.id.toLowerCase()) || seen.has(parsed.name.toLowerCase())) continue;
   addSeen(parsed);
   list.push(parsed);
  }
  if (Array.isArray(summary.subagents) && summary.subagents.length > 0 && list.length > 0) {
   const subs = summary.subagents.map(sub => {
    if (typeof sub === 'string') return { id: sub.trim(), name: sub.trim(), runs: 1 };
    const name = cleanText(sub?.label || sub?.name || sub?.agent || sub?.id);
    if (!name) return null;
    const runs = Number(sub?.runs ?? sub?.count);
    return { id: cleanText(sub?.id || name), name, runs: Number.isFinite(runs) && runs > 0 ? runs : 1 };
   }).filter(Boolean);
   if (subs.length && !list[0].subagents.length) {
    list[0] = { ...list[0], subagents: subs };
   }
  }
  if (list.length > 0 || summary.participantsKnown === false) return { known: true, participants: list };
 }
 // Fallback when backend has not yet populated agentSummary.
 const list = [];
 const hasExternalInParticipants = Array.isArray(session.participants)
  && session.participants.some(row => row && typeof row === 'object' && row.kind === 'external-acp');
 if (hasExternalInParticipants) {
  const workers = Array.isArray(session.workers) ? session.workers : [];
  const subMap = new Map();
  for (const worker of workers) {
   const wName = cleanText(worker?.agent || worker?.name);
   if (!wName) continue;
   const key = wName.toLowerCase();
   const existing = subMap.get(key) || { id: wName, name: wName, runs: 0 };
   existing.runs += 1;
   subMap.set(key, existing);
  }
  const subagents = [...subMap.values()];
  for (const row of session.participants) {
   const parsed = normalizeParticipantEntry(row, session.participants.length === 1 ? 'Primary' : '');
   if (parsed) {
    if (row?.kind === 'native-amplifier' && subagents.length) {
     list.push({ ...parsed, subagents });
    } else {
     list.push(parsed);
    }
   }
  }
 } else if (session.externalAgent) {
  const ext = session.externalAgent;
  const rows = Array.isArray(ext.participants) && ext.participants.length ? ext.participants : [ext];
  for (const row of rows) {
   const parsed = normalizeParticipantEntry(row, rows.length === 1 ? 'Primary' : '');
   if (parsed) list.push(parsed);
  }
 } else if (cleanText(session.bundle)) {
  const workers = Array.isArray(session.workers) ? session.workers : [];
  const subMap = new Map();
  for (const worker of workers) {
   const wName = cleanText(worker?.agent || worker?.name);
   if (!wName) continue;
   const key = wName.toLowerCase();
   const existing = subMap.get(key) || { id: wName, name: wName, runs: 0 };
   existing.runs += 1;
   subMap.set(key, existing);
  }
  list.push({
   id: cleanText(session.bundle),
   name: cleanText(session.bundle),
   kind: 'agent',
   role: 'primary',
   meta: 'Primary',
   initial: cleanText(session.bundle)[0].toUpperCase(),
   subagents: [...subMap.values()],
  });
 }
 return { known: true, participants: list };
}

export function sessionAgentSummaryLine(session) {
 const { known, participants } = sessionAgentParticipants(session);
 if (!known || !participants.length) return '';
 const agents = participants.filter(p => p.kind !== 'human');
 if (!agents.length) return '';
 const names = agents.map(a => a.name);
 const subCount = agents.reduce((acc, a) => acc + (a.subagents?.length || 0), 0);
 const primaryText = names.length <= 2 ? names.join(', ') : `${names[0]}, ${names[1]} +${names.length - 2}`;
 return subCount > 0 ? `${primaryText} \u00b7 +${subCount} ${subCount === 1 ? 'subagent' : 'subagents'}` : primaryText;
}

export function sessionMatchesAgent(session, agentFilter) {
 const target = cleanText(agentFilter).toLowerCase();
 if (!target) return true;
 const { known, participants } = sessionAgentParticipants(session);
 if (!known) return false;
 for (const p of participants) {
  if (p.kind === 'human') continue;
  if (p.id.toLowerCase() === target || p.name.toLowerCase() === target) return true;
  for (const sub of p.subagents || []) {
   if (sub.id.toLowerCase() === target || sub.name.toLowerCase() === target) return true;
  }
 }
 const bundle = cleanText(session?.bundle).toLowerCase();
 if (bundle && bundle === target) return true;
 return false;
}

export function collectAvailableAgents(state) {
 const byKey = new Map();
 const add = (id, label) => {
  const cleanId = cleanText(id);
  const cleanLabel = cleanText(label || id);
  if (!cleanId && !cleanLabel) return;
  const key = (cleanId || cleanLabel).toLowerCase();
  if (!byKey.has(key)) byKey.set(key, { id: cleanId || cleanLabel, label: cleanLabel || cleanId });
 };
 const catalog = [
  ...(Array.isArray(state?.agentCatalog) ? state.agentCatalog : Array.isArray(state?.agents) ? state.agents : []),
  ...(state?.sidebarNavigation?.search?.agentOptions || []),
  ...(state?.chatNavigation?.agentOptions || []),
 ];
 for (const entry of catalog) {
  if (typeof entry === 'string') add(entry, entry);
  else if (entry && typeof entry === 'object') add(entry.id || entry.name || entry.value, entry.label || entry.displayName || entry.name || entry.id || entry.value);
 }
 const external = state?.setup?.externalAgents || state?.externalAgents || [];
 if (Array.isArray(external)) {
  for (const entry of external) {
   if (entry && typeof entry === 'object') add(entry.id || entry.name, entry.label || entry.name || entry.id);
  }
 }
 const sessionSources = [
  ...(state?.sessions || []),
  ...(state?.chatNavigation?.items || []),
  ...(state?.recentNavigation?.items || []),
  ...(state?.sidebarNavigation?.recent?.items || []),
  ...(state?.sidebarNavigation?.workspace?.items || []),
  ...(state?.sidebarNavigation?.pinned?.items || []),
  ...(state?.sidebarNavigation?.search?.items || []),
 ];
 for (const session of sessionSources) {
  const { known, participants } = sessionAgentParticipants(session);
  if (!known) continue;
  for (const p of participants) {
   if (p.kind === 'human') continue;
   add(p.id, p.name);
   for (const sub of p.subagents || []) add(sub.id, sub.name);
  }
 }
 return [...byKey.values()].sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }));
}
