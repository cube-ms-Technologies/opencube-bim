// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The viewer's first page: a file from the device, the sample models, and what was opened before. One thing opens at a
// time: what was pressed says that it opens, and the rest waits. With a model open behind it (the house button over a
// model leads here), the way back to that comes first.
import { app } from '../../ctx.js';
import { APP_NAME, cubeTile, uiIcon } from '../brand.js';
import { device } from '../device.js';
import { fmtWhen, projectId } from '../recent.js';
import { starterList } from '../samples.js';
import { h } from '../widgets.js';
import { pictureFor } from './kept.js';
import { openMenu } from './menu.js';
import { before, canForget, forget, lastWord, openBefore, openFile, openName, openStarter } from './open.js';
import type { Before } from './open.js';

const HEAVY = 10000; // (elements: a phone takes many seconds over them, and says so before it is asked to)
const FIRST = 8; // (of what was opened before; the rest are one press away)

let page: HTMLElement | null = null;
let busy = false;

const thing = () => (device() === 'tablet' ? 'tablet' : 'phone');
const art = (svg: string) => h('span', { class: 'mvh-pic', 'aria-hidden': 'true', html: svg });
const photo = (src: string) => h('span', { class: 'mvh-pic' }, h('img', { src, alt: '' }));

/** A card to press: its picture, a name, and a few words, in whose place it says that it opens. */
function card(id: string, picture: HTMLElement, name: string, about: string, press: (card: HTMLElement) => void) {
  const go = h('button', { type: 'button', class: 'mvh-go', 'data-do': id, onclick: () => press(go) },
    picture, h('span', { class: 'mvh-what' }, h('b', {}, name), h('small', { class: 'mvh-says' }, about)));
  return h('div', { class: 'mvh-card' }, go);
}

/** The picture of a project in place of the cube its card starts with, where there is one. */
async function picture(of: string | undefined, card: HTMLElement) {
  const src = await pictureFor(of).catch(() => null);
  if (src) card.querySelector('.mvh-pic')?.replaceWith(photo(src));
}

/** What was pressed says that it opens, and nothing else can be pressed; the function it gives back puts both back. */
function opening(pressed: HTMLElement): () => void {
  const says = pressed.querySelector('.mvh-says'), was = says?.textContent ?? '';
  busy = true;
  page?.classList.add('busy');
  pressed.classList.add('on');
  if (says) says.textContent = 'Opening...';
  return () => {
    busy = false;
    page?.classList.remove('busy');
    pressed.classList.remove('on');
    if (says) says.textContent = was;
  };
}

/** Show the viewer's first page in `root`: samples, files, what was opened before. `opened`: a model was opened from it. */
export function showHome(root: HTMLElement, opened: () => void): void {
  hideHome();
  const press = async (pressed: HTMLElement, run: () => Promise<boolean>) => {
    if (busy) return;
    const back = opening(pressed), here = page;
    const done = await run();
    back();
    if (page !== here) return; // (the full editor was opened meanwhile)
    if (done) opened(); else void fill();
  };
  // A file: nothing is busy while it is being chosen, and a phone may never say that none was.
  const file = h('button', {
    type: 'button', class: 'mv-b pri mvh-file', 'data-do': 'file',
    onclick: async () => {
      if (busy) return;
      let back: (() => void) | null = null;
      const here = page, done = await openFile(() => { back = opening(file); });
      (back as (() => void) | null)?.();
      if (page !== here) return;
      if (done) opened(); else if (back) void fill();
    },
  }, h('span', { class: 'mvh-ic', html: uiIcon('open', 22) }), h('span', { class: 'mvh-says' }, 'Open a file'));

  const word = lastWord(), name = openName();
  const samples = starterList().map((s) => {
    const heavy = (s.elements ?? 0) >= HEAVY ? `. Heavy, so slower on a ${thing()}` : '';
    return card(`starter:${s.id}`, s.picture ? photo(s.picture) : art(uiIcon('model', 44)), s.label, (s.about ?? 'To try things out') + heavy,
      (go) => press(go, () => openStarter(s.id)));
  });
  const past = h('section', { class: 'mvh-part', hidden: true, 'aria-labelledby': 'mvh-past' });

  page = h('div', { class: 'mvh', role: 'main' }, h('div', { class: 'mvh-in' },
    h('header', { class: 'mvh-head' },
      h('div', { class: 'mvh-title' }, h('h1', {}, 'View a model'), h('p', {}, `${APP_NAME} on your ${thing()}`)),
      file,
      h('button', {
        type: 'button', class: 'mv-rb mvh-menu', 'aria-label': 'Menu', 'data-do': 'menu', html: uiIcon('dots', 26), onclick: () => { if (!busy) openMenu(); },
      })),
    word ? h('p', { class: 'mvh-word', role: 'status' }, h('span', { class: 'mvh-ic', html: uiIcon('info', 22) }), h('span', {}, word)) : null,
    name ? h('section', { class: 'mvh-part mvh-now' }, backTo(name, opened)) : null,
    samples.length ? h('section', { class: 'mvh-part', 'aria-labelledby': 'mvh-samples' },
      h('h2', { id: 'mvh-samples' }, 'Sample models'), h('div', { class: 'mvh-cards mvh-samples' }, ...samples)) : null,
    past));
  root.append(page);

  // what was opened before, once the browser has said (it is below the rest, so nothing on the page moves)
  let all = false;
  const fill = async () => {
    const here = page, list = await before();
    if (page !== here || busy) return;
    past.replaceChildren(h('h2', { id: 'mvh-past' }, 'Opened before'), ...(list.length ? cards(list) : [none()]));
    past.hidden = false;
  };
  const cards = (list: Before[]) => {
    const shown = all ? list : list.slice(0, FIRST);
    const more = list.length > shown.length
      ? h('button', { type: 'button', class: 'mv-b mvh-more', onclick: () => { all = true; void fill(); } }, `Show ${list.length - shown.length} more`) : null;
    return [h('div', { class: 'mvh-cards' }, ...shown.map((b) => past1(b, press, fill))), more].filter((x) => !!x);
  };
  void fill();
}

/** The model that is open behind this page. */
function backTo(name: string, opened: () => void) {
  const c = card('back', art(cubeTile()), `Back to ${name}`, 'It is still open', () => { if (!busy) opened(); });
  if (app.doc) void picture(projectId(app.doc), c);
  return c;
}

/** Something opened before: it opens, and, where the viewer keeps it, can be taken off the list, which asks first. */
function past1(b: Before, press: (card: HTMLElement, run: () => Promise<boolean>) => void, refresh: () => void) {
  const c = card(b.id, art(cubeTile()), b.name, `${b.about}. ${fmtWhen(b.when)}`, (go) => press(go, () => openBefore(b)));
  void picture(b.project, c);
  if (!canForget(b)) return c;
  const go = c.querySelector<HTMLElement>('.mvh-go');
  const remove = h('button', { type: 'button', class: 'mvh-rm', 'aria-label': `Remove ${b.name}`, html: uiIcon('trash', 22), onclick: () => ask() });
  const ask = () => {
    if (busy || !go) return;
    const yes = h('button', { type: 'button', class: 'mv-b mvh-yes', onclick: async () => { await forget(b); refresh(); } }, 'Remove');
    const no = h('button', { type: 'button', class: 'mv-b', onclick: () => { c.replaceChildren(go, remove); remove.focus(); } }, 'Keep');
    c.replaceChildren(h('div', { class: 'mvh-ask', role: 'group', 'aria-label': `Remove ${b.name}?` },
      h('p', {}, h('b', {}, `Remove ${b.name}?`), h('small', {}, `It goes from this ${thing()} only. Your file stays where it is.`)),
      h('div', { class: 'mvh-pair' }, no, yes)));
    no.focus();
  };
  c.append(remove);
  return c;
}

/** Nothing was opened yet: what will be here. */
const none = () => h('div', { class: 'mvh-none' }, h('span', { class: 'mvh-ic', html: uiIcon('clock', 26) }),
  h('p', {}, `Nothing yet. Open an IFC file or a project: it is kept on this ${thing()}, and nowhere else, so you can open it again from here.`));

export function hideHome(): void {
  page?.remove();
  page = null;
  busy = false;
}
