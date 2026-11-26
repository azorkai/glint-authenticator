// Inline icon set. One grid (24), one stroke (1.6), round caps and joins, drawn at 16 px.
const wrap = (d, extra = '') =>
  `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;

// The mark: a countdown ring a quarter of the way through its window, read as a "G".
// The bar (the hand of the timer) takes the accent colour.
const MARK_RING = 'M20.89 15.35A9.5 9.5 0 1 1 12 2.5V6A6 6 0 1 0 16.98 15.35Z';
const MARK_BAR = 'M12 10.25H21.34A9.5 9.5 0 0 1 21.34 13.75H12Z';

export const I = {
  logo: `<svg class="mark" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="${MARK_RING}" fill="currentColor"/><path d="${MARK_BAR}" fill="var(--accent)"/></svg>`,
  // App icon (the mark on its tile), matches assets/icon.svg.
  appIcon: `<svg class="app-icon" viewBox="0 0 128 128" width="48" height="48" aria-hidden="true"><rect x="4" y="4" width="120" height="120" rx="30" fill="#1B1A19"/><path d="M95.91 75.75A34 34 0 1 1 64 30V42.5A21.5 21.5 0 1 0 82.01 75.75Z" fill="#F4F2EC"/><path d="M64 57.75H97.42A34 34 0 0 1 97.42 70.25H64Z" fill="#FFA31A"/></svg>`,
  plus: wrap('<path d="M12 5.5v13M5.5 12h13"/>'),
  search: wrap('<circle cx="11" cy="11" r="6"/><path d="M15.4 15.4L20 20"/>'),
  settings: wrap('<path d="M4 8h7.5M16.5 8H20M4 16h3.5M12.5 16H20"/><circle cx="14" cy="8" r="2.5"/><circle cx="10" cy="16" r="2.5"/>'),
  lock: wrap('<rect x="5" y="10.5" width="14" height="9.5" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>'),
  unlock: wrap('<rect x="5" y="10.5" width="14" height="9.5" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 6.7-1.4"/>'),
  scan: wrap('<path d="M4.5 8.5v-2a2 2 0 0 1 2-2h2M15.5 4.5h2a2 2 0 0 1 2 2v2M19.5 15.5v2a2 2 0 0 1-2 2h-2M8.5 19.5h-2a2 2 0 0 1-2-2v-2M8 12h8"/>'),
  qr: wrap('<rect x="4.5" y="4.5" width="6" height="6" rx="1.3"/><rect x="13.5" y="4.5" width="6" height="6" rx="1.3"/><rect x="4.5" y="13.5" width="6" height="6" rx="1.3"/><path d="M13.5 14h2.5M19.5 13.5v3M13.5 17v2.5h2.5M19.5 19.5v.01"/>'),
  image: wrap('<rect x="4" y="5" width="16" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.5"/><path d="M20 15l-4-4-7.5 8"/>'),
  keyboard: wrap('<rect x="3" y="6.5" width="18" height="11" rx="2.5"/><path d="M7 10.5v.01M10.33 10.5v.01M13.67 10.5v.01M17 10.5v.01M8.5 14h7"/>'),
  text: wrap('<path d="M5 7h14M5 12h14M5 17h8"/>'),
  copy: wrap('<rect x="9" y="9" width="10.5" height="10.5" rx="2.5"/><path d="M15 9V7a2.5 2.5 0 0 0-2.5-2.5H7A2.5 2.5 0 0 0 4.5 7v5.5A2.5 2.5 0 0 0 7 15h2"/>'),
  fill: wrap('<path d="M4 12h11M11 8l4 4-4 4M19.5 5v14"/>'),
  edit: wrap('<path d="M5 19l.8-3.8L16.3 4.7a2 2 0 0 1 2.8 0l.2.2a2 2 0 0 1 0 2.8L8.8 18.2z"/><path d="M14.3 6.7l3 3"/>'),
  back: wrap('<path d="M14.5 6l-6 6 6 6"/>'),
  chevron: wrap('<path d="M9.5 6l6 6-6 6"/>'),
  close: wrap('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>'),
  trash: wrap('<path d="M4.5 7h15M9.5 7V5.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V7M6.5 7l.8 11a1.6 1.6 0 0 0 1.6 1.5h6.2a1.6 1.6 0 0 0 1.6-1.5l.8-11M10 11v5M14 11v5"/>'),
  pin: wrap('<path d="M9 4.5h6l-.7 5.5 3.2 3v1.5h-11V13l3.2-3zM12 14.5v5"/>'),
  eye: wrap('<path d="M3 12s3.3-6 9-6 9 6 9 6-3.3 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.6"/>'),
  eyeOff: wrap('<path d="M4 4l16 16M10 6.2A9.4 9.4 0 0 1 12 6c5.7 0 9 6 9 6a15 15 0 0 1-2.6 3.3M6.3 7.7A15 15 0 0 0 3 12s3.3 6 9 6a8.8 8.8 0 0 0 4-1M10.1 10.1a2.7 2.7 0 0 0 3.8 3.8"/>'),
  download: wrap('<path d="M12 4.5V15M7.5 10.5L12 15l4.5-4.5M5 19.5h14"/>'),
  upload: wrap('<path d="M12 15.5V5M7.5 9.5L12 5l4.5 4.5M5 19.5h14"/>'),
  shield: wrap('<path d="M12 3.5l7 2.6v5.4c0 4.3-2.9 7.7-7 9-4.1-1.3-7-4.7-7-9V6.1z"/><path d="M9.2 12l2 2 3.6-3.8"/>'),
  file: wrap('<path d="M7.5 3.5h6L18 8v11a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19V5a1.5 1.5 0 0 1 1.5-1.5z"/><path d="M13.5 3.5V8H18"/>'),
  external: wrap('<path d="M14 4.5h5.5V10M19.5 4.5L11 13M17.5 14v3.5a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2H10"/>'),
  check: wrap('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  refresh: wrap('<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4"/>'),
};
