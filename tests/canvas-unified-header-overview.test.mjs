import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { create } from 'react-test-renderer';
import { createServer } from 'vite';

const server = await createServer({
 server: { middlewareMode: true, hmr: false },
 appType: 'custom',
 optimizeDeps: { noDiscovery: true, include: [] },
});
const { AgentCanvas } = await server.ssrLoadModule('/src/shell-panels.jsx');
const { ChatOverview } = await server.ssrLoadModule('/src/work-overview.jsx');
const { CanvasTabs } = await server.ssrLoadModule('/src/canvas-library.jsx');
const { developerModePreference } = await server.ssrLoadModule('/src/developer-mode.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
test.after(() => server.close());

const textOf = node => (typeof node === 'string' ? node : Array.isArray(node) ? node.map(textOf).join('') : node?.children ? textOf(node.children) : '');

function baseCanvasState(overrides = {}) {
 return {
  selectedSessionId: 'chat-1',
  selectedWorkspaceId: 'ws-1',
  instanceBranding: { name: 'Amplifier · Thinkstation', defaultName: 'Amplifier · Thinkstation' },
  workspaces: [{ id: 'ws-1', name: 'amplifier', path: '/work/amplifier', available: true }],
  sessions: [{
   id: 'chat-1',
   title: 'Canvas design',
   status: 'idle',
   workspace: '/work/amplifier',
   bundle: 'work-amp-dev',
   agentSummary: {
    participants: [
     { id: 'brian', name: 'Brian', kind: 'human', meta: 'Person' },
     {
      id: 'amplifier-work',
      name: 'Amplifier (Work)',
      kind: 'agent',
      meta: 'Primary',
      subagents: [{ id: 'explorer', name: 'Explorer', runs: 2 }],
     },
    ],
   },
  }],
  view: { canvasFocused: false, canvasControlsExpanded: false, canvasDraft: {} },
  canvas: {
   open: true,
   id: 'art-1',
   kind: 'markdown',
   title: 'README.md',
   path: '/work/amplifier/README.md',
   content: '# Hello',
   sessionId: 'chat-1',
   workspaceId: 'ws-1',
   revision: 1,
   latestVersion: 1,
   view: {},
  },
  canvasArtifacts: [{
   id: 'art-1',
   kind: 'markdown',
   title: 'README.md',
   path: '/work/amplifier/README.md',
   tabOpen: true,
   sessionId: 'chat-1',
   workspaceId: 'ws-1',
  }],
  canvasWorkspace: {
   views: [{
    viewId: 'primary',
    resourceId: 'art-1',
    resourceRevision: 1,
    generation: 1,
    renderer: 'builtin.canvas.markdown',
    choices: [{ id: 'builtin.canvas.markdown', label: 'Markdown' }],
    available: true,
    versions: [{ version: 1 }],
    latestVersion: 1,
    runningVersion: 1,
    view: {},
   }],
  },
  ...overrides,
 };
}

test('Single unified Canvas header preserves identical right-side icon-only order in Sidebar and Focus modes', async () => {
 const prevDoc = globalThis.document;
 globalThis.document = { addEventListener() {}, removeEventListener() {}, getElementById: () => null, body: { querySelector: () => null } };
 let root;
 try {
  const rightOrder = rootInst => rootInst.root
   .findByProps({ className: 'a-canvas-head-right' })
   .findAllByType('button')
   .map(btn => btn.props['aria-label']);

  const sidebarState = baseCanvasState({ view: { canvasFocused: false, canvasDraft: {} } });
  await act(async () => {
   root = create(React.createElement(AgentCanvas, { state: sidebarState, act: async () => ({ accepted: true }) }));
  });
  const sidebarButtons = rightOrder(root);
  assert.deepEqual(sidebarButtons, [
   'Open file or website in Canvas',
   'Reload canvas preview',
   'View source',
   'Copy canvas content',
   'Download canvas source',
   'More canvas options',
   'Focus canvas',
  ]);
  assert.equal(root.root.findAllByProps({ className: 'a-canvas-artifact-toolbar' }).length, 0);

  const focusState = baseCanvasState({ view: { canvasFocused: true, canvasDraft: {} } });
  await act(async () => {
   root.update(React.createElement(AgentCanvas, { state: focusState, act: async () => ({ accepted: true }) }));
  });
  const focusButtons = rightOrder(root);
  assert.deepEqual(focusButtons, [
   'Open file or website in Canvas',
   'Reload canvas preview',
   'View source',
   'Copy canvas content',
   'Download canvas source',
   'More canvas options',
   'Exit canvas focus',
  ]);

  // Plus dropdown offers Open workspace file and Open website URL
  await act(async () => {
   root.root.findByProps({ 'aria-label': 'Open file or website in Canvas' }).props.onClick();
  });
  const addMenu = root.root.findByProps({ role: 'menu', 'aria-label': 'Open in Canvas' });
  assert.match(textOf(addMenu), /Open workspace file/);
  assert.match(textOf(addMenu), /Open website URL/);
 } finally {
  if (root) await act(async () => root.unmount());
  if (prevDoc === undefined) delete globalThis.document;
  else globalThis.document = prevDoc;
 }
});

test('Canvas tab scroll buttons animate smoothly and respect reduced-motion preferences', async () => {
 const prevWin = globalThis.window;
 const prevDoc = globalThis.document;
 const prevRO = globalThis.ResizeObserver;
 const scrollCalls = [];
 let reduced = false;
 globalThis.window = {
  matchMedia: () => ({ matches: reduced }),
  addEventListener() {},
  removeEventListener() {},
 };
 globalThis.document = {
  getElementById: () => null,
  addEventListener() {},
  removeEventListener() {},
 };
 globalThis.ResizeObserver = class { observe() {} disconnect() {} };
 const strip = {
  scrollLeft: 0,
  clientWidth: 200,
  scrollWidth: 800,
  scrollBy(opts) { scrollCalls.push(opts); this.scrollLeft += opts.left; },
  addEventListener() {},
  removeEventListener() {},
  querySelectorAll: () => [],
  getBoundingClientRect: () => ({ left: 0, right: 200 }),
 };
 let root;
 try {
  await act(async () => {
   root = create(
    React.createElement(CanvasTabs, { state: baseCanvasState(), act: async () => ({ accepted: true }), compact: false }),
    { createNodeMock: el => (el.props.className === 'a-canvas-document-tabs' ? strip : null) },
   );
  });
  await act(async () => {
   root.root.findByProps({ 'aria-label': 'Scroll document tabs right' }).props.onClick();
  });
  assert.deepEqual(scrollCalls[0], { left: 220, behavior: 'smooth' });

  reduced = true;
  await act(async () => {
   root.root.findByProps({ 'aria-label': 'Scroll document tabs left' }).props.onClick();
  });
  assert.deepEqual(scrollCalls[1], { left: -220, behavior: 'auto' });
 } finally {
  if (root) await act(async () => root.unmount());
  if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
  if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
  if (prevRO === undefined) delete globalThis.ResizeObserver; else globalThis.ResizeObserver = prevRO;
 }
});

test('Canvas Overview renders clickable Participants, honors coverage=unknown omission, opens Usage view, and gates Developer section on Developer mode', async () => {
 const calls = [];
 const actFn = async (action, args) => {
  calls.push([action, args]);
  if (action === 'session.inspect') return { accepted: true, result: { historyDirectory: '/home/dev/history', executionDirectory: '/work/amplifier' } };
  return { accepted: true };
 };
 const state = baseCanvasState();
 let root;
 try {
  developerModePreference.set(false);
  await act(async () => {
   root = create(React.createElement(ChatOverview, { state, act: actFn, changeDraft: () => {} }));
  });
  // Participants clickable to jump to ChatSearch filtered by agent
  const subBtn = root.root.findByProps({ 'data-participant-agent': 'explorer' });
  assert.match(textOf(subBtn), /Explorer/);
  assert.match(textOf(subBtn), /×2/);
  await act(async () => { subBtn.props.onClick(); });
  assert.deepEqual(calls.at(-1), ['view.update', {
   patch: {
    workSurface: 'chats',
    navAgentFilter: 'explorer',
    navRecentView: { navAgentFilter: 'explorer' },
   },
  }]);
  // Permissions hidden when 0 decisions, Developer hidden when Dev Mode is off
  assert.equal(root.root.findAllByProps({ 'data-overview-section': 'permissions' }).length, 0);
  assert.equal(root.root.findAllByProps({ 'data-overview-section': 'developer' }).length, 0);

  // Turn Developer mode on -> Developer section appears in same vertical list
  await act(async () => { developerModePreference.set(true); });
  assert.equal(root.root.findAllByProps({ 'data-overview-section': 'developer' }).length, 1);
  assert.match(textOf(root.root.findByProps({ 'data-overview-section': 'developer' })), /work-amp-dev/);

  // Honest omission when agentSummary.coverage === 'unknown'
  const unknownState = baseCanvasState({
   sessions: [{ ...state.sessions[0], agentSummary: { coverage: 'unknown' } }],
  });
  await act(async () => {
   root.update(React.createElement(ChatOverview, { state: unknownState, act: actFn, changeDraft: () => {} }));
  });
  assert.equal(root.root.findAllByProps({ 'data-overview-section': 'participants' }).length, 0);
 } finally {
  developerModePreference.set(false);
  if (root) await act(async () => root.unmount());
 }
});
