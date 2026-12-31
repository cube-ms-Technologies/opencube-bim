// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Setting up the interface: where the tools are (src/ui/ribbon.js LAYOUTS), light or dark, whether the command line
// shows, and how the mouse and the keyboard work (src/ui/controls.js). One picture of the window shows the first
// three as they are chosen, beside it. The dialog opens by itself over someone's first project, or before the tour
// (src/ui/startScreen.js setUpOnFirst), with something chosen already, so that Done is all it takes, and from File >
// Set Up the Interface after that. Someone new has the first layout until then (src/app.js).
// A choice takes effect as it is made. Styles: styles/start.css (.su-*).
import { app, shell } from '../ctx.js';
import { keyStyle, mouseStyle, setKeyStyle, setCommandLine, setMouseStyle, type KeyStyle, type MouseStyle } from './controls.js';
import { modal } from './dialogs.js';
import { LAYOUTS, type UiLayout } from './ribbon.js';
import { MINI, windowPicture } from './setupArt.js';
import { applyTheme, PREFS_KEY } from './theme.js';
import { h } from './widgets.js';
import type { Prefs } from '../ctx.js';

type Theme = NonNullable<Prefs['theme']>;

/** An answer, with a line about it (or that only as its tip) and a small picture where they help. */
interface Choice<T extends string> { id: T; label: string; text?: string; tip?: string; picture?: string }
const THEMES: readonly Choice<Theme>[] = [{ id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }, { id: 'system', label: 'Automatic' }];
const MICE: readonly Choice<MouseStyle>[] = [
  { id: 'pan', label: 'Wheel button pans', tip: 'With Shift it orbits; the wheel zooms', picture: MINI.pan },
  { id: 'orbit', label: 'Wheel button orbits', tip: 'With Shift it pans; the wheel zooms', picture: MINI.orbit },
  { id: 'trackpad', label: 'Trackpad', tip: 'Two fingers pan, with Shift they orbit; a pinch zooms', picture: MINI.trackpad },
];
const KEYS: readonly Choice<KeyStyle>[] = [
  { id: 'typed', label: 'Letters, then Enter', tip: 'WA, then Enter, starts a wall', picture: MINI.typed },
  { id: 'pairs', label: 'Two letters', tip: 'WA starts a wall at once', picture: MINI.pairs },
  { id: 'single', label: 'One letter', tip: 'W starts a wall; for the most used tools', picture: MINI.single },
];
const LINE: readonly Choice<'shown' | 'hidden'>[] = [
  { id: 'shown', label: 'Show', tip: 'To type commands, points and lengths under the drawing' },
  { id: 'hidden', label: 'Hide', tip: 'More room to draw; shortcuts run without Enter' },
];

/** One question: a group of radio buttons, one under the other or side by side. `now` says what is chosen, again after each choice (sync). */
function question<T extends string>(name: string, title: string, choices: readonly Choice<T>[], now: () => T, pick: (id: T) => void,
  kind: 'su-list' | 'su-side' = 'su-side'): HTMLElement {
  const set = h('fieldset', { class: `su-set ${kind}`, onsync: () => {
    for (const r of set.querySelectorAll<HTMLInputElement>('input[type=radio]')) r.checked = r.value === now();
  } }, h('legend', {}, title), h('div', {}, ...choices.map((c) => {
    const radio = h('input', { type: 'radio', name: `su-${name}`, value: c.id, checked: c.id === now(), onchange: () => { pick(c.id); sync(set); } });
    return h('label', { title: c.tip }, c.picture ? h('span', { class: 'su-picbox', html: c.picture }) : null,
      h('span', { class: 'su-said' }, radio, h('span', {}, h('b', {}, c.label), c.text ? h('small', {}, c.text) : null)));
  })));
  return set;
}
/** One choice may change another (typing with Enter needs the command line): each question shows what is chosen now, and so does the picture. */
function sync(from: HTMLElement) { from.closest('.su')?.querySelectorAll('.su-set, .su-view').forEach((q) => { q.dispatchEvent(new Event('sync')); }); }

function keep() { try { localStorage.setItem(PREFS_KEY, JSON.stringify(app.prefs)); } catch { /* storage off */ } }

/** The layouts, and whether the one chosen names its tools. */
function layouts(): HTMLElement {
  const R = app.ribbon;
  const set = question<UiLayout>('layout', 'Layout', LAYOUTS.map((l) => ({ ...l, picture: MINI[l.id] })), () => R.layout,
    (id) => { R.setLayout(id); keep(); }, 'su-list');
  const names = h('input', { type: 'checkbox', name: 'su-names', checked: R.namesIn(R.layout), onchange: () => {
    R.setNames(names.checked);
    keep();
    sync(set);
  } });
  set.append(h('label', { class: 'su-names' }, names, 'Show tool names'));
  set.addEventListener('sync', () => { names.checked = R.namesIn(R.layout); });
  return set;
}

const file = () => import('./settingsFile.js');

/** The window as it is set up now. */
function view(): HTMLElement {
  const picture = () => windowPicture(app.ribbon.layout, app.ribbon.namesIn(app.ribbon.layout), lineNow() === 'shown');
  const el = h('div', { class: 'su-view', html: picture(), onsync: () => { el.innerHTML = picture(); } });
  return el;
}
const lineNow = () => (app.prefs.cmdline === false ? 'hidden' : 'shown');

/** The questions, as things are now: those the picture shows beside it, the others under it. */
function setupChoices(): HTMLElement {
  return h('div', { class: 'su' },
    h('div', { class: 'su-main' }, view(), h('div', { class: 'su-beside' },
      layouts(),
      question<Theme>('theme', 'Light or dark', THEMES, () => app.prefs.theme || 'system', (id) => { applyTheme(id); keep(); }),
      question<'shown' | 'hidden'>('line', 'Command line', LINE, lineNow, (id) => { setCommandLine(id === 'shown'); }))),
    h('div', { class: 'su-row' },
      question<MouseStyle>('mouse', 'Mouse', MICE, mouseStyle, setMouseStyle),
      question<KeyStyle>('keys', 'Shortcuts', KEYS, keyStyle, setKeyStyle)));
}

/**
 * The choices, over the open project, which shows them as they are made: asked for once, over the first
 * project (startScreen.ts setUpOnFirst), and again from the File menu. Closed in any way, they are made,
 * and `then` is run. */
export function setupDialog(then?: () => void): void {
  // (choosing each key can wait until the app has been used)
  const more = [
    { label: 'Choose Shortcuts...', left: true, run: () => { void app.dialogs.shortcuts(); return false; } },
    { label: 'Export...', left: true, run: () => { void file().then((f) => f.exportSettings()); return false; } },
  ];
  // (a first visit may bring the settings of another browser)
  const bring = { label: 'Import...', left: true, run: () => { void file().then((f) => f.importSettings()).then(brought); return false; } };
  const brought = (said: string) => {
    if (!said) return;
    body.querySelectorAll('.su-set, .su-view').forEach((q) => { q.dispatchEvent(new Event('sync')); });
    shell().toast(said);
  };
  const { dlg, body } = modal({ title: 'Set up the interface', width: 'min(1200px, 94vw)', build: (b) => {
    b.append(h('p', { class: 'su-hint' },
      'Coming from another application? Choose the layout that looks most familiar. You can change it all later in File > Set Up the Interface.'),
    setupChoices());
  }, buttons: [...(app.prefs.setUp ? more : []), bring, { label: 'Done', primary: true }], onClose: () => { app.prefs.setUp = true; keep(); then?.(); } });
  const done = dlg.querySelector<HTMLElement>('.dialog-foot .primary');
  if (done) done.dataset.do = 'setup';
  // (the choice there is, not the first there could be: Enter on it is Done)
  setTimeout(() => body.querySelector<HTMLElement>('input:checked')?.focus(), 40);
}
