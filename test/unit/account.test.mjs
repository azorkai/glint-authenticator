import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeAccount,
  parseOtpauthUri,
  buildOtpauthUri,
  dedupeKey,
} from '../../src/lib/account.js';

const SECRET = 'JBSWY3DPEHPK3PXP';

test('parseOtpauthUri reads issuer prefix, params and percent-encoding', () => {
  const a = parseOtpauthUri(
    `otpauth://totp/Acme%20Corp:alice%40example.com?secret=${SECRET}&algorithm=SHA256&digits=8&period=60`
  );
  assert.equal(a.type, 'totp');
  assert.equal(a.issuer, 'Acme Corp');
  assert.equal(a.label, 'alice@example.com');
  assert.equal(a.algorithm, 'SHA256');
  assert.equal(a.digits, 8);
  assert.equal(a.period, 60);
});

test('issuer param wins over path prefix; missing issuer comes from prefix', () => {
  const a = parseOtpauthUri(`otpauth://totp/Old:bob?secret=${SECRET}&issuer=New`);
  assert.equal(a.issuer, 'New');
  assert.equal(a.label, 'bob');
  const b = parseOtpauthUri(`otpauth://totp/Prefix:carol?secret=${SECRET}`);
  assert.equal(b.issuer, 'Prefix');
});

test('invalid URIs throw', () => {
  assert.throws(() => parseOtpauthUri('https://example.com'), /invalid_uri/);
  assert.throws(() => parseOtpauthUri('otpauth://totp/x?secret=!!'), /invalid_secret/);
});

test('build/parse round trip (totp, hotp, special characters)', () => {
  const cases = [
    normalizeAccount({ issuer: 'Acme Corp & Co', label: 'alice+tag@example.com', secret: SECRET }),
    normalizeAccount({ type: 'hotp', issuer: 'Bank', label: 'bob', secret: SECRET, counter: 42, digits: 8 }),
    normalizeAccount({ issuer: '', label: 'only label', secret: SECRET, algorithm: 'SHA512', period: 45 }),
    normalizeAccount({ issuer: 'Ünïcödé', label: 'ça va?/x', secret: SECRET }),
  ];
  for (const a of cases) {
    const b = parseOtpauthUri(buildOtpauthUri(a));
    for (const k of ['type', 'issuer', 'label', 'secret', 'algorithm', 'digits', 'period', 'counter']) {
      assert.equal(b[k], a[k], `${k} of ${a.label}`);
    }
  }
});

test('steam round trip', () => {
  const a = normalizeAccount({ type: 'steam', issuer: 'Steam', label: 'gamer', secret: SECRET });
  const uri = buildOtpauthUri(a);
  assert.match(uri, /encoder=steam/);
  const b = parseOtpauthUri(uri);
  assert.equal(b.type, 'steam');
  assert.equal(b.digits, 5);
  assert.equal(b.secret, SECRET);
});

test('dedupeKey ignores case of issuer and label', () => {
  const a = normalizeAccount({ issuer: 'GitHub', label: 'Alice', secret: SECRET });
  const b = normalizeAccount({ issuer: 'github', label: 'alice', secret: SECRET });
  assert.equal(dedupeKey(a), dedupeKey(b));
});
