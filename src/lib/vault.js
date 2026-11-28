// Vault persistence. Accounts live in storage.local, either as plain JSON or
// encrypted with AES-GCM using a key derived (PBKDF2) from the user's password.
// While unlocked, the derived key is kept in storage.session (memory only, cleared
// when the browser closes and never exposed to content scripts).
import { ext } from './browser.js';
import { normalizeAccount } from './account.js';
import {
  deriveKey,
  encryptWithKey,
  decryptWithKey,
  exportRawKey,
  importRawKey,
  b64encode,
  b64decode,
} from './crypto-box.js';

const VAULT = 'vault';
const SETTINGS = 'settings';
const SESSION_KEY = 'vaultKey';
const SESSION_ACTIVITY = 'lastActivity';
export const KDF_ITERATIONS = 600000;

export const DEFAULT_SETTINGS = {
  theme: 'auto', // auto | dark | light
  accent: 'amber', // amber | moss | sky | rose | graphite
  autoLockMinutes: 15, // 0 = never (only when the browser closes)
  autofill: 'suggest', // auto | suggest | off
  inlineIcon: true,
  hideCodes: false,
  showNextCode: true,
  copyOnFill: false,
  density: 'comfortable', // comfortable | compact
  siteIcons: true, // fetch logos from each service's own website
};

const local = () => ext.storage.local;
const session = () => ext.storage.session;

export async function getSettings() {
  const { [SETTINGS]: s } = await local().get(SETTINGS);
  return { ...DEFAULT_SETTINGS, ...(s || {}) };
}

export async function saveSettings(patch) {
  const next = { ...(await getSettings()), ...patch };
  await local().set({ [SETTINGS]: next });
  return next;
}

async function readVault() {
  const { [VAULT]: v } = await local().get(VAULT);
  return v || { version: 1, encrypted: false, accounts: [] };
}

async function sessionKey() {
  if (!session()) return null;
  const { [SESSION_KEY]: raw } = await session().get(SESSION_KEY);
  return raw ? importRawKey(raw) : null;
}

export async function touch() {
  if (session()) await session().set({ [SESSION_ACTIVITY]: Date.now() });
}

export async function getStatus() {
  const v = await readVault();
  if (!v.encrypted) return { encrypted: false, locked: false, count: v.accounts.length };
  const key = await sessionKey();
  return { encrypted: true, locked: !key };
}

export class LockedError extends Error {
  constructor() {
    super('locked');
    this.code = 'locked';
  }
}

export async function loadAccounts() {
  const v = await readVault();
  if (!v.encrypted) return (v.accounts || []).map(safeNormalize).filter(Boolean);
  const key = await sessionKey();
  if (!key) throw new LockedError();
  const payload = await decryptWithKey(key, { iv: v.iv, data: v.data });
  return (payload.accounts || []).map(safeNormalize).filter(Boolean);
}

function safeNormalize(a) {
  try {
    return normalizeAccount(a);
  } catch {
    return null;
  }
}

export async function saveAccounts(accounts) {
  const v = await readVault();
  const list = accounts.map(normalizeAccount);
  if (!v.encrypted) {
    await local().set({ [VAULT]: { version: 1, encrypted: false, accounts: list } });
    return;
  }
  const key = await sessionKey();
  if (!key) throw new LockedError();
  const box = await encryptWithKey(key, { accounts: list });
  await local().set({ [VAULT]: { ...v, iv: box.iv, data: box.data } });
}

export async function unlock(password) {
  const v = await readVault();
  if (!v.encrypted) return true;
  const key = await deriveKey(password, b64decode(v.kdf.salt), v.kdf.iterations);
  try {
    await decryptWithKey(key, { iv: v.iv, data: v.data });
  } catch {
    throw new Error('wrong_password');
  }
  await session().set({ [SESSION_KEY]: await exportRawKey(key), [SESSION_ACTIVITY]: Date.now() });
  return true;
}

export async function lock() {
  if (session()) await session().remove([SESSION_KEY, SESSION_ACTIVITY]);
}

/** Enable encryption or change the password. Vault must be unlocked. */
export async function setPassword(password) {
  if (!password || password.length < 6) throw new Error('weak_password');
  const accounts = await loadAccounts();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(password, salt, KDF_ITERATIONS);
  const box = await encryptWithKey(key, { accounts });
  await local().set({
    [VAULT]: {
      version: 1,
      encrypted: true,
      kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: KDF_ITERATIONS, salt: b64encode(salt) },
      iv: box.iv,
      data: box.data,
    },
  });
  await session().set({ [SESSION_KEY]: await exportRawKey(key), [SESSION_ACTIVITY]: Date.now() });
}

/** Store the vault unencrypted again. Vault must be unlocked. */
export async function removePassword() {
  const accounts = await loadAccounts();
  await local().set({ [VAULT]: { version: 1, encrypted: false, accounts } });
  await lock();
}

/** Called periodically by the background worker. */
export async function enforceAutoLock() {
  const settings = await getSettings();
  if (!settings.autoLockMinutes || !session()) return;
  const { [SESSION_ACTIVITY]: last, [SESSION_KEY]: key } = await session().get([SESSION_ACTIVITY, SESSION_KEY]);
  if (key && last && Date.now() - last > settings.autoLockMinutes * 60000) await lock();
}

export async function updateAccount(id, patch) {
  const accounts = await loadAccounts();
  const i = accounts.findIndex((a) => a.id === id);
  if (i === -1) return null;
  accounts[i] = normalizeAccount({ ...accounts[i], ...patch, id, updatedAt: Date.now() });
  await saveAccounts(accounts);
  return accounts[i];
}
