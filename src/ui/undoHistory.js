// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The small arrows beside Undo and Redo at the top of the window: each drops down the last ten
// named steps (newest at the top). Pointing at a step marks it and every step above it; clicking
// takes them all back (or forward) in one go. See src/model/history.js.
import { app } from '../ctx.js';
import { historyList, stepHistory, historyMessage, HISTORY_SHOWN } from '../model/history.js';
import { esc } from './widgets.js';
                                                        
import { part } from './dom.js';

const CSS = `
.qat button.qat-hist { width: 24px; margin-left: -3px; padding: 0; } /* (24 px wide: WCAG 2.5.8's least target) */
.qat button.qat-hist svg { width: 9px; height: 9px; }
.menu.hist-menu { min-width: 240px; padding: 4px; }
.menu.hist-menu .hist-head { padding: 6px 10px 4px; color: var(--muted); font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; }
.menu.hist-menu .mi { justify-content: flex-start; gap: 10px; padding: 6px 10px; }
.menu.hist-menu .mi .hist-n { min-width: 16px; color: var(--muted); font-size: 11px; text-align: right; font-variant-numeric: tabular-nums; }
.menu.hist-menu .mi.on { background: var(--accent-bg, var(--hover)); }
.menu.hist-menu .hist-foot { padding: 6px 10px 4px; border-top: 1px solid var(--border-2); margin-top: 4px; color: var(--muted); font-size: 12px; }
`;

function ensureCSS(doc = document) {
  if (doc.getElementById('undo-history-css')) return;
  const s = doc.createElement('style');
  s.id = 'undo-history-css';
  s.textContent = CSS;
  doc.head.append(s);
}

const CHEVRON = '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** The drop-down arrow that goes right after the Undo (which = 'undo') or Redo button. */
export function historyArrow(which              )                    {
  ensureCSS();
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'qat-hist';
  b.dataset.hist = which;
  b.innerHTML = CHEVRON;
  b.title = which === 'redo' ? 'Redo History: redo several steps at once' : 'Undo History: undo several steps at once';
  b.setAttribute('aria-label', b.title);
  b.setAttribute('aria-haspopup', 'listbox');
  b.onclick = (e) => { e.stopPropagation(); openHistory(which, b); };
  return b;
}

/** Keeps the arrows enabled only while there is something to undo or redo. */
export function refreshHistoryArrows(q                               ) {
  for (const b of q?.querySelectorAll?.                   ('button.qat-hist') || []) {
    const which = b.dataset.hist;
    b.disabled = !(which === 'redo' ? app.doc?.canRedo() : app.doc?.canUndo());
  }
}

/** Undo or redo the newest `n` steps, and say so in the status bar. */
export function runHistory(which              , n        )           {
  if (!app.doc || app.doc.tx) return [];
  const names = stepHistory(app.doc, which, n);
  if (names.length) app.ui?.setPrompt?.(historyMessage(which, names));
  else app.ui?.toast?.(historyMessage(which, names));
  app.ribbon?.refreshState?.();
  return names;
}

/** The list of steps under the arrow (or at the pointer, for the command). */
export function openHistory(which               = 'undo', anchor                 = null) {
  if (!app.doc) return;
  const list = historyList(app.doc, which, HISTORY_SHOWN);
  app.ui?.closeMenus?.();
  if (!list.length) { app.ui?.toast?.(which === 'redo' ? 'Nothing to redo.' : 'Nothing to undo.'); return; }
  const root                     = app.ui?.win?.menuRoot?.() || document.getElementById('menus');
  if (!root) return;
  ensureCSS(root.ownerDocument);
  const m = root.ownerDocument.createElement('div');
  m.className = 'menu hist-menu';
  m.setAttribute('role', 'listbox');
  m.addEventListener('contextmenu', (e) => e.preventDefault());
  const verb = which === 'redo' ? 'Redo' : 'Undo';
  const more = (which === 'redo' ? app.doc.redoStack.length : app.doc.undoStack.length) - list.length;
  m.innerHTML = `<div class="hist-head">${verb} History</div>${list.map((s, i) => `<div class="mi" role="option" data-n="${i + 1}"><span class="hist-n">${i + 1}</span><span>${esc(s.name)}</span></div>`).join('')}<div class="hist-foot">${verb} 1 step${more > 0 ? ` (${more} older not shown)` : ''}</div>`;
  const rows = [...m.querySelectorAll             ('.mi')];
  const foot = part(m, '.hist-foot');
  const mark = (n        ) => {
    rows.forEach((r, i) => { r.classList.toggle('on', i < n); });
    foot.textContent = `${verb} ${n} step${n === 1 ? '' : 's'}${more > 0 ? ` (${more} older not shown)` : ''}`;
  };
  for (const r of rows) {
    const n = Number(r.dataset.n);
    r.onmouseenter = () => mark(n);
    r.onclick = () => { app.ui?.closeMenus?.(); runHistory(which, n); };
  }
  mark(1);
  root.append(m);
  const w = root.ownerDocument.defaultView || window;
  const a = anchor?.getBoundingClientRect?.();
  const r = m.getBoundingClientRect();
  const x = a ? a.left - 34 : (w.innerWidth - r.width) / 2;
  const y = a ? a.bottom + 4 : 80;
  m.style.left = `${Math.max(4, Math.min(x, w.innerWidth - r.width - 6))}px`;
  m.style.top = `${Math.max(4, Math.min(y, w.innerHeight - r.height - 6))}px`;
}
