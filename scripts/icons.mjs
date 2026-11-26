// Render the logo to the PNG sizes the extension needs (uses Playwright's Chromium).
// Usage: node scripts/icons.mjs
//   assets/icon.svg        master artwork, used from 48 px up
//   assets/icon-small.svg  pixel-fitted variant for the 16 and 32 px toolbar icons
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const master = fs.readFileSync(path.join(root, 'assets/icon.svg'), 'utf8');
const small = fs.readFileSync(path.join(root, 'assets/icon-small.svg'), 'utf8');
const outDir = path.join(root, 'src/icons');
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });

async function render(svg, size, file) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" style="display:block" `)}</body></html>`
  );
  await page.screenshot({ path: file, omitBackground: true });
}

for (const size of [16, 32, 48, 128]) {
  await render(size <= 32 ? small : master, size, path.join(outDir, `icon-${size}.png`));
}
// Store listing / README image.
await render(master, 512, path.join(root, 'assets/icon-512.png'));
await browser.close();
console.log('icons written to', path.relative(root, outDir));
