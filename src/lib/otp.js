// HOTP (RFC 4226), TOTP (RFC 6238) and Steam Guard codes using WebCrypto.
import { base32Decode } from './base32.js';

const subtle = globalThis.crypto.subtle;
const STEAM_ALPHABET = '23456789BCDFGHJKMNPQRTVWXY';
const HASHES = { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA512: 'SHA-512' };

const keyCache = new Map();

async function importKey(secret, algorithm) {
  const cacheKey = algorithm + ':' + secret;
  let key = keyCache.get(cacheKey);
  if (!key) {
    key = await subtle.importKey(
      'raw',
      base32Decode(secret),
      { name: 'HMAC', hash: HASHES[algorithm] || 'SHA-1' },
      false,
      ['sign']
    );
    if (keyCache.size > 500) keyCache.clear();
    keyCache.set(cacheKey, key);
  }
  return key;
}

function counterBytes(counter) {
  const buf = new ArrayBuffer(8);
  const view = new DataView(buf);
  const c = BigInt(Math.floor(counter));
  view.setUint32(0, Number((c >> 32n) & 0xffffffffn));
  view.setUint32(4, Number(c & 0xffffffffn));
  return buf;
}

async function truncatedInt(secret, algorithm, counter) {
  const key = await importKey(secret, algorithm);
  const mac = new Uint8Array(await subtle.sign('HMAC', key, counterBytes(counter)));
  const offset = mac[mac.length - 1] & 0x0f;
  return (
    ((mac[offset] & 0x7f) << 24) |
    (mac[offset + 1] << 16) |
    (mac[offset + 2] << 8) |
    mac[offset + 3]
  );
}

export async function hotp(secret, counter, { algorithm = 'SHA1', digits = 6 } = {}) {
  const bin = await truncatedInt(secret, algorithm, counter);
  return String(bin % 10 ** digits).padStart(digits, '0');
}

export async function steam(secret, counter) {
  let bin = await truncatedInt(secret, 'SHA1', counter);
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += STEAM_ALPHABET[bin % STEAM_ALPHABET.length];
    bin = Math.floor(bin / STEAM_ALPHABET.length);
  }
  return code;
}

export function timeCounter(period = 30, now = Date.now()) {
  return Math.floor(now / 1000 / period);
}

export function remainingSeconds(period = 30, now = Date.now()) {
  const sec = now / 1000;
  return period - (sec % period);
}

/** Generate the current code for an account object. */
export async function generateCode(account, now = Date.now()) {
  const period = account.period || 30;
  switch (account.type) {
    case 'hotp':
      return hotp(account.secret, account.counter || 0, account);
    case 'steam':
      return steam(account.secret, timeCounter(period, now));
    default:
      return hotp(account.secret, timeCounter(period, now), account);
  }
}

/** Code for the next time window (TOTP/Steam only). */
export async function generateNextCode(account, now = Date.now()) {
  if (account.type === 'hotp') return null;
  return generateCode(account, now + (account.period || 30) * 1000);
}
