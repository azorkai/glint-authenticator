// Export accounts to portable formats. Pure functions; callers handle saving files.
import { buildOtpauthUri } from './account.js';
import { encryptJson } from './crypto-box.js';

/**
 * Glint backup as an indented JSON string.
 * With `password` the account list is encrypted: {format, version, encrypted: true, kdf, cipher, data}.
 * `iterations` lowers the PBKDF2 cost (tests only). Always returns a Promise.
 */
export async function exportGlintJson(list, { password, iterations } = {}) {
  // Cached logos are re-fetched on demand; keep backups small.
  const accounts = list.map(({ icon, iconAt, iconFrom, ...a }) => a);
  if (password) {
    const opts = iterations ? { iterations } : undefined;
    const box = await encryptJson({ accounts }, password, opts);
    return JSON.stringify({ format: 'glint', version: 1, encrypted: true, ...box }, null, 2);
  }
  return JSON.stringify(
    { format: 'glint', version: 1, exportedAt: new Date().toISOString(), accounts },
    null,
    2
  );
}

/** One otpauth:// URI per line. */
export function exportOtpauthText(accounts) {
  return accounts.map(buildOtpauthUri).join('\n');
}

/** Plain (unencrypted) Aegis vault: header version 1, db version 2. */
export function exportAegisJson(accounts) {
  const entries = accounts.map((a) => {
    const info = { secret: a.secret, algo: a.algorithm || 'SHA1', digits: a.digits || 6 };
    if (a.type === 'hotp') info.counter = a.counter || 0;
    else info.period = a.period || 30;
    if (a.type === 'steam') {
      info.algo = 'SHA1';
      info.digits = 5;
    }
    return {
      type: a.type,
      uuid: crypto.randomUUID(),
      name: a.label || a.issuer || '',
      issuer: a.issuer || '',
      note: '',
      favorite: !!a.pinned,
      icon: null,
      info,
      groups: [],
    };
  });
  return JSON.stringify(
    { version: 1, header: { slots: null, params: null }, db: { version: 2, entries, groups: [] } },
    null,
    2
  );
}
