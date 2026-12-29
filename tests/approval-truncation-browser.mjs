import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {chromium, expect} from '@playwright/test';

const viewports = [
  {name: 'wide', width: 1280, height: 900},
  {name: 'narrow', width: 375, height: 812},
];

let vite, browser;
try {
  vite = await createServer({
    configFile: false,
    root: fileURLToPath(new URL('../', import.meta.url)),
    resolve: {preserveSymlinks: true},
    server: {host: '127.0.0.1', port: 0, hmr: false},
    optimizeDeps: {entries: ['tests/fixtures/approval-truncation.jsx']},
  });
  await vite.listen();
  const baseUrl = `http://127.0.0.1:${vite.httpServer.address().port}/tests/fixtures/approval-truncation.html`;
  const launchOptions = {
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  };
  if (existsSync('/usr/bin/chromium')) launchOptions.executablePath = '/usr/bin/chromium';
  browser = await chromium.launch(launchOptions);

  for (const viewport of viewports) {
    const context = await browser.newContext({viewport: {width: viewport.width, height: viewport.height}, reducedMotion: 'reduce'});
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(baseUrl, {waitUntil: 'networkidle'});

    const card = page.locator('[data-approval-id="external:multiline-1"]');
    await expect(card).toBeVisible();
    await expect(card.locator('[data-part="approval-truncation-badge"]')).toHaveText('Preview truncated');

    const toggle = card.locator('[data-part="approval-expand-toggle"]');
    await expect(toggle).toHaveText('Show full request');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(card).not.toContainText('step 20 verifying checksum');

    // Verify expand toggle sits above the Approve / Deny action row and no horizontal overflow occurs collapsed.
    const collapsedMetrics = await page.evaluate(() => {
      const cardEl = document.querySelector('[data-approval-id="external:multiline-1"]');
      const toggleRect = cardEl.querySelector('[data-part="approval-expand-toggle"]').getBoundingClientRect();
      const actionsRect = cardEl.querySelector('.a-interaction-actions').getBoundingClientRect();
      const allowRect = cardEl.querySelector('[data-action="approval.respond"]').getBoundingClientRect();
      return {
        docOverflow: document.documentElement.scrollWidth - window.innerWidth,
        cardOverflow: cardEl.scrollWidth - cardEl.clientWidth,
        toggleAboveActions: toggleRect.bottom <= actionsRect.top + 2,
        allowInsideViewport: allowRect.left >= 0 && allowRect.right <= window.innerWidth + 1,
      };
    });
    assert.ok(collapsedMetrics.docOverflow <= 1, `${viewport.name} collapsed docOverflow=${collapsedMetrics.docOverflow}`);
    assert.ok(collapsedMetrics.cardOverflow <= 1, `${viewport.name} collapsed cardOverflow=${collapsedMetrics.cardOverflow}`);
    assert.ok(collapsedMetrics.toggleAboveActions, `${viewport.name} Show full request must sit above Allow/Deny`);
    assert.ok(collapsedMetrics.allowInsideViewport, `${viewport.name} Allow button clipped horizontally`);

    // Expand full request.
    await toggle.click();
    await expect(toggle).toHaveText('Show less');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(card).toContainText('step 20 verifying checksum and staging target-20');
    await expect(card).toContainText('canary.yaml:42');

    // Check expanded styles, selectability, and zero horizontal overflow on wide & narrow layouts.
    const expandedMetrics = await page.evaluate(() => {
      const cardEl = document.querySelector('[data-approval-id="external:multiline-1"]');
      const preEl = cardEl.querySelector('[data-part="approval-details"]');
      const preStyle = getComputedStyle(preEl);
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(preEl);
      selection.removeAllRanges();
      selection.addRange(range);
      const selected = selection.toString();
      selection.removeAllRanges();
      const buttons = [...cardEl.querySelectorAll('[data-action="approval.respond"]')].map(btn => {
        const rect = btn.getBoundingClientRect();
        return {label: btn.textContent.trim(), width: rect.width, height: rect.height, left: rect.left, right: rect.right};
      });
      return {
        docOverflow: document.documentElement.scrollWidth - window.innerWidth,
        cardOverflow: cardEl.scrollWidth - cardEl.clientWidth,
        maxHeight: preStyle.maxHeight,
        overflowY: preStyle.overflowY,
        whiteSpace: preStyle.whiteSpace,
        userSelect: preStyle.userSelect,
        selectedHasFirst: selected.includes('set -euo pipefail'),
        selectedHasLast: selected.includes('step 20 verifying checksum and staging target-20'),
        buttons,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
      };
    });
    assert.ok(expandedMetrics.docOverflow <= 1, `${viewport.name} expanded docOverflow=${expandedMetrics.docOverflow}`);
    assert.ok(expandedMetrics.cardOverflow <= 1, `${viewport.name} expanded cardOverflow=${expandedMetrics.cardOverflow}`);
    const expandedMaxHeightPx = Number.parseFloat(expandedMetrics.maxHeight);
    assert.ok(
      Number.isFinite(expandedMaxHeightPx) && expandedMaxHeightPx > 300 && expandedMaxHeightPx <= Math.ceil(expandedMetrics.viewportHeight * 0.65),
      `${viewport.name} expanded <pre> must have generous scrollable 60vh maxHeight (got ${expandedMetrics.maxHeight})`,
    );
    assert.equal(expandedMetrics.overflowY, 'auto');
    assert.equal(expandedMetrics.whiteSpace, 'pre-wrap');
    assert.equal(expandedMetrics.userSelect, 'text');
    assert.ok(expandedMetrics.selectedHasFirst && expandedMetrics.selectedHasLast, `${viewport.name} full multiline text must be selectable`);
    for (const btn of expandedMetrics.buttons) {
      assert.ok(btn.width > 0 && btn.height > 0, `${viewport.name} button ${btn.label} must be visible`);
      assert.ok(btn.left >= 0 && btn.right <= expandedMetrics.viewportWidth + 1, `${viewport.name} button ${btn.label} clipped`);
    }

    // Copy full request and confirm it includes full command + scope + locations.
    await card.locator('[data-part="approval-copy"]').click();
    const copied = await page.evaluate(() => window.__approvalEvidence.getCopied());
    assert.match(copied, /step 20 verifying checksum and staging target-20/);
    assert.match(copied, /canary\.yaml:42/);
    assert.match(copied, /Permission scope: Shell execution inside \/srv\/workspace\/deploy/);

    // Verify upstream-truncated card explicitly states original text is unavailable.
    const upstreamCard = page.locator('[data-approval-id="external:upstream-truncated-2"]');
    await expect(upstreamCard.locator('[data-part="approval-unavailable-badge"]')).toContainText('Original text unavailable');
    await expect(upstreamCard.locator('[data-part="approval-upstream-truncation"]')).toContainText('already-truncated request without full details');

    // Verify long-title-only card shows truncation controls and reveals full untruncated title on expand.
    const longTitleCard = page.locator('[data-approval-id="external:long-title-3"]');
    await expect(longTitleCard.locator('[data-part="approval-truncation-badge"]')).toHaveText('Preview truncated');
    await expect(longTitleCard).not.toContainText('ap-southeast-1 failover-tail');
    await longTitleCard.locator('[data-part="approval-expand-toggle"]').click();
    await expect(longTitleCard.locator('[data-part="approval-full-title"]')).toContainText('ap-southeast-1 failover-tail');

    // Verify host-truncated + preview-clipped card uses honest "Show available text" wording.
    const hostTruncatedCard = page.locator('[data-approval-id="external:host-truncated-long-4"]');
    const hostToggle = hostTruncatedCard.locator('[data-part="approval-expand-toggle"]');
    await expect(hostToggle).toHaveText('Show available text');
    await hostToggle.click();
    await expect(hostTruncatedCard.locator('.a-approval-truncation-meta')).toContainText('Available request text');

    // Approve button still works cleanly after expanding/copying.
    await card.getByRole('button', {name: 'Allow once', exact: true}).click();
    const decisions = await page.evaluate(() => window.__approvalEvidence.decisions);
    assert.equal(decisions.length, 1);
    assert.equal(decisions[0].action, 'approval.respond');
    assert.equal(decisions[0].args.optionId, 'allow-once');
    assert.equal(decisions[0].args.expectedRequestHash, 'hash-multiline-01');
    assert.deepEqual(errors, [], `${viewport.name} page errors: ${errors.join('; ')}`);

    await context.close();
  }
  console.log('PASS: approval-truncation-browser verified on wide (1280x900) and narrow (375x812) viewports.');
} finally {
  if (browser) await browser.close();
  if (vite) await vite.close();
}
