// Cross-browser namespace. Firefox exposes promise-based `browser`, Chromium `chrome`
// (which also returns promises in MV3).
export const ext = globalThis.browser ?? globalThis.chrome;

export const isFirefox = typeof globalThis.browser !== 'undefined' &&
  typeof globalThis.browser.runtime?.getBrowserInfo === 'function';

export function t(key, subs) {
  try {
    return ext.i18n.getMessage(key, subs) || key;
  } catch {
    return key;
  }
}
