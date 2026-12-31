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
const { AgentCanvas, CanvasToggle, hasDisposedPrimaryInline, projectDisposedOverview, retainDisposedOverview, useDisposedOverview } = await server.ssrLoadModule('/src/shell-panels.jsx');
const { showingOverview } = await server.ssrLoadModule('/src/panel-layout.jsx');
const { ChatOverview } = await server.ssrLoadModule('/src/work-overview.jsx');
const { ArchiveContext } = await server.ssrLoadModule('/src/archive-feedback.jsx');
const { CanvasTabs } = await server.ssrLoadModule('/src/canvas-library.jsx');
const { useCanvasReading } = await server.ssrLoadModule('/src/canvas-overview-state.jsx');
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

  // 5. Background revision/generation bumps on the SAME canvas.id must NOT clear usageView
  calls.length = 0;
  const steadyUsageState = baseCanvasState({
   view: { canvasFocused: false, canvasControlsExpanded: false, canvasDraft: { library: false, usageView: true } },
  });
  await act(async () => {
   root.update(React.createElement(AgentCanvas, { state: steadyUsageState, act: actFn, dispatch: actFn }));
  });
  assert.equal(calls.some(([a, args]) => a === 'view.update' && args.patch?.canvasDraft?.usageView === false), false, 'Opening Usage on existing artifact must not immediately clear usageView');

  const backgroundRevisionBump = baseCanvasState({
   view: { canvasFocused: false, canvasControlsExpanded: false, canvasDraft: { library: false, usageView: true } },
   canvas: { ...baseCanvasState().canvas, id: 'art-1', revision: 4, latestVersion: 4 },
   canvasWorkspace: {
    views: [{ ...baseCanvasState().canvasWorkspace.views[0], resourceId: 'art-1', resourceRevision: 4, generation: 9 }],
   },
  });
  await act(async () => {
   root.update(React.createElement(AgentCanvas, { state: backgroundRevisionBump, act: actFn, dispatch: actFn }));
  });
  assert.equal(
   calls.some(([a, args]) => a === 'view.update' && args.patch?.canvasDraft?.usageView === false),
   false,
   'Background revision/generation bumps on the same canvas.id must NOT boot the user out of Usage & budget',
  );

  // 6. External artifact open (new canvas.id) clears usageView ONCE without duplicate view.update calls
  const externallyOpenedArtifact = baseCanvasState({
   view: { canvasFocused: false, canvasControlsExpanded: false, canvasDraft: { library: false, usageView: true } },
   canvas: { ...baseCanvasState().canvas, id: 'art-from-transcript', title: 'Report.md', revision: 2 },
   canvasWorkspace: {
    views: [{ ...baseCanvasState().canvasWorkspace.views[0], resourceId: 'art-from-transcript', resourceRevision: 2 }],
   },
  });
  await act(async () => {
   root.update(React.createElement(AgentCanvas, { state: externallyOpenedArtifact, act: actFn, dispatch: actFn }));
  });
  const usageClears = calls.filter(([a, args]) => a === 'view.update' && args.patch?.canvasDraft?.usageView === false && args.patch?.canvasDraft?.library === false);
  assert.equal(usageClears.length, 1, 'External artifact open while usageView is active must clear usageView exactly once');
 } finally {
  if (root) await act(async () => root.unmount());
  if (prevDoc === undefined) delete globalThis.document;
  else globalThis.document = prevDoc;
 }
});

test('Header Copy only reports Copied after verified success, surfaces host rejection without clipboard fallthrough, and supports gif Download', async () => {
 const prevDoc = globalThis.document;
 const prevNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
 const clipboardWrites = [];
 globalThis.document = { addEventListener() {}, removeEventListener() {}, getElementById: () => null, body: { querySelector: () => null } };
 Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: { clipboard: { writeText: async text => { clipboardWrites.push(text); } } },
 });
 let root;
 try {
  // Host-rejected canvas.views.command copy MUST report host error and NOT fall through to clipboard even when canvas.content is a string
  const stringContentState = baseCanvasState();
  await act(async () => {
   root = create(React.createElement(AgentCanvas, {
    state: stringContentState,
    act: async () => ({ accepted: false, error: 'Host rejected copy' }),
    dispatch: async () => ({ accepted: false, error: 'Host rejected copy' }),
   }));
  });
  const copyBtn = () => root.root.findByProps({ className: 'a-icon a-canvas-copy' });
  await act(async () => { await copyBtn().props.onClick(); });
  assert.equal(clipboardWrites.length, 0, 'Must not fall through to local clipboard when canvas.views.command rejects');
  assert.equal(copyBtn().props['aria-label'], 'Copy canvas content');
  assert.match(textOf(root.root.findByProps({ role: 'alert' })), /Host rejected copy/);

  // Accepted copy reports Copied
  await act(async () => {
   root.update(React.createElement(AgentCanvas, {
    state: stringContentState,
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

test('Canvas popover keyboard helpers keep Tab/Arrows inside menus, support Search ArrowDown/Up/Enter, and scrollIntoView overflowing items', async () => {
 const { handleCanvasMenuKeyDown, handleCanvasDocsKeyDown } = await server.ssrLoadModule('/src/canvas-popover-focus.js');
 let active = null;
 const scrollLog = [];
 const makeItem = (name, extra = {}) => ({
  name,
  tabIndex: 0,
  disabled: false,
  closest: () => null,
  getClientRects: () => [{}],
  focus() { active = this; },
  scrollIntoView(opts) { scrollLog.push({ name, opts }); },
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
 assert.deepEqual(scrollLog.at(-1), { name: 'm2', opts: { block: 'nearest', inline: 'nearest' } });
 handleCanvasMenuKeyDown(ev('End'), menuPanel, r => { closedRestore = r; });
 assert.equal(active, m3);
 assert.deepEqual(scrollLog.at(-1), { name: 'm3', opts: { block: 'nearest', inline: 'nearest' } });
 handleCanvasMenuKeyDown(ev('Tab'), menuPanel, r => { closedRestore = r; });
 assert.equal(active, m1, 'Tab wraps cleanly inside menu');
 assert.deepEqual(scrollLog.at(-1), { name: 'm1', opts: { block: 'nearest', inline: 'nearest' } });
 const shiftTab = { ...ev('Tab'), shiftKey: true };
 handleCanvasMenuKeyDown(shiftTab, menuPanel, r => { closedRestore = r; });
 assert.equal(active, m3, 'Shift+Tab wraps cleanly inside menu');
 handleCanvasMenuKeyDown(ev('Escape'), menuPanel, r => { closedRestore = r; });
 assert.equal(closedRestore, true);

 // Overflowing Documents dropdown: ArrowDown/Up/Home/End/Tab all call scrollIntoView({ block: 'nearest', inline: 'nearest' })
 scrollLog.length = 0;
 const search = makeItem('search');
 const rows = Array.from({ length: 15 }, (_, i) => makeItem(`row-${i + 1}`));
 const close1 = makeItem('close1');
 const docsPanel = {
  ownerDocument: doc,
  querySelectorAll: sel => (sel.includes('.a-canvas-popover-row') ? rows : [search, rows[0], close1, ...rows.slice(1)]),
 };
 let selectedFirst = 0;
 active = search;
 handleCanvasDocsKeyDown(ev('ArrowDown'), docsPanel, { searchInput: search, onSelectFirst: () => { selectedFirst++; return true; } });
 assert.equal(active, rows[0]);
 assert.deepEqual(scrollLog.at(-1), { name: 'row-1', opts: { block: 'nearest', inline: 'nearest' } });
 handleCanvasDocsKeyDown(ev('End'), docsPanel, { searchInput: search });
 assert.equal(active, rows[14]);
 assert.deepEqual(scrollLog.at(-1), { name: 'row-15', opts: { block: 'nearest', inline: 'nearest' } });
 handleCanvasDocsKeyDown(ev('ArrowUp'), docsPanel, { searchInput: search });
 assert.equal(active, rows[13]);
 assert.deepEqual(scrollLog.at(-1), { name: 'row-14', opts: { block: 'nearest', inline: 'nearest' } });
 handleCanvasDocsKeyDown(ev('Home'), docsPanel, { searchInput: search });
 assert.equal(active, rows[0]);
 assert.deepEqual(scrollLog.at(-1), { name: 'row-1', opts: { block: 'nearest', inline: 'nearest' } });
 handleCanvasDocsKeyDown(ev('Tab'), docsPanel, { searchInput: search });
 assert.equal(active, close1);
 assert.deepEqual(scrollLog.at(-1), { name: 'close1', opts: { block: 'nearest', inline: 'nearest' } });
 active = rows[0];
 handleCanvasDocsKeyDown(ev('ArrowUp'), docsPanel, { searchInput: search });
 assert.equal(active, search);
 assert.deepEqual(scrollLog.at(-1), { name: 'search', opts: { block: 'nearest', inline: 'nearest' } });
 handleCanvasDocsKeyDown(ev('Enter'), docsPanel, { searchInput: search, onSelectFirst: () => { selectedFirst++; return true; } });
 assert.equal(selectedFirst, 1);
});

test('Opening inspector forms from + menu and More -> version moves focus to the opened input/select', async () => {
 const prevDoc = globalThis.document;
 const prevLoc = globalThis.location;
 const prevWin = globalThis.window;
 const focusedTargets = [];
 const mockInput = id => ({ id, focus() { focusedTargets.push(id); } });
 const fileInput = mockInput('#canvas-file-path');
 const browserInput = mockInput('#canvas-browser-url');
 const versionSelect = mockInput('[aria-label="Artifact version"]');
 const closeBtn = mockInput('[aria-label="Close canvas details"]');
 const inspectorNode = {
  contains: () => false,
  querySelector: sel => {
   if (sel === '#canvas-file-path') return fileInput;
   if (sel === '#canvas-browser-url') return browserInput;
   if (sel === '[aria-label="Artifact version"]') return versionSelect;
   if (sel === '[aria-label="Close canvas details"]') return closeBtn;
   return null;
  },
 };
 globalThis.location = { href: 'http://127.0.0.1/', origin: 'http://127.0.0.1' };
 globalThis.window = {
  addEventListener() {},
  removeEventListener() {},
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
 };
 globalThis.document = {
  activeElement: null,
  addEventListener() {},
  removeEventListener() {},
  getElementById: () => null,
  body: { querySelector: () => null },
 };
 let state = baseCanvasState({
  canvas: { ...baseCanvasState().canvas, kind: 'html' },
  canvasWorkspace: {
   views: [{
    ...baseCanvasState().canvasWorkspace.views[0],
    renderer: 'builtin.canvas.html',
    versions: [{ version: 1 }, { version: 2 }],
    latestVersion: 2,
    runningVersion: 2,
   }],
  },
 });
 let root;
 const actFn = async (action, args) => {
  if (action === 'view.update') {
   state = { ...state, view: { ...state.view, ...args.patch } };
  }
  return { accepted: true };
 };
 try {
  await act(async () => {
   root = create(
    React.createElement(AgentCanvas, { state, act: actFn, dispatch: actFn }),
    { createNodeMock: el => (el.props.id === 'canvas-options' ? inspectorNode : null) },
   );
  });

  // 1. + -> Open workspace file… focuses #canvas-file-path
  await act(async () => {
   root.root.findByProps({ 'aria-label': 'Open file or website in Canvas' }).props.onClick();
  });
  const fileMenuItem = root.root.findByProps({ role: 'menu', 'aria-label': 'Open in Canvas' }).findAllByProps({ role: 'menuitem' })[0];
  await act(async () => { fileMenuItem.props.onClick(); });
  await act(async () => {
   root.update(React.createElement(AgentCanvas, { state, act: actFn, dispatch: actFn }));
  });
  assert.equal(focusedTargets.at(-1), '#canvas-file-path');

  // 2. + -> Open website URL… focuses #canvas-browser-url
  await act(async () => {
   root.root.findByProps({ 'aria-label': 'Open file or website in Canvas' }).props.onClick();
  });
  const urlMenuItem = root.root.findByProps({ role: 'menu', 'aria-label': 'Open in Canvas' }).findAllByProps({ role: 'menuitem' })[1];
  await act(async () => { urlMenuItem.props.onClick(); });
  await act(async () => {
   root.update(React.createElement(AgentCanvas, { state, act: actFn, dispatch: actFn }));
  });
  assert.equal(focusedTargets.at(-1), '#canvas-browser-url');

  // 3. More -> older version on executable HTML opens inspector and focuses Artifact version
  state = { ...state, view: { ...state.view, canvasControlsExpanded: false, canvasDraft: {} } };
  await act(async () => {
   root.update(React.createElement(AgentCanvas, { state, act: actFn, dispatch: actFn }));
  });
  await act(async () => {
   root.root.findByProps({ 'aria-label': 'More canvas options' }).props.onClick();
  });
  const v1Item = root.root.findByProps({ role: 'menu', 'aria-label': 'More canvas options' }).findAllByProps({ role: 'menuitemradio' })[1];
  await act(async () => { v1Item.props.onClick(); });
  await act(async () => {
   root.update(React.createElement(AgentCanvas, { state, act: actFn, dispatch: actFn }));
  });
  assert.equal(focusedTargets.at(-1), '[aria-label="Artifact version"]');
 } finally {
  if (root) await act(async () => root.unmount());
  if (prevDoc === undefined) delete globalThis.document;
  else globalThis.document = prevDoc;
  if (prevLoc === undefined) delete globalThis.location;
  else globalThis.location = prevLoc;
  if (prevWin === undefined) delete globalThis.window;
  else globalThis.window = prevWin;
 }
});

test('Compact folded More-menu actions restore focus to More trigger and announce polite status on Copy content', async () => {
 const prevDoc = globalThis.document;
 const prevWin = globalThis.window;
 const prevRO = globalThis.ResizeObserver;
 let triggerFocusCount = 0;
 const mockTrigger = { focus() { triggerFocusCount += 1; } };
 globalThis.window = {
  addEventListener() {},
  removeEventListener() {},
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
 };
 globalThis.document = {
  activeElement: null,
  addEventListener() {},
  removeEventListener() {},
  getElementById: () => null,
  body: { querySelector: () => null },
 };
 globalThis.ResizeObserver = class {
  constructor(cb) { this.cb = cb; }
  observe() {}
  disconnect() {}
 };
 let root;
 try {
  await act(async () => {
   root = create(
    React.createElement(AgentCanvas, {
     state: baseCanvasState(),
     act: async () => ({ accepted: true }),
     dispatch: async () => ({ accepted: true }),
    }),
    {
     createNodeMock: el => {
      if (el.props.id === 'workspace-canvas' || el.props.className === 'a-canvas-content') {
       return {
        getBoundingClientRect: () => ({ width: 360, height: 700 }),
        querySelector: () => null,
        contains: () => false,
        addEventListener() {},
        removeEventListener() {},
       };
      }
      if (el.props.className === 'a-canvas-popover-anchor') {
       return { querySelector: () => mockTrigger, contains: () => false, closest: () => null, getBoundingClientRect: () => ({ top: 40, bottom: 70, left: 260, right: 304, width: 44, height: 30 }) };
      }
      return null;
     },
    },
   );
  });
  assert.equal(root.root.findByProps({ id: 'workspace-canvas' }).props['data-compact-actions'], 'true');

  // Open More menu -> Copy content -> closes via closeMoreMenu(true), restores trigger focus, announces "Copied to clipboard."
  await act(async () => {
   root.root.findByProps({ 'aria-label': 'More canvas options' }).props.onClick();
  });
  const copyItem = root.root
   .findByProps({ role: 'menu', 'aria-label': 'More canvas options' })
   .findAllByProps({ role: 'menuitem' })
   .find(btn => textOf(btn).includes('Copy content'));
  assert.ok(copyItem, 'Folded Copy content menuitem must exist in compact mode');
  await act(async () => { await copyItem.props.onClick(); });
  assert.equal(triggerFocusCount, 1, 'Activating folded Copy content must restore focus to More canvas options trigger');
  const statusEl = root.root.findByProps({ role: 'status', 'aria-live': 'polite' });
  assert.equal(textOf(statusEl), 'Copied to clipboard.');
 } finally {
  if (root) await act(async () => root.unmount());
  if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
  if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
  if (prevRO === undefined) delete globalThis.ResizeObserver; else globalThis.ResizeObserver = prevRO;
 }
});

test('Settings Canvas tab stays selected when canvas.kind is settings while non-settings tabs deselect under settingsCanvas', async () => {
 const prevDoc = globalThis.document;
 globalThis.document = { addEventListener() {}, removeEventListener() {}, getElementById: () => null, body: { querySelector: () => null } };
 let root;
 try {
  const settingsTabState = baseCanvasState({
   view: { canvasFocused: false, canvasControlsExpanded: false, settingsCanvas: true, canvasDraft: {} },
   canvas: {
    open: true,
    id: 'settings-1',
    kind: 'settings',
    title: 'Settings',
    sessionId: 'chat-1',
    workspaceId: 'ws-1',
    revision: 1,
    latestVersion: 1,
    view: {},
   },
   canvasArtifacts: [
    { id: 'art-1', kind: 'markdown', title: 'README.md', path: '/work/amplifier/README.md', tabOpen: true, sessionId: 'chat-1', workspaceId: 'ws-1' },
    { id: 'settings-1', kind: 'settings', title: 'Settings', tabOpen: true, sessionId: 'chat-1', workspaceId: 'ws-1' },
   ],
  });
  await act(async () => {
   root = create(React.createElement(AgentCanvas, { state: settingsTabState, act: async () => ({ accepted: true }) }));
  });
  const settingsTab = root.root.findByProps({ 'data-artifact-id': 'settings-1' });
  const settingsEntry = root.root.findAllByProps({ className: 'a-canvas-document-entry' })
   .find(node => node.findAllByProps({ 'data-artifact-id': 'settings-1' }).length > 0);
  assert.equal(settingsTab.props['aria-selected'], true, 'Settings Canvas tab must remain aria-selected="true"');
  assert.equal(settingsEntry.props['data-selected'], true, 'Settings Canvas tab entry must remain data-selected="true"');

  const overlayState = baseCanvasState({
   view: { canvasFocused: false, canvasControlsExpanded: false, settingsCanvas: true, canvasDraft: {} },
  });
  await act(async () => {
   root.update(React.createElement(AgentCanvas, { state: overlayState, act: async () => ({ accepted: true }) }));
  });
  const docTab = root.root.findByProps({ 'data-artifact-id': 'art-1' });
  const docEntry = root.root.findAllByProps({ className: 'a-canvas-document-entry' })
   .find(node => node.findAllByProps({ 'data-artifact-id': 'art-1' }).length > 0);
  assert.equal(docTab.props['aria-selected'], false, 'Non-settings document tab must deselect when settingsCanvas overlays it');
  assert.equal(docEntry.props['data-selected'], false, 'Non-settings document tab entry must deselect when settingsCanvas overlays it');
 } finally {
  if (root) await act(async () => root.unmount());
  if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
 }
});

test('Overview Chat actions restores focus to the trigger button when Archive, Pin, or Copy activates', async () => {
 const prevDoc = globalThis.document;
 const prevWin = globalThis.window;
 const prevRO = globalThis.ResizeObserver;
 let focusCalls = [];
 const triggerMock = {
  focus: opts => focusCalls.push(opts),
  closest: () => null,
  getBoundingClientRect: () => ({ top: 40, bottom: 66, left: 260, right: 286, width: 26, height: 26 }),
 };
 globalThis.ResizeObserver = class { observe() {} disconnect() {} };
 globalThis.document = {
  addEventListener() {},
  removeEventListener() {},
  getElementById: () => null,
  body: { querySelector: () => null },
 };
 globalThis.window = {
  innerWidth: 1200,
  innerHeight: 900,
  addEventListener() {},
  removeEventListener() {},
 };
 const archiveCalls = [];
 const actCalls = [];
 const archiveValue = {
  notice: null,
  pending: [],
  run: (chat, archive) => archiveCalls.push({ id: chat.id, archive }),
  dismiss() {},
  keep() {},
  expire() {},
 };
 const state = baseCanvasState({ view: { canvasDraft: { library: true } } });
 let root;
 try {
  await act(async () => {
   root = create(
    React.createElement(
     ArchiveContext.Provider,
     { value: archiveValue },
     React.createElement(ChatOverview, {
      state,
      act: async (action, args) => { actCalls.push([action, args]); return { accepted: true }; },
      changeDraft: () => {},
     }),
    ),
    {
     createNodeMock: el => {
      if (el.props.className === 'a-ov-chat-actions') {
       return {
        querySelector: selector => (selector === 'button' ? triggerMock : null),
        contains: () => false,
        closest: () => null,
        getBoundingClientRect: () => ({ top: 40, bottom: 66, left: 260, right: 286, width: 26, height: 26 }),
       };
      }
      if (el.props.className === 'a-canvas-popover a-ov-actions-popover') {
       return {
        offsetWidth: 264,
        offsetHeight: 320,
        contains: () => false,
        querySelectorAll: () => [],
       };
      }
      return null;
     },
    },
   );
  });

  // Open Chat actions menu -> activate Archive -> closes via close(true) and focuses trigger button
  await act(async () => {
   root.root.findByProps({ 'aria-label': 'Chat actions' }).props.onClick();
  });
  const archiveWrap = root.root.findByProps({ className: 'a-ov-popover-archive' });
  const archiveBtn = archiveWrap.findByType('button');
  await act(async () => {
   archiveBtn.props.onClick({ nativeEvent: { isTrusted: false }, detail: 1, currentTarget: {} });
   archiveWrap.props.onClick();
  });
  assert.deepEqual(archiveCalls, [{ id: 'chat-1', archive: true }]);
  assert.equal(focusCalls.length, 1, 'Activating Archive must restore focus to Chat actions trigger');
  assert.deepEqual(focusCalls[0], { preventScroll: true });
  assert.equal(root.root.findAllByProps({ role: 'menu', 'aria-label': 'Chat actions' }).length, 0);

  // Reopen -> activate Pin -> restores focus to trigger button as well
  await act(async () => {
   root.root.findByProps({ 'aria-label': 'Chat actions' }).props.onClick();
  });
  const pinBtn = root.root.findByProps({ 'data-action': 'session.pin' });
  await act(async () => { pinBtn.props.onClick(); });
  assert.equal(focusCalls.length, 2, 'Activating Pin must restore focus to Chat actions trigger');
  assert.deepEqual(actCalls.at(-1), ['session.pin', { id: 'chat-1', pinned: true }]);
 } finally {
  if (root) await act(async () => root.unmount());
  if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
  if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
  if (prevRO === undefined) delete globalThis.ResizeObserver; else globalThis.ResizeObserver = prevRO;
 }
});

test('Disposed primary inline preview opens Canvas Overview cleanly without resetting the inline preview', async () => {
 const prevDoc = globalThis.document;
 globalThis.document = { addEventListener() {}, removeEventListener() {}, getElementById: () => null, body: { querySelector: () => null } };
 const disposedInlineState = baseCanvasState({
  canvas: { open: false, id: 'html-1', kind: 'html', title: 'Interactive mockup', _presentationDisposed: true, sessionId: 'chat-1', workspaceId: 'ws-1' },
  canvasArtifacts: [
   { id: 'html-1', kind: 'html', title: 'Interactive mockup', tabOpen: true, sessionId: 'chat-1', workspaceId: 'ws-1' },
  ],
  canvasWorkspace: {
   presentations: [{ id: 'html-1', version: 1, presentation: 'inline', sessionId: 'chat-1' }],
   views: [{ viewId: 'inline-1', resourceId: 'html-1', resourceRevision: 1, generation: 1, selectedVersion: 1 }],
  },
  view: { canvasDraft: {} },
 });
 assert.equal(hasDisposedPrimaryInline(disposedInlineState), true);
 assert.equal(showingOverview(disposedInlineState), true, 'Disposed primary must show Overview even when inline views exist');

 const hiddenInlineState = {
  ...disposedInlineState,
  canvasWorkspace: { presentations: [], views: [] },
 };
 assert.equal(hasDisposedPrimaryInline(hiddenInlineState), false, 'Cleared inline presentation returns to normal server canvas.visibility');

 const localScope = { sessionId: 'chat-1', canvasId: 'html-1' };
 const projected = projectDisposedOverview(disposedInlineState, localScope, { browsing: false });
 assert.equal(projected.canvas.open, true);
 assert.equal(projected.canvas._presentationDisposed, true);
 assert.equal(projectDisposedOverview(disposedInlineState, localScope, { browsing: true }), disposedInlineState);
 assert.equal(projectDisposedOverview(disposedInlineState, { sessionId: 'chat-2', canvasId: 'html-1' }), disposedInlineState);

 let toggleInvoked = 0;
 let root;
 try {
  await act(async () => {
   root = create(
    React.createElement(
     React.Fragment,
     null,
     React.createElement(CanvasToggle, { state: disposedInlineState, act: () => { throw Error('Should use onToggle'); }, onToggle: () => { toggleInvoked++; } }),
     React.createElement(AgentCanvas, { state: projected, act: async () => ({ accepted: true }) }),
    ),
   );
  });
  await act(async () => {
   root.root.findByProps({ id: 'canvas-toggle' }).props.onClick();
  });
  assert.equal(toggleInvoked, 1);
  const panel = root.root.findByProps({ id: 'workspace-canvas' });
  assert.equal(panel.props.hidden, false);
  assert.equal(panel.props['data-mode'], 'overview');
  assert.equal(root.root.findAllByProps({ 'aria-label': 'Chat actions' }).length, 1);
 } finally {
  if (root) await act(async () => root.unmount());
  if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
 }

 // Full lifecycle: open -> browse -> return NEVER resurrects local sheet,
 // and losing matching inline presentation while disposed canvas ID stays unchanged clears scope completely.
 assert.equal(retainDisposedOverview(hiddenInlineState, localScope, { browsing: false }), null);
 assert.equal(projectDisposedOverview(hiddenInlineState, localScope, { browsing: false }), hiddenInlineState);
 let hookApi = null;
 let projectedState = null;
 function DisposedOverviewHarness({ state, browsing }) {
  hookApi = useDisposedOverview(state, { browsing });
  projectedState = projectDisposedOverview(state, hookApi.scope, { browsing });
  return null;
 }
 let hookRoot;
 try {
  await act(async () => {
   hookRoot = create(React.createElement(DisposedOverviewHarness, { state: disposedInlineState, browsing: false }));
  });
  assert.equal(hookApi.active, false);
  assert.equal(projectedState.canvas.open, false);

  // 1. Open -> browse -> return: browsing clears stored scope so returning stays closed
  await act(async () => {
   hookApi.open({ sessionId: 'chat-1', canvasId: 'html-1' });
  });
  assert.equal(hookApi.active, true);
  assert.equal(projectedState.canvas.open, true);

  await act(async () => {
   hookRoot.update(React.createElement(DisposedOverviewHarness, { state: disposedInlineState, browsing: true }));
  });
  assert.equal(hookApi.active, false);
  assert.equal(hookApi.ref.current, null);
  assert.equal(projectedState.canvas.open, false);

  await act(async () => {
   hookRoot.update(React.createElement(DisposedOverviewHarness, { state: disposedInlineState, browsing: false }));
  });
  assert.equal(hookApi.active, false, 'Returning from browsing must never resurrect the local disposed overview');
  assert.equal(projectedState.canvas.open, false);

  // 2. Open -> lose matching inline presentation (same disposed canvas ID) -> stays cleared even if inline presentation returns
  await act(async () => {
   hookApi.open({ sessionId: 'chat-1', canvasId: 'html-1' });
  });
  assert.equal(hookApi.active, true);
  assert.equal(projectedState.canvas.open, true);

  await act(async () => {
   hookRoot.update(React.createElement(DisposedOverviewHarness, { state: hiddenInlineState, browsing: false }));
  });
  assert.equal(hookApi.active, false, 'Losing matching inline presentation must clear local disposed overview immediately');
  assert.equal(hookApi.ref.current, null);
  assert.equal(projectedState.canvas.open, false);

  await act(async () => {
   hookRoot.update(React.createElement(DisposedOverviewHarness, { state: disposedInlineState, browsing: false }));
  });
  assert.equal(hookApi.active, false, 'Reappearing inline presentation must never resurrect cleared local overview');
  assert.equal(projectedState.canvas.open, false);
 } finally {
  if (hookRoot) await act(async () => hookRoot.unmount());
 }
});

test('Publishing and Outputs & review are reachable on 0-artifact chats, lazy when closed, and restored after reload', async () => {
 const prevDoc = globalThis.document;
 const prevWin = globalThis.window;
 const prevSessionStorage = globalThis.sessionStorage;
 const store = new Map();
 globalThis.sessionStorage = {
  getItem: key => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: key => store.delete(key),
 };
 globalThis.document = { addEventListener() {}, removeEventListener() {}, getElementById: () => null, body: { querySelector: () => null } };
 globalThis.window = { addEventListener() {}, removeEventListener() {}, sessionStorage: globalThis.sessionStorage };
 const calls = [];
 const actFn = async (action, args) => {
  calls.push([action, args]);
  if (action === 'publishing.target.list') return { accepted: true, result: { targets: [], selectedTargetId: 'loopback', selectedTargetRevision: 0 } };
  if (action === 'publishing.list') return { accepted: true, result: { sites: [], releases: [], receipts: [] } };
  return { accepted: true, result: {} };
 };
 const zeroArtifactState = baseCanvasState({
  canvas: { open: true, placeholder: true },
  canvasArtifacts: [],
  canvasWorkspace: { views: [] },
  view: { canvasDraft: { library: true } },
 });
 let root;
 try {
  await act(async () => {
   root = create(React.createElement(AgentCanvas, { state: zeroArtifactState, act: actFn, dispatch: actFn }));
  });
  const review = root.root.findByProps({ 'data-overview-section': 'review' });
  const publishing = root.root.findByProps({ 'data-overview-section': 'publishing' });
  assert.equal(review.props.open, false);
  assert.equal(publishing.props.open, false);
  assert.equal(calls.some(([action]) => action.startsWith('publishing.') || action.startsWith('outputs.')), false, 'Closed disclosures must fire zero network calls');

  // Open Publishing disclosure -> persists to sessionStorage and mounts Managed publishing
  await act(async () => {
   const target = { open: true };
   publishing.props.onToggle({ target, currentTarget: target });
  });
  assert.equal(root.root.findByProps({ 'data-overview-section': 'publishing' }).props.open, true);
  assert.equal(root.root.findAllByProps({ 'aria-label': 'Managed publishing' }).length, 1);

  // Unmount and remount AgentCanvas (page.reload()) -> Publishing stays open without draft.delivery
  await act(async () => root.unmount());
  root = null;
  await act(async () => {
   root = create(React.createElement(AgentCanvas, { state: zeroArtifactState, act: actFn, dispatch: actFn }));
  });
  assert.equal(root.root.findByProps({ 'data-overview-section': 'publishing' }).props.open, true, 'Reload must retain open Publishing disclosure on 0-artifact chats');
  assert.equal(root.root.findAllByProps({ 'aria-label': 'Managed publishing' }).length, 1);
 } finally {
  if (root) await act(async () => root.unmount());
  if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
  if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
  if (prevSessionStorage === undefined) delete globalThis.sessionStorage; else globalThis.sessionStorage = prevSessionStorage;
 }
});

test('Collapsing Publishing disclosure while publishing.target.list is in flight prevents follow-up publishing.list', async () => {
 const prevDoc = globalThis.document;
 const prevWin = globalThis.window;
 const prevSessionStorage = globalThis.sessionStorage;
 const store = new Map();
 globalThis.sessionStorage = {
  getItem: key => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: key => store.delete(key),
 };
 globalThis.document = { addEventListener() {}, removeEventListener() {}, getElementById: () => null, body: { querySelector: () => null } };
 globalThis.window = { addEventListener() {}, removeEventListener() {}, sessionStorage: globalThis.sessionStorage };
 const calls = [];
 let resolveTargets;
 const targetListPromise = new Promise(resolve => { resolveTargets = resolve; });
 const actFn = async (action, args) => {
  calls.push([action, args]);
  if (action === 'publishing.target.list') return targetListPromise;
  if (action === 'publishing.list') return { accepted: true, result: { sites: [], releases: [], receipts: [] } };
  return { accepted: true, result: {} };
 };
 const zeroArtifactState = baseCanvasState({
  selectedSessionId: 'chat-pub-unmount',
  sessions: [{ ...baseCanvasState().sessions[0], id: 'chat-pub-unmount' }],
  canvas: { open: true, placeholder: true },
  canvasArtifacts: [],
  canvasWorkspace: { views: [] },
  view: { canvasDraft: { library: true } },
 });
 let root;
 try {
  await act(async () => {
   root = create(React.createElement(AgentCanvas, { state: zeroArtifactState, act: actFn, dispatch: actFn }));
  });
  const publishing = () => root.root.findByProps({ 'data-overview-section': 'publishing' });
  assert.equal(publishing().props.open, false);

  // Open Publishing disclosure -> starts deferred publishing.target.list
  await act(async () => {
   const target = { open: true };
   publishing().props.onToggle({ target, currentTarget: target });
  });
  assert.equal(root.root.findAllByProps({ 'aria-label': 'Managed publishing' }).length, 1);
  assert.deepEqual(calls.map(([action]) => action), ['publishing.target.list']);

  // Collapse Publishing disclosure while target list is still pending -> unmounts PublishingSettings
  await act(async () => {
   const target = { open: false };
   publishing().props.onToggle({ target, currentTarget: target });
  });
  assert.equal(publishing().props.open, false);
  assert.equal(root.root.findAllByProps({ 'aria-label': 'Managed publishing' }).length, 0);

  // Resolve deferred publishing.target.list -> MUST NOT initiate follow-up publishing.list
  await act(async () => {
   resolveTargets({ accepted: true, result: { targets: [], selectedTargetId: 'loopback', selectedTargetRevision: 0 } });
   await Promise.resolve();
   await Promise.resolve();
  });
  assert.deepEqual(calls.map(([action]) => action), ['publishing.target.list'], 'Unmounted PublishingSettings must not fire follow-up publishing.list');
 } finally {
  resolveTargets?.({ accepted: true, result: { targets: [], selectedTargetId: 'loopback', selectedTargetRevision: 0 } });
  if (root) await act(async () => root.unmount());
  if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
  if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
  if (prevSessionStorage === undefined) delete globalThis.sessionStorage; else globalThis.sessionStorage = prevSessionStorage;
 }
});

test('Canvas tab strip preserves exact scrollLeft across hide/reopen cycles and cold scroll-arrow settling', async () => {
 const prevWin = globalThis.window;
 const prevDoc = globalThis.document;
 const prevRO = globalThis.ResizeObserver;
 const prevSessionStorage = globalThis.sessionStorage;
 const store = new Map();
 const resizeCallbacks = [];
 globalThis.sessionStorage = {
  getItem: key => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: key => store.delete(key),
 };
 globalThis.window = {
  matchMedia: () => ({ matches: false }),
  addEventListener() {},
  removeEventListener() {},
  sessionStorage: globalThis.sessionStorage,
 };
 globalThis.document = {
  getElementById: () => null,
  addEventListener() {},
  removeEventListener() {},
 };
 globalThis.ResizeObserver = class {
  constructor(cb) { this.cb = cb; }
  observe() { resizeCallbacks.push(this.cb); }
  disconnect() {
   const idx = resizeCallbacks.indexOf(this.cb);
   if (idx >= 0) resizeCallbacks.splice(idx, 1);
  }
 };

 // Simulate real browser geometry: arrows take 63px; hidden panel collapses clientWidth and scrollWidth to 0.
 let panelHidden = false;
 let arrowsVisible = false;
 let rawScrollLeft = 0;
 const scrollListeners = new Set();
 const strip = {
  get scrollWidth() { return panelHidden ? 0 : 2491; },
  get clientWidth() { return panelHidden ? 0 : (arrowsVisible ? 400 : 463); },
  get scrollLeft() { return panelHidden ? 0 : rawScrollLeft; },
  set scrollLeft(value) {
   const max = Math.max(0, this.scrollWidth - this.clientWidth);
   rawScrollLeft = Math.max(0, Math.min(value, max));
  },
  getClientRects: () => (panelHidden ? [] : [{ width: arrowsVisible ? 400 : 463, height: 30 }]),
  addEventListener(type, fn) { if (type === 'scroll') scrollListeners.add(fn); },
  removeEventListener(type, fn) { if (type === 'scroll') scrollListeners.delete(fn); },
  querySelectorAll: () => [],
  getBoundingClientRect: () => ({ left: 0, right: arrowsVisible ? 400 : 463 }),
 };
 const syncArrows = root => {
  const scrollWrap = root.root.findByProps({ className: 'a-canvas-tab-scroll' });
  arrowsVisible = scrollWrap.props['data-overflow'] === 'true';
 };
 const manyArtifacts = Array.from({ length: 12 }, (_, i) => ({
  id: `art-${i + 1}`,
  kind: 'markdown',
  title: `Document ${i + 1}`,
  tabOpen: true,
  sessionId: 'chat-scroll',
  workspaceId: 'ws-1',
 }));
 const makeState = open => baseCanvasState({
  selectedSessionId: 'chat-scroll',
  canvas: { open, id: 'art-12', kind: 'markdown', title: 'Document 12', sessionId: 'chat-scroll', workspaceId: 'ws-1' },
  canvasArtifacts: manyArtifacts,
 });

 let root;
 try {
  await act(async () => {
   root = create(
    React.createElement(CanvasTabs, { state: makeState(true), act: async () => ({ accepted: true }), overview: true, compact: false }),
    { createNodeMock: el => (el.props.className === 'a-canvas-document-tabs' ? strip : null) },
   );
  });
  syncArrows(root);
  assert.equal(arrowsVisible, true);

  // Scroll to the far right (2091) and emit scroll event to record reading position
  strip.scrollLeft = 2091;
  assert.equal(strip.scrollLeft, 2091);
  await act(async () => {
   for (const fn of scrollListeners) fn({ currentTarget: strip });
  });

  // Two hide/reopen cycles (firing ResizeObserver while hidden at clientWidth=0) must keep exact 2091
  for (let cycle = 0; cycle < 2; cycle++) {
   panelHidden = true;
   await act(async () => {
    for (const cb of [...resizeCallbacks]) cb();
    root.update(React.createElement(CanvasTabs, { state: makeState(false), act: async () => ({ accepted: true }), overview: true, compact: false }));
   });
   syncArrows(root);
   assert.equal(arrowsVisible, true, 'Hiding Canvas must not collapse scroll arrows and widen strip by 63px');

   panelHidden = false;
   rawScrollLeft = 0;
   await act(async () => {
    root.update(React.createElement(CanvasTabs, { state: makeState(true), act: async () => ({ accepted: true }), overview: true, compact: false }));
   });
   syncArrows(root);
   assert.equal(strip.scrollLeft, 2091, `Cycle ${cycle + 1} must restore exact scrollLeft 2091 without 63px drift`);
  }

  // Cold mount (reload): starts with arrowsVisible=false (clientWidth 463 -> clamps to 2028), then settles to arrowsVisible=true (400 -> restores 2091)
  await act(async () => root.unmount());
  root = null;
  arrowsVisible = false;
  rawScrollLeft = 0;
  function ReadingHarness({ layoutKey }) {
   const ref = React.useRef(strip);
   useCanvasReading(ref, 'chat-scroll', 'tabs', true, layoutKey);
   return null;
  }
  await act(async () => {
   root = create(React.createElement(ReadingHarness, { layoutKey: false }));
  });
  assert.equal(strip.scrollLeft, 2028, 'Pre-arrow wider strip clamps 2091 to 2028');
  // Browser emits a scroll event at the clamped value before arrows settle; it must not overwrite 2091
  await act(async () => {
   for (const fn of scrollListeners) fn({ currentTarget: strip });
  });
  arrowsVisible = true;
  await act(async () => {
   root.update(React.createElement(ReadingHarness, { layoutKey: true }));
  });
  assert.equal(strip.scrollLeft, 2091, 'Cold mount must restore exact scrollLeft 2091 after scroll arrows settle');
 } finally {
  if (root) await act(async () => root.unmount());
  if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
  if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
  if (prevRO === undefined) delete globalThis.ResizeObserver; else globalThis.ResizeObserver = prevRO;
  if (prevSessionStorage === undefined) delete globalThis.sessionStorage; else globalThis.sessionStorage = prevSessionStorage;
 }
});
