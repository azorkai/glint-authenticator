// Builds browser-specific packages from src/:
//   dist/chrome   (Chrome, Edge, Brave, Opera…)   + dist/glint-chrome-<version>.zip
//   dist/firefox  (Firefox 115+)                  + dist/glint-firefox-<version>.zip
// No dependencies: files are copied as-is and zipped with node:zlib.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'src');
const dist = path.join(root, 'dist');
const base = JSON.parse(fs.readFileSync(path.join(src, 'manifest.json'), 'utf8'));
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
if (base.version !== pkg.version) {
  console.error(`Version mismatch: manifest ${base.version} vs package.json ${pkg.version}`);
  process.exit(1);
}

const targets = {
  chrome: (m) => m,
  firefox: (m) => {
    const out = structuredClone(m);
    out.background = { scripts: ['background.js'], type: 'module' };
    out.browser_specific_settings = {
      gecko: {
        id: 'glint-authenticator@glint.extension',
        strict_min_version: '115.0',
        data_collection_permissions: { required: ['none'] },
      },
    };
    return out;
  },
};

function listFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? listFiles(p) : [p];
  });
}

// --- minimal zip writer (deflate) ---------------------------------------------
const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function zip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  // Fixed timestamp keeps builds reproducible.
  const dosTime = 0;
  const dosDate = ((2024 - 1980) << 9) | (1 << 5) | 1;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const deflated = zlib.deflateRawSync(data, { level: 9 });
    const useDeflate = deflated.length < data.length;
    const body = useDeflate ? deflated : data;
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(useDeflate ? 8 : 0, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    locals.push(local, nameBuf, body);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(useDeflate ? 8 : 0, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + body.length;
  }
  const centralSize = centrals.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}

fs.rmSync(dist, { recursive: true, force: true });
const files = listFiles(src).filter((f) => !/(^|[\\/])\.|\.DS_Store$|Thumbs\.db$/.test(path.relative(src, f)));
for (const [name, transform] of Object.entries(targets)) {
  const outDir = path.join(dist, name);
  const entries = [];
  for (const file of files) {
    const rel = path.relative(src, file).split(path.sep).join('/');
    let data = fs.readFileSync(file);
    if (rel === 'manifest.json') data = Buffer.from(JSON.stringify(transform(base), null, 2) + '\n');
    fs.mkdirSync(path.dirname(path.join(outDir, rel)), { recursive: true });
    fs.writeFileSync(path.join(outDir, rel), data);
    entries.push({ name: rel, data });
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  const zipPath = path.join(dist, `glint-${name}-${base.version}.zip`);
  fs.writeFileSync(zipPath, zip(entries));
  console.log(`${name.padEnd(8)} ${entries.length} files -> ${path.relative(root, zipPath)} (${(fs.statSync(zipPath).size / 1024).toFixed(0)} KB)`);
}
