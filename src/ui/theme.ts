// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Light and dark themes. Preference: 'system' (default, follows the OS), 'light' or 'dark'.
import { app } from '../ctx.js';
import { setPaintTheme } from '../views/painter.js';
import { themeNames } from './brand.js';
import { storageKey } from '../kernel/namespace.js';
import type { Prefs } from '../ctx.js';

/** A theme as the user picks it: 'system' follows the system's. */
type ThemePref = NonNullable<Prefs['theme']>;

export const PREFS_KEY = storageKey('prefs');
/** Keep the preferences in this browser as they are now (they are also kept every ten seconds, and as the page closes: src/app.js). */
export function savePrefs() {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(app.prefs)); } catch { /* private mode */ }
}
const media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

export function resolveTheme(pref: string): 'light' | 'dark' {
  if (pref === 'light' || pref === 'dark') return pref;
  return media?.matches ? 'dark' : 'light';
}

export function applyTheme(pref: ThemePref = app.prefs?.theme || 'system') {
  if (app.prefs) app.prefs.theme = pref;
  const t = resolveTheme(pref);
  app.theme = t;
  document.documentElement.dataset.theme = t;
  setPaintTheme(t === 'dark');
  app.scene3d?.setTheme(t === 'dark');
  for (const c of app.ui?.controllers?.values() || []) { c.invalidate?.(); c.schedule?.(true); }
  updateButton(pref);
}

const NEXT: { [pref: string]: ThemePref } = { system: 'light', light: 'dark', dark: 'system' };
// (the themes carry the edition's maker's name where it has one, else plain "Light" and "Dark")
const LABEL: { [pref: string]: string } = { system: 'Theme: follow system', light: `Theme: ${themeNames().light}`, dark: `Theme: ${themeNames().dark}` };
const svg = (b: string) => `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${b}</svg>`;
/** A picture for each: half a disc, the sun, the moon. */
export const THEME_ICONS: { [pref: string]: string } = {
  system: svg('<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>'),
  light: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  dark: svg('<path d="M19 14.5A8 8 0 0 1 9.5 5a8 8 0 1 0 9.5 9.5z"/>'),
};

function updateButton(pref: string) {
  const b = document.getElementById('theme-btn');
  if (!b) return;
  b.innerHTML = THEME_ICONS[pref] || THEME_ICONS.system;
  b.title = `${LABEL[pref] || LABEL.system} (click to change)`;
}

/** Show a theme and keep it. */
export function chooseTheme(pref: ThemePref) {
  applyTheme(pref);
  savePrefs();
}

export function cycleTheme() {
  const cur = app.prefs?.theme || 'system';
  chooseTheme(NEXT[cur] || 'light');
  app.ui?.toast?.(LABEL[app.prefs.theme ?? 'system']);
}

export function initTheme() {
  const b = document.getElementById('theme-btn');
  if (b) b.onclick = cycleTheme;
  media?.addEventListener?.('change', () => { if ((app.prefs?.theme || 'system') === 'system') applyTheme('system'); });
  applyTheme();
}
