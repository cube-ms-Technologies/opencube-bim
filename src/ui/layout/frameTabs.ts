// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A frame's tabs: which show where they do not all fit, and the keyboard on them, as a tab list (WAI-ARIA's tabs pattern): Tab reaches the active tab,
// the arrows (and Home, End) move the focus along the tabs shown, and Enter or Space opens the one focused.
// (The frames and their tabs: ./manager.js.)

/** Its name, for a screen reader: what its tabs hold. */
export function tabStripName(items: readonly string[], isView: (item: string) => boolean): string {
  return items.every(isView) ? 'Views' : items.some(isView) ? 'Views and panels' : 'Panels';
}

/** Lets a frame's tab strip be worked from the keyboard; `open` opens the item of a tab. */
export function frameTabKeys(strip: HTMLElement, open: (item: string) => void) {
  strip.addEventListener('keydown', (e) => {
    const tabs = [...strip.querySelectorAll<HTMLElement>('.lf-tab:not(.lf-off)')];
    const i = tabs.indexOf(e.target as HTMLElement);
    if (i < 0 || e.ctrlKey || e.metaKey || e.altKey) return;
    const n = tabs.length;
    const j = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (j >= 0) {
      e.preventDefault(); e.stopPropagation();
      tabs[i].tabIndex = -1; tabs[j].tabIndex = 0; tabs[j].focus();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault(); e.stopPropagation();
      const item = tabs[i].dataset.item;
      if (item) open(item);
    }
  });
}

/**
 * Which of a frame's tabs show when they do not all fit in `room` px (indices, in order): as many as
 * fit, from the first, with the active one always among them; the rest fold into "+N".
 * `widths` are the tabs' own widths.
 */
export function tabsThatFit(widths: number[], active: number, room: number) {
  if (widths.reduce((s, w) => s + w, 0) <= room) return widths.map((_, i) => i);
  const show = new Set([active]);
  let used = widths[active] || 0;
  for (let i = 0; i < widths.length; i++) {
    if (i === active) continue;
    if (used + widths[i] > room) break; // the tabs shown stay a run, as they are ordered
    show.add(i);
    used += widths[i];
  }
  return [...show].sort((a, b) => a - b);
}

/** A frame whose tabs do not all fit shows as many as fit (the active one always among them) and
 *  folds the rest into "+N", which lists every tab. */
export function fitTabs(el: Element) {
  const strip = el.querySelector<HTMLElement>('.lf-tabs'), more = el.querySelector<HTMLElement>('.lf-more');
  if (!strip || !more) return;
  const tabs = [...strip.children] as HTMLElement[];
  for (const t of tabs) t.classList.remove('lf-off');
  el.classList.remove('lf-narrow');
  if (!el.classList.contains('lf-multi') || strip.scrollWidth <= strip.clientWidth + 1) return;
  el.classList.add('lf-narrow'); // "+N" shows first, so the room left for the tabs is known
  const act = Math.max(0, tabs.findIndex((t) => t.classList.contains('on')));
  const show = new Set(tabsThatFit(tabs.map((t) => t.offsetWidth), act, strip.clientWidth));
  tabs.forEach((t, i) => { t.classList.toggle('lf-off', !show.has(i)); });
  const n = tabs.length - show.size;
  more.textContent = `+${n}`;
  more.title = `${n} more tab${n === 1 ? '' : 's'}: click for every tab`;
}
