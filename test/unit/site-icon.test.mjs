import test from 'node:test';
import assert from 'node:assert/strict';
import {
  domainInText,
  iconDomain,
  iconDue,
  iconCandidates,
  manifestCandidates,
  fetchSiteIcon,
  ICON_RETRY_MS,
} from '../../src/lib/site-icon.js';
import { brandKey } from '../../src/lib/brands.js';
import { normalizeAccount } from '../../src/lib/account.js';
import { exportGlintJson } from '../../src/lib/exporters.js';

const SECRET = 'JBSWY3DPEHPK3PXP';
const PNG = 'data:image/png;base64,iVBORw0KGgo=';

test('domainInText finds a written domain and ignores e-mail addresses', () => {
  assert.equal(domainInText('Binance TR www.trbinance.com'), 'trbinance.com');
  assert.equal(domainInText('https://BitSkins.com'), 'bitskins.com');
  assert.equal(domainInText('okx.com-5443224695'), 'okx.com');
  assert.equal(domainInText('panel.example.com.tr'), 'example.com.tr');
  assert.equal(domainInText('j.doe@mail.example.com.tr'), '');
  assert.equal(domainInText('Propeller (someone@gmail.com)'), '');
  assert.equal(domainInText('jdoe'), '');
});

test('brandKey uses the issuer, or the first word of the label when there is no issuer', () => {
  assert.equal(brandKey({ issuer: 'Stripe', label: 'a@b.com' }), 'stripe');
  assert.equal(brandKey({ issuer: '', label: 'MEXC(jo***e@gmail.com)' }), 'mexc');
  assert.equal(brandKey({ issuer: '', label: 'Propeller (a@b.com)' }), 'propeller');
  assert.equal(brandKey({ issuer: 'Unknown Co', label: 'GitHub' }), '');
});

test('iconDomain prefers saved domains, then brands, then a domain in the text', () => {
  assert.equal(iconDomain({ issuer: 'Stripe', domains: ['dashboard.stripe.com'] }), 'dashboard.stripe.com');
  assert.equal(iconDomain({ issuer: 'Cryptomus', label: 'e@x.com', domains: [] }), 'cryptomus.com');
  assert.equal(iconDomain({ issuer: '', label: 'MEXC(jo***e@gmail.com)' }), 'mexc.com');
  assert.equal(iconDomain({ issuer: 'Binance TR www.trbinance.com', label: 'x@gmail.com' }), 'trbinance.com');
  assert.equal(iconDomain({ issuer: 'jdoe', label: 'j.doe@mail.example.com.tr' }), '');
});

test('iconDue skips accounts with a logo, a recent attempt or no known site', () => {
  const now = 10 * ICON_RETRY_MS;
  assert.equal(iconDue({ issuer: 'Stripe' }, now), true);
  assert.equal(iconDue({ issuer: 'Stripe', icon: PNG }, now), false);
  assert.equal(iconDue({ issuer: 'Stripe', iconAt: now - 1000 }, now), false);
  assert.equal(iconDue({ issuer: 'Stripe', iconAt: now - ICON_RETRY_MS - 1 }, now), true);
  assert.equal(iconDue({ issuer: 'jdoe' }, now), false);
});

test('iconCandidates ranks vector and large icons first and adds fallbacks', () => {
  const html = `<html><head>
    <link rel="icon" href="/favicon-32.png" sizes="32x32">
    <link rel="apple-touch-icon" href="/touch.png">
    <link rel="mask-icon" href="/mask.svg" color="#000">
    <link rel="icon" type="image/svg+xml" href="https://cdn.example.com/logo.svg?v=2&amp;x=1">
    <link rel="icon" href="/dark.png" sizes="192x192" media="(prefers-color-scheme: dark)">
    <link rel="stylesheet" href="/a.css">
  </head></html>`;
  const list = iconCandidates(html, 'https://example.com/home');
  assert.deepEqual(
    list.map((c) => [c.url, c.size]),
    [
      ['https://cdn.example.com/logo.svg?v=2&x=1', 1000],
      ['https://example.com/touch.png', 180],
      ['https://example.com/apple-touch-icon.png', 180],
      ['https://example.com/favicon-32.png', 32],
      ['https://example.com/favicon.ico', 32],
    ]
  );
  assert.equal(iconCandidates('', 'https://x.io/').length, 2);
  assert.equal(iconCandidates('<link rel="icon" href="javascript:alert(1)">', 'https://x.io/').length, 2);
});

test('manifestCandidates reads icons, skipping monochrome ones', () => {
  const list = manifestCandidates(
    { icons: [{ src: 'i/192.png', sizes: '192x192' }, { src: 'i/512.png', sizes: '512x512' }, { src: 'm.png', sizes: '512x512', purpose: 'monochrome' }] },
    'https://example.com/app/manifest.json'
  );
  assert.deepEqual(list.map((c) => c.url), ['https://example.com/app/i/512.png', 'https://example.com/app/i/192.png']);
});

function fakeFetch(routes, log = []) {
  return async (url, opts) => {
    log.push({ url, opts });
    const r = routes[url];
    if (!r) return { ok: false, status: 404, headers: new Headers(), arrayBuffer: async () => new ArrayBuffer(0) };
    const body = typeof r.body === 'string' ? new TextEncoder().encode(r.body) : r.body;
    return {
      ok: true,
      url: r.finalUrl || url,
      headers: new Headers({ 'content-type': r.type }),
      arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength),
    };
  };
}
const pngBytes = (tag) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, tag]);

test('fetchSiteIcon takes the declared large icon, without cookies or referrer', async () => {
  const log = [];
  const fetchImpl = fakeFetch(
    {
      'https://acme.io/': { type: 'text/html', body: '<link rel="icon" href="/fav.ico"><link rel="apple-touch-icon" sizes="180x180" href="/t.png">', finalUrl: 'https://www.acme.io/' },
      'https://www.acme.io/t.png': { type: 'image/png', body: pngBytes(1) },
    },
    log
  );
  const decode = async (buf) => ({ data: PNG, size: buf[8] === 1 ? 180 : 16 });
  const img = await fetchSiteIcon('acme.io', { fetchImpl, decode });
  assert.deepEqual(img, { data: PNG, size: 180 });
  assert.ok(log.every((l) => l.opts.credentials === 'omit' && l.opts.referrerPolicy === 'no-referrer'));
  assert.equal(log.length, 2); // stopped at the first sharp icon
});

test('fetchSiteIcon keeps SVG as a vector and falls back to the largest small icon', async () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect width="1" height="1"/></svg>';
  const a = await fetchSiteIcon('v.io', {
    fetchImpl: fakeFetch({
      'https://v.io/': { type: 'text/html', body: '<link rel="icon" href="/l.svg">' },
      'https://v.io/l.svg': { type: 'image/svg+xml', body: svg },
    }),
    decode: async () => null,
  });
  assert.equal(a.size, 1000);
  assert.ok(a.data.startsWith('data:image/svg+xml;base64,'));

  const b = await fetchSiteIcon('s.io', {
    fetchImpl: fakeFetch({ 'https://s.io/favicon.ico': { type: 'image/x-icon', body: new Uint8Array([0, 0, 1, 0, 1]) } }),
    decode: async () => ({ data: PNG, size: 32 }),
  });
  assert.deepEqual(b, { data: PNG, size: 32 });

  assert.equal(await fetchSiteIcon('none.io', { fetchImpl: fakeFetch({}), decode: async () => null }), null);
  assert.equal(await fetchSiteIcon('bad host/x', { fetchImpl: fakeFetch({}) }), null);
});

test('fetchSiteIcon reads only the start of a huge home page', async () => {
  const head = '<html><head><link rel="apple-touch-icon" sizes="180x180" href="/t.png"></head><body>';
  const page = head + 'x'.repeat(2 * 1024 * 1024);
  const img = await fetchSiteIcon('big.io', {
    fetchImpl: fakeFetch({
      'https://big.io/': { type: 'text/html', body: page },
      'https://big.io/t.png': { type: 'image/png', body: pngBytes(1) },
    }),
    decode: async () => ({ data: PNG, size: 180 }),
  });
  assert.deepEqual(img, { data: PNG, size: 180 });
});

test('fetchSiteIcon rejects non-images served as icons', async () => {
  const img = await fetchSiteIcon('h.io', {
    fetchImpl: fakeFetch({ 'https://h.io/apple-touch-icon.png': { type: 'text/html', body: '<html>not found</html>' } }),
    decode: async () => ({ data: PNG, size: 180 }),
  });
  assert.equal(img, null);
});

test('normalizeAccount keeps only small base64 image icons; backups drop them', async () => {
  const ok = normalizeAccount({ secret: SECRET, icon: PNG, iconAt: 5, iconFrom: 'Acme.io' });
  assert.equal(ok.icon, PNG);
  assert.equal(ok.iconAt, 5);
  assert.equal(ok.iconFrom, 'acme.io');
  assert.equal(normalizeAccount({ secret: SECRET, icon: 'https://evil.example/x.png' }).icon, '');
  assert.equal(normalizeAccount({ secret: SECRET, icon: 'data:text/html;base64,PHNjcmlwdD4=' }).icon, '');
  assert.equal(normalizeAccount({ secret: SECRET, icon: 'data:image/png;base64,' + 'A'.repeat(130000) }).icon, '');
  const json = JSON.parse(await exportGlintJson([ok]));
  assert.equal('icon' in json.accounts[0] || 'iconAt' in json.accounts[0] || 'iconFrom' in json.accounts[0], false);
});
