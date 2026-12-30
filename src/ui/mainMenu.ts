// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The main menu, as it drops down from the badge at the project window's top left: the entries of src/ui/fileMenu.js
// in the groups their headings make. The first group (File) has a column to itself at the left; the others fill two
// columns beside it, down one and then the other, so an entry a plugin adds shows in the group its order puts it in,
// and a heading a plugin adds makes a group of its own. In a narrow window the columns are one under another.
//
// The arrows go through it as through any menu (Shell.openMenu); Left and Right go across, to the nearest entry of the
// column there. The theme is three buttons in place of a command that goes from one to the next. Styles: styles/app.css.
import { app, shell } from '../ctx.js';
import { APP_NAME, themeNames } from './brand.js';
import { byId } from './dom.js';
import { fileMenuItems } from './fileMenu.js';
import { icon } from './icons.js';
import { chooseTheme, THEME_ICONS } from './theme.js';
import { h } from './widgets.js';
import type { FileMenuItem } from './fileMenu.js';

type Item = Exclude<FileMenuItem, '-'>;
interface Group { head: string; rows: Item[][] } // (rows: runs of entries, a line between two of them)

/** The entries by heading; what comes before any heading is under File. */
export function menuGroups(items: readonly FileMenuItem[]): Group[] {
  const groups: Group[] = [];
  for (const it of items) {
    if (it !== '-' && it.head) { groups.push({ head: it.head, rows: [[]] }); continue; }
    if (!groups.length) groups.push({ head: 'File', rows: [[]] });
    const rows = groups[groups.length - 1].rows;
    if (it === '-') rows.push([]); else rows[rows.length - 1].push(it);
  }
  for (const g of groups) g.rows = g.rows.filter((r) => r.length);
  return groups.filter((g) => g.rows.length);
}

const picture = (svg: string) => {
  const i = h('span', { class: 'mm-ic', 'aria-hidden': 'true' });
  i.innerHTML = svg;
  return i;
};

function entry(it: Item): HTMLElement {
  if (it.command === 'theme') return themeRow(it);
  return h('div', { class: 'mi', role: 'menuitem', tabindex: '-1', onclick: () => { shell().closeMenus(); it.run?.(); } },
    picture(it.icon ? icon(it.icon, 20) : ''), h('span', { class: 'mm-label' }, it.label ?? ''), it.key ? h('kbd', {}, it.key) : null);
}

/** The theme: the system's, light or dark, each by its picture. It changes at once, and the menu stays. */
function themeRow(it: Item): HTMLElement {
  const names = { system: 'Follow system', ...themeNames() }, now = app.prefs.theme ?? 'system';
  const buttons = (['system', 'light', 'dark'] as const).map((t) => {
    const b = h('div', {
      class: 'mm-theme', role: 'menuitemradio', tabindex: '-1', 'aria-checked': String(t === now), 'aria-label': names[t], title: names[t],
    });
    b.innerHTML = THEME_ICONS[t];
    b.onclick = () => { chooseTheme(t); for (const x of buttons) x.setAttribute('aria-checked', String(x === b)); };
    return b;
  });
  return h('div', { class: 'mm-themes', role: 'group', 'aria-label': 'Theme' },
    picture(it.icon ? icon(it.icon, 20) : ''), h('span', { class: 'mm-label' }, 'Theme'), h('span', { class: 'mm-choice' }, ...buttons));
}

function groupOf(g: Group, n: number): HTMLElement {
  const box = h('div', { class: 'mm-group', role: 'group', 'aria-labelledby': `mm-head-${n}` }, h('div', { class: 'mhead', id: `mm-head-${n}` }, g.head));
  for (const [i, run] of g.rows.entries()) {
    if (i) box.append(h('div', { class: 'msep' }));
    box.append(...run.map(entry));
  }
  return box;
}

/** Left and Right: to the entry nearest in height of the ones beside the one that has the focus. */
function across(m: HTMLElement, e: KeyboardEvent) {
  const way = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0, from = m.ownerDocument.activeElement;
  if (!way || !from || !m.contains(from)) return;
  e.preventDefault();
  e.stopPropagation();
  const a = from.getBoundingClientRect(), y = (a.top + a.bottom) / 2;
  let best: HTMLElement | null = null, least = Infinity;
  for (const el of m.querySelectorAll<HTMLElement>(':is([role=menuitem], [role=menuitemradio])')) {
    const r = el.getBoundingClientRect(), gap = way > 0 ? r.left - a.right : a.left - r.right;
    if (gap < -1) continue;
    const far = gap + 4 * Math.abs((r.top + r.bottom) / 2 - y);
    if (far < least) { least = far; best = el; }
  }
  best?.focus();
}

/** Opens the menu under `button`. */
function openMainMenu(button: HTMLElement): void {
  const [first, ...rest] = menuGroups(fileMenuItems());
  if (!first) return;
  const m = h('div', { class: 'menu main-menu', role: 'menu', 'aria-label': `${APP_NAME} menu` },
    h('div', { class: 'mm-first' }, groupOf(first, 0)),
    // (down the first column, then the second: a row of the grid for every two groups)
    h('div', { class: 'mm-rest', style: { '--rows': String(Math.ceil(rest.length / 2)) } }, ...rest.map((g, i) => groupOf(g, i + 1))));
  m.addEventListener('keydown', (e) => across(m, e));
  const r = button.getBoundingClientRect(), top = r.bottom + 6;
  m.style.maxHeight = `max(240px, calc(100vh - ${Math.ceil(top) + 8}px))`; // (it scrolls rather than cover its button)
  shell().openMenu(m, r.left, top);
}

/** Makes `button` open and close the menu. */
export function initMainMenu(button: HTMLElement): void {
  const open = () => !!document.querySelector('.main-menu');
  let wasOpen = false; // (a press closes the menu before the click comes: at the window, this is asked first)
  window.addEventListener('pointerdown', (e) => { wasOpen = open() && button.contains(e.target as Node); }, true);
  button.onclick = () => { if (wasOpen) wasOpen = false; else openMainMenu(button); };
  const say = new MutationObserver(() => button.setAttribute('aria-expanded', String(open())));
  say.observe(byId('menus'), { childList: true });
}
