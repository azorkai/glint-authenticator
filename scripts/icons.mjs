// Render assets/icon.svg to the PNG sizes the extension needs (uses Playwright's Chromium).
// Usage: node scripts/icons.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const svg = fs.readFileSync(path.join(root, 'assets/icon.svg'), 'utf8');
// Small sizes drop the secondary sparkle so the main shape stays crisp.
const simple = svg
  .replace(/<path d="M94[^>]+\/>/, '')
  .replace('<path d="M62 22', '<path transform="translate(2 8)" d="M62 22');
const outDir = path.join(root, 'src/icons');
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const size of [16, 32, 48, 128]) {
  const src = size <= 32 ? simple : svg;
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${src.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`
  );
  await page.screenshot({ path: path.join(outDir, `icon-${size}.png`), omitBackground: true });
}
// Store promo / README image.
await page.setViewportSize({ width: 512, height: 512 });
await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg ', '<svg width="512" height="512" ')}</body></html>`);
await page.screenshot({ path: path.join(root, 'assets/icon-512.png'), omitBackground: true });
await browser.close();
console.log('icons written to', path.relative(root, outDir));
