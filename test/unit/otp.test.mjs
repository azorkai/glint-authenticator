import test from 'node:test';
import assert from 'node:assert/strict';
import { base32Encode, base32Decode, isValidBase32 } from '../../src/lib/base32.js';
import { hotp, generateCode } from '../../src/lib/otp.js';

const enc = new TextEncoder();
const SECRETS = {
  SHA1: base32Encode(enc.encode('12345678901234567890')),
  SHA256: base32Encode(enc.encode('12345678901234567890123456789012')),
  SHA512: base32Encode(
    enc.encode('1234567890123456789012345678901234567890123456789012345678901234')
  ),
};

// RFC 6238 appendix B (8 digits).
const TOTP_VECTORS = [
  [59, '94287082', '46119246', '90693936'],
  [1111111109, '07081804', '68084774', '25091201'],
  [1111111111, '14050471', '67062674', '99943326'],
  [1234567890, '89005924', '91819424', '93441116'],
  [2000000000, '69279037', '90698825', '38618901'],
  [20000000000, '65353130', '77737706', '47863826'],
];

test('RFC 6238 TOTP vectors (SHA1, SHA256, SHA512)', async () => {
  for (const [time, sha1, sha256, sha512] of TOTP_VECTORS) {
    const expected = { SHA1: sha1, SHA256: sha256, SHA512: sha512 };
    for (const algorithm of Object.keys(expected)) {
      const code = await generateCode(
        { type: 'totp', secret: SECRETS[algorithm], algorithm, digits: 8, period: 30 },
        time * 1000
      );
      assert.equal(code, expected[algorithm], `${algorithm} at t=${time}`);
    }
  }
});

test('RFC 4226 HOTP vectors (counter 0-9)', async () => {
  const expected = [
    '755224', '287082', '359152', '969429', '338314',
    '254676', '287922', '162583', '399871', '520489',
  ];
  for (let counter = 0; counter < expected.length; counter++) {
    assert.equal(await hotp(SECRETS.SHA1, counter, { digits: 6 }), expected[counter]);
  }
  const acc = { type: 'hotp', secret: SECRETS.SHA1, algorithm: 'SHA1', digits: 6, counter: 3 };
  assert.equal(await generateCode(acc), '969429');
});

test('base32 round trip', () => {
  assert.equal(base32Encode(enc.encode('foobar')), 'MZXW6YTBOI');
  assert.equal(new TextDecoder().decode(base32Decode('MZXW6YTBOI======')), 'foobar');
  for (let len = 1; len <= 40; len++) {
    const bytes = new Uint8Array(len).map((_, i) => (i * 37 + len * 11) & 0xff);
    assert.deepEqual(base32Decode(base32Encode(bytes)), bytes, `len ${len}`);
  }
  assert.equal(isValidBase32('jbsw y3dp-ehpk 3pxp'), true);
  assert.equal(isValidBase32('not*base32!'), false);
});
