import test from 'node:test';
import assert from 'node:assert/strict';
import React, {act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const vite = await createServer({
  configFile: false,
  server: {middlewareMode: true, hmr: false},
  appType: 'custom',
  optimizeDeps: {noDiscovery: true, include: []},
});
const {SmartToolsSettings} = await vite.ssrLoadModule('/src/smart-tools.jsx');
test.after(() => vite.close());

const textOf = node => {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (node && typeof node === 'object' && node.children) return textOf(node.children);
  return '';
};

const baseState = () => ({
  selectedSessionId: 'chat',
  view: {smartToolsEditor: {page: 'home'}},
  smartTools: {
    catalog: [],
    operations: [],
    installations: [
      {id: 'runner-1', name: 'digital-twin-universe', internalRole: 'test-runner', descriptor: {cli_argv: ['dtu']}},
      {id: 'runner-old', name: 'digital-twin-universe', internalRole: 'test-runner', supersededBy: 'runner-1', descriptor: {cli_argv: ['dtu']}},
      {id: 'runner-staged', name: 'digital-twin-universe', internalRole: 'test-runner', stagedFrom: 'runner-1', descriptor: {cli_argv: ['dtu']}},
      {id: 'runner-2', name: 'digital-twin-universe', runnerCandidate: true, descriptor: {cli_argv: ['dtu']}},
      {id: 'platform-verifier', name: 'reality-check', internalRole: 'platform-verifier', cliReady: true, descriptor: {cli_argv: ['reality-check']}},
      {id: 'platform-builder', name: 'smart-tool-creator', internalRole: 'platform-builder', cliReady: true, descriptor: {cli_argv: ['smart-tool-creator']}},
      {id: 'cli-tool', name: 'vid', cliReady: true, descriptor: {cli_argv: ['vid']}},
      {id: 'linked-tool', name: 'possibly', descriptor: {cli_argv: ['possibly']}},
      {id: 'manual-tool', name: 'needs-setup'},
    ],
    servers: [
      {id: 'reach-1', name: 'This device', integration: 'amplifier-reach', status: 'disconnected', tools: []},
      {id: 'srv-dtu', name: 'Digital Twin Universe', installationId: 'runner-1', status: 'disconnected', tools: []},
      {id: 'srv-dtu-old', name: 'Legacy DTU', installationId: 'runner-old', status: 'disconnected', tools: []},
      {id: 'srv-dtu-staged', name: 'Staged DTU', installationId: 'runner-staged', status: 'disconnected', tools: []},
      {id: 'srv-possibly', name: 'Possibly — demo', installationId: 'linked-tool', status: 'connected', connectionState: 'ready', tools: []},
      {id: 'srv-oreilly', name: "O'Reilly Expert MCP", status: 'disconnected', connectionState: 'disconnected', tools: []},
      {id: 'srv-oauth', name: 'Work IQ', status: 'auth-required', connectionState: 'auth-required', tools: []},
      {id: 'srv-auto', name: 'Auto local', transport: 'stdio', autoConnect: true, status: 'disconnected', connectionState: 'disconnected', tools: []},
    ],
  },
});

test('everyday mode hides internal runners and reach, unifies linked tools, and uses plain status labels', async () => {
  let component;
  const calls = [];
  const dispatch = async (action, args) => {
    calls.push({action, args});
    return {accepted: true};
  };
  try {
    await act(async () => {
      component = create(React.createElement(SmartToolsSettings, {state: baseState(), simple: true, act: dispatch}));
    });
    const rows = component.root.findAllByProps({className: 'a-collection-row'});
    const summaries = rows.map(row => textOf(row));
    // Internal runners, platform tools, linked internal servers, and amplifier-reach must not clutter Everyday Smart Tools.
    assert.ok(!summaries.some(t => t.includes('digital-twin-universe')));
    assert.ok(!summaries.some(t => t.includes('Digital Twin Universe')));
    assert.ok(!summaries.some(t => t.includes('Legacy DTU')));
    assert.ok(!summaries.some(t => t.includes('Staged DTU')));
    assert.ok(!summaries.some(t => t.includes('reality-check')));
    assert.ok(!summaries.some(t => t.includes('smart-tool-creator')));
    assert.ok(!summaries.some(t => t.includes('This device')));
    // Linked tool appears once (under installed) and is not duplicated under Connected services.
    assert.equal(summaries.filter(t => t.includes('possibly') || t.includes('Possibly')).length, 1);
    assert.ok(summaries.some(t => t.includes('possibly') && t.includes('Connected')));
    // CLI-ready tool shows Ready rather than Installed · finish setup.
    assert.ok(summaries.some(t => t.includes('vid') && t.includes('Ready')));
    assert.ok(!summaries.some(t => t.includes('vid') && t.includes('finish setup')));
    // Tool without cli_argv or linked server still shows finish setup.
    assert.ok(summaries.some(t => t.includes('needs-setup') && t.includes('finish setup')));
    // Standalone external services show everyday labels, not raw "disconnected".
    assert.ok(summaries.some(t => t.includes("O'Reilly Expert MCP") && t.includes('Not connected')));
    assert.ok(summaries.some(t => t.includes('Work IQ') && t.includes('Sign-in required')));
    assert.ok(summaries.some(t => t.includes('Auto local') && t.includes('Ready')));
    assert.ok(!summaries.some(t => t.toLowerCase().includes('disconnected')));

    // Clicking the unified linked tool navigates straight to its server detail page.
    const possiblyRow = rows.find(row => textOf(row).includes('possibly'));
    calls.length = 0;
    await act(async () => possiblyRow.findByType('button').props.onClick());
    assert.ok(calls.some(c => c.action === 'view.update' && c.args.patch.smartToolsEditor?.page === 'server' && c.args.patch.smartToolsEditor?.serverId === 'srv-possibly'));
  } finally {
    await act(async () => component?.unmount());
  }
});

test('advanced mode retains internal runners and reach connections', async () => {
  let component;
  try {
    await act(async () => {
      component = create(React.createElement(SmartToolsSettings, {state: baseState(), simple: false, act: async () => ({accepted: true})}));
    });
    const rows = component.root.findAllByProps({className: 'a-collection-row'});
    const summaries = rows.map(row => textOf(row));
    assert.ok(summaries.some(t => t.includes('digital-twin-universe')));
    assert.ok(summaries.some(t => t.includes('Digital Twin Universe')));
    assert.ok(summaries.some(t => t.includes('Legacy DTU')));
    assert.ok(summaries.some(t => t.includes('Staged DTU')));
    assert.ok(summaries.some(t => t.includes('reality-check')));
    assert.ok(summaries.some(t => t.includes('smart-tool-creator')));
    assert.ok(summaries.some(t => t.includes('This device')));
  } finally {
    await act(async () => component?.unmount());
  }
});
