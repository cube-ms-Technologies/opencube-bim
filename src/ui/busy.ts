// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Long jobs (importing or linking large IFC files, saving a large project): a panel that says
// what is happening, how far it has got and how long it has taken, with Cancel, and a busy
// cursor while it runs. The work itself runs in a worker or in slices, so the page keeps
// drawing and answering throughout.
import { app } from '../ctx.js';
import type { MakeElement } from './widgets.js';

let busy = 0;
/** The busy cursor (an arrow with a spinner: the page can still be used) while a job runs. */
export function busyCursor(on: boolean) {
  busy = Math.max(0, busy + (on ? 1 : -1));
  try { document.documentElement.classList.toggle('cube-busy', busy > 0); } catch { /* no page (tests) */ }
}

let working = false;
/** Run what a button does once at a time: opening a project takes a moment, and a second click would open it twice. */
export async function once(run: () => unknown) {
  if (working) return;
  working = true;
  busyCursor(true);
  try { await run(); } finally { working = false; busyCursor(false); }
}

const fmtTime = (ms: number) => { const s = Math.round(ms / 1000); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`; };
// a step of one (parsing, reading relations) has no meaningful percentage: the bar just moves
const pct = (done: number, total: number) => (total > 1 ? Math.max(0, Math.min(100, Math.round((100 * done) / total))) : null);

/** What a progress panel is opened with: its title, the names of the queued jobs, a note under them and Cancel's label. */
interface ProgressOptions { title: string; items?: string[]; note?: string; cancelLabel?: string }

/** A progress panel. items: names of the queued jobs (files), shown with their state.
 *  -> { signal, set(text, done, total), item(i, state, note), close() } */
export function progressPanel({ title, items = [], note = '', cancelLabel = 'Cancel' }: ProgressOptions) {
  const h: MakeElement = app.dialogs.h;
  const ctl = new AbortController();
  const t0 = Date.now();
  let label: HTMLElement | undefined, bar: HTMLElement | undefined, fill: HTMLElement | undefined, time: HTMLElement | undefined, rows: HTMLElement[] = [];
  let finished = false;
  busyCursor(true);
  const api = app.dialogs.modal({
    title, width: 520,
    build: (b: HTMLElement) => {
      label = h('div', { class: 'pg-label' }, 'Starting…');
      fill = h('div', { class: 'pg-fill' });
      bar = h('div', { class: 'pg-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100' }, fill);
      time = h('div', { class: 'pg-time note' }, '');
      b.append(label, bar, time);
      if (items.length > 1) {
        const list = h('div', { class: 'pg-list' });
        rows = items.map((name) => {
          const st = h('span', { class: 'pg-st' }, 'Waiting');
          list.append(h('div', { class: 'pg-row' }, h('span', { class: 'pg-name', title: name }, name), st));
          return st;
        });
        b.append(list);
      }
      if (note) b.append(h('div', { class: 'note', style: 'margin-top:8px' }, note));
    },
    buttons: [{ label: cancelLabel, run: () => { ctl.abort(); return false; } }],
    onClose: () => { if (!finished) ctl.abort(); },
  });
  api.dlg.classList.add('pg-dlg');
  const tick = setInterval(() => { if (time) time.textContent = `Time: ${fmtTime(Date.now() - t0)}`; }, 500);
  ctl.signal.addEventListener('abort', () => { if (label && !finished) label.textContent = 'Cancelling…'; });
  return {
    signal: ctl.signal,
    set(text: string, done = 0, total = 0) {
      const p = pct(done, total);
      if (label) label.textContent = p == null ? text : `${text} (${p}%)`;
      if (fill && bar) { fill.style.width = p == null ? '100%' : `${p}%`; bar.classList.toggle('pg-indet', p == null); bar.setAttribute('aria-valuenow', String(p ?? 0)); }
    },
    item(i: number, state: string, cls = '') { const st = rows[i]; if (st) { st.textContent = state; st.className = `pg-st ${cls}`; } },
    close() { finished = true; clearInterval(tick); busyCursor(false); api.close(); },
    elapsed: () => Date.now() - t0,
  };
}

/** A status-bar note with a percentage, for jobs that do not need a panel (saving). */
export function statusProgress(text: string, done?: number, total?: number) {
  const p = pct(done ?? 0, total ?? 0); // (with no total, there is no percentage)
  app.ui?.setPrompt?.(p == null ? text : `${text} ${p}%`);
}
