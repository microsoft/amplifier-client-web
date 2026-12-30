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
 scope = 'workspace',
 workspaceId = null,
 workspace = null,
 offset = 0,
 limit = CHAT_SEARCH_DEFAULT_LIMIT,
 includeArchived = false,
} = {}) {
 const text = typeof query === 'string' ? query.trim() : '';
 const hasWorkspace = Boolean(workspaceId || workspace);
 const effectiveScope = normalizeChatSearchScope(scope, hasWorkspace);
 const normalizedOffset = Number.isInteger(offset) && offset >= 0 ? offset : 0;
 const normalizedLimit = Number.isInteger(limit) && limit >= 1 && limit <= 50 ? limit : CHAT_SEARCH_DEFAULT_LIMIT;
 const args = {
  query: text,
  scope: effectiveScope,
  offset: normalizedOffset,
  limit: normalizedLimit,
  includeArchived: Boolean(includeArchived),
  includeChildren: false,
 };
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

export function shouldUseSavedChatSearch(query) {
 return typeof query === 'string' && query.trim().length > 0;
}
