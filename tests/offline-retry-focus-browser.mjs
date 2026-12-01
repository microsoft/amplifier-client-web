// Run with node tests/offline-retry-focus-browser.mjs. No build or host needed.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {connect} from 'node:net';

const {chromium, expect} = createRequire(import.meta.url)('@playwright/test');
const routes = new Map();
const report = {sources: {}, cases: [], cleanup: {}, offOrigin: [], unexpected: []};
report.sources['tests/offline-retry-focus-browser.mjs'] = createHash('sha256')
  .update(await readFile(new URL(import.meta.url))).digest('hex');
for (const [path, file, type] of [
  ['/offline.html', '../public/offline.html', 'text/html'],
  ['/pwa.js', '../public/pwa.js', 'text/javascript'],
  ['/app-pages.css', '../public/app-pages.css', 'text/css'],
  ['/sw.js', '../src/service-worker.js', 'text/javascript'],
  ['/manifest.webmanifest', '../public/manifest.webmanifest', 'application/manifest+json'],
]) {
  const content = await readFile(new URL(file, import.meta.url));
  report.sources[file.slice(3)] = createHash('sha256').update(content).digest('hex');
  routes.set(path, [type, content]);
}

let scenario;
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://127.0.0.1').pathname;
  const send = (code, type, body) => {
    res.writeHead(code, {'content-type': type, 'cache-control': 'no-store'});
    res.end(body);
  };
  if (req.method !== 'GET') {
    report.unexpected.push(`${req.method} ${path}`);
    return send(405, 'text/plain', '');
  }
  if (path === '/api/health') {
    scenario.probes.push(path);
    return send(200, 'application/json', '{"ok":true,"app":"amplifier-unified"}');
  }
  if (path === '/' || path === '/login') {
    if (req.headers['sec-fetch-mode'] === 'navigate') {
      return send(200, 'text/html', '<title>Warm fixture</title><script src="/pwa.js"></script>');
    }
    scenario.probes.push(path);
    const unavailable = () => send(503, 'text/plain', 'Entry temporarily unavailable');
    if (scenario.holdEntry && !scenario.releaseEntry) scenario.releaseEntry = unavailable;
    else unavailable();
    return;
  }
  if (routes.has(path)) return send(200, ...routes.get(path));
  // Branding is immaterial here, but the real worker needs its cache list to install.
  if (path === '/favicon.ico' || path.startsWith('/branding/')) return send(200, 'image/png', '');
  report.unexpected.push(path);
  send(404, 'text/plain', '');
});

const snapshot = page => page.evaluate(() => {
  const button = document.querySelector('[data-offline-retry]');
  const active = document.activeElement;
  return {
    focus: active === button ? 'Retry' : active.id || active.tagName,
    focusVisible: button.matches(':focus-visible'),
    label: button.textContent,
    disabled: button.matches(':disabled,[aria-disabled="true"]'),
    busy: button.getAttribute('aria-busy'),
    status: document.querySelector('[data-offline-status]').textContent,
  };
});

let browser, origin, failure;
try {
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  origin = `http://127.0.0.1:${port}`;
  browser = await chromium.launch({args: [
    '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    '--disable-background-networking',
  ]});
  report.browser = browser.version();
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    for (const heldEntry of [false, true]) {
      const row = {width, height, kind: heldEntry ? 'warm-online-entry-503' : 'warm-offline-root'};
      report.cases.push(row);
      scenario = {probes: []};
      const entry = heldEntry ? '/login' : '/';
      const context = await browser.newContext({viewport: {width, height}});
      try {
        context.on('request', req => {
          if (new URL(req.url()).origin !== origin) report.offOrigin.push(req.url());
        });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        let offlineRequests = 0, holdOffline = false, releaseOffline;
        if (!heldEntry) {
          await page.route('**/api/health', async route => {
            offlineRequests++;
            if (holdOffline && !releaseOffline) await new Promise(resolve => { releaseOffline = resolve; });
            await route.abort('internetdisconnected');
          });
        }
        // Freeze app timers at the starting point; advance only for the explicit background test.
        await page.clock.install({time: new Date('2025-01-01T00:00Z')});
        await page.clock.pauseAt(new Date('2025-01-01T00:01Z'));
        await page.goto(origin);
        await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
        await context.setOffline(true);
        await page.goto(origin + entry);
        await expect(page.getByRole('heading', {name: 'Let’s get connected'})).toBeVisible();
        const retry = page.locator('[data-offline-retry]');
        const status = page.getByRole('status');
        await expect(status).toContainText('Still waiting');
        if (heldEntry) {
          await context.setOffline(false);
          await expect.poll(() => scenario.probes.slice()).toEqual(['/api/health', entry]);
          await expect(status).toContainText('Still waiting');
          row.backgroundWithoutFocus = await snapshot(page);
          scenario.holdEntry = true;
        } else {
          holdOffline = true;
        }
        // The unmodified production page has only one Tab stop. Add an inert fixture
        // target so pressing Tab has an observable destination inside the document.
        await page.evaluate(() => {
          const button = document.querySelector('[data-offline-retry]');
          const next = document.createElement('button');
          next.id = 'fixture-next';
          next.textContent = 'Next fixture control';
          button.after(next);
          window.retryClicks = [];
          document.addEventListener('click', event => {
            if (event.target === button) window.retryClicks.push({
              trusted: event.isTrusted, detail: event.detail,
              focus: document.activeElement === button ? 'Retry' : document.activeElement.tagName,
              focusVisible: button.matches(':focus-visible'),
              label: button.textContent, busy: button.getAttribute('aria-busy'),
              disabled: button.matches(':disabled,[aria-disabled="true"]'),
              status: document.querySelector('[data-offline-status]').textContent,
            });
          });
        });
        await page.keyboard.press('Tab');
        await expect(retry).toBeFocused();
        await page.keyboard.press('Enter');
        row.immediate = (await page.evaluate(() => window.retryClicks))[0];
        if (heldEntry) {
          await expect.poll(() => !!scenario.releaseEntry).toBe(true);
          row.pending = await snapshot(page);
          row.pendingAccessible = await retry.ariaSnapshot();
          await page.keyboard.press('Enter');
          await page.keyboard.press('Space');
          row.repeatClickCount = await page.evaluate(() => window.retryClicks.length);
          row.afterRepeat = await snapshot(page);
          row.probesBeforeRelease = scenario.probes.slice();
          await page.keyboard.press('Tab');
          await expect(page.locator('#fixture-next')).toBeFocused();
          scenario.releaseEntry();
          await expect(status).toContainText('Still waiting');
          row.afterTabAway = await snapshot(page);
          await page.keyboard.press('Shift+Tab');
          await expect(retry).toBeFocused();
          scenario.holdEntry = false;
          // The scheduled probe while Retry is focused must not displace focus.
          await page.clock.runFor(2000);
          await expect.poll(() => scenario.probes.length).toBe(6);
          await expect(status).toContainText('Still waiting');
          row.afterBackground = await snapshot(page);
        } else {
          await expect.poll(() => !!releaseOffline).toBe(true);
          // Let the renderer process native focus changes while the request is held.
          await page.clock.runFor(34);
          row.pending = await snapshot(page);
          row.offlineRequests = offlineRequests;
          releaseOffline();
          await expect(status).toContainText('Still waiting');
          row.afterFailure = await snapshot(page);
          await page.keyboard.press('Tab');
          row.continued = await snapshot(page);
        }
        row.finalURL = new URL(page.url()).pathname;
        row.probes = scenario.probes.slice();
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
        row.contextClosed = !browser.contexts().includes(context);
      }
    }
  }
  for (const row of report.cases) {
    assert.equal(row.pending.focus, 'Retry', `${row.width} ${row.kind}: native Retry retained focus during checking`);
  }
  for (const row of report.cases) {
    assert.deepEqual(row.immediate, {
      trusted: true, detail: 0, focus: 'Retry', focusVisible: true,
      label: 'Checking…', busy: 'true', disabled: true, status: 'Checking the connection…',
    }, `${row.width} ${row.kind}: native Retry retained focus during checking`);
    const settled = row.afterBackground ?? row.afterFailure;
    assert.equal(settled.focus, 'Retry');
    assert.equal(settled.focusVisible, true);
    assert.equal(settled.label, 'Try again');
    assert.equal(settled.disabled, false);
    assert.equal(settled.busy, 'false');
    if (row.kind === 'warm-online-entry-503') {
      assert.match(row.pendingAccessible, /button "Checking…" \[disabled\]/);
      assert.equal(row.repeatClickCount, 3, 'both repeated native keys reached the guarded button');
      assert.deepEqual(row.afterRepeat, row.pending);
      assert.deepEqual(row.probesBeforeRelease, ['/api/health', '/login', '/api/health', '/login']);
      assert.equal(row.backgroundWithoutFocus.focus, 'BODY');
      assert.equal(row.afterTabAway.focus, 'fixture-next');
      assert.equal(row.finalURL, '/login');
    } else {
      assert.ok(row.offlineRequests >= 2, 'initial and manual offline requests were attempted');
      assert.equal(row.continued.focus, 'fixture-next');
      assert.equal(row.finalURL, '/');
      assert.deepEqual(row.probes, []);
    }
  }
  assert.deepEqual(report.offOrigin, []);
  assert.deepEqual(report.unexpected, []);
} catch (error) {
  failure = error;
  report.failure = String(error.stack || error);
} finally {
  await browser?.close();
  report.cleanup.browserDisconnected = browser ? !browser.isConnected() : null;
  if (origin) {
    const {port} = new URL(origin);
    const closed = new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    server.closeAllConnections();
    await closed;
    report.cleanup.listener = await new Promise(resolve => {
      const socket = connect({host: '127.0.0.1', port: Number(port)});
      socket.once('error', error => resolve(error.code));
      socket.once('connect', () => { socket.destroy(); resolve('still listening'); });
    });
  }
  if (process.env.OFFLINE_RETRY_REPORT) {
    await writeFile(process.env.OFFLINE_RETRY_REPORT, JSON.stringify(report, null, 2) + '\n', {flag: 'wx'});
  }
  console.log(JSON.stringify(report));
}
if (failure) throw failure;
assert.equal(report.cleanup.listener, 'ECONNREFUSED');
assert.equal(report.cleanup.browserDisconnected, true);