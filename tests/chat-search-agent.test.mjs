import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { create } from 'react-test-renderer';
import { createServer } from 'vite';
import {
 buildChatSearchRequest,
 chatSearchAgentCoverageNotice,
 collectAvailableAgents,
 sessionAgentParticipants,
 shouldUseSavedChatSearch,
 unwrapChatSearchReceipt,
} from '../src/chat-search.js';

const server = await createServer({
 server: { middlewareMode: true, hmr: false },
 appType: 'custom',
 optimizeDeps: { noDiscovery: true, include: [] },
});
const { ChatSearch, ChatRow, ChatList } = await server.ssrLoadModule('/src/shell/navigation-components.jsx');
const { ChatFilterTray } = await server.ssrLoadModule('/src/chat-filters.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
test.after(() => server.close());

const textOf = node => (typeof node === 'string' ? node : Array.isArray(node) ? node.map(textOf).join('') : node?.children ? textOf(node.children) : '');

test('chat-search helpers support agent-only search and preserve agentCoverage notices', () => {
 assert.equal(shouldUseSavedChatSearch('', ''), false);
 assert.equal(shouldUseSavedChatSearch('', 'explorer'), true);
 assert.equal(shouldUseSavedChatSearch('hello', ''), true);

 const req = buildChatSearchRequest({ query: '', agent: '  explorer ', scope: 'all' });
 assert.equal('query' in req, false);
 assert.equal(req.query, undefined);
 assert.equal(req.agent, 'explorer');
 assert.equal(req.scope, 'all');
 assert.equal('query' in buildChatSearchRequest({ query: '   ', agent: 'explorer', scope: 'all' }), false);

 const parsed = unwrapChatSearchReceipt({
  accepted: true,
  result: {
   items: [{ sessionId: 's1', title: 'Audit' }],
   total: 1,
   nextOffset: null,
   coverage: { complete: true },
   agentCoverage: { complete: false, notice: '3 older chats lack agent metadata.' },
  },
 });
 assert.equal(parsed.ok, true);
 assert.deepEqual(parsed.payload.agentCoverage, { complete: false, notice: '3 older chats lack agent metadata.' });
 assert.deepEqual(chatSearchAgentCoverageNotice(parsed.payload.agentCoverage), {
  incomplete: true,
  text: '3 older chats lack agent metadata.',
 });

 assert.deepEqual(sessionAgentParticipants({ agentSummary: { coverage: 'unknown' } }), {
  known: false,
  participants: [],
 });
});

test('ChatSearch places Agent side-by-side with Group by, shows dismissible Agent pill, runs agent-only search, and displays role=note agentCoverage notice', async () => {
 const prevTimers = globalThis.setTimeout;
 const searchCalls = [];
 const viewPatches = [];
 const state = {
  view: { navAgentFilter: 'explorer', navFilter: '' },
  sessions: [
   {
    id: 's1',
    title: 'Codebase Map',
    agentSummary: { primary: { id: 'amplifier-work', name: 'Amplifier (Work)', subagents: [{ id: 'explorer', name: 'Explorer', runs: 2 }] } },
   },
  ],
 };
 const agents = collectAvailableAgents(state);
 assert.ok(agents.some(a => a.id === 'explorer' && a.label === 'Explorer'));

 const page = { items: [], total: 0, index: 0, pages: 1, start: 0, end: 0, scope: { mode: 'all' }, activityCounts: {} };
 const model = { state, act: async () => ({ accepted: true }), host: 'h1', draft: {}, setDraft: async () => ({ accepted: true }), choose: () => {} };
 const dispatch = async (action, args) => {
  searchCalls.push([action, args]);
  if (action === 'chats.search') {
   return {
    accepted: true,
    result: {
     items: [{ sessionId: 's1', title: 'Codebase Map', matchKind: 'title' }],
     total: 1,
     nextOffset: null,
     coverage: { complete: true },
     agentCoverage: { complete: false, notice: 'Older sessions before v0.9 may not include participant records.' },
    },
   };
  }
  return { accepted: true };
 };
 const viewAct = async (action, args) => {
  viewPatches.push([action, args]);
  return { accepted: true };
 };

 let root;
 try {
  await act(async () => {
   root = create(React.createElement(ChatSearch, {
    page,
    model,
    view: state.view,
    viewAct,
    now: Date.now() / 1000,
    dispatch,
   }));
  });
  // Side-by-side Group by & Agent inside .a-chat-list-views
  const viewsBar = root.root.findByProps({ className: 'a-chat-list-views' });
  const selects = viewsBar.findAllByType('select');
  assert.equal(selects.length, 2);
  assert.equal(selects[0].props['aria-label'], 'Group conversations');
  assert.equal(selects[1].props['aria-label'], 'Filter conversations by agent');
  assert.equal(selects[1].props.value, 'explorer');

  // Dismissible Agent pill
  const pill = root.root.findByProps({ className: 'a-agent-filter-pill' });
  assert.equal(textOf(pill), 'Agent: Explorer');

  // Wait for debounce to execute agent-only search
  await act(async () => { await new Promise(r => prevTimers(r, 220)); });
  assert.equal(searchCalls.length, 1);
  assert.equal(searchCalls[0][0], 'chats.search');
  assert.equal(searchCalls[0][1].agent, 'explorer');
  assert.equal('query' in searchCalls[0][1], false);

  // role="note" agentCoverage banner visible
  const note = root.root.findByProps({ className: 'a-chat-search-coverage a-chat-search-agent-coverage', role: 'note' });
  assert.match(textOf(note), /Older sessions before v0\.9/);

  // Dismissing pill clears navAgentFilter
  await act(async () => { pill.props.onClick(); });
  assert.equal(viewPatches.at(-1)[1].patch.navAgentFilter, '');
 } finally {
  if (root) await act(async () => root.unmount());
 }
});

test('Sidebar ChatFilterTray exposes Agent selector while ChatRow stays clean with zero agent badges', async () => {
 let root;
 const patches = [];
 const agents = [{ id: 'claude-code', label: 'Claude Code' }];
 try {
  await act(async () => {
   root = create(React.createElement(ChatFilterTray, {
    id: 'tray',
    open: true,
    view: { navAge: '7d', navShowAgentCreated: false, navHidePinned: false, navAgentFilter: '' },
    act: (action, args) => patches.push([action, args]),
    agents,
   }));
  });
  const select = root.root.findByProps({ 'aria-label': 'Filter recent chats by agent' });
  await act(async () => { select.props.onChange({ target: { value: 'claude-code' } }); });
  assert.deepEqual(patches.at(-1), ['view.update', { patch: { navAgentFilter: 'claude-code' } }]);

  // ChatRow itself has zero agent badge chrome
  const rowModel = {
   state: { view: {}, selectedSessionId: 'other' },
   act: async () => ({ accepted: true }),
   draft: {},
   setDraft: async () => ({ accepted: true }),
   choose: () => {},
  };
  await act(async () => {
   root.update(React.createElement(ChatRow, {
    chat: {
     id: 'c1',
     title: 'Clean Row',
     workspace: '/work/a',
     workspaceName: 'a',
     recentActivityAt: 100,
     agentSummary: { primary: { id: 'claude-code', name: 'Claude Code' } },
    },
    model: rowModel,
    now: 200,
    floating: true,
   }));
  });
  assert.doesNotMatch(textOf(root.root), /Claude Code/);
 } finally {
  if (root) await act(async () => root.unmount());
 }
});

test('Sidebar local Agent filter empty state qualifies that only recently loaded chats were filtered', async () => {
 let root;
 const view = { navAgentFilter: 'explorer', navAge: '7d' };
 const state = { view, sessions: [] };
 const page = { items: [], total: 0, unfilteredTotal: 0, index: 0, pages: 1, start: 0, end: 0, scope: { section: 'recent', mode: 'all' }, activityCounts: {} };
 const model = { state, act: async () => ({ accepted: true }), draft: {}, setDraft: async () => ({ accepted: true }), choose: () => {} };
 try {
  await act(async () => {
   root = create(React.createElement(ChatList, { page, model, view, viewAct: model.act, now: 200 }));
  });
  const empty = root.root.findByProps({ className: 'a-nav-empty' });
  assert.equal(textOf(empty), 'No recently loaded chats match this agent — use Search chats for older history.');
 } finally {
  if (root) await act(async () => root.unmount());
 }
});
