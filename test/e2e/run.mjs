// End-to-end test: loads the built Chrome extension into headless Chromium and
// exercises the popup, autofill, QR scanning, encryption and backups.
// Usage: npm run build && npm run e2e   (screenshots land in test/e2e/out/)
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { generateCode } from '../../src/lib/otp.js';
import { parseOtpauthUri } from '../../src/lib/account.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const extDir = path.join(root, 'dist/chrome');
const out = path.join(here, 'out');
fs.mkdirSync(out, { recursive: true });
if (!fs.existsSync(path.join(extDir, 'manifest.json'))) {
  console.error('Run `npm run build` first.');
  process.exit(1);
}

// Test-only secrets (public RFC/test values, not real accounts).
const URIS = {
  github: 'otpauth://totp/GitHub:octo-test?secret=JBSWY3DPEHPK3PXP&issuer=GitHub',
  google: 'otpauth://totp/Google:test.user%40example.com?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=Google',
  acme: 'otpauth://totp/Acme%20Corp:dev?secret=KRSXG5CTMVRXEZLUKN2XAZLSKNSWG4TFOQ&issuer=Acme%20Corp&digits=8&algorithm=SHA256',
  steam: 'otpauth://totp/Steam:gamer?secret=ONSWG4TFOQYTEMZUGU3DOOBZ&issuer=Steam&encoder=steam',
  newsite: 'otpauth://totp/Newsite:me?secret=MFRGGZDFMZTWQ2LKNNWG23TPOBYXE43U&issuer=Newsite',
};

// --- tiny static server --------------------------------------------------------
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const file = url.pathname === '/qrcode.js' ? path.join(root, 'src/vendor/qrcode.js') : path.join(here, 'site', path.basename(url.pathname));
  if (!fs.existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': file.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const site = (host, file, q = '') => `http://${host}:${port}/${file}${q}`;

const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'glint-e2e-'));
const ctx = await chromium.launchPersistentContext(userData, {
  channel: 'chromium',
  headless: true,
  viewport: { width: 1100, height: 760 },
  reducedMotion: 'reduce',
  args: [
    `--disable-extensions-except=${extDir}`,
    `--load-extension=${extDir}`,
    // Pretend these real-looking hosts live on our local server.
    '--host-resolver-rules=MAP github.com 127.0.0.1, MAP *.github.com 127.0.0.1, MAP github.co 127.0.0.1, MAP newsite.io 127.0.0.1',
  ],
});

let passed = 0;
let failed = 0;
async function step(name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    passed++;
    console.log(`  ✔ ${name} (${Date.now() - t0} ms)`);
  } catch (e) {
    failed++;
    console.log(`  ✘ ${name}\n      ${String(e?.stack || e).split('\n').slice(0, 4).join('\n      ')}`);
  }
}

async function expectedCodes(uri) {
  const a = parseOtpauthUri(uri);
  const now = Date.now();
  return [await generateCode(a, now), await generateCode(a, now - a.period * 1000), await generateCode(a, now + 1500)];
}

let sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'));
const extId = new URL(sw.url()).host;
const popupUrl = `chrome-extension://${extId}/popup/popup.html`;
console.log('extension id:', extId);

const popup = await ctx.newPage();
await popup.setViewportSize({ width: 380, height: 580 });
const shot = (name, page = popup) => page.screenshot({ path: path.join(out, name + '.png') });
const storage = (fn, arg) => popup.evaluate(fn, arg);

try {
  await step('popup opens with empty state', async () => {
    await popup.goto(popupUrl);
    await popup.waitForSelector('.empty h2');
    await shot('01-empty-dark');
  });

  await step('light theme renders', async () => {
    await storage(() => chrome.storage.local.set({ settings: { theme: 'light' } }));
    await popup.reload();
    await popup.waitForSelector('.empty h2');
    assert.equal(await popup.getAttribute('html', 'data-theme'), 'light');
    await shot('02-empty-light');
    await storage(() => chrome.storage.local.set({ settings: { theme: 'dark' } }));
  });

  await step('import otpauth links via text', async () => {
    await popup.reload();
    await popup.click('[data-mode="manual"]');
    await popup.click('.seg button[data-value="text"]');
    await popup.fill('#import-text', [URIS.github, URIS.google, URIS.acme, URIS.steam].join('\n'));
    await popup.click('[data-act="import-text"]');
    await popup.waitForSelector('.review-item');
    assert.equal(await popup.locator('.review-item').count(), 4);
    await shot('03-review');
    await popup.click('[data-act="confirm-add"]');
    await popup.waitForSelector('.card');
    assert.equal(await popup.locator('.card').count(), 4);
    await popup.waitForTimeout(300);
    await shot('04-list');
  });

  await step('displayed codes match RFC 6238 computation', async () => {
    for (const [key, uri] of Object.entries({ github: URIS.github, acme: URIS.acme, steam: URIS.steam })) {
      const id = await popup.evaluate((issuer) => [...document.querySelectorAll('.card')].find((c) => c.querySelector('.issuer').textContent.startsWith(issuer)).dataset.id, parseOtpauthUri(uri).issuer);
      const shown = (await popup.textContent(`[data-code="${id}"]`)).replace(/\s/g, '');
      const exp = await expectedCodes(uri);
      assert.ok(exp.includes(shown), `${key}: shown ${shown}, expected one of ${exp}`);
    }
  });

  await step('duplicate import is skipped', async () => {
    await popup.click('[data-act="add"][data-plus]');
    await popup.click('.seg button[data-value="text"]');
    await popup.fill('#import-text', URIS.github);
    await popup.click('[data-act="import-text"]');
    await popup.click('[data-act="confirm-add"]');
    await popup.waitForSelector('.card');
    assert.equal(await popup.locator('.card').count(), 4);
  });

  await step('search filters the list', async () => {
    await popup.fill('#search', 'acme');
    await popup.waitForTimeout(100);
    assert.equal(await popup.locator('.card').count(), 1);
    await popup.fill('#search', '');
  });

  await step('manual add with invalid secret shows an error', async () => {
    await popup.click('[data-act="add"][data-plus]');
    await popup.click('.seg button[data-value="manual"]');
    await popup.fill('[name=issuer]', 'Broken');
    await popup.fill('[name=secret]', 'not a secret 0189!');
    await popup.click('#manual-form button[type=submit]');
    await popup.waitForSelector('#manual-error:not([hidden])');
    await shot('05-manual-error');
    await popup.keyboard.press('Escape');
  });

  // ---------------------------------------------------------------- autofill
  const page = await ctx.newPage();

  await step('suggest mode: inline button appears on a 2FA field of a known site', async () => {
    await page.goto(site('github.com', 'otp.html'));
    await page.waitForSelector('glint-chip', { state: 'attached', timeout: 5000 });
    await page.waitForTimeout(300);
    await shot('06-inline-chip', page);
  });

  await step('clicking the inline button and the account fills the right code', async () => {
    const box = await page.evaluate(() => {
      const h = document.querySelector('glint-chip');
      return { x: parseFloat(h.style.left), y: parseFloat(h.style.top) };
    });
    await page.mouse.click(box.x + 10, box.y + 10);
    await page.waitForTimeout(250);
    await shot('07-inline-menu', page);
    // Menu item sits right under the button inside a closed shadow root: use keyboard.
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('#otp').value.length === 6, null, { timeout: 4000 });
    const val = await page.inputValue('#otp');
    assert.ok((await expectedCodes(URIS.github)).includes(val), `filled ${val}`);
  });

  await step('no button on a normal sign-in form', async () => {
    const p2 = await ctx.newPage();
    await p2.goto(site('github.com', 'login.html'));
    await p2.waitForTimeout(1200);
    assert.equal(await p2.locator('glint-chip').count(), 0);
    await p2.close();
  });

  await step('auto mode fills a trusted site without a click', async () => {
    await storage(() => chrome.storage.local.get('settings').then(({ settings }) => chrome.storage.local.set({ settings: { ...settings, autofill: 'auto' } })));
    await page.goto(site('github.com', 'otp.html'));
    await page.waitForFunction(() => document.querySelector('#otp').value.length === 6, null, { timeout: 5000 });
    assert.ok((await expectedCodes(URIS.github)).includes(await page.inputValue('#otp')));
    await shot('08-auto-filled', page);
  });

  await step('popup puts the current site first and offers fill', async () => {
    await page.goto(site('github.com', 'otp.html'));
    await storage(async (u) => {
      const tab = (await chrome.tabs.query({})).find((t) => t.url?.startsWith(u));
      await chrome.tabs.update(tab.id, { active: true });
    }, site('github.com', 'otp.html'));
    await popup.reload();
    await popup.waitForSelector('.section.site .card');
    assert.match(await popup.textContent('.section.site .issuer'), /GitHub/);
    await popup.hover('.section:not(.site) .card');
    await popup.waitForTimeout(250);
    await shot('08b-site-section');
    await popup.bringToFront();
  });

  await step('auto mode never fills a look-alike domain (github.co)', async () => {
    await page.goto(site('github.co', 'otp.html'));
    await page.waitForTimeout(1500);
    assert.equal(await page.inputValue('#otp'), '');
  });

  await step('content script cannot get codes for another site', async () => {
    await page.goto(site('newsite.io', 'otp.html'));
    const ids = await storage(() => chrome.storage.local.get('vault').then(({ vault }) => vault.accounts.map((a) => a.id)));
    // Simulate a hostile page context asking the worker directly via the content script channel.
    const res = await page.evaluate(async (id) => {
      return new Promise((r) => {
        try {
          chrome.runtime.sendMessage({ type: 'otp:code', id }, r);
        } catch (e) {
          r({ blocked: String(e.message) });
        }
      });
    }, ids[0]).catch((e) => ({ blocked: String(e) }));
    assert.ok(!res?.code, 'page obtained a code: ' + JSON.stringify(res));
  });

  await step('split 6-box inputs are filled by the popup/background fill path', async () => {
    await page.goto(site('github.com', 'split.html'));
    await page.waitForTimeout(800);
    const tabId = await storage((u) => chrome.tabs.query({}).then((tabs) => tabs.find((t) => t.url?.startsWith(u)).id), site('github.com', 'split.html'));
    const id = await storage(() => chrome.storage.local.get('vault').then(({ vault }) => vault.accounts.find((a) => a.issuer === 'GitHub').id));
    const res = await storage(({ id, tabId }) => chrome.runtime.sendMessage({ type: 'popup:fill', id, tabId }), { id, tabId });
    assert.equal(res.filled, true, JSON.stringify(res));
    const joined = await page.evaluate(() => [...document.querySelectorAll('#boxes input')].map((x) => x.value).join(''));
    assert.ok((await expectedCodes(URIS.github)).includes(joined), `split got ${joined}`);
    await shot('09-split-filled', page);
  });

  // ---------------------------------------------------------------- QR scanning
  await step('scan QR from a screenshot of the visible tab', async () => {
    await page.goto(site('newsite.io', 'setup.html', '?uri=' + encodeURIComponent(URIS.newsite)));
    await page.waitForSelector('#qr svg');
    await page.bringToFront();
    const found = await storage(async () => {
      const [tab] = await chrome.tabs.query({ url: '*://newsite.io/*' });
      const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
      const { scanImage } = await import('./qrscan.js');
      return scanImage(dataUrl);
    });
    assert.deepEqual(found, [URIS.newsite]);
    await shot('10-setup-page', page);
  });

  await step('add account from an image file', async () => {
    const png = path.join(out, 'qr-input.png');
    await page.locator('#qr svg').screenshot({ path: png });
    await popup.bringToFront();
    await popup.goto(popupUrl);
    await popup.click('[data-act="add"][data-plus]');
    await popup.click('.seg button[data-value="image"]');
    await shot('11-add-image');
    await popup.setInputFiles('#file', png);
    await popup.waitForSelector('.review-item');
    assert.match(await popup.textContent('.review-item .issuer'), /Newsite/);
    await popup.click('[data-act="confirm-add"]');
    await popup.waitForSelector('.card');
    assert.equal(await popup.locator('.card').count(), 5);
  });

  // ---------------------------------------------------------------- edit
  await step('edit: rename, add website, pin', async () => {
    const id = await storage(() => chrome.storage.local.get('vault').then(({ vault }) => vault.accounts.find((a) => a.issuer === 'Acme Corp').id));
    await popup.hover(`.card[data-id="${id}"]`);
    await popup.click(`.card[data-id="${id}"] [data-act="edit"]`);
    await popup.waitForSelector('#edit-form');
    await popup.fill('#edit-form [name=label]', 'dev-team');
    await popup.fill('#domain-input', 'https://acme.example/login');
    await popup.press('#domain-input', 'Enter');
    await popup.check('#edit-form [name=pinned]');
    await shot('12-edit');
    await popup.click('#edit-form button[type=submit]');
    await popup.waitForSelector('.section-title');
    const acc = await storage((id) => chrome.storage.local.get('vault').then(({ vault }) => vault.accounts.find((a) => a.id === id)), id);
    assert.equal(acc.label, 'dev-team');
    assert.ok(acc.pinned);
    assert.deepEqual(acc.domains, ['acme.example']);
    await shot('13-list-pinned');
  });

  // ---------------------------------------------------------------- export / import
  let backupText;
  await step('encrypted backup export', async () => {
    await popup.click('[data-act="go"][data-view="settings"]');
    await shot('14-settings');
    await popup.click('[data-act="go"][data-view="backup"]');
    await shot('15-backup');
    await popup.click('[data-fmt="glint-enc"]');
    await popup.fill('#export-pass [name=p1]', 'backup-pass-123');
    await popup.fill('#export-pass [name=p2]', 'backup-pass-123');
    const [dl] = await Promise.all([popup.waitForEvent('download'), popup.click('#export-pass button[type=submit]')]);
    backupText = fs.readFileSync(await dl.path(), 'utf8');
    const json = JSON.parse(backupText);
    assert.equal(json.encrypted, true);
    assert.ok(!backupText.includes('JBSWY3DPEHPK3PXP'), 'secret leaked in encrypted backup');
  });

  await step('Google Authenticator export QR round-trips', async () => {
    await popup.click('[data-fmt="google"]');
    await popup.waitForSelector('.qr-card svg');
    await shot('16-google-qr');
    const decoded = await popup.evaluate(async () => {
      const { scanImage } = await import('./qrscan.js');
      const svg = document.querySelector('.qr-card svg').outerHTML;
      const blob = new Blob([svg], { type: 'image/svg+xml' });
      const img = new Image();
      img.src = URL.createObjectURL(blob);
      await img.decode();
      const c = new OffscreenCanvas(600, 600);
      c.getContext('2d').drawImage(img, 0, 0, 600, 600);
      return scanImage(await c.convertToBlob());
    });
    assert.ok(decoded[0]?.startsWith('otpauth-migration://offline?data='), decoded[0]);
    const { importFromText } = await import('../../src/lib/importers.js');
    const res = await importFromText(decoded.join('\n'));
    assert.ok(res.accounts.some((a) => a.issuer === 'GitHub' && a.secret === 'JBSWY3DPEHPK3PXP'));
  });

  await step('wipe, then restore the encrypted backup', async () => {
    await storage(() => chrome.storage.local.set({ vault: { version: 1, encrypted: false, accounts: [] } }));
    await popup.goto(popupUrl + '?reload=1#backup');
    await popup.waitForSelector('#import-file', { state: 'attached' });
    popup.once('dialog', (d) => d.accept('backup-pass-123'));
    await popup.setInputFiles('#import-file', { name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(backupText) });
    await popup.waitForSelector('.review-item');
    assert.equal(await popup.locator('.review-item').count(), 5);
    await popup.click('[data-act="confirm-add"]');
    await popup.waitForSelector('.card');
    assert.equal(await popup.locator('.card').count(), 5);
  });

  // ---------------------------------------------------------------- encryption
  await step('set a password: vault is encrypted at rest', async () => {
    await popup.click('[data-act="go"][data-view="settings"]');
    await popup.fill('#pass-form [name=p1]', 'correct horse');
    await popup.fill('#pass-form [name=p2]', 'correct horse');
    await popup.click('#pass-form button[type=submit]');
    await popup.waitForSelector('[data-act="remove-password"]', { timeout: 15000 });
    const raw = JSON.stringify(await storage(() => chrome.storage.local.get(null)));
    assert.ok(!raw.includes('JBSWY3DPEHPK3PXP'), 'plain secret found in storage');
    assert.ok(!raw.includes('GitHub'), 'issuer found in storage');
  });

  await step('lock, reject a wrong password, unlock with the right one', async () => {
    await popup.click('[data-act="go"][data-view="list"]');
    await popup.click('[data-act="lock"]');
    await popup.waitForSelector('#unlock-form');
    await shot('17-locked');
    await popup.fill('#unlock-pass', 'wrong');
    await popup.press('#unlock-pass', 'Enter');
    await popup.waitForSelector('#unlock-error:not([hidden])', { timeout: 15000 });
    await popup.fill('#unlock-pass', 'correct horse');
    await popup.press('#unlock-pass', 'Enter');
    await popup.waitForSelector('.card', { timeout: 15000 });
    assert.equal(await popup.locator('.card').count(), 5);
  });

  await step('locked vault: content script gets nothing', async () => {
    await storage(() => chrome.storage.session.clear());
    await page.goto(site('github.com', 'otp.html'));
    await page.waitForTimeout(1500);
    assert.equal(await page.inputValue('#otp'), '');
  });

  await step('popup in a tab (full page view) renders', async () => {
    await storage(() => chrome.storage.session.clear());
    const tabPage = await ctx.newPage();
    await tabPage.goto(popupUrl + '?tab=1');
    await tabPage.waitForSelector('#unlock-form');
    await tabPage.fill('#unlock-pass', 'correct horse');
    await tabPage.press('#unlock-pass', 'Enter');
    await tabPage.waitForSelector('.card', { timeout: 15000 });
    await tabPage.screenshot({ path: path.join(out, '18-tab-view.png') });
    await tabPage.close();
  });
} finally {
  await ctx.close();
  server.close();
  fs.rmSync(userData, { recursive: true, force: true });
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
