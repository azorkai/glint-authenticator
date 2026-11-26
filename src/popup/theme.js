// Runs before first paint: applies the theme and accent used last time, so the popup
// never flashes the wrong one while settings load. popup.js keeps the cached value fresh.
(() => {
  let look = {};
  try {
    look = JSON.parse(localStorage.getItem('glint-look')) || {};
  } catch { /* first run or storage unavailable */ }
  const dark = look.theme === 'dark' || (look.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  const root = document.documentElement;
  root.dataset.theme = dark ? 'dark' : 'light';
  if (look.accent) root.dataset.accent = look.accent;
})();
