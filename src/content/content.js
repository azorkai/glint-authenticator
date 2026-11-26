// Detects one-time-code fields and offers to fill them. Never sees secrets: it only
// receives account names that match this frame's site, and a code when asked.
(() => {
  if (window.__glintLoaded) return;
  window.__glintLoaded = true;

  const ext = globalThis.browser ?? globalThis.chrome;
  const msg = (m) => ext.runtime.sendMessage(m).catch(() => null);

  const POSITIVE = /one[-_ ]?time|\botp\b|otp[-_]?code|totp|2fa|two[-_ ]?(factor|step)|mfa|multi[-_ ]?factor|verif(y|ication)[-_ ]?code|auth(entication|enticator)?[-_ ]?code|security[-_ ]?code|passcode|app[-_ ]?code|token[-_ ]?code|6[-_ ]?digit|8[-_ ]?digit|tfa|challenge|doğrulama|dogrulama|onay[-_ ]?kodu|güvenlik[-_ ]?kodu|tek[-_ ]?kullanımlık|code de vérification|bestätigungscode|código|codice/i;
  const WEAK = /\bcode\b|\bkod\b|\bpin\b|\btoken\b/i;
  const NEGATIVE = /e-?mail|user(name)?|login|search|phone|tel(efon)?|mobile|card|cc-|cvc|cvv|expir|zip|postal|coupon|promo|voucher|gift|captcha|referr|invite|country|amount|quantity|first|last|name|address|city|url|website/i;
  const PAGE_HINT = /authenticator|two[- ]?factor|2fa|two[- ]?step|verification code|one[- ]?time|kimlik doğrulayıcı|iki adımlı|iki faktörlü|doğrulama kodu/i;

  let state = { autofill: 'off', inlineIcon: false, locked: false, matches: [] };
  let best = null; // { el | group, score }
  let autoFilledFor = new WeakSet();
  let chip = null;
  let lastQuery = 0;

  function visible(el) {
    if (!el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return false;
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05;
  }

  function labelText(el) {
    let text = '';
    if (el.id) {
      try {
        const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
        if (l) text += ' ' + l.textContent;
      } catch { /* ignore */ }
    }
    const parentLabel = el.closest('label');
    if (parentLabel) text += ' ' + parentLabel.textContent;
    const by = el.getAttribute('aria-labelledby');
    if (by) for (const id of by.split(/\s+/)) text += ' ' + (document.getElementById(id)?.textContent || '');
    return text.slice(0, 300);
  }

  function attrs(el) {
    return [
      el.name, el.id, el.className, el.placeholder,
      el.getAttribute('aria-label'), el.getAttribute('data-testid'),
      el.getAttribute('autocomplete'), el.getAttribute('title'),
    ].filter(Boolean).join(' ');
  }

  function isTextLike(el) {
    if (el.tagName !== 'INPUT') return false;
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    return ['text', 'tel', 'number', 'password', ''].includes(type) && !el.disabled && !el.readOnly;
  }

  function scoreInput(el, pageHint) {
    const ac = (el.getAttribute('autocomplete') || '').toLowerCase();
    const a = attrs(el);
    const lbl = labelText(el);
    let score = 0;
    if (ac.includes('one-time-code')) score += 12;
    if (POSITIVE.test(a)) score += 6;
    if (POSITIVE.test(lbl)) score += 4;
    if (WEAK.test(a) || WEAK.test(lbl)) score += 2;
    const max = parseInt(el.getAttribute('maxlength'), 10);
    if (max >= 6 && max <= 10) score += 2;
    const im = (el.getAttribute('inputmode') || '').toLowerCase();
    if (im === 'numeric' || im === 'decimal') score += 2;
    if (/\\d|\[0-9\]/.test(el.getAttribute('pattern') || '')) score += 1;
    if (pageHint) score += 2;
    if (NEGATIVE.test(a) && !POSITIVE.test(a)) score -= 10;
    if ((el.type || '').toLowerCase() === 'password' && /pass(word)?|şifre|parola/i.test(a) && !POSITIVE.test(a + lbl)) score -= 12;
    if (max > 0 && max < 4) score -= 6;
    return score;
  }

  // Groups of single-character boxes ("[ ][ ][ ][ ][ ][ ]").
  function findSplitGroups(inputs) {
    const singles = inputs.filter((el) => {
      const max = parseInt(el.getAttribute('maxlength'), 10);
      return (max === 1 || max === 2) && visible(el);
    });
    const byParent = new Map();
    for (const el of singles) {
      let p = el.parentElement;
      for (let i = 0; i < 3 && p; i++) {
        const inside = singles.filter((s) => p.contains(s));
        if (inside.length >= 4) {
          byParent.set(p, inside);
          break;
        }
        p = p.parentElement;
      }
    }
    const groups = [];
    const seen = new Set();
    for (const [, list] of byParent) {
      const key = list.join('|');
      if (seen.has(list[0])) continue;
      list.forEach((x) => seen.add(x));
      if (list.length >= 4 && list.length <= 10) groups.push(list);
      void key;
    }
    return groups;
  }

  let hintCache = { at: 0, value: false };
  function pageHasHint() {
    if (Date.now() - hintCache.at > 3000) {
      hintCache = { at: Date.now(), value: PAGE_HINT.test((document.title || '') + ' ' + (document.body?.innerText || '').slice(0, 4000)) };
    }
    return hintCache.value;
  }

  function scan() {
    const pageHint = pageHasHint();
    const inputs = [...document.querySelectorAll('input')].filter(isTextLike);
    let top = null;
    for (const el of inputs) {
      if (!visible(el)) continue;
      const s = scoreInput(el, pageHint);
      if (s >= 6 && (!top || s > top.score)) top = { el, score: s };
    }
    for (const group of findSplitGroups(inputs)) {
      const s = 8 + (pageHint ? 2 : 0) + group.reduce((n, el) => n + (POSITIVE.test(attrs(el)) ? 1 : 0), 0);
      if (!top || s > top.score) top = { el: group[0], group, score: s };
    }
    return top;
  }

  // ---------- filling -------------------------------------------------------
  const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;

  function setValue(el, value) {
    el.focus({ preventScroll: true });
    valueSetter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function typeInto(el, ch) {
    const opts = { key: ch, code: /\d/.test(ch) ? 'Digit' + ch : 'Key' + ch, bubbles: true };
    el.focus({ preventScroll: true });
    el.dispatchEvent(new KeyboardEvent('keydown', opts));
    valueSetter.call(el, ch);
    el.dispatchEvent(new InputEvent('input', { bubbles: true, data: ch, inputType: 'insertText' }));
    el.dispatchEvent(new KeyboardEvent('keyup', opts));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function fill(code, target) {
    const t = target || best || scan();
    let el = t?.el;
    let group = t?.group;
    if (!el) {
      const active = document.activeElement;
      if (active && isTextLike(active)) el = active;
    }
    if (!el) return false;
    if (!group) {
      const g = findSplitGroups([...document.querySelectorAll('input')].filter(isTextLike)).find((x) => x.includes(el));
      if (g) group = g;
    }
    if (group && group.length >= code.length - 1) {
      // Try a paste first (many split widgets handle it), then type box by box.
      try {
        const dt = new DataTransfer();
        dt.setData('text/plain', code);
        group[0].focus();
        group[0].dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      } catch { /* ignore */ }
      if (group.map((x) => x.value).join('') !== code) {
        [...code].forEach((ch, i) => group[i] && typeInto(group[i], ch));
      }
    } else {
      setValue(el, code);
    }
    flash(group ? group[group.length - 1] : el);
    return true;
  }

  function flash(el) {
    el.classList.add('glint-filled');
    setTimeout(() => el.classList.remove('glint-filled'), 1200);
  }

  // ---------- inline chip ---------------------------------------------------
  // The Glint mark on a 24 grid: countdown ring, and the bar that carries the accent.
  const LOGO_PATH = 'M20.41 15.2A9 9 0 1 1 12 3V6.5A5.5 5.5 0 1 0 16.47 15.2Z';
  const LOGO_BAR = 'M12 10.3H20.84A9 9 0 0 1 20.84 13.7H12Z';

  function removeChip() {
    chip?.host.remove();
    chip = null;
  }

  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else node.setAttribute(k, v);
    }
    for (const c of children) if (c) node.append(c);
    return node;
  }

  function logoSvg() {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    for (const [d, fill] of [[LOGO_PATH, '#f4f2ec'], [LOGO_BAR, '#ffa31a']]) {
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', d);
      path.setAttribute('fill', fill);
      svg.append(path);
    }
    return svg;
  }

  // The button is the app icon in miniature; the menu is a plain list. No effects:
  // this runs inside other people's pages and should look like a quiet native control.
  function chipStyles(dark) {
    const c = dark
      ? { bg: '#1c1c1a', text: '#eeece7', sub: '#a5a199', dim: '#8a867f', line: 'rgba(255,255,255,.14)', hover: 'rgba(255,255,255,.08)', warn: '#e2b04a', shadow: '.45' }
      : { bg: '#ffffff', text: '#1b1a18', sub: '#68655f', dim: '#86827b', line: 'rgba(27,26,24,.16)', hover: 'rgba(27,26,24,.06)', warn: '#8f5e00', shadow: '.14' };
    return `
      :host{all:initial}
      .b{all:unset;box-sizing:border-box;display:grid;place-items:center;border-radius:6px;cursor:pointer;
        background:#1b1a19;box-shadow:inset 0 0 0 1px rgba(255,255,255,.14);transition:background .12s ease}
      .b:hover{background:#2e2d2a}
      .b:focus-visible{outline:2px solid #ffa31a;outline-offset:2px}
      .m{position:absolute;top:calc(100% + 6px);right:0;min-width:220px;max-width:300px;padding:4px;border-radius:10px;
        font:13px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-align:left;
        background:${c.bg};color:${c.text};border:1px solid ${c.line};
        box-shadow:0 1px 2px rgba(0,0,0,.08),0 8px 24px rgba(0,0,0,${c.shadow});display:none}
      .m.o{display:block}
      .h{padding:6px 8px 4px;font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:${c.dim}}
      .i{all:unset;box-sizing:border-box;display:flex;flex-direction:column;width:100%;padding:6px 8px;border-radius:6px;cursor:pointer}
      .i:hover,.i:focus-visible{background:${c.hover}}
      .i b{font-weight:600}
      .i span{font-size:12px;color:${c.sub};overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .w{font-size:11.5px;color:${c.warn};margin-top:2px}
      .n{padding:4px 8px 8px;color:${c.sub}}`;
  }

  function placeChip() {
    if (!chip || !best?.el?.isConnected) return removeChip();
    const anchor = best.group ? best.group[best.group.length - 1] : best.el;
    const r = anchor.getBoundingClientRect();
    const size = Math.min(26, Math.max(20, r.height - 8));
    chip.host.style.top = `${window.scrollY + r.top + (r.height - size) / 2}px`;
    chip.host.style.left = `${window.scrollX + r.right - size - (best.group ? -size - 6 : 6)}px`;
    chip.button.style.width = chip.button.style.height = `${size}px`;
  }

  function showChip() {
    if (!state.inlineIcon || !best || (!state.matches.length && !state.locked)) return removeChip();
    if (chip) return placeChip();
    const host = document.createElement('glint-chip');
    host.style.cssText = 'position:absolute;z-index:2147483646;width:0;height:0;';
    const root = host.attachShadow({ mode: 'closed' });
    const dark = state.theme === 'dark' || (state.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    const button = el('button', { class: 'b', title: 'Glint', 'aria-label': i18n('chipTitle') }, logoSvg());
    const menu = el('div', { class: 'm', role: 'menu' });
    root.append(el('style', { text: chipStyles(dark) }), el('div', { style: 'position:relative' }, button, menu));
    button.addEventListener('mousedown', (e) => e.preventDefault());
    button.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      renderMenu(menu);
      menu.classList.toggle('o');
    });
    (document.body || document.documentElement).appendChild(host);
    chip = { host, button, menu };
    placeChip();
  }

  // One listener for the page: close the menu on outside clicks.
  document.addEventListener('click', (e) => {
    if (chip && !chip.host.contains(e.target)) chip.menu.classList.remove('o');
  }, true);

  function renderMenu(menu) {
    menu.replaceChildren();
    if (state.locked) {
      menu.append(el('div', { class: 'h', text: 'Glint' }), el('div', { class: 'n', text: i18n('chipLocked') }));
      return;
    }
    menu.append(el('div', { class: 'h', text: i18n('chipTitle') }));
    for (const m of state.matches) {
      const item = el('button', { class: 'i', role: 'menuitem' },
        el('b', { text: m.issuer || m.label || '—' }),
        m.label && m.issuer ? el('span', { text: m.label }) : null,
        m.trusted ? null : el('div', { class: 'w', text: i18n('chipUnverified') }));
      item.addEventListener('click', async (e) => {
        e.preventDefault();
        menu.classList.remove('o');
        const res = await msg({ type: 'otp:code', id: m.id });
        if (res?.code) fill(res.code);
      });
      menu.append(item);
    }
  }

  function i18n(key) {
    try { return ext.i18n.getMessage(key) || key; } catch { return key; }
  }

  // ---------- main loop -----------------------------------------------------
  async function evaluate() {
    const found = scan();
    if (!found) {
      best = null;
      removeChip();
      return;
    }
    const changed = !best || best.el !== found.el;
    best = found;
    if (changed || Date.now() - lastQuery > 5000) {
      lastQuery = Date.now();
      const res = await msg({ type: 'otp:query', score: found.score });
      if (!res) return;
      state = res;
    }
    showChip();
    maybeAutoFill();
  }

  async function maybeAutoFill() {
    if (state.autofill !== 'auto' || state.locked || !best || autoFilledFor.has(best.el)) return;
    const trusted = state.matches.filter((m) => m.trusted);
    if (trusted.length !== 1 || best.el.value) return;
    autoFilledFor.add(best.el);
    const res = await msg({ type: 'otp:code', id: trusted[0].id, auto: true });
    if (res?.code) fill(res.code);
  }

  let timer = 0;
  function schedule() {
    if (timer) return;
    timer = setTimeout(() => {
      timer = 0;
      evaluate();
    }, 350);
  }

  ext.runtime.onMessage.addListener((m, _sender, sendResponse) => {
    if (m?.type === 'otp:fill' && typeof m.code === 'string') {
      const filled = fill(m.code);
      sendResponse({ filled });
    }
    return false;
  });

  new MutationObserver((records) => {
    if (records.some((r) => !chip || (r.target !== chip.host && !chip.host.contains(r.target)))) schedule();
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
  addEventListener('focusin', (e) => { if (e.target?.tagName === 'INPUT') schedule(); }, true);
  addEventListener('resize', () => placeChip(), { passive: true });
  addEventListener('scroll', () => placeChip(), { passive: true, capture: true });
  schedule();
})();
