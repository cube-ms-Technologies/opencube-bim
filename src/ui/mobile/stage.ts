// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The viewer with a model open: the model over the whole screen, and on it only its name, the way back, the menu and the
// tools (src/ui/mobile/tools.js). The tools are where the person likes them (the menu's Tool position): in a bar along
// the bottom, which it starts with, behind one round button, or in a column at the side.
import { app, shell } from '../../ctx.js';
import { byId } from '../dom.js';
import { viewTitle } from '../shell.js';
import { isDefault3DName } from '../../model/migrate.js';
import { h } from '../widgets.js';
import { uiIcon } from '../brand.js';
import { projectName } from './about.js';
import { TOOLS } from './tools.js';
import { mark } from './cut.js';
import { closeDetails, tapped, zoomTo } from './details.js';
import { closeSheet } from './sheet.js';
import { drawHidden } from './hidden.js';
import { startLight } from './layers.js';
import { fit, freeOf } from './sight.js';
import { openMenu } from './menu.js';
import { syncBack } from './back.js';
import { listen, wholePage } from './touch.js';
import { HOUSE, TOOLBOX } from './pictures.js';
import type { ViewController } from '../../tools/tool.js';
import type { MobileTool } from './types.js';

/** The parts of the stage, while it is there. */
interface Stage { el: HTMLElement; name: HTMLElement; panel: HTMLElement; tools: HTMLElement; note: HTMLElement; off: (() => void)[] }

let stage: Stage | null = null;
let on: { tool: MobileTool; end: () => void } | null = null;
let listed = false; // whether the round button's list is open
let noteTimer = 0;

/** The view on screen. */
export function currentView(): ViewController | null { return (app.ui?.activeView as ViewController | null | undefined) || null; }
/** The tool in use. */
export function toolOn(): MobileTool | null { return on?.tool || null; }
export const stageShown = (): boolean => !!stage;

/** Turn a tool on (by its id), or the one that is on off (null). */
export function useTool(id: string | null): void {
  const was = on;
  on = null;
  hush();
  was?.end();
  if (stage) stage.panel.replaceChildren();
  if (was) frameAgain();
  const kind = currentView()?.kind;
  const tool = id && stage && kind ? TOOLS.find((t) => t.id === id && t.fits(kind)) : undefined;
  if (tool && stage) {
    listed = false;
    // (a tool that opens a sheet may close it, and so end, before this is done)
    let ended = false;
    const now = { tool, end: () => { ended = true; } };
    on = now;
    const end = tool.start(stage.panel);
    if (ended) end(); else now.end = end;
  }
  drawTools();
  syncBack();
}

/** Show a view in place of the one on screen. */
export function showView(id: string): void {
  if (currentView()?.id === id) return;
  useTool(null);
  closeDetails();
  const ui = shell();
  ui.openView(id);
  ui.closeInactive(); // (one view at a time: each keeps its own pictures in memory)
  refreshStage();
  frameOnce();
}

/** Say something short over the view for a moment. */
export function say(text: string): void {
  if (!stage) return;
  stage.note.textContent = text;
  stage.note.classList.add('on');
  clearTimeout(noteTimer);
  noteTimer = window.setTimeout(hush, 2600 + text.length * 30);
}
// (it is over with as soon as they do something)
function hush() {
  clearTimeout(noteTimer);
  stage?.note.classList.remove('on');
}

// the views looked at so far, in the project they are of: each is framed for this screen the first time, as where it
// looks from was chosen in a desktop's wide window
let framed: { doc: unknown; ids: Set<string> } = { doc: null, ids: new Set() };
function frameOnce() {
  const v = currentView();
  if (!v || !app.doc) return;
  if (framed.doc !== app.doc) framed = { doc: app.doc, ids: new Set() };
  if (framed.ids.has(v.id)) return;
  framed.ids.add(v.id);
  if (startLight(v)) say('This large model starts without its services, which makes it faster here.');
  frameWhole();
}
// (and again as the phone is turned, for as long as nobody has moved it)
let asFramed = '', roomThen = '', leftThen = false, turnTimer = 0;
const where = () => JSON.stringify([currentView()?.id, app.cams?.get(currentView()?.id ?? '') ?? null]);
/** Fill the screen with all that the view shows, or with what is left of it where it is cut. */
export function frameWhole(left = false): void {
  const v = currentView();
  if (!v) return;
  v.resize?.();
  fit(v, null, left);
  leftThen = left;
  asFramed = where();
  roomThen = JSON.stringify(freeOf(v));
}
/**
 * And once more where the room there is for it has changed since (the phone was turned with a sheet open, or while they
 * walked, or Cut's card came or went) and nobody has moved it.
 */
export function frameAgain(): void {
  const v = currentView();
  if (!stage || !v || (v as { walk?: unknown }).walk || where() !== asFramed || JSON.stringify(freeOf(v)) === roomThen) return;
  frameWhole(leftThen);
}
function turned() {
  clearTimeout(turnTimer);
  turnTimer = window.setTimeout(frameAgain, 120);
}

/** The project's name, the view's and the tools, as they are now. */
export function refreshStage(): void {
  if (!stage || !app.doc) return;
  const v = currentView()?.view;
  const name = projectName(app.doc) || 'Untitled';
  const view = !v ? 'No view' : v.kind === '3d' && isDefault3DName(v.name) ? '3D View' : viewTitle(v);
  stage.name.replaceChildren(h('b', {}, name), h('small', {}, view));
  stage.name.setAttribute('aria-label', `${name}, ${view}: choose another view`);
  drawTools();
}

const toggle = (t: MobileTool) => useTool(on?.tool === t ? null : t.id);

/** One tool, as a button: its picture, with its name beside or under it, or for a screen reader only. */
function toolButton(t: MobileTool, size: number, named: boolean) {
  const lit = on?.tool === t;
  return h('button', {
    type: 'button', class: `mv-t${lit ? ' on' : ''}`, 'data-tool': t.id, 'aria-pressed': String(lit),
    'aria-label': named ? null : t.label, title: named ? null : t.label,
    onclick: () => toggle(t), html: t.icon(size),
  }, named ? h('span', {}, t.label) : null);
}

/** Draw the tools where they are to be, for the view on screen. */
export function drawTools(): void {
  if (!stage) return;
  const at = app.prefs.viewerTools, where = at === 'button' || at === 'column' ? at : 'bar', kind = currentView()?.kind;
  const tools = kind ? TOOLS.filter((t) => t.fits(kind)) : [];
  const focus = (document.activeElement as HTMLElement | null)?.closest?.('.mv-tools') ? (document.activeElement as HTMLElement).dataset.tool : undefined;
  stage.el.dataset.tools = where;
  const box = stage.tools;
  box.replaceChildren();
  box.style.setProperty('--tools', String(tools.length));
  if (where === 'button') {
    const lit = on?.tool;
    if (listed) box.append(h('div', { class: 'mv-list', id: 'mv-list' }, ...tools.map((t) => toolButton(t, 24, true))));
    box.append(h('button', {
      type: 'button', class: `mv-fab${lit ? ' lit' : ''}`, 'data-tool': 'all', 'aria-expanded': String(listed), 'aria-controls': 'mv-list',
      'aria-label': listed ? 'Close the tools' : lit ? `Tools (${lit.label} is on)` : 'Tools',
      html: listed ? uiIcon('cross', 28) : lit ? lit.icon(28) : TOOLBOX,
      onclick: () => { listed = !listed; if (listed) closeDetails(); drawTools(); }, // (their sheet would lie over the list)
    }));
  } else box.append(...tools.map((t) => toolButton(t, where === 'column' ? 28 : 26, where === 'bar')));
  if (focus) box.querySelector<HTMLElement>(`[data-tool="${focus}"]`)?.focus({ preventScroll: true });
}

/** Call `run` on an event of the page's. Returns what stops it. */
function hear(at: EventTarget, type: string, run: () => void): () => void {
  at.addEventListener(type, run);
  return () => at.removeEventListener(type, run);
}

/** Show the stage in `root`, with the model that is open. `home`: the house was pressed. */
export function showStage(root: HTMLElement, home: () => void): void {
  hideStage();
  const name = h('button', { type: 'button', class: 'mv-name', onclick: () => useTool('views') });
  const top = h('header', { class: 'mv-top' },
    h('button', { type: 'button', class: 'mv-rb', 'data-to': 'home', 'aria-label': 'Models', html: HOUSE, onclick: home }), name,
    h('button', { type: 'button', class: 'mv-rb', 'data-to': 'menu', 'aria-label': 'Menu', html: uiIcon('dots', 24), onclick: () => openMenu() }));
  const panel = h('div', { class: 'mv-panel' });
  const tools = h('nav', { class: 'mv-tools', 'aria-label': 'Tools' });
  const note = h('div', { class: 'mv-note', role: 'status' });
  const el = h('div', { class: 'mv-stage' }, top, note, panel, tools);
  root.append(el);
  const host = byId('view-host');
  const deaf = listen(host, {
    view: currentView,
    tap(x, y, t) {
      hush();
      if (listed) { listed = false; drawTools(); return; }
      if (!on?.tool.tap?.(x, y)) tapped(x, y, t);
    },
    twice(x, y, t) { if (!on?.tool.tap) zoomTo(x, y, t); }, // (a tool that is tapped with, Measure, takes two such as one)
    drag: (dx, dy) => !!on?.tool.drag?.(dx, dy),
    settled: () => on?.tool.settled?.(),
  });
  // (looked at again: a phone may have taken the picture away meanwhile, with the graphics it was made with)
  const again = () => { if (document.visibilityState === 'visible') currentView()?.schedule?.(true); };
  stage = {
    el, name, panel, tools, note,
    off: [
      deaf, app.bus.on('viewactivate', refreshStage), hear(window, 'resize', turned),
      hear(document, 'visibilitychange', again), hear(window, 'pageshow', again),
    ],
  };
  wholePage();
  refreshStage();
  frameOnce(); // (in what the bar and the tools leave of the screen)
  drawHidden(); // (as it was, where the model was left for the first page: with what is hidden, and cut)
  mark();
  syncBack();
}

/** Take the stage away: its tool ends and its sheets close. */
export function hideStage(): void {
  if (!stage) return;
  useTool(null);
  closeSheet();
  closeDetails();
  hush();
  for (const off of stage.off) off();
  stage.el.remove();
  stage = null;
  listed = false;
  syncBack();
}

/** Close the round button's list: true where it was open. */
export function closeList(): boolean {
  if (!listed) return false;
  listed = false;
  drawTools();
  return true;
}
