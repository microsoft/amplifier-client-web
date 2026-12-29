import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { create } from 'react-test-renderer';
import { createServer } from 'vite';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] },
});
const {
  PrivateSecretCard,
  PrivateSecrets,
  safeSecretErrorMessage,
} = await server.ssrLoadModule('/src/private-secrets.jsx');
const { privateSecretDropTarget, useChatFileDrop } = await server.ssrLoadModule(
  '/src/chat-file-drop.js'
);
test.after(() => server.close());

const CANARY = 'unifi-top-secret-token-77889900';

const makeRequest = (patch = {}) => ({
  id: 'sreq_abc123',
  requestId: 'sreq_abc123',
  sessionId: 'chat-1',
  service: 'UniFi Controller',
  purpose: 'Inspect gateway WAN health',
  authorizedEffect: 'Authenticate host UniFi API queries',
  scope: 'session',
  retention: 'session',
  envVar: 'UNIFI_API_KEY',
  status: 'pending',
  handle: null,
  maskedPreview: null,
  ...patch,
});

const findButton = (root, action) =>
  root.root.find(el => el.type === 'button' && el.props['data-secret-action'] === action);

const findPasswordInput = root =>
  root.root.find(el => el.type === 'input' && el.props['data-private'] === 'true' && el.props.type !== 'file');

const findFileInput = root =>
  root.root.find(el => el.type === 'input' && el.props.type === 'file');

test('session secret card renders metadata, toggles visibility while keeping data-private, submits to /api/secrets/submit, and never echoes plaintext', async () => {
  const calls = [];
  let root;
  const sendRequest = async (path, options) => {
    calls.push({ path, options });
    return {
      accepted: true,
      result: {
        requestId: 'sreq_abc123',
        sessionId: 'chat-1',
        status: 'submitted',
        handle: 'secret:opaque-handle-xyz',
        service: 'UniFi Controller',
        envVar: 'UNIFI_API_KEY',
        scope: 'session',
        retention: 'session',
        maskedPreview: '••••',
      },
    };
  };

  await act(async () => {
    root = create(
      React.createElement(PrivateSecrets, {
        sessionId: 'chat-1',
        requests: [makeRequest()],
        sendRequest,
      })
    );
  });

  try {
    const initialTree = JSON.stringify(root.toJSON());
    assert.match(initialTree, /UniFi Controller/);
    assert.match(initialTree, /Inspect gateway WAN health/);
    assert.match(initialTree, /Authenticate host UniFi API queries/);
    assert.match(initialTree, /Session only — kept in memory, never saved to disk/);

    const input = findPasswordInput(root);
    assert.equal(input.props.type, 'password');
    assert.equal(input.props.autoComplete, 'new-password');
    assert.equal(input.props.maxLength, 65536);
    assert.equal(input.props['data-private'], 'true');

    const submitBtn = findButton(root, 'submit');
    assert.equal(submitBtn.props.disabled, true);

    // Type secret value and toggle Show/Hide; data-private remains true.
    await act(async () => {
      input.props.onChange({ target: { value: CANARY } });
    });
    assert.equal(findButton(root, 'submit').props.disabled, false);

    await act(async () => {
      findButton(root, 'toggle-visibility').props.onClick();
    });
    assert.equal(findPasswordInput(root).props.type, 'text');
    assert.equal(findPasswordInput(root).props['data-private'], 'true');

    // Submit form directly to /api/secrets/submit.
    const form = root.root.findByType('form');
    await act(async () => {
      await form.props.onSubmit({ preventDefault() {} });
    });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].path, '/api/secrets/submit');
    assert.equal(calls[0].options.method, 'POST');
    assert.deepEqual(calls[0].options.body, {
      requestId: 'sreq_abc123',
      sessionId: 'chat-1',
      value: CANARY,
    });

    // Confirmation shows opaque handle + envVar + masked preview, NEVER plaintext or suffix.
    const settledTree = JSON.stringify(root.toJSON());
    assert.match(settledTree, /Secret submitted securely/);
    assert.match(settledTree, /secret:opaque-handle-xyz/);
    assert.match(settledTree, /UNIFI_API_KEY/);
    assert.match(settledTree, /••••/);
    assert.equal(settledTree.includes(CANARY), false);
    assert.equal(settledTree.includes(CANARY.slice(-4)), false);
    assert.equal(root.root.findAllByType('form').length, 0);
  } finally {
    await act(async () => root.unmount());
  }
});

test('saved secret card displays keys.env retention label and supports local file loading', async () => {
  const calls = [];
  let root;
  const sendRequest = async (path, options) => {
    calls.push({ path, options });
    return {
      accepted: true,
      result: {
        requestId: 'sreq_saved1',
        sessionId: 'chat-1',
        status: 'submitted',
        handle: 'secret:saved-handle-456',
        envVar: 'STRIPE_SECRET_KEY',
        maskedPreview: '••••4455',
      },
    };
  };

  await act(async () => {
    root = create(
      React.createElement(PrivateSecretCard, {
        sessionId: 'chat-1',
        secretRequest: makeRequest({
          id: 'sreq_saved1',
          requestId: 'sreq_saved1',
          service: 'Stripe',
          scope: 'global',
          retention: 'saved',
          envVar: 'STRIPE_SECRET_KEY',
        }),
        sendRequest,
      })
    );
  });

  try {
    const rendered = JSON.stringify(root.toJSON());
    assert.match(rendered, /Saved — stored privately in /);
    assert.match(rendered, /keys\.env/);
    assert.match(rendered, /STRIPE_SECRET_KEY/);

    // Load secret locally from a file (never via chat attachments).
    const fileInput = findFileInput(root);
    assert.equal(fileInput.props['data-private'], 'true');
    const fileCanary = 'sk_live_file_canary_1122334455';
    await act(async () => {
      await fileInput.props.onChange({
        target: {
          files: [
            {
              name: 'stripe.key',
              size: fileCanary.length + 1,
              text: async () => `${fileCanary}\n`,
            },
          ],
        },
      });
    });

    assert.match(JSON.stringify(root.toJSON()), /Loaded locally from stripe\.key/);
    await act(async () => {
      await root.root.findByType('form').props.onSubmit({ preventDefault() {} });
    });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].path, '/api/secrets/submit');
    assert.equal(calls[0].options.body.value, fileCanary);
    assert.equal(JSON.stringify(root.toJSON()).includes(fileCanary), false);
  } finally {
    await act(async () => root.unmount());
  }
});

test('decline clears typed input, posts to /api/secrets/cancel, and renders declined state', async () => {
  const calls = [];
  let root;
  const sendRequest = async (path, options) => {
    calls.push({ path, options });
    return {
      accepted: true,
      result: {
        requestId: 'sreq_decline1',
        sessionId: 'chat-1',
        status: 'declined',
      },
    };
  };

  await act(async () => {
    root = create(
      React.createElement(PrivateSecretCard, {
        sessionId: 'chat-1',
        secretRequest: makeRequest({ id: 'sreq_decline1', requestId: 'sreq_decline1' }),
        sendRequest,
      })
    );
  });

  try {
    await act(async () => {
      findPasswordInput(root).props.onChange({ target: { value: CANARY } });
    });
    await act(async () => {
      await findButton(root, 'decline').props.onClick();
    });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].path, '/api/secrets/cancel');
    assert.deepEqual(calls[0].options.body, {
      requestId: 'sreq_decline1',
      sessionId: 'chat-1',
    });

    const declinedTree = JSON.stringify(root.toJSON());
    assert.match(declinedTree, /Secret request declined/);
    assert.equal(declinedTree.includes(CANARY), false);
  } finally {
    await act(async () => root.unmount());
  }
});

test('failed submit clears secret value immediately and maps status to fixed safe error strings without echoing raw server message', async () => {
  let root;
  const rawServerLeak = 'RAW_SERVER_STACK_TRACE_OR_INTERNAL_DETAIL_DO_NOT_DISPLAY';
  const sendRequest = async () => {
    throw Object.assign(new Error(rawServerLeak), { status: 409 });
  };

  await act(async () => {
    root = create(
      React.createElement(PrivateSecretCard, {
        sessionId: 'chat-1',
        secretRequest: makeRequest(),
        sendRequest,
      })
    );
  });

  try {
    await act(async () => {
      findPasswordInput(root).props.onChange({ target: { value: CANARY } });
    });
    await act(async () => {
      await root.root.findByType('form').props.onSubmit({ preventDefault() {} });
    });

    // Input value is immediately cleared even on failure.
    assert.equal(findPasswordInput(root).props.value, '');
    const tree = JSON.stringify(root.toJSON());
    assert.match(tree, /already been settled/);
    assert.equal(tree.includes(rawServerLeak), false);
    assert.equal(tree.includes(CANARY), false);
  } finally {
    await act(async () => root.unmount());
  }
});

test('safeSecretErrorMessage maps HTTP statuses and allowlisted codes to fixed safe strings', () => {
  const raw = 'secret-value-leaked-in-raw-error';
  const cases = [
    [{ status: 401, message: raw }, 'submit', /session has expired/i],
    [{ status: 403, message: raw }, 'submit', /signed-in browser session can submit/i],
    [{ status: 403, message: raw }, 'decline', /signed-in browser session can decline/i],
    [{ status: 404, message: raw }, 'submit', /no longer active/i],
    [{ status: 409, message: raw }, 'submit', /already been settled/i],
    [{ status: 413, message: raw }, 'submit', /64 KB size limit/i],
    [{ status: 400, code: 'secret_single_line_required', message: raw }, 'submit', /single-line/i],
    [{ status: 400, code: 'secret_too_large', message: raw }, 'submit', /64 KB size limit/i],
    [{ status: 400, message: raw }, 'submit', /could not be accepted/i],
    [{ status: 500, message: raw }, 'submit', /Could not submit the secret securely/i],
  ];
  for (const [err, action, pattern] of cases) {
    const out = safeSecretErrorMessage(err, action);
    assert.match(out, pattern);
    assert.equal(out.includes(raw), false);
  }
});

test('chat-file-drop excludes private secret cards (including while busy/disabled) from ordinary attachment intake', async () => {
  const origWindow = globalThis.window;
  const origDocument = globalThis.document;
  globalThis.window = {
    addEventListener() {},
    removeEventListener() {},
  };
  globalThis.document = {
    querySelector() {
      return null;
    },
  };

  let hookResult;
  const onFilesCalls = [];
  const onErrorCalls = [];
  function Harness() {
    hookResult = useChatFileDrop({
      ownerKey: 'chat-1',
      enabled: true,
      onFiles: files => onFilesCalls.push(files),
      onError: msg => onErrorCalls.push(msg),
    });
    return null;
  }

  let root;
  await act(async () => {
    root = create(React.createElement(Harness));
  });

  try {
    const secretCardNode = { tag: 'article' };
    const busyInputNode = {
      disabled: true,
      closest(selector) {
        return selector.includes('private-secret-card') ? secretCardNode : null;
      },
    };
    const conversationRoot = {
      contains(node) {
        return node === secretCardNode || node === busyInputNode;
      },
    };
    const makeEvent = () => {
      const state = { prevented: false, stopped: false };
      return {
        state,
        event: {
          target: busyInputNode,
          currentTarget: conversationRoot,
          dataTransfer: {
            types: ['Files'],
            files: [{ name: 'private.key' }],
            dropEffect: 'copy',
          },
          preventDefault() {
            state.prevented = true;
          },
          stopPropagation() {
            state.stopped = true;
          },
        },
      };
    };

    const enterEvt = makeEvent();
    assert.equal(privateSecretDropTarget(enterEvt.event), true);
    await act(async () => {
      hookResult.handlers.onDragEnterCapture(enterEvt.event);
    });
    assert.equal(hookResult.active, false);
    assert.equal(enterEvt.state.prevented, true);

    const overEvt = makeEvent();
    await act(async () => {
      hookResult.handlers.onDragOverCapture(overEvt.event);
    });
    assert.equal(hookResult.active, false);
    assert.equal(overEvt.event.dataTransfer.dropEffect, 'none');

    const dropEvt = makeEvent();
    await act(async () => {
      hookResult.handlers.onDropCapture(dropEvt.event);
    });
    assert.equal(dropEvt.state.prevented, true);
    assert.equal(dropEvt.state.stopped, true);
    assert.equal(onFilesCalls.length, 0);
    assert.equal(onErrorCalls.length, 0);
  } finally {
    await act(async () => root.unmount());
    globalThis.window = origWindow;
    globalThis.document = origDocument;
  }
});

test('stale async file.text() completion is discarded after decline, submit, or request change', async () => {
  let resolveSlowRead;
  const slowFilePromise = new Promise(resolve => {
    resolveSlowRead = resolve;
  });

  let root;
  const sendRequest = async () => ({
    accepted: true,
    result: { requestId: 'sreq_slow1', sessionId: 'chat-1', status: 'declined' },
  });

  await act(async () => {
    root = create(
      React.createElement(PrivateSecretCard, {
        sessionId: 'chat-1',
        secretRequest: makeRequest({ id: 'sreq_slow1', requestId: 'sreq_slow1' }),
        sendRequest,
      })
    );
  });

  try {
    const fileInput = findFileInput(root);
    // Start a slow file read without awaiting resolution yet.
    const readPromise = fileInput.props.onChange({
      target: {
        files: [
          {
            name: 'delayed.key',
            size: 20,
            text: () => slowFilePromise,
          },
        ],
      },
    });

    // Switch to a different request before the slow read finishes.
    await act(async () => {
      root.update(
        React.createElement(PrivateSecretCard, {
          sessionId: 'chat-1',
          secretRequest: makeRequest({ id: 'sreq_next2', requestId: 'sreq_next2' }),
          sendRequest,
        })
      );
    });

    // Now finish the stale read from request 1; it must NOT populate request 2!
    await act(async () => {
      resolveSlowRead('stale-secret-from-req-1');
      await readPromise;
    });

    assert.equal(findPasswordInput(root).props.value, '');
    assert.equal(findButton(root, 'submit').props.disabled, true);
    assert.equal(JSON.stringify(root.toJSON()).includes('delayed.key'), false);
  } finally {
    await act(async () => root.unmount());
  }
});

test('failed replacement file validation immediately clears prior secret value and file notice', async () => {
  let root;
  await act(async () => {
    root = create(
      React.createElement(PrivateSecretCard, {
        sessionId: 'chat-1',
        secretRequest: makeRequest({
          id: 'sreq_saved_val',
          requestId: 'sreq_saved_val',
          scope: 'global',
          retention: 'saved',
          envVar: 'CUSTOM_TOKEN',
        }),
        sendRequest: async () => ({ accepted: true, result: { status: 'submitted' } }),
      })
    );
  });

  try {
    // Load valid first file.
    await act(async () => {
      await findFileInput(root).props.onChange({
        target: {
          files: [
            {
              name: 'good.key',
              size: 16,
              text: async () => 'valid-first-key\n',
            },
          ],
        },
      });
    });
    assert.equal(findPasswordInput(root).props.value, 'valid-first-key');
    assert.equal(findButton(root, 'submit').props.disabled, false);
    assert.match(JSON.stringify(root.toJSON()), /Loaded locally from good\.key/);

    // Attempt replacement with an invalid multi-line file for saved retention.
    await act(async () => {
      await findFileInput(root).props.onChange({
        target: {
          files: [
            {
              name: 'multiline.pem',
              size: 40,
              text: async () => 'line-one\nline-two\n',
            },
          ],
        },
      });
    });

    // Prior secret value & file notice are cleared and submit is disabled.
    assert.equal(findPasswordInput(root).props.value, '');
    assert.equal(findButton(root, 'submit').props.disabled, true);
    const tree = JSON.stringify(root.toJSON());
    assert.match(tree, /single-line/i);
    assert.equal(tree.includes('good.key'), false);
    assert.equal(tree.includes('valid-first-key'), false);
  } finally {
    await act(async () => root.unmount());
  }
});

test('session retention supports multi-line paste masked by default and reveals textarea on Show', async () => {
  const calls = [];
  const pem = '-----BEGIN KEY-----\nLINE_ONE\nLINE_TWO\n-----END KEY-----';
  let root;
  await act(async () => {
    root = create(
      React.createElement(PrivateSecretCard, {
        sessionId: 'chat-1',
        secretRequest: makeRequest({ retention: 'session', scope: 'session' }),
        sendRequest: async (path, options) => {
          calls.push({ path, options });
          return {
            accepted: true,
            result: { status: 'submitted', handle: 'secret:multiline-ok', maskedPreview: '••••' },
          };
        },
      })
    );
  });

  try {
    let prevented = false;
    await act(async () => {
      findPasswordInput(root).props.onPaste({
        clipboardData: { getData: () => pem },
        preventDefault() {
          prevented = true;
        },
      });
    });
    assert.equal(prevented, true);
    // While hidden, stays masked password input (never leaks raw PEM into DOM).
    const hiddenTree = JSON.stringify(root.toJSON());
    assert.match(hiddenTree, /Multi-line secret loaded \(4 lines, hidden\)/);
    assert.equal(hiddenTree.includes('LINE_ONE'), false);

    // Clicking Show switches to a data-private textarea with full multi-line text.
    await act(async () => {
      findButton(root, 'toggle-visibility').props.onClick();
    });
    const textarea = root.root.findByType('textarea');
    assert.equal(textarea.props['data-private'], 'true');
    assert.equal(textarea.props.autoComplete, 'new-password');
    assert.equal(textarea.props.maxLength, 65536);
    assert.equal(textarea.props.value, pem);

    await act(async () => {
      await root.root.findByType('form').props.onSubmit({ preventDefault() {} });
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].options.body.value, pem);
  } finally {
    await act(async () => root.unmount());
  }
});

test('server-reported revoked status overrides local settled submitted state', async () => {
  let root;
  const req = makeRequest({ id: 'sreq_rev1', requestId: 'sreq_rev1' });
  const sendRequest = async () => ({
    accepted: true,
    result: {
      requestId: 'sreq_rev1',
      sessionId: 'chat-1',
      status: 'submitted',
      handle: 'secret:will-be-revoked',
      maskedPreview: '••••',
    },
  });

  await act(async () => {
    root = create(
      React.createElement(PrivateSecretCard, {
        sessionId: 'chat-1',
        secretRequest: req,
        sendRequest,
      })
    );
  });

  try {
    await act(async () => {
      findPasswordInput(root).props.onChange({ target: { value: CANARY } });
    });
    await act(async () => {
      await root.root.findByType('form').props.onSubmit({ preventDefault() {} });
    });
    assert.match(JSON.stringify(root.toJSON()), /Secret submitted securely/);

    // Server later pushes status: 'revoked' over SSE.
    await act(async () => {
      root.update(
        React.createElement(PrivateSecretCard, {
          sessionId: 'chat-1',
          secretRequest: { ...req, status: 'revoked', handle: 'secret:will-be-revoked' },
          sendRequest,
        })
      );
    });

    const revokedTree = JSON.stringify(root.toJSON());
    assert.match(revokedTree, /Secret revoked/);
    assert.equal(revokedTree.includes('Secret submitted securely'), false);
  } finally {
    await act(async () => root.unmount());
  }
});
