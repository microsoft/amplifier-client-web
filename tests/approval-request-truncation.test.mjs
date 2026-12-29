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
  FORMAT_MAX_CHARS,
  analyzeApprovalRequest,
  buildCopyableApprovalRequest,
  formatCopySuccess,
  formatTruncationSummary,
  normalizeApprovalTruncation,
  safeStringify,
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

    const copied = [];
    await withMockClipboard(async text => { copied.push(text); }, async () => {
      const status = () => root.root.findByProps({ 'data-part': 'approval-copy-status' });
      assert.equal(status().props.role, 'status');
      assert.equal(nodeText(status()), '', 'Live region is mounted before anything is announced');
      await act(async () => root.root.findByProps({ 'data-part': 'approval-copy-request' }).props.onClick());
      assert.equal(copied.length, 1);
      assert.equal(nodeText(status()), 'Copied available request text. Original full text is unavailable.');
    });
    await act(async () => root.root.findByProps({ 'data-part': 'approval-toggle-full' }).props.onClick());
    assert.equal(nodeText(root.root.findByProps({ 'data-part': 'approval-truncation-notice' })), noticeText);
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

const render = async element => {
  let root;
  await act(async () => { root = create(element); });
  return root;
};
const card = approval =>
  React.createElement(ApprovalCard, {
    key: approval.id,
    approval,
    sessionId: 'chat-regression',
    act: async () => ({ accepted: true }),
  });
const part = (node, name) => node.root.findByProps({ 'data-part': name });
const click = (node, name) => act(async () => part(node, name).props.onClick());

test('Copy keeps title, prompt and distinct requestText together', async () => {
  const approval = {
    source: 'external',
    id: 'external:all-parts',
    status: 'pending',
    title: 'TITLE_MARKER',
    prompt: 'PROMPT_MARKER',
    requestText: 'REQUEST_TEXT_MARKER',
    details: 'DETAILS_MARKER',
    rawInput: { value: 'RAW_MARKER' },
    locations: ['/srv/LOCATION_MARKER'],
    policyDescription: 'SCOPE_MARKER',
    requestHash: 'hash-all-parts',
    options: externalChoices,
  };
  const markers = [
    'TITLE_MARKER', 'PROMPT_MARKER', 'REQUEST_TEXT_MARKER', 'DETAILS_MARKER',
    'RAW_MARKER', '/srv/LOCATION_MARKER', 'SCOPE_MARKER',
  ];
  const copied = [];
  await withMockClipboard(async text => { copied.push(text); }, async () => {
    const root = await render(card(approval));
    await click(root, 'approval-copy-request');
    await act(async () => root.unmount());
  });
  for (const text of [buildCopyableApprovalRequest(approval), copied[0]]) {
    for (const marker of markers) assert.ok(text.includes(marker), `${marker} missing from copy`);
    assert.equal(text.split('PROMPT_MARKER').length - 1, 1);
  }
});

test('Copy dedupes only whole lines, never substrings', () => {
  const shortDetails = buildCopyableApprovalRequest({ prompt: 'List the "tools" folder', details: 'ls' });
  assert.ok(shortDetails.split('\n').includes('ls'), shortDetails);

  const location = buildCopyableApprovalRequest({
    prompt: 'Compare against\n/srv/app.js:30',
    locations: [{ path: '/srv/app.js', line: 3 }],
  });
  assert.ok(location.split('\n').includes('/srv/app.js:3'), location);

  const embedded = buildCopyableApprovalRequest({
    requestText: 'Run\r\nls\r\ndone',
    details: 'ls',
  });
  assert.equal(embedded, 'Run\r\nls\r\ndone');
});

test('fullTextAvailable is tri-state and only literal true promises the full text', () => {
  const summaryFor = truncation => {
    const analysis = analyzeApprovalRequest({ prompt: 'Preview', truncation });
    return { analysis, summary: formatTruncationSummary(analysis), copy: formatCopySuccess(analysis) };
  };
  for (const value of [undefined, null, 'false', 'true', 0, 1]) {
    const truncation = { truncated: true, source: 'upstream' };
    if (value !== undefined) truncation.fullTextAvailable = value;
    assert.equal(normalizeApprovalTruncation(truncation).fullTextAvailable, null);
    const { analysis, summary, copy } = summaryFor(truncation);
    assert.equal(analysis.upstreamUnavailable, false);
    assert.match(summary, /by the upstream agent .* original completeness could not be confirmed/);
    assert.doesNotMatch(summary, /available below/);
    assert.equal(copy, 'Copied available request text. Whether original full text is complete could not be confirmed.');
  }
  for (const source of [undefined, 'host', 'something-else']) {
    for (const fullTextAvailable of [false, null, true]) {
      const { summary } = summaryFor({ truncated: true, source, fullTextAvailable });
      assert.doesNotMatch(summary, /upstream agent/);
    }
  }
  assert.equal(summaryFor({ truncated: true, fullTextAvailable: true }).copy, 'Copied full request.');
  assert.match(summaryFor({ truncated: true, fullTextAvailable: true }).summary, /full text is available below/);
  assert.equal(summaryFor(undefined).copy, 'Copied full request.');
});

test('invalid truncation lengths are ignored and long reasons are capped', () => {
  const lengths = (previewLength, originalLength) => {
    const result = normalizeApprovalTruncation({ truncated: true, previewLength, originalLength });
    return [result.previewLength, result.originalLength];
  };
  assert.deepEqual(lengths(900, 45), [null, null]);
  assert.deepEqual(lengths(-1, 45), [null, 45]);
  assert.deepEqual(lengths(4.5, 45), [null, 45]);
  assert.deepEqual(lengths(10, Number.POSITIVE_INFINITY), [10, null]);
  assert.deepEqual(lengths('10', NaN), [null, null]);
  assert.deepEqual(lengths(45, 45), [45, 45]);

  const { reason } = normalizeApprovalTruncation({ truncated: true, reason: 'r'.repeat(5000) });
  assert.ok(reason.length <= 241);
  assert.ok(reason.endsWith('\u2026'));

  const banner = formatTruncationSummary(analyzeApprovalRequest({
    prompt: 'p', truncation: { truncated: true, previewLength: 900, originalLength: 45 },
  }));
  assert.doesNotMatch(banner, /characters/);
});

test('safeStringify always returns a bounded string', () => {
  const cycle = { name: 'loop' };
  cycle.self = cycle;
  const shared = { n: 1 };
  const throwing = { toJSON() { throw new Error('nope'); } };
  const getter = { get secret() { throw new Error('nope'); }, ok: 'kept' };
  let deep = {};
  for (let index = 0; index < 20_000; index += 1) deep = { deep };
  const cases = [
    cycle, throwing, getter, deep, 10n, { big: 10n }, () => 1, Symbol('s'),
    { toJSON: () => undefined }, new Array(10_000_000), { huge: 'x'.repeat(3_000_000) },
  ];
  for (const value of cases) {
    const text = safeStringify(value);
    assert.equal(typeof text, 'string');
    assert.ok(text.length > 0);
    assert.ok(!text.includes('[object Object]'));
    assert.ok(text.length < 3_000_000);
  }
  assert.match(safeStringify(cycle), /"name": "loop"[\s\S]*\[Circular\]/);
  assert.doesNotMatch(safeStringify({ a: shared, b: shared }), /Circular/);
  assert.match(safeStringify(getter), /Unreadable[\s\S]*kept/);
  assert.match(safeStringify(deep), /too large to display/);
  assert.match(safeStringify(new Array(10_000_000)), /too large to display/);
  assert.match(safeStringify({ huge: 'x'.repeat(3_000_000) }), /truncated: too large to display/);
});

test('cards survive circular, throwing and unserializable details and disclose omissions', async () => {
  const cycle = { marker: 'CYCLE_MARKER' };
  cycle.self = cycle;
  const throwing = { toJSON() { throw new Error('nope'); } };
  for (const [index, value] of [cycle, throwing, () => 1, { huge: 'x'.repeat(1_100_000) }].entries()) {
    for (const field of ['details', 'rawInput']) {
      const approval = { id: `native:odd-${field}-${index}`, status: 'pending', prompt: 'Odd input', [field]: value };
      const copied = [];
      await withMockClipboard(async text => { copied.push(text); }, async () => {
        const root = await render(card(approval));
        await click(root, 'approval-toggle-full');
        await click(root, 'approval-copy-request');
        const status = nodeText(part(root, 'approval-copy-status'));
        const notice = nodeText(part(root, 'approval-truncation-notice'));
        assert.equal(typeof copied[0], 'string');
        assert.ok(!copied[0].includes('[object Object]'));
        if (value === cycle) {
          assert.ok(copied[0].includes('CYCLE_MARKER'));
          assert.equal(status, 'Copied full request.');
        } else {
          assert.match(status, /too large or unreadable/);
          assert.match(notice, /too large or unreadable/);
        }
        await act(async () => root.unmount());
      });
    }
  }
});

test('rawInput is formatted once per approval, not on every render', async () => {
  let conversions = 0;
  const approval = {
    id: 'native:memo',
    status: 'pending',
    prompt: 'Memo check',
    rawInput: { toJSON() { conversions += 1; return { value: 'ONCE' }; } },
  };
  const root = await render(card(approval));
  await click(root, 'approval-toggle-full');
  await click(root, 'approval-toggle-full');
  assert.equal(conversions, 1);
  await act(async () => root.unmount());
});

test('simultaneous cards have unique toggle targets', async () => {
  const root = await render(React.createElement(
    'div',
    null,
    card({ id: 'native:one', status: 'pending', prompt: LONG_PROMPT }),
    card({ id: 'native:two', status: 'pending', prompt: LONG_PROMPT }),
  ));
  const toggles = root.root.findAllByProps({ 'data-part': 'approval-toggle-full' });
  const notices = root.root.findAllByProps({ 'data-part': 'approval-truncation-notice' });
  assert.equal(toggles.length, 2);
  const ids = toggles.flatMap(toggle => [toggle.props['aria-controls'], toggle.props['aria-describedby']]);
  assert.equal(new Set(ids).size, 4);
  toggles.forEach((toggle, index) => {
    assert.equal(toggle.props['aria-describedby'], notices[index].props.id);
    assert.equal(root.root.findAllByProps({ id: toggle.props['aria-controls'] }).length, 1);
  });
  await act(async () => root.unmount());
});

test('unavailable clipboard expands the request and names it correctly', async () => {
  const approval = { id: 'native:no-clipboard', status: 'pending', prompt: LONG_PROMPT };
  for (const [write, expected] of [
    [null, 'Clipboard is unavailable in this browser. Select the request text to copy it.'],
    [async () => { throw new Error('boom'); }, 'The request could not be copied. Select the request text to copy it.'],
  ]) {
    await withMockClipboard(write, async () => {
      const root = await render(card(approval));
      assert.equal(part(root, 'approval-toggle-full').props['aria-expanded'], false);
      await click(root, 'approval-copy-request');
      assert.equal(part(root, 'approval-toggle-full').props['aria-expanded'], true);
      assert.ok(nodeText(part(root, 'approval-full-request')).includes(LONG_TAIL_MARKER));
      assert.equal(nodeText(part(root, 'approval-copy-status')), expected);
      await act(async () => root.unmount());
    });
  }
});

test('local banner follows expanded state and empty details render no <pre>', async () => {
  const long = await render(card({ id: 'native:banner', status: 'pending', prompt: LONG_PROMPT, details: '' }));
  assert.match(nodeText(part(long, 'approval-truncation-notice')), /Show full request before deciding/);
  assert.equal(long.root.findAllByType('pre').length, 0);
  await click(long, 'approval-toggle-full');
  assert.match(nodeText(part(long, 'approval-truncation-notice')), /full request shown below/);
  assert.doesNotMatch(nodeText(part(long, 'approval-truncation-notice')), /preview shown below|Show full request/);
  assert.equal(long.root.findAllByType('pre').length, 0);
  await act(async () => long.unmount());

  const short = await render(card({ id: 'native:empty', status: 'pending', prompt: 'Short', details: '' }));
  assert.equal(short.root.findAllByType('pre').length, 0);
  await act(async () => short.unmount());
});

// Room for the truncation marker and JSON punctuation on top of the content budget.
const BOUNDED_CHARS = FORMAT_MAX_CHARS + 500;

test('oversized top-level strings are cut to the character budget and disclosed', () => {
  const huge = `${'x'.repeat(3_000_000)}TOP_LEVEL_TAIL`;
  const text = safeStringify(huge);
  assert.ok(text.length <= BOUNDED_CHARS, `${text.length}`);
  assert.ok(!text.includes('TOP_LEVEL_TAIL'));
  assert.match(text, /truncated: too large to display/);

  for (const field of ['details', 'rawInput']) {
    const analysis = analyzeApprovalRequest({ prompt: 'Odd input', [field]: huge });
    assert.equal(analysis.formatIncomplete, true, field);
    assert.ok(analysis.copyText.length <= BOUNDED_CHARS, field);
    assert.match(formatTruncationSummary(analysis), /too large or unreadable/);
    assert.match(formatCopySuccess(analysis), /too large or unreadable/);
  }

  const exact = 'y'.repeat(FORMAT_MAX_CHARS);
  assert.equal(safeStringify(exact), exact);
  assert.equal(analyzeApprovalRequest({ details: exact }).formatIncomplete, false);
});

test('oversized object keys are cut to the character budget and disclosed', () => {
  const hugeKey = letter => `${letter.repeat(3_000_000)}KEY_TAIL_${letter}`;
  const cases = {
    single: { [hugeKey('k')]: 'v' },
    several: { [hugeKey('k')]: 'v', [hugeKey('z')]: 'w' },
    nested: { outer: { [hugeKey('k')]: 1 } },
    afterBudget: { big: 'x'.repeat(FORMAT_MAX_CHARS), [hugeKey('k')]: 1 },
    manyLargeKeys: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`${i}${'m'.repeat(100_000)}`, i])),
  };
  for (const [name, value] of Object.entries(cases)) {
    const text = safeStringify(value);
    assert.ok(text.length <= BOUNDED_CHARS + 2_000, `${name}: ${text.length}`);
    assert.ok(!text.includes('KEY_TAIL_'), name);
    const analysis = analyzeApprovalRequest({ prompt: 'Odd keys', rawInput: value });
    assert.equal(analysis.formatIncomplete, true, name);
    assert.match(formatCopySuccess(analysis), /too large or unreadable/);
  }
});

test('host-shortened banner drops preview counts once the full request is shown', async () => {
  const truncation = {
    truncated: true,
    source: 'host',
    fullTextAvailable: true,
    previewLength: 67,
    originalLength: 940,
  };
  for (const [source, shortenedBy] of [
    ['upstream', /shortened by the upstream agent/],
    ['host', /shortened before display/],
    [undefined, /Preview shortened\./],
  ]) {
    const analysis = analyzeApprovalRequest({ prompt: 'Full text', truncation: { ...truncation, source } });
    const collapsed = formatTruncationSummary(analysis, { expanded: false });
    assert.match(collapsed, /full text is available below/);
    assert.match(collapsed, /Showing 67 of 940 characters/);
    const expanded = formatTruncationSummary(analysis, { expanded: true });
    assert.match(expanded, /^Full request shown below/);
    assert.match(expanded, shortenedBy);
    assert.match(expanded, /Original request length: 940 characters/);
    assert.doesNotMatch(expanded, /Showing|67|available below/);
  }

  // Never claim the full request is shown when formatting had to drop content.
  const incomplete = analyzeApprovalRequest({
    prompt: 'Full text', truncation, details: 'x'.repeat(FORMAT_MAX_CHARS + 1),
  });
  const partial = formatTruncationSummary(incomplete, { expanded: true });
  assert.match(partial, /too large or unreadable/);
  assert.doesNotMatch(partial, /Full request shown|Showing 67/);

  const root = await render(card({ id: 'native:host-cut', status: 'pending', prompt: 'Full text', truncation }));
  const notice = () => nodeText(part(root, 'approval-truncation-notice'));
  assert.match(notice(), /Showing 67 of 940 characters/);
  await click(root, 'approval-toggle-full');
  assert.match(notice(), /Full request shown below/);
  assert.doesNotMatch(notice(), /Showing 67/);
  await click(root, 'approval-toggle-full');
  assert.match(notice(), /Showing 67 of 940 characters/);
  await act(async () => root.unmount());
});
