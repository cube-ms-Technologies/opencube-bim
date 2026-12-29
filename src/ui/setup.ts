// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Setting up the interface: light or dark, where the tools are (src/ui/ribbon.js LAYOUTS), and how the mouse and
// the keyboard work, and whether the command line shows (src/ui/controls.js). A first visit is
// offered it before the start screen (src/ui/startScreen.js), with something chosen already, so that Continue is
// all it takes; File > Set Up the Interface shows the same choices in a dialog. A choice takes effect as it is
// made. Styles: styles/start.css (.su-*).
import { app } from '../ctx.js';
import { keyStyle, mouseStyle, setKeyStyle, setCommandLine, setMouseStyle, type KeyStyle, type MouseStyle } from './controls.js';
import { modal } from './dialogs.js';
import { LAYOUTS, type UiLayout } from './ribbon.js';
import { layoutPicture, MINI } from './setupArt.js';
import { applyTheme, PREFS_KEY } from './theme.js';
import { h } from './widgets.js';
import type { Prefs } from '../ctx.js';

type Theme = NonNullable<Prefs['theme']>;

/** An answer, and its picture: the window in small on a card, or a small one beside a line of a list. */
interface Choice<T extends string> { id: T; label: string; text: string; picture: string }
const THEMES: readonly Choice<Theme>[] = [
  { id: 'light', label: 'Light', text: 'Dark lines on white', picture: MINI.light },
  { id: 'dark', label: 'Dark', text: 'Light lines on dark', picture: MINI.dark },
  { id: 'system', label: 'Automatic', text: 'Same as this device', picture: MINI.system },
];
const MICE: readonly Choice<MouseStyle>[] = [
  { id: 'pan', label: 'Wheel button pans', text: 'Shift orbits, scroll zooms', picture: MINI.pan },
  { id: 'orbit', label: 'Wheel button orbits', text: 'Shift pans, scroll zooms', picture: MINI.orbit },
  { id: 'trackpad', label: 'Trackpad', text: 'Slide pans, pinch zooms', picture: MINI.trackpad },
];
const KEYS: readonly Choice<KeyStyle>[] = [
  { id: 'typed', label: 'Letters, then Enter', text: 'WA, Enter starts a wall', picture: MINI.typed },
  { id: 'pairs', label: 'Two letters', text: 'WA starts a wall at once', picture: MINI.pairs },
  { id: 'single', label: 'One letter', text: 'W, for the most used tools', picture: MINI.single },
];
const LINE: readonly Choice<'shown' | 'hidden'>[] = [
  { id: 'shown', label: 'Show it', text: 'Type commands, points and lengths under the drawing', picture: MINI.shown },
  { id: 'hidden', label: 'Hide it', text: 'More room; shortcuts then run without Enter', picture: MINI.hidden },
];

/** One question: a group of radio buttons, as cards or as a list. `now` says what is chosen, again after each choice (sync). */
function question<T extends string>(name: string, title: string, choices: readonly Choice<T>[], now: () => T, pick: (id: T) => void, hint = ''): HTMLElement {
  const kind = hint ? 'su-cards' : 'su-list';
  const set = h('fieldset', { class: `su-set ${kind}`, onsync: () => {
    for (const r of set.querySelectorAll<HTMLInputElement>('input[type=radio]')) r.checked = r.value === now();
  } }, h('legend', {}, title, hint ? h('small', {}, hint) : null), h('div', {}, ...choices.map((c) => {
    const radio = h('input', { type: 'radio', name: `su-${name}`, value: c.id, checked: c.id === now(), onchange: () => { pick(c.id); sync(set); } });
    return h('label', {}, h('span', { class: 'su-picbox', html: c.picture }),
      h('span', { class: 'su-said' }, radio, h('span', {}, h('b', {}, c.label), h('small', {}, c.text))));
  })));
  return set;
}
/** One choice may change another (typing with Enter needs the command line): each question shows what is chosen now. */
function sync(from: HTMLElement) { from.closest('.su')?.querySelectorAll('.su-set').forEach((q) => { q.dispatchEvent(new Event('sync')); }); }

function keep() { try { localStorage.setItem(PREFS_KEY, JSON.stringify(app.prefs)); } catch { /* storage off */ } }

/** The first question, with whether the layout chosen names its tools: each picture shows them as that layout has them. */
function layouts(): HTMLElement {
  const R = app.ribbon, picture = (id: UiLayout) => layoutPicture(id, R.namesIn(id));
  const set = question<UiLayout>('layout', 'Choose the layout you know best', LAYOUTS.map((l) => ({ ...l, picture: picture(l.id) })), () => R.layout,
    (id) => { R.setLayout(id); keep(); }, 'Coming from another application? Pick the one that looks most familiar.');
  const names = h('input', { type: 'checkbox', name: 'su-names', checked: R.namesIn(R.layout), onchange: () => {
    R.setNames(names.checked);
    keep();
    sync(set);
  } });
  set.append(h('label', { class: 'su-names' }, names, 'Show tool names'));
  set.addEventListener('sync', () => {
    names.checked = R.namesIn(R.layout);
    set.querySelectorAll('.su-picbox').forEach((p, i) => { p.innerHTML = picture(LAYOUTS[i].id); });
  });
  return set;
}

/** The questions, as things are now. */
export function setupChoices(): HTMLElement {
  return h('div', { class: 'su' },
    layouts(),
    h('div', { class: 'su-row' },
      question<Theme>('theme', 'Light or dark', THEMES, () => app.prefs.theme || 'system', (id) => { applyTheme(id); keep(); }),
      question<MouseStyle>('mouse', 'Mouse', MICE, mouseStyle, setMouseStyle),
      question<KeyStyle>('keys', 'Shortcuts', KEYS, keyStyle, setKeyStyle),
      question<'shown' | 'hidden'>('line', 'Command line', LINE, () => (app.prefs.cmdline === false ? 'hidden' : 'shown'),
        (id) => { setCommandLine(id === 'shown'); })));
}

/** File > Set Up the Interface: the choices over the open project, which shows them as they are made. */
export function setupDialog(): void {
  modal({ title: 'Set up the interface', width: 'min(1160px, 94vw)', build: (b) => {
    b.append(setupChoices());
    setTimeout(() => b.querySelector<HTMLElement>('input:checked')?.focus()); // (the first choice there is, not the first button)
  }, buttons: [{ label: 'Choose Shortcuts...', left: true, run: () => { void app.dialogs.shortcuts(); return false; } }, { label: 'Done', primary: true }] });
}
