// Find and decode every QR code in an image (uses the vendored jsQR, loaded as a classic script).
const MAX_SIDE = 2200;

async function toBitmap(source) {
  if (source instanceof Blob) return createImageBitmap(source);
  if (typeof source === 'string') {
    const blob = await (await fetch(source)).blob();
    return createImageBitmap(blob);
  }
  return source;
}

function decodeAll(ctx, w, h) {
  const found = [];
  for (let i = 0; i < 8; i++) {
    const img = ctx.getImageData(0, 0, w, h);
    const res = globalThis.jsQR(img.data, w, h, { inversionAttempts: 'attemptBoth' });
    if (!res || !res.data) break;
    if (!found.includes(res.data)) found.push(res.data);
    // Blank the area of this code and look again for more codes.
    const pts = [res.location.topLeftCorner, res.location.topRightCorner, res.location.bottomLeftCorner, res.location.bottomRightCorner];
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const pad = Math.max(10, (Math.max(...xs) - Math.min(...xs)) * 0.15);
    ctx.fillStyle = '#fff';
    ctx.fillRect(Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) - Math.min(...xs) + pad * 2, Math.max(...ys) - Math.min(...ys) + pad * 2);
  }
  return found;
}

/** Returns an array of decoded strings (possibly empty). */
export async function scanImage(source) {
  if (typeof globalThis.jsQR !== 'function') throw new Error('qr_unavailable');
  const bmp = await toBitmap(source);
  const results = new Set();
  const base = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  // Small QR codes need full resolution, noisy photos decode better downscaled.
  const scales = [base, base * 0.5, Math.min(2, base * 1.6)];
  for (const scale of scales) {
    const w = Math.max(1, Math.round(bmp.width * scale));
    const h = Math.max(1, Math.round(bmp.height * scale));
    if (w * h > 9e6) continue;
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = scale < 1;
    ctx.drawImage(bmp, 0, 0, w, h);
    decodeAll(ctx, w, h).forEach((r) => results.add(r));
    if (results.size) break;
  }
  return [...results];
}

/** Render a QR code to an SVG string (uses the vendored qrcode-generator). */
export function qrSvg(text, size = 220) {
  const qr = globalThis.qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 2;
  const total = n + quiet * 2;
  let path = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) path += `M${c + quiet} ${r + quiet}h1v1h-1z`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${size}" height="${size}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${path}" fill="#111"/></svg>`;
}
