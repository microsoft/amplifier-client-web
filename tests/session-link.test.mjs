import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { create } from 'react-test-renderer';
import { createServer } from 'vite';
import {
 buildSessionUri,
 isLocalSessionMachine,
 parseSessionUri,
 sessionMachineName,
 shortSessionId,
} from '../src/session-link.js';

const server = await createServer({
 server: { middlewareMode: true, hmr: false },
 appType: 'custom',
 optimizeDeps: { noDiscovery: true, include: [] },
});
const { SessionLink, SessionLinkContext } = await server.ssrLoadModule('/src/session-link.jsx');
const { Markdown } = await server.ssrLoadModule('/src/markdown.js');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
test.after(() => server.close());

const textOf = node => (typeof node === 'string' ? node : Array.isArray(node) ? node.map(textOf).join('') : node?.children ? textOf(node.children) : '');

test('sessionMachineName resolves instanceBranding, falls back to hostLabel, then local', () => {
 assert.equal(
  sessionMachineName({ instanceBranding: { name: 'Amplifier · Thinkstation', defaultName: 'Amplifier · Thinkstation' } }),
  'Thinkstation',
 );
 assert.equal(
  sessionMachineName({ instanceBranding: { name: 'Amplifier' }, workspaceDefaults: { hostLabel: 'devbox' } }),
  'devbox',
 );
 assert.equal(sessionMachineName({}), 'local');
 assert.equal(sessionMachineName('Studio-Mac'), 'Studio-Mac');
});

test('buildSessionUri and parseSessionUri roundtrip cleanly and reject invalid URIs', () => {
 const uri = buildSessionUri(
  { id: 'app-rec', runtimeSessionId: '82e292e9-7dad-4f68-9eeb-1403bac7d886' },
  { instanceBranding: { name: 'Amplifier · Thinkstation', defaultName: 'Amplifier · Thinkstation' } },
 );
 assert.equal(uri, 'amplifier://sessions/Thinkstation/82e292e9-7dad-4f68-9eeb-1403bac7d886');
 const parsed = parseSessionUri(uri);
 assert.deepEqual(parsed, {
  uri,
  machine: 'Thinkstation',
  sessionId: '82e292e9-7dad-4f68-9eeb-1403bac7d886',
  shortId: '82e292e9',
 });
 assert.equal(shortSessionId('short-id'), 'short-id');
 assert.equal(isLocalSessionMachine('thinkstation', 'Thinkstation'), true);
 assert.equal(isLocalSessionMachine('other-host', 'Thinkstation'), false);
 assert.equal(parseSessionUri('https://example.com/sessions/a/b'), null);
 assert.equal(parseSessionUri('amplifier://sessions/only-machine'), null);
 assert.equal(parseSessionUri('amplifier://sessions/a/b/extra'), null);
 assert.equal(parseSessionUri('amplifier://sessions/a/b?query=1'), null);
});

test('SessionLink renders selectable URI and copies exact session link with confirmation', async () => {
 const prevNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
 const writes = [];
 Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: { clipboard: { writeText: async text => { writes.push(text); } } },
 });
 let root;
 try {
  const state = { instanceBranding: { name: 'Amplifier · Thinkstation', defaultName: 'Amplifier · Thinkstation' } };
  await act(async () => {
   root = create(React.createElement(SessionLink, { session: { id: 'chat-42' }, state }));
  });
  assert.equal(root.root.findByType('code').children.join(''), 'amplifier://sessions/Thinkstation/chat-42');
  await act(async () => {
   await root.root.findByProps({ 'aria-label': 'Copy session link' }).props.onClick();
  });
  assert.deepEqual(writes, ['amplifier://sessions/Thinkstation/chat-42']);
  assert.match(textOf(root.root), /Session link copied\./);
 } finally {
  if (root) await act(async () => root.unmount());
  if (prevNav) Object.defineProperty(globalThis, 'navigator', prevNav);
  else delete globalThis.navigator;
 }
});

test('Markdown pretty-prints local amplifier://sessions links as chat navigation pills and remote links as copyable chips', async () => {
 const prevNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
 const writes = [];
 const calls = [];
 Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: { clipboard: { writeText: async text => { writes.push(text); } } },
 });
 const state = {
  instanceBranding: { name: 'Amplifier · Thinkstation', defaultName: 'Amplifier · Thinkstation' },
  sessions: [{ id: 'sess-local-1', title: 'Design Language Review' }],
 };
 const actFn = async (action, args) => { calls.push([action, args]); return { accepted: true }; };
 let root;
 try {
  await act(async () => {
   root = create(
    React.createElement(
     SessionLinkContext.Provider,
     { value: { state, act: actFn, machine: 'Thinkstation' } },
     React.createElement(Markdown, {
      text: 'See amplifier://sessions/Thinkstation/sess-local-1 and amplifier://sessions/Laptop/9988776655443322.',
     }),
    ),
   );
  });
  const localBtn = root.root.findByProps({ 'data-session-local': 'true' });
  assert.equal(textOf(localBtn), 'Design Language Review');
  await act(async () => { localBtn.props.onClick(); });
  assert.deepEqual(calls, [['session.select', { id: 'sess-local-1' }]]);

  const remoteBtn = root.root.findByProps({ 'data-session-remote': 'true' });
  assert.equal(textOf(remoteBtn), 'Laptop · 99887766');
  await act(async () => { await remoteBtn.props.onClick(); });
  assert.deepEqual(writes, ['amplifier://sessions/Laptop/9988776655443322']);
 } finally {
  if (root) await act(async () => root.unmount());
  if (prevNav) Object.defineProperty(globalThis, 'navigator', prevNav);
  else delete globalThis.navigator;
 }
});
