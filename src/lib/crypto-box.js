// Password-based encryption helpers (PBKDF2-SHA256 -> AES-GCM 256) built on WebCrypto only.
// Works in extension pages, MV3 service workers and Node 20+.

const subtle = globalThis.crypto.subtle;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const DEFAULT_ITERATIONS = 600000;
const MAX_ITERATIONS = 10_000_000;

/** Standard base64 encode (chunked so large buffers do not overflow the call stack). */
export function b64encode(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < data.length; i += 0x8000) {
    s += String.fromCharCode.apply(null, data.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

/** Tolerant base64 decode: accepts url-safe alphabet, whitespace and missing padding. */
export function b64decode(str) {
  let s = String(str ?? '')
    .replace(/\s+/g, '')
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .replace(/=+$/, '');
  if (s.length % 4 === 1 || /[^A-Za-z0-9+/]/.test(s)) throw new Error('invalid_base64');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Derive an extractable AES-GCM 256 key from a password. */
export async function deriveKey(password, saltBytes, iterations = DEFAULT_ITERATIONS) {
  const material = await subtle.importKey(
    'raw',
    encoder.encode(String(password ?? '')),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes, iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
}

/** Export a key as base64 raw bytes. */
export async function exportRawKey(key) {
  return b64encode(new Uint8Array(await subtle.exportKey('raw', key)));
}

/** Import a raw AES-GCM 256 key (base64 string or bytes). Extractable so it can be exported again. */
export async function importRawKey(raw) {
  const bytes = typeof raw === 'string' ? b64decode(raw) : new Uint8Array(raw);
  if (bytes.length !== 32) throw new Error('invalid_key');
  return subtle.importKey('raw', bytes, { name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt',
  ]);
}

/** Encrypt a JSON-serializable value with an already derived key. Returns {iv, data} (base64). */
export async function encryptWithKey(key, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = encoder.encode(JSON.stringify(obj));
  const cipher = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  return { iv: b64encode(iv), data: b64encode(cipher) };
}

/** Decrypt {iv, data}. Throws Error('wrong_password') when authentication fails. */
export async function decryptWithKey(key, { iv, data }) {
  let plain;
  try {
    plain = await subtle.decrypt({ name: 'AES-GCM', iv: b64decode(iv) }, key, b64decode(data));
  } catch {
    throw new Error('wrong_password');
  }
  try {
    return JSON.parse(decoder.decode(plain));
  } catch {
    throw new Error('invalid_box');
  }
}

/** Encrypt with a password. `iterations` can be lowered (tests only). */
export async function encryptJson(obj, password, { iterations = DEFAULT_ITERATIONS } = {}) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(password, salt, iterations);
  const { iv, data } = await encryptWithKey(key, obj);
  return {
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: b64encode(salt) },
    cipher: { name: 'AES-GCM', iv },
    data,
  };
}

/** Decrypt a box made by encryptJson. Throws Error('wrong_password') or Error('invalid_box'). */
export async function decryptJson(box, password) {
  const kdf = box && box.kdf;
  if (
    !kdf ||
    kdf.name !== 'PBKDF2' ||
    kdf.hash !== 'SHA-256' ||
    !box.cipher ||
    box.cipher.name !== 'AES-GCM' ||
    typeof box.data !== 'string'
  ) {
    throw new Error('invalid_box');
  }
  const iterations = Number(kdf.iterations);
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > MAX_ITERATIONS) {
    throw new Error('invalid_box');
  }
  let salt;
  try {
    salt = b64decode(kdf.salt);
  } catch {
    throw new Error('invalid_box');
  }
  const key = await deriveKey(password, salt, iterations);
  return decryptWithKey(key, { iv: box.cipher.iv, data: box.data });
}
