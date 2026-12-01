import test from 'node:test';
import assert from 'node:assert/strict';
import {createDestinationHistory, destination, destinationCommand} from '../src/destination-history.js';

// DERIVED-v14 leaves only: pure production model, in-memory storage, no producer or dispatch.
const STORAGE = 'amplifier.destinationHistory';
const SCOPE = 'history-v15-model';
const source = {
  T25: 'src/destination-history.js:11-30',
  T28: 'src/destination-history.js:155-163,175-198',
  T30: 'src/destination-history.js:97-111',
  T33: 'src/destination-history.js:3-6,33-37,60-78',
};
function leafCase(leaf, classId, expected, run) {
  test(`${leaf}.${classId} ${expected}`, async t => {
    const observed = await run();
    t.diagnostic(JSON.stringify({leaf, classId, source: source[leaf], expected, observed}));
  });
}
function frame(id = 'a', revision = 1, view = {}) {
  return {revision, client: {historyScope: SCOPE, hostInstanceId: 'model-host'},
    selectedSessionId: id, sessions: [], workspaces: [],
    view: {workSurface: 'chat', ...view}};
}
function harness(raw = null) {
  let saved = raw, sequence = 0;
  const writes = [], removals = [], notifications = [];
  const storage = {
    getItem(key) { assert.equal(key, STORAGE); return saved; },
    setItem(key, value) { assert.equal(key, STORAGE); saved = value; writes.push(value); },
    removeItem(key) { assert.equal(key, STORAGE); removals.push(key); saved = null; },
  };
  const history = createDestinationHistory({storage: () => storage,
    key: () => `new-${++sequence}`, changed: value => notifications.push(value)});
  return {history, writes, removals, notifications, saved: () => saved, keys: () => sequence};
}
const receipt = revision => ({accepted: true, stateRevision: revision, hostInstanceId: 'model-host'});
function trail() {
  const h = harness();
  for (const [index, id] of ['a', 'b', 'c'].entries()) h.history.observe(frame(id, index + 1));
  return h;
}
const row = (patch = {}) => ({key: 'stored-key', kind: 'chat', id: 'stored-id', label: 'Stored', workspaceLabel: '', ...patch});
const stored = (patch = {}) => ({version: 1, scope: SCOPE, entries: [row()], cursor: 0, ...patch});
function rejectRaw(raw) {
  const h = harness(raw);
  h.history.observe(frame('safe'));
  assert.equal(h.removals.length, 1);
  assert.deepEqual(h.history.snapshot().entries, [
    {key: 'new-1', kind: 'chat', id: 'safe', label: 'Chat', workspaceLabel: ''},
  ]);
  assert.deepEqual(h.history.snapshot().recent, h.history.snapshot().entries);
  assert.equal(h.history.snapshot().cursor, 0);
  assert.equal(h.history.snapshot().pending, false);
  assert.equal(h.history.snapshot().detached, false);
  assert.equal(h.keys(), 1);
  const persisted = JSON.parse(h.saved());
  assert.deepEqual(persisted.entries, h.history.snapshot().entries);
  assert.deepEqual(persisted.recent, h.history.snapshot().recent);
  assert.equal(persisted.cursor, 0);
  return {discarded: true, cursor: 0, entries: persisted.entries, pending: false};
}
function rejectValue(value) { return rejectRaw(JSON.stringify(value)); }
function acceptRows(rows, cursor = 0) {
  const h = harness(JSON.stringify(stored({entries: rows, cursor})));
  // Unrelated baseline preserves stored metadata; it intentionally detaches.
  h.history.observe(frame('baseline-not-in-trail'), {baseline: true});
  assert.equal(h.removals.length, 0);
  assert.equal(h.keys(), 0);
  assert.equal(h.history.snapshot().cursor, cursor);
  assert.equal(h.history.snapshot().pending, false);
  assert.equal(h.history.snapshot().detached, true);
  const persisted = JSON.parse(h.saved());
  assert.deepEqual(persisted.entries, h.history.snapshot().entries);
  assert.equal(persisted.cursor, cursor);
  return h;
}

leafCase('T25', 'all-chats', 'singleton ignores retained chat and emits exact view.update', () => {
  const state = frame('retained', 1, {workSurface: 'chats'});
  const entry = destination(state);
  assert.deepEqual(entry, {kind: 'chats', label: 'Search chats'});
  assert.deepEqual(destinationCommand(entry), ['view.update', {patch: {workSurface: 'chats', navExpanded: false}}]);
  const h = harness(); h.history.observe(state);
  h.history.observe(frame('another-retained', 2, {workSurface: 'chats', workHomeQuery: 'PRIVATE'}));
  assert.equal(h.history.snapshot().entries.length, 1);
  assert.doesNotMatch(h.saved(), /retained|PRIVATE/);
  return {entry, command: destinationCommand(entry), visits: 1};
});
for (const tab of ['chats', 'details']) {
  leafCase('T25', `workspace-${tab}`, 'workspace route preserves typed tab and exact command', () => {
    const entry = destination({...frame('retained', 1, {workSurface: 'workspace', workWorkspaceId: 'project', workWorkspaceTab: tab}),
      workspaces: [{id: 'project', name: 'Project'}]});
    assert.deepEqual(entry, {kind: 'workspace', id: 'project', tab, label: 'Project'});
    const command = ['view.update', {patch: {workSurface: 'workspace', workWorkspaceId: 'project', workWorkspaceTab: tab, navExpanded: false}}];
    assert.deepEqual(destinationCommand(entry), command);
    return {entry, command};
  });
}
leafCase('T25', 'chat-command', 'chat uses exact session.select with no unrelated view patch', () => {
  const entry = destination({...frame('chat-id'), sessions: [{id: 'chat-id', title: 'Chat title', workspaceId: 'project'}], workspaces: [{id: 'project', name: 'Project'}]});
  assert.deepEqual(entry, {kind: 'chat', id: 'chat-id', label: 'Chat title', workspaceLabel: 'Project'});
  assert.deepEqual(destinationCommand(entry), ['session.select', {id: 'chat-id'}]);
  return {entry, command: destinationCommand(entry)};
});
const invalidRoutes = [
  ['unknown-surface', frame('retained', 2, {workSurface: 'invalid'})],
  ['missing-chat', frame(null, 2)], ['empty-chat', frame('', 2)],
  ['nonstring-chat', frame(3, 2)], ['long-chat', frame('x'.repeat(201), 2)],
  ['missing-workspace', frame('retained', 2, {workSurface: 'workspace'})],
  ['empty-workspace', frame('retained', 2, {workSurface: 'workspace', workWorkspaceId: ''})],
  ['nonstring-workspace', frame('retained', 2, {workSurface: 'workspace', workWorkspaceId: {id: 'x'}})],
  ['long-workspace', frame('retained', 2, {workSurface: 'workspace', workWorkspaceId: 'x'.repeat(201)})],
];
for (const [classId, state] of invalidRoutes) {
  leafCase('T25', classId, 'typed route is null; model adds no visit or pending action', () => {
    assert.equal(destination(state), null);
    const h = harness(); h.history.observe(frame('safe'));
    const before = h.history.snapshot(); h.history.observe(state);
    const after = h.history.snapshot();
    assert.deepEqual(after.entries, before.entries); assert.deepEqual(after.recent, before.recent);
    assert.equal(after.cursor, before.cursor); assert.equal(after.detached, true);
    assert.equal(after.current, null); assert.equal(after.pending, false); assert.equal(h.keys(), 1);
    // destinationCommand is intentionally NOT called on null/unvalidated data.
    // No dispatcher is mounted here; this proves only the typed/model boundary.
    return {typedRoute: null, entriesUnchanged: true, cursor: after.cursor, detached: true, pending: false};
  });
}

leafCase('T28', 'duplicate-begin', 'second traversal is null and original attempt alone settles', async () => {
  const {history} = trail(); const before = history.snapshot();
  const first = history.begin(before.backKey); assert.ok(first);
  const pending = history.snapshot();
  assert.equal(history.begin(before.entries[0].key), null);
  assert.deepEqual(history.snapshot(), pending);
  history.observe(frame('b', 4)); assert.equal(history.finish(receipt(4)), true);
  assert.equal(await first.confirmed, true); assert.equal(history.snapshot().cursor, 1);
  assert.deepEqual(history.snapshot().entries, before.entries);
  return {second: null, originalConfirmed: true, cursor: 1, visits: 3};
});
leafCase('T28', 'current-begin', 'current visit is a no-op without pending or writes', () => {
  const h = trail(), before = h.history.snapshot(), writes = h.writes.length;
  assert.equal(h.history.begin(before.current.key), null);
  assert.deepEqual(h.history.snapshot(), before); assert.equal(h.writes.length, writes);
  return {result: null, pending: false, unchanged: true};
});
leafCase('T28', 'missing-key', 'unknown key is a no-op without pending or writes', () => {
  const h = trail(), before = h.history.snapshot(), writes = h.writes.length;
  assert.equal(h.history.begin('not-a-visit'), null);
  assert.deepEqual(h.history.snapshot(), before); assert.equal(h.writes.length, writes);
  return {result: null, pending: false, unchanged: true};
});
leafCase('T28', 'distinct-pending-31', '30 distinct frames remain pending; frame31 resolves false without adding visits', async () => {
  const h = trail(), before = h.history.snapshot();
  const attempt = h.history.begin(before.backKey); let resolution = 'unsettled';
  attempt.confirmed.then(value => { resolution = value; });
  for (let index = 0; index < 30; index++) h.history.observe(frame(`pending-${index}`, index + 4));
  await Promise.resolve();
  assert.equal(resolution, 'unsettled'); assert.equal(h.history.snapshot().pending, true);
  assert.equal(h.keys(), 3); assert.deepEqual(h.history.snapshot().entries, before.entries);
  assert.deepEqual(h.history.snapshot().recent, before.recent); assert.equal(h.history.snapshot().cursor, 2);
  h.history.observe(frame('pending-30', 34));
  assert.equal(await attempt.confirmed, false); assert.equal(resolution, false);
  const after = h.history.snapshot();
  assert.equal(after.pending, false); assert.equal(after.detached, true);
  assert.deepEqual(after.entries, before.entries); assert.deepEqual(after.recent, before.recent);
  assert.equal(after.cursor, before.cursor); assert.equal(h.keys(), 3);
  assert.equal(h.history.finish(receipt(34)), false); assert.deepEqual(h.history.snapshot(), after);
  return {distinctPendingFrames: 31, pendingAfter30: true, confirmed: false, storedVisits: 3, keysCreated: 3, cursor: 2, lateFinish: false};
});

leafCase('T30', 'detached-explicit-same-visit', 'direct observation reconnects saved visit and preserves Forward without replay', async () => {
  const h = trail(); const attempt = h.history.begin(h.history.snapshot().backKey);
  h.history.observe(frame('b', 4)); assert.equal(h.history.finish(receipt(4)), true);
  assert.equal(await attempt.confirmed, true);
  const before = h.history.snapshot(); assert.ok(before.forwardKey);
  h.history.observe({...frame(null, 5), view: {workSurface: 'chat', draft: 'PRIVATE DRAFT'}});
  const detached = h.history.snapshot();
  assert.equal(detached.detached, true); assert.equal(detached.current, null);
  assert.equal(detached.backKey, before.current.key); assert.equal(detached.forwardKey, before.forwardKey);
  h.history.observe(frame('b', 6)); // No begin/back: explicit selection's resulting typed state.
  const after = h.history.snapshot();
  assert.equal(after.detached, false); assert.equal(after.pending, false);
  assert.deepEqual(after.entries, before.entries); assert.deepEqual(after.recent, before.recent);
  assert.equal(after.cursor, before.cursor); assert.equal(after.current.key, before.current.key);
  assert.equal(after.forwardKey, before.forwardKey); assert.equal(h.keys(), 3);
  assert.doesNotMatch(h.saved(), /PRIVATE|draft|session.create/);
  return {entries: after.entries.map(({key, id}) => ({key, id})), cursor: after.cursor, forwardKey: after.forwardKey, detached: false, keysCreated: 3};
});

for (const [classId, patch] of [
  ['wrong-version', {version: 2}], ['string-version', {version: '1'}], ['missing-version', {version: undefined}],
  ['entries-null', {entries: null}], ['entries-object', {entries: {}}], ['entries-string', {entries: 'rows'}], ['entries-missing', {entries: undefined}],
  ['entries-31', {entries: Array.from({length: 31}, (_, i) => row({key: `k-${i}`, id: `id-${i}`})), cursor: 30}],
  ['cursor-minus2', {cursor: -2}], ['cursor-minus1-nonempty', {cursor: -1}], ['cursor-fraction', {cursor: 0.5}],
  ['cursor-string', {cursor: '0'}], ['cursor-out-of-range', {cursor: 1}], ['cursor-null', {cursor: null}], ['cursor-missing', {cursor: undefined}],
  ['cursor-empty-zero', {entries: [], cursor: 0}],
]) {
  leafCase('T33', classId, 'invalid stored structure discarded and safe route reseeded', () => rejectValue(stored(patch)));
}
for (const [classId, badRow] of [
  ['null-row', null], ['empty-row', {}], ['array-row', []], ['string-row', 'row'], ['number-row', 9],
  ['bad-kind', row({kind: 'unknown'})], ['missing-kind', row({kind: undefined})], ['nonstring-kind', row({kind: 7})],
]) {
  leafCase('T33', classId, 'malformed row discarded and safe route reseeded', () => rejectValue(stored({entries: [badRow]})));
}
for (const field of ['key', 'id']) {
  for (const [classId, value] of [['empty', ''], ['nonstring-number', 7], ['nonstring-null', null], ['nonstring-object', {}], ['nonstring-array', []], ['missing', undefined], ['length201', 'x'.repeat(201)]]) {
    for (const kind of (field === 'id' ? ['chat', 'workspace'] : ['chat'])) {
      leafCase('T33', `${kind}-${field}-${classId}`, 'invalid required identifier discarded', () => rejectValue(stored({entries: [row({kind, ...(kind === 'workspace' ? {tab: 'chats'} : {}), [field]: value})]})));
    }
  }
}
for (const [classId, tab] of [['unknown', 'other'], ['empty', ''], ['null', null], ['number', 1], ['object', {}], ['missing', undefined]]) {
  leafCase('T33', `tab-${classId}`, 'invalid stored workspace tab discarded', () => rejectValue(stored({entries: [row({kind: 'workspace', tab})]})));
}
for (const kind of ['chat', 'workspace']) {
  for (const length of [1, 200]) {
    leafCase('T33', `${kind}-key-id-length${length}`, 'valid identifier boundaries preserved with cursor', () => {
      const expected = row({kind, key: 'k'.repeat(length), id: 'i'.repeat(length), ...(kind === 'workspace' ? {tab: 'details'} : {})});
      if (kind === 'workspace') delete expected.workspaceLabel;
      const h = acceptRows([expected]); assert.deepEqual(h.history.snapshot().entries, [expected]);
      return {keyLength: length, idLength: length, cursor: 0, entries: h.history.snapshot().entries};
    });
  }
}
for (const tab of ['chats', 'work', 'files', 'details']) {
  leafCase('T33', `tab-valid-${tab}`, 'valid stored workspace tab survives normalization', () => {
    const expected = {key: 'w', kind: 'workspace', id: 'project', label: 'Workspace', tab};
    const h = acceptRows([expected]); assert.deepEqual(h.history.snapshot().entries, [expected]);
    return {entries: h.history.snapshot().entries, cursor: 0};
  });
}
for (const [classId, label, expected] of [
  ['label160', 'a'.repeat(160), 'a'.repeat(160)], ['label161', 'a'.repeat(161), 'a'.repeat(160)],
  ['label-nonstring', 7, ''], ['label-null', null, ''], ['label-object', {text: 'private'}, ''], ['label-missing', undefined, ''],
  ['unicode160', '界'.repeat(160), '界'.repeat(160)], ['unicode161', '界'.repeat(161), '界'.repeat(160)],
  ['unicode-astral160', '🙂'.repeat(80), '🙂'.repeat(80)], ['unicode-astral162', '🙂'.repeat(81), '🙂'.repeat(80)],
]) {
  leafCase('T33', classId, 'label and workspaceLabel normalize by160 UTF16 code units without cursor change', () => {
    const h = acceptRows([row({label, workspaceLabel: label})]);
    const entry = h.history.snapshot().entries[0];
    assert.equal(entry.label, expected); assert.equal(entry.workspaceLabel, expected);
    assert.equal(h.history.snapshot().recent[0].label, expected);
    assert.equal(h.history.snapshot().recent[0].workspaceLabel, expected);
    return {label: entry.label, workspaceLabel: entry.workspaceLabel, codeUnits: expected.length, utf8Bytes: Buffer.byteLength(expected), cursor: 0};
  });
}
leafCase('T33', 'entries30-valid', '30 typed rows and cursor29 remain intact', () => {
  const rows = Array.from({length: 30}, (_, i) => row({key: `key-${i}`, id: `id-${i}`}));
  const h = acceptRows(rows, 29); assert.deepEqual(h.history.snapshot().entries, rows);
  assert.equal(h.history.snapshot().recent.length, 30);
  return {entries: 30, recent: 30, cursor: 29, removals: 0};
});
leafCase('T33', 'empty-valid-minus1', 'empty trail with cursor minus1 accepts and seeds baseline', () => {
  const h = harness(JSON.stringify(stored({entries: [], cursor: -1})));
  h.history.observe(frame('safe'), {baseline: true});
  assert.equal(h.removals.length, 0); assert.equal(h.history.snapshot().entries.length, 1);
  assert.equal(h.history.snapshot().cursor, 0); assert.equal(h.history.snapshot().current.id, 'safe');
  return {removals: 0, seeded: 'safe', cursor: 0};
});
function rawAtBytes(bytes) {
  const value = stored({entries: [row({label: '界🙂'})]});
  const json = JSON.stringify(value);
  const raw = json + ' '.repeat(bytes - Buffer.byteLength(json));
  assert.equal(Buffer.byteLength(raw), bytes); assert.deepEqual(JSON.parse(raw), value);
  return raw;
}
leafCase('T33', 'raw65536-valid-json', 'exact65536 UTF8 bytes accepts legal JSON and normalizes bounded output', () => {
  const raw = rawAtBytes(65536), h = harness(raw);
  assert.ok(raw.length < 65536, 'UTF8 byte count, not JS string length');
  h.history.observe(frame('baseline-not-in-trail'), {baseline: true});
  assert.equal(h.removals.length, 0); assert.equal(h.keys(), 0);
  assert.deepEqual(h.history.snapshot().entries, [row({label: '界🙂'})]);
  assert.equal(h.history.snapshot().cursor, 0); assert.equal(h.history.snapshot().pending, false);
  assert.ok(Buffer.byteLength(h.saved()) < 65536);
  return {rawBytes: Buffer.byteLength(raw), rawCodeUnits: raw.length, legalJSON: true, acceptedKey: h.history.snapshot().entries[0].key, cursor: 0, outputBytes: Buffer.byteLength(h.saved())};
});
leafCase('T33', 'raw65537-valid-json', 'exact65537 UTF8 bytes rejects otherwise legal JSON', () => {
  const raw = rawAtBytes(65537); const result = rejectRaw(raw);
  return {...result, rawBytes: Buffer.byteLength(raw), rawCodeUnits: raw.length, legalJSON: true};
});
