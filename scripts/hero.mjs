// Renders docs/hero.png, the README banner, from real screenshots of the built extension.
// Usage: npm run build && node scripts/hero.mjs
// Runs headless: loads dist/chrome, adds a few sample accounts (made-up secrets), captures the
// popup in both themes and lays the two shots out next to a short description.
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const extDir = path.join(root, 'dist/chrome');
if (!fs.existsSync(path.join(extDir, 'manifest.json'))) {
  console.error('Run `npm run build` first.');
  process.exit(1);
}

const ACCOUNTS = [
  'otpauth://totp/GitHub:octocat?secret=JBSWY3DPEHPK3PXP&issuer=GitHub',
  'otpauth://totp/Google:alex%40example.com?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=Google',
  'otpauth://totp/Cloudflare:alex%40example.com?secret=MFRGGZDFMZTWQ2LKNNWG23TPOBYXE43U&issuer=Cloudflare',
  'otpauth://totp/Stripe:billing%40example.com?secret=KRSXG5CTMVRXEZLUKN2XAZLSKNSWG4TF&issuer=Stripe',
  'otpauth://totp/Acme%20Corp:dev-team?secret=KRSXG5CTMVRXEZLUKN2XAZLSKNSWG4TFOQ&issuer=Acme%20Corp&digits=8&algorithm=SHA256',
  'otpauth://totp/Steam:alex?secret=ONSWG4TFOQYTEMZUGU3DOOBZ&issuer=Steam&encoder=steam',
];

// A page with a one-time-code field, served as github.com so the popup has a site to match.
const server = http.createServer((_req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  fs.createReadStream(path.join(root, 'test/e2e/site/otp.html')).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const siteUrl = `http://github.com:${server.address().port}/otp.html`;

const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'glint-hero-'));
const ctx = await chromium.launchPersistentContext(userData, {
  channel: 'chromium',
  headless: true,
  viewport: { width: 1400, height: 760 },
  deviceScaleFactor: 2,
  reducedMotion: 'reduce',
  args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`, '--host-resolver-rules=MAP github.com 127.0.0.1'],
});

try {
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'));
  const popupUrl = `chrome-extension://${new URL(sw.url()).host}/popup/popup.html`;
  const popup = await ctx.newPage();
  await popup.setViewportSize({ width: 380, height: 580 });
  const settings = (patch) => popup.evaluate((p) => chrome.storage.local.set({ settings: p }), patch);
  // Codes step back in the last seconds of a window; shoot while they are fresh.
  const freshWindow = async () => {
    const left = 30 - ((Date.now() / 1000) % 30);
    if (left < 9) await popup.waitForTimeout((left + 1) * 1000);
  };
  const capture = async () => {
    await popup.mouse.move(379, 579);
    await freshWindow();
    await popup.waitForTimeout(1200);
    return (await popup.screenshot()).toString('base64');
  };

  await popup.goto(popupUrl);
  await popup.click('[data-mode="manual"]');
  await popup.click('.seg button[data-value="text"]');
  await popup.fill('#import-text', ACCOUNTS.join('\n'));
  await popup.click('[data-act="import-text"]');
  await popup.click('[data-act="confirm-add"]');
  await popup.waitForSelector('.card');

  // Light: the popup as it opens on a site that has a matching account.
  const site = await ctx.newPage();
  await site.goto(siteUrl);
  await popup.evaluate(async (u) => {
    const tab = (await chrome.tabs.query({})).find((t) => t.url?.startsWith(u));
    await chrome.tabs.update(tab.id, { active: true });
  }, siteUrl);
  await settings({ theme: 'light' });
  await popup.reload();
  await popup.waitForSelector('.section.site .card');
  const light = await capture();

  // Dark: the plain list, with a pinned account.
  await popup.bringToFront();
  await popup.evaluate(async () => {
    const { vault } = await chrome.storage.local.get('vault');
    vault.accounts.find((a) => a.issuer === 'Google').pinned = true;
    await chrome.storage.local.set({ vault });
  });
  await settings({ theme: 'dark' });
  await popup.reload();
  await popup.waitForSelector('.section-title');
  const dark = await capture();

  const font = (file) => fs.readFileSync(path.join(root, 'src/fonts', file)).toString('base64');
  const icon = fs.readFileSync(path.join(root, 'assets/icon.svg'), 'utf8').replace('<svg ', '<svg class="icon" ');
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 1400, height: 760 });
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>
    @font-face { font-family: "Hanken Grotesk"; font-weight: 100 900; src: url(data:font/woff2;base64,${font('hanken-grotesk-latin.woff2')}) format("woff2"); }
    * { box-sizing: border-box; }
    html, body { margin: 0; }
    body { display: flex; align-items: center; width: 1400px; height: 760px; background: #f1efea; color: #1b1a18;
      font-family: "Hanken Grotesk", system-ui, sans-serif; -webkit-font-smoothing: antialiased; }
    .copy { flex: none; width: 548px; padding: 0 44px 0 92px; }
    .brand { display: flex; align-items: center; gap: 14px; font-size: 22px; font-weight: 650; letter-spacing: -.02em; }
    .icon { width: 44px; height: 44px; }
    h1 { margin: 44px 0 0; font-size: 46px; line-height: 1.08; font-weight: 600; letter-spacing: -.03em; }
    p { margin: 20px 0 0; font-size: 17px; line-height: 1.5; color: #68655f; }
    ul { margin: 36px 0 0; padding: 0; list-style: none; font-size: 14.5px; font-weight: 500; }
    li { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-top: 1px solid rgba(27, 26, 24, .1); }
    li:last-child { border-bottom: 1px solid rgba(27, 26, 24, .1); }
    li::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: #f99d0f; }
    .shots { display: flex; gap: 28px; }
    .shots img { display: block; width: 380px; height: 580px; border-radius: 14px;
      box-shadow: 0 0 0 1px rgba(27, 26, 24, .1), 0 1px 2px rgba(27, 26, 24, .05), 0 32px 56px -24px rgba(27, 26, 24, .28); }
  </style>
  <div class="copy">
    <div class="brand">${icon}<span>Glint</span></div>
    <h1>The right code,<br>on the right site.</h1>
    <p>A private, open-source two-factor authenticator for Chrome, Edge, Brave, Opera and Firefox.</p>
    <ul>
      <li>Fills codes only on sites you trust</li>
      <li>Reads QR codes from the page or an image</li>
      <li>Encrypted with your password, fully offline</li>
    </ul>
  </div>
  <div class="shots">
    <img alt="" src="data:image/png;base64,${light}">
    <img alt="" src="data:image/png;base64,${dark}">
  </div>`);
  await page.evaluate(() => document.fonts.ready);
  const file = path.join(root, 'docs/hero.png');
  await page.screenshot({ path: file });
  console.log('written', path.relative(root, file), `(${(fs.statSync(file).size / 1024).toFixed(0)} KB)`);
} finally {
  await ctx.close();
  server.close();
  fs.rmSync(userData, { recursive: true, force: true });
}
