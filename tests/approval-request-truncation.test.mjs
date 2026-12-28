import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { create } from 'react-test-renderer';
import { createServer } from 'vite';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const server = await createServer({
  configFile: false,
  cacheDir: 'node_modules/.vite-approval-truncation',
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] },
});
const { ApprovalCard } = await server.ssrLoadModule('/src/approval-card.jsx');
const {
  analyzeApprovalRequest,
  buildCopyableApprovalRequest,
  formatTruncationSummary,
  normalizeApprovalTruncation,
  truncatePreviewText,
} = await server.ssrLoadModule('/src/approval-request-text.js');
test.after(() => server.close());

const externalChoices = [
  { optionId: 'allow-once', name: 'Allow this time', kind: 'allow_once' },
  { optionId: 'allow-always', name: 'Always allow matching requests', kind: 'allow_always' },
  { optionId: 'deny-once', name: 'Deny this time', kind: 'reject_once' },
];

const LONG_TAIL_MARKER = 'UNIQUE_TAIL_SENTINEL_98421 --confirm-destructive=false /srv/prod/release.yaml';
const LONG_PROMPT = [
  'Run deployment preflight script across staging and production release manifests before applying configuration updates.',
  'Step 1: Inspect cluster topology and verify backup snapshots exist in /var/backups/release-2026.',
  'Step 2: Diff rendered manifests against live namespace state with strict schema validation enabled.',
  'Step 3: Compare TLS certificate expiration dates and ingress routing annotations across every active region.',
  `Step 4: Final command tail marker ${LONG_TAIL_MARKER}`,
].join('\n');

const LONG_DETAILS = {
  command:
    'python3 scripts/preflight_deploy.py --env production --manifest-dir /srv/manifests/2026-q4 --verify-checksums --dry-run --report /tmp/preflight-report.json',
  cwd: '/srv/workspace/release-pipeline',
  env: {
    DEPLOY_REGION: 'us-west-2',
    STRICT_MODE: 'true',
    AUDIT_TAG: 'change-ticket-48219',
  },
  notes: [
    'Line 1 of detailed execution plan',
    'Line 2 of detailed execution plan',
    'Line 3 of detailed execution plan',
    'Line 4 of detailed execution plan',
    'Line 5 of detailed execution plan',
    'Line 6 of detailed execution plan',
    'Line 7 FINAL_DETAILS_MARKER_77312',
  ],
};

const nodeText = node => {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(nodeText).join('');
  return (node.children || []).map(nodeText).join('');
};

function withMockClipboard(writeImpl, fn) {
  const hadNavigator = Object.prototype.hasOwnProperty.call(globalThis, 'navigator');
  const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const prevNavigator = globalThis.navigator;
  const mockNav = { ...(prevNavigator || {}), clipboard: writeImpl ? { writeText: writeImpl } : undefined };
  Object.defineProperty(globalThis, 'navigator', { value: mockNav, configurable: true, writable: true });
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      if (hadNavigator && prevDescriptor) {
        Object.defineProperty(globalThis, 'navigator', prevDescriptor);
      } else {
        delete globalThis.navigator;
      }
    });
}

test('helper detects short single-line vs long/multiline approval requests accurately', () => {
  const shortAnalysis = analyzeApprovalRequest({
    title: 'Run status check',
    prompt: 'Inspect git status in workspace',
    details: 'git status --short',
  });
  assert.equal(shortAnalysis.needsFullRequestControls, false);
  assert.equal(shortAnalysis.isTruncated, false);

  const longAnalysis = analyzeApprovalRequest({
    title: 'Run preflight script',
    prompt: LONG_PROMPT,
    details: LONG_DETAILS,
    policyDescription: 'Shell execution in /srv/workspace/release-pipeline',
  });
  assert.equal(longAnalysis.needsFullRequestControls, true);
  assert.equal(longAnalysis.isTruncated, true);
  assert.equal(longAnalysis.upstreamUnavailable, false);
  assert.equal(longAnalysis.promptPreviewTruncated, true);
  assert.ok(!longAnalysis.promptPreview.includes(LONG_TAIL_MARKER));
  assert.ok(longAnalysis.copyText.includes(LONG_TAIL_MARKER));
  assert.ok(longAnalysis.copyText.includes('FINAL_DETAILS_MARKER_77312'));
  assert.ok(longAnalysis.copyText.includes('Shell execution in /srv/workspace/release-pipeline'));

  const multilineShort = analyzeApprovalRequest({
    title: 'Run shell script',
    prompt: 'line one\nline two',
  });
  assert.equal(multilineShort.needsFullRequestControls, true);
  assert.equal(multilineShort.promptLineCount, 2);

  // Short prompt with 2-6 line multiline details (<=320 chars) must also expose full-request controls
  const multilineShortDetails = analyzeApprovalRequest({
    title: 'Execute deployment helper',
    prompt: 'Execute deployment helper',
    details: 'echo step1\necho step2\necho step3\necho step4\necho step5\necho step6 --END_HIDDEN_LINE',
  });
  assert.equal(multilineShortDetails.needsFullRequestControls, true);
  assert.equal(multilineShortDetails.isTruncated, true);
  assert.equal(multilineShortDetails.detailsLineCount, 6);
  assert.ok(multilineShortDetails.copyText.includes('--END_HIDDEN_LINE'));

  const multilineJsonDetails = analyzeApprovalRequest({
    title: 'Update settings',
    prompt: 'Apply change',
    details: { mode: 'strict' },
  });
  assert.equal(multilineJsonDetails.needsFullRequestControls, true);
  assert.equal(multilineJsonDetails.detailsLineCount, 3);

  const clipped = truncatePreviewText('a'.repeat(400), 200, 4);
  assert.equal(clipped.truncated, true);
  assert.ok(clipped.text.endsWith('\u2026'));
  assert.ok(clipped.text.length <= 201);
});

test('helper normalizes upstream truncation metadata and distinguishes unavailable full text', () => {
  const unavailable = normalizeApprovalTruncation({
    truncated: true,
    source: 'upstream',
    fullTextAvailable: false,
    reason: 'ACP protocol capped tool summary',
    previewLength: 180,
    originalLength: 1024,
  });
  assert.deepEqual(unavailable, {
    truncated: true,
    source: 'upstream',
    fullTextAvailable: false,
    reason: 'ACP protocol capped tool summary',
    previewLength: 180,
    originalLength: 1024,
  });

  const analysis = analyzeApprovalRequest({
    title: 'External tool call',
    prompt: 'Shortened preview from ACP...',
    truncation: unavailable,
  });
  assert.equal(analysis.needsFullRequestControls, true);
  assert.equal(analysis.upstreamUnavailable, true);
  const summary = formatTruncationSummary(analysis);
  assert.match(summary, /Truncated by the upstream agent/);
  assert.match(summary, /original full text is unavailable/);
  assert.match(summary, /ACP protocol capped tool summary/);
  assert.match(summary, /Showing 180 of 1024 characters/);

  const hostAvailable = analyzeApprovalRequest({
    title: 'Host preview',
    prompt: 'Full text delivered in payload',
    truncation: { truncated: true, source: 'host', fullTextAvailable: true },
  });
  assert.equal(hostAvailable.upstreamUnavailable, false);
  assert.match(formatTruncationSummary(hostAvailable), /full text is available below/);

  const copyPayload = buildCopyableApprovalRequest({
    title: 'Modify files',
    prompt: 'Edit config',
    locations: [{ path: '/work/a.json', line: 12 }, '/work/b.json'],
    rawInput: { patch: '+enabled=true' },
    policyDescription: 'Write access for /work',
  });
  assert.match(copyPayload, /\/work\/a\.json:12/);
  assert.match(copyPayload, /\/work\/b\.json/);
  assert.match(copyPayload, /\+enabled=true/);
  assert.match(copyPayload, /Write access for \/work/);

  // When approval.requestText is provided as a summary, copy payload still includes details, rawInput, locations, and scope
  const copyWithSummaryRequestText = buildCopyableApprovalRequest({
    title: 'Run command',
    requestText: 'Normalized summary without rawInput',
    details: 'python3 deploy.py --dry-run',
    rawInput: { command: 'python3 deploy.py --dry-run', strict: true },
    locations: [{ path: '/srv/deploy.yaml', line: 9 }],
    policyDescription: 'Workspace scope',
  });
  assert.match(copyWithSummaryRequestText, /Normalized summary without rawInput/);
  assert.match(copyWithSummaryRequestText, /python3 deploy\.py --dry-run/);
  assert.match(copyWithSummaryRequestText, /"strict": true/);
  assert.match(copyWithSummaryRequestText, /\/srv\/deploy\.yaml:9/);
  assert.match(copyWithSummaryRequestText, /Workspace scope/);

  // When approval.requestText already embeds those fields, avoid duplicating them
  const embeddedRaw = JSON.stringify({ command: 'ls -la' }, null, 2);
  const copyEmbedded = buildCopyableApprovalRequest({
    requestText: `Run tool\n\n${embeddedRaw}\n\n/srv/app.js:3\n\nWorkspace scope`,
    rawInput: { command: 'ls -la' },
    locations: [{ path: '/srv/app.js', line: 3 }],
    policyDescription: 'Workspace scope',
  });
  assert.equal(copyEmbedded.split('/srv/app.js:3').length - 1, 1);
  assert.equal(copyEmbedded.split('Workspace scope').length - 1, 1);
});

test('ExternalApprovalCard discloses truncation, expands full request, and copies without deciding', async () => {
  const calls = [];
  const copied = [];
  let root;
  const approval = {
    source: 'external',
    id: 'external:long-1',
    status: 'pending',
    agentId: 'codex',
    agentLabel: 'Codex',
    title: 'Run preflight deployment script?',
    prompt: LONG_PROMPT,
    details: LONG_DETAILS,
    locations: [{ path: '/srv/prod/release.yaml', line: 42 }],
    requestHash: 'hash-long-1',
    policyDescription: 'Run shell command in /srv/workspace/release-pipeline',
    authorityLifetime: 'conversation',
    options: externalChoices,
  };

  await withMockClipboard(async text => { copied.push(text); }, async () => {
    await act(async () => {
      root = create(React.createElement(ApprovalCard, {
        approval,
        sessionId: 'chat-ext-1',
        act: async (...args) => { calls.push(args); return { accepted: true }; },
      }));
    });
    try {
      // Truncation disclosure is visible immediately before expanding
      const notice = root.root.findByProps({ 'data-part': 'approval-truncation-notice' });
      assert.match(nodeText(notice), /Show full request before deciding/);

      const toggle = root.root.findByProps({ 'data-part': 'approval-toggle-full' });
      assert.equal(toggle.props['aria-expanded'], false);
      assert.ok(toggle.props['aria-controls']);
      const controlledBefore = root.root.findByProps({ id: toggle.props['aria-controls'] });
      assert.equal(controlledBefore.props['data-part'], 'approval-preview-request');
      assert.ok(!nodeText(controlledBefore).includes(LONG_TAIL_MARKER));

      // Expand to inspect full request
      await act(async () => toggle.props.onClick());
      const expandedToggle = root.root.findByProps({ 'data-part': 'approval-toggle-full' });
      assert.equal(expandedToggle.props['aria-expanded'], true);
      assert.match(nodeText(expandedToggle), /Hide full request/);
      const fullPanel = root.root.findByProps({ 'data-part': 'approval-full-request' });
      const fullText = nodeText(fullPanel);
      assert.ok(fullText.includes(LONG_TAIL_MARKER));
      assert.ok(fullText.includes('FINAL_DETAILS_MARKER_77312'));
      assert.ok(fullText.includes('/srv/prod/release.yaml:42'));
      assert.deepEqual(calls, [], 'Expanding full request must never trigger approval.respond');

      // Copy full request
      const copyBtn = root.root.findByProps({ 'data-part': 'approval-copy-request' });
      await act(async () => copyBtn.props.onClick());
      assert.equal(copied.length, 1);
      assert.ok(copied[0].includes(LONG_TAIL_MARKER));
      assert.ok(copied[0].includes('FINAL_DETAILS_MARKER_77312'));
      assert.ok(copied[0].includes('/srv/prod/release.yaml:42'));
      assert.ok(copied[0].includes('Run shell command in /srv/workspace/release-pipeline'));
      assert.deepEqual(calls, [], 'Copying request must never trigger approval.respond');
      const copyStatus = root.root.findByProps({ 'data-part': 'approval-copy-status' });
      assert.match(nodeText(copyStatus), /Copied full request/);

      // Collapse back
      await act(async () => expandedToggle.props.onClick());
      assert.equal(root.root.findByProps({ 'data-part': 'approval-toggle-full' }).props['aria-expanded'], false);
      assert.deepEqual(calls, [], 'Collapsing must never trigger approval.respond');

      // Explicit decision still works cleanly
      const allowBtn = root.root.findAllByProps({ 'data-action': 'approval.respond' })[0];
      await act(async () => allowBtn.props.onClick());
      assert.equal(calls.length, 1);
      assert.equal(calls[0][0], 'approval.respond');
      assert.equal(calls[0][1].optionId, 'allow-once');
    } finally {
      await act(async () => root.unmount());
    }
  });
});

test('ExternalApprovalCard surfaces upstream unavailable truncation explicitly', async () => {
  let root;
  const approval = {
    source: 'external',
    id: 'external:upstream-trunc',
    status: 'pending',
    agentId: 'acp-agent',
    agentLabel: 'ACP Agent',
    title: 'Run remote tool?',
    prompt: 'Shortened preview text from upstream agent...',
    requestHash: 'hash-up-1',
    truncation: {
      truncated: true,
      source: 'upstream',
      fullTextAvailable: false,
      reason: 'Upstream ACP agent truncated arguments before dispatch.',
      previewLength: 45,
      originalLength: 920,
    },
    options: externalChoices,
  };

  await act(async () => {
    root = create(React.createElement(ApprovalCard, {
      approval,
      sessionId: 'chat-up-1',
      act: async () => ({ accepted: true }),
    }));
  });
  try {
    const requestWrap = root.root.findByProps({ 'data-part': 'approval-request' });
    assert.equal(requestWrap.props['data-upstream-unavailable'], 'true');
    const notice = root.root.findByProps({ 'data-part': 'approval-truncation-notice' });
    const noticeText = nodeText(notice);
    assert.match(noticeText, /Truncated by the upstream agent/);
    assert.match(noticeText, /original full text is unavailable/);
    assert.match(noticeText, /Showing 45 of 920 characters/);
  } finally {
    await act(async () => root.unmount());
  }
});

test('NativeApprovalCard supports expand/collapse, clipboard failure notice, and independent decision submission', async () => {
  const calls = [];
  let root;
  const approval = {
    id: 'native:long-1',
    status: 'pending',
    title: 'Execute shell command',
    prompt: LONG_PROMPT,
    details: LONG_DETAILS,
  };

  await withMockClipboard(async () => {
    throw Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' });
  }, async () => {
    await act(async () => {
      root = create(React.createElement(ApprovalCard, {
        approval,
        sessionId: 'chat-native-1',
        act: async (...args) => { calls.push(args); return { accepted: true }; },
      }));
    });
    try {
      const toggle = root.root.findByProps({ 'data-part': 'approval-toggle-full' });
      await act(async () => toggle.props.onClick());
      const fullPanel = root.root.findByProps({ 'data-part': 'approval-full-request' });
      assert.ok(nodeText(fullPanel).includes(LONG_TAIL_MARKER));
      assert.ok(nodeText(fullPanel).includes('FINAL_DETAILS_MARKER_77312'));

      // Copy failure renders accessible notice and never submits decision
      const copyBtn = root.root.findByProps({ 'data-part': 'approval-copy-request' });
      await act(async () => copyBtn.props.onClick());
      const copyStatus = root.root.findByProps({ 'data-part': 'approval-copy-status' });
      assert.match(nodeText(copyStatus), /Clipboard access was denied/);
      assert.deepEqual(calls, []);

      // Decision buttons work normally after inspection
      const allowBtn = root.root.findAllByProps({ 'data-action': 'approval.respond' })[0];
      await act(async () => allowBtn.props.onClick());
      assert.equal(calls.length, 1);
      assert.equal(calls[0][1].decision, 'approve');

      // Inspection/copy controls remain usable after decision submission
      assert.equal(root.root.findByProps({ 'data-part': 'approval-toggle-full' }).props.disabled, undefined);
      assert.equal(root.root.findByProps({ 'data-part': 'approval-copy-request' }).props.disabled, undefined);
    } finally {
      await act(async () => root.unmount());
    }
  });
});
