// Browser verification for approval request truncation disclosure, full-request inspection, and copy flow.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, expect } from '@playwright/test';
import { createShellHttpFixture, installFixtureEvents } from './shell-http-fixture.mjs';

const out = process.env.AMPLIFIER_TEST_ARTIFACTS || 'output/browser-checks/approval-truncation';
await mkdir(out, { recursive: true });

const TAIL_MARKER = 'TAIL_MARKER_VERIFY_49102 --apply-target=prod-cluster-west-2 /srv/deploy/release-manifest.yaml';
const DETAILS_TAIL_MARKER = 'DETAILS_SENTINEL_88412_END_OF_ARGS';
const RAW_INPUT_MARKER = 'RAW_INPUT_TOKEN_55129';
const SHORT_DETAILS_TAIL_MARKER = 'END_SIX_LINE_DETAILS_71044';
const UPSTREAM_REQUEST_TEXT_MARKER = 'UPSTREAM_PARTIAL_PAYLOAD_MARKER_33018';

const LONG_PROMPT = [
  'Run multi-step release verification script across staging and production manifests prior to rollout.',
  'Step 1: Verify etcd backup checksums and snapshot retention metadata on /var/backups/cluster-state.',
  'Step 2: Validate rendered Kubernetes manifests against schema v1.31 with dry-run server admission checks.',
  'Step 3: Inspect ingress TLS certificate expiry windows and verify zero unexpected diff deletions across namespaces.',
  `Step 4: Final target verification line ${TAIL_MARKER}`,
].join('\n');

const LONG_DETAILS = {
  command:
    'python3 scripts/verify_release.py --env production --manifest-dir /srv/deploy/manifests/2026-q4 --strict-schema --verify-tls --output /tmp/release-verify.json',
  cwd: '/srv/workspace/release-ops',
  flags: ['--no-auto-rollback', '--audit-ticket=CHG-90412', '--timeout=300s'],
  checklist: [
    'Item 1: Check backup manifest digest',
    'Item 2: Verify cluster quorum health',
    'Item 3: Confirm canary traffic weights',
    'Item 4: Validate secret rotation state',
    'Item 5: Audit network egress rules',
    'Item 6: Inspect rollout pause thresholds',
    `Item 7: ${DETAILS_TAIL_MARKER}`,
  ],
};

const LONG_RAW_INPUT = {
  tool: 'shell_exec',
  args: {
    script: 'scripts/verify_release.py',
    marker: RAW_INPUT_MARKER,
    dryRun: true,
  },
};

const SIX_LINE_DETAILS = [
  'echo step1 --check-cluster-config --namespace=release-prod-west',
  'echo step2 --verify-backup-checksum /var/backups/release-2026',
  'echo step3 --diff-manifests /srv/deploy/manifests/2026-q4',
  'echo step4 --validate-ingress-tls --strict-expiry-window',
  'echo step5 --audit-network-egress-policy --dry-run',
  `echo step6 --${SHORT_DETAILS_TAIL_MARKER}`,
].join('\n');

const NATIVE_TAIL_MARKER = 'NATIVE_TAIL_SENTINEL_60319 --dry-run-only';
const LONG_NATIVE_PROMPT = [
  'Execute workspace migration helper to inspect schema changes and preview pending SQL statements.',
  'Line 2: Compare migration checksums against committed database ledger.',
  'Line 3: Verify rollback scripts exist for every pending migration file.',
  'Line 4: Emit summary report without mutating production tables.',
  `Line 5: Final native command marker ${NATIVE_TAIL_MARKER}`,
].join('\n');

function buildState({ colorScheme = 'light' } = {}) {
  const sessionId = 'approval-truncation-session';
  const session = {
    id: sessionId,
    title: 'Release preflight verification',
    workspace: '/srv/workspace/release-ops',
    workspaceId: 'ws-release',
    status: 'idle',
    sessionKind: 'root',
    historyLoaded: true,
    messages: [
      {
        id: 'm1',
        role: 'user',
        text: 'Please verify the production release manifests before rollout.',
        createdAt: '2026-12-28T10:00:00Z',
      },
      {
        id: 'm2',
        role: 'assistant',
        text: 'I need your approval before running the preflight verification commands.',
        createdAt: '2026-12-28T10:00:02Z',
      },
    ],
    workers: [],
    approvals: [
      {
        source: 'external',
        id: 'ext-long-1',
        status: 'pending',
        agentId: 'codex-agent',
        agentLabel: 'Codex',
        title: 'Run release preflight verification?',
        prompt: LONG_PROMPT,
        details: LONG_DETAILS,
        rawInput: LONG_RAW_INPUT,
        locations: [{ path: '/srv/deploy/release-manifest.yaml', line: 128 }],
        requestHash: 'hash-ext-long-1',
        policyDescription: 'Shell execution inside /srv/workspace/release-ops',
        authorityLifetime: 'conversation',
        options: [
          { optionId: 'allow-once', name: 'Allow this time', kind: 'allow_once' },
          { optionId: 'allow-always', name: 'Always allow matching requests', kind: 'allow_always' },
          { optionId: 'deny-once', name: 'Deny this time', kind: 'reject_once' },
        ],
      },
      {
        source: 'external',
        id: 'ext-upstream-trunc',
        status: 'pending',
        agentId: 'acp-remote',
        agentLabel: 'Remote ACP Agent',
        title: 'Run remote cluster inspection?',
        prompt: `Inspect remote cluster workloads and capture diagnostics summary (${UPSTREAM_REQUEST_TEXT_MARKER})...`,
        rawInput: { command: 'kubectl describe pods --all-namespaces', truncatedPreview: true },
        locations: [{ path: '/etc/kubernetes/audit-policy.yaml', line: 14 }],
        requestHash: 'hash-ext-upstream-1',
        policyDescription: 'Read-only cluster diagnostics in prod-west',
        truncation: {
          truncated: true,
          source: 'upstream',
          fullTextAvailable: false,
          reason: 'Upstream ACP agent capped tool payload before sending.',
          previewLength: 67,
          originalLength: 940,
        },
        options: [
          { optionId: 'allow-once', name: 'Allow this time', kind: 'allow_once' },
          { optionId: 'deny-once', name: 'Deny this time', kind: 'reject_once' },
        ],
      },
      {
        id: 'native-short-multiline-details',
        status: 'pending',
        title: 'Execute deployment helper',
        prompt: 'Execute deployment helper',
        details: SIX_LINE_DETAILS,
      },
      {
        id: 'native-long-1',
        status: 'pending',
        title: 'Run database migration dry-run',
        prompt: LONG_NATIVE_PROMPT,
        details:
          'python3 scripts/migrate.py --check --verbose --format=table\n# line 2\n# line 3\n# line 4\n# line 5\n# line 6\n# line 7 NATIVE_DETAILS_END',
      },
    ],
  };

  return {
    revision: 1,
    settings: { workspace: session.workspace, themeMode: colorScheme },
    runtime: { available: true },
    theme: { name: colorScheme === 'dark' ? 'dark' : 'light', mode: colorScheme },
    view: {
      workSurface: 'chat',
      navExpanded: false,
      navPinned: false,
      draft: '',
      themeMode: colorScheme,
    },
    sessions: [session],
    selectedSessionId: sessionId,
    selectedWorkspaceId: 'ws-release',
    workspaces: [{ id: 'ws-release', name: 'Release Ops', path: session.workspace, available: true }],
    canvas: { open: false },
  };
}

function resolveChromiumExecutable() {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) {
    return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  }
  const bundled = chromium.executablePath();
  if (bundled && existsSync(bundled)) return undefined;
  for (const candidate of ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/chromium-browser']) {
    if (existsSync(candidate)) return candidate;
  }
  return undefined;
}

const resolvedExecutable = resolveChromiumExecutable();
const launchOptions = {
  headless: true,
  ...(resolvedExecutable ? { executablePath: resolvedExecutable } : {}),
  args: ['--disable-dev-shm-usage'],
};

const report = {
  schemaVersion: 1,
  check: 'approval-truncation',
  launchOptions,
  chromiumVersion: null,
  cases: [],
  pageErrors: [],
  consoleErrors: [],
  startedAt: new Date().toISOString(),
};

let vite;
let browser;

try {
  vite = await createServer({
    configFile: false,
    root: fileURLToPath(new URL('../', import.meta.url)),
    resolve: { preserveSymlinks: true },
    server: { host: '127.0.0.1', port: 0, hmr: false },
  });
  await vite.listen();

  browser = await chromium.launch(launchOptions);
  report.chromiumVersion = browser.version();

  const runs = [
    { name: 'desktop-light', viewport: { width: 1280, height: 900 }, colorScheme: 'light' },
    { name: 'desktop-dark', viewport: { width: 1280, height: 900 }, colorScheme: 'dark' },
    { name: 'mobile-light', viewport: { width: 360, height: 800 }, colorScheme: 'light' },
    { name: 'mobile-dark', viewport: { width: 390, height: 844 }, colorScheme: 'dark' },
  ];

  for (const run of runs) {
    let state = buildState({ colorScheme: run.colorScheme });
    const actions = [];
    const shell = createShellHttpFixture(() => state);

    const context = await browser.newContext({
      viewport: run.viewport,
      colorScheme: run.colorScheme,
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror', error => report.pageErrors.push(`${run.name}: ${error.message}`));
    page.on('console', msg => {
      if (msg.type() === 'error') report.consoleErrors.push(`${run.name}: ${msg.text().slice(0, 400)}`);
    });

    await page.addInitScript(installFixtureEvents);
    await page.addInitScript(() => {
      window.__copiedApprovalTexts = [];
      const mockClipboard = {
        writeText: async text => {
          window.__copiedApprovalTexts.push(String(text));
        },
      };
      Object.defineProperty(navigator, 'clipboard', {
        value: mockClipboard,
        configurable: true,
      });
    });

    await page.route('**/api/**', async route => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      const adapted = shell.response(req);
      if (adapted !== undefined) return route.fulfill({ json: adapted });
      if (path === '/api/state') return route.fulfill({ json: shell.state() });
      if (path === '/api/actions' && req.method() === 'GET') return route.fulfill({ json: [] });
      if (path === '/api/actions') {
        const body = req.postDataJSON();
        actions.push({ action: body.action, args: body.args });
        if (body.action === 'view.update') {
          state = { ...state, revision: state.revision + 1, view: { ...state.view, ...body.args.patch } };
          return route.fulfill({ json: { accepted: true, state: shell.state() } });
        }
        return route.fulfill({ json: { accepted: true, decisionApplied: true, state: shell.state() } });
      }
      return route.fulfill({ json: { items: [] } });
    });

    const row = {
      id: run.name,
      viewport: run.viewport,
      colorScheme: run.colorScheme,
      screenshots: [],
      metrics: {},
      status: 'PENDING',
    };

    try {
      await page.goto(vite.resolvedUrls.local[0]);
      await expect(page.locator('#amp-one')).toBeVisible({ timeout: 30000 });

      if (run.colorScheme === 'dark') {
        await page.evaluate(() => {
          document.documentElement.dataset.theme = 'dark';
          const root = document.getElementById('amp-one');
          if (root) root.dataset.theme = 'dark';
        });
      }

      const extCard = page.locator('[data-approval-id="ext-long-1"]');
      const upstreamCard = page.locator('[data-approval-id="ext-upstream-trunc"]');
      const shortMultilineCard = page.locator('[data-approval-id="native-short-multiline-details"]');
      const nativeCard = page.locator('[data-approval-id="native-long-1"]');

      await expect(extCard).toBeVisible({ timeout: 15000 });
      await expect(upstreamCard).toBeVisible();
      await expect(shortMultilineCard).toBeVisible();
      await expect(nativeCard).toBeVisible();

      // 1. Verify visible truncation disclosure before expansion on long external request
      const extNotice = extCard.locator('[data-part="approval-truncation-notice"]');
      await expect(extNotice).toBeVisible();
      await expect(extNotice).toContainText('Show full request before deciding');

      const toggleTargets = await page.evaluate(() =>
        [...document.querySelectorAll('[data-part="approval-toggle-full"]')].map(button => ({
          controls: button.getAttribute('aria-controls'),
          describedBy: button.getAttribute('aria-describedby'),
          resolved: ['aria-controls', 'aria-describedby'].every(name => {
            const target = document.getElementById(button.getAttribute(name));
            return !!target && button.closest('[data-approval-id]').contains(target);
          }),
        }))
      );
      assert.equal(toggleTargets.length, 4);
      assert.ok(toggleTargets.every(row => row.resolved), 'Toggle references must stay within their card');
      const targetIds = toggleTargets.flatMap(row => [row.controls, row.describedBy]);
      assert.equal(new Set(targetIds).size, targetIds.length, 'Toggle reference ids must be unique');

      const previewStyle = await extCard.locator('[data-part="approval-details-preview"]').evaluate(pre => ({
        maxHeight: getComputedStyle(pre).maxHeight,
        overflowY: getComputedStyle(pre).overflowY,
      }));
      assert.deepEqual(previewStyle, { maxHeight: 'none', overflowY: 'visible' });

      const previewBlock = extCard.locator('[data-part="approval-preview-request"]');
      await expect(previewBlock).toBeVisible();
      const previewText = await previewBlock.innerText();
      assert.ok(!previewText.includes(TAIL_MARKER), 'Collapsed preview should omit the tail marker');

      if (run.name === 'desktop-light') {
        const shotCollapsed = `${run.name}-collapsed.png`;
        await extCard.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${out}/${shotCollapsed}`, fullPage: false, animations: 'disabled' });
        row.screenshots.push(shotCollapsed);
      }

      // 2. Verify 6-line multiline details (short prompt) is NEVER silently clipped and exposes full controls
      await expect(shortMultilineCard.locator('[data-part="approval-truncation-notice"]')).toBeVisible();
      const shortMultiToggle = shortMultilineCard.locator('[data-part="approval-toggle-full"]');
      await expect(shortMultiToggle).toHaveAttribute('aria-expanded', 'false');
      await shortMultiToggle.click();
      await expect(shortMultiToggle).toHaveAttribute('aria-expanded', 'true');
      const shortMultiFull = shortMultilineCard.locator('[data-part="approval-full-request"]');
      await expect(shortMultiFull).toContainText(SHORT_DETAILS_TAIL_MARKER);
      const shortMultiClipCheck = await page.evaluate(() => {
        const pre = document.querySelector(
          '[data-approval-id="native-short-multiline-details"] [data-part="approval-full-details"]'
        );
        return pre
          ? {
              maxHeight: getComputedStyle(pre).maxHeight,
              scrollHeight: pre.scrollHeight,
              clientHeight: pre.clientHeight,
            }
          : null;
      });
      assert.ok(shortMultiClipCheck, '6-line multiline details full <pre> must exist');
      assert.equal(shortMultiClipCheck.maxHeight, 'none');
      assert.ok(
        shortMultiClipCheck.scrollHeight <= shortMultiClipCheck.clientHeight + 2,
        `Expanded 6-line details must not vertically clip (${shortMultiClipCheck.scrollHeight} > ${shortMultiClipCheck.clientHeight})`
      );

      // 3. Verify upstream unavailable truncation disclosure + expand/collapse + copy
      const upstreamRequest = upstreamCard.locator('[data-part="approval-request"]');
      await expect(upstreamRequest).toHaveAttribute('data-upstream-unavailable', 'true');
      const upstreamNotice = upstreamCard.locator('[data-part="approval-truncation-notice"]');
      await expect(upstreamNotice).toContainText('Truncated by the upstream agent');
      await expect(upstreamNotice).toContainText('original full text is unavailable');
      await expect(upstreamNotice).toContainText('Showing 67 of 940 characters');

      const upstreamToggle = upstreamCard.locator('[data-part="approval-toggle-full"]');
      await expect(upstreamToggle).toHaveAttribute('aria-expanded', 'false');
      await upstreamToggle.click();
      await expect(upstreamToggle).toHaveAttribute('aria-expanded', 'true');
      const upstreamFull = upstreamCard.locator('[data-part="approval-full-request"]');
      await expect(upstreamFull).toContainText(UPSTREAM_REQUEST_TEXT_MARKER);
      await expect(upstreamFull).toContainText('kubectl describe pods --all-namespaces');
      await expect(upstreamFull).toContainText('/etc/kubernetes/audit-policy.yaml:14');

      // The disclosure stays visible when expanded and describes the toggle.
      await expect(upstreamNotice).toContainText('original full text is unavailable');
      await expect(upstreamToggle).toHaveAccessibleDescription(/original full text is unavailable/);
      const upstreamCopyStatus = upstreamCard.locator('[data-part="approval-copy-status"]');
      await expect(upstreamCopyStatus).toBeAttached();
      await expect(upstreamCopyStatus).toHaveText('');

      await upstreamCard.locator('[data-part="approval-copy-request"]').click();
      await expect(upstreamCopyStatus).toHaveText(
        'Copied available request text. Original full text is unavailable.'
      );
      const upstreamCopied = await page.evaluate(() => window.__copiedApprovalTexts.at(-1) || '');
      assert.ok(upstreamCopied.includes(UPSTREAM_REQUEST_TEXT_MARKER), 'Upstream copy must include prompt');
      assert.ok(upstreamCopied.includes('kubectl describe pods --all-namespaces'), 'Upstream copy must include rawInput');
      assert.ok(upstreamCopied.includes('/etc/kubernetes/audit-policy.yaml:14'), 'Upstream copy must include locations');
      assert.ok(upstreamCopied.includes('Read-only cluster diagnostics in prod-west'), 'Upstream copy must include scope');
      assert.equal(actions.filter(a => a.action === 'approval.respond').length, 0);

      // 4. Keyboard expand via focus + Enter on long external request (including JSON rawInput + locations)
      const toggleBtn = extCard.locator('[data-part="approval-toggle-full"]');
      await expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
      await toggleBtn.focus();
      const focusMetrics = await page.evaluate(() => {
        const card = document.querySelector('[data-approval-id="ext-long-1"]');
        const btn = card?.querySelector('[data-part="approval-toggle-full"]');
        const banner = card?.querySelector('[data-part="approval-truncation-notice"]');
        const btnRect = btn?.getBoundingClientRect();
        const cardRect = card?.getBoundingClientRect();
        const btnStyle = btn ? getComputedStyle(btn) : null;
        const bannerStyle = banner ? getComputedStyle(banner) : null;
        return {
          activeTag: document.activeElement?.getAttribute('data-part') || null,
          btnVisibleInCard: !!(
            btnRect &&
            cardRect &&
            btnRect.left >= cardRect.left - 1 &&
            btnRect.right <= cardRect.right + 1 &&
            btnRect.width > 40 &&
            btnRect.height >= 28
          ),
          btnColor: btnStyle?.color || null,
          btnBackground: btnStyle?.backgroundColor || null,
          bannerColor: bannerStyle?.color || null,
          bannerBackground: bannerStyle?.backgroundColor || null,
        };
      });
      assert.equal(focusMetrics.activeTag, 'approval-toggle-full');
      assert.equal(focusMetrics.btnVisibleInCard, true, 'Show full request button must fit inside card without clipping');
      await page.keyboard.press('Enter');

      await expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
      await expect(toggleBtn).toContainText('Hide full request');
      await expect(extNotice).toContainText('full request shown below');
      await expect(extNotice).not.toContainText('Show full request before deciding');

      const fullBlock = extCard.locator('[data-part="approval-full-request"]');
      await expect(fullBlock).toBeVisible();
      await expect(fullBlock).toContainText(TAIL_MARKER);
      await expect(fullBlock).toContainText(DETAILS_TAIL_MARKER);
      await expect(fullBlock).toContainText(RAW_INPUT_MARKER);
      await expect(fullBlock).toContainText('/srv/deploy/release-manifest.yaml:128');

      assert.equal(actions.filter(a => a.action === 'approval.respond').length, 0);

      // 5. Verify selectability and zero horizontal overflow / clipping
      const layoutMetrics = await page.evaluate(() => {
        const card = document.querySelector('[data-approval-id="ext-long-1"]');
        const fullPre = card?.querySelector('[data-part="approval-full-details"]');
        const fullPrompt = card?.querySelector('[data-part="approval-full-prompt"]');
        const preStyle = fullPre ? getComputedStyle(fullPre) : null;
        const promptStyle = fullPrompt ? getComputedStyle(fullPrompt) : null;

        let selectedLength = 0;
        if (fullPrompt && fullPrompt.firstChild) {
          const range = document.createRange();
          range.selectNodeContents(fullPrompt);
          const sel = window.getSelection();
          sel?.removeAllRanges();
          sel?.addRange(range);
          selectedLength = (sel?.toString() || '').length;
          sel?.removeAllRanges();
        }

        return {
          docScrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          cardScrollWidth: card ? Math.ceil(card.scrollWidth) : null,
          cardClientWidth: card ? Math.ceil(card.clientWidth) : null,
          preMaxHeight: preStyle?.maxHeight || null,
          preUserSelect: preStyle?.userSelect || null,
          promptUserSelect: promptStyle?.userSelect || null,
          selectedLength,
        };
      });

      row.metrics = { ...layoutMetrics, ...focusMetrics, shortMultiClipCheck };
      assert.ok(
        layoutMetrics.docScrollWidth <= layoutMetrics.innerWidth + 1,
        `Page should not horizontally overflow (${layoutMetrics.docScrollWidth} > ${layoutMetrics.innerWidth})`
      );
      assert.ok(
        layoutMetrics.cardScrollWidth <= layoutMetrics.cardClientWidth + 1,
        `Approval card should not horizontally overflow (${layoutMetrics.cardScrollWidth} > ${layoutMetrics.cardClientWidth})`
      );
      assert.equal(layoutMetrics.preMaxHeight, 'none', 'Expanded full details <pre> must not clip via max-height');
      assert.equal(layoutMetrics.preUserSelect, 'text');
      assert.equal(layoutMetrics.promptUserSelect, 'text');
      assert.ok(layoutMetrics.selectedLength >= LONG_PROMPT.length - 5, 'Full prompt text must be selectable');

      // 6. Copy full request and assert exact untruncated clipboard content (including rawInput) + zero decision triggers
      const copyBtn = extCard.locator('[data-part="approval-copy-request"]');
      await copyBtn.click();
      const copyStatus = extCard.locator('[data-part="approval-copy-status"]');
      await expect(copyStatus).toContainText('Copied full request.');

      const extCopiedText = await page.evaluate(() => window.__copiedApprovalTexts.at(-1) || '');
      assert.ok(extCopiedText.includes(TAIL_MARKER), 'Copied text must contain full prompt tail');
      assert.ok(extCopiedText.includes(DETAILS_TAIL_MARKER), 'Copied text must contain full details tail');
      assert.ok(extCopiedText.includes(RAW_INPUT_MARKER), 'Copied text must contain rawInput');
      assert.ok(extCopiedText.includes('/srv/deploy/release-manifest.yaml:128'), 'Copied text must contain locations');
      assert.ok(extCopiedText.includes('Shell execution inside /srv/workspace/release-ops'), 'Copied text must contain scope');
      assert.equal(actions.filter(a => a.action === 'approval.respond').length, 0);

      // Expand native long card too before taking expanded screenshot
      const nativeToggle = nativeCard.locator('[data-part="approval-toggle-full"]');
      await nativeToggle.click();
      await expect(nativeCard.locator('[data-part="approval-full-request"]')).toContainText(NATIVE_TAIL_MARKER);
      assert.equal(actions.filter(a => a.action === 'approval.respond').length, 0);

      const shotExpanded = `${run.name}-expanded.png`;
      await extCard.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${out}/${shotExpanded}`, fullPage: false, animations: 'disabled' });
      row.screenshots.push(shotExpanded);

      // 7. Collapse back and confirm zero decision triggers
      await toggleBtn.click();
      await expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
      assert.equal(actions.filter(a => a.action === 'approval.respond').length, 0);

      // 8. Submit explicit decision and confirm approval.respond fires once while copy remains usable
      await extCard.getByRole('button', { name: 'Allow this time', exact: true }).click();
      await expect(extCard).toContainText('Decision sent');
      const responds = actions.filter(a => a.action === 'approval.respond');
      assert.equal(responds.length, 1);
      assert.equal(responds[0].args.id, 'ext-long-1');
      assert.equal(responds[0].args.optionId, 'allow-once');
      assert.equal(responds[0].args.expectedRequestHash, 'hash-ext-long-1');

      const copiedBefore = await page.evaluate(() => window.__copiedApprovalTexts.length);
      await copyBtn.click();
      const copiedAfter = await page.evaluate(() => window.__copiedApprovalTexts.length);
      assert.equal(copiedAfter, copiedBefore + 1);
      assert.equal(actions.filter(a => a.action === 'approval.respond').length, 1);

      row.status = 'PASS';
    } catch (error) {
      row.status = 'FAIL';
      row.error = error.stack || error.message;
    }

    report.cases.push(row);
    await context.close();
  }

  report.finishedAt = new Date().toISOString();
  report.summary = {
    total: report.cases.length,
    passed: report.cases.filter(c => c.status === 'PASS').length,
    failed: report.cases.filter(c => c.status === 'FAIL').length,
    pageErrors: report.pageErrors.length,
    consoleErrors: report.consoleErrors.length,
  };
  await writeFile(`${out}/report.json`, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report.summary));
  assert.equal(report.summary.failed, 0, report.cases.find(c => c.status === 'FAIL')?.error || 'browser check failed');
  assert.deepEqual(report.pageErrors, []);
  assert.deepEqual(report.consoleErrors, []);
} finally {
  await browser?.close();
  await vite?.close();
}
