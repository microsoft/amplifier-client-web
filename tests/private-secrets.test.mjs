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
const { PrivateSecretCard, PrivateSecrets } = await server.ssrLoadModule('/src/private-secrets.jsx');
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
        maskedPreview: '••••9900',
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
    assert.equal(input.props.autoComplete, 'off');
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

    // Confirmation shows opaque handle + envVar + masked preview, NEVER plaintext.
    const settledTree = JSON.stringify(root.toJSON());
    assert.match(settledTree, /Secret submitted securely/);
    assert.match(settledTree, /secret:opaque-handle-xyz/);
    assert.match(settledTree, /UNIFI_API_KEY/);
    assert.match(settledTree, /••••9900/);
    assert.equal(settledTree.includes(CANARY), false);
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

test('failed submit clears secret value immediately and displays error alert', async () => {
  let root;
  const sendRequest = async () => {
    throw new Error('This secret request is already settled (declined).');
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
    assert.match(tree, /already settled/);
    assert.equal(tree.includes(CANARY), false);
  } finally {
    await act(async () => root.unmount());
  }
});
