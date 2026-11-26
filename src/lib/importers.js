// Import accounts from many backup / export formats. Pure functions, no I/O.
//
// importFromText(text, {password}) auto-detects the format and returns
//   {accounts, errors, format, needsPassword?}
// It never throws: problems are reported through `errors`.
import { dedupeKey, newId, normalizeAccount, parseOtpauthUri } from './account.js';
import { decryptJson } from './crypto-box.js';
import { parseMigrationUri } from './migration.js';

const OTPAUTH_RE = /otpauth:\/\/[^\s"'<>]+/gi;
const MIGRATION_RE = /otpauth-migration:\/\/[^\s"'<>]+/gi;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v) => (v == null ? '' : String(v));
const trimUri = (u) => u.replace(/[,;]+$/, '');

function makeCtx() {
  return { accounts: [], errors: [] };
}

function addAccount(ctx, where, build) {
  try {
    ctx.accounts.push(normalizeAccount(build()));
  } catch (e) {
    ctx.errors.push(`${where}: ${e.message}`);
  }
}

// ---------- text scanning (otpauth:// and otpauth-migration://) ----------

/** Scan arbitrary text for URIs. Returns the kinds found. */
function scanText(ctx, text) {
  const found = { otpauth: 0, migration: 0 };
  for (const raw of text.match(MIGRATION_RE) || []) {
    found.migration++;
    try {
      const r = parseMigrationUri(trimUri(raw));
      ctx.accounts.push(...r.accounts);
      ctx.errors.push(...r.errors);
    } catch (e) {
      ctx.errors.push(`migration uri ${found.migration}: ${e.message}`);
    }
  }
  for (const raw of text.match(OTPAUTH_RE) || []) {
    found.otpauth++;
    addAccount(ctx, `otpauth uri ${found.otpauth}`, () => parseOtpauthUri(trimUri(raw)));
  }
  return found;
}

function textFormat(found) {
  if (found.otpauth && found.migration) return 'mixed';
  if (found.migration) return 'migration';
  return 'otpauth';
}

// ---------- JSON based formats ----------

function importGlintAccounts(ctx, list) {
  if (!Array.isArray(list)) {
    ctx.errors.push('glint: accounts missing');
    return;
  }
  list.forEach((a, i) => addAccount(ctx, `glint account ${i + 1}`, () => a));
}

async function importGlint(obj, password) {
  const ctx = makeCtx();
  if (obj.encrypted) {
    if (!password) return { ...ctx, format: 'glint', needsPassword: true };
    try {
      const inner = await decryptJson(obj, password);
      importGlintAccounts(ctx, inner && inner.accounts);
    } catch (e) {
      ctx.errors.push(e.message);
      return { ...ctx, format: 'glint', needsPassword: e.message === 'wrong_password' ? true : undefined };
    }
    return { ...ctx, format: 'glint' };
  }
  importGlintAccounts(ctx, obj.accounts);
  return { ...ctx, format: 'glint' };
}

function importAegis(ctx, entries) {
  entries.forEach((e, i) => {
    const where = `aegis entry ${i + 1}`;
    if (!isObj(e) || !isObj(e.info)) return void ctx.errors.push(`${where}: invalid_entry`);
    const type = str(e.type).toLowerCase();
    if (!['totp', 'hotp', 'steam'].includes(type)) {
      return void ctx.errors.push(`${where}: unsupported_type ${type}`);
    }
    addAccount(ctx, where, () => ({
      type,
      issuer: e.issuer,
      label: e.name,
      secret: e.info.secret,
      algorithm: e.info.algo,
      digits: e.info.digits,
      period: e.info.period,
      counter: e.info.counter,
      pinned: !!e.favorite,
    }));
  });
}

function importTwoFas(ctx, services) {
  services.forEach((s, i) => {
    const where = `2fas service ${i + 1}`;
    if (!isObj(s)) return void ctx.errors.push(`${where}: invalid_entry`);
    const otp = isObj(s.otp) ? s.otp : {};
    const tokenType = str(otp.tokenType || 'TOTP').toUpperCase();
    if (!['TOTP', 'HOTP', 'STEAM'].includes(tokenType)) {
      return void ctx.errors.push(`${where}: unsupported_type ${tokenType}`);
    }
    addAccount(ctx, where, () => ({
      type: tokenType.toLowerCase(),
      issuer: otp.issuer || s.name,
      label: otp.account || otp.label,
      secret: s.secret,
      algorithm: otp.algorithm,
      digits: otp.digits,
      period: otp.period,
      counter: otp.counter,
    }));
  });
}

function importAndOtp(ctx, list) {
  list.forEach((e, i) => {
    const where = `andotp entry ${i + 1}`;
    if (!isObj(e)) return void ctx.errors.push(`${where}: invalid_entry`);
    const type = str(e.type || 'TOTP').toLowerCase();
    if (!['totp', 'hotp', 'steam'].includes(type)) {
      return void ctx.errors.push(`${where}: unsupported_type ${type}`);
    }
    addAccount(ctx, where, () => ({
      type,
      issuer: e.issuer,
      label: e.label,
      secret: e.secret,
      algorithm: e.algorithm,
      digits: e.digits,
      period: e.period,
      counter: e.counter,
      tags: Array.isArray(e.tags) ? e.tags : [],
    }));
  });
}

function importBitwarden(ctx, items) {
  items.forEach((item, i) => {
    const totp = isObj(item) && isObj(item.login) ? str(item.login.totp).trim() : '';
    if (!totp) return;
    const where = `bitwarden item ${i + 1}`;
    const name = str(item.name).trim();
    const username = str(item.login.username).trim();
    addAccount(ctx, where, () => {
      if (/^otpauth:\/\//i.test(totp)) {
        const a = parseOtpauthUri(totp);
        if (!a.issuer && name) a.issuer = name;
        if (!a.label && username) a.label = username;
        return a;
      }
      const steam = /^steam:\/\/(.+)$/i.exec(totp);
      return {
        type: steam ? 'steam' : 'totp',
        issuer: name,
        label: username,
        secret: steam ? steam[1] : totp,
      };
    });
  });
}

/** Deep-walk unknown JSON and collect URIs from every string. */
function collectStrings(value, out, depth = 0) {
  if (depth > 100) return;
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => collectStrings(v, out, depth + 1));
  else if (isObj(value)) Object.values(value).forEach((v) => collectStrings(v, out, depth + 1));
}

async function importJson(json, password) {
  const ctx = makeCtx();
  if (isObj(json) && json.format === 'glint') return importGlint(json, password);

  if (Array.isArray(json)) {
    if (json.length && json.every((e) => isObj(e) && 'secret' in e)) {
      importAndOtp(ctx, json);
      return { ...ctx, format: 'andotp' };
    }
  } else if (isObj(json)) {
    // Aegis backup: {version, header, db}. db is a string when the vault is encrypted.
    if ('db' in json && 'header' in json) {
      if (typeof json.db === 'string') {
        return { ...ctx, errors: ['aegis_encrypted'], format: 'aegis' };
      }
      if (isObj(json.db) && Array.isArray(json.db.entries)) {
        importAegis(ctx, json.db.entries);
        return { ...ctx, format: 'aegis' };
      }
    }
    if (Array.isArray(json.services) || typeof json.servicesEncrypted === 'string') {
      if (Array.isArray(json.services) && json.services.length) {
        importTwoFas(ctx, json.services);
        return { ...ctx, format: '2fas' };
      }
      if (typeof json.servicesEncrypted === 'string') {
        return { ...ctx, errors: ['twofas_encrypted'], format: '2fas' };
      }
      return { ...ctx, errors: ['no_accounts_found'], format: '2fas' };
    }
    if (Array.isArray(json.items) && (json.items.some((i) => isObj(i) && isObj(i.login)) || json.encrypted === false)) {
      importBitwarden(ctx, json.items);
      return { ...ctx, format: 'bitwarden' };
    }
    if (json.encrypted === true && ('encKeyValidation_DO_NOT_EDIT' in json || 'passwordProtected' in json)) {
      return { ...ctx, errors: ['bitwarden_encrypted'], format: 'bitwarden' };
    }
  }

  // Unknown JSON: look for URIs anywhere inside.
  const strings = [];
  collectStrings(json, strings);
  scanText(ctx, strings.join('\n'));
  return { ...ctx, format: 'generic' };
}

// ---------- entry point ----------

function dedupe(accounts) {
  const seen = new Set();
  return accounts.filter((a) => {
    const k = dedupeKey(a);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/**
 * Detect the format of `text` and import it.
 * Returns {accounts, errors, format, needsPassword?}. Never throws.
 */
export async function importFromText(text, { password } = {}) {
  try {
    const src = str(text).replace(/^﻿/, '').trim();
    if (!src) return { accounts: [], errors: ['empty'], format: 'unknown' };

    let result;
    if (src[0] === '{' || src[0] === '[') {
      let json;
      try {
        json = JSON.parse(src);
      } catch {
        json = undefined;
      }
      if (json !== undefined) result = await importJson(json, password);
    }
    if (!result) {
      const ctx = makeCtx();
      const found = scanText(ctx, src);
      result =
        found.otpauth || found.migration
          ? { ...ctx, format: textFormat(found) }
          : { ...ctx, errors: ['unrecognized_format'], format: 'unknown' };
    }

    const out = {
      accounts: dedupe(result.accounts),
      errors: result.errors,
      format: result.format,
    };
    if (result.needsPassword) out.needsPassword = true;
    if (!out.accounts.length && !out.errors.length && !out.needsPassword) out.errors.push('no_accounts_found');
    return out;
  } catch (e) {
    return { accounts: [], errors: [`import_failed: ${e.message}`], format: 'unknown' };
  }
}

/**
 * Merge imported accounts into an existing list, skipping duplicates (by dedupeKey).
 * Returns {merged, added, skipped}; `added` and `skipped` are account arrays.
 */
export function mergeAccounts(existing, incoming) {
  const keys = new Set(existing.map(dedupeKey));
  const ids = new Set(existing.map((a) => a.id));
  const added = [];
  const skipped = [];
  for (const a of incoming) {
    const k = dedupeKey(a);
    if (keys.has(k)) {
      skipped.push(a);
      continue;
    }
    keys.add(k);
    const acc = ids.has(a.id) ? { ...a, id: newId() } : a;
    ids.add(acc.id);
    added.push(acc);
  }
  return { merged: [...existing, ...added], added, skipped };
}
