import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { create } from 'react-test-renderer';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { settingsCatalog } from '../src/settings-catalog.js';
import { searchSettings } from '../src/settings-navigation.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] },
});
const {
  NotificationSettings,
  sanitizeQrSvgToDataUri,
  safeTelegramLink,
  sanitizeNotificationError,
} = await vite.ssrLoadModule('/src/notification-settings.jsx');
test.after(() => vite.close());

function stubBrowser(t) {
  const prior = { window: globalThis.window, document: globalThis.document };
  globalThis.window = new EventTarget();
  globalThis.document = new EventTarget();
  t.after(() => {
    for (const [k, v] of Object.entries(prior)) {
      if (v === undefined) delete globalThis[k];
      else globalThis[k] = v;
    }
  });
}

const treeText = root => JSON.stringify(root.toJSON());

const findButton = (root, text) =>
  root.root
    .findAllByType('button')
    .find(node => node.children.some(child => String(child).includes(text)));

test('Telegram bot token submits write-only to POST /api/notifications/credentials, clears immediately, and never enters action args', async t => {
  stubBrowser(t);
  const CANARY_TOKEN = '987654321:AAH_super_secret_bot_token_canary_99';
  const actCalls = [];
  const credCalls = [];
  let root;

  const actFn = async (action, args) => {
    actCalls.push({ action, args });
    return { accepted: true };
  };
  const sendRequest = async (path, options) => {
    credCalls.push({ path, options });
    return { accepted: true, result: { botTokenConfigured: true, botUsername: 'amp_helper_bot' } };
  };

  await act(async () => {
    root = create(
      React.createElement(NotificationSettings, {
        state: { view: {}, notificationSettings: {} },
        act: actFn,
        sendRequest,
      })
    );
  });

  try {
    // Expand Telegram setup
    await act(async () => {
      findButton(root, 'Set up Telegram').props.onClick();
    });

    // Verify @BotFather link
    const botFatherLink = root.root
      .findAllByType('a')
      .find(a => a.props.href === 'https://t.me/BotFather?startapp');
    assert.ok(botFatherLink, 'Open @BotFather link must be present');
    assert.equal(botFatherLink.props.target, '_blank');
    assert.equal(botFatherLink.props.rel, 'noopener noreferrer');

    // Verify password input is marked private
    const tokenInput = () => root.root.findByProps({ id: 'notify-telegram-token' });
    assert.equal(tokenInput().props.type, 'password');
    assert.equal(tokenInput().props['data-private'], 'true');

    await act(async () => {
      tokenInput().props.onChange({ target: { value: CANARY_TOKEN } });
    });

    await act(async () => {
      await findButton(root, 'Save token').props.onClick();
    });

    assert.equal(credCalls.length, 1);
    assert.equal(credCalls[0].path, '/api/notifications/credentials');
    assert.equal(credCalls[0].options.method, 'POST');
    assert.deepEqual(credCalls[0].options.body, {
      channel: 'telegram',
      botToken: CANARY_TOKEN,
    });
    assert.equal(actCalls.length, 0, 'Bot token must never be passed through app_control actions');
    assert.doesNotMatch(JSON.stringify(actCalls), /super_secret_bot_token_canary/);

    // Input is cleared & replaced by Saved privately badge + Replace / Clear buttons
    assert.equal(root.root.findAllByProps({ id: 'notify-telegram-token' }).length, 0);
    assert.match(treeText(root), /Saved privately/);
    assert.ok(findButton(root, 'Replace'));
    assert.ok(findButton(root, 'Clear'));

    // Replace reopens input cleanly with empty value
    await act(async () => {
      findButton(root, 'Replace').props.onClick();
    });
    assert.equal(tokenInput().props.value, '');

    await act(async () => {
      findButton(root, 'Cancel').props.onClick();
    });

    // Clear posts empty botToken to credentials endpoint
    await act(async () => {
      await findButton(root, 'Clear').props.onClick();
    });
    assert.equal(credCalls.length, 2);
    assert.deepEqual(credCalls[1].options.body, { channel: 'telegram', botToken: '' });
    assert.ok(root.root.findByProps({ id: 'notify-telegram-token' }));
  } finally {
    await act(async () => root.unmount());
  }
});

test('ntfy topic and token migrate to write-only POST /api/notifications/credentials with triggers and Send test', async t => {
  stubBrowser(t);
  const actCalls = [];
  const credCalls = [];
  let root;

  const actFn = async (action, args) => {
    actCalls.push({ action, args });
    if (action === 'notifications.test') {
      return { accepted: true, result: { ok: true, delivered: true } };
    }
    return { accepted: true };
  };
  const sendRequest = async (path, options) => {
    credCalls.push({ path, options });
    return { accepted: true };
  };

  await act(async () => {
    root = create(
      React.createElement(NotificationSettings, {
        state: {
          view: {},
          notificationSettings: { server: 'https://ntfy.sh', enabled: false },
        },
        act: actFn,
        sendRequest,
      })
    );
  });

  try {
    await act(async () => {
      root.root
        .findByProps({ id: 'notify-topic' })
        .props.onChange({ target: { value: 'amp-private-topic-77' } });
      root.root
        .findByProps({ id: 'notify-token' })
        .props.onChange({ target: { value: 'tk_private_ntfy_77' } });
    });

    await act(async () => {
      await findButton(root, 'Save phone connection').props.onClick();
    });

    assert.equal(credCalls.length, 1);
    assert.equal(credCalls[0].path, '/api/notifications/credentials');
    assert.equal(credCalls[0].options.method, 'POST');
    assert.deepEqual(credCalls[0].options.body, {
      channel: 'ntfy',
      topic: 'amp-private-topic-77',
      token: 'tk_private_ntfy_77',
    });
    assert.doesNotMatch(JSON.stringify(actCalls), /amp-private-topic-77|tk_private_ntfy_77/);
    assert.equal(root.root.findByProps({ id: 'notify-topic' }).props.value, '');
    assert.equal(root.root.findByProps({ id: 'notify-token' }).props.value, '');

    // Trigger toggle dispatches notifications.configure
    await act(async () => {
      await root.root
        .findByProps({ id: 'notify-ntfy-trigger-failed' })
        .props.onChange({ target: { checked: false } });
    });
    assert.deepEqual(actCalls.at(-1), {
      action: 'notifications.configure',
      args: {
        patch: {
          channels: {
            ntfy: {
              triggers: { completed: true, needsInput: true, failed: false },
            },
          },
        },
      },
    });

    // Send test for ntfy works once topicConfigured is true
    const testBtn = root.root.findByProps({ id: 'notify-ntfy-test' });
    assert.equal(testBtn.props.disabled, false);
    await act(async () => {
      await testBtn.props.onClick();
    });
    assert.deepEqual(actCalls.at(-1), {
      action: 'notifications.test',
      args: { channel: 'ntfy' },
    });
    assert.match(treeText(root), /Delivered/);
  } finally {
    await act(async () => root.unmount());
  }
});

test('2-stroke Telegram pairing flow: pairStart shows QR + deep link, polls pairPoll every 2s until paired, and supports Cancel', async t => {
  stubBrowser(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });

  const calls = [];
  let pollCount = 0;
  let root;

  const sampleQr = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>';

  const actFn = async (action, args) => {
    calls.push({ action, args });
    if (action === 'notifications.telegram.pairStart') {
      return {
        accepted: true,
        result: {
          nonce: 'pair-nonce-xyz',
          deepLink: 'https://t.me/amp_bot?start=pair-nonce-xyz',
          qrSvg: sampleQr,
          botUsername: 'amp_bot',
        },
      };
    }
    if (action === 'notifications.telegram.pairPoll') {
      pollCount += 1;
      if (pollCount < 2) {
        return { accepted: true, result: { status: 'pending', paired: false } };
      }
      return {
        accepted: true,
        result: {
          status: 'paired',
          paired: true,
          chatId: '424242',
          ownerLabel: '@alice',
          botUsername: 'amp_bot',
        },
      };
    }
    return { accepted: true };
  };

  await act(async () => {
    root = create(
      React.createElement(NotificationSettings, {
        state: {
          view: {},
          notificationSettings: {
            channels: {
              telegram: {
                enabled: false,
                botTokenConfigured: true,
                botUsername: 'amp_bot',
              },
            },
          },
        },
        act: actFn,
        sendRequest: async () => ({ accepted: true }),
      })
    );
  });

  try {
    // Initially "Finish connecting"
    assert.equal(
      root.root.findByProps({ 'data-part': 'telegram-status-pill' }).children.join(''),
      'Finish connecting'
    );

    // Click Connect in Telegram -> pairStart
    await act(async () => {
      await findButton(root, 'Connect in Telegram').props.onClick();
    });
    assert.equal(calls[0].action, 'notifications.telegram.pairStart');

    // Deep link and safe QR image are rendered
    const deepLink = root.root.findByProps({ 'data-part': 'telegram-deep-link' });
    assert.equal(deepLink.props.href, 'https://t.me/amp_bot?start=pair-nonce-xyz');
    assert.equal(deepLink.props.target, '_blank');
    const qrImg = root.root.findByType('img');
    assert.match(qrImg.props.src, /^data:image\/svg\+xml;charset=utf-8,/);

    // First 2s tick -> pending
    await act(async () => {
      t.mock.timers.tick(2000);
      await Promise.resolve();
    });
    assert.equal(pollCount, 1);
    assert.ok(root.root.findByProps({ 'data-part': 'telegram-pairing-active' }));

    // Second 2s tick -> paired! Polling stops, status pill & owner label update
    await act(async () => {
      t.mock.timers.tick(2000);
      await Promise.resolve();
    });
    assert.equal(pollCount, 2);
    assert.equal(root.root.findAllByProps({ 'data-part': 'telegram-pairing-active' }).length, 0);
    assert.equal(
      root.root.findByProps({ 'data-part': 'telegram-status-pill' }).children.join(''),
      'Connected · @amp_bot'
    );
    assert.match(treeText(root), /@alice/);

    // Further ticks do not poll anymore
    await act(async () => {
      t.mock.timers.tick(6000);
      await Promise.resolve();
    });
    assert.equal(pollCount, 2);

    // Reconnect + Cancel dispatches pairCancel and stops polling
    pollCount = 0;
    await act(async () => {
      await findButton(root, 'Reconnect in Telegram').props.onClick();
    });
    assert.ok(root.root.findByProps({ 'data-part': 'telegram-pairing-active' }));
    await act(async () => {
      await findButton(root, 'Cancel').props.onClick();
    });
    assert.equal(calls.at(-1).action, 'notifications.telegram.pairCancel');
    assert.deepEqual(calls.at(-1).args, { nonce: 'pair-nonce-xyz' });
    await act(async () => {
      t.mock.timers.tick(4000);
      await Promise.resolve();
    });
    assert.equal(pollCount, 0, 'Cancelled pairing must not keep polling');
  } finally {
    await act(async () => root.unmount());
  }
});

test('Telegram Send test renders Delivered on success and sanitized actionable error on failure', async t => {
  stubBrowser(t);
  let shouldFail = false;
  const calls = [];
  let root;

  const actFn = async (action, args) => {
    calls.push({ action, args });
    if (shouldFail) {
      return {
        accepted: true,
        result: {
          ok: false,
          error: 'Telegram rejected request for 123456789:AAH_leaked_secret_token_999999 (403 Forbidden)',
        },
      };
    }
    return { accepted: true, result: { ok: true, delivered: true } };
  };

  await act(async () => {
    root = create(
      React.createElement(NotificationSettings, {
        state: {
          view: {},
          notificationSettings: {
            channels: {
              telegram: {
                enabled: true,
                botTokenConfigured: true,
                botUsername: 'amp_bot',
                chatId: '424242',
                ownerLabel: '@alice',
              },
            },
          },
        },
        act: actFn,
        sendRequest: async () => ({ accepted: true }),
      })
    );
  });

  try {
    const testBtn = root.root.findByProps({ id: 'notify-telegram-test' });
    await act(async () => {
      await testBtn.props.onClick();
    });
    assert.deepEqual(calls[0], { action: 'notifications.test', args: { channel: 'telegram' } });
    assert.match(treeText(root), /Delivered/);

    shouldFail = true;
    await act(async () => {
      await testBtn.props.onClick();
    });
    const rendered = treeText(root);
    assert.match(rendered, /Telegram rejected request/);
    assert.doesNotMatch(rendered, /AAH_leaked_secret_token_999999/, 'Error must never echo a raw bot token');
    assert.match(rendered, /\[redacted\]/);
  } finally {
    await act(async () => root.unmount());
  }
});

test('Quiet hours and Message detail redaction toggles dispatch notifications.configure cleanly', async t => {
  stubBrowser(t);
  const calls = [];
  let state = {
    view: {},
    notificationSettings: {
      previewMode: 'minimal',
      preview: false,
      quietHours: {
        enabled: false,
        start: '22:00',
        end: '08:00',
        timezone: 'local',
        allowUrgent: true,
      },
    },
  };
  let root;

  const actFn = async (action, args) => {
    calls.push({ action, args });
    if (action === 'notifications.configure' && args?.patch) {
      state = {
        ...state,
        notificationSettings: { ...state.notificationSettings, ...args.patch },
      };
    }
    return { accepted: true };
  };

  const render = () =>
    React.createElement(NotificationSettings, {
      state,
      act: actFn,
      sendRequest: async () => ({ accepted: true }),
    });

  await act(async () => {
    root = create(render());
  });

  try {
    // Message detail defaults to Minimal (recommended)
    assert.equal(root.root.findByProps({ id: 'notify-preview-minimal' }).props.checked, true);
    assert.equal(root.root.findByProps({ id: 'notify-preview' }).props.checked, false);

    // Switch to Include short response preview
    await act(async () => {
      await root.root.findByProps({ id: 'notify-preview' }).props.onChange();
    });
    await act(async () => root.update(render()));
    assert.deepEqual(calls.at(-1), {
      action: 'notifications.configure',
      args: { patch: { previewMode: 'summary', preview: true } },
    });

    // Quiet hours subpanel hidden while off
    assert.equal(root.root.findAllByProps({ 'data-part': 'quiet-hours-options' }).length, 0);

    // Enable Quiet hours -> reveals From, To, Timezone, and allowUrgent sub-option
    await act(async () => {
      await root.root
        .findByProps({ id: 'notify-quiet-hours' })
        .props.onChange({ target: { checked: true } });
    });
    await act(async () => root.update(render()));
    assert.ok(root.root.findByProps({ 'data-part': 'quiet-hours-options' }));
    assert.deepEqual(calls.at(-1), {
      action: 'notifications.configure',
      args: {
        patch: {
          quietHours: {
            enabled: true,
            start: '22:00',
            end: '08:00',
            timezone: 'local',
            allowUrgent: true,
          },
        },
      },
    });

    // Change From, Timezone, and allowUrgent
    await act(async () => {
      await root.root
        .findByProps({ id: 'notify-quiet-start' })
        .props.onChange({ target: { value: '23:00' } });
    });
    await act(async () => root.update(render()));
    assert.equal(calls.at(-1).args.patch.quietHours.start, '23:00');

    await act(async () => {
      await root.root
        .findByProps({ id: 'notify-quiet-timezone' })
        .props.onChange({ target: { value: 'America/Los_Angeles' } });
    });
    await act(async () => root.update(render()));
    assert.equal(calls.at(-1).args.patch.quietHours.timezone, 'America/Los_Angeles');

    await act(async () => {
      await root.root
        .findByProps({ id: 'notify-quiet-allow-urgent' })
        .props.onChange({ target: { checked: false } });
    });
    assert.equal(calls.at(-1).args.patch.quietHours.allowUrgent, false);
  } finally {
    await act(async () => root.unmount());
  }
});

test('Opt-in Two-Way Telegram replies, DM policy, and pending pairing Approve / Decline', async t => {
  stubBrowser(t);
  const calls = [];
  let state = {
    view: {},
    notificationSettings: {
      channels: {
        telegram: {
          enabled: true,
          botTokenConfigured: true,
          botUsername: 'amp_bot',
          chatId: '424242',
          ownerLabel: '@alice',
          twoWay: {
            enabled: false,
            dmPolicy: 'allowlist',
            pendingPairings: [
              { code: 'ABCD1234', senderName: 'Bob (@bob)' },
              { code: 'WXYZ9876', senderName: 'Carol (@carol)' },
            ],
          },
        },
      },
    },
  };
  let root;

  const actFn = async (action, args) => {
    calls.push({ action, args });
    if (action === 'notifications.configure' && args?.patch?.channels?.telegram?.twoWay) {
      state = {
        ...state,
        notificationSettings: {
          ...state.notificationSettings,
          channels: {
            telegram: {
              ...state.notificationSettings.channels.telegram,
              twoWay: {
                ...state.notificationSettings.channels.telegram.twoWay,
                ...args.patch.channels.telegram.twoWay,
              },
            },
          },
        },
      };
    }
    return { accepted: true };
  };

  const render = () =>
    React.createElement(NotificationSettings, {
      state,
      act: actFn,
      sendRequest: async () => ({ accepted: true }),
    });

  await act(async () => {
    root = create(render());
  });

  try {
    // Plain-language note visible even while off; options hidden until opt-in
    const initial = treeText(root);
    assert.match(initial, /Swipe-reply to any alert in Telegram/);
    assert.match(initial, /Tool approvals always stay inside Amplifier/);
    assert.equal(root.root.findAllByProps({ 'data-part': 'telegram-twoway-options' }).length, 0);

    // Enable two-way replies
    await act(async () => {
      await root.root
        .findByProps({ id: 'notify-telegram-twoway' })
        .props.onChange({ target: { checked: true } });
    });
    await act(async () => root.update(render()));

    assert.equal(calls.at(-1).action, 'notifications.configure');
    assert.equal(calls.at(-1).args.patch.channels.telegram.twoWay.enabled, true);

    // DM policy selector & Pending pairing requests appear
    const dmSelect = root.root.findByProps({ id: 'notify-telegram-dm-policy' });
    assert.equal(dmSelect.props.value, 'allowlist');
    await act(async () => {
      await dmSelect.props.onChange({ target: { value: 'pairing' } });
    });
    await act(async () => root.update(render()));
    assert.equal(calls.at(-1).args.patch.channels.telegram.twoWay.dmPolicy, 'pairing');

    // Approve ABCD1234
    const approveBtn = root.root.findByProps({
      'data-pairing-code': 'ABCD1234',
      'data-pairing-decision': 'approve',
    });
    await act(async () => {
      await approveBtn.props.onClick();
    });
    assert.deepEqual(calls.at(-1), {
      action: 'notifications.telegram.approvePairing',
      args: { code: 'ABCD1234', approve: true },
    });
    assert.equal(
      root.root.findAllByProps({ 'data-pairing-code': 'ABCD1234' }).length,
      0,
      'Settled pairing row is removed from the pending list'
    );

    // Decline WXYZ9876
    const declineBtn = root.root.findByProps({
      'data-pairing-code': 'WXYZ9876',
      'data-pairing-decision': 'decline',
    });
    await act(async () => {
      await declineBtn.props.onClick();
    });
    assert.deepEqual(calls.at(-1), {
      action: 'notifications.telegram.approvePairing',
      args: { code: 'WXYZ9876', approve: false },
    });
    assert.equal(root.root.findAllByProps({ 'data-part': 'telegram-pending-pairings' }).length, 0);
  } finally {
    await act(async () => root.unmount());
  }
});

test('QR SVG sanitizer, Telegram URL validator, CX8 product naming, and Settings catalog parity', () => {
  // Security helpers reject active content and non-t.me URLs
  assert.equal(
    sanitizeQrSvgToDataUri('<svg><script>alert(1)</script></svg>'),
    null
  );
  assert.equal(
    sanitizeQrSvgToDataUri('<svg onload="alert(1)"><rect/></svg>'),
    null
  );
  assert.equal(
    sanitizeQrSvgToDataUri('<svg><a xlink:href="https://evil.example"><rect/></a></svg>'),
    null
  );
  assert.match(
    sanitizeQrSvgToDataUri('<svg viewBox="0 0 21 21"><path d="M0 0h1v1H0z"/></svg>'),
    /^data:image\/svg\+xml;charset=utf-8,/
  );

  assert.equal(safeTelegramLink('javascript:alert(1)'), null);
  assert.equal(safeTelegramLink('https://evil.example/start'), null);
  assert.equal(safeTelegramLink('https://t.me/my_bot?start=abc123'), 'https://t.me/my_bot?start=abc123');

  assert.doesNotMatch(
    sanitizeNotificationError(new Error('Failed with 123456789:AAH_abcdefghijklmnopqrstuvwxyz')),
    /AAH_abcdef/
  );

  // CX8: Product name is always "Amplifier", never "Unified"
  const html = renderToStaticMarkup(
    React.createElement(NotificationSettings, {
      state: {
        notificationSettings: {
          quietHours: { enabled: true },
          channels: {
            telegram: {
              enabled: true,
              botTokenConfigured: true,
              botUsername: 'amp_bot',
              chatId: '42',
              twoWay: { enabled: true, dmPolicy: 'pairing', pendingPairings: [{ code: '12345678', senderName: 'Alex' }] },
            },
          },
        },
      },
      act: () => {},
    })
  );
  assert.doesNotMatch(html, /\bUnified\b/i, 'CX8: UI must call the product Amplifier, never Unified');

  // Settings catalog search parity
  for (const query of [
    'Telegram notifications',
    'Two-way Telegram replies',
    'Quiet hours',
    'Test notification',
  ]) {
    assert.ok(
      searchSettings(query).some(row => row.page === 'notifications'),
      `Settings search must find "${query}" on notifications page`
    );
  }
  const appearance = settingsCatalog.categories.find(c => c.id === 'appearance');
  const notificationsPage = appearance.pages.find(p => p.id === 'notifications');
  assert.ok(notificationsPage.readActions.includes('notifications.status'));
  for (const action of [
    'notifications.configure',
    'notifications.test',
    'notifications.telegram.pairStart',
  ]) {
    assert.ok(
      notificationsPage.writeActions.includes(action),
      `notifications page catalog must reference ${action}`
    );
  }
});

test('Telegram manual Chat ID fallback, trigger checkboxes, silent toggle, and Delivery needs attention pill', async t => {
  stubBrowser(t);
  const calls = [];
  let root;

  const actFn = async (action, args) => {
    calls.push({ action, args });
    return { accepted: true };
  };

  await act(async () => {
    root = create(
      React.createElement(NotificationSettings, {
        state: {
          view: {},
          notificationSettings: {
            channels: {
              telegram: {
                enabled: true,
                botTokenConfigured: true,
                botUsername: 'amp_bot',
                chatId: '',
                lastError: 'Chat not found',
              },
            },
          },
        },
        act: actFn,
        sendRequest: async () => ({ accepted: true }),
      })
    );
  });

  try {
    assert.equal(
      root.root.findByProps({ 'data-part': 'telegram-status-pill' }).children.join(''),
      'Delivery needs attention'
    );
    assert.match(treeText(root), /Enter Chat ID manually/);

    // Save manual Chat ID
    await act(async () => {
      root.root
        .findByProps({ id: 'notify-telegram-chat-id' })
        .props.onChange({ target: { value: '-10099887766' } });
    });
    await act(async () => {
      await findButton(root, 'Save Chat ID').props.onClick();
    });
    assert.deepEqual(calls.at(-1), {
      action: 'notifications.configure',
      args: { patch: { channels: { telegram: { chatId: '-10099887766' } } } },
    });

    // Toggle silent and Errors trigger
    await act(async () => {
      await root.root
        .findByProps({ id: 'notify-telegram-silent' })
        .props.onChange({ target: { checked: true } });
    });
    assert.deepEqual(calls.at(-1), {
      action: 'notifications.configure',
      args: { patch: { channels: { telegram: { silent: true } } } },
    });

    await act(async () => {
      await root.root
        .findByProps({ id: 'notify-telegram-trigger-failed' })
        .props.onChange({ target: { checked: false } });
    });
    assert.deepEqual(calls.at(-1), {
      action: 'notifications.configure',
      args: {
        patch: {
          channels: {
            telegram: {
              triggers: { completed: true, needsInput: true, failed: false },
            },
          },
        },
      },
    });
  } finally {
    await act(async () => root.unmount());
  }
});

