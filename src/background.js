// Background worker: answers content-script requests (only for accounts matching the
// requesting frame's own site), handles the context menu, keyboard shortcut and auto-lock.
import { ext, t } from './lib/browser.js';
import { loadAccounts, getSettings, getStatus, enforceAutoLock, touch, updateAccount } from './lib/vault.js';
import { matchAccounts, matchLevel } from './lib/match.js';
import { generateCode, remainingSeconds } from './lib/otp.js';

const MENU_ID = 'glint-fill';

// tabId -> { frameId, score, url } of the best OTP field reported by content scripts.
const candidates = new Map();

function setupMenus() {
  ext.contextMenus.removeAll(() => {
    ext.contextMenus.create({
      id: MENU_ID,
      title: t('menuFill'),
      contexts: ['editable'],
    });
  });
}

ext.runtime.onInstalled.addListener(() => {
  setupMenus();
  ext.alarms.create('autolock', { periodInMinutes: 1 });
});
ext.runtime.onStartup?.addListener(() => {
  ext.alarms.create('autolock', { periodInMinutes: 1 });
});
ext.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'autolock') enforceAutoLock();
});
ext.tabs.onRemoved.addListener((tabId) => candidates.delete(tabId));

async function accountsOrNull() {
  try {
    return await loadAccounts();
  } catch {
    return null;
  }
}

function publicAccount(a, level) {
  return { id: a.id, issuer: a.issuer, label: a.label, type: a.type, trusted: level === 2 };
}

async function codeFor(account) {
  const code = await generateCode(account);
  if (account.type === 'hotp') await updateAccount(account.id, { counter: (account.counter || 0) + 1 });
  return { code, remaining: account.type === 'hotp' ? null : Math.ceil(remainingSeconds(account.period)) };
}

/** Send a code into the tab, preferring the frame that reported an OTP field. */
async function fillTab(tabId, code, frameId) {
  const target = frameId ?? candidates.get(tabId)?.frameId ?? 0;
  const msg = { type: 'otp:fill', code };
  try {
    return await ext.tabs.sendMessage(tabId, msg, { frameId: target });
  } catch {
    // Content script missing (page opened before install) - inject and retry once.
    try {
      await ext.scripting.executeScript({ target: { tabId, allFrames: true }, files: ['content/content.js'] });
      await ext.scripting.insertCSS?.({ target: { tabId, allFrames: true }, files: ['content/content.css'] }).catch(() => {});
      return await ext.tabs.sendMessage(tabId, msg, { frameId: target });
    } catch {
      return { filled: false };
    }
  }
}

async function fillFromShortcut(tab, frameId, frameUrl) {
  if (!tab?.id) return;
  const accounts = await accountsOrNull();
  if (!accounts) return openPopup();
  const url = frameUrl || tab.url;
  const matches = matchAccounts(accounts, url);
  const trusted = matches.filter((m) => m.level === 2);
  const pick = trusted.length === 1 ? trusted[0] : matches.length === 1 ? matches[0] : null;
  if (!pick) return openPopup();
  const { code } = await codeFor(pick.account);
  await touch();
  await fillTab(tab.id, code, frameId);
}

async function openPopup() {
  try {
    await ext.action.openPopup();
  } catch {
    /* not supported or no user gesture */
  }
}

ext.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU_ID) fillFromShortcut(tab, info.frameId, info.frameUrl || info.pageUrl);
});

ext.commands?.onCommand.addListener(async (command, tab) => {
  if (command !== 'fill-code') return;
  const active = tab || (await ext.tabs.query({ active: true, currentWindow: true }))[0];
  const c = candidates.get(active?.id);
  fillFromShortcut(active, c?.frameId, c?.url);
});

async function handleMessage(msg, sender) {
  if (sender.id !== ext.runtime.id) return null;
  // Extension pages (popup, full-page view) have our own origin; anything else is a
  // content script running inside a web page and only gets site-scoped answers.
  const fromExtensionPage = (sender.url || '').startsWith(ext.runtime.getURL(''));
  const fromContent = !fromExtensionPage && !!sender.tab;

  switch (msg?.type) {
    // ---- content script -> background ------------------------------------
    case 'otp:query': {
      if (!fromContent) return null;
      const settings = await getSettings();
      if (msg.score != null) {
        const prev = candidates.get(sender.tab.id);
        if (!prev || msg.score >= prev.score || prev.frameId === sender.frameId) {
          candidates.set(sender.tab.id, { frameId: sender.frameId, score: msg.score, url: sender.url });
        }
      }
      const status = await getStatus();
      const base = { autofill: settings.autofill, inlineIcon: settings.inlineIcon, theme: settings.theme };
      if (status.locked) return { ...base, locked: true, matches: [] };
      const accounts = (await accountsOrNull()) || [];
      // The URL comes from the browser (sender.url), never from the page.
      const matches = matchAccounts(accounts, sender.url).map((m) => publicAccount(m.account, m.level));
      return { ...base, locked: false, matches, hasAccounts: accounts.length > 0 };
    }
    case 'otp:code': {
      if (!fromContent) return null;
      const accounts = (await accountsOrNull()) || [];
      const account = accounts.find((a) => a.id === msg.id);
      if (!account) return { error: 'not_found' };
      const level = matchLevel(account, sender.url);
      if (level === 0) return { error: 'site_mismatch' };
      if (msg.auto && level !== 2) return { error: 'not_trusted' };
      await touch();
      return codeFor(account);
    }
    case 'otp:open-popup': {
      await openPopup();
      return { ok: true };
    }

    // ---- popup -> background ---------------------------------------------
    case 'popup:fill': {
      if (!fromExtensionPage) return null;
      const accounts = (await accountsOrNull()) || [];
      const account = accounts.find((a) => a.id === msg.id);
      if (!account) return { filled: false, error: 'not_found' };
      const { code } = await codeFor(account);
      const res = await fillTab(msg.tabId, code);
      return { ...(res || { filled: false }), code };
    }
    case 'popup:has-field': {
      if (!fromExtensionPage) return null;
      return { hasField: candidates.has(msg.tabId) };
    }
    default:
      return null;
  }
}

ext.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  handleMessage(msg, sender).then(sendResponse, (e) => sendResponse({ error: String(e?.message || e) }));
  return true;
});
