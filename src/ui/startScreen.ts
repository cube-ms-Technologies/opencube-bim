// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The start screen: what the app opens on, before any project. Someone new is welcomed and offered the tour and the
// sample project; someone back finds the project they left, one press of Enter away, and the others this browser keeps.
// Both can start a project, open a file (or drop one anywhere on the screen), and find help.
//
// It is not in the way of work: a page loaded again goes straight back to the project that was open in that tab, a
// box at its foot turns it off, and nothing on it has to be filled in. File > Start Screen shows it at any time,
// over the open project, which stays as it is. ?nostart (automated runs) leaves it out, and so may an edition
// (its manifest's "kernel": { "startScreen": false }: docs/PLUGINS.md).
//
// On a large screen it has more to show, not larger letters: the recent projects as cards with their pictures
// (src/ui/pictures.js), the sample models, and what is new in a few words. How much is `room` below; styles/start.css
// lays it out at the same widths.
//
// Whatever opens a project closes it: it listens for the project being shown (docattach), so a file, a dialog or a
// plugin needs to know nothing of it. While it is up the editor behind it is inert. Styles: styles/start.css.
import { app, shell } from '../ctx.js';
import { browserCaches, fileOpeners } from '../kernel/api.js';
import { storageKey } from '../kernel/namespace.js';
import { UNFILLED } from '../model/template.js';
import { APP_NAME, branding, COMMIT, cubeTile, sourceOf, startArt, themeNames, uiIcon, VERSION } from './brand.js';
import { once } from './busy.js';
import { chooseEditor, viewerIsFor, viewing } from './device.js';
import { byId } from './dom.js';
import { initPictures, pictureOf, takePicture, tidyPictures } from './pictures.js';
import { fmtWhen, projectId } from './recent.js';
import { choice, icon, openSample, sampleCards, starterList } from './samples.js';
import { setupDialog } from './setup.js';
import { applyTheme, THEME_ICONS } from './theme.js';
import { endTour, takeTour, tourSteps } from './tour.js';
import { cleanName } from './welcome.js';
import { latestNews, newsSeen, whatsNewDialog } from './whatsnew.js';
import { h } from './widgets.js';
import type { Kid } from './dialogs.js';
import type { KeptProject } from './recent.js';
import type { Doc } from '../model/doc.js';

/** What the screen asks of the app: to take the name given, and to keep the preferences. */
export interface StartHost { setUser(name: string | null): void; savePrefs(): void }

// (kept for the tab, not the browser: a page loaded again goes back to its project, a new tab starts here)
const IN_PROJECT = storageKey('inProject');
let host: StartHost | null = null;
let edition = true;
let el: HTMLElement | null = null;
let onOpened: (() => void) | null = null;
let news = false; // (the screen has listed What's new)

/**
 * How much there is room for: whether it is a large screen, how many of the other projects are listed (the dialog has them
 * all), and with how many of those at most the sample models show as well (-1: not at all).
 */
interface Room { large: boolean; projects: number; samples: number }
function room(): Room {
  if (innerWidth < 1600) return { large: false, projects: 5, samples: -1 };
  const across = innerWidth >= 2800 ? 6 : innerWidth >= 2200 ? 5 : 4; // (the widths and columns of styles/start.css)
  return {
    large: true, projects: across * (innerHeight < 860 ? 1 : innerHeight < 1500 ? 2 : 3),
    samples: innerHeight < 860 ? -1 : innerHeight < 940 ? 0 : across,
  };
}
// (the parts that show more or less with the room there is, each made again as that changes)
let fitted: ((to: Room) => void)[] = [];
let fittedTo = '';
function fitRoom() {
  const to = room(), said = JSON.stringify(to);
  if (said === fittedTo) return;
  fittedTo = said;
  for (const part of fitted) part(to);
}
/** Make a part of the screen for the room there is, now and whenever that changes. */
function fitting(part: (to: Room) => void) { fitted.push(part); part(room()); }

/** Whether the edition starts on the start screen (its manifest's kernel setting startScreen: src/builtin.js). */
export function setStartScreen(on: unknown): void { edition = on !== false; }
export const editionStartsOnScreen = () => edition;
export const startScreenShown = () => !!el;

const wanted = () => asksSetup() && app.prefs.startScreen !== false;
/** Whether this page asks how the interface is to be, with someone's first project. */
export const asksSetup = () => edition && !new URLSearchParams(location.search).has('nostart');
/** Whether the app starts here: not where the edition or the user turned it off, nor in a tab that had a project open. */
export function startsOnScreen(): boolean {
  if (!wanted()) return false;
  try { return !sessionStorage.getItem(IN_PROJECT); } catch { return true; } // (storage off: there is no telling)
}

/** A project is open in the editor: this tab, loaded again, goes back to it. */
export function inProject(): void {
  try { sessionStorage.setItem(IN_PROJECT, '1'); } catch { /* storage off */ }
}

/** Listen for projects being opened, which close the screen (src/app.js, once). One opened in the viewer is not the editor's. */
export function initStartScreen(to: StartHost): void {
  host = to;
  app.bus.on('docattach', () => {
    if (!viewing()) inProject();
    closeStartScreen();
  });
  initPictures(() => wanted() && !viewing());
  // (File > Browser Storage lists what the viewer keeps too, and clears it; its module is loaded then)
  const viewed = () => import('./mobile/kept.js');
  browserCaches.register('viewer', {
    label: 'Files opened in the viewer', order: 100, note: 'Kept so that a phone or a tablet opens them again without the file.',
    info: async () => (await viewed()).keptSize(), clear: async () => (await viewed()).clearKept(),
  });
}

/** Start on the screen: resolves once a project is open. */
export async function startOnScreen(): Promise<void> {
  const opened = new Promise<void>((resolve) => { onOpened = resolve; });
  const main = show();
  const stopped = await app.files.sayStopped();
  await fill(main, stopped);
  await opened;
  if (news) newsSeen();
}

/** File > Start Screen: over the open project. */
export async function openStartScreen(): Promise<void> {
  if (!el) await fill(show(), new Set());
}

/** Take the screen away: the editor behind it is worked again. */
export function closeStartScreen(): void {
  if (!el) return;
  el.remove();
  el = null;
  byId('app').inert = false;
  fitted = [];
  removeEventListener('resize', fitRoom);
  for (const [type, fn] of DROPS) document.removeEventListener(type, fn);
  onOpened?.();
  onOpened = null;
}

/**
 * A key pressed while the screen is up, which is never the model's: Enter goes on with the project (where no button has
 * the focus), Escape goes back to the open one, Ctrl+O opens a file, and Ctrl+S has nothing to save. Whether it is up.
 */
export function startScreenKey(e: KeyboardEvent): boolean {
  if (!el) return false;
  const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
  if (k === 'enter' && document.activeElement === document.body) el.querySelector<HTMLElement>('[data-do=continue]')?.click();
  if (k === 'escape' && app.doc) { e.preventDefault(); closeStartScreen(); }
  if (ctrl && (k === 'o' || k === 's')) e.preventDefault();
  if (ctrl && k === 'o') app.files.open();
  return true;
}

/**
 * The first project someone makes, or opens from a file or the samples (src/ui/files.ts), is where the interface is set
 * up: over it, so that each choice shows in it. `was`: the project open before, which is still open where nothing came of
 * it. Dialogs of the opening itself come first. Not where the app does not start on this screen. `then` (the tour) comes
 * after it, or at once where it is not asked.
 */
export function setUpOnFirst(was: Doc | null, then?: () => void): void {
  if (!app.prefs || app.prefs.setUp || !asksSetup() || viewing()) { then?.(); return; }
  if (busyWithDialog()) { setTimeout(() => setUpOnFirst(was, then), 100); return; }
  if (!app.doc || app.doc === was || el) return;
  // (what was said of the project as it opened would be over the dialog: it is shown again after)
  const said = [...document.querySelectorAll<HTMLElement>('.toast')];
  for (const t of said) t.remove();
  setupDialog(() => {
    for (const t of said) shell().showToast(t.cloneNode(true) as HTMLElement); // (its own time runs out)
    then?.();
  });
}

// ---------------------------------------------------------------- a file dropped on it
const dropped = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
const busyWithDialog = () => !!document.querySelector('.modal-back');
function onDragOver(e: DragEvent) {
  if (!dropped(e)) return;
  e.preventDefault(); // (a file dropped elsewhere on the page would take the browser to it)
  if (e.dataTransfer) e.dataTransfer.dropEffect = busyWithDialog() ? 'none' : 'copy';
  el?.classList.toggle('drop', !busyWithDialog());
}
function onDragLeave(e: DragEvent) { if (!e.relatedTarget) el?.classList.remove('drop'); }
async function onDrop(e: DragEvent) {
  if (!dropped(e)) return;
  e.preventDefault();
  el?.classList.remove('drop');
  const list = [...(e.dataTransfer?.files || [])];
  if (!list.length || busyWithDialog()) return;
  if (list.length > 1) { shell().toast('Drop one file at a time. File > Import IFC takes several models at once.', 'warn'); return; }
  // (where the browser gives a handle, Save writes back to the file dropped; it is asked for before anything is awaited)
  const item = e.dataTransfer?.items[0] as (DataTransferItem & { getAsFileSystemHandle?(): Promise<FileSystemHandle | null> }) | undefined;
  const handle = await item?.getAsFileSystemHandle?.().catch(() => null);
  if (handle?.kind === 'directory') { shell().toast('Drop a file, not a folder.', 'warn'); return; }
  await app.files.openFile(list[0], (handle as FileSystemFileHandle | null | undefined) ?? null);
}
const DROPS: [string, EventListener][] = [
  ['dragover', onDragOver as EventListener], ['dragleave', onDragLeave as EventListener], ['drop', onDrop as unknown as EventListener],
];

// ---------------------------------------------------------------- its parts
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const count = (n: number) => `${n.toLocaleString()} element${n === 1 ? '' : 's'}`;
const unsavedPill = () => h('span', { class: 'ss-pill' }, 'Not saved', h('span', {}, ' to a file'));

/** What the name is greeted by: the first of its words, or all of it where that is an initial or a title ("P. Raman"). */
export function calledBy(name: string): string {
  const first = name.split(' ')[0];
  return /\.$/.test(first) || first.length < 2 ? name : first;
}

/** The kinds of file Open takes, in words: "IFC, IFCZIP or ZIP". */
export function openTakes(): string {
  const kinds = [...new Set([...fileOpeners.keys(), '.zip'])].map((x) => x.replace(/^\./, '').toUpperCase());
  return kinds.length > 1 ? `${kinds.slice(0, -1).join(', ')} or ${kinds.at(-1)}` : kinds[0];
}

const card = (cls: string, ...kids: Kid[]) => h('section', { class: `ss-card ${cls}` }, ...kids);

/** The picture behind the first card. */
function picture(): HTMLElement {
  const box = h('div', { class: 'ss-artbox' });
  box.innerHTML = startArt();
  return box;
}

/** A project's picture, or an open cube where there is none (`cube`: nothing, without it). */
function shot(project: string | undefined, cube = true): HTMLElement {
  const box = h('span', { class: 'ss-shot', 'aria-hidden': 'true' });
  if (cube) box.innerHTML = cubeTile();
  void pictureOf(app.store.kv, project).then((src) => { if (src) { box.replaceChildren(h('img', { src, alt: '' })); box.classList.add('there'); } });
  return box;
}

/** The tour: in the project behind this screen, or in a new one. */
const tour = () => once(() => {
  if (app.doc) closeStartScreen();
  return takeTour();
});

/**
 * On a phone or a tablet, the way back to the viewer that it starts in (src/ui/mobile/viewer.js): the File menu, which has
 * it too, is behind this screen. With nothing open there is nothing to lose, and the page starts there afresh.
 */
function toViewer(): HTMLElement | null {
  if (!viewerIsFor()) return null;
  const go = () => once(async () => {
    if (app.doc) {
      button.disabled = true;
      // (this screen stays until the viewer is there: a second tap would press what is under it in the editor)
      try { await (await import('./mobile/viewer.js')).enterViewer(); } finally { closeStartScreen(); }
      return;
    }
    chooseEditor(false);
    host?.savePrefs();
    location.reload();
  });
  const button = h('button', { type: 'button', class: 'btn', 'data-do': 'viewer', onclick: go }, icon(uiIcon('back', 18)), 'Back to the Viewer');
  return h('div', { class: 'ss-viewer' }, h('p', {}, 'This is the full editor. It is made for a large screen, a mouse and a keyboard.'), button);
}

/** What someone new is offered first: the tour, and the sample models there are to look around in. */
function hero(): HTMLElement {
  const some = starterList().length > 0;
  return card('ss-hero', picture(), h('div', { class: 'ss-pitch' },
    h('h2', {}, 'New here? Take the tour'),
    h('p', {}, `${upper(tourSteps())} in a new project, from drawing a wall to saving your work.`,
      some ? ' Or look around in a finished building first.' : null),
    h('div', { class: 'ss-starts' },
      h('button', { type: 'button', class: 'btn primary ss-big', 'data-do': 'tour', onclick: tour }, icon(uiIcon('play', 20)), 'Take the tour'),
      some ? h('button', { type: 'button', class: 'btn ss-big', 'data-do': 'samples', onclick: openSample },
        icon(uiIcon('model', 20)), 'Open sample model') : null)));
}

/** The project to go on with: the open one, else the one kept last. */
function goOn(p: KeptProject | null, stopped: ReadonlySet<string>): HTMLElement {
  const doc = app.doc, { name }: { name?: string } = doc?.info ?? {};
  const n = doc ? doc.c.elements.size : p?.elements;
  const lines = [...(doc ? ['Open now'] : [fmtWhen(p?.time ?? 0)]), ...(n === undefined ? [] : [count(n)])];
  const again = !doc && !!p?.autosave && stopped.has(p.autosave.key); // (the tab stopped as it opened it: it opens the light way)
  const run = () => (doc || !p ? closeStartScreen() : once(() => app.files.openKept(p, { noViews: again })));
  return card('ss-hero ss-on', picture(), shot(doc ? projectId(doc) : p?.project, false), h('div', { class: 'ss-pitch' },
    h('h2', {}, doc ? name || 'Project' : p?.name ?? ''),
    h('p', {}, lines.join(', ')), (doc ? doc.dirty : p?.unsaved) ? unsavedPill() : null,
    h('button', { type: 'button', class: 'btn primary ss-big', 'data-do': 'continue', onclick: run },
      doc ? 'Back to it' : 'Continue', h('kbd', { 'aria-hidden': 'true' }, 'Enter'))));
}

/** Recent projects: the newest of `list`, and a button for the dialog with `all` there are. */
function projects(list: KeptProject[], all: KeptProject[], discard: () => Promise<boolean>): HTMLElement {
  const row = (p: KeptProject) => h('li', {}, h('button', {
    type: 'button', class: 'ss-row', onclick: async () => { if (await discard()) await once(() => app.files.openKept(p)); },
  }, shot(p.project), h('b', {}, p.name), h('span', { class: 'ss-when' }, fmtWhen(p.time)),
  h('span', { class: 'ss-state' }, p.unsaved ? unsavedPill() : null)));
  const label = h('span'), rows = h('ul'), made: HTMLElement[] = [];
  fitting(({ projects: n }) => {
    for (const p of list.slice(made.length, n)) made.push(row(p));
    rows.replaceChildren(...made.slice(0, n));
    label.textContent = list.length > n ? `Show all ${all.length}` : 'Show all';
  });
  const max = all.length ? h('button', {
    type: 'button', class: 'btn ss-max', title: 'Show all recent projects, in detail', 'aria-haspopup': 'dialog', onclick: () => allProjects(all, discard),
  }, icon(uiIcon('expand', 16)), label) : null;
  return card('ss-recent', h('div', { class: 'ss-recent-head' }, h('h2', {}, 'Recent projects'), max), rows,
    list.length ? null : h('p', { class: 'ss-none' }, 'Other projects you open are listed here.'),
    h('p', { class: 'ss-note' }, 'These are kept in this browser only. Save a project to a file to back it up or to open it on another computer.'));
}

/** Every project this browser keeps, in a dialog: what is known of each, and a box to find one by name, number or client. */
function allProjects(all: KeptProject[], discard: () => Promise<boolean>) {
  const known = (p: KeptProject) => [p.number === UNFILLED.number ? '' : p.number, p.client === UNFILLED.client ? '' : p.client].filter(Boolean).join(', ');
  const row = (p: KeptProject, close: () => void) => h('li', {}, h('button', {
    type: 'button', class: 'ss-all-row', onclick: async () => {
      if (!(await discard())) return;
      close();
      await once(() => app.files.openKept(p));
    },
  }, shot(p.project), h('span', { class: 'ss-all-name' }, h('b', {}, p.name), known(p) ? h('small', {}, known(p)) : null),
  h('span', { class: 'ss-all-when' }, fmtWhen(p.time)), h('span', { class: 'ss-all-n' }, p.elements === undefined ? '' : count(p.elements)),
  h('span', { class: 'ss-all-state' }, p.unsaved ? unsavedPill() : 'No unsaved work')));
  app.dialogs.modal({
    title: `Recent projects (${all.length})`, width: 'min(940px, 94vw)',
    build: (b, api) => {
      const rows = all.map((p) => ({ el: row(p, api.close), text: `${p.name} ${known(p)}`.toLowerCase() }));
      const find = h('input', { type: 'search', class: 'dlg-search', placeholder: 'Find by name, number or client', 'aria-label': 'Find a project' });
      const none = h('p', { role: 'status' });
      find.oninput = () => {
        const words = find.value.toLowerCase().split(/\s+/).filter(Boolean);
        for (const r of rows) r.el.hidden = !words.every((w) => r.text.includes(w));
        none.textContent = rows.every((r) => r.el.hidden) ? 'No project has that in its name, number or client.' : '';
      };
      b.append(find, h('div', { class: 'ss-all' }, h('ul', {}, ...rows.map((r) => r.el)), none));
    },
    buttons: [{ label: 'Close' }],
  });
}

/** The sample models, each to open at once: on a large screen where the other projects take one row or none (elsewhere, Open sample model shows them). */
function gallery(others: number): HTMLElement {
  const box = card('ss-gallery');
  box.hidden = true;
  fitting(({ samples }) => {
    const shows = others <= samples;
    if (shows === !!box.childElementCount) return;
    box.hidden = !shows;
    box.replaceChildren(...(shows ? [h('h2', {}, 'Sample models'), sampleCards()] : []));
  });
  return box;
}

function nameCard(): HTMLElement {
  const input = h('input', { type: 'text', id: 'ss-name', autocomplete: 'name', maxlength: '60', placeholder: 'First and last name', spellcheck: 'false' });
  const take = () => host?.setUser(cleanName(input.value) || null);
  input.onchange = take;
  input.onkeydown = (e) => { if (e.key === 'Enter') take(); };
  const label = h('label', { for: 'ss-name' }, 'Your name ', h('span', {}, '(optional)'));
  return card('ss-you', label, input, h('p', {}, 'It goes on your changes and the files you export, and is kept in this browser.'));
}

/** A row of Learn: a button, or a link that opens in a new tab. */
function learnRow(ic: string, title: string, sub: string, to: string | (() => unknown)): HTMLElement {
  const said = h('span', { class: 'ss-said' }, h('b', {}, title), h('small', {}, sub));
  if (typeof to === 'string') {
    return h('a', { class: 'ss-learn-row', href: to, target: '_blank', rel: 'noopener' },
      icon(uiIcon(ic, 20)), said, icon(uiIcon('out', 17)), h('span', { class: 'ss-sr' }, '(opens in a new tab)'));
  }
  return h('button', { type: 'button', class: 'ss-learn-row', onclick: to }, icon(uiIcon(ic, 20)), said, icon(uiIcon('next', 17)));
}
// (the project's page, where the edition says where its source is: the pages of a repository are GitHub's own)
const repository = () => /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+?(?=(?:\.git)?\/?$)/.exec(branding().sourceUrl)?.[0] ?? '';
function learn(): HTMLElement {
  const repo = repository();
  return card('ss-learn', h('h2', {}, 'Learn'),
    learnRow('play', 'Take the tour', `${upper(tourSteps())} in ${app.doc ? 'the open' : 'a new'} project`, tour),
    learnRow('keys', 'Keyboard shortcuts', 'Every command and its letters', () => app.dialogs.shortcuts()),
    ...(repo ? [
      learnRow('book', 'Features and documentation', "On the project's GitHub page", `${repo}#readme`),
      learnRow('plug', 'Write a plugin', 'Add your own tools and objects', `${repo}/blob/HEAD/docs/PLUGIN-TUTORIAL.md`),
    ] : []));
}

function whatsNew(): HTMLElement | null {
  const list = latestNews(8);
  if (!list.length) return null;
  news = true;
  const items = h('ul');
  fitting(({ large }) => items.replaceChildren(...list.slice(0, large ? 8 : 4).map((n) => h('li', {}, h('b', {}, n.title),
    large ? h('p', {}, n.about) : null, h('small', {}, n.unseen ? `${n.day}, new since your last visit` : n.day)))));
  const all = h('button', { type: 'button', class: 'ss-more', onclick: () => whatsNewDialog() }, 'See all');
  return card('ss-news', h('div', { class: 'ss-news-head' }, h('h2', {}, "What's new"), all), items);
}

/** The theme, as in the editor: the system's, light or dark, each by its picture. */
function themeChoice(): HTMLElement {
  const names = { system: 'Follow system', ...themeNames() }, now = app.prefs.theme ?? 'system';
  return h('div', { class: 'ss-theme', role: 'radiogroup', 'aria-label': 'Theme' }, ...(['system', 'light', 'dark'] as const).map((t) => {
    const pick = h('input', { type: 'radio', name: 'ss-theme', value: t, checked: t === now, title: names[t], 'aria-label': names[t] });
    pick.onchange = () => { applyTheme(t); host?.savePrefs(); };
    return h('span', {}, pick, icon(THEME_ICONS[t]));
  }));
}

function foot(): HTMLElement {
  const box = h('input', { type: 'checkbox', id: 'ss-again', checked: app.prefs.startScreen !== false });
  box.onchange = () => { app.prefs.startScreen = box.checked; host?.savePrefs(); };
  const B = branding(), repo = repository();
  const link = (url: string, label: string) => h('a', { href: url, target: '_blank', rel: 'noopener' }, label);
  const again = h('label', { for: 'ss-again' }, box, 'Show this screen when the app starts');
  return h('footer', { class: 'ss-foot' }, again, h('div', {},
    h('span', {}, `${APP_NAME} ${VERSION}`),
    B.licence?.url ? link(B.licence.url, B.licence.label) : null,
    B.sourceUrl ? link(sourceOf(B.sourceUrl, COMMIT), 'Source code') : null,
    repo ? link(`${repo}/issues/new/choose`, 'Report a problem') : null,
    ...B.links.map((l) => link(l.url, l.label)), themeChoice()));
}

// ---------------------------------------------------------------- the screen
/** Put the screen up, and give the part to fill: what this browser keeps is read after it shows. */
function show(): HTMLElement {
  endTour();
  const main = h('main', { class: 'ss-main', 'aria-busy': 'true' });
  el = h('div', { id: 'start-screen', class: 'ss' }, main);
  document.body.insertBefore(el, byId('menus'));
  byId('app').inert = true;
  addEventListener('resize', fitRoom);
  for (const [type, fn] of DROPS) document.addEventListener(type, fn);
  return main;
}

async function fill(main: HTMLElement, stopped: ReadonlySet<string>) {
  const kept = await app.files.kept().catch((e: unknown) => { console.warn('start screen: the projects kept here could not be read', e); return []; });
  if (app.doc) await takePicture(); // (as it is now)
  if (!main.isConnected) return; // (a project opened meanwhile)
  const back = !!app.doc || kept.length > 0;
  const name = app.identity.user;
  // (over an open project, the work in it that is in no file is asked about first, as everywhere)
  const discard = () => app.files.confirmDiscard();
  const make = () => app.files.newProject(), open = () => app.files.open();
  const B = branding(), samples = starterList().length, viewer = toViewer();
  if (viewer) main.append(viewer);
  if (back) {
    const last = app.doc ? null : kept[0], rest = app.doc ? kept : kept.slice(1);
    main.classList.add('ss-back');
    main.append(h('h1', {}, name ? `Welcome back, ${calledBy(name)}` : 'Welcome back'), h('div', { class: 'ss-cols' },
      h('div', { class: 'ss-left' }, goOn(last, stopped), h('div', { class: 'ss-choices' },
        choice('new', 'plus', 'New project', 'Standard template', make), choice('open', 'folder', 'Open a file', openTakes(), open),
        samples ? choice('samples', 'model', 'Open sample model', 'To try things out', openSample) : null),
      projects(rest, kept, discard), samples > 1 ? gallery(rest.length) : null),
      h('div', { class: 'ss-right' }, name ? null : nameCard(), learn(), whatsNew())), foot());
  } else {
    const about = B.about ? `${upper(B.about)} ` : '';
    main.append(h('div', { class: 'ss-hello' }, h('h1', {}, `Welcome to ${APP_NAME}`),
      h('p', {}, `${about}Your projects stay in this browser and in the files you save.`)),
      h('div', { class: 'ss-cols' }, h('div', { class: 'ss-left' }, hero(), h('div', { class: 'ss-choices' },
        choice('new', 'plus', 'New project', 'Start from the standard template', make),
        choice('open', 'folder', 'Open a file', `${openTakes()}. Or drop it anywhere here`, open))),
      h('div', { class: 'ss-right' }, name ? null : nameCard(), learn())), ...(samples > 1 ? [gallery(0)] : []), foot());
  }
  void tidyPictures().catch((e: unknown) => console.warn('start screen: the pictures could not be tidied', e));
  main.removeAttribute('aria-busy');
  if (!busyWithDialog()) main.querySelector<HTMLElement>('[data-do=continue]')?.focus({ preventScroll: !!viewer }); // (the way back stays in sight)
}
