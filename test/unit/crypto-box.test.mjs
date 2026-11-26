import test from 'node:test';
import assert from 'node:assert/strict';
import {
  b64encode,
  b64decode,
  encryptJson,
  decryptJson,
  deriveKey,
  encryptWithKey,
  decryptWithKey,
  exportRawKey,
  importRawKey,
} from '../../src/lib/crypto-box.js';

const FAST = { iterations: 1000 };

test('b64 helpers round trip, accept url-safe and missing padding', () => {
  for (let len = 0; len < 70; len++) {
    const bytes = Uint8Array.from({ length: len }, (_, i) => (i * 91 + 17) & 0xff);
    assert.deepEqual(b64decode(b64encode(bytes)), bytes);
  }
  assert.equal(b64encode(Uint8Array.from([0xfb, 0xff])), '+/8=');
  assert.deepEqual(b64decode('-_8'), Uint8Array.from([0xfb, 0xff]));
  assert.throws(() => b64decode('a'), /invalid_base64/);
  assert.throws(() => b64decode('ab$d'), /invalid_base64/);
  const big = new Uint8Array(200000).fill(7);
  assert.equal(b64decode(b64encode(big)).length, 200000);
});

test('encryptJson / decryptJson round trip and box shape', async () => {
  const obj = { hello: 'wörld', list: [1, 2, 3] };
  const box = await encryptJson(obj, 'pässword', FAST);
  assert.equal(box.kdf.name, 'PBKDF2');
  assert.equal(box.kdf.hash, 'SHA-256');
  assert.equal(box.kdf.iterations, 1000);
  assert.equal(typeof box.kdf.salt, 'string');
  assert.equal(box.cipher.name, 'AES-GCM');
  assert.equal(b64decode(box.cipher.iv).length, 12);
  assert.deepEqual(await decryptJson(box, 'pässword'), obj);
  // Two encryptions of the same data differ (random salt + iv).
  const box2 = await encryptJson(obj, 'pässword', FAST);
  assert.notEqual(box.data, box2.data);
});

test('default iteration count is 600000', async () => {
  // Do not run the full KDF here; check through the exported constant used as default.
  const { DEFAULT_ITERATIONS } = await import('../../src/lib/crypto-box.js');
  assert.equal(DEFAULT_ITERATIONS, 600000);
});

test('wrong password and tampering', async () => {
  const box = await encryptJson({ a: 1 }, 'right', FAST);
  await assert.rejects(decryptJson(box, 'wrong'), { message: 'wrong_password' });
  const bytes = b64decode(box.data);
  bytes[0] ^= 1;
  await assert.rejects(decryptJson({ ...box, data: b64encode(bytes) }, 'right'), {
    message: 'wrong_password',
  });
  await assert.rejects(decryptJson({}, 'right'), { message: 'invalid_box' });
  await assert.rejects(decryptJson({ ...box, kdf: { ...box.kdf, iterations: -5 } }, 'right'), {
    message: 'invalid_box',
  });
});

test('raw key export/import and key-based encryption', async () => {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey('pw', salt, 1000);
  const raw = await exportRawKey(key);
  assert.equal(b64decode(raw).length, 32);
  const key2 = await importRawKey(raw);
  assert.equal(await exportRawKey(key2), raw); // imported key stays extractable
  const sealed = await encryptWithKey(key, { x: [1, 2] });
  assert.deepEqual(await decryptWithKey(key2, sealed), { x: [1, 2] });
  const other = await deriveKey('other', salt, 1000);
  await assert.rejects(decryptWithKey(other, sealed), { message: 'wrong_password' });
  await assert.rejects(importRawKey(b64encode(new Uint8Array(5))), { message: 'invalid_key' });
});
