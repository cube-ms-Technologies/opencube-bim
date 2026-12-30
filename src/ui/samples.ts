// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The sample models: the projects to start from (starters.register in src/kernel/api.js), and the dialog one is
// chosen in, which the start screen, the File menu and the panel shown with no view open all open.
import { app } from '../ctx.js';
import { starters } from '../kernel/api.js';
import { uiIcon } from './brand.js';
import { once } from './busy.js';
import { h } from './widgets.js';

/** The projects to start from, in the order they are offered. */
export const starterList = () => starters.entries().map(([id, x]) => ({ id, ...x })).sort((p, q) => (p.order ?? 500) - (q.order ?? 500));

/** An icon beside words that say the same. */
export function icon(svg: string): HTMLElement {
  const i = h('span', { class: 'ss-ic', 'aria-hidden': 'true' });
  i.innerHTML = svg;
  return i;
}
/** Something to do, as a card: its icon, its name and a few words on it. data-do says which it is. */
export const choice = (act: string, ic: string, title: string, sub: string, run: () => unknown) => h('button', {
  type: 'button', class: 'ss-card ss-choice', 'data-do': act, onclick: run,
}, icon(uiIcon(ic, 24)), h('span', {}, h('b', {}, title), h('small', {}, sub)));

/** How large a project is, in a word: what opening it and working in it ask of the computer. */
const sizeOf = (elements: number) => (elements < 1000 ? 'Light' : elements < 10000 ? 'Medium' : 'Heavy');
type Starter = ReturnType<typeof starterList>[number];
/** One of them as a card: its picture, what is in it and, where it says how many elements it has, how large it is beside the largest. */
function sampleCard(s: Starter, largest: number, run: () => unknown): HTMLElement {
  const bar = h('i', { style: { width: `${Math.max(3, 100 * (s.elements ?? 0) / largest)}%` } });
  return h('button', { type: 'button', class: 'ss-sample', 'data-do': `starter:${s.id}`, onclick: run },
    h('span', { class: 'ss-sample-art' }, s.picture ? h('img', { src: s.picture, alt: '' }) : icon(uiIcon('model', 48))),
    h('span', { class: 'ss-sample-in' },
      h('span', { class: 'ss-sample-name' }, h('b', {}, s.label), s.tag ? h('span', { class: 'ss-tag' }, s.tag) : null),
      h('small', {}, s.about ?? 'To try things out'),
      s.elements ? h('span', { class: 'ss-size' }, h('strong', {}, sizeOf(s.elements)), h('span', {}, `${s.elements.toLocaleString()} elements`)) : null,
      s.elements ? h('span', { class: 'ss-bar', 'aria-hidden': 'true' }, bar) : null));
}

/** All of them, side by side, light to heavy: each opens as it is clicked. `done`: what follows, whether it opened or not. */
export function sampleCards(done?: () => void): HTMLElement {
  const list = starterList(), largest = Math.max(1, ...list.map((s) => s.elements ?? 0));
  // (a script makes the project as it is opened, which can take a slower computer a few seconds: the card
  // says so, and is given a frame to show it in, as the page draws nothing while the script runs)
  const pick = (id: string) => once(async () => {
    const said = box.querySelector(`[data-do="starter:${id}"] small`), was = said?.textContent ?? '';
    if (said) said.textContent = 'Opening...';
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
    try { await app.files.openStarter(id); } finally { if (said) said.textContent = was; done?.(); }
  });
  const box = h('div', { class: 'ss-samples' }, ...list.map((s) => sampleCard(s, largest, () => pick(s.id))));
  return box;
}

/** Choose a sample model, and open it. Where there is one alone, it opens at once. */
export function openSample(): void {
  const list = starterList(), only = list[0];
  if (!only) return;
  if (list.length === 1) { void once(() => app.files.openStarter(only.id)); return; }
  app.dialogs.modal({
    title: 'Open a sample model', width: `min(${40 + 306 * list.length}px, 94vw)`,
    build: (b, api) => { b.append(sampleCards(() => api.close())); },
    buttons: [{ label: 'Cancel' }],
  });
}
