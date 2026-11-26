import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAccount, buildOtpauthUri } from '../../src/lib/account.js';
import { importFromText, mergeAccounts } from '../../src/lib/importers.js';
import { exportGlintJson, exportOtpauthText, exportAegisJson } from '../../src/lib/exporters.js';
import { buildMigrationUris } from '../../src/lib/migration.js';

const S1 = 'JBSWY3DPEHPK3PXP';
const S2 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const S3 = 'MFRGGZDFMZTWQ2LKNNWG23TPOBYXE43U';

const pick = (a) => ({ type: a.type, issuer: a.issuer, label: a.label, secret: a.secret });

test('otpauth lines found anywhere in free text', async () => {
  const text = `Some notes
    my github: otpauth://totp/GitHub:alice?secret=${S1}&issuer=GitHub, and
    "otpauth://hotp/Bank:bob?secret=${S2}&counter=5"
    broken: otpauth://totp/Bad?secret=!!!
    dup: otpauth://totp/GitHub:alice?secret=${S1}&issuer=GitHub`;
  const r = await importFromText(text);
  assert.equal(r.format, 'otpauth');
  assert.equal(r.accounts.length, 2);
  assert.equal(r.accounts[1].type, 'hotp');
  assert.equal(r.accounts[1].counter, 5);
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /invalid_secret/);
});

test('migration URIs (also several in one text)', async () => {
  const accs = [
    normalizeAccount({ issuer: 'A', label: 'one', secret: S1 }),
    normalizeAccount({ issuer: 'B', label: 'two', secret: S2, digits: 8 }),
    normalizeAccount({ issuer: 'C', label: 'three', secret: S3 }),
  ];
  const { uris } = buildMigrationUris(accs, { batchSize: 2 });
  assert.equal(uris.length, 2);
  const r = await importFromText(uris.join('\n'));
  assert.equal(r.format, 'migration');
  assert.deepEqual(r.accounts.map(pick), accs.map(pick));
  const mixed = await importFromText(`${uris[0]}\n${buildOtpauthUri(accs[2])}`);
  assert.equal(mixed.format, 'mixed');
  assert.equal(mixed.accounts.length, 3);
});

test('Glint plain backup', async () => {
  const accs = [normalizeAccount({ issuer: 'G', label: 'x', secret: S1, pinned: true, tags: ['work'] })];
  const r = await importFromText(await exportGlintJson(accs));
  assert.equal(r.format, 'glint');
  assert.equal(r.accounts[0].id, accs[0].id);
  assert.equal(r.accounts[0].pinned, true);
  assert.deepEqual(r.accounts[0].tags, ['work']);
});

test('Glint encrypted backup: needs password, wrong password, success', async () => {
  const accs = [normalizeAccount({ issuer: 'G', label: 'x', secret: S1 })];
  const text = await exportGlintJson(accs, { password: 'pw', iterations: 1000 });
  const parsed = JSON.parse(text);
  assert.equal(parsed.encrypted, true);
  assert.equal(parsed.kdf.iterations, 1000);
  assert.ok(!text.includes(S1));

  const none = await importFromText(text);
  assert.equal(none.needsPassword, true);
  assert.deepEqual(none.accounts, []);
  const bad = await importFromText(text, { password: 'nope' });
  assert.deepEqual(bad.errors, ['wrong_password']);
  assert.equal(bad.needsPassword, true);
  const ok = await importFromText(text, { password: 'pw' });
  assert.equal(ok.format, 'glint');
  assert.equal(ok.needsPassword, undefined);
  assert.deepEqual(ok.accounts.map(pick), accs.map(pick));
});

test('Aegis plain JSON (totp, hotp, steam) and exporter round trip', async () => {
  const json = {
    version: 1,
    header: { slots: null, params: null },
    db: {
      version: 2,
      entries: [
        { type: 'totp', uuid: 'u1', name: 'alice', issuer: 'GitHub', favorite: true,
          info: { secret: S1, algo: 'SHA256', digits: 8, period: 60 } },
        { type: 'hotp', name: 'bob', issuer: 'Bank', info: { secret: S2, algo: 'SHA1', digits: 6, counter: 9 } },
        { type: 'steam', name: 'gamer', issuer: 'Steam', info: { secret: S3, algo: 'SHA1', digits: 5, period: 30 } },
        { type: 'yandex', name: 'ru', issuer: 'Ya', info: { secret: S1 } },
      ],
    },
  };
  const r = await importFromText(JSON.stringify(json));
  assert.equal(r.format, 'aegis');
  assert.equal(r.accounts.length, 3);
  assert.equal(r.errors.length, 1);
  const [a, b, c] = r.accounts;
  assert.deepEqual([a.issuer, a.label, a.algorithm, a.digits, a.period, a.pinned], ['GitHub', 'alice', 'SHA256', 8, 60, true]);
  assert.deepEqual([b.type, b.counter], ['hotp', 9]);
  assert.deepEqual([c.type, c.digits], ['steam', 5]);

  const exported = JSON.parse(exportAegisJson(r.accounts));
  assert.equal(exported.db.version, 2);
  assert.equal(exported.db.entries[2].type, 'steam');
  assert.match(exported.db.entries[0].uuid, /^[0-9a-f-]{36}$/);
  const again = await importFromText(JSON.stringify(exported));
  assert.deepEqual(again.accounts.map(pick), r.accounts.map(pick));
  assert.equal(again.accounts[0].period, 60);
  assert.equal(again.accounts[1].counter, 9);
});

test('Aegis encrypted vault', async () => {
  const r = await importFromText(
    JSON.stringify({ version: 1, header: { slots: [{}], params: {} }, db: 'ZW5jcnlwdGVk' })
  );
  assert.deepEqual(r.accounts, []);
  assert.deepEqual(r.errors, ['aegis_encrypted']);
});

test('2FAS plain and encrypted', async () => {
  const plain = {
    schemaVersion: 4,
    services: [
      { name: 'Example', secret: S1, otp: { account: 'alice', issuer: 'Example Inc', digits: 6, period: 30, algorithm: 'SHA1', tokenType: 'TOTP' } },
      { name: 'Bank', secret: S2, otp: { account: 'bob', digits: 8, algorithm: 'SHA512', tokenType: 'HOTP', counter: 4 } },
      { name: 'Broken', secret: 'x', otp: {} },
    ],
  };
  const r = await importFromText(JSON.stringify(plain));
  assert.equal(r.format, '2fas');
  assert.equal(r.accounts.length, 2);
  assert.equal(r.errors.length, 1);
  assert.deepEqual([r.accounts[0].issuer, r.accounts[0].label], ['Example Inc', 'alice']);
  assert.deepEqual([r.accounts[1].issuer, r.accounts[1].type, r.accounts[1].counter, r.accounts[1].algorithm], ['Bank', 'hotp', 4, 'SHA512']);

  const enc = await importFromText(JSON.stringify({ services: [], servicesEncrypted: 'abc:def:ghi', schemaVersion: 4 }));
  assert.deepEqual(enc.errors, ['twofas_encrypted']);
});

test('andOTP JSON array', async () => {
  const arr = [
    { secret: S1, issuer: 'GitHub', label: 'alice', digits: 6, type: 'TOTP', algorithm: 'SHA1', period: 30, tags: ['dev'] },
    { secret: S2, issuer: 'Steam', label: 'gamer', digits: 5, type: 'STEAM', algorithm: 'SHA1', period: 30 },
    { secret: S3, issuer: 'Old', label: 'hw', digits: 6, type: 'MOTP', algorithm: 'SHA1' },
  ];
  const r = await importFromText(JSON.stringify(arr));
  assert.equal(r.format, 'andotp');
  assert.equal(r.accounts.length, 2);
  assert.equal(r.errors.length, 1);
  assert.deepEqual(r.accounts[0].tags, ['dev']);
  assert.equal(r.accounts[1].type, 'steam');
});

test('Bitwarden JSON (uri, plain base32, steam://)', async () => {
  const bw = {
    encrypted: false,
    items: [
      { name: 'Site A', login: { username: 'alice', totp: `otpauth://totp/Other:zed?secret=${S1}&issuer=Other` } },
      { name: 'Site B', login: { username: 'bob', totp: S2.toLowerCase().replace(/(.{4})/g, '$1 ').trim() } },
      { name: 'Steam', login: { username: 'gamer', totp: `steam://${S3}` } },
      { name: 'No totp', login: { username: 'x', totp: null } },
      { name: 'Note', type: 2 },
      { name: 'Bad', login: { username: 'bad', totp: 'zzz' } },
    ],
  };
  const r = await importFromText(JSON.stringify(bw));
  assert.equal(r.format, 'bitwarden');
  assert.equal(r.accounts.length, 3);
  assert.equal(r.errors.length, 1);
  assert.deepEqual([r.accounts[0].issuer, r.accounts[0].label], ['Other', 'zed']);
  assert.deepEqual([r.accounts[1].issuer, r.accounts[1].label, r.accounts[1].secret], ['Site B', 'bob', S2]);
  assert.deepEqual([r.accounts[2].type, r.accounts[2].issuer, r.accounts[2].label], ['steam', 'Steam', 'gamer']);
});

test('unknown JSON: deep search for otpauth strings', async () => {
  const doc = { meta: { v: 1 }, deep: { list: [{ x: `otpauth://totp/Deep:me?secret=${S1}` }, 'nothing'], more: [[`otpauth://totp/Deeper:you?secret=${S2}`]] } };
  const r = await importFromText(JSON.stringify(doc));
  assert.equal(r.format, 'generic');
  assert.deepEqual(r.accounts.map((a) => a.issuer), ['Deep', 'Deeper']);
});

test('rejects plain secrets, garbage and empty input without throwing', async () => {
  for (const text of ['', '   ', S1, 'hello world', '{"a":', '{"nothing":true}', '[]', 'null', '42']) {
    const r = await importFromText(text);
    assert.deepEqual(r.accounts, [], JSON.stringify(text));
    assert.ok(r.errors.length > 0, JSON.stringify(text));
  }
  assert.equal((await importFromText(S1)).format, 'unknown');
  const nonString = await importFromText(undefined);
  assert.deepEqual(nonString.accounts, []);
});

test('duplicates inside one import are collapsed', async () => {
  const uri = `otpauth://totp/A:b?secret=${S1}`;
  const r = await importFromText(`${uri}\n${uri}\n${uri.toLowerCase().replace(S1.toLowerCase(), S1)}`);
  assert.equal(r.accounts.length, 1);
});

test('otpauth text exporter round trip', async () => {
  const accs = [
    normalizeAccount({ issuer: 'A B', label: 'a+b@x.com', secret: S1 }),
    normalizeAccount({ type: 'steam', issuer: 'Steam', label: 'g', secret: S2 }),
    normalizeAccount({ type: 'hotp', issuer: 'H', label: 'h', secret: S3, counter: 3 }),
  ];
  const text = exportOtpauthText(accs);
  assert.equal(text.split('\n').length, 3);
  const r = await importFromText(text);
  assert.deepEqual(r.accounts.map(pick), accs.map(pick));
});

test('mergeAccounts', () => {
  const a = normalizeAccount({ issuer: 'A', label: 'one', secret: S1 });
  const b = normalizeAccount({ issuer: 'B', label: 'two', secret: S2 });
  const dupOfA = normalizeAccount({ issuer: 'a', label: 'ONE', secret: S1 });
  const sameIdNew = { ...normalizeAccount({ issuer: 'C', label: 'three', secret: S3 }), id: a.id };
  const { merged, added, skipped } = mergeAccounts([a], [dupOfA, b, sameIdNew, { ...b }]);
  assert.equal(merged.length, 3);
  assert.deepEqual(added.map((x) => x.issuer), ['B', 'C']);
  assert.equal(skipped.length, 2);
  assert.equal(new Set(merged.map((x) => x.id)).size, 3); // id collision resolved
  assert.equal(merged[0], a);
});
