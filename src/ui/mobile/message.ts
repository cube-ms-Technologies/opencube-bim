// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The message of the first visit on a phone or a tablet: the app is made for laptops and desktops, and here it shows
// models. It is over the viewer's first page, and is said once on a device (app.prefs.mobileTold).
import { app } from '../../ctx.js';
import { APP_NAME } from '../brand.js';
import { device } from '../device.js';
import { starterList } from '../samples.js';
import { savePrefs } from '../theme.js';
import { h } from '../widgets.js';
import { laptop } from './laptop.js';

/** Where the app is, as a link to send: without what the address asks of this page. */
const address = () => `${location.origin}${location.pathname}`;

/** Send it with what the device sends things with, else put it on the clipboard. What came of it, in words, or '' (they thought better of it). */
async function send(): Promise<string> {
  const url = address();
  if (navigator.share) {
    try { await navigator.share({ title: APP_NAME, url }); return 'Sent. Open it in a browser on your computer.'; } catch (e) {
      if ((e as Error | undefined)?.name === 'AbortError') return '';
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return 'The link is copied. Paste it into a message to yourself.';
  } catch { /* (no clipboard here: the address is shown) */ }
  return `Open this address on your computer: ${url}`;
}

/** Say, once on a device, that the app is made for laptops and desktops. Resolves when it was read (at once where it was before). */
export function tellOnce(root: HTMLElement): Promise<void> {
  if (app.prefs.mobileTold) return Promise.resolve();
  const thing = device() === 'tablet' ? 'tablet' : 'phone';
  const samples = starterList(), model = (samples.find((s) => s.id === 'clinic') ?? samples[0])?.picture;
  return new Promise((resolve) => {
    const said = h('p', { class: 'mvm-said', role: 'status' });
    const go = h('button', { type: 'button', class: 'mv-b pri', 'data-do': 'continue' }, `Continue on this ${thing}`);
    const link = h('button', { type: 'button', class: 'mv-b', 'data-do': 'send' }, 'Send the link to my computer');
    const text = h('div', { class: 'mvm-text' }, h('h2', { id: 'mvm-title' }, 'Made for laptops and desktops'),
      h('p', {}, `${APP_NAME} works best with a large screen, a mouse and a keyboard.`),
      h('p', {}, `On this ${thing} you can view models: turn them, cut them open, measure and read the details. To edit, use a computer.`));
    const box = h('div', { class: 'mvm', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'mvm-title', tabindex: '-1' },
      h('div', { class: 'mvm-pic', html: laptop(model) }), text, h('div', { class: 'mvm-acts' }, go, link, said));
    const veil = h('div', { class: 'mvm-veil' }, box);
    const from = document.activeElement as HTMLElement | null, behind = [...root.children] as HTMLElement[];
    const read = () => {
      app.prefs.mobileTold = true;
      savePrefs();
      veil.remove();
      for (const b of behind) b.inert = false;
      from?.focus?.();
      resolve();
    };
    go.onclick = read;
    link.onclick = async () => { said.textContent = await send(); };
    // (heard before the app's own keys: src/ui/shell.js listens on the document)
    veil.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); read(); } });
    root.append(veil);
    for (const b of behind) b.inert = true; // (nothing behind it is reached meanwhile, by a finger, a key or a screen reader)
    box.focus({ preventScroll: true }); // (it is read out from its title; no button is chosen for them)
  });
}
