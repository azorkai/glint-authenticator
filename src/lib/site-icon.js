// Service logos fetched from the service's own website, never from a third party.
//
// iconDomain(account)     -> the site to ask for a logo ('' when none is known)
// iconCandidates(html, u) -> icon URLs declared by a page, best first
// fetchSiteIcon(domain)   -> {data: 'data:image/...;base64,...', size} or null
//
// Requests carry no cookies or referrer, and only go to the account's own domain
// (plus wherever that site's icon links point). The user can turn this off.
import { BRANDS, brandKey } from './brands.js';
import { registrableDomain } from './match.js';
import { b64encode } from './crypto-box.js';

export const ICON_PX = 128; // stored raster size (crisp at 2x for the 40px edit avatar)
export const ICON_RETRY_MS = 7 * 24 * 3600 * 1000; // wait this long after a failed attempt
export const ICON_MAX_CHARS = 120000; // cap for a stored data: URL
const MAX_BYTES = 512 * 1024;
const MAX_SVG_BYTES = 64 * 1024;
const HTML_BYTES = 256 * 1024; // enough for <head> on the heaviest home pages
const TIMEOUT_MS = 8000;

const DOMAIN_RE = /(?:^|[^a-z0-9@.-])((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24})(?![a-z0-9])/i;
const EMAIL_RE = /[^\s@()<>]+@[^\s@()<>]+/g;

/** A domain written inside free text ("Binance TR www.trbinance.com", "okx.com-5443"). Emails are ignored. */
export function domainInText(text) {
  const m = DOMAIN_RE.exec(String(text || '').replace(EMAIL_RE, ' '));
  return m ? registrableDomain(m[1].toLowerCase().replace(/^www\./, '')) : '';
}

/** The site to fetch an account's logo from, or ''. */
export function iconDomain(account) {
  const own = (account.domains || []).find(Boolean);
  if (own) return String(own).toLowerCase().replace(/^\*\./, '').replace(/^www\./, '');
  const key = brandKey(account);
  if (key) return BRANDS[key].d[0];
  return domainInText(account.issuer) || domainInText(account.label);
}

/** Whether a logo fetch is due for this account. */
export function iconDue(account, now = Date.now()) {
  if (account.icon) return false;
  if (account.iconAt && now - account.iconAt < ICON_RETRY_MS) return false;
  return !!iconDomain(account);
}

// ------------------------------------------------------------------ HTML parsing

function attrs(tag) {
  const out = {};
  const re = /([a-z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;
  let m;
  while ((m = re.exec(tag))) out[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  return out;
}

const decodeEntities = (s) =>
  s.replace(/&amp;/g, '&').replace(/&#x2f;/gi, '/').replace(/&#47;/g, '/').replace(/&quot;/g, '"');

function sizeOf(sizes, href, type) {
  if (/svg/i.test(type) || /\.svg(?:[?#]|$)/i.test(href) || /\bany\b/i.test(sizes)) return 1000;
  let best = 0;
  for (const m of String(sizes).matchAll(/(\d+)\s*x\s*(\d+)/gi)) best = Math.max(best, Math.min(+m[1], +m[2]));
  return best;
}

/**
 * Icons declared by a page's <link> tags plus the conventional fallbacks, best first.
 * Each entry: {url, size, rel}; size 1000 means vector, 0 means unknown.
 */
export function iconCandidates(html, baseUrl) {
  const head = String(html || '');
  const seen = new Set();
  const list = [];
  const add = (href, size, rel) => {
    let url;
    try {
      url = new URL(decodeEntities(href.trim()), baseUrl);
    } catch {
      return;
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return;
    url.hash = '';
    const key = url.href;
    if (seen.has(key)) return;
    seen.add(key);
    list.push({ url: key, size, rel });
  };
  for (const m of head.matchAll(/<link\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const rel = (a.rel || '').toLowerCase().split(/\s+/);
    if (!a.href || rel.includes('mask-icon')) continue; // mask icons are single-colour silhouettes
    const touch = rel.some((r) => r.startsWith('apple-touch-icon'));
    if (!touch && !rel.includes('icon')) continue;
    if (a.media && /prefers-color-scheme:\s*dark/i.test(a.media)) continue;
    let size = sizeOf(a.sizes || '', a.href, a.type || '');
    if (!size) size = touch ? 180 : /\.ico(?:[?#]|$)/i.test(a.href) ? 32 : 48;
    add(a.href, size, touch ? 'apple-touch-icon' : 'icon');
  }
  add('/apple-touch-icon.png', 180, 'fallback');
  add('/favicon.ico', 32, 'fallback');
  // Vector first, then the largest raster; declared icons win ties over guessed paths.
  const rank = (c) => (c.rel === 'fallback' ? -1 : 0);
  return list
    .map((c, i) => ({ c, i }))
    .sort((x, y) => y.c.size - x.c.size || rank(y.c) - rank(x.c) || x.i - y.i)
    .map((x) => x.c);
}

/** Icons listed in a web app manifest, best first. */
export function manifestCandidates(json, manifestUrl) {
  const icons = Array.isArray(json?.icons) ? json.icons : [];
  const out = [];
  for (const ic of icons) {
    if (!ic?.src || /monochrome/i.test(ic.purpose || '')) continue;
    try {
      out.push({ url: new URL(ic.src, manifestUrl).href, size: sizeOf(ic.sizes || '', ic.src, ic.type || '') || 48, rel: 'manifest' });
    } catch {
      /* skip */
    }
  }
  return out.sort((a, b) => b.size - a.size);
}

// ------------------------------------------------------------------ network

// Reads at most `limit` bytes. Pages are cut there (icon links live in <head>);
// anything else that is larger is rejected.
async function get(url, fetchImpl, accept, { limit = MAX_BYTES, truncate = false } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'follow',
      signal: ctrl.signal,
      headers: { Accept: accept },
    });
    if (!res.ok) return null;
    const len = +(res.headers.get('content-length') || 0);
    if (len > limit && !truncate) return null;
    const buf = await readUpTo(res, limit, truncate);
    if (!buf) return null;
    return { buf, type: (res.headers.get('content-type') || '').toLowerCase(), url: res.url || url };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    ctrl.abort(); // drop the rest of a cut-off page
  }
}

async function readUpTo(res, limit, truncate) {
  if (!res.body?.getReader) {
    const all = new Uint8Array(await res.arrayBuffer());
    return all.length <= limit ? all : truncate ? all.subarray(0, limit) : null;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
    if (size >= limit) {
      reader.cancel().catch(() => {});
      if (!truncate) return null;
      break;
    }
  }
  const out = new Uint8Array(Math.min(size, limit));
  let at = 0;
  for (const c of chunks) {
    const part = c.subarray(0, out.length - at);
    out.set(part, at);
    at += part.length;
    if (at >= out.length) break;
  }
  return out;
}

function sniff(buf, type) {
  const b = buf;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return 'image/x-icon';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57) return 'image/webp';
  const head = new TextDecoder().decode(b.subarray(0, 512)).trimStart().toLowerCase();
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg')) || type.includes('svg')) {
    return head.includes('<svg') ? 'image/svg+xml' : '';
  }
  return '';
}

/** Default raster decoder: scales down to ICON_PX and re-encodes as PNG. Returns {data, size} or null. */
async function decodeRaster(buf, mime) {
  if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas !== 'function') return null;
  let bmp;
  try {
    bmp = await createImageBitmap(new Blob([buf], { type: mime }));
  } catch {
    return null;
  }
  const natural = Math.min(bmp.width, bmp.height);
  if (!natural) return null;
  const px = Math.min(ICON_PX, natural);
  const canvas = new OffscreenCanvas(px, px);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  const draw = (inset) => {
    ctx.clearRect(0, 0, px, px);
    const box = px - inset * 2;
    const scale = box / Math.max(bmp.width, bmp.height); // contain non-square images
    const w = bmp.width * scale, h = bmp.height * scale;
    ctx.drawImage(bmp, (px - w) / 2, (px - h) / 2, w, h);
  };
  draw(0);
  // App icons with their own background fill the tile edge to edge; transparent
  // favicons get a margin so they don't touch the tile's rounded corners.
  const a = ctx.getImageData(0, 0, px, px).data;
  const corner = (x, y) => a[(y * px + x) * 4 + 3];
  const last = px - 1;
  if (Math.min(corner(0, 0), corner(last, 0), corner(0, last), corner(last, last)) < 250) draw(Math.round(px * 0.12));
  bmp.close?.();
  const blob = await canvas.convertToBlob({ type: 'image/png' });
  const png = new Uint8Array(await blob.arrayBuffer());
  return { data: 'data:image/png;base64,' + b64encode(png), size: natural };
}

/** SVG is kept as a vector. It is only ever shown through <img>, where scripts never run. */
function decodeSvg(buf) {
  if (buf.length > MAX_SVG_BYTES) return null;
  const text = new TextDecoder().decode(buf);
  if (!/<svg[\s>]/i.test(text)) return null;
  return { data: 'data:image/svg+xml;base64,' + b64encode(buf), size: 1000 };
}

/**
 * Fetch the best logo a site offers. Stops at the first vector or >= 96px image;
 * otherwise returns the largest one found. Returns {data, size} or null.
 */
export async function fetchSiteIcon(domain, { fetchImpl = globalThis.fetch.bind(globalThis), decode = decodeRaster } = {}) {
  const host = String(domain || '').toLowerCase().replace(/^\.+|\.+$/g, '');
  if (!host || !/^[a-z0-9.-]+$/.test(host)) return null;
  const home = `https://${host}/`;
  const page = await get(home, fetchImpl, 'text/html', { limit: HTML_BYTES, truncate: true });
  const base = page?.url || home;
  const html = page && /html/.test(page.type) ? new TextDecoder().decode(page.buf) : '';
  let candidates = iconCandidates(html, base);

  // Sites without a large <link> icon often list one in their web app manifest.
  if (!candidates.some((c) => c.size >= 96 && c.rel !== 'fallback')) {
    const href = /<link\b[^>]*rel\s*=\s*["']?manifest["']?[^>]*>/i.exec(html);
    const mhref = href && attrs(href[0]).href;
    if (mhref) {
      try {
        const murl = new URL(decodeEntities(mhref), base).href;
        const m = await get(murl, fetchImpl, 'application/manifest+json,application/json');
        if (m) {
          const extra = manifestCandidates(JSON.parse(new TextDecoder().decode(m.buf)), m.url);
          candidates = [...extra, ...candidates].sort((a, b) => b.size - a.size);
        }
      } catch {
        /* ignore a broken manifest */
      }
    }
  }

  let best = null;
  for (const c of candidates.slice(0, 6)) {
    if (best && c.size <= best.size) continue;
    const r = await get(c.url, fetchImpl, 'image/svg+xml,image/png,image/*;q=0.8');
    if (!r) continue;
    const mime = sniff(r.buf, r.type);
    if (!mime) continue;
    const img = mime === 'image/svg+xml' ? decodeSvg(r.buf) : await decode(r.buf, mime);
    if (!img || img.data.length > ICON_MAX_CHARS) continue;
    if (!best || img.size > best.size) best = img;
    if (best.size >= 96) break;
  }
  return best;
}
