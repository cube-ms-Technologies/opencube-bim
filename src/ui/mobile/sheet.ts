// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The viewer's sheets: panels that come up from the bottom of the screen, where a thumb reaches them. One is open at a
// time. It goes by its cross, by a pull down on its handle, by a tap beside it where the rest is dimmed, by Escape and by
// the phone's own Back (src/ui/mobile/back.js).
import { uiIcon } from '../brand.js';
import { h } from '../widgets.js';
import { syncBack } from './back.js';
import { tidyPage } from './touch.js';

/** A sheet from the bottom of the screen: a title, what is under it, and a cross. */
export interface Sheet { el: HTMLElement; body: HTMLElement; close(): void }
export interface SheetOptions {
  title: string;
  /** A line under the title. */
  sub?: string;
  /** A class of its own, for its style. */
  cls?: string;
  /** Dim what is behind: a tap there closes it. Without it the view behind stays in use. */
  veil?: boolean;
  /** It was pulled up by its handle. */
  onUp?(): void;
  /** It was pulled down: true where it only became smaller and stays open. */
  onDown?(): boolean;
  /** It closed, by whatever closed it. */
  onClose?(): void;
}

const PULL = 60; // (CSS pixels a pull goes before it counts; a quick one counts sooner)
let open: Sheet | null = null;
let sheets = 0;

export const sheetOpen = (): boolean => !!open;
export function closeSheet(): void { open?.close(); }

// (the tools are drawn again as one goes on or off: the button that has the place of one that is gone)
const drawnAgain = (was: HTMLElement | null) => (was?.dataset.tool ? document.querySelector<HTMLElement>(`#mv [data-tool="${was.dataset.tool}"]`) : null);

/** Open a sheet (one at a time: another that is open closes). */
export function openSheet(o: SheetOptions): Sheet {
  closeSheet();
  const root = document.getElementById('mv') || document.body;
  const opener = document.activeElement as HTMLElement | null;
  const id = `mv-sheet-${++sheets}`;
  const el = h('section', {
    class: ['mv-sheet', o.cls].filter(Boolean).join(' '), role: 'dialog', 'aria-modal': o.veil ? 'true' : null, 'aria-labelledby': id, tabindex: '-1',
  });
  const handle = h('div', { class: 'mv-pull' }, h('div', { class: 'mv-grab' }),
    h('div', { class: 'mv-title' }, h('h2', { id }, o.title), o.sub ? h('p', {}, o.sub) : null));
  const cross = h('button', { type: 'button', class: 'mv-x', 'aria-label': 'Close', html: uiIcon('cross', 22) });
  const body = h('div', { class: 'mv-body' });
  el.append(handle, cross, body);
  const veil = o.veil ? h('div', { class: 'mv-veil' }) : null;
  const sheet: Sheet = {
    el, body,
    close() {
      if (open !== sheet) return;
      open = null;
      el.remove();
      veil?.remove();
      document.removeEventListener('keydown', key, true);
      o.onClose?.();
      if (document.activeElement === document.body) (opener?.isConnected ? opener : drawnAgain(opener))?.focus?.({ preventScroll: true });
      syncBack();
      tidyPage(); // (two fingers that rested on it)
    },
  };
  const key = (e: KeyboardEvent) => {
    if (document.querySelector('.modal-back')) return; // (a dialog over it has the keys)
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); sheet.close(); return; }
    if (e.key === 'Tab' && o.veil) keepIn(el, e);
  };
  cross.onclick = () => sheet.close();
  if (veil) veil.onclick = () => sheet.close();
  document.addEventListener('keydown', key, true);
  pull(el, handle, (up) => {
    if (up) o.onUp?.();
    else if (!o.onDown?.()) sheet.close();
  });
  if (veil) root.append(veil);
  root.append(el);
  open = sheet;
  if (o.veil) el.focus({ preventScroll: true });
  syncBack();
  return sheet;
}

/** Tab goes round what is in a sheet that dims the rest. */
export function keepIn(el: HTMLElement, e: KeyboardEvent): void {
  const all = [...el.querySelectorAll<HTMLElement>('button, a[href], input, select, [tabindex="0"]')]
    .filter((x) => x.getClientRects().length && !(x as HTMLButtonElement).disabled);
  if (!all.length) { e.preventDefault(); return; }
  const at = all.indexOf(document.activeElement as HTMLElement), last = all.length - 1;
  const to = e.shiftKey ? (at <= 0 ? last : -1) : (at < 0 || at === last ? 0 : -1);
  if (to < 0) return;
  e.preventDefault();
  all[to].focus();
}

// the handle, drawn up or down: the sheet follows the finger down, and springs back where it did not go far enough
function pull(el: HTMLElement, handle: HTMLElement, done: (up: boolean) => void) {
  let from: { y: number; t: number; id: number } | null = null;
  const by = (e: PointerEvent) => (from ? e.clientY - from.y : 0);
  handle.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    from = { y: e.clientY, t: e.timeStamp, id: e.pointerId };
    handle.setPointerCapture(e.pointerId);
    el.classList.add('pulled');
  });
  handle.addEventListener('pointermove', (e) => { if (from?.id === e.pointerId) el.style.transform = `translateY(${Math.max(0, by(e))}px)`; });
  const end = (e: PointerEvent) => {
    if (from?.id !== e.pointerId) return;
    const dy = by(e), quick = Math.abs(dy) > 16 && Math.abs(dy) / Math.max(1, e.timeStamp - from.t) > 0.5;
    from = null;
    el.classList.remove('pulled');
    el.style.transform = '';
    if (e.type === 'pointerup' && (Math.abs(dy) > PULL || quick)) done(dy < 0);
  };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
}
