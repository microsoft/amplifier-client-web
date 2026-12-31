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
  formatCredentialError,
  normalizeNotificationState,
} = await vite.ssrLoadModule('/src/notification-settings.jsx');
const { SettingsDraftProvider } = await vite.ssrLoadModule('/src/settings-drafts.jsx');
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

const collectText = node =>
  typeof node === 'string'
    ? node
    : Array.isArray(node?.children)
      ? node.children.map(collectText).join('')
      : '';

const findButton = (root, text) =>
  root.root
    .findAllByType('button')
    .find(node => node.children.some(child => String(child).includes(text)));

const syncConfigureReceipt = (opNum, result = {}) => ({
  accepted: true,
  operationId: `sync-cfg-${opNum}`,
  result,
});

// Matches src/api.js request() rejection shape: throws Error with { code, status, accepted }.
const apiRejection = (message, { code, status, accepted = false }) =>
  Object.assign(new Error(message), { code, status, accepted });

test('Telegram bot token submits write-only to POST /api/notifications/credentials, clears immediately, never enters action args, and uses zero-echo errors', async t => {
  stubBrowser(t);
  const CANARY_TOKEN = '987654321:AAH_super_secret_bot_token_canary_99';
  const actCalls = [];
  const credCalls = [];
  let credMode = 'ok';
  let root;

  const actFn = async (action, args) => {
    actCalls.push({ action, args });
    return syncConfigureReceipt(actCalls.length);
  };
  const sendRequest = async (path, options) => {
    credCalls.push({ path, options });
    if (credMode === 'telegram_unauthorized') {
      throw apiRejection(`Raw server leak containing ${CANARY_TOKEN} and internal stack`, {
        status: 400,
        code: 'unauthorized',
      });
    }
    if (credMode === 'network_error') {
      throw apiRejection(`Telegram getMe failed for ${CANARY_TOKEN}`, {
        status: 400,
        code: 'network_error',
      });
    }
    if (credMode === 'timeout') {
      throw apiRejection(`Telegram timeout for ${CANARY_TOKEN}`, {
        status: 400,
        code: 'timeout',
      });
    }
    if (credMode === 'session_expired') {
      throw apiRejection(`Auth failure ${CANARY_TOKEN}`, {
        status: 401,
        code: 'unauthorized',
      });
    }
    if (credMode === 'forbidden') {
      throw apiRejection('Arbitrary server text that must never be echoed', {
        status: 403,
        code: 'forbidden',
      });
    }
    if (options?.body?.botToken === '') {
      return {
        accepted: true,
        botUsername: null,
        notificationSettings: {
          channels: {
            telegram: {
              enabled: false,
              botTokenConfigured: false,
              botUsername: '',
              chatIdConfigured: false,
              paired: false,
              ownerLabel: '',
            },
          },
        },
      };
    }
    return {
      accepted: true,
      botUsername: 'amp_helper_bot',
      notificationSettings: {
        channels: {
          telegram: {
            enabled: false,
            botTokenConfigured: true,
            botUsername: 'amp_helper_bot',
            chatIdConfigured: false,
            paired: false,
            ownerLabel: '',
          },
        },
      },
    };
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

    // Zero-echo HTTP 400 + code:'unauthorized' (Telegram rejected bot token) must NEVER say session expired
    credMode = 'telegram_unauthorized';
    await act(async () => {
      tokenInput().props.onChange({ target: { value: CANARY_TOKEN } });
    });
    await act(async () => {
      await findButton(root, 'Save token').props.onClick();
    });
    const alertText = () =>
      root.root.findAllByProps({ role: 'alert' }).map(collectText).join(' ');
    const tgRejectAlert = alertText();
    assert.equal(
      tgRejectAlert,
      'That Telegram bot token was rejected by Telegram. Check the token and try again.'
    );
    assert.doesNotMatch(tgRejectAlert, /session has expired/i);
    assert.doesNotMatch(tgRejectAlert, /Raw server leak/);
    assert.doesNotMatch(tgRejectAlert, /super_secret_bot_token_canary/);

    // Zero-echo network_error and timeout map to Telegram reachability message
    for (const mode of ['network_error', 'timeout']) {
      credMode = mode;
      await act(async () => {
        await findButton(root, 'Save token').props.onClick();
      });
      const netAlert = alertText();
      assert.equal(
        netAlert,
        'Could not reach Telegram right now. Check your connection and try again.'
      );
      assert.doesNotMatch(netAlert, /super_secret_bot_token_canary/);
    }

    // Zero-echo HTTP 401 maps to browser session expiry
    credMode = 'session_expired';
    await act(async () => {
      await findButton(root, 'Save token').props.onClick();
    });
    assert.equal(alertText(), 'Your session has expired. Sign in again and retry.');

    // Zero-echo credential error on HTTP 403
    credMode = 'forbidden';
    await act(async () => {
      await findButton(root, 'Save token').props.onClick();
    });
    const forbiddenAlert = alertText();
    assert.match(forbiddenAlert, /Only a signed-in browser session/);
    assert.doesNotMatch(forbiddenAlert, /Arbitrary server text/);

    // Successful save clears input and shows Saved privately
    credMode = 'ok';
    await act(async () => {
      await findButton(root, 'Save token').props.onClick();
    });

    assert.equal(credCalls.length, 6);
    assert.equal(credCalls[5].path, '/api/notifications/credentials');
    assert.equal(credCalls[5].options.method, 'POST');
    assert.deepEqual(credCalls[5].options.body, {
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
    assert.equal(credCalls.length, 7);
    assert.deepEqual(credCalls[6].options.body, { channel: 'telegram', botToken: '' });
    assert.ok(root.root.findByProps({ id: 'notify-telegram-token' }));
  } finally {
    await act(async () => root.unmount());
  }
});

test('Clearing then replacing Telegram bot token with an existing paired chat reconciles strictly against server notificationSettings', async t => {
  stubBrowser(t);
  let state = {
    view: {},
    notificationSettings: {
      channels: {
        telegram: {
          enabled: true,
          botTokenConfigured: true,
          botUsername: 'old_amp_bot',
          chatIdConfigured: true,
          paired: true,
          ownerLabel: '@alice',
          lastDelivery: { status: 'sent', detail: 'OK' },
        },
      },
    },
  };
  const actCalls = [];
  let root;

  const sendRequest = async (_path, options) => {
    const isClear = options?.body?.botToken === '';
    if (isClear) {
      // Real #3393 server contract: clearing bot token retains chatIdConfigured & ownerLabel, sets enabled:false & botUsername:''
      state = {
        ...state,
        notificationSettings: {
          ...state.notificationSettings,
          channels: {
            telegram: {
              ...state.notificationSettings.channels.telegram,
              enabled: false,
              botTokenConfigured: false,
              botUsername: '',
            },
          },
        },
      };
      return {
        accepted: true,
        botUsername: null,
        notificationSettings: state.notificationSettings,
      };
    }
    state = {
      ...state,
      notificationSettings: {
        ...state.notificationSettings,
        channels: {
          telegram: {
            ...state.notificationSettings.channels.telegram,
            enabled: false,
            botTokenConfigured: true,
            botUsername: 'new_amp_bot',
          },
        },
      },
    };
    return {
      accepted: true,
      botUsername: 'new_amp_bot',
      notificationSettings: state.notificationSettings,
    };
  };

  const actFn = async (action, args) => {
    actCalls.push({ action, args });
    if (action === 'notifications.test') {
      return { accepted: true, result: { channel: 'telegram', status: 'sent', detail: 'Delivered' } };
    }
    return syncConfigureReceipt(actCalls.length, state.notificationSettings);
  };

  const render = () =>
    React.createElement(NotificationSettings, { state, act: actFn, sendRequest });

  await act(async () => {
    root = create(render());
  });

  try {
    assert.equal(root.root.findByProps({ id: 'notify-telegram-test' }).props.disabled, false);
    assert.match(treeText(root), /Paired · @alice/);

    // Clear token: server retains chatIdConfigured and ownerLabel ('@alice') while disabling & clearing botUsername
    await act(async () => {
      await findButton(root, 'Clear').props.onClick();
    });
    await act(async () => root.update(render()));

    assert.equal(root.root.findByProps({ id: 'notify-telegram-enabled' }).props.checked, false);
    assert.equal(root.root.findByProps({ id: 'notify-telegram-test' }).props.disabled, true);
    assert.match(treeText(root), /Paired · @alice/, 'Server-retained ownerLabel must not be wiped locally');
    assert.equal(
      root.root.findByProps({ id: 'notify-telegram-chat-id' }).props.placeholder,
      'Saved privately \u2014 enter a new Chat ID to replace',
      'Server-retained chatIdConfigured must keep private placeholder without exposing raw chatId'
    );

    // Save replacement token: chatIdConfigured & ownerLabel remain consistent with server and Send test re-enables immediately
    await act(async () => {
      root.root
        .findByProps({ id: 'notify-telegram-token' })
        .props.onChange({ target: { value: '123456789:AAH_replacement_token_value_12345' } });
    });
    await act(async () => {
      await findButton(root, 'Save token').props.onClick();
    });
    await act(async () => root.update(render()));

    assert.equal(
      root.root.findByProps({ 'data-part': 'telegram-status-pill' }).children.join(''),
      'Connected · @new_amp_bot'
    );
    assert.match(treeText(root), /Paired · @alice/);
    const testBtn = root.root.findByProps({ id: 'notify-telegram-test' });
    assert.equal(testBtn.props.disabled, false, 'Send test must re-enable once token is replaced with retained chatIdConfigured');
    await act(async () => {
      await testBtn.props.onClick();
    });
    assert.deepEqual(actCalls.at(-1), { action: 'notifications.test', args: { channel: 'telegram' } });
    assert.match(treeText(root), /Delivered/);
  } finally {
    await act(async () => root.unmount());
  }
});

test('Clearing Telegram bot token mid-pairStart resets pairBusy cleanly and discards late pairStart without pairCancel', async t => {
  stubBrowser(t);
  let resolvePairStart;
  const calls = [];
  let root;

  const actFn = async (action, args) => {
    calls.push({ action, args });
    if (action === 'notifications.telegram.pairStart') {
      return new Promise(resolve => {
        resolvePairStart = resolve;
      });
    }
    return { accepted: true, result: {} };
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
        sendRequest: async () => ({
          accepted: true,
          botUsername: null,
          notificationSettings: {
            channels: {
              telegram: {
                enabled: false,
                botTokenConfigured: false,
                botUsername: '',
                chatIdConfigured: false,
                paired: false,
                ownerLabel: '',
              },
            },
          },
        }),
      })
    );
  });

  try {
    let startPromise;
    await act(async () => {
      startPromise = findButton(root, 'Connect in Telegram').props.onClick();
    });
    assert.ok(findButton(root, 'Preparing link'), 'pairBusy is active while pairStart is in flight');

    // User clicks Clear while pairStart is still pending
    await act(async () => {
      await findButton(root, 'Clear').props.onClick();
    });

    // pairBusy must be cleared immediately (button label returns from Preparing link…)
    assert.equal(findButton(root, 'Preparing link'), undefined);
    assert.ok(findButton(root, 'Connect in Telegram'));

    // Late pairStart resolution must be ignored locally without sending pairCancel (token clear already invalidated server pairing)
    await act(async () => {
      resolvePairStart({
        accepted: true,
        result: {
          active: true,
          deepLink: 'https://t.me/amp_bot?start=late',
          qrSvg: '<svg><rect/></svg>',
          botUsername: 'amp_bot',
        },
      });
      await startPromise;
    });
    assert.equal(root.root.findAllByProps({ 'data-part': 'telegram-pairing-active' }).length, 0);
    assert.equal(
      calls.filter(c => c.action === 'notifications.telegram.pairCancel').length,
      0,
      'Late pairStart superseded by token clear must not dispatch pairCancel'
    );
  } finally {
    await act(async () => root.unmount());
  }
});

test('Replacing Telegram bot token invalidates active/in-flight pairing, clears poll timers, and drops late pairStart from old token', async t => {
  stubBrowser(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });

  let resolvePairStart;
  let pairStartMode = 'immediate';
  const calls = [];
  let root;

  const actFn = async (action, args) => {
    calls.push({ action, args });
    if (action === 'notifications.telegram.pairStart') {
      if (pairStartMode === 'immediate') {
        return {
          accepted: true,
          result: {
            deepLink: 'https://t.me/old_amp_bot?start=active-old',
            qrSvg: '<svg><rect/></svg>',
            botUsername: 'old_amp_bot',
          },
        };
      }
      return new Promise(resolve => {
        resolvePairStart = resolve;
      });
    }
    return { accepted: true, result: {} };
  };

  let replaceCount = 0;
  const sendRequest = async () => {
    replaceCount += 1;
    const botUsername = `new_amp_bot_${replaceCount}`;
    return {
      accepted: true,
      botUsername,
      notificationSettings: {
        channels: {
          telegram: {
            enabled: false,
            botTokenConfigured: true,
            botUsername,
            chatIdConfigured: false,
            paired: false,
            ownerLabel: '',
          },
        },
      },
    };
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
                botUsername: 'old_amp_bot',
              },
            },
          },
        },
        act: actFn,
        sendRequest,
      })
    );
  });

  try {
    // 1) Active pairing session with pending poll timer is immediately invalidated on token replace
    await act(async () => {
      await findButton(root, 'Connect in Telegram').props.onClick();
    });
    assert.ok(root.root.findByProps({ 'data-part': 'telegram-pairing-active' }));

    await act(async () => {
      findButton(root, 'Replace').props.onClick();
    });
    await act(async () => {
      root.root
        .findByProps({ id: 'notify-telegram-token' })
        .props.onChange({ target: { value: '123456789:AAH_replacement_token_one_12345' } });
    });
    await act(async () => {
      await findButton(root, 'Save token').props.onClick();
    });

    assert.equal(
      root.root.findAllByProps({ 'data-part': 'telegram-pairing-active' }).length,
      0,
      'Replacing bot token must immediately clear any active pairing session'
    );
    await act(async () => {
      t.mock.timers.tick(6000);
      await Promise.resolve();
    });
    assert.equal(
      calls.filter(c => c.action === 'notifications.telegram.pairPoll').length,
      0,
      'Replacing bot token must clear any pending pairPoll timer'
    );

    // 2) Delayed pairStart from old token cannot install obsolete pairing link after token replacement
    pairStartMode = 'delayed';
    let startPromise;
    await act(async () => {
      startPromise = findButton(root, 'Connect in Telegram').props.onClick();
    });
    assert.ok(findButton(root, 'Preparing link'), 'pairBusy is active while pairStart is in flight');

    await act(async () => {
      findButton(root, 'Replace').props.onClick();
    });
    await act(async () => {
      root.root
        .findByProps({ id: 'notify-telegram-token' })
        .props.onChange({ target: { value: '123456789:AAH_replacement_token_two_12345' } });
    });
    await act(async () => {
      await findButton(root, 'Save token').props.onClick();
    });

    assert.equal(findButton(root, 'Preparing link'), undefined, 'pairBusy resets on token replacement');
    assert.ok(findButton(root, 'Connect in Telegram'));

    await act(async () => {
      resolvePairStart({
        accepted: true,
        result: {
          deepLink: 'https://t.me/old_amp_bot?start=obsolete',
          qrSvg: '<svg><rect/></svg>',
          botUsername: 'old_amp_bot',
        },
      });
      await startPromise;
    });

    assert.equal(
      root.root.findAllByProps({ 'data-part': 'telegram-pairing-active' }).length,
      0,
      'Late pairStart from old token must not install an obsolete pairing link'
    );
    assert.doesNotMatch(treeText(root), /old_amp_bot\?start=obsolete/);
    assert.equal(
      calls.filter(c => c.action === 'notifications.telegram.pairCancel').length,
      0,
      'Late pairStart superseded by token replacement must not dispatch pairCancel'
    );

    // 3) Already-cancelled late pairStart ({ active: false, cancelled: true }) must NOT fire pairCancel
    const cancelCountBefore = calls.filter(
      c => c.action === 'notifications.telegram.pairCancel'
    ).length;
    await act(async () => {
      startPromise = findButton(root, 'Connect in Telegram').props.onClick();
    });
    await act(async () => {
      findButton(root, 'Replace').props.onClick();
    });
    await act(async () => {
      root.root
        .findByProps({ id: 'notify-telegram-token' })
        .props.onChange({ target: { value: '123456789:AAH_replacement_token_three_123' } });
    });
    await act(async () => {
      await findButton(root, 'Save token').props.onClick();
    });
    await act(async () => {
      resolvePairStart({
        accepted: true,
        result: { active: false, cancelled: true },
      });
      await startPromise;
    });
    assert.equal(
      calls.filter(c => c.action === 'notifications.telegram.pairCancel').length,
      cancelCountBefore,
      'Already-cancelled pairStart result (active: false) must not dispatch pairCancel'
    );
  } finally {
    await act(async () => root.unmount());
  }
});

test('Late active pairStart from before token replacement does not cancel or disturb a newer active pairing', async t => {
  stubBrowser(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });

  let resolveOldPairStart;
  let pairStartCount = 0;
  const calls = [];
  let root;

  const actFn = async (action, args) => {
    calls.push({ action, args });
    if (action === 'notifications.telegram.pairStart') {
      pairStartCount += 1;
      if (pairStartCount === 1) {
        return new Promise(resolve => {
          resolveOldPairStart = resolve;
        });
      }
      return {
        accepted: true,
        result: {
          active: true,
          deepLink: 'https://t.me/new_amp_bot?start=pairing-2',
          qrSvg: '<svg><rect width="10" height="10"/></svg>',
          botUsername: 'new_amp_bot',
        },
      };
    }
    return { accepted: true, result: {} };
  };

  const sendRequest = async () => ({
    accepted: true,
    botUsername: 'new_amp_bot',
    notificationSettings: {
      channels: {
        telegram: {
          enabled: false,
          botTokenConfigured: true,
          botUsername: 'new_amp_bot',
          chatIdConfigured: false,
          paired: false,
          ownerLabel: '',
        },
      },
    },
  });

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
                botUsername: 'old_amp_bot',
              },
            },
          },
        },
        act: actFn,
        sendRequest,
      })
    );
  });

  try {
    // 1) Start pairStart #1 and keep its promise pending
    let oldStartPromise;
    await act(async () => {
      oldStartPromise = findButton(root, 'Connect in Telegram').props.onClick();
    });
    assert.ok(findButton(root, 'Preparing link'), 'pairBusy is active while pairStart #1 is in flight');

    // 2) Replace the bot token while pairStart #1 is still in flight
    await act(async () => {
      findButton(root, 'Replace').props.onClick();
    });
    await act(async () => {
      root.root
        .findByProps({ id: 'notify-telegram-token' })
        .props.onChange({ target: { value: '123456789:AAH_replacement_token_new_bot' } });
    });
    await act(async () => {
      await findButton(root, 'Save token').props.onClick();
    });

    // 3) Start replacement pairStart #2 (resolves active immediately)
    await act(async () => {
      await findButton(root, 'Connect in Telegram').props.onClick();
    });
    assert.equal(pairStartCount, 2);
    assert.ok(root.root.findByProps({ 'data-part': 'telegram-pairing-active' }));
    assert.ok(
      root.root
        .findAllByType('a')
        .some(a => a.props.href === 'https://t.me/new_amp_bot?start=pairing-2'),
      'Pairing #2 deep link must be active in UI'
    );

    // 4) Resolve the stale pairStart #1 with active: true after pairing #2 is already active
    await act(async () => {
      resolveOldPairStart({
        accepted: true,
        result: {
          active: true,
          deepLink: 'https://t.me/old_amp_bot?start=pairing-1-stale',
          qrSvg: '<svg><circle r="5"/></svg>',
          botUsername: 'old_amp_bot',
        },
      });
      await oldStartPromise;
    });

    // Must dispatch ZERO pairCancel calls AND keep pairing #2 active and intact
    assert.equal(
      calls.filter(c => c.action === 'notifications.telegram.pairCancel').length,
      0,
      'Late active pairStart #1 must NEVER dispatch pairCancel and kill pairing #2'
    );
    assert.equal(
      root.root.findAllByProps({ 'data-part': 'telegram-pairing-active' }).length,
      1,
      'UI must keep pairing #2 active'
    );
    assert.ok(
      root.root
        .findAllByType('a')
        .some(a => a.props.href === 'https://t.me/new_amp_bot?start=pairing-2'),
      'UI must retain pairing #2 deep link intact'
    );
    assert.doesNotMatch(
      treeText(root),
      /old_amp_bot\?start=pairing-1-stale/,
      'Stale pairing #1 link must never overwrite pairing #2'
    );
  } finally {
    await act(async () => root.unmount());
  }
});

test('Unmounting while pairStart is in-flight fires pairCancel only when pairStart resolves active (not rejected or already cancelled)', async t => {
  stubBrowser(t);

  const cases = [
    {
      name: 'accepted active',
      response: {
        accepted: true,
        result: {
          deepLink: 'https://t.me/amp_bot?start=orphan',
          qrSvg: '<svg><rect/></svg>',
          botUsername: 'amp_bot',
        },
      },
      expectCancel: true,
    },
    {
      name: 'accepted already-cancelled',
      response: { accepted: true, result: { active: false, cancelled: true } },
      expectCancel: false,
    },
    {
      name: 'rejected',
      response: { accepted: false, error: 'Bot token invalid' },
      expectCancel: false,
    },
  ];

  for (const { name, response, expectCancel } of cases) {
    let resolvePairStart;
    const calls = [];
    let root;

    const actFn = async (action, args) => {
      calls.push({ action, args });
      if (action === 'notifications.telegram.pairStart') {
        return new Promise(resolve => {
          resolvePairStart = resolve;
        });
      }
      return { accepted: true, result: {} };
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

    let startPromise;
    await act(async () => {
      startPromise = findButton(root, 'Connect in Telegram').props.onClick();
    });
    assert.deepEqual(calls, [{ action: 'notifications.telegram.pairStart', args: {} }]);

    // Unmount BEFORE pairStart resolves
    await act(async () => {
      root.unmount();
    });
    assert.equal(
      calls.filter(c => c.action === 'notifications.telegram.pairCancel').length,
      0,
      'pairCancel is not fired before pairStart resolves'
    );

    // Now pairStart resolves after unmount
    await act(async () => {
      resolvePairStart(response);
      await startPromise;
    });

    const cancelCalls = calls.filter(c => c.action === 'notifications.telegram.pairCancel');
    if (expectCancel) {
      assert.deepEqual(
        cancelCalls,
        [{ action: 'notifications.telegram.pairCancel', args: {} }],
        `Late ${name} pairStart after unmount must immediately fire pairCancel`
      );
    } else {
      assert.equal(
        cancelCalls.length,
        0,
        `Late ${name} pairStart after unmount must not fire pairCancel`
      );
    }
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
      return {
        accepted: true,
        result: { channel: 'ntfy', status: 'sent', detail: 'Delivered to ntfy' },
      };
    }
    return syncConfigureReceipt(actCalls.length, args?.patch || {});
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

    // Trigger toggle dispatches synchronous notifications.configure and re-enables immediately
    const failedTrigger = () => root.root.findByProps({ id: 'notify-ntfy-trigger-failed' });
    await act(async () => {
      await failedTrigger().props.onChange({ target: { checked: false } });
    });
    assert.equal(failedTrigger().props.disabled, false);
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

test('2-stroke Telegram pairing flow uses empty {} args, stops when paired, supports Cancel, and allows disabling Telegram right after pairing', async t => {
  stubBrowser(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });

  const calls = [];
  let pollCount = 0;
  let state = {
    view: {},
    notificationSettings: {
      channels: {
        telegram: {
          enabled: false,
          botTokenConfigured: true,
          botUsername: 'amp_bot',
          chatIdConfigured: false,
          paired: false,
          ownerLabel: '',
        },
      },
    },
  };
  let root;

  const sampleQr =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>';

  const actFn = async (action, args) => {
    calls.push({ action, args });
    if (action === 'notifications.telegram.pairStart') {
      return {
        accepted: true,
        result: {
          deepLink: 'https://t.me/amp_bot?start=pair-code-xyz',
          qrSvg: sampleQr,
          botUsername: 'amp_bot',
        },
      };
    }
    if (action === 'notifications.telegram.pairPoll') {
      pollCount += 1;
      if (pollCount < 2) {
        return {
          accepted: true,
          result: { paired: false, active: true, expired: false },
        };
      }
      return {
        accepted: true,
        result: {
          paired: true,
          active: false,
          expired: false,
          chatIdConfigured: true,
          ownerLabel: '@alice',
          botUsername: 'amp_bot',
        },
      };
    }
    if (action === 'notifications.configure' && args?.patch?.channels?.telegram) {
      const { chatId, ...restPatch } = args.patch.channels.telegram;
      state = {
        ...state,
        notificationSettings: {
          ...state.notificationSettings,
          channels: {
            telegram: {
              ...state.notificationSettings.channels.telegram,
              chatIdConfigured: chatId !== undefined ? Boolean(chatId) : true,
              paired: chatId !== undefined ? Boolean(chatId) : true,
              ownerLabel: '@alice',
              ...restPatch,
            },
          },
        },
      };
      return syncConfigureReceipt(calls.length, state.notificationSettings);
    }
    return { accepted: true, result: {} };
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
    // Initially "Finish connecting"
    assert.equal(
      root.root.findByProps({ 'data-part': 'telegram-status-pill' }).children.join(''),
      'Finish connecting'
    );

    // Click Connect in Telegram -> pairStart with {}
    await act(async () => {
      await findButton(root, 'Connect in Telegram').props.onClick();
    });
    assert.deepEqual(calls[0], { action: 'notifications.telegram.pairStart', args: {} });

    // Deep link and safe QR image are rendered
    const deepLink = root.root.findByProps({ 'data-part': 'telegram-deep-link' });
    assert.equal(deepLink.props.href, 'https://t.me/amp_bot?start=pair-code-xyz');
    assert.equal(deepLink.props.target, '_blank');
    const qrImg = root.root.findByType('img');
    assert.match(qrImg.props.src, /^data:image\/svg\+xml;charset=utf-8,/);

    // First 2s tick -> active & not paired yet
    await act(async () => {
      t.mock.timers.tick(2000);
      await Promise.resolve();
    });
    assert.equal(pollCount, 1);
    assert.deepEqual(calls.at(-1), { action: 'notifications.telegram.pairPoll', args: {} });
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
      'Connected \u00b7 @amp_bot'
    );
    assert.match(treeText(root), /@alice/);
    assert.equal(root.root.findByProps({ id: 'notify-telegram-enabled' }).props.checked, true);

    // Further ticks do not poll anymore
    await act(async () => {
      t.mock.timers.tick(6000);
      await Promise.resolve();
    });
    assert.equal(pollCount, 2);

    // Disabling Telegram right after pairing must immediately reflect saved server state (not snap back to true!)
    await act(async () => {
      await root.root
        .findByProps({ id: 'notify-telegram-enabled' })
        .props.onChange({ target: { checked: false } });
    });
    await act(async () => root.update(render()));
    assert.deepEqual(calls.at(-1), {
      action: 'notifications.configure',
      args: { patch: { channels: { telegram: { enabled: false } } } },
    });
    assert.equal(
      root.root.findByProps({ id: 'notify-telegram-enabled' }).props.checked,
      false,
      'Telegram toggle must immediately reflect enabled: false after pairing'
    );

    // Reconnect + Cancel dispatches pairCancel with empty {} args and stops polling
    pollCount = 0;
    await act(async () => {
      await findButton(root, 'Reconnect in Telegram').props.onClick();
    });
    assert.ok(root.root.findByProps({ 'data-part': 'telegram-pairing-active' }));
    await act(async () => {
      await findButton(root, 'Cancel').props.onClick();
    });
    assert.deepEqual(calls.at(-1), { action: 'notifications.telegram.pairCancel', args: {} });
    await act(async () => {
      t.mock.timers.tick(4000);
      await Promise.resolve();
    });
    assert.equal(pollCount, 0, 'Cancelled pairing must not keep polling');
  } finally {
    await act(async () => root.unmount());
  }
});

test('Pairing poll stops immediately on inactive session ({paired:false, active:false, expired:false}), rejected poll, and dispatches pairCancel on unmount', async t => {
  stubBrowser(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });

  const calls = [];
  let pollResponse = { accepted: true, result: { paired: false, active: false, expired: false } };
  let root;

  const actFn = async (action, args) => {
    calls.push({ action, args });
    if (action === 'notifications.telegram.pairStart') {
      return {
        accepted: true,
        result: {
          deepLink: 'https://t.me/amp_bot?start=pair-check',
          qrSvg: '<svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg>',
          botUsername: 'amp_bot',
        },
      };
    }
    if (action === 'notifications.telegram.pairPoll') {
      return pollResponse;
    }
    return { accepted: true, result: {} };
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
    // 1) Inactive session stops polling immediately
    await act(async () => {
      await findButton(root, 'Connect in Telegram').props.onClick();
    });
    await act(async () => {
      t.mock.timers.tick(2000);
      await Promise.resolve();
    });
    assert.equal(root.root.findAllByProps({ 'data-part': 'telegram-pairing-active' }).length, 0);
    assert.match(treeText(root), /Pairing session ended/);
    const pollCountAfterInactive = calls.filter(
      c => c.action === 'notifications.telegram.pairPoll'
    ).length;
    assert.equal(pollCountAfterInactive, 1);
    await act(async () => {
      t.mock.timers.tick(6000);
      await Promise.resolve();
    });
    assert.equal(
      calls.filter(c => c.action === 'notifications.telegram.pairPoll').length,
      1,
      'Must not continue polling after active: false'
    );

    // 2) Rejected poll stops polling immediately
    pollResponse = { accepted: false, error: 'Bot token invalid' };
    await act(async () => {
      await findButton(root, 'Connect in Telegram').props.onClick();
    });
    await act(async () => {
      t.mock.timers.tick(2000);
      await Promise.resolve();
    });
    assert.equal(root.root.findAllByProps({ 'data-part': 'telegram-pairing-active' }).length, 0);
    assert.match(treeText(root), /Bot token invalid/);
    const pollCountAfterReject = calls.filter(
      c => c.action === 'notifications.telegram.pairPoll'
    ).length;
    await act(async () => {
      t.mock.timers.tick(6000);
      await Promise.resolve();
    });
    assert.equal(
      calls.filter(c => c.action === 'notifications.telegram.pairPoll').length,
      pollCountAfterReject,
      'Must not continue polling after !response.accepted'
    );

    // 3) Active pairing on unmount dispatches notifications.telegram.pairCancel cleanly
    pollResponse = { accepted: true, result: { paired: false, active: true, expired: false } };
    await act(async () => {
      await findButton(root, 'Connect in Telegram').props.onClick();
    });
    assert.ok(root.root.findByProps({ 'data-part': 'telegram-pairing-active' }));
  } finally {
    await act(async () => root.unmount());
  }

  assert.deepEqual(
    calls.at(-1),
    { action: 'notifications.telegram.pairCancel', args: {} },
    'Unmounting during an active pairing session must dispatch pairCancel'
  );
});

test('Telegram Send test evaluates exact #3393 status (sent | error | skipped) and redacts URL-embedded bot tokens', async t => {
  stubBrowser(t);
  let testResult = { channel: 'telegram', status: 'sent', detail: 'Delivered' };
  const calls = [];
  let root;

  const actFn = async (action, args) => {
    calls.push({ action, args });
    return { accepted: true, result: testResult };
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
                chatIdConfigured: true,
                paired: true,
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

    // status: 'sent' -> Delivered
    await act(async () => {
      await testBtn.props.onClick();
    });
    assert.deepEqual(calls[0], { action: 'notifications.test', args: { channel: 'telegram' } });
    assert.match(treeText(root), /Delivered/);

    // status: 'error' with URL-embedded /bot<id>:<secret>/ token -> error notice with token redacted
    testResult = {
      channel: 'telegram',
      status: 'error',
      statusCode: 403,
      errorCode: 'forbidden',
      detail:
        'POST https://api.telegram.org/bot123456:AAH_leaked_secret_token_999999/sendMessage returned 403 Forbidden',
    };
    await act(async () => {
      await testBtn.props.onClick();
    });
    const errorRendered = treeText(root);
    assert.doesNotMatch(errorRendered, /"Delivered"/);
    assert.match(errorRendered, /returned 403 Forbidden/);
    assert.doesNotMatch(
      errorRendered,
      /AAH_leaked_secret_token_999999/,
      'Error must never echo a raw bot token, even inside /bot<id>:<secret>/ URLs'
    );
    assert.match(errorRendered, /\/bot\[redacted\]\/sendMessage/);

    // status: 'skipped' -> error/warning notice, never Delivered
    testResult = {
      channel: 'telegram',
      status: 'skipped',
      detail: 'Telegram channel is disabled',
    };
    await act(async () => {
      await testBtn.props.onClick();
    });
    assert.match(treeText(root), /Telegram channel is disabled/);
    assert.doesNotMatch(treeText(root), /"Delivered"/);

    // Missing status field must NEVER be treated as Delivered
    testResult = {};
    await act(async () => {
      await testBtn.props.onClick();
    });
    assert.match(treeText(root), /Could not deliver test notification to Telegram/);
    assert.doesNotMatch(treeText(root), /"Delivered"/);
  } finally {
    await act(async () => root.unmount());
  }
});

test('Quiet hours (07:00 default, blur-save skipping empty strings) and Message detail dispatch synchronous notifications.configure and handle rejections', async t => {
  stubBrowser(t);
  const calls = [];
  let rejectNext = false;
  let state = {
    view: {},
    notificationSettings: {
      previewMode: 'minimal',
      preview: false,
      quietHours: {
        enabled: false,
        start: '22:00',
        end: '07:00',
        timezone: 'local',
        allowUrgent: true,
      },
    },
  };
  let root;

  const actFn = async (action, args) => {
    calls.push({ action, args });
    if (rejectNext) {
      rejectNext = false;
      return { accepted: false, error: 'Validation failed for quiet hours' };
    }
    if (action === 'notifications.configure' && args?.patch) {
      state = {
        ...state,
        notificationSettings: { ...state.notificationSettings, ...args.patch },
      };
    }
    return syncConfigureReceipt(calls.length, state.notificationSettings);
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
    // Fallback end time when omitted is 07:00
    assert.equal(normalizeNotificationState({}).quietHours.end, '07:00');

    // Message detail defaults to Minimal (recommended) with tightened copy
    assert.equal(root.root.findByProps({ id: 'notify-preview-minimal' }).props.checked, true);
    assert.equal(root.root.findByProps({ id: 'notify-preview' }).props.checked, false);
    assert.match(treeText(root), /Chat title and status only\./);
    assert.doesNotMatch(treeText(root), /Zero prompt/);

    // Switch to Include a response preview -> synchronous receipt with operationId + result re-enables immediately
    await act(async () => {
      await root.root.findByProps({ id: 'notify-preview' }).props.onChange();
    });
    await act(async () => root.update(render()));
    assert.deepEqual(calls.at(-1), {
      action: 'notifications.configure',
      args: { patch: { previewMode: 'summary', preview: true } },
    });
    assert.equal(
      root.root.findByProps({ id: 'notify-preview' }).props.disabled,
      false,
      'Controls must re-enable immediately after synchronous configure receipt'
    );

    // Rejected save surfaces error and re-enables controls without hanging
    rejectNext = true;
    await act(async () => {
      await root.root.findByProps({ id: 'notify-preview-minimal' }).props.onChange();
    });
    assert.equal(root.root.findByProps({ id: 'notify-preview-minimal' }).props.disabled, false);
    assert.equal(root.root.findByProps({ id: 'notify-preview' }).props.checked, true);
    assert.match(treeText(root), /Validation failed for quiet hours/);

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
            end: '07:00',
            timezone: 'local',
            allowUrgent: true,
          },
        },
      },
    });

    // Quiet hours time input saves on blur (NOT onChange) and skips empty strings
    const callsBeforeTimeEdit = calls.length;
    await act(async () => {
      root.root
        .findByProps({ id: 'notify-quiet-start' })
        .props.onChange({ target: { value: '' } });
    });
    assert.equal(calls.length, callsBeforeTimeEdit, 'Time input must not dispatch onChange');
    await act(async () => {
      await root.root
        .findByProps({ id: 'notify-quiet-start' })
        .props.onBlur({ target: { value: '' } });
    });
    assert.equal(calls.length, callsBeforeTimeEdit, 'Empty time string on blur must be skipped');

    await act(async () => {
      root.root
        .findByProps({ id: 'notify-quiet-start' })
        .props.onChange({ target: { value: '23:00' } });
    });
    assert.equal(calls.length, callsBeforeTimeEdit);
    await act(async () => {
      await root.root
        .findByProps({ id: 'notify-quiet-start' })
        .props.onBlur({ target: { value: '23:00' } });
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

test('Opt-in Two-Way Telegram replies send narrow writable-only payloads, use senderLabel/senderId, and approve/decline pairings', async t => {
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
          chatIdConfigured: true,
          paired: true,
          ownerLabel: '@alice',
          twoWay: {
            enabled: false,
            dmPolicy: 'allowlist',
            allowFromCount: 2,
            pendingPairings: [
              { code: 'ABCD1234', senderLabel: 'Bob (@bob)', senderId: '1001' },
              { code: 'WXYZ9876', senderId: '2002' },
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
      return syncConfigureReceipt(calls.length, state.notificationSettings);
    }
    return { accepted: true, result: {} };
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

    // Enable two-way replies -> must send ONLY { twoWay: { enabled: true } }, NEVER pendingPairings
    await act(async () => {
      await root.root
        .findByProps({ id: 'notify-telegram-twoway' })
        .props.onChange({ target: { checked: true } });
    });
    await act(async () => root.update(render()));

    assert.deepEqual(calls.at(-1), {
      action: 'notifications.configure',
      args: { patch: { channels: { telegram: { twoWay: { enabled: true } } } } },
    });

    // Plain-language label "Who can message this bot", "Approved senders only" allowlist label, + senderLabel and senderId fallback
    const renderedTwoWay = treeText(root);
    assert.match(renderedTwoWay, /Who can message this bot/);
    assert.doesNotMatch(renderedTwoWay, /DM access/);
    assert.match(renderedTwoWay, /Approved senders only/);
    assert.doesNotMatch(renderedTwoWay, /Paired owner only/);
    assert.equal(
      root.root.findByProps({ 'data-part': 'telegram-allowlist-count' }).children.join(''),
      '2 approved senders saved privately.'
    );
    assert.match(renderedTwoWay, /Bob \(@bob\)/);
    assert.match(renderedTwoWay, /2002/);

    // DM policy selector -> must send ONLY { twoWay: { dmPolicy: 'pairing' } }, NEVER pendingPairings
    const dmSelect = root.root.findByProps({ id: 'notify-telegram-dm-policy' });
    assert.equal(dmSelect.props.value, 'allowlist');
    await act(async () => {
      await dmSelect.props.onChange({ target: { value: 'pairing' } });
    });
    await act(async () => root.update(render()));
    assert.deepEqual(calls.at(-1), {
      action: 'notifications.configure',
      args: { patch: { channels: { telegram: { twoWay: { dmPolicy: 'pairing' } } } } },
    });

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

test('QR SVG sanitizer, Telegram URL validator (userinfo/ports), URL-embedded token redaction, CX8 naming, headings, and Settings catalog parity', () => {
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

  // safeTelegramLink rejects non-https, non-t.me, userinfo, and ports
  assert.equal(safeTelegramLink('javascript:alert(1)'), null);
  assert.equal(safeTelegramLink('https://evil.example/start'), null);
  assert.equal(safeTelegramLink('https://user@t.me/my_bot?start=abc123'), null);
  assert.equal(safeTelegramLink('https://user:pass@t.me/my_bot?start=abc123'), null);
  assert.equal(safeTelegramLink('https://t.me:8443/my_bot?start=abc123'), null);
  assert.equal(safeTelegramLink('https://t.me/my_bot?start=abc123'), 'https://t.me/my_bot?start=abc123');

  // Token redaction handles both standalone tokens and URL-embedded /bot<id>:<secret>/ tokens
  const standaloneRedacted = sanitizeNotificationError(
    new Error('Failed with 123456789:AAH_abcdefghijklmnopqrstuvwxyz')
  );
  assert.doesNotMatch(standaloneRedacted, /AAH_abcdef/);
  assert.match(standaloneRedacted, /\[redacted\]/);

  const urlEmbeddedRedacted = sanitizeNotificationError(
    'Upstream error at https://api.telegram.org/bot123456:ABCDEFGHIJKLMNOPQRSTUVWXYZ123/getMe'
  );
  assert.doesNotMatch(urlEmbeddedRedacted, /ABCDEFGHIJKLMNOPQRSTUVWXYZ123/);
  assert.match(urlEmbeddedRedacted, /\/bot\[redacted\]\/getMe/);

  // Zero-echo credential error formatter ignores arbitrary error message strings and maps #3393 codes accurately
  assert.doesNotMatch(
    formatCredentialError({ message: 'SECRET_ECHO_12345', status: 500 }),
    /SECRET_ECHO_12345/
  );
  assert.equal(
    formatCredentialError({ message: 'SECRET_ECHO', status: 401 }),
    'Your session has expired. Sign in again and retry.'
  );
  assert.equal(
    formatCredentialError({ message: 'SECRET_ECHO', status: 400, code: 'unauthorized' }),
    'That Telegram bot token was rejected by Telegram. Check the token and try again.'
  );
  assert.notEqual(
    formatCredentialError({ message: 'SECRET_ECHO', code: 'unauthorized' }),
    'Your session has expired. Sign in again and retry.',
    'Only HTTP 401 may report browser session expiry'
  );
  assert.notEqual(
    formatCredentialError({ message: 'SECRET_ECHO', code: 'session_expired' }),
    'Your session has expired. Sign in again and retry.',
    'Only HTTP 401 may report browser session expiry'
  );
  assert.equal(
    formatCredentialError({ message: 'SECRET_ECHO', status: 400, code: 'network_error' }),
    'Could not reach Telegram right now. Check your connection and try again.'
  );
  assert.equal(
    formatCredentialError({ message: 'SECRET_ECHO', status: 400, code: 'timeout' }),
    'Could not reach Telegram right now. Check your connection and try again.'
  );

  // CX8: Product name is always "Amplifier", never "Unified"; headings use h4 consistently; no inline styles; no numeric inputMode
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
              chatIdConfigured: true,
              paired: true,
              twoWay: {
                enabled: true,
                dmPolicy: 'pairing',
                allowFromCount: 1,
                pendingPairings: [{ code: '12345678', senderLabel: 'Alex (@alex)' }],
              },
            },
          },
        },
      },
      act: () => {},
    })
  );
  assert.doesNotMatch(html, /\bUnified\b/i, 'CX8: UI must call the product Amplifier, never Unified');
  assert.doesNotMatch(html, /<h5\b/i, 'Headings inside cards must consistently use h4');
  assert.doesNotMatch(html, /inputmode="numeric"/i, 'Manual Chat ID input must accept negative -100... IDs on mobile');

  const collapsedHtml = renderToStaticMarkup(
    React.createElement(NotificationSettings, {
      state: { notificationSettings: {} },
      act: () => {},
    })
  );
  assert.doesNotMatch(collapsedHtml, /\sstyle="/, 'Notification settings must not use inline styles');

  // Settings catalog search parity & label alignment
  for (const query of [
    'Telegram',
    'Telegram notifications',
    'Allow replies from my paired Telegram chat',
    'Two-way Telegram replies',
    'Who can message this bot',
    'Quiet hours',
    'Send test',
    'Test notification',
    'Include a response preview',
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
  const ntfySection = notificationsPage.sections.find(s => s.title === 'On another device');
  const topicControl = ntfySection.controls.find(c => c.label === 'Topic name');
  assert.deepEqual(
    topicControl.writeActions,
    [],
    'Write-only Topic name control must not list notifications.save or notifications.configure write actions'
  );
});

test('Telegram manual Chat ID fallback, trigger checkboxes, silent toggle, and lastDelivery error health pill/notice', async t => {
  stubBrowser(t);
  const calls = [];
  let root;

  const actFn = async (action, args) => {
    calls.push({ action, args });
    return syncConfigureReceipt(calls.length, args?.patch || {});
  };

  const makeState = lastDelivery => ({
    view: {},
    notificationSettings: {
      channels: {
        telegram: {
          enabled: true,
          botTokenConfigured: true,
          botUsername: 'amp_bot',
          chatIdConfigured: true,
          paired: true,
          lastDelivery,
        },
      },
    },
  });

  await act(async () => {
    root = create(
      React.createElement(NotificationSettings, {
        state: makeState({ status: 'error', detail: 'Chat not found' }),
        act: actFn,
        sendRequest: async () => ({ accepted: true }),
      })
    );
  });

  try {
    // lastDelivery.status === 'error' surfaces Delivery needs attention pill and sanitized detail notice
    assert.equal(
      root.root.findByProps({ 'data-part': 'telegram-status-pill' }).children.join(''),
      'Delivery needs attention'
    );
    assert.match(treeText(root), /Chat not found/);
    assert.match(treeText(root), /Enter Chat ID manually/);

    // When lastDelivery.status === 'sent', pill returns to Connected
    await act(async () => {
      root.update(
        React.createElement(NotificationSettings, {
          state: makeState({ status: 'sent', detail: 'OK' }),
          act: actFn,
          sendRequest: async () => ({ accepted: true }),
        })
      );
    });
    assert.equal(
      root.root.findByProps({ 'data-part': 'telegram-status-pill' }).children.join(''),
      'Connected \u00b7 @amp_bot'
    );

    // Paired without ownerLabel shows "Paired · Saved privately" and never exposes a raw chat ID
    assert.match(treeText(root), /Paired · Saved privately/);
    assert.equal(
      root.root.findByProps({ id: 'notify-telegram-chat-id' }).props.placeholder,
      'Saved privately \u2014 enter a new Chat ID to replace'
    );

    // Save manual Chat ID (negative group ID) -> clears input immediately (write-only)
    const chatIdInput = () => root.root.findByProps({ id: 'notify-telegram-chat-id' });
    assert.equal(chatIdInput().props.inputMode, undefined);
    await act(async () => {
      chatIdInput().props.onChange({ target: { value: '-10099887766' } });
    });
    await act(async () => {
      await findButton(root, 'Save Chat ID').props.onClick();
    });
    assert.deepEqual(calls.at(-1), {
      action: 'notifications.configure',
      args: { patch: { channels: { telegram: { chatId: '-10099887766', ownerLabel: '' } } } },
    });
    assert.equal(chatIdInput().props.value, '', 'Manual Chat ID input must clear on save (write-only)');
    assert.doesNotMatch(treeText(root), /-10099887766/, 'Saved manual Chat ID must never be echoed in the UI');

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

test('Host-faithful reducer: token saved -> toggle ON locally -> save manual Chat ID sends enabled:true and clears stale local override', async t => {
  stubBrowser(t);
  const calls = [];
  let state = {
    view: {},
    notificationSettings: {
      channels: {
        telegram: {
          enabled: false,
          botTokenConfigured: true,
          botUsername: 'amp_bot',
          chatIdConfigured: false,
          paired: false,
          ownerLabel: '',
        },
      },
    },
  };
  let root;

  const actFn = async (action, args) => {
    calls.push({ action, args });
    if (action === 'notifications.configure' && args?.patch?.channels?.telegram) {
      const { chatId, ...restPatch } = args.patch.channels.telegram;
      state = {
        ...state,
        notificationSettings: {
          ...state.notificationSettings,
          channels: {
            telegram: {
              ...state.notificationSettings.channels.telegram,
              ...restPatch,
              ...(chatId !== undefined
                ? { chatIdConfigured: Boolean(chatId), paired: Boolean(chatId) }
                : {}),
            },
          },
        },
      };
      return syncConfigureReceipt(calls.length, state.notificationSettings);
    }
    return { accepted: true, result: {} };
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
    // Token is saved, chatIdConfigured is false, Telegram toggle starts OFF
    assert.equal(root.root.findByProps({ id: 'notify-telegram-enabled' }).props.checked, false);

    // 1) User turns Telegram ON locally (before Chat ID exists -> no server write yet)
    await act(async () => {
      root.root
        .findByProps({ id: 'notify-telegram-enabled' })
        .props.onChange({ target: { checked: true } });
    });
    assert.equal(calls.length, 0);
    assert.equal(root.root.findByProps({ id: 'notify-telegram-enabled' }).props.checked, true);
    assert.equal(state.notificationSettings.channels.telegram.enabled, false);

    // 2) User enters manual Chat ID and saves -> MUST send both chatId and enabled: true
    await act(async () => {
      root.root
        .findByProps({ id: 'notify-telegram-chat-id' })
        .props.onChange({ target: { value: '123456789' } });
    });
    await act(async () => {
      await findButton(root, 'Save Chat ID').props.onClick();
    });
    await act(async () => root.update(render()));

    assert.deepEqual(calls[0], {
      action: 'notifications.configure',
      args: {
        patch: {
          channels: {
            telegram: {
              chatId: '123456789',
              ownerLabel: '',
              enabled: true,
            },
          },
        },
      },
    });
    assert.equal(state.notificationSettings.channels.telegram.enabled, true);
    assert.equal(state.notificationSettings.channels.telegram.chatIdConfigured, true);
    assert.equal('chatId' in state.notificationSettings.channels.telegram, false);
    assert.equal(root.root.findByProps({ id: 'notify-telegram-enabled' }).props.checked, true);
    assert.equal(root.root.findByProps({ id: 'notify-telegram-chat-id' }).props.value, '');
    assert.equal(
      root.root.findByProps({ id: 'notify-telegram-chat-id' }).props.placeholder,
      'Saved privately \u2014 enter a new Chat ID to replace'
    );
    assert.doesNotMatch(treeText(root), /123456789/, 'Raw Chat ID must never be echoed after save');
    assert.equal(
      root.root.findByProps({ 'data-part': 'telegram-status-pill' }).children.join(''),
      'Connected · @amp_bot'
    );
    assert.equal(root.root.findByProps({ id: 'notify-telegram-test' }).props.disabled, false);

    // 3) Turning Telegram OFF afterwards must immediately reflect false (no stale local enabled:true override)
    await act(async () => {
      await root.root
        .findByProps({ id: 'notify-telegram-enabled' })
        .props.onChange({ target: { checked: false } });
    });
    await act(async () => root.update(render()));

    assert.deepEqual(calls[1], {
      action: 'notifications.configure',
      args: { patch: { channels: { telegram: { enabled: false } } } },
    });
    assert.equal(state.notificationSettings.channels.telegram.enabled, false);
    assert.equal(root.root.findByProps({ id: 'notify-telegram-enabled' }).props.checked, false);
  } finally {
    await act(async () => root.unmount());
  }
});

test('Manual Chat ID save requires botTokenConfigured before sending enabled:true and preserves local enabled:true intent on save failure', async t => {
  stubBrowser(t);

  // 1) Without botTokenConfigured: local toggle ON + Save Chat ID sends { chatId, ownerLabel: '' } (not enabled:true)
  {
    const calls = [];
    let root;
    const actFn = async (action, args) => {
      calls.push({ action, args });
      return syncConfigureReceipt(calls.length, args?.patch || {});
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
                  botTokenConfigured: false,
                  botUsername: '',
                  chatIdConfigured: false,
                  paired: false,
                  ownerLabel: '',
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
      await act(async () => {
        root.root
          .findByProps({ id: 'notify-telegram-enabled' })
          .props.onChange({ target: { checked: true } });
      });
      await act(async () => {
        root.root
          .findByProps({ id: 'notify-telegram-chat-id' })
          .props.onChange({ target: { value: '555666777' } });
      });
      await act(async () => {
        await findButton(root, 'Save Chat ID').props.onClick();
      });

      assert.deepEqual(calls[0], {
        action: 'notifications.configure',
        args: { patch: { channels: { telegram: { chatId: '555666777', ownerLabel: '' } } } },
      });
      assert.equal(
        root.root.findByProps({ id: 'notify-telegram-enabled' }).props.checked,
        true,
        'Local enabled:true intent is preserved when botTokenConfigured is still false'
      );
    } finally {
      await act(async () => root.unmount());
    }
  }

  // 2) With botTokenConfigured: if Save Chat ID fails, local enabled:true intent is preserved for retry
  {
    const calls = [];
    let failNext = true;
    let state = {
      view: {},
      notificationSettings: {
        channels: {
          telegram: {
            enabled: false,
            botTokenConfigured: true,
            botUsername: 'amp_bot',
            chatIdConfigured: false,
            paired: false,
            ownerLabel: '',
          },
        },
      },
    };
    let root;

    const actFn = async (action, args) => {
      calls.push({ action, args });
      if (failNext) {
        failNext = false;
        return { accepted: false, error: 'Temporary failure' };
      }
      const { chatId, ...restPatch } = args.patch.channels.telegram;
      state = {
        ...state,
        notificationSettings: {
          ...state.notificationSettings,
          channels: {
            telegram: {
              ...state.notificationSettings.channels.telegram,
              ...restPatch,
              ...(chatId !== undefined
                ? { chatIdConfigured: Boolean(chatId), paired: Boolean(chatId) }
                : {}),
            },
          },
        },
      };
      return syncConfigureReceipt(calls.length, state.notificationSettings);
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
      await act(async () => {
        root.root
          .findByProps({ id: 'notify-telegram-enabled' })
          .props.onChange({ target: { checked: true } });
      });
      await act(async () => {
        root.root
          .findByProps({ id: 'notify-telegram-chat-id' })
          .props.onChange({ target: { value: '987654321' } });
      });

      // First attempt fails -> local enabled:true intent must remain checked
      await act(async () => {
        await findButton(root, 'Save Chat ID').props.onClick();
      });
      assert.deepEqual(calls[0], {
        action: 'notifications.configure',
        args: {
          patch: { channels: { telegram: { chatId: '987654321', ownerLabel: '', enabled: true } } },
        },
      });
      assert.equal(
        root.root.findByProps({ id: 'notify-telegram-enabled' }).props.checked,
        true,
        'Failed Save Chat ID must preserve the user local enabled:true intent'
      );

      // Retry succeeds -> still includes enabled:true
      await act(async () => {
        await findButton(root, 'Save Chat ID').props.onClick();
      });
      await act(async () => root.update(render()));
      assert.deepEqual(calls[1], {
        action: 'notifications.configure',
        args: {
          patch: { channels: { telegram: { chatId: '987654321', ownerLabel: '', enabled: true } } },
        },
      });
      assert.equal(state.notificationSettings.channels.telegram.enabled, true);
      assert.equal(state.notificationSettings.channels.telegram.chatIdConfigured, true);
      assert.equal('chatId' in state.notificationSettings.channels.telegram, false);
    } finally {
      await act(async () => root.unmount());
    }
  }
});

test('Replacing a named Telegram pairing (Paired · @alice) with a manual Chat ID clears ownerLabel and stale pairing notice immediately and across server refresh', async t => {
  stubBrowser(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });

  const calls = [];
  let state = {
    view: {},
    notificationSettings: {
      channels: {
        telegram: {
          enabled: false,
          botTokenConfigured: true,
          botUsername: 'amp_bot',
          chatIdConfigured: false,
          paired: false,
          ownerLabel: '',
        },
      },
    },
  };
  let root;

  const actFn = async (action, args) => {
    calls.push({ action, args });
    if (action === 'notifications.telegram.pairStart') {
      return {
        accepted: true,
        result: {
          deepLink: 'https://t.me/amp_bot?start=pair-alice',
          qrSvg: '<svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg>',
          botUsername: 'amp_bot',
        },
      };
    }
    if (action === 'notifications.telegram.pairPoll') {
      state = {
        ...state,
        notificationSettings: {
          ...state.notificationSettings,
          channels: {
            telegram: {
              ...state.notificationSettings.channels.telegram,
              enabled: true,
              chatIdConfigured: true,
              paired: true,
              ownerLabel: '@alice',
            },
          },
        },
      };
      return {
        accepted: true,
        result: {
          paired: true,
          active: false,
          expired: false,
          chatIdConfigured: true,
          ownerLabel: '@alice',
          botUsername: 'amp_bot',
        },
      };
    }
    if (action === 'notifications.configure' && args?.patch?.channels?.telegram) {
      const { chatId, ...restPatch } = args.patch.channels.telegram;
      state = {
        ...state,
        notificationSettings: {
          ...state.notificationSettings,
          channels: {
            telegram: {
              ...state.notificationSettings.channels.telegram,
              ...restPatch,
              ...(chatId !== undefined
                ? { chatIdConfigured: Boolean(chatId), paired: Boolean(chatId) }
                : {}),
            },
          },
        },
      };
      return syncConfigureReceipt(calls.length, state.notificationSettings);
    }
    return { accepted: true, result: {} };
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
    // 1) Complete named pairing -> Paired · @alice and pairing success notice appear
    await act(async () => {
      await findButton(root, 'Connect in Telegram').props.onClick();
    });
    await act(async () => {
      t.mock.timers.tick(2000);
      await Promise.resolve();
    });
    await act(async () => root.update(render()));

    assert.match(treeText(root), /Paired · @alice/);
    assert.match(treeText(root), /Connected to @alice in Telegram\./);

    // 2) Verify manual Chat ID input privacy attributes before replacing
    const chatIdInput = () => root.root.findByProps({ id: 'notify-telegram-chat-id' });
    assert.equal(chatIdInput().props['data-private'], 'true');
    assert.equal(chatIdInput().props.autoComplete, 'off');

    // 3) Replace with manual Chat ID -> patch clears ownerLabel and UI immediately transitions before server refresh
    await act(async () => {
      chatIdInput().props.onChange({ target: { value: '-100777888999' } });
    });
    await act(async () => {
      await findButton(root, 'Save Chat ID').props.onClick();
    });

    assert.deepEqual(calls.at(-1), {
      action: 'notifications.configure',
      args: { patch: { channels: { telegram: { chatId: '-100777888999', ownerLabel: '' } } } },
    });

    const immediateText = treeText(root);
    assert.match(immediateText, /Paired · Saved privately/);
    assert.doesNotMatch(immediateText, /Paired · @alice/);
    assert.doesNotMatch(immediateText, /Connected to @alice/);
    assert.doesNotMatch(immediateText, /-100777888999/);
    assert.equal(chatIdInput().props.value, '');
    assert.equal(
      root.root.findByProps({ 'data-part': 'telegram-status-pill' }).children.join(''),
      'Connected \u00b7 @amp_bot'
    );
    assert.equal(root.root.findByProps({ id: 'notify-telegram-test' }).props.disabled, false);

    // 4) Authoritative server refresh confirms Paired · Saved privately, Connected, Send test enabled, and private input
    await act(async () => root.update(render()));

    const refreshedText = treeText(root);
    assert.match(refreshedText, /Paired · Saved privately/);
    assert.doesNotMatch(refreshedText, /@alice/);
    assert.doesNotMatch(refreshedText, /-100777888999/);
    assert.equal(state.notificationSettings.channels.telegram.ownerLabel, '');
    assert.equal(state.notificationSettings.channels.telegram.chatIdConfigured, true);
    assert.equal('chatId' in state.notificationSettings.channels.telegram, false);
    assert.equal(
      root.root.findByProps({ 'data-part': 'telegram-status-pill' }).children.join(''),
      'Connected \u00b7 @amp_bot'
    );
    assert.equal(root.root.findByProps({ id: 'notify-telegram-test' }).props.disabled, false);
    assert.equal(chatIdInput().props['data-private'], 'true');
    assert.equal(chatIdInput().props.autoComplete, 'off');
    assert.equal(
      chatIdInput().props.placeholder,
      'Saved privately \u2014 enter a new Chat ID to replace'
    );
  } finally {
    await act(async () => root.unmount());
  }
});

test('normalizeNotificationState derives write-only chatIdConfigured and allowFromCount without retaining raw chatId', () => {
  assert.equal(normalizeNotificationState({}).telegram.chatIdConfigured, false);
  assert.equal(
    normalizeNotificationState({ channels: { telegram: { chatIdConfigured: true } } }).telegram
      .chatIdConfigured,
    true
  );
  assert.equal(
    normalizeNotificationState({ channels: { telegram: { paired: true } } }).telegram
      .chatIdConfigured,
    true
  );
  const fromLegacyChatId = normalizeNotificationState({
    channels: { telegram: { chatId: '424242' } },
  }).telegram;
  assert.equal(fromLegacyChatId.chatIdConfigured, true);
  assert.equal('chatId' in fromLegacyChatId, false);
  assert.equal(
    normalizeNotificationState({ telegramChatIdConfigured: true }).telegram.chatIdConfigured,
    true
  );
  assert.equal(
    normalizeNotificationState({
      telegramChatIdConfigured: true,
      channels: { telegram: { chatIdConfigured: false } },
    }).telegram.chatIdConfigured,
    false
  );
  assert.equal(
    normalizeNotificationState({
      channels: { telegram: { twoWay: { allowFromCount: 3 } } },
    }).telegram.twoWay.allowFromCount,
    3
  );
  assert.equal(
    normalizeNotificationState({
      channels: { telegram: { twoWay: { allowFrom: ['101', '202'] } } },
    }).telegram.twoWay.allowFromCount,
    2
  );
});

test('Draft reviewTarget prioritizes Telegram token input when an unsaved Telegram token draft is present', async t => {
  stubBrowser(t);
  const entries = new Map();
  const registry = {
    register: (id, entry) => entries.set(id, entry),
    remove: id => entries.delete(id),
  };
  const nodes = {
    'notify-telegram-token': { id: 'notify-telegram-token' },
    'notify-topic': { id: 'notify-topic' },
  };
  let root;

  await act(async () => {
    root = create(
      React.createElement(
        SettingsDraftProvider,
        { value: registry },
        React.createElement(NotificationSettings, {
          state: { view: {}, notificationSettings: {} },
          act: async () => ({ accepted: true }),
          sendRequest: async () => ({ accepted: true }),
        })
      ),
      {
        createNodeMock: el => nodes[el.props.id] || null,
      }
    );
  });

  try {
    // Expand Telegram and type an unsaved Telegram bot token draft
    await act(async () => {
      findButton(root, 'Set up Telegram').props.onClick();
    });
    await act(async () => {
      root.root
        .findByProps({ id: 'notify-telegram-token' })
        .props.onChange({ target: { value: '123456:unsaved-draft-token' } });
    });

    const entry = () => entries.get('notifications');
    assert.equal(entry().dirty, true);
    const tgTargets = entry().reviewTarget();
    assert.equal(
      Array.isArray(tgTargets) ? tgTargets[0] : tgTargets,
      nodes['notify-telegram-token'],
      'Reviewing an unsaved Telegram token draft must focus #notify-telegram-token first'
    );

    // Clear Telegram draft and type ntfy topic draft -> focuses #notify-topic first
    await act(async () => {
      root.root
        .findByProps({ id: 'notify-telegram-token' })
        .props.onChange({ target: { value: '' } });
      root.root
        .findByProps({ id: 'notify-topic' })
        .props.onChange({ target: { value: 'unsaved-ntfy-topic' } });
    });
    const ntfyTargets = entry().reviewTarget();
    assert.equal(
      Array.isArray(ntfyTargets) ? ntfyTargets[0] : ntfyTargets,
      nodes['notify-topic'],
      'Reviewing an unsaved ntfy draft must focus #notify-topic first'
    );
  } finally {
    await act(async () => root.unmount());
  }
});
