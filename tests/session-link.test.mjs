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

test('buildSessionUri rejects interior control chars and lone surrogates, normalizes machine control chars, and never emits a URI parseSessionUri rejects', () => {
 for (const badId of ['sess\x00id', 'sess\nid', 'sess\rid', 'sess\tid', 'sess\x7fid', 'sess\uD800', 'sess\uDC00', 'a'.repeat(600)]) {
  assert.equal(buildSessionUri(badId, 'Thinkstation'), '', `Expected empty URI for invalid sessionId ${JSON.stringify(badId)}`);
 }
 assert.equal(buildSessionUri('chat-clean-1', 'box\uD800'), '');
 const normalizedMachineUri = buildSessionUri('chat-clean-1', 'Work\tStation\x00\n01');
 assert.ok(normalizedMachineUri.startsWith('amplifier://sessions/'));
 const parsed = parseSessionUri(normalizedMachineUri);
 assert.ok(parsed, `parseSessionUri must accept ${normalizedMachineUri}`);
 assert.equal(parsed.machine, 'Work Station 01');
 assert.equal(parsed.sessionId, 'chat-clean-1');

 const controlOnlyMachineUri = buildSessionUri('chat-clean-2', '\x00\x07\x1f');
 assert.equal(controlOnlyMachineUri, 'amplifier://sessions/local/chat-clean-2');
 assert.equal(parseSessionUri(controlOnlyMachineUri)?.machine, 'local');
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

  // Compact SessionLink must not put aria-label on bare <code>
  await act(async () => {
   root.update(React.createElement(SessionLink, { session: { id: 'chat-42' }, state, compact: true }));
  });
  assert.equal(root.root.findByType('code').props['aria-label'], undefined);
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

test('Session URI RFC-3986 segment encoding round-trips spaces, parens, apostrophes, Unicode, and slashes losslessly through remarkSessionLinks', async () => {
 // Slashes and backslashes must percent-encode cleanly (%2F / %5C) without colliding with dashes
 const slashUriA = buildSessionUri('Corp/Dev', 'chat/1');
 const dashUriA = buildSessionUri('Corp-Dev', 'chat-1');
 assert.notEqual(slashUriA, dashUriA);
 assert.equal(slashUriA, 'amplifier://sessions/chat%2F1/Corp%2FDev');
 assert.equal(dashUriA, 'amplifier://sessions/chat-1/Corp-Dev');

 const slashUriB = buildSessionUri('chat/1', 'Corp/Dev');
 const dashUriB = buildSessionUri('chat-1', 'Corp-Dev');
 assert.notEqual(slashUriB, dashUriB);
 assert.equal(slashUriB, 'amplifier://sessions/Corp%2FDev/chat%2F1');
 assert.equal(dashUriB, 'amplifier://sessions/Corp-Dev/chat-1');
 assert.equal(isLocalSessionMachine('Corp/Dev', 'Corp-Dev'), false);

 const cases = [
  { machine: 'Pat (Office)', expectedMachine: 'Pat (Office)', id: 'chat-paren-1' },
  { machine: "Pat's Laptop!", expectedMachine: "Pat's Laptop!", id: "sess'1*!" },
  { machine: '東京ワークステーション', expectedMachine: '東京ワークステーション', id: '会話-42' },
  { machine: 'Corp/Dev\\01', expectedMachine: 'Corp/Dev\\01', id: 'sess/slash\\1' },
  { machine: 'chat/1', expectedMachine: 'chat/1', id: 'Corp/Dev' },
  { machine: 'chat-1', expectedMachine: 'chat-1', id: 'Corp-Dev' },
  { machine: 'Corp/Dev', expectedMachine: 'Corp/Dev', id: 'chat/1' },
  { machine: 'Corp-Dev', expectedMachine: 'Corp-Dev', id: 'chat-1' },
  { machine: '   ', expectedMachine: 'local', id: 'fallback-local-1' },
 ];
 for (const item of cases) {
  const uri = buildSessionUri(item.id, item.machine);
  assert.ok(uri.startsWith('amplifier://sessions/'), `Expected valid URI for ${item.machine}, got ${uri}`);
  assert.doesNotMatch(uri, /[!'()*\s]/, `RFC-3986 encoding must percent-encode reserved/sub-delim chars in ${uri}`);
  const parsed = parseSessionUri(uri);
  assert.ok(parsed, `parseSessionUri must parse ${uri}`);
  assert.equal(parsed.machine, item.expectedMachine);
  assert.equal(parsed.sessionId, item.id);
  assert.equal(parsed.uri, uri);
  assert.equal(isLocalSessionMachine(parsed.machine, item.expectedMachine), true);

  // Round-trip through real Markdown + remarkSessionLinks in prose with trailing punctuation
  let root;
  const calls = [];
  const state = { sessions: [{ id: item.id, title: `Chat for ${item.expectedMachine}` }] };
  try {
   await act(async () => {
    root = create(
     React.createElement(
      SessionLinkContext.Provider,
      { value: { state, act: async (a, args) => { calls.push([a, args]); return { accepted: true }; }, machine: item.expectedMachine } },
      React.createElement(Markdown, { text: `Check ${uri}.` }),
     ),
    );
   });
   const pill = root.root.findByProps({ 'data-session-uri': uri });
   assert.equal(pill.props['data-session-local'], 'true');
   assert.equal(textOf(pill), `Chat for ${item.expectedMachine}`);
   const reparsed = parseSessionUri(pill.props['data-session-uri']);
   assert.equal(reparsed.machine, item.expectedMachine);
   assert.equal(reparsed.sessionId, item.id);
   await act(async () => { pill.props.onClick(); });
   assert.deepEqual(calls, [['session.select', { id: item.id }]]);
  } finally {
   if (root) await act(async () => root.unmount());
  }
 }
});
