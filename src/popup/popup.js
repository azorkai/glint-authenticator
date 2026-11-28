import { ext, t, isFirefox } from '../lib/browser.js';
import * as vault from '../lib/vault.js';
import { normalizeAccount, buildOtpauthUri } from '../lib/account.js';
import { generateCode, generateNextCode, remainingSeconds } from '../lib/otp.js';
import { matchAccounts, matchLevel, hostOf, domainToRemember } from '../lib/match.js';
import { brandFor, brandKey } from '../lib/brands.js';
import { LOGOS } from '../lib/logos.js';
import { iconDomain, iconDue } from '../lib/site-icon.js';
import { importFromText, mergeAccounts } from '../lib/importers.js';
import { exportGlintJson, exportOtpauthText, exportAegisJson } from '../lib/exporters.js';
import { buildMigrationUris } from '../lib/migration.js';
import { I } from './icons.js';
import { scanImage, qrSvg } from './qrscan.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const app = $('#app');
const params = new URLSearchParams(location.search);
const IN_TAB = params.get('tab') === '1';
const REPO_URL = 'https://github.com/azorkai/glint-authenticator';

const S = {
  accounts: [],
  settings: { ...vault.DEFAULT_SETTINGS },
  status: { encrypted: false, locked: false },
  view: 'list',
  query: '',
  tab: null, // active browser tab { id, url }
  siteIds: new Set(),
  codes: new Map(),
  addMode: 'scan',
  pending: [], // accounts found by scan/import, awaiting confirmation
  pendingInfo: '',
  editId: null,
  editDraft: null, // unsaved edits while the edit view re-renders
  revealSecret: false,
  qrList: [],
  qrIndex: 0,
  rememberOffer: null,
};

// ---------------------------------------------------------------- helpers
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function initials(a) {
  const src = (a.issuer || a.label || '?').replace(/[^\p{L}\p{N} ]/gu, ' ').trim();
  const words = src.split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase();
}

// Service tile, best source first:
//   1. the logo fetched from the service's own site (a.icon),
//   2. a bundled vector logo for well-known brands,
//   3. a monogram.
// Bundled logos and monograms take a soft tint of a chromatic brand colour;
// greys, blacks and unknown services stay neutral.
function avatar(a, size = 32) {
  if (a.icon) {
    return `<div class="avatar logo" style="--s:${size}px"><img src="${esc(a.icon)}" alt="" draggable="false"></div>`;
  }
  const key = brandKey(a);
  const logo = LOGOS[key];
  const color = logo?.c || brandFor(a.issuer)?.c || '';
  const tint = color && isChromatic(color) ? color : '';
  const cls = `avatar${tint ? ' tinted' : ''}${logo ? ' glyph' : ''}`;
  const body = logo ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${esc(logo.p)}"/></svg>` : esc(initials(a));
  return `<div class="${cls}" style="--s:${size}px${tint ? `;--c:${tint}` : ''}">${body}</div>`;
}

function isChromatic(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return Math.max(r, g, b) - Math.min(r, g, b) > 48;
}

function formatCode(code) {
  if (!code) return '';
  if (code.length === 6) return code.slice(0, 3) + ' ' + code.slice(3);
  if (code.length === 8) return code.slice(0, 4) + ' ' + code.slice(4);
  if (code.length === 7) return code.slice(0, 3) + ' ' + code.slice(3);
  return code;
}

let toastTimer;
function toast(message, { action, onAction, kind = '' } = {}) {
  let el = $('#toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    document.body.appendChild(el);
  }
  el.className = 'toast show ' + kind;
  el.innerHTML = `<span>${esc(message)}</span>${action ? `<button class="toast-btn">${esc(action)}</button>` : ''}`;
  if (action) $('.toast-btn', el).addEventListener('click', () => { onAction?.(); el.classList.remove('show'); });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), action ? 6000 : 2000);
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

function download(filename, content, type = 'application/json') {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function stamp() {
  return new Date().toISOString().slice(0, 10);
}

function openInTab(hash = '') {
  ext.tabs.create({ url: ext.runtime.getURL('popup/popup.html?tab=1' + (hash ? '#' + hash : '')) });
  if (!IN_TAB) window.close();
}

function applyTheme() {
  const { theme, accent, density } = S.settings;
  const dark = theme === 'dark' || (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.accent = accent;
  document.documentElement.dataset.density = density;
  try {
    localStorage.setItem('glint-look', JSON.stringify({ theme, accent }));
  } catch { /* storage unavailable: the popup just starts in the system theme */ }
  document.body.classList.toggle('in-tab', IN_TAB);
}

// ---------------------------------------------------------------- data
async function refresh() {
  S.settings = await vault.getSettings();
  S.status = await vault.getStatus();
  applyTheme();
  if (S.status.locked) {
    S.accounts = [];
    return;
  }
  S.accounts = await vault.loadAccounts();
  updateSiteMatches();
  requestIcons();
}

// Ask the background worker to fetch missing logos. It saves them into the vault;
// the storage listener below then re-renders the list.
function requestIcons() {
  if (!S.settings.siteIcons || !S.accounts.some((a) => iconDue(a))) return;
  ext.runtime.sendMessage({ type: 'popup:icons' }).catch(() => {});
}

// A cached logo belongs to the domain it came from; renaming an account or giving it
// another site makes it stale.
function dropStaleIcons() {
  for (const a of S.accounts) {
    if ((a.icon || a.iconAt) && a.iconFrom !== iconDomain(a)) Object.assign(a, { icon: '', iconAt: 0, iconFrom: '' });
  }
}

function updateSiteMatches() {
  S.siteIds = new Set();
  if (S.tab?.url) for (const m of matchAccounts(S.accounts, S.tab.url)) S.siteIds.add(m.account.id);
}

async function persist() {
  dropStaleIcons();
  await vault.saveAccounts(S.accounts);
  await vault.touch();
  updateSiteMatches();
  requestIcons();
}

async function computeCodes() {
  const now = Date.now();
  await Promise.all(
    S.accounts.map(async (a) => {
      const prev = S.codes.get(a.id);
      const windowId = a.type === 'hotp' ? 'c' + a.counter : Math.floor(now / 1000 / a.period);
      if (prev && prev.windowId === windowId) return;
      try {
        const code = await generateCode(a, now);
        const next = S.settings.showNextCode ? await generateNextCode(a, now) : null;
        S.codes.set(a.id, { code, next, windowId });
      } catch {
        S.codes.set(a.id, { code: '------', next: null, windowId });
      }
    })
  );
}

// ---------------------------------------------------------------- rendering
function header(title, { back = true, actions = '' } = {}) {
  return `<header class="bar">
    ${back ? `<button class="icon-btn" data-act="go" data-view="list" title="${esc(t('back'))}">${I.back}</button>` : ''}
    <h1 class="bar-title">${esc(title)}</h1>
    <div class="bar-actions">${actions}</div>
  </header>`;
}

function render() {
  const views = { lock: viewLock, list: viewList, add: viewAdd, review: viewReview, edit: viewEdit, settings: viewSettings, backup: viewBackup, qr: viewQr };
  const view = S.status.locked ? 'lock' : S.view;
  if (app.dataset.view && app.dataset.view !== view) $('#toast')?.classList.remove('show');
  app.innerHTML = `<div class="view view-${view}">${(views[view] || viewList)()}</div>`;
  app.dataset.view = view;
  afterRender(view);
}

function viewLock() {
  return `<div class="lock">
    <div class="lock-logo">${I.appIcon}</div>
    <h1>${esc(t('lockTitle'))}</h1>
    <p class="muted">${esc(t('lockSubtitle'))}</p>
    <form id="unlock-form" class="lock-form">
      <input id="unlock-pass" type="password" autocomplete="current-password" placeholder="${esc(t('password'))}" autofocus>
      <button class="btn primary" type="submit">${I.unlock}<span>${esc(t('unlock'))}</span></button>
      <p id="unlock-error" class="error" hidden></p>
    </form>
  </div>`;
}

function viewList() {
  const q = S.query.trim().toLowerCase();
  const list = S.accounts.filter((a) => !q || `${a.issuer} ${a.label} ${a.domains.join(' ')}`.toLowerCase().includes(q));
  const site = q ? [] : list.filter((a) => S.siteIds.has(a.id));
  const pinned = list.filter((a) => a.pinned && !site.includes(a));
  const rest = list.filter((a) => !a.pinned && !site.includes(a));
  const host = hostOf(S.tab?.url || '');
  const canFill = !!host && !IN_TAB;

  const lockBtn = S.status.encrypted ? `<button class="icon-btn" data-act="lock" title="${esc(t('lockNow'))}">${I.lock}</button>` : '';
  let body;
  if (!S.accounts.length) {
    body = `<div class="empty">
      <div class="empty-art" aria-hidden="true"><i></i><i></i><i></i><b></b><i></i><i></i><i></i></div>
      <h2>${esc(t('emptyTitle'))}</h2>
      <p class="muted">${esc(t('emptyText'))}</p>
      <div class="menu empty-actions">
        ${canFill ? `<button class="opt" data-act="add" data-mode="scan">${I.scan}<span>${esc(t('scanPage'))}</span>${I.chevron}</button>` : ''}
        <button class="opt" data-act="add" data-mode="image">${I.image}<span>${esc(t('fromImage'))}</span>${I.chevron}</button>
        <button class="opt" data-act="add" data-mode="manual">${I.keyboard}<span>${esc(t('enterManually'))}</span>${I.chevron}</button>
        <button class="opt" data-act="go" data-view="backup">${I.upload}<span>${esc(t('importBackup'))}</span>${I.chevron}</button>
      </div>
    </div>`;
  } else if (!list.length) {
    body = `<div class="empty small"><p class="muted">${esc(t('noResults'))}</p></div>`;
  } else {
    const section = (title, items, cls = '') =>
      items.length ? `<div class="section ${cls}">${title ? `<div class="section-title">${title}</div>` : ''}<div class="cards">${items.map((a) => card(a, canFill)).join('')}</div></div>` : '';
    body =
      (S.rememberOffer ? rememberBanner() : '') +
      section(site.length ? `<i class="dot"></i><span>${esc(t('forThisSite'))}</span><em>${esc(host)}</em>` : '', site, 'site') +
      section(pinned.length ? `<span>${esc(t('pinned'))}</span>` : '', pinned) +
      section(site.length || pinned.length ? `<span>${esc(t('allAccounts'))}</span>` : '', rest);
  }

  return `<header class="bar main">
      <div class="brand">${I.logo}<span>Glint</span></div>
      <div class="bar-actions">
        ${lockBtn}
        <button class="icon-btn" data-act="add" data-mode="scan" title="${esc(t('scanQr'))}">${I.scan}</button>
        <button class="icon-btn" data-act="add" data-mode="${canFill ? 'scan' : 'image'}" data-plus="1" title="${esc(t('addAccount'))}">${I.plus}</button>
        <button class="icon-btn" data-act="go" data-view="settings" title="${esc(t('settings'))}">${I.settings}</button>
      </div>
    </header>
    ${S.accounts.length ? `<label class="search">${I.search}<input id="search" type="search" placeholder="${esc(t('searchPlaceholder'))}" value="${esc(S.query)}" autocomplete="off" spellcheck="false"></label>` : ''}
    <main class="scroll" id="list">${body}</main>`;
}

function rememberBanner() {
  const { host, id } = S.rememberOffer;
  const a = S.accounts.find((x) => x.id === id);
  if (!a) return '';
  return `<div class="banner">
    <div>${esc(t('rememberQuestion', [host, a.issuer || a.label]))}</div>
    <div class="banner-actions">
      <button class="btn small primary" data-act="remember">${esc(t('remember'))}</button>
      <button class="btn small ghost" data-act="dismiss-remember">${esc(t('notNow'))}</button>
    </div>
  </div>`;
}

function card(a, canFill) {
  const c = S.codes.get(a.id) || {};
  const hidden = S.settings.hideCodes;
  const draggable = !S.query;
  const classes = ['card', hidden && 'hide-code'].filter(Boolean).join(' ');
  return `<article class="${classes}" data-id="${a.id}" ${draggable ? 'draggable="true"' : ''} tabindex="0" title="${esc(t('clickToCopy'))}">
    ${avatar(a)}
    <div class="meta">
      <div class="issuer">${esc(a.issuer || a.label || t('unnamed'))}</div>
      ${a.issuer && a.label ? `<div class="label">${esc(a.label)}</div>` : ''}
    </div>
    <div class="card-actions">
      <button class="mini" data-act="edit" data-id="${a.id}" title="${esc(t('edit'))}">${I.edit}</button>
      ${canFill ? `<button class="mini fill" data-act="fill" data-id="${a.id}" title="${esc(t('fillOnPage'))}">${I.fill}<span>${esc(t('fill'))}</span></button>` : ''}
    </div>
    <div class="code-wrap">
      <div class="code" data-code="${a.id}">${esc(formatCode(c.code))}</div>
      ${a.type === 'hotp' ? '' : `<div class="next" data-next="${a.id}">${S.settings.showNextCode && c.next ? esc(formatCode(c.next)) : ''}</div>`}
    </div>
    <div class="status">
      ${a.type === 'hotp'
        ? `<button class="mini" data-act="hotp-next" data-id="${a.id}" title="${esc(t('nextCode'))}">${I.refresh}</button>`
        : ring(a)}
      <span class="tick">${I.check}</span>
    </div>
  </article>`;
}

// Time left in the current window. The ring empties clockwise from twelve o'clock,
// the same way the mark is drawn.
function ring(a) {
  return `<svg class="ring" viewBox="0 0 20 20" data-ring="${a.id}" data-period="${a.period}" aria-hidden="true">
    <circle cx="10" cy="10" r="7" class="ring-bg"/>
    <circle cx="10" cy="10" r="7" class="ring-fg" pathLength="100" stroke-dasharray="100" stroke-dashoffset="0"/>
  </svg>`;
}

function segmented(name, current, options) {
  return `<div class="seg" role="tablist" data-seg="${name}">${options
    .map(([v, label, icon]) => `<button role="tab" class="${v === current ? 'on' : ''}" data-value="${v}">${icon || ''}<span>${esc(label)}</span></button>`)
    .join('')}</div>`;
}

function viewAdd() {
  const host = hostOf(S.tab?.url || '');
  const modes = [
    ...(IN_TAB ? [] : [['scan', t('modeScan'), I.scan]]),
    ['image', t('modeImage'), I.image],
    ['manual', t('modeManual'), I.keyboard],
    ['text', t('modeText'), I.text],
  ];
  if (IN_TAB && S.addMode === 'scan') S.addMode = 'image';
  let body = '';
  if (S.addMode === 'scan') {
    body = `<div class="scan-box">
      <div class="scan-visual"><svg class="frame" viewBox="0 0 96 96" aria-hidden="true"><path d="M2 22V10a8 8 0 0 1 8-8h12M74 2h12a8 8 0 0 1 8 8v12M94 74v12a8 8 0 0 1-8 8H74M22 94H10a8 8 0 0 1-8-8V74"/></svg>${I.qr}</div>
      <p>${host ? esc(t('scanHint', [host])) : esc(t('scanUnavailable'))}</p>
      <button class="btn primary wide" data-act="scan-page" ${host ? '' : 'disabled'}>${I.scan}<span>${esc(t('scanPage'))}</span></button>
      <p class="muted small">${esc(t('scanPrivacy'))}</p>
    </div>`;
  } else if (S.addMode === 'image') {
    body = `<label class="drop" id="drop">
      <input type="file" id="file" accept="image/*" multiple hidden>
      <div class="drop-icon">${I.image}</div>
      <strong>${esc(t('dropTitle'))}</strong>
      <span class="muted">${esc(t('dropText'))}</span>
    </label>
    <p class="muted small center">${esc(t('pasteHint'))}</p>`;
  } else if (S.addMode === 'manual') {
    body = `<form id="manual-form" class="form">
      <div class="row2">
        <label class="field"><span>${esc(t('issuer'))}</span><input name="issuer" placeholder="GitHub" autocomplete="off"></label>
        <label class="field"><span>${esc(t('accountName'))}</span><input name="label" placeholder="name@example.com" autocomplete="off"></label>
      </div>
      <label class="field"><span>${esc(t('secretKey'))}</span><input name="secret" required placeholder="JBSW Y3DP EHPK 3PXP" autocomplete="off" spellcheck="false" class="mono"></label>
      <details class="advanced"><summary>${esc(t('advanced'))}</summary>
        <div class="row3">
          <label class="field"><span>${esc(t('type'))}</span><select name="type"><option value="totp">TOTP</option><option value="hotp">HOTP</option><option value="steam">Steam</option></select></label>
          <label class="field"><span>${esc(t('algorithm'))}</span><select name="algorithm"><option>SHA1</option><option>SHA256</option><option>SHA512</option></select></label>
          <label class="field"><span>${esc(t('digits'))}</span><select name="digits"><option>6</option><option>7</option><option>8</option></select></label>
        </div>
        <div class="row2">
          <label class="field"><span>${esc(t('period'))}</span><input name="period" type="number" min="5" max="300" value="30"></label>
          <label class="field"><span>${esc(t('counter'))}</span><input name="counter" type="number" min="0" value="0"></label>
        </div>
      </details>
      <label class="field"><span>${esc(t('websiteOptional'))}</span><input name="domain" placeholder="${esc(host || 'example.com')}" value="${esc(host ? domainToRemember(S.tab.url) : '')}" autocomplete="off"></label>
      <p id="manual-error" class="error" hidden></p>
      <button class="btn primary wide" type="submit">${I.plus}<span>${esc(t('addAccount'))}</span></button>
    </form>`;
  } else {
    body = `<div class="form">
      <label class="field"><span>${esc(t('pasteUris'))}</span><textarea id="import-text" rows="7" placeholder="otpauth://totp/...&#10;otpauth-migration://offline?data=..." spellcheck="false" class="mono"></textarea></label>
      <button class="btn primary wide" data-act="import-text">${I.check}<span>${esc(t('continue'))}</span></button>
    </div>`;
  }
  return header(t('addAccount')) + `<main class="scroll pad">${segmented('addMode', S.addMode, modes)}<div class="add-body">${body}</div></main>`;
}

function viewReview() {
  const items = S.pending;
  return header(t('reviewTitle', [String(items.length)]), { actions: '' }) + `<main class="scroll pad">
    ${S.pendingInfo ? `<p class="muted small">${esc(S.pendingInfo)}</p>` : ''}
    <div class="review">${items
      .map((a, i) => `<label class="review-item">
        <input type="checkbox" data-i="${i}" checked>
        ${avatar(a, 28)}
        <div class="meta"><div class="issuer">${esc(a.issuer || a.label || t('unnamed'))}</div>${a.issuer && a.label ? `<div class="label">${esc(a.label)}</div>` : ''}</div>
        <span class="tag">${a.type.toUpperCase()}</span>
      </label>`)
      .join('')}</div>
  </main>
  <footer class="actions">
    <button class="btn ghost" data-act="go" data-view="add">${esc(t('cancel'))}</button>
    <button class="btn primary" data-act="confirm-add">${I.check}<span>${esc(t('addSelected'))}</span></button>
  </footer>`;
}

function viewEdit() {
  const stored = S.accounts.find((x) => x.id === S.editId);
  if (!stored) return viewList();
  const a = { ...stored, ...(S.editDraft || {}) };
  const host = hostOf(S.tab?.url || '');
  const suggest = host && !a.domains.includes(domainToRemember(S.tab.url)) ? domainToRemember(S.tab.url) : '';
  return header(t('editAccount')) + `<form id="edit-form" class="shell"><main class="scroll pad">
    <div class="edit-hero">${avatar(a, 40)}<div><div class="issuer big">${esc(a.issuer || a.label)}</div><div class="muted">${esc(a.type.toUpperCase())} · ${esc(a.algorithm)} · ${a.digits} ${esc(t('digitsShort'))}${a.type !== 'hotp' ? ` · ${a.period}s` : ''}</div></div></div>
    <div class="form">
      <div class="row2">
        <label class="field"><span>${esc(t('issuer'))}</span><input name="issuer" value="${esc(a.issuer)}" autocomplete="off"></label>
        <label class="field"><span>${esc(t('accountName'))}</span><input name="label" value="${esc(a.label)}" autocomplete="off"></label>
      </div>
      <div class="field"><span>${esc(t('websites'))}</span>
        <div class="chips" id="domains">${a.domains.map((d) => `<span class="chip">${esc(d)}<button type="button" data-act="rm-domain" data-domain="${esc(d)}" title="${esc(t('remove'))}">${I.close}</button></span>`).join('')}
          <input id="domain-input" placeholder="${esc(t('addWebsite'))}" autocomplete="off">
        </div>
        ${suggest ? `<button type="button" class="link" data-act="add-domain" data-domain="${esc(suggest)}">+ ${esc(suggest)}</button>` : ''}
        <small class="muted">${esc(t('websitesHelp'))}</small>
      </div>
      <label class="switch-row"><span>${esc(t('pinToTop'))}</span><input type="checkbox" name="pinned" class="switch" ${a.pinned ? 'checked' : ''}></label>
      <div class="field"><span>${esc(t('secretKey'))}</span>
        <div class="secret-row"><code class="mono">${S.revealSecret ? esc(a.secret.replace(/(.{4})/g, '$1 ').trim()) : '•••• •••• •••• ••••'}</code>
          <button type="button" class="mini" data-act="reveal" title="${esc(t('reveal'))}">${S.revealSecret ? I.eyeOff : I.eye}</button>
          <button type="button" class="mini" data-act="copy-secret" title="${esc(t('copy'))}">${I.copy}</button>
        </div>
      </div>
      <div class="btn-row split">
        <button type="button" class="btn" data-act="show-qr" data-id="${a.id}">${I.qr}<span>${esc(t('showQr'))}</span></button>
        <button type="button" class="btn danger" data-act="delete" data-id="${a.id}">${I.trash}<span>${esc(t('delete'))}</span></button>
      </div>
    </div>
  </main>
  <footer class="actions">
    <button type="button" class="btn ghost" data-act="go" data-view="list">${esc(t('cancel'))}</button>
    <button type="submit" class="btn primary">${I.check}<span>${esc(t('save'))}</span></button>
  </footer></form>`;
}

function viewSettings() {
  const s = S.settings;
  const accents = ['amber', 'moss', 'sky', 'rose', 'graphite'];
  const accent = accents.includes(s.accent) ? s.accent : accents[0];
  const lockOpts = [[1, '1'], [5, '5'], [15, '15'], [60, '60'], [0, t('never')]];
  const toggle = (label, attrs, on) =>
    `<label class="setting"><span>${esc(label)}</span><input type="checkbox" class="switch" ${attrs} ${on ? 'checked' : ''}></label>`;
  const passFields = `<input type="password" name="p1" placeholder="${esc(t('newPassword'))}" autocomplete="new-password" minlength="6">
             <input type="password" name="p2" placeholder="${esc(t('repeatPassword'))}" autocomplete="new-password">`;
  return header(t('settings')) + `<main class="scroll pad settings">
    <section class="group">
      <h2>${esc(t('security'))}</h2>
      <div class="panel">
        ${S.status.encrypted
          ? `<div class="block">
               <p class="note">${I.lock}<span>${esc(t('encryptedOn'))}</span></p>
               <form id="pass-form" class="form compact">
                 ${passFields}
                 <div class="btn-row"><button class="btn small primary" type="submit">${esc(t('changePassword'))}</button>
                 <button class="btn small" type="button" data-act="remove-password">${esc(t('removePassword'))}</button></div>
               </form>
             </div>
             <div class="setting"><span>${esc(t('autoLock'))}</span><select data-setting="autoLockMinutes">${lockOpts.map(([v, l]) => `<option value="${v}" ${s.autoLockMinutes == v ? 'selected' : ''}>${esc(v ? t('minutes', [l]) : l)}</option>`).join('')}</select></div>`
          : `<div class="block">
               <p class="note">${I.unlock}<span>${esc(t('encryptedOff'))}</span></p>
               <form id="pass-form" class="form compact">
                 ${passFields}
                 <div class="btn-row"><button class="btn small primary" type="submit">${I.lock}<span>${esc(t('setPassword'))}</span></button></div>
               </form>
             </div>`}
      </div>
    </section>
    <section class="group">
      <h2>${esc(t('autofill'))}</h2>
      <div class="panel">
        <div class="block">
          ${segmented('autofill', s.autofill, [['auto', t('autofillAuto')], ['suggest', t('autofillSuggest')], ['off', t('autofillOff')]])}
          <p class="muted small">${esc(t('autofillHelp_' + s.autofill))}</p>
        </div>
        ${toggle(t('inlineIcon'), 'data-setting="inlineIcon"', s.inlineIcon)}
      </div>
      <p class="hint">${esc(t('shortcutHelp'))}</p>
    </section>
    <section class="group">
      <h2>${esc(t('appearance'))}</h2>
      <div class="panel">
        <div class="block">${segmented('theme', s.theme, [['auto', t('themeAuto')], ['light', t('themeLight')], ['dark', t('themeDark')]])}</div>
        <div class="setting"><span>${esc(t('accent'))}</span><div class="swatches">${accents.map((a) => `<button class="swatch ${accent === a ? 'on' : ''}" data-accent="${a}" title="${a[0].toUpperCase() + a.slice(1)}" aria-label="${a}"></button>`).join('')}</div></div>
        ${toggle(t('compact'), 'data-setting="density" data-on="compact" data-off="comfortable"', s.density === 'compact')}
        ${toggle(t('hideCodes'), 'data-setting="hideCodes"', s.hideCodes)}
        ${toggle(t('showNext'), 'data-setting="showNextCode"', s.showNextCode)}
        ${toggle(t('siteIcons'), 'data-setting="siteIcons"', s.siteIcons)}
      </div>
      <p class="hint">${esc(t('siteIconsHelp'))}</p>
    </section>
    <section class="group">
      <h2>${esc(t('data'))}</h2>
      <div class="menu">
        <button class="opt" data-act="go" data-view="backup">${I.download}<span>${esc(t('importExport'))}</span>${I.chevron}</button>
        ${IN_TAB ? '' : `<button class="opt" data-act="open-tab">${I.external}<span>${esc(t('openInTab'))}</span>${I.chevron}</button>`}
      </div>
    </section>
    <footer class="about">
      <span>Glint ${esc(ext.runtime.getManifest().version)}</span><i></i><a href="${REPO_URL}" target="_blank" rel="noopener">GitHub</a><i></i><span>${esc(t('openSource'))}</span>
    </footer>
  </main>`;
}

function viewBackup() {
  const firefoxPopup = isFirefox && !IN_TAB;
  return header(t('importExport')) + `<main class="scroll pad settings">
    <section class="group">
      <h2>${esc(t('import'))}</h2>
      ${firefoxPopup
        ? `<button class="btn wide" data-act="open-tab" data-hash="backup">${I.external}<span>${esc(t('chooseFileInTab'))}</span></button>`
        : `<label class="drop small" id="import-drop"><input type="file" id="import-file" accept=".json,.txt,.2fas,.csv,image/*,application/json,text/plain" multiple hidden>
            <div class="drop-icon">${I.upload}</div><strong>${esc(t('chooseFile'))}</strong><span class="muted">${esc(t('dropFileText'))}</span></label>`}
      <p class="hint">${esc(t('importFormats'))}</p>
      <button class="link" data-act="go-add-text">${esc(t('pasteText'))}</button>
    </section>
    <section class="group">
      <h2>${esc(t('export'))}</h2>
      <div class="menu export-list">
        <button class="export-item" data-act="export" data-fmt="glint-enc">${I.lock}<div><strong>${esc(t('exportEncrypted'))}</strong><span>${esc(t('exportEncryptedHelp'))}</span></div><em class="tag">${esc(t('recommended'))}</em></button>
        <button class="export-item" data-act="export" data-fmt="google">${I.qr}<div><strong>${esc(t('exportGoogle'))}</strong><span>${esc(t('exportGoogleHelp'))}</span></div>${I.chevron}</button>
        <button class="export-item" data-act="export" data-fmt="glint">${I.file}<div><strong>${esc(t('exportPlain'))}</strong><span>${esc(t('exportPlainHelp'))}</span></div>${I.chevron}</button>
        <button class="export-item" data-act="export" data-fmt="aegis">${I.shield}<div><strong>Aegis (JSON)</strong><span>${esc(t('exportAegisHelp'))}</span></div>${I.chevron}</button>
        <button class="export-item" data-act="export" data-fmt="uri">${I.text}<div><strong>otpauth:// (TXT)</strong><span>${esc(t('exportUriHelp'))}</span></div>${I.chevron}</button>
      </div>
      <form id="export-pass" class="form compact boxed" hidden>
        <p class="muted small">${esc(t('exportPasswordHelp'))}</p>
        <input type="password" name="p1" placeholder="${esc(t('backupPassword'))}" autocomplete="new-password" minlength="6">
        <input type="password" name="p2" placeholder="${esc(t('repeatPassword'))}" autocomplete="new-password">
        <div class="btn-row"><button class="btn small primary" type="submit">${I.download}<span>${esc(t('download'))}</span></button></div>
      </form>
      <p class="hint">${esc(t('plainWarning'))}</p>
    </section>
    <section class="group">
      <button class="btn wide danger" data-act="wipe">${I.trash}<span>${esc(t('deleteAll'))}</span></button>
    </section>
  </main>`;
}

function viewQr() {
  const item = S.qrList[S.qrIndex];
  if (!item) return viewList();
  const many = S.qrList.length > 1;
  return header(item.title) + `<main class="scroll pad center-col">
    <div class="qr-card">${qrSvg(item.uri, IN_TAB ? 280 : 236)}</div>
    ${many ? `<div class="pager"><button class="icon-btn" data-act="qr-prev" ${S.qrIndex === 0 ? 'disabled' : ''}>${I.back}</button><span>${S.qrIndex + 1} / ${S.qrList.length}</span><button class="icon-btn flip" data-act="qr-next" ${S.qrIndex === S.qrList.length - 1 ? 'disabled' : ''}>${I.back}</button></div>` : ''}
    <p class="muted small center">${esc(item.note || t('qrWarning'))}</p>
  </main>`;
}

// ---------------------------------------------------------------- live updates
function tick() {
  const now = Date.now();
  computeCodes().then(() => {
    for (const a of S.accounts) {
      const c = S.codes.get(a.id);
      const codeEl = document.querySelector(`[data-code="${a.id}"]`);
      if (codeEl && c) {
        const txt = formatCode(c.code);
        if (codeEl.textContent !== txt) {
          codeEl.textContent = txt;
          codeEl.classList.remove('pop');
          void codeEl.offsetWidth;
          codeEl.classList.add('pop');
        }
      }
      const nextEl = document.querySelector(`[data-next="${a.id}"]`);
      if (nextEl) nextEl.textContent = S.settings.showNextCode && c?.next ? formatCode(c.next) : '';
      const ringEl = document.querySelector(`[data-ring="${a.id}"]`);
      if (ringEl) {
        const left = remainingSeconds(a.period, now);
        const frac = left / a.period;
        ringEl.querySelector('.ring-fg').style.strokeDashoffset = String(-100 * (1 - frac));
        ringEl.closest('.card')?.classList.toggle('expiring', left <= 5);
      }
    }
  });
}

// ---------------------------------------------------------------- actions
async function addAccounts(list, { info } = {}) {
  if (!list.length) {
    toast(t('nothingFound'), { kind: 'err' });
    return;
  }
  S.pending = list;
  S.pendingInfo = info || '';
  S.view = 'review';
  render();
}

async function handleImportedText(text, { password } = {}) {
  let res = await importFromText(text, { password });
  if (res.needsPassword) {
    const pass = prompt(t('backupPasswordPrompt'));
    if (!pass) return;
    res = await importFromText(text, { password: pass });
    if (res.needsPassword || (res.errors || []).includes('wrong_password')) {
      toast(t('wrongPassword'), { kind: 'err' });
      return;
    }
  }
  const errs = (res.errors || []).map((e) => (t('err_' + e) !== 'err_' + e ? t('err_' + e) : e));
  if (!res.accounts.length) {
    toast(errs[0] || t('nothingFound'), { kind: 'err' });
    return;
  }
  await addAccounts(res.accounts, { info: errs.length ? t('someSkipped', [String(errs.length)]) : '' });
}

async function handleImages(files) {
  const texts = [];
  for (const f of files) {
    try {
      texts.push(...(await scanImage(f)));
    } catch {
      /* ignore unreadable image */
    }
  }
  if (!texts.length) {
    toast(t('noQrFound'), { kind: 'err' });
    return;
  }
  await handleImportedText(texts.join('\n'));
}

async function handleFiles(files) {
  const images = files.filter((f) => f.type.startsWith('image/'));
  const others = files.filter((f) => !f.type.startsWith('image/'));
  if (images.length) return handleImages(images);
  const texts = await Promise.all(others.map((f) => f.text()));
  for (const text of texts) await handleImportedText(text);
}

async function scanPage() {
  const btn = $('[data-act="scan-page"]');
  btn?.classList.add('busy');
  try {
    const dataUrl = await ext.tabs.captureVisibleTab(S.tab?.windowId ?? null, { format: 'png' });
    const found = await scanImage(dataUrl);
    if (!found.length) {
      toast(t('noQrOnPage'), { kind: 'err' });
      return;
    }
    const host = domainToRemember(S.tab.url);
    const res = await importFromText(found.join('\n'));
    // Remember where the code was set up: that is where it will be asked for.
    for (const a of res.accounts) if (host && matchLevel(a, S.tab.url) === 0) a.domains = [...a.domains, host];
    await addAccounts(res.accounts);
  } catch (e) {
    toast(t('scanFailed') + (e?.message ? ` (${e.message})` : ''), { kind: 'err' });
  } finally {
    btn?.classList.remove('busy');
  }
}

async function confirmAdd() {
  const picked = $$('.review input[type=checkbox]').filter((x) => x.checked).map((x) => S.pending[+x.dataset.i]);
  const { merged, added, skipped } = mergeAccounts(S.accounts, picked);
  S.accounts = merged;
  await persist();
  S.pending = [];
  S.view = 'list';
  S.query = '';
  await computeCodes();
  render();
  toast(skipped.length ? t('addedSkipped', [String(added.length), String(skipped.length)]) : t('addedN', [String(added.length)]));
}

async function fillAccount(id) {
  const a = S.accounts.find((x) => x.id === id);
  if (!a || !S.tab) return;
  const res = await ext.runtime.sendMessage({ type: 'popup:fill', id, tabId: S.tab.id });
  await vault.touch();
  if (a.type === 'hotp') await refresh();
  if (res?.filled) {
    if (S.settings.copyOnFill && res.code) await copy(res.code);
    if (matchLevel(a, S.tab.url) === 0) {
      S.rememberOffer = { id, host: domainToRemember(S.tab.url) };
      render();
      toast(t('filled'));
    } else {
      toast(t('filled'));
      setTimeout(() => window.close(), 450);
    }
  } else {
    if (res?.code) await copy(res.code);
    toast(t('noFieldCopied'));
  }
}

async function exportAs(fmt, password) {
  const accounts = S.accounts;
  if (!accounts.length) return toast(t('nothingToExport'), { kind: 'err' });
  if (fmt === 'glint-enc') {
    download(`glint-backup-${stamp()}.json`, await exportGlintJson(accounts, { password }));
  } else if (fmt === 'glint') {
    download(`glint-backup-${stamp()}-UNENCRYPTED.json`, await exportGlintJson(accounts));
  } else if (fmt === 'aegis') {
    download(`aegis-export-${stamp()}-UNENCRYPTED.json`, await exportAegisJson(accounts));
  } else if (fmt === 'uri') {
    download(`otpauth-${stamp()}-UNENCRYPTED.txt`, exportOtpauthText(accounts), 'text/plain');
  } else if (fmt === 'google') {
    const res = buildMigrationUris(accounts, { batchSize: 8 });
    const uris = Array.isArray(res) ? res : res.uris;
    const skipped = Array.isArray(res) ? [] : res.skipped || [];
    S.qrList = uris.map((uri, i) => ({ uri, title: `Google Authenticator ${uris.length > 1 ? `${i + 1}/${uris.length}` : ''}`.trim(), note: t('googleQrNote') + (skipped.length ? ' ' + t('googleSkipped', [String(skipped.length)]) : '') }));
    S.qrIndex = 0;
    S.view = 'qr';
    render();
    return;
  }
  toast(t('exported'));
}

// ---------------------------------------------------------------- events
function afterRender(view) {
  if (view === 'lock') $('#unlock-pass')?.focus();
  if (view === 'list') {
    const search = $('#search');
    if (search) {
      search.addEventListener('input', () => {
        S.query = search.value;
        const pos = search.selectionStart;
        render();
        const s2 = $('#search');
        s2.focus();
        s2.setSelectionRange(pos, pos);
      });
      if (!IN_TAB) search.focus({ preventScroll: true });
    }
    setupDrag();
    tick();
  }
  if (view === 'add' && S.addMode === 'manual') $('#manual-form [name=secret]')?.focus();
  if (view === 'add' && S.addMode === 'text') $('#import-text')?.focus();
  setupDropZone($('#drop'), $('#file'), handleImages);
  setupDropZone($('#import-drop'), $('#import-file'), handleFiles);
}

function captureEditDraft() {
  const form = $('#edit-form');
  if (!form) return;
  const fd = new FormData(form);
  S.editDraft = { issuer: fd.get('issuer') ?? '', label: fd.get('label') ?? '', pinned: !!fd.get('pinned') };
}

function setupDropZone(zone, input, handler) {
  if (!zone || !input) return;
  input.addEventListener('change', () => input.files.length && handler([...input.files]));
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('over');
    if (e.dataTransfer.files.length) handler([...e.dataTransfer.files]);
  });
}

function setupDrag() {
  let dragId = null;
  $$('.card[draggable]').forEach((el) => {
    el.addEventListener('dragstart', (e) => {
      dragId = el.dataset.id;
      el.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
    });
    el.addEventListener('dragend', () => { el.classList.remove('dragging'); $$('.drop-before,.drop-after').forEach((x) => x.classList.remove('drop-before', 'drop-after')); });
    el.addEventListener('dragover', (e) => {
      if (!dragId || dragId === el.dataset.id) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const after = e.clientY > r.top + r.height / 2;
      el.classList.toggle('drop-after', after);
      el.classList.toggle('drop-before', !after);
    });
    el.addEventListener('dragleave', () => el.classList.remove('drop-before', 'drop-after'));
    el.addEventListener('drop', async (e) => {
      e.preventDefault();
      const after = el.classList.contains('drop-after');
      el.classList.remove('drop-before', 'drop-after');
      const from = S.accounts.findIndex((a) => a.id === dragId);
      if (from === -1) return;
      const [moved] = S.accounts.splice(from, 1);
      let to = S.accounts.findIndex((a) => a.id === el.dataset.id);
      if (after) to += 1;
      S.accounts.splice(to, 0, moved);
      dragId = null;
      await persist();
      render();
    });
  });
}

app.addEventListener('click', async (e) => {
  const seg = e.target.closest('.seg button');
  if (seg) {
    const name = seg.parentElement.dataset.seg;
    const value = seg.dataset.value;
    if (name === 'addMode') {
      S.addMode = value;
      if (value === 'image' && isFirefox && !IN_TAB) {
        // Firefox closes the popup when a file picker opens; drag & drop and paste still work here.
      }
      return render();
    }
    S.settings = await vault.saveSettings({ [name]: value });
    applyTheme();
    return render();
  }

  const swatch = e.target.closest('.swatch[data-accent]');
  if (swatch) {
    S.settings = await vault.saveSettings({ accent: swatch.dataset.accent });
    applyTheme();
    return render();
  }

  const el = e.target.closest('[data-act]');
  if (!el) {
    const cardEl = e.target.closest('.card');
    if (cardEl && !e.target.closest('button')) {
      const c = S.codes.get(cardEl.dataset.id);
      if (c?.code && (await copy(c.code))) {
        cardEl.classList.add('copied');
        setTimeout(() => cardEl.classList.remove('copied'), 900);
        toast(t('copied'));
        vault.touch();
      }
    }
    return;
  }
  const act = el.dataset.act;
  const id = el.dataset.id;
  e.preventDefault();

  switch (act) {
    case 'go':
      S.view = el.dataset.view;
      S.revealSecret = false;
      S.editDraft = null;
      return render();
    case 'lock':
      await vault.lock();
      await refresh();
      return render();
    case 'add':
      S.addMode = el.dataset.mode;
      if (IN_TAB && S.addMode === 'scan') S.addMode = 'image';
      S.view = 'add';
      render();
      if (S.addMode === 'scan' && !el.dataset.plus && hostOf(S.tab?.url || '')) scanPage();
      return;
    case 'scan-page':
      return scanPage();
    case 'import-text':
      return handleImportedText($('#import-text').value);
    case 'go-add-text':
      S.addMode = 'text';
      S.view = 'add';
      return render();
    case 'confirm-add':
      return confirmAdd();
    case 'fill':
      return fillAccount(id);
    case 'edit':
      S.editId = id;
      S.editDraft = null;
      S.revealSecret = false;
      S.view = 'edit';
      return render();
    case 'hotp-next': {
      const a = S.accounts.find((x) => x.id === id);
      a.counter += 1;
      await persist();
      await computeCodes();
      return render();
    }
    case 'reveal':
      captureEditDraft();
      S.revealSecret = !S.revealSecret;
      return render();
    case 'copy-secret': {
      const a = S.accounts.find((x) => x.id === S.editId);
      await copy(a.secret);
      return toast(t('secretCopied'));
    }
    case 'add-domain':
    case 'rm-domain': {
      captureEditDraft();
      const a = S.accounts.find((x) => x.id === S.editId);
      const d = el.dataset.domain;
      a.domains = act === 'add-domain' ? [...new Set([...a.domains, d])] : a.domains.filter((x) => x !== d);
      await persist();
      return render();
    }
    case 'show-qr': {
      const a = S.accounts.find((x) => x.id === id);
      S.qrList = [{ uri: buildOtpauthUri(a), title: a.issuer || a.label }];
      S.qrIndex = 0;
      S.view = 'qr';
      return render();
    }
    case 'qr-prev':
      S.qrIndex = Math.max(0, S.qrIndex - 1);
      return render();
    case 'qr-next':
      S.qrIndex = Math.min(S.qrList.length - 1, S.qrIndex + 1);
      return render();
    case 'delete': {
      const a = S.accounts.find((x) => x.id === id);
      if (!confirm(t('confirmDelete', [a.issuer || a.label]))) return;
      S.accounts = S.accounts.filter((x) => x.id !== id);
      await persist();
      S.view = 'list';
      render();
      return toast(t('deleted'));
    }
    case 'remember': {
      const { id: rid, host } = S.rememberOffer;
      const a = S.accounts.find((x) => x.id === rid);
      if (a && host) a.domains = [...new Set([...a.domains, host])];
      S.rememberOffer = null;
      await persist();
      render();
      return toast(t('remembered'));
    }
    case 'dismiss-remember':
      S.rememberOffer = null;
      return render();
    case 'remove-password':
      if (!confirm(t('confirmRemovePassword'))) return;
      await vault.removePassword();
      await refresh();
      render();
      return toast(t('passwordRemoved'));
    case 'open-tab':
      return openInTab(el.dataset.hash || S.view);
    case 'export': {
      const fmt = el.dataset.fmt;
      $$('.export-item').forEach((x) => x.classList.toggle('on', x === el));
      const form = $('#export-pass');
      if (fmt === 'glint-enc') {
        form.hidden = false;
        form.dataset.fmt = fmt;
        $('input', form).focus();
        return;
      }
      form.hidden = true;
      if (fmt !== 'google' && !confirm(t('confirmPlainExport'))) return;
      return exportAs(fmt);
    }
    case 'wipe':
      if (!confirm(t('confirmWipe'))) return;
      if (prompt(t('typeDelete')) !== t('deleteWord')) return;
      S.accounts = [];
      await persist();
      S.view = 'list';
      render();
      return toast(t('deleted'));
  }
});

app.addEventListener('change', async (e) => {
  const el = e.target;
  if (el.dataset.setting) {
    const key = el.dataset.setting;
    let value;
    if (el.type === 'checkbox') value = el.dataset.on ? (el.checked ? el.dataset.on : el.dataset.off) : el.checked;
    else value = isNaN(+el.value) ? el.value : +el.value;
    S.settings = await vault.saveSettings({ [key]: value });
    applyTheme();
    if (key === 'hideCodes' || key === 'showNextCode') S.codes.clear();
    if (key === 'siteIcons') requestIcons();
  }
});

app.addEventListener('keydown', async (e) => {
  if (e.target.id === 'domain-input' && e.key === 'Enter') {
    e.preventDefault();
    const v = e.target.value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '');
    if (!v) return;
    captureEditDraft();
    const a = S.accounts.find((x) => x.id === S.editId);
    a.domains = [...new Set([...a.domains, v])];
    await persist();
    render();
    $('#domain-input')?.focus();
  }
  if (e.key === 'Enter' && e.target.classList?.contains('card')) e.target.click();
});

app.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const data = Object.fromEntries(new FormData(form));

  if (form.id === 'unlock-form') {
    const err = $('#unlock-error');
    try {
      await vault.unlock($('#unlock-pass').value);
      await refresh();
      await computeCodes();
      render();
    } catch {
      err.hidden = false;
      err.textContent = t('wrongPassword');
      form.classList.remove('shake');
      void form.offsetWidth;
      form.classList.add('shake');
    }
    return;
  }

  if (form.id === 'manual-form') {
    const err = $('#manual-error');
    try {
      const domain = (data.domain || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '');
      const acc = normalizeAccount({ ...data, domains: domain ? [domain] : [] });
      if (!acc.issuer && !acc.label) acc.issuer = domain || t('unnamed');
      await generateCode(acc);
      S.pending = [acc];
      await confirmAddDirect(acc);
    } catch {
      err.hidden = false;
      err.textContent = t('invalidSecret');
    }
    return;
  }

  if (form.id === 'edit-form') {
    const a = S.accounts.find((x) => x.id === S.editId);
    a.issuer = data.issuer.trim();
    a.label = data.label.trim();
    a.pinned = !!data.pinned;
    a.updatedAt = Date.now();
    S.editDraft = null;
    await persist();
    S.view = 'list';
    render();
    return toast(t('saved'));
  }

  if (form.id === 'pass-form') {
    if (!data.p1 || data.p1.length < 6) return toast(t('passwordTooShort'), { kind: 'err' });
    if (data.p1 !== data.p2) return toast(t('passwordsDontMatch'), { kind: 'err' });
    const btn = $('button[type=submit]', form);
    btn.classList.add('busy');
    await vault.setPassword(data.p1);
    await refresh();
    render();
    return toast(t('passwordSet'));
  }

  if (form.id === 'export-pass') {
    if (!data.p1 || data.p1.length < 6) return toast(t('passwordTooShort'), { kind: 'err' });
    if (data.p1 !== data.p2) return toast(t('passwordsDontMatch'), { kind: 'err' });
    const btn = $('button[type=submit]', form);
    btn.classList.add('busy');
    await exportAs('glint-enc', data.p1);
    btn.classList.remove('busy');
    form.reset();
  }
});

async function confirmAddDirect(acc) {
  const { merged, added } = mergeAccounts(S.accounts, [acc]);
  if (!added.length) return toast(t('alreadyExists'), { kind: 'err' });
  S.accounts = merged;
  await persist();
  S.view = 'list';
  await computeCodes();
  render();
  toast(t('addedN', ['1']));
}

// Paste an image (screenshot of a QR) or otpauth text anywhere.
document.addEventListener('paste', async (e) => {
  if (S.status.locked) return;
  const target = e.target;
  const items = [...(e.clipboardData?.items || [])];
  const image = items.find((i) => i.type.startsWith('image/'));
  if (image) {
    e.preventDefault();
    return handleImages([image.getAsFile()]);
  }
  const text = e.clipboardData?.getData('text') || '';
  if (/otpauth(-migration)?:\/\//i.test(text) && !(target.id === 'import-text')) {
    e.preventDefault();
    return handleImportedText(text);
  }
});

// Drop images/files anywhere on the list.
document.addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
document.addEventListener('drop', (e) => {
  if (!e.dataTransfer?.files?.length || e.target.closest?.('.drop')) return;
  e.preventDefault();
  handleFiles([...e.dataTransfer.files]);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && S.view !== 'list' && !S.status.locked) {
    e.preventDefault();
    S.view = 'list';
    render();
  }
  if (S.view === 'list' && !S.status.locked && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && document.activeElement?.id !== 'search') {
    $('#search')?.focus();
  }
});

ext.storage.onChanged.addListener(async (changes, area) => {
  if (area === 'local' && changes.vault) {
    const wasLocked = S.status.locked;
    await refresh();
    S.codes.clear();
    await computeCodes();
    if (S.view === 'list' || wasLocked !== S.status.locked) render();
  }
  if (area === 'session' && changes.vaultKey && !changes.vaultKey.newValue && !S.status.locked && S.status.encrypted) {
    await refresh();
    render();
  }
});

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

// ---------------------------------------------------------------- boot
(async function boot() {
  document.documentElement.lang = ext.i18n.getUILanguage?.().split('-')[0] || 'en';
  if (!IN_TAB) {
    try {
      const [tab] = await ext.tabs.query({ active: true, currentWindow: true });
      if (tab && /^https?:/.test(tab.url || '')) S.tab = tab;
    } catch { /* no tab access */ }
  }
  await refresh();
  const hash = location.hash.slice(1);
  if (['backup', 'settings'].includes(hash)) S.view = hash;
  if (hash === 'add') { S.view = 'add'; S.addMode = 'image'; }
  await computeCodes();
  render();
  setInterval(tick, 1000);
  if (!S.status.locked) vault.touch();
})();
