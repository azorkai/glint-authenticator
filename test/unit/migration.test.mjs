import test from 'node:test';
import assert from 'node:assert/strict';
import { base32Encode } from '../../src/lib/base32.js';
import { normalizeAccount } from '../../src/lib/account.js';
import { b64decode } from '../../src/lib/crypto-box.js';
import { parseMigrationUri, buildMigrationUris } from '../../src/lib/migration.js';

const SECRET = 'JBSWY3DPEHPK3PXP'; // bytes 48 65 6c 6c 6f 21 de ad be ef

// Assembled by hand (not by our encoder):
// 0a 35 [OtpParameters: 0a 0a <secret> 12 18 "Example:alice@google.com" 1a 07 "Example" 20 01 28 01 30 02]
// 10 01 (version) 18 01 (batch_size) 20 00 (batch_index) 28 d7b349 (batch_id)
const GOOGLE_SAMPLE = 'CjUKCkhlbGxvId6tvu8SGEV4YW1wbGU6YWxpY2VAZ29vZ2xlLmNvbRoHRXhhbXBsZSABKAEwAhABGAEgACjXs0k=';

test('decodes a hand-assembled Google Authenticator export', () => {
  const uri = `otpauth-migration://offline?data=${encodeURIComponent(GOOGLE_SAMPLE)}`;
  const { accounts, errors, meta } = parseMigrationUri(uri);
  assert.deepEqual(errors, []);
  assert.equal(accounts.length, 1);
  const a = accounts[0];
  assert.equal(a.secret, SECRET);
  assert.equal(a.issuer, 'Example');
  assert.equal(a.label, 'alice@google.com'); // issuer prefix stripped from name
  assert.equal(a.type, 'totp');
  assert.equal(a.algorithm, 'SHA1');
  assert.equal(a.digits, 6);
  assert.deepEqual(meta, { version: 1, batchSize: 1, batchIndex: 0, batchId: 1202647 });
});

test('splits "Issuer:label" when the issuer field is empty', () => {
  // OtpParameters without field 3, name "GitHub:bob"
  const bytes = [
    0x0a, 0x0a, 0x48, 0x65, 0x6c, 0x6c, 0x6f, 0x21, 0xde, 0xad, 0xbe, 0xef,
    0x12, 0x0a, ...new TextEncoder().encode('GitHub:bob'),
    0x20, 0x02, 0x28, 0x02, 0x30, 0x01, 0x38, 0x07, // SHA256, 8 digits, HOTP, counter 7
  ];
  const payload = Uint8Array.from([0x0a, bytes.length, ...bytes]);
  const data = btoa(String.fromCharCode(...payload));
  const { accounts } = parseMigrationUri(`otpauth-migration://offline?data=${encodeURIComponent(data)}`);
  assert.equal(accounts[0].issuer, 'GitHub');
  assert.equal(accounts[0].label, 'bob');
  assert.equal(accounts[0].type, 'hotp');
  assert.equal(accounts[0].algorithm, 'SHA256');
  assert.equal(accounts[0].digits, 8);
  assert.equal(accounts[0].counter, 7);
});

test('data parameter: percent-encoded, raw "+", "+" turned into space', () => {
  // Secret bytes chosen so the base64 payload contains both "+" and "/" (try 3 alignments).
  let acc, uri;
  for (let pad = 0; pad < 3; pad++) {
    const fbefbe = [0xfb, 0xef, 0xbe, 0xfb, 0xef, 0xbe];
    const bytes = Uint8Array.from([...new Array(pad).fill(0), ...fbefbe, ...new Array(6).fill(0xff), 1, 2, 3, 4]);
    acc = normalizeAccount({ issuer: 'Plus', label: 'slash', secret: base32Encode(bytes) });
    uri = buildMigrationUris([acc]).uris[0];
    if (/%2B/.test(uri)) break;
  }
  const uris = [uri];
  const encoded = uri.split('data=')[1];
  assert.match(encoded, /%2B/);
  assert.match(encoded, /%2F/);
  const raw = decodeURIComponent(encoded);
  const variants = [
    uris[0], // percent-encoded
    `otpauth-migration://offline?data=${raw}`, // raw base64 with "+" and "/"
    `otpauth-migration://offline?data=${raw.replace(/\+/g, ' ')}`, // "+" became space
    `otpauth-migration://offline?data=${raw.replace(/\+/g, '%20')}`,
    `otpauth-migration://offline?data=${raw.replace(/\+/g, '-').replace(/\//g, '_')}&extra=1`, // url-safe
  ];
  for (const v of variants) {
    const r = parseMigrationUri(v);
    assert.equal(r.accounts.length, 1, v);
    assert.equal(r.accounts[0].secret, acc.secret, v);
  }
});

test('encode -> decode round trip with batching', () => {
  const list = [];
  for (let i = 0; i < 25; i++) {
    list.push(
      normalizeAccount({
        type: i % 5 === 0 ? 'hotp' : 'totp',
        issuer: i % 3 === 0 ? '' : `Issuer ${i}`,
        label: `user${i}@example.com`,
        secret: base32Encode(Uint8Array.from({ length: 20 }, (_, j) => (i * 13 + j * 7) & 0xff)),
        algorithm: ['SHA1', 'SHA256', 'SHA512'][i % 3],
        digits: i % 2 ? 8 : 6,
        counter: i % 5 === 0 ? i * 1000 : 0,
      })
    );
  }
  const { uris, skipped } = buildMigrationUris(list, { batchSize: 10, batchId: 99 });
  assert.equal(skipped.length, 0);
  assert.equal(uris.length, 3);
  const back = [];
  uris.forEach((u, i) => {
    const r = parseMigrationUri(u);
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.meta, { version: 1, batchSize: 3, batchIndex: i, batchId: 99 });
    back.push(...r.accounts);
  });
  assert.equal(back.length, list.length);
  list.forEach((a, i) => {
    const b = back[i];
    for (const k of ['type', 'issuer', 'label', 'secret', 'algorithm', 'digits', 'period', 'counter']) {
      assert.equal(b[k], a[k], `${k} #${i}`);
    }
  });
});

test('steam, odd periods and odd digits are skipped and reported', () => {
  const mk = (extra) => normalizeAccount({ issuer: 'X', label: 'y', secret: SECRET, ...extra });
  const keep = mk({});
  const steam = mk({ type: 'steam' });
  const period60 = mk({ period: 60 });
  const digits7 = mk({ digits: 7 });
  const { uris, skipped } = buildMigrationUris([keep, steam, period60, digits7]);
  assert.equal(uris.length, 1);
  assert.deepEqual(
    skipped.map((s) => [s.account, s.reason]),
    [
      [steam, 'steam_unsupported'],
      [period60, 'period_unsupported'],
      [digits7, 'digits_unsupported'],
    ]
  );
  assert.equal(parseMigrationUri(uris[0]).accounts.length, 1);
  assert.deepEqual(buildMigrationUris([]), { uris: [], skipped: [] });
});

test('bad input is reported, not swallowed', () => {
  assert.throws(() => parseMigrationUri('otpauth-migration://offline'), /invalid_migration_uri/);
  assert.throws(() => parseMigrationUri('otpauth-migration://offline?x=1'), /missing_data/);
  assert.throws(() => parseMigrationUri('otpauth-migration://offline?data=Cj'), /truncated|invalid/);
  // MD5 algorithm (4) is not supported
  const params = [0x0a, 0x0a, ...b64decode("SGVsbG8h3q2+7w=="), 0x20, 0x04];
  const payload = Uint8Array.from([0x0a, params.length, ...params]);
  const data = btoa(String.fromCharCode(...payload));
  const r = parseMigrationUri(`otpauth-migration://offline?data=${encodeURIComponent(data)}`);
  assert.equal(r.accounts.length, 0);
  assert.match(r.errors[0], /unsupported_algorithm/);
});
