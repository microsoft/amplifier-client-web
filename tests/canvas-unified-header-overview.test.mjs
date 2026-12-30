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

test('Outputs & Publishing disclosures stay independent with direct summaries, mount lazily, and stay mounted on 0-artifact chats after draft.delivery clears', async () => {
 const calls = [];
 const actFn = async (action, args) => {
  calls.push([action, args]);
  return { accepted: true, result: {} };
 };
 const zeroArtifactState = baseCanvasState({
  canvas: { open: true, placeholder: true },
  canvasArtifacts: [],
  canvasWorkspace: { views: [] },
  view: { canvasDraft: { library: true, delivery: 'publishing' } },
 });
 let root;
 try {
  await act(async () => {
   root = create(React.createElement(ChatOverview, { state: zeroArtifactState, act: actFn, dispatch: actFn, changeDraft: () => {} }));
  });
  const review = root.root.findByProps({ 'data-overview-section': 'review' });
  const publishing = root.root.findByProps({ 'data-overview-section': 'publishing' });
  assert.equal(review.type, 'details');
  assert.equal(publishing.type, 'details');
  assert.equal(review.children[0].type, 'summary');
  assert.equal(publishing.children[0].type, 'summary');
  assert.match(textOf(review.children[0]), /Outputs & review/);
  assert.match(textOf(publishing.children[0]), /Publishing/);
  assert.equal(review.props.open, false);
  assert.equal(publishing.props.open, true);

  // Clearing draft.delivery on the next frame must NOT unmount the latched disclosures
  const clearedState = {
   ...zeroArtifactState,
   view: { canvasDraft: { library: true, delivery: null, sections: { publishing: true } } },
  };
  await act(async () => {
   root.update(React.createElement(ChatOverview, { state: clearedState, act: actFn, dispatch: actFn, changeDraft: () => {} }));
  });
  assert.equal(root.root.findAllByProps({ 'data-overview-section': 'review' }).length, 1);
  assert.equal(root.root.findAllByProps({ 'data-overview-section': 'publishing' }).length, 1);

  // Lazy mounting: with artifacts present but both disclosures closed, PublishingSettings must NOT fire publishing calls
  calls.length = 0;
  const closedWithArtifacts = baseCanvasState({ view: { canvasDraft: { library: true } } });
  let closedRoot;
  try {
   await act(async () => {
    closedRoot = create(React.createElement(ChatOverview, { state: closedWithArtifacts, act: actFn, dispatch: actFn, changeDraft: () => {} }));
   });
   assert.equal(calls.some(([action]) => action.startsWith('publishing.') || action.startsWith('outputs.')), false);
  } finally {
   if (closedRoot) await act(async () => closedRoot.unmount());
  }
 } finally {
  if (root) await act(async () => root.unmount());
 }
});

test('Overview -> Usage -> existing tab, saved document, workspace file, and website all clear usageView', async () => {
 const prevDoc = globalThis.document;
 globalThis.document = { addEventListener() {}, removeEventListener() {}, getElementById: () => null, body: { querySelector: () => null } };
 const calls = [];
 const actFn = async (action, args) => {
  calls.push([action, args]);
  return { accepted: true };
 };
 const usageState = baseCanvasState({
  view: { canvasFocused: false, canvasControlsExpanded: false, canvasDraft: { library: false, usageView: true } },
  canvasArtifacts: [
   { id: 'art-1', kind: 'markdown', title: 'README.md', path: '/work/amplifier/README.md', tabOpen: true, sessionId: 'chat-1', workspaceId: 'ws-1' },
   { id: 'art-2', kind: 'markdown', title: 'Spec.md', tabOpen: false, sessionId: 'chat-1', workspaceId: 'ws-1' },
  ],
 });
 let root;
 try {
  await act(async () => {
   root = create(React.createElement(AgentCanvas, { state: usageState, act: actFn, dispatch: actFn }));
  });
  assert.equal(root.root.findByProps({ id: 'workspace-canvas' }).props['data-mode'], 'usage');

  // 1. Clicking an existing tab clears usageView
  await act(async () => {
   await root.root.findByProps({ 'data-artifact-id': 'art-1' }).props.onClick();
  });
  assert.ok(calls.some(([a, args]) => a === 'canvas.select' && args.id === 'art-1'));
  assert.ok(calls.some(([a, args]) => a === 'view.update' && args.patch?.canvasDraft?.usageView === false));

  // 2. Picking a closed saved document from the Documents dropdown clears usageView
  calls.length = 0;
  await act(async () => {
   root.root.findByProps({ 'aria-haspopup': 'dialog' }).props.onClick();
  });
  const savedBtn = root.root.findByProps({ 'data-section': 'saved' }).findAllByType('button')[0];
  await act(async () => {
   await savedBtn.props.onClick();
  });
  assert.ok(calls.some(([a, args]) => a === 'canvas.select' && args.id === 'art-2'));
  assert.ok(calls.some(([a, args]) => a === 'view.update' && args.patch?.canvasDraft?.usageView === false));

  // 3. Submitting workspace file form while in Usage view clears usageView
  calls.length = 0;
  const fileOpenState = baseCanvasState({
   view: { canvasFocused: false, canvasControlsExpanded: true, canvasDraft: { library: false, usageView: true, open: true, path: 'README.md' } },
  });
  await act(async () => {
   root.update(React.createElement(AgentCanvas, { state: fileOpenState, act: actFn, dispatch: actFn }));
  });
  await act(async () => {
   await root.root.findByProps({ className: 'a-canvas-file-form' }).props.onSubmit({ preventDefault() {}, currentTarget: { contains: () => false }, nativeEvent: {} });
  });
  assert.ok(calls.some(([a, args]) => a === 'canvas.show' && args.path === 'README.md'));
  assert.ok(calls.some(([a, args]) => a === 'view.update' && args.patch?.canvasDraft?.usageView === false));

  // 4. Submitting website URL form while in Usage view clears usageView
  calls.length = 0;
  const browserOpenState = baseCanvasState({
   view: { canvasFocused: false, canvasControlsExpanded: true, canvasDraft: { library: false, usageView: true, browser: true, url: 'http://localhost:3000' } },
  });
  await act(async () => {
   root.update(React.createElement(AgentCanvas, { state: browserOpenState, act: actFn, dispatch: actFn }));
  });
  await act(async () => {
   await root.root.findByProps({ className: 'a-canvas-address' }).props.onSubmit({ preventDefault() {} });
  });
  assert.ok(calls.some(([a, args]) => a === 'canvas.show' && args.kind === 'browser' && args.url === 'http://localhost:3000'));
  assert.ok(calls.some(([a, args]) => a === 'view.update' && args.patch?.canvasDraft?.usageView === false));
 } finally {
  if (root) await act(async () => root.unmount());
  if (prevDoc === undefined) delete globalThis.document;
  else globalThis.document = prevDoc;
 }
});

test('Header Copy only reports Copied after verified success, surfaces failure cleanly, and supports gif Download', async () => {
 const prevDoc = globalThis.document;
 const prevNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
 globalThis.document = { addEventListener() {}, removeEventListener() {}, getElementById: () => null, body: { querySelector: () => null } };
 Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
 let root;
 try {
  // Unaccepted copy without string content must NOT show Copied and must show an alert
  const noContentState = baseCanvasState({
   canvas: { ...baseCanvasState().canvas, content: undefined },
  });
  await act(async () => {
   root = create(React.createElement(AgentCanvas, {
    state: noContentState,
    act: async () => ({ accepted: false, error: 'Copy blocked' }),
    dispatch: async () => ({ accepted: false, error: 'Copy blocked' }),
   }));
  });
  const copyBtn = () => root.root.findByProps({ className: 'a-icon a-canvas-copy' });
  await act(async () => { await copyBtn().props.onClick(); });
  assert.equal(copyBtn().props['aria-label'], 'Copy canvas content');
  assert.match(textOf(root.root.findByProps({ role: 'alert' })), /Copy blocked/);

  // Accepted copy reports Copied
  await act(async () => {
   root.update(React.createElement(AgentCanvas, {
    state: noContentState,
    act: async () => ({ accepted: true }),
    dispatch: async () => ({ accepted: true }),
   }));
  });
  await act(async () => { await copyBtn().props.onClick(); });
  assert.equal(copyBtn().props['aria-label'], 'Copied');

  // GIF artifact with mediaReference exposes Download button in unified header
  const gifState = baseCanvasState({
   canvas: {
    ...baseCanvasState().canvas,
    kind: 'gif',
    mediaReference: {
     messageId: 'm1',
     item: { id: 'gif-1', sessionId: 'chat-1', version: 1, sha256: 'abc123', filename: 'demo.gif', media: { mimeType: 'image/gif' } },
    },
   },
  });
  await act(async () => {
   root.update(React.createElement(AgentCanvas, { state: gifState, act: async () => ({ accepted: true }), dispatch: async () => ({ accepted: true }) }));
  });
  assert.equal(root.root.findAllByProps({ 'aria-label': 'Download canvas artifact' }).length, 1);
 } finally {
  if (root) await act(async () => root.unmount());
  if (prevDoc === undefined) delete globalThis.document;
  else globalThis.document = prevDoc;
  if (prevNav) Object.defineProperty(globalThis, 'navigator', prevNav);
  else delete globalThis.navigator;
 }
});

test('Overview polish: Copy working directory/workspace path precedence, worker status indicator, and deferred session.inspect when hidden', async () => {
 const prevDoc = globalThis.document;
 const prevNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
 const writes = [];
 globalThis.document = { addEventListener() {}, removeEventListener() {}, getElementById: () => null, body: { querySelector: () => null } };
 Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: { clipboard: { writeText: async text => { writes.push(text); } } },
 });
 const calls = [];
 const actFn = async (action, args) => {
  calls.push([action, args]);
  if (action === 'session.inspect') return { accepted: true, result: { historyDirectory: '/hist', executionDirectory: '/exec' } };
  return { accepted: true };
 };
 let root;
 try {
  // Deferred session.inspect when Developer Mode is On but Overview is hidden (visible=false)
  developerModePreference.set(true);
  const hiddenState = baseCanvasState({
   sessions: [{
    ...baseCanvasState().sessions[0],
    workers: [{ id: 'w1', status: 'working', name: 'Explorer' }, { id: 'w2', status: 'blocked', name: 'Review' }],
   }],
  });
  await act(async () => {
   root = create(React.createElement(ChatOverview, { state: hiddenState, act: actFn, changeDraft: () => {}, visible: false }));
  });
  assert.equal(calls.some(([a]) => a === 'session.inspect'), false, 'session.inspect must not run while Overview is hidden');

  // Active/attention worker indicator appears in Participants
  const indicator = root.root.findByProps({ className: 'a-ov-worker-indicator' });
  assert.match(textOf(indicator), /1 working · 1 needs attention/);

  // Making Overview visible triggers session.inspect
  await act(async () => {
   root.update(React.createElement(ChatOverview, { state: hiddenState, act: actFn, changeDraft: () => {}, visible: true }));
  });
  assert.equal(calls.some(([a]) => a === 'session.inspect'), true);

  // Copy workspace path when only workspace is set, Copy working directory when workingDirectory is set
  await act(async () => {
   root.root.findByProps({ 'aria-label': 'Chat actions' }).props.onClick();
  });
  const menu = () => root.root.findByProps({ role: 'menu', 'aria-label': 'Chat actions' });
  assert.match(textOf(menu()), /Copy workspace path/);
  assert.doesNotMatch(textOf(menu()), /Copy working directory/);

  const withWorkingDir = baseCanvasState({
   sessions: [{ ...baseCanvasState().sessions[0], workingDirectory: '/work/amplifier/wt-1' }],
  });
  await act(async () => {
   root.update(React.createElement(ChatOverview, { state: withWorkingDir, act: actFn, changeDraft: () => {}, visible: true }));
  });
  const wdBtn = menu().findAllByProps({ role: 'menuitem' }).find(n => textOf(n).includes('Copy working directory'));
  assert.ok(wdBtn);
  await act(async () => { await wdBtn.props.onClick(); });
  assert.equal(writes.at(-1), '/work/amplifier/wt-1');
 } finally {
  developerModePreference.set(false);
  if (root) await act(async () => root.unmount());
  if (prevDoc === undefined) delete globalThis.document;
  else globalThis.document = prevDoc;
  if (prevNav) Object.defineProperty(globalThis, 'navigator', prevNav);
  else delete globalThis.navigator;
 }
});

test('Canvas popover keyboard helpers keep Tab/Arrows inside menus and support Search ArrowDown/Up/Enter in Documents dropdown', async () => {
 const { handleCanvasMenuKeyDown, handleCanvasDocsKeyDown } = await server.ssrLoadModule('/src/canvas-popover-focus.js');
 let active = null;
 const makeItem = (name, extra = {}) => ({
  name,
  tabIndex: 0,
  disabled: false,
  closest: () => null,
  getClientRects: () => [{}],
  focus() { active = this; },
  ...extra,
 });
 const m1 = makeItem('m1'), m2 = makeItem('m2'), m3 = makeItem('m3');
 const doc = { get activeElement() { return active; } };
 const menuPanel = { ownerDocument: doc, querySelectorAll: () => [m1, m2, m3] };
 let closedRestore = null;
 const ev = key => ({ key, shiftKey: false, preventDefault() { this.prevented = true; }, stopPropagation() {}, target: active });

 active = m1;
 handleCanvasMenuKeyDown(ev('ArrowDown'), menuPanel, r => { closedRestore = r; });
 assert.equal(active, m2);
 handleCanvasMenuKeyDown(ev('End'), menuPanel, r => { closedRestore = r; });
 assert.equal(active, m3);
 handleCanvasMenuKeyDown(ev('Tab'), menuPanel, r => { closedRestore = r; });
 assert.equal(active, m1, 'Tab wraps cleanly inside menu');
 const shiftTab = { ...ev('Tab'), shiftKey: true };
 handleCanvasMenuKeyDown(shiftTab, menuPanel, r => { closedRestore = r; });
 assert.equal(active, m3, 'Shift+Tab wraps cleanly inside menu');
 handleCanvasMenuKeyDown(ev('Escape'), menuPanel, r => { closedRestore = r; });
 assert.equal(closedRestore, true);

 // Document dropdown: ArrowDown/Up/Enter from search input
 const search = makeItem('search');
 const row1 = makeItem('row1'), row2 = makeItem('row2'), close1 = makeItem('close1');
 const docsPanel = {
  ownerDocument: doc,
  querySelectorAll: sel => (sel.includes('.a-canvas-popover-row') ? [row1, row2] : [search, row1, close1, row2]),
 };
 let selectedFirst = 0;
 active = search;
 handleCanvasDocsKeyDown(ev('ArrowDown'), docsPanel, { searchInput: search, onSelectFirst: () => { selectedFirst++; return true; } });
 assert.equal(active, row1);
 handleCanvasDocsKeyDown(ev('ArrowDown'), docsPanel, { searchInput: search });
 assert.equal(active, row2);
 handleCanvasDocsKeyDown(ev('ArrowUp'), docsPanel, { searchInput: search });
 assert.equal(active, row1);
 handleCanvasDocsKeyDown(ev('ArrowUp'), docsPanel, { searchInput: search });
 assert.equal(active, search);
 handleCanvasDocsKeyDown(ev('Enter'), docsPanel, { searchInput: search, onSelectFirst: () => { selectedFirst++; return true; } });
 assert.equal(selectedFirst, 1);
});
