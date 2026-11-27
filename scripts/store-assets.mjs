// Renders store listing images into store/images from the screenshots in docs/.
// Usage: node scripts/store-assets.mjs   (needs the dev dependency playwright)
// Output: five 1280x800 screenshots, a 300x300 logo, a 440x280 small tile and a 1400x560 marquee tile.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'store/images');
fs.mkdirSync(out, { recursive: true });

const img = (rel) => `data:image/png;base64,${fs.readFileSync(path.join(root, rel)).toString('base64')}`;
const font = (name) => `data:font/woff2;base64,${fs.readFileSync(path.join(root, 'src/fonts', name)).toString('base64')}`;
const mark = fs.readFileSync(path.join(root, 'assets/icon.svg'), 'utf8');

const css = `
@font-face { font-family: Hanken; src: url(${font('hanken-grotesk-latin.woff2')}) format('woff2'); font-weight: 100 900; }
* { margin: 0; box-sizing: border-box; }
html, body { width: 100%; height: 100%; }
body { font-family: Hanken, sans-serif; background: #f4f2ec; color: #1b1a19; overflow: hidden; }
body.dark { background: #141413; color: #f4f2ec; }
.slide { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 72px; height: 100%; padding: 0 96px; }
.copy { max-width: 470px; }
.kicker { display: flex; align-items: center; gap: 12px; font-size: 17px; font-weight: 600; letter-spacing: .01em; opacity: .7; margin-bottom: 28px; }
.kicker svg { width: 30px; height: 30px; }
h1 { font-size: 50px; line-height: 1.06; font-weight: 650; letter-spacing: -.025em; }
h1 em { font-style: normal; color: #c97a00; }
body.dark h1 em { color: #ffa31a; }
p { margin-top: 22px; font-size: 20px; line-height: 1.5; opacity: .72; }
.shot { border-radius: 14px; border: 1px solid rgba(27,26,24,.14); box-shadow: 0 1px 0 rgba(27,26,24,.04); display: block; }
body.dark .shot { border-color: rgba(255,255,255,.12); }
.pair { display: flex; gap: 28px; align-items: flex-start; }
.pair .shot:last-child { margin-top: 70px; }
.wide { display: flex; flex-direction: column; justify-content: center; height: 100%; padding: 56px 96px; gap: 36px; }
.wide .copy { max-width: none; display: flex; align-items: baseline; justify-content: space-between; gap: 40px; }
.wide h1 { font-size: 42px; }
.wide p { margin: 0; font-size: 19px; max-width: 420px; }
.crop { height: 520px; border-radius: 14px; border: 1px solid rgba(27,26,24,.14); overflow: hidden; }
.crop .shot { width: 100%; height: 100%; object-fit: cover; border: 0; border-radius: 0; }
.tile { display: flex; flex-direction: column; justify-content: center; height: 100%; padding: 0 40px; }
.tile .row { display: flex; align-items: center; gap: 16px; }
.tile svg { width: 64px; height: 64px; }
.tile b { font-size: 46px; font-weight: 650; letter-spacing: -.03em; }
.tile p { margin-top: 18px; font-size: 19px; line-height: 1.4; opacity: .75; }
.marquee { display: grid; grid-template-columns: 1fr auto; align-items: center; height: 100%; padding: 0 110px; gap: 60px; }
.marquee .row { display: flex; align-items: center; gap: 22px; }
.marquee svg { width: 92px; height: 92px; }
.marquee b { font-size: 68px; font-weight: 650; letter-spacing: -.03em; }
.marquee p { margin-top: 22px; font-size: 25px; max-width: 560px; }
.marquee .shot { height: 470px; width: auto; }
`;

const kicker = `<div class="kicker">${mark}Glint Authenticator</div>`;
const slide = (title, text, visual, dark = false) => ({
  w: 1280, h: 800, dark,
  html: `<div class="slide"><div class="copy">${kicker}<h1>${title}</h1><p>${text}</p></div>${visual}</div>`,
});
const shot = (rel, extra = '') => `<img class="shot" src="${img(rel)}" ${extra}>`;

const pages = {
  '1-codes.png': slide('Your codes, <em>one click</em> away.',
    'Accounts for the site you are on come first. Click a code to copy it, or fill it straight into the page.',
    shot('docs/screenshots/list.png')),
  '2-autofill.png': {
    w: 1280, h: 800,
    html: `<div class="wide"><div class="copy"><h1>Fills the code on the <em>right</em> site.</h1><p>Look-alike domains are never filled automatically, only suggested with a warning.</p></div><div class="crop">${shot('docs/screenshots/inline-fill.png')}</div></div>`,
  },
  '3-add.png': slide('Add from a QR on screen or <em>any image</em>.',
    'Scan the page you are on, drop or paste a screenshot, or import an account transfer QR. Decoded on your device.',
    shot('docs/screenshots/add-image.png')),
  '4-private.png': slide('Encrypted, offline, <em>yours</em>.',
    'Optional master password with AES-256-GCM and auto-lock. Encrypted backups and QR codes for your phone. No servers, no tracking.',
    // Only the lock screen: the backup screen lists other apps' names, which the Chrome Web Store reads as keyword spam.
    shot('docs/screenshots/locked.png', 'style="width:380px"'), true),
  '5-settings.png': slide('Quiet and <em>readable</em>.',
    'Light and dark themes, five accents, compact mode, blur until hover, next-code preview. Imports backups from other authenticator apps.',
    shot('docs/screenshots/settings.png')),
  'logo-300.png': {
    w: 300, h: 300, transparent: true,
    html: `<div style="width:300px;height:300px">${mark.replace('<svg ', '<svg width="300" height="300" ')}</div>`,
  },
  'tile-440x280.png': {
    w: 440, h: 280,
    html: `<div class="tile"><div class="row">${mark}<b>Glint</b></div><p>Private 2FA codes in your browser, filled on the right site.</p></div>`,
  },
  'marquee-1400x560.png': {
    w: 1400, h: 560, dark: true,
    html: `<div class="marquee"><div><div class="row">${mark}<b>Glint</b></div><p>A private, open-source authenticator that fills 2FA codes on the right site.</p></div>${shot('docs/screenshots/list.png')}</div>`,
  },
};

const browser = await chromium.launch({ channel: 'chromium', headless: true });
try {
  for (const [name, p] of Object.entries(pages)) {
    const page = await browser.newPage({ viewport: { width: p.w, height: p.h }, deviceScaleFactor: 1 });
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>${css}</style><body class="${p.dark ? 'dark' : ''}"${p.transparent ? ' style="background:transparent"' : ''}>${p.html}</body>`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(out, name), omitBackground: !!p.transparent });
    await page.close();
    console.log('wrote', path.relative(root, path.join(out, name)));
  }
} finally {
  await browser.close();
}
