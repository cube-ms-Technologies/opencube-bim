// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The viewer's menu: the open model, how the viewer looks and where its tools are, and, last, the way to the full
// editor, which is there for the odd time a phone is all there is.
import { app } from '../../ctx.js';
import { h } from '../widgets.js';
import { APP_NAME, uiIcon } from '../brand.js';
import { chooseTheme, savePrefs, THEME_ICONS } from '../theme.js';
import { device } from '../device.js';
import { closeSheet, openSheet } from './sheet.js';
import { drawTools, stageShown } from './stage.js';
import { FINGERS, PLACES } from './pictures.js';
import { goHome, leaveViewer } from './viewer.js';
import { projectFacts } from './about.js';
import type { Prefs } from '../../ctx.js';

/** Open the menu: over a model with what is about the model, over the first page without. */
export function openMenu(): void {
  const s = openSheet({ title: 'Menu', cls: 'mv-menu', veil: true });
  const model = stageShown() && !!app.doc;
  const phone = device() === 'phone' ? 'phone' : device() === 'tablet' ? 'tablet' : 'screen';
  s.body.append(...[
    model ? row(uiIcon('open', 26), 'Open another model', () => { closeSheet(); goHome(); }) : null,
    model ? row(uiIcon('info', 26), 'About this project', () => aboutProject()) : null,
    choice('Light or dark', themes(phone), app.prefs.theme || 'system', (t) => chooseTheme(t), 'mv-slim'),
    model ? choice('Tool position', POSITIONS, app.prefs.viewerTools || 'bar', (at) => { app.prefs.viewerTools = at; savePrefs(); drawTools(); }) : null,
    row(uiIcon('help', 26), 'Finger gestures', () => gestures()),
    row(uiIcon('out', 26), 'Open the full editor', () => { closeSheet(); leaveViewer(); },
      `The desktop screen, squeezed onto this ${phone}. You can come back at any time.`),
    h('div', { class: 'mv-foot' },
      app.commands.get('feedback') ? foot('Send feedback', () => app.commands.run('feedback')) : null,
      foot(`About ${APP_NAME}`, () => app.dialogs.about())),
  ].filter((x) => !!x));
}

const foot = (label: string, run: () => void) => h('button', { type: 'button', onclick: () => { closeSheet(); run(); } }, label);
const row = (picture: string, label: string, run: () => void, more?: string) => h('button', { type: 'button', class: 'mv-row', onclick: run },
  h('span', { class: 'mv-ic', html: picture }), h('span', { class: 'mv-what' }, label, more ? h('small', {}, more) : null));

type Option<T extends string> = readonly [value: T, label: string, picture: string];
const themes = (thing: string): readonly Option<NonNullable<Prefs['theme']>>[] => [
  ['system', `As the ${thing}`, THEME_ICONS.system], ['light', 'Light', THEME_ICONS.light], ['dark', 'Dark', THEME_ICONS.dark],
];
const POSITIONS: readonly Option<NonNullable<Prefs['viewerTools']>>[] = [
  ['bar', 'Bar at the bottom', PLACES.bar], ['button', 'Round button', PLACES.button], ['column', 'Column at the side', PLACES.column],
];

/** One of a few, picked where it stands: each a picture with its name under it. */
function choice<T extends string>(label: string, options: readonly Option<T>[], now: T, pick: (value: T) => void, cls = '') {
  const all = options.map(([value, name, picture]) => h('button', {
    type: 'button', role: 'radio', 'aria-checked': String(value === now), 'data-value': value,
    onclick: () => { for (const b of all) b.setAttribute('aria-checked', String(b.dataset.value === value)); pick(value); },
  }, h('span', { class: 'mv-ic', html: picture }), h('span', {}, name)));
  return h('div', { class: 'mv-choice', role: 'radiogroup', 'aria-label': label }, h('b', {}, label), h('div', { class: `mv-seg ${cls}` }, ...all));
}

/** What the project says of itself, to read. */
function aboutProject() {
  const s = openSheet({ title: 'About this project', cls: 'mv-facts-sheet', veil: true });
  s.body.append(h('dl', { class: 'mv-dl' }, ...projectFacts().flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])));
}

/** What the fingers do. */
export function gestures(): void {
  const s = openSheet({ title: 'Finger gestures', cls: 'mv-gestures', veil: true });
  const line = (picture: string, what: string, does: string) => h('div', { class: 'mv-row' },
    h('span', { class: 'mv-ic', html: picture }), h('span', { class: 'mv-what' }, what, h('small', {}, does)));
  s.body.append(
    line(FINGERS.one, 'One finger', 'Turns the model. In a plan, moves it.'),
    line(FINGERS.two, 'Two fingers', 'Move the model, and bring it closer or further.'),
    line(FINGERS.tap, 'Tap', 'Shows what something is, and its sizes.'),
    line(FINGERS.twice, 'Tap twice', 'Zooms to it. On an empty spot, shows the whole model.'));
}
