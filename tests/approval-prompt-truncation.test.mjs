import test from 'node:test';
import assert from 'node:assert/strict';
import React, {act} from 'react';
import {create} from 'react-test-renderer';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const server = await createServer({
  configFile: false,
  server: {middlewareMode: true, hmr: false},
  appType: 'custom',
  optimizeDeps: {noDiscovery: true, include: []},
});
const {
  ApprovalCard,
  buildApprovalPreview,
  buildApprovalCopyText,
  compactApprovalTitle,
  readApprovalTruncation,
} = await server.ssrLoadModule('/src/approval-card.jsx');
test.after(() => server.close());

const textOf = node => (typeof node === 'string' ? node : (node?.children || []).map(textOf).join(''));

const choices = [
  {optionId: 'allow-once', name: 'Allow once', kind: 'allow_once'},
  {optionId: 'deny-once', name: 'Deny', kind: 'reject_once'},
];

const multilineCommand = Array.from(
  {length: 16},
  (_, index) => `step_${String(index + 1).padStart(2, '0')} && echo "deploying /srv/app/release-${index + 1}"`,
).join('\n');

const multilineLocations = [
  '/workspace/deploy/step1.sh:10',
  '/workspace/deploy/step2.sh:22',
  '/workspace/deploy/step3.sh:34',
  '/workspace/deploy/step4.sh:46',
  '/workspace/deploy/step5.sh:58',
];

const externalRequest = (patch = {}) => ({
  source: 'external',
  id: 'external:long-cmd',
  status: 'pending',
  agentId: 'copilot',
  agentLabel: 'GitHub Copilot CLI',
  title: 'Run shell command',
  prompt: 'Run deployment verification across all release targets:\n' + multilineCommand,
  details: {command: multilineCommand, cwd: '/workspace/deploy'},
  locations: multilineLocations,
  policyDescription: 'Allow shell execution in /workspace/deploy for this request.',
  requestHash: 'hash-long-01',
  options: choices,
  ...patch,
});

test('long multiline external approval shows compact preview, visible truncation marker, Show full request toggle, and Copy before decision buttons', async () => {
  const calls = [];
  let copiedText = '';
  const originalClipboard = Object.getOwnPropertyDescriptor(globalThis.navigator || {}, 'clipboard');
  Object.defineProperty(globalThis.navigator, 'clipboard', {
    configurable: true,
    value: {writeText: async value => {copiedText = value;}},
  });
  let root;
  try {
    await act(async () => {
      root = create(React.createElement(ApprovalCard, {
        approval: externalRequest(),
        sessionId: 'chat-truncation',
        act: async (...args) => {calls.push(args); return {accepted: true};},
      }));
    });
    const rendered = textOf(root.toJSON());
    assert.match(rendered, /Preview truncated/);
    assert.match(rendered, /Show full request/);
    assert.doesNotMatch(rendered, /step_16/);
    assert.match(rendered, /and 1 more/);

    const buttons = root.root.findAllByType('button');
    const toggleIndex = buttons.findIndex(b => b.props['data-part'] === 'approval-expand-toggle');
    const copyIndex = buttons.findIndex(b => b.props['data-part'] === 'approval-copy');
    const allowIndex = buttons.findIndex(b => textOf(b) === 'Allow once');
    assert.ok(toggleIndex >= 0 && copyIndex >= 0 && allowIndex >= 0);
    assert.ok(toggleIndex < allowIndex, 'Show full request must appear before Allow');
    assert.ok(copyIndex < allowIndex, 'Copy must appear before Allow');
    assert.equal(buttons[toggleIndex].props['aria-expanded'], false);
    assert.ok(buttons[toggleIndex].props['aria-controls']);

    await act(async () => buttons[toggleIndex].props.onClick());
    const expandedText = textOf(root.toJSON());
    assert.match(expandedText, /step_01/);
    assert.match(expandedText, /step_16/);
    assert.match(expandedText, /step5\.sh:58/);
    assert.match(expandedText, /Show less/);
    assert.equal(root.root.findByProps({'data-part': 'approval-details'}).props['data-expanded'], 'true');
    assert.equal(root.root.findByProps({'data-part': 'approval-expand-toggle'}).props['aria-expanded'], true);
    assert.deepEqual(calls, [], 'Expanding full request must not submit an approval decision');

    await act(async () => root.root.findByProps({'data-part': 'approval-copy'}).props.onClick());
    assert.match(copiedText, /step_01/);
    assert.match(copiedText, /step_16/);
    assert.match(copiedText, /step5\.sh:58/);
    assert.match(copiedText, /Permission scope: Allow shell execution in \/workspace\/deploy/);
    assert.deepEqual(calls, [], 'Copying full request must not submit an approval decision');

    await act(async () => root.root.findByProps({'data-part': 'approval-expand-toggle'}).props.onClick());
    assert.match(textOf(root.toJSON()), /Preview truncated/);
    assert.doesNotMatch(textOf(root.toJSON()), /step_16/);
  } finally {
    if (root) await act(async () => root.unmount());
    if (originalClipboard) Object.defineProperty(globalThis.navigator, 'clipboard', originalClipboard);
    else delete globalThis.navigator.clipboard;
  }
});

test('long multiline native approval also supports preview truncation, expand toggle, and copy before Allow / Deny', async () => {
  const calls = [];
  const nativeApproval = {
    id: 'native-long-1',
    status: 'pending',
    title: 'bash: run script',
    prompt: 'bash: execute\n' + multilineCommand,
    details: multilineCommand,
  };
  let root;
  await act(async () => {
    root = create(React.createElement(ApprovalCard, {
      approval: nativeApproval,
      sessionId: 'chat-native',
      act: async (...args) => {calls.push(args); return {accepted: true};},
    }));
  });
  try {
    assert.match(textOf(root.toJSON()), /Preview truncated/);
    assert.doesNotMatch(textOf(root.toJSON()), /step_16/);
    await act(async () => root.root.findByProps({'data-part': 'approval-expand-toggle'}).props.onClick());
    assert.match(textOf(root.toJSON()), /step_16/);
    assert.match(textOf(root.toJSON()), /Show less/);
    assert.deepEqual(calls, []);
  } finally {
    await act(async () => root.unmount());
  }
});

test('upstream and host truncation metadata render explicit unavailability disclosures', () => {
  const upstreamHtml = renderToStaticMarkup(React.createElement(ApprovalCard, {
    approval: externalRequest({
      title: 'Run bash command: git commit -m "Refactor...',
      prompt: 'Run bash command: git commit -m "Refactor...',
      details: undefined,
      locations: [],
      truncated: true,
      upstreamTruncated: true,
      truncation: {
        source: 'upstream',
        originalUnavailable: true,
        reason: 'GitHub Copilot CLI sent an already-truncated request without full details; the complete original text is unavailable to Amplifier.',
      },
    }),
    sessionId: 'chat-upstream',
    act: async () => ({accepted: true}),
  }));
  assert.match(upstreamHtml, /Truncated upstream · Original text unavailable/);
  assert.match(upstreamHtml, /complete original text is unavailable to Amplifier/);
  assert.match(upstreamHtml, /Copy available text/);

  const hostHtml = renderToStaticMarkup(React.createElement(ApprovalCard, {
    approval: externalRequest({
      title: 'Run oversized command',
      prompt: 'Short prompt',
      details: 'X'.repeat(400),
      locations: [],
      truncated: true,
      truncation: {
        source: 'host',
        originalUnavailable: true,
        reason: 'This approval request exceeded the host display limit and was truncated before reaching the client.',
        originalChars: 70000,
        shownChars: 65536,
      },
    }),
    sessionId: 'chat-host',
    act: async () => ({accepted: true}),
  }));
  assert.match(hostHtml, /Truncated by host · Original text unavailable/);
  assert.match(hostHtml, /Showing 65,536 of 70,000 characters/);
});

test('helpers compact multiline titles, preview long text cleanly, and compose copyable text with scope', () => {
  const title = compactApprovalTitle('line one\nline two\nline three');
  assert.equal(title, 'line one\u2026');
  const preview = buildApprovalPreview(multilineCommand);
  assert.equal(preview.truncated, true);
  assert.equal(preview.lineCount, 16);
  const meta = readApprovalTruncation({truncated: true, upstreamTruncated: true});
  assert.equal(meta.source, 'upstream');
  assert.equal(meta.originalUnavailable, true);
  const copied = buildApprovalCopyText({
    title: 'Run bash',
    prompt: 'Execute script',
    details: 'echo hi',
    locations: ['/tmp/a.sh:3'],
    scopeText: 'This chat',
  });
  assert.match(copied, /Run bash/);
  assert.match(copied, /Execute script/);
  assert.match(copied, /echo hi/);
  assert.match(copied, /Locations:\n\/tmp\/a\.sh:3/);
  assert.match(copied, /Permission scope: This chat/);
});
