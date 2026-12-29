// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A row of tools wider than its place (the ribbon, its tabs, the slim row's tools, the options bar) scrolls
// sideways without a scrollbar, which would take its height. The wheel scrolls it, its edges fade where more is
// hidden, and with the mouse over it an arrow at such an edge scrolls it on. The keyboard needs none of that: the
// focus brings what it reaches into view. Styles: styles/app.css (.more-left, .more-right, .row-arrow).
import { uiIcon } from './brand.js';
import { h, whenResized } from './widgets.js';

const STEP = 0.7; // of what is seen, so that a tool or two stay in sight
let over: HTMLElement | null = null; // the row the mouse is over
let arrows: readonly HTMLElement[] = [];

/** Make a row that may be wider than its place scroll as above. */
export function sideways(el: HTMLElement): void {
  el.addEventListener('wheel', (e) => {
    if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    el.scrollLeft += e.deltaY;
    e.preventDefault();
  }, { passive: false });
  el.addEventListener('scroll', () => markOverflow(el), { passive: true });
  el.addEventListener('pointerover', (e) => {
    // (a row in a row, as the slim row's tools in the tabs' place: the inner one has them)
    if (e.pointerType === 'touch' || (over && el.contains(over) && over.contains(e.target as Node))) return;
    over = el;
    markOverflow(el);
  });
  if (typeof ResizeObserver !== 'undefined') whenResized(() => markOverflow(el)).observe(el);
}

/** Say at which edges of a row there is more, once what is in it or where it is has changed. */
export function markOverflow(el: HTMLElement): void {
  const max = el.scrollWidth - el.clientWidth;
  el.classList.toggle('more-left', max > 1 && el.scrollLeft > 1);
  el.classList.toggle('more-right', max > 1 && el.scrollLeft < max - 1);
  if (el === over) place(el);
}

/** The arrows, over the edges of the row that have more. They are for the mouse alone. */
function place(el: HTMLElement) {
  if (!arrows.length) {
    arrows = [-1, 1].map((way) => {
      const b = h('button', { type: 'button', class: `row-arrow ${way < 0 ? 'back' : 'on'}`, tabindex: '-1', 'aria-hidden': 'true',
        html: uiIcon('next', 16),
        onclick: () => {
          const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
          over?.scrollBy({ left: way * over.clientWidth * STEP, behavior });
        } });
      b.addEventListener('pointerdown', (e) => e.preventDefault()); // (the focus stays where it was)
      b.addEventListener('wheel', (e) => { if (over) over.scrollLeft += e.deltaY || e.deltaX; }, { passive: true });
      return b;
    });
    document.body.append(...arrows);
    document.addEventListener('pointerover', (e) => {
      const t = e.target as Node;
      if (over && !over.contains(t) && !arrows.some((a) => a.contains(t))) away();
    });
    document.documentElement.addEventListener('pointerleave', away);
  }
  const r = el.getBoundingClientRect(), tall = Math.min(r.height - 6, 48);
  arrows.forEach((a, i) => {
    a.hidden = !el.classList.contains(i ? 'more-right' : 'more-left');
    a.style.height = `${tall}px`;
    a.style.top = `${r.top + (r.height - tall) / 2}px`;
    a.style.left = `${i ? r.right - 28 : r.left + 2}px`;
  });
}
function away() { over = null; for (const a of arrows) a.hidden = true; }
