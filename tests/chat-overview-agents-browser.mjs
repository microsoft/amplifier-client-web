// Headless Chromium browser verification for Canvas overview cleanup and
// agent participation visibility + navigation Agent filtering:
// - Opens the real app with Canvas overview active and verifies Outputs, Sources,
//   and Agents (with Primary and Participating rows from agentSummary) render
//   while duplicate Workspace and Activity sections are absent.
// - Opens the Chats / Search navigation view, expands Filters, selects an Agent
//   filter option (matching both primary and participating chats), verifies the
//   filtered list and active indicator, and verifies Clear filters resets
//   navAgentFilter and restores all chats.
// - Captures screenshots and asserts zero console/page errors across desktop
//   and mobile viewports.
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
    '/opt/ms-playwright/chromium-1255/chrome-linux64/chrome',
    '/opt/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate));
}

const out = process.env.AMPLIFIER_TEST_ARTIFACTS || 'output/browser-checks/chat-overview-agents';
await mkdir(out, { recursive: true });

const alphaWorkspace = { id: 'ws-alpha', name: 'Alpha Release', path: '/fixture/alpha', available: true };
const betaWorkspace = { id: 'ws-beta', name: 'Beta Docs', path: '/fixture/beta', available: true };
const nowEpoch = Math.floor(Date.now() / 1000);

function makeInitialState() {
  return {
    revision: 1,
    settings: { workspace: alphaWorkspace.path },
    runtime: { available: true },
    view: {
      mode: 'chat',
      workSurface: 'chat',
      setupJourney: 'done',
      navPinned: true,
      navExpanded: false,
      navFilter: '',
      navArchive: 'active',
      canvasDraft: { open: true, library: false },
    },
    selectedSessionId: 'chat-alpha-primary',
    selectedWorkspaceId: alphaWorkspace.id,
    workspaces: [alphaWorkspace, betaWorkspace],
    workspaceShortcuts: [
      { workspaceId: alphaWorkspace.id, name: alphaWorkspace.name, path: alphaWorkspace.path, available: true },
      { workspaceId: betaWorkspace.id, name: betaWorkspace.name, path: betaWorkspace.path, available: true },
    ],
    sessions: [
      {
        id: 'chat-alpha-primary',
        sessionKind: 'root',
        title: 'Release Checklist',
        description: 'Multi-agent release review',
        workspace: alphaWorkspace.path,
        workspaceId: alphaWorkspace.id,
        status: 'idle',
        historyManaged: true,
        historyLoaded: true,
        messages: [
          {
            id: 'm1',
            role: 'user',
            text: 'Check the release notes and verify artifacts.',
            attachments: [{ id: 'att-1', name: 'ReleaseNotes.md' }],
            createdAt: new Date((nowEpoch - 1200) * 1000).toISOString(),
          },
          {
            id: 'm2',
            role: 'assistant',
            text: 'Reviewed the release checklist with Codex and Reviewer.',
            createdAt: new Date((nowEpoch - 1100) * 1000).toISOString(),
          },
        ],
        agentSummary: { primary: 'Amplifier', participating: ['Codex', 'Reviewer'] },
        workers: [
          { id: 'w-finished', name: 'Smoke validation', status: 'completed' },
        ],
        artifacts: [],
        recentActivityAt: nowEpoch - 300,
      },
      {
        id: 'chat-codex-solo',
        sessionKind: 'root',
        title: 'Codex Refactor Plan',
        description: 'Led by Codex',
        workspace: alphaWorkspace.path,
        workspaceId: alphaWorkspace.id,
        status: 'idle',
        historyManaged: true,
        historyLoaded: true,
        messages: [
          {
            id: 'm-c1',
            role: 'user',
            text: 'Outline the refactor.',
            createdAt: new Date((nowEpoch - 2400) * 1000).toISOString(),
          },
        ],
        agentSummary: { primary: 'Codex', participating: [] },
        workers: [],
        artifacts: [],
        recentActivityAt: nowEpoch - 900,
      },
      {
        id: 'chat-claude-docs',
        sessionKind: 'root',
        title: 'Operator Guide Draft',
        description: 'Written with Claude',
        workspace: betaWorkspace.path,
        workspaceId: betaWorkspace.id,
        status: 'idle',
        historyManaged: true,
        historyLoaded: true,
        messages: [
          {
            id: 'm-b1',
            role: 'user',
            text: 'Draft the operator guide.',
            createdAt: new Date((nowEpoch - 3600) * 1000).toISOString(),
          },
        ],
        agentSummary: { primary: 'Claude', participating: [] },
        workers: [],
        artifacts: [],
        recentActivityAt: nowEpoch - 1800,
      },
    ],
    conversationOrganization: { archived: {}, archivedCount: 0 },
    canvas: { open: true, kind: 'overview' },
    attention: { sessions: {}, items: [] },
  };
}

let vite;
let browser;
const report = {
  browserVersion: '',
  launchOptions: { headless: true },
  checks: [],
  screenshots: [],
  pageErrors: [],
  consoleErrors: [],
};

async function runViewport({ name, width, height }) {
  let state = makeInitialState();
  const pageErrors = [];
  const consoleErrors = [];
  const shell = createShellHttpFixture(() => state, {
    resourceValue: (resource, value, input) => {
      if (resource === 'sidebarSearch') {
        return {
          sidebarNavigation: {
            search: chatPage(
              { ...input, view: { ...input.view, ...input.view.navRecentView, navChatScope: 'all' } },
              null,
              { section: 'search' },
            ),
          },
        };
      }
      if (resource === 'chatNavigation') {
        return {
          chatNavigation: chatPage(input, null, {}),
        };
      }
      return value;
    },
  });

  const context = await browser.newContext({
    viewport: { width, height },
    colorScheme: 'light',
    hasTouch: width <= 420,
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => pageErrors.push(error.stack || error.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  await page.addInitScript(installFixtureEvents);

  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const pathname = url.pathname;
    const shellResponse = shell.response(route.request());
    if (shellResponse !== undefined) return route.fulfill({ json: shellResponse });
    if (pathname === '/api/state') return route.fulfill({ json: shell.state() });
    if (pathname === '/api/outputs/media') return route.fulfill({ json: { items: [], overflow: false, mediaRevision: 0 } });
    if (pathname === '/api/actions' && route.request().method() === 'GET') return route.fulfill({ json: [] });
    if (pathname === '/api/conversation/navigation') {
      return route.fulfill({ json: { source: 'saved', turns: [], totalMessages: 2 } });
    }
    if (pathname === '/api/conversation/annotations') {
      const body = route.request().postDataJSON();
      return route.fulfill({
        json: {
          sessionId: body.sessionId,
          revision: 0,
          items: Object.fromEntries((body.messageIds || []).map((id) => [id, { reactions: [], assistantReactions: [] }])),
        },
      });
    }
    if (pathname === '/api/actions') {
      const envelope = route.request().postDataJSON();
      const cmd = envelope.action === 'shell.command' ? envelope.args : envelope;
      const action = cmd.action;
      const args = cmd.args || {};
      if (action === 'view.update' || action === 'shell.view.update') {
        state = {
          ...state,
          revision: state.revision + 1,
          view: { ...state.view, ...(args.patch || {}) },
        };
        return route.fulfill({ json: { accepted: true, operationId: envelope.id, state: shell.state() } });
      }
      if (action === 'session.select') {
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

  const origin = `http://127.0.0.1:${vite.httpServer.address().port}`;
  await page.goto(origin, { waitUntil: 'domcontentloaded' });

  // 1. Verify Canvas overview sections and agent participation rows
  const overview = page.locator('.a-chat-overview').first();
  await expect(overview).toBeVisible({ timeout: 10000 });
  await expect(overview.locator('[data-overview-section="outputs"]')).toBeVisible();
  await expect(overview.locator('[data-overview-section="sources"]')).toBeVisible();
  await expect(overview.locator('[data-overview-section="agents"]')).toBeVisible();
  await expect(page.locator('[data-overview-section="workspace"]')).toHaveCount(0);
  await expect(page.locator('[data-overview-section="activity"]')).toHaveCount(0);

  const agentsSection = overview.locator('[data-overview-section="agents"]');
  await expect(agentsSection.locator('dt', { hasText: 'Primary' })).toBeVisible();
  await expect(agentsSection.locator('dd', { hasText: 'Amplifier' })).toBeVisible();
  await expect(agentsSection.locator('dt', { hasText: 'Participating' })).toBeVisible();
  await expect(agentsSection.locator('dd', { hasText: 'Codex, Reviewer' })).toBeVisible();
  await expect(agentsSection.locator('.a-overview-history > summary')).toContainText('1 finished observations');

  const overviewShot = join(out, `${name}-canvas-overview.png`);
  await page.screenshot({ path: overviewShot });
  report.screenshots.push(overviewShot);
  report.checks.push(`${name}:canvas-overview-agents-and-cleanup`);

  // 2. Switch to All chats / search view and exercise the Agent filter
  const searchButton = page.getByRole('button', { name: /All chats|Chats/i }).first();
  if (await searchButton.isVisible().catch(() => false)) {
    await searchButton.click();
  } else {
    const openNav = page.getByRole('button', { name: /Open navigation|Navigation|Menu/i }).first();
    if (await openNav.isVisible().catch(() => false)) {
      await openNav.click();
      await page.getByRole('button', { name: /All chats|Chats/i }).first().click();
    }
  }

  const searchRegion = page.getByRole('region', { name: 'Chat search' });
  const filterSummary = searchRegion.locator('.a-search-filters > summary');
  await expect(filterSummary).toBeVisible({ timeout: 10000 });
  await filterSummary.click();

  const agentSelect = searchRegion.getByLabel('Filter chats by agent');
  await expect(agentSelect).toBeVisible();
  await agentSelect.selectOption('Codex');

  await expect(searchRegion.getByRole('button', { name: 'Release Checklist', exact: true })).toBeVisible();
  await expect(searchRegion.getByRole('button', { name: 'Codex Refactor Plan', exact: true })).toBeVisible();
  await expect(searchRegion.getByRole('button', { name: 'Operator Guide Draft', exact: true })).toHaveCount(0);
  await expect(filterSummary).toContainText('active');

  const filteredShot = join(out, `${name}-agent-filter-codex.png`);
  await page.screenshot({ path: filteredShot });
  report.screenshots.push(filteredShot);
  report.checks.push(`${name}:agent-filter-codex`);

  const clearButton = searchRegion.getByRole('button', { name: 'Clear filters' });
  await expect(clearButton).toBeVisible();
  await clearButton.click();
  await expect(searchRegion.getByRole('button', { name: 'Operator Guide Draft', exact: true })).toBeVisible();
  await expect(agentSelect).toHaveValue('');
  report.checks.push(`${name}:agent-filter-reset`);

  await context.close();
  report.pageErrors.push(...pageErrors);
  report.consoleErrors.push(...consoleErrors);
  assert.deepEqual(pageErrors, [], `${name} had page errors: ${pageErrors.join('; ')}`);
  assert.deepEqual(consoleErrors, [], `${name} had console errors: ${consoleErrors.join('; ')}`);
}

try {
  vite = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)),
    cacheDir: process.env.AMPLIFIER_TEST_CACHE || join(tmpdir(), 'amplifier-chat-overview-agents-vite'),
    server: { host: '127.0.0.1', port: 0, hmr: false },
  });
  await vite.listen();

  const executablePath = resolveChromiumExecutable();
  const launchOptions = {
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  };
  report.launchOptions = launchOptions;
  browser = await chromium.launch(launchOptions);
  report.browserVersion = browser.version();

  await runViewport({ name: 'desktop-1280', width: 1280, height: 900 });
  await runViewport({ name: 'mobile-390', width: 390, height: 844 });

  await writeFile(join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`chat-overview-agents-browser passed: ${JSON.stringify({ browserVersion: report.browserVersion, checks: report.checks })}`);
} finally {
  await browser?.close();
  await vite?.close();
}
