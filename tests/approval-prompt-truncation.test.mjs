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
  isApprovalTitleTruncated,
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
  assert.match(hostHtml, /Show available text/);
  assert.doesNotMatch(hostHtml, /Show full request/);

  const availableOrigHtml = renderToStaticMarkup(React.createElement(ApprovalCard, {
    approval: externalRequest({
      title: 'Run command',
      prompt: 'Short prompt',
      details: undefined,
      locations: [],
      truncated: true,
      upstreamTruncated: true,
      truncation: {
        source: 'upstream',
        originalUnavailable: false,
        reason: 'Truncated upstream summary.',
      },
    }),
    sessionId: 'chat-orig-avail',
    act: async () => ({accepted: true}),
  }));
  assert.match(availableOrigHtml, /Truncated upstream/);
  assert.doesNotMatch(availableOrigHtml, /Original text unavailable/);
});

test('long or multiline title with short prompt shows truncation controls and reveals full title on expand', async () => {
  const longTitle = 'Deploy production stack across regions:\n- us-east-1 (primary)\n- eu-west-1 (secondary)\n- ap-southeast-1 (failover-tail-marker)';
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
        approval: externalRequest({
          id: 'external:long-title-only',
          title: longTitle,
          prompt: 'Confirm deployment action.',
          details: undefined,
          locations: [],
        }),
        sessionId: 'chat-long-title',
        act: async () => ({accepted: true}),
      }));
    });
    const collapsed = textOf(root.toJSON());
    assert.match(collapsed, /Preview truncated/);
    assert.match(collapsed, /Show full request/);
    assert.doesNotMatch(collapsed, /failover-tail-marker/);

    await act(async () => root.root.findByProps({'data-part': 'approval-expand-toggle'}).props.onClick());
    const fullTitleNode = root.root.findByProps({'data-part': 'approval-full-title'});
    assert.equal(textOf(fullTitleNode), longTitle);
    assert.match(textOf(root.toJSON()), /failover-tail-marker/);

    await act(async () => root.root.findByProps({'data-part': 'approval-copy'}).props.onClick());
    assert.match(copiedText, /failover-tail-marker/);
    assert.match(copiedText, /Confirm deployment action\./);
  } finally {
    if (root) await act(async () => root.unmount());
    if (originalClipboard) Object.defineProperty(globalThis.navigator, 'clipboard', originalClipboard);
    else delete globalThis.navigator.clipboard;
  }
});

test('upstream-truncated card with preview clipping uses honest available-text labels for expand and copy', async () => {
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
        approval: externalRequest({
          id: 'external:upstream-and-long',
          title: 'Run partial command',
          prompt: 'Partial command text:\n' + multilineCommand,
          details: undefined,
          locations: [],
          truncated: true,
          upstreamTruncated: true,
          truncation: {
            source: 'upstream',
            originalUnavailable: true,
            reason: 'Upstream sent a truncated payload.',
          },
        }),
        sessionId: 'chat-honest',
        act: async () => ({accepted: true}),
      }));
    });
    const toggle = root.root.findByProps({'data-part': 'approval-expand-toggle'});
    assert.equal(textOf(toggle), 'Show available text');
    await act(async () => toggle.props.onClick());
    const expanded = textOf(root.toJSON());
    assert.match(expanded, /Available request text/);
    assert.doesNotMatch(expanded, /Full request \(/);
    await act(async () => root.root.findByProps({'data-part': 'approval-copy'}).props.onClick());
    assert.match(copiedText, /step_16/);
    assert.match(textOf(root.toJSON()), /Available request copied\./);
    assert.doesNotMatch(textOf(root.toJSON()), /Full request copied\./);
  } finally {
    if (root) await act(async () => root.unmount());
    if (originalClipboard) Object.defineProperty(globalThis.navigator, 'clipboard', originalClipboard);
    else delete globalThis.navigator.clipboard;
  }
});

test('capability approval copy payload includes all displayed requested effects', async () => {
  let copiedText = '';
  const originalClipboard = Object.getOwnPropertyDescriptor(globalThis.navigator || {}, 'clipboard');
  Object.defineProperty(globalThis.navigator, 'clipboard', {
    configurable: true,
    value: {writeText: async value => {copiedText = value;}},
  });
  const dispatch = async action => {
    if (action === 'capability.read') {
      return {
        accepted: true,
        result: {
          accessMode: 'ask',
          effects: {
            model_defaults: 'Change saved model and routing defaults',
            provider_settings: 'Update provider credentials and endpoints',
          },
          grants: [],
          request: {
            id: 'capability:long-effects',
            status: 'pending',
            canDecide: true,
            canDismiss: false,
            reason: 'Apply multi-step configuration update:\n' + multilineCommand,
            detail: 'Awaiting decision.',
            effects: ['model_defaults', 'provider_settings'],
            scopes: ['global'],
            requestHash: 'cap-hash-1',
            revision: 1,
            expiresAt: null,
            scopeCovered: false,
          },
        },
      };
    }
    return {accepted: true};
  };
  let root;
  try {
    await act(async () => {
      root = create(React.createElement(ApprovalCard, {
        approval: {id: 'capability:long-effects', status: 'pending', prompt: 'Pending'},
        sessionId: 'chat-cap-copy',
        dispatch,
      }));
    });
    await act(async () => root.root.findByProps({'data-part': 'approval-copy'}).props.onClick());
    assert.match(copiedText, /Requested effects:/);
    assert.match(copiedText, /Change saved model and routing defaults/);
    assert.match(copiedText, /Update provider credentials and endpoints/);
    assert.match(copiedText, /Permission scope: Global settings/);
  } finally {
    if (root) await act(async () => root.unmount());
    if (originalClipboard) Object.defineProperty(globalThis.navigator, 'clipboard', originalClipboard);
    else delete globalThis.navigator.clipboard;
  }
});

test('invalid external card still allows expanding and copying truncated request without showing decision buttons', async () => {
  let root;
  await act(async () => {
    root = create(React.createElement(ApprovalCard, {
      approval: externalRequest({
        id: 'external:invalid-long',
        requestHash: undefined,
        options: [],
      }),
      sessionId: 'chat-invalid-long',
      act: async () => {throw Error('No decision expected');},
    }));
  });
  try {
    assert.equal(root.root.findAllByProps({'data-action': 'approval.respond'}).length, 0);
    assert.match(textOf(root.toJSON()), /approval choices are unavailable/);
    const toggle = root.root.findByProps({'data-part': 'approval-expand-toggle'});
    assert.equal(textOf(toggle), 'Show full request');
    await act(async () => toggle.props.onClick());
    assert.match(textOf(root.toJSON()), /step_16/);
  } finally {
    await act(async () => root.unmount());
  }
});

test('clipboard copy failure auto-expands collapsed preview so selectable full text is visible', async () => {
  const originalClipboard = Object.getOwnPropertyDescriptor(globalThis.navigator || {}, 'clipboard');
  Object.defineProperty(globalThis.navigator, 'clipboard', {
    configurable: true,
    value: {writeText: async () => {throw Error('Permission denied');}},
  });
  let root;
  try {
    await act(async () => {
      root = create(React.createElement(ApprovalCard, {
        approval: externalRequest({id: 'external:clip-fail'}),
        sessionId: 'chat-clip-fail',
        act: async () => ({accepted: true}),
      }));
    });
    assert.doesNotMatch(textOf(root.toJSON()), /step_16/);
    await act(async () => root.root.findByProps({'data-part': 'approval-copy'}).props.onClick());
    const rendered = textOf(root.toJSON());
    assert.match(rendered, /step_16/, 'Clipboard failure must auto-expand full text for manual selection');
    assert.match(rendered, /Clipboard unavailable\. Select the text above to copy it\./);
  } finally {
    if (root) await act(async () => root.unmount());
    if (originalClipboard) Object.defineProperty(globalThis.navigator, 'clipboard', originalClipboard);
    else delete globalThis.navigator.clipboard;
  }
});

test('helpers compact multiline titles, preview long text cleanly, slice surrogate pairs safely, and compose copyable text with effects and scope', () => {
  const title = compactApprovalTitle('line one\nline two\nline three');
  assert.equal(title, 'line one\u2026');
  assert.equal(isApprovalTitleTruncated('line one\nline two'), true);
  assert.equal(isApprovalTitleTruncated('short title'), false);
  const emojiTitle = compactApprovalTitle('🚀'.repeat(170));
  assert.equal(Array.from(emojiTitle).length, 120);
  assert.ok(!/[\uD800-\uDFFF]/.test(emojiTitle.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '')), 'No lone surrogates in title');
  const emojiPreview = buildApprovalPreview('🚀'.repeat(400), 6, 320);
  assert.equal(emojiPreview.truncated, true);
  assert.equal(Array.from(emojiPreview.preview).length, 320);
  assert.ok(!/[\uD800-\uDFFF]/.test(emojiPreview.preview.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '')), 'No lone surrogates in preview');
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
    effects: ['Write config'],
    locations: ['/tmp/a.sh:3'],
    scopeText: 'This chat',
  });
  assert.match(copied, /Run bash/);
  assert.match(copied, /Execute script/);
  assert.match(copied, /echo hi/);
  assert.match(copied, /Requested effects:\n- Write config/);
  assert.match(copied, /Locations:\n\/tmp\/a\.sh:3/);
  assert.match(copied, /Permission scope: This chat/);
});
