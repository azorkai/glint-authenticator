// Decide which accounts belong to a given site.
//
// Trust levels:
//   trusted  - the host is one of the account's saved domains or a known domain of
//              its issuer. Safe to fill automatically.
//   guessed  - the site's name looks like the issuer (e.g. issuer "Acme" on acme.io).
//              Only ever offered as a suggestion; never filled without a click,
//              because a look-alike domain could be a phishing page.
import { brandFor, normalizeIssuer } from './brands.js';

// Common multi-label public suffixes. Not exhaustive; good enough to find the
// registrable domain for matching purposes.
const MULTI_SUFFIXES = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk', 'com.tr', 'net.tr', 'org.tr', 'gov.tr',
  'edu.tr', 'gen.tr', 'web.tr', 'bel.tr', 'av.tr', 'com.au', 'net.au', 'org.au', 'co.nz',
  'co.jp', 'ne.jp', 'or.jp', 'co.kr', 'co.in', 'co.za', 'com.br', 'com.mx', 'com.ar',
  'com.cn', 'com.hk', 'com.sg', 'com.tw', 'com.ua', 'com.pl', 'co.il', 'co.id', 'com.my',
  'com.ph', 'com.vn', 'com.eg', 'com.sa', 'github.io', 'gitlab.io', 'vercel.app',
  'netlify.app', 'pages.dev', 'workers.dev', 'herokuapp.com', 'myshopify.com',
  'azurewebsites.net', 'cloudfront.net', 'firebaseapp.com', 'web.app',
]);

export function hostOf(url) {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return '';
    return u.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function registrableDomain(host) {
  const h = String(host || '').toLowerCase().replace(/\.$/, '');
  if (!h || /^[\d.]+$/.test(h) || h.includes(':')) return h; // IP addresses
  const parts = h.split('.');
  if (parts.length <= 2) return h;
  const last2 = parts.slice(-2).join('.');
  if (MULTI_SUFFIXES.has(last2)) return parts.slice(-3).join('.');
  return last2;
}

function hostMatches(host, domain) {
  const d = String(domain).toLowerCase().replace(/^\*\./, '').replace(/^www\./, '');
  return !!d && (host === d || host.endsWith('.' + d));
}

/** Returns 2 (trusted), 1 (guessed) or 0 (no match). */
export function matchLevel(account, url) {
  const host = hostOf(url);
  if (!host) return 0;
  if ((account.domains || []).some((d) => hostMatches(host, d))) return 2;
  const brand = brandFor(account.issuer);
  if (brand && brand.d.some((d) => hostMatches(host, d))) return 2;
  const issuer = normalizeIssuer(account.issuer);
  if (issuer.length >= 3) {
    const reg = registrableDomain(host);
    const name = reg.split('.')[0].replace(/[^a-z0-9]/g, '');
    if (name === issuer) return 1;
  }
  return 0;
}

export function matchAccounts(accounts, url) {
  return accounts
    .map((a) => ({ account: a, level: matchLevel(a, url) }))
    .filter((m) => m.level > 0)
    .sort((x, y) => y.level - x.level || Number(y.account.pinned) - Number(x.account.pinned));
}

/** The domain to remember when a user fills an account on a new site. */
export function domainToRemember(url) {
  return registrableDomain(hostOf(url));
}
