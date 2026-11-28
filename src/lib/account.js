// Account model + otpauth:// URI parsing and building.
//
// Account shape:
// {
//   id: string,                     // random id
//   type: 'totp' | 'hotp' | 'steam',
//   issuer: string,                 // e.g. "GitHub"
//   label: string,                  // account name, e.g. "alice@example.com"
//   secret: string,                 // base32, upper case, no padding
//   algorithm: 'SHA1' | 'SHA256' | 'SHA512',
//   digits: number,                 // 6 | 7 | 8 (5 for steam)
//   period: number,                 // seconds, TOTP/steam
//   counter: number,                // HOTP
//   domains: string[],              // sites where this code may be autofilled
//   tags: string[],
//   pinned: boolean,
//   icon: string,                   // cached logo from the service's site (data: URL) or ''
//   iconAt: number,                 // when the logo was last fetched or tried (0 = never)
//   iconFrom: string,               // the domain the logo came from (refetched if it changes)
//   createdAt: number,
//   updatedAt: number
// }
import { normalizeSecret, isValidBase32 } from './base32.js';

export function newId() {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

const ALGORITHMS = ['SHA1', 'SHA256', 'SHA512'];

export function normalizeAccount(input) {
  const now = Date.now();
  let type = String(input.type || 'totp').toLowerCase();
  if (!['totp', 'hotp', 'steam'].includes(type)) type = 'totp';
  let algorithm = String(input.algorithm || 'SHA1').toUpperCase().replace(/[-_]/g, '');
  if (!ALGORITHMS.includes(algorithm)) algorithm = 'SHA1';
  const secret = normalizeSecret(input.secret);
  if (!isValidBase32(secret)) throw new Error('invalid_secret');
  let digits = parseInt(input.digits, 10);
  if (type === 'steam') digits = 5;
  else if (!(digits >= 4 && digits <= 10)) digits = 6;
  let period = parseInt(input.period, 10);
  if (!(period > 0 && period <= 3600)) period = 30;
  const counter = Math.max(0, parseInt(input.counter, 10) || 0);
  return {
    id: input.id || newId(),
    type,
    issuer: String(input.issuer || '').trim(),
    label: String(input.label || '').trim(),
    secret,
    algorithm,
    digits,
    period,
    counter,
    domains: Array.isArray(input.domains)
      ? [...new Set(input.domains.map((d) => String(d).trim().toLowerCase()).filter(Boolean))]
      : [],
    tags: Array.isArray(input.tags) ? input.tags.map(String) : [],
    pinned: !!input.pinned,
    icon: cleanIcon(input.icon),
    iconAt: Math.max(0, parseInt(input.iconAt, 10) || 0),
    iconFrom: String(input.iconFrom || '').toLowerCase().slice(0, 253),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now,
  };
}

// Only small base64 images are kept; anything else (remote URLs, scripts) is dropped.
const ICON_RE = /^data:image\/(?:png|svg\+xml|jpeg|webp|gif|x-icon);base64,[A-Za-z0-9+/=]+$/;
function cleanIcon(v) {
  const s = typeof v === 'string' ? v : '';
  return s.length <= 120000 && ICON_RE.test(s) ? s : '';
}

/** Parse an otpauth:// URI into a normalized account. Throws on invalid input. */
export function parseOtpauthUri(uri) {
  const text = String(uri).trim();
  const m = /^otpauth:\/\/([a-z]+)\/([^?]*)(?:\?(.*))?$/i.exec(text);
  if (!m) throw new Error('invalid_uri');
  const type = m[1].toLowerCase();
  let path = m[2];
  try {
    path = decodeURIComponent(path);
  } catch {
    /* keep raw */
  }
  const params = new URLSearchParams(m[3] || '');
  let issuer = params.get('issuer') || '';
  let label = path;
  const colon = path.indexOf(':');
  if (colon !== -1) {
    const prefix = path.slice(0, colon).trim();
    label = path.slice(colon + 1).trim();
    if (!issuer) issuer = prefix;
  }
  const isSteam =
    type === 'steam' ||
    (params.get('encoder') || '').toLowerCase() === 'steam' ||
    (issuer.toLowerCase() === 'steam' && params.get('digits') === '5');
  return normalizeAccount({
    type: isSteam ? 'steam' : type,
    issuer,
    label,
    secret: params.get('secret'),
    algorithm: params.get('algorithm') || 'SHA1',
    digits: params.get('digits') || 6,
    period: params.get('period') || 30,
    counter: params.get('counter') || 0,
  });
}

export function buildOtpauthUri(account) {
  const type = account.type === 'hotp' ? 'hotp' : 'totp';
  const name = account.issuer
    ? `${account.issuer}:${account.label || account.issuer}`
    : account.label || 'Account';
  const params = new URLSearchParams();
  params.set('secret', account.secret);
  if (account.issuer) params.set('issuer', account.issuer);
  if (account.type === 'steam') {
    params.set('encoder', 'steam');
    params.set('digits', '5');
  } else {
    params.set('algorithm', account.algorithm || 'SHA1');
    params.set('digits', String(account.digits || 6));
  }
  if (type === 'hotp') params.set('counter', String(account.counter || 0));
  else params.set('period', String(account.period || 30));
  return `otpauth://${type}/${encodeURIComponent(name)}?${params.toString()}`;
}

/** Key used to detect duplicates on import. */
export function dedupeKey(a) {
  return [a.type, a.secret, (a.issuer || '').toLowerCase(), (a.label || '').toLowerCase()].join('|');
}
