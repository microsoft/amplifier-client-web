import test from 'node:test';
import assert from 'node:assert/strict';
import React, {act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {
 buildChatSearchRequest,
 chatSearchCoverageNotice,
 chatSearchDateTimeIso,
 chatSearchMatchLabel,
 chatSearchResultAction,
 chatSearchTimestamp,
 chatSearchWorkspaceLabel,
 highlightQueryParts,
 mergeChatSearchItems,
 normalizeChatSearchScope,
 normalizeChatSearchTimestamp,
 recallStatusProblem,
 shouldUseSavedChatSearch,
 unwrapChatSearchReceipt,
 unwrapRecallReceipt,
} from '../src/chat-search.js';

const vite = await createServer({server: {middlewareMode: true, hmr: false}, appType: 'custom', optimizeDeps: {noDiscovery: true, include: []}});
const {ChatSearch} = await vite.ssrLoadModule('/src/shell/navigation-components.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
test.after(() => vite.close());

test('buildChatSearchRequest adheres to the canonical chats.search wire schema', () => {
 assert.deepEqual(
  buildChatSearchRequest({
   query: '  deploy pipeline ',
   scope: 'workspace',
   workspaceId: 'ws-1',
   workspace: '/work/alpha',
   offset: 0,
   limit: 20,
   includeArchived: false,
  }),
  {
   query: 'deploy pipeline',
   scope: 'workspace',
   workspaceId: 'ws-1',
   workspace: '/work/alpha',
   offset: 0,
   limit: 20,
   includeArchived: false,
   includeChildren: false,
  },
 );
 // Without workspace context, scope degrades to 'all' and omits workspace fields.
 assert.deepEqual(
  buildChatSearchRequest({
   query: 'deploy',
   scope: 'workspace',
   workspaceId: null,
   workspace: null,
   offset: 20,
   includeArchived: true,
  }),
  {
   query: 'deploy',
   scope: 'all',
   offset: 20,
   limit: 20,
   includeArchived: true,
   includeChildren: false,
  },
 );
 // Explicit scope: 'all' omits workspaceId and workspace path even when available.
 assert.deepEqual(
  buildChatSearchRequest({
   query: 'deploy',
   scope: 'all',
   workspaceId: 'ws-1',
   workspace: '/work/alpha',
  }),
  {
   query: 'deploy',
   scope: 'all',
   offset: 0,
   limit: 20,
   includeArchived: false,
   includeChildren: false,
  },
 );
 assert.equal(normalizeChatSearchScope('workspace', true), 'workspace');
 assert.equal(normalizeChatSearchScope('workspace', false), 'all');
 assert.equal(normalizeChatSearchScope('all', true), 'all');
 assert.equal(shouldUseSavedChatSearch('   '), false);
 assert.equal(shouldUseSavedChatSearch('budget'), true);
});

test('unwrapChatSearchReceipt requires an explicit receipt, readable items, and never assumes coverage', () => {
 const ok = unwrapChatSearchReceipt({
  accepted: true,
  result: {
   items: [{sessionId: 's1', messageId: 'm4', title: 'Sprint retro', matchKind: 'content', snippet: 'retro notes'}],
   total: 25,
   nextOffset: 20,
   coverage: {complete: false, notice: '3 of 10 chats indexed. Refresh to search all message content.'},
  },
 });
 assert.equal(ok.ok, true);
 assert.equal(ok.payload.items.length, 1);
 assert.equal(ok.payload.total, 25);
 assert.equal(ok.payload.nextOffset, 20);
 assert.equal(ok.payload.hasMore, true);
 assert.equal(ok.payload.coverage.notice, '3 of 10 chats indexed. Refresh to search all message content.');

 for (const coverage of [undefined, null, 'complete', []]) {
  const unknown = unwrapChatSearchReceipt({accepted: true, result: {items: [], total: 0, nextOffset: null, coverage}});
  assert.deepEqual(unknown.payload.coverage, {complete: false});
 }

 const refused = unwrapChatSearchReceipt({accepted: false, error: 'Search index unavailable'});
 assert.equal(refused.ok, false);
 assert.equal(refused.error, 'Search index unavailable');

 for (const response of [undefined, null, {}, {items: []}, {result: {accepted: true, result: {items: []}}}, {accepted: 'yes', result: {items: []}}]) {
  const unconfirmed = unwrapChatSearchReceipt(response);
  assert.equal(unconfirmed.ok, false, JSON.stringify(response));
  assert.match(unconfirmed.error, /not confirmed/);
 }
 for (const result of [undefined, {}, {items: 'none'}, {items: [null]}, {items: [{title: 'No id'}]}]) {
  const unreadable = unwrapChatSearchReceipt({accepted: true, result});
  assert.equal(unreadable.ok, false);
  assert.match(unreadable.error, /unreadable/);
 }
});

test('recall receipts require acceptance and a status, and terminal problems are described', () => {
 assert.equal(unwrapRecallReceipt({accepted: true, result: {status: 'indexing'}}).payload.status, 'indexing');
 assert.match(unwrapRecallReceipt(undefined).error, /not confirmed/);
 assert.match(unwrapRecallReceipt({result: {status: 'ready'}}).error, /not confirmed/);
 assert.equal(unwrapRecallReceipt({accepted: false, error: 'Indexer busy'}).error, 'Indexer busy');
 assert.match(unwrapRecallReceipt({accepted: true}).error, /could not be read/);
 assert.match(unwrapRecallReceipt({accepted: true, result: {}}).error, /could not be read/);
 assert.equal(recallStatusProblem({status: 'ready'}), '');
 assert.match(recallStatusProblem({status: 'failed'}), /failed/);
 assert.match(recallStatusProblem({status: 'partial', errorCount: 2}), /partly updated\. 2 conversations could not be read/);
 assert.match(recallStatusProblem({status: 'interrupted'}), /interrupted/);
});

test('mergeChatSearchItems deduplicates paged results while preserving order', () => {
 const merged = mergeChatSearchItems(
  [{sessionId: 's1', messageId: 'm1', matchKind: 'content'}, {sessionId: 's2', matchKind: 'title'}],
  [{sessionId: 's1', messageId: 'm1', matchKind: 'content'}, {sessionId: 's3', messageId: 'm9', matchKind: 'both'}],
 );
 assert.deepEqual(merged.map(r => `${r.sessionId}:${r.messageId || ''}`), ['s1:m1', 's2:', 's3:m9']);
});

test('chatSearchCoverageNotice surfaces coverage.notice verbatim and handles incomplete coverage cleanly', () => {
 for (const missing of [null, undefined, {}]) {
  assert.equal(chatSearchCoverageNotice(missing).incomplete, true);
 }
 assert.equal(
  chatSearchCoverageNotice({complete: true, indexedSessions: 10, totalSessions: 10, unindexedSessions: 0, indexingInProgress: false, notice: null}),
  null,
 );
 const explicit = chatSearchCoverageNotice({
  complete: false,
  indexedSessions: 3,
  totalSessions: 10,
  unindexedSessions: 7,
  indexingInProgress: false,
  notice: '3 of 10 chats indexed. Refresh to search all message content.',
 });
 assert.equal(explicit.incomplete, true);
 assert.equal(explicit.indexingInProgress, false);
 assert.equal(explicit.text, '3 of 10 chats indexed. Refresh to search all message content.');

 const fallback = chatSearchCoverageNotice({
  complete: false,
  indexedSessions: 4,
  totalSessions: 12,
  unindexedSessions: 8,
  indexingInProgress: true,
  notice: null,
 });
 assert.equal(fallback.incomplete, true);
 assert.equal(fallback.indexingInProgress, true);
 assert.match(fallback.text, /4 of 12 saved chats indexed/);
});

test('match labels, workspace fallback, epoch-second timestamps, highlighting, and jump actions', () => {
 assert.equal(chatSearchWorkspaceLabel({workspaceLabel: 'Label', workspaceName: 'Alpha', workspacePath: '/work/alpha'}), 'Label');
 assert.equal(chatSearchWorkspaceLabel({workspace: '/work/gamma'}), '/work/gamma');
 assert.equal(chatSearchTimestamp({matchedAt: 30, updatedAt: 20, recentActivityAt: 10}), 30);
 assert.equal(chatSearchTimestamp({matchedAt: 0, updatedAt: 20}), 20);
 assert.equal(chatSearchTimestamp({matchedAt: null, updatedAt: 0, recentActivityAt: 10}), 10);
 assert.equal(chatSearchTimestamp({matchedAt: 0, updatedAt: 0, recentActivityAt: 0}), null);
 assert.equal(chatSearchMatchLabel({matchKind: 'content', role: 'user'}), 'Content match');
 assert.equal(chatSearchMatchLabel({matchKind: 'title', messageRole: null}), 'Title match');
 assert.equal(chatSearchMatchLabel({matchKind: 'content', messageRole: 'assistant', messageId: 'm1'}), 'Content match · Assistant');
 assert.equal(chatSearchMatchLabel({matchKind: 'content', messageRole: 'user', messageId: 'm2'}), 'Content match · You');
 assert.equal(chatSearchMatchLabel({matchKind: 'both', messageRole: 'user', messageId: 'm3'}), 'Title & content · You');
 assert.equal(chatSearchMatchLabel({matchKind: 'both', messageRole: null, messageId: null}), 'Title & content');

 assert.equal(chatSearchWorkspaceLabel({workspaceName: 'Alpha', workspacePath: '/work/alpha'}), 'Alpha');
 assert.equal(chatSearchWorkspaceLabel({workspaceName: null, workspacePath: '/work/beta'}), '/work/beta');
 assert.equal(chatSearchWorkspaceLabel({workspaceName: '', workspacePath: ''}), '');

 const epoch = 1767088800; // 2025-12-30T10:00:00.000Z
 assert.equal(normalizeChatSearchTimestamp(epoch), epoch);
 assert.equal(normalizeChatSearchTimestamp(epoch * 1000), epoch);
 assert.equal(chatSearchDateTimeIso(epoch), '2025-12-30T10:00:00.000Z');
 assert.equal(chatSearchDateTimeIso(null), undefined);

 assert.deepEqual(
  highlightQueryParts('Deploy canary before Friday deploy', 'deploy'),
  [
   {text: 'Deploy', match: true},
   {text: ' canary before Friday ', match: false},
   {text: 'deploy', match: true},
  ],
 );
 assert.deepEqual(
  chatSearchResultAction({sessionId: 's1', messageId: 'm12'}),
  {action: 'message.reveal', args: {sessionId: 's1', messageId: 'm12'}},
 );
 assert.deepEqual(
  chatSearchResultAction({sessionId: 's2', messageId: null}),
  {action: 'session.select', args: {id: 's2'}},
 );
});

function renderedText(node) {
 if (node == null || typeof node === 'boolean') return '';
 if (typeof node === 'string' || typeof node === 'number') return String(node);
 if (Array.isArray(node)) return node.map(renderedText).join('');
 return (node.children || []).map(renderedText).join('');
}

test('ChatSearch handles debounced cancellation, workspace vs all-workspaces queries, title/content/both results, offset pagination, jump-to-message, and coverage.notice + recall.refresh', async () => {
 const nowSeconds = 1767092400; // 2025-12-30T11:00:00Z
 const calls = [];
 const modelActs = [];
 let nextReply = null;
 const dispatch = (action, args, meta) => {
  calls.push({action, args, meta});
  if (nextReply) {
   const reply = nextReply;
   nextReply = null;
   return typeof reply === 'function' ? reply(action, args) : Promise.resolve(reply);
  }
  return Promise.resolve({accepted: true});
 };
 const page = {items: [], total: 0, pages: 1, page: 1, scope: {section: 'search'}, activityCounts: {}};
 const workspace = {id: 'ws-alpha', name: 'Alpha Workspace', path: '/alpha'};
 const model = {
  host: 'host-1',
  workspace,
  state: {
   navigationResourceScope: 'scope-1',
   selectedSessionId: 'chat-current',
   settings: {workspace: '/alpha'},
   workspaces: [workspace],
  },
  act: (action, args) => {
   modelActs.push({action, args});
   return Promise.resolve({accepted: true});
  },
 };

 let tree;
 const mount = async (view) => {
  const element = React.createElement(ChatSearch, {
   page,
   model,
   view: {navChatScope: 'workspace', ...view},
   viewAct: () => Promise.resolve({accepted: true}),
   now: nowSeconds,
   dispatch,
   activeWorkspace: workspace,
  });
  await act(async () => {
   if (!tree) tree = create(element);
   else tree.update(element);
  });
 };

 try {
  // 1. Debounced cancellation: rapidly changing navFilter before 180ms elapses only dispatches the final query.
  let resolveInitial = null;
  nextReply = () => new Promise(resolve => {resolveInitial = resolve;});
  await mount({navFilter: 'laun'});
  await act(async () => {await new Promise(r => setTimeout(r, 60));});
  await mount({navFilter: 'launch'});
  await act(async () => {await new Promise(r => setTimeout(r, 60));});
  await mount({navFilter: 'launch checklist'});
  assert.equal(calls.length, 0, 'debounce should cancel intermediate keystrokes');
  await act(async () => {await new Promise(r => setTimeout(r, 220));});
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, 'chats.search');
  assert.deepEqual(calls[0].args, {
   query: 'launch checklist',
   scope: 'workspace',
   workspaceId: 'ws-alpha',
   workspace: '/alpha',
   offset: 0,
   limit: 20,
   includeArchived: false,
   includeChildren: false,
  });

  // 2. Render content match + coverage.notice + offset pagination + workspacePath fallback + epoch timestamp
  await act(async () => {
   resolveInitial({
    accepted: true,
    result: {
     query: 'launch checklist',
     scope: 'workspace',
     workspaceId: 'ws-alpha',
     items: [
      {
       sessionId: 'chat-1',
       title: 'Release readiness',
       workspaceId: 'ws-alpha',
       workspaceName: null,
       workspacePath: '/alpha',
       matchKind: 'content',
       snippet: 'Updated the launch checklist before cutting the release.',
       messageId: 'msg-42',
       messageRole: 'assistant',
       matchedAt: nowSeconds - 3600,
       updatedAt: nowSeconds - 7200,
       archived: false,
      },
     ],
     total: 2,
     nextOffset: 1,
     coverage: {
      complete: false,
      indexedSessions: 3,
      totalSessions: 10,
      unindexedSessions: 7,
      indexingInProgress: false,
      notice: '3 of 10 chats indexed. Refresh to search all message content.',
     },
    },
   });
  });

  const text = renderedText(tree.root);
  assert.match(text, /1 of 2 matches shown/);
  assert.match(text, /3 of 10 chats indexed\. Refresh to search all message content\./);
  assert.match(text, /Release readiness/);
  assert.match(text, /Content match · Assistant/);
  assert.match(text, /\/alpha/);
  assert.match(text, /1h/);
  const timeEl = tree.root.findByType('time');
  assert.equal(timeEl.props.dateTime, new Date((nowSeconds - 3600) * 1000).toISOString());

  // 3. Clicking a message hit dispatches message.reveal
  const hitButton = tree.root.findAllByType('button').find(b => b.props.className === 'a-chat-search-hit');
  assert.ok(hitButton);
  await act(async () => {hitButton.props.onClick();});
  assert.equal(calls.at(-1).action, 'message.reveal');
  assert.deepEqual(calls.at(-1).args, {sessionId: 'chat-1', messageId: 'msg-42'});
  assert.deepEqual(calls.at(-1).meta, {propagateError: true});

  // 4. Load more uses nextOffset and renders title-only + both matches
  nextReply = {
   accepted: true,
   result: {
    query: 'launch checklist',
    scope: 'workspace',
    workspaceId: 'ws-alpha',
    items: [
     {
      sessionId: 'chat-2',
      title: 'Launch checklist template',
      workspaceId: 'ws-alpha',
      workspaceName: 'Alpha Workspace',
      workspacePath: '/alpha',
      matchKind: 'title',
      snippet: 'Launch checklist template',
      messageId: null,
      messageRole: null,
      matchedAt: null,
      updatedAt: nowSeconds - 120,
      archived: false,
     },
    ],
    total: 2,
    nextOffset: null,
    coverage: {
     complete: false,
     indexedSessions: 3,
     totalSessions: 10,
     unindexedSessions: 7,
     indexingInProgress: false,
     notice: '3 of 10 chats indexed. Refresh to search all message content.',
    },
   },
  };
  const loadMore = tree.root.findAllByType('button').find(b => renderedText(b) === 'Load more results');
  assert.ok(loadMore);
  await act(async () => {loadMore.props.onClick();});
  assert.equal(calls.at(-1).action, 'chats.search');
  assert.equal(calls.at(-1).args.offset, 1);
  assert.match(renderedText(tree.root), /2 matches found/);
  assert.match(renderedText(tree.root), /Title match/);

  // Clicking a title-only hit dispatches session.select
  const titleHit = tree.root.findAllByType('button').find(b => b.props['data-session-id'] === 'chat-2');
  assert.ok(titleHit);
  await act(async () => {titleHit.props.onClick();});
  assert.deepEqual(modelActs.at(-1), {action: 'session.select', args: {id: 'chat-2'}});

  // 5. Switch to All workspaces -> empty result with incomplete coverage must NOT claim chat does not exist,
  //    and clicking Refresh index dispatches recall.refresh then re-runs chats.search.
  nextReply = {
   accepted: true,
   result: {
    query: 'launch checklist',
    scope: 'all',
    workspaceId: null,
    items: [],
    total: 0,
    nextOffset: null,
    coverage: {
     complete: false,
     indexedSessions: 3,
     totalSessions: 10,
     unindexedSessions: 7,
     indexingInProgress: false,
     notice: '3 of 10 chats indexed. Refresh to search all message content.',
    },
   },
  };
  const allWorkspacesButton = tree.root.findAllByType('button').find(b => renderedText(b) === 'All workspaces');
  assert.ok(allWorkspacesButton);
  await act(async () => {allWorkspacesButton.props.onClick();});
  await act(async () => {await new Promise(r => setTimeout(r, 220));});
  assert.equal(calls.at(-1).action, 'chats.search');
  assert.equal(calls.at(-1).args.scope, 'all');
  assert.equal(calls.at(-1).args.workspaceId, undefined);
  assert.equal(calls.at(-1).args.workspace, undefined);
  const incompleteEmptyText = renderedText(tree.root);
  assert.match(incompleteEmptyText, /No indexed matches yet/);
  assert.match(incompleteEmptyText, /may still exist/);
  assert.doesNotMatch(incompleteEmptyText, /No saved message matches/);

  // Click one-click Refresh index -> dispatches recall.refresh and re-queries chats.search
  const scriptedReplies = [
   {accepted: true, result: {status: 'ready', indexed: 10, total: 10}},
   {
    accepted: true,
    result: {
     items: [
      {
       sessionId: 'chat-3',
       title: 'Launch checklist retro',
       workspaceId: 'ws-beta',
       workspaceName: 'Beta Workspace',
       workspacePath: '/beta',
       matchKind: 'both',
       snippet: 'Final launch checklist signoff from beta workspace.',
       messageId: 'beta-m-9',
       messageRole: 'user',
       matchedAt: nowSeconds - 300,
       updatedAt: nowSeconds - 300,
       archived: false,
      },
     ],
     total: 1,
     nextOffset: null,
     coverage: {complete: true, indexedSessions: 10, totalSessions: 10, unindexedSessions: 0, indexingInProgress: false, notice: null},
    },
   },
  ];
  nextReply = () => {
   nextReply = () => Promise.resolve(scriptedReplies.shift());
   return Promise.resolve(scriptedReplies.shift());
  };
  const refreshButton = tree.root.findAllByType('button').find(b => b.props['data-action'] === 'recall.refresh');
  assert.ok(refreshButton);
  await act(async () => {await refreshButton.props.onClick();});
  nextReply = null;
  assert.equal(calls.at(-2).action, 'recall.refresh');
  assert.deepEqual(calls.at(-2).args, {});
  assert.equal(calls.at(-1).action, 'chats.search');
  const refreshedText = renderedText(tree.root);
  assert.match(refreshedText, /Launch checklist retro/);
  assert.match(refreshedText, /Title & content \u00b7 You/);
  assert.doesNotMatch(refreshedText, /Refresh index/);

  // 6. Stale out-of-order response cannot overwrite a newer query's results
  let resolveFirst = null;
  let resolveSecond = null;
  nextReply = () => new Promise(resolve => {resolveFirst = resolve;});
  await mount({navFilter: 'first query'});
  await act(async () => {await new Promise(r => setTimeout(r, 220));});
  nextReply = () => new Promise(resolve => {resolveSecond = resolve;});
  await mount({navFilter: 'second query'});
  await act(async () => {await new Promise(r => setTimeout(r, 220));});
  await act(async () => {
   resolveSecond({
    accepted: true,
    result: {
     query: 'second query',
     scope: 'all',
     items: [{sessionId: 'chat-new', matchKind: 'title', title: 'Fresh Second Result'}],
     total: 1,
     nextOffset: null,
     coverage: {complete: true, indexedSessions: 10, totalSessions: 10, unindexedSessions: 0, indexingInProgress: false, notice: null},
    },
   });
  });
  await act(async () => {
   resolveFirst({
    accepted: true,
    result: {
     query: 'first query',
     scope: 'all',
     items: [{sessionId: 'chat-old', matchKind: 'title', title: 'Stale First Result'}],
     total: 1,
     nextOffset: null,
     coverage: {complete: true, indexedSessions: 10, totalSessions: 10, unindexedSessions: 0, indexingInProgress: false, notice: null},
    },
   });
  });
  const finalText = renderedText(tree.root);
  assert.match(finalText, /Fresh Second Result/);
  assert.doesNotMatch(finalText, /Stale First Result/);
 } finally {
  await act(async () => {tree?.unmount();});
 }
});

const COMPLETE = {complete: true};
const INCOMPLETE = {complete: false, notice: 'Some chats are not indexed yet.'};
const found = (items = [], extra = {}) => ({accepted: true, result: {items, total: items.length, nextOffset: null, coverage: COMPLETE, ...extra}});
const hit = (sessionId, extra = {}) => ({sessionId, title: `Title ${sessionId}`, matchKind: 'title', ...extra});
const sleep = ms => act(async () => {await new Promise(r => setTimeout(r, ms));});
const settle = () => sleep(220);
const poll = () => sleep(800);

// Every command stays pending until the test answers it, in any order.
async function mounted(run, {navFilter = 'alpha', onModelAct, page: catalogPage} = {}) {
 const calls = [], modelActs = [], revealErrors = [];
 const dispatch = (action, args, meta) => new Promise((resolve, reject) => calls.push({action, args, meta, resolve, reject}));
 const workspace = {id: 'ws-alpha', name: 'Alpha', path: '/alpha'};
 const model = {
  host: 'host-1',
  workspace,
  state: {settings: {workspace: '/alpha'}, workspaces: [workspace]},
  act: async (action, args) => {
   modelActs.push({action, args});
   return onModelAct ? onModelAct(action, args) : {accepted: true};
  },
 };
 const page = catalogPage || {items: [], total: 0, pages: 1, scope: {section: 'search'}, activityCounts: {}};
 let tree;
 const render = async (filter, props = {}) => {
  const element = React.createElement(ChatSearch, {
   page, model, view: {navFilter: filter, navChatScope: 'workspace'}, viewAct: async () => ({accepted: true}), now: 1000,
   dispatch, activeWorkspace: workspace, onRevealError: error => revealErrors.push(error.message), ...props,
  });
  await act(async () => {if (tree) tree.update(element); else tree = create(element);});
 };
 const buttons = () => tree.root.findAllByType('button');
 const f = {
  calls, modelActs, revealErrors, render,
  root: () => tree.root,
  section: () => tree.root.findByProps({className: 'a-chat-search-section'}),
  text: () => renderedText(f.section()),
  // findByProps throws unless the catalog summary is the only status region.
  catalog: () => renderedText(tree.root.findByProps({role: 'status'})),
  count: () => renderedText(tree.root.findByProps({className: 'a-chat-search-count'})),
  alerts: () => tree.root.findAllByProps({role: 'alert'}).map(renderedText),
  hits: () => buttons().filter(b => b.props.className === 'a-chat-search-hit').map(b => b.props['data-session-id']),
  button: label => buttons().find(b => renderedText(b).trim() === label),
  refreshButton: () => buttons().find(b => b.props['data-action'] === 'recall.refresh'),
  archiveCheckbox: () => tree.root.findByProps({type: 'checkbox'}),
  click: async button => {assert.ok(button, 'button is rendered'); await act(async () => {button.props.onClick();});},
  clickHit: async id => f.click(buttons().find(b => b.props['data-session-id'] === id)),
  reply: async (index, value) => act(async () => {calls[index].resolve(value);}),
  fail: async (index, message) => act(async () => {calls[index].reject(Error(message));}),
  actions: () => calls.map(call => call.action),
  unmount: async () => {if (tree) await act(async () => {tree.unmount();}); tree = null;},
 };
 try {
  await render(navFilter);
  await run(f);
 } finally {
  await f.unmount();
 }
}

test('before the first confirmed response the view is neutral and claims no absence', () => mounted(async f => {
 for (const expected of [0, 1]) {
  assert.equal(f.calls.length, expected);
  assert.equal(f.count(), 'Searching saved chats\u2026 in Alpha');
  assert.doesNotMatch(f.text(), /0 matches|No saved message matches|No indexed matches/);
  await settle();
 }
 assert.deepEqual(f.calls[0].meta, {propagateError: true});
 await f.reply(0, found());
 assert.equal(f.count(), '0 matches found in Alpha');
 assert.match(f.text(), /No saved message matches/);
}));

test('missing coverage is incomplete and zero matches stay qualified', () => mounted(async f => {
 await settle();
 await f.reply(0, {accepted: true, result: {items: [], total: 0, nextOffset: null}});
 assert.equal(f.count(), 'No indexed matches yet in Alpha');
 assert.match(f.text(), /No indexed matches yet for/);
 assert.match(f.text(), /Content indexing is incomplete/);
 assert.doesNotMatch(f.text(), /No saved message matches|0 matches/);
 assert.ok(f.refreshButton());
}));

for (const [label, answer, expected] of [
 ['undefined', f => f.reply(0, undefined), /not confirmed/],
 ['unaccepted', f => f.reply(0, {result: {items: []}}), /not confirmed/],
 ['unreadable', f => f.reply(0, {accepted: true, result: {items: 'many'}}), /unreadable/],
 ['thrown', f => f.fail(0, 'Network down'), /Network down/],
]) test(`a ${label} search receipt fails visibly`, () => mounted(async f => {
 await settle();
 await answer(f);
 assert.equal(f.count(), 'Search failed in Alpha');
 assert.equal(f.catalog(), '0 chats found', 'the catalog is unaffected');
 assert.match(f.alerts().join(' '), expected);
 assert.doesNotMatch(f.text(), /No saved message matches|0 matches/);
}));

test('changing scope during the debounce sends only the current request', () => mounted(async f => {
 await sleep(60);
 await f.click(f.button('All workspaces'));
 await settle();
 assert.equal(f.calls.length, 1);
 assert.equal(f.calls[0].args.scope, 'all');
 assert.equal('workspaceId' in f.calls[0].args, false);
 assert.equal('workspace' in f.calls[0].args, false);
}));

test('a changed query, scope or archive choice immediately hides old rows and pagination', () => mounted(async f => {
 await settle();
 await f.reply(0, found([hit('old')], {total: 3, nextOffset: 1}));
 assert.deepEqual(f.hits(), ['old']);
 assert.ok(f.button('Load more results'));
 await f.render('alpha beta');
 assert.deepEqual(f.hits(), []);
 assert.equal(f.button('Load more results'), undefined);
 assert.equal(f.count(), 'Searching saved chats\u2026 in Alpha');
 await settle();
 await f.reply(1, found([hit('new')], {total: 2, nextOffset: 1}));
 await f.click(f.button('All workspaces'));
 assert.deepEqual(f.hits(), []);
 assert.equal(f.button('Load more results'), undefined);
 await settle();
 await f.reply(2, found([hit('everywhere')], {total: 2, nextOffset: 1}));
 await f.click(f.button('This workspace'));
 assert.deepEqual(f.hits(), []);
 await settle();
 await f.reply(3, found([hit('current')], {total: 2, nextOffset: 1}));
 await act(async () => {f.archiveCheckbox().props.onChange({target: {checked: true}});});
 assert.deepEqual(f.hits(), []);
 assert.equal(f.button('Load more results'), undefined);
 await settle();
 assert.equal(f.calls[4].args.includeArchived, true);
 await f.reply(2, found([hit('duplicate-answer')]));
 assert.deepEqual(f.hits(), []);
}));

test('\'Clear filters\' resets the archive choice and drops archived rows and offsets at once', () => mounted(async f => {
 const patches = [];
 const viewAct = async (action, args) => {patches.push(args.patch); return {accepted: true};};
 const show = view => f.render('alpha', {view: {navFilter: 'alpha', ...view}, viewAct});
 await show({navArchive: 'archived'});
 await settle();
 assert.equal(f.calls.at(-1).args.includeArchived, true);
 await f.reply(0, found([hit('old-archived', {archived: true})], {total: 2, nextOffset: 1}));
 assert.deepEqual(f.hits(), ['old-archived']);

 await f.click(f.button('Clear filters'));
 assert.equal(patches.at(-1).navArchive, 'active');
 // The host has not applied the view change yet.
 assert.equal(f.archiveCheckbox().props.checked, false);
 assert.deepEqual(f.hits(), []);
 assert.equal(f.button('Load more results'), undefined);
 assert.equal(f.count(), 'Searching saved chats\u2026');

 await show({navArchive: 'active'});
 await settle();
 assert.equal(f.calls.length, 2);
 assert.equal(f.calls[1].args.includeArchived, false);
 assert.equal(f.calls[1].args.offset, 0);
}));

test('\'Clear filters\' resets a ticked archive box when the archive view was already active', () => mounted(async f => {
 const show = () => f.render('alpha', {view: {navFilter: 'alpha', navArchive: 'active', navStatusFilter: 'working'}});
 await show();
 await act(async () => {f.archiveCheckbox().props.onChange({target: {checked: true}});});
 await settle();
 assert.equal(f.calls.at(-1).args.includeArchived, true);
 await f.reply(f.calls.length - 1, found([hit('old-archived', {archived: true})], {total: 2, nextOffset: 1}));

 await f.click(f.button('Clear filters'));
 assert.equal(f.archiveCheckbox().props.checked, false);
 assert.deepEqual(f.hits(), []);
 assert.equal(f.button('Load more results'), undefined);
 await settle();
 assert.equal(f.calls.at(-1).args.includeArchived, false);
}));

test('\'Clear filters\' on the name list also resets the next saved search', () => mounted(async f => {
 const show = navFilter => f.render(navFilter, {view: {navFilter, navStatusFilter: 'working'}});
 await show('alpha');
 await act(async () => {f.archiveCheckbox().props.onChange({target: {checked: true}});});
 await show('');
 await f.click(f.button('Clear filters'));
 await show('beta');
 assert.equal(f.archiveCheckbox().props.checked, false);
 await settle();
 assert.equal(f.calls.at(-1).args.includeArchived, false);
}));

test('an outside archive view change updates the archive choice and hides old rows at once', () => mounted(async f => {
 const show = navArchive => f.render('alpha', {view: {navFilter: 'alpha', navArchive}});
 await settle();
 await f.reply(0, found([hit('active-only')], {total: 2, nextOffset: 1}));
 for (const [navArchive, includeArchived] of [['all', true], ['active', false], ['archived', true], ['active', false]]) {
  await show(navArchive);
  assert.equal(f.archiveCheckbox().props.checked, includeArchived, navArchive);
  assert.deepEqual(f.hits(), []);
  assert.equal(f.button('Load more results'), undefined);
  await settle();
  assert.equal(f.calls.at(-1).args.includeArchived, includeArchived);
  assert.equal(f.calls.at(-1).args.offset, 0);
  await f.reply(f.calls.length - 1, found([hit(`rows-${navArchive}`)], {total: 2, nextOffset: 1}));
 }
}));

test('an in-flight "Load more" cannot mix into a newer search, and uses the captured request', () => mounted(async f => {
 await settle();
 await f.reply(0, found([hit('one')], {total: 2, nextOffset: 1}));
 await f.click(f.button('Load more results'));
 assert.deepEqual(f.calls[1].args, {...f.calls[0].args, offset: 1});
 await f.render('gamma');
 await settle();
 await f.reply(2, found([hit('gamma-hit')]));
 await f.reply(1, found([hit('stale-two')]));
 assert.deepEqual(f.hits(), ['gamma-hit']);
}));

test('a failed "Load more" keeps rows and retries the same page', () => mounted(async f => {
 await settle();
 await f.reply(0, found([hit('one')], {total: 2, nextOffset: 1}));
 await f.click(f.button('Load more results'));
 await f.fail(1, 'Page unavailable');
 assert.deepEqual(f.hits(), ['one']);
 await f.click(f.button('Try again'));
 assert.equal(f.calls[2].args.offset, 1);
 await f.reply(2, found([hit('two')], {total: 2}));
 assert.deepEqual(f.hits(), ['one', 'two']);
}));

test('an empty query sends nothing', () => mounted(async f => {
 await settle();
 await f.render('   ');
 await settle();
 assert.equal(f.calls.length, 0);
 assert.equal(f.button('All workspaces'), undefined, 'saved-search options stay out of the way');
 assert.equal(f.root().findAllByProps({className: 'a-chat-search-section'}).length, 0);
 assert.equal(f.catalog(), '0 chats found');
}, {navFilter: ''}));

test('recall.refresh polls sessionless status and re-runs the current query', () => mounted(async f => {
 await settle();
 await f.reply(0, found([], {coverage: INCOMPLETE}));
 await f.click(f.refreshButton());
 assert.equal(f.calls[1].action, 'recall.refresh');
 assert.deepEqual(f.calls[1].args, {});
 assert.deepEqual(f.calls[1].meta, {propagateError: true});
 await f.reply(1, {accepted: true, result: {status: 'indexing'}});
 assert.equal(f.refreshButton().props.disabled, true);
 assert.equal(f.calls.length, 2, 'the status read waits for the interval');
 await poll();
 assert.equal(f.calls[2].action, 'recall.status');
 assert.deepEqual(f.calls[2].args, {});
 assert.deepEqual(f.calls[2].meta, {propagateError: true, feedback: false});
 // The query changes while indexing continues.
 await f.render('newer words');
 await settle();
 await f.reply(3, found([], {coverage: INCOMPLETE}));
 await f.reply(2, {accepted: true, result: {status: 'indexing'}});
 await poll();
 await f.reply(4, {accepted: true, result: {status: 'ready'}});
 assert.equal(f.calls[5].action, 'chats.search');
 assert.equal(f.calls[5].args.query, 'newer words');
 await f.reply(5, found([hit('indexed-now')]));
 assert.deepEqual(f.hits(), ['indexed-now']);
 assert.deepEqual(f.alerts(), []);
 await poll();
 assert.equal(f.calls.length, 6, 'polling stops once indexing finishes');
}));

for (const [status, expected] of [['failed', /update failed/], ['partial', /partly updated/], ['interrupted', /interrupted/]])
 test(`a ${status} index update is surfaced and the query still re-runs`, () => mounted(async f => {
  await settle();
  await f.reply(0, found([], {coverage: INCOMPLETE}));
  await f.click(f.refreshButton());
  await f.reply(1, {accepted: true, result: {status}});
  assert.match(f.alerts().join(' '), expected);
  assert.equal(f.calls[2].action, 'chats.search');
  await f.reply(2, found([], {coverage: INCOMPLETE}));
  assert.match(f.alerts().join(' '), expected);
 }));

for (const [label, answer] of [['unconfirmed', undefined], ['statusless', {accepted: true, result: {}}], ['refused', {accepted: false, error: 'Indexer refused'}]])
 for (const stage of ['recall.refresh', 'recall.status']) test(`an ${label} ${stage} receipt fails visibly`, () => mounted(async f => {
  await settle();
  await f.reply(0, found([], {coverage: INCOMPLETE}));
  await f.click(f.refreshButton());
  if (stage === 'recall.status') {
   await f.reply(1, {accepted: true, result: {status: 'indexing'}});
   await poll();
  }
  await f.reply(f.calls.length - 1, answer);
  assert.equal(f.calls.at(-1).action, 'chats.search', 'the current query is read again');
  assert.match(f.alerts().join(' '), /not confirmed|could not be read|Indexer refused/);
  assert.equal(f.calls.filter(call => call.action === stage).length, 1);
 }));

for (const stop of ['unmount', 'query clear']) for (const stage of ['waiting', 'in flight'])
 test(`${stop} cancels index polling while ${stage}`, () => mounted(async f => {
  await settle();
  await f.reply(0, found([], {coverage: INCOMPLETE}));
  await f.click(f.refreshButton());
  if (stage === 'waiting') await f.reply(1, {accepted: true, result: {status: 'indexing'}});
  if (stop === 'unmount') await f.unmount(); else await f.render('');
  if (stage === 'in flight') await f.reply(1, {accepted: true, result: {status: 'indexing'}});
  await poll();
  assert.deepEqual(f.actions(), ['chats.search', 'recall.refresh']);
 }));

const message = hit('chat-9', {matchKind: 'content', messageId: 'm-9'});

test('an accepted message.reveal sends only the target and does not select separately', () => mounted(async f => {
 await settle();
 await f.reply(0, found([message]));
 await f.clickHit('chat-9');
 assert.deepEqual(f.calls[1].args, {sessionId: 'chat-9', messageId: 'm-9'});
 await f.reply(1, {accepted: true});
 assert.deepEqual(f.modelActs, []);
 assert.deepEqual(f.alerts(), []);
}));

for (const [label, answer] of [
 ['rejected', f => f.fail(1, 'Message no longer exists')],
 ['refused', f => f.reply(1, {accepted: false, error: 'Message no longer exists'})],
 ['unconfirmed', f => f.reply(1, undefined)],
]) test(`a ${label} message.reveal shows an alert and falls back to opening the chat`, () => mounted(async f => {
 await settle();
 await f.reply(0, found([message]));
 await f.clickHit('chat-9');
 await answer(f);
 assert.deepEqual(f.modelActs, [{action: 'session.select', args: {id: 'chat-9'}}]);
 assert.match(f.alerts().join(' '), /Could not jump to that message/);
 assert.equal(f.revealErrors.length, 1);
 assert.match(f.revealErrors[0], /chat was opened instead/);
}));

test('a failed fallback keeps the problem on the search view', () => mounted(async f => {
 await settle();
 await f.reply(0, found([message]));
 await f.clickHit('chat-9');
 await f.fail(1, 'Gone');
 assert.match(f.alerts().join(' '), /or open the chat\. Chat is unavailable/);
 assert.deepEqual(f.revealErrors, []);
}, {onModelAct: async () => {throw Error('Chat is unavailable');}}));

for (const newer of ['another result', 'a new query', 'unmount'])
 test(`a late reveal failure does not navigate after ${newer}`, () => mounted(async f => {
  await settle();
  await f.reply(0, found([message, hit('chat-title')]));
  await f.clickHit('chat-9');
  if (newer === 'another result') await f.clickHit('chat-title');
  else if (newer === 'a new query') await f.render('different');
  else await f.unmount();
  await f.fail(1, 'Too late');
  assert.deepEqual(f.modelActs.map(row => row.args.id), newer === 'another result' ? ['chat-title'] : []);
  assert.deepEqual(f.revealErrors, []);
 }));

test('All chats searches every workspace by default; a workspace view starts there', () => mounted(async f => {
 const pressed = () => ['This workspace', 'All workspaces'].map(label => f.button(label).props['aria-pressed']);
 await f.render('alpha', {view: {navFilter: 'alpha', navChatScope: 'all'}});
 await settle();
 assert.deepEqual(pressed(), [false, true]);
 assert.equal(f.calls.at(-1).args.scope, 'all');
 assert.equal('workspaceId' in f.calls.at(-1).args, false);
 assert.equal('workspace' in f.calls.at(-1).args, false);
 // One click narrows the same query to the current workspace, and the choice sticks.
 await f.click(f.button('This workspace'));
 await settle();
 assert.equal(f.calls.at(-1).args.scope, 'workspace');
 assert.equal(f.calls.at(-1).args.workspaceId, 'ws-alpha');
 await f.render('beta', {view: {navFilter: 'beta', navChatScope: 'all'}});
 await settle();
 assert.deepEqual(pressed(), [true, false]);
 assert.equal(f.calls.at(-1).args.scope, 'workspace');
}, {navFilter: ''}));

test('a typed query keeps the catalog list and filters, with saved message matches added below', () => {
 const chat = {id: 'chat-named', title: 'Alpha plan', workspaceId: 'ws-alpha', workspace: '/alpha', recentActivityAt: 900};
 const catalogPage = {items: [chat], total: 1, pages: 1, index: 0, start: 0, end: 1, scope: {section: 'search'}, activityCounts: {}};
 return mounted(async f => {
  const rows = () => f.root().findAll(node => node.type === 'div' && node.props['data-session-id'] === 'chat-named');
  const intact = () => {
   assert.equal(f.catalog(), '1 chat found');
   assert.equal(rows().length, 1);
   assert.equal(f.root().findAllByProps({'aria-label': 'Search results'}).length, 1);
   assert.equal(f.root().findAllByType('details').length, 1);
   assert.equal(f.root().findAllByProps({'aria-label': 'Sort conversations'}).length, 1);
  };
  intact();
  await settle();
  intact();
  await f.reply(0, found([hit('chat-content', {matchKind: 'content', messageId: 'm-1', snippet: 'alpha in a message'})]));
  intact();
  assert.equal(f.count(), '1 match found in Alpha');
  assert.deepEqual(f.hits(), ['chat-content']);
  assert.equal(f.section().props['aria-label'], 'Saved message matches');
  const order = f.root().findAll(node => node.props['aria-label'] === 'Search results' || node.props.className === 'a-chat-search-section');
  assert.deepEqual(order.map(node => node.props.className || 'catalog'), ['catalog', 'a-chat-search-section']);
  assert.equal(f.section().findAll(node => node.type === 'button' && /^Clear/.test(renderedText(node))).length, 0);
  await f.render('alpha p');
  await settle();
  await f.fail(1, 'Network down');
  intact();
  assert.match(f.alerts().join(' '), /Network down/);
 }, {page: catalogPage});
});
