/*
 * smoke.mjs - end-to-end smoke test for the extension using puppeteer-core +
 * the installed Chrome. Local only (requires a real browser binary).
 *
 *   node scripts/smoke.mjs
 *
 * 1. Serves a mock ChatGPT page on http://localhost:8917
 * 2. Launches headless Chrome with the unpacked extension
 * 3. Asserts the background service worker registered
 * 4. Opens the mock page, then the extension popup
 * 5. Clicks "Scan conversation" and asserts turns appear
 * 6. Takes a screenshot of the popup for visual confirmation
 */
import puppeteer from 'puppeteer-core';
import { createServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));
const EXT_PATH = resolve(__dirname, '..');
const PORT = 8917;
// The mock page masquerades as chatgpt.com (via --host-resolver-rules + a
// self-signed TLS cert) so the extension's hostname-based platform detection
// runs for real. chatgpt.com is HSTS-preloaded, hence HTTPS is required.
const MOCK_URL = `https://chatgpt.com:${PORT}/`;
const CERT = { key: '/tmp/smoke-key.pem', cert: '/tmp/smoke-cert.pem' };

const MOCK_HTML = `<!DOCTYPE html>
<html><head><title>Q3 growth strategy - ChatGPT</title></head><body>
<main>
  <div data-message-author-role="user">
    <div class="markdown"><p>Write a Python snippet</p></div>
  </div>
  <div data-message-author-role="assistant">
    <div class="markdown">
      <p>Sure! Here is one:</p>
      <pre><code class="language-python">print("hello")</code></pre>
      <p>And a table:</p>
      <table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>
      <ul><li>item one</li><li>item two</li></ul>
    </div>
  </div>
</main>
</body></html>`;

// Branded Google Chrome ignores --load-extension, so prefer Chromium.
const CHROME =
  process.env.SMOKE_BROWSER ||
  (await (async () => {
    for (const cand of [
      '/tmp/chromium-153/mac_arm-1680185/chrome-mac/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Chromium.app/Contents/MacOS/Chromium'
    ]) {
      try {
        const { accessSync, constants } = await import('node:fs');
        accessSync(cand, constants.X_OK);
        return cand;
      } catch {}
    }
    return '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  })());
console.log(`browser: ${CHROME}`);

/* Chrome derives an unpacked extension's ID as the first 16 bytes of the
 * SHA-256 of its absolute path, nibbles mapped onto [a-p]. */
function extensionIdFromPath(absPath) {
  const hex = crypto.createHash('sha256').update(absPath).digest('hex').slice(0, 32);
  let id = '';
  for (const c of hex) id += String.fromCharCode(97 + parseInt(c, 16));
  return id;
}

function serve() {
  return new Promise((resolve) => {
    const server = createHttpsServer(
      { key: readFileSync(CERT.key), cert: readFileSync(CERT.cert) },
      (req, res) => {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(MOCK_HTML);
      }
    );
    server.listen(PORT, () => resolve(server));
  });
}

let failures = 0;
function assert(cond, label) {
  if (cond) console.log(`  ok  ${label}`);
  else { failures++; console.error(`  FAIL ${label}`); }
}

const server = await serve();
console.log(`serving mock page at ${MOCK_URL}`);

/* Chromium headless on macOS 26 is crashy; a random disconnect kills the whole
 * session. Relaunch and rerun the flow so a single crash doesn't fail the run. */
for (let run = 1; run <= 3; run++) {
  const outcome = await runOnce(run);
  if (outcome === 'retry') continue;
  process.exit(outcome === 'pass' ? 0 : 1);
}
console.error('SMOKE TEST: browser unstable across 3 attempts');
process.exit(1);

async function runOnce(run) {
  console.log(`\n=== attempt ${run}/3 ===`);
  failures = 0;
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    protocolTimeout: 15000,
    args: [
      `--disable-extensions-except=${EXT_PATH}`,
      `--load-extension=${EXT_PATH}`,
      '--no-first-run',
      '--disable-default-apps',
      '--disable-gpu',
      '--no-sandbox',
      '--ignore-certificate-errors',
      '--host-resolver-rules=MAP chatgpt.com 127.0.0.1',
      `--user-data-dir=${resolve(__dirname, '../.chrome-smoke-profile')}`
    ]
  });

  let disconnected = false;

  try {
    const extId = extensionIdFromPath(EXT_PATH);
    console.log(`computed extension id: ${extId}`);
    const extOrigin = `chrome-extension://${extId}`;

    console.log('opening mock chat page...');
    browser.on('disconnected', () => { disconnected = true; });
    const tab = await browser.newPage();
    tab.on('pageerror', (e) => console.error('  pageerror:', e.message));
    tab.on('close', () => console.error('  !! mock tab closed unexpectedly'));
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
      await tab.goto(MOCK_URL, { waitUntil: 'domcontentloaded' });
      break;
    } catch (err) {
      if (attempt === 3) throw err;
      console.log(`  retry mock page (${attempt})`);
      await new Promise((r) => setTimeout(r, 1000));
    }
  }

  // The extension registers asynchronously after launch; content scripts only
  // inject on page loads. Reload until the isolated content-script world shows.
  // NOTE: the CDP listener must be attached BEFORE the navigation so it catches
  // the execution contexts created during document load.
  const cdpWatch = await tab.createCDPSession();
  await cdpWatch.send('Runtime.enable');
  let contentScriptSeen = false;
  const onCtx = (e) => {
    if (e.context.auxData && e.context.auxData.type === 'isolated') contentScriptSeen = true;
  };
  cdpWatch.on('Runtime.executionContextCreated', onCtx);

  let injected = false;
  for (let i = 0; i < 6; i++) {
    await tab.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
    await new Promise((r) => setTimeout(r, 600));
    if (contentScriptSeen) { injected = true; break; }
    console.log(`  waiting for content script injection (attempt ${i + 1})...`);
  }
  assert(injected, 'content script injected on mock page');
  await tab.bringToFront();

  console.log('opening extension popup (via CDP Target.createTarget)...');
  const cdp = await browser.target().createCDPSession();
  await cdp.send('Target.createTarget', { url: `${extOrigin}/popup/popup.html` });
  await new Promise((r) => setTimeout(r, 400));
  const popupTarget = browser.targets().find((t) => t.url() === `${extOrigin}/popup/popup.html`);
  assert(!!popupTarget, `popup target created (id ${extId})`);
  // The new popup tab becomes active, so the popup would ping itself. Activate
  // the mock tab and reload the popup so it re-queries the active tab.
  const mockTarget = browser.targets().find((t) => t.type() === 'page' && t.url().startsWith(MOCK_URL));
  await cdp.send('Target.activateTarget', { targetId: mockTarget._targetId });
  const popup = await popupTarget.page();
  popup.on('pageerror', (e) => console.error('  popup pageerror:', e.message));
  await popup.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});

  // Give the extension page time to load and render.
  let loaded = false;
  try {
    await popup.waitForSelector('#platform-label', { timeout: 12000 });
    loaded = true;
  } catch {
    const body = await popup.evaluate(() => document.body && document.body.innerText.slice(0, 300)).catch(() => '(unreadable)');
    console.error(`  popup did not render platform label. url=${popup.url()} body="${body}"`);
  }
  assert(loaded, 'popup page rendered');

  console.log('checking background service worker...');
  const swReg = await popup
    .evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      return reg ? { scope: reg.scope, active: !!reg.active } : null;
    })
    .catch(() => null);
  assert(!!swReg && swReg.active, `service worker registered and active (scope: ${swReg && swReg.scope})`);

  const dlProbe = await popup
    .evaluate(async () => {
      const conv = {
        platform: { id: 'probe', name: 'Probe' },
        title: 'probe',
        url: 'x',
        exportedAt: 'y',
        turns: [{ role: 'user', blocks: [{ type: 'p', text: 'hello' }] }]
      };
      const single = await chrome.runtime.sendMessage({
        type: 'AISCROLL_DOWNLOAD_SINGLE',
        item: { name: 'probe', format: 'txt', conversation: conv }
      });
      const batch = await chrome.runtime.sendMessage({
        type: 'AISCROLL_DOWNLOAD_BATCH',
        items: [{ name: 'probe-1', format: 'txt', conversation: conv }],
        folder: 'probe'
      });
      return { single, batch };
    })
    .catch((e) => ({ error: String(e && e.message || e) }));
  assert(!!dlProbe && dlProbe.single && dlProbe.single.ok, `SW download (single) ok: ${JSON.stringify(dlProbe.single)}`);
  assert(!!dlProbe && dlProbe.batch && dlProbe.batch.ok && dlProbe.batch.count === 1, `SW download (zip batch) ok: ${JSON.stringify(dlProbe.batch)}`);

  const platform = await popup.$eval('#platform-label', (el) => el.textContent).catch(() => 'n/a');
  assert(platform === 'ChatGPT', `popup detected platform: "${platform}"`);

  const scanBtn = await popup.$('#btn-scan').catch(() => null);
  assert(!!scanBtn, 'scan button present');

  // Instrument what happens to the mock tab around the scan click.
  const diagCdp = await tab.createCDPSession().catch(() => null);
  if (diagCdp) {
    await diagCdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }).catch(() => {});
    diagCdp.on('Target.targetDestroyed', (e) => console.error(`  !! [diag] mock target destroyed: ${e.targetId}`));
    diagCdp.on('Page.frameNavigated', (e) => console.error(`  [diag] frame navigated: ${e.frame.url.slice(0, 60)}`));
    diagCdp.on('Target.targetCrashed', (e) => console.error(`  !! [diag] target CRASHED: ${e.targetId} status=${e.status} errorCode=${e.errorCode}`));
  }
  const mockCdp = await tab.createCDPSession().catch(() => null);
  if (mockCdp) {
    mockCdp.on('Page.frameNavigated', (e) => console.error(`  [diag] mock frame navigated: ${e.frame.url.slice(0, 60)}`));
  }

  const clickStarted = Date.now();
  try {
    await popup.evaluate(() => document.getElementById('btn-scan').click(), { timeout: 10000 });
    console.log(`  scan dispatched in ${Date.now() - clickStarted}ms`);
  } catch (err) {
    console.error(`  scan dispatch failed after ${Date.now() - clickStarted}ms:`, err.message);
    throw err;
  }

  let convShown = false;
  for (let i = 0; i < 8; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const state = await popup
      .evaluate(() => ({
        status: document.getElementById('status')?.textContent,
        convHidden: document.getElementById('conversation')?.hidden,
        turns: document.querySelectorAll('#turn-list .turn').length
      }))
      .catch(() => ({ status: '(popup unreachable)' }));
    console.log(`  [scan] t+${i + 1}s status="${state.status}" convHidden=${state.convHidden} turns=${state.turns}`);
    if (state.convHidden === false && state.turns > 0) { convShown = true; break; }
  }
  if (!convShown) throw new Error('scan never rendered the conversation');
  await popup.waitForSelector('#conversation:not([hidden])', { timeout: 2000 });

  const filename = await popup.$eval('#filename', (el) => el.value).catch(() => '');
  assert(filename === 'Q3 growth strategy', `filename auto-filled: "${filename}"`);

  const turns = await popup.$$eval('#turn-list .turn', (els) => els.length).catch(() => 0);
  assert(turns === 2, `turn list has ${turns} entries (expect 2)`);

  const downloadEnabled = await popup.$eval('#btn-download', (el) => !el.disabled).catch(() => false);
  assert(downloadEnabled, 'download button enabled after scan');

  const dir = resolve(__dirname, '../.smoke-artifacts');
  mkdirSync(dir, { recursive: true });
  await popup.setViewport({ width: 420, height: 620 });
  const shot = resolve(dir, 'popup-smoke.png');
  await popup.screenshot({ path: shot });
  console.log(`  screenshot saved: ${shot}`);

  console.log(failures === 0 ? '\nSMOKE TEST PASSED' : `\nSMOKE TEST FAILED (${failures} assertion(s))`);
  await browser.close().catch(() => {});
  return failures === 0 ? 'pass' : 'fail';
  } catch (err) {
    console.error('SMOKE TEST ERROR:', err && err.message || err);
    await browser.close().catch(() => {});
    return disconnected ? 'retry' : 'fail';
  }
}
