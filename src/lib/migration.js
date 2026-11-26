// Google Authenticator "otpauth-migration://offline?data=..." decoder and encoder.
// Minimal hand-written protobuf (varint + length-delimited fields only).
//
// MigrationPayload { 1: repeated OtpParameters, 2: version, 3: batch_size, 4: batch_index, 5: batch_id }
// OtpParameters { 1: secret bytes, 2: name, 3: issuer, 4: algorithm, 5: digits, 6: type, 7: counter }
//   algorithm: 0 unspecified, 1 SHA1, 2 SHA256, 3 SHA512, 4 MD5
//   digits:    0 unspecified, 1 SIX, 2 EIGHT
//   type:      0 unspecified, 1 HOTP, 2 TOTP
import { base32Decode, base32Encode } from './base32.js';
import { normalizeAccount } from './account.js';
import { b64decode, b64encode } from './crypto-box.js';

const utf8 = new TextEncoder();
const utf8d = new TextDecoder();

// ---------- protobuf reader ----------

function readVarint(buf, pos) {
  let result = 0n;
  let shift = 0n;
  for (let i = 0; i < 10; i++) {
    if (pos >= buf.length) throw new Error('truncated_varint');
    const b = buf[pos++];
    result |= BigInt(b & 0x7f) << shift;
    if (!(b & 0x80)) return [result, pos];
    shift += 7n;
  }
  throw new Error('varint_too_long');
}

/** Returns [{field, wire, value}]; value is BigInt (varint) or Uint8Array (other wire types). */
function readFields(buf) {
  const fields = [];
  let pos = 0;
  while (pos < buf.length) {
    let tag;
    [tag, pos] = readVarint(buf, pos);
    const field = Number(tag >> 3n);
    const wire = Number(tag & 7n);
    if (field === 0) throw new Error('invalid_field_number');
    if (wire === 0) {
      let v;
      [v, pos] = readVarint(buf, pos);
      fields.push({ field, wire, value: v });
    } else if (wire === 2) {
      let len;
      [len, pos] = readVarint(buf, pos);
      const n = Number(len);
      if (pos + n > buf.length) throw new Error('truncated_field');
      fields.push({ field, wire, value: buf.subarray(pos, pos + n) });
      pos += n;
    } else if (wire === 1 || wire === 5) {
      const n = wire === 1 ? 8 : 4;
      if (pos + n > buf.length) throw new Error('truncated_field');
      fields.push({ field, wire, value: buf.subarray(pos, pos + n) });
      pos += n;
    } else {
      throw new Error('unsupported_wire_type');
    }
  }
  return fields;
}

function decodeOtpParameters(buf) {
  const p = { secret: new Uint8Array(0), name: '', issuer: '', algorithm: 0, digits: 0, type: 0, counter: 0 };
  for (const { field, wire, value } of readFields(buf)) {
    if (field === 1 && wire === 2) p.secret = value;
    else if (field === 2 && wire === 2) p.name = utf8d.decode(value);
    else if (field === 3 && wire === 2) p.issuer = utf8d.decode(value);
    else if (field === 4 && wire === 0) p.algorithm = Number(value);
    else if (field === 5 && wire === 0) p.digits = Number(value);
    else if (field === 6 && wire === 0) p.type = Number(value);
    else if (field === 7 && wire === 0) p.counter = Number(BigInt.asIntN(64, value));
  }
  return p;
}

/** Decode raw MigrationPayload bytes into {entries, version, batchSize, batchIndex, batchId}. */
export function decodeMigrationPayload(bytes) {
  const out = { entries: [], version: 0, batchSize: 0, batchIndex: 0, batchId: 0 };
  for (const { field, wire, value } of readFields(bytes)) {
    if (field === 1 && wire === 2) {
      try {
        out.entries.push(decodeOtpParameters(value));
      } catch (e) {
        out.entries.push({ error: e.message });
      }
    } else if (wire === 0) {
      const n = Number(BigInt.asIntN(32, value));
      if (field === 2) out.version = n;
      else if (field === 3) out.batchSize = n;
      else if (field === 4) out.batchIndex = n;
      else if (field === 5) out.batchId = n;
    }
  }
  return out;
}

// ---------- protobuf writer ----------

function varintBytes(n) {
  let v = BigInt(n);
  if (v < 0n) v = BigInt.asUintN(64, v);
  const out = [];
  while (v >= 0x80n) {
    out.push(Number(v & 0x7fn) | 0x80);
    v >>= 7n;
  }
  out.push(Number(v));
  return out;
}

function concat(parts) {
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

const fVarint = (field, n) => Uint8Array.from([...varintBytes((field << 3) | 0), ...varintBytes(n)]);
const fBytes = (field, bytes) =>
  concat([Uint8Array.from(varintBytes((field << 3) | 2)), Uint8Array.from(varintBytes(bytes.length)), bytes]);

function encodeOtpParameters(e) {
  const parts = [fBytes(1, e.secret), fBytes(2, utf8.encode(e.name))];
  if (e.issuer) parts.push(fBytes(3, utf8.encode(e.issuer)));
  parts.push(fVarint(4, e.algorithm), fVarint(5, e.digits), fVarint(6, e.type));
  if (e.type === 1) parts.push(fVarint(7, e.counter || 0));
  return concat(parts);
}

/** Encode entries ({secret: Uint8Array, name, issuer, algorithm, digits, type, counter}) to payload bytes. */
export function encodeMigrationPayload({ entries, version = 1, batchSize = 1, batchIndex = 0, batchId = 0 }) {
  const parts = entries.map((e) => fBytes(1, encodeOtpParameters(e)));
  parts.push(fVarint(2, version), fVarint(3, batchSize), fVarint(4, batchIndex), fVarint(5, batchId));
  return concat(parts);
}

// ---------- URI level ----------

function extractData(uri) {
  const m = /^otpauth-migration:\/\/[^?]*\?(.*)$/is.exec(String(uri).trim());
  if (!m) throw new Error('invalid_migration_uri');
  let raw = null;
  for (const part of m[1].split('&')) {
    const eq = part.indexOf('=');
    if (eq !== -1 && part.slice(0, eq) === 'data') {
      raw = part.slice(eq + 1);
      break;
    }
  }
  if (raw == null) throw new Error('missing_data');
  try {
    raw = decodeURIComponent(raw);
  } catch {
    /* keep raw */
  }
  // A literal '+' of base64 may arrive as a space after form decoding.
  return raw.replace(/ /g, '+');
}

function entryToAccount(e) {
  if (e.error) throw new Error(e.error);
  let name = (e.name || '').trim();
  let issuer = (e.issuer || '').trim();
  if (!issuer) {
    const colon = name.indexOf(':');
    if (colon !== -1) {
      issuer = name.slice(0, colon).trim();
      name = name.slice(colon + 1).trim();
    }
  } else if (name.toLowerCase().startsWith(issuer.toLowerCase() + ':')) {
    name = name.slice(issuer.length + 1).trim();
  }
  let algorithm;
  if (e.algorithm === 0 || e.algorithm === 1) algorithm = 'SHA1';
  else if (e.algorithm === 2) algorithm = 'SHA256';
  else if (e.algorithm === 3) algorithm = 'SHA512';
  else throw new Error('unsupported_algorithm');
  const type = e.type === 1 ? 'hotp' : 'totp';
  return normalizeAccount({
    type,
    issuer,
    label: name,
    secret: base32Encode(e.secret),
    algorithm,
    digits: e.digits === 2 ? 8 : 6,
    period: 30,
    counter: type === 'hotp' ? e.counter : 0,
  });
}

/**
 * Parse one otpauth-migration:// URI.
 * Returns {accounts, errors, meta}; throws only when the URI itself is unusable.
 */
export function parseMigrationUri(uri) {
  const bytes = b64decode(extractData(uri));
  const payload = decodeMigrationPayload(bytes);
  const accounts = [];
  const errors = [];
  payload.entries.forEach((e, i) => {
    try {
      accounts.push(entryToAccount(e));
    } catch (err) {
      errors.push(`migration entry ${i + 1}: ${err.message}`);
    }
  });
  const { version, batchSize, batchIndex, batchId } = payload;
  return { accounts, errors, meta: { version, batchSize, batchIndex, batchId } };
}

/**
 * Build otpauth-migration:// URIs for the given accounts, `batchSize` accounts per URI.
 * Steam accounts, non-30s periods and digit counts other than 6/8 cannot be represented and are skipped.
 * Returns {uris: string[], skipped: [{account, reason}]}.
 */
export function buildMigrationUris(accounts, { batchSize = 10, batchId } = {}) {
  const size = Math.max(1, Math.floor(batchSize) || 10);
  const skipped = [];
  const entries = [];
  for (const a of accounts) {
    if (a.type === 'steam') {
      skipped.push({ account: a, reason: 'steam_unsupported' });
    } else if (a.type !== 'hotp' && (a.period || 30) !== 30) {
      skipped.push({ account: a, reason: 'period_unsupported' });
    } else if (a.digits !== 6 && a.digits !== 8) {
      skipped.push({ account: a, reason: 'digits_unsupported' });
    } else {
      entries.push({
        secret: base32Decode(a.secret),
        name: a.issuer ? `${a.issuer}:${a.label || a.issuer}` : a.label || 'Account',
        issuer: a.issuer || '',
        algorithm: { SHA1: 1, SHA256: 2, SHA512: 3 }[a.algorithm] || 1,
        digits: a.digits === 8 ? 2 : 1,
        type: a.type === 'hotp' ? 1 : 2,
        counter: a.counter || 0,
      });
    }
  }
  const id = batchId ?? crypto.getRandomValues(new Uint32Array(1))[0] & 0x7fffffff;
  const batches = Math.ceil(entries.length / size);
  const uris = [];
  for (let i = 0; i < batches; i++) {
    const bytes = encodeMigrationPayload({
      entries: entries.slice(i * size, (i + 1) * size),
      version: 1,
      batchSize: batches,
      batchIndex: i,
      batchId: id,
    });
    uris.push('otpauth-migration://offline?data=' + encodeURIComponent(b64encode(bytes)));
  }
  return { uris, skipped };
}
