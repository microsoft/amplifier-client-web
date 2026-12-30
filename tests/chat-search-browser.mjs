// Headless Chromium browser verification for saved-chat search across the
// canonical `chats.search` + `recall.refresh`/`recall.status` + `message.reveal`
// contract (like the host, the mock refuses unknown arguments and workspace
// fields on all-workspaces searches, and pages by the requested offset/limit):
// the All chats catalog list and filters stay for typed queries, with saved
// message matches added below (title + content), keyboard movement across both,
// workspace vs all-workspaces scope switching,
// offset pagination, incomplete-coverage notice + polled Refresh index action,
// error retry, visible scope selection, cold / paginated / already-open
// jump-to-message with temporary highlight, rejected-reveal fallback, and desktop
// (1280px) + mobile (375px) viewports in light and dark modes with zero
// page or console errors.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, expect } from '@playwright/test';
import { createShellHttpFixture, installFixtureEvents } from './shell-http-fixture.mjs';
import { chatPage } from '../src/chat-navigation.js';

function resolveChromiumExecutable() {
  const candidates = [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    process.env.CHROMIUM_EXECUTABLE_PATH,
    chromium.executablePath(),
    '/opt/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell',
    '/opt/ms-playwright/chromium-1255/chrome-linux64/chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate));
}

const out = process.env.AMPLIFIER_TEST_ARTIFACTS || 'output/browser-checks/saved-chat-search';
await mkdir(out, { recursive: true });

const alphaWorkspace = { id: 'ws-alpha', name: 'Alpha Release', path: '/fixture/alpha', available: true };
const betaWorkspace = { id: 'ws-beta', name: 'Beta Docs', path: '/fixture/beta', available: true };

const nowEpoch = Math.floor(Date.now() / 1000);

const alphaMessages = Array.from({ length: 48 }, (_, index) => ({
  id: `alpha-m-${index + 1}`,
  role: index % 2 === 0 ? 'user' : 'assistant',
  text:
    index === 4
      ? 'We must verify the canary rollback checklist before promoting the staging build.'
      : `Alpha conversation turn ${index + 1} routine update.`,
  createdAt: new Date((nowEpoch - (48 - index) * 60) * 1000).toISOString(),
}));

const betaMessages = [
  {
    id: 'beta-m-1',
    role: 'user',
    text: 'Document the canary rollback steps for external operators.',
    createdAt: new Date((nowEpoch - 7200) * 1000).toISOString(),
  },
  {
    id: 'beta-m-2',
    role: 'assistant',
    text: 'Drafted the canary rollback section in the runbook.',
    createdAt: new Date((nowEpoch - 7140) * 1000).toISOString(),
  },
];

const archivedMessages = [
  {
    id: 'arch-m-1',
    role: 'assistant',
    text: 'Archived postmortem citing the canary rollback procedure.',
    createdAt: new Date((nowEpoch - 86400 * 3) * 1000).toISOString(),
  },
];

const coldMessages = Array.from({ length: 40 }, (_, index) => ({
  id: `cold-m-${index + 1}`,
  role: index % 2 === 0 ? 'user' : 'assistant',
  text: index === 2 ? 'The glacier migration needs a dry run first.' : `Cold saved turn ${index + 1}.`,
  createdAt: new Date((nowEpoch - 86400 - (40 - index) * 60) * 1000).toISOString(),
}));

const tailWindow = (id, messages, windowKey) => ({
  id,
  sessionKind: 'root',
  workspace: alphaWorkspace.path,
  workspaceId: alphaWorkspace.id,
  status: 'idle',
  historyManaged: true,
  historyLoaded: true,
  messages: messages.slice(-12),
  messageWindow: {
    mode: 'cursor',
    offset: messages.length - 12,
    total: messages.length,
    before: `older-${messages.length - 12}`,
    hasEarlier: true,
    windowKey,
  },
  workers: [],
  recentActivityAt: nowEpoch - 86400,
});

const allowedArguments = {
  'chats.search': ['query', 'scope', 'workspaceId', 'workspace', 'includeArchived', 'includeChildren', 'offset', 'limit'],
  'message.reveal': ['sessionId', 'messageId', 'clientId', 'loadedOnly'],
  'recall.refresh': [],
  'recall.status': [],
};

function makeInitialState() {
  return {
    revision: 1,
    settings: { workspace: alphaWorkspace.path },
    runtime: { available: true },
    view: {
      mode: 'chat',
      workSurface: 'chats',
      setupJourney: 'done',
      navPinned: true,
      navExpanded: false,
      navFilter: '',
      navArchive: 'active',
    },
    selectedSessionId: 'chat-alpha-current',
    selectedWorkspaceId: alphaWorkspace.id,
    workspaces: [alphaWorkspace, betaWorkspace],
    sessions: [
      {
        id: 'chat-alpha-current',
        sessionKind: 'root',
        title: 'Canary Rollback Scratchpad',
        description: 'Active workspace chat',
        workspace: alphaWorkspace.path,
        workspaceId: alphaWorkspace.id,
        status: 'idle',
        historyManaged: true,
        historyLoaded: true,
        messages: alphaMessages.slice(-12),
        messageWindow: {
          mode: 'cursor',
          offset: alphaMessages.length - 12,
          total: alphaMessages.length,
          before: 'older-36',
          hasEarlier: true,
          windowKey: 'alpha-tail',
        },
        workers: [],
        recentActivityAt: nowEpoch - 300,
      },
      {
        id: 'chat-alpha-target',
        sessionKind: 'root',
        title: 'Release Readiness Review',
        description: 'Deployment checks for Q4',
        workspace: alphaWorkspace.path,
        workspaceId: alphaWorkspace.id,
        status: 'idle',
        historyManaged: true,
        historyLoaded: true,
        messages: alphaMessages.slice(-12),
        messageWindow: {
          mode: 'cursor',
          offset: alphaMessages.length - 12,
          total: alphaMessages.length,
          before: 'older-36',
          hasEarlier: true,
          windowKey: 'target-tail',
        },
        workers: [],
        recentActivityAt: nowEpoch - 1800,
      },
      {
        id: 'chat-beta-runbook',
        sessionKind: 'root',
        title: 'Operator Runbook Notes',
        description: 'Cross-workspace ops docs',
        workspace: betaWorkspace.path,
        workspaceId: betaWorkspace.id,
        status: 'idle',
        historyManaged: true,
        historyLoaded: true,
        messages: betaMessages,
        workers: [],
        recentActivityAt: nowEpoch - 7200,
      },
      {
        id: 'chat-archived-postmortem',
        sessionKind: 'root',
        title: 'November Incident Postmortem',
        description: 'Archived incident review',
        workspace: alphaWorkspace.path,
        workspaceId: alphaWorkspace.id,
        archived: true,
        status: 'idle',
        historyManaged: true,
        historyLoaded: true,
        messages: archivedMessages,
        workers: [],
        recentActivityAt: nowEpoch - 86400 * 3,
      },
    ],
    conversationOrganization: {
      archived: { 'chat-archived-postmortem': 1 },
      archivedCount: 1,
    },
    canvas: { open: false },
    attention: { sessions: {}, items: [] },
  };
}

function buildSearchPayload(args, indexRefreshed) {
  const query = (args.query || '').trim().toLowerCase();
  const scope = args.scope === 'workspace' ? 'workspace' : 'all';
  const includeArchived = Boolean(args.includeArchived);
  const offset = Number.isInteger(args.offset) && args.offset >= 0 ? args.offset : 0;

  const catalog = [
    {
      sessionId: 'chat-alpha-target',
      title: 'Release Readiness Review',
      workspaceId: alphaWorkspace.id,
      workspaceName: alphaWorkspace.name,
      workspacePath: alphaWorkspace.path,
      matchKind: 'content',
      snippet: 'We must verify the canary rollback checklist before promoting the staging build.',
      messageId: 'alpha-m-5',
      messageRole: 'user',
      matchedAt: nowEpoch - 1800,
      updatedAt: nowEpoch - 1800,
      archived: false,
      requiresIndex: false,
    },
    {
      sessionId: 'chat-beta-runbook',
      title: 'Operator Runbook Notes',
      workspaceId: betaWorkspace.id,
      workspaceName: null,
      workspacePath: betaWorkspace.path,
      matchKind: 'both',
      snippet: 'Drafted the canary rollback section in the runbook.',
      messageId: 'beta-m-2',
      messageRole: 'assistant',
      matchedAt: nowEpoch - 7140,
      updatedAt: nowEpoch - 7140,
      archived: false,
      requiresIndex: false,
    },
    {
      sessionId: 'chat-archived-postmortem',
      title: 'November Incident Postmortem',
      workspaceId: alphaWorkspace.id,
      workspaceName: alphaWorkspace.name,
      workspacePath: alphaWorkspace.path,
      matchKind: 'content',
      snippet: 'Archived postmortem citing the canary rollback procedure.',
      messageId: 'arch-m-1',
      messageRole: 'assistant',
      matchedAt: nowEpoch - 86400 * 3,
      updatedAt: nowEpoch - 86400 * 3,
      archived: true,
      requiresIndex: false,
    },
    {
      sessionId: 'chat-alpha-target',
      title: 'Release Readiness Review',
      workspaceId: alphaWorkspace.id,
      workspaceName: alphaWorkspace.name,
      workspacePath: alphaWorkspace.path,
      matchKind: 'content',
      snippet: 'Unindexed deep-archive token zephryx-99 found after index refresh.',
      messageId: 'alpha-m-5',
      messageRole: 'assistant',
      matchedAt: nowEpoch - 1200,
      updatedAt: nowEpoch - 1200,
      archived: false,
      requiresIndex: true,
    },
  ];

  // With the Release Readiness hit these fill the first default-size page.
  const drillHits = Array.from({ length: 19 }, (_, index) => ({
    sessionId: `chat-drill-${index + 1}`,
    title: `Drill Log ${index + 1}`,
    workspaceId: alphaWorkspace.id,
    workspaceName: alphaWorkspace.name,
    workspacePath: alphaWorkspace.path,
    matchKind: 'content',
    snippet: `Canary rollback drill ${index + 1} recorded.`,
    messageId: `drill-m-${index + 1}`,
    messageRole: null,
    matchedAt: nowEpoch - 3600 - index,
    updatedAt: nowEpoch - 3600 - index,
    archived: false,
  }));

  catalog.push(
    ...drillHits,
    {
      sessionId: 'chat-alpha-current',
      title: 'Canary Rollback Scratchpad',
      workspaceId: alphaWorkspace.id,
      workspaceName: alphaWorkspace.name,
      workspacePath: alphaWorkspace.path,
      matchKind: 'title',
      snippet: 'Active workspace chat notes for canary rollback dry runs.',
      messageId: null,
      messageRole: null,
      matchedAt: null,
      updatedAt: nowEpoch - 300,
      archived: false,
      requiresIndex: false,
    },
    {
      sessionId: 'chat-alpha-current',
      title: 'Canary Rollback Scratchpad',
      workspaceId: alphaWorkspace.id,
      workspaceName: alphaWorkspace.name,
      workspacePath: alphaWorkspace.path,
      matchKind: 'content',
      snippet: 'Alpha conversation turn 45 routine update.',
      messageId: 'alpha-m-45',
      messageRole: 'user',
      matchedAt: nowEpoch - 180,
      archived: false,
    },
    {
      sessionId: 'chat-cold-notes',
      title: 'Migration Notes',
      workspaceId: alphaWorkspace.id,
      workspaceLabel: 'Alpha Release',
      matchKind: 'content',
      snippet: 'The glacier migration needs a dry run first.',
      messageId: 'cold-m-3',
      messageRole: 'user',
      matchedAt: 0,
      updatedAt: nowEpoch - 86400,
      archived: false,
    },
  );

  const filtered = catalog
    .filter((entry) => {
      if (!query) return false;
      if (entry.requiresIndex && !indexRefreshed) return false;
      const haystack = `${entry.title} ${entry.snippet}`.toLowerCase();
      if (!haystack.includes(query)) return false;
      if (scope === 'workspace' && entry.workspaceId !== (args.workspaceId || alphaWorkspace.id)) return false;
      if (!includeArchived && entry.archived) return false;
      return true;
    })
    .map(({ requiresIndex, ...item }) => item);

  const coverage = indexRefreshed
    ? {
        complete: true,
        indexedSessions: 10,
        totalSessions: 10,
        unindexedSessions: 0,
        indexingInProgress: false,
        notice: null,
      }
    : {
        complete: false,
        indexedSessions: 3,
        totalSessions: 10,
        unindexedSessions: 7,
        indexingInProgress: false,
        notice: '3 of 10 chats indexed. Refresh to search all message content.',
      };

  const limit = Number.isInteger(args.limit) ? args.limit : 20;
  const items = filtered.slice(offset, offset + limit);
  const nextOffset = offset + items.length < filtered.length ? offset + items.length : null;
  return { items, total: filtered.length, nextOffset, coverage };
}

let vite;
let browser;
const report = {
  browserVersion: '',
  launchOptions: { headless: true },
  matrix: [],
  assertions: [],
  pageErrors: [],
  consoleErrors: [],
};

async function openFixture({ name, width, height, colorScheme }) {
  let state = makeInitialState();
  let indexRefreshed = false;
  const controls = { failNextSearch: false, failNextReveal: false };
  const searchCalls = [];
  const refreshCalls = [];
  const statusCalls = [];
  const revealCalls = [];
  const selectCalls = [];
  const aroundCalls = [];
  const refusedArguments = [];
  const pageErrors = [];
  const consoleErrors = [];
  // Answer the All chats catalog for the exact typed query, so its list and the
  // saved message matches are both observable.
  const shell = createShellHttpFixture(() => state, {
    resourceValue: (resource, value, input) => resource !== 'sidebarSearch' ? value : {
      sidebarNavigation: {
        search: chatPage(
          { ...input, view: { ...input.view, ...input.view.navRecentView, navChatScope: 'all' } },
          null,
          { section: 'search' },
        ),
      },
    },
  });

  const context = await browser.newContext({
    viewport: { width, height },
    colorScheme,
    hasTouch: width <= 420,
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => {
    pageErrors.push(error.stack || error.message);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  await page.addInitScript(installFixtureEvents);

  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const shellResponse = shell.response(route.request());
    if (shellResponse !== undefined) return route.fulfill({ json: shellResponse });

    if (path === '/api/state') return route.fulfill({ json: shell.state() });
    if (path === '/api/outputs/media') return route.fulfill({ json: { items: [], overflow: false, mediaRevision: 0 } });
    if (path === '/api/actions' && route.request().method() === 'GET') return route.fulfill({ json: [] });

    if (path === '/api/conversation/navigation') {
      const sessionId = url.searchParams.get('sessionId');
      const messageId = url.searchParams.get('messageId');
      const isWindow = url.searchParams.get('window') === 'true';
      const around = isWindow && sessionId === 'chat-alpha-target' && messageId === 'alpha-m-5' ? alphaMessages
        : isWindow && sessionId === 'chat-cold-notes' && messageId === 'cold-m-3' ? coldMessages : null;
      if (around) {
        aroundCalls.push({ sessionId, messageId });
        return route.fulfill({
          json: {
            messages: around.slice(0, 18),
            offset: 0,
            total: around.length,
            before: null,
            after: around[18].id,
            execution: { nodes: [], turns: [] },
          },
        });
      }
      return route.fulfill({ json: { source: 'saved', turns: [], totalMessages: alphaMessages.length } });
    }

    if (path === '/api/conversation/annotations') {
      const body = route.request().postDataJSON();
      return route.fulfill({
        json: {
          sessionId: body.sessionId,
          revision: 0,
          items: Object.fromEntries((body.messageIds || []).map((id) => [id, { reactions: [], assistantReactions: [] }])),
        },
      });
    }

    if (path === '/api/actions') {
      const envelope = route.request().postDataJSON();
      const cmd = envelope.action === 'shell.command' ? envelope.args : envelope;
      const action = cmd.action;
      const args = cmd.args || {};

      if (allowedArguments[action]) {
        const unknown = Object.keys(args).filter((key) => !allowedArguments[action].includes(key));
        if (unknown.length) {
          refusedArguments.push({ action, unknown });
          return route.fulfill({
            json: { accepted: false, operationId: envelope.id, error: `Unknown argument: ${unknown.join(', ')}` },
          });
        }
      }

      // The host rejects workspace fields on an all-workspaces search, even empty ones.
      if (action === 'chats.search' && args.scope === 'all') {
        const scoped = ['workspace', 'workspaceId'].filter((key) => Object.hasOwn(args, key));
        if (scoped.length) {
          refusedArguments.push({ action, scoped });
          return route.fulfill({
            json: { accepted: false, operationId: envelope.id, error: `Not allowed with scope all: ${scoped.join(', ')}` },
          });
        }
      }

      if (action === 'view.update' || action === 'shell.view.update') {
        state = {
          ...state,
          revision: state.revision + 1,
          view: { ...state.view, ...(args.patch || {}) },
        };
        return route.fulfill({ json: { accepted: true, operationId: envelope.id, state: shell.state() } });
      }

      if (action === 'chats.search') {
        searchCalls.push(structuredClone(args));
        if (controls.failNextSearch) {
          controls.failNextSearch = false;
          return route.fulfill({
            json: { accepted: false, operationId: envelope.id, error: 'Saved chat search temporarily unavailable' },
          });
        }
        return route.fulfill({
          json: { accepted: true, operationId: envelope.id, result: buildSearchPayload(args, indexRefreshed) },
        });
      }

      if (action === 'recall.refresh') {
        refreshCalls.push(structuredClone(args));
        return route.fulfill({
          json: { accepted: true, operationId: envelope.id, result: { status: 'indexing', indexed: 3, total: 10 } },
        });
      }

      if (action === 'recall.status') {
        statusCalls.push(structuredClone(args));
        indexRefreshed = statusCalls.length > 1;
        return route.fulfill({
          json: {
            accepted: true,
            operationId: envelope.id,
            result: indexRefreshed
              ? { status: 'ready', indexed: 10, total: 10, complete: true }
              : { status: 'indexing', indexed: 7, total: 10 },
          },
        });
      }

      if (action === 'message.reveal') {
        revealCalls.push(structuredClone(args));
        if (controls.failNextReveal) {
          controls.failNextReveal = false;
          return route.fulfill({
            json: { accepted: false, operationId: envelope.id, error: 'That saved message is no longer available.' },
          });
        }
        if (args.sessionId === 'chat-cold-notes' && !state.sessions.some((row) => row.id === args.sessionId)) {
          state = {
            ...state,
            sessions: [...state.sessions, { ...tailWindow(args.sessionId, coldMessages, 'cold-tail'), title: 'Migration Notes' }],
          };
        }
        state = {
          ...state,
          revision: state.revision + 1,
          selectedSessionId: args.sessionId,
          view: {
            ...state.view,
            workSurface: 'chat',
            messageFocus: {
              sessionId: args.sessionId,
              messageId: args.messageId,
              revision: state.revision + 1,
            },
          },
        };
        return route.fulfill({ json: { accepted: true, operationId: envelope.id, state: shell.state() } });
      }

      if (action === 'session.select') {
        selectCalls.push(structuredClone(args));
        state = {
          ...state,
          revision: state.revision + 1,
          selectedSessionId: args.id,
          view: { ...state.view, workSurface: 'chat' },
        };
        return route.fulfill({ json: { accepted: true, operationId: envelope.id, state: shell.state() } });
      }

      return route.fulfill({ json: { accepted: true, operationId: envelope.id, state: shell.state() } });
    }

    return route.fulfill({ json: { ok: true } });
  });

  await page.goto(vite.resolvedUrls.local[0]);
  const searchInput = page.getByRole('searchbox', { name: 'Search chats' });
  await expect(searchInput).toBeVisible();

  const finish = () => {
    for (const call of searchCalls.filter((args) => args.scope === 'all')) {
      assert.equal(Object.hasOwn(call, 'workspaceId'), false, `${name} sent workspaceId with scope all`);
      assert.equal(Object.hasOwn(call, 'workspace'), false, `${name} sent workspace with scope all`);
    }
    assert.deepEqual(refusedArguments, [], `${name} sent arguments the host refuses`);
    assert.deepEqual(pageErrors, [], `${name} pageErrors: ${pageErrors.join('; ')}`);
    assert.deepEqual(consoleErrors, [], `${name} consoleErrors: ${consoleErrors.join('; ')}`);
  };
  return {
    context, page, searchInput, controls, finish, pageErrors, consoleErrors,
    searchCalls, refreshCalls, statusCalls, revealCalls, selectCalls, aroundCalls,
  };
}

async function scopeButtonStyles(page) {
  const read = (label) => page.getByRole('group', { name: 'Search scope' })
    .getByRole('button', { name: label, exact: true })
    .evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        pressed: el.getAttribute('aria-pressed'),
        backgroundColor: cs.backgroundColor,
        borderColor: cs.borderTopColor,
        borderStyle: cs.borderTopStyle,
        borderWidth: cs.borderTopWidth,
        height: el.getBoundingClientRect().height,
      };
    });
  return { current: await read('This workspace'), all: await read('All workspaces') };
}

function assertSelectedStyle(selected, other, minHeight) {
  assert.equal(selected.pressed, 'true');
  assert.equal(other.pressed, 'false');
  assert.notEqual(selected.backgroundColor, other.backgroundColor, 'selected scope has a distinct background');
  assert.notEqual(selected.borderColor, other.borderColor, 'selected scope has a distinct border');
  for (const style of [selected, other]) {
    assert.equal(style.borderStyle, 'solid');
    assert.notEqual(style.borderWidth, '0px');
    assert.ok(style.height >= minHeight - 0.5, `scope button height ${style.height} < ${minHeight}`);
  }
}

async function highlighted(page, messageId) {
  const message = page.locator(`.a-message[data-message-id="${messageId}"]`);
  await expect(message).toHaveAttribute('data-search-match', 'true');
  await expect(message).toBeInViewport();
  return message;
}

async function runJumpCases(viewport) {
  const cases = [
    { id: 'already-open', query: 'turn 45', sessionId: 'chat-alpha-current', messageId: 'alpha-m-45', around: 0 },
    { id: 'paginated', query: 'canary rollback checklist', sessionId: 'chat-alpha-target', messageId: 'alpha-m-5', around: 1 },
    { id: 'cold', query: 'glacier', sessionId: 'chat-cold-notes', messageId: 'cold-m-3', around: 1 },
    { id: 'rejected', query: 'canary rollback checklist', sessionId: 'chat-alpha-target', messageId: 'alpha-m-5', around: 0 },
  ];
  for (const jump of cases) {
    const name = `jump-${jump.id}`;
    const fixture = await openFixture({ name, ...viewport });
    const { page, searchInput } = fixture;
    try {
      await searchInput.fill(jump.query);
      await expect(page.getByRole('region', { name: 'Chat search', exact: true }).getByRole('status')).toHaveText(/found$/);
      const target = page.locator(`.a-chat-search-hit[data-hit-message-id="${jump.messageId}"]`).first();
      await expect(target).toBeVisible();
      fixture.controls.failNextReveal = jump.id === 'rejected';
      await target.click();
      if (jump.id === 'rejected') {
        await expect(page.getByRole('alert')).toContainText('Could not jump to that message, so the chat was opened instead.');
        await expect(page.getByRole('alert')).toContainText('That saved message is no longer available.');
        await expect(page.locator('.a-message[data-message-id="alpha-m-48"]')).toBeVisible();
        assert.equal(fixture.selectCalls.length, 1);
        assert.equal(fixture.selectCalls[0].id, jump.sessionId);
      } else {
        await highlighted(page, jump.messageId);
        assert.equal(fixture.selectCalls.length, 0);
      }
      assert.deepEqual(fixture.revealCalls, [{ sessionId: jump.sessionId, messageId: jump.messageId }]);
      assert.equal(fixture.aroundCalls.length, jump.around, `${name} around-window reads`);
      await page.screenshot({ path: `${out}/${name}.png` });
      fixture.finish();
      report.assertions.push(name);
    } finally {
      await fixture.context.close();
    }
  }
}

async function runScenario({ name, width, height, colorScheme, fullFlow }) {
  const fixture = await openFixture({ name, width, height, colorScheme });
  const {
    context, page, searchInput, controls, pageErrors, consoleErrors,
    searchCalls, refreshCalls, statusCalls, revealCalls, aroundCalls,
  } = fixture;

  try {

    // Verify no horizontal overflow on search view
    const checkNoOverflow = async (label) => {
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      assert.ok(
        overflow.scrollWidth <= overflow.innerWidth + 1,
        `${name} (${label}): horizontal overflow ${overflow.scrollWidth} > ${overflow.innerWidth}`,
      );
      return overflow;
    };

    // 1. All chats searches every workspace by default. The catalog list and its
    //    filters stay; saved message matches are added below them.
    const area = page.getByRole('region', { name: 'Chat search', exact: true });
    const section = area.getByRole('region', { name: 'Saved message matches', exact: true });
    const catalog = area.getByLabel('Search results', { exact: true });
    const catalogRows = area.locator('.a-nav-chat-select');
    const scopeGroup = page.getByRole('group', { name: 'Search scope' });
    const resultsList = page.locator('.a-chat-search-results');
    await searchInput.fill('canary rollback');
    await expect(resultsList.getByText('Release Readiness Review')).toBeVisible();
    await expect(resultsList.getByText('Operator Runbook Notes')).toBeVisible();
    await expect(scopeGroup.getByRole('button', { name: 'All workspaces', exact: true })).toHaveAttribute('aria-pressed', 'true');
    assert.equal(searchCalls[0].scope, 'all');

    const catalogIntact = async () => {
      await expect(area.getByRole('status')).toHaveCount(1);
      await expect(area.getByRole('status')).toHaveText('1 chat found');
      await expect(catalog.locator('.a-nav-chat')).toHaveCount(1);
      await expect(catalog).toContainText('Canary Rollback Scratchpad');
      await expect(area.getByRole('combobox', { name: 'Group conversations' })).toBeVisible();
      await expect(area.getByRole('combobox', { name: 'Sort conversations' })).toBeVisible();
      await expect(area.locator('details')).not.toHaveAttribute('open', '');
      await expect(area.locator('summary')).toBeVisible();
      await expect(area.getByRole('button', { name: /Details and actions/ })).toHaveCount(1);
      await expect(section).toBeVisible();
      const catalogBox = await catalog.boundingBox();
      const sectionBox = await section.boundingBox();
      assert.ok(sectionBox.y >= catalogBox.y + catalogBox.height - 1, 'matches render below the catalog list');
      assert.equal(await area.evaluate((el) => el.scrollWidth > el.clientWidth + 1), false, 'search region does not overflow');
    };
    await catalogIntact();

    // Arrow keys move from the input through catalog rows into the matches, and back.
    const hits = area.locator('.a-chat-search-hit');
    await searchInput.press('ArrowDown');
    await expect(catalogRows.first()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(hits.first()).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(catalogRows.first()).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(searchInput).toBeFocused();

    // One click narrows to the current workspace.
    await scopeGroup.getByRole('button', { name: 'This workspace', exact: true }).click();
    await expect(resultsList.getByText('Operator Runbook Notes')).toHaveCount(0);
    await expect(section.locator('.a-chat-search-count')).toContainText('in Alpha Release');
    await expect(page.locator('.a-chat-search-coverage')).toContainText(
      '3 of 10 chats indexed. Refresh to search all message content.',
    );
    await expect(page.locator('.a-chat-search-coverage button[data-action="recall.refresh"]')).toBeVisible();
    await expect(page.locator('.a-chat-search-hit .a-search-mark').first()).toContainText(/canary|rollback/i);
    await expect(resultsList.getByText('Content match · You')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Load more results' })).toBeVisible();
    await expect(page.locator('.a-chat-search-hit')).toHaveCount(20);
    await catalogIntact();
    await page.mouse.move(0, 0);

    const minScopeHeight = width <= 420 ? 44 : 36;
    const workspaceStyles = await scopeButtonStyles(page);
    assertSelectedStyle(workspaceStyles.current, workspaceStyles.all, minScopeHeight);

    const searchOverflow = await checkNoOverflow('workspace-results');

    // Load page 2 via nextOffset
    await page.getByRole('button', { name: 'Load more results' }).click();
    const titleHit = resultsList.locator('.a-chat-search-hit[data-match-kind="title"]');
    await expect(titleHit).toContainText('Canary Rollback Scratchpad');
    await expect(titleHit).toContainText('Title match');
    await expect(page.locator('.a-chat-search-hit')).toHaveCount(22);
    await expect(page.getByRole('button', { name: 'Load more results' })).toHaveCount(0);
    assert.equal(searchCalls[1].scope, 'workspace');
    assert.equal(searchCalls[1].workspaceId, 'ws-alpha');
    assert.equal(searchCalls[1].workspace, '/fixture/alpha');
    assert.equal(searchCalls[1].offset, 0);
    assert.equal(searchCalls[1].limit, 20);
    assert.equal(searchCalls[2].offset, 20);
    assert.equal(searchCalls[2].limit, 20);

    // 2. Scope switch to All workspaces -> reveals Beta Docs match (with workspacePath fallback)
    await page.getByRole('group', { name: 'Search scope' }).getByRole('button', { name: 'All workspaces', exact: true }).click();
    await expect(resultsList.getByText('Operator Runbook Notes')).toBeVisible();
    await expect(resultsList.getByText('/fixture/beta')).toBeVisible();
    await expect(resultsList.getByText('Title & content · Assistant')).toBeVisible();
    assert.equal(searchCalls.at(-1).scope, 'all');
    assert.equal(Object.hasOwn(searchCalls.at(-1), 'workspaceId'), false);
    assert.equal(Object.hasOwn(searchCalls.at(-1), 'workspace'), false);
    await page.mouse.move(0, 0);
    const allStyles = await scopeButtonStyles(page);
    assertSelectedStyle(allStyles.all, allStyles.current, minScopeHeight);

    // Capture the catalog list above the matches, then the matches with their
    // coverage notice and multi-workspace hits.
    const searchShot = `${name}-search.png`;
    await searchInput.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${out}/${searchShot}` });
    const matchesShot = `${name}-matches.png`;
    await section.evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await page.screenshot({ path: `${out}/${matchesShot}` });
    await checkNoOverflow('all-workspaces-results');

    if (fullFlow) {
      // 3. Empty result while coverage is incomplete must NOT claim chat does not exist,
      //    and one-click Refresh index dispatches recall.refresh and reveals the newly indexed match.
      await searchInput.fill('zephryx-99');
      await expect(page.getByRole('heading', { name: /No indexed matches yet/ })).toBeVisible();
      // The catalog keeps its own empty state and clear action.
      await expect(area.getByRole('status')).toHaveText('0 chats found');
      await expect(area.getByRole('heading', { name: 'No chats found', exact: true })).toBeVisible();
      await expect(area.getByRole('button', { name: 'Clear search and filters' })).toHaveCount(1);
      await page.screenshot({ path: `${out}/${name}-no-matches.png` });
      await expect(page.getByText(/may still exist/)).toBeVisible();
      await page.locator('.a-chat-search-coverage button[data-action="recall.refresh"]').click();
      await expect(resultsList.getByText(/Unindexed deep-archive token/)).toBeVisible();
      await expect(page.locator('.a-chat-search-coverage')).toHaveCount(0);
      assert.equal(refreshCalls.length, 1);
      report.assertions.push(`${name}:incomplete-empty-and-recall-refresh`);

      // 4. Include archived toggle + error retry
      await searchInput.fill('canary rollback');
      await expect(resultsList.getByText('Operator Runbook Notes')).toBeVisible();
      await page.getByLabel('Include archived').check();
      await expect(resultsList.getByText('November Incident Postmortem')).toBeVisible();
      assert.equal(searchCalls.at(-1).includeArchived, true);

      controls.failNextSearch = true;
      await searchInput.fill('canary');
      await expect(page.getByRole('alert')).toContainText('Saved chat search temporarily unavailable');
      await page.getByRole('button', { name: 'Try again' }).click();
      await expect(resultsList.getByText('Release Readiness Review')).toBeVisible();
      await expect(page.getByRole('alert')).toHaveCount(0);
      report.assertions.push(`${name}:archived-and-error-retry`);
    } else {
      // Exercise one-click Refresh index on secondary matrix cells too
      await page.locator('.a-chat-search-coverage button[data-action="recall.refresh"]').click();
      await expect(page.locator('.a-chat-search-coverage')).toHaveCount(0);
      assert.equal(refreshCalls.length, 1);
    }

    // 5. Jump to older message in another chat -> loads around-window, scrolls into view, temporarily highlights
    const targetHit = page.locator('.a-chat-search-hit[data-session-id="chat-alpha-target"][data-hit-message-id="alpha-m-5"]').first();
    await targetHit.click();
    const targetMessage = page.locator('.a-message[data-message-id="alpha-m-5"]');
    await expect(targetMessage).toBeVisible();
    await expect(targetMessage).toHaveAttribute('data-search-match', 'true');
    const highlightStyle = await targetMessage.evaluate((el) => {
      const cs = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return {
        backgroundColor: cs.backgroundColor,
        boxShadow: cs.boxShadow,
        inViewport: rect.top >= 0 && rect.bottom <= window.innerHeight,
      };
    });
    assert.equal(highlightStyle.inViewport, true);
    assert.notEqual(highlightStyle.boxShadow, 'none');
    assert.equal(revealCalls.length, 1);
    assert.equal(revealCalls[0].sessionId, 'chat-alpha-target');
    assert.equal(revealCalls[0].messageId, 'alpha-m-5');
    assert.equal(aroundCalls.length, 1);
    assert.equal(aroundCalls[0].messageId, 'alpha-m-5');

    const jumpShot = `${name}-jump.png`;
    await page.screenshot({ path: `${out}/${jumpShot}` });

    if (fullFlow) {
      await expect(targetMessage).not.toHaveAttribute('data-search-match', 'true', { timeout: 6000 });
    }

    assert.equal(statusCalls.length, 2, 'indexing is polled until ready');
    fixture.finish();

    report.assertions.push(`${name}:title-content-scope-coverage-refresh-jump-zero-errors`);
    report.matrix.push({
      name,
      viewport: { width, height },
      colorScheme,
      searchOverflow,
      highlightStyle,
      scopeStyles: { workspaceStyles, allStyles },
      statusCallsCount: statusCalls.length,
      searchCallsCount: searchCalls.length,
      refreshCallsCount: refreshCalls.length,
      revealCallsCount: revealCalls.length,
      aroundCallsCount: aroundCalls.length,
      screenshots: [searchShot, matchesShot, jumpShot],
      pageErrors,
      consoleErrors,
    });
  } finally {
    await context.close();
  }
}

try {
  vite = await createServer({
    configFile: false,
    cacheDir: join(tmpdir(), 'amplifier-web-client-vite-chat-search'),
    root: fileURLToPath(new URL('../', import.meta.url)),
    server: { host: '127.0.0.1', port: 0, hmr: false },
  });
  await vite.listen();

  const executablePath = resolveChromiumExecutable();
  const launchOptions = {
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    ...(process.env.UNIFIED_BROWSER_SINGLE_PROCESS
      ? { args: ['--no-zygote', '--single-process', '--disable-gpu'] }
      : {}),
  };
  report.launchOptions = launchOptions;
  browser = await chromium.launch(launchOptions);
  report.browserVersion = browser.version();

  const scenarios = [
    { name: 'desktop-1280-light', width: 1280, height: 900, colorScheme: 'light', fullFlow: true },
    { name: 'desktop-1280-dark', width: 1280, height: 900, colorScheme: 'dark', fullFlow: false },
    { name: 'mobile-375-light', width: 375, height: 812, colorScheme: 'light', fullFlow: false },
    { name: 'mobile-375-dark', width: 375, height: 812, colorScheme: 'dark', fullFlow: false },
  ];

  for (const scenario of scenarios) {
    await runScenario(scenario);
  }
  await runJumpCases({ width: 1280, height: 900, colorScheme: 'light' });

  await writeFile(`${out}/observations.json`, `${JSON.stringify(report, null, 2)}\n`);
  console.log(
    'chat-search-browser passed:',
    JSON.stringify({
      browserVersion: report.browserVersion,
      matrix: report.matrix.map((m) => `${m.name}(${m.viewport.width}x${m.viewport.height},${m.colorScheme})`),
      assertions: report.assertions,
    }),
  );
} finally {
  await browser?.close();
  await vite?.close();
}
