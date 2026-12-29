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

/** Choose a sample model, and open it. Where there is one alone, it opens at once. */
export function openSample(): void {
  const list = starterList(), only = list[0];
  if (!only) return;
  if (list.length === 1) { void once(() => app.files.openStarter(only.id)); return; }
  app.dialogs.modal({
    title: 'Open a sample model', width: 'min(520px, 94vw)',
    build: (b, api) => {
      // (a script makes the project as it is opened, which can take a slower computer a few seconds: the card
      // says so, and is given a frame to show it in, as the page draws nothing while the script runs)
      const pick = (id: string) => once(async () => {
        const said = b.querySelector(`[data-do="starter:${id}"] small`);
        if (said) said.textContent = 'Opening...';
        await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
        try { await app.files.openStarter(id); } finally { api.close(); }
      });
      b.append(h('div', { class: 'ss-choices' },
        ...list.map((s) => choice(`starter:${s.id}`, 'model', s.label, s.about ?? 'To try things out', () => pick(s.id)))));
    },
    buttons: [{ label: 'Cancel' }],
  });
}
